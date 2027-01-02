// Two people (audit item 15): two tabs of one browser with net=local (the BroadcastChannel stand-in for the artifact room; see
// tools/online-check.mjs). Measures the way from the title to a battle, waiting, hiding, dropping, reloading, closing, the end and
// the rematch, and the input delay with a delay put into the channel. Nothing in the game is changed: an init script wraps
// BroadcastChannel (drop, delay), Worker (to read the lockstep's delay) and document.hidden.
// A run of some parts keeps what the results file already holds of the others. pics=<part of a name> draws that picture (drawing
// two worlds in software costs much memory, so none by default). Both pages are 1024 by 640. only=drop20,drop60 picks outages.
//   node tools/audit/two.mjs label=before [part=all|flow,outage,gone,end,delay] [pics=end-loser] [only=...]      (port=5440)
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { start, open, draw, picture as shoot, text, controls, arg, sleep, ROOT } from "./lib.mjs";

const label = arg("label", "before"), port = Number(arg("port", "5440")), parts = arg("part", "all").split(",");
const want = (p) => parts.includes("all") || parts.includes(p);
const s = await start({ port });
const picture = async (p, name) => { if (arg("pics", "") && name.includes(arg("pics", ""))) await shoot(p, name); };

function wrap() {
  const N = (window.__net = { drop: false, delay: 0, lock: 0, hidden: false });
  const BC = window.BroadcastChannel;
  const on = Object.getOwnPropertyDescriptor(BC.prototype, "onmessage");
  window.BroadcastChannel = class extends BC {
    postMessage(m) {
      if (N.drop) return;
      if (N.delay) setTimeout(() => super.postMessage(m), N.delay);
      else super.postMessage(m);
    }
    set onmessage(f) { on.set.call(this, (e) => { if (!N.drop) f.call(this, e); }); }
    get onmessage() { return on.get.call(this); }
  };
  const W = window.Worker;
  window.Worker = class extends W {
    constructor(...a) {
      super(...a);
      this.addEventListener("message", (e) => { if (e.data?.t === "net") N.lock = e.data.delay; });
    }
  };
  Object.defineProperty(document, "hidden", { configurable: true, get: () => N.hidden });
}
const s2 = { port, browser: { newContext: async (o) => { const c = await s.browser.newContext(o); await c.addInitScript(wrap); return c; } } };

const file = `${ROOT}tools/audit/results/two-${label}.json`;
const out = { ...(existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {}), label, notes: "net=local stand-in, one machine, world undrawn (quiet)" };
out.fps ??= {};
mkdirSync(`${ROOT}tools/audit/results`, { recursive: true });
const save = () => writeFileSync(file, JSON.stringify(out));
const say = (k, v) => { console.log(k, JSON.stringify(v)); save(); };

const ready = async (p) => {
  await p.waitForFunction(() => window.__sandbox?.frames > 2 && !document.body.classList.contains("unlit"), null, { timeout: 300000 });
  await draw(p, false);
};
let host = await open(s2, "net=local", { viewport: { width: 1024, height: 640 } });
const context = host.context();
const url = host.url();
async function newGuest() {
  const p = await context.newPage();
  p.setDefaultTimeout(240000);
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(String(e)));
  await p.goto(url, { waitUntil: "commit" });
  await ready(p);
  return p;
}
let guest = await newGuest();

const fps = async (p, ms = 3000) => {
  const a = await p.evaluate(() => [window.__sandbox.frames, performance.now()]);
  await sleep(ms);
  const b = await p.evaluate(() => [window.__sandbox.frames, performance.now()]);
  return Math.round((b[0] - a[0]) / (b[1] - a[1]) * 1000);
};
const click = (p, sel) => p.evaluate((q) => document.querySelector(q).click(), sel);
const words = async (p) => (await text(p)).list.map((w) => w.text).join(" | ").slice(0, 900);
const buttons = async (p) => (await controls(p)).map((c) => c.what).join(" / ").slice(0, 500);
const moving = (p) => p.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName || a.transitionProperty || "anim").slice(0, 8));
const inMatch = (p) => p.waitForFunction(() => window.__sandbox.mode === "online" && window.__sandbox.match?.tick > 0, null, { timeout: 180000, polling: 50 });
const snap = (p) => p.evaluate(() => {
  const S = window.__sandbox, m = S.match;
  return { mode: S.mode, tick: m?.tick, team: m?.team, nations: S.nations?.join(), page: document.body.dataset.page ?? "", gone: !document.getElementById("gone").hidden, net: document.getElementById("netline").hidden ? "" : document.getElementById("netline").textContent, result: m?.result ?? null };
});

