/**
 * Sub-5ms 3-slice file fingerprinter for SyncVoice.
 * Slices First 64KB, Middle 64KB, and Last 64KB, appends file size, and computes SHA-256.
 */

export const SLICE_SIZE = 65536; // 64 KB

async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

export async function computePartialFileHash(file: Blob): Promise<string> {
  const size = file.size;

  // Slice 1: First 64KB
  const slice1 = file.slice(0, Math.min(SLICE_SIZE, size));

  // Slice 2: Middle 64KB
  const midStart = Math.floor(size / 2);
  const slice2 = file.slice(midStart, Math.min(midStart + SLICE_SIZE, size));

  // Slice 3: Last 64KB
  const lastStart = Math.max(0, size - SLICE_SIZE);
  const slice3 = file.slice(lastStart, size);

  const [buf1, buf2, buf3] = await Promise.all([
    blobToArrayBuffer(slice1),
    blobToArrayBuffer(slice2),
    blobToArrayBuffer(slice3),
  ]);

  const sizeBytes = new TextEncoder().encode(String(size));
  const totalLength = buf1.byteLength + buf2.byteLength + buf3.byteLength + sizeBytes.byteLength;
  const combined = new Uint8Array(totalLength);

  let offset = 0;
  combined.set(new Uint8Array(buf1), offset);
  offset += buf1.byteLength;
  combined.set(new Uint8Array(buf2), offset);
  offset += buf2.byteLength;
  combined.set(new Uint8Array(buf3), offset);
  offset += buf3.byteLength;
  combined.set(sizeBytes, offset);

  const subtle =
    typeof crypto !== "undefined" && crypto.subtle
      ? crypto.subtle
      : (globalThis as unknown as { crypto?: { subtle?: SubtleCrypto } }).crypto?.subtle;

  if (!subtle) {
    throw new Error("Web Crypto subtle digest is not available in current environment");
  }

  const hashBuffer = await subtle.digest("SHA-256", combined);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}
