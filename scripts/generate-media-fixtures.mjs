import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createHash } from "node:crypto";
const root = fileURLToPath(new URL("../", import.meta.url));
const directory = join(root, "test-artifacts/phase2/fixtures");
mkdirSync(directory, { recursive: true });
function run(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", windowsHide: true });
  if (result.status !== 0) throw new Error(result.stderr || `${command} failed`);
  return result.stdout;
}
function fixture(name, args) {
  const destination = join(directory, name);
  if (!existsSync(destination)) run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-n", ...args, destination]);
  return destination;
}
const baseline = join(root, "test-artifacts/phase1/synthetic-720p.mp4");
const mp4 = fixture("h264-aac.mp4", ["-i", baseline, "-t", "10", "-c", "copy", "-movflags", "+faststart"]);
fixture("h264-multiaudio-ass.mkv", ["-i", mp4, "-f", "lavfi", "-i", "sine=frequency=660:sample_rate=48000", "-i", join(directory,"styled.ass"), "-i", join(directory,"dialogue.srt"), "-map", "0:v", "-map", "0:a", "-map", "1:a", "-map", "2:s", "-map", "3:s", "-t", "10", "-c:v", "copy", "-c:a", "aac", "-c:s:0", "ass", "-c:s:1", "srt", "-metadata:s:a:0", "language=jpn", "-metadata:s:a:1", "language=eng", "-attach", join(root,"frontend/public/jassub/default.woff2"), "-metadata:s:t", "mimetype=font/woff2"]);
fixture("hevc10-aac.mkv", ["-i", mp4, "-t", "10", "-c:v", "libx265", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le", "-x265-params", "pools=2:log-level=error", "-c:a", "copy"]);
const manifest = ["h264-aac.mp4", "h264-multiaudio-ass.mkv", "hevc10-aac.mkv"].map((name) => {
  const path = join(directory,name), data = readFileSync(path);
  return { name, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex"), metadata: JSON.parse(run("ffprobe", ["-v", "quiet", "-show_streams", "-show_format", "-of", "json", path])) };
});
writeFileSync(join(directory,"manifest.json"),JSON.stringify(manifest,null,2));
console.log(manifest.map(({name,bytes,sha256})=>({name,bytes,sha256})));
