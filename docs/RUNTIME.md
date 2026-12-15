# Running SyncVoice

Normal Windows and Android builds use the shared public service automatically.
No server address, port, database or permanent machine environment change is
needed. Keep the repository and prepared native dependencies together for these
development builds.

## Creating and joining rooms (Phase5B)

The welcome image control affects only the three illustrations. Pause keeps
the current scene; Resume restarts the8second rotation interval. WELCOME-002
supersedes the earlier automatic pause rules: typing, hover/focus, disclosures,
form entry and server connection attempts no longer stop the photos. Choosing
a scene dot resets the next interval without changing explicit Pause. Reduced
motion keeps rotation but makes transitions near-instant; Pause stays available.
Only the manual Pause control stops the loop while welcome remains mounted.

An owned Web Worker supplies timer ticks; image updates/rendering still use the
UI thread. A timer fallback supports restricted runtimes. Browser background
throttling can affect cadence; this is not a hard real-time guarantee. Entering
a room removes welcome and terminates its clock, so it does not run during video
playback. These controls are separate from room video Play/Pause. Switching
Create/Join or returning to the entry choices clears previous attempt/validation
feedback while retaining the locally entered code and nickname.
Selecting a saved nickname keeps the welcome field's dark fill, ivory text and
amber focus/caret styling; saved-info suggestions remain enabled.

Choose **Create room** on one device, enter a code and nickname, then create it.
Other devices choose **Join room** with that code and their own nicknames.
Create rejects an active code; Join reports a missing room rather than creating
one. Multiple independent rooms can run at once. Each device chooses its own
copy of the same local video; voice works before selecting media.

Click the room-code pill in the bottom dock, or use `Ctrl+Shift+C`, to copy the code.
Its tick appears only after a successful clipboard write and returns to the Copy
icon after two seconds. Copying again restarts that confirmation; entering a
new room starts with the Copy icon. A failed write never confirms success.

Creators can select **Private room**, optionally requiring approval even for
invited guests. In the participant panel, copy the invitation link. Guests
paste it into **Private invitation or approval**, or request admin approval.
If you supply both a room code and invitation, they must name the same room.
A mismatch stops locally before any approval request is sent. Correct the code,
or leave **Room Code** empty to use the invitation alone. A nonexistent room
entered without a conflicting invitation still reports **Room not found**.
Pending guests cannot see or hear the room until admitted. Invitations work by
pasting into the app; automatic OS link launching is not registered yet.

**Copy invitation** shows **Copying…** while the clipboard write is pending,
then a green **Copied** confirmation for two seconds after success. Failure
shows instructions to select and copy the link manually. Reopening the panel
or replacing its invitation clears old feedback. The participant popup is
centered over a lighter blurred backdrop; its close button stays visible while
the content scrolls. Close it with **X**, **Escape**, or a click outside it.
Focus returns to the invoking control. Blur applies to the WebView backdrop;
the separate native video surface is not a CSS-blurred image.

The creator is the admin. The participant panel exposes pending requests,
Talk/chat permissions, Remove, invitation replacement and confirmed admin
transfer. Admin cannot activate another microphone. Muting Talk ends current
capture; restoring permission requires that user to start Talk again.
Only the current admin sees a red dot on the participant button while join
requests await a decision. The dot clears when no requests remain and follows
admin ownership. Open the participant panel to approve or decline requests.
Permission changes appear at the lower right near the dock's participant button, with
**Dismiss**. Re-enabling Talk or Chat replaces the earlier disabled message;
simultaneous changes share one notice. New room-session welcomes clear old
notices. Notification text can scroll in short native controls areas while
Dismiss remains reachable; notifications do not expand the native video surface.
Talk and Chat use larger themed checkbox controls with **Allowed/Blocked**
labels. **Remove from room** uses a destructive outlined button. **Transfer
admin** opens a separate inline confirmation naming the recipient and explaining
that you give up admin controls. **Cancel** returns to Transfer without sending
the action; confirmation requires the explicit named Confirm button. A changed
target membership/session or loss of admin rights clears that confirmation.
Clock-host changes do not transfer admin. The HANDOVER-001 Windows build asks
an admin with other connected members to choose a successor before **Leave** or
normal window close. **Transfer & leave/close** waits for server confirmation;
**Cancel** keeps the admin connected. The last member exits without a chooser.

