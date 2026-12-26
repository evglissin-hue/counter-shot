// The wagons on the pay roads (phase 5, 5.2), drawn where the sim has them: the cart with its wheels turning by the ground
// they cover, two oxen in the yoke whose legs keep step with it, what lies on it under a cloth in its lord's colour, the
// planks and wheels and kegs of the broken ones, and oxen on the run. At a gate its load goes up the wall on a rope from a
// beam that is swung out over the parapet. All of it from the frame, so a replay draws the same. Render only.

import * as THREE from "three/webgpu";
import { attribute, cameraPosition, cameraWorldMatrix, distance, exp, dot, float, max, positionGeometry, sin, smoothstep, varying, vec3, vec4 } from "three/tsl";
import { CASTLE_SHAPE, Load, WAGON, WagonBit } from "@keepfall/content";
import { BIT_CART, BIT_STRIDE, CartState, OX_STRIDE, WAGON_STRIDE } from "@keepfall/sim";
import { markInstances, sharedCapacity } from "./instancing";
import { TEAM_RGB } from "./teams";
import { noAoNormal, type N } from "./tslUtils";
import { WEATHER } from "./weather";
import { beam } from "./engineModel";
import { merge, paint, rod } from "./gunModel";
import { bitGeometry, bodyGeometry, clothGeometry, HIDES, LANTERN, loadGeometry, OX, oxBodyGeometry, oxHeadGeometry, oxLegGeometry, wagonMaterial, wheelGeometry } from "./wagonModel";

/** Most wagons, oxen and pieces of each kind at once. */
const CARTS = 16, OXEN = 48, BITS = 64;
/** Metres an ox walks, and runs, in one round of its legs. */
const STRIDE = { walk: 1.15, run: 2.5 };
/** Metres of the road over which a wagon comes into sight in the hills (it is there at once, and the eye should not see that). */
const DAWN = 5;

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
const _m = new THREE.Matrix4(), _w = new THREE.Matrix4(), _e = new THREE.Euler();
const _c = new THREE.Color();

/** One kind of piece, all of them at once. */
class Kind {
  readonly mesh: THREE.InstancedMesh;
  n = 0;
  constructor(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, readonly most: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, sharedCapacity(most));
    this.mesh.name = name;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    // (Every mesh carries a colour for each instance, white where it has none of its own: one program for them all.)
    for (let i = 0; i < most; i++) this.mesh.setColorAt(i, _c.setRGB(1, 1, 1));
  }
  put(m: THREE.Matrix4, rgb?: readonly [number, number, number] | readonly number[], k = 1) {
    if (this.n >= this.most) return;
    this.mesh.setMatrixAt(this.n, m);
    if (rgb) this.mesh.setColorAt(this.n, _c.setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k));
    this.n++;
  }
  flush() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    markInstances(this.mesh, this.n);
    this.n = 0;
  }
}

export class WagonModels {
  readonly root = new THREE.Group();
  private mat: THREE.MeshStandardNodeMaterial;
  private body: Kind;
  private wheel: Kind;
  private cloth: Kind;
  private loads: [Kind, Kind];
  private bits: Kind[];
  private ox: { body: Kind; head: Kind; leg: Kind };
  private hoist: { beam: Kind; rope: Kind };
  private all: Kind[];
  private shown = 0;
  /** The lanterns' glow by night: (x, y, z, lit) each. */
  private glow: THREE.Mesh;
  private glowAt: THREE.InstancedBufferAttribute;
  private lit = 0;
  /** The light they give the road round them ([x, y, z, strength]: weather.ts), the nearest to the camera first. */
  lamps: [number, number, number, number][] = [];

  /** What they are painted with (hillTops.ts uses it too). */
  get material(): THREE.Material {
    return this.mat;
  }

