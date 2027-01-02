// Audit B, item 5: how it feels. From the key to the eye and the ear for every gun and engine, what a hit does, what a miss
// tells, and how much of a battle the view shakes. Real key presses, the page's own clock, the world undrawn (quiet).
//
//   slot measure node tools/audit/feel.mjs label=before part=range      (the practice range: every gun; then events of a known size and distance)
//   slot browser node tools/audit/feel.mjs label=before part=hits       (the range: what a hit does, by what is hit and by what hits it; misses)
//   slot measure node tools/audit/feel.mjs label=before part=giants     (boulder: his throws; knock: a ball in the leg)
//   slot measure node tools/audit/feel.mjs label=before part=great      (a Squire skirmish: the great gun, and hits as a battle tells them)
//   slot measure node tools/audit/feel.mjs label=before part=sieges     (toll and powder: what the sergeant says of a miss)
//   slot browser node tools/audit/feel.mjs label=before part=busy       (a Knight skirmish, minutes 3 to 8)
//   node tools/audit/feel.mjs label=before part=print                   (the tables again, from the file)
// Each run keeps what the results file holds of the other parts: tools/audit/results/feel-<label>.json.
//
// How things are timed. The press is the key event's own time stamp. "Drawn" is the moment the page calls the renderer for it;
// the picture follows at the end of the same page frame. A sound's time is the call plus what it is scheduled ahead (distance
// at 343 m/s and 10 ms); the sound card's own delay comes on top and cannot be measured here. Loudness: the peak of the
// loudest layer of a sound times every gain on its way to the mix (its fall with distance is one of them), read off the audio
// graph as the sound starts; and, rendered offline through the game's own chain, the loudest 50 ms in dB.
// Waits for a reload are run at up to eight times the speed (the worker's own "speed" message); every measured second is at one.
import * as L from "./lib.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";

const RESULTS = fileURLToPath(new URL("./results/", import.meta.url));
export const VIEW = { width: 1024, height: 640 };
/** A gun's slot, and how long its trigger is held where it is charged (ms). */
export const GUNS = { longGun: [0, 0], mortar: [1, 900], chainShot: [2, 0], swivel: [3, 0], trebuchet: [4, 1000], catapult: [5, 800] };
const WALKED = JSON.stringify(Object.fromEntries(["toll", "ford", "powder", "gate", "brothers", "winter", "quoin", "keepfall", "timber", "ninepins", "chandler", "meadow", "ember", "patience", "bucket", "stones", "pay", "seat", "logs", "cairn", "knock", "boulder", "tall"].map((id) => [id, { won: true, seals: [true, false, false], best: 3000, shots: 5, tries: 1 }])));
export const STORE = { "keepfall.march": WALKED, "keepfall.knockTold": "1", "keepfall.difficulty": "squire" };

/** In the page, before the game: the worker in hand, what goes to it and comes back, the keys, and the level of every sound. */
export function early() {
  const B = (window.__B = { log: [], frames: [], sounds: [], tap: null, worker: null, page: null, lastFrame: null, cur: null, ctx: null });
  B.skip = null;
  B.put = (k, o) => { if (B.skip?.has(k)) return; B.log.push({ t: performance.now(), k, ...o }); if (B.log.length > 60000) B.log.splice(0, 20000); };
  for (const [k, n] of [["keydown", "down"], ["keyup", "up"], ["mousedown", "mdown"], ["mouseup", "mup"]]) addEventListener(k, (e) => !e.repeat && B.put(n, { c: e.code ?? `b${e.button}`, ts: e.timeStamp }), { capture: true });
  const W = window.Worker, on = Object.getOwnPropertyDescriptor(W.prototype, "onmessage");
  const TOLD = { 2: "Muzzle", 44: "Pin", 13: "GunOut" };
  window.Worker = class extends W {
    constructor(...a) { super(...a); B.worker ??= this; }
    postMessage(m, ...r) {
      if (m?.t === "input" && m.input.kind !== "aim") B.put("sent", { what: m.input.kind, emp: m.input.emplacement, v: m.input.order ?? m.input.route ?? m.input.first ?? null });
      return super.postMessage(m, ...r);
    }
    get onmessage() { return on.get.call(this); }
    set onmessage(f) {
      B.page = f;
      on.set.call(this, (e) => {
        const m = e.data;
        if (m.t === "frame") {
          B.lastFrame = m;
          for (let i = 0, v = m.frame.events; i < m.frame.eventCount; i++) if (TOLD[v[i * 5]]) B.put("got", { e: TOLD[v[i * 5]], a: v[i * 5 + 1] });
          B.tap?.(m);
        }
        f.call(this, e);
      });
    }
  };
  const AC = window.AudioContext;
  window.AudioContext = class extends AC { constructor(...a) { super(...a); B.ctx ??= this; } };
  const link = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...r) { if (to instanceof AudioNode && !this.__to) this.__to = to; return link.call(this, to, ...r); };
  const ramp = AudioParam.prototype.linearRampToValueAtTime;
  AudioParam.prototype.linearRampToValueAtTime = function (v, t) { this.__peak = Math.max(this.__peak ?? 0, v); return ramp.call(this, v, t); };
  for (const P of [AudioScheduledSourceNode.prototype, AudioBufferSourceNode.prototype]) {
    if (!Object.hasOwn(P, "start")) continue;
    const go = P.start;
    P.start = function (...a) {
      if (B.cur) {
        let g = 1;
        for (let n = this.__to, k = 0; n && !(n instanceof DynamicsCompressorNode) && k < 14; n = n.__to, k++) if (n instanceof GainNode) g *= n.gain.__peak ?? n.gain.value;
        B.cur.l.push([Math.max(0, (a[0] ?? 0) - this.context.currentTime), g]);
      }
      return go.apply(this, a);
    };
  }
}