The deployed backend grants an unexpectedly disconnected admin a recovery
period of 30 seconds after the server detects the disconnection. Recovery with
the same membership before succession retains ownership. Otherwise the
earliest-admitted currently connected member becomes admin; pending requests
and offline members are ineligible. A later return does not reclaim ownership.
Permissions and pending requests remain in the room and the new admin is
announced. The user authorized publication and Render reports the updated
backend Live at commit a3116049a9c5d5a85e7710c696458f9d858caaaa. Public recovery,
late-return authorization, preserved pending requests/permissions and cleanup
checks pass; see docs/RENDER_DEPLOYMENT.md and the handover verification record.
The heartbeat/proxy may take time to detect physical loss before the recovery
period begins. Intentional transfer uses the existing server action.

The Android task-close update adds a session-scoped departure request. If the
broker receives it, it removes that membership and chooses the earliest
connected successor without waiting for recovery. Android keeps an ongoing
foreground room-presence service while connected. Both Activity destruction
and the service's Recents callback hand the authenticated request to that
service, which retries the HTTP leave request and logs its outcome without
logging room capabilities. Home and temporary backgrounding retain
membership. A force-stop or a close that cannot reach the broker uses the
ordinary disconnect path. The phone build and the broker must both include
this update.
Connection retries retain membership in
memory; Leave or app exit forgets it. When the last admitted person leaves,
the room and its credentials disappear. Kick revokes a membership, not a
permanent identity: public users can join again as new guests.

## Playback and Talk controls

DOCK-001 consolidates room identity/copy, participants and speaking status,
menus/Leave, timeline and playback/media/Chat controls into one full-width bottom
dock. No separate header or duplicate floating Chat button remains. Controls wrap
as groups on smaller windows; the full roster is always available from the
participant count. Wide native Windows reserves112logical pixels rather than the
previous224physical pixels at1x. Mid-width layouts reserve160logical pixels and
narrow layouts208, with a half-window safety cap. Windows applies display scale.
Android reserves136/184/232logical pixels for the same width tiers to fit its
48px timeline touch area, then applies density and its bottom system inset.
The visible timeline track remains6px. Video reservation remains
stable when controls idle or panels expand. Very short strips can scroll rather
than shrink targets.

Windows native Play/Pause/Seek and overlay restore, plus Android emulator portrait,
landscape,48px targets, font-scale1.3 and keyboard checks are recorded in
test-artifacts/pre-release/dock-001. The emulator does not exercise embedded mpv;
physical-phone native layout/audio acceptance remains a separate checkpoint.
Landscape emulator evidence uses the actual Android WebView compositor after a
fresh activity start, excluding system bars. The stale headless whole-display
framebuffer and its live-rotation transition are not accepted.

In a room, use the bottom dock's menu for commands/settings and its participant
count for readiness and connection details. The subtitle/audio/source buttons
use the same actions as keyboard shortcuts. The installed phone APK includes
these controls; the Windows launcher uses the rebuilt development executable.

RANGE-001 adds an amber completed portion and a contrasting gray remainder to
the playback and volume rails. Playback fill follows the current position or
local scrub preview; a completed drag sends one shared seek. Muting clears the
volume fill, and unmuting restores the selected level. Seeking is disabled and
gray until this device has a selected video with a positive, finite duration,
and remains disabled on playback error. Clicking the disabled rail cannot send
a sync request. Volume remains available before media selection. Windows native
verification is recorded in test-artifacts/pre-release/range-001; this revision
has not been installed or accepted on a physical phone.

