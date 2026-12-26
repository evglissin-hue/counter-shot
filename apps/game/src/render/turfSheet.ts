// The ground seen from above: one tileable texture of brush strokes, painted
// once at load from a seed. Grass in tufts of tapered blades, combed one way
// more than another and lying over each other; and, in a channel of its own,
// the earth between: crumbs, stones and cracks. The terrain material lays it
// down at three sizes, so near ground is blades, a field further off is dabs
// of the brush and a hillside broad strokes, and nothing is ever a smear. It
// lives apart from three.js so Node can test it.
//
// Channels: R how light this stroke is (0.5: as the ground's colour has it),
// G how dry (0.5: even), B how light the earth is here, A how high the grass
// stands (0: a gap between the tufts, 1: a blade's tip on top), which gives
// every edge between grass and earth the outline of grass.

import { Rng } from "@keepfall/core";

export const TURF_SIZE = 512;

const S = TURF_SIZE;

interface Layers {
  v: Float32Array;
  dry: Float32Array;
  earth: Float32Array;
  h: Float32Array;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** One blade from its root along a slightly bent spine: dark at the foot, light at the tip, wrapped over the sheet's edges. */
function blade(L: Layers, x: number, y: number, ang: number, len: number, wide: number, bend: number, value: number, dry: number) {
  const steps = Math.max(4, Math.ceil(len * 1.15));
  let a = ang, px = x, py = y;
  const d = len / steps;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    a = ang + bend * t * t;
    px += Math.cos(a) * d;
    py += Math.sin(a) * d;
    const w = wide * (t < 0.25 ? 0.7 + t * 1.2 : 1 - ((t - 0.25) / 0.75) * 0.82);
    const nx = -Math.sin(a), ny = Math.cos(a);
    const r = Math.ceil(w + 0.6);
    const light = value * (0.62 + 0.5 * t), high = 0.35 + 0.65 * t;
    for (let k = -r; k <= r; k++) {
      const cov = clamp01(w - Math.abs(k) + 0.5) * 0.92;
      if (cov <= 0) continue;
      const ix = ((Math.floor(px + nx * k) % S) + S) % S, iy = ((Math.floor(py + ny * k) % S) + S) % S;
      const o = iy * S + ix;
      // One side of a blade is lighter than the other.
      const lit = light * (k * (ny + nx) > 0 ? 0.92 : 1.08);
      L.v[o] += (lit - L.v[o]) * cov;
      L.dry[o] += (dry - L.dry[o]) * cov;
      L.h[o] += (high - L.h[o]) * cov;
    }
  }
}

/** A stone or a crumb of earth: a lit top and a dark foot. */
function crumb(e: Float32Array, x: number, y: number, r: number, value: number, squash: number) {
  const R = Math.ceil(r + 2);
  for (let j = -R; j <= R; j++) {
    for (let i = -R; i <= R; i++) {
      const d = Math.hypot(i, j / squash) / r;
      if (d > 1.35) continue;
      const o = ((((Math.floor(y) + j) % S) + S) % S) * S + ((((Math.floor(x) + i) % S) + S) % S);
      if (d <= 1) {
        const lit = value * (1 - 0.34 * clamp01((i + j) / (r * 2) + 0.5));
        e[o] += (lit - e[o]) * clamp01((1 - d) * r + 0.3);
      } else if (i + j > 0) e[o] *= 0.8;
    }
  }
}

/** A crack in dry earth: a thin dark wandering line. */
function crack(e: Float32Array, rng: Rng, x: number, y: number, ang: number, len: number) {
  let a = ang;
  for (let i = 0; i < len; i++) {
    a += (rng.next() - 0.5) * 0.7;
    x += Math.cos(a);
    y += Math.sin(a);
    const o = ((((Math.floor(y)) % S) + S) % S) * S + ((((Math.floor(x)) % S) + S) % S);
    e[o] *= 0.62;
  }
}

