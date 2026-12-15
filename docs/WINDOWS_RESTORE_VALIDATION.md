# Windows minimize/restore repair

Verified2026-10-26, Asia/Karachi. Scope: the user-reported black video and white
controls after restoring the Windows app. Phase5B and other small UI issues
were not started.

## Reproduction and fix

The original development executable reproduced the exact screenshot on its
first real title-bar minimize/restore, using an isolated WebView profile,
private ephemeral broker, and the previously approved FMAB MKV. JavaScript
remained diagnostic-accessible, but native updates stopped and visibility
remained hidden after restore. Baseline reports and the temporary traced run
are retained in `test-artifacts/windows-restore/`.

Tracing showed `inner_size()` returning0x0 on minimize. The app passed this to
WebView bounds. The installed Tauri runtime calculates automatic resize ratios
by dividing bounds by the parent client dimensions, producing invalid ratios
at zero size. The libmpv worker did finish stopping/dropping; it was not stuck
decoding the movie. The fix avoids minimized/zero-size layout mutations, repairs
full-window bounds when no player remains, and re-reads the current player owner
when its queued viewport cleanup runs. No temporary tracing remains.

Repeated restoration then exposed another issue: a previously decoded seek
target survived a new native session. Restoring the same target could skip the
seek, leave the decoder at0 and keep the buffering UI stuck. A new unit test
failed before the fix. Clearing that marker on an actual source reload makes
each decoder seek its saved position; PREPARE/COMMIT deduplication within the
same healthy session remains intact. Existing no-media Talk regressions pass.

## Actual Windows checks

Computer Use operated the real title-bar Minimize and restore actions. CDP
observed the app's real room controls and native events; it did not simulate
visibility changes. Five final cycles passed:

| Scenario | Result |
| --- | --- |
| Paused at600s, first restore | Decoded frame600.016s; fresh state; controls visible; buffering cleared |
| Same paused frame, second restore | New native session again decoded600.016s; no skipped seek |
| Minimized while playing | Safe pause; restored611.903s, matching the last playing sample within0.125s; no automatic microphone or playback restart |
| Player menu open | Full800px WebView retained; saved611.903s restored; menu operable; closing it returned224px controls and the native picture |
| Lobby after Leave | Full800px lobby restored with working form and no player |

After the media cycles, Play advanced and Pause responded again. The room and
selected media stayed intact until the explicit Leave. Native update ages for
settled media assertions were1.5–77.6ms; these are event freshness, not playback
latency or synchronization accuracy. Initial restore captures can contain a
short loading frame; final assertions require readiness, the saved position,
and disappearance of the buffering text.

Machine-readable results: `test-artifacts/windows-restore/acceptance.json` and
the `final-*.json` snapshots. The desktop-control helper briefly rejected
activation after external input; the user restored it once, after which final
controlled cycles were completed. An unrelated backend-test Firewall prompt
was left to the user; no Windows security setting was automated.

## Automated verification

- Frontend:163 passed, one optional real-extraction test skipped.
- Native Rust:10 passed, one optional C API test ignored.
- Backend:20 passed.
- TypeScript, frontend production bundle, native formatting, Windows and
  Android ARM64 Clippy with warnings denied: passed.
- Final Windows debug development build: passed.
- Repeated-restore unit regression: failed before the cache fix and passed after.
- Two new native layout regressions cover invalid minimize dimensions and
  restoration after background player teardown/panel transitions.

Rebuilt executable: `frontend/src-tauri/target/debug/syncvoice.exe`.
SHA256: `2e0c1302c868f1d3219dcf001a71442de0e5b9721a538f22bca6771d4732b949`.
Run the usual `SyncVoice.cmd` to use it. Test-only startup profiles and the
loopback diagnostic port are enabled solely by the opt-in test launcher.

## Limits and next action

This was a single Windows device with local real media and an isolated private
room. No new Android runtime, paired public-network, physical audio/display
latency or endurance acceptance is claimed. Android compile checks passed; its
installed APK was not replaced. Existing tight-sync/timing gates remain open.

Exact next action: retry normal Windows minimize/restore using `SyncVoice.cmd`
and report any remaining functional issue with its trigger. Phase5B remains
unstarted until requested.
