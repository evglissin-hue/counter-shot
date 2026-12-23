// Trees, bushes, reeds, rocks and logs over the valley, seeded so every
// device gets the same landscape:
// - forests of conifers with broadleaf stands and a few dead trees on the
//   valley sides and the hills, thinning into groves on the outer floor,
//   and small copses on the knolls;
// - bushes and gorse over the valley floor, thicker along the stream banks
//   and the ridges;
// - reeds at the water's edge;
// - boulders on the crags, ridges and knolls, and stones in the grass;
// - a few fallen logs at the forest edges.
// Readability first (SPEC 13): nothing tall between the castle fronts, on
// the routes, in the stream or on the castle pads.
//
// Each plant type is one geometry, its wood and its leaves together, so a type
// is one instanced draw. Things near the battlefield cast shadows; far ones do
// not. Low quality draws half of each. Trees and bushes are the shapes in
// treeShapes, drawn by plantMaterial: trees inside the battlefield box as full
// models, beyond it as flat cards painted from the same models (treeCards),
// the model fading into its card by a dither over TREE_FADE metres. Every
// plant leans in the match's wind (plantWind, WindField.bend) and takes the
// clouds' shade.

import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  color,
  float,
  mix,
  normalWorld,
  positionGeometry,
  positionLocal,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { BRIDGES, MID_Z, STREAM, streamOffset, streamSlope, streamWidth, valleyHeight } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { bladeEdge, turfAt } from "./groundPaint";
import { rockPile, rockShape, type RockShape } from "./rockShapes";
import type { StyleName, StylePreset } from "./styles";
import { boxUV, type N } from "./tslUtils";
import { applyCloudShadow } from "./clouds";
import { WEATHER } from "./weather";
import { plantLean } from "./plantWind";
import { plantGeometry, plantMaterial, type PlantLook, type PlantSpot } from "./plantMaterial";
import { cardGeometry, cardMaterial, cardTexture, modelVisible, type CardSpot } from "./treeCards";
import { rasterCard } from "./treeRaster";
import { TREE_KINDS, drawsAsCard, drawsAsModel, fallenLog, gorse, shrub, stump, treeEdgeDistance, type Soup, type TreeKind } from "./treeShapes";
import type { WindField } from "./windField";
import { bridgeDistance, castleDistance, inFiringLane, routeEdge, streamEdge } from "./valleyNodes";
import { sharedCapacity } from "./instancing";

