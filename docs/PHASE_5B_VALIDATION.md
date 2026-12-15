# Phase5B room access and moderation

HANDOVER-001 update (2026-11-01): the user's later approved pre-release policy
supersedes this historical report's indefinite admin recovery rule. Local code
now requires confirmed successor selection before admin Leave/normal Windows
close, with a 30-second recovery period and earliest-admitted connected-member
succession for unexpected loss. See docs/PRE_RELEASE_TESTING.md and
docs/RUNTIME.md for verification and availability. The user subsequently
authorized the four-file publication; Render reports commit a311604 Live and
public recovery/moderation and signaling/fallback checks pass. Reports are in
test-artifacts/pre-release/handover-001. Original Phase5B evidence below
remains historical evidence for its tested version.

Functional acceptance complete2026-10-26, Asia/Karachi. Phase6 visual redesign
has not started. Physical timing and endurance are separate open gates.

## Implemented contract

- Create atomically reserves an active code; a competing create gets “This room
  is already running.” Join never creates a missing room. Independent rooms
  remain isolated. The last admitted departure deletes the room and permits
  code reuse, even if approval requests are still waiting.
- Room access uses a bearer credential made from two random UUIDs, scoped to the room epoch.
  It stays in app memory, not localStorage, URLs or broadcasts. Reconnecting
  with it preserves permissions/admin rights under a fresh transport session.
  A still-live old socket yields retryable1013 until it releases membership;
  invalid, kicked or expired credentials are rejected. App exit or intentional
  Leave forgets the credential. There are no accounts or permanent room owners.
- Private rooms accept the current invitation, or an explicit request requiring
  approval. Creators can require approval even for valid invitations. Pending
  guests receive only their request ID/deadline, with no roster, media, chat,
  voice or signaling access. Queues are16 per room,64 handshakes/waiters globally,
  expire after120seconds and are removed on cancellation/room deletion. There
  are at most32 active peers and128 issued identities per room lifetime.
- Invitations are reusable access capabilities until replaced; they never
  grant admin. Share links keep the capability in a fragment and can be pasted
  into the invitation field. OS-level automatic deep-link launching is not
  registered by this phase. If a link is invalid/revoked, clear it to request
  approval instead. Existing admitted membership survives invite replacement.
- Admin approve/decline, Talk/chat permissions, Kick, invitation replacement
  and explicit transfer use server-authorized commands. Targets include the
  exact transport session, so stale controls cannot moderate a replacement.
  Permission changes patch only the named field. Rapid Talk and Chat edits
  cannot restore one another from a delayed policy snapshot.
  The creator/admin capability is independent of the stable playback clock.
  If admin disconnects while others remain, the room keeps that capability for
  recovery; it does not elect a replacement admin. Transfer requires an explicit
  confirmation. If everyone leaves, recovery is impossible because the room is
  deleted. Transfer before intentionally leaving when ongoing moderation matters.
- Kick revokes the current membership credential and closes that transport.
  It is not an identity ban: a public-room user can enter again with a new
  identity; a private guest needs a valid invitation/new approval. Without
  accounts, persistent device or nickname bans are not claimed.
- Server fallback chat checks current permission, room/session and policy
  revision. Recipients also check permissions/revision on direct chat. Voice
  capture is released on revocation, late grants cannot unmute, and recipients
  remove forbidden streams from the audio mixer. Signaling remains available
  for synchronization DataChannels; removing Talk does not block playback.
  A permission grant never activates another microphone. Permissions take effect
  as ordered server updates reach honest clients; already-delivered audio/data
  cannot be recalled. Colluding modified recipients cannot be controlled by an
  account-free P2P room. No per-frame authorization or video relay was added.
- Protocol compatibility is advertised as `roomAccessVersion:1` in runtime
  identity. New clients reject an old server instead of pretending admission
  was enforced. Update server and both native apps together.

## Verified acceptance

- Backend30 tests pass: existing20 plus8 admission/capability tests and2 real
  WebSocket privacy/moderation tests. Backend Clippy passes with warnings denied.
