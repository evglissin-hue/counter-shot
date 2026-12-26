// Rocks as a mason would rough them out: a solid cut by planes, so every face
// is flat and every edge runs true, then each edge worn round. No three.js in
// here, so Node can test it.
//
// Each face is worked out by clipping a big square on its plane by all the
// other planes. The corners are then drawn in a little towards the middle of
// their face, and the gaps along the edges and at the corners are filled with
// faces whose normals turn from one side to the other: that is the wear, and
// what catches the light.

import { Rng } from "@keepfall/core";

type V3 = [number, number, number];

export interface RockShape {
  pos: number[];
  nor: number[];
  idx: number[];
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export interface Plane {
  n: V3;
  d: number;
}

/** The faces of the solid inside every plane (dot(n, p) <= d), each a loop of corners counter-clockwise from outside. */
export function solidFaces(planes: Plane[]): Array<{ n: V3; loop: V3[] }> {
  const out: Array<{ n: V3; loop: V3[] }> = [];
  planes.forEach((p, i) => {
    const ref: V3 = Math.abs(p.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(ref, p.n)), v = cross(p.n, u);
    const c: V3 = [p.n[0] * p.d, p.n[1] * p.d, p.n[2] * p.d];
    const S = 8;
    let loop: V3[] = ([[-S, -S], [S, -S], [S, S], [-S, S]] as const).map(([a, b]) => [c[0] + u[0] * a + v[0] * b, c[1] + u[1] * a + v[1] * b, c[2] + u[2] * a + v[2] * b]);
    for (let j = 0; j < planes.length && loop.length; j++) {
      if (j === i) continue;
      const q = planes[j];
      const next: V3[] = [];
      for (let k = 0; k < loop.length; k++) {
        const a = loop[k], b = loop[(k + 1) % loop.length];
        const da = dot(q.n, a) - q.d, db = dot(q.n, b) - q.d;
        if (da <= 0) next.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) next.push(mix(a, b, da / (da - db)));
      }
      loop = next;
    }
    // Drop corners that fell on top of each other, and slivers.
    loop = loop.filter((a, k) => Math.hypot(...sub(a, loop[(k + 1) % loop.length])) > 1e-4);
    if (loop.length >= 3) out.push({ n: p.n, loop });
  });
  return out;
}

export interface RockSpec {
  seed: number;
  /** How many cuts. */
  cuts: number;
  /** How far the edges are worn (0: sharp; 0.1: well rounded). */
  wear: number;
  /** Height and depth against its width. */
  tall?: number;
  deep?: number;
}

/** One rock about a metre to each side, its underside flat a little below 0. */
export function rockShape(spec: RockSpec): RockShape {
  const rng = new Rng(spec.seed);
  const planes: Plane[] = [{ n: [0, -1, 0], d: 0.32 }];
  const turn = rng.next() * 6.28;
  for (let i = 0; i < spec.cuts; i++) {
    // Spread over the ball, a little to one side each, some cut deep and some shallow.
    const y = 1 - ((i + 0.5) / spec.cuts) * 1.72, r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = turn + i * 2.399963;
    const n = norm([Math.cos(a) * r + (rng.next() - 0.5) * 0.55, y + (rng.next() - 0.5) * 0.4, Math.sin(a) * r + (rng.next() - 0.5) * 0.55]);
    planes.push({ n, d: 0.72 + rng.next() * 0.26 });
  }
  const s = wornSolid(planes, spec.wear);
  const ty = spec.tall ?? 0.8, tz = spec.deep ?? 0.86;
  for (let i = 0; i < s.pos.length; i += 3) {
    s.pos[i + 1] *= ty;
    s.pos[i + 2] *= tz;
    const n = norm([s.nor[i], s.nor[i + 1] / ty, s.nor[i + 2] / tz]);
    s.nor[i] = n[0];
    s.nor[i + 1] = n[1];
    s.nor[i + 2] = n[2];
  }
  return s;
}

/**
 * A stone of about this size (half extents), roughed out by so many cuts: between a ball (`square` 0) and a block (1), no two
 * cuts quite as deep. Its middle is at 0.
 */
export function fittedStone(seed: number, hx: number, hy: number, hz: number, cuts: number, wear: number, square = 0.5): RockShape {
  const rng = new Rng(seed), planes: Plane[] = [];
  const reach = (n: V3) => {
    const a = Math.abs(n[0]) * hx, b = Math.abs(n[1]) * hy, c = Math.abs(n[2]) * hz;
    return (a + b + c) * square * 0.86 + Math.hypot(a, b, c) * (1 - square * 0.86);
  };
  // The six sides first, each a little askew, then cuts over the rest of it.
  for (const n of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]) {
    const m = norm([n[0] + (rng.next() - 0.5) * 0.2, n[1] + (rng.next() - 0.5) * 0.2, n[2] + (rng.next() - 0.5) * 0.2]);
    planes.push({ n: m, d: reach(m) * (0.95 + rng.next() * 0.07) });
  }
  const turn = rng.next() * 6.28;
  for (let i = 0; i < cuts; i++) {
    const y = 1 - ((i + 0.5) / cuts) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), a = turn + i * 2.399963;
    const n = norm([Math.cos(a) * r + (rng.next() - 0.5) * 0.4, y + (rng.next() - 0.5) * 0.35, Math.sin(a) * r + (rng.next() - 0.5) * 0.4]);
    planes.push({ n, d: reach(n) * (0.86 + rng.next() * 0.12) });
  }
  return wornSolid(planes, wear);
}

