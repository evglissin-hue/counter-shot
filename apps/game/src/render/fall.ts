// Rain and snow falling near the camera: one instanced mesh each, wrapped in
// a box that travels with the view, so a few thousand drops fill the air. The
// game's wind slants them. They are fine and many rather than long and few,
// none falls right before your eyes, and where you look, at the middle of the
// view, they thin away: weather, and not scratches on the sight. (The rain
// farther off, in veils and curtains, is the air's: sky.ts.) In a snowy mood
// the wind also lifts the snow off the ridges round the valley, and it streams
// from them against the sky. For the eye only; gone (not drawn) in dry moods.

import * as THREE from "three/webgpu";
import { Fn, attribute, cameraPosition, cameraWorldMatrix, exp, float, fract, hash, instanceIndex, length, mix, positionGeometry, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { MID_Z, valleyHeight } from "@keepfall/content";
import { getNoiseTexture } from "./noiseTexture";
import { noAoNormal, type N } from "./tslUtils";

const RAIN = { count: 4200, box: [36, 20, 36] as const, fall: 19, len: 0.62, wide: 0.0085 };
const SNOW = { count: 3200, box: [44, 24, 44] as const, fall: 1.5, size: 0.05 };

/** Snow off the ridges: how many places, how long and how high it streams (m). */
const DRIFT = { count: 30, long: 74, high: 15 };

/** Where it lifts: in each direction from the middle of the field the crest one sees, [x, y, z] each. */
function crests(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5 * (i % 2)) / n) * Math.PI * 2;
    let best = -Infinity;
    for (let d = 110; d < 460; d += 9) {
      const x = Math.sin(a) * d, z = MID_Z + Math.cos(a) * d, y = valleyHeight(x, z);
      if ((y - 8) / d <= best) continue;
      best = (y - 8) / d;
      out.set([x, y, z], i * 3);
    }
  }
  return out;
}

/** How much of a drop in direction `to` is left: nothing within some degrees of where the camera looks, all of it farther out. */
function aside(to: N): N {
  const ahead: N = (cameraWorldMatrix as N).element(2).xyz.negate();
  return smoothstep(0.002, 0.045, float(1).sub(to.dot(ahead)));
}

function drops(n: number): THREE.InstancedBufferGeometry {
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(quad.index);
  g.setAttribute("position", quad.attributes.position);
  g.instanceCount = n;
  return g;
}

export class Fall {
  readonly root = new THREE.Group();
  private readonly rain: THREE.Mesh;
  private readonly snow: THREE.Mesh;
  private readonly drift: THREE.Mesh;
  private readonly u = { rain: uniform(0), snow: uniform(0), tint: uniform(new THREE.Color(0.8, 0.86, 0.95)), drift: uniform(new THREE.Vector3()), lean: uniform(new THREE.Vector2()) };

