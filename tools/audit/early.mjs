// Audit B, item 6: forgiveness. Real keys pressed a little too early, twice, or while something else is happening: is the
// press kept, or lost? Each try's own lead or gap is read back from the page (the key event's time stamp against the moment
// the page hears that the gun is loaded), so a late key does not pass for an early one.
//
//   slot browser node tools/audit/early.mjs label=before part=guns      (the range: early presses, changing guns, rides, a mortar knocked out)
//   slot browser node tools/audit/early.mjs label=before part=orders    (a Squire skirmish: orders, roads, numbers, B, Esc)
//   slot browser node tools/audit/early.mjs label=before part=page      (a click on the field as the order's page closes)
// Writes tools/audit/results/early-<label>.json; each run keeps the other parts. tries=10 unless said otherwise.
import * as L from "./lib.mjs";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openPage, rate, ready, num, median } from "./feel.mjs";

const RESULTS = fileURLToPath(new URL("./results/", import.meta.url)), TRIES = Number(L.arg("tries", "10"));
const now = (page) => page.evaluate(() => performance.now());
const since = (page, f, arg, timeout = 15000) => page.waitForFunction(f, arg, { timeout, polling: 10 }).then(() => true, () => false);

/** In the page: when each gun is loaded, as the page hears it; a gun that is out because we say so (`outs`: as the worker would report it); and a promise for so long before a gun is loaded. */
function extra() {
  const B = window.__B, S = window.__sandbox, was = [];
  B.outs = new Map();
  B.tap = (m) => {
    for (const [i, left] of B.outs) { m.out[i * 2] = 1; m.out[i * 2 + 1] = left; }
    for (let i = 0; i < 11; i++) { if (was[i] > 0 && m.reload[i] <= 0) B.put("loaded", { a: i }); was[i] = m.reload[i]; }
  };
  B.when = (i, ms) => new Promise((done) => { const look = () => { const left = ((S.reload[i] ?? 0) * 1000) / 60; if (left <= ms) { B.asked = performance.now(); done(left); } else setTimeout(look, left - ms > 60 ? 8 : 0); }; look(); });
  B.charging = () => document.querySelector(".f-charge:not([hidden])")?.classList.contains("on") ?? false;
  B.gunNow = () => B.frames[B.frames.length - 1][1];
}
/** How late a key lands after we ask for it (ms), learned as we go. */
let late = 8;

/** Fire, let it load until so long before it is done, press then (and hold, where it is charged), and see what came of the press once it is loaded. */
async function tooEarly(page, slot, lead, held) {
  await page.evaluate((i) => window.__sandbox.select(i), slot);
  await ready(page, slot);
  await L.sleep(120);
  const a = await now(page);
  await page.keyboard.down("Space");
  await L.sleep(held ? 170 : 50);
  await page.keyboard.up("Space");
  if (!(await since(page, ([t, i]) => window.__B.log.some((e) => e.k === "muzzle" && e.a === i && e.t > t), [a, slot], 12000))) return null;
  // (Away from the shell or the stone, back at the gun.)
  await page.evaluate((i) => { window.__sandbox.select(i); window.__B.speed(8); }, slot);
  await since(page, ([i, n]) => window.__sandbox.reload[i] <= n, [slot, Math.ceil(lead / 16.7) + 34]);
  await page.evaluate(() => window.__B.speed(1));
  await page.evaluate(([i, ms]) => window.__B.when(i, ms), [slot, lead + late]);
  await page.keyboard.down("Space");
  if (!held) { await L.sleep(50); await page.keyboard.up("Space"); }
  const t = await page.evaluate(() => window.__B.asked);
  await since(page, ([t, i]) => window.__B.log.some((e) => e.k === "loaded" && e.a === i && e.t > t), [t, slot], 3000);
  await L.sleep(650);
  const r = await page.evaluate(([t, i]) => {
    const B = window.__B, G = B.log.filter((e) => e.t >= t - 1), d = G.find((e) => e.k === "down" && e.c === "Space"), l = G.find((e) => e.k === "loaded" && e.a === i), s = G.find((e) => e.k === "sent" && e.what === "fire" && e.t > (l?.t ?? 0) - 400);
    return { lag: d.ts - t, lead: l ? l.t - d.ts : null, sent: s && l ? s.t - l.t : null, charging: B.charging() };
  }, [t, slot]);
  late = late * 0.7 + Math.max(0, Math.min(60, r.lag)) * 0.3;
  if (held) {
    const u = await now(page);
    await page.keyboard.up("Space");
    await L.sleep(180);
    r.onRelease = await page.evaluate((u) => window.__B.log.some((e) => e.k === "sent" && e.what === "fire" && e.t >= u - 1), u);
  }
  r.kept = held ? r.charging : r.sent !== null;
  return r;
}
const sum = (l) => { const q = l.filter(Boolean); return { tries: q.length, kept: q.filter((r) => r.kept).length, lead: [num(Math.min(...q.map((r) => r.lead)), 0), num(median(q.map((r) => r.lead)), 0), num(Math.max(...q.map((r) => r.lead)), 0)], ...(q.some((r) => "onRelease" in r) ? { firedOnRelease: q.filter((r) => r.onRelease).length } : {}) }; };

