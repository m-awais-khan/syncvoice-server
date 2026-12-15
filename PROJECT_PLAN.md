# SyncVoice — Approved implementation plan and handoff

Last updated: 2026-12-15 (Asia/Karachi)

## Start here in a future chat

Read this file, `AGENTS.md`, `PRODUCT.md`, and `DESIGN.md` before continuing. Follow the RTK instructions referenced by `AGENTS.md`. Inspect the current code before treating a checklist item as implemented.

The user approved this plan on 2026-10-18, requested this tracker before implementation, and then explicitly requested implementation of Phase 1. **Phase 1 is complete**, with automated gates and local browser review recorded below. Do not restart the scaffolding milestones or request approval again for work already authorized here.

Suggested message to resume in another chat:

> Read PROJECT_PLAN.md and the project instructions. Continue the approved plan from the first unfinished task. Keep its checklist and handoff current, preserve low-latency playback, and verify each phase before marking it complete.

This approved direction supersedes the earlier website-first scope, fixed-port assumptions, and optional-later Tauri milestone in `AGENTS.md`. Other applicable constraints continue to apply. Update the project documents during implementation to make them consistent with the approved scope.

## Progress at a glance

**Windows free-distribution release packaging (Dec 15).** The user requested
free public distribution (GitHub Releases, no Google Play or paid services),
starting with the Windows desktop app (NSIS installer + portable ZIP) and
preparing for a signed Android APK later. Updated `frontend/src-tauri/src/native_player.rs`
so Windows release builds enable native `libmpv` playback by resolving `libmpv-2.dll`
adjacent to `syncvoice.exe` (retaining `.tools` fallback for debug builds only).
Added Windows-only bundle config in `frontend/src-tauri/tauri.windows.conf.json`
(NSIS per-user LZMA installer bundling `libmpv-2.dll` and `THIRD_PARTY_NOTICES.txt`),
reproducible build script `scripts/build-windows-release.mjs` (`npm run release:windows`),
and free-distribution guide `docs/RELEASE_DISTRIBUTION.md`. Built
`release-artifacts/windows/v0.1.0/SyncVoice_0.1.0_x64-setup.exe` (38.92 MiB,
SHA-256 `47db9d1a674f1efd24c63ec8c84bec49e84a72d46ec071c882753aec45430b97`),
`SyncVoice_0.1.0_x64-portable.zip` (52.15 MiB, SHA-256
`fa73a2857ff171408995b0bee2a4a36b09e22f1ee1985f6fcedcaa6beeba3aa7`), and
`SHA256SUMS.txt`. Verified NSIS resource packaging/uninstall rules, isolated
temp-directory portable launch (`nativePlayback: true`, public Render broker
configured), backend fmt/Clippy/35 tests, frontend TypeScript/261 tests (1 optional
skip)/production build, native Windows fmt/Clippy/13 tests (1 ignored), and Android
ARM64 Clippy (both with and without `-MpvProbe`). Interactive NSIS install/open-file/exit,
GitHub Releases upload, Android release keystore/APK packaging, and Phase 7
endurance/timing gates remain open.

**Network interruption recovery (Nov 22).** The user confirmed Android recovers
after mobile data returns, but Windows stayed on a dead WebSocket. Added a
broker-advertised application ping/ack every 5 seconds, a 15-second stale-socket
detector, immediate offline/online event handling, and a visible “Reconnect now”
action. The earlier duplicate-membership race still retries with backoff. This
is a backward-compatible optional protocol capability. TypeScript, backend
formatting/check/Clippy, and Windows/Android debug builds pass; APK v2 signature
verifies. Render deployment and updated-client runtime confirmation are pending.
The first rollout built successfully but stayed in `update_in_progress` beyond
15 minutes without starting the broker; one cache-cleared retry is queued behind
it. Cancel the stalled rollout in Render to release the waiting retry. Do not
begin the recovery test until Render reports Live.
See `docs/PRE_RELEASE_TESTING.md`.

**Desktop fullscreen room exit (Nov 22).** A normal room leave now exits
fullscreen after room cleanup, restoring the Windows title bar and its close
button on the welcome screen. Admin transfer-and-leave uses the same path;
transfer-and-close remains unchanged. TypeScript and the Windows Tauri debug
build pass. The user confirms leaving a fullscreen room restored the welcome
window controls. See `docs/PRE_RELEASE_TESTING.md`.

**Android portrait fingerprint indicator (Nov 22).** The user clarified that
landscape already showed the fingerprint mark and that portrait was missing it.
The narrow transport container hid the full badge there. The correction keeps
the existing match/mismatch icon in the dock status row, strips the pill and
label, and holds it to 16px without increasing dock dimensions. TypeScript and
production frontend build pass; the ARM64 APK builds and verifies. The user
confirms the phone portrait indicator check passes. See
`docs/PRE_RELEASE_TESTING.md`.

**Compact Android landscape controls (Nov 19).** Loaded playback uses one
seek row and one button row, with horizontal scrolling where needed. The
buttons retain 48px targets and the existing video tap toggles the dock.
Native side-by-side chat reserves the smaller dock height for video sizing.
The installed emulator measured a 138.5px dock with chat closed and open,
and verified fixed video geometry when hiding and showing it, along with
horizontal swiping in chat. Frontend gates pass. Both Android APKs built.
The ARM64 native APK signature and bundled libraries verify. Exact next
action was user testing on the physical phone. User confirms the latest APK
passes this check. Landscape control-bar acceptance is complete.

**Android task removal and stale room membership (Nov 22).** The first
foreground-service build did not resolve the user's physical-phone report.
Code inspection found that the authenticated departure was dispatched only
through the service's Recents callback, while `MainActivity.onDestroy` cleared
its cached request without handing it to the still-running service. The
latest build now dispatches from both Activity destruction and the Recents
callback, deduplicates the request, and logs callback/result status without
logging room capabilities. The ARM64 native APK builds, installs on the
connected phone and verifies with APK signature v2. A controlled swipe on
the prior handoff build produced both native callbacks; Render returned HTTP
204 after retries, and the user confirmed the desktop guest disappeared.
The final APK adds deduplication for simultaneous callbacks and is installed.
The user repeated the Recents swipe on that exact build: the desktop guest
disappeared in about 2-3 seconds, and Android logged HTTP 204 after both close
callbacks. The foreground service/notification was no longer active afterward.
Guest removal after a Recents swipe is accepted on the tested phone. Admin
handover is also accepted on the user's report: swiping the phone while it is
admin transfers ownership to the desktop participant. Both Recents departure
and admin succession pass on the tested phone.

**Portrait chat toolbar spacing (Nov 15).** The horizontal tools group
inherited full width and space-between alignment from the stacked mobile
layout. Its portrait-chat override now uses content width and start
alignment. The installed emulator measured five 48px buttons with 4px
gaps and a total group width of 256px. Production build, TypeScript,
portrait tap/chat/IME and landscape/empty-chat checks passed. Evidence
and APK hashes are in `test-artifacts/pre-release/portrait-tools-spacing/`.
Both Android APKs are rebuilt and the phone APK's v2 signature verifies.
Exact next action is user installation and testing of the latest phone APK.
Physical-phone acceptance remains open.

**Mobile portrait empty-space taps (Nov 15).** Tapping the empty stage
below a loaded portrait video now toggles the playback controls. The
background shares the video's pointer hold/release policy so touch-down
does not reveal controls before the toggle. Controls and chat keep their
own interactions. All 261 frontend tests pass with one optional real-media
skip, plus TypeScript and production build. The actual emulator confirms
hide/reveal from empty space and video taps, fixed video geometry, chat/IME,
landscape and empty-room chat. The first attempt was blocked by Android's
System UI ANR dialog, then the cold-booted confirmation passed. Reports and
APK hashes are in `test-artifacts/pre-release/portrait-stage-tap/`. Both
Android APKs are built and the emulator APK is installed. The ARM64 native
phone APK passed v2 signature and bundled-library checks. Exact next action
is user installation and testing of the latest phone APK. Physical-phone
acceptance remains open.

**Recurring Render idle failure - reproduced on both revisions (Nov 8).** The current
`c1d3190` service responds after deployment but stops answering after idle.
At 2:49-2:56 PM PKT, normal HTTPS requests sent successfully but returned
zero bytes. Render's default idle `/robots.txt` response remained reachable;
the last instance metrics ended around 2:29 PM and no new startup, crash,
or service-failure event appeared. The listener/startup/shutdown/port code
is unchanged from the older revision. Temporary deployment of pre-overnight
`a311604` (`dep-dbo4fsk9v7es73e928sg`) went live at 3:01:59 PM PKT using
the existing Free/Singapore settings. `/api/runtime` returned valid JSON
in 251 ms at 3:04:38 PM. The user asked to stop and resume around 3:20 PM.
The scheduled probe was stopped before sending any post-idle request.
At 3:24:20 PM, `/robots.txt` confirmed spin-down. Four `/api/runtime`
attempts timed out over five minutes without an HTTP response, and Render
reported no startup logs or failure events through 3:29:42 PM. Instance
metrics had stopped at 3:19 PM. The old revision reproduces the failure
with the same configuration. Current main was restored at 3:32:38 PM
in `dep-dbo4u87f3r2c73a6djtg`. Warm status-page HTTP and public WSS
admission, signaling, fallback and room cleanup checks passed. Exact
next action is to request a Render wake trace using the incident details
in `docs/RENDER_DEPLOYMENT.md`. After Render investigates, repeat the
confirmed-idle HTTPS and room-entry checks. Cold-start recovery remains open.

**Android portrait video and chat.** The user requested a stable video at
the top, with chat and the keyboard sharing the remaining space.
Portrait now uses a full-width 16:9 video viewport with existing Fit/Fill/
Stretch handling. Opening chat or its keyboard keeps that viewport size.
A single horizontally scrollable control row reserves 56px beneath it
while chat is open. The native SurfaceView uses the same fixed portrait
geometry. A ready message fixes late Android safe-area initialization.
Frontend gates passed, followed by 18 affected tests after that correction.
The final emulator confirms identical video geometry with chat closed,
chat open and IME visible, keyboard text entry, and landscape/empty-chat
regressions. The x86_64 APK is installed and the signed ARM64 native APK
is ready. Evidence and hashes are in
`test-artifacts/pre-release/portrait-chat/`. Next action is user-led
testing of the phone APK. Physical native-phone acceptance remains open.

**Public server status page.** The user requested a visible check at the
existing Render root URL. The backend now serves a dark, responsive page
that verifies the app's runtime endpoint on load and on Check again,
shows the check time, and avoids claiming that a failed check proves an
internet fault. Assets are bundled and the HTML/check script use no-store.
Backend tests (35), Clippy and formatting pass. Desktop and mobile-width
browser checks pass for success, failure and retry. Commit `c1d3190` is
published to the existing server repository. The first deployment
`dep-dbo3b37f3r2c73a2q2jg` failed at 2:00:07 PM PKT after a port-scan
timeout. Render restored the prior version, which responded publicly.
The single retry `dep-dbo3l8hsrm7s73astckg` is Live for the tested commit
as of 2:05:02 PM PKT. Public HTTP checks confirm all four page/assets
match the tested source, and the HTML/script use no-store. The public
page's runtime check and desktop/mobile-width browser checks pass.
Evidence is in `test-artifacts/pre-release/status-page/` and
`docs/PRE_RELEASE_TESTING.md`. This status-page task is complete.
Next action is user-led status/app testing. The earlier idle-wake
incident was rechecked by the user on Nov 22 and passed. The recurring
idle-wake investigation is closed for this round; continue user-led
pre-release checks before deployment.

**Five-minute connection retry and countdown.** Initial room entry now
uses one five-minute deadline and shows the remaining time next to Cancel.
On Nov 8 at about 12:47 PM PKT, Render's idle `/robots.txt` marker
responded, but the public `/api/runtime` request returned zero HTTP bytes
in 310 seconds. The longer client wait is a diagnostic for this incident.
The installed emulator displayed 5:00, continued through 2:59 after the
old deadline, and timed out after 300.356 seconds. All four public
readiness attempts ended without an HTTP response. The five-minute
experiment did not restore public room access. Frontend gates passed
(258 tests, TypeScript and build), with 23 focused tests passing after
the countdown visibility adjustment. Windows rebuilt and its controlled
runtime check passed. The signed ARM64 phone APK is ready, and the final
x86_64 APK is installed in the emulator. The final emulator controlled
comparison joined in 5.666 seconds. In short desktop windows the form may
need scrolling to reach Cancel and the timer after a long retry message.
Evidence and artifact hashes are in `test-artifacts/pre-release/connect-005`
and `docs/PRE_RELEASE_TESTING.md`. Next action is to obtain a Render
wake/routing trace using the recorded request times. Public cold-start
recovery remains open.

Android unread chat dot was hidden by the narrow transport rule that hid
all spans. The rule now targets only the tool labels. The old emulator
build reproduced a hidden dot and a correct unread count with and without
video. The rebuilt emulator showed the red dot in both layouts and cleared
it after reading. Frontend tests, TypeScript and the bundled build passed.
The signed ARM64 phone APK is ready. Next action is to repeat the unread
dot check on the physical phone with and without video.

**Open issue — desktop and Android room creation time out after Render idle.**
The installed emulator reproduced the 120-second timeout. Two requests to
the configured broker returned no HTTP response before cancellation. Desktop
HTTPS and WebSocket probes also stalled after reaching Render's edge.
The same emulator retried after a controlled 503 and created a room on an
isolated local broker. The user restarted Render at 9:57 AM PKT on the
same deploy (`49c9d30`). The emulator still timed out after 120.2 seconds
and a desktop request completed TLS but received no HTTP response.
The supplied Application Logs show the original deploy and port 10000
detection, with no startup entries for the restart. Server mode binds all
interfaces, and the readiness line prints a separate local probe URL.
The user redeployed `49c9d30`; Render marked it live at 10:11 AM PKT.
The installed emulator created a public room in 2.4 seconds and the
readiness request returned HTTP 200. After the user deferred the idle test,
the same timeout recurred on both desktop and mobile. Render's sleep
marker was observed again at 10:35 AM PKT. The emulator reproduced the
120.1-second timeout and the desktop received zero HTTP bytes in 100
seconds. The same commit works after a redeploy, then the issue recurs
after idle. Render's connector shows CPU and memory samples ending at
10:29 AM PKT, no later startup entry, and no failure or suspension event
after the successful deploy. The public endpoint still times out. Next
action is to ask Render to trace wake and routing for this service using
the recorded request times. Clearing the build cache restored warm access
again, but the timeout recurred. The `49c9d30` diff leaves broker startup
and readiness unchanged, and 34 local backend tests pass. A comparison
of the two commits after idle on Render is still pending. See
`docs/PRE_RELEASE_TESTING.md`.

