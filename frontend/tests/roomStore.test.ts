import { describe, it, expect, beforeEach } from "vitest";
import { createRoot } from "solid-js";
import {
  setPeers,
  setLocalFileMeta,
  fileHashMatch,
  fileFingerprintStatus,
  chatMessages,
  sendChatMessage,
  setConnectionStatus,
  connectionStatus,
  isMicMuted,
  toggleMicMute,
  startTalking,
  stopTalking,
  play,
  leaveRoom, setRoomPolicy, localPeerId,
} from "../src/store/roomStore.ts";
import { reconcile } from "solid-js/store";

describe("SolidJS Room Store Reactivity", () => {
  beforeEach(() => {
    leaveRoom();
    setPeers(reconcile([]));
    setLocalFileMeta(null);
    setConnectionStatus("DISCONNECTED");
  });

  it("manages connection status signals reactively", () => {
    expect(connectionStatus()).toBe("DISCONNECTED");
    setConnectionStatus("CONNECTED");
    expect(connectionStatus()).toBe("CONNECTED");
  });

  it("calculates fileHashMatch correctly when all peers share the same hash", () => {
    createRoot((dispose) => {
      // Missing media has not been compared; it must never claim a match.
      expect(fileHashMatch()).toBe(false);
      expect(fileFingerprintStatus()).toBe('not-checked');

      // 2. Set local file hash
      setLocalFileMeta({
        hash: "hash-alpha-123",
        name: "Episode01.mkv",
        size: 1048576,
        duration: 1420.0,
      });

      // 3. Add remote peer with matching hash -> true
      setPeers([
        {
          peer_id: "peer-remote-1",
          nickname: "Alice",
          file_hash: "hash-alpha-123",
          file_size: 1048576,
        },
      ]);
      expect(fileHashMatch()).toBe(true);

      // 4. Remote peer has different hash -> false (amber warning)
      setPeers([
        {
          peer_id: "peer-remote-1",
          nickname: "Alice",
          file_hash: "hash-different-456",
          file_size: 1048576,
        },
      ]);
      expect(fileHashMatch()).toBe(false);

      dispose();
    });
  });

  it("does not create local chat messages before room admission", () => {
    const initialLen = chatMessages.length;
    sendChatMessage("Timestamp test message");
    expect(chatMessages.length).toBe(initialLen);
  });

  it("defaults microphone to muted to avoid OS communications audio ducking", () => {
    expect(isMicMuted()).toBe(true);
  });

  it("cannot unmute outside an admitted room and remains muted when Play is called", () => {
    // 1. Initially muted
    expect(isMicMuted()).toBe(true);

    // A UI toggle alone must not grant room membership.
    toggleMicMute();
    expect(isMicMuted()).toBe(true);

    // 3. User or peer resumes/replays video -> mic automatically closes
    play();
    expect(isMicMuted()).toBe(true);
  });

  it("does not grant Talk from a CONNECTED label or permissions for a different session", () => {
    setConnectionStatus('CONNECTED');
    setRoomPolicy({revision:1,private:false,approval_required:false,admin_peer_id:null,members:[{peer_id:localPeerId(),session_id:'stale-session',talk:true,chat:true}]});
    expect(isMicMuted()).toBe(true);

    // User presses and holds talk button
    startTalking();
    expect(isMicMuted()).toBe(true);

    // User releases talk button
    stopTalking();
    expect(isMicMuted()).toBe(true);

    // User presses talk button again, then another user restarts video
    startTalking();
    expect(isMicMuted()).toBe(true);
    play();
    expect(isMicMuted()).toBe(true);
  });
});
