import { invoke, isTauri } from "@tauri-apps/api/core";
import { getDefaultBrokerUrl, setNativeBackend } from "./envConfig.ts";

export interface RuntimeInfo {
  platform: "windows" | "android"; brokerHttpUrl: string | null; nativePlayback?: boolean;
  brokerMode?: string; brokerInstanceId?: string | null; advertisedBrokerHttpUrl?: string | null;
}
let runtime: RuntimeInfo | null = null;
let approvedClose=false;
export async function closeNativeWindow():Promise<void>{
  if(!isNative())return;
  const {getCurrentWindow}=await import('@tauri-apps/api/window');
  approvedClose=true;
  try{await getCurrentWindow().close();}catch(error){approvedClose=false;throw error;}
}
export async function bindNativeCloseRequest(request:()=>void):Promise<()=>void>{
  if(!isNative()||nativePlatform()!=='windows')return()=>{};
  const {getCurrentWindow}=await import('@tauri-apps/api/window');
  return getCurrentWindow().onCloseRequested(event=>{
    if(approvedClose){approvedClose=false;return;}
    event.preventDefault();request();
  });
}
export function isNative(): boolean { return isTauri(); }
export function nativePlatform(): RuntimeInfo["platform"] | null { return runtime?.platform ?? null; }
export function usesNativePlayback(): boolean { return runtime?.nativePlayback === true; }
export async function bindNativeStageClick(handler: () => void): Promise<() => void> {
  if (nativePlatform() !== 'windows' || !usesNativePlayback()) return () => {};
  const { getCurrentWebviewWindow } = await import('@tauri-apps/api/webviewWindow');
  return getCurrentWebviewWindow().listen('native-stage-click', handler);
}
export type ControlsLayout = 'dock' | 'chat' | 'overlay';
export interface NativePanelBounds { left:number; top:number; right:number; bottom:number; diameter:number }
export async function setNativeControlsLayout(mode: ControlsLayout, panelBounds?: NativePanelBounds): Promise<void> {
  if (isNative() && usesNativePlayback()) await invoke('controls_overlay', {mode,panelBounds});
}
export function runtimeConnectionInfo(): RuntimeInfo | null { return runtime; }
export async function verifyNativeMicrophoneAccess(): Promise<boolean> {
  return !isNative() || nativePlatform() !== "android" || await invoke<boolean>("microphone_access");
}
export async function initializeNativeRuntime(): Promise<void> {
  if (!isNative()) return;
  runtime = await invoke<RuntimeInfo>("runtime_info");
  const android = runtime.platform === "android";
  setNativeBackend(android ? import.meta.env.VITE_BACKEND_HTTP_URL || runtime.brokerHttpUrl || getDefaultBrokerUrl() : runtime.brokerHttpUrl || getDefaultBrokerUrl(),
    android ? import.meta.env.VITE_BACKEND_WS_URL : undefined,
    runtime.brokerInstanceId ?? (android ? import.meta.env.VITE_BACKEND_INSTANCE_ID : undefined));
}

export async function toggleNativeFullscreen(): Promise<void> {
  if (isNative() && nativePlatform() === "android") {
    await invoke<boolean>("toggle_mobile_fullscreen");
  } else if (isNative()) {
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    const window = getCurrentWindow();
    await window.setFullscreen(!await window.isFullscreen());
  } else if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}
export async function exitNativeFullscreen(): Promise<void> {
  if (isNative() && nativePlatform() === 'android') {
    await invoke<boolean>('toggle_mobile_fullscreen', {enabled:false});
  } else if (isNative()) {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const window = getCurrentWindow(); if (await window.isFullscreen()) await window.setFullscreen(false);
  } else if (document.fullscreenElement) await document.exitFullscreen();
}

/** Runtime lifecycle: never resume playback or reopen the microphone automatically. */
export function bindPlaybackLifecycle(suspend: () => void, resume: () => void, releaseCapture = suspend): () => void {
  const visibility = () => document.hidden ? suspend() : resume();
  const blur = () => releaseCapture();
  const pagehide = () => suspend();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener("pagehide", pagehide);
  window.addEventListener("blur", blur);
  window.addEventListener("pageshow", resume);
  return () => {
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener("pagehide", pagehide);
    window.removeEventListener("blur", blur);
    window.removeEventListener("pageshow", resume);
  };
}
