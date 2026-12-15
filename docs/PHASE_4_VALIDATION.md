# Phase 4: media completion

Updated: 2026-10-20 (Asia/Karachi). **Phase 4 completed with bounded development acceptance.** The user requested continuation after Phase 3. Later phases have not started. The user asked whether Drive should be dropped; the recommendation was to retain the nearly completed optional path while keeping local playback primary. No removal was requested or performed. Evidence and build hashes are indexed in `test-artifacts/phase4/phase4-acceptance.json`.

## Implementation

- Native decoding, demuxing, styled subtitles and embedded fonts remain libmpv responsibilities. No custom video decoder, transcoding, screen sharing, database, or persistent room state was added.
- The WebView fallback uses a sparse Matroska container reader in an owned worker. It reads TrackEntry boundaries, TimestampScale, signed Block timestamps, BlockDuration/default duration, ASS packet fields, timed UTF8/WebVTT text, and font attachments. AV payloads and Void elements are skipped by declared size. Unknown-size Segments/Clusters are supported. Replacement/leave terminates the scan and renderer workers; native-file fallback uses verified bounded byte ranges rather than downloading a whole file.
- Metadata/cue/font/element limits bound extraction. Compressed/encrypted, laced or unsupported bitmap subtitle formats receive native-player guidance. Missing durations are not guessed. Native libmpv handles its supported container formats directly and does not run the WebView scan.
- External ASS/SSA, SRT and text WebVTT are bounded to1MiB and validated. SRT/WebVTT cues are normalized to ASS; basic emphasis and cue timing are preserved. Full WebVTT region/style/layout behavior is not claimed. Native subtitles use mpv's text-only memory input, never arbitrary paths supplied through IPC. Positive delay displays subtitles later; range is±600s.
- Paused WebView attachment, seeking and delay changes explicitly repaint the current frame. Waiting for a future video-frame callback left paused captions blank; actual screenshot review reproduced and corrected it. Metadata/source generation guards prevent stale extraction or subtitle loads from replacing current media.
- Source changes reset duration, position, tracks, subtitles, delay and fingerprints together. Peer metadata is cleared when its selected file changes or the shared source changes. Late-join Drive state is applied before the video mounts. Native source replacement keeps its owned GPU/player and replaces the input directly, avoiding viewport teardown races and extra startup work. Leave/background still closes the owned player as before.
- Audio tracks are discovered after metadata and later track-list events; switching changes actual track state. Native metadata reflects selected audio/subtitle tracks and codec. Missing WebView track support has visible guidance.
- Fingerprints now report matched, mismatched or not checked. Missing peer files and solo/Drive sessions do not claim equality. Labels describe a sampled three-slice hash and file size, not byte-for-byte proof.
- Native network playback is restricted to root HTTP(S) broker Drive-stream routes and validated file IDs. The broker streams upstream bodies, preserves applicable statuses/range headers, rejects HTML confirmation/login pages, bounds header wait, and cancels abandoned upstream bodies. Load failures persist through automatic Pause and clear on a replacement load. Drive errors give sharing/quota/connectivity guidance.
- Repeated PREPARE/COMMIT seeks reuse a decoded paused target even when the codec reports a nearby frame timestamp (600.016s for a600s target). Play invalidates that remembered target so a later rewind still seeks. Failed sources can be retried at the same URL; healthy duplicate loads remain deduplicated. Regression tests cover both cases.

