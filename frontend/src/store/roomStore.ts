import { createSignal, createMemo, createRoot } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type { ClientMessage, PeerInfo, MediaSnapshot, ServerMessage, P2PPacket, RoomPolicy, RoomEntryOptions, RoomDeparture, AdminAction,ChatReference,ChatReaction } from "../types/protocol.ts";
import {validChatReaction} from '../core/chatProtocol.ts';
import { getBackendHttpUrl, getWsRoomUrl, getGdriveStreamUrl } from "../core/envConfig.ts";
import { verifyBroker } from "../core/brokerReadiness.ts";
import { computePartialFileHash } from "../core/fileHash.ts";
import { ClockSync } from "../core/clockSync.ts";
import { LockstepEngine, type LockstepState } from "../core/lockstep.ts";
import { WebRtcMesh } from "../core/webrtcMesh.ts";
import { parseRtcConfiguration } from "../core/rtcConfig.ts";
import { PacketRouter } from "../core/packetRouter.ts";
import { SignalingConnection } from "../core/signalingConnection.ts";
import { AudioMixer } from "../core/audioMixer.ts";
import { WebViewPlaybackAdapter, type PlaybackAdapter } from "../core/playbackAdapter.ts";
import { NativePlaybackAdapter } from "../core/nativePlaybackAdapter.ts";
import { pickNativeMedia, closeNativeMedia } from "../core/nativeFiles.ts";
import { isNative, usesNativePlayback } from "../core/nativeRuntime.ts";
import type { MkvRangeSource } from '../core/mkvExtract.ts';
import { parseMkvSubtitleTracks, loadExternalSubtitleFile, SubtitleRenderer,
  type SubtitleTrack, type AudioTrackInfo } from "../core/mkvDemuxer.ts";

export type ConnectionStatus = "DISCONNECTED" | "CONNECTING" | "PENDING" | "RECONNECTING" | "CONNECTED" | "ERROR";
export interface ChatMessage { id: string; senderId: string; senderName: string; text: string; timestamp: number; createdAtWallClock: number; replyTo?:ChatReference; reactions?:Array<{senderId:string;sessionId:string;senderName?:string;emoji:string|null;sequence:number}> }
let reactionSequence=0;
export const findChatMessage=(ref:ChatReference)=>chatMessages.find(m=>m.id===ref.id&&m.senderId===ref.senderId);
function applyChatReaction(reaction:ChatReaction,senderId:string,sessionId:string):void {
  const message=findChatMessage(reaction.target);if(!message)return;
  const previous=message.reactions?.find(r=>r.senderId===senderId);
  if(previous?.sessionId===sessionId&&previous.sequence>=reaction.sequence)return;
  const senderName=senderId===localPeerId()?localNickname():peers.find(p=>p.peer_id===senderId&&p.session_id===sessionId)?.nickname;
  const next={senderId,sessionId,senderName,emoji:reaction.emoji,sequence:reaction.sequence};
  setChatMessages(m=>m.id===message.id&&m.senderId===message.senderId,'reactions',r=>[...(r??[]).filter(r=>r.senderId!==senderId).slice(-31),next]);
}
export interface FileMetadata { hash: string; name: string; size: number; duration: number }

export const [connectionStatus, setConnectionStatus] = createSignal<ConnectionStatus>("DISCONNECTED");
const [initialConnectionDeadline, setInitialConnectionDeadline] = createSignal<number | null>(null);
export { initialConnectionDeadline };
export const [connectionError, setConnectionError] = createSignal<string | null>(null);
export const [playbackError, setPlaybackError] = createSignal<string | null>(null);
export const [currentRoomId, setCurrentRoomId] = createSignal("");
export const [localPeerId, setLocalPeerId] = createSignal<string>(crypto.randomUUID());
export const [localNickname, setLocalNickname] = createSignal("User");
export const [peers, setPeers] = createStore<PeerInfo[]>([]);
export const [roomPolicy,setRoomPolicy]=createSignal<RoomPolicy|null>(null);
export const [pendingRequests,setPendingRequests]=createSignal<Array<{request_id:string;nickname:string}>>([]);
export const [roomNotice,setRoomNotice]=createSignal<string|null>(null);
export const [invitation,setInvitation]=createSignal<string|null>(null);
const remoteStreams=new Map<string,MediaStream>();
let roomEntry:RoomEntryOptions={intent:'join'};
let departure: { endpoint: string; body: RoomDeparture } | null = null;

function updateDeparture(value: typeof departure): void {
  departure = value;
  const bridge = (window as Window & { syncvoiceRoomDeparture?: { postMessage(message: string): void } }).syncvoiceRoomDeparture;
  bridge?.postMessage(JSON.stringify(value));
}

