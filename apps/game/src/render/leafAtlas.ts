// The leaves, needles, bark and grass that everything green wears: one texture
// of brush strokes, painted once at load from a seed (no files; the same on
// every device). A plant's crown is a few dozen squares, each showing one cell
// of this: a whole cluster of leaves, a spruce's branch with its twigs, a
// mound of gorse, a tuft of grass, ivy on a wall. It lives apart from three.js
// so Node can test it and so the far trees' cards (treeRaster) can be painted
// from the same strokes.
//
// Channels: R how light this stroke is (0.5: as the plant's own colours have
// it), G how far it leans to the plant's light colour, B what is not leaf (a
// flower: 1), A what is covered. The material cuts at A = 0.5; every mip level
// keeps the covered share of its cell (`mips`), so a crown neither thins out
// nor fills in as it goes away.

import { Rng } from "@keepfall/core";

export const ATLAS_W = 1024;
export const ATLAS_H = 512;

/** A cell of the atlas in pixels from the top left. */
export interface Cell {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Bark covers its cell; leaves are cut out of theirs. */
  solid?: boolean;
}

export const CELLS = {
  /** Two clusters of broad leaves. */
  leafA: { x: 0, y: 0, w: 256, h: 256 },
  leafB: { x: 256, y: 0, w: 256, h: 256 },
  /** Two spruce branches, the root at the bottom of the cell and the tip at its top. */
  sprayA: { x: 0, y: 256, w: 128, h: 256 },
  sprayB: { x: 128, y: 256, w: 128, h: 256 },
  /** Small leaves (birch, bushes). */
  small: { x: 256, y: 256, w: 128, h: 128 },
  /** A low rosette of fern. */
  fern: { x: 384, y: 256, w: 128, h: 128 },
  bark: { x: 256, y: 384, w: 64, h: 128, solid: true },
  birch: { x: 320, y: 384, w: 64, h: 128, solid: true },
  /** Meadow flowers on their stems (the root at the bottom, as for every tuft below). */
  meadow: { x: 384, y: 384, w: 128, h: 128 },
  /** Two tufts of grass, one of tall grass in seed, and white umbels. */
  tuftA: { x: 512, y: 0, w: 256, h: 128 },
  tuftB: { x: 768, y: 0, w: 256, h: 128 },
  /** Gorse in flower. */
  gorse: { x: 512, y: 128, w: 256, h: 256 },
  /** Ivy, thick at the foot and thinning upwards. */
  ivy: { x: 768, y: 128, w: 256, h: 256 },
  tall: { x: 512, y: 384, w: 128, h: 128 },
  umbel: { x: 640, y: 384, w: 128, h: 128 },
  /** Bare twigs: what a cluster of leaves is in winter (bareUv). */
  twigs: { x: 768, y: 384, w: 128, h: 128 },
  /** A thistle in flower. */
  thistle: { x: 896, y: 384, w: 128, h: 128 },
} satisfies Record<string, Cell>;

export type CellName = keyof typeof CELLS;

/** A cell's corner as texture coordinates (u right, v up), a pixel in from its edge. */
export function cellUv(name: CellName, u: number, v: number): [number, number] {
  const c: Cell = CELLS[name];
  return [(c.x + 1 + u * (c.w - 2)) / ATLAS_W, 1 - (c.y + c.h - 1 - v * (c.h - 2)) / ATLAS_H];
}

