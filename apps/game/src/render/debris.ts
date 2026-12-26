// What breaks off: shards of stone and brick, splinters, tiles, clods. One
// rough stone drawn a thousand times over, stretched into each of them, lit
// and shaded like everything else. A piece tumbles on its way, lands on the
// ground as it is there, hops, slides, settles flat, lies about for a while and
// at last sinks into the earth. One pool, one draw. Cosmetic only: the pieces
// that matter are the simulation's.

import * as THREE from "three/webgpu";
import { Fn, attribute, cameraPosition, cos, dot, float, floor as floorOf, fract, max, mix, normalGeometry, normalLocal, normalize, positionGeometry, select, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from "three/tsl";
import { applyCloudShadow } from "./clouds";
import { flight } from "./flight";
import { chipGeometry } from "./geometry";
import { Pool } from "./pool";
import { boxUV, qrot, type N } from "./tslUtils";

export const MAX_DEBRIS = 1024;

export interface Bit {
  /** Half its size along each of its own axes (m). */
  size: readonly [number, number, number];
  /** How it leaves (m/s), and when and at what height it lands. */
  v: readonly [number, number, number];
  lands: number;
  floor: number;
  /** How much of its fall it gives back (0 a clod, 0.35 a chip of hard stone). */
  spring: number;
  /** Seconds it lies about. */
  life: number;
  colour: THREE.Color;
}

export class Debris {
  readonly mesh: THREE.Mesh;
  private pool: Pool;
  private primed = false;

  constructor(time: N, noise: THREE.Texture) {
    this.pool = new Pool(chipGeometry(), MAX_DEBRIS, ["iDb0", "iDb1", "iDb2", "iDb3", "iDb4"]);
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "debris";
    m.roughness = 0.92;
    m.metalness = 0;
    applyCloudShadow(m);
    // 0: from, when. 1: how it leaves, when it lands. 2: its size, its own number. 3: colour, how long it lies. 4: the floor there, its spring.
    const A: N = attribute("iDb0", "vec4"), B: N = attribute("iDb1", "vec4"), C: N = attribute("iDb2", "vec4"), D: N = attribute("iDb3", "vec4"), E: N = attribute("iDb4", "vec4");
    const t: N = time.sub(A.w), own: N = C.w;
    const alive: N = t.greaterThanEqual(0).and(t.lessThan(D.w));
    const low: N = C.y.min(C.x).min(C.z);
    const f = flight(A.xyz, B.xyz, B.w, E.x.add(low.mul(0.55)), E.y, t);
    // It turns about an axis of its own while it is in the air, and comes to lie on its broad side.
    const h1: N = fract(own.mul(37.13)), h2: N = fract(own.mul(91.71)), h3: N = fract(own.mul(17.77));
    const axis: N = normalize(vec3(h1.sub(0.5), h2.sub(0.5), h3.sub(0.5)).add(0.001)), a: N = mix(float(5), float(21), h2).mul(f.aloft).add(h3.mul(6.28)).mul(0.5);
    const tumbling: N = vec4(axis.mul(sin(a)), cos(a));
    const yaw: N = h1.mul(6.2832).mul(0.5), flat: N = vec4(sin(yaw).mul(0.05), sin(yaw), cos(yaw).mul(0.05), cos(yaw));
    const k: N = f.rest.mul(f.rest).mul(float(3).sub(f.rest.mul(2)));
    const turn: N = normalize(mix(tumbling, flat.mul(select(dot(tumbling, flat).lessThan(0), float(-1), float(1))), k) as N);
    const going: N = smoothstep(D.w.sub(1.4), D.w, t);
    // A chip a hand across would be nothing at all from the other castle: from there it keeps a pixel or so.
    const far: N = cameraPosition.sub(f.at).length(), least: N = max(float(1), far.mul(0.00105).div(max(max(C.x, C.y), C.z)));
    const size: N = select(alive, C.xyz.mul(least).mul(float(1).sub(going.mul(0.5))), vec3(0));
    m.positionNode = Fn(() => {
      normalLocal.assign(normalize(qrot(turn, normalize(normalGeometry.div(max(C.xyz, 0.001))))));
      return qrot(turn, positionGeometry.mul(size)).add(f.at).sub(vec3(0, 1, 0).mul(going.mul(low).mul(1.6)));
    })();
    const colour: N = varying(D.xyz, "vDbColour"), number: N = varying(own, "vDbOwn");
    // One face in three is a fresh break, lighter than the old outside; a grain over all of it.
    const face: N = varying(floorOf(dot(normalGeometry, vec3(5.1, 7.7, 3.3)).add(20).mul(1.7)), "vDbFace");
    m.colorNode = Fn(() => {
      const fresh: N = fract(sin(face.add(number.mul(7)).mul(12.9898)).mul(4375.85));
      const g: N = texture(noise, boxUV(varying(positionGeometry, "vDbAt"), varying(normalGeometry, "vDbNor")).mul(0.55).add(vec2(number, number.mul(3.1))));
      return colour.mul(fresh.mul(0.42).add(0.74)).mul(g.g.mul(0.75).add(0.62)).mul(mix(1, 0.7, smoothstep(0.5, 0.75, g.r)));
    })();
    this.mesh = new THREE.Mesh(this.pool.geometry, m);
    this.mesh.name = "debris";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  /** One piece from a point; `own` (0..1) is what makes it turn as no other does. */
  lay(now: number, x: number, y: number, z: number, b: Bit, own: number) {
    const c = b.colour;
    this.pool.lay(now + b.life, x, y, z, now, b.v[0], b.v[1], b.v[2], b.lands, b.size[0], b.size[1], b.size[2], own, c.r, c.g, c.b, b.life, b.floor, b.spring, 0, 0);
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
