---
version: 1
slug: "frontend-src-app-tsx"
primary_target: "frontend/src/App.tsx"
related_targets: ["frontend/src/components/WelcomeScreen.tsx","frontend/src/components/WelcomeArtwork.tsx","frontend/src/index.css","frontend/src/components/ChatSidebar.tsx","frontend/src/components/ControlBar.tsx","frontend/src/components/RoomAdminControls.tsx","frontend/src/components/CommandOverlay.tsx","frontend/src/components/LeaveRoomControls.tsx","frontend/src/core/roomExit.ts","frontend/src/core/nativeRuntime.ts","frontend/src/store/roomStore.ts"]
---

# Phase6 surface direction

Mode: Operate. Scope: installed Windows/Android welcome, theater chrome, chat
and room/admin panels. The approved plan settles the headline, restrained warm
cinematic palette, logo preservation, bundled landscape and low-latency priority.
The user's standing instruction authorizes routine composition decisions.

## Direction contract

ANDROID PORTRAIT CHAT: Loaded media occupies a full-width 16:9 viewport
at the safe top, with Fit/Fill/Stretch preserved. Opening chat, showing
the IME and closing chat keep that rectangle stable. One 56px horizontal
controls row below the video replaces the expanded dock while portrait
chat is open. Retain every action, scrolling, 48px targets and Talk capture
semantics. The chat and composer fill the remaining visible height.
Keep empty-room full-screen chat and the existing landscape/desktop split.
Native SurfaceView and WebView portrait geometry must agree.

THESIS: A quiet invitation to a shared evening, followed by familiar Create/Join
forms. Retain the user's logo. Avoid a marketing page or permanently busy player.

OWN-WORLD: Matte ink ground, ivory Onest type, warm amber primary actions,
hairline panel boundaries and original movie/anime scenes. On2026-11-01 the user
kept the layout but rejected the riverside image as unrelated. Replace it with
three original scenes: friends sharing a movie, space adventure and rooftop
cinema. This supersedes only the earlier artwork choice, not the layout/world.

STORY: Choose Create or Join, reveal only the needed entry fields, then choose
this device's video. Privacy, invitation, approval and microphone controls remain
explicit and secondary. The existing room protocol is unchanged.

CONNECT-001 ENTRY: Initial Create/Join uses neutral status copy, automatic
retry and an explicit Cancel connection action for a total startup budget of
two minutes. Keep the entry action disabled while connecting; show the bounded
wait hint and retain local form values after cancel or timeout so retry is
straightforward. Use the existing warm waiting treatment rather than the rose
terminal error panel. Wrong-service/version/instance and admission failures
remain terminal. The startup budget ends on room welcome or pending admin
approval; established reconnect and approval behavior remain separate.
Evidence is controlled delayed-start recovery/cancel and terminal-error checks
in the actual Windows Tauri app, with a narrow-width preview. It does not
establish a live Render cold start or updated Android APK acceptance.

CONNECT-002 CAUSE MESSAGING: Render the actual retry message in the existing
warm status live region. A failed readiness request plus the device's offline
hint shows qualified "Your device appears to be offline" guidance. The hint
is heuristic: server responses keep their server-specific status, successful
readiness is accepted despite a false hint, and unknown failures do not assert
no internet. Preserve Cancel, form retention and
terminal identity/admission errors. Controlled Windows checks separately
inject a failed fetch with an offline hint and an HTTP 503 response; both
recover and pass trusted Cancel/form-retention/terminal-error checks in
test-artifacts/pre-release/connect-002/report.json and connect-001/report.json.
Current initial entry uses a five-minute budget with a countdown next to
Cancel. The countdown follows the connection's original deadline across
retries and ends on admission, pending approval, cancellation or failure.
Short windows may require scrolling to reach these controls.

These checks do not establish actual network-disconnected, live Render
cold-start or Android acceptance. No visual tokens or layout change.

JOIN-001 ROOM AGREEMENT: Keep a nonempty trimmed, uppercased Room Code
authoritative when an invitation is also supplied. Compare it case-insensitively
with the parsed invitation room before joinRoom or nickname preference writes.
On conflict retain both values, focus Room Code and reuse the existing rose alert:
"Room code does not match this invitation. Check the code, or clear Room Code to
use only the invitation." Do not infer that the typed room is absent; it could
exist. Matching typed codes proceed, and an empty code still uses the invitation
room. Preserve explicit request-approval opt-in and the server's code-only
"Room not found" rejection. Parser, backend and protocol behavior are unchanged.

Two actual Windows clients/private broker establish zero WebSockets and no admin
request for mismatched pairs with approval opt-in off and on, retained fields
and Room Code focus, missing code-only room rejection, corrected approval and
admission, and invitation-only entry with the existing explicit approval opt-in.
Evidence: test-artifacts/pre-release/join-001/report.json and three captures;
fresh docs/JOIN_001_REVIEW.md (disposition: ship). Thirty-four affected tests,
full frontend 219 passed with 1 optional skip, TypeScript and final Windows build
pass. The 393px capture is a narrow Windows preview, not Android acceptance.
Invitation capability masking is visual and test-only; the production field
remains readable/selectable. No database, media or microphone change or new
acceptance is inferred. Preserve the incumbent world, 13 colors, seven previews,
bundled assets, layout and earlier fixes; no new composition or quality card.

