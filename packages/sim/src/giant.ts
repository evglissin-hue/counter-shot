// A giant (phase 5, 5.4): eight metres of old stone, fifteen bodies on
// fourteen joints in the match's own world. Everything that happens to him
// happens to those bodies: there is no animation and no health.
//
// How he stands and walks. Each leg is a push: two equal and opposite forces,
// up on his hips and down on his foot, at the spot under his sole he stands
// on. So nothing holds him up but the ground, and with no foot on it he
// falls. The push points from that spot through his middle; where he puts the
// spot (inside the foot) and where he puts his next foot is all his balance
// is: he is a pendulum over his foot, falls away from it, and catches himself
// with the other. The motors in his joints only carry the legs along, swing
// the one in the air to its place and move his arms. One help is allowed him,
// a weight in his chest that turns him upright when his feet cannot
// (GIANT_POISE.gyro): it can turn him, never push him, and it works only
// while a sound leg stands on the ground. With a hand on a wall, a fist on
// the ground or a boulder to throw it does more (GIANT_HANDS.brace).
//
// Deterministic: Rapier's own arithmetic, and + - * / with core's sine and
// square root. What the engine reports is used in the engine's own order.

import { GIANT_CRASH, GIANT_GAIT, GIANT_GAZE, GIANT_HANDS, GIANT_HURT, GIANT_JOINTS, GIANT_PARTS, GIANT_POISE, GIANT_SWEEP, GIANT_TEMPER, GIANT_THROW, Joints, Limb } from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt } from "@keepfall/core";
import type { CastleSim, Rapier } from "./castleSim";
import { Cause, MinionState, type Minion, type Minions } from "./minions";

type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;
type Joint = ReturnType<World["createImpulseJoint"]>;
type Collider = ReturnType<World["createCollider"]>;
type Hinge = InstanceType<Rapier["RevoluteImpulseJoint"]>;
type Ball = InstanceType<Rapier["SphericalImpulseJoint"]>;

interface V { x: number; y: number; z: number }
interface Q { x: number; y: number; z: number; w: number }
const vec = (x: number, y: number, z: number): V => ({ x, y, z });
const add = (a: V, b: V): V => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a: V, k: number): V => ({ x: a.x * k, y: a.y * k, z: a.z * k });
/** a + b * k */
const mad = (a: V, b: V, k: number): V => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const mix = (a: V, b: V, k: number): V => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = (a: V) => dsqrt(dot(a, a));
const unit = (a: V): V => mul(a, 1 / (len(a) + 1e-12));
const flat = (a: { x: number; z: number }): V => ({ x: a.x, y: 0, z: a.z });
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const abs = (x: number) => (x < 0 ? -x : x);
const past = (x: number) => (x > 0 ? x : 0);
const smooth = (t: number) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const qmul = (a: Q, b: Q): Q => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
const conj = (q: Q): Q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const turned = (q: Q, v: V): V => {
  const tx = 2 * (q.y * v.z - q.z * v.y), ty = 2 * (q.z * v.x - q.x * v.z), tz = 2 * (q.x * v.y - q.y * v.x);
  return { x: v.x + q.w * tx + (q.y * tz - q.z * ty), y: v.y + q.w * ty + (q.z * tx - q.x * tz), z: v.z + q.w * tz + (q.x * ty - q.y * tx) };
};
const qx = (a: number): Q => ({ x: dsin(a / 2), y: 0, z: 0, w: dcos(a / 2) });
const qy = (a: number): Q => ({ x: 0, y: dsin(a / 2), z: 0, w: dcos(a / 2) });
const qz = (a: number): Q => ({ x: 0, y: 0, z: dsin(a / 2), w: dcos(a / 2) });
const ONE: Q = { x: 0, y: 0, z: 0, w: 1 };
const UP = vec(0, 1, 0);
/** From one turn to another, a share of the way (short turns: a plain mix, made whole again). */
const blend = (a: Q, b: Q, k: number): Q => {
  const d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  const q = { x: a.x + (b.x * d - a.x) * k, y: a.y + (b.y * d - a.y) * k, z: a.z + (b.z * d - a.z) * k, w: a.w + (b.w * d - a.w) * k };
  const l = 1 / dsqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
  return { x: q.x * l, y: q.y * l, z: q.z * l, w: q.w * l };
};
/** The turn whose own x, y and z point these ways. */
function fromAxes(X: V, Y: V, Z: V): Q {
  const t = X.x + Y.y + Z.z;
  if (t > 0) { const s = 2 * dsqrt(t + 1); return { w: s / 4, x: (Y.z - Z.y) / s, y: (Z.x - X.z) / s, z: (X.y - Y.x) / s }; }
  if (X.x > Y.y && X.x > Z.z) { const s = 2 * dsqrt(1 + X.x - Y.y - Z.z); return { w: (Y.z - Z.y) / s, x: s / 4, y: (Y.x + X.y) / s, z: (Z.x + X.z) / s }; }
  if (Y.y > Z.z) { const s = 2 * dsqrt(1 + Y.y - X.x - Z.z); return { w: (Z.x - X.z) / s, x: (Y.x + X.y) / s, y: s / 4, z: (Z.y + Y.z) / s }; }
  const s = 2 * dsqrt(1 + Z.z - X.x - Y.y);
  return { w: (X.y - Y.x) / s, x: (Z.x + X.z) / s, y: (Z.y + Y.z) / s, z: s / 4 };
}
/** Twice the angle with this sine: a motor measures a turn so, axis by axis. */
function angleOf(s: number): number {
  const c = s < -1 ? -1 : s > 1 ? 1 : s, a = c < 0 ? -c : c;
  const far = a > 0.72, u = far ? dsqrt((1 - a) / 2) : a, u2 = u * u;
  let x = u * (1 + u2 * (1 / 6 + u2 * (3 / 40 + u2 * (15 / 336))));
  for (let i = 0; i < 2; i++) x -= (dsin(x) - u) / dcos(x);
  const r = far ? DPI / 2 - 2 * x : x;
  return c < 0 ? -2 * r : 2 * r;
}
/** e to the x (0 to 5 or so). */
function dexp(x: number): number {
  const u = x / 32;
  let e = 1 + u * (1 + (u / 2) * (1 + (u / 3) * (1 + (u / 4) * (1 + u / 5))));
  for (let i = 0; i < 5; i++) e *= e;
  return e;
}
const wrap = (a: number): number => { while (a > DPI) a -= 2 * DPI; while (a < -DPI) a += 2 * DPI; return a; };
/** The way a point lies, as a yaw (0 along +z). */
export function yawTo(dx: number, dz: number): number {
  const d = dsqrt(dx * dx + dz * dz) + 1e-9, a = angleOf(dx / d) / 2;
  if (dz >= 0) return a;
  return dx >= 0 ? DPI - a : -DPI - a;
}
const front = (yaw: number): V => vec(dsin(yaw), 0, dcos(yaw));
const left = (f: V): V => vec(f.z, 0, -f.x);

const HZ = 60, G = 9.81, DT = 1 / HZ;
const N = GIANT_PARTS.length;
const FEET: readonly number[] = [Limb.FootL, Limb.FootR];
const SHINS: readonly number[] = [Limb.ShinL, Limb.ShinR];
/** How long his thigh, his shin and his arms are from joint to joint, how high his ankle is over his sole; a leg a little bent, and one drawn so taut that it pulls its foot out of the ground. */
const THIGH = 1.6, SHIN = 1.55, ANKLE = 0.5, LEG = 3.09, TAUT = 3.145;
const HIP = vec(0.68, -0.25, 0);
const SOLE = GIANT_PARTS[Limb.FootL].box!;
/** A foot's middle from its ankle, in its own frame. */
const FOOT_AT = vec(0, -0.25, 0.2);
/** What of him his foot bears without his muscles: itself, and the leg that stands on it. */
const BORNE = GIANT_PARTS[Limb.FootL].mass + GIANT_PARTS[Limb.ShinL].mass + GIANT_PARTS[Limb.ThighL].mass / 2;
/** Ticks a foot takes to sink into its place. */
const SINK = 6;
/** Ticks for a foot to be drawn in, down on the other knee; it is in the air until the last so many. */
const DRAW = 44, SETS = 14;
/** Passes of the solver a tick for him, beyond the world's own: all his weight goes through two light feet. */
const EXTRA = 4;
/** His feet are this many times harder to twist than their mass alone would make them. */
const STURDY = 4;
/** How stiffly a leg follows its pose while it swings, as it comes down, and while it stands (the push carries him then, not the motors); and its ankle as it comes down. */
const SWINGS = 1, LANDS = 0.2, STANDS = 0.15, GIVES = 0.3;
/** What a giant walks through as if it were hay. */
const FRAIL: ReadonlySet<string> = new Set(["house", "roof"]);
/** Ground rougher than this (m) is a heap of loose stones. */
const LOOSE = 0.3;
/** How fast a foot in the air may be driven on (m/s2): sooner than its leg can swing it is no use. */
const SWING = 110;

/** His arm, from joint to joint and to the middle of the hand; and the shoulder, in his chest's own frame. */
const UPPER = 1.8, FORE = 2.25;
const SHOULDER = vec(1.7, 0.65, 0);

/** A foot in the air, a share of the way along: picked up first, carried over, set down last; the line it is lifted from; and how far on it is. */
const over = (s: number): number => smooth(s / 0.36) * smooth((1 - s) / 0.36);
const rideAt = (from: number, to: number, s: number): number => from + (to - from) * (to > from ? smooth(s / 0.6) : smooth((s - 0.4) / 0.6));
const along = (s: number): number => smooth((s - 0.04) / 0.78);

/** The joint each part hangs by (-1: his hips hang by none). */
const HANGS: readonly number[] = GIANT_PARTS.map((_, i) => GIANT_JOINTS.findIndex((j) => j.child === i));
/** How much a part takes before it comes off (N s). */
const HOLDS: readonly number[] = GIANT_PARTS.map((p) => GIANT_HURT.holds[p.name.replace(/[LR]$/, "") as keyof typeof GIANT_HURT.holds]);
/** Which leg a part is of (-1: none). */
const legOf = (part: number): number => (part >= Limb.ThighR ? 1 : part >= Limb.ThighL ? 0 : -1);

/** The ground, where there is nothing else to stand on. */
export interface Ground {
  heightAt(x: number, z: number): number;
}

export const enum GiantMode {
  /** On his feet, standing or walking. */
  Up = 0,
  /** One leg has given: down on that knee. */
  Kneel = 1,
  /** Falling, or fallen: he does not get up from that. */
  Dead = 2,
  /** ... and lying still: he is part of the field. */
  Still = 3,
}

/** A place on his way; at the last of them he may be told which way to face. */
export interface Point { x: number; z: number; yaw?: number }

/** Where a foot goes down: its middle on the ground, which way it points and how the ground lies there. */
interface Hold { x: number; y: number; z: number; yaw: number; up: V }
/** A foot set down (or a knee): on what, how long ago, how it touched and how it comes to lie. */
interface Planted { on: Body | null; part: number; t: number; p: V; q: Q; p1: V; q1: Q }

/** What a hand is about: nothing; at a wall reaching for a piece, lifting it out, swinging it away; with a boulder bending for it, heaving it up, holding it, winding up and throwing, swinging on; or sweeping men away. */
const enum Busy { Free = 0, Reach = 1, Lift = 2, Swing = 3, Stoop = 4, Heave = 5, Hold = 6, Wind = 7, Follow = 8, Sweep = 9 }
interface Hand {
  at: Busy;
  t: number;
  id: number;
  joint: Joint | null;
  stone: Body | null;
  groups: number;
  from: V;
  to: V;
  /** In a throw, how fast the arm is to turn about the shoulder now, and how much faster every second (rad/s, rad/s2). */
  spin: V;
  drive: V;
}

/** What left his hand: an ordinary shot from then on. */
export interface Hurled { x: number; y: number; z: number; vx: number; vy: number; vz: number; radius: number; mass: number }

export class Giant {
  readonly bodies: Body[] = [];
  readonly colliders: Collider[] = [];
  readonly joints: Array<Joint | null> = [];
  /** His own colliders, by handle: which part each is. */
  readonly own = new Map<number, number>();
  /** Every part as it was when the tick began: place, turn, speed, spin. */
  readonly p: V[] = [];
  readonly q: Q[] = [];
  readonly v: V[] = [];
  readonly w: V[] = [];
  /** What is still on him, part by part, and what it weighs. */
  readonly whole: boolean[] = [];
  mass = 0;
  /** The angles each joint's motors were last sent to, axis by axis. */
  private last: number[][] = [];
  private ball: Ball;
  private axes: number[];

  mode: GiantMode = GiantMode.Up;
  /** Ticks in this mode. */
  since = 0;
  /** Where he is going now, and which way to face there (null: he stands where he is); and the points after that one. */
  goal: Point | null = null;
  readonly route: Point[] = [];
  private there = false;
  /** The spot he turns on. */
  private post: { x: number; z: number } | null = null;

  // How he goes.
  heading: number;
  /** The foot he stands on (0 left, 1 right). */
  stance: 0 | 1 = 0;
  /** How far through the step he is (0 to 1; both feet are down until GAIT.both), and how much faster than his own pace it goes. */
  phase = 0;
  rate = 1;
  walking = false;
  /** 5.5: the foot a bolt has nailed to the ground (-1: neither): he stands on it until somebody lets him go, and catches himself with the other. */
  nailed: -1 | 0 | 1 = -1;
  steps = 0;
  private from: Hold;
  private to: Hold;
  private other: Hold = { x: 0, y: 0, z: 0, yaw: 0, up: UP };
  private lift = 0.5;
  private footYaw: number[];
  /** The height of the ground his hips ride over. */
  private base: number;
  /** How well each foot has hold of the ground (0 to 1). */
  readonly grip: number[] = [0, 0];
  /** How the ground lies under each foot, and is it one piece rather than a heap of loose stones? */
  private lies: V[] = [UP, UP];
  private firm: boolean[] = [true, true];
  /** Where his soles touch what they stand on: how far back, forward, to his right and left of the foot's middle (m). The push of a leg goes down inside that, or it would spin the foot round its own edge. */
  private readonly patch: number[][] = [[-0.7, 0.7, -0.4, 0.4], [-0.7, 0.7, -0.4, 0.4]];
  readonly planted: Array<Planted | null> = [null, null];
  private spent: boolean[] = [false, false];
  /** How far from his balance he is (0 to 1): his arms go out. */
  private fright = 0;
  /** How long the step he is taking is, and how far he turns in it: settled when a foot comes down, and kept to until the next. */
  private stride = 0;
  private veer = 0;
  /** What he has learnt a step costs him of his way (m): his feet go down that much sooner. */
  private drive = 0;
  /** Bad ground: he goes low and carefully (0 to 1; it wears off over a few steps). */
  private care = 0;
  private get tall(): number { return 1 - clamp(this.care * 3, 0, 1); }
  /** How rough the ground is where the foot in the air comes down (m), and the last spot looked at. */
  private rough = 0;
  private seen = { x: 1e9, z: 1e9, fixed: false };
  /** The spot he stands on, where he is falling to, his middle and how it goes. */
  readonly spot: V = vec(0, 0, 0);
  xi: V = vec(0, 0, 0);
  middle: V = vec(0, 0, 0);
  way: V = vec(0, 0, 0);

