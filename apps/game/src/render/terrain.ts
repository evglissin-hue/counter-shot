// Terrain: the valley (@keepfall/content's valleyHeight) as two ground meshes,
// the stream's water, a ring of far mountains, and the Gritty ground material.
//
// Inside the physics height grid (TERRAIN_GRID, 1 m cells) the field mesh has
// one vertex per grid vertex, so crater patches from the sim map straight
// onto it. A coarse surround with a hole over the grid carries the valley's
// sides, the hills and the stream's gorges out to the horizon. Crater depth
// below the original ground feeds a vertex attribute that darkens the hollow
// to wet black mud with a rim of fresh earth.
//
// The ground material reads the valley per pixel, in brush strokes
// (groundPaint), and where things grow from the land's cover (landCover):
// grass long and short with the body of its tussocks, hay, flowers, heath, a
// wood's dark floor, the hill's fields; the road and the paths, the carts'
// and the sheep's own ways worn into it; wet mud, gravel and pebbles along
// the stream, rock with strata and lichen on steep slopes and crags, trampled
// earth by the walls; and in winter the snow. What stands on it is meadow.ts
// and grass.ts.

import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  abs,
  attribute,
  cameraPosition,
  clamp,
  color,
  cos,
  dot,
  exp,
  float,
  floor,
  fract,
  fwidth,
  hash,
  max,
  min,
  mix,
  mrt,
  normalWorldGeometry,
  normalize,
  output,
  positionWorld,
  pow,
  sign,
  sin,
  smoothstep,
  step,
  texture,
  transformNormalToView,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { DIST, MID_Z, STREAM, valleyGrid, valleyHeight } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { TERRAIN_GRID, type TerrainPatch } from "@keepfall/sim";
import { GORE } from "./blood";
import { applyCloudShadow } from "./clouds";
import { bladeEdge, coverNodes, groundNoise, meadowColor, petalColor, swardAt, turfAt } from "./groundPaint";
import type { Sky } from "./sky";
import { buildFoamGeometry, buildStreamGeometry, makeFoamMaterial, makeStreamMaterial } from "./stream";
import type { StylePreset } from "./styles";
import { N, aaLine, bumpNormal } from "./tslUtils";
import { routeDistanceNodes, streamEdgeNode, wallDistanceNode } from "./valleyNodes";
import { WEATHER } from "./weather";
import { applyWindSheen } from "./windSheen";
import type { WindField } from "./windField";
import { yardGround } from "./yardPaint";

/** Render height everywhere: the valley's own ground. */
export function groundHeight(x: number, z: number): number {
  return valleyHeight(x, z);
}

function axisLines(lo: number, hi: number, fieldLo: number, fieldHi: number, inner: number, step0: number, growth: number): number[] {
  const out: number[] = [];
  const n = Math.max(1, Math.ceil((fieldHi - fieldLo) / inner));
  for (let i = 0; i <= n; i++) out.push(fieldLo + ((fieldHi - fieldLo) * i) / n);
  let s = step0;
  let x = fieldHi;
  while (x < hi) {
    x += s;
    s *= growth;
    out.push(Math.min(x, hi));
  }
  s = step0;
  x = fieldLo;
  const left: number[] = [];
  while (x > lo) {
    x -= s;
    s *= growth;
    left.push(Math.max(x, lo));
  }
  return [...left.reverse(), ...out];
}