FIRST VIEWPORT: Logo above a left landscape and right two-line headline, short
supporting sentence and two full-width actions. Phone: short landscape above
the same task. Opening a form hides the phone landscape and focuses room code.
The signature interaction is that transition from shared-evening scene to task,
then complete removal of welcome imagery when the room opens.

LAYOUT-001 ENTRY SCROLL: Preserve the landing composition. Above 760px, an open
entry form uses a bounded, top-aligned desktop row below the brand. Keep artwork
and brand fixed while invitation/microphone disclosures expand or the task
scrolls. The task column owns vertical scrolling, with a stable scrollbar gutter
and 6px inline clearance for the existing focus outline. Entry artwork height is
the minimum of 67dvh, 620px and the measured viewport height minus 180px; remove
its minimum height so short windows fit. At 760px and below restore block flow
and outer-page scrolling, remove the nested scroll/gutter/inline clearance and
keep artwork hidden during entry. Preserve room-entry and disclosure semantics.
Actual Windows geometry captures at 1280x800 and 1024x600 keep artwork/brand
stable through disclosure expansion and task scrolling. The 393x852 case is a
narrow Windows preview with hidden entry artwork, outer-page scrolling and no
horizontal overflow. Evidence: test-artifacts/pre-release/layout-001/after/.
This does not establish Android, physical media or performance acceptance.

WELCOME-002 FEEDBACK AND MOTION: Switching Create/Join, Back and a new entry
choice clear local validation and server errors while retaining entered fields.
The user's explicit slideshow instruction supersedes ART-001/ROT-001 automatic
pause rules. Keep the three optimized bundled stills, 8second interval, 400ms
opacity transition and compact scene buttons. Only manual Pause stops cycling
while welcome remains mounted, including during form interaction and connecting.
Hover, focus, form entry, hidden document and reduced motion do not pause it.
Manual scene selection resets the next interval while preserving explicit Pause.
Reduced motion uses the existing near-instant transition override; Pause/Resume
remains available. A welcome-owned Web Worker runs the clock with a bounded timer
fallback if workers fail. DOM updates remain on the main thread; browsers may
throttle background workers. Unmount terminates the worker, clears fallback timers
and gates queued ticks. Welcome artwork and its clock are absent during watching.
Actual private-broker Windows checks prove a missing-room Join rejection clears
on trusted Create selection with fields retained, identify the worker target,
and confirm scene advancement during interaction/held readiness, Pause/Resume,
reduced motion and join teardown. Evidence:
test-artifacts/pre-release/welcome-002/report.json and its three captures.
This does not establish Android rebuild, physical media or network acceptance.

AUTOFILL-001 ENTRY PAINT: Keep saved-information support and nickname
autocomplete. Autofilled entry inputs use ivory text fill, an amber caret and
a dark elevated inset fill to cover Chromium's protected pale background.
The inset fill is functional paint coverage, not decorative elevation; preserve
the normal border, radius, layout, 48px height and existing amber focus outline.
Ordinary editing and all entry handlers remain unchanged.

Matched before/after checks in the actual Windows WebView force Chromium's
autofill pseudo-state through CDP using synthetic nickname data. Desktop and
narrow Windows captures retain the value, dark effective paint and no horizontal
overflow; the focused capture retains the 2px amber outline. Clearing the forced
state and editing restores the normal field treatment. Evidence:
test-artifacts/pre-release/autofill-001/{before,after}/report.json and the three
after captures; fresh scoped review docs/AUTOFILL_001_REVIEW.md (disposition: ship).
Sixteen affected existing tests, TypeScript and the Windows build pass. This
does not establish manual saved-profile selection or Android acceptance; narrow
captures are Windows width previews. Keep the incumbent world, 13 palette tokens,
seven component previews and original assets; no new composition or quality card.

COPY-001 ROOM-CODE FEEDBACK: Keep the existing chip geometry, mono code and
Copy/emerald Check icons. A newly mounted identity group starts ready to copy, regardless of any
older command notice. Only a successful clipboard write for the current attempt,
room, local peer and mounted identity group shows Check and the accessible "Room code
copied" label for two seconds. Repeated success restarts the interval; a new
attempt clears confirmation and failure never confirms. Room/local-peer changes
and unmount clear feedback and its timer; stale completions cannot confirm a
newer attempt or identity group. Chip, command menu and Ctrl+Shift+C retain one command.
Actual Windows checks and four captures establish initial Copy, resolved-write
confirmation, timed reset and fresh-room isolation; the report also records
repeat/keyboard copies and an injected write failure. Evidence:
test-artifacts/pre-release/copy-001/report.json and docs/COPY_001_REVIEW.md
(disposition: ship). This does not establish Android acceptance, actual OS
clipboard denial or clipboard readback. No visual tokens, assets or layout change.

