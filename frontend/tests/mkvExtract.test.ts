// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { extractMkv } from '../src/core/mkvExtract.ts';
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out; };
const hex = (id: number) => Uint8Array.from(id.toString(16).match(/../g)!.map(s => parseInt(s, 16)));
function size(n: number): Uint8Array { let length = 1; while (n >= 2 ** (7 * length) - 1) length++; const out = new Uint8Array(length); for (let i = length - 1; i >= 0; i--) { out[i] = n % 256; n = Math.floor(n / 256); } out[0] |= 0x80 >> (length - 1); return out; }
const element = (id: number, ...parts: Uint8Array[]) => { const body = join(...parts); return join(hex(id), size(body.length), body); };
const text = (id: number, s: string) => element(id, new TextEncoder().encode(s));
const num = (id: number, n: number) => { const b = []; do { b.unshift(n % 256); n = Math.floor(n / 256); } while (n); return element(id, Uint8Array.from(b)); };
const track = (number: number, type: number, codec: string, header = '') => element(0xae, num(0xd7, number), num(0x83, type), text(0x86, codec), text(0x536e, `Title ${number}`), text(0x22b59c, 'eng'), text(0x63a2, header));
const group = (number: number, relative: number, content: string, duration = 2000) => element(0xa0, element(0xa1, Uint8Array.from([0x80 | number, (relative >> 8) & 255, relative & 255, 0]), new TextEncoder().encode(content)), num(0x9b, duration));
const file = (...children: Uint8Array[]) => new Blob([element(0x1a45dfa3), element(0x18538067, ...children)]);
describe('bounded Matroska subtitle extraction', () => {
  it('finds dialogue beyond10MiB, respects track boundaries, signed block timestamps, scale and embedded fonts', async () => {
    const header = '[Script Info]\nScriptType: v4.00+\n[V4+ Styles]\nStyle: Anime,EmbeddedFont,30';
    const blob = file(element(0x1549a966, num(0x2ad7b1, 2000000)),
      element(0x1654ae6b, track(1, 17, 'S_TEXT/ASS', header), track(2, 2, 'A_AAC'), track(3, 17, 'S_TEXT/UTF8')),
      element(0xec, new Uint8Array(11 * 1024 * 1024)),
      element(0x1f43b675, num(0xe7, 6000), group(1, -100, '2,1,Anime,Speaker,0000,0000,0010,,{\\i1}Late, dialogue'), group(2, 0, 'not subtitles'), group(3, 10, 'SRT later')),
      element(0x1941a469, element(0x61a7, text(0x466e, 'font.ttf'), text(0x4660, 'font/ttf'), element(0x465c, new Uint8Array([1, 2, 3])))));
    const result = await extractMkv(blob);
    expect(result).toHaveLength(2); expect(result[0].trackNumber).toBe(1); expect(result[1].trackNumber).toBe(3);
    expect(result[0].content).toContain('Dialogue: 1,0:00:11.80,0:00:15.80,Anime,Speaker,0000,0000,0010,,{\\i1}Late, dialogue');
    expect(result[0].fonts?.[0]).toEqual({ name: 'font.ttf', data: new Uint8Array([1, 2, 3]) });
    expect(result[1].content).toContain('0:00:12.02,0:00:16.02');
  });
  it('supports unknown Segment/Cluster lengths and excludes unsupported codecs instead of claiming usable content', async () => {
    const blob = new Blob([element(0x1a45dfa3), hex(0x18538067), new Uint8Array([255]),
      element(0x1654ae6b, track(4, 17, 'S_HDMV/PGS')),
      hex(0x1f43b675), new Uint8Array([255]), num(0xe7, 0), group(4, 0, 'bitmap'), element(0x1254c367)]);
    const [result] = await extractMkv(blob); expect(result.content).toBeUndefined(); expect(result.warning).toContain('native playback');
  });
  it('rejects truncation, duplicate tracks and cancelled work', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(extractMkv(file(), controller.signal)).rejects.toThrow();
    await expect(extractMkv(new Blob([hex(0x1a45dfa3), new Uint8Array([0x8f])]))).rejects.toThrow('beyond');
    await expect(extractMkv(file(element(0x1654ae6b, track(1, 17, 'S_TEXT/ASS'), track(1, 17, 'S_TEXT/ASS'))))).rejects.toThrow('duplicate');
  });
  it('cancels a scoped server response that ignores Range without buffering its body', async () => {
    const cancelled = vi.fn();
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(new ReadableStream({ cancel: cancelled }), { status: 200 }));
    try { await expect(extractMkv({ url: 'http://media.localhost/token', size: 1024 * 1024 * 1024 })).rejects.toThrow('byte-range'); expect(cancelled).toHaveBeenCalledOnce(); }
    finally { fetch.mockRestore(); }
  });
});