Android chat omits desktop keyboard hints and uses a compact single-row
heading with a 48px close target. Frontend verification passed (258 tests,
one optional real-media skip, TypeScript and production build). The emulator
APK was rebuilt and installed; the native ARM64 phone APK was rebuilt and
its signature verified. Runtime room entry timed out while waiting for the
public server, so header geometry and keyboard checks remain pending for
this update. Exact next action: retry the compact-header emulator check
when the public broker responds, then continue user visual testing.

Android chat now fills the window in an empty room. X returns to the room,
and the composer follows the visible viewport when the keyboard opens.
The installed emulator passed with the real keyboard shown, including X
returning to the room. The loaded-video layout still stacks video, dock and
chat. The signed ARM64 APK is ready. Next action: verify it on a physical
phone.

Room chat now stays open while the player or dock is used. The dock's Chat
button opens or focuses the pane. X, keyboard shortcuts and Android Back
explicitly close it. Modal command panels temporarily suspend both surfaces.
The rebuilt Windows app and Android emulator passed their playback and chat
interaction checks. The signed ARM64 APK is ready. Next action: repeat the
check on the physical phone.

Loaded rooms now place the playback bar in the same column as the video
when chat is open. The dock wraps to its available width and chat reaches
the bottom. Narrow screens stack the video and controls above chat. The
rebuilt Windows app and Android emulator passed their layout checks. The
signed ARM64 APK is ready. Next action: verify the updated native playback
layout on the physical phone.

Empty-room chat now reaches the bottom of the visible viewport. At wide
widths the compact room controls stay beside it. The shortcut hints sit in
the chat header, and clicking the composer or message area dismisses the
emoji picker while preserving the draft. The Windows app and Android
emulator passed. The signed ARM64 APK is ready. Next action: install it on
the physical phone and check the updated chat layout.

Android intentional departure now has a session-authenticated broker path.
An observed Android task close immediately elects the earliest remaining
participant, including when Android received admin through a transfer. A
network drop still uses the existing reconnect grace. Backend tests passed
for either ordering of socket close and departure request, including stale
requests after reconnection. In the private-broker test, Windows created the
room, handed admin to the Android emulator, then regained it 2.5 seconds
after the Recents swipe. Home and resume kept Android ownership. The signed
ARM64 debug APK is ready. Render is serving the five-file backend update
published as `49c9d30`. Public HTTPS/WSS verification passed for immediate
handover, reconnect recovery and last-member cleanup. `TEST` and `TEST1`
were available after rollout. Next action: install the signed APK on the
phone and repeat the Windows-to-Android transfer and Recents swipe against
the public broker.

Android admin handover passed on the emulator against the public broker.
Back opened the successor chooser, and swiping the app from Recents with
the chooser open promoted the first remaining guest about 30 seconds after
the broker detected the disconnect. The guest successfully changed a room
permission. Clients now announce the pending automatic handover and confirm
promotion. TypeScript and 255 frontend tests passed, with one optional
fixture skipped. The production frontend, Windows development executable
and signed ARM64 debug APK built successfully.
The public broker still reports `TEST` and `TEST1` occupied and has no room
deletion operation by code. Next action: install the updated ARM64 APK and
repeat Back and Recents handover with a second participant on the physical
phone.

Android room exit now handles system Back through the existing Leave flow
and disposes of the WebView when the activity is destroyed outside a
configuration change. Home/resume retained membership on the emulator.
Back closed Chat before leaving, and the same room code could be recreated
on the public broker after Back and after a Recents swipe. TypeScript,
254 frontend tests (one optional fixture skipped), and both Android builds
passed. The signed ARM64 update is ready. Next action: the user installs
it and repeats the close-and-recreate check on their phone.

Empty rooms now use a compact bottom row with room code/copy, mic-only Talk,
Chat, Participants, and Leave. Selecting a video restores the playback bar.
The central video picker remains accessible above the row. TypeScript and
254 frontend tests passed with one optional fixture skip. Windows and the
installed Android emulator build passed. On the emulator, the 56 px row
keeps 48 px touch targets and clears the Android gesture indicator.
The signed native ARM64 APK is ready for the next physical-phone update.
Next action: continue routine UI checks on the installed emulator build.

Android automatic rotation passed on the physical phone with native video.
The user confirmed all four poses and correct picture orientation. At the
user's request, Fullscreen replaces Rotate in the bottom bar and the manual
orientation override has been removed. Android fullUser follows system
Auto-rotate and respects the rotation lock.
Both Android builds passed. Medium Phone verified the bottom-bar Fullscreen
control, status-bar hide and restore, all four sensor orientations while
fullscreen, and system rotation lock. The installed ARM64 APK matched the
signed build. Physical phone checks confirmed both system bars hide and
return with Fullscreen and the native video remains visible. The temporary
USB screen-awake preference was restored.
Exact next action: continue one-item-at-a-time testing on the installed build.

WELCOME-002 is fixed and verified on the installed physical-phone APK.
The native overlay revision accidentally made welcome transparent, exposing
the white WebView backing. Transparency is now limited to loaded native video.
Fresh-launch welcome, room entry, empty room and returned welcome measured
opaque RGB(8,8,10); loaded native video remained visible. Windows welcome/entry
also passed. All 254 frontend tests (one optional skip), TypeScript, production
build and Windows/ARM64 builds passed. The phone install stalled; the user's
explicitly approved restart recovered it, and the installed hash matches the
corrected native artifact (5a55337b...). The original screen-awake preference
was restored. Exact next action: continue the user's one-item-at-a-time manual
testing with this installed build. No release or broader UI acceptance added.

The physical-phone native media correction is complete at the tested scope.
The approved FMAB episode exposed three audio and five ASS subtitle tracks;
English audio/subtitles were selected, subtitles were visible, and the user
confirmed clear dialogue. Real follower RTT/drift updated against an isolated
Windows native peer over the public broker; unavailable measurements use a
dash and the reference peer is labelled Clock host. The Rotate button works
in both directions. An initially cropped paused frame was corrected by
synchronizing native buffer dimensions, then final landscape/restored frames
were inspected. Native single-tap controls, idle hide and Fit/Fill/Stretch
passed on the phone. The final installed APK hash matches the named native
artifact. Frontend tests passed 254 with one optional skip; native tests passed
12 with one ignored; TypeScript, Windows/Android Clippy, formatting and builds
passed. The temporary phone screen-awake preference was restored.
Exact next action: continue the user's one-item-at-a-time physical-phone
testing with this installed native build; report the next observed issue.
This round does not add long-session, physical-latency or release acceptance.

Android WebView playback has device-local Fit, Fill and Stretch options
under the player menu. Fit remains the default and preserves the source
aspect ratio. Real-touch checks on Medium Phone passed all three modes in
portrait and landscape. The signed x86_64 APK is installed. Exact next
action: open Commands and settings → Video size with a video loaded.

Android WebView playback now uses a translucent control overlay with stable
video bounds. Double taps seek, play or pause without revealing a hidden
bar. Medium Phone passed real-touch checks in portrait and landscape, and
the updated x86_64 APK is installed. Exact next action: tap the video to
show or hide controls and double-tap a side or the center to check playback.

Single-tap show and hide is verified for loaded Android WebView video on
Medium Phone while paused and playing. Double-tap seeking and idle hide
also passed. The verified APK is installed. Exact next action: open
SyncVoice-Controls-Test.mp4 and tap the video area once to hide the bar
and once more to bring it back.

Android WebView playback centers the frame above visible controls and in the
full viewing area when they hide. Medium Phone portrait checks confirmed
idle hide while playing, tap to reveal without pausing, and a second idle
hide. The verified x86_64 APK is installed and the 40-second controls test
clip is in Downloads. The native playback strip remains persistent.
Exact next action: open SyncVoice-Controls-Test.mp4 on Medium Phone, press
Play, then tap the viewing area after the controls hide.

Room-code copy confirmation now appears immediately after the clipboard write
and clears with the checkmark after two seconds. Windows and Medium Phone
runtime checks passed without opening Participants and confirmed no delayed
message when opening it later. Windows also passed with a native video loaded.
The updated emulator APK is installed. Exact next action: continue manual
testing with the rebuilt Windows app or the updated Medium Phone app.

Android toolbar panels now close on a second tap of their control. The
rebuilt APK is installed on Medium Phone. Real emulator taps verified
subtitles, audio, local media, participants, and the commands menu close
and reopen on successive taps. Chat closed on a second tap with the keyboard
dismissed. Exact next action: continue manual testing on Medium Phone.

Android scroll stretching was fixed in the previous emulator APK. The rebuilt
x86_64 package was installed over the existing app on Medium Phone. Real
touch swipes moved the welcome form normally and held it still at both ends.
The prior ARM64 APK was preserved.

The latest pre-release APK was installed on **Medium_Phone_API_37.0**
(`emulator-5554`) with app data retained. Its debug signature and x86_64
ABI were verified, and the SyncVoice activity launched and was confirmed
in the foreground. Exact next action: follow the manual emulator checklist
in `docs/PRE_RELEASE_TESTING.md`.

Room dialogs center over the clear player. Dock and pointer menus keep their
anchors and use the same clear dismissal layer. The rebuilt Windows app
verified exact RGB matches at sampled points outside subtitles, audio,
participants, settings, command search and the dock menu. Native-stage
dismissal and continued playback in the same session passed. TypeScript,
251 frontend tests with one optional skip, 12 Windows native tests with one
ignored, Clippy, formatting, and the Windows and Android ARM64 builds passed.
The Android APK was built without a phone runtime check. Exact next action:
reopen the Windows app, play a local video and open Subtitle Tracks.

The Commands and settings menu now opens 8 px above the transport dock.
Windows runtime verified the alignment at 1280 × 800 and after resizing the
open menu to 820 × 500, including after loading native media. The short menu
scrolls and End reaches its last item. Stage right-click remains pointer
positioned and Escape restores button focus. TypeScript and Windows build
passed, with 251 frontend tests passed and one optional skip. Exact next
action: reopen the Windows app and click Commands and settings in a room.

Chat now stops above the full measured control bar, including when it wraps.
The rebuilt Windows app passed at 1280 and 820 pixels wide and while resizing
with chat open. All dock buttons stayed below chat, and the native fixture
continued in the same playback session. TypeScript, 250 frontend tests with one
optional skip, and both Windows and Android emulator builds passed.
The Android emulator passed in portrait and landscape with the keyboard
dismissed. The keyboard did not open in the emulator check. The previous native
phone APK was preserved. Exact next action: reopen the Windows app and try
opening chat in a room with video loaded.

Responsive chat video verified on Windows. Chat places the intact frame to
the left on wide screens and above the pane on narrow screens. Final Windows
runtime captured the native stage at 1280 → 860 → 1280 pixels wide. The same
playback session advanced across both changes, and clicking the visible native
stage still closed chat. Frontend 250 tests with one optional skip, TypeScript,
Windows build, 12 native tests with one ignored, Clippy and formatting passed.
The x86_64 Android emulator passed the portrait and landscape WebView layouts
with a local fixture. The ARM64 native APK built; its runtime remains untested
on a phone. Exact next action: reopen the Windows app, play a local video,
then open and close chat to check both sizes in normal use.

Windows stage focus fix verified. Clicking the player clears transport focus so
Space returns to playback. In the Windows app, OS-injected clicks cleared focus
for all 16 enabled controls with a native fixture loaded. Space started and
paused playback without toggling mute, and activated a button while it still
had focus. The empty-stage case and Windows chat/menu regressions passed.
TypeScript, 250 frontend tests (one optional media skip), 11 Windows native tests
(one ignored), Clippy, formatting, and Windows and Android x86_64 builds passed.
No Android runtime check. Exact next action: open the rebuilt Windows app, load
a local video, click Volume, click the video, then press Space. See
`docs/PRE_RELEASE_TESTING.md` for evidence and scope.

CHROME-001 complete at requested Windows scope: outside chat clicks dismiss
without activating underlying controls and preserve the draft; dock context
menus are suppressed; actual menu dimensions/padding bound placement at every
edge. Short menus scroll internally, and open menus reclamp after resizing.
250 full frontend tests/1 optional skip,27 affected tests, TypeScript and both
final native builds pass. Windows runtime at1280x800 and734x477 passes (short
sizes are WebView emulation, not native-window resize). Emulator pointer/menu
geometry checks pass in portrait/landscape. Clean portrait/chat/menu and
landscape-menu captures supplement Windows; distorted landscape-chat compositor
capture is excluded from visual acceptance. No fresh physical/keyboard-visible/
media/audio/timing acceptance. Scoped review disposition ship for Windows,
no material fixes (docs/CHROME_001_REVIEW.md). Windows reopened; owned emulator
stopped after settings restoration. Durable docs are aligned; exact hashes
and scopes are recorded in test-artifacts/pre-release/chrome-001/verification.json.
Exact next action: user retries outside-chat clicks, dock right-click and
bottom-edge menu behavior, then reports the next issue. Phone unchanged;
no protocol/server/database/Phase7 work.

CHAT-004 complete at the scoped Windows/emulator reaction UI: compact message
reactions to one emoji/count and a +N overflow
action. Hover exposes reactor names; overflow opens a bounded complete list.
247 full frontend tests/1 optional skip, final42 affected tests and TypeScript
pass. Final Windows runtime with20 admitted synthetic reactors passes at
wide/narrow widths; both final builds pass. Emulator portrait and landscape
20-reaction cases and48px targets pass within a partially completed run.
The separate focused fontscale1.3 run passes with20 displayed reactions and48px
targets. The earlier multi-scope run remains incomplete because of its later
fixture-count wait; its successful portrait/landscape cases are scoped evidence,
not a full-run pass. Fresh scoped review disposition ship/no material fixes
(docs/CHAT_004_REVIEW.md). Preserve
single-badge quick reactions, permissions, chat unread/latest and ephemeral state.
Windows reopened; owned emulator stopped after settings restoration. Durable
documentation is aligned; exact hashes/scopes are recorded in
test-artifacts/pre-release/chat-004/verification.json. Exact next action: user
tests compact reactions, names and full-list behavior and reports the next issue.
The new keyboard-visible emulator gate is unaccepted (native tap did not summon
IME), not a claimed regression. No physical phone install/media/audio/timing/
endurance/capacity or release acceptance. No protocol/server/database/Phase7 work.

CHAT-003 complete at Windows and emulator UI scope: chat suppresses player/edit
context menus while retaining the main player menu. Added room-scoped unread
incoming-message counts, a closed
Chat red dot and an open-panel latest/new-messages jump action when reading
history. Latest-visible incoming messages keep normal autoscroll; reactions and
own messages do not count as unread. 245 full frontend tests/1 optional skip,
including 40 affected tests, TypeScript and both builds pass. Actual paired
Windows context suppression,
main-menu retention, history-preserving new-message counts, latest jump, closed
Chat dot and read clearing pass; wide/narrow captures inspected. Final
paired Windows also confirms focus returns to the composer after latest jump.
Emulator portrait/landscape/fontscale1.3 unread/jump/dot/read clearing pass with
48px targets and no overflow; portrait native keyboard bounds pass. History
layout captures settle IME dismissal before inspection. Scoped review disposition
ship with no material fixes (docs/CHAT_003_REVIEW.md). Windows reopened; owned
hidden emulator stopped after restoring settings. Durable documentation is
aligned; hashes and final results are recorded in
test-artifacts/pre-release/chat-003/verification.json.
Exact next action: user retries chat context/unread/latest behavior and reports
the next issue. No physical phone install/media/audio/timing/endurance or
landscape-keyboard acceptance. No protocol/server/database/Phase7 changes.

