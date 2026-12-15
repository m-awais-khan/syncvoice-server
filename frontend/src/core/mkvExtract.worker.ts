import { extractMkv } from './mkvExtract.ts';
import type { MkvRangeSource } from './mkvExtract.ts';
self.onmessage = async (event: MessageEvent<Blob | MkvRangeSource>) => {
  try { self.postMessage({ tracks: await extractMkv(event.data) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : String(error) }); }
};
