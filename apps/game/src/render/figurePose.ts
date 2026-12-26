// How a figure stands, as numbers, and the bones that come of it. Whoever
// moves a man (the men on the field: minionRig.ts; a gun's crew: crews.ts)
// writes a pose in the man's own space (x to his left, y up from the ground,
// z forward): where his hips are, how his back, chest and head are turned,
// where his ankles and hands are and what his hands hold. `Skeleton` finds
// the knees and elbows for it and writes where every bone of the figure
// (figureShapes.ts) is in the world.
//
// Pure maths and typed arrays, no allocation in a frame, no three.js.

import { BONE, BONES, MAN, restOf, type Build } from "./figureShapes";

// --- a pose ---------------------------------------------------------------------
export const P_PEL = 0; // the hips' middle (3)
export const P_PEL_A = 3; // hips: twist (to his left), roll (to his right), pitch (forward)
export const P_TOR_A = 6; // the small of his back, the same three
export const P_CHE_A = 9; // chest and shoulders
export const P_HEAD_A = 12; // head
export const P_ANK_L = 15; // ankles (3 each)
export const P_ANK_R = 18;
export const P_FOOT_L = 21; // feet: pitch (toes down), yaw (toes to his left)
export const P_FOOT_R = 23;
export const P_HAND_L = 25; // the hollow of each hand, where a shaft would lie (3 each)
export const P_HAND_R = 28;
export const P_POLE_L = 31; // which way each elbow points (3 each)
export const P_POLE_R = 34;
export const P_GRIP_L = 37; // what each hand is closed along, towards the thumb (3), and how much it follows that (0: the hand goes on from the arm)
export const P_GRIP_R = 41;
export const P_CURL_L = 45; // how far the fingers are closed (0 open, 1 a fist)
export const P_CURL_R = 46;
export const P_SHRUG_L = 47; // shoulders drawn up (m)
export const P_SHRUG_R = 48;
export const P_SKIRT = 49; // the coat's skirts, swung forward and to his right against his hips
export const P_KIT = 51; // kit: the pike's butt, the musket's butt (3)
export const P_KIT_D = 54; // which way it points (3)
export const P_KIT_M = 57; // how it is carried (KM_*)
export const P_KIT_T = 58; // tilt of a tool in the hand
export const P_KEG = 59; // the keg's middle (3)
export const P_KEG_A = 62; // its twist, roll, pitch
export const P_KEG_ON = 65; // 1 while it is in his hands or on his shoulder
export const P_ROD = 66; // the ramrod's lower end (3)
export const P_ROD_D = 69; // its direction (3)
export const P_ROD_ON = 72;
export const P_SCALE = 73; // his own size (1 where the world sets the heights)
export const POSE_N = 74;

/** Kit: none, free (anchor and direction in the pose), in the right hand along the forearm, at the belt, slung across the back, a tool in the hand with the long kit across the back. */
export const KM_NONE = 0, KM_FREE = 1, KM_HAND = 2, KM_BELT = 3, KM_BACK = 4, KM_HAND_BACK = 5;

// --- what comes of it ---------------------------------------------------------------
/** Per bone, in the world: x, y, z (the bone's middle), qx, qy, qz, qw. */
export const XF_STRIDE = 7;
export const XF_KIT = BONES * XF_STRIDE;
export const XF_TOOL = XF_KIT + XF_STRIDE;
export const XF_KEG = XF_TOOL + XF_STRIDE;
export const XF_ROD = XF_KEG + XF_STRIDE;
export const XF_SCALE = XF_ROD + XF_STRIDE;
export const XF_N = XF_SCALE + 1;

