// A swallow-tailed pennant on every corner tower, in its lord's colour. Each
// rides one merlon: when the tower goes over, its pennant goes over with it.
// One instanced mesh; the cloth waves in the vertex shader with the wind.

import * as THREE from "three/webgpu";
import { Fn, attribute, color, cos, float, mix, normalLocal, normalize, positionGeometry, select, sin, smoothstep, uniform, varying, vec3 } from "three/tsl";
import type { CastleLayout } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { mergeGeometries } from "./geometry";
import type { StoneSet } from "./stones";
import { WEATHER } from "./weather";
import { qrot, type N } from "./tslUtils";
import type { WindField } from "./windField";

const POLE = 3.1, LONG = 2.5, DEEP = 0.62;
/** Metres from a gunner's eye within which a pennant is in his way. */
const NEAR = 9;

export interface PennantSpot {
  stone: number;
  castle: 0 | 1;
}

/** One merlon on each corner tower: the one farthest out from the middle of its castle, unless `taken` has something on it already. */
export function pickPennants(layout: CastleLayout, taken: ReadonlySet<number> = new Set()): PennantSpot[] {
  const out: PennantSpot[] = [];
  for (const castle of [0, 1] as const) {
    const towers = layout.stones.filter((s) => s.castle === castle && s.part === "tower");
    if (!towers.length) continue;
    const cx = towers.reduce((a, s) => a + s.x, 0) / towers.length, cz = towers.reduce((a, s) => a + s.z, 0) / towers.length;
    const top = Math.max(...towers.map((s) => s.y));
    const rim = layout.stones.filter((s) => s.castle === castle && s.part === "merlon" && s.y > top - 0.2 && !taken.has(s.id) && Math.min(Math.abs(s.x - cx), Math.abs(s.z - cz)) > 8);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const mine = rim.filter((s) => (s.x - cx) * sx > 0 && (s.z - cz) * sz > 0);
      mine.sort((a, b) => Math.hypot(b.x - cx, b.z - cz) - Math.hypot(a.x - cx, a.z - cz) || a.id - b.id);
      if (mine.length) out.push({ stone: mine[0].id, castle });
    }
  }
  return out;
}

export class Pennants {
  readonly root = new THREE.Group();
  private mesh: THREE.Mesh | null = null;
  private arr = new Float32Array(0);
  private dyn: THREE.InstancedInterleavedBuffer | null = null;
  private spots: PennantSpot[] = [];
  private tops: number[] = [];
  /** How each merlon was laid: what it has turned since is what its staff leans. */
  private laid: Array<readonly [number, number, number, number]> = [];
  private tmp = new Float32Array(7);
  private angle = uniform(0);
  private strength = uniform(0.4);
  private phase = uniform(0);
  private windAt = 0;
  /** 5.2: staffs planted in the ground instead (the gun hills'), and whose colour each flies (-1: none). */
  private planted: ReadonlyArray<{ x: number; y: number; z: number }> | null = null;
  private flown: readonly number[] = [];

  private readonly pole: number;
  private readonly long: number;
  private readonly deep: number;

  /** `size`: a bigger one than the towers' (the hill's): how high its staff is, how long and how deep its cloth (m). */
  constructor(size: { pole: number; long: number; deep: number } = { pole: POLE, long: LONG, deep: DEEP }) {
    this.root.name = "pennants";
    this.pole = size.pole;
    this.long = size.long;
    this.deep = size.deep;
  }

  build(layout: CastleLayout, taken: ReadonlySet<number>) {
    const spots = pickPennants(layout, taken);
    this.tops = spots.map((s) => layout.stones[s.stone].hy);
    this.laid = spots.map((s) => layout.stones[s.stone].q);
    this.make(spots);
  }

  /** 5.2: staffs that stand on the ground, at these places. */
  plant(at: ReadonlyArray<{ x: number; y: number; z: number }>) {
    this.planted = at;
    this.make(at.map(() => ({ stone: -1, castle: 0 as const })));
  }
  /** The colour each planted staff flies: a team's, or none (-1: it stands bare, its cloth taken in). */
  fly(teams: readonly number[]) {
    this.flown = teams;
  }

