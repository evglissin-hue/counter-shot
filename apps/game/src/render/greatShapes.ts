// What the two other castles are built of, as plain numbers so Node can test
// it (greatStones.ts draws them): one great rough stone and one log, each a
// body of plain faces that the shader cuts to the size of its piece and makes
// unlike every other. No three.js here.

export interface Shape {
  pos: number[];
  nor: number[];
  /** A log's corners: how far round it (0 to 1), and which ring: 0 the foot's face, 1 the foot, 2 on the way up, 3 the head, 4 the head's face. A stone's: nothing. */
  more: number[];
  idx: number[];
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A great stone: the six faces of a box, each a low tent about its middle, and between them bands where the edges and the
 * corners have gone. `pos` says which corner of the box it is (or the middle of a face), `nor` whose face; how much has gone
 * there is each stone's own chance (greatStones.ts), so 56 triangles do for all of them.
 */
export function boulderShape(): Shape {
  const S: Shape = { pos: [], nor: [], more: [], idx: [] }, seen: V3[] = [];
  /** Roughly where a corner comes to lie, to know which way round a triangle goes. */
  const put = (at: V3, n: V3): number => {
    S.pos.push(...at);
    S.nor.push(...n);
    S.more.push(0, 0);
    seen.push([0, 1, 2].map((k) => at[k] * (n[k] ? 1 : 0.8)) as V3);
    return seen.length - 1;
  };
  const tri = (a: number, b: number, c: number, out: V3) => {
    if (dot(cross(sub(seen[b], seen[a]), sub(seen[c], seen[a])), out) >= 0) S.idx.push(a, b, c);
    else S.idx.push(a, c, b);
  };
  const corner = new Map<string, number>(), key = (k: number, at: V3) => `${k}|${at.join()}`;
  for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
    const n: V3 = [0, 0, 0];
    n[k] = s;
    const round = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([u, v]) => {
      const at: V3 = [0, 0, 0];
      at[k] = s;
      at[(k + 1) % 3] = u;
      at[(k + 2) % 3] = v;
      const i = put(at, n);
      corner.set(key(k, at), i);
      return i;
    });
    const mid = put(n, n);
    round.forEach((i, q) => tri(mid, i, round[(q + 1) % 4], n));
  }
  // The edges, between two faces each, and the corners, between three.
  for (let k = 0; k < 3; k++) {
    const m = (k + 1) % 3, r = (k + 2) % 3;
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const ends = [-1, 1].map((e) => {
        const at: V3 = [0, 0, 0];
        at[k] = s;
        at[m] = t;
        at[r] = e;
        return [corner.get(key(k, at))!, corner.get(key(m, at))!];
      });
      const out: V3 = [0, 0, 0];
      out[k] = s;
      out[m] = t;
      tri(ends[0][0], ends[1][0], ends[0][1], out);
      tri(ends[1][0], ends[1][1], ends[0][1], out);
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    const at: V3 = [x, y, z];
    tri(corner.get(key(0, at))!, corner.get(key(1, at))!, corner.get(key(2, at))!, at);
  }
  return S;
}

/** A log with so many sides, along y: its two cut faces, and its round in two lengths (so that it can bend, or run to a point). */
export function logShape(sides: number): Shape {
  const S: Shape = { pos: [], nor: [], more: [], idx: [] };
  const ring = (y: number, code: number, n: V3 | null, count: number): number => {
    const from = S.pos.length / 3;
    for (let i = 0; i < count; i++) {
      const a = (i / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      S.pos.push(c, y, s);
      S.nor.push(...(n ?? [c, 0, s]));
      S.more.push(i / sides, code);
    }
    return from;
  };
  const foot = ring(-1, 0, [0, -1, 0], sides), round = [ring(-1, 1, null, sides + 1), ring(0, 2, null, sides + 1), ring(1, 3, null, sides + 1)], head = ring(1, 4, [0, 1, 0], sides);
  for (let i = 1; i < sides - 1; i++) {
    S.idx.push(foot, foot + i, foot + i + 1);
    S.idx.push(head, head + i + 1, head + i);
  }
  for (let q = 0; q < 2; q++) for (let i = 0; i < sides; i++) {
    const a = round[q] + i, b = round[q + 1] + i;
    S.idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  return S;
}