interface Spot {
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

function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function vnoise(x: number, z: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** The valley floor's edge on the +x side at u (content's map; the -x side mirrors it). */
function valleyEdge(u: number): number {
  return 64 + 5 * Math.sin(0.031 * u + 0.7) + 3 * Math.sin(0.077 * u + 2.1);
}

/** How far a point lies up the valley sides or behind the castles (m beyond the floor's edge; negative on the floor). */
function beyondFloor(x: number, z: number): number {
  const u = z - MID_Z;
  const side = x >= 0 ? x - valleyEdge(u) : -x - valleyEdge(-u);
  return Math.max(side, Math.abs(u) - 98);
}

function slopeAt(x: number, z: number): number {
  const e = 0.8;
  const hx = valleyHeight(x + e, z) - valleyHeight(x - e, z);
  const hz = valleyHeight(x, z + e) - valleyHeight(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

/** Knolls (content's map: x, u, radius), each mirrored through the middle of the field. */
const KNOLLS: Array<[number, number, number]> = [
  [63, -24, 9],
  [-70, -50, 12],
  [37, 64, 7],
  [-84, 12, 14],
].flatMap(([x, u, r]) => [[x, u + MID_Z, r], [-x, -u + MID_Z, r]] as Array<[number, number, number]>);

function nearBattlefield(x: number, z: number): boolean {
  // Full detail and shadows (the sun's shadow map covers the battlefield only); the outer slopes are seen from afar.
  return Math.abs(x) < 112 && z > MID_Z - 172 && z < MID_Z + 172;
}

/** Forests on the valley sides and hills, groves on the outer floor, copses on the knolls. */
function placeTrees(count: number): Spot[] {
  const rng = new Rng(9101).fork("trees");
  const out: Spot[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 40) {
    // Most candidates near the valley, where the forests are seen from the walls; the rest out to the horizon.
    const wide = rng.next() < 0.42;
    const x = (rng.next() * 2 - 1) * (wide ? 820 : 230);
    const z = MID_Z + (rng.next() * 2 - 1) * (wide ? 820 : 260);
    const r0 = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next(), r4 = rng.next();
    const clump = vnoise(x / 90 + 3.1, z / 90 - 1.7) * 0.7 + vnoise(x / 23, z / 23) * 0.3;
    const up = beyondFloor(x, z);
    // Forest up the sides; open groves beyond the flank paths; nothing on the inner floor.
    let p = up > -2 ? Math.max(0, (clump - 0.3) * 3.4) * Math.min(1, 0.45 + (up + 2) / 14) : Math.abs(x) > 56 ? Math.max(0, (clump - 0.52) * 1.6) : 0;
    const d = Math.hypot(Math.max(0, Math.abs(x) - 100), Math.max(0, Math.abs(z - MID_Z) - 140));
    if (d > 400) p *= Math.max(0.15, 1 - (d - 400) / 500);
    if (r0 > p) continue;
    if (inFiringLane(x, z) || castleDistance(x, z) < 36) continue;
    if (routeEdge(x, z) < 5 || streamEdge(x, z) < 4 || bridgeDistance(x, z) < 10) continue;
    const y = valleyHeight(x, z);
    if (slopeAt(x, z) > 1.05) continue;
    // Species in stands: broadleaf lower down, conifers higher, a few dead trees anywhere.
    const stand = vnoise(x / 60 - 7.7, z / 60 + 2.2) + (y > 14 ? 0.25 : 0) - (y < 5 ? 0.15 : 0);
    const variant = r4 < 0.07 ? 0.97 : stand < 0.42 ? 0.7 + r3 * 0.15 : r3 * 0.6;
    out.push({ x, y: y - 0.15, z, yaw: r1 * Math.PI * 2, s: 0.7 + r2 * 0.75 + Math.max(0, clump - 0.6) * 0.6, tint: rng.next(), variant, near: nearBattlefield(x, z) });
  }
  // Copses on the knolls: a few trees round each, off the rocky tops.
  const rc = new Rng(9102).fork("copses");
  for (const [kx, kz, kr] of KNOLLS) {
    const n = 4 + Math.floor(rc.next() * 5);
    for (let i = 0; i < n; i++) {
      const a = rc.next() * Math.PI * 2;
      const rr = kr * (0.55 + rc.next() * 0.7);
      const x = kx + Math.cos(a) * rr, z = kz + Math.sin(a) * rr;
      const tint = rc.next(), yaw = rc.next() * Math.PI * 2, s = 0.75 + rc.next() * 0.5, v = rc.next();
      if (inFiringLane(x, z) || routeEdge(x, z) < 5 || streamEdge(x, z) < 4 || castleDistance(x, z) < 36) continue;
      out.push({ x, y: valleyHeight(x, z) - 0.15, z, yaw, s, tint, variant: v < 0.5 ? 0.75 : v * 0.6, near: true });
    }
  }
  return out;
}

/** Bushes and gorse over the valley floor, thicker along the banks and the ridges. */
function placeBushes(count: number): Spot[] {
  const rng = new Rng(9103).fork("bushes");
  const out: Spot[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 30) {
    const x = (rng.next() * 2 - 1) * 130;
    const z = MID_Z + (rng.next() * 2 - 1) * 175;
    const r0 = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next();
    const clump = vnoise(x / 28 + 9.3, z / 28 - 4.1) * 0.75 + vnoise(x / 7, z / 7) * 0.25;
    const se = streamEdge(x, z);
    const bank = se > 0.8 && se < 7 ? 0.75 : 0;
    const ridge = Math.abs(Math.abs(x) - 24) < 9 && Math.abs(z - MID_Z) < 36 ? 0.35 : 0;
    const p = Math.max(0, (clump - 0.5) * 2.4) + bank * Math.max(0, clump - 0.25) * 2 + ridge * clump;
    if (r0 > p) continue;
    if (routeEdge(x, z) < 1.2 || se < 0.8 || bridgeDistance(x, z) < 2.5 || castleDistance(x, z) < 26) continue;
    const y = valleyHeight(x, z);
    if (slopeAt(x, z) > 0.9) continue;
    out.push({ x, y: y - 0.12, z, yaw: r1 * Math.PI * 2, s: 0.55 + r2 * 0.75, tint: rng.next(), variant: r3, near: Math.abs(x) < 110 });
  }
  return out;
}

/** Reed clumps along both banks at the water's edge (the visible stretch). */
function placeReeds(): Spot[] {
  const rng = new Rng(9104).fork("reeds");
  const out: Spot[] = [];
  for (let x = -170; x <= 170; x += 0.55) {
    for (const side of [-1, 1]) {
      const r0 = rng.next(), r1 = rng.next(), r2 = rng.next(), r3 = rng.next(), r4 = rng.next();
      const clump = vnoise(x / 9 + side * 13.7, 4.4) * 0.8 + vnoise(x / 2.3, side * 3.1) * 0.2;
      if (r0 > Math.max(0, (clump - 0.42) * 2.6)) continue;
      let skip = false;
      for (const b of BRIDGES) if (Math.abs(x - b.x) < b.width / 2 + 1.2) skip = true;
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

/** Boulders on crags, ridges and knolls; stones in the grass. */
function placeRocks(count: number): Spot[] {
  const rng = new Rng(9105).fork("rocks");
  const out: Spot[] = [];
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
    if (routeEdge(x, z) < 1 + s || streamEdge(x, z) < 0.6 + s * 1.2 || bridgeDistance(x, z) < 3 + s || castleDistance(x, z) < 24) continue;
    const y = valleyHeight(x, z);
    out.push({ x, y: y - 0.12, z, yaw: r2 * Math.PI * 2, s, tint: r4, variant: r5, near: nearBattlefield(x, z) && Math.abs(x) < 120, tilt: (r5 - 0.5) * 0.5 });
  }
  return out;
}

/** A few fallen logs at the forest edges and the outer floor. */
function placeLogs(count: number): Spot[] {
  const rng = new Rng(9106).fork("logs");
  const out: Spot[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 400) {
    const x = (rng.next() * 2 - 1) * 160;
    const z = MID_Z + (rng.next() * 2 - 1) * 200;
    const r1 = rng.next(), r2 = rng.next(), r3 = rng.next();
    const up = beyondFloor(x, z);
    if (up < -14 || up > 30) continue;
    if (inFiringLane(x, z) || Math.abs(x) < 40 || routeEdge(x, z) < 3 || streamEdge(x, z) < 2 || castleDistance(x, z) < 30) continue;
    if (slopeAt(x, z) > 0.5) continue;
    // On a slope it has rolled until it lay across it.
    const gx = valleyHeight(x + 1.5, z) - valleyHeight(x - 1.5, z), gz = valleyHeight(x, z + 1.5) - valleyHeight(x, z - 1.5);
    const yaw = Math.hypot(gx, gz) > 0.12 ? Math.atan2(-gx, -gz) + (r1 - 0.5) * 0.3 : r1 * Math.PI * 2;
    out.push({ x, y: valleyHeight(x, z), z, yaw, s: 0.7 + r2 * 0.6, tint: r3, variant: rng.next(), near: true });
  }
  return out;
}

/** Stumps: one by most logs, where each was felled, and a few more at the wood's edge. */
function placeStumps(logs: Spot[]): Spot[] {
  const rng = new Rng(9107).fork("stumps");
  const out: Spot[] = [];
  for (const l of logs) for (let k = 0; k < 2; k++) {
    const a = rng.next() * Math.PI * 2, d = 3.4 + rng.next() * 5 + k * 5, r = rng.next(), t = rng.next();
    const x = l.x + Math.cos(a) * d, z = l.z + Math.sin(a) * d;
    if (inFiringLane(x, z) || Math.abs(x) < 36 || routeEdge(x, z) < 2 || streamEdge(x, z) < 1.5 || castleDistance(x, z) < 24 || slopeAt(x, z) > 0.6) continue;
    out.push({ x, y: valleyHeight(x, z), z, yaw: a, s: 0.75 + r * 0.55, tint: t, variant: r, near: true });
  }
  return out;
}

// --- geometries -----------------------------------------------------------------

/**
 * A clump of reeds: thin blades that rise, bend over and end in a point, and among them bulrushes, each a straight stalk
 * with its brown head. aShade runs up a blade (0 to 1); aPart is 1 for green, 0 for a head.
 */
function reeds(seed: number, blades = 18, rushes = 4, segs = 4): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const pos: number[] = [], nrm: number[] = [], shade: number[] = [], part: number[] = [], idx: number[] = [];
  const blade = (x: number, z: number, h: number, a: number, lean: number, w: number, n: number) => {
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
    const base = pos.length / 3;
    for (let s = 0; s <= n; s++) {
      const t = s / n;
      // It stands up from the water and only then bends.
      const off = lean * h * t * t * t, ww = w * Math.pow(1 - t, 0.6) * (0.55 + 0.45 * Math.min(1, t * 4));
      const cx = x + dx * off, cy = h * (t - lean * lean * 0.5 * t * t * t), cz = z + dz * off;
      pos.push(cx - sx * ww, cy, cz - sz * ww, cx + sx * ww, cy, cz + sz * ww);
      nrm.push(dx * 0.8, 0.6, dz * 0.8, dx * 0.8, 0.6, dz * 0.8);
      shade.push(t, t);
      part.push(1, 1);
    }
    for (let s = 0; s < n; s++) {
      const i0 = base + s * 2;
      idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
  };
  for (let b = 0; b < blades; b++) {
    const r = Math.sqrt(rng.next()) * 0.42, at = rng.next() * Math.PI * 2;
    blade(Math.cos(at) * r, Math.sin(at) * r, 0.8 + rng.next() * 0.95, at + (rng.next() - 0.5) * 2.2, 0.1 + rng.next() * 0.55, 0.016 + rng.next() * 0.014, segs);
  }
  for (let b = 0; b < rushes; b++) {
    const r = Math.sqrt(rng.next()) * 0.3, at = rng.next() * Math.PI * 2, x = Math.cos(at) * r, z = Math.sin(at) * r;
    const h = 1.35 + rng.next() * 0.6, a = rng.next() * Math.PI * 2, tip = 0.05 + rng.next() * 0.08;
    blade(x, z, h, a, tip, 0.012, 2);
    // Its head, near the top of the stalk: five sides, blunt at both ends.
    const y0 = h * 0.76, y1 = h * 0.93, cx = x + Math.cos(a) * tip * h * 0.6, cz = z + Math.sin(a) * tip * h * 0.6, base = pos.length / 3;
    for (const [y, k] of [[y0, 0.4], [y0 + 0.03, 1], [y1 - 0.03, 1], [y1, 0.4]] as const) for (let q = 0; q < 5; q++) {
      const c = Math.cos((q / 5) * Math.PI * 2), n = Math.sin((q / 5) * Math.PI * 2);
      pos.push(cx + c * 0.034 * k, y, cz + n * 0.034 * k);
      nrm.push(c, 0.2, n);
      shade.push(0.4 + 0.6 * (y - y0) / (y1 - y0));
      part.push(0);
    }
    for (let k = 0; k < 3; k++) for (let q = 0; q < 5; q++) {
      const i0 = base + k * 5 + q, i1 = base + k * 5 + ((q + 1) % 5);
      idx.push(i0, i0 + 5, i1, i1, i0 + 5, i1 + 5);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("aShade", new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

// --- materials -----------------------------------------------------------------

interface Palette {
  leaf: number;
  leafLight: number;
  leafDark: number;
  trunk: number;
}

/** Reeds: thin blades in one geometry (aShade runs up a blade), leaning in the match's wind. */
function reedMaterial(name: string, P: Palette, time: N, wind: WindField): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = name;
  mat.metalness = 0;
  mat.roughness = 0.95;
  mat.side = THREE.DoubleSide;
  const vShade: N = varying(attribute("aShade", "float"), "vReedShade");
  const lp: N = positionLocal;
  mat.positionNode = lp.add(plantLean(wind, time, vec2(lp.x, lp.z), positionGeometry.y.div(1.8), 0.7, float(1)));
  const vPart: N = varying(attribute("aPart", "float"), "vReedPart");
  mat.colorNode = Fn(() => {
    const leaf = mix(color(P.leafDark), color(P.leaf), smoothstep(0.1, 0.55, vShade)).toVar();
    leaf.assign(mix(leaf, color(P.leafLight), smoothstep(0.6, 1.1, vShade)));
    return mix(color(0x5a3a22).mul(vShade.mul(0.5).add(0.7)), leaf.mul(WEATHER.leaf), vPart);
  })();
  // Thin blades take the light of the open sky on both faces (a face turned away would be black).
  mat.normalNode = transformNormalToView(vec3(0, 1, 0));
  applyCloudShadow(mat);
  return mat;
}

function rockGeometry(r: RockShape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(r.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(r.nor, 3));
  g.setIndex(r.idx);
  return g;
}

/** Weathered stone, read along its faces in the world, so no two rocks wear the same marks: darker where it meets the ground, moss and grass creeping over its top. */
function rockMaterial(style: StylePreset, noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-rocks`;
  mat.metalness = 0;
  mat.roughness = 0.92;
  const p: N = positionWorld, n: N = normalWorld;
  const uv: N = boxUV(p, n);
  const broad: N = texture(noise, uv.div(3.1)), fine: N = texture(noise, uv.div(0.9).add(0.37));
  const crack: N = float(1).sub(smoothstep(0.0, 0.07, texture(noise, uv.div(3.4).add(0.6)).b));
  const base: N = positionGeometry.y;
  const stone: N = mix(color(style.rock), color(style.ground.rockLight), broad.r.mul(0.7).add(0.1))
    .mul(fine.g.mul(0.42).add(broad.g.mul(0.22)).add(0.66))
    .mul(float(1).sub(crack.mul(0.45)))
    .mul(smoothstep(-0.3, 0.35, base).mul(0.38).add(0.62));
  const lichen: N = smoothstep(0.6, 0.72, fine.r.mul(0.5).add(broad.b.mul(0.5))).mul(smoothstep(-0.1, 0.5, n.y)).mul(0.5);
  const turf = turfAt(vec2(p.x, p.z), float(8));
  const top: N = bladeEdge(smoothstep(0.42, 1.05, n.y.add(broad.g.sub(0.5).mul(0.9)).add(fine.g.sub(0.5).mul(0.3))), turf.blade, 0.12);
  const moss: N = mix(color(style.ground.moss), color(style.ground.grass2), turf.dry).mul(turf.light.mul(1.2).add(0.34)).mul(WEATHER.grass);
  mat.colorNode = mix(mix(stone, color(style.ground.lichen).mul(0.9), lichen), moss, top.mul(0.9));
  // Light bounced from the ground: a backlit boulder reads as dark stone, not a hole.
  mat.emissiveNode = stone.mul(0.05);
  applyCloudShadow(mat);
  return mat;
}

interface StyleScatter {
  meshes: THREE.InstancedMesh[];
  fullCounts: number[];
  materials: THREE.Material[];
  /** Trees, bushes and the far trees' cards: one mesh per kind, drawn from an instanced geometry. */
  cards: THREE.Mesh[];
  cardCounts: number[];
  textures: THREE.Texture[];
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();

type Placer = (s: Spot, m: THREE.Matrix4, c: THREE.Color) => void;

/** The tint of one tree's leaves: no two quite alike, and here and there an oak already turning. */
function leafTint(species: TreeKind["species"], s: Spot): { r: number; g: number; b: number } {
  const a = hash2(Math.round(s.x * 10), Math.round(s.z * 10)), b = hash2(Math.round(s.z * 10) + 71, Math.round(s.x * 10) - 13);
  const k = 0.84 + s.tint * 0.3;
  if (species === "conifer") return { r: k * (0.86 + a * 0.36), g: k * (0.94 + a * 0.1), b: k * (0.82 + b * 0.34) };
  if (species === "birch") return { r: k * (0.94 + a * 0.24), g: k * (0.96 + b * 0.06), b: k * (0.72 + b * 0.36) };
  if (species === "broadleaf") {
    if (a > 0.86) return { r: k * 1.62, g: k * (0.98 + b * 0.16), b: k * 0.62 };
    if (a > 0.79) return { r: k * 1.72, g: k * (0.72 + b * 0.1), b: k * 0.56 };
    return { r: k * (0.86 + a * 0.32), g: k * (0.92 + b * 0.14), b: k * (0.76 + b * 0.36) };
  }
  return { r: k, g: k, b: k };
}

export class Scatter {
  readonly root = new THREE.Group();
  private trees: Spot[];
  private bushes: Spot[];
  private reeds: Spot[];
  private rocks: Spot[];
  private logs: Spot[];
  private stumps: Spot[];
  private styles = new Map<StyleName, StyleScatter>();
  private current: StyleScatter | null = null;
  private half = false;
  private noise: THREE.Texture;
  private time: N;
  private sunDir: N;
  private wind: WindField;

  constructor(noise: THREE.Texture, time: N, sunDir: N, wind: WindField) {
    this.noise = noise;
    this.time = time;
    this.sunDir = sunDir;
    this.wind = wind;
    this.trees = placeTrees(3400);
    this.bushes = placeBushes(1600);
    this.reeds = placeReeds();
    this.rocks = placeRocks(1700);
    this.logs = placeLogs(34);
    this.stumps = placeStumps(this.logs);
    this.root.name = "scatter";
  }

  /** One instanced mesh per (geometry, near or far), casting shadows when near; far ones may use a simpler geometry. */
  private instance(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], place: Placer, out: StyleScatter, farGeo = geo) {
    for (const near of [true, false]) {
      const list = spots.filter((s) => s.near === near);
      if (!list.length) continue;
      // Room past one uniform block, so the meshes on one material share its programs (see instancing.ts).
      const mesh = new THREE.InstancedMesh(near ? geo : farGeo, mat, sharedCapacity(list.length));
      mesh.count = list.length;
      mesh.name = `${name}-${near ? "near" : "far"}`;
      list.forEach((s, i) => {
        _c.setRGB(1, 1, 1);
        place(s, _m, _c);
        mesh.setMatrixAt(i, _m);
        mesh.setColorAt(i, _c);
      });
      mesh.castShadow = near;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      out.meshes.push(mesh);
      out.fullCounts.push(list.length);
    }
  }

  /** One mesh of a plant over its spots. */
  private plant(name: string, soup: Soup, mat: THREE.Material, spots: PlantSpot[], shadow: boolean, out: StyleScatter) {
    if (!spots.length) return;
    const mesh = new THREE.Mesh(plantGeometry(soup, spots), mat);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    out.cards.push(mesh);
    out.cardCounts.push(spots.length);
  }

  private build(style: StylePreset): StyleScatter {
    const out: StyleScatter = { meshes: [], fullCounts: [], materials: [], cards: [], cardCounts: [], textures: [] };
    const looks: Record<TreeKind["species"], PlantLook> = {
      conifer: { name: `${style.name}-conifers`, colors: style.trees, height: 9.6, lean: 0.6, sprays: true, glow: 0.2 },
      broadleaf: { name: `${style.name}-broadleaf`, colors: style.broadleaf, height: 8.5, lean: 0.55, glow: 0.4 },
      birch: { name: `${style.name}-birch`, colors: style.birch, height: 8.4, lean: 0.85, glow: 0.45, tremble: 0.16 },
      dead: { name: `${style.name}-dead`, colors: style.trees, height: 6.4, lean: 0.3 },
    };
    const mats = {} as Record<TreeKind["species"], THREE.Material>;
    for (const k of Object.keys(looks) as TreeKind["species"][]) {
      mats[k] = plantMaterial({ ...looks[k], visible: modelVisible }, this.wind, this.time, this.sunDir);
      out.materials.push(mats[k]);
    }

    // Trees: conifers (variant < 0.6), broadleaf (0.6 to 0.95), dead (0.95 and up). Birches stand together among the oaks.
    const con = this.trees.filter((s) => s.variant < 0.6);
    const leaf = this.trees.filter((s) => s.variant >= 0.6 && s.variant < 0.95);
    const isBirch = (s: Spot) => vnoise(s.x / 31 + 11.3, s.z / 31 - 5.1) > 0.56;
    const oaks = leaf.filter((s) => !isBirch(s));
    const lists: Record<string, Spot[]> = {
      "spruce-a": con.filter((_, i) => i % 2 === 0),
      "spruce-b": con.filter((_, i) => i % 2 === 1),
      "oak-a": oaks.filter((_, i) => i % 2 === 0),
      "oak-b": oaks.filter((_, i) => i % 2 === 1),
      birch: leaf.filter(isBirch),
      dead: this.trees.filter((s) => s.variant >= 0.95),
    };
    for (const kind of TREE_KINDS) this.treeKind(style, kind, lists[kind.id], looks[kind.species], mats[kind.species], out);

    const bushMat = plantMaterial({ name: `${style.name}-bushes`, colors: style.bushes, height: 1.4, lean: 0.2, glow: 0.3, tremble: 0.12 }, this.wind, this.time, this.sunDir);
    out.materials.push(bushMat);
    const bush = (s: Spot): PlantSpot => {
      const k = 0.8 + hash2(s.x * 8, s.z * 8) * 0.4, warm = (s.tint - 0.4) * 0.5;
      return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, w: s.s * (1.05 + s.tint * 0.35), h: s.s * (0.95 + s.variant * 0.4), r: k * (1 + Math.max(0, warm)), g: k, b: k * (1 - Math.max(0, warm) * 0.6) };
    };
    for (const near of [true, false]) {
      const tag = near ? "near" : "far", list = this.bushes.filter((s) => s.near === near);
      this.plant(`bushes-${style.name}-shrub-${tag}`, shrub(51), bushMat, list.filter((s) => s.variant < 0.62).map(bush), near, out);
      this.plant(`bushes-${style.name}-gorse-${tag}`, gorse(52), bushMat, list.filter((s) => s.variant >= 0.62).map(bush), near, out);
    }

    const reedMat = reedMaterial(`${style.name}-reeds`, style.reeds, this.time, this.wind);
    const rmat = rockMaterial(style, this.noise);
    out.materials.push(reedMat, rmat);
    const reed: Placer = (s, m, c) => {
      _p.set(s.x, s.y, s.z);
      _q.setFromEuler(_e.set(0, s.yaw, 0));
      _s.set(s.s, s.s * (0.85 + s.variant * 0.35), s.s);
      m.compose(_p, _q, _s);
      c.offsetHSL((s.tint - 0.5) * 0.05, 0, 0);
      c.multiplyScalar(0.8 + s.tint * 0.3);
    };
    this.instance(`reeds-${style.name}`, reeds(61), reedMat, this.reeds, reed, out, reeds(61, 7, 1, 2));

    const rock: Placer = (s, m, c) => {
      _p.set(s.x, s.y, s.z);
      _q.setFromEuler(_e.set(s.tilt ?? 0, s.yaw, (s.tint - 0.5) * 0.5));
      _s.set(s.s * (0.8 + s.variant * 0.5), s.s * (0.6 + s.tint * 0.5), s.s);
      m.compose(_p, _q, _s);
      c.multiplyScalar(0.8 + s.tint * 0.35);
    };
    // Boulders are two rocks grown together, with worn edges; stones in the grass are one, rounder or blockier; far ones keep their sharp edges.
    const boulders = this.rocks.filter((s) => s.s > 1.2);
    const rocksA = this.rocks.filter((s) => s.s <= 1.2 && s.variant < 0.5), rocksB = this.rocks.filter((s) => s.s <= 1.2 && s.variant >= 0.5);
    const boulder = (wear: number) =>
      rockGeometry(
        rockPile([
          { shape: rockShape({ seed: 71, cuts: 17, wear, tall: 0.86 }), at: [0, 0, 0], size: 1, yaw: 0 },
          { shape: rockShape({ seed: 72, cuts: 13, wear: wear * 1.4, tall: 0.8 }), at: [0.62, -0.06, 0.34], size: 0.58, yaw: 0.9 },
        ]),
      );
    this.instance(`rocks-${style.name}-boulders`, boulder(0.055), rmat, boulders, rock, out, boulder(0));
    this.instance(`rocks-${style.name}-a`, rockGeometry(rockShape({ seed: 73, cuts: 14, wear: 0.09, tall: 0.72 })), rmat, rocksA, rock, out, rockGeometry(rockShape({ seed: 73, cuts: 9, wear: 0 })));
    this.instance(`rocks-${style.name}-b`, rockGeometry(rockShape({ seed: 74, cuts: 10, wear: 0.06, tall: 0.66 })), rmat, rocksB, rock, out, rockGeometry(rockShape({ seed: 74, cuts: 8, wear: 0 })));

    // Fallen trunks and the stumps they left: old wood, moss and fern.
    const old = plantMaterial({ name: `${style.name}-deadwood`, colors: { ...style.bushes, trunk: style.deadwood, flower: undefined }, height: 4, lean: 0.02, glow: 0.15, tremble: 0.05 }, this.wind, this.time, this.sunDir);
    out.materials.push(old);
    const lying = (s: Spot): PlantSpot => ({ x: s.x, y: s.y, z: s.z, yaw: s.yaw, w: s.s * (0.85 + s.tint * 0.4), h: s.s, r: 0.9 + s.tint * 0.2, g: 0.95, b: 0.8 });
    for (const [k, seed] of [81, 82].entries()) this.plant(`logs-${style.name}-${k}`, fallenLog(seed), old, this.logs.filter((_, i) => i % 2 === k).map(lying), true, out);
    this.plant(`stumps-${style.name}`, stump(83), old, this.stumps.map(lying), true, out);
    return out;
  }

  /**
   * One tree kind: a model mesh for the trees inside the fade (it casts shadows,
   * and the shadow map reaches only the battlefield), and a card mesh for the
   * trees beyond the battlefield's edge, painted from the same shape.
   */
  private treeKind(style: StylePreset, kind: TreeKind, spots: Spot[], look: PlantLook, mat: THREE.Material, out: StyleScatter) {
    const soup = kind.build();
    const tree = (s: Spot): PlantSpot => {
      const w = s.s * 1.1;
      return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, w, h: w * (0.9 + s.tint * 0.25), ...leafTint(kind.species, s) };
    };
    const models = spots.filter((s) => drawsAsModel(treeEdgeDistance(s.x, s.z))).map(tree);
    this.plant(`trees-${style.name}-${kind.id}`, soup, mat, models, true, out);
    const far = spots.filter((s) => drawsAsCard(treeEdgeDistance(s.x, s.z)));
    if (!far.length) return;
    const img = rasterCard(soup, look.colors, 256);
    const tex = cardTexture(img);
    const cards: CardSpot[] = far.map((s) => {
      const t = tree(s);
      return { x: t.x, y: t.y, z: t.z, sx: s.yaw > Math.PI ? -t.w : t.w, sy: t.h, r: t.r, g: t.g, b: t.b };
    });
    const geo = cardGeometry(img, cards);
    const cmat = cardMaterial(`${style.name}-card-${kind.id}`, tex, this.wind, this.time, look.lean);
    const mesh = new THREE.Mesh(geo, cmat);
    mesh.name = `cards-${style.name}-${kind.id}`;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    out.cards.push(mesh);
    out.cardCounts.push(cards.length);
    out.materials.push(cmat);
    out.textures.push(tex);
  }

  setStyle(style: StylePreset) {
    let s = this.styles.get(style.name);
    if (!s) {
      s = this.build(style);
      this.styles.set(style.name, s);
    }
    if (this.current) for (const m of [...this.current.meshes, ...this.current.cards]) this.root.remove(m);
    this.current = s;
    for (const m of [...s.meshes, ...s.cards]) this.root.add(m);
    this.applyDensity();
  }

  /** Half density (low tier): instances are in random order, so the first half is an even subset. */
  setHalfDensity(half: boolean) {
    this.half = half;
    this.applyDensity();
  }

  private applyDensity() {
    if (!this.current) return;
    const s = this.current;
    s.meshes.forEach((m, i) => {
      m.count = this.half ? Math.ceil(s.fullCounts[i] / 2) : s.fullCounts[i];
      // On Low only the trees cast shadows; bushes, reeds, stones and logs do not.
      if (m.name.endsWith("-near")) m.castShadow = !this.half;
    });
    s.cards.forEach((c, i) => {
      (c.geometry as THREE.InstancedBufferGeometry).instanceCount = this.half ? Math.ceil(s.cardCounts[i] / 2) : s.cardCounts[i];
      if (/^(bushes-.*-near|logs-.*|stumps-.*)$/.test(c.name)) c.castShadow = !this.half;
    });
  }

  dispose() {
    for (const s of this.styles.values()) {
      for (const m of [...s.meshes, ...s.cards]) m.geometry.dispose();
      for (const m of s.materials) m.dispose();
      for (const t of s.textures) t.dispose();
    }
  }
}

