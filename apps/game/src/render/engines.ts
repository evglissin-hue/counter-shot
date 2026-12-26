// The engines on the page (phase 5, 5.1): each machine drawn as it lies. While it throws, its arm, its box and what is in
// its sling or cup are where the sim has them; the rest of the time the arm is wound down again by its crew, by the reload.
// The sling is a rope of its own here: taut while the stone is in it, and cracking like a whip once it is not. Render only.
//
// A machine is: root (its foot, on the ground or a tower's top) > turn (it turns whole) > frame, winch and arm; the box
// hangs from the arm's end, upright.

import * as THREE from "three/webgpu";
import { normalLocal, positionLocal, texture, vertexColor } from "three/tsl";
import { CATAPULT, foreOf, isEngine, TREBUCHET, type EngineKind } from "@keepfall/content";
import { ENGINE_HEAP, ENGINE_STRIDE, EnginePhase, PROJECTILE_STRIDE, ProjectileKind } from "@keepfall/sim";
import { applyCloudShadow } from "./clouds";
import { ENGINE_SPLITS, WINCH_TURNS, wound } from "./crewLogic";
import { alongTo, boulderGeometry, catapultGeos, GREAT_HEAP, rockMaterial, rubbleGeos, trebuchetGeos, type EngineGeos } from "./engineModel";
import { grainRound, merge, paint, rod } from "./gunModel";
import { newCrewInfo, type Guns } from "./guns";
import { smooth01 } from "./recoilLogic";
import { TEAM_RGB } from "./teams";
import { boxUV } from "./tslUtils";

const X_AXIS = new THREE.Vector3(1, 0, 0);
/** Stones in flight or lying about at once: a trebuchet's, and a catapult's. */
const GREAT = 12, SMALL = 72;
/** Those that lie where they came to rest: the newest so many stay on the field. */
const LEFT = { great: 14, small: 144 };
/** A stone that has moved less than this between two pictures (m) for so many of them has come to rest. */
const REST = { step: 0.012, times: 12 };
/** Points of the sling's rope, counting both ends. */
const POINTS = 12;
/** Where a trebuchet's stone lies in its trough, along the machine (as the sim lays it). */
const TIP0 = { y: TREBUCHET.axle - Math.sin(TREBUCHET.back) * TREBUCHET.long, z: -Math.cos(TREBUCHET.back) * TREBUCHET.long };
const LIES = TIP0.z + Math.sqrt(TREBUCHET.sling ** 2 - (TIP0.y - TREBUCHET.stone.radius) ** 2);

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _none = new THREE.Matrix4().makeScale(0, 0, 0);

interface Machine {
  id: number;
  kind: EngineKind;
  root: THREE.Group;
  turn: THREE.Group;
  arm: THREE.Group;
  box: THREE.Group;
  winch: THREE.Group;
  winchAt: THREE.Vector3;
  fill: THREE.Mesh | null;
  /** The stones in it (one, or a cupful) and the ones waiting beside it. */
  held: THREE.InstancedMesh;
  heap: THREE.InstancedMesh;
  sling: THREE.InstancedMesh | null;
  pouch: THREE.Mesh | null;
  haul: THREE.Mesh | null;
  pennon: THREE.Mesh;
  staff: THREE.Vector3;
  /** The rope's points and where they were a step ago, in the machine's frame (x, y, z each); empty: lay it afresh. */
  rope: Float32Array;
  was: Float32Array;
  laid: boolean;
  /** What its arm and box lay at when it last threw (rad): where the crew take hold of it. */
  armLast: number;
  boxLast: number;
  armNow: number;
  boxNow: number;
  /** How full its box is drawn (0..1), and what is in it for the throw that is under way. */
  full: number;
  charge: number;
  phase: number;
  /** How far its arm is bent (m, ten metres out), and how fast that changes; the arm's own speed as last seen (rad/s), and whether it was still speeding up. */
  flex: number;
  flexV: number;
  spin: number;
  gaining: boolean;
  /** Knocked out: how far it has gone over (0: it stands, 1: it lies there), in time; `over` makes a fall of it. */
  wreck: number;
  /** Where great stones are counted: how many lie beside it, as they are drawn (the last of them rolls into its place). */
  lying: number;
}

/** One engine's share of a keyframe. */
export interface EngineState {
  armLast: number;
  boxLast: number;
  full: number;
  charge: number;
  wreck: number;
  flex: number;
  flexV: number;
}

/** All the engines, and how many thrown stones lay about the field. */
export interface EnginesState {
  list: EngineState[];
  left: [number, number];
}

