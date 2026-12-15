---
name: SyncVoice
description: Warm Analog Cinema for native shared viewing
colors:
  accent-amber: "#f59e0b"
  accent-amber-hover: "#d97706"
  accent-flame: "#ea580c"
  welcome-primary-hover: "#ffb83e"
  action-ink: "#171108"
  bg-void: "#08080a"
  bg-surface: "#111215"
  bg-elevated: "#18191e"
  border-subtle: "#1e2026"
  border-strong: "#2b2d35"
  text-ivory: "#f5f2eb"
  text-sand: "#a3a099"
  text-dim: "#666460"
typography:
  display:
    fontFamily: "Onest, 'Segoe UI', sans-serif"
    fontSize: "clamp(40px, 4.6vw, 64px)"
    fontWeight: 500
    lineHeight: 1.08
    letterSpacing: "-0.035em"
  title:
    fontFamily: "Onest, 'Segoe UI', sans-serif"
    fontSize: "16px"
    fontWeight: 650
  body:
    fontFamily: "Onest, 'Segoe UI', sans-serif"
    fontSize: "16px"
    lineHeight: 1.65
  label:
    fontFamily: "Onest, 'Segoe UI', sans-serif"
    fontSize: "13px"
    fontWeight: 500
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New', monospace"
    fontSize: "12px"
rounded:
  field: "7px"
  action: "8px"
  control: "10px"
  panel: "12px"
  dock: "16px"
  full: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-primary:
    backgroundColor: "{colors.accent-amber}"
    textColor: "{colors.action-ink}"
    rounded: "{rounded.action}"
    padding: "12px 18px"
    height: "52px"
  button-primary-hover:
    backgroundColor: "{colors.welcome-primary-hover}"
  button-secondary:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.text-ivory}"
    rounded: "{rounded.action}"
    padding: "12px 18px"
    height: "52px"
  button-player:
    textColor: "{colors.text-sand}"
    rounded: "{rounded.control}"
    size: "44px"
  input-entry:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.text-ivory}"
    rounded: "{rounded.field}"
    padding: "11px 13px"
    height: "48px"
  panel-command:
    backgroundColor: "{colors.bg-surface}"
    textColor: "{colors.text-ivory}"
    rounded: "{rounded.panel}"
    padding: "16px"
  chip-room:
    backgroundColor: "{colors.bg-elevated}"
    textColor: "{colors.text-ivory}"
    rounded: "{rounded.action}"
    padding: "4px 12px"
---

# Design System: SyncVoice

## Overview

**Creative North Star: "Warm Analog Cinema"**

Matte ink planes, warm ivory type and amber controls create a quiet viewing environment. Shared tokens unite Windows keyboard use and Android touch use; the native playback surface determines the surrounding geometry. The original yellow/cyan logo remains the identity asset, even where its colors differ from the interface palette.

Panels use opaque matte surfaces, tonal separation and hairline borders. Room dialogs center over the undimmed player. Approval, current-session permission and admin-change feedback stay near the participant action, with readable state text and reachable dismissal. Expression belongs to the bundled original welcome illustrations and the precise treatment of controls; the room prioritizes the video. Surface composition belongs in .impeccable/surfaces/frontend-src-app-tsx.md, not a rule that every future screen must reproduce.

**Key Characteristics:**
- Matte dark surfaces and warm high-contrast text.
- Amber actions, visible focus, explicit permission states and bounded confirmations.
- Bundled Onest, original logo and original welcome artwork.
- Native geometry and interaction safety before decorative motion.

## Colors

The palette is warm charcoal and ivory with an amber action accent. Frontmatter values come from frontend/src/index.css; local component treatments remain contextual rather than creating a second palette.

### Primary

**Amber:** accent-amber identifies primary actions, focus, scrubbers and speaking state. The accent-amber-hover and accent-flame names retain the source tokens; do not infer every button uses the same hover. Welcome primary uses welcome-primary-hover with action-ink text.

### Neutral

