// The engines' machines (phase 5, 5.1): a trebuchet as an arm, a box and a
// stone in a sling, a catapult as an arm in a twisted rope with stones loose
// in its cup, all bodies and joints in the physics engine. Each throw is a
// small world of its own, made when the pin is pulled and gone when the arm
// has come to rest: seventy tonnes never share a solver with the masonry, a
// machine at rest costs nothing, and a throw is the same whenever it is thrown
// (it hangs on the weight, the winding and the moment of letting go alone).
// What is thrown is handed to the match's world where the machine let go of
// it, with the speed it had.
//
// Deterministic: Rapier's own arithmetic, and + - * / with core's sine.

import { boxOf, castleOfEmp, CATAPULT, ENGINE_GROUND, foreOf, HEAP, isEngine, TREBUCHET, twistOf, type CastleLayout, type Emplacement, type EngineKind } from "@keepfall/content";
import { dcos, dsin, dsqrt } from "@keepfall/core";
import type { Rapier } from "./castleSim";
import { ENGINE_HEAP, ENGINE_HOLDS, ENGINE_STRIDE, EnginePhase, EventKind } from "./frame";
import { mountFloor } from "./mounts";
import type { Terrain } from "./terrain";

type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;
type Joint = ReturnType<World["createImpulseJoint"]>;

const HZ = 60;
/** A machine's own parts meet nothing (group 2 with an empty mask). */
const APART = 0x00020000;
/** Below this speed (m/s) the way the stone goes says nothing yet. */
const MOVING = 6;
/** Ticks back a press may name (what the gunner saw is this old at the most, online). */
const PAST = 40;

/** Something thrown: where it is and how it goes, in the machine's own frame (x to the side, y up, z the way it throws). */
export interface Flung {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

/** How a machine lies (sine and cosine of half the turn of its arm about the axle, and of its box about its pin), and what is still in its sling or cup. */
export interface MachinePose {
  arm: [number, number];
  box: [number, number];
  held: Flung[];
}

/** One throw, from the pin to the arm at rest. */
export interface Throw {
  /** Ticks since the pin was pulled. */
  t: number;
  /** One tick: what left it, on the tick it leaves, else null. */
  step(): Flung[] | null;
  /** Everything it threw has gone. */
  readonly gone: boolean;
  /** The arm has come to rest: its crew take hold of it. */
  readonly rest: boolean;
  /** Let go of the sling (a catapult has none: nothing). */
  loose(angle: number): void;
  /** It was knocked out: whatever it holds goes now, as it is going. */
  break(): void;
  pose(): MachinePose;
  hashInto(out: number[]): void;
  free(): void;
}

/** Is the stone's way still above this angle (rad)? It turns from backwards over the top to forwards and down, so the angle only falls. (Lying still or barely moving it has no way yet: above.) */
function above(f: Flung, angle: number): boolean {
  if (f.vy * f.vy + f.vz * f.vz < MOVING * MOVING) return true;
  return f.vy * dcos(angle) - f.vz * dsin(angle) > 0;
}

const read = (b: Body): Flung => {
  const p = b.translation(), v = b.linvel();
  return { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z };
};

/** A trebuchet's throw. */
export class Swing implements Throw {
  private world: World;
  private arm: Body;
  private box: Body;
  private stone: Body | null;
  private rope: Joint;
  t = 0;
  private after = 0;
  /** The stone at the end of each tick while it is in the sling, newest last. */
  private past: Flung[] = [];
  /** The angle to let go at once the stone's way has come down to it (the sling slips by itself, unless someone lets go before). */
  private at: number = TREBUCHET.slips;
  private pressed = false;
  private broken = false;
  /** How fast the machine's own time runs (1: as the match's). */
  private rate = 1;

