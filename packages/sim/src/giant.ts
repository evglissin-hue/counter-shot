// A giant (phase 5, 5.4): eight metres of stone, fifteen bodies on fourteen
// joints in the match's own world. Work in progress.
import { GIANT_GAIT, GIANT_JOINTS, GIANT_PARTS, Joints, Limb } from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt } from "@keepfall/core";
import type { Rapier } from "./castleSim";

type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;
type Joint = ReturnType<World["createImpulseJoint"]>;
type Collider = ReturnType<World["createCollider"]>;
type Hinge = InstanceType<Rapier["RevoluteImpulseJoint"]>;
type Ball = InstanceType<Rapier["SphericalImpulseJoint"]>;

export interface V { x: number; y: number; z: number }
export interface Q { x: number; y: number; z: number; w: number }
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
const flat = (a: V): V => ({ x: a.x, y: 0, z: a.z });
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const abs = (x: number) => (x < 0 ? -x : x);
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
export function angleOf(s: number): number {
  const c = s < -1 ? -1 : s > 1 ? 1 : s, a = c < 0 ? -c : c;
  const far = a > 0.72, u = far ? dsqrt((1 - a) / 2) : a, u2 = u * u;
  let x = u * (1 + u2 * (1 / 6 + u2 * (3 / 40 + u2 * (15 / 336))));
  for (let i = 0; i < 2; i++) x -= (dsin(x) - u) / dcos(x);
  const r = far ? DPI / 2 - 2 * x : x;
  return c < 0 ? -2 * r : 2 * r;
}
/** e to the x (0 to 5 or so). */
export function dexp(x: number): number {
  const u = x / 32;
  let e = 1 + u * (1 + (u / 2) * (1 + (u / 3) * (1 + (u / 4) * (1 + u / 5))));
  for (let i = 0; i < 5; i++) e *= e;
  return e;
}
const wrap = (a: number): number => { while (a > DPI) a -= 2 * DPI; while (a < -DPI) a += 2 * DPI; return a; };
/** The way a point lies, as a yaw (0 along +z). */
function yawTo(dx: number, dz: number): number {
  const d = dsqrt(dx * dx + dz * dz) + 1e-9, a = angleOf(dx / d) / 2;
  if (dz >= 0) return a;
  return dx >= 0 ? DPI - a : -DPI - a;
}
const front = (yaw: number): V => vec(dsin(yaw), 0, dcos(yaw));
const left = (f: V): V => vec(f.z, 0, -f.x);

const HZ = 60, G = 9.81, DT = 1 / HZ;
const N = GIANT_PARTS.length;
const FEET = [Limb.FootL, Limb.FootR] as const;
/** As long as a leg gets, a little bent. */
const LEG = 3.09;
/** Drawn out this far from hip to ankle, a leg pulls its foot out of the ground. */
const TAUT = 3.145;
const THIGH = 1.6, SHIN = 1.55, ANKLE = 0.5, HIP_X = 0.68, HIP_Y = -0.25;
const SOLE = GIANT_PARTS[Limb.FootL].box!;
/** A foot's middle from its ankle, in its own frame. */
const FOOT_AT = vec(0, -0.25, 0.2);
/** What of him his foot bears without his muscles: itself, and the leg that stands on it. */
/** A foot in the air, a share of the way along: picked up first, carried over, set down last; and the line it is lifted from, from where it stood to where it goes. */
const over = (s: number): number => smooth(s / 0.36) * smooth((1 - s) / 0.36);
const rideAt = (from: number, to: number, s: number): number => from + (to - from) * (to > from ? smooth(s / 0.6) : smooth((s - 0.4) / 0.6));
const along = (s: number): number => smooth((s - 0.04) / Giant.ALONG);
/** The paces he may go at, as multiples of his own. */
const PACES = [0.8, 0.9, 1, 1.12, 1.27, 1.5, 1.8, 2.1];
const BORNE = GIANT_PARTS[Limb.FootL].mass + GIANT_PARTS[Limb.ShinL].mass + GIANT_PARTS[Limb.ThighL].mass / 2;

export interface Ground { heightAt(x: number, z: number): number }

/** A foot set down: on what, how long ago, how it touched and how it comes to lie. */
interface Planted { on: Body; t: number; p: V; q: Q; p1: V; q1: Q }
/** Ticks a foot takes to sink into its place. */
const SINK = 6;

/** Where a foot goes down: its middle on the ground, which way it points and how the ground lies there. */
interface Hold { x: number; y: number; z: number; yaw: number; up: V }

export class Giant {
  readonly bodies: Body[] = [];
  readonly colliders: Collider[] = [];
  readonly joints: Array<Joint | null> = [];
  readonly own = new Set<number>();
  readonly p: V[] = []; readonly q: Q[] = []; readonly v: V[] = []; readonly w: V[] = [];
  readonly mass: number;
  private last: number[][] = [];
  private ball: Ball;
  private axes: number[];
  // How he goes.
  heading: number;
  stance: 0 | 1 = 0;
  /** How far through the step he is (0 to 1; both feet are down until `both`), and how much faster than his own pace it goes. */
  phase = 0;
  rate = 1;
  walking = false;
  from: Hold;
  to: Hold;
  lift = 0.5;
  footYaw: [number, number];
  /** The ground his hips ride over. */
  base: number;
  grip: [number, number] = [0, 0];
  load: [number, number] = [0, 0];
  goal: { x: number; z: number; yaw?: number } | null = null;
  /** How far from his balance he is (0 to 1): his arms go out. */
  fright = 0;
  steps = 0;
  // for looking at
  P: V = vec(0, 0, 0); xi: V = vec(0, 0, 0); com: V = vec(0, 0, 0); F: V = vec(0, 0, 0);
  dbg: number[] = [];
  static EXTRA = 4; static UP = 30; static GIVE = 0; static HELP = 0; static MODE = 1; static OWN = 0.5; static PF = 0.42; static PS = 0.24; static CF = 0.6; static CS = 0.33; static ANK = 1; static ZP = 5; static ZD = 11; static ZUP = 0.8; static SWING = 110; static GYRO = 200000; static WIDE = 0.4; static FIRM = 0.3; static LEVEL = 0.5; static CARE = 0.5; static STEER = 1; static LOW = 0.3; static KP = 0.5; static LEARN = 0.12; static DRIVE = 0.45; static LOG = 0; static PLANT = 1; static ALONG = 0.78; static LANDK = 0.2; static STK = 0.15; static ANKL = 0.3; static TWIST = 4;