async function guns(page, out) {
  await page.evaluate(extra);
  const E = (out.early = {});
  for (const [name, slot, held] of [["long gun", 0, false], ["chain shot", 2, false], ["swivel", 3, false], ["mortar, held", 1, true], ["trebuchet, held", 4, true], ["catapult, held", 5, true]]) {
    E[name] = {};
    for (const lead of [50, 150, 300, 500]) { const l = []; for (let i = 0; i < TRIES; i++) l.push(await tooEarly(page, slot, lead, held)); E[name][lead] = sum(l); }
    console.log(name, JSON.stringify(E[name]));
  }
}

/** Another gun's number, and fire so long after it. */
async function changing(page, out) {
  const C = (out.change = {});
  for (const [name, pairs, held] of [["to a flat gun", [[0, 3], [3, 2], [2, 0]], false], ["to the mortar", [[0, 1], [3, 1]], true]]) for (const gap of [0, 50, 100, 200]) {
    const l = [];
    for (let i = 0; i < (held ? Math.ceil(TRIES / 2) : TRIES); i++) {
      const [from, to] = pairs[i % pairs.length];
      await page.evaluate((i) => window.__sandbox.select(i), from);
      await ready(page, to);
      await L.sleep(300);
      const t = await now(page), d = page.keyboard.down(`Digit${to + 1}`);
      if (gap) { await d; await L.sleep(Math.max(0, gap - 6)); }
      await Promise.all([d, page.keyboard.down("Space")]);
      await page.keyboard.up(`Digit${to + 1}`);
      await L.sleep(held ? 200 : 60);
      await page.keyboard.up("Space");
      await L.sleep(250);
      l.push(await page.evaluate(([t, to]) => { const G = window.__B.log.filter((e) => e.t >= t), a = G.find((e) => e.k === "down" && e.c.startsWith("Digit")), b = G.find((e) => e.k === "down" && e.c === "Space"), s = G.filter((e) => e.k === "sent" && e.what === "fire"); return { lead: b.ts - a.ts, kept: s.length === 1 && s[0].emp === to, other: s.some((e) => e.emp !== to) }; }, [t, to]));
    }
    C[`${name}, ${gap} ms`] = { ...sum(l), firedTheOther: l.filter((r) => r.other).length };
  }
  console.log("change", JSON.stringify(C));
}

