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

## 2. Android APK Release (ARM64, Ready Now)

No Google Play developer account (\$25) is required. Upload the signed release APK to the **same GitHub Release** (or a new release tag).

### Step A — Create a free local signing keystore (one-time)

Generate a private release keystore locally using the bundled JDK (`keytool`), outside the repository (never commit it):

```powershell
New-Item -ItemType Directory -Force "$HOME\.syncvoice-keys" | Out-Null
.tools\jdk\jdk-21.0.12.1+1\bin\keytool.exe -genkeypair -v `
  -keystore "$HOME\.syncvoice-keys\syncvoice-release.jks" `
  -storetype PKCS12 `
  -alias syncvoice `
  -keyalg RSA -keysize 2048 -validity 10000
```

Create `$HOME\.syncvoice-keys\keystore.properties` (outside Git) with:

```properties
storeFile=C:/Users/<YOU>/.syncvoice-keys/syncvoice-release.jks
storePassword=<YOUR_PASSWORD>
keyAlias=syncvoice
keyPassword=<YOUR_PASSWORD>
```

*(Alternatively pass `SYNCVOICE_KEYSTORE_PATH`, `SYNCVOICE_KEYSTORE_PASSWORD`, `SYNCVOICE_KEY_ALIAS`, and `SYNCVOICE_KEY_PASSWORD` as environment variables.)*

Back up `syncvoice-release.jks` and `keystore.properties` safely. Keeping the same signing key allows users to install future APK updates over existing installs without losing local preferences.

### Step B — Build and verify the signed ARM64 release APK

With `.tools/libmpv-android-20260811/lib/arm64-v8a/` prepared (`node scripts/prepare-libmpv.mjs android`), run from the repository root:

```powershell
rtk proxy node scripts/build-android-release.mjs
```

Or from `frontend/`:

```powershell
rtk proxy npm run release:android
```

The script automatically configures Android release signing and ProGuard JNI keep rules, cleans stale non-ARM64 `jniLibs`, builds the ARM64 release APK with embedded `libmpv`, verifies its APK Signature Scheme v2 signature with `apksigner`, verifies all 10 ARM64 `.so` libraries, and writes outputs to:

- `release-artifacts/android/v<version>/SyncVoice_<version>_arm64-v8a.apk`
- `release-artifacts/android/v<version>/SHA256SUMS.txt`
- `release-artifacts/v<version>/SHA256SUMS.txt` (combined Windows + Android checksums when Windows artifacts exist)

### Step C — Upload to GitHub Releases & Easy Free Updates for Android Users

- Upload `SyncVoice_<version>_arm64-v8a.apk` (and the updated combined `SHA256SUMS.txt`) to your GitHub Release (`https://github.com/m-awais-khan/SyncVoice/releases`).
- Users tap the `.apk` link on GitHub Releases and allow **"Install unknown apps"** for their browser once.
- For automatic free update checks without Google Play, users can install **[Obtainium](https://github.com/ImranR98/Obtainium)** and add `https://github.com/m-awais-khan/SyncVoice` — Obtainium watches GitHub Releases directly and notifies users when a new APK is published.
