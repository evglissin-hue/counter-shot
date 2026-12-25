// Billows in three dimensions, for a body of smoke one looks into: round
// lumps on round lumps (cells turned inside out, three sizes of them), 32 a
// side, joining itself on every side. Made once, the same on every device; the
// numbers here are plain, so Node can test them.

import { Rng } from "@keepfall/core";

export const PUFF_NOISE = 32;
/** Cells along a side of each size of lump, and its share. */
const LUMPS: Array<[number, number]> = [[3, 0.6], [6, 0.27], [12, 0.13]];

/** Nearness to the nearest of `cells` cubed points strewn one to a cell, over a side that joins itself (1 at a point, 0 a cell away). */
function lumps(cells: number, rng: Rng): (x: number, y: number, z: number) => number {
  const pts = new Float32Array(cells * cells * cells * 3);
  for (let i = 0; i < pts.length; i++) pts[i] = rng.next();
  const wrap = (q: number) => ((q % cells) + cells) % cells;
  return (x, y, z) => {
    const X = x * cells, Y = y * cells, Z = z * cells;
    const ix = Math.floor(X), iy = Math.floor(Y), iz = Math.floor(Z);
    let best = 9;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const o = (wrap(iz + c) * cells * cells + wrap(iy + b) * cells + wrap(ix + a)) * 3;
          const dx = ix + a + pts[o] - X, dy = iy + b + pts[o + 1] - Y, dz = iz + c + pts[o + 2] - Z;
          best = Math.min(best, dx * dx + dy * dy + dz * dz);
        }
    return 1 - Math.min(1, Math.sqrt(best));
  };
}

/** The billows, 0 to 255 each, x innermost. */
export function puffNoise(): Uint8Array {
  const N = PUFF_NOISE, rng = new Rng(0x9d2c);
  const v = new Float32Array(N * N * N);
  const layers = LUMPS.map(([cells, share]): [(x: number, y: number, z: number) => number, number] => [lumps(cells, rng), share]);
  let min = Infinity, max = -Infinity;
  for (let k = 0, i = 0; k < N; k++)
    for (let j = 0; j < N; j++)
      for (let q = 0; q < N; q++, i++) {
        let s = 0;
        for (const [f, share] of layers) s += f(q / N, j / N, k / N) * share;
        v[i] = s;
        if (s < min) min = s;
        if (s > max) max = s;
      }
  return Uint8Array.from(v, (s) => Math.round(((s - min) / (max - min)) * 255));
}

/** How far thin smoke is broken up: how much of a billow is there for a thickness of 0 to 255 (over 1: all of it, and its hollows filled). */
export const billowed = (thick: number): number => Math.min(1.3, 0.55 + (thick / 255) * 0.75);
/** What is left of smoke of that sort on the whole, once its billows are cut out of it (the drawing makes it up again, so it hides what it should). */
export const billowShare = (c: number): number => Math.max(0.15, 0.461 + 0.7 * (c - 1));
/** The billow at a point: `n` (0 to 1) from the noise, `c` from billowed(). */
export const billowAt = (n: number, c: number): number => Math.min(1, Math.max(0, (n - (1 - c)) / c));