/** A quaternion a function may write to. */
interface Quat {
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/** Quaternion of twist (about y), then roll (about z), then pitch (about x), applied pitch first: into t. */
export function euler(twist: number, roll: number, pitch: number, t: Quat) {
  const sy = Math.sin(twist * 0.5), cy = Math.cos(twist * 0.5);
  const sz = Math.sin(roll * 0.5), cz = Math.cos(roll * 0.5);
  const sx = Math.sin(pitch * 0.5), cx = Math.cos(pitch * 0.5);
  t.qx = cy * cz * sx + sy * sz * cx;
  t.qy = sy * cz * cx + cy * sz * sx;
  t.qz = cy * sz * cx - sy * cz * sx;
  t.qw = cy * cz * cx - sy * sz * sx;
}

/** q = q * (a turn about the bone's own axis: 0 x, 2 z). */
export function turnOwn(t: Quat, axis: 0 | 2, a: number) {
  const s = Math.sin(a * 0.5), c = Math.cos(a * 0.5), { qx: x, qy: y, qz: z, qw: w } = t;
  if (axis === 0) {
    t.qx = w * s + x * c;
    t.qy = y * c + z * s;
    t.qz = z * c - y * s;
    t.qw = w * c - x * s;
  } else {
    t.qx = x * c + y * s;
    t.qy = y * c - x * s;
    t.qz = z * c + w * s;
    t.qw = w * c - z * s;
  }
}

/** The turn that takes up (+Y) to (yx, yy, yz) and the front (+Z) as near as may be to (zx, zy, zz): into t. */
export function frame(yx: number, yy: number, yz: number, zx: number, zy: number, zz: number, t: Quat) {
  const yl = Math.sqrt(yx * yx + yy * yy + yz * yz) || 1;
  yx /= yl;
  yy /= yl;
  yz /= yl;
  let d = zx * yx + zy * yy + zz * yz;
  zx -= yx * d;
  zy -= yy * d;
  zz -= yz * d;
  let zl = Math.sqrt(zx * zx + zy * zy + zz * zz);
  if (zl < 1e-4) {
    // Looking along its own length: any front will do.
    zx = Math.abs(yz) < 0.9 ? 0 : 1;
    zy = 0;
    zz = Math.abs(yz) < 0.9 ? 1 : 0;
    d = zx * yx + zy * yy + zz * yz;
    zx -= yx * d;
    zy -= yy * d;
    zz -= yz * d;
    zl = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1;
  }
  zx /= zl;
  zy /= zl;
  zz /= zl;
  const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx;
  const tr = xx + yy + zz;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    t.qw = s / 4;
    t.qx = (yz - zy) / s;
    t.qy = (zx - xz) / s;
    t.qz = (xy - yx) / s;
  } else if (xx > yy && xx > zz) {
    const s = Math.sqrt(1 + xx - yy - zz) * 2;
    t.qw = (yz - zy) / s;
    t.qx = s / 4;
    t.qy = (yx + xy) / s;
    t.qz = (zx + xz) / s;
  } else if (yy > zz) {
    const s = Math.sqrt(1 + yy - xx - zz) * 2;
    t.qw = (zx - xz) / s;
    t.qx = (yx + xy) / s;
    t.qy = s / 4;
    t.qz = (zy + yz) / s;
  } else {
    const s = Math.sqrt(1 + zz - xx - yy) * 2;
    t.qw = (xy - yx) / s;
    t.qx = (zx + xz) / s;
    t.qy = (zy + yz) / s;
    t.qz = s / 4;
  }
}

/** Keep the three numbers at P[i] a direction. */
export function norm(P: Float32Array, i: number) {
  const l = Math.sqrt(P[i] * P[i] + P[i + 1] * P[i + 1] + P[i + 2] * P[i + 2]);
  if (l > 1e-6) {
    P[i] /= l;
    P[i + 1] /= l;
    P[i + 2] /= l;
  } else {
    P[i] = 0;
    P[i + 1] = 1;
    P[i + 2] = 0;
  }
}

