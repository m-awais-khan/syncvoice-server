// Project-local prerequisites. No registry, machine PATH, or existing installations are changed.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, existsSync, writeFileSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const directory = join(root, '.tools/downloads'); mkdirSync(directory, { recursive: true });
const packages = [
  { name: 'gradle-9.6.1-bin.zip', url: 'https://services.gradle.org/distributions/gradle-9.6.1-bin.zip', sha256: '9c0f7faeeb306cb14e4279a3e084ca6b596894089a0638e68a07c945a32c9e14' },
  { name: 'mpv-0.41.0.zip', url: 'https://github.com/mpv-player/mpv/releases/download/v0.41.0/mpv-v0.41.0-x86_64-pc-windows-msvc.zip', sha256: '4e197f729f5071c6772f35fffd96e0f36e3e8a044bd9479b136bb09b7c6a80ff' },
  { name: 'jdk-21.0.12.1.zip', url: 'https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.12.1%2B1/OpenJDK21U-jdk_x64_windows_hotspot_21.0.12.1_1.zip', sha256: 'f9d6e191ab098c0d416e7d588a24420a8621cd2f4720dab2459b8b7b2d2d8b4e' },
  { name: 'android-commandlinetools-15859902.zip', url: 'https://dl.google.com/android/repository/commandlinetools-win-15859902_latest.zip', sha256: '90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a' },
];
async function digest(path) { const hash = createHash('sha256'); for await (const chunk of createReadStream(path)) hash.update(chunk); return hash.digest('hex'); }
for (const item of packages.filter((item) => !process.argv[2] || item.name.startsWith(process.argv[2]))) {
  const path = join(directory, item.name);
  if (!existsSync(path) || await digest(path) !== item.sha256) {
    if (process.platform === 'win32') {
      for (let attempt = 0; attempt < 10; attempt++) {
        const curl = spawn('curl.exe', ['--silent','--show-error','--fail','--location','--continue-at','-','--connect-timeout','20','--max-time','300','--output',path,item.url], { windowsHide: true, stdio: 'inherit' });
        await once(curl, 'exit'); if (curl.exitCode === 0) break;
        if (attempt === 9) throw new Error(`Download failed: ${item.name}`);
        console.log(`Resuming ${item.name} after interrupted transfer`);
      }
    } else {
    for (let attempt = 0; attempt < 5; attempt++) {
      const offset = existsSync(path) ? statSync(path).size : 0;
      console.log(`Downloading ${item.name}, resume offset ${offset}, attempt ${attempt + 1}`);
      try {
        const response = await fetch(item.url, { headers: offset ? { Range: `bytes=${offset}-` } : {}, signal: AbortSignal.timeout(600000) });
        if (!response.ok) throw new Error(`${response.status}: ${item.url}`);
        await pipeline(response.body, createWriteStream(path, { flags: offset && response.status === 206 ? 'a' : 'w' }));
        break;
      } catch (error) { console.log(String(error)); if (attempt === 4) throw error; }
    }
    }
  }
  if (await digest(path) !== item.sha256) throw new Error(`Checksum mismatch: ${item.name}`);
  console.log(`Verified ${item.name}: ${item.sha256}`);
}
writeFileSync(join(directory, 'manifest.json'), JSON.stringify(packages, null, 2));
