disposition: ship

## persistence

Pass for CONNECT-001, the Windows room-entry waiting/error correction, reviewed 2026-11-01. PRODUCT.md, DESIGN.md, PROJECT_PLAN.md and the existing Phase 6 surface contract are present. This is a focused repair of the user's reported misleading connection error, retaining the approved layout, artwork, logo and design world. No new composition, comp round, quality-bar selection or concept roll applies. The inherited FORM reference is unchanged; the preceding ROT-001 review records its earlier corroboration. No native detector ran and the parent reports no hook findings.

Opened the original user screenshot and all five required current captures under `test-artifacts/pre-release/connect-001/`: `desktop-waiting.png`, `desktop-waiting-actions.png`, `narrow-waiting-preview.png`, `narrow-waiting-actions-preview.png` and `desktop-permanent-error.png`. All are valid. Desktop captures are 1280 by 800; narrow previews are 393 by 852. The waiting captures show the form top; the explicitly named actions captures show the scrolled lower form and Cancel. No missing/blank region prevents inspection. Narrow captures are Windows window-width previews, not Android captures.

Inspected WelcomeScreen, waiting styles, SignalingConnection, brokerReadiness, the production timeout wiring and the matching runtime report. The report records waiting without alerts, recovery through an owned private broker, trusted mouse cancellation with request abort and retained code/nickname, and a permanent incompatible-broker error with the form available again. Its artifact SHA256 is `5ff8cbbc12a96eaddd107b1a847f043c8e1c41acffcb06f16248b9f6fff06fb1`. The parent reports 193 frontend tests passing with one optional skip, TypeScript and the Windows build passing. These checks were not independently rerun by this reviewer.

The plan and testing log still mark final verification/documentation pending. The assigned documenter must record the completed scoped results and these limits before the parent closes CONNECT-001. No actual Render cold-start duration was measured, no Android APK was rebuilt, and no new media, voice, different-network, physical timing, endurance or release acceptance follows from this review.

## fidelity

| Element or promise | Classification | Evidence |
| --- | --- | --- |
| Recoverable connection delay | adaptation | The user's original screenshot shows a red Cannot reach/check internet alert while Connecting and automatic retries continue. Current desktop and narrow captures instead state that the server may be starting or unavailable and that retry continues. This directly answers the reported ambiguity without asserting a known cause. |
| Status and alert semantics | match | CONNECTING and PENDING use `role="status"`. A connection error is shown with `role="alert"` only outside the busy states. The runtime report contains no waiting alerts and one terminal alert. Text communicates the distinction independently of color. |
| Bounded waiting and recovery copy | match | CONNECTING names a maximum two-minute attempt and allows cancellation. Production supplies 120000ms; the initial timer spans readiness, socket attempts and backoff, destroys owned work on expiry, and reports an actionable terminal failure. Accepted Welcome or Pending clears this initial budget. |
| Cancel and retained input | match | Both bottom-scrolled captures visibly expose Cancel connection. The runtime report records trusted activation, aborted work, no remaining waiting/error announcement, and retained room code/nickname. The waiting form cannot launch a duplicate submission. |
| Permanent incompatibility | match | The permanent-error capture shows a red compatibility explanation with an enabled Create room action. The status has disappeared. JSON service/version/instance checks remain strict; retryable HTML handling is limited to the configured public endpoint. |
| Established session and admission boundaries | match | Initial deadline cleanup is isolated from the existing reconnect mechanism; Pending has its separate approval wait. Store wiring retains lifecycle checks and cancellation teardown. No room protocol, permission, media or voice behavior is changed by the presentation repair. |
| TYPE | match | Existing bundled Onest headline, form labels and action hierarchy remain. Waiting copy is readable warm text with a coherent line height and wraps cleanly in the narrow capture. |
| MATERIAL | match | Existing movie-night raster artwork remains visibly rendered on desktop and is removed from narrow form entry according to the established surface contract. No new simulated material or replacement asset appears. |
| GROUND | match | Matte ink ground, ivory/sand copy, amber primary action and hairline input boundaries retain DESIGN.md's established world. The waiting message does not introduce an error-colored panel. |
| Identity and composition | match | The original yellow/cyan mark, scene-left/task-right desktop structure and progressive form remain. Narrow form layout keeps labels and controls within its width; the existing scroll container makes the additional status and recovery action reachable. |

THESIS, OWN-WORLD, STORY and FIRST VIEWPORT remain intact; FORM is inherited unchanged. The new copy advances the product promise of plain, accurate readiness information. No introduced craft-floor defect is visible within the changed surface.

## ceiling

Reached within this Windows functional correction: waiting, terminal failure and cancellation now communicate different states using the established cinematic interface. Additional ornament, motion or composition changes would exceed the reported defect. The injected-delay Windows result demonstrates this client behavior, not a measured live Render wake-up or Android runtime result.

## material_fixes

None at the reviewed Windows CONNECT-001 scope.

## keep

Keep honest retry/status wording, the bounded initial attempt, reachable Cancel with retained input, strict broker identity validation, independent pending/reconnect behavior, and the existing artwork, original logo, room/media/voice semantics and phase boundaries.
