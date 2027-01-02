// The machines of rope and spring (phase 5, 5.5) as they stand and move: the
// springald on its foot, the harpoon on its sledge with the drum behind it, the
// rope from there to whatever the dart is in, and every bolt that sticks
// somewhere. The sim says where things are (lines.ts LINE_STRIDE, bolts.ts
// BOLT_STRIDE, guns as ever); the reload's stage says where string, slide, crank
// and the next bolt are (springLogic.ts); this draws them (springModel.ts,
// ropeLine.ts). Render only.
//
// A machine is: root (its pivot) > stand (set up once) and tip (it goes over by
// itself) > turn (from side to side) > head (up and down) > arms, slide.

import type { Material } from "three/webgpu";
import * as THREE from "three/webgpu";
import { BOLT, LINE, LINE_GROUND, isBolt, isLine, type WeaponKind } from "@keepfall/content";
import { BOLT_STRIDE, LINE_STRIDE, LineNews, LineState, PROJECTILE_STRIDE, ProjectileKind } from "@keepfall/sim";
import { alongTo } from "./engineModel";
import { grainRound, merge, paint } from "./gunModel";
import { RopeLine, lineMaterial, type RopeLay } from "./ropeLine";
import { DART_RING, GUIDE, THROAT, boltGeos, coilGeo, dartGeos, harpoonGeos, springaldGeos, type SpringGeos } from "./springModel";
import { smooth01 } from "./recoilLogic";
import { CRANK, DRUM, armAngle, bowOf, carriedAt, crankAt, drumLead, drumRadius, drumTurn, laidAt, sagOf, sheds, shiver, slideAt, stringAt, type Bow } from "./springLogic";

export interface SpringSlot {
  id: number;
  weapon: WeaponKind;
  empty?: boolean;
  x: number;
  y: number;
  z: number;
  baseYaw: number;
  /** What it stands on (m), and how far before its middle the wall under it ends (null: no wall). */
  floor: number;
  end?: number | null;
}

/** How one stands at a moment: where it points, its reload's stage, the seconds since its last shot, how far that has thrown it back (m); knocked out, and how it lies then. */
export interface SpringPose {
  yaw: number;
  pitch: number;
  stage: number;
  age: number;
  back: number;
  out: boolean;
  fell: boolean;
  /** Where the gun it is to the match has got to on its way down (guns.ts): its root and what tips over on it. */
  root: THREE.Object3D | null;
  tip: THREE.Object3D | null;
}

/** What the crew of a harpoon have to do with its rope now (crewLogic.ts). */
export interface Haul {
  /** LineState, and the strain of what snaps it (0 to 1). */
  state: number;
  strain: number;
  /** They wind, by their captain's word or by themselves. */
  winds: boolean;
  /** How far the bars have turned (rad), and how fast (rad/s). */
  bars: number;
  rate: number;
  /** Seconds since something gave, or the rope parted, and how hard (0: nothing has). */
  since: number;
  jolt: number;
  /** How far over the whole of it lies, knocked off its sledge (0: it stands). */
  wreck: number;
  /** How far they have come to the bars since the dart struck (0 clear of them, 1 at them). */
  near: number;
}

interface Machine {
  slot: SpringSlot;
  bow: Bow;
  line: boolean;
  tilts: boolean;
  root: THREE.Group;
  tip: THREE.Group;
  turn: THREE.Group;
  head: THREE.Group;
  arms: [THREE.Object3D, THREE.Object3D];
  slide: THREE.Object3D;
  crank: THREE.Object3D;
  coil: THREE.Mesh | null;
  /** The bolt or the dart that is laid next, on its way from the rack to the groove; the slack between the dart and the eye. */
  bolt: THREE.Mesh;
  hank: THREE.Mesh | null;
  cords: Cords;
  rope: RopeLine | null;
  lay: RopeLay | null;
  haul: Haul;
  /** The rope's own swing: how deep it hangs and how fast that changes; how much was out when last seen; the row's own numbers. */
  sag: number;
  sagV: number;
  out: number;
  far0: number;
  row: Float32Array;
  live: boolean;
  /** The crank's turn at the stage last seen (rad), and how far over it lies (0 to 1). */
  was: number;
  wreck: number;
  out1: boolean;
  pitch: number;
}

