// What makes a castle of blocks a place: pale dressed stone at the corners, in
// string courses under the battlements and round the gate, and openings in the
// walls (arrow slits, the keep's windows). All of it belongs to single stones,
// so it breaks up and falls with them. Pure: the layout in, numbers per stone
// out (stones.ts puts them in its instances, stoneMaterials.ts draws them).

import { CASTLE_SHAPE, KEEP_STOREYS, type CastleLayout, type Stone } from "@keepfall/content";

export interface Dressing {
  /** Per stone: an opening's centre on the stone's face (local, along and up, m) and its half width and height; width 0: none. */
  open: Float32Array;
  /** Per stone: 1 where it is pale dressed stone (on the brick castle too). */
  pale: Uint8Array;
  /** Per stone: how much lighter or darker than its neighbours. */
  tone: Float32Array;
}

interface Opening {
  castle: 0 | 1;
  part: Stone["part"];
  /** Its middle on the outer face (world), the way that face looks (unit, level), half width and half height. */
  x: number;
  y: number;
  z: number;
  nx: number;
  nz: number;
  w: number;
  h: number;
}

/** Where the openings are, for one castle standing at cz and facing `dir` along z. */
function openings(castle: 0 | 1, cz: number, dir: 1 | -1): Opening[] {
  const S = CASTLE_SHAPE;
  const out: Opening[] = [];
  const add = (part: Stone["part"], x: number, y: number, z: number, nx: number, nz: number, w: number, h: number) => out.push({ castle, part, x, y, z, nx, nz, w, h });
  // The keep: low slits, then two rows of windows, the upper one of three.
  const kz = cz - dir * S.keepZ;
  for (const [nx, nz] of [[0, dir], [0, -dir], [1, 0], [-1, 0]] as const) {
    const at = (u: number, y: number, w: number, h: number) => add("keep", nx * S.keepHalf + (nx ? 0 : u), y, kz + nz * S.keepHalf + (nx ? u : 0), nx, nz, w, h);
    for (const u of [-2.5, 2.5]) at(u, 4.1, 0.085, 0.62);
    for (const u of [-1.9, 1.9]) at(u, 10.2, 0.3, 0.82);
    for (const u of [-2.7, 0, 2.7]) at(u, 16.7, 0.3, 0.82);
  }
  // Curtain walls: slits every few metres at a bowman's height, none over the gate.
  const face = S.half + S.wallThick / 2;
  for (const [nx, nz] of [[0, dir], [0, -dir], [1, 0], [-1, 0]] as const) {
    for (const u of [-8.8, -4.6, 4.6, 8.8]) add("wall", nx * face + (nx ? 0 : u), 4.3, cz + nz * face + (nx ? u : 0), nx, nz, 0.075, 0.6);
    if (nz !== dir) add("wall", nx * face, 4.3, cz + nz * face, nx, nz, 0.075, 0.6);
  }
  // Towers: slits winding up round the outside.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = sx * S.half, tz = cz + sz * S.half;
    const base = Math.atan2(sz, sx);
    for (const [da, y] of [[0, 3.3], [0.95, 6.4], [-0.95, 6.4], [0.3, 9.4], [1.25, 9.4], [-1.25, 9.4]] as const) {
      const a = base + da;
      add("tower", tx + Math.cos(a) * S.towerOut, y, tz + Math.sin(a) * S.towerOut, Math.cos(a), Math.sin(a), 0.075, 0.56);
    }
  }
  return out;
}

/** Turn a world offset into a stone's own axes (its rest quaternion). */
export function toLocal(s: Stone, dx: number, dy: number, dz: number): [number, number, number] {
  const [x, y, z, w] = [-s.q[0], -s.q[1], -s.q[2], s.q[3]];
  const tx = 2 * (y * dz - z * dy), ty = 2 * (z * dx - x * dz), tz = 2 * (x * dy - y * dx);
  return [dx + w * tx + (y * tz - z * ty), dy + w * ty + (z * tx - x * tz), dz + w * tz + (x * ty - y * tx)];
}