MIC-001: a remote avatar shows a gray crossed-microphone badge when that peer
reports their mic muted. An open mic keeps the current unbadged avatar, even
while silent; speech rings continue to reflect detected voice. Nickname hover
is unchanged and avatars remain informational. Updated clients publish capture
state immediately on Talk start/stop, then refresh it with existing readiness
reports. Old clients and stale reports have unknown mic status, not an inferred
mute. Both peers need the updated client for this status; the existing broker
needs no update. Current verification uses two Windows instances and synthetic
microphones; Android/physical audio is not newly accepted.

- `Ctrl+K`: search commands; `Ctrl+,`: settings and keybindings; `?`: shortcut reference.
- `Space` or `K`: Play/Pause; arrows: seek5s or adjust volume; `J`/`L`: seek10s.
- `0`–`9`: jump to0–90% of the video; `M`: mute video; `Ctrl+Shift+C`: copy room code.
- Hold `T` to talk; release mutes even if focus changes. `Shift+M` toggles the
  microphone. The bottom Talk button supports holding and tapping; avatars stay
  informational. Focus loss/suspension releases capture.
- `C`/`V`/`B`: toggle subtitles/cycle subtitle/cycle audio; `[`/`]`: subtitle
  delay in0.1s steps; `Ctrl+O`: video; `Ctrl+Shift+O`: external subtitle.
- `Enter` outside controls opens/focuses chat. In chat, `Ctrl+Enter` inserts a
  timestamp and `Enter` sends; `Shift+Enter` adds a newline. `Ctrl+Shift+M` toggles
  chat even from its composer. `Esc` closes emoji/reaction choices first, then
  chat. Normal typing, selection and IME take priority.
- `F`: fullscreen; `Esc`: close the current panel, then chat, then exit fullscreen.
  Right-click or the context-menu key opens the player menu; text fields retain
  editing actions. Android users can open the same actions through touch menus.

Focus a shortcut field and press a replacement combination. Conflicts are
reported; Backspace clears a binding and Reset restores defaults. Volume,
ducking and shortcuts are device-local preferences. No room state is persisted.
Phone shortcut editing is intended for an attached keyboard; touch menus expose
the actions directly.

CHAT-001 uses compact content-width bubbles: your messages on the right, other
participants on the left. Double-click a message to reply, or open its smile
action and choose Reply. A quoted reply can jump back to the original message.
Hover/focus reveals only the message's smile action. Click it to open the single
reaction picker; wheel scrolling, horizontal trackpad input or a touch swipe
reveals more emoji. Reply remains at the end of the picker. Clicking outside,
scrolling the conversation, choosing Reply/reaction or switching away closes it.
Select your reaction again to remove it. Reaction counts are small24px badges
overlapping the bubble edge, with larger invisible click/touch targets. A quoted
excerpt scrolls to its original and highlights it briefly; reduced motion uses
instant positioning. Navigation never opens the reaction picker. The composer smile
opens an emoji picker; typed/system-keyboard emoji also work. Reactions and replies
use session-validated, permission-checked chat packets over the normal direct/
fallback paths. They remain ephemeral, within the retained500message window;
earlier history is not downloaded on Join, and missing reply originals show as
unavailable. Older clients display reply text but do not support reaction actions.
Both participants should use updated apps. No broker deployment is required.

CHAT-003 keeps player/edit context menus out of the chat pane, including its
composer and keyboard context-menu shortcut. Right-click outside chat retains
the player menu. Closed Chat shows a red dot for new messages from other people.
When reading older messages, the down button above the composer jumps to latest;
new incoming messages add a count to that button without moving the reading
position. Reaching the bottom, or opening chat at latest, marks them read.
Own messages and reactions do not count as unread. These per-room indicators
remain in memory only and reset when leaving the room.
The latest jump uses smooth scrolling, or immediate scrolling with reduced
motion. When its focused button disappears, Windows returns focus to the
composer; Android returns focus to the pane without opening the keyboard.

CHAT-004 bounds reactions under a message to the first emoji/count and a +N
action for the remaining reactions. Identical emoji stay grouped. Hover either
control to see names; the first badge retains its quick add/remove action.
Choose +N to inspect the scrollable emoji/name list above the composer. X or
Escape closes that list. Only your own entry offers Remove; blocked chat permits
inspection while preventing reaction changes. Reactor names stay in room memory,
including a saved name after a participant departs; leaving clears chat state.

