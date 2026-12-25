// The pages in front of the battle: the title, the roads with their sieges
// (the march, the dry year and the lean year after it), a siege's order before you take the field, how it ended, the
// skirmish, and the pause card. They lie as printed text over the live valley,
// which the renderer draws as an engraving behind them (render/ink.ts). This
// file only draws pages and says which button was pressed; main.ts does it.

import { AI_LEVELS, DIFFICULTIES, DUEL, EVERY_SIEGE, ROADS, type Difficulty, type MarchSiege } from "@keepfall/content";
import { MOOD_IDS, MOODS } from "../render/moods";
import { armsHtml } from "./arms";
import { castleArt, sealArt } from "./art";
import { capital, inWords, numeral, nextSiege, roadOf, roadOpen, sealsWon, unlocked, walked, type March, type News } from "./progress";

export type Page = "title" | "road" | "brief" | "end" | "skirmish" | "pause" | "gone";

/** Today's siege, as its pages tell it. */
export interface TodayPage {
  /** "22 December". */
  date: string;
  /** How the day stands: "Your best: 4 shots, 0:54". */
  best: string;
  seals: readonly boolean[];
  week: Array<{ date: number; shots: number | null; today: boolean }>;
}

export type FrontAct =
  | { do: "road" | "title" | "skirmish" | "duel" | "online" | "practice" | "replay" | "feats" | "settings" | "field" | "resume" | "again" | "leave" | "save" | "surrender" | "numbers" | "sound" | "last" | "film" | "next" | "today" | "copy" | "photo" }
  | { do: "siege"; id: string }
  | { do: "fight"; level: Difficulty; light: string; duel: boolean };

export interface EndPage {
  siege: MarchSiege | null;
  won: boolean;
  draw: boolean;
  title: string;
  line: string;
  honours: readonly number[];
  news: News | null;
  time: string;
  best: string;
  shots: number;
  fallen: [number, number];
  /** What came off them, read out ("" when nothing did, or the page shows no such things). */
  bill: string;
  /** Feats earned for the first time (their names). */
  feats: readonly string[];
  tip: string;
  /** Another siege follows (won, and not the last). */
  onward: boolean;
  /** A road is walked: what it came to (empty otherwise), and the way on to the other one while that is still to be walked (empty: none). */
  last: string;
  more: string;
  /** Today's siege: how the day stands, and the line to send a friend (once it is won). */
  today: (TodayPage & { share: string }) | null;
  replay: boolean;
  /** More than one moment worth showing: the film instead of the last blow. */
  film: boolean;
}

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
/** A sheet of the map for each road: what it is called, what is said of it, and where each castle stands along it (percent of the map's width and height). */
interface Sheet {
  name: string;
  /** Before a seal is earned, and once every castle on it is down. */
  begin: string;
  over: string;
  stops: Array<[number, number]>;
  seed: number;
  river: string;
  /** Woods among the hills (0 to 1), and a river with no water in it. */
  woods: number;
  dry: boolean;
}
const SHEETS: Sheet[] = [
  {
    name: "The march",
    begin: "Eight lords hold the valley road. We are going to the end of it.",
    over: "Every castle on the road is down. Fight any of them again for the seals you missed.",
    stops: [[8, 74], [21, 46], [34, 70], [46, 38], [58, 66], [70, 34], [82, 62], [93, 28]],
    seed: 41,
    river: "M548 -30C530 60 612 96 596 170s-88 96-70 170 66 80 50 150",
    woods: 0.55,
    dry: false,
  },
  {
    name: "The dry year",
    begin: "It has not rained since the Baron fell. Five castles, most of them kindling, and the ground like a skittle alley.",
    over: "Every castle on this road is ash, or damp. Fight any of them again for the seals you missed.",
    stops: [[10, 42], [29, 70], [48.5, 34], [69, 68], [89, 38]],
    seed: 977,
    river: "M250 -30C268 70 196 120 214 200s96 84 88 170-40 70-30 130",
    woods: 0.2,
    dry: true,
  },
  {
    name: "The lean year",
    begin: "There is not a thimble of powder left in the valley, so everybody has gone to look in the barn.",
    over: "Every castle on this road has been knocked down by its own grandmother's engine, or ours. Fight any of them again for the seals you missed.",
    stops: [[20, 62], [50, 36], [80, 64]],
    seed: 311,
    river: "M700 -30C690 60 640 110 662 190s70 90 40 180 20 80 10 130",
    woods: 0.45,
    dry: false,
  },
];

