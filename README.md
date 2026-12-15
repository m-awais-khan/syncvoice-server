<p align="center">
  <img src="frontend/src/assets/syncvoice-logo.png" alt="SyncVoice logo" width="96" />
</p>

<h1 align="center">SyncVoice</h1>

<p align="center">
  Watch local movies and anime together with friends — synced playback, push-to-talk voice, and room chat, with no accounts, no uploads, and no screen-share compression.
</p>

<p align="center">
  <a href="https://github.com/m-awais-khan/SyncVoice/releases/latest"><strong>Download Latest Release</strong></a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#build-from-source">Build from Source</a> ·
  <a href="docs/SELF_HOSTING.md">Self-Hosting</a>
</p>

---

## What is SyncVoice?

Instead of streaming your screen over Discord or uploading huge video files to a server, everyone in a SyncVoice room opens **their own local copy** of the same video. SyncVoice keeps playback in sync across everyone's devices and gives you built-in voice and chat right inside the player.

- **Native local playback** powered by embedded **libmpv** — handles MKV/MP4, multi-track audio, and styled ASS/SRT subtitles directly at full original quality.
- **No accounts or database** — rooms live strictly in server memory and disappear automatically when the last person leaves.
- **Push-to-talk voice** over WebRTC (with TURN relay fallback across strict networks) — starting to talk automatically pauses the room so nobody misses dialogue, and resuming playback closes open mics.
- **In-room chat** — compact side chat with emoji, quoted replies, reactions, unread badge, and clickable video timestamps (`Ctrl+Enter`).
- **Room controls & privacy** — create public rooms or private rooms with invitation links, admin approval queues, per-member Talk/Chat permissions, kick, and admin handover.

Built with **Tauri v2**, **SolidJS**, **TypeScript**, **Rust (Axum)**, **WebRTC**, and **libmpv**.

---

## Download

