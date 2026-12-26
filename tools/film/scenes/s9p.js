// The pages: the four roads with every castle on them; the title's list, and the line about a friend.
const { writeFileSync, mkdirSync, rmSync } = await import("node:fs"); const { execFileSync } = await import("node:child_process");
const press = (d) => S((d) => { const b = document.querySelector(`.front [data-do="${d}"]`); b?.click(); return !!b; }, d);
const D = join(out, "pages"); rmSync(D, { recursive: true, force: true }); mkdirSync(D, { recursive: true });
const E2 = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const put = (s, x, y) => S(([s, x, y]) => { const f = document.querySelector(".front"); f.style.transformOrigin = `${x}px ${y}px`; f.style.transform = `scale(${s})`; }, [s, x, y]);
let n = 0; const frame = async (name) => { writeFileSync(`${D}/${name}-${String(n++).padStart(3, "0")}.jpg`, await page.screenshot({ type: "jpeg", quality: 95, timeout: 300000 })); };
const made = (name) => { execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", `${D}/${name}-%03d.jpg`, "-vf", "format=yuv420p", "-c:v", "libx264", "-crf", "15", "-preset", "veryfast", "-r", "30", "-video_track_timescale", "15360", join(out, `${name}.mp4`)]); say(name, n, "frames"); n = 0; };
await sleep(1500);
const line = await S(() => { const r = document.querySelector('.front [data-do="online"]').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); say(JSON.stringify(line));
const day = await S(() => { const r = document.querySelector('.front [data-do="today"]').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }); say(JSON.stringify(day));
// The friend's line: a little closer to it, and a red pencil goes under it. (The title's own engraving comes after a while: wait for it.)
await sleep(26000); await page.addStyleTag({ content: ".back-btn,[data-do=back],[data-do=title]{visibility:hidden}" });
await S(([x, y, w, h]) => { const f = document.querySelector(".front"), u = document.createElement("div"); u.id = "pencil"; u.style.cssText = `position:absolute;left:${x - 8}px;top:${y + h - 1}px;width:${w + 16}px;height:4px;background:#b3202c;border-radius:2px;transform-origin:0 50%;transform:scaleX(0) rotate(-0.25deg);z-index:9`; f.append(u); }, line);
for (let k = 0; k < 40; k++) { const e = E2(k / 34); await put(1 + 0.45 * e, 2, 1080); await S((s) => { document.getElementById("pencil").style.transform = `scaleX(${s}) rotate(-0.25deg)`; }, E2((k - 12) / 13)); await frame("p-friend"); }
made("p-friend");
await S(() => document.getElementById("pencil").remove()); await put(1, 0, 0);
await press("road"); await sleep(1500);
for (const [sheet, len] of [[0, 15], [1, 11], [2, 10], [3, 11]]) { await S((k) => document.querySelectorAll('.front [data-do="sheet"]')[k].click(), sheet); await sleep(1100); for (let k = 0; k < len; k++) { await put(1.03 + 0.0035 * (n), 960, 560); await frame("p-road"); } }
made("p-road");