CHAT-002 complete at Windows and emulator UI scope: hover/focus reveals only the
smile trigger. One click-controlled picker provides24horizontally scrollable
emoji and fixed Reply; outside input, conversation scroll, blur and teardown
dismiss it. Keyboard/window resize reanchors it, avoiding premature Android IME
dismissal. Compact24px reaction badges straddle the bubble edge12px each side
with48px targets. Quoted replies smoothly center/highlight the original for1.6s
without reactions, respecting reduced motion.240fullfrontend tests/1optional
skip, final18UI tests, TypeScript and both final builds pass. Actual paired
Windows direct/fallback chat, real horizontal wheel, dismissal, overlap and
offscreen history navigation pass. Actual Android emulator portrait/landscape/
fontscale1.3/actions/keyboard bounds pass with48px targets and no overflow.
Cold-boot/native-input harness interruptions are recorded separately; no failed
capture is accepted. All twelve final captures passed scoped review, disposition
ship with no material fixes (docs/CHAT_002_REVIEW.md). Windows reopened; hidden
test emulator stopped after restoring settings. Durable docs and exact build
hashes are aligned in test-artifacts/pre-release/chat-002/verification.json.
Exact next action: user retries chat interactions and reports the next finding.
Physical phone unchanged; emulator rail movement is not physical swipe/audio/
native-media/timing acceptance. No protocol/deployment/Phase7 work.

CHAT-001 complete at Windows and emulator UI scope: compact own/right and
remote/left bubbles,24emoji composer, double-click/explicit replies with quoted
references, hover/keyboard/touch reaction actions and shared reaction add/remove.
Ctrl+Shift+M toggles chat, Esc dismisses choices then chat, Enter sends and
Shift+Enter adds a newline. Fixed the older App dialog gate blocking chat Enter.
Existing CHAT_MSG permission/session validation covers replies/reactions without
a broker deployment; chat stays ephemeral and bounded, with no history fetch.
Full238frontend tests/1optional skip, TypeScript and final Windows/Android x86_64
builds pass; final16affected UI tests pass. Paired Windows real DataChannel and
targeted WebSocket fallback checks pass. Android emulator/public synthetic-peer
actions, portrait/landscape, fontscale1.3 and keyboard bounds pass. Canonical
activity now leaves IME insets to the existing viewport bridge, fixing competing
platform pan while preserving native surface reservation. Final48x48minimum
targets,8px quick-action gaps, no overflow and24CSSpx safe-top pass. Captures use
actual WebView compositor pixels, excluding OS bars/IME. Both review fixes were
resolved; scored disposition ship (docs/CHAT_001_REVIEW.md). Evidence lives under
test-artifacts/pre-release/chat-001. Updated Windows app reopened; durable UI
documents aligned. Exact next action: user tests the updated chat and reports
the next pre-release finding. Physical phone unchanged; no new physical/native
media, audibility or timing acceptance. No Phase7 work.

MIC-001 complete at Windows scope: remote muted badges follow reported capture
state, not silence. Existing session-validated readiness packets carry optional
micMuted; Talk transitions publish immediately with periodic/channel-open refresh.
Open mic keeps the current unbadged avatar; missing/stale reports remain unknown.
Nickname hover, informational avatars and speaking halos remain.34affected and
231fullfrontend tests pass/1optional skip; TypeScript and Windows build pass.
Two actual Windows apps verify both directions with synthetic capture, real local
WebRTC and targeted WebSocket fallback after closing DataChannels; wide/narrow
captures reviewed. Scoped disposition ship (docs/MIC_001_REVIEW.md). Evidence:
test-artifacts/pre-release/mic-001. Updated Windows app reopened. No physical
audio, current Android APK/device, public-network or latency acceptance is inferred.
Both clients need this update to report mic state; no broker deployment needed.
Exact next action: user retries remote mic badges and continues one-by-one testing.
No Phase7 work.

RANGE-001 complete at Windows scope: playback/volume values have a filled amber
rail and contrasting remainder. Seeking is gray and disabled without selected
media/positive finite duration, or on playback error; guarded handlers cannot
request sync when unavailable. Full228frontend tests/1optional skip,12affected,
TypeScript and Windows native build pass. Actual Windows empty-click/no playback
packet/no popup, loaded native fixture seeking, volume/mute fill and wide/narrow
captures pass; scoped review disposition ship (docs/RANGE_001_REVIEW.md).
PRODUCT/DESIGN/sidecar/surface reviewed and verification recorded under
test-artifacts/pre-release/range-001. Updated Windows app reopened. Narrow
Windows preview is not Android/coarse acceptance; existing48px coarse seek CSS
is preserved and no phone APK was installed. Exact next action: user retries
progress/volume and continues one-by-one testing. No backend/Phase7 work.

DOCK-001 complete for Windows and emulator UI: user requested consolidating room/header/voice actions into the
bottom playback bar and using horizontal room to reclaim video area. Preserve
original identity, all commands, truthful status, copy/approval feedback, Talk
safety, admin handover and stable native geometry. Replace separate header,
floating avatars and duplicate Chat with one responsive dock; reduce the native
reservation by logical-width tiers, never by idle state. Layout assessment and
scoped mechanical scan complete (no findings). Full225frontend tests/1optional
skip,28affected,TypeScript,native11pass/1ignored,Clippy/fmt and final builds pass.
Actual Windows real-MKV112CSSpx strip,Play/Pause/Seek and menu restore pass;
emulator functional portrait/landscape/fontscale1.3/keyboard checks pass. Settled
recaptures resolved the screenshot gate. Review's sole material fix enlarges
coarse seek to48px with6px visible track and Android136/184/232logical strip
tiers; final builds pass, Windows reconfirmed/reopened. Final emulator ranges
measure48px with nooverflow; scored review disposition ship
(docs/DOCK_001_REVIEW.md). Landscape image is the actual emulator WebView
compositor, excluding stale headless whole-display frames/system bars.
Live-rotation compositor and physical-phone native layout remain unaccepted.
PRODUCT/DESIGN/sidecar/surface and verification record are aligned. Exact next
action: user retries the compact dock and continues one-by-one testing.
No protocol/deployment/Phase7 work.

HANDOVER-001 local Windows verification complete: admin Leave/normal close asks
for a connected successor, waits for server confirmation and supports Cancel.
Unexpected loss gets 30 seconds after server detection, then the earliest-
admitted connected member succeeds; late return cannot reclaim ownership.
Backend 33 tests, Clippy/formatting, frontend 225 passed/1 optional skip before
the final notice correction, final 35 affected tests, TypeScript, native 10
passed/1 ignored and final Windows build pass. Three actual Windows apps verify
Cancel, Transfer & Leave, Transfer & close, forced-close recovery (29.807 seconds
observed after UI loss detection) and last-member exit; report and six captures
are in test-artifacts/pre-release/handover-001/windows. Backend tests cover
reconnect cancellation, admission order, disconnected exclusion, no reclaim,
pending requests/permissions and room reuse. Queued notices no longer cover
dialog close buttons. Fresh scoped review disposition: ship
(docs/HANDOVER_001_REVIEW.md); PRODUCT/DESIGN/sidecar/surface alignment verified.
Android x86_64 compilation produced an emulator APK; no device acceptance is
inferred. Updated Windows app reopened. The user explicitly authorized publishing
the four verified backend files and deploying the existing Free Render service.
Atomic GitHub commit a3116049a9c5d5a85e7710c696458f9d858caaaa contains exactly those
four modifications; main advanced with an expected-head check. Render auto-deploy
dep-dbjn1j3m8hqs73fvjd4g is Live for that commit on Free; locked Linux release
build succeeded. Public WSS recovery/moderation and signaling/fallback smoke
checks pass (public.json and public-smoke.json in the handover artifact folder).
Public succession observed29.900seconds after the client received server loss
state; early recovery cancels the old timer, late return cannot reclaim, pending
requests/permissions survive, and explicit transfer/room cleanup pass. Initial
test's20second disconnect-detection budget was shorter than the existing
heartbeat/proxy observation window; corrected to45seconds without application
changes. Exact next action: user retries admin Leave/window-close and continues
one-by-one testing. No remaining blocker for HANDOVER-001; no Phase7 work.

JOIN-001 Windows checks complete: a valid invitation previously overrode a different typed room
code, sending admission/approval to the link's room. Reject conflicting entries
before any join request; preserve invitation-only entry when Room Code is empty,
matching code/link entry, and normal server Room not found handling.
Two mismatch regressions reproduce the old override;34affected and219fullfrontend
tests pass (1optional skip), TypeScript and final Windows build pass. Actual two
Windows clients verify zero join sockets/admin requests for mismatches with both
approval checkbox states, normal missing-room rejection, correction/approval and
invitation-only entry. Final hash matches report. Fresh scoped review disposition
ship (docs/JOIN_001_REVIEW.md); PRODUCT/DESIGN/sidecar/surface alignment verified
and updated Windows app reopened. Exact next action: user retries private-room
entry and continues one-by-one testing. No blocker remains. No backend
protocol/Phase7 change or Android acceptance is inferred.

NOTIFY-001 Windows checks complete: admin-only pending-approval dot on the participant button;
permission notices must update on both disable and enable and sit near that
upper-right action. Existing policy handling emits only disabled transitions.
Preserve dismissibility, session isolation, native geometry and authorization.
Five new regressions fail before the change;32affected and216fullfrontend tests
pass (1optional skip), TypeScript/final Windows build and real Windows approval/
permission/native-short-viewport checks pass. Fresh scoped review disposition
ship (docs/NOTIFY_001_REVIEW.md), DESIGN/sidecar/surface alignment verified and
updated app reopened. Exact next action: user retries approval/permission
notifications and continues one-by-one testing. No blocker remains for this fix.
No Phase7 or database work.

AUTOFILL-001 Windows checks complete: selecting saved welcome-form information paints the
nickname field pale instead of the app's dark input treatment. Preserve saved
information support, text editing, focus and existing layout. Isolated Windows
Chromium autofill state reproduces pale232/240/254fill and black text. Scoped
input autofill paint now uses the existing dark fill, ivory text and amber caret;
no autocomplete disable or transition-delay hack.16affected tests, TypeScript,
Windows build and controlled Chromium autofill/focus/editing runtime checks
pass; final artifact hash matches report. Scoped review disposition ship
(docs/AUTOFILL_001_REVIEW.md) and updated Windows app reopened. Exact next
action: user retries saved-info selection and continues one-by-one testing.
DESIGN/sidecar/surface alignment verified. No blocker; no Phase7 or media changes;
no real saved-profile selection or Android acceptance is inferred.

ADMIN-001 Windows checks complete: user requests clearer Talk/Chat permission ticks, clickable
moderation buttons and a distinct admin-transfer confirmation. Preserve native
checkbox semantics, room/admin protocol and INVITE-001 popup behavior. Use
48px bordered permission controls and moderation buttons; inline named transfer
confirmation with Confirm/Cancel and safe focus. Two new behavioral regressions
fail before the change;14affected and211fullfrontend tests pass (1optional
skip), TypeScript passes. Runtime caught an older44px fieldset-label rule;
scoped specificity corrected it to48px. Two real Windows clients now pass
permission click/keyboard round trips, Confirm/Cancel focus, actual transfer/
removal and four viewport checks. Final visual correction themes unchecked
native checks for the dark panel. Final Windows build/runtime confirmation pass;
executable hash matches final nine captures/report. Fresh scoped review
disposition ship (docs/ADMIN_001_REVIEW.md); DESIGN/sidecar/surface alignment
verified and updated app reopened. Exact next action: user retries these
controls and continues one-by-one testing. No blocker; no Phase7 work.

INVITE-001 Windows checks complete: user requests visible Copy invitation feedback and a centered
participant popup with a blurred, lighter backdrop and clear close button,
retaining outside-click dismissal. Source confirms success is detached from the
button, the shade is90% opaque and top-aligned. Preserve room/admin semantics,
native geometry and unrelated overlay layouts. Scoped feedback/blur/centering
implemented;16initial affected tests and208fullfrontend tests pass (1optional
skip), TypeScript and first Windows build pass. Native geometry/copy gates pass;
outside dismissal exposed focus restoration while the shell is still inert.
A failing regression reproduces it; cleanup now retries focus after inert clears
without stealing focus from a replacement panel. Final20affected tests,
TypeScript, Windows build and actual Windows copy/geometry/dismissal/focus/long-
content scroll gate pass; executable hash matches runtime evidence. Final full
frontend suite209passed/1optional skip. Fresh scoped review disposition ship
(docs/INVITE_001_REVIEW.md); DESIGN/sidecar/surface alignment verified and
updated Windows app reopened. Exact next action: user retries the invitation
popup and continues one-by-one testing. No blocker remains for this fix.
No Phase7 or Android acceptance is inferred.

COPY-001 Windows verification complete: room-code tick was derived from a
never-expiring global notice, causing false initial and stuck confirmation.
Four of five new regressions fail on the old code. Header-local confirmation
now follows successful current-copy completion, resets after two seconds and
on room/session change/unmount, rearms for repeats and ignores stale attempts.
Button/keyboard/menu retain the shared command.13focused tests, fullfrontend
204passed/1optional skip, TypeScript, Windows build and actual Windows clipboard
write/reset/keyboard/repeat/new-room/injected-failure checks pass. Runtime hash
matches the rebuilt executable. Fresh scoped review disposition ship
(docs/COPY_001_REVIEW.md). DESIGN/sidecar/surface alignment verified and updated
Windows app reopened. Exact next action: user retries copying and reports the next finding.
No Android/media/protocol acceptance or Phase7 work is inferred.

Completed WELCOME-002 at verified Windows scope: user reported a stale Join error after switching to Create
and explicitly changed slideshow behavior: continue throughout welcome/form/
connection interaction, stop only on manual Pause while welcome remains open.
Clear local/server feedback on intent changes and Back; use one owned Web Worker
clock with a bounded timer fallback, dispose on welcome teardown. Remove earlier
hover/focus/form/visibility/reduced-motion/manual-choice pause rules; reduced
motion retains near-instant transitions. Fullfrontend199passed/1optional skip,
TypeScript, Windows build and actual private-broker Windows error-switch,
dedicated-worker, interaction/server-wait, Pause/Resume and teardown gate pass.
PRODUCT/DESIGN/sidecar/surface alignment verified; fresh scoped review disposition
ship (docs/WELCOME_002_REVIEW.md). Exact next action: user retries the updated
app's intent switching and photo rotation, then reports the next finding. No Android
or hard real-time background cadence acceptance. No Phase7/database/protocol work.

