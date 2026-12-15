import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ invoke: vi.fn(), isTauri: vi.fn(() => true) }));
vi.mock("@tauri-apps/api/core", () => mocks);
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); mocks.invoke.mockReset(); });

describe("native connection defaults", () => {
  it("joins the shared public service on Android without an address or an instance pin", async () => {
    vi.stubEnv("VITE_BACKEND_HTTP_URL", ""); vi.stubEnv("VITE_BACKEND_WS_URL", ""); vi.stubEnv("VITE_BACKEND_INSTANCE_ID", "");
    mocks.invoke.mockResolvedValue({ platform: "android", brokerHttpUrl: null });
    const runtime = await import("../src/core/nativeRuntime.ts");
    const env = await import("../src/core/envConfig.ts");
    await runtime.initializeNativeRuntime();
    expect(env.getBackendHttpUrl()).toBe("https://syncvoice-server.onrender.com");
    expect(env.getWsRoomUrl("friends")).toBe("wss://syncvoice-server.onrender.com/ws/friends");
    expect(env.getExpectedBrokerInstance()).toBeFalsy();
  });
  it("retains an explicit Android development endpoint over the bundled default", async () => {
    vi.stubEnv("VITE_BACKEND_HTTP_URL", "http://192.168.1.5:41000"); vi.stubEnv("VITE_BACKEND_WS_URL", "");
    vi.stubEnv("VITE_BACKEND_INSTANCE_ID", "dev-instance");
    mocks.invoke.mockResolvedValue({ platform: "android", brokerHttpUrl: "https://syncvoice-server.onrender.com" });
    const runtime = await import("../src/core/nativeRuntime.ts"); const env = await import("../src/core/envConfig.ts");
    await runtime.initializeNativeRuntime();
    expect(env.getBackendHttpUrl()).toBe("http://192.168.1.5:41000");
    expect(env.getExpectedBrokerInstance()).toBe("dev-instance");
  });
  it("preserves the explicitly owned Windows private endpoint and instance", async () => {
    vi.stubEnv("VITE_BACKEND_HTTP_URL", "https://unrelated.example");
    mocks.invoke.mockResolvedValue({ platform: "windows", brokerHttpUrl: "http://127.0.0.1:41001", brokerInstanceId: "owned-instance" });
    const runtime = await import("../src/core/nativeRuntime.ts"); const env = await import("../src/core/envConfig.ts");
    await runtime.initializeNativeRuntime();
    expect(env.getBackendHttpUrl()).toBe("http://127.0.0.1:41001");
    expect(env.getExpectedBrokerInstance()).toBe("owned-instance");
  });
});
