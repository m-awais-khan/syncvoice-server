import { convertFileSrc, invoke } from "@tauri-apps/api/core";
export interface NativeMedia { token: string; name: string; size: number; hash: string; url: string }
export async function pickNativeMedia(): Promise<NativeMedia | null> {
  const media = await invoke<Omit<NativeMedia, "url"> | null>("pick_media");
  return media ? { ...media, url: convertFileSrc(media.token, "media") } : null;
}
export async function closeNativeMedia(token: string): Promise<void> { await invoke("close_media", { token }); }
