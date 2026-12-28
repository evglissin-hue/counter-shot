// Grass in tufts (look round L3.3), the logic without three: which ground
// takes grass, the tiles that ring the camera, and the clumps of one tile.
// Cosmetic only: nothing here feeds the match, so the clump scatter uses its
// own integer hash (the same tile always grows the same clumps).

import { MID_Z } from "@keepfall/content";
import { coverAt, newCover, vnoise } from "./landCover";
import { bridgeDistance, hillEdge, routeEdge, streamEdge } from "./valleyWays";

/** Side of a tile (m). */
export const TILE = 8;
/** How far from the camera the tufts reach before they have shrunk to nothing (m). */
export const RANGE = 35;
/** Tiles whose centre lies within this of the camera are held (RANGE plus the half diagonal of a tile). */
export const HOLD = RANGE + TILE * 0.71;
/** Clumps in one tile, in columns and rows of cells with one clump jittered inside each; about how many painted blades a clump shows. */
const COLS = 14;
const ROWS = 8;
export const CLUMPS_PER_TILE = COLS * ROWS;
export const BLADES_PER_CLUMP = 40;
/** Slots for tiles: the most tiles any camera position holds, with a little spare. */
export const MAX_TILES = 100;
/** Clump height range (m): short, so a tuft never hides a man or a shot. */
export const HEIGHT_MIN = 0.15;
export const HEIGHT_MAX = 0.45;

/** Ground that is not grass: how far (m) from each thing the tufts keep away. */
export const KEEP_OFF = {
  /** From the edge of a route's worn width (the shader's packed mud with ruts runs to about 3.1 m from the centre). */
  route: 0.9,
  /** From the water's edge (mud banks). */
  stream: 2.4,
  /** From a bridge's footprint. */
  bridge: 2.5,
  /** The hill's top is trodden bare: nearer its middle than this within its foot (m, negative: inside the foot). */
  hillTop: -10.5,
  /** From the outer wall square (trodden earth outside the walls, bare courtyard inside). */
  wall: 7,
  /** Slopes steeper than this (rise over run) are rock and scree. */
  slope: 0.55,
  /** A crater: the drawn ground this far (m) below the valley's own, or this far above it (a rim of thrown earth). */
  craterDepth: 0.04,
  craterRim: 0.1,
};

export interface GrassGround {
  /** The ground as drawn (the terrain mesh, craters included). */
  drawn(x: number, z: number): number;
  /** The share of its grass still standing (0..1): none where fire has been, less where men have walked. Without it, all of it. */
  left?(x: number, z: number): number;
}

/** Distance (m) from the nearest castle's outer wall square (negative inside); the walls are 15 m from each centre. */
export function wallDistance(x: number, z: number): number {
  const d0 = Math.max(Math.abs(x) - 15, Math.abs(z) - 15);
  const d1 = Math.max(Math.abs(x) - 15, Math.abs(z + 150) - 15);
  return Math.min(d0, d1);
}

/** Clear of the road, the flank paths, the stream and its banks, the bridges, the castle pads and courtyards. */
function openGround(x: number, z: number): boolean {
  return hillEdge(x, z) >= KEEP_OFF.hillTop && wallDistance(x, z) >= KEEP_OFF.wall && routeEdge(x, z) >= KEEP_OFF.route && streamEdge(x, z) >= KEEP_OFF.stream && bridgeDistance(x, z) >= KEEP_OFF.bridge;
}

/** How the valley rises at a point, along x and along z (rise over run). */
function riseAt(x: number, z: number, valley: (x: number, z: number) => number): [number, number] {
  const e = 0.8;
  return [(valley(x + e, z) - valley(x - e, z)) / (2 * e), (valley(x, z + e) - valley(x, z - e)) / (2 * e)];
}

function slopeAt(x: number, z: number, valley: (x: number, z: number) => number): number {
  return Math.hypot(...riseAt(x, z, valley));
}

/**
 * Does grass grow at (x, z)? Not on the road and the flank paths, the stream
 * and its banks, the bridges, the castle pads and courtyards, steep rock, or
 * in a crater (or on its rim). `valley` is the valley's own height, `ground`
 * the drawn one. `slope`: the slope there, if it is known already.
 */