export class Skeleton implements Quat {
  readonly rest: Float64Array;
  readonly thigh: number;
  readonly shin: number;
  /** How broad the man to be posed is against the build (1: as built): his hips and shoulders are that much farther out. Set before each. */
  broad = 1;
  // Scratch: a quaternion, and what rot() gives.
  qx = 0;
  qy = 0;
  qz = 0;
  qw = 1;
  rx = 0;
  ry = 0;
  rz = 0;
  /** Joints of the last figure (its own space): 0 hip, 3 knee, 6 ankle (left, then right from 9), 18 shoulder, 21 elbow, 24 wrist (left, then right from 27). */
  readonly j = new Float64Array(36);
  private readonly t: Quat = { qx: 0, qy: 0, qz: 0, qw: 1 };
  private X: Float32Array = new Float32Array(0);
  private xo = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  private ys = 0;
  private yc = 1;
  private hs = 0;
  private hc = 1;
  private sc = 1;

  constructor(readonly build: Build = MAN) {
    this.rest = Float64Array.from(restOf(build));
    this.thigh = build.hip - build.knee;
    this.shin = build.knee - build.ankle;
  }

  /** Rotate (x, y, z) by the quaternion in qx..qw: into rx, ry, rz. */
  rot(x: number, y: number, z: number) {
    const { qx, qy, qz, qw } = this;
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    this.rx = x + qw * tx + qy * tz - qz * ty;
    this.ry = y + qw * ty + qz * tx - qx * tz;
    this.rz = z + qw * tz + qx * ty - qy * tx;
  }

  /** Where a shoulder is (side 1 left, -1 right) for the trunk already in the pose: into rx, ry, rz. */
  shoulder(P: Float32Array, side: number) {
    const B = this.build;
    this.ribs(P);
    const x = this.rx, y = this.ry, z = this.rz;
    euler(P[P_CHE_A], P[P_CHE_A + 1], P[P_CHE_A + 2], this);
    this.rot(side * B.shoulderX * this.broad, B.shoulder - B.ribs + P[side > 0 ? P_SHRUG_L : P_SHRUG_R], 0);
    this.rx += x;
    this.ry += y;
    this.rz += z;
  }

  /** Where the back bends at the ribs: into rx, ry, rz. */
  private ribs(P: Float32Array) {
    const B = this.build;
    euler(P[P_PEL_A], P[P_PEL_A + 1], P[P_PEL_A + 2], this);
    this.rot(0, B.waist - this.rest[1], 0);
    const x = P[P_PEL] + this.rx, y = P[P_PEL + 1] + this.ry, z = P[P_PEL + 2] + this.rz;
    euler(P[P_TOR_A], P[P_TOR_A + 1], P[P_TOR_A + 2], this);
    this.rot(0, B.ribs - B.waist, 0);
    this.rx += x;
    this.ry += y;
    this.rz += z;
  }

  /** Two bones from a root at j[r] to an end at j[e] (lengths a, b), bending towards the pole: the joint between them into j[o]. An end out of reach is pulled in. */
  private bend(r: number, e: number, a: number, b: number, px: number, py: number, pz: number, o: number) {
    const J = this.j;
    let dx = J[e] - J[r], dy = J[e + 1] - J[r + 1], dz = J[e + 2] - J[r + 2];
    let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const max = (a + b) * 0.999;
    if (d > max) {
      const k = max / d;
      dx *= k;
      dy *= k;
      dz *= k;
      J[e] = J[r] + dx;
      J[e + 1] = J[r + 1] + dy;
      J[e + 2] = J[r + 2] + dz;
      d = max;
    }
    if (d < 1e-4) {
      J[o] = J[r];
      J[o + 1] = J[r + 1] - a;
      J[o + 2] = J[r + 2];
      return;
    }
    const along = Math.max(-a, Math.min(a, (a * a - b * b + d * d) / (2 * d)));
    const h = Math.sqrt(Math.max(0, a * a - along * along));
    const ux = dx / d, uy = dy / d, uz = dz / d;
    const pd = px * ux + py * uy + pz * uz;
    let qx = px - ux * pd, qy = py - uy * pd, qz = pz - uz * pd;
    const ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (ql < 1e-5) {
      qx = 0;
      qy = 0;
      qz = 1;
    } else {
      qx /= ql;
      qy /= ql;
      qz /= ql;
    }
    J[o] = J[r] + ux * along + qx * h;
    J[o + 1] = J[r + 1] + uy * along + qy * h;
    J[o + 2] = J[r + 2] + uz * along + qz * h;
  }