export function notifyRoomDeparture(): void {
  if (!departure) return;
  void fetch(departure.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(departure.body),
    keepalive: true,
    credentials: 'omit',
    redirect: 'error',
  }).catch(() => {}); // Ordinary socket cleanup also handles an unreachable broker.
}
export const isRoomAdmin=()=>roomPolicy()?.admin_peer_id===localPeerId();
export function memberPermission(peerId:string,kind:'talk'|'chat'):boolean {
  const policy=roomPolicy();
  const session=peerId===localPeerId()?activeSession:peers.find(p=>p.peer_id===peerId)?.session_id;
  return !!policy?.members.some(p=>p.peer_id===peerId&&p.session_id===session&&p[kind]);
}
export const canTalk=()=>connectionStatus()==='CONNECTED'&&memberPermission(localPeerId(),'talk');
export const canChat=()=>connectionStatus()==='CONNECTED'&&memberPermission(localPeerId(),'chat');
export function administerRoom(command:AdminAction):void {
  if(!isRoomAdmin())return;
  setRoomNotice(null);sendWsMessage({type:'ROOM_ADMIN',command});
}
export function invitationLink():string|null {
  const invite=invitation();return invite?`syncvoice://join/${encodeURIComponent(currentRoomId())}#invite=${encodeURIComponent(invite)}`:null;
}
function applyPolicy(policy:RoomPolicy):boolean {
  if(!policy||typeof policy!=='object')return false;
  if(!Number.isSafeInteger(policy.revision)||policy.revision<0||!Array.isArray(policy.members)||policy.members.length>32||
    typeof policy.private!=='boolean'||typeof policy.approval_required!=='boolean'||
    !(policy.admin_peer_id===null||typeof policy.admin_peer_id==='string')||
    policy.members.some(p=>typeof p.peer_id!=='string'||typeof p.session_id!=='string'||typeof p.talk!=='boolean'||typeof p.chat!=='boolean'))return false;
  if(roomPolicy()&&policy.revision<roomPolicy()!.revision)return false;
  const previous=roomPolicy();
  setRoomPolicy(policy);
  const before=previous?.members.find(p=>p.peer_id===localPeerId()&&p.session_id===activeSession);
  const after=policy.members.find(p=>p.peer_id===localPeerId()&&p.session_id===activeSession);
  if(before&&after){
    const changes=(['talk','chat'] as const).filter(kind=>before[kind]!==after[kind]);
    if(changes.length)setRoomNotice(changes.map(kind=>`The room admin ${after[kind]?'enabled':'disabled'} your ${kind==='talk'?'Talk':'chat'} permission.`).join(' '));
  }
  if(previous&&previous.admin_peer_id!==policy.admin_peer_id){
    if(policy.admin_peer_id===null){
      setRoomNotice('The admin disconnected. If they don’t return, the room will transfer admin access automatically.');
    }else if(isRoomAdmin()){
      setRoomNotice('You are now the room admin.');
    }else{
      const name=peers.find(p=>p.peer_id===policy.admin_peer_id)?.nickname??'A participant';
      setRoomNotice(`${name} is now the room admin.`);
    }
  }
  if(!isRoomAdmin()){setInvitation(null);setPendingRequests([]);}
  if(!memberPermission(localPeerId(),'talk'))muteMic();
  for(const [id,stream] of remoteStreams) {
    if(memberPermission(id,'talk'))audioMixer.attachPeerStream(id,stream);
    else {audioMixer.removePeerStream(id);setPeerSpeakingMap(id,false);setPeerRmsMap(id,0);}
  }
  return true;
}
export const [mediaSource, setMediaSource] = createStore<MediaSnapshot>({ source_mode: "local", gdrive_file_id: null });
export const [driveEnabled, setDriveEnabled] = createSignal(true);
export const [currentFile, setCurrentFile] = createSignal<Pick<File, "name" | "size"> | null>(null);
export const [localFileMeta, setLocalFileMeta] = createSignal<FileMetadata | null>(null);
export const [availableSubtitles, setAvailableSubtitles] = createStore<SubtitleTrack[]>([]);
export const [selectedSubtitle, setSelectedSubtitle] = createSignal<SubtitleTrack | null>(null);
export const [subtitleDelay, setSubtitleDelay] = createSignal(0);
export const [subtitleStatus, setSubtitleStatus] = createSignal<string | null>(null);
export const [availableAudioTracks, setAvailableAudioTracks] = createStore<AudioTrackInfo[]>([]);
export const [selectedAudioTrackId, setSelectedAudioTrackId] = createSignal<string | null>(null);
export const [playbackState, setPlaybackState] = createSignal<LockstepState>("IDLE");
export const [currentTime, setCurrentTime] = createSignal(0);
export const [duration, setDuration] = createSignal(0);
export const [playbackRate, setPlaybackRate] = createSignal(1);
export const [isBuffering, setIsBuffering] = createSignal(false);
export const [isMicMuted, setIsMicMuted] = createSignal(true);
export const [autoDuckEnabled, setAutoDuckEnabled] = createSignal(true);
export const [duckedRatio, setDuckedRatio] = createSignal(0.25);
export const [peerSpeakingMap, setPeerSpeakingMap] = createStore<Record<string, boolean>>({});
export const [peerRmsMap, setPeerRmsMap] = createStore<Record<string, number>>({});
export const [chatMessages, setChatMessages] = createStore<ChatMessage[]>([]);
export const [chatUnreadCount,setChatUnreadCount]=createSignal(0);
export function markChatRead():void {setChatUnreadCount(0);}
export const [liveRttMs, setLiveRttMs] = createSignal<number|null>(null);
export const [liveDriftMs, setLiveDriftMs] = createSignal<number|null>(null);
const [rttSampleAt, setRttSampleAt] = createSignal<number|null>(null);
const [driftSampleAt, setDriftSampleAt] = createSignal<number|null>(null);
const [clockHostId, setClockHostId] = createSignal<string|null>(null);
export const [localPlayerReady, setLocalPlayerReady] = createSignal(false);
export const [peerReadiness, setPeerReadiness] = createStore<Record<string, {ready:boolean; fileHash:string|null; sequence:number; receivedAt:number; micMuted?:boolean}>>({});
const [micStatusNow,setMicStatusNow]=createSignal(0);
/** Remote capture state is self-reported; silence/RMS never establishes mute. */
export function remoteMicMuted(peerId:string):boolean|undefined {
  if(roomPolicy()&&!memberPermission(peerId,'talk'))return true;
  const state=peerReadiness[peerId];
  return state&&Math.max(micStatusNow(),performance.now())-state.receivedAt<=6500?state.micMuted:undefined;
}
let readinessSequence = 0;
export const transportDetails = () => mesh?.transportDetails() ?? Promise.resolve([]);
function publishReadiness(): void {
  const ready = !nativeSuspended && !!playback?.ready;
  setLocalPlayerReady(ready);
  router?.send({type:'MEDIA_READY',ready,fileHash:localFileMeta()?.hash ?? null,sequence:++readinessSequence,micMuted:isMicMuted()});
}

export const fileFingerprintStatus = createRoot(() => createMemo<'matched' | 'mismatched' | 'not-checked'>(() => {
  const local = localFileMeta();
  if (mediaSource.source_mode !== 'local' || !local?.hash || !peers.length) return 'not-checked';
  if (peers.some(peer => peer.file_hash && (peer.file_hash !== local.hash || peer.file_size !== local.size))) return 'mismatched';
  return peers.every(peer => peer.file_hash && peer.file_size === local.size) ? 'matched' : 'not-checked';
}));
export const fileHashMatch = () => fileFingerprintStatus() === 'matched';