/** Where a leaf's texture coordinates go when its cluster stands bare: the same place in the cell of twigs. `cells`: how many cells of the leaf's size the sheet has across and up. */
export function bareUv(uv: readonly [number, number], cells: readonly [number, number]): [number, number] {
  const c = CELLS.twigs, u = uv[0] * cells[0], v = uv[1] * cells[1];
  return [(c.x + (u - Math.floor(u)) * c.w) / ATLAS_W, 1 - (c.y + c.h - (v - Math.floor(v)) * c.h) / ATLAS_H];
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

/** One cell being painted: strokes go over one another, each with a soft shade under it. */
class Canvas {
  readonly v: Float32Array;
  readonly warm: Float32Array;
  readonly bloom: Float32Array;
  readonly a: Float32Array;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    const n = w * h;
    this.v = new Float32Array(n);
    this.warm = new Float32Array(n);
    this.bloom = new Float32Array(n);
    this.a = new Float32Array(n);
  }

  /**
   * One leaf: `len` and `wid` its half length and half width in pixels, pointing along `ang` (0: right, up is negative y).
   * `sharp`: how pointed (0.5 an ellipse, 1 a lens). `under`: how much it darkens what lies beneath its edge.
   */
  leaf(cx: number, cy: number, ang: number, len: number, wid: number, value: number, warm: number, o: { sharp?: number; under?: number; bloom?: number; rib?: number } = {}) {
    const under = o.under ?? 0.34, bloom = o.bloom ?? 0, rib = o.rib ?? 0.1;
    const shape = profile(o.sharp ?? 0.75);
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const soft = under > 0 ? 3.5 : 0;
    // The box round the turned leaf and the shade under it.
    const L = len + soft, V = wid * 1.3 + soft + 0.5;
    const rx = Math.abs(dx) * L + Math.abs(dy) * V + 1, ry = Math.abs(dy) * L + Math.abs(dx) * V + 1 + (soft ? 2.2 : 0);
    const x0 = Math.max(0, Math.floor(cx - rx)), x1 = Math.min(this.w - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(this.h - 1, Math.ceil(cy + ry));
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5 - cy;
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5 - cx;
        const v = -px * dy + py * dx;
        const av = v < 0 ? -v : v;
        if (av > V + 2.2) continue;
        const i = y * this.w + x;
        if (soft > 0 && this.a[i] > 0) {
          // The shade it throws on the leaves below: the same shape a little lower down, spread out.
          const su = (px * dx + (py - 2.2) * dy) / L, sv = Math.abs(v - 2.2 * dx);
          if (su > -1 && su < 1) {
            const k = (wid * shape[((1 - su * su) * 128) | 0] + soft - sv) / (soft * 1.6);
            if (k > 0) this.v[i] *= 1 - under * (k > 1 ? 1 : k);
          }
        }
        const u = (px * dx + py * dy) / len;
        if (u <= -1 || u >= 1) continue;
        const cov = clamp01(wid * shape[((1 - u * u) * 128) | 0] * (1 - 0.28 * u) - av + 0.5);
        if (cov <= 0) continue;
        // One half of a leaf catches more light than the other; its rib is a thin dark line; its tip is lighter than its foot.
        const val = value * (v < 0 ? 1.07 : 0.93) * (0.94 + 0.12 * u) - (rib > 0 && av < 3 ? rib * Math.exp(-(v * v) / 1.6) : 0);
        const was = this.a[i];
        const out = cov + was * (1 - cov);
        const k = cov / out;
        this.v[i] = this.v[i] * (1 - k) + val * k;
        this.warm[i] = this.warm[i] * (1 - k) + warm * k;
        this.bloom[i] = this.bloom[i] * (1 - k) + bloom * k;
        this.a[i] = out;
      }
    }
  }
}

const profiles = new Map<number, Float32Array>();

/** A leaf's half width along it, by 1 - u * u in 128ths, for a pointedness. */
function profile(sharp: number): Float32Array {
  let p = profiles.get(sharp);
  if (!p) {
    p = new Float32Array(130);
    for (let i = 0; i < 130; i++) p[i] = Math.pow(i / 128, sharp);
    profiles.set(sharp, p);
  }
  return p;
}

/** One blade of grass or a stem: from its foot along a bent spine, `wide` at the foot and narrowing to its tip. */
function stalk(c: Canvas, x: number, y: number, ang: number, len: number, wide: number, bend: number, foot: number, tip: number, warm: number, narrow = 0.86) {
  const steps = Math.ceil(len), d = len / steps;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, a = ang + bend * t * t, sa = Math.sin(a), ca = Math.cos(a);
    x += ca * d;
    y += sa * d;
    const w = Math.max(0.6, wide * (1 - narrow * t * t)), r = w + 0.5;
    const value = foot + (tip - foot) * t;
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(c.w - 1, Math.floor(x + r)), y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(c.h - 1, Math.floor(y + r));
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const dx = ix + 0.5 - x, dy = iy + 0.5 - y;
        const cov = clamp01(r - Math.sqrt(dx * dx + dy * dy));
        if (cov <= 0) continue;
        const o = iy * c.w + ix, was = c.a[o], out = cov + was * (1 - cov), m = cov / out;
        const lit = value * (dy * ca - dx * sa < 0 ? 1.1 : 0.9);
        c.v[o] = c.v[o] * (1 - m) + lit * m;
        c.warm[o] = c.warm[o] * (1 - m) + warm * m;
        c.bloom[o] *= 1 - m;
        c.a[o] = out;
      }
    }
  }
  return [x, y] as const;
}