/** From wherever a page is to the title's "Against a friend" lobby and a match. Clicks counted. */
async function pair(stats) {
  const t0 = await host.evaluate(() => performance.now()), g0 = await guest.evaluate(() => performance.now());
  await click(host, '.front [data-do="online"]');
  await host.waitForSelector("#online-host:not([disabled])", { state: "visible" });
  await click(host, "#online-host");
  await host.waitForSelector("#online-wait:not([hidden])", { state: "attached" });
  if (stats) {
    await sleep(6000);
    stats.hostWaiting = { words: await words(host), buttons: await buttons(host), moving: await moving(host) };
    await picture(host, `D-two-host-waiting-${label}`);
  }
  await click(guest, '.front [data-do="online"]');
  await guest.waitForSelector("#online-list li button:not([disabled])", { state: "attached" });
  if (stats) stats.guestLobby = { words: await words(guest), buttons: await buttons(guest), moving: await moving(guest) };
  const j0 = Date.now();
  await guest.evaluate(() => new Promise((done) => { const t = setInterval(() => { if (window.__sandbox.mode === "online") { clearInterval(t); done(); } else document.querySelector("#online-list li button:not([disabled])")?.click(); }, 700); }));
  await Promise.all([inMatch(host), inMatch(guest)]);
  if (stats) {
    stats.joinToBattleSecs = (Date.now() - j0) / 1000;
    stats.hostSecsFromTitle = Math.round((await host.evaluate(() => performance.now()) - t0) / 100) / 10;
    stats.guestSecsFromTitle = Math.round((await guest.evaluate(() => performance.now()) - g0) / 100) / 10;
    stats.includesWait = "host and guest seconds include a deliberate 6 s wait and one picture";
    await sleep(1500);
    stats.start = { host: await snap(host), guest: await snap(guest) };
    stats.startScreen = { words: await words(guest), buttons: await buttons(guest) };
  }
}

/** Record in the page what the net line, the "gone" card and the note say, each time it changes. */
const record = (p) => p.evaluate(() => {
  clearInterval(window.__rec?.timer);
  const t0 = performance.now(), R = (window.__rec = { t0, log: [], tick0: window.__sandbox.match?.tick ?? 0 });
  let last = "";
  const look = () => {
    const line = document.getElementById("netline"), n = document.getElementById("note");
    const net = line.hidden ? "" : line.textContent, gone = !document.getElementById("gone").hidden;
    const note = n && !n.hidden && n.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? n.textContent : "";
    const key = `${net.replace(/\d+/g, "N")}|${gone}|${/friend|Knight|back/i.test(note) ? note : ""}`;
    if (key !== last && R.log.length < 40) R.log.push([Math.round((performance.now() - t0) / 100) / 10, net, gone ? "CARD" : "", /friend|Knight|back/i.test(note) ? note : ""]);
    last = key;
  };
  look();
  R.timer = setInterval(look, 100);
});
const recorded = (p) => p.evaluate(() => { const R = window.__rec; clearInterval(R.timer); return { log: R.log, ticks: (window.__sandbox.match?.tick ?? 0) - R.tick0, secs: Math.round((performance.now() - R.t0) / 1000) }; });

