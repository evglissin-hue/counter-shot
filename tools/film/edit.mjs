// node edit.mjs [scene ...]: each scene's clips joined and its words laid over them, one file a scene; then all of them joined, and the sound put under.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, "../.."), D = join(HERE, ".film");
mkdirSync(join(D, "cut"), { recursive: true });
const { scenes } = JSON.parse(readFileSync(join(HERE, "edit.json"), "utf8")), asked = process.argv.slice(2);
const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { stdio: ["ignore", "inherit", "inherit"] });
const len = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", f]).toString().trim());
let at = 0;
const starts = {};
for (const s of scenes) {
  starts[s.id] = at / 30;
  const frames = s.clips.reduce((n, c) => n + (Array.isArray(c) ? c[2] - c[1] + (c[3] ?? 0) : len(`${D}/out/${c}.mp4`)), 0);
  at += frames;
  const out = `${D}/cut/${s.id}.mp4`;
  if (asked.length && !asked.includes(s.id) && existsSync(out)) continue;
  const names = s.clips.map((c) => (Array.isArray(c) ? c[0] : c)), args = names.flatMap((c) => ["-i", `${D}/out/${c}.mp4`]), f = [];
  s.clips.forEach((c, i) => f.push(Array.isArray(c) ? `[${i}:v]trim=start_frame=${c[1]}:end_frame=${c[2]},setpts=PTS-STARTPTS,fps=30${c[3] ? `,tpad=start=${c[3]}:start_mode=clone` : ""}${c[4] ? `,${c[4]}` : ""}[v${i}]` : `[${i}:v]setpts=PTS-STARTPTS,fps=30[v${i}]`));
  f.push(`${s.clips.map((_, i) => `[v${i}]`).join("")}concat=n=${s.clips.length}:v=1:a=0[j0]`);
  let v = "j0", n = 0;
  for (const [cap, a, b, slow] of s.caps ?? []) {
    args.push("-i", `${D}/caps/${cap}.png`);
    const k = names.length + n++, d = slow ?? 0.28;
    f.push(`[${k}:v]format=rgba,loop=loop=-1:size=1:start=0,fps=30,trim=duration=${(b - a).toFixed(3)},fade=t=in:st=0:d=${d}:alpha=1,fade=t=out:st=${(b - a - 0.3).toFixed(3)}:d=0.3:alpha=1,setpts=PTS-STARTPTS+${a}/TB[c${n}]`, `[${v}][c${n}]overlay=0:0:eof_action=pass[j${n}]`);
    v = `j${n}`;
  }
  const ends = [s.in ? `fade=t=in:st=0:d=${s.in}` : "", s.out ? `fade=t=out:st=${(frames / 30 - s.out).toFixed(3)}:d=${s.out}` : ""].filter(Boolean);
  f.push(`[${v}]${ends.length ? ends.join(",") + "," : ""}format=yuv420p[z]`);
  const part = `${D}/cut/${s.id}.part.mp4`;
  ff(...args, "-filter_complex", f.join(";"), "-map", "[z]", "-frames:v", String(frames), "-c:v", "libx264", "-crf", process.env.CRF ?? "23", "-preset", process.env.PRESET ?? "slow", "-r", "30", "-video_track_timescale", "15360", part);
  renameSync(part, out);
  console.log(s.id, "from", starts[s.id].toFixed(2), "s,", frames, "frames");
}
writeFileSync(`${D}/starts.json`, JSON.stringify({ ...starts, all: at / 30 }));
writeFileSync(`${D}/cut/list.txt`, scenes.map((s) => `file '${D}/cut/${s.id}.mp4'`).join("\n"));
ff("-f", "concat", "-safe", "0", "-i", `${D}/cut/list.txt`, "-c", "copy", `${D}/cut/picture.part.mp4`);
renameSync(`${D}/cut/picture.part.mp4`, `${D}/cut/picture.mp4`);
console.log("picture:", (at / 30).toFixed(2), "s");