- **Void:** bg-void surrounds the player and shell.
- **Surface / Elevated:** bg-surface defines bars and command panels; bg-elevated separates fields and compact controls.
- **Hairlines:** border-subtle and border-strong define panels and interactive edges.
- **Ivory / Sand / Dim:** text-ivory is primary text and text-sand is readable secondary copy. text-dim exists in source but is not a default for essential instructions.

Success, warning and destructive states use existing emerald, amber and rose component treatments with labels/icons. They are not decorative replacement accents. Artwork retains its own colors.

**The Identity Rule.** Preserve the original logo pixels; interface palette changes do not recolor the mark.

## Typography

**Display and body font:** bundled Onest, with Segoe UI and sans-serif fallbacks. The variable Latin WOFF2 supports weights 100–900 and uses font-display: swap; OFL and provenance are bundled. No runtime font request is needed. System fallback covers other scripts.

**Label/mono font:** the existing system monospace stack serves room codes, shortcut keys, time and diagnostic readouts. It is not the display face.

- **Display:** the frontmatter role is the welcome headline. Narrow layouts use 42px; entry headings use 38px, reduced to 34px on narrow screens. Balanced text, restrained weight and tight tracking create hierarchy.
- **Title:** command headings use 16px/650; brand text uses 20px/650, reduced to 19px on narrow screens.
- **Body:** welcome description uses the frontmatter role, constrained to 340px. In-room and command copy commonly uses 13–14px with compact density.
- **Label:** entry labels use 13px/500; entry action labels use 15px/600. Technical readouts use existing component-specific mono sizes.

**The Bundled Type Rule.** Onest is the approved shared face; retain system fallback instead of loading a remote font.

## Layout

The shell fills the measured visual viewport (--viewport-height, falling back to 100dvh) and contains overflow. Safe areas take the maximum of WebView environment and native insets. Room identity and actions live inside the bottom dock, with no separate header reservation. Forms and panels scroll within available space when the keyboard or window reduces it.

Welcome uses a 1200px maximum container, two columns and a 440px task column. The landing composition remains vertically centered within its row. While an entry form is open above the narrow breakpoint, the brand stays outside a bounded, top-aligned row and the task column scrolls independently. Expanding invitation or microphone details therefore does not recenter or scroll the artwork. A stable scrollbar gutter preserves field width, and 6px inline clearance protects the existing focus outline. Entry artwork fits short windows with a height bounded by 67dvh, 620px and the measured viewport height minus 180px, with no minimum height.

At 760px and below, welcome becomes one column; landing artwork becomes 190px tall and hides while the entry form is open. Entry returns to outer-page scrolling without a nested task scroller, reserved gutter or inline clearance. These are current surface measurements, not a universal app grid.

Scroll areas stop at their boundaries. Android disables the native WebView
stretch, and the document and in-app scroll areas suppress elastic overscroll.

The theater gives remaining space to video. One full-width bottom dock contains a timeline/status row and grouped identity, playback, voice, media and room actions. Above the compact breakpoint the action groups share one horizontal row; below it they use two rows, and narrow layouts use three. Windows native playback reserves a persistent strip at 112 logical pixels for widths at least 1100px, 160 above 760px and 208 at 760px or below, converted using display scale and capped at half the window height. Android native and WebView playback use a translucent dock over a stable safe-area video rectangle. Hiding or revealing controls never resizes that rectangle. Chat retains its explicit split and reserves the touch dock (136, 184 or 232 logical pixels at the same width thresholds, plus bottom inset, capped at half the window). Android controls may hide after 3500ms of safe idle while playing; focus, held pointers, chat and menus keep controls reachable. Single taps toggle the dock; double taps seek or toggle playback without changing dock visibility. Fit, Fill and Stretch remain device-local video size choices.

Chat is a fixed side dialog up to 420px wide, filling narrower windows. It starts at the top safe area without a header offset and follows the measured viewport above the keyboard. Command dialogs center within the safe viewport with at least 12px clearance and scroll at a maximum width of 640px. The participant popup and admin-exit successor chooser retain sticky opaque headings and bordered 48px close buttons. Context menus follow their pointer or dock anchor. Targets generally start at 44px, raised to 48px for coarse pointers; entry actions are at least 52px and fields 48px. Common gaps/padding follow the extracted spacing steps, with larger surface-specific welcome spacing.