Completed LAYOUT-001 at Windows entry-layout scope: image displacement reproduced when entry disclosures expand
and outer page scrolls. Entry-only desktop layout now keeps artwork/brand stable
with independently scrollable form and short-height image fitting; landing and
mobile flow preserved.12focused tests, TypeScript, final Windows build and actual
collapsed/expanded/scrolled geometry checks pass. ArtworkY98px stays unchanged
at1280x800 and1024x600; width/height stable, focus clearance and form scrolling
pass; narrow preview keeps page scrolling. Fresh scoped review disposition
ship (docs/LAYOUT_001_REVIEW.md); DESIGN/sidecar/surface aligned and verified.
Exact next action: user retries the updated Windows app. No Android device/media acceptance
inferred. Phase7 remains unstarted.

Completed CONNECT-002 at controlled Windows scope: user requested offline-only internet messaging. Failed
readiness plus offline device hint now yields qualified offline guidance;
server responses/unknown errors do not assert no internet.46affected tests
and TypeScript pass. User closed the locked executable; Windows rebuild and
both controlled offline/server runtime checks pass, including recovery, trusted
Cancel, form retention and terminal errors. Fresh scoped review disposition
ship (docs/CONNECT_002_REVIEW.md); PRODUCT/DESIGN/sidecar/surface aligned and
verified. Updated app reopened; exact next action: user continues testing. No network
adapters/hosting plans changed; no physical offline/Android acceptance claimed.

Active CONNECT-001: user reported a red connection error during Render wake-up.
Revised initial connection to show neutral waiting/cancel, bounded120second
startup retries, and retryable loading HTML only for configured public host.
Identity/admission/reconnect boundaries preserved. TypeScript, Windows build
and fullfrontend193tests pass (1optional skipped). Actual Windows simulated
delay/recovery/trusted Cancel/terminal-error gate and fresh scoped review pass;
PRODUCT/DESIGN/sidecar/surface records aligned and verified. Exact next action: user retries the updated
Windows app, then reports the next finding. This is not live Render cold-start
or Android acceptance. No hosting payment/deployment or Phase7 work.

Active2026-11-01: **User-led testing and revisions before release.** The user
will check behavior one item at a time. Implement each reported correction or
requested change, verify its affected behavior and record the outcome in
docs/PRE_RELEASE_TESTING.md and this tracker. Preserve completed reliability,
room/media/voice behavior and low-latency priorities. Phase7 remains unstarted;
do not advance automatically. TEST-001 desktop setup is ready: a new
SyncVoice-Test.cmd helper opened three independent native Windows clients using
the public service and separate WebView2 profiles. Syntax/invalid-count/actual
three-client startup checks pass. ART-001 is complete: three original movie/
anime scenes replace the user-rejected river image, retaining the layout/logo.
8second welcome-only rotation has pause/manual/reduced-motion controls. Eight
focused tests, TypeScript, final Windows/x86 UI builds, provenance scan and
actual Windows/Android emulator checks pass. Reviewer touch-width fix resolved
with48x48targets; DESIGN/sidecar verified. Reports: docs/ART_001_REVIEW.md and
test-artifacts/pre-release/art-001/. No phone install or new media acceptance.
Exact next action: user reviews the updated artwork, then continues desktop
Create/Join/Play/Pause/Seek/chat testing one item at a time. Manual voice and
different-network results remain pending. Phase7/Drive remain deferred.

ROT-001 fixed and Windows-verified: user clarified welcome-image Pause/Resume.
New retained-hover/focus regression failed before the fix; explicit Resume now
clears those existing blockers. Nine focused tests, TypeScript, Windows build
and actual retained-hover/focus mouse+Space checks pass. Fresh scoped reviewer
disposition ship: docs/ROT_001_REVIEW.md. Corrected app opened for the user;
DESIGN/sidecar/surface behavior records aligned and verified. Exact next action: user retries welcome
Pause/Resume, then reports the next finding. Room video was unchanged; no new
Android APK, media, audio or different-network acceptance is inferred.

Completed2026-11-01: **Phase6 welcome/theater UI and its applicable gates pass.**
Original logo preserved; bundled original landscape/Onest, progressive Create/
Join, responsive theater/chat, safe areas, focus/keyboard and interaction-aware
auto-hide implemented. Native controls remain persistent to protect libmpv
geometry. The reviewer scored all four material fixes resolved: actual Android
IME overlap, dark system icons, dim chat text and stale design/product docs.
Final frontend182passed/1optional skipped, backend30, native10passed/1ignored,
TypeScript, Windows/ARM64 Clippy, formatting and Windows/x86 UI/ARM64 native
builds pass. Bounded Windows and actual API37/x86_64 emulator review pass;
matched20second Windows native comparison shows no material short-run regression.
Evidence: docs/PHASE_6_VALIDATION.md, docs/PHASE_6_REVIEW.md and
test-artifacts/phase6/. No Phase6 physical-phone installation/audio acceptance
was performed. Exact next action: user reviews the updated welcome/room UI;
begin Phase7 release verification only when requested. Drive stays deferred.

Completed2026-10-26: **Phase5B room access/admin functional gates pass.**
Atomic Create/Join, room-scoped reconnect/admin capabilities, private invitation/
approval and Talk/chat/Kick/transfer controls are implemented. Final frontend173,
backend30 and native10 tests, TypeScript, Windows/Android Clippy, formatting and
both development builds pass. Actual Windows/Android passed13 public-broker
checks, including active microphone revocation and ready native real-MKV
Play/Pause/Seek. Two device-discovered bugs are fixed: lost public close reasons
now use explicit rejection data; rapid Talk/chat edits use independent patches.
Final backend main4bb5d93c2da15f3fb39fc3ad4358029c57aebde5 is published;
public admission/permissions and signaling/isolation/fallback/cleanup gates pass.
Corrected APK installed; test apps/forwards closed and phone sleep restored0.
Evidence, hashes and limits: docs/PHASE_5B_VALIDATION.md. Its former next action
(review Create/Join then start Phase6 on request) was fulfilled by the authorized
Phase6 work above. Physical latency/endurance remain open; Drive and release
packaging remain deferred.

Completed repair, 2026-10-26: Windows minimize/restore black-video/white-controls
freeze reproduced and fixed. Zero-size/minimized layouts are skipped; restore
repairs valid full/split bounds even after the player closes in the background.
A second repeated-restore buffering/position bug was reproduced with a failing
test and fixed by clearing decoder-session seek state on reload. Five actual
Windows minimize/restore cycles passed: two at the same paused600s frame,
playing media, panel open, and lobby after Leave. Restored position, decoded
picture, controls, cleared buffering and subsequent Play/Pause passed. Final
frontend163, native10, backend20 tests, TypeScript, Windows/Android Clippy,
formatting and Windows development build pass. Evidence and limits:
docs/WINDOWS_RESTORE_VALIDATION.md; test-artifacts/windows-restore/acceptance.json.
At this earlier repair checkpoint, Phase5B had not started and no new paired
Android gate was claimed. The later Phase5B acceptance above supersedes its
next action; physical timing and endurance remain unaccepted.

Latest completed work, 2026-10-25: **Phase5A application controls are complete
within the functional gates in docs/PHASE_5A_VALIDATION.md.** Final frontend162
tests, TypeScript, backend20 tests, native8 tests, Windows/Android Clippy,
formatting and both development builds pass. Actual paired Windows/Android
palette, rebinding/reset, readiness, keyboard/touch, Talk release, real-MKV
actions, chat/background/reconnect and same-session panel playback pass. The
new APK is installed. Physical/sub40ms timing and endurance remain open;
recorded raw relay-run offsets do not establish tight synchronization. This
earlier checkpoint preceded the completed Phase5B work above. Phase6 UI
redesign and Drive remain deferred.

Previous relay work, 2026-10-25: ExpressTURN replaced Metered after Cloudflare
required payment details. Isolated UDP/TCP3478 allocation, actual native
ExpressTURN-only two-way voice RTP and user listening acceptance passed before
the final switch. Render deployment `dep-dbf36o2vcj2c73elqi20` is Live; ordinary
policy `all` is verified. Final Windows/Android two-way Talk, release-to-mute,
matching real-MKV files, Play/Pause/Seek, audio/ASS menus, chat, background/resume
and broker reconnect passed. Five harness tests and both changed script syntax
checks pass. No production app source, binaries, Cloudflare renewal code or
database changed. Reports: `test-artifacts/turn/express-allocation/`; details:
`docs/TURN_VALIDATION.md`. Test apps closed; phone stay-awake restored to0 and
test adb forwards removed. Current topology was not independently re-proven as
different networks; physical/sub40ms latency and long-run performance remain
open. On2026-10-25 the user requested Phase5 and asked for room creation,
privacy and admin controls to be scheduled at the appropriate point. Use the
Phase5A/5B order below, followed by the Phase6 UI redesign. Both5A and5B are
complete as recorded above. Drive remains deferred.

| Area | Status |
| --- | --- |
| Repository and architecture review | Complete |
| Current lobby and Impeccable reference inspection | Complete |
| Existing automated baseline checks | Passed during the review; details below |
| User approval of proposed direction | Complete |
| Approved plan and handoff saved | Complete — this file |
| Implementation phases | 6 of7 complete, including Phase5A controls, Phase5B room access/admin and Phase6 welcome/theater UI. |
| Latest verification | Frontend182, backend30 and native10 tests, TypeScript, Windows/ARM64 Clippy, formatting and Windows/x86 UI/ARM64 native builds pass. Optional extraction/C API tests remain skipped/ignored. Phase6 Windows/emulator UI review and matched Windows short-run comparison pass; docs/PHASE_6_VALIDATION.md records evidence limits. Prior actual phone acceptance remains in docs/PHASE_5B_VALIDATION.md. |
| Next task | User-led testing/revisions one finding at a time; track each change and verification in docs/PRE_RELEASE_TESTING.md. Phase7 starts only when requested after this round. Physical timing/endurance and fresh topology-controlled acceptance remain open. Drive deferred. |
| Native playback compatibility | Windows and Android development apps play the real episode through embedded libmpv; paired native room Play/Pause/Seek and audio/ASS menus passed. Background crash and lost-Pause fixes passed active resume verification; normal Android builds retain the WebView baseline |
| Real-device latency and drift | Prior relay runs recorded −417–792ms and155–1001ms software differences. Phase6 matched20s private Windows comparison passed (Play259→266ms; position differencep95 30.5→31.6ms). It does not resolve relay/Android/physical timing or establish sub40ms acceptance; release investigation remains open. |
| Windows installer / Android APK | Bundled Windows development executable and installed ARM64 debug APK verified; installer/release signing remain Phase 7 |

Checkboxes indicate verified completion, not merely that a file or function exists. Percentages would be misleading before the work is sized; track completed phases and individual tasks instead.

### Status legend

- `[x]` Complete, with evidence recorded.
- `[ ]` Pending, in progress, or blocked; describe the state in the active-work section.
- Mark a phase complete only after its acceptance gate passes.
- Record limitations explicitly rather than checking an item off partially.

## Approved product direction and constraints

- Deliver an installed **Windows desktop application and Android APK using Tauri v2**.
- Retain SolidJS, TypeScript, Vite for development/building, Rust/Axum, and WebRTC where appropriate.
- Treat the landing page as the application's welcome screen.
- Highest priority: responsive playback, low synchronization latency, stable voice, and minimal playback drift. Visual work must not materially regress the measured playback baseline.
- Keep local video playback direct, without server-side video transcoding or screen sharing.
- Keep room, peer, signaling, and playback coordination state ephemeral and in memory. No PostgreSQL, SQLite, Redis, Docker, Firebase, or Supabase.
- Device-local preferences such as keybindings and volume may use a small local configuration file; this does not persist room state or introduce a database.
- Never hold DashMap or lock guards across `.await`. Preserve Axum 0.8 route syntax.
- Follow SolidJS fine-grained reactivity rules; do not introduce React-style component assumptions or destructure reactive props.
- Resolve endpoints centrally, with explicit development, embedded-host, LAN, and remote-broker configuration. Do not infer the backend port from the frontend port.
- Keep a user-gesture audio unlock path. Verify native microphone and WebView permissions on Android.
- Bundle artwork and fonts for the installed app. Use appropriately licensed or original artwork and record provenance.
- Approval covers implementation and verification. On2026-10-25 the user explicitly authorized free TURN setup and different-network validation before Phase5. Paid infrastructure and store publication remain unauthorized; account sign-in and private credential entry stay with the user.

## Review baseline and evidence limits

The following checks passed in the review immediately preceding plan approval on 2026-10-18:

| Check | Result |
| --- | --- |
| Frontend Vitest | 8 suites, 42 tests passed |
| Frontend TypeScript | `tsc --noEmit` passed |
| Frontend production build | Vite build passed |
| Backend integration tests | 2 tests passed: WebSocket lifecycle/signaling and Drive range/CORS |
| Backend static checks | `cargo clippy -- -D warnings` passed |

The initial sandboxed backend integration run hit Windows socket permission error 10013. Running the same tests with the required environment access passed. That initial error was environmental, not an established application defect.

The current lobby and https://impeccable.style/ were visually inspected. No application source changes were made during that review; normal build outputs were generated. Temporary preview servers were stopped.

These results are a historical baseline, not a substitute for checks after changes. They do not prove 100% coverage, complete MKV support, sub-frame synchronization, Bluetooth behavior, native compatibility, or real-device performance. The current tests largely cover isolated logic and mocked environments.

## Findings: defects and incomplete functionality

Most findings below come from code inspection. Add targeted regression tests and real-device evidence as part of the corresponding phase; do not imply that every issue has already been reproduced end to end.

