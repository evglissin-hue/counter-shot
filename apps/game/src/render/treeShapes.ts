// Plant shapes, as plain triangle soups with no three.js in them, so the
// geometry, the silhouettes and the near and far split can be tested in Node
// and drawn into card textures at load.
//
// A plant is wood and leaves. Wood is tapered tubes. Leaves are squares of the
// painted leaf sheet (leafAtlas): each corner carries the point the square
// hangs from and its own offset in the square's plane, and the plant material
// (plantMaterial) or the card painter (treeRaster) turns the square to whoever
// looks. There are two kinds of square:
// - a cluster faces the viewer squarely: a crown of a few dozen, each lit as
//   a ball of leaves, is full from every side and never shows an edge;
// - a spray lies along a branch and turns about it: a spruce's branches keep
//   their length and droop and always show their twigs.
//
// The kinds, each meant to be known as a black shape against the sky:
// - the spruce: tier on tier of drooping, ragged branches up to a slim tip,
//   the trunk showing low down;
// - the oak: a stout trunk that forks into limbs, a heavy clump of leaves at
//   the end of each with sky between them;
// - the pine: a tall bare red stem, a few flat clouds of needles at its top;
// - the birch: a thin pale stem, a light, narrow crown that moves in any wind;
// - the dead tree: a bent trunk and bare forked limbs with twigs.
// Every builder takes a seed, so each variant is the same on every device.
// Parts: 0 wood, 1 foliage. Shade (0..1.1) is the baked darkening towards the
// inside and underside of a crown, read by the plant material.

import { MID_Z } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { bareUv, cellUv, type CellName } from "./leafAtlas";

export type V3 = [number, number, number];

export interface Soup {
  /** A point of wood, or the point a square of leaves hangs from. */
  pos: number[];
  nor: number[];
  /** Where on the leaf sheet. */
  uv: number[];
  /** A leaf corner's offset in its square's plane: right and up for a cluster, across the branch for a spray (metres; 0 for wood). */
  off: number[];
  /** A spray's branch direction; 0 for wood and clusters. */
  axis: number[];
  part: number[];
  shade: number[];
  idx: number[];
}

export function newSoup(): Soup {
  return { pos: [], nor: [], uv: [], off: [], axis: [], part: [], shade: [], idx: [] };
}

export function triangleCount(s: Soup): number {
  return s.idx.length / 3;
}

// --- the near and far split ------------------------------------------------------

/** The box round the battlefield inside which trees are full models (half width in x, half length in z from the field's middle). */
export const TREE_NEAR_X = 98;
export const TREE_NEAR_Z = 150;
/** Beyond the box a model fades into its card over this many metres (a dithered crossfade, so nothing pops in the orbit). */
export const TREE_FADE = 6;

/** How far (m) a point lies outside the battlefield box: 0 inside it. */
export function treeEdgeDistance(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - TREE_NEAR_X);
  const dz = Math.max(0, Math.abs(z - MID_Z) - TREE_NEAR_Z);
  return Math.hypot(dx, dz);
}

/** 0 (all model) to 1 (all card) at a distance outside the box. */
export function treeCardShare(d: number): number {
  const t = Math.min(1, Math.max(0, d / TREE_FADE));
  return t * t * (3 - 2 * t);
}

/** A tree is drawn as a model when it is not wholly a card yet. */
export function drawsAsModel(d: number): boolean {
  return d < TREE_FADE;
}

/** A tree is drawn as a card once any of it is one. */
export function drawsAsCard(d: number): boolean {
  return d > 0;
}

// --- small vectors ---------------------------------------------------------------

function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function add(a: V3, b: V3, k = 1): V3 {
  return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
}

function vert(s: Soup, p: V3, n: V3, uv: [number, number], ox: number, oy: number, axis: V3, part: number, shade: number): number {
  s.pos.push(p[0], p[1], p[2]);
  s.nor.push(n[0], n[1], n[2]);
  s.uv.push(uv[0], uv[1]);
  s.off.push(ox, oy);
  s.axis.push(axis[0], axis[1], axis[2]);
  s.part.push(part);
  s.shade.push(shade);
  return s.part.length - 1;
}

const NONE: V3 = [0, 0, 0];

// --- wood and leaves -------------------------------------------------------------