Participant permission labels and moderation buttons use 48px minimum targets on every pointer type. Talk/Chat share a two-column grid with an 8px gap, becoming one column at 420px and below. Moderation/request actions wrap from paired buttons to stacked rows; long participant names wrap inside their bounded containers. Transfer confirmation occupies the existing participant action area rather than opening another dialog.

Permission and admin-change notices sit at the bottom right near the participant action, within safe-area clearance. Their 360px width is bounded by the available viewport; height also stays within the safe viewport. Message text scrolls independently of the fixed, at least 48px Dismiss target. This overlay containment never expands native playback geometry. Command feedback retains its separate bottom notice.

**The Stable Viewport Rule.** Native playback geometry must stay stable when idle chrome changes state.

Before a video is selected, the bottom bar fits its contents in one row.
It shows the room code/copy action, mic-only Talk, Chat, Participants and
Leave. The video picker sits above the bar. The full transport appears
after media selection. The compact row retains the standard touch targets.

Android native transparency is restricted to a loaded video viewport and its
containing body/shell. Welcome, room entry and empty rooms retain the opaque
ink background; native playback capability alone must never make them transparent.

Android follows the system Auto-rotate preference through fullUser, including
reverse portrait and reverse landscape. Fullscreen in the bottom bar toggles
Android's system bars. Native buffer and inset updates preserve a fitted
frame through turns.

## Elevation & Depth

Opaque layers and 1px boundaries provide structure. Shared cinema panels use shadow 0 16px 40px -8px rgba(0, 0, 0, 0.7); transport explicitly removes it. Command panels use borders and tonal separation with a clear dismissal layer. This replaces the earlier dark scrim and the INVITE-001 and HANDOVER-001 blur treatments. The native video stays at its normal size behind the dialog. Existing status badges and speaking indicators use contextual translucency.

Welcome actions use 160ms color transitions, welcome content enters over 180ms, and several theater controls use 300ms transitions. The existing layout retains three bundled movie/anime stills: Movie night, Space adventure and Rooftop cinema. Rotation advances every 8 seconds with a 400ms ease-out opacity transition. Compact scene selectors and Pause/Resume sit below the image. WELCOME-002 supersedes the earlier ART-001/ROT-001 automatic pause rules: while welcome is mounted, only explicit Pause stops rotation. Form entry, pointer/focus interaction, connection waiting, document visibility and reduced-motion preference do not pause it. Manual selection resets the next interval while preserving explicit Pause. Reduced motion uses the existing near-instant transition override; Pause/Resume remains available. One welcome-owned Web Worker runs the clock, with a bounded timer fallback if workers fail. DOM updates remain on the main thread, and browsers may throttle background workers. Unmount terminates the worker, clears fallback timers and gates queued ticks; artwork is never mounted behind the room. There is no continuous canvas/video/decorative rendering. Artwork and fonts resolve from bundled files without runtime asset requests.

## Shapes

Small softened corners distinguish fields, actions, panels and docks using the extracted radii. Room controls use pills, avatars use circles, and transport is a bounded solid dock. Borders stay thin. Use existing SVG icons with text or accessible labels rather than decorative glyphs.

## Components

### Buttons

Welcome primary is full-width amber with dark text; secondary is elevated dark with ivory text and a strong border. Both align icon/label horizontally. Secondary hover is #24262c. Player icon controls use sand at rest, ivory/elevated surface on hover. Disabled buttons reduce opacity. Global focus-visible is a 2px amber outline with 3px offset.

Welcome scene selectors and the rotation toggle have at least 48px by 48px targets on every platform, retaining compact visible dots/icons. Named selectors expose their pressed state; the active scene is amber with an elongated marker. Only the current image contributes its descriptive alternative text.

### Inputs / Fields

Entry fields use elevated fill, strong hairline, field radius and warm text. Labels are explicit; private invitation and microphone options use secondary disclosures. Error/pending states include text and live-region semantics. Entry focuses room code; Back restores the chosen action's focus. Preserve text selection and IME.

