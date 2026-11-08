# Render free deployment

## Public server status page (2026-11-08)

The root URL serves the SyncVoice status page. It checks `/api/runtime`
on load and on Check again, showing a successful identity check, the
check time and browser request duration. HTML and JavaScript use no-store.
The original logo and licensed Onest font are bundled in `backend/assets`.
The page makes no periodic keep-alive requests.

A successful result establishes that this browser reached the connection
endpoint at that time. App admission, WebSocket signaling and voice require
their own checks. Failure to load the page can arise from hosting, routing
or the user's connection. Earlier root-404 results below are historical.

Backend tests (35), Clippy and formatting pass. Headless Edge checks pass
at desktop and mobile widths, including failed-check states and recovery.
Public publication and deployment evidence is recorded in
`docs/PRE_RELEASE_TESTING.md` and `test-artifacts/pre-release/status-page/`.

Updated2026-10-25, Asia/Karachi. The user has a Render account and switched back
to Render because Northflank requires a payment card. Free hosting only remains
the constraint. **Public broker transport verified:**
https://syncvoice-server.onrender.com. This is a backend service; `/` returns404
and `/api/runtime` returns the SyncVoice identity JSON.

On2026-10-21 (Asia/Karachi), `scripts/verify-public-server.mjs` passed HTTPS
identity/protocol, real public WSS room joins, room isolation, stable host,
targeted WebRTC signaling, metadata and action/chat fallback forwarding, disabled
Drive404, host handoff and eventual empty-room cleanup. Evidence:
`test-artifacts/public-server/live-smoke.json`. The running instance identified
itself as `9ad285dc-f607-4151-ae3d-0674496ebcc1`; this ID changes on restart.
Build logs, deployed commit and hosting region were not independently inspected.

The smoke used synthetic clients on this computer, not the phone. Initial short
leave/cleanup deadlines failed. The final message-driven test observed host
departure after10127ms and checked a fresh room session after a26second wait.
This is eventual cleanup evidence, not immediate cleanup or command latency.
The exact source of the public close delay is unisolated; no application-core
fix was inferred from it. At that2026-10-21 check the welcome had no `rtc_config`.
On2026-10-25 free TURN was configured and selected-relay/native functional gates
passed on user-confirmed different Wi-Fi networks; see docs/TURN_VALIDATION.md.
Audible voice, physical drift and long-run performance remain separate gates.

## Service settings

Phase5B update,2026-10-26: the prepared room-access server advertises
`roomAccessVersion:1`. It introduces explicit Create/Join, private admission and
server-authorized moderation. Deploy backend source and update both clients
together; restart drops all ephemeral rooms. No billing, TURN credentials,
database or video path change is needed. See docs/PHASE_5B_VALIDATION.md for
implementation policy, verification progress and limits. This paragraph records
the prepared update, not deployment acceptance.

Current relay update, 2026-10-25: ExpressTURN replaced Metered after isolated
UDP/TCP allocation and native two-way listening checks passed. Live environment
deployment `dep-dbf36o2vcj2c73elqi20` retains the existing server image and Free
plan. `SYNCVOICE_ICE_POLICY=all`; runtime `SYNCVOICE_ICE_SERVERS_JSON` contains
Google STUN and the user-supplied ExpressTURN UDP/TCP3478 credentials. Secrets
are not included here. No app rebuild or Cloudflare API/renewal implementation
was needed. Final ordinary Windows/Android voice RTP, matching local MKV,
Play/Pause/Seek, track menus, chat, background/resume and broker reconnect pass.
This supersedes the historical Metered-specific deployment below. Current
evidence, sampled RTT and remaining topology/performance limits:
`docs/TURN_VALIDATION.md`.

In the existing Render account, choose New → Web Service. Connect GitHub and grant
access only to the private `m-awais-khan/syncvoice-server` repository.

| Field | Value |
| --- | --- |
| Name | `syncvoice-server` (or another available name) |
| Branch | `main` |
| Language/runtime | Rust |
| Region | Singapore if offered on the Free plan; Frankfurt fallback |
| Root Directory | `backend` |
| Build Command | `cargo build --release --locked` |
| Start Command | `./target/release/backend` |
| Instance type | Free |
| Health Check Path | `/api/runtime` |

Root Directory is `backend`, relative to the repository root. The build and start
commands run inside it. This uses Render's native Rust runtime, with no buildpack
or Dockerfile configuration.

Add these environment variables:

```env
SYNCVOICE_BROKER_MODE=server
SYNCVOICE_BROKER_PORT=10000
SYNCVOICE_ICE_POLICY=all
RUST_LOG=info,tower_http=warn
RUSTUP_TOOLCHAIN=1.99.1
```

