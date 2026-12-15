// Pinned development dependencies only. No installer or release bundling.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

const target = process.argv[2] ?? 'windows';
if (!['windows', 'android'].includes(target)) throw Error('Use windows or android');
const spec = target === 'windows' ? {
  url: 'https://github.com/shinchiro/mpv-winbuild-cmake/releases/download/20261020/mpv-dev-x86_64-20261020-git-6a262d11f6.7z',
  archive: '.tools/downloads/mpv-dev-x86_64-20261020-git-6a262d11f6.7z',
  sha256: 'd16ea67bcc46d4ee9170f05b322d7184768f216f458bef089c3397a6beaff83e',
  bytes: 31611843,
  destination: '.tools/libmpv-win-20261020',
} : {
  url: 'https://github.com/mpv-android/mpv-android/releases/download/2026-08-11/app-default-arm64-v8a-release.apk',
  archive: '.tools/mpv-android-2026-08-11-arm64.apk',
  sha256: '671a1b3f66ee3e598b15be6b3142df2288db01e0ab08fd667851687a15867e05',
  bytes: 46102469,
  destination: '.tools/libmpv-android-20260811',
};
mkdirSync(resolve('.tools/downloads'), { recursive: true });
if (!existsSync(spec.archive)) {
  const response = await fetch(spec.url);
  if (!response.ok) throw Error(`Dependency download: HTTP ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (data.length !== spec.bytes || createHash('sha256').update(data).digest('hex') !== spec.sha256) throw Error('Dependency checksum mismatch');
  await writeFile(spec.archive, data, { flag: 'wx' });
}
const hash = createHash('sha256'); let bytes = 0;
for await (const chunk of createReadStream(spec.archive)) { hash.update(chunk); bytes += chunk.length; }
if (bytes !== spec.bytes || hash.digest('hex') !== spec.sha256) throw Error('Cached dependency checksum mismatch');
mkdirSync(resolve(spec.destination), { recursive: true });
const args = ['-xf', resolve(spec.archive), '-C', resolve(spec.destination)];
// Exclude the separate Android player's JNI glue and application code.
if (target === 'android') args.push(...[
  'libmpv', 'libavcodec', 'libavdevice', 'libavfilter', 'libavformat',
  'libavutil', 'libc++_shared', 'libswresample', 'libswscale',
].map(name => `lib/arm64-v8a/${name}.so`));
execFileSync('tar', args, { stdio: 'inherit', windowsHide: true });
writeFileSync(resolve(spec.destination, 'SYNCVOICE_PROVENANCE.json'), JSON.stringify({ ...spec, purpose: 'Local feasibility only; not an approved release dependency' }, null, 2));
console.log(`Verified and extracted ${target} libmpv into ${spec.destination}`);
