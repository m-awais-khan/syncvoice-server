import { afterEach, describe, expect, it, vi } from "vitest";
import { bindPlaybackLifecycle } from "../src/core/nativeRuntime.ts";
import { getBackendHttpUrl, getWsRoomUrl, setNativeBackend, validateBrokerUrl } from "../src/core/envConfig.ts";

afterEach(() => { vi.resetModules(); });
describe("native runtime boundaries", () => {
  it("uses the actual embedded endpoint and safely encodes identifiers", () => {
    vi.stubEnv("VITE_BACKEND_HTTP_URL", "http://unrelated.example:9999");
    setNativeBackend("http://127.0.0.1:49123");
    expect(getBackendHttpUrl()).toBe("http://127.0.0.1:49123");
    expect(getWsRoomUrl("room/a")).toContain("49123/ws/room%2Fa");
    vi.unstubAllEnvs();
  });
  it("requires an explicit Android broker rather than opening a room on each device", () => {
    setNativeBackend(null); expect(() => getBackendHttpUrl()).toThrow("broker address");
    for (const value of ["file:///private", "https://user:pass@example.com", "http://host/path", "http://host/?token=secret"]) {
      expect(() => validateBrokerUrl(value)).toThrow();
    }
    expect(validateBrokerUrl("https://example.com:444/")).toBe("https://example.com:444");
  });
  it("suspends capture/playback on loss of focus and owns every lifecycle listener", () => {
    const suspend = vi.fn(), resume = vi.fn(); const off = bindPlaybackLifecycle(suspend, resume);
    window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("pagehide"));
    expect(suspend).toHaveBeenCalledTimes(2);
    window.dispatchEvent(new Event("pageshow")); expect(resume).toHaveBeenCalledTimes(1);
    off(); window.dispatchEvent(new Event("blur")); expect(suspend).toHaveBeenCalledTimes(2);
  });
});
