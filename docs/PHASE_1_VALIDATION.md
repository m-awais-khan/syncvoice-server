# Phase 1 reliability implementation and local baseline

Date: 2026-10-18 (Asia/Karachi)

## Scope

Phase 1 implements the reliability work approved in PROJECT_PLAN.md. Tauri packaging, new shortcuts/context menus, native codec support, complete MKV extraction, the welcome-screen redesign, and the coordinated port launcher remain later phases.

## Implementation decisions

- **Delivery per recipient:** PacketRouter attempts one direct DataChannel send per known recipient and uses targeted WebSocket fallback for the recipients whose direct send is unavailable, throws, or is congested. Clock replies and snapshots use the same targeted path.
- **Session isolation:** Every room instance and connection receives a server-generated session UUID. Envelopes include both session IDs, protocol version, and a unique packet ID. Receivers validate message shape, finite times, identity fields, membership, and session IDs before dispatch. Duplicate detection is capped at 4096 IDs per local session; old command replays are additionally rejected by action ordering.
- **Action ordering:** Playback actions use a Lamport counter and deterministic peer-ID tie break. A concurrent Pause outranks a Prepare at the same counter. A stale commit, duplicate commit, or older snapshot cannot undo a newer accepted action. Scheduled starts and pending play promises are generation-checked.
- **Clock authority:** The first admitted peer is the stable clock host. Joining peers do not replace it. When it leaves, the server announces the lowest lexicographical remaining peer as successor. Membership changes are serialized on the room-map entry. This deliberately replaces the original always-lowest-ID election, which could change the clock whenever someone joined.
- **Monotonic timing:** Local timestamps use a wall-clock anchor plus performance.now(), preventing OS clock changes from moving scheduled timers. Only correlated, unexpired pongs from the selected authority update the room offset. Authority changes clear samples and outstanding pings.
- **Clock-domain handoff:** Scheduled starts in the previous authority's clock domain are cancelled/rejected. Already-playing successors retain their local timeline; followers calibrate to the new host and request state when needed.
- **Late join and resync:** Correlated STATE_REQUEST/STATE_SNAPSHOT messages recover a host timeline. Snapshot application waits for playable media and does not repeatedly seek when the buffer becomes ready. Normal heartbeats retain the 40 ms / 350 ms drift bands and 1.03/0.97 correction. Large drift requests a targeted authoritative snapshot rather than making every follower initiate competing room-wide prepares. User Play/Seek remains ACK-gated with the existing 100 ms start lead and 2500 ms safety timeout.
- **Playback truth:** Failed play promises and unavailable buffers return the local engine to paused with an error. A peer without media does not ACK readiness or claim to be playing. The timeout still allows ready participants to proceed; it is not a promise that an unready participant will render the same frame.
- **Scrubbing:** Input previews the selected time in the control bar. Committing the change sends one seek and preserves the original playback intent; cancellation sends none.
- **Reconnect ownership:** Signaling waits for an accepted welcome before reporting connected, uses a 10-second welcome deadline and 500 ms to 10-second retry backoff, and ignores obsolete sockets. Intentional leave cancels retries. Admission rejection stops retries and reports its reason.
- **Broker loss:** The theater remains mounted, microphones mute, playback pauses, and selected media is retained. Reconnecting reconstructs membership/mesh and obtains state. Restarting the broker loses its RAM-only room state by design; recovered sessions remain paused until Play is requested.
- **WebRTC recovery:** Signaling operations are serialized per peer; early ICE is bounded and flushed after remote descriptions. ICE restarts are bounded to three attempts per disconnection and cancelled on recovery/leave. Remote voice streams are reattached to the mixer on recovery. Late microphone permission results are stopped if their owning session has ended.
- **Backend lifecycle:** PeerLease owns registration and Drop cleanup, including cancellation. Snapshot/insertion/removal share the same synchronous room-map entry critical section, preventing orphan rooms during a last-leave/new-join race. Duplicate IDs are rejected. No DashMap or lock guard crosses await.
- **Resource bounds:** Rooms admit at most 32 peers; direct signaling queues hold at most 128 messages; WebSocket message/frame size is capped at 128 KiB. Slow senders/recipients are disconnected instead of accumulating unbounded state. Per-connection sends have a two-second timeout, keepalives check dead connections, and text input is rate-limited. These are reliability limits, not a substitute for authenticated/public-service abuse controls.
- **Media lifecycle:** Object URLs are revoked on replacement/leave, stale async loads cannot publish metadata, listeners and timers are owned by their session/element, and the mixer disconnects old elements and caches source nodes weakly for safe rebinding. The 25 Hz loop is not started just by importing the lobby.