/** A tuft of grass: a fan of blades from a short line at the foot, the outer ones lower and bent over. */
function tuft(c: Canvas, seed: number, count: number, high: number) {
  const rng = new Rng(seed);
  const mid = c.w / 2, foot = c.h - 1;
  for (let i = 0; i < count; i++) {
    // From the back to the front: the tall ones stand behind.
    const back = 1 - i / count;
    const s = (rng.next() - 0.5) * 2;
    const x = mid + s * c.w * 0.27 * (1.15 - back * 0.5);
    const lean = s * 0.95 + (rng.next() - 0.5) * 0.7;
    const len = c.h * high * (0.5 + 0.44 * back) * (1 - Math.abs(s) * 0.26) * (0.8 + rng.next() * 0.3);
    stalk(c, x, foot, -Math.PI / 2 + lean * 0.7, len, 2.1 + rng.next() * 1.3, lean * 0.75, 0.2 + (1 - back) * 0.06, 0.58 + rng.next() * 0.26, clamp01(0.3 + rng.next() * 0.6));
  }
}

/** A cluster of broad leaves: the outer ones first and pointing out, so the edge is all leaf tips and the middle lies on top. */
function cluster(c: Canvas, seed: number, count: number, len: number, wid: number, sharp: number) {
  const rng = new Rng(seed);
  const R = c.w / 2;
  // The cluster's outline swells and dips: never a disc.
  const lobes = [rng.next() * 6.28, rng.next() * 6.28, rng.next() * 6.28];
  const reach = (th: number) => 0.92 + 0.045 * Math.sin(th * 3 + lobes[0]) + 0.035 * Math.sin(th * 5 + lobes[1]) + 0.02 * Math.sin(th * 2 + lobes[2]);
  for (let i = 0; i < count; i++) {
    const t = 1 - i / (count - 1); // 1 at the rim, 0 in the middle
    const th = i * 2.399963 + rng.next() * 0.7;
    const l = len * (0.78 + rng.next() * 0.44), w = wid * (0.8 + rng.next() * 0.4);
    const r = (R - 2) * reach(th) * Math.sqrt(t) - l * 0.95 * t;
    const x = R + Math.cos(th) * r, y = R + Math.sin(th) * r;
    const out = Math.atan2(y - R, x - R) + (rng.next() - 0.5) * (0.7 + (1 - t) * 3.2);
    // Lighter towards the top of the cluster and in its middle, where the leaves lie towards you.
    const up = (R - y) / R;
    const value = 0.47 + up * 0.17 + (1 - t) * 0.05 + (rng.next() - 0.5) * 0.2;
    c.leaf(x, y, out, l, w, value, clamp01(0.4 + up * 0.35 + (rng.next() - 0.5) * 0.7), { sharp });
  }
}

/** A spruce branch seen from the side or from above: twigs in pairs off a stem, each a ragged feather of needles. */
function spray(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  const mid = c.w / 2, y0 = c.h - 5, y1 = 7;
  const at = (t: number) => y0 + (y1 - y0) * t;
  // The stem, thickest at the root.
  c.leaf(mid, (y0 + y1) / 2, -Math.PI / 2, (y0 - y1) / 2, 2.4, 0.26, 0, { sharp: 0.4, under: 0, rib: 0 });
  const twigs: Array<{ t: number; side: number }> = [];
  for (let t = 0.05; t < 0.97; t += 0.041) for (const side of [-1, 1]) twigs.push({ t: t + (rng.next() - 0.5) * 0.024, side });
  // From the root to the tip, so each pair lies over the one behind it.
  for (const { t, side } of twigs) {
    if (rng.next() < 0.05) continue;
    const swell = t < 0.26 ? 0.62 + (t / 0.26) * 0.38 : 1 - ((t - 0.26) / 0.74) * 0.86;
    const L = (mid - 5) * swell * (0.8 + rng.next() * 0.28) * 1.22;
    const a = -Math.PI / 2 + side * (1.02 - t * 0.42 + (rng.next() - 0.5) * 0.18);
    const dx = Math.cos(a), dy = Math.sin(a);
    const fx = mid, fy = at(t);
    const lit = 0.4 + t * 0.12 + rng.next() * 0.12;
    c.leaf(fx + dx * L * 0.5, fy + dy * L * 0.5, a, L * 0.52, 4.6 + (1 - t) * 1.5, lit, 0.25, { sharp: 0.45, under: 0.42, rib: 0.08 });
    // Needles along both edges, lying forward.
    for (let s = 0.12; s < 1.02; s += 3.4 / Math.max(12, L)) {
      const px = fx + dx * L * s, py = fy + dy * L * s;
      for (const e of [-1, 1]) {
        const na = a + e * (0.62 + rng.next() * 0.3);
        const nl = (4.6 + rng.next() * 2.2) * (1 - s * 0.35);
        c.leaf(px + Math.cos(na) * nl, py + Math.sin(na) * nl, na, nl, 1.25, lit + 0.05 + s * 0.16 + (rng.next() - 0.5) * 0.1, clamp01(0.2 + s * 0.6), { sharp: 0.5, under: 0, rib: 0 });
      }
    }
  }
}