  constructor(R: Rapier, charge: number) {
    const T = TREBUCHET;
    const w = (this.world = new R.World({ x: 0, y: -9.81, z: 0 }));
    // (The trough the stone slides along.)
    w.createCollider(R.ColliderDesc.cuboid(4, 1, 40).setTranslation(0, -1, 0).setFriction(0.2));
    const frame = w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, T.axle, 0));
    // Its own +z runs to the short end. Drawn down behind: turned about x so the long end is under the level.
    const half = -T.back / 2, sb = dsin(T.back), cb = dcos(T.back);
    const arm = (this.arm = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, T.axle, 0).setRotation({ x: dsin(half), y: 0, z: 0, w: dcos(half) }).setCanSleep(false)));
    w.createCollider(R.ColliderDesc.cuboid(0.18, 0.18, (T.long + T.short) / 2).setTranslation(0, 0, (T.short - T.long) / 2).setMass(T.arm).setCollisionGroups(APART), arm);
    const tipY = T.axle - sb * T.long, tipZ = -cb * T.long, buttY = T.axle + sb * T.short, buttZ = cb * T.short;
    const box = (this.box = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, buttY - T.hang, buttZ).setCanSleep(false)));
    w.createCollider(R.ColliderDesc.cuboid(1.1, 0.9, 1.1).setMass(boxOf(charge)).setCollisionGroups(APART), box);
    const X = { x: 1, y: 0, z: 0 }, O = { x: 0, y: 0, z: 0 };
    w.createImpulseJoint(R.JointData.revolute(O, O, X), frame, arm, true);
    w.createImpulseJoint(R.JointData.revolute({ x: 0, y: 0, z: T.short }, { x: 0, y: T.hang, z: 0 }, X), arm, box, true);
    // The stone lies in its trough under the machine, the sling stretched to it.
    const r = T.stone.radius, drop = tipY - r;
    const stone = (this.stone = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, r, tipZ + dsqrt(T.sling * T.sling - drop * drop)).setCanSleep(false)));
    w.createCollider(R.ColliderDesc.ball(r).setMass(T.stone.mass).setFriction(0.2).setRestitution(0.1), stone);
    this.rope = w.createImpulseJoint(R.JointData.rope(T.sling, { x: 0, y: 0, z: -T.long }, O), arm, stone, true);
  }

  get gone(): boolean {
    return !this.stone;
  }

  get rest(): boolean {
    return this.after >= TREBUCHET.settle;
  }

  /** `angle` is the way the stone was going when the gunner pressed (rad above the level). That may be a few ticks ago: it goes from where he saw it. */
  loose(angle: number) {
    if (!this.stone || this.pressed) return;
    const T = TREBUCHET;
    this.pressed = true;
    this.at = angle > T.early ? T.early : angle < T.slips ? T.slips : angle;
  }

  break() {
    this.broken = true;
  }

  step(): Flung[] | null {
    const T = TREBUCHET;
    let left: Flung[] | null = null;
    // It hangs as the stone comes over, and gathers itself again once it has gone.
    const slow = this.stone && !above(read(this.stone), T.hangs.from) ? 1 / T.hangs.slow : 1;
    this.rate += (slow - this.rate) * 0.3;
    this.world.timestep = this.rate / (HZ * T.steps);
    if (this.stone && this.broken) left = this.go(read(this.stone));
    else if (this.stone) {
      // What the gunner saw is a few ticks old: back to the last one where the stone was still above that, and on from there as it would have flown.
      const n = this.past.length;
      if (this.pressed && n && !above(this.past[n - 1], this.at)) {
        let k = n - 1;
        while (k > 0 && !above(this.past[k], this.at)) k--;
        const f = this.past[k], s = (n - 1 - k) / HZ;
        left = this.go({ x: f.x, y: f.y + f.vy * s - 0.5 * 9.81 * s * s, z: f.z + f.vz * s, vx: f.vx, vy: f.vy - 9.81 * s, vz: f.vz });
      }
    }
    for (let i = 0; i < T.steps; i++) {
      this.world.step();
      if (!this.stone) continue;
      const f = read(this.stone);
      if (!above(f, this.at)) left = this.go(f);
    }
    if (this.stone) {
      this.past.push(read(this.stone));
      if (this.past.length > PAST) this.past.shift();
    } else this.after++;
    this.t++;
    return left;
  }

  private go(f: Flung): Flung[] {
    // It has gone to the match's world: here it is out of the way.
    this.world.removeImpulseJoint(this.rope, true);
    this.world.removeRigidBody(this.stone!);
    this.stone = null;
    this.arm.setAngularDamping(TREBUCHET.drag);
    this.box.setAngularDamping(TREBUCHET.drag);
    return [f];
  }

  pose(): MachinePose {
    const a = this.arm.rotation(), b = this.box.rotation();
    return { arm: [a.x, a.w], box: [b.x, b.w], held: this.stone ? [read(this.stone)] : [] };
  }

  hashInto(out: number[]) {
    const a = this.arm.rotation(), b = this.box.translation();
    out.push(this.t, this.after, this.at, this.rate, a.x, a.w, b.y, b.z);
    if (this.stone) {
      const f = read(this.stone);
      out.push(f.y, f.z, f.vy, f.vz);
    }
  }

  free() {
    this.world.free();
  }
}

