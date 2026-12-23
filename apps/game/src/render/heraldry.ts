// The arms sheet as a texture, and how a cloth or a shield is painted with it:
// the lord's colour, his field's darker half, his charge in the metal that
// shows on it (weather.ts holds each side's cloth, charge and square).

import * as THREE from "three/webgpu";
import { floor, mix, mod, select, step, texture, vec2 } from "three/tsl";
import { ARMS_CELLS, ARMS_SIZE, paintArms } from "./armsSheet";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

let sheet: THREE.DataTexture | null = null;

export function armsTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  const t = new THREE.DataTexture(paintArms(), ARMS_SIZE, ARMS_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = "arms";
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  sheet = t;
  return t;
}

/** Read the arms of side `team` at `p` (0..1 each way over its square, y up). Outside the square there is no charge. */
function read(team: N, p: N): N {
  const k: N = select(team.lessThan(0.5), WEATHER.arms[0], WEATHER.arms[1]);
  const at: N = vec2(mod(k, ARMS_CELLS), floor(k.div(ARMS_CELLS)));
  // The levels are picked from the plain coordinates, so the clamped edge draws no seam.
  return texture(armsTexture(), at.add(p.clamp(0.02, 0.98)).div(ARMS_CELLS)).grad(p.dFdx().div(ARMS_CELLS), p.dFdy().div(ARMS_CELLS));
}

/** The painted colour of a cloth: `whole` 0..1 over all of it, `badge` 0..1 over the square its charge fills (y up in both). */
export function blazon(team: N, whole: N, badge: N): N {
  const cloth: N = mix(WEATHER.cloth[0], WEATHER.cloth[1], step(0.5, team)), charge: N = mix(WEATHER.charge[0], WEATHER.charge[1], step(0.5, team));
  const inside: N = step(0.02, badge.x).mul(step(badge.x, 0.98)).mul(step(0.02, badge.y)).mul(step(badge.y, 0.98));
  return mix(cloth.mul(read(team, whole).g.mul(-0.5).add(1)), charge, read(team, badge).r.mul(inside).mul(0.92));
}

/** The arms of a side cast in metal: how high their charge stands (0..1) at `p` over their square. */
export function armsRelief(team: N, p: N): N {
  const inside: N = step(0.02, p.x).mul(step(p.x, 0.98)).mul(step(0.02, p.y)).mul(step(p.y, 0.98));
  return read(team, p).r.mul(inside);
}