/** A tapered open tube from a to b in bark (2 * sides triangles). */
export function addTube(s: Soup, a: V3, b: V3, ra: number, rb: number, sides: number, shadeA: number, shadeB: number, cell: CellName = "bark") {
  const axis = norm(sub(b, a));
  const ref: V3 = Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(axis, ref));
  const v = cross(axis, u);
  const base = s.part.length;
  for (let ring = 0; ring < 2; ring++) {
    const c = ring === 0 ? a : b;
    const r = ring === 0 ? ra : rb;
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const n = add([u[0] * Math.cos(ang), u[1] * Math.cos(ang), u[2] * Math.cos(ang)], v, Math.sin(ang));
      vert(s, add(c, n, r), n, cellUv(cell, k / sides, ring), 0, 0, NONE, 0, ring === 0 ? shadeA : shadeB);
    }
  }
  const row = sides + 1;
  for (let k = 0; k < sides; k++) s.idx.push(base + k, base + k + 1, base + row + k, base + k + 1, base + row + k + 1, base + row + k);
}

/**
 * A trunk or a limb through several joints, in one piece: each ring lies square to the way the limb runs there, and turns no
 * more than it must from the last, so nothing gapes at a bend (2 * sides triangles a length).
 */
export function addLimb(s: Soup, joints: readonly V3[], radii: readonly number[], sides: number, shades: readonly number[], cell: CellName = "bark") {
  const n = joints.length;
  const base = s.part.length;
  let u: V3 | null = null;
  for (let i = 0; i < n; i++) {
    const a = joints[Math.max(0, i - 1)], b = joints[Math.min(n - 1, i + 1)];
    const axis = norm(sub(b, a));
    if (!u) u = norm(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    else {
      const d = u[0] * axis[0] + u[1] * axis[1] + u[2] * axis[2];
      u = norm(add(u, axis, -d));
    }
    const v = cross(axis, u);
    for (let k = 0; k <= sides; k++) {
      const ang = (k / sides) * Math.PI * 2;
      const out = add([u[0] * Math.cos(ang), u[1] * Math.cos(ang), u[2] * Math.cos(ang)], v, Math.sin(ang));
      // The bark is not stretched over a long limb: it is read there and back again.
      const t = i % 2;
      vert(s, add(joints[i], out, radii[i]), out, cellUv(cell, k / sides, t), 0, 0, NONE, 0, shades[i]);
    }
  }
  const row = sides + 1;
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < sides; k++) {
    const q = base + i * row + k;
    s.idx.push(q, q + 1, q + row, q + 1, q + row + 1, q + row);
  }
}

/** A cluster of leaves (2 triangles): a square of `half` metres to each side of p, turned by `roll`, lit as part of a crown that faces n. */
export function addCluster(s: Soup, p: V3, half: number, n: V3, shade: number, cell: CellName, roll: number, mirror: boolean) {
  const c = Math.cos(roll), sn = Math.sin(roll);
  const base = s.part.length;
  for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const u = (mirror ? -x : x) * 0.5 + 0.5, v = y * 0.5 + 0.5;
    const oy = (x * sn + y * c) * half;
    vert(s, p, n, cellUv(cell, u, v), (x * c - y * sn) * half, oy, NONE, 1, shade + 0.1 * (oy / half));
  }
  s.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A branch with its twigs (4 triangles): from its root along `yaw`, bent at the middle, `mid` and `tip` metres above or below the root there. */
