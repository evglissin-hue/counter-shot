// Where everything that grows or lies about in the valley stands, seeded so
// every device gets the same landscape:
// - woods in stands, each of an age and mostly of one kind, close set on
//   their own dark floor (landCover), with smaller trees, birches and bushes
//   along their edges, a few snags, and lone pines and oaks on the open hill;
// - copses on the knolls, hedges along some of the fields' sides;
// - bushes and gorse over the valley floor, thicker along the stream banks,
//   the ridges and the woods' edges;
// - reeds at the water's edge;
// - boulders on the crags, ridges and knolls, stones in the grass and in the
//   stream;
// - a few fallen logs at the forest edges, and the stumps they left.
// Readability first (SPEC 13): nothing tall between the castle fronts, on
// the routes, in the stream or on the castle pads.
// No three.js in here, so Node can test it.

import { BRIDGES, HILL, MID_Z, STREAM, streamOffset, streamSlope, streamWidth, valleyHeight } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { CHURCH, FARM, FIELDS, MILL, ahead, beyondFloor, bothSides, coverAt, hash2, newCover, vnoise } from "./landCover";
import { STREAM_STONES, bridgeDistance, castleDistance, hillEdge, inFiringLane, landHeight, landSlope, routeEdge, streamEdge } from "./valleyWays";

export interface Spot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  tint: number;
  variant: number;
  near: boolean;
  /** Tilt for rocks and logs (radians). */
  tilt?: number;
}

/** A tree: which of the kinds in treeShapes it is. */
export interface TreeSpot extends Spot {
  kind: string;
}

/** Knolls (content's map: x, u, radius), each mirrored through the middle of the field. */
const KNOLLS: Array<[number, number, number]> = [
  [63, -24, 9],
  [-70, -50, 12],
  [37, 64, 7],
  [-88, 38, 14],
].flatMap(([x, u, r]) => [[x, u + MID_Z, r], [-x, -u + MID_Z, r]] as Array<[number, number, number]>);

function nearBattlefield(x: number, z: number): boolean {
  // Full detail and shadows (the sun's shadow map covers the battlefield only); the outer slopes are seen from afar.
  return Math.abs(x) < 112 && z > MID_Z - 172 && z < MID_Z + 172;
}

/** Yards nothing grows in: the farm, the mill and the church, before both gunners (x, z, radius). */
const YARDS = ([[FARM, 15], [MILL, 17], [CHURCH, 20]] as const).flatMap(([p, r]) => bothSides(p.a, p.v).map(([x, z]) => [x, z, r] as const));

function inYard(x: number, z: number): boolean {
  return YARDS.some(([yx, yz, r]) => (x - yx) * (x - yx) + (z - yz) * (z - yz) < r * r);
}

/** How far apart trees stand in a wood (m): where the guns see them, and out to the horizon. */
const PITCH = 4.6, FAR_PITCH = 11;
const SEEN = 236, HORIZON = 600;

