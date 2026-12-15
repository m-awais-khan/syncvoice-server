import type { ActionRevision, P2PPacket } from "../types/protocol.ts";
import type { ClockSync } from "./clockSync.ts";

export type LockstepState = "IDLE" | "PAUSED" | "WAITING_FOR_PEERS_ACK" | "SCHEDULED_START" | "PLAYING";
export interface DriftAdjustmentResult {
  playbackRate: number; driftSec: number; expectedVideoTime: number;
  action: "SYNC_OK" | "MICRO_DRIFT_SPEED_UP" | "MICRO_DRIFT_SLOW_DOWN" | "HARD_RESYNC_REQUIRED";
}

export function calculateDriftAdjustment(expectedVideoTime: number, currentVideoTime: number, currentRate = 1): DriftAdjustmentResult {
  const driftSec = expectedVideoTime - currentVideoTime;
  const absDrift = Math.abs(driftSec);
  if (absDrift > 0.35) return { playbackRate: 1, driftSec, expectedVideoTime, action: "HARD_RESYNC_REQUIRED" };
  // Release hysteresis when crossing zero as well as when entering the 15 ms band.
  const keepCorrecting = absDrift >= 0.04 || (absDrift >= 0.015 && currentRate !== 1 && Math.sign(currentRate - 1) === Math.sign(driftSec));
  const playbackRate = keepCorrecting ? (driftSec > 0 ? 1.03 : 0.97) : 1;
  return { playbackRate, driftSec, expectedVideoTime, action: playbackRate === 1 ? "SYNC_OK" : playbackRate > 1 ? "MICRO_DRIFT_SPEED_UP" : "MICRO_DRIFT_SLOW_DOWN" };
}

export function compareRevision(a: ActionRevision, b: ActionRevision): number {
  return a.counter - b.counter || Number(a.kind === "PAUSE") - Number(b.kind === "PAUSE") ||
    (a.peerId < b.peerId ? -1 : a.peerId > b.peerId ? 1 : 0);
}

export interface LockstepCallbacks {
  broadcastPacket: (packet: P2PPacket) => void;
  pauseVideo: () => void;
  playVideo: () => Promise<void> | void;
  seekVideo: (time: number) => void;
  setPlaybackRate: (rate: number) => void;
  getCurrentTime: () => number;
  getDuration?: () => number;
  isVideoBufferReady: () => boolean;
  onStateChange?: (state: LockstepState) => void;
  onPlaybackError?: (error: unknown) => void;
  onResyncRequired?: () => void;
}

export class LockstepEngine {
  static readonly ACK_TIMEOUT_MS = 2500;
  static readonly SCHEDULE_LEAD_MS = 100;
  static readonly HEARTBEAT_INTERVAL_MS = 2000;
  private state: LockstepState = "IDLE";
  private activePeers: Set<string>;
  private counter = 0;
  private revision: ActionRevision | null = null;
  private currentActionId: string | null = null;
  private pendingTargetTime = 0;
  private pendingCommand: "PLAY" | "PAUSE" | "SEEK" = "PLAY";
  private initiator = false;
  private committed = false;
  private ackedPeers = new Set<string>();
  private ackTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private scheduledPlayTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private authorityId: string | null = null;
  private deferredSnapshot: Extract<P2PPacket, { type: "STATE_SNAPSHOT" }> | null = null;

  constructor(private localPeerId: string, private clockSync: ClockSync, private callbacks: LockstepCallbacks) {
    this.activePeers = new Set([localPeerId]);
  }
  getState(): LockstepState { return this.state; }
  getRevision(): ActionRevision | null { return this.revision; }
  setState(state: LockstepState): void {
    if (state !== this.state) { this.state = state; this.callbacks.onStateChange?.(state); }
  }
  setActivePeers(peerIds: string[]): void { this.activePeers = new Set([...peerIds, this.localPeerId]); this.checkAckCompletion(); }
  addPeer(peerId: string): void { this.activePeers.add(peerId); }
  removePeer(peerId: string): void { this.activePeers.delete(peerId); this.checkAckCompletion(); }
  setAuthority(peerId: string): void { if (this.activePeers.has(peerId)) this.authorityId = peerId; }
  getHostId(): string { return this.authorityId && this.activePeers.has(this.authorityId) ? this.authorityId : [...this.activePeers].sort()[0] ?? this.localPeerId; }
  isHost(): boolean { return this.getHostId() === this.localPeerId; }
  wantsPlayback(): boolean { return this.state === "PLAYING" || this.state === "SCHEDULED_START" || (this.state === "WAITING_FOR_PEERS_ACK" && this.pendingCommand === "PLAY"); }

