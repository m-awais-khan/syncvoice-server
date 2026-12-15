import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { LockstepEngine, calculateDriftAdjustment } from "../src/core/lockstep.ts";
import { ClockSync } from "../src/core/clockSync.ts";
import type { P2PPacket } from "../src/types/protocol.ts";

describe("Lockstep Engine & Drift Correction", () => {
  let clockSync: ClockSync;
  let broadcastedPackets: P2PPacket[];
  let videoCurrentTime: number;
  let isVideoPaused: boolean;
  let currentPlaybackRate: number;
  let bufferReady: boolean;
  let engine: LockstepEngine;

  beforeEach(() => {
    vi.useFakeTimers();
    clockSync = new ClockSync();
    broadcastedPackets = [];
    videoCurrentTime = 10.0;
    isVideoPaused = true;
    currentPlaybackRate = 1.0;
    bufferReady = true;

    engine = new LockstepEngine("local-peer-1", clockSync, {
      broadcastPacket: (pkt) => broadcastedPackets.push(pkt),
      pauseVideo: () => {
        isVideoPaused = true;
      },
      playVideo: () => {
        isVideoPaused = false;
      },
      seekVideo: (t) => {
        videoCurrentTime = t;
      },
      setPlaybackRate: (r) => {
        currentPlaybackRate = r;
      },
      getCurrentTime: () => videoCurrentTime,
      isVideoBufferReady: () => bufferReady,
    });

    engine.setActivePeers(["local-peer-1", "remote-peer-2"]);
  });

  afterEach(() => {
    engine.destroy();
    vi.useRealTimers();
  });

  describe("Rule 1: Instant Pause", () => {
    it("immediately pauses, seeks, sets state to PAUSED and broadcasts SYNC_COMMIT", () => {
      videoCurrentTime = 45.2;
      engine.initiatePause();

      expect(engine.getState()).toBe("PAUSED");
      expect(isVideoPaused).toBe(true);
      expect(videoCurrentTime).toBe(45.2);

      const commit = broadcastedPackets.find((p) => p.type === "SYNC_COMMIT");
      expect(commit).toBeDefined();
      expect(commit?.type).toBe("SYNC_COMMIT");
      if (commit?.type === "SYNC_COMMIT") {
        expect(commit.command).toBe("PAUSE");
        expect(commit.targetTime).toBe(45.2);
        expect(commit.executeAtWallClock).toBe(0);
      }
    });
  });

  describe("Rule 2: ACK-Gated Play & Seek", () => {
    it("blocks PLAY until all peers in the room have acknowledged", () => {
      videoCurrentTime = 100.0;
      engine.initiatePlay();

      // State must be WAITING_FOR_PEERS_ACK
      expect(engine.getState()).toBe("WAITING_FOR_PEERS_ACK");
      expect(isVideoPaused).toBe(true);

      const prepare = broadcastedPackets.find((p) => p.type === "SYNC_PREPARE");
      expect(prepare).toBeDefined();
      const actionId = (prepare as Extract<P2PPacket, { type: "SYNC_PREPARE" }>).actionId;

      // Only local peer has ACKed (via auto-buffer ready check)
      // Remote peer 2 has not ACKed yet -> Must remain blocked
      expect(engine.getState()).toBe("WAITING_FOR_PEERS_ACK");

      // Now remote-peer-2 sends its buffer ACK
      engine.handleBufferAck({
        type: "SYNC_BUFFER_ACK",
        actionId,
        peerId: "remote-peer-2",
        readyAtWallClock: Date.now(),
      });

      // Now all peers have ACKed! SYNC_COMMIT should be emitted
      const commit = broadcastedPackets.find((p) => p.type === "SYNC_COMMIT");
      expect(commit).toBeDefined();
      expect(engine.getState()).toBe("SCHEDULED_START");

      // Advance clock past schedule lead time (100ms)
      vi.advanceTimersByTime(120);

      expect(engine.getState()).toBe("PLAYING");
      expect(isVideoPaused).toBe(false);
    });

    it("triggers 2500ms safety timeout fallback so a dead peer cannot freeze playback", () => {
      engine.initiatePlay();
      expect(engine.getState()).toBe("WAITING_FOR_PEERS_ACK");

      // Remote peer 2 never responds
      // Advance timers by 2490ms (not yet timed out)
      vi.advanceTimersByTime(2490);
      expect(engine.getState()).toBe("WAITING_FOR_PEERS_ACK");

      // Advance by another 20ms to pass 2500ms
      vi.advanceTimersByTime(20);

      // Safety timeout fired, SYNC_COMMIT generated
      const commit = broadcastedPackets.find((p) => p.type === "SYNC_COMMIT");
      expect(commit).toBeDefined();
      expect(engine.getState()).toBe("SCHEDULED_START");

      // Advance past schedule delay to start playing
      vi.advanceTimersByTime(120);
      expect(engine.getState()).toBe("PLAYING");
      expect(currentPlaybackRate).toBe(1.0);
    });
  });

  describe("Rule 3: ±3% Proportional Drift Correction", () => {
    it("maintains 1.0x playback rate inside Tolerance Band 1 (|drift| < 40ms)", () => {
      // expected = 10.020, current = 10.000 -> drift = +20ms
      const result = calculateDriftAdjustment(10.02, 10.0, 1.0);
      expect(result.action).toBe("SYNC_OK");
      expect(result.playbackRate).toBe(1.0);
    });

    it("accelerates to 1.03x inside Tolerance Band 2 (0.040s <= drift <= 0.350s)", () => {
      // expected = 10.150, current = 10.000 -> drift = +150ms (we are behind host, need to catch up)
      const result = calculateDriftAdjustment(10.15, 10.0, 1.0);
      expect(result.action).toBe("MICRO_DRIFT_SPEED_UP");
      expect(result.playbackRate).toBe(1.03);
    });

    it("decelerates to 0.97x inside Tolerance Band 2 (-0.350s <= drift <= -0.040s)", () => {
      // expected = 9.850, current = 10.000 -> drift = -150ms (we are ahead of host, need to slow down)
      const result = calculateDriftAdjustment(9.85, 10.0, 1.0);
      expect(result.action).toBe("MICRO_DRIFT_SLOW_DOWN");
      expect(result.playbackRate).toBe(0.97);
    });

    it("applies hysteresis: retains 1.03x rate until drift drops below 15ms", () => {
      // Currently speeding up at 1.03x with 30ms drift remaining
      const holding = calculateDriftAdjustment(10.03, 10.0, 1.03);
      expect(holding.playbackRate).toBe(1.03); // Still holds 1.03x

      // Drift drops to 10ms (< 15ms threshold) -> resets to 1.0x
      const recovered = calculateDriftAdjustment(10.01, 10.0, 1.03);
      expect(recovered.playbackRate).toBe(1.0);
      expect(recovered.action).toBe("SYNC_OK");
    });

    it("triggers HARD_RESYNC_REQUIRED in Tolerance Band 3 (|drift| > 350ms)", () => {
      // expected = 11.500, current = 10.000 -> drift = +1.5s
      const result = calculateDriftAdjustment(11.5, 10.0, 1.0);
      expect(result.action).toBe("HARD_RESYNC_REQUIRED");
    });
  });
});
