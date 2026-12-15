import { describe, expect, it, vi } from "vitest";
import { PacketRouter } from "../src/core/packetRouter.ts";
import type { PacketEnvelope, P2PPacket } from "../src/types/protocol.ts";

const packet: P2PPacket = { type: "CHAT_MSG", id: "chat", senderId: "alice", senderName: "Alice", text: "hello", timestamp: 12 };
function fixture() {
  const direct = vi.fn((id: string) => id === "bob");
  const fallback = vi.fn(); const received = vi.fn();
  const peers = [{ peer_id: "alice", session_id: "session-a" }, { peer_id: "bob", session_id: "session-b" }, { peer_id: "carol", session_id: "session-c" }];
  const router = new PacketRouter({ roomSessionId: "room", localSessionId: "session-local", peers: () => peers,
    sendDirect: direct, sendFallback: fallback, onPacket: received });
  const envelope: PacketEnvelope = { version: 1, roomSessionId: "room", senderSessionId: "session-a", id: "packet", packet };
  return { router, direct, fallback, received, peers, envelope };
}
describe("recipient delivery and session validation", () => {
  it('validates reply references and bounded reaction actions under the chat packet contract',()=>{
    const f=fixture();const target={id:'message',senderId:'bob'};
    expect(f.router.receive({...f.envelope,packet:{...packet,replyTo:target}},'alice')).toBe(true);
    const reaction={...packet,text:'',reaction:{target,emoji:'👍',sequence:1}};
    expect(f.router.receive({...f.envelope,id:'reaction',packet:reaction},'alice')).toBe(true);
    for(const invalid of [{...packet,replyTo:{id:5,senderId:'bob'}},{...reaction,text:'hidden message'},{...reaction,reaction:{target,emoji:'not-emoji',sequence:1}},{...reaction,reaction:{target,emoji:null,sequence:0}},{...reaction,replyTo:target}])expect(f.router.receive({...f.envelope,id:crypto.randomUUID(),packet:invalid},'alice')).toBe(false);
    expect(f.received).toHaveBeenCalledTimes(2);
  });
  it('rejects malformed and stale-session readiness packets before dispatch',()=>{
    const f=fixture();
    const ready={type:'MEDIA_READY',ready:true,fileHash:'fingerprint',sequence:1};
    expect(f.router.receive({...f.envelope,packet:ready},'alice')).toBe(true);
    expect(f.router.receive({...f.envelope,id:'old-session',senderSessionId:'obsolete',packet:ready},'alice')).toBe(false);
    for(const invalid of [{...ready,ready:1},{...ready,sequence:0},{...ready,sequence:Infinity},{...ready,fileHash:'x'.repeat(129)},{...ready,micMuted:'false'}]) {
      expect(f.router.receive({...f.envelope,id:crypto.randomUUID(),packet:invalid},'alice')).toBe(false);
    }
    expect(f.received).toHaveBeenCalledOnce();
  });
  it("uses fallback only for recipients whose direct send failed, including backpressure", () => {
    const f = fixture(); f.router.send(packet, ["bob", "carol", "carol"]);
    expect(f.direct.mock.calls.map(([id]) => id)).toEqual(["bob", "carol"]);
    expect(f.fallback).toHaveBeenCalledWith(["carol"], expect.objectContaining({ packet }));
  });
  it("does not broadcast a targeted clock response to unrelated peers", () => {
    const f = fixture(); f.router.send(packet, ["carol", "unknown"]);
    expect(f.direct).toHaveBeenCalledTimes(1);
    expect(f.fallback.mock.calls[0][0]).toEqual(["carol"]);
  });
  it("deduplicates a packet delivered through both transports", () => {
    const f = fixture(); expect(f.router.receive(f.envelope, "alice")).toBe(true);
    expect(f.router.receive(f.envelope, "alice")).toBe(false); expect(f.received).toHaveBeenCalledTimes(1);
  });
  it("rejects old room epochs, previous connection sessions, and unknown senders", () => {
    const f = fixture();
    expect(f.router.receive({ ...f.envelope, roomSessionId: "old" }, "alice")).toBe(false);
    expect(f.router.receive({ ...f.envelope, senderSessionId: "old" }, "alice")).toBe(false);
    expect(f.router.receive(f.envelope, "unknown")).toBe(false);
    f.peers[0].session_id = "replacement";
    expect(f.router.receive(f.envelope, "alice")).toBe(false);
    expect(f.received).not.toHaveBeenCalled();
  });
  it("rejects impersonated ACKs/chat and non-finite or malformed media commands", () => {
    const f = fixture();
    for (const invalid of [
      { ...packet, senderId: "bob" },
      { type: "SYNC_BUFFER_ACK", actionId: "one", peerId: "bob", readyAtWallClock: 1 },
      { type: "SYNC_COMMIT", actionId: "one", revision: { counter: 1, peerId: "alice", kind: "PREPARE" }, command: "PLAY", targetTime: Infinity, executeAtWallClock: 1 },
      { type: "SYNC_PREPARE", actionId: "one", revision: { counter: 1, peerId: "bob", kind: "PREPARE" }, issuedBy: "alice", command: "PLAY", targetTime: 1, issuedAtWallClock: 1 },
      { ...packet, text: "x".repeat(4001) },
    ]) expect(f.router.receive({ ...f.envelope, packet: invalid }, "alice")).toBe(false);
    expect(f.received).not.toHaveBeenCalled();
  });
  it("keeps duplicate detection bounded during a long session", () => {
    const f = fixture();
    for (let i = 0; i <= PacketRouter.MAX_SEEN; i++) f.router.receive({ ...f.envelope, id: String(i) }, "alice");
    expect(f.router.receive({ ...f.envelope, id: String(PacketRouter.MAX_SEEN) }, "alice")).toBe(false);
    expect(f.router.receive({ ...f.envelope, id: "0" }, "alice")).toBe(true);
  });
});
