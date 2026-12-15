# SyncVoice application mark

The user clarified that the original yellow/cyan outer application logo should
be retained and copied into the inner join header. The amber Radio replacement
was a misunderstanding and has been removed. The header/favicon source is now
`frontend/src/assets/syncvoice-logo.png`, copied unchanged from the original
512px native icon. Do not replace the outer logo with the former header symbol.
The in-room top status bar also uses this same image. Its No Media Loaded message
now reads: “Choose this device’s copy of the same video. Joining a room
synchronizes playback; it does not transfer local files.” The Google Drive
suggestion was removed at the user's request.

The original16 desktop icon files were recovered from the installed, pinned
Tauri CLI2.12.3 template in an isolated artifact folder and copied back unchanged.
The actual project was not reinitialized. This is the original scaffold artwork
selected by the user, not newly commissioned or exclusive SyncVoice artwork.

Regenerate the native icon sizes from `frontend`:

```powershell
rtk proxy npx tauri icon src/assets/syncvoice-logo.png
```

The installed Tauri CLI writes derived icons under `src-tauri/icons` and Android
launcher resources into the existing generated Android project. Preserve the
original native desktop files when exact restoration is required; the source
PNG must continue to match that original icon. No external image request or
animation is introduced. Windows embeds the ICO as an executable resource;
`build.rs` explicitly tracks that file so restored icons rebuild correctly.

At the user's request, the join header no longer shows “Zero-DB Sub-Frame
Synchronized Watch Party,” and its footer no longer shows “Push-to-Talk Intercom
• Sub-40ms zero-jank sync • WebRTC P2P.” The unused JetBrains Mono import flagged
by the design hook was removed; no new detector suppression was added. Existing
Inter styling remains the documented design choice.

Original-logo restoration captures and file-identity evidence are under
`test-artifacts/branding`. Its390px layout capture uses Windows WebView2 device
emulation. The later room-header/copy change was verified on both actual Windows
and Android apps after installing the updated native APK on the reconnected
phone. See `test-artifacts/public-server/native-default-gate.json` and
`windows-room-branding.png`/`android-room-branding.png` in the same folder. Both
rendered the shared original logo and local-only empty-state copy and joined the
public test room with no adb reverse. This is UI/join evidence, not media,
audible voice, TURN or cross-network playback acceptance.
The corrected original-logo Windows and Android builds both completed with
exit0. The earlier amber-logo APK is superseded; the current APK hash is recorded
in the branding evidence. Original native/header file identity is recorded in
`test-artifacts/branding/original-restoration.json`.
Public TURN/cross-network verification and Phase5 remain separate pending work.
