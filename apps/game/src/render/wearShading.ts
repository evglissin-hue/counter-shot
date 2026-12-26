// The shader side of per-stone wear (look round L2). One instance attribute,
// iWear = [faces, soot, crack, dust] (see wear.ts), read by the five stone
// materials. Everything here is plain TSL nodes; the bit tests use float
// maths (floor and mod) so WebGL2 needs no integer ops.

import {
  abs,
  attribute,
  clamp,
  exp2,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  mod,
  normalWorld,
  positionWorld,
  select,
  smoothstep,
  step,
  texture,
  uniform,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import type * as THREE from "three/webgpu";
import { fireColour } from "./billow";
import type { N } from "./tslUtils";

/** 1 at High and Ultra (chipped edges), 0 below; set from the quality tier. */
export const WEAR_CHIPS = uniform(0);

export function setWearChips(on: boolean) {
  WEAR_CHIPS.value = on ? 1 : 0;
}

/** The instance's [faces, soot, crack, dust], as a varying (the geometry must carry iWear). */
export function wearVarying(): N {
  return varying(attribute("iWear", "vec4"), "vWear");
}

/**
 * Fresh and new from the faces mask and the local face normal: `fresh` is 1 on a
 * face bared by a neighbour's going, `isNew` is 1 on a stone the masons laid.
 * The +0.5 keeps the floor safe against the interpolation of a constant.
 */
export function faceBits(wear: N, localN: N): { fresh: N; isNew: N } {
  const an: N = abs(localN);
  const xDom: N = an.x.greaterThan(max(an.y, an.z));
  const yDom: N = an.y.greaterThan(an.z);
  const comp: N = select(xDom, localN.x, select(yDom, localN.y, localN.z));
  const axis: N = select(xDom, float(0), select(yDom, float(2), float(4)));
  const idx: N = axis.add(select(comp.lessThan(0), float(1), float(0)));
  const fresh: N = mod(floor(wear.x.add(0.5).div(exp2(idx))), 2);
  const isNew: N = mod(floor(wear.x.add(0.5).div(64)), 2);
  return { fresh, isNew };
}

/** A broken, patchy cover of 0..1: more of it as `amount` rises. */
function patchy(patchNoise: N, amount: N): N {
  const lo: N = float(0.62).sub(amount.mul(0.5));
  return smoothstep(lo, lo.add(0.2), patchNoise).mul(smoothstep(0.0, 0.06, amount));
}

const CHAR = vec3(0.085, 0.07, 0.058);
const DUST = vec3(0.66, 0.61, 0.5);

/** Scorch: dark char in patches, heaviest on faces turned up. Never quite black. */
export function sootOver(c: N, soot: N, patchNoise: N, fine: N): N {
  const up: N = clamp(normalWorld.y.mul(0.6).add(0.4), 0, 1);
  const k: N = clamp(patchy(patchNoise, soot).mul(up.mul(0.45).add(0.55)).mul(soot.mul(0.9).add(0.35)), 0, 0.84);
  return mix(c, CHAR.mul(fine.mul(0.5).add(0.75)), k);
}

/** Settled dust: a pale grey-ochre wash on faces turned up and block tops. */
export function dustOver(c: N, dust: N, fine: N): N {
  const up: N = smoothstep(0.3, 0.9, normalWorld.y);
  const k: N = clamp(dust.mul(up.mul(0.85).add(0.12)).mul(fine.mul(0.3).add(0.8)).mul(0.62), 0, 0.6);
  return mix(c, DUST, k);
}

/**
 * Hairline cracks across a face, growing in number and length with `crack`.
 * Drawn as contours of a noise field measured in pixels, so a crack stays a
 * line or two wide at 150 m in the sight and a hairline close by.
 */
export function crackLines(noise: THREE.Texture, uv: N, crack: N, shade: N): N {
  const field: N = texture(noise, uv.mul(0.62).add(vec2(shade.mul(7.3), 0.21))).r;
  const gateN: N = texture(noise, uv.mul(0.17).add(0.43)).g;
  const px = (d: N): N => d.div(max(fwidth(field), 1e-4));
  const l1: N = float(1).sub(smoothstep(0.35, 1.0, px(abs(field.sub(0.5)))));
  const l2: N = float(1).sub(smoothstep(0.35, 1.0, px(abs(field.sub(0.64))))).mul(smoothstep(0.35, 0.6, crack));
  const reach: N = crack.mul(0.95);
  const gate: N = float(1).sub(smoothstep(reach, reach.add(0.12), gateN)).mul(smoothstep(0.0, 0.05, crack));
  return max(l1, l2).mul(gate);
}

/**
 * The cracks burnt timber breaks up in: crooked, a stride or so apart, finer ones between (0..1, 1 in a crack). `at`: metres on
 * the face (shifted from piece to piece, or a row of like boards would all break alike).
 */
function charCracks(noise: THREE.Texture, at: N): N {
  const a: N = texture(noise, at.mul(0.26).add(0.13)), b: N = texture(noise, vec2(at.y, at.x).mul(0.51).add(0.57));
  const line = (v: N, w: number): N => float(1).sub(smoothstep(0.0, w, abs(v.sub(0.5))));
  const lines: N = max(max(line(a.r, 0.024), line(a.g, 0.021)), max(line(b.r, 0.026), line(b.g, 0.023)).mul(0.7));
  // Far off, where one pixel holds several of them, only what they come to on the whole.
  return mix(lines, 0.05, smoothstep(0.015, 0.06, length(fwidth(at))));
}

/** A noise a hand wide over the world, for the ragged edges of scorch and char. */
const ragged = (noise: THREE.Texture): N => texture(noise, vec2(positionWorld.x.add(positionWorld.z).mul(0.45), positionWorld.y.mul(0.45))).g;

/** How far a spot of timber has gone black (0..1): broad patches that run together as it burns, ragged at their edges. */
function charred(wear: N, noise: THREE.Texture, patch: N): N {
  const char: N = clamp(wear.y.sub(1), 0, 1);
  const wide: N = texture(noise, vec2(positionWorld.x.add(positionWorld.z).mul(0.11), positionWorld.y.mul(0.17)).add(0.31)).r;
  const eaten: N = wide.mul(0.66).add(patch.mul(0.34));
  return smoothstep(float(0.72).sub(char.mul(0.95)), float(0.9).sub(char.mul(0.9)), eaten).mul(smoothstep(0.0, 0.05, char));
}

/** One line of scorch, char and dust for the materials that are not masonry. `at`: metres on the face, for the char's cracks. */
export function wearFinish(c: N, wear: N, noise: THREE.Texture, at?: N): N {
  const patch: N = ragged(noise);
  let out: N = sootOver(c, min(wear.y, float(1)), patch, patch);
  if (at) {
    // 3.7, timber that burnt: black, broken up in blocks, silver-grey ash on the shoulders of them.
    const crack: N = charCracks(noise, at);
    const coal: N = mix(vec3(0.03, 0.027, 0.025), vec3(0.068, 0.064, 0.06), smoothstep(0.55, 0.85, patch).mul(float(1).sub(crack)).mul(0.6)).mul(float(1).sub(crack.mul(0.65)));
    out = mix(out, coal, charred(wear, noise, patch).mul(0.97));
  }
  return dustOver(out, wear.w, patch);
}

/** 3.7: how burning timber glows: in seats here and there where it has gone black, bright along the cracks of the char. Add it to the material's own light. */
export function emberGlow(wear: N, noise: THREE.Texture, at: N): N {
  const glow: N = clamp(wear.z.sub(1), 0, 1);
  const crack: N = charCracks(noise, at);
  const seat: N = smoothstep(0.53, 0.77, texture(noise, at.mul(0.15).add(0.37)).g);
  const heat: N = clamp(crack.mul(seat.mul(0.82).add(0.02)).add(seat.mul(0.17)).mul(glow.mul(0.85).add(0.15)), 0, 1).mul(smoothstep(0.0, 0.08, glow));
  return fireColour(heat).mul(heat).mul(charred(wear, noise, ragged(noise))).mul(1.7);
}