/** A catapult's throw. */
export class Fling implements Throw {
  private world: World;
  private arm: Body;
  private stones: Body[] = [];
  t = 0;
  private after = 0;
  private met = 0;
  private broken = false;

  constructor(R: Rapier, charge: number) {
    const C = CATAPULT;
    const w = (this.world = new R.World({ x: 0, y: -9.81, z: 0 }));
    w.timestep = 1 / (HZ * C.steps);
    w.numSolverIterations = 8;
    w.createCollider(R.ColliderDesc.cuboid(20, 1, 40).setTranslation(0, -1, 0));
    const frame = w.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(0, C.axle, 0));
    // The arm lies back along -z, the cup at its end open upwards.
    const arm = (this.arm = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(0, C.axle, 0).setCanSleep(false).setCcdEnabled(true)));
    const part = (hx: number, hy: number, hz: number, x: number, y: number, z: number, m: number) => w.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setMass(m).setFriction(0.6), arm);
    const c = C.cup, cz = -C.arm - c.out;
    part(0.12, 0.12, C.arm / 2, 0, 0, -C.arm / 2, C.mass);
    part(c.half, 0.06, c.half, 0, 0.05, cz, 40);
    part(c.half, c.rim, 0.06, 0, 0.3, cz - c.half, 10);
    part(0.06, 0.22, c.half, c.half, 0.25, cz, 8);
    part(0.06, 0.22, c.half, -c.half, 0.25, cz, 8);
    const O = { x: 0, y: 0, z: 0 };
    const hinge = w.createImpulseJoint(R.JointData.revolute(O, O, { x: 1, y: 0, z: 0 }), frame, arm, true) as InstanceType<Rapier["RevoluteImpulseJoint"]>;
    hinge.setLimits(0, C.stop);
    // Its stones lie as they were tipped in: three across, two along, one layer on another.
    const r = C.stone.radius;
    for (let i = 0; i < C.stones; i++) {
      const layer = Math.floor(i / 6), k = i - layer * 6, row = Math.floor(k / 3);
      const b = w.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(((k % 3) - 1) * r * 2.05, C.axle + 0.12 + r + layer * 1.9 * r, cz + (row ? 1 : -1) * r * 1.02).setCanSleep(false));
      w.createCollider(R.ColliderDesc.ball(r).setMass(C.stone.mass).setFriction(0.6).setRestitution(0.05), b);
      this.stones.push(b);
    }
    for (let i = 0; i < 16; i++) w.step();
    hinge.configureMotorModel(R.MotorModel.ForceBased);
    hinge.configureMotorPosition(C.towards, twistOf(charge), 0);
  }

  get gone(): boolean {
    return !this.stones.length;
  }

  get rest(): boolean {
    return this.after >= CATAPULT.settle;
  }

  loose() {}

  break() {
    this.broken = true;
  }

  step(): Flung[] | null {
    const C = CATAPULT;
    for (let i = 0; i < C.steps; i++) this.world.step();
    this.t++;
    if (!this.stones.length) {
      this.after++;
      return null;
    }
    // Has the arm met its beam? (Its turn, as the sine of half of it.)
    if (this.arm.rotation().x >= dsin(C.stop / 2) - 0.02) this.met++;
    if (this.met <= C.clear && !this.broken) return null;
    const out = this.stones.map(read);
    for (const b of this.stones) this.world.removeRigidBody(b);
    this.stones = [];
    this.arm.setAngularDamping(C.drag);
    return out;
  }

  pose(): MachinePose {
    const a = this.arm.rotation();
    return { arm: [a.x, a.w], box: [0, 1], held: this.stones.map(read) };
  }

  hashInto(out: number[]) {
    const a = this.arm.rotation();
    out.push(this.t, this.after, this.met, a.x, a.w);
    for (const b of this.stones) {
      const f = read(b);
      out.push(f.x, f.y, f.z);
    }
  }

  free() {
    this.world.free();
  }
}

