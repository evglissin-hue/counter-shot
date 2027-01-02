// Ladders (M4): weathered timber, two rails and their rungs, drawn between
// the ends the sim reports. A carried ladder rides on the crew's right
// shoulders; a planted one leans in a crenel, and once the first climber is
// over, a rope hangs down the inner face of the wall. One instanced mesh for
// the ladders and one for the ropes. Render only.
//
// 5.5: the nation of rope brings no ladders. What it throws up is an iron with
// three prongs and a rope to it, a knot every half a metre and a stick through
// every knot, where a ladder has its rungs, so whoever climbs it finds them at
// the same places. Two of them carry it coiled, one swings it round and lets
// fly, and knocked off a wall it lies on the grass like what it is.

import * as THREE from "three/webgpu";
import { CASTLE_SHAPE, ladderSpots } from "@keepfall/content";
import { LADDER_STRIDE } from "@keepfall/sim";
import { mergeGeometries } from "./geometry";
import { applyCloudShadow } from "./clouds";
import { IRON, carriedHookGeo, grapnelGeo, hookRopeGeo, throwGeo } from "./hookRope";

const MAX = 32;
/** Length of the ladder model (m): the sim's LADDER.length. */
const LEN = 9;
const CARRIED = 0, RAISING = 1, PLANTED = 2;
/** Lengths a thrown rope is drawn in, and ropes in the air at once. */
const LENGTHS = 9, THROWN = 6;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _s = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);

export class Ladders {
  readonly root = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private ropes: THREE.InstancedMesh;
  /** Ropes with a hook (5.5): up against a wall, lying where they fell, carried, and the iron and the rope of one that is in the air. Made when the first is seen. */
  private hooks: Record<"up" | "down" | "borne" | "iron" | "flies", THREE.InstancedMesh> | null = null;
  private spots = ladderSpots();