export const clockSync = new ClockSync();
export const audioMixer = new AudioMixer();
export const subtitleRenderer = new SubtitleRenderer();
let engine: LockstepEngine | null = null;
export const isLocalClockHost = () => clockHostId() !== null && clockHostId() === localPeerId();
const recentMetric = (sampleAt:number|null) => {
  micStatusNow();
  return connectionStatus()==='CONNECTED' && !nativeSuspended && sampleAt!==null && performance.now()-sampleAt<=6500;
};
export const measuredRttMs = () => !isLocalClockHost() && recentMetric(rttSampleAt()) ? liveRttMs() : null;
export const measuredDriftMs = () => {
  const host=clockHostId(), local=localFileMeta(), ready=host ? peerReadiness[host] : undefined;
  return !isLocalClockHost() && recentMetric(driftSampleAt()) && localPlayerReady() && !!local?.hash &&
    ready?.ready && ready.fileHash===local.hash && performance.now()-ready.receivedAt<=6500 ? liveDriftMs() : null;
};
let mesh: WebRtcMesh | null = null;
let router: PacketRouter | null = null;
let signaling: SignalingConnection | null = null;
let video: HTMLVideoElement | null = null;
let playback: PlaybackAdapter | null = null;
let unbindVideo: (() => void) | null = null;
let objectUrl: string | null = null;
let nativeMediaToken: string | null = null;
let lifecycle = 0;
let mediaGeneration = 0;
let subtitleScan: AbortController | null = null;
let activeSession = "";
let audioDevice: string | undefined;
let talkGeneration = 0;
let nativeSuspended = false;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;
let snapshotRequest: string | null = null;
let snapshotHost: string | null = null;
let pendingSnapshot: Extract<P2PPacket, { type: "STATE_SNAPSHOT" }> | null = null;
let snapshotRequestedAt = 0;
let needsSnapshot = false;
let pendingClockPackets: Array<{ packet: P2PPacket; peerId: string }> = [];

audioMixer.onPeerSpeakingChange = (peerId, speaking, rms) => {
  setPeerSpeakingMap(peerId, speaking); setPeerRmsMap(peerId, rms);
};

function resetMediaSourceUrl(): void {
  if (nativeMediaToken) void closeNativeMedia(nativeMediaToken).catch(console.warn);
  else if (objectUrl) URL.revokeObjectURL(objectUrl);
  nativeMediaToken = null;
  objectUrl = null;
}
function setVideoSource(): void {
  const source = mediaSource.source_mode === "gdrive" && mediaSource.gdrive_file_id ? getGdriveStreamUrl(mediaSource.gdrive_file_id) : objectUrl;
  playback?.load(source);
}
function resetMedia(replacingSource = false): void {
  setLocalPlayerReady(false);
  mediaGeneration++; subtitleScan?.abort(); subtitleScan = null;
  engine?.suspend(); pendingSnapshot = null; snapshotRequest = null;
  needsSnapshot = !!engine && !engine.isHost();
  subtitleRenderer.destroy(); subtitleRenderer.setDelay(0); playback?.setSubtitleDelay?.(0);
  // libmpv replaces its input directly. Rebuilding its GPU/window between two
  // known sources adds latency and races viewport restoration with new layout.
  if (!(replacingSource && playback instanceof NativePlaybackAdapter)) playback?.load(null);
  resetMediaSourceUrl();
  setCurrentFile(null); setLocalFileMeta(null); setSelectedSubtitle(null); setSubtitleDelay(0); setSubtitleStatus(null);
  setAvailableSubtitles(reconcile([])); setAvailableAudioTracks(reconcile([])); setSelectedAudioTrackId(null);
  setPlaybackError(null); setDuration(0); setCurrentTime(0); setPlaybackRate(1); setIsBuffering(false);
}
function applyRoomSource(source: MediaSnapshot): void {
  if (!['local', 'gdrive'].includes(source.source_mode) || (source.source_mode === 'gdrive' && !/^[\w-]{1,256}$/.test(source.gdrive_file_id || ''))) return;
  const id = source.source_mode === 'gdrive' ? source.gdrive_file_id ?? null : null;
  if (mediaSource.source_mode !== source.source_mode || mediaSource.gdrive_file_id !== id) {
    resetMedia(source.source_mode === 'gdrive');
    setPeers(() => true, { file_hash: undefined, file_name: undefined, file_size: undefined, duration: undefined });
  }
  setMediaSource({ source_mode: source.source_mode, gdrive_file_id: id }); setVideoSource();
}

/** Returns cleanup tied to this exact element, so an old unmount cannot detach a new player. */
export function bindVideoElement(element: HTMLVideoElement): () => void {
  unbindVideo?.(); video = element;
  if (!usesNativePlayback()) audioMixer.attachVideoElement(element);
  const adapter = usesNativePlayback() ? new NativePlaybackAdapter() : new WebViewPlaybackAdapter(element, {
    setVolume: (volume) => audioMixer.setMasterVideoVolume(volume),
    setSubtitle: async (track) => { if (track) await subtitleRenderer.attachTrack(element, track); else subtitleRenderer.destroy(); },
    setSubtitleDelay: seconds => subtitleRenderer.setDelay(seconds),
  }, isNative());
  playback = adapter;
  if (adapter instanceof NativePlaybackAdapter) audioMixer.setNativeVideoOutput(volume => adapter.setVolume(volume));
  const onTime = () => setCurrentTime(adapter.position);
  const onDuration = () => {
    setDuration(adapter.duration);
    const meta = localFileMeta();
    if (meta && mediaSource.source_mode === "local" && meta.duration !== duration()) { setLocalFileMeta({ ...meta, duration: duration() }); publishFileMeta(); }
    setAvailableAudioTracks(reconcile(adapter.audioTracks()));
    setSelectedAudioTrackId(adapter.audioTracks().find(track => track.enabled)?.id ?? null);
    if (adapter instanceof NativePlaybackAdapter) {
      setAvailableSubtitles(previous => [...adapter.subtitleTracks(), ...previous.filter(track => track.isExternal)]);
      setSelectedSubtitle(adapter.selectedSubtitle());
    }
    if (adapter.error) { const error = describeMediaError(adapter.error); setPlaybackError(error); engine?.failPlayback(new Error(error)); }
  };
  const onTracks = () => {
    setAvailableAudioTracks(reconcile(adapter.audioTracks()));
    setSelectedAudioTrackId(adapter.audioTracks().find(track => track.enabled)?.id ?? null);
  };
  const onWaiting = () => { setIsBuffering(true); publishReadiness(); };
  const onReady = () => {
    if (adapter.error) { const error = describeMediaError(adapter.error); setPlaybackError(error); setIsBuffering(false); engine?.failPlayback(new Error(error)); return; }
    setIsBuffering(false); setPlaybackError(null);
    publishReadiness();
    engine?.notifyBufferReady();
    requestSnapshot();
  };
  const onError = () => {
    const error = describeMediaError(adapter.error ?? "This video could not be played. Check the file, codec, or stream connection.");
    setPlaybackError(error); setIsBuffering(false); engine?.failPlayback(new Error(error));
    publishReadiness();
  };
  const onEnded = () => engine?.initiatePause();
  const events = { timeupdate: onTime, loadedmetadata: onDuration, durationchange: onDuration,
    waiting: onWaiting, canplay: onReady, error: onError, ended: onEnded, trackchange: onTracks };
  for (const [name, handler] of Object.entries(events)) adapter.on(name, handler);
  setVideoSource();
  const cleanup = () => {
    adapter.destroy();
    if (video === element) { audioMixer.setNativeVideoOutput(null); audioMixer.detachVideoElement(); video = null; playback = null; unbindVideo = null; }
  };
  unbindVideo = cleanup;
  return cleanup;
}
function describeMediaError(message: string): string {
  return mediaSource.source_mode === 'gdrive' ? `Drive stream unavailable. Check sharing permissions, quota and broker connectivity. ${message}` : message;
}