/** Smooth noise that wraps: `cells` cells across the sheet. */
function field(rng: Rng, cells: number): (x: number, y: number) => number {
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < g.length; i++) g[i] = rng.next();
  return (x, y) => {
    const u = (x / S) * cells, v = (y / S) * cells;
    const xi = Math.floor(u), yi = Math.floor(v);
    const fx = u - xi, fy = v - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) => g[(((j % cells) + cells) % cells) * cells + (((i % cells) + cells) % cells)];
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
}

let cached: Uint8Array | null = null;

/** The sheet, RGBA, painted on first use. */
export function turfSheet(): Uint8Array {
  if (cached) return cached;
  const rng = new Rng(8201);
  const L: Layers = { v: new Float32Array(S * S), dry: new Float32Array(S * S), earth: new Float32Array(S * S), h: new Float32Array(S * S) };
  const n1 = field(rng, 9), n2 = field(rng, 31), n3 = field(rng, 96), comb = field(rng, 5), thin = field(rng, 13);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const o = y * S + x;
      L.v[o] = 0.26 + n2(x, y) * 0.08;
      L.dry[o] = 0.42;
      L.earth[o] = 0.36 + n1(x, y) * 0.14 + n2(x, y) * 0.16 + n3(x, y) * 0.14;
    }
  }
  // Earth: crumbs everywhere, a few stones, some cracks.
  for (let i = 0; i < 46; i++) crack(L.earth, rng, rng.next() * S, rng.next() * S, rng.next() * 6.28, 24 + rng.next() * 60);
  for (let i = 0; i < 1500; i++) crumb(L.earth, rng.next() * S, rng.next() * S, 1.1 + rng.next() * 1.9, 0.44 + rng.next() * 0.26, 0.7 + rng.next() * 0.3);
  for (let i = 0; i < 90; i++) crumb(L.earth, rng.next() * S, rng.next() * S, 3 + rng.next() * 4.5, 0.6 + rng.next() * 0.22, 0.62 + rng.next() * 0.3);
  // Grass: tufts on a jittered grid, each a fan of blades about the way the grass is combed there.
  const N = 44, step = S / N;
  const order: Array<[number, number]> = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) order.push([i, j]);
  for (let i = order.length - 1; i > 0; i--) {
    const k = Math.floor(rng.next() * (i + 1));
    [order[i], order[k]] = [order[k], order[i]];
  }
  for (const [i, j] of order) {
    const x = (i + rng.next()) * step, y = (j + rng.next()) * step;
    if (rng.next() > 0.5 + thin(x, y) * 0.9) continue;
    const way = -1.1 + (comb(x, y) - 0.5) * 3.4 + (rng.next() - 0.5) * 0.8;
    const tone = 0.42 + rng.next() * 0.24, dryT = clamp01(0.5 + (n1(x, y) - 0.5) * 1.1 + (rng.next() - 0.5) * 0.5);
    const n = 9 + Math.floor(rng.next() * 6), size = 16 + rng.next() * 15;
    for (let k = 0; k < n; k++) {
      const f = (k / (n - 1) - 0.5) * 2;
      blade(L, x + (rng.next() - 0.5) * 11, y + (rng.next() - 0.5) * 11, way + f * 0.66 + (rng.next() - 0.5) * 0.34, size * (1 - Math.abs(f) * 0.3) * (0.7 + rng.next() * 0.55), 0.72 + rng.next() * 0.62, f * 0.4 + (rng.next() - 0.5) * 0.7, tone * (0.86 + rng.next() * 0.3), clamp01(dryT + (rng.next() - 0.5) * 0.35));
    }
  }
  const out = new Uint8Array(S * S * 4);
  for (let o = 0; o < S * S; o++) {
    out[o * 4] = Math.round(clamp01(L.v[o] * 1.12) * 255);
    out[o * 4 + 1] = Math.round(clamp01(L.dry[o]) * 255);
    out[o * 4 + 2] = Math.round(clamp01(L.earth[o]) * 255);
    out[o * 4 + 3] = Math.round(clamp01(L.h[o]) * 255);
  }
  cached = out;
  return out;
}
