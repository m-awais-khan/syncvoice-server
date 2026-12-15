disposition: ship

## persistence

Pass for ROT-001, the Windows welcome-image Pause/Resume correction, reviewed 2026-11-01. This is a fresh review of the reported functional defect against shipped ART-001, not a new composition or Android release review. PRODUCT.md, DESIGN.md, PROJECT_PLAN.md and the existing surface contract are present. The code-led world, bundled artwork, palette and typography are retained; no new comp or quality-bar selection applies. The inherited FORM seed was corroborated in the ART-001 review packet. No native detector ran; the parent reports unchanged assets and the previous provenance scan of four rasters with none missing.

All four required captures were opened and are valid 1280 by 800 Windows welcome viewports: `test-artifacts/pre-release/rot-001/mouse-paused.png`, `mouse-resumed.png`, `keyboard-space-paused.png` and `keyboard-space-resumed.png`. They show the complete welcome composition and the expected selected scenes and rotation icons, with keyboard focus visible in the Space captures. No blank or malformed region prevents inspection. These are actual Windows app captures; this packet makes no new Android acceptance claim.

The matching report records Movie night remaining paused and then advancing to Space adventure with mouse activation; keyboard Space holds Space adventure and then advances to Rooftop cinema. Focus and DOM hover remain true in both reported resumed states. The runner verifies Pause for 8500ms and Resume for 8500ms using trusted mouse/Space events. Reported Windows executable SHA256: `6435a4dade65fb446c65dc0f355f5b44144126a6ff2c040f47fe936feea005c7`. The parent reports nine focused tests, TypeScript and the Windows debug build passing; source inspection confirms the focused regression and unchanged entry/motion guards. Those checks were inspected, not independently rerun by this reviewer.

PROJECT_PLAN.md and the testing log accurately leave review/documentation pending at this point. The scheduled documenter must record the explicit-Resume exception in DESIGN.md and the surface motion paragraph before the parent closes the item. This is completion bookkeeping for the demonstrated behavior, not a request to alter it.

## fidelity

| Element or promise | Classification | Evidence |
| --- | --- | --- |
| Explicit Pause | match | Both input paths retain their selected scene across a complete interval; paused captures show the Resume/play action. |
| Explicit Resume with retained interaction | adaptation | The user reported the welcome rotation control failing. `toggleRotation` now clears the existing hover/focus blockers only when resuming. Both actual Windows input paths advance while the button remains focused and the artwork remains hovered. Explicit intent takes precedence over the interaction used to reach Resume. |
| Fresh pointer/focus interaction | match | The existing entry/focus handlers still suspend rotation. The new regression checks that a later pointer leave/re-entry stops it again; an existing test covers keyboard interaction. |
| Form, hidden-document and reduced-motion safety | match | These remain independent conditions in the interval effect. Resume cannot bypass them. Reduced motion still hides the toggle and keeps manual selection. |
| Timing and lifecycle | match | The same 8000ms interval and cleanup remain. No extra interval, listener or continuous animation was added. |
| TYPE | match | The captured Onest headline, body hierarchy, action labels and caption retain the established ART-001 treatment; the fix changes no type or layout rule. |
| MATERIAL | match | Movie night, Space adventure and Rooftop cinema remain visibly rendered raster artwork. The functional change introduces no substitute material or new asset. |
| GROUND | match | Matte ink, ivory/sand copy and amber controls retain the existing DESIGN.md world; no new ground or overlay was introduced. |
| Original identity, layout and entry actions | match | Original yellow/cyan mark, scene-left/task-right composition and Create/Join controls remain in all four captures. The change is confined to the artwork toggle handler. |
| Accessible action and focus | match | Pause/Resume accessible names continue to describe the next action. Keyboard Space uses the same native button activation path; visible focus remains on the control after activation. |

THESIS, OWN-WORLD, STORY and FIRST VIEWPORT remain intact. FORM is inherited unchanged. The motion promise is preserved with the user-driven explicit-Resume exception described above. No new craft-floor defect is visible in the changed control surface.

## ceiling

Reached within the Windows functional correction: Pause holds, Resume visibly advances, and the existing cinematic scene/task relationship survives. Extra motion, ornament or recomposition would exceed this bug's scope. No Android APK was rebuilt for ROT-001; Android, physical media/audio timing, network behavior and release packaging remain outside this verdict.

## material_fixes

None at the reviewed Windows behavior scope.

## keep

Keep explicit Resume effective without moving focus or the pointer, fresh-interaction/form/visibility/reduced-motion guards, manual scene pause, the quiet interval, existing artwork/layout/logo and unchanged room media behavior.
