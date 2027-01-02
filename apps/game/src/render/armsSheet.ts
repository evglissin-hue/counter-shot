// The arms of the lords, painted once onto one sheet: what flies on a keep,
// hangs down its walls and is carved over its gate. Room for thirty-six
// squares, six a row. R is the charge (painted in a pale or a dark colour, whichever shows on
// the lord's cloth), G where the cloth is dyed darker (a field in two halves,
// or quartered). Drawn from distances, so edges are smooth; no three.js in
// here, so Node can test it.

import { ROPE_NAME } from "@keepfall/content";

export const ARMS_SIZE = 768;
export const ARMS_CELLS = 6;

/** Which square bears what. */
export const ARMS = {
  coins: 0,
  waves: 1,
  grenade: 2,
  portcullis: 3,
  quarters: 4,
  sheaf: 5,
  chevron: 6,
  tower: 7,
  ring: 8,
  saltire: 9,
  giant: 10,
  star: 11,
  crescent: 12,
  pale: 13,
  eye: 14,
  key: 15,
  stacks: 16,
  ladder: 17,
  chest: 18,
  wheel: 19,
  tree: 20,
  gun: 21,
  stones: 22,
  hill: 23,
  hand: 24,
  hook: 25,
} as const;

/** The lords of the roads by name; anyone else draws a device by the letters of his. */
const LORDS: Record<string, number> = {
  "Gaffer Pence": ARMS.coins,
  "Dame Oda Wick": ARMS.waves,
  "Brother Cinder": ARMS.grenade,
  "The Widow Hask": ARMS.portcullis,
  "The brothers Vane": ARMS.quarters,
  "Marl of the Barns": ARMS.sheaf,
  "Master Quoin": ARMS.chevron,
  "The Baron of Keepfall": ARMS.tower,
  // The dry year: two beams crossed, a file of men, a light, an eye that misses nothing, and a new moon to see by.
  "Master Adze": ARMS.saltire,
  "Sir Rupert Pace": ARMS.pale,
  "Goodwife Taper": ARMS.star,
  "Lady Honor Pryce": ARMS.eye,
  "Dame Ember Rook": ARMS.crescent,
  // The lean year: a man who builds upwards, a maker of ladders, and somebody who has kept everything.
  "Squire Tobias Loft": ARMS.stacks,
  "Master Abel Rung": ARMS.ladder,
  "Dame Hester Mull": ARMS.chest,
  // And two for the roads round the castles: a cart's wheel, and a hill with somebody else's flag on it.
  "Sir Crispin Pence": ARMS.wheel,
  "Lady Maud Overley": ARMS.hill,
  // The tall year: the wood he cut down, three stones nobody remembers putting there, a hand as large as a door, the key to a gate that will not need one, and whose hand it was.
  "Reeve Alder Twigg": ARMS.tree,
  "Old Mother Skerry": ARMS.stones,
  "Rolf Underhill": ARMS.hand,
  "Captain Corbel": ARMS.key,
  "Hollin of the High Cairn": ARMS.giant,
  // The nations: what each of them believes in.
  "The Ashwright": ARMS.gun,
  "The Graniteborn": ARMS.stones,
  [ROPE_NAME]: ARMS.hook,
};
const OTHERS = [ARMS.saltire, ARMS.giant, ARMS.star, ARMS.crescent, ARMS.pale, ARMS.eye, ARMS.key, ARMS.coins, ARMS.chevron, ARMS.waves];

export function armsOf(name: string): number {
  const own = LORDS[name];
  if (own !== undefined) return own;
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return OTHERS[h % OTHERS.length];
}

type Shape = (x: number, y: number) => number;

const circle = (x: number, y: number, cx: number, cy: number, r: number) => Math.hypot(x - cx, y - cy) - r;
const box = (x: number, y: number, cx: number, cy: number, hx: number, hy: number) => {
  const dx = Math.abs(x - cx) - hx, dy = Math.abs(y - cy) - hy;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0);
};
/** A stroke from a to b, r wide at a and r2 at b. */
const stroke = (x: number, y: number, ax: number, ay: number, bx: number, by: number, r: number, r2 = r) => {
  const ux = bx - ax, uy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy)));
  return Math.hypot(x - ax - ux * t, y - ay - uy * t) - (r + (r2 - r) * t);
};
const turned = (x: number, y: number, a: number): [number, number] => [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)];

