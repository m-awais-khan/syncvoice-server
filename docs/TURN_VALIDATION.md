# TURN and different-network gate before Phase5

Updated2026-10-25, Asia/Karachi. The user explicitly authorized free TURN setup
and this verification before Phase5. No paid plan or database is authorized.
Movies remain on each participant's device. Phase5 and Drive remain deferred.

## ExpressTURN migration, 2026-10-25

The user could not activate Cloudflare TURN without payment details and chose
ExpressTURN instead. No Cloudflare API client, renewal job or management token
was added. ExpressTURN's official free plan advertises1000GB/month with UDP and
TCP on3478. This is a provider allowance, not a perpetual availability guarantee;
free80/443 or TLS service was not established. No paid service was enabled.

The supplied relay username/password is stored only in Render's runtime ICE
configuration, not source, this document or evidence reports. The current
candidate list uses Google STUN plus `free.expressturn.com:3478` with explicit
UDP and TCP TURN URLs. Normal `SYNCVOICE_ICE_POLICY=all` continues to allow a
direct path; it does not promise that every session avoids TURN charges/usage.
Changing this server-delivered list requires leave/rejoin, not an app rebuild.
There is no assumed48-hour Cloudflare expiration or renewal API for these
ExpressTURN static credentials. If the provider revokes/expires them, replace
the runtime ICE credentials and rejoin; no automatic provider renewal exists.

Before touching the working Metered list, the first live replacement was
rejected by automatic approval review. The safer sequence was followed:

- `scripts/verify-relay-allocation.mjs` read the test ICE array from stdin and
  exercised two isolated Windows WebView2 connections through ExpressTURN, UDP
  and TCP separately. Both passed the strict selected, succeeded relay gate
  with10 received DataChannel messages in each direction. The initial UDP
  sample had an open channel with an ICE pair still `in-progress`; that failed
  the strict gate. A bounded wait for succeeded statistics was added and both
  transports then passed. Original and final reports remain in
  `test-artifacts/turn/express-allocation/` with no credentials, SDP or addresses.
- Observed double-relay RTT samples were roughly498–1809ms, not a one-way audio
  latency measurement or a low-latency guarantee. The user was told this before
  accepting the actual listening sample.
- ExpressTURN was first added alongside Metered with public policy `all`.
  Deployment `dep-dbf34ji9lscs738kqtu0` went Live; the broker welcome verified
  three ICE server entries. Metered stayed available during provider validation.
- `--isolated-express-relay` in the existing native harness filters the
  broker-delivered ICE list and forces relay **only in the owned test apps**.
  It does not modify public policy or claim to observe ordinary configuration.
  Windows/installed Android both selected succeeded relays and passed real
  two-way microphone RTP, empty-player Talk and release-to-ended capture.
  Windows sent99/phone received89 packets in its sample; phone sent294/Windows
  received275 in the reverse sample. No recording was saved.
- The user confirmed: “Both clear; delay acceptable; release mutes.” Evidence:
  `test-artifacts/turn/express-allocation/native-express-only-gate.json`.
  This is a two-device provider/listening check; current network topology was
  not independently established as different networks during this run.
- Five Node harness tests pass, including isolation of provider filtering,
  preservation of ordinary configuration, selected-pair acceptance, redaction,
  and audio/data separation. Production app source and binaries are unchanged.

After those provider/device/listening gates, ExpressTURN became the sole relay
provider in Live deployment `dep-dbf36o2vcj2c73elqi20` on the existing server
image. The final HTTPS/WSS welcome preflight passed with policy `all`, two ICE
entries, one STUN URL and two TURN URLs, no TLS URL. Ordinary users continue
entering only room code/nickname; installed apps need no update.

Final `--verify-path --real-media --reuse-installed-apk --keep-phone-awake`
passed without any RTC configuration override:

- Selected succeeded UDP pair used an ExpressTURN relay on Windows and a
  server-reflexive candidate on Android. Selected RTT samples375/459ms are
  round trips, not measured one-way voice latency. Policy `all` allows direct
  connections but this run did use TURN.
- Two-way audio RTP passed: Windows207 outbound/Android174 inbound packets;
  Android171 outbound/Windows159 inbound. Release ended both capture tracks.
- Both native engines loaded the matching real local MKV. Two-way
  Play/Pause/Seek, track menus, timestamp chat, active background/resume and
  broker reconnect with retained file passed. Current report:
  `test-artifacts/turn/express-allocation/final-default-native-gate.json`.
- Owned test apps were closed, USB stay-awake restored to0 and adb forwards
  removed. No network settings were changed during this migration.
- No application source changed, so prior application builds/tests were not
  rerun for this server configuration change. Five affected harness tests and
  Node syntax checks for changed/new harness scripts passed.

The earlier user listening acceptance covers the ExpressTURN-only native room.
The final ordinary-policy run adds packet/control evidence, not another human
audibility measurement. Current network topology was not independently
re-established as different networks; historical different-network evidence
below is for Metered. Physical/sub40ms timing, long-run stability and fresh
topology-controlled ExpressTURN acceptance remain open. No Phase5 work started.

