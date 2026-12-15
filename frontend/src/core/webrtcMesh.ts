import type { ClientMessage, PacketEnvelope } from "../types/protocol.ts";
import { verifyNativeMicrophoneAccess } from "./nativeRuntime.ts";

export interface WebRtcCallbacks {
  sendSignalingMessage: (msg: ClientMessage) => void;
  onRemoteStream: (peerId: string, stream: MediaStream) => void;
  onRemoteStreamRemoved: (peerId: string) => void;
  onDataChannelPacket: (packet: unknown, fromPeerId: string) => void;
  onDataChannelOpen?: (peerId: string) => void;
  onDataChannelClose?: (peerId: string) => void;
}

export interface PeerConnectionEntry {
  peerId: string;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  isPolite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  signalingQueue: Promise<void>;
  restartTimer: ReturnType<typeof setTimeout> | null;
  restartAttempts: number;
  remoteStream: MediaStream | null;
}

export const DEFAULT_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

export class WebRtcMesh {
  private localPeerId: string;
  private callbacks: WebRtcCallbacks;
  private rtcConfig: RTCConfiguration;
  private peers: Map<string, PeerConnectionEntry> = new Map();

  private localStream: MediaStream | null = null;
  private isMuted: boolean = true;
  private destroyed = false;
  private microphoneRequest: Promise<MediaStream | null> | null = null;
  private microphoneGeneration = 0;

  constructor(localPeerId: string, callbacks: WebRtcCallbacks, config: RTCConfiguration = DEFAULT_RTC_CONFIG) {
    this.localPeerId = localPeerId;
    this.callbacks = callbacks;
    this.rtcConfig = config;
  }

  /**
   * Initializes local user microphone stream with echo cancellation and auto gain.
   */
  public async initMicrophone(audioDeviceId?: string): Promise<MediaStream | null> {
    if (this.destroyed) return null;
    if (this.localStream) return this.localStream;
    if (this.microphoneRequest) return this.microphoneRequest;
    this.microphoneRequest = this.captureMicrophone(audioDeviceId);
    try { return await this.microphoneRequest; }
    finally { this.microphoneRequest = null; }
  }

  private async captureMicrophone(audioDeviceId?: string): Promise<MediaStream | null> {
    const generation = this.microphoneGeneration;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      console.warn("navigator.mediaDevices.getUserMedia is unavailable in current environment");
      return null;
    }