/** Fire pressed while the view is away with a shot: does it only end that, and how many presses until the next shot? */
async function away(page, out) {
  const A = (out.away = {});
  for (const [name, slot, held, waits] of [["riding the shell", 1, true, [400, 1200, 2400, 4200]], ["riding the stone", 4, true, [400, 1500, 3000]], ["behind the ball (V)", 0, false, [300, 700, 1600]]]) {
    await page.evaluate((i) => window.__sandbox.select(i), slot);
    await L.sleep(200);
    if (slot === 0) await page.keyboard.press("KeyV");
    const l = [];
    for (let i = 0; i < (slot === 4 ? Math.ceil(TRIES / 2) : TRIES); i++) {
      await page.evaluate((i) => window.__sandbox.select(i), slot);
      await ready(page, slot);
      await L.sleep(150);
      let t = await now(page);
      await page.keyboard.down("Space");
      await L.sleep(held ? 600 : 50);
      await page.keyboard.up("Space");
      if (!(await since(page, ([t, i]) => window.__B.log.some((e) => e.k === "muzzle" && e.a === i && e.t > t), [t, slot], 12000))) continue;
      await L.sleep(waits[i % waits.length]);
      const on = await page.evaluate(() => !document.getElementById("ride-hint").hidden);
      t = await now(page);
      await page.keyboard.press("Space", { delay: 60 });
      await L.sleep(120);
      const r = await page.evaluate((t) => ({ left: document.getElementById("ride-hint").hidden, fired: window.__B.log.some((e) => e.k === "sent" && e.what === "fire" && e.t >= t) }), t);
      // Then a press every 400 ms until one fires, with the gun loaded.
      await ready(page, slot);
      let n = 1;
      for (; n < 6; n++) {
        t = await now(page);
        await page.keyboard.down("Space");
        await L.sleep(held ? 170 : 50);
        await page.keyboard.up("Space");
        await L.sleep(150);
        if (await page.evaluate((t) => window.__B.log.some((e) => e.k === "sent" && e.what === "fire" && e.t >= t), t)) break;
      }
      await since(page, ([t, i]) => window.__B.log.some((e) => e.k === "muzzle" && e.a === i && e.t > t), [t, slot], 8000);
      if (on) l.push({ ...r, presses: n + 1 });
    }
    A[name] = { tries: l.length, onlyLeft: l.filter((r) => r.left && !r.fired).length, fired: l.filter((r) => r.fired).length, pressesToNextShot: [Math.min(...l.map((r) => r.presses)), Math.max(...l.map((r) => r.presses))] };
    if (slot === 0) { await page.evaluate(() => window.__sandbox.select(0)); await page.keyboard.press("KeyV"); }
  }
  console.log("away", JSON.stringify(A));
}

/** The mortar is knocked out while its charge goes in, and is let go of 50 ms later. (The worker's report says it is out; so the page sees just what it sees in a battle.) */
async function knockedOut(page, out) {
  const l = [];
  for (let i = 0; i < TRIES; i++) {
    await page.evaluate(() => window.__sandbox.select(1));
    await ready(page, 1);
    await L.sleep(150);
    await page.keyboard.down("Space");
    await L.sleep(500);
    const t = await page.evaluate(() => { const B = window.__B; B.outs.set(1, 1800); B.inject([[13, 1, 0, -1, 0]]); return performance.now(); });
    await since(page, () => (window.__sandbox.gunOut[2] ?? 0) > 0, null, 2000);
    await L.sleep(42);
    const held = await page.evaluate(() => window.__B.charging());
    await page.keyboard.up("Space");
    await L.sleep(250);
    const r = await page.evaluate((t) => ({ fired: window.__B.log.some((e) => e.k === "sent" && e.what === "fire" && e.t >= t), up: window.__B.log.find((e) => e.k === "up" && e.c === "Space" && e.t >= t)?.ts - t, said: document.querySelector(".f-voice.in")?.textContent ?? "" }), t);
    // Back on its feet: does it go off by itself then?
    await page.evaluate(() => window.__B.outs.clear());
    await L.sleep(400);
    r.later = await page.evaluate((t) => window.__B.log.some((e) => e.k === "sent" && e.what === "fire" && e.t >= t), t);
    l.push({ ...r, held });
  }
  out.knockedOut = { tries: l.length, fired: l.filter((r) => r.fired).length, firedLater: l.filter((r) => r.later).length, chargeStillShown: l.filter((r) => r.held).length, letGoMsAfter: [num(Math.min(...l.map((r) => r.up)), 0), num(Math.max(...l.map((r) => r.up)), 0)], said: [...new Set(l.map((r) => r.said))].slice(0, 3) };
  console.log("knocked out", JSON.stringify(out.knockedOut));
}

// ---- orders, roads, numbers, B and Esc, in a skirmish
const chord = async (page, code) => { await page.keyboard.down("Control"); await page.keyboard.press(code); await page.keyboard.up("Control"); };
const sent = (page, t, what) => page.evaluate(([t, what]) => window.__B.log.filter((e) => e.k === "sent" && e.what === what && e.t >= t).map((e) => e.v), [t, what]);

