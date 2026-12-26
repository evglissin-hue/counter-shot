// Where mist lies in the valley: cold air runs down and stands in whatever is
// hollow, over the stream and along the foot of the hills, and leaves the
// crests bare. The land is smoothed out once at load; the mist's surface is
// that smooth land and a little more, so it is deep where the land dips under
// it and gone where the land stands above it. No three.js in here, so Node can
// test it. The sky's haze (sky.ts) puts it in the air.

import { MID_Z, valleyHeight } from "@keepfall/content";
import { blur } from "./heapPaint";

/** The square the mist is worked out in: texels, metres to a texel, and its corner. */
export const MIST = { n: 96, cell: 9, x0: -432, z0: MID_Z - 432 } as const;

/** How far the land is smoothed (texels to each side, twice over). */
const REACH = 2;
/** Mist is no deeper than this over the ground (m, before the mood's own depth). */
const DEEPEST = 5;
/** Round each castle and between them, where men and shots are watched, it lies low: how much of its depth is left there. */
const OPEN = 0.12;

let cached: Float32Array | null = null;

/** The level mist lies to at each texel (m), before the mood's own depth is added. */
export function mistLevel(): Float32Array {
  if (cached) return cached;
  const { n, cell, x0, z0 } = MIST;
  const land = new Float32Array(n * n), tmp = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) land[j * n + i] = valleyHeight(x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell);
  const out = land.slice();
  blur(out, n, n, REACH, tmp);
  blur(out, n, n, REACH, tmp);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = j * n + i, x = x0 + (i + 0.5) * cell, z = z0 + (j + 0.5) * cell;
      // The field the battle is fought over: a strip from castle to castle, the stream across it left out.
      const u = Math.abs(z - MID_Z);
      const field = ramp(62, 34, Math.abs(x)) * ramp(110, 92, u) * ramp(12, 26, u);
      const deep = Math.min(DEEPEST, out[o] - land[o]) * (1 - field * (1 - OPEN));
      out[o] = land[o] + deep;
    }
  }
  cached = out;
  return out;
}

/** 0 at a, 1 at b, smooth between. */
function ramp(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The level at a place (bilinear, as the texture reads it). */
export function mistAt(x: number, z: number): number {
  const L = mistLevel(), { n, cell, x0, z0 } = MIST;
  const fx = Math.min(n - 1.001, Math.max(0, (x - x0) / cell - 0.5)), fz = Math.min(n - 1.001, Math.max(0, (z - z0) / cell - 0.5));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * n + i;
  return (L[o] * (1 - u) + L[o + 1] * u) * (1 - v) + (L[o + n] * (1 - u) + L[o + n + 1] * u) * v;
}

/** How much mist (metre by metre of depth) lies along a straight way `dist` long, from `from` metres under its surface to `to` metres under it (negative: over it). */
export function mistAlong(from: number, to: number, dist: number): number {
  const a = Math.max(0, from), b = Math.max(0, to), d = to - from;
  if (Math.abs(d) < 0.02) return dist * 0.5 * (a + b);
  return (dist * (b * b - a * a)) / (2 * d);
}
