// The smoke over the field as the page keeps it (3.7, part B), with no three
// import so Node tests can run it: the cells as the simulation last sent them,
// eased from one state to the next; the box they lie in; the smoke shells that
// lie smoking; and what is hidden from where, by the same sums as the rules
// (sim smoke.ts). smokeField.ts draws it.

import { SMOKE, SMOKE_GRID } from "@keepfall/content";
import { PROJECTILE_STRIDE, ProjectileKind, smokeDepth, smokeVeil } from "@keepfall/sim";

const G = SMOKE_GRID;
export const SMOKE_CELLS = G.nx * G.nz;
/** Seconds between two states of it. */
const STEP = SMOKE.every / 60;
/** Thickness (0 to 255) a cell must have for the box to be drawn round it. */
const SEEN = 2;

/** Where the smoke is: a box in the world (m). */
export interface SmokeBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** A smoke shell where it lies. */
export interface SmokePot {
  x: number;
  y: number;
  z: number;
  /** The page's clock when it burst. */
  born: number;
}

export class SmokeCells {
  /** Thickness and soot, two numbers a cell (0 to 255), as drawn now, as they were at the last state and as they are to be. */
  readonly now = new Float32Array(SMOKE_CELLS * 2);
  private from = new Float32Array(SMOKE_CELLS * 2);
  private to = new Float32Array(SMOKE_CELLS * 2);
  private t = 1;
  /** Is there any to draw? */
  any = false;
  readonly box: SmokeBox = { x0: 0, x1: 0, z0: 0, z1: 0 };
  private readonly cell = (k: number) => this.now[k * 2];

  /** The cells as they are a step from now. */
  state(bytes: Uint8Array) {
    if (bytes.length !== this.to.length) return;
    this.from.set(this.now);
    this.to.set(bytes);
    this.t = 0;
    this.any = true;
  }

  /** On by dt seconds. True if anything changed. */
  update(dt: number): boolean {
    if (this.t >= 1) return false;
    this.t = Math.min(1, this.t + dt / STEP);
    const k = this.t, a = this.from, b = this.to, n = this.now;
    let any = false, i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1;
    for (let c = 0; c < SMOKE_CELLS; c++) {
      const o = c * 2, was = a[o], is = b[o];
      if (was === 0 && is === 0) {
        n[o] = 0;
        continue;
      }
      const v = (n[o] = was + (is - was) * k);
      // Its colour goes with the thicker of the two (a cell with none has no colour of its own).
      n[o + 1] = was <= 0 ? b[o + 1] : is <= 0 ? a[o + 1] : a[o + 1] + (b[o + 1] - a[o + 1]) * k;
      if (is > 0 || v > 0) any = true;
      if (v < SEEN && is < SEEN) continue;
      const i = c % G.nx, j = (c / G.nx) | 0;
      if (i < i0) i0 = i;
      if (i > i1) i1 = i;
      if (j < j0) j0 = j;
      if (j > j1) j1 = j;
    }
    this.any = any;
    const B = this.box;
    if (i1 < 0) {
      B.x0 = B.x1 = B.z0 = B.z1 = 0;
      return true;
    }
    // A cell shares its smoke with the middles of its neighbours: one more on every side.
    B.x0 = G.x0 + (i0 - 0.5) * G.cell;
    B.x1 = G.x0 + (i1 + 1.5) * G.cell;
    B.z0 = G.z0 + (j0 - 0.5) * G.cell;
    B.z1 = G.z0 + (j1 + 1.5) * G.cell;
    return true;
  }

  /** Is there something to draw (a box round it)? */
  get seen(): boolean {
    return this.any && this.box.x1 > this.box.x0;
  }

  clear() {
    this.now.fill(0);
    this.from.fill(0);
    this.to.fill(0);
    this.t = 1;
    this.any = false;
    this.box.x0 = this.box.x1 = this.box.z0 = this.box.z1 = 0;
  }

  /** How much is left to see of b from a (1: all of it; 0: nothing). `ground` gives the ground's height. */
  clearTo(ground: (x: number, z: number) => number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    if (!this.any) return 1;
    const d = smokeDepth(this.cell, ground, ax, ay, az, bx, by, bz) / SMOKE.blind;
    return d >= 1 ? 0 : 1 - d;
  }

  /** How thick what counts of it is on a spot of ground, 0 to 1 (for the map). */
  over(x: number, z: number): number {
    if (!this.any) return 0;
    const i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell);
    return i < 0 || j < 0 || i >= G.nx || j >= G.nz ? 0 : smokeVeil(this.now[(j * G.nx + i) * 2]) / 255;
  }

  /** For a keyframe: the cells as they are now, and as they are to be. */
  capture(): Uint8Array | null {
    if (!this.any) return null;
    const out = new Uint8Array(SMOKE_CELLS * 4);
    for (let k = 0; k < SMOKE_CELLS * 2; k++) {
      out[k] = Math.round(this.now[k]);
      out[k + SMOKE_CELLS * 2] = this.to[k];
    }
    return out;
  }

  apply(s: Uint8Array | null) {
    this.clear();
    if (!s) return;
    this.now.set(s.subarray(0, SMOKE_CELLS * 2));
    this.state(s.subarray(SMOKE_CELLS * 2));
    this.update(0);
  }
}

/** The smoke shells that lie smoking: when each sends up its next puff. And those in the air, which leave a line of it behind them. */
export class SmokePots {
  readonly list: Array<SmokePot & { due: number }> = [];
  /** Shells in the air: when each leaves its next. */
  private shed = new Map<number, number>();

  burst(x: number, y: number, z: number, now: number) {
    this.list.push({ x, y, z, born: now, due: now + 0.15 });
  }

  /** The puffs due now: at which shell, and how strongly it still burns (1 to 0). */
  update(now: number, puff: (p: SmokePot, strength: number) => void) {
    const S = SMOKE.shell;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const p = this.list[k], age = now - p.born;
      if (age < -0.5 || age > S.seconds) {
        this.list.splice(k, 1);
        continue;
      }
      if (now < p.due) continue;
      const left = Math.min(1, (S.seconds - age) / S.dying);
      puff(p, left);
      p.due = now + 0.16 + 0.3 * (1 - left);
    }
  }

  /** Smoke shells in the air, by the frame's projectiles. */
  shots(proj: Float32Array, count: number, now: number, puff: (x: number, y: number, z: number) => void) {
    let any = false;
    for (let i = 0; i < count; i++) {
      const o = i * PROJECTILE_STRIDE;
      if (proj[o] !== ProjectileKind.Smoke) continue;
      any = true;
      const id = proj[o + 1], due = this.shed.get(id) ?? 0;
      if (now < due && due < now + 1) continue;
      this.shed.set(id, now + 0.11);
      puff(proj[o + 2], proj[o + 3], proj[o + 4]);
    }
    if (!any && this.shed.size) this.shed.clear();
  }

  clear() {
    this.list.length = 0;
    this.shed.clear();
  }

  /** [x, y, z, age] each. */
  capture(now: number): number[] {
    return this.list.flatMap((p) => [p.x, p.y, p.z, now - p.born]);
  }

  apply(flat: ArrayLike<number>, now: number) {
    this.clear();
    for (let k = 0; k + 3 < flat.length; k += 4) this.list.push({ x: flat[k], y: flat[k + 1], z: flat[k + 2], born: now - flat[k + 3], due: now });
  }
}