  // What has been done to him.
  /** What each part has taken so far (N s; GIANT_HURT.holds says how much it can). */
  readonly cracks = new Float64Array(N);
  /** The joints that are broken (a bit each, Joints). */
  torn = 0;
  /** How often each leg has given (the third time it breaks). And ticks until it has any strength again. */
  readonly gave: number[] = [0, 0];
  /** Ticks he has yet to stay on his knee; and until the foot he draws in is down again. */
  private down = 0;
  private draw = 0;
  /** The knee he got up from last (-1: he has not been down). */
  private rose: -1 | 0 | 1 = -1;
  readonly numb: number[] = [0, 0];
  /** The knee he is down on (-1: neither). */
  knee: -1 | 0 | 1 = -1;
  private lost = 0;
  private rest = 0;
  /** What caught his eye, for how long yet; and how his head is turned (to his left, down). */
  private sight = vec(0, 0, 0);
  private stares = 0;
  private turnsHead = 0;
  private bowsHead = 0;
  /** How much men have hacked at each leg since it last gave (N s). */
  readonly worn: number[] = [0, 0];
  /** How many of the other side are at his feet, where the nearest is, how long he bears it yet, and what he did last. */
  private foes = 0;
  private foe = vec(0, 0, 0);
  private temper = 0;
  private stamped = false;
  private stamps = false;
  /** For the page and the tests: every blow since the last look, as [part, N s, x, y, z], and every piece of masonry he has knocked loose by himself. */
  readonly blows: number[] = [];
  broke = 0;

  // His hands.
  /** The wall he takes apart: a point on its face, and the way through it (null: he has nothing to do with his hands). */
  job: { x: number; z: number; yaw: number; stand: Point } | null = null;
  readonly hands: Hand[] = [0, 1].map(() => ({ at: Busy.Free, t: 0, id: -1, joint: null, stone: null, groups: 0, from: vec(0, 0, 0), to: vec(0, 0, 0), spin: vec(0, 0, 0), drive: vec(0, 0, 0) }));
  /** How many pieces he has pulled out. */
  pulled = 0;
  /** The boulder he has in his hand, or has dropped (null: none; the page draws it). */
  boulder: Body | null = null;
  /** What left his hand in this tick, or null. */
  thrown: Hurled | null = null;
  /** What it was asked to fly at. */
  private asked = vec(0, 0, 0);
  /** Ticks in which the stone he has just thrown passes him by; and in which he wants to bend for the next before he turns anywhere. */
  private flown = 0;
  private eager = 0;
  /** How far his trunk is turned (to his left) and leaned (forward) for a throw. */
  private twist = 0;
  private lean = 0;
  /** How far he bends for what he reaches for (0 to 1), and what he weighs with what he carries. */
  private bent = 0;
  private laden = 0;
  /** Ticks until his arms are in the way again. */
  private slim = 0;

  private w0 = 0;
  private E = 0;
  private pass: number[] = [];
  private ray: InstanceType<Rapier["Ray"]>;