  constructor(noise: THREE.Texture, time: N) {
    this.root.name = "wagons";
    [this.glow, this.glowAt] = lanterns(time);
    this.root.add(this.glow);
    const m = (this.mat = wagonMaterial(noise));
    const kind = (name: string, geo: THREE.BufferGeometry, most: number) => new Kind(`wagon-${name}`, geo, m, most);
    this.body = kind("body", bodyGeometry(), CARTS);
    this.wheel = kind("wheel", wheelGeometry(), CARTS * 4 + BITS);
    this.cloth = kind("cloth", clothGeometry(), CARTS);
    this.loads = [kind("gold", loadGeometry(false), CARTS), kind("powder", loadGeometry(true), CARTS)];
    const pieces = [WagonBit.Plank, WagonBit.Side, WagonBit.Pole, WagonBit.Chest, WagonBit.Keg];
    this.bits = [];
    for (const k of pieces) this.bits[k] = kind(`bit-${k}`, bitGeometry(k), BITS);
    this.bits[WagonBit.Wheel] = this.wheel;
    this.ox = { body: kind("ox", oxBodyGeometry(), OXEN), head: kind("ox-head", oxHeadGeometry(), OXEN), leg: kind("ox-leg", oxLegGeometry(), OXEN * 4) };
    // The beam over the parapet: it lies out along -z from the wall's face, a brace under it and a block at its end.
    const wood = paint(beam([0, 0, 0.9], [0, 0, -1.9], 0.14, 0.16), 0.2, 0.14, 0.085), brace = paint(beam([0, -0.85, 0], [0, -0.06, -1.15], 0.1, 0.1), 0.18, 0.125, 0.075);
    this.hoist = {
      beam: kind("hoist", merge([wood, brace, paint(rod(new THREE.Vector3(-0.09, -0.16, -1.78), new THREE.Vector3(0.09, -0.16, -1.78), 0.11, 9), 0.07, 0.065, 0.06)])!, 4),
      rope: kind("rope", paint(rod(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.022, 5), 0.3, 0.24, 0.15), 4),
    };
    this.all = [this.body, this.wheel, this.cloth, ...this.loads, ...pieces.map((k) => this.bits[k]), this.ox.body, this.ox.head, this.ox.leg, this.hoist.beam, this.hoist.rope];
    for (const k of this.all) this.root.add(k.mesh);
  }

  /** Everything as the page's clock has it (WAGON_STRIDE, BIT_STRIDE and OX_STRIDE each). */
  set(wagons: Float32Array, count: number, bits: Float32Array, bitCount: number, oxen: Float32Array, oxCount: number, time: number) {
    if (!count && !bitCount && !oxCount && !this.shown) return;
    this.shown = count + bitCount + oxCount;
    this.lit = 0;
    this.lamps.length = 0;
    for (let i = 0; i < count; i++) this.cart(wagons, i * WAGON_STRIDE, time);
    for (let i = 0; i < bitCount; i++) {
      const o = i * BIT_STRIDE, k = bits[o + 1];
      _m.compose(_p.set(bits[o + 2], bits[o + 3], bits[o + 4]), _q.set(bits[o + 5], bits[o + 6], bits[o + 7], bits[o + 8]), _s.setScalar(1));
      if (k === BIT_CART) {
        this.body.put(_m);
        this.wheels(_m, bits[o] * 0.7);
      } else this.bits[k]?.put(_m);
    }
    for (let i = 0; i < oxCount; i++) {
      const o = i * OX_STRIDE;
      this.beast(oxen[o], oxen[o + 1], oxen[o + 2], oxen[o + 3], oxen[o + 4], oxen[o + 5] / STRIDE.run, true, 1);
    }
    for (const k of this.all) k.flush();
    (this.glow.geometry as THREE.InstancedBufferGeometry).instanceCount = this.lit;
    this.glow.visible = this.lit > 0;
    if (this.lit) this.glowAt.needsUpdate = true;
  }

  /** A lantern on the cart that stands at `m`: by night it is lit, and swings a little as the cart goes. */
  private lantern(m: THREE.Matrix4, id: number, time: number, k: number) {
    const night = WEATHER.night.value as number;
    if (night < 0.02 || this.lit >= CARTS || k < 0.3) return;
    _p.set(LANTERN[0], LANTERN[1], LANTERN[2]).applyMatrix4(m);
    (this.glowAt.array as Float32Array).set([_p.x, _p.y, _p.z, k], this.lit++ * 4);
    if (this.lamps.length < 4) this.lamps.push([_p.x, _p.y + 0.1, _p.z, k * (1.25 + 0.12 * Math.sin(time * 7 + id * 2.3))]);
  }