| ID | Priority | Finding and consequence | Primary code |
| --- | --- | --- | --- |
| F01 | Critical | `broadcastP2P()` reports success if any peer received a packet. The store then skips WebSocket fallback for all recipients. A connecting peer can miss commands or chat while another peer receives them. | `frontend/src/core/webrtcMesh.ts`, `frontend/src/store/roomStore.ts` |
| F02 | Critical | A single ClockSync instance mixes samples from different peers without one consistent room clock authority. Multi-device scheduled starts and drift estimates can be wrong. | `frontend/src/core/clockSync.ts`, `frontend/src/store/roomStore.ts` |
| F03 | Critical | Incoming commits are not checked against the current action, and concurrent commands lack deterministic resolution. A stale Play can override a newer Pause or Seek. | `frontend/src/core/lockstep.ts`, protocol types |
| F04 | High | The seek slider sends a room command on every input event. It repeatedly restarts ACK gating; later drag events can lose the original resume-playing intent. | `frontend/src/components/ControlBar.tsx`, `frontend/src/store/roomStore.ts` |
| F05 | High | MKV parsing scans only the first 10 MB and uses CodecPrivate as track content. It does not extract timed subtitle dialogue from clusters or embedded fonts. Tracks can appear without usable dialogue. | `frontend/src/core/mkvDemuxer.ts` |
| F06 | High | Audio-track selection changes only the selected ID signal. It does not switch the actual media track. Discovery also happens before new-media metadata is ready. | `frontend/src/components/ControlBar.tsx`, `frontend/src/store/roomStore.ts` |
| F07 | High | No automatic signaling reconnect, ICE restart, or explicit playback snapshot handshake for a late joiner. | `frontend/src/store/roomStore.ts`, `frontend/src/core/webrtcMesh.ts` |
| F08 | High | Object URLs are not revoked. The mixer retains its original video source node when the theater mounts a new video element. Re-entry can retain resources and use stale audio routing. | `frontend/src/store/roomStore.ts`, `frontend/src/core/audioMixer.ts` |
| F09 | High | Client-supplied duplicate peer IDs are accepted, targeted outgoing queues are unbounded, and nickname generation slices UTF-8 strings at a byte boundary. Review concurrent room join/cleanup as well. | `backend/src/ws_handler.rs`, `backend/src/state.rs` |
| F10 | High | Vite can move from 5173 to another port, while envConfig can mistake that frontend port for the backend port. Axum binds a hardcoded `0.0.0.0:4000`. | `frontend/vite.config.ts`, `frontend/src/core/envConfig.ts`, `backend/src/main.rs` |
| F11 | Medium | Three-slice hashing is a sampled fingerprint, not proof of bit-identical files. Missing peer fingerprints are currently treated as matching. | `frontend/src/core/fileHash.ts`, store and status UI |
| F12 | High | No Tauri project, native build configuration, installer setup, Android permissions, or native file integration exists yet. | New `frontend/src-tauri/` |
| F13 | Medium | Only hold-T push-to-talk is implemented as a shortcut. No shared command registry, rebinding, custom context menu, or browser-menu suppression exists. | `frontend/src/components/ControlBar.tsx`, application shell |
| F14 | High | Microphone capture happens during joining despite starting muted. Disabled tracks do not prove that Bluetooth stereo routing is preserved. | `frontend/src/core/webrtcMesh.ts`, store, native audio integration |
| F15 | Medium | Drive-to-local source switching is incomplete. File metadata can describe the previous media because duration is captured before the new file loads. Drive welcome-state application and cross-origin audio need verification. | `frontend/src/store/roomStore.ts`, video stage |
| F16 | High | Playback failures, including rejected `video.play()`, are not reliably reflected in the lockstep state. ICE candidates arriving before remote descriptions also need recovery tests. | Lockstep, store, WebRTC mesh |
| F17 | Medium | Auto-hide ignores focused controls/open menus, mobile safe areas and keyboard resizing need work, and dialogs/menus need focus and keyboard behavior. | Application and UI components |
| F18 | Medium | PRODUCT.md and DESIGN.md describe conflicting visual systems and contain unverified capability/performance claims. | Project documentation |

## Architecture to implement

| Layer | Responsibility |
| --- | --- |
| Tauri v2 shell | Native lifecycle, dialogs, scoped file access, fullscreen, Android permissions, local preferences |
| SolidJS UI | Welcome screen, player controls, chat, settings, command palette |
| Playback adapter | Stable interface for playback, buffering, position, timing, tracks, subtitles, volume, and errors |
| Rust/Axum broker | Ephemeral rooms, signaling, fallback sync, optional Drive byte-range proxy |
| WebRTC mesh | Direct voice and synchronization when peer connectivity permits |

For desktop hosting, reuse the Rust backend inside the application process, rather than requiring a separately managed backend executable. Give its lifecycle explicit startup/shutdown handling. Android normally connects to the selected broker; do not start an isolated room broker on every device and assume those rooms are shared.

Released app assets are bundled. Vite is a development/build tool and is not a production frontend server requirement.

### Connectivity boundaries

- LAN sessions can connect to a desktop host with an explicitly configured/reachable LAN listener.
- Friends on different networks need a mutually reachable broker. This can remain self-hosted and entirely in RAM.
- A private embedded listener should use loopback by default; LAN hosting is a deliberate mode with an advertised reachable address.
- STUN alone does not guarantee WebRTC voice connectivity through every NAT/firewall. Implement diagnostics and recovery within the current scope.
- Free TURN configuration is explicitly authorized on2026-10-25 as a bounded exception to the external-services restriction, before Phase5. Keep room state ephemeral, movies local and paid plans disabled.

### Media compatibility gate

Tauri uses WebView2 on Windows and the system WebView on Android. Packaging does not supply universal codecs or complete multi-audio/subtitle support.

Introduce the playback adapter early. Test representative H.264/AAC MP4 and actual anime MKV files, including required codecs, multiple audio tracks, ASS/SRT, styled signs, fonts, seeking, and voice coexistence on both target platforms. Record a supported-media matrix.

Retain WebView playback where it passes. If required files fail, perform a native-engine feasibility pass before finalizing the player UI. Evaluate desktop native playback and Android Media3 as candidates; do not assume either guarantees every codec or full anime ASS fidelity. Verify overlay composition, timing, audio mixing, hardware decoding, and distribution dependencies. A failing compatibility gate remains open until resolved or explicitly accepted by the user.

## Port and runtime strategy

Two applications generally cannot listen on the same address, TCP port, and network interface simultaneously. Existing projects must remain running and must never be killed to free SyncVoice ports.

- Create one development launcher that starts the required processes and passes their actual endpoints consistently.
- Choose a SyncVoice-specific preferred frontend development port rather than relying on 5173.
- Set Vite `strictPort: true`. When a preferred port is occupied, the launcher must coordinate selection and retries with Tauri's dev URL instead of letting Vite silently drift.
- Bind private embedded backend listeners to port `0` where appropriate. Read the actual bound address and expose it through Tauri IPC/configuration.
- Use explicit broker URLs for LAN/remote sessions. Separate bind address from advertised address.
- Remove the frontend-port heuristic from envConfig. Resolve HTTP/WS consistently and encode room/file IDs safely.
- Add readiness/identity/version checks so the app does not connect to an unrelated service occupying a port.
- Ensure repeated start/stop and concurrent project sessions work without orphan processes.
- In released builds there is no Vite frontend port. Host-mode broker ports still require deliberate configuration and discovery.

## Command registry, shortcuts, and context menu

Buttons, shortcuts, the command palette, and context menus must invoke the same command implementations. Every user-facing command must be searchable/rebindable even if it has no default key. Contextual actions, such as selecting a particular peer or track, should expose their targets through menus/palette.

| Action | Proposed default |
| --- | --- |
| Play / pause | Space, K |
| Seek backward / forward 5 seconds | Left / Right |
| Seek backward / forward 10 seconds | J / L |
| Jump to percentage | 0–9 |
| Volume down / up | Down / Up |
| Mute video | M |
| Push to talk | Hold T |
| Toggle microphone | Shift+M |
| Fullscreen | F |
| Close overlay / exit fullscreen | Esc, respecting overlay priority |
| Toggle subtitles | C |
| Cycle subtitle track | V |
| Cycle audio track | B |
| Subtitle delay backward / forward | [ / ], proposed 100 ms steps |
| Open video | Ctrl+O |
| Open external subtitle | Ctrl+Shift+O |
| Open Drive source | Ctrl+G |
| Open / focus chat | Enter outside editable controls |
| Insert video timestamp in chat | Ctrl+Enter while chat input is focused |
| Send chat message | Enter while chat input is focused |
| Copy room invitation | Ctrl+Shift+C |
| Command palette | Ctrl+K |
| Settings | Ctrl+, |
| Shortcut reference | ? |

Additional requirements:

- Persist rebinding locally; provide conflict detection and reset-to-defaults.
- Respect text editing, contenteditable elements, select menus, sliders, IME composition, and active dialogs.
- Define deliberate key-repeat behavior for seeking/volume; do not flood synchronization commands.
- Release push-to-talk on key release, focus loss, visibility/lifecycle changes, pointer cancellation, and app suspension.
- Prevent browser reload/inspect/navigation context menus in the app surface. Provide a compact SyncVoice player menu instead.
- Preserve suitable copy/paste actions in editable fields through native or application menus.
- Support keyboard invocation and dismissal of the context menu and appropriate Android touch-accessible equivalents.
- Keep ordinary shortcuts app-scoped. Any optional global shortcuts must be desktop-only, explicit, and must not intercept typing in unrelated apps.

## Visual direction

The welcome screen is an app entry flow, not a marketing website. Use the visual hierarchy, spacing, and typographic restraint of https://impeccable.style/ as inspiration, without copying its content or layout literally.

- Dark cinematic ground, warm ivory text, restrained warm accent.
- Large headline, proposed copy: **Same scene. Same moment.**
- One short supporting sentence.
- Clear **Create Room** and **Join Room** actions.
- One restrained anime-inspired illustration or landscape, bundled and optimized with recorded usage rights.
- Reveal nickname and connection details when needed; keep settings and connection health secondary.
- Bundle fonts; remove runtime Google Fonts requests.
- Prefer short CSS transitions. GSAP is optional only if a specific interaction justifies it; Three.js and continuous decorative rendering are not part of the approved default approach.
- Stop/unmount welcome artwork animation when entering a room.
- Keep the theater quiet, subtitles unobstructed, touch targets usable, and controls discoverable.
- Do not auto-hide controls while paused, focused, dragging a slider, or operating menus/dialogs.
- Respect reduced motion, safe areas, keyboard navigation, contrast, text scaling, and Android virtual-keyboard behavior.

## Performance and correctness acceptance

Measure these separately rather than presenting one latency number:

1. Command delivery latency between participants.
2. Playback timeline/display drift between devices.
3. Playback health: dropped frames, buffering, CPU/GPU, memory, audio interruptions, and Android thermal/battery behavior where measurable.
4. Join readiness, file-open time, and play/seek ACK-to-start time.

The current 100 ms scheduled-start lead and 2500 ms ACK timeout are intentional command coordination delays, not network latency measurements. Preserve conservative behavior until measurements justify changes. Any RTT/jitter-aware scheduling must be bounded and tested.

Below 40 ms steady-state drift is a target under documented healthy conditions, not a universal promise. Real hardware/network conditions and physical display/audio delays must be distinguished from software timeline estimates.

- Direct file playback; no server video transcoding.
- Delivery tracking per recipient, fallback for unavailable transports, duplicate suppression, bounded queues/backpressure.
- One room clock authority, per-peer samples, monotonic local time, and predictable host migration.
- Action sequencing/session identity; reject stale commands and validate packet origin/shape.
- Local scrub preview, one committed seek, preserved play/pause intent, and clamped valid media times.
- Keep expensive parsing off the UI thread and lazy-load subtitle tooling.
- No decorative animation or unnecessary rendering work during watching.
- Preserve gentle drift correction; avoid multiple peers triggering competing room-wide resyncs.
- Handle buffering, absent files, disconnected peers, and playback rejection honestly instead of falsely reporting PLAYING.
- Establish a repeatable baseline before visual changes and compare the same scenarios afterward. Record percentile results and test conditions; do not invent numeric regression thresholds after seeing the result.

## Execution checklist

### Preparation — complete

- [x] Inspect current backend/frontend implementation and tests.
- [x] Inspect lobby and Impeccable hero reference.
- [x] Run existing frontend tests, typecheck, and build.
- [x] Run existing backend tests and Clippy.
- [x] Present findings and detailed plan.
- [x] Receive user approval.
- [x] Save this plan and progress handoff before implementation.

### Phase 1 — Reliability

- [x] Add mixed-transport three-peer regression tests; fix recipient-level fallback delivery and deduplication (F01).
- [x] Establish room clock authority and peer-scoped authority measurements; test clock offsets, outliers, and authority changes (F02). Non-authority samples cannot affect scheduling.
- [x] Add action/session ordering, stale-commit rejection, deterministic concurrent actions, and instant-pause cancellation (F03).
- [x] Separate scrub preview from committed seeks and preserve original playback intent (F04).
- [x] Add late-join playback snapshots, reconnect/backoff, membership/readiness handling, and ICE recovery/candidate sequencing (F07, F16).
- [x] Validate identity/packet inputs; handle duplicate IDs, safe Unicode nickname generation, bounded signaling queues, and concurrent room join/cleanup (F09).
- [x] Repair room/media lifecycle cleanup, video/audio rebinding, timer ownership, and object URL release (F08).
- [x] Reflect playback errors and failed play promises in state (F16).
- [x] Capture an initial reproducible local playback baseline and list hardware/measurement limitations in `docs/PHASE_1_VALIDATION.md`. These selected software timeline samples do not establish percentiles or native performance.
- [x] Pass Phase 1 gate: 89 frontend tests (15 suites), 8 backend tests, TypeScript, production build, Clippy all-targets, Rust formatting, and local browser scenarios. Final results and measurement limits: `docs/PHASE_1_VALIDATION.md`.

### Phase 2 — Tauri foundation and media feasibility

2026-10-20 user decision: use mpv/libmpv for native playback. Reuse its decoders, audio tracks and libass subtitles; SyncVoice owns rooms, synchronization, voice and controls. Embed libmpv behind the playback adapter. The existing standalone mpv comparisons prove codec feasibility but are not finished in-app integration. Preserve the WebView path as a tested baseline until the native adapter passes the applicable gates. No custom codec/decoder implementation is planned.

- [x] Audit Rust/Node/JDK/Android SDK/NDK/toolchain availability; pin installed Rust/Node/Tauri versions and document prerequisites/missing Android components in `docs/PHASE_2_VALIDATION.md`.
- [x] Scaffold Tauri v2 desktop/mobile application with scoped capabilities and appropriate CSP/worker/WASM/media configuration. Bundled Windows development build and installed Android ARM64 APK verified; bounded native media gate below passed.
- [x] Reuse the backend in the desktop process with explicit lifecycle ownership. Verified independent private listeners, bounded cancellation, upgraded socket cleanup and ephemeral room release.
- [x] Introduce the playback adapter without moving high-frequency work through unnecessary IPC. Direct WebView operations and existing reliability suite pass.
- [x] Implement scoped native file access, Android content-URI handling, native fullscreen, and lifecycle hooks. Actual Android SAF selection, large-file ranges, distant seek, fullscreen and paused resume verified. Active-capture/background and lock/rotation coverage remain limited.
- [x] Implement and test Android microphone/runtime/WebView permissions and user-gesture audio unlock. Native guard rejects OS-denied live/silenced WebView streams; actual scoped AppOps denial, playback after denial, PackageManager regrant/fresh Talk, Play/Mute release and live-capture background cleanup pass. OS dialog-Deny tapping remains inconclusive and is not claimed; exact methods/limits are recorded in the validation report.
- [x] Test voice, audio routing, and Bluetooth behavior; choose honest supported modes instead of assuming track.enabled preserves stereo. User heard clear remote tone before Talk and degraded/distorted tone during Talk; logs confirm SCO activation. Mute ends capture and releases SCO. Support movie with mic closed and Talk with movie paused; post-mute subjective fidelity and physical latency remain unmeasured.
- [x] Run actual codec, multi-audio, styled subtitle/font, seek, and voice-coexistence fixtures on Windows and Android. Results include failures: WebView2 HEVC rejection, unavailable WebView audio-track selection, and silent Android EAC3. Native-engine integration remains below; running the matrix does not mean every format passed.
- [x] If WebView media fails requirements, complete native playback feasibility and record the chosen path before final UI integration. Embedded libmpv chosen; paired native H.264 and real HEVC Main10/EAC3/AC3/ASS playback, seek and track menus verified. Native Drive/external subtitle integration subsequently passed Phase4; final UI remains Phase6.
- [x] Pass Phase 2 gate: installed development builds and recorded native media/voice compatibility results. Bounded acceptance and pending physical/network/release checks are recorded in `docs/PHASE_2_VALIDATION.md` and `test-artifacts/phase2/phase2-acceptance.json`. This is development feasibility acceptance, not release acceptance.