  /** `bit`: a collision group of his own, so that his parts pass through each other but not through another giant's; his legs take the one four places on (`bit << 4`). */
  constructor(private R: Rapier, private world: World, private ground: Ground, x: number, z: number, yaw: number, private castle: CastleSim | null = null, private readonly bit = 0x0020) {
    this.heading = yaw;
    this.footYaw = [yaw, yaw];
    const y0 = ground.heightAt(x, z) + 0.02, q = qy(yaw);
    this.base = y0;
    // (His legs have a bit of their own: what they wade through his trunk still feels.)
    const both = this.both, groups = [bit, bit << 4].map((b) => ((b << 16) | (0xffff & ~both)) >>> 0);
    for (const d of GIANT_PARTS) {
      const at = add(vec(x, y0, z), turned(q, vec(d.at[0], d.at[1], d.at[2])));
      const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(q).setCanSleep(false).setLinearDamping(0.02).setAngularDamping(0.1).setAdditionalSolverIterations(EXTRA));
      const cd = d.box ? R.ColliderDesc.cuboid(d.box[0], d.box[1], d.box[2]) : R.ColliderDesc.capsule(d.round![0], d.round![1]);
      if (d.grip !== undefined) {
        const [hx, hy, hz] = d.box!, m = (d.mass / 3) * STURDY;
        cd.setMassProperties(d.mass, vec(0, 0, 0), vec(m * (hy * hy + hz * hz), m * (hx * hx + hz * hz), m * (hx * hx + hy * hy)), ONE);
      } else cd.setMass(d.mass);
      const c = world.createCollider(cd.setFriction(d.grip ?? 0.8).setRestitution(0).setCollisionGroups(groups[legOf(this.bodies.length) >= 0 ? 1 : 0]), b);
      this.own.set(c.handle, this.bodies.length);
      this.bodies.push(b);
      this.colliders.push(c);
      this.p.push(at);
      this.q.push({ ...q });
      this.v.push(vec(0, 0, 0));
      this.w.push(vec(0, 0, 0));
      this.whole.push(true);
      this.mass += d.mass;
    }
    // (This build of the engine hands a ball joint back as a plain one, without its motors' calls: they are borrowed from its class.)
    this.ball = R.SphericalImpulseJoint.prototype;
    this.axes = [R.JointAxis.AngX, R.JointAxis.AngY, R.JointAxis.AngZ];
    for (const j of GIANT_JOINTS) {
      const a = GIANT_PARTS[j.parent].at, b = GIANT_PARTS[j.child].at;
      const a1 = vec(j.at[0] - a[0], j.at[1] - a[1], j.at[2] - a[2]), a2 = vec(j.at[0] - b[0], j.at[1] - b[1], j.at[2] - b[2]);
      const joint = world.createImpulseJoint(j.hinge ? R.JointData.revolute(a1, a2, vec(1, 0, 0)) : R.JointData.spherical(a1, a2), this.bodies[j.parent], this.bodies[j.child], true);
      if (j.hinge) {
        const h = joint as Hinge;
        h.configureMotorModel(R.MotorModel.ForceBased);
        h.setMotorMaxForce(j.strength);
        if (j.limits) h.setLimits(j.limits[0], j.limits[1]);
      } else
        for (const ax of this.axes) {
          this.ball.configureMotorModel.call(joint as Ball, ax, R.MotorModel.ForceBased);
          this.ball.setMotorMaxForce.call(joint as Ball, ax, j.strength);
        }
      this.joints.push(joint);
      this.last.push([0, 0, 0]);
    }
    const f = this.p[Limb.FootR];
    this.from = { x: f.x, y: y0, z: f.z, yaw, up: UP };
    this.to = { ...this.from };
    this.ray = new R.Ray(vec(0, 0, 0), vec(0, -1, 0));
    this.setStep();
  }

  /**
   * The step as a pendulum over his foot: he falls away from the spot he stands on, e times as far every 1/w0 seconds. While both
   * feet are down that spot passes from one to the other; what that adds by the end of the step, from each sixtieth of it on (`pass`).
   */
  private setStep() {
    const A = GIANT_GAIT, T = A.step, n = 60;
    this.w0 = dsqrt(G / 3.7);
    this.E = dexp(this.w0 * T);
    this.pass = new Array(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      const s = (i + 0.5) / n;
      this.pass[i] = this.pass[i + 1] + (s < A.both ? this.w0 * (T / n) * (1 - smooth(s / A.both)) * dexp(this.w0 * T * (1 - s)) : 0);
    }
  }

  // ---- Muscles ----

  /** Hold this pose at this joint (the child as turned in its parent), at so much of its strength. */
  private pose(j: number, q: Q, k = 1) {
    const joint = this.joints[j], d = GIANT_JOINTS[j];
    if (!joint) return;
    const s = q.w < 0 ? -1 : 1, last = this.last[j];
    if (d.hinge) {
      const a = angleOf(q.x * s);
      (joint as Hinge).configureMotor(a, clamp((a - last[0]) * HZ, -6, 6), d.stiff * k, d.damp * k);
      last[0] = a;
      return;
    }
    for (let i = 0; i < 3; i++) {
      const a = angleOf((i === 0 ? q.x : i === 1 ? q.y : q.z) * s);
      this.ball.configureMotor.call(joint as Ball, this.axes[i], a, clamp((a - last[i]) * HZ, -6, 6), d.stiff * k, d.damp * k);
      last[i] = a;
    }
  }

  private bend(j: number, a: number, k = 1) {
    this.pose(j, qx(a), k);
  }

  /** Every muscle holds the pose it had, with this much of its strength; his ankles, and a leg that gave, with next to none. */
  private seize(most: number) {
    for (let j = 0; j < this.joints.length; j++) {
      const joint = this.joints[j], d = GIANT_JOINTS[j], last = this.last[j], leg = j >= Joints.HipR ? 1 : 0;
      if (!joint) continue;
      const k = j === Joints.AnkleL || j === Joints.AnkleR || (j >= Joints.HipL && this.numb[leg] > 0) ? GIANT_HURT.slack : most;
      if (d.hinge) (joint as Hinge).configureMotor(last[0], 0, d.stiff * k, d.damp * (k + 0.02));
      else for (let i = 0; i < 3; i++) this.ball.configureMotor.call(joint as Ball, this.axes[i], last[i], 0, d.stiff * k, d.damp * (k + 0.02));
    }
  }

  private read() {
    for (let i = 0; i < N; i++) {
      const b = this.bodies[i];
      b.translation(this.p[i] as never);
      b.rotation(this.q[i] as never);
      b.linvel(this.v[i] as never);
      b.angvel(this.w[i] as never);
    }
  }

  private get both(): number {
    return this.bit | (this.bit << 4);
  }

  private hipAt(i: number): V {
    return add(this.p[Limb.Pelvis], turned(this.q[Limb.Pelvis], vec(i ? -HIP.x : HIP.x, HIP.y, HIP.z)));
  }

  /** The leg's muscles: thigh and shin so that the ankle is at `A`, the knee towards `f`, and the foot turned as `foot`. */
  private leg(i: number, A: V, f: V, foot: Q, k: number, ankle = k) {
    const hip = this.hipAt(i), d = sub(A, hip), D = clamp(len(d), 0.9, THIGH + SHIN - 0.015), u = unit(d);
    const fp = unit(mad(f, u, -dot(f, u)));
    const ca = clamp((THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D), -1, 1), sa = dsqrt(1 - ca * ca);
    const t = add(mul(u, ca), mul(fp, sa)), X = unit(cross(fp, u)), Y = mul(t, -1), thigh = fromAxes(X, Y, cross(X, Y));
    const Yk = mul(unit(mad(mul(u, D), t, -THIGH)), -1), shin = fromAxes(X, Yk, cross(X, Yk));
    this.limb(i, thigh, shin, foot, k, ankle);
  }

  private limb(i: number, thigh: Q, shin: Q, foot: Q, k: number, ankle: number) {
    const J = i ? Joints.HipR : Joints.HipL;
    this.pose(J, qmul(conj(this.q[Limb.Pelvis]), thigh), k);
    this.pose(J + 1, qmul(conj(thigh), shin), k);
    this.pose(J + 2, qmul(conj(shin), foot), ankle);
  }

  // ---- The ground ----

  /** What he would stand on here: the ground, or whatever lies on it (not himself, nor men on their feet). */
  private floor(x: number, z: number, near: number): number {
    const top = near + 3.5, ray = this.ray;
    ray.origin.x = x;
    ray.origin.y = top;
    ray.origin.z = z;
    const hit = this.world.castRay(ray, 12, true, this.R.QueryFilterFlags.EXCLUDE_KINEMATIC, ((this.bit << 20) | (0xffff & ~this.both)) >>> 0);
    return hit ? top - hit.timeOfImpact : this.ground.heightAt(x, z);
  }

  /** How the ground lies under a foot put down here: how rough it is (m: how far the worst of it stands out of the flat, and more where it is steep). */
  private hold(x: number, z: number, yaw: number, near: number, into: Hold): number {
    const f = front(yaw), l = left(f), a = 0.62, b = 0.36;
    const hf = this.floor(x + f.x * a, z + f.z * a, near), hb = this.floor(x - f.x * a, z - f.z * a, near), hl = this.floor(x + l.x * b, z + l.z * b, near), hr = this.floor(x - l.x * b, z - l.z * b, near), hc = this.floor(x, z, near);
    const sf = clamp((hf - hb) / (2 * a), -0.6, 0.6), sl = clamp((hl - hr) / (2 * b), -0.6, 0.6);
    const mean = (hf + hb + hl + hr + hc) / 5;
    let most = -9, least = 9;
    for (const h of [hc - mean, hf - sf * a - mean, hb + sf * a - mean, hl - sl * b - mean, hr + sl * b - mean]) {
      if (h > most) most = h;
      if (h < least) least = h;
    }
    // It rests on the highest of what is under it; loose stones he presses flatter than they lie.
    const flatter = most - least > 0.2 ? 0.5 : 1, steep = dsqrt(sf * sf + sl * sl);
    into.x = x;
    into.z = z;
    into.yaw = yaw;
    into.y = mean + clamp(most, 0, 1) * 0.6;
    into.up = unit(vec((-f.x * sf - l.x * sl) * flatter, 1, (-f.z * sf - l.z * sl) * flatter));
    return most - least + steep * 0.3 + past(steep - GIANT_GAIT.steep) * 2.5;
  }

  /** A foot flat on ground that lies so, pointing that way. */
  private flatOn(up: V, yaw: number): Q {
    const f = front(yaw), Z = unit(mad(f, up, -dot(f, up)));
    return fromAxes(cross(up, Z), up, Z);
  }

  /**
   * Where the foot in the air is to come down: at this spot, where his fall takes him; on bad ground on the best place near it,
   * chosen once and kept to (his balance is then aimed at that place). And how high it must go on the way.
   */
  private look(x: number, z: number, yaw: number) {
    const s = this.seen, t = this.to;
    if (s.fixed && (x - t.x) * (x - t.x) + (z - t.z) * (z - t.z) < 0.4) return;
    const dx = x - s.x, dz = z - s.z;
    if (!s.fixed && dx * dx + dz * dz < 0.02) {
      t.x = x;
      t.z = z;
      t.yaw = yaw;
      return;
    }
    s.x = x;
    s.z = z;
    s.fixed = false;
    const near = t.y;
    let best = (this.rough = this.hold(x, z, yaw, near, t));
    if (best > 0.2) {
      s.fixed = true;
      const f = front(yaw), l = left(f), out = this.stance ? 1 : -1;
      for (const [a, b] of [[0.4, 0], [-0.4, 0], [0, 0.4], [0.35, 0.3], [-0.35, 0.3]] as const) {
        const r = this.hold(x + f.x * a + l.x * b * out, z + f.z * a + l.z * b * out, yaw, near, this.other);
        if (r + 0.12 >= best) continue;
        best = r + 0.12;
        this.rough = r;
        const o = this.to;
        this.to = this.other;
        this.other = o;
      }
    }
    // (Nobody steps up onto a wall: his foot comes down before it.)
    if (this.to.y > this.from.y + 1.4) {
      this.to.y = this.from.y;
      this.to.up = UP;
    }
    // Over what lies between, for the whole width of the foot and its toes.
    const a = this.from, b = this.to, fx = b.x - a.x, fz = b.z - a.z, d = dsqrt(fx * fx + fz * fz) + 1e-6, ux = fx / d, uz = fz / d, top = a.y > b.y ? a.y : b.y;
    this.lift = GIANT_GAIT.lift;
    if (d > 0.5)
      for (const t of [0.2, 0.45, 0.7, 0.9])
        for (const o of [-0.34, 0.34]) {
          const h = this.floor(a.x + fx * t + ux * 0.6 + uz * o, a.z + fz * t + uz * 0.6 - ux * o, top) + 0.2 - rideAt(a.y, b.y, t), need = h / (over(t) > 0.35 ? over(t) : 0.35);
          if (need > this.lift) this.lift = need < 1.7 ? need : 1.7;
        }
  }

  // ---- Where he goes ----

  /** Walk by way of these points, one after the other, and stand at the last. None: he stops where he is. (To turn on the spot he keeps the boulder in his hand; to go anywhere he lets it drop.) */
  walk(points: readonly Point[]) {
    const c = this.bodies[Limb.Pelvis].translation();
    if (points.some((p) => (p.x - c.x) * (p.x - c.x) + (p.z - c.z) * (p.z - c.z) > 36)) {
      this.drop();
      this.post = null;
    }
    this.route.length = 0;
    this.route.push(...points);
    this.goal = this.route.shift() ?? null;
    this.there = false;
  }

  /** How far he has to go, and how far round he has to turn for it (true: he has reason to take a step). */
  private wish(c: V, to: { far: number; off: number; see: number }): boolean {
    to.far = 0;
    to.off = 0;
    to.see = 0;
    if (!this.goal || (this.engaged && !this.walking) || this.nailed >= 0) return false;
    const away = (p: Point, x: number, z: number) => dsqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z));
    // A point on the way is done with when he is near it, or nearer the next one than it is. (Before a wall he is to take down he stops.)
    const stops = this.job?.stand ?? null, passes = this.route.length > 0 && this.goal !== stops;
    while (this.route.length && this.goal !== stops && (away(this.goal, c.x, c.z) < 3 || away(this.route[0], c.x, c.z) < away(this.route[0], this.goal.x, this.goal.z))) this.goal = this.route.shift()!;
    // (At work, with a stone at arm's length, his middle strays: what counts then is where his feet stand.)
    const at = this.slim > 0 && !this.walking ? mix(this.p[Limb.FootL], this.p[Limb.FootR], 0.5) : c, d = away(this.goal, at.x, at.z);
    const off = wrap(yawTo(this.goal.x - c.x, this.goal.z - c.z) - this.heading);
    // Near enough, or beside it: he is there, until he is driven off (he would turn round and round after it like a dog).
    this.there = !passes && (this.there ? d < 2.5 : d < 0.7 || (d < 1.4 && abs(off) > 0.9));
    if (!this.there) {
      to.far = d + (passes ? 10 : 0);
      to.see = d;
      to.off = off;
    } else if (this.goal.yaw !== undefined) to.off = wrap(this.goal.yaw - this.heading);
    return to.far > 0 || abs(to.off) > 0.12;
  }

  /**
   * A foot has come down: how long the next step is, and which way. He picks his way: of a few headings the one whose ground is
   * the least steep, where his left foot goes and where his right one does, if it does not lead him too far off.
   */
  private choose(c: V) {
    const A = GIANT_GAIT, h = this.heading, wish = { far: 0, off: 0, see: 0 };
    this.wish(c, wish);
    const { far, off, see } = wish;
    let to = off, step = 0, bad = 0;
    // (Through a wall he has opened he goes straight, and carefully.)
    if (this.slim > 0) bad = 1;
    else if (far > 3) {
      const want = clamp(off, -0.9, 0.9);
      let best = Infinity;
      for (const d of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) {
        const f = front(h + want + d), l = left(f);
        let steep = 0, near = 0, yl = this.floor(c.x + l.x * 0.7, c.z + l.z * 0.7, this.base), yr = this.floor(c.x - l.x * 0.7, c.z - l.z * 0.7, this.base);
        for (let m = 1.5; m <= 9 && m < see; m += 1.5) {
          const x = c.x + f.x * m, z = c.z + f.z * m, nl = this.floor(x + l.x * 0.7, z + l.z * 0.7, yl), nr = this.floor(x - l.x * 0.7, z - l.z * 0.7, yr);
          const s = past(abs(nl - yl) / 1.5 - A.steep) + past(abs(nr - yr) / 1.5 - A.steep) + past(abs(nl - nr) / 1.4 - A.steep);
          steep += s;
          if (m < 4) near += s;
          yl = nl;
          yr = nr;
        }
        const cost = abs(d) * 0.6 + abs(want + d) * 0.12 + steep * 2;
        if (cost < best) {
          best = cost;
          to = want + d;
          step = near;
          bad = steep;
        }
        if (d === 0 && cost < 0.2) break;
      }
    }
    // Steep ground on his way: he goes low before he gets there.
    if (bad > 0.05) this.care = 1;
    const sore = this.gave[0] || this.gave[1] ? GIANT_HURT.limp : 1;
    const round = abs(off) > abs(to) ? abs(off) : abs(to), best = clamp((far - 0.3) * 0.5, 0, A.speed * A.step * sore) * clamp(1.4 - round * 0.9, 0.15, 1) * (1 - 0.5 * clamp((this.rough - 0.12) * 3, 0, 1)) * (1 - 0.4 * clamp(step * 2, 0, 1));
    // (Turning on the spot he puts his feet back towards his place, backwards too, or he would creep away from it.)
    const back = this.there && this.goal ? clamp(dot(vec(this.goal.x - c.x, 0, this.goal.z - c.z), front(h)) * 0.6, -0.6, 0.6) : best;
    this.stride = clamp(back, this.stride - 0.7, this.stride + 0.6);
    // (The foot in the air now can be turned out further than in, across the other.)
    const outward = to > 0 === (this.stance === 1), most = outward ? A.turn : A.turn * 0.6;
    this.veer = clamp(to, -most, most);
    // Thrown sideways he turns the way he is going: forwards he can keep up with it.
    const f = front(h), gx = this.xi.x - c.x, gz = this.xi.z - c.z, aside = gx * f.z - gz * f.x, on = gx * f.x + gz * f.z;
    if (abs(aside) > 0.75) this.veer = clamp(wrap(yawTo(gx, gz) - h), -0.6, 0.6) * (on < -0.6 ? -0.5 : 1);
  }

  /** A foot leaves the ground from where it stands. */
  private lifted(i: number) {
    const q = this.q[FEET[i]], up = turned(q, UP), s = mad(this.p[FEET[i]], up, -SOLE[1]);
    this.from = { x: s.x, y: s.y, z: s.z, yaw: this.footYaw[i], up };
    this.seen.x = 1e9;
    this.seen.fixed = false;
    this.pull(i);
    this.spent[i] = false;
  }

  // ---- Feet that hold ----

  /**
   * A foot set down on firm ground sinks in under his weight: within a few ticks it lies as the ground lies, and then it holds
   * where it stands, until he lifts it, its leg is drawn taut or what is under it gives way. On loose stones it stays a body
   * like any other, and shifts with them.
   */
  private plant(i: number, on: Body | null) {
    const b = this.bodies[FEET[i]], p = b.translation(), q = b.rotation(), f = turned(q, vec(0, 0, 1)), yaw = yawTo(f.x, f.z), lie = this.other;
    this.hold(p.x, p.z, yaw, p.y - SOLE[1], lie);
    const n = unit(mix(lie.up, turned(q, UP), 0.15));
    this.planted[i] = { on, part: FEET[i], t: 0, p: { ...p }, q: { ...q }, p1: mad(vec(p.x, lie.y, p.z), n, SOLE[1]), q1: this.flatOn(n, yaw) };
    this.footYaw[i] = yaw;
    this.lies[i] = n;
    const t = this.patch[i];
    t[0] = -0.7;
    t[1] = 0.7;
    t[2] = -0.4;
    t[3] = 0.4;
    b.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true);
  }

  /** The same for a knee: his shin lies along the ground behind it. */
  private plantKnee(i: number, on: Body | null) {
    const b = this.bodies[SHINS[i]], p = b.translation(), q = b.rotation(), f = front(this.heading), y = this.floor(p.x, p.z, p.y) + GIANT_PARTS[SHINS[i]].round![1] - 0.04;
    this.planted[i] = { on, part: SHINS[i], t: 0, p: { ...p }, q: { ...q }, p1: vec(p.x, y, p.z), q1: fromAxes(left(f), f, vec(0, -1, 0)) };
    b.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true);
  }

  private pull(i: number) {
    const s = this.planted[i];
    if (!s) return;
    this.planted[i] = null;
    const b = this.bodies[s.part];
    b.setBodyType(this.R.RigidBodyType.Dynamic, true);
    b.recomputeMassPropertiesFromColliders();
  }

  private sink() {
    for (const s of this.planted) {
      if (!s || s.t >= SINK) continue;
      const k = smooth(++s.t / SINK), b = this.bodies[s.part];
      b.setNextKinematicTranslation(mix(s.p, s.p1, k));
      b.setNextKinematicRotation(blend(s.q, s.q1, k));
    }
  }

  /** What leg `i` stands on: the middle of its foot, or of the knee he is down on; y is the ground there. */
  private stand(i: number): V {
    if (this.knee === i) {
      const s = this.planted[i], q = s ? s.q1 : this.q[SHINS[i]], k = mad(s ? s.p1 : this.p[SHINS[i]], turned(q, UP), 0.6);
      return vec(k.x, s ? k.y - 0.42 : this.floor(k.x, k.z, k.y), k.z);
    }
    return mad(this.p[FEET[i]], turned(this.q[FEET[i]], UP), -SOLE[1]);
  }

  // ---- Every tick ----

  /** Before the world's step: everything his muscles do. */
  before() {
    if (this.mode === GiantMode.Still) return;
    this.since++;
    this.read();
    this.sink();
    let c = vec(0, 0, 0), cv = vec(0, 0, 0);
    for (let i = 0; i < N; i++) {
      if (!this.whole[i]) continue;
      const m = GIANT_PARTS[i].mass / this.mass;
      c = mad(c, this.p[i], m);
      cv = mad(cv, this.v[i], m);
    }
    this.laden = this.mass;
    for (const h of this.hands) {
      if (!h.stone) continue;
      // What he carries is a part of him as long as he holds it.
      const m = h.stone.mass(), k = m / (this.laden + m);
      c = mix(c, h.stone.translation(), k);
      cv = mix(cv, h.stone.linvel(), k);
      this.laden += m;
    }
    this.middle = c;
    this.way = cv;
    this.xi = vec(c.x + cv.x / this.w0, 0, c.z + cv.z / this.w0);
    for (const i of [0, 1]) if (this.numb[i] > 0) this.numb[i]--;
    if (this.mode === GiantMode.Dead) {
      if (this.since === 1) this.seize(GIANT_HURT.seize);
      else if (this.since === GIANT_HURT.sags) this.seize(GIANT_HURT.slack);
      return;
    }
    if (this.mode === GiantMode.Kneel) {
      this.down--;
      if (this.tucked() && this.down <= 0) this.rise();
    }
    const low = this.work(), down = this.lob(), rage = this.strikeOut(c);
    this.stoop(low < down && low < rage ? low : down < rage ? down : rage);
    this.balance(c, cv);
  }

  /** Down on a knee, his other foot far from under him: he draws it in, for he could not get up on it from there. Is it where it should be? */
  private tucked(): boolean {
    const i = this.stance, k = this.knee;
    if (this.draw > 0) {
      if (--this.draw === 0) this.spent[i] = false;
      return false;
    }
    if (k < 0 || !this.planted[k] || !this.planted[i] || this.numb[i] > 0) return false;
    const f = front(this.heading), d = sub(this.p[FEET[i]], this.hipAt(i)), on = dot(d, f), out = dot(d, left(f)) * (i ? -1 : 1);
    if (on > 0.1 && on < 1.4 && out > -0.4 && out < 0.9) return true;
    this.pull(i);
    this.spent[i] = true;
    this.draw = DRAW;
    return false;
  }

  /** Up again from his knee: the sore leg is brought up beside the other, and his hips follow. */
  private rise() {
    const i = this.knee as 0 | 1;
    this.pull(i);
    this.mode = GiantMode.Up;
    this.since = 0;
    this.rose = i;
    this.knee = -1;
    this.stance = i ? 0 : 1;
    this.footYaw[i] = this.heading;
    this.lifted(i);
    this.walking = true;
    this.phase = GIANT_GAIT.both;
    this.rate = 1;
    this.stride = 0;
    this.veer = 0;
    this.care = 1;
  }

  /** How he stands and goes: the spot he stands on, the push of his legs, his posture, and where his limbs are to be. */
  private balance(c: V, cv: V) {
    const A = GIANT_GAIT, B = GIANT_POISE, M = this.laden, w0 = this.w0, E = this.E, J = this.pass[0], xi = this.xi;
    const kneels: number = this.knee, wish = { far: 0, off: 0, see: 0 }, restless = kneels < 0 && this.wish(c, wish);
    const feet: V[] = [this.stand(0), this.stand(1)], ground: number[] = [feet[0].y, feet[1].y], on: V[] = [flat(feet[0]), flat(feet[1])];
    const st = this.stance, sw = st ? 0 : 1, sg = st ? -1 : 1, S = on[st];
    const W = A.width, ahead = (1 - J) / (E - 1), inside = (W * (1 + J)) / (E + 1), mid = mix(on[0], on[1], 0.5);
    let P = vec(0, 0, 0), share: number[] = [0, 0], fright = 0;
    // (At a wall he has a hand on it, and braces himself; so he does for a throw, and down on a knee he has a fist on the ground.)
    if (this.walking && this.nailed === sw && this.phase < A.both) this.walking = false;
    const air = this.walking && this.phase >= A.both, braced = !this.walking && (this.slim > 0 || this.mode === GiantMode.Kneel || this.hands[0].at >= Busy.Wind || this.hands[1].at >= Busy.Wind) ? GIANT_HANDS.brace : 1;
    if (this.walking) {
      const nf = this.heading + this.veer, ff = front(nf), ll = left(ff), speed = dot(cv, ff) * A.step, go = clamp(this.stride, speed - 1, speed + 1);
      // The step after this one as it should be: so far on, so far out, and falling the right way from it; and where this foot would go if all were well.
      const r2 = add(mul(ff, go * (1 + ahead)), mul(ll, sg * (W - inside))), uN = add(S, add(mul(ff, go), mul(ll, -sg * W)));
      const rest = clamp(1 - this.phase, 0, 1), Jn = this.pass[Math.round((1 - rest) * 60)], En = dexp(w0 * A.step * rest);
      const ux = front(this.footYaw[st]), ul = left(ux), t = this.patch[st];
      // The spot he stands on, and where the next foot has to go down for it, at this pace.
      const plan = (rate: number): { P: V; f: number; l: number } => {
        const Er = dexp((w0 * A.step * rest) / rate), Jr = (Jn * Er) / En / rate;
        const land = (p: V): V => {
          const D = sub(sub(sub(mul(xi, Er), mul(p, Er - 1)), mul(sub(on[sw], p), Jr)), S);
          return mad(add(S, sub(D, mul(sub(r2, mul(D, J)), 1 / (E - J)))), ff, -this.drive * clamp(this.stride / 1.5, 0, 1));
        };
        const miss = sub(land(S), this.seen.fixed ? flat(this.to) : uN), k = ((1 - this.tall * 0.5) * (E - J)) / E / (Er - 1 - Jr + 0.15);
        const p = add(S, add(mul(ux, clamp(dot(miss, ux) * k, t[0] * B.spot - B.beyond, t[1] * B.spot + B.beyond)), mul(ul, clamp(dot(miss, ul) * k, t[2] * B.spot - B.beyond, t[3] * B.spot + B.beyond))));
        const r = sub(land(p), S);
        return { P: p, f: dot(r, ff), l: dot(r, ll) * -sg };
      };
      // The pace that brings that foot nearest to where it should go; no sooner than his leg can swing that far, and quickly off a sore leg.
      let best = Infinity, pace = this.rate, pl = plan(this.rate);
      const far = this.phase < A.both ? 4 : len(flat(sub(flat(this.to), on[sw]))) + 0.6, soon = dsqrt((6 * far) / SWING), fast = rest * A.step > 0.05 ? clamp((rest * A.step) / soon, 1, 3) : 1, least = this.gave[st] ? 1.2 : 0;
      for (const r of A.paces) {
        if (r > fast) break;
        if (r < least && fast >= 1.27) continue;
        const q = plan(r), out = past(q.f - A.reach) + past(-A.reach * 0.7 - q.f) + past(-A.cross - q.l) + past(q.l - A.wide);
        const cost = (q.l - W) * (q.l - W) + 0.15 * (q.f - go) * (q.f - go) + 0.5 * (r - 1) * (r - 1) + 0.25 * (r - this.rate) * (r - this.rate) + 6 * out * out;
        if (cost < best) {
          best = cost;
          pace = r;
          pl = q;
        }
      }
      this.rate += (pace - this.rate) * 0.5;
      fright = clamp((this.rate - 1.1) / 0.8, 0, 1);
      P = pl.P;
      if (air) share[st] = 1;
      else {
        const k = smooth(this.phase / A.both);
        P = mix(on[sw], P, k);
        share[st] = k;
        share[sw] = 1 - k;
      }
      if (this.phase < 0.9) {
        let u = add(S, add(mul(ff, clamp(pl.f, -A.reach * 0.7, A.reach)), mul(ll, -sg * clamp(pl.l, -A.cross, A.wide))));
        if (this.stamps && this.foes) {
          // On one of them, if he is not too far from where the foot must go.
          const e = flat(sub(this.foe, u)), d = len(e);
          u = mad(u, e, (d < GIANT_TEMPER.aside ? d : GIANT_TEMPER.aside) / (d + 1e-9));
        }
        this.look(u.x, u.z, nf);
      }
      this.phase += (this.rate * DT) / A.step;
      const near = sub(flat(this.to), flat(this.p[FEET[sw]]));
      if ((this.phase >= 1 || (this.phase > 0.82 && dot(near, near) < 0.2)) && (this.grip[sw] > 0 || this.phase > 1.6)) {
        // It is down: that is the foot he stands on now. (What a step has cost him of his way he makes good by putting his feet down a little sooner.)
        const made = dot(sub(on[sw], S), ff), bad = clamp(abs(ground[sw] - ground[st]) * 1.4 - 0.2 + this.rough * 2, 0, 1);
        this.care = bad > this.care ? bad : this.care * 0.7;
        if (this.care < 0.2 && this.rate < 1.2 && this.stride > 0.8) this.drive = clamp(this.drive + (this.stride - made) * 0.12, -0.25, 0.45);
        else this.drive *= 0.7;
        this.stance = sw;
        this.phase = 0;
        this.steps++;
        this.heading = this.to.yaw;
        this.footYaw[sw] = this.to.yaw;
        this.lies[sw] = this.to.up;
        this.firm[sw] = this.rough < LOOSE;
        if (this.nailed === st) this.walking = false;
        else this.lifted(st);
        if (this.castle) this.tread(this.castle);
        if (this.nailed !== st) this.choose(c);
        this.rate = 1 + (this.rate - 1) * 0.6;
        if (!restless && len(sub(xi, mid)) < 0.45 && abs(dot(sub(on[0], on[1]), front(this.heading))) < 0.7) this.walking = false;
      }
    } else {
      // Standing, or down on a knee: the spot he stands on goes a little further than where he is falling to, and he comes back.
      this.rate = 1;
      const f = front(this.heading), l = left(f);
      let goal = mid;
      if (restless) {
        const Ed = dexp(w0 * A.both * A.step), Jd = (J * Ed) / E;
        goal = mad(S, l, -sg * (inside * Ed - W * Jd));
        const e = sub(xi, goal);
        if (abs(dot(e, l)) < 0.25 && abs(dot(e, f)) < 0.7 && this.grip[st] > 0) this.step(st, c, A.both);
      }
      if (kneels < 0 && !restless && !this.job && !this.foes && this.hands[0].at === Busy.Free && this.hands[1].at === Busy.Free) goal = mad(goal, l, GIANT_GAZE.shifts * dsin(this.since * GIANT_GAZE.slow));
      const Pw = add(goal, mul(sub(xi, goal), 2.4)), ab = sub(on[1], on[0]), k = clamp(dot(sub(Pw, on[0]), ab) / (dot(ab, ab) + 1e-6), 0, 1), o = sub(Pw, mix(on[0], on[1], k));
      const y = B.beyond * braced;
      P = add(mix(on[0], on[1], k), add(mul(f, clamp(dot(o, f), -0.5 - y, 0.5 + y)), mul(l, clamp(dot(o, l), -0.28 - y, 0.28 + y))));
      share = [1 - k, k];
      const lobs = this.hands[0].at === Busy.Wind ? this.hands[0] : this.hands[1];
      if (lobs.at === Busy.Wind && lobs.t > GIANT_THROW.back) {
        // In the swing the ground pushes him and the stone on together, by as much as the stone is to have: he stays, and it goes.
        const d = sub(mad(flat(c), flat(this.asked), -GIANT_THROW.into), mid);
        P = add(mid, add(mul(f, clamp(dot(d, f), -0.5 - y, 0.5 + y)), mul(l, clamp(dot(d, l), -0.28 - y, 0.28 + y))));
      }
      if (kneels >= 0 && this.grip[kneels] <= 0) {
        // The knee is not down yet: all of him is on the other foot.
        share[kneels] = 0;
        share[st] = 1;
        const d = sub(P, S);
        P = add(S, add(mul(f, clamp(dot(d, f), -0.8, 0.8)), mul(l, clamp(dot(d, l), -0.6, 0.6))));
      }
      if (kneels >= 0 && this.draw > 0) {
        // The other foot is in the air: all of him is on the knee.
        const K = on[kneels], d = sub(xi, K);
        share[kneels] = 1;
        share[st] = 0;
        P = add(K, add(mul(f, clamp(dot(d, f) * 2, -0.9, 0.7)), mul(l, clamp(dot(d, l) * 2, -0.6, 0.6))));
      }
      const lost = sub(xi, mid);
      // Pushed: a step to catch himself, with the foot on the side he falls to.
      const far = this.slim > 0 ? GIANT_HANDS.stands : 1, apart = this.nailed >= 0 ? 0.5 : 0;
      if (kneels < 0 && (abs(dot(lost, f)) > 0.75 * far + apart * abs(dot(ab, f)) || abs(dot(lost, l)) > 0.95 * far + apart * abs(dot(ab, l)))) this.step(this.nailed >= 0 ? (this.nailed as 0 | 1) : dot(lost, l) > 0 ? 1 : 0, null, A.both * 0.8);
      if (kneels >= 0) fright = clamp(len(lost) - 0.3, 0, 1);
    }
    this.fright += (fright - this.fright) * 0.12;

    // How high he holds his hips: over the ground he stands on, or already over where he goes down to; and no higher than his legs reach.
    const s = clamp((this.phase - A.both) / (1 - A.both), 0, 1), gs = ground[this.stance], pel = this.p[Limb.Pelvis], pv = this.v[Limb.Pelvis];
    const under = this.walking || kneels >= 0 ? gs + (this.walking && this.to.y < gs && this.phase >= A.both ? (this.to.y - gs) * smooth((s + 0.1) / 0.95) : 0) : (ground[0] + ground[1]) / 2;
    this.base += clamp(under - this.base, -2.2 * DT * this.rate, 1.3 * DT * this.rate);
    const rise = this.walking ? A.bob * (this.phase >= A.both ? 2 * dsin(DPI * s) - 1 : -1) - (this.gave[this.stance] ? 0.14 : 0) : 0;
    // (Going down on a knee he lets himself drop on it: held up at just that height it would hang over the ground.)
    let hips = kneels >= 0 ? ground[kneels] + 0.42 + 1.5 - HIP.y - (this.grip[kneels] > 0 ? 0 : 0.5) : this.base + ANKLE + A.hips - HIP.y + rise - this.fright * 0.18 - this.bent * GIANT_HANDS.crouch;
    for (const i of [0, 1]) {
      if (i === kneels) continue;
      const up = this.walking && i !== this.stance && this.phase >= A.both;
      if (up ? s < 0.25 : share[i] < 0.3) continue;
      // (By the time it lands he is that much further on: he falls that way, faster and faster. Low and careful, he does not count on it.)
      const t = up ? ((1 - s) * (1 - A.both) * A.step) / this.rate : 0, hip = mad(mad(this.hipAt(i), cv, t), sub(c, P), this.tall * 0.5 * w0 * w0 * t * t);
      const at = up ? add(vec(this.to.x, this.to.y + ANKLE, this.to.z), mul(front(this.to.yaw), -FOOT_AT.z * this.tall)) : sub(this.p[FEET[i]], turned(this.q[FEET[i]], FOOT_AT)), dx = hip.x - at.x, dz = hip.z - at.z;
      const most = at.y + dsqrt(clamp(LEG * LEG - dx * dx - dz * dz, 1.6, LEG * LEG)) - HIP.y;
      if (most < hips) hips = most;
    }
    // (He lets himself down and pushes himself up no faster than so: sprung up, he would leave the ground, and off it he has no hold on anything.)
    const drops = kneels >= 0 && this.grip[kneels] <= 0, climb = clamp(5 * (hips - pel.y), drops ? -2 * B.down : -B.down, B.up), av = clamp(11 * (climb - pv.y), drops ? -8.5 : -6, 9);
    P.y = share[0] * ground[0] + share[1] * ground[1];
    const h = clamp(c.y - P.y, 1.6, 5), wh = (G + av) / h, F = vec(M * wh * (c.x - P.x), M * (G + av) - BORNE * G, M * wh * (c.z - P.z));

    // Upright: what his feet can bear of it; the weight in his chest does the rest; and what is still left over he does by pushing the ground away sideways, which his next step makes good.
    const yaw = this.walking ? this.heading + wrap(this.to.yaw - this.heading) * smooth(this.phase) * 0.5 : this.heading;
    let e = qmul(qmul(qy(yaw), qx(this.bent * GIANT_HANDS.bow + (this.walking ? 0.06 : 0.02))), conj(this.q[Limb.Pelvis]));
    if (e.w < 0) e = { x: -e.x, y: -e.y, z: -e.z, w: -e.w };
    const om = this.w[Limb.Pelvis], I = 45000, Iy = 22000, k1 = B.upright, k2 = 1.7 * dsqrt(B.upright), N0 = F.y > 1000 ? F.y : 1000;
    let T = vec(I * (k1 * 2 * e.x - k2 * om.x), 0, I * (k1 * 2 * e.z - k2 * om.z));
    const i = share[1] > 0.5 ? 1 : 0, ux = i === kneels ? front(this.heading) : front(this.footYaw[i]), ul = left(ux), o = sub(P, mix(on[0], on[1], share[1])), t = this.patch[i];
    o.y = 0;
    const span = air ? 0 : 1.2 * (share[0] < share[1] ? share[0] : share[1]), pw = dot(T, ul), rw = dot(T, ux);
    const a0 = clamp(dot(o, ux), t[0] * B.spot, t[1] * B.spot), b0 = clamp(dot(o, ul), t[2] * B.spot - span, t[3] * B.spot + span), da = dot(o, ux) - a0, db = dot(o, ul) - b0;
    P = mad(mad(P, ux, -da), ul, -db);
    this.spot.x = P.x;
    this.spot.y = P.y;
    this.spot.z = P.z;
    const pitch = clamp(pw, N0 * (a0 - t[1] * B.foot), N0 * (a0 - t[0] * B.foot)), roll = clamp(rw, N0 * (t[2] * B.foot - span - b0), N0 * (t[3] * B.foot + span - b0));
    const sound = (k: number) => (this.numb[k] > 0 ? 0 : 1), live = share[0] * this.grip[0] * sound(0) + share[1] * this.grip[1] * sound(1), most = B.gyro * live * braced;
    const wantP = pw - pitch - da * F.y, wantR = rw - roll + db * F.y, gp = clamp(wantP, -most, most), gr = clamp(wantR, -most, most), push = N0 * 0.4;
    const fz = clamp(-(wantP - gp) / h, -push, push), fx = clamp((wantR - gr) / h, -push, push);
    F.x += ux.x * fz + ul.x * fx;
    F.z += ux.z * fz + ul.z * fx;
    T = add(mul(ul, pitch), mul(ux, roll));
    const grips = N0 * (this.planted[0] && this.planted[1] ? 1 : 0.3);
    T.y = clamp(Iy * (k1 * 2 * e.y - k2 * om.y), -grips, grips);
    const hipsB = this.bodies[Limb.Pelvis], chest = this.bodies[Limb.Chest];
    hipsB.resetForces(false);
    hipsB.resetTorques(false);
    chest.resetTorques(false);
    const gyro = add(mul(ul, gp), mul(ux, gr)), mean = mix(on[0], on[1], share[1]);
    hipsB.addTorque(mul(gyro, 0.4), true);
    chest.addTorque(mul(gyro, 0.6), true);
    for (const k of [0, 1]) {
      const foot = this.bodies[FEET[k]];
      foot.resetForces(false);
      foot.resetTorques(false);
      const a = share[k] * this.grip[k] * sound(k);
      if (a <= 0) continue;
      const at = add(P, sub(on[k], mean));
      at.y = ground[k];
      hipsB.addForceAtPoint(mul(F, a), at, true);
      hipsB.addTorque(mul(T, a), true);
      if (this.planted[k] || k === kneels) continue;
      foot.addForceAtPoint(mul(F, -a), at, true);
      foot.addTorque(mul(T, -a), true);
    }
    this.legs(air);
    this.upper();
    if (kneels < 0 ? c.y - P.y < 2.1 : c.y - P.y < 1.3) this.lost += 2;
    const upright = 1 - 2 * (this.q[Limb.Pelvis].x * this.q[Limb.Pelvis].x + this.q[Limb.Pelvis].z * this.q[Limb.Pelvis].z);
    if (upright < 0.35 || live <= 0) this.lost++;
    else if (this.lost > 0) this.lost--;
    if (this.lost > 45) this.die();
  }

  /** Begin a step from standing, on foot `st`. */
  private step(st: 0 | 1, c: V | null, phase: number) {
    this.stance = st;
    this.walking = true;
    this.phase = phase;
    this.lifted(st ? 0 : 1);
    this.stride = 0;
    this.veer = 0;
    if (c) this.choose(c);
  }

  private legs(air: boolean) {
    const A = GIANT_GAIT;
    for (const i of [0, 1]) {
      const foot = this.p[FEET[i]], numb = this.numb[i] > 0 ? 0.03 : 1;
      if (i === this.knee) {
        // Down on this knee: put down where he is falling to, the shin along the ground behind it; then the thigh a little back from under him.
        const f = front(this.heading), X = left(f), go = sub(this.xi, this.hipAt(i)), out = i ? -1 : 1, t = unit(this.planted[i] ? mad(vec(0, -1, 0), f, -0.22) : add(vec(0, -1, 0), add(mul(f, clamp(dot(go, f) * 0.8, -0.9, 0.9)), mul(X, out * clamp(dot(go, X) * out * 0.8, -0.2, 0.7))))), Y = mul(t, -1), Xt = unit(mad(X, t, -dot(X, t))), thigh = fromAxes(Xt, Y, cross(Xt, Y)), Ys = unit(mad(f, UP, 0.02));
        this.limb(i, thigh, fromAxes(X, Ys, cross(X, Ys)), fromAxes(X, mad(mul(f, 0.5), UP, 0.86), mad(mul(f, 0.86), UP, -0.5)), 0.6 * numb, 0.3 * numb);
        continue;
      }
      if (this.knee >= 0 && !this.planted[i]) {
        // The other foot, if it is in the air: down, before him.
        const f = front(this.heading), hip = this.hipAt(i), x = hip.x + f.x * 0.8, z = hip.z + f.z * 0.8, up = this.draw > SETS ? 0.5 : -0.1;
        this.leg(i, vec(x, this.floor(x, z, foot.y) + ANKLE + up, z), f, qy(this.heading), 0.8 * numb);
        continue;
      }
      if (air && i !== this.stance) {
        const a = this.from, b = this.to, s = clamp((this.phase - A.both) / (1 - A.both), 0, 2), k = along(s), down = s > 0.6 && this.grip[i] > 0;
        // Something in the way: higher.
        const go = sub(flat(foot), flat(b));
        if (this.grip[i] > 0 && s > 0.15 && s < 0.8 && dot(go, go) > 0.2 && this.lift < 2) this.lift += 0.04;
        const yaw = a.yaw + wrap(b.yaw - a.yaw) * smooth(s), y = rideAt(a.y, b.y, s) + over(s) * this.lift - past(s - 1) * 0.8;
        // Off the ground heel first, down on it heel first.
        const pitch = 0.5 * dsin(DPI * clamp(s * 1.6, 0, 1)) * (1 - clamp(s, 0, 1)) - 0.18 * smooth((s - 0.6) / 0.35) * (1 - smooth((s - 0.94) / 0.1));
        const q = qmul(this.flatOn(unit(mix(a.up, b.up, k)), yaw), qx(pitch)), at = mad(vec(a.x + (b.x - a.x) * k, y, a.z + (b.z - a.z) * k), turned(q, UP), SOLE[1]);
        this.leg(i, sub(at, turned(q, FOOT_AT)), front(yaw), q, (down ? LANDS : SWINGS) * numb, (down ? GIVES : 1) * numb);
      } else this.leg(i, sub(foot, turned(this.q[FEET[i]], FOOT_AT)), front(this.footYaw[i]), this.flatOn(this.lies[i], this.footYaw[i]), STANDS * numb, (this.walking && i === this.stance && this.phase < 0.15 ? GIVES : 1) * numb);
    }
  }

  /** Everything above his hips. */
  private upper() {
    const A = GIANT_GAIT, sway = this.walking ? dcos(DPI * clamp(this.phase, 0, 1)) * (this.stance ? -1 : 1) : 0, amp = A.arms * clamp(this.stride / 1.5, 0.25, 1), out = this.fright;
    this.pose(Joints.Waist, qmul(qy(-sway * A.twist + this.twist), qx(0.05 + out * 0.1 + this.bent * GIANT_HANDS.stoop + this.lean)));
    this.gaze(sway * A.twist * 0.8);
    for (const i of [0, 1]) {
      this.bodies[i ? Limb.UpperArmR : Limb.UpperArmL].resetTorques(false);
      if (this.hands[i].at !== Busy.Free) {
        this.arm(i, this.hands[i].to);
        continue;
      }
      const lobs = this.hands[1 - i];
      if (lobs.at === Busy.Wind) {
        // The other arm points the way.
        const g = i ? -1 : 1, J = i ? Joints.ShoulderR : Joints.ShoulderL, k = smooth(lobs.t / 30) * (1 - smooth((lobs.t - GIANT_THROW.back) / 24));
        this.pose(J, qmul(qz(g * (0.2 + 0.3 * k)), qx(-1.7 * k - 0.1)));
        this.bend(J + 1, -0.3);
        this.pose(J + 2, ONE);
        continue;
      }
      const g = i ? -1 : 1, a = sway * amp * g * (1 - out), J = i ? Joints.ShoulderR : Joints.ShoulderL;
      if (this.knee >= 0) {
        // Down on a knee: the arm on that side props him, the other lies on the thigh before him.
        const prop = i === this.knee;
        this.pose(J, qmul(qz(g * (0.3 + out * 0.7)), qx(prop ? -0.2 : -0.75)));
        this.bend(J + 1, prop ? -0.12 : -0.7);
      } else {
        this.pose(J, qmul(qz(g * (0.16 + out * 1.1)), qx(a - 0.05 - out * 0.3)));
        this.bend(J + 1, -0.45 + (a < 0 ? a * 0.8 : 0) - out * 0.3);
      }
      this.pose(J + 2, ONE);
    }
  }

  /** He looks at what caught his eye; else at what he is about: the stone he reaches for, the way he throws, the men at his feet, the place he goes to; else about him. */
  private gaze(turn: number) {
    const E = GIANT_GAZE, head = this.p[Limb.Head], busy = this.hands[0].at !== Busy.Free ? this.hands[0] : this.hands[1];
    if (this.stares > 0) this.stares--;
    const at = this.stares > 0 ? this.sight : busy.at === Busy.Wind ? mad(head, this.asked, 3) : busy.at !== Busy.Free && busy.at !== Busy.Hold ? busy.to : this.foes ? this.foe : this.goal && this.walking ? vec(this.goal.x, this.base + 4, this.goal.z) : null;
    let round = turn, down = 0.05;
    if (at) {
      const d = turned(conj(this.q[Limb.Chest]), sub(at, head)), far = len(d) + 1e-6;
      // (Behind him: as far round as it goes, on that side.)
      round = clamp(yawTo(d.x, d.z), -E.round, E.round);
      down = clamp(-angleOf(d.y / far) / 2, -E.down / 2, E.down);
    } else if (!this.walking) round = E.about * dsin(this.since * E.slow * 0.6);
    this.turnsHead += clamp(round - this.turnsHead, -E.fast, E.fast);
    this.bowsHead += clamp(down - this.bowsHead, -E.fast, E.fast);
    this.pose(Joints.Neck, qmul(qy(this.turnsHead), qx(this.bowsHead)));
  }

  /** Something there: he looks. */
  private notice(at: V) {
    this.sight = { ...at };
    this.stares = GIANT_GAZE.stares;
  }

  // ---- His hands ----

  /** Take apart the wall whose face is at this point, going through it this way; then go on by way of these points. */
  breach(x: number, z: number, yaw: number, on: readonly Point[] = []) {
    const f = front(yaw), stand: Point = { x: x - f.x * GIANT_HANDS.stand, z: z - f.z * GIANT_HANDS.stand, yaw }, c = this.bodies[Limb.Pelvis].translation(), way = [stand, ...on];
    // (From one place at a wall to another he steps back first, or he would walk into the hole he has made.)
    const deep = (c.x - stand.x) * f.x + (c.z - stand.z) * f.z, aside = dsqrt(past((c.x - stand.x) * (c.x - stand.x) + (c.z - stand.z) * (c.z - stand.z) - deep * deep));
    if (deep > -2.5 && aside > 1.5) way.unshift({ x: (c.x + stand.x) / 2 - f.x * GIANT_HANDS.round, z: (c.z + stand.z) / 2 - f.z * GIANT_HANDS.round });
    this.walk(way);
    this.job = { x, z, yaw, stand };
  }

  private shoulder(i: number): V {
    return add(this.p[Limb.Chest], turned(this.q[Limb.Chest], vec(i ? -SHOULDER.x : SHOULDER.x, SHOULDER.y, SHOULDER.z)));
  }

  /**
   * An arm at work: the middle of the hand to this place, the elbow out and down. (The motors of a ball joint measure a turn axis
   * by axis, which means nothing with an arm straight up: here his shoulder is turned by the whole of the turn it has yet to
   * make, with what arm and stone weigh borne besides, and his chest bears the opposite of it.)
   */
  private arm(i: number, to: V) {
    const chest = this.q[Limb.Chest], S = this.shoulder(i), d = sub(to, S), D = clamp(len(d), 0.9, UPPER + FORE - 0.03), u = unit(d), hands = this.hands[i], swings = hands.at === Busy.Wind || hands.at === Busy.Follow;
    // (In a throw the arm goes straight round over the shoulder: the elbow then only out.)
    const out = turned(chest, swings ? vec(i ? -1 : 1, -0.2, 0) : vec(i ? -0.8 : 0.8, -0.6, -0.35)), b = unit(mad(out, u, -dot(out, u)));
    const ca = clamp((UPPER * UPPER + D * D - FORE * FORE) / (2 * UPPER * D), -1, 1), t = add(mul(u, ca), mul(b, dsqrt(1 - ca * ca))), X = unit(cross(u, b)), Y = mul(t, -1), upper = fromAxes(X, Y, cross(X, Y));
    const Yf = mul(unit(mad(mul(u, D), t, -UPPER)), -1), fore = fromAxes(X, Yf, cross(X, Yf)), J = i ? Joints.ShoulderR : Joints.ShoulderL, first = i ? Limb.UpperArmR : Limb.UpperArmL, stone = hands.stone;
    let T = vec(0, 0, 0), I = 0;
    const bears = (at: V, m: number) => {
      const r = sub(at, S);
      T = add(T, cross(r, vec(0, m * G, 0)));
      I += m * (dot(r, r) + 0.3);
    };
    for (let k = first; k < first + 3; k++) bears(this.p[k], GIANT_PARTS[k].mass);
    if (stone) bears(stone.translation(), stone.mass());
    let e = qmul(upper, conj(this.q[first]));
    if (e.w < 0) e = { x: -e.x, y: -e.y, z: -e.z, w: -e.w };
    const H = hands.at === Busy.Wind ? GIANT_THROW : GIANT_HANDS, w = sub(sub(this.w[first], this.w[Limb.Chest]), hands.spin);
    // (About its own length an arm turns easily: as much muscle there as for the swing would leave none for the swing.)
    const bone = turned(this.q[first], UP), pull = add(sub(mul(vec(e.x, e.y, e.z), 2 * H.stiff), mul(w, 1.8 * dsqrt(H.stiff))), hands.drive), own = dot(pull, bone);
    T = add(T, add(mul(mad(pull, bone, -own), I), mul(bone, own * clamp(I, 0, 4000))));
    const l = len(T), most = H.strength;
    if (l > most) T = mul(T, most / l);
    // (Next to no strength, not none: a motor of no strength at all is a lock to this engine.)
    this.pose(J, ONE, 1e-6);
    this.bodies[first].addTorque(T, true);
    this.bodies[Limb.Chest].addTorque(mul(T, -1), true);
    this.pose(J + 1, qmul(conj(upper), fore), 2);
    this.pose(J + 2, ONE);
  }

  /** Where a piece is now: in the wall, or wherever it lies. */
  private place(k: number, castle: CastleSim): V {
    return castle.dynamic[k] ? castle.bodies[k].translation() : castle.layout.stones[k];
  }

  /** Is this piece in the way he makes, standing or lying there loose? How far to his left it is, how deep in and how high its top is, or null. */
  private inWay(k: number, castle: CastleSim): { across: number; deep: number; high: number } | null {
    const W = this.job!, H = GIANT_HANDS, f = front(W.yaw), l = left(f), s = castle.layout.stones[k], p = this.place(k, castle), dx = p.x - W.x, dz = p.z - W.z;
    const across = dx * l.x + dz * l.z, deep = dx * f.x + dz * f.z, high = p.y + s.hy - this.ground.heightAt(W.x, W.z);
    return castle.shattered[k] || abs(across) > H.half + 0.3 || deep < -0.8 || deep > 2.6 || high < H.sill || high > H.top || s.part === "banner" ? null : { across, deep, high };
  }

  /** The highest piece in the way he makes, on this hand's side of him (-1: none that he would not step over). */
  private next(i: number, castle: CastleSim): number {
    const W = this.job!, f = front(W.yaw), near: number[] = [], y0 = this.ground.heightAt(W.x, W.z), alone = !this.whole[i ? Limb.HandL : Limb.HandR];
    let best = -1, top = -1;
    for (let y = 1.5; y < 10; y += 3) castle.standingNear(W.x + f.x, y0 + y, W.z + f.z, 2.8, near);
    for (const k of castle.dynList) {
      if (castle.shattered[k]) continue;
      const v = castle.bodies[k].linvel();
      if (dot(v, v) < 1) near.push(k);
    }
    for (const k of near.sort((a, b) => a - b)) {
      const at = this.inWay(k, castle), out = at ? at.across * (i ? -1 : 1) : 0;
      if (!at || (out < -0.3 && !alone) || this.hands[1 - i].id === k) continue;
      const v = at.high - out * 0.05 - at.deep * 0.1;
      if (v <= top) continue;
      top = v;
      best = k;
    }
    return best;
  }

  /** This does not touch him any more (or, `legs`, only not his legs: he wades through it). */
  private passes(c: Collider, legs = false) {
    const g = c.collisionGroups(), to = (g & ~(legs ? this.bit << 4 : this.both)) >>> 0;
    if (to !== g) c.setCollisionGroups(to);
  }

  /** At every step: rubble does not hold his feet up, he is too heavy for it; nor does a house, standing or not. */
  private tread(castle: CastleSim) {
    const c = this.middle, near: number[] = [], S = GIANT_CRASH.wades;
    for (const k of castle.dynList) {
      if (castle.shattered[k]) continue;
      const p = castle.bodies[k].translation(), v = castle.bodies[k].linvel();
      // (What lies there he wades through up to the hips; what still falls his trunk feels.)
      if (abs(p.x - c.x) < S && abs(p.z - c.z) < S) this.passes(castle.bodies[k].collider(0), dot(v, v) > 1 || p.y > this.base + 3.5);
    }
    for (let y = 1; y < 9; y += 4) castle.standingNear(c.x, this.base + y, c.z, S, near);
    for (const k of near) if (FRAIL.has(castle.layout.stones[k].part)) this.passes(castle.bodies[k].collider(0), true);
  }

  /** A house in his way: he goes through it, and takes along what he meets. */
  private barge(castle: CastleSim) {
    const c = this.middle, C = GIANT_CRASH, near: number[] = [], fast = len(flat(this.way));
    for (let y = 1; y < 9; y += 2) castle.standingNear(c.x, this.base + y, c.z, C.wide + 1, near);
    let any = false;
    for (const k of near.sort((a, b) => a - b)) {
      const s = castle.layout.stones[k];
      if (castle.dynamic[k] || !FRAIL.has(s.part)) continue;
      const dx = s.x - c.x, dz = s.z - c.z, d = dsqrt(dx * dx + dz * dz) + 1e-6, wide = C.wide + (s.hx < s.hz ? s.hx : s.hz);
      if (d > wide) continue;
      castle.looseNow(k);
      this.broke++;
      any = true;
      if (castle.shattered[k]) continue;
      this.passes(castle.bodies[k].collider(0));
      castle.bodies[k].setLinvel(vec(this.way.x * 1.3 + (dx / d) * (1 + fast), 1, this.way.z * 1.3 + (dz / d) * (1 + fast)), true);
    }
    if (!any) return;
    castle.supportNow();
    castle.impacts.push({ x: c.x, y: this.base + 3, z: c.z, strength: 0.4 });
  }

  /** What has come down in the way he made does not hold him up when he goes through it: he wades. */
  private wade(castle: CastleSim) {
    const W = this.job!, f = front(W.yaw), l = left(f);
    for (const k of castle.dynList) {
      const p = castle.bodies[k].translation(), across = (p.x - W.x) * l.x + (p.z - W.z) * l.z, deep = (p.x - W.x) * f.x + (p.z - W.z) * f.z;
      if (castle.shattered[k] || abs(across) > GIANT_HANDS.half + 3 || deep < -4 || deep > 10) continue;
      const c = castle.bodies[k].collider(0);
      this.passes(c);
    }
  }

  /** What his hands do at a wall, a tick. How low he reaches (9: not at all). */
  private work(): number {
    const W = this.job, castle = this.castle, H = GIANT_HANDS;
    let low = 9;
    if (W && castle && this.mode === GiantMode.Up && !this.walking && this.goal && this.goal === W.stand && (this.goal.x - this.middle.x) * (this.goal.x - this.middle.x) + (this.goal.z - this.middle.z) * (this.goal.z - this.middle.z) < 1 && abs(wrap(W.yaw - this.heading)) < 0.25) {
      if (this.slim <= 0) this.slip(true);
      this.slim = GIANT_HANDS.slim;
      for (const i of [0, 1]) {
        const h = this.hands[i], o = this.hands[1 - i];
        if (h.at !== Busy.Free || !this.whole[i ? Limb.HandR : Limb.HandL] || (o.at !== Busy.Free && (o.at === Busy.Reach ? o.t : o.at === Busy.Lift ? H.reach + o.t : H.reach + H.lift + o.t) < H.turn)) continue;
        const k = this.next(i, castle);
        if (k < 0) continue;
        h.at = Busy.Reach;
        h.t = 0;
        h.id = k;
        h.from = { ...this.p[i ? Limb.HandR : Limb.HandL] };
      }
      const none = this.throws < 0;
      if (none || (this.hands[0].at === Busy.Free && this.hands[1].at === Busy.Free && this.next(0, castle) < 0 && this.next(1, castle) < 0)) {
        // There is a way through. (Or he has no hands left, and stays where he is.)
        this.wade(castle);
        if (none) this.route.length = 0;
        this.job = null;
        this.goal = this.route.shift() ?? this.goal;
        this.there = false;
      }
    }
    for (const i of [0, 1]) {
      const h = this.hands[i];
      if (h.at === Busy.Free || h.at >= Busy.Stoop) continue;
      h.t++;
      const f = front(this.heading), l = mul(left(f), i ? -1 : 1), hand = this.p[i ? Limb.HandR : Limb.HandL], s = this.place(h.id, castle!), hy = castle!.layout.stones[h.id].hy, back = W ? past((s.x - W.x) * f.x + (s.z - W.z) * f.z - 0.55) : 0;
      if (h.at === Busy.Reach) {
        // Up before the wall, then over and down on the near edge of its top; what is above his reach he takes by the face.
        const most = this.shoulder(i).y + 2.1, top = s.y + hy + 0.3, grip = add(vec(s.x, top < most ? top : s.y > most ? s.y : most, s.z), mul(f, -back)), k = smooth(h.t / H.reach), via = vec(h.from.x, (h.from.y > grip.y ? h.from.y : grip.y) + 1, h.from.z);
        h.to = mix(mix(h.from, via, k), mix(via, grip, k), k);
        if (grip.y < low) low = grip.y;
        const d = sub(hand, grip), close = dot(d, d);
        const gone = !W || !this.inWay(h.id, castle!);
        if (h.t >= H.reach * 0.7 && close < 0.5 && !gone) this.take(i, castle!);
        else if (gone || h.t > H.reach * 2.5) {
          // It has gone already, or he cannot get at it: the arm comes back.
          h.at = Busy.Swing;
          h.t = 0;
          h.from = { ...h.to };
        }
      } else if (h.at === Busy.Lift) {
        const k = smooth(h.t / H.lift);
        h.to = add(h.from, add(vec(0, 1.1 * k, 0), mul(f, -0.5 * k)));
        if (h.from.y < low) low = h.from.y;
        if (h.t < H.lift) continue;
        h.at = Busy.Swing;
        h.t = 0;
        h.from = { ...h.to };
      } else {
        // Out to the side and round behind him.
        const k = clamp(h.t / H.swing, 0, 1), sh = this.shoulder(i), side = add(sh, add(mul(l, 2.6), add(mul(f, 0.2), vec(0, 2.2, 0)))), behind = add(sh, add(mul(l, 2), add(mul(f, -2), vec(0, 0.2, 0))));
        h.to = mix(mix(h.from, side, k), mix(side, behind, k), k);
        // (Not before it is clear of the wall: the two would burst apart.)
        if (h.stone && dot(sub(hand, sh), f) < -H.away) this.letGo(i, false);
        if (!h.stone || h.t > H.swing * 3) this.letGo(i);
      }
    }
    if (this.slim > 0 && --this.slim === 0) this.slip(false);
    return low;
  }

  /** He bends for what is low, and straightens again. */
  private stoop(low: number) {
    const want = low < 9 ? clamp((4.6 - (low - this.base)) / 3, 0, 1) : 0;
    this.bent += clamp(want - this.bent, -0.025, 0.025);
  }

  // ---- A boulder ----

  /** The hand he throws with (-1: he has none left). */
  private get throws(): number {
    return this.whole[Limb.HandR] ? 1 : this.whole[Limb.HandL] ? 0 : -1;
  }

  /** Is he in the middle of something with a boulder that he must stand still for? */
  get engaged(): boolean {
    return this.hands.some((h) => h.at === Busy.Stoop || h.at === Busy.Heave || h.at === Busy.Wind || h.at === Busy.Follow);
  }

  /** How hard he throws, by what is asked of him (1: all he has). */
  private get effort(): number {
    return clamp(len(this.asked) / GIANT_THROW.full, 0.5, 1.1);
  }

  /** Is there a boulder in his hand? And can he throw it this moment? */
  get loaded(): boolean {
    return this.throws >= 0 && this.hands[this.throws].at === Busy.Hold;
  }
  get ready(): boolean {
    return this.loaded && this.mode === GiantMode.Up && !this.walking;
  }

  /** Where he is going, all of it. */
  get ahead(): Point[] {
    return this.goal ? [this.goal, ...this.route] : [];
  }

  /** Bend for a boulder and heave it to the shoulder. False: he cannot now, or has one. */
  load(): boolean {
    const i = this.throws;
    if (i < 0 || this.mode !== GiantMode.Up || this.job || this.hands[i].at !== Busy.Free) return false;
    if (this.walking) {
      // Only turning on the spot: he stops that first.
      if (this.there) this.goal = null;
      this.eager = 60;
      return false;
    }
    const T = GIANT_THROW, f = front(this.heading), l = mul(left(f), i ? -1 : 1), mid = mix(this.p[Limb.FootL], this.p[Limb.FootR], 0.5), h = this.hands[i];
    if (this.boulder) this.world.removeRigidBody(this.boulder);
    const x = mid.x + f.x * 1.9 + l.x * 1.2, z = mid.z + f.z * 1.9 + l.z * 1.2;
    // (Half in the ground: he breaks it out.)
    this.boulder = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(x, this.ground.heightAt(x, z) + T.radius * 0.5, z).setAngularDamping(1.5).setLinearDamping(0.05));
    this.world.createCollider(this.R.ColliderDesc.ball(T.radius).setMass(T.mass).setFriction(0.8).setCollisionGroups(0), this.boulder);
    h.at = Busy.Stoop;
    h.t = 0;
    h.from = { ...this.p[i ? Limb.HandR : Limb.HandL] };
    return true;
  }

  /** Let go of the boulder, or of the thought of it: it falls beside him and stays there, until he bends for the next. */
  drop() {
    for (const i of [0, 1]) if (this.hands[i].at >= Busy.Stoop && this.hands[i].at < Busy.Follow) this.letGo(i);
  }

  /**
   * Throw what he holds, at this speed: it leaves his hand GIANT_THROW.wind ticks from now, from about `leaves()`. False: he has
   * nothing to throw, is not standing, or faces another way (`face` first).
   */
  hurl(vx: number, vy: number, vz: number): boolean {
    const T = GIANT_THROW, v = dsqrt(vx * vx + vy * vy + vz * vz);
    if (!this.ready || abs(wrap(yawTo(vx, vz) - this.heading)) > T.aside) return false;
    this.asked = mul(vec(vx, vy, vz), v > T.most ? T.most / v : 1);
    const h = this.hands[this.throws];
    h.at = Busy.Wind;
    h.t = 0;
    h.from = { ...h.to };
    return true;
  }

  /** Turn on the spot until he faces this way; the spot is where he was first told to, until he is sent somewhere. (It may be said again at every tick, as a rider looks about: he keeps his place. While he bends for a boulder or throws it he does not listen.) */
  face(yaw: number) {
    if (this.eager > 0 || this.engaged) return;
    if (!this.post) this.post = mix(this.p[Limb.FootL], this.p[Limb.FootR], 0.5);
    const here = this.goal !== null && !this.route.length && this.goal.x === this.post.x && this.goal.z === this.post.z;
    if (here) this.goal = { x: this.post.x, z: this.post.z, yaw };
    else if (abs(wrap(yaw - this.heading)) > 0.12) this.walk([{ x: this.post.x, z: this.post.z, yaw }]);
  }

  /** Where a stone will leave him, thrown this way from where he stands. */
  leaves(yaw = this.heading): V {
    const [r, up, on] = GIANT_THROW.from, i = this.throws, f = front(yaw), l = left(f), mid = mix(this.p[Limb.FootL], this.p[Limb.FootR], 0.5), y = this.ground.heightAt(mid.x, mid.z);
    return add(vec(mid.x, y + up, mid.z), add(mul(l, i ? -r : r), mul(f, on)));
  }

  /** The boulder, a tick. How low he reaches for it (9: not at all). */
  private lob(): number {
    const T = GIANT_THROW, i = this.throws, h = i < 0 ? null : this.hands[i], b = this.boulder;
    this.thrown = null;
    if (this.flown > 0) this.flown--;
    if (this.eager > 0) this.eager--;
    let twist = 0, lean = 0, low = 9;
    if (h && h.at >= Busy.Stoop && h.at < Busy.Sweep && (b || h.at === Busy.Follow)) {
      h.t++;
      const f = front(this.heading), l = mul(left(f), i ? -1 : 1), sh = this.shoulder(i), hand = this.p[i ? Limb.HandR : Limb.HandL], g = i ? -1 : 1;
      const put = (out: number, up: number, on: number) => add(sh, add(mul(l, out), add(mul(f, on), vec(0, up, 0))));
      // (On his shoulder, and a little behind it.)
      const held = put(0.75, 0.75, -0.35), was = unit(sub(h.to, sh));
      if (b && h.at === Busy.Stoop) {
        const p = b.translation(), top = vec(p.x, p.y + T.radius + 0.3, p.z), k = smooth(h.t / T.stoop), d = sub(hand, top);
        h.to = mix(h.from, top, k);
        low = top.y;
        if (h.t >= T.stoop && (dot(d, d) < 0.35 || h.t > T.stoop * 2)) {
          this.grasp(i, b);
          h.at = Busy.Heave;
          h.t = 0;
          h.from = { ...h.to };
        }
      } else if (h.at === Busy.Heave) {
        // Up before him, and in to the shoulder.
        const k = smooth(h.t / T.heave);
        h.to = mix(mix(h.from, put(0.3, -1.2, 2.4), k), mix(put(0.3, -1.2, 2.4), held, k), k);
        low = h.from.y + (4.6 - h.from.y) * clamp(k * 2, 0, 1);
        if (h.t >= T.heave) h.at = Busy.Hold;
      } else if (h.at === Busy.Hold) h.to = held;
      else if (b && h.at === Busy.Wind) {
        // Drawn back by the side until it hangs behind him; then round over the shoulder, faster and faster, so that it goes the way it is asked to when he lets go.
        const a = this.asked, on = unit(flat(a)), axis = left(on), stroke = T.stroke * this.effort, end = T.lead - angleOf(a.y / (len(a) + 1e-9)) / 2, start = end - stroke, n = (T.wind - T.back) / HZ, s = past(h.t - T.back) / HZ / n;
        const at = (turn: number) => add(sh, add(mul(UP, dcos(turn) * T.arm), mul(on, dsin(turn) * T.arm)));
        if (s <= 0) {
          const k = smooth(h.t / T.back), side = put(1.3, 0.2, -1.8);
          h.to = mix(mix(h.from, side, k), mix(side, at(start), k), k);
          twist = g * 0.45 * k;
          lean = -0.22 * k;
        } else {
          h.to = at(start + stroke * s * s);
          h.drive = mul(axis, (2 * stroke) / (n * n));
          twist = g * (0.45 - 0.8 * smooth(s));
          lean = -0.22 + 0.6 * smooth(s);
        }
        h.spin = mul(cross(was, unit(sub(h.to, sh))), HZ);
        if (h.t >= T.wind) this.release(i, b);
      } else {
        const k = smooth(h.t / T.follow);
        h.to = mix(h.from, put(0.2, -2.6, 1.6), k);
        lean = 0.38 * (1 - k);
        twist = g * -0.35 * (1 - k);
        if (h.t >= T.follow) this.letGo(i);
      }
    }
    this.twist += clamp(twist - this.twist, -0.09, 0.09);
    this.lean += clamp(lean - this.lean, -0.05, 0.05);
    return low;
  }

  // ---- Men at his feet ----

  /** Pikes at a leg he stands on: so many men, for a tick. It wears like stone under blows, without a push; and gives. */
  hacked(leg: 0 | 1, men: number) {
    const H = GIANT_HURT, part = SHINS[leg], J = men * H.hack;
    if (this.mode >= GiantMode.Dead || !this.whole[part]) return;
    this.cracks[part] += J;
    this.worn[leg] += J;
    if (this.cracks[part] > HOLDS[part]) {
      this.breakOff(HANGS[part]);
      this.die();
    } else if (this.worn[leg] > H.wears) {
      // (The other leg has a respite, or both would give in the same tick.)
      this.worn[leg] = 0;
      this.worn[1 - leg] *= 0.5;
      this.pull(leg);
      this.buckle(leg, part);
    }
  }

  /** They are at his feet and he only stands there: by turns he treads on the nearest, and sweeps an arm round before him. How low he bends for that (9: not at all). */
  private strikeOut(c: V): number {
    const M = GIANT_TEMPER, f = front(this.heading), free = this.hands[0].at === Busy.Free && this.hands[1].at === Busy.Free;
    if (this.temper > 0) this.temper--;
    if (!this.walking) this.stamps = false;
    if (this.mode === GiantMode.Up && this.foes >= M.men && !this.temper && !this.walking && !this.job && free) {
      const aside = dot(sub(this.foe, c), left(f)), i = aside > 0 ? 0 : 1;
      this.temper = M.bears;
      this.stamped = !this.stamped;
      if (this.stamped || !this.whole[i ? Limb.HandR : Limb.HandL]) {
        // (The foot on that side goes up.)
        this.step(i ? 0 : 1, null, GIANT_GAIT.both * 0.6);
        this.stamps = true;
      } else {
        const h = this.hands[i];
        h.at = Busy.Sweep;
        h.t = 0;
        h.from = { ...this.p[i ? Limb.HandR : Limb.HandL] };
      }
    }
    let low = 9;
    for (const i of [0, 1]) {
      const h = this.hands[i];
      if (h.at !== Busy.Sweep) continue;
      h.t++;
      const l = mul(left(f), i ? -1 : 1), sh = this.shoulder(i), at = (out: number, on: number) => add(vec(sh.x, this.base + M.low, sh.z), add(mul(l, out), mul(f, on))), k = smooth(h.t / M.back), s = smooth((h.t - M.back) / M.round);
      h.to = s <= 0 ? mix(h.from, at(1.9, -0.9), k) : mix(mix(at(1.9, -0.9), at(1.6, 2.6), s), mix(at(1.6, 2.6), at(-2, 1.5), s), s);
      low = this.base + M.low + 0.4;
      if (h.t >= M.back + M.round) this.letGo(i);
    }
    return low;
  }

  /** The hand closes on the boulder. */
  private grasp(i: number, b: Body) {
    const h = this.hands[i], hand = this.bodies[i ? Limb.HandR : Limb.HandL], p = hand.translation(), q = hand.rotation();
    b.setBodyType(this.R.RigidBodyType.Dynamic, true);
    b.recomputeMassPropertiesFromColliders();
    h.joint = this.world.createImpulseJoint(this.R.JointData.fixed(vec(0, 0, 0), ONE, sub(p, b.translation()), q), hand, b, true);
    h.joint.setContactsEnabled(false);
    h.stone = b;
    h.groups = ((0xffff << 16) | 0xffff) >>> 0;
  }

  /** It leaves his hand: as it was asked to, and a little as his arm really went; what that takes beyond what his arm gave it already pushes him back. */
  private release(i: number, b: Body) {
    const T = GIANT_THROW, h = this.hands[i], v = b.linvel(), p = b.translation(), on = unit(this.asked), side = mul(left(unit(flat(on))), i ? -1 : 1), over = unit(mad(UP, on, -on.y));
    // (Out, up across the way it goes, and along it: his hand as it always goes when nothing disturbs him.)
    const calm = add(mul(side, T.hand[0]), add(mul(over, T.hand[1]), mul(on, T.hand[2] * this.effort))), out = mad(this.asked, sub(v, calm), T.feel), push = mul(sub(out, v), -T.mass);
    this.thrown = { x: p.x, y: p.y, z: p.z, vx: out.x, vy: out.y, vz: out.z, radius: T.radius, mass: T.mass };
    this.letGo(i, false);
    this.world.removeRigidBody(b);
    this.boulder = null;
    this.bodies[Limb.Chest].applyImpulse(mul(push, 0.7), true);
    this.bodies[Limb.Pelvis].applyImpulse(mul(push, 0.3), true);
    h.at = Busy.Follow;
    h.t = 0;
    h.from = { ...this.p[i ? Limb.HandR : Limb.HandL] };
    h.spin = h.drive = vec(0, 0, 0);
    this.flown = 30;
  }

  /** While he works at a wall, and as he goes through it, nothing of him but his feet pushes against anything: a knee or an elbow on it would throw him over. (What strikes him still does.) */
  private slip(on: boolean) {
    for (let k: number = Limb.UpperArmL; k <= Limb.HandR; k++) this.colliders[k].setSolverGroups(on ? 0 : 0xffffffff);
  }

  /** The hand closes on its piece: it comes loose, and hangs from the hand. */
  private take(i: number, castle: CastleSim) {
    const h = this.hands[i], hand = this.bodies[i ? Limb.HandR : Limb.HandL], id = h.id, s = castle.layout.stones[id], near: number[] = [], inward = mul(front(this.heading), GIANT_HANDS.shove);
    castle.standingNear(s.x, s.y, s.z, 1.7, near);
    const far = (k: number) => { const o = castle.layout.stones[k]; return (o.x - s.x) * (o.x - s.x) + (o.z - s.z) * (o.z - s.z) + 3 * (o.y - s.y) * (o.y - s.y); };
    const torn = !castle.dynamic[id] ? near.filter((k) => k !== id && castle.layout.stones[k].y > s.y - 0.1 && this.inWay(k, castle)).map((k) => [far(k), k] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, GIANT_HANDS.tears) : [];
    if (castle.dynamic[id]) castle.shove(id, 0, 0, 0);
    else castle.looseNow(id);
    this.pulled++;
    // Its neighbours come loose with it, and topple away from him.
    for (const [, k] of torn) {
      castle.looseNow(k);
      this.pulled++;
      if (castle.shattered[k]) continue;
      const c = castle.bodies[k].collider(0);
      this.passes(c);
      castle.bodies[k].setLinvel(vec(inward.x, GIANT_HANDS.shove * 0.4, inward.z), true);
    }
    castle.supportNow();
    if (castle.shattered[id]) {
      this.letGo(i);
      return;
    }
    const b = castle.bodies[id], p = hand.translation(), q = hand.rotation(), bp = b.translation(), bq = b.rotation(), at = turned(conj(bq), sub(p, bp));
    h.joint = this.world.createImpulseJoint(this.R.JointData.fixed(vec(0, 0, 0), ONE, at, qmul(conj(bq), q)), hand, b, true);
    h.joint.setContactsEnabled(false);
    h.stone = b;
    h.groups = b.collider(0).collisionGroups();
    b.collider(0).setCollisionGroups(0);
    h.at = Busy.Lift;
    h.t = 0;
    h.from = { ...h.to };
    castle.impacts.push({ x: bp.x, y: bp.y, z: bp.z, strength: 0.3 });
  }

  /** ... and opens. `done`: that hand has nothing more to do. A stone he has to drop while it is still in the wall crumbles: the two would burst apart. */
  private letGo(i: number, done = true) {
    const h = this.hands[i], W = this.job, at = h.stone?.translation();
    if (h.joint) this.world.removeImpulseJoint(h.joint, true);
    if (at && W && dot(sub(at, vec(W.x, at.y, W.z)), front(W.yaw)) > -1.2) {
      this.castle!.dust(h.id);
      h.stone = null;
    }
    // (What he has pulled out passes him by from then on: it would fly off his fist, and he would stumble over it.)
    if (h.stone) h.stone.collider(0).setCollisionGroups((h.groups & ~this.both) >>> 0);
    h.joint = null;
    h.stone = null;
    h.spin = h.drive = vec(0, 0, 0);
    if (!done) return;
    h.at = Busy.Free;
    h.id = -1;
    h.t = 0;
  }

  // ---- What is done to him ----

  /** Done for, or off his feet: nothing holds him up now. */
  die() {
    if (this.mode >= GiantMode.Dead) return;
    for (const i of [0, 1]) this.pull(i);
    for (const p of [Limb.Pelvis, Limb.Chest, Limb.UpperArmL, Limb.UpperArmR, ...FEET]) {
      this.bodies[p].resetForces(false);
      this.bodies[p].resetTorques(false);
    }
    for (const i of [0, 1]) this.letGo(i);
    if (this.slim > 0) this.slip(false);
    this.slim = 0;
    this.mode = GiantMode.Dead;
    this.since = 0;
    this.walking = false;
    this.knee = -1;
    this.rest = 0;
    for (let i = 0; i < N; i++) this.settles(i);
  }

  /** From now on this part of him is a stone like any other: it loses its spin and its way. */
  private settles(i: number) {
    this.bodies[i].setAngularDamping(GIANT_HURT.rolls);
    this.bodies[i].setLinearDamping(GIANT_HURT.slides);
  }

  /**
   * A leg gives: down on that knee, and up again after a while; the second time for less long; the third time it breaks, and he falls
   * for good. Only a leg he stands up on can give.
   */
  private buckle(i: 0 | 1, part: number) {
    if (this.mode >= GiantMode.Dead) return;
    this.numb[i] = GIANT_HURT.numb;
    for (const k of [0, 1]) this.letGo(k);
    if (this.mode === GiantMode.Kneel) {
      // He is down already: it cracks, has no strength for a moment, and keeps him there a little longer. (The leg he has left, too: his knee and his fist hold him.)
      if (this.down < GIANT_HURT.longer) this.down = GIANT_HURT.longer;
      return;
    }
    if (this.gave[i] >= GIANT_HURT.kneel.length) {
      this.breakOff(HANGS[part]);
      this.die();
      return;
    }
    const down = GIANT_HURT.kneel[this.gave[i]++];
    this.kneel(i, down);
  }

  /** Down on this knee, for so long. */
  private kneel(i: 0 | 1, down: number) {
    this.down = down;
    this.mode = GiantMode.Kneel;
    this.since = 0;
    this.draw = 0;
    this.knee = i;
    this.stance = i ? 0 : 1;
    this.walking = false;
    this.lost = 0;
  }

  /** What hangs by a joint comes away, in lumps: every joint further out goes with it. */
  private breakOff(j: number) {
    if (j < 0 || this.torn & (1 << j)) return;
    this.torn |= 1 << j;
    const joint = this.joints[j];
    if (joint) this.world.removeImpulseJoint(joint, true);
    this.joints[j] = null;
    const child = GIANT_JOINTS[j].child;
    if (child === Limb.HandL || child === Limb.HandR) this.letGo(child === Limb.HandR ? 1 : 0);
    if (this.whole[child]) this.mass -= GIANT_PARTS[child].mass;
    this.whole[child] = false;
    this.settles(child);
    for (let k = 0; k < GIANT_JOINTS.length; k++) if (GIANT_JOINTS[k].parent === child) this.breakOff(k);
  }

  /**
   * A blow on a part of him: what it brought (N s) and where. `felt` of it the engine has given him already (a ball that met him
   * in this step). The stone cracks by all of it; when it has taken what it holds it comes off.
   */
  strike(part: number, J: V, at: V, felt: V = vec(0, 0, 0), gives = true) {
    const H = GIANT_HURT, m = len(J), leg = legOf(part);
    if (this.mode === GiantMode.Still) return;
    if (leg >= 0 && m >= H.least) this.pull(leg);
    const more = sub(J, felt), joined = this.whole[part];
    // (A limb is struck as one: the blow goes into all of it, or the joints would be torn by the engine's own correction.)
    const shares: Array<readonly [number, number]> = leg >= 0 && joined ? (part === Limb.ShinL || part === Limb.ShinR ? [[part, 0.5], [part - 1, 0.3], [part + 1, 0.2]] : part === Limb.FootL || part === Limb.FootR ? [[part, 0.6], [part - 1, 0.4]] : [[part, 0.6], [part + 1, 0.2], [Limb.Pelvis, 0.2]]) : part === Limb.Chest ? [[part, 0.8], [Limb.Pelvis, 0.2]] : [[part, 1]];
    for (const [k, s] of shares) this.bodies[k].applyImpulseAtPoint(mul(more, s), k === part ? at : this.bodies[k].translation(), true);
    if (m < H.least) return;
    this.cracks[part] += m;
    this.blows.push(part, m, at.x, at.y, at.z);
    if (this.cracks[part] > HOLDS[part]) {
      if (part === Limb.Pelvis || part === Limb.Chest) {
        this.breakOff(Joints.Waist);
        this.die();
      } else {
        this.breakOff(HANGS[part]);
        if (leg >= 0) this.die();
      }
    } else if (leg >= 0 && gives && m >= H.buckle) this.buckle(leg ? 1 : 0, part);
    else if (this.mode === GiantMode.Up && this.rose >= 0 && this.since < H.rises && m >= H.buckle) {
      // Caught as he gets up: he sinks back onto that knee.
      for (const k of [0, 1]) this.letGo(k);
      this.kneel(this.rose as 0 | 1, H.longer);
    }
  }

  /** A ball has struck a part of him: its speed before the step and after it. What it goes on with: half, through what it takes off; next to nothing from stone that holds. */
  struck(part: number, before: V, now: V, mass: number, at: V): V {
    if (this.flown > 0 && mass > GIANT_THROW.mass / 2) return before;
    this.notice(mad(at, before, -1));
    const m = len(before) * mass, off = this.cracks[part] + m * 0.55 > HOLDS[part], thin = part !== Limb.Chest && part !== Limb.Pelvis, on = mul(before, off && thin ? 0.45 : thin ? 0.12 : 0.02), torn = this.torn;
    this.strike(part, mul(sub(before, on), mass), at, mul(sub(before, now), mass));
    if (this.torn === torn || !thin) return on;
    // What comes off takes the blow with it: in this step the engine had passed it on to all of him.
    for (let i = 0; i < N; i++) {
      const b = this.bodies[i];
      if (!this.whole[i] || !b.isDynamic()) continue;
      b.setLinvel(mix(this.v[i], b.linvel(), 0.35), true);
      b.setAngvel(mix(this.w[i], b.angvel(), 0.35), true);
    }
    return on;
  }

  /** A burst near him: a blow on every part in reach, away from it, by how near it is. Only the part it strikes hardest gives. */
  burst(x: number, y: number, z: number, strength = 1) {
    const B = GIANT_HURT.burst, blows: Array<[number, V, V, number]> = [], c = this.middle;
    if (this.mode === GiantMode.Still) return;
    if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < GIANT_GAZE.hears * GIANT_GAZE.hears) this.notice(vec(x, y, z));
    for (let i = 0; i < N; i++) {
      const p = this.bodies[i].translation(), d = GIANT_PARTS[i], r = d.box ? (d.box[0] + d.box[1] + d.box[2]) / 3 : d.round![1], e = vec(p.x - x, p.y - y, p.z - z), far = past(len(e) - r);
      if (far >= B.reach) continue;
      const u = unit(mad(unit(e), UP, 0.35)), near = 1 - far / B.reach, m = B.blow * strength * near * near * clamp(r / 0.45, 0.6, 1.8);
      blows.push([i, mul(u, m), mad(p, unit(e), -r), m]);
    }
    let worst = 0;
    for (const b of blows) if (b[3] > worst) worst = b[3];
    for (const [i, J, at, m] of blows) this.strike(i, J, at, mul(J, 1 - B.push), m === worst);
  }

  // ---- After the world's step ----

  after() {
    if (this.mode === GiantMode.Still) return;
    if (this.castle) {
      if (this.slim <= 0 || this.mode === GiantMode.Dead) this.crash(this.castle);
      if (this.mode < GiantMode.Dead) {
        if (this.steps && this.since % 5 === 0) this.barge(this.castle);
        this.bruise(this.castle);
        if (this.slim > 0) this.pierced(this.castle);
      }
    }
    if (this.mode === GiantMode.Dead) this.lie();
    else for (const i of [0, 1]) this.feel(i);
  }

  /** Masonry that comes down on him: the engine has pushed him already; the stone of him cracks by it. */
  private bruise(castle: CastleSim) {
    const H = GIANT_HURT;
    for (let i = 0; i < N; i++) {
      // (Arms that push against nothing feel nothing either: the engine keeps no forces for them.)
      if (!this.whole[i] || (this.slim > 0 && i >= Limb.UpperArmL && i <= Limb.HandR)) continue;
      let n = 0;
      this.world.contactPairsWith(this.colliders[i], (other) => {
        const id = castle.stoneOf(other.handle);
        if (id === undefined || !castle.dynamic[id] || castle.frozen[id] || castle.shattered[id] || castle.bodies[id].mass() < H.stone) return;
        this.world.contactPair(this.colliders[i], other, (m) => {
          for (let k = 0; k < m.numContacts(); k++) n += m.contactImpulse(k);
        });
      });
      if (n < H.lands) continue;
      const J = vec(0, -n, 0);
      this.strike(i, J, this.bodies[i].translation(), J);
    }
  }

  /** At a wall his arms push against nothing, and a ball may be through one between two steps: what crossed an arm in this step has struck it. */
  private pierced(castle: CastleSim) {
    for (let slot = 0; slot < castle.balls.length; slot++) {
      const ball = castle.balls[slot], v = vec(ball.vx, ball.vy, ball.vz);
      if (!ball.alive || dot(v, v) < 400) continue;
      const to = ball.body.translation(), way = mul(v, DT), c = this.p[Limb.Chest];
      if (abs(to.x - c.x) > 8 || abs(to.z - c.z) > 8) continue;
      for (let k: number = Limb.UpperArmL; k <= Limb.HandR; k++) {
        if (!this.whole[k] || castle.foreign.some((e) => e[0] === slot && this.own.get(e[1]) === k)) continue;
        // The nearest that the ball's way in this step comes to the middle line of the part.
        const d = GIANT_PARTS[k], half = d.round?.[0] ?? 0, r = (d.round?.[1] ?? 0.45) + ball.radius, a = this.p[k], u = turned(this.q[k], UP);
        let near = 1e9, at = a;
        for (let s = 0; s <= 8; s++) {
          const q = mad(to, way, -s / 8), e = sub(q, a), t = clamp(dot(e, u), -half, half), g = sub(e, mul(u, t)), far = dot(g, g);
          if (far < near) {
            near = far;
            at = q;
          }
        }
        if (near > r * r) continue;
        ball.body.setLinvel(this.struck(k, v, v, ball.body.mass(), at), true);
        break;
      }
    }
  }

  /** What leg `i` stands on now. */
  private feel(i: number) {
    const on = this.planted[i], kneels = this.knee === i, part = kneels ? SHINS[i] : FEET[i], b = this.bodies[part];
    if (on) {
      // Still standing on something, and not dragged off it?
      const B = this.bodies[Limb.Pelvis], hip = add(B.translation(), turned(B.rotation(), vec(i ? -HIP.x : HIP.x, HIP.y, HIP.z))), d = kneels ? vec(0, 0, 0) : sub(hip, sub(b.translation(), turned(b.rotation(), FOOT_AT)));
      if ((!on.on || (on.on.isValid() && on.on.isFixed() && on.on.isEnabled())) && dot(d, d) < TAUT * TAUT) {
        this.grip[i] = 1;
        return;
      }
      this.pull(i);
      this.spent[i] = !kneels;
    }
    let hit = false, a0 = 9, a1 = -9, b0 = 9, b1 = -9, under: Body | null = null, firm = false, loose = false;
    const col = this.colliders[part];
    this.world.contactPairsWith(col, (other) => {
      if (this.own.has(other.handle)) return;
      let touch = false;
      this.world.contactPair(col, other, (m, flipped) => {
        for (let k = 0; k < m.numContacts(); k++) {
          if (m.contactDist(k) > 0.012) continue;
          const c = flipped ? m.localContactPoint2(k) : m.localContactPoint1(k);
          if (!c) continue;
          touch = true;
          if (c.z < a0) a0 = c.z;
          if (c.z > a1) a1 = c.z;
          if (c.x < b0) b0 = c.x;
          if (c.x > b1) b1 = c.x;
        }
      });
      if (!touch) return;
      hit = true;
      const p = other.parent();
      // (A ball, a pellet, a man: he treads them into the ground and stands.)
      if (p && !p.isFixed()) loose = loose || p.mass() > 300;
      else {
        firm = true;
        under = p;
      }
    });
    this.grip[i] = hit ? clamp(this.grip[i] + 0.34, 0, 1) : clamp(this.grip[i] - 0.25, 0, 1);
    if (!hit) return;
    if (kneels) {
      if (firm && this.numb[i] <= 0) this.plantKnee(i, under);
      return;
    }
    const t = this.patch[i], w = b.angvel();
    t[0] += (a0 - t[0]) * 0.5;
    t[1] += (a1 - t[1]) * 0.5;
    t[2] += (b0 - t[2]) * 0.5;
    t[3] += (b1 - t[3]) * 0.5;
    // At rest on whatever it came down on, that is how the ground lies there.
    if (this.firm[i] && w.x * w.x + w.z * w.z < 0.09) this.lies[i] = unit(mix(this.lies[i], turned(b.rotation(), UP), 0.06));
    const stands = !this.walking || (i === this.stance && this.phase < 0.5);
    // (Standing, a foot that was drawn off the ground takes hold again as soon as its leg has some slack.)
    if (this.spent[i] && !this.walking && !this.draw) {
      const P = this.bodies[Limb.Pelvis], d = sub(add(P.translation(), turned(P.rotation(), vec(i ? -HIP.x : HIP.x, HIP.y, HIP.z))), sub(b.translation(), turned(b.rotation(), FOOT_AT)));
      this.spent[i] = dot(d, d) > LEG * LEG;
    }
    if (stands && firm && !loose && !this.spent[i] && this.numb[i] <= 0) this.plant(i, under);
  }

  /** Fallen: he comes apart where he strikes hard, and once he lies still, or has lain there long enough, he is part of the field. */
  private lie() {
    let still = this.since > 90;
    for (let i = 0; i < N; i++) {
      const b = this.bodies[i];
      if (!b.isDynamic()) continue;
      if (b.translation().y < GIANT_HURT.gone) {
        b.setBodyType(this.R.RigidBodyType.Fixed, false);
        continue;
      }
      const v = b.linvel(), d = sub(this.v[i], v), hard = d.x * d.x + d.y * d.y + d.z * d.z;
      if (dot(v, v) > 0.05) still = false;
      const most = GIANT_HURT.shatter * (i === Limb.Chest || i === Limb.Pelvis ? GIANT_HURT.waist : 1);
      if (hard > most * most) this.breakOff(i === Limb.Pelvis ? Joints.Waist : HANGS[i]);
    }
    this.rest = still ? this.rest + 1 : 0;
    if (this.rest < 60 && this.since < GIANT_HURT.heap) return;
    this.mode = GiantMode.Still;
    for (const b of this.bodies) b.setBodyType(this.R.RigidBodyType.Fixed, false);
  }

  /**
   * What he falls on, runs into and strikes. Standing masonry stops a part of him dead, as it does a ball; the work that took says
   * how many pieces give, the nearest first, and he and they go on together, each with its share of the way he had.
   */
  private crash(castle: CastleSim) {
    const C = GIANT_CRASH;
    let any = false;
    for (let i = 0; i < N; i++) {
      const v0 = this.v[i], b = this.bodies[i], speed = len(v0);
      if (speed < C.speed || !b.isDynamic()) continue;
      const col = this.colliders[i], p = b.translation(), q = b.rotation();
      let n = 0, at = vec(0, 0, 0);
      this.world.contactPairsWith(col, (other) => {
        const id = castle.stoneOf(other.handle);
        if (id === undefined || castle.shattered[id] || (castle.dynamic[id] && !castle.frozen[id])) return;
        this.world.contactPair(col, other, (m, flipped) => {
          for (let k = 0; k < m.numContacts(); k++) {
            const c = flipped ? m.localContactPoint2(k) : m.localContactPoint1(k), J = m.contactImpulse(k);
            if (!c || J <= 0) continue;
            n += J;
            at = mad(at, add(p, turned(q, c)), J);
          }
        });
      });
      let work = (n * speed) / 2;
      if (work < C.work * 0.05) continue;
      const w = mul(at, 1 / n), near: number[] = [], loose: number[] = [];
      castle.standingNear(w.x, w.y, w.z, C.reach, near);
      const far = (k: number) => { const s = castle.layout.stones[k], d = vec(past(abs(s.x - w.x) - s.hx), past(abs(s.y - w.y) - s.hy), past(abs(s.z - w.z) - s.hz)); return dot(d, d) + 0.05 * ((s.x - w.x) * (s.x - w.x) + (s.y - w.y) * (s.y - w.y) + (s.z - w.z) * (s.z - w.z)); };
      let mass = 0;
      for (const [, k] of near.map((k) => [far(k), k] as const).sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
        const s = castle.layout.stones[k];
        work -= C.work * (s.hard ?? 1) * (s.shape === "wedge" ? 1 : clamp((8 * s.hx * s.hy * s.hz) / C.block, 0.05, 1));
        if (work < 0) break;
        if (castle.dynamic[k] || s.part === "banner") continue;
        castle.looseNow(k);
        this.broke++;
        any = true;
        if (castle.shattered[k]) continue;
        loose.push(k);
        mass += castle.bodies[k].mass();
      }
      if (!loose.length) continue;
      // What pushed: this part, and as much of the rest of him as the engine put behind it.
      const lost = len(sub(v0, b.linvel())), behind = clamp(n / (lost + 0.1), b.mass(), this.mass), on = mul(v0, behind / (behind + mass));
      for (const k of loose) castle.bodies[k].setLinvel(on, true);
      b.setLinvel(on, true);
      castle.impacts.push({ x: w.x, y: w.y, z: w.z, strength: clamp(n / 40000, 0.2, 1) });
    }
    if (any) castle.supportNow();
  }

  /**
   * Men too near him, after the step: what moves of him sweeps them off their feet, and what comes down on them treads on them. He
   * does not so much as notice. Those of the other side who are still on their feet hack at his (`team`: his own side; -1: nobody
   * does), or only at those of `among`. Which men he got.
   */
  sweep(men: Minions, tick: number, team = -1, among: readonly Minion[] = men.list): number[] {
    const S = GIANT_SWEEP, got: number[] = [], c = this.middle, reach = this.mode === GiantMode.Dead ? S.far : S.near, at = [0, 0];
    let foes = 0, nearest: number = GIANT_TEMPER.near;
    if (this.mode === GiantMode.Still) return got;
    for (const m of among) {
      if (m.state !== MinionState.Upright || (m.x - c.x) * (m.x - c.x) + (m.z - c.z) * (m.z - c.z) > reach * reach) continue;
      // (A man on his feet is a post to the engine, and he would trip over him.)
      men.yielding(m);
      const y0 = m.wave >= 0 ? m.y : this.ground.heightAt(m.x, m.z);
      let by = -1, most = S.speed * S.speed;
      for (let i = 0; i < N; i++) {
        const v = this.bodies[i].linvel(), fast = dot(v, v);
        if (fast < most) continue;
        // How far the man's middle line is from this part, seen from the part.
        const p = this.bodies[i].translation(), d = GIANT_PARTS[i], [hx, hy, hz] = d.box ?? [d.round![1], d.round![0] + d.round![1], d.round![1]];
        const e = turned(conj(this.bodies[i].rotation()), vec(m.x - p.x, clamp(p.y, y0 + 0.3, y0 + 1.45) - p.y, m.z - p.z)), out = vec(past(abs(e.x) - hx), past(abs(e.y) - hy), past(abs(e.z) - hz));
        if (dot(out, out) > S.touch * S.touch) continue;
        by = i;
        most = fast;
      }
      if (by < 0) {
        if (team < 0 || m.team === team || this.mode === GiantMode.Dead) continue;
        // One of the other side, on his feet: he hacks at the nearer foot, if it stands on the ground in his reach.
        const away = [0, 1].map((k) => { const F = this.bodies[this.knee === k ? SHINS[k] : FEET[k]].translation(); return dsqrt((F.x - m.x) * (F.x - m.x) + (F.z - m.z) * (F.z - m.z)); }), leg = away[0] < away[1] ? 0 : 1;
        if (away[leg] < GIANT_HURT.pikes && this.grip[leg] > 0) at[leg]++;
        if (away[leg] < GIANT_TEMPER.near) foes++;
        if (away[leg] < nearest) {
          nearest = away[leg];
          this.foe = vec(m.x, y0, m.z);
        }
        continue;
      }
      const v = this.bodies[by].linvel(), p = this.bodies[by].translation(), trodden = v.y < -S.speed && p.y > y0;
      men.knock({ minion: m.id, vx: v.x * S.share, vy: trodden ? v.y : v.y * S.share + S.lift, vz: v.z * S.share, px: p.x, py: p.y, pz: p.z, extra: 0.6, cause: Cause.Masonry, wound: trodden ? { by: "burst", near: S.crush } : undefined }, tick);
      // (And over what lies under his feet afterwards.)
      for (const b of m.parts) this.passes(b.collider(0));
      got.push(m.id);
    }
    this.foes = foes;
    if (at[0]) this.hacked(0, at[0]);
    if (at[1]) this.hacked(1, at[1]);
    return got;
  }

  // ---- For the hash and the page ----

  hashInto(out: number[]) {
    const yes = (b: boolean) => (b ? 1 : 0);
    out.push(this.mode, this.since, this.heading, this.stance, this.phase, this.rate, yes(this.walking), yes(this.there), this.steps, this.stride, this.veer, this.drive, this.care, this.base, this.lift, this.rough, this.fright, this.torn, this.mass, this.knee, this.lost, this.rest, this.bent, this.slim, this.pulled, this.broke);
    out.push(...this.grip, ...this.numb, ...this.footYaw, ...this.gave, this.down, this.draw, this.rose, ...this.firm.map(yes), ...this.spent.map(yes), ...this.cracks, ...this.worn, this.foes, this.foe.x, this.foe.z, this.temper, yes(this.stamped), yes(this.stamps), this.stares, this.sight.x, this.sight.y, this.sight.z, this.turnsHead, this.bowsHead, this.twist, this.lean, this.flown, this.eager, this.asked.x, this.asked.y, this.asked.z);
    for (const h of [this.from, this.to]) out.push(h.x, h.y, h.z, h.yaw, h.up.x, h.up.z);
    for (const s of this.planted) out.push(s ? s.t : -1);
    for (const h of this.hands) out.push(h.at, h.t, h.id, h.to.x, h.to.y, h.to.z);
    if (this.nailed >= 0) out.push(this.nailed);
    if (this.goal) out.push(this.goal.x, this.goal.z, this.route.length);
    if (this.job) out.push(this.job.x, this.job.z, this.job.yaw);
    for (const b of this.bodies) {
      const p = b.translation(), q = b.rotation(), v = b.linvel(), w = b.angvel();
      out.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w, v.x, v.y, v.z, w.x, w.y, w.z);
    }
  }

  /** For the page: his fifteen parts as they are now, [x, y, z, qx, qy, qz, qw] each, from `o` on. */
  collect(out: Float32Array, o = 0): number {
    for (const b of this.bodies) {
      const p = b.translation(), q = b.rotation();
      out[o++] = p.x;
      out[o++] = p.y;
      out[o++] = p.z;
      out[o++] = q.x;
      out[o++] = q.y;
      out[o++] = q.z;
      out[o++] = q.w;
    }
    return o;
  }

  /** He leaves the world. */
  free() {
    for (const b of this.bodies) this.world.removeRigidBody(b);
    if (this.boulder) this.world.removeRigidBody(this.boulder);
  }
}