export async function joinRoom(roomId: string, nickname: string, deviceId?: string, entry:RoomEntryOptions={intent:'join'}): Promise<void> {
  leaveRoom();
  roomEntry={...entry};
  if (!roomId.trim() || !nickname.trim() || [...roomId].length > 64 || [...nickname].length > 64 || /[\u0000-\u001f\u007f]/.test(roomId + nickname)) {
    const message = "Use a room code and nickname of 1–64 characters without control characters.";
    setConnectionStatus("ERROR"); setConnectionError(message); throw new Error(message);
  }
  const token = lifecycle;
  setCurrentRoomId(roomId); setLocalNickname(nickname); audioDevice = deviceId;
  setConnectionStatus("CONNECTING"); setConnectionError(null);
  try { await audioMixer.resumeContext(); }
  catch (error) {
    if (token === lifecycle) { setConnectionStatus("ERROR"); setConnectionError("Audio could not start. Try joining again."); }
    throw error;
  }
  if (token !== lifecycle) return;
  const connection = new SignalingConnection(() => {
    setLocalPeerId(crypto.randomUUID());
    const url=new URL(getWsRoomUrl(roomId, { peerId: localPeerId(), nickname }));url.searchParams.set('intent','enter');return url.toString();
  }, {
    onOpen:()=>({type:'ROOM_ENTER',...roomEntry}),
    beforeConnect: verifyBroker,
    onInitialDeadlineChange: (deadline) => { if (token === lifecycle) setInitialConnectionDeadline(deadline); },
    onRetryError: (message) => { if (token === lifecycle) setConnectionError(message); },
    onMessage: (message) => token === lifecycle && handleServerMessage(message),
    onDisconnect: () => {
      if (token !== lifecycle) return;
      const wasJoining = connectionStatus() === "CONNECTING";
      stopTimers(); muteMic(); engine?.suspend(); mesh?.destroy(); mesh = null; router = null;
      setPeerReadiness(reconcile({})); setLocalPlayerReady(false);
      remoteStreams.clear();setRoomPolicy(null);setInvitation(null);setPendingRequests([]);
      activeSession = ""; pendingClockPackets = []; pendingSnapshot = null; snapshotRequest = null;
      setConnectionStatus(wasJoining ? "CONNECTING" : "RECONNECTING");
      setConnectionError("Connection lost. Retrying automatically…");
    },
    onError: (message) => { if (token === lifecycle) { leaveRoom();setConnectionError(message);setConnectionStatus("ERROR"); } },
  });
  signaling = connection; connection.connect();
}

