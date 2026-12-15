import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyBroker } from "../src/core/brokerReadiness.ts";
import { setNativeBackend } from "../src/core/envConfig.ts";
const id = "12345678-1234-4234-8234-123456789abc";
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); setNativeBackend(null); vi.restoreAllMocks(); });
describe("broker identity boundary", () => {
  it("accepts the pinned owned broker and never derives a server from a frontend port", async () => {
    setNativeBackend("http://127.0.0.1:49500", undefined, id);
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ service: "syncvoice-broker", protocolVersion: 1,roomAccessVersion:1, instanceId: id }), { headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetch); await verifyBroker();
    expect(fetch.mock.calls[0][0]).toBe("http://127.0.0.1:49500/api/runtime");
  });
  it("rejects unrelated services, incompatible protocols, oversized and replacement identities", async () => {
    setNativeBackend("http://127.0.0.1:49501", undefined, id);
    for (const body of ["<html>other app</html>", JSON.stringify({ service: "other" }), JSON.stringify({ service: "syncvoice-broker", protocolVersion: 2, instanceId: id }), JSON.stringify({ service: "syncvoice-broker", protocolVersion: 1, instanceId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }), "x".repeat(4097)]) {
      vi.stubGlobal("fetch", async () => new Response(body, { headers: { "Content-Type": "application/json" } }));
      await expect(verifyBroker()).rejects.toMatchObject({ permanent: true });
    }
  });
  it("treats network failure as retryable and cancels abandoned readiness requests", async () => {
    setNativeBackend("http://127.0.0.1:49502");
    vi.stubGlobal("fetch", async () => { throw new TypeError("offline"); });
    await expect(verifyBroker()).rejects.toMatchObject({ permanent: false });
    const controller = new AbortController(); let request: AbortSignal;
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => { request = init.signal!; return new Promise((_yes, no) => { request.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError"))); }); });
    const pending = verifyBroker(controller.signal); controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" }); expect(request!.aborted).toBe(true);
  });
  it("allows a sleeping public server to wake within a bounded, cancelable request", async () => {
    vi.useFakeTimers(); setNativeBackend("https://syncvoice-server.onrender.com");
    let request: AbortSignal;
    vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
      request = init.signal!;
      return new Promise((_yes, no) => request.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError"))));
    });
    const pending = verifyBroker();
    const rejected = expect(pending).rejects.toMatchObject({ permanent: false });
    await vi.advanceTimersByTimeAsync(3500); expect(request!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(71_500); await rejected;
    expect(request!.aborted).toBe(true); expect(vi.getTimerCount()).toBe(0);
  });
  it("retries temporary hosting responses while rejecting an unrelated successful service", async () => {
    setNativeBackend("https://syncvoice-server.onrender.com");
    for (const status of [429, 502, 503, 504]) {
      vi.stubGlobal("fetch", async () => new Response("Starting", { status }));
      await expect(verifyBroker()).rejects.toMatchObject({ permanent: false });
    }
    vi.stubGlobal("fetch", async () => new Response("Unrelated service", { status: 200 }));
    await expect(verifyBroker()).rejects.toMatchObject({ permanent: true });
  });
  it('retries an HTML loading page only at the configured public host, preserving identity validation',async()=>{
    setNativeBackend('https://syncvoice-server.onrender.com');
    vi.stubGlobal('fetch',async()=>new Response('<html>Starting</html>',{headers:{'Content-Type':'text/html'}}));
    await expect(verifyBroker()).rejects.toMatchObject({permanent:false});
    setNativeBackend('http://127.0.0.1:49501');
    await expect(verifyBroker()).rejects.toMatchObject({permanent:true});
    setNativeBackend('https://syncvoice-server.onrender.com');
    vi.stubGlobal('fetch',async()=>new Response(JSON.stringify({service:'other'}),{headers:{'Content-Type':'application/json'}}));
    await expect(verifyBroker()).rejects.toMatchObject({permanent:true});
  });
  it('suggests offline only for a failed request plus an offline hint, not server failures or an unknown network error',async()=>{
    setNativeBackend('https://syncvoice-server.onrender.com');
    const online=vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
    vi.stubGlobal('fetch',async()=>{throw new TypeError('Failed to fetch');});
    await expect(verifyBroker()).rejects.toMatchObject({permanent:false,message:expect.stringContaining('appears to be offline')});
    vi.stubGlobal('fetch',async()=>new Response('Starting',{status:503}));
    await expect(verifyBroker()).rejects.toMatchObject({message:expect.not.stringContaining('offline')});
    vi.stubGlobal('fetch',async()=>new Response(JSON.stringify({service:'syncvoice-broker',protocolVersion:1,roomAccessVersion:1,instanceId:id}),{headers:{'Content-Type':'application/json'}}));
    await expect(verifyBroker()).resolves.toBeUndefined();
    online.mockReturnValue(true);vi.stubGlobal('fetch',async()=>{throw new TypeError('DNS or other network failure');});
    await expect(verifyBroker()).rejects.toMatchObject({message:expect.not.stringContaining('offline')});
  });
  it('responds to going offline during a pending request and removes the listener on completion',async()=>{
    setNativeBackend('https://syncvoice-server.onrender.com');
    vi.spyOn(navigator,'onLine','get').mockReturnValue(false);
    const removed=vi.spyOn(window,'removeEventListener');let request!:AbortSignal;
    vi.stubGlobal('fetch',(_url:string,init:RequestInit)=>{request=init.signal!;return new Promise((_resolve,reject)=>request.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))));});
    const pending=verifyBroker();window.dispatchEvent(new Event('offline'));
    await expect(pending).rejects.toMatchObject({permanent:false,message:expect.stringContaining('appears to be offline')});
    expect(request.aborted).toBe(true);expect(removed).toHaveBeenCalledWith('offline',expect.any(Function));
  });
});