INVITE-001 PARTICIPANT POPUP: The user's explicit request authorizes the narrow
exception to the incumbent no-backdrop-blur direction: center only the participant
popup over a lighter 40% ink shade (rgba(8, 8, 10, 0.4)) with 8px WebView backdrop
blur. Keep the panel opaque, capped at 640px and viewport height minus 24px, with
12px outside clearance. The opaque sticky heading retains a bordered 48px SVG X
while long content scrolls. Other command panels retain their opaque content,
unblurred shade and top alignment; context menus retain bounded pointer positioning.
Native libmpv geometry stays unchanged. Its separate surface means CSS backdrop
blur does not establish blur of movie pixels.

Keep Copy invitation and Replace invitation paired with 48px minimum targets,
wrapping at narrow widths. Copy invitation disables with "Copying…" while pending;
only a successful current clipboard write shows the emerald Check and "Copied"
for two seconds. Repeat success rearms the interval. New attempts, replacement,
link/admin changes and unmount reset it; stale completions are ignored. Errors
show nearby keyboard-copy recovery without false confirmation. The production
invitation input remains readable/selectable; screenshot masking is harness-only.
Outside pointer dismissal prevents its default action; X and Escape also close.
Restore invoking focus after inert clears, with a microtask retry that does not
steal focus from a replacement panel. Preserve room/admission/admin semantics.

Actual Windows checks and seven captures cover desktop, 1920px, short/narrow
Windows previews, copied/error states and long-content heading/close reachability.
The report records successful write/reset/repeat, fresh-open isolation, injected
failure recovery, outside/X/Escape dismissal and focus restoration. Evidence:
test-artifacts/pre-release/invite-001/report.json and docs/INVITE_001_REVIEW.md
(disposition: ship). Final affected tests: 20 passed; full frontend: 209 passed,
1 optional skip; TypeScript and Windows build passed. No Android device/new APK,
native movie-pixel blur, physical media or performance acceptance is established.
The incumbent world, tokens, assets, welcome composition and other layouts remain.

ADMIN-001 PARTICIPANT CONTROLS: Retain INVITE-001 popup centering, lighter
blurred backdrop, sticky heading/X and invitation feedback. Talk/Chat use 48px
minimum elevated, bordered labels containing 20px native checkboxes with amber
accent and dark color scheme. Explicit Allowed/Blocked text accompanies the
native checked state; checked labels have an amber boundary. Keep native label
click/keyboard semantics and permission commands. The two-column grid uses an
8px gap and stacks at 420px and below.

Moderation actions are visibly bordered 48px buttons that wrap/stack as needed:
rose Remove from room and secondary Transfer admin. Requests use filled amber
Approve and bordered Decline. Transfer replaces the participant's normal action
row with a bounded amber-bordered inline confirmation, names the recipient and
explains the loss of the current admin's controls. Use distinct amber Confirm
and secondary Cancel. Focus Cancel initially and restore Transfer on Cancel.
Key confirmation by peer/session and clear it on loss of admin ownership or
matching membership changes.
Preserve room/admission/media/shortcut semantics and native libmpv geometry.

Actual two-client Windows checks using a local private broker establish real
permission click/keyboard round trips, disabled/restored guest controls, Cancel
focus/restoration, confirmed admin transfer and removal. Four Windows viewport
previews at 1280x800, 829x724, 1024x600 and 393x852 establish 48px targets and no
horizontal/member overflow. Evidence: nine final captures and executable hash
in test-artifacts/pre-release/admin-001/report.json; fresh scoped review in
docs/ADMIN_001_REVIEW.md (disposition: ship). Fourteen focused tests, full
frontend 211 passed with 1 optional skip, TypeScript and final Windows build
pass. Only scoped target-height/dark-checkbox CSS changed after the full
behavioral suite; final Windows runtime checks cover those corrections. No
Android device/new APK, media, microphone, physical audio or network-latency
acceptance is inferred. Keep the incumbent world, 13 color tokens, seven
component previews and original assets; no new composition or quality card.

NOTIFY-001 APPROVAL AND PERMISSION FEEDBACK: Attach a static red dot to the
existing participant action only for the current admin with pending requests.
Use a 12px outer circle, 8px red center and 2px dark surface border; absolute
positioning preserves button geometry. Provide the pending count accessibly.
Decisions and loss of ownership clear the signal; it follows admin transfer
when the successor has pending data. This tiny contextual status adds no
decorative palette token or animation.

Compare the current local session's Talk/chat permissions in both directions.
Replace an undismissed disabled message when permission is enabled, combine
simultaneous changes, avoid duplicate/stale-policy replay and clear feedback
on new-session welcome. Retain the existing status live region outside the
inert shell, z-index 150 and Dismiss. The original upper-right/header-relative
placement is superseded by DOCK-001 below: the notice now sits at the bottom
right near Participants. Retain its 360px maximum width bounded by safe
viewport width/height. Long text scrolls independently of the at least 48px
Dismiss target; never expand libmpv geometry. The separate command notice
remains at the bottom for command feedback.

