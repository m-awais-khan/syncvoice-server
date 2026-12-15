import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebRtcMesh } from "../src/core/webrtcMesh.ts";
import type { PacketEnvelope } from "../src/types/protocol.ts";
const nativeAccess = vi.hoisted(() => vi.fn(async () => true));
vi.mock("../src/core/nativeRuntime.ts", () => ({ verifyNativeMicrophoneAccess: nativeAccess }));

class Channel {
  label = "syncvoice-p2p"; readyState = "open"; bufferedAmount = 0;
  onmessage: ((event: { data: string }) => void) | null = null;
  onopen: (() => void) | null = null; onclose: (() => void) | null = null;
  send = vi.fn(); close = vi.fn();
}
class Connection {
  static instances: Connection[] = [];
  signalingState = "stable"; connectionState = "new";
  localDescription: { type: string; sdp: string } | null = null;
  remoteDescription: { type: string; sdp: string } | null = null;
  onnegotiationneeded: (() => Promise<void>) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  ondatachannel: ((event: { channel: Channel }) => void) | null = null;
  onicecandidate = null; ontrack = null;
  channel = new Channel(); addIceCandidate = vi.fn(async (_candidate: unknown) => {});
  restartIce = vi.fn(); close = vi.fn();
  getSenders = vi.fn<() => RTCRtpSender[]>(() => []);
  getTransceivers = vi.fn<() => RTCRtpTransceiver[]>(() => []);
  addTrack = vi.fn();
  createDataChannel = vi.fn(() => this.channel);
  setRemoteDescription = vi.fn(async (description: { type: string; sdp: string }) => {
    this.remoteDescription = description; this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
  });
  setLocalDescription = vi.fn(async () => {
    this.localDescription = { type: this.signalingState === "have-remote-offer" ? "answer" : "offer", sdp: "sdp" };
    this.signalingState = this.localDescription.type === "offer" ? "have-local-offer" : "stable";
  });
  constructor(public config: unknown) { Connection.instances.push(this); }
}

