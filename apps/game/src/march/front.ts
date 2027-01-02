// The pages in front of the battle: the title, the roads with their sieges
// (the march and the three years after it), a siege's order before you take the field, how it ended, the
// skirmish, and the pause card. They lie as printed text over the live valley,
// which the renderer draws as an engraving behind them (render/ink.ts). This
// file only draws pages and says which button was pressed; main.ts does it.

import { AI_LEVELS, DIFFICULTIES, DUEL, EVERY_SIEGE, ROADS, type Difficulty, type MarchSiege } from "@keepfall/content";
import { MOOD_IDS, MOODS } from "../render/moods";
import { armsHtml } from "./arms";
import { CAMP, sealArt } from "./art";
import { capital, inWords, numeral, nextSiege, roadOf, roadOpen, sealsWon, unlocked, walked, type March, type News } from "./progress";
import { lay, over, roadMap, SHEETS } from "./roadMap";
import { vignette } from "./vignettes";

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
  | { do: "road" | "title" | "skirmish" | "duel" | "online" | "practice" | "replay" | "feats" | "settings" | "field" | "resume" | "again" | "leave" | "save" | "surrender" | "numbers" | "sound" | "last" | "film" | "next" | "today" | "copy" | "photo" | "light" }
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
  /** 5.5: what our harpoons have pulled down ("31 stones and a gun"), and the men our bolts have nailed. */
  pulled?: string;
  nailed?: number;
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

export class Front {
  readonly root = document.createElement("div");
  page: Page | null = null;
  private level: Difficulty = "squire";
  /** The page of choices is for a duel. */
  private duelling = false;
  /** The light chosen for a match ("day": as the day turns). */
  light = "day";
  /** The march as the road was last drawn with (another of its sheets is turned up without asking the page). */
  private known: March = {};
  /** Draws the map under the castles again, at the size it is shown at now. */
  private drawMap: (() => void) | null = null;
  /** The last letter of the name has come down (once a visit). */
  private fallen = false;
  /** Where a page was last pressed (shares of the screen): the paint comes in from there. */
  pressed: [number, number] = [0.2, 0.7];

