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
const THIGH = 1.6, SHIN = 1.55, ANKLE = 0.5, HIP_X = 0.68, HIP_Y = -0.25;
const SOLE = GIANT_PARTS[Limb.FootL].box!;
/** A foot's middle from its ankle, in its own frame. */
const FOOT_AT = vec(0, -0.25, 0.2);
/** What of him his foot bears without his muscles: itself, and the leg that stands on it. */
/** The paces he may go at, as multiples of his own. */
const PACES = [0.8, 0.9, 1, 1.12, 1.27, 1.5, 1.8, 2.1];
const BORNE = GIANT_PARTS[Limb.FootL].mass + GIANT_PARTS[Limb.ShinL].mass + GIANT_PARTS[Limb.ThighL].mass / 2;

export interface Ground { heightAt(x: number, z: number): number }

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
  static EXTRA = 0; static UP = 30; static GIVE = 0; static HELP = 0; static MODE = 1; static OWN = 0.5; static PF = 0.42; static PS = 0.24; static CF = 0.6; static CS = 0.33; static ANK = 1; static ZP = 5; static ZD = 11; static ZUP = 0.8; static SWING = 110; static GYRO = 200000; static WIDE = 0.4; static SOFT = 0.4;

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
      const c = world.createCollider(cd.setMass(d.mass).setFriction(0.9).setRestitution(0).setCollisionGroups(groups), b);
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

  /** How the ground lies under a foot put down here. */
  private hold(x: number, z: number, yaw: number, near: number, into: Hold) {
    const f = front(yaw), l = left(f), a = 0.62, b = 0.36;
    const hf = this.floor(x + f.x * a, z + f.z * a, near), hb = this.floor(x - f.x * a, z - f.z * a, near), hl = this.floor(x + l.x * b, z + l.z * b, near), hr = this.floor(x - l.x * b, z - l.z * b, near), hc = this.floor(x, z, near);
    const sf = clamp((hf - hb) / (2 * a), -0.6, 0.6), sl = clamp((hl - hr) / (2 * b), -0.6, 0.6);
    // It rests on the highest of what is under it.
    const mean = (hf + hb + hl + hr + hc) / 5;
    let over = hc - mean;
    for (const [h, s] of [[hf, sf * a], [hb, -sf * a], [hl, sl * b], [hr, -sl * b]] as const) if (h - s - mean > over) over = h - s - mean;
    into.x = x; into.z = z; into.yaw = yaw; into.y = mean + clamp(over, 0, 1) * 0.6;
    into.up = unit(vec(-f.x * sf - l.x * sl, 1, -f.z * sf - l.z * sl));
  }

  /** A foot flat on ground that lies so, pointing that way. */
  private flatOn(up: V, yaw: number): Q {
    const f = front(yaw), Z = unit(mad(f, up, -dot(f, up)));
    return fromAxes(cross(up, Z), up, Z);
  }

  /** Before the world's step: everything his muscles do. */
  before() {
    this.read();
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
      const fy = this.footYaw[st], ux = front(fy), ul = left(ux), sure = this.sure(st), wide = Giant.WIDE;
      // The spot he stands on, and where the next foot has to go down for it, at this pace.
      const plan = (rate: number): { P: V; u: V; f: number; l: number } => {
        const Er = dexp((w0 * A.step * clamp(1 - this.phase, 0, 1)) / rate), Jr = (Jn * Er) / En / rate;
        const land = (p: V): V => {
          const D = sub(sub(sub(mul(xi, Er), mul(p, Er - 1)), mul(sub(flat(feet[sw]), p), Jr)), S);
          return add(S, sub(D, mul(sub(r2, mul(D, J)), 1 / (E - J))));
        };
        const miss = sub(land(S), uN), kP = (E - J) / E / (Er - 1 - Jr + 0.15), dP = mul(miss, kP);
        const p = add(S, add(mul(ux, clamp(dot(dP, ux), -Giant.PF * sure - wide, Giant.PF * sure + wide)), mul(ul, clamp(dot(dP, ul), -Giant.PS * sure - wide, Giant.PS * sure + wide))));
        const u = land(p), r = sub(u, S);
        return { P: p, u, f: dot(r, ff), l: dot(r, ll) * -sg };
      };
      // The pace that brings that foot nearest to where it should go: a little sooner or later than his own, much sooner when he is thrown.
      let best = Infinity, pace = this.rate, pl = plan(this.rate);
      // (No sooner than his leg can swing that far.)
      const rest = (1 - this.phase) * A.step, far = this.phase < A.both ? 4 : len(flat(sub(this.to as V, feet[sw]))) + 0.6, soon = dsqrt((6 * far) / Giant.SWING), fast = rest > 0.05 ? clamp(rest / soon, 1, 3) : 1;
      for (const r of PACES) {
        if (r > fast) break;
        const q = plan(r), over = (x: number) => (x > 0 ? x : 0), out = over(q.f - A.reach) + over(-A.reach * 0.7 - q.f) + over(0.95 - q.l) + over(q.l - A.wide);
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
        const rf = clamp(pl.f, -A.reach * 0.7, A.reach), rl = clamp(pl.l, 0.95, A.wide);
        const u = add(S, add(mul(ff, rf), mul(ll, -sg * rl)));
        this.hold(u.x, u.z, nf, this.to.y, this.to);
      }
      this.phase += (this.rate * DT) / A.step;
      if ((this.phase >= 1 || (this.phase > 0.8 && this.load[sw] > 40000 && len(flat(sub(this.to as V, feet[sw]))) < 0.5)) && (this.grip[sw] > 0 || this.phase > 1.6)) {
        // It is down: that is the foot he stands on now.
        this.stance = sw; this.phase = 0; this.steps++;
        this.heading = this.to.yaw; this.footYaw[sw] = this.to.yaw; this.lies[sw] = this.to.up;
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
        if (len(sub(xi, goal)) < 0.25 && this.grip[st] > 0) { this.walking = true; this.phase = A.both; this.lifted(sw); this.stride = 0; this.choose(c); }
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
    const under = this.walking ? gs + (this.to.y < gs && this.phase >= A.both ? (this.to.y - gs) * smooth((s - 0.25) / 0.75) : 0) : (sole[0].y + sole[1].y) / 2;
    this.base += clamp(under - this.base, -1.6 * DT * this.rate, 1.3 * DT * this.rate);
    const rise = this.walking ? A.bob * (this.phase >= A.both ? 2 * dsin(DPI * s) - 1 : -1) : 0;
    const pel = this.p[Limb.Pelvis], pv = this.v[Limb.Pelvis];
    // (He lets himself down and pushes himself up no faster than so: sprung up, he would leave the ground, and off it he has no hold on anything.)
    const climb = clamp(Giant.ZP * (this.base + ANKLE + A.hips - HIP_Y + rise - this.fright * 0.18 - pel.y), -1.6, Giant.ZUP), av = clamp(Giant.ZD * (climb - pv.y), -6, 9);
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
      const i = share[1] > 0.5 ? 1 : 0, ux = front(this.footYaw[i]), ul = left(ux), o = sub(P, flat(mix(foot(0), foot(1), share[1]))), sure = this.sure(i), pf = Giant.CF * sure, ps = Giant.CS * sure;
      const sp = both ? 1.2 * (share[0] < share[1] ? share[0] : share[1]) : 0;
      const pw = dot(T, ul), rw = dot(T, ux);
      // The spot inside his foot nearest to the one he would like, and what that leaves over.
      const a0 = clamp(dot(o, ux), -Giant.PF * sure, Giant.PF * sure), b0 = clamp(dot(o, ul), -Giant.PS * sure - sp, Giant.PS * sure + sp), da = dot(o, ux) - a0, db = dot(o, ul) - b0;
      P = mad(mad(P, ux, -da), ul, -db); this.P = P;
      const pitch = clamp(pw, N0 * (a0 - pf), N0 * (a0 + pf)), roll = clamp(rw, N0 * (-ps - sp - b0), N0 * (ps + sp - b0));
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
        const a = this.from, b = this.to, sp = clamp((this.phase - A.both) / (1 - A.both), 0, 2), k = smooth(sp * 1.06);
        const yaw = a.yaw + wrap(b.yaw - a.yaw) * smooth(sp), r = sp * (1 - sp), up = sp < 1 ? 16 * r * r * (A.lift - Giant.SOFT) + 4 * r * Giant.SOFT : -(sp - 1) * 0.8;
        const ky = b.y > a.y ? smooth(sp / 0.65) : smooth((sp - 0.3) / 0.7);
        const n = unit(mix(a.up, b.up, k)), pitch = 0.5 * dsin(DPI * clamp(sp * 1.6, 0, 1)) * (1 - clamp(sp, 0, 1)) - 0.18 * smooth((sp - 0.6) / 0.35) * (1 - smooth((sp - 0.94) / 0.1));
        const q = qmul(this.flatOn(n, yaw), qx(pitch));
        const at = mad(vec(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * ky + up, a.z + (b.z - a.z) * k), turned(q, vec(0, 1, 0)), SOLE[1]);
        this.leg(i, sub(at, turned(q, FOOT_AT)), front(yaw), q, 1);
      } else this.leg(i, sub(foot(i), turned(this.q[FEET[i]], FOOT_AT)), front(this.footYaw[i]), this.flatOn(this.lies[i], this.footYaw[i]), 0.35, Giant.ANK);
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
    const A = GIANT_GAIT;
    this.wish(c);
    const { far, off } = this.way, best = clamp((far - 0.3) * 0.5, 0, A.speed * A.step) * clamp(1.4 - abs(off) * 0.9, 0.2, 1);
    this.stride = clamp(best, this.stride - 0.7, this.stride + 0.6);
    // (The foot in the air now can be turned out further than in, across the other.)
    const outward = off > 0 === (this.stance === 1), most = outward ? A.turn : A.turn * 0.6;
    this.veer = clamp(off, -most, most);
  }

  /** A foot leaves the ground from where it stands. */
  private lifted(i: number) {
    const p = this.p[FEET[i]], up = turned(this.q[FEET[i]], vec(0, 1, 0)), s = mad(p, up, -SOLE[1]);
    this.from = { x: s.x, y: s.y, z: s.z, yaw: this.footYaw[i], up };
  }

  /** How surely a foot stands (1: flat on its ground; less the more it tips): tipping, it gets his weight in its middle, which presses it flat. */
  private sure(i: number): number {
    const u = turned(this.q[FEET[i]], vec(0, 1, 0));
    return clamp(1.25 - len(sub(u, this.lies[i])) * 3.2, 0.1, 1);
  }
  /** How the ground lies under each foot. */
  lies: [V, V] = [vec(0, 1, 0), vec(0, 1, 0)];

  /** After the world's step: what he stands on. */
  after() {
    for (const i of [0, 1]) {
      let hit = 0, n = 0;
      const col = this.colliders[FEET[i]];
      this.world.contactPairsWith(col, (o) => {
        if (this.own.has(o.handle)) return;
        this.world.contactPair(col, o, (m) => {
          for (let k = 0; k < m.numContacts(); k++) if (m.contactDist(k) < 0.03) { hit = 1; n += m.contactImpulse(k); }
        });
      });
      this.grip[i] = hit ? clamp(this.grip[i] + 0.34, 0, 1) : clamp(this.grip[i] - 0.25, 0, 1);
      this.load[i] = n * HZ;
    }
  }
}