/** Where a catapult's stones lie in its cup, in the arm's own frame (as the sim tips them in). */
function inCup(i: number, out: THREE.Vector3): THREE.Vector3 {
  const C = CATAPULT, r = C.stone.radius, cz = -C.arm - C.cup.out;
  const layer = Math.floor(i / 6), k = i - layer * 6, row = Math.floor(k / 3);
  return out.set(((k % 3) - 1) * r * 2.05, 0.12 + r + layer * 1.9 * r, cz + (row ? 1 : -1) * r * 1.02);
}

/**
 * An arm is a mast, and bends like one. How far it is bent while it is held drawn down (m, ten metres out), how much its
 * long end lags behind as it is flung round (m for each rad/s of speed it gains a second), the most it can bend, and how
 * fast it springs and how soon it is still again.
 */
const BEND = {
  trebuchet: { held: -0.24, lag: 0.075, most: 0.42, rate: 15, still: 1.7 },
  catapult: { held: -0.5, lag: 0.011, most: 1.5, rate: 38, still: 4.5 },
} as const;

/** Seconds a machine takes to go over, the share of them after which it is on the ground, and seconds to haul it up. */
const FALL = 0.95, DOWN = 0.7, HAUL = 1.8;
/** How far over it is: falling, faster and faster, with a little bounce at the foot of it; hauled up, evenly. */
function over(u: number, falling: boolean): number {
  if (!falling) return smooth01(u);
  return u < DOWN ? (u / DOWN) ** 2 : 1 - 0.07 * Math.sin((Math.PI * (u - DOWN)) / (1 - DOWN));
}

export class EngineModels {
  readonly root = new THREE.Group();
  private list: Machine[] = [];
  private rock: THREE.MeshStandardNodeMaterial;
  private cloth: THREE.MeshStandardNodeMaterial;
  private leather: THREE.MeshStandardNodeMaterial;
  /** The engines as the clock has them now (the page's timeline), and the one whose weight the player is choosing. */
  private data: Float32Array | null = null;
  private count = 0;
  private filling = { id: -1, n: 0 };
  private info = newCrewInfo();
  /** Stones on their way, a trebuchet's and a catapult's, and how each has turned so far (by shot and place in it). */
  private great: THREE.InstancedMesh;
  private small: THREE.InstancedMesh;
  /** Engines that came down on the ground since the page last looked: x, y, z and how big, four numbers each. */
  readonly crashes: number[] = [];
  /** Engines whose arm has just been brought up short, so that the whole frame jumps on its sills: x, y, z and how big. */
  readonly jumps: number[] = [];
  private turns = new Map<number, { q: THREE.Quaternion; x: number; y: number; z: number; seen: number; big: boolean; still: number }>();
  /** Stones the match has done with, that lie where they came down (great ones only where nobody fetches them). */
  private left: Record<"great" | "small", { mesh: THREE.InstancedMesh; n: number }>;
  private tick = 0;

  constructor(
    noise: THREE.Texture,
    private mats: { wood: THREE.Material; iron: THREE.Material; rope: THREE.Material },
  ) {
    this.root.name = "engines";
    this.rock = rockMaterial(noise);
    this.cloth = new THREE.MeshStandardNodeMaterial();
    this.cloth.name = "engine-pennon";
    this.cloth.side = THREE.DoubleSide;
    this.cloth.roughness = 0.9;
    this.cloth.colorNode = vertexColor();
    applyCloudShadow(this.cloth, { snow: false, fire: 0.1 });
    this.leather = new THREE.MeshStandardNodeMaterial();
    this.leather.name = "engine-pouch";
    this.leather.colorNode = vertexColor().rgb.mul(texture(noise, boxUV(positionLocal, normalLocal).mul(1.4)).g.mul(0.7).add(0.6));
    this.leather.side = THREE.DoubleSide;
    this.leather.roughness = 0.95;
    applyCloudShadow(this.leather, { snow: false, fire: 0.1 });
    this.great = this.rocks(this.root, TREBUCHET.stone.radius, GREAT);
    this.small = this.rocks(this.root, CATAPULT.stone.radius, SMALL);
    this.great.count = this.small.count = 0;
    this.left = { great: { mesh: this.rocks(this.root, TREBUCHET.stone.radius, LEFT.great), n: 0 }, small: { mesh: this.rocks(this.root, CATAPULT.stone.radius, LEFT.small), n: 0 } };
    this.sweep();
  }

  /** The field cleared of what was thrown (another match, or another moment of this one). */
  sweep() {
    this.turns.clear();
    for (const L of Object.values(this.left)) L.n = L.mesh.count = 0;
  }