  constructor(private R: Rapier, private world: World, private ground: Ground, x: number, z: number, yaw: number, readonly bit = 0x0020) {
    this.heading = yaw;
    this.footYaw = [yaw, yaw];
    const y0 = ground.heightAt(x, z) + 0.02, q = qy(yaw);
    this.base = y0;
    let m = 0;
    const groups = ((bit << 16) | (0xffff & ~bit)) >>> 0;
    for (const d of GIANT_PARTS) {
      const at = add(vec(x, y0, z), turned(q, vec(d.at[0], d.at[1], d.at[2])));
      const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(q).setCanSleep(false).setLinearDamping(0.02).setAngularDamping(0.1).setAdditionalSolverIterations(Giant.EXTRA));
      const cd = d.box ? R.ColliderDesc.cuboid(d.box[0], d.box[1], d.box[2]) : R.ColliderDesc.capsule(d.round![0], d.round![1]);
      const foot = d.grip !== undefined && Giant.TWIST > 0;
      if (foot) { const [hx, hy, hz] = d.box!, m = (d.mass / 3) * Giant.TWIST; cd.setMassProperties(d.mass, vec(0, 0, 0), vec(m * (hy * hy + hz * hz), m * (hx * hx + hz * hz), m * (hx * hx + hy * hy)), ONE); } else cd.setMass(d.mass);
      const c = world.createCollider(cd.setFriction(d.grip ?? 0.8).setRestitution(0).setCollisionGroups(groups), b);
      this.bodies.push(b); this.colliders.push(c); this.own.add(c.handle);
      this.p.push(at); this.q.push({ ...q }); this.v.push(vec(0, 0, 0)); this.w.push(vec(0, 0, 0));
      m += d.mass;
    }
    this.mass = m;
    // (This build of the engine hands a ball joint back as a plain one, without its motors' calls: they are borrowed from its class.)
    this.ball = R.SphericalImpulseJoint.prototype;
    this.axes = [R.JointAxis.AngX, R.JointAxis.AngY, R.JointAxis.AngZ];
    for (const j of GIANT_JOINTS) {
      const a = GIANT_PARTS[j.parent].at, b = GIANT_PARTS[j.child].at;
      const a1 = vec(j.at[0] - a[0], j.at[1] - a[1], j.at[2] - a[2]), a2 = vec(j.at[0] - b[0], j.at[1] - b[1], j.at[2] - b[2]);
      const data = j.hinge ? R.JointData.revolute(a1, a2, vec(1, 0, 0)) : R.JointData.spherical(a1, a2);
      const joint = world.createImpulseJoint(data, this.bodies[j.parent], this.bodies[j.child], true);
      if (j.hinge) { const h = joint as Hinge; h.configureMotorModel(R.MotorModel.ForceBased); h.setMotorMaxForce(j.strength); if (j.limits) h.setLimits(j.limits[0], j.limits[1]); }
      else for (const ax of this.axes) { this.ball.configureMotorModel.call(joint as Ball, ax, R.MotorModel.ForceBased); this.ball.setMotorMaxForce.call(joint as Ball, ax, j.strength); }
      this.joints.push(joint);
      this.last.push([0, 0, 0]);
    }
    const at = (i: number): Hold => ({ x: this.p[FEET[i]].x, y: y0, z: this.p[FEET[i]].z, yaw, up: vec(0, 1, 0) });
    this.from = at(1);
    this.to = at(1);
    this.setStep();
  }

  /**
   * The step as a pendulum over his foot: he falls away from the spot he stands on, e times as far every 1/w0 seconds. While both
   * feet are down that spot passes from one to the other; what that adds by the end of the step, from each sixtieth of it on (`pass`).
   */
  private w0 = 0;
  private E = 0;
  private pass: number[] = [];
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

  /** Muscle: hold this pose at this joint (the child as turned in its parent), at so much of its strength. */
  pose(j: number, q: Q, k = 1) {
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
  bend(j: number, a: number, k = 1) {
    this.pose(j, qx(a), k);
  }

  read() {
    for (let i = 0; i < N; i++) {
      const b = this.bodies[i];
      b.translation(this.p[i] as never); b.rotation(this.q[i] as never); b.linvel(this.v[i] as never); b.angvel(this.w[i] as never);
    }
  }

  /** The leg's muscles: thigh and shin so that the ankle is at `A`, the knee towards `f`, and the foot turned as `foot`. */
  private leg(i: number, A: V, f: V, foot: Q, k: number, ankle = k) {
    const pel = this.q[Limb.Pelvis], hip = add(this.p[Limb.Pelvis], turned(pel, vec(i ? -HIP_X : HIP_X, HIP_Y, 0)));
    const d = sub(A, hip), D = clamp(len(d), 0.9, THIGH + SHIN - 0.015), u = unit(d);
    const fp = unit(mad(f, u, -dot(f, u)));
    const ca = clamp((THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D), -1, 1), sa = dsqrt(1 - ca * ca);
    const t = add(mul(u, ca), mul(fp, sa));
    const X = unit(cross(fp, u)), Y = mul(t, -1), thigh = fromAxes(X, Y, cross(X, Y));
    const Yk = mul(unit(mad(mul(u, D), t, -THIGH)), -1), shin = fromAxes(X, Yk, cross(X, Yk));
    const J = i ? Joints.HipR : Joints.HipL;
    this.pose(J, qmul(conj(pel), thigh), k);
    this.pose(J + 1, qmul(conj(thigh), shin), k);
    this.pose(J + 2, qmul(conj(shin), foot), ankle);
  }

  private ray: InstanceType<Rapier["Ray"]> | null = null;
  /** What he would stand on here: the ground, or whatever lies on it (not himself, nor men on their feet). */
  floor(x: number, z: number, near: number): number {
    const R = this.R, top = near + 3.5;
    const ray = (this.ray ??= new R.Ray(vec(0, 0, 0), vec(0, -1, 0)));
    ray.origin.x = x; ray.origin.y = top; ray.origin.z = z;
    const hit = this.world.castRay(ray, 12, true, R.QueryFilterFlags.EXCLUDE_KINEMATIC, ((0xffff << 16) | (0xffff & ~this.bit)) >>> 0);
    return hit ? top - hit.timeOfImpact : this.ground.heightAt(x, z);
  }

  /** How rough the ground is where the foot in the air comes down (m), and the last spot looked at. */
  rough = 0;
  private seen = { x: 1e9, z: 1e9, fixed: false };
  /** How the ground lies under a foot put down here: how rough it is (m: how far the worst of it stands out of the flat). */
  private hold(x: number, z: number, yaw: number, near: number, into: Hold): number {
    const f = front(yaw), l = left(f), a = 0.62, b = 0.36;
    const hf = this.floor(x + f.x * a, z + f.z * a, near), hb = this.floor(x - f.x * a, z - f.z * a, near), hl = this.floor(x + l.x * b, z + l.z * b, near), hr = this.floor(x - l.x * b, z - l.z * b, near), hc = this.floor(x, z, near);
    const sf = clamp((hf - hb) / (2 * a), -0.6, 0.6), sl = clamp((hl - hr) / (2 * b), -0.6, 0.6);
    const mean = (hf + hb + hl + hr + hc) / 5;
    let over = -9, under = 9;
    for (const h of [hc - mean, hf - sf * a - mean, hb + sf * a - mean, hl - sl * b - mean, hr + sl * b - mean]) { if (h > over) over = h; if (h < under) under = h; }
    // It rests on the highest of what is under it.
    into.x = x; into.z = z; into.yaw = yaw; into.y = mean + clamp(over, 0, 1) * 0.6;
    // (Loose stones he presses flatter than they lie.)
    const flatter = over - under > 0.2 ? Giant.LEVEL : 1;
    into.up = unit(vec((-f.x * sf - l.x * sl) * flatter, 1, (-f.z * sf - l.z * sl) * flatter));
    const steep = dsqrt(sf * sf + sl * sl);
    return over - under + steep * 0.3 + (steep > 0.4 ? (steep - 0.4) * 2.5 : 0);
  }
  private other: Hold = { x: 0, y: 0, z: 0, yaw: 0, up: vec(0, 1, 0) };
  /**
   * Where the foot in the air is to come down: at this spot, where his fall takes him; on bad ground on the best place near it,
   * chosen once and kept to (his balance is then aimed at that place: `plan`). And how high it must go on the way.
   */
  private look(x: number, z: number, yaw: number) {
    const s = this.seen, t = this.to;
    if (s.fixed && (x - t.x) * (x - t.x) + (z - t.z) * (z - t.z) < 0.4) return;
    const dx = x - s.x, dz = z - s.z;
    if (!s.fixed && dx * dx + dz * dz < 0.02) { t.x = x; t.z = z; t.yaw = yaw; return; }
    s.x = x; s.z = z; s.fixed = false;
    const near = t.y;
    let best = (this.rough = this.hold(x, z, yaw, near, t));
    if (best > 0.2) {
      s.fixed = true;
      const f = front(yaw), l = left(f), out = this.stance ? 1 : -1;
      for (const [a, b] of [[0.4, 0], [-0.4, 0], [0, 0.4], [0.35, 0.3], [-0.35, 0.3]] as const) {
        const r = this.hold(x + f.x * a + l.x * b * out, z + f.z * a + l.z * b * out, yaw, near, this.other);
        if (r + 0.12 < best) { best = r + 0.12; this.rough = r; const o = this.to; this.to = this.other; this.other = o; }
      }
    }
    // Over what lies between, for the whole width of the foot and its toes.
    const a = this.from, b = this.to, fx = b.x - a.x, fz = b.z - a.z, d = dsqrt(fx * fx + fz * fz) + 1e-6, ux = fx / d, uz = fz / d, top = a.y > b.y ? a.y : b.y;
    this.lift = GIANT_GAIT.lift;
    if (d > 0.5) for (const t of [0.2, 0.45, 0.7, 0.9]) for (const o of [-0.34, 0.34]) {
      const h = this.floor(a.x + fx * t + ux * 0.6 + uz * o, a.z + fz * t + uz * 0.6 - ux * o, top) + 0.2 - rideAt(a.y, b.y, t), need = h / (over(t) > 0.35 ? over(t) : 0.35);
      if (need > this.lift) this.lift = need < 1.7 ? need : 1.7;
    }
  }

  /** A foot flat on ground that lies so, pointing that way. */
  private flatOn(up: V, yaw: number): Q {
    const f = front(yaw), Z = unit(mad(f, up, -dot(f, up)));
    return fromAxes(cross(up, Z), up, Z);
  }

  /** Before the world's step: everything his muscles do. */
  before() {
    this.read();
    this.sink();
    const A = GIANT_GAIT, M = this.mass, w0 = this.w0, E = this.E, J = this.pass[0];
    // His middle, how it goes, and where that takes it.
    let c = vec(0, 0, 0), cv = vec(0, 0, 0);
    for (let i = 0; i < N; i++) { const m = GIANT_PARTS[i].mass / M; c = mad(c, this.p[i], m); cv = mad(cv, this.v[i], m); }
    this.com = c;
    const xi = (this.xi = vec(c.x + cv.x / w0, 0, c.z + cv.z / w0));
    const feet = FEET.map((f) => this.p[f]), sole = FEET.map((f, i) => mad(feet[i], turned(this.q[f], vec(0, 1, 0)), -SOLE[1]));
    const restless = this.wish(c);
    const st = this.stance, sw = st ? 0 : 1, sg = st ? -1 : 1, S = flat(feet[st]);
    const W = A.width, ahead = (1 - J) / (E - 1), inside = (W * (1 + J)) / (E + 1);
    const mid = mul(add(feet[0], feet[1]), 0.5);
    let P = vec(0, 0, 0), share: [number, number] = [0, 0], fright = 0;
    let both = !this.walking || this.phase < A.both;
    if (this.walking) {
      const nf = this.heading + this.veer, ff = front(nf), ll = left(ff), way = dot(cv, ff) * A.step, go = clamp(this.stride, way - 1, way + 1);
      const r2 = add(mul(ff, go * (1 + ahead)), mul(ll, sg * (W - inside))), uN = add(S, add(mul(ff, go), mul(ll, -sg * W)));
      const Jn = this.pass[Math.round(clamp(this.phase, 0, 1) * 60)], En = dexp(w0 * A.step * clamp(1 - this.phase, 0, 1));
      const fy = this.footYaw[st], ux = front(fy), ul = left(ux), t = this.patch[st], wide = Giant.WIDE;
      // The spot he stands on, and where the next foot has to go down for it, at this pace.
      const plan = (rate: number): { P: V; u: V; f: number; l: number } => {
        const Er = dexp((w0 * A.step * clamp(1 - this.phase, 0, 1)) / rate), Jr = (Jn * Er) / En / rate;
        const land = (p: V): V => {
          const D = sub(sub(sub(mul(xi, Er), mul(p, Er - 1)), mul(sub(flat(feet[sw]), p), Jr)), S);
          return mad(add(S, sub(D, mul(sub(r2, mul(D, J)), 1 / (E - J)))), ff, -this.drive);
        };
        const miss = sub(land(S), this.seen.fixed ? flat(this.to as V) : uN), kP = ((1 - this.tall * (1 - Giant.KP)) * (E - J)) / E / (Er - 1 - Jr + 0.15), dP = mul(miss, kP);
        const p = add(S, add(mul(ux, clamp(dot(dP, ux), t[0] * 0.6 - wide, t[1] * 0.6 + wide)), mul(ul, clamp(dot(dP, ul), t[2] * 0.6 - wide, t[3] * 0.6 + wide))));
        const u = land(p), r = sub(u, S);
        return { P: p, u, f: dot(r, ff), l: dot(r, ll) * -sg };
      };
      // The pace that brings that foot nearest to where it should go: a little sooner or later than his own, much sooner when he is thrown.
      let best = Infinity, pace = this.rate, pl = plan(this.rate);
      // (No sooner than his leg can swing that far.)
      const rest = (1 - this.phase) * A.step, far = this.phase < A.both ? 4 : len(flat(sub(this.to as V, feet[sw]))) + 0.6, soon = dsqrt((6 * far) / Giant.SWING), fast = rest > 0.05 ? clamp(rest / soon, 1, 3) : 1;
      for (const r of PACES) {
        if (r > fast) break;
        const q = plan(r), past = (x: number) => (x > 0 ? x : 0), out = past(q.f - A.reach) + past(-A.reach * 0.7 - q.f) + past(-A.cross - q.l) + past(q.l - A.wide);
        const cost = (q.l - W) * (q.l - W) + 0.15 * (q.f - go) * (q.f - go) + Giant.OWN * (r - 1) * (r - 1) + 0.25 * (r - this.rate) * (r - this.rate) + 6 * out * out;
        if (cost < best) { best = cost; pace = r; pl = q; }
      }
      this.rate += (pace - this.rate) * 0.5;
      fright = clamp((this.rate - 1.1) / 0.8, 0, 1);
      if (both) {
        const k = smooth(this.phase / A.both);
        P = mix(flat(feet[sw]), pl.P, k);
        share[st] = k; share[sw] = 1 - k;
      } else { P = pl.P; share[st] = 1; }
      if (this.phase < 0.9) {
        const rf = clamp(pl.f, -A.reach * 0.7, A.reach), rl = clamp(pl.l, -A.cross, A.wide);
        const u = add(S, add(mul(ff, rf), mul(ll, -sg * rl)));
        this.look(u.x, u.z, nf);
      }
      this.phase += (this.rate * DT) / A.step;
      if ((this.phase >= 1 || (this.phase > 0.82 && len(flat(sub(this.to as V, feet[sw]))) < 0.45)) && (this.grip[sw] > 0 || this.phase > 1.6)) {
        // It is down: that is the foot he stands on now.
        // (Each step costs him some of his way: what he loses he makes good by putting his feet down a little sooner. Learnt from one step to the next.)
        const made = dot(sub(flat(feet[sw]), S), ff), bad = clamp(abs(sole[sw].y - sole[st].y) * 1.4 - 0.2 + this.rough * 2, 0, 1);
        this.care = bad > this.care ? bad : this.care * 0.7;
        if (this.care < 0.2 && this.rate < 1.2 && this.stride > 0.8) this.drive = clamp(this.drive + (this.stride - made) * Giant.LEARN, -0.25, Giant.DRIVE);
        else this.drive *= 0.7;
        this.stance = sw; this.phase = 0; this.steps++;
        this.heading = this.to.yaw; this.footYaw[sw] = this.to.yaw; this.lies[sw] = this.to.up; this.firm[sw] = this.rough < Giant.FIRM;
        this.lifted(st);
        this.choose(c);
        this.rate = 1 + (this.rate - 1) * 0.6;
        if (!restless && len(sub(xi, flat(mid))) < 0.45 && abs(dot(sub(feet[0], feet[1]), front(this.heading))) < 0.7) this.walking = false;
      }
    } else {
      // Standing: the spot he stands on goes a little further than where he is falling to, and he comes back.
      this.rate = 1;
      let goal = flat(mid);
      const f = front(this.heading), l = left(f);
      if (restless) {
        const Ed = dexp(w0 * A.both * A.step), Jd = (J * Ed) / E;
        goal = mad(S, l, -sg * (inside * Ed - W * Jd));
        const e = sub(xi, goal);
        if (abs(dot(e, l)) < 0.25 && abs(dot(e, f)) < 0.7 && this.grip[st] > 0) { this.walking = true; this.phase = A.both; this.lifted(sw); this.stride = 0; this.choose(c); }
      }
      const Pw = add(goal, mul(sub(xi, goal), 2.4));
      const ab = flat(sub(feet[1], feet[0])), k = clamp(dot(sub(Pw, flat(feet[0])), ab) / dot(ab, ab), 0, 1), on = mix(flat(feet[0]), flat(feet[1]), k);
      const o = sub(Pw, on);
      P = add(on, add(mul(f, clamp(dot(o, f), -0.5 - Giant.WIDE, 0.5 + Giant.WIDE)), mul(l, clamp(dot(o, l), -0.28 - Giant.WIDE, 0.28 + Giant.WIDE))));
      share = [1 - k, k];
      const lost = sub(xi, flat(mid));
      if (abs(dot(lost, f)) > 0.75 || abs(dot(lost, l)) > 0.95) {
        // Pushed: a step to catch himself, with the foot on the side he falls to.
        this.stance = dot(lost, l) > 0 ? 1 : 0;
        this.walking = true; this.phase = A.both * 0.8; this.lifted(this.stance ? 0 : 1); this.stride = 0; this.veer = 0;
      }
      both = true;
    }
    this.fright += (fright - this.fright) * 0.12;
    const foot = (i: number) => this.p[FEET[i]];
    // How high he holds his hips: over the ground he stands on, or already over where he goes down to.
    const s = clamp((this.phase - A.both) / (1 - A.both), 0, 1), gs = sole[this.stance].y;
    const under = this.walking ? gs + (this.to.y < gs && this.phase >= A.both ? (this.to.y - gs) * smooth((s + 0.1) / 0.95) : 0) : (sole[0].y + sole[1].y) / 2;
    this.base += clamp(under - this.base, -2.2 * DT * this.rate, 1.3 * DT * this.rate);
    const rise = this.walking ? A.bob * (this.phase >= A.both ? 2 * dsin(DPI * s) - 1 : -1) : 0;
    const pel = this.p[Limb.Pelvis], pv = this.v[Limb.Pelvis];
    // ... and no higher than his legs reach, to where they stand and to where the next comes down.
    let hips = this.base + ANKLE + A.hips - HIP_Y + rise - this.fright * 0.18;
    for (const i of [0, 1]) {
      const air = this.walking && i !== this.stance && this.phase >= A.both;
      if (air && s < 0.25) continue;
      // (By the time it lands he is that much further on: he falls that way, faster and faster.)
      const t = air ? ((1 - s) * (1 - A.both) * A.step) / this.rate : 0, hip = mad(mad(add(pel, turned(this.q[Limb.Pelvis], vec(i ? -HIP_X : HIP_X, HIP_Y, 0))), cv, t), sub(c, P), this.tall * 0.5 * w0 * w0 * t * t);
      const at = air ? add(vec(this.to.x, this.to.y + ANKLE, this.to.z), mul(front(this.to.yaw), -FOOT_AT.z * this.tall)) : sub(foot(i), turned(this.q[FEET[i]], FOOT_AT)), d2 = (hip.x - at.x) * (hip.x - at.x) + (hip.z - at.z) * (hip.z - at.z);
      if (!air && share[i] < 0.3) continue;
      const most = at.y + dsqrt(clamp(LEG * LEG - d2, 1.6, LEG * LEG)) - HIP_Y;
      if (most < hips) hips = most;
      if (Giant.LOG) console.log('  hips', i, air ? 'air' : 'down', 'd', dsqrt(d2).toFixed(2), 'most', most.toFixed(2), 'share', share[i].toFixed(2), 'base', this.base.toFixed(2), 'pel', pel.y.toFixed(2), 'phase', this.phase.toFixed(2), 'rise', rise.toFixed(2), 'fright', this.fright.toFixed(2));
    }
    // (He lets himself down and pushes himself up no faster than so: sprung up, he would leave the ground, and off it he has no hold on anything.)
    const climb = clamp(Giant.ZP * (hips - pel.y), -2.4, Giant.ZUP), av = clamp(Giant.ZD * (climb - pv.y), -6, 9);
    P.y = share[0] * sole[0].y + share[1] * sole[1].y;
    this.P = P;
    const h = clamp(c.y - P.y, 2, 5), wh = (G + av) / h;
    const F = (this.F = vec(M * wh * (c.x - P.x), M * (G + av) - BORNE * G, M * wh * (c.z - P.z)));
    // Upright: what his foot can bear of it, and the rest by pushing the ground away sideways.
    const yawP = this.walking ? this.heading + wrap(this.to.yaw - this.heading) * smooth(this.phase) * 0.5 : this.heading;
    const Qd = qmul(qy(yawP), qx(this.walking ? 0.06 : 0.02));
    let e = qmul(Qd, conj(this.q[Limb.Pelvis])); if (e.w < 0) e = { x: -e.x, y: -e.y, z: -e.z, w: -e.w };
    const om = this.w[Limb.Pelvis], I = 45000, Iy = 22000, k1 = Giant.UP, k2 = 1.7 * dsqrt(Giant.UP);
    let T = vec(I * (k1 * 2 * e.x - k2 * om.x), 0, I * (k1 * 2 * e.z - k2 * om.z));
    const N0 = F.y > 1000 ? F.y : 1000;
    // What the ground under his feet cannot bear of it, the weight in his chest does (`gyro`): a turning moment, never a push: what moves him is the ground alone.
    let gyro = vec(0, 0, 0);
    {
      const i = share[1] > 0.5 ? 1 : 0, ux = front(this.footYaw[i]), ul = left(ux), o = sub(P, flat(mix(foot(0), foot(1), share[1]))), t = this.patch[i];
      const sp = both ? 1.2 * (share[0] < share[1] ? share[0] : share[1]) : 0;
      const pw = dot(T, ul), rw = dot(T, ux);
      // The spot under his sole nearest to the one he would like, and what that leaves over.
      const a0 = clamp(dot(o, ux), t[0] * 0.6, t[1] * 0.6), b0 = clamp(dot(o, ul), t[2] * 0.6 - sp, t[3] * 0.6 + sp), da = dot(o, ux) - a0, db = dot(o, ul) - b0;
      P = mad(mad(P, ux, -da), ul, -db); this.P = P;
      const pitch = clamp(pw, N0 * (a0 - t[1] * 0.85), N0 * (a0 - t[0] * 0.85)), roll = clamp(rw, N0 * (t[2] * 0.85 - sp - b0), N0 * (t[3] * 0.85 + sp - b0));
      const live = share[0] * this.grip[0] + share[1] * this.grip[1], most = Giant.GYRO * live;
      // (A push at a spot so far behind the one that would leave him upright turns him over it.)
      const lp = da * F.y, lr = -db * F.y;
      const gp = clamp(pw - pitch - lp, -most, most), gr = clamp(rw - roll - lr, -most, most);
      gyro = add(mul(ul, gp), mul(ux, gr));
      const left1 = pw - pitch - lp - gp, left2 = rw - roll - lr - gr, push = N0 * 0.4, fz = clamp(-left1 / h, -push, push), fx = clamp(left2 / h, -push, push);
      F.x += ux.x * fz + ul.x * fx; F.z += ux.z * fz + ul.z * fx;
      T = add(mul(ul, pitch), mul(ux, roll));
      this.dbg = [pw / 1000, pitch / 1000, rw / 1000, roll / 1000, fz / 1000, fx / 1000, gp / 1000, gr / 1000];
    }
    T.y = clamp(Iy * (k1 * 2 * e.y - k2 * om.y), -N0 * 0.3, N0 * 0.3);
    const on = mix(foot(0), foot(1), share[1]);
    const pb = this.bodies[Limb.Pelvis];
    const ch = this.bodies[Limb.Chest]; ch.resetTorques(false);
    if (Giant.MODE) { for (const b of [pb, this.bodies[FEET[0]], this.bodies[FEET[1]]]) { b.resetForces(false); b.resetTorques(false); } }
    pb.addTorque(mul(gyro, 0.4), true); ch.addTorque(mul(gyro, 0.6), true);
    for (const i of [0, 1]) {
      const k = share[i] * this.grip[i], fb = this.bodies[FEET[i]];
      if (k <= 0) continue;
      const Pi = add(P, flat(sub(foot(i), on))); Pi.y = sole[i].y;
      if (Giant.MODE) {
        pb.addForceAtPoint(mul(F, k), Pi, true); pb.addTorque(mul(T, k), true);
        fb.addForceAtPoint(mul(F, -k), Pi, true); fb.addTorque(mul(T, -k), true);
      } else {
        pb.applyImpulseAtPoint(mul(F, k * DT), Pi, true); pb.applyTorqueImpulse(mul(T, k * DT), true);
        fb.applyImpulseAtPoint(mul(F, -k * DT), Pi, true); fb.applyTorqueImpulse(mul(T, -k * DT), true);
      }
    }
    // Legs.
    for (const i of [0, 1]) {
      if (this.walking && i !== this.stance && this.phase >= A.both) {
        const a = this.from, b = this.to, sp = clamp((this.phase - A.both) / (1 - A.both), 0, 2), k = along(sp);
        // Something in the way: higher.
        if (this.grip[i] > 0 && sp > 0.15 && sp < 0.8 && len(flat(sub(foot(i), b as V))) > 0.45) this.lift += this.lift < 2 ? 0.04 : 0;
        const yaw = a.yaw + wrap(b.yaw - a.yaw) * smooth(sp), y = rideAt(a.y, b.y, sp) + over(sp) * this.lift - (sp > 1 ? (sp - 1) * 0.8 : 0);
        const n = unit(mix(a.up, b.up, k)), pitch = 0.5 * dsin(DPI * clamp(sp * 1.6, 0, 1)) * (1 - clamp(sp, 0, 1)) - 0.18 * smooth((sp - 0.6) / 0.35) * (1 - smooth((sp - 0.94) / 0.1));
        const q = qmul(this.flatOn(n, yaw), qx(pitch));
        const at = mad(vec(a.x + (b.x - a.x) * k, y, a.z + (b.z - a.z) * k), turned(q, vec(0, 1, 0)), SOLE[1]);
        { const down = sp > 0.6 && this.grip[i] > 0; this.leg(i, sub(at, turned(q, FOOT_AT)), front(yaw), q, down ? Giant.LANDK : 1, down ? Giant.ANKL : 1); }
      } else this.leg(i, sub(foot(i), turned(this.q[FEET[i]], FOOT_AT)), front(this.footYaw[i]), this.flatOn(this.lies[i], this.footYaw[i]), Giant.STK, this.walking && i === this.stance && this.phase < 0.15 ? Giant.ANKL : Giant.ANK);
    }
    // Everything above.
    const sway = this.walking ? dcos(DPI * clamp(this.phase, 0, 1)) * (this.stance ? -1 : 1) : 0, amp = A.arms * clamp(this.stride / 1.5, 0.25, 1), out = this.fright;
    this.pose(Joints.Waist, qmul(qy(-sway * A.twist), qx(0.05 + out * 0.1)));
    this.pose(Joints.Neck, qmul(qy(sway * A.twist * 0.8), qx(0.05)));
    for (const i of [0, 1]) {
      const g = i ? -1 : 1, a = sway * amp * g * (1 - out), Jn = i ? Joints.ShoulderR : Joints.ShoulderL;
      this.pose(Jn, qmul(qz(g * (0.16 + out * 1.1)), qx(a - 0.05 - out * 0.3)));
      this.bend(Jn + 1, -0.45 - (a < 0 ? -a * 0.8 : 0) - out * 0.3);
      this.pose(Jn + 2, ONE);
    }
  }

  /** How long the step he is taking is, and how far he turns in it: settled when a foot comes down, and kept to until the next. */
  stride = 0;
  private drive = 0;
  /** Bad ground: he goes lower and more carefully (0 to 1; it wears off over a few steps). */
  private care = 0;
  private get tall(): number { return 1 - clamp(this.care * 3, 0, 1); }
  veer = 0;
  private way = { far: 0, off: 0 };
  /** Where he would like to be going (true: he has reason to take a step). */
  private wish(c: V): boolean {
    const w = this.way;
    w.far = 0; w.off = 0;
    if (!this.goal) return false;
    const dx = this.goal.x - c.x, dz = this.goal.z - c.z, d = dsqrt(dx * dx + dz * dz);
    if (d > 0.7) { w.far = d; w.off = wrap(yawTo(dx, dz) - this.heading); }
    else if (this.goal.yaw !== undefined) w.off = wrap(this.goal.yaw - this.heading);
    return w.far > 0 || abs(w.off) > 0.12;
  }
  private choose(c: V) {
    const A = GIANT_GAIT, h = this.heading;
    this.wish(c);
    const { far, off } = this.way;
    // He picks his way: of a few headings the one whose ground is the least steep, where his left foot goes and where his right one does, if it does not lead him too far off.
    let to = off, step = 0, ahead = 0;
    if (far > 3 && Giant.STEER) {
      const want = clamp(off, -0.9, 0.9);
      let best = Infinity;
      for (const d of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]) {
        const f = front(h + want + d), l = left(f);
        let bad = 0, cost = abs(d) * 0.6 + abs(want + d) * 0.12, yl = this.floor(c.x + l.x * 0.7, c.z + l.z * 0.7, this.base), yr = this.floor(c.x - l.x * 0.7, c.z - l.z * 0.7, this.base), first = 0;
        for (let m = 1.5; m <= 9 && m < far; m += 1.5) {
          const x = c.x + f.x * m, z = c.z + f.z * m, nl = this.floor(x + l.x * 0.7, z + l.z * 0.7, yl), nr = this.floor(x - l.x * 0.7, z - l.z * 0.7, yr);
          for (const steep of [abs(nl - yl) / 1.5, abs(nr - yr) / 1.5, abs(nl - nr) / 1.4]) if (steep > 0.4) { cost += (steep - 0.4) * 2; bad += steep - 0.4; if (m < 4) first += steep - 0.4; }
          yl = nl; yr = nr;
        }
        if (cost < best) { best = cost; to = want + d; step = first; ahead = bad; }
        if (d === 0 && cost < 0.2) break;
      }
    }
    // Steep ground near his way: he goes low before he gets there.
    if (ahead > 0.05) this.care = 1;
    const best = clamp((far - 0.3) * 0.5, 0, A.speed * A.step) * clamp(1.4 - abs(to) * 0.9, 0.2, 1) * (1 - 0.5 * clamp((this.rough - 0.12) * 3, 0, 1)) * (1 - 0.4 * clamp(step * 2, 0, 1));
    this.stride = clamp(best, this.stride - 0.7, this.stride + 0.6);
    // (The foot in the air now can be turned out further than in, across the other.)
    const outward = to > 0 === (this.stance === 1), most = outward ? A.turn : A.turn * 0.6;
    this.veer = clamp(to, -most, most);
    // Thrown sideways he turns the way he is going: forwards he can keep up with it.
    const f = front(h), gx = this.xi.x - c.x, gz = this.xi.z - c.z, aside = gx * f.z - gz * f.x, on = gx * f.x + gz * f.z;
    if (abs(aside) > 0.75) this.veer = clamp(wrap(yawTo(gx, gz) - h), -0.6, 0.6) * (on < -0.6 ? -0.5 : 1);
  }

  /** A foot leaves the ground from where it stands. */
  private lifted(i: number) {
    const p = this.p[FEET[i]], up = turned(this.q[FEET[i]], vec(0, 1, 0)), s = mad(p, up, -SOLE[1]);
    this.from = { x: s.x, y: s.y, z: s.z, yaw: this.footYaw[i], up };
    this.seen.x = 1e9; this.seen.fixed = false;
    this.pull(i);
    this.spent[i] = false;
  }

  /**
   * A foot set down on firm ground sinks in under his weight: within a few ticks it lies as the ground lies, and then it holds
   * where it stands, until he lifts it, its leg is drawn taut or what is under it gives way. On loose stones it stays a body
   * like any other, and shifts with them.
   */
  readonly planted: [Planted | null, Planted | null] = [null, null];
  private spent: [boolean, boolean] = [false, false];
  private plant(i: number, on: Body) {
    const b = this.bodies[FEET[i]], p = b.translation(), q = b.rotation(), up = turned(q, vec(0, 1, 0)), f = turned(q, vec(0, 0, 1));
    const yaw = yawTo(f.x, f.z), lie = this.other;
    this.hold(p.x, p.z, yaw, p.y - SOLE[1], lie);
    // (No further than it has come down on it: what stands out under its edge is trodden in.)
    const n = unit(mix(lie.up, up, 0.15));
    this.planted[i] = { on, t: 0, p: { ...p }, q: { ...q }, p1: mad(vec(p.x, lie.y, p.z), n, SOLE[1]), q1: this.flatOn(n, yaw) };
    this.footYaw[i] = yaw; this.lies[i] = n;
    b.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true);
  }
  private pull(i: number) {
    if (!this.planted[i]) return;
    this.planted[i] = null;
    const b = this.bodies[FEET[i]];
    b.setBodyType(this.R.RigidBodyType.Dynamic, true);
    b.recomputeMassPropertiesFromColliders();
  }
  /** Planted feet sink in. */
  private sink() {
    for (const i of [0, 1]) {
      const s = this.planted[i];
      if (!s || s.t >= SINK) continue;
      const k = smooth(++s.t / SINK), b = this.bodies[FEET[i]], a = s.q, z = s.q1, d = a.x * z.x + a.y * z.y + a.z * z.z + a.w * z.w < 0 ? -1 : 1;
      const q = { x: a.x + (z.x * d - a.x) * k, y: a.y + (z.y * d - a.y) * k, z: a.z + (z.z * d - a.z) * k, w: a.w + (z.w * d - a.w) * k }, l = 1 / dsqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w);
      b.setNextKinematicTranslation(mix(s.p, s.p1, k));
      b.setNextKinematicRotation({ x: q.x * l, y: q.y * l, z: q.z * l, w: q.w * l });
    }
  }
  /** Where his soles touch what they stand on: how far back, forward, to his right and left of the foot's middle (m). The push of a leg goes down inside that, or it would spin the foot round its own edge. */
  readonly patch: [[number, number, number, number], [number, number, number, number]] = [[-0.7, 0.7, -0.4, 0.4], [-0.7, 0.7, -0.4, 0.4]];
  /** How the ground lies under each foot. */
  lies: [V, V] = [vec(0, 1, 0), vec(0, 1, 0)];
  /** ... and is it one piece, rather than a heap of loose stones? */
  firm: [boolean, boolean] = [true, true];

  /** After the world's step: what he stands on. */
  after() {
    for (const i of [0, 1]) {
      const on = this.planted[i], b = this.bodies[FEET[i]];
      if (on) {
        // Still standing on something, and not dragged off it?
        const hip = add(this.bodies[Limb.Pelvis].translation(), turned(this.bodies[Limb.Pelvis].rotation(), vec(i ? -HIP_X : HIP_X, HIP_Y, 0))), d = sub(hip, sub(b.translation(), turned(b.rotation(), FOOT_AT)));
        if (on.on.isValid() && on.on.isFixed() && on.on.isEnabled() && dot(d, d) < TAUT * TAUT) { this.grip[i] = 1; continue; }
        this.pull(i);
        this.spent[i] = true;
      }
      let hit = false, a0 = 9, a1 = -9, b0 = 9, b1 = -9, firm: Body | null = null, loose = false;
      const col = this.colliders[FEET[i]];
      this.world.contactPairsWith(col, (o) => {
        if (this.own.has(o.handle)) return;
        let touch = false;
        this.world.contactPair(col, o, (m, flipped) => {
          for (let k = 0; k < m.numContacts(); k++) {
            if (m.contactDist(k) > 0.012) continue;
            const c = flipped ? m.localContactPoint2(k) : m.localContactPoint1(k);
            if (!c) continue;
            touch = true;
            if (c.z < a0) a0 = c.z; if (c.z > a1) a1 = c.z; if (c.x < b0) b0 = c.x; if (c.x > b1) b1 = c.x;
          }
        });
        if (!touch) return;
        hit = true;
        const p = o.parent();
        if (p && p.isFixed()) firm = p; else loose = true;
      });
      this.grip[i] = hit ? clamp(this.grip[i] + 0.34, 0, 1) : clamp(this.grip[i] - 0.25, 0, 1);
      if (!hit) continue;
      const t = this.patch[i];
      t[0] += (a0 - t[0]) * 0.5; t[1] += (a1 - t[1]) * 0.5; t[2] += (b0 - t[2]) * 0.5; t[3] += (b1 - t[3]) * 0.5;
      // At rest on whatever it came down on, that is how the ground lies there.
      const w = b.angvel(), v = b.linvel(), stands = !this.walking || i === this.stance;
      if (this.firm[i] && w.x * w.x + w.z * w.z < 0.09) this.lies[i] = unit(mix(this.lies[i], turned(b.rotation(), vec(0, 1, 0)), 0.06));
      void v;
      if (stands && firm && !loose && !this.spent[i] && Giant.PLANT && (!this.walking || this.phase < 0.5)) {
        this.plant(i, firm);
        t[0] = -0.7; t[1] = 0.7; t[2] = -0.4; t[3] = 0.4;
      }
    }
  }
}
