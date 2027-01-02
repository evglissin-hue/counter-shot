// What makes a castle of blocks a place: pale dressed stone at the corners, in
// string courses under the battlements and round the gate, openings in the
// walls (arrow slits, the keep's windows), here and there a repair, and where
// in its wall each stone was laid, which is what the weather has gone by. All
// of it belongs to single stones, so it breaks up and falls with them. Pure:
// the layout in, numbers per stone out (stones.ts puts them in its instances,
// masonry.ts draws them).

import { ofLogs, CASTLE_SHAPE, KEEP_STOREYS, wedgeOf, type CastleLayout, type Stone } from "@keepfall/content";

export interface Dressing {
  /** Per stone: the centre of an opening in its face or close over or under it (local, along and up, m), its half width and its half height (below 0: it is in the faces that look along the stone's own x); width 0: none. */
  open: Float32Array;
  /**
   * Per stone, where it was laid, with its wall unrolled (m): how far along the wall for a face that looks along z (or out of
   * a tower), how far along for one that looks along x, how high, and how high the parapet over it stands (0: under none).
   * Along a wall the gaps between the merlons, where the rain runs off, are at the multiples of their pitch.
   */
  home: Float32Array;
  /** Per stone: which of its own faces looks into the keep's rooms (1: +x, -1: -x, 2: +z, -2: -z, 0: none). */
  indoors: Int8Array;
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

/** The Cairn's: slots left between its stones, and square holes high in its keep. Each is in the middle of a stone, since none is of a size with the next. */
function gaps(layout: CastleLayout, castle: 0 | 1, cz: number, dir: 1 | -1): Opening[] {
  const S = CASTLE_SHAPE, out: Opening[] = [], mine = layout.stones.filter((s) => s.castle === castle);
  const round = (part: "tower" | "keep", ox: number, oz: number, y: number, a: number, w: number, h: number) => {
    let best: Stone | null = null, far = 1e9;
    for (const s of mine) {
      if (s.part !== part || Math.abs(s.y - y) > s.hy || Math.hypot(s.x - ox, s.z - oz) > S.half / 2) continue;
      const d = Math.hypot(s.x - ox - Math.cos(a) * 4, s.z - oz - Math.sin(a) * 4);
      if (d < far) far = d, best = s;
    }
    if (!best) return;
    const [nx, nz] = toWorld(best, 0, 0, 1).filter((_, k) => k !== 1) as [number, number], r = wedgeOf(layout, best);
    const deep = r.rOut * Math.cos(r.halfAngle) - r.rc;
    out.push({ castle, part, x: best.x + nx * deep, y: best.y, z: best.z + nz * deep, nx, nz, w, h });
  };
  const kz = cz - dir * S.keepZ, face = S.half + S.wallThick / 2;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    round("keep", 0, kz, 10.4, a, 0.24, 0.27);
    round("keep", 0, kz, 16.4, a, 0.24, 0.27);
    if (k & 1) round("keep", 0, kz, 4.4, a, 0.09, 0.34);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [da, y] of [[0, 3.4], [1, 6.4], [-1, 6.4], [0.3, 9.4]] as const) round("tower", sx * S.half, cz + sz * S.half, y, Math.atan2(sz, sx) + da, 0.1, 0.34);
  // In the walls: the stone nearest to where a bowman would stand.
  for (const [nx, nz] of [[0, dir], [0, -dir], [1, 0], [-1, 0]] as const) for (const u of [-8.8, -4.9, 4.9, 8.8]) {
    const at = (s: Stone) => Math.abs((nx ? s.z - cz : s.x) - u) + (Math.abs((nx ? s.x * nx + s.hx : (s.z - cz) * nz + s.hz) - face) < 0.12 && s.part === "wall" && Math.abs(s.y - 4.5) < s.hy ? 0 : 99);
    const s = mine.reduce((a, b) => (at(b) < at(a) ? b : a));
    if (at(s) < 9) out.push({ castle, part: "wall", x: nx ? nx * face : s.x, y: s.y, z: nx ? s.z : cz + nz * face, nx, nz, w: 0.1, h: 0.33 });
  }
  return out;
}

