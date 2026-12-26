// A company's colours: a square of silk on the pike of the man who leads it,
// in his lord's cloth with his lord's arms, small enough to be carried and
// large enough to be told from the other wall. It streams with the wind he
// feels (the valley's, and his own pace against it), hangs when there is
// none, is gathered in round the pike when that comes down to fight with, and
// lies on the grass when the pike does. One instanced mesh, waved in the
// vertex shader.

import * as THREE from "three/webgpu";
import { Fn, attribute, cos, cross, float, min, mix, normalLocal, normalize, positionGeometry, sin, step, varying, vec2, vec3 } from "three/tsl";
import { applyCloudShadow } from "./clouds";
import { blazon } from "./heraldry";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

const MAX = 48;
/** How far up the pike its lower corner is, how deep and how long it is (m). */
const FOOT = 3.06, DEEP = 0.98, LONG = 1.16;

export class Colours {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly pole = new Float32Array(MAX * 4);
  private readonly up = new Float32Array(MAX * 4);
  private readonly fly = new Float32Array(MAX * 4);
  private readonly attrs: THREE.InstancedBufferAttribute[] = [];
  private n = 0;
  /** The wind over the field (m/s). */
  windX = 0;
  windZ = 0;

  constructor(time: N) {
    const cloth = new THREE.PlaneGeometry(1, 1, 10, 4);
    cloth.translate(0.5, 0.5, 0);
    this.geo.setIndex(cloth.index);
    this.geo.setAttribute("position", cloth.attributes.position);
    this.geo.setAttribute("normal", cloth.attributes.normal);
    for (const [name, a] of [["iPole", this.pole], ["iUp", this.up], ["iFly", this.fly]] as const) {
      const at = new THREE.InstancedBufferAttribute(a, 4);
      at.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, at);
      this.attrs.push(at);
    }
    this.geo.instanceCount = 0;
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "company-colours";
    m.side = THREE.DoubleSide;
    m.metalness = 0;
    m.roughness = 0.78;
    const pole: N = attribute("iPole", "vec4"), up: N = attribute("iUp", "vec4"), fly: N = attribute("iFly", "vec4");
    const u: N = positionGeometry.x, v: N = positionGeometry.y;
    // How hard it streams (0 hangs, 1 stands out), and where the wave is.
    const spread: N = step(1.5, fly.w), pull: N = min(fly.w, 1.0), side: N = normalize(cross(fly.xyz, up.xyz));
    const ph: N = u.mul(6.2).sub(time.mul(mix(float(3.2), float(8.5), pull))).add(up.w.mul(6.3)).add(v.mul(1.3));
    const amp: N = u.mul(mix(float(0.05), float(0.13), pull)).mul(float(1).sub(spread.mul(0.75)));
    const wave: N = sin(ph).mul(amp), slope: N = cos(ph).mul(amp).mul(6.2 / LONG);
    m.positionNode = Fn(() => {
      // Hanging, the fly falls down along the pole and gathers in folds.
      const out: N = mix(float(0.42), float(1), pull), sag: N = u.mul(mix(float(0.86), float(0.16), pull)).mul(u.mul(0.4).add(0.6)).mul(LONG).mul(float(1).sub(spread)).mul(fly.xyz.length());
      normalLocal.assign(normalize(side.sub(fly.xyz.mul(slope))));
      return pole.xyz.add(up.xyz.mul(v.mul(DEEP))).add(fly.xyz.mul(u.mul(LONG).mul(out))).add(side.mul(wave.add(sin(u.mul(9.0)).mul(float(1).sub(pull)).mul(0.05)))).sub(vec3(0, sag, 0));
    })();
    const at: N = varying(vec2(u, v), "vColoursAt"), team: N = varying(pole.w, "vColoursTeam");
    m.colorNode = blazon(team, at, at.sub(0.5).div(0.84).add(0.5));
    // The light comes through it a little.
    m.emissiveNode = mix(WEATHER.cloth[0], WEATHER.cloth[1], step(0.5, team)).mul(WEATHER.air).mul(0.09);
    applyCloudShadow(m, { snow: false });
    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.name = "company-colours";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  begin() {
    this.n = 0;
  }

  /** The colours of side `team` on a pike whose butt is at (x, y, z) and which points along (dx, dy, dz), its bearer moving at (vx, vz); `down`: it lies on the ground. */
  add(team: number, seed: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, vx: number, vz: number, down = false) {
    if (this.n >= MAX) return;
    const o = this.n++ * 4;
    this.pole[o] = x + dx * FOOT;
    this.pole[o + 1] = y + dy * FOOT;
    this.pole[o + 2] = z + dz * FOOT;
    this.pole[o + 3] = team & 1;
    this.up[o] = dx;
    this.up[o + 1] = dy;
    this.up[o + 2] = dz;
    this.up[o + 3] = seed;
    // What he feels of the wind, squared to the pike.
    let ax = this.windX - vx, az = this.windZ - vz, ay = 0;
    const blow = Math.sqrt(ax * ax + az * az);
    if (blow < 0.3) {
      ax = -dz + 0.01;
      az = dx + 0.3;
    }
    const d = ax * dx + ay * dy + az * dz;
    ax -= dx * d;
    ay -= dy * d;
    az -= dz * d;
    // Levelled, the pike has the cloth wound in: it must not hang before anybody's eyes.
    const t = Math.min(1, Math.max(0, (dy - 0.36) / 0.36)), long = down ? 1 : 0.14 + 0.86 * t * t * (3 - 2 * t);
    const l = (Math.sqrt(ax * ax + ay * ay + az * az) || 1) / long;
    this.fly[o] = ax / l;
    this.fly[o + 1] = ay / l;
    this.fly[o + 2] = az / l;
    this.fly[o + 3] = down ? 2 : Math.min(1, blow / 6.5);
  }

  flush() {
    this.geo.instanceCount = this.n;
    if (!this.n) return;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
  }

  prime(on: boolean) {
    if (on && this.geo.instanceCount === 0) this.geo.instanceCount = 1;
  }

  dispose() {
    this.geo.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
