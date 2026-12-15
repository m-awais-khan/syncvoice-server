# Pre-release testing and revisions

Started: 2026-11-01, Asia/Karachi.

The user is testing one item at a time before release. For each reported issue
or requested change, inspect/reproduce the behavior, implement the correction,
run checks appropriate to the change and record the result here. Update
PROJECT_PLAN.md with progress and the exact next action. Do not start Phase7
automatically or infer acceptance from an unperformed manual/device check.

Preserve the original logo, completed reliability fixes, native playback
geometry, ephemeral room state and low-latency priorities. Drive stays deferred.
Use the emulator for routine Android UI checks; physical playback/audio and
network timing retain their separate device gates.

## Current status

### Android reconnect after network interruption (2026-11-22)

- Report: after mobile internet is disabled and restored, the phone remains on
  “Connection lost. Playback is paused while the room reconnects,” while the
  desktop temporarily retains the phone in its roster.
- Diagnosis: when a retry reaches the broker before the old WebSocket lease is
  removed, the server rejects the resume attempt as “This membership is already
  connected.” The client treated every admission rejection as terminal, ending
  retries during this recoverable stale-lease window.
- Change: after a room has been admitted once, that exact duplicate-session
  rejection now follows the existing bounded-backoff reconnect path. Other
  admission rejections remain terminal. Room state and its resume capability
  stay intact while retrying; no server protocol change is required.
- TypeScript passes. The updated Android debug APK builds and its APK v2
  signature verifies; SHA-256 is
  `c9c1a0d9adb5041f4b6d7228e1ed95fb2355539a11e6da05c00dda9883dd0439`.
- User installed the APK and confirmed recovery after restoring mobile data.
  This closes the reported phone-side case. Desktop-side interruption remains
  a useful cross-client follow-up; no long-duration reliability claim is made.
- The Windows debug executable was rebuilt successfully at
  `frontend/src-tauri/target/debug/syncvoice.exe` (SHA-256
  `129f8c74d5ad0ac3b0863cf24ed6632c2f2087750fb2fb11152ee2ae52b285dc`).
  Desktop runtime recovery is not yet confirmed.
- Follow-up: the user confirmed that the desktop still did not recover. The
  browser can silently answer WebSocket control-frame pings even when the room's
  application channel is no longer usable, so the UI had no reliable way to
  detect a half-open socket. Added an optional broker application heartbeat:
  clients ping every 5 seconds and reconnect if no acknowledgement arrives for
  15 seconds. Network-offline immediately marks the session reconnecting, and
  network-online restarts room resume immediately. The lost-connection banner
  now also has a 48px “Reconnect now” action. New clients enable heartbeat only
  when the server advertises support, preserving compatibility during rollout.
- Frontend TypeScript, backend formatting/check/Clippy, and Windows/ARM64 Android
  debug builds pass. The latest Windows executable SHA-256 is
  `1536bc476e7ec903f95f9ae6142d61bb19df4e6976ff62b9a176bacac84cb889`.
  The Android APK signature verifies; SHA-256 is
  `dffec9e31e79d5495c51253e067b29cb2df9fd6eeb69afc5cb6ca857f34b2319`.
- The matching broker commit is on GitHub main as `df46476` and its build
  succeeded on Render, but after 15 minutes the deploy remains
  `update_in_progress`. No broker-ready/server-available log or event has
  appeared, and the public endpoint has not responded from the available probes.
  Code inspection confirms server mode binds `0.0.0.0` and reads Render's
  `PORT` (falling back to 10000), so the recorded `127.0.0.1` startup URL is
  metadata for local discovery, not the listener bind address. Render reports
  an automatic TCP health check and no custom HTTP health-check path. Available
  evidence does not establish a port-binding fault; the first new instance has
  not produced a process-start log to diagnose.
  A single cache-cleared retry was accepted as deploy
  `dep-dc1ispouq40c73cit820`, but it is still `queued` behind that stalled
  rollout. Avoid repeated deploy requests while Render is processing this
  state. The current Render connector exposes no cancel-deploy operation; the
  user must cancel `dep-dc1iom5g1s2s73dg8o40` on the service's Deploys page. Per
  Render's deploy guidance, canceling the active deploy should start the waiting
  retry. This is a deployment/startup blocker; do not tell the user to test
  heartbeat behavior until Render reports the service Live. Updated-client
  runtime recovery confirmation is pending.

### Desktop fullscreen room exit (2026-11-22)

- Report: leaving a room while the Windows app is fullscreen returns to the
  welcome screen without the window title bar or a visible close control.
- The room exit path now leaves the room, then exits fullscreen for a normal
  leave. This also covers the admin transfer-and-leave path. The explicit
  transfer-and-close flow still closes the window directly.
- TypeScript and the Windows Tauri debug build pass. The executable is at
  `frontend/src-tauri/target/debug/syncvoice.exe`. Manual fullscreen/leave
  confirmation passed per the user's report: leaving the fullscreen room
  restored the welcome window controls.

### Android portrait fingerprint indicator (2026-11-22)

- The user clarified that landscape already shows the indicator; the missing
  state is in portrait. The narrow transport container hides the whole
  fingerprint badge there. The correction restores the icon in the dock's
  timeline/status row only in Android portrait, hides its label and strips the
  pill padding/border. The 16px matched/warning icon retains the existing
  colors and accessible hover description, without enlarging the control bar.
- TypeScript and production frontend build pass. The ARM64 APK built and its
  v2 signature verifies at
  `test-artifacts/pre-release/latest-apk/SyncVoice-phone-arm64-native-debug.apk`
  (SHA-256 `50fff46a1c7b9320491764c35aacade4202dd8d8a716471b972da14b023187f2`).
- The connected emulator reported `offline`, so no screenshot review was
  possible. The user confirmed the phone portrait fingerprint check passed,
  including the compact bar treatment. This is user-reported physical-device
  acceptance; there is no emulator capture for this check.

### Android task-removal room departure (2026-11-22)

- Replaced the brief JobScheduler departure job with an Android foreground
  service started for each connected room. Android now displays an ongoing
  room notification while active. The service receives the current
  authenticated leave endpoint and payload, handles `onTaskRemoved`, retries
  transient HTTP failures up to six times, then removes its notification.
  Configuration changes do not stop the room service.
- The x86_64 and ARM64 APK builds completed. The ARM64 APK v2 signature
  verifies. The verification script now asserts the foreground service is
  active and retains the desktop/guest Recents-swipe admin-succession flow.
  Script syntax check passes.
- Physical-phone test on the first handoff build showed both native callbacks,
  followed by HTTP 204 after retries; the user confirmed the desktop guest
  disappeared. The final ARM64 APK adds callback deduplication and was
  reinstalled. On that exact build, the user confirmed the guest disappeared
  within about 2-3 seconds. Logcat showed both callbacks and HTTP 204, and
  `dumpsys` confirmed the foreground service stopped afterward. SHA-256:
  `7e04aed4bbd4ec7ea241553d09cef97aa1c3053570146b28b8349d3c85033b7b`.
  Guest Recents removal is accepted on the tested phone. Admin succession
  also passes on the user's report: swiping the phone while it is admin
  transfers ownership to the desktop participant. Both Recents behaviors pass
  on the tested setup.

### Compact Android landscape controls (2026-11-19)

- Loaded Android landscape playback puts the seek slider above a single
  button row. The button row scrolls horizontally when space is limited.
  The minimum button targets and seek hit area remain 48 CSS pixels.
  Native side-by-side video uses a smaller bottom-dock reservation.
- Frontend checks passed with 261 tests and one optional media skip,
  along with TypeScript and the production build. Both Android APKs
  built. The ARM64 phone APK has a verified v2 signature and contains
  ARM64 `libapp_lib.so` and `libmpv.so`. Source and APK hashes are in
  `test-artifacts/pre-release/landscape-transport/artifacts.json`.
- The installed Medium Phone emulator at 914 by 411 CSS pixels measured
  a 138.48px dock with chat closed or open, including the bottom safe
  area. Earlier landscape reports at that viewport measured 177.52px
  closed and 249.52px with side-by-side chat. The new seek hit area and
  smallest button target both measured 48px. Real taps hid and showed
  the bar at fixed video geometry and a real swipe scrolled the narrow
  row with chat open. Portrait, real keyboard and empty-room chat passed.
  See the accepted report and screenshots in
  `test-artifacts/pre-release/landscape-transport-final/`.
- The first test stopped at a 50px harness limit for the 52.95px row,
  which includes its scrollbar. A cold boot recovered a stale emulator
  orientation before the confirmation passed against the same APK.
  The emulator used the local WebView playback fixture. Physical-phone
  native playback acceptance remains open. On Nov 22, the user confirmed
  the latest ARM64 APK passes the landscape control-bar check.

### Render idle recovery retest (2026-11-22)

- User reports the idle recovery test passed after leaving the service
  inactive and checking the status page and app connection. This closes
  the prior recurring idle incident at the user's tested scope. No new
  Render logs or timed cold-start measurements were provided.
- Continue the remaining user-led pre-release checks before deployment.

### Compact portrait chat tool spacing (2026-11-15)

- The portrait chat row inherited the stacked layout's full-width,
  space-between tools group. The scoped override now uses automatic
  width and start alignment.
- Production build and TypeScript pass. In the installed x86_64 emulator
  APK, Subtitle, Audio, Local file, Chat and Fullscreen each measured
  48px wide with four 4px inter-button gaps. Total group width is 256px.
  The portrait video remains 411.43 by 231.43 CSS pixels at x=0, y=24.
  Stage taps, chat/IME, landscape chat and empty-room chat checks passed.
  The screenshot named `portrait-tool-spacing.png` shows the initial
  visible section of the row rather than the offscreen tools. Spacing
  acceptance uses measured button rectangles in `report.json`.
  Evidence is in `test-artifacts/pre-release/portrait-tools-spacing/`.
- The emulator APK is rebuilt and installed. The updated ARM64 native
  phone APK is ready at the existing latest-APK path and its v2 signature
  verifies. `artifacts.json` records source and APK hashes.
  Physical-phone acceptance remains open.

### Portrait empty-space control toggle (2026-11-15)

- The loaded Android stage background now toggles controls on single
  click. Pointer down, move and release on that background use the same
  visibility policy as the video, allowing both hide and reveal.
- Clicks originating from controls, chat or the video keep their existing
  handlers. Empty rooms retain visible controls. Desktop behavior is
  covered by the regression check.
- All 261 frontend tests pass with one optional real-media skip, plus the
  TypeScript and production build gates. The 20 affected tests include
  full pointer down/move/up/click sequences and chat/desktop guards.
- Actual Medium Phone emulator taps confirmed empty-space hide/reveal,
  video hide and subsequent empty-space reveal. The video rectangle stayed
  at x=0, y=24, width=411.43 and height=231.43 CSS pixels. Portrait chat and
  real keyboard entry, landscape chat and full-screen empty chat passed.
  Screenshots and `report.json` are in
  `test-artifacts/pre-release/portrait-stage-tap/`.
- The initial attempt was covered by Android's System UI ANR dialog and
  failed the tap check. `initial-system-ui-failure.json` and its PNG retain
  that evidence. A cold boot recovered System UI and the confirmation
  passed with the same app source.
- The updated x86_64 emulator APK is installed. The ARM64 native phone APK
  is ready at `test-artifacts/pre-release/latest-apk/SyncVoice-phone-arm64-native-debug.apk`.
  Its APK v2 signature verifies, with ARM64 libapp and libmpv bundled.
  `artifacts.json` records source and APK hashes. Physical-phone acceptance
  remains open.

### Render idle and wake comparison (2026-11-08)

- Current revision `c1d3190` answered after deployment. After idling, a
  direct HTTPS request completed TLS and sent `GET /api/runtime`, then
  received zero response bytes in 75 seconds. A browser-style request
  to `/` also timed out. `/robots.txt` returned Render's idle response
  at 2:55:01 PM PKT. Render had no new broker startup or failure event.
- The deployment comparison found no changes to the broker's listener,
  port selection, start command, or shutdown handler in the overnight
  updates. To isolate those updates, the pre-overnight `a311604` revision
  was temporarily deployed on the same Free Singapore service with the
  same settings. Render logged the launch and the broker's ready line
  70 ms apart, then confirmed port 10000. `/api/runtime` returned valid
  JSON in 251 ms at 3:04:38 PM PKT.
- The scheduled experiment was stopped at the user's request before it
  could send a wake request. On resumption, the first probe was
  `/robots.txt` at 3:24:20 PM PKT. It returned the idle marker, confirming
  spin-down. The bounded wake test ran from 3:24:21 to 3:29:21 PM PKT.
  All four `/api/runtime` requests timed out without HTTP response headers.
  Render had no logs or events from 3:19:30 through 3:29:42 PM. Instance
  metrics stopped at 3:19 PM. The older code reproduces the failure.
  Evidence is in `test-artifacts/pre-release/render-idle/`.
- `c1d3190` was restored at 3:32:38 PM PKT. Warm root HTTP 200, runtime
  identity, public WSS joins, targeted signaling and fallback, room
  isolation and eventual cleanup passed in `restored-public-smoke.json`.
  The support report in `docs/RENDER_DEPLOYMENT.md` records the exact
  wake window. Host-side root cause and durable idle recovery remain open.

### Stable Android portrait video with chat and IME (2026-11-08)

- Portrait loaded video occupies a full-width 16:9 viewport at the safe
  top of the screen. Existing Fit/Fill/Stretch presentation applies within
  that area. Its dimensions come from width, independently of chat and
  keyboard height.
- While portrait chat is open, playback controls use one 56px horizontal
  scrolling row below the picture, with existing actions and 48px touch
  targets. Chat takes the remaining visible height above the keyboard.
  Native libmpv's SurfaceView uses the same portrait rectangle.
- The first emulator run confirmed stable video dimensions on chat open,
  then detected a late 24px safe-top shift when IME opened. The Android
  viewport bridge now accepts a scoped ready message after the page
  attaches its inset listeners. Initial safe-area information is therefore
  requested before room interaction. A specific regression test covers
  that initialization order.
- Frontend tests passed (258, one optional real-media skip), TypeScript
  and bundled build. After the inset correction, 18 affected tests and
  TypeScript passed again. Final emulator confirmation passed. The video
  viewport remained at x=0, y=24 and 411.43×231.43 logical pixels across
  chat closed, chat open, IME shown, and chat closed again. Portrait chat
  height adjusted from 602.86px to 266.48px with IME visible, and its
  composer stayed above the keyboard. Actual keyboard text entry passed.
  Landscape side-by-side chat and empty-room full-screen chat also passed.
  The emulator x86_64 APK is installed. The final ARM64 native APK built
  and passed APK v2 signature verification. Its ARM64 app and libmpv
  libraries are bundled. `artifacts.json` records source and APK hashes
  and confirms the generated Activity matches its maintained source.
  Evidence and screenshots are in
  `test-artifacts/pre-release/portrait-chat/report.json`. First-run evidence is
  `test-artifacts/pre-release/portrait-chat/initial-insets-failure.json`.
  The matrix uses WebView fixture playback on the emulator. Physical
  native-phone acceptance is a separate gate.

### Public browser status page (2026-11-08)

- The backend serves a branded status page at `/`, with bundled original
  logo, Onest font and its license. HTML and the checking script use
  `Cache-Control: no-store`.
- On load, browser history restoration and Check again, the page requests
  `/api/runtime` and validates the service, protocol and room-access
  identity. It shows the check time and browser request duration. It
  performs no periodic polling or room creation.
- The success text confirms the browser's runtime-endpoint reachability
  at that check. An unreachable page does not distinguish hosting,
  routing and local network failures. App admission, WebSocket signaling,
  playback and voice have separate acceptance gates.
- Backend tests (35), Clippy and formatting pass. A loopback route test
  verifies the HTML, script, original logo and font responses and
  no-store headers on the HTML/script.
- Headless Edge checks pass at 1200×900 and 390×844 browser widths.
  The page loads its bundled assets without horizontal overflow.
  HTTP 503, HTML loading response, wrong identity, network failure
  and simulated timeout show a failed result. Manual retry recovers.
  This is browser-width evidence. See
  `test-artifacts/pre-release/status-page/browser.json` and screenshots.
- Commit `c1d3190321a59d328a4de119def8c7f92977c2da` advances the
  existing server repository from `49c9d30`. Its comparison contains
  nine backend files/assets and two scoped documentation additions.
  Other backend source hashes match the remote baseline. Render
  deployment `dep-dbo3b37f3r2c73a2q2jg` is in progress.
  Render compiled the release successfully in 10.39 seconds. Deployment
  entered `update_in_progress` at 1:42:07 PM PKT. The logs then contained
  Deploying and WEB_CONCURRENCY, with no Running or broker-ready entry.
  Public browser navigation timed out, and a separate public HTTP request
  received no response within 90 seconds. Reports are under
  `test-artifacts/pre-release/status-page/public/` and
  `public-http.json`. Public status-page acceptance is still pending.
  It failed at 2:00:07 PM PKT after a port-scan timeout. Render logged
  the previous instance Running and broker-ready at 2:00:20 PM PKT.
  A direct public runtime request then returned HTTP 200 at 2:02:43 PM PKT.
  A single fresh retry, `dep-dbo3l8hsrm7s73astckg`, deploys the same
  tested commit. It became Live at 2:05:02 PM PKT.
- Public acceptance passed at about 2:05:50 PM PKT. The root HTML,
  checking script, original logo and font all return HTTP 200 and match
  the local source byte-for-byte. The HTML/script retain no-store.
  `public-http.json` records the checks and hashes.