  private clamp(time: number): number {
    const duration = this.callbacks.getDuration?.();
    return Math.max(0, Math.min(time, duration && Number.isFinite(duration) ? duration : Infinity));
  }
  private nextRevision(kind: ActionRevision["kind"]): ActionRevision {
    return { counter: ++this.counter, peerId: this.localPeerId, kind };
  }
  private adopt(revision: ActionRevision): void {
    this.clearTimers(); this.deferredSnapshot = null;
    this.counter = Math.max(this.counter, revision.counter);
    this.revision = revision; this.committed = false; this.ackedPeers.clear();
  }

  initiatePause(): void {
    const revision = this.nextRevision("PAUSE");
    this.adopt(revision);
    const packet: Extract<P2PPacket, { type: "SYNC_COMMIT" }> = {
      type: "SYNC_COMMIT", actionId: crypto.randomUUID(), revision, command: "PAUSE",
      clockAuthorityId: this.getHostId(),
      targetTime: this.clamp(this.callbacks.getCurrentTime()), executeAtWallClock: 0,
    };
    this.currentActionId = packet.actionId;
    this.handleSyncCommit(packet);
    this.callbacks.broadcastPacket(packet);
  }
  initiatePlay(): void { this.startPrepareFlow("PLAY", this.callbacks.getCurrentTime()); }
  initiateSeek(time: number, resumePlay = false): void { if (Number.isFinite(time)) this.startPrepareFlow(resumePlay ? "PLAY" : "SEEK", time); }

  private startPrepareFlow(command: "PLAY" | "PAUSE" | "SEEK", targetTime: number): void {
    if (!Number.isFinite(targetTime)) return;
    const revision = this.nextRevision("PREPARE");
    this.adopt(revision);
    this.currentActionId = crypto.randomUUID(); this.pendingTargetTime = this.clamp(targetTime);
    this.pendingCommand = command; this.initiator = true;
    this.callbacks.pauseVideo(); this.callbacks.setPlaybackRate(1); this.callbacks.seekVideo(this.pendingTargetTime);
    this.setState("WAITING_FOR_PEERS_ACK");
    // Install timeout before broadcasting: an in-process transport may deliver all ACKs synchronously.
    this.ackTimeoutTimer = setTimeout(() => {
      if (this.state === "WAITING_FOR_PEERS_ACK" && this.initiator) this.commit();
    }, LockstepEngine.ACK_TIMEOUT_MS);
    const actionId = this.currentActionId;
    this.callbacks.broadcastPacket({ type: "SYNC_PREPARE", actionId, revision, command,
      clockAuthorityId: this.getHostId(),
      targetTime: this.pendingTargetTime, issuedBy: this.localPeerId, issuedAtWallClock: this.clockSync.now() });
    this.checkLocalBufferAndAck(actionId);
  }

