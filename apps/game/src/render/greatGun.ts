// The great gun on the hill (5.9): a wrought iron bombard built of staves and hoops, lying in a sledge of two baulks on a
// round planked turntable. Render only: how it is laid and when it fires are the gun's own state (guns.ts); here it is only
// drawn and turned.
//
// The frame: the trunnions at the origin, the barrel along +z, the ground `HILL_MEN.y` below.

import * as THREE from "three/webgpu";
import { HILL_MEN, WEAPONS, hillAt } from "@keepfall/content";
import { STUFF } from "./gunMaterials";
import { block, box, cyl, merge, paint, profileExtrude } from "./gunModel";

type Geo = THREE.BufferGeometry;

/** How fast it is turned when nobody rides it (rad/s): six men and two levers. */
export const TURN = 0.22;
/** ... and how fast it is elevated. */
export const ELEVATE = 0.2;
/** The muzzle and the breech's end (z), the bore's radius and how far in it goes. */
export const MUZZLE_Z = 3;
export const BREECH_Z = -2.05;
export const BORE_R = 0.6;
export const BORE_DEPTH = 1.45;
export const TRUNNION = HILL_MEN.y;
export const TURNTABLE_R = 2.6;
/** The turntable's deck, under the trunnions. */
export const DECK = -TRUNNION + 0.14;

/** Sides of the barrel: one for each stave. */
const STAVES = 18;
/** The elevating wedge stands here (z), this wide, and its top is flat at this height over the deck when the gun lies level. */
const WEDGE_Z = -1.35;
const CHAMBER_R = 0.5;

/** One point of a profile: radius, z, and how light the iron is there. */
type P = readonly [r: number, z: number, tone: number];

