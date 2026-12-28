// The pay roads and the hill (phase 5, 5.2 and 5.9), as data. A castle's gold
// comes by road: on a wagon behind two oxen, out of the hills, along its own
// bank of the stream, to its gate. What is on a wagon can be shot off the
// road, turned round and driven home by the other side, or guarded. Both
// castles' roads are on the same side of the valley, one across the stream from
// the other; on the other side, half way between the castles, stands a hill
// with a great gun on it, which is whoever's men have the hill.
// So the three roads mean three things, the same for both: one is the gold,
// yours and his; one is the great gun; the centre is his gate. Lines and
// ground: map.ts.
// Starting numbers for tuning: everything here is data.

import { DPI } from "@keepfall/core";
import type { RouteName } from "./map";

/** What a wagon carries. */
export const enum Load {
  /** Coin: chests and kegs of it. */
  Gold = 0,
  /** Powder for the magazine: it goes off with the wagon. */
  Powder = 1,
  /** Nothing: unloaded, on its way out. */
  None = 2,
}

export const PAY = {
  /** Gold the keep earns by itself every second where pay comes by road (MATCH.keepIncome where it does not). */
  keep: 2,
  /** One is at the bridge's end when a match begins; the next sets out so many ticks later, and then one every so many. */
  first: 60,
  every: 45 * 60,
  /** What one brings: gold, or on every so-manyth powder (charges for the magazine; what it has no room for is lost). */
  gold: 130,
  powderEvery: 4,
  powder: 40,
  /** What the other side gets for a wagon it brings home, and for one it breaks (gold): rather nobody's than theirs. */
  robbed: 130,
  broken: 25,
  /**
   * A wagon does not set out while enemy soldiers stand within `clear` m of its road or before its gate: it waits in the hills.
   * No more than `wait` of them do (the next is not sent), and they come in one behind the other, `gap` ticks apart.
   */
  clear: 9,
  wait: 3,
  gap: 7 * 60,
  /** Metres a second: loaded, driven off by the other side, and empty. */
  speed: 1.4,
  driven: 1.3,
  empty: 2.1,
  /** Soldiers see an enemy's wagon this far off (m), and have hold of it this near. */
  sight: 15,
  hold: 2.4,
  /** So many of them, with none of the other side as near as `free` m, turn it round in so many ticks. */
  hands: 2,
  free: 5,
  turn: 3 * 60,
  /** As many as this go home with it. */
  escort: 6,
  /** With nobody left beside it, the oxen turn for home by themselves after so many ticks: they know the way. */
  alone: 12 * 60,
  /** Ticks to unload it at the gate: its chest goes up the wall on a rope. */
  unload: 3 * 60,
  /** How fast it comes to its speed and to a stand (m/s a tick). */
  ease: 0.03,
  /** Men keep this far (m) from its middle, along its length. */
  berth: 1.5,
} as const;

/** The wagon as a body: metres and kilograms. */
export const WAGON = {
  /** Half the bed's width and length, where its floor is, and how high its sides stand over that. */
  half: 0.62,
  long: 1.35,
  floor: 0.72,
  sides: 0.45,
  /** Its wheels: radius, half the track, how far before and behind the middle, half their thickness. */
  wheel: 0.56,
  track: 0.8,
  axle: 0.86,
  tread: 0.06,
  /** Bed and wheels, and what is on it. */
  mass: 520,
  load: 420,
  /** The oxen walk this far before its middle, this far apart. */
  oxen: 3.1,
  yoke: 0.55,
} as const;

/** What happens to a wagon that is hit, near or square. */
export const WAGON_HITS = {
  /** A shot that strikes it as fast as this, with this much behind it (kg m/s), breaks it up: a ball does, a pellet of canister does not. A stone falling on it: this fast. */
  speed: 10,
  push: 150,
  stone: 5,
  /** A burst within this share of its radius of the wagon breaks it up. Further out it is thrown, as fast (m/s) as a man would be at the same place, times this: whether it goes over is up to the physics. */
  smash: 0.8,
  throw: 0.52,
  /** Ticks it must lie still before anybody looks how it lies, and as many at most; on its wheels (the cosine of its lean) it is put back on the road and goes on. */
  still: 40,
  lie: 8 * 60,
  upright: 0.8,
  /** How much of a ball's speed is left when it has gone through one, and how much of it the pieces take. */
  through: 0.72,
  share: 0.16,
  /** What powder does when the wagon under it breaks: a burst this size (KEG.burst's, with these in place of its own). */
  powder: { radius: 4.6, crater: 2.6, depth: 0.9, knock: 7.5 },
  /** The oxen are never hurt (it is a rule). They bolt: so fast (m/s), for so long (ticks). */
  bolt: 5.2,
  run: 9 * 60,
  /** Pieces lie where they came to rest: put to rest after so many ticks at the latest, the wreck gone after so many, and no more wrecks than this. */
  rest: 10 * 60,
  gone: 90 * 60,
  wrecks: 5,
} as const;

/** The pieces a wagon breaks into. The page draws each of them (render/wagons.ts), so their sizes are the bodies'. */
export const enum WagonBit {
  Plank = 0,
  Side = 1,
  Wheel = 2,
  Pole = 3,
  Chest = 4,
  Keg = 5,
}