async function outage(name, secs, on, off) {
  if (arg("only", "") && !arg("only", "").split(",").includes(name)) return;
  const rate = [await fps(host, 2000), await fps(guest, 2000)];
  await record(host);
  await record(guest);
  await on();
  await sleep(1500);
  const t1 = (await snap(host)).tick;
  await sleep(secs * 1000 - 1500);
  const during = { host: await snap(host), guest: await snap(guest), hostTicksWhileAway: (await snap(host)).tick - t1, hostButtons: await buttons(host), guestButtons: await buttons(guest) };
  if (during.host.gone) await picture(host, `D-two-card-${label}`);
  await off();
  await sleep(15000);
  const t2 = [await snap(host), await snap(guest)];
  await sleep(3000);
  const t3 = [await snap(host), await snap(guest)];
  out[name] = { secs, during, host: await recorded(host), guest: await recorded(guest), after: { host: t3[0], guest: t3[1] }, fpsBefore: rate, ticksIn3sAfter: [t3[0].tick - t2[0].tick, t3[1].tick - t2[1].tick] };
  say(name, out[name]);
}

if (want("flow")) {
  out.flow = { clicks: { host: 2, guest: 2, which: "host: Against a friend, Host a full match; guest: Against a friend, Join" } };
  out.fps.beforeFlow = [await fps(host), await fps(guest)];
  await pair(out.flow);
  out.fps.inMatch = [await fps(host), await fps(guest)];
  say("flow", out.flow);
  say("fps", out.fps);
} else await pair();

const hide = (p, v) => p.evaluate((v) => { window.__net.hidden = v; document.dispatchEvent(new Event("visibilitychange")); }, v);
const drop = (p, v) => p.evaluate((v) => { window.__net.drop = v; }, v);
if (want("outage")) {
  await sleep(3000);
  await outage("hidden20", 20, () => hide(guest, true), () => hide(guest, false));
  await outage("hidden90", 90, () => hide(guest, true), () => hide(guest, false));
  await outage("drop5", 5, () => drop(guest, true), () => drop(guest, false));
  await outage("drop20", 20, () => drop(guest, true), () => drop(guest, false));
  await outage("drop60", 60, () => drop(guest, true), () => drop(guest, false));
}

if (want("delay")) {
  out.delay = {};
  // A real key press first: the page makes no sound until there has been one.
  await guest.keyboard.press("ShiftLeft");
  await guest.evaluate(() => window.__sandbox.select(0));
  await host.evaluate(() => window.__sandbox.select(0));
  for (const ping of [0, 30, 100, 250]) {
    for (const p of [host, guest]) await p.evaluate((d) => { window.__net.delay = d; }, ping / 2);
    await sleep(15000);
    const row = { channelDelayEachWayMs: ping / 2, shots: [] };
    row.netline = (await snap(guest)).net;
    row.lockstepDelayTicks = await guest.evaluate(() => window.__net.lock);
    row.fps = await fps(guest, 2000);
    for (let i = 0; i < 4; i++) {
      await guest.waitForFunction(() => { const S = window.__sandbox; return S.reload[S.match.team === 1 ? 0 : 11] === 0; }, null, { timeout: 120000, polling: 100 });
      await sleep(700);
      row.shots.push(await guest.evaluate(() => new Promise((done) => {
        const S = window.__sandbox, team = S.match.team, was = S.match.shots[team], t0 = performance.now(), had = window.__audit.sounds.length, tick0 = S.match.tick;
        let sound = null, by = "", match = null, ticks = null;
        const look = () => {
          const t = performance.now() - t0;
          const q = window.__audit.sounds.slice(had).find((x) => /fire|shot|boom|cannon|launch|gun/i.test(x.by + x.via));
          if (sound === null && q) { sound = Math.round(q.t - t0); by = q.by; }
          if (match === null && S.match.shots[team] > was) { match = Math.round(t); ticks = S.match.tick - tick0; }
          if ((match !== null && t > match + 300) || t > 4000) done({ soundMs: sound, sound: by, inMatchMs: match, inMatchTicks: ticks, allSounds: [...new Set(window.__audit.sounds.slice(had).map((x) => x.by))].slice(0, 6) });
          else setTimeout(look, 5);
        };
        S.fire();
        look();
      })));
    }
    out.delay[ping] = row;
    say(`delay ${ping}`, row);
  }
  for (const p of [host, guest]) await p.evaluate(() => { window.__net.delay = 0; });
}