export function addSpray(s: Soup, root: V3, yaw: number, len: number, half: number, mid: number, tip: number, shadeRoot: number, shadeTip: number, cell: CellName, mirror: boolean) {
  const dx = Math.cos(yaw), dz = Math.sin(yaw);
  const pts: V3[] = [root, [root[0] + dx * len * 0.52, root[1] + mid, root[2] + dz * len * 0.52], [root[0] + dx * len, root[1] + tip, root[2] + dz * len]];
  const dirs: V3[] = [norm(sub(pts[1], pts[0])), norm(sub(pts[2], pts[0])), norm(sub(pts[2], pts[1]))];
  const n = norm([dx * 0.72, 0.62, dz * 0.72]);
  const base = s.part.length;
  for (let r = 0; r < 3; r++) {
    const t = r / 2;
    for (const side of [-1, 1]) {
      const u = (mirror ? -side : side) * 0.5 + 0.5;
      vert(s, pts[r], n, cellUv(cell, u, t), side * half, 0, dirs[r], 1, shadeRoot + (shadeTip - shadeRoot) * Math.sqrt(t));
    }
  }
  for (let r = 0; r < 2; r++) {
    const o = base + r * 2;
    s.idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
}

/** A ball of clusters round c: `count` of them spread over it, the underside left open, each facing out from the ball and from the crown's own middle. */
function addClump(s: Soup, c: V3, r: number, count: number, rng: Rng, crown: V3, shadeAt: (y: number) => number, cells: readonly CellName[], size = 0.66, squash = 0.86) {
  const turn = rng.next() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const y = 1 - ((i + 0.5) / count) * 1.62; // from the top down to a little under the middle
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = turn + i * 2.399963 + (rng.next() - 0.5) * 0.5;
    const d: V3 = [Math.cos(a) * ring, y, Math.sin(a) * ring];
    const reach = r * (0.5 + rng.next() * 0.2);
    const p: V3 = [c[0] + d[0] * reach, c[1] + d[1] * reach * squash, c[2] + d[2] * reach];
    const away = norm(sub(p, crown));
    const n = norm([d[0] * 0.75 + away[0] * 0.75, d[1] * 0.75 + away[1] * 0.6 + 0.12, d[2] * 0.75 + away[2] * 0.75]);
    addCluster(s, p, r * size * (0.86 + rng.next() * 0.3), n, shadeAt(p[1]) * (0.8 + 0.2 * (d[1] * 0.5 + 0.5)) + (rng.next() - 0.5) * 0.08, cells[Math.floor(rng.next() * cells.length)], (rng.next() - 0.5) * 1.1, rng.next() < 0.5);
  }
}

// --- the kinds -------------------------------------------------------------------

export interface ConiferSpec {
  seed: number;
  /** Branch tiers. */
  whorls: number;
  /** Branches in the lowest tier (the top tier has about half). */
  fingers: number;
  height: number;
  radius: number;
  /** How high its lowest branches spring (m): an old one shows its trunk, a young one is green to the ground. */
  low?: number;
}

/** The spruce: a slim trunk and tiers of drooping branches, narrowing to a feathered tip. */
export function spruce(spec: ConiferSpec): Soup {
  const rng = new Rng(spec.seed);
  const s = newSoup();
  const H = spec.height;
  const y0 = spec.low ?? 1.75;
  const yTop = H - 1.15, thick = Math.min(1, H / 8.4);
  addLimb(s, [[0, 0, 0], [0.02, H * 0.26, 0], [0, H - 0.4, 0]], [0.27 * thick, 0.19 * thick, 0.015], 6, [0.75, 0.3, 0.2]);
  // Inner twigs hang round the stem: whoever looks sees branches in front of it, not a pole.
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.35) / 6;
    const y = y0 + (yTop - y0) * t, half = (spec.radius * (1 - t) * 0.42 + 0.3) * (0.9 + rng.next() * 0.2);
    addCluster(s, [0, y, 0], half, [0, 0.7, 0], 0.34 + t * 0.3, i % 2 ? "sprayA" : "sprayB", Math.PI + (rng.next() - 0.5) * 0.7, rng.next() < 0.5);
  }
  let yaw = rng.next() * Math.PI * 2;
  for (let i = 0; i < spec.whorls; i++) {
    const t = i / Math.max(1, spec.whorls - 1);
    const y = y0 + (yTop - y0) * Math.pow(t, 0.94);
    const r = spec.radius * Math.pow(1 - t, 0.86) * (0.88 + rng.next() * 0.2) + 0.42;
    const n = Math.max(4, Math.round(spec.fingers * (1 - 0.5 * t)));
    yaw += 2.4 + rng.next();
    for (let k = 0; k < n; k++) {
      // Some branches are missing or short: gaps and a ragged outline.
      const roll = rng.next();
      if (roll > 0.95 && t < 0.7) continue;
      const a = yaw + (k / n) * Math.PI * 2 + (rng.next() - 0.5) * 0.5;
      const len = r * (roll < 0.14 ? 0.62 : 0.84 + rng.next() * 0.3);
      // Low branches hang and turn up a little at the end; those near the top reach for the light.
      const hang = Math.min(y * 0.8, (0.36 - 0.62 * t) * len * (0.75 + rng.next() * 0.5));
      const half = 0.26 * len + 0.1;
      addSpray(s, [Math.cos(a) * 0.06, y - rng.next() * 0.28, Math.sin(a) * 0.06], a, len, half, -hang * 0.62, -hang, 0.18 + t * 0.34, 0.74 + t * 0.26 + rng.next() * 0.1, rng.next() < 0.5 ? "sprayA" : "sprayB", rng.next() < 0.5);
    }
  }
  // The leader: one small spray standing straight up.
  const top: V3 = [0, H - 1.25, 0];
  const base = s.part.length;
  for (let r = 0; r < 2; r++) for (const side of [-1, 1]) vert(s, [top[0], top[1] + r * 1.25, top[2]], [0, 0.8, 0.6], cellUv("sprayA", side * 0.5 + 0.5, 0.12 + r * 0.88), side * 0.3, 0, [0, 1, 0], 1, 0.8 + r * 0.25);
  s.idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  return s;
}