/** In the page, once it runs: what the renderer is told and does, each frame as it is drawn, and every sound by its name. */
export async function arm() {
  const B = window.__B, S = window.__sandbox, R = S.renderer, $ = (id) => document.getElementById(id);
  const wrap = (o, k, before, after) => { const was = o[k]; o[k] = function (...a) { const c = before?.(a); const r = was.apply(this, a); after?.(a, c); return r; }; };
  const { Sound } = await import("/src/sound.ts");
  for (const k of Object.getOwnPropertyNames(Sound.prototype)) {
    const was = Object.getOwnPropertyDescriptor(Sound.prototype, k).value;
    if (k === "constructor" || typeof was !== "function") continue;
    Sound.prototype[k] = function (...a) {
      if (B.cur || B.deaf) return was.apply(this, a);
      const c = (B.cur = { t: performance.now(), n: k, a: a.filter((v) => typeof v === "number" || typeof v === "string").slice(0, 5), l: [] });
      try { return was.apply(this, a); } finally {
        B.cur = null;
        if (c.l.length) B.sounds.push({ t: c.t, n: c.n, a: c.a, at: 1000 * Math.min(...c.l.map((x) => x[0])), g: Math.max(...c.l.map((x) => x[1])), m: c.l.length });
        if (B.sounds.length > 30000) B.sounds.splice(0, 10000);
      }
    };
  }
  // What a blow throws up, counted as it is laid.
  const n = (B.n = { chips: 0, sparks: 0, strokes: 0, puffs: 0, stars: 0, shocks: 0 });
  for (const [o, k] of [[R.debris, "chips"], [R.sparks, "sparks"], [R.strokes, "strokes"]]) wrap(o, "lay", () => { n[k]++; });
  for (const b of Object.values(R.bursts)) wrap(b, "spawn", () => { n.puffs += b.cfg.per; });
  wrap(R.blink, "spawn", () => { n.stars++; });
  wrap(R.shock, "spawn", () => { n.shocks++; });
  const diff = (was) => Object.fromEntries(Object.keys(n).map((k) => [k, n[k] - was[k]]));
  wrap(R.blows, "strike", () => ({ ...n }), ([, h], was) => B.put("blow", { w: "strike", of: h.of, s: +h.strength.toFixed(3), big: +(h.big ?? 1).toFixed(2), x: h.x, y: h.y, z: h.z, ...diff(was) }));
  wrap(R.blows, "burst", () => ({ ...n }), ([, x, y, z, r, , , of], was) => B.put("blow", { w: "burst", of, s: r, x, y, z, ...diff(was) }));
  wrap(R.blows, "water", () => ({ ...n }), ([, x, y, z, s], was) => B.put("blow", { w: "water", of: "water", s, x, y, z, ...diff(was) }));
  wrap(R.blows, "gun", () => ({ ...n }), ([, kind, p], was) => B.put("flash", { kind, p: [Math.round(p.x), Math.round(p.y), Math.round(p.z)], ...diff(was) }));
  wrap(R, "spawnMuzzle", ([i]) => B.put("muzzle", { a: i }));
  wrap(R.guns, "fire", ([i]) => B.put("gunfire", { a: i }));
  wrap(R, "setTimeScale", ([v]) => B.put("slow", { v }));
  let mark = false, ghost = false;
  wrap(R, "setLandingMarker", ([p]) => { if (!!p !== mark) { mark = !!p; B.put("mark", { on: mark }); } });
  wrap(R, "setGhostTrail", ([p]) => { if (!!p !== ghost) { ghost = !!p; B.put("trail", { on: ghost }); } });
  const EV = { 0: "Impact", 1: "Explosion", 2: "Muzzle", 3: "Blood", 4: "Landed", 13: "GunOut", 14: "GunBack", 20: "MagazineBlew", 21: "MillBlew", 24: "KegBurst", 27: "Topple", 28: "Crush", 29: "Released", 40: "Flare", 41: "Skip", 44: "Pin", 46: "Hill", 48: "Giant" };
  wrap(R, "applyFrame", ([f]) => {
    const l = R.listener();
    for (let i = 0, v = f.events; i < f.eventCount; i++) if (EV[v[i * 5]]) B.put("ev", { e: EV[v[i * 5]], a: v[i * 5 + 1], b: v[i * 5 + 2], c: v[i * 5 + 3], d: v[i * 5 + 4], tick: f.tick, ear: [l.x, l.y, l.z] });
  });
  let cur = 0, pose = { mode: "overview" }, jolt = null, armAt = 0, hand = 0;
  wrap(R, "setWeaponPose", ([i, , , active]) => { if (active) cur = i; });
  wrap(R, "setCamera", ([p]) => { pose = { ...p }; });
  wrap(R, "applyJolt", null, () => { jolt = R.joltSaved.on ? { ...R.joltTmp } : null; });
  wrap(R, "setEngines", ([rows, count]) => { for (let i = 0; i < count; i++) if (rows[i * 67] === cur) armAt = rows[i * 67 + 1] === 0 ? 0 : 2 * Math.asin(Math.max(-1, Math.min(1, rows[i * 67 + 5]))); });
  wrap(R, "setGiants", ([rows, count]) => {
    B.giants = { rows: rows.slice(0, count * 132), count };
    for (let i = 0; i < count; i++) { const o = i * 132; if (rows[o + 5]) { const p = (k, c) => rows[o + 8 + k * 7 + c]; hand = Math.hypot(p(8, 0) - p(1, 0), p(8, 1) - p(1, 1), p(8, 2) - p(1, 2)) + 10 * (p(8, 1) - p(1, 1)); } }
  });
  // One row a page frame, after it has been drawn: [0 time, 1 gun, 2 mode, 3 turn and 4 tip of the view off the gun's lay (rad), 5 field of view asked, 6 shown, 7 jolt tip (rad), 8 jolt field of view, 9 jolt back (m), 10 carriage back or bed down (m), 11 barrel kick (rad), 12 an engine's arm (rad), 13 lay yaw, 14 lay pitch, 15 time scale, 16 a giant's hand].
  wrap(R, "render", null, () => {
    const k = S.knock.aims[cur] ?? { yaw: 0, pitch: 0 }, s = pose.mode === "sight";
    B.frames.push([performance.now(), cur, s ? 0 : pose.mode === "free" ? 1 : pose.mode === "follow" ? 3 : 2, s ? pose.yaw - k.yaw : 0, s ? pose.pitch - k.pitch : 0, pose.fov ?? 0, R.fov(), jolt?.pitch ?? 0, jolt?.fov ?? 0, jolt?.back ?? 0, R.guns.slide(cur), R.guns.find(cur)?.pitchKick ?? 0, armAt, k.yaw, k.pitch, S.timeScale, hand]);
    if (B.frames.length > 60000) B.frames.splice(0, 20000);
  });
  // What the page shows, as it changes.
  const say = (el, f, o = { attributes: true, childList: true, subtree: true, characterData: true }) => {
    const e = typeof el === "string" ? document.querySelector(el) : el;
    if (!e) return;
    let was = "";
    new MutationObserver(() => { const v = f(e).replace(/\s+/g, " ").trim(); if (v !== was) B.put("dom", { el: e.id || e.className.split(" ")[0], v: (was = v) }); }).observe(e, o);
  };
  const text = (e) => (e.hidden ? "" : e.textContent || "open"), kids = { childList: true, subtree: true, characterData: true };
  for (const id of ["tally", "trick", "impact", "ride-hint", "note", "feat-toast"]) say($(id), id === "impact" ? (e) => (e.hidden ? "" : "open") : text);
  say(".f-voice", (e) => (e.classList.contains("in") ? e.textContent : ""));
  say($("floats"), (e) => e.textContent, kids);
  say($("feed"), (e) => e.textContent, kids);
  say($("underfire"), (e) => (e.classList.length > 1 ? e.className : ""), { attributes: true });
  new MutationObserver(() => { const e = $("hitmark"); if (e.classList.contains("on")) B.put("hitmark", { v: e.className.replace(/hitmark|on|k-/g, "").trim() }); }).observe($("hitmark"), { attributes: true, attributeFilter: ["class"] });
  // An event as a frame of the worker's would carry it, through the page's own handling of one.
  B.inject = (events) => {
    const m = B.lastFrame, ev = new Float32Array(events.flat());
    const t = performance.now();
    B.page({ data: { ...m, match: null, frame: { ...m.frame, events: ev, eventCount: events.length, terrain: [] } } });
    return t;
  };
  B.speed = (factor) => B.worker.postMessage({ t: "speed", factor });
  /** How the view was shaken from t0 to t1, against what it was just before: degrees of turn, of field of view asked for and shown, and for how long. */
  B.shake = (t0, t1) => {
    const F = B.frames, a = F.filter((f) => f[0] >= t0 - 250 && f[0] < t0 && f[2] === 0), w = F.filter((f) => f[0] >= t0 && f[0] < t1 && f[2] === 0);
    if (!a.length || !w.length) return null;
    const mid = (k) => a.map((f) => f[k]).sort((p, q) => p - q)[a.length >> 1], b = [3, 4, 5, 6].map(mid), D = 180 / Math.PI;
    const turn = w.map((f) => [f[0] - t0, Math.hypot(f[3] - b[0], f[4] - b[1]) * D]), last = (v) => turn.filter((q) => q[1] > v).pop()?.[0] ?? 0;
    return { turn: Math.max(...turn.map((q) => q[1])), past015: last(0.15), past005: last(0.05), fovAsked: Math.max(...w.map((f) => f[5] - b[2])), fovShown: Math.max(...w.map((f) => f[6] - b[3])), tipJolt: Math.max(...w.map((f) => f[7])) * D, fovJolt: Math.max(...w.map((f) => f[8])), frames: w.length };
  };
  /** Sounds from t0 to t1 by name: when the first of them is heard (ms after t0), how many, the loudest. With a place: only those made within `near` metres of it, and those that have none. */
  B.heard = (t0, t1, at = null, near = 0) => {
    const by = {};
    for (const q of B.sounds) if (q.t >= t0 - 6 && q.t < t1) {
      const p = q.a.filter((v) => typeof v === "number");
      if (at && near && p.length >= 3 && Math.hypot(p[0] - at[0], p[2] - at[2]) > near) continue;
      const k = (by[q.n + (q.n === "ui" ? `:${q.a[0]}` : "")] ??= { ms: 1e9, n: 0, g: 0, s: null }); k.ms = Math.min(k.ms, Math.max(0, q.t - t0) + q.at); k.n++; if (q.g > k.g) { k.g = q.g; k.s = q.a; } }
    return by;
  };
  B.start = (t) => { B.log = B.log.filter((e) => e.t >= t); B.sounds = B.sounds.filter((e) => e.t >= t); };
}

