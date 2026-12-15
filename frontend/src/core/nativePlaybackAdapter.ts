import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { PlaybackAdapter } from "./playbackAdapter.ts";
import type { AudioTrackInfo, SubtitleTrack } from "./mkvDemuxer.ts";
export interface NativeState {
  position: number; duration: number; paused: boolean; rate: number; ready: boolean; seeking: boolean;
  tracks: Array<{ id: number; kind: string; language?: string; title?: string; selected: boolean; codec?: string; external?: boolean }>;
}
interface Update { session: string; token: string; state: NativeState; error: string | null; ended: boolean }
export interface NativeBridge {
  call(session: string, action: Record<string, unknown>): Promise<void>;
  subscribe(callback: (update: Update) => void): Promise<() => void>;
}
const bridge: NativeBridge = {
  call: (session, action) => invoke("native_playback", { session, action }),
  subscribe: callback => listen<Update>("native-playback", event => callback(event.payload)),
};
/** Native frames/audio stay outside JS. Commands serialize; getters use cached state. */
export class NativePlaybackAdapter implements PlaybackAdapter {
  session: string = crypto.randomUUID();
  private token = "";
  private state: NativeState = { position: 0, duration: 0, paused: true, rate: 1, ready: false, seeking: false, tracks: [] };
  private failure: string | null = null;
  private listeners = new Map<string, Set<EventListener>>();
  private queue: Promise<void>;
  private off?: () => void;
  private destroyed = false;
  private observedAt = performance.now();
  private ended = false;
  private pendingSeek: number | null = null;
  private decodedSeekTarget: number | null = null;
  private volume = 1;
  private videoSize: 'fit'|'fill'|'stretch' = 'fit';
  private source: string | null = null;
  private suspended = false;
  private restorePosition: number | null = null;
  private restoreAudio: number | null = null;
  private restoreSubtitle: number | null = null;
  private externalSubtitle: SubtitleTrack | null = null;
  private subtitleDelay = 0;
  private resizeSurface = (event: Event): void => {
    const size = (event as CustomEvent<{ width: number; height: number }>).detail;
    if (!this.destroyed && !this.suspended && this.token && size && Number.isFinite(size.width) && Number.isFinite(size.height)) {
      void this.command({ kind: "surfaceSize", width: size.width, height: size.height }).catch(() => {});
    }
  };
  constructor(private native: NativeBridge = bridge) {
    window.addEventListener("native-surface-size", this.resizeSurface);
    this.queue = native.subscribe(update => this.accept(update)).then(off => { if (this.destroyed) off(); else this.off = off; });
  }
  get position(): number {
    const advance = !this.state.paused && this.ready ? Math.min(0.25, (performance.now() - this.observedAt) / 1000) * this.rate : 0;
    return Math.min(this.duration || Infinity, this.state.position + advance);
  }
  get duration(): number { return this.state.duration; }
  get paused(): boolean { return this.state.paused; }
  get rate(): number { return this.state.rate; }
  get ready(): boolean { return this.state.ready && !this.state.seeking && !this.error; }
  get error(): string | null { return this.failure; }
  private fire(name: string): void { for (const fn of this.listeners.get(name) ?? []) fn(new Event(name)); }
  private accept(update: Update): void {
    if (this.destroyed || this.suspended || update.session !== this.session || update.token !== this.token) return;
    const previous = this.state, wasReady = this.ready;
    this.state = update.state; this.observedAt = performance.now(); this.failure = update.error;
    if (this.restorePosition !== null && this.state.ready && !this.state.seeking) {
      const position = this.restorePosition; this.restorePosition = null;
      if (this.restoreAudio !== null) this.selectAudioTrack(String(this.restoreAudio));
      if (this.externalSubtitle) void this.setSubtitle(this.externalSubtitle).catch(() => {});
      else if (this.restoreSubtitle !== null) void this.setSubtitle(this.subtitleTracks().find(t => t.id === `native:${this.restoreSubtitle}`) ?? null).catch(() => {});
      this.setSubtitleDelay(this.subtitleDelay);
      this.restoreAudio = null; this.restoreSubtitle = null;
      this.fire("loadedmetadata");
      if (Math.abs(this.state.position - position) >= 0.015) { this.seek(position); return; }
    }
    if (this.pendingSeek !== null) {
      if (!this.state.seeking && Math.abs(this.state.position - this.pendingSeek) < 0.25) { this.decodedSeekTarget = this.pendingSeek; this.pendingSeek = null; }
      else this.state = { ...this.state, ready: false, seeking: true };
    }
    if (this.failure) this.fire("error");
    if (previous.duration !== this.duration || JSON.stringify(previous.tracks) !== JSON.stringify(this.state.tracks)) this.fire("loadedmetadata");
    this.fire("timeupdate");
    if (!wasReady && this.ready) this.fire("canplay"); else if (wasReady && !this.ready) this.fire("waiting");
    if (update.ended && !this.ended) this.fire("ended");
    this.ended = update.ended;
  }
  private command(action: Record<string, unknown>, report = true): Promise<void> {
    const session = this.session;
    const next = this.queue.then(() => this.native.call(session, action));
    this.queue = next.catch(error => { if (report && !this.destroyed && !this.suspended && session === this.session) { this.failure = String(error); this.fire("error"); } });
    return next;
  }
  load(source: string | null): void {
    if (this.destroyed) return;
    if (source !== this.source) {
      this.decodedSeekTarget = null;
      this.externalSubtitle = null;
      this.restorePosition = null; this.restoreAudio = null; this.restoreSubtitle = null;
      if (this.suspended) this.state = { ...this.state, position: 0, duration: 0, ready: false, tracks: [] };
    }
    this.source = source;
    if (this.suspended && source) return;
    if (!source) {
      this.failure = null; this.pendingSeek = null; this.ended = false;
      this.token = ""; this.state = { ...this.state, ready: false, paused: true, duration: 0, position: 0, tracks: [] };
      void this.command({ kind: "close" }).catch(() => {}); return;
    }
    const uri = new URL(source);
    const local = (uri.protocol === "http:" && uri.hostname === "media.localhost") || (uri.protocol === "media:" && uri.hostname === "localhost");
    const drive = /^https?:$/.test(uri.protocol) && /^\/api\/gdrive\/stream\/[\w-]{1,256}$/.test(uri.pathname) && !uri.username && !uri.password && !uri.search && !uri.hash;
    if (!local && !drive) {
      if (this.token) { this.pause(); void this.command({ kind: 'close' }, false).catch(() => {}); }
      this.token = ''; this.state = { ...this.state, ready: false, tracks: [], duration: 0, position: 0 };
      this.failure = "Choose a selected local file or the configured broker's Drive stream."; this.fire("error"); return;
    }
    const token = local ? uri.pathname.slice(1) : source; if (token === this.token && !this.failure) return;
    this.token = token; this.failure = null; this.ended = false;
    this.pendingSeek = null;
    // A decoded frame belongs to its native player session. Resume reloads the
    // same token in a new decoder and must seek even to the exact old target.
    this.decodedSeekTarget = null;
    this.state = { ...this.state, position: 0, duration: 0, ready: false, paused: true, tracks: [] }; this.fire("waiting");
    void this.command(local ? { kind: "load", token } : { kind: 'loadDrive', url: source }).catch(() => {});
    void this.command({ kind: "volume", volume: this.volume }).catch(() => {});
    this.setVideoSize(this.videoSize);
  }
  async play(): Promise<void> {
    if (this.suspended || this.destroyed) throw Error("Return to SyncVoice before playing");
    this.decodedSeekTarget = null;
    await this.command({ kind: "play" });
  }
  pause(): void { if (!this.destroyed) { this.state = { ...this.state, paused: true }; void this.command({ kind: "pause" }).catch(() => {}); } }
  seek(seconds: number): void {
    // Room Pause (including Talk) reaches peers before they select media.
    // There is no frame to buffer until a source exists.
    if (!Number.isFinite(seconds) || this.destroyed || !this.token) return;
    // PREPARE and COMMIT intentionally repeat the target. Preserve an already
    // decoded paused frame instead of invalidating its ACK with another seek.
    if (this.ready && this.paused && (Math.abs(seconds - this.state.position) < 0.015 || seconds === this.decodedSeekTarget)) return;
    this.decodedSeekTarget = null;
    this.pendingSeek = Math.max(0, seconds);
    this.state = { ...this.state, seeking: true, ready: false }; this.fire("waiting");
    void this.command({ kind: "seek", seconds: Math.max(0, seconds) }).catch(() => {});
  }
  setRate(rate: number): void { if (Number.isFinite(rate) && !this.destroyed) void this.command({ kind: "rate", rate }).catch(() => {}); }
  setVolume(volume: number): void {
    if (!Number.isFinite(volume) || this.destroyed) return;
    this.volume = Math.max(0, Math.min(1, volume));
    void this.command({ kind: "volume", volume: this.volume }).catch(() => {});
  }
  audioTracks(): AudioTrackInfo[] {
    return this.state.tracks.filter(t => t.kind === "audio").map(t => ({ id: String(t.id), label: t.title || `Track ${t.id}`, language: t.language || "und", enabled: t.selected }));
  }
  setVideoSize(mode:'fit'|'fill'|'stretch'):void {
    this.videoSize=mode;
    if(this.token&&!this.destroyed&&!this.suspended)void this.command({kind:'videoSize',mode}).catch(()=>{});
  }
  subtitleTracks(): SubtitleTrack[] {
    return this.state.tracks.filter(t => t.kind === "sub" && !t.external).map(t => ({ id: `native:${t.id}`, name: `${t.title || `Track ${t.id}`} [${t.language || 'und'}] [${t.codec || 'subtitle'}]`, language: t.language || "und", codec: /ass|ssa/i.test(t.codec || '') ? 'ass' : 'other', codecId: t.codec, selected: t.selected }));
  }
  selectedSubtitle(): SubtitleTrack | null {
    const selected = this.state.tracks.find(t => t.kind === 'sub' && t.selected);
    return selected?.external ? this.externalSubtitle : this.subtitleTracks().find(t => t.selected) ?? null;
  }
  selectAudioTrack(id: string): boolean {
    if (!this.audioTracks().some(t => t.id === id)) return false;
    void this.command({ kind: "audio", id: Number(id) }).catch(() => {}); return true;
  }
  async setSubtitle(track: SubtitleTrack | null): Promise<void> {
    if (track?.isExternal) {
      if (!track.content || new TextEncoder().encode(track.content).length > 1024 * 1024) throw Error('External subtitle text must be at most 1 MiB.');
      this.externalSubtitle = track;
      await this.command({ kind: 'externalSubtitle', content: track.content, title: track.name.slice(0, 120) }, false);
      return;
    }
    this.externalSubtitle = null;
    if (track && !this.subtitleTracks().some(t => t.id === track.id)) throw Error('This subtitle is unavailable in the current media.');
    await this.command({ kind: "subtitle", id: track ? Number(track.id.slice(7)) : null }, false);
  }
  setSubtitleDelay(seconds: number): void {
    if (!Number.isFinite(seconds) || Math.abs(seconds) > 600) return;
    this.subtitleDelay = seconds;
    void this.command({ kind: 'subtitleDelay', seconds }).catch(() => {});
  }
  on(event: string, listener: EventListener): () => void {
    let set = this.listeners.get(event); if (!set) this.listeners.set(event, set = new Set());
    set.add(listener); return () => set.delete(listener);
  }
  suspend(): void {
    if (this.destroyed || this.suspended) return;
    this.restorePosition = this.position;
    this.restoreAudio = this.state.tracks.find(t => t.kind === "audio" && t.selected)?.id ?? null;
    this.restoreSubtitle = this.state.tracks.find(t => t.kind === "sub" && t.selected)?.id ?? null;
    this.suspended = true;
    this.state = { ...this.state, paused: true, ready: false };
    void this.command({ kind: "close" }, false).catch(() => {});
  }
  resume(): void {
    if (this.destroyed || !this.suspended) return;
    this.suspended = false;
    if (!this.source) return;
    const position = this.restorePosition ?? this.state.position;
    this.session = crypto.randomUUID(); this.token = "";
    this.load(this.source);
    this.restorePosition = position;
  }
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true; this.off?.(); this.listeners.clear();
    window.removeEventListener("native-surface-size", this.resizeSurface);
    void this.command({ kind: "close" }, false).catch(() => {});
  }
}
