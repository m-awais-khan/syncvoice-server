// @vitest-environment node
import { it, expect } from 'vitest';
import { openAsBlob, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { extractMkv } from '../src/core/mkvExtract.ts';
// Explicit mode reads only the real episode already authorized in this session.
it.skipIf(import.meta.env.MODE !== 'phase4-real')('extracts real episode dialogue beyond the old limit with attached fonts', async () => {
  const metadata = JSON.parse(readFileSync(resolve('../test-artifacts/phase2/real-media/source-metadata.json'), 'utf8'));
  const file = await openAsBlob(metadata.source), tracks = await extractMkv(file as unknown as Blob);
  expect(file.size).toBeGreaterThan(10 * 1024 * 1024);
  expect(tracks.some(track => track.content?.includes('0:10:'))).toBe(true);
  expect(tracks.some(track => track.fonts?.length)).toBe(true);
  expect((tracks.find(track => track.name.includes('[Eclipse / JySzE] English'))?.content?.match(/Dialogue:/g)?.length || 0)).toBeGreaterThan(100);
  const result = { passed: true, bytes: file.size, beyondTenMinutes: true, tracks: tracks.map(track => ({ name: track.name, cues: track.content?.match(/Dialogue:/g)?.length, fonts: track.fonts?.map(font => ({ name: font.name, bytes: font.data.length })), warning: track.warning })) };
  mkdirSync(resolve('../test-artifacts/phase4'), { recursive: true }); writeFileSync(resolve('../test-artifacts/phase4/real-mkv-extraction.json'), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
}, 120000);