// ---------------------------------------------------------------------------- in Node
export const num = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? null : +v.toFixed(d));
export const median = (a) => { const s = a.filter((v) => v !== null && v !== undefined && Number.isFinite(v)).sort((p, q) => p - q); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };
const worst = (a) => { const s = a.filter((v) => v !== null && v !== undefined && Number.isFinite(v)); return s.length ? Math.max(...s) : null; };
export const mw = (a, d = 1) => [num(median(a), d), num(worst(a), d), a.filter((v) => v !== null && v !== undefined && Number.isFinite(v)).length];

/** A page of the game with everything above in it. */
export async function openPage(s, hash, { store = STORE, ...o } = {}) {
  const s2 = { port: s.port, browser: { newContext: async (c) => { const x = await s.browser.newContext(c); await x.addInitScript(early); return x; } } };
  const page = await L.open(s2, hash, { store, viewport: VIEW, ...o });
  await page.evaluate(arm);
  // (The impact cam keeps shut while the page is at its slowest picture, as it is after loading here. A player's is not.)
  await page.evaluate(() => window.__sandbox.impactIgnorePacer(true));
  // Sound starts with the first key; a key that does nothing.
  await page.keyboard.press("F7");
  await page.waitForFunction(() => window.__B.ctx?.state === "running" && window.__B.lastFrame, null, { timeout: 120000, polling: 100 });
  return page;
}
export async function rate(page, ms = 2000) {
  const at = () => page.evaluate(() => [window.__sandbox.frames, performance.now()]);
  const a = await at();
  await L.sleep(ms);
  const b = await at();
  return Math.round(((b[0] - a[0]) * 1000) / (b[1] - a[1]));
}
/** Until a slot's gun is loaded (and nothing of the last shot holds the view): the wait goes by quickly, its last second and a half does not. */
export async function ready(page, slot, { fast = true, most = 90000 } = {}) {
  const left = () => page.evaluate((i) => window.__sandbox.reload[i] ?? 0, slot);
  if (fast && (await left()) > 130) {
    await page.evaluate(() => window.__B.speed(8));
    await page.waitForFunction((i) => (window.__sandbox.reload[i] ?? 0) <= 95, slot, { timeout: most, polling: 20 });
    await page.evaluate(() => window.__B.speed(1));
  }
  await page.waitForFunction((i) => (window.__sandbox.reload[i] ?? 0) <= 0, slot, { timeout: most, polling: 15 });
}
const since = (page, f, arg, timeout = 15000) => page.waitForFunction(f, arg, { timeout, polling: 15 }).then(() => true, () => false);

/** One shot's times, in ms from the press (or from letting go). Runs in the page. */
function times({ t0, slot, charged }) {
  const B = window.__B, G = B.log.filter((e) => e.t >= t0), ev = (f) => G.find(f);
  const z = ev((e) => e.k === (charged ? "up" : "down") && e.c === "Space")?.ts;
  if (z === undefined) return null;
  const F = B.frames.filter((f) => f[1] === slot), before = F.filter((f) => f[0] < z).pop() ?? F[0], after = F.filter((f) => f[0] >= z);
  const at = (e) => (e ? e.t - z : null), D = 180 / Math.PI, kind = window.__sandbox.renderer.emplacementList.find((e) => e.id === slot)?.weapon, tip = slot === 1 ? 0 : 1; // (A mortar's tip follows its needle: only its turn is the jump.)
  const sent = ev((e) => e.k === "sent" && e.what === "fire" && e.t >= z - 1), got = ev((e) => e.k === "got" && e.a === slot && (e.e === "Pin" || e.e === "Muzzle") && e.t >= z), leaves = ev((e) => e.k === "got" && e.a === slot && e.e === "Muzzle" && e.t >= z);
  const drawn = ev((e) => e.k === "gunfire" && e.a === slot && e.t >= z) ?? ev((e) => e.k === "muzzle" && e.a === slot && e.t >= z), out = ev((e) => e.k === "muzzle" && e.a === slot && e.t >= z), flash = out ? ev((e) => e.k === "flash" && e.t >= out.t - 1 && e.t < out.t + 6) : null;
  const own = B.sounds.filter((q) => q.t >= z && (q.n === "fire" || q.n === "pin") && q.a[0] === kind), snd = own[0], boom = own.find((q) => q.n === "fire");
  const move = after.find((f) => Math.abs(f[10] - before[10]) > 1e-4 || Math.abs(f[11] - before[11]) > 1e-5 || Math.abs(f[12] - before[12]) > 2e-3), most = after.reduce((m, f) => (f[10] > m[10] ? f : m), after[0]);
  const from = drawn ? drawn.t : z, base = F.filter((f) => f[0] < from).pop() ?? before, turned = F.find((f) => f[0] >= from - 1 && Math.abs(f[13] - base[13]) + tip * Math.abs(f[14] - base[14]) > 1e-6), still = F.filter((f) => f[0] >= from && f[0] < from + 400).pop();
  const jolt = after.find((f) => f[7] !== 0 || f[8] !== 0), hand = after.find((f) => Math.abs(f[16] - before[16]) > 2.5);
  const span = B.frames.filter((f) => f[0] >= z - 200 && f[0] < z + 800);
  return {
    sent: at(sent), got: at(got), drawn: at(drawn), sound: snd ? snd.t - z + snd.at : null, soundCall: snd ? snd.t - z : null, soundName: snd?.n ?? "", boom: boom ? boom.t - z + boom.at : null, leaves: at(leaves), out: at(out), flash: at(flash),
    moves: move ? move[0] - z : null, most: most ? most[0] - z : null, back: most ? most[10] : null,
    knock: turned ? turned[0] - z : null, knockDeg: still ? Math.hypot(still[13] - base[13], tip * (still[14] - base[14])) * D : null,
    jolt: jolt ? jolt[0] - z : null, joltTip: Math.max(0, ...after.map((f) => f[7])) * D, joltFov: Math.max(0, ...after.map((f) => f[8])), hand: hand ? hand[0] - z : null,
    worker: drawn && sent ? drawn.t - sent.t : null, level: boom?.g ?? null, fps: span.length > 1 ? ((span.length - 1) * 1000) / (span[span.length - 1][0] - span[0][0]) : null,
  };
}
/** Take a gun, lay it, wait until it is loaded, press (and hold), and say when everything happened. */
async function timed(page, slot, hold, aim, after = 700) {
  await page.evaluate(([i, p]) => { const S = window.__sandbox; S.select(i); if (p) S.aimAtPoint(i, ...p); }, [slot, aim]);
  await ready(page, slot);
  await L.sleep(350);
  const t0 = await page.evaluate(() => performance.now());
  await page.keyboard.down("Space");
  await L.sleep(hold || 70);
  await page.keyboard.up("Space");
  const ok = await since(page, ([t, i]) => window.__B.log.some((e) => e.k === "muzzle" && e.a === i && e.t > t), [t0, slot], 20000);
  await L.sleep(after);
  return ok ? page.evaluate(times, { t0, slot, charged: hold > 0 }) : null;
}
const COLS = ["sent", "got", "drawn", "sound", "moves", "flash", "knock", "jolt", "worker"];
function gunRow(list) {
  const q = list.filter(Boolean), o = { shots: q.length, fps: [num(Math.min(...q.map((x) => x.fps)), 0), num(median(q.map((x) => x.fps)), 0)] };
  for (const k of [...COLS, "most", "boom", "leaves", "out", "hand"]) o[k] = mw(q.map((x) => x[k]));
  for (const k of ["back", "knockDeg", "joltTip", "joltFov", "level"]) o[k] = num(median(q.map((x) => x[k])), 3);
  o.firstSound = q[0]?.soundName ?? "";
  return o;
}

// ---- the range: every gun, ten times
async function guns(page, out, shots = 10) {
  const field = { trebuchet: [-10, 0, -60], mortar: [6, 0, -70], catapult: [12, 0, -85], longGun: [3, 0, -60], chainShot: [-9, 0, -75], swivel: [14, 0, -95] };
  const got = Object.fromEntries(Object.keys(GUNS).map((k) => [k, []]));
  for (let i = 0; i < shots; i++) for (const k of ["trebuchet", "mortar", "catapult", "longGun", "chainShot", "swivel"]) got[k].push(await timed(page, GUNS[k][0], GUNS[k][1], field[k]));
  out.guns = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, gunRow(v)]));
  out.audio = await page.evaluate(() => ({ state: window.__B.ctx.state, baseLatencyMs: 1000 * window.__B.ctx.baseLatency, outputLatencyMs: 1000 * (window.__B.ctx.outputLatency ?? 0), rate: window.__B.ctx.sampleRate }));
}