- Headless Edge opened the actual public root URL, verified its real
  runtime identity, and passed desktop/mobile-width layout and
  failed-check/retry scenarios. See `public/browser.json` and its
  screenshots. The earlier failed browser report was replaced by the
  successful final run. Earlier deployment failures are retained here.
- Status-page implementation, publication and warm public acceptance
  are complete. This does not establish recovery after a future
  Render idle period. The idle-wake incident retains its separate gate.

### Five-minute connection countdown (2026-11-08)

- Create and Join now share a five-minute deadline that survives each
  readiness and WebSocket retry. Cancel aborts the pending attempt and
  preserves the form. Successful admission or pending admin approval
  removes the countdown.
- Fake-clock tests verify continued retries beyond 120 seconds, successful
  admission at 150.5 seconds, and cancellation of an in-flight readiness
  request at 300 seconds. The UI test verifies the countdown changes from
  5:00 to 3:00 even when the retry message changes.
- A direct HTTPS request to the public `/api/runtime` endpoint received
  no HTTP bytes before its 310-second limit. Render's idle
  `/robots.txt` marker responded at 12:46:57 PM PKT. This probe was
  separate from the emulator's room creation attempt.
- Installed emulator public test completed after 300.356 seconds with
  no room admission. The countdown started at 5:00 and showed 2:59
  after the former deadline. Cancel and countdown fit the viewport
  without overlapping. Four readiness requests ended with no HTTP
  response. The first three ran about 75 seconds each and the last was
  aborted by the overall deadline. The terminal message correctly
  reported five minutes. Evidence is
  `test-artifacts/pre-release/latest-apk/android-startup-five-minute.json`.
- Frontend gates passed with 258 tests and one optional real-media
  test skipped, TypeScript and bundled build. After adjusting the
  form's waiting controls, the 23 affected
  tests and TypeScript passed again.
- Controlled emulator comparison joined an isolated local broker in
  5.666 seconds after an injected initial 503 response. Its countdown
  began at 5:00 and its waiting controls fit without overlap.
  Evidence is `android-startup-controlled-five-minute.json` beside
  the public report. This confirms recovery when a broker responds.
- Final Windows runtime check passed waiting status, ticking countdown,
  controlled recovery, cancellation with preserved fields and terminal
  identity rejection. In an 800-pixel-tall window the form needs scrolling
  to reach the countdown after a longer retry status appears. Evidence is
  `test-artifacts/pre-release/connect-005/report.json` and
  `desktop-countdown.png`. The runtime checks use an isolated app
  profile and broker.
- Windows and both Android targets rebuilt. The phone ARM64 debug APK
  passed APK v2 signature verification and is ready for manual installation.
  The final x86_64 APK was installed on `emulator-5554` for the controlled
  comparison above. File hashes are recorded in
  `test-artifacts/pre-release/connect-005/artifacts.json`.
  Physical-phone acceptance of this update remains untested.

### Android unread chat dot at narrow widths (2026-11-08)

- The transport container rules hid every `span`, including the dot.
  The rules now hide only the marked text labels. The unread dot keeps its
  existing color, size and accessible count.
- A message from a synthetic admitted peer on the public broker reproduced
  a hidden dot and a correct unread count at 411 logical pixels in both
  media states. The rebuilt emulator showed the 12px dot in each layout
  and cleared it after reading. The loaded case used a local WebView video
  fixture. Reports and captures are in
  `test-artifacts/pre-release/chat-003/badge-baseline/` and `badge-fixed/`.
- All 258 ordinary frontend tests, TypeScript and the production bundle
  passed. One optional real-media test was skipped. The ARM64 native
  debug APK was rebuilt and its v2 signature verified. Its SHA-256 is
  `bfbc255bb55636e5042cef018c73032b3cc3a739a94cd6f47bfdf4140a25c73d`.
  Physical phone testing remains pending.

### Public broker startup timeout on Android (2026-11-08)

- The installed Android emulator reproduced the room creation error in
  120.1 seconds. It requested the configured public `/api/runtime` twice.
  Both requests ended with no HTTP status, canceled at approximately 75 and
  44 seconds by the per-request and overall deadlines. No CORS error was
  reported. See `test-artifacts/pre-release/latest-apk/android-startup-baseline.json`.
- The desktop resolved the same hostname and established TLS. HTTPS requests
  to `/api/runtime` and `/`, and a WebSocket upgrade probe, received no HTTP
  response during their respective deadlines. Render's `/robots.txt` edge
  response was reachable. The deployment's Events could not be inspected
  directly because dashboard access timed out. The user supplied an Events
  screenshot showing commit `49c9d30` Live and no later event visible.
- The same installed app retried after a controlled HTTP 503 and created a
  room on a real isolated local broker in 5.6 seconds. The harness redirected
  the readiness and WebSocket traffic only inside the test WebView. See
  `test-artifacts/pre-release/latest-apk/android-startup-controlled.json`.
  This proves local retry and admission. The public cold start and exact
  hosting cause remain unverified.
- The user restarted the Render service at 9:57 AM PKT. The screenshot
  shows the restart event and deploy `49c9d30`. The installed emulator
  repeated the timeout in 120.2 seconds and both readiness requests ended
  without a response. The desktop probe finished TLS in about 0.08 seconds
  but received zero bytes in 50 seconds. Render still served its sleep
  marker. See `test-artifacts/pre-release/latest-apk/android-startup-restarted.json`.
  The user supplied the Application Logs view with no entries for the
  9:57 AM restart. It shows Render marking the original deploy live and
  detecting port 10000. In server mode the broker binds `0.0.0.0`; the
  `127.0.0.1` URL in `SYNCVOICE_BROKER_READY` is constructed separately
  for local probes. A new desktop check still completed TLS and timed out
  without HTTP response. The point of failure within the hosted service
  remains unverified.
- A manual redeploy of `49c9d30` rebuilt the release binary and went live
  at 10:11 AM PKT. The installed emulator created a public room in 2.4
  seconds with HTTP 200 from `/api/runtime`. See
  `test-artifacts/pre-release/latest-apk/android-startup-redeployed.json`.
  The user deferred the post-idle wake check. The successful warm test
  establishes recovery after redeploy. The cause of the earlier failure
  and cold-start recovery remain unverified.

**Error to match on recurrence**

> The server did not become ready within two minutes. It may be unavailable, or your connection may be offline. Try again shortly.

- The user reported recurrence on desktop and mobile after the successful
  redeploy check. At 10:35 AM PKT on Nov 8, Render served its sleep marker
  (`CF-Ray: a5723700781d03e8-KHI` for `/robots.txt`). The desktop completed
  TLS but received zero HTTP bytes in 100 seconds from `/api/runtime`.
  The emulator timed out in 120.1 seconds with two readiness requests and
  no HTTP response. See
  `test-artifacts/pre-release/latest-apk/android-startup-cold-recurrence.json`.
  The failure within Render's wake or routing path remains undetermined.
  At 10:40 AM PKT a follow-up still returned the sleep marker and the
  readiness probe timed out without an HTTP response. The signed-in Render
  dashboard was open, but Work settings disabled browser access for the
  diagnostic session. The next dashboard check is Events and Application
  Logs for 10:35–10:38 AM PKT on Nov 8.
- The user supplied the Render **All logs** view for the last hour. The
  last visible entry was the port 10000 detection sequence at 10:16 AM
  PKT, with no broker startup visible for the 10:35 AM attempts. This
  supports a failed wake or routing path. The log view alone does not
  establish whether Render's edge received an individual readiness request.
- Read-only Render connector checks confirmed that the Free Singapore
  service was unsuspended and that the `49c9d30` redeploy remained Live.
  The last broker-ready log was at 10:11:35 AM PKT. CPU and memory samples
  for the deployed instance ended at 10:29 AM PKT, consistent with idle
  shutdown. Events showed no crash, suspension, or later deploy after
  10:11:39 AM PKT. The HTTP request metric returned no samples for the
  query, so it cannot establish whether a specific request reached Render.
  The service uses the default TCP health check. A follow-up public
  readiness probe again received no HTTP response. The exact failure in
  the wake or routing path remains unverified.

- The user reported recovery after clearing the Render build cache and
  redeploying. A public readiness probe returned HTTP 200, and the Android
  unread badge tests joined the public broker. Wake after idle has not
  been retested on that deployment.
- After the cache-clear deploy went live at 11:04:46 AM PKT, the user
  reported the timeout again. Render recorded instance CPU and memory
  through 11:33 AM PKT and no subsequent failure event. At 12:13 PM PKT,
  Render returned its sleep marker and `/api/runtime` completed TLS but
  received no HTTP bytes in 70 seconds. The marker request's `CF-Ray` was
  `a572c5f0cb268e3a-KHI`.
- Review of deployed commit `49c9d30` against its parent confirmed that
  it adds authenticated room departure and admin succession. The broker
  startup, port binding and `GET /api/runtime` handler are unchanged.
  All 34 local backend tests passed with loopback sockets available,
  including authenticated departure before and after socket close. This
  does not establish whether the parent and current commit behave the same
  after idle on Render. Compare both on an isolated service or obtain a
  wake trace from Render before treating either commit as the cause.

**Retest after idle**

1. Leave all public rooms and allow at least 16 minutes without requests to
   the public broker. Avoid opening its URL or probing `/api/runtime` during
   the wait so the Android room request can be the first wake attempt.
2. In the installed Android app or emulator, select **Create room** and use a
   fresh room code. Record the attempt time, whether the room opens within
   two minutes, and the exact message if it fails. The emulator runner is
   `rtk proxy node test-artifacts/pre-release/latest-apk/check-android-broker-startup.mjs cold-retest`.
3. If the timeout recurs, compare the Android trace with a desktop request to
   `/api/runtime` after the Android attempt finishes. Check Render Events
   and Application Logs at the attempt time before restarting or redeploying.
   If the room opens, record the elapsed time and any evidence that Render
   had spun down before the attempt.

### Compact Android chat heading (2026-11-08)

- Android omits the desktop shortcut hints and reduces the heading to one
  row. The close button retains a 48px minimum touch target.
- Frontend gates passed with 258 tests, one optional real-media skip,
  TypeScript and production build. The x86_64 emulator build and install
  passed. Room entry timed out waiting for the public broker, before chat
  could open, so this update's runtime geometry and keyboard acceptance
  remain pending. Evidence is in
  `test-artifacts/pre-release/latest-apk/compact-chat-header-emulator.json`.
- The native ARM64 phone APK was rebuilt and its v2 signature verified.
  SHA-256 is `7ee6d1f306b96b5c8af2fdda7f2e64d5910e5a6b27600b697e4559087107d11b`.
  Physical-phone install and acceptance are pending.

### Full-screen chat in an empty Android room (2026-11-08)

- Empty-room chat covers the available Android window and suspends room
  controls behind it. The X returns to the room. Loaded-video chat retains
  its stacked or side-by-side playback layout.
- The installed Android emulator passed at 411 logical px. With its actual
  software keyboard open, chat began at y=0 and ended at the visible
  viewport bottom, with the composer above the keyboard. Tapping X restored
  the room and dismissed the keyboard. The same run loaded a local WebView
  video fixture and verified that Play, Pause and video clicks kept chat open.
  Evidence: `test-artifacts/pre-release/latest-apk/full-screen-empty-chat-emulator.json`.
- TypeScript, the production frontend build and 258 frontend tests passed.
  One optional real-media fixture was skipped. The layout scan returned no
  findings. Physical phone verification is pending.
- The ARM64 APK built and passed signature and ABI verification. SHA-256
  `39a11002c6ab1db4ab7c20567338ee4a32dbf99aed0559c3aea04b07592bba41`.

### Keep chat open while using playback (2026-11-08)

- Chat is nonmodal. The stage and dock stay interactive, and the dock's
  Chat button focuses the pane once open. X, chat shortcuts and Android
  Back explicitly close it. Drafts survive closing and reopening. Separate
  modal command panels temporarily suspend interaction with both surfaces.
- The rebuilt Windows app passed a native stage click and pointer clicks
  on Play, Pause and Focus Chat with a local libmpv fixture. Chat stayed
  open and its draft survived. The close button and Ctrl+Shift+M dismissed
  it explicitly. Native stage clicks released chat input focus. The split
  geometry still passed at 820, 1280 and 1920 px.
  Evidence: `test-artifacts/pre-release/latest-apk/persistent-chat-windows.json`.
- The updated Android emulator also passed video clicks, Play, Pause, Focus
  Chat and explicit dismissal using a local WebView video fixture. The
  stacked pane fit above the gesture bar. Evidence:
  `test-artifacts/pre-release/latest-apk/persistent-chat-emulator.json`.
  A physical phone check is pending.
- TypeScript, the production build and 257 frontend tests passed. One
  optional real-media fixture was skipped. The layout scan found no issues.
- The ARM64 APK built and passed signature and ABI verification. SHA-256
  `5f79cab9656244ab8c248a6ebc86cc56fd1af0677d2faac519d38a03d14fd40f`.

### Full-height chat with loaded media (2026-11-08)

- In side-by-side mode the dock ends at the video column edge and uses the
  width of that column to choose its rows. Chat extends to the bottom.
  Narrow screens stack video and its dock above chat. Closing chat restores
  the full-width dock. Windows and Android size their native video surfaces
  using the dock reservation for the actual video column.
- In the rebuilt Windows app with a local libmpv fixture, the native video
  surface, WebView dock and chat divider aligned at 1920, 1280 and 820 logical
  pixels. The controls fit at all three widths and chat reached the bottom.
  Closing chat restored the full dock width. Evidence:
  `test-artifacts/pre-release/latest-apk/full-height-chat-windows.json`.
- The 411 px Android emulator WebView loaded the local fixture and stacked
  video, dock and chat without overlap. The chat pane reached the bottom and
  the composer cleared the gesture bar. Closing chat restored the normal
  dock. Evidence: `test-artifacts/pre-release/latest-apk/full-height-chat-emulator.json`.
  Physical Android libmpv layout remains for a phone check.
- TypeScript, the production frontend build, 256 frontend tests and 12
  native Rust tests passed. One optional fixture and one native diagnostic
  were skipped. Native formatting and Clippy passed, and the layout scan
  returned no findings.
- The final ARM64 build passed signature and ABI verification. SHA-256
  `b4c6e179fe988cc81cf03f7bb4c4c6f00804a210c848eac147598fa0cd88eddb`.

### Empty-room chat space and emoji dismissal (2026-11-08)

- Empty-room chat reaches the bottom of the visible viewport. Wide layouts
  place the compact room controls alongside the pane. Media rooms retain
  the reserved height of the full playback controls.
- Keyboard shortcuts now appear beneath the Room chat heading. Clicking
  the composer or message area dismisses the emoji picker and preserves the
  draft. Selecting an emoji keeps the picker open for additional selections.
- At 1280 × 800 in the rebuilt Windows app, empty-room chat reached y=800.
  After local video selection the chat edge and full dock both met at y=700.
  Both click dismissal paths and draft retention passed. Evidence:
  `test-artifacts/pre-release/latest-apk/empty-chat-windows.json`.
- The Android emulator at 411 logical pixels reached the bottom of the
  visible viewport with 24 px below the composer for the system gesture
  area. Header placement and both emoji dismissal paths passed. Evidence:
  `test-artifacts/pre-release/latest-apk/empty-chat-emulator.json`.
- TypeScript, the production frontend build and 256 frontend tests passed.
  One optional real-media fixture was skipped. The layout detector returned
  no findings for the changed surface. Physical phone checks remain pending.
- The final ARM64 APK was built and its signature and ABI were verified.
  SHA-256 `89461b6c16785680c742fe7f3563f6b4ae3a2b91f3014460f027ed6c2e0009b8`.

### Immediate admin handover on Android task removal (2026-11-08)

- Reproduced the user's order with an actual Windows app, Android emulator
  and private broker. Windows created the room, Android joined, and Windows
  explicitly transferred ownership. Home and resume preserved Android's
  role. In the first attempt, Android killed the app process during task
  removal before the in-process departure request reached the broker.
- Android now schedules a short, non-persisted job using transient extras
  when a finishing activity has an active room session. The authenticated
  broker request completes membership cleanup and elects the earliest
  remaining eligible participant without waiting for network recovery.
  Unexpected disconnects still use the existing 30-second recovery grace.
- The same Windows-to-Android sequence passed with the updated emulator
  build. Windows received the admin notice 2,518 ms after the Recents swipe
  started and the roster contained only Windows. Evidence:
  `test-artifacts/pre-release/latest-apk/android-intentional-handover.json`.
- Backend tests cover request-before-socket-close and the reverse ordering,
  forged capabilities, stale session requests, duplicate delivery, revoked
  resume and code reuse. All 34 backend tests, Clippy, formatting, TypeScript,
  and 255 frontend tests passed. One optional media fixture was skipped.
- The Windows development executable rebuilt with the updated embedded
  broker. The production-broker ARM64 debug APK built and its signature, ABI and
  job service declaration were verified. SHA-256
  `7223df1cef2aafa23e184d4c1a984dbfd55dfd773e645617b60afad51d4ab1cc`.
  The emulator was returned to its previous public-broker APK after the
  private-broker test.