Two actual Windows clients/private broker plus one pending protocol client
establish approval arrival/decision, non-admin badge absence, admin transfer,
undismissed chat disabled-to-enabled replacement and Dismiss with chat open.
The 393px case is a narrow Windows preview. Three 1280x224 captures show only
the native controls WebView, not the whole movie window: a paused synthetic
fixture retains controls geometry/player session and synthetic long text
scrolls while Dismiss stays visible. Test chat was explicitly closed through
its existing handler before fixture setup; chat-close pointer behavior is not
accepted here. Evidence: test-artifacts/pre-release/notify-001/report.json,
verification.json and eight captures; fresh docs/NOTIFY_001_REVIEW.md
(disposition: ship). Thirty-two affected tests, full frontend 216 passed with
1 optional skip, TypeScript and final Windows build pass. No microphone,
audible media, physical latency, public cross-network or Android acceptance
is inferred. Preserve the incumbent world, 13 colors, seven previews, original
assets and earlier ADMIN-001, INVITE-001 and AUTOFILL-001 rules; no new
composition or quality card.

HANDOVER-001 ADMIN EXIT: Intentional admin Leave or normal Windows close opens
"Choose the next admin" when other admitted participants remain. Reuse the
centered opaque participant panel, 40% ink scrim, 8px WebView blur, safe scrolling
and sticky heading with bordered 48px X. This approved extension supersedes the
participant-only wording above for this chooser; other panels keep their existing
backdrops. Successor rows are elevated bordered 48px labels with 20px native amber
radio controls, an amber selected boundary and wrapping names. Key selection by
peer/session and clear it if that membership disappears. Pending guests are not
successors. Use amber "Transfer & leave" or "Transfer & close," disabled until a
current successor is selected and connected. Show "Transferring…" while awaiting
server confirmation; disable selection and dismissal during that operation.
Errors retain the room and use existing alert copy. Before transfer starts,
secondary Cancel, X, Escape and outside dismissal cancel the exit. The last
member exits immediately. Preserve native playback geometry and room shortcuts.

Unexpected admin loss begins a 30-second recovery period after server detection,
not at an assumed physical disconnect instant. Reconnect before succession retains
admin; afterward the earliest-admitted connected member succeeds, excluding
offline members and pending guests. A late return does not steal ownership back.
Permissions, pending requests, ephemeral cleanup and independent clock-host
election remain intact. Away copy says "requests wait for an admin." Policy
ownership changes name the new admin in the existing room notice. While any modal
command panel is open, hide that notice without clearing it; reveal its current
value after closing the panel so it cannot occlude X. Context menus and chat
retain the existing notice behavior.

Three actual Windows apps/private broker establish Cancel preservation, transfer
and Leave, normal-close Cancel, transfer and close, forced-loss succession and
last-member cleanup. Desktop/short/narrow Windows previews have 48px successor
targets and no horizontal overflow. Evidence:
test-artifacts/pre-release/handover-001/windows/report.json. The narrow preview
is not Android evidence. Full frontend 225 passed with one optional skip before
the final notice-queue correction; 35 affected tests, TypeScript and Windows build
passed after that correction. The fresh scoped review is docs/HANDOVER_001_REVIEW.md.
The user subsequently authorized the four verified backend files for GitHub/main
and the existing Free Render deployment. Commit a311604 is Live; public WSS
checks pass for early recovery,30second succession, exclusion of offline/pending
members, preserved requests/permissions, no late reclaim, explicit transfer and
room cleanup. Public signaling/fallback smoke also passes. Reports:
test-artifacts/pre-release/handover-001/public.json and public-smoke.json.
This supersedes the review-time publication blocker; the earlier rejection was
resolved by explicit authorization. No Android device,
physical media/audio, latency, cross-network or endurance acceptance is inferred.
Preserve Warm Analog Cinema, 13 colors, seven previews, Onest, original yellow/cyan
logo and bundled assets; no new composition, card or system tokens.

DOCK-001 CONSOLIDATED ROOM CONTROLS: The room has one full-width bottom dock,
replacing the separate header, floating avatar dock and duplicate Chat action.
The timeline shares its row with sampled-fingerprint/connection status. Group
original logo and bounded copyable room code, playback/skip/Talk/volume, compact
voice identities, media/track/Chat/fullscreen actions and Participants/menu/Leave
in the action area. Preserve the existing command registry, two-second current
copy confirmation, admin-only approval dot, Talk safety and admin-exit chooser.
Long room codes ellipsize visually while copying the full value. No palette,
font, asset or focus-behavior change is introduced.

At widths at least 1100px, action groups use one horizontal row; below that,
two action rows separate identity/participants from playback/tools. At 760px
and below, three action rows keep identity/participants, playback/Talk and media
tools reachable. The timeline remains above those action rows. Hide inline
volume below 1100px while retaining commands; compact fingerprint labels at
the same breakpoint. Hide the diagnostic status group at 760px and below,
with details available in the full participant panel. Voice presentation shows
the local avatar plus at most two remote avatars and a +N count; the complete
roster remains in Participants. At 760px and below keep only the local avatar;
at 380px and below hide the avatar group. Avatars stay informational.