/** A profile swung about +z in flat facets, a stave to each, no two of one tone. Run it from the breech's middle out, forwards, and back down the bore. */
function swung(profile: ReadonlyArray<P>, vary = 0.2, sides = STAVES): Geo {
  const pos: number[] = [], col: number[] = [];
  for (let k = 0; k < sides; k++) {
    const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2;
    const k0 = 1 - vary / 2 + vary * (((k * 7) % 5) / 4);
    const put = (p: P, a: number) => {
      pos.push(Math.sin(a) * p[0], Math.cos(a) * p[0], p[1]);
      const t = p[2] > 0.2 ? p[2] * k0 : p[2];
      col.push(t, t, t);
    };
    for (let i = 0; i + 1 < profile.length; i++) {
      const p = profile[i], q = profile[i + 1];
      if (p[0] > 1e-4) {
        put(p, a0);
        put(q, a0);
        put(p, a1);
      }
      if (q[0] > 1e-4) {
        put(p, a1);
        put(q, a0);
        put(q, a1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** A raised hoop about a barrel of radius r at z: bright where it stands up. */
function hoop(z: number, r: number, half = 0.07, high = 0.075): Geo {
  return swung([[r - 0.01, z - half - 0.03, 0.8], [r + high, z - half + 0.015, 1.22], [r + high, z + half - 0.015, 1.22], [r - 0.01, z + half + 0.03, 0.8]], 0.08);
}

/** Make a geometry unindexed (so it merges with the flat facets) with what it has of colour and grain. */
const flat = (g: Geo): Geo => (g.index ? g.toNonIndexed() : g);
const join = (list: Geo[]): Geo => merge(list.map(flat))!;

/** The barrel and its powder chamber, with their hoops, lip, bore, trunnions and lifting rings. */
export function barrelGeometry(): Geo {
  const M = MUZZLE_Z, bottom = M - BORE_DEPTH, B = BREECH_Z;
  const body: P[] = [
    // The breech's end, then the chamber.
    [0, B, 0.8], [0.3, B, 0.9], [0.46, B + 0.02, 1.15], [CHAMBER_R, B + 0.1, 0.85], [CHAMBER_R, -0.66, 0.85],
    // The step up to the barrel.
    [0.6, -0.62, 0.7], [0.8, -0.55, 1.1], [0.8, -0.42, 0.9],
    [0.77, -0.38, 0.9], [0.77, M - 0.46, 0.9],
    // The moulded lip.
    [0.83, M - 0.4, 0.75], [0.86, M - 0.36, 1.15], [0.82, M - 0.32, 0.7], [0.9, M - 0.24, 1.1], [0.93, M - 0.14, 1.25], [0.9, M - 0.04, 1.15], [0.86, M, 1.25],
    // The mouth's face, and down the bore.
    [BORE_R + 0.07, M, 1.1], [BORE_R, M - 0.04, 0.55], [BORE_R, M - 0.3, 0.06], [BORE_R, bottom, 0.02], [0, bottom, 0.01],
  ];
  const list: Geo[] = [swung(body)];
  for (let z = -0.02; z < M - 0.6; z += 0.44) list.push(hoop(z, 0.77));
  for (const z of [B + 0.32, -1.3, -0.9]) list.push(hoop(z, CHAMBER_R, 0.06, 0.05));
  const tr = cyl(0.17, 0.17, 2.72, 10, 0, 0, 0);
  tr.rotateZ(Math.PI / 2);
  list.push(paint(tr, 1.1, 1.1, 1.1));
  for (const z of [-1.62, -1.1]) {
    const ring = new THREE.TorusGeometry(0.13, 0.035, 5, 10);
    ring.rotateY(Math.PI / 2);
    ring.translate(0, CHAMBER_R + 0.11, z);
    list.push(paint(ring, 1.15, 1.15, 1.15));
  }
  // The vent, on top of the chamber.
  list.push(paint(cyl(0.1, 0.07, 0.06, 8, 0, CHAMBER_R + 0.02, -1.82), 0.9, 0.9, 0.9));
  return join(list);
}

/** Every vertex simply painted (the wood material's "plain"). */
function plain(g: Geo, r: number, gr: number, b: number): Geo {
  const n = g.attributes.position.count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) a[i * 4 + 3] = STUFF.plain;
  g.setAttribute("aGrain", new THREE.BufferAttribute(a, 4));
  if (g.attributes.uv) g.deleteAttribute("uv");
  return paint(g, r, gr, b);
}

/** The sledge: its baulks and what ties them (wood), the straps, bolts and cap squares (iron). */
export function sledgeGeometry(): { wood: Geo; iron: Geo } {
  const wood: Geo[] = [], iron: Geo[] = [];
  const X = 1.1, high = 0.46, mid = DECK + high / 2, top = DECK + high;
  for (const s of [-1, 1]) {
    wood.push(block(0.44, high, 4.3, s * X, mid, -0.25, 0.05));
    // The cheek that carries a trunnion, and a knee before and behind it.
    wood.push(profileExtrude([[-0.62, top - 0.02], [0.62, top - 0.02], [0.3, 0.02], [-0.3, 0.02]], 0.34, s * X, 0.03));
    for (const z of [-1.85, -0.95, 0.85, 1.65]) {
      iron.push(box(0.49, 0.035, 0.11, s * X, top + 0.012, z));
      iron.push(box(0.035, high + 0.02, 0.11, s * (X + 0.232), mid, z));
      iron.push(cyl(0.045, 0.035, 0.06, 6, s * (X + 0.08), top + 0.05, z), cyl(0.045, 0.035, 0.06, 6, s * (X - 0.08), top + 0.05, z));
    }
    // The cap square over the trunnion, and its two bolts.
    const cap = new THREE.TorusGeometry(0.2, 0.045, 4, 8, Math.PI);
    cap.rotateY(Math.PI / 2);
    cap.translate(s * X, 0.01, 0);
    iron.push(paint(cap, 1.15, 1.15, 1.15));
    for (const z of [-0.25, 0.25]) iron.push(box(0.2, 0.05, 0.1, s * X, 0.04, z), cyl(0.04, 0.03, 0.09, 6, s * X, 0.09, z));
    // A ring at each end of the baulk, to haul it back by.
    for (const z of [-2.43, 1.93]) {
      const ring = new THREE.TorusGeometry(0.12, 0.028, 4, 10);
      ring.translate(s * X, mid - 0.04, z);
      iron.push(ring);
    }
  }
  // Cross timbers: low, under where the barrel and the breech come.
  wood.push(block(2.75, 0.24, 0.34, 0, DECK + 0.12, 1.5, 0.03));
  wood.push(block(2.75, 0.24, 0.34, 0, DECK + 0.12, -0.25, 0.03));
  wood.push(block(2.9, 0.34, 0.3, 0, DECK + 0.17, -2.33, 0.04));
  return { wood: join(wood), iron: join(iron) };
}

/** The elevating wedge, one metre high from its foot at y = 0: it is stretched to meet the chamber. */
export function wedgeGeometry(): Geo {
  const list: Geo[] = [profileExtrude([[-0.45, 0], [0.55, 0], [0.34, 1], [-0.27, 1]], 0.8, 0, 0.03)];
  list.push(block(1.05, 0.1, 0.2, 0, 0.3, 0.52, 0.02), block(0.5, 0.12, 0.24, 0, 0.9, -0.32, 0.02));
  return join(list);
}

/** How high the wedge stands when the barrel is laid at `pitch`: up to the chamber's underside, never under nothing. */
export function wedgeHeight(pitch: number): number {
  const under = WEDGE_Z * Math.tan(pitch) - CHAMBER_R / Math.cos(pitch);
  return Math.max(0.05, under - DECK);
}

/** The round turntable: planks side by side, a few chocks, and its iron rim (painted: one material for all of it). */
export function turntableGeometry(): Geo {
  const list: Geo[] = [], R = TURNTABLE_R, wide = 0.4, n = Math.ceil(R / wide), thick = DECK + TRUNNION;
  for (let i = -n; i < n; i++) {
    const x = (i + 0.5) * wide, edge = Math.abs(x) + wide / 2 - 0.02, half = Math.sqrt(Math.max(0, R * R - edge * edge * 0.92)) - 0.04;
    if (half < 0.3) continue;
    const k = 0.8 + (((i * 7 + 70) % 5) * 0.08);
    list.push(paint(box(wide - 0.015, thick, half * 2, x, DECK - thick / 2 - ((i + 9) % 3) * 0.004, 0), k, k * 0.97, k * 0.93));
  }
  // The rim: a band round the edge, with a bright upper corner.
  const ring = (r0: number, r1: number, y0: number, y1: number, c: number) => {
    const g = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], idx: number[] = [], seg = 40;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, s = Math.sin(a), q = Math.cos(a), ny = Math.abs(y1 - y0) < 1e-3 ? 1 : 0;
      pos.push(s * r0, y0, q * r0, s * r1, y1, q * r1);
      nor.push(ny ? 0 : s, ny, ny ? 0 : q, ny ? 0 : s, ny, ny ? 0 : q);
      if (k < seg) {
        const o = k * 2;
        idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
      }
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    return plain(g, c, c * 0.93, c * 0.87);
  };
  // (Wound so that each faces out, or up.)
  list.push(ring(R + 0.03, R + 0.03, -TRUNNION, DECK + 0.015, 0.05), ring(R + 0.03, R - 0.14, DECK + 0.015, DECK + 0.015, 0.075));
  for (let k = 0; k < 16; k++) {
    const a = ((k + 0.5) / 16) * Math.PI * 2;
    list.push(plain(cyl(0.05, 0.035, 0.05, 6, Math.sin(a) * (R - 0.07), DECK + 0.03, Math.cos(a) * (R - 0.07)), 0.16, 0.15, 0.14));
  }
  // Chocks and a lever left lying.
  for (const [x, z, ry] of [[1.62, 0.9, 0.3], [-1.6, -0.7, -0.2], [-1.75, 1.0, 0.8]] as const) list.push(block(0.26, 0.2, 0.5, x, DECK + 0.1, z, 0.04, 1.2, ry));
  list.push(block(0.11, 0.11, 2.4, 1.85, DECK + 0.06, -0.55, 0.02, 1.25, -0.2));
  return join(list);
}

/** The shortest way round from a to b (rad). */
const round = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const towards = (from: number, to: number, step: number) => from + Math.max(-step, Math.min(step, to - from));
const clampPitch = (p: number) => Math.max(WEAPONS.bombard.minPitch, Math.min(WEAPONS.bombard.maxPitch, p));

/** Blown off its bed: the muzzle down on the deck and the whole of it over on one side (rad), and how much of that way it goes in a second. */
const OFF = { pitch: -0.2, roll: 0.17, rate: 2.6 };

export class GreatGun {
  readonly root = new THREE.Group();
  private turn = new THREE.Group();
  private slide = new THREE.Group();
  private lift = new THREE.Group();
  private wedge: THREE.Mesh;
  private yaw = Math.PI / 2;
  private pitch: number = WEAPONS.bombard.restPitch;
  private toYaw = Math.PI / 2;
  private toPitch: number = WEAPONS.bombard.restPitch;
  /** How far it is off its bed (0 to 1), and whether it is to be. */
  private off = 0;
  private out = false;

  constructor(mats: { wood: THREE.Material; iron: THREE.Material; rope: THREE.Material }, groundAt: (x: number, z: number) => number) {
    this.root.name = "great-gun";
    this.root.visible = false;
    const h = hillAt();
    this.root.position.set(h.x, groundAt(h.x, h.z), h.z);
    this.turn.position.y = TRUNNION;
    const mesh = (g: Geo, m: THREE.Material, into: THREE.Group, name: string) => {
      const o = new THREE.Mesh(g, m);
      o.name = name;
      o.castShadow = o.receiveShadow = true;
      into.add(o);
      return o;
    };
    const sledge = sledgeGeometry();
    mesh(turntableGeometry(), mats.wood, this.turn, "great-gun-turntable");
    mesh(sledge.wood, mats.wood, this.slide, "great-gun-sledge");
    mesh(sledge.iron, mats.iron, this.slide, "great-gun-irons");
    this.wedge = mesh(wedgeGeometry(), mats.wood, this.slide, "great-gun-wedge");
    this.wedge.position.set(0, DECK, WEDGE_Z);
    mesh(barrelGeometry(), mats.iron, this.lift, "great-gun-barrel");
    this.slide.add(this.lift);
    this.turn.add(this.slide);
    this.root.add(this.turn);
    this.pose();
  }

  /** Is there a great gun in this battle. */
  show(on: boolean) {
    this.root.visible = on;
  }

  /** Which way it is to point (rad), how far it has rolled back (m); ridden: it follows at once, else it turns there no faster than TURN and elevates no faster than ELEVATE. `out`: knocked off its bed, until its crew has it back. */
  aim(yaw: number, pitch: number, back: number, ridden: boolean, out = false) {
    this.out = out;
    this.toYaw = yaw;
    this.toPitch = clampPitch(pitch);
    this.slide.position.z = -back;
    if (ridden) {
      this.yaw = yaw;
      this.pitch = this.toPitch;
      this.pose();
    }
  }

  /** Point there now, without turning (a new battle, a replay that jumps). */
  set(yaw: number, pitch: number) {
    this.yaw = this.toYaw = yaw;
    this.pitch = this.toPitch = clampPitch(pitch);
    this.slide.position.z = this.off = 0;
    this.out = false;
    this.pose();
  }

  update(dt: number) {
    const d = round(this.yaw, this.toYaw), off = this.out ? 1 : 0;
    if (d === 0 && this.pitch === this.toPitch && this.off === off) return;
    this.off = towards(this.off, off, OFF.rate * dt);
    this.yaw = Math.abs(d) <= TURN * dt ? this.toYaw : this.yaw + Math.sign(d) * TURN * dt;
    this.pitch = towards(this.pitch, this.toPitch, ELEVATE * dt);
    this.pose();
  }

  private pose() {
    this.turn.rotation.y = this.yaw;
    const pitch = this.pitch + (OFF.pitch - this.pitch) * this.off;
    this.lift.rotation.x = -pitch;
    this.lift.rotation.z = OFF.roll * this.off;
    this.wedge.scale.y = wedgeHeight(this.pitch);
    // (The wedge that held the breech is lying about somewhere.)
    this.wedge.visible = this.off < 0.5;
  }

  /** Its muzzle in the world now. */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    this.lift.updateWorldMatrix(true, false);
    return out.set(0, 0, MUZZLE_Z).applyMatrix4(this.lift.matrixWorld);
  }

  dispose() {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
