// Today's siege on this browser: what you did each day, the week behind you,
// and the line you can send somebody. The siege itself comes from the date
// (content daily.ts). Pure but for the store it is given, so it is tested in
// Node.

import type { MarchSiege } from "@keepfall/content";
import type { Outcome, Store } from "./progress";

export const DAILY_KEY = "keepfall.daily";
/** Days kept. */
const KEPT = 60;

export interface DayRecord {
  won: boolean;
  /** The best of the day: fewest shots, then the quickest. */
  shots: number;
  ticks: number;
  tries: number;
  seals: [boolean, boolean, boolean];
}
export type Days = Record<string, DayRecord>;

const whole = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function loadDays(store: Store | null): Days {
  const out: Days = {};
  try {
    const o = JSON.parse(store?.getItem(DAILY_KEY) ?? "{}") as Record<string, Partial<DayRecord>>;
    for (const k in o) {
      const r = o[k];
      if (!/^\d+$/.test(k) || !r || typeof r !== "object") continue;
      const s = Array.isArray(r.seals) ? r.seals : [];
      out[k] = { won: r.won === true, shots: whole(r.shots), ticks: whole(r.ticks), tries: whole(r.tries), seals: [s[0] === true, s[1] === true, s[2] === true] };
    }
  } catch {
    // junk or a blocked store: a clean book
  }
  return out;
}

export function saveDays(store: Store | null, days: Days) {
  try {
    store?.setItem(DAILY_KEY, JSON.stringify(days));
  } catch {
    // kept for the visit
  }
}

export interface DayNews {
  /** The day's best was beaten (or set). */
  best: boolean;
  fresh: [boolean, boolean, boolean];
}

export function recordDay(days: Days, day: number, o: Outcome): { days: Days; news: DayNews } {
  const was = days[day] ?? { won: false, shots: 0, ticks: 0, tries: 0, seals: [false, false, false] };
  const now: DayRecord = { ...was, tries: was.tries + 1, seals: [...was.seals] };
  const news: DayNews = { best: false, fresh: [false, false, false] };
  if (o.won) {
    now.won = true;
    for (const k of [0, 1, 2] as const) {
      if (o.honours[k] !== 1) continue;
      news.fresh[k] = !was.seals[k];
      now.seals[k] = true;
    }
    if (!was.won || o.shots < was.shots || (o.shots === was.shots && o.ticks < was.ticks)) {
      news.best = true;
      now.shots = o.shots;
      now.ticks = o.ticks;
    }
  }
  const out: Days = { ...days, [day]: now };
  for (const k of Object.keys(out).map(Number).sort((a, b) => a - b).slice(0, -KEPT)) delete out[k];
  return { days: out, news };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A day's number as people say it: "22 December". */
export function dateWords(day: number): string {
  const d = new Date(day * 86_400_000);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

const clock = (ticks: number) => `${Math.floor(ticks / 3600)}:${String(Math.floor(ticks / 60) % 60).padStart(2, "0")}`;
const shotsWord = (n: number) => `${n} ${n === 1 ? "shot" : "shots"}`;

const COUNT = ["No", "One", "Two", "Three", "Four", "Five"];
/** The day in a few words, for the title page. */
export function dayLine(s: MarchSiege): string {
  const g = s.rules.goal;
  const what = g.kind === "magazine" ? "A magazine" : g.kind === "towers" ? `${COUNT[g.count] ?? g.count} towers` : g.kind === "guns" ? `${COUNT[g.count] ?? g.count} guns` : "A keep";
  return `${what}, in the fewest shots`;
}

/** What to send a friend. */
export function shareLine(s: MarchSiege, day: number, r: DayRecord): string {
  return `Keepfall, ${dateWords(day)}. ${s.order}: ${shotsWord(r.shots)}, ${clock(r.ticks)}.`;
}
/** The day's best in a few words, or how it stands. */
export function bestLine(r: DayRecord | undefined): string {
  if (!r?.tries) return "Not fought yet";
  if (!r.won) return `${r.tries === 1 ? "One try" : `${r.tries} tries`}, not taken yet`;
  return `Your best: ${shotsWord(r.shots)}, ${clock(r.ticks)}`;
}

/** The seven days up to this one: the day of the month and the shots it took you (null: not taken). */
export function week(days: Days, today: number): Array<{ date: number; shots: number | null; today: boolean }> {
  return Array.from({ length: 7 }, (_, k) => {
    const day = today - 6 + k, r = days[day];
    return { date: new Date(day * 86_400_000).getUTCDate(), shots: r?.won ? r.shots : null, today: k === 6 };
  });
}
