// Sparks off iron and dressed stone, and out of a powder burst: short bright
// streaks that fall, strike the ground, spring up once more and go out where
// they lie. One pool, one draw; each has worked out where it lands before it
// leaves. (The embers that a fire sends up are fire.ts.) Cosmetic only.

import * as THREE from "three/webgpu";
import { attribute, cameraPosition, clamp, cross, float, max, normalize, positionGeometry, select, smoothstep, varying, vec3, vec4 } from "three/tsl";
import { fireColour } from "./billow";
import { flight } from "./flight";
import { Pool } from "./pool";
import { noAoNormal, type N } from "./tslUtils";

export const MAX_SPARKS = 512;

export class Sparks {
  readonly mesh: THREE.Mesh;
  private pool: Pool;
  private primed = false;

  constructor(time: N) {
    this.pool = new Pool(new THREE.PlaneGeometry(1, 1), MAX_SPARKS, ["iSp0", "iSp1", "iSp2"]);
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "sparks";
    m.transparent = true;
    m.depthWrite = false;
    m.fog = false;
    m.side = THREE.DoubleSide;
    m.blending = THREE.AdditiveBlending;
    noAoNormal(m);
    // 0: from, when. 1: how it leaves (m/s), how long it glows. 2: when it lands, the floor there, half its width (m), how hot.
    const A: N = attribute("iSp0", "vec4"), B: N = attribute("iSp1", "vec4"), C: N = attribute("iSp2", "vec4");
    const t: N = time.sub(A.w), age: N = clamp(t.div(max(B.w, 0.01)), 0, 1);
    const alive: N = t.greaterThanEqual(0).and(t.lessThan(B.w));
    const f = flight(A.xyz, B.xyz, C.x, C.y, float(0.42), t);
    const see: N = cameraPosition.sub(f.at), far: N = see.length(), speed: N = max(f.going.length(), 0.001), along: N = f.going.div(speed);
    const side: N = normalize(cross(along, see).add(vec3(0.0001, 0.0002, 0)));
    // As long as the way it goes in a sixtieth of a second and a half; never thinner than a hair at any distance.
    const wide: N = max(C.z, far.mul(0.00085)), long: N = wide.add(speed.mul(0.0125));
    const q: N = positionGeometry.xy;
    m.positionNode = select(alive, f.at.add(along.mul(q.y.sub(0.5).mul(long).mul(2))).add(side.mul(q.x.mul(wide).mul(2))), vec3(0, -500, 0));
    const x: N = varying(q.x.mul(2), "vSkX"), y: N = varying(q.y.add(0.5), "vSkY"), heat: N = varying(C.w.mul(float(1).sub(age.mul(0.72))), "vSkHeat"), a: N = varying(float(1).sub(smoothstep(0.72, 1, age)), "vSkA");
    m.colorNode = vec4(fireColour(heat).mul(heat.mul(3.1).add(0.3)), 1);
    m.opacityNode = clamp(float(1).sub(smoothstep(0.25, 1, x.abs())).mul(smoothstep(0, 0.75, y)).mul(float(1).sub(smoothstep(0.93, 1, y))).mul(a), 0, 1);
    this.mesh = new THREE.Mesh(this.pool.geometry, m);
    this.mesh.name = "sparks";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
    this.mesh.visible = false;
  }

  /** One spark: how it leaves (m/s), when and at what height it lands, how long it glows, how hot it is (0..1). */
  lay(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, lands: number, floor: number, life: number, heat: number, wide = 0.011) {
    this.pool.lay(now + life, x, y, z, now, vx, vy, vz, life, lands, floor + 0.02, wide, heat);
  }

  update(now: number) {
    const on = this.pool.flush(now);
    if (!this.primed) this.mesh.visible = on;
  }

  prime(on: boolean) {
    this.primed = on;
    this.pool.prime(on);
    this.mesh.visible = on;
  }

  reset() {
    this.pool.reset();
  }

  dispose() {
    this.pool.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
