/**
 * Dynamic Backend URL resolver for Web Browser and Tauri v2 Android APK.
 * Complies with the Android / Tauri v2 Compatibility Law: Never hardcode 'localhost'.
 */
import connection from "../../../config/connection.json";

/** Shared native-app default; browser development still uses its owned proxy. */
export function getDefaultBrokerUrl(): string {
  return validateBrokerUrl(import.meta.env.VITE_BACKEND_HTTP_URL || connection.publicBrokerUrl);
}

export function brokerStartupTimeout(base: string): number {
  return base === validateBrokerUrl(connection.publicBrokerUrl) ? 75_000 : 3500;
}

let nativeBackend: string | null | undefined;
let nativeWs: string | undefined;
let expectedInstance: string | undefined;
export function setNativeBackend(url: string | null, wsUrl?: string, instanceId?: string): void {
  const http = url ? validateBrokerUrl(url) : null;
  const ws = wsUrl ? validateBrokerUrl(wsUrl.replace(/^ws/, 'http')).replace(/^http/, 'ws') : undefined;
  if (ws && new URL(ws.replace(/^ws/, 'http')).origin !== http) throw new Error("Broker HTTP and WebSocket addresses must identify the same server.");
  expectedInstance = instanceId || (nativeBackend === http ? expectedInstance : undefined);
  nativeBackend = http; nativeWs = ws;
}
export function getExpectedBrokerInstance(): string | undefined { return expectedInstance; }
export function validateBrokerUrl(value: string): string {
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error("Enter a broker base address beginning with http:// or https://.");
  }
  return url.origin;
}
export function getBackendHttpUrl(): string {
  if (nativeBackend !== undefined) {
    if (nativeBackend === null) throw new Error("Enter the reachable desktop or remote broker address before joining on Android.");
    return nativeBackend;
  }
  const envUrl = import.meta.env?.VITE_BACKEND_HTTP_URL;
  if (envUrl && typeof envUrl === "string" && envUrl.trim().length > 0) {
    return validateBrokerUrl(envUrl);
  }


  if (typeof window !== "undefined" && window.location) {
    if (["http:", "https:"].includes(window.location.protocol)) return window.location.origin;
  }

  throw new Error("Broker endpoint is not configured. Start SyncVoice with its launcher or provide an explicit broker address.");
}

export function getBackendWsUrl(): string {
  if (nativeBackend !== undefined) return nativeWs || getBackendHttpUrl().replace(/^http/, "ws");
  const envUrl = import.meta.env?.VITE_BACKEND_WS_URL;
  if (envUrl && typeof envUrl === "string" && envUrl.trim().length > 0) {
    const ws = new URL(envUrl.trim());
    if (!["ws:", "wss:"].includes(ws.protocol)) throw new Error("WebSocket broker must use ws:// or wss://.");
    if (validateBrokerUrl(ws.href.replace(/^ws/, "http")) !== getBackendHttpUrl()) throw new Error("Broker HTTP and WebSocket addresses must identify the same server.");
    return ws.origin;
  }

  const httpUrl = getBackendHttpUrl();
  return httpUrl.replace(/^http/, "ws");
}

export function getWsRoomUrl(roomId: string, params?: { peerId?: string; nickname?: string }): string {
  const baseWs = getBackendWsUrl();
  const url = new URL(`${baseWs}/ws/${encodeURIComponent(roomId)}`);
  if (params?.peerId) {
    url.searchParams.set("peer_id", params.peerId);
  }
  if (params?.nickname) {
    url.searchParams.set("nickname", params.nickname);
  }
  return url.toString();
}

export function getGdriveStreamUrl(fileId: string): string {
  const baseHttp = getBackendHttpUrl();
  return `${baseHttp}/api/gdrive/stream/${encodeURIComponent(fileId)}`;
}
