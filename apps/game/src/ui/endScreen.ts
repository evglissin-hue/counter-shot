// The quality pass: the end screen's story, from the match's own numbers.
// The pure parts (the four tiles, which side of a row did better, one line of
// advice) are tested; the render helpers at the end put them on the page for
// main.ts's showEnd.

import { clockOf, type Level, type Outcome } from "./records";
import { iconEl, ICON_NAMES, type IconName } from "./icons";

/** What the tiles read from the match (MatchInfo's fields, by team). */
export interface TileSource {
  /** Pieces of each castle brought down (null when the match did not send them). */
  masonry: [number, number] | null;
  fallen: [number, number];
  shots: [number, number];
  stats: [{ goldEarned: number }, { goldEarned: number }] | null;
}

export interface Tile {
  label: string;
  you: number;
  them: number;
  /** Your share of the two (0 to 1), or null when both are 0 (an empty bar). */
  share: number | null;
}

const share = (a: number, b: number): number | null => (a + b > 0 ? a / (a + b) : null);

/** The four tiles: what you did to them on the left, what they did to you on the right. A tile with no numbers behind it is left out. */
export function tiles(info: TileSource, me: 0 | 1, foe: 0 | 1): Tile[] {
  const out: Tile[] = [];
  const add = (label: string, you: number, them: number) => out.push({ label, you, them, share: share(you, them) });
  if (info.masonry) add("Masonry brought down", info.masonry[foe], info.masonry[me]);
  add("Men felled", info.fallen[foe], info.fallen[me]);
  if (info.stats) add("Gold earned", info.stats[me].goldEarned, info.stats[foe].goldEarned);
  add("Shots fired", info.shots[me], info.shots[foe]);
  return out;
}