/** Part of a ring about (cx, cy), from one angle to another, as a stroke that is r0 wide where it begins and r1 where it ends. */
const bent = (x: number, y: number, cx: number, cy: number, ring: number, from: number, to: number, r0: number, r1: number, n = 10) => {
  let d = 9;
  for (let k = 0; k < n; k++) {
    const a = from + ((to - from) * k) / n, b = from + ((to - from) * (k + 1)) / n;
    d = Math.min(d, stroke(x, y, cx + Math.cos(a) * ring, cy + Math.sin(a) * ring, cx + Math.cos(b) * ring, cy + Math.sin(b) * ring, r0 + ((r1 - r0) * k) / n, r0 + ((r1 - r0) * (k + 1)) / n));
  }
  return d;
};

/** The charges, in a square from -1 to 1 each way, y up: below 0 is on it. */
const CHARGE: Shape[] = [
  // Three coins, each with a rim struck into it.
  (x, y) => {
    let d = 9;
    for (const [cx, cy] of [[-0.43, 0.38], [0.43, 0.38], [0, -0.42]]) {
      const c = circle(x, y, cx, cy, 0.33);
      d = Math.min(d, Math.max(c, -(Math.abs(c + 0.1) - 0.025)));
    }
    return d;
  },
  // The ford: three waves.
  (x, y) => {
    let d = 9;
    for (const y0 of [0.52, 0, -0.52]) d = Math.min(d, Math.abs(y - y0 - 0.1 * Math.sin(x * Math.PI * 2)) - 0.12);
    return Math.max(d, Math.abs(x) - 0.92);
  },
  // A grenade with its fuse alight.
  (x, y) => {
    let d = Math.max(circle(x, y, 0, -0.34, 0.44), -circle(x, y, -0.15, -0.2, 0.09));
    d = Math.min(d, box(x, y, 0, 0.12, 0.13, 0.08));
    for (const [cx, h, w, lean] of [[0, 0.72, 0.17, 0.05], [-0.24, 0.5, 0.12, -0.12], [0.24, 0.54, 0.12, 0.14]]) {
      const t = (y - 0.17) / h;
      const half = t < 0 || t > 1 ? -0.02 : w * Math.sqrt(t * 3 + 0.12) * Math.pow(1 - t, 0.85);
      d = Math.min(d, Math.max(Math.abs(x - cx - lean * t) - half, 0.14 - y));
    }
    return d;
  },
  // A portcullis.
  (x, y) => {
    let d = 9;
    for (const cx of [-0.66, -0.22, 0.22, 0.66]) d = Math.min(d, box(x, y, cx, 0.12, 0.065, 0.62), stroke(x, y, cx, -0.5, cx, -0.8, 0.1, 0.0));
    for (const cy of [0.62, 0.22, -0.18]) d = Math.min(d, box(x, y, 0, cy, 0.78, 0.06));
    return d;
  },
  // Four balls, one for each brother.
  (x, y) => circle(Math.abs(x), Math.abs(y), 0.47, 0.47, 0.2),
  // A sheaf of corn.
  (x, y) => {
    let d = Math.max(box(x, y, 0, -0.16, 0.24, 0.075), -(Math.abs(y + 0.16) - 0.02));
    for (let k = -3; k <= 3; k++) {
      const top = k * 0.21, h = 0.78 - Math.abs(k) * 0.07;
      d = Math.min(d, stroke(x, y, k * 0.05, -0.05, top * 0.82, h - 0.3, 0.032), stroke(x, y, k * 0.05, -0.26, k * 0.15, -0.82 + Math.abs(k) * 0.03, 0.04, 0.05));
      d = Math.min(d, stroke(x, y, top * 0.84, h - 0.3, top * 1.05, h, 0.085, 0.03));
    }
    return d;
  },
  // A chevron of cut stones over a wedge.
  (x, y) => {
    const along = Math.abs(x), v = y - 0.38 + along * 0.82;
    let d = Math.max(Math.abs(v) * 0.77 - 0.15, along - 0.9);
    for (const at of [0, 0.36, 0.72]) d = Math.max(d, 0.02 - Math.abs(along - at + v * 0.3));
    const wedge = Math.max(Math.abs(x) - 0.24 - (y + 0.55) * 0.35, Math.abs(y + 0.55) - 0.22);
    return Math.min(d, wedge);
  },
  // A tower with its gate shut behind it.
  (x, y) => {
    let d = Math.min(box(x, y, 0, -0.18, 0.38, 0.5), box(x, y, 0, -0.74, 0.5, 0.1), box(x, y, 0, 0.36, 0.5, 0.1));
    for (const cx of [-0.38, 0, 0.38]) d = Math.min(d, box(x, y, cx, 0.56, 0.115, 0.14));
    d = Math.max(d, -Math.min(circle(x, y, 0, -0.34, 0.16), box(x, y, 0, -0.56, 0.16, 0.24)));
    return Math.max(d, -box(x, y, 0, 0.08, 0.05, 0.12));
  },
  // Yours: a ring about a ball.
  (x, y) => Math.min(Math.abs(circle(x, y, 0, 0, 0.56)) - 0.085, circle(x, y, 0, 0, 0.24)),
  (x, y) => Math.max(Math.min(Math.abs(x - y), Math.abs(x + y)) * 0.707 - 0.15, Math.max(Math.abs(x), Math.abs(y)) - 0.9),
  // One of the tall ones, his head low between his shoulders.
  (x, y) => {
    const u = Math.abs(x), body = Math.min(box(u, y, 0, 0.26, 0.66, 0.14), box(u, y, 0, -0.06, 0.38, 0.4), box(u, y, 0.61, -0.12, 0.13, 0.46), box(u, y, 0.22, -0.62, 0.16, 0.26));
    return Math.min(body - 0.02, circle(x, y, 0, 0.62, 0.21));
  },
  // A star of six points.
  (x, y) => {
    let d = 9;
    for (let k = 0; k < 6; k++) {
      const [u, v] = turned(x, y, (k * Math.PI) / 3);
      d = Math.min(d, Math.max(Math.abs(u) - 0.24 * (1 - v / 0.85), -v));
    }
    return d;
  },
  (x, y) => Math.max(circle(x, y, 0, -0.06, 0.68), -circle(x, y, 0, 0.24, 0.55)),
  (x, y) => Math.max(Math.abs(Math.abs(x) - 0.36) - 0.17, Math.abs(y) - 0.92),
  // An eye, wide open, with its lashes.
  (x, y) => {
    const lid = Math.max(circle(x, y, 0, -0.74, 1.14), circle(x, y, 0, 0.5, 1.02));
    let d = Math.min(Math.abs(lid) - 0.075, Math.max(circle(x, y, 0, -0.1, 0.27), -circle(x, y, 0.1, 0, 0.075)));
    for (const [ax, ay, bx, by] of [[0, 0.5, 0, 0.84], [-0.4, 0.42, -0.58, 0.72], [0.4, 0.42, 0.58, 0.72]]) d = Math.min(d, stroke(x, y, ax, ay, bx, by, 0.07, 0.045));
    return d;
  },
  // A key.
  (x, y) => {
    let d = Math.min(Math.abs(circle(x, y, 0, 0.5, 0.27)) - 0.085, box(x, y, 0, -0.26, 0.08, 0.52));
    d = Math.min(d, box(x, y, 0.21, -0.66, 0.2, 0.09), box(x, y, 0.17, -0.38, 0.16, 0.08));
    return d;
  },
  // Four stacks of stone, each taller than the last.
  (x, y) => {
    let d = 9;
    for (let k = 0; k < 4; k++) {
      const h = 0.2 + k * 0.2;
      d = Math.min(d, box(x, y, -0.66 + k * 0.44, -0.8 + h, 0.17, h));
    }
    return d;
  },
  // A ladder, leant against something.
  (x, y) => {
    const [u, v] = turned(x, y, -0.24);
    let d = Math.min(box(u, v, -0.3, 0, 0.075, 0.84), box(u, v, 0.3, 0, 0.075, 0.84));
    for (let k = -2; k <= 2; k++) d = Math.min(d, box(u, v, 0, k * 0.3, 0.3, 0.06));
    return d;
  },
  // A chest with an arched lid and a good lock.
  (x, y) => {
    const side = Math.abs(x) - 0.7;
    const d = Math.min(box(x, y, 0, -0.36, 0.7, 0.34), Math.max(circle(x, y, 0, -0.5, 1.02), 0.06 - y, side));
    return Math.min(Math.max(d, -circle(x, y, 0, 0.02, 0.2)), circle(x, y, 0, 0.02, 0.11));
  },
  // A cart's wheel.
  (x, y) => {
    let d = Math.min(Math.abs(circle(x, y, 0, 0, 0.66)) - 0.1, circle(x, y, 0, 0, 0.17));
    for (let k = 0; k < 4; k++) {
      const [u, v] = turned(x, y, (k * Math.PI) / 4);
      d = Math.min(d, box(u, v, 0, 0, 0.05, 0.62));
    }
    return d;
  },
  // A tree, with its roots.
  (x, y) => {
    let d = Math.min(circle(x, y, 0, 0.42, 0.42), circle(Math.abs(x), y, 0.38, 0.12, 0.29), stroke(x, y, 0, -0.78, 0, 0, 0.11, 0.08));
    d = Math.min(d, stroke(Math.abs(x), y, 0.03, -0.66, 0.36, -0.86, 0.09, 0.04));
    return Math.max(d, -Math.min(stroke(Math.abs(x), y, 0, 0.06, 0.24, 0.24, 0.035), stroke(x, y, 0, 0.06, 0, 0.46, 0.035)));
  },
  // A gun on its carriage.
  (x, y) => {
    const barrel = Math.min(stroke(x, y, -0.6, 0.06, 0.74, 0.44, 0.2, 0.13), circle(x, y, -0.84, -0.02, 0.09), stroke(x, y, 0.72, 0.6, 0.8, 0.3, 0.06));
    const wheel = Math.min(Math.abs(circle(x, y, -0.06, -0.4, 0.34)) - 0.075, circle(x, y, -0.06, -0.4, 0.1), box(x, y, -0.06, -0.4, 0.04, 0.32), box(x, y, -0.06, -0.4, 0.32, 0.04));
    return Math.min(barrel, wheel, stroke(x, y, -0.3, -0.36, -0.86, -0.74, 0.09));
  },
  // Three great stones, one on the other two.
  (x, y) => {
    const stone = (cx: number, cy: number, w: number, h: number) => (Math.cbrt(Math.abs((x - cx) / w) ** 3 + Math.abs((y - cy) / h) ** 3) - 1) * Math.min(w, h);
    return Math.min(stone(-0.43, -0.42, 0.39, 0.38), stone(0.45, -0.44, 0.37, 0.36), stone(0.02, 0.34, 0.44, 0.35));
  },
  // A hill with a flag on it.
  (x, y) => {
    const mound = Math.max(circle(x, y, 0, -1.42, 1.16), -0.82 - y, Math.abs(x) - 0.86);
    const t = (x + 0.02) / 0.68, flag = Math.max(-x - 0.02, x - 0.66, Math.abs(y - 0.6) - 0.27 * (1 - t));
    return Math.min(mound, stroke(x, y, -0.02, -0.3, -0.02, 0.84, 0.06), flag);
  },
  // An open hand.
  (x, y) => {
    let d = Math.min(box(x, y, 0.02, -0.4, 0.33, 0.32), stroke(x, y, -0.26, -0.46, -0.72, 0.02, 0.15, 0.12));
    for (const [cx, top] of [[-0.3, 0.5], [-0.09, 0.74], [0.13, 0.7], [0.34, 0.46]]) d = Math.min(d, stroke(x, y, cx * 0.92, -0.16, cx, top, 0.085));
    return d;
  },
  // A hook on a rope's end, with a barb to it: what it has hold of comes along.
  (x0, y) => {
    const x = x0 - 0.05;
    let d = Math.min(stroke(x, y, 0.13, 0.33, 0.165, -0.01, 0.095, 0.122), bent(x, y, -0.15, -0.4, 0.47, 0.9, -Math.PI / 2, 0.125, 0.195), bent(x, y, -0.15, -0.4, 0.47, -Math.PI / 2, -3.35, 0.195, 0.07));
    d = Math.min(d, stroke(x, y, -0.62, -0.31, -0.7, 0.04, 0.085, 0.01), stroke(x, y, -0.6, -0.33, -0.4, -0.2, 0.07, 0.01), Math.abs(circle(x, y, 0.1, 0.46, 0.17)) - 0.07);
    // (The rope goes through its eye; and the lay of it shows.)
    const rope = Math.max(stroke(x, y, 0.1, 0.44, 0.1, 1.05, 0.085), y - 0.95), turn = (y + (x - 0.1) * 0.9) * 6.2, lay = Math.abs(turn - Math.floor(turn) - 0.5) / 6.2 - 0.014;
    return Math.min(Math.max(d, 0.045 - rope), Math.max(rope, -lay));
  },
];
/** How many of the squares are painted. */
export const ARMS_COUNT = CHARGE.length;

