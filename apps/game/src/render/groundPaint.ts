// What the valley's ground is painted with, shared by the ground itself
// (terrain.ts) and everything that grows on it (meadow.ts, grass.ts), so a
// tuft of grass has the colour of the field it stands in.
//
// The turf sheet (turfSheet) is laid at three sizes that hand over to each
// other with distance: blades at your feet, dabs of the brush across a field,
// broad strokes on a hillside. Its blades also give every edge between grass
// and earth its outline (bladeEdge), so a road is worn into the grass and not
// airbrushed over it.

import * as THREE from "three/webgpu";
import { clamp, color, float, mix, smoothstep, texture, vec2, vec3 } from "three/tsl";
import type { StylePreset } from "./styles";
import type { N } from "./tslUtils";
import { TURF_SIZE, turfSheet } from "./turfSheet";
import { WEATHER } from "./weather";

let turfTex: THREE.DataTexture | null = null;

export function turfTexture(): THREE.DataTexture {
  if (turfTex) return turfTex;
  const t = new THREE.DataTexture(turfSheet(), TURF_SIZE, TURF_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = "turf-sheet";
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  turfTex = t;
  return t;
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
 * The colour of what grows at a point, with the season's tint: two greens in big patches, darker clumps, rough pasture and
 * damp meadow, straw in drifts, heath on the valley sides, sunnier hilltops. `dry` leans it to straw stroke by stroke (0.5: even).
 */
export function meadowColor(style: StylePreset, n: GroundNoise, y: N, dry: N = float(0.5)): { color: N; dryness: N } {
  const G = style.ground;
  const { big, mid, patch, fine } = n;
  let c: N = mix(color(G.grass), color(G.grass2), smoothstep(0.32, 0.7, big.r));
  c = mix(c, color(G.grassDark), smoothstep(0.48, 0.75, mid.g).mul(0.6));
  // Fields of a different cast: rough pasture, yellower; damp meadow, bluer.
  const pasture: N = smoothstep(0.5, 0.66, patch.b.add(big.g.mul(0.3)).sub(0.12));
  c = mix(c, c.mul(vec3(1.2, 1.09, 0.78)), pasture.mul(0.85));
  const damp: N = smoothstep(0.52, 0.7, mid.b.mul(0.5).add(big.b.mul(0.5)));
  c = mix(c, c.mul(vec3(0.8, 0.92, 0.86)), damp.mul(0.75));
  // Broad light and dark swathes.
  c = c.mul(big.r.sub(0.5).mul(0.22).add(1.0));
  // Dry straw in drifts, more on the higher ground and the ridge tops, tuft by tuft.
  const dryness: N = smoothstep(0.5, 0.72, patch.r.add(smoothstep(1.5, 9.0, y).mul(0.14)).add(fine.r.sub(0.5).mul(0.14)).add(dry.sub(0.5).mul(0.34)));
  c = mix(c, color(G.straw), dryness.mul(0.72));
  // Heath on the valley sides: muted purple among the grass.
  const heath: N = smoothstep(3.0, 12.0, y).mul(smoothstep(0.45, 0.65, mid.r.add(patch.g.mul(0.3)).sub(0.15).add(dry.sub(0.5).mul(0.2))));
  c = mix(c, color(G.heath).mul(0.92), heath.mul(0.55));
  c = mix(c, color(G.hill), smoothstep(6.0, 40.0, y).mul(0.4));
  c = c.mul(mix(float(0.88), float(1.0), smoothstep(-0.6, 0.6, y.add(big.g.sub(0.5)))));
  return { color: c.mul(WEATHER.grass), dryness };
}