const Z = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _m = new THREE.Matrix4();
/** Bolts stuck about the field, and bolts and darts in the air or at the end of a rope, at once. */
const STUCK = 40, FLYING = 12, DARTS = 8;
/** The least a bolt is drawn in the air and where it sticks: half its width, as a share of the picture's height; and how much longer than it is it looks at full speed. */
const LEAST = { air: 0.0011, stuck: 0.0006 }, STREAK = 0.55;
/** The string and the cords that haul it: how thick they are on a springald. */
const STRING = 0.0155;
/** Seconds a harpoon takes to go over, and to be hauled up again; where on its carriage it goes over (the foot of one cheek: x, y). */
const FALLS = 0.85, HAULED = 1.7, FOOT = { x: 1.16, y: -1.42 };
/** How far over it is, `u` of its time gone: falling, faster and faster, and once up again off the ground; hauled up, evenly. */
const over = (u: number, falling: boolean): number => (!falling ? smooth01(u) : u < 0.72 ? (u / 0.72) ** 2 : 1 - 0.07 * Math.sin((Math.PI * (u - 0.72)) / 0.28));
/** No drum is seen to turn faster than this (rad/s): in, and out. */
const SPIN = { in: 15, out: 34 };

/** Cords that run straight from one thing that moves to another, all in one mesh whose ends are written when they move. */
class Cords {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private nor: Float32Array;
  private geo = new THREE.BufferGeometry();

  constructor(private r: number[], material: Material) {
    const n = r.length * 2 * 7, col = new Float32Array(n * 3).fill(0.92), lay = new Float32Array(n * 4), idx: number[] = [];
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    r.forEach((_, c) => {
      for (let e = 0; e < 2; e++) for (let k = 0; k < 7; k++) {
        const o = (c * 2 + e) * 7 + k;
        lay.set([0.01 + e * 1.1, k / 6, 0, 0], o * 4);
        if (!e && k < 6) idx.push(o, o + 1, o + 7, o + 1, o + 8, o + 7);
      }
    });
    for (const [name, a] of [["position", this.pos], ["normal", this.nor]] as const) {
      const b = new THREE.BufferAttribute(a, 3);
      b.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, b);
    }
    this.geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute("aGrain", new THREE.BufferAttribute(lay, 4));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** The c-th runs from a to b (b the same as a: it is not there). */
  set(c: number, a: THREE.Vector3, b: THREE.Vector3) {
    _d.subVectors(b, a);
    const on = _d.lengthSq() > 1e-8;
    if (on) _d.normalize();
    _s.crossVectors(_d, Math.abs(_d.y) > 0.9 ? Z : UP).normalize();
    const vx = _d.y * _s.z - _d.z * _s.y, vy = _d.z * _s.x - _d.x * _s.z, vz = _d.x * _s.y - _d.y * _s.x, r = on ? this.r[c] : 0;
    for (let e = 0; e < 2; e++) for (let k = 0; k < 7; k++) {
      const o = ((c * 2 + e) * 7 + k) * 3, q = (k / 6) * Math.PI * 2, x = Math.cos(q), y = Math.sin(q), p = e ? b : a, nx = _s.x * x + vx * y, ny = _s.y * x + vy * y, nz = _s.z * x + vz * y;
      this.pos[o] = p.x + nx * r;
      this.pos[o + 1] = p.y + ny * r;
      this.pos[o + 2] = p.z + nz * r;
      this.nor[o] = nx;
      this.nor[o + 1] = ny;
      this.nor[o + 2] = nz;
    }
  }
  done() {
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
  }
  dispose() {
    this.geo.dispose();
  }
}