function hash2(ix: number, iz: number): number {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const TG = TERRAIN_GRID;
const GX1 = TG.x0 + (TG.nx - 1) * TG.cell;
const GZ1 = TG.z0 + (TG.nz - 1) * TG.cell;

/** Depth of the skirts hung under the field's border and round the hole it fills. */
const SKIRT = 5;
/** Over how many metres beyond the field the surround's normals go over from the ground's own to those of its coarse faces. */
const SEAM = 15;

export interface TerrainGeometry {
  geometry: THREE.BufferGeometry;
  nx: number;
  nz: number;
  /** Mesh column and row of grid vertex (0, 0). */
  gi0: number;
  gj0: number;
}

/** Normal from heights a small step either side (valleyHeight). */
function analyticNormal(x: number, z: number, out: Float32Array, o: number) {
  const eps = 0.6;
  const hx = valleyHeight(x + eps, z) - valleyHeight(x - eps, z);
  const hz = valleyHeight(x, z + eps) - valleyHeight(x, z - eps);
  const nl = Math.hypot(hx, 2 * eps, hz);
  out[o] = -hx / nl;
  out[o + 1] = (2 * eps) / nl;
  out[o + 2] = -hz / nl;
}

/**
 * The ground in two meshes: the physics grid at 1 m (patched for craters) and
 * a coarse surround with a hole where the grid is. The field hangs a short
 * skirt under its border, so where the coarse edge cannot follow the 1 m
 * border exactly (crags at the grid's edge) no gap opens.
 */
export function buildTerrainGeometry(): { outer: THREE.BufferGeometry; field: TerrainGeometry } {
  const EXT = 2300;
  const cz = MID_Z;
  const xs = axisLines(-EXT, EXT, TG.x0, GX1, 4, 2.4, 1.06);
  // Fine lines across the stream, so its channel and gorges survive in the coarse surround.
  const zs = axisLines(cz - EXT, cz + EXT, TG.z0, GZ1, 4, 2.4, 1.06).filter((z) => Math.abs(z - cz) > 15);
  for (let z = cz - 15; z <= cz + 15; z += 1.5) zs.push(z);
  zs.sort((a, b) => a - b);
  const outer = buildOuter(xs, zs);
  return { outer, field: buildField() };
}

function buildOuter(xs: number[], zs: number[]): THREE.BufferGeometry {
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const nor = new Float32Array(nx * nz * 3);
  const seam = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let x = xs[i];
      let z = zs[j];
      const inGrid = x >= TG.x0 && x <= GX1 && z >= TG.z0 && z <= GZ1;
      if (!inGrid && i > 0 && i < nx - 1 && j > 0 && j < nz - 1) {
        // Jitter outside the grid so faceted shading does not look like a grid; the seam stays put.
        const sx = (xs[i + 1] - xs[i - 1]) * 0.5;
        const sz = (zs[j + 1] - zs[j - 1]) * 0.5;
        if (Math.abs(z - MID_Z) > 16) x += (hash2(i, j) - 0.5) * sx * 0.5;
        z += (hash2(j + 999, i) - 0.5) * sz * 0.5;
      }
      const o = (j * nx + i) * 3;
      pos[o] = x;
      pos[o + 1] = valleyHeight(x, z);
      pos[o + 2] = z;
      seam[j * nx + i] = inGrid ? 1 : 0;
    }
  }
  // Normals from the neighbouring vertices (cheap); along the seam from the heights themselves, as the field does, and for some
  // way beyond it a mixture: a crag must not turn from rock to grass along the line where the fine mesh meets the coarse one.
  const own = new Float32Array(3);
  const P = (i: number, j: number, c: number) => pos[(j * nx + i) * 3 + c];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const o = (j * nx + i) * 3;
      if (seam[j * nx + i]) {
        analyticNormal(pos[o], pos[o + 2], nor, o);
        continue;
      }
      const i0 = Math.max(0, i - 1), i1 = Math.min(nx - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(nz - 1, j + 1);
      const ax = P(i1, j, 0) - P(i0, j, 0), ay = P(i1, j, 1) - P(i0, j, 1), az = P(i1, j, 2) - P(i0, j, 2);
      const bx = P(i, j1, 0) - P(i, j0, 0), by = P(i, j1, 1) - P(i, j0, 1), bz = P(i, j1, 2) - P(i, j0, 2);
      // n = b x a (pointing up for a along +x and b along +z).
      let cx = by * az - bz * ay, cy = bz * ax - bx * az, cz = bx * ay - by * ax;
      const l = Math.hypot(cx, cy, cz) || 1;
      cx /= l;
      cy /= l;
      cz /= l;
      if (cy < 0) {
        cx = -cx;
        cy = -cy;
        cz = -cz;
      }
      const out = Math.max(TG.x0 - pos[o], pos[o] - GX1, TG.z0 - pos[o + 2], pos[o + 2] - GZ1), k = 1 - out / SEAM;
      if (k > 0) {
        analyticNormal(pos[o], pos[o + 2], own, 0);
        cx += (own[0] - cx) * k;
        cy += (own[1] - cy) * k;
        cz += (own[2] - cz) * k;
        const l = Math.hypot(cx, cy, cz);
        cx /= l;
        cy /= l;
        cz /= l;
      }
      nor[o] = cx;
      nor[o + 1] = cy;
      nor[o + 2] = cz;
    }
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
  let k = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      // A hole where the 1 m field mesh is.
      if (xs[i] >= TG.x0 && xs[i + 1] <= GX1 && zs[j] >= TG.z0 && zs[j + 1] <= GZ1) continue;
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      if ((i + j) & 1) {
        idx[k++] = a; idx[k++] = c; idx[k++] = b;
        idx[k++] = b; idx[k++] = c; idx[k++] = d;
      } else {
        idx[k++] = a; idx[k++] = c; idx[k++] = d;
        idx[k++] = a; idx[k++] = d; idx[k++] = b;
      }
    }
  }
  // A skirt round the hole as well: where the coarse edge passes over the field's border, the gap under it would show the bright sky.
  const i0 = xs.findIndex((x) => x >= TG.x0), i1 = xs.length - 1 - [...xs].reverse().findIndex((x) => x <= GX1);
  const j0 = zs.findIndex((z) => z >= TG.z0), j1 = zs.length - 1 - [...zs].reverse().findIndex((z) => z <= GZ1);
  const loop: number[] = [];
  for (let i = i0; i < i1; i++) loop.push(j0 * nx + i);
  for (let j = j0; j < j1; j++) loop.push(j * nx + i1);
  for (let i = i1; i > i0; i--) loop.push(j1 * nx + i);
  for (let j = j1; j > j0; j--) loop.push(j * nx + i0);
  const all = nx * nz + loop.length;
  const pos2 = new Float32Array(all * 3), nor2 = new Float32Array(all * 3), idx2 = new Uint32Array(k + loop.length * 12);
  pos2.set(pos);
  nor2.set(nor);
  idx2.set(idx.subarray(0, k));
  loop.forEach((v, s) => {
    const o = (nx * nz + s) * 3;
    for (let c = 0; c < 3; c++) {
      pos2[o + c] = pos[v * 3 + c] - (c === 1 ? SKIRT : 0);
      nor2[o + c] = nor[v * 3 + c];
    }
    const w = loop[(s + 1) % loop.length], v2 = nx * nz + s, w2 = nx * nz + ((s + 1) % loop.length);
    idx2.set([v, v2, w, w, v2, w2, v, w, v2, w, w2, v2], k + s * 12);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos2, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor2, 3));
  g.setAttribute("aCrater", new THREE.BufferAttribute(new Float32Array(all), 1));
  // L2/L3 ground marks: none on the coarse surround (the field mesh carries them).
  g.setAttribute("aMarks", new THREE.BufferAttribute(new Float32Array(all * 4), 4));
  g.setIndex(new THREE.BufferAttribute(idx2, 1));
  g.computeBoundingSphere();
  return g;
}

/** The field's border vertices in order round the grid (ids into the grid). */
function borderLoop(nx: number, nz: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < nx; i++) out.push(i);
  for (let j = 1; j < nz; j++) out.push(j * nx + nx - 1);
  for (let i = nx - 2; i >= 0; i--) out.push((nz - 1) * nx + i);
  for (let j = nz - 2; j >= 0; j--) out.push(j * nx);
  return out;
}

/** The physics grid's mesh: heights from the shared valley grid, normals from it (the border from the analytic heights, as the surround), and a skirt under the border. */
function buildField(): TerrainGeometry {
  const nx = TG.nx, nz = TG.nz;
  const H = valleyGrid();
  const loop = borderLoop(nx, nz);
  const total = nx * nz + loop.length;
  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const o = (j * nx + i) * 3;
      const x = TG.x0 + i * TG.cell, z = TG.z0 + j * TG.cell;
      pos[o] = x;
      pos[o + 1] = H[j * nx + i];
      pos[o + 2] = z;
      if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) {
        analyticNormal(x, z, nor, o);
      } else {
        const hx = H[j * nx + i + 1] - H[j * nx + i - 1];
        const hz = H[(j + 1) * nx + i] - H[(j - 1) * nx + i];
        const two = 2 * TG.cell;
        const l = Math.hypot(hx, two, hz);
        nor[o] = -hx / l;
        nor[o + 1] = two / l;
        nor[o + 2] = -hz / l;
      }
    }
  }
  // The skirt: a copy of each border vertex a few metres down.
  for (let s = 0; s < loop.length; s++) {
    const v = loop[s], o = (nx * nz + s) * 3;
    pos[o] = pos[v * 3];
    pos[o + 1] = pos[v * 3 + 1] - SKIRT;
    pos[o + 2] = pos[v * 3 + 2];
    nor[o] = nor[v * 3];
    nor[o + 1] = nor[v * 3 + 1];
    nor[o + 2] = nor[v * 3 + 2];
  }
  const idx = new Uint32Array((nx - 1) * (nz - 1) * 6 + loop.length * 12);
  let k = 0;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      if ((i + j) & 1) {
        idx[k++] = a; idx[k++] = c; idx[k++] = b;
        idx[k++] = b; idx[k++] = c; idx[k++] = d;
      } else {
        idx[k++] = a; idx[k++] = c; idx[k++] = d;
        idx[k++] = a; idx[k++] = d; idx[k++] = b;
      }
    }
  }
  for (let s = 0; s < loop.length; s++) {
    const a = loop[s], b = loop[(s + 1) % loop.length];
    const a2 = nx * nz + s, b2 = nx * nz + ((s + 1) % loop.length);
    // Both windings: the skirt is seen from whichever side a gap opens.
    idx[k++] = a; idx[k++] = a2; idx[k++] = b;
    idx[k++] = b; idx[k++] = a2; idx[k++] = b2;
    idx[k++] = a; idx[k++] = b; idx[k++] = a2;
    idx[k++] = b; idx[k++] = b2; idx[k++] = a2;
  }
  const g = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3);
  const na = new THREE.BufferAttribute(nor, 3);
  const ca = new THREE.BufferAttribute(new Float32Array(total), 1);
  pa.setUsage(THREE.DynamicDrawUsage);
  na.setUsage(THREE.DynamicDrawUsage);
  ca.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("position", pa);
  g.setAttribute("normal", na);
  g.setAttribute("aCrater", ca);
  // L2/L3 ground marks: (scorch, dust, trodden, blood) per vertex, written by groundMarks.ts.
  const ma = new THREE.BufferAttribute(new Float32Array(total * 4), 4);
  ma.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute("aMarks", ma);
  g.setIndex(new THREE.BufferAttribute(idx.slice(0, k), 1));
  g.computeBoundingSphere();
  return { geometry: g, nx, nz, gi0: 0, gj0: 0 };
}