The signaling and P2P wire format changed. Upgrade the backend and frontend together; the previous client is not protocol-compatible with the new session envelopes.

## Automated regression coverage

Final verification after the last source change:

| Gate | Result |
| --- | --- |
| `rtk npx vitest run` | 89 tests passed across 15 suites |
| `rtk npx tsc --noEmit` | Passed |
| `rtk npm run build` | Passed; main JS 238.40 kB / 72.51 kB gzip, CSS 34.96 kB / 6.93 kB gzip |
| `rtk cargo test` | 8 tests passed, including 6 new reliability tests |
| `rtk cargo clippy --all-targets -- -D warnings` | Passed |
| `rtk cargo fmt --check` | Passed |

The frontend grew from 42 to 89 tests, and the backend from 2 to 8. Expected diagnostics from the deliberate invalid-MKV and throwing-DataChannel tests do not indicate production failures. Backend sockets required the environment's loopback permission, as in the initial review.

Frontend suites added:

- roomDelivery.test.ts: mixed routes, welcome gating, duplicate chat, obsolete sockets, reconnect media retention, object URL cleanup, stale file loads, pre-metadata seeks, and late-join state recovery.
- packetRouter.test.ts: targeted routes, duplicate suppression, membership/session validation, malformed/impersonated packets, and bounded duplicate history.
- clockAuthority.test.ts: correlated authority-only samples, host changes, OS clock changes, and expired/impossible pongs.
- lockstepReliability.test.ts: stale Play after Pause, simultaneous prepares in different delivery orders, pause priority, local readiness timeout, failed/late play promises, snapshot readiness/order, peer departure, bounded resync requests, clock-domain handoff, and timer ownership.
- signalingConnection.test.ts: retry backoff, welcome deadline, obsolete callbacks, intentional leave, admission errors, and outgoing backpressure.
- webrtcMesh.test.ts: early ICE, ignored colliding offers, candidate bounds, bounded ICE recovery, restored voice routing, send failure/backpressure, and cancelled microphone acquisition.
- scrub.test.tsx: one seek per completed drag and no seek after cancellation.
- audioMixer.test.ts expanded to cover media-source rebinding and session timer cleanup.

Backend room_reliability_test.rs adds six tests: targeted/validated fallback, duplicate-ID isolation, Unicode nicknames and stable host handoff, 800 concurrent join/leave operations, slow-peer queue bounds, and task-abort cleanup/fresh room epochs. The two existing integration tests remain in place.

### Test-runner contention finding

An unrestricted full-suite run launched many jsdom workers and failed the existing single-sample `<10 ms` hashing assertion at 30.20 ms while other suites competed for CPU. No hashing implementation or speed threshold was changed. Vitest now caps workers at two. The subsequent full run passed the unchanged speed assertion. This is a mock-blob compute test, not a guarantee for disk access or every physical device.

## Local playback baseline

Environment: Windows desktop, Codex in-app browser tabs on the same machine, local Axum backend and frontend. Toolchains observed: Rust 1.99.1 and Node 24.14.1. The frontend build used Vite 6.4.4. Browser/native runtime versions and CPU/GPU telemetry were not established by this review.

Synthetic media: 45-second 1280×720, 30 fps H.264/yuv420p MP4 with quiet AAC audio. Generated locally with FFmpeg; no user media was uploaded. It is stored under `test-artifacts/phase1/synthetic-720p.mp4` and is not part of the frontend public assets/bundle.