/** The slack of a harpoon's rope while its dart lies ready: out of the eye, back along the rail in a bight, to the ring. */
function hankGeo(b: Bow): THREE.BufferGeometry {
  const ring = b.drawn + 0.04 + LINE.length - DART_RING, pts = [[GUIDE[0], GUIDE[1], GUIDE[2] - 0.05], [0.02, -0.2, GUIDE[2] + 0.07], [0.13, -0.19, GUIDE[2] + 0.1], [0.215, -0.13, GUIDE[2] - 0.06], [0.215, -0.045, 1.5], [0.2, 0.01, 0.9], [0.205, 0.012, 0.5], [0.16, 0.03, 0.12], [0.085, 0.03, ring + 0.05], [0.03, 0.055, ring]].map((p) => new THREE.Vector3(...(p as [number, number, number])));
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.028, 6);
  return paint(grainRoundTube(g, 3.4), 0.95, 0.92, 0.86);
}
const grainRoundTube = (g: THREE.BufferGeometry, len: number) => {
  // (A tube's uv runs along it first.)
  const out = grainRound(g, len, 0, 0, true);
  out.deleteAttribute("uv");
  return out;
};

export class Springs {
  readonly root = new THREE.Group();
  private list: Machine[] = [];
  /** Machines that have just gone over on the ground: x, y, z and how big, four numbers each (the renderer throws up the dust). */
  readonly crashes: number[] = [];
  private stuck: THREE.InstancedMesh;
  private air: THREE.InstancedMesh;
  private darts: THREE.InstancedMesh;
  private lineMat: THREE.Material;
  private eye = new THREE.Vector3();
  private focal = 2;
  private rows = new Float32Array(STUCK * BOLT_STRIDE);
  private stuckN = 0;
  private now = 0;
  /** What flies, as the page last told. */
  private proj: Float32Array | null = null;
  private projN = 0;

  constructor(private mats: { wood: Material; iron: Material; rope: Material }, noise: THREE.Texture, private groundAt: (x: number, z: number) => number) {
    this.root.name = "springs";
    this.lineMat = lineMaterial(noise);
    const many = (geos: THREE.BufferGeometry[], n: number, name: string) => {
      const m = new THREE.InstancedMesh(merge(geos)!, mats.wood, n);
      m.name = name;
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      return m;
    };
    this.stuck = many(boltGeos(), STUCK, "bolts");
    // (In the air a bolt is a dark line and no more.)
    this.air = many(boltGeos().map((g) => dim(g, 0.42)), FLYING, "bolts-flying");
    this.darts = many(dartGeos(), DARTS, "darts");
  }

  /** Every one of them there is among these slots (called again when a slot is armed or emptied). */
  build(slots: readonly SpringSlot[]) {
    const want = slots.filter((e) => !e.empty && (isBolt(e.weapon) || isLine(e.weapon)));
    if (want.length === this.list.length && want.every((e, i) => this.list[i].slot.id === e.id && this.list[i].slot.weapon === e.weapon && Math.abs(this.list[i].slot.floor - e.floor) < 1e-3 && Math.abs(this.list[i].slot.y - e.y) < 1e-3)) return;
    this.clear();
    this.list = want.map((slot) => this.make(slot));
  }

  get any(): boolean {
    return this.list.length > 0;
  }