/** The country beside the road: hills, woods and a river, scattered the same way every time and clear of the castles. */
function country(sheet: Sheet): string {
  const STOPS = sheet.stops;
  let seed = sheet.seed;
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const put: string[] = [];
  // Clear of each castle, and of its name and seals under it.
  const taken: Array<[number, number, number]> = STOPS.flatMap(([x, y]): Array<[number, number, number]> => [[x * 10, y * 4.6 + 12, 74], [x * 10, y * 4.6 + 84, 150]]);
  const free = (x: number, y: number, r: number) => taken.every(([a, b, c]) => Math.hypot((x - a) * 1, (y - b) * 1.25) > c * 0.5 + r + 14);
  for (let k = 0, tries = 0; k < 30 && tries < 900; tries++) {
    const x = 14 + rnd() * 972, y = 34 + rnd() * 400;
    const wood = rnd() < sheet.woods, r = wood ? 26 : 40;
    if (!free(x, y, r)) continue;
    taken.push([x, y, r * 1.5]);
    k++;
    if (wood) {
      const n = 3 + Math.floor(rnd() * 4);
      for (let i = 0; i < n; i++) {
        const a = x + (i - n / 2) * 11 + rnd() * 5, b = y + rnd() * 9, h = 13 + rnd() * 6;
        put.push(`M${a.toFixed(1)} ${b.toFixed(1)}v-4M${(a - 5).toFixed(1)} ${(b - 4).toFixed(1)}l5 ${(-h).toFixed(1)} 5 ${h.toFixed(1)}zM${(a + 1).toFixed(1)} ${(b - 5).toFixed(1)}l1.6 ${(-h * 0.55).toFixed(1)}M${(a + 2.6).toFixed(1)} ${(b - 5).toFixed(1)}l.4 ${(-h * 0.3).toFixed(1)}`);
      }
    } else {
      const w = 26 + rnd() * 16, h = 11 + rnd() * 8;
      put.push(`M${(x - w).toFixed(1)} ${y.toFixed(1)}q${(w * 0.75).toFixed(1)} ${(-h * 2).toFixed(1)} ${(w * 1.5).toFixed(1)} 0M${(x + 2).toFixed(1)} ${y.toFixed(1)}q${(w * 0.55).toFixed(1)} ${(-h * 1.4).toFixed(1)} ${(w * 1.1).toFixed(1)} 0`);
      for (let i = 0; i < 4; i++) put.push(`M${(x - w * 0.18 + i * 5).toFixed(1)} ${(y - h * 0.86 + i * 2.4).toFixed(1)}l3 ${(h * 0.5).toFixed(1)}`);
    }
  }
  return put.join("");
}

export class Front {
  readonly root = document.createElement("div");
  page: Page | null = null;
  private level: Difficulty = "squire";
  /** The page of choices is for a duel. */
  private duelling = false;
  private light = "day";
  /** The march as the road was last drawn with (another of its sheets is turned up without asking the page). */
  private known: March = {};

