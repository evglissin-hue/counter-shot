// Audit A, items 1 to 4: the first ten minutes, walked by a scripted stand-in on the real clock, page quiet, empty
// store, 1280 by 800 (the brief's 1440 by 900 ran out of memory here). W1 the march from the title, W2 a skirmish (the level and nations the page offers), W3 the
// lobby. Every key a player would press goes through page.keyboard, every button through a real mouse click; only
// the lay of the gun is set by the hook aimAtPoint, with a fixed error (3.5 m, a third less each shot, not under
// 0.8 m; directions from a fixed seed). The page is sampled once a second; changes are watched every 50 ms.
//
// node tools/audit/first-ten.mjs label=before [walks=123] [secs=600] [analyse=1]
// Writes tools/audit/results/first-ten-<label>.json; raw samples in tools/.shots/audit/ (analyse=1 reads them again).
import * as L from "./lib.mjs";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const RESULTS = fileURLToPath(new URL("./results/", import.meta.url));
export const VIEW = { width: 1280, height: 800 };

/** Runs in the page: a sample a second, and every change of page, loading screen, result, reload and view as it happens. */
export function watch() {
  const S = (window.__s = { t0: performance.now(), samples: [], events: [] });
  const $ = (id) => document.getElementById(id);
  const ev = (k, v) => S.events.push({ t: performance.now() - S.t0, k, v });
  const front = () => document.body.dataset.page ?? "";
  new MutationObserver(() => { if (front() !== S.pg) { S.pg = front(); ev("page", S.pg); } }).observe(document.body, { attributes: true, attributeFilter: ["data-page"] });
  S.pg = front();
  addEventListener("pointerdown", (e) => ev("down", e.target.closest?.("[data-do],button")?.getAttribute("data-do") ?? e.target.closest?.("button")?.id ?? ""), { capture: true });
  addEventListener("keydown", (e) => !e.repeat && ev("key", e.code), { capture: true });
  const tokens = () => [...document.querySelectorAll(".gt")].map((b, i) => ({ i, hidden: b.hidden || !b.getClientRects().length, state: b.classList[1] ?? "", on: b.classList.contains("on"), n: Number(b.querySelector(".gt-n")?.textContent || -1), name: b.querySelector(".gt-name")?.textContent ?? "" }));
  S.state = () => {
    const x = window.__sandbox, m = x.match, pg = front();
    const over = !!m?.result, replay = !!x.replay?.playing;
    const battle = !pg && $("menu").hidden && $("end").hidden && $("loading").hidden && !!m && !over && !replay && x.mode !== "show";
    const reload = x.reload, guns = battle ? tokens().filter((g) => !g.hidden) : [];
    const canFire = guns.some((g) => (g.state === "ready" || g.state === "nocrew") && (reload[g.i] ?? 0) <= 0);
    return { pg, over, replay, battle, canFire, guns: guns.map((g) => ({ ...g, reload: reload[g.i] ?? 0 })), reload, view: x.view, mode: x.mode, loading: !$("loading").hidden, ledger: !$("build").hidden, hh: !$("household").hidden, help: !$("help").hidden, lobby: !$("menu").hidden && !$("online").hidden, menuUp: !$("menu").hidden };
  };
  let was = {}, loads = [];
  setInterval(() => {
    const s = S.state();
    for (const k of ["over", "replay", "canFire", "loading", "view", "battle"]) if (was[k] !== undefined && was[k] !== s[k]) ev(k, s[k]);
    for (const g of s.guns) {
      const a = loads[g.i];
      if (g.reload > 0 && !a) loads[g.i] = { t: performance.now(), ticks: g.reload, name: g.name };
      else if (g.reload <= 0 && a) { ev("reload", { gun: a.name, slot: g.i, s: (performance.now() - a.t) / 1000, ticks: a.ticks }); loads[g.i] = null; }
    }
    was = s;
  }, 50);
  let frames = window.__sandbox.frames, at = performance.now(), heard = performance.now();
  setInterval(() => {
    const s = S.state(), now = performance.now(), text = window.__audit.text(), x = window.__sandbox;
    const snd = window.__audit.sounds.filter((q) => q.t > heard).map((q) => q.by);
    heard = now;
    const counts = {};
    for (const b of snd) counts[b] = (counts[b] ?? 0) + 1;
    S.samples.push({
      t: (now - S.t0) / 1000, fps: ((x.frames - frames) * 1000) / (now - at), tag: S.tag ?? "",
      pg: s.pg, view: s.view, mode: s.mode, battle: s.battle, canFire: s.canFire, over: s.over, replay: s.replay, loading: s.loading, ledger: s.ledger, hh: s.hh, help: s.help, lobby: s.lobby,
      guns: s.guns.map((g) => [g.i, g.name, g.state, g.reload, g.n, g.on ? 1 : 0]), tick: x.match?.tick ?? -1,
      ctr: window.__audit.controls().map((c) => c.what), onward: !!document.querySelector('.front [data-do]:not(:disabled), #menu:not([hidden]) button:not(:disabled)'),
      words: text.list.map((w) => w.text), share: text.share,
      voice: document.querySelector(".f-voice.in")?.textContent ?? "",
      hint: [...document.querySelectorAll(".f-hint")].filter((h) => h.getClientRects().length && !h.hidden).map((h) => [...h.querySelectorAll("kbd")].map((k) => k.textContent).join("+") + ": " + (h.querySelector("span")?.textContent ?? ""))[0] ?? "",
      floors: x.match ? x.match.keeps : null, storm: x.match ? x.match.storm : null, result: x.match?.result ?? null,
      snd: counts,
    });
    frames = x.frames; at = now;
  }, 1000);
}

