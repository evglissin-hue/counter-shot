// How far a place lies from the valley's roads, stream, bridges and castles,
// in plain numbers, for whatever is planted or painted over the land. The
// shader's versions are in valleyNodes.ts. Render only: these follow
// @keepfall/content's map.ts but never feed the physics. No three.js in here.

import { BRIDGES, HILL, MID_Z, PAY_FROM, PAY_HALF, ROUTE_HALF, VALLEY_GRID, flankX, hillAt, hillFoot, payU, roadX, streamOffset, streamSlope, streamUnder, streamWidth, valleyGrid, valleyHeight } from "@keepfall/content";

/** Where the stream runs under the hill, the water counts as this much further off (m). */
export const UNDER_FAR = 40;

/** Distance (m) from the water's edge: negative in the water. Far where the stream is under the hill. */
export function streamEdge(x: number, z: number): number {
  const s = streamSlope(x);
  return Math.abs(z - MID_Z - streamOffset(x)) / Math.sqrt(1 + s * s) - streamWidth(x) / 2 + streamUnder(x) * UNDER_FAR;
}

/** Distance (m) from the edge of the nearest pay road (negative on it), from where it leaves the flank path to where it comes out of the hills. Both are on the +x side: the enemy's is the player's at -u. */
export function payEdge(x: number, u: number): number {
  if (x < 50 || x > PAY_FROM) return Infinity;
  return Math.min(Math.abs(u - payU(x)), Math.abs(-u - payU(x))) - PAY_HALF;
}

/** Distance (m) from the foot of the hill (negative on it). */
export function hillEdge(x: number, z: number): number {
  const h = hillAt();
  return Math.hypot(x - h.x, z - h.z) - HILL.foot;
}

/** Distance (m) from the edge of the nearer way up the hill (negative on it). */
export function wayUpEdge(x: number, z: number): number {
  const h = hillAt();
  let best = Infinity;
  for (const c of [0, 1]) {
    const f = hillFoot(c), dx = h.x - f.x, dz = h.z - f.z, t = Math.max(0, Math.min(1, ((x - f.x) * dx + (z - f.z) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - f.x - dx * t, z - f.z - dz * t));
  }
  return best - HILL.way.half;
}

/** Distance (m) from the nearest road's edge, pay roads and the ways up the hill too (negative on it); Infinity beyond them. */
export function routeEdge(x: number, z: number): number {
  const u = z - MID_Z;
  if (Math.abs(u) > 61) return Infinity;
  const e = 0.05;
  const slope = (fn: (u: number) => number) => (fn(u + e) - fn(u - e)) / (2 * e);
  const rs = slope(roadX), fs = slope(flankX);
  const road = Math.abs(x - roadX(u)) / Math.sqrt(1 + rs * rs) - ROUTE_HALF.centre;
  const k = Math.sqrt(1 + fs * fs);
  const left = Math.abs(x - flankX(u)) / k - ROUTE_HALF.left;
  const right = Math.abs(x + flankX(u)) / k - ROUTE_HALF.right;
  return Math.min(road, left, right, payEdge(x, u), wayUpEdge(x, z));
}

/** Distance (m) from the nearest bridge's footprint. */
export function bridgeDistance(x: number, z: number): number {
  let best = Infinity;
  for (const b of BRIDGES) {
    const dx = Math.max(0, Math.abs(x - b.x) - b.width / 2 - 0.4);
    const dz = Math.max(0, Math.abs(z - b.z) - b.length / 2 - 0.5);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

/** Distance (m) from the nearest castle centre's square (Chebyshev). */
export function castleDistance(x: number, z: number): number {
  return Math.min(Math.max(Math.abs(x), Math.abs(z)), Math.max(Math.abs(x), Math.abs(z + 150)));
}

/** Between the castle fronts, where shots fly: keep tall things out. */
export function inFiringLane(x: number, z: number): boolean {
  return Math.abs(x) < 30 && z > -170 && z < 20;
}

/** Pier posts in the stream: x, z of each (two per bridge). */
export const PIER_POSTS: Array<[number, number]> = BRIDGES.flatMap((b) => [
  [b.x - (b.width / 2 - 0.35), b.z] as [number, number],
  [b.x + (b.width / 2 - 0.35), b.z] as [number, number],
]);

/** Stones the stream breaks on: x, z and size (m) of each, clear of the bridges. */
export const STREAM_STONES: ReadonlyArray<readonly [number, number, number]> = (
  [
    [-38, 0.55, 0.62], [-29.5, -0.3, 0.85], [-27.6, -0.62, 0.45], [-15.5, 0.6, 0.5],
    [8.5, -0.55, 0.55], [18, 0.4, 0.78], [20.2, 0.68, 0.42], [30, -0.45, 0.6], [38.5, 0.2, 0.9], [57, -0.4, 0.66], [68, 0.5, 0.7],
  ] as const
).map(([x, k, r]) => [x, MID_Z + streamOffset(x) + (k * streamWidth(x)) / 2, r] as const);

/** The valley's height at a point: read off the grid the field is drawn from where there is one (a hundredth of the work), worked out beyond it. */
export function landHeight(x: number, z: number): number {
  const G = VALLEY_GRID;
  const fx = (x - G.x0) / G.cell, fz = (z - G.z0) / G.cell;
  if (fx < 0 || fz < 0 || fx > G.nx - 1 || fz > G.nz - 1) return valleyHeight(x, z);
  const H = valleyGrid(), i = Math.min(G.nx - 2, Math.floor(fx)), j = Math.min(G.nz - 2, Math.floor(fz)), u = fx - i, v = fz - j, o = j * G.nx + i;
  return (H[o] * (1 - u) + H[o + 1] * u) * (1 - v) + (H[o + G.nx] * (1 - u) + H[o + G.nx + 1] * u) * v;
}

/** How steep the valley is at a point (rise over run). */
export function landSlope(x: number, z: number): number {
  const e = 0.8;
  return Math.hypot(landHeight(x + e, z) - landHeight(x - e, z), landHeight(x, z + e) - landHeight(x, z - e)) / (2 * e);
}
