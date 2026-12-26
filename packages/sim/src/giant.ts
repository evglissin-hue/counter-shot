// (work in progress)
import { GIANT_GAIT, GIANT_JOINTS, GIANT_PARTS, Joints, Limb } from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt } from "@keepfall/core";
import type { Rapier } from "./castleSim";

type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;
type Joint = ReturnType<World["createImpulseJoint"]>;
type Collider = ReturnType<World["createCollider"]>;

export interface V { x: number; y: number; z: number }
export interface Q { x: number; y: number; z: number; w: number }
const v3 = (x: number, y: number, z: number): V => ({ x, y, z });
const add = (a: V, b: V): V => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const mul = (a: V, k: number): V => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const dot = (a: V, b: V) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: V, b: V): V => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const len = (a: V) => dsqrt(dot(a, a));
const unit = (a: V): V => mul(a, 1 / (len(a) + 1e-12));
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
const smooth = (t: number) => { const c = clamp(t, 0, 1); return c * c * (3 - 2 * c); };
const qmul = (a: Q, b: Q): Q => ({ x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z });
const conj = (q: Q): Q => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
const turn = (q: Q, v: V): V => {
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
/** e to the x (0 to 4 or so). */
export function dexp(x: number): number {
  const u = x / 32;
  let e = 1 + u * (1 + (u / 2) * (1 + (u / 3) * (1 + (u / 4) * (1 + u / 5))));
  for (let i = 0; i < 5; i++) e *= e;
  return e;
}

const HZ = 60, G = 9.81, DT = 1 / HZ;
const N = GIANT_PARTS.length;
const FEET = [Limb.FootL, Limb.FootR] as const;
/** What of him his foot bears without his muscles: itself, and the leg that stands on it. */
const BORNE = GIANT_PARTS[Limb.FootL].mass + GIANT_PARTS[Limb.ShinL].mass + GIANT_PARTS[Limb.ThighL].mass / 2;
const THIGH = 1.6, SHIN = 1.55, ANKLE = 0.5;
/** A foot's middle from its ankle, in its own frame. */
const FOOT_AT = v3(0, -0.25, 0.2);

export interface Ground { heightAt(x: number, z: number): number }

export class Giant {
  readonly bodies: Body[] = [];
  readonly colliders: Collider[] = [];
  readonly joints: Array<Joint | null> = [];
  readonly own = new Set<number>();
  readonly p: V[] = []; readonly q: Q[] = []; readonly v: V[] = []; readonly w: V[] = [];
  readonly mass: number;
  private last: number[][] = [];
  private ball: any;
  private axes: number[];
  // His gait.
  heading: number;
  stance = 0;
  t = 0;
  walking = false;
  shifting = false;
  from = { x: 0, y: 0, z: 0, yaw: 0 };
  to = { x: 0, y: 0, z: 0, yaw: 0 };
  footYaw: [number, number];
  grip: [number, number] = [0, 0];
  load: [number, number] = [0, 0];
  goal: { x: number; z: number; yaw?: number } | null = null;
  speed = 0;
  ticks = 0;
  // for looking at
  P: V = v3(0, 0, 0); xi: V = v3(0, 0, 0); com: V = v3(0, 0, 0);
  fallen = false;
  steps = 0;
  dbg: number[] = [0, 0, 0, 0];

  constructor(private R: Rapier, private world: World, private ground: Ground, x: number, z: number, yaw: number, readonly bit = 0x0020) {
    this.heading = yaw;
    this.footYaw = [yaw, yaw];
    const y0 = ground.heightAt(x, z) + 0.02, q = qy(yaw);
    let m = 0;
    const groups = ((bit << 16) | (0xffff & ~bit)) >>> 0;
    for (const d of GIANT_PARTS) {
      const at = add(v3(x, y0, z), turn(q, v3(d.at[0], d.at[1], d.at[2])));
      const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(q).setCanSleep(false).setLinearDamping(0.02).setAngularDamping(0.1).setAdditionalSolverIterations(Giant.EXTRA));
      const cd = d.box ? R.ColliderDesc.cuboid(d.box[0], d.box[1], d.box[2]) : R.ColliderDesc.capsule(d.round![0], d.round![1]);
      const c = world.createCollider(cd.setMass(d.mass).setFriction(0.9).setRestitution(0).setCollisionGroups(groups), b);
      this.bodies.push(b); this.colliders.push(c); this.own.add(c.handle);
      this.p.push(at); this.q.push({ ...q }); this.v.push(v3(0, 0, 0)); this.w.push(v3(0, 0, 0));
      m += d.mass;
    }
    this.mass = m;
    this.ball = (R as any).SphericalImpulseJoint.prototype;
    this.axes = [R.JointAxis.AngX, R.JointAxis.AngY, R.JointAxis.AngZ];
    for (const j of GIANT_JOINTS) {
      const a = GIANT_PARTS[j.parent].at, b = GIANT_PARTS[j.child].at;
      const a1 = v3(j.at[0] - a[0], j.at[1] - a[1], j.at[2] - a[2]), a2 = v3(j.at[0] - b[0], j.at[1] - b[1], j.at[2] - b[2]);
      const data = j.hinge ? R.JointData.revolute(a1, a2, v3(1, 0, 0)) : R.JointData.spherical(a1, a2);
      const joint = world.createImpulseJoint(data, this.bodies[j.parent], this.bodies[j.child], true) as any;
      if (j.hinge) { joint.configureMotorModel(R.MotorModel.ForceBased); joint.setMotorMaxForce(j.strength); if (j.limits) joint.setLimits(j.limits[0], j.limits[1]); }
      else for (const ax of this.axes) { this.ball.configureMotorModel.call(joint, ax, R.MotorModel.ForceBased); this.ball.setMotorMaxForce.call(joint, ax, j.strength); }
      this.joints.push(joint);
      this.last.push([0, 0, 0]);
    }
    this.setStep();
  }
  static EXTRA = 0;
  static SIDE = 1;
  static UP = 30;
  static GIVE = 0;
  side = v3(0, 0, 0);
  F = v3(0, 0, 0);

  /**
   * The step as a pendulum over his foot: he falls away from the spot he stands on, e times as far every 1/w0 seconds. While both
   * feet are down that spot passes from one to the other; what that adds by the end of the step, from each tick on (`pass`).
   */
  private w0 = 0;
  private E = 0;
  private pass: number[] = [];
  private setStep() {
    const GA = GIANT_GAIT, T = GA.step, Td = GA.both * T;
    this.w0 = dsqrt(G / 3.62);
    this.E = dexp(this.w0 * T);
    const n = Math.round(Td * HZ);
    this.pass = new Array(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) {
      const s = (i + 0.5) / HZ;
      this.pass[i] = this.pass[i + 1] + this.w0 * DT * (1 - smooth(s / Td)) * dexp(this.w0 * (T - s));
    }
  }

  /** Muscle: hold this pose at this joint (the child as turned in its parent), at so much of its strength. */
  pose(j: number, q: Q, k = 1) {
    const joint = this.joints[j] as any, d = GIANT_JOINTS[j];
    if (!joint) return;
    const s = q.w < 0 ? -1 : 1, last = this.last[j];
    if (d.hinge) {
      const a = angleOf(q.x * s);
      const vel = clamp((a - last[0]) * HZ, -6, 6);
      joint.configureMotor(a, vel, d.stiff * k, d.damp * k);
      last[0] = a;
      return;
    }
    const t = [q.x * s, q.y * s, q.z * s];
    for (let i = 0; i < 3; i++) {
      const a = angleOf(t[i]), vel = clamp((a - last[i]) * HZ, -6, 6);
      this.ball.configureMotor.call(joint, this.axes[i], a, vel, d.stiff * k, d.damp * k);
      last[i] = a;
    }
  }
  bend(j: number, a: number, k = 1) {
    this.pose(j, qx(a), k);
  }

  read() {
    for (let i = 0; i < N; i++) {
      const b = this.bodies[i];
      b.translation(this.p[i] as any); b.rotation(this.q[i] as any); b.linvel(this.v[i] as any); b.angvel(this.w[i] as any);
    }
  }

  /** The leg's muscles: thigh and shin so that the ankle is at `A`, the knee towards `f`, and the foot turned as `foot`. */
  leg(s: number, A: V, f: V, foot: Q, k: number) {
    const pel = this.q[Limb.Pelvis], hip = add(this.p[Limb.Pelvis], turn(pel, v3(s ? -0.68 : 0.68, -0.25, 0)));
    let d = sub(A, hip);
    const D = clamp(len(d), 1.0, THIGH + SHIN - 0.02);
    const u = unit(d);
    const fp = unit(sub(f, mul(u, dot(f, u))));
    const ca = clamp((THIGH * THIGH + D * D - SHIN * SHIN) / (2 * THIGH * D), -1, 1), sa = dsqrt(1 - ca * ca);
    const t = add(mul(u, ca), mul(fp, sa));
    const X = unit(cross(fp, u)), Y = mul(t, -1), Z = cross(X, Y);
    const thigh = fromAxes(X, Y, Z);
    const knee = sub(add(hip, mul(u, D)), add(hip, mul(t, THIGH))), Yk = mul(unit(knee), -1);
    const shin = fromAxes(X, Yk, cross(X, Yk));
    const J = s ? Joints.HipR : Joints.HipL;
    this.pose(J, qmul(conj(pel), thigh), k);
    this.pose(J + 1, qmul(conj(thigh), shin), k);
    this.pose(J + 2, qmul(conj(shin), foot), k);
  }

  /** Before the world's step: everything his muscles do. */
  before() {
    this.read();
    this.ticks++;
    const GA = GIANT_GAIT, M = this.mass;
    // His middle and how it goes.
    let cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0;
    for (let i = 0; i < N; i++) { const m = GIANT_PARTS[i].mass, p = this.p[i], v = this.v[i]; cx += m * p.x; cy += m * p.y; cz += m * p.z; vx += m * v.x; vy += m * v.y; vz += m * v.z; }
    const c = (this.com = v3(cx / M, cy / M, cz / M)), cv = v3(vx / M, vy / M, vz / M);
    const feet = FEET.map((f) => this.p[f]);
    const sole = FEET.map((f) => this.p[f].y - 0.25);
    const st = this.stance, sw = 1 - st, S = feet[st];
    const w0 = this.w0, J = this.pass[0];
    const xi = (this.xi = v3(c.x + cv.x / w0, 0, c.z + cv.z / w0));
    // Where he is going.
    let L = 0, want = this.heading;
    if (this.goal) {
      const dx = this.goal.x - c.x, dz = this.goal.z - c.z, d = dsqrt(dx * dx + dz * dz);
      if (d > 0.6) { want = yawTo(dx, dz); L = clamp(d, 0, GA.speed * GA.step); }
      else if (this.goal.yaw !== undefined) want = this.goal.yaw;
    }
    const T = GA.step, Tt = T * HZ;
    const E = this.E;
    // Where he should be falling to, from the foot he has just put down: ahead of it (behind it, if the weight passes slowly), and to the inside.
    const ahead = (1 - J) / (E - 1), inside = (GA.width * (1 + J)) / (E + 1);
    const f = v3(dsin(this.heading), 0, dcos(this.heading)), l = v3(f.z, 0, -f.x);
    const W = GA.width;
    let P = v3(0, 0, 0);
    let share: [number, number] = [0, 0];
    let tau = 0;
    const inSS = this.walking && this.t >= GA.both * Tt;
    const off = wrap(want - this.heading);
    const restless = L > 0.3 || (off > 0.15 || off < -0.15);
    const mid = mul(add(feet[0], feet[1]), 0.5);
    if (this.walking) {
      tau = this.t / Tt;
      const left = T - this.t * DT > 0 ? T - this.t * DT : 0;
      const sg = st === 0 ? 1 : -1; // which side the foot he stands on is
      // Where the next foot should go down so that he can go on from it.
      const Er = dexp(w0 * left);
      const go = L * clamp(1 - (off < 0 ? -off : off) / 1.2, 0, 1);
      const nf = this.heading + clamp(off, -GA.turn, GA.turn), ff = v3(dsin(nf), 0, dcos(nf)), ll = v3(ff.z, 0, -ff.x);
      const uN = add(S, add(mul(ff, go), mul(ll, -sg * W)));
      const Jr = this.t < this.pass.length ? this.pass[this.t] : 0;
      // The step after that one as it should be: so far on, so far out, and falling the right way from it.
      const r2 = add(mul(ff, go * (1 + ahead)), mul(ll, sg * (W - inside)));
      const land = (p: V) => {
        const D = sub(sub(sub(mul(xi, Er), mul(p, Er - 1)), mul(sub(feet[sw], p), Jr)), S);
        return add(S, sub(D, mul(sub(r2, mul(D, J)), 1 / (E - J))));
      };
      const at = land(S), miss = sub(at, uN);
      const kP = ((E - J) / E) / (Er - 1 - Jr + 0.15);
      let dP = v3(miss.x * kP, 0, miss.z * kP);
      // The spot he stands on stays inside his foot.
      const fy = this.footYaw[st], ux = v3(dsin(fy), 0, dcos(fy)), ul = v3(ux.z, 0, -ux.x);
      const a = clamp(dot(dP, ux), -0.4, 0.4), b = clamp(dot(dP, ul), -0.2, 0.2);
      const Ps = add(S, add(mul(ux, a), mul(ul, b)));
      if (!inSS) {
        const k = smooth(tau / GA.both);
        P = add(mul(feet[sw], 1 - k), mul(Ps, k));
        share[st] = k; share[sw] = 1 - k;
      } else { P = Ps; share[st] = 1; }
      const u = land(P);
      // Not further than his legs reach, nor across his other foot.
      let r = sub(u, S); r.y = 0;
      let rf = clamp(dot(r, ff), -GA.reach * 0.8, GA.reach), rl = dot(r, ll) * -sg;
      rl = clamp(rl, 1.02, 2.3);
      const q = add(S, add(mul(ff, rf), mul(ll, -sg * rl)));
      if (tau < 0.88) { this.to.x = q.x; this.to.z = q.z; this.to.yaw = nf; this.to.y = this.ground.heightAt(q.x, q.z); }
      this.t++;
      if (tau >= 1 && (this.grip[sw] > 0 || tau > 1.6)) {
        // It is down: he stands on it now.
        this.stance = sw; this.t = 0; this.steps++;
        this.heading = this.to.yaw; this.footYaw[sw] = this.to.yaw;
        this.from = { x: feet[st].x, y: sole[st], z: feet[st].z, yaw: this.footYaw[st] };
        if (!restless && len(sub(v3(xi.x, 0, xi.z), v3(mid.x, 0, mid.z))) < 0.5) { this.walking = false; }
      }
    } else {
      // Standing: the spot he stands on goes a little further than where he is falling to, and he comes back.
      let goalP = mid;
      if (restless) {
        const sg = st === 0 ? 1 : -1;
        const Ed = dexp(w0 * GA.both * T), Jd = (J * Ed) / E;
        goalP = add(S, mul(l, -sg * (inside * Ed - W * Jd)));
        const e = sub(xi, goalP); e.y = 0;
        if (len(e) < 0.22 && this.grip[st] > 0) { this.walking = true; this.t = Math.round(GA.both * Tt); this.from = { x: feet[sw].x, y: sole[sw], z: feet[sw].z, yaw: this.footYaw[sw] }; }
      }
      const e = sub(xi, goalP);
      const Pw = add(goalP, mul(v3(e.x, 0, e.z), 2.2));
      // Inside what his two feet cover.
      const ab = sub(feet[1], feet[0]); ab.y = 0;
      const k = clamp(dot(sub(Pw, feet[0]), ab) / dot(ab, ab), 0, 1), on = add(feet[0], mul(ab, k));
      const o = sub(Pw, on), a = clamp(dot(o, f), -0.6, 0.6), b = clamp(dot(o, l), -0.32, 0.32);
      P = add(on, add(mul(f, a), mul(l, b)));
      share = [1 - k, k];
      const lost = sub(v3(xi.x, 0, xi.z), v3(mid.x, 0, mid.z));
      if (len(lost) > 0.95 && !restless) { // pushed: a step to catch himself
        const right = dot(lost, l) < 0; this.stance = right ? 0 : 1; const s2 = 1 - this.stance; this.walking = true; this.t = Math.round(GA.both * Tt * 0.7);
        this.from = { x: feet[s2].x, y: sole[s2], z: feet[s2].z, yaw: this.footYaw[s2] };
      }
    }
    // How high he holds his hips.
    const gS = sole[st], gW = this.walking ? (inSS ? gS : gS * smooth(tau / GA.both) + this.from.y * (1 - smooth(tau / GA.both))) : (sole[0] + sole[1]) / 2;
    const rise = this.walking ? GA.bob * (inSS ? 2 * dsin((DPI * (tau - GA.both)) / (1 - GA.both)) - 1 : -1) : 0;
    const zr = gW + ANKLE + GA.hips + 0.25 + rise;
    const pel = this.p[Limb.Pelvis], pv = this.v[Limb.Pelvis];
    const av = clamp(55 * (zr - pel.y) - 13 * pv.y, -7, 12);
    P.y = share[0] * sole[0] + share[1] * sole[1]; this.P = P;
    const h = clamp(c.y - P.y, 2, 5), wh = (G + av) / h;
    const F = (this.F = v3(M * wh * (c.x - P.x), M * (G + av) - BORNE * G, M * wh * (c.z - P.z)));
    // Upright, by what his feet can bear.
    const yawP = this.walking ? this.heading + wrap(this.to.yaw - this.heading) * smooth(tau) * 0.5 : this.heading;
    const lean = this.walking ? 0.06 : 0.02;
    const Qd = qmul(qy(yawP), qx(lean));
    let e = qmul(Qd, conj(this.q[Limb.Pelvis])); if (e.w < 0) e = { x: -e.x, y: -e.y, z: -e.z, w: -e.w };
    const om = this.w[Limb.Pelvis];
    const I = 45000, Iy = 22000, k1 = Giant.UP, k2 = 1.7 * dsqrt(Giant.UP);
    let Tq = v3(I * (k1 * 2 * e.x - k2 * om.x), Iy * (k1 * 2 * e.y - k2 * om.y), I * (k1 * 2 * e.z - k2 * om.z));
    {
      // What the ground can bear of it: the spot he stands on moves by it, and must stay inside his foot (or between his feet).
      const fy = share[1] > 0.5 ? this.footYaw[1] : this.footYaw[0], ux = v3(dsin(fy), 0, dcos(fy)), ul = v3(ux.z, 0, -ux.x);
      const both = share[0] > 0.02 && share[1] > 0.02;
      const near = add(mul(feet[0], share[0]), mul(feet[1], share[1]));
      const o = sub(P, near), a0 = dot(o, ux), b0 = dot(o, ul), N0 = F.y > 1000 ? F.y : 1000;
      // The twist in his foot's frame: about its side (pitch) and about its length (roll).
      let pitch = dot(Tq, ul), roll = dot(Tq, ux);
      const pmax = 0.68, rmax = both ? 0.36 + 0.6 * (share[0] < share[1] ? share[0] : share[1]) * 2 : 0.36;
      const pw = pitch, rw = roll;
      pitch = clamp(pitch, N0 * (-pmax + a0), N0 * (pmax + a0)); // (the spot moves by minus pitch over the load)
      roll = clamp(roll, N0 * (-rmax - b0), N0 * (rmax - b0));
      // What is left over he does by pushing the ground sideways: it turns him about his middle, and drives him off, which his next step makes good.
      const most = N0 * 0.4, ease = (x: number) => (x > Giant.GIVE ? x - Giant.GIVE : x < -Giant.GIVE ? x + Giant.GIVE : 0), fz = clamp(-ease(pw - pitch) / h, -most, most), fx = clamp(ease(rw - roll) / h, -most, most);
      // (pitch is about his left, roll about his front: a push along the front turns him about his left.)
      F.x += ux.x * fz;
      F.z += ux.z * fz;
      this.side = v3(ul.x * fx * Giant.SIDE, 0, ul.z * fx * Giant.SIDE);
      F.x += this.side.x; F.z += this.side.z;
      this.dbg = [pw / 1000, pitch / 1000, rw / 1000, roll / 1000, fz / 1000, fx / 1000];
      const yawT = clamp(Tq.y, -N0 * 0.3, N0 * 0.3);
      Tq = add(add(mul(ul, pitch), mul(ux, roll)), v3(0, yawT, 0));
    }
    for (const i of [0, 1]) {
      const k = share[i] * this.grip[i];
      if (k <= 0) continue;
      const Pi = add(P, sub(this.p[FEET[i]], add(mul(feet[0], share[0]), mul(feet[1], share[1])))); Pi.y = sole[i];
      const Fi = mul(F, k * DT), Ti = mul(Tq, k * DT);
      this.bodies[Limb.Pelvis].applyImpulseAtPoint(Fi, Pi, true);
      this.bodies[Limb.Pelvis].applyTorqueImpulse(Ti, true);
      this.bodies[FEET[i]].applyImpulseAtPoint(mul(Fi, -1), Pi, true);
      this.bodies[FEET[i]].applyTorqueImpulse(mul(Ti, -1), true);
    }
    // Legs.
    for (const i of [0, 1]) {
      const swing = this.walking && i === sw && inSS;
      const yaw = swing ? this.from.yaw + wrap(this.to.yaw - this.from.yaw) * smooth((tau - GA.both) / (1 - GA.both)) : this.footYaw[i];
      const fw = v3(dsin(yaw), 0, dcos(yaw));
      if (swing) {
        const s = (tau - GA.both) / (1 - GA.both), k = smooth(s * 1.06), up = s < 1 ? 4 * s * (1 - s) * GA.lift : -(s - 1) * 1.5;
        const x = this.from.x + (this.to.x - this.from.x) * k, z = this.from.z + (this.to.z - this.from.z) * k, y = this.from.y + (this.to.y - this.from.y) * k + up;
        const pitch = 0.5 * dsin(DPI * clamp(s * 1.6, 0, 1)) * (1 - s) - 0.18 * smooth((s - 0.6) / 0.35);
        const foot = qmul(qy(yaw), qx(pitch));
        const A = sub(v3(x, y + 0.25, z), turn(foot, FOOT_AT));
        this.leg(i, add(A, v3(0, 0, 0)), fw, foot, 1);
      } else {
        const A = sub(this.p[FEET[i]], turn(this.q[FEET[i]], FOOT_AT));
        this.leg(i, A, fw, qy(yaw), 0.35);
      }
    }
    // Everything above.
    const sg = st === 0 ? 1 : -1, sway = this.walking ? dcos(DPI * tau) * sg : 0;
    const amp = GA.arms * clamp(L / 1.5, 0.25, 1);
    this.pose(Joints.Waist, qmul(qy(-sway * GA.twist), qx(0.05)));
    this.pose(Joints.Neck, qmul(qy(sway * GA.twist * 0.8), qx(0.05)));
    for (const s of [0, 1]) {
      const g = s ? -1 : 1, a = sway * amp * g, J = s ? Joints.ShoulderR : Joints.ShoulderL;
      this.pose(J, qmul(qz(g * 0.16), qx(a - 0.05)));
      this.bend(J + 1, -0.45 - (a < 0 ? -a * 0.8 : 0));
      this.pose(J + 2, ONE);
    }
  }

  /** After the world's step: what he stands on. */
  after() {
    for (const i of [0, 1]) {
      let hit = 0, n = 0;
      const col = this.colliders[FEET[i]];
      this.world.contactPairsWith(col, (o) => {
        if (this.own.has(o.handle)) return;
        this.world.contactPair(col, o, (m) => { for (let k = 0; k < m.numContacts(); k++) if (m.contactDist(k) < 0.02) { hit = 1; n += m.contactImpulse(k); } });
      });
      this.grip[i] = hit ? clamp(this.grip[i] + 0.34, 0, 1) : clamp(this.grip[i] - 0.25, 0, 1);
      this.load[i] = n * HZ;
    }
  }
}

function wrap(a: number): number {
  while (a > DPI) a -= 2 * DPI;
  while (a < -DPI) a += 2 * DPI;
  return a;
}
function yawTo(dx: number, dz: number): number {
  const d = dsqrt(dx * dx + dz * dz) + 1e-9, a = angleOf(dx / d) / 2;
  if (dz >= 0) return a;
  return dx >= 0 ? DPI - a : -DPI - a;
}