async function orders(page, out) {
  await page.evaluate(extra);
  await since(page, () => window.__sandbox.match?.tick > 60, null, 60000);
  await page.keyboard.press("KeyL");
  await L.sleep(300);
  // Twice within so long.
  const T = (out.twice = {});
  for (const [name, what, press] of [["order", "order", () => chord(page, "Digit1")], ["road", "route", () => page.keyboard.press("KeyL")]]) for (const gap of [50, 100, 200]) {
    const l = [];
    for (let i = 0; i < TRIES; i++) {
      const t = await now(page);
      await press();
      await L.sleep(Math.max(0, gap - 8));
      await press();
      await L.sleep(180);
      const v = await sent(page, t, what), k = await page.evaluate((t) => window.__B.log.filter((e) => e.k === "down" && /Digit1|KeyL/.test(e.c) && e.t >= t).map((e) => e.ts), t);
      l.push({ n: v.length, same: v.length > 1 && v[0] === v[1], gap: k[1] - k[0] });
    }
    T[`${name}, ${gap} ms`] = { tries: l.length, bothSent: l.filter((r) => r.n === 2).length, oneSent: l.filter((r) => r.n === 1).length, secondSaysTheSame: l.filter((r) => r.same).length, gap: num(median(l.map((r) => r.gap)), 0) };
  }
  console.log("twice", JSON.stringify(T));
  // While a page, or the war table, is opening.
  const O = (out.opening = {});
  for (const [over, key] of [["pause page", "KeyP"], ["war table", "Tab"]]) for (const [name, what, press] of [["order", "order", () => chord(page, "Digit2")], ["road", "route", () => page.keyboard.press("KeyL")], ["fire", "fire", () => page.keyboard.press("Space", { delay: 30 })]]) for (const gap of [0, 50, 100, 200]) {
    const l = [];
    for (let i = 0; i < Math.ceil(TRIES / 2); i++) {
      if (what === "fire") await ready(page, 0);
      const t = await now(page), d = page.keyboard.press(key);
      if (gap) { await d; await L.sleep(Math.max(0, gap - 8)); }
      await Promise.all([d, press()]);
      await L.sleep(200);
      l.push((await sent(page, t, what)).length > 0);
      await L.sleep(250);
      if (over === "pause page") { if (await page.evaluate(() => document.body.dataset.page === "pause")) await page.keyboard.press("KeyP"); } else if (await page.evaluate(() => window.__sandbox.view === "overview")) await page.keyboard.press("Tab");
      await since(page, () => !document.body.dataset.page && window.__sandbox.view === "sight", null, 3000);
      await L.sleep(150);
      if (what !== "fire") continue;
      await page.evaluate(() => window.__sandbox.select(0));
    }
    O[`${over}, ${name}, ${gap} ms after`] = `${l.filter(Boolean).length} of ${l.length} kept`;
  }
  console.log("opening", JSON.stringify(O));
}