  /** The bones of a pose at P[o], for a man standing at (x, y, z) and looking along `yaw`: into X from xo (XF_N numbers; kit apart, see `free`). */
  solve(P: Float32Array, o: number, x: number, y: number, z: number, yaw: number, X: Float32Array, xo: number) {
    const B = this.build, R = this.rest, J = this.j;
    this.X = X;
    this.xo = xo;
    this.x = x;
    this.y = y;
    this.z = z;
    this.ys = Math.sin(yaw);
    this.yc = Math.cos(yaw);
    this.hs = Math.sin(yaw * 0.5);
    this.hc = Math.cos(yaw * 0.5);
    const sc = (this.sc = P[o + P_SCALE]);
    X[xo + XF_SCALE] = sc;
    // Hips, and the skirts that hang from the belt.
    euler(P[o + P_PEL_A], P[o + P_PEL_A + 1], P[o + P_PEL_A + 2], this);
    const cx = P[o + P_PEL], cy = P[o + P_PEL + 1], cz = P[o + P_PEL + 2];
    this.put(BONE.pelvis, cx, cy, cz);
    for (let side = 1; side >= -1; side -= 2) {
      const h = side > 0 ? 0 : 9, a = o + (side > 0 ? P_ANK_L : P_ANK_R), f = o + (side > 0 ? P_FOOT_L : P_FOOT_R);
      euler(P[o + P_PEL_A], P[o + P_PEL_A + 1], P[o + P_PEL_A + 2], this);
      this.rot(side * B.hipX * this.broad, B.hip - R[1], 0);
      J[h] = cx + this.rx;
      J[h + 1] = cy + this.ry;
      J[h + 2] = cz + this.rz;
      J[h + 6] = P[a];
      J[h + 7] = P[a + 1];
      J[h + 8] = P[a + 2];
      // The knee goes the way between the hips' and the toes'.
      const turn = (P[o + P_PEL_A] + P[f + 1]) * 0.5 + side * 0.12, kx = Math.sin(turn), kz = Math.cos(turn);
      this.bend(h, h + 6, this.thigh, this.shin, kx, 0, kz, h + 3);
      this.limb(side > 0 ? BONE.thighL : BONE.thighR, h, h + 3, kx, 0.0, kz);
      this.limb(side > 0 ? BONE.shinL : BONE.shinR, h + 3, h + 6, kx, 0.0, kz);
      euler(P[f + 1], 0, P[f], this);
      this.put(side > 0 ? BONE.footL : BONE.footR, J[h + 6], J[h + 7], J[h + 8]);
    }
    euler(P[o + P_PEL_A], P[o + P_PEL_A + 1], P[o + P_PEL_A + 2], this);
    this.rot(0, B.waist - 0.02 - R[1], 0);
    const kx = cx + this.rx, ky = cy + this.ry, kz = cz + this.rz;
    this.rot(0, B.waist - R[1], 0);
    const wx = cx + this.rx, wy = cy + this.ry, wz = cz + this.rz;
    euler(P[o + P_PEL_A], P[o + P_PEL_A + 1] + P[o + P_SKIRT + 1], P[o + P_PEL_A + 2] - P[o + P_SKIRT], this);
    this.put(BONE.skirt, kx, ky, kz);
    // The back, in two bends.
    euler(P[o + P_TOR_A], P[o + P_TOR_A + 1], P[o + P_TOR_A + 2], this);
    this.rot(0, R[BONE.torso * 3 + 1] - B.waist, 0);
    this.put(BONE.torso, wx + this.rx, wy + this.ry, wz + this.rz);
    this.rot(0, B.ribs - B.waist, 0);
    const bx = wx + this.rx, by = wy + this.ry, bz = wz + this.rz;
    euler(P[o + P_CHE_A], P[o + P_CHE_A + 1], P[o + P_CHE_A + 2], this);
    this.put(BONE.chest, bx, by, bz);
    for (let side = 1; side >= -1; side -= 2) {
      const h = side > 0 ? 18 : 27;
      this.rot(side * B.shoulderX * this.broad, B.shoulder - B.ribs + P[o + (side > 0 ? P_SHRUG_L : P_SHRUG_R)], 0);
      J[h] = bx + this.rx;
      J[h + 1] = by + this.ry;
      J[h + 2] = bz + this.rz;
    }
    this.rot(0, B.neck - B.ribs, 0);
    const nx = bx + this.rx, ny = by + this.ry, nz = bz + this.rz;
    euler(P[o + P_HEAD_A], P[o + P_HEAD_A + 1], P[o + P_HEAD_A + 2], this);
    this.rot(0, R[BONE.head * 3 + 1] - B.neck, 0);
    this.put(BONE.head, nx + this.rx, ny + this.ry, nz + this.rz);
    this.rot(0, B.head - B.neck, 0);
    this.put(BONE.hat, nx + this.rx, ny + this.ry, nz + this.rz);
    this.arm(P, o, 1);
    this.arm(P, o, -1);
  }