CHROME-001: click outside the chat pane to close it. That click is consumed,
so it does not also activate playback or a dock control; the draft survives.
Right-click/Context Menu/Shift+F10 on the dock opens no player menu. The player
area retains its menu, positioned from its measured dimensions within viewport
padding. Short windows scroll the menu internally, and resizing reclamps it.

The roster separates sampled file matching from player readiness and expires
stale reports. Its sync RTT and estimated drift are not audible voice latency.
Tight synchronization and physical timing remain unaccepted; relay-run software
offsets are recorded honestly in `docs/PHASE_5A_VALIDATION.md`. Room creation,
private admission and admin controls are documented above. Phase6 adds the
progressive welcome and responsive room surfaces without changing those actions.

## Windows application

After a native build (`rtk proxy npm run native:build` in `frontend`):

- Double-click **SyncVoice.cmd**, or open the bundled `syncvoice.exe` directly.
- Open the updated SyncVoice APK on the phone.
- Create a room on one device and Join it from the other with the same code and
  each user's nickname, then choose the same local video. The app supplies the
  server address; there is no broker field.
- Microphone selection is available under the collapsed Microphone settings.

In the room, the dock's avatars show participants and microphone/speaking
status. Hovering shows the participant's nickname. Avatars are informational and
cannot activate the microphone; use the Talk button in the bottom controls for
press-and-hold speaking. Existing Talk-button and keyboard behavior is retained.

Talk is available before selecting a video. It requests microphone access and
pauses the room; a participant with no selected media must stay on the empty
state without a video-buffering overlay. Releasing a held Talk button closes
capture. TURN configuration is a separate connectivity requirement for networks
where WebRTC cannot connect directly; Phase5 remains the broader controls work.

The shared address lives in `config/connection.json` and is compiled into both
native apps. It is currently `https://syncvoice-server.onrender.com`. Changing
this configuration requires rebuilding/distributing the apps; it is not a user
preference. Public broker instance IDs are not pinned across service restarts.
Render Free may take about a minute to wake after inactivity. During initial
entry the app shows a waiting status and retries automatically; that alone is
not proof of an internet fault. One public readiness request can wait 75 seconds,
while the complete initial readiness/socket/retry attempt has a five-minute budget.
The countdown shows the remaining time across retries. Cancel connection aborts
the attempt immediately. After the budget expires the app stops
trying, explains that the server or connection may be unavailable, and enables
Create/Join for another attempt with the entered code/nickname retained.
In a short window, scroll the form to see the countdown and Cancel action.

Temporary hosting errors and the configured public host's HTML loading page
are retryable. Valid identity/version/instance and admission failures still stop
with their specific error. Accepted admin-pending/welcome messages end the
startup budget; established-room reconnect and approval deadlines stay separate.
Opening Windows does not wait for server readiness. This client behavior does
not remove Render's hosting delay; no keep-alive/payment/plan change is made.
Warm playback scheduling is unchanged. See CONNECT-001 in PRE_RELEASE_TESTING.md.

Connection messages distinguish evidence from guesses. After a failed request,
a device-reported offline hint produces **Your device appears to be offline**
with Wi-Fi/mobile-data guidance. A hosting response instead keeps a server
message; other network/DNS/timeout failures do not assert that internet is down.
The device hint is heuristic, so it never disables entry or blocks a successful
identity probe by itself. Automatic retries and Cancel remain available inside
the initial budget. CONNECT-002 records controlled Windows verification and
its limits; this is not proof from a physical network-disconnection test.

Public room transport and prior ExpressTURN media/voice functional gates are
verified, with timing/topology limits in docs/TURN_VALIDATION.md. Selecting the
same local file does not transfer it. Phase5B device acceptance is recorded
separately in docs/PHASE_5B_VALIDATION.md.

