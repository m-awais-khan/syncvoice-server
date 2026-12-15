import { spawn } from 'node:child_process';
import { mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const label = process.argv[2] || 'baseline';
if (!/^[a-z0-9-]+$/.test(label)) throw Error('Invalid test label');
const out = resolve('test-artifacts/windows-restore');
mkdirSync(out, { recursive: true });
const log = openSync(resolve(out, `${label}.log`), 'a');
const env = { ...process.env,
  SYNCVOICE_BROKER_MODE: 'private',
  SYNCVOICE_NATIVE_FIXTURE_DIR: resolve('test-artifacts/phase2/fixtures'),
  SYNCVOICE_NATIVE_REAL_FILE: JSON.parse(readFileSync('test-artifacts/phase2/real-media/source-metadata.json', 'utf8')).source,
  WEBVIEW2_USER_DATA_FOLDER: resolve(out, `${label}-profile`),
  WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9457 --remote-debugging-address=127.0.0.1',
};
delete env.SYNCVOICE_BACKEND_HTTP_URL;
delete env.SYNCVOICE_BACKEND_WS_URL;
const child = spawn(resolve('frontend/src-tauri/target/debug/syncvoice.exe'), [], {
  cwd: resolve('.'), env, detached: true, windowsHide: true, stdio: ['ignore', log, log],
});
writeFileSync(resolve(out, `${label}-process.json`), JSON.stringify({ pid: child.pid, label, port: 9457 }));
child.unref();
console.log(JSON.stringify({ pid: child.pid, label, port: 9457 }));
