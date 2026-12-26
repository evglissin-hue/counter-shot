// The mason's trimmings: what stands proud of a castle's plain walls. A sloping
// foot, flat piers up the long walls, a string course round towers and keep, a
// parapet carried out on corbels, caps on the merlons, sills under the windows
// and dressed jambs and a lintel at the gate. Each belongs to one stone and
// goes where that stone goes, so a breach tears them off with the wall. Pure:
// the layout in, a list out (stones.ts draws them). Pictures only: a ball
// meets the wall itself.

import { CASTLE_SHAPE, KEEP_STOREYS, type CastleLayout, type Stone, type WedgeSpec } from "@keepfall/content";
import { toLocal } from "./dressing";
import type { Rider } from "./riders";

/** One piece; as a rider its place is its middle, and its own +z looks out of the wall. */
export interface Trim extends Rider {
  castle: 0 | 1;
  /** Its lower outer edge is cut away (a moulding, a corbel); otherwise a plain block. */
  cut: boolean;
  hx: number;
  hy: number;
  hz: number;
  /** Lighter or darker than plain dressed stone. */
  tone: number;
}

/** How far each kind stands out of the wall (m). */
const FOOT = 0.2, PIER = 0.17, STRING = 0.09, PARAPET = 0.17, JAMB = 0.12;
/** Sunk this far into the stone it belongs to, so no light shows behind it. */
const SINK = 0.04;
/** Half the width of a pier, and where they stand along a wall (m from its middle), clear of the slits and of the crenels where ladders lean. */
export const PIER_HALF = 0.42;
export const PIERS = [6.3];

const HALF = Math.SQRT1_2;
/** Turned so that its cut edge is the upper one, or the one at -x or +x. */
const TURN = { plain: [0, 0, 0, 1], down: [0, 0, 0, 1], up: [0, 0, 1, 0], left: [0, 0, -HALF, HALF], right: [0, 0, HALF, HALF] } as const;

