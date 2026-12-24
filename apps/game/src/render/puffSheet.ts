// Smoke and dust as billows, not blots: four round heaps with a surface that
// faces every way, deep creases and a ragged edge, modelled once at load
// (heapPaint) into one sheet. A burst is a score of these, each lit by the sun
// and by the fire inside it, turning a little and eaten away from its thin
// parts as it ages. No three.js in here, so Node can test it.
//
// Channels: R and G which way the surface faces (right and up, 0.5: neither),
// B how much light reaches it (0: the bottom of a crease), A how thick it is
// there (cut higher and higher as the billow dies).

import { Rng } from "@keepfall/core";
import { Heap, blur, clamp01, fbm } from "./heapPaint";

export const PUFF_CELL = 256;
/** Cells across and down. */
export const PUFF_GRID = 2;

let cached: Uint8Array | null = null;

/** The sheet: RGBA, PUFF_GRID by PUFF_GRID cells. */
export function puffSheet(): Uint8Array {
  if (cached) return cached;
  const C = PUFF_CELL, S = C * PUFF_GRID, N = C * C, mid = C / 2;
  const out = new Uint8Array(S * S * 4);
  const tmp = new Float32Array(N), broad = new Float32Array(N), z = new Float32Array(N), a = new Float32Array(N);
  const wx = fbm(C, C, 8601, 52, 4), wy = fbm(C, C, 8602, 52, 4), rag = fbm(C, C, 8603, 30, 4);
  for (let c = 0; c < PUFF_GRID * PUFF_GRID; c++) {
    const rng = new Rng(8610 + c * 13);
    const h = new Heap(C, C);
    // One round in the middle and four or five leaning on it, each budding all over.
    h.bud(rng, mid, mid, 0, 56, 2, -1e9, 0, 6.283);
    const n = 4 + (c & 1), turn = rng.next() * 6.28;
    for (let i = 0; i < n; i++) {
      const t = turn + (i / n) * 6.283 + (rng.next() - 0.5) * 0.6, d = 38 + rng.next() * 16;
      h.bud(rng, mid + Math.cos(t) * d, mid + Math.sin(t) * d, -14 + rng.next() * 12, 34 + rng.next() * 12, 1, -1e9, 0, 6.283);
    }
    for (let y = 0; y < C; y++) {
      for (let x = 0; x < C; x++) {
        const i = y * C + x, q = c & 1 ? N - 1 - i : i;
        const sx = Math.round(x + (wx[q] - 0.5) * 26), sy = Math.round(y + (wy[q] - 0.5) * 26);
        const o = Math.min(C - 1, Math.max(0, sy)) * C + Math.min(C - 1, Math.max(0, sx));
        z[i] = h.z[o];
        a[i] = h.a[o];
      }
    }
    blur(z, C, C, 4, tmp);
    broad.set(z);
    blur(z, C, C, 3, tmp);
    blur(broad, C, C, 11, tmp);
    blur(broad, C, C, 7, tmp);
    blur(a, C, C, 9, tmp);
    blur(a, C, C, 7, tmp);
    const ox = (c % PUFF_GRID) * C, oy = Math.floor(c / PUFF_GRID) * C;
    for (let y = 0; y < C; y++) {
      for (let x = 0; x < C; x++) {
        const i = y * C + x, q = c & 1 ? N - 1 - i : i, o = ((oy + y) * S + ox + x) * 4;
        const l = i - (x > 1 ? 2 : 0), r = i + (x < C - 2 ? 2 : 0), d = i - (y > 1 ? 2 * C : 0), t = i + (y < C - 2 ? 2 * C : 0);
        const gx = -(z[r] - z[l]) / 4, gy = -(z[t] - z[d]) / 4, gl = Math.hypot(gx, gy, 1.25);
        const crease = broad[i] - z[i];
        const far = Math.hypot(x + 0.5 - mid, y + 0.5 - mid) / mid;
        // Thickest in the middle, thinned by the noise, nothing at the cell's border.
        const thick = clamp01(a[i] * (0.86 - far * far * 0.5) + (rag[q] - 0.5) * 1.15 * a[i]) * clamp01((1 - far) / 0.12);
        out[o] = Math.round(clamp01((gx / gl) * 0.5 + 0.5) * 255);
        out[o + 1] = Math.round(clamp01((gy / gl) * 0.5 + 0.5) * 255);
        out[o + 2] = Math.round(clamp01(0.62 - Math.max(0, crease) * 0.027 + Math.max(0, -crease) * 0.03) * 255);
        out[o + 3] = Math.round(thick * 255);
      }
    }
  }
  cached = out;
  return out;
}