  handleSyncPrepare(packet: Extract<P2PPacket, { type: "SYNC_PREPARE" }>): void {
    if (packet.clockAuthorityId !== this.getHostId() || !this.activePeers.has(packet.issuedBy) || (this.revision && compareRevision(packet.revision, this.revision) <= 0)) return;
    this.adopt(packet.revision);
    this.currentActionId = packet.actionId; this.pendingTargetTime = this.clamp(packet.targetTime);
    this.pendingCommand = packet.command; this.initiator = false;
    this.callbacks.pauseVideo(); this.callbacks.setPlaybackRate(1); this.callbacks.seekVideo(this.pendingTargetTime);
    this.setState("WAITING_FOR_PEERS_ACK");
    this.checkLocalBufferAndAck(packet.actionId);
  }
  checkLocalBufferAndAck(actionId: string): void {
    if (this.state !== "WAITING_FOR_PEERS_ACK" || this.currentActionId !== actionId || this.ackedPeers.has(this.localPeerId) || !this.callbacks.isVideoBufferReady()) return;
    this.ackedPeers.add(this.localPeerId);
    this.callbacks.broadcastPacket({ type: "SYNC_BUFFER_ACK", actionId, peerId: this.localPeerId, readyAtWallClock: this.clockSync.now() });
    this.checkAckCompletion();
  }
  notifyBufferReady(): void {
    if (this.deferredSnapshot && this.callbacks.isVideoBufferReady()) {
      this.deferredSnapshot = null;
      // Do not seek again here: doing so would invalidate the buffer that just became ready.
      this.setState("SCHEDULED_START"); this.startVideo(this.generation);
    }
    else if (this.currentActionId) this.checkLocalBufferAndAck(this.currentActionId);
  }
  handleBufferAck(packet: Extract<P2PPacket, { type: "SYNC_BUFFER_ACK" }>): void {
    if (packet.actionId !== this.currentActionId || !this.activePeers.has(packet.peerId)) return;
    this.ackedPeers.add(packet.peerId); this.checkAckCompletion();
  }
  private checkAckCompletion(): void {
    if (this.state === "WAITING_FOR_PEERS_ACK" && this.initiator && [...this.activePeers].every((peer) => this.ackedPeers.has(peer))) this.commit();
  }
  private commit(): void {
    if (!this.currentActionId || !this.revision) return;
    const packet: Extract<P2PPacket, { type: "SYNC_COMMIT" }> = {
      type: "SYNC_COMMIT", actionId: this.currentActionId, revision: this.revision,
      clockAuthorityId: this.getHostId(),
      command: this.pendingCommand === "PLAY" ? "PLAY" : "PAUSE", targetTime: this.pendingTargetTime,
      executeAtWallClock: this.clockSync.now() + LockstepEngine.SCHEDULE_LEAD_MS,
    };
    this.handleSyncCommit(packet);
    this.callbacks.broadcastPacket(packet);
  }
  handleSyncCommit(packet: Extract<P2PPacket, { type: "SYNC_COMMIT" }>): void {
    if (packet.command === "PLAY" && packet.clockAuthorityId !== this.getHostId()) return;
    if (!this.activePeers.has(packet.revision.peerId)) return;
    const comparison = this.revision ? compareRevision(packet.revision, this.revision) : 1;
    if (comparison < 0 || (comparison === 0 && (this.committed || packet.actionId !== this.currentActionId))) return;
    if (comparison > 0) this.adopt(packet.revision);
    this.clearTimers(); this.deferredSnapshot = null; this.committed = true; this.currentActionId = packet.actionId;
    this.callbacks.pauseVideo(); this.callbacks.setPlaybackRate(1);
    this.callbacks.seekVideo(this.clamp(packet.targetTime));
    if (packet.command === "PAUSE") { this.setState("PAUSED"); return; }
    this.setState("SCHEDULED_START");
    const generation = this.generation;
    this.scheduledPlayTimer = setTimeout(() => {
      this.scheduledPlayTimer = null;
      if (generation !== this.generation) return;
      if (!this.callbacks.isVideoBufferReady()) { this.failPlayback(new Error("Media is not ready for playback")); return; }
      // Account for a commit arriving after its scheduled start.
      const late = Math.max(0, (this.clockSync.now() - packet.executeAtWallClock) / 1000);
      if (late > 0.04) this.callbacks.seekVideo(this.clamp(packet.targetTime + late));
      this.startVideo(generation);
    }, Math.max(0, packet.executeAtWallClock - this.clockSync.now()));
  }
  private startVideo(generation: number): void {
    try {
      const playing = this.callbacks.playVideo();
      if (playing && typeof playing.then === "function") {
        void playing.then(() => {
          if (generation === this.generation) this.setState("PLAYING");
          else if (!this.wantsPlayback()) this.callbacks.pauseVideo();
        }, (error: unknown) => { if (generation === this.generation) this.failPlayback(error); });
      } else if (generation === this.generation) this.setState("PLAYING");
    } catch (error) { if (generation === this.generation) this.failPlayback(error); }
  }
  failPlayback(error: unknown): void {
    this.clearTimers(); this.callbacks.pauseVideo(); this.callbacks.setPlaybackRate(1); this.setState("PAUSED");
    this.callbacks.onPlaybackError?.(error);
  }
  suspend(): void {
    this.clearTimers(); this.deferredSnapshot = null; this.callbacks.pauseVideo(); this.callbacks.setPlaybackRate(1); this.setState("PAUSED");
  }

