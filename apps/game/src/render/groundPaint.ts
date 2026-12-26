// What the valley's ground is painted with, shared by the ground itself
// (terrain.ts) and everything that grows on it (meadow.ts, grass.ts), so a
// tuft of grass has the colour of the field it stands in.
//
// The turf sheet (turfSheet) is laid at three sizes that hand over to each
// other with distance: blades at your feet, dabs of the brush across a field,
// broad strokes on a hillside. Its blades also give every edge between grass
// and earth its outline (bladeEdge), so a road is worn into the grass and not
// airbrushed over it. The sward sheet (swardSheet) gives the turf its body: a
// lit side and a shaded side to every tussock. The cover maps (landCover) say
// what grows where.

import * as THREE from "three/webgpu";
import { clamp, color, float, mix, smoothstep, step, texture, vec2, vec3 } from "three/tsl";
import { MID_Z } from "@keepfall/content";
import { COVER_CELL, COVER_REACH, COVER_SIZE, WAY_REACH, landCover } from "./landCover";
import type { StylePreset } from "./styles";
import { SWARD_SIZE, swardSheet } from "./swardSheet";
import type { N } from "./tslUtils";
import { TURF_SIZE, turfSheet } from "./turfSheet";
import { WEATHER } from "./weather";

let turfTex: THREE.DataTexture | null = null;
let swardTex: THREE.DataTexture | null = null;
let coverTex: THREE.DataTexture | null = null;

/** A sheet of strokes that repeats over the land. `sharp`: how many times it is read along the line of sight where the ground is seen at its flattest. */
function sheetTexture(name: string, data: Uint8Array, size: number, sharp: number): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = name;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = sharp;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

const turfTexture = () => (turfTex ??= sheetTexture("turf-sheet", turfSheet(), TURF_SIZE, 8));
const swardTexture = () => (swardTex ??= sheetTexture("sward-sheet", swardSheet(), SWARD_SIZE, 4));

