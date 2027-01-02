// The elements (phase 3 milestone 3.7), as data: what burns and how fast, how
// the wind carries a fire, what puts it out, which rounds a gun has, and how a
// round shot skips along hard ground. A few rules that multiply into stories
// nobody scripted. The sim (fire.ts, sandbox.ts) runs them.
//
// Heat, blaze and fuel are whole numbers, stepped four times a second.
// Starting numbers for tuning: everything here is data (docs/phase-3/07-elements.md).

import type { Stone } from "./castle";
import type { BuildingKind } from "./buildings";
import type { WeaponKind } from "./weapons";

/** What a piece of timber is to a fire. A keep's floor boards and a gate's leaves are thick oak: slow to catch, slow to burn. */
export type Tinder = "wood" | "plaster" | "roof" | "storey" | "gate";

/** What a piece is to a fire, or null if it does not burn (stone, iron, a banner). */
export function tinder(s: Pick<Stone, "part" | "material" | "look">): Tinder | null {
  // (5.3: in a keep of logs the floors are no safer than the walls.)
  if (s.part === "storey") return s.look === "log" ? "wood" : "storey";
  if (s.part === "gate") return "gate";
  return s.material === "wood" || s.material === "plaster" || s.material === "roof" ? s.material : null;
}

export const FIRE = {
  /** Ticks between the fire's steps: four a second. */
  every: 15,
  /** The heat a piece gathers before it lights, by what it is. */
  limit: { wood: 1000, plaster: 2000, roof: 800, storey: 2600, gate: 1600 } as Record<Tinder, number>,
  /**
   * Heat a piece at full blaze gives a piece it touches each step; across a gap (m) it gives `gap` of that at most, falling
   * to nothing at `reach`. Of several burning pieces round it the hottest counts whole, the others at `more` of what they give.
   */
  give: 30,
  gap: 0.6,
  reach: 2.2,
  more: 0.15,
  /** Fire climbs: this much more to timber above it, and this share to timber below. */
  up: 1.6,
  down: 0.35,
  /** The wind: this much more (or less) for every metre a second it blows towards the timber (or away), within these. */
  wind: 0.2,
  windMin: 0.15,
  windMax: 2.8,
  /** In the rain timber gathers this share of the heat it would. */
  rain: 0.5,
  /** Timber that is warm but not alight loses this much heat a step. */
  cool: 5,
  /** How hard a piece burns, 0 to 100: what a spark starts it at, and what it gains a step until it is ablaze. */
  spark: 25,
  grow: 3,
  /** Steps a piece burns before it is ash: `fuel` and `perM3` for every cubic metre, `most` at the most (20 to 40 s). */
  fuel: 80,
  perM3: 48,
  most: 160,
  /** A man this near a piece that burns at `hurts` or more goes down (m, from his middle). */
  hurts: 30,
  touch: 0.42,
  /** Waves stand this far (m) off a burning gate, and step back from it while nearer than `backOff`. */
  standOff: 5.5,
  backOff: 3.5,
  /** Timber round a powder burst, within this share of its reach, catches with this chance in 100: a shell's, and a keg's or a magazine's. Never a keep's floors or the mast on its roof, nor a bridge. */
  burstReach: 0.5,
  burstChance: 33,
  kegChance: 66,
  /** The timber of a magazine burning this hard for this many steps sets off what is in it. */
  magazine: 60,
  magazineSteps: 16,

  /** Hot shot: how hard it lights the timber it strikes, and the timber within `near` m of where it strikes or stops. It breaks timber only a little: it lodges in it. */
  shot: { blaze: 50, near: 0.9, spark: 20, blast: 0.3 },
  /** Fire shell: timber within `reach` m of its burst is lit (a keep's floors only within `near`); burning pitch lies about for a while; men within `men` m go down. */
  shell: { reach: 3, near: 1.5, blaze: 40, spark: 25, men: 2.6, pitch: 6, spread: 2.6, seconds: 12 },
  /** Burning pitch, and a hot ball lying in the grass: how hard it burns, how far (m) it warms timber, and how near (m) a man may come. A ball is hot for `ball` seconds. */
  pitch: { blaze: 70, reach: 1.7, men: 0.85, ball: 8 },

  /**
   * Water. A mason throws a bucket every `every` ticks from within `from` m along the ground; it takes `water` off a piece's
   * blaze, less by `perM` for every metre over `low` it has to climb, and never less than `least`. To a keep's floors the
   * buckets go up by hand, inside, from its door: `keep` a bucket. A piece just thrown at burns no harder for `damp` steps.
   * 5.5: where the timber hangs full of hides and lines (Stone.slow) a bucket is hoisted to any height, and brings `lines`.
   */
  bucket: { every: 140, from: 4.6, near: 2.4, water: 46, low: 3, perM: 4.5, least: 18, keep: 20, damp: 4, lines: 44 },
  /** A doused piece is wet: it takes this much more heat before it lights again. */
  wet: 900,
} as const;

/** Steps a piece burns before it is ash. */
export function fuelOf(s: Pick<Stone, "hx" | "hy" | "hz">): number {
  return Math.min(FIRE.most, Math.round(FIRE.fuel + FIRE.perM3 * s.hx * s.hy * s.hz * 8));
}