  /** An arm to where its hand is wanted, the hand closed along what it holds. */
  private arm(P: Float32Array, o: number, side: number) {
    const B = this.build, J = this.j, t = this.t;
    const h = side > 0 ? 18 : 27, hi = o + (side > 0 ? P_HAND_L : P_HAND_R), pi = o + (side > 0 ? P_POLE_L : P_POLE_R), gi = o + (side > 0 ? P_GRIP_L : P_GRIP_R);
    const px = P[pi], py = P[pi + 1], pz = P[pi + 2], gx = P[hi], gy = P[hi + 1], gz = P[hi + 2], s = B.handSize;
    // Which way the forearm comes to the hand, near enough.
    J[h + 6] = gx;
    J[h + 7] = gy;
    J[h + 8] = gz;
    this.bend(h, h + 6, B.upperArm, B.foreArm + 0.05 * s, px, py, pz, h + 3);
    const ux = J[h + 3] - J[h + 6], uy = J[h + 4] - J[h + 7], uz = J[h + 5] - J[h + 8];
    frame(ux, uy, uz, -px, -py, -pz, this);
    const w = P[gi + 3];
    if (w > 0.001) {
      // Closed on a shaft: the thumb's side along it, the wrist as straight as it goes.
      const ax = P[gi], ay = P[gi + 1], az = P[gi + 2], ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
      let vx = ux / ul, vy = uy / ul, vz = uz / ul;
      const d = vx * ax + vy * ay + vz * az;
      vx -= ax * d;
      vy -= ay * d;
      vz -= az * d;
      if (vx * vx + vy * vy + vz * vz < 0.03) {
        // The arm lies along the shaft itself: the hand bends across it.
        vx -= side * 0.4 * (1 - ax * ax);
        vz -= 0.5 * (1 - az * az);
      }
      frame(vx, vy, vz, ax, ay, az, t);
      const k = this.qx * t.qx + this.qy * t.qy + this.qz * t.qz + this.qw * t.qw < 0 ? -w : w;
      this.qx = this.qx * (1 - w) + t.qx * k;
      this.qy = this.qy * (1 - w) + t.qy * k;
      this.qz = this.qz * (1 - w) + t.qz * k;
      this.qw = this.qw * (1 - w) + t.qw * k;
      const l = Math.sqrt(this.qx ** 2 + this.qy ** 2 + this.qz ** 2 + this.qw ** 2) || 1;
      this.qx /= l;
      this.qy /= l;
      this.qz /= l;
      this.qw /= l;
    }
    // The wrist is behind the hollow of the hand.
    this.rot(-side * 0.034 * s * this.broad, -0.052 * s, 0);
    J[h + 6] = gx - this.rx;
    J[h + 7] = gy - this.ry;
    J[h + 8] = gz - this.rz;
    const hx = this.qx, hy = this.qy, hz = this.qz, hw = this.qw;
    this.bend(h, h + 6, B.upperArm, B.foreArm, px, py, pz, h + 3);
    this.limb(side > 0 ? BONE.upperArmL : BONE.upperArmR, h, h + 3, -px, -py, -pz);
    this.limb(side > 0 ? BONE.lowerArmL : BONE.lowerArmR, h + 3, h + 6, -px, -py, -pz);
    this.qx = hx;
    this.qy = hy;
    this.qz = hz;
    this.qw = hw;
    this.put(side > 0 ? BONE.handL : BONE.handR, J[h + 6], J[h + 7], J[h + 8]);
    this.rot(0, -0.066 * s, 0);
    const kx = J[h + 6] + this.rx, ky = J[h + 7] + this.ry, kz = J[h + 8] + this.rz;
    turnOwn(this, 2, -side * (0.16 + 1.75 * P[o + (side > 0 ? P_CURL_L : P_CURL_R)]));
    this.put(side > 0 ? BONE.fingersL : BONE.fingersR, kx, ky, kz);
  }