Windows disables WebView2's built-in browser right-click menu, including its
Print/Share/Inspect entries. This is a native Windows setting, not a blanket DOM
contextmenu blocker, so future SyncVoice-specific context actions remain
possible. Actual native getter, trusted right-click events, text entry and reload
were checked in `test-artifacts/windows-context-menu/gate.json`. Reopen the
rebuilt Windows app to pick up this setting; Android is unaffected.

## Explicit local development modes

### Two or three desktop clients on one laptop

Double-click `SyncVoice-Test.cmd` in the project root to open three independent
Windows clients. For two, run `rtk proxy node scripts/start-desktop-test.mjs 2`
from the project root (or `SyncVoice-Test.cmd 2` in a terminal). The helper uses
the normal public service; it does not start a separate private/LAN room broker.
Each client has a separate WebView2 profile so nickname/preferences do not share
storage. Startup records are under `test-artifacts/manual-desktop/run-*/launch.json`.

1. In the first window, Create a public room with an unused code and nickname
   `Host`. In the others, Join that code as `Guest2` and `Guest3`.
2. Choose the same local video in each window; the same file path is fine.
3. Play in one window, Pause in another and seek from the third. All admitted,
   ready clients should follow. Send chat from each, then check leave/rejoin.
4. Keep microphones muted for the playback checks. Voice listening is better
   checked on separate devices with headphones than three outputs on one laptop.

Close the test windows when finished. Ctrl+C in its launcher stops only the
clients owned by that run; ordinary SyncVoice instances are not adopted/stopped.
The helper retains its isolated test profiles for inspection.

All three windows use the laptop's current network. This validates multi-client
function, not different-Wi-Fi/NAT reachability or real multi-device timing. For
the latter, run compatible desktop apps on two actual computers, with one on
another Wi-Fi or phone hotspot, and use the same public room code. No LAN IP,
port or broker entry is required. Playback actions have the broker fallback;
voice/DataChannel connectivity uses direct ICE with TURN fallback. Successful
three-window startup does not certify that external network test or physical
latency. Render Free can need its documented cold-start wait.

Private and LAN brokers remain deliberate developer options. They are not the
normal Windows/phone join flow. For a private desktop session:

```powershell
rtk proxy node scripts/start.mjs app --mode=private
```

`SyncVoice-LAN.cmd` starts an explicit LAN host and prints its endpoint in the
console. The normal APK continues to use the public service. Use the Android
development launcher below to supply that development session's endpoint, or
build a deliberately configured test APK using Vite endpoint variables.

If there are several LAN interfaces, the launcher lists their addresses. Select the one shared with your phone:

```powershell
rtk proxy node scripts/start.mjs app --mode=lan --host=192.168.1.5
```

The address above is an example; use your computer's current address. LAN reachability depends on network isolation and Windows Firewall. The launcher does not change firewall rules. Private mode listens only on loopback. LAN mode explicitly listens on IPv4 interfaces and advertises the address you chose. Broker identity detects a wrong service/version/instance; it is not authentication or a reason to expose an unauthenticated broker to the public internet.

Close the app to stop its owned embedded broker. Use Ctrl+C in the launcher console for coordinated child-process cleanup; other apps/listeners are left alone.

## Development

### Android emulator and UI updates

Use Android Studio **Device Manager**, not New Project. Start the existing
**Medium_Phone_API_37.0** virtual device. The tested instance is `emulator-5554`
(x86_64/API37). The project remains SolidJS/Rust/Tauri; Java/Kotlin project
templates are unrelated to opening it.

For an offline bundled UI build and install, run from the project root:

