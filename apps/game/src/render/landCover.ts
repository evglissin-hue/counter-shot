// What covers the land, said in one place: woods in stands with edges and
// clearings, fields inside their walls, hay and cropped turf, drifts of
// flowers, the ways that carts and sheep have worn, and where a hollow holds
// its shade. It is painted once at load into two small maps seen from above
// (COVER_CELL metres to a texel). The ground's shader reads them
// (groundPaint), and so does everything that is planted (planting,
// grassLogic), so a wood stands on its own dark floor and tall grass stands
// where the ground is painted as hay. No three.js in here, so Node can test
// it.
//
// The land is the same seen from either castle (map.ts turns it through the
// middle of the field), so its cover is laid out once, as the gunner of
// either side sees it: `a` metres to his left, `v` metres ahead of the middle
// of the field. His own guns are at v = -60, the castle he aims at at v = 75.

import { HILL, MID_Z, VALLEY_GRID, valleyGrid } from "@keepfall/content";
import { bridgeDistance, castleDistance, hillEdge, routeEdge, streamEdge } from "./valleyWays";

/** The maps' side in texels, and what one texel covers (m). They lie square about the middle of the field. */
export const COVER_SIZE = 448;
export const COVER_CELL = 2;
/** Half of what they cover (m). */
export const COVER_REACH = (COVER_SIZE * COVER_CELL) / 2;
/** A way's distance is kept up to this far from its middle (m). */
export const WAY_REACH = 5;

const S = COVER_SIZE;

// --- noise the look shares -----------------------------------------------------

export function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Chance at the corners of 256 cells by 256, worked out once: the maps ask for a million of them. */
const LATTICE = new Float32Array(65536).map((_, i) => hash2(i & 255, i >> 8));