/** Gorse: a mound of thin spiky shoots, their tips in small yellow flower. */
function gorse(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  const R = c.w / 2;
  const tips: Array<[number, number, number]> = [];
  for (let i = 0; i < 230; i++) {
    const t = 1 - i / 229;
    const th = -Math.PI / 2 + (rng.next() - 0.5) * 4.6;
    const r = R * (0.16 + 0.62 * Math.sqrt(t)) * (0.78 + rng.next() * 0.28);
    const x = R + Math.cos(th) * r * 0.9, y = R + 22 + Math.sin(th) * r * 0.86;
    const up = (R + 22 - y) / R;
    const a = th + (rng.next() - 0.5) * 0.8, l = 13 + rng.next() * 8;
    c.leaf(x, y, a, l, 2.3 + rng.next() * 1.1, 0.4 + up * 0.2 + (rng.next() - 0.5) * 0.18, clamp01(0.3 + up * 0.4), { sharp: 0.85, under: 0.32, rib: 0 });
    if (rng.next() < 0.5 && up > -0.1) tips.push([x + Math.cos(a) * l * 0.7, y + Math.sin(a) * l * 0.7, a]);
  }
  for (const [x, y, a] of tips) {
    const n = 2 + Math.floor(rng.next() * 3);
    for (let k = 0; k < n; k++) c.leaf(x - Math.cos(a) * k * 4.4 + (rng.next() - 0.5) * 5, y - Math.sin(a) * k * 4.4 + (rng.next() - 0.5) * 5, rng.next() * 6.28, 3 + rng.next() * 1.3, 2.3, 0.5 + rng.next() * 0.32, 0.8, { sharp: 0.5, under: 0.22, bloom: 1, rib: 0 });
  }
}

/** Ivy: small pointed leaves in hanging strands, thick at the foot of the cell and ragged at its top. */
function ivy(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  for (let s = 0; s < 15; s++) {
    // Each strand climbs from the foot, wandering, and gives out at its own height.
    let x = c.w * (0.08 + rng.next() * 0.84), y = c.h + 4;
    const top = c.h * (0.04 + Math.pow(rng.next(), 0.8) * 0.62);
    let a = -Math.PI / 2 + (rng.next() - 0.5) * 0.6;
    while (y > top && x > 8 && x < c.w - 8) {
      a += (rng.next() - 0.5) * 0.34;
      a = -Math.PI / 2 + (a + Math.PI / 2) * 0.96;
      x += Math.cos(a) * 5;
      y += Math.sin(a) * 5;
      const thin = clamp01((y - top) / 60);
      for (let k = 0; k < 3; k++) {
        if (rng.next() > 0.45 + thin * 0.45) continue;
        const lx = x + (rng.next() - 0.5) * (12 + thin * 20), ly = y + (rng.next() - 0.5) * 12, big = 5.5 + rng.next() * 4;
        // Three lobes make an ivy leaf.
        const la = Math.PI / 2 + (rng.next() - 0.5) * 1.6, v = 0.36 + rng.next() * 0.28, w = rng.next();
        for (const lobe of [-1, 1, 0]) c.leaf(lx + Math.cos(la + lobe * 1.0) * big * 0.4, ly + Math.sin(la + lobe * 1.0) * big * 0.4, la + lobe * 1.0, big * (lobe ? 0.72 : 1), big * 0.46, v * (lobe ? 0.94 : 1.05), w, { sharp: 0.7, under: lobe ? 0.3 : 0.12, rib: 0.05 });
      }
    }
  }
}

