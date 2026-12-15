import { describe, it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({ instances: [] as Array<{ ready: Promise<void>; destroy: ReturnType<typeof vi.fn>; resize: ReturnType<typeof vi.fn>; manualRender: ReturnType<typeof vi.fn> }>, ready: () => Promise.resolve() }));
vi.mock("jassub", () => ({ default: class {
  ready = mocks.ready(); destroy = vi.fn(async () => {}); resize = vi.fn(async () => {}); manualRender = vi.fn(async () => {});
  constructor(public options: unknown) { mocks.instances.push(this); }
} }));
import { SubtitleRenderer, type SubtitleTrack } from "../src/core/mkvDemuxer.ts";
const track: SubtitleTrack = { id: "ass", name: "ASS", codec: "ass", content: "[Script Info]" };
describe("subtitle initialization lifecycle", () => {
  beforeEach(() => { mocks.instances.length = 0; mocks.ready = () => Promise.resolve(); });
  it("waits for renderer readiness and retains the selected track", async () => {
    let ready!: () => void; mocks.ready = () => new Promise<void>((resolve) => { ready = resolve; });
    const renderer = new SubtitleRenderer(); const video = document.createElement("video");
    const attaching = renderer.attachTrack(video, track);
    expect(renderer.getCurrentTrack()).toBeNull(); ready(); await attaching;
    expect(renderer.getCurrentTrack()).toBe(track); expect(renderer.getVideoElement()).toBe(video);
    expect(mocks.instances[0].resize).toHaveBeenCalledWith(true);
    renderer.destroy(); expect(mocks.instances[0].destroy).toHaveBeenCalledOnce(); expect(renderer.getVideoElement()).toBeNull();
  });
  it("does not restore a selection after leave while initialization is pending", async () => {
    let ready!: () => void; mocks.ready = () => new Promise<void>((resolve) => { ready = resolve; });
    const renderer = new SubtitleRenderer(); const attaching = renderer.attachTrack(document.createElement("video"), track);
    renderer.destroy(); ready(); await attaching;
    expect(renderer.getCurrentTrack()).toBeNull(); expect(mocks.instances[0].resize).not.toHaveBeenCalled();
  });
  it("surfaces asynchronous initialization failures and releases the renderer", async () => {
    mocks.ready = () => Promise.reject(new Error("WASM unavailable")); const renderer = new SubtitleRenderer();
    await expect(renderer.attachTrack(document.createElement("video"), track)).rejects.toThrow("WASM unavailable");
    expect(renderer.getCurrentTrack()).toBeNull(); expect(mocks.instances[0].destroy).toHaveBeenCalledOnce();
  });
  it('redraws the current paused frame on attachment, seek and delay without a playback timer', async () => {
    const video = document.createElement('video'); Object.defineProperties(video, { videoWidth: { value: 1280 }, videoHeight: { value: 720 } }); video.currentTime = 6;
    const renderer = new SubtitleRenderer(); await renderer.attachTrack(video, track);
    expect(mocks.instances[0].manualRender).toHaveBeenLastCalledWith(expect.objectContaining({ mediaTime: 6 }), true);
    video.currentTime = 8; video.dispatchEvent(new Event('seeked')); renderer.setDelay(0.6);
    expect(mocks.instances[0].manualRender).toHaveBeenLastCalledWith(expect.objectContaining({ mediaTime: 8 }), true);
    renderer.destroy(); const calls = mocks.instances[0].manualRender.mock.calls.length; video.dispatchEvent(new Event('seeked'));
    expect(mocks.instances[0].manualRender).toHaveBeenCalledTimes(calls);
  });
});