/** Water a bucket brings to a height (m above the ground). */
export function bucketAt(y: number): number {
  const B = FIRE.bucket;
  return Math.max(B.least, Math.round(B.water - B.perM * Math.max(0, y - B.low)));
}

// ---------------------------------------------------------------------------
// Smoke

/** The cells smoke lies in: the valley and both castles, 4 m a side (VALLEY_GRID's ground, rounded up). */
export const SMOKE_GRID = { x0: -96, z0: -208, cell: 4, nx: 48, nz: 67 } as const;

/**
 * Smoke lies over the field in cells: how thick it is in each, 0 to 255. Every gun that fires and every burst leaves a
 * little, whatever burns near the ground feeds it as long as it burns, a tower that comes down raises a bank of dust, and
 * a smoke shell makes a wall of it. The wind carries it, it spreads, it thins. The rules and the page read the same numbers: what is hidden from you is hidden from
 * a crew, and a tier of quality changes only how it looks.
 */
export const SMOKE = {
  /** Ticks between its steps: six a second. */
  every: 10,
  /** The share of it that is gone each step (half of it in 11 s; twice as fast in the rain), and the share of the wind's speed it goes at. */
  thin: 0.0105,
  drift: 0.7,
  /** The share of a cell's smoke that goes to its neighbours along each axis every step, wind or no wind. */
  spread: 0.012,
  /** It lies whole up to the first of these heights (m over the ground) and is gone at the second. */
  top: [4.5, 9] as [number, number],
  /** Thin smoke hides next to nothing: of a thickness t it is t * t / (t + this) that counts. */
  veil: 40,
  /** What counts of it, times the metres of it a look goes through, from which nothing is seen: about 8 m at 150. */
  blind: 950,
  /** What a gun leaves before its muzzle, and what a burst leaves (a shell's: a wider one more, by its radius, `most` at the most), once. */
  muzzle: { longGun: 34, mortar: 38, chainShot: 30, swivel: 14, trebuchet: 0, catapult: 0, giant: 0, bombard: 80, springald: 0, harpoon: 0 } as Record<WeaponKind, number>,
  burst: 60,
  most: 200,
  /** Stone that comes down with a tower or a keep and goes to dust: so much a cubic metre, and how dark it is (0 pale, 1 soot). */
  dust: 24,
  dusk: 0.22,
  /** What a piece at full blaze gives a step, if it burns lower than `low` m over the ground (none from twice that). */
  fire: 1.7,
  low: 7,
  /** A smoke shell: how long its pot burns, how far round it (m) it makes smoke, how much a step at the middle, and how long it takes to die down. */
  shell: { seconds: 28, reach: 11, give: 45, dying: 6 },
} as const;

// ---------------------------------------------------------------------------
// Rounds

/** Which of its rounds a gun fires (the fire input's `round`): 0 its ordinary one, 1 or 2 the others it has (ROUNDS, in order). */
export type Round = 0 | 1 | 2;

export interface RoundDef {
  name: string;
  /** What it is good for, in a few words. */
  blurb: string;
  /** The building of the castle's that must be working for it. */
  needs: BuildingKind;
  /** Charges and ticks of reload it takes on top of the ordinary round's (less than nothing: it takes fewer). */
  powder: number;
  reload: number;
}

/**
 * The other rounds of the guns that have any: the long gun's shot heated in a Foundry's furnace; the mortar's shell filled
 * with pitch at a Powder Mill, and one filled with wet straw and saltpetre.
 */
export const ROUNDS: Partial<Record<WeaponKind, readonly RoundDef[]>> = {
  longGun: [{ name: "Hot shot", blurb: "Red from the furnace: it lodges in timber and lights it", needs: "foundry", powder: 2, reload: 120 }],
  mortar: [
    { name: "Fire shell", blurb: "Pitch and tow: it breaks no stone and lights what burns", needs: "mill", powder: 0, reload: 0 },
    { name: "Smoke shell", blurb: "Wet straw and saltpetre: no gun lays on what it cannot see", needs: "mill", powder: -4, reload: -5 * 60 },
  ],
};

/** A gun's other round by its number (1 or 2), or undefined: its ordinary one, or one it does not have. */
export function roundDef(weapon: WeaponKind, round: number): RoundDef | undefined {
  return round > 0 ? ROUNDS[weapon]?.[round - 1] : undefined;
}

// ---------------------------------------------------------------------------
// Hard ground

/**
 * A round shot that meets the ground lying low does not stop: it skips. On the
 * valley's hard turf it leaves at a share of the angle it came in at, keeping
 * most of its speed; water it skips once, losing half.
 */
export const SKIP = {
  /** The most it may come in at (rad, 12 degrees), and the least speed (m/s) it still skips at. */
  angle: 0.2094,
  minSpeed: 22,
  /** Speed kept, and the share of the angle it leaves at. */
  keep: 0.7,
  lift: 0.52,
  /** Times it may skip on ground, and on water, with what it keeps there. */
  times: 3,
  waterTimes: 1,
  waterKeep: 0.5,
  /** The share of its speed a round shot keeps through a man (a skipping one goes through a column). */
  throughMan: 0.74,
} as const;
