// The founder's patterns: what is cast in the bronze of the gun you sit behind, modelled once onto one sheet as a founder
// lays wax on his mould, in drops and rolls of different sizes that run into one another. A band of acanthus leaves, a
// running vine, and a ribbon for each gun with its name on it. One channel, a height from 0 (the plain metal) to 1.
// Plain code and numbers, no three.js, so Node can test it.

export const CAST_W = 1024, CAST_H = 512;

/** Where each pattern lies on the sheet: its corner and size in pixels, y up. The leaves and the vine join on to themselves sideways. */
export const CAST = {
  leaves: { x: 512, y: 256, w: 256, h: 256 },
  vine: { x: 512, y: 0, w: 512, h: 256 },
  /** Eight ribbons, one above another. */
  names: { x: 0, y: 0, w: 512, h: 64 },
} as const;

/** What the gunners call them, by the slot a gun stands in. Every one is on a ribbon of its own. */
export const GUN_NAMES = ["OLD MARGERY", "THE LANDLADY", "THE BARBER", "SWEET ANNE", "THE PARSON", "HONEST TOM", "COUSIN MAUD", "LAST ORDERS"] as const;

/** Letters in Roman capitals, drawn on a square a unit high: each stroke is its weight and then its points. */
type Stroke = readonly number[];
const THICK = 0.085, THIN = 0.055;
/** Points along part of an oval (turns, 0 at the right, going left over the top). */
const arc = (w: number, cx: number, cy: number, rx: number, ry: number, from: number, to: number): Stroke => {
  const out = [w];
  for (let i = 0; i <= 10; i++) {
    const a = (from + ((to - from) * i) / 10) * Math.PI * 2;
    out.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  }
  return out;
};
const LETTERS: Record<string, { w: number; s: Stroke[] }> = {
  A: { w: 0.78, s: [[THIN, 0.04, 0, 0.36, 1], [THICK, 0.38, 1, 0.74, 0], [THIN, 0.17, 0.34, 0.6, 0.34]] },
  B: { w: 0.62, s: [[THICK, 0.12, 0, 0.12, 1], arc(THICK, 0.2, 0.76, 0.3, 0.24, 0.25, -0.25), arc(THICK, 0.22, 0.27, 0.36, 0.27, 0.25, -0.25), [THIN, 0.12, 1, 0.24, 1], [THIN, 0.12, 0.53, 0.26, 0.53], [THIN, 0.12, 0, 0.26, 0]] },
  C: { w: 0.74, s: [arc(THICK, 0.42, 0.5, 0.38, 0.5, 0.12, 0.88)] },
  D: { w: 0.78, s: [[THICK, 0.12, 0, 0.12, 1], arc(THICK, 0.28, 0.5, 0.44, 0.5, 0.25, -0.25), [THIN, 0.12, 1, 0.3, 1], [THIN, 0.12, 0, 0.3, 0]] },
  E: { w: 0.58, s: [[THICK, 0.12, 0, 0.12, 1], [THIN, 0.12, 1, 0.52, 1], [THIN, 0.12, 0.53, 0.44, 0.53], [THIN, 0.12, 0, 0.55, 0]] },
  G: { w: 0.8, s: [arc(THICK, 0.42, 0.5, 0.38, 0.5, 0.12, 0.93), [THICK, 0.72, 0.42, 0.72, 0.1], [THIN, 0.5, 0.44, 0.72, 0.44]] },
  H: { w: 0.8, s: [[THICK, 0.12, 0, 0.12, 1], [THICK, 0.68, 0, 0.68, 1], [THIN, 0.12, 0.53, 0.68, 0.53]] },
  I: { w: 0.28, s: [[THICK, 0.14, 0, 0.14, 1]] },
  L: { w: 0.56, s: [[THICK, 0.12, 0, 0.12, 1], [THIN, 0.12, 0, 0.52, 0]] },
  M: { w: 0.94, s: [[THIN, 0.1, 0, 0.14, 1], [THICK, 0.16, 1, 0.47, 0.12], [THIN, 0.47, 0.12, 0.78, 1], [THICK, 0.8, 1, 0.84, 0]] },
  N: { w: 0.8, s: [[THIN, 0.12, 0, 0.12, 1], [THICK, 0.13, 1, 0.68, 0], [THIN, 0.68, 0, 0.68, 1]] },
  O: { w: 0.84, s: [arc(THICK, 0.42, 0.5, 0.38, 0.5, 0, 1)] },
  P: { w: 0.6, s: [[THICK, 0.12, 0, 0.12, 1], arc(THICK, 0.2, 0.73, 0.34, 0.27, 0.25, -0.25), [THIN, 0.12, 1, 0.24, 1], [THIN, 0.12, 0.46, 0.24, 0.46]] },
  R: { w: 0.7, s: [[THICK, 0.12, 0, 0.12, 1], arc(THICK, 0.2, 0.74, 0.32, 0.26, 0.25, -0.25), [THIN, 0.12, 1, 0.24, 1], [THIN, 0.12, 0.48, 0.24, 0.48], [THICK, 0.3, 0.48, 0.66, 0]] },
  S: { w: 0.56, s: [arc(THICK, 0.29, 0.75, 0.21, 0.25, 0.06, 0.7), arc(THICK, 0.27, 0.26, 0.23, 0.26, 0.25, -0.42)] },
  T: { w: 0.7, s: [[THICK, 0.35, 0, 0.35, 1], [THIN, 0.04, 1, 0.66, 1]] },
  U: { w: 0.78, s: [[THICK, 0.12, 1, 0.12, 0.34], arc(THICK, 0.39, 0.34, 0.27, 0.34, 0.5, 1), [THIN, 0.66, 0.34, 0.66, 1]] },
  W: { w: 1.0, s: [[THICK, 0.04, 1, 0.28, 0], [THIN, 0.28, 0, 0.5, 0.92], [THICK, 0.5, 0.92, 0.74, 0], [THIN, 0.74, 0, 0.97, 1]] },
  Y: { w: 0.72, s: [[THICK, 0.04, 1, 0.36, 0.46], [THIN, 0.68, 1, 0.36, 0.46], [THICK, 0.36, 0.46, 0.36, 0]] },
  " ": { w: 0.42, s: [] },
};
/** The letters there are (a name may use no other). */
export const CAST_LETTERS = Object.keys(LETTERS).join("");