/** The ridges round the horizon, one behind the other: how far off each is (m), how high it climbs, and how jagged it is. */
const RIDGES = [
  { away: 2250, high: 250, jag: 0.16 },
  { away: 2880, high: 350, jag: 0.22 },
  { away: 3560, high: 880, jag: 0.32 },
];

/** Three rings of distant hills and mountains, each a plane of its own against the paler one behind it. */
export function buildMountainGeometry(): THREE.BufferGeometry {
  const seg = 260;
  const rng = new Rng(4242).fork("mountains");
  /** Chance round the ring in `n` steps, eased from one to the next. */
  const round = (n: number) => {
    const v = Array.from({ length: n }, () => rng.next());
    return (t: number) => {
      const x = (t - Math.floor(t)) * n, i = Math.floor(x) % n, f = x - Math.floor(x), u = f * f * (3 - 2 * f);
      return v[i] * (1 - u) + v[(i + 1) % n] * u;
    };
  };
  const pos: number[] = [], idx: number[] = [];
  const cz = -DIST / 2;
  for (const r of RIDGES) {
    const broad = round(9), peaks = round(27), teeth = round(83), wander = round(31);
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, a = t * Math.PI * 2;
      const crest = 0.28 + broad(t) * 0.42 + peaks(t) * 0.36 * broad(t + 0.4) + (teeth(t) - 0.5) * r.jag;
      const away = r.away + (wander(t) - 0.5) * 260;
      // Its foot lies under the land's own rim, so there is never a gap; behind its crest it falls away unseen.
      for (const [d, h] of [[-420, 16], [-150, 60 + r.high * crest * 0.62], [0, 60 + r.high * crest], [420, 40]] as const) pos.push(Math.cos(a) * (away + d), h, cz + Math.sin(a) * (away + d));
    }
    for (let i = 0; i < seg; i++) for (let k = 0; k < 3; k++) {
      const o = base + i * 4 + k;
      idx.push(o, o + 4, o + 1, o + 4, o + 5, o + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface TerrainCtx {
  style: StylePreset;
  noise: THREE.Texture;
  sky: Sky;
  /** The game's wind (look round L3): moves a sheen over the grass. */
  wind?: WindField;
}

export function makeTerrainMaterial({ style, noise, sky, wind }: TerrainCtx): THREE.MeshStandardNodeMaterial {
  const G = style.ground;
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-terrain`;
  mat.metalness = 0;
  const wp: N = positionWorld;
  const x: N = wp.x;
  const z: N = wp.z;
  const y: N = wp.y;
  const xz: N = vec2(x, z);
  // The land's own face: what it is made of goes by this, and never by the turf's small relief on it.
  const up: N = normalWorldGeometry;
  // Signed crater depth: positive below the original ground, negative on raised rims.
  const crater: N = varying(attribute("aCrater", "float"), "vCrater");
  const toEye: N = cameraPosition.sub(wp);
  const dist: N = toEye.length();
  const close: N = float(1).sub(smoothstep(6.0, 50.0, dist));

  // Shared lookups: the broad noise, what covers the land here, the strokes it is painted in and the body of its turf.
  const gn = groundNoise(noise, x, z);
  const { big, mid, fine } = gn;
  const cover = coverNodes(xz);
  const turf = turfAt(xz, dist);
  const sward = swardAt(xz, dist);
  const blade: N = turf.blade;
  /** Earth of a colour, with its crumbs, stones and cracks. */
  const soil = (c: N): N => c.mul(turf.earth.mul(1.3).add(0.27));
  const yard = yardGround(style, noise, x, z, turf, mid, fine, soil);
  const steep: N = clamp(float(1).sub(up.y), 0.0, 1.0);
  // Nothing takes root on a crag: the wood's floor ends where it begins.
  const woods: N = cover.wood.mul(float(1).sub(smoothstep(0.16, 0.34, steep)));
  const { edge: streamEdge } = streamEdgeNode(x, z);
  const aboveWater: N = y.sub(STREAM.level);
  const routes = routeDistanceNodes(x, z);
  const dWall: N = wallDistanceNode(x, z);
  // Rock faces are read along the face and up it, not from above: from above every mark would run down it in a streak.
  const face: N = vec2(x.mul(0.8).add(z.mul(0.6)), y.mul(1.5));
  const crag: N = texture(noise, face.div(9.0).add(0.17));
  const cragFine: N = texture(noise, face.div(2.3).add(0.41));
  // How much rock shows: only really steep faces (crags), more where the crag noise says so, its edge ragged with grass;
  // gentler slopes (banks, gorge sides) stay grass and scree.
  const rockMask: N = bladeEdge(smoothstep(0.3, 0.56, steep.add(mid.b.sub(0.5).mul(0.2)).add(crag.r.sub(0.5).mul(0.16))), blade, 0.14);
  // Rock strata: tilted, wavering bands broken up by noise, and blocky joints.
  const strataY: N = y.add(x.mul(0.07)).add(z.mul(-0.05)).add(mid.r.sub(0.5).mul(5.0)).add(crag.g.sub(0.5).mul(1.6));
  const strata: N = smoothstep(0.25, 0.75, sin(strataY.mul(1.7)).mul(0.5).add(0.5).mul(0.6).add(crag.r.mul(0.4)));
  // From afar the joints are lost and the beds are what one sees.
  const cracks: N = float(1).sub(smoothstep(0.0, 0.08, texture(noise, vec2(x.add(z.mul(0.3)), y.mul(1.7)).div(4.0)).b)).mul(float(1).sub(smoothstep(35.0, 110.0, dist).mul(0.88)));

  // Where the grass is worn away, each by its own feet and wheels. The edge of each is a row of blades standing over the earth.
  const edgeNoise: N = mid.g.sub(0.5).mul(1.4).add(fine.r.sub(0.5).mul(0.9));
  const band: N = float(1).sub(smoothstep(0.5, 6.5, dWall.add(mid.r.sub(0.5).mul(5.0)))).mul(smoothstep(-1.6, -0.2, dWall));
  const court: N = float(1).sub(smoothstep(-2.6, -1.2, dWall));
  const wornOut: N = band.mul(0.85).mul(smoothstep(0.25, 0.6, big.g.add(fine.r.mul(0.3))).mul(0.6).add(0.45));
  const wornIn: N = court.mul(float(0.95).sub(smoothstep(0.55, 0.75, mid.g.add(fine.r.mul(0.4))).mul(0.55)));
  const worn: N = bladeEdge(max(wornOut, wornIn), blade);
  const crown: N = float(1).sub(smoothstep(0.12, 0.55, routes.road)).mul(smoothstep(0.38, 0.6, mid.b.mul(0.5).add(fine.g.mul(0.5))));
  const road: N = bladeEdge(float(1).sub(smoothstep(1.9, 3.4, routes.road.add(edgeNoise))).sub(crown.mul(0.55)), blade);
  const pathD: N = min(routes.left, routes.right);
  const pathMid: N = float(1).sub(smoothstep(0.1, 0.5, pathD));
  const path: N = bladeEdge(float(1).sub(smoothstep(1.05, 2.4, pathD.add(edgeNoise.mul(0.8)))).mul(0.95).sub(pathMid.mul(0.45)), blade);
  // The carts' and the sheep's own ways over the meadow and up the hills.
  const way: N = bladeEdge(float(1).sub(smoothstep(0.12, 0.95, cover.way.add(edgeNoise.mul(0.22)))).mul(0.92), blade, 0.2);
  // Mud lies where the ground is low between the castles, and between the tussocks before it covers them.
  const field: N = float(1).sub(smoothstep(30.0, 60.0, abs(x))).mul(smoothstep(-160.0, -125.0, z)).mul(float(1).sub(smoothstep(-25.0, 10.0, z)));
  const mudA: N = smoothstep(0.54, 0.68, big.g.mul(0.5).add(mid.r.mul(0.4)).add(float(0.5).sub(cover.open).mul(0.5)).add(float(0.4).sub(sward.high).mul(0.22))).mul(field);
  const earth: N = max(max(worn, road), max(path, way));
  const lowBank: N = float(1).sub(smoothstep(0.45, 1.05, aboveWater.add(fine.g.sub(0.5).mul(0.3)))).mul(float(1).sub(smoothstep(2.0, 6.0, streamEdge)));
  /** How much of the ground here is standing grass. */
  const grassy: N = float(1).sub(max(max(rockMask, earth), max(lowBank, smoothstep(0.32, 0.42, cover.crop)))).mul(float(1).sub(mudA.mul(0.7))).mul(float(1).sub(smoothstep(0.02, 0.12, crater.abs())));
  // Molehills, and the bare spots where beasts have stood.
  const moles: N = smoothstep(0.66, 0.78, mid.b).mul(smoothstep(0.25, 0.6, cover.bare));
  // Rows on the hill's fields: the plough's furrows, and hay lying as it was raked.
  const plough: N = smoothstep(0.7, 0.8, cover.crop), mown: N = smoothstep(0.32, 0.42, cover.crop).mul(float(1).sub(plough));
  const across: N = x.mul(0.92).add(z.mul(0.39)).add(mid.r.sub(0.5).mul(mix(0.45, 1.6, plough)));
  const rows: N = sin(across.mul(mix(1.5, 3.1, plough))).mul(float(1).sub(smoothstep(0.35, 1.2, fwidth(across).mul(mix(1.5, 3.1, plough)))));

  const colorFn = Fn(() => {
    // Grass, stroke by stroke: darker in the gaps between the tufts, lighter at the tips.
    const c: N = vec3(meadowColor(style, gn, cover, y, turf.dry)).toVar();
    const strokes: N = mix(mix(float(2.2), float(1.5), smoothstep(4.0, 20.0, dist)), float(1.05), smoothstep(20.0, 140.0, dist));
    c.mulAssign(turf.light.sub(0.5).mul(strokes).add(1.02));
    // Tussock by tussock: dark down between them, pale on their tops, no two of a tone. Cropped turf shows less of it than hay.
    const stand: N = mix(float(0.62), float(1.0), cover.hay);
    c.mulAssign(mix(float(1), mix(float(0.6), float(1.24), smoothstep(0.16, 0.66, sward.high)).mul(sward.tone.sub(0.5).mul(0.42).add(1)), stand));
    // Drifts of flowers: dabs of their colour among the tufts, one wash of it from afar.
    {
      const dabs: N = mix(smoothstep(0.64, 0.76, fine.a), smoothstep(0.56, 0.74, mid.a).mul(0.8), smoothstep(24.0, 60.0, dist));
      const spread: N = cover.flowers.mul(mix(dabs, float(0.2), smoothstep(110.0, 260.0, dist))).mul(smoothstep(7.0, 26.0, dist)).mul(float(1).sub(WEATHER.snow));
      c.assign(mix(c, petalColor(style, cover.flower).mul(turf.light.mul(0.5).add(0.6)).mul(WEATHER.grass), spread.mul(cover.flower.lessThan(0.3).select(0.34, 0.5))));
    }
    // A wood's floor: needles, moss and its own shade.
    {
      const floor: N = mix(color(G.grassDark).mul(0.5), color(0x4d3a29).mul(0.62), smoothstep(0.35, 0.75, turf.dry.mul(0.6).add(mid.g.mul(0.5)))).mul(turf.light.mul(0.9).add(0.5));
      c.assign(mix(c, floor.mul(WEATHER.leaf), bladeEdge(woods, blade, 0.2).mul(0.94)));
    }
    // The hill's fields.
    c.assign(mix(c, mix(color(G.grass2).mul(1.15), color(G.straw).mul(1.18), smoothstep(-0.75, 0.55, rows)).mul(WEATHER.grass).mul(turf.light.mul(0.6).add(0.72)), mown));
    c.assign(mix(c, color(G.dirt).mul(0.82).mul(rows.mul(0.26).add(turf.earth.mul(0.7)).add(0.6)), plough));
    c.assign(mix(c, soil(color(G.dirt)).mul(0.86), bladeEdge(moles, blade, 0.16)));
    // Steep ground below the rock line: patches of bare soil and grey scree among the grass.
    {
      const bare: N = smoothstep(0.1, 0.3, steep).mul(smoothstep(0.4, 0.66, mid.g.mul(0.6).add(fine.r.mul(0.4)))).mul(float(1).sub(woods)).mul(float(1).sub(max(plough, mown)));
      const scree: N = soil(mix(mix(color(G.dirt), color(style.rock), 0.4), color(style.rock), smoothstep(0.4, 0.7, crag.b)));
      c.assign(mix(c, scree, bladeEdge(bare.mul(0.8), blade)));
    }
    // Rock on crags and steep slopes: weathered strata, cracks, lichen on the tops, moss low down, and grass in the ledges.
    {
      const rc: N = mix(color(style.rock).mul(0.66), color(G.rockLight).mul(0.86), strata.mul(0.6).add(crag.r.mul(0.3))).toVar();
      rc.mulAssign(cragFine.g.mul(0.5).add(crag.g.mul(0.25)).add(0.62));
      rc.assign(mix(rc, rc.mul(0.42), cracks.mul(0.7)));
      const lichen: N = smoothstep(0.6, 0.8, cragFine.r.mul(0.6).add(mid.g.mul(0.4))).mul(smoothstep(0.3, 0.8, up.y));
      rc.assign(mix(rc, color(G.lichen).mul(0.85), lichen.mul(0.45)));
      const moss: N = smoothstep(6.0, 0.0, y).mul(smoothstep(0.45, 0.7, mid.g.add(crag.r.mul(0.3))));
      rc.assign(mix(rc, color(G.moss), moss.mul(0.6)));
      const ledges: N = smoothstep(0.55, 0.75, crag.b.mul(0.5).add(mid.g.mul(0.5))).mul(smoothstep(0.55, 0.8, up.y));
      rc.assign(mix(rc, color(G.grassDark).mul(1.1), ledges.mul(0.7)));
      c.assign(mix(c, rc, rockMask));
    }

    // Trampled, darker grass around both castles; then the worn earth just outside the walls and in the courtyards.
    const trampled = float(1).sub(smoothstep(4.0, 30.0, dWall.add(mid.g.sub(0.5).mul(12.0))));
    c.assign(mix(c, c.mul(vec3(0.82, 0.76, 0.68)), trampled.mul(0.7)));
    c.assign(mix(c, soil(color(G.dirt)), worn));

    // The centre road: packed earth with wheel ruts and a grassy crown.
    const ruts: N = aaLine(abs(routes.road.sub(0.95).add(fine.r.sub(0.5).mul(0.16))), 0.27).mul(road);
    c.assign(mix(c, soil(color(G.road)), road));
    c.mulAssign(float(1).sub(ruts.mul(0.3)));
    // The flank paths: narrower tracks of worn earth with two faint ruts and grass between.
    const pathRuts: N = aaLine(abs(pathD.sub(0.7)), 0.22).mul(path);
    c.assign(mix(c, soil(color(G.dirt)), path));
    c.mulAssign(float(1).sub(pathRuts.mul(0.26)));
    c.assign(mix(c, soil(mix(color(G.dirt), color(G.road), 0.5)).mul(1.12), way));

    // A churned, muddy battlefield between the castles: mud in the low places and along the routes.
    {
      const mud = bladeEdge(mudA.mul(0.72).add(road.mul(0.42)).add(path.mul(0.3)).add(band.mul(0.5)), blade, 0.16);
      c.assign(mix(c, soil(color(G.mud)), mud.mul(0.85)));
      // Puddles in the mud reflect the sky; on a slope none would stay.
      const puddle = smoothstep(0.6, 0.625, mid.g.mul(0.7).add(fine.r.mul(0.3)).sub(turf.earth.sub(0.5).mul(0.03))).mul(smoothstep(0.6, 0.85, mud)).mul(float(1).sub(smoothstep(0.006, 0.02, steep)));
      const v: N = toEye.div(dist).negate();
      const open: N = sky.skyColor(normalize(vec3(v.x, abs(v.y), v.z)), false);
      // Muddy water: the sky in it is dulled.
      const refl: N = mix(vec3(dot(open, vec3(0.3, 0.6, 0.1))), open, 0.45).mul(vec3(0.74, 0.7, 0.64));
      const fres = pow(float(1).sub(abs(v.y)), 4.0).mul(0.75).add(0.2);
      c.assign(mix(c, mix(color(G.mud).mul(0.45), refl, fres), puddle.mul(0.9)));
    }

    // The stream: gravel shoals and pebbles at the water line, wet dark mud up the banks, and a dark wet lip where the water has just been.
    {
      const bankZone: N = float(1).sub(smoothstep(2.0, 6.0, streamEdge));
      const wet: N = float(1).sub(smoothstep(0.08, 0.9, aboveWater.add(fine.g.sub(0.5).mul(0.3)))).mul(bankZone);
      // Pebbles and stones: worley cells at two sizes (about 0.2 and 0.45 m), dark between them,
      // each lit a little differently; far away just the gravel's average colour.
      const small: N = texture(noise, vec2(x, z).div(2.0)).b;
      const large: N = texture(noise, vec2(z, x).div(4.6).add(0.31)).b;
      const between: N = smoothstep(0.02, 0.12, min(small, large.mul(1.4)));
      const pshade: N = turf.earth.mul(0.7).add(0.62);
      const pebblesNear: N = mix(color(G.gravel).mul(0.42), color(G.gravel).mul(pshade), between);
      const gravel: N = mix(color(G.gravel).mul(0.82), pebblesNear, float(1).sub(smoothstep(12.0, 35.0, dist)));
      // Shoals in patches along the water's edge (on some stretches only), from just under the water to a little above it.
      const shoal: N = smoothstep(0.55, 0.7, mid.r.mul(0.6).add(fine.g.mul(0.25)).add(big.b.mul(0.35)));
      const gravelZone: N = smoothstep(-0.45, -0.1, aboveWater).mul(float(1).sub(smoothstep(0.08, 0.38, aboveWater.sub(shoal.mul(0.15))))).mul(shoal.mul(0.85).add(0.1)).mul(bankZone);
      // The bank above the mud is cut: bare earth in ledges, held by roots.
      const cut: N = smoothstep(0.1, 0.2, steep).mul(smoothstep(0.25, 0.5, aboveWater)).mul(bankZone).mul(smoothstep(0.42, 0.56, mid.g.mul(0.5).add(fine.g.mul(0.5))));
      const roots: N = smoothstep(0.52, 0.6, texture(noise, vec2(x.mul(0.21).add(z.mul(0.09)), y.mul(0.55).add(x.mul(0.05)))).g);
      c.assign(mix(c, soil(color(G.dirt)).mul(sin(y.mul(17).add(fine.r.mul(7))).mul(0.12).add(0.8)).mul(mix(float(1), float(0.55), roots)), bladeEdge(cut.mul(0.9), blade, 0.2)));
      c.assign(mix(c, soil(color(G.wetMud)).mul(1.1), bladeEdge(wet.mul(0.95), blade, 0.18)));
      c.assign(mix(c, gravel, gravelZone.mul(0.9)));
      c.mulAssign(float(1).sub(float(1).sub(smoothstep(0.03, 0.17, aboveWater.add(fine.g.sub(0.5).mul(0.08)))).mul(bankZone).mul(0.45)));
      // Rank grass along the banks, a little greener and darker above the mud.
      const rank: N = smoothstep(0.6, 1.4, aboveWater).mul(float(1).sub(smoothstep(1.4, 4.5, streamEdge))).mul(float(1).sub(rockMask));
      c.assign(mix(c, color(G.grassDark).mul(1.15).mul(WEATHER.grass), rank.mul(0.5)));
    }

    c.assign(yard.over(c));
    // Craters: thrown-up fresh earth around the rim and on the slopes, wet black mud in the hollow.
    const fresh: N = bladeEdge(smoothstep(0.0, 0.14, crater.abs()), blade);
    c.assign(mix(c, soil(color(0x54422f)), fresh));
    const wetC = smoothstep(0.25, 0.9, crater);
    c.assign(mix(c, soil(color(0x1c1814)), wetC.mul(0.9)));
    // L2/L3 ground marks: scorch, a pale dust wash and trodden paths (per vertex, ragged per pixel by the noise).
    const mk: N = varying(attribute("aMarks", "vec4"), "vMarks");
    // (Ragged by the patch, not by the metre of the grid the marks are kept on, and with blades standing in at their edges.)
    const torn = (m: N): N => m.add(fine.r.sub(0.5).mul(0.95).add(mid.g.sub(0.5).mul(0.35)).mul(smoothstep(0.0, 0.3, m)));
    const trod: N = bladeEdge(smoothstep(0.06, 0.62, torn(mk.z)), blade).toVar();
    {
      const grain: N = fine.g.mul(0.3).add(turf.earth.mul(0.7));
      c.assign(mix(c, soil(color(G.mud)).mul(1.05), trod.mul(0.85)));
      const wash: N = smoothstep(0.03, 0.5, mk.y.add(grain.sub(0.5).mul(0.2)));
      c.assign(mix(c, color(0xb5ac99).mul(grain.mul(0.2).add(0.9)), wash.mul(0.6)));
      const char: N = bladeEdge(smoothstep(0.14, 0.72, torn(mk.x)), blade);
      const ash: N = smoothstep(0.58, 0.76, fine.g.mul(0.6).add(mid.r.mul(0.4)));
      const burnt: N = mix(color(0x18130f), color(0x6a655d), ash.mul(0.35)).mul(grain.mul(0.35).add(0.8));
      c.assign(mix(c, burnt, char.mul(0.92)));
      // Phase 5: where men have bled the turf is dark with it, in ragged patches.
      const soaked: N = bladeEdge(smoothstep(0.02, 0.9, mk.w), blade, 0.16).mul(smoothstep(0.03, 0.12, mk.w)).mul(GORE);
      c.assign(mix(c, mix(c.mul(vec3(0.42, 0.16, 0.13)), mix(color(0x2a0503), color(0x560d09), grain), 0.62), soaked.mul(0.88)));
    }
    // L3 wind and clouds: the game's wind runs over the tall grass in pale waves (cropped turf hardly shows it), and a gust's front crosses the land.
    const bank: N = float(1).sub(smoothstep(1.5, 5.0, streamEdge)).mul(float(1).sub(smoothstep(0.3, 1.4, aboveWater)));
    if (wind) c.assign(applyWindSheen(c, noise, wind, xz, dist, grassy.mul(float(1).sub(woods)).mul(cover.hay.mul(0.75).add(0.25)).mul(smoothstep(0.1, 0.55, sward.high).mul(0.7).add(0.3))));
    // The nap of the grass: seen along the ground its tips shine, and against a low sun they are lit through.
    {
      const v: N = toEye.div(dist);
      const along: N = pow(float(1).sub(max(dot(up, v), 0)), 3.0);
      const against: N = pow(max(dot(v.negate(), sky.sunDir), 0), 3.0);
      const nap: N = grassy.mul(float(1).sub(woods)).mul(smoothstep(0.2, 0.75, sward.high)).mul(float(1).sub(WEATHER.snow)).mul(float(1).sub(WEATHER.wet.mul(0.4)));
      c.mulAssign(mix(vec3(1), vec3(1.22, 1.16, 0.98), along.mul(nap)));
      c.mulAssign(mix(vec3(1), vec3(1.55, 1.45, 0.82), against.mul(nap)));
    }
    // Snow: deep and blue in the hollows and in the lee of the tussocks, thin on their tops where straw comes through, worn to
    // slush where feet and wheels go, blown into a drift along the castles' walls.
    If(WEATHER.snow.greaterThan(0.001), () => {
      const lie: N = smoothstep(0.42, 0.7, up.y.add(fine.g.sub(0.5).mul(0.4)).add(mid.r.sub(0.5).mul(0.3)));
      const thin: N = smoothstep(0.58, 0.86, sward.high.mul(0.72).add(cover.open.mul(0.4)).add(cover.hay.mul(0.16))).mul(0.66);
      const feet: N = max(max(road.mul(0.62), path.mul(0.5)), max(trod.mul(0.85), max(way.mul(0.4), max(worn.mul(0.42), ruts))));
      const slush: N = bladeEdge(feet, turf.earth, 0.3).mul(0.7);
      const edge: N = float(1).sub(smoothstep(0.04, 0.4, aboveWater.add(fine.g.sub(0.5).mul(0.24)))).mul(bank);
      const drift: N = smoothstep(-0.2, 0.3, dWall).mul(float(1).sub(smoothstep(0.7, 2.4, dWall.add(mid.g.sub(0.5).mul(2.6)))));
      const deep: N = smoothstep(0.25, 0.75, cover.open.mul(0.7).add(sward.high.mul(0.5)));
      const snow: N = mix(vec3(0.6, 0.72, 0.95), vec3(0.93, 0.945, 0.97), deep).mul(turf.light.mul(0.1).add(0.95)).toVar();
      // Under the trees it lies grey, with needles on it.
      snow.assign(mix(snow, vec3(0.46, 0.52, 0.6), woods.mul(0.6)));
      // A crystal here and there throws the light back as one walks past it: small ones at your feet, a few that carry across the field.
      const v: N = toEye.div(dist);
      const spark = (size: number, rare: number, seen: N): N => {
        const cell: N = floor(xz.mul(size).add(8192)), own: N = hash(cell.x.add(cell.y.mul(331)));
        const turn: N = fract(own.mul(91.7).add(dot(v, vec3(3.1, 5.3, 4.1))));
        return step(rare, own).mul(smoothstep(0.86, 0.98, turn)).mul(float(1).sub(smoothstep(0.1, 0.42, fract(xz.mul(size)).sub(0.5).length()))).mul(seen);
      };
      const glint: N = max(spark(26, 0.955, float(1).sub(smoothstep(9, 30, dist))), spark(5.5, 0.975, smoothstep(12, 34, dist).mul(float(1).sub(smoothstep(70, 150, dist)))));
      snow.mulAssign(glint.mul(2.6).add(1));
      const laid: N = max(lie.mul(float(1).sub(max(thin.mul(float(1).sub(woods)), max(slush, edge)))), drift.mul(0.94));
      c.assign(mix(c, snow, laid.mul(float(1).sub(smoothstep(0.1, 0.4, crater.abs()).mul(0.8))).mul(WEATHER.snow)));
    });
    return c;
  });
  mat.colorNode = colorFn();
  // L3 wind and clouds: the clouds' shade drifts over the ground.
  applyCloudShadow(mat, { snow: false });
  // Wet mud and the banks are shinier, rock and straw rougher, crater bottoms the shiniest.
  {
    const bankWet: N = float(1).sub(smoothstep(0.05, 0.8, aboveWater)).mul(float(1).sub(smoothstep(2.0, 6.0, streamEdge)));
    const wetC: N = smoothstep(0.25, 0.9, crater);
    const base: N = mix(float(G.roughness), float(0.6), smoothstep(0.5, 0.65, big.g).mul(0.4).mul(mudA));
    mat.roughnessNode = mix(mix(base, float(0.36), bankWet.mul(0.85)), float(0.38), wetC);
  }
  // The castles' walls keep half the sky off the ground at their feet, inside and out: they stand on it and not over it.
  mat.aoNode = smoothstep(0.0, 11.0, abs(dWall)).mul(0.45).add(0.55);
  // Relief. The turf leans the way its tussocks do, more in hay than where it is cropped, hardly at all where it is worn or
  // under snow; the fields have their rows, the road its two ruts. On top of that the strata and cracks of the rock, and a
  // fine grain close up.
  {
    const body: N = grassy.mul(mix(float(0.27), float(0.48), cover.hay)).mul(smoothstep(12.0, 60.0, dist).mul(0.3).add(0.7)).mul(float(1).sub(WEATHER.snow.mul(0.45))).add(earth.mul(0.1));
    const sunk: N = routes.road.sub(0.95).add(fine.r.sub(0.5).mul(0.16)).div(0.26);
    const lean: N = sward.slope.mul(body).add(vec2(0.92, 0.39).mul(cos(across.mul(mix(1.5, 3.1, plough))).mul(plough.mul(0.5).add(mown.mul(0.1))).mul(float(1).sub(smoothstep(60.0, 260.0, dist).mul(0.6))))).add(vec2(sunk.mul(exp(sunk.mul(sunk).negate())).mul(0.28).mul(sign(routes.beside)).mul(road), 0));
    const turned: N = transformNormalToView(normalize(up.sub(vec3(lean.x, 0, lean.y)))) as N;
    const h: N = rockMask.mul(strata.mul(0.6).sub(cracks.mul(0.8)).add(cragFine.g.mul(0.35))).add(moles.mul(0.5)).add(blade.mul(grassy.mul(0.34).add(0.1)).add(turf.earth.mul(0.2)).mul(close)).add(yard.high.mul(0.12));
    mat.normalNode = bumpNormal(h, float(0.35).mul(float(1).sub(smoothstep(30.0, 120.0, dist))), turned);
  }
  return mat;
}

export function makeMountainMaterial(style: StylePreset, sky: Sky): THREE.MeshStandardNodeMaterial {
  // A painted backdrop: lit a little by the sun, then mostly dissolved into
  // the aerial haze (bluish) and, further out, the sky's horizon colour.
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-mountains`;
  mat.roughness = 1;
  mat.metalness = 0;
  mat.fog = false;
  const wp: N = positionWorld;
  const y: N = wp.y;
  const top = 0x6a7072;
  const snow = smoothstep(500.0, 660.0, y).mul(0.4);
  const toFrag: N = wp.sub(cameraPosition);
  const dist: N = toFrag.length();
  const dir: N = normalize(vec3(toFrag.x, max(toFrag.y, 0.0).mul(0.2).add(dist.mul(0.012)), toFrag.z));
  // In rain the clear sky behind them is shut by cloud: they take none of its colour, and lie in the cloud's shade.
  const shut: N = float(1).sub(WEATHER.wet);
  const haze: N = mix(sky.hazeColor(dir), sky.skyColor(dir, false), smoothstep(2600.0, 3700.0, dist).mul(0.6).add(0.2).mul(shut)).mul(shut.mul(0.45).add(0.55));
  // Each ridge is a step paler than the one before it, and its foot is lost in the haze between them.
  const k: N = clamp(float(style.mountainHaze).sub(0.12).add(smoothstep(2100.0, 3700.0, dist).mul(0.2)).add(float(1).sub(smoothstep(40.0, 330.0, y)).mul(0.12)), 0.0, 0.95);
  // So far off one step of the depth map is wider than a pixel, and the shade in corners (post.ts) would draw every step as a
  // line across a slope. It is told that all of this faces the eye, where a step casts none.
  (mat as THREE.Material & { mrtNode: N }).mrtNode = mrt({ output, normal: vec4(0.5, 0.5, 1, 1) });
  mat.emissiveNode = haze.mul(k);
  mat.colorNode = mix(color(style.mountain), color(top), snow).mul(float(1).sub(k)).mul(shut.mul(0.6).add(0.4));
  return mat;
}

export class Terrain {
  /** The coarse surround (valley sides, hills, gorges), with a hole over the physics grid. */
  readonly ground: THREE.Mesh;
  /** The physics grid at 1 m: crater patches land here. */
  readonly field: THREE.Mesh;
  readonly mountains: THREE.Mesh;
  /** The stream's water, with the foam round what stands in it. */
  readonly water: THREE.Mesh;
  private readonly foam: THREE.Mesh;
  private noise: THREE.Texture;
  private sky: Sky;
  private time: N;
  private wind?: WindField;
  private built = false;
  private nx: number;
  private gi0: number;
  private gj0: number;
  private pos: THREE.BufferAttribute;
  private nor: THREE.BufferAttribute;
  private crater: THREE.BufferAttribute;
  /** L2/L3: the field's per-vertex ground marks (scorch, dust, trodden, blood), shared with groundMarks.ts. */
  readonly marks: THREE.BufferAttribute;
  /** Current heights of the physics grid (render copy), and the original ones. */
  readonly heights = new Float32Array(TG.nx * TG.nz);
  private base = new Float32Array(TG.nx * TG.nz);
  private rowMin = Infinity;
  private rowMax = -Infinity;

  constructor(noise: THREE.Texture, sky: Sky, time: N, wind?: WindField) {
    this.wind = wind;
    this.noise = noise;
    this.sky = sky;
    this.time = time;
    const geos = buildTerrainGeometry();
    const tg = geos.field;
    this.nx = tg.nx;
    this.gi0 = tg.gi0;
    this.gj0 = tg.gj0;
    this.ground = new THREE.Mesh(geos.outer);
    this.ground.name = "terrain";
    this.ground.receiveShadow = true;
    this.field = new THREE.Mesh(tg.geometry);
    this.field.name = "terrain-field";
    this.field.receiveShadow = true;
    this.pos = tg.geometry.attributes.position as THREE.BufferAttribute;
    this.nor = tg.geometry.attributes.normal as THREE.BufferAttribute;
    this.crater = tg.geometry.attributes.aCrater as THREE.BufferAttribute;
    this.marks = tg.geometry.attributes.aMarks as THREE.BufferAttribute;
    const H = valleyGrid();
    this.heights.set(H);
    this.base.set(H);
    this.mountains = new THREE.Mesh(buildMountainGeometry());
    this.mountains.name = "mountains";
    this.mountains.frustumCulled = false;
    this.water = new THREE.Mesh(buildStreamGeometry());
    this.water.name = "stream";
    this.water.receiveShadow = true;
    this.foam = new THREE.Mesh(buildFoamGeometry());
    this.foam.name = "stream-foam";
    this.foam.receiveShadow = true;
    this.water.add(this.foam);
  }

  setStyle(style: StylePreset) {
    if (this.built) return;
    this.built = true;
    this.ground.material = makeTerrainMaterial({ style, noise: this.noise, sky: this.sky, wind: this.wind });
    this.field.material = this.ground.material;
    this.mountains.material = makeMountainMaterial(style, this.sky);
    this.water.material = makeStreamMaterial(style, this.sky, this.noise, this.time);
    this.foam.material = makeFoamMaterial(this.noise, this.time);
  }

  /** Write sim height patches into the mesh (positions, normals, crater shading). */
  applyPatches(patches: TerrainPatch[]) {
    for (const pt of patches) {
      const i0 = Math.max(0, pt.i0), j0 = Math.max(0, pt.j0);
      const i1 = Math.min(TG.nx - 1, pt.i0 + pt.ni - 1), j1 = Math.min(TG.nz - 1, pt.j0 + pt.nj - 1);
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const h = pt.h[(j - pt.j0) * pt.ni + (i - pt.i0)];
          if (Number.isFinite(h)) this.heights[j * TG.nx + i] = h;
        }
      }
      if (i1 >= i0 && j1 >= j0) this.refresh(i0, j0, i1, j1);
    }
  }

  /** Back to the original ground everywhere in the grid. */
  resetHeights() {
    this.heights.set(this.base);
    this.refresh(0, 0, TG.nx - 1, TG.nz - 1);
  }

  /** Keyframe (S3): the cells whose height is not the original, as their grid index and height. */
  captureHeights(): { idx: Int32Array; h: Float32Array } {
    const H = this.heights, B = this.base;
    let n = 0;
    for (let k = 0; k < H.length; k++) if (H[k] !== B[k]) n++;
    const idx = new Int32Array(n), h = new Float32Array(n);
    let m = 0;
    for (let k = 0; k < H.length; k++) {
      if (H[k] === B[k]) continue;
      idx[m] = k;
      h[m] = H[k];
      m++;
    }
    return { idx, h };
  }

  /** Keyframe (S3): the original ground, then the captured cells; normals and crater shading as applyPatches makes them. */
  restoreHeights(idx: Int32Array, h: Float32Array) {
    this.heights.set(this.base);
    for (let m = 0; m < idx.length; m++) this.heights[idx[m]] = h[m];
    this.refresh(0, 0, TG.nx - 1, TG.nz - 1);
  }

  private refresh(i0: number, j0: number, i1: number, j1: number) {
    const p = this.pos.array as Float32Array;
    const nrm = this.nor.array as Float32Array;
    const cr = this.crater.array as Float32Array;
    const H = this.heights;
    const nx = TG.nx;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const v = (j + this.gj0) * this.nx + i + this.gi0;
        const k = j * nx + i;
        p[v * 3 + 1] = H[k];
        cr[v] = this.base[k] - H[k];
      }
    }
    // Normals one vertex beyond the patch too (central differences on the grid); the border keeps its own.
    const a0 = Math.max(1, i0 - 1), a1 = Math.min(nx - 2, i1 + 1);
    const b0 = Math.max(1, j0 - 1), b1 = Math.min(TG.nz - 2, j1 + 1);
    for (let j = b0; j <= b1; j++) {
      for (let i = a0; i <= a1; i++) {
        const v = (j + this.gj0) * this.nx + i + this.gi0;
        const hx = H[j * nx + i + 1] - H[j * nx + i - 1];
        const hz = H[(j + 1) * nx + i] - H[(j - 1) * nx + i];
        const two = 2 * TG.cell;
        const l = Math.hypot(hx, two, hz);
        nrm[v * 3] = -hx / l;
        nrm[v * 3 + 1] = two / l;
        nrm[v * 3 + 2] = -hz / l;
      }
    }
    this.rowMin = Math.min(this.rowMin, Math.max(0, j0 - 1) + this.gj0);
    this.rowMax = Math.max(this.rowMax, Math.min(TG.nz - 1, j1 + 1) + this.gj0);
  }

  /** Push changed rows to the GPU (once per frame). */
  flush() {
    if (this.rowMin > this.rowMax) return;
    const start = this.rowMin * this.nx;
    const count = (this.rowMax - this.rowMin + 1) * this.nx;
    for (const [attr, n] of [[this.pos, 3], [this.nor, 3], [this.crater, 1]] as const) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(start * n, count * n);
      attr.needsUpdate = true;
    }
    this.rowMin = Infinity;
    this.rowMax = -Infinity;
  }

  /** L2/L3: upload the ground marks of grid rows j0..j1 (the field mesh's vertices run row by row from the grid's). */
  flushMarks(j0: number, j1: number) {
    this.marks.clearUpdateRanges();
    this.marks.addUpdateRange(j0 * this.nx * 4, (j1 - j0 + 1) * this.nx * 4);
    this.marks.needsUpdate = true;
  }

  /** Render ground height: the patched grid inside it (bilinear), the valley outside. */
  heightAt(x: number, z: number): number {
    const fx = (x - TG.x0) / TG.cell, fz = (z - TG.z0) / TG.cell;
    if (fx < 0 || fz < 0 || fx > TG.nx - 1 || fz > TG.nz - 1) return groundHeight(x, z);
    const i = Math.min(TG.nx - 2, Math.floor(fx)), j = Math.min(TG.nz - 2, Math.floor(fz));
    const u = fx - i, v = fz - j;
    const H = this.heights, n = TG.nx;
    const a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i], d = H[(j + 1) * n + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  /** The share of its grass still standing at (x, z): none in a crater, on its rim or where fire has been, less where men have walked (0..1). */
  grassLeft(x: number, z: number): number {
    const i = Math.round((x - TG.x0) / TG.cell), j = Math.round((z - TG.z0) / TG.cell);
    if (i < 0 || j < 0 || i >= TG.nx || j >= TG.nz) return 1;
    const k = j * TG.nx + i;
    const dug = this.base[k] - this.heights[k];
    if (dug > 0.04 || dug < -0.1) return 0;
    const m = this.marks.array as Float32Array;
    const v = ((j + this.gj0) * this.nx + i + this.gi0) * 4;
    const burnt = Math.min(1, Math.max(0, (m[v] - 0.08) / 0.3)), trod = Math.min(1, Math.max(0, (m[v + 2] - 0.06) / 0.5));
    return (1 - burnt) * (1 - 0.8 * trod);
  }

  dispose() {
    this.ground.geometry.dispose();
    this.field.geometry.dispose();
    this.mountains.geometry.dispose();
    this.water.geometry.dispose();
    this.foam.geometry.dispose();
    for (const m of [this.ground, this.mountains, this.water, this.foam]) (m.material as THREE.Material).dispose();
  }
}
