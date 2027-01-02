// Where ivy has climbed the castles: patches of it at the feet of walls,
// towers and keeps, in the corners, clear of the gate, the ladders' places and
// the lords' hangings. A patch is one painted climber (leafAtlas's `ivy`) laid
// over the stones it covers and cut along their joints, with loose clumps of
// leaves standing out of it where it is thick. Every piece belongs to one
// stone and comes down with it. Pure: the layout in, a list out (ivy.ts draws
// it). For the eye only.

import { ofLogs, CASTLE_SHAPE, wedgeOf, type CastleLayout, type Stone } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { cellUv, readLeaf, type CellName } from "./leafAtlas";
import type { Rider } from "./riders";
import { alongSign, away, faceOf, onFace, outOf } from "./trims";

export interface IvyPiece extends Rider {
  /** Its size (m), and the part of the leaf sheet on it. */
  w: number;
  h: number;
  uv: [number, number, number, number];
  /** 0 a flat piece of the climber, 1 a clump that stands out. */
  clump: number;
  tone: number;
}

interface Patch {
  castle: 0 | 1;
  part: "wall" | "tower" | "keep";
  /** The face it climbs: which way it looks (level, unit). For a tower: towards its middle line. */
  nx: number;
  nz: number;
  /** On the wall's courtyard side. */
  inner?: boolean;
  /** Its middle along the face (m, `u` of trims.ts), its foot, its width and height. */
  at: number;
  foot: number;
  wide: number;
  high: number;
}

/** The climbers of one castle, in its own terms: `f` is the way its gate looks along z. */
function patches(castle: 0 | 1, f: number, rng: Rng): Patch[] {
  const v = (n: number) => 1 + (rng.next() - 0.5) * n;
  const side = castle === 0 ? 1 : -1;
  const d = Math.SQRT1_2;
  const P = (part: Patch["part"], nx: number, nz: number, at: number, wide: number, high: number, foot = 0, inner = false): Patch => ({ castle, part, nx, nz, at, foot, wide: wide * v(0.15), high: high * v(0.2), inner });
  return [
    // In front: both corners between the wall and its towers, one much older than the other.
    P("wall", 0, f, 10.35 * side, 3.0, 6.4),
    P("wall", 0, f, -10.5 * side, 2.4, 3.6),
    P("tower", side * f * 0.35, f, 0, 4.6, 6.4),
    P("tower", -side * f * 0.9, f, 0, 4.8, 5.0),
    // Round the sides and the back.
    P("wall", 1, 0, 9.2, 4.6, 6.6),
    P("wall", 1, 0, -2.2, 5.2, 4.4),
    P("wall", -1, 0, -9.3, 4.4, 5.6),
    P("wall", -1, 0, 1.6, 4.6, 6.2),
    P("wall", 0, -f, 9.0, 4.8, 6.8),
    P("wall", 0, -f, -1.5, 5.4, 4.8),
    P("tower", side * d, -f * d, 0, 5.2, 7.4),
    // In the courtyard, on the walls' inner sides.
    P("wall", 1, 0, 8.6, 4.4, 5.6, 0, true),
    P("wall", -1, 0, -7.6, 4.8, 6.4, 0, true),
    P("wall", 0, -f, 3.2, 5.0, 5.0, 0, true),
    // The keep: an old climber up one corner, a second growth over the first.
    P("keep", 0, f, 3.3 * side, 3.4, 5.6),
    P("keep", 0, f, 3.6 * side, 2.8, 5.4, 4.0),
    P("keep", -side, 0, 3.2, 3.6, 6.6),
    P("keep", 0, -f, -2.6, 4.0, 5.2),
  ];
}

const cell = (name: CellName) => {
  const [u0, v0] = cellUv(name, 0, 0), [u1, v1] = cellUv(name, 1, 1);
  return { u0, v0, u1, v1 };
};