// ---------------------------------------------------------------------------- the stand-in
const norm = (s) => s.replace(/\d+(?:[.:,]\d+)*/g, "#").trim();
const worded = (s) => /\p{L}/u.test(s);
const rnd = (seed) => () => ((seed = (seed * 48271) % 2147483647), seed / 2147483647);

function standIn(page, log, random) {
  const read = new Set();
  let shots = 0, late = 0;
  const clock = () => page.evaluate(() => (performance.now() - window.__s.t0) / 1000);
  const state = () => page.evaluate(() => window.__s.state());
  /** Read what is new on a front page (220 words a minute, 2 s at least), then press its first button. */
  async function page_(click) {
    await L.sleep(1000);
    await page.waitForFunction(() => !document.querySelector('.front [data-do="field"]')?.disabled, null, { timeout: 180000 });
    const pg = await page.evaluate(() => document.body.dataset.page ?? "");
    const list = await page.evaluate(() => window.__audit.text().list.map((w) => w.text));
    let fresh = 0, all = 0;
    for (const s of new Set(list)) {
      if (!worded(s)) continue;
      all += L.words(s);
      if (!read.has(norm(s))) { fresh += L.words(s); read.add(norm(s)); }
    }
    const secs = Math.max(2, (fresh * 60) / 220);
    const t = await clock();
    log.push({ t, page: pg, words: all, fresh, readS: +secs.toFixed(1) });
    await L.sleep(Math.max(0, secs * 1000 - 1000));
    await page.click(click ?? ".front [data-first]:not(:disabled)", { timeout: 60000 });
    await L.sleep(700);
  }
  /** What to shoot at, by what is being fought. null: nothing there yet. */
  async function target(tag) {
    if (tag === "toll") return page.evaluate(() => {
      const s = window.__sandbox.match.structures ?? [];
      const t = [1, 2, 3, 4].map((i) => s.find((q) => q.index === i)).find((q) => q && q.state === 0);
      return t ? { x: t.cx, y: 3, z: t.cz, what: t.name } : { x: 0, y: 5, z: -1, what: "keep" };
    });
    if (["ford", "winter", "ninepins", "bucket", "meadow"].includes(tag)) {
      const look = () => page.evaluate(() => {
        const out = [];
        for (let id = 0; id < 1500; id++) { const p = window.__sandbox.renderer.minionAt(id); if (p && p[1] < 3 && p[2] > -128 && p[2] < -18) out.push([id, p[0], p[1], p[2]]); }
        return out.sort((a, b) => a[3] - b[3]);
      });
      const a = await look();
      await L.sleep(400);
      const b = await look();
      const m = b.find((q) => a.some((p) => p[0] === q[0]));
      if (!m) return null;
      const p = a.find((p) => p[0] === m[0]), lead = 1.0 / 0.4;
      return { x: m[1] + (m[1] - p[1]) * lead, y: 1, z: m[3] + (m[3] - p[3]) * lead, what: "company" };
    }
    if (tag === "powder") return page.evaluate(async (root) => { const c = await import(/* @vite-ignore */ `/@fs${root}packages/content/src/index.ts`); const p = c.plotCentre(0, 5); return { x: p.x, y: 1, z: p.z, what: "magazine" }; }, L.ROOT);
    if (tag === "gate") return { x: 0, y: 3, z: -16.6, what: "gate" };
    if (tag.startsWith("skirmish")) return shots % 2 ? { x: 0, y: 6, z: -1, what: "keep" } : { x: 0, y: 3, z: -16.6, what: "gate" };
    return { x: 0, y: 5, z: -1, what: "keep" };
  }
  /** One shot with the gun in hand: 2.5 s to aim, the lay with its error, Space. */
  async function shoot(tag) {
    await L.sleep(2500);
    const at = await target(tag);
    let st = await state();
    const g = st.guns.find((q) => q.on);
    if (!at || !st.battle || !g || g.reload > 0 || st.view !== "sight") return false;
    const err = Math.max(0.8, 3.5 * (2 / 3) ** shots), a = random() * Math.PI * 2;
    const lay = await page.evaluate(([i, x, y, z]) => window.__sandbox.aimAtPoint(i, x, y, z), [g.i, at.x + Math.cos(a) * err, Math.max(0.3, at.y + Math.sin(a) * err), at.z]);
    await L.sleep(80);
    const mortar = /mortar|trebuchet|catapult/i.test(g.name);
    const t = await clock();
    if (mortar) {
      // The needle sweeps in 1.8 s. The hold is timed on the page's clock, and what the last release overshot by is taken off this one.
      const want = Math.max(60, (lay?.charge ?? 0.6) * 1800);
      await page.evaluate(() => {
        window.__held = {};
        addEventListener("keydown", () => (window.__held.down = performance.now()), { once: true, capture: true });
        addEventListener("keyup", () => (window.__held.up = performance.now()), { once: true, capture: true });
      });
      await page.keyboard.down("Space");
      await page.waitForFunction((ms) => performance.now() - window.__held.down >= ms, Math.max(30, want - late), { polling: "raf" });
      await page.keyboard.up("Space");
      const held = await page.evaluate(() => window.__held.up - window.__held.down);
      late = Math.max(0, Math.min(400, late + (held - want) * 0.7));
      log.push({ mortarWantMs: Math.round(want), heldMs: Math.round(held) });
    } else await page.keyboard.press("Space");
    shots++;
    log.push({ t, shot: g.name, at: at.what, errM: +err.toFixed(2), reach: !!lay });
    await L.sleep(300);
    return true;
  }
  return { page_, shoot, state, clock, reset: () => (shots = 0), get shots() { return shots; } };
}

