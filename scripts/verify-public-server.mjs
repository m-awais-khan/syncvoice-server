// Bounded public-broker smoke check; never uploads media or opens microphones.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { brokerUrl, identity } from './start.mjs';
import WebSocket from '../frontend/node_modules/ws/wrapper.mjs';

const base = brokerUrl(process.argv[2] || '');
const output = resolve(process.argv[3] || 'test-artifacts/public-server/live-smoke.json');
const sockets = [];
const checks = [];
const peers = [];
const report = { checkedAt: new Date().toISOString(), endpoint: base, checks,
  limits: ['No native playback, audible voice, TURN, physical latency or cross-network device acceptance.'] };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function connect(room, nickname, intent='join') {
  const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/ws/${room}?intent=${intent}&nickname=${nickname}`);
  const messages = [];
  const errors = [];
  const waiters = new Set();
  socket.addEventListener('message', event => {
    try {const message=JSON.parse(event.data);messages.push(message);if(message.type==='ROOM_POLICY')peer.policy=message.policy;} catch (error) { errors.push(error.message); }
    for (const notify of [...waiters]) notify();
  });
  socket.addEventListener('error', () => { errors.push('WebSocket transport error'); for (const notify of [...waiters]) notify(); });
  socket.addEventListener('close', () => { for (const notify of [...waiters]) notify(); });
  sockets.push(socket);
  const peer = { socket, messages, errors, send: value => socket.send(JSON.stringify(value)) };
  peers.push(peer);
  peer.take = predicate => new Promise((resolve, reject) => {
    let timer;
    const finish = (error, value) => { clearTimeout(timer); waiters.delete(check); error ? reject(error) : resolve(value); };
    const check = () => {
      const index = messages.findIndex(predicate);
      if (index >= 0) return finish(null, messages.splice(index, 1)[0]);
      if (errors.length || socket.readyState === WebSocket.CLOSED) finish(Error(errors[0] || 'WebSocket closed'));
    };
    waiters.add(check);
    timer = setTimeout(() => finish(Error(`Timed out waiting for a message for ${nickname}`)), 30000);
    check();
  });
  peer.welcome = await peer.take(message => message.type === 'ROOM_WELCOME');
  peer.policy=peer.welcome.policy;
  return peer;
}
async function close(peer) {
  if (peer.socket.readyState === WebSocket.CLOSED) return;
  const closed = new Promise(resolve => peer.socket.addEventListener('close', resolve, { once: true }));
  peer.socket.close(1000, 'Smoke check finished');
  await Promise.race([closed, pause(2000)]);
  assert.equal(peer.socket.readyState, WebSocket.CLOSED, 'Owned socket closes');
}
try {
  // A real user-initiated check may need to wake a free instance once.
  const response = await fetch(`${base}/api/runtime`, { signal: AbortSignal.timeout(55000), redirect: 'error' });
  assert.equal(response.status, 200);
  await response.arrayBuffer();
  report.identity = await identity(base);
  assert.equal(report.identity.roomAccessVersion,1);
  checks.push('HTTPS SyncVoice identity and protocol version');
  const root = await fetch(base, { signal: AbortSignal.timeout(10000) });
  report.rootStatus = root.status;
  const room = `verify-${randomUUID()}`;
  report.testRoom = room;
  const a = await connect(room, 'Smoke-A','create');
  const b = await connect(room, 'Smoke-B');
  const c = await connect(room, 'Smoke-C');
  const other = await connect(`${room}-other`, 'Smoke-isolated','create');
  await a.take(message=>message.type==='ROOM_POLICY'&&message.policy.members.length===3);
  assert.equal(b.welcome.room_session_id, a.welcome.room_session_id);
  assert.equal(c.welcome.peers.length, 2);
  assert.equal(c.welcome.host_peer_id, a.welcome.peer_id);
  assert.equal(other.welcome.peers.length, 0);
  assert.notEqual(other.welcome.room_session_id, a.welcome.room_session_id);
  for (const peer of [a, b, c, other]) {
    assert.equal(peer.welcome.drive_enabled, false);
    assert.equal(peer.welcome.media.source_mode, 'local');
  }
  // Save capabilities without exposing any possible relay credentials.
  const rtc = a.welcome.rtc_config;
  report.rtc = { provided: !!rtc, policy: rtc?.iceTransportPolicy || 'client default',
    turnConfigured: !!rtc?.iceServers?.some(server => server.urls.some(url => /^turns?:/.test(url))) };
  checks.push('Public WSS joins, shared session, stable host, isolated room and local-only capability');

  a.send({ type: 'WEBRTC_OFFER', target_peer_id: b.welcome.peer_id, sdp: 'smoke-signaling-only' });
  const offer = await b.take(message => message.type === 'WEBRTC_OFFER');
  assert.equal(offer.from_peer_id, a.welcome.peer_id);
  assert.equal(offer.sdp, 'smoke-signaling-only');
  const fileHash = 'a'.repeat(64);
  a.send({ type: 'UPDATE_FILE_META', file_hash: fileHash, file_name: 'synthetic-smoke.mp4', file_size: 1, duration: 30 });
  await Promise.all([b, c].map(peer => peer.take(message => message.type === 'PEER_FILE_META_UPDATED' && message.file_hash === fileHash)));
  checks.push('Targeted WebRTC signaling and room metadata forwarding');

  for (const packet of [
    { type: 'CHAT_MSG', id: randomUUID(), senderId: a.welcome.peer_id, senderName: 'Smoke-A', text: 'Synthetic transport check', timestamp: 0 },
    { type: 'SYNC_COMMIT', actionId: randomUUID(), clockAuthorityId: a.welcome.peer_id,
      revision: { counter: 1, peerId: a.welcome.peer_id, kind: 'PAUSE' }, command: 'PAUSE', targetTime: 12, executeAtWallClock: 0 },
  ]) {
    const payload = { version: 1, id: randomUUID(), roomSessionId: a.welcome.room_session_id,
      senderSessionId: a.welcome.session_id,policyRevision:a.policy.revision, packet };
    a.send({ type: 'FALLBACK_SYNC_PACKET', target_peer_ids: [b.welcome.peer_id], payload });
    const forwarded = await b.take(message => message.type === 'FALLBACK_SYNC_PACKET' && message.payload.id === payload.id);
    assert.equal(forwarded.from_peer_id, a.welcome.peer_id);
    assert.deepEqual(forwarded.payload, payload);
  }
  await pause(300);
  assert(!c.messages.some(message => ['WEBRTC_OFFER', 'FALLBACK_SYNC_PACKET'].includes(message.type)));
  assert(!other.messages.some(message => ['WEBRTC_OFFER', 'FALLBACK_SYNC_PACKET', 'PEER_FILE_META_UPDATED'].includes(message.type)));
  checks.push('Targeted action/chat WebSocket fallback, no delivery to untargeted or other-room peers');
  const drive = await fetch(`${base}/api/gdrive/stream/deferred-smoke`, { signal: AbortSignal.timeout(10000) });
  assert.equal(drive.status, 404);
  checks.push('Deferred Drive HTTP route returns 404');
  const leaveStarted = performance.now();
  await close(a);
  report.hostLeaving = a.welcome.peer_id;
  const left = await b.take(message => message.type === 'PEER_LEFT' && message.peer_id === a.welcome.peer_id);
  assert.equal(left.host_peer_id, [b.welcome.peer_id, c.welcome.peer_id].sort()[0]);
  report.hostLeaveObservedMs = Math.round(performance.now() - leaveStarted);
  checks.push('Host departure and successor announcement over public WSS');
  await Promise.all([close(b), close(c), close(other)]);
  // Proxy close acknowledgement need not mean the origin has seen the close.
  // Allow the origin's 20-second dead-peer window plus one heartbeat interval.
  await pause(26000);
  report.cleanupObservationWaitMs = 26000;
  const fresh = await connect(room, 'Smoke-fresh','create');
  assert.notEqual(fresh.welcome.room_session_id, a.welcome.room_session_id);
  assert.equal(fresh.welcome.peers.length, 0);
  await close(fresh);
  checks.push('Host handoff and fresh room session after all test peers leave');
  report.result = 'passed';
} catch (error) {
  report.result = 'failed';
  report.error = error.message;
  report.stack = error.stack;
  report.diagnostics = peers.map(peer => ({ peerId: peer.welcome?.peer_id, state: peer.socket.readyState,
    errors: peer.errors, pending: peer.messages.map(message => ({ type: message.type, peerId: message.peer_id, hostPeerId: message.host_peer_id })) }));
  process.exitCode = 1;
} finally {
  for (const socket of sockets) if (socket.readyState < WebSocket.CLOSING) socket.close();
  await mkdir(resolve(output, '..'), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}