// ---- events of a known size and distance, through the page's own code
/** In the page: one event `d` metres in front of the eye. Landed by the range's trebuchet (slot 4), a Muzzle of the great gun's place. */
function inject([what, d, s]) {
  const B = window.__B, l = window.__sandbox.renderer.listener(), x = l.x + l.fx * d, y = l.y + l.fy * d, z = l.z + l.fz * d;
  B.inject([{ burst: [1, x, y, z, 4.6], stone: [4, 4, x, y, z], ball: [0, x, y, z, s ?? 1], great: [2, 9, 9e5, 1, 0], step: [48, 0, 1, x, z], knee: [48, 0, 3, x, z], falls: [48, 0, 5, x, z], lies: [48, 0, 6, x, z], keep: [29, d, 100, 50, 0] }[what]]);
  return performance.now();
}
async function shaken(page, what, d, times, ms = 1300) {
  const got = [];
  for (let i = 0; i < times; i++) {
    const t = await page.evaluate(inject, [what, d]);
    await L.sleep(ms);
    got.push(await page.evaluate(([t, ms]) => { const B = window.__B, e = B.log.find((q) => q.t >= t && q.k === "ev"); return B.shake(e?.t ?? t, (e?.t ?? t) + ms - 100); }, [t, ms]));
  }
  const q = got.filter(Boolean), m = (k, dp = 2) => num(median(q.map((x) => x[k])), dp);
  return { turn: m("turn"), most: num(worst(q.map((x) => x.turn)), 2), ms015: m("past015", 0), ms005: m("past005", 0), fovAsked: m("fovAsked"), fovShown: m("fovShown"), n: q.length };
}
async function table(page, out) {
  await page.evaluate(() => { const S = window.__sandbox; S.select(0); S.aimAt(0, 0, 0.03); });
  await L.sleep(600);
  const t = (out.shake = { fps: await rate(page) });
  for (const d of [10, 40, 80, 130]) t[`burst ${d} m`] = await shaken(page, "burst", d, 6);
  for (const d of [10, 40, 80, 130]) t[`two tonne stone lands ${d} m`] = await shaken(page, "stone", d, 5);
  t["ball on the keep, 130 m"] = await shaken(page, "ball", 130, 3);
  t["great gun fires, 89 m"] = await shaken(page, "great", 0, 4);
  for (const d of [10, 40, 70]) t[`giant steps ${d} m`] = await shaken(page, "step", d, 4);
  for (const k of ["knee", "falls"]) t[`giant ${k} 40 m`] = await shaken(page, k, 40, 3);
  t["giant lies 40 m"] = await shaken(page, "lies", 40, 2, 3600);
  t["their keep let go"] = await shaken(page, "keep", 0, 3, 3600);
  t["our keep let go"] = await shaken(page, "keep", 5, 3, 3600);
  // What is thrown up by a blow of a given strength: eight of each, averaged, at full quality and at Low.
  out.thrown = await page.evaluate(async () => {
    const B = window.__B, R = window.__sandbox.renderer, V = await import("/src/render/voices.ts"), was = R.blows.share, o = {};
    const go = (f) => { const a = { ...B.n }; for (let i = 0; i < 8; i++) f(0.06 + i * 0.117); return Object.fromEntries(Object.keys(a).map((k) => [k, +((B.n[k] - a[k]) / 8).toFixed(1)])); };
    const strike = (of, strength, big = 1) => go((c) => R.blows.strike(R.now, { x: 6, y: of === "earth" ? 0.1 : 5, z: of === "earth" ? -50 : -16.7, of, strength, big, way: { x: 0, y: -0.1, z: 0.99 }, face: of === "earth" ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: -1 } }, c));
    for (const [name, share] of [["full", 1], ["low", 0.55]]) {
      R.blows.share = share;
      const r = (o[name] = {});
      for (const of of share === 1 ? ["stone", "brick", "earth"] : ["stone"]) for (const s of [0.15, 0.3, 0.6, 1]) r[`${of} ${s}`] = strike(of, s);
      r["great stone on stone (0.51, big 1.6)"] = strike("stone", 0.51, V.bigness(0.56));
      r["shell on earth (r 4.6)"] = go((c) => R.blows.burst(R.now, 6, 0.3, -50, 4.6, 0, false, "earth", undefined, c));
    }
    R.blows.share = was;
    return o;
  });
  // The same blows heard: each rendered alone through the game's own chain at the default volume, d metres away.
  out.loud = await page.evaluate(async () => {
    const B = window.__B, { Sound } = await import("/src/sound.ts"), o = {};
    B.deaf = true;
    const one = async (f) => {
      const ctx = new OfflineAudioContext(2, 48000 * 3, 48000), s = new Sound();
      s.volume = 0.8; s.muted = false;
      s.unlock(ctx);
      for (const k of ["windGain", "rumbleGain"]) { s[k]?.disconnect(); s[k] = null; }
      s.ear = { x: 0, y: 0, z: 0, rx: -1, ry: 0, rz: 0, fx: 0, fy: 0, fz: 1 };
      f(s);
      const b = await ctx.startRendering(), a = b.getChannelData(0), c = b.getChannelData(1), W = 2400;
      let most = 0, peak = 0;
      for (let i = 0; i + W <= a.length; i += W / 2) { let e = 0; for (let j = i; j < i + W; j++) { e += a[j] * a[j] + c[j] * c[j]; const p = Math.max(Math.abs(a[j]), Math.abs(c[j])); if (p > peak) peak = p; } most = Math.max(most, e / (2 * W)); }
      return [10 * Math.log10(most + 1e-12), 20 * Math.log10(peak + 1e-9)];
    };
    const list = {
      "pellet on stone (0.15)": (d) => (s) => s.impact(0, 0, d, 0.15), "great stone on stone (0.51)": (d) => (s) => s.impact(0, 0, d, 0.51), "chain ball on stone (0.55)": (d) => (s) => s.impact(0, 0, d, 0.55), "ball on stone (1)": (d) => (s) => s.impact(0, 0, d, 1),
      "shell bursts": (d) => (s) => { s.explosion(0, 0, d, 4.6, 1); s.impact(0, 0, d, 1); },
      "pellet on turf (0.3)": (d) => (s) => s.earthHit(0, 0, d, 0.3), "ball on turf (0.85)": (d) => (s) => s.earthHit(0, 0, d, 0.85), "great stone on turf (1.4)": (d) => (s) => s.earthHit(0, 0, d, 1.4),
      "ball on a giant": (d) => (s) => s.giantHit(0, 0, d, 1), "man struck": (d) => (s) => s.thud(0, 0, d, 1), "gun struck": (d) => (s) => { s.woodHit(0, 0, d, 1); s.impact(0, 0, d, 0.6); },
    };
    for (const k in list) { o[k] = {}; for (const d of [40, 115]) { const r = []; for (let i = 0; i < 3; i++) r.push(await one(list[k](d))); r.sort((p, q) => p[0] - q[0]); o[k][d] = r[1].map((v) => +v.toFixed(1)); } }
    for (const k of ["longGun", "mortar", "chainShot", "swivel", "trebuchet", "catapult", "bombard", "giant"]) { const r = []; for (let i = 0; i < 3; i++) r.push(await one((s) => s.fire(k, 0, 0, 4, k !== "trebuchet" && k !== "catapult" && k !== "giant"))); r.sort((p, q) => p[0] - q[0]); o[`fires: ${k}`] = { own: r[1].map((v) => +v.toFixed(1)) }; }
    B.deaf = false;
    return o;
  });
}