function initializeSession(welcome: Extract<ServerMessage, { type: "ROOM_WELCOME" }>): void {
  reactionSequence=0;
  readinessSequence = 0; setPeerReadiness(reconcile({}));
  const rtcConfig = parseRtcConfiguration(welcome.rtc_config);
  setDriveEnabled(welcome.drive_enabled !== false);
  stopTimers(); engine?.destroy(); mesh?.destroy(); router = null; muteMic();
  setPeerSpeakingMap(reconcile({})); setPeerRmsMap(reconcile({}));
  setLocalPeerId(welcome.peer_id); setPeers(reconcile(welcome.peers)); activeSession = welcome.session_id;
  roomEntry={intent:'join',resume_token:welcome.resume_token,room_session_id:welcome.room_session_id};
  updateDeparture({
    endpoint: `${getBackendHttpUrl()}/api/rooms/${encodeURIComponent(currentRoomId())}/leave`,
    body: { room_session_id: welcome.room_session_id, session_id: welcome.session_id, resume_token: welcome.resume_token! },
  });
  setRoomNotice(null);setRoomPolicy(null);remoteStreams.clear();applyPolicy(welcome.policy!);setInvitation(welcome.invite??null);
  applyRoomSource(welcome.media);
  const token = lifecycle, session = activeSession;
  const isCurrent = () => token === lifecycle && session === activeSession;
  mesh = new WebRtcMesh(welcome.peer_id, {
    sendSignalingMessage: (message) => { if (isCurrent()) sendWsMessage(message); },
    onRemoteStream: (peerId, stream) => { if(isCurrent()){remoteStreams.set(peerId,stream);if(memberPermission(peerId,'talk'))audioMixer.attachPeerStream(peerId,stream);} },
    onRemoteStreamRemoved: (peerId) => {
      if (!isCurrent()) return;
      remoteStreams.delete(peerId);
      audioMixer.removePeerStream(peerId); setPeerSpeakingMap(peerId, false); setPeerRmsMap(peerId, 0);
    },
    onDataChannelPacket: (packet, peerId) => { if (isCurrent()) router?.receive(packet, peerId); },
    onDataChannelOpen: () => { if (isCurrent()) { pingAuthority(); requestSnapshot(); publishReadiness(); } },
  }, rtcConfig);
  router = new PacketRouter({
    policyRevision:()=>roomPolicy()?.revision,
    acceptChat:(id,revision)=>revision===roomPolicy()?.revision&&memberPermission(id,'chat'),
    roomSessionId: welcome.room_session_id, localSessionId: welcome.session_id, peers: () => peers,
    // Android may suspend RTC immediately after visibility changes. Use the
    // existing targeted broker path while hidden, including the final Pause.
    sendDirect: (peerId, envelope) => !nativeSuspended && (mesh?.sendDirectP2P(peerId, envelope) ?? false),
    sendFallback: (targets, envelope) => sendWsMessage({ type: "FALLBACK_SYNC_PACKET", target_peer_ids: targets, payload: envelope }),
    onPacket: handleIncomingPacket,
  });
  engine = new LockstepEngine(welcome.peer_id, clockSync, {
    broadcastPacket: (packet) => router?.send(packet),
    pauseVideo: () => playback?.pause(),
    playVideo: () => {
      muteMic(); setPlaybackError(null);
      if (nativeSuspended) throw new Error("Playback was suspended. Return to SyncVoice before playing.");
      if (!playback) throw new Error("Load a video before playing.");
      return playback.play();
    },
    // Setting currentTime before metadata also records the media element's default start position.
    seekVideo: (time) => playback?.seek(time),
    setPlaybackRate: (rate) => { setPlaybackRate(rate); playback?.setRate(rate); },
    getCurrentTime: () => playback?.position ?? 0,
    getDuration: () => playback?.duration ?? 0,
    isVideoBufferReady: () => !nativeSuspended && (playback?.ready ?? false),
    onStateChange: (state) => {
      setPlaybackState(state);
      if (state === "PLAYING" || state === "SCHEDULED_START" || state === "WAITING_FOR_PEERS_ACK") muteMic();
    },
    onPlaybackError: (error) => setPlaybackError(error instanceof Error ? error.message : "Playback failed. Try playing again."),
    onResyncRequired: () => { needsSnapshot = true; requestSnapshot(); },
  });
  engine.setActivePeers([welcome.peer_id, ...welcome.peers.map((peer) => peer.peer_id)]);
  engine.setAuthority(welcome.host_peer_id);
  setClockHostId(engine.getHostId());
  setLiveRttMs(null); setLiveDriftMs(null); setRttSampleAt(null); setDriftSampleAt(null);
  clockSync.setAuthority(engine.getHostId(), welcome.peer_id);
  snapshotRequest = null; pendingSnapshot = null; pendingClockPackets = []; needsSnapshot = !engine.isHost();
  setConnectionStatus("CONNECTED"); setConnectionError(null);
  for (const peer of welcome.peers) connectPeer(peer.peer_id);
  // Capture starts only after Talk. Muting/playing releases the physical microphone.
  publishFileMeta(); startTimers(); pingAuthority(); requestSnapshot();
}

export function leaveRoom(): void {
  if (departure) updateDeparture(null);
  markChatRead();
  reactionSequence=0;
  roomEntry={intent:'join'};remoteStreams.clear();setRoomPolicy(null);setPendingRequests([]);setInvitation(null);setRoomNotice(null);
  readinessSequence = 0; setLocalPlayerReady(false); setPeerReadiness(reconcile({}));
  setDriveEnabled(true);
  lifecycle++; mediaGeneration++; activeSession = "";
  subtitleScan?.abort(); subtitleScan = null;
  stopTimers(); signaling?.destroy(); signaling = null;
  setInitialConnectionDeadline(null);
  mesh?.destroy(); mesh = null; router = null;
  engine?.destroy(); engine = null;
  subtitleRenderer.destroy(); unbindVideo?.(); audioMixer.resetSession(); resetMediaSourceUrl();
  pendingSnapshot = null; snapshotRequest = null; snapshotHost = null; pendingClockPackets = []; needsSnapshot = false;
  clockSync.reset(); setIsMicMuted(true); setConnectionStatus("DISCONNECTED");
  setPeers(reconcile([])); setChatMessages(reconcile([])); setPeerSpeakingMap(reconcile({})); setPeerRmsMap(reconcile({}));
  setCurrentFile(null); setLocalFileMeta(null); setAvailableSubtitles(reconcile([])); setSelectedSubtitle(null);
  setSubtitleDelay(0); setSubtitleStatus(null);
  setAvailableAudioTracks(reconcile([])); setSelectedAudioTrackId(null);
  setMediaSource({ source_mode: "local", gdrive_file_id: null });
  setPlaybackState("IDLE"); setCurrentTime(0); setDuration(0); setPlaybackRate(1);
  setIsBuffering(false); setPlaybackError(null); setConnectionError(null);
  setClockHostId(null); setLiveRttMs(null); setLiveDriftMs(null); setRttSampleAt(null); setDriftSampleAt(null);
}

export function reconnectRoomNow():void{
  if(connectionStatus()==='RECONNECTING')signaling?.reconnectNow();
}