/** Every tree, in a shuffled order: any first part of them is an even thinning of the whole. */
export function sowTrees(): TreeSpot[] {
  const rng = new Rng(9101).fork("trees");
  const out: TreeSpot[] = [];
  const cover = newCover();
  const sow = (pitch: number, reach: number, within: number) => {
    const n = Math.ceil(reach / pitch);
    for (let j = -n; j < n; j++) {
      for (let i = -n; i < n; i++) {
        const x = (i + 0.08 + rng.next() * 0.84) * pitch, dz = (j + 0.08 + rng.next() * 0.84) * pitch, z = MID_Z + dz;
        const luck = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next();
        if (Math.max(Math.abs(x), Math.abs(dz)) < within || Math.hypot(x, dz) > reach) continue;
        const far = pitch === FAR_PITCH;
        coverAt(x, z, cover);
        // Beyond the maps the same noise says roughly where woods are.
        const w = far && Math.max(Math.abs(x), Math.abs(dz)) > 380 ? (vnoise(x / 84 + 3.1, z / 84 - 1.7) > 0.52 ? 1 : 0) : cover.wood;
        const up = beyondFloor(x, z);
        const lone = w < 0.2 && up > 5 && cover.crop < 0.1 && cover.way < 0.4 && luck < (far ? 0.03 : 0.011);
        if (!lone && luck > w * (far ? 0.62 : 0.97)) continue;
        if (inFiringLane(x, z) || castleDistance(x, z) < 36 || inYard(x, z)) continue;
        if (routeEdge(x, z) < 5 || streamEdge(x, z) < 4 || bridgeDistance(x, z) < 10 || hillEdge(x, z) < 4) continue;
        const y = landHeight(x, z);
        if (!far && Math.hypot(landHeight(x + 1.4, z) - y, landHeight(x, z + 1.4) - y) > 1.5) continue;
        const [a, v] = ahead(x, z);
        // The wood behind the castle is one even stand of old spruce: a quiet ground for its outline.
        const da = a / 84, dv = (v - 142) / 62, calm = Math.max(0, 1 - da * da - dv * dv);
        const age = vnoise(x / 47 + 2.2, z / 47 - 6.1) * (1 - calm) + 0.6 * calm;
        const soil = vnoise(x / 64 - 7.7, z / 64 + 2.2) + (y > 14 ? 0.2 : 0) - (y < 5 ? 0.18 : 0) + calm * 0.5;
        const edge = !lone && w < 0.93;
        let kind: string, s: number;
        if (lone) {
          kind = r1 < 0.42 ? "pine" : r1 < 0.78 ? "oak-a" : "spruce-a";
          s = 0.95 + r2 * 0.5;
        } else if (r1 > (edge ? 0.955 : 0.985)) {
          kind = "dead";
          s = 0.9 + r2 * 0.6;
        } else if (age < 0.27) {
          // Planted, or grown again after a felling: small, and all of an age.
          kind = "young";
          s = 0.72 + age * 1.3 + r2 * 0.34;
        } else {
          const birchy = vnoise(x / 31 + 11.3, z / 31 - 5.1) > 0.56;
          const leafy = soil < 0.42 || (edge && r3 < 0.45 && calm < 0.3);
          if (leafy) kind = birchy || (edge && r1 < 0.4) ? "birch" : r3 < 0.5 ? "oak-a" : "oak-b";
          else if (vnoise(x / 36 - 21.7, z / 36 + 13.1) > 0.7 && !(Math.abs(a) < 120 && v > 100 && v < 236)) kind = "pine";
          else kind = r3 < 0.5 ? "spruce-a" : "spruce-b";
          s = 0.72 + age * 0.62 + r2 * (0.42 - calm * 0.2);
          if (edge) s *= 0.7 + r1 * 0.22;
        }
        out.push({ x, y: y - 0.15, z, yaw: rng.next() * Math.PI * 2, s, tint: rng.next(), variant: r3, near: nearBattlefield(x, z), kind });
      }
    }
  };
  sow(PITCH, SEEN, 0);
  sow(FAR_PITCH, HORIZON, SEEN * 0.72);
  // Copses on the knolls: a few trees round each, off the rocky tops.
  const rc = new Rng(9102).fork("copses");
  for (const [kx, kz, kr] of KNOLLS) {
    const n = 4 + Math.floor(rc.next() * 5);
    for (let i = 0; i < n; i++) {
      const a = rc.next() * Math.PI * 2;
      const rr = kr * (0.55 + rc.next() * 0.7);
      const x = kx + Math.cos(a) * rr, z = kz + Math.sin(a) * rr;
      const tint = rc.next(), yaw = rc.next() * Math.PI * 2, s = 0.75 + rc.next() * 0.5, v = rc.next();
      if (inFiringLane(x, z) || routeEdge(x, z) < 5 || streamEdge(x, z) < 4 || castleDistance(x, z) < 36 || hillEdge(x, z) < 4) continue;
      out.push({ x, y: landHeight(x, z) - 0.15, z, yaw, s, tint, variant: v, near: true, kind: v < 0.3 ? "oak-a" : v < 0.5 ? "birch" : v < 0.8 ? "pine" : "spruce-b" });
    }
  }
  const deal = new Rng(9108);
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(deal.next() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

/** Bushes and gorse over the valley floor, thicker along the banks, the ridges and the woods' edges, and in hedges along some of the fields. */
export function placeBushes(count: number): Spot[] {
  const rng = new Rng(9103).fork("bushes");
  const out: Spot[] = [];
  const cover = newCover();
  let guard = 0;
  while (out.length < count && guard++ < count * 30) {
    const x = (rng.next() * 2 - 1) * 130;
    const z = MID_Z + (rng.next() * 2 - 1) * 175;
    const r0 = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next();
    const clump = vnoise(x / 28 + 9.3, z / 28 - 4.1) * 0.75 + vnoise(x / 7, z / 7) * 0.25;
    const se = streamEdge(x, z);
    coverAt(x, z, cover);
    const bank = se > 0.8 && se < 7 ? 0.75 : 0;
    const ridge = Math.abs(Math.abs(x) - 24) < 9 && Math.abs(z - MID_Z) < 36 ? 0.35 : 0;
    const fringe = cover.wood > 0.04 && cover.wood < 0.7 ? 0.6 : 0;
    // Between the castles they stand in a few thickets, and the meadow between those is left open.
    const p = Math.max(0, (clump - 0.6) * 3) * (cover.wood > 0.7 ? 0.25 : 1) + bank * Math.max(0, clump - 0.3) * 2 + ridge * Math.max(0, clump - 0.3) + fringe * clump;
    if (r0 > p || cover.crop > 0.1 || cover.way > 0.75) continue;
    if (routeEdge(x, z) < 1.2 || se < 0.8 || bridgeDistance(x, z) < 2.5 || castleDistance(x, z) < 26 || inYard(x, z) || hillEdge(x, z) < 1) continue;
    if (landSlope(x, z) > 0.9) continue;
    out.push({ x, y: landHeight(x, z) - 0.12, z, yaw: r1 * Math.PI * 2, s: 0.55 + r2 * 0.75, tint: rng.next(), variant: r3, near: Math.abs(x) < 110 });
  }
  for (const [a0, v0, a1, v1] of HEDGES) {
    const n = Math.ceil(Math.hypot(a1 - a0, v1 - v0) / 1.35);
    for (let i = 0; i <= n; i++) {
      const t = i / n, r1 = rng.next(), r2 = rng.next(), r3 = rng.next(), r4 = rng.next();
      // Here and there a gap one can see through.
      if (r4 > 0.93) continue;
      for (const [x, z] of bothSides(a0 + (a1 - a0) * t + (r1 - 0.5) * 0.7, v0 + (v1 - v0) * t + (r2 - 0.5) * 0.7)) out.push({ x, y: landHeight(x, z) - 0.15, z, yaw: r1 * 6.28, s: 1.05 + r2 * 0.55, tint: r3 * 0.6, variant: r3 * 0.6, near: false });
    }
  }
  return out;
}

/** Which sides of the fields are hedges (the rest are walls: landmarks.ts), as (a, v) to (a, v). */
export const HEDGES: ReadonlyArray<readonly [number, number, number, number]> = [
  [...FIELDS[0].corners[0], ...FIELDS[0].corners[1]],
  [...FIELDS[1].corners[0], ...FIELDS[1].corners[1]],
  [...FIELDS[2].corners[2], ...FIELDS[2].corners[3]],
  [...FIELDS[3].corners[1], ...FIELDS[3].corners[2]],
] as unknown as ReadonlyArray<readonly [number, number, number, number]>;

/** Reed clumps along both banks at the water's edge (the visible stretch). */
export function placeReeds(): Spot[] {
  const rng = new Rng(9104).fork("reeds");
  const out: Spot[] = [];
  for (let x = -170; x <= 170; x += 0.55) {
    for (const side of [-1, 1]) {
      const r0 = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next(), r4 = rng.next();
      // (The numbers are chosen so that each gunner has a stand of them by the middle bridge, on his own bank.)
      const clump = vnoise(x / 9 + side * 81.2, 5.4) * 0.8 + vnoise(x / 2.3, side * 3.1) * 0.2;
      if (r0 > Math.max(0, (clump - 0.42) * 2.6)) continue;
      let skip = false;
      for (const b of BRIDGES) if (Math.abs(x - b.x) < b.width / 2 + 1.2) skip = true;
      // None under the hill or before the culvert's mouths.
      if (x < HILL.culvert.from + 3 && x > HILL.culvert.to - 3) skip = true;
      if (skip) continue;
      const sl = streamSlope(x);
      const l = Math.hypot(1, sl);
      const off = side * (streamWidth(x) / 2 + (r1 - 0.45) * 1.6);
      const px = x + (-sl / l) * off, pz = MID_Z + streamOffset(x) + (1 / l) * off;
      const y = Math.max(valleyHeight(px, pz), STREAM.level - 0.25);
      out.push({ x: px, y: y - 0.1, z: pz, yaw: r2 * Math.PI * 2, s: 0.7 + r3 * 0.6, tint: r4, variant: rng.next(), near: Math.abs(x) < 110 });
    }
  }
  return out;
}

/** Boulders on crags, ridges and knolls; stones in the grass; a few the stream breaks on. */
export function placeRocks(count: number): Spot[] {
  const rng = new Rng(9105).fork("rocks");
  const out: Spot[] = STREAM_STONES.map(([x, z, r], i) => ({ x, y: STREAM.level - r * 0.24, z, yaw: i * 2.1, s: r, tint: (i * 0.37) % 1, variant: (i * 0.53) % 1, near: true, tilt: 0.1 }));
  const cover = newCover();
  let guard = 0;
  while (out.length < count && guard++ < count * 30) {
    const x = (rng.next() * 2 - 1) * 420;
    const z = MID_Z + (rng.next() * 2 - 1) * 420;
    const r0 = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next(), r4 = rng.next(), r5 = rng.next();
    const up = beyondFloor(x, z);
    const ridge = Math.abs(Math.abs(x) - 24) < 6 && Math.abs(z - MID_Z) < 30 ? 1 : 0;
    let knoll = 0;
    for (const [kx, kz, kr] of KNOLLS) if (Math.hypot(x - kx, z - kz) < kr * 0.85) knoll = 1;
    const clump = vnoise(x / 34 - 9.1, z / 34 + 4.2);
    let p = Math.max(0, (clump - 0.45) * 2.2) * (up > 0 ? 1.2 : 0.35) + ridge * 0.5 + knoll * 0.8;
    if (Math.hypot(Math.max(0, Math.abs(x) - 110), Math.max(0, Math.abs(z - MID_Z) - 150)) > 200) p *= 0.4;
    if (r0 > p) continue;
    const big = r1 < (up > 4 || knoll ? 0.22 : 0.06);
    const s = big ? 1.4 + r3 * 1.8 : 0.25 + r3 * 0.75;
    // Keep a stone's own size clear of the routes, the water and the bridges.
    if (routeEdge(x, z) < 1 + s || streamEdge(x, z) < 0.6 + s * 1.2 || bridgeDistance(x, z) < 3 + s || castleDistance(x, z) < 24 || inYard(x, z) || hillEdge(x, z) < s + 0.5) continue;
    coverAt(x, z, cover);
    if (cover.crop > 0.1 || cover.way > 0.8) continue;
    out.push({ x, y: landHeight(x, z) - 0.12, z, yaw: r2 * Math.PI * 2, s, tint: r4, variant: r5, near: nearBattlefield(x, z) && Math.abs(x) < 120, tilt: (r5 - 0.5) * 0.5 });
  }
  return out;
}

/** A few fallen logs at the forest edges and the outer floor. */
export function placeLogs(count: number): Spot[] {
  const rng = new Rng(9106).fork("logs");
  const out: Spot[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 400) {
    const x = (rng.next() * 2 - 1) * 160;
    const z = MID_Z + (rng.next() * 2 - 1) * 200;
    const r1 = rng.next(), r2 = rng.next(), r3 = rng.next();
    const up = beyondFloor(x, z);
    if (up < -14 || up > 30) continue;
    if (inFiringLane(x, z) || Math.abs(x) < 40 || routeEdge(x, z) < 3 || streamEdge(x, z) < 2 || castleDistance(x, z) < 30 || hillEdge(x, z) < 3) continue;
    if (landSlope(x, z) > 0.5) continue;
    // On a slope it has rolled until it lay across it.
    const gx = landHeight(x + 1.5, z) - landHeight(x - 1.5, z), gz = landHeight(x, z + 1.5) - landHeight(x, z - 1.5);
    const yaw = Math.hypot(gx, gz) > 0.12 ? Math.atan2(-gx, -gz) + (r1 - 0.5) * 0.3 : r1 * Math.PI * 2;
    out.push({ x, y: landHeight(x, z), z, yaw, s: 0.7 + r2 * 0.6, tint: r3, variant: rng.next(), near: true });
  }
  return out;
}

/** Stumps: one by most logs, where each was felled, and a few more at the wood's edge. */
export function placeStumps(logs: Spot[]): Spot[] {
  const rng = new Rng(9107).fork("stumps");
  const out: Spot[] = [];
  for (const l of logs) for (let k = 0; k < 2; k++) {
    const a = rng.next() * Math.PI * 2, d = 3.4 + rng.next() * 5 + k * 5, r = rng.next(), t = rng.next();
    const x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d;
    if (inFiringLane(x, z) || Math.abs(x) < 36 || routeEdge(x, z) < 2 || streamEdge(x, z) < 1.5 || castleDistance(x, z) < 24 || hillEdge(x, z) < 2 || landSlope(x, z) > 0.6) continue;
    out.push({ x, y: landHeight(x, z), z, yaw: a, s: 0.75 + r * 0.55, tint: t, variant: r, near: true });
  }
  return out;
}

/** No two leaves of the same tree's neighbours are quite alike: a number of its own for a place, 0..1. */
export function ownNumber(x: number, z: number, k = 0): number {
  return hash2(Math.round(x * 10) + k * 71, Math.round(z * 10) - k * 13);
}
