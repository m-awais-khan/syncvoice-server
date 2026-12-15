# Render free deployment

## Idle wake incident for Render Support (2026-11-08)

Free Singapore service `srv-dbbt26lpkucs73edm4h0` at
`https://syncvoice-server.onrender.com` serves HTTPS after deploying, but
normal HTTPS requests after idle repeatedly time out. Please trace the
edge wake request and instance scheduling for `GET /api/runtime` starting
at `2026-11-08T10:24:21.036Z` (3:24:21 PM PKT). The preceding idle marker
at `10:24:20.677Z` returned HTTP 200 with edge ID `a573de152d7d2490-KHI`.

- The test used pre-overnight commit `a311604` in deployment
  `dep-dbo4fsk9v7es73e928sg` on the existing service. `/api/runtime`
  returned HTTP 200 in 251 ms at `10:04:38Z`. Render logged the start at
  `10:01:56.468Z`, readiness at `10:01:56.538Z`, and port 10000 detection
  at `10:06:58.646Z`. The broker binds to `0.0.0.0:10000` in server mode.
  The `127.0.0.1` URL in its ready line is the local probe address.
- The probe sent no service traffic during the idle interval. Render's
  standard disallow-all `/robots.txt` response confirmed spin-down.
  Four ordinary `/api/runtime` requests from `10:24:21Z` through
  `10:29:21Z` all timed out without HTTP response headers. Render logs
  and service events were empty from `10:19:30Z` through `10:29:42Z`.
  Instance metrics ended around `10:19Z`.
- The newer `c1d3190` deployment `dep-dbo3l8hsrm7s73astckg` showed the
  same pattern earlier that day. A local HTTPS request completed TLS
  and sent the request, then received zero bytes in 75 seconds. A
  browser-style request to `/` also timed out. The idle marker at
  `09:55:01Z` returned HTTP 200 with edge ID `a573b31a3d3803e8-KHI`.

Can Render confirm whether the wake request reached its scheduler, whether
an instance was assigned, and where the launch or routing stalled?
Evidence files are in `test-artifacts/pre-release/render-idle/`. Support
request is prepared here for the user to send. Recovery requires an
HTTPS response after confirmed idle with no intervening redeploy.

After the comparison, Render restored `c1d3190` in
`dep-dbo4u87f3r2c73a6djtg` at `10:32:38Z`. During that deployment the
port scan warning preceded the process launch by seven seconds. The
broker reported ready nine milliseconds after the launch log, and Render
marked it live about two seconds later.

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

Commit `c1d3190321a59d328a4de119def8c7f92977c2da` is Live in deployment
`dep-dbo3l8hsrm7s73astckg` at 2:05:02 PM PKT. Public asset-byte/header
checks and the page's actual public runtime check pass. The first attempt
failed with a port-scan timeout before the successful retry.

## Intentional Android departure publication (2026-11-08)

The user approved deploying the immediate handover fix, which replaces the
broker and clears its in-memory rooms. GitHub `main` advanced from `a311604`
to `49c9d3024a2fbb193b1bc32568707a5620e1c6e0` with an expected-head check.
The commit comparison confirmed the five tested backend files. The new
instance `ec7d2ce7-b212-47f8-9ce4-5b33e7c0d680` serves the departure route.
Public HTTPS/WSS tests passed for intentional handover, reconnect recovery,
and room cleanup. The public signaling and fallback smoke test passed.
`TEST` and `TEST1` were available after rollout. The signed ARM64 APK is ready
for the user's physical phone check.

## HANDOVER-001 publication (2026-11-01)

The user explicitly authorized publishing the four verified backend files to
the existing repository and deploying the existing Free Render service. This
resolved the earlier automatic approval rejection; no alternate upload path
was used. Commit a3116049a9c5d5a85e7710c696458f9d858caaaa advances main from
4bb5d93c2da15f3fb39fc3ad4358029c57aebde5 with an expected-head check. The compare
contains exactly backend/src/admission.rs, backend/src/state.rs,
backend/tests/admission_test.rs and backend/Cargo.toml.

Render auto-deployment dep-dbjn1j3m8hqs73fvjd4g is Live for this commit, with
Free shown in the dashboard. No secret, environment, TURN, paid-resource or
database setting changed. Public HTTPS/WSS signaling, room isolation, targeted
playback/chat fallback, local-only capability and eventual cleanup smoke checks
pass; see test-artifacts/pre-release/handover-001/public-smoke.json. Public admin
recovery/moderation verification also passes: early recovery cancels the timer,
earliest-admitted connected member succeeds after grace, pending requests and
permissions survive, late original admin cannot reclaim, explicit transfer
preserves clock host, and last departure permits fresh room reuse. Evidence:
test-artifacts/pre-release/handover-001/public.json. Initial20second test budget
for abrupt-socket-loss observation was too short for the existing heartbeat;
45second observation budget passed without backend changes. The30second recovery
period starts at server detection, not physical loss. No physical timing or
cross-network/device acceptance is inferred. A restart releases ephemeral rooms;
new clients use the existing endpoint. Exact next action: user-led testing.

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

Phase5B update,2026-10-26: the live room-access server advertises
`roomAccessVersion:1`. It introduces explicit Create/Join, private admission and
server-authorized moderation. Deploy backend source and update both clients
together; restart drops all ephemeral rooms. No billing, TURN credentials,
database or video path change is needed. See docs/PHASE_5B_VALIDATION.md for
implementation policy, evidence and limits. Final published backend main is
4bb5d93c2da15f3fb39fc3ad4358029c57aebde5. Public explicit rejection, rapid
independent permission updates and final WSS/isolation/fallback/cleanup checks
pass, as does the actual Windows/Android13-check functional gate. Reports:
test-artifacts/phase5b/public-admission-close.json, public-smoke-final.json and
android/windows-native.json. The final commit's Render deploy ID was not
independently inspected; live behavior is verified by those endpoint/device
checks. Three completed APK installs were needed after acceptance found two
bugs; routine Phase6 visual edits should use the planned live-preview workflow.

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
