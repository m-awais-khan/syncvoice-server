import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { summarizeRtcStats, requireSelectedRelay, requireSelectedConnection, audioPacketTotal, createRtcProbe } from '../turn-evidence.mjs';

test('isolated provider proof filters only owned connections; default probe preserves config', () => {
  const original = { iceTransportPolicy: 'all', iceServers: [
    { urls: ['stun:stun.example:3478'] },
    { urls: ['turn:other.example:3478'], username: 'old', credential: 'old' },
    { urls: ['turn:free.expressturn.com:3478?transport=udp'], username: 'test-user', credential: 'test-password' },
  ] };
  for (const host of [null, 'free.expressturn.com']) {
    class PC { constructor(config) { this.config = config; } }
    const window = { RTCPeerConnection: PC, WebSocket: class {} };
    runInNewContext(createRtcProbe(host), { window });
    const pc = new window.RTCPeerConnection(original);
    assert.equal(pc.config.iceTransportPolicy, host ? 'relay' : 'all');
    assert.equal(pc.config.iceServers.length, host ? 1 : 3);
    if (host) {
      assert.equal(pc.config.iceServers[0].credential, 'test-password');
      assert.throws(() => new window.RTCPeerConnection({ iceServers: [] }), /absent/);
    } else assert.equal(pc.config, original);
  }
  assert.equal(original.iceTransportPolicy, 'all');
  assert.equal(original.iceServers.length, 3);
  assert.throws(() => createRtcProbe('host\"injection'), /Invalid/);
});

function fixture(selected = true, type = 'relay') {
  return [
    { id: 'transport', type: 'transport', selectedCandidatePairId: selected ? 'pair' : undefined },
    { id: 'pair', type: 'candidate-pair', nominated: true, state: 'succeeded', localCandidateId: 'local', remoteCandidateId: 'remote', bytesSent: 100, bytesReceived: 80, currentRoundTripTime: .03 },
    { id: 'local', type: 'local-candidate', candidateType: type, protocol: 'udp', address: '192.0.2.1', username: 'never-export', credential: 'never-export' },
    { id: 'remote', type: 'remote-candidate', candidateType: 'host', protocol: 'udp', address: '192.0.2.2' },
  ];
}
const connection = records => ({ connectionState: 'connected', policy: 'relay', ...summarizeRtcStats(records) });

test('only a transport-selected relay carrying two-way bytes proves TURN', () => {
  assert.equal(requireSelectedRelay([connection(fixture())]), true);
  assert.throws(() => requireSelectedRelay([connection(fixture(false))]), /selected relay/);
  assert.throws(() => requireSelectedRelay([connection(fixture(true, 'srflx'))]), /selected relay/);
  const oneWay = fixture(); oneWay[1].bytesReceived = 0;
  assert.throws(() => requireSelectedRelay([connection(oneWay)]), /selected relay/);
  assert.throws(() => requireSelectedRelay([{ ...connection(fixture()), policy: 'all' }]), /policy relay/);
  assert.throws(() => requireSelectedRelay([{ ...connection(fixture()), connectionState: 'connecting' }]), /membership/);
});
test('reports omit candidate addresses and credentials', () => {
  const summary = summarizeRtcStats(fixture());
  const text = JSON.stringify(summary);
  for (const secret of ['192.0.2.', 'never-export', 'credential', 'username']) assert(!text.includes(secret));
  assert.equal(summary.selectedPairs[0].rttMs, 30);
});
test('direct-first verification accepts a selected direct path only under policy all', () => {
  const evidence = [{ ...connection(fixture(true, 'srflx')), policy: 'all' }];
  assert.equal(requireSelectedConnection(evidence, 'all'), true);
  assert.throws(() => requireSelectedRelay(evidence), /policy relay/);
});
test('voice evidence uses real RTP counters, separately from data-channel traffic', () => {
  const records = [...fixture(),
    { id: 'out', type: 'outbound-rtp', kind: 'audio', packetsSent: 12 },
    { id: 'in', type: 'inbound-rtp', mediaType: 'audio', packetsReceived: 9 },
    { id: 'video', type: 'inbound-rtp', kind: 'video', packetsReceived: 1000 },
    { id: 'data', type: 'data-channel', messagesReceived: 1000 },
  ];
  const evidence = [connection(records)];
  assert.equal(audioPacketTotal(evidence, 'outbound-rtp'), 12);
  assert.equal(audioPacketTotal(evidence, 'inbound-rtp'), 9);
  assert.equal(audioPacketTotal([{ ...evidence[0], connectionState: 'closed' }], 'inbound-rtp'), 0);
});
