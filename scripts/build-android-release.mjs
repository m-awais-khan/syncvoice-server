// Builds the signed ARM64 Android release APK with embedded libmpv,
// verifies its APK signature (v2/v3) and bundled native libraries,
// and emits SHA-256 checksums for GitHub Releases.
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
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const frontendDir = join(projectRoot, 'frontend');
const tauriDir = join(frontendDir, 'src-tauri');
const tauriConf = JSON.parse(readFileSync(join(tauriDir, 'tauri.conf.json'), 'utf8'));
const version = tauriConf.version;
const productName = tauriConf.productName || 'SyncVoice';

const jdkDir = join(projectRoot, '.tools', 'jdk', 'jdk-21.0.12.1+1');
const sdkDir = join(projectRoot, '.tools', 'android-sdk');
const ndkDir = join(sdkDir, 'ndk', '30.0.16248370');
const libmpvDir = join(projectRoot, '.tools', 'libmpv-android-20260811', 'lib', 'arm64-v8a');
const apksignerJar = join(sdkDir, 'build-tools', '36.0.0', 'lib', 'apksigner.jar');

const requiredLibs = [
  'libmpv.so',
  'libavcodec.so',
  'libavdevice.so',
  'libavfilter.so',
  'libavformat.so',
  'libavutil.so',
  'libc++_shared.so',
  'libswresample.so',
  'libswscale.so',
];

for (const lib of requiredLibs) {
  if (!existsSync(join(libmpvDir, lib))) {
    throw new Error(`Missing Android libmpv file ${lib}. Run "node scripts/prepare-libmpv.mjs android" first.`);
  }
}
if (!existsSync(join(jdkDir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'))) {
  throw new Error(`Missing pinned JDK in ${jdkDir}. Run prepare-phase2-tools.mjs first.`);
}
if (!existsSync(apksignerJar)) {
  throw new Error(`Missing Android apksigner.jar at ${apksignerJar}.`);
}

function loadKeystoreConfig() {
  const fromEnv = {
    storeFile: process.env.SYNCVOICE_KEYSTORE_PATH,
    storePassword: process.env.SYNCVOICE_KEYSTORE_PASSWORD,
    keyAlias: process.env.SYNCVOICE_KEY_ALIAS,
    keyPassword: process.env.SYNCVOICE_KEY_PASSWORD,
  };
  if (fromEnv.storeFile && fromEnv.storePassword && fromEnv.keyAlias && fromEnv.keyPassword) {
    return fromEnv;
  }
  const propsPath =
    process.env.SYNCVOICE_KEYSTORE_PROPERTIES ||
    join(homedir(), '.syncvoice-keys', 'keystore.properties');
  if (!existsSync(propsPath)) {
    throw new Error(
      `Release signing credentials not found. Set SYNCVOICE_KEYSTORE_PATH/PASSWORD/KEY_ALIAS/KEY_PASSWORD or create ${propsPath} (see docs/RELEASE_DISTRIBUTION.md).`
    );
  }
  const parsed = {};
  for (const rawLine of readFileSync(propsPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    parsed[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  const config = {
    storeFile: parsed.storeFile,
    storePassword: parsed.storePassword,
    keyAlias: parsed.keyAlias,
    keyPassword: parsed.keyPassword || parsed.storePassword,
  };
  if (!config.storeFile || !config.storePassword || !config.keyAlias || !config.keyPassword) {
    throw new Error(`Incomplete keystore.properties at ${propsPath}.`);
  }
  if (!existsSync(config.storeFile)) {
    throw new Error(`Keystore file does not exist: ${config.storeFile}`);
  }
  return config;
}

async function sha256File(filePath) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk);
  }
  return hash.digest('hex');
}

const signing = loadKeystoreConfig();

const env = {
  ...process.env,
  JAVA_HOME: jdkDir,
  ANDROID_HOME: sdkDir,
  ANDROID_SDK_ROOT: sdkDir,
  NDK_HOME: ndkDir,
  GRADLE_USER_HOME: join(projectRoot, '.tools', 'gradle'),
  ANDROID_USER_HOME: join(projectRoot, '.tools', 'android-user'),
  ORG_GRADLE_PROJECT_syncvoiceMpvProbe: 'true',
  SYNCVOICE_KEYSTORE_PATH: signing.storeFile,
  SYNCVOICE_KEYSTORE_PASSWORD: signing.storePassword,
  SYNCVOICE_KEY_ALIAS: signing.keyAlias,
  SYNCVOICE_KEY_PASSWORD: signing.keyPassword,
  PATH: `${join(jdkDir, 'bin')};${join(sdkDir, 'platform-tools')};${process.env.PATH || ''}`,
};

function run(command, args, cwd) {
  console.log(`> ${command} ${args.join(' ')}`);
  execFileSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    windowsHide: true,
  });
}