Format references: [Matroska subtitle mapping](https://www.matroska.org/technical/subtitles.html), [Matroska codec mapping](https://www.matroska.org/technical/codec_specs.html), [mpv command/manual reference](https://mpv.io/manual/stable/). Implementation also uses the installed JASSUB2.5.21 API/types.

## Recorded evidence

All artifacts below are under `test-artifacts/phase4/`.

| Check | Evidence |
| --- | --- |
| Authorized real MKV extraction | `real-mkv-extraction.json`:675,577,938-byte FMAB episode, five ASS tracks with1/83/419/464/350 cues, six attached fonts including a13,572,636-byte CJK font, dialogue after ten minutes. Actual bounded parser took about9.5s on this machine; this is background container extraction, not playback latency. |
| Actual native C API | `native-api.json`: authorized real episode, Play/Pause, seek600s, actual audio IDs1–3, subtitle selection, external text subtitle, delay0.6s and validation/revocation checks. Headless output does not prove physical audio or visual rendering. |
| Bundled Windows native room UI | `windows-media-gate.json`, `windows-external-subtitle.png`: real HEVC/Main10 at1918x1078, English AC3 audio2 and ASS3, seek600.016s, Play/Pause, visible external WebVTT text/delay input, mock Drive H.264/AAC play/seek5s, return to local, denied-stream error and successful recovery, Leave Room. |
| Actual WebView fallback | `webview-media-gate.json`, `webview-ass.png`, `webview-srt.png`: scoped-range worker extraction, actual styled ASS sign/dialogue and SRT captions, paused seek, and all owned workers terminated after Leave Room. The SRT capture temporarily hides transient transport controls to inspect the subtitle baseline; auto-hide is not accepted by that capture. |
| Drive proxy matrix | Owned local upstream tests cover full/range/open-ended/suffix/416, HEAD,403/503, HTML200 rejection, unavailable upstream502, CORS/exposed range headers, and upstream cancellation after downstream drop. The body is streamed without collecting it. No live Google Drive account/file was used. |
| Source/fingerprint regressions | Browser room tests cover reset, late-join Drive, stale local metadata, matched/mismatched/missing-file states; backend test confirms obsolete metadata is absent from late-join rosters. |
| Installed Android native room UI | `android-media-gate.json`, `android-external-subtitle.png`: Samsung SCV41, Android12/API31, ARM64 debug native build. Real SAF-selected HEVC1918x1078 uses MediaCodec, English AC3/ASS selection, seek600.016s, advancing Play/Pause, external WebVTT selected through the scoped provider, delay input0.6s, ready paused frame602.018s with visibly inspected caption. Mock Drive H.264/AAC play/seek5s and return to local without stale external tracks pass. Broker traffic uses Wi-Fi, with no broker USB reverse; only CDP inspection uses an owned ADB forward. Leave Room and owned-process/forward shutdown complete. |

## Remaining verification and known limits

Final automated gates after implementation:

| Gate | Result |
| --- | --- |
| Frontend Vitest |129 ordinary tests passed across23 suites; the environment-dependent real-file suite is skipped in the default run and passed explicitly in `phase4-real` mode. |
| TypeScript / production Vite build | Passed. Main JS154.13kB /50.38kB gzip; parser worker8.81kB. JASSUB assets remain lazy-loaded. |
| Backend tests / Clippy / formatting |16 tests passed; all-targets Clippy with warnings denied and formatting passed. Includes existing reliability and Phase3 runtime tests. |
| Native Rust tests |8 ordinary tests passed; the ignored real-file C API test was explicitly run and passed separately. |
| Windows / Android static checks | All-targets Clippy with warnings denied and formatting passed; Android target is ARM64. |
| Development builds | Final bundled Windows debug executable and native ARM64 Android debug APK built successfully. No installer, release signing, store or distribution acceptance is implied. |

- The applicable Phase4 implementation and development gates pass. Native rendering was visually checked on both platforms, rather than inferred only from track metadata. The final Android APK is installed on the connected phone.
- Earlier rapid track/seek/Play attempts could remain paused. The repeated decoded-target readiness fix now has regression coverage and both final native UI runs pass. Exhaustive rapid-input stress, long sessions and physical synchronization remain Phase7 verification; this smoke gate does not establish their absence.
- No new subjective listening test was performed. Keep the earlier user-confirmed native headphone dialogue evidence separate. Physical latency, sustained drift, post-mute Bluetooth quality and broad device/API behavior remain unverified.
- Live Google Drive sharing/auth/quota/redirect behavior, internet/NAT and release distribution are not accepted by the mock-upstream tests. Drive is optional; local playback remains the primary workflow.
- Android allows all subtitle-picker MIME types while the bounded loader validates extension/text. The installed provider can omit USB-pushed text files from its indexed Downloads collection; the direct internal-storage provider path successfully selects the same scoped fixture. The runner indexes its owned fixture and supports this provider fallback. Broad provider/device behavior is not claimed.
- Existing Google Fonts stylesheet in index.html is blocked by CSP in the native window. It predates these edits and remains for the approved Phase6 bundled-font/document alignment work. The existing narrow Inter design exception remains unchanged; no broader suppression or redesign was added.

## Reproduction

Run from the project root unless a directory is noted; use the project-local SDK/JDK wrapper. The real-file checks read only the user-authorized FMAB episode, using the path recorded in the Phase2 source metadata.

- Frontend: `rtk proxy npm test`, `rtk proxy npm run typecheck` in `frontend/`.
- Real extraction: `rtk proxy npx vitest run tests/mkvRealMedia.test.ts --mode phase4-real` in `frontend/`.
- Backend: `rtk proxy cargo test`, `rtk proxy cargo clippy --all-targets -- -D warnings`, `rtk proxy cargo fmt --check` in `backend/`.
- Native ordinary/static: `rtk proxy cargo test --lib --locked`, `rtk proxy cargo clippy --all-targets --locked -- -D warnings`, `rtk proxy cargo fmt --check` in `frontend/src-tauri/`.
- Native real C API: `rtk proxy node scripts/verify-phase4-native-api.mjs`.
- Builds: `rtk proxy npm run native:build` in `frontend/`; `rtk proxy powershell -NoProfile -File scripts/android.ps1 build -MpvProbe` from root. Android static check replaces `build` with `check`.
- Actual Windows UI: `rtk proxy node scripts/verify-phase4-windows.mjs`; actual WebView fallback: `rtk proxy node scripts/verify-phase4-webview.mjs`.
- Actual phone: `rtk proxy node scripts/verify-phase4-android.mjs RF8M60NQXJT 192.168.1.5` (replace the explicit shared-interface address if it changes; unlock/authorize the phone). It installs the APK and uses only the test-owned broker/upstream, scoped fixtures and temporary inspection forward.

Exact next action: stop after Phase4. Await an explicit request to start Phase5's shared command registry and application controls. Keep the physical/network/release limits above open.