  private cart(w: Float32Array, o: number, time: number) {
    const id = w[o], state = w[o + 4], load = w[o + 3], x = w[o + 5], y = w[o + 6], z = w[o + 7], roll = w[o + 12], share = w[o + 14];
    // Out in the hills it is there all at once: it comes up over the last of the rise.
    const up = load !== Load.None ? Math.min(1, roll / DAWN + (roll === 0 ? 1 : 0)) : 1;
    _s.setScalar(1);
    _m.compose(_p.set(x, y - (1 - up) * 1.9, z), _q.set(w[o + 8], w[o + 9], w[o + 10], w[o + 11]), _s);
    this.body.put(_m);
    if (w[o + 15]) this.lantern(_m, id, time, up);
    this.wheels(_m, roll / WAGON.wheel);
    const lifting = state === CartState.Unload;
    if (load === Load.Gold || load === Load.Powder) {
      if (!lifting || share < 0.16) {
        this.loads[load].put(_m);
        if (load === Load.Gold) this.cloth.put(_m, TEAM_RGB[w[o + 1]]);
      } else this.lift(w[o + 2], x, y, z, share, load);
    }
    if (!w[o + 15]) return;
    // The oxen: each on its own side of the pole, in step with the ground they cover.
    const ox = w[o + 16], oy = w[o + 17] - (1 - up) * 1.9, oz = w[o + 18], yaw = w[o + 19], s = Math.sin(yaw), c = Math.cos(yaw);
    for (const side of [1, -1]) this.beast(id * 2 + (side > 0 ? 0 : 1), ox + c * side * WAGON.yoke, oy, oz - s * side * WAGON.yoke, yaw, roll / STRIDE.walk + (side > 0 ? 0 : 0.37), false, w[o + 13] > 0.05 ? 1 : 0, time);
  }

  private wheels(cart: THREE.Matrix4, turn: number) {
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      _r.setFromAxisAngle(_p.set(1, 0, 0), turn + sx * 0.4 + sz);
      _w.compose(_p.set(sx * WAGON.track, WAGON.wheel, sz * WAGON.axle), _r, _s.setScalar(1));
      this.wheel.put(_w.premultiply(cart));
    }
  }

  /** The chest (or a keg of powder) goes up the wall of whoever's gate it stands at. */
  private lift(team: number, x: number, y: number, z: number, share: number, load: number) {
    const wall = team === 1 ? -150 + CASTLE_SHAPE.half : -CASTLE_SHAPE.half, out = team === 1 ? 1 : -1, face = wall + out * CASTLE_SHAPE.wallThick * 0.5;
    const top = CASTLE_SHAPE.wallTop + 1.55, swing = Math.min(1, share / 0.16), away = Math.max(0, (share - 0.9) / 0.1);
    // The beam is swung out from along the wall, and in again with what hangs on it.
    const turn = (1 - swing) * 1.4 + away * 1.4;
    _q.setFromAxisAngle(_p.set(0, 1, 0), (out > 0 ? Math.PI : 0) + turn);
    _m.compose(_p.set(x, top, face - out * 0.35), _q, _s.setScalar(1));
    this.hoist.beam.put(_m);
    const tipX = x + Math.sin(turn) * -1.78 * -out, tipZ = face - out * 0.35 + Math.cos(turn) * 1.78 * out, tipY = top - 0.2;
    const k = Math.max(0, Math.min(1, (share - 0.18) / 0.68)), e = k * k * (3 - 2 * k);
    const from = y + WAGON.floor + 0.3, to = tipY - 0.75, hy = from + (to - from) * e;
    // From the cart to under the block, then straight up, turning a little.
    const px = x + (tipX - x) * Math.min(1, k * 5 + away), pz = z + (tipZ - z) * Math.min(1, k * 5 + away);
    _q.setFromAxisAngle(_p.set(0, 1, 0), 0.3 + Math.sin(share * 21) * 0.5 * (1 - k * 0.5));
    _m.compose(_p.set(px, hy, pz), _q, _s.setScalar(1));
    this.bits[load === Load.Powder ? WagonBit.Keg : WagonBit.Chest].put(_m);
    const len = Math.max(0.05, tipY - hy - 0.2);
    _q.setFromUnitVectors(_p.set(0, 1, 0), new THREE.Vector3(tipX - px, len, tipZ - pz).normalize());
    _m.compose(_p.set(px, hy + 0.2, pz), _q, _s.set(1, Math.hypot(tipX - px, len, tipZ - pz), 1));
    this.hoist.rope.put(_m);
    _s.setScalar(1);
  }

  /** One ox: `phase` rounds of its legs so far; running it goes in bounds. */
  private beast(id: number, x: number, y: number, z: number, yaw: number, phase: number, run: boolean, going: number, time = 0) {
    const a = phase * Math.PI * 2, hide = HIDES[Math.abs(id * 7 + 3) % HIDES.length], tone = 0.86 + ((id * 13) % 7) * 0.045;
    const bob = run ? Math.sin(a) * 0.11 + 0.08 : Math.sin(a * 2) * 0.014 * going, pitch = run ? Math.cos(a) * 0.12 : Math.sin(a * 2 + 1) * 0.012 * going;
    _q.setFromEuler(_e.set(pitch, yaw, run ? 0 : Math.sin(a) * 0.018 * going, "YXZ"));
    const root = _m.compose(_p.set(x, y + bob, z), _q, _s.setScalar(1));
    this.ox.body.put(root, hide, tone);
    // The head nods with each step; standing, it hangs, and now and then one looks up.
    const nod = run ? 0.05 + Math.sin(a + 0.6) * 0.16 : 0.24 + Math.sin(a * 2 + 0.7) * 0.05 * going + (1 - going) * (0.3 + Math.sin(time * 0.45 + id * 2.1) * 0.24);
    _r.setFromEuler(_e.set(nod, (1 - going) * Math.sin(time * 0.31 + id) * 0.2, 0));
    this.ox.head.put(_w.compose(_p.set(OX.neck[0], OX.neck[1], OX.neck[2]), _r, _s.setScalar(1)).premultiply(root), hide, tone);
    for (let k = 0; k < 4; k++) {
      // Walking: each foot a quarter after the one before it (hind, fore, hind, fore). Running: the pairs together.
      const at = run ? a + (k < 2 ? 0 : 2.4) + (k & 1) * 0.35 : a + [Math.PI * 0.5, Math.PI * 1.5, 0, Math.PI][k];
      const swing = Math.sin(at) * (run ? 0.75 : 0.36) * going, lift = Math.max(0, Math.cos(at)) * (run ? 0.2 : 0.075) * going;
      _r.setFromEuler(_e.set(-swing, 0, 0));
      const h = OX.hips[k];
      this.ox.leg.put(_w.compose(_p.set(h[0], h[1], h[2]), _r, _s.set(1, 1 - lift, 1)).premultiply(root), hide, tone * 0.96);
    }
    _s.setScalar(1);
  }

  dispose() {
    this.glow.geometry.dispose();
    (this.glow.material as THREE.Material).dispose();
    for (const k of this.all) {
      k.mesh.geometry.dispose();
      k.mesh.dispose();
    }
    this.mat.dispose();
  }
}