export interface PineSpec {
  seed: number;
  height: number;
  /** Clouds of needles, from the lowest side one to the top. */
  clouds: number;
}

/** The pine: a tall bare stem, dark below and red above, a few broken stubs on it, and flat clouds of needles near the top, sky between them. */
export function pine(spec: PineSpec): Soup {
  const rng = new Rng(spec.seed);
  const s = newSoup();
  const H = spec.height;
  const b1 = (rng.next() - 0.5) * 0.9, b2 = (rng.next() - 0.5) * 0.7;
  const at = (t: number): V3 => [b1 * Math.sin(t * 2.6) * t, H * t, b2 * Math.sin(t * 2.1) * t];
  addLimb(s, [at(0), at(0.26), at(0.55), at(0.8), at(0.95)], [0.3, 0.23, 0.17, 0.11, 0.03], 6, [0.5, 0.75, 1.15, 1.2, 1.1]);
  // Stubs where lower branches broke off.
  for (let i = 0; i < 3; i++) {
    const t = 0.3 + i * 0.1 + rng.next() * 0.05, a = rng.next() * 6.283, p = at(t), l = 0.5 + rng.next() * 0.6;
    addTube(s, p, [p[0] + Math.cos(a) * l, p[1] + 0.12, p[2] + Math.sin(a) * l], 0.05, 0.012, 3, 0.7, 0.7);
  }
  const crown = at(0.7);
  for (let i = 0; i < spec.clouds; i++) {
    const t = i / (spec.clouds - 1), a = i * 2.399963 + rng.next() * 0.7;
    const root = at(0.58 + 0.36 * t), out = (2.1 - 1.9 * t) * (0.7 + rng.next() * 0.5), r = 1.5 - 0.5 * t + rng.next() * 0.3;
    const c: V3 = [root[0] + Math.cos(a) * out, root[1] + 0.3 + rng.next() * 0.5, root[2] + Math.sin(a) * out];
    addTube(s, root, [c[0], c[1] - 0.1, c[2]], 0.075, 0.02, 4, 1.05, 0.8);
    // A cloud is a flat bed of tufts: wide, thin, light on top and dark below, its edge ragged.
    for (let k = 0; k < 10; k++) {
      const q = Math.sqrt((k + 0.4) / 10), b = k * 2.399963 + i, p: V3 = [c[0] + Math.cos(b) * r * q, c[1] + (1 - q * q) * 0.34 - 0.1 + (rng.next() - 0.5) * 0.12, c[2] + Math.sin(b) * r * q];
      const away = norm(sub(p, crown));
      addCluster(s, p, 0.46 + rng.next() * 0.16, norm([away[0] * 0.8, 0.75, away[2] * 0.8]), 0.36 + t * 0.26 + (1 - q) * 0.3 + rng.next() * 0.1, "small", (rng.next() - 0.5) * 1.2, rng.next() < 0.5);
    }
  }
  return s;
}

export interface OakSpec {
  seed: number;
  /** Clumps round the crown's waist, and above them (one more tops it). */
  waist: number;
  upper: number;
  /** Crown scale. */
  size: number;
}