function sendWsMessage(message: ClientMessage): void { signaling?.send(message); }
function connectPeer(peerId: string): void {
  try { mesh?.connectToPeer(peerId); }
  catch { setConnectionError("Direct connections are unavailable; using signaling fallback for playback and chat."); }
}
function isPeer(peerId: string): boolean { return peers.some((peer) => peer.peer_id === peerId); }
function validPeer(value: unknown): value is PeerInfo {
  if (!value || typeof value !== "object") return false;
  const peer = value as PeerInfo;
  return typeof peer.peer_id === "string" && peer.peer_id.length > 0 && peer.peer_id.length <= 256 &&
    typeof peer.session_id === "string" && peer.session_id.length > 0 && typeof peer.nickname === "string";
}
function handleServerMessage(message: ServerMessage): boolean {
  // Terminal application rejection is owned by SignalingConnection.
  if(message.type==='ADMISSION_REJECTED')return false;
  if(message.type==='ADMISSION_PENDING'){setConnectionStatus('PENDING');setConnectionError(null);return true;}
  if (message.type === "ROOM_WELCOME") {
    if(!message.policy||!message.resume_token){leaveRoom();setConnectionStatus('ERROR');setConnectionError('This server needs the room-access update. Update the server before joining.');return false;}
    if (!message.session_id || !message.room_session_id || !message.peer_id || !Array.isArray(message.peers) ||
      message.peers.length > 32 || !message.peers.every(validPeer) || !message.media ||
      (message.host_peer_id !== message.peer_id && !message.peers.some((peer) => peer.peer_id === message.host_peer_id))) return false;
    try { parseRtcConfiguration(message.rtc_config); } catch { return false; }
    if (message.drive_enabled !== undefined && typeof message.drive_enabled !== 'boolean') return false;
    initializeSession(message); return true;
  }
  if (!activeSession) return false;
  switch (message.type) {
    case 'BROKER_PONG':return true;
    case 'ROOM_POLICY':return applyPolicy(message.policy);
    case 'ROOM_ADMIN_STATE':
      if(!applyPolicy(message.policy)||!isRoomAdmin())return false;
      if(typeof message.invite==='string'&&message.invite.length<=128)setInvitation(message.invite);
      if(Array.isArray(message.requests)&&message.requests.length<=16&&message.requests.every(r=>typeof r.request_id==='string'&&typeof r.nickname==='string'))setPendingRequests(message.requests);
      return true;
    case 'ROOM_ERROR':setRoomNotice(message.message);return true;
    case "PEER_JOINED":
      if (!validPeer(message.peer) || message.peer.peer_id === localPeerId()) return false;
      if (isPeer(message.peer.peer_id)) mesh?.disconnectPeer(message.peer.peer_id);
      setPeerReadiness(reconcile(Object.fromEntries(Object.entries(peerReadiness).filter(([id])=>id!==message.peer.peer_id))));
      setPeers((previous) => [...previous.filter((peer) => peer.peer_id !== message.peer.peer_id), message.peer]);
      engine?.addPeer(message.peer.peer_id); connectPeer(message.peer.peer_id); publishReadiness(); return true;
    case "PEER_LEFT": {
      if (!isPeer(message.peer_id)) return false;
      setPeers((previous) => previous.filter((peer) => peer.peer_id !== message.peer_id));
      setPeerReadiness(reconcile(Object.fromEntries(Object.entries(peerReadiness).filter(([id])=>id!==message.peer_id))));
      const oldHost = engine?.getHostId();
      if (message.peer_id === oldHost && (engine?.getState() === "WAITING_FOR_PEERS_ACK" || engine?.getState() === "SCHEDULED_START")) engine.suspend();
      engine?.removePeer(message.peer_id); engine?.setAuthority(message.host_peer_id);
      mesh?.disconnectPeer(message.peer_id);
      remoteStreams.delete(message.peer_id);audioMixer.removePeerStream(message.peer_id);
      const host = engine?.getHostId();
      if (host && oldHost !== host) {
        // Preserve a playing successor's timeline. Only cancel in-flight starts in the old clock domain.
        if (engine?.getState() === "SCHEDULED_START" || engine?.getState() === "WAITING_FOR_PEERS_ACK") engine.suspend();
        clockSync.setAuthority(host, localPeerId()); pendingClockPackets = []; pendingSnapshot = null; snapshotRequest = null; needsSnapshot = !engine?.isHost();
        setClockHostId(host);
        setLiveRttMs(null); setLiveDriftMs(null); setRttSampleAt(null); setDriftSampleAt(null);
        pingAuthority(); requestSnapshot();
      }
      return true;
    }
    case "WEBRTC_OFFER":
    case "WEBRTC_ANSWER": {
      if (!isPeer(message.from_peer_id) || typeof message.sdp !== "string") return false;
      const task = message.type === "WEBRTC_OFFER" ? mesh?.handleOffer(message.from_peer_id, message.sdp) : mesh?.handleAnswer(message.from_peer_id, message.sdp);
      void task?.catch((error: unknown) => console.warn("Signaling negotiation failed", error)); return true;
    }
    case "ICE_CANDIDATE":
      if (!isPeer(message.from_peer_id)) return false;
      void mesh?.handleIceCandidate(message.from_peer_id, message.candidate, message.sdp_mid, message.sdp_m_line_index)
        .catch((error: unknown) => console.warn("ICE candidate failed", error)); return true;
    case "PEER_FILE_META_UPDATED":
      setPeers((peer) => peer.peer_id === message.peer_id, { file_hash: message.file_hash, file_name: message.file_name, file_size: message.file_size, duration: message.duration }); return true;
    case "MEDIA_SOURCE_UPDATED":
      if (message.source_mode !== "local" && message.source_mode !== "gdrive") return false;
      if (message.source_mode === 'local') setPeers(peer => peer.peer_id === message.updated_by, { file_hash: undefined, file_name: undefined, file_size: undefined, duration: undefined });
      applyRoomSource(message); return true;
    case "FALLBACK_SYNC_PACKET": return router?.receive(message.payload, message.from_peer_id) ?? false;
  }
}