/** The glow of the lanterns: a small flame behind horn, and a halo that is never smaller than a few pixels, however far off. */
function lanterns(time: N): [THREE.Mesh, THREE.InstancedBufferAttribute] {
  const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(quad.index);
  geo.setAttribute("position", quad.attributes.position);
  const at = new THREE.InstancedBufferAttribute(new Float32Array(CARTS * 4), 4);
  at.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aLantern", at);
  geo.instanceCount = 0;
  const m = new THREE.MeshBasicNodeMaterial();
  m.name = "wagon-lantern";
  m.transparent = true;
  m.depthWrite = false;
  m.blending = THREE.AdditiveBlending;
  m.fog = false;
  noAoNormal(m);
  const P: N = attribute("aLantern", "vec4"), q: N = positionGeometry.xy;
  const right: N = (cameraWorldMatrix as N).element(0).xyz, up: N = (cameraWorldMatrix as N).element(1).xyz;
  const size: N = max(float(1.5), distance(cameraPosition, P.xyz).mul(0.02)).mul(P.w);
  m.positionNode = P.xyz.add(right.mul(q.x.mul(size))).add(up.mul(q.y.mul(size)));
  const e: N = varying(q.mul(2), "vLanternAt"), beat: N = varying(P.x.mul(0.9).add(P.z.mul(1.3)), "vLanternBeat");
  const r2: N = dot(e, e), flick: N = sin(time.mul(9).add(beat)).mul(sin(time.mul(5.1).add(beat.mul(2.3)))).mul(0.12).add(0.92);
  const core: N = exp(r2.mul(-90)).mul(2.6), halo: N = exp(r2.mul(-7.5)).mul(0.36).mul(float(1).sub(smoothstep(0.6, 1, r2.sqrt())));
  m.colorNode = vec4(vec3(1.0, 0.78, 0.42).mul(core).add(vec3(1.0, 0.5, 0.17).mul(halo)).mul(flick).mul(WEATHER.night), 1);
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = "wagon-lanterns";
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;
  mesh.visible = false;
  return [mesh, at];
}
