// The quality pass: the end screen's story, from the match's own numbers.
// Pure parts only (main.ts's showEnd puts them on the page): the four tiles,
// which side of a row did better, and one line of advice.

import { clockOf, type Level, type Outcome } from "./records";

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
  /** Enemy guns you knocked out, and yours they knocked out (null when unknown). */
  gunsSilenced: number | null;
  gunsLost: number | null;
}

/** A win this fast says the level is too easy. */
export const FAST_WIN_TICKS = 12 * 60 * 60;
/** Gold left in the chest at a loss worth a word. */
export const UNSPENT_GOLD = 300;

const NEXT: Record<Level, string> = { squire: "the Knight", knight: "the Warlord", warlord: "" };

/** One line of advice: the first rule that fits, from what the numbers support. */
export function adviceFor(a: AdviceInput): string {
  if (a.outcome === "lost") {
    if (a.wavesTheirs >= a.wavesMine + 3 && a.wavesTheirs >= a.wavesMine * 2) return `They sent ${a.wavesTheirs} waves to your ${a.wavesMine}. A second barracks doubles yours.`;
    if (a.goldLeft >= UNSPENT_GOLD) return `You ended with ${a.goldLeft} gold unspent. Spend it in the build menu (B) while the walls stand.`;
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