  /** `gunWood`: the guns' own (gunMaterials.ts), for what has rope, sticks and iron on it at once. */
  constructor(private gunWood: THREE.Material | null = null) {
    this.root.name = "ladders";
    const parts: THREE.BufferGeometry[] = [];
    // Two rails, a little apart at the foot, and rungs every half metre.
    for (const x of [-0.24, 0.24]) {
      const rail = new THREE.BoxGeometry(0.07, LEN, 0.075);
      rail.translate(x, LEN / 2, 0);
      parts.push(rail);
    }
    for (let k = 0; k < 17; k++) {
      const rung = new THREE.CylinderGeometry(0.024, 0.024, 0.48, 5, 1);
      rung.rotateZ(Math.PI / 2);
      rung.translate(0, 0.35 + k * 0.5, 0);
      parts.push(rung);
    }
    for (const g of parts) g.deleteAttribute("uv");
    const wood = new THREE.MeshStandardNodeMaterial();
    applyCloudShadow(wood);
    wood.name = "ladder-wood";
    wood.color = new THREE.Color(0x6a6055);
    wood.roughness = 0.92;
    this.mesh = new THREE.InstancedMesh(mergeGeometries(parts), wood, MAX);
    this.mesh.name = "ladders";
    const rope = new THREE.CylinderGeometry(0.022, 0.022, 1, 5, 1);
    rope.deleteAttribute("uv");
    rope.translate(0, -0.5, 0);
    const hemp = new THREE.MeshStandardNodeMaterial();
    applyCloudShadow(hemp);
    hemp.name = "ladder-rope";
    hemp.color = new THREE.Color(0x8a7a5c);
    hemp.roughness = 0.95;
    this.ropes = new THREE.InstancedMesh(rope, hemp, MAX);
    this.ropes.name = "ladder-ropes";
    for (const m of [this.mesh, this.ropes]) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      this.root.add(m);
    }
  }

  private hooked(): NonNullable<Ladders["hooks"]> {
    if (this.hooks) return this.hooks;
    const mk = (name: string, g: THREE.BufferGeometry, n: number) => {
      const m = new THREE.InstancedMesh(g, this.gunWood ?? (this.mesh.material as THREE.Material), n);
      m.name = name;
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      return m;
    };
    return (this.hooks = { up: mk("hook-ropes", hookRopeGeo(LEN, false), MAX), down: mk("hook-ropes-down", hookRopeGeo(LEN, true), MAX), borne: mk("hook-ropes-carried", carriedHookGeo(LEN), MAX), iron: mk("hook-irons", grapnelGeo(), THROWN), flies: mk("hook-ropes-thrown", throwGeo(), THROWN * LENGTHS) });
  }

  /** One is thrown (`k`: how far he is with it, 0 to 1): round and round at arm's length, then up and over the wall's edge with the rope behind it. */
  private thrown(H: NonNullable<Ladders["hooks"]>, which: number, x: number, y: number, z: number, k: number) {
    let best = this.spots[0], near = Infinity;
    for (const s of this.spots) {
      const d = (s.x - x) ** 2 + (s.footZ - z) ** 2;
      if (d < near) {
        near = d;
        best = s;
      }
    }
    // (The man at the foot stands half a metre out from it: ladders.ts.)
    const out = best.out, hx = x + 0.22, hy = y + 1.55, hz = z + out * 0.45, at = 0.42;
    if (k < at) {
      const a = (k / at) ** 1.4 * Math.PI * 2 * 1.75, r = 0.5 + 0.35 * (k / at);
      _p.set(hx, hy + Math.cos(a) * r, hz + out * Math.sin(a) * r);
    } else {
      // (It comes down on the wall, over the edge, and there it lies.)
      const t = (k - at) / (1 - at), from = hy + 0.75, rise = Math.sin(Math.PI * t) * 1.5, land = best.topZ - out * IRON.in;
      _p.set(hx + (x - hx) * t, from + (best.topY - IRON.under - from) * (1 - (1 - t) * (1 - t)) + rise, hz - out * 0.2 + (land - (hz - out * 0.2)) * t);
    }
    // The iron turns over as it flies; the rope hangs from it in a curve to his hands.
    _d.set(hx - _p.x, hy - _p.y, hz - _p.z);
    const far = _d.length() || 1;
    _a.copy(_d).multiplyScalar(-1 / far);
    if (k > 0.86) _a.lerp(_s.set(0, 0.24, -out), ((k - 0.86) / 0.14) ** 2).normalize();
    _q.setFromUnitVectors(_y, _a);
    H.iron.setMatrixAt(which, _m.compose(_p, _q, _one));
    const ax = _p.x, ay = _p.y, az = _p.z, sag = k < at ? 0.02 : Math.min(1.1, far * 0.16) * (1 - 0.6 * k);
    const point = (u: number, v: THREE.Vector3) => v.set(ax + (hx - ax) * u, ay + (hy - ay) * u - 4 * sag * u * (1 - u), az + (hz - az) * u + out * 1.4 * sag * u * (1 - u));
    for (let i = 0; i < LENGTHS; i++) {
      point(i / LENGTHS, _a);
      point((i + 1) / LENGTHS, _d).sub(_a);
      const l = _d.length() || 1e-3;
      _q.setFromUnitVectors(_y, _d.multiplyScalar(1 / l));
      H.flies.setMatrixAt(which * LENGTHS + i, _m.compose(_a, _q, _s.set(1, l, 1)));
    }
  }

  /** Every ladder of a frame (LADDER_STRIDE each). */
  update(data: Float32Array, count: number) {
    let n = 0, r = 0;
    const c = { up: 0, down: 0, borne: 0, iron: 0 };
    for (let i = 0; i < count && n < MAX; i++) {
      const o = i * LADDER_STRIDE;
      const state = data[o + 2], hook = data[o + 10] >= 1;
      if (hook && state === RAISING) {
        if (c.iron < THROWN) this.thrown(this.hooked(), c.iron++, data[o + 3], data[o + 4], data[o + 5], data[o + 9]);
        continue;
      }
      let fx = data[o + 3], fy = data[o + 4], fz = data[o + 5];
      let tx = data[o + 6], ty = data[o + 7], tz = data[o + 8];
      if (state === CARRIED) {
        // On the crew's right shoulders: to the right of the way they walk, and a touch higher.
        let dx = tx - fx, dz = tz - fz;
        const l = Math.hypot(dx, dz) || 1;
        dx /= l;
        dz /= l;
        const rx = -dz * 0.3, rz = dx * 0.3;
        fx += rx;
        tx += rx;
        fz += rz;
        tz += rz;
        fy += 0.1;
        ty += 0.1;
      }
      _d.set(tx - fx, ty - fy, tz - fz);
      const len = _d.length() || LEN;
      _d.multiplyScalar(1 / len);
      _q.setFromUnitVectors(_y, _d);
      // Turn the rungs to lie flat to the wall (or level when carried): spin about the ladder so its width is horizontal.
      const flat = new THREE.Vector3(-_d.z, 0, _d.x);
      if (flat.lengthSq() > 1e-6) {
        flat.normalize();
        const xAxis = new THREE.Vector3(1, 0, 0).applyQuaternion(_q);
        const angle = Math.atan2(new THREE.Vector3().crossVectors(xAxis, flat).dot(_d), xAxis.dot(flat));
        _q.premultiply(new THREE.Quaternion().setFromAxisAngle(_d, angle));
      }
      _s.set(1, len / LEN, 1);
      _p.set(fx, fy, fz);
      _m.compose(_p, _q, _s);
      if (hook) {
        const H = this.hooked(), to = state === CARRIED ? "borne" : state === PLANTED ? "up" : "down";
        if (c[to] < MAX) H[to].setMatrixAt(c[to]++, _m);
      } else this.mesh.setMatrixAt(n++, _m);
      if (state === PLANTED && data[o + 9] >= 1 && r < MAX) {
        // The rope down the inner face, from the wall walk's inner edge to the ground inside.
        const inward = Math.sign(tz - fz) || 1;
        const top = CASTLE_SHAPE.wallTop;
        const rz = tz + inward * (CASTLE_SHAPE.wallThick + 0.12);
        _d.set(0, -(top + 0.05), inward * 0.7);
        const rl = _d.length();
        _d.multiplyScalar(1 / rl);
        _q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), _d);
        _p.set(tx, top + 0.05, rz);
        _s.set(1, rl, 1);
        _m.compose(_p, _q, _s);
        this.ropes.setMatrixAt(r++, _m);
      }
    }
    this.mesh.count = n;
    this.ropes.count = r;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
    if (r) this.ropes.instanceMatrix.needsUpdate = true;
    const H = this.hooks;
    if (!H) return;
    for (const [m, k] of [[H.up, c.up], [H.down, c.down], [H.borne, c.borne], [H.iron, c.iron], [H.flies, c.iron * LENGTHS]] as const) {
      if (k || m.count) m.instanceMatrix.needsUpdate = true;
      m.count = k;
    }
  }

  clear() {
    this.mesh.count = 0;
    this.ropes.count = 0;
    if (this.hooks) for (const m of Object.values(this.hooks)) m.count = 0;
  }

  /** Draw one ladder and one rope out of sight, so their shaders compile while loading. */
  prime(on: boolean) {
    for (const m of [this.mesh, this.ropes]) {
      if (on && m.count === 0) {
        m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, -500, 0));
        m.instanceMatrix.needsUpdate = true;
        m.count = 1;
        m.userData.primed = true;
      } else if (!on && m.userData.primed) {
        m.count = 0;
        m.userData.primed = false;
      }
    }
  }

  dispose() {
    for (const m of [this.mesh, this.ropes]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    // (Their material is the guns'.)
    if (this.hooks) for (const m of Object.values(this.hooks)) m.geometry.dispose();
  }
}
