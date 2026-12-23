// One billow of smoke, dust or fire on a camera-facing square (puffSheet.ts),
// for every material that draws them: bursts, impact dust, splashes, haze.

import * as THREE from "three/webgpu";
import { clamp, dot, float, floor, max, mix, smoothstep, sqrt, texture, vec2, vec3 } from "three/tsl";
import { PUFF_CELL, PUFF_GRID, puffSheet } from "./puffSheet";
import type { N } from "./tslUtils";

let sheet: THREE.DataTexture | null = null;

function puffTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  const t = new THREE.DataTexture(puffSheet(), PUFF_CELL * PUFF_GRID, PUFF_CELL * PUFF_GRID, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = "puff-sheet";
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  sheet = t;
  return t;
}

export interface Billow {
  /** Which way its surface faces, in view space. */
  normal: N;
  /** How much light reaches it (0 in a crease, about 0.6 on open slopes, 1 on a bulge). */
  light: N;
  /** How solid it is here (0..1). */
  body: N;
}

/**
 * The billow at a square's own coordinates (`uv`, -1..1 each way). `seed` (0..1) picks which of the sheet's, `turn` is the
 * square's turn in the picture as (cos, sin), `worn` (0..1) how far it has been eaten away.
 */
export function billow(uv: N, seed: N, turn: N, worn: N): Billow {
  const k: N = floor(clamp(seed, 0, 0.999).mul(PUFF_GRID * PUFF_GRID));
  const cell: N = vec2(k.mod(PUFF_GRID), floor(k.div(PUFF_GRID)));
  const s: N = texture(puffTexture(), clamp(uv, -1, 1).mul(0.49).add(0.5).add(cell).div(PUFF_GRID));
  const x: N = s.r.mul(2).sub(1), y: N = s.g.mul(2).sub(1);
  const normal: N = vec3(x.mul(turn.x).sub(y.mul(turn.y)), x.mul(turn.y).add(y.mul(turn.x)), sqrt(max(float(1).sub(x.mul(x)).sub(y.mul(y)), 0)));
  const cut: N = worn.mul(0.84).add(0.02);
  return { normal, light: s.b, body: smoothstep(cut, cut.add(0.34), s.a) };
}

/** Sunlight on a billow: 0 in its shade to about 1 on what faces the sun, creases dark. `sun`: towards the sun in view space. */
export function billowLight(b: Billow, sun: N): N {
  const facing: N = dot(b.normal, sun).mul(0.5).add(0.5);
  return clamp(smoothstep(0.2, 0.9, facing).mul(b.light.mul(0.9).add(0.35)).add(b.light.sub(0.6).mul(0.35)), 0, 1.1);
}

/** Fire by its heat (0..1): white hot, yellow, orange, a dull red, and below that nothing that burns. */
export function fireColour(heat: N): N {
  const red: N = vec3(0.42, 0.035, 0.006), orange: N = vec3(1.0, 0.2, 0.015), yellow: N = vec3(1.0, 0.56, 0.12), white: N = vec3(1.0, 0.9, 0.62);
  const a: N = mix(red, orange, smoothstep(0.18, 0.42, heat));
  const b: N = mix(a, yellow, smoothstep(0.4, 0.66, heat));
  return mix(b, white, smoothstep(0.66, 0.95, heat));
}