// ---- what a shot does, and what it tells
/** In the page: the lay that puts a flat gun's shot on a point in the wind as it is now (and the seconds it takes to get there). */
export async function gunnery(root) {
  const B = window.__B, S = window.__sandbox, R = S.renderer, sim = await import(/* @vite-ignore */ `/@fs${root}packages/sim/src/index.ts`), con = await import(/* @vite-ignore */ `/@fs${root}packages/content/src/index.ts`);
  B.con = con;
  B.gun = (i) => R.emplacementList.find((e) => e.id === i);
  B.lay = (i, x, y, z) => {
    const e = B.gun(i), w = con.weaponOf(e), coef = sim.flightCoef(w.projectile), D = Math.hypot(x - e.x, z - e.z), ux = (x - e.x) / D, uz = (z - e.z) / D, f = B.lastFrame.frame;
    let yaw = Math.atan2(ux, uz), pitch = Math.atan2(y - e.y, D) + (0.5 * 9.81 * (w.projectile.gravity ?? 1) * D) / (w.speed * w.speed), at = 0;
    for (let k = 0; k < 9; k++) {
      const d = sim.aimDir(yaw, pitch), p = sim.predictPath(sim.muzzle(e, yaw, pitch), [d[0] * w.speed, d[1] * w.speed, d[2] * w.speed], null, f.windX, f.windZ, coef, 12, 1), n = p.length / 3;
      const along = (j) => (p[j * 3] - e.x) * ux + (p[j * 3 + 2] - e.z) * uz;
      let j = 1;
      while (j < n - 1 && along(j) < D) j++;
      const a = along(j - 1), t = (D - a) / (along(j) - a || 1), q = [0, 1, 2].map((c) => p[j * 3 - 3 + c] + (p[j * 3 + c] - p[j * 3 - 3 + c]) * t);
      at = (j - 1 + t) / 60;
      yaw -= ((q[0] - x) * uz - (q[2] - z) * ux) / D;
      pitch -= (q[1] - y) / D;
    }
    S.aimAt(i, yaw, pitch);
    const got = S.knock.aims[i];
    return { at, ok: Math.abs(got.yaw - yaw) + Math.abs(got.pitch - pitch) < 1e-3 };
  };
}
/** Everything that came of a shot, from when it touched something. Runs in the page. `near`: only what the worker told within so many metres of there. */
function told({ t0, slot, secs = 6, near = 0 }) {
  const B = window.__B, G = B.log.filter((e) => e.t >= t0), evs = G.filter((e) => e.k === "ev"), fired = evs.find((e) => e.e === "Muzzle" && e.a === slot);
  if (!fired) return null;
  const land = evs.find((e) => e.e === "Landed" && e.a === slot && e.t >= fired.t), at = land ? [land.b, land.c, land.d] : null;
  const place = (e) => (e.e === "Impact" || e.e === "Explosion" || e.e === "Blood" || e.e === "Skip" ? [e.a, e.b, e.c] : null);
  const ours = (e) => { const p = place(e); return !p || !near || !at || Math.hypot(p[0] - at[0], p[1] - at[1], p[2] - at[2]) < near; };
  const first = evs.find((e) => e.t >= fired.t && ["Impact", "Explosion", "Blood", "GunOut", "Skip", "Landed"].includes(e.e) && ours(e)) ?? evs.find((e) => e.t >= fired.t && e.e === "Giant" && (e.b & 31) === 2);
  if (!first) return null;
  const tc = first.t, T = (e) => Math.round(e.t - tc), e1 = tc + secs * 1000, o = { flight: Math.round(tc - fired.t), at: at?.map((v) => +v.toFixed(1)) ?? null, far: at ? Math.round(Math.hypot(at[0] - first.ear[0], at[1] - first.ear[1], at[2] - first.ear[2])) : null };
  o.told = {};
  for (const e of evs) if (e.t >= tc - 1 && e.t < tc + 2500 && ours(e)) { const k = e.e === "Giant" ? `Giant ${e.b & 31}${(e.b & 31) === 2 ? ` part ${e.b >> 5} (${e.c.toFixed(0)})` : ""}` : e.e; const q = (o.told[k] ??= [0, 0]); q[0]++; if (e.e === "Impact" || e.e === "Blood") q[1] = Math.max(q[1], +e.d.toFixed(2)); }
  const sec = (a, b) => { const m = { strikes: 0, chips: 0, sparks: 0, strokes: 0, puffs: 0 }; for (const e of G) if (e.k === "blow" && e.t >= a && e.t < b && (!near || !at || Math.hypot(e.x - at[0], e.z - at[2]) < near)) { m.strikes++; for (const k of ["chips", "sparks", "strokes", "puffs"]) m[k] += e[k]; } return m; };
  o.blow = sec(tc - 5, tc + 120);
  o.after = sec(tc + 120, tc + 3000);
  o.heard = Object.fromEntries(Object.entries(B.heard(tc, Math.min(e1, tc + 4000), at, near)).map(([k, v]) => [k, [Math.round(v.ms), v.n, +v.g.toFixed(3)]]));
  const sh = B.shake(tc, tc + 1500);
  o.shake = sh ? { turn: +sh.turn.toFixed(2), ms015: Math.round(sh.past015), fovAsked: +sh.fovAsked.toFixed(2), fovShown: +sh.fovShown.toFixed(2) } : null;
  o.hitmark = G.filter((e) => e.k === "hitmark" && e.t >= fired.t && e.t < e1).map((e) => [T(e), e.v]);
  o.slow = G.filter((e) => e.k === "slow" && e.t >= tc && e.t < e1).map((e) => [T(e), e.v]);
  // What the page showed: what, from when, and how long it stayed (null: it was still there when the watching stopped).
  o.page = [];
  const open = {};
  for (const e of G) {
    if ((e.k !== "dom" && e.k !== "mark" && e.k !== "trail") || e.t >= e1) continue;
    const k = e.k === "dom" ? e.el : e.k, v = e.k === "dom" ? e.v : e.on ? "on" : "";
    if (open[k]) { open[k][2] = Math.round(e.t - open[k][4]); delete open[k]; }
    if (v && e.t >= fired.t) { const r = [k, T(e), null, v.slice(0, 90), e.t]; o.page.push(r); open[k] = r; }
  }
  o.page = o.page.filter((r) => r[1] + (r[2] ?? 1e9) > 0).map((r) => r.slice(0, 4));
  return o;
}
/** Fire a flat gun at a point (or a charged one at a distance), and say what came of it. `lead`: where it will be by then, in the page. */
async function shoot(page, slot, p, { secs = 6, near = 0, before = null } = {}) {
  await page.evaluate((i) => window.__sandbox.select(i), slot);
  await ready(page, slot);
  await L.sleep(250);
  const charged = await page.evaluate((i) => { const w = window.__B.gun(i).weapon; return w === "mortar" || w === "trebuchet" || w === "catapult" || w === "giant" ? w : ""; }, slot);
  let t0;
  if (!charged) {
    const ok = await page.evaluate(([i, p]) => window.__B.lay(i, ...p).ok, [slot, p]);
    if (!ok) return { unreachable: true };
    await L.sleep(60);
    t0 = await page.evaluate(([i, p]) => { window.__B.lay(i, ...p); return performance.now(); }, [slot, p]);
    await page.keyboard.press("Space", { delay: 60 });
  } else {
    // The needle for that distance: its scale is even, so two readings of it will do. Let go by the hook, exactly there; the sling at 45 degrees.
    const at = async (n) => { await page.evaluate((n) => window.__sandbox.holdCharge(n), n); await L.sleep(90); return page.evaluate(() => window.__sandbox.chargeRange); };
    const D = await page.evaluate(([i, x, z]) => { const e = window.__B.gun(i), S = window.__sandbox; S.aimAt(i, Math.atan2(x - e.x, z - e.z), 0.9); return Math.hypot(x - e.x, z - e.z); }, [slot, p[0], p[2]]);
    const a = await at(0), b = await at(1), n = Math.max(0, Math.min(1, (D - a) / (b - a)));
    t0 = await page.evaluate(([n, k]) => { const S = window.__sandbox, t = performance.now(); S.holdCharge((n * k) / 1.8); S.holdCharge(null); return t; }, [n, { mortar: 1.8, giant: 1.8, trebuchet: 2.6, catapult: 1.5 }[charged]]);
    if (charged === "trebuchet") { await since(page, () => window.__sandbox.swing.on, null, 4000); await page.evaluate(() => window.__sandbox.letGo(45)); }
  }
  await since(page, ([t, i]) => window.__B.log.some((e) => e.k === "ev" && e.e === "Landed" && e.a === i && e.t > t), [t0, slot], 16000);
  await L.sleep(secs * 1000 + 100);
  return page.evaluate(told, { t0, slot, secs, near });
}
const few = (v) => (v ? { ...v, page: v.page?.slice(0, 14) } : v);

