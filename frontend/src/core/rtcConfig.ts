/** Accept a bounded WebRTC configuration from the selected broker. */
export function parseRtcConfiguration(value: unknown): RTCConfiguration | undefined {
  if (value === undefined || value === null) return undefined;
  const config = value as RTCConfiguration;
  if (!config || typeof config !== 'object' || !Array.isArray(config.iceServers) || !config.iceServers.length || config.iceServers.length > 8 || !['all', 'relay'].includes(config.iceTransportPolicy || '')) throw Error('Invalid broker voice configuration.');
  let hasTurn = false;
  const servers = config.iceServers.map(server => {
    if (!server || !Array.isArray(server.urls) || !server.urls.length || server.urls.length > 8) throw Error('Invalid broker voice servers.');
    for (const url of server.urls) {
      if (typeof url !== 'string' || url.length > 512 || !/^(stuns?|turns?):[^\s/@#]+(?:\?transport=(udp|tcp))?$/.test(url)) throw Error('Invalid broker voice address.');
      if (url.startsWith('turn')) {
        hasTurn = true;
        if ([server.username, server.credential].some(s => typeof s !== 'string' || !s.length || s.length > 2048 || /[\u0000-\u001f\u007f]/.test(s))) throw Error('Missing broker relay credentials.');
      }
    }
    return { urls: [...server.urls], username: server.username, credential: server.credential };
  });
  if (config.iceTransportPolicy === 'relay' && !hasTurn) throw Error('Relay-only voice requires a TURN server.');
  return { iceServers: servers, iceTransportPolicy: config.iceTransportPolicy };
}