  /** A limb between two joints (a the one nearer the body): its length along them, its front towards (fx, fy, fz). */
  private limb(bone: number, a: number, b: number, fx: number, fy: number, fz: number) {
    const J = this.j, R = this.rest, k = bone * 3;
    frame(J[a] - J[b], J[a + 1] - J[b + 1], J[a + 2] - J[b + 2], fx, fy, fz, this);
    // The bone's middle hangs from the joint nearer the body.
    const top = bone === BONE.thighL || bone === BONE.thighR ? this.build.hip : bone === BONE.shinL || bone === BONE.shinR ? this.build.knee : bone === BONE.upperArmL || bone === BONE.upperArmR ? this.build.shoulder : this.build.shoulder - this.build.upperArm;
    this.rot(0, R[k + 1] - top, 0);
    this.put(bone, J[a] + this.rx, J[a + 1] + this.ry, J[a + 2] + this.rz);
  }

  /** The bone (or the piece of kit: XF_KIT and its like, as `at`) with its middle at (x, y, z) in the man's space, turned as qx..qw says, into the world. */
  put(bone: number, x: number, y: number, z: number, at = this.xo + bone * XF_STRIDE) {
    const X = this.X, { sc, ys, yc, hs, hc } = this;
    x *= sc;
    y *= sc;
    z *= sc;
    X[at] = this.x + x * yc + z * ys;
    X[at + 1] = this.y + y;
    X[at + 2] = this.z - x * ys + z * yc;
    // The way he looks first: (0, hs, 0, hc) * q.
    X[at + 3] = hc * this.qx + hs * this.qz;
    X[at + 4] = hc * this.qy + hs * this.qw;
    X[at + 5] = hc * this.qz - hs * this.qx;
    X[at + 6] = hc * this.qw - hs * this.qy;
  }
}

/** The page's own bones, each with the bone it hangs from (chest before what hangs on it). */
const OWN: ReadonlyArray<readonly [bone: number, from: number]> = [
  [BONE.chest, BONE.torso],
  [BONE.skirt, BONE.pelvis],
  [BONE.hat, BONE.head],
  [BONE.handL, BONE.lowerArmL],
  [BONE.handR, BONE.lowerArmR],
  [BONE.fingersL, BONE.handL],
  [BONE.fingersR, BONE.handR],
  [BONE.footL, BONE.shinL],
  [BONE.footR, BONE.shinR],
];
/** Numbers `holdOwn` keeps: a quaternion a bone. */
export const OWN_N = OWN.length * 4;
/** How a dead man's own bones but his feet hang on the parts the sim moves: his hands from the wrist, his fingers half closed (pitch, roll). */
const LIMP: ReadonlyArray<readonly [number, number]> = [[0, 0], [0, 0], [0, 0], [-0.35, -0.3], [-0.35, 0.3], [0, -0.62], [0, 0.62]];
const _own: Quat = { qx: 0, qy: 0, qz: 0, qw: 1 };

