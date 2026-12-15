import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mesh = vi.hoisted(() => ({
  initMicrophone: vi.fn<() => Promise<MediaStream | null>>(async () => null),
  destroy: vi.fn(),
  connectToPeer: vi.fn(),
  disconnectPeer: vi.fn(),
  setMicMuted: vi.fn(),
  releaseMicrophone: vi.fn(),
  broadcastP2P: vi.fn(() => true),
  sendDirectP2P: vi.fn((peerId: string) => peerId === "peer-a"),
}));
const hashFile = vi.hoisted(() => vi.fn(async () => "sampled-hash"));
vi.mock("../src/core/webrtcMesh.ts", () => ({ WebRtcMesh: vi.fn(() => mesh) }));
vi.mock("../src/core/fileHash.ts", () => ({ computePartialFileHash: hashFile }));
// These tests isolate room/protocol behavior; readiness has its own real-fetch tests.
vi.mock("../src/core/brokerReadiness.ts", () => ({ verifyBroker: () => {} }));

import { joinRoom, leaveRoom, sendChatMessage, chatMessages, connectionStatus, bindVideoElement, loadLocalFile, currentFile, clockSync, startTalking, stopTalking, isMicMuted, play, wantsPlayback, suspendNativePlayback, resumeNativePlayback, setGoogleDriveSource, localFileMeta, duration, fileFingerprintStatus, driveEnabled, mediaSource, playbackError, isBuffering, playbackState } from "../src/store/roomStore.ts";
import { WebRtcMesh } from "../src/core/webrtcMesh.ts";
import type { PacketEnvelope, P2PPacket } from "../src/types/protocol.ts";
import { peerReadiness, remoteMicMuted, localPlayerReady, canTalk, canChat, roomPolicy, administerRoom, pendingRequests, audioMixer, roomNotice, setRoomNotice,reactToChat,chatUnreadCount,markChatRead, measuredRttMs, measuredDriftMs, isLocalClockHost } from '../src/store/roomStore.ts';
const NativeURL = URL;