function pingAuthority(): void {
  if (engine && !engine.isHost()) router?.send(clockSync.createPing(), [engine.getHostId()]);
}
function requestSnapshot(): void {
  if (!needsSnapshot || !engine || engine.isHost() || !clockSync.isReady()) return;
  if (snapshotRequest && clockSync.localNow() - snapshotRequestedAt < 3000) return;
  snapshotRequest = crypto.randomUUID(); snapshotHost = engine.getHostId(); snapshotRequestedAt = clockSync.localNow();
  router?.send({ type: "STATE_REQUEST", requestId: snapshotRequest }, [snapshotHost]);
}
function handleIncomingPacket(packet: P2PPacket, fromPeerId: string): void {
  if (!engine) return;
  if (packet.type === "CLOCK_PING") { router?.send(clockSync.handlePing(packet), [fromPeerId]); return; }
  if (packet.type === "CLOCK_PONG") {
    if (clockSync.handlePeerPong(fromPeerId, packet)) {
      setLiveRttMs(Math.round(clockSync.getLatestRtt()));
      setRttSampleAt(performance.now());
      for (const item of pendingClockPackets.splice(0)) handleIncomingPacket(item.packet, item.peerId);
      if (pendingSnapshot) { engine.applySnapshot(pendingSnapshot); pendingSnapshot = null; }
      requestSnapshot();
    }
    return;
  }
  if ((packet.type === "SYNC_COMMIT" && packet.command === "PLAY") && !clockSync.isReady()) {
    if (pendingClockPackets.length < 32) pendingClockPackets.push({ packet, peerId: fromPeerId });
    pingAuthority(); return;
  }
  switch (packet.type) {
    case 'MEDIA_READY': {
      const previous = peerReadiness[fromPeerId];
      if (!previous || packet.sequence > previous.sequence) setPeerReadiness(fromPeerId, {...packet,micMuted:packet.micMuted,receivedAt:performance.now()});
      break;
    }
    case "SYNC_PREPARE": setPlaybackError(null); engine.handleSyncPrepare(packet); break;
    case "SYNC_BUFFER_ACK": engine.handleBufferAck(packet); break;
    case "SYNC_COMMIT": engine.handleSyncCommit(packet); break;
    case "HEARTBEAT":
      if (clockSync.isReady() && fromPeerId === engine.getHostId()) {
        const result = engine.handleHeartbeat(packet, playbackRate());
        if (result) {
          setLiveDriftMs(Math.round(result.driftSec * 1000));
          setDriftSampleAt(performance.now());
        }
      }
      break;
    case "STATE_REQUEST": {
      const snapshot = engine.createSnapshot(packet.requestId);
      if (snapshot) router?.send(snapshot, [fromPeerId]);
      break;
    }
    case "STATE_SNAPSHOT":
      if (packet.requestId !== snapshotRequest || fromPeerId !== snapshotHost || fromPeerId !== engine.getHostId()) break;
      snapshotRequest = null; needsSnapshot = false;
      if (clockSync.isReady()) engine.applySnapshot(packet); else pendingSnapshot = packet;
      break;
    case "CHAT_MSG":
      if(packet.reaction){applyChatReaction(packet.reaction,fromPeerId,peers.find(p=>p.peer_id===fromPeerId)!.session_id!);break;}
      if (!chatMessages.some((message) => message.id === packet.id && message.senderId === fromPeerId)) {
        setChatMessages((previous) => [...previous.slice(-499), { ...packet, senderName: peers.find((peer) => peer.peer_id === fromPeerId)?.nickname ?? packet.senderName, createdAtWallClock: Date.now() }]);
        setChatUnreadCount(count=>Math.min(500,count+1));
      }
      break;
  }
}