/** The oak: a stout trunk, limbs that fork to a heavy clump of leaves each, sky between the clumps. */
export function oak(spec: OakSpec): Soup {
  const rng = new Rng(spec.seed);
  const s = newSoup();
  const Z = spec.size;
  const forkY = 1.9 + rng.next() * 0.4;
  const lean = (rng.next() - 0.5) * 0.4;
  const fork: V3 = [lean, forkY, 0];
  addLimb(s, [[0, -0.1, 0], [lean * 0.4, 0.7, 0], fork], [0.52, 0.36, 0.29], 8, [0.6, 0.7, 0.55]);
  const crown: V3 = [lean, forkY + 2.35 * Z, 0];
  const shade = (y: number) => 0.34 + Math.min(1, Math.max(0, (y - forkY - 0.4) / (4.9 * Z))) * 0.62;
  const cells: readonly CellName[] = ["leafA", "leafB"];
  // The leader and three big limbs; every clump hangs on the nearest of them.
  const leader = add(fork, [0.1, 1, 0.05], 2.5 * Z);
  addTube(s, fork, leader, 0.22, 0.1, 6, 0.5, 0.4);
  const a0 = rng.next() * Math.PI * 2;
  const limbs: V3[] = [];
  for (let i = 0; i < 3; i++) {
    const az = a0 + (i / 3) * Math.PI * 2 + (rng.next() - 0.5) * 0.5;
    const p = add(fork, [Math.cos(az) * 0.78, 0.72, Math.sin(az) * 0.78], 1.35 * Z);
    addTube(s, fork, p, 0.2, 0.13, 6, 0.5, 0.42);
    limbs.push(p);
  }
  const hang = (c: V3, r: number, n: number, from: V3[]) => {
    let best = from[0], bd = 1e9;
    for (const f of from) {
      const d = Math.hypot(f[0] - c[0], f[1] - c[1], f[2] - c[2]);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    addTube(s, best, [c[0], c[1] - r * 0.1, c[2]], 0.1, 0.035, 4, 0.42, 0.35);
    addClump(s, c, r, n, rng, crown, shade, cells);
  };
  for (let i = 0; i < spec.waist; i++) {
    const az = a0 + 0.4 + (i / spec.waist) * Math.PI * 2 + (rng.next() - 0.5) * 0.45;
    const out = (1.95 + rng.next() * 0.5) * Z;
    hang([lean + Math.cos(az) * out, forkY + (1.3 + rng.next() * 0.9) * Z, Math.sin(az) * out], (1.12 + rng.next() * 0.3) * Z, 10, limbs);
  }
  for (let i = 0; i < spec.upper; i++) {
    const az = a0 + 1.1 + (i / spec.upper) * Math.PI * 2 + (rng.next() - 0.5) * 0.5;
    const out = (1.05 + rng.next() * 0.4) * Z;
    hang([lean + Math.cos(az) * out, forkY + (2.9 + rng.next() * 0.6) * Z, Math.sin(az) * out], (1.2 + rng.next() * 0.25) * Z, 10, [leader]);
  }
  hang([lean + (rng.next() - 0.5) * 0.5, forkY + 4.15 * Z, (rng.next() - 0.5) * 0.5], 1.22 * Z, 11, [leader]);
  return s;
}

export interface BirchSpec {
  seed: number;
  height: number;
  radius: number;
  /** Clusters in the crown. */
  leaves: number;
}

/** The birch: a thin pale stem with a slight bend, fine rising branches, and small leaves hung loosely round them. */
export function birch(spec: BirchSpec): Soup {
  const rng = new Rng(spec.seed);
  const s = newSoup();
  const H = spec.height;
  const bend = (rng.next() - 0.5) * 0.7, bend2 = (rng.next() - 0.5) * 0.7;
  const at = (t: number): V3 => [bend * t * t, H * t, bend2 * t * t];
  const R = [0.15, 0.11, 0.07, 0.015];
  addLimb(s, [0, 1, 2, 3].map((i) => at(i * 0.31)), R, 6, [1, 0.95, 0.92, 0.9], "birch");
  const crown: V3 = at(0.62);
  const wide = (t: number) => spec.radius * Math.pow(Math.sin(Math.min(1, Math.max(0, (t - 0.22) / 0.8)) * Math.PI * 0.94 + 0.12), 0.8);
  for (let i = 0; i < 7; i++) {
    const t = 0.32 + (i / 7) * 0.5;
    const az = i * 2.4 + rng.next();
    const root = at(t);
    const r = wide(t + 0.1) * 0.8;
    addTube(s, root, [root[0] + Math.cos(az) * r, root[1] + r * 0.9, root[2] + Math.sin(az) * r], 0.04, 0.01, 3, 0.7, 0.6, "birch");
  }
  for (let i = 0; i < spec.leaves; i++) {
    const t = 0.27 + ((i + 0.5) / spec.leaves) * 0.75;
    const az = i * 2.399963 + rng.next() * 0.8;
    const k = 0.45 + 0.6 * Math.sqrt(rng.next());
    const c = at(Math.min(1, t)), r = wide(t) * k;
    const p: V3 = [c[0] + Math.cos(az) * r, c[1] + (rng.next() - 0.5) * 0.4, c[2] + Math.sin(az) * r];
    const n = norm(add(norm(sub(p, crown)), [0, 0.25, 0]));
    addCluster(s, p, (0.5 + rng.next() * 0.22) * (t > 0.88 ? 0.8 : 1), n, 0.42 + k * 0.34 + (t - 0.27) * 0.3 + (rng.next() - 0.5) * 0.1, "small", (rng.next() - 0.5) * 1.2, rng.next() < 0.5);
  }
  return s;
}

export interface DeadSpec {
  seed: number;
  /** Bare limbs off the trunk. */
  limbs: number;
}

/** The dead tree: a bent trunk, bare kinked limbs and twigs, a split top. */
export function deadTree(spec: DeadSpec): Soup {
  const rng = new Rng(spec.seed);
  const s = newSoup();
  const w = 0.85;
  // The trunk bends over three joints.
  const joints: V3[] = [[0, 0, 0]];
  const drift = (rng.next() - 0.5) * 0.5;
  const drift2 = (rng.next() - 0.5) * 0.5;
  for (let i = 1; i <= 3; i++) joints.push([joints[i - 1][0] + drift * 0.5, i * 1.55, joints[i - 1][2] + drift2 * 0.5]);
  const radii = [0.27, 0.19, 0.12, 0.06];
  addLimb(s, joints, radii, 6, [w, w, w, w]);
  // The top splits in two.
  const crown = joints[3];
  for (const sg of [-1, 1]) {
    const tip = add(crown, [sg * (0.5 + rng.next() * 0.4), 1.3 + rng.next() * 0.5, (rng.next() - 0.5) * 0.6]);
    addTube(s, crown, tip, 0.06, 0.012, 4, w, w);
  }
  for (let i = 0; i < spec.limbs; i++) {
    const h = 1.5 + (i / spec.limbs) * 3.1 + rng.next() * 0.3;
    const at: V3 = [joints[Math.min(2, Math.floor(h / 1.55))][0] * 0.9 + drift * 0.2, h, joints[Math.min(2, Math.floor(h / 1.55))][2] * 0.9];
    const az = i * 2.4 + rng.next() * 1.0;
    const el = 1.0 + rng.next() * 0.45;
    const len = 1.5 + rng.next() * 1.0;
    const mid = add(at, [Math.sin(el) * Math.cos(az), Math.cos(el) * 0.5, Math.sin(el) * Math.sin(az)], len * 0.55);
    addTube(s, at, mid, 0.09, 0.055, 4, w, w);
    const az2 = az + (rng.next() - 0.5) * 0.9;
    const el2 = el - 0.45 - rng.next() * 0.4;
    const tip = add(mid, [Math.sin(el2) * Math.cos(az2), Math.cos(el2), Math.sin(el2) * Math.sin(az2)], len * 0.6);
    addTube(s, mid, tip, 0.055, 0.012, 4, w, w);
    // A twig forking off the outer part.
    const az3 = az2 + (rng.next() < 0.5 ? -1 : 1) * (0.7 + rng.next() * 0.5);
    const tw = add(mid, [Math.cos(az3) * 0.8, 0.45 + rng.next() * 0.4, Math.sin(az3) * 0.8], len * 0.45);
    addTube(s, mid, tw, 0.04, 0.01, 3, w, w);
  }
  return s;
}

/** A fallen trunk along x, half sunk in the grass: bent a little, its branches broken off short, moss and fern along its back. */
export function fallenLog(seed: number): Soup {
  const rng = new Rng(seed);
  const s = newSoup();
  const joints: V3[] = [], radii: number[] = [];
  for (let i = 0; i <= 3; i++) {
    const t = i / 3;
    joints.push([-2.5 + 5 * t, 0.2 + (rng.next() - 0.5) * 0.07 - t * 0.05, Math.sin(t * 2.6) * 0.22]);
    radii.push(0.34 - t * 0.12);
  }
  addLimb(s, joints, radii, 8, [0.9, 0.9, 0.9, 0.9]);
  // Its ends: pale broken wood.
  addTube(s, joints[0], add(joints[0], [-0.05, 0.01, 0]), radii[0], 0.02, 8, 1.7, 1.35);
  addTube(s, joints[3], add(joints[3], [0.16, 0.05, 0]), radii[3], 0.03, 8, 1.4, 1.75);
  for (let i = 0; i < 4; i++) {
    const t = 0.16 + i * 0.22 + rng.next() * 0.08, a = (rng.next() - 0.5) * 2.4, r = 0.34 - t * 0.12;
    const at: V3 = [-2.5 + 5 * t, 0.2, Math.sin(t * 2.6) * 0.22], len = 0.3 + rng.next() * 0.5;
    const dir = norm([0.45 + rng.next() * 0.3, Math.cos(a), Math.sin(a)]);
    addTube(s, add(at, dir, r * 0.7), add(at, dir, r + len), 0.075, 0.05, 5, 0.85, 0.95);
    addTube(s, add(at, dir, r + len), add(at, dir, r + len + 0.03), 0.05, 0.005, 5, 1.7, 1.7);
  }
  for (let i = 0; i < 9; i++) {
    const t = 0.05 + rng.next() * 0.9, a = (rng.next() - 0.5) * 1.5, r = 0.33 - t * 0.12;
    const p: V3 = [-2.5 + 5 * t, 0.2 + Math.cos(a) * r, Math.sin(t * 2.6) * 0.22 + Math.sin(a) * r];
    addCluster(s, p, 0.13 + rng.next() * 0.12, norm([0, Math.cos(a), Math.sin(a)]), 0.5 + rng.next() * 0.3, "small", rng.next() * 6.28, rng.next() < 0.5);
  }
  for (let i = 0; i < 5; i++) {
    const t = rng.next(), side = rng.next() < 0.5 ? -1 : 1;
    addCluster(s, [-2.4 + 4.8 * t, 0.2, side * (0.36 + rng.next() * 0.16)], 0.3 + rng.next() * 0.12, norm([0, 1, side * 0.6]), 0.55 + rng.next() * 0.25, "fern", 0, rng.next() < 0.5);
  }
  return s;
}

/** The stump it left: roots, a pale cut top, fern about its foot. */
export function stump(seed: number): Soup {
  const rng = new Rng(seed);
  const s = newSoup();
  const top = 0.52;
  addLimb(s, [[0, -0.15, 0], [0, 0.16, 0], [0.02, top, 0]], [0.52, 0.38, 0.35], 9, [0.75, 0.9, 0.95]);
  addTube(s, [0.02, top - 0.004, 0], [0.02, top + 0.012, 0], 0.352, 0.01, 9, 1.75, 1.5);
  // The sliver that tore as it fell.
  addTube(s, [-0.26, top - 0.02, 0.06], [-0.3, top + 0.3, 0.08], 0.1, 0.012, 4, 1.5, 1.8);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + rng.next() * 0.5, len = 0.55 + rng.next() * 0.35;
    addTube(s, [Math.cos(a) * 0.28, 0.16, Math.sin(a) * 0.28], [Math.cos(a) * (0.35 + len), -0.12, Math.sin(a) * (0.35 + len)], 0.13, 0.04, 5, 0.85, 0.75);
  }
  for (let i = 0; i < 7; i++) {
    const a = rng.next() * 6.28, low = i < 4;
    addCluster(s, [Math.cos(a) * (low ? 0.62 : 0.36), low ? 0.16 : 0.2 + rng.next() * 0.26, Math.sin(a) * (low ? 0.62 : 0.36)], low ? 0.3 : 0.15, norm([Math.cos(a), 0.8, Math.sin(a)]), 0.5 + rng.next() * 0.3, low ? "fern" : "small", low ? 0 : rng.next() * 6.28, rng.next() < 0.5);
  }
  return s;
}