`RUSTUP_TOOLCHAIN` pins the compiler to the version currently installed in the
development workspace. Render officially supports this variable. The explicit
broker port matches Render's default10000; the broker also supports Render's
`PORT` when the explicit SyncVoice port is absent. It binds IPv4 interfaces in
server mode. Leave pre-deploy commands, disks, secret files, databases and paid
resources unset. `BP_CARGO_INSTALL_ARGS` was for Northflank's buildpack and is not
needed for this native build command.

Choose Free and review the cost before deploying. Render may require an account
verification/payment step; if this account asks for a card, stop and report it.
No card-free eligibility guarantee has been established from the dashboard.

## Verification after the first deploy

1. Wait for a successful build and Live status. Retain the first compiler/build
   error if it fails; do not guess or change the application to another language.
2. Copy the actual HTTPS onrender.com address. Open `/api/runtime` and verify JSON
   with service `syncvoice-broker`, protocolVersion1 and an instance UUID. An HTTP
   response alone is insufficient; a real WSS room connection must also pass.
3. Configure a real free TURN account using `SYNCVOICE_ICE_SERVERS_JSON` in runtime
   secrets. No provider API key belongs in the client or repository. The broker
   by itself does not establish voice across restrictive NATs.
4. Rebuild Windows and native Android clients with the known public default
   endpoint and relay support. Current installed binaries predate the shared
   relay configuration. Verify the phone on mobile data and Windows on Wi-Fi:
   local files, fingerprint, actions, chat, audible voice, reconnect and drift.
5. Prove TURN with relay-only policy and selected ICE candidate evidence, then
   restore `all` for direct-first low latency. No real relay/device acceptance is
   implied by uploading source or selecting the host.

The service keeps only ephemeral room/signaling state in RAM. Movies stay on the
participants' devices. Server mode defers Drive. No database is needed.

## Free-tier limits

Render documents idle spin-down after15 minutes without inbound HTTP/WebSocket
traffic and approximately one minute to wake. This is connection startup delay;
in-session command timing and physical playback drift still need measurement.
There is no always-on or production reliability claim. Normal room traffic is
allowed; do not add artificial traffic to evade free-tier policy. Restarting the
service drops ephemeral rooms, and clients must reconnect.

The Free tier includes750 instance hours per workspace/month and bandwidth/build
allowances. Without a payment method, Render documents suspending services or
builds when relevant allowances are exhausted. No paid upgrade is authorized.

Official references: [Rust deployment](https://render.com/docs/deploy-rocket-rust),
[monorepo root directory](https://render.com/docs/monorepo-support),
[Rust toolchain](https://render.com/docs/rust-toolchain),
[regions](https://render.com/docs/regions),
[free-tier limitations](https://render.com/docs/free).

The Windows executable and native Android APK have now been rebuilt with this
public default in `config/connection.json`; the phone APK was updated. Normal
users enter only room code and nickname. There is no broker-address field.
`SyncVoice.cmd` and direct Windows executable launch both use the shared server.
Explicit private/LAN/remote developer overrides remain. See `docs/RUNTIME.md`.

The actual Windows and installed Android join gate passed against the public
service with zero URL inputs, two text inputs and no adb reverse. Native playback
remains enabled on both runtime reports. Evidence and binary hashes:
`test-artifacts/public-server/native-default-gate.json`; inspected captures:
`windows-default-lobby.png` and `android-default-lobby.png` in the same folder.
Frontend140/140 ordinary tests, TypeScript/build, native8 ordinary tests,
Windows/Android Clippy and formatting pass. The optional real-media/native codec
tests were not rerun for this connection change.

Android packaging printed its completed APK path, and that exact artifact was
installed and device-verified. The RTK build wrapper remained after its child
process had exited; only that verified owned wrapper was closed afterward. Its
resulting wrapper exit1 is not recorded as a clean CLI exit or an APK build
failure. The actual APK/install/join evidence is retained above.

Readiness for this configured public endpoint permits a75second request and
retains explicit cancellation and existing retry backoff. Temporary429/502/503/
504 hosting responses retry instead of permanently rejecting the service.
Ordinary Windows startup opens its UI without waiting for hosted readiness.
Actual idle cold-start behavior has not been physically tested; no artificial
keepalive was added.

TURN fallback is now configured using generated relay credentials in the Render
runtime environment. No provider management API key is in the client/source.
Actual relay-only selected-pair/audio-RTP proof passed. Normal policy `all` was
restored and verified through a real welcome; final deployment
`dep-dbf1k6ss728c73dq0alg` is Live on the existing server image. Different-network
native Play/Pause/Seek/chat/reconnect and two-way audio RTP passed. Exact next
action: Phase5 application controls when requested. The initial listening window
expired, but the user's2026-10-25 retry confirmed clear voices in both directions
and release-to-mute without media. The bounded different-network functional gate
is complete; physical/sub40ms latency and long-run performance remain unaccepted.
Phase5 has not started and Drive remains deferred. Current evidence and limits:
docs/TURN_VALIDATION.md.