  constructor(time: N) {
    this.root.name = "fall";
    const u = this.u;
    /** A drop's place in the box round the camera, falling and drifting, wrapped. */
    const place = (box: readonly [number, number, number], salt: number, fall: number, extra: N): N => {
      const i: N = instanceIndex.toFloat();
      const seed: N = vec3(hash(i.add(salt)), hash(i.add(salt + 5171)), hash(i.add(salt + 9343)));
      const size: N = vec3(...box);
      const speed: N = float(fall).mul(hash(i.add(salt + 77)).mul(0.35).add(0.82));
      const at: N = seed.mul(size).add(vec3(u.drift.x, time.mul(speed).negate(), u.drift.z)).add(extra);
      const rel: N = fract(at.sub(cameraPosition).div(size)).sub(0.5).mul(size);
      return cameraPosition.add(rel);
    };
    const mk = (name: string, count: number): [THREE.Mesh, THREE.MeshBasicNodeMaterial] => {
      const m = new THREE.MeshBasicNodeMaterial();
      m.name = name;
      m.side = THREE.DoubleSide;
      m.transparent = true;
      m.depthWrite = false;
      m.fog = false;
      noAoNormal(m);
      const mesh = new THREE.Mesh(drops(count), m);
      mesh.name = name;
      mesh.frustumCulled = false;
      mesh.renderOrder = 30;
      mesh.visible = false;
      this.root.add(mesh);
      return [mesh, m];
    };
    {
      const [mesh, m] = mk("rain", RAIN.count);
      this.rain = mesh;
      const at: N = place(RAIN.box, 11, RAIN.fall, vec3(0, 0, 0));
      const along: N = vec3(u.lean.x, float(-RAIN.fall), u.lean.y).normalize();
      const to: N = at.sub(cameraPosition).normalize();
      const across: N = along.cross(to).normalize();
      const d: N = length(at.sub(cameraPosition));
      const w: N = float(RAIN.wide).mul(d.mul(0.06).add(0.6));
      m.positionNode = at.add(across.mul(positionGeometry.x.mul(w))).add(along.mul(positionGeometry.y.mul(RAIN.len)));
      const own: N = hash(instanceIndex.toFloat().add(907)).mul(0.7).add(0.3);
      const near: N = varying(smoothstep(2.4, 5.0, d).mul(float(1).sub(smoothstep(11.0, 17.0, d))).mul(aside(to)).mul(own), "vRainNear");
      m.colorNode = vec4((u.tint as N).rgb, 1.0);
      m.opacityNode = float(1).sub(smoothstep(0.1, 0.5, positionGeometry.y.abs())).mul(near).mul(u.rain).mul(0.42);
    }
    {
      const [mesh, m] = mk("snowfall", SNOW.count);
      this.snow = mesh;
      const i: N = instanceIndex.toFloat();
      const sway: N = vec3(sin(time.mul(0.9).add(i.mul(1.7))).mul(0.4), 0, sin(time.mul(0.7).add(i.mul(2.9))).mul(0.4));
      const at: N = place(SNOW.box, 23, SNOW.fall, sway);
      const right: N = (cameraWorldMatrix as N).element(0).xyz;
      const up: N = (cameraWorldMatrix as N).element(1).xyz;
      const d: N = length(at.sub(cameraPosition));
      const s: N = float(SNOW.size).mul(hash(i.add(501)).mul(0.9).add(0.55)).mul(d.mul(0.035).add(0.8));
      m.positionNode = at.add(right.mul(positionGeometry.x.mul(s))).add(up.mul(positionGeometry.y.mul(s)));
      const near: N = varying(smoothstep(1.4, 4.0, d).mul(float(1).sub(smoothstep(14.0, 22.0, d))).mul(aside(at.sub(cameraPosition).div(d))), "vSnowNear");
      m.colorNode = vec4(mix((u.tint as N).rgb, vec3(1, 1, 1), 0.6), 1.0);
      m.opacityNode = Fn(() => {
        const r: N = length(positionGeometry.xy).mul(2.0);
        return float(1).sub(smoothstep(0.35, 1.0, r)).mul(near).mul(u.snow).mul(0.85);
      })();
    }
    {
      const [mesh, m] = mk("snow-drift", DRIFT.count);
      this.drift = mesh;
      mesh.renderOrder = 8;
      m.fog = true;
      mesh.geometry.setAttribute("aCrest", new THREE.InstancedBufferAttribute(crests(DRIFT.count), 3));
      const at: N = attribute("aCrest", "vec3");
      const right: N = (cameraWorldMatrix as N).element(0).xyz;
      // It streams the way the wind goes across the view, its foot on the crest.
      const way: N = u.lean.x.mul(right.x).add(u.lean.y.mul(right.z));
      const own: N = hash(instanceIndex.toFloat().add(1300));
      const along: N = positionGeometry.x.add(0.5), over: N = positionGeometry.y.add(0.5);
      m.positionNode = at.add(right.mul(way.sign().mul(along.mul(DRIFT.long).sub(4.0)))).add(vec3(0, over.mul(DRIFT.high).sub(2.5), 0));
      const vAt: N = varying(vec2(along, over), "vDriftAt"), vOwn: N = varying(own, "vDriftOwn");
      m.colorNode = vec4(mix((u.tint as N).rgb, vec3(1, 1, 1), 0.75), 1.0);
      m.opacityNode = Fn(() => {
        const noise = getNoiseTexture();
        // Dragged out thin, in gusts: now more of it here, now there.
        const run: N = vAt.x.mul(0.55).sub(time.mul(0.11));
        const a: N = texture(noise, vec2(run.add(vOwn.mul(7.0)), vAt.y.mul(0.5).add(vOwn))).g;
        const b: N = texture(noise, vec2(run.mul(0.31).add(vOwn.mul(3.0)), vOwn.mul(5.0))).r;
        const wide: N = vAt.x.mul(0.34).add(0.1);
        const off: N = vAt.y.sub(0.16).sub(vAt.x.mul(0.18)).add(a.sub(0.5).mul(0.3)).div(wide);
        const body: N = exp(off.mul(off).negate()).mul(smoothstep(0.0, 0.06, vAt.x)).mul(float(1).sub(vAt.x).pow(1.3)).mul(float(1).sub(smoothstep(0.8, 1.0, vAt.y)));
        return body.mul(smoothstep(0.3, 0.62, a)).mul(smoothstep(0.36, 0.62, b)).mul(u.snow).mul(0.95);
      })();
    }
  }

  /** How hard it rains and snows (0..1), and the light it falls in. */
  set(rain: number, snow: number, tint: THREE.Color) {
    this.u.rain.value = rain;
    this.u.snow.value = snow;
    this.u.tint.value.copy(tint);
    this.rain.visible = rain > 0.01;
    this.snow.visible = this.drift.visible = snow > 0.01;
    // A light fall has fewer drops, not only fainter ones.
    (this.rain.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(RAIN.count * Math.min(1, rain * 1.4));
    (this.snow.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(SNOW.count * Math.min(1, snow * 1.2));
  }

  /** While the page loads: draw both once (at nothing) so their shaders are ready before the weather turns. */
  prime(on: boolean) {
    this.rain.visible = on || this.u.rain.value > 0.01;
    this.snow.visible = this.drift.visible = on || this.u.snow.value > 0.01;
  }

  /** Once a frame: the wind carries it. */
  update(windX: number, windZ: number, dt: number) {
    if (!this.rain.visible && !this.snow.visible) return;
    const d = this.u.drift.value;
    d.x = (d.x + windX * dt * 1.2) % 4400;
    d.z = (d.z + windZ * dt * 1.2) % 4400;
    this.u.lean.value.set(windX * 1.4, windZ * 1.4);
  }

  dispose() {
    for (const m of [this.rain, this.snow, this.drift]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
