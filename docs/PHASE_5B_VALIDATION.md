# Phase5B room access and moderation

In progress2026-10-26, Asia/Karachi. Phase6 visual redesign has not started.

## Implemented contract

- Create atomically reserves an active code; a competing create gets “This room
  is already running.” Join never creates a missing room. Independent rooms
  remain isolated. The last admitted departure deletes the room and permits
  code reuse, even if approval requests are still waiting.
- Room access uses a256-bit random bearer credential scoped to the room epoch.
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

## Verification so far

- Backend30 tests pass: existing20 plus8 admission/capability tests and2 real
  WebSocket privacy/moderation tests. Backend Clippy passes with warnings denied.
- Focused frontend admission/moderation/UI, existing room/Talk controls and
  reconnect tests pass. Full-suite rerun and final native gates are in progress.
- Actual paired bundled Windows apps passed11 checks in
  `test-artifacts/phase5b/windows-native.json`: duplicate create, private waiting,
  approval, Talk/chat revoke/restore, real-MKV two-way Play/Pause/Seek, transfer,
  invite rotation, Kick, old-link rejection, deletion and code reuse. Both
  native decoders reported1918×1078 ready frames; paused positions matched in
  that bounded local run. This is not physical/sub40ms latency acceptance.
- Inspected Windows admin capture and393×852 layout preview are retained in
  `test-artifacts/phase5b/`. The layout preview is a Windows WebView viewport,
  not an Android emulator/device result. Existing visual system is retained.
- Windows development build and Android native-player APK build passed.
  Phone detected for the agreed single completed-APK install/checkpoint.
  Deployment, final Android functional flow and updated artifact hashes are
  still pending and must not be described as complete.

Exact next action: publish the tested backend-only update to the existing Free
Render service, verify its advertised access protocol and WSS behavior, install
the completed APK once, then run actual Windows/Android admission/admin plus
ordinary local-media/voice checks. Record final gates before marking5B complete.