/** The fields dyed in two: below 0 is the darker half. */
const FIELD: Partial<Record<number, Shape>> = {
  [ARMS.quarters]: (x, y) => (x * y > 0 ? -1 : 1) * Math.min(Math.abs(x), Math.abs(y)),
  [ARMS.portcullis]: (_x, y) => y - 0.98,
  [ARMS.tower]: (x) => x,
  [ARMS.waves]: (_x, y) => y + 0.02,
  [ARMS.star]: (x) => -x,
  [ARMS.key]: (x, y) => (x + y) * 0.707,
};

/** What arms `k` show at (x, y) of their square (-1 to 1, y up): how far from the charge and from the field's darker half (below 0: on it; no such half: 9). */
export function armsAt(k: number, x: number, y: number): [number, number] {
  const f = FIELD[k];
  return [CHARGE[k](x, y), f ? f(x, y) : 9];
}

/** What a charge is painted in on a cloth of this colour (sRGB hex): pale on a dark one, dark on a light one, as heralds do. */
export const CHARGE_PALE = 0xf0dfae, CHARGE_DARK = 0x2b2320;
export function chargeOn(cloth: number): number {
  const lin = (c: number) => Math.pow(c / 255, 2.2);
  return 0.3 * lin((cloth >> 16) & 255) + 0.6 * lin((cloth >> 8) & 255) + 0.1 * lin(cloth & 255) > 0.36 ? CHARGE_DARK : CHARGE_PALE;
}

/** RGBA bytes, rows from the bottom up (as a texture is read). */
export function paintArms(size = ARMS_SIZE): Uint8Array {
  const out = new Uint8Array(size * size * 4), cell = size / ARMS_CELLS;
  // How soft an edge is: one pixel.
  const px = 2.3 / cell;
  const cover = (d: number) => Math.round(255 * Math.min(1, Math.max(0, 0.5 - d / px)));
  for (let k = 0; k < CHARGE.length; k++) {
    const cx = (k % ARMS_CELLS) * cell, cy = Math.floor(k / ARMS_CELLS) * cell;
    for (let j = 0; j < cell; j++) for (let i = 0; i < cell; i++) {
      // A little room is left round each, so its neighbours never show in the smaller levels.
      const x = (((i + 0.5) / cell) * 2 - 1) * 1.12, y = (((j + 0.5) / cell) * 2 - 1) * 1.12;
      const o = ((cy + j) * size + cx + i) * 4;
      const [charge, field] = armsAt(k, x, y);
      out[o] = cover(charge);
      out[o + 1] = cover(field);
      out[o + 3] = 255;
    }
  }
  return out;
}
