import type { ActionRevision, P2PPacket, PacketEnvelope } from "../types/protocol.ts";
import {validChatReference,validChatReaction} from './chatProtocol.ts';

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown, max = 128): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const time = (value: unknown): value is number => finite(value) && value >= 0;

export function isRevision(value: unknown): value is ActionRevision {
  return record(value) && Number.isSafeInteger(value.counter) && (value.counter as number) > 0 &&
    text(value.peerId) && (value.kind === "PREPARE" || value.kind === "PAUSE");
}

/** Validate untrusted JSON before it can touch the media element or clock. */
export function isP2PPacket(value: unknown, sender: string): value is P2PPacket {
  if (!record(value)) return false;
  switch (value.type) {
    case "CLOCK_PING": return time(value.t0) && text(value.pingId);
    case "CLOCK_PONG": return time(value.t0) && time(value.t1) && time(value.t2) && value.t2 >= value.t1 && text(value.pingId);
    case "SYNC_PREPARE":
      return text(value.actionId) && text(value.clockAuthorityId) && isRevision(value.revision) && value.revision.peerId === sender &&
        value.revision.kind === "PREPARE" && value.issuedBy === sender && time(value.targetTime) &&
        time(value.issuedAtWallClock) && ["PLAY", "PAUSE", "SEEK"].includes(String(value.command));
    case "SYNC_COMMIT":
      return text(value.actionId) && text(value.clockAuthorityId) && isRevision(value.revision) && value.revision.peerId === sender &&
        time(value.targetTime) && time(value.executeAtWallClock) &&
        (value.command === "PLAY" || value.command === "PAUSE") &&
        (value.revision.kind !== "PAUSE" || value.command === "PAUSE");
    case "SYNC_BUFFER_ACK": return text(value.actionId) && value.peerId === sender && time(value.readyAtWallClock);
    case "HEARTBEAT":
      return value.hostPeerId === sender && time(value.currentTime) && time(value.sentAtWallClock) &&
        finite(value.playbackRate) && value.playbackRate >= 0.5 && value.playbackRate <= 2 &&
        typeof value.paused === "boolean" && (value.revision === null || isRevision(value.revision));
    case "CHAT_MSG": return text(value.id) && value.senderId === sender && text(value.senderName, 64) && time(value.timestamp) &&
      (value.reaction!==undefined
        ? value.text===''&&value.replyTo===undefined&&validChatReaction(value.reaction)
        : text(value.text,4000)&&(value.replyTo===undefined||validChatReference(value.replyTo)));
    case "STATE_REQUEST": return text(value.requestId);
    case "MEDIA_READY": return typeof value.ready === 'boolean' && (value.fileHash === null || text(value.fileHash, 128)) && Number.isSafeInteger(value.sequence) && (value.sequence as number) > 0 && (value.micMuted === undefined || typeof value.micMuted === 'boolean');
    case "STATE_SNAPSHOT":
      return text(value.requestId) && value.hostPeerId === sender && time(value.currentTime) &&
        time(value.sentAtWallClock) && typeof value.paused === "boolean" &&
        (value.revision === null || isRevision(value.revision));
    default: return false;
  }
}

export interface PacketRouterOptions {
  policyRevision?:()=>number|undefined;
  acceptChat?:(peerId:string,revision:unknown)=>boolean;
  roomSessionId: string;
  localSessionId: string;
  peers: () => ReadonlyArray<{ peer_id: string; session_id?: string }>;
  sendDirect: (peerId: string, envelope: PacketEnvelope) => boolean;
  sendFallback: (peerIds: string[], envelope: PacketEnvelope) => void;
  onPacket: (packet: P2PPacket, peerId: string) => void;
}

/** Each recipient gets exactly one attempted transport; shared IDs allow safe retries. */
export class PacketRouter {
  private readonly seen = new Set<string>();
  static readonly MAX_SEEN = 4096;
  constructor(private readonly options: PacketRouterOptions) {}

  send(packet: P2PPacket, targets = this.options.peers().map((peer) => peer.peer_id)): void {
    const envelope: PacketEnvelope = {
      version: 1, id: crypto.randomUUID(), roomSessionId: this.options.roomSessionId,
      senderSessionId: this.options.localSessionId, packet,
      ...(this.options.policyRevision?.()===undefined?{}:{policyRevision:this.options.policyRevision!()}),
    };
    const known = new Set(this.options.peers().map((peer) => peer.peer_id));
    const fallback: string[] = [];
    for (const peerId of new Set(targets)) {
      if (!known.has(peerId)) continue;
      if (!this.options.sendDirect(peerId, envelope)) fallback.push(peerId);
    }
    if (fallback.length) this.options.sendFallback(fallback, envelope);
  }

  receive(value: unknown, fromPeerId: string): boolean {
    const peer = this.options.peers().find((item) => item.peer_id === fromPeerId);
    if (!peer?.session_id || !record(value) || value.version !== 1 || !text(value.id) ||
      value.roomSessionId !== this.options.roomSessionId || value.senderSessionId !== peer.session_id ||
      !isP2PPacket(value.packet, fromPeerId)) return false;
    if (value.packet.type==='CHAT_MSG' && this.options.acceptChat && !this.options.acceptChat(fromPeerId,value.policyRevision)) return false;
    const key = `${peer.session_id}:${value.id}`;
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    if (this.seen.size > PacketRouter.MAX_SEEN) this.seen.delete(this.seen.values().next().value!);
    this.options.onPacket(value.packet, fromPeerId);
    return true;
  }
}