Reference checked2026-10-25: [ExpressTURN](https://www.expressturn.com/).

## Historical Metered account and configuration

The user's TURN-specific dashboard screenshot on2026-10-25 confirms **TURN
TRIAL, 500MB, $0/month**, with3MB used and renewal shown for2026-11-25.
This supersedes the earlier generic overview's50GB display; **500MB is the
verified TURN allowance**. Metered's current pricing also describes500MB
monthly usage, counting ingress plus egress. No perpetual entitlement is
guaranteed. The earlier overview showed a $30 top-up balance and auto-reload
disabled. Leave auto-reload disabled and do not add funds, a card or paid products.

With policy all, ICE can use direct or relayed WebRTC paths. TURN carries voice
and small DataChannel messages when a relay is selected, never the local movie.
The last normal-policy device test selected a relay on one side, so that run
did consume relay traffic. If usable allowance/prepaid credit is exhausted,
Metered says relay credentials can be disabled. Direct WebRTC can still work;
networks requiring a relay lose voice connectivity. Existing playback/chat
packet routing retains its public WebSocket fallback independently of TURN.
Renewal/credit exhaustion are provider-side conditions, not a SyncVoice upgrade
or an authorized paid subscription. See current Metered pricing/terms.

Create a TURN credential named `SyncVoice` in TURN Server → Credentials.
Use the dashboard-provided TURN addresses, username and relay password. These
are separate from the provider's management API key. No management API key is
needed for the existing static ICE configuration and none belongs in the app.
If selecting expiration or usage limits, retain an allowance that covers the
bounded test and record any expiry; expired relay credentials cannot support
future sessions. Account/credential generation and private secret entry remain
with the user.

In the existing Render `syncvoice-server` service → Environment, add:

| Key | Value |
| --- | --- |
| `SYNCVOICE_ICE_SERVERS_JSON` | JSON array using the generated ICE addresses and relay credentials |
| `SYNCVOICE_ICE_POLICY` | `relay` for the initial proof; restore `all` after relay validation |

The value is the array itself, not an object containing `iceServers`. Each
`urls` value must be an array, even if the dashboard example uses a string:

```json
[
  {"urls":["stun:PROVIDER_HOST:PORT"]},
  {
    "urls":["turn:PROVIDER_HOST:PORT?transport=udp","turns:PROVIDER_HOST:TLS_PORT?transport=tcp"],
    "username":"GENERATED_RELAY_USERNAME",
    "credential":"GENERATED_RELAY_PASSWORD"
  }
]
```

Replace placeholders with the exact generated values and supported addresses;
do not guess ports or reuse these placeholders. Enter secrets privately in
Render. Do not paste them into chat, project docs, screenshots or source files.
Keep existing service settings and save/redeploy. There is no frontend rebuild
requirement for changing ICE settings: both installed apps read them from the
broker at join time. Leave and rejoin after a policy or credential change.

## Evidence layers

1. Run `rtk proxy node scripts/verify-turn-config.mjs --policy=relay`. It checks
   actual HTTPS identity and broker welcome, validates TURN configuration and
   saves only policy/server counts to `test-artifacts/turn/broker-preflight.json`.
   Success does not prove a TURN allocation or working voice.
2. Run `rtk proxy node scripts/verify-public-native.mjs RF8M60NQXJT --verify-relay --reuse-installed-apk`.
   The reuse option requires exact installed/local APK SHA256 equality. The
   test launches owned native app instances, joins an isolated public room and
   observes their real RTCPeerConnections before Join. It requires a transport's
   selected, succeeded relay candidate pair with sent and received bytes on
   both apps. A gathered/nominated but unselected candidate does not count.
3. The same native run holds each real Talk button without selecting media,
   requires outgoing audio RTP on the sender and incoming RTP on the other
   app, then verifies capture ends on release. Reports omit credentials, SDP
   and IP addresses; no audio recording is saved. Packet flow does not prove
   audibility, Bluetooth quality or physical latency.
4. Verify actual topology independently: Windows Wi-Fi, phone Wi-Fi off/mobile
   data on; USB is only test control, with no broker reverse or USB tethering.
   A relay connection between devices on the same Wi-Fi proves relay operation
   but not this different-network gate. Record the selected transport rather
   than assuming the phone's connection from its status bar.
5. Select the same authorized local episode on each device; require matching
   fingerprints. Exercise two-way Play/Pause/Seek, timestamp chat, live Talk
   while paused, mute/release, interruption/reconnect and sustained drift.
   Retain native state update age with software samples. Hearing and physical
   timing require separate observations; do not label raw JS samples as a
   physical latency measurement.
6. Restore Render policy `all`, leave/rejoin both clients, and repeat the
   essential actions/voice check. Direct-first avoids forcing relay latency
   when a direct path is available. Record the actual selected path.
   Command: `rtk proxy node scripts/verify-public-native.mjs RF8M60NQXJT --verify-path --real-media --reuse-installed-apk --listen`.
   The listening option defaults to three minutes; `--listen-seconds=600`
   gives the user a ten-minute retry (bounded to60–900seconds). It accepts the
   user's observation through the run-specific local JSON file. Optional
   `--keep-phone-awake` retains the original USB stay-awake setting and restores
   it during cleanup. No network or other phone settings are changed by it.

## Historical Metered result

- Existing broker and installed client code already supports bounded
  operator-provided TURN settings, including relay-only policy.
- Four test-harness tests pass: strict selected-relay proof, direct-first path
  checking, output redaction and audio/data counter separation. They reject
  unselected, disconnected and one-way traffic as relay acceptance.
- The first readiness request timed out. A later HTTPS identity request and
  actual public WebSocket welcome succeeded; the welcome has no TURN settings.
  The redacted preflight correctly fails `TURN is not configured on the public
  broker.` This does not establish the cause/duration of a Render cold start.
- User supplied the generated relay credential. Normalized ICE JSON was entered
  directly into Render; the credential was not saved to source or reports.
  Relay configuration deployment `dep-dbf17667bikc73bql2f0` went Live. Broker
  welcome preflight verified one STUN URL, three TURN URLs and one TLS TURN URL.
- Phone was switched from Wi-Fi/mobile-data-off to an observed CELLULAR default
  route for preparation, with original settings retained for restoration. The
  user then switched to and confirmed different Wi-Fi networks; the actual
  acceptance runs record phone Wi-Fi and Windows' active Wi-Fi adapter. Do not
  describe the final run as a mobile-data test. No broker adb reverse existed.
- The first native voice test exposed a real receive-only sender bug. Windows
  RTP reached the phone, but phone Talk after listening sent no RTP. Two new
  failing regression cases reproduced receive-only/inactive slot reuse.
  `WebRtcMesh` now uses addTrack to negotiate sending in those cases and keeps
  replaceTrack for a previously negotiated sending slot. Both final apps were
  rebuilt and the new APK installed. Frontend147/147 ordinary tests, TypeScript
  and Windows build pass. The Android compiler/APK finished; a childless RTK
  wrapper required verified scoped cleanup and returned1, not a clean CLI0.
- Actual relay-only gate **passed**: selected succeeded relay pairs with bytes
  both ways; Windows Talk168 sent/159 received and phone Talk205 sent/183
  received; release ended capture. Same real local episode, matching sampled
  fingerprints, actual two-way Play/Pause/Seek, English audio/ASS selection,
  background/resume, chat and broker reconnect passed. Immutable evidence:
  `test-artifacts/turn/relay-native-gate.json`. Pre-fix failure retained separately.
- Relay-only20second raw position samples ranged roughly165–1210ms and included
  two Android resync samples. **Do not accept low drift from that run.**
- Render normal policy `all` is now verified by actual welcome. Final successful
  configuration deployment is `dep-dbf1k6ss728c73dq0alg` on existing commit2a7632b.
  An intervening UI save left policy relay; actual preflight caught it and it
  was corrected by revealing/filling/verifying the policy field before saving.
- Normal-policy native functional checks also passed while the runner waits
  for human listening: both Talk directions, same-file actions/chat/reconnect.
  Its selected path used one relay side and one server-reflexive side, with
  roughly330–375ms pair RTT in initial samples. Ten raw position samples were
  about-83–209ms, settling near-83–0ms in the latter half, without sampled
  seeks/pauses. These are short software/native-state observations, **not a
  physical display/audio latency result or a sub40ms guarantee**.
- Normal-policy gate finished successfully. Two-way RTP counts were199/185 for
  Windows sent/phone received and175/164 for phone sent/Windows received.
  Immutable final evidence: `test-artifacts/turn/default-native-gate.json`;
  exact executable/APK hashes are included. Phone movie/ASS and Windows control
  captures were inspected. Masked Render deployment captures are retained.
- The three-minute human listening window expired without a response. Audible
  clarity/release confirmation remains pending, and must not be inferred from
  packet counters. Test-owned apps, capture and adb forward were cleaned up.
  Original phone stay-awake/mobile-data settings were restored; user-selected
  Wi-Fi was preserved. Evidence: `test-artifacts/turn/network-state.json`.
- Listening retry on2026-10-25 **passed by human observation**. In isolated room
  SV-DC1451B1, with no media selected, the user explicitly confirmed:
  "Both directions clear; release mutes". The actual normal-policy retry also
  passed real RTP249/230 Windows→phone and215/194 phone→Windows. Evidence:
  `test-artifacts/turn/listening-retry-gate.json` and `listen-SV-DC1451B1.json`.
  Runner exited0 and cleaned up owned apps/capture/forward. Cleanup verification
  confirms stay-awake restored0 and no adb forwards. Prior timeout is retained
  as historical evidence, not a current blocker.
- The bounded pre-Phase5 TURN/different-network functional gate is complete.
  Exact next action: Phase5 application controls when requested. Phase5 remains
  unstarted; physical/sub40ms latency, long-run performance and broader
  Bluetooth/device coverage remain explicit verification limits.

Official references checked2026-10-25:
[Metered pricing](https://www.metered.ca/pricing),
[Open Relay](https://www.metered.ca/tools/openrelay/),
[WebRTC TURN](https://webrtc.org/getting-started/turn-server).