export function dressCastles(layout: CastleLayout): Dressing {
  const n = layout.stones.length;
  const open = new Float32Array(n * 4), pale = new Uint8Array(n), tone = new Float32Array(n).fill(1);
  const S = CASTLE_SHAPE;
  const list = ([0, 1] as const).flatMap((c) => openings(c, layout.castleZ[c], c === 0 ? -1 : 1));
  const floors = new Set<number>(KEEP_STOREYS.map((c) => c - 1));
  for (const s of layout.stones) {
    if (s.castle > 1 || (s.part !== "wall" && s.part !== "tower" && s.part !== "keep" && s.part !== "merlon")) continue;
    const c = s.castle as 0 | 1;
    const cz = layout.castleZ[c], dir = c === 0 ? -1 : 1;
    if (s.part === "merlon") {
      pale[s.id] = 1;
      tone[s.id] = 1.08;
      continue;
    }
    // The grey castle's field stone: darker than its dressed corners, and no two alike.
    if (c === 0) tone[s.id] = 0.8 + 0.22 * ((s.shade * 11.7) % 1);
    const plinth = s.course <= 1;
    if (plinth) {
      pale[s.id] = 1;
      tone[s.id] = 0.82;
    }
    if (s.part === "keep") {
      const kz = cz - dir * S.keepZ;
      const cornerX = Math.abs(s.x) + s.hx > S.keepHalf - 0.12, cornerZ = Math.abs(s.z - kz) + s.hz > S.keepHalf - 0.12;
      if ((cornerX && cornerZ) || floors.has(s.course)) {
        pale[s.id] = 1;
        if (!plinth) tone[s.id] = 1.1;
      }
    } else if (s.part === "wall") {
      const front = Math.abs(s.z - (cz + dir * S.half)) < 1.2;
      const atGate = front && ((Math.abs(s.x) - s.hx < S.gateHalf + 0.5 && s.course < S.gateCourses) || (Math.abs(s.x) - s.hx < S.gateHalf + 0.6 && s.course >= S.gateCourses && s.course < S.gateCourses + 2));
      if (atGate || s.course === S.wallCourses - 1) {
        pale[s.id] = 1;
        if (!plinth) tone[s.id] = 1.1;
      }
    } else if (s.course === S.towerCourses - 1 || s.course === S.towerCourses - 2 || s.course === 12) {
      pale[s.id] = 1;
      tone[s.id] = 1.1;
    }
  }
  // Each opening's stones: those whose outer face it touches.
  for (const o of list) {
    for (const s of layout.stones) {
      if (s.castle !== o.castle || s.part !== o.part || Math.abs(s.y - o.y) > o.h + s.hy + 0.1) continue;
      const dx = o.x - s.x, dz = o.z - s.z;
      if (dx * dx + dz * dz > 9) continue;
      const [lx, ly, lz] = toLocal(s, dx, o.y - s.y, dz);
      let u: number, half: number, off: number;
      if (s.shape === "wedge") {
        u = lx;
        half = 0.56;
        off = lz > 0 ? 0 : 9;
      } else {
        // Which of the stone's own faces looks the opening's way.
        const alongX = Math.abs(o.nz) > 0.5;
        const turned = Math.abs(s.q[1]) > 0.5 && Math.abs(s.q[1]) < 0.9; // a quarter turn swaps the axes
        const useX = alongX !== turned;
        u = useX ? lx : lz;
        half = useX ? s.hx : s.hz;
        const depth = useX ? s.hz : s.hx, away = useX ? lz : lx;
        off = Math.abs(Math.abs(away) - depth);
      }
      if (off > 0.35 || Math.abs(u) > half + o.w + 0.16) continue;
      const k = s.id * 4;
      open[k] = u;
      open[k + 1] = ly;
      open[k + 2] = o.w;
      open[k + 3] = o.h;
    }
  }
  return { open, pale, tone };
}
