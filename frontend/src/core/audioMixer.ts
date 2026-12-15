/**
 * Web Audio Auto-Ducking Mixer for SyncVoice.
 * Routes HTML5 Video and WebRTC Opus Voice streams through Web Audio API Gain & Analyser nodes.
 * Automatically ducks video audio when peers are speaking, holding for 400ms before releasing.
 */

export interface PeerAudioTrack {
  peerId: string;
  stream: MediaStream;
  audioElement?: HTMLAudioElement | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  gainNode: GainNode | null;
  analyserNode: AnalyserNode | null;
  analyserBuffer: Uint8Array<ArrayBuffer>;
  isSpeaking: boolean;
  currentRms: number;
}

/**
 * Computes normalized time-domain RMS from an 8-bit unsigned audio buffer (0..255, center 128).
 * rms = Math.sqrt(sum(((sample - 128) / 128)^2) / length)
 */
export function computeRms(timeDomainData: Uint8Array): number {
  if (timeDomainData.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < timeDomainData.length; i++) {
    const normalized = (timeDomainData[i] - 128) / 128;
    sumSq += normalized * normalized;
  }
  return Math.sqrt(sumSq / timeDomainData.length);
}

export class AudioMixer {
  public static readonly DEFAULT_VOICE_THRESHOLD = 0.035;
  public static readonly DEFAULT_DUCKED_RATIO = 0.25;
  public static readonly DEFAULT_RELEASE_HOLD_MS = 400;
  public static readonly LOOP_INTERVAL_MS = 40; // 25Hz

  private ctx: AudioContext | null = null;
  private videoSourceNode: MediaElementAudioSourceNode | null = null;
  private videoSources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();
  private attachedVideo: HTMLMediaElement | null = null;
  private nativeVideoOutput: ((volume: number) => void) | null = null;
  private videoGainNode: GainNode | null = null;
  private peerTracks: Map<string, PeerAudioTrack> = new Map();

  private masterVideoVolume: number = 1.0;
  private duckedRatio: number = AudioMixer.DEFAULT_DUCKED_RATIO;
  private voiceThreshold: number = AudioMixer.DEFAULT_VOICE_THRESHOLD;
  private autoDuckEnabled: boolean = true;

  private isDucked: boolean = false;
  private lastSpeechTimestamp: number = 0;
  private duckingLoopTimer: ReturnType<typeof setInterval> | null = null;

  public onPeerSpeakingChange?: (peerId: string, isSpeaking: boolean, rms: number) => void;

  constructor(customContext?: AudioContext) {
    if (customContext) {
      this.ctx = customContext;
    } else if (typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }

    if (this.ctx) {
      this.videoGainNode = this.ctx.createGain();
      this.videoGainNode.gain.setValueAtTime(this.masterVideoVolume, this.ctx.currentTime);
      this.videoGainNode.connect(this.ctx.destination);
    }

  }

  /**
   * Single explicit user-gesture audio unlock method for Android WebView & Browser policies.
   */
  public async resumeContext(): Promise<void> {
    this.startDuckingLoop();
    if (this.ctx && this.ctx.state === "suspended") {
      await this.ctx.resume();
    }
  }

  public getContextState(): AudioContextState | "unavailable" {
    return this.ctx ? this.ctx.state : "unavailable";
  }

  /**
   * Connects an HTML5 <video> element to the Web Audio gain chain.
   */
  public attachVideoElement(videoEl: HTMLMediaElement): void {
    if (!this.ctx || !this.videoGainNode) return;
    if (this.attachedVideo !== videoEl) {
      this.detachVideoElement();
      try {
        this.videoSourceNode = this.videoSources.get(videoEl) ?? this.ctx.createMediaElementSource(videoEl);
        this.videoSources.set(videoEl, this.videoSourceNode);
        this.attachedVideo = videoEl;
        this.videoSourceNode.connect(this.videoGainNode);
      } catch (e) {
        // May already be connected or mocked
        console.warn("Could not create media element source:", e);
      }
    }
  }

