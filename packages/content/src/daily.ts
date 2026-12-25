// Today's siege: one a day, drawn from the date, so everyone who plays that day
// meets the same castle in the same wind and the same light, and nobody has to
// send it to anybody. The fewest shots win. It is a siege like any on the march
// (march.ts), so it replays from its log; its id carries the day ("daily:20809").
// Plain whole-number arithmetic only: the same on every machine.

import type { MarchSiege, Ruin, SiegeRules, SiegeShows } from "./march";
import type { WeaponKind } from "./weapons";

const LORDS: Array<[string, string]> = [
  ["Sir Odo Fennel", "who owes everyone"],
  ["The Abbess of Low Marsh", "keeper of geese"],
  ["Captain Brill", "retired, twice"],
  ["Old Mother Tarn", "who was here first"],
  ["Lord Ambrose Pike", "collector of gates"],
  ["The Cobbler of Wend", "a self made man"],
  ["Lady Sorrel", "who is not at home"],
  ["Big Harry and Small Harry", "joint owners"],
  ["The Tithe Office", "closed on Tuesdays"],
  ["Baron Umber", "between castles"],
  ["Cousin Perrin", "of the other side"],
  ["The Guild of Bells", "who start at five"],
  ["Master Quill", "who has it in writing"],
  ["Dame Hester Cole", "who warned you"],
];
const CLOTHS = [0x8aa03c, 0x2f74c0, 0x8650b8, 0x1f9488, 0xe3b32e, 0x2e8a52, 0xe07a24, 0xd6d9e0];
const STONES = [0xffffff, 0xdfe0c8, 0xb9bcc8, 0xf6d9c8, 0xffe6b8, 0xc9c4d2];
const LIGHTS = ["dawn", "noon", "harvest", "rain", "gold", "dusk", "night", "winter"];

export type DailyKind = "towers" | "magazine" | "guns" | "keep";
/** The four sorts of day, in turn. */
export const DAILY_KINDS: readonly DailyKind[] = ["magazine", "towers", "guns", "keep"];

/** Shots for the first seal and for the second, and seconds for the third (phase 5: a few more shots, since the guns are laid by eye). */
export const DAILY_PAR: Record<DailyKind, { good: number; fine: number; time: number }> = {
  magazine: { good: 8, fine: 4, time: 120 },
  towers: { good: 13, fine: 8, time: 150 },
  guns: { good: 11, fine: 7, time: 150 },
  keep: { good: 20, fine: 14, time: 180 },
};

const NUMBER = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty", "twenty-one", "twenty-two", "twenty-three", "twenty-four", "twenty-five"];
const words = (n: number) => (NUMBER[n] ? NUMBER[n][0].toUpperCase() + NUMBER[n].slice(1) : String(n));

/** A small generator for one day: whole numbers below n. */
function drawer(day: number): (n: number) => number {
  let s = Math.imul(day | 0, 0x9e3779b1) ^ 0x5bd1e995;
  return (n) => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) % n) | 0;
  };
}

export const dailyId = (day: number) => `daily:${day}`;
/** The day in a siege's id, or null if it is not a day's siege. */
export function dailyDay(id: string): number | null {
  const m = /^daily:(\d{1,7})$/.exec(id);
  return m ? Number(m[1]) : null;
}
/** A calendar day (as the player's own clock has it) as a number: days since 1970. */
export function dayNumber(year: number, month: number, date: number): number {
  // Years counted from March, so a leap day is the last of its year; 400 years are 146,097 days.
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (month > 2 ? month - 3 : month + 9) + 2) / 5) + date - 1;
  return era * 146_097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719_468;
}