/** A round shrub: a low dome of small leaves, wider than it is tall. */
export function shrub(seed: number, clusters = 9): Soup {
  const rng = new Rng(seed);
  const s = newSoup();
  for (let i = 0; i < clusters; i++) {
    const a = i * 2.399963 + rng.next() * 0.6, k = Math.sqrt((i + 0.3) / clusters);
    const p: V3 = [Math.cos(a) * 0.72 * k, 0.62 - 0.4 * k * k + (rng.next() - 0.5) * 0.12, Math.sin(a) * 0.72 * k];
    const n = norm([Math.cos(a) * k, 0.75 - 0.35 * k, Math.sin(a) * k]);
    addCluster(s, p, 0.44 + rng.next() * 0.14, n, 0.42 + p[1] * 0.75 + (rng.next() - 0.5) * 0.1, rng.next() < 0.3 ? "leafB" : "small", (rng.next() - 0.5) * 0.9, rng.next() < 0.5);
  }
  return s;
}

/** Gorse: a spiky mound, standing upright, in yellow flower. */
export function gorse(seed: number, clusters = 7): Soup {
  const rng = new Rng(seed);
  const s = newSoup();
  for (let i = 0; i < clusters; i++) {
    const a = i * 2.399963 + rng.next() * 0.6, k = Math.sqrt((i + 0.2) / clusters);
    const p: V3 = [Math.cos(a) * 0.55 * k, 0.6 - 0.24 * k + (rng.next() - 0.5) * 0.1, Math.sin(a) * 0.55 * k];
    const n = norm([Math.cos(a) * k, 0.8 - 0.3 * k, Math.sin(a) * k]);
    addCluster(s, p, 0.56 + rng.next() * 0.16, n, 0.5 + p[1] * 0.6 + (rng.next() - 0.5) * 0.08, "gorse", (rng.next() - 0.5) * 0.5, rng.next() < 0.5);
  }
  return s;
}