/** Fern: fronds arching out from the foot, each a double comb of leaflets. */
function fern(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  const mid = c.w / 2;
  for (let i = 0; i < 9; i++) {
    const s = i % 2 ? 1 : -1, k = Math.floor(i / 2) / 4;
    let a = -Math.PI / 2 + s * (0.95 - k * 0.85) + (rng.next() - 0.5) * 0.2, x = mid + s * 3, y = c.h - 3;
    const len = c.h * (0.66 + rng.next() * 0.2), n = 26, v = 0.36 + k * 0.14 + rng.next() * 0.08;
    for (let j = 0; j < n; j++) {
      const t = j / n;
      a += s * 0.034 * (1 + t);
      x += (Math.cos(a) * len) / n;
      y += (Math.sin(a) * len) / n;
      const l = 11 * Math.sin(Math.min(1, t * 1.25 + 0.16) * Math.PI) + 1.5;
      for (const e of [-1, 1]) c.leaf(x + Math.cos(a + e * 1.15) * l * 0.6, y + Math.sin(a + e * 1.15) * l * 0.6, a + e * 1.15, l * 0.66, 1.9, v + t * 0.2, 0.3 + t * 0.4, { sharp: 0.5, under: 0.16, rib: 0 });
    }
  }
}

/** Tall grass gone to seed: thin stems, each with a loose pale head. */
function tall(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  for (let i = 0; i < 26; i++) {
    const s = (rng.next() - 0.5) * 2, seedy = i > 9;
    const lean = s * 0.34 + (rng.next() - 0.5) * 0.24;
    const [x, y] = stalk(c, c.w / 2 + s * 17, c.h - 1, -Math.PI / 2 + lean * 0.6, c.h * (seedy ? 0.66 + rng.next() * 0.22 : 0.3 + rng.next() * 0.3), seedy ? 1.15 : 1.9, lean, 0.26, seedy ? 0.56 : 0.6, seedy ? 0.85 : 0.5, seedy ? 0.4 : 0.86);
    if (!seedy) continue;
    const a = -Math.PI / 2 + lean * 1.6;
    for (let k = 0; k < 7; k++) for (const e of [-1, 1]) c.leaf(x - Math.cos(a) * k * 2.6 + e * (1 + k * 0.28), y - Math.sin(a) * k * 2.6, a + e * 0.5, 3.4, 1.25, 0.6 + rng.next() * 0.2, 1, { sharp: 0.5, under: 0, rib: 0 });
  }
}

/** White umbels: a few stout stems, each spreading to a flat head of tiny flowers. */
function umbel(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  for (let i = 0; i < 6; i++) {
    const s = (i / 5 - 0.5) * 2, lean = s * 0.42 + (rng.next() - 0.5) * 0.12;
    const [x, y] = stalk(c, c.w / 2 + s * 9, c.h - 1, -Math.PI / 2 + lean * 0.8, c.h * (0.48 + rng.next() * 0.26 - Math.abs(s) * 0.12), 1.5, lean * 0.5, 0.3, 0.5, 0.3, 0.3);
    for (let k = 0; k < 9; k++) {
      const u = (k / 8 - 0.5) * 2, hx = x + u * 13, hy = y - 7 + u * u * 4 + (rng.next() - 0.5) * 2;
      stalk(c, x, y, Math.atan2(hy - y, hx - x), Math.hypot(hx - x, hy - y), 0.7, 0, 0.46, 0.5, 0.4, 0);
      const dome = 1 - u * u;
      for (let f = 0; f < 4; f++) c.leaf(hx + (rng.next() - 0.5) * 3.6, hy - rng.next() * (2 + dome * 5), rng.next() * 6.28, 1.7, 1.5, 0.56 + rng.next() * 0.28, 1, { sharp: 0.5, under: 0.1, bloom: 1, rib: 0 });
    }
  }
  for (let i = 0; i < 9; i++) c.leaf(c.w * (0.36 + rng.next() * 0.28), c.h - 10 - rng.next() * 26, -Math.PI / 2 + (rng.next() - 0.5) * 2, 9, 3, 0.36 + rng.next() * 0.16, 0.3, { sharp: 0.8 });
}