  public detachVideoElement(): void {
    this.videoSourceNode?.disconnect();
    this.videoSourceNode = null;
    this.attachedVideo = null;
  }
  /** Native mpv owns movie audio; Web Audio continues to own remote voice. */
  public setNativeVideoOutput(output: ((volume: number) => void) | null): void {
    this.nativeVideoOutput = output;
    output?.(this.masterVideoVolume * (this.isDucked ? this.duckedRatio : 1));
  }

  public resetSession(): void {
    if (this.duckingLoopTimer !== null) clearInterval(this.duckingLoopTimer);
    this.duckingLoopTimer = null;
    for (const peerId of [...this.peerTracks.keys()]) this.removePeerStream(peerId);
    this.detachVideoElement();
    this.lastSpeechTimestamp = 0;
    this.releaseDucking();
  }

  /**
   * Connects a remote peer's MediaStream to a dedicated Gain and Analyser node.
   */
  public attachPeerStream(peerId: string, stream: MediaStream): void {
    if (this.peerTracks.has(peerId)) {
      this.removePeerStream(peerId);
    }

    let sourceNode: MediaStreamAudioSourceNode | null = null;
    let gainNode: GainNode | null = null;
    let analyserNode: AnalyserNode | null = null;
    let analyserBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(256) as Uint8Array<ArrayBuffer>;

    if (this.ctx) {
      try {
        sourceNode = this.ctx.createMediaStreamSource(stream);
        gainNode = this.ctx.createGain();
        gainNode.gain.setValueAtTime(1.0, this.ctx.currentTime);

        analyserNode = this.ctx.createAnalyser();
        analyserNode.fftSize = 256;
        analyserBuffer = new Uint8Array(analyserNode.frequencyBinCount) as Uint8Array<ArrayBuffer>;

        sourceNode.connect(gainNode);
        gainNode.connect(analyserNode);
        analyserNode.connect(this.ctx.destination);
      } catch (e) {
        console.warn("Could not create media stream source for peer:", peerId, e);
      }
    }

    let audioElement: HTMLAudioElement | null = null;
    const isJsdom = typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent || "");
    if (typeof document !== "undefined" && !isJsdom) {
      try {
        audioElement = document.createElement("audio");
        audioElement.muted = true; // Keeps Chrome WebRTC audio thread active without doubling
        audioElement.autoplay = true;
        audioElement.setAttribute("playsinline", "true");
        if (stream && typeof stream === "object") {
          audioElement.srcObject = stream;
        }
        if (typeof audioElement.play === "function") {
          void audioElement.play().catch(() => {});
        }
      } catch {
        // Ignore mock/headless environments
      }
    }

    const track: PeerAudioTrack = {
      peerId,
      stream,
      audioElement,
      sourceNode,
      gainNode,
      analyserNode,
      analyserBuffer,
      isSpeaking: false,
      currentRms: 0,
    };

