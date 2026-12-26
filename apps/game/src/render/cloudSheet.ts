// Clouds as a painter builds them: a heap of rounds on a flat base, big ones
// first, smaller ones budding from their tops, and then laid in with a loaded
// brush: broad dabs for the body, smaller ones round the heads, thin dry ones
// dragged out along the foot. Each cloud is painted once at load into a cell
// of one sheet, not as a colour but as a shape (every dab keeps which way the
// surface faces where it was put, how high up that is and how deep in a
// crease), so any sun can light it and it still looks brushed and not cast in
// plaster. No three.js in here, so Node can test it.
//
// Channels: R and G which way the surface faces (right and up, 0.5: neither;
// the rest is towards you), B how much light reaches it (creases and the flat
// base are dark), A what is covered, ragged where the brush left the edge.

import { Rng } from "@keepfall/core";
import { Heap, blur, clamp01, fbm } from "./heapPaint";

export const CLOUD_COLS = 2;
export const CLOUD_ROWS = 4;
export const CLOUD_CELL_W = 512;
export const CLOUD_CELL_H = 256;
export const CLOUD_KINDS = CLOUD_COLS * CLOUD_ROWS;

const W = CLOUD_CELL_W;
const H = CLOUD_CELL_H;
/** The heap itself is modelled at half the size it is painted at. */
const MW = W / 2;
const MH = H / 2;
/** Its flat base, up from the cell's foot (model pixels). */
const BASE = 16;

/** Heap one cloud. `wide` 0..1: from a tall heap to a long low bank. */
function heapUp(seed: number, wide: number): Heap {
  const rng = new Rng(seed);
  const h = new Heap(MW, MH);
  const lobes = 4 + Math.floor(wide * 4 + rng.next() * 1.5);
  const span = MW * (0.44 + wide * 0.24);
  const peak = (rng.next() - 0.5) * 0.7;
  for (let i = 0; i < lobes; i++) {
    const u = (i / (lobes - 1)) * 2 - 1;
    const hump = Math.max(0.12, 1 - Math.pow(Math.abs(u - peak), 1.4) * 0.9) * (0.72 + rng.next() * 0.4);
    const r = MH * (0.1 + (0.22 - wide * 0.09) * hump);
    const x = MW / 2 + (u * span) / 2 + (rng.next() - 0.5) * 13;
    h.bud(rng, x, BASE + r * (0.24 + hump * 0.72 * (1 - wide * 0.4)), rng.next() * 8 - u * u * 13, r, 2, BASE + rng.next() * 2);
  }
  return h;
}

/** A few marks of one brush: how much paint it leaves, along (STAMP_W) and across (STAMP_H) the stroke; its ends run out bristle by bristle. */
const STAMP_W = 48;
const STAMP_H = 20;
function stamps(rng: Rng, count: number): Float32Array[] {
  const out: Float32Array[] = [];
  for (let s = 0; s < count; s++) {
    const f = new Float32Array(STAMP_W * STAMP_H);
    let a = 0, b = 0;
    for (let y = 0; y < STAMP_H; y++) {
      // Neighbouring bristles run nearly as far as each other.
      a = a * 0.6 + rng.next() * 0.4;
      b = b * 0.6 + rng.next() * 0.4;
      const v = Math.abs(((y + 0.5) / STAMP_H) * 2 - 1), dry = 0.82 + rng.next() * 0.18;
      const from = 0.02 + a * 0.24 + v * v * 0.2, to = 0.98 - b * 0.42 - v * v * 0.2;
      for (let x = 0; x < STAMP_W; x++) {
        const u = (x + 0.5) / STAMP_W;
        const along = clamp01((u - from) / 0.1) * clamp01((to - u) / 0.22);
        f[y * STAMP_W + x] = along * clamp01((1 - v) / 0.3) * dry;
      }
    }
    out.push(f);
  }
  return out;
}

let cached: Uint8Array | null = null;