async function numbers(page, out) {
  // The number of a gun that is out: the chain shot, out because the report says so.
  const n = await page.evaluate(() => [...document.querySelectorAll(".gt")].map((b, i) => [i, Number(b.querySelector(".gt-n")?.textContent || 0), b.hidden]).filter((g) => g[1] && !g[2]));
  out.rail = n.map((g) => g.slice(0, 2));
  const slot = 2, key = n.find((g) => g[0] === slot)?.[1] ?? 3, l = [];
  await page.evaluate((i) => window.__B.outs.set(i, 1500), slot);
  await L.sleep(300);
  for (let i = 0; i < TRIES; i++) {
    await page.evaluate(() => window.__sandbox.select(0));
    await L.sleep(200);
    await page.keyboard.press(`Digit${key}`);
    await L.sleep(150);
    const at = await page.evaluate(() => window.__B.gunNow()), t = await now(page);
    await page.keyboard.press("Space", { delay: 50 });
    await L.sleep(300);
    l.push({ went: at === slot, fired: (await sent(page, t, "fire")).length > 0, said: await page.evaluate(() => document.querySelector(".f-voice.in")?.textContent ?? "") });
  }
  await page.evaluate(() => window.__B.outs.clear());
  out.outNumber = { tries: l.length, wentToIt: l.filter((r) => r.went).length, fired: l.filter((r) => r.fired).length, said: [...new Set(l.map((r) => r.said).filter(Boolean))].slice(0, 3) };
  // B, twice; and right after the sergeant has bought something.
  const B2 = (out.purse = {});
  for (const gap of [50, 100, 200]) {
    const q = [];
    for (let i = 0; i < TRIES; i++) { const t = await now(page); await page.keyboard.press("KeyB"); await L.sleep(Math.max(0, gap - 8)); await page.keyboard.press("KeyB"); await L.sleep(180); q.push((await sent(page, t, "household")).length); }
    B2[`twice, ${gap} ms`] = `${q.filter((v) => v === 2).length} of ${q.length} both kept`;
  }
  const after = [];
  for (let i = 0; i < Math.ceil(TRIES / 2); i++) {
    const t = await now(page);
    await page.evaluate(() => window.__B.speed(6));
    const ok = await since(page, (t) => window.__B.log.some((e) => e.k === "sent" && /^(build|buy|hire|upgrade|buttress|powder)$/.test(e.what) && e.t > t), t, 40000);
    await page.evaluate(() => window.__B.speed(1));
    if (!ok || (await page.evaluate(() => !!window.__sandbox.match.result))) break;
    const u = await now(page);
    await page.keyboard.press("KeyB");
    await L.sleep(180);
    after.push((await sent(page, u, "household")).length > 0);
  }
  B2["right after he buys"] = `${after.filter(Boolean).length} of ${after.length} kept`;
  // By hand: B opens the ledger; a number buys and shuts it; B again at once.
  await page.evaluate(() => document.getElementById("by-hand").click());
  const hand = [];
  for (const gap of [50, 100, 200]) {
    await page.evaluate(() => window.__B.speed(8));
    await since(page, () => window.__sandbox.match.gold[1] >= 230, null, 60000);
    await page.evaluate(() => window.__B.speed(1));
    await page.keyboard.press("KeyB");
    await L.sleep(300);
    const t = await now(page), rows = await page.evaluate(() => [!document.getElementById("build").hidden, document.querySelectorAll("#build [data-choice]").length]);
    let did = 0;
    for (let d = 1; d <= 9 && !did; d++) { await page.keyboard.press(`Digit${d}`); await L.sleep(60); did = await page.evaluate((t) => window.__B.log.filter((e) => e.k === "sent" && /^(build|buy|upgrade|hire|powder|buttress)$/.test(e.what) && e.t >= t).length, t); if (await page.evaluate(() => document.getElementById("build").hidden)) break; }
    await L.sleep(Math.max(0, gap - 60));
    const shut = await page.evaluate(() => document.getElementById("build").hidden);
    await page.keyboard.press("KeyB");
    await L.sleep(100);
    const open = await page.evaluate(() => !document.getElementById("build").hidden);
    hand.push({ gap, opened: rows[0], rows: rows[1], bought: did, shutAfter: shut, reopened: shut ? open : null });
    if (open) await page.keyboard.press("KeyB");
    await L.sleep(200);
  }
  B2.byHand = hand;
  await page.evaluate(() => document.getElementById("by-hand").click());
  console.log("numbers and B", JSON.stringify({ outNumber: out.outNumber, purse: B2 }));
}

async function escapes(page, out) {
  await page.evaluate(() => window.__sandbox.select(0));
  await L.sleep(400);
  const have = await page.evaluate(() => !!document.pointerLockElement);
  const X = (out.esc = { mouseTaken: have });
  const back = async () => { await L.sleep(500); if (await page.evaluate(() => document.body.dataset.page === "pause")) await page.keyboard.press("KeyP"); await L.sleep(150); if (await page.evaluate(() => window.__sandbox.view === "overview")) await page.keyboard.press("Tab"); await L.sleep(700); };
  // The page itself lets the mouse go (the war table opens); and the player does (the browser's own Esc: a battle pauses at once, and the next Esc is to go back).
  for (const [name, go, seen] of [["Esc after the war table opens", () => page.keyboard.press("Tab"), () => document.body.dataset.page === "pause"], ["Esc after the browser lets the mouse go", () => page.evaluate(() => Document.prototype.exitPointerLock.call(document)), () => document.body.dataset.page !== "pause"]]) {
    X[name] = {};
    for (const gap of [50, 150, 250, 320, 380, 450, 600]) {
      const l = [];
      for (let i = 0; i < 3; i++) {
        const taken = await page.evaluate(() => !!document.pointerLockElement);
        await go();
        await since(page, () => !document.pointerLockElement, null, 2000);
        const u = await page.evaluate((g) => new Promise((done) => { const t = performance.now(); setTimeout(() => done(t), Math.max(0, g - 8)); }), gap);
        await page.keyboard.press("Escape");
        await L.sleep(130);
        l.push({ did: await page.evaluate(seen), gap: await page.evaluate((u) => window.__B.log.filter((e) => e.k === "down" && e.c === "Escape").pop()?.ts - u, u), taken });
        await back();
      }
      X[name][gap] = { kept: l.filter((r) => r.did).length, tries: l.length, gap: num(median(l.map((r) => r.gap)), 0), taken: l.filter((r) => r.taken).length };
    }
  }
  console.log("esc", JSON.stringify(X));
}