    this.peerTracks.set(peerId, track);
  }

  public removePeerStream(peerId: string): void {
    const track = this.peerTracks.get(peerId);
    if (!track) return;

    if (track.audioElement) {
      try {
        track.audioElement.pause();
        track.audioElement.srcObject = null;
        track.audioElement.remove();
      } catch {
        // Ignore element cleanup errors
      }
    }

    try {
      track.sourceNode?.disconnect();
      track.gainNode?.disconnect();
      track.analyserNode?.disconnect();
    } catch {
      // Ignore disconnect errors
    }

    this.peerTracks.delete(peerId);
  }

  public setMasterVideoVolume(volume: number): void {
    this.masterVideoVolume = Math.max(0, Math.min(1.0, volume));
    this.nativeVideoOutput?.(this.masterVideoVolume * (this.isDucked ? this.duckedRatio : 1));
    if (!this.isDucked && this.videoGainNode && this.ctx) {
      this.videoGainNode.gain.setTargetAtTime(this.masterVideoVolume, this.ctx.currentTime, 0.05);
    }
  }

  public setAutoDuckEnabled(enabled: boolean): void {
    this.autoDuckEnabled = enabled;
    if (!enabled && this.isDucked) {
      this.releaseDucking();
    }
  }

  public isAutoDuckEnabled(): boolean {
    return this.autoDuckEnabled;
  }

  public setDuckedRatio(ratio: number): void {
    this.duckedRatio = Math.max(0.1, Math.min(1.0, ratio));
  }

  public getDuckedRatio(): number {
    return this.duckedRatio;
  }

  public setVoiceThreshold(threshold: number): void {
    this.voiceThreshold = Math.max(0.001, Math.min(1.0, threshold));
  }

  public getVoiceThreshold(): number {
    return this.voiceThreshold;
  }

  public getIsDucked(): boolean {
    return this.isDucked;
  }

  public getPeerSpeaking(peerId: string): boolean {
    return this.peerTracks.get(peerId)?.isSpeaking ?? false;
  }

  public getPeerRms(peerId: string): number {
    return this.peerTracks.get(peerId)?.currentRms ?? 0;
  }

  /**
   * Executes a single evaluation step of the 25Hz voice RMS calculation and auto-ducking state machine.
   */
  public evaluateDuckingStep(nowMs: number = Date.now()): void {
    let anyPeerSpeaking = false;

    for (const [peerId, track] of this.peerTracks) {
      if (track.analyserNode) {
        track.analyserNode.getByteTimeDomainData(track.analyserBuffer);
        track.currentRms = computeRms(track.analyserBuffer);
      }

      const wasSpeaking = track.isSpeaking;
      track.isSpeaking = track.currentRms > this.voiceThreshold;

      if (track.isSpeaking !== wasSpeaking) {
        this.onPeerSpeakingChange?.(peerId, track.isSpeaking, track.currentRms);
      }

      if (track.isSpeaking) {
        anyPeerSpeaking = true;
      }
    }

    if (!this.autoDuckEnabled) return;

    if (anyPeerSpeaking) {
      this.lastSpeechTimestamp = nowMs;
      if (!this.isDucked) {
        this.applyDucking();
      }
    } else if (this.isDucked) {
      // Release ramp if all peers have been below threshold for 400ms
      if (nowMs - this.lastSpeechTimestamp >= AudioMixer.DEFAULT_RELEASE_HOLD_MS) {
        this.releaseDucking();
      }
    }
  }

  /**
   * For testing without real audio hardware: manually inject simulated RMS for a peer.
   */
  public injectPeerRms(peerId: string, rms: number): void {
    const track = this.peerTracks.get(peerId);
    if (track) {
      track.currentRms = rms;
    }
  }

  private applyDucking(): void {
    this.isDucked = true;
    this.nativeVideoOutput?.(this.masterVideoVolume * this.duckedRatio);
    if (this.videoGainNode && this.ctx) {
      const targetGain = this.masterVideoVolume * this.duckedRatio;
      this.videoGainNode.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.05);
    }
  }

  private releaseDucking(): void {
    this.isDucked = false;
    this.nativeVideoOutput?.(this.masterVideoVolume);
    if (this.videoGainNode && this.ctx) {
      this.videoGainNode.gain.setTargetAtTime(this.masterVideoVolume, this.ctx.currentTime, 0.15);
    }
  }

  private startDuckingLoop(): void {
    if (this.duckingLoopTimer) return;
    this.duckingLoopTimer = setInterval(() => {
      this.evaluateDuckingStep();
    }, AudioMixer.LOOP_INTERVAL_MS);
  }

  public destroy(): void {
    if (this.duckingLoopTimer) {
      clearInterval(this.duckingLoopTimer);
      this.duckingLoopTimer = null;
    }
    for (const peerId of this.peerTracks.keys()) {
      this.removePeerStream(peerId);
    }
    try {
      this.videoSourceNode?.disconnect();
      this.videoGainNode?.disconnect();
      if (this.ctx && this.ctx.state !== "closed") {
        void this.ctx.close();
      }
    } catch {
      // Ignore cleanup error
    }
  }
}