/** Smooth noise over the plane, 0..1, one cell to a unit. */
export function vnoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const i0 = ix & 255, i1 = (ix + 1) & 255, j0 = (iz & 255) << 8, j1 = ((iz + 1) & 255) << 8;
  const a = LATTICE[j0 | i0], b = LATTICE[j0 | i1], c = LATTICE[j1 | i0], d = LATTICE[j1 | i1];
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function smooth(lo: number, hi: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

// --- the lie of the land ---------------------------------------------------------

/** A place as the gunner who faces it sees it: metres to his left, metres ahead of the middle of the field. */
export function ahead(x: number, z: number): [number, number] {
  const u = z - MID_Z;
  return u >= 0 ? [x, u] : [-x, -u];
}

/** The world places (x, z) of a point laid out as (a, v): one before each gunner. */
export function bothSides(a: number, v: number): Array<[number, number]> {
  return [[a, MID_Z + v], [-a, MID_Z - v]];
}

/** The valley floor's edge on the +x side at u (content's map; the -x side mirrors it). */
function valleyEdge(u: number): number {
  return 64 + 5 * Math.sin(0.031 * u + 0.7) + 3 * Math.sin(0.077 * u + 2.1);
}

/** How far a point lies up the valley sides or behind the castles (m beyond the floor's edge; negative on the floor). */
export function beyondFloor(x: number, z: number): number {
  const u = z - MID_Z;
  const side = x >= 0 ? x - valleyEdge(u) : -x - valleyEdge(-u);
  return Math.max(side, Math.abs(u) - 98);
}

/** What stands far off and tells where we are (landmarks.ts builds them): places as (a, v). */
export const FARM = { a: 95, v: 133 } as const;
export const MILL = { a: -120, v: 220 } as const;
export const CHURCH = { a: 70, v: 262 } as const;

/** Where woods are wanted (k above 0) and where the land lies open (below): soft ovals over the noise that shapes the stands. */
const STANDS: ReadonlyArray<{ a: number; v: number; ra: number; rv: number; k: number }> = [
  // The dark wood behind the castle: what its pale stone is seen against.
  { a: -14, v: 150, ra: 118, rv: 66, k: 1.1 },
  { a: 40, v: 176, ra: 62, rv: 44, k: 0.55 },
  // The valley's sides: a wood on the right down to the water, two on the left.
  { a: -96, v: 36, ra: 46, rv: 62, k: 0.42 },
  { a: 96, v: 18, ra: 40, rv: 34, k: 0.5 },
  { a: 176, v: 96, ra: 52, rv: 60, k: 0.4 },
  // The pay roads, and what the gun on each hill sees of the one across the stream.
  { a: -86, v: 14, ra: 46, rv: 26, k: -1.6 },
  { a: 82, v: 6, ra: 44, rv: 26, k: -1.6 },
  // The farm and its fields, the bare shoulder under the mill, the gap the church is seen through.
  { a: 94, v: 122, ra: 66, rv: 60, k: -1.5 },
  { a: 124, v: 88, ra: 34, rv: 30, k: -0.8 },
  { a: MILL.a, v: MILL.v, ra: 38, rv: 44, k: -1.6 },
  { a: -118, v: 170, ra: 40, rv: 54, k: -0.9 },
  { a: CHURCH.a, v: CHURCH.v - 14, ra: 34, rv: 60, k: -0.9 },
];

/** How much a wood stands at a place `up` metres beyond the valley's floor: 0 open land, 1 inside it. Its edges are a few metres deep. */
function wood(x: number, z: number, up: number, a: number, v: number): number {
  if (up < -9) return 0;
  let n = vnoise(x / 84 + 3.1, z / 84 - 1.7) * 0.6 + vnoise(x / 29 + 7.7, z / 29) * 0.29 + vnoise(x / 9.5, z / 9.5) * 0.11;
  for (const s of STANDS) {
    const da = (a - s.a) / s.ra, dv = (v - s.v) / s.rv, q = 1 - da * da - dv * dv;
    if (q > 0) n += s.k * q * q;
  }
  // On the floor only groves by the valley's sides; higher up more of the land is wood.
  n -= up < 4 ? (4 - up) * 0.022 : 0;
  return smooth(0.5, 0.56, n);
}

/** A field on the hill, as a loop of corners (a, v). What is on it: 0 grazed turf, 0.5 hay cut and left in rows, 1 the plough. */
export interface Field {
  corners: ReadonlyArray<readonly [number, number]>;
  crop: number;
}

export const FIELDS: readonly Field[] = [
  { corners: [[58, 114], [80, 105], [86, 127], [63, 138]], crop: 0.5 },
  { corners: [[80, 105], [104, 100], [109, 119], [86, 127]], crop: 1 },
  { corners: [[63, 138], [86, 127], [90, 150], [68, 162]], crop: 0 },
  { corners: [[109, 119], [135, 113], [142, 139], [114, 147]], crop: 0.5 },
];

/** The ways worn into the land beside the three roads: a cart's (half width over half a metre) or a sheep's. Points as (a, v). */
export interface Way {
  half: number;
  /** Not the same seen from the middle of the field (point symmetric) but in a mirror across it: its points are (x, u), drawn at u and -u (the pay roads and the ways up the hill, 5.9). */
  across?: boolean;
  points: ReadonlyArray<readonly [number, number]>;
}

export const WAYS: readonly Way[] = [
  // Up to the farm in long bends, over the hill to the church.
  { half: 1.15, points: [[49, 43], [58, 46], [68, 49], [82, 60], [95, 66], [92, 80], [78, 88], [79, 98], [96, 95], [113, 97], [115, 109], [106, 122], [97, 130], [95, 152], [84, 172], [77, 200], [71, 236], [70, 256]] },
  // Up the bare shoulder to the mill.
  { half: 1.1, points: [[-49, 26], [-58, 34], [-69, 47], [-84, 57], [-90, 68], [-80, 82], [-88, 98], [-106, 104], [-108, 122], [-97, 138], [-104, 156], [-120, 164], [-120, 184], [-108, 197], [-112, 211], [-119, 217]] },
  // The two pay roads, and the two ways up the hill.
  { half: 1.9, across: true, points: [[49, -19], [54, -14.3], [60, -14.1], [70, -16], [78, -18.7], [88, -21.4], [98, -22], [112, -22], [126, -23]] },
  { half: HILL.way.half, across: true, points: [[HILL.way.x + 1.5, HILL.way.u - 0.5], [HILL.way.x, HILL.way.u], [(HILL.x + HILL.way.x) / 2, (HILL.u + HILL.way.u) / 2], [HILL.x + 2.5, HILL.u - 2.5]] },
  // Sheep's: along the foot of the hills, and down to the water.
  { half: 0.32, points: [[50, 41], [57, 45], [60, 56], [67, 70], [64, 86], [70, 100]] },
  { half: 0.3, points: [[26, 7], [30, 17], [24, 27], [33, 39], [41, 47], [39, 58], [50, 68]] },
  { half: 0.3, points: [[-27, 6], [-34, 16], [-29, 28], [-37, 38], [-33, 50], [-43, 60], [-58, 66], [-70, 62]] },
  { half: 0.34, points: [[-62, 8], [-66, 24], [-61, 40], [-68, 58], [-64, 78], [-72, 92], [-70, 108]] },
  { half: 0.3, points: [[110, 40], [118, 54], [113, 70], [124, 84], [132, 100], [146, 106]] },
  // The trodden patch on the hill's top (last, so that the sheep's ways keep their numbers).
  { half: 4.4, across: true, points: [[HILL.x - 1.2, 0], [HILL.x + 1.2, 0]] },
];

/** The two places a way's point is drawn at, one for each side. */
export function waySides(w: Way, a: number, v: number): Array<[number, number]> {
  return w.across ? [[a, MID_Z + v], [a, MID_Z - v]] : bothSides(a, v);
}

/** A way's line drawn round its points, a step of about two metres apart. */
export function wayLine(w: Way): Array<[number, number]> {
  const p = w.points, out: Array<[number, number]> = [];
  for (let i = 0; i < p.length - 1; i++) {
    const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const at = (c: 0 | 1) => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3);
      out.push([at(0), at(1)]);
    }
  }
  out.push([p[p.length - 1][0], p[p.length - 1][1]]);
  return out;
}

