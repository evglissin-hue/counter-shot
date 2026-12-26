// What stands on the hills beyond the battle and says that people live here:
// a farm among its walled fields, a windmill on the bare shoulder of the hill,
// a church in the next valley, a gallows by the road. They are seen from two
// hundred metres and more, so they are a few plain solids each, coloured by
// hand; landmarks.ts draws them, all in one mesh. The land is the same from
// both castles, so each is built twice, once before either gunner. No three.js
// in here, so Node can test it.

import { MID_Z } from "@keepfall/content";
import { CHURCH, FARM, FIELDS, MILL, hash2 } from "./landCover";
import { HEDGES } from "./planting";
import { landHeight } from "./valleyWays";

export interface FarShape {
  pos: number[];
  nor: number[];
  /** Red, green, blue (sRGB, 0..1), and how much of it is a window lit at night. */
  paint: number[];
  /** What turns with the mill's sails: the axle's end (x, y, z), and 1 (0: it stands still). */
  spin: number[];
  idx: number[];
}

type P3 = [number, number, number];

/** Where the axle of the mill's sails points: down the hill to the guns (a, v; a unit vector). */
export const AXLE: readonly [number, number] = (() => {
  const a = -MILL.a, v = -60 - MILL.v, l = Math.hypot(a, v);
  return [a / l, v / l];
})();

/** Solids in one gunner's own measure (a, height, v), turned into the world for the side they are built on. */
class Site {
  constructor(
    private readonly out: FarShape,
    private readonly side: 1 | -1,
    /** Its middle (a, v), the way its long side runs (radians from a towards v), and the ground's height there. */
    private readonly a: number,
    private readonly v: number,
    private readonly yaw: number,
    private readonly y: number,
  ) {}

  /** A point of the site in the world. */
  at(p: P3): P3 {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const a = this.a + p[0] * c - p[2] * s, v = this.v + p[0] * s + p[2] * c;
    return [a * this.side, this.y + p[1], MID_Z + v * this.side];
  }

