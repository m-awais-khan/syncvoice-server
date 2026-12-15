// Test-only WebRTC evidence. Never persist credentials, SDP or IP addresses.
export function summarizeRtcStats(records) {
  const byId = new Map(records.map(record => [record.id, record]));
  const selected = new Set(records.filter(record => record.type === 'transport')
    .map(record => record.selectedCandidatePairId).filter(Boolean));
  const candidate = record => record ? {
    candidateType: record.candidateType, protocol: record.protocol,
    relayProtocol: record.relayProtocol,
  } : null;
  return {
    selectedPairs: [...selected].map(id => byId.get(id)).filter(Boolean).map(pair => ({
      state: pair.state, nominated: pair.nominated,
      bytesSent: pair.bytesSent ?? 0, bytesReceived: pair.bytesReceived ?? 0,
      rttMs: Number.isFinite(pair.currentRoundTripTime) ? pair.currentRoundTripTime * 1000 : null,
      local: candidate(byId.get(pair.localCandidateId)),
      remote: candidate(byId.get(pair.remoteCandidateId)),
    })),
    audio: records.filter(record => ['inbound-rtp', 'outbound-rtp'].includes(record.type)
      && (record.kind ?? record.mediaType) === 'audio' && !record.isRemote).map(record => ({
      direction: record.type, packets: record.packetsReceived ?? record.packetsSent ?? 0,
      bytes: record.bytesReceived ?? record.bytesSent ?? 0,
      packetsLost: record.packetsLost, jitterMs: Number.isFinite(record.jitter) ? record.jitter * 1000 : undefined,
    })),
    dataChannels: records.filter(record => record.type === 'data-channel').map(record => ({
      state: record.state, messagesSent: record.messagesSent ?? 0,
      messagesReceived: record.messagesReceived ?? 0,
    })),
  };
}

export function requireSelectedConnection(connections, policy = 'relay') {
  if (!['relay', 'all'].includes(policy)) throw Error('Unexpected ICE policy for the evidence gate.');
  const connected = connections.filter(connection => connection.connectionState === 'connected');
  if (!connected.length) throw Error('No connected WebRTC peer; room membership is insufficient.');
  for (const connection of connected) {
    if (connection.policy !== policy) throw Error(`Transport proof requires broker policy ${policy}.`);
    if (!connection.selectedPairs.some(pair => pair.state === 'succeeded'
      && (policy === 'all' || pair.local?.candidateType === 'relay' || pair.remote?.candidateType === 'relay')
      && pair.bytesSent > 0 && pair.bytesReceived > 0)) {
      throw Error('No selected relay pair with traffic in both directions.');
    }
  }
  return true;
}
export const requireSelectedRelay = connections => requireSelectedConnection(connections, 'relay');

export function audioPacketTotal(connections, direction) {
  return connections.filter(connection => connection.connectionState === 'connected')
    .flatMap(connection => connection.audio).filter(audio => audio.direction === direction)
    .reduce((total, audio) => total + audio.packets, 0);
}

// Install before Join creates peer connections. This observes the real app;
// it does not alter its ICE configuration, signaling, tracks or data packets.
export function createRtcProbe(relayHost = null) {
  if (relayHost !== null && !/^[a-z0-9.-]+$/.test(relayHost)) throw Error('Invalid isolated relay host.');
  return `(()=>{
  if(window.__svRtcProbe)throw Error('RTC probe already installed');
  const Original=window.RTCPeerConnection;
  window.__svRtcProbe={connections:[]};
  window.RTCPeerConnection=class extends Original{
    constructor(...args){
      const host=${JSON.stringify(relayHost)};
      if(host){
        const config=args[0];
        const iceServers=(config?.iceServers??[]).map(server=>({...server,urls:[server.urls].flat().filter(url=>typeof url==='string'&&(url.startsWith('turn:'+host+':')||url.startsWith('turns:'+host+':')))})).filter(server=>server.urls.length);
        if(!iceServers.length)throw Error('Isolated relay host is absent from the broker configuration');
        args[0]={...config,iceServers,iceTransportPolicy:'relay'};
      }
      super(...args);window.__svRtcProbe.connections.push(this);
    }
  };
  const OriginalSocket=window.WebSocket;
  window.__svRtcProbe.sockets=[];
  window.WebSocket=class extends OriginalSocket{
    constructor(...args){super(...args);window.__svRtcProbe.sockets.push(this);}
  };
})()`;
}
// Default remains observation-only. The explicit isolated mode above filters
// broker-delivered settings only in owned test apps; it never changes Render.
export const installRtcProbe = createRtcProbe();

export const readRtcEvidence = `(async()=>{
  const summarize=${summarizeRtcStats.toString()};
  return Promise.all((window.__svRtcProbe?.connections??[]).map(async pc=>({
    connectionState:pc.connectionState,iceState:pc.iceConnectionState,
    policy:pc.getConfiguration().iceTransportPolicy,
    transceivers:pc.getTransceivers().map(t=>({direction:t.direction,currentDirection:t.currentDirection,stopped:t.stopped,sending:t.sender.track?{kind:t.sender.track.kind,state:t.sender.track.readyState,enabled:t.sender.track.enabled}:null})),
    ...summarize([...(await pc.getStats()).values()])
  })));
})()`;