  private make(spots: PennantSpot[]) {
    this.dispose();
    const { pole: POLE, long: LONG, deep: DEEP } = this;
    this.spots = spots;
    const n = spots.length;
    if (!n) return;
    const pole = new THREE.CylinderGeometry(0.035, 0.05, POLE, 6, 1);
    pole.translate(0, POLE / 2, 0);
    pole.deleteAttribute("uv");
    const knob = new THREE.SphereGeometry(0.09, 8, 6);
    knob.translate(0, POLE + 0.05, 0);
    knob.deleteAttribute("uv");
    // The cloth: a long triangle with a notch, in columns so it can wave.
    const cols = 10;
    const pos: number[] = [], nor: number[] = [], idx: number[] = [];
    for (let i = 0; i <= cols; i++) {
      const t = i / cols;
      const half = (DEEP / 2) * (1 - t * 0.55);
      // Three rows; the middle one is drawn back at the tail, which cuts the swallow's notch.
      const x = t * LONG, back = Math.max(0, t - 0.72) * LONG * 0.8;
      for (const [y, dx] of [[half, 0], [0, -back], [-half, 0]] as const) {
        pos.push(x + dx, y, 0);
        nor.push(0, 0, 1);
      }
      if (i < cols) {
        const a = i * 3;
        for (const r of [0, 1]) idx.push(a + r, a + r + 1, a + r + 3, a + r + 1, a + r + 4, a + r + 3);
      }
    }
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    cloth.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    cloth.setIndex(idx);
    const kind = (g: THREE.BufferGeometry, k: number) => g.setAttribute("aKind", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1));
    kind(cloth, 0);
    kind(pole, 1);
    kind(knob, 2);
    const base = mergeGeometries([cloth, pole, knob]);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(base.index);
    for (const a of ["position", "normal", "aKind"]) geo.setAttribute(a, base.attributes[a]);
    this.arr = new Float32Array(n * 8);
    this.spots.forEach((s, i) => (this.arr[i * 8 + 3] = s.castle));
    this.dyn = new THREE.InstancedInterleavedBuffer(this.arr, 8, 1);
    this.dyn.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("iPosTeam", new THREE.InterleavedBufferAttribute(this.dyn, 4, 0));
    geo.setAttribute("iQuat", new THREE.InterleavedBufferAttribute(this.dyn, 4, 4));
    geo.instanceCount = n;
    this.mesh = new THREE.Mesh(geo, this.material());
    this.mesh.name = "pennants";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.root.add(this.mesh);
  }

  private material(): THREE.MeshStandardNodeMaterial {
    const { pole: POLE, long: LONG, deep: DEEP } = this;
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "pennants";
    m.side = THREE.DoubleSide;
    m.roughness = 0.85;
    m.metalness = 0;
    const iP: N = attribute("iPosTeam", "vec4");
    const iQ: N = attribute("iQuat", "vec4");
    const kind: N = attribute("aKind", "float");
    const g: N = positionGeometry;
    const u: N = g.x.div(LONG).clamp(0, 1);
    const ph: N = u.mul(7.5).sub(this.phase.mul(6.2)).add(iP.x.mul(0.7)).add(iP.z.mul(0.31));
    const amp: N = u.mul(mix(float(0.1), float(0.26), this.strength));
    const dz: N = sin(ph).mul(amp);
    const slope: N = cos(ph).mul(amp).mul(7.5 / LONG);
    const droop: N = u.mul(u).mul(mix(float(1.15), float(0.1), this.strength));
    const isCloth: N = kind.lessThan(0.5);
    const local: N = vec3(g.x.add(0.05), g.y.add(POLE - DEEP * 0.62).sub(droop), dz);
    const ca: N = cos(this.angle), sa: N = sin(this.angle);
    const rot = (p: N): N => vec3(p.x.mul(ca).add(p.z.mul(sa)), p.y, p.z.mul(ca).sub(p.x.mul(sa)));
    m.positionNode = Fn(() => {
      normalLocal.assign(qrot(iQ, select(isCloth, rot(normalize(vec3(slope.negate(), 0.12, 1.0))), attribute("normal", "vec3") as N)));
      return qrot(iQ, select(isCloth, rot(local), g)).add(iP.xyz);
    })();
    const vKind: N = varying(kind, "vPenKind");
    const vTeam: N = varying(iP.w, "vPenTeam");
    const vU: N = varying(u, "vPenU");
    const vY: N = varying(g.y, "vPenY");
    const cloth: N = mix(WEATHER.cloth[0], WEATHER.cloth[1], vTeam);
    // A pale stripe down the middle.
    const stripe: N = float(1).sub(smoothstep((0.05 * DEEP) / 0.62, (0.075 * DEEP) / 0.62, vY.abs())).mul(float(1).sub(smoothstep(0.55, 0.75, vU)));
    const dyed: N = mix(cloth, mix(WEATHER.charge[0], WEATHER.charge[1], vTeam), stripe.mul(0.75));
    m.colorNode = select(vKind.lessThan(0.5), dyed, select(vKind.lessThan(1.5), color(0x55483a), color(0xb08a3c)));
    // The sun through the cloth, so its shaded side still shows its colour.
    m.emissiveNode = select(vKind.lessThan(0.5), dyed.mul(0.1), vec3(0, 0, 0));
    applyCloudShadow(m, { snow: false });
    return m;
  }

  /** Where the merlons are now, and the wind. `eye`: a gunner stands here, and what flies in his face is left out. */
  update(stones: StoneSet, field: WindField, dt: number, eye: THREE.Vector3 | null = null) {
    if (!this.mesh || !this.dyn) return;
    const w = field.now.value;
    const speed = Math.hypot(w.x, w.y);
    if (speed > 0.05) {
      const to = Math.atan2(-w.y, w.x);
      const d = Math.atan2(Math.sin(to - this.windAt), Math.cos(to - this.windAt));
      this.windAt += d * (1 - Math.exp(-dt * 1.5));
      this.angle.value = this.windAt;
    }
    const s = Math.min(1, 0.22 + speed / 9);
    this.strength.value += (s - this.strength.value) * (1 - Math.exp(-dt * 2));
    this.phase.value += dt * (0.6 + this.strength.value * 1.5);
    this.spots.forEach((p, i) => {
      if (this.planted) {
        const at = this.planted[i], team = this.flown[i] ?? -1;
        // (Nobody's: under the ground, staff and all.)
        this.arr.set([at.x, team < 0 ? -1000 : at.y, at.z, Math.max(0, team), 0, 0, 0, 1], i * 8);
        return;
      }
      stones.getTransform(p.stone, this.tmp);
      const o = i * 8, [x, y, z, qx, qy, qz, qw] = this.tmp;
      // The top of the merlon, turned with it.
      const h = this.tops[i];
      this.arr[o] = x + 2 * (qx * qy - qw * qz) * h;
      this.arr[o + 1] = y + (1 - 2 * (qx * qx + qz * qz)) * h;
      this.arr[o + 2] = z + 2 * (qy * qz + qw * qx) * h;
      if (eye && (this.arr[o] - eye.x) ** 2 + (this.arr[o + 1] - eye.y) ** 2 + (this.arr[o + 2] - eye.z) ** 2 < NEAR * NEAR) this.arr[o + 1] = -1000;
      // (Turned from how it was laid, not from north: a wedge of a round tower looks its own way, and its flag still goes with the wind.)
      const [ax, ay, az, aw] = this.laid[i];
      this.arr[o + 4] = -qw * ax + qx * aw - qy * az + qz * ay;
      this.arr[o + 5] = -qw * ay + qx * az + qy * aw - qz * ax;
      this.arr[o + 6] = -qw * az - qx * ay + qy * ax + qz * aw;
      this.arr[o + 7] = qw * aw + qx * ax + qy * ay + qz * az;
    });
    this.dyn.needsUpdate = true;
  }

  dispose() {
    if (!this.mesh) return;
    this.root.remove(this.mesh);
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh = null;
    this.dyn = null;
  }
}
