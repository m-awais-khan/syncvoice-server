// A finite idle/wake experiment, never a keep-alive monitor. No rooms or secrets.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const base = new URL(process.argv[2] || 'https://syncvoice-server.onrender.com');
if (base.protocol !== 'https:' || base.pathname !== '/' || base.search || base.hash || base.username || base.password) {
  throw new Error('Provide an HTTPS origin without credentials, path or query');
}
const label = process.argv[3] || 'current';
if (!/^[a-z0-9-]+$/i.test(label)) throw new Error('Use a simple alphanumeric experiment label');
const output = resolve('test-artifacts/pre-release/render-idle', `${label}.json`);
const resume = process.argv[4] === '--resume';
const report = resume ? JSON.parse(await readFile(output, 'utf8')) : { endpoint: base.origin, label, startedAt: new Date().toISOString(),
  scope: 'One HTTPS client. No app, media, voice or cross-network acceptance.',
  idleMs: 16 * 60_000, wakeBudgetMs: 300_000, requests: [], result: 'in-progress' };
if (resume && (report.endpoint !== base.origin || report.label !== label || report.result !== 'in-progress'
    || report.requests.length !== 1 || !report.requests[0].validIdentity || !(Date.parse(report.wakeNotBefore) <= Date.now()))) {
  throw new Error('Resume requires a matching warm-only report and an elapsed idle window');
}
await mkdir(resolve(output, '..'), { recursive: true });
const save = () => writeFile(output, JSON.stringify(report, null, 2) + '\n');
async function request(path, budget) {
  const entry = { path, startedAt: new Date().toISOString() };
  report.requests.push(entry);
  const start = performance.now();
  try {
    const response = await fetch(new URL(path, base), { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(budget) });
    entry.status = response.status;
    entry.contentType = response.headers.get('content-type');
    entry.edgeRequestId = response.headers.get('cf-ray');
    const body = await response.text();
    if (path === '/api/runtime') {
      try {
        const identity = JSON.parse(body);
        entry.validIdentity = response.ok && identity.service === 'syncvoice-broker'
          && identity.protocolVersion === 1 && identity.roomAccessVersion === 1;
        if (entry.validIdentity) entry.instanceId = identity.instanceId;
      } catch { entry.validIdentity = false; }
    } else {
      entry.renderIdleMarker = response.ok && body.trim() === 'User-agent: *\nDisallow: /';
    }
  } catch (error) {
    entry.error = error.name;
    entry.causeCode = error.cause?.code;
  }
  entry.elapsedMs = Math.round(performance.now() - start);
  entry.finishedAt = new Date().toISOString();
  await save();
  console.log(JSON.stringify(entry));
  return entry;
}
try {
  const warm = resume ? report.requests[0] : await request('/api/runtime', 30_000);
  if (!warm.validIdentity) throw new Error('Warm baseline failed; no idle comparison started');
  if (!resume) {
    report.idleStartedAt = new Date().toISOString();
    report.wakeNotBefore = new Date(Date.now() + report.idleMs).toISOString();
    await save();
    console.log(`No service requests for 16 minutes; wake at ${report.wakeNotBefore}. Close other clients to permit idle.`);
    await delay(report.idleMs);
  }
  const marker = await request('/robots.txt', 15_000);
  report.sleepObserved = marker.renderIdleMarker === true;
  report.wakeStartedAt = new Date().toISOString();
  const deadline = performance.now() + report.wakeBudgetMs;
  while (performance.now() < deadline) {
    const entry = await request('/api/runtime', Math.max(1, Math.min(75_000, Math.ceil(deadline - performance.now()))));
    if (entry.validIdentity) {
      report.result = report.sleepObserved ? 'idle-wake-passed' : 'reachable-sleep-not-confirmed';
      report.newInstance = warm.instanceId !== entry.instanceId;
      report.wakeElapsedMs = Date.now() - Date.parse(report.wakeStartedAt);
      break;
    }
    if (deadline - performance.now() > 2000) await delay(2000);
  }
  if (report.result === 'in-progress') report.result = 'wake-failed';
} catch (error) {
  report.result = 'experiment-error';
  report.error = error.message;
} finally {
  report.finishedAt = new Date().toISOString();
  await save();
  console.log(`${report.result}: ${output}`);
}
if (report.result !== 'idle-wake-passed') process.exitCode = 1;
