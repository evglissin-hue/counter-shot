// What flies, in strokes: a second sheet beside the billows (puffSheet.ts),
// drawn at load by the same means. Each cell stands on its foot, where the
// blow was, and points up, the way it is thrown; the drawing lays it along
// whatever way that is.
//
// Channels as on the billows' sheet: R and G which way the surface faces, B
// how much light reaches it (on a flash and a tongue of fire: how hot it is),
// A how thick it lies there (cut higher and higher as it goes). No three.js in
// here, so Node can test it.

import { Rng } from "@keepfall/core";
import { Heap, clamp01 } from "./heapPaint";
import { rags, relief, type Rags } from "./puffSheet";

export const STROKE_W = 1024;
export const STROKE_H = 512;
/** One cell (a flash takes two side by side). */
export const CELL_W = 128;
export const CELL_H = 256;

/** The cells: column, row, how many of a kind stand side by side, and how many columns each takes. */
export const STROKES = {
  /** Earth or water thrown up in fingers that break into crumbs and drops. */
  jet: { col: 0, row: 0, n: 2, wide: 1 },
  /** Dust shot out of a wall: a brush of soft points. */
  brush: { col: 2, row: 0, n: 2, wide: 1 },
  /** The star of a hard blow or of powder going off. */
  star: { col: 4, row: 0, n: 2, wide: 2 },
  /** A gun's tongue of fire. */
  tongue: { col: 0, row: 1, n: 2, wide: 1 },
  /** Blood in ropes and drops. */
  rope: { col: 2, row: 1, n: 4, wide: 1 },
  /** Dust hanging down a wall in a veil. */
  veil: { col: 6, row: 1, n: 2, wide: 1 },
} as const;
export type StrokeName = keyof typeof STROKES;

let cached: Uint8Array | null = null;

/** The sheet, RGBA. */
export function strokeSheet(): Uint8Array {
  if (cached) return cached;
  const out = new Uint8Array(STROKE_W * STROKE_H * 4);
  const noise = rags(CELL_W, CELL_H, 9000, 20);
  for (let k = 0; k < STROKES.jet.n; k++) jet(out, k * CELL_W, 0, k, noise);
  for (let k = 0; k < STROKES.brush.n; k++) brush(out, (STROKES.brush.col + k) * CELL_W, 0, k, noise);
  for (let k = 0; k < STROKES.star.n; k++) star(out, (STROKES.star.col + k * 2) * CELL_W, 0, k, noise);
  for (let k = 0; k < STROKES.tongue.n; k++) tongue(out, k * CELL_W, CELL_H, k, noise);
  for (let k = 0; k < STROKES.rope.n; k++) rope(out, (STROKES.rope.col + k) * CELL_W, CELL_H, k, noise);
  for (let k = 0; k < STROKES.veil.n; k++) veil(out, (STROKES.veil.col + k) * CELL_W, CELL_H, k, noise);
  cached = out;
  return out;
}

/** Nothing at the cell's border, whatever was drawn there. */
const inside = (x: number, y: number, w: number, h: number, rim: number) => clamp01((Math.min(x, w - 1 - x, y, h - 1 - y) - 1) / rim);