run('node', ['scripts/configure-android.mjs'], frontendDir);

// Remove stale non-ARM64 ABI libraries left over from previous emulator builds
// so the ARM64 release APK only contains release arm64-v8a binaries.
const jniLibsDir = join(tauriDir, 'gen', 'android', 'app', 'src', 'main', 'jniLibs');
if (existsSync(jniLibsDir)) {
  for (const abi of readdirSync(jniLibsDir)) {
    if (abi !== 'arm64-v8a') {
      rmSync(join(jniLibsDir, abi), { recursive: true, force: true });
    }
  }
}

const skipBuild = process.argv.includes('--package-only');
if (!skipBuild) {
  run(
    process.env.ComSpec || 'cmd.exe',
    [
      '/d',
      '/s',
      '/c',
      'npx tauri android build --target aarch64 --apk --ci --features custom-protocol,native-probe',
    ],
    frontendDir
  );
}

const apkCandidates = [
  join(tauriDir, 'gen', 'android', 'app', 'build', 'outputs', 'apk', 'universal', 'release', 'app-universal-release.apk'),
  join(tauriDir, 'gen', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
];
const builtApk = apkCandidates.find((p) => existsSync(p));
if (!builtApk) {
  throw new Error(`Signed release APK not found. Checked:\n${apkCandidates.join('\n')}`);
}

console.log('\nVerifying APK signature with apksigner...');
const javaBin = join(jdkDir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
const verifyOutput = execFileSync(javaBin, ['-jar', apksignerJar, 'verify', '--verbose', builtApk], {
  cwd: projectRoot,
  env,
  encoding: 'utf8',
  windowsHide: true,
});
console.log(verifyOutput.trim());
if (!/Verified using v2 scheme \(APK Signature Scheme v2\): true/.test(verifyOutput)) {
  throw new Error('APK Signature Scheme v2 verification failed!');
}

console.log('Verifying bundled ARM64 native libraries inside APK...');
const jarList = execFileSync(join(jdkDir, 'bin', 'jar.exe'), ['tf', builtApk], {
  cwd: projectRoot,
  env,
  encoding: 'utf8',
  windowsHide: true,
});
const entries = new Set(jarList.trim().split(/\r?\n/));
for (const lib of [...requiredLibs, 'libapp_lib.so']) {
  const expected = `lib/arm64-v8a/${lib}`;
  if (!entries.has(expected)) {
    throw new Error(`Missing required native library inside APK: ${expected}`);
  }
}
const nonArm64Libs = [...entries].filter((e) => e.startsWith('lib/') && !e.startsWith('lib/arm64-v8a/'));
if (nonArm64Libs.length > 0) {
  throw new Error(`Unexpected non-arm64 native libraries in APK: ${nonArm64Libs.join(', ')}`);
}

const outDir = join(projectRoot, 'release-artifacts', 'android', `v${version}`);
mkdirSync(outDir, { recursive: true });

const apkName = `${productName}_${version}_arm64-v8a.apk`;
const apkDest = join(outDir, apkName);
copyFileSync(builtApk, apkDest);

const stats = statSync(apkDest);
const sha256 = await sha256File(apkDest);
writeFileSync(join(outDir, 'SHA256SUMS.txt'), `${sha256}  ${apkName}\n`, 'utf8');

const manifest = {
  productName,
  version,
  platform: 'android-arm64-v8a',
  applicationId: 'app.syncvoice.player',
  builtAt: new Date().toISOString(),
  publicBrokerUrl: JSON.parse(readFileSync(join(projectRoot, 'config', 'connection.json'), 'utf8'))
    .publicBrokerUrl,
  bundledLibraries: [...requiredLibs, 'libapp_lib.so'],
  artifact: {
    fileName: apkName,
    bytes: stats.size,
    sha256,
  },
};
writeFileSync(join(outDir, 'release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

// Also emit a combined SHA256SUMS.txt if Windows release artifacts for the same version exist
const winDir = join(projectRoot, 'release-artifacts', 'windows', `v${version}`);
const winSumsPath = join(winDir, 'SHA256SUMS.txt');
if (existsSync(winSumsPath)) {
  const winSums = readFileSync(winSumsPath, 'utf8').trim();
  const combinedDir = join(projectRoot, 'release-artifacts', `v${version}`);
  mkdirSync(combinedDir, { recursive: true });
  writeFileSync(join(combinedDir, 'SHA256SUMS.txt'), `${winSums}\n${sha256}  ${apkName}\n`, 'utf8');
}

console.log('\nAndroid release APK ready:');
console.log(`  - ${apkName} (${(stats.size / (1024 * 1024)).toFixed(2)} MiB) SHA256=${sha256}`);
console.log(`  - SHA256SUMS.txt`);
console.log(`Output directory: ${outDir}`);