/** The Hold's: windows sawn through its logs, and slits between the poles. */
function sawn(castle: 0 | 1, cz: number, dir: 1 | -1): Opening[] {
  const S = CASTLE_SHAPE, out: Opening[] = [], kz = cz - dir * S.keepZ, half = S.towerOut - 0.14, face = S.half + S.wallThick / 2 - 0.05;
  for (const [nx, nz] of [[0, dir], [0, -dir], [1, 0], [-1, 0]] as const) {
    const add = (part: Stone["part"], ox: number, oz: number, plane: number, u: number, y: number, w: number, h: number) => out.push({ castle, part, x: ox + nx * plane + (nx ? 0 : u), y, z: oz + nz * plane + (nx ? u : 0), nx, nz, w, h });
    for (const u of [-1.9, 1.9]) add("keep", 0, kz, S.keepHalf, u, 10, 0.33, 0.42);
    for (const u of [-2.6, 2.6]) add("keep", 0, kz, S.keepHalf, u, 16.5, 0.33, 0.42);
    for (const u of [-2.6, 2.6]) add("keep", 0, kz, S.keepHalf, u, 4.5, 0.3, 0.2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [u, y] of [[-1.6, 9.5], [1.6, 9.5], [0, 5]] as const) add("tower", sx * S.half, cz + sz * S.half, half, u, y, 0.3, 0.3);
    for (const u of [-8.8, -5.1, 5.1, 8.8]) add("wall", 0, cz, face, u, 4.3, 0.09, 0.5);
  }
  return out;
}

/** Turn a world offset into a stone's own axes (its rest quaternion). */
export function toLocal(s: Stone, dx: number, dy: number, dz: number): [number, number, number] {
  const [x, y, z, w] = [-s.q[0], -s.q[1], -s.q[2], s.q[3]];
  const tx = 2 * (y * dz - z * dy), ty = 2 * (z * dx - x * dz), tz = 2 * (x * dy - y * dx);
  return [dx + w * tx + (y * tz - z * ty), dy + w * ty + (z * tx - x * tz), dz + w * tz + (x * ty - y * tx)];
}

/** Merlon to merlon along a wall, and round a tower's top (m). */
export const CRENEL = 1.8;

/** Where every stone was laid (see Dressing.home). */
function homes(layout: CastleLayout): Float32Array {
  const S = CASTLE_SHAPE, out = new Float32Array(layout.stones.length * 4);
  for (const s of layout.stones) {
    const k = s.id * 4;
    out[k] = s.x;
    out[k + 1] = s.z;
    out[k + 2] = s.plot === undefined ? s.y : s.y + 0.4;
    if (s.castle > 1 || s.plot !== undefined) continue;
    const c = s.castle as 0 | 1, cz = layout.castleZ[c], kz = cz - (c === 0 ? -1 : 1) * S.keepZ;
    const onTower = s.part === "tower" || (s.part === "merlon" && s.course === S.towerCourses && Math.hypot(Math.abs(s.x) - S.half, Math.abs(s.z - cz) - S.half) < S.towerOut);
    if (onTower) {
      const tx = Math.sign(s.x) * S.half, tz = cz + Math.sign(s.z - cz) * S.half;
      // Round the tower, the way the stone's own x runs (its merlons stand on every other stone of a ring of twenty).
      const [ax, , az] = toWorld(s, 1, 0, 0), phi = Math.atan2(s.z - tz, s.x - tx);
      const way = Math.sign(-Math.sin(phi) * ax + Math.cos(phi) * az) || 1;
      out[k] = (way * phi * 10 * CRENEL) / (2 * Math.PI) + CRENEL / 2;
      out[k + 3] = S.towerCourses * S.course;
    } else if (s.part === "keep" || (s.part === "merlon" && s.course === S.keepCourses) || s.part === "buttress") {
      out[k + 1] = s.z - kz;
      out[k + 3] = s.part === "buttress" ? 0 : S.keepCourses * S.course;
    } else {
      // (A merlon stands over the middle of a curtain wall, a gap over the middle of the keep's.)
      out[k] = s.x + CRENEL / 2;
      out[k + 1] = s.z - cz + CRENEL / 2;
      out[k + 3] = s.part === "wall" || s.part === "merlon" ? S.wallTop : 0;
    }
  }
  return out;
}

