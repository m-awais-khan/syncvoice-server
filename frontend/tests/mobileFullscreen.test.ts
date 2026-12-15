import { describe, it, expect, vi } from "vitest";
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true, invoke }));
import { initializeNativeRuntime, toggleNativeFullscreen } from "../src/core/nativeRuntime.ts";
describe("Android fullscreen boundary", () => {
  it("routes Android fullscreen to the Activity instead of the ignored desktop window API", async () => {
    invoke.mockResolvedValueOnce({ platform: "android", brokerHttpUrl: null });
    await initializeNativeRuntime(); invoke.mockResolvedValueOnce(true);
    await toggleNativeFullscreen(); expect(invoke).toHaveBeenLastCalledWith("toggle_mobile_fullscreen");
  });
  it("preserves native failures instead of reporting a false successful toggle", async () => {
    invoke.mockRejectedValueOnce(new Error("Activity unavailable"));
    await expect(toggleNativeFullscreen()).rejects.toThrow("Activity unavailable");
  });
});