/** The sheet, a byte a pixel, rows from the bottom up (as a texture is read). */
export function paintCast(): Uint8Array {
  const W = CAST_W, H = CAST_H, h = new Float32Array(W * H);
  type Box = { x: number; y: number; w: number; h: number };
  /**
   * A roll of wax along a line in a pattern, thinning (or thickening) from r0 to r1 across and from k0 to k1 high; where it
   * meets what is there already the higher of the two stays. In a pattern that joins on to itself it runs over the edge.
   */
  const roll = (b: Box, ax: number, ay: number, bx: number, by: number, r0: number, r1: number, k0: number, k1: number, wrap = false) => {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9, R = Math.max(r0, r1);
    const x0 = Math.floor(Math.min(ax, bx) - R), x1 = Math.ceil(Math.max(ax, bx) + R), y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(b.h - 1, Math.ceil(Math.max(ay, by) + R));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const u = wrap ? ((i % b.w) + b.w) % b.w : i;
      if (u < 0 || u >= b.w) continue;
      const px = i + 0.5 - ax, py = j + 0.5 - ay, t = Math.min(1, Math.max(0, (px * dx + py * dy) / l2)), r = r0 + (r1 - r0) * t;
      const d = ((px - dx * t) ** 2 + (py - dy * t) ** 2) / (r * r);
      if (d >= 1) continue;
      const o = (b.y + j) * W + b.x + u, v = (k0 + (k1 - k0) * t) * Math.sqrt(1 - d);
      if (v > h[o]) h[o] = v;
    }
  };
  /** A drop of it, r across and k high. */
  const drop = (b: Box, x: number, y: number, r: number, k: number, wrap = false) => roll(b, x, y, x, y, r, r, k, k, wrap);
  /** A groove drawn in it with a point. */
  const score = (b: Box, ax: number, ay: number, bx: number, by: number, r: number, k: number, wrap = false) => {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy || 1e-9;
    for (let j = Math.max(0, Math.floor(Math.min(ay, by) - r)); j <= Math.min(b.h - 1, Math.max(ay, by) + r); j++) for (let i = Math.floor(Math.min(ax, bx) - r); i <= Math.max(ax, bx) + r; i++) {
      const u = wrap ? ((i % b.w) + b.w) % b.w : i;
      if (u < 0 || u >= b.w) continue;
      const px = i + 0.5 - ax, py = j + 0.5 - ay, t = Math.min(1, Math.max(0, (px * dx + py * dy) / l2)), d = ((px - dx * t) ** 2 + (py - dy * t) ** 2) / (r * r);
      if (d < 1) h[(b.y + j) * W + b.x + u] *= 1 - k * (1 - d);
    }
  };

  // The leaves: a great one with a smaller one showing between it and the next.
  const L = CAST.leaves;
  const leaf = (cx: number, tall: number, wide: number, high: number) => {
    const lobes = 5;
    /** Where a lobe leaves the rib, bends and ends. */
    const way = (i: number, s: number) => {
      const t = i / (lobes - 1), y = tall * (0.02 + t * 0.62), out = wide * (1 - 0.52 * t) * (i === 0 ? 0.82 : 1);
      return [cx + s * tall * 0.03, y, cx + s * out * 0.62, y + tall * 0.055, cx + s * out, y + tall * (0.21 - 0.04 * t)] as const;
    };
    for (let i = 0; i < lobes; i++) for (const s of [-1, 1]) {
      // It leaves the rib, broadens, curls up and comes to a point, with a small tooth on either side of the point.
      const [ax, ay, mx, my, tx, ty] = way(i, s), t = i / (lobes - 1), r = tall * (0.096 - 0.022 * t), k = high * (0.62 + 0.2 * t);
      roll(L, ax, ay, mx, my, r * 0.8, r, k * 0.8, k, true);
      roll(L, mx, my, tx, ty, r, r * 0.3, k, high * 0.95, true);
      roll(L, mx, my, mx + (tx - mx) * 0.75 + s * r * 0.75, my + (ty - my) * 0.45, r * 0.7, r * 0.2, k * 0.9, k * 0.9, true);
      roll(L, mx, my, mx + (tx - mx) * 0.2, ty + r * 0.1, r * 0.7, r * 0.2, k * 0.9, k * 0.9, true);
    }
    roll(L, cx, 0, cx, tall * 0.84, tall * 0.06, tall * 0.075, high * 0.7, high * 0.95, true);
    // The point of it turns over towards you.
    roll(L, cx - tall * 0.03, tall * 0.88, cx + tall * 0.03, tall * 0.88, tall * 0.062, tall * 0.062, high * 1.06, high * 1.06, true);
    for (let i = 0; i < lobes; i++) for (const s of [-1, 1]) {
      const [ax, ay, mx, my, tx, ty] = way(i, s);
      score(L, ax, ay, mx, my, 3.4, 0.45, true);
      score(L, mx, my, tx, ty, 2.8, 0.4, true);
    }
    for (const s of [-1, 1]) score(L, cx + s * tall * 0.032, 0, cx + s * tall * 0.02, tall * 0.82, 3, 0.55, true);
  };
  leaf(0, 186, 62, 0.56);
  leaf(128, 238, 92, 0.94);
  roll(L, 0, 8, 256, 8, 9, 9, 0.8, 0.8, true);

  // The vine: a stem that goes up and down, and out of every bend a curl that ends in a flower.
  const V = CAST.vine;
  const stem = (x: number) => 128 + 46 * Math.sin((x / 256) * Math.PI * 2);
  for (let x = 0; x < 512; x += 8) roll(V, x, stem(x), x + 8, stem(x + 8), 9, 9, 0.62, 0.62, true);
  for (let k = 0; k < 4; k++) {
    const x0 = 64 + k * 128, up = k % 2 === 0 ? 1 : -1, y0 = stem(x0);
    // The curl winds inward against the bend it comes from.
    const cx = x0 + 18, cy = y0 - up * 74;
    const curl = (t: number) => {
      const a = up * (Math.PI * 0.62 - t * Math.PI * 2.6), r = 66 * (1 - t) ** 0.8 + 4;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
    };
    for (let i = 0; i < 26; i++) {
      const [ax, ay] = curl(i / 26), [bx, by] = curl((i + 1) / 26);
      roll(V, ax, ay, bx, by, 8.5 - i * 0.13, 8.4 - i * 0.13, 0.62, 0.66, true);
    }
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2 + 0.3;
      roll(V, cx + Math.cos(a) * 5, cy + Math.sin(a) * 5, cx + Math.cos(a) * 17, cy + Math.sin(a) * 17, 5, 9, 0.7, 0.95, true);
    }
    drop(V, cx, cy, 7, 1, true);
    // A leaf on the outside of the bend.
    for (let q = -1; q <= 1; q++) roll(V, x0 + q * 6 - 6, y0 + up * 6, x0 + q * 24 - 10, y0 + up * (56 - 12 * Math.abs(q)), 11, 4, 0.5, 0.85, true);
    for (const q of [-1, 1]) for (let p = 0; p < 2; p++) roll(V, x0 + q * (30 + p * 16), stem(x0 + q * (30 + p * 16)), x0 + q * (46 + p * 20), stem(x0 + q * (30 + p * 16)) + up * (34 - p * 8), 8, 3, 0.5, 0.7, true);
  }

  // The ribbons.
  const N = CAST.names;
  GUN_NAMES.forEach((name, k) => {
    const b: Box = { x: N.x, y: N.y + k * N.h, w: N.w, h: N.h };
    // As wide as the name wants, up to all there is.
    let wide = 0;
    for (const c of name) wide += LETTERS[c].w + 0.12;
    wide -= 0.12;
    const tall = Math.min(30, (N.w - 96) / wide), from = (N.w - wide * tall) / 2, foot = (N.h - tall) / 2 + 1;
    const x0 = from - 18, x1 = N.w - from + 18;
    const put = (x: number, y: number, v: number) => {
      if (x >= 0 && x < b.w && y >= 0 && y < b.h) h[(b.y + y) * W + b.x + x] = v;
    };
    // The band itself stands a little off the metal, its edges higher; its ends fold back under it and are cut to two points.
    for (let y = 0; y < N.h; y++) for (let x = 0; x < N.w; x++) {
      const wave = 1.6 * Math.sin((x / N.w) * Math.PI * 4), v = y - 7 - wave, top = N.h - 14;
      if (v >= 0 && v <= top && x >= x0 && x <= x1) put(x, y, 0.34 + (v < 3.5 || v > top - 3.5 ? 0.22 : 0));
      const past = x < x0 ? x0 - x : x > x1 ? x - x1 : -1, low = v + 5;
      if (past > 0 && past < 30 && low >= 0 && low <= top && past < 30 - 13 * (1 - Math.abs((low / top) * 2 - 1))) put(x, y, past < 3 ? 0.06 : 0.2 + (low < 3 || low > top - 3 ? 0.16 : 0));
    }
    let at = from;
    for (const c of name) {
      for (const s of LETTERS[c].s) for (let i = 1; i + 3 < s.length; i += 2) {
        const r = s[0] * tall;
        roll(b, at + s[i] * tall, foot + s[i + 1] * tall, at + s[i + 2] * tall, foot + s[i + 3] * tall, r, r, 1, 1);
      }
      at += (LETTERS[c].w + 0.12) * tall;
    }
  });

  const out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(255 * Math.min(1, Math.max(0, h[i])));
  return out;
}