export function castleTrims(layout: CastleLayout): Trim[] {
  const S = CASTLE_SHAPE;
  const out: Trim[] = [];
  const W = layout.wedge;
  const ring = Math.tan(W.halfAngle + 0.001);

  /** One piece on the face of `s` that looks along (nx, nz): u along the face and v up from the stone's middle, `proud` out of it. */
  const add = (s: Stone, nx: number, nz: number, u: number, v: number, hu: number, hv: number, proud: number, tone: number, turn: keyof typeof TURN = "down", back = SINK) => {
    const face = faceOf(s, nx, nz, W).out;
    const deep = (proud + back) / 2;
    const p = onFace(s, nx, nz, u, v, face - back + deep);
    const [tx, ty, tz, tw] = TURN[turn];
    const side = turn === "left" || turn === "right";
    out.push({
      stone: s.id,
      castle: s.castle as 0 | 1,
      x: p.x,
      y: p.y,
      z: p.z,
      q: [p.cy * tx + p.sy * tz, p.cy * ty + p.sy * tw, p.cy * tz - p.sy * tx, p.cy * tw - p.sy * ty],
      cut: turn !== "plain",
      hx: side ? hv : hu,
      hy: side ? hu : hv,
      hz: deep,
      tone,
    });
  };
  for (const s of layout.stones) {
    if (s.castle > 1 || s.plot !== undefined || s.organ !== undefined || layout.forts[s.castle as 0 | 1] !== "square") continue;
    const c = s.castle as 0 | 1, cz = layout.castleZ[c], dir = c === 0 ? -1 : 1;
    const odd = (s.id & 1) * 0.005;
    if (s.part === "wall") {
      const alongX = Math.abs(Math.abs(s.z - cz) - S.half) < 0.2;
      const nx = alongX ? 0 : Math.sign(s.x), nz = alongX ? Math.sign(s.z - cz) : 0;
      const half = alongX ? s.hx : s.hz, mid = alongX ? s.x : s.z - cz;
      const front = nz === dir;
      const at = alongSign(nx, nz);
      if (s.course === 0) add(s, nx, nz, 0, 0, half + 0.004, s.hy, FOOT, 0.86, "up");
      if (s.course === S.wallCourses - 1) {
        // The parapet stands out on corbels.
        add(s, nx, nz, 0, 0, half + 0.004, s.hy, PARAPET, 1.12);
        for (const k of half > 0.45 ? [-0.5, 0.5] : [0]) add(s, nx, nz, k * half, -s.hy - 0.2, 0.12, 0.2, PARAPET - 0.03, 1.02);
      } else if (s.course > 0) {
        for (const m of PIERS) for (const sign of [-1, 1]) {
          const p = m * sign;
          const a = Math.max(mid - half, p - PIER_HALF), b = Math.min(mid + half, p + PIER_HALF);
          if (b - a < 0.06) continue;
          add(s, nx, nz, ((a + b) / 2 - mid) * at, 0, (b - a) / 2, s.hy, PIER, 1.0, "plain", SINK + 0.01);
        }
      }
      if (front && s.course < S.gateCourses) {
        // Dressed jambs either side of the gate, their outer arris cut away.
        const inner = Math.abs(mid) - half;
        if (inner < S.gateHalf + 0.1) add(s, nx, nz, Math.sign(mid) * at * (S.gateHalf + 0.26 - Math.abs(mid)), 0, 0.26, s.hy + 0.003, JAMB, 1.12, Math.sign(mid) * at > 0 ? "right" : "left");
      } else if (front && s.course < S.gateCourses + 2) {
        const reach = S.gateHalf + (s.course === S.gateCourses ? 0.52 : 0.74);
        const a = Math.max(mid - half, -reach), b = Math.min(mid + half, reach);
        if (b - a > 0.05) add(s, nx, nz, ((a + b) / 2 - mid) * at, 0, (b - a) / 2, s.hy + 0.003, s.course === S.gateCourses ? JAMB : JAMB + 0.07, 1.14);
      }
    } else if (s.part === "tower") {
      const [ox, oz] = away(s, cz);
      const wide = (p: number) => (W.rOut * Math.cos(W.halfAngle) + p) * ring;
      if (s.course === 0) add(s, ox, oz, 0, 0, wide(FOOT) - 0.03, s.hy - odd, FOOT, 0.86, "up");
      else if (s.course === 12) add(s, ox, oz, 0, -s.hy + 0.09, wide(STRING), 0.09 + odd, STRING, 1.12);
      else if (s.course === S.towerCourses - 2) {
        add(s, ox, oz, 0, 0, wide(PARAPET), s.hy + odd, PARAPET, 1.1);
        add(s, ox, oz, 0, -s.hy - 0.2, 0.13, 0.2, PARAPET - 0.02, 1.02, "down", SINK - 0.05);
      } else if (s.course === S.towerCourses - 1) add(s, ox, oz, 0, 0, wide(PARAPET), s.hy + odd, PARAPET, 1.14, "up");
    } else if (s.part === "keep") {
      const kz = cz - dir * S.keepZ, x = s.x, z = s.z - kz, H = S.keepHalf;
      const floor = (KEEP_STOREYS as readonly number[]).includes(s.course + 1);
      const top = s.course === S.keepCourses - 1;
      if (!floor && s.course > 0) continue;
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const reach = nx ? x * nx + s.hx : z * nz + s.hz;
        if (reach < H - 0.12) continue;
        const mid = nx ? z : x, half = nx ? s.hz : s.hx;
        const p = top ? PARAPET : s.course === 0 ? FOOT * 0.8 : STRING;
        // Round the corner it runs on to meet the next face's.
        const a = mid - half < -H + 0.12 ? -H - p : mid - half, b = mid + half > H - 0.12 ? H + p : mid + half;
        const u = ((a + b) / 2 - mid) * alongSign(nx, nz), hu = (b - a) / 2;
        const lift = nx ? 0.006 : 0;
        if (top) {
          add(s, nx, nz, u, 0, hu, s.hy + lift, p, 1.12);
          for (const k of half > 0.45 ? [-0.5, 0.5] : [0]) add(s, nx, nz, k * half, -s.hy - 0.18, 0.11, 0.18, p - 0.03, 1.02);
        } else if (s.course === 0) add(s, nx, nz, u, 0, hu, s.hy - lift, p, 0.86, "up");
        else add(s, nx, nz, u, s.hy - 0.1, hu, 0.1 + lift, p, 1.12);
      }
    } else if (s.part === "merlon") {
      const onTower = s.course === S.towerCourses && Math.hypot(Math.abs(s.x) - S.half, Math.abs(s.z - cz) - S.half) < S.towerOut;
      const [nx, nz] = onTower ? away(s, cz) : outward(s, cz, cz - dir * S.keepZ);
      const { out: deep, half: wide } = faceOf(s, nx, nz, W);
      // Its face comes out to the parapet's; a cap lies over it, a little proud all round.
      add(s, nx, nz, 0, 0, wide, s.hy, PARAPET, 1.1, "plain");
      add(s, nx, nz, 0, s.hy - 0.04, wide + 0.06, 0.075, PARAPET + 0.06, 1.2, "plain", deep * 2 + 0.06);
    }
  }
  sills(layout, add);
  return out;
}