### Phase 3 — Runtime and ports

- [x] Add the coordinated development launcher and configuration examples.
- [x] Coordinate Vite strict-port behavior with Tauri's actual dev URL and mobile development host. Actual Windows URL1421 verified; Android host/configuration and build/static gates pass, with full phone hot-development session untested.
- [x] Add ephemeral embedded backend binding and actual-endpoint discovery.
- [x] Replace envConfig frontend-port guessing with explicit platform-aware endpoint resolution (F10).
- [x] Add broker readiness/identity checks, private default binding, and explicit LAN/remote modes.
- [x] Implement clean shutdown and useful conflict/startup diagnostics. Reproduced and fixed Windows wildcard/loopback port sharing with exclusive binding.
- [x] Pass Phase 3 gate: start while 5173/4000 and preferred SyncVoice ports are occupied; leave other projects untouched; connect to the correct broker; repeat start/stop successfully. Actual bundled Windows private/LAN/remote and installed phone Wi-Fi identity/join/leave also passed. Evidence and limits: `docs/PHASE_3_VALIDATION.md`, `test-artifacts/phase3/phase3-acceptance.json`.

### Phase 4 — Media completion

- [x] Extract timed MKV subtitle cues and embedded fonts; handle TrackEntry boundaries, timestamps, and supported subtitle codecs correctly (F05).
- [x] Keep substantial parsing off the UI thread and support cancellation when media changes.
- [x] Repair subtitle renderer lifecycle; ensure external ASS/SRT behavior, supported VTT handling, and subtitle delay are correct.
- [x] Implement actual audio-track switching and metadata-ready track discovery (F06).
- [x] Repair local/Drive transitions, late-join Drive source application, duration publication, and stale-media state (F15).
- [x] Show fingerprint matched/mismatched/not checked accurately; retain sampled hashing and its performance benefits (F11).
- [x] Test Drive full/range/error behavior, including 416, suffix/open-ended ranges, upstream failure, cancellation, CORS/audio routing, and bounded-memory streaming as applicable.
- [x] Expose usable media errors, unsupported-codec guidance, and readiness status.
- [x] Pass Phase 4 gate: real media fixtures with dialogue outside the first 10 MB, styled subtitles/fonts, seeking, audio switching, and source transitions. Verified on actual Windows/native and installed Android/native, with actual WebView fallback captions. Evidence and bounded acceptance: `docs/PHASE_4_VALIDATION.md`, `test-artifacts/phase4/phase4-acceptance.json`. Live Drive, physical timing and long-run/release verification remain open.

### Phase 5A — Application controls

Completed2026-10-25. Source/automated gates, actual Windows/Android checks,
initial failed run, corrective layout/capture work and inspected confirmation
captures are recorded in docs/PHASE_5A_VALIDATION.md. Test-owned apps/capture and
forwards were closed; phone USB stay-awake restored to0. This is controls
acceptance, not physical timing, release signing or Phase6 visual acceptance.

- [x] Create the shared command registry and route buttons/menu/keyboard actions through it.
- [x] Implement the approved default bindings and searchable command palette.
- [x] Add rebinding, conflict detection, reset, and device-local settings.
- [x] Implement custom player context menus and suppress browser context menus appropriately.
- [x] Preserve editable-field copy/paste and protect normal text/IME/menu/slider behavior.
- [x] Add robust push-to-talk release handling and app-scoped shortcuts.
- [x] Implement accessible keyboard/menu focus behavior and Android touch equivalents.
- [x] Include a ready-to-watch roster and basic transport/RTT/drift diagnostics.
- [x] Pass Phase5A controls gate: shortcut, rebinding, context-menu, focus-loss PTT, and keyboard/touch workflow checks. Phase5B is separately verified below.

### Phase 5B — Room creation, admission and admin controls

Scheduled2026-10-25 at the user's request, after5A and before the Phase6 visual
redesign. This is functional room/protocol work with a minimal usable UI; final
welcome/theater composition remains Phase6. Complete both5A and5B before marking
Phase5 complete. The former deferred invitation-link feature is now in5B.

The backend already isolates multiple active rooms in its in-memory room map.
Before5B, joining implicitly created a missing room. The implementation below
adds atomic server semantics as well as separate controls.

- [x] Add explicit Create and Join intents. Atomically reserve a new active
  room code; competing creates yield exactly one creator and a clear
  “This room is already running” response. Join must not silently create a
  missing room. Keep codes reusable once the ephemeral room is removed.
- [x] Give the creator an admin capability with server-validated identity,
  separate from nickname, client-supplied peer ID and synchronization clock
  host. A clock-host migration must never grant admin rights automatically.
  No account database or permanent room-name ownership is introduced.
- [x] Offer public/code entry and private admission. Private entry supports an
  unguessable shared invitation capability and/or a pending request requiring
  admin approval. Invitation links carry no admin credential. Treat possession
  of an invite as access unless approval is explicitly required; make that
  choice clear. Do not expose room roster, media, chat or voice before admission.
- [x] Add approve/reject, participant Talk permission, chat permission and Kick
  admin actions, with clear participant feedback. Admin must not remotely start
  another device's microphone. Moderator controls are explicit controls in the
  roster/menu; preserve informational avatar behavior.
- [x] Enforce permissions in server admission/signaling/fallback paths and in
  recipient handling of direct P2P chat/voice, including live revocation and
  stale-session rejection. Disabling a UI button alone is insufficient. Define
  the guarantees/limits of moderation without persistent user accounts; do not
  claim permanent identity bans from nicknames or device-chosen peer IDs.
- [x] Define bounded pending-request queues, timeouts, invite revocation,
  session-scoped kick/rejoin behavior, creator reconnect recovery and explicit
  admin transfer/host-departure policy. Preserve immediate empty-room cleanup;
  pending requests must not retain an otherwise empty room indefinitely. Keep
  clock authority and its established migration independent.
- [x] Retain open/public-room test fixtures for media/control/latency tests.
  Add separate admission/moderation fixtures rather than making every existing
  test depend on a manual approval dialog. Do not add per-frame authorization
  round trips or put video bytes through the broker.
- [x] Pass5B gates: concurrent create/code collisions, join missing/existing
  rooms, simultaneous independent rooms, private denial/pending/approval/invite
  replay/revocation, unauthorized admin commands, Talk/chat revocation, kick,
  reconnect/admin departure, room deletion/reuse and no lock across await.
  Re-run ordinary room playback/voice regressions, then actual Windows/Android
  create/join/private/admin flows with updated protocol-compatible builds.

Phase6 should consume these functional flows and errors in its redesigned
Create/Join screens, privacy choices, waiting state, invitations and admin
roster. Phase7 repeats them in final release/network/endurance verification;
it must not be the first time admission or moderation is tested.

### Phase 6 — Welcome screen and UI

- [x] Replace the lobby composition with the approved minimal app welcome flow.
- [x] Add optimized bundled anime-inspired artwork with provenance and bundled fonts.
- [x] Apply restrained typography/spacing and purposeful reduced-motion-aware transitions.
- [x] Improve theater touch targets, safe areas, layout, chat, focus management, and keyboard resizing.
- [x] Make auto-hide honor playback and interaction state (F17); native strip stays persistent to preserve surface geometry.
- [x] Unmount welcome effects during watching; lazy-load nonessential command tools.
- [x] Align AGENTS.md, PRODUCT.md, DESIGN.md, and applicable design metadata with approved native scope and verified behavior (F18).
- [x] Pass Phase 6 gate: bounded Windows/Android emulator visual review and matched Windows native playback comparison showing no material short-run regression. Physical phone/audio/timing coverage is not inferred; see docs/PHASE_6_VALIDATION.md.

### Phase 7 — Release verification

- [ ] Build Windows installer artifacts and verify install/start/open-file/exit behavior.
- [ ] Build Android APK and verify launch, scoped file access, permissions, background/resume, and orientation behavior.
- [ ] Verify LAN and cross-network scenarios with documented direct-connect limitations.
- [ ] Run multi-peer playback, late join, disconnect/rejoin, host departure, buffering, chat, and voice scenarios.
- [ ] Run long-session resource checks for object URLs, timers, sockets, room cleanup, media nodes, and subtitle workers.
- [ ] Repeat backend/frontend/static/build gates and native compilation checks appropriate to the final implementation.
- [ ] Record measured latency/drift/playback-health results, supported media, tested devices, and remaining limitations.
- [ ] Deliver artifact paths, reproducible commands, setup instructions, and final handoff.
- [ ] Pass Phase 7 gate: verified build artifacts and an honest release report. Do not mark physical-device or signing checks complete without evidence.

## Standard verification commands

Run from the relevant directory, using RTK as required by the project:

```powershell
# backend/
rtk cargo test
rtk cargo clippy -- -D warnings

# frontend/
rtk npx vitest run
rtk npx tsc --noEmit
rtk npm run build
```

Add native commands after scaffolding establishes the actual scripts/toolchain. Use the minimum necessary environment access for loopback/network tests. Do not mistake sandbox restrictions for product failures, and do not claim a check passed when it was skipped or blocked.

Tests should assert behavior and meaningful failure scenarios; avoid adding tests that only mirror implementation. End each phase with the applicable gates and fix regressions before advancing.

## Deferred additions

These are useful follow-ups, not required to declare the seven phases complete:

- [ ] Episode queue and configurable opening/ending skip.
- [ ] Per-peer voice volume and output-device selection, subject to native support.
- [ ] QR rendering for invitations remains optional; functional invitation
  links and scoped private admission moved into Phase5B.
- [ ] Optional host-controlled playback mode.
- [ ] Optional desktop global shortcuts.
- [x] Free TURN configuration/deployment explicitly authorized2026-10-25; actual selected-relay proof and normal direct-first fallback verified. Audible/physical performance acceptance remains separate.

The readiness roster and basic diagnostics are included in Phase 5, not deferred.

## Documentation and progress maintenance

When implementation begins, update this file after each completed phase and at handoff:

1. Check only tasks actually finished and verified.
2. Update phase counts, next task, and active-work notes.
3. Record concrete files changed and verification outcomes.
4. Record blockers, device/toolchain gaps, and unresolved risks without hiding them under a completed phase.
5. Record approved scope changes and significant architecture decisions with dates.
6. Leave a precise next action so another chat can continue without reconstructing the conversation.

Do not store credentials, private keys, TURN secrets, or signing passwords in this file. No memory-folder update is requested; this is a project-local handoff.

## Active work and next handoff

Active2026-11-01: user requested testing and changes one by one before release.
Use docs/PRE_RELEASE_TESTING.md as the issue/change/verification log and keep
this plan current after each correction. Routine fixes are authorized; preserve
unrelated work. The Android user-reported reconnect check passed on the previous
client retry fix, but the desktop reproduced a half-open socket. Broker heartbeat
commit `df46476` built successfully, while its Render rollout remains
`update_in_progress` beyond 15 minutes without a broker-ready/server-available
event. A single cache-cleared retry (`dep-dc1ispouq40c73cit820`) is queued behind
it; cancel the active rollout in the Render Deploys page to release that retry.
Resolve deployment startup before asking for the recovery test. After Live,
install the current Windows debug build
and ARM64 APK; test desktop internet off/on with phone online, then repeat on the
phone. Confirm automatic recovery, roster cleanup, Play/Pause, chat and the
manual “Reconnect now” action. The user confirmed fullscreen room-leave and
portrait fingerprint checks.
The user reports TEST-001's three-window desktop
Create/Join, matching-video, Play/Pause/Seek, chat and leave/rejoin sequence
passed. The user also reports cross-network playback and chat pass with desktop
on Wi-Fi and phone on mobile data. ART-001 rotating movie/
anime artwork is complete. No new latency or endurance acceptance is inferred.
Do not start Phase7 or require a phone install for routine emulator UI checks.
Physical/native acceptance must still use appropriate real-device evidence.

Completed2026-11-01: Phase6 UI gates pass. Exact next action: review the updated
Windows/emulator UI, then start Phase7 only on user request. Reports:
docs/PHASE_6_VALIDATION.md and docs/PHASE_6_REVIEW.md. Preserve the native
geometry, protocol and low-latency baseline. No implementation blocker remains
for Phase6. Physical phone recheck, installer/signing, long-run and controlled
network/physical timing remain Phase7 gates. The existing pre-Phase6 diagnostic
tooltip "Sub-Frame Clock Drift" is legacy wording, not verified physical timing;
PRODUCT/DESIGN/reporting explicitly use estimates. Drive remains deferred.

Historical completed2026-10-26: Phase5B functional acceptance passes, including actual
Windows/Android13-check room/admin/voice/native-media flow and final public
protocol/isolation/permission/fallback/cleanup gates. Updated APK installed;
three installs were needed because device acceptance found two real bugs.
See docs/PHASE_5B_VALIDATION.md and test-artifacts/phase5b/android/windows-native.json.
Its former next action (review Create/Join then Phase6 on request) was superseded
by the user's Phase6 authorization and completed work above.
Preserve the ExpressTURN runtime configuration, shared commands, libmpv and
session/clock/lockstep behavior. Raw relay-run drift remains a high-priority
performance investigation before release acceptance; it was already present
in the pre5A ExpressTURN baseline and is not isolated to these UI changes.

Current relay handoff: the completed ExpressTURN migration at the top of this
file supersedes the older Metered-live and next-action paragraphs below.
The actual provider/listening/default native gates and remaining limits are in
`docs/TURN_VALIDATION.md`. There is no implementation blocker for this migration.
Cloudflare requires payment details for this user's account and was abandoned;
no token generation/renewal code was added. Do not resume that provider work.
The earlier phase-specific paragraphs below remain historical evidence.

Current state: **Phases1–4 complete with their recorded evidence limits. On2026-10-25 the user authorized free TURN setup and different-network verification before Phase5.** The user skipped the optional manual Phase2 smoke check; no new subjective media/audio acceptance is inferred. Do not start Phase5 automatically. Preserve libmpv, ephemeral rooms and Phase1 protocol.

