// The engines (phase 5, 5.1): machines of parts in the physics engine, which
// throw because of what they weigh and how they are wound, and need no powder.
// Here are their parts, what they throw and their times; sim engines.ts builds
// them and lets them go. They stand in the last of a castle's slots
// (arsenal.ts), on open ground. All measures in metres, kilograms, seconds and
// radians, in the machine's own frame: the foot of its axle on the ground at 0,
// y up, and it throws towards +z.

import { DPI } from "@keepfall/core";
import type { EngineKind } from "./weapons";

/**
 * The trebuchet. A box of stones on the short end of an arm falls, the long
 * end comes over, and a sling at its tip whips a great stone round after it.
 * What goes in the box says how far it can throw; when the sling is let go
 * says how much of that it does. Let go early the stone goes up and comes down
 * steep; late, it goes flat.
 */
export const TREBUCHET = {
  /** Its axle is this far before the middle of its slot. */
  fore: 0,
  /** The arm from its axle to the sling, and to the box; its mass; the axle's height. */
  long: 10,
  short: 2.5,
  arm: 5200,
  axle: 7,
  /** The sling's length, and how far the box's middle hangs under the arm's end. */
  sling: 8.5,
  hang: 1.8,
  /** How far under the level the long end is drawn down to be loaded. */
  back: (40 * DPI) / 180,
  /** What goes in the box: as little as is any use, and as much as it holds. */
  box: [37000, 70000] as readonly [number, number],
  stone: { radius: 0.56, mass: 2000 },
  /** Steps of its own small world to a tick of the match. */
  steps: 2,
  /** The best moment to let go: the stone is on its way up at this angle. */
  best: DPI / 4,
  /**
   * As the stone comes up over the machine the whole of it seems to hang: from here on until it is let go, the machine's own
   * time runs this many times slower than the match's. (The owner on the sketch, where it was the bare moment, a twentieth
   * of a second either way: "a little hard to aim".)
   */
  hangs: { from: (125 * DPI) / 180, slow: 3 },
  /** Nobody lets go: the sling slips off its pin here, flat and short. */
  slips: (14 * DPI) / 180,
  /** The earliest it can be let go: past upright, so what is let go too soon comes down behind the machine. */
  early: (105 * DPI) / 180,
  /** Ticks the arm swings on by itself once the stone has gone, before its crew take hold of it and wind it down again. */
  settle: 5 * 60,
  /** How hard the axle drags once the stone has gone, so that it comes to rest in that time (a share a second). */
  drag: 1.4,
  /** Seconds to fill the box to the brim. */
  fill: 2.6,
} as const;

/**
 * The catapult. An arm in a twisted rope, drawn down by a winch, with stones
 * lying loose in the cup at its end; let go, it flies up against a padded beam
 * and the stones go on without it. How far they spread is how they lay.
 */
export const CATAPULT = {
  /** Its axle is this far before the middle of its slot: so the whole of it stands on a tower's top. */
  fore: 1.5,
  /** The arm from the rope to the cup, its mass, and the rope's height. */
  arm: 3.4,
  mass: 160,
  axle: 1.1,
  /** The cup: how far past the arm's end its middle is, and its half width and length, and its rim. */
  cup: { out: 0.35, half: 0.5, rim: 0.36 },
  /** Where the beam stops it: this far up from lying back. */
  stop: (50 * DPI) / 180,
  /** The rope's pull, by how far it is wound (newton metres a radian), towards this far past the beam. */
  twist: [33000, 132000] as readonly [number, number],
  towards: (150 * DPI) / 180,
  stones: 18,
  stone: { radius: 0.135, mass: 28 },
  steps: 2,
  /** Ticks after the arm meets the beam at which the stones are on their own. */
  clear: 2,
  settle: 60,
  drag: 2,
  /** Seconds to wind it as far as it goes. */
  fill: 1.5,
} as const;