- Frontend173 tests, TypeScript, native10 tests, Windows/Android Clippy and
  formatting pass. One optional frontend extraction test is skipped and one
  optional native C API test ignored. Both native development builds pass.
- Actual paired bundled Windows apps passed11 checks in
  `test-artifacts/phase5b/windows-native.json`: duplicate create, private waiting,
  approval, Talk/chat revoke/restore, real-MKV two-way Play/Pause/Seek, transfer,
  invite rotation, Kick, old-link rejection, deletion and code reuse. Both
  native decoders reported1918×1078 ready frames; paused positions matched in
  that bounded local run. This is not physical/sub40ms latency acceptance.
- Inspected Windows admin capture and393×852 layout preview are retained in
  `test-artifacts/phase5b/`. The layout preview is a Windows WebView viewport,
  not an Android emulator/device result. Existing visual system is retained.
- Final backend main4bb5d93c2da15f3fb39fc3ad4358029c57aebde5 is published. The live
  service advertises roomAccessVersion1 and passes HTTPS/WSS, independent-room,
  targeted signaling/action/chat fallback, clock handoff and deletion/reuse
  checks in test-artifacts/phase5b/public-smoke-final.json. The public explicit
  rejection/independent permission gate also passes in public-admission-close.json.
- The actual phone checkpoint exposed an admission error stuck in retries.
  Public WSS close-frame code/reason was lost (1006, empty reason, about20s),
  while the client's welcome deadline is10s. Keeping the close handshake alive
  alone did not repair it. Terminal ADMISSION_REJECTED data messages now carry
  errors before closing, including Kick. Same-membership reconnect remains
  retryable. Focused client and real socket tests cover the new contract.
- Corrected APK installed after the discovered bugs (three installs total),
  alongside the corrected Windows build. Both use the final index-DzpQc7hv.js
  bundle. APK libapp_lib.so exactly matches the built ARM64 library; proof in
  test-artifacts/phase5b/apk-library.json. Hashes are in final-artifacts.json.
- The active-Talk phone check then exposed a lost update: changing Chat while
  a Talk revocation was in flight resent the stale Talk value. Independent
  optional permission patches fix this; UI and actual socket regressions pass.
  Final backend main4bb5d93c2da15f3fb39fc3ad4358029c57aebde5 is published.
  Both earlier failures were repaired during acceptance and rechecked below.

- Actual Windows and SCV41 Android apps passed all13 checks through the public
  service in test-artifacts/phase5b/android/windows-native.json: duplicate Create,
  private pending isolation and approval, two-way no-media voice RTP/mute,
  revocation ending an active phone microphone, Talk/chat control permissions,
  local real-MKV Seek/Play/Pause, admin transfer, invitation replacement, Kick,
  revoked-link denial, empty-room deletion and code reuse. Both native players
  returned ready after Pause with1918x1078 decoded dimensions and601.184s paused
  samples (state ages55/61ms). Equal paused samples are not physical sync proof.
- Windows and actual Android admin captures were inspected. Test-owned apps and
  debugging forwards closed; phone stay-awake restored to its original0.
  cleanup.json records the final cleanup observation. No audio recording saved.

## Build artifacts

- Windows development executable SHA256:
  dcbb6f7005f6d0f0ea3eb821335b85f33f4f90f0f6ec84d1c5212af2b3c0d99d
- Installed native-player Android debug APK SHA256:
  b6df2dcc86db91133e710a6551848ca367920fec3299f6af0b2c74a3fed0e08a

## Limits and next action

The public proxy's close acknowledgement precedes origin departure. The final
cleanup check waits26seconds, matching the established20second dead-peer plus
heartbeat allowance; server RAM cleanup occurs as soon as it observes the last
departure. This is eventual public cleanup, not instantaneous UI-to-server
departure latency. Voice RTP/capture checks do not constitute a new listening
test, physical audio/display timing, controlled different-network topology or
endurance acceptance. Previous ExpressTURN listening acceptance remains in
docs/TURN_VALIDATION.md. Sub40ms latency and sustained drift remain open.

Exact next action: user reviews Create/Join/private/admin workflows, then Phase6
UI redesign when requested. No Phase6, Drive or release packaging started.