const dataPage = (page) => page.evaluate(() => document.body.dataset.page ?? "");

/** W1: the march from the title for `secs`. */
async function march(page, me, secs, log) {
  let siege = "";
  while ((await me.clock()) < secs) {
    const pg = await dataPage(page);
    const st = await me.state();
    if (pg === "pause") await page.click('.front [data-do="resume"]');
    else if (pg) {
      await me.page_();
      // The siege that was just taken to the field.
      const id = await page.evaluate(() => document.querySelector(".front h2")?.textContent ?? "");
      if (pg === "brief" || id) siege = id || siege;
      continue;
    } else if (st.battle) {
      const order = await page.evaluate(() => document.querySelector(".f-order-text")?.textContent ?? "");
      const tag = { "Bring down both his towers": "toll", "Hold the castle until the bell": "ford" }[order] ?? (/magazine|powder/i.test(order) ? "powder" : /gate|storm|yard/i.test(order) ? "gate" : /hold/i.test(order) ? "winter" : "keep");
      if (tag !== siege) { siege = tag; me.reset(); await page.evaluate((t) => (window.__s.tag = t), tag); log.push({ t: await me.clock(), siege: tag, order }); }
      const g = st.guns.find((q) => q.on);
      if (g && st.view === "sight" && g.reload <= 0 && g.state !== "out") { await me.shoot(tag); continue; }
      if (g && g.state === "out") await page.keyboard.press("KeyE");
    }
    await L.sleep(200);
  }
}

