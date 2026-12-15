import { describe, it, expect, vi } from "vitest";
import { NativePlaybackAdapter, type NativeBridge, type NativeState } from "../src/core/nativePlaybackAdapter.ts";
function fixture() {
  let update: Parameters<NativeBridge["subscribe"]>[0] = () => {};
  const off = vi.fn(), call = vi.fn().mockResolvedValue(undefined);
  const adapter = new NativePlaybackAdapter({ call, subscribe: async fn => { update = fn; return off; } });
  const state: NativeState = { position: 0, duration: 100, paused: true, rate: 1, ready: true, seeking: false, tracks: [] };
  return { adapter, off, call, emit: (token = "selected", overrides: Partial<NativeState> = {}, session: string = adapter.session, error: string | null = null) => update({ session, token, state: { ...state, ...overrides }, error, ended: false }) };
}
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
describe("native playback boundary", () => {
  it("ignores room-pause seeks without a source so Talk cannot start phantom buffering", async () => {
    const f = fixture(), waiting = vi.fn(); f.adapter.on("waiting", waiting);
    // Talk pauses the room even when this participant has not selected a file.
    f.adapter.pause(); f.adapter.seek(0); await flush();
    expect(waiting).not.toHaveBeenCalled();
    expect(f.call.mock.calls.some(c => c[1].kind === "seek")).toBe(false);
    expect(f.adapter.error).toBeNull();
    // A selected file must still accept a seek before its metadata is ready.
    f.adapter.load("http://media.localhost/selected"); f.adapter.seek(30); await flush();
    expect(f.call.mock.calls.some(c => c[1].kind === "seek" && c[1].seconds === 30)).toBe(true);
    f.adapter.load(null); await flush(); waiting.mockClear(); f.call.mockClear();
    f.adapter.pause(); f.adapter.seek(0); await flush();
    expect(waiting).not.toHaveBeenCalled();
    expect(f.call.mock.calls.some(c => c[1].kind === "seek")).toBe(false);
    f.adapter.destroy(); await flush();
  });
  it("rejects stale source/session updates and waits for the actual seek target", async () => {
    const f = fixture(), ready = vi.fn(); f.adapter.on("canplay", ready);
    f.adapter.load("http://media.localhost/selected"); await flush();
    f.emit("old"); f.emit("selected", {}, "old-session"); expect(f.adapter.ready).toBe(false);
    f.emit(); expect(f.adapter.ready).toBe(true);
    f.adapter.seek(60); expect(f.adapter.ready).toBe(false);
    f.emit("selected", { position: 0 }); expect(f.adapter.ready).toBe(false);
    f.emit("selected", { position: 60, seeking: true }); expect(f.adapter.ready).toBe(false);
    f.emit("selected", { position: 60.016 }); expect(f.adapter.ready).toBe(true);
    f.adapter.seek(60); expect(f.adapter.ready).toBe(true); // COMMIT reuses its ACKed frame.
    expect(ready).toHaveBeenCalledTimes(2);
    await f.adapter.play(); f.emit("selected", { position: 61, paused: false });
    f.adapter.pause(); f.adapter.seek(60); expect(f.adapter.ready).toBe(false);
    f.adapter.destroy(); await flush();
  });
  it("preserves Play/Pause order, volume before load, and unsubscribes on destruction", async () => {
    const f = fixture(); f.adapter.setVolume(0.2); f.adapter.load("http://media.localhost/selected");
    const play = f.adapter.play(); f.adapter.pause(); await play; await flush();
    const actions = f.call.mock.calls.map(c => c[1]);
    expect(actions.map(a => a.kind)).toEqual(["volume", "load", "volume", "videoSize", "play", "pause"]);
    expect(actions[2].volume).toBe(0.2);
    expect(actions[3]).toEqual({kind:"videoSize",mode:"fit"});
    f.adapter.destroy(); await flush(); expect(f.off).toHaveBeenCalledOnce();
    f.emit(); expect(f.adapter.duration).toBe(0);
    expect(f.call.mock.calls.at(-1)?.[1]).toEqual({ kind: "close" });
  });
  it("rejects arbitrary source URLs and unknown tracks", async () => {
    const f = fixture(); f.adapter.load("https://example.com/file.mkv"); await flush();
    expect(f.adapter.error).toContain("selected local file"); expect(f.call).not.toHaveBeenCalled();
    expect(f.adapter.selectAudioTrack("99")).toBe(false); f.adapter.destroy(); await flush();
  });
  it("closes on suspension, restores paused at its position, and rejects the old native session", async () => {
    const f = fixture(); f.adapter.load("http://media.localhost/selected"); await flush();
    f.emit("selected", { position: 40 }); const old = f.adapter.session;
    f.adapter.suspend(); f.adapter.resume(); await flush();
    expect(f.adapter.session).not.toBe(old);
    f.emit("selected", { position: 90 }, old); expect(f.adapter.position).toBe(0);
    f.emit("selected", { position: 0 }); expect(f.adapter.ready).toBe(false);
    await flush(); expect(f.call.mock.calls.some(c => c[1].kind === "seek" && c[1].seconds === 40)).toBe(true);
    f.emit("selected", { position: 40 }); expect(f.adapter.ready).toBe(true); expect(f.adapter.paused).toBe(true);
    const close = f.call.mock.calls.find(c => c[1].kind === "close"); expect(close?.[0]).toBe(old);
    f.adapter.destroy(); await flush();
  });
  it('seeks again after every restore even when the previous session decoded that exact position', async () => {
    const f = fixture(), ready = vi.fn(); f.adapter.on('canplay', ready);
    f.adapter.load('http://media.localhost/selected'); await flush();
    f.emit(); f.adapter.seek(40); await flush(); f.emit('selected', {position:40});
    for (let cycle=0; cycle<3; cycle++) {
      const old = f.adapter.session;
      f.adapter.suspend(); f.adapter.resume(); await flush();
      f.call.mockClear(); ready.mockClear();
      f.emit('selected', {position:0}); await flush();
      expect(f.adapter.ready).toBe(false);
      expect(ready).not.toHaveBeenCalled();
      expect(f.call.mock.calls.some(c=>c[0]!==old && c[1].kind==='seek' && c[1].seconds===40)).toBe(true);
      f.emit('selected', {position:40});
      expect(f.adapter.ready).toBe(true); expect(f.adapter.position).toBe(40);
      expect(f.adapter.paused).toBe(true); expect(ready).toHaveBeenCalledOnce();
    }
    f.adapter.destroy(); await flush();
  });
  it('loads only broker Drive routes, clears old state, and supports bounded text subtitles/delay', async () => {
    const f = fixture(), url = 'http://192.168.1.5:50000/api/gdrive/stream/file-id';
    f.adapter.load(url); await flush();
    expect(f.call.mock.calls.some(call => call[1].kind === 'loadDrive' && call[1].url === url)).toBe(true);
    f.emit(url); expect(f.adapter.ready).toBe(true);
    await f.adapter.setSubtitle({ id: 'external-test', name: 'External', codec: 'ass', content: '[Script Info]', isExternal: true });
    f.adapter.setSubtitleDelay(0.5); await flush();
    expect(f.call.mock.calls.some(call => call[1].kind === 'externalSubtitle')).toBe(true);
    expect(f.call.mock.calls.at(-1)?.[1]).toEqual({ kind: 'subtitleDelay', seconds: 0.5 });
    f.adapter.load(null); expect(f.adapter.ready).toBe(false); expect(f.adapter.error).toBeNull(); expect(f.adapter.duration).toBe(0);
    f.adapter.destroy(); await flush();
  });
  it('retries a failed selected source while deduplicating a healthy load', async () => {
    const f = fixture(), url = 'http://192.168.1.5:50000/api/gdrive/stream/retry-file';
    f.adapter.load(url); await flush(); f.emit(url);
    f.adapter.load(url); await flush();
    expect(f.call.mock.calls.filter(call => call[1].kind === 'loadDrive')).toHaveLength(1);
    f.emit(url, { ready: false }, f.adapter.session, 'Upstream unavailable');
    f.adapter.load(url); await flush();
    expect(f.call.mock.calls.filter(call => call[1].kind === 'loadDrive')).toHaveLength(2);
    expect(f.adapter.error).toBeNull(); expect(f.adapter.ready).toBe(false);
    f.adapter.destroy(); await flush();
  });
});