interface Machine {
  e: Emplacement;
  kind: EngineKind;
  /** What it stands on (m): a tower's top, or the ground. */
  floor: number;
  /** ... which is the ground: men go round it. */
  ground: boolean;
  throwing: Throw | null;
  yaw: number;
  charge: number;
  auto: boolean;
  /** The great stones beside it (-1: nobody counts them), and how long its crew have been digging for one. */
  stones: number;
  dug: number;
}

/** What leaves a machine this step, in the world: who threw it and each piece's place and speed. */
export interface Thrown {
  emplacement: number;
  auto: boolean;
  bits: Flung[];
  /** 5.4: a giant threw it: it passes by whatever moves in this collision group (himself). */
  past?: number;
}

/** Every engine of a battle that has any. */
export class Engines {
  private readonly list: Machine[] = [];

  constructor(
    private R: Rapier,
    layout: CastleLayout,
    emplacements: Emplacement[],
    terrain: Terrain,
    private emit: (kind: EventKind, a: number, b: number, c: number, d: number) => void,
    /** The great stones beside each castle's trebuchet, where they are counted. */
    stones?: readonly [number, number],
  ) {
    for (const e of emplacements) {
      if (!isEngine(e.weapon) || e.empty) continue;
      const top = mountFloor(layout, e), ground = top <= 0;
      this.list.push({ e, kind: e.weapon, floor: ground ? terrain.heightAt(e.x, e.z) : top, ground, throwing: null, yaw: e.baseYaw, charge: 0, auto: false, stones: stones && e.weapon === "trebuchet" ? stones[castleOfEmp(e)] : -1, dug: 0 });
    }
  }

  private of(emp: number): Machine | undefined {
    return this.list.find((m) => m.e.id === emp);
  }

  /** The ground those on it take up, for the nav grid: middle, the way it faces, half its width, and how far it goes before and behind. */
  footprints(): Array<{ x: number; z: number; yaw: number; half: number; front: number; back: number }> {
    return this.list.filter((m) => m.ground).map((m) => ({ x: m.e.x, z: m.e.z, yaw: m.e.baseYaw, ...ENGINE_GROUND[m.kind] }));
  }

  /** What an engine stands on (m). */
  floor(emp: number): number {
    return this.of(emp)?.floor ?? 0;
  }

  /** The great stones beside an engine (-1: nobody counts them). */
  stones(emp: number): number {
    return this.of(emp)?.stones ?? -1;
  }

  /** A great stone has come to rest on a castle's bank: onto its engine's heap (that engine's number; -1: it has none, or they are not counted). */
  give(castle: number, x: number, z: number): number {
    const m = this.list.find((m) => m.stones >= 0 && castleOfEmp(m.e) === castle);
    if (!m) return -1;
    m.stones++;
    m.dug = 0;
    this.emit(EventKind.Heap, m.e.id, m.stones, x, z);
    return m.e.id;
  }

  /** None beside it, and none in the air: its crew dig one out of the field. */
  dig(flying: boolean) {
    for (const m of this.list) {
      if (m.stones !== 0 || flying) m.dug = 0;
      else if (++m.dug >= HEAP.dig) this.give(castleOfEmp(m.e), 0, 0);
    }
  }