Phase3 final gates: frontend118/118 across22 suites, TypeScript/production build, backend12/12, native7 ordinary tests, Windows/Android ARM64 Clippy and formatting pass. Windows bundled and Android native debug APK builds pass; the latest APK was installed. Owned occupied-port/start-stop, actual Tauri development URL1421/wrong-service UI, bundled private/LAN/remote/graceful native exit, and actual Android Wi-Fi identity/room join/leave passed. No broker adb reverse or firewall change was used. One first phone LAN fetch failed transiently; the immediate rerun passed unchanged. Evidence: `docs/PHASE_3_VALIDATION.md` and `test-artifacts/phase3/phase3-acceptance.json`.

Historical Phase2 gates: frontend111/111 across20 suites, TypeScript/build, backend9/9 and native6 ordinary tests passed. The ignored actual Windows libmpv integration test was explicitly run and passed using the authorized real episode/scoped stream callbacks. Windows/Android ARM64 Clippy and Rust formatting passed. Evidence index: `test-artifacts/phase2/phase2-acceptance.json`. No new Phase3 playback/audio claim replaces this evidence.

Windows native feasibility progressed from the isolated prototype to actual room playback: HEVC Main10/EAC3, English AC3 audio2, embedded ASS3/fonts, seek600.016s, Play/Pause, scoped-token rejection and Leave Room restoration pass. D3D11VA is reported. The native viewport and adjacent HTML controls are composited and inspected. Physical Windows audibility, broad DPI/fullscreen/long-run coverage and distribution remain unverified.

Android setup is established: project-local JDK21.0.12.1+1, SDK36/build-tools36.0.0/platform-tools37.0.1, NDK30.0.16248370, checksum-pinned Gradle9.6.1 and Rust ARM64/x64 targets. APK built and installed on Samsung SCV41/Android12/API31/ARM64/WebView155. The bundled app joined the desktop room through an explicit USB-reversed broker. Actual SAF selection, H.264/HEVC Main10 decode and seek, microphone capture and received WebRTC audio packets were observed. A UI-thread URL-query deadlock was repaired with exact-origin navigation enforcement and no synchronous WebView URL query in the permission callback. A later resumed listening session could not reconnect ICE; do not treat USB-local transport as LAN/NAT proof.

Resolved device blocker: exact upstream Wry#1865 Android range fix is vendored into0.57.0 with original licenses and commit/hash provenance. The installed patched APK returned byte-identical ranges at0,2MiB and32MiB, decoded the675,577,938-byte real episode at1918x1078 and sought to600s. Its default EAC3 track produced zero decoded audio bytes and the user confirmed silence. The same episode in the existing native mpv Android app produced clear dialogue through the Bluetooth headphones. This proves engine feasibility, not embedded SyncVoice rendering. USB copies remain in the dedicated test folder; the user's original is unchanged.

User-approved native path: embed libmpv for both platforms; no custom decoder. `frontend/src-tauri/src/mpv.rs` implements the C API, bounded descriptor reads/seeks, revocation, controls and track metadata. DLL/APK dependencies are checksum-pinned by `scripts/prepare-libmpv.mjs` and remain local development inputs. Windows development selects its pinned local DLL; the installed Android development APK enables native playback with `-MpvProbe`. Normal Android builds retain the documented WebView baseline. Release distribution is not approved by these checks.

Windows in-app integration is implemented behind `NativePlaybackAdapter` and a bounded native worker in `native_player.rs`. Development builds use the pinned local DLL, owned native viewport and persistent adjacent HTML controls. Source tokens, session ownership and native FILE_LOADED readiness guard the boundary; frames/audio remain native. Movie volume/ducking has an explicit native sink while Web Audio retains remote voice. Real-file room-UI tests now pass: HEVC1918x1078/EAC3/D3D11VA load, advancing Play, Pause, seek600.016s, actual English AC3 audio selection and ASS3 selection. Composited screenshot visibly shows episode/dialogue with room controls (`native-room-player.png/json`). The initial repeated-seek ACK stall was repaired by preserving an already-decoded paused target; regression coverage added. Physical Windows audibility and native lifecycle/long-run limits remain open.

Android rendered in-app feasibility passed: the owned debug SurfaceView rendered the real episode and English ASS inside SyncVoice. Three bounded replay samples passed; the composited screenshot was inspected. The user confirmed clear headphone dialogue, then reported that Play/Pause/sync did not work. Those controls were not connected to this independent probe. Evidence: `android-libmpv-surface-probe.json/png`. This establishes native rendering/audio feasibility, not Android room-control acceptance.

Android native room integration is now built, installed and device-verified. Paired native real-MKV and H.264 room controls, English audio/ASS menus, active background/resume, portrait/landscape Play/Pause and Leave Room restoration pass. The user confirmed clear English dialogue through headphones. `SurfaceHolder.surfaceChanged` fixes the inspected landscape clipping. The JNI/AppOps permission guard stops denied streams; live capture ends on Play, Mute and background and stays closed on resume. Final policy test sent/received61 WebRTC audio packets. Evidence: `native-pair-probe.json`, `native-pair-h264-aac.mp4.json`, `native-pair-real-landscape.png`, `native-room-user-observations.json`.

The paired real-file check also passed with Windows native playback and Android WebView playback, including seek600s. Four steady raw samples and snapshot ages are retained in `paired-steady-samples.json`; these are software observations, not physical synchronization or latency measurements. They do not verify the new Android native room adapter.

2026-10-20 user clarified that the phone showed the episode while Windows said No Media Loaded. The validation runner deliberately left Windows unready; it now selects the same fixture on each peer, and the empty-state copy explains that room sync does not transfer local files. The user clarified that “website” was a typo for “episodes”; no mobile browser-navigation defect was established.

Remaining limits: paired native media/control runs used USB/private broker. Phase3 subsequently verified Wi-Fi broker identity/room join/leave; Phase4 also verified Android mock Drive media over Wi-Fi and native external captions on both platforms. Internet/NAT behavior remains unverified. Short startup samples show software catch-up offsets, not physical latency or sustained drift percentiles. The repeated decoded-seek readiness fix has regression coverage and final native UI runs pass, but exhaustive fast-input stress and long sessions remain open. OS dialog-Deny automation is inconclusive; scoped OS-policy denial/regrant is verified instead. Windows physical audio, subjective post-mute Bluetooth fidelity, screen-lock/device/API breadth, live Drive service behavior, final UI and release licensing/signing/distribution remain later-phase checks. Do not turn these into completed release claims.

Exact next action: Phase5 application controls when explicitly requested; this pre-Phase5 TURN/different-network functional scope is complete. On2026-10-25 the user confirmed clear voice in both directions and release-to-mute in the no-media listening retry. Evidence: test-artifacts/turn/listening-retry-gate.json and listen-SV-DC1451B1.json. Free Metered TURN and policy all remain live; actual relay proof and same-file Play/Pause/Seek/chat/background/broker-reconnect gates passed on user-confirmed different Wi-Fi networks. Do not describe the final acceptance as mobile-data verification. Short normal-policy raw native samples settled near-83–0ms after initial catch-up; these do not accept physical display/audio timing, sub40ms latency or long-session performance. Owned test apps/capture/forward were cleaned up, temporary phone settings restored, and the listening retry verified stay-awake0 and no forwards. The no-address join flow remains complete. Cold wake, release licensing/signing and long-session behavior retain their recorded limits. Historical Android runners that typed a broker field require explicitly configured development builds. Drive remains deferred. Details: docs/TURN_VALIDATION.md, docs/RENDER_DEPLOYMENT.md and docs/RUNTIME.md.

Implementation includes targeted fallback, session isolation, runtime packet validation, Lamport command ordering, authority-scoped monotonic clocks, clock-domain handoff protection, correlated late-join/resync snapshots, owned reconnect/backoff, bounded ICE recovery, real scrub commits, safe media/audio lifecycle cleanup, and backend admission/queue/room-lifecycle bounds. Stable server-announced clock authority intentionally replaces always-lowest-ID election on every join. Full details and local baseline samples are in `docs/PHASE_1_VALIDATION.md`.

The earlier missing SDK/NDK/device and blank external-subtitle findings were resolved during this continuation. Keep historical session-log entries as dated evidence, not current blockers. System JDK11 is retained; build wrappers select local JDK21 without changing machine PATH/JAVA_HOME. Workspace root is not a Git repository. Backend deployment source is published separately to the user's syncvoice-server repository through GitHub tools.

### Session log