export interface WagonBitDef {
  kind: WagonBit;
  /** Half extents (m); a wheel's and a keg's are its radius and half its length along x. */
  hx: number;
  hy: number;
  hz: number;
  mass: number;
  /** Where it is on the wagon: x to its left, y over the ground, z forwards. */
  at: readonly [number, number, number];
}

const W = WAGON;
const plank = (x: number): WagonBitDef => ({ kind: WagonBit.Plank, hx: W.half / 2, hy: 0.04, hz: W.long, mass: 60, at: [x, W.floor, 0] });
const side = (s: number): WagonBitDef => ({ kind: WagonBit.Side, hx: 0.035, hy: W.sides / 2, hz: W.long, mass: 35, at: [s * W.half, W.floor + 0.05 + W.sides / 2, 0] });
const wheel = (x: number, z: number): WagonBitDef => ({ kind: WagonBit.Wheel, hx: W.tread, hy: W.wheel, hz: W.wheel, mass: 45, at: [x * W.track, W.wheel, z * W.axle] });
const pole: WagonBitDef = { kind: WagonBit.Pole, hx: 0.05, hy: 0.05, hz: 1.1, mass: 25, at: [0, 0.62, W.long + 1.1] };
const chest = (z: number): WagonBitDef => ({ kind: WagonBit.Chest, hx: 0.36, hy: 0.24, hz: 0.25, mass: 110, at: [0, W.floor + 0.3, z] });
const keg = (x: number, z: number, y = 0): WagonBitDef => ({ kind: WagonBit.Keg, hx: 0.32, hy: 0.22, hz: 0.22, mass: 70, at: [x, W.floor + 0.28 + y, z] });

/** The frame every wagon breaks into, and what lies on it by its load. In the order their bodies are made. */
export const WAGON_FRAME: readonly WagonBitDef[] = [plank(-W.half / 2), plank(W.half / 2), side(1), side(-1), wheel(1, 1), wheel(-1, 1), wheel(1, -1), wheel(-1, -1), pole];
export const WAGON_LOAD: readonly (readonly WagonBitDef[])[] = [
  // Coin.
  [chest(0.75), keg(0, 0.05), keg(0, -0.5), keg(0, -1.02)],
  // Powder goes off with it: nothing of it is left to roll.
  [],
  [],
];

/** Both castles' pay comes in on the same side of the valley, each on its own bank, and the hill is on the other (5.9). (The road's name is the player's: left is his left.) */
export const PAY_ROAD: RouteName = "left";
export const HILL_ROAD: RouteName = "right";

/**
 * The men on the hill (5.9). Whoever comes by the foot of it goes up: a whole company while it is not theirs, as many as are
 * missing while it is. Whose men stand up there alone for a while have it, and the great gun with it.
 */
export const HILL_MEN = {
  /** So many of a side stay on it once it is theirs: two serve the gun and the rest keep them company. */
  men: 8,
  crew: 2,
  /** So many of a side at the most go up to take it. */
  raid: 12,
  /** Men are told off for it as they come this near the foot of a way up (m). */
  call: 12,
  /** Where they stand, from the middle: across the way the gun points, and along it (the gun looks straight down the other side's way up). The first two are the crew. */
  posts: [[-1.5, -2.8], [1.5, -2.8], [-2.5, 3], [2.5, 3], [-3.3, 0.2], [3.3, 0.2], [-3.4, 1.7], [3.4, 1.7]] as ReadonlyArray<readonly [number, number]>,
  /** They are on the hill within this far of its middle (m), and as high as this share of it. */
  on: 6.5,
  high: 0.7,
  /** Ticks they must stand there alone to have it. */
  take: 8 * 60,
  /** Whoever comes up at men who wait for him on top has the slope against him: his blows find them so much less often than they would on the level. */
  uphill: 0.65,
  /** Up there behind the baskets a burst reaches them only this share as far as it would in the open: a shell on the top clears it, one on the slope takes those on that side. */
  cover: 0.5,
  /** How far the crew look for a fight, and the others (m). */
  near: 3.4,
  far: 7.5,
  /** Which way the gun points at rest: from the hill straight at the middle of the enemy's castle (rad; a test holds it to that), how far it turns either way, and its trunnions over the ground (m). */
  yaw: 0.7217,
  yawLimit: 0.5,
  y: 1.7,
  /**
   * December 28: from up there they see the wind on the grass all the way across, and call it. While a castle's men have the
   * hill, so much of the wind is read for its flat guns (1: all of it): the marks of your sight lean with it, and an AI
   * gunner holds off for it.
   */
  lookout: 1,
} as const;

/** The great gun on the hill (5.9; WEAPONS.bombard): it is whoever's men have the hill, turned to face the other side. */
export const GREAT_GUN = {
  /** Ticks from having the hill to the first shot: they turn it round and load it. */
  turn: 20 * 60,
  /** Loaded so long with nobody to lay it, its crew fire it themselves: at the keep, and so wide of its middle (m). */
  own: 12 * 60,
  err: 5.5,
  /** ... at this height on it (m). */
  at: 9,
} as const;

/** The yaw at rest of a castle's gun on the hill: straight at the other castle. */
export function hillYaw(castle: number): number {
  return castle === 1 ? HILL_MEN.yaw : DPI - HILL_MEN.yaw;
}
