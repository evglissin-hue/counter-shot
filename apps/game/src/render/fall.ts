// Rain and snow falling near the camera: one instanced mesh each, wrapped in
// a box that travels with the view, so a few thousand drops fill the air. The
// game's wind slants them. For the eye only; gone (not drawn) in dry moods.

import * as THREE from "three/webgpu";
import { Fn, cameraPosition, cameraWorldMatrix, float, fract, hash, instanceIndex, length, mix, positionGeometry, sin, smoothstep, uniform, varying, vec3, vec4 } from "three/tsl";
import { noAoNormal, type N } from "./tslUtils";

const RAIN = { count: 3000, box: [30, 20, 30] as const, fall: 21, len: 0.95, wide: 0.011 };
const SNOW = { count: 3200, box: [44, 24, 44] as const, fall: 1.5, size: 0.05 };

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
      const near: N = varying(smoothstep(1.2, 3.5, d).mul(float(1).sub(smoothstep(10.0, 15.0, d))), "vRainNear");
      m.colorNode = vec4((u.tint as N).rgb, 1.0);
      m.opacityNode = float(1).sub(smoothstep(0.1, 0.5, positionGeometry.y.abs())).mul(near).mul(u.rain).mul(0.4);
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
      const near: N = varying(smoothstep(0.8, 3.0, d).mul(float(1).sub(smoothstep(14.0, 22.0, d))), "vSnowNear");
      m.colorNode = vec4(mix((u.tint as N).rgb, vec3(1, 1, 1), 0.6), 1.0);
      m.opacityNode = Fn(() => {
        const r: N = length(positionGeometry.xy).mul(2.0);
        return float(1).sub(smoothstep(0.35, 1.0, r)).mul(near).mul(u.snow).mul(0.85);
      })();
    }
  }

  /** How hard it rains and snows (0..1), and the light it falls in. */
  set(rain: number, snow: number, tint: THREE.Color) {
    this.u.rain.value = rain;
    this.u.snow.value = snow;
    this.u.tint.value.copy(tint);
    this.rain.visible = rain > 0.01;
    this.snow.visible = snow > 0.01;
    // A light fall has fewer drops, not only fainter ones.
    (this.rain.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(RAIN.count * Math.min(1, rain * 1.4));
    (this.snow.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(SNOW.count * Math.min(1, snow * 1.2));
  }

  /** While the page loads: draw both once (at nothing) so their shaders are ready before the weather turns. */
  prime(on: boolean) {
    this.rain.visible = on || this.u.rain.value > 0.01;
    this.snow.visible = on || this.u.snow.value > 0.01;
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
    for (const m of [this.rain, this.snow]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
