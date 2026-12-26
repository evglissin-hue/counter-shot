// What stands between the sun and the valley: the clouds, whose soft patches
// of shade drift over it with the game's wind (look round L3), and at dusk the
// hills themselves, whose own shade has filled the valley up to some height so
// that only the keep and the hilltops still have the last of the sun. The
// clouds keep off the castle that is aimed at, as a painter would have them:
// whatever the sky does, the target stands in the light.
//
// One shared set of uniforms (one renderer per page), updated once a frame by
// the renderer; any material that receives the sun's shadow can take the shade
// through applyCloudShadow, which dims only the sun's direct light (the sky
// fill stays), as a real cloud does.

import * as THREE from "three/webgpu";
import { Fn, float, mix, positionWorld, smoothstep, texture, uniform, vec2 } from "three/tsl";
import { DIST, MID_Z } from "@keepfall/content";
import type { MoodNumbers } from "./moods";
import { smokeLight } from "./smokeCells";
import type { N } from "./tslUtils";
import { applyWeather } from "./weather";

/** How fast the clouds' shadows cross the land per m/s of wind at the ground (winds aloft run faster). */
export const CLOUD_SPEED = 1.6;

export const CLOUDS = {
  /** Where the cloud pattern has drifted to (m, x and z). */
  offset: uniform(new THREE.Vector2(0, 0)),
  /** Share of the sky covered (0..1). */
  cover: uniform(0.45),
  /** How much of the sun a cloud takes away (0..1). */
  depth: uniform(0.42),
  /** Size of a cloud's shadow on the land (m across, roughly). */
  scale: uniform(260),
  /** Softness of a shadow's edge (0..0.5). */
  soft: uniform(0.08),
  /** The middle of the castle that is aimed at (z; x is 0), and how far the shade keeps off it (0..1). */
  target: uniform(0),
  spare: uniform(0),
  /** The hills' shade: how high it stands (m), and how it leans across the valley (m up per m along x and z: higher towards the sun). */
  shade: uniform(-60),
  lean: uniform(new THREE.Vector2(0, 0)),
};

/** The open place in the clouds over the castle aimed at: half its length along x and z (m), a long gash and not a disc. */
const GASH = [64, 30] as const;
/** How fast the hills' shade gives way to the sun, going up (m each side of its edge). */
const SHADE_EDGE = 3.2;

/** The mood's clouds and shade (uniforms only). `sun`: the unit vector to where the light comes from; `mirrored`: for the player on the far side, who aims at the near castle. */
export function setCloudMood(n: MoodNumbers, sun: THREE.Vector3, mirrored: boolean) {
  CLOUDS.cover.value = n.cover;
  CLOUDS.depth.value = n.depth;
  // Crisp heaps throw a shadow with an edge, a ragged sky a vague one.
  CLOUDS.soft.value = 0.1 - 0.06 * n.cloudSharp;
  CLOUDS.spare.value = n.spare;
  CLOUDS.target.value = mirrored ? -DIST : 0;
  CLOUDS.shade.value = n.shade;
  CLOUDS.lean.value.set(sun.x, sun.z).multiplyScalar(0.03);
}

let noiseTex: THREE.Texture | null = null;

/** The noise texture the shade is drawn from (the renderer sets it once). */
export function setCloudNoise(noise: THREE.Texture) {
  noiseTex = noise;
}

/** Drift the clouds with the wind (m/s at the ground) once a frame. */
export function updateClouds(windX: number, windZ: number, dt: number) {
  const o = CLOUDS.offset.value;
  o.x += windX * CLOUD_SPEED * dt;
  o.y += windZ * CLOUD_SPEED * dt;
  if (Math.abs(o.x) > 1e5) o.x = 0;
  if (Math.abs(o.y) > 1e5) o.y = 0;
}

/** The sun's share left at a world position: 1 in the open, 1 - depth under a cloud, nothing in the hills' own shade. */
export function cloudLight(p: N = positionWorld): N {
  if (!noiseTex) return float(1);
  const uv: N = vec2(p.x, p.z).sub(CLOUDS.offset).div(CLOUDS.scale);
  const n: N = texture(noiseTex, uv).r.mul(0.65).add(texture(noiseTex, uv.mul(2.3).add(0.37)).g.mul(0.35));
  // (The noise keeps to the middle of its range: this threshold leaves about the share `cover` in shade.)
  const thr: N = mix(float(0.68), float(0.32), CLOUDS.cover);
  const c: N = smoothstep(thr.sub(CLOUDS.soft), thr.add(CLOUDS.soft), n);
  // A gash in them over the castle aimed at, a little askew and ragged like the rest.
  const z: N = p.z.sub(CLOUDS.target).add(p.x.mul(0.18));
  const open: N = float(1).sub(smoothstep(0.7, 1.25, vec2(p.x.div(GASH[0]), z.div(GASH[1])).length().add(n.sub(0.5).mul(0.9))));
  const under: N = c.mul(CLOUDS.depth).mul(float(1).sub(open.mul(CLOUDS.spare)));
  const edge: N = CLOUDS.shade.add(vec2(p.x, p.z.sub(MID_Z)).dot(CLOUDS.lean));
  return float(1).sub(under).mul(smoothstep(edge.sub(SHADE_EDGE), edge.add(SHADE_EDGE), p.y));
}

/**
 * Dim the sun's direct light on this material under the clouds' shadows (shadows from the sun only), and give it the
 * weather (snow, wet, firelight at night: weather.ts). Call it once the material's colour is set.
 */
export function applyCloudShadow(mat: THREE.NodeMaterial, weather: { snow?: boolean; fire?: number; shine?: boolean } = {}) {
  (mat as unknown as { receivedShadowNode: unknown }).receivedShadowNode = Fn(([shadow]: [N]) => shadow.mul(cloudLight()).mul(smokeLight(positionWorld)));
  applyWeather(mat as THREE.MeshStandardNodeMaterial, weather);
}