/** Meadow flowers: a few thin stems from the foot of the cell, each with a head; the material colours the heads. */
function meadow(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  for (let i = 0; i < 15; i++) {
    const x0 = c.w * (0.3 + rng.next() * 0.4), lean = (rng.next() - 0.5) * 0.7, h = c.h * (0.45 + rng.next() * 0.42);
    const a = -Math.PI / 2 + lean;
    const x1 = x0 + Math.cos(a) * h, y1 = c.h - 2 + Math.sin(a) * h;
    c.leaf((x0 + x1) / 2, (c.h - 2 + y1) / 2, a, h / 2, 1.5, 0.42, 0.3, { sharp: 0.3, under: 0, rib: 0 });
    for (let k = 0; k < 3; k++) {
      const t = 0.15 + rng.next() * 0.45, s = rng.next() < 0.5 ? -1 : 1;
      c.leaf(x0 + Math.cos(a) * h * t + s * 6, c.h - 2 + Math.sin(a) * h * t - 4, a + s * 0.8, 9, 2, 0.44 + rng.next() * 0.1, 0.4, { under: 0, rib: 0 });
    }
    if (i < 11) {
      const petals = 5;
      for (let k = 0; k < petals; k++) {
        const pa = (k / petals) * 6.283 + lean;
        c.leaf(x1 + Math.cos(pa) * 3.6, y1 + Math.sin(pa) * 3.2, pa, 4.2, 2.6, 0.62 + rng.next() * 0.14, 1, { sharp: 0.5, under: 0.15, bloom: 1, rib: 0 });
      }
      c.leaf(x1, y1, 0, 2.2, 2.2, 0.4, 0.2, { sharp: 0.5, under: 0, bloom: 1, rib: 0 });
    }
  }
}

/** Bare twigs: a few boughs from the foot of the cell that fork and fork again into a ragged fan. */
function twigs(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  const grow = (x: number, y: number, a: number, len: number, wide: number, more: number) => {
    const [ex, ey] = stalk(c, x, y, a, len, wide, (rng.next() - 0.5) * 0.7, 0.34 + rng.next() * 0.12, 0.44 + rng.next() * 0.16, 0.3, 0.55);
    if (more <= 0) return;
    const n = 3 + Math.floor(rng.next() * 2);
    for (let i = 0; i < n; i++) {
      const t = 0.3 + (i / n) * 0.7, side = i % 2 ? 1 : -1;
      grow(x + (ex - x) * t, y + (ey - y) * t, a + side * (0.45 + rng.next() * 0.5), len * (0.62 - t * 0.12) * (0.8 + rng.next() * 0.4), wide * 0.62, more - 1);
    }
  };
  for (let i = 0; i < 7; i++) grow(c.w * (0.42 + rng.next() * 0.16), c.h * (0.66 + rng.next() * 0.22), -Math.PI / 2 + (i / 6 - 0.5) * 3.3 + (rng.next() - 0.5) * 0.3, c.h * (0.3 + rng.next() * 0.12), 1.7, 2);
}

/** A thistle: stout stems with spiny leaves down them, a round bristling head on each. */
function thistle(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  for (let i = 0; i < 9; i++) c.leaf(c.w / 2 + (rng.next() - 0.5) * 46, c.h - 7 - rng.next() * 6, (rng.next() < 0.5 ? 0 : Math.PI) + (rng.next() - 0.5) * 0.9, 15, 3.4, 0.38 + rng.next() * 0.14, 0.4, { sharp: 0.9 });
  for (let i = 0; i < 5; i++) {
    const s = (i / 4 - 0.5) * 2, lean = s * 0.4 + (rng.next() - 0.5) * 0.12, h = c.h * (0.74 - Math.abs(s) * 0.26 + rng.next() * 0.1);
    const a = -Math.PI / 2 + lean * 0.7, x0 = c.w / 2 + s * 7;
    const [x, y] = stalk(c, x0, c.h - 1, a, h, 1.9, lean * 0.4, 0.32, 0.5, 0.35, 0.35);
    for (let k = 0; k < 6; k++) {
      const t = 0.12 + k * 0.13, e = k % 2 ? 1 : -1;
      c.leaf(x0 + (x - x0) * t + e * 6, c.h - 1 + (y - c.h + 1) * t - 3, a + e * 0.95, 9.5 * (1.1 - t), 2.3, 0.4 + rng.next() * 0.16, 0.45, { sharp: 1, under: 0.2 });
    }
    for (let k = 0; k < 9; k++) c.leaf(x + (rng.next() - 0.5) * 5, y + 1 + (rng.next() - 0.5) * 3, -Math.PI / 2 + (k / 8 - 0.5) * 2.4, 5.4, 1.7, 0.36 + rng.next() * 0.12, 0.3, { sharp: 0.8, under: 0.1, rib: 0 });
    for (let k = 0; k < 13; k++) c.leaf(x + (k / 12 - 0.5) * 9, y - 5.5 + Math.abs(k / 12 - 0.5) * 3, -Math.PI / 2 + (k / 12 - 0.5) * 1.5, 5, 1.1, 0.52 + rng.next() * 0.3, 1, { sharp: 0.6, under: 0.06, bloom: 1, rib: 0 });
  }
}