  constructor(host: HTMLElement, private on: (a: FrontAct) => void) {
    this.root.className = "front";
    this.root.hidden = true;
    host.append(this.root);
    this.root.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-do]");
      if (!b || b.hasAttribute("disabled")) return;
      this.press(b);
    });
  }

  private press(b: HTMLElement) {
    const act = b.dataset.do!;
    b.blur();
    if (act === "level" || act === "light") {
      if (act === "level") this.level = b.dataset.v as Difficulty;
      else this.light = b.dataset.v!;
      this.root.querySelectorAll<HTMLElement>(`[data-do="${act}"]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      const blurb = this.root.querySelector(".fp-blurb");
      if (act === "level" && blurb) blurb.textContent = this.blurb();
      return;
    }
    if (act === "sheet") return this.road(this.known, Number(b.dataset.v));
    if (act === "fight") this.on({ do: "fight", level: this.level, light: this.light, duel: this.duelling });
    else if (act === "siege") this.on({ do: "siege", id: b.dataset.v! });
    else this.on({ do: act } as FrontAct);
  }

  private open(page: Page, html: string) {
    this.page = page;
    this.root.className = `front fp-${page}`;
    this.root.innerHTML = html;
    this.root.hidden = false;
    document.body.classList.add("front-up");
    document.body.dataset.page = page;
    // The first thing to do has the focus, so Enter does it.
    this.root.querySelector<HTMLElement>("[data-first]")?.focus({ preventScroll: true });
  }

  hide() {
    if (!this.page) return;
    this.page = null;
    this.root.hidden = true;
    this.root.innerHTML = "";
    document.body.classList.remove("front-up");
    delete document.body.dataset.page;
  }

  /** Something on the page changed while it is up (the world behind a brief is ready). */
  ready(on: boolean) {
    this.root.classList.toggle("waiting", !on);
    const b = this.root.querySelector<HTMLButtonElement>('[data-do="field"]');
    if (b) b.disabled = !on;
    if (on && b && document.activeElement === document.body) b.focus({ preventScroll: true });
  }

  title(m: March, o: { sound: boolean; today: { line: string; best: string; done: boolean } }) {
    const next = EVERY_SIEGE.find((s) => s.id === nextSiege(m))!;
    const begun = EVERY_SIEGE.some((s) => m[s.id]?.won || (m[s.id]?.tries ?? 0) > 0);
    const over = EVERY_SIEGE.every((s) => m[s.id]?.won), on = SHEETS[over ? 0 : roadOf(next.id)].name;
    this.open(
      "title",
      `<div class="fp-sheet">
        <h1 class="fp-mark">Keepfall</h1>
        <p class="fp-sub">${capital(inWords(EVERY_SIEGE.length))} castles, ${inWords(ROADS.length)} roads, and a great deal of powder</p>
        <nav class="fp-nav">
          <button data-do="road" data-first><b>${begun ? on : "Begin the march"}</b><span>${over ? `All ${inWords(ROADS.length)} roads, with ${sealsWon(m)} of ${EVERY_SIEGE.length * 3} seals` : begun ? `Next: ${next.name}` : `A campaign in ${inWords(EVERY_SIEGE.length)} short sieges`}</span></button>
          <button data-do="today"><b>Today's siege</b><span>${o.today.done ? o.today.best : o.today.line}</span></button>
          <button data-do="duel"><b>A duel</b><span>Five minutes, and nothing but the guns</span></button>
          <button data-do="skirmish"><b>Skirmish</b><span>A full match against a castle of your choosing</span></button>
          <button data-do="online"><b>Against a friend</b><span>A duel or a full match, two screens</span></button>
          <button data-do="practice"><b>The range</b><span>Every gun, nobody shooting back</span></button>
        </nav>
        <p class="fp-foot"><button data-do="settings">Settings<span class="has-keys"> and keys</span></button><button data-do="feats">Book of feats</button><button data-do="replay">Watch a replay</button><button data-do="sound">${o.sound ? "Sound on" : "Sound off"}</button></p>
      </div>`,
    );
  }

  /** The road, or the sheet of it asked for (without one: the sheet the next siege is on). */
  road(m: March, sheet?: number) {
    this.known = m;
    const next = nextSiege(m);
    const k = sheet !== undefined && ROADS[sheet] ? sheet : roadOf(next);
    const S = SHEETS[k], road = ROADS[k];
    const all = walked(m, k);
    const pts = S.stops.map(([x, y]) => [x * 10, y * 4.6]);
    let d = `M -40 ${pts[0][1] + 34} C 0 ${pts[0][1] + 30}, 30 ${pts[0][1]}, ${pts[0][0]} ${pts[0][1]}`;
    let trod = d;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const seg = ` C ${ax + 74} ${ay}, ${bx - 74} ${by}, ${bx} ${by}`;
      d += seg;
      if (unlocked(m, road[i].id)) trod += seg;
    }
    const stops = road.map((s, i) => {
      const r = m[s.id], open = unlocked(m, s.id), here = s.id === next && !all;
      const [x, y] = S.stops[i];
      return `<button class="stop${open ? "" : " shut"}${here ? " here" : ""}${r?.won ? " won" : ""}" style="left:${x}%;top:${y}%;--cloth:${hex(s.lord.cloth)}" data-do="siege" data-v="${s.id}" ${open ? "" : "disabled"} ${here || (all && i === road.length - 1) ? "data-first" : ""}>
        ${castleArt(hex(s.lord.cloth), !!r?.won)}
        <span class="stop-n">${numeral(s.n)}</span>
        <span class="stop-name">${s.name}</span>
        <span class="stop-lord">${s.lord.name}</span>
        <span class="stop-seals">${open ? [0, 1, 2].map((k) => sealArt(!!r?.seals[k])).join("") : ""}</span>
      </button>`;
    }).join("");
    this.open(
      "road",
      `<div class="fp-map">
        <header><h2>${S.name}</h2><p>${all ? S.over : sealsWon(m, k) > 0 ? `${sealsWon(m, k)} of ${road.length * 3} seals so far` : S.begin}</p>
          <nav class="fp-sheets" aria-label="Roads">${SHEETS.map((q, i) => `<button data-do="sheet" data-v="${i}" aria-pressed="${i === k}">${q.name}</button>`).join("")}</nav></header>
        <div class="map-sheet${S.dry ? " dry" : ""}">
          <svg class="map-road" viewBox="0 0 1000 460" preserveAspectRatio="none" aria-hidden="true"><path d="${country(S)}" class="land"/><path d="${S.river}" class="river"/><path d="${d}" class="all"/><path d="${trod}" class="trod"/></svg>
          ${stops}
        </div>
        <footer><button class="quiet" data-do="title">Back</button>${roadOpen(m, k) ? "" : `<p class="fp-ahead"><span>This road begins where the one before it ends.</span> <button class="quiet" data-do="siege" data-v="${road[0].id}">Ride ahead all the same</button></p>`}</footer>
      </div>`,
    );
  }

  /** The week behind you, a stroke for each day. */
  private weekHtml(w: TodayPage["week"]): string {
    return `<ol class="fp-week" aria-label="This week">${w.map((d) => `<li class="${d.today ? "today" : ""}${d.shots === null ? " none" : ""}"><b>${d.shots ?? "&middot;"}</b><span>${d.date}</span></li>`).join("")}</ol>`;
  }

  brief(s: MarchSiege, m: March, today: TodayPage | null = null) {
    const r = today ? { seals: today.seals } : m[s.id];
    this.open(
      "brief",
      `<div class="fp-sheet" style="--cloth:${hex(s.lord.cloth)}">
        <p class="fp-num${today ? " fp-date" : ""}">${today ? today.date : numeral(s.n)}${armsHtml(s.lord.name, s.lord.cloth)}</p>
        <h2>${s.name}</h2>
        <p class="fp-lord">${s.lord.name}, ${s.lord.style}</p>
        <p class="fp-story">${s.brief}</p>
        <dl class="fp-orders"><dt>Your order</dt><dd>${s.order}</dd>${today ? `<dt>Today</dt><dd>${today.best}</dd>` : `<dt>New to you</dt><dd>${s.toy}</dd>`}</dl>
        <ul class="fp-seals" aria-label="Seals to earn">${s.honours.map((h, k) => `<li class="${r?.seals[k] ? "got" : ""}">${sealArt(!!r?.seals[k])}<span>${h}</span></li>`).join("")}</ul>
        <p class="fp-go"><button class="big" data-do="field" data-first disabled>Take the field</button>${today ? '<button class="quiet" data-do="title">Back</button>' : '<button class="quiet" data-do="road">Back to the road</button>'}</p>
        ${today ? this.weekHtml(today.week) : ""}
      </div>`,
    );
    this.ready(false);
  }

  end(e: EndPage) {
    const s = e.siege;
    const seals = s
      ? `<ul class="fp-seals stamped" aria-label="Seals">${s.honours.map((h, k) => {
          const got = e.won && e.honours[k] === 1;
          return `<li class="${got ? "got" : "not"}${e.news?.fresh[k] ? " fresh" : ""}" style="--k:${k}">${sealArt(got)}<span>${h}</span></li>`;
        }).join("")}</ul>`
      : "";
    this.open(
      "end",
      `<div class="fp-sheet" style="--cloth:${s ? hex(s.lord.cloth) : "#a3202a"}">
        <p class="fp-num${e.today ? " fp-date" : ""}">${e.today ? e.today.date : s ? numeral(s.n) : ""}${s ? armsHtml(s.lord.name, s.lord.cloth) : ""}</p>
        <h2>${e.title}</h2>
        ${s ? `<p class="fp-lord">${s.name}</p>` : ""}
        <p class="fp-story">${e.line}</p>
        ${seals}
        <p class="fp-tally"><span><b>${e.time}</b>${e.best}</span><span><b>${e.shots}</b>${e.shots === 1 ? "shot" : "shots"}</span>${e.fallen[0] + e.fallen[1] > 0 ? `<span><b>${e.fallen[1]}</b>of theirs down</span><span><b>${e.fallen[0]}</b>of ours</span>` : ""}</p>
        ${e.bill ? `<p class="fp-bill">The butcher's bill: ${e.bill}.</p>` : ""}
        ${e.feats.length ? `<p class="fp-new"><button data-do="feats">Book of feats</button> ${e.feats.map((f) => `<b>${f}</b>`).join(", ")}</p>` : ""}
        ${e.last ? `<p class="fp-tip">${e.last}</p>` : ""}
        ${e.today?.share ? `<p class="fp-share"><span>${e.today.share}</span><button data-do="copy">Copy</button></p>` : ""}
        ${e.tip ? `<p class="fp-tip">${e.tip}</p>` : ""}
        <p class="fp-go">${e.last ? '<button class="big" data-do="road" data-first>${e.more || "The road behind you"}</button><button class="quiet" data-do="again">Fight it again</button><button class="quiet" data-do="title">Leave the field</button>' : e.onward ? '<button class="big" data-do="next" data-first>Onward</button><button class="quiet" data-do="again">Fight it again</button>' : `<button class="big" data-do="again" data-first>${e.won ? "Fight it again" : "Once more"}</button>`}${e.last ? "" : s && !e.today ? '<button class="quiet" data-do="road">The road</button>' : '<button class="quiet" data-do="title">Leave the field</button>'}</p>
        ${e.today ? this.weekHtml(e.today.week) : ""}
        <p class="fp-foot">${e.film ? '<button data-do="film">Watch the film</button>' : e.replay ? '<button data-do="last">Watch the last blow</button>' : ""}<button data-do="photo">Take a picture</button><button data-do="numbers">All the numbers</button></p>
      </div>`,
    );
  }

  private blurb(): string {
    return this.duelling ? DUEL.blurbs[this.level] : AI_LEVELS[this.level].blurb;
  }

  /** A match against a castle of your choosing: the full one, or (phase 5) the gunners' duel. */
  skirmish(level: Difficulty, records: Record<string, string>, duel = false) {
    this.level = level;
    this.duelling = duel;
    const lights: Array<[string, string]> = [["day", "As the day turns"], ...MOOD_IDS.map((id) => [id, MOODS[id].name] as [string, string])];
    this.open(
      "skirmish",
      `<div class="fp-sheet">
        <h2>${duel ? "A duel" : "Skirmish"}</h2>
        <p class="fp-story">${duel ? "Four guns each and five minutes. No gold, no companies, and nobody to mend anything. The first banner down has lost; at the bell it is the lower keep." : "Their castle against yours, with everything allowed. Topple the keep or hold their courtyard."}</p>
        <h3>Who holds the other castle</h3>
        <div class="fp-pick">${DIFFICULTIES.map((d) => `<button data-do="level" data-v="${d}" aria-pressed="${d === level}">${AI_LEVELS[d].name}${records[d] ? `<small>${records[d]}</small>` : ""}</button>`).join("")}</div>
        <p class="fp-blurb">${this.blurb()}</p>
        <h3>The light</h3>
        <div class="fp-pick lights">${lights.map(([id, name]) => `<button data-do="light" data-v="${id}" aria-pressed="${id === this.light}">${name}</button>`).join("")}</div>
        <p class="fp-go"><button class="big" data-do="fight" data-first>Take the field</button><button class="quiet" data-do="title">Back</button></p>
      </div>`,
    );
  }

  pause(o: { siege: MarchSiege | null; online: boolean; range: boolean; watching: boolean; canYield: boolean }) {
    this.open(
      "pause",
      `<div class="fp-card" role="dialog" aria-label="Paused">
        <h2>${o.online ? "The match goes on" : "Paused"}</h2>
        ${o.siege ? `<p class="fp-lord">${numeral(o.siege.n)}. ${o.siege.name}</p><p class="fp-story">${o.siege.order}.</p>` : ""}
        <nav class="fp-list">
          <button data-do="resume" data-first>Back to it</button>
          ${o.online || o.watching ? "" : `<button data-do="again">${o.range ? "Rebuild the castles" : "Start again"}</button>`}
          <button data-do="settings">Settings<span class="has-keys"> and keys</span></button>
          ${o.online ? "" : '<button data-do="photo">Take a picture</button>'}
          ${o.range || o.watching ? "" : '<button data-do="save">Save the replay</button>'}
          ${o.canYield ? '<button data-do="surrender">Give up the match</button>' : ""}
          <button data-do="leave">Leave the field</button>
        </nav>
      </div>`,
    );
  }
}