class MockSocket {
  static OPEN = 1;
  static instances: MockSocket[] = [];
  readyState = 0;
  bufferedAmount = 0;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: string) { MockSocket.instances.push(this); }
  send(data: string) { this.sent.push(data); }
  close() { this.readyState = 3; this.onclose?.(); }
  receive(message: unknown) {
    const value=message as Record<string,unknown>;
    // Explicit public-room fixture for protocol/media tests; new admission
    // tests can supply null to verify an outdated server fails closed.
    if(value.type==='ROOM_WELCOME'&&!('policy' in value)){
      const members=[{peer_id:value.peer_id,session_id:value.session_id},...(value.peers as Array<{peer_id:string;session_id:string}>)];
      value.policy={revision:1,private:false,approval_required:false,admin_peer_id:value.peer_id,members:members.map(p=>({...p,talk:true,chat:true}))};
      value.resume_token='fixture-capability';
    }
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

describe("room delivery with one open and one connecting DataChannel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", MockSocket);
    MockSocket.instances = [];
    vi.clearAllMocks();
    hashFile.mockImplementation(async () => "sampled-hash");
    mesh.sendDirectP2P.mockImplementation((peerId: string) => peerId === "peer-a");
    let nextUrl = 0;
    vi.stubGlobal("URL", class extends NativeURL {
      static createObjectURL = vi.fn(() => `blob:test-${++nextUrl}`);
      static revokeObjectURL = vi.fn();
    });
  });

  async function enter(host = "peer-local", options: Record<string, unknown> = {}) {
    await joinRoom("delivery-room", "Alice");
    const socket = MockSocket.instances.at(-1)!; socket.readyState = MockSocket.OPEN;
    socket.receive({ type: "ROOM_WELCOME", peer_id: "peer-local", session_id: "session-local", room_session_id: "room-session",
      host_peer_id: host, media: { source_mode: "local" }, peers: [
        { peer_id: "peer-a", session_id: "session-a", nickname: "Bob" },
        { peer_id: "peer-b", session_id: "session-b", nickname: "Carol" },
      ], ...options });
    return socket;
  }
  function videoElement(readyState = 4) {
    const video = document.createElement("video");
    Object.defineProperties(video, { readyState: { value: readyState, configurable: true }, duration: { value: 100 },
      pause: { value: vi.fn() }, play: { value: vi.fn(async () => {}) }, load: { value: vi.fn() } });
    return video;
  }
  function receiveP2P(packet: P2PPacket, id = crypto.randomUUID()) {
    const envelope: PacketEnvelope = { version: 1, id, roomSessionId: "room-session", senderSessionId: "session-a", packet,policyRevision:roomPolicy()?.revision };
    vi.mocked(WebRtcMesh).mock.calls.at(-1)![1].onDataChannelPacket(envelope, "peer-a");
    return envelope;
  }
  afterEach(() => {
    leaveRoom();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps pending clients outside the room and rejects a server without admission support',async()=>{
    await joinRoom('private','Guest',undefined,{intent:'join',request_access:true});
    let socket=MockSocket.instances.at(-1)!;socket.readyState=1;socket.onopen?.();
    expect(JSON.parse(socket.sent[0])).toMatchObject({type:'ROOM_ENTER',intent:'join',request_access:true});
    socket.receive({type:'ADMISSION_PENDING',request_id:'request',timeout_seconds:120});
    expect(connectionStatus()).toBe('PENDING');expect(canTalk()).toBe(false);expect(canChat()).toBe(false);
    expect(mesh.connectToPeer).not.toHaveBeenCalled();expect(pendingRequests()).toEqual([]);
    await joinRoom('old','Guest');socket=MockSocket.instances.at(-1)!;socket.readyState=1;
    socket.receive({type:'ROOM_WELCOME',policy:null});expect(connectionStatus()).toBe('ERROR');
  });

  it('revokes local capture, rejects direct and fallback chat, and gates remote voice at recipients',async()=>{
    const socket=await enter();const callbacks=vi.mocked(WebRtcMesh).mock.calls.at(-1)![1];
    const attach=vi.spyOn(audioMixer,'attachPeerStream').mockImplementation(()=>{});
    const remove=vi.spyOn(audioMixer,'removePeerStream').mockImplementation(()=>{});
    const stream={} as MediaStream;callbacks.onRemoteStream('peer-a',stream);expect(attach).toHaveBeenCalledOnce();
    const original=roomPolicy()!;
    socket.receive({type:'ROOM_POLICY',policy:{...original,revision:2,members:original.members.map(p=>({...p,talk:false,chat:false}))}});
    expect(canTalk()).toBe(false);expect(canChat()).toBe(false);expect(mesh.releaseMicrophone).toHaveBeenCalled();
    startTalking();expect(mesh.initMicrophone).not.toHaveBeenCalled();expect(isMicMuted()).toBe(true);
    expect(remove).toHaveBeenCalledWith('peer-a');callbacks.onRemoteStream('peer-a',stream);expect(attach).toHaveBeenCalledOnce();
    const chat={type:'CHAT_MSG',id:'denied',senderId:'peer-a',senderName:'Bob',text:'blocked',timestamp:0} as const;
    const envelope=receiveP2P(chat);socket.receive({type:'FALLBACK_SYNC_PACKET',from_peer_id:'peer-a',payload:{...envelope,id:'fallback'}});
    sendChatMessage('blocked local');expect(chatMessages).toHaveLength(0);
    socket.receive({type:'ROOM_POLICY',policy:{...original,revision:3}});expect(canTalk()).toBe(true);expect(canChat()).toBe(true);expect(attach).toHaveBeenCalledTimes(2);
    callbacks.onDataChannelPacket({...envelope,id:'stale',policyRevision:1},'peer-a');expect(chatMessages).toHaveLength(0);
    receiveP2P({...chat,id:'allowed'});expect(chatMessages).toHaveLength(1);
    socket.receive({type:'ROOM_POLICY',policy:{...original,revision:2}});expect(roomPolicy()?.revision).toBe(3);
  });

  it('routes admin commands only over signaling and retains the private membership on reconnect',async()=>{
    const socket=await enter();administerRoom({action:'revoke_invite'});
    expect(socket.sent.map(x=>JSON.parse(x)).some(x=>x.type==='ROOM_ADMIN')).toBe(true);
    socket.onclose?.();vi.advanceTimersByTime(500);
    const retry=MockSocket.instances.at(-1)!;retry.readyState=1;retry.onopen?.();
    expect(JSON.parse(retry.sent[0])).toMatchObject({type:'ROOM_ENTER',intent:'join',resume_token:'fixture-capability',room_session_id:'room-session'});
    expect(canTalk()).toBe(false);expect(canChat()).toBe(false);
  });
  it('replaces disabled notices on enable, combines changes and preserves dismissal on duplicate policies',async()=>{
    const socket=await enter();const original=roomPolicy()!;
    const policy=(revision:number,talk:boolean,chat:boolean)=>({...original,revision,members:original.members.map(p=>p.peer_id==='peer-local'?{...p,talk,chat}:p)});
    socket.receive({type:'ROOM_POLICY',policy:policy(2,true,false)});expect(roomNotice()).toContain('disabled your chat');
    socket.receive({type:'ROOM_POLICY',policy:policy(3,true,true)});expect(roomNotice()).toContain('enabled your chat');expect(roomNotice()).not.toContain('disabled');
    socket.receive({type:'ROOM_POLICY',policy:policy(4,false,false)});expect(roomNotice()).toContain('disabled your Talk');expect(roomNotice()).toContain('disabled your chat');
    socket.receive({type:'ROOM_POLICY',policy:policy(5,true,false)});expect(roomNotice()).toContain('enabled your Talk');expect(roomNotice()).not.toContain('disabled your Talk');
    socket.receive({type:'ROOM_POLICY',policy:policy(6,false,true)});expect(roomNotice()).toContain('disabled your Talk');expect(roomNotice()).toContain('enabled your chat');
    setRoomNotice(null);socket.receive({type:'ROOM_POLICY',policy:policy(6,false,true)});expect(roomNotice()).toBeNull();
    socket.receive({type:'ROOM_POLICY',policy:policy(2,true,false)});expect(roomNotice()).toBeNull();
  });
  it('clears old permission notices when a reconnected session receives its welcome',async()=>{
    const socket=await enter();const original=roomPolicy()!;
    socket.receive({type:'ROOM_POLICY',policy:{...original,revision:2,members:original.members.map(p=>({...p,chat:false}))}});expect(roomNotice()).toContain('disabled');
    socket.onclose?.();vi.advanceTimersByTime(500);const retry=MockSocket.instances.at(-1)!;retry.readyState=1;
    retry.receive({type:'ROOM_WELCOME',peer_id:'peer-local',session_id:'session-rejoined',room_session_id:'room-session',host_peer_id:'peer-local',peers:[],media:{source_mode:'local'}});
    expect(roomNotice()).toBeNull();
  });

  it('announces an absent admin and replaces that notice when the broker promotes the local member',async()=>{
    const socket=await enter();
    const original=roomPolicy()!;
    socket.receive({type:'ROOM_POLICY',policy:{...original,revision:2,admin_peer_id:'peer-a'}});
    const withoutAdmin={...original,revision:3,admin_peer_id:null,members:original.members.filter(p=>p.peer_id!=='peer-a')};
    socket.receive({type:'ROOM_POLICY',policy:withoutAdmin});
    expect(roomNotice()).toContain('will transfer admin access automatically');
    setRoomNotice(null);
    socket.receive({type:'ROOM_POLICY',policy:{...withoutAdmin,revision:4}});
    expect(roomNotice()).toBeNull();
    socket.receive({type:'ROOM_POLICY',policy:{...withoutAdmin,revision:5,admin_peer_id:'peer-local'}});
    expect(roomNotice()).toBe('You are now the room admin.');
    administerRoom({action:'revoke_invite'});
    expect(JSON.parse(socket.sent.at(-1)!)).toMatchObject({type:'ROOM_ADMIN',command:{action:'revoke_invite'}});
  });

  it('uses server-provided relays and defers Drive in a local-only shared session', async () => {
    const rtc = { iceTransportPolicy: 'relay', iceServers: [{ urls: ['turns:relay.example.com:443?transport=tcp'], username: 'test-user', credential: 'temporary' }] };
    await enter('peer-local', { rtc_config: rtc, drive_enabled: false });
    expect(vi.mocked(WebRtcMesh).mock.calls.at(-1)?.[2]).toEqual(rtc);
    expect(driveEnabled()).toBe(false);
    setGoogleDriveSource('deferred');
    expect(mediaSource.source_mode).toBe('local'); expect(playbackError()).toContain('deferred');
    leaveRoom(); expect(driveEnabled()).toBe(true);
  });

  it('accepts only increasing readiness reports from the current peer session and clears on rejoin',async()=>{
    await enter();
    receiveP2P({type:'MEDIA_READY',ready:true,fileHash:'hash',sequence:2});
    expect(peerReadiness['peer-a'].ready).toBe(true);
    receiveP2P({type:'MEDIA_READY',ready:false,fileHash:null,sequence:1});
    expect(peerReadiness['peer-a'].ready).toBe(true);
    receiveP2P({type:'MEDIA_READY',ready:false,fileHash:null,sequence:3});
    expect(peerReadiness['peer-a'].ready).toBe(false);
    await enter();expect(peerReadiness['peer-a']).toBeUndefined();expect(localPlayerReady()).toBe(false);
  });

  it('tracks reported mute independently of silence, ignores old sequences and expires unknown status',async()=>{
    const socket=await enter();expect(remoteMicMuted('peer-a')).toBeUndefined();
    receiveP2P({type:'MEDIA_READY',ready:false,fileHash:null,sequence:2,micMuted:false});
    expect(remoteMicMuted('peer-a')).toBe(false);
    receiveP2P({type:'MEDIA_READY',ready:false,fileHash:null,sequence:1,micMuted:true});
    expect(remoteMicMuted('peer-a')).toBe(false);
    receiveP2P({type:'MEDIA_READY',ready:false,fileHash:null,sequence:3,micMuted:true});
    expect(remoteMicMuted('peer-a')).toBe(true);
    receiveP2P({type:'MEDIA_READY',ready:false,fileHash:null,sequence:4});
    expect(remoteMicMuted('peer-a')).toBeUndefined(); // Older clients do not report capture.
    receiveP2P({type:'MEDIA_READY',ready:false,fileHash:null,sequence:5,micMuted:false});
    vi.advanceTimersByTime(7000);expect(remoteMicMuted('peer-a')).toBeUndefined();
    const policy=roomPolicy()!;socket.receive({type:'ROOM_POLICY',policy:{...policy,revision:2,members:policy.members.map(p=>p.peer_id==='peer-a'?{...p,talk:false}:p)}});
    expect(remoteMicMuted('peer-a')).toBe(true);
    await enter();expect(remoteMicMuted('peer-a')).toBeUndefined();
  });

  it('shares reply references and reactions over direct/targeted fallback with ordered removal',async()=>{
    const socket=await enter();sendChatMessage('Original');const original=chatMessages[0];
    const target={id:original.id,senderId:original.senderId};
    sendChatMessage('A reply',target);expect(chatMessages[1].replyTo).toEqual(target);
    expect(reactToChat(target,'😂')).toBe(true);
    expect(original.reactions?.[0].emoji).toBe('😂');
    const sent=socket.sent.map(s=>JSON.parse(s));expect(sent).toContainEqual(expect.objectContaining({type:'FALLBACK_SYNC_PACKET',target_peer_ids:['peer-b'],payload:expect.objectContaining({packet:expect.objectContaining({type:'CHAT_MSG',text:'',reaction:expect.objectContaining({target,emoji:'😂'})})})}));
    const reaction=(sequence:number,emoji:string|null)=>({type:'CHAT_MSG',id:crypto.randomUUID(),senderId:'peer-a',senderName:'Bob',text:'',timestamp:0,reaction:{target,emoji,sequence}} as const);
    receiveP2P(reaction(2,'❤️'));receiveP2P(reaction(1,'👍'));
    expect(original.reactions?.find(r=>r.senderId==='peer-a')?.emoji).toBe('❤️');
    expect(original.reactions?.find(r=>r.senderId==='peer-a')?.senderName).toBe('Bob');
    receiveP2P(reaction(3,null));receiveP2P(reaction(2,'❤️'));
    expect(original.reactions?.find(r=>r.senderId==='peer-a')?.emoji).toBeNull();expect(chatMessages).toHaveLength(2);
    expect(reactToChat(target,'😂')).toBe(true);expect(original.reactions?.find(r=>r.senderId==='peer-local')?.emoji).toBeNull();
    expect(reactToChat(target,'not-emoji')).toBe(false);
    const policy=roomPolicy()!;socket.receive({type:'ROOM_POLICY',policy:{...policy,revision:2,members:policy.members.map(m=>({...m,chat:false}))}});
    expect(reactToChat(target,'👍')).toBe(false);receiveP2P(reaction(4,'👍'));
    expect(original.reactions?.find(r=>r.senderId==='peer-a')?.emoji).toBeNull();
  });
  it('counts incoming messages once, excluding own messages/reactions and resetting on read/leave',async()=>{
    await enter();sendChatMessage('Own');expect(chatUnreadCount()).toBe(0);
    const msg={type:'CHAT_MSG',id:'new',senderId:'peer-a',senderName:'Bob',text:'New',timestamp:0} as const;
    receiveP2P(msg);receiveP2P(msg);expect(chatUnreadCount()).toBe(1);
    const reaction={...msg,id:'reaction',text:'',reaction:{target:{id:'new',senderId:'peer-a'},emoji:'👍',sequence:1}};
    receiveP2P(reaction);expect(chatUnreadCount()).toBe(1);markChatRead();expect(chatUnreadCount()).toBe(0);
    receiveP2P({...msg,id:'next'});expect(chatUnreadCount()).toBe(1);leaveRoom();expect(chatUnreadCount()).toBe(0);
  });

  it('immediately publishes capture start/stop to direct and fallback recipients without a video',async()=>{
    const socket=await enter();mesh.sendDirectP2P.mockImplementation(id=>id==='peer-a');
    mesh.initMicrophone.mockResolvedValueOnce({} as MediaStream);
    startTalking();await Promise.resolve();await Promise.resolve();
    expect(isMicMuted()).toBe(false);
    expect(mesh.sendDirectP2P).toHaveBeenCalledWith('peer-a',expect.objectContaining({packet:expect.objectContaining({type:'MEDIA_READY',micMuted:false})}));
    expect(socket.sent.map(s=>JSON.parse(s))).toContainEqual(expect.objectContaining({type:'FALLBACK_SYNC_PACKET',target_peer_ids:['peer-b'],payload:expect.objectContaining({packet:expect.objectContaining({type:'MEDIA_READY',micMuted:false})})}));
    stopTalking();expect(isMicMuted()).toBe(true);
    expect(mesh.sendDirectP2P).toHaveBeenLastCalledWith('peer-b',expect.objectContaining({packet:expect.objectContaining({type:'MEDIA_READY',micMuted:true})}));
    const callbacks=vi.mocked(WebRtcMesh).mock.calls.at(-1)![1];callbacks.onDataChannelOpen?.('peer-a');
    expect(socket.sent.map(s=>JSON.parse(s))).toContainEqual(expect.objectContaining({payload:expect.objectContaining({packet:expect.objectContaining({type:'MEDIA_READY',micMuted:true})})}));
  });

  it("delivers over P2P to the ready peer and targeted WS to the connecting peer", async () => {
    await joinRoom("delivery-room", "Alice");
    const socket = MockSocket.instances[0];
    socket.readyState = MockSocket.OPEN;
    socket.onopen?.();
    socket.receive({
      type: "ROOM_WELCOME", peer_id: "peer-local", session_id: "session-local",
      host_peer_id: "peer-local",
      room_session_id: "room-session", media: { source_mode: "local" },
      peers: [
        { peer_id: "peer-a", session_id: "session-a", nickname: "Bob" },
        { peer_id: "peer-b", session_id: "session-b", nickname: "Carol" },
      ],
    });
    socket.sent = [];
    mesh.sendDirectP2P.mockClear();
    sendChatMessage("Everyone must receive this");

    expect(mesh.sendDirectP2P).toHaveBeenCalledWith("peer-a", expect.any(Object));
    expect(mesh.sendDirectP2P).toHaveBeenCalledWith("peer-b", expect.any(Object));
    const fallback = socket.sent.map((item) => JSON.parse(item)).find((item) => item.type === "FALLBACK_SYNC_PACKET");
    expect(fallback?.target_peer_ids).toEqual(["peer-b"]);
  });

  it("waits for ROOM_WELCOME before reporting CONNECTED", async () => {
    await joinRoom("room", "Alice");
    MockSocket.instances[0].readyState = 1; MockSocket.instances[0].onopen?.();
    expect(connectionStatus()).toBe("CONNECTING");
  });
  it("does not capture on join or unmute a late microphone grant after Talk is released", async () => {
    await enter(); expect(mesh.initMicrophone).not.toHaveBeenCalled();
    let grant!: (stream: MediaStream) => void;
    mesh.initMicrophone.mockImplementationOnce(() => new Promise<MediaStream>((resolve) => { grant = resolve; }));
    startTalking(); expect(mesh.initMicrophone).toHaveBeenCalledTimes(1);
    stopTalking(); grant({} as MediaStream); await Promise.resolve();
    expect(isMicMuted()).toBe(true);
    expect(mesh.setMicMuted).not.toHaveBeenCalledWith(false);
    expect(mesh.releaseMicrophone).toHaveBeenCalled();
  });

  it("opens and releases Talk without a local video while still pausing the room", async () => {
    const socket = await enter(); bindVideoElement(videoElement(0));
    expect(currentFile()).toBeNull();
    mesh.initMicrophone.mockResolvedValueOnce({} as MediaStream);
    socket.sent = []; mesh.sendDirectP2P.mockClear();
    startTalking(); await Promise.resolve();
    expect(mesh.initMicrophone).toHaveBeenCalledOnce();
    expect(mesh.setMicMuted).toHaveBeenCalledWith(false);
    expect(isMicMuted()).toBe(false);
    expect(isBuffering()).toBe(false); expect(playbackState()).toBe("PAUSED");
    const pause = socket.sent.map(item => JSON.parse(item)).find(message =>
      message.type === "FALLBACK_SYNC_PACKET" && message.payload.packet.type === "SYNC_COMMIT");
    expect(pause?.payload.packet.command).toBe("PAUSE");
    stopTalking(); expect(isMicMuted()).toBe(true);
    expect(mesh.releaseMicrophone).toHaveBeenCalled();
  });

  it("retains the requested seek before metadata arrives and ACKs only after buffering", async () => {
    await enter(); const video = videoElement(0); bindVideoElement(video);
    mesh.sendDirectP2P.mockClear();
    receiveP2P({ type: "SYNC_PREPARE", actionId: "early-seek", revision: { counter: 1, peerId: "peer-a", kind: "PREPARE" },
      clockAuthorityId: "peer-local", issuedBy: "peer-a", issuedAtWallClock: clockSync.now(), command: "PLAY", targetTime: 40 });
    expect(video.currentTime).toBe(40);
    expect(mesh.sendDirectP2P.mock.calls.some((call) => (call as unknown as [string, PacketEnvelope])[1].packet.type === "SYNC_BUFFER_ACK")).toBe(false);
    Object.defineProperty(video, "readyState", { value: 4 }); video.dispatchEvent(new Event("canplay"));
    expect(mesh.sendDirectP2P.mock.calls.some((call) => (call as unknown as [string, PacketEnvelope])[1].packet.type === "SYNC_BUFFER_ACK")).toBe(true);
  });

  it("broadcasts one pause on suspension and cancels a pending room start", async () => {
    const socket = await enter(); const video = videoElement(); bindVideoElement(video);
    play(); expect(wantsPlayback()).toBe(true);
    mesh.sendDirectP2P.mockClear(); socket.sent = [];
    suspendNativePlayback(); suspendNativePlayback();
    const pauses = socket.sent.map(item => JSON.parse(item)).filter(message =>
      message.type === "FALLBACK_SYNC_PACKET" && message.payload.packet.type === "SYNC_COMMIT" && message.payload.packet.command === "PAUSE");
    expect(pauses).toHaveLength(1);
    expect(pauses[0].target_peer_ids).toEqual(["peer-a", "peer-b"]);
    expect(mesh.sendDirectP2P).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4000); expect(video.play).not.toHaveBeenCalled();
    resumeNativePlayback(); expect(wantsPlayback()).toBe(false);
  });

  it("deduplicates chat arriving through both P2P and WS", async () => {
    const socket = await enter();
    const envelope = receiveP2P({ type: "CHAT_MSG", id: "chat-1", senderId: "peer-a", senderName: "Forged Name", text: "hello", timestamp: 10 });
    socket.receive({ type: "FALLBACK_SYNC_PACKET", from_peer_id: "peer-a", payload: envelope });
    expect(chatMessages).toHaveLength(1); expect(chatMessages[0].senderName).toBe("Bob");
  });

  it("preserves selected media while reconnecting and cancels retries on leave", async () => {
    const socket = await enter(); const video = videoElement(); bindVideoElement(video);
    const file = new File(["media"], "episode.mp4"); await loadLocalFile(file);
    socket.onclose?.(); expect(connectionStatus()).toBe("RECONNECTING"); expect(currentFile()).toBe(file);
    expect(video.pause).toHaveBeenCalled();
    vi.advanceTimersByTime(500); expect(MockSocket.instances).toHaveLength(2);
    leaveRoom(); vi.advanceTimersByTime(30_000); expect(MockSocket.instances).toHaveLength(2); expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores an old connection's late messages after joining a new room", async () => {
    const old = await enter(); const oldMessage = old.onmessage!;
    await enter(); oldMessage({ data: JSON.stringify({ type: "PEER_LEFT", peer_id: "peer-a", host_peer_id: "peer-b" }) });
    sendChatMessage("new session");
    expect(mesh.sendDirectP2P).toHaveBeenCalledWith("peer-a", expect.anything()); expect(connectionStatus()).toBe("CONNECTED");
  });

  it("revokes replaced object URLs and leaves no room media or timers on exit", async () => {
    await enter(); bindVideoElement(videoElement());
    await loadLocalFile(new File(["one"], "one.mp4"));
    await loadLocalFile(new File(["two"], "two.mp4"));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test-1");
    leaveRoom(); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test-2");
    expect(currentFile()).toBeNull(); expect(vi.getTimerCount()).toBe(0);
  });

  it("does not publish an old file hash when its load completes after a replacement", async () => {
    await enter(); bindVideoElement(videoElement());
    let resolve!: (hash: string) => void;
    hashFile.mockImplementationOnce(() => new Promise<string>((done) => { resolve = done; }));
    const old = loadLocalFile(new File(["old"], "old.mp4"));
    await loadLocalFile(new File(["new"], "new.mp4")); resolve("old-hash"); await old;
    const socket = MockSocket.instances.at(-1)!;
    const metadata = socket.sent.map((item) => JSON.parse(item)).filter((message) => message.type === "UPDATE_FILE_META");
    expect(metadata.map((message) => message.file_name)).toEqual(["new.mp4"]);
  });

  it("reports only fresh clock and matching-media drift samples and clears them on disconnect", async () => {
    const socket = await enter("peer-a");
    const video = videoElement();
    bindVideoElement(video);
    await loadLocalFile(new File(["media"], "sample.mp4"));
    video.dispatchEvent(new Event("loadedmetadata"));
    video.dispatchEvent(new Event("canplay"));
    expect(measuredRttMs()).toBeNull();
    expect(measuredDriftMs()).toBeNull();
    const ping = clockSync.createPing();
    vi.advanceTimersByTime(32);
    receiveP2P({type:"CLOCK_PONG",t0:ping.t0,t1:ping.t0+16,t2:ping.t0+16,pingId:ping.pingId});
    expect(measuredRttMs()).toBe(32);
    receiveP2P({type:"HEARTBEAT",hostPeerId:"peer-a",currentTime:0.02,paused:true,playbackRate:1,sentAtWallClock:clockSync.now(),revision:null});
    expect(measuredDriftMs()).toBeNull();
    receiveP2P({type:"MEDIA_READY",ready:true,fileHash:"sampled-hash",sequence:1});
    expect(measuredDriftMs()).toBe(20);
    receiveP2P({type:"MEDIA_READY",ready:true,fileHash:"another-file",sequence:2});
    expect(measuredDriftMs()).toBeNull();
    vi.advanceTimersByTime(7000);
    expect(measuredRttMs()).toBeNull();
    socket.onclose?.();
    expect(measuredDriftMs()).toBeNull();
    await enter();
    expect(isLocalClockHost()).toBe(true);
    expect(measuredRttMs()).toBeNull();
    expect(measuredDriftMs()).toBeNull();
  });

  it("recovers late-join playback from the authority without seeking again on every clock pong", async () => {
    await enter("peer-a"); const video = videoElement(); bindVideoElement(video);
    const ping = mesh.sendDirectP2P.mock.calls.map((call) => (call as unknown as [string, PacketEnvelope])[1].packet).findLast((packet) => packet.type === "CLOCK_PING")!;
    expect(ping.type).toBe("CLOCK_PING"); if (ping.type !== "CLOCK_PING") return;
    vi.advanceTimersByTime(20);
    receiveP2P({ type: "CLOCK_PONG", t0: ping.t0, t1: ping.t0 + 10, t2: ping.t0 + 10, pingId: ping.pingId });
    expect(clockSync.isReady()).toBe(true);
    const request = mesh.sendDirectP2P.mock.calls.map((call) => (call as unknown as [string, PacketEnvelope])[1].packet).findLast((packet) => packet.type === "STATE_REQUEST")!;
    if (request.type !== "STATE_REQUEST") throw new Error("missing snapshot request");
    receiveP2P({ type: "STATE_SNAPSHOT", requestId: request.requestId, hostPeerId: "peer-a", currentTime: 60, paused: false, sentAtWallClock: clockSync.now(), revision: null });
    await Promise.resolve(); expect(video.play).toHaveBeenCalledTimes(1); expect(video.currentTime).toBe(60);
    video.dispatchEvent(new Event("canplay"));
    const requests = mesh.sendDirectP2P.mock.calls.filter((call) => (call as unknown as [string, PacketEnvelope])[1].packet.type === "STATE_REQUEST");
    expect(requests).toHaveLength(1);
  });
  it('clears stale duration/source/fingerprints across local and room Drive transitions', async () => {
    const socket = await enter(); const video = videoElement(); bindVideoElement(video);
    await loadLocalFile(new File(['one'], 'one.mp4'));
    expect(localFileMeta()?.duration).toBe(0); expect(fileFingerprintStatus()).toBe('not-checked');
    video.dispatchEvent(new Event('loadedmetadata')); expect(localFileMeta()?.duration).toBe(100);
    for (const peer_id of ['peer-a', 'peer-b']) socket.receive({ type: 'PEER_FILE_META_UPDATED', peer_id, file_hash: 'sampled-hash', file_name: 'one.mp4', file_size: 3, duration: 100 });
    expect(fileFingerprintStatus()).toBe('matched');
    socket.receive({ type: 'PEER_FILE_META_UPDATED', peer_id: 'peer-a', file_hash: 'different', file_name: 'other.mp4', file_size: 3, duration: 100 });
    expect(fileFingerprintStatus()).toBe('mismatched');
    setGoogleDriveSource('drive-file'); expect(currentFile()).toBeNull(); expect(duration()).toBe(0); expect(localFileMeta()).toBeNull(); expect(fileFingerprintStatus()).toBe('not-checked');
    socket.receive({ type: 'MEDIA_SOURCE_UPDATED', source_mode: 'local', gdrive_file_id: null, updated_by: 'peer-a' });
    expect(video.hasAttribute('src')).toBe(false);
    await loadLocalFile(new File(['two'], 'two.mp4')); expect(localFileMeta()?.duration).toBe(0); expect(fileFingerprintStatus()).toBe('not-checked');
  });
  it('applies a late-join Drive snapshot before the video mounts and releases it on leave', async () => {
    await joinRoom('drive-room', 'Late');
    const socket = MockSocket.instances.at(-1)!; socket.readyState = MockSocket.OPEN;
    socket.receive({ type: 'ROOM_WELCOME', peer_id: 'peer-local', session_id: 'session-local', room_session_id: 'room-session', host_peer_id: 'peer-local', peers: [], media: { source_mode: 'gdrive', gdrive_file_id: 'shared-drive' } });
    const video = videoElement(); bindVideoElement(video);
    expect(video.src).toContain('/api/gdrive/stream/shared-drive');
    video.dispatchEvent(new Event('loadedmetadata'));
    expect(socket.sent.map(item => JSON.parse(item)).some(message => message.type === 'UPDATE_FILE_META')).toBe(false);
    leaveRoom(); expect(video.hasAttribute('src')).toBe(false);
  });
});