/** The share of its clusters a bare tree has lost: the rest are twigs. */
export const SHED = 0.58;
/** Which plants stand bare in winter, and the size of the cells their leaves wear (how many the leaf sheet has across and up). */
export const BARE: Partial<Record<TreeKind["species"], readonly [number, number]>> = { broadleaf: [4, 2], birch: [8, 4] };

/** The same plant in winter: twigs where its leaves were, and fewer clusters of them (the plant material does the same). */
export function inWinter(s: Soup, cells: readonly [number, number]): Soup {
  const uv = s.uv.slice(), off = s.off.slice();
  s.part.forEach((p, i) => {
    if (!p) return;
    [uv[i * 2], uv[i * 2 + 1]] = bareUv([uv[i * 2], uv[i * 2 + 1]], cells);
    const own = s.pos[i * 3] * 7.31 + s.pos[i * 3 + 1] * 3.17 + s.pos[i * 3 + 2] * 5.73;
    if (own - Math.floor(own) < SHED) off[i * 2] = off[i * 2 + 1] = 0;
  });
  return { ...s, uv, off };
}

/**
 * Where every corner stands for a viewer looking from `view` (unit, towards the viewer) with the picture's `right` and `up`:
 * the same sums as the plant material's vertex stage. x, y, z per vertex.
 */
