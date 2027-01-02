// The audit's own tools (January 2, 2027; docs/audit.md): a page of the game in
// headless Chromium that says what is on it. What every audit script shares:
// a server, a browser, a page opened like a newcomer's (or with any store), and
// in the page `__audit`, which reads what somebody in front of it would: the
// words that can be seen now and how much of the screen they take, what can be
// clicked now, every sound as it starts (by the name of the method that made
// it), every key as it goes down. Everything is measured on the page as it is:
// nothing here changes the game.
//
// Drawing is the slow part without a graphics card (a frame a second); `quiet`
// leaves the world undrawn and everything else as it is, so the page runs at
// its own pace on the real clock and times measured on it are a player's.
import { createServer } from "vite";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const OUT = fileURLToPath(new URL("../.shots/audit/", import.meta.url));
mkdirSync(OUT, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const arg = (k, d) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;

/** The game's dev server and a browser. `close()` both. */
export async function start({ port = Number(process.env.PORT) || 5400, args = [] } = {}) {
  const root = `${ROOT}apps/game`;
  const server = await createServer({ root, configFile: `${root}/vite.config.ts`, server: { port, host: "127.0.0.1", hmr: false }, logLevel: "error" });
  await server.listen();
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio", ...args] });
  return { server, browser, port, close: async () => { await browser.close(); await server.close(); } };
}

/** What runs in the page before the game does. */
function instrument() {
  const A = (window.__audit = { sounds: [], keys: [], notes: [] });
  // Every sound that starts, by the first method of the game's own sound code on the stack.
  const was = AudioScheduledSourceNode.prototype.start;
  AudioScheduledSourceNode.prototype.start = function (...a) {
    const st = (new Error().stack ?? "").split("\n").slice(2);
    const own = st.filter((l) => /\/src\/(sound|soundscape|music)\.ts/.test(l)).map((l) => /at (?:new )?([\w$.]+)/.exec(l)?.[1] ?? "?");
    A.sounds.push({ t: performance.now(), by: own[own.length - 1] ?? "?", via: own[0] ?? "?", at: a[0] ?? 0, ctx: this.context?.currentTime ?? 0 });
    if (A.sounds.length > 20000) A.sounds.splice(0, 5000);
    return was.apply(this, a);
  };
  for (const k of ["keydown", "pointerdown"]) addEventListener(k, (e) => A.keys.push({ t: performance.now(), k: e.code ?? `button${e.button}` }), { capture: true });
  const seen = (e) => e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) !== false;
  const shade = (e) => { let o = 1; for (let p = e; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return o; };
  /** The words that can be read now: [{text, x, y, w, h, size, tag}], and how much of the screen they take (the boxes of their lines, without overlap, as a share). */
  A.text = () => {
    const out = [], W = innerWidth, H = innerHeight, cells = new Uint8Array(Math.ceil(W / 4) * Math.ceil(H / 4)), cw = Math.ceil(W / 4);
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const s = n.textContent.replace(/\s+/g, " ").trim(), p = n.parentElement;
      if (!s || !p || /^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(p.tagName) || !seen(p) || shade(p) < 0.15) continue;
      const r = document.createRange();
      r.selectNodeContents(n);
      let box = null;
      for (const q of r.getClientRects()) {
        const x0 = Math.max(0, q.left), y0 = Math.max(0, q.top), x1 = Math.min(W, q.right), y1 = Math.min(H, q.bottom);
        if (x1 - x0 < 1 || y1 - y0 < 1) continue;
        // (Something over it: it cannot be read.)
        const on = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
        if (on && on !== p && !p.contains(on) && !on.contains(p) && getComputedStyle(on).pointerEvents !== "none" && shade(on) > 0.6 && !/rgba\(0, 0, 0, 0\)/.test(getComputedStyle(on).backgroundColor)) continue;
        box = box ? { x0: Math.min(box.x0, x0), y0: Math.min(box.y0, y0), x1: Math.max(box.x1, x1), y1: Math.max(box.y1, y1) } : { x0, y0, x1, y1 };
        for (let y = Math.floor(y0 / 4); y < y1 / 4; y++) for (let x = Math.floor(x0 / 4); x < x1 / 4; x++) cells[y * cw + x] = 1;
      }
      if (box) out.push({ text: s, x: Math.round(box.x0), y: Math.round(box.y0), w: Math.round(box.x1 - box.x0), h: Math.round(box.y1 - box.y0), size: parseFloat(getComputedStyle(p).fontSize), tag: (p.id ? `#${p.id}` : p.className && typeof p.className === "string" ? `.${p.className.split(" ")[0]}` : p.tagName.toLowerCase()) });
    }
    let n = 0;
    for (const c of cells) n += c;
    return { list: out, share: n / cells.length };
  };
  /** What can be clicked now: every control that is on the screen, enabled and not under something else. */
  A.controls = () => {
    const out = [];
    for (const e of document.querySelectorAll("button, a[href], input, select, textarea, summary, [role=button], [role=tab], [tabindex]:not([tabindex='-1'])")) {
      if (e.disabled || !seen(e) || shade(e) < 0.15) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right < 0 || r.bottom < 0 || r.left > innerWidth || r.top > innerHeight) continue;
      const on = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
      if (on && on !== e && !e.contains(on) && !on.contains(e)) continue;
      out.push({ what: (e.getAttribute("aria-label") || e.textContent || e.title || e.id || e.tagName).replace(/\s+/g, " ").trim().slice(0, 60), id: e.id || e.dataset.do || "", w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) });
    }
    return out;
  };
}