```powershell
rtk proxy powershell -NoProfile -File scripts/android.ps1 build -Target x86_64
rtk proxy .tools/android-sdk/platform-tools/adb.exe -s emulator-5554 install -r frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

For repeated UI edits, use the existing development launcher below with
`--device=emulator-5554` and the computer's current LAN IPv4. Vite updates the
running development WebView as frontend files change, so routine CSS/TSX edits
do not need another bundled APK install. Native Kotlin/Rust, manifest and plugin
changes still require rebuilding. This development path requires the emulator
to reach the chosen host; the completed Phase6 UI evidence uses a bundled APK,
not a verified hot-reload session.

```powershell
rtk proxy node scripts/start.mjs android --mode=lan --host=192.168.1.5 --device=emulator-5554
```

Do not add `--native` or `-MpvProbe` to an x86_64 emulator build: the pinned
Android libmpv input is ARM64 only. The emulator covers layout, forms, focus,
keyboard and room UI. Physical ARM64 playback, Bluetooth quality, real microphone
routing, mobile-data connectivity and physical synchronization require the phone.
Keep the existing phone APK for those checkpoints; no Phase6 phone install is
required for routine visual work. Debug universal APK outputs may retain other
previously built ABIs; Phase6 copies the tested x86 UI and ARM64 native outputs
to separate named artifacts before another build overwrites the common path.

Run from the project root:

```powershell
# Browser development; owns a standalone broker and a strict-port Vite server.
rtk proxy node scripts/start.mjs web
# Windows development; Tauri receives exactly the URL Vite started on.
rtk proxy node scripts/start.mjs windows
# Android development; JDK/SDK/NDK paths are selected from .tools for this process.
rtk proxy node scripts/start.mjs android --mode=lan --host=192.168.1.5 --device=RF8M60NQXJT --native
# Use a compatible existing broker; this launcher never stops the remote host.
rtk proxy node scripts/start.mjs windows --mode=remote --broker=https://broker.example.com
```

`npm run dev` and `npm run native:dev` in `frontend` delegate to the same launcher. Use these coordinated entry points so Tauri receives the selected development URL. Android development must use a reachable host; plain HTTP development origins may not provide secure-context microphone APIs. Bundled APK permission/voice checks use the trusted app origin; do not infer them from an HTTP development page.

Frontend preference is1420, backend preference is0 (OS-assigned). `--frontend-port=1420` and `--broker-port=38471` set preferences. Occupied preferred ports are left alone: the launcher coordinates a new Vite port with Tauri, while the broker requests an assigned port. Vite itself uses `strictPort:true`, so it cannot silently drift. Selection has a bounded retry for the small close/bind race; a failed startup cleans its owned children.

The launcher probes `/__syncvoice_dev_runtime` and `/api/runtime` before accepting readiness. The frontend verifies broker identity before each WebSocket attempt, with cancellation and bounded network retry. Invalid service/version/owned-instance checks stop joining with an actionable error. Browser endpoints use an explicit configuration or same-origin `/api` and `/ws` proxy; no frontend-port guessing remains. Remote HTTP/WS bases must describe the same root server.

Stop with Ctrl+C. Only the launcher's child processes are stopped, in reverse order; the managed broker receives a graceful stdin shutdown and cancels upgraded sockets/ephemeral rooms. No global process-name/port killing is used.

## Direct configuration

The `.env.runtime.example` file documents process-local native/standalone settings; it is not loaded automatically by Rust. `frontend/.env.example` documents optional explicit Vite endpoint overrides. Prefer launcher arguments for development so old shell variables do not silently change the selected broker.

Native standalone/embedded settings:

| Variable | Meaning |
| --- | --- |
| SYNCVOICE_BROKER_MODE | Native Windows default is remote; explicit private/lan retained. Standalone backend default remains private; public hosting uses server. |
| SYNCVOICE_BROKER_PORT | Preferred0..65535;0 is assigned; occupied preferences fall back |
| SYNCVOICE_LAN_HOST | Reachable advertised IPv4 required for LAN mode |
| SYNCVOICE_BROKER_URL | Optional explicit root HTTP(S) override for native remote mode; otherwise uses config/connection.json |

Packaged/native builds have no Vite port. Explicit desktop local mode discovers
its embedded endpoint through IPC. The phone and normal desktop app share the
public default. Address overrides belong to developer/operator configuration,
while room/peer/signaling state remains ephemeral in RAM. Historical Phase2–4
Android runners that entered a broker field need migration to explicitly
configured development builds before reuse; their recorded results remain
historical evidence. The current shared-default gate is
`scripts/verify-public-native.mjs`.