Autofilled entry inputs retain elevated dark paint, ivory text fill and an amber caret. A large inset fill covers Chromium's protected pale autofill paint without changing the field's border, radius, geometry or existing focus outline. This is functional paint coverage, not an elevation style. Preserve nickname autocomplete, saved-information support and ordinary editing.

Switching Create/Join, Back and a new entry choice clear both local validation feedback and server errors while retaining entered fields. Feedback belongs to the current attempt; a Join rejection must not remain on Create or a Create rejection on Join.

Joining with both a room code and an invitation validates their room agreement before connecting or saving the nickname. A nonempty trimmed, uppercased code remains authoritative and must match the invitation room case-insensitively. A conflict uses the existing rose alert treatment: "Room code does not match this invitation. Check the code, or clear Room Code to use only the invitation." Retain both values and focus Room Code for correction. An empty code still uses the invitation room; the local conflict does not establish whether the typed room exists. Code-only missing-room feedback remains the server's response.

Initial connection uses the existing warm waiting text treatment and a status live region while automatically retrying for up to five minutes. The primary entry action stays disabled. A compact row pairs Cancel connection with a tabular countdown from the original deadline. The countdown is available to assistive technology without announcing each tick. Cancel or timeout restores entry and preserves the form's local values. Terminal failures retain the rose error panel and alert semantics. Admin approval has its own waiting message and uses a separate deadline.

The status region renders the current retry message. Failed readiness combined with the device's offline hint uses qualified wording, "Your device appears to be offline," with Wi-Fi/mobile-data guidance. Server responses retain server-specific waiting copy; unknown failures retain neutral uncertainty. The offline hint alone does not block entry when readiness succeeds. These messages share the existing waiting treatment.

### Navigation

The theater dock combines original logo, copyable room-code chip, participant action and command menu with playback controls. Long room codes ellipsize inside the bounded chip while retaining the full copy command. Volume controls hide below 1100px while remaining accessible through commands; fingerprint labels compact at the same breakpoint. At 760px and below the diagnostic status group hides, with connection details still available in the full participant panel. There is no marketing navigation. Commands/settings are lazy-loaded panels; keyboard and touch reach the same command registry.

The current participant action carries a small static red approval dot only for the current admin with pending request data. Its 12px outer circle contains an 8px red center and a 2px dark surface border; absolute positioning adds no button width. The dot is not animated. An accessible pending count accompanies the visual signal. It clears after decisions or loss of admin ownership and follows transfer to the successor with pending requests. This is a contextual status treatment, not a new decorative accent or palette token.

### Panels and Chips

Command panels are opaque, bordered and scrollable. Dialogs manage focus and isolate background interaction. The room-code chip uses elevated fill, strong hairline and mono code. Status chips explicitly distinguish sampled match, mismatch and not checked; match must never be relabeled as full-file identity.

CHROME-001 keeps context menus within the measured shade bounds and computed safe-area padding, using the rendered menu size rather than an assumed height. Reposition after menu/shade resizing and window, visual-viewport or native-viewport changes; disconnect observers and listeners on disposal. Tall menus scroll internally so the final action remains reachable. This containment leaves native playback geometry unchanged.

The Commands and settings button opens the player menu 8px above the transport dock, aligned to the button's right edge within safe-area bounds. The menu scrolls within the space above the dock when the window is short and repositions when the dock wraps or the native WebView expands. Stage and text context menus keep their pointer-relative placement.

The centered participant popup retains its existing room access, requests, permissions and readiness hierarchy. Its sticky heading exposes an SVG X with a bordered 48px target. Outside pointer dismissal prevents the pointer's default action; X and Escape also close the panel. Closing restores the invoking control's focus, retrying after the shell's inert state clears without taking focus from a replacement panel.

Invitation actions sit together with 48px minimum height and wrap on narrow widths. Copy invitation uses the existing amber action treatment, disables with "Copying…" while the write is pending, and shows an emerald Check plus "Copied" for two seconds only after the current successful write. Repeated success restarts the interval. New attempts, invitation replacement/link changes, admin changes and unmount clear feedback; stale asynchronous completions cannot confirm a newer attempt. Failure shows nearby keyboard-copy recovery text and never confirms success. The production invitation field stays readable and selectable; capture masking belongs only to the test harness.

