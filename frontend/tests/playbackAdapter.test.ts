import { describe, it, expect, vi } from "vitest";
import { WebViewPlaybackAdapter } from "../src/core/playbackAdapter.ts";

function element() {
  const video = document.createElement("video");
  Object.defineProperties(video, { play: { value: vi.fn(async () => {}) }, pause: { value: vi.fn() },
    load: { value: vi.fn() }, duration: { value: 100, configurable: true }, readyState: { value: 4, configurable: true } });
  return video;
}
describe("direct playback adapter", () => {
  it("rejects an audio-only native decode instead of ACKing it as playable video", () => {
    const video = element(); const adapter = new WebViewPlaybackAdapter(video, undefined, true);
    expect(adapter.ready).toBe(false); expect(adapter.error).toContain("cannot decode the video track");
    Object.defineProperties(video, { videoWidth: { value: 1280 }, videoHeight: { value: 720 } });
    expect(adapter.error).toBeNull(); expect(adapter.ready).toBe(true);
  });
  it("preserves play errors, readiness and pre-metadata seeks", async () => {
    const video = element(); const adapter = new WebViewPlaybackAdapter(video);
    Object.defineProperty(video, "duration", { value: NaN });
    adapter.seek(50); expect(video.currentTime).toBe(50);
    expect(adapter.duration).toBe(0); expect(adapter.ready).toBe(true);
    Object.defineProperty(video, "seeking", { value: true }); expect(adapter.ready).toBe(false);
    vi.mocked(video.play).mockRejectedValue(new Error("denied"));
    await expect(adapter.play()).rejects.toThrow("denied");
  });
  it("uses direct timing operations and releases owned listeners on disposal", () => {
    const video = element(); const listener = vi.fn(); const adapter = new WebViewPlaybackAdapter(video);
    adapter.on("timeupdate", listener); adapter.seek(150); expect(adapter.position).toBe(100);
    adapter.setRate(1.03); expect(video.playbackRate).toBe(1.03);
    video.dispatchEvent(new Event("timeupdate")); expect(listener).toHaveBeenCalledTimes(1);
    adapter.load("blob:fixture"); adapter.destroy();
    video.dispatchEvent(new Event("timeupdate")); expect(listener).toHaveBeenCalledTimes(1);
    expect(video.hasAttribute("src")).toBe(false); expect(video.pause).toHaveBeenCalled();
  });
  it("reports unavailable audio switching and switches real track objects when present", () => {
    const video = element(); const adapter = new WebViewPlaybackAdapter(video);
    expect(adapter.audioTracks()).toEqual([]); expect(adapter.selectAudioTrack("x")).toBe(false);
    const tracks = [{ id: "ja", label: "Japanese", language: "ja", enabled: true }, { id: "en", label: "English", language: "en", enabled: false }];
    Object.defineProperty(video, "audioTracks", { value: tracks });
    expect(adapter.selectAudioTrack("en")).toBe(true); expect(tracks.map((t) => t.enabled)).toEqual([false, true]);
    expect(adapter.audioTracks()[1].enabled).toBe(true);
  });
  it("routes volume through the mixer without applying a second media gain", () => {
    const video = element(); const setVolume = vi.fn(); const setSubtitle = vi.fn(async () => {});
    const adapter = new WebViewPlaybackAdapter(video, { setVolume, setSubtitle });
    adapter.setVolume(0.3); expect(setVolume).toHaveBeenCalledWith(0.3); expect(video.volume).toBe(1);
  });
  it('observes audio tracks that arrive after metadata and releases track-list listeners', () => {
    const video = element(), tracks = Object.assign(new EventTarget(), { length: 1, 0: { id: 'en', label: 'English', language: 'en', enabled: true } });
    Object.defineProperty(video, 'audioTracks', { value: tracks });
    const adapter = new WebViewPlaybackAdapter(video), listener = vi.fn(); adapter.on('trackchange', listener);
    tracks.dispatchEvent(new Event('addtrack')); expect(listener).toHaveBeenCalledOnce(); expect(adapter.audioTracks()[0].id).toBe('en');
    adapter.destroy(); tracks.dispatchEvent(new Event('change')); expect(listener).toHaveBeenCalledOnce();
  });
});