  constructor(private host: HTMLElement, private on: (a: FrontAct) => void) {
    this.root.className = "front";
    this.root.hidden = true;
    host.append(this.root);
    window.addEventListener("resize", () => this.drawMap?.());
    this.root.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>("[data-do]");
      if (!b || b.hasAttribute("disabled")) return;
      this.press(b);
    });
  }

  private press(b: HTMLElement) {
    const act = b.dataset.do!, at = b.getBoundingClientRect();
    this.pressed = [(at.left + at.width / 2) / Math.max(1, innerWidth), (at.top + at.height / 2) / Math.max(1, innerHeight)];
    b.blur();
    if (act === "level" || act === "light") {
      if (act === "level") this.level = b.dataset.v as Difficulty;
      else this.light = b.dataset.v!;
      this.root.querySelectorAll<HTMLElement>(`[data-do="${act}"]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      const blurb = this.root.querySelector(".fp-blurb");
      if (act === "level" && blurb) blurb.textContent = this.blurb();
      if (act === "light") this.on({ do: "light" });
      return;
    }
    if (act === "sheet") return this.road(this.known, Number(b.dataset.v));
    if (act === "fight") this.on({ do: "fight", level: this.level, light: this.light, duel: this.duelling });
    else if (act === "siege") this.on({ do: "siege", id: b.dataset.v! });
    else this.on({ do: act } as FrontAct);
  }

  private open(page: Page, html: string) {
    // The map is a leaf that lies over everything: it is turned over the page that was up (or another sheet of it), and turned back again from the next.
    if (page === "road" && this.page) this.leave("under", 560);
    else if (this.page === "road") this.leave("turned", 560);
    // (The same page over again, for a word that changed on it, is not turned to a second time.)
    this.root.className = `front fp-${page}${this.page === page ? " still" : ""}`;
    this.page = page;
    this.drawMap = null;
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
    this.drawMap = null;
    this.root.hidden = true;
    this.root.innerHTML = "";
    document.body.classList.remove("front-up");
    delete document.body.dataset.page;
  }

  /** The same, but the words are soaked away by the paint that comes in where you pressed. */
  soak() {
    this.leave("soaked", 600);
    this.hide();
  }

  /** What is on the page is on its way out: it can be seen for a moment longer (`how`: pages.css), but nothing on it can be pressed, and no castle on it is a stop on the road any more. */
  private leave(how: string, ms: number) {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gone = document.createElement("div");
    gone.className = `${this.root.className} ${how}`;
    gone.setAttribute("aria-hidden", "true");
    gone.inert = true;
    gone.append(...this.root.childNodes);
    for (const e of gone.querySelectorAll("[data-do]")) {
      e.removeAttribute("data-do");
      e.classList.remove("stop");
    }
    this.host.append(gone);
    setTimeout(() => gone.remove(), ms);
  }

  /** The paper the words of this page take: a share of the screen's width on the left, or of its height at the foot (a phone held upright). */
  room(e: Element | null = this.root.querySelector(".fp-sheet")): [number, number] {
    if (!e) return [0, 0];
    const b = e.getBoundingClientRect(), w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
    if (b.width > w * 0.9) return [0, Math.min(0.86, Math.max(0, (h - b.top - parseFloat(getComputedStyle(e).paddingTop)) / h))];
    return [Math.min(0.7, (b.right - parseFloat(getComputedStyle(e).paddingRight)) / w), 0];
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
    const done = EVERY_SIEGE.every((s) => m[s.id]?.won), on = SHEETS[done ? 0 : roadOf(next.id)].name;
    const way = (act: string, name: string, note: string) => `<button data-do="${act}"><b>${name}</b><span>${note}</span></button>`;
    this.open(
      "title",
      `<div class="fp-proof">${vignette(EVERY_SIEGE.find((s) => s.id === "keepfall")!)}</div><div class="fp-sheet">
        <h1 class="fp-mark${this.fallen ? "" : " falls"}">Keepfal<i>l</i></h1>
        <p class="fp-sub">${capital(inWords(EVERY_SIEGE.length))} castles, ${inWords(ROADS.length)} roads, and a great deal of powder</p>
        <nav class="fp-nav">
          <button data-do="road" data-first><b class="big">${begun ? on : "Begin the march"}</b><span>${done ? `All ${inWords(ROADS.length)} roads, with ${sealsWon(m)} of ${EVERY_SIEGE.length * 3} seals` : begun ? `Next: ${next.name}` : `A campaign in ${inWords(EVERY_SIEGE.length)} short sieges`}</span></button>
          ${way("today", "Today's siege", o.today.done ? o.today.best : o.today.line)}
          ${way("duel", "A duel", "Five minutes, and nothing but the guns")}
          ${way("skirmish", "Skirmish", "A full match, any castle you like")}
          ${way("online", "Against a friend", "Either one, on two screens")}
          ${way("practice", "The range", "Every gun, nobody shooting back")}
        </nav>
        <p class="fp-foot"><button data-do="settings">Settings<span class="has-keys"> and keys</span></button><button data-do="feats">Book of feats</button><button data-do="replay">Watch a replay</button><button data-do="sound">${o.sound ? "Sound on" : "Sound off"}</button></p>
      </div>`,
    );
    this.fallen = true;
  }

  /** The road, or the sheet of it asked for (without one: the sheet the next siege is on). */
  road(m: March, sheet?: number) {
    // A castle taken since the map was last looked at is coloured before your eyes.
    const was = this.known, seen = Object.keys(was).length > 0;
    this.known = m;
    const next = nextSiege(m);
    const k = sheet !== undefined && ROADS[sheet] ? sheet : roadOf(next);
    const S = SHEETS[k], road = ROADS[k], places = lay(S, road.length).stops;
    const all = walked(m, k), won = road.map((s) => !!m[s.id]?.won);
    const stops = road.map((s, i) => {
      const r = m[s.id], open = unlocked(m, s.id), here = s.id === next && !all;
      const [x, y] = places[i];
      const cls = `stop castle${open ? "" : " shut"}${here ? " here" : ""}${won[i] ? " won" : ""}${over(places[i]) ? " over" : ""}${won[i] && seen && !was[s.id]?.won ? " fresh" : ""}`;
      return `<button class="${cls}" style="left:${x}%;top:${y}%;--cloth:${hex(s.lord.cloth)}" data-do="siege" data-v="${s.id}" title="${s.lord.name}" ${open ? "" : "disabled"} ${here || (all && i === road.length - 1) ? "data-first" : ""}>
        <span class="stop-art">${vignette(s)}${here ? CAMP : ""}</span>
        <span class="stop-name"><i>${numeral(s.n)}</i> ${s.name}</span>
        <span class="stop-seals">${won[i] || here ? s.rules.honours.map((h, q) => sealArt(!!r?.seals[q], h.kind, q)).join("") : ""}</span>
      </button>`;
    }).join("");
    this.open(
      "road",
      `<div class="fp-map">
        <header><h2>${S.name}</h2><p>${all ? S.over : sealsWon(m, k) > 0 ? `${sealsWon(m, k)} of ${road.length * 3} seals so far` : S.begin}</p>
          <nav class="fp-sheets" aria-label="Roads">${SHEETS.map((q, i) => `<button data-do="sheet" data-v="${i}" aria-pressed="${i === k}">${capital(q.name.replace(/^The /, ""))}</button>`).join("")}</nav></header>
        <div class="map-road" aria-hidden="true"><svg></svg></div>
        <div class="map-sheet">${stops}</div>
        <footer><button class="quiet" data-do="title">Back</button>${roadOpen(m, k) ? "" : `<p class="fp-ahead"><span>This road begins where the one before it ends.</span> <button class="quiet" data-do="siege" data-v="${road[0].id}">Ride ahead all the same</button></p>`}</footer>
      </div>`,
    );
    // (The river and the road run on to the edge of the sheet, past the part of it the castles stand in.)
    const at = (q: string) => this.root.querySelector<HTMLElement>(q)!, sheetEl = at(".map-road"), field = at(".map-sheet"), art = at(".stop-art"), svg = sheetEl.firstElementChild!;
    let size = "";
    this.drawMap = () => {
      const w = sheetEl.clientWidth, h = sheetEl.clientHeight, fw = field.clientWidth, fh = field.clientHeight, key = [w, h, fw, fh].join(" ");
      if (key === size || !w || !fh) return;
      size = key;
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      svg.innerHTML = `<g transform="translate(${field.offsetLeft - sheetEl.offsetLeft} ${field.offsetTop - sheetEl.offsetTop})">${roadMap(S, fw, fh, art.clientWidth, won, road.filter((s) => unlocked(m, s.id)).length)}</g>`;
    };
    this.drawMap();
  }

  /** The week behind you, a stroke for each day. */
  private weekHtml(w: TodayPage["week"]): string {
    return `<ol class="fp-week" aria-label="This week">${w.map((d) => `<li class="${d.today ? "today" : ""}${d.shots === null ? " none" : ""}"><b>${d.shots ?? "&middot;"}</b><span>${d.date}</span></li>`).join("")}</ol>`;
  }

  /** The three honours of a siege in a row, sealed or still to be. */
  private seals(s: MarchSiege, got: (k: number) => boolean, o: { label: string; cls?: string; item?: (k: number) => string }): string {
    return `<ul class="fp-seals ${o.cls ?? ""}" aria-label="${o.label}">${s.honours.map((h, k) => `<li class="${got(k) ? "got" : "not"}${o.item?.(k) ?? ""}" style="--k:${k}">${sealArt(got(k), s.rules.honours[k].kind, k)}<span>${h}</span></li>`).join("")}</ul>`;
  }

  /** What a page of a siege begins with: its number (or the day), and its lord's arms. */
  private head(s: MarchSiege | null, date: string | null): string {
    // (--w: about how wide the numeral is, in ems: a long one is set smaller, so that the engraving beside it has its room.)
    const wide = [...numeral(s?.n ?? 0)].reduce((w, c) => w + (c === "I" ? 0.4 : c === "V" ? 0.75 : 0.8), 0.2);
    return s ? `<p class="fp-num${date ? " fp-date" : ""}" style="--w:${date ? 0.1 : wide.toFixed(2)}">${date ?? numeral(s.n)}${armsHtml(s.lord.name, s.lord.cloth)}</p>` : "";
  }

  brief(s: MarchSiege, m: March, today: TodayPage | null = null) {
    const r = today ? { seals: today.seals } : m[s.id];
    this.open(
      "brief",
      `<div class="fp-sheet" style="--cloth:${hex(s.lord.cloth)}">
        <div class="fp-head${m[s.id]?.won ? " won" : ""}">${this.head(s, today?.date ?? null)}${vignette(s)}</div>
        <h2>${s.name}</h2>
        <p class="fp-lord">${s.lord.name}, ${s.lord.style}</p>
        <p class="fp-story">${s.brief}</p>
        <dl class="fp-orders"><dt>Your order</dt><dd class="order">${s.order}</dd>${today ? `<dt>Today</dt><dd>${today.best}</dd>` : `<dt>New to you</dt><dd>${s.toy}</dd>`}</dl>
        ${this.seals(s, (k) => !!r?.seals[k], { label: "Seals to earn" })}
        <p class="fp-go"><button class="big" data-do="field" data-first disabled>Take the field</button>${today ? '<button class="quiet" data-do="title">Back</button>' : '<button class="quiet" data-do="road">Back to the road</button>'}</p>
        ${today ? this.weekHtml(today.week) : ""}
      </div>`,
    );
    this.ready(false);
  }

  end(e: EndPage) {
    const s = e.siege, down = e.fallen[1], lost = e.fallen[0];
    const figure = (n: string | number, what: string) => `<span><b>${n}</b><i>${what}</i></span>`;
    this.open(
      "end",
      `<div class="fp-sheet${e.won ? " is-won" : ""}" style="--cloth:${s ? hex(s.lord.cloth) : "#a3202a"}">
        <div class="fp-head">${this.head(s, e.today?.date ?? null)}${s && !e.today ? `<p class="fp-lord">${s.name}</p>` : ""}</div>
        <h2 class="${e.title.length > 11 ? "long" : e.title.length > 7 ? "mid" : ""}">${e.title}</h2>
        <p class="fp-story">${e.line}</p>
        ${s ? this.seals(s, (k) => e.won && e.honours[k] === 1, { label: "Seals", cls: "stamped", item: (k) => (e.news?.fresh[k] ? " fresh" : "") }) : ""}
        <p class="fp-tally">${figure(e.time, e.best)}${figure(e.shots, e.shots === 1 ? "shot" : "shots")}${down + lost > 0 ? figure(down, `of theirs down, ${lost} of ours`) : ""}</p>
        ${e.pulled || e.nailed ? `<p class="fp-note">${[e.pulled ? `Pulled down: ${e.pulled}.` : "", e.nailed ? `Nailed: ${e.nailed === 1 ? "one man" : `${e.nailed} men`}.` : ""].filter(Boolean).join(" ")}</p>` : ""}
        ${e.bill ? `<p class="fp-note">The butcher's bill: ${e.bill}.</p>` : ""}
        ${e.feats.length ? `<p class="fp-note fp-new"><button data-do="feats">Book of feats</button>: ${e.feats.map((f) => `<b>${f}</b>`).join(", ")}</p>` : ""}
        ${e.last ? `<p class="fp-tip fp-last">${e.last}</p>` : ""}
        ${e.today?.share ? `<p class="fp-share"><span>${e.today.share}</span><button data-do="copy">Copy</button></p>` : ""}
        ${e.tip ? `<p class="fp-tip">${e.tip}</p>` : ""}
        <p class="fp-go">${e.last ? `<button class="big" data-do="road" data-first>${e.more || "The road behind you"}</button><button class="quiet" data-do="again">Fight it again</button><button class="quiet" data-do="title">Leave the field</button>` : e.onward ? '<button class="big" data-do="next" data-first>Onward</button><button class="quiet" data-do="again">Fight it again</button>' : `<button class="big" data-do="again" data-first>${e.won ? "Fight it again" : "Once more"}</button>`}${e.last ? "" : s && !e.today ? '<button class="quiet" data-do="road">The road</button>' : '<button class="quiet" data-do="title">Leave the field</button>'}</p>
        ${e.today ? this.weekHtml(e.today.week) : ""}
        <p class="fp-foot">${e.film ? '<button data-do="film">Watch the film</button>' : e.replay ? '<button data-do="last">Watch the last blow</button>' : ""}<button data-do="photo">Take a picture</button><button data-do="numbers">All the numbers</button></p>
      </div>`,
    );
  }

  private blurb(): string {
    return this.duelling ? DUEL.blurbs[this.level] : AI_LEVELS[this.level].blurb;
  }

  /** A match against a castle of your choosing: the full one, between two nations (`shields`: the cards they are chosen with), or (phase 5) the gunners' duel. */
  skirmish(level: Difficulty, records: Record<string, string>, shields: HTMLElement | null) {
    const duel = !shields;
    this.level = level;
    this.duelling = duel;
    const lights: Array<[string, string]> = [["day", "As the day turns"], ...MOOD_IDS.map((id) => [id, MOODS[id].name] as [string, string])];
    this.open(
      "skirmish",
      `<div class="fp-sheet">
        <h2>${duel ? "A duel" : "Skirmish"}</h2>
        ${duel ? '<p class="fp-story">Four guns each, five minutes; no gold, men or masons. The first banner down has lost; at the bell, the lower keep.</p>' : ""}
        <h3>Who holds the other castle</h3>
        <div class="fp-pick">${DIFFICULTIES.map((d) => `<button data-do="level" data-v="${d}" aria-pressed="${d === level}">${AI_LEVELS[d].name}${records[d] ? `<small>${records[d]}</small>` : ""}</button>`).join("")}</div>
        <p class="fp-blurb">${this.blurb()}</p>
        <h3>The light</h3>
        <div class="fp-pick lights">${lights.map(([id, name]) => `<button data-do="light" data-v="${id}" aria-pressed="${id === this.light}">${name}</button>`).join("")}</div>
        <p class="fp-go"><button class="big" data-do="fight" data-first>Take the field</button><button class="quiet" data-do="title">Back</button></p>
      </div>`,
    );
    if (shields) this.root.querySelector("h2")!.after(shields);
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
