import { assHeader, assTime, plainAssText } from './subtitleText.ts';
export interface EmbeddedFont { name: string; data: Uint8Array }
export interface MkvRangeSource { url: string; size: number }
export interface ExtractedTrack {
  id: string; trackNumber: number; name: string; language: string;
  codec: 'ass' | 'srt' | 'vtt' | 'other'; codecId: string; content?: string;
  fonts?: EmbeddedFont[]; warning?: string;
}
interface Element { id: number; start: number; data: number; end: number; unknown: boolean }
interface Cue { start: number; duration?: number; text: string; order: number }
interface Track { number: number; type: number; codec: string; name: string; language: string; header: string; defaultDuration?: number; compressed: boolean; cues: Cue[] }
const MB = 1024 * 1024, maxText = 16 * MB, maxFonts = 64 * MB;
const levelOne = new Set([0x1549a966, 0x1654ae6b, 0x1f43b675, 0x1941a469, 0x1c53bb6b, 0x114d9b74, 0x1254c367, 0x1043a770]);
function vint(bytes: Uint8Array, offset: number, strip = true): { value: number; length: number; unknown: boolean } {
  const first = bytes[offset]; let length = 1;
  if (!first) throw Error('Invalid EBML variable integer');
  while (!(first & (0x80 >> (length - 1)))) length++;
  if (length > (strip ? 8 : 4) || offset + length > bytes.length) throw Error('Truncated EBML integer');
  let value = strip ? first & ((0x80 >> (length - 1)) - 1) : first;
  let unknown = strip && value === ((0x80 >> (length - 1)) - 1);
  for (let i = 1; i < length; i++) { value = value * 256 + bytes[offset + i]; unknown &&= bytes[offset + i] === 255; }
  if (!unknown && !Number.isSafeInteger(value)) throw Error('EBML offset exceeds safe range');
  return { value, length, unknown };
}
/** Sparse bounded reads; media payloads/voids are skipped by their declared size. */
class Reader {
  private offset = -1; private cache = new Uint8Array(); elements = 0; retained = 0;
  constructor(private blob: Blob | MkvRangeSource, private signal?: AbortSignal) {}
  check(): void { this.signal?.throwIfAborted(); }
  async read(start: number, size: number): Promise<Uint8Array> {
    this.check();
    if (start < 0 || size < 0 || start + size > this.blob.size) throw Error('Truncated Matroska element');
    if (start >= this.offset && start + size <= this.offset + this.cache.length) return this.cache.subarray(start - this.offset, start - this.offset + size);
    this.offset = start;
    const end = Math.min(this.blob.size, start + Math.max(size, 64 * 1024));
    if ('url' in this.blob) {
      const response = await fetch(this.blob.url, { headers: { Range: `bytes=${start}-${end - 1}` }, signal: this.signal });
      if (response.status !== 206 || response.headers.get('content-range') !== `bytes ${start}-${end - 1}/${this.blob.size}`) {
        await response.body?.cancel(); throw Error('Subtitle extraction requires valid byte-range responses. Use native playback.');
      }
      const reader = response.body?.getReader(); if (!reader) throw Error('Empty subtitle range response');
      this.cache = new Uint8Array(end - start); let at = 0;
      try { for (;;) { const { done, value } = await reader.read(); if (done) break; if (at + value.length > this.cache.length) throw Error('Subtitle range response exceeded its limit'); this.cache.set(value, at); at += value.length; } }
      finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      if (at !== this.cache.length) throw Error('Truncated subtitle range response');
    } else this.cache = new Uint8Array(await this.blob.slice(start, end).arrayBuffer());
    this.check(); return this.cache.subarray(0, size);
  }
  async header(start: number, limit: number): Promise<Element> {
    if (++this.elements > 5_000_000) throw Error('Matroska element limit exceeded');
    const bytes = await this.read(start, Math.min(12, limit - start)), id = vint(bytes, 0, false), size = vint(bytes, id.length);
    const data = start + id.length + size.length, end = size.unknown ? limit : data + size.value;
    if (end > limit || end < data) throw Error('Matroska element extends beyond its parent');
    return { id: id.value, start, data, end, unknown: size.unknown };
  }
  async *children(start: number, end: number): AsyncGenerator<Element> {
    for (let position = start; position < end;) {
      const element = await this.header(position, end);
      if (element.unknown) throw Error('Unsupported unknown-sized nested element');
      yield element; position = element.end;
    }
  }
  async bytes(element: Element, limit = MB): Promise<Uint8Array> {
    const length = element.end - element.data;
    if (length > limit) throw Error('Subtitle metadata exceeds its size limit');
    return this.read(element.data, length);
  }
  async text(element: Element): Promise<string> { return new TextDecoder().decode(await this.bytes(element)); }
  async uint(element: Element): Promise<number> {
    const bytes = await this.bytes(element, 8); let n = 0;
    for (const byte of bytes) n = n * 256 + byte;
    if (!Number.isSafeInteger(n)) throw Error('Invalid Matroska integer'); return n;
  }
}
/** Container metadata/cues only. libmpv remains the native decoder/demuxer. */
export async function extractMkv(file: Blob | MkvRangeSource, signal?: AbortSignal): Promise<ExtractedTrack[]> {
  if (file.size < 4) return [];
  const reader = new Reader(file, signal), magic = await reader.read(0, 4);
  if (new DataView(magic.buffer, magic.byteOffset, 4).getUint32(0) !== 0x1a45dfa3) return [];
  let segment: Element | undefined, position = 0;
  while (position < file.size) { const el = await reader.header(position, file.size); if (el.id === 0x18538067) { segment = el; break; } if (el.unknown) throw Error('Invalid EBML header'); position = el.end; }
  if (!segment) throw Error('Matroska Segment is missing');
  const tracks = new Map<number, Track>(), clusters: Element[] = [], fonts: EmbeddedFont[] = [];
  let scale = 1_000_000, fontBytes = 0;
  for (position = segment.data; position < segment.end;) {
    const el = await reader.header(position, segment.end);
    if (el.id === 0x1f43b675) {
      if (clusters.length >= 100000) throw Error('Matroska cluster limit exceeded');
      if (el.unknown) {
        // Unknown-size Clusters end at the next Segment-level element.
        let cursor = el.data;
        while (cursor < el.end) { const child = await reader.header(cursor, el.end); if (levelOne.has(child.id)) break; if (child.unknown) throw Error('Invalid unknown-sized Cluster child'); cursor = child.end; }
        el.end = cursor;
      }
      clusters.push(el);
    } else if (el.unknown) throw Error('Unsupported unknown-sized Segment child');
    else if (el.id === 0x1549a966) {
      for await (const field of reader.children(el.data, el.end)) if (field.id === 0x2ad7b1) scale = await reader.uint(field);
    } else if (el.id === 0x1654ae6b) {
      for await (const entry of reader.children(el.data, el.end)) if (entry.id === 0xae) {
        const track: Track = { number: 0, type: 0, codec: '', name: '', language: 'und', header: '', compressed: false, cues: [] };
        for await (const field of reader.children(entry.data, entry.end)) {
          if (field.id === 0xd7) track.number = await reader.uint(field);
          else if (field.id === 0x83) track.type = await reader.uint(field);
          else if (field.id === 0x86) track.codec = await reader.text(field);
          else if (field.id === 0x536e) track.name = await reader.text(field);
          else if (field.id === 0x22b59c || field.id === 0x22b59d) track.language = await reader.text(field);
          else if (field.id === 0x63a2) track.header = await reader.text(field);
          else if (field.id === 0x23e383) track.defaultDuration = await reader.uint(field) / 1e9;
          else if (field.id === 0x6d80) track.compressed = true;
        }
        if (track.type === 17) { if (!track.number || tracks.has(track.number) || tracks.size >= 64) throw Error('Invalid/duplicate subtitle TrackNumber'); tracks.set(track.number, track); }
      }
    } else if (el.id === 0x1941a469) {
      for await (const attachment of reader.children(el.data, el.end)) if (attachment.id === 0x61a7) {
        let name = '', mime = '', data: Element | undefined;
        for await (const field of reader.children(attachment.data, attachment.end)) {
          if (field.id === 0x466e) name = await reader.text(field);
          else if (field.id === 0x4660) mime = await reader.text(field);
          else if (field.id === 0x465c) data = field;
        }
        if (data && (/\.(?:ttf|otf|woff2?)$/i.test(name) || /font|opentype|truetype/i.test(mime))) {
          fontBytes += data.end - data.data;
          if (fontBytes > maxFonts || fonts.length >= 64) throw Error('Embedded font limit exceeded');
          fonts.push({ name, data: (await reader.bytes(data, 32 * MB)).slice() });
        }
      }
    }
    position = el.end;
  }
  if (!scale) throw Error('Invalid TimestampScale');
  let cueCount = 0;
  async function block(element: Element, timestamp: number, duration?: number): Promise<void> {
    const prefix = await reader.read(element.data, Math.min(12, element.end - element.data)), number = vint(prefix, 0);
    const track = tracks.get(number.value);
    if (!track || track.compressed || !/^S_TEXT\/(ASS|SSA|UTF8|WEBVTT)$/.test(track.codec)) return;
    if (prefix.length < number.length + 3) throw Error('Truncated subtitle Block');
    if (prefix[number.length + 2] & 6) throw Error('Laced subtitle blocks require native playback');
    const relative = new DataView(prefix.buffer, prefix.byteOffset + number.length, 2).getInt16(0);
    const payload = { ...element, data: element.data + number.length + 3 };
    reader.retained += payload.end - payload.data;
    if (reader.retained > maxText || ++cueCount > 100000) throw Error('Subtitle cue limit exceeded');
    const text = await reader.text(payload);
    track.cues.push({ start: (timestamp + relative) * scale / 1e9, duration: duration === undefined ? track.defaultDuration : duration * scale / 1e9, text, order: cueCount });
  }
  for (const cluster of clusters) {
    reader.check(); let timestamp = 0;
    const blocks: Array<{ block: Element; duration?: number }> = [];
    for await (const el of reader.children(cluster.data, cluster.end)) {
      if (el.id === 0xe7) timestamp = await reader.uint(el);
      else if (el.id === 0xa3) blocks.push({ block: el });
      else if (el.id === 0xa0) {
        let data: Element | undefined, duration: number | undefined;
        for await (const field of reader.children(el.data, el.end)) { if (field.id === 0xa1) data = field; else if (field.id === 0x9b) duration = await reader.uint(field); }
        if (data) blocks.push({ block: data, duration });
      }
      if (blocks.length > 100000) throw Error('Cluster block limit exceeded');
    }
    for (const item of blocks) await block(item.block, timestamp, item.duration);
  }
  return [...tracks.values()].map(track => {
    const codec = /^(S_TEXT\/ASS|S_TEXT\/SSA)$/.test(track.codec) ? 'ass' : track.codec === 'S_TEXT/UTF8' ? 'srt' : track.codec === 'S_TEXT/WEBVTT' ? 'vtt' : 'other';
    let warning = track.compressed ? 'Compressed/encrypted subtitles require native playback.' : codec === 'other' ? 'This subtitle codec requires native playback.' : undefined;
    const cues = track.cues.sort((a, b) => a.start - b.start || a.order - b.order), events: Array<{ order: number; text: string }> = [];
    for (const cue of cues) {
      if (cue.duration === undefined || cue.duration <= 0) { warning = 'A subtitle cue has no duration; use native playback for this track.'; continue; }
      const start = Math.max(0, cue.start), end = cue.start + cue.duration;
      if (end <= start) continue;
      if (codec === 'ass') {
        const fields = cue.text.split(','); if (fields.length < 9) { warning = 'Malformed ASS packet skipped.'; continue; }
        events.push({ order: +fields[0] || 0, text: `Dialogue: ${fields[1] || '0'},${assTime(start)},${assTime(end)},${fields.slice(2).join(',')}` });
      } else if (codec !== 'other') events.push({ order: cue.order, text: `Dialogue: 0,${assTime(start)},${assTime(end)},Default,,0,0,0,,${plainAssText(cue.text)}` });
    }
    // ASS ReadOrder preserves intended layer/order for simultaneous karaoke cues.
    if (!events.length && !warning) warning = 'No supported timed cues were found. Use native playback for this track.';
    const content = codec === 'other' || track.compressed || !events.length ? undefined : (codec === 'ass' ? track.header.replace(/\[Events\][\s\S]*$/i, '') + '\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n' : assHeader) + events.sort((a, b) => a.order - b.order).map(e => e.text).join('\n');
    return { id: `mkv-sub-${track.number}`, trackNumber: track.number, name: `${track.name || `Track ${track.number}`} [${track.language}] [${codec.toUpperCase()}]`, language: track.language, codec, codecId: track.codec, content, fonts, warning };
  });
}
