// One purpose-driven broker check. No relay secret or full welcome is logged.
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';
import { parseRtcConfiguration } from '../frontend/src/core/rtcConfig.ts';

const base = JSON.parse(readFileSync('config/connection.json', 'utf8')).publicBrokerUrl;
const expected = process.argv.find(arg => arg.startsWith('--policy='))?.slice(9);
if (expected && !['all', 'relay'].includes(expected)) throw Error('Expected policy must be all or relay.');
const out = resolve('test-artifacts/turn'); mkdirSync(out, { recursive: true });
const report = { checkedAt: new Date().toISOString(), endpoint: base,
  scope: 'Broker-delivered ICE configuration only; not allocation, selected relay, voice or device acceptance.' };
let socket;
try {
  const response = await fetch(`${base}/api/runtime`, { signal: AbortSignal.timeout(75000), redirect: 'error' });
  if (!response.ok) throw Error(`Broker readiness returned HTTP ${response.status}.`);
  const identity = await response.json();
  if (identity.service !== 'syncvoice-broker' || identity.protocolVersion !== 1) throw Error('Unexpected broker identity.');
  report.identity = { service: identity.service, protocolVersion: identity.protocolVersion };
  socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws/turn-check-${randomUUID()}?nickname=TURN-preflight`);
  const welcome = await new Promise((yes, no) => {
    const timer = setTimeout(() => no(Error('Timed out waiting for broker welcome.')), 30000);
    socket.once('error', () => { clearTimeout(timer); no(Error('Broker WebSocket transport error.')); });
    socket.on('message', data => {
      let message; try { message = JSON.parse(data.toString()); } catch { return; }
      if (message.type === 'ROOM_WELCOME') { clearTimeout(timer); yes(message); }
    });
  });
  const config = parseRtcConfiguration(welcome.rtc_config);
  if (!config) throw Error('TURN is not configured on the public broker.');
  const urls = config.iceServers.flatMap(server => server.urls);
  report.ice = { policy: config.iceTransportPolicy, serverCount: config.iceServers.length,
    stun: urls.filter(url => url.startsWith('stun')).length,
    turn: urls.filter(url => url.startsWith('turn:')).length,
    turns: urls.filter(url => url.startsWith('turns:')).length };
  if (!report.ice.turn && !report.ice.turns) throw Error('No TURN relay in the broker configuration.');
  if (expected && config.iceTransportPolicy !== expected) throw Error(`Broker policy is not the expected ${expected}.`);
  report.result = 'passed';
} catch (error) {
  report.result = 'failed'; report.error = error.message; process.exitCode = 1;
} finally {
  socket?.terminate();
  writeFileSync(resolve(out, 'broker-preflight.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
