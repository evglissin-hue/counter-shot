// Smoke (phase 3 milestone 3.7, part B): how thick it lies over the field, in
// cells of 4 m (SMOKE_GRID), and who sees what through it.
//
// - What makes it: every gun that fires and every burst, once (`puff`); what
//   burns near the ground, as long as it burns; a smoke shell's pot (`shell`).
// - What it does: six times a second the wind carries it on (each cell gives
//   its lee neighbours their share, so none is made or lost on the way), it
//   spreads a little and it thins, faster in the rain.
// - What it hides: `depth` adds up its thickness along a line of sight, metre
//   by metre, where the line runs low enough to be in it. From SMOKE.blind on
//   nothing is seen (`hides`): a gun nobody mans and a musketeer hold their
//   fire, and the AI's hand cannot correct a shot. The page asks the same of
//   the same numbers (`smokeDepth`), and draws them.
//
// Thickness is kept in 256ths, in whole numbers, stepped in a fixed order; the
// share of it that is soot (from fires) goes along with it for the page's eye.
// + - * / and Math.floor only, so it is the same on every machine.

import { SMOKE, SMOKE_GRID } from "@keepfall/content";
import { dsqrt, hashBytes } from "@keepfall/core";
import type { Fire } from "./fire";

const G = SMOKE_GRID;
const CELLS = G.nx * G.nz;
/** Thickness is kept in this many parts of one. */
const ONE = 256;
const MOST = 255 * ONE;
/** Less than this is no smoke. */
const LEAST = 10;
/** The most of a cell's smoke the wind takes out of it in a step. */
const FLOW = 0.45;
/** Metres between the places a line of sight is looked at. */
const PACE = 2;

/** How much of a thickness (0 to 255) counts against a look through it: thin smoke next to nothing, thick smoke nearly all. */
export function smokeVeil(t: number): number {
  return (t * t) / (t + SMOKE.veil);
}

/** How much of a cell's smoke there is at this height over the ground (1 to 0). */
export function smokeAloft(h: number): number {
  const [low, top] = SMOKE.top;
  return h <= low ? 1 : h >= top ? 0 : (top - h) / (top - low);
}

/** How thick it is at a point of the ground, between the four cells round it: `cell` gives a cell's thickness. */
export function smokeAt(cell: (k: number) => number, x: number, z: number): number {
  const fx = (x - G.x0) / G.cell - 0.5, fz = (z - G.z0) / G.cell - 0.5;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < -1 || j < -1 || i >= G.nx || j >= G.nz) return 0;
  const u = fx - i, v = fz - j;
  const at = (a: number, b: number) => (a < 0 || b < 0 || a >= G.nx || b >= G.nz ? 0 : cell(b * G.nx + a));
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** What there is of it along a line of sight: what counts of its thickness, times metres. `ground` gives the ground's height. */
export function smokeDepth(cell: (k: number) => number, ground: (x: number, z: number) => number, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = dsqrt(dx * dx + dy * dy + dz * dz);
  const n = Math.ceil(len / PACE);
  if (n <= 0) return 0;
  let sum = 0;
  for (let s = 0; s < n; s++) {
    const f = (s + 0.5) / n, x = ax + dx * f, z = az + dz * f;
    const t = smokeAt(cell, x, z);
    if (t <= 0) continue;
    sum += smokeVeil(t) * smokeAloft(ay + dy * f - ground(x, z));
  }
  return (sum * len) / n;
}

/** A smoke shell where it lies, making smoke. */
interface Pot {
  x: number;
  z: number;
  /** Steps it still burns. */
  left: number;
}

export class Smoke {
  /** Per cell: how thick (0 to 255 * 256), and how much of that is soot. */
  readonly thick = new Int32Array(CELLS);
  readonly soot = new Int32Array(CELLS);
  readonly pots: Pot[] = [];
  /** Is there any at all? */
  any = false;
  /** Counts up whenever it changed (for the frames). */
  version = 0;
  private next = new Int32Array(CELLS);
  private readonly cell = (k: number) => this.thick[k] / ONE;
  private readonly ground = (x: number, z: number) => this.terrain.heightAt(x, z);

  constructor(
    private terrain: { heightAt(x: number, z: number): number },
    private wind: { x: number; z: number },
    /** What burns, and when it rains. */
    private fire: Pick<Fire, "smokes" | "raining"> | null,
  ) {}

  /** This much smoke, all at once, at a point on the ground: shared out among the cells round it. */
  puff(x: number, z: number, amount: number, soot = 0) {
    const fx = (x - G.x0) / G.cell - 0.5, fz = (z - G.z0) / G.cell - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    this.add(i, j, amount * (1 - u) * (1 - v), soot);
    this.add(i + 1, j, amount * u * (1 - v), soot);
    this.add(i, j + 1, amount * (1 - u) * v, soot);
    this.add(i + 1, j + 1, amount * u * v, soot);
  }

  private add(i: number, j: number, amount: number, soot: number) {
    if (i < 0 || j < 0 || i >= G.nx || j >= G.nz) return;
    const k = j * G.nx + i, a = Math.floor(amount * ONE);
    if (a <= 0) return;
    // (A cell that is full takes no more, of either.)
    const got = Math.min(MOST - this.thick[k], a);
    this.thick[k] += got;
    if (soot > 0) this.soot[k] += Math.floor(got * soot);
    this.any = true;
  }