  createSnapshot(requestId: string): Extract<P2PPacket, { type: "STATE_SNAPSHOT" }> | null {
    if (!this.isHost() || this.state === "WAITING_FOR_PEERS_ACK" || this.state === "SCHEDULED_START") return null;
    return { type: "STATE_SNAPSHOT", requestId, hostPeerId: this.localPeerId, currentTime: this.callbacks.getCurrentTime(),
      paused: this.state !== "PLAYING", sentAtWallClock: this.clockSync.now(), revision: this.revision };
  }
  applySnapshot(packet: Extract<P2PPacket, { type: "STATE_SNAPSHOT" }>): void {
    if (packet.hostPeerId !== this.getHostId() || (this.revision && (!packet.revision || compareRevision(packet.revision, this.revision) < 0))) return;
    this.clearTimers();
    this.revision = packet.revision; this.counter = Math.max(this.counter, packet.revision?.counter ?? 0);
    this.currentActionId = null; this.committed = true;
    this.callbacks.pauseVideo(); this.callbacks.setPlaybackRate(1);
    const age = Math.max(0, (this.clockSync.now() - packet.sentAtWallClock) / 1000);
    this.callbacks.seekVideo(this.clamp(packet.currentTime + (packet.paused ? 0 : age)));
    this.setState("PAUSED");
    if (packet.paused) return;
    if (!this.callbacks.isVideoBufferReady()) { this.deferredSnapshot = packet; return; }
    this.setState("SCHEDULED_START"); this.startVideo(this.generation);
  }
  handleHeartbeat(packet: Extract<P2PPacket, { type: "HEARTBEAT" }>, currentRate = 1): DriftAdjustmentResult | null {
    if (packet.hostPeerId !== this.getHostId() || this.isHost() ||
      (this.revision && (!packet.revision || compareRevision(packet.revision, this.revision) < 0)) ||
      this.state === "WAITING_FOR_PEERS_ACK" || this.state === "SCHEDULED_START") return null;
    const age = Math.max(0, (this.clockSync.now() - packet.sentAtWallClock) / 1000);
    const expected = packet.currentTime + (packet.paused ? 0 : age * packet.playbackRate);
    const result = calculateDriftAdjustment(expected, this.callbacks.getCurrentTime(), currentRate);
    if (packet.paused !== (this.state !== "PLAYING") || result.action === "HARD_RESYNC_REQUIRED" ||
      (packet.revision && (!this.revision || compareRevision(packet.revision, this.revision) > 0))) {
      this.callbacks.onResyncRequired?.();
    } else this.callbacks.setPlaybackRate(result.playbackRate);
    return result;
  }
  createHeartbeat(): P2PPacket | null {
    if (!this.isHost() || (this.state !== "PLAYING" && this.state !== "PAUSED")) return null;
    return { type: "HEARTBEAT", hostPeerId: this.localPeerId, currentTime: this.callbacks.getCurrentTime(),
      playbackRate: 1, paused: this.state !== "PLAYING", sentAtWallClock: this.clockSync.now(), revision: this.revision };
  }
  clearTimers(): void {
    this.generation++;
    if (this.ackTimeoutTimer !== null) clearTimeout(this.ackTimeoutTimer);
    if (this.scheduledPlayTimer !== null) clearTimeout(this.scheduledPlayTimer);
    this.ackTimeoutTimer = null; this.scheduledPlayTimer = null;
  }
  destroy(): void { this.clearTimers(); this.deferredSnapshot = null; }
}