/** On the range, where nothing else makes a sound: a hit on each thing, each size of shot, and the misses. */
async function hits(page, out) {
  await page.evaluate(gunnery, L.ROOT);
  const H = (out.hits = { fps: await rate(page) });
  const go = async (name, slot, p, o) => { (H[name] ??= []).push(few(await shoot(page, slot, p, o))); };
  for (const x of [7.5, -7.5, 9]) await go("ball, wall", 0, [x, 5, -16.7]);
  for (const x of [0, 2, -2]) await go("ball, keep", 0, [x, 11.5, -6]);
  for (let i = 0; i < 3; i++) await go("ball, their gun", 0, [0, 9.7, -16.4]);
  for (const x of [20, 24, 28]) await go("ball, meadow", 0, [x, 0, -62]);
  for (const x of [8, 10]) await go("pellets, wall", 3, [x, 5, -16.7], { secs: 3 });
  for (const x of [20, 24]) await go("pellets, meadow", 3, [x, 0, -95], { secs: 3 });
  for (const x of [-9, -8]) await go("chain, wall", 2, [x, 5, -16.7], { secs: 3 });
  for (const x of [8, -8]) await go("shell, wall", 1, [x, 9, -15.6], { secs: 4 });
  await go("shell, keep", 1, [0, 14, -2], { secs: 4 });
  for (const x of [20, 25]) await go("shell, meadow", 1, [x, 0, -60], { secs: 4 });
  for (const x of [-10, -7]) await go("stone, wall", 4, [x, 4, -16.7], { secs: 4 });
  await go("stone, keep", 4, [-2, 10, -5], { secs: 4 });
  for (const x of [-26, -30]) await go("stone, meadow", 4, [x, 0, -40], { secs: 4 });
  await go("stones, meadow", 5, [14, 0, -80], { secs: 3 });
}
/** A miss by five metres, short, long and to the right of a place on the open meadow. */
async function misses(page, out) {
  const M = (out.misses = { fps: await rate(page) });
  for (const [gun, slot] of [["long gun", 0], ["mortar", 1]]) {
    const T = [18, 0, -45], e = await page.evaluate((i) => { const g = window.__B.gun(i); return [g.x, g.z]; }, slot), d = Math.hypot(T[0] - e[0], T[2] - e[1]), ux = (T[0] - e[0]) / d, uz = (T[2] - e[1]) / d;
    for (const [name, a, r] of [["short", -5, 0], ["long", 5, 0], ["right", 0, 5]]) for (let i = 0; i < 2; i++) {
      const q = await shoot(page, slot, [T[0] + ux * a - uz * r, 0, T[2] + uz * a + ux * r]);
      if (q?.at) { const ox = q.at[0] - T[0], oz = q.at[2] - T[2]; q.over = num(ox * ux + oz * uz); q.right = num(-ox * uz + oz * ux); }
      (M[`${gun}, ${name}`] ??= []).push(few(q));
    }
  }
}

// ---- giants: what yours throws, and a ball in the leg of one of theirs
async function giants(page, out) {
  await page.evaluate(gunnery, L.ROOT);
  const up = () => since(page, () => window.__B.frames[window.__B.frames.length - 1][1] === 10 && window.__B.giants?.count > 0, null, 60000);
  await up();
  const got = [], fell = [];
  for (let i = 0; i < 10; i++) {
    if (!(await up())) break;
    const t0 = await page.evaluate(() => performance.now()), q = await timed(page, 10, 900, null, 300);
    if (!q) continue;
    got.push(q);
    await since(page, (t) => window.__B.log.some((e) => e.k === "ev" && e.e === "Landed" && e.a === 10 && e.t > t), t0, 9000);
    await L.sleep(i < 3 ? 4200 : 300);
    if (i < 3) fell.push(few(await page.evaluate(told, { t0, slot: 10, secs: 4, near: 14 })));
  }
  out.guns = { giant: gunRow(got) };
  out.hisStone = fell;
  out.flashOfHis = await page.evaluate(() => window.__B.log.filter((e) => e.k === "flash").slice(-1).map((e) => [e.kind, e.p])[0] ?? null);
  // The Knock: he comes down the road; both long guns, at his shins, when he is over the stream.
  await page.evaluate(() => { window.__B.giants = null; window.__sandbox.startMode("siege", undefined, undefined, "knock"); });
  await since(page, () => window.__sandbox.match?.siege && window.__sandbox.match.tick > 20 && window.__B.giants?.count > 0, null, 120000);
  const him = () => page.evaluate(() => { const g = window.__B.giants; for (let i = 0; i < (g?.count ?? 0); i++) { const o = i * 132, r = g.rows; if (r[o + 1] === 0 && r[o + 2] < 2) return { t: performance.now(), mode: r[o + 2], x: r[o + 8], y: r[o + 9], z: r[o + 10] }; } return null; });
  const legs = (out.leg = []);
  for (let i = 0; i < 9 && legs.length < 5; i++) {
    const slot = i % 2 ? 4 : 0;
    await page.evaluate((i) => window.__sandbox.select(i), slot);
    let h = null;
    for (let k = 0; k < 200; k++) {
      h = await him();
      if (h && h.mode === 0 && h.z < -58 && h.z > -125) break;
      await page.evaluate((v) => window.__B.speed(v), 5);
      await L.sleep(120);
    }
    await page.evaluate(() => window.__B.speed(1));
    if (!h) break;
    await ready(page, slot);
    await L.sleep(200);
    const a = await him();
    await L.sleep(350);
    const b = await him();
    if (!a || !b) continue;
    const t0 = await page.evaluate(([i, a, b]) => {
      const B = window.__B, R = window.__sandbox.renderer, v = [(b.x - a.x) / ((b.t - a.t) / 1000), (b.z - a.z) / ((b.t - a.t) / 1000)], gone = (performance.now() - b.t) / 1000 + 0.12;
      let at = 0.6;
      for (let k = 0; k < 3; k++) { const x = b.x + v[0] * (at + gone), z = b.z + v[1] * (at + gone); at = B.lay(i, x + 0.66, R.groundAt(x, z) + 1.35, z).at; }
      return performance.now();
    }, [slot, a, b]);
    await page.keyboard.press("Space", { delay: 60 });
    await L.sleep(5600);
    const r = await page.evaluate(told, { t0, slot, secs: 5, near: 0 });
    if (r && Object.keys(r.told).some((k) => k.startsWith("Giant 2"))) legs.push(few(r));
  }
}

// ---- a skirmish against the Squire: the great gun, and hits as a battle tells them
async function great(page, out) {
  await page.evaluate(gunnery, L.ROOT);
  await since(page, () => window.__sandbox.match?.tick > 30 && window.__sandbox.match.road?.hill, null, 60000);
  const men = () => page.evaluate(() => { const h = window.__B.con.hillAt(1); window.__sandbox.spawn(1, 12, h.x, h.z); });
  const hold = async () => {
    for (let k = 0; k < 5; k++) {
      if (await page.evaluate(() => window.__sandbox.match.road.hill.holder === 1)) return true;
      await men();
      await page.evaluate(() => window.__B.speed(6));
      await since(page, () => window.__sandbox.match.road.hill.holder === 1, null, 20000);
      await page.evaluate(() => window.__B.speed(1));
    }
    return false;
  };
  const got = [], n = Number(L.arg("shots", "10"));
  const t = (out.battle = {});
  const go = async (name, slot, p, o = {}) => { (t[name] ??= []).push(few(await shoot(page, slot, p, { near: 14, secs: 5, ...o }))); };
  for (let i = 0; i < n; i++) {
    if (!(await hold())) { out.hillLost = i; break; }
    if (i % 3 === 2) await men();
    got.push(await timed(page, 9, 0, i < n - 4 ? [-30, 0, -34] : null, 900).catch(() => null));
    if (await page.evaluate(() => !!window.__sandbox.match.result)) break;
  }
  out.guns = { bombard: gunRow(got) };
  if (await page.evaluate(() => !!window.__sandbox.match.result)) { out.ended = true; return; }
  await go("ball, wall", 0, [7.5, 5, -16.7]);
  await go("ball, keep", 0, [0, 11.5, -6]);
  await go("ball, keep", 0, [2, 11.5, -6]);
  for (let i = 0; i < 2; i++) await go("ball, their gun", 0, [0, 9.7, -16.4]);
  await go("ball, meadow", 0, [22, 0, -62]);
  // A company of theirs on the road, forty metres out: where the thick of it will be.
  for (const slot of [0, 2, 0]) {
    await page.evaluate((i) => { const S = window.__sandbox; S.select(i); S.spawn(0, 12, 4, -92); }, slot);
    await ready(page, slot);
    await L.sleep(1500);
    const look = () => page.evaluate(() => { const M = window.__sandbox.frame.minions, o = []; for (let i = 0; i < M.length; i += 10) if (M[i + 6] === 0 && M[i + 9] !== 1 && M[i + 3] < -70 && M[i + 3] > -128 && Math.abs(M[i + 1]) < 22) o.push([M[i], M[i + 1], M[i + 2], M[i + 3]]); return { t: performance.now(), o }; });
    const a = await look();
    await L.sleep(300);
    const b = await look();
    const pairs = b.o.map((m) => [m, a.o.find((q) => q[0] === m[0])]).filter((p) => p[1]);
    if (!pairs.length) continue;
    const dt = (b.t - a.t) / 1000, mid = [1, 3].map((c) => pairs.reduce((s, p) => s + p[0][c], 0) / pairs.length), best = pairs.sort((p, q) => Math.hypot(p[0][1] - mid[0], p[0][3] - mid[1]) - Math.hypot(q[0][1] - mid[0], q[0][3] - mid[1]))[0], v = [(best[0][1] - best[1][1]) / dt, (best[0][3] - best[1][3]) / dt], lead = 0.85;
    await go(slot === 2 ? "chain, company" : "ball, company", slot, [best[0][1] + v[0] * lead, best[0][2] + 1, best[0][3] + v[1] * lead]);
  }
  if (await hold()) { await go("great stone, wall", 9, [-8, 5, -16.7]); if (await hold()) await go("great stone, keep", 9, [0, 11, -5]); }
}

