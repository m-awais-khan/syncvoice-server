# AGENTS.md — SyncVoice

@C:\Users\LENOVO\.codex\RTK.md

## Approved scope and authority

Read PROJECT_PLAN.md, PRODUCT.md and DESIGN.md before continuing. The plan owns phase authorization, checklists and next actions. Inspect code and the relevant validation report before treating a task as complete. Follow the phase requested by the user; do not restart historical scaffold milestones or begin release work automatically.

SyncVoice is an installed Windows application and Android APK built with Tauri v2, SolidJS, TypeScript, Vite and Rust. Native playback uses embedded libmpv. Browser playback remains a development/fallback path. Phase 6 covers welcome/theater UI; its direction is in docs/PHASE_6_DIRECTION.md and .impeccable/surfaces/frontend-src-app-tsx.md. Google Drive and Phase 7 release packaging/signing remain deferred.

## Working rules

- Prefix every shell command with rtk; use rtk proxy for raw output or unsupported commands.
- Complete authorized work and routine reversible choices without repeated confirmation. Preserve unrelated work and existing room, admission, media and shortcut semantics.
- Prioritize responsive local playback, stable voice and low drift over decoration. Use matched comparisons; software player positions are not physical latency.
- Keep the plan and validation reports accurate. Checkboxes mean verified acceptance, not merely implemented code.
- Preserve original yellow/cyan logo pixels and native icon identity. The shared asset is frontend/src/assets/syncvoice-logo.png; see docs/BRANDING.md. Do not restore the superseded amber Radio mark.
- Follow the matte ink/ivory/amber system and approved bundled Onest in DESIGN.md. Keep original welcome artwork and fonts bundled with provenance/license records; do not add runtime asset requests.

## Architecture and state

- Rust/Axum 0.8 provides admission/signaling. Room, peer, clock, membership and coordination state stay ephemeral in memory using DashMap, locks and Tokio channels. Do not introduce PostgreSQL, SQLite, Redis, Dragonfly, Docker, Firebase or Supabase.
- The authorized normal topology is the public Render broker and direct-first WebRTC (ICE policy all) with ExpressTURN fallback. The zero-database rule does not prohibit these approved services. Never expose TURN credentials or room capabilities in documentation/test output.
- Endpoints are compiled from config/connection.json. Resolve them through frontend/src/core/envConfig.ts and native configuration. Do not hardcode localhost or derive backend ports from frontend ports. Preserve explicit private/LAN/remote modes; see docs/RUNTIME.md.
- Each participant selects this device's own local video. Joining does not transfer files. Do not add uploads, screen sharing or server-side video transcoding. Retain deferred Drive code behind its capability gate; do not re-enable or advertise it in normal local-only builds.
- Small device-local preferences may persist; room state must not. Preserve atomic admission/cleanup and revocation. Last-membership departure releases the room and capabilities; disconnect detection/reconnect semantics do not promise instantaneous network cleanup.

## Rust concurrency and protocol laws

- Never hold DashMap Ref/RefMut, parking_lot read/write guards or equivalent synchronous guards across .await. Clone owned values inside a synchronous scope, drop the guard, then await. Preserve the existing room-map entry discipline for atomic membership insertion/cleanup.
- Axum 0.8 paths use /{param}, not /:param.
- backend/src/protocol.rs, backend/src/admission.rs and frontend/src/types/protocol.ts are the current wire contract. Update both languages and regression coverage together; do not restore obsolete scaffold unions.
- Preserve stable server-announced clock-host election, room/peer sessions, sender validation, deduplication, Lamport action ordering, targeted WebSocket fallback for missing DataChannel recipients, snapshot recovery and reconnect. Clock host and admin are separate roles.
- Keep immediate Pause, readiness/ACK-gated scheduled playback, bounded fallback and drift correction. These mechanisms do not guarantee sub-frame timing, zero stalls or identical device output.
- Preserve atomic Create versus Join, private invitations/approval, pending isolation, Talk/chat permissions, Kick, invitation rotation and explicit admin transfer. Admin cannot remotely activate a microphone. Public Kick revokes membership, not a permanent identity.

## SolidJS and native interaction laws

- Solid components run once. Use createSignal, createMemo, createEffect, onCleanup and createStore appropriately; do not introduce React render assumptions.
- Never destructure reactive props; read props.roomId, for example. Use signals/element refs for frequent media/voice updates without rebuilding trees. Clean up timers, listeners, streams and native handles.
- Retain room-entry user-gesture audio unlock through audioMixer.resumeContext() and native permission handling. Talk pauses playback; release, focus loss, suspension and revoked permission end capture. Starting playback closes microphones. Do not claim this prevents all Bluetooth routing changes.
- Native libmpv owns a separate surface. Preserve valid geometry and the persistent transport strip; do not resize the surface merely to auto-hide chrome. WebView controls hide only while playing and safely idle, with no focus, held pointer, chat, menu or dialog.
- Keep welcome artwork unmounted in rooms and command panels lazy-loaded. Preserve keyboard/IME/text entry, focus restoration, dialog isolation, safe areas, visual-viewport/keyboard handling, reduced motion and touch targets. Avatars are informational, not Talk controls.
- Native audio/subtitle selection uses the playback adapter. WebView fallback uses bounded MKV extraction/JASSUB. Do not substitute it for native libmpv or claim codec support without fixture/device evidence.

## Validation and evidence

Run affected checks and fix introduced failures before marking work complete. Standard gates:

- Backend, in backend: rtk cargo test; rtk cargo clippy --all-targets -- -D warnings; rtk cargo fmt --check.
- Frontend, in frontend: rtk proxy npx vitest run; rtk proxy npx tsc --noEmit; rtk npm run build. Keep optional real-media checks distinct from ordinary tests.
- Native: tests, Clippy and formatting for changed Tauri Rust code, appropriate Windows/Android rebuilds and actual-runtime checks. Use existing scripts/toolchain; do not reinitialize Tauri.
- UI: bounded Windows/Android review, then at most one confirmation round after fixes. Label emulator/browser-width evidence honestly; it does not establish physical phone/audio acceptance.
- Performance: distinguish command observation, sampled position difference and state age from physical display/audio latency. A short Windows comparison does not establish Android, cross-network or endurance performance. Do not invent benchmarks, 100% coverage or universal sub-40 ms promises.

Use phase reports and current artifacts for their specific evidence/limits. Installer, signing/distribution, physical timing and long-session acceptance retain separate gates.
