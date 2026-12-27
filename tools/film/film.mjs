// node tools/film/film.mjs tools/film/scenes/NAME.js [key=value ...]: films a scene of the trailer from the game itself, in a headless browser
// with software rendering, one encoded file a clip (tools/film/.film/out/CLIP.mp4, 30 frames a second). See README.md beside this file.
// page=battle (default): a real battle by its address hash (hash=siege=toll, versus=knight ...), its clock stopped: go(ticks) moves it. page=front: the title page.
// w=1920 h=1080 the picture's size; quality=high; preview=8 only stills of every eighth frame (at w=1280 h=720 they come quickly); only=clip,clip; march=all: every siege won; blood=1; limit=seconds.
// In a scene (an async body, after lib.js): page, S(fn, arg) runs in the page, go(n, each=2) advances n ticks,
//   film(name, { frames, ticks (2 is life, 1 half as fast, or a function of the frame), pose(t, k, n) => camera, at: { frame: fn }, step, hud: true for the page as the player sees it }),
//   still(name, pose, width) one picture from a free camera, look(name) one of the whole page, say(...) prints, sleep(ms), mood("winter") changes the light.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { calm } from "./calm.mjs";
import { spawn } from "node:child_process";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, "../.."), D = join(HERE, ".film");
process.env.CHROMIUM_LAVAPIPE_THREADS ??= "2"; // (In Claude's container the browser draws with one thread unless told: two are twice as fast.)
const root = ROOT, script = readFileSync(join(HERE, "lib.js"), "utf8") + readFileSync(resolve(process.argv[2]), "utf8");
const arg = (k, d) => process.argv.slice(3).find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const kind = arg("page", "battle"), hash = arg("hash", "siege=toll"), quality = arg("quality", "high"), w = Number(arg("w", "1280")), h = Number(arg("h", "720")), touch = arg("touch", "") === "1";
const out = resolve(root, arg("out", "tools/film/.film/out"));
mkdirSync(out, { recursive: true });
const t0 = Date.now(), at = () => `${((Date.now() - t0) / 1000).toFixed(0)}s`;
// The page is built once for each state of the working copy and served from there: a development server takes 600 MB more.
const git = (...a) => execFileSync("git", a, { cwd: root, maxBuffer: 1 << 28 }).toString();
const loose = git("ls-files", "--others", "--exclude-standard", "apps", "packages").split("\n").filter((f) => f && !f.startsWith("shots"));
const state = createHash("sha1").update(git("rev-parse", "HEAD") + git("diff", "HEAD", "--", "apps", "packages")).update(loose.map((f) => f + readFileSync(join(root, f), "utf8")).join("")).digest("hex").slice(0, 12);
const DISTS = "/tmp/look-dist", name = root.replace(/\W+/g, "-").slice(1), dist = join(DISTS, `${name}-${state}`);
if (!existsSync(join(dist, "index.html"))) {
  mkdirSync(DISTS, { recursive: true });
  for (const d of readdirSync(DISTS)) if (d.startsWith(`${name}-`) && Date.now() - statSync(join(DISTS, d)).mtimeMs > 3600e3) rmSync(join(DISTS, d), { recursive: true, force: true });
  const part = `${dist}.${process.pid}`;
  const conf = join(root, "node_modules/.scratch-look.config.mjs");
  mkdirSync(join(root, "node_modules"), { recursive: true });
  writeFileSync(conf, `import base from "../apps/game/vite.config.ts";\nconst b = typeof base === "function" ? await base({ mode: "production", command: "build" }) : base;\nexport default { ...b, build: { ...b.build, minify: false, reportCompressedSize: false, rollupOptions: { ...(b.build?.rollupOptions ?? {}), input: { index: ${JSON.stringify(join(root, "apps/game/index.html"))}, "render-test": ${JSON.stringify(join(root, "apps/game/render-test.html"))} } } } };\n`);
  const r = spawnSync(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "build", "apps/game", "--config", conf, "--outDir", part, "--emptyOutDir", "--logLevel", "error"], { cwd: root, encoding: "utf8" });
  if (r.status !== 0) { console.log(`look: the build failed\n${(r.stderr || r.stdout || "").slice(0, 3000)}`); process.exit(1); }
  try { renameSync(part, dist); } catch { rmSync(part, { recursive: true, force: true }); }
  console.log(`built ${at()}`);
}
const KIND = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer((q, s) => { const p = join(dist, decodeURIComponent(new URL(q.url, "http://x").pathname)); try { const d = readFileSync(p.endsWith("/") ? p + "index.html" : p); s.writeHead(200, { "content-type": KIND[extname(p)] ?? "application/octet-stream" }); s.end(d); } catch { s.writeHead(404); s.end(); } });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const PORT = server.address().port;
const bye = async (code) => { try { await browser?.close(); } catch {} process.exit(code); };
let browser = null;
const kill = setTimeout(() => (console.log(`look: gave up after ${at()}`), bye(2)), Number(arg("limit", "540")) * 1000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--js-flags=--max-old-space-size=1100"] });
const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
await ctx.addInitScript((q) => { try { localStorage.setItem("keepfall.quality", q); localStorage.setItem("keepfall.qualityChosen", "1"); } catch {} }, quality);
const known = {};
if (arg("march", "") === "all") known["keepfall.march"] = JSON.stringify(Object.fromEntries(["toll","ford","powder","gate","brothers","winter","quoin","keepfall","timber","ninepins","chandler","meadow","ember","patience","bucket","stones","pay","seat","logs","cairn","knock","boulder","tall"].map((id, i) => [id, { won: true, seals: [true, i % 3 !== 1, i % 4 !== 2], best: 4200 + i * 371, shots: 6 + (i * 5) % 9, tries: 1 + (i % 2) }])));
known["keepfall.blood"] = arg("blood", "1");
await ctx.addInitScript((k) => { try { for (const q in k) localStorage.setItem(q, k[q]); } catch {} }, known);
// One page loads at a time: it is what costs most, in memory and in time.
const LOAD = "/tmp/film-loading";
let mine = false;
await ctx.addInitScript(() => { const iv = setInterval(() => { const s = window.__sandbox; if (window.__held) { clearInterval(iv); return; } try { s?.advance?.(1 / 60); } catch {} }, 250); });
const loadAlone = async () => {
  for (;;) {
    try { mkdirSync(LOAD); writeFileSync(join(LOAD, "pid"), String(process.pid)); mine = true; return; } catch {}
    let gone = false;
    try { const pid = Number(readFileSync(join(LOAD, "pid"), "utf8")); try { process.kill(pid, 0); } catch { gone = true; } } catch { try { gone = Date.now() - statSync(LOAD).mtimeMs > 5000; } catch {} }
    if (gone) { try { renameSync(LOAD, `${LOAD}.${process.pid}`); rmSync(`${LOAD}.${process.pid}`, { recursive: true, force: true }); } catch {} continue; }
    await sleep(200);
  }
};
const loaded = () => { if (mine) { mine = false; rmSync(LOAD, { recursive: true, force: true }); } };
process.on("exit", loaded);
await loadAlone();
const page = await ctx.newPage();
await calm(ctx, page);
page.on("pageerror", (e) => console.log("PAGE ERROR " + String(e.stack || e).slice(0, 900)));
page.on("console", (m) => { if (m.type() === "error" && !/ERR_FAILED|ERR_TUNNEL/.test(m.text())) console.log("CONSOLE " + m.text().slice(0, 700)); if (m.type() === "warning" && /THREE|TSL/.test(m.text())) console.log("WARN " + m.text().slice(0, 300)); });
const say = (...a) => console.log(...a);
const S = (f, a) => page.evaluate(f, a);
let go = async () => {}, still = null, mood = null;
try {
  if (kind === "test") {
    await page.goto(`http://127.0.0.1:${PORT}/render-test.html?quality=${quality}&shot=1&dt=0.0167${arg("scene", "") ? "&scene=" + arg("scene", "") : ""}${arg("query", "") ? "&" + arg("query", "") : ""}#webgl`, { waitUntil: "commit" });
    await page.waitForFunction(() => window.__test?.state?.frames > 2, null, { polling: 300 });
  } else {
    await page.goto(`http://127.0.0.1:${PORT}/index.html#${kind === "front" ? "" : hash + "-"}webgl${touch ? "-touch" : ""}`, { waitUntil: "commit" });
    await page.waitForFunction((front) => window.__sandbox && window.__sandbox.frames > 2 && (front || window.__sandbox.match || window.__sandbox.mode === "practice") && !document.body.classList.contains("unlit"), kind === "front", { polling: 300 });
  }
  await S((test) => {
    window.__held = true;
    const R = test ? window.__test.r : window.__sandbox.renderer, sb = window.__sandbox, nap = (ms) => new Promise((r) => setTimeout(r, ms));
    const real = R.render.bind(R), st = R.still.bind(R), P = R.post, draw = P.render.bind(P);
    let on = false, held = !test;
    R.render = (dt) => { if (!held) real(dt); };
    P.render = (...a) => { if (on) return draw(...a); };
    window.__R = R;
    // (Full resolution always: the page would draw fewer pixels to keep its speed.)
    { const full = P.setScale.bind(P); full(1); P.setScale = () => full(1); Object.defineProperty(R, "renderScale", { get: () => 1, set: () => {}, configurable: true }); }
    window.__go = async (n, each) => {
      for (let left = n; left > 0; left -= each) {
        const k = Math.min(each, left);
        if (sb?.match) { const to = sb.match.tick + k; sb.advance((k + 0.03) / 60); for (let w = 0; w < 60 && sb.match.tick < to; w++) await nap(6); }
        else if (sb) { sb.advance((k + 0.03) / 60); await nap(12); }
        real(k / 60);
      }
    };
    window.__still = (pose, px) => new Promise((res, rej) => requestAnimationFrame(() => { try { held = true; on = true; let v = ""; R.setCamera({ mode: "free", snap: true, ...pose }); real(0); st(px, (c) => (v = c.toDataURL("image/jpeg", 0.92))); on = false; res(v); } catch (e) { on = false; rej(e); } }));
    window.__snap = (pose, q) => new Promise((res, rej) => requestAnimationFrame(() => { try { held = true; on = true; if (pose) R.setCamera({ mode: "free", snap: true, ...pose }); R.renderScale = 1; P.setScale(1); const marks = [R.marker, R.blastRing, R.mortarAim.root, R.effects.root.getObjectByName("aim-arc"), R.effects.root.getObjectByName("ghost-trail")].filter(Boolean), was = marks.map((o) => o.visible); for (const o of marks) o.visible = false; real(0); const v = R.canvas.toDataURL("image/jpeg", q); marks.forEach((o, i) => (o.visible = was[i])); on = false; res(v); } catch (e) { on = false; rej(e); } }));
    window.__draw = (yes) => { on = yes; held = !yes; };
    if (sb?.advance && !test) sb.advance(1 / 60);
  }, kind === "test");
  go = (n, each = 2) => S(([n, e]) => window.__go(n, e), [n, each]);
  still = async (name, pose, width = 960) => { const v = await S(([p, x]) => window.__still(p, x), [pose, Math.round((width * h) / w)]); writeFileSync(join(out, `${name}.jpg`), Buffer.from(v.split(",")[1], "base64")); say(`${name}.jpg ${at()}`); };
  const look = async (name) => { await S(() => window.__draw(true)); const f = await S(() => window.__sandbox?.frames ?? window.__test.state.frames); await page.waitForFunction((f) => (window.__sandbox?.frames ?? window.__test.state.frames) > f + 1, f, { polling: 100 }); await page.screenshot({ path: join(out, `${name}.jpg`), type: "jpeg", quality: 90, timeout: 300000 }); await S(() => window.__draw(false)); say(`${name}.jpg ${at()}`); };
  mood = (m) => S((m) => window.__R.setMood(m, 0), m);
  // film(name, { secs, ticks (simulation steps a frame: 2 is life, 1 half as fast), pose: (t, k) => ({x,y,z,tx,ty,tz,fov}), at: { 12: async () => {...} } what to do before that frame, hud: true for the page as the player sees it }): one encoded file, 30 frames a second.
  const preview = Number(arg("preview", "0")), only = arg("only", "").split(",").filter(Boolean), sheets = {};
  const film = async (name, o) => {
    const n = Math.round(o.frames ?? o.secs * 30), tmp = join(out, `${name}.part.mp4`), t1 = Date.now(), skip = only.length > 0 && !only.includes(name);
    const ff = preview || skip ? null : spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", "30", "-i", "-", "-vf", "format=yuv420p", "-c:v", "libx264", "-crf", "15", "-preset", "veryfast", "-r", "30", "-video_track_timescale", "15360", tmp], { stdio: ["pipe", "inherit", "inherit"] });
    const over = new Promise((r) => ff ? ff.on("exit", r) : r(0));
    let bytes = Buffer.alloc(0), last = null;
    for (let k = 0; k < n; k++) {
      if (o.at?.[k]) await o.at[k](k);
      const ticks = typeof o.ticks === "function" ? o.ticks(k / 30, k) : o.ticks ?? 2;
      if (o.step) await o.step(k / 30, k);
      if (ticks > 0) await go(ticks, ticks);
      // (A clip that is not going to show what it is for is given up, and nothing is kept of it.)
      if (o.quit && (await o.quit(k))) { if (ff) { ff.stdin.end(); await over; rmSync(tmp, { force: true }); } say(`${name}: given up at ${k}, ${at()}`); return false; }
      if (skip || (preview && k % preview && k !== n - 1)) continue;
      if (o.hud) {
        // (Drawn only for the picture: nothing between two of them is.)
        await S(() => new Promise((res) => { window.__draw(true); const f = window.__sandbox.frames, wait = () => (window.__sandbox.frames > f ? res() : requestAnimationFrame(wait)); wait(); }));
        bytes = await page.screenshot({ type: "jpeg", quality: 92, timeout: 300000 });
        await S(() => window.__draw(false));
      } else {
        last = await o.pose(k / 30, k, n, last);
        const v = await S(([p, q]) => window.__snap(p, q), [last, 0.92]);
        bytes = Buffer.from(v.split(",")[1], "base64");
      }
      if (preview) { const f = join(out, `pv-${name}-${String(k).padStart(4, "0")}.jpg`); writeFileSync(f, bytes); (sheets[name] ??= []).push(f); }
      else if (!ff.stdin.write(bytes)) await new Promise((r) => ff.stdin.once("drain", r));
      if (!preview && (k === 0 || k === n - 1 || k % 60 === 0)) { writeFileSync(join(out, `${name}-${String(k).padStart(4, "0")}.jpg`), bytes); say(`${name} ${k}/${n} ${((Date.now() - t1) / 1000 / (k + 1)).toFixed(2)} s a frame, ${at()}`); }
    }
    if (preview || skip) { say(`${name}: ${skip ? "passed over" : `${sheets[name].length} previews`} of ${n}, ${at()}`); return; }
    ff.stdin.end();
    const code = await over;
    if (code === 0) renameSync(tmp, join(out, `${name}.mp4`));
    say(`${name}: ffmpeg ${code}, ${n} frames, ${((Date.now() - t1) / 1000 / n).toFixed(2)} s a frame`);
  };
  const info = () => S(() => { const i = window.__R.renderer.info; return JSON.stringify({ calls: i.render.drawCalls ?? i.render.calls, triangles: i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries }); });
  loaded();
  say(`open ${at()}`);
  const F = Object.getPrototypeOf(async function () {}).constructor;
  await new F("page", "S", "go", "still", "look", "say", "sleep", "mood", "info", "ctx", "film", script)(page, S, go, still, look, say, sleep, mood, info, ctx, film);
  say(`done ${at()}`);
  clearTimeout(kill);
  await bye(0);
} catch (e) {
  console.log("look failed: " + String(e.stack || e).slice(0, 1200));
  await bye(1);
}