| Date | Work | Verification / next action |
| --- | --- | --- |
| 2026-10-26 | Completed Phase5B explicit atomic Create/Join, ephemeral capabilities, private invitations/approval and admin Talk/chat/Kick/transfer controls. Fixed two bugs found on the actual phone: proxy-lost close reasons now use explicit rejection messages; independent permission patches prevent rapid Talk/chat lost updates. Published backend main4bb5d93c2da15f3fb39fc3ad4358029c57aebde5 and installed the corrected native APK. | Frontend173, backend30, native10 tests; TypeScript, Windows/Android Clippy, formatting and both builds pass. Actual Windows/Android13-check public admission/admin/voice-RTP/ready native-MKV gate and final public signaling/isolation/fallback/cleanup/permission gates pass. Three installs total due to the two discovered bugs. Owned apps/capture/forwards cleaned up, phone sleep restored0. Evidence: docs/PHASE_5B_VALIDATION.md and test-artifacts/phase5b/. Phase6 unstarted; next user review then requested UI redesign. Physical latency/endurance, automatic OS invitation launching, Drive and release packaging retain their limits. |
| 2026-10-25 | Corrected the recorded TURN quota from the earlier generic account overview. User's TURN Server screenshot explicitly shows TURN TRIAL500MB,3MB used, $0/month and renewal2026-11-25; current Metered pricing describes500MB monthly ingress+egress. The earlier50GB overview is not the verified relay allowance. | No code/billing/configuration change. Normal policy all still permits direct/relay paths; recorded default gate selected a relay on one side and therefore used TURN traffic. If usable quota/credit runs out, relay-dependent voice can stop while direct voice and broker-fallback actions/chat remain independently available. Free-only/no-autoreload constraints retained. Phase5 not started. |
| 2026-10-25 | Completed the user-requested audible retry in isolated room SV-DC1451B1 under normal policy all, using exact installed native apps and a ten-minute listening window. No video was selected. User explicitly answered: Both directions clear; release mutes. | Both actual paths and Talk RTP passed again: Windows249 sent/230 received, phone215 sent/194 received. Human two-way audibility/release pass recorded in test-artifacts/turn/listen-SV-DC1451B1.json and archived listening-retry-gate.json. Owned runner exited0, apps/capture/forward cleaned up; listening-retry-cleanup.json confirms stay-awake restored0 and forward list empty. Bounded TURN/different-network functional gate is complete. Exact next action: Phase5 when requested. Physical/sub40ms timing, broad Bluetooth/device coverage and long-session stability remain unaccepted; no Phase5 implementation started. |
| 2026-10-25 | Completed free TURN deployment and bounded different-network native functional gates. Normal policy all is live with TURN fallback; final Render deployment dep-dbf1k6ss728c73dq0alg uses existing server commit2a7632b. Rebuilt/installed apps contain the receive-only Talk negotiation fix. User-confirmed different Wi-Fi networks were used for final checks. | Relay-only and normal-policy gates pass selected paths, two-way real audio RTP/release, same local episode/fingerprint, actual two-way Play/Pause/Seek, English AC3/ASS, chat, background/resume and broker reconnect. Normal voice199/185 Windows and175/164 phone sent/received packets. Frontend147/147 ordinary tests, TypeScript and Windows build pass; four harness tests pass. Android APK compiled/generated/installed, but completed childless RTK wrapper required scoped cleanup (exit1); no clean-wrapper-exit claim. Normal-policy raw20second native differences about-83–209ms, latter half near-83–0ms, no sampled resyncs; relay-only samples had substantially larger offsets. Physical/sub40ms/long-run latency is not accepted. Listening timeout recorded without human confirmation. Actual phone/movie capture and Windows controls capture inspected. Saved immutable relay-native-gate.json/default-native-gate.json and masked Render proof in test-artifacts/turn; exact binary hashes are included. Test-owned apps/capture/forward cleaned up; phone original power/mobile-data settings restored, user-selected Wi-Fi preserved. Exact next action: human audible Talk/release confirmation, then longer physical timing validation. Phase5 not started. |
| 2026-10-25 | Rebuilt Windows and native APK with the receive-only microphone fix; installed the exact updated APK. Relay-only real native gate passed both Talk directions (Windows168 sent/159 received; phone205 sent/183 received), release stopped capture, real-MKV UI Play/Pause/Seek/track menus, matching sampled fingerprint, two-way chat, active background/resume and broker WebSocket reconnect with retained local media. Restored broker policy all; actual welcome confirms TURN fallback retained. | Frontend147/147 ordinary tests (one optional real-media test skipped), TypeScript and final Windows build pass. Android APK/native compiler finished; completed childless RTK wrapper required scoped cleanup and returned1, so do not call its wrapper exit a clean0. Evidence: test-artifacts/turn/relay-native-gate.json and broker-preflight.json. Raw relay-run position differences roughly165–1210ms, with two sampled Android resyncs; these are software observations and fail to establish low drift or physical latency. Exact next action: complete normal-policy real native/action/voice/timing comparison and user listening; investigate material drift before any synchronization acceptance. Phase5 is not started. |
| 2026-10-25 | Render TURN configuration deployment is live; real welcome preflight passes policy relay with one STUN and four TURN/TLS URLs. Actual Windows/phone selected succeeded UDP relay pairs carrying two-way bytes on user-confirmed different networks; software pair RTT roughly360–470ms in the bounded samples. Voice testing exposed Windows→phone RTP passing but phone→Windows sending zero packets after listening. Reproduced receive-only/inactive sender reuse in two failing unit cases; corrected track attachment to negotiate a send direction and retain the fast replaceTrack path for an already-negotiated sending slot. User also explicitly requested two-way Play/Pause checks. | Current TypeScript and13/13 WebRTC tests pass; earlier affected33/33 passed before a type-compatibility cleanup. Rebuilding both native apps; no two-way voice, playback, audibility or latency acceptance yet. Preserved pre-fix evidence: test-artifacts/turn/relay-voice-before-fix.json. Added public real-media action/chat/broker-reconnect runner; syntax-checked, not yet device-accepted. Exact next action: finish final Windows/Android builds, install updated APK, repeat relay-only two-way Talk, then real local-file Play/Pause/Seek/chat/reconnect/drift and listening checks; restore broker policy all and phone settings after verification. Phase5 remains deferred. |
| 2026-10-25 | User authorized the free TURN and different-network gate before Phase5. Audited existing broker/client ICE support. Added redacted public TURN preflight and actual selected-candidate/RTP instrumentation to the owned native test runner. User created Metered account; its screenshot confirms Free $0/month with50GB remaining, $30 balance and auto-reload disabled. User supplied generated relay credentials; normalized them in memory and saved ICE JSON plus relay-only policy in the existing Render service. Configuration-only deployment dep-dbf17667bikc73bql2f0 started against existing commit2a7632b; no source/API key or paid-plan change. | Three harness tests pass; scripts pass syntax checks. Initial readiness timed out; subsequent HTTPS identity/public WSS succeeded and correctly failed the pre-configuration check. Deployment/preflight/real relay acceptance are in progress. Phone detected/authorized/awake, but observed default Wi-Fi must be switched/confirmed at the actual gate. Exact next action: verify deployed relay policy, run selected-relay/no-media audio-RTP gate, then same-file playback/chat/reconnect/audibility/drift checks on Windows Wi-Fi versus phone mobile data; restore policy all and recheck. See docs/TURN_VALIDATION.md. Phase5 and Drive remain deferred. |
| 2026-10-22 | Fixed Talk displaying Buffering Stream before selecting a file. Reproduced a native seek-to-zero entering waiting with no source; guarded empty-source seeks while preserving early seeks for selected media. Talk still acquires its microphone independently and broadcasts room Pause. Added native-boundary and no-media Talk room regressions. | Before the fix, the new native regression failed on the phantom waiting event; after it,42/42 focused playback/room/Talk/WebRTC tests, TypeScript, production bundle and Windows/Android native builds pass (exit0). Updated APK installed. scripts/verify-public-native.mjs RF8M60NQXJT --talk-without-media passed on actual Windows and Android: each trusted Talk hold acquired a real live microphone track without media, neither peer displayed buffering, release ended the track and restored muted Talk. Both active-Talk captures inspected; no audio recording saved. Windows used a test-profile CDP microphone permission grant; ordinary permission prompting was not retested. Evidence and current binary hashes: test-artifacts/public-server/native-default-gate.json (emptyTalk), windows-empty-talk.png and android-empty-talk.png. No blocker for this fix; audible voice, TURN/NAT and latency remain unverified by this gate. Exact next roadmap action remains authorized free TURN setup, then Windows Wi-Fi versus phone mobile-data playback/audible Talk/reconnect/drift verification. Drive and Phase5 remain deferred. |
| 2026-10-22 | Made local and remote participant avatars informational at the user's request. Removed the local avatar microphone-toggle handler and actionable hover styling; hover/accessible labels contain only nicknames. Microphone status and remote speaking indicators remain. Bottom Talk and keyboard behavior are unchanged. Added avatar/Talk interaction regression tests and documented the controls. | Focused frontend26/26 tests, TypeScript, production bundle and Windows/Android native builds pass (exit0). Rebuilt Windows executable and updated installed native APK passed scripts/verify-public-native.mjs: both actual apps joined an isolated public room, named avatars were non-buttons with default cursors, trusted avatar presses made zero microphone-capture requests and Talk stayed muted. Both room captures inspected. Bottom Talk hold/release is covered by the focused component test; no new physical voice/media/latency acceptance. Evidence and current binary SHA256 values: test-artifacts/public-server/native-default-gate.json, windows-room-branding.png and android-room-branding.png. No current blocker for this UI request. Exact next roadmap action remains authorized free TURN setup and Windows Wi-Fi versus phone mobile-data local playback/voice/latency verification; Drive and Phase5 remain deferred. |
| 2026-10-21 | At user request, changed the in-room top-bar logo to the same original yellow/cyan image used by the outer app/join screen, and removed the Google Drive suggestion from No Media Loaded. The remaining copy explains selecting this device's local file and that room joining does not transfer files. | TypeScript, production frontend build and Windows/Android native builds pass (exit0). Updated native APK installed successfully. Actual Windows/Android public-room joins and rendered room-header/empty-state assertions pass; both physical-platform captures inspected. Evidence/current binary hashes: test-artifacts/public-server/native-default-gate.json and windows-room-branding.png/android-room-branding.png. No adb reverse; no new media/voice/drift acceptance. No protocol/media changes or later-phase completion. Next: authorized TURN/cross-network playback/voice verification; Drive/Phase5 deferred. |
| 2026-10-21 | Corrected the preceding branding misunderstanding: user wants the original yellow/cyan outer application logo preserved and copied into the inner header, not the amber Radio logo promoted outward. Restored16 original native icon files from the pinned CLI template unchanged; copied that exact original PNG into the header/favicon and removed the amber replacement SVG. Both requested text lines remain removed. | TypeScript/production build and corrected Windows/Android builds pass (exit0). All16 restored icon hashes match the original template; header PNG hash equals original native PNG. Actual Windows title bar/header and390px emulated layout visually confirmed; context-menu/text-entry/reload regression gate passes. Evidence: test-artifacts/branding/original-restoration.json, gate.json and captures. Corrected APK replaces the amber-logo artifact; phone installation remains pending reconnection. Preserve this logo direction in future work. Original next task remains authorized TURN/cross-network verification, with Drive/Phase5 deferred. |
| 2026-10-21 | At user request, reused SyncVoice's existing amber Radio mark for shared SVG/header/favicon and generated native icon assets, explicitly applied the Windows window icon and tracked ICO changes in build.rs to refresh cached PE resources. Removed the join subtitle and technical footer. Removed the unused JetBrains Mono import flagged by the design hook; no suppression added. | Focused join test1/1, TypeScript, production frontend build, Windows build, native Clippy and format pass. Actual Windows capture confirms the final native title-bar logo, header logo and removed copy;390px emulated layout has no horizontal overflow. Native right-click suppression/text input/reload regression gate passes. Evidence/current Windows hash: test-artifacts/branding/gate.json and windows-frame.png/mobile-layout.png. Updated native APK generated but phone disconnected, so installation/device inspection pending. No media/network/phase-completion claim. Next: reconnect/install latest UI APK, then resume authorized free TURN and different-network playback/voice verification. See docs/BRANDING.md. |
| 2026-10-21 | Fixed user-reported Windows browser right-click menu (Print/Share/Inspect). Each Windows WebView2 now disables its native default context menus when created; app-owned contextmenu events remain available. Rebuilt the Windows executable. | Actual native WebView2 getter reports disabled. scripts/verify-windows-context-menu.mjs passed trusted right-click dispatch on background/input/button, text entry and reload in the rebuilt app; native playback/public endpoint retained. Native8/8 ordinary tests (optional real-media test ignored), Windows/Android ARM64 Clippy and formatting pass. Evidence and executable SHA256: test-artifacts/windows-context-menu/gate.json. No frontend/backend protocol or phone-app changes; shared-server TURN/cross-network gate remains the next roadmap task. |
| 2026-10-21 | User requested code/nickname-only entry. Removed broker field, collapsed microphone settings, added shared config/connection.json default to Windows/Android and normal desktop launcher, retained explicit developer private/LAN/remote overrides, and added bounded public startup/cancel handling. Rebuilt both native apps and installed the updated APK. | Frontend140/140 ordinary tests (one optional real-media test skipped), TypeScript/production build, native8/8 ordinary (one actual-libmpv test ignored), Windows/Android ARM64 Clippy and Rust format pass. scripts/verify-public-native.mjs passed actual direct Windows executable (no connection environment) and installed native Android joins into the same public room; each had two text inputs and zero URL inputs, no adb reverse. Both runtime reports retain native playback. Screens inspected. Evidence/build hashes: test-artifacts/public-server/native-default-gate.json and both default-lobby.png files. No media/audio/NAT/physical timing claim. Next: authorized free TURN and different-network local-media/voice gate. |
| 2026-10-21 | User supplied the deployed Render URL. Added and ran scripts/verify-public-server.mjs against the actual public service using synthetic isolated rooms only. | HTTPS identity/protocol, public WSS joins/session isolation/stable host, targeted signaling/action/chat forwarding, metadata, disabled Drive404, host handoff and fresh room session after departure pass. Evidence: test-artifacts/public-server/live-smoke.json. Root404 is expected. Host departure observed after10127ms; cleanup checked after26s, with earlier short waits retained as failed smoke artifacts. No TURN in welcome, native rebuild or different-network device acceptance yet. Next: public client default/cold-start handling, builds and real relay/device gate. |
| 2026-10-21 | User reported Northflank requires a card and switched to an existing Render account. Prepared native Rust Render settings and documented idle/free-tier limits. | No core-code rewrite; existing server mode reads fixed port or platform PORT. Current local compiler1.99.1 recorded for Render pin. No hosted service/build or different-network verification yet. Next: Free Web Service setup and first build. |
| 2026-10-21 | Uploaded prepared backend-only source, tests and deployment setup to user-created private m-awais-khan/syncvoice-server repository on main, preserving starter history. | Commit f9a0a5255e50c8d6c32b605736f872a467f22a2f: all24 remote blobs match the source package. Source-only upload; no hosted build or public endpoint yet. Next: selected-repository Northflank connection and free service configuration. |
| 2026-10-21 | User redirected work to a shared public server for local playback across networks, free hosting only, with Drive deferred. Prepared standalone server mode, relay settings delivered to joined clients, global peer cap and local-only server capability. Recommended checking Northflank free Sandbox after Render cold-start concern. | Backend20/20, frontend133 ordinary plus focused27 including one added session test, TypeScript/build and backend Clippy/format pass. No public server/relay account exists; no deployment, native client rebuild or different-network device acceptance yet. Next: confirm free account eligibility and deploy/test. |
| 2026-10-20 | Completed Phase4 media completion. Added bounded worker extraction of timed MKV subtitles/fonts, external ASS/SRT/text VTT and delay, metadata-ready tracks, truthful fingerprints, source resets and optional Drive error/range streaming. Preserved native libmpv decoding and ephemeral rooms. | Frontend129/129 ordinary plus explicit real extraction; backend16/16; native8 ordinary plus actual C API; TypeScript/build, Windows/Android Clippy/format and both development builds pass. Actual Windows/native, WebView ASS/SRT and installed Android native scoped-subtitle/Wi-Fi mock-Drive/source-transition gates pass. Visually inspected external captions on both platforms. Stop; Phase5 not started. |
| 2026-10-20 | Completed Phase3 after the user skipped optional manual Phase2 checking. Added coordinated launchers, explicit endpoint/identity/readiness, private/LAN/remote modes and exclusive Windows binding. | Frontend118/118, backend12/12, native7 ordinary, TypeScript/build, Windows/Android Clippy/format and both development builds pass. Occupied ports/repeated stop, actual Tauri URL1421, bundled host/client/graceful shutdown and installed Android Wi-Fi identity/join/leave passed. First phone fetch transiently failed; unchanged rerun passed. No new media/audio or NAT claim. Stop; Phase4 not started. |
| 2026-10-20 | Completed Phase 2 development foundation/media feasibility. Fixed native Android library-unload crash, hidden-state Pause delivery, actual Surface buffer sizing, and OS-denied WebView capture handling. | Frontend111/111, TypeScript/build, backend9/9, native6 ordinary plus actual real-file C API test, Windows/Android Clippy/format pass. Real/H.264 paired native controls, media/ASS, background/resume, policy denial/regrant, active capture cleanup, rotation/Leave Room and clear phone dialogue have evidence. Stop here; no Phase 3 started. |
| 2026-10-20 | Resumed Phase 2. Suspension now broadcasts one room pause and cancels pending starts; independent probes cannot share a live room Surface. Added native-pair UI verification and removed redundant worker replacement cleanup. | Full frontend109/109 passed before one added room-suspension test; focused room11/11 and TypeScript pass. Windows/Android builds and Clippy passed. Windows native UI/scoped rejection/Leave Room cleanup passed. Android native-pair device test in progress. |
| 2026-10-20 | Windows embedded libmpv room controls passed; paired Windows-native/Android-WebView real-file test passed. Android independent embedded Surface video/ASS passed and the user confirmed clear dialogue. Began Android native room control/lifecycle wiring, then paused at the user's request. | Latest TypeScript, 13 focused tests, and Android ARM64 static check pass. Latest Android room integration is source-only and device-unverified. Test app stopped/mappings cleared. Resume with lifecycle review and native-pair runner adaptation before new builds/device acceptance. |
| 2026-10-18 | Reviewed implementation, UI/reference, and current tests; proposed native-first reliability/performance plan. | Existing 42 frontend tests, typecheck/build, 2 backend integration tests, and Clippy passed. Native and real-device behavior remain unverified. |
| 2026-10-18 | User approved the plan, then requested a complete project-local Markdown tracker before implementation. Created PROJECT_PLAN.md. | No application implementation started. Next: Phase 1 mixed-transport regression tests when the user resumes. |
| 2026-10-18 | User requested Phase 1 implementation. Reproduced the missing-recipient failure, implemented reliability fixes, added regression suites, and exercised local three-peer playback, host handoff, timestamp chat, and production-bundle broker recovery. | Backend tests/Clippy passed; local media retained through reconnect. One unrestricted jsdom run exposed CPU contention in the unchanged hash timing test; limiting test workers to two restored the speed check. Final gate results follow in the validation report. |
| 2026-10-18 | Completed Phase 1. | Final frontend: 89/89 tests across 15 suites, TypeScript and production build passed. Backend: 8/8 tests, Clippy all-targets and formatting passed. Local three-peer and production reconnect evidence is recorded in docs/PHASE_1_VALIDATION.md. Next: Phase 2. |
| 2026-10-18 | Implemented and built the Tauri v2 Windows foundation, embedded broker, playback adapter, scoped native media access, lifecycle hooks, and Android config hooks. Ran the bundled Windows media probe against synthetic MP4/MKV fixtures. | Frontend 99/99 across 17 suites, TypeScript/build passed; backend 9/9 and native 3/3 tests, Clippy and formatting passed; Windows native build passed. H.264 decode/seek passed, HEVC video decode failed and is now safely rejected, MKV audio-track exposure failed, and ASS/SRT visible rendering failed. Android SDK/device prerequisites are absent. Phase 2 remains open; exact next action is a libmpv Windows feasibility prototype plus Android SDK/device setup and a repeated matrix. Details: `docs/PHASE_2_VALIDATION.md`. |

## Official references consulted during planning

- Impeccable visual reference: https://impeccable.style/
- Tauri WebView runtimes: https://v2.tauri.app/reference/webview-versions/
- Tauri/Vite configuration: https://v2.tauri.app/start/frontend/vite/
- Tauri prerequisites: https://v2.tauri.app/start/prerequisites/
- Tauri desktop global-shortcut plugin: https://v2.tauri.app/plugin/global-shortcut/
- Vite port and strict-port behavior: https://vite.dev/config/server-options#server-port
- WebRTC TURN/connectivity: https://webrtc.org/getting-started/turn-server
- Android media format support: https://developer.android.com/media/media3/exoplayer/supported-formats
- Android WebView permission requests: https://developer.android.com/reference/android/webkit/PermissionRequest

External documentation can change; verify relevant APIs and version requirements during implementation rather than treating this snapshot as a dependency lockfile.