export function isGrass(x: number, z: number, valley: (x: number, z: number) => number, ground: GrassGround, slope?: number): boolean {
  if (!openGround(x, z)) return false;
  if ((slope ?? slopeAt(x, z, valley)) > KEEP_OFF.slope) return false;
  const d = ground.drawn(x, z) - valley(x, z);
  return d >= -KEEP_OFF.craterDepth && d <= KEEP_OFF.craterRim;
}

// --- the ring of tiles -----------------------------------------------------------

export function tileKey(tx: number, tz: number): number {
  return (tx + 32768) * 65536 + (tz + 32768);
}

/**
 * The tiles held round the camera. `update` reports the tiles that came into
 * range and those that left; a tile that stays is never reported, so only new
 * ground is worked out as the camera moves.
 */
export class TileRing {
  private held = new Map<number, [number, number]>();
  private lastX = NaN;
  private lastZ = NaN;

  get count(): number {
    return this.held.size;
  }

  has(tx: number, tz: number): boolean {
    return this.held.has(tileKey(tx, tz));
  }

  /** Forget everything: the next update reports every tile in range as entering. */
  reset(leave?: (tx: number, tz: number) => void) {
    if (leave) for (const [tx, tz] of this.held.values()) leave(tx, tz);
    this.held.clear();
    this.lastX = NaN;
  }

  update(camX: number, camZ: number, enter: (tx: number, tz: number) => void, leave: (tx: number, tz: number) => void) {
    // Nothing can have changed until the camera crosses into another quarter tile (cheap early out).
    const qx = Math.floor((camX / TILE) * 4), qz = Math.floor((camZ / TILE) * 4);
    if (qx === this.lastX && qz === this.lastZ) return;
    this.lastX = qx;
    this.lastZ = qz;
    const r = Math.ceil(HOLD / TILE) + 1;
    const cx = Math.floor(camX / TILE), cz = Math.floor(camZ / TILE);
    for (const [key, t] of this.held) {
      if (!this.inRange(t[0], t[1], camX, camZ)) {
        this.held.delete(key);
        leave(t[0], t[1]);
      }
    }
    for (let tz = cz - r; tz <= cz + r; tz++) {
      for (let tx = cx - r; tx <= cx + r; tx++) {
        if (!this.inRange(tx, tz, camX, camZ)) continue;
        const key = tileKey(tx, tz);
        if (this.held.has(key)) continue;
        this.held.set(key, [tx, tz]);
        enter(tx, tz);
      }
    }
  }

  private inRange(tx: number, tz: number, camX: number, camZ: number): boolean {
    return Math.hypot((tx + 0.5) * TILE - camX, (tz + 0.5) * TILE - camZ) <= HOLD;
  }
}

// --- the clumps of a tile ----------------------------------------------------------

function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Where a tile's clump i would stand (stratified over the tile, jittered) and its look; `out` is [x, z, height, yaw, tint, phase]. */
export function clumpSeed(tx: number, tz: number, i: number, out: number[]) {
  const cx = i % COLS, cz = Math.floor(i / COLS);
  const cw = TILE / COLS, ch = TILE / ROWS;
  out[0] = tx * TILE + (cx + hash(tx, tz, i * 7 + 1)) * cw;
  out[1] = tz * TILE + (cz + hash(tx, tz, i * 7 + 2)) * ch;
  out[2] = HEIGHT_MIN + (HEIGHT_MAX - HEIGHT_MIN) * Math.pow(hash(tx, tz, i * 7 + 3), 1.4);
  out[3] = hash(tx, tz, i * 7 + 4) * Math.PI * 2;
  out[4] = hash(tx, tz, i * 7 + 5);
  out[5] = hash(tx, tz, i * 7 + 6) * 6.2831853;
}

/** Meadow patchiness: grass thins into bare patches (the chance, 0..1, that a clump stands here). */
export function density(x: number, z: number): number {
  const n = vnoise(x / 9 + 11.3, z / 9 - 4.1) * 0.65 + vnoise(x / 3.1, z / 3.1) * 0.35;
  return Math.min(1, Math.max(0.12, (n - 0.18) * 2.6));
}