Windows native strip reservation follows logical width: 112px at least 1100px,
160px above 760px and 208px at 760px or below, scaled to physical pixels.
Android uses 136px, 184px and 232px at those thresholds, converted using density
plus the bottom system inset. Its extra 24 logical pixels accommodate the
coarse-pointer timeline input's actual 48px target with a 6px visible track.
Both cap reservation at half the window height. Idle and expanded overlays never resize the video
reservation. Chat starts at the top safe area without a header offset and
follows the measured keyboard-visible viewport. Room permission/admin notices
move to the bottom right near Participants, retaining scrolling, Dismiss and
the HANDOVER-001 modal queue. Command feedback stays separate.

Actual Windows checks use a long room code and eight synthetic members at
1280x800, 1920x1080, 900x700, 393x852 and 852x393 without horizontal overflow.
Narrow and landscape Windows widths are previews. Real MKV Play/Pause/Seek and
overlay restoration pass with a 1280x112 native controls viewport, reclaiming
112px from the former 224px reservation at that width. The controls-only
native-strip.png and unobstructed whole-window native-window.png distinguish
the two views. Evidence: test-artifacts/pre-release/dock-001/windows/report.json
(passed), desktop.png, wide.png, medium-preview.png, narrow-preview.png,
landscape-preview.png, native-strip.png and native-window.png.

The initial rebuilt Android x86_64 APK was installed and checked in the actual
emulator. Portrait, fresh-activity landscape, system font scale 1.3, at least
48px action buttons, no horizontal overflow, participant-panel reachability and
the chat composer above the real keyboard passed; settings were restored. The
settled portrait and fresh-activity landscape captures are emulator UI evidence.
Live rotation of the headless emulator framebuffer remains unaccepted.
The review's timeline-only correction increases the actual range input from
24px to 48px on coarse pointers and adds 24 logical pixels to Android's native
strip tiers. Final rebuilt APK confirmation reports48px actual seek targets in
portrait, landscape and font-scale1.3 with no overflow; Windows retains112px.
Scored review disposition ship in docs/DOCK_001_REVIEW.md. Evidence:
test-artifacts/pre-release/dock-001/android/report.json (passed), phone.png,
landscape.png, large-text.png and chat-keyboard.png. Evidence covers the
landscape layout after a fresh activity start; its headless live-rotation
framebuffer transition is not accepted. An actual native stage tap refreshed
portrait frames; a missed scrolled landscape test click was completed through
the existing form handler. These capture-harness corrections changed no app code.
This emulator uses the
WebView playback path (nativePlayback:false); it does not establish Android
libmpv/device playback, physical phone/audio, network timing or endurance
acceptance. No backend deployment, Phase 7 or identity replacement is implied.
Keep Warm Analog Cinema, all 13 palette entries, seven component previews,
Onest, original yellow/cyan logo, bundled artwork and earlier fixes.

RANGE-001 VALUE RAILS: Playback and volume use 6px rails with amber completed
value and a contrasting dim remainder, plus 14px circular thumbs. Fine-pointer
inputs remain 24px high; preserve the existing 48px coarse-pointer seek target.
The hard-stop gradient encodes value, not decorative material. Clamp fill to
0-100%; local scrub previews update fill, cancellation restores the player
position, and muted volume shows zero fill. Volume remains usable without media.
Disable and gray seeking unless this device has a selected local file, finite
positive duration and no playback error. Native disabled semantics and guarded
input/commit handlers prevent unavailable-media seeks and sync prompts; clear
unfinished scrubs when media becomes unavailable. Preserve the dock geometry,
keyboard semantics and existing focus treatment.

Actual Windows/native-fixture checks establish a gray disabled empty range,
no seek packet or sync popup after clicking it, loaded seeking and muted volume
fill reset. Desktop and narrow Windows captures show filled amber rails without
horizontal overflow. Evidence: test-artifacts/pre-release/range-001/report.json,
empty.png, loaded.png and coarse-preview.png. Despite the historical capture
name, coarse-preview.png is a narrow Windows WebView preview with a 24px input,
not Android or coarse-pointer acceptance. loaded.png captures only the separate
1280x112 native controls WebView. No new Android APK/device, audible media,
physical timing or network acceptance is inferred. Keep the incumbent world,
13 colors, seven previews and bundled assets; no new composition or token.

MIC-001 REMOTE MICROPHONE STATUS: Reuse the local lower-right 16px gray
off badge with its 10px MicOff SVG, dark fill, strong border and sand icon
on remote avatars only for fresh reported mute or explicit Talk denial.
A reported open microphone keeps the existing unbadged avatar even in silence;
missing or stale reports remain unbadged and unavailable. Keep nickname hover,
nickname accessible names and separate Microphone off/on/status unavailable
descriptions. Avatars remain informational; Talk and the speech/RMS halo retain
their existing behavior. No new action target, motion, token or geometry.

The optional boolean micMuted extends existing sequenced, session-validated
MEDIA_READY updates. Publish on capture start/stop, every two-second heartbeat
and channel open; a one-second status clock expires reports older than 6.5
seconds. Permission denial can establish muted status independently of reports.
Do not infer mute from silence, disconnected transport or old-client omission.