  private mesh(parent: THREE.Object3D, geos: THREE.BufferGeometry[], mat: Material, shadow = true): THREE.Mesh {
    const g = merge(geos), m = new THREE.Mesh(g ?? new THREE.BufferGeometry(), mat);
    m.visible = !!g;
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private make(slot: SpringSlot): Machine {
    const line = isLine(slot.weapon), bow = bowOf(slot.weapon), G: SpringGeos = line ? harpoonGeos() : springaldGeos(slot.y - slot.floor, slot.end ?? null), M = this.mats, k = bow.arm / 0.74;
    const root = new THREE.Group(), stand = new THREE.Group(), tip = new THREE.Group(), turn = new THREE.Group(), head = new THREE.Group();
    root.name = `spring-${slot.id}-${slot.weapon}`;
    root.position.set(slot.x, slot.y, slot.z);
    stand.rotation.y = slot.baseYaw;
    root.add(stand, tip);
    tip.add(turn);
    turn.add(head);
    for (const [into, of] of [[stand, G.stand], [turn, G.turn], [head, G.head]] as const) {
      this.mesh(into, of.wood, M.wood);
      this.mesh(into, of.iron, M.iron, into !== stand);
    }
    const armGeo = merge(G.arm)!, arms = [1, -1].map((s) => {
      const m = new THREE.Mesh(armGeo, M.wood);
      m.position.set(s * bow.x, 0, bow.z);
      m.castShadow = m.receiveShadow = true;
      head.add(m);
      return m;
    }) as unknown as [THREE.Object3D, THREE.Object3D];
    const slide = this.mesh(head, G.slide, M.wood), crank = this.mesh(G.tilts ? head : turn, G.crank, M.wood);
    crank.position.set(...G.crankAt);
    const bolt = this.mesh(root, line ? dartGeos() : boltGeos(), M.wood);
    const cords = new Cords(line ? [STRING * k, STRING * k, 0.02, 0.0001] : [STRING, STRING, 0.01, 0.01], M.rope);
    head.add(cords.mesh);
    let coil: THREE.Mesh | null = null, rope: RopeLine | null = null, lay: RopeLay | null = null, hank: THREE.Mesh | null = null;
    if (line) {
      coil = new THREE.Mesh(coilGeo(), M.wood);
      coil.castShadow = coil.receiveShadow = true;
      crank.add(coil);
      hank = new THREE.Mesh(hankGeo(bow), M.rope);
      hank.castShadow = hank.receiveShadow = true;
      head.add(hank);
      rope = new RopeLine(this.lineMat, this.groundAt);
      lay = { drum: new THREE.Vector3(), throat: new THREE.Vector3(), eye: new THREE.Vector3(), ring: null, sag: 0, hum: 0, gone: 0, runs: 0, whip: 0, sheds: 0 };
      this.root.add(rope.mesh);
    }
    this.root.add(root);
    return {
      slot, bow, line, tilts: G.tilts, root, tip, turn, head, arms, slide, crank, coil, bolt, hank, cords, rope, lay,
      haul: { state: LineState.Coiled, strain: 0, winds: false, bars: 0.35, rate: 0, since: 1e6, jolt: 0, wreck: 0, near: 1 },
      sag: 0, sagV: 0, out: 0, far0: 1, row: new Float32Array(LINE_STRIDE), live: false, was: 0, wreck: 0, out1: false, pitch: 0,
    };
  }

  private of(id: number): Machine | undefined {
    return this.list.find((k) => k.slot.id === id);
  }

  /** What a harpoon's crew have on their hands (null: no harpoon). */
  haulOf(id: number): Haul | null {
    const m = this.of(id);
    return m && m.line ? m.haul : null;
  }

  /** Where the rope leaves a harpoon, or the bolt a springald (world), and the way it points: for the page's muzzle. */
  muzzle(id: number, out: THREE.Vector3): boolean {
    const m = this.of(id);
    if (!m) return false;
    m.head.updateWorldMatrix(true, false);
    out.set(0, 0, m.line ? 1.9 : 1.05).applyMatrix4(m.head.matrixWorld);
    return true;
  }

  /** How one stands now: everything on it that moves is laid where it is at this moment of its reload. */
  aim(id: number, p: SpringPose) {
    const m = this.of(id);
    if (!m) return;
    const B = m.bow, k = B.arm / 0.74;
    // A harpoon whose rope is out has nothing in its groove and its string hangs, whatever the clock of its reload says.
    const stage = m.live ? 0 : p.stage, age = m.live ? Math.max(p.age, 0.5) : p.age;
    if (!m.line && p.root && p.tip) {
      m.root.position.copy(p.root.position);
      m.root.quaternion.copy(p.root.quaternion);
      m.tip.position.copy(p.tip.position);
      m.tip.quaternion.copy(p.tip.quaternion);
    }
    m.out1 = p.out;
    // Knocked over, a harpoon's carriage slides off its sledge and lies there on one cheek, its nose down and its arms anyhow.
    const w = m.line ? over(m.wreck, p.out) : 0, lean = -0.62 * w;
    if (m.line) m.turn.position.set((FOOT.x - FOOT.x * Math.cos(lean) + FOOT.y * Math.sin(lean)) * Math.cos(p.yaw), FOOT.y - FOOT.y * Math.cos(lean) - FOOT.x * Math.sin(lean) - 0.34 * w, -(FOOT.x - FOOT.x * Math.cos(lean) + FOOT.y * Math.sin(lean)) * Math.sin(p.yaw));
    m.turn.rotation.set(0, p.yaw + 0.16 * w, lean, "YXZ");
    m.head.rotation.x = -p.pitch * (1 - w) + 0.3 * w;
    m.head.position.z = -p.back;
    m.pitch = p.pitch;
    const z = stringAt(B, stage, age), a = armAngle(B, z);
    m.arms[0].rotation.set(0, a - 0.5 * w, 0.3 * w);
    m.arms[1].rotation.set(0, Math.PI - a - 0.35 * w, 0.42 * w);
    const at = slideAt(B, stage), y = 0.026 * k;
    m.slide.position.set(0, m.line ? 0.045 : 0, at);
    // The string, from either arm to the claw that has it or across from arm to arm.
    const tx = B.x + B.arm * Math.cos(a), tz = B.z - B.arm * Math.sin(a), sy = m.line ? 0.05 : y;
    _b.set(0, sy, z + 0.012);
    m.cords.set(0, _a.set(tx, 0, tz), _b);
    m.cords.set(1, _a.set(-tx, 0, tz), _b);
    // What hauls the slide.
    const tail = at - 0.345 * (m.line ? 1.5 : 1);
    if (m.line) {
      // (Down to the drum behind; it lies slack along the rail while nobody draws.)
      const draws = stage >= B.splits.out[0] && !m.live && stage < 1;
      _b.set(0, DRUM.y + 0.3, DRUM.z + 0.3).applyAxisAngle(X, p.pitch);
      m.cords.set(2, _a.set(0, 0.05, tail), draws ? _b : _a);
      m.cords.set(3, _a, _a);
    } else for (const s of [0, 1]) m.cords.set(2 + s, _a.set(s ? -0.022 : 0.022, 0.012, tail), _b.set(s ? -0.03 : 0.03, CRANK.y + 0.06, CRANK.z));
    m.cords.done();
    const turned = crankAt(B, stage);
    if (!m.line) m.crank.rotation.x = CRANK.from + turned;
    else {
      if (!m.live && Math.abs(turned - m.was) < 2) m.haul.bars += turned - m.was;
      m.crank.rotation.x = m.haul.bars;
    }
    m.was = turned;
    this.lays(m, stage, p.yaw);
  }

  private way: number[] = [0, 0, 0, 0, 0];
  /** The next bolt: on the rack, in somebody's hands, in its groove (crewLogic.ts has his hands on it by the same numbers). */
  private lays(m: Machine, stage: number, yaw: number) {
    const u = laidAt(m.bow, stage), L = m.line ? LINE.length : BOLT.length;
    m.bolt.visible = u >= 0 && !m.live && m.wreck < 0.3;
    if (m.hank) m.hank.visible = u >= 1 && !m.live;
    if (!m.bolt.visible) return;
    const W = carriedAt(m.line ? "harpoon" : "springald", u, m.slot.baseYaw - yaw, m.pitch, this.way);
    m.bolt.quaternion.setFromEuler(_e.set(W[3], yaw + W[4], 0, "YXZ"));
    m.bolt.position.set(W[0], W[1], W[2]).applyAxisAngle(UP, yaw);
    // (Its point is its origin.)
    m.bolt.position.add(_d.set(0, 0, L / 2).applyQuaternion(m.bolt.quaternion));
    if (m.tip.quaternion.w !== 1) {
      m.bolt.position.applyQuaternion(m.tip.quaternion).add(m.tip.position);
      m.bolt.quaternion.premultiply(m.tip.quaternion);
    }
  }

  /** The ropes that are out, at the page's clock. */
  setLines(rows: Float32Array, count: number) {
    for (const m of this.list) {
      if (!m.line) continue;
      let at = -1;
      for (let i = 0; i < count; i++) if (rows[i * LINE_STRIDE] === m.slot.id) at = i * LINE_STRIDE;
      m.live = at >= 0;
      if (at >= 0) m.row.set(rows.subarray(at, at + LINE_STRIDE));
    }
  }

  /** News of a rope (EventKind.Line): what it told, and where the dart was. */
  news(id: number, news: number) {
    const m = this.of(id);
    if (!m || !m.line || !m.rope || !m.lay) return;
    const H = m.haul, R = m.row;
    if (news === LineNews.Fast) m.rope.clear();
    else if (news === LineNews.Gives || news === LineNews.Fells) {
      H.since = 0;
      H.jolt = 0.55 + 0.45 * Math.min(1, R[9] / 0.7);
      m.lay.whip = 0.5 + R[9];
    } else if (news === LineNews.Snaps || news === LineNews.Cut) {
      H.since = 0;
      H.jolt = news === LineNews.Snaps ? 1 : 0.35 + 0.6 * R[9];
      this.ends(m);
      if (m.lay.ring) m.rope.part(m.lay.eye, m.lay.ring, m.sag, R[9]);
      m.far0 = this.away(m);
    }
  }

  /** How far off the dart of its rope is (m). */
  private away(m: Machine): number {
    return Math.max(1, Math.hypot(m.row[3] - m.slot.x, m.row[4] - m.slot.y, m.row[5] - m.slot.z));
  }

  /** Where the rope's near ends are, in the world, by how the machine lies now. */
  private ends(m: Machine) {
    const S = m.lay!, turn = drumTurn(m.out), r = drumRadius(m.out);
    m.head.updateWorldMatrix(true, false);
    S.eye.set(...GUIDE).applyMatrix4(m.head.matrixWorld);
    S.throat.set(...THROAT).applyMatrix4(m.head.matrixWorld);
    // Off the top of the drum, where a line from the throat just touches it.
    _a.set(...THROAT).applyEuler(m.head.rotation).add(m.head.position);
    const dy = _a.y - DRUM.y, dz = _a.z - DRUM.z, D = Math.max(r + 0.01, Math.hypot(dy, dz)), c = r / D, s = Math.sqrt(1 - c * c), ey = dy / D, ez = dz / D;
    S.drum.set(drumLead(turn), DRUM.y + r * (ey * c + ez * s), DRUM.z + r * (ez * c - ey * s)).applyMatrix4(m.turn.matrixWorld);
  }

  /** The bolts that stick somewhere. */
  setBolts(rows: Float32Array, count: number) {
    this.stuckN = Math.min(STUCK, count);
    this.rows.set(rows.subarray(0, this.stuckN * BOLT_STRIDE));
  }

  /** What flies (PROJECTILE_STRIDE each, the page's own between two frames). */
  flying(proj: Float32Array, count: number) {
    this.proj = proj;
    this.projN = count;
  }

  /** A frame: `dt` seconds of the renderer's clock, `now` that clock. */
  update(dt: number, now: number, camera: THREE.PerspectiveCamera) {
    this.now = now;
    this.eye.copy(camera.position);
    this.focal = camera.projectionMatrix.elements[5];
    let darts = 0;
    const dart = (x: number, y: number, z: number, way: THREE.Vector3, k: number) => {
      if (darts < DARTS) this.darts.setMatrixAt(darts++, this.thrown(x, y, z, way, k, 0.056, LEAST.stuck));
    };
    for (const m of this.list) {
      if (!m.line) continue;
      const was = m.wreck;
      m.wreck = m.out1 ? Math.min(1, m.wreck + dt / FALLS) : Math.max(0, m.wreck - dt / HAULED);
      m.haul.wreck = m.wreck;
      if (m.out1 && was < 0.72 && m.wreck >= 0.72) this.crashes.push(m.slot.x, m.slot.floor, m.slot.z, 0.8);
      this.hauls(m, dt, dart);
    }
    // The bolts that stick, and those in the air.
    for (let i = 0; i < this.stuckN; i++) {
      const o = i * BOLT_STRIDE, R = this.rows;
      this.stuck.setMatrixAt(i, this.thrown(R[o + 3], R[o + 4], R[o + 5], _b.set(R[o + 6], R[o + 7], R[o + 8]), 1, 0.033, LEAST.stuck, R[o]));
    }
    let air = 0;
    const P = this.proj;
    for (let i = 0; P && i < this.projN; i++) {
      const o = i * PROJECTILE_STRIDE, kind = P[o];
      if (kind !== ProjectileKind.Bolt && kind !== ProjectileKind.Dart) continue;
      _b.set(P[o + 6], P[o + 7], P[o + 8]);
      const v = _b.length() || 1;
      if (kind === ProjectileKind.Dart) {
        _b.multiplyScalar(1 / v);
        dart(P[o + 2] + _b.x * 0.3, P[o + 3] + _b.y * 0.3, P[o + 4] + _b.z * 0.3, _b, 1);
      } else if (air < FLYING) {
        _b.multiplyScalar(1 / v);
        this.air.setMatrixAt(air++, this.thrown(P[o + 2] + _b.x * 0.3, P[o + 3] + _b.y * 0.3, P[o + 4] + _b.z * 0.3, _b, 1 + STREAK * Math.min(1, v / 80), 0.033, LEAST.air));
      }
    }
    for (const [m, n] of [[this.stuck, this.stuckN], [this.air, air], [this.darts, darts]] as const) {
      if (n || m.count) m.instanceMatrix.needsUpdate = true;
      m.count = n;
    }
  }

  /** A bolt's place: its point here, lying along `way`, `long` times as long as it is; never finer than the eye can follow. */
  private thrown(x: number, y: number, z: number, way: THREE.Vector3, long: number, r: number, least: number, roll = 0): THREE.Matrix4 {
    _a.set(x, y, z);
    const k = Math.max(1, ((_a.distanceTo(this.eye) * 2) / this.focal) * (least / r));
    alongTo(_q, _d.copy(way).normalize());
    if (roll) _q.multiply(_r.setFromAxisAngle(Z, roll * 2.4));
    return _m.compose(_a, _q, _s.set(k, k, long));
  }

  /** A harpoon's drum and rope, by the row the match has of it. */
  private hauls(m: Machine, dt: number, dart: (x: number, y: number, z: number, way: THREE.Vector3, k: number) => void) {
    const S = m.lay!, H = m.haul, R = m.row, rope = m.rope!, was = m.out;
    H.since += dt;
    H.state = m.live ? R[1] : LineState.Coiled;
    H.strain = m.live ? R[9] : 0;
    H.winds = m.live && (R[1] === LineState.Back || (R[1] !== LineState.Out && R[13] > 0));
    // (They keep clear while it runs out, and are at the bars half a second after.)
    H.near = H.state === LineState.Out ? 0 : Math.min(1, H.near + (dt > 0.25 ? 1 : dt / 0.5));
    S.whip *= Math.exp(-dt * 3.2);
    S.ring = null;
    let home = 1;
    if (m.live) {
      const far = this.away(m), state = R[1];
      // (A new dart is out: what there was of the last rope is forgotten.)
      if (state === LineState.Out) rope.clear();
      _b.set(R[6], R[7], R[8]);
      if (_b.lengthSq() < 1e-6) _b.set(0, 0, 1);
      _b.normalize();
      if (state === LineState.Back) {
        // It comes home tail first, over the grass.
        _d.set(R[3] - m.slot.x, 0, R[5] - m.slot.z).normalize();
        _b.lerp(_d, 0.85).normalize();
        home = Math.min(1, far / m.far0);
      } else if (H.strain > 0.02) {
        // The harder it is hauled, the more it lies along the rope.
        _d.set(R[3] - m.slot.x, R[4] - m.slot.y, R[5] - m.slot.z).normalize();
        _b.lerp(_d, Math.min(0.55, H.strain * 0.8)).normalize();
      }
      const bite = state === LineState.Back ? 0.4 : state === LineState.Out ? 0.3 : LINE.bite, x = R[3] + _b.x * bite, y = R[4] + _b.y * bite, z = R[5] + _b.z * bite;
      if (!rope.parted) {
        if (state !== LineState.Out) dart(x, y, z, _b, 1);
        S.ring = this.ringAt.set(x - _b.x * DART_RING, y - _b.y * DART_RING, z - _b.z * DART_RING);
      }
      m.out = Math.min(LINE.rope, rope.parted ? far * 0.9 : state === LineState.Out ? far * 1.04 + 1.5 : state === LineState.Back ? far : Math.max(far * 0.98, R[12]));
      const pull = H.strain * LINE.snap, want = state === LineState.Out ? 0 : state === LineState.Back ? 1.6 : sagOf(far, R[12] || far, pull);
      // It does not come taut at once, and it bounces as it does.
      const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n, rate = 9 + 20 * H.strain;
      for (let i = 0; i < n && dt > 0; i++) {
        m.sagV += (rate * rate * (want - m.sag) - 2 * 0.24 * rate * m.sagV) * h;
        m.sag += m.sagV * h;
      }
      if (!(dt > 0) || dt > 0.25) m.sag = want;
      S.sag = m.sag;
      S.hum = state === LineState.Fast || state === LineState.Drag ? shiver(H.strain) : 0;
      S.gone = state === LineState.Back ? 0 : R[11];
      S.runs = state === LineState.Out ? 1 : 0;
      // (Coming taut it throws it all off at once.)
      S.sheds = state === LineState.Back || state === LineState.Out ? 0 : sheds(H.strain) * 34 + (m.sagV < -6 && H.strain > 0.03 ? 190 : 0);
    } else {
      m.out = 0;
      m.sag = m.sagV = 0;
      S.sag = S.hum = S.gone = S.runs = S.whip = S.sheds = 0;
      rope.clear();
    }
    // The drum turns as the rope goes out and comes in, as fast as the eye can take.
    const step = dt > 0 && dt < 0.25 ? drumTurn(m.out) - drumTurn(was) : 0, rate = dt > 0 ? Math.max(-SPIN.in, Math.min(SPIN.out, step / dt)) : 0;
    H.rate = m.live ? rate : 0;
    if (m.live) H.bars += rate * dt;
    m.crank.rotation.x = H.bars;
    const r = drumRadius(m.out);
    m.coil!.scale.set(1, r, r);
    this.ends(m);
    rope.update(dt, this.now, S, home);
  }
  private ringAt = new THREE.Vector3();

  private clear() {
    for (const m of this.list) {
      m.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      m.cords.dispose();
      this.root.remove(m.root);
      if (m.rope) {
        this.root.remove(m.rope.mesh);
        m.rope.dispose();
      }
    }
    this.list = [];
  }

  dispose() {
    this.clear();
    for (const m of [this.stuck, this.air, this.darts]) {
      m.geometry.dispose();
      m.dispose();
    }
    this.lineMat.dispose();
  }
}

const X = new THREE.Vector3(1, 0, 0);
const _e = new THREE.Euler();
void LINE_GROUND;
void ONE;

/** The same, darker. */
function dim(g: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const c = g.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  return g;
}