function publishFileMeta(): void {
  const meta = localFileMeta();
  if (meta) sendWsMessage({ type: "UPDATE_FILE_META", file_hash: meta.hash, file_name: meta.name, file_size: meta.size, duration: meta.duration });
}
function scanSubtitles(file: Blob | MkvRangeSource): void {
  const token = mediaGeneration, scan = new AbortController();
  subtitleScan = scan; setSubtitleStatus('Reading embedded subtitles…');
  void parseMkvSubtitleTracks(file, scan.signal).then(tracks => {
    if (token !== mediaGeneration) return;
    setAvailableSubtitles(previous => [...tracks, ...previous.filter(track => track.isExternal)]);
    setSubtitleStatus(tracks.some(track => track.warning) ? 'Some subtitle tracks need native playback; check the track description.' : null);
  }).catch(error => { if (token === mediaGeneration && !scan.signal.aborted) setSubtitleStatus(`Embedded subtitles: ${String(error)}`); });
}
export async function loadLocalFile(file: File): Promise<void> {
  resetMedia(true); const token = mediaGeneration;
  setCurrentFile(file);
  setMediaSource({ source_mode: "local", gdrive_file_id: null });
  objectUrl = URL.createObjectURL(file); setVideoSource();
  sendWsMessage({ type: "SET_MEDIA_SOURCE", source_mode: "local", gdrive_file_id: null });
  try {
    const hash = await computePartialFileHash(file);
    if (token !== mediaGeneration) return;
    setLocalFileMeta({ hash, name: file.name, size: file.size, duration: duration() }); publishFileMeta();
    if (/\.mkv$/i.test(file.name) && !(playback instanceof NativePlaybackAdapter)) {
      scanSubtitles(file);
    }
  } catch (error) {
    if (token === mediaGeneration) setPlaybackError(error instanceof Error ? error.message : "The file could not be loaded.");
  }
}
export async function openNativeVideo(): Promise<void> {
  const generation = mediaGeneration;
  try {
    const media = await pickNativeMedia();
    if (!media) return;
    if (generation !== mediaGeneration) { await closeNativeMedia(media.token); return; }
    resetMedia(true);
    nativeMediaToken = media.token; objectUrl = media.url;
    needsSnapshot = !!engine && !engine.isHost();
    setCurrentFile({ name: media.name, size: media.size });
    setLocalFileMeta({ name: media.name, size: media.size, hash: media.hash, duration: 0 });
    setAvailableSubtitles(reconcile([])); setSelectedSubtitle(null); setAvailableAudioTracks(reconcile([]));
    setPlaybackError(null); setDuration(0); setCurrentTime(0);
    setMediaSource({ source_mode: "local", gdrive_file_id: null }); setVideoSource();
    sendWsMessage({ type: "SET_MEDIA_SOURCE", source_mode: "local", gdrive_file_id: null }); publishFileMeta();
    if (/\.mkv$/i.test(media.name) && !(playback instanceof NativePlaybackAdapter)) scanSubtitles({ url: media.url, size: media.size });
  } catch (error) {
    if (generation === mediaGeneration) setPlaybackError(`Could not open video: ${String(error)}`);
  }
}
export function setGoogleDriveSource(fileId: string): void {
  if (!driveEnabled()) { setPlaybackError('Drive is deferred. Select the same local video on each device.'); return; }
  if (!/^[\w-]{1,256}$/.test(fileId)) { setPlaybackError('Enter a valid Google Drive file ID or share link.'); return; }
  if (mediaSource.source_mode === 'gdrive' && mediaSource.gdrive_file_id === fileId && !playback?.error) return;
  resetMedia(true);
  setMediaSource({ source_mode: "gdrive", gdrive_file_id: fileId }); setPlaybackError(null); setVideoSource();
  sendWsMessage({ type: "SET_MEDIA_SOURCE", source_mode: "gdrive", gdrive_file_id: fileId });
}
export function updateSubtitleDelay(seconds: number): void {
  if (!Number.isFinite(seconds) || Math.abs(seconds) > 600) return;
  setSubtitleDelay(seconds); playback?.setSubtitleDelay?.(seconds);
}
export async function addExternalSubtitle(file: File): Promise<void> {
  const token = mediaGeneration;
  try {
    const track = await loadExternalSubtitleFile(file);
    if (token !== mediaGeneration) return;
    setAvailableSubtitles((previous) => [...previous, track]); await applySubtitleTrack(track);
  } catch (error) {
    if (token === mediaGeneration) setPlaybackError(`Could not load subtitles: ${String(error)}`);
  }
}
export async function applySubtitleTrack(track: SubtitleTrack | null): Promise<void> {
  const token = mediaGeneration;
  setSelectedSubtitle(track);
  setSubtitleStatus(track ? 'Loading subtitles…' : null);
  try {
    if (playback) await playback.setSubtitle(track); else subtitleRenderer.destroy();
    if (token === mediaGeneration && selectedSubtitle()?.id === track?.id) setSubtitleStatus(track?.warning ?? null);
  } catch (error) {
    if (token === mediaGeneration && selectedSubtitle() === track) {
      setSelectedSubtitle(null);
      setSubtitleStatus(null);
      setPlaybackError(`Could not render subtitles: ${String(error)}`);
    }
  }
}
export function selectAudioTrack(id: string): void {
  if (playback?.selectAudioTrack(id)) setSelectedAudioTrackId(id);
  else setPlaybackError("This audio track is unavailable in the current player.");
}
export function updateNativeVideoSize(mode:'fit'|'fill'|'stretch'):void {
  if(playback instanceof NativePlaybackAdapter)playback.setVideoSize(mode);
}
export function suspendNativePlayback(): void {
  if (nativeSuspended) return;
  nativeSuspended = true;
  publishReadiness();
  if (engine && (engine.wantsPlayback() || (playback && !playback.paused))) engine.initiatePause();
  muteMic(); engine?.suspend();
  if (playback instanceof NativePlaybackAdapter) playback.suspend();
}
export function resumeNativePlayback(): void {
  nativeSuspended = false;
  if (playback instanceof NativePlaybackAdapter) playback.resume();
  if (engine && !engine.isHost()) { needsSnapshot = true; pingAuthority(); requestSnapshot(); }
}
export function muteMic(): void {
  talkGeneration++; const changed=!isMicMuted();
  setIsMicMuted(true); mesh?.setMicMuted(true); mesh?.releaseMicrophone();
  if(changed)publishReadiness();
}
export function play(): void {
  muteMic();
  if (playback?.error) { setPlaybackError(playback.error); return; }
  if (engine && !clockSync.isReady()) { setPlaybackError("Synchronizing the room clock. Try Play again in a moment."); pingAuthority(); return; }
  setPlaybackError(null); engine?.initiatePlay();
}
export function pause(): void { engine?.initiatePause(); }
export function seek(time: number, resume = engine?.wantsPlayback() ?? false): void {
  if (!Number.isFinite(time)) return;
  if (engine && !clockSync.isReady()) { pingAuthority(); return; }
  engine?.initiateSeek(time, resume);
}
export function wantsPlayback(): boolean { return engine?.wantsPlayback() ?? false; }
export function togglePlayPause(): void { if (engine?.wantsPlayback()) pause(); else play(); }
export function startTalking(): void {
  if(!canTalk()){setRoomNotice('Talk is disabled by the room admin.');return;}
  if (!isMicMuted()) return;
  pause();
  const activeMesh = mesh, token = ++talkGeneration;
  if (!activeMesh) { setIsMicMuted(false); return; }
  void audioMixer.resumeContext().catch((error: unknown) => {
    if (token === talkGeneration) { muteMic(); setPlaybackError(`Audio could not start: ${String(error)}`); }
  });
  void activeMesh.initMicrophone(audioDevice).then((stream) => {
    if (token !== talkGeneration || activeMesh !== mesh || !canTalk()) return;
    if (!stream) { setPlaybackError("Microphone unavailable or permission denied. Playback and chat remain available."); return; }
    setIsMicMuted(false); activeMesh.setMicMuted(false); publishReadiness();
  });
}
export function stopTalking(): void { muteMic(); }
export function toggleMicMute(): void { if (isMicMuted()) startTalking(); else stopTalking(); }
export function updateAutoDuck(enabled: boolean): void { setAutoDuckEnabled(enabled); audioMixer.setAutoDuckEnabled(enabled); }
export function updateDuckedRatio(ratio: number): void { setDuckedRatio(ratio); audioMixer.setDuckedRatio(ratio); }
export function sendChatMessage(text: string,replyTo?:ChatReference): boolean {
  if(!canChat()){setRoomNotice('Chat is disabled by the room admin.');return false;}
  const trimmed = text.trim().slice(0, 4000);
  if (!trimmed) return false;
  const message: ChatMessage = { id: crypto.randomUUID(), senderId: localPeerId(), senderName: localNickname(),
    text: trimmed, timestamp: playback?.position ?? currentTime(), createdAtWallClock: Date.now(),...(replyTo&&findChatMessage(replyTo)?{replyTo:{id:replyTo.id,senderId:replyTo.senderId}}:{}) };
  router?.send({ type: "CHAT_MSG", ...message });
  setChatMessages((previous) => [...previous.slice(-499), message]);
  return true;
}
export function reactToChat(target:ChatReference,emoji:string):boolean {
  if(!canChat())return false;
  const message=findChatMessage(target);if(!message)return false;
  const selected=message.reactions?.find(r=>r.senderId===localPeerId())?.emoji;
  const reaction:ChatReaction={target:{id:target.id,senderId:target.senderId},emoji:selected===emoji?null:emoji,sequence:++reactionSequence};
  if(!validChatReaction(reaction))return false;
  router?.send({type:'CHAT_MSG',id:crypto.randomUUID(),senderId:localPeerId(),senderName:localNickname(),text:'',timestamp:currentTime(),reaction});
  applyChatReaction(reaction,localPeerId(),activeSession);return true;
}
function startTimers(): void {
  stopTimers();
  clockTimer = setInterval(() => { setMicStatusNow(performance.now()); pingAuthority(); requestSnapshotIfNeeded(); }, 1000);
  heartbeatTimer = setInterval(() => { const packet = engine?.createHeartbeat(); if (packet) router?.send(packet); publishReadiness(); }, LockstepEngine.HEARTBEAT_INTERVAL_MS);
}
function requestSnapshotIfNeeded(): void {
  if (snapshotRequest && clockSync.localNow() - snapshotRequestedAt >= 3000) requestSnapshot();
}
function stopTimers(): void {
  if (heartbeatTimer !== null) clearInterval(heartbeatTimer);
  if (clockTimer !== null) clearInterval(clockTimer);
  heartbeatTimer = null; clockTimer = null;
}