/** The two cover maps side by side. */
function coverTexture(): THREE.DataTexture {
  if (coverTex) return coverTex;
  const { land, lot } = landCover(), n = COVER_SIZE, data = new Uint8Array(n * n * 8);
  for (let j = 0; j < n; j++) {
    data.set(land.subarray(j * n * 4, (j + 1) * n * 4), j * n * 8);
    data.set(lot.subarray(j * n * 4, (j + 1) * n * 4), j * n * 8 + n * 4);
  }
  const t = new THREE.DataTexture(data, n * 2, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = "land-cover";
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  coverTex = t;
  return t;
}

/** What the cover maps say of a point (landCover's Cover, as nodes); `way`: metres from the middle of the nearest way. */
export interface CoverNodes {
  hay: N;
  wood: N;
  open: N;
  way: N;
  flowers: N;
  flower: N;
  crop: N;
  bare: N;
}

export function coverNodes(xz: N): CoverNodes {
  const t = coverTexture(), edge = 0.5 / COVER_SIZE;
  const uv: N = clamp(vec2(xz.x.add(COVER_REACH), xz.y.sub(MID_Z).add(COVER_REACH)).div(COVER_SIZE * COVER_CELL), edge, 1 - edge);
  const land: N = texture(t, vec2(uv.x.mul(0.5), uv.y)).level(float(0)).toVar(), lot: N = texture(t, vec2(uv.x.mul(0.5).add(0.5), uv.y)).level(float(0)).toVar();
  return { hay: land.r, wood: land.g, open: land.b, way: float(1).sub(land.a).mul(WAY_REACH), flowers: lot.r, flower: lot.g, crop: lot.b, bare: lot.a };
}

/** A flower's colour by its own number (0..1): white, yellow, purple, and a few red. */
export function petalColor(style: StylePreset, n: N): N {
  const G = style.ground;
  return mix(mix(color(G.flowerA), color(G.flowerB), step(0.3, n)), mix(color(G.flowerC), color(G.flowerD), step(0.82, n)), step(0.56, n));
}

/**
 * How the turf stands at a point: which way it leans (its slope along x and z, about -1..1), how high it stands
 * (0 between the tussocks), how light this tussock is. At your feet it is nearly even: there the blades themselves are drawn.
 */
export interface Sward {
  slope: N;
  high: N;
  tone: N;
}

/** How large the sward sheet is laid (m across): for the field before you, and for the hillsides. The second is turned. */
const SWARD_TILE = [13.7, 57] as const;
const SWARD_COS = 0.68, SWARD_SIN = 0.733;

/** The turf's body at world xz, `dist` metres from the camera. */
export function swardAt(xz: N, dist: N): Sward {
  const t = swardTexture();
  const a: N = texture(t, xz.div(SWARD_TILE[0])).toVar();
  const b: N = texture(t, vec2(xz.x.mul(SWARD_COS).sub(xz.y.mul(SWARD_SIN)), xz.x.mul(SWARD_SIN).add(xz.y.mul(SWARD_COS))).div(SWARD_TILE[1])).toVar();
  const far: N = smoothstep(26, 120, dist).mul(0.72).add(0.28);
  const sa: N = a.xy.sub(0.5).mul(2), sb: N = b.xy.sub(0.5).mul(2);
  // The turned sheet's lean, turned back.
  const back: N = vec2(sb.x.mul(SWARD_COS).add(sb.y.mul(SWARD_SIN)), sb.y.mul(SWARD_COS).sub(sb.x.mul(SWARD_SIN)));
  const near: N = smoothstep(4, 24, dist).mul(0.78).add(0.22);
  const mid: N = near.mul(float(1).sub(smoothstep(90, 230, dist).mul(0.8)));
  return { slope: sa.mul(mid).add(back.mul(far.mul(near))), high: mix(float(0.42), mix(a.b, b.b, far.mul(0.55)), near), tone: mix(float(0.5), mix(a.a, b.a, far.mul(0.6)), near) };
}

/** The strokes at a point: how light, how dry, how light the earth is there, how high the grass stands (0..1 each). */
export interface Turf {
  light: N;
  dry: N;
  earth: N;
  blade: N;
}

/** How large the sheet is laid (m across), and how it is turned each time so no two sizes line up. */
const TILE = [4.4, 15, 58] as const;
const COS = [1, 0.79, 0.42] as const;
const SIN = [0, 0.613, 0.907] as const;

/** The strokes at world xz, `dist` metres from the camera. */
export function turfAt(xz: N, dist: N): Turf {
  const t = turfTexture();
  const lay = (i: number): N => texture(t, vec2(xz.x.mul(COS[i]).sub(xz.y.mul(SIN[i])), xz.x.mul(SIN[i]).add(xz.y.mul(COS[i]))).div(TILE[i]));
  const near: N = float(1).sub(smoothstep(9, 42, dist));
  const mid: N = smoothstep(6, 30, dist).mul(float(1).sub(smoothstep(70, 210, dist)));
  const far: N = smoothstep(50, 170, dist);
  const s: N = lay(0).mul(near).add(lay(1).mul(mid)).add(lay(2).mul(far)).div(near.add(mid).add(far)).toVar();
  return { light: s.r, dry: s.g, earth: s.b, blade: s.a };
}

/** A mask from grass (0) to earth (1) given the outline of grass: near its middle, blades stand over the earth and earth shows in the gaps. */
export function bladeEdge(mask: N, blade: N, soft = 0.09): N {
  return smoothstep(0.5 - soft, 0.5 + soft, clamp(mask, 0, 1).mul(1.24).sub(0.12).sub(blade.sub(0.5).mul(0.86)));
}

/** Broad reads of the noise that everything on the ground shares. */
export interface GroundNoise {
  big: N;
  mid: N;
  patch: N;
  fine: N;
}

/** Read them at world xz. `level`: a fixed mip level (the vertex stage has no derivatives). */
export function groundNoise(noise: THREE.Texture, x: N, z: N, level?: number): GroundNoise {
  const read = (uv: N): N => (level === undefined ? texture(noise, uv) : texture(noise, uv).level(float(level)));
  return {
    big: read(vec2(x, z).div(180.0)),
    mid: read(vec2(x, z).div(41.0).add(0.37)),
    patch: read(vec2(z, x).div(67.0).add(0.21)),
    fine: read(vec2(x, z).div(7.3).add(0.71)),
  };
}

/**
 * The colour of what grows at a point, with the season's tint: two greens in big patches, darker clumps, rough pasture;
 * rank and blue in the hollows, dry and pale on the crests; hay where the cover has it, heath on the valley sides, sunnier
 * hilltops. `dry` leans it to straw stroke by stroke (0.5: even).
 */
export function meadowColor(style: StylePreset, n: GroundNoise, cover: CoverNodes, y: N, dry: N = float(0.5)): N {
  const G = style.ground;
  const { big, mid, patch, fine } = n;
  let c: N = mix(color(G.grass), color(G.grass2), smoothstep(0.32, 0.7, big.r));
  c = mix(c, color(G.grassDark), smoothstep(0.5, 0.75, mid.g).mul(0.5));
  // Rough pasture, yellower, in big fields.
  const pasture: N = smoothstep(0.5, 0.66, patch.b.add(big.g.mul(0.3)).sub(0.12));
  c = mix(c, c.mul(vec3(1.2, 1.09, 0.78)), pasture.mul(0.8));
  // What lies low is damp and rank, what stands high is dry: the lie of the land is read from its colour before any shade.
  c = c.mul(mix(vec3(0.62, 0.8, 0.74), vec3(1.0), smoothstep(0.2, 0.5, cover.open)));
  c = mix(c, c.mul(vec3(1.3, 1.16, 0.84)), smoothstep(0.52, 0.86, cover.open).mul(0.8));
  // Tall grass gone to hay, tuft by tuft, and a little straw in all of it.
  const hay: N = smoothstep(0.3, 0.72, cover.hay.mul(0.86).add(patch.r.mul(0.22)).add(smoothstep(2.0, 12.0, y).mul(0.1)).add(fine.r.sub(0.5).mul(0.2)).add(dry.sub(0.5).mul(0.5)));
  c = mix(c, color(G.straw).mul(1.06), hay.mul(0.78));
  // Heath on the valley sides: muted purple among the grass.
  const heath: N = smoothstep(3.0, 12.0, y).mul(smoothstep(0.45, 0.65, mid.r.add(patch.g.mul(0.3)).sub(0.15).add(dry.sub(0.5).mul(0.2))));
  c = mix(c, color(G.heath).mul(0.92), heath.mul(0.55));
  c = mix(c, color(G.hill), smoothstep(6.0, 40.0, y).mul(0.4));
  return c.mul(WEATHER.grass);
}