/**
 * Work out one tile: calls `put(x, z, height, yaw, tint, phase, rise)` for every clump
 * that stands (the grass test and the meadow's patchiness decide) and returns
 * how many that was. `rise` is how the ground climbs there along x and z.
 */
export function placeTile(
  tx: number,
  tz: number,
  valley: (x: number, z: number) => number,
  ground: GrassGround,
  put: (x: number, z: number, h: number, yaw: number, tint: number, phase: number, rise: readonly [number, number]) => void,
): number {
  const s: number[] = [0, 0, 0, 0, 0, 0];
  // The slope is worked out once for each two metres of the tile, not for each clump.
  const S = TILE / 2, rises: Array<[number, number] | undefined> = new Array(S * S);
  let n = 0;
  for (let i = 0; i < CLUMPS_PER_TILE; i++) {
    clumpSeed(tx, tz, i, s);
    if (hash(tx, tz, i * 7 + 9) > density(s[0], s[1])) continue;
    const a = Math.min(S - 1, Math.floor((s[0] - tx * TILE) / 2)), b = Math.min(S - 1, Math.floor((s[1] - tz * TILE) / 2));
    const rise = (rises[b * S + a] ??= riseAt(tx * TILE + a * 2 + 1, tz * TILE + b * 2 + 1, valley));
    if (!isGrass(s[0], s[1], valley, ground, Math.hypot(rise[0], rise[1]))) continue;
    const left = ground.left ? ground.left(s[0], s[1]) : 1;
    if (left < 0.15) continue;
    put(s[0], s[1], HEIGHT_MIN + (s[2] - HEIGHT_MIN) * left, s[3], s[4], s[5], rise);
    n++;
  }
  return n;
}

// --- the meadow over the whole field ------------------------------------------------

/** What stands in the meadow (grassCards.ts draws them): two tufts of grass, tall grass in seed, fern, flowers, white umbels, thistles. */
export const TUFT_A = 0, TUFT_B = 1, TALL = 2, FERN = 3, FLOWER = 4, UMBEL = 5, THISTLE = 6;

/** How far the meadow reaches from the middle of the field (m each way in x and z). */
export const MEADOW_X = 150;
export const MEADOW_Z = 196;
/** Spacing of the candidates (m): between the castles, on the slopes round them, and the stems that make a drift of hay close. */
const CORE_STEP = 1.2;
const OUTER_STEP = 2.5;
const HAY_STEP = 1.05;

export interface MeadowPlants {
  count: number;
  /** x, y, z, height of each. */
  pos: Float32Array;
  /** Width (negative: mirrored), a number of its own (0..1), wind phase, what it is. */
  look: Float32Array;
  /** How the ground climbs under it along x and z: it is lit as the ground is. */
  rise: Float32Array;
}

/**
 * Plant the meadow by the land's cover: short grass over the open valley, patchy as grass is; hay standing close in its
 * drifts; taller grass by the stream; flowers in drifts of one kind; thistles where the turf is cropped; fern in the woods and
 * along their edges. The plants come out in a shuffled order, so any first part of them is an even thinning of the whole.
 */