    try {
      const constraints: MediaStreamConstraints = {
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          deviceId: audioDeviceId ? { exact: audioDeviceId } : undefined,
        },
        video: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (this.destroyed || generation !== this.microphoneGeneration) { stream.getTracks().forEach((track) => track.stop()); return null; }
      try {
        if (!await verifyNativeMicrophoneAccess()) throw new Error("Android microphone access is denied");
      } catch (error) { stream.getTracks().forEach(track => track.stop()); throw error; }
      if (this.destroyed || generation !== this.microphoneGeneration) { stream.getTracks().forEach(track => track.stop()); return null; }
      this.localStream = stream;
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = !this.isMuted;
      });

      // Add tracks to any existing peer connections
      for (const entry of this.peers.values()) {
        this.attachLocalTracksToPc(entry.pc);
      }

      return this.localStream;
    } catch (e) {
      console.warn("Could not access microphone:", e);
      return null;
    }
  }

  public getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  /** Release capture, including late permission results. A disabled track can retain Bluetooth HFP. */
  public releaseMicrophone(): void {
    this.microphoneGeneration++;
    this.isMuted = true;
    const stream = this.localStream;
    this.localStream = null;
    if (!stream) return;
    for (const entry of this.peers.values()) {
      for (const sender of entry.pc.getSenders()) {
        if (sender.track && stream.getTracks().includes(sender.track)) void sender.replaceTrack(null).catch(() => {});
      }
    }
    stream.getTracks().forEach((track) => track.stop());
  }

  public setMicMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
  }

  public isMicMuted(): boolean {
    return this.isMuted;
  }

  /**
   * Connects to a remote peer using W3C Perfect Negotiation.
   */
  public connectToPeer(remotePeerId: string): PeerConnectionEntry {
    if (this.destroyed) throw new Error("WebRTC mesh has been destroyed");
    if (this.peers.has(remotePeerId)) {
      return this.peers.get(remotePeerId)!;
    }

    const isPolite = this.localPeerId < remotePeerId;

    if (typeof RTCPeerConnection === "undefined") {
      throw new Error("RTCPeerConnection is not supported in this environment");
    }

    const pc = new RTCPeerConnection(this.rtcConfig);

    const entry: PeerConnectionEntry = {
      peerId: remotePeerId,
      pc,
      dc: null,
      isPolite,
      makingOffer: false,
      ignoreOffer: false,
      pendingCandidates: [], signalingQueue: Promise.resolve(), restartTimer: null, restartAttempts: 0,
      remoteStream: null,
    };
    this.peers.set(remotePeerId, entry);

    // 1. Attach local audio tracks if available
    this.attachLocalTracksToPc(pc);

    // 2. Offer side creates DataChannel
    if (!isPolite) {
      const dc = pc.createDataChannel("syncvoice-p2p", { ordered: true });
      this.setupDataChannel(entry, dc);
    }

    // 3. Answer side handles DataChannel
    pc.ondatachannel = (event) => {
      this.setupDataChannel(entry, event.channel);
    };

    // 4. Remote audio stream
    pc.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        entry.remoteStream = event.streams[0];
        this.callbacks.onRemoteStream(remotePeerId, event.streams[0]);
      } else {
        const stream = new MediaStream([event.track]);
        entry.remoteStream = stream;
        this.callbacks.onRemoteStream(remotePeerId, stream);
      }
    };

    // 5. ICE candidate exchange
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.sendSignalingMessage({
          type: "ICE_CANDIDATE",
          target_peer_id: remotePeerId,
          candidate: event.candidate.candidate,
          sdp_mid: event.candidate.sdpMid,
          sdp_m_line_index: event.candidate.sdpMLineIndex ?? null,
        });
      }
    };

    // 6. Perfect Negotiation: negotiationneeded
    pc.onnegotiationneeded = () => this.serialize(entry, async () => {
      if (this.destroyed || this.peers.get(remotePeerId) !== entry) return;
      if (pc.signalingState !== "stable") return;
      try {
        entry.makingOffer = true;
        await pc.setLocalDescription();
        if (!this.destroyed && pc.localDescription) {
          this.callbacks.sendSignalingMessage({
            type: "WEBRTC_OFFER",
            target_peer_id: remotePeerId,
            sdp: pc.localDescription.sdp,
          });
        }
      } catch (err) {
        console.error(`Negotiation needed error with ${remotePeerId}:`, err);
      } finally {
        entry.makingOffer = false;
      }
    });

    pc.onconnectionstatechange = () => {
      if (this.destroyed) return;
      if (pc.connectionState === "connected") {
        if (entry.restartTimer !== null) clearTimeout(entry.restartTimer);
        entry.restartTimer = null; entry.restartAttempts = 0;
        if (entry.remoteStream) this.callbacks.onRemoteStream(remotePeerId, entry.remoteStream);
      }
      if (pc.connectionState === "disconnected" || pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.callbacks.onRemoteStreamRemoved(remotePeerId);
        if (pc.connectionState !== "closed") this.scheduleIceRestart(entry);
      }
    };

    return entry;
  }

  private attachLocalTracksToPc(pc: RTCPeerConnection): void {
    if (!this.localStream) return;
    const senders = pc.getSenders();
    this.localStream.getAudioTracks().forEach((track) => {
      const alreadyAdded = senders.some((s) => s.track === track);
      if (!alreadyAdded) {
        try {
          // replaceTrack does not change a receive-only negotiated direction.
          // Reuse only an already-sending audio slot; addTrack promotes a
          // receive-only slot and triggers the required offer/answer exchange.
          const idleSender = pc.getTransceivers().find(transceiver =>
            !transceiver.sender.track &&
            transceiver.receiver.track.kind === track.kind &&
            ["sendrecv", "sendonly"].includes(transceiver.direction) &&
            ["sendrecv", "sendonly"].includes(transceiver.currentDirection ?? "")
          )?.sender;
          if (idleSender) void idleSender.replaceTrack(track).catch((error: unknown) => console.warn("Could not replace microphone track", error));
          else pc.addTrack(track, this.localStream!);
        } catch (e) {
          console.warn("Could not add track to RTCPeerConnection:", e);
        }
      }
    });
  }

  private setupDataChannel(entry: PeerConnectionEntry, dc: RTCDataChannel): void {
    if (dc.label !== "syncvoice-p2p") { dc.close(); return; }
    if (entry.dc && entry.dc !== dc) entry.dc.close();
    entry.dc = dc;

    dc.onopen = () => {
      if (!this.destroyed && entry.dc === dc) this.callbacks.onDataChannelOpen?.(entry.peerId);
    };

    dc.onclose = () => {
      this.callbacks.onDataChannelClose?.(entry.peerId);
    };

    dc.onmessage = (event: MessageEvent<string>) => {
      if (this.destroyed || entry.dc !== dc || typeof event.data !== "string" || event.data.length > 128 * 1024) return;
      try {
        const packet: unknown = JSON.parse(event.data);
        this.callbacks.onDataChannelPacket(packet, entry.peerId);
      } catch (e) {
        console.warn("Failed to parse incoming P2P packet:", e);
      }
    };
  }

  /**
   * Handles incoming WebRTC Offer from remote peer via signaling server.
   */
  public async handleOffer(fromPeerId: string, sdp: string): Promise<void> {
    const entry = this.connectToPeer(fromPeerId);
    return this.serialize(entry, async () => {
    const offerCollision = entry.makingOffer || entry.pc.signalingState !== "stable";
    entry.ignoreOffer = !entry.isPolite && offerCollision;

    if (entry.ignoreOffer) {
      console.debug(`Ignoring colliding offer from ${fromPeerId}`);
      return;
    }

    await entry.pc.setRemoteDescription({ type: "offer", sdp });
    await this.flushCandidates(entry);
    await entry.pc.setLocalDescription();

    if (!this.destroyed && entry.pc.localDescription) {
      this.callbacks.sendSignalingMessage({
        type: "WEBRTC_ANSWER",
        target_peer_id: fromPeerId,
        sdp: entry.pc.localDescription.sdp,
      });
    }
    });
  }

  /**
   * Handles incoming WebRTC Answer from remote peer via signaling server.
   */
  public async handleAnswer(fromPeerId: string, sdp: string): Promise<void> {
    const entry = this.peers.get(fromPeerId);
    if (!entry) return;
    return this.serialize(entry, async () => {
    if (entry.pc.signalingState === "have-local-offer") {
      await entry.pc.setRemoteDescription({ type: "answer", sdp });
      await this.flushCandidates(entry);
    }
    });
  }

  /**
   * Handles incoming ICE Candidate from remote peer.
   */
  public async handleIceCandidate(
    fromPeerId: string,
    candidate: string,
    sdpMid?: string | null,
    sdpMLineIndex?: number | null
  ): Promise<void> {
    const entry = this.connectToPeer(fromPeerId);
    return this.serialize(entry, async () => {
      if (entry.ignoreOffer) return;
      const ice = {
        candidate,
        sdpMid: sdpMid ?? undefined,
        sdpMLineIndex: sdpMLineIndex ?? undefined,
      };
      if (!entry.pc.remoteDescription) {
        if (entry.pendingCandidates.length < 128) entry.pendingCandidates.push(ice);
        return;
      }
      await entry.pc.addIceCandidate(ice);
    });
  }

  private serialize(entry: PeerConnectionEntry, work: () => Promise<void>): Promise<void> {
    const result = entry.signalingQueue.then(async () => {
      if (!this.destroyed && this.peers.get(entry.peerId) === entry) await work();
    });
    entry.signalingQueue = result.catch(() => {});
    return result;
  }

  private async flushCandidates(entry: PeerConnectionEntry): Promise<void> {
    for (const candidate of entry.pendingCandidates.splice(0)) await entry.pc.addIceCandidate(candidate);
  }

  private scheduleIceRestart(entry: PeerConnectionEntry): void {
    if (entry.restartTimer !== null || entry.restartAttempts >= 3) return;
    entry.restartTimer = setTimeout(() => {
      entry.restartTimer = null;
      if (this.destroyed || this.peers.get(entry.peerId) !== entry) return;
      entry.restartAttempts++;
      entry.pc.restartIce();
      this.scheduleIceRestart(entry);
    }, Math.min(1000 * 2 ** entry.restartAttempts, 5000));
  }

  /**
   * Attempt one recipient. The packet router owns targeted fallback and duplicate IDs.
   */
  public sendDirectP2P(targetPeerId: string, packet: PacketEnvelope): boolean {
    const entry = this.peers.get(targetPeerId);
    if (!this.destroyed && entry?.dc?.readyState === "open" && entry.dc.bufferedAmount < 64 * 1024) {
      try {
        entry.dc.send(JSON.stringify(packet));
        return true;
      } catch (e) {
        console.warn(`Failed to send direct packet to ${targetPeerId}:`, e);
      }
    }
    return false;
  }

  public disconnectPeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    if (entry.restartTimer !== null) clearTimeout(entry.restartTimer);
    entry.pendingCandidates = [];
    entry.remoteStream = null;
    entry.pc.onconnectionstatechange = null;
    entry.pc.onicecandidate = null;
    entry.pc.onnegotiationneeded = null;
    entry.pc.ontrack = null;
    entry.pc.ondatachannel = null;
    if (entry.dc) { entry.dc.onmessage = null; entry.dc.onopen = null; entry.dc.onclose = null; }

    try {
      entry.dc?.close();
      entry.pc.close();
    } catch {
      // Ignore
    }

    this.callbacks.onRemoteStreamRemoved(peerId);
    this.peers.delete(peerId);
  }

  public getConnectedPeerCount(): number {
    let count = 0;
    for (const entry of this.peers.values()) {
      if (entry.dc && entry.dc.readyState === "open") {
        count++;
      }
    }
    return count;
  }

  /** On-demand diagnostics only: no candidate addresses, SDP or credentials. */
  public async transportDetails(): Promise<Array<{peerId:string; channel:string; path:string}>> {
    return Promise.all([...this.peers.values()].map(async entry => {
      let path = 'Not selected';
      try {
        const stats = await entry.pc.getStats();
        stats.forEach(record => {
          if (record.type !== 'transport' || !record.selectedCandidatePairId) return;
          const pair = stats.get(record.selectedCandidatePairId);
          if (pair?.state !== 'succeeded') return;
          const local = stats.get(pair.localCandidateId), remote = stats.get(pair.remoteCandidateId);
          path = local?.candidateType === 'relay' || remote?.candidateType === 'relay' ? 'Relayed' : 'Direct';
        });
      } catch { path = 'Unavailable'; }
      return {peerId:entry.peerId, channel:entry.dc?.readyState ?? 'unavailable', path};
    }));
  }

  public destroy(): void {
    this.destroyed = true;
    this.releaseMicrophone();
    for (const peerId of Array.from(this.peers.keys())) {
      this.disconnectPeer(peerId);
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
  }
}
