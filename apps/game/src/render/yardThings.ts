// What stands about in a castle's yard and what becomes of it (yard.ts draws
// it): hay, timber, barrels, a handcart, the washing. All of it is against a
// wall, clear of the plots, the ladders' ropes and the ways men take. When
// masonry comes down on a thing, or a shell bursts by it, it is matchwood for
// the rest of the battle. For the eye only. No three.js, so Node can test it.

import { DIST } from "@keepfall/content";

type ThingKind = "hay" | "timber" | "barrels" | "trough" | "cart" | "firewood" | "sacks" | "ladder" | "washing" | "crates" | "pikes" | "shot" | "bench";

export interface Thing {
  kind: ThingKind;
  /** Where its middle stands in its castle's own frame (the gate at z -15, the keep behind it), and its turn: 0 for along x, against a wall at its back. */
  x: number;
  z: number;
  yaw: number;
  /** How far it reaches along the wall either way, how deep it is, and how high it stands (m). */
  half: number;
  deep: number;
  high: number;
}

const Q = Math.PI / 2;
/** One castle's; the other's is the same turned about the middle of the field. */
export const THINGS: readonly Thing[] = [
  { kind: "hay", x: 12.9, z: 1.7, yaw: -Q, half: 1.25, deep: 1.1, high: 1.35 },
  { kind: "barrels", x: 13.35, z: -7.7, yaw: -Q, half: 0.9, deep: 0.6, high: 0.95 },
  { kind: "timber", x: 13.45, z: 8.6, yaw: -Q, half: 1.5, deep: 0.5, high: 0.75 },
  { kind: "trough", x: 13.5, z: -2.2, yaw: -Q, half: 0.95, deep: 0.4, high: 0.55 },
  { kind: "cart", x: -13.0, z: 1.7, yaw: Q, half: 1.2, deep: 0.8, high: 1.2 },
  { kind: "firewood", x: -13.6, z: -2.1, yaw: Q, half: 1.25, deep: 0.35, high: 1.05 },
  { kind: "sacks", x: -13.35, z: -7.9, yaw: Q, half: 0.75, deep: 0.5, high: 0.7 },
  { kind: "ladder", x: -13.6, z: 8.7, yaw: Q, half: 0.5, deep: 0.5, high: 3.2 },
  { kind: "washing", x: 5.0, z: 13.5, yaw: Math.PI, half: 1.9, deep: 0.3, high: 2.3 },
  { kind: "crates", x: -4.8, z: 13.35, yaw: Math.PI, half: 0.9, deep: 0.5, high: 1.1 },
  { kind: "pikes", x: 6.3, z: -13.65, yaw: 0, half: 0.75, deep: 0.35, high: 3.4 },
  { kind: "shot", x: -6.3, z: -13.5, yaw: 0, half: 0.6, deep: 0.5, high: 0.6 },
  { kind: "bench", x: 3.5, z: -1.4, yaw: Math.PI, half: 0.8, deep: 0.3, high: 0.55 },
  { kind: "barrels", x: -3.7, z: -1.5, yaw: Math.PI, half: 0.8, deep: 0.5, high: 0.95 },
];

/** Where a thing stands in the world. */
export function thingAt(castle: number, t: Thing): { x: number; z: number } {
  return { x: t.x, z: castle === 0 ? t.z : -DIST - t.z };
}

/** Half a loose stone's reach, for whether it has come down on something (m). */
const STONE = 0.55;

/** Which of both castles' things are broken: castle 0's, then castle 1's. */
export class YardState {
  readonly n = THINGS.length * 2;
  /** How far each is crushed (0..1), easing to 1 once it is struck. */
  readonly crushed = new Float32Array(this.n);
  private readonly struck = new Uint8Array(this.n);
  private busy = false;
  private readonly at = [0, 1].flatMap((c) => THINGS.map((t) => ({ ...thingAt(c, t), r: Math.hypot(t.half, t.deep) * 0.85, high: t.high })));

  /** The stones that moved in a frame, [id, x, y, z, ...] in eights, and where each was built. What a fallen one touches is broken. */
  stones(data: ArrayLike<number>, count: number, built: ReadonlyArray<{ x: number; y: number; z: number }>) {
    for (let i = 0; i < count; i++) {
      const y = data[i * 8 + 2];
      if (y > 4 || y < -1) continue;
      const x = data[i * 8 + 1], z = data[i * 8 + 3];
      if (Math.abs(x) > 15.2) continue;
      // (One that only shivers in its wall, or is laid in it, has not come down on anything.)
      const s = built[data[i * 8]];
      if (Math.hypot(x - s.x, y - s.y, z - s.z) < 0.5) continue;
      this.hit(x, y - STONE, z, STONE);
    }
  }

  /** A burst at a point. */
  blast(x: number, y: number, z: number, radius: number) {
    this.hit(x, y - radius * 0.6, z, radius * 0.6);
  }

  private hit(x: number, low: number, z: number, r: number) {
    for (let k = 0; k < this.n; k++) {
      if (this.struck[k]) continue;
      const t = this.at[k];
      if (low < t.high && Math.hypot(x - t.x, z - t.z) < t.r + r) {
        this.struck[k] = 1;
        this.busy = true;
      }
    }
  }

  /** Once a drawn frame; true if anything changed. */
  step(dt: number): boolean {
    if (!this.busy) return false;
    this.busy = false;
    for (let k = 0; k < this.n; k++) if (this.struck[k] && this.crushed[k] < 1) {
      this.crushed[k] = Math.min(1, this.crushed[k] + dt * 7);
      this.busy = this.busy || this.crushed[k] < 1;
    }
    return true;
  }

  capture(): Float32Array {
    return this.crushed.map((v, k) => v + (this.struck[k] ? 2 : 0));
  }

  apply(saved: ArrayLike<number>) {
    for (let k = 0; k < this.n; k++) {
      this.struck[k] = saved[k] >= 2 ? 1 : 0;
      this.crushed[k] = saved[k] >= 2 ? saved[k] - 2 : 0;
    }
    this.busy = true;
  }

  clear() {
    this.struck.fill(0);
    this.crushed.fill(0);
    this.busy = true;
  }
}