/**
 * A battle where the great stones are counted (a siege's `stones`): so many lie beside each trebuchet, and whatever comes to
 * rest on a castle's own bank is rolled to its engine, whoever threw it. What the stream has, it keeps. A crew with none left
 * digs one out of the field.
 */
export const HEAP = {
  /** Ticks a stone has lain still when they come for it. */
  roll: 150,
  /** Ticks to dig one up, once there is none beside the machine and none in the air. */
  dig: 30 * 60,
} as const;

/** What soft ground takes from an engine's stone that rolls on it, every second (m/s): the great ones sink in. (Without it, one rolled about the meadow for a minute.) */
export const TURF = 3;

/**
 * The meadow before a castle's gate, where its trebuchet stands: a man on his way to take a place at the machine comes up the
 * road to where companies form up and walks from there. Its middle is this far out from the castle's own, and it reaches so
 * far either way (m).
 */
export const MEADOW = { out: 44, halfX: 24, halfZ: 26 } as const;

/** The mass in a trebuchet's box for a charge of 0 to 1. */
export function boxOf(charge: number): number {
  const [lo, hi] = TREBUCHET.box, c = charge < 0 ? 0 : charge > 1 ? 1 : charge;
  return lo + (hi - lo) * c;
}

/** The pull of a catapult's rope for a charge of 0 to 1. */
export function twistOf(charge: number): number {
  const [lo, hi] = CATAPULT.twist, c = charge < 0 ? 0 : charge > 1 ? 1 : charge;
  return lo + (hi - lo) * c;
}

/** The ground an engine takes up, in its own frame (m): men go round it. */
export const ENGINE_GROUND: Record<EngineKind, { half: number; front: number; back: number }> = {
  trebuchet: { half: 2.4, front: 3.6, back: 5.2 },
  catapult: { half: 1.2, front: 2.9, back: 2.9 },
};
/** How far before the middle of its slot an engine's axle stands (m). */
export const foreOf = (kind: EngineKind): number => (kind === "trebuchet" ? TREBUCHET.fore : CATAPULT.fore);

/**
 * What each weight and each winding gives, measured on the machines themselves (a test holds them to it): how high and how far
 * along the stone leaves (m, in the machine's frame; a trebuchet's let go at its best moment, the middle of a catapult's
 * bucketful, over a few throws), how fast up and along (m/s), and how many ticks after the pin is pulled. Nine rows, from a charge of 0 to 1. For
 * whoever has to know beforehand: the scale beside the box, the line on the ground, the enemy's gunner.
 */
export const THROWS: Record<EngineKind, ReadonlyArray<readonly [y: number, z: number, vy: number, vz: number, ticks: number]>> = {
  trebuchet: [
    [20.33, -12.83, 15.87, 16.1, 203],
    [20.58, -12.55, 17.97, 18.06, 190],
    [20.85, -12.24, 19.73, 19.95, 180],
    [21.11, -11.93, 21.28, 21.76, 172],
    [21.28, -11.69, 22.99, 23.22, 164],
    [21.46, -11.44, 24.51, 24.68, 160],
    [21.63, -11.19, 25.89, 26.12, 156],
    [21.77, -10.98, 27.31, 27.41, 150],
    [21.91, -10.76, 28.58, 28.71, 148],
  ],
  catapult: [
    [4.66, -1.81, 6.87, 9.52, 33],
    [4.63, -1.81, 8.51, 11.85, 28],
    [4.76, -1.72, 10.12, 13.67, 24],
    [4.74, -1.72, 11.24, 14.93, 22],
    [4.74, -1.68, 12.58, 17.04, 20],
    [4.90, -1.53, 13.43, 18.03, 19],
    [4.91, -1.44, 13.92, 18.98, 18],
    [4.99, -1.43, 15.54, 20.53, 17],
    [4.92, -1.52, 16.40, 21.67, 16],
  ],
};