Grab the latest free build from **[GitHub Releases](https://github.com/m-awais-khan/SyncVoice/releases/latest)**:

| Platform | Package | Notes |
| --- | --- | --- |
| **Windows (x64)** | `SyncVoice_0.1.0_x64-setup.exe` | **Recommended.** Per-user installer (no admin prompt required). Bundles `libmpv-2.dll`. |
| **Windows (x64)** | `SyncVoice_0.1.0_x64-portable.zip` | Extract the full folder and run `SyncVoice.exe` (keep `libmpv-2.dll` beside it). |
| **Android (ARM64)** | `SyncVoice_0.1.0_arm64-v8a.apk` | Signed release APK with embedded `libmpv` (Android 8.0+ / ARM64 devices). Allow **"Install unknown apps"** when prompted. |

> **Android automatic updates (optional):** You can install **[Obtainium](https://github.com/ImranR98/Obtainium)** and add `https://github.com/m-awais-khan/SyncVoice` to receive free update notifications directly from GitHub Releases without Google Play.

> **Windows SmartScreen notice:** Because free releases aren't code-signed with a paid certificate, Windows may show *"Windows protected your PC"* on first launch. Click **More info → Run anyway** to proceed. You can also verify your download against `SHA256SUMS.txt`:
>
> ```powershell
> certutil -hashfile SyncVoice_0.1.0_x64-setup.exe SHA256
> ```

---

## Quick Start

1. **Open SyncVoice** and choose **Create Room** (pick any room code and a nickname).
   - Want a private watch party? Toggle **Private room** and share the invite link from the Participants panel, or approve join requests manually.
2. **Friends join** by clicking **Join Room** with the same room code (or pasting your invite link).
3. **Pick your local video** on each device. SyncVoice checks a fast sampled file fingerprint so you can quickly spot if someone picked the wrong episode or version.
4. **Watch together** — play, pause, seek, pick audio/subtitle tracks, chat, or hold **`T`** to talk.

> **Note on the default public server:** SyncVoice connects automatically to a free hosted signaling server so you don't need to configure anything. If nobody has used the server for ~15 minutes, it sleeps and takes about a minute to wake up — the app will show a countdown and retry automatically until it's ready.

---

## Keyboard Shortcuts

All shortcuts can be customized inside **Settings (`Ctrl+,`)** or searched from the **Command Palette (`Ctrl+K`)**.

| Action | Default Shortcut |
| --- | --- |
| Play / Pause | `Space` or `K` |
| Seek ±5 seconds | `←` / `→` |
| Seek ±10 seconds | `J` / `L` |
| Jump to 0%–90% | `0` – `9` |
| Volume up / down | `↑` / `↓` |
| Mute video | `M` |
| Push to Talk | Hold `T` |
| Toggle microphone | `Shift+M` |
| Fullscreen | `F` |
| Toggle / cycle subtitles | `C` / `V` |
| Cycle audio track | `B` |
| Adjust subtitle delay (±0.1s) | `[` / `]` |
| Open video / external subtitle | `Ctrl+O` / `Ctrl+Shift+O` |
| Open / toggle chat | `Enter` / `Ctrl+Shift+M` |
| Insert current timestamp in chat | `Ctrl+Enter` |
| Copy room code | `Ctrl+Shift+C` |
| Command palette / Settings / Help | `Ctrl+K` / `Ctrl+,` / `?` |

---

## Project Structure

```text
├── backend/       # Rust/Axum signaling & room-admission broker (in-memory, zero database)
├── frontend/      # SolidJS + TypeScript UI and Tauri v2 desktop/Android native shell (src-tauri/)
├── config/        # Default public broker URL (connection.json)
├── scripts/       # Dev launcher, libmpv/toolchain helpers, and Windows release packager
└── docs/          # Self-hosting and release distribution guides
```

---

## Build from Source

### Prerequisites

- **Rust** toolchain (`rust-toolchain.toml`, with MSVC build tools on Windows)
- **Node.js** 20+ and **npm**
- **WebView2** (pre-installed on Windows 10/11)

### 1. Run backend tests

```powershell
cd backend
cargo test --locked
cargo clippy --all-targets --locked -- -D warnings
cargo fmt --check
```

### 2. Prepare `libmpv` and install frontend dependencies

```powershell
# From the repository root
node scripts/prepare-libmpv.mjs windows

cd frontend
npm install
npm test
npm run typecheck
```

### 3. Run in development mode

```powershell
# From the repository root (starts coordinated Vite + Tauri desktop app)
node scripts/start.mjs windows

# Or start a local LAN session so devices on your Wi-Fi can connect directly
node scripts/start.mjs app --mode=lan --host=<YOUR_LAN_IP>
```

### 4. Build release packages (Windows & Android)

```powershell
cd frontend
# Windows NSIS installer + portable ZIP
npm run release:windows

# Signed ARM64 Android APK (requires local signing keystore; see docs/RELEASE_DISTRIBUTION.md)
npm run release:android
```

Packaged outputs are written to `release-artifacts/windows/v<version>/` and `release-artifacts/android/v<version>/` with `SHA256SUMS.txt`. See [docs/RELEASE_DISTRIBUTION.md](docs/RELEASE_DISTRIBUTION.md) for keystore setup and release publishing steps.

---

## Self-Hosting the Server

Want to run your own private signaling broker (locally, on a VPS, or on Render Free)? The `backend/` crate compiles to a single lightweight Rust binary with no database or disk storage required.

See **[docs/SELF_HOSTING.md](docs/SELF_HOSTING.md)** for environment variables, Render Free setup, and optional TURN relay configuration.

---

## Third-Party Licenses & Notices

SyncVoice bundles **libmpv** (mpv / FFmpeg / libass), the **Onest** typeface (SIL Open Font License 1.1), and open-source Rust/JavaScript libraries. Full attribution, checksums, and license details are listed in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) and [docs/assets/README.md](docs/assets/README.md).