/**
 * A page of the game. `store`: what the browser remembers (nothing: a newcomer). `quiet`: the world is not drawn.
 * `low`: quality Low, chosen (the page would test the machine otherwise).
 */
export async function open(s, hash = "", { store = {}, viewport = { width: 1440, height: 900 }, quiet = true, low = true, context: more = {} } = {}) {
  const context = await s.browser.newContext({ viewport, ...more });
  await context.addInitScript(instrument);
  await context.addInitScript((st) => {
    if (!sessionStorage.getItem("seeded")) for (const k in st) localStorage.setItem(k, st[k]);
    sessionStorage.setItem("seeded", "1");
  }, { ...(low ? { "keepfall.quality": "low", "keepfall.qualityChosen": "1" } : {}), ...store });
  const page = await context.newPage();
  page.setDefaultTimeout(240000);
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && page.errors.push(m.text()));
  await page.goto(`http://127.0.0.1:${s.port}/index.html#${[hash, "webgl", low ? "low" : ""].filter(Boolean).join("-")}`, { waitUntil: "commit" });
  await page.waitForFunction(() => window.__sandbox?.frames > 2 && !document.body.classList.contains("unlit"), null, { timeout: 300000 });
  if (quiet) await draw(page, false);
  return page;
}
/** Draw the world, or leave it undrawn (the page goes on either way). */
export const draw = (page, on) => page.evaluate((on) => {
  const P = window.__sandbox.renderer.post;
  window.__draw ??= P.render.bind(P);
  P.render = on ? window.__draw : () => {};
}, on);
/** A picture with the world drawn in it, then quiet again. */
export async function picture(page, name) {
  await draw(page, true);
  const was = await page.evaluate(() => window.__sandbox.frames);
  await page.waitForFunction((w) => window.__sandbox.frames > w + 2, was, { timeout: 120000, polling: 100 });
  await page.screenshot({ path: `${OUT}${name}.png`, timeout: 240000 });
  await draw(page, false);
}
export const text = (page) => page.evaluate(() => window.__audit.text());
export const controls = (page) => page.evaluate(() => window.__audit.controls());
/** Every sound begun since a time on the page's clock. */
export const sounds = (page, since = 0) => page.evaluate((t) => window.__audit.sounds.filter((s) => s.t >= t), since);
export const now = (page) => page.evaluate(() => performance.now());
/** Press one of the front pages' own buttons. */
export const act = (page, what) => page.evaluate((w) => document.querySelector(`.front [data-do="${w}"]`)?.click(), what);
export const words = (s) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'.,:]*/gu) ?? []).length;