/** W2: a skirmish from the title for `secs`: long gun at gate and keep, every third shot the mortar, the war table at minutes 2, 5 and 8. */
async function skirmish(page, me, secs, log) {
  await me.page_('.front [data-do="skirmish"]');
  log.push({ offered: await page.evaluate(() => ({ level: document.querySelector('.front [data-do="level"][aria-pressed="true"]')?.textContent, light: document.querySelector('.front [data-do="light"][aria-pressed="true"]')?.textContent, shields: [...document.querySelectorAll(".front .shields button")].map((b) => b.dataset.nation) })) });
  await me.page_();
  await page.evaluate(() => (window.__s.tag = "skirmish"));
  const tables = [120, 300, 480];
  while ((await me.clock()) < secs) {
    const pg = await dataPage(page);
    const st = await me.state();
    const t = await me.clock();
    if (pg === "pause") await page.click('.front [data-do="resume"]');
    else if (pg) { await me.page_(); continue; }
    else if (tables.length && t >= tables[0] && st.battle) {
      tables.shift();
      await page.keyboard.press("Tab");
      log.push({ t, table: "open" });
      await L.sleep(8000);
      await page.keyboard.press("Tab");
      log.push({ t: await me.clock(), table: "shut" });
      continue;
    } else if (st.battle && st.view === "sight") {
      const g = st.guns.find((q) => q.on), want = (me.shots + 1) % 3 === 0 ? /mortar/i : /long gun/i;
      let gun = st.guns.find((q) => want.test(q.name) && q.state !== "out");
      if (!gun) gun = st.guns.find((q) => /long gun|mortar/i.test(q.name) && q.state !== "out") ?? st.guns.find((q) => q.n > 0 && q.state !== "out");
      if (gun && (!g || g.i !== gun.i)) await page.keyboard.press(`Digit${gun.n % 10}`);
      else if (g && g.reload <= 0 && g.state !== "out") { await me.shoot("skirmish"); continue; }
    }
    await L.sleep(200);
  }
}

/** W3: the lobby. */
async function lobby(page, me, log) {
  await me.page_('.front [data-do="online"]');
  await page.evaluate(() => (window.__s.tag = "lobby"));
  log.push({ t: await me.clock(), lobby: "open" });
  await L.sleep(60000);
  await page.click("#online-host");
  log.push({ t: await me.clock(), lobby: "hosting" });
  await L.sleep(30000);
}

// ---------------------------------------------------------------------------- the figures
const AMBIENT = ["Sound.update", "Soundscape.update"];
const events = (s) => Object.entries(s.snd).filter(([k]) => !AMBIENT.includes(k)).reduce((a, [, n]) => a + n, 0);

/** The keys that do something in a state (input.ts and main.ts frame()). Keyboard only; the mouse is not counted. */
export function keysAt(s) {
  const aim = ["W", "A", "S", "D", "Up", "Left", "Down", "Right"];
  if (s.lobby) return ["M", "H", "Enter"];
  if (s.pg === "pause") return ["Enter", "M", "H", "Esc", "P", "O"];
  if (s.pg === "end") return ["Enter", "M", "H", "O"];
  if (s.pg) return ["Enter", "M", "H"];
  if (s.replay) return ["Esc", "Enter", "Backspace", "M", "O"];
  if (!s.battle) return ["M", "H", "Esc", "P"];
  const skirm = s.mode === "versus";
  const digits = s.guns.filter((g) => g[4] > 0).map((g) => String(g[4]));
  const more = s.guns.filter((g) => g[4] > 0).length > 1 ? [...digits, "Q", "E"] : [];
  const orders = ["Ctrl+1", "Ctrl+2", "Ctrl+3", "Alt+1", "Alt+2", "Alt+3", "Alt+4", "Alt+5"];
  const common = ["P", "Esc", "H", "M", "J", "G", "C", "L", "N", ...orders];
  const cur = s.guns.find((g) => g[5])?.[1] ?? "";
  if (s.ledger) return [...digits, "0", "B", "Backspace", "Esc", "H", "M", "P"];
  if (s.view !== "sight") return [...common, "Tab", "K", "V", "X", "R", ...more, ...(skirm ? ["B", "Enter"] : [])];
  return [...aim, "Shift", "Space", "Z", "Tab", "R", "V", "K", "T", "X", ...common, ...more,
    ...(skirm ? ["F", "B", "Enter"] : []), ...(/mortar/i.test(cur) ? ["[", "]"] : [])];
}

const stateName = (s) => (s.lobby ? "lobby" : s.pg ? s.pg : s.replay ? "replay" : !s.battle ? "between" : s.ledger ? "ledger" : s.view !== "sight" ? `war table (${s.tag})` : `gun (${s.tag})`);

