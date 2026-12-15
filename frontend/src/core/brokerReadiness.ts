import { brokerStartupTimeout, getBackendHttpUrl, getBackendWsUrl, getExpectedBrokerInstance } from "./envConfig.ts";
export class BrokerReadinessError extends Error {
  constructor(message: string, readonly permanent: boolean) { super(message); }
}
/** Identity is a wrong-service/version guard, not remote-server authentication. */
export async function verifyBroker(signal?: AbortSignal): Promise<void> {
  let base: string;
  try { base = getBackendHttpUrl(); getBackendWsUrl(); }
  catch (error) { throw new BrokerReadinessError(error instanceof Error ? error.message : String(error), true); }
  const controller = new AbortController();
  const abort = () => controller.abort(); signal?.addEventListener("abort", abort, { once: true });
  window.addEventListener('offline', abort);
  if (signal?.aborted) controller.abort();
  const timer = setTimeout(abort, brokerStartupTimeout(base));
  try {
    const response = await fetch(`${base}/api/runtime`, { signal: controller.signal, redirect: "error", cache: "no-store", credentials: "omit" });
    if ([429, 502, 503, 504].includes(response.status)) {
      await response.body?.cancel();
      throw new BrokerReadinessError("The SyncVoice server is starting or temporarily unavailable. Retrying automatically…", false);
    }
    if (response.ok && response.headers.get('content-type')?.includes('text/html') && brokerStartupTimeout(base) > 3500) {
      await response.body?.cancel();
      throw new BrokerReadinessError('The server is not ready yet. It may be starting. Retrying automatically…', false);
    }
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
      throw new BrokerReadinessError(`No compatible SyncVoice broker at ${base}. Check the address and start the broker.`, true);
    }
    const reader = response.body?.getReader(); let bytes = 0, text = "";
    if (!reader) throw new BrokerReadinessError("Broker returned an empty identity response.", true);
    const decoder = new TextDecoder();
    try { for (;;) { const { done, value } = await reader.read(); if (done) break; bytes += value.length;
      if (bytes > 4096) throw new BrokerReadinessError("Broker identity response exceeded its limit.", true);
      text += decoder.decode(value, { stream: true });
    } text += decoder.decode(); } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
    let identity: Record<string, unknown>;
    try { identity = JSON.parse(text); } catch { throw new BrokerReadinessError("Broker returned invalid identity data.", true); }
    if (!identity || identity.service !== "syncvoice-broker" || identity.protocolVersion !== 1 || identity.roomAccessVersion !== 1 ||
      typeof identity.instanceId !== "string" || !/^[0-9a-f-]{36}$/i.test(identity.instanceId)) {
      throw new BrokerReadinessError("This address is not a compatible SyncVoice broker. Update both apps together or check the address.", true);
    }
    const expected = getExpectedBrokerInstance();
    if (expected && identity.instanceId !== expected) throw new BrokerReadinessError("This port belongs to a different broker instance. Restart SyncVoice to discover its current address.", true);
  } catch (error) {
    if (error instanceof BrokerReadinessError || signal?.aborted) throw error;
    if (navigator.onLine === false) throw new BrokerReadinessError('Your device appears to be offline. Check Wi-Fi or mobile data; retrying automatically…', false);
    throw new BrokerReadinessError("Waiting for the server. It may be starting, or the connection may be unavailable. Retrying automatically…", false);
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); window.removeEventListener('offline', abort); }
}
