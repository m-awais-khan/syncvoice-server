import JASSUB from 'jassub';
import workerUrl from 'jassub/dist/worker/worker.js?worker&url';
import wasmUrl from 'jassub/dist/wasm/jassub-worker.wasm?url';
import modernWasmUrl from 'jassub/dist/wasm/jassub-worker-modern.wasm?url';
import fallbackFontUrl from 'jassub/dist/default.woff2?url';
import type { EmbeddedFont, MkvRangeSource } from './mkvExtract.ts';
import { textToAss } from './subtitleText.ts';
export { srtToAss } from './subtitleText.ts';
export interface SubtitleTrack {
  id: string; trackNumber?: number; name: string; language?: string;
  codec: 'ass' | 'srt' | 'vtt' | 'other'; codecId?: string; content?: string;
  isExternal?: boolean; fonts?: EmbeddedFont[]; warning?: string; selected?: boolean;
}
export interface AudioTrackInfo { id: string; label: string; language: string; enabled: boolean }

/** One owned worker per scan; termination cancels reads/parsing on replacement. */
export async function parseMkvSubtitleTracks(file: Blob | MkvRangeSource, signal?: AbortSignal): Promise<SubtitleTrack[]> {
  signal?.throwIfAborted();
  if (file.size < 4) return [];
  if (typeof Worker === 'undefined') {
    // Small test blobs remain usable in jsdom. Product parsing requires a worker.
    if (import.meta.env.MODE === 'test' && !('url' in file)) {
      const bytes = new Uint8Array(await read(file, false) as ArrayBuffer);
      if (bytes.length >= 4 && new DataView(bytes.buffer).getUint32(0) !== 0x1a45dfa3) return [];
    }
    throw Error('Subtitle extraction requires Web Workers. Use the native player.');
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./mkvExtract.worker.ts', import.meta.url), { type: 'module' });
    const finish = () => { worker.terminate(); signal?.removeEventListener('abort', abort); };
    const abort = () => { finish(); reject(signal?.reason ?? new DOMException('Cancelled', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = event => { finish(); event.data.error ? reject(Error(event.data.error)) : resolve(event.data.tracks); };
    worker.onerror = () => { finish(); reject(Error('Subtitle extraction worker failed. Try native playback.')); };
    try { worker.postMessage(file); } catch (error) { finish(); reject(error); }
  });
}
async function read(file: Blob, text: boolean): Promise<string | ArrayBuffer> {
  if (text && file.text) return file.text();
  if (!text && file.arrayBuffer) return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result as string | ArrayBuffer); reader.onerror = () => reject(reader.error);
    if (text) reader.readAsText(file); else reader.readAsArrayBuffer(file);
  });
}
export async function loadExternalSubtitleFile(file: File): Promise<SubtitleTrack> {
  if (file.size > 1024 * 1024) throw Error('External subtitles must be at most 1 MiB.');
  const ext = file.name.split('.').pop()?.toLowerCase(), text = (await read(file, true) as string).replace(/^\uFEFF/, '');
  if (!['ass', 'ssa', 'srt', 'vtt'].includes(ext || '')) throw Error('Choose an ASS, SSA, SRT or WebVTT subtitle.');
  const codec = ext === 'ssa' ? 'ass' : ext as 'ass' | 'srt' | 'vtt';
  if (codec === 'ass' && !/\[Script Info\]/i.test(text)) throw Error('Invalid ASS/SSA subtitle header.');
  return { id: `external-${crypto.randomUUID()}`, name: `External: ${file.name}`, codec,
    content: codec === 'ass' ? text : textToAss(text, codec === 'vtt'), isExternal: true };
}

export class SubtitleRenderer {
  private instance: JASSUB | null = null;
  private track: SubtitleTrack | null = null;
  private video: HTMLVideoElement | null = null;
  private generation = 0;
  private delay = 0;
  private repaint = () => { void this.redraw().catch(error => console.warn('Subtitle redraw failed', error)); };
  private async redraw(): Promise<void> {
    if (this.instance && this.video && this.track && this.video.videoWidth && this.video.videoHeight) {
      await this.instance.manualRender({ mediaTime: this.video.currentTime, width: this.video.videoWidth, height: this.video.videoHeight, expectedDisplayTime: performance.now() }, true);
    }
  }
  public async attachTrack(video: HTMLVideoElement, track: SubtitleTrack): Promise<void> {
    this.destroy(); const generation = this.generation; this.video = video;
    if (!track.content) throw Error(track.warning || 'This subtitle track has no supported timed cues. Use native playback.');
    try {
      const instance = new JASSUB({ video, subContent: track.content, workerUrl, wasmUrl, modernWasmUrl,
        availableFonts: { 'liberation sans': fallbackFontUrl }, defaultFont: 'liberation sans', queryFonts: false,
        fonts: track.fonts?.map(font => font.data.slice()), timeOffset: -this.delay });
      this.instance = instance; await instance.ready;
      if (generation !== this.generation) return;
      await instance.resize(true);
      if (generation === this.generation) {
        this.track = track; video.addEventListener('seeked', this.repaint);
        await this.redraw();
      }
    } catch (error) {
      if (generation !== this.generation) return;
      this.destroy(); throw Error(`Subtitle renderer failed: ${String(error)}`);
    }
  }
  setDelay(seconds: number): void {
    this.delay = seconds;
    if (this.instance) { this.instance.timeOffset = -seconds; this.repaint(); }
  }
  getCurrentTrack(): SubtitleTrack | null { return this.track; }
  getVideoElement(): HTMLVideoElement | null { return this.video; }
  destroy(): void {
    this.generation++;
    this.video?.removeEventListener('seeked', this.repaint);
    if (this.instance) void this.instance.destroy().catch(error => console.warn('Subtitle cleanup failed', error));
    this.instance = null; this.track = null; this.video = null;
  }
}
