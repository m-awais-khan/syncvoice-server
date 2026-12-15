import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LockstepEngine, compareRevision } from "../src/core/lockstep.ts";
import { ClockSync } from "../src/core/clockSync.ts";
import type { P2PPacket } from "../src/types/protocol.ts";

function fixture(id = "a") {
  const sent: P2PPacket[] = []; const clock = new ClockSync();
  let time = 10; let ready = true;
  const callbacks = { broadcastPacket: (packet: P2PPacket) => sent.push(packet), pauseVideo: vi.fn(), playVideo: vi.fn<() => void | Promise<void>>(),
    seekVideo: vi.fn((value: number) => { time = value; }), setPlaybackRate: vi.fn(), getCurrentTime: () => time,
    getDuration: () => 100, isVideoBufferReady: () => ready, onPlaybackError: vi.fn(), onResyncRequired: vi.fn() };
  const engine = new LockstepEngine(id, clock, callbacks); engine.setActivePeers(["a", "b", "c"]);
  return { engine, clock, sent, callbacks, setReady: (value: boolean) => { ready = value; } };
}
function prepare(f: ReturnType<typeof fixture>) { return f.sent.findLast((packet) => packet.type === "SYNC_PREPARE") as Extract<P2PPacket, { type: "SYNC_PREPARE" }>; }
function commitFor(packet: Extract<P2PPacket, { type: "SYNC_PREPARE" }>, now: number): Extract<P2PPacket, { type: "SYNC_COMMIT" }> {
  return { type: "SYNC_COMMIT", actionId: packet.actionId, revision: packet.revision, clockAuthorityId: packet.clockAuthorityId, command: "PLAY", targetTime: packet.targetTime, executeAtWallClock: now + 100 };
}