  private leave(t: { q: THREE.Quaternion; x: number; y: number; z: number; big: boolean }) {
    const L = this.left[t.big ? "great" : "small"], cap = t.big ? LEFT.great : LEFT.small;
    // (A little into the ground: it is heavy, and it has rained.)
    L.mesh.setMatrixAt(L.n % cap, _m.compose(_a.set(t.x, t.y - (t.big ? 0.12 : 0.03), t.z), t.q, _s.setScalar(1)));
    L.mesh.count = Math.min(cap, ++L.n);
    L.mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * The stones that have been thrown (PROJECTILE_STRIDE each, the page's own between two frames). They roll the way they go:
   * in the air slowly, as the sling set them turning; on the ground as fast as they travel.
   */
  flying(proj: Float32Array, count: number) {
    let a = 0, b = 0;
    this.tick++;
    for (let i = 0; i < count; i++) {
      const o = i * PROJECTILE_STRIDE, kind = proj[o];
      if (kind < ProjectileKind.Boulder) continue;
      const big = kind === ProjectileKind.Boulder, n = big ? a : b;
      if (n >= (big ? GREAT : SMALL)) continue;
      const key = proj[o + 1] * 64 + (big ? 0 : n % 64), x = proj[o + 2], y = proj[o + 3], z = proj[o + 4];
      let t = this.turns.get(key);
      if (!t) this.turns.set(key, (t = { q: new THREE.Quaternion().setFromEuler(_e.set(key * 1.3, key * 0.7, key * 2.1)), x, y, z, seen: 0, big, still: 0 }));
      const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz);
      t.still = d < REST.step && Math.abs(y - t.y) < REST.step ? t.still + 1 : 0;
      if (d > 1e-4) {
        // Up crossed with the way it goes: the axis a wheel rolling that way turns about.
        const steep = Math.abs(y - t.y) > d * 0.35 ? 0.3 : 1;
        t.q.premultiply(_q.setFromAxisAngle(_a.set(dz / d, 0, -dx / d), Math.min(1.2, (d / proj[o + 5]) * steep)));
      }
      t.x = x;
      t.y = y;
      t.z = z;
      t.seen = this.tick;
      _m.compose(_a.set(x, y, z), t.q, _s.setScalar(1));
      if (big) this.great.setMatrixAt(a++, _m);
      else this.small.setMatrixAt(b++, _m);
    }
    for (const [m, n] of [[this.great, a], [this.small, b]] as const) {
      if (n || m.count) m.instanceMatrix.needsUpdate = true;
      m.count = n;
    }
    if (this.turns.size > a + b) {
      let counted = false;
      for (let k = 0; this.data && k < this.count; k++) if (this.data[k * ENGINE_STRIDE + ENGINE_HEAP] >= 0) counted = true;
      for (const [k, t] of this.turns) {
        if (t.seen === this.tick) continue;
        this.turns.delete(k);
        if (t.still >= REST.times && !(t.big && counted)) this.leave(t);
      }
    }
  }

  /** Every engine there is among these slots (called again when a slot is armed or emptied). */
  build(slots: Array<{ id: number; weapon: string; empty?: boolean; x: number; z: number; baseYaw: number; floor: number }>) {
    const want = slots.filter((e) => !e.empty && (e.weapon === "trebuchet" || e.weapon === "catapult"));
    if (want.length === this.list.length && want.every((e, i) => this.list[i].id === e.id && this.list[i].kind === e.weapon && Math.abs(this.list[i].root.position.y - e.floor) < 1e-3)) return;
    this.clear();
    for (const e of want) this.list.push(this.make(e.id, e.weapon as EngineKind, e.x, e.floor, e.z, e.baseYaw));
  }

  get any(): boolean {
    return this.list.length > 0;
  }

  private mesh(parent: THREE.Object3D, geos: THREE.BufferGeometry[], mat: THREE.Material): THREE.Mesh | null {
    const g = merge(geos);
    if (!g) return null;
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private rocks(parent: THREE.Object3D, r: number, n: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(boulderGeometry(r, 3, r > 0.3 ? 3 : 1), this.rock, n);
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    for (let i = 0; i < n; i++) m.setMatrixAt(i, _none);
    parent.add(m);
    return m;
  }

  private make(id: number, kind: EngineKind, x: number, y: number, z: number, yaw: number): Machine {
    const big = kind === "trebuchet", G: EngineGeos = big ? trebuchetGeos() : catapultGeos(), M = this.mats;
    const root = new THREE.Group(), turn = new THREE.Group(), frame = new THREE.Group(), arm = new THREE.Group(), box = new THREE.Group(), winch = new THREE.Group();
    root.name = `engine-${id}-${kind}`;
    root.position.set(x, y, z);
    turn.rotation.y = yaw;
    frame.position.z = foreOf(kind);
    root.add(turn);
    turn.add(frame);
    this.mesh(frame, G.frame.wood, M.wood);
    this.mesh(frame, G.frame.iron, M.iron);
    this.mesh(frame, G.frame.rope, M.rope);
    arm.position.set(0, big ? TREBUCHET.axle : CATAPULT.axle, 0);
    this.mesh(arm, G.arm.wood, M.wood);
    this.mesh(arm, G.arm.iron, M.iron);
    this.mesh(arm, G.arm.rope, M.rope);
    winch.position.set(...G.winchAt);
    this.mesh(winch, G.winch.wood, M.wood);
    this.mesh(winch, G.winch.iron, M.iron);
    this.mesh(winch, G.winch.rope, M.rope);
    frame.add(arm, winch, box);
    this.mesh(box, G.box.wood, M.wood);
    this.mesh(box, G.box.iron, M.iron);
    const fill = big ? this.mesh(box, rubbleGeos(1.02), this.rock) : null;
    const held = this.rocks(frame, big ? TREBUCHET.stone.radius : CATAPULT.stone.radius, big ? 1 : CATAPULT.stones);
    // (What waits beside it lies on the ground, whatever becomes of the machine.)
    const ground = new THREE.Group();
    ground.position.z = foreOf(kind);
    turn.add(ground);
    const heap = this.rocks(ground, big ? TREBUCHET.stone.radius : CATAPULT.stone.radius * 1.15, G.heap.length);
    G.heap.forEach((p, i) => heap.setMatrixAt(i, _m.compose(_a.set(...p), _q.setFromEuler(new THREE.Euler(i * 1.3, i * 2.1, i * 0.7)), _s.setScalar(0.92 + ((i * 37) % 10) * 0.016))));
    heap.instanceMatrix.needsUpdate = true;
    let sling: THREE.InstancedMesh | null = null, pouch: THREE.Mesh | null = null, haul: THREE.Mesh | null = null;
    if (big) {
      const g = new THREE.CylinderGeometry(0.035, 0.035, 1, 5, 1);
      g.rotateX(Math.PI / 2);
      sling = new THREE.InstancedMesh(ropePaint(g, TREBUCHET.sling / (POINTS - 1)), M.rope, (POINTS - 1) * 2);
      sling.castShadow = true;
      sling.frustumCulled = false;
      frame.add(sling);
      pouch = new THREE.Mesh(pouchGeometry(TREBUCHET.stone.radius), this.leather);
      pouch.castShadow = true;
      frame.add(pouch);
    }
    {
      const g = new THREE.CylinderGeometry(big ? 0.045 : 0.022, big ? 0.045 : 0.022, 1, 5, 1);
      g.rotateX(Math.PI / 2);
      haul = new THREE.Mesh(ropePaint(g, big ? 5 : 2.5), M.rope);
      haul.castShadow = true;
      frame.add(haul);
    }
    const pennon = new THREE.Mesh(pennonGeometry(z < -75 ? 1 : 0, big ? 2.1 : 1.1), this.cloth);
    pennon.frustumCulled = false;
    this.root.add(root, pennon);
    const loaded = big ? -TREBUCHET.back : 0;
    return {
      id, kind, root, turn, arm, box, winch, winchAt: new THREE.Vector3(...G.winchAt), fill, held, heap, sling, pouch, haul, pennon, staff: new THREE.Vector3(...G.staff),
      rope: new Float32Array(POINTS * 3), was: new Float32Array(POINTS * 3), laid: false,
      flex: 0, flexV: 0, spin: 0, gaining: false,
      armLast: big ? Math.PI / 2 : CATAPULT.stop, boxLast: 0, armNow: loaded, boxNow: 0, full: 0.4, charge: 0.4, phase: EnginePhase.Rest, wreck: 0, lying: -1,
    };
  }

  /** The engines at the page's clock (timeline.engines). */
  set(data: Float32Array, count: number) {
    this.data = data;
    this.count = count;
  }

  /** The weight going into the box of the engine the player rides (0..1), or -1: nothing is being loaded. */
  load(id: number, n: number) {
    this.filling.id = n >= 0 ? id : -1;
    this.filling.n = n;
  }

  /** The tip of the arm and what its sling holds, in the world: for the page's camera and sounds (null: no such engine). */
  tip(id: number, out: THREE.Vector3): THREE.Vector3 | null {
    const m = this.list.find((x) => x.id === id);
    if (!m) return null;
    return m.arm.localToWorld(out.set(0, 0, m.kind === "trebuchet" ? -TREBUCHET.long : -CATAPULT.arm));
  }

  /** A frame: `dt` seconds of the renderer's clock, where each stands in its reload and which way it points (the guns'), and the wind (m/s). */
  update(dt: number, now: number, guns: Guns, wind: { x: number; z: number }) {
    for (const m of this.list) {
      const big = m.kind === "trebuchet";
      const i = this.rowOf(m.id), D = this.data;
      const seen = guns.crewInfo(m.id, this.info, 2), stage = guns.stage(m.id), out = guns.isOut(m.id);
      m.phase = i >= 0 && D ? D[i + 1] : EnginePhase.Rest;
      const loaded = big ? -TREBUCHET.back : 0, S = ENGINE_SPLITS[m.kind], armWas = m.armNow;
      let held = 0;
      if (i >= 0 && D && m.phase !== EnginePhase.Rest) {
        m.turn.rotation.y = D[i + 2];
        m.charge = D[i + 3];
        m.armLast = m.armNow = 2 * Math.atan2(D[i + 5], D[i + 6]);
        m.boxLast = m.boxNow = 2 * Math.atan2(D[i + 7], D[i + 8]);
        held = D[i + 9];
        m.full += (m.charge - m.full) * Math.min(1, dt * 12);
      } else {
        if (seen) m.turn.rotation.y = this.info.yaw;
        const w = stage >= 1 ? 1 : wound(m.kind, stage);
        m.armNow = m.armLast + (loaded - m.armLast) * w;
        m.boxNow += (-m.boxNow * 3) * Math.min(0.3, dt);
        // Half of what is in the box comes out again while they wind it down; what goes in for the next throw is the gunner's to say.
        const want = this.filling.id === m.id ? this.filling.n : stage >= 1 ? Math.min(m.full, 0.45) : m.full + (0.25 - m.full) * smooth01((stage - S.wind[0]) / 0.2) * Math.min(1, dt * 3);
        m.full += (want - m.full) * Math.min(1, dt * (this.filling.id === m.id ? 14 : 4));
      }
      // Knocked out, it goes over on its side: slowly, then all at once, and its arm comes off the axle. Its crew haul it up again.
      const was = m.wreck;
      m.wreck = out ? Math.min(1, m.wreck + dt / FALL) : Math.max(0, m.wreck - dt / HAUL);
      if (out && was < DOWN && m.wreck >= DOWN) this.crashes.push(m.root.position.x, m.root.position.y, m.root.position.z, big ? 1 : 0.45);
      const w = over(m.wreck, out), frame = m.arm.parent!, lean = -w * (big ? 0.6 : 0.42), foot = big ? 2.2 : 0.75;
      frame.rotation.z = lean;
      frame.position.set(foot - foot * Math.cos(lean), -foot * Math.sin(lean), foreOf(m.kind));
      const lay = big ? m.armNow + (-0.66 - m.armNow) * w : m.armNow + (0.2 - m.armNow) * w - (this.filling.id === m.id ? this.filling.n * 0.05 : 0);
      m.arm.rotation.set(lay, w * (big ? 0.12 : -0.35), w * (big ? 0.5 : 0.4));
      m.arm.position.set(w * (big ? 1.1 : 0.3), (big ? TREBUCHET.axle : CATAPULT.axle) - w * (big ? 2.7 : 0.35), 0);
      if (big) {
        // The box hangs from the pin at the arm's end.
        _a.set(0, 0, TREBUCHET.short).applyAxisAngle(X_AXIS, lay);
        const y = m.arm.position.y + _a.y;
        m.box.position.set(w * 0.5, y + (1.45 - y) * w, _a.z + w * 0.7);
        m.box.rotation.set(m.boxNow * (1 - w), w * 0.3, w * 0.28);
        const f = m.fill!;
        f.position.y = -TREBUCHET.hang - 0.9;
        f.scale.y = 0.35 + 1.45 * Math.max(0, Math.min(1, m.full));
      }
      const drawn = stage >= 1 ? 1 : wound(m.kind, stage);
      this.spring(m, dt, m.phase !== EnginePhase.Rest, drawn, dt > 0 ? (m.armNow - armWas) / dt : 0);
      m.winch.rotation.x = -drawn * WINCH_TURNS[m.kind] * Math.PI * 2;
      const stones = i >= 0 && D && big ? D[i + ENGINE_HEAP] : -1;
      this.hold(m, i, held, stones === 0 ? 0 : stage, S.load);
      if (big) this.pile(m, stones, m.phase === EnginePhase.Rest && stage >= S.load[0], dt);
      if (m.sling) this.whip(m, held > 0 || (m.phase === EnginePhase.Rest && stage >= S.load[1]), dt);
      this.rein(m, stage >= S.wind[0] && m.phase === EnginePhase.Rest && !out, big);
      this.fly(m, now, wind);
    }
  }

  /** The arm bends: held down it is a drawn bow, flung round its end lags behind, brought up short it whips on, and it takes a while to be still. */
  private spring(m: Machine, dt: number, thrown: boolean, drawn: number, spin: number) {
    const B = BEND[m.kind];
    if (dt > 0 && dt <= 0.25) {
      const gain = thrown ? (spin - m.spin) / dt : 0, to = Math.max(-B.most, Math.min(B.most, thrown ? -gain * B.lag : B.held * drawn));
      // Brought up short: the box at the bottom of its fall, the arm against its beam.
      if (thrown && m.gaining && gain < -4) this.jumps.push(m.root.position.x, m.root.position.y, m.root.position.z, m.kind === "trebuchet" ? 1 : 0.5);
      m.gaining = thrown && (gain > 1 || (m.gaining && gain >= -4));
      const n = Math.ceil(dt * 120), h = dt / n;
      for (let i = 0; i < n; i++) {
        m.flexV += (B.rate * B.rate * (to - m.flex) - 2 * B.still * m.flexV) * h;
        m.flex = Math.max(-B.most * 1.4, Math.min(B.most * 1.4, m.flex + m.flexV * h));
      }
    }
    m.spin = thrown ? spin : 0;
    for (const o of m.arm.children) {
      const p = (o as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute, straight = (o.userData.straight ??= Float32Array.from({ length: p.count }, (_, i) => p.getY(i))) as Float32Array;
      if (Math.abs(m.flex - ((o.userData.flex as number | undefined) ?? 0)) < 5e-4) continue;
      o.userData.flex = m.flex;
      for (let i = 0; i < p.count; i++) p.setY(i, straight[i] + bent(m.flex, p.getZ(i)));
      p.needsUpdate = true;
    }
  }

  private rowOf(id: number): number {
    if (!this.data) return -1;
    for (let k = 0; k < this.count; k++) if (this.data[k * ENGINE_STRIDE] === id) return k * ENGINE_STRIDE;
    return -1;
  }

  /** What is in the sling or the cup: where the sim has it while it is thrown, where the crew have laid it otherwise. */
  private hold(m: Machine, row: number, held: number, stage: number, load: readonly [number, number]) {
    const big = m.kind === "trebuchet", n = big ? 1 : CATAPULT.stones, D = this.data;
    for (let k = 0; k < n; k++) {
      let shown = false;
      if (held > k && D && row >= 0) {
        _a.set(D[row + 12 + k * 3], D[row + 13 + k * 3], D[row + 14 + k * 3]);
        shown = true;
      } else if (m.phase === EnginePhase.Rest && m.wreck < 0.5) {
        const u = stage >= 1 ? 1 : (stage - load[0]) / (load[1] - load[0]);
        if (big && u > 0) {
          // Rolled in from the side, over the rail.
          const t = smooth01(u);
          _a.set(3.4 * (1 - t), TREBUCHET.stone.radius + 0.34 * Math.sin(Math.min(1, t * 1.25) * Math.PI) * (t > 0.55 ? 1 : 0.4), LIES - 1.1 * (1 - t));
          shown = true;
        } else if (!big && u * n > k) {
          inCup(k, _a);
          _a.y += bent(m.flex, _a.z);
          _a.applyAxisAngle(X_AXIS, m.arm.rotation.x);
          _a.y += m.arm.position.y;
          shown = true;
        }
      }
      if (!shown) m.held.setMatrixAt(k, _none);
      else m.held.setMatrixAt(k, _m.compose(_a, _q.setFromEuler(_e.set(k * 1.7 + (big ? -_a.x * 1.6 : 0), k * 2.3, k)), _s.setScalar(1)));
    }
    m.held.instanceMatrix.needsUpdate = true;
  }

  /** The great stones beside it: a handful for show where nobody counts them; else as many as there are (less the one in the sling), each new one rolled in from the field. */
  private pile(m: Machine, stones: number, loaded: boolean, dt: number) {
    const G = GREAT_HEAP, want = stones < 0 ? 6 : Math.min(G.length, Math.max(0, stones - (loaded ? 1 : 0)));
    if (m.lying < 0 || dt > 0.25) m.lying = want;
    else if (m.lying === want) return;
    else m.lying = m.lying > want ? want : Math.min(want, m.lying + dt * 0.7);
    G.forEach((p, k) => {
      const u = m.lying - k;
      if (u <= 0) return m.heap.setMatrixAt(k, _none);
      const far = 1 - smooth01(Math.min(1, u)), s = 0.92 + ((k * 37) % 10) * 0.016;
      m.heap.setMatrixAt(k, _m.compose(_a.set(p[0] + far * 4.5, p[1] - far * Math.max(0, p[1] - 0.5), p[2] + far * 1.5), _q.setFromEuler(_e.set(k * 1.3, k * 2.1, k * 0.7 + far * 8)), _s.setScalar(s)));
    });
    m.heap.instanceMatrix.needsUpdate = true;
  }

  /** The sling: a rope from the arm's tip to the stone, or to nothing (the end that is still made fast) once the stone has gone. */
  private whip(m: Machine, stone: boolean, dt: number) {
    const P = m.rope, W = m.was, N = POINTS, len = TREBUCHET.sling / (N - 1);
    _a.set(0, bent(m.flex, -TREBUCHET.long), -TREBUCHET.long).applyAxisAngle(X_AXIS, m.arm.rotation.x);
    _a.y += m.arm.position.y;
    if (stone) {
      m.held.getMatrixAt(0, _m);
      _b.setFromMatrixPosition(_m);
    }
    if (!m.laid || dt > 0.25) {
      for (let k = 0; k < N; k++) {
        const u = k / (N - 1);
        if (stone) _d.lerpVectors(_a, _b, u);
        else _d.set(_a.x, _a.y - u * TREBUCHET.sling, _a.z);
        P.set([_d.x, _d.y, _d.z], k * 3);
      }
      W.set(P);
      m.laid = true;
    }
    const steps = Math.max(1, Math.min(6, Math.round(dt * 120))), h = dt / steps;
    for (let s = 0; s < steps; s++) {
      // (With no time passed, as in a picture taken of a match that stands still, it only stays made fast at its ends.)
      for (let k = 1; k < N && dt > 0; k++) {
        const o = k * 3;
        for (let c = 0; c < 3; c++) {
          const v = (P[o + c] - W[o + c]) * 0.995;
          W[o + c] = P[o + c];
          P[o + c] += v - (c === 1 ? 9.81 * h * h : 0);
        }
      }
      for (let it = 0; it < 14; it++) {
        P.set([_a.x, _a.y, _a.z], 0);
        if (stone) P.set([_b.x, _b.y, _b.z], (N - 1) * 3);
        for (let k = 0; k < N - 1; k++) {
          const a = k * 3, b = a + 3;
          const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.hypot(dx, dy, dz) + 1e-6;
          if (d <= len) continue;
          const g = (d - len) / d, wa = k === 0 ? 0 : 0.5, wb = k === N - 2 && stone ? 0 : k === 0 ? 1 : 0.5;
          P[a] += dx * g * wa;
          P[a + 1] += dy * g * wa;
          P[a + 2] += dz * g * wa;
          P[b] -= dx * g * wb;
          P[b + 1] -= dy * g * wb;
          P[b + 2] -= dz * g * wb;
        }
        for (let k = 1; k < N; k++) if (P[k * 3 + 1] < 0.12) P[k * 3 + 1] = 0.12;
      }
    }
    // Two ropes, side by side, that part to go round the stone.
    const r = TREBUCHET.stone.radius * 0.72, S = m.sling!;
    for (let side = 0; side < 2; side++) {
      const x = side ? 1 : -1;
      for (let k = 0; k < N - 1; k++) {
        const u0 = Math.max(0, (k - (N - 4)) / 3), u1 = Math.max(0, (k + 1 - (N - 4)) / 3), wide = stone ? r : 0.05;
        _d.set(P[k * 3] + x * (0.03 + wide * u0), P[k * 3 + 1], P[k * 3 + 2]);
        _s.set(P[k * 3 + 3] + x * (0.03 + wide * u1), P[k * 3 + 4], P[k * 3 + 5]).sub(_d);
        const l = _s.length() || 1e-6;
        alongTo(_q, _s.multiplyScalar(1 / l));
        _d.addScaledVector(_s, l / 2);
        S.setMatrixAt(side * (N - 1) + k, _m.compose(_d, _q, _s.set(1, 1, l)));
      }
    }
    S.instanceMatrix.needsUpdate = true;
    const e = (N - 1) * 3, pouch = m.pouch!;
    pouch.position.set(P[e], P[e + 1], P[e + 2]);
    _d.set(P[e - 3] - P[e], P[e - 2] - P[e + 1], P[e - 1] - P[e + 2]).normalize();
    alongTo(pouch.quaternion, _d);
    pouch.scale.setScalar(stone ? 1 : 0.55);
    S.visible = pouch.visible = m.wreck < 0.5;
  }

  /** The hauling rope from the winch to the arm, while it is being wound down or is held down. */
  private rein(m: Machine, on: boolean, big: boolean) {
    const h = m.haul!;
    h.visible = on;
    if (!on) return;
    _a.copy(m.winchAt);
    _a.y += big ? 0.2 : 0.1;
    const at = big ? -6.6 : -2.7;
    _b.set(0, (big ? -0.18 : -0.1) + bent(m.flex, at), at).applyAxisAngle(X_AXIS, m.arm.rotation.x);
    _b.y += m.arm.position.y;
    _d.subVectors(_b, _a);
    const l = _d.length() || 1e-6;
    alongTo(h.quaternion, _d.multiplyScalar(1 / l));
    h.position.copy(_a).addScaledVector(_d, l / 2);
    h.scale.set(1, 1, l);
  }

  /** The pennon on its staff: out along the wind, hanging when there is none. */
  private fly(m: Machine, now: number, wind: { x: number; z: number }) {
    m.root.updateWorldMatrix(true, true);
    m.arm.parent!.localToWorld(m.pennon.position.copy(m.staff));
    const v = Math.hypot(wind.x, wind.z), out = Math.min(1, v / 5);
    m.pennon.rotation.y = Math.atan2(-wind.z, wind.x);
    const p = m.pennon.geometry.attributes.position as THREE.BufferAttribute, n = p.count / 2, len = m.pennon.geometry.userData.len as number;
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1), wave = Math.sin(u * 5.2 - now * (5 + v * 1.1)) * 0.11 * len * u * (0.35 + out);
      const x = u * len * (0.25 + 0.75 * out), y = -u * u * len * 0.8 * (1 - out) + wave * 0.35;
      const tall = 0.3 * len * (1 - u) + 0.012;
      p.setXYZ(k * 2, x, y, wave);
      p.setXYZ(k * 2 + 1, x, y - tall, wave * 0.8);
    }
    p.needsUpdate = true;
    m.pennon.geometry.computeVertexNormals();
    m.pennon.visible = m.wreck < 0.6;
  }

  captureState(): EnginesState {
    return { list: this.list.map((m) => ({ armLast: m.armLast, boxLast: m.boxLast, full: m.full, charge: m.charge, wreck: m.wreck, flex: m.flex, flexV: m.flexV })), left: [this.left.great.n, this.left.small.n] };
  }

  restoreState(state: EnginesState | undefined) {
    // (What was in the air then and is not now has not come to rest: nothing is left of it.)
    this.turns.clear();
    if (state) {
      this.left.great.mesh.count = Math.min(LEFT.great, (this.left.great.n = state.left[0]));
      this.left.small.mesh.count = Math.min(LEFT.small, (this.left.small.n = state.left[1]));
    }
    state?.list.forEach((s, i) => {
      const m = this.list[i];
      if (!m) return;
      Object.assign(m, s);
      m.boxNow = 0;
      m.spin = 0;
      m.gaining = false;
      m.laid = false;
    });
  }

  private clear() {
    for (const m of this.list) {
      m.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      m.held.dispose();
      m.heap.dispose();
      m.sling?.dispose();
      m.pennon.geometry.dispose();
      this.root.remove(m.root, m.pennon);
    }
    this.list = [];
  }

  dispose() {
    this.clear();
    for (const m of [this.great, this.small, this.left.great.mesh, this.left.small.mesh]) {
      m.geometry.dispose();
      m.dispose();
    }
    for (const m of [this.rock, this.cloth, this.leather]) m.dispose();
  }
}

const _e = new THREE.Euler();

/** How far a bent arm is off the straight, z metres along it (its short end and its iron hardly give). */
const bent = (flex: number, z: number): number => (z < 0 ? flex * z * z * 0.01 : 0);

/**
 * What a great stone lies in, r its radius: a cradle of hide about the side it is flung by (-z, away from the rope), hemmed
 * with cord, and a net of cords from the hem in to where the sling's two ropes meet (+z).
 */
function pouchGeometry(r: number): THREE.BufferGeometry {
  const R = r * 1.09, hide = new THREE.SphereGeometry(R, 16, 6, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48), HIDE = [0.058, 0.034, 0.019] as const, CORD = [0.4, 0.3, 0.16] as const;
  hide.rotateX(Math.PI / 2);
  const out = [paint(hide, ...HIDE)], hem = new THREE.TorusGeometry(R, 0.026, 5, 20);
  hem.translate(0, 0, -R * 0.06);
  out.push(paint(hem, ...CORD));
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * Math.PI * 2, from = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, -R * 0.06), over = new THREE.Vector3(Math.cos(a) * R * 0.76, Math.sin(a) * R * 0.76, R * 0.7);
    out.push(paint(rod(from, over, 0.017, 5), ...CORD), paint(rod(over, new THREE.Vector3(Math.sign(Math.cos(a)) * R * 0.44, 0, R * 1.6), 0.017, 5), ...CORD));
  }
  return merge(out)!;
}

/** A rope's rod, painted (the rope material wants a vertex colour, and to know how its strands lie; `len`: metres of rope its length stands for). */
function ropePaint(g: THREE.BufferGeometry, len: number): THREE.BufferGeometry {
  grainRound(g, len, 0, 0);
  g.deleteAttribute("uv");
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
}

/** A long pennon in a side's colour, pale along its middle, `len` long: a strip of quads whose places `fly` writes. */
function pennonGeometry(team: 0 | 1, len: number): THREE.BufferGeometry {
  const n = 9, g = new THREE.BufferGeometry(), idx: number[] = [], col = new Float32Array(n * 2 * 3), c = TEAM_RGB[team];
  for (let k = 0; k < n; k++) {
    if (k < n - 1) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 2, k * 2 + 1, k * 2 + 3);
    for (let s = 0; s < 2; s++) for (let q = 0; q < 3; q++) col[(k * 2 + s) * 3 + q] = c[q] * (s ? 0.72 : 1);
  }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 2 * 3), 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.userData.len = len;
  return g;
}

/** Is this slot an engine's? (For the page: what it draws and says differs.) */
export { isEngine };
