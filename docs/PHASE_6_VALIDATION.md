# Phase6 validation — welcome and room UI

Date: 2026-11-01, Asia/Karachi. Scope: the approved native welcome/theater
redesign. Phase7 release verification and Google Drive work were not started.
Final build/static/reviewer outcomes and remaining limits are recorded below.

## Implemented behavior

- The existing logo is preserved. A static original riverside cinema landscape,
  matte dark ground, warm actions and bundled Onest replace the old lobby.
- Create/Join first, then the appropriate code/nickname, privacy, invitation,
  approval and microphone fields. Existing admission and moderation calls stay
  in use. Waiting, cancellation and errors remain explicit.
- Welcome DOM/artwork unmounts in a room. CommandOverlay is loaded on demand.
  No continuous welcome animation or new framework was added.
- WebView transport auto-hide respects paused/playing state, pointer holds,
  focus, chat and dialogs. Native libmpv keeps its persistent adjacent strip;
  hiding decoration must not resize its playback viewport.
- Chat is a modal Portal with focus containment, Escape and opener restoration.
  Touch sizes, narrow layouts, safe areas and keyboard height are handled.
- Android uses actual window/IME insets because the tested WebView reports a
  full-height visualViewport even when the keyboard covers it. This bridge
  changes CSS viewport/safe-area values, not native media/Surface geometry.
  Dark system bars use light icons. Chat secondary text contrast was repaired.

No backend protocol, clock, Lamport ordering, ACK timing, media adapter or voice
semantics were redesigned. Room state remains ephemeral and videos stay local.

## Matched Windows native playback comparison

Evidence: `test-artifacts/phase6/before-performance.json` and
`after-performance.json`; runner `scripts/verify-phase6-performance.mjs`.
Same computer, private owned broker, two native libmpv instances, same approved
real HEVC/EAC3 MKV, seek around600s, then20s/80 samples. Both runs decoded at
1918x1078 and reported D3D11VA, readiness1.0 and no sampled playback errors.

| Observation | Before | After |
| --- | ---: | ---: |
| Play command to observed playing |259ms|266ms|
| Sampled software position difference p95 |30.5ms|31.6ms|
| Native state age p95 |95.1ms|95.6ms|
| Two-WebView aggregate task duration |766.2ms|425.7ms|
| File open, instances1/2 |1851/1022ms|787/523ms|
| JS heap, instances1/2 |3.55/3.24MB|3.41/3.62MB|

This bounded comparison shows no material short-run regression. File-open
improvement may reflect warm caches; it is not an optimization claim. Software
position differences and a scheduled-start observation are not display drift,
audible voice latency or a sub40ms physical guarantee. The after-run precedes
the final chat contrast/Android inset correction; the final Windows layout was
recaptured, and those corrections do not modify the synchronization engine.
Earlier relay-run drift concerns remain open for release investigation.

## Visual and interaction evidence

`test-artifacts/phase6/windows-ui.json` passed with the final bundled Windows
build. `.impeccable/review/desktop.png`, `desktop-entry.png` and `desktop-room.png`
are Windows app captures. The `phone-*-preview.png` files are narrow Windows
layout previews only: they are not Android evidence. Tested393x852, no horizontal
overflow, bundled Onest, private entry, chat/admin visibility and welcome removal.

Actual emulator: Android Studio **Medium_Phone_API_37.0**, `emulator-5554`,
API37/x86_64, bundled Tauri UI APK, public broker. Report
`test-artifacts/phase6/android-ui.json` passed. Actual adb screenshots:

- `android-phone.png`: welcome/artwork, logo and readable status icons.
- `android-entry.png`: progressive private Create form.
- `android-chat-keyboard.png`: sent message, editable draft, timestamp control
  and Send visibly above the real emulator IME. Native visible height577.9 CSSpx;
  input517.9–565.9px. Full visualViewport914.3px alone was misleading.
- `android-admin.png`: room access/admin surface remains reachable.
- `android-fontscale.png`: font_scale1.3 welcome without horizontal overflow.