describe("playback command ordering and buffer safety", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
  it("rejects an old Play commit after a newer immediate Pause", () => {
    const f = fixture(); f.engine.initiatePlay(); const oldPlay = commitFor(prepare(f), f.clock.now());
    f.engine.initiatePause(); f.engine.handleSyncCommit(oldPlay); vi.advanceTimersByTime(5000);
    expect(f.engine.getState()).toBe("PAUSED"); expect(f.callbacks.playVideo).not.toHaveBeenCalled();
  });
  it("resolves simultaneous prepares identically regardless of delivery order", () => {
    const a = fixture("a"), b = fixture("b"), c = fixture("c");
    a.engine.initiateSeek(20, true); b.engine.initiateSeek(40, true);
    const first = prepare(a), second = prepare(b);
    a.engine.handleSyncPrepare(second); b.engine.handleSyncPrepare(first);
    c.engine.handleSyncPrepare(second); c.engine.handleSyncPrepare(first);
    const stale = commitFor(first, a.clock.now()), winning = commitFor(second, a.clock.now());
    for (const peer of [a, b, c]) {
      peer.engine.handleSyncCommit(winning); peer.engine.handleSyncCommit(stale);
      expect(peer.engine.getRevision()).toEqual(second.revision);
    }
    vi.advanceTimersByTime(100);
    for (const peer of [a, b, c]) { expect(peer.engine.getState()).toBe("PLAYING"); expect(peer.callbacks.getCurrentTime()).toBe(40); }
  });
  it("gives a concurrent Pause priority over a Prepare at the same Lamport counter", () => {
    expect(compareRevision({ counter: 1, peerId: "a", kind: "PAUSE" }, { counter: 1, peerId: "z", kind: "PREPARE" })).toBeGreaterThan(0);
  });
  it("does not claim PLAYING if local media remains unavailable after the ACK timeout", () => {
    const f = fixture(); f.setReady(false); f.engine.initiatePlay(); vi.advanceTimersByTime(2700);
    expect(f.callbacks.playVideo).not.toHaveBeenCalled(); expect(f.engine.getState()).toBe("PAUSED");
    expect(f.callbacks.onPlaybackError).toHaveBeenCalled();
  });
  it("handles an asynchronous play rejection without an unhandled promise or false state", async () => {
    const f = fixture(); f.engine.setActivePeers(["a"]);
    f.callbacks.playVideo.mockRejectedValue(new Error("autoplay denied"));
    f.engine.initiatePlay(); await vi.advanceTimersByTimeAsync(100);
    expect(f.engine.getState()).toBe("PAUSED"); expect(f.callbacks.onPlaybackError).toHaveBeenCalledWith(expect.objectContaining({ message: "autoplay denied" }));
  });
  it("does not let an old resolved play promise overwrite a newer Pause", async () => {
    const f = fixture(); f.engine.setActivePeers(["a"]);
    let resolve!: () => void;
    f.callbacks.playVideo.mockReturnValue(new Promise<void>((done) => { resolve = done; }));
    f.engine.initiatePlay(); vi.advanceTimersByTime(100); f.engine.initiatePause();
    resolve(); await Promise.resolve();
    expect(f.engine.getState()).toBe("PAUSED");
  });
  it("waits for actual buffer readiness and does not seek again when a late-join buffer becomes ready", () => {
    const f = fixture("b"); f.engine.setAuthority("a"); f.setReady(false);
    f.engine.applySnapshot({ type: "STATE_SNAPSHOT", requestId: "join", hostPeerId: "a", currentTime: 50, paused: false, sentAtWallClock: f.clock.now(), revision: null });
    expect(f.callbacks.playVideo).not.toHaveBeenCalled(); expect(f.engine.getState()).toBe("PAUSED");
    vi.advanceTimersByTime(100); f.setReady(true); f.engine.notifyBufferReady();
    expect(f.callbacks.playVideo).toHaveBeenCalledTimes(1); expect(f.callbacks.seekVideo).toHaveBeenCalledTimes(1);
  });
  it("rejects stale late-join snapshots after a local action", () => {
    const f = fixture("b"); f.engine.setAuthority("a"); f.engine.initiatePause(); const revision = f.engine.getRevision();
    f.engine.applySnapshot({ type: "STATE_SNAPSHOT", requestId: "old", hostPeerId: "a", currentTime: 90, paused: false, sentAtWallClock: f.clock.now(), revision: null });
    expect(f.engine.getRevision()).toEqual(revision); expect(f.engine.getState()).toBe("PAUSED");
  });
  it("ignores unknown ACKs, commits after a departed peer is removed, and clamps seeks", () => {
    const f = fixture(); f.engine.initiateSeek(1000, true); const packet = prepare(f);
    expect(packet.targetTime).toBe(100);
    f.engine.handleBufferAck({ type: "SYNC_BUFFER_ACK", actionId: packet.actionId, peerId: "unknown", readyAtWallClock: 1 });
    f.engine.removePeer("b"); expect(f.engine.getState()).toBe("WAITING_FOR_PEERS_ACK");
    f.engine.removePeer("c"); expect(f.engine.getState()).toBe("SCHEDULED_START");
    vi.advanceTimersByTime(100); expect(f.engine.getState()).toBe("PLAYING");
  });
  it("uses a correlated host resync request instead of every follower initiating a competing prepare", () => {
    const f = fixture("b"); f.engine.setAuthority("a"); f.engine.setState("PLAYING");
    f.engine.handleHeartbeat({ type: "HEARTBEAT", hostPeerId: "a", currentTime: 90, playbackRate: 1, paused: false, sentAtWallClock: f.clock.now(), revision: null });
    expect(f.callbacks.onResyncRequired).toHaveBeenCalledTimes(1);
    expect(f.sent.some((packet) => packet.type === "SYNC_PREPARE")).toBe(false);
  });
  it("does not install a stray timeout if all ACKs arrive synchronously", () => {
    const f = fixture(); f.engine.setActivePeers(["a"]); f.engine.initiatePlay();
    vi.advanceTimersByTime(5000);
    expect(f.callbacks.playVideo).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects commits in the previous host's clock domain after authority handoff", () => {
    const f = fixture("b"); f.engine.setAuthority("a"); f.engine.initiatePlay();
    const old = commitFor(prepare(f), f.clock.now());
    f.engine.suspend(); f.engine.removePeer("a"); f.engine.setAuthority("b");
    f.engine.handleSyncCommit(old); vi.advanceTimersByTime(5000);
    expect(f.engine.getState()).toBe("PAUSED"); expect(f.callbacks.playVideo).not.toHaveBeenCalled();
  });
});