- The user approved deployment. Commit `49c9d30` is live on Render. Synthetic
  public HTTPS/WSS checks passed for immediate handover with the socket open
  and after socket loss, reconnect ownership, stale and forged requests, and
  code reuse. The intentional request to admin confirmation took 219 ms and
  231 ms in those two software checks. Public signaling and fallback smoke
  checks passed. `TEST` and `TEST1` were available after the rollout.
  Evidence: `test-artifacts/pre-release/latest-apk/public-intentional-handover.json`
  and `test-artifacts/pre-release/latest-apk/public-intentional-handover-smoke.json`.
  The public physical phone check remains pending.

### Android admin handover on Back and Recents (2026-11-08)

- Against the public broker, the installed Android emulator created a
  disposable room and two WebSocket guests joined in sequence. Back opened
  the successor chooser. Swiping the task from Recents while the chooser was
  open disconnected the Android admin. The broker promoted the first guest
  approximately 30 seconds after the disconnect policy arrived. The promoted
  guest then disabled the other guest's Talk permission successfully.
- The room code was reusable after the guests disconnected. The measured
  recreation time was about 10 seconds including retries and connection
  setup. Report: `test-artifacts/pre-release/latest-apk/android-room-exit-handover-emulator.json`.
- The client now explains automatic handover while the admin is away and
  tells the promoted participant when they have admin access. The room-store
  regression covers both notices, dismissal across policy updates, and
  admin command authorization after promotion.
- TypeScript, the production frontend build and 255 frontend tests passed,
  with one optional fixture skipped. The Windows development executable
  rebuilt after preserving the previous binary. The updated ARM64 debug APK
  built and its signature was verified. SHA-256
  `44a447825f3bfc41834027071ff5a7a4a23c5761caac5d64d03bc2402ff693c9`.
- `TEST` and `TEST1` both returned occupied on the public broker in two
  checks. The broker exposes no delete-by-code operation. Those sessions were
  left untouched. Physical phone handover remains for the user's next check.

### Android room cleanup on close (2026-11-08)

- The user reported a room created on the phone still occupied after closing
  SyncVoice. On Android 12 and later, Back from the root activity can
  background it, leaving the page and its socket alive.
- Android Back now closes an open panel or Chat first, cancels a pending
  connection, or uses the existing Leave flow for an active room. Admin
  handover uses the existing chooser. An activity destroyed outside a
  configuration change disposes of its WebView and transport.
- Installed emulator verification used an owned room on the public broker.
  Home and launcher resume retained the room. Back closed Chat without
  leaving. The same code became reusable after Back and after a Recents
  swipe. The recreate checks took about 12 seconds and 7 seconds including
  retries and connection setup. Android event logs confirmed task removal.
  Report: `test-artifacts/pre-release/latest-apk/android-room-exit-emulator.json`.
- TypeScript, production build and 254 frontend tests passed, with one
  optional fixture test skipped. The x86_64 emulator and signed native ARM64
  packages built. ARM64 SHA-256
  `467bc87fad74495cf21678ad01d8ab602933c8fdc13072d53502e045dab75f49`.
  The user will install the ARM64 build and verify their phone. The broker
  still releases the code once it observes the final disconnect.

### Compact empty-room bar (2026-11-08)

- Before media selection, the bottom bar shows only the room code and copy
  action, mic-only Talk, Chat, Participants and Leave. The video picker remains
  above it. Selecting media brings back the full playback controls.
- TypeScript and 254 frontend tests passed, with one optional fixture test
  skipped. The rebuilt Windows app passed at its default size and in a 320 px
  viewport preview. A native file selection restored the full controls.
- Initial Android emulator review confirmed five controls in one 56 px row
  with 48 px touch targets. The screenshot showed the gesture indicator
  overlapping the lower edge. The empty Android bar now reserves at least
  24 px below its controls. The final emulator APK installed and the bounded
  confirmation passed. The screenshot shows clear separation from the
  gesture indicator. Chat, Participants and Leave passed on both platforms.
  Evidence is in `test-artifacts/pre-release/latest-apk/empty-dock-*.json`
  and the corresponding captures. The signed ARM64 build passed packaging
  and ABI checks. It is available at
  `test-artifacts/pre-release/latest-apk/SyncVoice-phone-arm64-native-debug.apk`
  (SHA-256 `dd7fdee38d9e597f81c974199f9639ac1254f0b378fe790f05e480b95de2b9d5`).
  It has not been installed or checked on a physical phone.

### ROTATE-001 — Android follows device orientation (2026-11-08, verified)

- Report: the Rotate button changes axes, but physical landscape turns and
  upside-down/opposite-landscape flips do not follow normal Android behavior.
- Cause: the old command requested fixed PORTRAIT/LANDSCAPE and never released
  the orientation lock. The default did not explicitly allow reverse portrait.
- Fix: use Android's `fullUser` default to follow all four poses when system
  Auto-rotate is enabled, respecting system lock. The existing Rotate button
  requests SENSOR_PORTRAIT/SENSOR_LANDSCAPE; a foreground-only native
  OrientationEventListener releases that temporary axis override on a stable
  physical quarter-turn. Android handles display rotation; no frame-rotation
  or replacement media-player implementation was introduced.
- Evidence: Android Medium Phone virtual-accelerometer checks passed all four
  poses, manual portrait/landscape overrides, resumed fullUser after movement,
  and system portrait lock. The same WebView session survived all changes.
  Emulator settings/sensor values were restored. Artifact and report:
  `test-artifacts/pre-release/latest-apk/sensor-rotation.json` and captures.
  The first harness stopped on a selector-quoting error after passing the four
  welcome poses; correcting only that harness allowed the remaining checks.
- Both x86_64 UI and ARM64 native builds passed. Debug signatures/ABIs remain
  separate. Native APK SHA-256:
  `f66a9bda797ec941ac97fea2322b29d8cf5ce71361e32f0042796a9e7426e0ea`.
  The physical phone's Auto-rotate was already enabled and was not changed.
- The ARM64 APK was installed and its hash matched. The user confirmed
  all four physical poses and automatic following after using Rotate.
  Device captures showed the paused native frame fitted in all four poses.
  Evidence is in `sensor-native.json` and `sensor-native-rotation-*.png`.
- Follow-up: the user asked to remove Rotate and restore Fullscreen in the
  bottom bar. The manual command and its sensor override have been removed.
  Both Android builds passed. The rebuilt Medium Phone APK verified
  Fullscreen hides and restores the status bar. The same room survived all
  four sensor poses in fullscreen and respected the system rotation lock.
  Evidence is in `fullscreen-auto-rotate.json`.
- The signed ARM64 build was installed with matching SHA-256
  `db8d406625491c7a78ccc4011565218c15944fb70546b782ec1320a895db07f2`.
  On the physical phone, the Fullscreen button hid and restored both Android
  system bars while the loaded native frame remained visible and fitted.
  The first harness incorrectly treated the persistent cutout inset as a
  visible status bar. The final check read Android's bar visibility directly.
  Evidence is in `fullscreen-native.json` and the entered/exited captures.
  USB screen-awake was restored. TypeScript, production build, 25 focused
  frontend tests, Rust formatting, Windows native tests (12 passed, one
  ignored), and Windows and Android Clippy passed.

### WELCOME-002 — native transparency leaks into welcome (2026-11-07–08, verified)

- Report: physical-phone welcome unexpectedly has a white background.
- Cause: the native overlay revision made body and app-shell transparent for
  every Android native session. The shell also contains welcome/entry, so the
  white WebView backing became visible. This was an introduced regression;
  earlier playback-only validation did not catch the returned welcome screen.
- Fix: scope all native body/shell/viewport transparency to a viewport with
  `data-media-loaded`. Welcome, entry and empty rooms keep the existing opaque
  ink background. No palette, artwork, fonts, media engine or native geometry
  change. No new suppression.
- Initial physical review: captured the white background with computed body
  and shell rgba(0,0,0,0). Previewing the exact selector correction restored
  RGB(8,8,10) for both; screenshot inspected. Evidence:
  `test-artifacts/pre-release/latest-apk/welcome-background-{before,preview-fixed}.png`
  and `welcome-background-preview.json`.
- Corrected ARM64 native APK built and installed. Installed SHA-256 matches
  `5a55337bc642ea15af6f640f6458f059d789e3078a1ae755d96701fe4c41aeb6`;
  debug v2 signature verified. Named artifact remains
  `test-artifacts/pre-release/latest-apk/SyncVoice-phone-arm64-native-debug.apk`.
- Automated checks: 254 frontend tests passed with one optional real-media
  skip; TypeScript and production build passed. Windows native app rebuilt;
  isolated actual-app welcome and entry both measured RGB(8,8,10), with captures
  retained in `welcome-background-windows*.{json,png}`. The change is CSS-only;
  native code, media libraries and protocol are unchanged.
- Installation recovery (2026-11-08): adb disconnected/reconnected while the
  package-manager session remained committed at 90%, with the old installed
  hash still present after over 20 minutes. The user explicitly approved a
  phone restart. No security verification setting was disabled or changed.
  After the approved restart and user unlock, the corrected package was
  present; no duplicate install or security bypass was needed.
- Final physical confirmation: fresh-launch welcome, entry, empty room and
  welcome after native media measured opaque body/shell RGB(8,8,10). With the
  episode loaded, body/shell were transparent and the actual native frame was
  visible. Five captures were inspected together. Evidence:
  `test-artifacts/pre-release/latest-apk/welcome-native-boundary.json` and
  `welcome-native-{welcome,entry,empty-room,loaded,returned-welcome}.png`.
  This is background-boundary acceptance; the seek capture includes an active
  peer ACK overlay and does not add synchronization/latency acceptance.
- The background review does not accept all mobile layout: welcome captures
  retain the separate logo/status-bar overlap. No safe-area layout change was
  included in this CSS-only correction; keep it for the user's next UI item.
- Cleanup: test room/app/forward closed; phone returned to welcome; original
  screen-awake setting 0 restored. No new physical listening check was needed
  for the CSS-only change. No finding was suppressed.
- Status: complete at the reported background scope. Exact next action:
  continue one-item-at-a-time manual testing on the updated installed native APK.

### Physical-phone native media correction (2026-11-07, verified)

The earlier ARM64 WebView handoff below is superseded for physical-phone
media testing. Matching the emulator's playback engine was a mistake for the
real MKV compatibility check: the WebView build did not provide this phone's
native audio/subtitle path. Use the named ARM64 **native** APK and the existing
opt-in libmpv build command:

```powershell
rtk proxy powershell -NoProfile -File scripts/android.ps1 build -Target aarch64 -MpvProbe
```