/** The sheet: RGBA, CLOUD_COLS by CLOUD_ROWS cells, each cell's foot at its bottom (texture order: the first row at the bottom). */
export function cloudSheet(): Uint8Array {
  if (cached) return cached;
  const SW = W * CLOUD_COLS, N = MW * MH;
  const out = new Uint8Array(SW * H * CLOUD_ROWS * 4);
  const tmp = new Float32Array(N), fine = new Float32Array(N), broad = new Float32Array(N), a = new Float32Array(N);
  // The painted cell: which way it faces, its light, what is covered.
  const paint = new Float32Array(W * H * 4);
  // One set of ragged noise serves every cell, turned about.
  const wx = fbm(MW, MH, 8401, 26, 4), wy = fbm(MW, MH, 8402, 26, 4);
  const brush = stamps(new Rng(8404), 10);
  const WIDE = [0.15, 0.75, 0.4, 1, 0, 0.55, 0.85, 0.3];
  for (let c = 0; c < CLOUD_KINDS; c++) {
    const rng = new Rng(8601 + c * 31);
    const h = heapUp(8301 + c * 17, WIDE[c]);
    // Push the rounds about, so none is a ball: the heap is read through ragged noise.
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        const i = y * MW + x, q = c & 1 ? N - 1 - i : i;
        const k = Math.min(1, Math.max(0, (y - 13) / 15));
        const sx = Math.round(x + (wx[q] - 0.5) * 15 * k), sy = Math.round(y + (wy[q] - 0.5) * 13 * k);
        const o = Math.min(MH - 1, Math.max(0, sy)) * MW + Math.min(MW - 1, Math.max(0, sx));
        fine[i] = h.z[o];
        a[i] = h.a[o];
      }
    }
    // Rounds melt into each other where they meet; the broad shape is what the big dabs follow.
    blur(fine, MW, MH, 2, tmp);
    broad.set(fine);
    blur(fine, MW, MH, 1, tmp);
    blur(broad, MW, MH, 6, tmp);
    blur(broad, MW, MH, 4, tmp);
    blur(a, MW, MH, 1, tmp);

    const grad = (f: Float32Array, i: number, out: [number, number]) => {
      out[0] = -(f[i + 2] - f[i - 2]) / 4;
      out[1] = -(f[i + 2 * MW] - f[i - 2 * MW]) / 4;
    };
    const g1: [number, number] = [0, 0], g2: [number, number] = [0, 0];
    // The ground under the brush: the broad shape in one flat tone, so no sky shows between the dabs.
    paint.fill(0);
    for (let y = 2; y < MH - 2; y++) {
      for (let x = 2; x < MW - 2; x++) {
        const i = y * MW + x;
        if (a[i] < 0.7) continue;
        grad(broad, i, g1);
        const gl = Math.hypot(g1[0], g1[1], 0.62), light = 0.2 + clamp01((y - 12) / (MH * 0.5)) * 0.5;
        for (let k = 0; k < 4; k++) paint.set([g1[0] / gl, g1[1] / gl, light, 1], ((y * 2 + (k >> 1)) * W + x * 2 + (k & 1)) * 4);
      }
    }
    /** One dab at (x, y) of the model, `long` by `wide` pixels of the sheet; `detail`: how much of the small rounds it shows. */
    const dab = (x: number, y: number, long: number, wide: number, detail: number, load: number, level = false) => {
      const mi = Math.min(MH - 3, Math.max(2, Math.round(y))) * MW + Math.min(MW - 3, Math.max(2, Math.round(x)));
      grad(broad, mi, g1);
      grad(fine, mi, g2);
      const gx = g1[0] * (1 - detail) + g2[0] * detail + (rng.next() - 0.5) * 0.22, gy = g1[1] * (1 - detail) + g2[1] * detail + (rng.next() - 0.5) * 0.22;
      const gl = Math.hypot(gx, gy, 0.62);
      const nx = gx / gl, ny = gy / gl;
      // (At its outline there is no crease, only sky behind it.)
      const high = clamp01((y - 12) / (MH * 0.5)), crease = (broad[mi] - fine[mi]) * clamp01((a[mi] - 0.75) * 4);
      const light = clamp01(0.2 + high * 0.68 - Math.max(0, crease) * 0.1 * detail + Math.min(4, Math.max(0, -crease)) * 0.05 * detail + (rng.next() - 0.5) * 0.08);
      // The brush goes round the form; along the foot it is dragged level.
      const turn = level ? (rng.next() - 0.5) * 0.12 : Math.atan2(gy, gx) + Math.PI / 2 + (rng.next() - 0.5) * 0.9;
      const cs = Math.cos(turn), sn = Math.sin(turn);
      const st = brush[Math.floor(rng.next() * brush.length)], flip = rng.next() < 0.5 ? -1 : 1;
      const X = x * 2, Y = y * 2, hl = long / 2, hw = wide / 2;
      const ex = Math.abs(cs) * hl + Math.abs(sn) * hw, ey = Math.abs(sn) * hl + Math.abs(cs) * hw;
      const x0 = Math.max(0, Math.floor(X - ex)), x1 = Math.min(W - 1, Math.ceil(X + ex)), y0 = Math.max(0, Math.floor(Y - ey)), y1 = Math.min(H - 1, Math.ceil(Y + ey));
      for (let j = y0; j <= y1; j++) {
        for (let i = x0; i <= x1; i++) {
          const dx = i - X, dy = j - Y;
          const u = ((dx * cs + dy * sn) / hl) * flip * 0.5 + 0.5, v = ((dy * cs - dx * sn) / hw) * 0.5 + 0.5;
          if (u <= 0 || u >= 1 || v <= 0 || v >= 1) continue;
          const m = st[Math.floor(v * STAMP_H) * STAMP_W + Math.floor(u * STAMP_W)] * load;
          if (m <= 0) continue;
          const o = (j * W + i) * 4, was = paint[o + 3], now = was + (1 - was) * m, k = m / Math.max(now, 1e-4);
          paint[o] += (nx - paint[o]) * k;
          paint[o + 1] += (ny - paint[o + 1]) * k;
          paint[o + 2] += (light - paint[o + 2]) * k;
          paint[o + 3] = now;
        }
      }
    };
    /** Dabs strewn over the heap, none where there is no cloud; `edge`: only near its outline. */
    const strew = (count: number, long: number, wide: number, detail: number, load: number, edge = false) => {
      for (let n = 0; n < count; n++) {
        const x = 4 + rng.next() * (MW - 8), y = 10 + rng.next() * (MH - 14), cover = a[Math.floor(y) * MW + Math.floor(x)];
        if (edge ? cover < 0.12 || cover > 0.9 : cover < 0.55) continue;
        const s = 0.7 + rng.next() * 0.6;
        dab(x, y, long * s, wide * s, detail, load);
      }
    };
    strew(420, 56, 30, 0.2, 0.9);
    strew(1500, 30, 16, 0.8, 0.8);
    strew(2300, 16, 9, 1, 0.75);
    strew(1700, 20, 9, 0.6, 0.7, true);
    // The foot: level, thin, run out past the heap at both ends.
    let left = MW, right = 0;
    for (let x = 0; x < MW; x++) if (a[(BASE + 5) * MW + x] > 0.5) { left = Math.min(left, x); right = Math.max(right, x); }
    for (let n = 0; n < 70; n++) {
      const u = rng.next() * 1.24 - 0.12, away = Math.max(0, Math.abs(u - 0.5) - 0.5);
      dab(left + (right - left) * u, BASE + 1 + rng.next() * 6 + away * 24, 60 + rng.next() * 80, 6 + rng.next() * 7, 0.1, 0.4 - away * 1.7, true);
    }

    const ox = (c % CLOUD_COLS) * W, oy = Math.floor(c / CLOUD_COLS) * H;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = (y * W + x) * 4, o = ((oy + y) * SW + ox + x) * 4;
        // Thinner towards the flat base, which has no edge to it, and nothing at the cell's own border.
        const rim = clamp01((Math.min(x, W - 1 - x, H - 1 - y) - 2) / 10), foot = clamp01((y - 27) / 13);
        out[o] = Math.round(clamp01(paint[p] * 0.5 + 0.5) * 255);
        out[o + 1] = Math.round(clamp01(paint[p + 1] * 0.5 + 0.5) * 255);
        out[o + 2] = Math.round(paint[p + 2] * 255);
        out[o + 3] = Math.round(clamp01(paint[p + 3] * 1.06) * foot * rim * 255);
      }
    }
  }
  cached = out;
  return out;
}
