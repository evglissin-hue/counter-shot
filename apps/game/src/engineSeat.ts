// Riding an engine (phase 5, 5.1): what the page works out for whoever stands beside a trebuchet or a catapult. The scale
// (how far each weight throws), the second press (the way the stone is going now), and where to stand to see it all. Pure:
// no page and no picture, so Node can test it.

import { CATAPULT, DIST, foreOf, isEngine, TREBUCHET, type Emplacement, type EngineKind } from "@keepfall/content";
import { aimDir, chargeOver, ENGINE_STRIDE, EnginePhase, throwRange } from "@keepfall/sim";

/** Seconds the box takes to fill (or the rope to wind) from the least to the most, and as long back again. */
export const FILL_SECONDS: Record<EngineKind, number> = { trebuchet: TREBUCHET.fill, catapult: CATAPULT.fill };

export interface Scale {
  near: number;
  far: number;
}
const scales = new Map<string, Scale>();
/** The nearest and the farthest an engine throws, onto the ground of the field (`floor`: what it stands on). */
export function scaleOf(e: Emplacement, floor: number): Scale {
  const key = `${e.weapon}/${floor.toFixed(1)}`;
  let s = scales.get(key);
  if (!s) scales.set(key, (s = { near: throwRange(e, 0, floor).far, far: throwRange(e, 1, floor).far }));
  return s;
}

/** The weight (0..1) and the distance the needle stands for: the scale beside it is in metres, evenly spaced. */
export function layOf(e: Emplacement, floor: number, n: number): { charge: number; range: number } {
  const s = scaleOf(e, floor), range = s.near + (s.far - s.near) * Math.min(1, Math.max(0, n));
  return { charge: chargeOver(e, range, floor), range };
}

/** What an engine is doing at the page's clock: its row in the timeline's list, or null. */
export function engineRow(engines: Float32Array, count: number, id: number): number {
  for (let k = 0; k < count; k++) if (engines[k * ENGINE_STRIDE] === id) return k * ENGINE_STRIDE;
  return -1;
}

export interface SwingNow {
  /** The pin is out and the stone is still in the sling. */
  on: boolean;
  /** The way the stone is going (rad above the level, past upright when it still goes back); NaN before it has one. */
  way: number;
  speed: number;
}

/** A trebuchet's swing as it is drawn now. */
export function swingNow(engines: Float32Array, row: number): SwingNow {
  if (row < 0 || engines[row + 1] !== EnginePhase.Throw || !engines[row + 9]) return { on: false, way: NaN, speed: 0 };
  const vy = engines[row + 10], vz = engines[row + 11], speed = Math.hypot(vy, vz);
  // It swings round from backwards along the ground, up behind and over: the angle only ever falls.
  let way = speed > 6 ? Math.atan2(vy, vz) : NaN;
  if (way < -1) way += 2 * Math.PI;
  return { on: true, way, speed };
}

/** Where to stand beside an engine, and what to look at, `out` metres off along its bearing (the ground there at `gy`). `up` (0..1): the arm is coming over: step back and look up. */
export function besideEngine(e: Emplacement, yaw: number, floor: number, out: number, gy: number, up: number): { x: number; y: number; z: number; tx: number; ty: number; tz: number } {
  const [fx, , fz] = aimDir(yaw, 0);
  if (e.weapon === "trebuchet") {
    // On the front wall, over the gate's side: behind the machine and high enough to see past it.
    const inward = e.x * (e.z < -DIST / 2 ? -1 : 1) > 0 ? 1 : -1, back = 23 + 4 * up, side = 8.5 * inward;
    return {
      x: e.x - fx * back + fz * side, y: floor + 9.5 - 2 * up, z: e.z - fz * back - fx * side,
      tx: e.x + fx * out, ty: gy + 5 + up * 15, tz: e.z + fz * out,
    };
  }
  // A catapult: at its crew's shoulder, over the arm.
  const f = foreOf("catapult"), back = 6.4 - f, side = 1.9;
  return { x: e.x - fx * back + fz * side, y: floor + 4.1, z: e.z - fz * back - fx * side, tx: e.x + fx * out, ty: gy + 1, tz: e.z + fz * out };
}

export { isEngine };
