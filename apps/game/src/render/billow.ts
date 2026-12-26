// One billow of smoke, dust or fire on a camera-facing square (puffSheet.ts),
// and one stroke of what is thrown (strokeSheet.ts), for every material that
// draws them: bursts, strokes, splashes, haze. And the light on them: the
// sun's on the side that faces it, the sky's in the shade.

import * as THREE from "three/webgpu";
import { clamp, dot, float, floor, max, mix, smoothstep, sqrt, texture, vec2, vec3 } from "three/tsl";
import { PUFF_CELL, PUFF_GRID, puffSheet } from "./puffSheet";
import { CELL_H, CELL_W, STROKE_H, STROKE_W, strokeSheet } from "./strokeSheet";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

let puffs: THREE.DataTexture | null = null, strokes: THREE.DataTexture | null = null;

function asTexture(data: Uint8Array, w: number, h: number, name: string): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = name;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}
const puffTexture = () => (puffs ??= asTexture(puffSheet(), PUFF_CELL * PUFF_GRID, PUFF_CELL * PUFF_GRID, "puff-sheet"));
const strokeTexture = () => (strokes ??= asTexture(strokeSheet(), STROKE_W, STROKE_H, "stroke-sheet"));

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
 * square's turn in the picture as (cos, sin), `worn` (0..1) how far it has been eaten away, `thin` (0..1) how little of it there
 * is to see: what one sees through has soft edges and hardly any shape, or it would be a disc of glass.
 */
export function billow(uv: N, seed: N, turn: N, worn: N, thin: N = float(0)): Billow {
  const k: N = floor(clamp(seed, 0, 0.999).mul(PUFF_GRID * PUFF_GRID));
  const cell: N = vec2(k.mod(PUFF_GRID), floor(k.div(PUFF_GRID)));
  const s: N = texture(puffTexture(), clamp(uv, -1, 1).mul(0.49).add(0.5).add(cell).div(PUFF_GRID));
  const flat: N = float(1).sub(thin.mul(0.7));
  const x: N = s.r.mul(2).sub(1).mul(flat), y: N = s.g.mul(2).sub(1).mul(flat);
  const normal: N = vec3(x.mul(turn.x).sub(y.mul(turn.y)), x.mul(turn.y).add(y.mul(turn.x)), sqrt(max(float(1).sub(x.mul(x)).sub(y.mul(y)), 0)));
  // The older the softer: it is thinned from its edges in and torn to rags, not cut out of paper.
  const cut: N = worn.mul(0.6).add(0.02);
  return { normal, light: mix(s.b, float(0.62), thin.mul(0.7)), body: smoothstep(cut, cut.add(worn.mul(0.42).add(0.3)).add(thin.mul(0.4)), s.a) };
}

/**
 * What the strokes' sheet holds at a point of one of its cells: `cell` its column, row and how many columns it takes, `x` (-1..1)
 * across it and `y` (0..1) up from its foot. As it comes: R and G the way it faces, B its light or its heat, A its thickness.
 */
export function strokeAt(cell: N, x: N, y: N): N {
  const u: N = cell.x.add(clamp(x, -1, 1).mul(0.49).add(0.5).mul(cell.z)).mul(CELL_W / STROKE_W), v: N = cell.y.add(clamp(y, 0, 1).mul(0.98).add(0.01)).mul(CELL_H / STROKE_H);
  return texture(strokeTexture(), vec2(u, v));
}

/** The same as a billow: `turn` its turn in the picture (cos, sin), `side` 1, or -1 where it is drawn the other way round, `worn` how far it has been eaten away. */
export function strokeBillow(cell: N, x: N, y: N, turn: N, side: N, worn: N): Billow {
  const s: N = strokeAt(cell, x.mul(side), y);
  const nx: N = s.r.mul(2).sub(1).mul(side), ny: N = s.g.mul(2).sub(1);
  const normal: N = vec3(nx.mul(turn.x).sub(ny.mul(turn.y)), nx.mul(turn.y).add(ny.mul(turn.x)), sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0)));
  const cut: N = worn.mul(0.62).add(0.05);
  return { normal, light: s.b, body: smoothstep(cut, cut.add(worn.mul(0.36).add(0.26)), s.a) };
}

/**
 * What the light of the hour makes of dust or smoke of a colour. `lit`: how much of the sun reaches it (billowLight), `light` its
 * own creases, `deep` how dark its shade goes (0: hardly, 1: all the way). The sun's side takes the sun's colour, the shade the sky's.
 */
export function daylight(base: N, lit: N, light: N, deep: number): N {
  // (The air of the hour is the sky's light and a share of the sun's together: weather.ts.)
  const share: N = WEATHER.sun.mul(float(0.309).sub(WEATHER.night.mul(0.129)));
  const blue: N = max(WEATHER.air.sub(share), vec3(0.01));
  // (Smoke is no mirror: of the sky's blue it keeps less than half.)
  const sky: N = mix(vec3(dot(blue, vec3(0.3, 0.5, 0.2))), blue, 0.3);
  const shade: N = mix(float(1), light.mul(0.75).add(0.42), deep);
  return base.mul(sky.mul(1.12).add(share.mul(0.5)).mul(shade).add(WEATHER.sun.mul(lit.mul(0.62).add(0.26 * (1 - deep)))));
}

/** Sunlight on a billow: 0 in its shade to about 1 on what faces the sun, creases dark. `sun`: towards the sun in view space. */
export function billowLight(b: Billow, sun: N): N {
  const facing: N = dot(b.normal, sun).mul(0.5).add(0.5);
  return clamp(smoothstep(0.2, 0.9, facing).mul(b.light.mul(0.9).add(0.35)).add(b.light.sub(0.6).mul(0.35)), 0, 1.1);
}

/** Fire by its heat (0..1): white hot, yellow, orange, a dull red, and below that nothing that burns. */
export function fireColour(heat: N): N {
  const red: N = vec3(0.42, 0.035, 0.006), orange: N = vec3(1.0, 0.2, 0.015), yellow: N = vec3(1.0, 0.43, 0.045), white: N = vec3(1.0, 0.84, 0.46);
  const a: N = mix(red, orange, smoothstep(0.18, 0.42, heat));
  const b: N = mix(a, yellow, smoothstep(0.4, 0.66, heat));
  return mix(b, white, smoothstep(0.66, 0.95, heat));
}