function stretches(samples, cond) {
  const out = [];
  let from = null;
  samples.forEach((s, i) => {
    if (cond[i]) from ??= i;
    if (from !== null && (!cond[i] || i === samples.length - 1)) {
      const to = cond[i] ? i : i - 1;
      const len = samples[to].t - samples[from].t + 1;
      if (len > 10) out.push({ at: +samples[from].t.toFixed(0), s: +len.toFixed(0), state: stateName(samples[from]), seen: samples[from].words.filter(worded).slice(0, 4).join(" / ").slice(0, 160) });
      from = null;
    }
  });
  return out;
}

export function analyse(walk, raw) {
  const S = raw.samples, fps = S.map((s) => s.fps);
  if (!S.length) return { walk, samples: 0 };
  const out = { walk, viewport: "1280x800", seconds: +S.at(-1).t.toFixed(0), samples: S.length, fps: { mean: +(fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1), median: +[...fps].sort((a, b) => a - b)[fps.length >> 1].toFixed(1), min: +Math.min(...fps).toFixed(1), shareUnder50: +(fps.filter((f) => f < 50).length / fps.length).toFixed(2) } };
  out.minutes = [];
  for (let m = 0; m < Math.ceil((S.at(-1).t - 2) / 60); m++) {
    const q = S.filter((s) => s.t >= m * 60 && s.t < (m + 1) * 60);
    if (!q.length) continue;
    const c = q.reduce((a, b) => (b.ctr.length > a.ctr.length ? b : a)), k = q.reduce((a, b) => (keysAt(b).length > keysAt(a).length ? b : a));
    const row = { min: m + 1, buttons: c.ctr.length, buttonsIn: stateName(c), keys: keysAt(k).length, keysIn: stateName(k) };
    if ([0, 4, 9].includes(m) || walk === "W3") Object.assign(row, { buttonList: c.ctr.map((x) => x.slice(0, 28)), keyList: keysAt(k).join(" ") });
    out.minutes.push(row);
  }
  // Words: every string once, numbers aside.
  const seen = new Map();
  const isNew = S.map((s) => {
    let n = false;
    for (const w of s.words) if (worded(w) && !seen.has(norm(w))) { seen.set(norm(w), s.t); n = true; }
    return n;
  });
  const upTo = (t) => [...seen].filter(([, at]) => at <= t).reduce((a, [w]) => a + L.words(w.replace(/#/g, "")), 0);
  out.distinctWords = { min1: upTo(60), min5: upTo(300), min10: upTo(S.at(-1).t), strings: seen.size };
  const pages = raw.log.filter((l) => l.page !== undefined);
  out.pages = pages.map((p) => ({ at: +p.t.toFixed(0), page: p.page, words: p.words, new: p.fresh, readS: p.readS }));
  const quiet = S.map((s, i) => !isNew[i] && events(s) === 0);
  out.deadA = stretches(S, S.map((s, i) => quiet[i] && !s.canFire && !((s.pg || s.lobby) && s.onward)));
  out.deadB = stretches(S, S.map((s, i) => quiet[i] && s.canFire));
  out.quietAnyway = stretches(S, quiet);
  if (walk === "W2") {
    const q = S.filter((s) => s.t >= 120 && s.t < 540), top = q.reduce((a, b) => (b.share > a.share ? b : a));
    out.textShare = { seconds: q.length, mean: +(q.reduce((a, s) => a + s.share, 0) / q.length).toFixed(4), max: +top.share.toFixed(4), maxAt: +top.t.toFixed(0), maxState: stateName(top), onScreen: top.words.filter(worded) };
  }
  // The waits the game sets itself.
  const E = raw.events, waits = { pageClickMs: [], fieldToFire: [], blowToEnd: [], loading: [], reload: {}, tableBackMs: [] };
  E.forEach((e, i) => {
    const next = (k, f = () => true) => E.slice(i + 1).find((x) => x.k === k && f(x));
    if (e.k === "down" && e.v && e.v !== "gt") {
      const p = next("page");
      if (p && p.t - e.t < 20000) waits.pageClickMs.push({ press: e.v, to: p.v || "(field)", ms: Math.round(p.t - e.t) });
      if (e.v === "field" || e.v === "fight") {
        const f = next("canFire", (x) => x.v), ld = next("loading", (x) => x.v);
        if (f) waits.fieldToFire.push({ press: e.v, s: +((f.t - e.t) / 1000).toFixed(2), loadingShown: !!ld && ld.t < f.t });
      }
    }
    if (e.k === "over" && e.v) { const p = next("page", (x) => x.v === "end"), r = next("replay", (x) => x.v); if (p) waits.blowToEnd.push({ s: +((p.t - e.t) / 1000).toFixed(2), replayFrom: r && r.t < p.t ? +((r.t - e.t) / 1000).toFixed(2) : null }); }
    if (e.k === "loading" && e.v) { const f = next("loading", (x) => !x.v); if (f) waits.loading.push({ at: Math.round(e.t / 1000), ms: Math.round(f.t - e.t) }); }
    if (e.k === "reload") (waits.reload[e.v.gun.replace(/Back in.*/, "out")] ??= []).push([+e.v.s.toFixed(1), +(e.v.ticks / 60).toFixed(1)]);
    if (e.k === "key" && e.v === "Tab") { const v = next("view"); if (v && v.v === "sight" && v.t - e.t < 3000) waits.tableBackMs.push(Math.round(v.t - e.t)); }
  });
  for (const k in waits.reload) {
    const a = waits.reload[k];
    const med = (i) => [...a.map((x) => x[i])].sort((p, q) => p - q)[a.length >> 1];
    waits.reload[k] = { n: a.length, wallS: med(0), setS: med(1), setRange: [Math.min(...a.map((x) => x[1])), Math.max(...a.map((x) => x[1]))] };
  }
  out.waits = waits;
  // What was told, and when (by the clock of the walk), with the field it was told on.
  const told = [], had = new Set();
  for (const s of S) for (const [how, what] of [["sergeant", s.voice], ["key hint", s.hint]]) if (what && !had.has(how + what)) { had.add(how + what); told.push([+s.t.toFixed(0), s.tag, how, what]); }
  out.told = told;
  out.shots = raw.log.filter((l) => l.shot).length;
  out.log = raw.log.filter((l) => l.siege || l.table || l.lobby || l.offered);
  const end = S.at(-1);
  out.ended = { state: stateName(end), floors: end.floors, result: S.find((s) => s.result)?.result ?? null };
  return out;
}

async function main() {
  const label = L.arg("label", "before"), walks = L.arg("walks", "123"), secs = Number(L.arg("secs", "600")), again = L.arg("analyse", "") === "1";
  mkdirSync(RESULTS, { recursive: true });
  const file = `${RESULTS}first-ten-${label}.json`;
  const result = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const s = again ? null : await L.start({ port: 5410 });
  for (const n of walks) {
    const walk = `W${n}`, rawFile = `${L.OUT}first-ten-${label}-${walk}.json`;
    if (!again) {
      const t = Date.now();
      const page = await L.open(s, n === "3" ? "net=local" : "", { viewport: VIEW });
      const loadS = (Date.now() - t) / 1000;
      await page.evaluate(watch);
      const log = [], me = standIn(page, log, rnd(1000 + Number(n))), kept = { samples: [], events: [] };
      // What the page has gathered is taken out of it and put on disk as the walk goes, so that a crash costs nothing.
      const save = async () => {
        const more = await page.evaluate(() => ({ samples: window.__s.samples.splice(0), events: window.__s.events.splice(0) })).catch(() => null);
        if (more) { kept.samples.push(...more.samples); kept.events.push(...more.events); }
        writeFileSync(rawFile, JSON.stringify({ ...kept, log, loadS, errors: page.errors }));
      };
      const timer = setInterval(save, 15000);
      try {
        if (n === "1") await march(page, me, secs, log);
        else if (n === "2") await skirmish(page, me, secs, log);
        else await lobby(page, me, log);
      } catch (e) {
        log.push({ error: String(e).slice(0, 300) });
        console.log(walk, "stopped:", String(e).slice(0, 300));
      }
      clearInterval(timer);
      await save();
      await page.context().close().catch(() => {});
    }
    const raw = JSON.parse(readFileSync(rawFile, "utf8"));
    result[walk] = { ...analyse(walk, raw), pageLoadS: raw.loadS, errors: raw.errors.slice(0, 5), stopped: raw.log.find((l) => l.error)?.error };
    let json = JSON.stringify(result);
    writeFileSync(file, json);
    const r = result[walk];
    console.log(`${walk}: ${r.seconds} s, fps mean ${r.fps.mean} min ${r.fps.min}, under 50 in ${r.fps.shareUnder50}; shots ${r.shots}; words ${JSON.stringify(r.distinctWords)}; file ${json.length} bytes`);
    console.table(r.minutes.map(({ min, buttons, buttonsIn, keys, keysIn }) => ({ min, buttons, buttonsIn, keys, keysIn })));
  }
  await s?.close();
  console.log("DONE");
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
