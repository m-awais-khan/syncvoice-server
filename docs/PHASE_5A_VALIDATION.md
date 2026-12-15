# Phase5A application controls

Completed2026-10-25, Asia/Karachi, within the functional scope below. The user explicitly requested5A after
accepting the5A controls →5B rooms/admin →6 UI →7 release order. No5B room,
admission, privacy or moderator implementation is included here. Physical
latency, fresh topology-controlled ExpressTURN and endurance checks remain
separate open gates; they do not block controls implementation.

Follow-up2026-10-26: manual acceptance exposed a Windows minimize/restore
freeze and a repeated-restore buffering/position defect. Both are now fixed
with five actual Windows restore cycles and updated regression gates; see
[Windows restore validation](WINDOWS_RESTORE_VALIDATION.md). The Windows binary
hash below is historical; the replacement hash is in that follow-up. The phone
APK was not rebuilt or reinstalled for this Windows repair.

## Implementation

- `commandRegistry.ts` owns command execution, app-scoped key dispatch,
  persisted rebinding, conflict/reset handling and bounded key-repeat behavior.
  Commands preserve synchronous user gestures for audio/file dialogs. Typing,
  IME, select/slider interaction, button activation and dialog focus take
  priority. Held Talk is released by physical-key identity even if modifiers
  or the focused element change. Blur, pagehide, suspension, pointer cancellation
  and unmount stop capture; the existing late-grant protection remains.
- `appCommands.ts` provides the shared action definitions for existing controls,
  stage gestures, keyboard, palette, track menus and contextual targets. Default
  bindings follow PROJECT_PLAN.md. Preferences use versioned device-local keys
  `syncvoice.bindings.v1` and `syncvoice.controls.v1`, not persisted room state.
  Parameter commands expose settings or the appropriate file chooser. Drive
  remains deferred on the public broker; its existing development-only command
  is available only when the broker explicitly enables it.
- `CommandOverlay.tsx` provides searchable commands, shortcut reference,
  rebinding/settings, player menus, track/source panels and a readiness roster.
  Panels have named dialog/menu roles, Escape, bounded focus traversal and
  focus restoration. Android has explicit touch buttons; no global OS shortcut
  hooks were added. Copy/cut/paste/select-all remain available in text fields;
  clipboard denial points to ordinary keyboard editing. Password fields are
  excluded from this menu.
- `MEDIA_READY` is an additive session-envelope packet, validated at the client
  boundary and ordered by a per-session sequence. Updates use the existing
  two-second heartbeat cadence and readiness events. The roster separately
  checks matching sampled file identity and a fresh readiness report. Older
  clients or reports older than6.5seconds show unknown readiness. Reconnect,
  peer replacement/departure and Leave clear the associated transient state.
  The server already relays these bounded session envelopes; no deployment or
  persistent state change is needed.
- Transport diagnostics query selected ICE statistics only while the roster
  is open. They expose direct/relay selection and channel state without
  candidate addresses, credentials or SDP. Sync RTT and estimated playback
  drift are explicitly distinguished from audible/physical latency.
- Android fullscreen accepts an explicit exit request in the existing scoped
  native command. Escape no longer needs to toggle an unknown fullscreen state.
  Low-latency playback remains in libmpv and the existing clock/lockstep engine.

## Final automated gates

| Gate | Evidence |
| --- | --- |
| Full frontend suite |162 passed across30 suites; one optional real-extraction suite/test skipped |
| App-surface tests |Included in162: editing/context menu and browser-key protection |
| TypeScript | Passed after command/UI integration |
| Backend tests |20 passed, including socket lifecycle, static RTC config and room isolation |
| Backend Clippy | Passed, all targets, warnings denied |
| Native Rust tests |8 passed; one optional actual-libmpv C API test ignored |
| Windows/Android ARM64 Clippy | Passed, warnings denied |
| Native formatting | Passed |
| Windows development build | Passed; bundled frontend175.66kB JS /57.88kB gzip |
| Android native-player APK build | Passed, clean exit0, ARM64 debug APK generated |

The optional C API/extraction skips are not recorded as executed checks.
The actual native real-episode gate below exercises the installed players
separately. Compilation and mocked DOM tests alone do not establish device
keyboard/touch/focus/voice acceptance.

## Native verification method

`scripts/verify-public-native.mjs RF8M60NQXJT --verify-path --real-media
--phase5-controls --keep-phone-awake` installs the new APK and uses the actual
bundled Windows executable/public broker. It checks ordinary native voice,
same-file media, controls and reconnect, followed by trusted keyboard/touch,
palette filtering, rebinding/reset, readiness, shared keyboard Play/Pause/Seek,
chat timestamp/send and Talk key release after moving focus. No recording or
credentials are retained. The test owns its instances, forwarding and temporary
phone power preference and restores them on exit.

