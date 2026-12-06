// Stills of "reading the fight" (the quality pass, E2): notes by tone with a trail, the under fire pulse, the hit mark,
// the reticle per gun and the key hints, on a Versus AI match. CSS animations are held at their first frame so a slow
// software renderer catches them at their peak.
// Usage: PORT=5520 OUT=/some/dir node tools/reading-shots.mjs [width] [height] [scale]
import { createServer } from "vite";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = fileURLToPath(new URL("../apps/game", import.meta.url));
const out = process.env.OUT ?? fileURLToPath(new URL("./.shots/", import.meta.url));
mkdirSync(out, { recursive: true });
const [w = 1100, h = 810, scale = 1] = process.argv.slice(2).map(Number);
const port = Number(process.env.PORT ?? 5520);
const tag = `${w}x${h}${scale > 1 ? `@${scale}x` : ""}`;
const server = await createServer({ root, configFile: `${root}/vite.config.ts`, server: { port, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
page.setDefaultTimeout(600000);
// The page's own clock and timers can be slowed (not the worker's: the match is held by hand below).
await page.addInitScript(() => {
  window.__slow = 1;
  const st = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...a) => st(fn, (ms ?? 0) * window.__slow, ...a);
  const pn = performance.now.bind(performance);
  let real = pn(), virt = real;
  performance.now = () => {
    const r = pn();
    virt += (r - real) / window.__slow;
    real = r;
    return virt;
  };
});
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
const shot = (name, clip) => page.screenshot({ path: `${out}/${name}-${tag}.png`, ...(clip ? { clip } : {}) });
const mid = { x: Math.round(w / 2) - 60, y: Math.round(h / 2) - 60, width: 120, height: 120 };
try {
  for (let i = 0; i < 3; i++) {
    try {
      await page.goto(`http://127.0.0.1:${port}/index.html#versus=knight-webgl-low`, { waitUntil: "load" });
      // Hold the match from its first tick: it only moves when stepped here (software rendering cannot keep up with it).
      await page.waitForFunction(() => !!window.__sandbox, null, { timeout: 600000, polling: 200 });
      await page.evaluate(() => window.__sandbox.advance(0));
      await page.waitForSelector("#loading[hidden]", { state: "attached", timeout: 600000 });
      break;
    } catch (e) {
      if (i === 2) throw e;
    }
  }
  await page.evaluate(() => window.__sandbox.advance(1));
  await page.waitForFunction(() => (window.__sandbox.match?.tick ?? 0) > 30, null, { timeout: 600000, polling: 500 });
  await page.addStyleTag({ content: ".hitmark.on svg, .underfire.pulse, .trail-line { animation-play-state: paused !important; } #underfire { display: none; }" });
  const text = (id) => page.evaluate((i) => document.getElementById(i).textContent, id);
  // (e) key hints: the long gun, the mortar, the overview.
  await page.waitForTimeout(500);
  await shot("hints-long");
  await shot("hints-long-card", { x: 0, y: h - 170, width: 420, height: 170 });
  await page.keyboard.press("Digit2");
  await page.waitForTimeout(800);
  await shot("hints-mortar-card", { x: 0, y: h - 170, width: 420, height: 170 });
  await page.keyboard.press("Digit1");
  await page.waitForTimeout(300);
  // (e) the overview.
  await page.keyboard.press("Tab");
  await page.waitForTimeout(800);
  await shot("hints-overview");
  await shot("hints-overview-card", { x: 0, y: h - 170, width: 420, height: 170 });
  console.log("hints:", await page.evaluate(() => document.getElementById("keyhints").textContent));
  await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  // The rest holds the match still (P), so the slow renderer does not run it on.
  // (a) a bad note over two older lines (the page's timers slowed so the trail outlives the slow screenshot).
  await page.evaluate(() => (window.__slow = 40));
  await page.evaluate(() => {
    const s = window.__sandbox;
    s.note("The enemy is building a Powder Mill", 20000);
    s.note("Enemy chain shot silenced", 20000, "good");
    s.note("Your gate is under attack", 20000);
  });
  await shot("notes");
  console.log("note:", await text("note"), "| trail:", await page.evaluate(() => [...document.querySelectorAll("#note-trail div")].map((d) => d.className + ": " + d.textContent)));
  // (b) the under fire pulse at its peak (held at its first frame).
  await page.addStyleTag({ content: "#underfire { display: block !important; }" });
  await page.evaluate(() => window.__sandbox.underfire(false));
  await shot("underfire");
  await page.evaluate(() => window.__sandbox.underfire(true));
  await shot("underfire-strong");
  await page.addStyleTag({ content: "#underfire { display: none !important; }" });
  // The notes are put away for the close stills (a small page puts them near the middle).
  await page.addStyleTag({ content: "#note, #note-trail, #lock-hint { display: none !important; }" });
  // (c) the hit mark for stones, a man and a keep.
  for (const kind of ["stone", "man", "keep"]) {
    await page.evaluate((k) => window.__sandbox.hitmark(k), kind);
    await shot(`hitmark-${kind}`);
    await shot(`hitmark-${kind}-zoom`, mid);
  }
  await page.evaluate(() => (document.getElementById("hitmark").hidden = true));
  // (d) each reticle.
  for (const [cls, name] of [["r-long", "long"], ["r-chain", "chain"], ["r-swivel", "swivel"]]) {
    await page.evaluate((c) => {
      const r = document.getElementById("reticle");
      r.classList.remove("r-long", "r-chain", "r-swivel");
      r.classList.add(c);
    }, cls);
    await shot(`reticle-${name}-zoom`, mid);
    console.log(name, await page.evaluate(() => { const b = document.getElementById("reticle").getBoundingClientRect(); return `${b.x},${b.y}`; }));
  }
  await page.evaluate(() => {
    const r = document.getElementById("reticle");
    r.classList.remove("r-chain", "r-swivel");
    r.classList.add("r-long");
  });
} finally {
  if (errors.length) console.log("page errors:\n  " + errors.slice(0, 20).join("\n  "));
  await browser.close();
  await server.close();
}
