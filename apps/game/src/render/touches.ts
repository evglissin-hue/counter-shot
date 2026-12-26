// Where shots meet the turf (render only). The simulation tells of a shot's
// first touch and of every blow on masonry; a ball that ploughs on, a pellet
// that strikes the road beside a man, are only to be seen in how they fly: one
// that was falling, close over the ground, falls no longer. No three.js in
// here, so Node can test it.

import { PROJECTILE_STRIDE } from "@keepfall/sim";

export interface Touch {
  x: number;
  y: number;
  z: number;
  /** The way it was going (m/s), and its radius. */
  vx: number;
  vy: number;
  vz: number;
  r: number;
}

/** Slower than this downwards (m/s) it only rolls, or is laid down. */
export const FALLS = 2.5;

export class Touches {
  /** Each shot as it was in the last frame, by its shot id and its order in the shot: x, y, z, vx, vy, vz. */
  private was = new Map<number, Float32Array>();
  private round = 0;
  private seen = new Map<number, number>();
  private order = new Map<number, number>();

  /** One simulation frame: every touch in it. */
  frame(proj: ArrayLike<number>, count: number, ground: (x: number, z: number) => number, touch: (t: Touch) => void) {
    this.round++;
    this.order.clear();
    for (let i = 0; i < count; i++) {
      const o = i * PROJECTILE_STRIDE, id = proj[o + 1], n = this.order.get(id) ?? 0, key = id * 32 + n;
      this.order.set(id, n + 1);
      const x = proj[o + 2], y = proj[o + 3], z = proj[o + 4], r = proj[o + 5], vy = proj[o + 7];
      let w = this.was.get(key);
      if (w && w[4] < -FALLS && vy > w[4] * 0.55) {
        // It fell, and now it does not: was it the ground that stopped it?
        const s = Math.max(0, Math.min(0.05, (w[1] - r - ground(w[0], w[2])) / -w[4])), tx = w[0] + w[3] * s, tz = w[2] + w[5] * s, g = ground(tx, tz);
        if (w[1] + w[4] * s - g < r + 0.45 && y - ground(x, z) < r + 1.2) touch({ x: tx, y: g, z: tz, vx: w[3], vy: w[4], vz: w[5], r });
      }
      if (!w) this.was.set(key, (w = new Float32Array(6)));
      w[0] = x;
      w[1] = y;
      w[2] = z;
      w[3] = proj[o + 6];
      w[4] = vy;
      w[5] = proj[o + 8];
      this.seen.set(key, this.round);
    }
    if (this.was.size > count)
      for (const [k, at] of this.seen)
        if (at !== this.round) {
          this.seen.delete(k);
          this.was.delete(k);
        }
  }

  clear() {
    this.was.clear();
    this.seen.clear();
  }
}