/** Turn a stone's own axes into the world's (its rest quaternion). */
function toWorld(s: Stone, dx: number, dy: number, dz: number): [number, number, number] {
  const [x, y, z, w] = s.q, tx = 2 * (y * dz - z * dy), ty = 2 * (z * dx - x * dz), tz = 2 * (x * dy - y * dx);
  return [dx + w * tx + (y * tz - z * ty), dy + w * ty + (z * tx - x * tz), dz + w * tz + (x * ty - y * tx)];
}

/** Where walls have been mended: on which side of the castle, how far along it, how high, and how wide the patch is (m). */
const MENDED: ReadonlyArray<readonly [nx: number, nz: number, u: number, y: number, r: number]> = [
  [0, 1, 7.4, 5.9, 1.5],
  [0, 1, -9.8, 2.2, 1.3],
  [1, 0, -2.5, 4.6, 1.9],
  [-1, 0, 5.5, 3.1, 1.6],
  [0, -1, 3.0, 5.2, 1.8],
];

/** Is this wall stone in a patch? `dir`: which way along z the castle's gate looks. */
function mended(s: Stone, cz: number, dir: number): boolean {
  if (s.part !== "wall") return false;
  const S = CASTLE_SHAPE, z = (s.z - cz) * dir;
  return MENDED.some(([nx, nz, u, y, r]) => {
    const out = nx ? s.x * nx : z * nz, along = nx ? z : s.x;
    return Math.abs(out - S.half) < 0.3 && Math.hypot(along - u, (s.y - y) * 1.5) < r + 0.5 * ((s.shade * 5.3) % 1);
  });
}

export function dressCastles(layout: CastleLayout): Dressing {
  const n = layout.stones.length;
  const open = new Float32Array(n * 4), pale = new Uint8Array(n), tone = new Float32Array(n).fill(1), indoors = new Int8Array(n), home = homes(layout);
  const S = CASTLE_SHAPE;
  const list = ([0, 1] as const).flatMap((c) => {
    const cz = layout.castleZ[c], dir = c === 0 ? -1 : 1, fort = layout.forts[c];
    return fort === "cairn" ? gaps(layout, c, cz, dir) : ofLogs(fort) ? sawn(c, cz, dir) : openings(c, cz, dir);
  });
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
    // The grey castle's field stone: darker than its dressed corners, and no two courses alike.
    if (c === 0) tone[s.id] = 0.86 + 0.1 * ((s.shade * 11.7) % 1) + 0.07 * ((s.course * 0.618) % 1);
    // Where a wall was mended: newer stone, paler, in a patch.
    if (mended(s, cz, dir)) tone[s.id] *= 1.2;
    const plinth = s.course <= 1;
    if (plinth) {
      pale[s.id] = 1;
      tone[s.id] = 0.82;
    }
    if (s.part === "keep") {
      const kz = cz - dir * S.keepZ;
      indoors[s.id] = s.hz > s.hx ? -2 * Math.sign(s.z - kz) : -Math.sign(s.x);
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
  // Each opening's stones: those whose outer face it touches, then those close over and under it (soot rises out of it, rain runs off its foot).
  const of = new Map<string, Stone[]>();
  for (const s of layout.stones) {
    const k = `${s.castle}${s.part}`;
    if (!of.has(k)) of.set(k, []);
    of.get(k)!.push(s);
  }
  for (const near of [false, true]) for (const o of list) {
    for (const s of of.get(`${o.castle}${o.part}`) ?? []) {
      if (near && open[s.id * 4 + 2]) continue;
      const apart = Math.abs(s.y - o.y) - o.h - s.hy;
      if (near ? apart > (s.y > o.y ? 1.3 : 1.8) : apart > 0.1) continue;
      const dx = o.x - s.x, dz = o.z - s.z;
      if (dx * dx + dz * dz > 9) continue;
      const [lx, ly, lz] = toLocal(s, dx, o.y - s.y, dz);
      let u: number, half: number, off: number, onZ = true;
      if (s.shape === "wedge") {
        u = lx;
        half = s.ring === undefined ? 0.56 : wedgeOf(layout, s).rOut * Math.sin(wedgeOf(layout, s).halfAngle);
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
        onZ = useX;
      }
      if (off > 0.35 || Math.abs(u) > half + o.w + (near ? 0.3 : 0.16)) continue;
      const k = s.id * 4;
      open[k] = u;
      open[k + 1] = ly;
      open[k + 2] = o.w;
      open[k + 3] = onZ ? o.h : -o.h;
    }
  }
  return { open, pale, tone, home, indoors };
}