// --- the maps ----------------------------------------------------------------------

/**
 * The two maps, RGBA each, row by row from -z, x rising along a row.
 * `land`: R tall grass gone to hay, G a wood's floor, B how open to the sky the ground lies (0.5 level; less: a hollow in its
 * own shade), A how near the middle of a way it is (1 on it, 0 at WAY_REACH and beyond).
 * `lot`: R flowers, G which kind of flower, B what a field bears (0 none, 0.5 cut hay, 1 the plough), A bare earth (molehills,
 * and where beasts have stood).
 */
export interface Cover {
  land: Uint8Array;
  lot: Uint8Array;
}

function inside(corners: Field["corners"], a: number, v: number): boolean {
  let hit = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [ai, vi] = corners[i], [aj, vj] = corners[j];
    if (vi > v !== vj > v && a < ((aj - ai) * (v - vi)) / (vj - vi) + ai) hit = !hit;
  }
  return hit;
}

/** How open to the sky each vertex of the field's grid lies: its height against the ground some metres round it. */
function openness(): Float32Array {
  const G = VALLEY_GRID, H = valleyGrid(), out = new Float32Array(G.nx * G.nz);
  const at = (i: number, j: number) => H[Math.min(G.nz - 1, Math.max(0, j)) * G.nx + Math.min(G.nx - 1, Math.max(0, i))];
  for (let j = 0; j < G.nz; j++) {
    for (let i = 0; i < G.nx; i++) {
      const h = at(i, j);
      const near = (at(i - 2, j) + at(i + 2, j) + at(i, j - 2) + at(i, j + 2)) / 4;
      const wide = (at(i - 6, j) + at(i + 6, j) + at(i, j - 6) + at(i, j + 6) + at(i - 4, j - 4) + at(i + 4, j - 4) + at(i - 4, j + 4) + at(i + 4, j + 4)) / 8;
      out[j * G.nx + i] = Math.min(1, Math.max(0, 0.5 + (h - near) * 0.9 + (h - wide) * 0.34));
    }
  }
  return out;
}

let cached: Cover | null = null;