Two actual Windows apps/private broker verify both directions over real WebRTC
DataChannels and targeted WebSocket fallback after DataChannels close, using
synthetic Chromium capture. Evidence: test-artifacts/pre-release/mic-001/report.json,
muted.png, open.png and fallback-open.png. narrow-windows.png is an 852x393
Windows preview with the remote badge and no horizontal overflow. Fresh scoped
review: docs/MIC_001_REVIEW.md (disposition: ship). This does not establish
audibility, physical or network timing, Android, public-network or endurance
acceptance. Preserve Warm Analog Cinema, all 13 palette entries, seven previews,
Onest, original yellow/cyan logo, bundled assets and native dock geometry; no
new world, composition or quality card.

CHAT-001 MESSENGER: Preserve the cinema system while replacing full-row chat
containers with content-width bubbles, own/right and remote/left, max85% stream
width. Panel max420px; incoming elevated and own16% amber mix;14px corners with
4px sender-side lower corner. Incoming sender12px, body14px/1.5 and time10px.
Quoted replies jump to the original, with unavailable fallback; double-click or
explicit Reply creates a cancellable draft. CHAT-002 below supersedes the original
four hover/focus quick reactions; counted reaction chips toggle
the local reaction off on repeat. Composer offers24emoji, multiline text, timestamp
and Send. Requested emoji is conversational content; Lucide remains the icon system.
Enter opens/focuses outside chat, sends inside; Shift+Enter adds newline, Ctrl+Enter
inserts time, Ctrl+Shift+M toggles from composer, Esc closes choices then chat.
Retain drafts on panel close, clear on room change, preserve IME and permission
denial. Existing session-validated CHAT_MSG gains optional reply/reaction data,
with bounded500messages/32reaction entries and no database/history fetch/server
deployment. Both peers need updated clients for the extended interactions.

Coarse portaled chat controls directly receive48x48minimum targets,8px quick-action/
reaction/picker gaps and a five-column scrollable emoji grid. The Android native
viewport bridge owns keyboard insets; adjust-nothing prevents competing platform
pan. Native video reservation is preserved. Final Windows paired realDataChannel/
targetedWSfallback and actual Android x86_64 public-broker/synthetic-peer conversation
checks pass. Android portrait/landscape/fontscale1.3 and keyboard captures use actual
WebView compositor pixels, clipped to usable content, excluding OS bars/IME.
Reports and captures: test-artifacts/pre-release/chat-001/{windows,android}.
Full238frontend tests/1optional skip, TypeScript and both builds pass; final16UI
tests pass. Two review fixes scored resolved/ship in docs/CHAT_001_REVIEW.md.
No physical-phone/native-media/audio/timing acceptance or Phase7 work is inferred.
Keep13palette entries, seven existing previews, Onest, original logo and artwork.

CHAT-002 DELIBERATE REACTIONS AND QUOTE NAVIGATION: Supersede CHAT-001's
hover/focus action strip. Hover/focus now exposes only the smile trigger beside
the actual bubble edge; coarse pointers keep it visible. Each message article
fits its content within the existing 85% limit. Clicking the trigger toggles one
fixed-position picker anchored to that message, with 24 emoji in a horizontal
wheel/trackpad/touch rail and a fixed Reply action. Clamp it below the chat heading
and above the composer. Hover/focus never opens the picker, including after a
reply or quoted-message focus. The composer retains its separate emoji grid.

Outside pointer/focus, history scroll, window blur, hidden page, choosing a
reaction or Reply, permission denial, message removal, panel close and session
clear dismiss the picker. Escape restores trigger focus. Window, visual-viewport
and native-viewport resize instead reanchor it through one scheduled animation
frame. This preserves the intentional open state when Android hides the keyboard;
the earlier close-on-resize behavior prematurely dismissed the picker.

Reaction capsules are 24px high, with 14px emoji and 11px counts, centered on the
bubble's lower edge with 12px inside and 12px outside. Preserve their 48px hit
height, 12px of below-bubble layout and existing amber local-selection state.
Clicking a quoted excerpt closes choices and focuses the original with
preventScroll, then smoothly centers and highlights it for 1600ms. Reduced motion
uses immediate scrolling. This never opens reactions. Preserve unavailable-original
copy, double-click/explicit Reply, draft/IME safety, permissions, emoji insertion,
shortcuts, ephemeral session bounds and existing chat transports. No backend,
protocol, native video geometry or other room behavior changes here.

Final paired actual Windows apps/private broker with synthetic conversation data
pass real DataChannel and targeted WebSocket fallback checks, actual mouse-wheel
rail scrolling, deliberate opening/dismissal, 24px half-overlap and navigation to
an offscreen original with visible highlight. The narrow capture is a Windows
preview. Evidence: test-artifacts/pre-release/chat-002/windows/report.json (passed),
desktop.png, picker.png, quote-highlight.png, history-highlight.png and
narrow-windows.png.

Actual Android x86_64 emulator/public-broker checks with a synthetic admitted peer
pass portrait, landscape, font scale 1.3, click-open reactions/replies/quote highlight,
48px targets and no horizontal overflow. The composer bottom is 528.1 CSS px inside
577.9 CSS px keyboard-visible height. Resize reanchoring was corrected after tracing
the actual keyboard-hide event; settled native tap coordinates resolved cold-boot
harness recovery. Rail scrolling on Android is programmatic evidence, not a physical
swipe claim. WebView compositor captures exclude OS bars/IME; keyboard.png is clipped
to usable content. Evidence: test-artifacts/pre-release/chat-002/android/report.json
(passed), phone.png, phone-picker.png, keyboard.png, landscape.png,
landscape-picker.png, large-text.png and large-text-picker.png. Retained failure.png
and display-diagnostic.png are excluded from acceptance.

