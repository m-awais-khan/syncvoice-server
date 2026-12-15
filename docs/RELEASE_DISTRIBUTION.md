# Free Release Distribution Guide (Windows Desktop & Android APK)

SyncVoice can be distributed publicly for **\$0** (no Google Play fee, no credit card, no paid hosting) using **GitHub Releases**.

---

## 1. Windows Desktop Release (Ready Now)

### Build the Windows installer and portable ZIP

From the repository root (with `.tools/libmpv-win-20261020/libmpv-2.dll` prepared via `rtk proxy node scripts/prepare-libmpv.mjs windows`):

```powershell
rtk proxy node scripts/build-windows-release.mjs
```

Or from `frontend/`:

```powershell
rtk proxy npm run release:windows
```

Outputs are written to `release-artifacts/windows/v<version>/`:

- `SyncVoice_<version>_x64-setup.exe` — Per-user NSIS installer (`%LOCALAPPDATA%\SyncVoice`, no Administrator UAC prompt required). Bundles `libmpv-2.dll` and `THIRD_PARTY_NOTICES.txt`.
- `SyncVoice_<version>_x64-portable.zip` — Self-contained portable folder (`SyncVoice.exe`, `libmpv-2.dll`, `THIRD_PARTY_NOTICES.txt`, `README-PORTABLE.txt`).
- `SHA256SUMS.txt` — SHA-256 checksums for verifying downloads.
- `release-manifest.json` — Build metadata (version, broker URL, artifact sizes/hashes).

`frontend/src-tauri/tauri.windows.conf.json` scopes Windows NSIS bundling and `libmpv-2.dll` resources to Windows builds only so Android builds are unaffected.

### Publish on GitHub Releases (Free, Public Downloads)

1. Create (or use) a **public** GitHub repository for SyncVoice releases (for example `m-awais-khan/syncvoice`).
   - GitHub Releases allows up to **2 GB per asset** with free global CDN downloads on public repositories.
   - Do **not** upload `.tools/`, `keystore.properties`, `.jks` keys, or TURN secrets to the repository.
2. Open the repository on GitHub → **Releases** → **Draft a new release**.
3. Create tag `v0.1.0` (matching `frontend/src-tauri/tauri.conf.json` `"version"`).
4. Drag and drop these three files from `release-artifacts/windows/v0.1.0/`:
   - `SyncVoice_0.1.0_x64-setup.exe`
   - `SyncVoice_0.1.0_x64-portable.zip`
   - `SHA256SUMS.txt`
5. Publish the release and share the release URL (`https://github.com/<owner>/<repo>/releases/latest`).

If you install GitHub CLI (`gh`), the same step is one command:

```powershell
gh release create v0.1.0 `
  release-artifacts/windows/v0.1.0/SyncVoice_0.1.0_x64-setup.exe `
  release-artifacts/windows/v0.1.0/SyncVoice_0.1.0_x64-portable.zip `
  release-artifacts/windows/v0.1.0/SHA256SUMS.txt `
  --title "SyncVoice v0.1.0 (Windows)" `
  --notes "Windows x64 installer and portable build with native libmpv playback."
```

### Important Notes to Include in Release Notes

- **Windows SmartScreen (unsigned build):** Free releases do not use a paid Windows Authenticode certificate. On first launch, Windows SmartScreen may show *"Windows protected your PC"* — users click **More info → Run anyway**, and can verify the download against `SHA256SUMS.txt` with `certutil -hashfile SyncVoice_0.1.0_x64-setup.exe SHA256`.
- **Server wake-up time:** SyncVoice connects to the shared public Render broker (`https://syncvoice-server.onrender.com`) automatically. If the free server has been idle, the first room creation/join may take about a minute while the app retries automatically with a countdown.
- **Third-party licenses (`libmpv`):** The bundled `libmpv-2.dll` (`shinchiro/mpv-winbuild-cmake`) includes GPLv2+/GPLv3+ components. Keep `THIRD_PARTY_NOTICES.txt` included with every distributed build and honor GPL source-availability obligations when publishing publicly.

---

## 2. Android APK Release (Next Step, When Ready)

No Google Play developer account (\$25) is required. Upload the signed release APK to the **same GitHub Release** (or a new release tag).

### Step A — Create a free local signing keystore (one-time)

Generate a private release keystore locally using the bundled JDK (`keytool`), outside the repository (never commit it):

```powershell
.tools\jdk\jdk-21.0.12.1+1\bin\keytool.exe -genkeypair -v `
  -keystore "$HOME\syncvoice-release.jks" `
  -alias syncvoice `
  -keyalg RSA -keysize 2048 -validity 10000
```

Back up `syncvoice-release.jks` and its passwords safely. Keeping the same signing key allows users to install future APK updates over existing installs without losing local preferences.

### Step B — Enable release native `libmpv` and signing for Android

When you are ready to cut the Android release APK:

1. Enable native `libmpv` in release Android builds (removing the `debug_assertions` gate in `frontend/src-tauri/src/native_player.rs`, `frontend/src-tauri/src/android_surface.rs`, and `frontend/src-tauri/src/mpv_probe.rs`).
2. Update `frontend/scripts/configure-android.mjs` to include `.tools/libmpv-android-20260811/lib` in the Gradle `release` `jniLibs` sourceSet and configure Gradle `signingConfigs.release` from a gitignored local `keystore.properties` file or environment variables.
3. Build the ARM64 release APK (`tauri android build --target aarch64 --apk --ci --features custom-protocol,native-probe`), verify its signature with `apksigner verify --verbose`, and test on a physical ARM64 phone.
4. Upload `SyncVoice_<version>_arm64-v8a.apk` (and update `SHA256SUMS.txt`) on the GitHub Release.

### Step C — Easy Free Updates for Android Users

- Users tap the `.apk` link on GitHub Releases and allow **"Install unknown apps"** for their browser once.
- For automatic free update checks without Google Play, users can install **[Obtainium](https://github.com/ImranR98/Obtainium)** and add your GitHub repository URL — Obtainium watches GitHub Releases directly and notifies users when a new APK is published.