describe("WebRTC recovery and resource ownership", () => {
  let mesh: WebRtcMesh;
  const callbacks = { sendSignalingMessage: vi.fn(), onRemoteStream: vi.fn(), onRemoteStreamRemoved: vi.fn(), onDataChannelPacket: vi.fn() };
  beforeEach(() => {
    vi.useFakeTimers(); vi.stubGlobal("RTCPeerConnection", Connection); vi.clearAllMocks(); Connection.instances = [];
    nativeAccess.mockResolvedValue(true);
    mesh = new WebRtcMesh("z", callbacks);
  });
  afterEach(() => { mesh.destroy(); vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('uses the selected broker relay configuration when constructing peer connections', () => {
    mesh.destroy();
    const config: RTCConfiguration = { iceTransportPolicy: 'relay', iceServers: [{ urls: ['turns:relay.example.com:443'], username: 'user', credential: 'temporary' }] };
    mesh = new WebRtcMesh('z', callbacks, config); mesh.connectToPeer('a');
    expect(Connection.instances[0].config).toEqual(config);
  });
  it("queues ICE arriving before an offer and flushes it only after the remote description", async () => {
    await mesh.handleIceCandidate("a", "candidate-1", "0", 0);
    const pc = Connection.instances[0]; expect(pc.addIceCandidate).not.toHaveBeenCalled();
    await mesh.handleOffer("a", "offer");
    expect(pc.addIceCandidate).toHaveBeenCalledWith(expect.objectContaining({ candidate: "candidate-1" }));
    expect(pc.setRemoteDescription.mock.invocationCallOrder[0]).toBeLessThan(pc.addIceCandidate.mock.invocationCallOrder[0]);
  });
  it("bounds early candidates and ignores a colliding offer on the impolite side", async () => {
    const entry = mesh.connectToPeer("a");
    entry.makingOffer = true; await mesh.handleOffer("a", "collision");
    expect(Connection.instances[0].setRemoteDescription).not.toHaveBeenCalled();
    await mesh.handleIceCandidate("a", "ignored"); expect(entry.pendingCandidates).toHaveLength(0);
    entry.ignoreOffer = false;
    for (let i = 0; i < 150; i++) await mesh.handleIceCandidate("a", String(i));
    expect(entry.pendingCandidates).toHaveLength(128);
  });
  it("restarts ICE after disconnect and cancels retry timers after recovery", () => {
    mesh.connectToPeer("a"); const pc = Connection.instances[0];
    pc.connectionState = "disconnected"; pc.onconnectionstatechange?.(); vi.advanceTimersByTime(1000);
    expect(pc.restartIce).toHaveBeenCalledTimes(1);
    pc.connectionState = "connected"; pc.onconnectionstatechange?.(); vi.advanceTimersByTime(20_000);
    expect(pc.restartIce).toHaveBeenCalledTimes(1);
  });
  it("stops retrying after three ICE attempts and clears everything on removal", () => {
    mesh.connectToPeer("a"); const pc = Connection.instances[0]; pc.connectionState = "failed"; pc.onconnectionstatechange?.();
    vi.advanceTimersByTime(30_000); expect(pc.restartIce).toHaveBeenCalledTimes(3);
    mesh.disconnectPeer("a"); expect(pc.close).toHaveBeenCalled(); expect(pc.ontrack).toBeNull(); expect(vi.getTimerCount()).toBe(0);
  });
  it("reattaches remote voice after a recovered connection without waiting for a new track event", () => {
    const entry = mesh.connectToPeer("a"); const stream = {} as MediaStream;
    entry.remoteStream = stream;
    const pc = Connection.instances[0];
    pc.connectionState = "disconnected"; pc.onconnectionstatechange?.();
    expect(callbacks.onRemoteStreamRemoved).toHaveBeenCalledWith("a");
    pc.connectionState = "connected"; pc.onconnectionstatechange?.();
    expect(callbacks.onRemoteStream).toHaveBeenCalledWith("a", stream);
  });
  it("falls back when a DataChannel is connecting, congested, or throws", () => {
    mesh.connectToPeer("a"); const dc = Connection.instances[0].channel;
    const packet = { version: 1 } as PacketEnvelope;
    dc.readyState = "connecting"; expect(mesh.sendDirectP2P("a", packet)).toBe(false);
    dc.readyState = "open"; dc.bufferedAmount = 70_000; expect(mesh.sendDirectP2P("a", packet)).toBe(false);
    dc.bufferedAmount = 0; dc.send.mockImplementationOnce(() => { throw new Error("closed"); });
    expect(mesh.sendDirectP2P("a", packet)).toBe(false);
    expect(mesh.sendDirectP2P("a", packet)).toBe(true);
  });
  it("stops microphone tracks if permission finishes after the session was destroyed", async () => {
    const stop = vi.fn(); let grant!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(() => new Promise<MediaStream>((resolve) => { grant = resolve; }));
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const first = mesh.initMicrophone(), second = mesh.initMicrophone();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    mesh.destroy(); grant({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    expect(await first).toBeNull(); expect(await second).toBeNull(); expect(stop).toHaveBeenCalledTimes(1);
  });
  it("releases a WebView stream when Android denies capture and permits a fresh grant", async () => {
    const stop = vi.fn(), stream = { getTracks: () => [{ stop }], getAudioTracks: () => [] } as unknown as MediaStream;
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn(async () => stream) } });
    nativeAccess.mockResolvedValueOnce(false);
    expect(await mesh.initMicrophone()).toBeNull(); expect(stop).toHaveBeenCalledOnce(); expect(mesh.getLocalStream()).toBeNull();
    expect(await mesh.initMicrophone()).toBe(stream); mesh.releaseMicrophone(); expect(stop).toHaveBeenCalledTimes(2);
  });
  it("cancels a microphone grant after Talk was released and can acquire again", async () => {
    const stop = vi.fn(); let grant!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(() => new Promise<MediaStream>((resolve) => { grant = resolve; }));
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    const stream = { getTracks: () => [{ stop }], getAudioTracks: () => [] } as unknown as MediaStream;
    const pending = mesh.initMicrophone(); mesh.releaseMicrophone(); grant(stream);
    expect(await pending).toBeNull(); expect(stop).toHaveBeenCalledTimes(1);
    const next = mesh.initMicrophone(); grant(stream); expect(await next).toBe(stream);
    mesh.releaseMicrophone(); expect(mesh.getLocalStream()).toBeNull(); expect(stop).toHaveBeenCalledTimes(2);
  });
  it.each(['recvonly', 'inactive'] as const)("negotiates sending when Talk follows a %s audio connection", async direction => {
    mesh.connectToPeer('a'); const pc = Connection.instances[0];
    const track = { kind: 'audio', enabled: false, stop: vi.fn() } as unknown as MediaStreamTrack;
    const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
    const sender = { track: null, replaceTrack: vi.fn(async () => {}) } as unknown as RTCRtpSender;
    pc.getSenders.mockReturnValue([sender]);
    pc.getTransceivers.mockReturnValue([{ sender, receiver: { track: { kind: 'audio' } }, direction, currentDirection: direction } as unknown as RTCRtpTransceiver]);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => stream) } });
    expect(await mesh.initMicrophone()).toBe(stream);
    expect(pc.addTrack).toHaveBeenCalledWith(track, stream);
    expect(sender.replaceTrack).not.toHaveBeenCalled();
  });
  it('reuses a previously negotiated sending slot without a new audio section for repeated Talk', async () => {
    mesh.connectToPeer('a'); const pc = Connection.instances[0];
    const track = { kind: 'audio', enabled: false, stop: vi.fn() } as unknown as MediaStreamTrack;
    const stream = { getTracks: () => [track], getAudioTracks: () => [track] } as unknown as MediaStream;
    const sender = { track: null, replaceTrack: vi.fn(async () => {}) } as unknown as RTCRtpSender;
    pc.getSenders.mockReturnValue([sender]);
    pc.getTransceivers.mockReturnValue([{ sender, receiver: { track: { kind: 'audio' } }, direction: 'sendrecv', currentDirection: 'sendrecv' } as unknown as RTCRtpTransceiver]);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => stream) } });
    await mesh.initMicrophone();
    expect(sender.replaceTrack).toHaveBeenCalledWith(track);
    expect(pc.addTrack).not.toHaveBeenCalled();
  });
});