Talk/Chat permissions retain native checkbox and label semantics. Each elevated, bordered label contains a 20px native checkbox with amber accent and dark color scheme, the permission name and explicit Allowed/Blocked text. Checked labels gain an amber border; the whole label is clickable and keyboard checkbox behavior remains native. These are permission controls, not microphone activation.

Remove from room and Transfer admin are bordered, softened action buttons with existing SVG icons: rose identifies removal and elevated ivory identifies transfer. Join-request Approve uses filled amber; Decline uses the same bordered secondary treatment. Transfer replaces the normal action row with an amber-bordered inline group naming the recipient and explaining that they gain permission/invitation/request management while the current admin gives up those controls. Amber Confirm and secondary Cancel remain distinct. Opening focuses Cancel; Cancel restores focus to Transfer. The pending target is keyed by peer and session, and clears when admin ownership or the matching membership changes. These contextual treatments reuse the existing system rather than adding palette or component tokens.

The room-code chip starts with the neutral Copy icon and accessible label "Copy room code." Only a successful clipboard write for the current attempt, room, local peer and mounted identity group shows the existing emerald Check and "Room code copied" label for two seconds. Repeated successful copies restart that interval; starting another attempt clears previous confirmation, and failures never confirm. Room/local-peer changes and identity-group unmount clear feedback and its timer; stale asynchronous completions cannot confirm a newer attempt or group. The chip, command menu and Ctrl+Shift+C share the same command.

The admin-exit chooser reuses the centered participant-panel treatment with the title "Choose the next admin." Its successor rows are elevated, bordered 48px labels containing 20px native amber radio controls; selecting a row adds an amber boundary, and long names wrap. Amber "Transfer & leave" or "Transfer & close" stays disabled until a current successor is selected and the connection is ready. Pending transfer reads "Transferring…" and disables selection and dismissal; server-confirmed ownership must precede exit. Errors use the existing alert treatment and retain the room. Secondary Cancel, X, Escape and outside dismissal cancel before transfer starts. Selection is keyed by peer/session and clears when that membership disappears. This chooser adds no palette or preview token.

The existing room notice remains an opaque, hairline-bordered status live region outside the inert shell at its existing z-index (150). It reports local-session Talk/chat permission changes in either direction; enabling replaces an undismissed disabled message, and simultaneous changes share one notice. Server-announced ownership changes name the new room admin. Duplicate or stale policy does not replay feedback, and a new session welcome clears it. Dismiss remains reachable while chat is open. While a modal command panel is open, the current room notice stays queued in state and is hidden so it cannot cover the panel's X; closing the panel reveals the current notice. Context menus do not suppress it. This room notice sits near the bottom-right participant action; command feedback keeps its separate bottom placement.

### Transport, Voice and Chat

Android chat has a compact single-row heading without desktop keyboard
hints. Its close action keeps a 48px touch target and system-safe insets.

Playback and volume ranges encode their current value with an amber filled rail and a contrasting dim remainder. Their visible tracks are 6px high with 14px circular thumbs; fine-pointer input height is 24px. The playback range previews a held scrub locally, returns to the player position on cancellation and commits once on release. Keep the value fill clamped to the valid percentage; muted volume shows zero fill. This hard-stop gradient communicates a value and is not decorative surface shading.

Until this device has a selected local file, a finite positive duration and no playback error, the playback range is disabled with a dim gray thumb and strong-border gray rail. It cannot initiate a seek or synchronization prompt; input and commit handlers reject unavailable media as well as disabling the native input. Clear an unfinished scrub when media becomes unavailable. Volume remains adjustable before media selection. Preserve the existing focus treatment and coarse-pointer seek target.