  /** A smoke shell bursts here: it lies and smokes. */
  shell(x: number, z: number) {
    this.pots.push({ x, z, left: Math.round((SMOKE.shell.seconds * 60) / SMOKE.every) });
    this.any = true;
  }

  /** Six times a second. */
  step(tick: number) {
    if (tick % SMOKE.every !== SMOKE.every - 1) return;
    this.fire?.smokes((x, y, z, blaze) => {
      const h = y - this.terrain.heightAt(x, z), low = SMOKE.low;
      if (h < 2 * low) this.puff(x, z, ((SMOKE.fire * blaze) / 100) * (h <= low ? 1 : (2 * low - h) / low), 1);
    });
    this.burnPots();
    if (!this.any) return;
    const k = (SMOKE.drift * SMOKE.every) / 60 / G.cell;
    const cx = this.wind.x * k, cz = this.wind.z * k;
    const keep = 1 - SMOKE.thin * (this.fire?.raining(tick) ? 2 : 1);
    this.any = this.carry(this.thick, cx, cz, keep) || this.pots.length > 0;
    this.carry(this.soot, cx, cz, keep);
    for (let c = 0; c < CELLS; c++) if (this.soot[c] > this.thick[c]) this.soot[c] = this.thick[c];
    this.version++;
  }

  private burnPots() {
    const S = SMOKE.shell, dying = (S.dying * 60) / SMOKE.every, r = S.reach;
    for (let p = this.pots.length - 1; p >= 0; p--) {
      const pot = this.pots[p];
      const give = S.give * (pot.left < dying ? pot.left / dying : 1);
      const i0 = Math.floor((pot.x - r - G.x0) / G.cell), i1 = Math.floor((pot.x + r - G.x0) / G.cell);
      const j0 = Math.floor((pot.z - r - G.z0) / G.cell), j1 = Math.floor((pot.z + r - G.z0) / G.cell);
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const dx = G.x0 + (i + 0.5) * G.cell - pot.x, dz = G.z0 + (j + 0.5) * G.cell - pot.z;
          const d = dsqrt(dx * dx + dz * dz);
          if (d < r) this.add(i, j, give * (1 - d / r), 0);
        }
      if (--pot.left <= 0) this.pots.splice(p, 1);
    }
  }

  /** Each cell gives its neighbours down the wind their share of it (and a little to all of them), along x, then along z; what is left of it thins. True if any is left. */
  private carry(a: Int32Array, cx: number, cz: number, keep: number): boolean {
    const b = this.next, nx = G.nx, nz = G.nz, S = SMOKE.spread;
    const share = (c: number) => (c <= 0 ? 0 : c > FLOW ? FLOW : c) + S;
    const right = share(cx), left = share(-cx), down = share(cz), up = share(-cz);
    b.fill(0);
    for (let j = 0, k = 0; j < nz; j++)
      for (let i = 0; i < nx; i++, k++) {
        const v = a[k];
        if (!v) continue;
        const r = Math.floor(v * right), l = Math.floor(v * left);
        b[k] += v - r - l;
        if (i + 1 < nx) b[k + 1] += r;
        if (i > 0) b[k - 1] += l;
      }
    a.fill(0);
    for (let j = 0, k = 0; j < nz; j++)
      for (let i = 0; i < nx; i++, k++) {
        const v = b[k];
        if (!v) continue;
        const d = Math.floor(v * down), u = Math.floor(v * up);
        a[k] += v - d - u;
        if (j + 1 < nz) a[k + nx] += d;
        if (j > 0) a[k - nx] += u;
      }
    let any = false;
    for (let k = 0; k < CELLS; k++) {
      if (!a[k]) continue;
      const v = Math.floor(a[k] * keep);
      a[k] = v < LEAST ? 0 : v > MOST ? MOST : v;
      if (a[k]) any = true;
    }
    return any;
  }

  /** How thick it is at a point of the ground, 0 to 255. */
  at(x: number, z: number): number {
    return this.any ? smokeAt(this.cell, x, z) : 0;
  }

  /** What there is of it between two points (smokeDepth). */
  depth(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    return this.any ? smokeDepth(this.cell, this.ground, ax, ay, az, bx, by, bz) : 0;
  }

  /** Is b hidden from a by smoke? */
  hides(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    return this.any && this.depth(ax, ay, az, bx, by, bz) >= SMOKE.blind;
  }

  /** For the frame: two bytes a cell, how thick and how much of it is soot (0 to 255 each). */
  collect(): Uint8Array {
    const out = new Uint8Array(CELLS * 2);
    for (let k = 0; k < CELLS; k++) {
      out[k * 2] = this.thick[k] >> 8;
      out[k * 2 + 1] = this.thick[k] ? Math.floor((this.soot[k] * 255) / this.thick[k]) : 0;
    }
    return out;
  }

  hashInto(out: number[]) {
    out.push(this.any ? hashBytes(new Uint8Array(this.thick.buffer)) : 0, this.pots.length);
    for (const p of this.pots) out.push(p.x, p.z, p.left);
  }
}