export function plantMeadow(valley: (x: number, z: number) => number, drawn: (x: number, z: number) => number): MeadowPlants {
  // Heights on a two-metre lattice give the slopes.
  const L = 2, nx = Math.ceil((MEADOW_X * 2) / L) + 3, nz = Math.ceil((MEADOW_Z * 2) / L) + 3;
  const H = new Float32Array(nx * nz);
  const x0 = -MEADOW_X - L, z0 = MID_Z - MEADOW_Z - L;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = valley(x0 + i * L, z0 + j * L);
  const climb = (x: number, z: number): [number, number] => {
    const i = Math.min(nx - 2, Math.max(1, Math.round((x - x0) / L))), j = Math.min(nz - 2, Math.max(1, Math.round((z - z0) / L)));
    return [(H[j * nx + i + 1] - H[j * nx + i - 1]) / (2 * L), (H[(j + 1) * nx + i] - H[(j - 1) * nx + i]) / (2 * L)];
  };
  const out: number[][] = [];
  const cover = newCover();
  const plant = (x: number, z: number, step: number, k: number) => {
    const r = (n: number) => hash(Math.round(x * 16), Math.round(z * 16), n + k * 13);
    coverAt(x, z, cover);
    const extra = step === HAY_STEP, core = step !== OUTER_STEP;
    // A way is walked bare; nothing stands in the hill's cut and ploughed fields.
    if (cover.way > 0.86 || cover.crop > 0.2) return;
    if (extra ? r(1) > cover.hay * 1.25 - 0.3 : r(1) > density(x, z) * (core ? 1 : 0.9)) return;
    if (!openGround(x, z)) return;
    // Nothing tall stands on the hill: only short tufts on its sides.
    const onHill = hillEdge(x, z) < 1;
    if (onHill && extra) return;
    const rise = climb(x, z);
    if (Math.hypot(rise[0], rise[1]) > KEEP_OFF.slope) return;
    const bank = streamEdge(x, z);
    let kind = r(2) < 0.55 ? TUFT_A : TUFT_B, h = 0.3 + 0.34 * Math.pow(r(3), 1.3), num = r(4);
    let w = h * 2 * (0.9 + r(5) * 0.35);
    if (extra) {
      kind = TALL;
      h = 0.5 + r(3) * 0.3;
      w = h * 1.15;
    } else if (cover.wood > 0.12) {
      if (r(6) > 0.42) return;
      kind = FERN;
      h = 0.4 + r(3) * 0.34;
      w = h * 1.5;
    } else if (bank < 8 && r(6) < 0.4) {
      kind = TALL;
      h = 0.62 + r(3) * 0.34;
      w = h * 0.95;
    } else if (r(6) < cover.flowers * 0.8) {
      // A drift of flowers: mostly one kind and colour, a few strays.
      kind = cover.flower > 0.74 ? UMBEL : FLOWER;
      h = kind === UMBEL ? 0.5 + r(3) * 0.24 : 0.36 + r(3) * 0.2;
      w = h * (0.95 + r(5) * 0.3);
      num = r(7) < 0.16 ? r(8) : Math.min(0.999, cover.flower);
    } else if (r(6) < cover.hay * 0.6) {
      kind = TALL;
      h = 0.5 + r(3) * 0.3;
      w = h * 1.1;
    } else if (r(6) > 0.975 && cover.hay < 0.3) {
      kind = THISTLE;
      h = 0.55 + r(3) * 0.3;
      w = h * 0.9;
    }
    if (onHill) {
      kind = r(2) < 0.55 ? TUFT_A : TUFT_B;
      h = Math.min(h, 0.34);
      w = h * 2;
      num = r(4);
    }
    if (!core) {
      h *= 1.18;
      w *= 1.3;
    }
    out.push([x, drawn(x, z) - 0.03, z, h, r(9) < 0.5 ? -w : w, num, r(10) * 6.2831853, kind, r(11), rise[0], rise[1]]);
  };
  const sweep = (step: number, core: boolean, k: number) => {
    for (let z = MID_Z - MEADOW_Z; z < MID_Z + MEADOW_Z; z += step) {
      for (let x = -MEADOW_X; x < MEADOW_X; x += step) {
        const px = x + hash(Math.round(x * 16), Math.round(z * 16), 91 + k) * step, pz = z + hash(Math.round(x * 16), Math.round(z * 16), 92 + k) * step;
        const inner = Math.abs(px) < 74 && pz > -176 && pz < 26;
        if (inner === core) plant(px, pz, step, k);
      }
    }
  };
  sweep(CORE_STEP, true, 0);
  sweep(OUTER_STEP, false, 1);
  sweep(HAY_STEP, true, 2);
  out.sort((a, b) => a[8] - b[8]);
  const pos = new Float32Array(out.length * 4), look = new Float32Array(out.length * 4), rise = new Float32Array(out.length * 2);
  out.forEach((p, i) => {
    pos.set([p[0], p[1], p[2], p[3]], i * 4);
    look.set([p[4], p[5], p[6], p[7]], i * 4);
    rise.set([p[9], p[10]], i * 2);
  });
  return { count: out.length, pos, look, rise };
}