Transport groups playback, seeking, Talk, volume, source and track controls with room identity and actions in the same dock. Windows native controls stay persistent; Android native and WebView controls use the stable overlay behavior above. On coarse pointers the timeline range has a 48px actual input height while its visible track stays 6px; the target is not supplied by an inert wrapper. Voice presentation is bounded to the local avatar plus at most two remote avatars and an overflow count; the full participant panel retains every member and connection detail. At 760px and below only the local avatar remains, and at 380px and below the avatar group hides. Talk is the microphone action; avatars convey identity and speaking state. A single Chat action belongs to the dock. Amber timestamp pills request shared seeking. Chat includes a close action, constrained scrolling and a composer reachable above keyboard/safe-area bounds.

The compact timeline retains measured sync RTT and playback drift. Clock hosts are labelled Clock host rather than reporting a zero self-RTT. Unavailable or stale measurements use a dash; drift additionally requires matching ready media. These values do not measure voice or physical display latency.

Remote microphone off status reuses the local off badge: a lower-right circular 16px neutral badge with a 10px MicOff SVG, existing dark fill, strong border and sand icon. Show it only for a fresh reported muted state or explicit Talk denial. A reported open microphone keeps the existing unbadged remote avatar, including during silence; missing or stale status also leaves the avatar unbadged without implying that capture is open. Keep nickname hover and the nickname accessible name, with a separate accessible description for Microphone off, Microphone on or Microphone status unavailable. The independent speaking halo and RMS behavior remain unchanged. These informational status treatments add no action target, palette token, preview or dock geometry.

CHAT-001 extends the existing room panel with familiar messenger geometry. The pane is at most 420px wide, filling narrow windows and following the safe top and keyboard-visible height. Content-width bubbles are capped at 85% of the stream; incoming bubbles align left on the elevated surface, own bubbles align right with a 16% amber/elevated mix. Corners are 14px, with a 4px lower corner toward the sender side. Message text is 14px with 1.5 line height; incoming sender labels are 12px amber, and 10px tabular times sit within each bubble. Preserve plain text and wrapping rather than stretching short messages across rows.

CHAT-002 refines these bubbles without changing their palette or alignment. The message article fits its content and remains capped at 85%, keeping the smile trigger beside the actual bubble edge. Hover/focus reveals only that trigger; coarse pointers keep it visible. Activating it opens one fixed-position, message-anchored picker with 24 horizontally scrollable emoji and a fixed Reply action. Wheel and trackpad motion scroll the rail horizontally; touch permits horizontal pan. Clamp the picker below the heading and above the composer. Hover/focus alone must never open it. Outside pointer/focus, history scroll, window blur, hidden page, a choice or reply, permission denial, message removal, panel close and session clear dismiss it. Escape returns focus to its trigger. Window, visual-viewport and native-viewport resize reanchor the open picker through one scheduled animation frame, including keyboard changes.

Reaction capsules are 24px high, with 14px emoji and 11px counts, centered on the bubble's lower edge: 12px inside and 12px outside. Keep their 48px hit height and 12px of layout below the bubble. The local selection uses the existing amber boundary; choosing it again removes it. Quoted replies use a compact tonal inset, a drawn return arrow and a truncated original excerpt; the reply draft has its own Cancel action. Double-click starts a reply. A single quoted-excerpt click closes choices, focuses the original without immediate browser scrolling, then smoothly centers and highlights it for 1600ms; reduced motion uses immediate scrolling. This navigation never opens reactions. Emoji here is user-requested message content, never a replacement for navigation icons. The composer provides 24 emoji choices, timestamp insertion, a multiline field and amber Send. Use Lucide for the panel, action and transport icons.

The composer and its separate emoji grid remain in the panel's bounded scroll layout. On coarse pointers, portaled chat buttons receive 48px minimum height and width directly; action, reaction-chip and emoji-grid gaps are 8px. The coarse composer emoji grid has five columns and scrolls to remaining choices; the message reaction picker remains a horizontal rail. Let Tab move naturally between chat and playback controls. Keep focus restoration, typing and IME, with playback and Talk shortcuts suspended while focus is in chat. Enter sends, Shift+Enter inserts a newline, Ctrl+Enter inserts playback time, Ctrl+Shift+M toggles the panel, and Escape dismisses choices before chat. The Android activity leaves IME adjustment to the native viewport bridge instead of adding platform pan, preserving the safe-top position. No palette, primitive token or component preview is added.

