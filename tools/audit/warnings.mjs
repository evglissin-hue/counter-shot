// Audit E (docs/audit.md): what warns the player, and how soon. Three parts on one page of a Knight skirmish:
// (1) how loud each warning sound is at the long gun (rendered offline with the game's own Sound), (2) what the long gun's
// sight holds, (3) a skirmish watched with nobody at the guns: every sound, every line on the screen, and the delay from
// each threat's first moment (read off the worker's frames) to the first warning of it.
// node tools/audit/warnings.mjs label=before [port=5450] [minutes=10]
import { writeFileSync, mkdirSync } from "node:fs";
import { start, open, arg, ROOT, sleep } from "./lib.mjs";

const label = arg("label", "run"), minutes = Number(arg("minutes", "10"));
const s = await start({ port: Number(arg("port", "5450")) });
// The worker's messages, kept small: the events, the match's own figures, on the page's clock.
const hook = () => {
  const W = (window.__w = { events: [], match: [], last: null, muts: [], on: false, frames: [] });
  const Was = window.Worker;
  window.Worker = class extends Was {
    constructor(...a) {
      super(...a);
      this.addEventListener("message", (e) => {
        const m = e.data;
        if (!W.on || m.t !== "frame") return;
        const t = performance.now(), f = m.frame;
        for (let k = 0; k < f.eventCount; k++) W.events.push([t, f.tick, ...f.events.slice(k * 5, k * 5 + 5)]);
        if (m.match) W.last = { t, tick: f.tick, gateHits: m.match.gateHits, storm: m.match.storm, ladders: m.match.ladders, attackers: m.match.attackers };
        if (W.last && (!W.match.length || f.tick - W.match[W.match.length - 1].tick >= 15)) W.match.push(W.last);
      });
    }
  };
};
const real = s.browser;
s.browser = { newContext: async (o) => { const c = await real.newContext(o); await c.addInitScript(hook); return c; } };
let result = { label };
try {
  const page = await open(s, "versus=knight", { viewport: { width: 1280, height: 800 } });
  await page.mouse.click(640, 300);
  await sleep(3000);
  const state = await page.evaluate(() => ({ page: document.body.dataset.page ?? null, mode: window.__sandbox.mode, nations: window.__sandbox.nations, buttons: [...document.querySelectorAll(".front [data-do]")].map((b) => b.dataset.do) }));
  console.log(JSON.stringify(state));
  result.start = state;
  if (state.page) {
    await page.evaluate(() => (document.querySelector('.front [data-do="go"]') ?? document.querySelector('.front [data-do="fight"]') ?? document.querySelector(".front [data-do]"))?.click());
    await page.waitForFunction(() => !document.body.dataset.page, null, { timeout: 120000 });
  }
  await page.evaluate(() => window.__sandbox.select(0));
  await sleep(6000);

  // (2) The sight.
  result.view = await page.evaluate(() => {
    const S = window.__sandbox, R = S.renderer, l = R.listener(), fov = R.fov(), asp = innerWidth / innerHeight;
    const pts = {
      "enemy castle keep": [0, 10, 0], "enemy gun on its gate wall": [0, 10, -16.4], "great gun on the hill": [-66, 8, -75], "ford/middle of the field": [0, 1, -75],
      "ground 20 m outside your gate": [0, 1, -115], "your gate, outside": [0, 2, -134], "foot of your front wall, 8 m off centre": [8, 2, -134],
      "your yard": [0, 1, -145], "your keep": [0, 10, -155], "your gun on the back tower": [15, 14, -165], "your mortar (slot 1)": null,
      "where a giant stands up (behind their castle)": [0, 8, 25], "the sky over your castle, a shot 30 m up and 20 m short": [0, 30, -115], "a shot 5 m over your keep": [0, 22, -150],
    };
    const out = { fovV: Math.round(fov * 10) / 10, fovH: Math.round((2 * Math.atan(Math.tan((fov * Math.PI) / 360) * asp) * 360) / (2 * Math.PI) * 10) / 10, eye: [l.x, l.y, l.z].map((v) => Math.round(v * 10) / 10), forwardZ: Math.round(l.fz * 100) / 100, points: {} };
    for (const [k, p] of Object.entries(pts)) {
      if (!p) continue;
      const q = R.project(...p);
      out.points[k] = !!q && q.x >= 0 && q.x <= innerWidth && q.y >= 0 && q.y <= innerHeight;
    }
    return out;
  });

  // (1) Loudness at the gun.
  result.loudness = await page.evaluate(async () => {
    const { Sound } = await import("/src/sound.ts");
    const ear = window.__sandbox.renderer.listener();
    const render = async (run) => {
      const ctx = new OfflineAudioContext(2, 48000 * 8, 48000), snd = new Sound();
      snd.unlock(ctx);
      snd.ear = ear;
      run(snd, ctx);
      const b = await ctx.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1);
      let peak = 0, best = 0, sum = 0;
      const W = 19200, sq = new Float64Array(L.length);
      for (let i = 0; i < L.length; i++) {
        const a = Math.max(Math.abs(L[i]), Math.abs(R[i]));
        if (a > peak) peak = a;
        sq[i] = (L[i] * L[i] + R[i] * R[i]) / 2;
        sum += sq[i];
        if (i >= W) sum -= sq[i - W];
        if (sum > best) best = sum;
      }
      const db = (v) => (v > 0 ? Math.round(200 * Math.log10(v)) / 10 : -120);
      return { peakDb: db(peak), rms400Db: db(Math.sqrt(best / W)) };
    };
    const list = {
      "nothing (wind alone, floor)": () => {},
      "your own long gun fires (reference)": (x) => x.fire("longGun", 0, 9.7, -133.6, true),
      "alarm gate (unplaced)": (x) => x.alarm("gate"),
      "alarm ladder (unplaced, with a shout)": (x) => x.alarm("ladder"),
      "alarm keg (unplaced)": (x) => x.alarm("keg"),
      "horn, theirs (unplaced)": (x) => x.horn(false),
      "bellRing at your keep": (x) => x.bellRing(1, 0, 12, -152),
      "bell(659) wagon (unplaced)": (x) => x.bell(659, 0.12),
      "drumFlourish + hornCall at their gate": (x) => (x.drumFlourish(0, 3, -17), x.hornCall(0, 8, -17, 0.3)),
      "enemy long gun fires (their gate wall)": (x) => x.fire("longGun", 0, 10, -16.4),
      "enemy mortar fires": (x) => x.fire("mortar", 0, 2, -3),
      "enemy trebuchet looses": (x) => x.fire("trebuchet", 0, 3, 0),
      "enemy catapult looses": (x) => x.fire("catapult", 5, 3, 0),
      "great gun fires (on the hill)": (x) => x.fire("bombard", -66, 8, -75),
      "fuse at your gate": (x) => x.fuse(0, 1, -134, 3),
      "first blow on your gate (gateBoom)": (x) => x.gateBoom(0, 2, -134),
      "structureGroan at your keep": (x) => x.structureGroan(0, 8, -150),
      "structureCreak at your keep": (x) => x.structureCreak(0, 8, -150),
      "your gun knocked out (woodHit)": (x) => x.woodHit(8, 10, -134, 1),
      "magazine blows (your yard)": (x) => x.magazineBlow(8, 2, -155, 1),
      "timber catches in your yard (whoomp)": (x) => x.whoomp(8, 2, -145, 0.6),
      "giant stands up (voice, behind their castle)": (x) => x.giantVoice(0, 6, 25, "wake"),
      "giant step at your wall": (x) => x.giantStep(0, 1, -128),
    };
    const out = {};
    for (const [k, run] of Object.entries(list)) out[k] = await render(run);
    // The mortar shell's whistle: 2 s and 0.3 s before it lands in your yard.
    for (const [k, t, y] of [["shell whistle 2 s from landing in your yard", 2, 30], ["shell whistle 0.3 s from landing in your yard", 0.3, 6]]) out[k] = await render((x) => x.shell(1, 0, y, -145, 0, -20, -10, t));
    return out;
  });

  // (3) The watched skirmish.
  await page.evaluate(() => {
    const W = window.__w;
    W.on = true;
    W.t0 = performance.now();
    W.f0 = window.__sandbox.frames;
    const name = (n) => { const e = n.nodeType === 1 ? n : n.parentElement; return e ? e.id || e.className?.toString().split(" ")[0] || e.tagName : ""; };
    const seen = new Map();
    new MutationObserver((list) => {
      for (const m of list) {
        const e = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        if (!e) continue;
        if (m.type === "attributes") {
          if ((e.id === "underfire" && e.classList.contains("pulse")) || (e.id === "storm" && !e.hidden)) W.muts.push([performance.now(), e.id, e.className]);
          continue;
        }
        const t = e.textContent.replace(/\s+/g, " ").trim();
        if (!t || t.length > 220 || t.length < 8 || /^\d/.test(t)) continue;
        const k = name(m.target);
        if (seen.get(k) === t) continue;
        seen.set(k, t);
        if (W.muts.length < 20000) W.muts.push([performance.now(), k, t]);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "hidden"] });
  });
  const marks = [];
  let was = await page.evaluate(() => [performance.now(), window.__sandbox.frames]);
  for (let i = 0; i < minutes * 2; i++) {
    await sleep(30000);
    const r = await page.evaluate(() => [performance.now(), window.__sandbox.frames, !!window.__sandbox.match?.result, window.__w.last?.tick ?? 0, window.__sandbox.match?.result ?? null]);
    marks.push(Math.round(((r[1] - was[1]) * 10000) / (r[0] - was[0])) / 10);
    was = r;
    console.log(`t=${(i + 1) / 2} min, game ${Math.round(r[3] / 60)} s, ${marks.at(-1)} fps`);
    if (r[2]) { result.over = r[4]; break; }
  }
  const got = await page.evaluate(() => ({ events: window.__w.events, match: window.__w.match, muts: window.__w.muts, sounds: window.__audit.sounds.filter((x) => x.t >= window.__w.t0).map((x) => [x.t, x.by]), t0: window.__w.t0, mode: window.__sandbox.mode }));
  result.fps = { median: [...marks].sort((a, b) => a - b)[marks.length >> 1], min: Math.min(...marks) };
  result.watchedGameSeconds = Math.round((got.match.at(-1)?.tick ?? 0) / 60);
  mkdirSync(`${ROOT}node_modules/.scratch`, { recursive: true });
  writeFileSync(`${ROOT}node_modules/.scratch/warnings-raw-${label}.json`, JSON.stringify(got));
  result.errors = page.errors.slice(0, 5);
} finally {
  await real.close();
  await s.server.close();
}
mkdirSync(`${ROOT}tools/audit/results`, { recursive: true });
writeFileSync(`${ROOT}tools/audit/results/warnings-${label}.json`, JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
