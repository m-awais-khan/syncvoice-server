# SyncVoice

Synchronized local video watch party application for **Windows** and **Android**, built with **Tauri v2**, **SolidJS**, **TypeScript**, **Rust/Axum**, **WebRTC**, and embedded **libmpv**.

Each participant plays their own local copy of the video file — SyncVoice coordinates playback (Play/Pause/Seek, drift correction, audio/subtitle tracks), real-time voice (Push-to-Talk), and ephemeral room chat without accounts, databases, uploads, or server-side video transcoding.

## Download

Get the latest free builds from **[GitHub Releases](https://github.com/m-awais-khan/syncvoice-server/releases/latest)**:

- **Windows Installer (`SyncVoice_0.1.0_x64-setup.exe`)** — Per-user NSIS installer with bundled `libmpv-2.dll` (no Administrator prompt required).
- **Windows Portable (`SyncVoice_0.1.0_x64-portable.zip`)** — Extract the full folder and run `SyncVoice.exe`.
- **Android APK** — Planned in an upcoming release.

> **Windows SmartScreen note:** Free community builds are unsigned. If Windows shows *"Windows protected your PC"*, click **More info → Run anyway**. You can verify downloads against `SHA256SUMS.txt` using `certutil -hashfile <file> SHA256`.

## Key Features

- **Direct local playback:** Embedded `libmpv` handles MKV/MP4, multiple audio tracks, and styled ASS/SRT subtitles locally.
- **Account-free ephemeral rooms:** Create or join public rooms, or private rooms with invitation links and admin approval. Room state lives strictly in server memory and clears when the last participant leaves.
- **Voice & Chat:** Direct-first WebRTC voice with ExpressTURN fallback, Push-to-Talk (`T`) with automatic pause-while-talking, and in-room messenger chat with replies, reactions, and clickable timestamps.
- **Moderation & Handover:** Room creators can approve/decline requests, toggle Talk/Chat permissions, kick members, rotate invites, and transfer admin ownership.

## Hosting & Server Setup (Render Free)

The default installed apps connect automatically to the shared public Rust/Axum signaling broker (`config/connection.json`). The `backend/` directory is deployed directly on Render Free:

- **Root Directory:** `backend`
- **Build Command:** `cargo build --release --locked`
- **Start Command:** `./target/release/backend`
- **Health Check Path:** `/api/runtime`

Environment variables:

```env
SYNCVOICE_BROKER_MODE=server
SYNCVOICE_BROKER_PORT=10000
SYNCVOICE_ICE_POLICY=all
RUST_LOG=info,tower_http=warn
RUSTUP_TOOLCHAIN=1.99.1
```

Configure optional TURN relay credentials via `SYNCVOICE_ICE_SERVERS_JSON` in runtime secrets (never commit credentials to the repository). See [docs/RENDER_DEPLOYMENT.md](docs/RENDER_DEPLOYMENT.md) and [docs/RUNTIME.md](docs/RUNTIME.md) for full details.

## Building From Source

### Backend checks

```powershell
cd backend
cargo test --locked
cargo clippy --all-targets --locked -- -D warnings
cargo fmt --check
```

### Frontend & Windows release build

```powershell
node scripts/prepare-libmpv.mjs windows
cd frontend
npm install
npm run test
npm run typecheck
npm run release:windows
```

Release packaging and free distribution steps (including future Android APK signing) are documented in [docs/RELEASE_DISTRIBUTION.md](docs/RELEASE_DISTRIBUTION.md).

## Third-Party Notices

Bundled third-party software and asset licenses (`libmpv-2.dll`, Onest font under SIL OFL 1.1, Tauri, SolidJS, JASSUB, Lucide) are recorded in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
