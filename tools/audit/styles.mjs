// Audit C, item 9: how much the pages agree with each other.
//
//   node tools/audit/styles.mjs label=before part=static     the sheets alone: radii, sizes, families, every transition and animation (no browser)
//   node tools/audit/styles.mjs label=before part=furniture   item 11: every element that can be on the screen at the gun in a skirmish, its words and its size
//   node tools/audit/styles.mjs label=before                  the sheets, and every page and panel a player can reach: what is computed on everything to be seen,
//                                                             text under 12 px, lines over 80 characters, and what can be pressed while a panel moves
//
// One page of the game, its world undrawn (lib.mjs, quiet), 1440 by 900; then the same pages at a phone's two sizes for small type.
// Writes tools/audit/results/styles-<label>.json.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import postcss from "postcss";
import { ROOT, act, arg, open, picture, sleep, start, text } from "./lib.mjs";

const label = arg("label", "before"), part = arg("part", "all"), port = Number(arg("port", "5430"));
const file = `${ROOT}tools/audit/results/styles-${label}.json`;
mkdirSync(`${ROOT}tools/audit/results`, { recursive: true });
const out = part === "furniture" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { label };
const save = () => writeFileSync(file, JSON.stringify(out, null, 1));
const tally = (list) => [...list.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1]);

