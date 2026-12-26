// What a block of a wall breaks into (rubble.ts draws it), as plain numbers so
// Node can test it: a cube cut by crooked planes into a handful of lumps that
// still fit together, and the splinters that lie about where it fell.

export interface RubbleShape {
  /** In the block's own box, -1 to 1 each way. */
  pos: number[];
  /** Which way the face looked before it broke. */
  nor: number[];
  /** Per vertex: the middle of its lump, and the lump's number. */
  lump: number[];
  /** Per vertex: 0 on the block's own skin, 1 where it broke. */
  torn: number[];
  idx: number[];
}

type V3 = [number, number, number];
interface Face {
  at: V3[];
  n: V3;
  torn: number;
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function cube(): Face[] {
  const out: Face[] = [];
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
    const n: V3 = [0, 0, 0];
    n[k] = s;
    const at = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => {
      const p: V3 = [0, 0, 0];
      p[k] = s;
      p[(k + 1) % 3] = u * s;
      p[(k + 2) % 3] = v;
      return p;
    });
    out.push({ at, n, torn: 0 });
  }
  return out;
}

/** What of a lump lies on the near side of a plane (n . p <= d), closed again where it was cut. */
export function cutLump(faces: readonly Face[], normal: V3, d: number): Face[] {
  const n = unit(normal), out: Face[] = [], rim: V3[] = [];
  for (const f of faces) {
    const at: V3[] = [];
    f.at.forEach((p, i) => {
      const q = f.at[(i + 1) % f.at.length], a = dot(p, n) - d, b = dot(q, n) - d;
      if (a <= 0) at.push(p);
      if (a < 0 !== b < 0 && a !== b) {
        const m = mix(p, q, a / (a - b));
        at.push(m);
        rim.push(m);
      }
    });
    if (at.length > 2) out.push({ ...f, at });
  }
  if (rim.length > 2) {
    // The cut face: its corners in order round the plane.
    const mid = rim.reduce((a, p) => [a[0] + p[0] / rim.length, a[1] + p[1] / rim.length, a[2] + p[2] / rim.length] as V3, [0, 0, 0] as V3);
    const u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u);
    const round = rim.map((p) => ({ p, a: Math.atan2(dot([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]], v), dot([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]], u)) })).sort((a, b) => a.a - b.a);
    const at = round.map((r) => r.p).filter((p, i, all) => Math.hypot(p[0] - all[(i + 1) % all.length][0], p[1] - all[(i + 1) % all.length][1], p[2] - all[(i + 1) % all.length][2]) > 1e-6);
    if (at.length > 2) out.push({ at, n, torn: 1 });
  }
  return out;
}

const both = (f: readonly Face[], n: V3, d: number): [Face[], Face[]] => [cutLump(f, n, d), cutLump(f, [-n[0], -n[1], -n[2]], -d)];

/** The lumps a block breaks into. `fine`: nine of them with a corner knocked off each, or only three (for the lightest setting). */
export function brokenBlock(fine: boolean): RubbleShape {
  let lumps: Face[][];
  if (!fine) {
    // One half, and the other cut in two through the wall.
    const [a, rest] = both(cube(), [1, 0.3, 0.18], -0.12);
    lumps = [a, ...both(rest, [0.2, -0.26, 1], 0.06)];
  } else {
    const [a, rest] = both(cube(), [0.16, 0.12, 1], -0.36), [b, c] = both(rest, [-0.24, 0.2, 1], 0.36);
    // Each third across, and the bigger half of it once more: along the bed, or through it.
    const across: Array<[V3, number, V3, number]> = [
      [[1, 0.24, 0.34], -0.2, [0.3, 1, -0.26], 0.1],
      [[1, -0.3, -0.2], 0.14, [-0.22, 1, 0.3], -0.08],
      [[1, 0.2, -0.36], -0.02, [0.25, 1, 0.2], 0.06],
    ];
    lumps = [a, b, c].flatMap((l, k) => {
      const [n1, d1, n2, d2] = across[k], [p, q] = both(l, n1, d1);
      return k === 1 ? [...both(p, n2, d2), q] : [p, ...both(q, n2, d2)];
    });
    // The corner each has lost: the one farthest out that way.
    const ways: V3[] = [[-1, 1, -0.9], [1, 0.8, -1], [0.9, -1, -1], [-1, 1, 0.3], [-1, -1, -0.2], [1, 1, 0.4], [-1, 0.9, 1], [1, 1, 1], [1, -1, 0.8]];
    lumps = lumps.map((l, k) => {
      const n = unit(ways[k]), far = Math.max(...l.flatMap((f) => f.at.map((p) => dot(p, n))));
      return cutLump(l, n, far - 0.3);
    });
  }
  const S: RubbleShape = { pos: [], nor: [], lump: [], torn: [], idx: [] };
  lumps.forEach((l, k) => {
    const all = l.flatMap((f) => f.at), mid = all.reduce((m, p) => [m[0] + p[0] / all.length, m[1] + p[1] / all.length, m[2] + p[2] / all.length] as V3, [0, 0, 0] as V3);
    for (const f of l) {
      const from = S.pos.length / 3;
      for (const p of f.at) {
        S.pos.push(...p);
        S.nor.push(...f.n);
        S.lump.push(...mid, k);
        S.torn.push(f.torn);
      }
      for (let i = 1; i < f.at.length - 1; i++) S.idx.push(from, from + i, from + i + 1);
    }
  });
  return S;
}

/** Splinters: small crooked lumps with six sides, about 1 across; `at` (per vertex) is where each lies about the middle of its heap (-1 to 1 each way), how big it is, and its number. */
export function splinters(n: number): { pos: number[]; at: number[]; idx: number[] } {
  const pos: number[] = [], at: number[] = [], idx: number[] = [];
  const chance = (k: number) => {
    const v = Math.sin(k * 127.1 + 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const SIDES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  for (let k = 0; k < n; k++) {
    // Spread evenly over a disc, the golden angle on from one to the next, the big ones nearer the middle.
    const a = k * 2.39996, r = Math.sqrt((k + 0.5) / n), big = 1.25 - r * 0.85 * (0.6 + 0.4 * chance(k));
    const from = pos.length / 3;
    for (let i = 0; i < 8; i++) {
      // A corner of a cube, drawn in by as much as chance has it.
      const j = (q: number) => 0.24 + 0.36 * chance(k * 29 + i * 3 + q);
      pos.push((i & 4 ? 1 : -1) * j(0), (i & 2 ? 1 : -1) * j(1) * 0.8, (i & 1 ? 1 : -1) * j(2));
      at.push(Math.cos(a) * r, Math.sin(a) * r, big, k);
    }
    for (const [p, q, s, t] of SIDES) idx.push(from + p, from + q, from + s, from + p, from + s, from + t);
  }
  return { pos, at, idx };
}