  /** Pull the pin. */
  pull(emp: number, yaw: number, charge: number, auto: boolean) {
    const m = this.of(emp);
    if (!m) return;
    m.throwing?.free();
    m.yaw = yaw;
    m.charge = charge;
    m.auto = auto;
    m.throwing = m.kind === "trebuchet" ? new Swing(this.R, charge) : new Fling(this.R, charge);
    if (m.stones > 0) m.stones--;
    this.emit(EventKind.Pin, emp, charge, auto ? 1 : 0, 0);
  }

  /** Let go of the sling, at the way the stone was going when the gunner pressed. */
  loose(emp: number, angle: number) {
    this.of(emp)?.throwing?.loose(angle);
  }

  /** Is something of this engine's still on its way up (its second press is open)? */
  swinging(emp: number): boolean {
    const t = this.of(emp)?.throwing;
    return !!t && !t.gone;
  }

  /** Knocked out: what it holds goes as it is going. */
  knocked(emp: number) {
    this.of(emp)?.throwing?.break();
  }

  /** One tick: everything that left a machine, in the world. */
  step(): Thrown[] {
    const out: Thrown[] = [];
    for (const m of this.list) {
      const t = m.throwing;
      if (!t) continue;
      const bits = t.step();
      if (bits) {
        const s = dsin(m.yaw), c = dcos(m.yaw), fore = foreOf(m.kind);
        out.push({
          emplacement: m.e.id,
          auto: m.auto,
          // Its z is the way it throws; its x lies to the left of that.
          bits: bits.map((f) => ({ x: m.e.x + (f.z + fore) * s + f.x * c, y: m.floor + f.y, z: m.e.z + (f.z + fore) * c - f.x * s, vx: f.vz * s + f.vx * c, vy: f.vy, vz: f.vz * c - f.vx * s })),
        });
      }
      if (t.rest) {
        t.free();
        m.throwing = null;
      }
    }
    return out;
  }

  /** For the page: every engine as it lies now. */
  collect(out: Float32Array): number {
    let n = 0;
    for (const m of this.list) {
      const o = n * ENGINE_STRIDE;
      if (o + ENGINE_STRIDE > out.length) break;
      out.fill(0, o, o + ENGINE_STRIDE);
      const t = m.throwing;
      out[o] = m.e.id;
      out[o + 1] = t ? (t.gone ? EnginePhase.After : EnginePhase.Throw) : EnginePhase.Rest;
      out[o + 2] = m.yaw;
      out[o + 3] = m.charge;
      out[o + 4] = m.floor;
      out[o + ENGINE_HEAP] = m.stones;
      if (t) {
        const p = t.pose();
        out[o + 5] = p.arm[0];
        out[o + 6] = p.arm[1];
        out[o + 7] = p.box[0];
        out[o + 8] = p.box[1];
        out[o + 9] = p.held.length;
        // How the first of them goes: the needle of the second press.
        if (p.held.length) {
          out[o + 10] = p.held[0].vy;
          out[o + 11] = p.held[0].vz;
        }
        for (let k = 0; k < p.held.length && k < ENGINE_HOLDS; k++) {
          out[o + 12 + k * 3] = p.held[k].x;
          out[o + 13 + k * 3] = p.held[k].y;
          out[o + 14 + k * 3] = p.held[k].z;
        }
      }
      n++;
    }
    return n;
  }

  hashInto(out: number[]) {
    for (const m of this.list) {
      out.push(m.e.id, m.yaw, m.charge, m.throwing ? 1 : 0, m.stones, m.dug);
      m.throwing?.hashInto(out);
    }
  }

  free() {
    for (const m of this.list) {
      m.throwing?.free();
      m.throwing = null;
    }
  }
}

/** A whole throw by itself: what leaves the machine for a charge (a trebuchet's sling let go when the stone's way is at `angle`), and after how many ticks. For the tables and the tests. */
export function throwOnce(R: Rapier, kind: EngineKind, charge: number, angle: number = TREBUCHET.best): { bits: Flung[]; t: number } {
  const s: Throw = kind === "trebuchet" ? new Swing(R, charge) : new Fling(R, charge);
  s.loose(angle);
  let bits: Flung[] | null = null;
  for (let i = 0; i < 8 * HZ && !bits; i++) bits = s.step();
  const t = s.t;
  s.free();
  return { bits: bits ?? [], t };
}
