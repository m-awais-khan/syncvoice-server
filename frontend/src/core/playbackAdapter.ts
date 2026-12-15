import type { AudioTrackInfo, SubtitleTrack } from "./mkvDemuxer.ts";

export interface PlaybackAdapter {
  readonly position: number;
  readonly duration: number;
  readonly rate: number;
  readonly paused: boolean;
  readonly ready: boolean;
  readonly error: string | null;
  load(source: string | null): void;
  play(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;
  setRate(rate: number): void;
  setVolume(volume: number): void;
  audioTracks(): AudioTrackInfo[];
  selectAudioTrack(id: string): boolean;
  setSubtitle(track: SubtitleTrack | null): Promise<void>;
  setSubtitleDelay?(seconds: number): void;
  on(event: string, listener: EventListener): () => void;
  destroy(): void;
}

interface Track { id: string; label: string; language: string; enabled: boolean }
type TrackMedia = HTMLVideoElement & { audioTracks?: ArrayLike<Track> };

/** Direct WebView implementation. No timers, polling, IPC, or extra frame queue. */
export class WebViewPlaybackAdapter implements PlaybackAdapter {
  private listeners = new Set<() => void>();
  constructor(private video: HTMLVideoElement, private output?: {
    setVolume: (volume: number) => void;
    setSubtitle: (track: SubtitleTrack | null) => Promise<void>;
    setSubtitleDelay?: (seconds: number) => void;
  }, private requireVideoTrack = false) {}
  get position(): number { return this.video.currentTime; }
  get duration(): number { return Number.isFinite(this.video.duration) ? this.video.duration : 0; }
  get rate(): number { return this.video.playbackRate; }
  get paused(): boolean { return this.video.paused; }
  get ready(): boolean { return this.video.readyState >= 3 && !this.video.seeking && !this.error; }
  get error(): string | null {
    if (this.video.error) return `Media error ${this.video.error.code}: ${this.video.error.message || "Unsupported file or stream"}`;
    if (this.requireVideoTrack && this.video.readyState >= 2 && !this.video.videoWidth && !this.video.videoHeight) {
      return "This WebView cannot decode the video track. Choose a compatible H.264/AAC MP4 file.";
    }
    return null;
  }
  load(source: string | null): void {
    this.video.crossOrigin = "anonymous";
    if (source && this.video.getAttribute("src") !== source) this.video.src = source;
    else if (!source && this.video.hasAttribute("src")) {
      this.video.pause(); this.video.removeAttribute("src"); this.video.load();
    }
  }
  async play(): Promise<void> { await this.video.play(); }
  pause(): void { this.video.pause(); }
  seek(seconds: number): void {
    if (!Number.isFinite(seconds)) return;
    // Before metadata, currentTime records the requested default start position.
    this.video.currentTime = Math.max(0, this.duration > 0 ? Math.min(seconds, this.duration) : seconds);
  }
  setRate(rate: number): void { if (Number.isFinite(rate) && rate > 0) this.video.playbackRate = rate; }
  setVolume(volume: number): void {
    const level = Math.max(0, Math.min(1, volume));
    if (this.output) this.output.setVolume(level); else this.video.volume = level;
  }
  audioTracks(): AudioTrackInfo[] {
    return Array.from((this.video as TrackMedia).audioTracks ?? []).map((track, index) => ({
      id: track.id || String(index), label: track.label || `Track ${index + 1}`, language: track.language || "und", enabled: track.enabled,
    }));
  }
  selectAudioTrack(id: string): boolean {
    const tracks = Array.from((this.video as TrackMedia).audioTracks ?? []);
    const selected = tracks.find((track, index) => (track.id || String(index)) === id);
    if (!selected) return false;
    tracks.forEach((track) => { track.enabled = track === selected; });
    return true;
  }
  async setSubtitle(track: SubtitleTrack | null): Promise<void> {
    if (!this.output && track) throw new Error("No subtitle renderer is attached");
    await this.output?.setSubtitle(track);
  }
  setSubtitleDelay(seconds: number): void { this.output?.setSubtitleDelay?.(seconds); }
  on(event: string, listener: EventListener): () => void {
    this.video.addEventListener(event, listener);
    const tracks = (this.video as TrackMedia).audioTracks as (ArrayLike<Track> & Partial<EventTarget>) | undefined;
    const trackEvents = event === 'trackchange' ? ['change', 'addtrack', 'removetrack'] : [];
    for (const name of trackEvents) tracks?.addEventListener?.(name, listener);
    const off = () => { this.video.removeEventListener(event, listener); for (const name of trackEvents) tracks?.removeEventListener?.(name, listener); this.listeners.delete(off); };
    this.listeners.add(off);
    return off;
  }
  destroy(): void {
    for (const off of [...this.listeners]) off();
    this.pause(); this.load(null);
  }
}
