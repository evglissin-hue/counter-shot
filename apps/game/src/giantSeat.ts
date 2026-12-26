// Riding a giant (phase 5, 5.4): what the page works out for whoever sits up there. How far he throws by how hard he is
// asked to, which of the giants he is, and where to look out from. Pure: no page and no picture, so Node can test it.

import { GIANT_RIDE, GIANT_THROW, isGiant, Limb, WEAPONS } from "@keepfall/content";
import { GIANT_STRIDE, GiantMode, GiantPhase } from "@keepfall/sim";

/** Seconds from the least to the most of his strength while the button is held, and as long back again. */
export const WIND_SECONDS = 1.8;

const G = 9.81, W = WEAPONS.giant;
/** How far from him a boulder comes down (m) that he throws so hard (0 to 1), onto ground as high as what he stands on. */
export function throwsTo(charge: number): number {
  const v = W.minSpeed + (W.speed - W.minSpeed) * charge, up = v * Math.sin(GIANT_RIDE.loft), on = v * Math.cos(GIANT_RIDE.loft);
  return (on * (up + Math.sqrt(up * up + 2 * G * GIANT_THROW.from[1]))) / G + GIANT_THROW.from[2];
}
/** The nearest and the farthest he throws (m). */
export const THROWS = { near: throwsTo(0), far: throwsTo(1) };
/** How hard he has to be asked (0 to 1) for this far (m), and how far that is: the needle runs evenly over the distances. */
export function askFor(n: number): { charge: number; range: number } {
  const range = THROWS.near + (THROWS.far - THROWS.near) * Math.min(1, Math.max(0, n));
  let a = 0, b = 1;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (throwsTo(m) < range) a = m;
    else b = m;
  }
  return { charge: (a + b) / 2, range };
}

/** The giant a side's captain sits on, or could (his row in the frame's list; -1: there is none). The match picks the same one: the one that is ridden, else the first on his way. */
export function mountOf(rows: Float32Array, count: number, me: number): number {
  let first = -1;
  for (let i = 0; i < count; i++) {
    const o = i * GIANT_STRIDE;
    if (rows[o + 1] !== me || rows[o + 2] >= GiantMode.Dead || rows[o + 4] !== GiantPhase.Way) continue;
    if (rows[o + 5]) return o;
    if (first < 0) first = o;
  }
  return first;
}

/** Where a part of him is. */
export const partOf = (rows: Float32Array, o: number, part: Limb): [number, number, number] => [rows[o + 8 + part * 7], rows[o + 9 + part * 7], rows[o + 10 + part * 7]];

/**
 * Where to look out from: behind his left shoulder and a little over it, so that his head, the hand he throws with and what he
 * is to hit are all in the picture; `out` metres off along the bearing (the ground there at `gy`).
 */
export function overShoulder(chest: readonly [number, number, number], yaw: number, out: number, gy: number): { x: number; y: number; z: number; tx: number; ty: number; tz: number } {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), back = 8.2, side = 3.4;
  return { x: chest[0] - fx * back + fz * side, y: chest[1] + 5.2, z: chest[2] - fz * back - fx * side, tx: chest[0] + fx * out, ty: gy + 2, tz: chest[2] + fz * out };
}

export { isGiant };
