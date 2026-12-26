// Stone as a painter lays it down: one tileable texture of flat dabs of a
// broad knife, painted once at load from a seed. Each dab is a plane of its
// own, a little lighter or darker than the next and tilted its own way, with
// the marks of a chisel across it here and there: a dressed face near by, the
// facets of a broken one when it is laid larger and lit harder, and from
// across the valley just stone that is never one flat colour. It lives apart
// from three.js so Node can test it.
//
// Channels: R how light the dab is (0.5: as the stone's colour has it), G and
// B which way its surface leans (along and up the face, 0.5: neither), A how
// far the edge of a stone has crumbled away here (0: whole, 1: a chip).

import { Rng } from "@keepfall/core";

export const STONE_SHEET_SIZE = 512;
/** How wide the sheet is laid on a dressed face (m). */
export const STONE_SHEET_SPAN = 2.4;

const S = STONE_SHEET_SIZE;
const wrap = (k: number) => k & (S - 1);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const reach = new Float32Array(64), hair = new Float32Array(64);

interface Layers {
  tone: Float32Array;
  high: Float32Array;
  /** Which way each dab leans. */
  nx: Float32Array;
  ny: Float32Array;
}

/** One dab of the knife: a slab `long` by `wide` px (half its size each way) turned by `ang`, its ends ragged, its plane tilted. It takes the place of what was there. */
function dab(L: Layers, rng: Rng, x: number, y: number, ang: number, long: number, wide: number, value: number) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const lift = 0.35 + rng.next() * 0.5, lean = rng.next() * 6.28, tilt = rng.next() * 0.24, tx = Math.cos(lean) * tilt, ty = Math.sin(lean) * tilt;
  const e0 = rng.next() * 6.28, e1 = rng.next() * 6.28, bristle = 0.5 + rng.next() * 0.6;
  // Its ends run out in the hairs of the brush, its sides are cut clean: how far it reaches and how light it is, hair by hair.
  const half = Math.ceil(wide) + 1;
  for (let k = -half; k <= half; k++) {
    reach[k + half] = long * (0.86 + 0.1 * Math.sin(k * bristle + e0) + 0.06 * Math.sin(k * bristle * 2.7 + e1));
    hair[k + half] = Math.sin(k * bristle * 1.9 + e1) * 0.035;
  }
  const J = Math.ceil(Math.abs(s) * long + Math.abs(c) * wide) + 1;
  for (let j = -J; j <= J; j++) {
    // The part of this row that lies on it.
    let i0 = -long - wide - 1, i1 = long + wide + 1;
    for (const [k, q, r] of [[c, j * s, long], [-s, j * c, wide + 1]] as const) {
      if (Math.abs(k) < 1e-4) {
        if (Math.abs(q) > r) i1 = i0 - 1;
        continue;
      }
      const a = (-r - q) / k, b = (r - q) / k;
      i0 = Math.max(i0, Math.min(a, b));
      i1 = Math.min(i1, Math.max(a, b));
    }
    for (let i = Math.ceil(i0); i <= i1; i++) {
      const u = i * c + j * s, v = j * c - i * s, k = Math.round(v) + half;
      const cov = clamp01(reach[k] - Math.abs(u)) * clamp01(wide - Math.abs(v) + 0.3);
      if (cov <= 0) continue;
      const o = wrap(y + j) * S + wrap(x + i);
      L.tone[o] += (value + (u / long) * 0.05 + hair[k] - L.tone[o]) * cov * 0.9;
      L.high[o] += (lift - L.high[o]) * cov;
      L.nx[o] += (tx - L.nx[o]) * cov;
      L.ny[o] += (ty - L.ny[o]) * cov;
    }
  }
}

