# Phase 6 finish review

Reviewed 2026-11-01 from supplied files and native captures; no browser or second detector pass. Code-led build, no approved comp or separate quality-bar card. The approved Phase 6 brief governs. The contract seed `seed:4b2dc3305453dffd` is corroborated by `.impeccable/questions/roll.json`.

## Original review

**disposition: fix**

### persistence

PRODUCT.md existed but retained website scope, obsolete glass/violet branding and unqualified bit-identical/sub-frame claims. DESIGN.md retained Inter rather than bundled Onest. All eight required captures existed and were valid: desktop.png, desktop-entry.png, desktop-room.png, android-phone.png, android-entry.png, android-chat-keyboard.png, android-admin.png and android-fontscale.png under `.impeccable/review/`.

### fidelity

TYPE, MATERIAL and GROUND matched: bundled Onest, visibly rendered original riverside raster, matte ink, ivory and amber. THESIS, STORY, FIRST VIEWPORT and FORM matched: original logo, quiet scene/headline, progressive entry, phone artwork hidden in forms and artwork removed in rooms. Persistent native controls were an authorized adaptation preserving playback geometry. Android IME layout and system-bar contrast contradicted native guarantees; chat secondary text had insufficient contrast.

### ceiling

The approved cinema world required native finishing rather than more ornament. Enlarged-font evidence covered welcome only, not every screen.

### material_fixes

1. Restore the Android editable composer, timestamp action and Send above the actual IME. Original keyboard capture showed none. Pointers: `frontend/src/core/viewport.ts`, `frontend/src/index.css` chat-sidebar sizing, `frontend/src/components/ChatSidebar.tsx` composer.
2. Give Android system-bar icons contrasting appearance. Original captures showed black time/signal/battery against a near-black ground. Pointers: Android MainActivity/window configuration and themes.xml.
3. Replace Portal chat timestamp/placeholder `#6E6B65` with readable foreground; the `.app-shell` override could not reach the Portal. Pointer: `frontend/src/components/ChatSidebar.tsx`.
4. Align PRODUCT.md and DESIGN.md with native scope, bundled Onest, the matte palette, asset/font provenance, intentionally persistent native controls and measured-evidence limits.

### keep

Preserve original logo, bundled landscape, two-line headline, progressive entry, artwork removal after joining and native playback geometry.

## Verdict pass

Only the original four findings were scored. The same eight screenshot paths were reopened after recapture; PRODUCT.md, DESIGN.md, AGENTS.md, `.impeccable/design.json` and the affected chat color declarations were inspected.

### verdict

1. **resolved** — `android-chat-keyboard.png` now visibly shows the editable draft “One more episode?”, timestamp action and amber Send control entirely above the actual keyboard, with the message stream constrained above the composer.
2. **resolved** — the recaptured Android welcome, chat, admin and enlarged-font states show readable light time/signal/battery on the dark system-bar ground.
3. **resolved** — the chat timestamp is visibly readable in the recapture; timestamp, empty-state and placeholder declarations now use `#A3A099` directly in ChatSidebar.tsx, so Portal placement does not bypass the correction.
4. **resolved** — PRODUCT.md now records adaptive installed Windows/Android scope and qualified synchronization/file-agreement claims; DESIGN.md and design.json record bundled Onest and the matte ink/ivory/amber system. Documentation preserves logo/provenance requirements, persistent native geometry and evidence limits; AGENTS.md aligns operating instructions with this scope.

### remaining

Clear for the scored fixes; no regressions introduced by this fix batch are visible in the required recaptures. This ship verdict covers the scored fixes, not a new whole-surface audit.

Android evidence is Medium Phone x86_64 API37 emulator WebView UI only; Windows narrow-viewport previews are not Android evidence. Font-scale evidence covers welcome only. No physical phone, Bluetooth, Android libmpv, physical latency or endurance acceptance is implied. Existing Windows before/after records cover two actual libmpv players on one machine with the same real MKV over approximately 20 seconds: ready fraction 1, no recorded playback errors, software position-difference p95 30.5/31.6 ms and Play command observation 259/266 ms. These are bounded software observations.

**disposition: ship**
