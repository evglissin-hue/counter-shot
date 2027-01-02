// How far you are along the roads: which sieges are won, the seals each has
// earned and your best time. Kept in the browser; pure, so it is tested in
// Node. Nothing here feeds a match.

import { EVERY_SIEGE, ROADS } from "@keepfall/content";

export const MARCH_KEY = "keepfall.march";

export interface SiegeRecord {
  won: boolean;
  /** The three honours, once earned they stay. */
  seals: [boolean, boolean, boolean];
  /** Best time (ticks), 0 for none; fewest shots, 0 for none. */
  best: number;
  shots: number;
  tries: number;
}

export type March = Record<string, SiegeRecord>;

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const blank = (): SiegeRecord => ({ won: false, seals: [false, false, false], best: 0, shots: 0, tries: 0 });

/** The page's own storage, or null where it is blocked. */
export function browserStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadMarch(store: Store | null): March {
  const out: March = {};
  for (const s of EVERY_SIEGE) out[s.id] = blank();
  let raw: string | null = null;
  try {
    raw = store?.getItem(MARCH_KEY) ?? null;
  } catch {
    return out;
  }
  if (!raw) return out;
  try {
    const o = JSON.parse(raw) as Record<string, Partial<SiegeRecord>>;
    const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
    for (const s of EVERY_SIEGE) {
      const r = o[s.id];
      if (!r || typeof r !== "object") continue;
      const seals = Array.isArray(r.seals) ? r.seals : [];
      out[s.id] = { won: r.won === true, seals: [seals[0] === true, seals[1] === true, seals[2] === true], best: n(r.best), shots: n(r.shots), tries: n(r.tries) };
    }
  } catch {
    // junk in the store: a fresh march
  }
  return out;
}

export function saveMarch(store: Store | null, m: March) {
  try {
    store?.setItem(MARCH_KEY, JSON.stringify(m));
  } catch {
    // storage blocked: the march lasts for the visit
  }
}

/** Somebody has fought on this road. */
export const begun = (m: March, road: number): boolean => ROADS[road].some((s) => m[s.id]?.won || (m[s.id]?.tries ?? 0) > 0);

/** A road he has come to: the one before it is walked, or he has ridden ahead and fought on it. */
const reached = (m: March, road: number): boolean => road === 0 || walked(m, road - 1) || begun(m, road);

/** A road is open once he has come to it; and one anybody may begin on (MarchSiege.free) from the start. */
export function roadOpen(m: March, road: number): boolean {
  return ROADS[road][0].free === true || reached(m, road);
}

/** An open road is open as far as its first siege not yet won. */
export function unlocked(m: March, id: string): boolean {
  const road = roadOf(id);
  if (!roadOpen(m, road)) return false;
  for (const s of ROADS[road]) {
    if (s.id === id) return true;
    if (!m[s.id]?.won) return false;
  }
  return false;
}

/**
 * The siege to fight next: the first not won on the furthest road you have come to, then on the others; the last of all once
 * every one is won. (A road that is open to anybody waits until it is asked for, or until it is its turn.)
 */
export function nextSiege(m: March): string {
  for (let k = ROADS.length - 1; k >= 0; k--) {
    const s = reached(m, k) ? ROADS[k].find((q) => !m[q.id]?.won) : undefined;
    if (s) return s.id;
  }
  return EVERY_SIEGE[EVERY_SIEGE.length - 1].id;
}

/** The siege after this one, over the end of one road onto the next; null after the last. */
export function siegeAfter(id: string): string | null {
  const k = EVERY_SIEGE.findIndex((s) => s.id === id);
  return k < 0 ? null : (EVERY_SIEGE[k + 1]?.id ?? null);
}

/** Which road a siege is on (0 the first). */
export function roadOf(id: string): number {
  return Math.max(0, ROADS.findIndex((r) => r.some((s) => s.id === id)));
}

/** Is every siege of a road won? */
export function walked(m: March, road: number): boolean {
  return ROADS[road].every((s) => m[s.id]?.won);
}

/** Seals earned, on one road or on all of them. */
export function sealsWon(m: March, road?: number): number {
  return (road === undefined ? EVERY_SIEGE : ROADS[road]).reduce((n, s) => n + (m[s.id]?.seals.filter(Boolean).length ?? 0), 0);
}

export interface Outcome {
  won: boolean;
  honours: readonly number[];
  ticks: number;
  shots: number;
}

export interface News {
  /** Seals earned now for the first time. */
  fresh: [boolean, boolean, boolean];
  /** Won for the first time; a better time than before. */
  first: boolean;
  faster: boolean;
}

/** A siege fought: the new march and what is new in it. The honours count only in a win. */
export function record(m: March, id: string, o: Outcome): { march: March; news: News } {
  const was = m[id] ?? blank();
  const now: SiegeRecord = { ...was, seals: [...was.seals], tries: was.tries + 1 };
  const news: News = { fresh: [false, false, false], first: false, faster: false };
  if (o.won) {
    news.first = !was.won;
    now.won = true;
    for (const k of [0, 1, 2] as const) {
      if (o.honours[k] !== 1) continue;
      news.fresh[k] = !was.seals[k];
      now.seals[k] = true;
    }
    news.faster = was.best > 0 && o.ticks < was.best;
    now.best = was.best === 0 ? o.ticks : Math.min(was.best, o.ticks);
    now.shots = was.shots === 0 ? o.shots : Math.min(was.shots, o.shots);
  }
  return { march: { ...m, [id]: now }, news };
}

const NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI", "XXII", "XXIII", "XXIV", "XXV", "XXVI", "XXVII", "XXVIII", "XXIX", "XXX"];
const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "twenty-one", "twenty-two", "twenty-three", "twenty-four", "twenty-five", "twenty-six", "twenty-seven", "twenty-eight", "twenty-nine", "thirty"];
/** A small number in words. */
export const inWords = (n: number): string => WORDS[n] ?? String(n);
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const numeral = (n: number): string => NUMERALS[n] ?? String(n);
