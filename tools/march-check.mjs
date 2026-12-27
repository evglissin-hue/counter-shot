// Phase 4: the page from the title to a siege's end and through a skirmish, in headless Chromium (software rendering, Low).
// It walks the way a player does: title, road, a siege's order, the field, its last page, onward; the second road and its
// first siege, burnt down; the third and its trebuchet, thrown by hand; today's siege; a duel; a skirmish with the build menu, the war table's orders by button and by key, the household, pause, settings and a picture; a saved
// siege watched again; and the same first siege on a phone. Every step is an "ok" or a "FAIL"; exits 1 if anything failed.
// It takes the place of the old HUD's tools (hud-check, orders-check, guided-check, first-match-shots, overview-shots).
// Screenshots: tools/.shots/march-*.png. Usage: PORT=5320 node tools/march-check.mjs [only=march,dry,smoke,lean,tall,today,duel,skirmish,replay,phone]
import { createServer } from "vite";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { mkdirSync } from "node:fs";

const PORT = Number(process.env.PORT) || 5320;
const only = (process.argv.find((a) => a.startsWith("only=")) ?? "only=march,dry,smoke,lean,tall,today,duel,skirmish,replay,phone").slice(5).split(",");
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = fileURLToPath(new URL("../apps/game", import.meta.url));
const out = fileURLToPath(new URL("./.shots/", import.meta.url));
mkdirSync(out, { recursive: true });
const server = await createServer({ root, configFile: `${root}/vite.config.ts`, server: { port: PORT, host: "127.0.0.1" }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required", "--mute-audio"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
let failed = 0;
const ok = (name, cond, more = "") => {
  console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond || !more ? "" : ` (${more})`}`);
  if (!cond) failed++;
};

/** A fresh page on a fresh store. */
async function open(hash, store = {}, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, ...options });
  await context.addInitScript((s) => {
    if (!sessionStorage.getItem("seeded")) for (const k in s) localStorage.setItem(k, s[k]);
    sessionStorage.setItem("seeded", "1");
    // Every request for the mouse and what came of it, to say when the mouse is not where it should be.
    window.__mouse = [];
    const say = (m) => window.__mouse.push(`${(performance.now() / 1000).toFixed(1)} ${m}`), ask = HTMLCanvasElement.prototype.requestPointerLock;
    HTMLCanvasElement.prototype.requestPointerLock = function (...a) {
      say("asked");
      const p = ask.apply(this, a);
      p?.then?.(() => say("given"), (e) => say(`refused: ${e.message}`));
      return p;
    };
    document.addEventListener("pointerlockchange", () => say(document.pointerLockElement ? "has it" : "let go"));
  }, { "keepfall.quality": "low", "keepfall.qualityChosen": "1", ...store });
  const page = await context.newPage();
  page.setDefaultTimeout(240000);
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`http://127.0.0.1:${PORT}/index.html#${hash}`, { waitUntil: "commit" });
  await page.waitForFunction(() => window.__sandbox?.frames > 2 && !document.body.classList.contains("unlit"), null, { timeout: 300000 });
  return page;
}
const S = (page, f, a) => page.evaluate(f, a);
const at = (page) => S(page, () => document.body.dataset.page ?? "");
const text = (page, q) => S(page, (q) => document.querySelector(q)?.textContent.trim() ?? "", q);
/** Is it on the page to be seen? */
const seen = (page, q) => S(page, (q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden"; }, q);
const shot = (page, name) => page.screenshot({ path: `${out}march-${name}.png`, timeout: 240000 });
const press = (page, act) => S(page, (act) => document.querySelector(`.front [data-do="${act}"]`).click(), act);
const fieldReady = (page) => page.waitForFunction(() => document.querySelector('.front [data-do="field"]')?.disabled === false, null, { timeout: 240000 });
const matchIs = (page, f, arg, polling = 200) => page.waitForFunction(f, arg, { timeout: 90000, polling }).then(() => true, () => false);
/** To the siege's last page: its last blow is skipped. */
async function toTheEnd(page) {
  const over = await matchIs(page, () => !!window.__sandbox.match?.result);
  for (let k = 0; k < 60 && (await at(page)) !== "end"; k++) {
    await page.keyboard.press("Escape");
    await sleep(1200);
  }
  return over && (await at(page)) === "end";
}

// ---- the march ---------------------------------------------------------------------------------
if (only.includes("march")) {
  const page = await open("webgl-low");
  ok("the title is the first page", (await at(page)) === "title");
  ok("it has six ways on and four small ones", (await S(page, () => [document.querySelectorAll(".fp-nav button").length, document.querySelectorAll(".fp-foot button").length].join())) === "6,4");
  ok("its type is the page's own", await S(page, () => document.fonts.check('30px "IM Fell English SC"')));
  await shot(page, "title");
  await press(page, "road");
  ok("only the first castle is open to a newcomer", (await S(page, () => [...document.querySelectorAll(".stop")].map((b) => (b.disabled ? 0 : 1)).join(""))) === "10000000");
  await S(page, () => document.querySelector('.stop[data-v="toll"]').click());
  ok("its order opens", (await at(page)) === "brief" && (await text(page, ".front h2")) === "The Toll Tower");
  await fieldReady(page);
  await shot(page, "brief");
  await press(page, "field");
  ok("the field says one thing", await matchIs(page, () => document.querySelector(".f-order-text")?.textContent === "Bring down both his towers" && document.querySelectorAll(".f-goal i").length > 0));
  ok("two towers to go, two seals held and one to earn", (await S(page, () => [document.querySelectorAll(".f-goal i").length, document.querySelectorAll(".f-seals i.held").length, document.querySelectorAll(".f-seals i:not(.held)").length].join())) === "2,2,1");
  ok("one gun, no purse, no war table, no volley", (await S(page, () => [...document.querySelectorAll(".gt")].filter((e) => !e.hidden).length)) === 1 && !(await seen(page, ".f-purse")) && !(await seen(page, ".f-table")) && !(await seen(page, ".f-volley")));
  for (const q of [".top", ".weapon", "#matchbar", "#guide", "#coach", "#threat", "#note-trail"]) ok(`the old ${q} is out of sight`, !(await seen(page, q)));
  await S(page, () => window.__sandbox.aimAtPoint(0, 0, 9, 0));
  await page.keyboard.press("Space");
  ok("Space fires", await matchIs(page, () => window.__sandbox.match.shots[1] === 1));
  await shot(page, "field");
  await S(page, () => window.__sandbox.cut(0, "face"));
  ok("a won siege ends on its last page", (await toTheEnd(page)) && (await text(page, ".front h2")) === "Taken");
  ok("and is kept", await S(page, () => JSON.parse(localStorage.getItem("keepfall.march") ?? "{}").toll?.won === true));
  await sleep(1500);
  await shot(page, "end");
  await page.keyboard.press("KeyO");
  ok("O takes a picture of what is left", await matchIs(page, () => !document.getElementById("photo").hidden && !document.body.dataset.page));
  const [left] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("KeyC")]);
  await left.saveAs(`${out}march-end-plate.png`);
  await page.keyboard.press("Escape");
  ok("and Esc goes back to the last page", await matchIs(page, () => document.body.dataset.page === "end" && document.getElementById("photo").hidden));
  await press(page, "next");
  ok("onward is the next castle", (await text(page, ".front h2")) === "The Ford");
  await page.context().close();
}

// ---- the second road (3.7) ---------------------------------------------------------------------
const walked = JSON.stringify(Object.fromEntries(["toll", "ford", "powder", "gate", "brothers", "winter", "quoin", "keepfall"].map((id) => [id, { won: true, seals: [true, false, false], best: 3000, shots: 5, tries: 1 }])));
if (only.includes("dry")) {
  const page = await open("webgl-low", { "keepfall.march": walked });
  const stops = () => S(page, () => [...document.querySelectorAll(".stop")].map((b) => (b.disabled ? 0 : 1)).join(""));
  ok("with the first road walked, the title goes on to the second", (await text(page, '.front [data-do="road"] b')) === "The dry year");
  await press(page, "road");
  ok("it is a sheet of its own, with one castle open", (await stops()) === "10000", await stops());
  await shot(page, "dry-road");
  await S(page, () => document.querySelector('.front [data-do="sheet"][data-v="0"]').click());
  ok("the first road is a tab away, open all along", (await stops()) === "11111111", await stops());
  await S(page, () => document.querySelector('.front [data-do="sheet"][data-v="1"]').click());
  await S(page, () => document.querySelector('.stop[data-v="timber"]').click());
  ok("the timber yard's order opens", (await text(page, ".front h2")) === "The Timber Yard");
  await fieldReady(page);
  await shot(page, "dry-brief");
  await press(page, "field");
  ok("a count of timbers to burn, none yet", await matchIs(page, () => document.querySelector(".f-goal.share b")?.textContent === "0" && document.querySelector(".f-goal.share small")?.textContent === "of 45"));
  ok("a flame by the gun: it is loaded hot", await matchIs(page, () => !!document.querySelector(".gt-round.lit") && window.__sandbox.rounds[0].now === 1));
  await page.keyboard.press("KeyR");
  ok("R loads it cold", await matchIs(page, () => !document.querySelector(".gt-round.lit") && !!document.querySelector(".gt-round") && window.__sandbox.rounds[0].now === 0));
  await page.keyboard.press("KeyR");
  ok("and hot again", await matchIs(page, () => !!document.querySelector(".gt-round.lit") && window.__sandbox.rounds[0].now === 1));
  // Along the gallery until enough of it is alight, then wait for it: no more than a player does.
  let shots = 0;
  for (const x of [-9, 3, 12, -3, 8, -12, 0, 6]) {
    await matchIs(page, () => window.__sandbox.reload[0] <= 0 || !!window.__sandbox.match.result);
    if (await S(page, () => !!window.__sandbox.match.result)) break;
    await S(page, (x) => window.__sandbox.aimAtPoint(0, x, 8.7, -16.6), x);
    await sleep(300);
    await page.keyboard.press("Space");
    shots++;
    if (shots === 1) ok("a hot shot sets his timber alight", await matchIs(page, () => window.__sandbox.renderer.fireView.burning > 0));
    if (shots === 2) await shot(page, "dry-field");
  }
  ok("the count climbs as it burns", await matchIs(page, () => Number(document.querySelector(".f-goal.share b")?.textContent) > 5 || !!window.__sandbox.match.result));
  ok("and the yard burnt down is a siege won", (await toTheEnd(page)) && (await text(page, ".front h2")) === "Taken");
  await shot(page, "dry-end");
  await press(page, "next");
  ok("onward is the next castle of the same road", (await text(page, ".front h2")) === "Ninepins");
  await page.context().close();
}

// ---- smoke (3.7, part B) -----------------------------------------------------------------------
if (only.includes("smoke")) {
  const page = await open("siege=meadow-webgl-low");
  const round = (n) => matchIs(page, (n) => window.__sandbox.rounds[1].now === n, n);
  ok("the mortar is loaded with smoke, and shows a puff", (await round(2)) && (await matchIs(page, () => !!document.querySelector(".gt-round.puff"))));
  await S(page, () => {
    const x = window.__sandbox, a = x.aimAtPoint(1, 0, 0.3, -48);
    x.fire(a.charge, x.knock.aims[1].pitch);
  });
  ok("a shell of it is one shot", await matchIs(page, () => window.__sandbox.match.shots[1] === 1));
  ok("and smoke lies on her meadow", await matchIs(page, () => { const b = window.__sandbox.renderer.smoke.cells.box; return !!b && b.z1 - b.z0 > 12 && b.x1 - b.x0 > 12; }));
  await sleep(4000);
  await shot(page, "smoke-field");
  await page.keyboard.press("KeyR");
  ok("R goes round to the plain shell", (await round(0)) && (await matchIs(page, () => !document.querySelector(".gt-round.puff"))));
  await page.keyboard.press("KeyR");
  ok("then to the fire shell", (await round(1)) && (await matchIs(page, () => !!document.querySelector(".gt-round.lit"))));
  await page.keyboard.press("KeyR");
  ok("and back to smoke", (await round(2)) && (await matchIs(page, () => !!document.querySelector(".gt-round.puff"))));
  await page.context().close();
}

// ---- the third road and its trebuchet (phase 5) --------------------------------------------------
const both = JSON.stringify({ ...JSON.parse(walked), ...Object.fromEntries(["timber", "ninepins", "chandler", "ember", "meadow"].map((id) => [id, { won: true, seals: [true, false, false], best: 3000, shots: 5, tries: 1 }])) });
/** Stop drawing the world (the page goes on), or draw it again: a software renderer shows a frame a second, and the arm is over in three. */
const quiet = (page, on) => S(page, (on) => {
  const P = window.__sandbox.renderer.post;
  window.__draw ??= P.render.bind(P);
  P.render = on ? () => {} : window.__draw;
}, on);
/** A picture with the world drawn in it. */
const drawn = async (page, name) => {
  const was = await S(page, () => window.__sandbox.frames);
  await quiet(page, false);
  await matchIs(page, (was) => window.__sandbox.frames > was + 2, was);
  await shot(page, name);
  await quiet(page, true);
};
/** Let go of the sling when the stone is on its way, by whatever `press` is: true once it flies. */
const slung = async (page, press) => {
  const over = await matchIs(page, () => { const s = window.__sandbox.swing; return s.on && s.way !== null && s.way < 1.05 && s.way > 0.2; }, undefined, 20);
  await press();
  return over && (await matchIs(page, () => !window.__sandbox.swing.on && window.__sandbox.renderer.engines.great.count === 1));
};
if (only.includes("lean")) {
  const page = await open("webgl-low", { "keepfall.march": both });
  const stops = () => S(page, () => [...document.querySelectorAll(".stop")].map((b) => (b.disabled ? 0 : 1)).join(""));
  ok("with two roads walked, the title goes on to the third", (await text(page, '.front [data-do="road"] b')) === "The lean year");
  await press(page, "road");
  ok("five castles, one of them open", (await stops()) === "10000", await stops());
  await shot(page, "lean-road");
  await S(page, () => document.querySelector('.stop[data-v="patience"]').click());
  ok("Old Patience's order opens", (await text(page, ".front h2")) === "Old Patience");
  await fieldReady(page);
  await press(page, "field");
  ok("you are at the engine, and nothing else is there to be at", await matchIs(page, () => { const g = [...document.querySelectorAll(".gt")].filter((e) => !e.hidden); return window.__sandbox.view === "sight" && g.length === 1 && g[0].textContent.includes("Trebuchet"); }));
  await matchIs(page, () => window.__sandbox.match.tick > 60);
  await quiet(page, true);
  await page.keyboard.down("Space");
  await sleep(1100);
  await page.keyboard.up("Space");
  ok("Space fills the box, and the pin is out", await matchIs(page, () => window.__sandbox.swing.on, undefined, 20));
  ok("Space again, and the stone is away", await slung(page, () => page.keyboard.press("Space")));
  await drawn(page, "lean-ride");
  ok("one stone is one shot", await matchIs(page, () => window.__sandbox.match.shots[1] === 1));
  // Then as a good hand throws: a stone for each tower, and another where one was not enough.
  for (let k = 0; k < 8 && !(await S(page, () => !!window.__sandbox.match.result)); k++) {
    await matchIs(page, () => window.__sandbox.reload[8] <= 0 || !!window.__sandbox.match.result);
    if (await S(page, () => !!window.__sandbox.match.result)) break;
    const a = await S(page, () => window.__sandbox.aimAtPoint(8, window.__sandbox.match.siege.done ? 15 : -15, 5, -14));
    await sleep(300);
    await S(page, (c) => window.__sandbox.fire(c), a.charge);
    await slung(page, () => S(page, () => window.__sandbox.letGo(45)));
  }
  await quiet(page, false);
  ok("both towers down is a siege won", (await toTheEnd(page)) && (await text(page, ".front h2")) === "Taken");
  await shot(page, "lean-end");
  await press(page, "next");
  ok("onward is the next castle of that road", (await text(page, ".front h2")) === "The Bucket");
  await page.context().close();
}

// ---- the fourth road (5.3) ---------------------------------------------------------------------
if (only.includes("tall")) {
  const three = JSON.stringify({ ...JSON.parse(both), ...Object.fromEntries(["patience", "bucket", "stones", "pay", "seat"].map((id) => [id, { won: true, seals: [true, false, false], best: 3000, shots: 5, tries: 1 }])) });
  const page = await open("webgl-low", { "keepfall.march": three });
  ok("with three roads walked, the title goes on to the fourth", (await text(page, '.front [data-do="road"] b')) === "The tall year");
  await press(page, "road");
  const stops = await S(page, () => [...document.querySelectorAll(".stop")].map((b) => (b.disabled ? 0 : 1)).join(""));
  ok("one of its castles is open", /^10+$/.test(stops), stops);
  ok("and each has an engraving and a lord's flag over it", await S(page, () => [...document.querySelectorAll(".stop")].every((b) => b.querySelector(".vig .f"))));
  await shot(page, "tall-road");
  await S(page, () => document.querySelector('.stop[data-v="logs"]').click());
  ok("the log pile's order opens", (await text(page, ".front h2")) === "The Log Pile");
  await fieldReady(page);
  await shot(page, "tall-brief");
  await page.context().close();
}

// ---- today's siege -----------------------------------------------------------------------------
if (only.includes("today")) {
  const page = await open("webgl-low");
  await press(page, "today");
  ok("today's siege has its date and its week", /^\d{1,2} [A-Z][a-z]+$/.test(await text(page, ".fp-date")) && (await S(page, () => document.querySelectorAll(".fp-week li").length)) === 7);
  await fieldReady(page);
  await press(page, "field");
  await S(page, () => window.__sandbox.cut(0, "face"));
  ok("it ends with a line to send", (await toTheEnd(page)) && /^Keepfall, \d/.test(await text(page, ".fp-share span")));
  ok("and the day is kept", await S(page, () => Object.values(JSON.parse(localStorage.getItem("keepfall.daily") ?? "{}")).some((d) => d.won)));
  await shot(page, "today");
  await page.context().close();
}

// ---- a duel (phase 5) --------------------------------------------------------------------------
if (only.includes("duel")) {
  const page = await open("webgl-low");
  await press(page, "duel");
  ok("a duel is offered, three to choose from", (await text(page, ".front h2")) === "A duel" && (await S(page, () => document.querySelectorAll('[data-do="level"]').length)) === 3);
  await S(page, () => document.querySelector('[data-do="level"][data-v="warlord"]').click());
  ok("and what each is like at it", /range/.test(await text(page, ".fp-blurb")), await text(page, ".fp-blurb"));
  await shot(page, "duel-page");
  await S(page, () => document.querySelector('[data-do="level"][data-v="squire"]').click());
  await press(page, "fight");
  await page.waitForFunction(() => window.__sandbox.mode === "versus" && window.__sandbox.match?.tick > 30 && !document.body.classList.contains("unlit"), null, { timeout: 240000 });
  await quiet(page, true);
  const guns = () => S(page, () => [...document.querySelectorAll(".gt")].filter((e) => !e.hidden).map((e) => e.querySelector(".gt-n").textContent + e.querySelector(".gt-name").textContent).join(","));
  ok("four guns, by the numbers 1 to 4", (await guns()) === "1Long gun,2Mortar,3Long gun,4Trebuchet", await guns());
  ok("two keeps and a clock that runs down", await matchIs(page, () => document.querySelector(".f-keeps").getClientRects().length > 0 && /^4:[0-5]\d$/.test(document.querySelector(".f-clock").textContent)));
  ok("and nothing else: no purse, no war table, no volley", !(await seen(page, ".f-purse")) && !(await seen(page, ".f-table")) && !(await seen(page, ".f-volley")));
  await page.keyboard.press("Digit4");
  ok("4 is the trebuchet", await matchIs(page, () => document.querySelector(".gt.on .gt-name")?.textContent === "Trebuchet"));
  await page.keyboard.press("Digit2");
  ok("and 2 the mortar", await matchIs(page, () => document.querySelector(".gt.on .gt-name")?.textContent === "Mortar"));
  await page.keyboard.press("KeyB");
  ok("there is nothing to build", await S(page, () => document.getElementById("build").hidden));
  await drawn(page, "duel-field");
  ok("the other side shoots back", await matchIs(page, () => window.__sandbox.match.shots[0] > 0));
  await S(page, () => window.__sandbox.cut(0, "face"));
  await quiet(page, false);
  ok("the first banner down ends it", (await toTheEnd(page)) && (await text(page, ".front h2")) === "Victory");
  await shot(page, "duel-end");
  await press(page, "title");
  await press(page, "duel");
  ok("and it is kept beside the Squire's name", /1/.test(await text(page, '[data-do="level"][data-v="squire"] small')), await text(page, '[data-do="level"][data-v="squire"] small'));
  await page.context().close();
}

// ---- a skirmish --------------------------------------------------------------------------------
if (only.includes("skirmish")) {
  const page = await open("webgl-low");
  await press(page, "skirmish");
  const cards = () => S(page, () => [...document.querySelectorAll(".front .shields button")].map((b) => b.dataset.nation).join());
  const turn = (k) => S(page, (k) => document.querySelectorAll(".front .shields button")[k].click(), k);
  ok("two shields: the shooters against the army", (await cards()) === "ashwright,graniteborn", await cards());
  await turn(1);
  ok("a card is turned over by a press", (await cards()) === "ashwright,ashwright", await cards());
  await turn(1);
  await shot(page, "shields");
  await S(page, () => { document.querySelector('[data-do="level"][data-v="squire"]').click(); document.querySelector('[data-do="light"][data-v="winter"]').click(); });
  await press(page, "fight");
  await page.waitForFunction(() => window.__sandbox.mode === "versus" && window.__sandbox.match?.tick > 30 && !document.body.classList.contains("unlit"), null, { timeout: 240000 });
  ok("it is fought in the light that was asked for", (await S(page, () => window.__sandbox.renderer.moodNow)) === "winter");
  ok("and between the two on the shields", (await S(page, () => window.__sandbox.nations.join())) === "graniteborn,ashwright", await S(page, () => window.__sandbox.nations.join()));
  ok("two keeps, a clock and a purse", await matchIs(page, () => [".f-keeps", ".f-purse"].every((q) => document.querySelector(q).getClientRects().length > 0)));
  // The sergeant spends the gold: three words by the purse, and B goes round them.
  const word = () => S(page, () => document.querySelector('.f-line[aria-pressed="true"] span')?.textContent ?? "");
  ok("three words by the purse, men first, and no price list", (await word()) === "Men" && (await S(page, () => [...document.querySelectorAll(".f-line")].filter((n) => n.getClientRects().length).length)) === 3 && (await S(page, () => document.querySelector(".f-build").getClientRects().length)) === 0);
  await page.keyboard.press("KeyB");
  ok("B says guns", await matchIs(page, () => document.querySelector('.f-line[aria-pressed="true"] span').textContent === "Guns" && document.getElementById("build").hidden));
  await page.keyboard.press("KeyB");
  ok("and then walls: the household follows", await matchIs(page, () => document.querySelector('.f-line[aria-pressed="true"] span').textContent === "Walls"));
  await S(page, () => document.querySelector('.f-line').click());
  ok("a click says men again", await matchIs(page, () => document.querySelector('.f-line[aria-pressed="true"] span').textContent === "Men"));
  ok("and something is built with nobody asking for it", await matchIs(page, () => window.__sandbox.ownPlots.filter((p) => p.state === 1 || p.state === 2).length > 2));
  await shot(page, "purse");
  // (From here on a captain who would rather do it all himself.)
  await S(page, () => { const b = document.getElementById("by-hand"); b.checked = true; b.dispatchEvent(new Event("change")); });
  await page.keyboard.press("KeyB");
  ok("bought by hand, B opens the ledger, a short list", await matchIs(page, () => { const n = document.querySelectorAll("#build .choice2").length; return !document.getElementById("build").hidden && n >= 4 && n <= 10; }));
  await shot(page, "build");
  // Men for gold (5.7): a row of the ledger; and one more company with every order below, or a castle whose captain only stands about is stormed before a slow page has shown all of this.
  ok("the ledger has men for hire", await matchIs(page, () => [...document.querySelectorAll("#build .choice2")].some((n) => /Hire a company/.test(n.textContent))));
  ok("and a company comes for gold", await matchIs(page, () => {
    const B = window.__sandbox, came = B.match.hire.wait[1] > 0;
    if (!came && B.match.gold[1] >= 120) B.input({ kind: "hire", what: "company" });
    return came;
  }, null, 1000));
  const company = () => S(page, () => void window.__sandbox.input({ kind: "hire", what: "company" }));
  // (Quickly, one on top of the other: the mouse is on its way back to the gun when the table wants it.)
  await page.keyboard.press("KeyB");
  await page.keyboard.press("Tab");
  ok("Tab opens the war table", await matchIs(page, () => document.body.classList.contains("at-table") && window.__sandbox.view === "overview" && document.getElementById("command").getClientRects().length > 0));
  await sleep(1500);
  ok("and nothing else", (await at(page)) === "");
  ok("it is a map, with both castles named on it", await matchIs(page, () => window.__sandbox.renderer.inkSet.map === 1 && [...document.querySelectorAll(".map-name")].filter((n) => n.style.opacity === "1").length === 2), await S(page, () => [...document.querySelectorAll(".map-name")].map((n) => n.textContent).join(", ")));
  ok("the masons and the household are his to order by hand", await matchIs(page, () => document.querySelector('#command [data-repair="walls"]').getClientRects().length > 0 && document.getElementById("household-btn").getClientRects().length > 0));
  for (const [name, n] of [["Charge", 2], ["Hold", 1], ["Advance", 0]]) {
    await company();
    await S(page, (n) => document.querySelector(`#command [data-order="${n}"]`).click(), n);
    ok(`${name} is an order`, await matchIs(page, (n) => window.__sandbox.match.order === n, n));
  }
  for (const n of [3, 2, 1]) {
    await company();
    await page.keyboard.down("Control");
    await page.keyboard.press(`Digit${n}`);
    await page.keyboard.up("Control");
    ok(`and so is Ctrl ${n}`, await matchIs(page, (n) => window.__sandbox.match.order === n - 1, n));
  }
  for (const r of ["left", "right", "centre"]) {
    await company();
    await S(page, (r) => document.querySelector(`#command [data-route="${r}"]`).click(), r);
    ok(`the ${r} road`, await matchIs(page, (r) => document.querySelector(`#command [data-route="${r}"]`).getAttribute("aria-pressed") === "true", r));
    ok("and it is marked on the map", await matchIs(page, (r) => window.__sandbox.renderer.post.ink.chart.u.roads.value.toArray().slice(0, 3).join() === { left: "1,0,0", centre: "0,1,0", right: "0,0,1" }[r], r));
  }
  await S(page, () => document.querySelector('#command [data-repair="walls"]').click());
  ok("the masons leave the walls", await matchIs(page, () => document.querySelector('#command [data-repair="walls"]').getAttribute("aria-pressed") === "false"));
  await page.keyboard.press("KeyJ");
  ok("J opens the muster roll", await matchIs(page, () => !document.getElementById("household").hidden && document.querySelectorAll("#hh-list .hh-row").length >= 6));
  const clear = await S(page, () => { const a = document.getElementById("household").getBoundingClientRect(), b = document.getElementById("command").getBoundingClientRect(), p = document.querySelector(".f-purse").getBoundingClientRect(); const hit = (x, y) => x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom; return [hit(a, b), hit(p, b)].join(); });
  ok("nothing on the table lies over anything else", clear === "false,false", clear);
  await shot(page, "table");
  await page.keyboard.press("KeyJ");
  await page.keyboard.press("Tab");
  ok("Tab goes back to the guns", await matchIs(page, () => window.__sandbox.view === "sight" && !document.body.classList.contains("at-table")));
  ok("and the gun has the mouse again", await matchIs(page, () => !!document.pointerLockElement), await S(page, () => window.__mouse.slice(-8).join("; ")));
  await S(page, () => Document.prototype.exitPointerLock.call(document));
  ok("letting it go pauses", await matchIs(page, () => document.body.dataset.page === "pause"));
  await press(page, "resume");
  ok("and going back takes it", await matchIs(page, () => !document.body.dataset.page && !!document.pointerLockElement));
  await page.keyboard.press("KeyP");
  ok("P pauses", await matchIs(page, () => document.body.dataset.page === "pause"));
  await press(page, "settings");
  await sleep(600);
  ok("settings open over it", await seen(page, "#help"));
  await shot(page, "pause");
  await S(page, () => document.getElementById("help-close").click());
  await press(page, "photo");
  ok("a picture can be taken from there, and the page steps aside", await matchIs(page, () => !document.getElementById("photo").hidden && !document.body.dataset.page && window.__sandbox.photoState?.kind === "match"));
  await S(page, () => document.querySelector('#photo [data-look="ink"]').click());
  ok("engraved, if you like", await matchIs(page, () => window.__sandbox.renderer.ink === 1));
  const [plate] = await Promise.all([page.waitForEvent("download"), S(page, () => document.getElementById("photo-save").click())]);
  await plate.saveAs(`${out}march-plate.png`);
  await S(page, () => document.getElementById("photo-leave").click());
  ok("and the pause page is back after", await matchIs(page, () => document.body.dataset.page === "pause" && document.getElementById("photo").hidden));
  await page.keyboard.press("KeyP");
  ok("P goes on as well", await matchIs(page, () => !document.body.dataset.page));
  await page.keyboard.press("KeyP");
  await matchIs(page, () => document.body.dataset.page === "pause");
  await press(page, "resume");
  const t0 = await S(page, () => window.__sandbox.match.tick);
  ok("and the match goes on", await matchIs(page, (t0) => window.__sandbox.match.tick > t0 + 30, t0));
  await page.context().close();
}

// ---- a siege watched again ---------------------------------------------------------------------
if (only.includes("replay")) {
  const page = await open("siege=brothers-webgl-low");
  await S(page, () => { window.__sandbox.select(4); window.__sandbox.aimAtPoint(4, 0, 9, 0); window.__sandbox.fire(); });
  await matchIs(page, () => window.__sandbox.match.shots[1] > 0);
  await sleep(3000);
  const file = await S(page, () => window.__sandbox.saveLog());
  await page.setInputFiles("#replay-file", { name: "siege.json", mimeType: "application/json", buffer: Buffer.from(file) });
  ok("a saved siege opens", await matchIs(page, () => window.__sandbox.mode === "watch" && window.__sandbox.match?.tick > 20));
  await sleep(1500);
  ok("in its own light, with its own order", (await S(page, () => window.__sandbox.renderer.moodNow)) === "night" && (await text(page, ".f-order-text")) === "Silence all four of their guns");
  ok("and nothing to press but the bar", !(await seen(page, ".gt")) && !(await seen(page, ".f-table")) && (await seen(page, "#watch-bar")));
  await shot(page, "replay");
  await page.context().close();
}

// ---- a phone -----------------------------------------------------------------------------------
if (only.includes("phone")) {
  for (const [name, w, h] of [["on its side", 844, 390], ["upright", 390, 844]]) {
    const page = await open("webgl-low-touch", {}, { viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
    const inside = () => S(page, () => { const W = innerWidth, H = innerHeight; return [...document.querySelectorAll(".fp-nav button b, .fp-foot button")].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= W + 1 && r.bottom <= H + 1; }); });
    ok(`${name}: the title fits`, await inside());
    await press(page, "road");
    await S(page, () => document.querySelector('.stop[data-v="toll"]').click());
    await fieldReady(page);
    ok(`${name}: the way on is in reach`, await S(page, () => { const r = document.querySelector('.front [data-do="field"]').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0; }));
    await press(page, "field");
    ok(`${name}: a red button and a glass`, await matchIs(page, () => [".f-trigger", ".f-glass"].every((q) => { const e = document.querySelector(q); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden"; })));
    const before = await S(page, () => window.__sandbox.knock.aims[0].yaw);
    const touch = await page.context().newCDPSession(page);
    const point = (type, x, y) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y, id: 1 }] });
    await point("touchStart", w * 0.4, h * 0.4);
    for (let k = 1; k <= 6; k++) await point("touchMove", w * 0.4 + k * 14, h * 0.4), await sleep(120);
    await point("touchEnd");
    await sleep(1500);
    ok(`${name}: a drag aims`, Math.abs((await S(page, () => window.__sandbox.knock.aims[0].yaw)) - before) > 0.002);
    const b = await page.locator(".f-trigger").boundingBox();
    await point("touchStart", b.x + b.width / 2, b.y + b.height / 2);
    await sleep(200);
    await point("touchEnd");
    ok(`${name}: the red button fires`, await matchIs(page, () => window.__sandbox.match.shots[1] === 1));
    const over = await S(page, () => { const R = [...document.querySelectorAll(".f-trigger, .f-glass, .gt, .f-menu")].filter((e) => !e.hidden && e.getClientRects().length).map((e) => [e.className, e.getBoundingClientRect()]); for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const [a, x] = R[i], [b, y] = R[j]; if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) return `${a} and ${b}`; } return ""; });
    ok(`${name}: no two buttons overlap`, over === "", over);
    await shot(page, `phone-${w}`);
    await page.context().close();
  }
  // 3.7: no R on a phone: the gun you are at, tapped, takes its other round.
  const page = await open("siege=timber-webgl-low-touch", {}, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  ok("on a phone the gun shows its flame", await matchIs(page, () => !!document.querySelector(".gt-round.lit")));
  const tap = async () => { const r = await page.locator(".gt:has(.gt-round)").boundingBox(); await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); };
  await tap();
  ok("a tap on it loads the other round", await matchIs(page, () => !!document.querySelector(".gt-round") && !document.querySelector(".gt-round.lit")));
  await tap();
  ok("and another the first again", await matchIs(page, () => !!document.querySelector(".gt-round.lit")));
  await shot(page, "phone-dry");
  await page.context().close();
  // Phase 5: the red button fills a trebuchet's box, and lets go of its sling.
  const engine = await open("siege=patience-webgl-low-touch", {}, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const r = await engine.locator(".f-trigger").boundingBox(), hand = await engine.context().newCDPSession(engine);
  const thumb = (type) => hand.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id: 1 }] });
  await matchIs(engine, () => window.__sandbox.match.tick > 60);
  await quiet(engine, true);
  await thumb("touchStart");
  await sleep(900);
  await thumb("touchEnd");
  ok("on a phone the red button fills the box and pulls the pin", await matchIs(engine, () => window.__sandbox.swing.on, undefined, 20));
  ok("and then says to let go", await matchIs(engine, () => document.querySelector(".f-trigger").textContent.trim() === "Let go!", undefined, 20));
  ok("a tap on it, and the stone is away", await slung(engine, async () => (await thumb("touchStart"), await sleep(40), await thumb("touchEnd"))));
  await drawn(engine, "phone-lean");
  await engine.context().close();
}

ok("nothing went wrong in the console", errors.length === 0, errors.slice(0, 3).join(" | ").slice(0, 600));
await browser.close();
await server.close();
console.log(failed ? `march check: ${failed} failed` : "march check passed");
process.exit(failed ? 1 : 0);
