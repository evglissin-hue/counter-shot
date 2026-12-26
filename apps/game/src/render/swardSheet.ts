// The body of the turf: one tileable sheet of its small relief, painted once
// at load from a seed. Tussocks of long grass with the hollows between them,
// lesser tufts, a grain. The turf sheet (turfSheet) says what colour a stroke
// is; this one says how the ground stands, so a low sun finds a lit side and
// a shaded side on it at any distance. The terrain lays it at two sizes: for
// the field before you, and for the hillsides. It lives apart from three.js
// so Node can test it.
//
// Channels: R and G which way it leans (its slope along the sheet's x and y,
// 0.5: level), B how high it stands (0: between the tussocks, 1: on top of
// one), A how light this tussock is (0.5: as the ground's colour has it).

import { Rng } from "@keepfall/core";

export const SWARD_SIZE = 512;

const S = SWARD_SIZE;
const M = S - 1;

/** Smooth noise that wraps, `cells` across the sheet, added to `out` times `amp`. */
function swell(out: Float32Array, rng: Rng, cells: number, amp: number) {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rng.next() - 0.5;
  const at = new Int32Array(S), to = new Int32Array(S), k = new Float32Array(S);
  for (let i = 0; i < S; i++) {
    const u = (i / S) * cells, n = Math.floor(u), f = u - n;
    at[i] = n % cells;
    to[i] = (n + 1) % cells;
    k[i] = f * f * (3 - 2 * f);
  }
  for (let y = 0; y < S; y++) {
    const r0 = at[y] * cells, r1 = to[y] * cells, v = k[y];
    for (let x = 0; x < S; x++) {
      const a = g[r0 + at[x]] + (g[r0 + to[x]] - g[r0 + at[x]]) * k[x], b = g[r1 + at[x]] + (g[r1 + to[x]] - g[r1 + at[x]]) * k[x];
      out[y * S + x] += (a + (b - a) * v) * amp;
    }
  }
}

/** One lock of grass lying over: a long low ridge from its root to its feathered tip, highest two thirds of the way along. */
function lock(h: Float32Array, tone: Float32Array, cx: number, cy: number, a: number, len: number, wide: number, high: number, lit: number) {
  const ca = Math.cos(a), sa = Math.sin(a), rx = Math.ceil(Math.abs(ca) * len + Math.abs(sa) * wide) + 1, ry = Math.ceil(Math.abs(sa) * len + Math.abs(ca) * wide) + 1;
  const x0 = Math.floor(cx), y0 = Math.floor(cy);
  for (let y = -ry; y <= ry; y++) {
    const row = ((y0 + y) & M) * S;
    for (let x = -rx; x <= rx; x++) {
      const u = (x * ca + y * sa) / len, v = (y * ca - x * sa) / wide;
      if (u <= -1 || u >= 1) continue;
      const t = (u + 1) / 2, w = t < 0.62 ? 0.4 + 0.97 * t : 1 - (t - 0.62) * (t - 0.62) * 5.6;
      const q = 1 - (v * v) / (w * w + 0.001);
      if (q <= 0) continue;
      const up = high * q * (t < 0.66 ? 0.3 + 1.06 * t : 1 - (t - 0.66) * (t - 0.66) * 6.2), o = row + ((x0 + x) & M);
      if (up <= h[o]) continue;
      const k = Math.min(1, ((up - h[o]) / high) * 2.6);
      tone[o] += (lit * (0.86 + 0.28 * t) - tone[o]) * k;
      h[o] = up;
    }
  }
}

/** Tussocks on a jittered grid, `n` across: each a fan of locks combed the way the grass lies there, bigger and more of them where `lush` is high. */
function tussocks(h: Float32Array, tone: Float32Array, rng: Rng, n: number, size: number, high: number, lush: Float32Array, comb: Float32Array, keep: number) {
  const step = S / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const cx = (i + rng.next()) * step, cy = (j + rng.next()) * step, at = (Math.floor(cy) & M) * S + (Math.floor(cx) & M), rich = lush[at];
      if (rng.next() > keep + rich * 1.1) continue;
      const way = 0.35 + comb[at] * 2.2 + (rng.next() - 0.5) * 0.7, len = step * size * (0.7 + rng.next() * 0.6), lit = 0.5 + (rng.next() - 0.5) * 0.6, H = high * (0.6 + rng.next() * 0.4) * (0.8 + rich * 0.7);
      const locks = 7 + Math.floor(rng.next() * 5);
      for (let k = 0; k < locks; k++) {
        const f = (k / (locks - 1) - 0.5) * 2, a = way + f * 0.5 + (rng.next() - 0.5) * 0.24, l = len * (1 - Math.abs(f) * 0.3) * (0.7 + rng.next() * 0.5), side = f * len * 0.3;
        lock(h, tone, cx + Math.cos(a) * l * 0.6 - Math.sin(way) * side, cy + Math.sin(a) * l * 0.6 + Math.cos(way) * side, a, l, l * (0.1 + rng.next() * 0.07) + 0.7, H * (1 - Math.abs(f) * 0.25) * (0.75 + rng.next() * 0.3), lit * (0.85 + rng.next() * 0.3));
      }
    }
  }
}

let cached: Uint8Array | null = null;

/** The sheet, RGBA, painted on first use. */
export function swardSheet(): Uint8Array {
  if (cached) return cached;
  const rng = new Rng(8317);
  const h = new Float32Array(S * S), tone = new Float32Array(S * S).fill(0.5), lush = new Float32Array(S * S), comb = new Float32Array(S * S);
  swell(lush, rng, 4, 0.9);
  swell(lush, rng, 9, 0.6);
  swell(comb, rng, 3, 1);
  tussocks(h, tone, rng, 40, 0.86, 0.3, lush, comb, 0.78);
  tussocks(h, tone, rng, 20, 0.92, 0.6, lush, comb, 0.42);
  swell(h, rng, 5, 0.42);
  swell(h, rng, 11, 0.26);
  swell(h, rng, 120, 0.05);
  let lo = 9, hi = -9;
  for (const v of h) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    const up = ((y - 1) & M) * S, down = ((y + 1) & M) * S, row = y * S;
    for (let x = 0; x < S; x++) {
      const o = row + x, l = (x - 1) & M, r = (x + 1) & M;
      const sx = (h[row + r] - h[row + l]) * 2 + (h[up + r] - h[up + l] + h[down + r] - h[down + l]), sy = (h[down + x] - h[up + x]) * 2 + (h[down + l] - h[up + l] + h[down + r] - h[up + r]);
      out[o * 4] = Math.round(Math.min(1, Math.max(0, 0.5 + sx * 0.9)) * 255);
      out[o * 4 + 1] = Math.round(Math.min(1, Math.max(0, 0.5 + sy * 0.9)) * 255);
      out[o * 4 + 2] = Math.round(((h[o] - lo) / (hi - lo)) * 255);
      out[o * 4 + 3] = Math.round(Math.min(1, Math.max(0, tone[o])) * 255);
    }
  }
  cached = out;
  return out;
}