Full frontend 240 tests with one optional skip, final 18 affected UI tests,
TypeScript and both builds pass. Fresh scoped review in docs/CHAT_002_REVIEW.md
has disposition ship with no material fixes. These checks add no physical-phone,
native-media, microphone/audio, timing, endurance or Phase 7 acceptance. Preserve
Warm Analog Cinema, all 13 palette entries, seven existing preview HTML/CSS snippets,
Onest, original yellow/cyan logo and bundled artwork; no new world or system token.

CHAT-003 CONTEXT, UNREAD AND LATEST: Right-click, the Context Menu key and
Shift+F10 within chat open neither the player menu nor an edit menu. Preserve
the main player context menu outside chat. Keep unread state in room memory,
bounded at 500; only unique admitted incoming normal messages increment it.
Own sends, reactions and duplicates do not count. Reading latest and leaving
clear the count. Closed Chat reuses the existing static 12px rose approval-dot
style with a 2px dark border and an accessible unread count for every participant;
this is independent of the admin-only approval signal and changes no dock width.

Keep normal incoming-message autoscroll within 70px of the bottom. Beyond that
tolerance, preserve the older reading position. More than 8px from the bottom,
show a secondary elevated latest pill above the composer, with an amber SVG
down arrow, strong hairline, soft shadow and 48px minimum height. When unread
messages exist, add singular/plural incoming-message text. Jump smoothly, or
immediately for reduced motion, and mark read when bottom is reached. Opening
chat goes to latest and clears unread. If the disappearing latest action owns
focus, return it to the Windows composer or Android pane without opening the
Android IME; do not take focus already moved elsewhere. Preserve protocols,
permissions, reliability, earlier chat interactions and native video geometry.

Final two-app Windows/private-broker checks pass real DataChannel and targeted
WebSocket fallback conversation, chat context suppression, main-menu retention,
history preservation, new-message counts, latest jump, composer focus, closed
unread dot and read clearing. Narrow Windows is a preview. Actual Android
x86_64 emulator/public-broker checks with a synthetic admitted peer pass
portrait, landscape and font scale 1.3 history/latest/unread behavior, at least
48px targets and no horizontal overflow. Portrait native-keyboard bounds pass;
history layout captures settle keyboard dismissal first. WebView compositor
captures exclude OS bars and the IME. Reports:
test-artifacts/pre-release/chat-003/windows/report.json and android/report.json.
Full frontend 245 tests/1 optional skip, including 40 affected tests, TypeScript
and Windows/Android builds pass. Fresh docs/CHAT_003_REVIEW.md disposition is
ship, with no material fixes. Normal Windows reopened; the owned hidden emulator
was stopped after settings were restored. Exact next action: the user tests the
current chat request and reports the next issue. No physical-phone install,
media, microphone/audio, timing, endurance or landscape-keyboard acceptance is
inferred. Preserve the world, all 13 palette entries, seven preview HTML/CSS
snippets, Onest, logo and bundled assets. No new preview, token, protocol,
backend, deployment, database or Phase 7 work.

CHAT-004 COMPACT REACTION DISCLOSURE: Supersede the expanding row of emoji
groups with the first active emoji and its grouped count, followed by +N only
when more than one emoji group exists. N counts the remaining active reactions,
not groups. Same-emoji reactions stay grouped. Preserve the first badge's quick
toggle, amber local state, 24px capsule, 48px hit height and bubble-edge overlap.
Native hover titles show that group's names on the first badge and all active
names on +N. Keep double-click Reply and the deliberate reaction picker.

+N opens a nonmodal elevated section above the composer, separated by the
existing strong hairline and capped at 40% of pane height. Show Reactions and
the total, a reachable X and an independently scrolling emoji/name list. Use
48px rows, 20px emoji and 14px wrapping names; only the local row offers Remove.
Explicit emoji roles/names support screen readers. Inspection remains available
with chat blocked; mutation controls disable. Escape closes details before chat
and restores its trigger, falling back to the pane if the trigger disappeared.
Empty/removed targets, session/panel teardown and window blur clear details.
Names prefer a current matching peer/session nickname, then a validated sender's
room-memory nickname snapshot; local is You, unknown is Former participant.
Keep the 32-entry cap, sequencing, protocols, permissions, unread/latest behavior
and native geometry. No database, server deployment or new system token.