/** The land's cover, painted on first use. */
export function landCover(): Cover {
  if (cached) return cached;
  const land = new Uint8Array(S * S * 4), lot = new Uint8Array(S * S * 4);
  const open = openness(), G = VALLEY_GRID;
  const byte = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255);
  for (let j = 0; j < S; j++) {
    const z = MID_Z - COVER_REACH + (j + 0.5) * COVER_CELL;
    for (let i = 0; i < S; i++) {
      const x = -COVER_REACH + (i + 0.5) * COVER_CELL;
      const o = (j * S + i) * 4;
      const near = z >= MID_Z, a = near ? x : -x, v = Math.abs(z - MID_Z), up = beyondFloor(x, z);
      // Out by the maps' rim everything is even, so nothing is drawn out in stripes beyond it.
      const rim = 1 - smooth(COVER_REACH - 60, COVER_REACH - 12, Math.max(Math.abs(x), Math.abs(z - MID_Z)));
      const w = wood(x, z, up, a, v) * rim;
      let crop = 0, field = false;
      if (v > 98 && v < 164 && a > 56 && a < 144) for (const f of FIELDS) if (inside(f.corners, a, v)) (field = true), (crop = f.crop);
      let hay = 0, bloom = 0, mole = 0;
      if (w < 1 && !field) {
        // Tall grass in long drifts, lying the way the wind has combed them; less of it on the hills.
        const low = 1 - smooth(-6, 14, up);
        hay = smooth(0.5, 0.63, vnoise(x / 23 + 5.2 + z / 60, z / 12.5 - 9.1) * 0.62 + vnoise(x / 7.5 - 3.3, z / 5 + 1.7) * 0.38) * (1 - w) * rim * (0.55 + 0.45 * low);
        if (up < 90) bloom = smooth(0.6, 0.76, vnoise(x / 15 + 31.7, z / 15 - 12.9) * 0.8 + vnoise(x / 4.7, z / 4.7) * 0.2) * (1 - w) * (1 - hay * 0.5);
        if (low > 0) mole = smooth(0.8, 0.88, vnoise(x / 3.1 + 51.3, z / 3.1 - 20.1)) * smooth(0.52, 0.66, vnoise(x / 27 - 4.4, z / 27 + 8.8)) * (1 - w) * low;
      }
      let sky = 0.5;
      const gi = (x - G.x0) / G.cell, gj = (z - G.z0) / G.cell;
      if (gi > 0 && gj > 0 && gi < G.nx - 1 && gj < G.nz - 1) sky = open[Math.round(gj) * G.nx + Math.round(gi)];
      land[o] = byte(field && crop > 0 ? 0.25 : hay);
      land[o + 1] = byte(field ? 0 : w);
      land[o + 2] = byte(sky);
      lot[o] = byte(bloom);
      // Never the red ones: a drift of them would be taken for something else on this field.
      lot[o + 1] = byte(Math.min(0.8, (vnoise(x / 23 - 8.1, z / 23 + 44.3) - 0.18) * 1.5));
      lot[o + 2] = byte(crop);
      lot[o + 3] = byte(mole);
    }
  }
  // The roads' sides, the banks and the castles' own ground carry no hay and no flowers.
  const n0 = Math.floor((COVER_REACH - 100) / COVER_CELL), n1 = S - n0;
  for (let j = n0; j < n1; j++) {
    const z = MID_Z - COVER_REACH + (j + 0.5) * COVER_CELL;
    for (let i = n0; i < n1; i++) {
      const x = -COVER_REACH + (i + 0.5) * COVER_CELL;
      const o = (j * S + i) * 4;
      // No wood, long grass or flowers on the hill.
      const off = smooth(-3, 1, hillEdge(x, z));
      land[o + 1] = Math.round(land[o + 1] * off);
      land[o] = Math.round(land[o] * off);
      if (land[o] === 0 && lot[o] === 0 && lot[o + 3] === 0) continue;
      const clear = smooth(0.4, 3.2, routeEdge(x, z)) * smooth(25, 33, castleDistance(x, z)) * smooth(0.6, 2.6, bridgeDistance(x, z)) * smooth(1, 3, streamEdge(x, z));
      land[o] = Math.round(land[o] * clear);
      lot[o] = Math.round(lot[o] * clear);
      lot[o + 3] = Math.round(lot[o + 3] * clear);
    }
  }
  for (const w of WAYS) wear(land, w);
  return (cached = { land, lot });
}