/** Bark: long upright furrows, broken here and there. */
function bark(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  c.v.fill(0.42);
  c.a.fill(1);
  for (let i = 0; i < 150; i++) {
    const x = rng.next() * c.w, y = rng.next() * c.h, l = 10 + rng.next() * 22, w = 1.2 + rng.next() * 2.2;
    const dark = rng.next() < 0.45;
    for (const wrap of [-c.w, 0, c.w]) c.leaf(x + wrap, y, -Math.PI / 2 + (rng.next() - 0.5) * 0.14, l, w, dark ? 0.24 + rng.next() * 0.08 : 0.46 + rng.next() * 0.2, 0, { sharp: 0.5, under: dark ? 0 : 0.2, rib: 0 });
  }
}

/** Birch bark: pale, with short dark scars across it. */
function birchBark(c: Canvas, seed: number) {
  const rng = new Rng(seed);
  c.a.fill(1);
  for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) c.v[y * c.w + x] = 0.66 + Math.sin(y * 0.31 + Math.sin(x * 0.2) * 1.4) * 0.05;
  for (let i = 0; i < 34; i++) {
    const x = rng.next() * c.w, y = rng.next() * c.h;
    for (const wrap of [-c.w, 0, c.w]) c.leaf(x + wrap, y, (rng.next() - 0.5) * 0.3, 5 + rng.next() * 11, 1.2 + rng.next() * 1.8, 0.12 + rng.next() * 0.12, 0, { sharp: 0.5, under: 0, rib: 0 });
  }
}

export interface AtlasLevel {
  w: number;
  h: number;
  /** RGBA, first row at the bottom (texture order). */
  data: Uint8Array;
}

/** Float RGBA, rows from the top. */
export interface Sheet {
  w: number;
  h: number;
  rgba: Float32Array;
}

function paint(): Sheet {
  const W = ATLAS_W, H = ATLAS_H;
  const rgba = new Float32Array(W * H * 4);
  const put = (cell: Cell, draw: (c: Canvas) => void) => {
    const c = new Canvas(cell.w, cell.h);
    draw(c);
    // What nothing covers takes the cell's mean stroke, so filtering never bleeds black into an edge.
    let n = 0, mv = 0, mw = 0;
    for (let i = 0; i < c.a.length; i++) {
      n += c.a[i];
      mv += c.v[i] * c.a[i];
      mw += c.warm[i] * c.a[i];
    }
    mv /= n || 1;
    mw /= n || 1;
    for (let y = 0; y < c.h; y++) {
      for (let x = 0; x < c.w; x++) {
        const i = y * c.w + x, o = ((cell.y + y) * W + cell.x + x) * 4, a = c.a[i];
        rgba[o] = clamp01(a > 0.02 ? c.v[i] : mv);
        rgba[o + 1] = clamp01(a > 0.02 ? c.warm[i] : mw);
        rgba[o + 2] = clamp01(a > 0.02 ? c.bloom[i] : 0);
        rgba[o + 3] = clamp01(a);
      }
    }
  };
  put(CELLS.leafA, (c) => cluster(c, 7101, 210, 16, 8.2, 0.72));
  put(CELLS.leafB, (c) => cluster(c, 7102, 190, 17.5, 7.6, 0.8));
  put(CELLS.sprayA, (c) => spray(c, 7103));
  put(CELLS.sprayB, (c) => spray(c, 7104));
  put(CELLS.small, (c) => cluster(c, 7105, 150, 7.4, 4.4, 0.62));
  put(CELLS.gorse, (c) => gorse(c, 7106));
  put(CELLS.bark, (c) => bark(c, 7107));
  put(CELLS.birch, (c) => birchBark(c, 7108));
  put(CELLS.meadow, (c) => meadow(c, 7109));
  put(CELLS.fern, (c) => fern(c, 7110));
  put(CELLS.tuftA, (c) => tuft(c, 7111, 58, 0.98));
  put(CELLS.tuftB, (c) => tuft(c, 7112, 46, 0.92));
  put(CELLS.ivy, (c) => ivy(c, 7113));
  put(CELLS.tall, (c) => tall(c, 7114));
  put(CELLS.umbel, (c) => umbel(c, 7115));
  put(CELLS.twigs, (c) => twigs(c, 7116));
  put(CELLS.thistle, (c) => thistle(c, 7117));
  return { w: W, h: H, rgba };
}