/** The solid inside these planes, its edges and corners worn. */
export function wornSolid(planes: Plane[], wear: number): RockShape {
  const spec = { wear };
  const faces = solidFaces(planes);
  const s: RockShape = { pos: [], nor: [], idx: [] };
  const key = (p: V3) => `${Math.round(p[0] * 2000)},${Math.round(p[1] * 2000)},${Math.round(p[2] * 2000)}`;
  /** Every face's drawn-in corner at each true corner, with the way round the corner it lies. */
  const corners = new Map<string, { at: V3; mine: number[]; mid: V3[] }>();
  /** Each edge from one side, waiting for the face on the other. */
  const edges = new Map<string, [number, number]>();
  const tri = (a: number, b: number, c: number, out: V3) => {
    const P = (i: number): V3 => [s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]];
    if (dot(cross(sub(P(b), P(a)), sub(P(c), P(a))), out) >= 0) s.idx.push(a, b, c);
    else s.idx.push(a, c, b);
  };
  for (const f of faces) {
    const m: V3 = [0, 0, 0];
    for (const p of f.loop) for (let i = 0; i < 3; i++) m[i] += p[i] / f.loop.length;
    const ids = f.loop.map((p) => {
      const l = Math.hypot(...sub(m, p)) || 1;
      const q = mix(p, m, Math.min(0.45, spec.wear / l));
      s.pos.push(q[0], q[1], q[2]);
      s.nor.push(f.n[0], f.n[1], f.n[2]);
      return s.pos.length / 3 - 1;
    });
    for (let k = 1; k < ids.length - 1; k++) tri(ids[0], ids[k], ids[k + 1], f.n);
    if (spec.wear <= 0) continue;
    f.loop.forEach((p, k) => {
      const c = corners.get(key(p)) ?? { at: p, mine: [], mid: [] };
      c.mine.push(ids[k]);
      c.mid.push(f.n);
      corners.set(key(p), c);
      const n = (k + 1) % ids.length;
      const there = edges.get(`${key(f.loop[n])}|${key(p)}`);
      if (there) {
        // The face across this edge has been here: fill the gap between the two.
        const g = there;
        const out = norm([f.n[0] + s.nor[g[0] * 3], f.n[1] + s.nor[g[0] * 3 + 1], f.n[2] + s.nor[g[0] * 3 + 2]]);
        tri(ids[k], ids[n], g[0], out);
        tri(ids[k], g[0], g[1], out);
      } else edges.set(`${key(p)}|${key(f.loop[n])}`, [ids[k], ids[n]]);
    });
  }
  // The corners: a small cap over each, its rim taken in order round the way out.
  for (const c of corners.values()) {
    if (c.mine.length < 3) continue;
    const out = norm(c.mid.reduce<V3>((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]));
    const u = norm(cross(Math.abs(out[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], out)), v = cross(out, u);
    const order = c.mine
      .map((i) => {
        const d = sub([s.pos[i * 3], s.pos[i * 3 + 1], s.pos[i * 3 + 2]], c.at);
        return { i, a: Math.atan2(dot(d, v), dot(d, u)) };
      })
      .sort((a, b) => a.a - b.a);
    for (let k = 1; k < order.length - 1; k++) tri(order[0].i, order[k].i, order[k + 1].i, out);
  }
  return s;
}

/** Two or more rocks grown together. */
export function rockPile(parts: Array<{ shape: RockShape; at: V3; size: number; yaw: number }>): RockShape {
  const out: RockShape = { pos: [], nor: [], idx: [] };
  for (const p of parts) {
    const base = out.pos.length / 3, c = Math.cos(p.yaw), n = Math.sin(p.yaw);
    for (let i = 0; i < p.shape.pos.length; i += 3) {
      const [x, y, z] = [p.shape.pos[i], p.shape.pos[i + 1], p.shape.pos[i + 2]];
      out.pos.push((x * c + z * n) * p.size + p.at[0], y * p.size + p.at[1], (z * c - x * n) * p.size + p.at[2]);
      const [a, b, d] = [p.shape.nor[i], p.shape.nor[i + 1], p.shape.nor[i + 2]];
      out.nor.push(a * c + d * n, b, d * c - a * n);
    }
    for (const i of p.shape.idx) out.idx.push(base + i);
  }
  return out;
}