Implemented explicit Android Rotate screen in the transport/menu, native
Fit/Fill/Stretch and stable translucent native controls, preserving the Windows
reserved strip. The native buffer geometry is synchronized before notifying
mpv of a size change; the initial device check found a cropped paused frame
after rotation, so orientation and software positions alone are not accepted
as visual evidence. The final correction passed the physical-device check:
landscape and restored portrait captures show the whole centered paused frame
at its proper aspect ratio, with position preserved in the same media session.
The bridge matches Android buffer geometry before the mpv size property,
following the [upstream resize correction](https://github.com/mpv-player/mpv/blob/master/video/out/opengl/context_android.c).

RTT and drift now display fresh measurements rather than initial zero values.
The reference peer is labelled Clock host. A dash means unavailable/stale;
drift also requires matching ready media. Compact Android chrome retains these
values. Correlated clock replies, media matching, expiry and disconnect have
regression coverage. These metrics do not measure voice or physical latency.

Physical SCV41 evidence before the buffer-resize-only correction:

- Both phone and isolated Windows app used native libmpv over the configured
  public broker. The approved FMAB episode exposed three audio tracks and five
  ASS subtitle tracks. English AC3 audio and English ASS track 3 were selected.
- The user confirmed clear dialogue. The captured frame displays the English
  subtitle. Native state reports HEVC with MediaCodec-copy and selected AC3.
- Shared play/pause/seek and changing follower RTT/drift samples were observed;
  before media selection drift displayed a dash. This was not a controlled
  different-network or physical-latency benchmark.
- Frontend: 254 passed, one optional real-media skip; TypeScript and production
  build passed. Native: 12 passed, one ignored; Windows/Android Clippy and Rust
  formatting passed. Windows and ARM64 Android builds passed.

Artifacts: `test-artifacts/pre-release/latest-apk/phone-media*.{json,png}` and
`verify-phone-media.mjs`. The retained `before-rotation-fix` captures document
the failed visual state. Listening confirmation belongs to native APK SHA-256
`e34528600a66cb4bdb64faf4db4772203e0242e4e960090e94f2378129639e9b`;
the final buffer correction keeps the same audio libraries and selection path.
Final native APK: `test-artifacts/pre-release/latest-apk/SyncVoice-phone-arm64-native-debug.apk`.
SHA-256 `f84cfd22db8aa4201597b6d08f9328aaa1916548906893e5e65d93811b33d787`
matches the package installed on SCV41. Debug v2 signature verified. Android's
in-place update took about 16 minutes; it completed successfully without
uninstalling, clearing app data or changing verification/security settings.

Final bounded confirmation also passed actual single-tap hide/show, automatic
idle hide during native playback, and native Fill/Stretch/Fit selection. Fit
restored the original frame proportions; Fill crops and Stretch distorts by
definition. The final report separates software assertions and inspected
screenshots, and retains the failed pre-correction captures. The phone's
original screen-awake setting (0) was restored, test forwards and the isolated
Windows session were closed, and the phone returned to the welcome screen.
No additional listening confirmation was requested after the buffer-only
correction. Final audio/subtitle metadata and playback were checked; the user's
audible confirmation remains tied to the earlier native hash above.

Exact next action: continue one-item-at-a-time manual testing on the installed
native phone build. Long-session, physical-latency and release gates remain
separate; this round does not claim a new controlled different-network test.

### Physical-phone WebView handoff (2026-11-07)

Built `test-artifacts/pre-release/latest-apk/SyncVoice-phone-arm64-webview-debug.apk`
for the same mobile UI and playback path exercised on the emulator. The
debug signature and ARM64 ABI verified. The in-place USB install succeeded,
the installed APK matched SHA-256
`fe6e62cf36cd51b2d16c2c6794e6ba1509a11c0f4d6f8be53a4f60d52ca2b1e4`,
and the activity launched. Manual playback and interaction checks on the
phone are the next step. The separate native APK remains available at its
standard output path.

### Latest emulator handoff (2026-11-07)

Start **Medium_Phone_API_37.0** in Android Studio Device Manager. Run the
following from the SyncVoice project folder and use the emulator serial shown
by the first command if it differs from `emulator-5554`.

```powershell
rtk proxy .tools/android-sdk/platform-tools/adb.exe devices -l
rtk proxy .tools/android-sdk/platform-tools/adb.exe -s emulator-5554 install -r test-artifacts/pre-release/latest-apk/SyncVoice-emulator-x86_64-debug.apk
rtk proxy .tools/android-sdk/platform-tools/adb.exe -s emulator-5554 push test-artifacts/phase2/fixtures/h264-aac.mp4 /sdcard/Download/
```

1. Open SyncVoice and create a room. Join the same code in the Windows app
   with a different nickname. Select the same H.264/AAC fixture on both.
2. Play, pause and seek from each app. Confirm the other app follows.
   On Medium Phone, open Downloads → SyncVoice-Controls-Test.mp4 for a
   longer control check. Play and wait for the dock to hide. Tap the viewing
   area and confirm that playback continues and the dock returns. Tap the
   video area again to hide it manually. The frame should stay fixed.
   Double-tap the side to seek or the center to play or pause. The bar
   should keep its visibility. Check portrait and landscape.
3. Open chat in portrait and landscape. The full video should fit above or
   beside the pane. Chat should stop above the control bar, the composer
   should stay reachable when the keyboard opens, and closing chat should
   restore the video size. Send a message and check replies and reactions.
4. Open subtitles, audio, participants and settings during playback. Each
   dialog should center and leave the surrounding video visible and undimmed.
   The player menu should open above the dock and scroll when space is tight.

The emulator uses Android WebView playback. Use the separate ARM64 native APK
and a physical device for libmpv, native track compatibility and Bluetooth
acceptance. Manual testing of this exact emulator APK remains open.

The current source built successfully as debug package
`app.syncvoice.player.debug` with only the x86_64 ABI. The APK signature
verified and its SHA-256 is
`05469ef379caf5d6e1362c9c9946200a4f93a24d8c56ae737a9f440cdf328460`.
The rebuilt ARM64 native debug APK at the standard output path has a verified
signature and SHA-256
`ed916f9ab88a5b0699f110911f380542659701befe0313eb8ae96d90d21b7cd9`.
Physical-phone runtime verification remains open.
The user-requested update installed successfully on the running
`Medium_Phone_API_37.0` emulator (`emulator-5554`) using `adb install -r`.
The SyncVoice activity launched and was confirmed in the foreground.

Windows stage focus now returns playback shortcuts after a click in the video
area. Native Windows runtime and the CHROME-001 regression cases pass. See the
stage-focus finding below for the build and device scope.

CHROME-001 implementation and runtime checks pass: outside chat clicks dismiss
without activating the player and preserve the draft; dock context menus are
suppressed; measured menus clamp within the viewport and scroll internally when
short.250 full frontend tests/1 optional skip,27 affected tests, TypeScript and
Windows/Android x86_64 builds pass. Windows at1280x800 and734x477 plus emulator
input/menu geometry checks pass. Scoped review disposition ship for Windows,
with no material fixes (docs/CHROME_001_REVIEW.md); durable docs aligned. Updated Windows
app reopened; owned emulator stopped after settings restoration. No phone install.

CHAT-004 complete at scoped Windows/emulator reaction UI: summaries are bounded to the first emoji/count
and +N for other reactions; +N opens a bounded scrollable reactor list. Hover
titles identify people, including saved names after departure. Single-badge
quick add/remove remains, and only the current user's list entry offers Remove.
247 full frontend tests pass/1 optional skip; final42 affected tests, TypeScript
and final Windows/Android x86_64 builds pass. Final Windows20-reaction runtime
and emulator portrait/landscape cases pass; a focused fontscale1.3 run also
passes with20 reactions. Earlier multi-scope run remains incomplete as recorded
below; its later fixture timeout is not relabeled a pass. Fresh keyboard-visible
acceptance remains open. Windows reopened; owned emulator stopped. Fresh scoped
review disposition ship/no material fixes (docs/CHAT_004_REVIEW.md); durable docs
are aligned. Exact next action: user retries compact reactions/full list.

CHAT-003 Windows and emulator checks pass: chat suppresses player/edit context menus, closed
Chat shows a red unread dot, and open history shows a down-arrow/latest action
with new-message count while preserving the reading position.245 frontend tests
pass/1 optional skip, including40 affected tests; TypeScript and both builds pass.
Actual paired Windows and emulator portrait/landscape/fontscale1.3/portrait
keyboard checks pass. Scoped review disposition ship with no material fixes
(docs/CHAT_003_REVIEW.md). Windows reopened and owned hidden emulator stopped
after restoring settings. Durable documentation is aligned. Exact next
action: user retries the requested chat behavior and reports the next issue.

CHAT-002 in verification: reaction picker opens only from the smile action,
one at a time, with a horizontally scrollable24emoji rail and fixed Reply.
Hover/focus exposes only the icon. Outside pointer/focus, conversation scroll,
focus loss, reply and room/panel teardown dismiss the picker. Keyboard/window
resize reanchors the picker within the pane rather than closing it. Quoted
navigation smoothly centers and highlights the original for1.6seconds, respecting
reduced motion. Reaction visuals are24px high, half-overlapping the bubble edge,
while the underlying48px targets remain.240fullfrontend tests/1optional skip,
final18affected UI tests, TypeScript and both builds pass. Final paired Windows
and actual Android emulator portrait/landscape/fontscale1.3/keyboard checks pass.
Bounded review disposition ship (docs/CHAT_002_REVIEW.md), with no material fixes.
Updated Windows app reopened; PRODUCT/DESIGN/sidecar/surface and runtime records
are aligned. Exact next action: user retries chat and reports the next finding.

CHAT-001 implementation and paired Windows checks pass: content-width aligned
bubbles, emoji composer, shared replies/reactions, explicit touch/keyboard actions
and discoverable open/close shortcuts. Real runtime checking found and corrected
the older chat-dialog command gate blocking Enter send. Existing chat permission
enforcement covers reaction actions through the unchanged CHAT_MSG relay.
Windows real DataChannel and targeted WebSocket fallback checks pass.238full
frontend tests/1optional skip, TypeScript and both native builds pass. Android
emulator actions, portrait/landscape/fontscale1.3 and keyboard bounds pass after
fixing platform keyboard pan. Final16affected UI tests pass. Review's48px touch
height/8px spacing and synthetic-data metadata fixes are resolved; scored ship.
Updated Windows app reopened and durable docs aligned. Exact next action: user
checks chat and reports the next finding. No physical phone install.

MIC-001 Windows runtime checks pass: remote avatars show the existing gray
MicOff badge for reported muted state and retain their current appearance while
the microphone is open. Two isolated native Windows instances verified both
directions, real local DataChannel delivery and targeted WebSocket fallback after
closing DataChannels, without loading video. Capture is synthetic; no audible
or physical-device claim.34affected and231fullfrontend tests pass/1optional skip,
TypeScript and Windows build pass. Scoped review disposition ship; updated
Windows app reopened. Exact next action: user retries remote microphone badges.

RANGE-001 Windows functional checks pass: amber filled seek/volume rails with
contrasting remainders, and gray noninteractive seeking until valid media is
selected. Empty-player clicks send no playback packets and show no sync popup;
loaded native fixture seeking and mute/unmute fill work. Full frontend228passed,
1optional skip;12affected tests, TypeScript and Windows build pass. Actual
Windows captures inspected at wide and narrow widths; the narrow capture is a
Windows preview, not Android or coarse-pointer acceptance. Scoped review
disposition ship; PRODUCT/DESIGN/sidecar/surface checked and updated Windows app
reopened. Exact next action: user retries progress/volume and reports the next
finding. No backend, phone install or Phase7.

DOCK-001 implementation and Windows functional checks complete: one full-width
bottom dock replaces separate header, floating avatar panel and duplicate Chat.
Windows native reservation112logical pixels, mid160, narrow208 with display scale;
Android136/184/232 fits a48px seek hit area with density/safe-bottom and half-window
bounds. Overlay/idle does not alter video geometry.
225frontend tests/1optional skip,28affected tests, TypeScript, native11pass/1ignored,
Clippy/fmt and Windows/Android builds pass. Windows real-MKV playback/menu geometry
and initial Android emulator functional checks pass. Settled recaptures resolved
the evidence gate. Review then requested a48px coarse seek target; corrected
touch CSS and Android reservation rebuilt, Windows reconfirmed and reopened.
Final emulator seek targets measure48px across portrait/landscape/large-text,
without overflow; scored verdict ship. Landscape evidence uses actual Android
WebView compositor pixels, excluding stale whole-display frame/system bars.
Exact next action: user retries compact dock and continues one-by-one testing.
No backend/public-server/Phase7 or physical phone change.

HANDOVER-001 local Windows verification complete: confirmed transfer before
admin Leave/normal close, Cancel, 30-second unexpected-loss recovery and
deterministic connected-member succession. Backend 33 tests, frontend 225 full
passed/1 optional skip before final notice correction and 35 affected final
tests, TypeScript, native 10 passed/1 ignored, final Windows build and actual
three-client Windows runtime checks pass. The user authorized publication;
commit a311604 is deployed Live on the existing Free Render service. Public WSS
recovery, permissions/pending requests, late return, explicit transfer, cleanup
and signaling/fallback smoke checks pass. Fresh scoped review disposition ship;
durable docs aligned and Windows app reopened. Exact next action: user retries
admin departure and continues one-by-one testing. No Android device acceptance
is inferred.

JOIN-001 Windows checks complete: conflicting typed code/invitation is rejected
locally without any join WebSocket/admin request. Matching and invitation-only
entries work.34affected tests,219fullfrontend tests/1optional skip, TypeScript,
Windows build/runtime and scoped review pass. PRODUCT/DESIGN/sidecar/surface
alignment verified; updated app reopened. Exact next action: user retries entry.
No Android acceptance is inferred.

NOTIFY-001 Windows checks complete: admin-only pending-approval dot and current
enable/disable notices near the upper-right participant action.32affected tests,
216fullfrontend tests/1optional skip, TypeScript, final Windows build/runtime and
scoped review pass. DESIGN/sidecar/surface alignment verified and updated app
reopened. Exact next action: user retries these notifications. No physical
timing, audio, public cross-network or Android claim.

AUTOFILL-001 Windows checks complete: autofill state keeps the welcome nickname
dark with ivory text and amber caret/focus.16affected tests, TypeScript, Windows
build, controlled Chromium state checks and scoped review pass. Updated Windows
app reopened; DESIGN/sidecar/surface alignment verified. No saved personal
profile or Android acceptance is inferred. No protocol/media/Phase7 work.

ADMIN-001 Windows checks complete: larger native permission checks with explicit
Allowed/Blocked state, bordered moderation buttons and distinct inline named
transfer confirmation with Confirm/Cancel.14affected and211fullfrontend tests
pass (1optional skip), TypeScript/final build/two-client native runtime and fresh
scoped review pass. DESIGN/sidecar/surface alignment verified; updated app
reopened. Exact next action: user retries controls and reports the next finding.
No media/protocol/Phase7 change or Android acceptance is inferred.

INVITE-001 Windows checks complete: invitation copy confirms on its button for
two seconds; participant popup is centered with a lighter blurred backdrop,
sticky close button and retained outside-click/Escape dismissal. Final20affected
tests,209fullfrontend tests/1optional skip, TypeScript, Windows build/runtime and
fresh scoped review pass. DESIGN/sidecar/surface records aligned and verified;
updated app reopened. Exact next action: user retries this popup and reports the
next finding. No Android/native-movie-pixel blur acceptance is inferred.

COPY-001 Windows verification complete: truthful header-local confirmation now
expires after two seconds, clears on room/session change and ignores stale copy
results.13focused tests, fullfrontend204passed/1optional skip, TypeScript,
Windows build and actual clipboard write/reset/keyboard/repeat/new-room checks
pass. Injected failure never shows success. Fresh review disposition ship;
DESIGN/sidecar/surface alignment verified and updated Windows app reopened.
No clipboard read, Android or media acceptance is inferred.

WELCOME-002 complete at verified Windows scope: clear stale admission/validation errors when changing
Create/Join or returning to entry choices. User now requests uninterrupted photo
rotation throughout interactions/server wait, stopped only by Pause while the
welcome is mounted. This supersedes ART-001/ROT-001 automatic pause rules.
Timer moved into one owned welcome-only Web Worker; main-thread DOM still
renders images, reduced motion uses near-instant transitions, and worker stops
when entering a room/unmounting.199frontend tests/1optional skip, TypeScript,
Windows build and actual private-broker Windows worker/error/interaction/wait/
Pause/Resume/teardown checks pass. Fresh scoped review disposition ship and
design-record persistence verified. Exact next action: user retries the updated
Windows app. No Android or hard real-time background cadence claim.

LAYOUT-001 Windows checks pass: expanding invitation/microphone disclosures increased
the centered shared grid row and moves the image; outer page scrolling moves
it further. Current Windows baseline reproduced imageY112.7→250.4px at1280x800
and179.7→327.0px at1024x600 before scrolling. Entry-only desktop CSS now anchors
the image/brand and gives the task column bounded scrolling with a stable gutter.
Landing composition and mobile single-column/hide-art behavior are preserved;
short windows reduce the image to fit available height.12focused tests,
TypeScript, final Windows build and actual geometry checks pass. Fresh reviewer
disposition ship; design records are aligned and verified. Exact next action:
user retries disclosure expansion and scrolling in the updated Windows app.

CONNECT-002 complete at controlled Windows scope: distinguish a device-offline hint from server startup
without declaring every request failure an internet outage. An offline hint is
shown only after an unsuccessful request plus navigator.onLine=false; HTTP
startup responses and successful identity probes take precedence. Offline
events abort a hanging readiness request so the next retry can show its cause;
the listener is removed on completion.46affected tests and TypeScript pass.
The user closed the locked window; final Windows rebuild and both simulated
offline/server runtime checks now pass. Cancel aborts, local fields survive and
recovery joins the owned private broker. No Wi-Fi adapters were disabled.
Scoped review and design documentation pass. Updated Windows app reopened;
exact next action: user continues testing and reports the next finding.

CONNECT-001 implemented and Windows-verified: screenshot showed a retryable server-wake delay styled
as a red internet error while still Connecting. Added neutral waiting text,
cancelable120second initial connection budget and retryable HTML loading-page
handling only for the configured public host. Terminal admission/identity errors
remain actionable. TypeScript, Windows build and193frontend tests pass (1optional
skipped). Actual Windows controlled-delay recovery/Cancel/terminal-error check
and scoped review pass. Documentation is aligned and verified. Exact next
action: user retries the updated app; no live Render cold-start acceptance is
inferred from the simulated host-delay check.

ROT-001 fixed and Windows-verified: explicit Resume now clears the existing
hover/focus blockers. Nine focused tests, TypeScript, Windows build and actual
mouse/Space checks pass with focus/hover retained; fresh independent review
disposition is ship for this scope. Corrected Windows app opened for the user.
Design records are aligned and verified. Room video playback was unchanged.

ART-001 is complete: user kept the layout; three relevant original movie/anime
scenes replace the old image, with interval rotation and pause/manual/reduced-
motion behavior. Eight focused tests, TypeScript, final Windows/x86 UI builds
and actual Windows/emulator checks pass. Reviewer's48px target correction is
resolved; DESIGN and sidecar verified. Await the user's visual feedback and
next desktop test finding. Desktop setup
TEST-001 remains available; room/playback/voice or different-network manual
acceptance is not inferred from startup.
Phase6's previous evidence remains in PHASE_6_VALIDATION.md and PHASE_6_REVIEW.md.

## Findings and changes

### Add video sizing options to Android WebView (2026-11-07)

Commands and settings → Video size offers Fit, Fill and Stretch. Fit keeps
the whole frame at its original proportions. Fill keeps the proportions
while cropping the edges. Stretch fills the viewport by changing the
proportions. The choice is stored as a device preference and does not
participate in room synchronization.

Medium Phone real-touch checks verified all three modes in portrait and
landscape with a 1280 × 720 H.264 source. Fit produced a 411 × 231.19 CSS-pixel
picture in portrait and 730.67 × 411 in landscape. Fill preserved the ratio,
and Stretch matched the viewing rectangle. Changing modes while paused
preserved the playback position. TypeScript, the production build and
253 frontend tests passed, with one optional media test skipped.
Evidence: `test-artifacts/pre-release/latest-apk/video-size-portrait.json`
and `test-artifacts/pre-release/latest-apk/video-size-landscape.json`.

### Overlay Android WebView controls without moving the video (2026-11-07)

Playback state changes refresh the idle timer without revealing the bar.
Single taps still toggle visibility. The loaded video occupies the same safe
viewing rectangle with the translucent bar visible or hidden. The bar uses
a dark tint with the existing high-contrast controls and no backdrop blur.

Medium Phone portrait and landscape checks verified identical video bounds,
single-tap toggling while paused and playing, and idle hide. With the bar
hidden, double-tap seek, play, and pause produced no visibility changes.
The signed x86_64 APK is installed. Evidence is in
`test-artifacts/pre-release/latest-apk/overlay-portrait.json` and
`test-artifacts/pre-release/latest-apk/overlay-landscape.json`.

### Toggle the Android WebView control bar with one tap (2026-11-07)

For loaded video, a stage tap hides a visible bar or reveals a hidden one.
A short gesture window preserves the existing double-tap actions without
first toggling the bar. The automatic idle timer still applies during
playback. The separate native libmpv strip retains its persistent layout.

Medium Phone portrait checks with real Android taps passed while playing
and paused. The forward double tap sought 10 seconds, and idle hide and
video centering passed. The updated signed x86_64 APK is installed.
TypeScript and the production frontend build passed. Vitest passed 252
tests with one optional real-media test skipped. Evidence is in
`test-artifacts/pre-release/latest-apk/tap-toggle.json`.

### Center Android WebView playback and reveal controls on touch (2026-11-07)

Loaded video fits and centers between the safe top and the visible transport
bar. When idle playback hides the bar, video centers in the full safe
viewing area. Touch focus on a toolbar button or seek slider no longer
holds the bar open by itself. Visible keyboard focus, a held pointer, chat,
and panels continue to protect the controls. Pausing shows the bar.
The native libmpv strip stays persistent.

The updated APK installed on Medium Phone. Portrait runtime checks with
local H.264 playback confirmed centering with the bar visible and hidden,
idle hide, tap to reveal while video continued advancing, and a second
idle hide. The production frontend build and TypeScript passed. Vitest
passed 251 tests with one optional real-media test skipped. Geometry and
touch evidence are in `test-artifacts/pre-release/latest-apk/mobile-video.json`
and the matching `mobile-video-review.png`.

### Show room-code copy confirmation immediately (2026-11-07)

The room-code control owns the confirmation and checkmark. Both appear after
a successful clipboard write and clear together after two seconds. The
confirmation does not take focus or intercept input. Windows and Medium
Phone verified real clipboard writes, immediate feedback, expiry, and no
delayed notice when opening Participants. Windows also verified the notice
inside the restricted native playback dock with a local H.264 fixture loaded.
TypeScript and the production frontend build passed. Vitest passed 251 tests
with one optional real-media test skipped. Evidence is in
`test-artifacts/pre-release/copy-001/report.json` and
`test-artifacts/pre-release/latest-apk/copy-notice-android.json`.

### Close Android toolbar panels on the second tap (2026-11-07)

The clear dismissal layer consumes the completed tap before closing the
panel. On touch layouts, tall dialogs scroll above the measured toolbar
so their content cannot cover the original control. The rebuilt x86_64
APK was installed on Medium Phone. Real Android taps opened, closed,
and reopened subtitles, audio, local media, participants, and the commands
menu. The panel close buttons worked. A second tap also closed chat after
the Android keyboard was dismissed. This was a portrait emulator check.
Evidence: `test-artifacts/pre-release/latest-apk/panel-toggle.json`.

### Stop Android scroll stretching (2026-11-07)

The WebView and the app's scroll areas suppress elastic movement at the
top and bottom. The x86_64 APK built and installed on Medium Phone. Real
swipes scrolled the expanded Join form normally. Outward drags at both
limits held the scroll positions and matched sampled compositor pixels.
Evidence: `test-artifacts/pre-release/latest-apk/scroll-edges.json`.

### Center room dialogs without a backdrop (2026-11-07)

Subtitle tracks, audio tracks, participants, settings, command search, media
source, shortcuts and the admin handover dialog use a clear dismissal layer
and center within the safe viewport. The player and text menus use the same
clear layer and retain their existing anchors. The loading indicator remains
visible in the center without tinting the whole player.

Windows uses the measured panel footprint to expose the WebView dialog
through the native stage while leaving the rest of the frame at its existing
size. Android keeps the video surface behind a transparent WebView when the
dialog opens. A click outside still uses the dialog's dismissal rules.

- Windows client-area captures from the rebuilt app at 1280 × 800 matched
  the sampled uncovered native fixture pixels exactly across subtitles,
  audio, participants, settings, command search and the dock menu. The
  dialogs centered, the dock menu stayed anchored, native-stage dismissal
  worked, and playback advanced in the same session with subtitles open.
  The room used a local private broker. Evidence:
  `test-artifacts/pre-release/clear-dialogs/windows.json`.
- TypeScript, 251 frontend tests with one optional skip, 12 Windows native
  tests with one ignored, Clippy, formatting, and Windows and Android ARM64
  builds passed. Android device runtime remains unverified.

### Anchor Commands and settings above the control bar (2026-11-07)

The button opens the player menu 8 px above the dock, aligned to its right
edge. Short windows scroll the menu within the space above the dock. Stage
right-click and welcome text-edit menus retain their pointer positioning.

The rebuilt Windows app verified the 8 px gap at 1280 × 800, at 820 × 500
after resizing the open menu, and after opening it from the short native
control strip with a local libmpv fixture loaded. End reached the last
command and Escape restored focus to the button. Evidence:
`test-artifacts/pre-release/player-menu/windows.json`.
TypeScript, the Windows build, and 251 frontend tests passed. One optional
media test was skipped. Runtime verification was Windows-only.

### Keep playback controls visible under chat (2026-11-07)

Chat stops at the top of the actual control bar. Measuring the bar only while
chat is open keeps the pane aligned as controls wrap. Clicking outside still
dismisses chat and consumes the click. The Android keyboard can occupy the
bar's usual area while the chat composer stays in the visible viewport.

- Windows runtime passed with a local libmpv fixture at 1280 × 800 and
  820 × 650 and after resizing back while chat was open. The measured dock
  height changed from 100 px to about 147 px. The panel bottom matched the
  dock top at both widths. The fixture advanced in the same playback session
  through open and close. The foreground capture was unavailable, so the
  test used actual native window dimensions and WebView compositor captures.
  Evidence: `test-artifacts/pre-release/chat-dock/windows.json`.
- TypeScript, 250 frontend tests with one optional skip, and the final
  Windows and x86_64 Android emulator builds passed.
- The Android emulator WebView also passed in portrait and landscape. Chat
  ended at the dock top in both orientations and the composer fit inside
  chat. The keyboard did not open during the attempted input check, so
  keyboard-visible and native phone runtime behavior remain unverified.
  The prior native phone APK was restored after the emulator install.
  Evidence: `test-artifacts/pre-release/chat-dock/android.json`.

### Responsive video with room chat (2026-11-07)

Opening chat now leaves room for the whole video frame. At 600 logical pixels
and above the video sits beside chat. On narrower screens it sits above chat.
Closing chat restores the ordinary theater layout. The player keeps its
source, aspect ratio and playback session. The dismissal layer still consumes
outside clicks, and clicking the visible Windows native stage also closes chat.
Chat and player bounds account for the available viewport and safe areas.

- The final Windows app kept the fixture visible at 1280 → 860 → 1280 pixels
  of native video width. Actual client-area screenshots show the full frame
  beside the pane. The playback position advanced in the same session across
  open and close. The native stage outside click closed chat. Evidence:
  `test-artifacts/pre-release/chat-video/windows.json`.
- TypeScript, production frontend and Windows builds, 250 frontend tests
  with one optional skip, 12 native tests with one ignored, Clippy and
  formatting passed.
- Android x86_64 emulator WebView fallback showed the entire local fixture
  above chat in portrait and beside chat in landscape. The composer stayed
  within the visible viewport with the keyboard dismissed, and closing chat
  restored full width in both orientations. Evidence:
  `test-artifacts/pre-release/chat-video/android.json` and its two emulator
  screenshots. The ARM64 native APK built with the updated activity template
  and JNI bridge. Native Android composition, keyboard-visible runtime and
  physical-phone behavior remain unverified for this change.

### Windows stage focus (2026-11-07)

Clicking the main video area clears focus from any focused transport button or
slider. Space can then use the configured playback shortcut. A keyboard-focused
button still accepts Space while it retains focus. The WebView stage and the
Windows libmpv viewport use the same dock focus reset. Chat and command overlays
keep their existing focus handling.

- Windows verification used an isolated app and private broker, an H.264/AAC
  local fixture, and mouse and Space input injected through Windows. The empty
  WebView stage cleared Mute focus. The loaded native stage cleared focus from
  all 16 enabled dock controls. Space played and paused without changing mute
  after the stage click, and activated the still-focused volume button when no
  stage click intervened. Evidence:
  `test-artifacts/pre-release/stage-focus/report.json`.
- The Windows CHROME-001 rerun passed outside chat dismissal, draft retention,
  dock context suppression and menu bounds. Its report and captures at
  `test-artifacts/pre-release/chrome-001/windows/` now reflect the November 7
  build. The original November 2 build hash and results remain in that
  check's `verification.json`.
- Frontend 250 passed with one optional media skip. TypeScript, Vite production
  build, Windows native build, 11 native tests with one ignored, Clippy and
  formatting passed. Android x86_64 APK build passed after allowing the
  Gradle daemon's local connection. Android runtime, physical phone and audio
  were outside this Windows check.

### CHROME-001 — outside chat dismissal and bounded player menu (2026-11-02)

Request: clicking the main window should close chat; right-clicking the control
bar should not open the player menu; bottom-edge menus must remain inside the
window. The supplied Windows image is the primary reported case.

- Chat now has a transparent fixed dismissal layer behind its pane. The room
  shell stays inert while chat is open. Pointer-down prevents unwanted focus;
  the completed outside click is consumed and closes chat without activating
  the stage or controls beneath it. Clicks inside chat leave it open. Drafts,
  X/Escape, focus restoration and room keyboard behavior remain.
- The shared context opener rejects targets inside chat, its dismissal layer
  or the transport dock before opening either menu or changing capture. This
  covers mouse context requests, Context Menu key and Shift+F10. Normal stage
  context menus and welcome editable-field menus remain available.
- Context placement uses the actual menu and shade rectangles and computed
  shade padding. This replaces the guessed280px menu height (the actual wide
  player menu is632px). Existing bounded height/overflow provides internal
  scrolling in short windows. ResizeObserver watches menu/shade dimensions;
  window, visual-viewport and native-viewport changes refresh placement. All
  listeners/observers detach with the panel. No native media reservation changes.

Verification:250 full frontend tests pass with1 optional real-media skip;
27 affected tests and TypeScript pass. Windows and Android x86_64 builds pass.
Unit coverage includes outside dismissal/draft retention, dock mouse/keyboard
context suppression, measured height, viewport/content resizing and cleanup.

scripts/verify-window-chrome.mjs passed in the actual Windows Tauri app with an
owned private broker: no underlying stage click, inert clearing, draft retention,
dock background/range/button/Shift+F10 guards, and menus at top/bottom/right.
At1280x800 the632px menu spans y156–788; at734x477 it spans y12–465 and scrolls
internally. End reaches the final enabled action. An already-open menu reclamps
on resize. Short/narrow sizes are WebView viewport emulation, not native-window
resize. Evidence: test-artifacts/pre-release/chrome-001/windows/report.json and
chat-open.png, chat-dismissed.png, wide-bottom-menu.png, short-bottom-menu.png,
short-menu-end.png, resized-open-menu.png.

scripts/verify-window-chrome-android.mjs passed with one actual x86_64 emulator
app creating public-broker test rooms: portrait X close, landscape outside pointer
dismissal without stage activation, draft retention, visible-dock context guard,
and menus inside portrait/landscape bounds. An initial test clicked the hidden
responsive volume range (zero rectangle), hence the stage at0,0; the final test
uses a visible dock point and verifies elementFromPoint membership. Initial
attempts are retained as diagnostics, not passes. Settings restored and owned
emulator stopped. Pointer events are synthesized; no physical phone install,
keyboard-visible, media, audio or timing acceptance is inferred.

Android portrait-chat.png, portrait-menu.png and landscape-menu.png are usable
supplemental visual evidence. landscape-chat.png has distorted/overlapping
compositor regions and is excluded from visual acceptance despite its valid DOM
bounds and passing input checks. Do not infer landscape-open-chat visual
acceptance or repair unrelated renderer behavior from this request.
Scoped review disposition ship for the requested Windows scope, no material
fixes (docs/CHROME_001_REVIEW.md); the Android landscape-chat visual exclusion
remains. Documentation status and exact hashes belong to PROJECT_PLAN.md and
test-artifacts/pre-release/chrome-001/verification.json.

### CHAT-004 — compact reaction summaries (2026-11-02)

Request: reaction pills must not keep growing across a message in a crowded
room. Keep a quick reaction badge, add an overflow action and expose names.

WhatsApp's official reaction guidance confirms that opening reactions reveals
the full list: https://www.whatsapp.com/messaging. SyncVoice retains its own
existing single-badge quick-toggle interaction and double-click Reply shortcut.

- One first-emoji/count badge plus +N for the remaining active reactions bounds
  the summary to two controls regardless of distinct emoji count. Identical emoji
  remain grouped. Both controls have native hover titles with reactor names.
- +N opens a nonmodal section within chat above the composer, with a count,
  explicit X, and scrollable participant/emoji rows bounded to40% of the pane.
  Names wrap; only the current user's row has Remove. Chat denial blocks
  mutations while allowing inspection. Escape closes details before chat and
  restores the summary trigger. Empty/deleted messages, room/panel teardown and
  focus loss clear details. No new player context menu or microphone action.
- Names resolve against the matching peer/session; applying a reaction keeps a
  device-memory nickname snapshot for departed participants. Existing reaction
  packets, sender/session validation, ordering and32-entry bound are unchanged.
  No database, protocol or broker deployment change.

Verification:247 full frontend tests/1 optional skip, final42 affected tests and
TypeScript pass, including20 distinct
reactions, same-emoji grouping, saved names, unknown participant fallback,
permission denial, focus restoration and preserved quick toggle. The final42
checks include the post-inspection screen-reader emoji label and fallback focus
when the overflow trigger disappears. Final Windows and Android x86_64 builds
pass. Final Windows runtime confirms these corrections. A harness selector quoting error
was corrected; it was not an app failure. Build/emulator work was staggered to
avoid host memory pressure; emulator startup is not product runtime acceptance.
The first emulator run passed portrait crowded reactions but an inherited native
keyboard tap did not summon the IME. That run is not accepted as keyboard
evidence. The reaction-scope confirmation excludes this unrelated keyboard gate
and records it explicitly as unaccepted; prior CHAT-003 keyboard evidence remains
historical. No new keyboard-visible, physical-phone or audio claim is made.
One subsequent crowded fixture run reached19 of20 reactions before its timeout.
The fixture now replays the same ordered reaction sequences after admission/
policy settling; duplicate sequences must remain a single reaction per person.
This is controlled UI setup, not a packet-loss or room-capacity benchmark.
Retained diagnostic reports are android/keyboard-attempt.json and
android/crowd-attempt.json; neither is accepted as a completed run.

Final current-executable Windows runtime passed via
scripts/verify-chat-reactions.mjs:20 admitted synthetic participants, exactly two
summary controls, correct saved hover-title names, full scrollable list,
Escape/close, normal quick reaction add/remove, real DataChannel and targeted
WebSocket fallback, and393px narrow layout. Evidence:
test-artifacts/pre-release/chat-004/windows/report.json and crowded.png,
reaction-list.png, narrow-reaction-list.png.

Android evidence is split: android/report.json includes successful portrait AND
landscape20-reaction cases (new controls48x48, no overflow, full list scroll and
explicit close), then fails a strict later large-text fixture count wait. The
focused --large-text-only run in android-large-text/report.json passes with20
received reactions,48x48 targets and no overflow. Its preceding attempt observed
19, then20 arrived while its exact19-row wait was pending; the harness now accepts
growth during that wait and records the displayed count. The successful scoped
captures together cover portrait, landscape andfont1.3 on the same final APK.
Do not call the entire earlier multi-scope run passed. This is UI/fixture evidence,
not physical-phone, voice, media, timing, endurance or20-person transport-capacity
acceptance. The keyboard-visible gate remains unaccepted. Emulator settings
restored; owned emulator stopped. Windows reopened. Fresh review disposition
ship/no material fixes (docs/CHAT_004_REVIEW.md). Durable documentation and
exact hashes/scopes live in PROJECT_PLAN.md and
test-artifacts/pre-release/chat-004/verification.json.

### CHAT-003 — chat context boundary and unread navigation (2026-11-02)

Request: right-click must not show the player menu inside chat. Show a new-message
down action when reading older chat, a general latest arrow when scrolled up,
and an unread red dot on the closed Chat action.

- App's shared context handler rejects chat descendants before opening a player
 or edit menu or muting capture. This covers right-click and ContextMenu/Shift+F10;
 the normal player menu outside chat remains. Editing shortcuts still work.
- A room-scoped memory-only counter increments for accepted, unique incoming
 chat messages. Own sends and reaction actions do not increment it; duplicate
 messages do not increment twice. It is bounded to500 and clears on read/leave.
- Closed Chat reuses the existing12px rose pending-dot treatment for any unread
 messages and includes the count in its accessible action label. Every participant
 sees their own unread state, independent of admin status.
- Open chat retains its reading position beyond the existing70px autoscroll
 tolerance. A48px down action sits above the composer whenever more than8px from
 the bottom. It shows only the arrow without unread messages, or the incoming
 count with new messages. Choosing it smoothly returns to latest; reduced motion
 is instant. Reaching the bottom clears unread state. If the clicked latest
 button disappears while focused, Windows returns focus to the composer without
 scrolling the page. Android returns it to the chat pane to avoid opening the
 soft keyboard just for navigation. Focus moved elsewhere during the jump is
 not stolen. Opening chat goes to latest
 and marks read. Latest-visible messages keep normal autoscroll; no notifications
 or unread history are persisted or sent through a new protocol.

Verification:245 full frontend tests/1 optional skip, including40 affected tests,
TypeScript and Windows/Android x86_64 builds pass.
scripts/verify-chat-unread.mjs passed with two actual Windows clients,
synthetic conversation and existing local direct/fallback transports. Right-click
and Shift+F10 inside chat open no menu; main right-click still does. Incoming
messages retained the old scroll position, counted1then2, and the latest action
cleared them after scrolling down. Closed chat showed its red dot and accessible
count, opening cleared them, and closing again showed no stale dot. General
latest and narrow-layout checks passed. Captures/report:
test-artifacts/pre-release/chat-003/windows/{report.json,jump-latest.png,
new-messages.png,closed-unread.png,narrow-windows.png}. Narrow is Windows preview.
scripts/verify-chat-unread-android.mjs passed in the actual x86_64 emulator with
a synthetic admitted peer on the public broker. Portrait, landscape and1.3font
scale exercise general/latest navigation, unread count, closed dot and read
clearing with no horizontal overflow and48px targets. Portrait native touchscreen
input verifies the composer remains within available keyboard height. Captures
use actual WebView compositor pixels, excluding OS bars/IME. Layout captures
explicitly blur/settle IME after sending; earlier captures taken with the landscape
keyboard open failed bounds and are excluded. This is not landscape-keyboard
acceptance. Older copied picker checks were outside this request and were removed
from this harness. Windows latest restores composer focus; Android uses pane
focus to avoid summoning the keyboard solely for navigation. Unit tests cover
both. The lazy player-menu test awaits its panel before asserting retention.
Scoped review disposition ship (docs/CHAT_003_REVIEW.md), with no material fixes.
Windows reopened; owned hidden emulator stopped after settings restoration.
Final documentation and exact hashes are recorded in verification.json and
PROJECT_PLAN.md. No physical phone/audio/timing acceptance or phone install.

### CHAT-002 — deliberate reactions and quoted navigation (2026-11-02)

Request: stop hover/focus from opening emoji bars, keep only the smile trigger,
scroll through more emoji horizontally, dismiss stuck bars, compact/overlap
reaction counts, and scroll/highlight a quoted original on click.

Cause: every message owned an action bar whose CSS activated on hover and
focus-within. Reply navigation focused a message, which therefore revealed a
bar without any deliberate reaction action. Focus could keep it visible after
the pointer moved away. Replaced these with one click-controlled picker outside
the message stream, anchored within the chat pane above the composer and below
the heading. Hover/focus rules now affect only the smile trigger.

The picker offers24reactions in an overflow rail. Vertical wheel input maps to
horizontal movement; horizontal wheel, touch pan and tab-to-emoji also work.
Reply stays outside the scroller. Dark scrollbar colors use existing tokens.
It closes on outside pointer/focus, conversation scroll, window blur,
hidden page, choice, reply, permission denial, removed message or panel/session
teardown. Resize repositions it within the header/composer bounds. Actual Android
event tracing showed that focus-driven keyboard dismissal emits resize after the
smile click; closing on that event prematurely hid the picker. One scheduled
frame now reanchors on window/visual/native viewport changes, with cleanup.
Escape restores trigger focus before chat dismissal. No transport or
message protocol changes were needed.

Reaction visuals are24px capsules with14px emoji and11px count. Their centers
sit on the bubble's lower edge;48px action targets remain accessible. The row
uses12px below the bubble rather than the earlier full-height chip row and
scrolls if many reaction types exist. Own/remote bubble alignment is unchanged.

Clicking a quoted excerpt closes choices, focuses its original without a focus
scroll, then centers it with smooth scrolling and applies a temporary amber
highlight for1.6seconds. Reduced motion uses instant positioning. Missing
originals retain the existing unavailable description. Tests cover deliberate
opening, single-picker behavior, outside/scroll/blur/double-click dismissal,
wheel movement, highlighting/expiry and focus without opening reactions.

First actual paired Windows check passes with synthetic conversation and real
local DataChannel/targeted WebSocket fallback. Badge measurement:24px high,
top278/bottom302 around bubble bottom290. Final scripts and evidence are under
scripts/verify-chat-interactions*.mjs and test-artifacts/pre-release/chat-002.
Final Windows checks also populated a longer synthetic history and verified the
quoted original actually reentered the visible stream during smooth navigation,
with highlight and no reactions. Android cold boot first prevented install;
keyboard-hide resize then exposed the premature picker dismissal and was fixed
by reanchoring. A retained whole-display diagnostic showed a System UI error;
native focus later confirmed recovery. The final keyboard harness waits after
blur before measuring native tap coordinates, avoiding a tap at the old input
position during IME relayout. Final actual emulator portrait, landscape,
fontscale1.3, picker/reply/highlight and keyboard checks pass, with48x48minimum
targets and no horizontal overflow. Usable keyboard height577.9CSSpx contains
the composer bottom528.1. Emulator settings restored. Captures are actual
WebView compositor pixels; OS bars/IME and retained failure diagnostics are
excluded from accepted UI evidence. Programmatic horizontal rail movement in
the emulator is not physical touch-swipe acceptance; Windows wheel was real.

240fullfrontend tests/1optional skip, final18affected UI tests, TypeScript and
both builds pass. All twelve final captures passed the bounded review with
disposition ship and no material fixes (docs/CHAT_002_REVIEW.md). Updated Windows
app reopened. Exact hashes and documentation/reopen status are recorded in
verification.json and PROJECT_PLAN.md.
The final source-based documenter preserved13palette entries and seven existing
preview HTML/CSS snippets, updated obsolete hover behavior, and aligned PRODUCT,
DESIGN, sidecar and surface. Owned hidden emulator stopped after settings restore.
No physical phone, native media/audio, public timing or Phase7 acceptance.

### CHAT-001 — messenger conversation and shortcuts (2026-11-02)

Request: close chat with a shortcut; align own/other messages in compact bubbles;
add emoji, double-click replies and hover reactions, with familiar messenger UI.

- Own bubbles align right with a restrained warm tint; incoming messages align
 left and include the sender. Text and time fit the bubble rather than a full
 row container. Long text wraps; message history scrolls independently.
- The composer supports24emoji choices, insertion at the caret, multiline text,
 a timestamp action and send. Enter sends, Shift+Enter adds a newline,
 Ctrl+Enter inserts a timestamp, Ctrl+Shift+M toggles chat and Escape dismisses
 an open emoji/action choice before closing chat. Drafts survive closing chat.
- Double-clicking text or the explicit Reply action creates a cancellable reply
 draft. Sent replies quote the original and offer a jump back to it. Hover/focus
 shows four quick reactions and Reply; an explicit smile action works on touch.
 Counts are shared; selecting the same reaction removes it. One reaction per
 participant/message is retained, with ordered removal tombstones.
- Optional reply/reaction fields extend existing CHAT_MSG. Reaction actions use
 empty text so older clients ignore unsupported actions. Current clients validate
 references, supported emoji, finite positive sequence and sender/session/policy;
 normal room chat denial also blocks reactions. The current Rust relay already
 checks CHAT_MSG permission, so no backend deployment is needed.
- Chat stays ephemeral and bounded to500messages with at most32reaction entries
 per message. No database/history fetch is introduced. Missing original messages
 are labeled unavailable. Plain text rendering preserves HTML-looking content.
- Actual two-window verification exposed the former App dialog guard blocking
 all chat commands. Chat now permits its scoped commands/toggle while other
 modal panels retain the guard; normal text/IME and playback/Talk isolation stay.
- Android visual inspection caught platform keyboard panning competing with the
 existing native viewport bridge, leaving landscape chat displaced after blur.
 The canonical activity now uses adjust-nothing; the bridge alone sizes usable
 WebView content around IME insets without resizing the native playback surface.
 Emulator checks assert the panel remains at its safe top and the composer fits
 the available height. Physical native-media acceptance remains separate.

Windows verification: scripts/verify-messenger-chat.mjs passed with two real
Tauri Windows clients and a private broker. Own/right and remote/left rendering,
shared double-click reply, add/remove reactions, emoji insertion, draft-preserving
shortcut toggle and Escape close passed. After closing real DataChannels,
message/reaction delivery passed through targeted WebSocket fallback.393x852
Windows preview has no horizontal overflow and all bubbles are below90%width.
Evidence: test-artifacts/pre-release/chat-001/windows/report.json, desktop.png,
emoji.png and narrow-windows.png. The narrow Windows image is not Android proof.

Android verification: scripts/verify-messenger-chat-android.mjs passed on the
actual x86_64 emulator and existing public broker with a synthetic admitted peer.
Explicit pointer send/reaction/reply actions, emoji insertion, portrait,
landscape, fontscale1.3 and keyboard bounds passed. The keyboard-native bridge
reports577.9CSSpx available with composer bottom528.1; landscape panel starts at
24CSSpx after fixing the earlier196.95px displacement. Captures are actual
WebView compositor pixels clipped to usable height; native OS bars/IME are not
included. Evidence: chat-001/android/report.json and phone.png, emoji.png,
keyboard.png, landscape.png and large-text.png. Emulator settings restored.

Full frontend238passed/1optional skip, TypeScript and Windows/Android x86_64 builds
pass. Review/reopen status is recorded in verification.json and PROJECT_PLAN.md.
Final16UI tests pass after the scoped review fix. Portal chat buttons now receive
the48px minimum height directly, with8px gaps in coarse quick-action/emoji rows.
Final actual emulator phone/landscape/large-text minimum target rectangles are
48x48; all captures refreshed against the final APK. Windows synthetic
conversation metadata is explicit. Both material fixes scored resolved and ship
in docs/CHAT_001_REVIEW.md; updated Windows app reopened and durable docs aligned.
The delegated documenter hit its usage limit before writing. The parent completed
the bounded source-based documentation pass on continuation, updating PRODUCT,
DESIGN, the existing sidecar description and surface brief.13palette entries and
seven previews remain; no source or preview HTML/CSS changed during this pass.
Final executable/APK hashes match their runtime reports in verification.json.
No physical phone, native media, audible voice or physical timing acceptance is
claimed for chat UI; no ARM phone APK was installed.

### MIC-001 — remote microphone state (2026-11-02)

Request: show other participants' muted microphones on their avatars, and keep
the current unbadged remote avatar when their microphone is on.

- Remote avatars reuse the local gray MicOff badge. Their nickname hover and
 informational semantics remain; they do not toggle microphones. Accessible
 descriptions distinguish microphone off, on and status unavailable.
- The optional boolean micMuted extends existing MEDIA_READY reports. Capture
 start/stop publishes immediately; periodic and channel-open reports refresh
 late connections. Existing sequence, room/session validation and direct-first,
 targeted WebSocket fallback apply. The Rust relay already carries this opaque
 packet, so no server deployment is needed.
- Silence and detected speech do not determine mute state. Older clients or
 reports older than6.5seconds yield unknown rather than falsely showing muted;
 the existing one-second session tick refreshes expiry. Revoked Talk permission
 shows muted. Rejoin/disconnect clears reports. Existing speaking halos remain.

Verification:34affected tests passed, TypeScript and Windows build passed.
scripts/verify-remote-mic.mjs passed with two actual Windows app instances and
synthetic Chromium microphone capture. Both directions removed/restored remote
badges on Talk start/stop, including after real DataChannels were closed to
exercise targeted broker fallback. Empty-media Talk remained usable. Wide and
852x393 Windows captures show both states and no horizontal overflow.

Evidence: test-artifacts/pre-release/mic-001/report.json, muted.png, open.png,
fallback-open.png and narrow-windows.png. The narrow capture is a Windows
viewport preview, not Android acceptance. No phone install, physical microphone,
audibility, public cross-network or latency claim. Full suite/review/reopen
results are recorded in verification.json and PROJECT_PLAN.md. Full suite passed
231tests with1optional skip; scoped review disposition ship and updated Windows
app reopened. Both clients need the update to report state; no broker deployment.

### RANGE-001 — visible progress and safe empty seeking (2026-11-01)

Request: make the completed playback and volume portions visible, and prevent
an empty-player progress click from opening synchronization feedback.

- Shared range styling paints a6px amber completed portion, gray remainder and
 14px thumb. Values update with playback, local drag previews and volume; mute
 clears the volume fill. Native range semantics and visible focus remain.
- Playback seeking requires a selected local file, positive finite duration
 and no playback error. The native disabled attribute grays the control, and
 scrub/commit guards reject even dispatched events when unavailable. Removing
 media or encountering an error cancels an unfinished scrub.
- Volume stays usable without media. The existing48px coarse seek hit area and
 compact dock/native surface reservations remain unchanged.

Verification:12affected tests passed; fullfrontend228passed/1optional real-media
skip, TypeScript and Windows native build passed. In the isolated actual Windows
app, clicking empty seeking left sent playback-packet counts unchanged and
displayed no sync/buffering popup. Loading the synthetic H.264/AAC fixture enabled
seeking; the native player's position advanced to the requested point. Seek fill
was39.74%, volume30%, and mute cleared the volume fill. Wide and narrow captures
show visible amber/gray segments without horizontal overflow.

Evidence: scripts/verify-range-controls.mjs,
test-artifacts/pre-release/range-001/report.json, empty.png, loaded.png,
coarse-preview.png and ../range-001-tests.json. Despite its historical filename,
coarse-preview.png is a393x232 Windows WebView preview, with a24px fine-pointer
range; it is not Android/coarse-target evidence. WebView2 reports vendor range
pseudo-element background as none, so painted colors were checked from captures.
No physical-device, audible, public-network or long-session claim is made.
Final review/reopen status is recorded in verification.json and PROJECT_PLAN.md.

### DOCK-001 — consolidate the native playback strip (2026-11-01)

- Request: the separate room header, avatars and playback bar consume excessive
  vertical space. Move room/status/actions into the lower Play/Pause bar and use
  horizontal width where available.
- Diagnosis: App independently mounted TopStatusBar, absolute top-right VoiceDock,
  duplicate floating Chat and a1024px-capped transport; native code reserved224px.
  One full-width dock now groups timeline/status, original logo and room copy,
  playback/Talk/volume, bounded avatars, media/Chat/fullscreen and participant/menu/
  Leave. The full roster stays accessible when avatars overflow. Small views wrap
  groups and retain44/48px targets. Copy confirmation, admin approval dot, handover,
  command callbacks and Talk safety remain covered by affected regressions.
- Native geometry: Windows uses logical-width tiers112at>=1100,160at>760 and208
  otherwise, multiplied by display scale and capped at half the client height.
  Android canonical activity adds24logical pixels per tier (136/184/232) for
  its48px timeline touch area, plus density and bottom system inset.
  Overlay expansion computes the same video height, and idle does not resize it.
  Existing zero-size/minimize guard remains; native tests cover tiers, DPI,
  short windows and overlay/restore equality. Chat has no obsolete header offset;
  current room notices sit near the dock and retain modal queuing.
- Automated gates: fullfrontend225passed/1optional skip before final CSS sizing
  correction;28affected tests, TypeScript, native11passed/1ignored, Clippy and
  formatting pass. Final Windows and x86_64 Android builds pass. Scoped layout
  detector reports[]; manual native review retains its separate craft check.
- Windows: actual isolated app with seven synthetic room peers verifies long
  room code, bounded avatars/overflow count and desktop1280x800,wide1920x1080,
  medium900x700,narrow393x852 and landscape852x393 previews without horizontal
  overflow. Final real-MKV native strip is112CSSpx; visible dock90.66px. Play,
  Pause, Seek600s and Audio menu expansion/return pass. Unobstructed whole-window
  capture verifies native picture and dock; report executable hash matches.
  No audibility or physical timing claim follows.
- Android: final UI APK installed only on the existing API37x86_64 emulator.
  Functional portrait/landscape/font-scale1.3,48px targets, participant panel and
  Chat above the real keyboard pass; settings restored. nativePlayback:false,
  so this is UI evidence and Kotlin compilation, not Android libmpv/device proof.
  Its headless live-rotation framebuffer retained a portrait raster despite
  updated WebView geometry. Landscape visual evidence uses a fresh activity
  started in landscape; live-rotation compositor acceptance remains open. No
  application regression or fix was inferred solely from stale captures.
- Evidence: test-artifacts/pre-release/dock-001/windows/report.json,
  android/report.json and verification.json. Review found two screenshot frames
  stale despite current DOM geometry. Settled portrait and fresh-activity
  landscape recaptures now show the admitted room and complete dock. A missed
  scrolled landscape test-submit click was completed through its existing form
  handler; this is capture-harness evidence, not a new pointer acceptance claim.
  Full re-review found one material issue: the coarse-pointer seek target was
  only24px. Final correction gives the actual range48px height, preserves a6px
  visible track and adds24logical pixels to Android reservation tiers. Windows
  fine-pointer112/160/208 remains unchanged and final native checks pass.
  Final Android bounds/capture confirmation passes; all3seek.h48 and buttons48,
  dock remains contained. Landscape uses Page.captureScreenshot on the actual
  Android WebView compositor; no desktop browser substitute. The stale emulator
  display frame is retained as landscape-display-frame.png and excluded from
  visual acceptance. No system-bar/live-rotation/physical native claim follows.
- Final scored review: disposition ship for the sole touch fix,
  docs/DOCK_001_REVIEW.md. No fix-batch regression observed; initial full review
  already accepted the consolidation, identity and responsive structure.
- Exact next action: user retries the compact dock and continues user-led
  testing. Updated Windows app is open. No backend,
  public deployment, physical phone reinstall or Phase7 change.

### HANDOVER-001 — safe admin departure and automatic succession (2026-11-01)

- Approved policy: normal Leave/window close asks admin with other participants
  to choose a connected successor. Transfer must be server-confirmed before
  departure. Cancel stays. Last participant leaves without a chooser. Unexpected
  loss gives30seconds after server observation; earliest-admitted connected
  identity succeeds. Pending guests are ineligible; old admin cannot reclaim
  automatically after succession. Clock host remains separate.
- Implementation: stable identity admission order; room-scoped timer generation,
  weak room/state references and map-entry epoch checks; reconnect invalidates
  stale timers. Preserve pending requests/permissions, clean empty rooms, announce
  accepted admin changes. UI lists current peers, clears stale selections, waits
  up to10seconds for a newer server policy confirming the selected successor,
  remains connected on failure and guards normal Windows close. Android forced
  task closure remains unexpected-disconnect handling, not a close interception.
- Gates: backend33pass, Clippy and formatting; frontend225full passed/1optional
  skip before final notice correction and35affected final tests; TypeScript;
  native10pass/1ignored and final Windows build pass.
  Backend regression tests cover30second timing, recovery cancellation, stable
  order, disconnected exclusion, late old-admin return, pending/permission
  preservation and no old-timer effect on reused room codes.
- Windows check first passed Cancel and Transfer & Leave but exposed the API's
  internal destroy permission requirement after approved normal close. Added
  core:window:allow-close/allow-destroy only for the existing local main capability;
  normal close still passes through the handover guard. Corrected inherited text-
  input sizing on successor radios and minimum48px selection rows. Runtime also
  caught new-admin notices covering the roster close button: notices now remain
  queued while a modal panel is open, then show the current message on closure.
  Existing dismissibility is retained; regression checks cover queued updates.
- Final Windows runtime: scripts/verify-admin-handover.mjs passed using three
  actual isolated app profiles and a private broker. Cancel stays; Leave waits
  for confirmed transfer; normal close can Cancel or transfer then actually
  exit; forced termination promotes the remaining member after recovery. The
  UI-observed interval was29.807seconds (server timer is30seconds; UI detection
  follows server observation). Last member exits immediately. Six captures show
  desktop1280x800, short1024x600, narrow393x852 Windows preview, close chooser,
  recovery and new-admin notice. Report hash matches final Windows executable.
  This is state/behavior evidence, not media, physical latency, Android device,
  cross-network or endurance acceptance.
- Publication: GitHub create-tree for backend/src/admission.rs, backend/src/state.rs,
  backend/tests/admission_test.rs and backend/Cargo.toml was rejected by automatic
  approval review: explicit authorization to export the private source payload
  was required. No remote mutation was confirmed. Do not bypass; finish concrete
  local results and request exact upload/deployment approval as the final step.
- Android: x86_64 Rust and Gradle compilation reported Finished1APK and produced
  app-universal-debug.apk. Initial sandbox build could not connect to the Gradle
  daemon; retry with loopback access produced the artifact. The command's output
  session lingered after packaging. No emulator install, Android interaction,
  native-media or physical phone gate is claimed for this change.
- Finish review: disposition ship, docs/HANDOVER_001_REVIEW.md. PRODUCT, DESIGN,
  sidecar and surface record the chooser, approved blur exception, notice queue
  and public-availability limit;13palette tokens/seven previews preserved.
- Authorized publication: user confirmed the exact four-file GitHub/main upload
  and existing Free Render deployment. Commit a3116049a9c5d5a85e7710c696458f9d858caaaa
  contains exactly the four verified backend file modifications, based on
  4bb5d93 with an expected-head update. Render auto-deploy
  dep-dbjn1j3m8hqs73fvjd4g reports Deploy succeeded | Live, source a311604, Free;
  its locked Linux release build passed. Runtime instance
  f7a1830b-5bd9-4c99-9f8b-b9216ab03175 matches the deployment log and live identity.
- Public verification: scripts/verify-public-admin-handover.mjs passed with
  synthetic WSS clients in one disposable private room. Reconnect inside grace
  retains admin and invalidates the old timer. After the next loss, no early
  promotion; earliest-admitted connected member wins despite lower peer ID of
  another member, excluding an earlier offline member and pending guests.
  Observed succession29.900seconds after receipt of server loss state. Private
  status, pending approval and Talk/chat restrictions survive; new admin can
  approve that request. Late old-admin return cannot reclaim or administer.
  Explicit transfer keeps clock host unchanged. Last departure allows code reuse
  with a fresh epoch/admin. Report: handover-001/public.json.
- Public baseline smoke also passes HTTPS identity, WSS isolation/stable host,
  targeted WebRTC signaling/metadata, targeted playback/chat fallback and no
  cross-room delivery, deferred Drive404 and eventual cleanup. Report:
  handover-001/public-smoke.json. These are software/public-service checks from
  this computer, not physical voice, Android, cross-network or latency gates.
- Test-harness correction: the first public attempt timed out observing an
  abruptly terminated offline socket within20seconds. Existing broker heartbeat
  can need more time through the proxy. Increased only the test observation
  budget to45seconds and started the approval request after unrelated recovery
  waits to stay within its independent120second expiry. No backend change or
  universal physical detection-time claim is inferred.
- Status: Windows implementation/review and public deployment/verification
  complete; docs current. No secrets, TURN/environment settings, paid resources
  or database changes. Exact next action: user retries admin departure and
  continues one-by-one testing. No blocker remains for HANDOVER-001; no Phase7.

### JOIN-001 — room code and invitation must agree (2026-11-01)

- Report: wrong typed room code plus a correct private invitation still sends
  a request to the invitation's admin; expected a failed join.
- Diagnosis: WelcomeScreen.submit unconditionally assigns code=parsed.room,
  discarding the user's explicit room code. Backend already rejects missing
  room routes; the frontend was contacting the invitation's different route.
- Scope: reject a nonempty conflicting code/link before joinRoom or preference
  writes, focus the code and retain fields for correction. Preserve valid
  matching entries, invitation-only entry with blank code and code-only server
  Room not found handling. Use an accurate mismatch error rather than asserting
  that a possibly existing different room does not exist.
- Change: a nonempty normalized typed code must agree with the parsed invitation
  room. A mismatch keeps values, focuses Room Code and reports a specific error
  with correction/invitation-only guidance before joinRoom or preference writes.
  Empty code continues to use the invitation room. Parser/server are unchanged.
- Tests:2mismatch regressions fail on old code, with approval-request checkbox
  off/on.34affected tests and full219passed/1optional real-media skip pass;
  TypeScript and final Windows native build pass.
- Runtime: two actual Windows apps/private broker verify no WebSocket creation
  and no admin request/dot for either mismatch attempt, fields retained/code
  focus, server Room not found for nonexistent code-only entry, corrected matching
  pair approval/admission and blank-code invitation entry. Final helper explicitly
  selects the existing request-approval opt-in for this approval-required room;
  initial final-check omission was a harness assumption, not a changed rule.
- Evidence: scripts/verify-invitation-room-match.mjs;
  test-artifacts/pre-release/join-001/report.json, verification.json and three
  inspected captures. Full result: join-001-tests.json. Current executable hash
  matches report. Invitations are visually masked only in the test captures.
- Limits: Windows/private broker and narrow Windows preview; no Android,
  public-network, media/microphone acceptance. No backend/protocol/database change.
- Scoped review: disposition ship, docs/JOIN_001_REVIEW.md. Updated app reopened.
  PRODUCT/DESIGN/sidecar/surface aligned and validated;13palette tokens and7
  previews retained. No blocker. Exact next action: user retries private-room
  entry and continues testing. No Phase7 work.

### NOTIFY-001 — approval badge and current permission notices (2026-11-01)

- Report: admin needs a red dot for pending join approvals. Undismissed disabled
  notices remain after permissions are re-enabled. Move these notices near the
  upper-right participant icon and keep Dismiss.
- Diagnosis: participant action has no pending-request indicator. applyPolicy
  emits only true→false transitions and overwrites simultaneous Talk/chat text.
  Existing room notice is outside the inert app shell, but styled at the bottom.
- Scope: admin-only pending state indicator, both-direction current-session
  permission notifications, combined change text, top-right bounded notice.
  Preserve notice dismissal outside the inert shell and native player geometry.
- Change: only the current admin's participant action shows a passive red dot
  and accessible pending count. Accepted policy updates compare both Talk/chat
  directions for the current local session and combine simultaneous changes.
  Re-enable replaces disabled text; duplicate/stale policies do not reopen a
  dismissed notice. A new welcome clears old-session notices. Existing notice
  remains outside the inert shell with Dismiss, now bounded at the top right.
  Text scrolls independently and native48px header/224px controls are accounted
  for without expanding the media surface.
- Tests: all5new regressions fail before the change.32affected tests and full
  frontend216passed/1optional real-media skip; TypeScript and final Windows build
  pass. No backend/protocol change.
- Runtime: actual two Windows apps/private broker plus pending protocol client
  verify approval arrival/decision, admin-only badge, ownership transfer/clear,
  undismissed disable→enable replacement, Dismiss while chat is open and narrow
  bounds. A paused synthetic fixture retains its player session and224px controls
  before/during/after notice; long synthetic text scrolls while Dismiss stays
  reachable. Native noticeY56 follows48px header; notice74px tall, long156px,
  all within224px viewport. Eight final captures inspected.
- Harness: fixture setup first timed out while test chat remained open; the
  helper now explicitly closes chat through its existing handler and checks the
  shell is no longer inert before using Open video. No chat-close pointer result
  is claimed. Notification Dismiss itself used actual pointer input.
- Evidence: scripts/verify-room-notifications.mjs;
  test-artifacts/pre-release/notify-001/report.json, verification.json and eight
  captures; full result notify-001-tests.json. No microphone/audible, physical
  media/timing, public cross-network or Android acceptance is inferred.
- Scoped review: disposition ship, docs/NOTIFY_001_REVIEW.md. Updated Windows app
  reopened. DESIGN/sidecar/surface records aligned and validated, retaining13
  palette tokens and7previews. No blocker. Exact next action: user retries these
  notifications and continues one-by-one testing. No Phase7/database work.

### AUTOFILL-001 — saved-info field appearance (2026-11-01)

- Report: selecting saved information changes the nickname field to a pale fill
  with dark text while adjacent fields stay dark.
- Diagnosis: welcome fields have ordinary styles but no autofill-state treatment;
  the Chromium/WebView autofill paint overrides their normal background/text.
- Scope: entry-form input autofill styling only. Preserve autocomplete and user
  data, validation, keyboard editing, focus, layout and welcome rotation.
- Reproduction: isolated Windows WebView with synthetic nickname and CDP-forced
  Chromium autofill state matches :autofill; computed fill changes from24/25/30
  to232/240/254, and text from ivory to black. No saved personal profile was read.
- Change: entry-form input :autofill/:-webkit-autofill gets ivory text fill and
  amber caret, with inset dark paint covering Chromium's protected pale fill.
  Borders, radii, focus, autocomplete and form handlers remain unchanged. The
  inset paint is functional background coverage, not decorative elevation.
- Verification:16affected existing tests, TypeScript and final Windows native
  build pass. Actual Windows Chromium :autofill state with synthetic values keeps
  the dark inset paint and ivory fill, amber caret/2px focus outline,48px field,
  retained nickname autocomplete/value and normal editing after autofill clears.
  Desktop1280x800 and narrow393x852 previews have no horizontal overflow. Three
  final captures inspected; executable hash matches the final runtime report.
- Evidence: scripts/verify-welcome-autofill.mjs and
  test-artifacts/pre-release/autofill-001/{before,after}/report.json, captures and
  verification.json. Focus capture uses real nickname focus plus forced CSS state.
- Limits: this is controlled Chromium pseudo-state evidence, not a manual saved-
  profile selection, browser popup styling or Android acceptance. No real saved
  personal profile was read/changed. No room/media/network behavior changed.
- Scoped review: disposition ship, docs/AUTOFILL_001_REVIEW.md. Updated Windows
  app reopened. DESIGN/sidecar/surface records aligned and validated, retaining13
  color tokens and7previews. No blocker. Exact next action: user retries saved-
  info selection and continues testing.

### ADMIN-001 — participant permissions and transfer confirmation (2026-11-01)

- Report: Talk/Chat use tiny default checks; Remove/Transfer and its appended
  confirmation look like text rather than clickable controls.
- Direction: preserve fieldset/legend order and native checks; use48px themed
  permission labels with Allowed/Blocked state, outlined destructive Remove and
  secondary Transfer. Transfer replaces its action row with a distinct inline
  named-recipient confirmation, explicit consequence, Confirm and Cancel. Focus
  Cancel on entry and restore Transfer on cancellation. No nested modal.
- Scope: local admin UI. Preserve protocol enforcement, ephemeral state, original
  logo, existing invitation feedback and centered blurred participant popup.
- Change: themed20px native checkboxes in48px bordered Allowed/Blocked labels;
  styled moderation/request buttons; inline named transfer region replacing the
  normal action row, with consequence, amber Confirm and Cancel. Cancel receives
  focus and restores Transfer. Confirmation is scoped to target peer/session and
  drops on membership or admin-ownership changes. No protocol changes.
- Verification so far: both new confirmation/cancellation/stale-session tests
  fail on old code.14affected tests and211fullfrontend tests/1optional media skip
  pass; TypeScript passes. First Windows build passes. The first helper run had
  a selector quoting error before capture; corrected. Native target measurement
  then caught the older44px label rule overriding48px; scoped CSS corrected.
- Native verification: two real Windows clients on a private local broker pass
  click and keyboard permission round trips, guest Talk/chat disabled/restored,
  confirmation Cancel/focus restoration, actual admin transfer and removal.
  Four Windows viewport cases1280x800,829x724,1024x600 and393x852 show no horizontal
  overflow and48px targets. Narrow/intermediate are Windows previews, not Android.
- Visual review: nine captures inspected. Unchecked native controls retained a
  white system surface; applied scoped color-scheme:dark while preserving native
  checkbox semantics and amber checked color. Final native build/runtime
  confirmation pass; all nine final captures inspected and current executable
  hash matches the final report.
- Evidence: scripts/verify-admin-ui.mjs and
  test-artifacts/pre-release/admin-001/report.json, verification.json and nine
  captures. Full frontend result: test-artifacts/pre-release/admin-001-tests.json.
  All211tests pass with1optional real-media skip; no new protocol/media code.
- Limits: actual two Windows apps/private broker establish functional permission,
  transfer and removal paths. No microphone/media playback, audio, physical
  latency, different-network or Android device/APK acceptance is inferred.
- Scoped review: disposition ship, docs/ADMIN_001_REVIEW.md. Updated Windows app
  reopened. DESIGN/sidecar/surface records aligned and validated, retaining13color
  tokens and7component snippets. No blocker. Exact next action: user retries
  controls and continues testing. No Phase7 work.

### INVITE-001 — invitation feedback and participant popup (2026-11-01)

- Report: Copy invitation has no clear action feedback; background becomes
  nearly black; popup should be centered, blurred behind it and easy to close.
- Diagnosis: success is a separate paragraph below help, both invitation actions
  inherit100% width, the shade is top-aligned with90% opacity. An X already
  exists; preserve it and outside-pointer/Escape dismissal while improving its
  visibility and keeping it reachable when content scrolls.
- Scope: roster-specific styling and invitation feedback. Native libmpv is a
  separate surface; WebView backdrop blur does not establish native-video blur.
  No media surface resize, protocol or database change is planned.
- Change: current invitation writes show Copying then a green Check/Copied state
  on success for two seconds; retries rearm, rejection shows recovery text and
  replacement/link change/unmount invalidate pending completion. Roster shade
  uses40% ink plus8px blur and centers its opaque panel. Invitation actions are
  paired outlined/filled48px controls; sticky heading keeps its48px X reachable.
- Initial verification:2of3new copy tests fail on the old code. All16affected
  tests,208fullfrontend tests/1optional skip, TypeScript and Windows build pass.
  First Windows run confirms centering at1280x800,1920x1120,1024x600 and393x852
  preview, no horizontal overflow, blur/scrim, real write/reset/repeats/reopen and
  injected failure. Outside dismissal exposes lost focus while shell is inert;
  a separate regression fails before the cleanup fix. Prevent outside-pointer
  default focus and retry restoration after inert clears, guarded against taking
  focus from a replacement panel. No other geometry/media behavior changes.
- Final runtime:20affected tests, TypeScript and final Windows native build
  pass. Final Windows report passes all four viewport geometries, actual
  write/reset/repeat/reopen, injected clipboard rejection, focus trap/restore,
  X/outside/Escape dismissal, retained inside clicks and sticky close after
  scrolling a synthetic12participant list. Current executable hash matches the
  report. Capture values are visually masked to avoid storing capabilities;
  this is test-only, not a change to the production invitation input.
- Evidence: scripts/verify-invitation-popup.mjs and
  test-artifacts/pre-release/invite-001/report.json, verification.json and seven
  final captures. Windows width overrides are layout previews, not Android.
  Native movie pixels were not CSS-blurred; no media/audio/physical latency
  acceptance or actual OS clipboard-denial result is inferred.
- Final full suite:209passed/1optional real-media skip, zero failures; result
  retained at test-artifacts/pre-release/invite-001-tests.json.
- Scoped review: disposition ship, docs/INVITE_001_REVIEW.md. Updated Windows app
  reopened. DESIGN/sidecar/surface documentation aligned and validated:13palette
  tokens and7component previews retained. No blocker. Exact next action: user
  retries this popup and reports the next finding. No Phase7 work.

### COPY-001 — truthful, temporary room-code copy confirmation (2026-11-01)

- Report: newly created room shows a copied tick without copying; after copying
  the tick sometimes stays indefinitely.
- Cause: TopStatusBar treated commandNotice == Room code copied as its copy
  state. That global notice neither expired nor belonged to one header/session.
- Regression: new tests on the previous code fail for initial stale notice,
 2second reset, repeated-copy deadline and room/session change (4of5fail).
- Change: header owns a false-by-default signal and2second timer; shared copy
  command clears previous feedback at start and confirms only after the current
  clipboard write succeeds. New attempts clear old confirmation, repeats rearm it, room/session
  changes/unmount clear it, and captured feedback identity/copy generation ignore
  late async results from an old header/room or superseded copy. Keyboard/menu
  and pill reuse the command; denied clipboard writes never show success.
- Verification: all5new regression tests and8existing command/surface tests pass;
  fullfrontend204passed/1optional real-media skip. TypeScript and final Windows
  native build pass. Actual Windows checks confirm a fresh Copy icon, successful
  native writeText completion, two-second reset, Ctrl+Shift+C, repeated-copy
  deadline rearming and a fresh icon after leaving/creating another room. An
  injected rejected write never confirms. All four state captures inspected;
  runtime report and current executable hashes match.
- Evidence: scripts/verify-room-copy.mjs; test-artifacts/pre-release/copy-001/
  report.json, verification.json and four captures; full-suite report
  test-artifacts/pre-release/copy-001-tests.json. Fresh scoped review disposition
  ship: docs/COPY_001_REVIEW.md.
- Limits: clipboard contents were not read; successful API completion is the
  write evidence. Failure was injected, not a physical OS permission denial.
  No Android rebuild/device, media, voice or cross-network acceptance is claimed.
- Handoff: DESIGN/sidecar/surface records aligned and verified. Updated Windows
  app reopened (SyncVoice window observed). Exact next action: user retries
  copying and reports the next finding. No blocker; Phase7 remains unstarted.

### WELCOME-002 — independent slideshow and intent-scoped errors (2026-11-01)

- Report: Room not found from Join remains after selecting Create. Interacting
  with welcome controls or connecting to the server stops slideshow rotation;
  user requests a separate thread and only explicit Pause while welcome is open.
- Cause: local intent changes did not clear roomStore.connectionError; previous
  slideshow behavior intentionally suspended on form entry/hover/focus/hidden/
  reduced motion/manual image choice. Those older rules are now superseded.
- Change: one intent handler clears local and server feedback without replacing
  entered code/nickname; Back/entry choices clear feedback too. WelcomeArtwork
  owns a dedicated Web Worker8second clock, with timer fallback if workers fail.
  Interactions, form entry, connection state, scene choice and visibility no
  longer pause it. Only the explicit Pause button does. Choosing a scene resets
  the next interval without resuming an explicitly paused loop. Reduced motion
  keeps automatic changes but uses the existing near-instant transition rule.
  Entering a room/unmounting terminates the worker and ignores queued ticks;
  no welcome work continues during playback. DOM rendering stays on the UI thread.
- Verification:199frontend tests passed/1optional real-media test skipped,
  across36passed suites/1skipped; TypeScript and Windows debug build pass.
  Includes error-clearing/local-value regression, worker tick/pause/teardown/
  fallback cases and component controls/reduced-motion/interaction behavior.
  `test-artifacts/pre-release/welcome-002-tests.json` retains the full result.
- Actual Windows proof: `scripts/verify-welcome-behavior.mjs` gets a genuine
  missing-room rejection from an owned private broker, switches to Create with
  trusted input, verifies no stale alert and unchanged code/nickname, and finds
  exactly one dedicated worker target. Scenes advance during hover/focus/options
  interaction and a held readiness request. Explicit Pause/Resume and automatic
  changes under reduced motion pass. Real room welcome removes artwork and the
  worker target disappears. Report/hash/three valid captures are under
  `test-artifacts/pre-release/welcome-002/`. No media file/audio is opened.
- Existing artwork capture runner updated to the new explicit user policy;
  syntax passes. Historical ART-001/ROT-001 reports retain their original scope.
- Review/persistence: fresh scoped reviewer inspected original user evidence,
  three valid native captures, source/tests/runner/report and current design
  records, disposition **ship**, no material fixes. `WELCOME_002_REVIEW.md`.
  Fresh documenter superseded previous automatic-pause rules in PRODUCT,
  DESIGN, sidecar and current surface brief; reopened records preserve13colors,
  seven previews, artwork/type and LAYOUT-001 geometry. No suppression added.
- Status: complete at verified Windows scope. Implementation, automated gates,
  build, actual Windows checks, review and documentation pass. No Android build/device, live cross-
  network or hard real-time background-worker claim. Existing media/admission
  semantics and LAYOUT-001 geometry are preserved. Exact next action: user
  retries intent switching and uninterrupted photo rotation, then reports the
  next finding.

### LAYOUT-001 — stable artwork beside expandable entry form (2026-11-01)

- Report: invitation and microphone disclosures correctly introduce scrolling,
  but the image moves when they expand. User wants current responsive layout
  preserved while removing that displacement.
- Cause: the two-column grid centers both items in a content-sized row. Extra
  form height changes the image's vertical alignment; the outer welcome scroller
  also moves logo/art/form together and its scrollbar can change column width.
- Baseline: actual Windows at1280x800 imageY112.7collapsed/250.4expanded/29.4
  after outer scroll; at1024x600 Y179.7/327.0/−113.0. Evidence under
  `test-artifacts/pre-release/layout-001/before/`. Deterministic enumerateDevices
  fixture exposes the actual production microphone disclosure; no mic capture.
- Change: only desktop entry uses a bounded row with artwork aligned to its
  start and independent task scrolling/stable scrollbar gutter. Short-height
  image fit removes the400px minimum only in entry; landing CSS stays intact.
  Mobile entry retains the existing page scroll and hidden artwork.
- Verification: baseline reproduction and independent source assessment agree;
  12focused entry/artwork tests, TypeScript and first Windows build pass. Actual
  desktop/short geometry now keeps frameY98px across collapse/expand/scroll,
  with fixed width/height and independently scrolling task. Narrow preview
  retains hidden artwork and page scrolling. The initial capture exposed a
  clipped input focus outline at the new scrollport edge;6px internal space
  fixes it, leaving mobile overflow/spacing intact. Final rebuild and the same
  eight confirmation captures pass; field insets preserve the full focus outline.
  Final frameY remains98px at both desktop sizes, across collapsed/expanded/
  scrolled states. x/width/height remain unchanged; form scroll is independent;
  narrow393x852 preview has no horizontal overflow and keeps outer page scroll.
  No native media/protocol/device/network behavior changed.
- Review: fresh scoped finish reviewer inspected all eight final captures,
  source and measured report, disposition **ship**, no material findings within
  the entry-scroll scope. `LAYOUT_001_REVIEW.md`. No suppression added.
- Persistence: fresh documenter aligned DESIGN, its sidecar and current surface
  brief with entry-only desktop scroll, short-height fit, focus clearance and
  narrow restoration; reopened/parsed records preserve13colors and7previews.
- Status: complete at the recorded Windows entry-layout scope.12focused tests,
  TypeScript, final build, actual geometry/captures and scoped review pass.
  No Android APK/device check or new media/latency claim. Exact next action:
  user retries the updated Windows app and reports the next finding.

### CONNECT-002 — truthful offline versus server messages (2026-11-01)

- Request: identify a real internet problem separately; do not label server
  start/timeouts as no internet.
- Change: when an unsuccessful readiness request coincides with the device's
  offline hint, show Your device appears to be offline / check Wi-Fi or mobile
  data. HTTP hosting responses retain server-specific text even if the hint is
  false; successful probes still proceed. Other transport/DNS/unknown failures
  retain uncertain server/connection text, not an asserted internet outage.
  Welcome now displays the specific retry reason rather than overwriting it
  with a generic server-start message. A pending readiness request reacts to
  an offline event and disposes that listener after completion. Retry/cancel/
  identity and120second entry budget remain unchanged.
- Evidence limit: navigator.onLine is an OS/browser heuristic and is not proof
  of internet reachability. Never disable entry or reject a successful probe
  solely because it reports offline. Reference checked2026-11-01:
  https://developer.mozilla.org/en-US/docs/Web/API/Navigator/onLine
- Verification so far:46affected readiness, entry, signaling and room-delivery
  tests pass; TypeScript passes. Tests distinguish offline+failed fetch,503
  while offline hint false, successful identity despite false hint, unknown
  network failure while online, offline-event abortion/listener cleanup and
  exact hint rendering. Vite production bundle and final Windows native build
  pass. The initial replacement failed on an open executable (os error5); after
  the user closed it, the rebuild completed without source changes.
- Actual Windows checks: `scripts/verify-server-wait.mjs --offline-check`
  injects a failed request plus false device-online hint, captures qualified
  offline guidance, then restores the simulated hint and recovers through a
  real owned private broker. The ordinary503 mode keeps a server-start message.
  Both preserve code/nickname through trusted Cancel, keep terminal identity
  errors actionable, and show no horizontal overflow at393px. Reports/captures:
  `test-artifacts/pre-release/connect-002/` (offline) and `connect-001/` (server).
  Both reports hash the same final Windows executable. These are controlled
  simulations, not physical network disconnection or live Render cold-start.
- Review: fresh finish reviewer inspected all five required Windows captures,
  source/tests and same-hash runtime reports, disposition **ship** within this
  controlled Windows scope; no material fixes. `CONNECT_002_REVIEW.md`.
- Persistence: fresh documenter aligned PRODUCT, DESIGN, current surface brief
  and the existing entry-field sidecar description, verified reopened records,
  and preserved13colors/7previews without tokens/layout/art/type changes.
- Status: complete at the recorded controlled Windows scope.46affected tests,
  TypeScript, final Windows build and both runtime checks pass. User closes the
  prior executable before replacement; no blocker remains. No actual network
  interfaces changed and no real offline/device/Android acceptance inferred.
  Exact next action: user continues testing the reopened corrected Windows app.

### CONNECT-001 — slow public server wake-up (2026-11-01)

- Report: screenshot shows Cannot reach / check internet in red during a slow
  Render start, while the action remains Connecting and automatic retry runs.
- Cause: recoverable readiness errors were rendered in the same alert as
  terminal failures. Each individual request was bounded75seconds, but initial
  retry lifetime was unbounded. A successful HTML host-loading response would
  also be treated as permanently incompatible instead of not-ready.
- Change: CONNECTING renders a status message rather than an error alert and
  retains Cancel. Initial readiness/socket/retry work has one120second budget;
  timeout stops/aborts owned work and enables another attempt. Budget is cleared
  on accepted Welcome or Pending so approval/reconnection policy is preserved.
  Only the configured public host's successful HTML response is retryable;
  wrong JSON protocol/service, pinned instance and other endpoints remain strict.
- Verification: full frontend suite193passed/1optional skipped across35passed
  suites/1skipped. TypeScript and Windows bundled debug build pass. Added tests
  cover deadline/late completion, recovery, pending admission, host HTML versus
  unrelated service and waiting/error form states; existing cancellation,
  reconnect, room delivery and admission regressions remain green. One initial
  new test failed because it did not await the async readiness microtask; the
  async assertion was corrected, with no product adjustment needed.
- Actual Windows check: `scripts/verify-server-wait.mjs` injects503 then holds
  the readiness fetch, captures neutral waiting, and releases to a real owned
  private broker. Automatic room entry recovers; a second held attempt is
  aborted by a trusted Cancel click without losing code/nickname; wrong JSON
  service still produces a terminal alert with enabled Create/Join. Desktop
  and393x852 width previews show scrollable waiting/cancel controls and no
  horizontal overflow. Reports/captures/hash: `test-artifacts/pre-release/connect-001/`;
  suite JSON: `test-artifacts/pre-release/connect-001-tests.json`.
- Review: fresh scoped finish review opened the original screenshot and five
  Windows captures, inspected state/retry behavior and returned **ship**, no
  material fixes. `CONNECT_001_REVIEW.md`. No new suppression added. Narrow
  preview is not Android evidence; no Android APK was rebuilt for this revision.
- Hosting limit: Render documents Free service sleep after15minutes idle and
  about1minute startup at https://render.com/docs/free#spinning-down-on-idle
  (checked2026-11-01). Client recovery cannot remove hosting cold-start delay.
  No hosting-plan/payment/server deployment or keep-alive service was added.
- Persistence: fresh documenter aligned PRODUCT, DESIGN, its JSON sidecar and
  the surface brief with the waiting/timeout/cancel distinction and evidence
  limits; reopened/parsing checks preserve13colors and7previews. No tokens,
  layout, artwork, type or unrelated design record changed.
- Status: complete at the recorded Windows controlled-delay scope, including
  automated gates, runtime check, review and behavior documentation.
  No live Render cold-start acceptance claimed. Exact next action: user retries
  the updated Windows app. Room/video/voice state and warm synchronization were
  not redesigned; Android/native-device acceptance remains separate.

### ROT-001 — welcome Resume blocked by hover/focus (2026-11-01)

- Report: user initially said Play/Pause, then explicitly clarified welcome
  image rotation rather than room video playback.
- Reproduction: added a regression test that enters artwork hover, focuses the
  rotation control, clicks Pause then Resume without leaving it. Before the fix,
  four original tests passed but the new case failed: Movie night never advanced.
  Earlier ART-001 checks used programmatic clicks without this retained hover/
  focus combination; that gap is now covered.
- Change: explicit Resume clears the existing hover/focus suspension as well
  as manual pause. Fresh pointer/focus interaction still suspends automatic
  rotation. Form entry, hidden document, reduced motion and unmount cleanup
  remain independent guards. No layout/assets/video/protocol changes.
- Verification: the new regression now passes together with the four
  original artwork and four entry tests (9passed). TypeScript and Windows
  bundled debug build pass. Actual retained-hover/focus mouse and keyboard
  Space checks pass: Pause held for8500ms, then Resume advanced within8500ms
  while focus and DOM hover stayed on the control. Report and four valid captures:
  `test-artifacts/pre-release/rot-001/`; runner `scripts/verify-welcome-rotation.mjs`.
  The report hashes the rebuilt Windows executable. The first native verification launch
  was not executed because automatic approval review hit a usage limit, not
  because the action was unsafe; the user's continuation resumed that check.
- Review: fresh scoped finish reviewer opened all four valid captures and
  inspected the source, regression and native runner/report. Disposition:
  **ship** within Windows welcome-rotation behavior; `ROT_001_REVIEW.md`.
  No new hook finding or suppression; raster provenance scan remains4/0missing.
- Persistence: fresh documenter aligned DESIGN.md, its JSON sidecar and the
  current surface brief with the explicit Resume exception, then reopened and
  checked consistency. Existing token frontmatter,13colors and7previews remain
  unchanged. No new visual system or product capability was introduced.
- Status: complete at Windows welcome-control scope; awaiting the user's retry.
  No phone/emulator APK
  was rebuilt for this desktop control fix; it will need the updated code at
  the next Android checkpoint.

### ART-001 — relevant rotating welcome artwork (2026-11-01)

- Report: user likes the layout; riverside artwork feels unrelated to SyncVoice.
  Requested3–4 movie/anime-related images that change after an interval.
- Change: generated three original anime illustrations (movie night across
  screens, space adventure, rooftop cinema); optimized total367252bytes WebP.
  Replaced the old shipping artwork and retained the existing layout/logo.
  Added WelcomeArtwork with8second rotation,400ms opacity transition, explicit
  Pause/Resume and manual scene buttons. Manual selection stops rotation.
- Lifecycle/accessibility: rotation stops during form entry, hover/focus,
  hidden document and reduced-motion preference. Timers/listeners are disposed
  on unmount; welcome still disappears in a room. No new dependency/backend
  or media/protocol change. Exact prompts/provenance are under docs/assets/.
- Verification: four new timer/motion/interaction/cleanup tests plus four
  existing entry-flow tests pass; TypeScript passes; raster scan4/0missing.
  Windows bundled debug and Android x86 UI builds pass. Dedicated actual-app
  reports and captures under `test-artifacts/pre-release/art-001/{windows,android}`
  pass automatic advance, manual pause, reduced-motion override, all images
  loading, no horizontal overflow and entry form reachability. Desktop393x852
  captures are previews; Android411x914/API37 evidence is actual adb capture.
  The first Windows harness checked the asynchronous media-query response too
  early; waiting for its event resolved the harness failure without app changes.
  No new physical playback, audibility, cross-network or endurance acceptance
  is claimed. The physical phone APK was not rebuilt/reinstalled for this
  desktop-focused artwork revision; its UI updates at a later phone checkpoint.
- Review: fresh scoped review accepted relevance/crops/layout/motion and found
  one real defect: scene controls were36px wide on Android. Corrected every
  scene control to48x48minimum; rebuilt and recaptured the same11views once.
  Both final reports measure48x48 and match the saved executable/APK hashes.
  Reviewer scored the fix resolved, disposition **ship** at verdict-pass scope;
  original finding/verdict: `ART_001_REVIEW.md`. No suppression was added.
- Persistence: fresh documenter verified the existing palette/type/logo and
  seven previews, updated DESIGN/sidecar motion and scene-control records, and
  confirmed PRODUCT's art change. Old shipping river asset/sidecar removed;
  historical Phase6 prompt/evidence retained. Review emulator returned to its
  prior stopped state; owned test apps/forwards closed. No physical phone used.
- Status: complete and verified at the recorded UI scope. Exact next action:
  user reviews the three scenes in the updated Windows app, then continues
  desktop-to-desktop testing or reports the next change.

### TEST-001 — independent desktop clients (2026-11-01)

- Request: test desktop-to-desktop behavior using two or three clients on the
  laptop, while retaining normal different-network operation.
- Change: added `SyncVoice-Test.cmd` and `scripts/start-desktop-test.mjs`.
  The helper reuses the existing launcher in remote/public mode with separate
  per-client WebView2 profiles. It changes no production app/backend behavior.
  Normal app instances are left alone; shutdown targets only owned clients.
- Verification: script syntax passed; invalid count4 rejected before launch;
  actual count3 emitted readiness for three distinct native PIDs with independent
  profiles and the configured public endpoint. No media actions were automated
  in these manual-test windows. They are left open for the user.
- Instructions/limits: `RUNTIME.md` documents Create once/Join twice, matching
  local media, Play/Pause/Seek/chat and leave/rejoin. Three windows on one laptop
  do not simulate three Wi-Fi networks. Real cross-network verification requires
  separate devices/network routes and remains unaccepted in this testing round.
- Status: setup verified; the user reports the three-window Create/Join,
  matching local video, cross-window Play/Pause/Seek, chat and leave/rejoin
  sequence passed. These clients shared one laptop/network, so this does not
  verify cross-network reachability or real multi-device timing.
- Cross-network follow-up: the user reports the desktop-on-Wi-Fi and
  phone-on-mobile-data playback and chat checks passed in both directions.
  This is functional acceptance only; no new latency or endurance result is
  inferred. Exact next action: briefly interrupt and restore phone mobile data
  during the room session, then check reconnect, roster cleanup and playback/
  chat recovery.

Future entries will include:

- Reported behavior, expected result and relevant platform/build.
- Cause or implementation decision and affected files.
- Verification performed, its outcome and any remaining user/device check.
- Status and exact next action.
## Android Recents guest-departure follow-up - 2026-11-22

The user reproduced a guest remaining in the desktop roster after swiping
SyncVoice from Android Recents. The earlier foreground-service build did not
resolve the report. Review found the Activity discarded its cached authenticated
leave request in `onDestroy` without asking the running foreground service to
send it. The updated service accepts the Activity-destruction handoff and
deduplicates it with its `onTaskRemoved` path. Its logs report handoff and HTTP
result status without logging room/session capabilities.

The ARM64 native APK rebuilt successfully and passed APK signature v2
verification. An initial physical swipe showed both callbacks firing. The
first five HTTP connection attempts timed out; attempt six completed with
HTTP 204 about 32 seconds after the swipe. The user confirmed the desktop
guest disappeared. This exercised the handoff implementation before its
final deduplication refinement, so it is not the acceptance result for the
final artifact.

The final APK, including callback deduplication, was rebuilt, signature
verified, and installed on physical device `RF8M60NQXJT`. SHA-256:
`7e04aed4bbd4ec7ea241553d09cef97aa1c3053570146b28b8349d3c85033b7b`.
The final-build Recents swipe passed on the physical phone. Both callbacks
ran, the authenticated leave returned HTTP 204, the user confirmed the guest
disappeared from desktop in about 2-3 seconds, and `dumpsys` showed the
foreground service was no longer active afterward. This accepts guest
membership removal on this device. The user also confirms that when the phone
is admin, swiping it from Recents transfers admin ownership to the desktop
participant. Admin succession is accepted on the user's report; the active
check remains the independent desktop-client playback/chat sequence in
TEST-001.