| Scenario | Observed software playback positions | Interpretation |
| --- | --- | --- |
| Two peers, steady playback | 24.829333 / 24.829333 seconds; guest HUD around 1 ms drift, 2 ms RTT | Matching sampled timelines on localhost |
| Third peer, immediately after loading during playback | 10.229333 / 10.229333 / 10.185656 seconds | About 43.7 ms transient difference during late-join recovery |
| Three peers, later steady sample | 38.888165 / 38.890667 / 38.870695 seconds | About 20.0 ms sampled spread |
| Original host departed, remaining peers resumed | 5.109107 / 5.112 seconds | About 2.9 ms sampled spread under the successor |
| Final production bundle, two peers started | 0.32 / 0.32 seconds | Both actual video elements reported unpaused |
| Production broker stopped | 5.709333 / 5.712 seconds, both paused | Reconnect banner displayed; selected media retained |
| Production broker restored | 5.709333 / 5.709333 seconds, both paused, readyState 4, duration 45 | Automatic reconnect and paused state reconciliation without choosing files again |
| Play after production broker recovery | 6.037333 / 6.04 seconds, both unpaused at rate 1 | About 2.7 ms sampled spread after recovery |

Timeline reads were issued together but are not hardware-synchronized captures. These are selected samples, not percentiles, end-to-end command latency measurements, or physical display/audio synchronization. The below-40-ms steady-state target remains a target under documented conditions, not a universal guarantee. The late-join transient is recorded rather than hidden.

Chat delivery from the third participant reached another participant and rendered a clickable timestamp. Seeking via that timestamp updated both remaining timelines. Re-entry and automatic broker recovery were also exercised.

Browser console inspection found no playback errors in the observed session. A normal ignored-offer collision was logged during negotiation; that anticipated condition now uses debug rather than warning level. Controlled broker outages naturally produce browser WebSocket connection errors while retrying.

Evidence:

- `test-artifacts/phase1/playback-after-handoff.jpg`: local playback following original-host departure.
- `test-artifacts/phase1/production-after-reconnect.jpg`: actual production-bundle playback after broker recovery.

Frame-drop counters and page performance APIs were unavailable through the browser inspection interface used here. CPU/GPU load, memory percentiles, decode latency, microphone end-to-end latency, real Bluetooth fidelity, long-duration thermal/battery behavior, Android, and cross-network NAT/relay behavior remain unmeasured. Those results must not be inferred from these localhost samples.

## Reproduce the local review

Run backend and frontend checks from their respective directories, prefixing commands with RTK as required by AGENTS.md:

```powershell
# backend/
rtk cargo test
rtk cargo clippy --all-targets -- -D warnings
rtk cargo fmt --check

# frontend/
rtk npx vitest run
rtk npx tsc --noEmit
rtk npm run build
```

For this review only, ports 4000 and 5173 were checked to be free before starting the existing backend and a strict-port preview. The coordinated runtime/port launcher is still Phase 3. Never stop unrelated processes to free ports.

```powershell
# backend/
rtk cargo run --bin backend

# frontend/, after build
rtk proxy node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 5173 --strictPort
```

Open three app instances, join one synthetic room with distinct nicknames, choose the same fixture, and test Play/Pause/Seek, late loading, timestamp chat, host departure, and disconnect/rejoin. Broker restart should retain each instance's selected local file but cannot preserve server RAM after process exit. Stop only the review processes when finished.

To regenerate the fixture, remove or rename the existing synthetic file deliberately first; this command does not overwrite it automatically:

```powershell
rtk proxy ffmpeg -hide_banner -loglevel error -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine=frequency=440:sample_rate=48000 -t 45 -c:v libx264 -preset veryfast -crf 28 -pix_fmt yuv420p -c:a aac -b:a 64k -af volume=0.02 -movflags +faststart test-artifacts/phase1/synthetic-720p.mp4
```

## Remaining work

Continue with Phase 2 in PROJECT_PLAN.md. In particular, validate Windows/Android native runtime behavior and actual anime codec/subtitle fixtures before promising MKV compatibility. Full embedded subtitle extraction, true audio-track switching, fingerprint wording, artwork/fonts, keyboard features, and the welcome-screen redesign remain unchecked in their respective phases.