The actual run and bounded Windows/Android visual review passed after the
corrections below. No later phase was started.

### First device pass and corrections

The first pass completed ordinary voice/media/chat/background/reconnect and all
Windows5A checks. Android touch entry, palette, rebinding/reset and real peer
readiness passed before its process terminated during `Page.captureScreenshot`.
The crash signature was WebView's
`render_widget_host_view_android.cc:2321`, `!input_size_in_pixel.IsEmpty()`;
do not report that run as a successful Android gate. Preserved report:
`test-artifacts/turn/phase5-controls/initial-native-gate.json`.

The batched review also found that native panels occupied only the existing
224-pixel controls strip. Corrections expand the owned WebView for panels and
restore the strip on dismissal, keeping the native source/session/decoder and
Surface alive. Android places its Surface behind the app controls and avoids
zero-sized layout requests. The phone screenshot step now uses the actual
device display via adb rather than WebView's transient compositor-capture path.
No crash checks, permissions or browser protections were disabled. Explicit
focus capture precedes inert background changes. The clock host's roster now
states that local sync RTT is not measured instead of implying a0ms path.

After these changes,31 focused command/UI/room/Talk tests and the final162-test
suite pass. Both apps were rebuilt and the corrected APK installed. The final
gate also requires panels to preserve a playing native session and advancing
position.

## Final native result and artifacts

Room `SV-CC06F67E`, public broker, normal ICE policy `all`, exact built Windows
executable and freshly installed Android ARM64 native-player APK. The run exited0:

- Windows and Android both passed menu entry, searchable palette/focus,
  saved rebinding/reset, fresh matching-file/player-ready roster and transport
  diagnostics. Android menu entry used touch input; key checks used trusted
  debug-protocol input into the actual native WebViews, not a physically
  attached phone keyboard.
- Each device's keyboard Play/Pause and five-second Seek drove both actual
  native players. Timestamp insertion/send and Talk key release after focus
  moved to chat passed. No capture reopened automatically. Opening panels
  retained the native session and advancing playback on each platform.
- Same authorized real MKV/fingerprint, English audio/ASS track menus, two-way
  chat, active background/resume and broker reconnect with retained file passed.
  Voice packet/capture checks passed: Windows152 outbound/Android140 inbound,
  Android358 outbound/Windows268 inbound in the bounded samples. No audio
  recording or new human listening acceptance was collected for this UI change.
- Final captures were inspected together: full-area Windows/Android palette,
  Android readiness roster, and the actual Android episode/subtitles visible
  after panel dismissal. Existing native video rendering is preserved. Software
  keyboard/safe-area polish and the broader layout remain Phase6 work.
- Owned test apps were closed, adb forwards removed and original USB stay-awake0
  restored. Binding preference backups were restored. No network settings,
  public provider configuration, movie bytes or persistent room state changed.

Evidence directory: `test-artifacts/turn/phase5-controls/`:

Machine-readable gate summary: `test-artifacts/phase5a/acceptance.json`.
Current binary hashes were independently rechecked against the actual native
run's hashes after all tests; they match.

- `final-native-gate.json`: full native/media/voice/control evidence and hashes.
- `report.json`: compact5A results.
- `windows-palette.png`, `android-palette.png`, `android-roster.png`,
  `android-player-after-panels.png`: inspected confirmation captures.
- `initial-native-gate.json`: retained failed first pass; not acceptance.

Built/installed SHA256:

| Artifact | SHA256 |
| --- | --- |
| `frontend/src-tauri/target/debug/syncvoice.exe` | `d7358c877d4e1f901f3cef69a12c5c4c5f6bb7d9399058517f83501f1ff4fcca` |
| `frontend/src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk` | `c5818665af207eccb256169e0409d260e6a04340cd2cf4f0d2a6dd195581fe9b` |

## Limits and next action

This controls gate does not accept tight playback timing. Ten raw native
software position differences in the final relay run ranged roughly−417–792ms,
with update ages retained in the report. The previous ExpressTURN baseline
already ranged155–1001ms. These are uncontrolled software samples, not physical
measurements or proof of a UI regression. They do not meet/establish the40ms
target. A dedicated clock/network/drift investigation and controlled measurement
remain high-priority before release acceptance; no speculative timing changes
were made in this controls phase. Fresh topology-controlled ExpressTURN,
physical audio/display timing, endurance, release signing and device breadth
remain open.

The existing Inter font choice was retained per DESIGN.md. Its repeated
`overused-font=Inter` finding was narrowly suppressed with that evidence in
`.impeccable/config.json`; no file/rule-wide suppression or visual redesign.

Phase5A is complete. Overall Phase5 still requires5B. Exact next action on
continuation: explicit Create/Join room intent and atomic duplicate-code tests,
then privacy/admission/admin controls, before the Phase6 UI redesign. Stop here.