/** 5.5: "31 stones, 2 guns and a giant": what a side's harpoons have pulled down ("" for nothing at all). */
export function pulledText(f: readonly [number, number, number] | null | undefined): string {
  const of = ([n, one, few]: [number, string, string]) => (n === 1 ? one : `${n} ${few}`);
  const all = (f ? ([[f[0], "a stone", "stones"], [f[1], "a gun", "guns"], [f[2], "a giant", "giants"]] as Array<[number, string, string]>) : []).filter((k) => k[0] > 0).map(of);
  return all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`;
}

export type Side = "you" | "them" | "even";

/** Which side of a row of the table did better: for the rows of things lost the lower number, otherwise the higher. */
export function betterSide(label: string, you: number | string, them: number | string): Side {
  const a = typeof you === "number" ? you : Number.NaN;
  const b = typeof them === "number" ? them : Number.NaN;
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return "even";
  const lowWins = /\blost\b/i.test(label);
  return (a < b) === lowWins ? "you" : "them";
}

export interface AdviceInput {
  outcome: Outcome;
  /** How it ended: "keep", "storm", "surrender", "time". */
  reason: string;
  /** "versus", "guided", "online". */
  mode: string;
  level?: Level;
  ticks: number;
  wavesMine: number;
  wavesTheirs: number;
  /** Gold in your chest when it ended. */
  goldLeft: number;
  /** The sergeant spent the gold (purse.ts), not the captain by hand. */
  purse?: boolean;
  /** Enemy guns you knocked out, and yours they knocked out (null when unknown). */
  gunsSilenced: number | null;
  gunsLost: number | null;
  /** Phase 5: a gunners' duel: there are only the guns to speak of. */
  duel?: boolean;
}

/** A win this fast says the level is too easy. */
export const FAST_WIN_TICKS = 12 * 60 * 60;
/** Gold left in the chest at a loss worth a word. */
export const UNSPENT_GOLD = 300;

const NEXT: Record<Level, string> = { squire: "the Knight", knight: "the Warlord", warlord: "" };

/** One line of advice: the first rule that fits, from what the numbers support. */
export function adviceFor(a: AdviceInput): string {
  if (a.duel && a.outcome === "lost") {
    if (a.reason === "time") return "At the bell the floors count first. One great stone on a roof is worth ten shots at a wall.";
    if (a.gunsLost !== null && a.gunsSilenced !== null && a.gunsLost >= a.gunsSilenced + 2) return `They put your guns out ${a.gunsLost} times, and you theirs ${a.gunsSilenced}. An engine on its side throws nothing for half a minute.`;
    return "Nothing is mended in a duel. A gun whose tower is down is out for good, and that goes for theirs.";
  }
  if (a.outcome === "lost") {
    if (a.wavesTheirs >= a.wavesMine + 3 && a.wavesTheirs >= a.wavesMine * 2) return `They sent ${a.wavesTheirs} waves to your ${a.wavesMine}. ${a.purse ? "Put the gold into men first." : "A second barracks doubles yours."}`;
    if (!a.purse && a.goldLeft >= UNSPENT_GOLD) return `You ended with ${a.goldLeft} gold unspent. Spend it in the build menu (B) while the walls stand.`;
    if (a.gunsLost !== null && a.gunsSilenced !== null && a.gunsLost >= a.gunsSilenced + 2) return `Your guns were silenced ${a.gunsLost} times to their ${a.gunsSilenced}. Keep masons on the towers under them.`;
    if (a.reason === "storm") return "They held your courtyard. Hold your waves at midfield (Ctrl+2) to meet theirs before your gate.";
    return "Mark where your shots land (T): guns nobody rides then shoot true on that ground.";
  }
  if (a.outcome === "won") {
    if (a.mode === "guided") return "Versus AI at the Squire is next: the same match without the prompts.";
    if (a.mode === "versus" && a.level && a.ticks > 0 && a.ticks <= FAST_WIN_TICKS) {
      const next = NEXT[a.level];
      return next ? `Won in ${clockOf(a.ticks)}. Try the next level up: ${next}.` : `Won in ${clockOf(a.ticks)} against the Warlord.`;
    }
    return "A win. The next one can come sooner.";
  }
  return "Even to the last. Another match settles it.";
}

// ---- the page (DOM only; main.ts's showEnd calls these) ----

/** Fill each `svg[data-icon]` placeholder under root with its icon, keeping its classes. */
export function fillIcons(root: ParentNode): void {
  root.querySelectorAll<SVGElement>("svg[data-icon]").forEach((s) => {
    const name = s.dataset.icon as IconName;
    if (!ICON_NAMES.includes(name)) return;
    const el = iconEl(name, (s.getAttribute("class") ?? "").replace(/\bico\b/, "").trim());
    el.setAttribute("aria-hidden", "true");
    s.replaceWith(el);
  });
}

const fmt = (n: number): string => String(Math.round(n));

/** The tiles: a caption, your number and theirs, and the split bar of the share (empty when both are 0). */
export function renderTiles(el: HTMLElement, list: Tile[], themName: string): void {
  el.textContent = "";
  for (const t of list) {
    const tile = document.createElement("div");
    tile.className = "end-tile";
    tile.title = `${t.label}: you ${fmt(t.you)}, ${themName} ${fmt(t.them)}`;
    const cap = document.createElement("span");
    cap.className = "cap-label";
    cap.textContent = t.label;
    const nums = document.createElement("div");
    nums.className = "tile-nums";
    const a = document.createElement("b");
    a.textContent = fmt(t.you);
    const b = document.createElement("span");
    b.textContent = fmt(t.them);
    nums.append(a, b);
    const bar = document.createElement("div");
    bar.className = "tile-bar";
    if (t.share === null) bar.classList.add("empty");
    else {
      const mine = document.createElement("i");
      mine.style.width = `${(t.share * 100).toFixed(1)}%`;
      bar.append(mine);
    }
    tile.append(cap, nums, bar);
    el.append(tile);
  }
}

/** A row of the table: its label, the two cells as shown, and the numbers to compare when the cells are words (Trick shots). */
export type TableRow = [label: string, you: string | number, them: string | number, youN?: number, themN?: number];

/** The table's rows, the better side of each in ink and the other dimmed. */
export function renderTable(tbody: HTMLElement, rows: TableRow[]): void {
  tbody.textContent = "";
  for (const [label, you, them, youN, themN] of rows) {
    const side = betterSide(label, youN ?? you, themN ?? them);
    const tr = document.createElement("tr");
    const cells: Array<[string | number, string]> = [
      [label, ""],
      [you, side === "you" ? "better" : side === "them" ? "worse" : ""],
      [them, side === "them" ? "better" : side === "you" ? "worse" : ""],
    ];
    for (const [v, cls] of cells) {
      const td = document.createElement("td");
      td.textContent = String(v);
      if (cls) td.className = cls;
      tr.appendChild(td);
    }
    tbody.appendChild(tr);
  }
}

/** The line of news, each item with a crown; hidden when there is none. */
export function renderNews(el: HTMLElement, news: Array<{ text: string }>): void {
  el.textContent = "";
  el.hidden = news.length === 0;
  for (const n of news) {
    const s = document.createElement("span");
    s.append(iconEl("crown"), document.createTextNode(n.text));
    el.append(s);
  }
}
