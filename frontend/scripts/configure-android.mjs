// Run only after `tauri android init` succeeds; never invent an unbuilt Gradle project.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const manifest = fileURLToPath(new URL("../src-tauri/gen/android/app/src/main/AndroidManifest.xml", import.meta.url));
if (!existsSync(manifest)) throw new Error("Android project is absent. Install the documented SDK/NDK/JDK and run npm run android:init.");
let xml = readFileSync(manifest, "utf8");
// Follow the user's Auto-rotate preference and allow all four device poses.
xml = xml.replace(/<activity\b([^>]*)>/g, (match, attributes) => {
  if (!attributes.includes('android:name=".MainActivity"')) return match;
  return attributes.includes('android:screenOrientation=')
    ? match.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="fullUser"')
    : `<activity${attributes} android:screenOrientation="fullUser">`;
});
for (const permission of ["INTERNET", "RECORD_AUDIO", "MODIFY_AUDIO_SETTINGS"]) {
  if (!xml.includes(`android.permission.${permission}`)) xml = xml.replace("</manifest>", `    <uses-permission android:name="android.permission.${permission}" />\n</manifest>`);
}
if (!xml.includes("android.hardware.microphone")) xml = xml.replace("</manifest>", '    <uses-feature android:name="android.hardware.microphone" android:required="false" />\n</manifest>');
for (const permission of ["FOREGROUND_SERVICE", "FOREGROUND_SERVICE_SPECIAL_USE"]) {
  if (!xml.includes(`android.permission.${permission}`)) xml = xml.replace("</manifest>", `    <uses-permission android:name="android.permission.${permission}" />\n</manifest>`);
}
if (!xml.includes('android:name=".RoomPresenceService"')) xml = xml.replace('</application>', '    <service android:name=".RoomPresenceService" android:exported="false" android:foregroundServiceType="specialUse"><property android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE" android:value="Maintains an active watch-room session and promptly releases membership when the user removes SyncVoice from Recents." /></service>\n    </application>');
// LAN brokers may deliberately use HTTP. CSP restricts executable content to bundled assets.
xml = xml.replace(/<application\b([^>]*)>/, (match, attributes) => attributes.includes("android:usesCleartextTraffic")
  ? match.replace(/android:usesCleartextTraffic="[^"]*"/, 'android:usesCleartextTraffic="true"')
  : `<application${attributes} android:usesCleartextTraffic="true">`);
writeFileSync(manifest, xml);
const gradle = fileURLToPath(new URL("../src-tauri/gen/android/app/build.gradle.kts", import.meta.url));
let build = readFileSync(gradle, "utf8").replace(/compileSdk\s*=\s*\d+/, "compileSdk = 36").replace(/targetSdk\s*=\s*\d+/, "targetSdk = 36");
if (/ndkVersion\s*=/.test(build)) build = build.replace(/ndkVersion\s*=\s*"[^"]+"/, 'ndkVersion = "30.0.16248370"');
else build = build.replace(/android\s*\{/, 'android {\n    ndkVersion = "30.0.16248370"');
if (!build.includes('syncvoiceMpvProbe')) build = build.replace(/android\s*\{/, `android {
    // Opt-in local probe libraries never enter normal or release builds.
    if (providers.gradleProperty("syncvoiceMpvProbe").orNull == "true") {
        sourceSets.getByName("debug").jniLibs.srcDir("../../../../../.tools/libmpv-android-20260811/lib")
    }`);
writeFileSync(gradle, build);
for (const source of ["MainActivity.kt", "RoomPresenceService.kt"]) {
  const contents = readFileSync(new URL(`../src-tauri/android/${source}`, import.meta.url));
  writeFileSync(new URL(`../src-tauri/gen/android/app/src/main/java/app/syncvoice/player/${source}`, import.meta.url), contents);
}
const wrapper = fileURLToPath(new URL("../src-tauri/gen/android/gradle/wrapper/gradle-wrapper.properties", import.meta.url));
let properties = readFileSync(wrapper, "utf8");
const checksum = "9c0f7faeeb306cb14e4279a3e084ca6b596894089a0638e68a07c945a32c9e14";
properties = properties.replace(/^distributionSha256Sum=.*\r?\n?/m, "").trimEnd() + `\ndistributionSha256Sum=${checksum}\n`;
writeFileSync(wrapper, properties);
console.log("Android manifest configured: internet, optional microphone, audio settings and LAN HTTP. Runtime permission/device checks remain required.");
