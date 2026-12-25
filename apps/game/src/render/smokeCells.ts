// The texture the smoke is read from, by whatever draws it and by whatever
// stands in its shade: a texel for each cell of SMOKE_GRID with its thickness
// (r), how much of that is soot (g), the light of fires on it (b) and the
// height of the ground (a). smokeField.ts writes it; this file holds it, so a
// material can be made before there is any smoke.

import * as THREE from "three/webgpu";
import { clamp, exp, float, max, texture, uniform, vec2 } from "three/tsl";
import { SMOKE, SMOKE_GRID } from "@keepfall/content";
import type { N } from "./tslUtils";

const G = SMOKE_GRID;
/** The heights the ground is held between (m). */
export const GROUND_LOW = -4, GROUND_SPAN = 32;
export const smokeBytes = new Uint8Array(G.nx * G.nz * 4);

const tex = new THREE.DataTexture(smokeBytes, G.nx, G.nz, THREE.RGBAFormat, THREE.UnsignedByteType);
tex.name = "smoke-cells";
tex.minFilter = tex.magFilter = THREE.LinearFilter;
tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
tex.generateMipmaps = false;
tex.colorSpace = THREE.NoColorSpace;
tex.needsUpdate = true;
export const smokeTexture = tex;

/** 1 while there is smoke anywhere, and towards the sun. */
export const smokeThere = uniform(0) as N;
export const smokeSun = uniform(new THREE.Vector3(0, 1, 0)) as N;

/** Sight is down to a twentieth where the rules say nothing is seen: what counts of the smoke, per metre. */
export const SMOKE_K = 3 / SMOKE.blind;

/** The cell at a place on the ground (x, z). */
export function smokeCell(xz: N): N {
  return texture(tex, xz.sub(vec2(G.x0, G.z0)).div(vec2(G.nx * G.cell, G.nz * G.cell)), float(0));
}

/** What counts of a cell's thickness (0 to 255), by the rules' own curve (sim smokeVeil). */
export function smokeCounts(cell: N): N {
  const t: N = cell.r.mul(255.0);
  return t.mul(t).div(t.add(SMOKE.veil));
}

/** The sun's share left at a point under the smoke. */
export function smokeLight(p: N): N {
  const up: N = max(smokeSun.y, 0.16);
  // Where the sun's ray to this point goes through the middle of it.
  const cell: N = smokeCell(p.xz.add(smokeSun.xz.div(up).mul(clamp(float(3.2).sub(p.y), 0.0, 6.0))));
  const over: N = clamp(float(SMOKE.top[1] - 2).sub(p.y).div(SMOKE.top[1] - 2), 0.0, 1.0);
  return exp(smokeCounts(cell).mul(over).mul(-SMOKE_K * 5.0).div(up)).mul(0.72).add(0.28).sub(1.0).mul(smokeThere).add(1.0);
}
