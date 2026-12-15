// Manual multi-client desktop testing. Reuses the normal public-server launcher.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { launch } from './start.mjs';

const args = process.argv.slice(2);
if (args.length > 1 || args.length === 1 && !['2', '3'].includes(args[0])) {
  console.error('Usage: SyncVoice-Test.cmd [2|3] (default: 3 clients)');
  process.exitCode = 1;
} else {
  const count = Number(args[0] || 3);
  const root = fileURLToPath(new URL('../', import.meta.url));
  const run = resolve(root, 'test-artifacts/manual-desktop', `run-${randomUUID()}`);
  mkdirSync(run, { recursive: true });
  const sessions = [], controller = new AbortController();
  const keys = ['WEBVIEW2_USER_DATA_FOLDER', 'WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS',
    'SYNCVOICE_BROKER_INSTANCE_ID', 'SYNCVOICE_NATIVE_FIXTURE_DIR', 'SYNCVOICE_NATIVE_REAL_FILE'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const stop = async () => {
    controller.abort();
    await Promise.all(sessions.map(session => session.stop()));
  };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  try {
    for (const key of keys) delete process.env[key];
    const clients = [];
    for (let index = 1; index <= count; index++) {
      const profile = resolve(run, `client-${index}`);
      process.env.WEBVIEW2_USER_DATA_FOLDER = profile;
      const session = await launch({ target: 'app', mode: 'remote', quiet: true, signal: controller.signal });
      sessions.push(session);
      clients.push({ client: index, pid: session.children[0].pid, profile,
        mode: session.endpoint.mode, server: session.endpoint.httpUrl });
      console.log(`Client ${index} ready (PID ${session.children[0].pid}), public server, independent profile.`);
    }
    writeFileSync(resolve(run, 'launch.json'), JSON.stringify({ at: new Date().toISOString(), clients }, null, 2));
    console.log('\nCreate one room in the first window. Join its code in the others with different nicknames.');
    console.log('Choose the same local video in every window. Test Play/Pause/Seek, chat and room controls.');
    console.log('All windows share this laptop\'s network; this does not simulate different Wi-Fi.');
    console.log('Close all test windows when finished, or press Ctrl+C here to stop only these clients.');
    await Promise.all(sessions.flatMap(session => session.children)
      .filter(child => child.exitCode === null && child.signalCode === null)
      .map(child => once(child, 'exit')));
  } catch (error) {
    if (!controller.signal.aborted) { console.error(`Desktop test startup: ${error.message}`); process.exitCode = 1; }
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
    await stop(); process.off('SIGINT', stop); process.off('SIGTERM', stop);
  }
}