/** From the road to the Toll Tower's order, "Take the field" with the mouse, and a click on the field (or Space) so long after it. */
async function page_(page, out) {
  await page.evaluate(extra);
  const l = [], gaps = [0, 50, 100, 200, 400], N = Math.max(TRIES, gaps.length);
  for (let i = 0; i < N * 2; i++) {
    const key = i >= N, gap = gaps[i % gaps.length];
    if (i) { await page.keyboard.press("KeyP"); await page.waitForSelector('.front [data-do="leave"]', { state: "attached" }); await L.sleep(300); await L.act(page, "leave"); } else await L.act(page, "road");
    await page.waitForSelector('.stop[data-v="toll"]', { state: "attached" });
    await page.evaluate(() => document.querySelector('.stop[data-v="toll"]').click());
    await page.waitForFunction(() => document.querySelector('.front [data-do="field"]')?.disabled === false, null, { timeout: 120000, polling: 100 });
    await L.sleep(700);
    const box = await page.evaluate(() => { const r = document.querySelector('.front [data-do="field"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await page.mouse.move(...box);
    const t = await now(page);
    await page.mouse.down();
    await page.mouse.up();
    if (gap) await L.sleep(Math.max(0, gap - 10));
    if (key) await page.keyboard.press("Space", { delay: 30 });
    else { await page.mouse.move(512, 250); await page.mouse.down(); await L.sleep(30); await page.mouse.up(); }
    await L.sleep(350);
    const r = await page.evaluate((t) => { const G = window.__B.log.filter((e) => e.t >= t), m = G.filter((e) => e.k === "mdown"), s = G.find((e) => e.k === "down" && e.c === "Space"), z = m[0]?.ts ?? t; return { gap: (s ?? m[1])?.ts - z, fired: G.some((e) => e.k === "sent" && e.what === "fire"), mouse: !!document.pointerLockElement }; }, t);
    // And the next click, half a second later.
    const u = await now(page);
    if (key) await page.keyboard.press("Space", { delay: 30 });
    else { await page.mouse.down(); await L.sleep(30); await page.mouse.up(); }
    await L.sleep(200);
    r.next = (await sent(page, u, "fire")).length > 0;
    l.push({ ...r, key, want: gap });
    await L.sleep(300);
  }
  const P = (out.field = {});
  for (const key of [false, true]) for (const g of gaps) { const q = l.filter((r) => r.key === key && r.want === g); P[`${key ? "Space" : "click"}, ${g} ms after`] = { tries: q.length, fired: q.filter((r) => r.fired).length, nextFired: q.filter((r) => r.next).length, mouseTaken: q.filter((r) => r.mouse).length, gap: num(median(q.map((r) => r.gap)), 0) }; }
  console.log("field", JSON.stringify(P));
}

const label = L.arg("label", "before"), parts = L.arg("part", "guns").split(","), file = `${RESULTS}early-${label}.json`;
mkdirSync(RESULTS, { recursive: true });
const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { label });
const t00 = Date.now(), s = await L.start({ port: Number(L.arg("port", "5420")) });
try {
  for (const [part, hash, fns] of [["guns", "practice", [guns, changing, away, knockedOut]], ["orders", "versus=squire", [orders, numbers, escapes]], ["page", "", [page_]]]) {
    if (!parts.includes(part)) continue;
    const page = await openPage(s, hash), o = { fps: await rate(page) };
    console.log(part, "open after", Math.round((Date.now() - t00) / 1000), "s, frames a second", o.fps);
    for (const f of fns) {
      try { await f(page, o); } catch (e) { (o.failed ??= []).push(`${f.name}: ${String(e).slice(0, 300)}`); console.log("FAILED", f.name, e); }
      o.fpsAfter = await rate(page).catch(() => null);
      o.errors = page.errors.slice(0, 5);
      writeFileSync(file, JSON.stringify({ ...read(), [part]: o }));
    }
    await page.context().close();
  }
} finally {
  await s.close();
}
console.log("DONE", Math.round((Date.now() - t00) / 1000), "s", file);