/** A handful of earth on its way: half a dozen strokes that part from one foot, each its own length, breaking up into crumbs. */
function jet(out: Uint8Array, ox: number, oy: number, k: number, noise: Rags) {
  const w = CELL_W, h = CELL_H, rng = new Rng(9100 + k * 17), H = new Heap(w, h);
  const n = 6 + (k & 1);
  for (let j = 0; j < n; j++) {
    const to = ((j + 0.5) / n - 0.5) * 96 + (rng.next() - 0.5) * 16, bow = (rng.next() - 0.5) * 20, long = (j === (n >> 1) ? 0.84 : 0.4) + rng.next() * 0.2, r0 = 5 + rng.next() * 4.5;
    const x = (s: number) => w / 2 + to * Math.pow(s, 1.25) + bow * s * (1 - s);
    for (let i = 0; i < 64; i++) {
      // Closely laid at its foot, thinning out towards its end.
      const s = Math.pow(i / 63, 0.82), r = r0 * (1 - 0.62 * s) * (0.35 + rng.next() * 0.95);
      if (rng.next() < s * s * 0.62) continue;
      H.ball(x(s) + (rng.next() - 0.5) * (5 + 9 * s), 14 + s * long * (h - 32), (rng.next() - 0.5) * 6, Math.max(1.2, r));
    }
  }
  for (let i = 0; i < 90; i++) {
    const s = 0.1 + rng.next() * 0.88;
    H.ball(w / 2 + (rng.next() - 0.5) * (16 + 92 * s), 14 + s * (h - 34), 4, 0.9 + rng.next() * rng.next() * 3.2);
  }
  relief(H, out, STROKE_W, ox, oy, { rags: noise, corner: k, drift: [12, 26], melt: 1, steep: 0.8, thick: (x, y, a, rag) => (a * (1.14 - (y / h) * 0.3) + (rag - 0.5) * 0.7 * a) * inside(x, y, w, h, 7) });
}

/** One of the soft points a stroke of dust is made of: where it stands and where it goes across the cell, how it bends (pixels), how long it is (0..1), half how wide. */
type Point = { from: number; to: number; bow: number; long: number; wide: number };

/** Dust as it is shot out of a wall: a sheaf of points close together at the foot, each its own length. */
function brush(out: Uint8Array, ox: number, oy: number, k: number, noise: Rags) {
  const rng = new Rng(9150 + k * 19), n = 9;
  dust(out, ox, oy, k, noise, 9, Array.from({ length: n }, (_, j) => {
    const u = (j + 0.5) / n - 0.5;
    return { from: 64, to: 64 + u * 112 + (rng.next() - 0.5) * 14, bow: (rng.next() - 0.5) * 20, long: (1 - Math.abs(u) * 0.8) * (0.66 + rng.next() * 0.38), wide: 4.5 + rng.next() * 4.5 };
  }));
}

/** Dust hanging down a wall in threads: the foot of the cell is where it was knocked loose, and it thins as it falls. */
function veil(out: Uint8Array, ox: number, oy: number, k: number, noise: Rags) {
  const rng = new Rng(9600 + k * 11), n = 13;
  dust(out, ox, oy, k, noise, 60, Array.from({ length: n }, (_, j) => {
    const u = (j + 0.5) / n - 0.5, x = 64 + u * 70 + (rng.next() - 0.5) * 8;
    return { from: x, to: x + (rng.next() - 0.5) * 16, bow: (rng.next() - 0.5) * 12, long: (1 - Math.abs(u) * 0.8) * (0.4 + rng.next() * 0.6), wide: 4 + rng.next() * 5 };
  }));
}

