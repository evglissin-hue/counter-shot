// Clouds as a painter builds them: a heap of rounds on a flat base, big ones
// first, smaller ones budding from their tops. Each is drawn once at load into
// a cell of one sheet, not as a colour but as a shape (which way its surface
// faces, how high up and how deep in a crease each point is), so any sun can
// light it. No three.js in here, so Node can test it.
//
// Channels: R and G which way the surface faces (right and up, 0.5: neither;
// the rest is towards you), B how much light reaches it (creases and the flat
// base are dark), A what is covered, soft at the edge.

import { Rng } from "@keepfall/core";
import { Heap, blur, clamp01, fbm } from "./heapPaint";

export const CLOUD_COLS = 2;
export const CLOUD_ROWS = 4;
export const CLOUD_CELL_W = 512;
export const CLOUD_CELL_H = 256;
export const CLOUD_KINDS = CLOUD_COLS * CLOUD_ROWS;

const W = CLOUD_CELL_W;
const H = CLOUD_CELL_H;

/** Heap one cloud. `wide` 0..1: from a tall heap to a long low bank. */
function heapUp(seed: number, wide: number): Heap {
  const rng = new Rng(seed);
  const h = new Heap(W, H);
  const base = 30;
  const lobes = 4 + Math.floor(wide * 4 + rng.next() * 1.5);
  const span = W * (0.46 + wide * 0.22);
  const peak = (rng.next() - 0.5) * 0.6;
  for (let i = 0; i < lobes; i++) {
    const u = (i / (lobes - 1)) * 2 - 1;
    const hump = Math.max(0.14, 1 - Math.pow(Math.abs(u - peak), 1.5) * 0.85) * (0.75 + rng.next() * 0.35);
    const r = H * (0.11 + (0.2 - wide * 0.08) * hump);
    const x = W / 2 + (u * span) / 2 + (rng.next() - 0.5) * 26;
    h.bud(rng, x, base + r * (0.28 + hump * 0.62 * (1 - wide * 0.4)), rng.next() * 16 - u * u * 26, r, 2, base + rng.next() * 4);
  }
  // Its foot runs out thin at each end.
  for (let i = 0; i < 22; i++) {
    const u = (rng.next() * 2 - 1) * 0.98;
    h.ball(W / 2 + (u * span) / 1.75, base + 3 + rng.next() * 7, -34, 6 + rng.next() * 9 * (1 - Math.abs(u) * 0.5), base);
  }
  return h;
}

let cached: Uint8Array | null = null;

/** The sheet: RGBA, CLOUD_COLS by CLOUD_ROWS cells, each cell's foot at its bottom (texture order: the first row at the bottom). */
export function cloudSheet(): Uint8Array {
  if (cached) return cached;
  const SW = W * CLOUD_COLS, N = W * H;
  const out = new Uint8Array(SW * H * CLOUD_ROWS * 4);
  const tmp = new Float32Array(N), broad = new Float32Array(N), z = new Float32Array(N), a = new Float32Array(N);
  // One set of ragged noise serves every cell, turned about.
  const wx = fbm(W, H, 8401, 46, 4), wy = fbm(W, H, 8402, 46, 4), rag = fbm(W, H, 8403, 22, 4);
  const WIDE = [0.15, 0.75, 0.4, 1, 0, 0.55, 0.85, 0.3];
  for (let c = 0; c < CLOUD_KINDS; c++) {
    const h = heapUp(8301 + c * 17, WIDE[c]);
    // Push the rounds about, so none is a ball: the heap is read through ragged noise.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, q = c & 1 ? N - 1 - i : i;
        const k = Math.min(1, Math.max(0, (y - 26) / 30));
        const sx = Math.round(x + (wx[q] - 0.5) * 26 * k), sy = Math.round(y + (wy[q] - 0.5) * 22 * k);
        const o = Math.min(H - 1, Math.max(0, sy)) * W + Math.min(W - 1, Math.max(0, sx));
        z[i] = h.z[o];
        a[i] = h.a[o];
      }
    }
    // Rounds melt into each other where they meet.
    blur(z, W, H, 2, tmp);
    broad.set(z);
    blur(z, W, H, 2, tmp);
    blur(broad, W, H, 11, tmp);
    blur(broad, W, H, 7, tmp);
    blur(a, W, H, 3, tmp);
    blur(a, W, H, 2, tmp);
    const ox = (c % CLOUD_COLS) * W, oy = Math.floor(c / CLOUD_COLS) * H;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x, q = c & 1 ? N - 1 - i : i, o = ((oy + y) * SW + ox + x) * 4;
        const l = i - (x > 1 ? 2 : 0), r = i + (x < W - 2 ? 2 : 0), d = i - (y > 1 ? 2 * W : 0), t = i + (y < H - 2 ? 2 * W : 0);
        const gx = -(z[r] - z[l]) / 4, gy = -(z[t] - z[d]) / 4, gl = Math.hypot(gx, gy, 1.2);
        const high = clamp01((y - 24) / (H * 0.5));
        const crease = broad[i] - z[i];
        const light = clamp01(0.3 + high * 0.66 - Math.max(0, crease) * 0.024 + Math.max(0, -crease) * 0.02);
        const edge = clamp01((a[i] + (rag[q] - 0.5) * 0.85 - 0.26) / 0.56);
        out[o] = Math.round(clamp01((gx / gl) * 0.5 + 0.5) * 255);
        out[o + 1] = Math.round(clamp01((gy / gl) * 0.5 + 0.5) * 255);
        out[o + 2] = Math.round(light * 255);
        // Thinner towards the flat base, which has no edge to it, and nothing at the cell's own border.
        const rim = clamp01((Math.min(x, W - 1 - x, H - 1 - y) - 2) / 10);
        out[o + 3] = Math.round(edge * edge * (3 - 2 * edge) * clamp01((y - 20 - rag[q] * 14) / 24) * rim * 255);
      }
    }
  }
  cached = out;
  return out;
}
