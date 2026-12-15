// Builds the Windows release NSIS installer and a self-contained portable ZIP,
// verifies libmpv bundling, and emits SHA-256 checksums for GitHub Releases.
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const frontendDir = join(projectRoot, 'frontend');
const tauriDir = join(frontendDir, 'src-tauri');
const tauriConf = JSON.parse(readFileSync(join(tauriDir, 'tauri.conf.json'), 'utf8'));
const version = tauriConf.version;
const productName = tauriConf.productName || 'SyncVoice';

const libmpvDll = join(projectRoot, '.tools', 'libmpv-win-20261020', 'libmpv-2.dll');
const noticesFile = join(projectRoot, 'THIRD_PARTY_NOTICES.txt');

if (!existsSync(libmpvDll)) {
  throw new Error(
    `Missing ${libmpvDll}. Run "node scripts/prepare-libmpv.mjs windows" before building the Windows release.`
  );
}
if (!existsSync(noticesFile)) {
  throw new Error(`Missing ${noticesFile}.`);
}

const skipBuild = process.argv.includes('--package-only');

async function sha256File(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

function runCommand(command, args, cwd) {
  console.log(`> ${command} ${args.join(' ')}`);
  execFileSync(command, args, {
    cwd,
    stdio: 'inherit',
    windowsHide: true,
  });
}

if (!skipBuild) {
  runCommand(
    process.env.ComSpec || 'cmd.exe',
    ['/d', '/s', '/c', 'npx tauri build --bundles nsis'],
    frontendDir
  );
}

const releaseTargetDir = join(tauriDir, 'target', 'release');
const releaseExe = join(releaseTargetDir, 'syncvoice.exe');
if (!existsSync(releaseExe)) {
  throw new Error(`Release executable not found at ${releaseExe}`);
}

const nsisDir = join(releaseTargetDir, 'bundle', 'nsis');
if (!existsSync(nsisDir)) {
  throw new Error(`NSIS bundle directory not found at ${nsisDir}`);
}
const nsisCandidates = readdirSync(nsisDir).filter(
  (name) => name.endsWith('.exe') && name.includes(version)
);
if (nsisCandidates.length === 0) {
  throw new Error(`No NSIS installer matching version ${version} found in ${nsisDir}`);
}
const nsisSource = join(nsisDir, nsisCandidates[0]);

const outDir = join(projectRoot, 'release-artifacts', 'windows', `v${version}`);
mkdirSync(outDir, { recursive: true });

const installerName = `${productName}_${version}_x64-setup.exe`;
const installerDest = join(outDir, installerName);
copyFileSync(nsisSource, installerDest);

// Assemble self-contained portable package
const portableFolderName = `${productName}_${version}_x64-portable`;
const portableStagingRoot = join(outDir, '_staging_portable');
const portableDir = join(portableStagingRoot, portableFolderName);
rmSync(portableStagingRoot, { recursive: true, force: true });
mkdirSync(portableDir, { recursive: true });

copyFileSync(releaseExe, join(portableDir, `${productName}.exe`));
copyFileSync(libmpvDll, join(portableDir, 'libmpv-2.dll'));
copyFileSync(noticesFile, join(portableDir, 'THIRD_PARTY_NOTICES.txt'));
writeFileSync(
  join(portableDir, 'README-PORTABLE.txt'),
  [
    `${productName} ${version} (Windows x64 Portable)`,
    '='.repeat(48),
    '',
    '1. Extract the entire folder before running SyncVoice.exe.',
    '   Keep libmpv-2.dll in the same folder as SyncVoice.exe so native',
    '   HEVC/MKV/ASS playback stays enabled.',
    '2. Windows SmartScreen note: This free build is unsigned. If Windows',
    '   shows "Windows protected your PC", click "More info" -> "Run anyway".',
    '3. SyncVoice connects to the shared public broker automatically.',
    '   Each participant selects their own local copy of the video file.',
    '4. See THIRD_PARTY_NOTICES.txt for bundled library and font licenses.',
    '',
  ].join('\r\n'),
  'utf8'
);

const portableZipName = `${portableFolderName}.zip`;
const portableZipDest = join(outDir, portableZipName);
rmSync(portableZipDest, { force: true });

// Use PowerShell Compress-Archive (built into Windows, no external zip tool required)
runCommand(
  'powershell.exe',
  [
    '-NoProfile',
    '-Command',
    `Compress-Archive -Path '${portableDir.replace(/'/g, "''")}' -DestinationPath '${portableZipDest.replace(/'/g, "''")}' -CompressionLevel Optimal -Force`,
  ],
  projectRoot
);
rmSync(portableStagingRoot, { recursive: true, force: true });

const artifacts = [];
for (const fileName of [installerName, portableZipName]) {
  const fullPath = join(outDir, fileName);
  const stats = statSync(fullPath);
  const sha256 = await sha256File(fullPath);
  artifacts.push({
    fileName,
    path: fullPath,
    bytes: stats.size,
    sha256,
  });
}

const checksumLines = artifacts.map((item) => `${item.sha256}  ${item.fileName}`).join('\n') + '\n';
const checksumsPath = join(outDir, 'SHA256SUMS.txt');
writeFileSync(checksumsPath, checksumLines, 'utf8');

const manifest = {
  productName,
  version,
  platform: 'windows-x64',
  builtAt: new Date().toISOString(),
  publicBrokerUrl: JSON.parse(readFileSync(join(projectRoot, 'config', 'connection.json'), 'utf8'))
    .publicBrokerUrl,
  libmpvDllSha256: await sha256File(libmpvDll),
  artifacts: artifacts.map(({ fileName, bytes, sha256 }) => ({ fileName, bytes, sha256 })),
};
writeFileSync(join(outDir, 'release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

console.log('\nWindows release artifacts ready:');
for (const item of artifacts) {
  console.log(`  - ${item.fileName} (${(item.bytes / (1024 * 1024)).toFixed(2)} MiB) SHA256=${item.sha256}`);
}
console.log(`  - SHA256SUMS.txt`);
console.log(`Output directory: ${outDir}`);