// ---- what the sergeant says of a miss: towers (the Toll Tower), a magazine (the Powder Road)
async function sieges(page, out) {
  const M = (out.misses = {}), quiet = () => page.evaluate(() => new Promise((done) => { let still = 0; const t0 = performance.now(), i = setInterval(() => { still = document.querySelector(".f-voice.in") ? 0 : still + 100; if (still >= 4200 || performance.now() - t0 > 30000) { clearInterval(i); done(); } }, 100); }));
  await page.evaluate(gunnery, L.ROOT);
  await since(page, () => window.__sandbox.eye.list?.length > 0, null, 30000);
  const towers = await page.evaluate(() => window.__sandbox.eye.list.filter((q) => q.castle === 0 && q.kind === "tower" && q.state !== 3).map((q) => ({ x: q.cx, z: q.cz, half: q.half, top: q.topY, state: q.state, i: q.index })));
  out.towers = towers;
  const w = towers.sort((a, b) => a.z - b.z || Math.abs(a.x) - Math.abs(b.x))[0], side = w.x > 0 ? 1 : -1;
  for (const [name, p] of [["tower: 5 m short of its foot", [w.x, 0, w.z - w.half - 5]], ["tower: 5 m over its top", [w.x, w.top + 5, w.z]], ["tower: 5 m beside it", [w.x + side * (w.half + 5), 0, w.z]]]) for (let i = 0; i < 2; i++) {
    await quiet();
    const q = few(await shoot(page, 0, p));
    if (q?.at) { q.over = num(q.at[2] - w.z); q.right = num(-(q.at[0] - w.x)); }
    (M[name] ??= []).push(q);
  }
  await page.evaluate(() => window.__sandbox.startMode("siege", undefined, undefined, "powder"));
  await since(page, () => window.__sandbox.match?.tick > 30, null, 120000);
  await page.keyboard.press("KeyP");
  await page.waitForSelector('.front [data-do="again"]', { state: "attached" });
  await L.act(page, "again");
  await since(page, () => window.__sandbox.match?.tick > 30 && !document.body.dataset.page, null, 120000);
  const e = await page.evaluate(() => { const p = window.__B.con.plotCentre(0, window.__B.con.marchSiege("powder").rules.buildings[0].find((b) => b.kind === "magazine").plot), g = window.__B.gun(1); return { x: p.x, z: p.z, gx: g.x, gz: g.z }; });
  const d = Math.hypot(e.x - e.gx, e.z - e.gz), ux = (e.x - e.gx) / d, uz = (e.z - e.gz) / d;
  out.magazine = num(d);
  for (const [name, a, r] of [["magazine: 5 m short", -5, 0], ["magazine: 5 m long", 5, 0], ["magazine: 5 m to the right", 0, 5]]) for (let i = 0; i < 2; i++) {
    if (await page.evaluate(() => !!window.__sandbox.match.result)) break;
    await quiet();
    const q = few(await shoot(page, 1, [e.x + ux * a - uz * r, 0, e.z + uz * a + ux * r]));
    if (q?.at) { const ox = q.at[0] - e.x, oz = q.at[2] - e.z; q.over = num(ox * ux + oz * uz); q.right = num(-ox * uz + oz * ux); }
    (M[name] ??= []).push(q);
  }
}