CHAT-003 keeps context menus outside the conversation: right-click, the Context Menu key and Shift+F10 inside the chat pane open neither player nor edit menus; the main player menu outside chat is preserved. When Chat is closed, reuse the participant approval dot's static 12px rose circle and 2px dark surface border on the Chat action. This unread signal is available to every participant, with the count in the action's accessible name; it is independent of admin approval status and adds no dock width.

The chat pane and transport dock suppress mouse and keyboard context menus, including over dock buttons and ranges. Stage context and welcome text editing remain available. With media loaded, chat is nonmodal, so stage and dock clicks leave the pane open and reach their controls. In an empty Android room, the chat surface fills the visible window, respects system and keyboard insets, and temporarily disables the room behind it. The dock's Chat button opens or focuses the pane. X, chat keyboard shortcuts and Android Back dismiss it while preserving the draft. Separate modal command panels temporarily make both the player and chat inert.

Reading history beyond the 70px autoscroll tolerance retains the reading position when messages arrive. More than 8px from the bottom, show a secondary latest action above the composer: a drawn amber down arrow, elevated matte pill, strong hairline, existing soft shadow and at least 48px height. Add visible singular/plural new-message text when incoming unread messages exist; keep the general arrow available without a count. The action scrolls smoothly to latest, using immediate movement for reduced motion. Reaching the bottom, including opening at latest, marks messages read. If the disappearing action still owns focus, return it to the Windows composer or Android pane to avoid invoking the Android IME; preserve focus already moved elsewhere. Retain existing chat permissions, keyboard/IME behavior and native geometry. These are contextual component behaviors, not new tokens or previews.

CHAT-004 bounds the bubble-edge summary to the first active emoji/group count and a +N control when more than one emoji group exists; N counts the remaining active reactions, not remaining groups. Both reuse the 24px capsules and 48px hit height. The first badge retains quick add/remove and the amber local-selection state. Native hover titles expose group names on that badge and all active names on +N; the drawn Plus remains a navigation icon.

Activating +N opens an elevated, hairline-separated section above the composer, capped at 40% of the pane height, rather than another modal. Its heading shows Reactions and the total, with a reachable X; the emoji/name list scrolls independently. Rows have 48px minimum height, 20px emoji, wrapping names and 14px text. Only the local row offers amber Remove. Emoji roles and names are explicit for screen readers. Inspection remains enabled when chat is blocked while mutations disable. Escape closes details before chat and restores the initiating control, falling back to the pane if it disappeared. Empty/removed targets, session or panel teardown and window blur clear details. These extend the existing component without new colors, typography tokens, previews, motion or native geometry.

### Video with chat open

Chat ends at the top of the measured control bar. The bar spans the entire window even when it wraps. When the on-screen keyboard covers part of the bar's usual area, chat only reserves the visible portion and ends above the keyboard. The existing outside-click layer still protects the controls while chat has focus.

Wide layouts place chat beside the video and its controls. Other narrow layouts retain the existing stacked split. Android portrait playback uses a full-width 16:9 viewport at the safe top of the screen, with existing Fit/Fill/Stretch display modes. Its geometry stays stable when chat or the keyboard opens and when chat closes. With portrait chat open, the existing controls form one 56px horizontally scrollable row beneath the video, retaining 48px touch targets. Play/Pause and Talk lead the row. Chat fills the remaining visible space below the row, and the composer follows the keyboard. Empty-room Android chat retains its full-screen layout. Chat closes through its explicit controls and shortcuts.

## Do's and Don'ts

### Do:
- Do preserve the original logo and bundled asset provenance.
- Do use matte surfaces, hairline boundaries and amber focus/action cues.
- Do keep native playback geometry stable and focused controls reachable.
- Do keep dialog backdrops clear and panel surfaces opaque.
- Do pair semantic colors with explicit labels and preserve reduced motion.

### Don't:
- Don't use welcome artwork as an in-room background or load fonts remotely.
- Don't treat participant avatars as Talk buttons.
- Don't label sampled fingerprints as byte-for-byte identity or software drift as physical latency.