  /** A flat face through its corners in order (counter-clockwise from outside), `lit`: how much of it is a window. */
  face(corners: P3[], color: number, lit = 0, spin: P3 | null = null) {
    const w = corners.map((p) => this.at(p));
    const [p0, p1, p2] = w;
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    // The world's x runs against a: what turns left here turns right there.
    let nx = uz * vy - uy * vz, ny = ux * vz - uz * vx, nz = uy * vx - ux * vy;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const o = this.out, base = o.pos.length / 3, q = spin ? this.at(spin) : null;
    for (const p of w) {
      o.pos.push(p[0], p[1], p[2]);
      o.nor.push(nx, ny, nz);
      o.paint.push(((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, lit);
      o.spin.push(q ? q[0] : 0, q ? q[1] : 0, q ? q[2] : 0, q ? 1 : 0);
    }
    for (let k = 1; k < w.length - 1; k++) o.idx.push(base, base + k + 1, base + k);
  }

  /** An upright box standing with its foot at y0 (its underside left open). */
  box(a: number, y0: number, v: number, ha: number, h: number, hv: number, color: number) {
    const y1 = y0 + h, [l, r, n, f] = [a - ha, a + ha, v - hv, v + hv];
    this.face([[l, y0, n], [r, y0, n], [r, y1, n], [l, y1, n]], color);
    this.face([[r, y0, f], [l, y0, f], [l, y1, f], [r, y1, f]], color);
    this.face([[r, y0, n], [r, y0, f], [r, y1, f], [r, y1, n]], color);
    this.face([[l, y0, f], [l, y0, n], [l, y1, n], [l, y1, f]], color);
    this.face([[l, y1, n], [r, y1, n], [r, y1, f], [l, y1, f]], color);
  }

  /** A house: walls, gables and a steep roof along a, its eaves over the walls. */
  house(a: number, v: number, ha: number, hv: number, wall: number, ridge: number, colors: { wall: number; roof: number; gable: number }) {
    const deep = -3, [l, r, n, f] = [a - ha, a + ha, v - hv, v + hv];
    this.face([[l, deep, n], [r, deep, n], [r, wall, n], [l, wall, n]], colors.wall);
    this.face([[r, deep, f], [l, deep, f], [l, wall, f], [r, wall, f]], colors.wall);
    this.face([[r, deep, n], [r, deep, f], [r, wall, f], [r, ridge, v], [r, wall, n]], colors.gable);
    this.face([[l, deep, f], [l, deep, n], [l, wall, n], [l, ridge, v], [l, wall, f]], colors.gable);
    const e = 0.55, drop = ((ridge - wall) / hv) * e, [L, R] = [l - e, r + e], top = ridge + 0.16;
    this.face([[L, wall - drop, n - e], [R, wall - drop, n - e], [R, top, v], [L, top, v]], colors.roof);
    this.face([[R, wall - drop, f + e], [L, wall - drop, f + e], [L, top, v], [R, top, v]], colors.roof);
  }

  /** A round or many-sided tower: rings of (radius, height). */
  round(a: number, v: number, rings: ReadonlyArray<readonly [number, number, number]>, sides: number) {
    for (let k = 0; k < rings.length - 1; k++) {
      const [r0, y0] = rings[k], [r1, y1, color] = rings[k + 1];
      for (let i = 0; i < sides; i++) {
        const t0 = (i / sides) * Math.PI * 2, t1 = ((i + 1) / sides) * Math.PI * 2;
        const at = (r: number, y: number, t: number): P3 => [a + Math.cos(t) * r, y, v + Math.sin(t) * r];
        if (r1 < 0.01) this.face([at(r0, y0, t0), at(r0, y0, t1), at(0, y1, t0)].reverse() as P3[], color);
        else this.face([at(r0, y0, t1), at(r0, y0, t0), at(r1, y1, t0), at(r1, y1, t1)], color);
      }
    }
  }
}

const PLASTER = 0xd9cbb0, TIMBER = 0x5b4736, THATCH = 0xa08a5c, BOARDS = 0x6f5a45, TILE = 0x94523c, STONE = 0xbfb4a0, SLATE = 0x5c636b, CLOTH = 0xe6dabd, HAY = 0xcfae62, DRYSTONE = 0x9b9484, WINDOW = 0x2c2a2a;

function farm(o: FarShape, side: 1 | -1) {
  const y = landHeight(FARM.a * side, MID_Z + FARM.v * side);
  const s = new Site(o, side, FARM.a, FARM.v, 0.24, y);
  // The house looks down the hill: plaster between its timbers, thatch, two chimneys; a barn and a shed make the yard.
  s.house(0, 0, 6.6, 3.3, 3.4, 7.9, { wall: PLASTER, roof: THATCH, gable: PLASTER });
  for (const a of [-6.6, -4.2, -1.6, 1.2, 3.8, 6.6]) s.box(a, -1, -3.34, 0.13, 4.4, 0.05, TIMBER);
  for (const y0 of [1.55, 3.1]) s.box(0, y0, -3.35, 6.6, 0.2, 0.05, TIMBER);
  for (const [a, lit] of [[-2.9, 1], [2.5, 1], [5.2, 0.4]] as const) s.face([[a - 0.5, 1.85, -3.42], [a + 0.5, 1.85, -3.42], [a + 0.5, 2.95, -3.42], [a - 0.5, 2.95, -3.42]], WINDOW, lit);
  s.box(-0.2, -1, -3.38, 0.6, 3, 0.05, TIMBER);
  s.box(CHIMNEY.a, 6, 0, 0.55, CHIMNEY.y - 6, 0.55, 0x8b5b46);
  s.box(-5.4, 5.5, 0.4, 0.45, 3, 0.45, 0x8b5b46);
  s.house(14.5, 4.5, 6, 3.6, 3.1, 8.4, { wall: BOARDS, roof: 0x8d7850, gable: BOARDS });
  s.house(-13, 5, 3.4, 2.4, 2.3, 4.6, { wall: BOARDS, roof: 0x94805a, gable: 0x7c6650 });
  // Two haystacks in the yard, and the hay still standing in cocks on the cut fields.
  for (const [a, v, r] of [[6.5, 10, 2.1], [2.2, 11.4, 1.7]] as const) s.round(a, v, [[r * 0.86, -1.5, 0], [r, 1.4, HAY], [r * 0.62, r * 1.5, HAY], [0, r * 2.05, 0xbf9e58]], 9);
}

/** The house's chimney (its own measure), where its smoke begins. */
const CHIMNEY = { a: 3.4, y: 10.2 };

/** Where the farm's smoke rises from, one before each gunner. */
export function chimneys(): P3[] {
  return ([1, -1] as const).map((side) => new Site({ pos: [], nor: [], paint: [], spin: [], idx: [] }, side, FARM.a, FARM.v, 0.24, landHeight(FARM.a * side, MID_Z + FARM.v * side)).at([CHIMNEY.a, CHIMNEY.y, 0]));
}

function mill(o: FarShape, side: 1 | -1) {
  const y = landHeight(MILL.a * side, MID_Z + MILL.v * side);
  // Its long side is the axle's way: a runs across, -v looks down the hill.
  const s = new Site(o, side, MILL.a, MILL.v, Math.atan2(AXLE[1], AXLE[0]) + Math.PI / 2, y);
  s.round(0, 0, [[4.1, -3, 0], [3.7, 2, STONE], [2.75, 10.2, STONE], [3.15, 10.5, BOARDS], [2.9, 11.8, TILE], [1.6, 13.1, TILE], [0, 13.7, TILE]], 10);
  s.box(0, 0, -3.72, 0.7, 2.3, 0.22, TIMBER);
  s.face([[-0.4, 5.4, -3.46], [0.4, 5.4, -3.46], [0.4, 6.5, -3.32], [-0.4, 6.5, -3.32]], WINDOW, 1);
  // The four sails: a spar each, and cloth on a frame down one side of it, half of it reefed.
  const hub: P3 = [0, 11.4, -4.1], z = -4.1;
  s.box(0, 11.05, -3.3, 0.35, 0.7, 0.9, TIMBER);
  for (let k = 0; k < 4; k++) {
    const t = 0.35 + (k * Math.PI) / 2, c = Math.cos(t), n = Math.sin(t);
    const p = (along: number, off: number, d = 0): P3 => [hub[0] + c * along - n * off, hub[1] + n * along + c * off, z + d];
    const both = (q: P3[], color: number) => (s.face(q, color, 0, hub), s.face([...q].reverse(), color, 0, hub));
    both([p(0, -0.16), p(8.6, -0.1), p(8.6, 0.1), p(0, 0.16)], TIMBER);
    both([p(1.5, 0.1, 0.06), p(k % 2 ? 8.4 : 5.6, 0.1, 0.06), p(k % 2 ? 8.4 : 5.6, 1.75, 0.3), p(1.5, 1.55, 0.3)], CLOTH);
    if (k % 2 === 0) for (const d of [6.4, 7.4, 8.4]) both([p(d, 0.05, 0.1), p(d + 0.12, 0.05, 0.1), p(d + 0.12, 1.7, 0.3), p(d, 1.7, 0.3)], TIMBER);
  }
}

function church(o: FarShape, side: 1 | -1) {
  const y = landHeight(CHURCH.a * side, MID_Z + CHURCH.v * side);
  const s = new Site(o, side, CHURCH.a, CHURCH.v, 0.5, y);
  s.house(6, 0, 9, 4.6, 6.4, 12.2, { wall: PLASTER, roof: TILE, gable: PLASTER });
  s.box(-6, -4, 0, 3.1, 23.4, 3.1, STONE);
  for (const [a, v] of [[-6, -3.14], [-6, 3.14]] as const) s.face(v < 0 ? [[a - 0.6, 14.6, v], [a + 0.6, 14.6, v], [a + 0.6, 17.4, v], [a - 0.6, 17.4, v]] : [[a + 0.6, 14.6, v], [a - 0.6, 14.6, v], [a - 0.6, 17.4, v], [a + 0.6, 17.4, v]], WINDOW, 0.5);
  s.box(-6, 19.4, 0, 3.4, 0.5, 3.4, 0xa89d8a);
  s.round(-6, 0, [[3.5, 19.9, 0], [2.1, 22.6, SLATE], [0, 34.5, SLATE]], 8);
  s.box(-6, 34, 0, 0.09, 2.6, 0.09, 0x3a3834);
  s.box(-6, 35.4, 0, 0.7, 0.18, 0.08, 0x3a3834);
}

/** Two posts and a beam, and a rope with nothing on it, where the road to the mill bends: justice in the duke's lands. */
function gallows(o: FarShape, side: 1 | -1) {
  const a = -99, v = 128, y = landHeight(a * side, MID_Z + v * side);
  const s = new Site(o, side, a, v, -0.35, y);
  for (const x of [-2, 2]) s.box(x, -1.5, 0, 0.17, 6.4, 0.17, TIMBER);
  s.box(0, 4.7, 0, 2.6, 0.32, 0.17, TIMBER);
  for (const [x, l] of [[-0.8, 1.5], [0.9, 1.9]] as const) {
    s.box(x, 4.7 - l, 0, 0.05, l, 0.05, 0x8a7a5c);
    s.box(x, 4.3 - l, 0, 0.2, 0.42, 0.05, 0x8a7a5c);
  }
}

/** Dry stone along a line on the ground: a length of about two metres at a time, each a little higher or lower than the last. */
function wall(o: FarShape, side: 1 | -1, a0: number, v0: number, a1: number, v1: number) {
  const n = Math.max(1, Math.round(Math.hypot(a1 - a0, v1 - v0) / 2.1)), yaw = Math.atan2(v1 - v0, a1 - a0), half = Math.hypot(a1 - a0, v1 - v0) / n / 2;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, a = a0 + (a1 - a0) * t, v = v0 + (v1 - v0) * t, own = hash2(Math.round(a * 9), Math.round(v * 9));
    // One length in a dozen has fallen.
    const h = own > 0.92 ? 0.35 : 0.95 + own * 0.3;
    const k = 0.82 + own * 0.3, tone = (((DRYSTONE >> 16) & 255) * k) << 16 | (((DRYSTONE >> 8) & 255) * k) << 8 | ((DRYSTONE & 255) * k);
    new Site(o, side, a, v, yaw, landHeight(a * side, MID_Z + v * side)).box(0, -1.2, 0, half + 0.04, 1.2 + h, 0.34, tone);
  }
}

/** Everything on the hills, in the world's own coordinates. */
export function farShapes(): FarShape {
  const o: FarShape = { pos: [], nor: [], paint: [], spin: [], idx: [] };
  const hedged = new Set(HEDGES.flatMap(([a, b, c, d]) => [`${a},${b},${c},${d}`, `${c},${d},${a},${b}`]));
  for (const side of [1, -1] as const) {
    farm(o, side);
    mill(o, side);
    church(o, side);
    gallows(o, side);
    const built = new Set<string>();
    for (const f of FIELDS) {
      f.corners.forEach((p, i) => {
        const q = f.corners[(i + 1) % f.corners.length], key = `${p[0]},${p[1]},${q[0]},${q[1]}`;
        if (hedged.has(key) || built.has(`${q[0]},${q[1]},${p[0]},${p[1]}`)) return;
        built.add(key);
        wall(o, side, p[0], p[1], q[0], q[1]);
      });
      if (f.crop !== 0.5) continue;
      // Haycocks in rows across a cut field.
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
        const u = (i + 0.7) / 4.4, w = (j + 0.8) / 3.6, [p, q, r, t] = f.corners;
        const at = (k: 0 | 1) => (p[k] * (1 - u) + q[k] * u) * (1 - w) + (t[k] * (1 - u) + r[k] * u) * w;
        const a = at(0) + hash2(i * 7 + 3, j * 5 + 1) * 1.6, v = at(1) + hash2(i * 5 + 11, j * 9) * 1.6;
        new Site(o, side, a, v, 0, landHeight(a * side, MID_Z + v * side)).round(0, 0, [[1.02, -0.6, 0], [1.08, 0.5, HAY], [0.72, 1.35, HAY], [0, 1.95, HAY]], 7);
      }
    }
  }
  return o;
}
