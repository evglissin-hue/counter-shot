// The quality pass: how the player has done, kept in localStorage under
// keepfall.records. Pure functions over a plain object; the page reads and
// writes it through loadRecords and saveRecords (a broken or missing value
// reads as empty, and nothing here throws).

export const RECORDS_KEY = "keepfall.records";

export type Level = "squire" | "knight" | "warlord";
export const LEVELS: Level[] = ["squire", "knight", "warlord"];
const LEVEL_NAMES: Record<Level, string> = { squire: "Squire", knight: "Knight", warlord: "Warlord" };

export type Outcome = "won" | "lost" | "draw";

export interface Tally {
  wins: number;
  losses: number;
  draws: number;
}

export interface LevelRecord extends Tally {
  /** The fastest win in ticks (60 a second); 0 until there is one. */
  bestTicks: number;
  /** Wins in a row at this level (a loss or a draw ends it), and the longest run. */
  streak: number;
  bestStreak: number;
}

export interface Records {
  v: 1;
  levels: Record<Level, LevelRecord>;
  /** Phase 5: and the gunners' duels, by who was over there. */
  duels: Record<Level, LevelRecord>;
  friend: Tally;
  guided: { wins: number };
}

export interface MatchOutcome {
  /** The page's mode: "versus", "online", "guided"; anything else ("practice", "watch") records nothing. */
  mode: string;
  level?: Level;
  /** Phase 5: it was a gunners' duel. */
  duel?: boolean;
  outcome: Outcome;
  ticks: number;
}

export interface News {
  kind: "first" | "fastest" | "streak";
  text: string;
}

const emptyLevel = (): LevelRecord => ({ wins: 0, losses: 0, draws: 0, bestTicks: 0, streak: 0, bestStreak: 0 });

export function emptyRecords(): Records {
  return { v: 1, levels: { squire: emptyLevel(), knight: emptyLevel(), warlord: emptyLevel() }, duels: { squire: emptyLevel(), knight: emptyLevel(), warlord: emptyLevel() }, friend: { wins: 0, losses: 0, draws: 0 }, guided: { wins: 0 } };
}

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** The stored text as records: anything broken, missing or of another version reads as empty (field by field where it can). */
export function parseRecords(text: string | null | undefined): Records {
  const out = emptyRecords();
  if (!text) return out;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return out;
  }
  const r = obj(raw);
  if (r.v !== 1) return out;
  for (const kind of ["levels", "duels"] as const) {
    const levels = obj(r[kind]);
    for (const l of LEVELS) {
      const s = obj(levels[l]);
      out[kind][l] = { wins: count(s.wins), losses: count(s.losses), draws: count(s.draws), bestTicks: count(s.bestTicks), streak: count(s.streak), bestStreak: count(s.bestStreak) };
    }
  }
  const f = obj(r.friend);
  out.friend = { wins: count(f.wins), losses: count(f.losses), draws: count(f.draws) };
  out.guided = { wins: count(obj(r.guided).wins) };
  return out;
}

/** How a match came out for this side; a side that surrendered has lost (both at once: a draw). */
export function outcomeOf(result: { winner: number; reason?: string }, me: number): Outcome {
  if (result.winner === -1) return "draw";
  return result.winner === me ? "won" : "lost";
}

/** A clock in minutes and seconds ("8:41") from ticks. */
export function clockOf(ticks: number): string {
  const s = Math.max(0, Math.floor(ticks / 60));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

const clone = (r: Records): Records => ({
  v: 1,
  levels: { squire: { ...r.levels.squire }, knight: { ...r.levels.knight }, warlord: { ...r.levels.warlord } },
  duels: { squire: { ...r.duels.squire }, knight: { ...r.duels.knight }, warlord: { ...r.duels.warlord } },
  friend: { ...r.friend },
  guided: { ...r.guided },
});

const tally = (t: Tally, o: Outcome) => {
  if (o === "won") t.wins++;
  else if (o === "lost") t.losses++;
  else t.draws++;
};

/** One match into the records (a new object; the old one is left alone), with what is new about it. */
export function recordResult(records: Records, m: MatchOutcome): { records: Records; news: News[] } {
  const news: News[] = [];
  if (m.mode === "versus" && m.level && LEVELS.includes(m.level)) {
    const out = clone(records);
    const kind = m.duel ? "duels" : "levels", won = m.duel ? "duel won" : "win";
    const rec = out[kind][m.level];
    const was = records[kind][m.level];
    tally(rec, m.outcome);
    if (m.outcome === "won") {
      rec.streak = was.streak + 1;
      if (was.wins === 0) news.push({ kind: "first", text: `First ${won} against the ${LEVEL_NAMES[m.level]}` });
      if (m.ticks > 0 && (was.bestTicks === 0 || m.ticks < was.bestTicks)) {
        rec.bestTicks = m.ticks;
        if (was.bestTicks > 0) news.push({ kind: "fastest", text: `${m.duel ? "Your quickest duel" : "Fastest win"} at this level: ${clockOf(m.ticks)} (was ${clockOf(was.bestTicks)})` });
      }
      if (rec.streak > was.bestStreak) {
        rec.bestStreak = rec.streak;
        if (rec.streak >= 2) news.push({ kind: "streak", text: `${rec.streak} ${m.duel ? "duels" : "wins"} in a row` });
      }
    } else rec.streak = 0;
    return { records: out, news };
  }
  if (m.mode === "online") {
    const out = clone(records);
    tally(out.friend, m.outcome);
    if (m.outcome === "won" && records.friend.wins === 0) news.push({ kind: "first", text: "First win against a friend" });
    return { records: out, news };
  }
  if (m.mode === "guided") {
    if (m.outcome !== "won") return { records, news };
    const out = clone(records);
    out.guided.wins++;
    if (records.guided.wins === 0) news.push({ kind: "first", text: "Your first match won" });
    return { records: out, news };
  }
  return { records, news };
}

/** The short line for the menu: "3 won, 1 lost, best 8:41", or "" when nothing is recorded. */
export function recordLine(r: Tally & { bestTicks?: number }): string {
  if (r.wins + r.losses + r.draws === 0) return "";
  const parts = [`${r.wins} won`, `${r.losses} lost`];
  if (r.draws > 0) parts.push(`${r.draws} drawn`);
  if (r.bestTicks && r.bestTicks > 0) parts.push(`best ${clockOf(r.bestTicks)}`);
  return parts.join(", ");
}

interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}
const storage = (): Store | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function loadRecords(store: Store | null = storage()): Records {
  try {
    return parseRecords(store?.getItem(RECORDS_KEY));
  } catch {
    return emptyRecords();
  }
}

export function saveRecords(r: Records, store: Store | null = storage()): void {
  try {
    store?.setItem(RECORDS_KEY, JSON.stringify(r));
  } catch {}
}

/** One match is recorded once, however often its end screen opens: the key names the match (its world and its result's tick). */
export class OnceGuard {
  private last = "";
  take(key: string): boolean {
    if (key === this.last) return false;
    this.last = key;
    return true;
  }
}