/**
 * A place on the face of `s` that looks along (nx, nz), in the stone's own axes: `u` along the face (to the right for one who
 * stands in the wall and looks out: up x out), `v` up, `d` out from the stone's middle; and the turn (about y) that brings
 * +z out of the face and +x along it.
 */
export function onFace(s: Stone, nx: number, nz: number, u: number, v: number, d: number): { x: number; y: number; z: number; sy: number; cy: number } {
  const [lx, , lz] = toLocal(s, nx, 0, nz);
  const yaw = Math.atan2(lx, lz) / 2;
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const c2 = cy * cy - sy * sy, s2 = 2 * sy * cy;
  return { x: u * c2 + d * s2, y: v, z: -u * s2 + d * c2, sy, cy };
}

/** How far that face lies from the stone's middle, and half its width. */
export function faceOf(s: Stone, nx: number, nz: number, wedge: WedgeSpec): { out: number; half: number } {
  if (s.shape === "wedge") return { out: wedge.rOut * Math.cos(wedge.halfAngle) - wedge.rc, half: wedge.rOut * Math.sin(wedge.halfAngle) };
  const [lx, , lz] = toLocal(s, nx, 0, nz);
  return { out: Math.abs(lx) * s.hx + Math.abs(lz) * s.hz, half: Math.abs(lx) * s.hz + Math.abs(lz) * s.hx };
}

/** Which way `u` of a level face runs along the world axis it lies on (x or z). */
export function alongSign(nx: number, nz: number): number {
  return nx !== 0 ? -Math.sign(nx) : Math.sign(nz);
}

/** Which way a wedge of any ring looks, level: straight out of its tower. */
export function outOf(s: Stone): [number, number] {
  const [x, y, z, w] = s.q;
  return [2 * (x * z + w * y), 1 - 2 * (x * x + y * y)];
}

/** Straight out of the tower a stone belongs to. */
export function away(s: Stone, cz: number): [number, number] {
  const tx = Math.sign(s.x) * CASTLE_SHAPE.half, tz = cz + Math.sign(s.z - cz) * CASTLE_SHAPE.half;
  const dx = s.x - tx, dz = s.z - tz, d = Math.hypot(dx, dz) || 1;
  return [dx / d, dz / d];
}

/** Which way a wall's or the keep's merlon looks. */
function outward(s: Stone, cz: number, kz: number): [number, number] {
  const S = CASTLE_SHAPE;
  const keep = s.course === S.keepCourses;
  const x = s.x, z = s.z - (keep ? kz : cz), H = keep ? S.keepHalf : S.half + S.wallThick / 2;
  // It stands with its outer face on the wall's: the side it touches.
  const gapX = Math.abs(Math.abs(x) + s.hx - H), gapZ = Math.abs(Math.abs(z) + s.hz - H);
  return gapX < gapZ ? [Math.sign(x), 0] : [0, Math.sign(z)];
}

type Add = (s: Stone, nx: number, nz: number, u: number, v: number, hu: number, hv: number, proud: number, tone: number, turn?: keyof typeof TURN, back?: number) => void;

/** A sill under each of the keep's windows (where dressing.ts cuts them), on the stone below its foot. */
function sills(layout: CastleLayout, add: Add) {
  const S = CASTLE_SHAPE;
  for (const c of [0, 1] as const) {
    const cz = layout.castleZ[c], dir = c === 0 ? -1 : 1, kz = cz - dir * S.keepZ;
    if (layout.forts[c] !== "square") continue;
    const keep = layout.stones.filter((s) => s.castle === c && s.part === "keep");
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      for (const [y, us] of [[10.2, [-1.9, 1.9]], [16.7, [-2.7, 0, 2.7]]] as const) for (const u of us) {
        const foot = y - 0.82 - 0.09;
        const s = keep.find((q) => {
          const reach = nx ? q.x * nx + q.hx : (q.z - kz) * nz + q.hz;
          const mid = nx ? q.z - kz : q.x, half = nx ? q.hz : q.hx;
          return reach > S.keepHalf - 0.12 && Math.abs(q.y - foot) <= S.course / 2 && Math.abs(u - mid) <= half + 0.01;
        });
        if (!s) continue;
        const mid = nx ? s.z - kz : s.x;
        add(s, nx, nz, (u - mid) * alongSign(nx, nz), foot - s.y, 0.5, 0.075, 0.13, 1.18);
      }
    }
  }
}
