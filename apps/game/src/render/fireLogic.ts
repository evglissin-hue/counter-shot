// The logic of what burns, as it is drawn (3.7), with no three import so Node
// tests can run it: where on a piece of timber its flames stand, how the
// flames of a crowd of burning pieces grow together, and where the smoke, the
// sparks and the light of a fire come from. fire.ts draws them; the sim says
// what burns (frame.fires).

import { FIRE_STRIDE } from "@keepfall/sim";

/** Floats per anchor: a point on the piece's face (its own frame), the way that face looks, and how wide a flame stands there (m). */
export const ANCHOR = 7;
/** The most flames on one piece, and on the field. */
export const MOST_ON_ONE = 6;
export const MAX_FLAMES = 720;
/** Side (m) of the cells a fire's heart, its smoke and its light are worked out over. */
export const HEARTH = 3.2;

/** A fixed hash to 0..1. */
export function spot(a: number, b: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Where the flames stand on a box of timber: on its faces, by their size, the same places every time. */
export function anchorsOf(id: number, hx: number, hy: number, hz: number): Float32Array {
  const area = [hy * hz, hx * hz, hx * hy];
  const all = 8 * (area[0] + area[1] + area[2]);
  const n = Math.max(1, Math.min(MOST_ON_ONE, Math.round(0.92 * Math.sqrt(all))));
  const out = new Float32Array(n * ANCHOR);
  const sum = area[0] + area[1] + area[2];
  const wide = Math.max(0.34, Math.min(1.5, Math.sqrt(all / n) * 0.52));
  const h = [hx, hy, hz];
  const long = hx >= hy && hx >= hz ? 0 : hy >= hz ? 1 : 2;
  for (let k = 0; k < n; k++) {
    // Which pair of faces (the bigger the likelier), and which of the two.
    const r = spot(id, k * 7 + 1) * sum;
    const ax = r < area[0] ? 0 : r < area[0] + area[1] ? 1 : 2;
    const side = spot(id, k * 7 + 2) < 0.5 ? -1 : 1;
    const o = k * ANCHOR;
    for (let a = 0; a < 3; a++) {
      if (a === ax) out[o + a] = side * h[a];
      // Spread along its length, so a beam burns from end to end.
      else if (a === long) out[o + a] = h[a] * 0.92 * (((k + 0.25 + 0.5 * spot(id, k * 7 + 3)) / n) * 2 - 1);
      else out[o + a] = h[a] * 0.8 * (spot(id, k * 7 + 4 + a) * 2 - 1);
    }
    out[o + 3 + ax] = side;
    out[o + 6] = wide * (0.8 + 0.4 * spot(id, k * 7 + 6));
  }
  return out;
}

/** The heart of a part of a fire: where it is, how hard it burns (pieces at full blaze) and its highest burning piece. */
export interface Hearth {
  key: number;
  x: number;
  y: number;
  z: number;
  heat: number;
  top: number;
  n: number;
}

const cellOf = (x: number, z: number) => (Math.floor(x / HEARTH) + 512) * 2048 + Math.floor(z / HEARTH) + 512;

/** What burns, gathered by where it is (hottest first; the same data give the same list). */
export function hearths(fires: ArrayLike<number>, count: number): Hearth[] {
  const by = new Map<number, Hearth>();
  for (let i = 0; i < count; i++) {
    const o = i * FIRE_STRIDE;
    const x = fires[o + 1], y = fires[o + 2], z = fires[o + 3], b = fires[o + 4];
    const key = cellOf(x, z);
    let h = by.get(key);
    if (!h) by.set(key, (h = { key, x: 0, y: 0, z: 0, heat: 0, top: -1e9, n: 0 }));
    h.x += x * b;
    h.y += y * b;
    h.z += z * b;
    h.heat += b;
    h.n++;
    if (y > h.top) h.top = y;
  }
  const out = [...by.values()];
  for (const h of out) {
    const k = Math.max(h.heat, 1e-6);
    h.x /= k;
    h.y /= k;
    h.z /= k;
  }
  return out.sort((a, b) => b.heat - a.heat || a.key - b.key);
}

/** How much taller flames stand in the middle of a fire (1 alone, up to about 2.3). */
export function taller(heat: number): number {
  return 1 + 1.3 * (1 - Math.exp(-Math.max(0, heat - 0.6) / 7));
}

/** Heat of the hearth a point lies in, its neighbours' counted a little. */
export class HeatMap {
  private by = new Map<number, number>();
  set(list: readonly Hearth[]) {
    this.by.clear();
    for (const h of list) this.by.set(h.key, h.heat);
  }
  at(x: number, z: number): number {
    let s = this.by.get(cellOf(x, z)) ?? 0;
    for (const [dx, dz] of [[HEARTH, 0], [-HEARTH, 0], [0, HEARTH], [0, -HEARTH]]) s += 0.4 * (this.by.get(cellOf(x + dx, z + dz)) ?? 0);
    return s;
  }
}

/** Char on a piece by the fuel it has left: black once it is well alight, 0..1. */
export function charOf(fuel: number): number {
  return Math.max(0, Math.min(1, (1 - fuel) * 1.7));
}

/** Seconds a doused or burnt out piece goes on glowing. */
export const COOLS = 5;

/** The size of the whole fire, for its voice and for the sergeant: pieces at full blaze, however scattered. */
export function fireSize(fires: ArrayLike<number>, count: number): number {
  let s = 0;
  for (let i = 0; i < count; i++) s += fires[i * FIRE_STRIDE + 4];
  return s;
}