export function growIvy(layout: CastleLayout): IvyPiece[] {
  const S = CASTLE_SHAPE, out: IvyPiece[] = [];
  const leaf = new Float32Array(4);
  const IVY = cell("ivy"), CLUMPS = [cell("small"), cell("leafB"), cell("small")];
  /** How covered the climber is about (s, t) of its picture, each 0..1. */
  const thick = (s: number, t: number, r: number) => {
    let n = 0;
    for (const [a, b] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) {
      const x = s + a, y = t + b;
      if (x < 0 || x > 1 || y < 0 || y > 1) continue;
      readLeaf(IVY.u0 + (IVY.u1 - IVY.u0) * x, IVY.v0 + (IVY.v1 - IVY.v0) * y, leaf);
      if (leaf[3] > 0.5) n++;
    }
    return n / 9;
  };
  for (const castle of [0, 1] as const) {
    // (It finds no hold on peeled logs.)
    if (ofLogs(layout.forts[castle])) continue;
    const cz = layout.castleZ[castle], f = castle === 0 ? -1 : 1, kz = cz - f * S.keepZ, great = layout.forts[castle] === "cairn";
    const rng = new Rng(907 + castle * 31);
    const mine = layout.stones.filter((s) => s.castle === castle && (s.part === "wall" || s.part === "tower" || s.part === "keep"));
    for (const p of patches(castle, f, rng)) {
      const mirror = rng.next() < 0.5;
      const len = Math.hypot(p.nx, p.nz), nx = p.nx / len, nz = p.nz / len;
      const tz = p.part === "tower" ? cz + Math.sign(nz) * S.half : 0, tx = Math.sign(nx || 1) * S.half;
      const mid = Math.atan2(nz, nx);
      // Its stones: where each one's face lies along the patch.
      const here: Array<{ s: Stone; at: number; half: number; face: number; nx: number; nz: number }> = [];
      for (const s of mine) {
        if (s.part !== p.part || s.y + s.hy < p.foot || s.y - s.hy > p.foot + p.high) continue;
        let fx = nx, fz = nz, at: number;
        if (p.part === "tower" || s.shape === "wedge") {
          const keep = p.part === "keep";
          if (!keep && (Math.abs(s.x - tx) > S.half / 2 || Math.abs(s.z - tz) > S.half / 2)) continue;
          [fx, fz] = keep ? outOf(s) : away(s, cz);
          let turn = mid - Math.atan2(fz, fx);
          turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          at = turn * (keep ? S.keepHalf : S.towerOut);
        } else if (great) {
          // Two leaves of stones: those whose own face is the wall's.
          const z = s.z - cz, thick = nx ? s.hx : s.hz, off = (nx ? s.x * nx : z * nz) - S.half;
          if (Math.abs(p.inner ? off - thick + S.wallThick / 2 : off + thick - S.wallThick / 2) > 0.12) continue;
          at = (nx ? z : s.x) * alongSign(nx, nz) * (p.inner ? -1 : 1);
          if (p.inner) [fx, fz] = [-nx, -nz];
        } else {
          const from = p.part === "keep" ? kz : cz, z = s.z - from;
          const plane = p.part === "keep" ? S.keepHalf : S.half;
          const off = nx ? s.x * nx + (p.part === "keep" ? s.hx : 0) : z * nz + (p.part === "keep" ? s.hz : 0);
          if (Math.abs(off - plane) > 0.2) continue;
          at = (nx ? z : s.x) * alongSign(nx, nz);
          if (p.inner) {
            fx = -nx;
            fz = -nz;
            at = -at;
          }
        }
        const F = faceOf(s, fx, fz, wedgeOf(layout, s));
        if (Math.abs(at - p.at) > p.wide / 2 + F.half) continue;
        here.push({ s, at, half: F.half, face: F.out, nx: fx, nz: fz });
      }
      const left = p.at - p.wide / 2;
      const picture = (u: number) => (mirror ? 1 - (u - left) / p.wide : (u - left) / p.wide);
      for (const q of here) {
        // The part of the climber that lies on this stone.
        const a = Math.max(q.at - q.half, left), b = Math.min(q.at + q.half, left + p.wide);
        const lo = Math.max(q.s.y - q.s.hy - 0.005, p.foot), hi = Math.min(q.s.y + q.s.hy + 0.005, p.foot + p.high);
        if (b - a < 0.05 || hi - lo < 0.05) continue;
        const s0 = picture(a), s1 = picture(b), t0 = (lo - p.foot) / p.high, t1 = (hi - p.foot) / p.high;
        let cover = 0;
        for (let i = 0; i < 4; i++) cover += thick(s0 + (s1 - s0) * (0.2 + 0.2 * i), t0 + (t1 - t0) * (i & 1 ? 0.7 : 0.3), 0.03) / 4;
        if (cover < 0.03) continue;
        const lift = great ? 0.09 : 0.035 + (q.s.course === 0 && !p.inner ? 0.19 : 0);
        const at = onFace(q.s, q.nx, q.nz, (a + b) / 2 - q.at, (lo + hi) / 2 - q.s.y, q.face + lift);
        const U = (s: number) => IVY.u0 + (IVY.u1 - IVY.u0) * s, V = (t: number) => IVY.v0 + (IVY.v1 - IVY.v0) * t;
        out.push({ stone: q.s.id, x: at.x, y: at.y, z: at.z, q: [0, at.sy, 0, at.cy], w: b - a, h: hi - lo, uv: [U(s0), V(t0), U(s1), V(t1)], clump: 0, tone: 0.42 });
        // Loose clumps where it is thick.
        const many = (b - a) * (hi - lo) * 5.2;
        for (let k = 0; k < many; k++) {
          const u = a + rng.next() * (b - a), y = lo + rng.next() * (hi - lo);
          const c = thick(picture(u), (y - p.foot) / p.high, 0.045);
          const chance = rng.next(), turn = (rng.next() - 0.5) * 1.1, pick = CLUMPS[Math.floor(rng.next() * CLUMPS.length)], big = rng.next(), out_ = rng.next(), nod = rng.next();
          if (chance > c * 1.25 - 0.3) continue;
          const size = 0.42 + big * 0.42;
          const g = onFace(q.s, q.nx, q.nz, u - q.at, y - q.s.y, q.face + lift + 0.05 + out_ * 0.16);
          // It leans out at the top like a leaf to the light, and is turned about a little.
          const lean = -(0.25 + nod * 0.45), cl = Math.cos(lean / 2), sl = Math.sin(lean / 2), ct = Math.cos(turn / 2), st = Math.sin(turn / 2);
          // yaw * lean * turn
          const ax = sl * ct, ay = -sl * st, az = cl * st, aw = cl * ct;
          out.push({
            stone: q.s.id,
            x: g.x,
            y: g.y,
            z: g.z,
            q: [g.cy * ax + g.sy * az, g.cy * ay + g.sy * aw, g.cy * az - g.sy * ax, g.cy * aw - g.sy * ay],
            w: size,
            h: size,
            uv: [pick.u0, pick.v0, pick.u1, pick.v1],
            clump: 1,
            tone: 0.55 + out_ * 0.25 + rng.next() * 0.14,
          });
        }
      }
    }
  }
  return out;
}
