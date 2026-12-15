import { afterEach, describe, expect, it, vi } from "vitest";
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetModules(); });
describe("explicit platform endpoint resolution", () => {
  it("uses same-origin routing on every browser port without guessing4000", async () => {
    vi.resetModules(); vi.stubEnv("VITE_BACKEND_HTTP_URL", ""); vi.stubEnv("VITE_BACKEND_WS_URL", "");
    const env = await import("../src/core/envConfig.ts");
    for (const port of [5173, 3000, 1420, 1421, 4000]) {
      vi.stubGlobal("window", { location: new URL(`https://theater.example:${port}`) });
      expect(env.getBackendHttpUrl()).toBe(`https://theater.example:${port}`);
      expect(env.getBackendWsUrl()).toBe(`wss://theater.example:${port}`);
    }
  });
  it("rejects split HTTP/WS configuration instead of checking one broker and joining another", async () => {
    vi.resetModules(); const env = await import("../src/core/envConfig.ts");
    vi.stubEnv("VITE_BACKEND_HTTP_URL", "https://broker.example:444"); vi.stubEnv("VITE_BACKEND_WS_URL", "wss://different.example:444");
    expect(() => env.getBackendWsUrl()).toThrow("same server");
    vi.stubEnv("VITE_BACKEND_WS_URL", "wss://broker.example:444"); expect(env.getBackendWsUrl()).toBe("wss://broker.example:444");
  });
  it("keeps owned-instance pinning on an unchanged address and clears it on an explicit remote selection", async () => {
    vi.resetModules(); const env = await import("../src/core/envConfig.ts");
    env.setNativeBackend("http://127.0.0.1:40001", undefined, "owned");
    env.setNativeBackend("http://127.0.0.1:40001"); expect(env.getExpectedBrokerInstance()).toBe("owned");
    env.setNativeBackend("https://remote.example"); expect(env.getExpectedBrokerInstance()).toBeUndefined();
  });
});
