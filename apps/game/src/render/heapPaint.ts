// How the clouds and the smoke are modelled before they are painted: a heap of
// rounds with smaller rounds budding all over the near side of each, kept as a
// height field (how far the surface stands out towards you). The heap is then
// read through ragged noise, so that nothing in it is a ball, and melted a
// little where rounds meet. cloudSheet.ts and puffSheet.ts turn it into
// textures. No three.js in here, so Node can test it.

import { Rng } from "@keepfall/core";

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** Blur a w by h field in place: a running mean over r pixels to each side, across then down. */
export function blur(f: Float32Array, w: number, h: number, r: number, tmp: Float32Array) {
  const n = r * 2 + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) s += f[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = s / n;
      s += f[row + Math.min(w - 1, x + r + 1)] - f[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      f[y * w + x] = s / n;
      s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
}

/** Noise in 0..1 over a w by h field, a few octaves, `cell` pixels to its broadest lump. */
export function fbm(w: number, h: number, seed: number, cell: number, octaves: number): Float32Array {
  const rng = new Rng(seed);
  const f = new Float32Array(w * h);
  let amp = 0.5, sum = 0;
  for (let o = 0; o < octaves; o++) {
    const c = cell / Math.pow(2, o), nx = Math.ceil(w / c) + 2, ny = Math.ceil(h / c) + 2;
    const g = new Float32Array(nx * ny);
    for (let i = 0; i < g.length; i++) g[i] = rng.next();
    for (let y = 0; y < h; y++) {
      const v = y / c, yi = Math.floor(v), fy = v - yi, sy = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < w; x++) {
        const u = x / c, xi = Math.floor(u), fx = u - xi, sx = fx * fx * (3 - 2 * fx);
        const q = yi * nx + xi;
        const a = g[q] + (g[q + 1] - g[q]) * sx, b = g[q + nx] + (g[q + nx + 1] - g[q + nx]) * sx;
        f[y * w + x] += (a + (b - a) * sy) * amp;
      }
    }
    sum += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < f.length; i++) f[i] /= sum;
  return f;
}

export class Heap {
  /** How far the surface stands out towards you (pixels), and what is covered. */
  readonly z: Float32Array;
  readonly a: Float32Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.z = new Float32Array(w * h).fill(-60);
    this.a = new Float32Array(w * h);
  }

  /** One round: a ball at (x, y, z) in pixels, nothing of it below `base`. */
  ball(x: number, y: number, z: number, r: number, base = -1e9) {
    const { w, h } = this;
    const x0 = Math.max(1, Math.floor(x - r - 1)), x1 = Math.min(w - 2, Math.ceil(x + r + 1));
    const y0 = Math.max(1, Math.floor(Math.max(base - 2, y - r - 1))), y1 = Math.min(h - 2, Math.ceil(y + r + 1));
    for (let j = y0; j <= y1; j++) {
      const dy = j + 0.5 - y;
      for (let i = x0; i <= x1; i++) {
        const dx = i + 0.5 - x, d2 = dx * dx + dy * dy;
        if (d2 > r * r) continue;
        const o = j * w + i, top = z + Math.sqrt(r * r - d2);
        this.a[o] = 1;
        if (top > this.z[o]) this.z[o] = top;
      }
    }
  }

  /** A round with rounds budding from it, `depth` times over. `low` and `arc`: the angles they bud between (from low, anticlockwise from the right). */
  bud(rng: Rng, x: number, y: number, z: number, r: number, depth: number, base = -1e9, low = -0.5, arc = 4.14) {
    this.ball(x, y, z, r, base);
    if (depth === 0) return;
    const n = depth === 2 ? 17 : 9;
    for (let i = 0; i < n; i++) {
      const a = low + rng.next() * arc, out = Math.sqrt(rng.next()) * 0.96;
      const s = r * (0.3 + rng.next() * 0.24) * (depth === 2 ? 1 : 1.12);
      const cx = x + Math.cos(a) * r * out * 0.94, cy = y + Math.sin(a) * r * out * 0.92;
      if (cy < base - s * 0.2) continue;
      this.bud(rng, cx, cy, z + Math.sqrt(1 - out * out) * r * 0.8, s, depth - 1, base, low, arc);
    }
  }
}