// ---- the sheets ------------------------------------------------------------------------------
const SHEETS = ["apps/game/index.html", "apps/game/src/march/march.css", "apps/game/src/march/pages.css"];
const moves = [], frames = {}, source = { radii: [], sizes: [], families: [], rules: 0 };
for (const f of SHEETS) {
  const text = readFileSync(ROOT + f, "utf8");
  // (A page's sheets are cut out of it with their places kept, so that a line here is a line there.)
  const css = f.endsWith(".html") ? text.replace(/<style[^>]*>([\s\S]*?)<\/style>|[^\n]/g, (m, s) => (s === undefined ? " " : m.replace(/<\/?style[^>]*>/g, (t) => " ".repeat(t.length)))) : text;
  const root = postcss.parse(css);
  root.walkAtRules("keyframes", (r) => {
    const props = new Set();
    r.walkDecls((d) => void props.add(d.prop));
    frames[r.params] = { props: [...props], at: `${f.split("/").pop()}:${r.source.start.line}` };
  });
  root.walkRules((r) => {
    if (r.parent?.type === "atrule" && r.parent.name === "keyframes") return;
    source.rules++;
    const media = r.parent?.type === "atrule" ? r.parent.params : "";
    r.walkDecls((d) => {
      const at = `${f.split("/").pop()}:${d.source.start.line}`;
      if (d.prop === "border-radius") source.radii.push(d.value.trim());
      if (d.prop === "font-size") source.sizes.push(d.value.trim());
      if (d.prop === "font") source.sizes.push((/(?:^|\s)((?:[\d.]+px|max\(|min\(|clamp\(|calc\(|var\(--\w+\))[^/]*)\//.exec(d.value)?.[1] ?? d.value).trim());
      if (d.prop === "font" || d.prop === "font-family") source.families.push(/var\((--\w+)\)[^)]*$/.exec(d.value)?.[1] ?? (d.value === "inherit" ? "inherit" : d.value.slice(-30)));
      if (!/^(transition|animation)/.test(d.prop) || /^none/.test(d.value) || /(prefers-reduced-motion)/.test(media)) return;
      moves.push({ kind: d.prop, selector: r.selector.replace(/\s+/g, " "), value: d.value.replace(/\s+/g, " "), at, media });
    });
  });
}
out.sheets = {
  rules: source.rules,
  radii: new Set(source.radii).size, radiiList: tally(source.radii).map(([k, n]) => `${k} ${n}`),
  sizes: new Set(source.sizes).size, sizesTop: tally(source.sizes).slice(0, 30).map(([k, n]) => `${k} ${n}`),
  families: tally(source.families).map(([k, n]) => `${k} ${n}`),
  moves: moves.length, keyframes: Object.keys(frames).length,
};
const times = (v) => [...v.matchAll(/(?<![\w.-])(\d*\.?\d+)(ms|s)\b/g)].map((m) => (m[2] === "s" ? Number(m[1]) * 1000 : Number(m[1])));
const ease = (v) => /cubic-bezier\([^)]*\)|ease-in-out|ease-in|ease-out|linear|ease/.exec(v)?.[0] ?? "ease";
for (const m of moves) {
  m.ms = times(m.value)[0] ?? null;
  m.ease = ease(m.value);
  m.name = /^animation/.test(m.kind) ? (Object.keys(frames).find((k) => new RegExp(`(^|\\s)${k}(\\s|$|,)`).test(m.value)) ?? null) : m.value.split(/[\s,]+/)[0];
}
out.moves = moves;
out.durations = tally(moves.filter((m) => m.ms).map((m) => m.ms)).map(([k, n]) => `${k} ms ${n}`);
out.easings = tally(moves.filter((m) => m.ms).map((m) => m.ease)).map(([k, n]) => `${k} ${n}`);
console.log("sheets", JSON.stringify({ ...out.sheets, sizesTop: undefined, radiiList: undefined }));
console.log("durations", out.durations.join(", "));
console.log("easings", out.easings.join(", "));
save();
if (part === "static") process.exit(0);

// ---- item 11: what is on the screen at the gun ------------------------------------------------------------
const FURNITURE = [
  ["the two keeps and the clock", ".f-keeps"], ["War table, Tab", ".f-table"], ["pause (three lines)", ".f-menu"], ["the purse, all of it", ".f-purse"], ["its words men, guns, walls", ".f-lines"],
  ["the rack of guns", ".f-rack"], ["the gun you are at, with its name", ".gt.on"], ["a gun that is loading", ".gt.loading .gt-load"], ["shots in the box", ".gt.on .gt-pips"], ["the hill's gun", ".gt.take"], ["the flame, or puff, of the other round", ".gt-round"],
  ["the sergeant's line", ".f-voice.in"], ["the key to press", ".f-hint"], ["Volley, F", ".f-volley"], ["the wind, an arrow and a number", ".f-right .wind"],
  ["the cross", "#reticle::before"], ["the marks and the streamer", "#reticle .smarks"], ["the distance read out", ".srange"], ["where the mouse has gone ahead of the gun", "#want"],
  ["the mortar's charge, an arc with distances", ".f-charge svg"], ["its distance", ".f-charge b"], ["the sling's dial", ".f-swing svg"], ["its words", ".f-swing b"],
  ["the hit mark", "#hitmark svg"], ["the red edge", "#underfire"], ["what a shot did", "#tally"], ["a trick shot", "#trick"], ["gold earned out of sight", "#feed span"], ["gold over what earned it", "#floats span"],
  ["the inset where the shot lands", "#impact"], ["how to leave a shell you ride", "#ride-hint"], ["how much a tower holds (C)", ".eye-label"], ["the plan of the valley (G)", ".f-right .mapbox"],
  ["men in a yard", "#storm"], ["the line to a friend", "#netline"], ["a line to write orders on (Enter)", "#steward-row"], ["a slip in the corner", "#note"], ["a feat (the range only)", "#feat-toast"], ["the next of the pay", ".f-pay"], ["three seals (sieges)", ".f-seals"], ["the order (sieges, duels)", ".f-order"],
];
if (part === "furniture") {
  const s = await start({ port });
  const page = await open(s, "versus=squire", {});
  const E = (f, a) => page.evaluate(f, a);
  // Watched from here on: whatever of these is to be seen, how large it ever was, and what it said.
  await E((list) => {
    const F = (window.__F = list.map(([name, q]) => ({ name, q, frames: 0, w: 0, h: 0, x: 0, y: 0, says: [] })));
    const t0 = performance.now();
    window.__Ft = { n: 0 };
    const tick = () => {
      window.__Ft.n++;
      if (!document.body.classList.contains("at-table"))
        for (const o of F) {
          const pseudo = /(.*)(::before)$/.exec(o.q);
          for (const e of document.querySelectorAll(pseudo ? pseudo[1] : o.q)) {
            if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
            let r = e.getBoundingClientRect();
            if (e.tagName === "svg" && e.getBBox && e.getScreenCTM) { const b = e.getBBox(), m = e.getScreenCTM(); r = { left: m.e + b.x * m.a, top: m.f + b.y * m.d, width: b.width * m.a, height: b.height * m.d }; }
            if (pseudo) { const c = getComputedStyle(e, "::before"); r = { left: r.left + parseFloat(c.left), top: r.top + parseFloat(c.top), width: parseFloat(c.width), height: parseFloat(c.height) }; }
            if (o.q === "#underfire" && Number(getComputedStyle(e).opacity) < 0.05) continue;
            if (r.width < 1 || r.height < 1) continue;
            o.frames++;
            o.first ??= Math.round(performance.now() - t0);
            if (r.width * r.height > o.w * o.h) Object.assign(o, { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) });
            const t = [...e.querySelectorAll("text")].map((x) => x.textContent).join(" ") || e.innerText || "";
            const say = t.replace(/\s+/g, " ").trim().slice(0, 70);
            if (say && o.says.length < 5 && !o.says.some((x) => x.replace(/[\d:.]+/g, "") === say.replace(/[\d:.]+/g, ""))) o.says.push(say);
          }
        }
      requestAnimationFrame(tick);
    };
    tick();
  }, FURNITURE);
  await sleep(2500);
  const always = await text(page);
  const S = (f, a) => E(f, a);
  const key = async (k, ms) => { await page.keyboard.down(k); await sleep(ms); await page.keyboard.up(k); };
  // The long gun: at his tower's foot, twice; then a volley; C and G held.
  for (let k = 0; k < 2; k++) {
    await S((k) => { const x = window.__sandbox; x.aimAtPoint(0, k ? 15 : -15, 3, -16); }, k);
    await sleep(350);
    await page.keyboard.press("Space");
    await sleep(k ? 4500 : 5200);
  }
  await page.keyboard.press("KeyF");
  await sleep(900);
  await key("KeyC", 1100);
  await key("KeyG", 900);
  await key("ArrowRight", 500);
  // The mortar filled and let go, and its shell ridden; the engine and its sling.
  await page.keyboard.press("Digit2");
  await sleep(600);
  await S(() => window.__sandbox.holdCharge(0.55));
  await sleep(900);
  await S(() => window.__sandbox.holdCharge(null));
  await sleep(1500);
  await S(() => { const b = document.getElementById("shotcam"); b.checked = true; b.dispatchEvent(new Event("change")); });
  await S(() => window.__sandbox.select(8));
  await sleep(600);
  await key("Space", 800);
  await sleep(1300);
  await page.keyboard.press("Space");
  await sleep(2500);
  await S(() => window.__sandbox.select(0));
  await sleep(500);
  // The rest as the page itself puts them up.
  await S(() => { const x = window.__sandbox; x.underfire(true); x.hitmark("man"); x.patchMatch({ storm: [0, 400], attackers: [0, 9], defenders: [0, 4] }); });
  await sleep(1200);
  await S(() => window.__sandbox.patchMatch(null));
  await page.keyboard.press("KeyK");
  await sleep(500);
  await page.keyboard.press("KeyK");
  await page.keyboard.press("Enter");
  await sleep(500);
  await page.keyboard.press("Escape");
  // Time enough for the wagons, the hill and the key hints.
  await sleep(26000);
  const seen = await E(() => window.__F), n = await E(() => window.__Ft.n);
  const A = 1440 * 900;
  out.furniture = { at: "1440 by 900, a skirmish against the Squire", frames: n, words: { share: Math.round(always.share * 1000) / 10, pieces: always.list.length }, list: seen.map((o) => ({ name: o.name, px: o.frames ? `${o.w} by ${o.h}` : "-", share: o.frames ? Math.round((10000 * o.w * o.h) / A) / 100 : 0, up: Math.round((100 * o.frames) / n), says: o.says })) };
  save();
  for (const o of out.furniture.list) console.log(o.name.padEnd(46), o.px.padStart(11), `${o.share}%`.padStart(8), `${o.up}% of frames`.padStart(16), " ", o.says.join(" | ").slice(0, 150));
  console.log("words on the screen at the start:", out.furniture.words.share, "% of it,", always.list.map((t) => t.text).join(" | ").slice(0, 400));
  await s.close();
  process.exit(0);
}

// ---- what is computed on a page -------------------------------------------------------------------
/** In the page: everything that can be seen, by its looks. */
function looks() {
  const seen = (e) => e.checkVisibility?.({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) !== false;
  const shade = (e) => { let o = 1; for (let p = e; p; p = p.parentElement) o *= Number(getComputedStyle(p).opacity); return o; };
  const clear = (c) => c === "transparent" || /rgba\([^)]*, 0\)$/.test(c);
  const tag = (e) => (e.id ? `#${e.id}` : typeof e.className === "string" && e.className.trim() ? `.${e.className.trim().split(/\s+/).slice(0, 2).join(".")}` : e.tagName.toLowerCase()) + (e.dataset?.do ? `[${e.dataset.do}]` : "");
  const out = { radii: {}, sizes: {}, cuts: {}, shapes: {}, small: [], long: [], texts: 0, elements: 0 };
  const inc = (o, k, s) => { (o[k] ??= { n: 0, s }).n++; };
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
  for (const e of document.querySelectorAll("body *")) {
    if (/^(SCRIPT|STYLE|OPTION|NOSCRIPT|CANVAS)$/.test(e.tagName)) continue;
    const svg = e.closest("svg");
    if (svg && e.tagName !== "text" && e !== svg) continue;
    if (!seen(e) || shade(e) < 0.15) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const c = getComputedStyle(e);
    out.elements++;
    const sides = ["Top", "Right", "Bottom", "Left"].filter((s) => parseFloat(c[`border${s}Width`]) > 0 && c[`border${s}Style`] !== "none" && !clear(c[`border${s}Color`]));
    const painted = !clear(c.backgroundColor) || c.backgroundImage !== "none" || sides.length > 0 || c.boxShadow !== "none";
    if (painted && !svg) inc(out.radii, c.borderRadius, tag(e));
    const t = own(e);
    if (t && /[\p{L}\p{N}]/u.test(t)) {
      out.texts++;
      // (Type in a drawing is scaled with it.)
      const k = svg && e.getScreenCTM ? Math.abs(e.getScreenCTM().a) : 1, size = Math.round(parseFloat(c.fontSize) * k * 10) / 10;
      const family = c.fontFamily.split(",")[0].replace(/"/g, "");
      inc(out.sizes, size, `${tag(e)} ${t.slice(0, 24)}`);
      inc(out.cuts, `${family}${c.fontStyle === "italic" ? " italic" : ""} ${c.fontWeight}${c.textTransform === "uppercase" ? " capitals" : ""}`, tag(e));
      if (size < 12) out.small.push({ what: t.slice(0, 40), size, tag: tag(e) });
    }
    if (e.matches("button, a[href], select, input:not([type=hidden]), [role=tab], summary, .big")) {
      const line = /underline/.test(c.textDecorationLine);
      const kind = !clear(c.backgroundColor) ? "filled" : sides.length === 4 ? "outlined" : sides.length || line || (c.backgroundImage !== "none" && /0px 2px|100% 2px/.test(c.backgroundSize)) ? "underlined" : "bare words";
      const border = sides.length ? `${sides.length === 4 ? "all" : sides.join("+").toLowerCase()} ${c[`border${sides[0]}Width`]}` : parseFloat(c.borderBottomWidth) > 0 ? `bottom ${c.borderBottomWidth} clear` : "none";
      inc(out.shapes, [`${Math.round(r.height)} high`, `pad ${c.padding}`, `radius ${c.borderRadius}`, `border ${border}`, e.tagName === "INPUT" ? e.type : e.tagName === "SELECT" ? "select" : kind].join(", "), `${tag(e)} ${(e.textContent || e.value || "").replace(/\s+/g, " ").trim().slice(0, 20)}`);
    }
    // How long its lines are: for every piece of running text with nothing but words in it.
    if (!svg && e.textContent.trim().length > 60 && t && c.display !== "inline" && ![...e.querySelectorAll("*")].some((x) => !/^inline/.test(getComputedStyle(x).display))) {
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), rows = new Map(), rg = document.createRange();
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const re = /\S+\s*/g;
        for (let m; (m = re.exec(n.textContent)); ) {
          rg.setStart(n, m.index);
          rg.setEnd(n, m.index + m[0].trimEnd().length);
          const b = rg.getClientRects()[0];
          if (!b) continue;
          const y = [...rows.keys()].find((v) => Math.abs(v - b.top) < b.height * 0.6) ?? b.top;
          rows.set(y, (rows.get(y) ?? 0) + m[0].trimEnd().length + 1);
        }
      }
      const most = Math.max(0, ...[...rows.values()]) - 1;
      if (most > 80) out.long.push({ chars: most, lines: rows.size, tag: tag(e), what: e.textContent.replace(/\s+/g, " ").trim().slice(0, 50) });
    }
  }
  out.moving = [...new Set(document.getAnimations().filter((a) => a.playState === "running").map((a) => a.animationName ?? a.transitionProperty))];
  return out;
}

// ---- the walk -----------------------------------------------------------------------------------------------
// In two sessions, so that neither page grows too large for a small machine: `pages` (the title and everything in front of a
// battle, a siege and its end) and `battle` (a skirmish and all that opens over it). Each keeps what it saw in a scratch file;
// the results are put together from both. The page is on the test clock (`fixed`) and its world stands still while it is looked
// at: what a style sheet says does not hang on how fast this machine is.
const SCRATCH = `${ROOT}node_modules/.scratch/styles-raw-${label}.json`;
mkdirSync(`${ROOT}node_modules/.scratch`, { recursive: true });
const raw = existsSync(SCRATCH) ? JSON.parse(readFileSync(SCRATCH, "utf8")) : { pages: {}, phones: {}, on: {}, during: {}, failed: {} };
const want = part === "all" ? ["pages", "battle"] : part.split(",");
const wide = { width: 1440, height: 900 };
let page, session = "";
const E = (f, a) => page.evaluate(f, a);
const at = () => E(() => document.body.dataset.page ?? "");
const until = (f, a, ms = 120000) => page.waitForFunction(f, a, { timeout: ms, polling: 50 }).then(() => true, () => false);
const freeze = (on) => E((on) => window.__sandbox.freeze(on), on);
/** Look at what is up now, under this name. */
async function look(name, { phone = false } = {}) {
  await sleep(200);
  // (Whatever is still moving is where it is going.)
  await E(() => document.getAnimations().forEach((a) => { try { if ((a.effect?.getTiming().iterations ?? 1) !== Infinity) a.finish(); } catch { /* not one that ends */ } }));
  const l = (raw.pages[name] = await E(looks));
  const sel = moves.map((m) => m.selector.split(",").map((x) => x.replace(/::?(before|after|hover|focus-visible|active|placeholder)\b/g, "").trim()).filter(Boolean).join(","));
  const on = await E((sel) => sel.map((q) => { try { return [...document.querySelectorAll(q)].some((e) => e.checkVisibility({ opacityProperty: false, visibilityProperty: true })); } catch { return false; } }), sel);
  raw.on[name] = moves.filter((_, k) => on[k]).map((m) => `${m.at} ${m.selector}`);
  console.log(name.padEnd(28), `radii ${Object.keys(l.radii).length}  sizes ${Object.keys(l.sizes).length}  cuts ${Object.keys(l.cuts).length}  buttons ${Object.keys(l.shapes).length}  small ${l.small.length}  long ${l.long.length}`);
  if (phone)
    for (const [w, h] of [[844, 390], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      await sleep(300);
      const p = await E(looks);
      raw.phones[`${name}, ${w} by ${h}`] = { sizes: Object.keys(p.sizes).length, least: Math.min(...Object.keys(p.sizes).map(Number)), small: p.small.slice(0, 12).map((x) => `${x.size} px ${x.tag} "${x.what.slice(0, 24)}"`) };
      await page.setViewportSize(wide);
      await sleep(200);
    }
  sum();
}
/** Put the pages together into what is written down. */
function sum() {
  const pages = raw.pages;
  const all = (k) => {
    const m = {};
    for (const p in pages) for (const v in pages[p][k]) ((m[v] ??= { n: 0, s: pages[p][k][v].s, pages: [] }).n += pages[p][k][v].n, m[v].pages.push(p));
    return Object.entries(m).sort((a, b) => b[1].n - a[1].n);
  };
  const line = ([v, o]) => `${v} (${o.n}, on ${o.pages.length}: ${o.s})`;
  out.pages = Object.fromEntries(Object.entries(pages).map(([k, p]) => [k, { elements: p.elements, texts: p.texts, radii: Object.keys(p.radii).length, sizes: Object.keys(p.sizes).length, cuts: Object.keys(p.cuts).length, buttons: Object.keys(p.shapes).length, small: p.small.length, long: p.long.length, radiiAre: Object.keys(p.radii).join(" | "), sizesAre: Object.keys(p.sizes).map(Number).sort((a, b) => a - b).join(" ") }]));
  out.overall = { radii: all("radii").map(line), sizes: all("sizes").sort((a, b) => a[0] - b[0]).map(([v, o]) => `${v} (${o.n}, on ${o.pages.length})`), cuts: all("cuts").map(line), buttons: all("shapes").map(line) };
  out.counts = { pages: Object.keys(pages).length, radii: all("radii").length, sizes: all("sizes").length, cuts: all("cuts").length, buttons: all("shapes").length, buttonKinds: tally(all("shapes").map(([v]) => v.split(", ").at(-1))).map(([k, n]) => `${k} ${n}`), buttonRadii: new Set(all("shapes").map(([v]) => /radius ([^,]*)/.exec(v)[1])).size, buttonPads: new Set(all("shapes").map(([v]) => /pad ([^,]*)/.exec(v)[1])).size };
  const less = {};
  for (const p in pages) for (const x of pages[p].small) ((less[`${x.size} px ${x.tag} "${x.what.slice(0, 24)}"`] ??= []).push(p));
  out.small = Object.entries(less).map(([k, v]) => `${k}: ${[...new Set(v)].join(", ")}`).slice(0, 40);
  const more = {};
  for (const p in pages) for (const x of pages[p].long) ((more[`${x.chars} characters, ${x.lines} lines, ${x.tag} "${x.what}"`] ??= []).push(p));
  out.long = Object.entries(more).map(([k, v]) => `${k}: ${[...new Set(v)].join(", ")}`).sort((a, b) => parseInt(b) - parseInt(a)).slice(0, 30);
  out.phones = raw.phones;
  out.during = Object.values(raw.during).flat();
  out.failed = Object.values(raw.failed).flat();
  // Which of the sheets' moves belong to something that was up, and on how many of the pages.
  out.moves = moves.map((m) => ({ ...m, on: Object.values(raw.on).filter((l) => l.includes(`${m.at} ${m.selector}`)).length }));
  out.movesUsed = out.moves.filter((m) => m.on > 0).length;
  writeFileSync(SCRATCH, JSON.stringify(raw));
  save();
}
const step = async (name, f) => {
  try {
    await f();
  } catch (e) {
    (raw.failed[session] ??= []).push(`${name}: ${String(e).slice(0, 160)}`);
    console.log("FAILED", name, String(e).slice(0, 200));
  }
};

// ---- pressing while it moves ------------------------------------------------------------------------------------
/**
 * `go` starts a movement (in the page). Every animation it starts is held, and put at each moment of its run in turn (on the
 * animation's own clock, so a slow machine changes nothing): from which moment on is the middle of `target`, where it comes
 * to rest, what would be clicked there?
 */
async function held(name, go, target) {
  const r = await E(async ({ go, target }) => {
    new Function(go)();
    // (Two frames: the first lays the page out, the second has its animations.)
    await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    const A = document.getAnimations().filter((a) => (a.effect?.getTiming().iterations ?? 1) !== Infinity);
    const end = (a) => { const t = a.effect.getComputedTiming(); return t.endTime; };
    A.forEach((a) => a.pause());
    const last = Math.max(0, ...A.map(end));
    A.forEach((a) => (a.currentTime = end(a)));
    const e = [...document.querySelectorAll(target)].find((x) => x.getClientRects().length && !x.closest("[inert]"));
    if (!e) return { none: true, last };
    const b = e.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    let from = null, lost = [];
    for (let t = 0; t <= last; t += 20) {
      A.forEach((a) => (a.currentTime = Math.min(t, end(a))));
      const on = document.elementFromPoint(x, y), yes = !!on && (on === e || e.contains(on));
      if (yes && from === null) from = t;
      if (!yes && from !== null) lost.push(t);
    }
    const names = {};
    for (const a of A) { const n = a.animationName ?? `transition ${a.transitionProperty}`, k = `${n} ${Math.round(a.effect.getComputedTiming().activeDuration)} ms`; names[k] = (names[k] ?? 0) + 1; }
    A.forEach((a) => { try { a.play(); a.finish(); } catch { /* gone */ } });
    return { from, lost: lost.length, last: Math.round(last), names };
  }, { go, target });
  (raw.during[session] ??= []).push({ name, lasts: r.last, clickable: r.none ? "no target" : r.from, runs: Object.entries(r.names ?? {}).map(([k, n]) => `${k}${n > 1 ? ` x${n}` : ""}`).slice(0, 6) });
  console.log("moving ", name.padEnd(36), `lasts ${r.last} ms, its target can be clicked from ${r.from} ms on`, JSON.stringify(r.names ?? {}).slice(0, 160));
  sum();
  return r;
}
/** A real key or click with every movement held half way: does it take? `go` opens the thing, `took` says so. */
async function pressed(name, go, input, took, settle = 1500) {
  await E(async (go) => {
    new Function(go)();
    await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    window.__held = document.getAnimations().filter((a) => (a.effect?.getTiming().iterations ?? 1) !== Infinity);
    window.__held.forEach((a) => { a.pause(); a.currentTime = a.effect.getComputedTiming().endTime / 2; });
  }, go);
  const n = await E(() => window.__held.length);
  await input();
  const began = Date.now();
  let yes = false;
  while (Date.now() - began < settle && !(yes = await E((f) => !!new Function(`return ${f}`)(), took))) await sleep(30);
  await E(() => window.__held.forEach((a) => { try { a.play(); a.finish(); } catch { /* gone */ } }));
  (raw.during[session] ??= []).push({ name, held: n, took: yes });
  console.log("pressed", name.padEnd(56), `${n} movements held half way:`, yes ? "it took" : "nothing");
  sum();
  return yes;
}
/** What a key does to the page as if it were struck (a real one cannot be sent from inside the page). */
const strike = (code, k) => `dispatchEvent(new KeyboardEvent("keydown", { code: "${code}", key: "${k}", bubbles: true })); setTimeout(() => dispatchEvent(new KeyboardEvent("keyup", { code: "${code}", key: "${k}", bubbles: true })), 60)`;

const s = await start({ port });
const walked = JSON.stringify({ toll: { won: true, seals: [true, false, false], best: 3000, shots: 5, tries: 1 } });
if (want.includes("pages")) {
  session = "pages";
  raw.during[session] = [];
  raw.failed[session] = [];
  page = await open(s, "net=local-fixed", { store: { "keepfall.march": walked } });
  await freeze(true);
  await step("title", () => look("title", { phone: true }));
  await step("road", async () => {
    await held("title to the road (a leaf turned)", `document.querySelector('.front [data-do="road"]').click()`, '.stop[data-v="ford"]');
    await look("road", { phone: true });
    await held("another sheet of the road", `document.querySelector('.front [data-do="sheet"][data-v="1"]').click()`, '.front:not(.under):not(.turned) [data-do="sheet"][data-v="0"]');
    await held("the road back to the title", `document.querySelector('.front [data-do="title"]').click()`, '.front [data-do="today"]');
    await pressed("Enter as the road is turned to", `document.querySelector('.front [data-do="road"]').click()`, () => page.keyboard.press("Enter"), `document.body.dataset.page === "brief"`, 4000);
  });
  await step("menus", async () => {
    if ((await at()) === "brief") { await act(page, "road"); await sleep(500); }
    await act(page, "title");
    await sleep(400);
    await held("title to the skirmish (words dry)", `document.querySelector('.front [data-do="skirmish"]').click()`, '.front [data-do="fight"]');
    await look("skirmish", { phone: true });
    const a = await E(() => document.querySelectorAll(".front .shields button")[1].dataset.nation);
    await pressed("a shield's card pressed again as it turns", `document.querySelectorAll(".front .shields button")[1].click()`, () => page.locator(".front .shields button").nth(1).click({ force: true, noWaitAfter: true }), `document.querySelectorAll(".front .shields button")[1].dataset.nation === "${a}"`);
    await act(page, "title");
    await sleep(400);
    await act(page, "duel");
    await sleep(400);
    await look("duel", { phone: true });
    await act(page, "title");
    await sleep(400);
    await act(page, "feats");
    await sleep(300);
    await look("book of feats", { phone: true });
    await E(() => document.getElementById("book-close").click());
    await held("settings open", `document.querySelector('.front [data-do="settings"]').click()`, "#help-tab-settings");
    await look("keys", { phone: true });
    await E(() => document.getElementById("help-tab-settings").click());
    await look("settings", { phone: true });
    await E(() => document.getElementById("help-close").click());
    await act(page, "online");
    await sleep(2500);
    await look("lobby", { phone: true });
    await E(() => document.getElementById("online-back").click());
    await until(() => document.body.dataset.page === "title");
  });
  const ready = () => until(() => document.querySelector('.front [data-do="field"]')?.disabled === false);
  await step("today", async () => {
    await freeze(false);
    await act(page, "today");
    await ready();
    await freeze(true);
    await look("today's siege", { phone: true });
  });
  await step("order", async () => {
    await freeze(false);
    await act(page, "title");
    await sleep(500);
    await act(page, "road");
    await sleep(500);
    await E(() => document.querySelector('.stop[data-v="toll"]').click());
    await ready();
    await freeze(true);
    await look("a siege's order", { phone: true });
  });
  await step("the field", async () => {
    await freeze(false);
    await pressed("Space as the paint floods in (the gun is loaded)", `document.querySelector('.front [data-do="field"]').click()`, () => page.keyboard.press("Space"), "window.__sandbox.match.shots[1] > 0", 4000);
    await sleep(1500);
    await look("at the gun, first siege", { phone: true });
  });
  await step("pause", async () => {
    await held("the pause card rises", strike("KeyP", "p"), '.front [data-do="resume"]');
    if ((await at()) !== "pause") await until(() => document.body.dataset.page === "pause", null, 3000);
    await look("pause", { phone: true });
    await E(() => document.querySelector('.front [data-do="photo"]').click());
    await until(() => !document.getElementById("photo").hidden);
    await look("photo mode", { phone: true });
    await E(() => document.getElementById("photo-leave").click());
    await until(() => document.body.dataset.page === "pause");
    await page.keyboard.press("KeyP");
    await until(() => !document.body.dataset.page);
    await pressed("P again as the pause card rises", strike("KeyP", "p"), () => page.keyboard.press("KeyP"), "!document.body.dataset.page");
    if ((await at()) === "pause") await page.keyboard.press("KeyP");
    await sleep(300);
    await page.keyboard.press("KeyK");
    await until(() => !document.getElementById("note").hidden, null, 3000);
    await look("a slip in the corner");
  });
  await step("a clip, and the last page", async () => {
    await E(() => window.__sandbox.cut(0, "face"));
    if (await until(() => window.__sandbox.replay.playing, null, 200000)) {
      await sleep(1200);
      await look("a clip (the last blow)");
    } else raw.failed[session].push("no clip played");
    for (let k = 0; k < 60 && (await at()) !== "end"; k++) {
      await page.keyboard.press("Escape");
      await sleep(250);
    }
    await until(() => document.body.dataset.page === "end");
    await look("end of a siege, won", { phone: true });
    await act(page, "numbers");
    await sleep(300);
    await E(() => (document.getElementById("end-log-box").open = true));
    await look("the numbers", { phone: true });
    await E(() => document.getElementById("end-back").click());
    await until(() => document.body.dataset.page === "end");
    await held("the last page, its seals stamped", `document.querySelector(".front").classList.remove("back"); const f = document.querySelector(".fp-seals"); f.replaceWith(f.cloneNode(true))`, '.front [data-do="next"]');
  });
  await step("film", async () => {
    if (await E(() => window.__sandbox.playFilm(1))) {
      await sleep(3000);
      await look("film");
      await page.keyboard.press("Escape");
      await until(() => document.body.dataset.page === "end", null, 20000);
    } else raw.failed[session].push("no film");
  });
  await step("onward", () => held("the next order (a page's words dry)", `document.querySelector('.front [data-do="next"]').click()`, '.front [data-do="road"]'));
  await page.context().close();
}

if (want.includes("battle")) {
  session = "battle";
  raw.during[session] = [];
  raw.failed[session] = [];
  page = await open(s, "versus=squire-fixed", { store: { "keepfall.march": walked } });
  await until(() => window.__sandbox.match?.tick > 60);
  await step("field", async () => {
    await sleep(1200);
    await look("at the gun, a skirmish", { phone: true });
  });
  const table = (on) => until((on) => document.body.classList.contains("at-table") === on, on, 8000);
  await step("war table", async () => {
    await page.keyboard.press("Tab");
    await table(true);
    await sleep(600);
    await look("war table", { phone: true });
    await pressed("an order clicked as the map comes up", "", () => page.locator('#command [data-order="1"]').click({ force: true }), "window.__sandbox.match.order === 1", 3000);
    const b = await page.locator('#command [data-order="2"]').boundingBox();
    await page.mouse.move(700, 300);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
    await until(() => !document.getElementById("tip").hidden, null, 3000);
    await look("war table, a tooltip");
    await page.mouse.move(700, 300);
    await pressed("Tab again at once", strike("Tab", "Tab"), () => page.keyboard.press("Tab"), "document.body.classList.contains('at-table')", 2500);
    if (await E(() => document.body.classList.contains("at-table"))) await page.keyboard.press("Tab");
    await table(false);
  });
  await step("by hand", async () => {
    await E(() => { const b = document.getElementById("by-hand"); b.checked = true; b.dispatchEvent(new Event("change")); });
    await sleep(200);
    await page.keyboard.press("KeyB");
    await until(() => !document.getElementById("build").hidden);
    await freeze(true);
    await look("ledger (B, by hand)", { phone: true });
    for (const [name, re] of [["ledger, a gun for the wall", "gun for the wall"], ["ledger, piers for the keep", "Buttress"], ["ledger, better a gun", "Better"]]) {
      const there = await E((re) => { window.__sandbox.wheel(false); window.__sandbox.wheel(true); const b = [...document.querySelectorAll("#build .choice2")].find((x) => new RegExp(re).test(x.textContent)); b?.click(); return !!b; }, re);
      if (there) await look(name);
    }
    await E(() => window.__sandbox.wheel(false));
    await freeze(false);
    await page.keyboard.press("Tab");
    await table(true);
    await sleep(500);
    await look("war table, by hand", { phone: true });
    await page.keyboard.press("KeyJ");
    await until(() => !document.getElementById("household").hidden);
    await look("household", { phone: true });
    await page.keyboard.press("KeyJ");
    await page.keyboard.press("Tab");
    await table(false);
    await sleep(300);
    await page.keyboard.press("Enter");
    await until(() => !document.getElementById("steward-row").hidden, null, 3000);
    await look("the order line");
    await page.keyboard.press("Escape");
  });
  await step("end of a skirmish, lost", async () => {
    const log = await E(() => window.__sandbox.saveLog());
    await E(() => window.__sandbox.cut(5, "face"));
    for (let k = 0; k < 150 && (await at()) !== "end"; k++) {
      await page.keyboard.press("Escape");
      await sleep(600);
      if ((await at()) === "pause") await page.keyboard.press("KeyP");
    }
    await look("end of a skirmish, lost", { phone: true });
    await page.setInputFiles("#replay-file", { name: "match.json", mimeType: "application/json", buffer: Buffer.from(log) });
    await until(() => window.__sandbox.mode === "watch");
    await sleep(2500);
    await look("watching a replay", { phone: true });
  });
  await step("cards that are not often up", async () => {
    // (Shown by hand: a friend who has gone, and the page's own trouble.)
    await E(() => { document.getElementById("gone").hidden = false; document.getElementById("gone-line").textContent = "Anna has left the match, or their connection dropped."; });
    await look("your friend has gone", { phone: true });
    await E(() => { document.getElementById("gone").hidden = true; const e = document.getElementById("error"); e.hidden = false; e.textContent = "This browser would not give the game its 3D graphics. Turn on hardware acceleration in the browser's settings, or open the game in another one."; });
    await look("an error");
  });
  await page.context().close();
}
sum();
await s.close();
console.log(JSON.stringify(out.counts));
console.log("small", out.small.join("\n      "));
console.log("long ", out.long.join("\n      "));
console.log("failed", out.failed.join("; ") || "nothing");
process.exit(0);