const toTitle = async (p) => {
  // Leave whatever match this page is in, by the page's own buttons.
  if ((await snap(p)).gone) await click(p, "#gone-menu");
  else if ((await snap(p)).mode === "online") {
    await click(p, "#menu-btn");
    await click(p, '.front [data-do="leave"]');
  }
  await sleep(1500);
  if (await p.evaluate(() => !document.getElementById("online").hidden)) await click(p, "#online-back");
  await p.waitForFunction(() => document.body.dataset.page === "title", null, { timeout: 120000 });
};

if (want("gone")) {
  // Reload.
  await record(host);
  const r0 = Date.now();
  await guest.reload({ waitUntil: "commit" });
  await ready(guest);
  const loadSecs = Math.round((Date.now() - r0) / 1000);
  await sleep(Math.max(0, 45000 - (Date.now() - r0)));
  await click(guest, '.front [data-do="online"]');
  await sleep(4000);
  out.reload = { guestLoadSecs: loadSecs, host: await recorded(host), hostSnap: await snap(host), hostButtons: await buttons(host), hostWords: await words(host), guestLobbyAfter: await words(guest), guestLobbyButtons: await buttons(guest) };
  say("reload", out.reload);
  await click(guest, "#online-back");
  if (out.reload.hostSnap.gone) {
    await click(host, "#gone-ai");
    const a = (await snap(host)).tick;
    await sleep(5000);
    out.takeover = { ticksIn5s: (await snap(host)).tick - a, after: await snap(host), note: await words(host) };
    say("takeover", out.takeover);
  }
  await toTitle(host);
  // Close.
  await pair();
  await sleep(3000);
  await record(host);
  await guest.close();
  await sleep(45000);
  out.closed = { host: await recorded(host), hostSnap: await snap(host), hostButtons: await buttons(host) };
  say("closed", out.closed);
  await toTitle(host);
  guest = await newGuest();
  await pair();
}

if (want("end")) {
  await sleep(4000);
  const before = [await snap(host), await snap(guest)];
  await click(guest, "#menu-btn");
  await sleep(500);
  const pause = { words: await words(guest), buttons: await buttons(guest), hostTicksIn2s: 0 };
  const a = (await snap(host)).tick;
  await sleep(2000);
  pause.hostTicksIn2s = (await snap(host)).tick - a;
  await click(guest, '.front [data-do="surrender"]');
  await sleep(300);
  await click(guest, '.front [data-do="surrender"]');
  for (const p of [host, guest]) await p.waitForFunction(() => document.body.dataset.page === "end", null, { timeout: 120000 });
  await sleep(4000);
  out.end = { before, pause, loser: { words: await words(guest), buttons: await buttons(guest) }, winner: { words: await words(host), buttons: await buttons(host) } };
  await picture(guest, `D-two-end-loser-${label}`);
  await picture(host, `D-two-end-winner-${label}`);
  say("end", out.end);
  // The rematch: each presses the big button, then one hosts and one joins again.
  const t0 = Date.now();
  for (const p of [host, guest]) await click(p, '.front [data-do="again"]');
  await host.waitForSelector("#online-host:not([disabled])", { state: "visible" });
  const lobby = await words(host);
  await click(host, "#online-host");
  await guest.waitForSelector("#online-list li button:not([disabled])", { state: "attached" });
  await guest.evaluate(() => new Promise((done) => { const t = setInterval(() => { if (window.__sandbox.mode === "online" && window.__sandbox.match && !window.__sandbox.match.result) { clearInterval(t); done(); } else document.querySelector("#online-list li button:not([disabled])")?.click(); }, 700); }));
  await Promise.all([inMatch(host), inMatch(guest)]);
  await sleep(1500);
  out.rematch = { lobby, secs: (Date.now() - t0) / 1000, clicks: { host: 2, guest: 2 }, before: before.map((b) => [b.team, b.nations]), after: [await snap(host), await snap(guest)].map((b) => [b.team, b.nations]) };
  say("rematch", out.rematch);
}

out.errors = [...host.errors, ...guest.errors].slice(0, 8);
say("errors", out.errors);
await s.close();
console.log("DONE");
