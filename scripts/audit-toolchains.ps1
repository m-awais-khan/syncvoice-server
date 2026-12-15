$ErrorActionPreference = 'Continue'
Write-Output 'SyncVoice toolchain audit (read-only)'
foreach ($name in @('rustc','cargo','rustup','node','npm','java','javac','adb','sdkmanager','cmake','ninja','ffmpeg')) {
  $command = Get-Command $name -ErrorAction SilentlyContinue
  if ($command) { Write-Output "$name : $($command.Source)" } else { Write-Output "$name : MISSING FROM PATH" }
}
rustc -Vv
cargo -V
rustup target list --installed
node -v
npm.cmd -v
java -version
javac -version
foreach ($name in @('JAVA_HOME','ANDROID_HOME','ANDROID_SDK_ROOT','NDK_HOME')) {
  Write-Output "$name = $([Environment]::GetEnvironmentVariable($name))"
}
$projectRoot = Split-Path $PSScriptRoot -Parent
$localJdk = Join-Path $projectRoot '.tools/jdk/jdk-21.0.12.1+1/bin/java.exe'
if (Test-Path -LiteralPath $localJdk) { Write-Output "Project-local Java: $localJdk"; & $localJdk -version }
$sdkCandidates = @((Join-Path $projectRoot '.tools/android-sdk'), $env:ANDROID_HOME, $env:ANDROID_SDK_ROOT, "$env:LOCALAPPDATA\Android\Sdk", "$env:USERPROFILE\AppData\Local\Android\Sdk", 'C:\Android\Sdk') | Where-Object { $_ } | Select-Object -Unique
foreach ($path in $sdkCandidates) {
  Write-Output "SDK candidate: $path exists=$(Test-Path -LiteralPath $path)"
  if (Test-Path -LiteralPath $path) {
    Get-ChildItem -LiteralPath $path | Select-Object -ExpandProperty FullName
    foreach ($component in @('ndk','platforms','build-tools','cmdline-tools')) {
      Get-ChildItem -LiteralPath (Join-Path $path $component) -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName
    }
    $adbPath = Join-Path $path 'platform-tools\adb.exe'
    if (Test-Path -LiteralPath $adbPath) { & $adbPath devices -l }
  }
}
foreach ($path in @('C:\Program Files\Android', 'C:\Program Files\Java', 'C:\Program Files\Eclipse Adoptium', 'C:\Program Files\Microsoft Visual Studio')) {
  Get-ChildItem -LiteralPath $path -ErrorAction SilentlyContinue | Select-Object -ExpandProperty FullName
}
$vswhere = 'C:\Program Files (x86)\Microsoft Visual Studio\Installer\vswhere.exe'
if (Test-Path -LiteralPath $vswhere) { & $vswhere -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath }
foreach ($path in @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F1E7E43A-7AA1-4A8F-9E72-55D47FAD37E2}', 'HKCU:\Software\Microsoft\EdgeUpdate\Clients\{F1E7E43A-7AA1-4A8F-9E72-55D47FAD37E2}')) {
  Get-ItemProperty -LiteralPath $path -ErrorAction SilentlyContinue | Select-Object name,pv
}
Get-ChildItem -LiteralPath 'C:\Program Files (x86)\Microsoft\EdgeWebView\Application' -Directory -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Name
exit 0