/** A tree that stands alone has a little of a wood's dark floor under its crown, so that on a far hillside, where no shadow is drawn, it stands on the ground. */
export function shadeUnder(trees: Iterable<{ x: number; z: number; s: number }>) {
  const { land } = landCover();
  for (const t of trees) {
    const r = 1.5 * t.s + 0.8, fx = (t.x + COVER_REACH) / COVER_CELL - 0.5, fz = (t.z - MID_Z + COVER_REACH) / COVER_CELL - 0.5, n = Math.ceil(r / COVER_CELL) + 1;
    for (let j = Math.round(fz) - n; j <= Math.round(fz) + n; j++) for (let i = Math.round(fx) - n; i <= Math.round(fx) + n; i++) {
      if (i < 1 || j < 1 || i > S - 2 || j > S - 2) continue;
      const shade = 0.62 * (1 - smooth(r * 0.4, r + 1.5, Math.hypot(i - fx, j - fz) * COVER_CELL)), o = (j * S + i) * 4;
      land[o + 1] = Math.max(land[o + 1], Math.round(shade * 255));
    }
  }
}

/** Draw a way into the maps, before both gunners: how near its middle each texel lies, and nothing tall on it. */
function wear(land: Uint8Array, w: Way) {
  const line = wayLine(w);
  for (const side of [1, -1]) {
    const flip = w.across ? 1 : side;
    for (let k = 0; k < line.length - 1; k++) {
      const x0 = line[k][0] * flip, z0 = MID_Z + line[k][1] * side, dx = line[k + 1][0] * flip - x0, dz = MID_Z + line[k + 1][1] * side - z0;
      const l2 = dx * dx + dz * dz || 1, pad = WAY_REACH + COVER_CELL;
      const cell = (v: number, from: number) => Math.floor((v - from) / COVER_CELL);
      const i0 = Math.max(0, cell(Math.min(x0, x0 + dx) - pad, -COVER_REACH)), i1 = Math.min(S - 1, cell(Math.max(x0, x0 + dx) + pad, -COVER_REACH));
      const j0 = Math.max(0, cell(Math.min(z0, z0 + dz) - pad, MID_Z - COVER_REACH)), j1 = Math.min(S - 1, cell(Math.max(z0, z0 + dz) + pad, MID_Z - COVER_REACH));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const px = -COVER_REACH + (i + 0.5) * COVER_CELL - x0, pz = MID_Z - COVER_REACH + (j + 0.5) * COVER_CELL - z0;
          const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / l2));
          // Nearness is kept as if every way were a sheep's: a wider one is nearer by what it is wider.
          const d = Math.max(0, Math.hypot(px - dx * t, pz - dz * t) - (w.half - 0.3));
          const o = (j * S + i) * 4, near = Math.round((1 - Math.min(1, d / WAY_REACH)) * 255);
          if (near > land[o + 3]) land[o + 3] = near;
          if (d < 2.5) {
            const keep = smooth(0.6, 2.5, d);
            land[o] = Math.min(land[o], Math.round(255 * keep));
            if (w.half > 0.5) land[o + 1] = Math.min(land[o + 1], Math.round(255 * smooth(1.2, 2.5, d)));
          }
        }
      }
    }
  }
}

/** The cover at a place, read as the shader reads it (between texels). */
export interface CoverAt {
  hay: number;
  wood: number;
  open: number;
  way: number;
  flowers: number;
  flower: number;
  crop: number;
  bare: number;
}

export function coverAt(x: number, z: number, out: CoverAt): CoverAt {
  const c = landCover();
  const fx = Math.min(S - 1.001, Math.max(0, (x + COVER_REACH) / COVER_CELL - 0.5)), fz = Math.min(S - 1.001, Math.max(0, (z - MID_Z + COVER_REACH) / COVER_CELL - 0.5));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j;
  const o = (j * S + i) * 4, k = S * 4;
  const read = (m: Uint8Array, n: number) => ((m[o + n] * (1 - u) + m[o + 4 + n] * u) * (1 - w) + (m[o + k + n] * (1 - u) + m[o + k + 4 + n] * u) * w) / 255;
  out.hay = read(c.land, 0);
  out.wood = read(c.land, 1);
  out.open = read(c.land, 2);
  out.way = read(c.land, 3);
  out.flowers = read(c.lot, 0);
  out.flower = read(c.lot, 1);
  out.crop = read(c.lot, 2);
  out.bare = read(c.lot, 3);
  return out;
}

export function newCover(): CoverAt {
  return { hay: 0, wood: 0, open: 0.5, way: 0, flowers: 0, flower: 0, crop: 0, bare: 0 };
}