The first review correctly rejected the original keyboard screenshot even
though DOM counters passed. The corrected native inset bridge, visible draft
and screenshot are the acceptance evidence. A later harness wait was updated
to use the native visible height as well as visualViewport. Emulator font scale
and hardware-keyboard IME setting were restored to their original1.0/0; test
forwards were removed and the owned debug app stopped.

No Phase6 APK was installed on a physical phone. The emulator UI build does
not enable the ARM64-only libmpv input. It cannot establish Bluetooth quality,
hardware-media compatibility, physical microphone routing, mobile-data topology
or battery/thermal behavior. Large-text coverage is the welcome at1.3, not a
claim that every panel was exhaustively tested at every scale.

## Assets and persistence

The shipping landscape is1200x800 WebP/119600bytes; Onest Latin variable WOFF2
is33760bytes. Exact prompt/source/license records are under `docs/assets/`.
The OFL also ships under `frontend/public/fonts/ONEST-OFL.txt`. No runtime
Google Fonts request remains. Existing logo pixel content is unchanged; origin
metadata was added. The raster provenance scan passed2files/0missing.

The approved direction is `docs/PHASE_6_DIRECTION.md` and its matching surface
brief. A fresh finish reviewer found IME overlap, dark status icons, dim chat
text and stale documentation. Only those material fixes were pursued after
the bounded initial review. The fresh documenter aligned AGENTS.md, PRODUCT.md,
DESIGN.md and `.impeccable/design.json` with the native/local-only scope and
source tokens, verified saved/reopened content and removed the obsolete exact
Inter suppression. No new ignore was added. The old Inter finding is resolved
by the approved Onest change and truthful system documentation. Final reviewer
verdict: **ship**, with all four listed fixes scored resolved. This is a verdict
pass over those fixes, not a new whole-surface audit. Original findings and
verdict are retained in `docs/PHASE_6_REVIEW.md`.

## Automated and native gates

- Final focused viewport/control/dialog tests:11passed.
- Final TypeScript: passed.
- Backend tests:30passed; backend Clippy with warnings denied: passed.
- Windows native tests:10passed,1optional real-C-API test ignored. Actual native
  playback is covered separately by the matched run above.
- Final full frontend suite:182passed/1optional real-media extraction skipped,
  34suites passed/1skipped. JSON: `test-artifacts/phase6/frontend-tests.json`.
- Windows native and Android ARM64 native-player Clippy with warnings denied:
  passed. Native Rust formatting check: passed.
- Android ARM64 native-player debug build: passed; copied to
  `test-artifacts/phase6/android-native-arm64.apk`, not installed on a phone.
- Windows bundled debug build and x86_64 Android UI APK: passed.

Final artifact sizes/hashes are in `test-artifacts/phase6/artifacts.json`.
The installed emulator UI APK matches its named copy. Windows executable:
`frontend/src-tauri/target/debug/syncvoice.exe`. Gradle emits existing AGP9
legacy DSL deprecation warnings; these builds pass. Migration remains release
toolchain maintenance, not an extra Phase6 feature.

Reproduction commands are in `docs/RUNTIME.md`; emulator hot reload is an
existing development workflow, not a newly verified Phase6 session. Use named
copies in `test-artifacts/phase6/` because Android universal output is overwritten
by the next build and can retain previously built ABIs. Development artifacts
are not signed distribution/release acceptance.

## Remaining boundary

Phase6 and its applicable gates are complete. Phase7 remains unstarted:
installer/signing, actual physical-device recheck, multi-peer
and topology-controlled timing, long-session cleanup and release verification.
Automatic OS invitation opening and Drive remain deferred. No new subjective
audio or physical-latency acceptance is inferred from prior user confirmations.
The pre-existing diagnostic tooltip "Sub-Frame Clock Drift" remains legacy
wording outside this bounded design-fix list; it is not evidence for that claim.
All product/design/validation claims use measured estimates and explicit limits.
