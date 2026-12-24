// What the weather does to everything it touches: snow on whatever faces up,
// ground and stone darkened and shining with rain, the season's tint on grass
// and leaves, and the warm light of the fires on the walls at night. One set
// of uniforms for the page, set from the mood (moods.ts); a material joins by
// calling applyWeather once its colour is set. For the eye only.

import * as THREE from "three/webgpu";
import { Fn, If, clamp, diffuseColor, float, max, mix, normalWorld, positionWorld, smoothstep, texture, uniform, uniformArray, vec2, vec3 } from "three/tsl";
import { CASTLE_SHAPE } from "@keepfall/content";
import type { N } from "./tslUtils";

/** The most fires that light the walls and the ground: the braziers at night, and (3.7) whatever burns. */
export const MAX_LAMPS = 10;
const lamps: THREE.Vector4[] = Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4(0, -500, 0, 0));
/** For a fire inside a castle: the middle of it (z), and 1 (its walls keep the light off the ground outside); 0 for any other. */
const homes: THREE.Vector2[] = Array.from({ length: MAX_LAMPS }, () => new THREE.Vector2(0, 0));

export const WEATHER = {
  /** Snow lying, wet ground, night: 0..1 each. */
  snow: uniform(0) as N,
  wet: uniform(0) as N,
  night: uniform(0) as N,
  /** 1 while any lamp is lit (the walls look for none otherwise). */
  lamps: uniform(0) as N,
  /** Tints over the painted grass and leaves. */
  grass: uniform(new THREE.Color(1, 1, 1)) as N,
  leaf: uniform(new THREE.Color(1, 1, 1)) as N,
  /** Tint of each castle's masonry (castle 0, the granite one; castle 1, the brick one). */
  stone: [uniform(new THREE.Color(1, 1, 1)), uniform(new THREE.Color(1, 1, 1))] as [N, N],
  /** What a white surface square to the sun (or moon) sends back: its colour and strength, for light that comes through leaves and cloth. */
  sun: uniform(new THREE.Color(2, 1.5, 1)) as N,
  /** What the light of the hour does to smoke and dust, which no lamp lights (white: a clear afternoon). */
  air: uniform(new THREE.Color(1, 1, 1)) as N,
  /** Each team's cloth: banners and pennants. */
  cloth: [uniform(new THREE.Color(0xb9bf2c)), uniform(new THREE.Color(0xa31c22))] as [N, N],
  /** What each team's arms are painted in on its cloth, and which square of the arms sheet they are (armsSheet.ts). */
  charge: [uniform(new THREE.Color(0xf0dfae)), uniform(new THREE.Color(0xf0dfae))] as [N, N],
  arms: [uniform(9), uniform(8)] as [N, N],
};

const lampNodes: N = uniformArray(lamps, "vec4");
const homeNodes: N = uniformArray(homes, "vec2");
let noiseTex: THREE.Texture | null = null;

export function setWeatherNoise(noise: THREE.Texture) {
  noiseTex = noise;
}

/** How much of a fire's light on the walls is left by day. */
const BY_DAY = 0.4;

/** What gives light now, [x, y, z, strength] each: whatever burns first (it shows a little by day too), then the braziers, by night. */
export function setLamps(fires: ReadonlyArray<readonly [number, number, number, number, number]>, braziers: ReadonlyArray<readonly [number, number, number, number]>) {
  const night = WEATHER.night.value as number;
  let k = 0;
  for (const l of fires) {
    if (k >= MAX_LAMPS || l[3] <= 0) continue;
    homes[k].set(Number.isNaN(l[4]) ? 0 : l[4], Number.isNaN(l[4]) ? 0 : 1);
    lamps[k++].set(l[0], l[1], l[2], l[3] * (BY_DAY + (1 - BY_DAY) * night));
  }
  if (night > 0.01)
    for (const l of braziers) {
      if (k >= MAX_LAMPS || l[3] <= 0) continue;
      homes[k].set(0, 0);
      lamps[k++].set(l[0], l[1], l[2], l[3] * night);
    }
  WEATHER.lamps.value = k > 0 ? 1 : 0;
  for (; k < MAX_LAMPS; k++) lamps[k].set(0, -500, 0, 0);
}