export function spread(s: Soup, view: V3 = [0, 0, 1], right: V3 = [1, 0, 0], up: V3 = [0, 1, 0]): Float32Array {
  const out = new Float32Array(s.pos.length);
  for (let i = 0; i < s.part.length; i++) {
    const o = i * 3, ox = s.off[i * 2], oy = s.off[i * 2 + 1];
    let d: V3 = NONE;
    const ax: V3 = [s.axis[o], s.axis[o + 1], s.axis[o + 2]];
    if (ax[0] || ax[1] || ax[2]) {
      const w = cross(ax, view), l = Math.max(1e-4, Math.hypot(w[0], w[1], w[2]));
      d = [(w[0] / l) * ox, (w[1] / l) * ox, (w[2] / l) * ox];
    } else if (ox || oy) d = [right[0] * ox + up[0] * oy, right[1] * ox + up[1] * oy, right[2] * ox + up[2] * oy];
    out[o] = s.pos[o] + d[0];
    out[o + 1] = s.pos[o + 1] + d[1];
    out[o + 2] = s.pos[o + 2] + d[2];
  }
  return out;
}

/** The kinds and their variants, in one place: the scatter and the card painter both read this list. */
export interface TreeKind {
  id: string;
  /** Picks the palette, the wind's stiffness and how its leaves turn. */
  species: "conifer" | "pine" | "broadleaf" | "birch" | "dead";
  build: () => Soup;
}

export const TREE_KINDS: TreeKind[] = [
  { id: "spruce-a", species: "conifer", build: () => spruce({ seed: 31, whorls: 13, fingers: 9, height: 9.6, radius: 2.2 }) },
  { id: "spruce-b", species: "conifer", build: () => spruce({ seed: 47, whorls: 12, fingers: 8, height: 8.4, radius: 2.0 }) },
  { id: "young", species: "conifer", build: () => spruce({ seed: 58, whorls: 9, fingers: 7, height: 5.4, radius: 1.45, low: 0.8 }) },
  { id: "pine", species: "pine", build: () => pine({ seed: 22, height: 10.4, clouds: 7 }) },
  { id: "oak-a", species: "broadleaf", build: () => oak({ seed: 12, waist: 5, upper: 3, size: 1 }) },
  { id: "oak-b", species: "broadleaf", build: () => oak({ seed: 29, waist: 4, upper: 3, size: 0.92 }) },
  { id: "birch", species: "birch", build: () => birch({ seed: 63, height: 8.4, radius: 1.55, leaves: 72 }) },
  { id: "dead", species: "dead", build: () => deadTree({ seed: 5, limbs: 5 }) },
];
