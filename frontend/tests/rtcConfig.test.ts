import { describe, expect, it } from 'vitest';
import { parseRtcConfiguration } from '../src/core/rtcConfig.ts';
describe('broker WebRTC configuration', () => {
  it('retains the existing STUN defaults when no relay is configured', () => {
    expect(parseRtcConfiguration(undefined)).toBeUndefined();
  });
  it('passes bounded TURN credentials and relay-only policy without provider API keys', () => {
    const value = { iceTransportPolicy: 'relay', iceServers: [{ urls: ['turns:relay.example.com:443?transport=tcp'], username: 'session-user', credential: 'temporary-password', apiKey: 'must-not-forward' }] };
    const parsed = parseRtcConfiguration(value);
    expect(parsed?.iceTransportPolicy).toBe('relay');
    expect(parsed?.iceServers?.[0]).toEqual({ urls: value.iceServers[0].urls, username: 'session-user', credential: 'temporary-password' });
  });
  it('rejects missing TURN credentials, non-ICE URLs, unbounded lists and relay without TURN', () => {
    for (const iceServers of [[{ urls: ['https://relay.example.com'] }], [{ urls: ['turn:relay.example.com'] }], Array(9).fill({ urls: ['stun:relay.example.com'] }), [{ urls: ['stun:relay.example.com'] }]]) {
      expect(() => parseRtcConfiguration({ iceTransportPolicy: 'relay', iceServers })).toThrow();
    }
  });
});