/** Half the size (both sides even): colour weighted by cover, so what is not leaf does not tint what is. */
export function halve(s: Sheet): Sheet {
  const w = Math.max(1, s.w >> 1), h = Math.max(1, s.h >> 1);
  const fx = s.w > 1 ? 2 : 1, fy = s.h > 1 ? 2 : 1;
  const out = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0, a = 0, r0 = 0, g0 = 0, b0 = 0;
      for (let j = 0; j < fy; j++) {
        for (let i = 0; i < fx; i++) {
          const o = ((y * fy + j) * s.w + x * fx + i) * 4, k = s.rgba[o + 3];
          r += s.rgba[o] * k;
          g += s.rgba[o + 1] * k;
          b += s.rgba[o + 2] * k;
          a += k;
          r0 += s.rgba[o];
          g0 += s.rgba[o + 1];
          b0 += s.rgba[o + 2];
        }
      }
      const q = (y * w + x) * 4, n = fx * fy;
      const some = a > 1e-4;
      out[q] = some ? r / a : r0 / n;
      out[q + 1] = some ? g / a : g0 / n;
      out[q + 2] = some ? b / a : b0 / n;
      out[q + 3] = a / n;
    }
  }
  return { w, h, rgba: out };
}

/** The share of a rectangle (pixels) that a cut at `cut` keeps. */
export function kept(s: Sheet, x0: number, y0: number, w: number, h: number, cut: number): number {
  let n = 0;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (s.rgba[(y * s.w + x) * 4 + 3] > cut) n++;
  return n / (w * h);
}

/** Scale the cover of a rectangle so that a cut at 0.5 keeps `want` of it, as the full size does. */
export function keepCover(s: Sheet, x0: number, y0: number, w: number, h: number, want: number) {
  let lo = 0.02, hi = 0.98;
  for (let n = 0; n < 9; n++) {
    const m = (lo + hi) / 2;
    if (kept(s, x0, y0, w, h, m) > want) lo = m;
    else hi = m;
  }
  const f = 0.5 / ((lo + hi) / 2);
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) s.rgba[(y * s.w + x) * 4 + 3] *= f;
}

/** Bytes in texture order: the first row at the bottom. */
export function sheetBytes(s: Sheet): Uint8Array {
  const data = new Uint8Array(s.w * s.h * 4);
  const row = s.w * 4;
  for (let y = 0; y < s.h; y++) {
    const from = y * row, to = (s.h - 1 - y) * row;
    for (let i = 0; i < row; i++) data[to + i] = Math.round(clamp01(s.rgba[from + i]) * 255);
  }
  return data;
}

let cached: AtlasLevel[] | null = null;

/** Every level of the atlas, the full size first (painted on first use). */
export function leafLevels(): AtlasLevel[] {
  if (cached) return cached;
  const top = paint();
  const cells: Cell[] = Object.values(CELLS);
  const want = cells.map((c) => (c.solid ? 1 : kept(top, c.x, c.y, c.w, c.h, 0.5)));
  const out: AtlasLevel[] = [{ w: top.w, h: top.h, data: sheetBytes(top) }];
  let s = top;
  while (s.w > 1) {
    s = halve(s);
    const level: Sheet = { w: s.w, h: s.h, rgba: s.rgba.slice() };
    const k = s.w / ATLAS_W;
    cells.forEach((c, i) => {
      if (!c.solid && Math.min(c.w, c.h) * k >= 4) keepCover(level, c.x * k, c.y * k, c.w * k, c.h * k, want[i]);
    });
    out.push({ w: level.w, h: level.h, data: sheetBytes(level) });
  }
  cached = out;
  return out;
}

/** The covered share of a cell at a level (after the cut), for tests. */
export function cellCover(level: AtlasLevel, name: CellName): number {
  const c = CELLS[name], k = level.w / ATLAS_W;
  const x0 = Math.round(c.x * k), y0 = Math.round(c.y * k), w = Math.max(1, Math.round(c.w * k)), h = Math.max(1, Math.round(c.h * k));
  let n = 0;
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (level.data[((level.h - 1 - y) * level.w + x) * 4 + 3] > 127) n++;
  return n / (w * h);
}

/** Read the full-size sheet at texture coordinates (nearest): value, warm, flower, cover, each 0..1. */
export function readLeaf(u: number, v: number, out: Float32Array): void {
  const L = leafLevels()[0];
  const x = Math.min(L.w - 1, Math.max(0, Math.floor(u * L.w))), y = Math.min(L.h - 1, Math.max(0, Math.floor(v * L.h)));
  const o = (y * L.w + x) * 4;
  for (let i = 0; i < 4; i++) out[i] = L.data[o + i] / 255;
}