const SNOW = vec3(0.86, 0.9, 0.97);
const FIRE = vec3(1.0, 0.46, 0.17);

/** How much snow lies here: on what faces up, ragged at its edge, thinner where it has slid off. */
export function snowCover(up: N, xz: N): N {
  const n: N = noiseTex ? texture(noiseTex, xz.div(7.0)).g.mul(0.6).add(texture(noiseTex, xz.div(31.0).add(0.4)).r.mul(0.4)) : float(0.5);
  return smoothstep(0.34, 0.7, up.add(n.sub(0.5).mul(0.5))).mul(WEATHER.snow);
}

/** Warm light from the fires near a point, on a surface facing n. */
function firelight(p: N, n: N): N {
  let sum: N = float(0);
  for (let i = 0; i < MAX_LAMPS; i++) {
    const l: N = lampNodes.element(i);
    const d: N = l.xyz.sub(p);
    const d2: N = d.dot(d);
    const facing: N = clamp(d.dot(n).div(max(d2.sqrt(), 0.01)).mul(0.6).add(0.4), 0.0, 1.0);
    // A castle's walls stand between a fire inside it and what lies low outside.
    const home: N = homeNodes.element(i);
    const past: N = max(p.x.abs(), p.z.sub(home.x).abs()).sub(CASTLE_SHAPE.half);
    const held: N = smoothstep(0.4, 1.4, past).mul(float(1).sub(smoothstep(4.5, 8.0, p.y))).mul(home.y);
    // Strong at the fire, gone within a dozen metres.
    sum = sum.add(l.w.mul(facing).mul(max(float(1).div(d2.mul(0.09).add(1.0)).sub(0.05), 0.0)).mul(float(1).sub(held)));
  }
  return sum;
}

/**
 * Give a material its weather. `snow: false` for what is never snowed on (cloth, water). A material that has no colour
 * node yet (or paints by plain colour) gets the firelight only; `fire`: how strongly the fires light it (1; 0 for none).
 */
export function applyWeather(mat: THREE.MeshStandardNodeMaterial, opts: { snow?: boolean; fire?: number } = {}) {
  const m = mat as unknown as { colorNode: N | null; roughnessNode: N | null; roughness: number; emissiveNode: N | null };
  const base: N | null = m.colorNode;
  if (base) {
    const snowy = opts.snow !== false;
    m.colorNode = Fn(() => {
      const c: N = vec3(base).toVar();
      c.mulAssign(float(1).sub(WEATHER.wet.mul(0.3)));
      if (snowy) {
        // Read outside the branch: a node first met inside an If is only ever worked out there, and the lighting reads the normal too.
        const up: N = float(normalWorld.y).toVar();
        const xz: N = vec2(positionWorld.x, positionWorld.z).toVar();
        If(WEATHER.snow.greaterThan(0.001), () => {
          c.assign(mix(c, SNOW, snowCover(up, xz)));
        });
      }
      return c;
    })();
    const rough: N = m.roughnessNode ?? float(m.roughness);
    m.roughnessNode = rough.mul(mix(float(1), mix(float(0.86), float(0.5), smoothstep(0.4, 0.95, normalWorld.y)), WEATHER.wet));
  }
  const fire = opts.fire ?? 1;
  if (fire > 0) {
    const was: N | null = m.emissiveNode;
    m.emissiveNode = Fn(() => {
      const e: N = (was ? vec3(was) : vec3(0)).toVar();
      // The surface's own colour, whatever gave it (a node, a plain colour, an instance's).
      const albedo: N = vec3((diffuseColor as N).rgb).toVar();
      const n: N = vec3(normalWorld).toVar();
      const p: N = vec3(positionWorld).toVar();
      If(WEATHER.lamps.greaterThan(0.5), () => {
        e.addAssign(albedo.add(0.015).mul(FIRE).mul(firelight(p, n)).mul(fire));
      });
      return e;
    })();
  }
}