The official [WhatsApp messaging page](https://www.whatsapp.com/messaging)
reaction-list disclosure informed the interaction pattern. The implemented surface
retains SyncVoice's incumbent world and user-requested compact summary.

Final Windows runtime with 20 admitted synthetic reactors passes the two-control
summary, retained names, scrollable list, quick toggle, real DataChannel and
targeted WebSocket fallback checks at wide/narrow widths. Narrow Windows is a
preview. Evidence: test-artifacts/pre-release/chat-004/windows/report.json.
android/report.json is a partially completed multi-scope run: portrait and
landscape reaction cases pass with 20 reactions, 48px targets, no overflow and
list close, followed by a failed large-text strict fixture-count gate (19/20).
The separate android-large-text/report.json passes on the same final APK with
font scale 1.3, 20 received reactions, 48px targets, no overflow, full list scroll
and X dismissal. These cases cover the reaction views; the earlier run remains
partial. All paths are beneath test-artifacts/pre-release/chat-004/.

Full frontend 247 tests/1 optional skip passed before the final small emoji
accessibility correction; 42 affected tests, TypeScript and both final builds
passed after it. Fresh docs/CHAT_004_REVIEW.md disposition is ship with no
material fixes. A fresh keyboard-visible gate remains unaccepted because native
tap did not summon the IME; historical CHAT-003 keyboard evidence stays separate.
Windows reopened; owned hidden emulator stopped after settings restoration.
Exact next action: user tests compact reactions, names and full-list behavior
and reports the next issue. No physical-phone install, media/audio, timing,
endurance or capacity acceptance is inferred. Preserve all 13 palette entries,
seven preview HTML/CSS snippets, Onest, logo and assets; no drift repair, new
world, composition, quality card or Phase 7 work.

CHROME-001 OUTSIDE DISMISSAL AND CONTEXT BOUNDS: A completed outside click
closes chat through a transparent fixed layer at z39 beneath the pane at z40.
Pointer down prevents default; the click is consumed without stage/dock activation.
Keep draft retention, X/Escape, focus trap/restoration and the inert room shell.
The layer adds no tint, shade or blur. Suppress mouse context menus, Context Menu
key and Shift+F10 on chat, its dismissal layer and the transport dock, including
background, buttons and ranges, before muting or opening a panel. Stage context
and welcome text edit menus remain available.

Clamp context placement using the actual menu and shade bounds plus computed
padding. Keep internal scrolling when the menu exceeds available height and
reclamp through menu/shade ResizeObserver and window, visual-viewport and native-
viewport listeners, with disposal cleanup. Preserve native media reservation.
Actual Windows menu height is632px; at the734x477 short WebView viewport its
453px bounded height spans y12-465, with End exposing the final action.

Final250 frontend tests/1 optional skip,27 affected tests, TypeScript and final
Windows/Android x86_64 builds pass. Actual Windows app/private-broker checks
pass outside dismissal, no stage click-through, cleared inert, retained draft,
dock background/button/range mouse and Shift+F10 suppression, and seven menu
positions including open-menu reclamping. Short/narrow Windows captures use
CDP viewport emulation, not native-window resizing. Evidence:
test-artifacts/pre-release/chrome-001/windows/report.json.

One actual Android x86_64 emulator app/public-broker check uses owned ephemeral
rooms and synthesized pointer events. Portrait X, landscape outside dismissal,
draft retention, corrected visible dock hit and portrait/landscape menu geometry
pass. The initial harness used a hidden range with a zero rectangle; correcting
the hit point established the intended check and is not an app regression.
Clean portrait-chat.png, portrait-menu.png and landscape-menu.png are scoped
WebView compositor visual evidence excluding OS bars. landscape-chat.png has
distorted/overlapping compositor regions and is excluded from visual acceptance;
its DOM/input checks do not establish landscape-open-chat appearance. Evidence:
test-artifacts/pre-release/chrome-001/android/report.json.

Fresh docs/CHROME_001_REVIEW.md disposition is ship with no material fixes for
the requested three Windows issues. Windows reopened; owned hidden emulator
stopped after settings restoration. Exact next action: user tests those three
Windows issues and reports the next finding. No fresh keyboard-visible,
physical-phone install, media/audio, timing or endurance acceptance is added.
Preserve Warm Analog Cinema, all13 palette entries, seven preview HTML/CSS
snippets, Onest, logo and bundled assets. No system/drift repair, protocol,
backend, database, deployment or Phase7 work.

CLEAR ROOM DIALOGS: The later backdrop request replaces the INVITE-001 and
HANDOVER-001 scrims and blur. Center command dialogs within the safe viewport,
leave the native stage visible at its normal size, and keep the panel itself
opaque. Dock and pointer menus keep their anchors over the clear dismissal
layer. Preserve the existing chat split, dismissal, and keyboard focus.

FORM: Grounded structure5, panoramic scene beside task, seed:4b2dc3305453dffd.
The brief governs palette and behavior; code-led build. Alternatives considered:
centered form, artwork above form, task beside portrait, panorama above task,
panorama beside task, action-first stacked flow, narrow brand rail. The approved
brief and autonomous implementation instruction govern the chosen composition.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Native playback retains a separate persistent controls strip; its viewport is
never resized just to hide decoration. WebView playback hides controls only
while playing and idle, with no focus, pointer hold, chat, menu or dialog.
One bounded screenshot matrix and at most one confirmation round; native phone
evidence cannot be replaced with a browser-width preview. Physical latency,
long-session drift, automatic OS invitation launching and release work stay open.
