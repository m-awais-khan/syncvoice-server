# Phase 3: runtime and ports

Date: 2026-10-20 (Asia/Karachi). **Phase 3 passed its runtime/ports acceptance gate.** The user chose to skip the optional manual Phase 2 smoke check and requested Phase 3. Automated verification continued. Phase 4 has not started.

## Implemented behavior

- The desktop application owns the shared Axum broker in process. Private mode binds loopback with an OS-assigned port. Explicit LAN mode binds IPv4 interfaces and advertises a selected local address with the actual port. Remote mode starts no local broker. Android remains a broker client.
- Preferred occupied ports fall back without stopping or adopting another service. Windows uses `SO_EXCLUSIVEADDRUSE`: a regression test reproduced wildcard/loopback port sharing before the fix and passes afterward. Windows unavailable/reserved preferred ports can also fall back; a failure to bind an assigned port remains an error.
- `/api/runtime` supplies a noncached service/protocol/instance identity. Native IPC supplies the owned desktop endpoint and instance. The frontend verifies identity before opening each signaling connection, cancels obsolete checks, retries network failures with the existing capped backoff, and rejects incompatible services or a changed owned instance. Identity is not authentication.
- Central endpoint resolution uses the native endpoint, explicit configuration, or a browser same-origin proxy. No port5173/1420-to4000 inference remains. HTTP and WebSocket overrides must identify the same root server.
- `scripts/start.mjs` coordinates broker, strict-port Vite, and Tauri's actual development URL. Android receives the selected reachable host and broker explicitly. Per-launch Vite identity distinguishes its owned server from unrelated listeners. Port-selection races have bounded retries.
- `SyncVoice.cmd` starts the bundled Windows development executable privately. `SyncVoice-LAN.cmd` enables deliberate LAN hosting. Multiple possible interfaces require `--host=<local-IPv4>`; the launcher lists candidates rather than choosing a virtual adapter silently.
- Startup failures clean up owned children. Managed standalone brokers receive a graceful stdin shutdown; upgraded WebSockets and ephemeral rooms are cancelled. Native app exit runs embedded broker shutdown. Process-tree fallback targets only exact owned child PIDs.
- The lobby shows the advertised phone address or private-session instructions. No playback effects, decoder, media timing, room persistence, or Phase 1 wire-protocol changes were introduced.

## Verification

| Gate | Result and evidence |
| --- | --- |
| Frontend regression suite | 118/118 tests across22 suites passed; endpoint selection, readiness limits/identity, cancellation, and signaling retry coverage added. |
| Frontend static/build | `npm run typecheck` and production Vite build passed. |
| Backend regression suite | 12/12 integration tests passed, including the reproduced Windows LAN collision, existing room races, signaling, range proxy, and owned shutdown. |
| Backend static checks | `cargo clippy --all-targets --locked -- -D warnings` and `cargo fmt --check` passed. |
| Native Windows regression/static checks | Seven ordinary library tests passed, Clippy warnings denied and formatting passed. One real-media test remains ignored by default; Phase 2 contains its explicit run. It was not rerun or counted as a new Phase 3 playback test. |
| Windows build | `npm run native:build` passed; bundled assets load at `http://tauri.localhost/`, with no Vite requirement. |
| Android build/static | `scripts/android.ps1 build -MpvProbe` and ARM64 `check -MpvProbe` passed. Latest native debug APK installed successfully on the authorized SCV41. |
| Occupied ports | Owned unrelated-service sentinels held5173,4000,1420,38471. Vite selected1421; the broker selected an assigned port; direct and proxied identity/room membership matched. Two start/stop cycles passed, with174ms and201ms shutdown observations. These are lifecycle observations, not playback latency. All unrelated listeners survived. `test-artifacts/phase3/runtime-gate.json`. |
| Actual Tauri development window | Opened on1421 while1420 was occupied, received the correct explicit broker/instance, rejected the unrelated service on4000 with a useful UI error, joined the correct broker, and left. `windows-runtime-gate.json`, `windows-runtime-lobby.png`. |
| Actual bundled Windows windows | Private and occupied-port LAN startup passed; lobby displayed the actual advertised address. A second remote-mode app joined the same room. Graceful native exit returned0, stopped owned brokers, preserved the remote host, and left the unrelated sentinel answering. Concurrent CDP test instances use isolated WebView2 profiles. `bundled-runtime-gate.json`, `bundled-lan-lobby.png`. |
| Actual Android Wi-Fi LAN | Installed bundled app at `http://tauri.localhost/` fetched the advertised broker identity, joined PHASE3-LAN with the Windows-host verifier, displayed two members, and delivered Leave Room. Host remained reachable. Broker traffic used192.168.1.7 to192.168.1.5 Wi-Fi, with no matching adb reverse; the sole added adb forward carried CDP control only and was removed. `android-runtime-gate.json`, `android-lan-room.png`. |
| Visual review | Inspected the bundled Windows LAN lobby and actual phone room screenshot. Address copy is legible and controls remain visible in these captures. Kept the existing narrow Inter font exception because DESIGN.md explicitly specifies it; no new suppression or restyling. |

All artifact names above are under `test-artifacts/phase3/`. Acceptance index and built-artifact hashes: `phase3-acceptance.json`.

The first phone LAN fetch failed transiently. The immediate rerun passed without an application/network configuration change; the cause is not established. The application has readiness retry handling, but these bounded checks do not establish long-session connection reliability. WebView2 printed a class-unregistration warning during debug exit; all three native exits returned0 and ownership/shutdown assertions passed. No firewall, permanent environment, database, signing, store, or paid-service changes were made.

## Reproduction

Use RTK as required by AGENTS.md. Run from the repository root unless a directory is specified:

```powershell
rtk proxy node scripts/verify-runtime.mjs
rtk proxy node scripts/verify-windows-runtime.mjs
# The development-window check builds a dev executable. Restore bundled assets:
# in frontend: rtk proxy npm run native:build
rtk proxy node scripts/verify-bundled-runtime.mjs
rtk proxy powershell -NoProfile -File scripts/android.ps1 build -MpvProbe
# Authorized unlocked device; replace serial/IP with current values:
rtk proxy node scripts/verify-android-runtime.mjs RF8M60NQXJT 192.168.1.5
```

Runtime instructions and configuration examples: `docs/RUNTIME.md`, `.env.runtime.example`, and `frontend/.env.example`.

## Limits and handoff

- Wi-Fi evidence proves identity and room join/leave on one local network. It does not prove WebRTC voice/media over LAN, internet/NAT/TURN behavior, physical latency/drift, or Windows/Android audio fidelity. Phase 2 media/audio evidence and its limitations remain unchanged.
- Android's development host/configuration is implemented and its CLI syntax, native build and ARM64 static gates pass. A complete phone hot-development session was not run. Plain HTTP dev origins can lack secure-context microphone APIs; the bundled app uses its trusted app origin.
- No new media was selected during this runtime-only phone check. The No Media Loaded screen is expected. Joining a room does not transfer video; each device must choose its copy.
- Builds are development artifacts. Installer packaging, signing, distributable native dependencies/licensing, and release acceptance remain Phase 7.
- **Exact next action:** stop here. When the user requests Phase 4, audit the remaining MKV cue/font extraction, subtitle lifecycle, track switching and source transitions against the approved Phase 4 checklist. Do not automatically begin that phase.