// ---- how much of a battle the view shakes: a Knight, both castles as they come, minutes 3 to 8, at the long gun throughout
async function busy(page, out) {
  await page.evaluate(gunnery, L.ROOT);
  await page.evaluate(() => { window.__B.skip = new Set(["blow", "got", "dom", "mark", "trail", "hitmark", "flash", "gunfire", "muzzle", "slow"]); });
  const from = 3 * 3600, to = Number(L.arg("until", "8")) * 3600, tick = () => page.evaluate(() => { const m = window.__sandbox.match; return [m?.tick ?? 0, !!m?.result]; });
  let shots = 0, shells = 0, at = 0, n = 0;
  await page.evaluate(() => { window.__sandbox.select(0); window.__B.speed(4); });
  const fps = [];
  for (;;) {
    const [t, over] = await tick();
    if (over || t >= to) break;
    if (t < from - 120) { await L.sleep(1000); continue; }
    if (!n++) await page.evaluate(() => window.__B.speed(1));
    if (n % 20 === 3) fps.push(await rate(page, 1500));
    const can = await page.evaluate(() => { const S = window.__sandbox; return [0, 1].map((i) => S.reload[i] === 0 && !(S.gunOut[i * 2] > 0)); });
    if (can[1] && Date.now() - at > 15000) {
      at = Date.now();
      await page.evaluate(() => { const S = window.__sandbox; S.select(1); S.aimAt(1, 0, 0.9); });
      await L.sleep(150);
      const t0 = await page.evaluate(() => { const S = window.__sandbox, t = performance.now(); S.holdCharge(0.86); S.holdCharge(null); return t; });
      if (await since(page, (t) => window.__B.log.some((e) => e.k === "ev" && e.e === "Muzzle" && e.a === 1 && e.t > t), t0, 1500)) shells++;
      await page.evaluate(() => window.__sandbox.select(0));
    }
    if (can[0]) {
      await page.evaluate((k) => window.__B.lay(0, ...(k % 2 ? [0, 11.5, -6] : [0, 3, -16.6])), shots++);
      await L.sleep(300);
      await page.keyboard.press("Space", { delay: 50 });
    }
    await L.sleep(400);
  }
  out.busy = await page.evaluate(([from, to]) => {
    const B = window.__B, list = window.__sandbox.renderer.emplacementList, kind = (i) => list.find((e) => e.id === i)?.weapon, evs = B.log.filter((e) => e.k === "ev" && e.tick >= from && e.tick < to), D = 180 / Math.PI, cl = (v, a, b) => Math.max(a, Math.min(b, v));
    if (!evs.length) return { nothing: true };
    const t0 = evs[0].t, t1 = evs[evs.length - 1].t, mins = (evs[evs.length - 1].tick - evs[0].tick) / 3600, calls = [];
    // Every event the page shakes the view for, by the page's own rule for each (main.ts onFrame, giantFelt, structureEvent).
    for (const e of evs) {
      const far = (x, y, z) => Math.hypot(x - e.ear[0], y - e.ear[1], z - e.ear[2]);
      if (e.e === "Explosion") calls.push(["burst", e.t, cl(1.25 - far(e.a, e.b, e.c) / 110, 0.08, 1), 0]);
      else if (e.e === "Muzzle" && kind(e.a) === "bombard") { const g = B.gun(e.a); calls.push(["great gun fires", e.t, cl(1 - far(g.x, g.y, g.z) / 130, 0.12, 0.85), 0]); }
      else if (e.e === "Landed" && ["bombard", "trebuchet"].includes(kind(e.a >= 0 ? e.a : -e.a - 1))) calls.push(["great stone lands", e.t, cl(1.1 - far(e.b, e.c, e.d) / 120, 0.1, 0.9), 0]);
      else if (e.e === "Released") calls.push(["tower or keep falls", e.t, 0.5, 1]);
      else if (e.e === "Giant") { const w = e.b & 31, most = { 1: 0.34, 3: 0.6, 5: 1, 6: 1 }[w], s = most ? most * (1 - Math.hypot(e.c - e.ear[0], e.d - e.ear[2]) / (w === 1 ? 75 : 170)) : 0; if (s > 0.02) calls.push(["giant", e.t, s, w === 6 ? 1 : 0]); }
    }
    const by = {}, big = {};
    let cut = 0, prev = null;
    for (const c of calls) {
      by[c[0]] = (by[c[0]] ?? 0) + 1;
      (big[c[0]] ??= []).push(c[2]);
      if (prev && c[0] !== "giant" && c[2] < prev[2] * Math.exp(-(c[1] - prev[1]) / (prev[3] ? 800 : 220))) cut++;
      prev = c;
    }
    const F = B.frames.filter((f) => f[0] >= t0 && f[0] <= t1 && f[2] === 0 && f[1] === 0), mid = (k) => F.map((f) => f[k]).sort((a, b) => a - b)[F.length >> 1], b3 = mid(3), b4 = mid(4);
    const turn = F.map((f) => Math.hypot(f[3] - b3, f[4] - b4) * D), env = turn.map((_, i) => { let m = 0; for (let j = i; j >= 0 && F[i][0] - F[j][0] < 60; j--) m = Math.max(m, turn[j]); for (let j = i; j < F.length && F[j][0] - F[i][0] < 60; j++) m = Math.max(m, turn[j]); return m; });
    const run = (v) => { let on = 0, s = -1, e = -1, most = 0, all = 0, where = 0; for (let i = 1; i < F.length; i++) { const dt = Math.min(100, F[i][0] - F[i - 1][0]); all += dt; if (env[i] > v) { on += dt; if (s < 0 || F[i][0] - e > 1000) s = F[i][0]; e = F[i][0]; if (e - s > most) { most = e - s; where = s; } } } return { share: +(on / all).toFixed(4), longest: +(most / 1000).toFixed(1), at: +((where - t0) / 60000).toFixed(2) }; };
    const sorted = calls.map((c) => c[2]).sort((a, b) => a - b), per = Array.from({ length: Math.ceil(mins) }, (_, i) => calls.filter((c) => c[1] - t0 >= i * 60000 && c[1] - t0 < (i + 1) * 60000).length);
    return { minutes: +mins.toFixed(2), calls: calls.length, perMinute: +(calls.length / mins).toFixed(1), byMinute: per, by, strength: Object.fromEntries(Object.entries(big).map(([k, v]) => [k, [+Math.min(...v).toFixed(2), +v.sort((a, b) => a - b)[v.length >> 1].toFixed(2), +Math.max(...v).toFixed(2)]])), median: sorted[sorted.length >> 1], weakerCutsStronger: cut, over015: run(0.15), over005: run(0.05), over05: run(0.5), most: +Math.max(...turn).toFixed(2), framesAtGun: F.length, seconds: Math.round((t1 - t0) / 1000) };
  }, [from, to]);
  Object.assign(out.busy, { fps: [num(Math.min(...fps), 0), num(median(fps), 0)], shots, shells, nations: await page.evaluate(() => window.__sandbox.nations), ended: await page.evaluate(() => { const m = window.__sandbox.match; return m?.result ? { ...m.result } : null; }), tick: (await tick())[0] });
}

export async function main(label, parts) {
  const file = `${RESULTS}feel-${label}.json`;
  mkdirSync(RESULTS, { recursive: true });
  const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { label });
  // (Read again before each writing: two parts may run side by side.)
  const save = (k, v) => writeFileSync(file, JSON.stringify({ ...read(), [k]: v }));
  const t00 = Date.now(), log = (...a) => console.log(`[${((Date.now() - t00) / 1000).toFixed(0)}s]`, ...a);
  if (parts.includes("print")) return print(read());
  const s = await L.start({ port: Number(L.arg("port", "5420")) });
  const run = async (part, hash, fns) => {
    if (!parts.includes(part)) return;
    const page = await openPage(s, hash), o = { fps: await rate(page) };
    log(part, "open, frames a second", o.fps);
    for (const f of fns) {
      try { await f(page, o); } catch (e) { (o.failed ??= []).push(`${f.name}: ${String(e).slice(0, 300)}`); log("FAILED", f.name, e); }
      o.fpsAfter = await rate(page).catch(() => null);
      o.errors = page.errors.slice(0, 5);
      save(part, o);
      log(f.name, "done", JSON.stringify(o).length, "bytes");
    }
    await page.context().close();
  };
  try {
    await run("range", "practice", [guns, table]);
    await run("hits", "practice", [hits, misses]);
    await run("giants", "siege=boulder", [giants]);
    await run("great", "versus=squire", [great]);
    await run("sieges", "siege=toll", [sieges]);
    await run("busy", "versus=knight", [busy]);
  } finally {
    await s.close();
  }
  print(read(), parts);
  log("DONE", file);
}
/** The figures of the file as short tables. */
function print(r, only = null) {
  const row = (...a) => console.log(a.map((v, i) => String(v ?? "-").padEnd(i ? 15 : 38)).join("")), mm = (v) => (v ? `${v[0]} / ${v[1]}` : "-"), has = (k) => r[k] && (!only || only.includes(k) || only.includes("print"));
  const all = { ...(has("range") ? r.range.guns : {}), ...(has("great") ? r.great.guns : {}), ...(has("giants") ? r.giants.guns : {}) };
  if (Object.keys(all).length) {
    row("median / worst, ms", "sent", "drawn", "first sound", "barrel", "flash", "aim jump", "worker", "fps low");
    for (const [k, v] of Object.entries(all)) row(`${k} (${v.shots})`, mm(v.sent), mm(v.drawn), `${mm(v.sound)} ${v.firstSound}`, mm(v.moves), mm(v.flash), mm(v.knock), mm(v.worker), v.fps[0]);
  }
  if (has("range") && r.range.shake) { row("shake", "turn deg", "most", "ms over 0.15", "fov asked", "fov shown"); for (const [k, v] of Object.entries(r.range.shake)) if (v?.n) row(k, v.turn, v.most, v.ms015, v.fovAsked, v.fovShown); }
  if (has("range") && r.range.thrown) { row("thrown up, full quality", "chips", "sparks", "strokes", "puffs"); for (const [k, v] of Object.entries(r.range.thrown.full)) row(k, v.chips, v.sparks, v.strokes, v.puffs); }
  if (has("range") && r.range.loud) { row("heard, dB (loudest 50 ms)", "40 m", "115 m"); for (const [k, v] of Object.entries(r.range.loud)) row(k, v["40"]?.[0] ?? v.own?.[0], v["115"]?.[0]); }
  for (const [part, sub] of [["hits", "hits"], ["hits", "misses"], ["giants", "leg"], ["great", "battle"], ["sieges", "misses"]]) {
    if (!has(part) || !r[part][sub]) continue;
    console.log(`\n${part} ${sub}`);
    for (const [k, l] of Object.entries(Array.isArray(r[part][sub]) ? { "a giant's leg": r[part][sub] } : r[part][sub])) for (const q of Array.isArray(l) ? l : []) console.log(k.padEnd(28), q ? `far ${q.far} told ${JSON.stringify(q.told)} blow ${JSON.stringify(q.blow)} shake ${JSON.stringify(q.shake)} mark ${JSON.stringify(q.hitmark)} over ${q.over ?? "-"} right ${q.right ?? "-"}\n   heard ${JSON.stringify(q.heard)}\n   page ${JSON.stringify(q.page)}` : "nothing");
  }
  if (has("busy")) console.log("\nbusy", JSON.stringify(r.busy.busy, null, 1));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(L.arg("label", "before"), L.arg("part", "range").split(","));
