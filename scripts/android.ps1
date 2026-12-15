param([ValidateSet('init','install','build','dev','check','devices','info')][string]$Action = 'info', [switch]$AcceptLicenses, [switch]$MpvProbe, [string]$DevHost, [string]$Device, [ValidateSet('aarch64','x86_64')][string]$Target='aarch64')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$jdk = Join-Path $projectRoot '.tools/jdk/jdk-21.0.12.1+1'
$sdk = Join-Path $projectRoot '.tools/android-sdk'
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:NDK_HOME = Join-Path $sdk 'ndk/30.0.16248370'
$env:GRADLE_USER_HOME = Join-Path $projectRoot '.tools/gradle'
$env:ANDROID_USER_HOME = Join-Path $projectRoot '.tools/android-user'
$env:ORG_GRADLE_PROJECT_syncvoiceMpvProbe = if ($MpvProbe) { 'true' } else { 'false' }
$nativeFeatures = if ($MpvProbe) { 'custom-protocol,native-probe' } else { 'custom-protocol' }
if ($MpvProbe -and $Target -ne 'aarch64') { throw 'The pinned libmpv probe supports ARM64 only. Use an x86_64 UI build without -MpvProbe for the emulator.' }
if ($MpvProbe -and -not (Test-Path (Join-Path $projectRoot '.tools/libmpv-android-20260811/lib/arm64-v8a/libmpv.so'))) { throw 'Run scripts/prepare-libmpv.mjs android before enabling the native probe.' }
if (Test-Path (Join-Path $jdk 'bin/java.exe')) { $env:JAVA_HOME = $jdk }
elseif ($Action -ne 'init') { throw 'Run prepare-phase2-tools.mjs and extract the pinned JDK into .tools/jdk first.' }
$env:PATH = (Join-Path $env:JAVA_HOME 'bin') + ';' + (Join-Path $sdk 'platform-tools') + ';' + $env:PATH
$manager = Join-Path $sdk 'cmdline-tools/15859902/cmdline-tools/bin/sdkmanager.bat'
Push-Location (Join-Path $projectRoot 'frontend')
try {
  switch ($Action) {
    init { & npx.cmd tauri android init --ci --skip-targets-install; if ($LASTEXITCODE) { throw 'Android init failed' }; & node scripts/configure-android.mjs }
    install {
      # Windows PowerShell treats native stderr warnings as errors under Stop.
      # Preserve the native exit code; sdkmanager emits a deprecation warning even on success.
      $ErrorActionPreference = 'Continue'
      if ($AcceptLicenses) { (1..100 | ForEach-Object { 'y' }) | & $manager "--sdk_root=$sdk" --licenses *> (Join-Path $projectRoot '.tools/sdk-license-install.log'); if ($LASTEXITCODE) { throw 'SDK license acceptance failed' } }
      & $manager "--sdk_root=$sdk" 'platform-tools' 'platforms;android-36' 'build-tools;36.0.0'
      $ErrorActionPreference = 'Stop'
    }
    build { & node scripts/configure-android.mjs; if ($LASTEXITCODE) { throw 'Android configuration failed' }; & npx.cmd tauri android build --debug --target $Target --apk --ci --features $nativeFeatures }
    dev {
      $devArgs = @((Join-Path $projectRoot 'scripts/start.mjs'), 'android', '--mode=lan')
      if ($DevHost) { $devArgs += "--host=$DevHost" }
      if ($Device) { $devArgs += "--device=$Device" }
      if ($MpvProbe) { $devArgs += '--native' }
      & node @devArgs
    }
    check { & cargo clippy --manifest-path src-tauri/Cargo.toml --target "$Target-linux-android" --all-targets --features $nativeFeatures --locked -- -D warnings }
    devices { & (Join-Path $sdk 'platform-tools/adb.exe') devices -l }
    info { & java -version; & $manager "--sdk_root=$sdk" --list_installed }
  }
  if ($LASTEXITCODE) { throw "Android $Action failed with exit $LASTEXITCODE" }
} finally { Pop-Location }