/** The marks of a chisel: short parallel grooves in a patch. */
function tooled({ tone, high }: Layers, rng: Rng, x: number, y: number, ang: number, size: number) {
  const c = Math.cos(ang), s = Math.sin(ang), n = 5 + Math.floor(rng.next() * 5), gap = size / n;
  for (let k = 0; k < n; k++) {
    const off = (k - n / 2) * gap + (rng.next() - 0.5) * gap * 0.5, len = size * (0.5 + rng.next() * 0.6), from = (rng.next() - 0.5) * size * 0.4;
    for (let t = -len / 2; t < len / 2; t++) for (const w of [0, 1]) {
      const o = wrap(Math.floor(y + s * (t + from) + c * (off + w))) * S + wrap(Math.floor(x + c * (t + from) - s * (off + w)));
      high[o] -= w ? 0.05 : 0.16;
      tone[o] -= w ? 0.01 : 0.045;
    }
  }
}

/** Smooth noise that wraps: `cells` cells across the sheet. */
function field(rng: Rng, cells: number): (x: number, y: number) => number {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rng.next();
  return (x, y) => {
    const u = (x / S) * cells, v = (y / S) * cells, xi = Math.floor(u), yi = Math.floor(v), fx = u - xi, fy = v - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) => g[(j % cells) * cells + (i % cells)];
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
}

let cached: Uint8Array | null = null;

/** The sheet, RGBA, painted on first use. */
export function stoneSheet(): Uint8Array {
  if (cached) return cached;
  const rng = new Rng(7417);
  const fresh = (v = 0) => new Float32Array(S * S).fill(v);
  const L: Layers = { tone: fresh(0.5), high: fresh(0.5), nx: fresh(), ny: fresh() };
  // Broad dabs first, then smaller ones over them, most of them lying along the bed of the stone.
  for (const [n, long, wide] of [[380, 38, 15], [560, 24, 9], [420, 13, 5]] as const) {
    for (let k = 0; k < n; k++) {
      const flat = rng.next() < 0.72, ang = flat ? (rng.next() - 0.5) * 0.7 : 0.9 + rng.next() * 1.3;
      dab(L, rng, Math.floor(rng.next() * S), Math.floor(rng.next() * S), ang, long * (0.6 + rng.next() * 0.7), wide * (0.6 + rng.next() * 0.7), 0.5 + (rng.next() + rng.next() - 1) * 0.26);
    }
  }
  for (let k = 0; k < 95; k++) tooled(L, rng, rng.next() * S, rng.next() * S, (rng.next() < 0.5 ? 0.75 : -0.75) + (rng.next() - 0.5) * 0.4, 22 + rng.next() * 26);
  const { tone, high, nx, ny } = L;
  // Pits.
  for (let k = 0; k < 900; k++) {
    const x = Math.floor(rng.next() * S), y = Math.floor(rng.next() * S), r = rng.next() < 0.85 ? 1 : 2;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) {
      const o = wrap(y + j) * S + wrap(x + i);
      high[o] -= 0.22;
      tone[o] -= 0.08;
    }
  }
  const n1 = field(rng, 22), n2 = field(rng, 60), out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = y * S + x;
    // How the dab leans, and the step at its edge (from the heights either side).
    const gx = high[y * S + wrap(x - 1)] - high[y * S + wrap(x + 1)], gy = high[wrap(y - 1) * S + x] - high[wrap(y + 1) * S + x];
    out[o * 4] = Math.round(clamp01(tone[o]) * 255);
    out[o * 4 + 1] = Math.round(clamp01(0.5 + nx[o] + gx * 0.42) * 255);
    out[o * 4 + 2] = Math.round(clamp01(0.5 + ny[o] + gy * 0.42) * 255);
  }
  // (It is soft enough to be worked out for every other pixel.)
  for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) {
    const o = y * S + x, v = Math.round(clamp01((n1(x, y) * 0.6 + n2(x, y) * 0.4 - 0.5) * 2 + 0.5) * 255);
    for (const k of [o, o + 1, o + S, o + S + 1]) out[k * 4 + 3] = v;
  }
  cached = out;
  return out;
}