/** Paint a sheaf of points: soft all round, nothing but haze at their ends, torn along the way they go. `foot`: over how many pixels it comes up out of nothing. */
function dust(out: Uint8Array, ox: number, oy: number, k: number, noise: Rags, foot: number, points: Point[]) {
  const w = CELL_W, h = CELL_H, z = new Float32Array(w * h), row = new Float32Array(points.length * 3), fold = (v: number, n: number) => (v < n ? v : 2 * n - 1 - v);
  for (let y = 0; y < h; y++) {
    const s = clamp01((y - 9) / (h - 18));
    // Each point at this height: where it is, one over half its width, how thick it still lies.
    let n = 0;
    for (const p of points) {
      if (s >= p.long) continue;
      const u = s / p.long;
      row[n++] = p.from + (p.to - p.from) * Math.pow(s, 1.1) + p.bow * u * (1 - u);
      row[n++] = 1 / (p.wide * (0.6 + 1.7 * u) * Math.sqrt(1.04 - u));
      row[n++] = 1 - Math.pow(u, 1.7);
    }
    for (let x = 0; x < w; x++) {
      const i = y * w + x, wob = (noise.x[k ? i + w - 1 - 2 * x : i] - 0.5) * 26 * clamp01(s * 2);
      let clear = 1;
      for (let j = 0; j < n; j += 3) {
        const d = (x + wob - row[j]) * row[j + 1], q = 1 - d * d * 0.2;
        // (A bell to the eye, and nothing past its foot.)
        if (q > 0) clear *= 1 - row[j + 2] * q * q * q * q * q;
      }
      z[i] = (1 - clear) * clamp01((y - 5) / foot);
    }
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = ((oy + y) * STROKE_W + ox + x) * 4, s = y / h;
      if (z[i] === 0) continue;
      // (The noise is drawn out four times as long as it is wide, with a finer grain over it.)
      const torn = (noise.thick[((y >> 2) + 60 + k * 70) * w + (k ? w - 1 - x : x)] - 0.5) * 0.7 + (noise.thick[fold(y * 2, h) * w + fold(x * 2, w)] - 0.5) * 0.6;
      const gx = (z[i - (x > 1 ? 2 : 0)] - z[i + (x < w - 2 ? 2 : 0)]) * 2.1 - torn * 0.5, gy = (z[i - (y > 1 ? 2 * w : 0)] - z[i + (y < h - 2 ? 2 * w : 0)]) * 2.1, gl = Math.sqrt(gx * gx + gy * gy + 1);
      out[o] = Math.round(((gx / gl) * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round(((gy / gl) * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round(clamp01(0.5 + z[i] * 0.16 + torn * 0.75) * 255);
      out[o + 3] = Math.round(clamp01((z[i] * (1.12 - s * 0.62) + torn * (0.7 + s) * z[i]) * inside(x, y, w, h, 9)) * 255);
    }
}

/** The star of a blow: a ragged heart and a dozen spikes, no two alike. Hot in the middle. */
function star(out: Uint8Array, ox: number, oy: number, k: number, noise: Rags) {
  const n = CELL_H, rng = new Rng(9400 + k * 23), mid = n / 2, many = 13 + k * 2;
  const spikes = Array.from({ length: many }, (_, i) => ({ at: ((i + (rng.next() - 0.5) * 0.7) / many) * Math.PI * 2, long: i % 3 === 0 ? 0.8 + rng.next() * 0.17 : 0.42 + rng.next() * 0.3, wide: 0.085 + rng.next() * 0.075 }));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const dx = (x + 0.5 - mid) / mid, dy = (y + 0.5 - mid) / mid, r = Math.hypot(dx, dy);
      if (r >= 1) continue;
      const g = (noise.thick[y * CELL_W + (x >> 1)] - 0.5) * 2;
      let v = clamp01((0.3 + g * 0.09 - r) / 0.16);
      const a = Math.atan2(dy, dx);
      for (const s of spikes) {
        if (r >= s.long) continue;
        let d = Math.abs(a - s.at);
        if (d > Math.PI) d = Math.abs(Math.PI * 2 - d);
        if (d > 0.7) continue;
        // Straight-sided: as wide at its foot as the heart, a point at its end.
        const u = r / s.long;
        v = Math.max(v, clamp01((s.wide * (1 - u) * (1 + g * 0.5) - d * r) / (0.012 + 0.03 * (1 - u))) * (1 - u * 0.25));
      }
      const o = ((oy + y) * STROKE_W + ox + x) * 4;
      out[o] = out[o + 1] = 128;
      out[o + 2] = Math.round(clamp01(1.08 - r * 1.25 + g * 0.1) * 255);
      out[o + 3] = Math.round(clamp01(v) * inside(x, y, n, n, 5) * 255);
    }
}

/** A gun's fire: a hot root and half a dozen tongues torn off at different lengths. */
function tongue(out: Uint8Array, ox: number, oy: number, k: number, noise: Rags) {
  const w = CELL_W, h = CELL_H, rng = new Rng(9500 + k * 31);
  const licks = Array.from({ length: 6 }, (_, i) => ({ to: (i / 5 - 0.5) * 74 + (rng.next() - 0.5) * 16, long: (i === 2 || i === 3 ? 0.86 : 0.5) + rng.next() * 0.13, wide: 13 + rng.next() * 8, bow: (rng.next() - 0.5) * 26 })), row = new Float32Array(licks.length * 2);
  for (let y = 0; y < h; y++) {
    const s = (y - 8) / (h - 16);
    // Each tongue at this height: where it is and half as wide as it is (narrow at the bore, full a third of the way out, drawn to a point).
    let n = 0;
    for (const l of licks) {
      if (s < 0 || s >= l.long) continue;
      const u = s / l.long;
      row[n++] = w / 2 + l.to * Math.pow(u, 1.25) + l.bow * u * (1 - u);
      row[n++] = l.wide * (0.42 + 1.5 * u) * Math.pow(1 - u, 0.75);
    }
    for (let x = 0; x < w; x++) {
      const i = y * w + (k ? w - 1 - x : x), wob = (noise.thick[i] - 0.5) * 36 * clamp01(s * 1.6);
      let v = 0;
      for (let j = 0; j < n; j += 2) v = Math.max(v, clamp01((row[j + 1] - Math.abs(x + wob - row[j])) / 7));
      const o = ((oy + y) * STROKE_W + ox + x) * 4, off = Math.abs(x + wob * 0.6 - w / 2) / (w / 2);
      out[o] = out[o + 1] = 128;
      out[o + 2] = Math.round(clamp01(1.12 - s * 0.95 - off * 0.75 + (noise.x[i] - 0.5) * 0.5) * 255);
      out[o + 3] = Math.round(v * inside(x, y, w, h, 5) * 255);
    }
  }
}

/** Blood on its way: a few ropes that thin, pull apart and end in long drops. */
function rope(out: Uint8Array, ox: number, oy: number, k: number, noise: Rags) {
  const w = CELL_W, h = CELL_H, rng = new Rng(9900 + k * 13), H = new Heap(w, h);
  const n = 3 + (k & 1);
  for (let j = 0; j < n; j++) {
    const to = ((j + 0.5) / n - 0.5) * 100 + (rng.next() - 0.5) * 20, bow = (rng.next() - 0.5) * 46, long = 0.6 + rng.next() * 0.36, r0 = 3.4 + rng.next() * 3.6;
    const x = (s: number) => w / 2 + to * Math.pow(s, 1.1) + bow * s * (1 - s), y = (s: number) => 10 + s * long * (h - 24);
    const whole = 0.34 + rng.next() * 0.26;
    for (let s = 0; s < whole; s += 0.008) H.ball(x(s), y(s), 0, r0 * (1.15 - s * 1.1) * (0.8 + 0.4 * noise.x[Math.floor(s * 200) * w + j * 9]));
    // Past that it is drops, each drawn out the way it goes, blunt in front.
    for (let s = whole + 0.03; s < 1; ) {
      const r = r0 * (0.3 + rng.next() * 0.85) * (1.1 - 0.3 * s), len = r * (1.5 + rng.next() * 4.5) / h;
      for (let q = 0; q <= 1; q += 0.1) H.ball(x(s + len * q), y(s + len * q), 0, Math.max(0.8, r * (0.3 + 0.7 * q)));
      s += len + 0.02 + rng.next() * 0.09;
    }
  }
  for (let i = 0; i < 40; i++) {
    const s = 0.12 + rng.next() * 0.86;
    H.ball(w / 2 + (rng.next() - 0.5) * (14 + 100 * s), 10 + s * (h - 26), 0, 0.9 + rng.next() * rng.next() * 2.6);
  }
  relief(H, out, STROKE_W, ox, oy, { rags: noise, corner: k, drift: [10, 16], melt: 1, steep: 0.8, thick: (x, y, a) => a * 1.25 * inside(x, y, w, h, 4) });
}