export function dailySiege(day: number): MarchSiege {
  const r = drawer(day);
  const kind = DAILY_KINDS[((day % 4) + 4) % 4];
  const [name, style] = LORDS[r(LORDS.length)];
  const par = DAILY_PAR[kind];
  const guns: SiegeRules["guns"] = [[null, null, null, null, null, null, null, null], [null, null, null, null, null, null, null, null]];
  const mine = guns[1], theirs = guns[0];
  const ruins: Ruin[] = [];
  let magazine = 5;
  let goal: SiegeRules["goal"], order: string, brief: string, ride = 0;
  const shows: SiegeShows = { rack: true, army: false, build: false, powder: false, volley: false, eye: false, works: false, rounds: false };
  const wall = (side: "front" | "left" | "right" | "back", top: number, from: number, to: number) => ruins.push({ castle: 0, wall: side, top, rough: 1.6 + r(8) / 10, seed: 1 + r(900), from, to });
  if (kind === "magazine") {
    // Somewhere else every time, and nothing between you and it but the wall.
    magazine = 2 + r(6);
    mine[1] = "mortar";
    ride = 1;
    shows.rack = false;
    goal = { kind: "magazine" };
    order = "Blow up the powder magazine";
    brief = `${name} has moved the powder again and will not say where. Drop a shell in the yard, see where it falls, and work outwards.`;
    if (r(2)) wall(r(2) ? "left" : "right", 3 + r(4), 0.3, 0.9);
  } else if (kind === "towers") {
    const gone = (1 + r(4)) as 1 | 2 | 3 | 4;
    ruins.push({ castle: 0, tower: gone, top: 4 + r(5), rough: 2 + r(10) / 10, seed: 1 + r(900) });
    mine[0] = "longGun";
    mine[1] = "mortar";
    shows.eye = true;
    goal = { kind: "towers", count: 3 };
    order = "Bring down the three towers left";
    brief = `One of the towers fell down by itself in the spring. ${name} says the other three are quite sound. Find out.`;
  } else if (kind === "guns") {
    // Three or four of their guns, never the same ones, and not a man who can fire them.
    const places: Array<[number, WeaponKind]> = [[0, "longGun"], [1, "mortar"], [2, "chainShot"], [3, "swivel"], [4, "longGun"], [5, "chainShot"], [6, "longGun"]];
    const n = 3 + r(2);
    for (let k = 0; k < n; k++) {
      const [slot, w] = places.splice(r(places.length), 1)[0];
      theirs[slot] = w;
    }
    mine[0] = "longGun";
    mine[1] = "mortar";
    mine[4] = "longGun";
    shows.volley = true;
    goal = { kind: "guns", count: n };
    order = `Silence all ${NUMBER[n]} guns`;
    brief = `${name} has ${NUMBER[n]} guns and no powder before Thursday. It would be a pity to wait until Thursday.`;
  } else {
    // Two mortars and his roof: three floors, one under the other.
    mine[1] = "mortar";
    mine[7] = "mortar";
    ride = 1;
    if (r(2)) wall(r(2) ? "left" : "right", 3 + r(4), 0.2, 0.8);
    goal = { kind: "keep" };
    order = "Drop the keep, floor by floor";
    brief = `Two mortars today, and nothing else. ${name} lives under three good oak floors, one above the other. Start with the roof.`;
  }
  return {
    id: dailyId(day),
    n: 0,
    name: "Today's siege",
    lord: { name, style, cloth: CLOTHS[r(CLOTHS.length)], stone: STONES[r(STONES.length)] },
    mood: LIGHTS[r(LIGHTS.length)],
    brief,
    order,
    toy: "",
    won: "That will do for today.",
    honours: [`${words(par.good)} shots or fewer`, `${words(par.fine)} shots or fewer`, par.time % 60 ? `Done in ${NUMBER[Math.floor(par.time / 60)]} and a half minutes` : `Done in ${NUMBER[par.time / 60]} minutes`],
    ai: null,
    rules: {
      goal,
      honours: [{ kind: "shots", max: par.good }, { kind: "shots", max: par.fine }, { kind: "time", max: par.time }],
      guns,
      buildings: [[{ plot: magazine === 0 ? 1 : 0, kind: "barracks" }, { plot: magazine, kind: "magazine" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [Math.min(4, 4 + r(7)), 4],
      masons: [false, false],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins,
    },
    shows,
    ride,
  };
}