/** How the page's own bones are turned on the ones they hang from, for the figure at X[xo]: into `out` (OWN_N numbers). */
export function holdOwn(X: Float32Array, xo: number, out: Float32Array) {
  for (let i = 0; i < OWN.length; i++) {
    const f = xo + OWN[i][1] * XF_STRIDE, t = xo + OWN[i][0] * XF_STRIDE;
    // conj(from) * bone.
    const ax = -X[f + 3], ay = -X[f + 4], az = -X[f + 5], aw = X[f + 6], bx = X[t + 3], by = X[t + 4], bz = X[t + 5], bw = X[t + 6];
    out[i * 4] = aw * bx + ax * bw + ay * bz - az * by;
    out[i * 4 + 1] = aw * by - ax * bz + ay * bw + az * bx;
    out[i * 4 + 2] = aw * bz + ax * by - ay * bx + az * bw;
    out[i * 4 + 3] = aw * bw - ax * bx - ay * by - az * bz;
  }
}

/**
 * The page's own bones on a body the sim moves (its eleven parts and its size are at X[xo..] already), hanging limp; `own`
 * (from `holdOwn`) and `w`: how he held them as he was struck, and how much of that is left (1 to 0).
 */
export function follow(X: Float32Array, xo: number, sk: Skeleton, own: Float32Array | null, w: number) {
  const R = sk.rest, sc = X[xo + XF_SCALE], q = _own;
  for (let i = 0; i < OWN.length; i++) {
    const bone = OWN[i][0], from = OWN[i][1], f = xo + from * XF_STRIDE, t = xo + bone * XF_STRIDE;
    if (from === BONE.shinL || from === BONE.shinR) {
      // On his back his feet fall outwards; on his face they lie flat, toes back.
      const up = 2 * (X[f + 4] * X[f + 5] - X[f + 6] * X[f + 3]);
      euler((from === BONE.shinL ? 0.85 : -0.85) * Math.max(0, up), 0, 0.5 + 0.55 * Math.max(0, -up), q);
    } else euler(0, LIMP[i][1], LIMP[i][0], q);
    if (own && w > 0) {
      const o = i * 4, k = q.qx * own[o] + q.qy * own[o + 1] + q.qz * own[o + 2] + q.qw * own[o + 3] < 0 ? -w : w;
      q.qx += (own[o] * Math.sign(k) - q.qx) * w;
      q.qy += (own[o + 1] * Math.sign(k) - q.qy) * w;
      q.qz += (own[o + 2] * Math.sign(k) - q.qz) * w;
      q.qw += (own[o + 3] * Math.sign(k) - q.qw) * w;
      const l = Math.sqrt(q.qx * q.qx + q.qy * q.qy + q.qz * q.qz + q.qw * q.qw) || 1;
      q.qx /= l;
      q.qy /= l;
      q.qz /= l;
      q.qw /= l;
    }
    const ax = X[f + 3], ay = X[f + 4], az = X[f + 5], aw = X[f + 6];
    sk.qx = ax;
    sk.qy = ay;
    sk.qz = az;
    sk.qw = aw;
    // Where the bone's middle is on the part it hangs from, as he stands.
    sk.rot((R[bone * 3] - R[from * 3]) * sc, (R[bone * 3 + 1] - R[from * 3 + 1]) * sc, 0);
    X[t] = X[f] + sk.rx;
    X[t + 1] = X[f + 1] + sk.ry;
    X[t + 2] = X[f + 2] + sk.rz;
    X[t + 3] = aw * q.qx + ax * q.qw + ay * q.qz - az * q.qy;
    X[t + 4] = aw * q.qy - ax * q.qz + ay * q.qw + az * q.qx;
    X[t + 5] = aw * q.qz + ax * q.qy - ay * q.qx + az * q.qw;
    X[t + 6] = aw * q.qw - ax * q.qx - ay * q.qy - az * q.qz;
  }
}
