// How far you are up the valley: which sieges are won, the seals each has
// earned and your best time. Kept in the browser; pure, so it is tested in
// Node. Nothing here feeds a match.

import { SIEGES } from "@keepfall/content";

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
  for (const s of SIEGES) out[s.id] = blank();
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
    for (const s of SIEGES) {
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

/** The road is open as far as the first siege not yet won. */
export function unlocked(m: March, id: string): boolean {
  for (const s of SIEGES) {
    if (s.id === id) return true;
    if (!m[s.id]?.won) return false;
  }
  return false;
}

/** The siege to fight next: the first not won, or the last once all are. */
export function nextSiege(m: March): string {
  return (SIEGES.find((s) => !m[s.id]?.won) ?? SIEGES[SIEGES.length - 1]).id;
}

export function sealsWon(m: March): number {
  return SIEGES.reduce((n, s) => n + (m[s.id]?.seals.filter(Boolean).length ?? 0), 0);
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

const NUMERALS = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
export const numeral = (n: number): string => NUMERALS[n] ?? String(n);
