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

/** Ragged noise over one cell, for every cell of its size: read from another corner for each, so no two are alike. */
export interface Rags {
  /** How far an outline is carried about, across and up (0..1), and how thick it lies. */
  x: Float32Array;
  y: Float32Array;
  thick: Float32Array;
}

export function rags(w: number, h: number, seed: number, cell: number): Rags {
  return { x: fbm(w, h, seed + 1, 52, 4), y: fbm(w, h, seed + 2, 52, 4), thick: fbm(w, h, seed + 3, cell, 4) };
}

/** How a heap is read into a cell of a sheet. */
export interface Relief {
  rags: Rags;
  /** Which corner the noise is read from (0 to 3). */
  corner: number;
  /** How far the noise carries its outline, across and up (pixels). */
  drift: [number, number];
  /** How thick it lies at a pixel: from where that is in the cell, how solid the heap is there (0..1, soft at its edge), and the noise there. */
  thick: (x: number, y: number, a: number, rag: number) => number;
  /** How far it is melted together (1 for small bright drops, 3 for smoke), and how steep its slopes read (lower: steeper). */
  melt?: number;
  steep?: number;
}

/** Read a heap through ragged noise into a sheet `width` across at (ox, oy): which way it faces, its light and its thickness. */
export function relief(h: Heap, out: Uint8Array, width: number, ox: number, oy: number, r: Relief) {
  const W = h.w, H = h.h, N = W * H, melt = r.melt ?? 3, steep = r.steep ?? 1.25;
  const tmp = new Float32Array(N), z = new Float32Array(N), a = new Float32Array(N);
  const at = (x: number, y: number) => (r.corner & 2 ? H - 1 - y : y) * W + (r.corner & 1 ? W - 1 - x : x);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, q = at(x, y);
      const sx = Math.round(x + (r.rags.x[q] - 0.5) * r.drift[0]), sy = Math.round(y + (r.rags.y[q] - 0.5) * r.drift[1]);
      const o = Math.min(H - 1, Math.max(0, sy)) * W + Math.min(W - 1, Math.max(0, sx));
      z[i] = h.z[o];
      a[i] = h.a[o];
    }
  blur(z, W, H, melt > 1 ? melt + 1 : 1, tmp);
  const broad = z.slice();
  blur(z, W, H, melt, tmp);
  blur(broad, W, H, melt * 4 - 1, tmp);
  blur(broad, W, H, melt * 2 + 1, tmp);
  blur(a, W, H, melt * 3, tmp);
  blur(a, W, H, melt * 2 + 1, tmp);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, o = ((oy + y) * width + ox + x) * 4;
      const l = i - (x > 1 ? 2 : 0), rt = i + (x < W - 2 ? 2 : 0), d = i - (y > 1 ? 2 * W : 0), t = i + (y < H - 2 ? 2 * W : 0);
      const gx = -(z[rt] - z[l]) / 4, gy = -(z[t] - z[d]) / 4, gl = Math.sqrt(gx * gx + gy * gy + steep * steep);
      const crease = broad[i] - z[i];
      out[o] = Math.round(clamp01((gx / gl) * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round(clamp01((gy / gl) * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round(clamp01(0.62 - Math.max(0, crease) * 0.027 + Math.max(0, -crease) * 0.03) * 255);
      out[o + 3] = Math.round(clamp01(r.thick(x, y, a[i], r.rags.thick[at(x, y)])) * 255);
    }
}

/** The sheet: RGBA, PUFF_GRID by PUFF_GRID cells. */
export function puffSheet(): Uint8Array {
  if (cached) return cached;
  const C = PUFF_CELL, S = C * PUFF_GRID, mid = C / 2;
  const out = new Uint8Array(S * S * 4), noise = rags(C, C, 8600, 30);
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
    relief(h, out, S, (c % PUFF_GRID) * C, Math.floor(c / PUFF_GRID) * C, {
      rags: noise,
      corner: c & 1 ? 3 : 0,
      drift: [26, 26],
      thick: (x, y, a, rag) => {
        // Thickest in the middle, thinned by the noise, nothing at the cell's border.
        const far = Math.hypot(x + 0.5 - mid, y + 0.5 - mid) / mid;
        return clamp01(a * (0.86 - far * far * 0.5) + (rag - 0.5) * 1.15 * a) * clamp01((1 - far) / 0.12);
      },
    });
  }
  cached = out;
  return out;
}
