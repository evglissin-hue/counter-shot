// Audit C, item 12: every word a player can be shown, counted.
//
// Reads the source itself (parsed, not searched): every string and template in
// the page, the content, the rules and the orders, and the page's markup. Each
// is given to whoever says it (RULES below), and marked as one that can be seen
// in this version of the page or one that no longer can (the old HUD's code
// still runs behind `display: none`). Nothing is opened in a browser.
//
//   node tools/audit/words.mjs label=before        the numbers
//   node tools/audit/words.mjs label=x dump=FILE   and every string, one a line
import { parseAst } from "rolldown/parseAst";
import { rolldown } from "rolldown";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const arg = (k, d) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const label = arg("label", "before");

// ---- who says what --------------------------------------------------------------------------
// [file, where in it (the outermost name and every key and call above the string), who, can it be seen now]
// The first that fits wins; a string that fits none is not for a player.
const SAID = "sergeant", ANSWER = "sergeant answers", TOLD = "sergeant on the page", PAGE = "page", LABEL = "label", KEYS = "keys and settings", TIP = "tooltip", LOG = "log and numbers", CAPTION = "caption", FEAT = "feat", NET = "lobby and errors", OLD = "old HUD";
const A = "apps/game/src/", C = "packages/content/src/";
const RULES = [
  [A + "march/beats.ts", /^BEATS|^WIND|^RANGING|^MORTAR|^TREB/, SAID, true],
  [A + "march/roadWatch.ts", /^LINES/, SAID, true],
  [A + "march/tallWatch.ts", /^LINES/, SAID, true],
  [A + "march/fireWatch.ts", /\.text/, SAID, true],
  [A + "march/smokeWatch.ts", /\.text/, SAID, true],
  [A + "march/sallyWatch.ts", /\.text/, SAID, true],
  [A + "march/bloodWatch.ts", /^frame.*\.text|\.text/, SAID, true],
  [A + "march/purse.ts", /^HIRED|\.said/, SAID, true],
  [A + "march/purse.ts", /^THING|^GUN|^BETTER|\.what/, LABEL, true],
  [A + "march/voice.ts", /^WORDS/, SAID, true],
  // (What the order line answers goes out through the same mouth: packages/orders, below. And these three notes are put together from words this script cannot know; voice.ts has them all.)
  [A + "main.ts", /^steward\b|^toggleRepair|^updateKeeps.*showNote/, null, false],
  [A + "main.ts", /voice\.say|^ROUND_WORDS|^NO_HILL/, SAID, true],
  [A + "main.ts", /^ROAD_ENDS|^LOST_TIPS|^TOO_LATE|^roadEnd/, TOLD, true],
  [A + "main.ts", /^endLine.*\.long|^endLine.*=(why|how)/, PAGE, true],
  [A + "main.ts", /^endLine.*\.short/, OLD, false],
  [A + "main.ts", /logMoment/, LOG, true],
  [A + "main.ts", /^showEnd.*=rows|^trickText/, LOG, true],
  [A + "main.ts", /^showEnd/, OLD, false],
  [A + "main.ts", /showNote/, "note", true],
  [A + "main.ts", /^giveOrder.*=text/, "note", true],
  [A + "main.ts", /^ORGAN_DOWN|^ORGAN_UP/, "note", true],
  [A + "main.ts", /^organWaitText.*\.long/, "note", true],
  [A + "main.ts", /^ORGAN_THEIRS/, SAID, true],
  [A + "main.ts", /^momentsOf/, "note", true],
  [A + "main.ts", /slip\(|showError|setFilmStatus/, NET, true],
  [A + "main.ts", /rideHint|^showTally|^updateDial/, LABEL, true],
  [A + "main.ts", /^endCard|^end\(/, PAGE, true],
  [A + "main.ts", /^triggerWord|^stageFrame|^shields|^friendShield|^updateWaves.*=lanes|^(roadHead|works|people|orders)\b|group\(|^stonesText|^updateStorm|\bset\(/, LABEL, true],
  [A + "main.ts", /^updateWaves/, LABEL, true],
  [A + "main.ts", /^masonText.*\.short|^organWaitText.*\.short|^updateGangs/, LABEL, true],
  [A + "main.ts", /^masonText/, TIP, true],
  [A + "main.ts", /^startFilm|^plateWords|^foeName/, CAPTION, true],
  [A + "main.ts", /^setCrewCard|^CREW_TIP|^SKILL_TIP|^AIM_TIPS|^updateHud|^LOCK_|^SPIN|^describeHit|^PART_NAMES|^outShort|^CAUSE_SHORT|^updateTabs|^buildTabs|^showKeeps|^showHolds|^FLOOR_NAMES|^updateBridges|^onMenuShown|^showRecords|^startMode|^onMatch/, OLD, false],
  [A + "main.ts", /^showBook|^showFeatToast/, FEAT, true],
  [A + "main.ts", /^onFront|march-over/, PAGE, true],
  [A + "march/front.ts", /./, PAGE, true],
  [A + "march/roadMap.ts", /^SHEETS/, TOLD, true],
  [A + "march/today.ts", /^dayLine|^shareLine|^bestLine|^MONTHS|^shotsWord/, PAGE, true],
  [A + "march/shields.ts", /^draw/, PAGE, true],
  [A + "march/field.ts", /^LINE_NAME|\.title|setAttribute|=title/, TIP, true],
  [A + "march/field.ts", /./, LABEL, true],
  [A + "march/hints.ts", /^HINTS.*\.(text|touchText|keys|touchKeys)/, LABEL, true],
  [A + "ui/endScreen.ts", /^NEXT|^adviceFor/, TOLD, true],
  [A + "ui/endScreen.ts", /^tiles/, OLD, false],
  [A + "ui/records.ts", /^recordLine/, PAGE, true],
  [A + "ui/records.ts", /^recordResult/, OLD, false],
  [A + "ui/tips.ts", /^TIPS/, OLD, false],
  [A + "coach.ts", /./, OLD, false],
  [A + "guide.ts", /./, OLD, false],
  [A + "ui/intro.ts", /./, OLD, false],
  [A + "ui/keyhints.ts", /./, OLD, false],
  [A + "ui/worldLabels.ts", /./, OLD, false],
  [A + "ui/gunTabs.ts", /\.label/, OLD, false],
  [A + "threat.ts", /./, OLD, false],
  [A + "marks.ts", /^placeName|^bearWhy|^salvoLine|chip/, OLD, false],
  [A + "powder.ts", /^dryNote.*=/, null, false],
  [A + "powder.ts", /^dryNote|^FULL_NOTE|^magazineBlewNote.*note|^millBlewNote.*\.note|^KEG_BOY_NOTE/, "note", true],
  [A + "powder.ts", /\.log/, LOG, true],
  [A + "powder.ts", /^powderBuyWhy/, TIP, true],
  [A + "powder.ts", /./, OLD, false],
  [A + "household.ts", /^GROUP_NAMES|^rows|^FIRST_LABELS|^reserveLine|^person|^panelRows|^crewShortLine/, LABEL, true],
  [A + "household.ts", /^keeperNote|push\(.*\.text/, "note", true],
  [A + "household.ts", /^crewTitle/, TIP, true],
  [A + "buildwheel.ts", /note\(/, "note", true],
  [A + "buildwheel.ts", /=title|title=/, TIP, true],
  [A + "buildwheel.ts", /=legend/, OLD, false],
  [A + "buildwheel.ts", /./, LABEL, true],
  [A + "estate-page.ts", /note\(/, "note", true],
  [A + "estate-page.ts", /^TRICK_NAMES|^FEED_NAMES|^DEED_NAMES/, LABEL, true],
  [A + "estate-page.ts", /^BUILT/, SAID, true],
  [A + "eye.ts", /^holdsLabel|^EYE_NEEDS/, LABEL, true],
  [A + "online.ts", /./, NET, true],
  [A + "matchLog.ts", /\.why|notReplay/, NET, true],
  [A + "watch.ts", /./, LABEL, true],
  [A + "ui/helpPanel.ts", /=label/, LABEL, false],
  [A + "moments.ts", /\.text|=text|=parts|=name/, CAPTION, true],
  [A + "replay.ts", /^MOMENT_NAMES|^CAPTIONS|caption\(/, CAPTION, true],
  [A + "film.ts", /^titleCard/, CAPTION, true],
  [A + "film.ts", /^filmNote/, NET, true],
  [A + "feats.ts", /^FEATS/, FEAT, true],
  [A + "steward/index.ts", /note\(/, "note", true],
  [A + "steward/index.ts", /say\(|submit/, ANSWER, true],
  [A + "steward/standing.ts", /note\(/, "note", true],
  [A + "render/moods.ts", /^(GOLD|DAWN|NOON|HARVEST|RAIN|DUSK|NIGHT|WINTER)/, PAGE, true],
  ["packages/orders/src/parse.ts", /fail\(|^R_|\.reason|=reason|input\(|\.say|^parse/, ANSWER, true],
  ["packages/orders/src/words.ts", /^STANDING_ORDERS.*\.name/, LABEL, true],
  ["packages/orders/src/words.ts", /^ORDER_SAYS/, ANSWER, true],
  [C + "march.ts", /^SIEGES.*\.(brief|won|toy|order|honours|style|name)/, TOLD, true],
  [C + "dry.ts", /\.(brief|won|toy|order|honours|style|name)/, TOLD, true],
  [C + "lean.ts", /\.(brief|won|toy|order|honours|style|name)/, TOLD, true],
  [C + "tall.ts", /\.(brief|won|toy|order|honours|style|name)/, TOLD, true],
  [C + "daily.ts", /^LORDS|^dailySiege/, TOLD, true],
  [C + "ai.ts", /tutor/, OLD, false],
  [C + "ai.ts", /^AI_LEVELS.*\.(name|blurb)/, PAGE, true],
  [C + "duel.ts", /blurbs/, PAGE, true],
  [C + "nations.ts", /^NATIONS.*\.(title|blurb)/, PAGE, true],
  [C + "nations.ts", /^sayOf/, LABEL, true],
  [C + "buildings.ts", /^BUILDINGS.*\.(name|blurb)|^PLOTS.*\.name/, LABEL, true],
  [C + "arsenal.ts", /^UPGRADES.*\.(name|blurb)|\.place/, LABEL, true],
  [C + "elements.ts", /^ROUNDS.*\.name/, LABEL, true],
  [C + "weapons.ts", /^WEAPONS.*\.name/, LABEL, true],
  [C + "army.ts", /^WAVE_MIXES.*\.name/, LABEL, true],
];
const FILES = [...new Set(RULES.map((r) => r[0]))];

// ---- reading the source --------------------------------------------------------------------
/** What stands for a name the page puts into a string (one word, in no list below), and what for a number or a clock, by what the code calls it. */
const NAME = "Xname";
const standIn = (src) =>
  /clock|time\b/i.test(src) ? "4:10"
  : /name|title|what|who|weapon|GUN\[|BETTER|THING|place|said|foe|friend|route|face|kind|word|label|blurb|m\[\d\]|toLowerCase|cap\(|\bwas\b|theirs|yours|parts|best|first|line|tier|result|text/i.test(src) && !/Math|length|ceil|round\(/.test(src) ? NAME
  : /cls|class|style|icon|svg|html|vignette|arms|art\b|sealArt|CAMP|WAGON|COIN|FLAME|PUFF|BANNER/i.test(src) ? ""
  : "7";

/** The strings a file keeps in a name of its own (`const help = masons ? " Masons, buckets!" : ""`), by that name. */
let kept = new Map();
/** Every way a string expression can come out (a few at most). */
function ways(n, src) {
  if (!n) return [""];
  switch (n.type) {
    case "Identifier": {
      const k = kept.get(n.name);
      return k ? k : [standIn(n.name)];
    }
    case "Literal":
      return typeof n.value === "string" ? [n.value] : typeof n.value === "number" ? [String(n.value)] : [""];
    case "TemplateLiteral": {
      let out = [n.quasis[0].value.cooked];
      n.expressions.forEach((e, k) => {
        const w = ways(e, src).slice(0, 4);
        out = out.flatMap((a) => w.map((b) => a + b + n.quasis[k + 1].value.cooked)).slice(0, 8);
      });
      return out;
    }
    case "ConditionalExpression":
      return [...ways(n.consequent, src), ...ways(n.alternate, src)];
    case "LogicalExpression":
      return n.operator === "&&" ? ways(n.right, src) : [...ways(n.left, src), ...ways(n.right, src)].filter((v, k, l) => l.indexOf(v) === k);
    case "BinaryExpression":
      if (n.operator === "+" && isText(n)) return ways(n.left, src).flatMap((a) => ways(n.right, src).map((b) => a + b)).slice(0, 8);
      return [standIn(src.slice(n.start, n.end))];
    case "TSAsExpression":
    case "TSNonNullExpression":
    case "ParenthesizedExpression":
      return ways(n.expression, src);
    case "ArrowFunctionExpression":
      return n.body.type === "BlockStatement" ? [] : ways(n.body, src);
    default:
      return [standIn(src.slice(n.start, n.end))];
  }
}
/** Does it have a string of its own in it (so that it is worth following)? */
const isText = (n) => !!n && ((n.type === "Literal" && typeof n.value === "string") || n.type === "TemplateLiteral" || (n.type === "BinaryExpression" && n.operator === "+" && (isText(n.left) || isText(n.right))) || (n.type === "ConditionalExpression" && (isText(n.consequent) || isText(n.alternate))));

/** Strings that are for the code: a class, a selector, a key of the store, an event. */
const NOT_WORDS = /=cls\b|=className|=class\b|querySelector|classList|closest\(|matchMedia|setProperty|getItem|setItem|startsWith|endsWith|includes\(|addEventListener|createElement|getElementById|\.key\b|\.input\b|=transform|=key\b|\.down\(|dataset|=goal$|toggle\(|=host|=type\b|send\(|postMessage|\bel\(.*\)|getContext|canvas/;
const found = [];
function read(file) {
  const src = readFileSync(ROOT + file, "utf8"), ast = parseAst(src, { lang: "ts" });
  const nl = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") nl.push(i + 1);
  const line = (p) => {
    let a = 0, b = nl.length - 1;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (nl[m] <= p) a = m;
      else b = m - 1;
    }
    return a + 1;
  };
  const nameOf = (n) => {
    switch (n.type) {
      case "VariableDeclarator": return n.id?.name ? `=${n.id.name}` : "";
      case "Property": case "PropertyDefinition": return `.${n.key?.name ?? n.key?.value ?? "?"}`;
      case "FunctionDeclaration": case "MethodDefinition": return (n.id ?? n.key)?.name ?? "";
      case "AssignmentExpression": return `=${n.left?.property?.name ?? n.left?.name ?? ""}`;
      case "CallExpression": {
        const c = n.callee, o = c?.object?.name ?? c?.object?.property?.name, f = c?.property?.name ?? c?.name ?? "";
        const first = n.arguments[0]?.type === "Literal" && typeof n.arguments[0].value === "string" && f === "$" ? `(${n.arguments[0].value}` : "";
        return f ? `${o && o !== "this" ? o + "." : ""}${f}(${first}` : "";
      }
      default: return "";
    }
  };
  kept = new Map();
  const made = new Map();
  const keep = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(keep);
    if (n.type === "VariableDeclarator" && n.id?.name) {
      made.set(n.id.name, (made.get(n.id.name) ?? 0) + 1);
      if (n.init?.type === "ConditionalExpression" && isText(n.init)) kept.set(n.id.name, ways(n.init, src).slice(0, 3));
    }
    for (const k in n) if (k !== "type") keep(n[k]);
  };
  keep(ast.body);
  // (Only a name that means one thing in the whole file.)
  for (const [k, n] of made) if (n > 1) kept.delete(k);
  const go = (n, up, path) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach((x) => go(x, up, path));
    if (typeof n.type !== "string" || (/^TS/.test(n.type) && !/Expression$/.test(n.type)) || /^(Import|ExportAll)/.test(n.type)) return;
    if (isText(n)) {
      if (NOT_WORDS.test(path)) return;
      const obj = [...up].reverse().find((u) => u.type === "ObjectExpression"), prop = (k) => obj?.properties.find((p) => p.key?.name === k)?.value;
      const call = [...up].reverse().find((u) => u.type === "CallExpression");
      const opts = call?.arguments?.[1]?.type === "ObjectExpression" ? call.arguments[1].properties : [];
      const num = (v) => (v?.type === "Literal" && typeof v.value === "number" ? v.value : null);
      const ms = num(prop("ms")) ?? num(opts.find((p) => p.key?.name === "ms")?.value) ?? (/slip|rideHint/.test(path) ? num(call?.arguments?.[1]) : null);
      const prio = num(prop("prio")) ?? num(opts.find((p) => p.key?.name === "prio")?.value);
      const id = prop("id")?.value;
      found.push({ file, line: line(n.start), path, texts: ways(n, src), ms, prio, id });
      return; // what is inside it is part of it
    }
    const name = nameOf(n);
    for (const k in n) if (k !== "type" && k !== "start" && k !== "end" && k !== "typeAnnotation") go(n[k], [...up, n], name ? `${path}${path ? " " : ""}${path ? name : name.replace(/^=/, "")}` : path);
  };
  go(ast.body, [], "");
}
for (const f of FILES) read(f);

// ---- what becomes of each ------------------------------------------------------------------
/** The page's own rewording of its notes, run as it is. */
async function voiceOf() {
  const dir = `${ROOT}node_modules/.scratch/`;
  mkdirSync(dir, { recursive: true });
  const b = await rolldown({ input: `${ROOT}${A}march/voice.ts`, platform: "node", logLevel: "silent" });
  await b.write({ file: `${dir}audit-voice.mjs`, format: "esm" });
  await b.close();
  const c = await rolldown({ input: `${ROOT}${A}march/beats.ts`, platform: "node", logLevel: "silent" });
  await c.write({ file: `${dir}audit-beats.mjs`, format: "esm" });
  await c.close();
  return { ...(await import(`${dir}audit-voice.mjs`)), ...(await import(`${dir}audit-beats.mjs`)) };
}
const { readingTime, reword, pressWords } = await voiceOf();

const words = (s) => s.match(/[\p{L}\p{N}][\p{L}\p{N}'.,:]*/gu) ?? [];
const plain = (s) => s.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<kbd>(.*?)<\/kbd>/g, " $1 ").replace(/<[^>]*>/g, "|").replace(/&middot;/g, "").replace(/&\w+;/g, " ");
const all = [];
const put = (o, text, who, shown, over = {}) => {
  for (const bit of plain(text).split("|")) {
    const t = bit.replace(/\s+/g, " ").trim();
    if (!/\p{L}{2,}/u.test(t) || /^[a-z]+([A-Z][a-z]+)+$|^[#.]|var\(|^\d+$|^data-|^https?:|^[a-z-]+$/.test(t) && !/^(men|guns|walls|build|first|new|on|off)$/.test(t) && who !== LABEL) continue;
    if (/^[a-z]+([A-Z][a-z]+)+$|^[#.\[!]|px\b|^data-|"IM Fell|rgba|scaleX|^keepfall\.|application\/|rate_limited|^Key[A-Z]$|^kf-|no 2D canvas/.test(t)) continue;
    if (/^(f-|gt |gt$|front fp-|stop castle|plot |choice2|hh-)/.test(t)) continue;
    if (words(t).every((w) => /^(Xname|\d)/.test(w))) continue;
    // (One small word by itself is a state or an event's name, unless the page shows just that.)
    if (/^[a-z]+([-_][a-z]+)*$|^--/.test(t) && !/^(men|guns|walls|build|first|new|waiting|walking|next)$/.test(t)) continue;
    all.push({ who, shown, text: t, at: `${o.file.replace(A, "").replace("packages/", "").replace("/src", "")}:${o.line}`, ms: o.ms, prio: o.prio, id: o.id, ...over });
  }
};
let notes = { all: 0, same: 0, silent: 0, reworded: 0 };
for (const o of found) {
  const r = RULES.find(([f, re]) => f === o.file && re.test(o.path));
  if (!r) continue;
  const [, , who, shown] = r;
  if (!who) continue;
  for (let t of o.texts) {
    if (who === SAID) {
      if (o.file.endsWith("beats.ts")) t = pressWords(t, false);
      if (/^(good|bad|info|build|buy|upgrade|hire|household|repair|walls|guns)$|^[\w-]+$/.test(t) && !/[.!?]/.test(t)) continue;
      t = t.replace(/\$\d(?= (seconds|gold))/g, "7").replace(/\$\d/g, NAME).replace(/\{(gold|hill)\}/g, "left");
      if (o.file.endsWith("estate-page.ts")) t = `The mill is up. ${t[0].toUpperCase()}${t.slice(1)}.`;
      if (/ORGAN_THEIRS/.test(o.path)) t += ".";
      put(o, t, who, shown);
    } else if (who === "note") {
      // A note is put into his words; what he has no words for goes out as it is written.
      if (!/ /.test(t.trim()) && !/^[A-Z]/.test(t)) continue;
      const w = reword(t, "info");
      notes.all++;
      if (!w) notes.silent++;
      else if (w.text === t || w.text === `${t}.`) {
        notes.same++;
        put(o, w.text, SAID, true, { note: true });
      } else notes.reworded++; // (counted with the sergeant's own words, voice.ts)
    } else put(o, t, who, shown);
  }
}

// The page's own markup: what stands in it, by the panel it is in.
const html = readFileSync(`${ROOT}apps/game/index.html`, "utf8");
const body = html.slice(html.indexOf("<body"));
const HIDDEN = new Set(["marks-row", "lock-hint", "matchbar", "guide", "coach", "coach-marks", "intro", "world-labels", "threat", "keyhints", "paused", "markhint", "bridges", "menu-tip", "loading-tip", "choices", "impact", "book-open"]);
{
  const stack = [], re = /<(\/?)(\w+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  const VOID = /^(input|img|br|meta|link|path|circle|hr)$/;
  const where = () => {
    const ids = stack.map((s) => s.id).filter(Boolean), cls = stack.map((s) => s.cls).join(" ");
    const hidden = stack.some((s) => HIDDEN.has(s.id) || /\b(top|weapon|brand)\b/.test(s.cls ?? "")) || (ids.includes("menu") && !ids.includes("online")) || (ids.includes("end") && /^(end-title|end-line|end-news|end-tiles|end-tip|end-again|end-guided)$/.test(ids.at(-1)));
    return { ids, cls, hidden, who: ids.includes("help") ? KEYS : ids.includes("online") || ids.includes("gone") ? NET : ids.includes("end") ? LOG : ids.includes("book") ? FEAT : LABEL };
  };
  while ((m = re.exec(body))) {
    const at = html.slice(0, html.indexOf("<body") + m.index).split("\n").length, o = { file: "apps/game/index.html", line: at };
    if (m[5] !== undefined) {
      const w = where();
      // (Two heads of the old command card are taken out as the page starts, and its third order is renamed: main.ts.)
      const gone = stack.some((s) => s.cls === "cmd-head") || /data-order="2"/.test(stack.at(-1)?.raw ?? "");
      if (stack.at(-1)?.tag !== "script" && !/^\s*!--|-->\s*$/.test(m[5])) put(o, m[5], w.hidden || gone ? OLD : w.who, !(w.hidden || gone));
      continue;
    }
    if (m[1]) {
      for (let k = stack.length - 1; k >= 0; k--) if (stack[k].tag === m[2]) { stack.length = k; break; }
      continue;
    }
    const attr = (k) => new RegExp(`\\b${k}="([^"]*)"`).exec(m[3])?.[1];
    const el = { tag: m[2], id: attr("id"), cls: attr("class"), raw: m[3] };
    stack.push(el);
    const w = where();
    for (const k of ["title", "placeholder"]) if (attr(k)) put(o, attr(k), w.hidden ? OLD : TIP, !w.hidden);
    if (m[4] || VOID.test(m[2])) stack.pop();
  }
}

// ---- once each -------------------------------------------------------------------------------
const key = (t) => t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();
const once = new Map();
for (const a of all) {
  const k = `${a.who}|${a.shown}|${a.text}`;
  const was = once.get(k);
  if (was) was.n++;
  else once.set(k, { ...a, n: 1 });
}
const lines = [...once.values()];
for (const l of lines) l.w = words(l.text).length;
const shown = lines.filter((l) => l.shown), his = shown.filter((l) => l.who === SAID);
const told = shown.filter((l) => l.who === TOLD), voiced = [...his, ...told, ...shown.filter((l) => l.who === ANSWER)];
const prose = shown.filter((l) => l.w >= 3);
const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)] : 0);
const pct = (n, d) => Math.round((1000 * n) / Math.max(1, d)) / 10;
const head = (t, n = 7) => t.split(" ").slice(0, n).join(" ");

const out = { label, strings: lines.length, shown: shown.length, neverShown: lines.length - shown.length };
// By who says it.
out.by = Object.fromEntries([SAID, ANSWER, TOLD, PAGE, LABEL, KEYS, TIP, LOG, CAPTION, FEAT, NET, OLD].map((who) => {
  const l = lines.filter((x) => x.who === who);
  return [who, { strings: l.length, words: l.reduce((s, x) => s + x.w, 0), median: median(l.map((x) => x.w)), longest: Math.max(0, ...l.map((x) => x.w)) }];
}));
out.words = { shown: shown.reduce((s, x) => s + x.w, 0), never: lines.filter((l) => !l.shown).reduce((s, x) => s + x.w, 0) };
out.longest = {
  battle: [...his].sort((a, b) => b.w - a.w).slice(0, 10).map((l) => `${l.w} ${l.at} ${head(l.text)}`),
  page: [...shown].filter((l) => l.who !== SAID).sort((a, b) => b.w - a.w).slice(0, 10).map((l) => `${l.w} ${l.at} ${head(l.text)}`),
};
// The time they stay against the time it takes to read them.
const timed = his.map((l) => ({ ...l, up: l.ms ?? readingTime(l.text), need: (l.w / 220) * 60000 })).map((l) => ({ ...l, ratio: l.up / l.need }));
out.reading = {
  lines: timed.length,
  medianUpMs: median(timed.map((l) => Math.round(l.up))),
  medianNeedMs: median(timed.map((l) => Math.round(l.need))),
  medianRatio: Math.round(100 * median(timed.map((l) => l.ratio))) / 100,
  under1: timed.filter((l) => l.ratio < 1).length,
  under1_25: timed.filter((l) => l.ratio < 1.25).length,
  under1_5: timed.filter((l) => l.ratio < 1.5).length,
  atCap: timed.filter((l) => l.up >= 7500).length,
  tightest: [...timed].sort((a, b) => a.ratio - b.ratio).slice(0, 8).map((l) => `${l.ratio.toFixed(2)} up ${Math.round(l.up)} need ${Math.round(l.need)} ms, ${l.w} words, ${l.at} ${head(l.text, 5)}`),
  secondsToReadAll: Math.round(timed.reduce((s, l) => s + l.need, 0) / 1000),
};
// Who is speaking.
const who = (re) => his.filter((l) => re.test(l.text));
const marks = { captain: /\bcaptain\b/i, self: /\b(I|me|my|mine)\b/, family: /\b(Tallow|grandmother|my own family)\b/i, we: /\b(we|us|our|ours)\b/i, lads: /\blads?\b/i };
out.speaker = Object.fromEntries(Object.entries(marks).map(([k, re]) => [k, who(re).length]));
out.speaker.noneOfThem = his.filter((l) => !Object.values(marks).some((re) => re.test(l.text))).length;
out.speaker.ownVoice = his.filter((l) => marks.self.test(l.text) || marks.family.test(l.text)).length;
out.speaker.of = his.length;
// How they begin.
const tally = (list, f) => {
  const m = new Map();
  for (const l of list) {
    const k = f(l);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].sort((a, b) => b[1] - a[1]);
};
const two = (l) => (l.w >= 3 ? words(l.text).slice(0, 2).join(" ").toLowerCase().replace(/[.,:]/g, "") : null), one = (l) => (l.w >= 3 ? words(l.text)[0].toLowerCase().replace(/[.,:]/g, "") : null);
out.openings = { twoWords: tally(his, two).filter(([, n]) => n >= 4).map(([k, n]) => `${k} ${n}`), oneWord: tally(his, one).slice(0, 12).map(([k, n]) => `${k} ${n}`), sharedByFourOrMore: tally(his, two).filter(([, n]) => n >= 4).reduce((s, [, n]) => s + n, 0) };
// The same thing twice.
const dup = new Map();
for (const l of shown.filter((x) => x.w >= 2)) {
  const k = key(l.text);
  (dup.get(k) ?? dup.set(k, []).get(k)).push(l);
}
for (const l of all.filter((a) => a.shown && words(a.text).length >= 2)) void l;
const places = new Map();
for (const a of all.filter((x) => x.shown && words(x.text).length >= 3)) {
  const k = key(a.text);
  (places.get(k) ?? places.set(k, new Set()).get(k)).add(a.at);
}
const twice = [...places].filter(([, s]) => s.size > 1).sort((a, b) => b[1].size - a[1].size);
out.duplicates = { lines: twice.length, hisOwn: twice.filter(([k]) => his.some((l) => key(l.text) === k)).length, list: twice.slice(0, 14).map(([k, s]) => `${s.size}x ${k.slice(0, 60)}`) };
// Long ones.
const sentences = (t) => t.split(/(?<=[.!?])\s+/).filter((s) => words(s).length);
out.over14 = { his: his.filter((l) => l.w > 14).length, hisPct: pct(his.filter((l) => l.w > 14).length, his.length), told: told.filter((l) => l.w > 14).length, toldOf: told.length, sentencesHis: his.flatMap((l) => sentences(l.text)).filter((s) => words(s).length > 14).length, sentencesOf: his.flatMap((l) => sentences(l.text)).length };

// ---- words that are not of this world -------------------------------------------------------
const MODERN = {
  "metres, tonnes, tons": /\b(met(re|er)s?|tonnes?|tons?)\b|\b\d+ m\b/i,
  "counts in figures": /\b\d+(\.\d+)?\b/,
  "seconds and minutes": /\bseconds\b|\bhalf a minute\b|\bminutes?\b/i,
  "keys and buttons": /\b(press|click|tab|mouse|button|keys?|tap|right mouse)\b/i,
  "game words (reload, slot, plot, upgrade, wave, match, level, income)": /\b(reload\w*|slots?|plots?|upgrades?|waves?|match(es)?|levels?|income|ricochet|multi-kill|feats?|replay|film|quality|frames?)\b/i,
};
const EX = (list, re, n = 2) => list.filter((l) => re.test(l.text)).slice(0, n).map((l) => `${l.at} ${l.text.slice(0, 90)}`);
out.modern = Object.fromEntries(Object.entries(MODERN).map(([k, re]) => [k, { his: his.filter((l) => re.test(l.text)).length, answers: shown.filter((l) => l.who === ANSWER && re.test(l.text)).length, told: told.filter((l) => re.test(l.text)).length, ex: EX(his, re) }]));

// ---- the signs of a machine's hand ------------------------------------------------------------
const ADJ = "slow|quick|sharp|rude|big|small|heavy|light|long|short|high|low|hot|cold|warm|wet|dry|loud|quiet|good|bad|better|worse|kind|civil|proud|patient|pretty|tidy|steady|stubborn|flat|fast|deep|steep|dark|bright|black|white|red|green|grey|old|new|young|hard|soft|strong|weak|brave|bold|grim|rough|smooth|thick|thin|wide|narrow|early|late|safe|sound|whole|plain|simple|clean|clear|calm|fierce|gentle|silent|still|ruthless|battered|serious|honest|careful|careless|tired|hungry|angry|happy|sad|frightened|lost|ready|empty|full|open|shut|rich|poor|free|cheap|dear|sour|sweet|dull|keen|idle|busy|tall|straight|crooked|true|false|sudden|final|last|great|little|fine|fair|foul|dead|alive|drunk|sober|military|medieval|flashing|endless|ancient|silver|golden";
const NOUNS = "silence|victory|defeat|death|history|time|hope|fear|courage|fate|glory|memory|war|peace|luck|patience|pride|honour|justice|truth|chaos|darkness|dawn|night|winter|power|courtesy|revenge|hunger|legend|destiny|battle|stone|wind|fire|ground|valley|road|hill|castle|gate|powder";
const VERBS = "waits?|knows?|remembers?|speaks?|whispers?|sings?|calls?|demands?|answers?|decides?|forgets?|forgives?|keeps?|holds its|sleeps?|wakes?|breathes?|chooses?|favours?|rewards?|begs?|promises?|waits|laughs?|cries|eats?|swallows?|working for";
const HAND = {
  "three in a row (a, b and c)": /[\p{L}' ]+, [\p{L}' ]+,? (and|or) [\p{L}' ]+/u,
  "three short sentences": { test: (t) => { const s = sentences(t); return s.length === 3 && s.every((x) => words(x).length <= 9); } },
  "not x but y": /\bnot\b[^.!?;:]{1,60}\bbut\b/i,
  "x, not y": /,\s*(and )?(not|never) (?!yet\b)[^.!?]+/i,
  "paired adjectives": new RegExp(`\\b(${ADJ}),? and (${ADJ})\\b`, "i"),
  "more than just": /\b(more than just|not just|not only|isn't just|is not just|nothing less than)\b/i,
  "a thing that acts like somebody": new RegExp(`\\b(the )?(${NOUNS}) (${VERBS})\\b`, "i"),
  "ends on a short last sentence (six words or fewer)": { test: (t) => { const s = sentences(t); return s.length >= 2 && words(s.at(-1)).length <= 6; } },
  "like a, as ... as": /\blike (a|an|the)\b|\bas \w+ as\b/i,
  "there goes, there is, that is": /^(there (goes|is|are|was)|that (is|was))\b/i,
};
out.hand = Object.fromEntries(Object.entries(HAND).map(([k, re]) => [k, { his: his.filter((l) => re.test(l.text)).length, told: told.filter((l) => re.test(l.text)).length, rest: shown.filter((l) => l.who !== SAID && l.who !== TOLD && l.w >= 3 && re.test(l.text)).length, ex: EX([...his, ...told], re) }]));

// ---- spelling, dashes, numbers ----------------------------------------------------------------
const PAIRS = [["colour", "color"], ["honour", "honor"], ["armour", "armor"], ["grey", "gray"], ["centre", "center"], ["metre", "meter"], ["defence", "defense"], ["harbour", "harbor"], ["storey", "story"], ["towards", "toward"], ["travelling", "traveling"], ["favour", "favor"], ["neighbour", "neighbor"], ["plough", "plow"], ["mould", "mold"], ["programme", "program"], ["tonne", "ton"], ["burnt", "burned"], ["civilly", "civily"], ["judgement", "judgment"], ["afterwards", "afterward"], ["cheque", "check"], ["learnt", "learned"]];
const count = (list, w) => list.reduce((s, l) => s + (l.text.match(new RegExp(`\\b${w}(s|ed|ing)?\\b`, "gi")) ?? []).length, 0);
out.spelling = Object.fromEntries(PAIRS.map(([b, a]) => [`${b} / ${a}`, [count(shown, b), count(shown, a)]]).filter(([, [x, y]]) => x + y > 0));
out.ise = { ise: shown.filter((l) => /\b\w{3,}is(e|ed|ing|ation)\b/.test(l.text) && !/\b(rais|ris|promis|prais|exercis|surpris|advis|noise|nois|otherwis|precis|wis|likewis|disguis|comprom|paradis|rais)/i.test(l.text)).length, ize: shown.filter((l) => /\b\w{3,}iz(e|ed|ing|ation)\b/.test(l.text) && !/\bsiz/i.test(l.text)).length };
const DASH = /[\u2012-\u2015]/;
out.dashes = { shown: shown.filter((l) => DASH.test(l.text)).length, anywhere: FILES.concat("apps/game/index.html", A + "march/march.css", A + "march/pages.css").filter((f) => DASH.test(readFileSync(ROOT + f, "utf8"))).length };
const NUM = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|twenty-\\w+|thirty|forty|forty-five|fifty|sixty|seventy|eighty|ninety|a hundred|hundred|two dozen|a dozen|half a";
out.numbers = Object.fromEntries([["seconds", "seconds?|s"], ["minutes", "minutes?"], ["metres", "met(?:re|er)s?|m"], ["men", "men"], ["shots", "shots?"], ["gold", "gold"], ["stones", "stones?"], ["floors", "floors?"], ["guns", "guns?"], ["timbers", "timbers?"], ["seals", "seals?"]].map(([k, u]) => {
  const f = new RegExp(`\\b\\d+ (?:\\w+ )?(?:${u})\\b`, "i"), w = new RegExp(`\\b(?:${NUM})(?: \\w+)? (?:${u})\\b`, "i");
  return [k, { figures: shown.filter((l) => f.test(l.text)).length, words: shown.filter((l) => w.test(l.text)).length, exF: EX(shown, f, 1)[0], exW: EX(shown, w, 1)[0] }];
}));
// ---- two names for one thing ------------------------------------------------------------------
const NAMES = [
  ["gun / cannon", "guns?", "cannons?"],
  ["company / wave", "compan(?:y|ies)", "waves?"],
  ["great gun / hill gun / bombard", "great guns?", "(?:hill'?s? gun|gun (?:up there|on (?:the|that) hill))", "bombards?"],
  ["keep / hold (the castle) / tower house", "keeps?(?! (?:the|your|his|her|them|it|our|masons|a|an|to|that|thei|men|at|on|of|off|going|busy|quiet|watch)\\b)", "strongholds?|the hold"],
  ["war table / overview / the plan", "war table", "overview", "plan of the valley"],
  ["volley / salvo / fire for effect", "volleys?", "salvos?", "fire for effect"],
  ["sergeant / steward", "sergeant", "steward"],
  ["courtyard / yard", "courtyards?", "yards?"],
  ["magazine / powder store / powder house", "magazines?", "powder stores?|the store", "powder house"],
  ["buttress / pier", "buttress(?:es)?", "piers?"],
  ["swivel gun / swivel", "swivel guns?", "swivels?(?! gun)"],
  ["charge / push (the order)", "\\bcharge\\b(?=[^a-z]|$)", "\\bpush(?:es)?\\b"],
  ["foundry / furnace", "foundr(?:y|ies)", "furnaces?"],
  ["enemy / theirs / the other castle", "enem(?:y|ies)(?:'s)?", "their|theirs", "(?:the )?other castle"],
  ["seal / honour", "seals?", "honours?"],
  ["range / practice range", "the range", "practice range"],
  ["match / battle / fight", "match(?:es)?", "battles?", "fights?"],
  ["centre road / middle", "centre(?: road)?", "(?:the )?middle"],
  ["round shot / ball / iron", "round shot", "balls?", "iron"],
  ["pikeman / man", "pikem[ae]n", "\\bm[ae]n\\b"],
  ["ledger / build menu", "ledger", "build menu", "price list"],
  ["ball / shell / stone fired: throw / shot / shell", "shots?", "shells?", "throws?"],
  ["sight / cross / marks", "sights?", "cross", "marks?"],
  ["trebuchet / engine", "trebuchets?", "engines?"],
  ["spotter's tower / spotter", "spotter's towers?", "spotters?(?!'s)"],
  ["banner / flag / colours", "banners?", "flags?"],
];
const part = (r) => { const re = new RegExp(`\\b(?:${r})`, "i"), h = (l) => l.filter((x) => re.test(x.text)).length; return [h(shown), h(his), h(told), h(shown.filter((l) => l.who === ANSWER))]; };
out.names = Object.fromEntries(NAMES.map(([k, ...res]) => [k, res.map(part)]));
// His habits: the words that come back most (not the small ones), and turns that come back.
const SMALL = new Set("the a an and of to in on it is that we they he she his her their our us them him you your i my me be was were are has have had been for from with at by as or if but so not no nobody there here this what which who will would can cannot could do does did one two up down out off over under all more than then when while before after into them's its it's any every now again still who's whoever whatever where let go goes going come comes take takes get got put at's them, first next last xname way".split(" "));
const counted = new Map();
for (const l of his) for (const w of new Set(words(l.text.toLowerCase()).map((x) => x.replace(/[.,:']+$|'s$/g, "")))) if (!SMALL.has(w) && !/^\d/.test(w)) counted.set(w, (counted.get(w) ?? 0) + 1);
out.habits = [...counted].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([w, n]) => `${w} ${n}`);
const TURNS = { "mind the, your, who": /\bmind (the|your|our|who|what|you|it)\b/i, somebody: /\bsomebody\b/i, "would like ... back": /\bwould like (his|her|their|the) .*\bback\b/i, "the oxen are all right": /the oxen are all right/i, "if you please": /if you please/i, "very civilly": /very civilly/i, "does not care, mind, like": /\b(does|do|did) not (care|mind|like)\b/i, "I have told her, I am told": /\bI (have told|am told)\b/ };
out.turns = Object.fromEntries(Object.entries(TURNS).map(([k, re]) => [k, [...his, ...told].filter((l) => re.test(l.text)).length]));
// Nearly the same line twice (two thirds of its words shared, five words or more).
const bag = (t) => new Set(words(t.toLowerCase()).map((x) => x.replace(/[.,:']+$/g, "")));
const alike = [];
const spoken = [...his, ...told].filter((l) => l.w >= 5).map((l) => ({ l, b: bag(l.text) }));
for (let i = 0; i < spoken.length; i++) for (let j = i + 1; j < spoken.length; j++) {
  let n = 0;
  for (const w of spoken[i].b) if (spoken[j].b.has(w)) n++;
  const share = n / (spoken[i].b.size + spoken[j].b.size - n);
  if (share >= 0.66 && share < 1) alike.push([share, `${spoken[i].l.text.slice(0, 60)} / ${spoken[j].l.text.slice(0, 60)}`]);
}
out.nearlyTwice = { pairs: alike.length, ex: alike.sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, t]) => t) };
out.notes = notes;

mkdirSync(`${ROOT}tools/audit/results`, { recursive: true });
writeFileSync(`${ROOT}tools/audit/results/words-${label}.json`, JSON.stringify(out, null, 1));
if (arg("dump", "")) writeFileSync(arg("dump", ""), lines.map((l) => [l.who, l.shown ? "shown" : "never", l.w, l.at, l.ms ?? "", l.prio ?? "", l.n, l.text].join("\t")).join("\n"));

// ---- a short table ----------------------------------------------------------------------------
console.log(`${lines.length} different strings: ${shown.length} can be seen (${out.words.shown} words), ${out.neverShown} never (${out.words.never} words)`);
for (const [k, v] of Object.entries(out.by)) console.log(k.padEnd(22), String(v.strings).padStart(5), "strings", String(v.words).padStart(6), "words  median", v.median, " longest", v.longest);
console.log("reading", JSON.stringify({ ...out.reading, tightest: undefined }));
for (const t of out.reading.tightest) console.log("   ", t);
console.log("longest in battle"); for (const t of out.longest.battle) console.log("   ", t);
console.log("longest elsewhere"); for (const t of out.longest.page) console.log("   ", t);
console.log("speaker", JSON.stringify(out.speaker));
console.log("openings", out.openings.twoWords.join(", "), "|", out.openings.oneWord.join(", "));
console.log("duplicates", out.duplicates.lines, out.duplicates.list.join("; "));
console.log("over 14", JSON.stringify(out.over14));
for (const k of ["modern", "hand", "numbers"]) for (const [n, v] of Object.entries(out[k])) console.log(k.padEnd(8), n.padEnd(52).slice(0, 52), JSON.stringify(v).slice(0, 330));
console.log("spelling", JSON.stringify(out.spelling), "ise/ize", JSON.stringify(out.ise), "dashes", JSON.stringify(out.dashes));
for (const [n, v] of Object.entries(out.names)) console.log("names   ", n.padEnd(52), v.map(([all, a, b, c]) => `${all} (he says ${a}, writes ${b}, answers ${c})`).join("  /  "));
console.log("habits  ", out.habits.join(", "));
console.log("turns   ", JSON.stringify(out.turns));
console.log("nearly  ", out.nearlyTwice.pairs, out.nearlyTwice.ex.join("\n          "));
console.log("notes   ", JSON.stringify(notes));
