// Minions: a small modelled figure (figureShapes.ts) in the eleven parts of the
// ragdoll (MINION_PARTS), with a morion, a musketeer's hat or a workman's cap
// and each unit's kit (a pike, a mason's mallet and apron, a crewman's axe, a
// sapper's keg, a musketeer's musket and ramrod). Upright minions are posed by the rig (minionRig.ts)
// every rendered frame from what they are doing: a walk whose stride follows
// their real speed, idle life, fights with a wind-up, a thrust and a parry,
// masons' strokes, ladders carried, raised and climbed, kegs set, muskets
// fired and reloaded. Ragdolls take each part's transform from the sim,
// carried on a little between frames; a man knocked down starts his fall
// from the pose he had and drops what he held. The fallen arrive once, when
// they freeze, and are kept until they move again or sink away, so a field
// of bodies costs nothing per frame. One instanced mesh per part shape,
// colours per instance (his side's coat, breeches, stockings, skin).
//
// What a blow takes off a man is physics (sim minions.ts: the joints of his
// falling body break, and the pieces roll where they roll); here the ends are
// capped with flesh and bone and his clothes take the blood. With less gore
// than all of it (the page's setting) a body is drawn whole: each piece is put
// back where it hung.

import * as THREE from "three/webgpu";
import { EVENT_STRIDE, EventKind, MINION_JOINTS, MINION_PARTS, MINION_POSE, MINION_STRIDE, PART_STRIDE, type FrameData } from "@keepfall/sim";
import type { Gore } from "./blood";
import { figureMaterial, kitMaterial, shapeGeometry } from "./figureModel";
import { axe, bodyShapes, cap, hat, helmet, keg, mallet, musket, pike, ramrod } from "./figureShapes";
import { markInstances, sharedCapacity } from "./instancing";
import { drawnByCrews } from "./crewLogic";
import {
  HEAD,
  MASON,
  POWDER_BOY,
  HOUSEHOLD,
  MUSKETEER,
  NPARTS,
  PELVIS,
  PIKEMAN,
  Rig,
  SAPPER,
  SHIN_L,
  SHIN_R,
  SHOW_KEG,
  SHOW_KIT,
  SHOW_ROD,
  THIGH_L,
  THIGH_R,
  TORSO,
  UARM_L,
  XF_HEAD_GEAR,
  XF_KEG,
  XF_KIT,
  XF_N,
  XF_ROD,
  XF_STRIDE,
  hash01,
  type FigureSink,
} from "./minionRig";
import { applyCloudShadow } from "./clouds";
import { TEAM_RGB } from "./teams";

/** Figures drawn at once: upright, falling and the fallen (the sim keeps at most 240 bodies). */
const MAX_FIGURES = 640;
const MAX_PIKES = 400;
const CAPACITY = MAX_FIGURES;
/** Stumps drawn at once (two for every joint broken). */
const MAX_STUMPS = 1200;
const MAX_TOOLS = 160;
const MAX_KIT = 200;
/** Kit dropped by the fallen (pikes, muskets, axes, mallets, unlit kegs). */
const MAX_DROPS = 128;
/** Seconds a falling man takes to go from his last pose to the ragdoll's. */
const HANDOFF = 0.3;
/** Seconds dropped kit lies on the field before it sinks away (sooner if its owner's body goes). */
const DROP_LIFE = 150;
const APRON = 0x5b3f29;
const DROP_PIKE = 0, DROP_MUSKET = 1, DROP_AXE = 2, DROP_MALLET = 3, DROP_KEG = 4;

/** Linear RGB of an sRGB hex colour (what setColorAt would store). */
function lin(hex: number): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
type Rgb = [number, number, number];
/** Skins, and the breeches and stockings that go with them: three of each, by the man. */
export const C_SKIN: Rgb[] = [0xb0805f, 0x8f684d, 0xbf9373].map(lin);
const C_BREECHES: Rgb[] = [0x5f4c39, 0x4c453d, 0x6c5a41].map(lin);
const C_STOCKINGS: Rgb[] = [0xb3a88e, 0x7d7566, 0xc6bca4].map(lin);
const C_APRON = lin(APRON);
/** A gunner's or a labourer's shirt sleeves, and a gunner's waistcoat. */
const C_SHIRT = lin(0xd0c4a6);
const C_VEST = lin(0x5b4636);
/** A powder boy's plain smock: undyed linen over his body and thighs. */
const C_SMOCK = lin(0xcbbf9f);
/** How a unit is dressed: 1 a mason (apron, shirt sleeves, cap), 2 a powder boy (smock, cap), 3 one of the household (waistcoat, shirt sleeves, apron, cap: the crews' figures), 0 a soldier (coat, morion or hat). */
function dressOf(unit: number | undefined): number {
  return unit === MASON ? 1 : unit === POWDER_BOY ? 2 : unit === HOUSEHOLD ? 3 : 0;
}

const COAT = 0.7;

/**
 * The colour of a part of a figure: his side's coat, his breeches and stockings, his skin; an apron over a workman's hips
 * and thighs. `look` picks his skin and cloth (0 to 2).
 */
export function partColour(part: number, team: number, dress: number, look: number): Rgb {
  // A dyed coat is darker than a banner with the light through it: in full sun the banner's own colour would bleach.
  const c = TEAM_RGB[team & 1];
  const coat: Rgb = [c[0] * COAT, c[1] * COAT, c[2] * COAT];
  if (part === HEAD) return C_SKIN[look] ?? C_SKIN[0];
  if (part === SHIN_L || part === SHIN_R) return C_STOCKINGS[look] ?? C_STOCKINGS[0];
  if (part === TORSO) return dress === 2 ? C_SMOCK : dress === 3 ? C_VEST : coat;
  if (part === PELVIS) return dress === 2 ? C_SMOCK : dress ? C_APRON : coat;
  if (part === THIGH_L || part === THIGH_R) return dress === 2 ? C_SMOCK : dress ? C_APRON : (C_BREECHES[look] ?? C_BREECHES[0]);
  return dress === 2 ? C_SMOCK : dress ? C_SHIRT : coat;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/** Write a matrix from position, rotation (unit quaternion) and scale at instance k. */
function writeMat(a: Float32Array, k: number, px: number, py: number, pz: number, x: number, y: number, z: number, w: number, sx: number, sy: number, sz: number) {
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
  const e = k * 16;
  a[e] = (1 - (yy + zz)) * sx;
  a[e + 1] = (xy + wz) * sx;
  a[e + 2] = (xz - wy) * sx;
  a[e + 3] = 0;
  a[e + 4] = (xy - wz) * sy;
  a[e + 5] = (1 - (xx + zz)) * sy;
  a[e + 6] = (yz + wx) * sy;
  a[e + 7] = 0;
  a[e + 8] = (xz + wy) * sz;
  a[e + 9] = (yz - wx) * sz;
  a[e + 10] = (1 - (xx + yy)) * sz;
  a[e + 11] = 0;
  a[e + 12] = px;
  a[e + 13] = py;
  a[e + 14] = pz;
  a[e + 15] = 1;
}
/** writeMat from a rig transform (x, y, z, qx, qy, qz, qw, sx, sy, sz) at X[o]. */
function writeXf(a: Float32Array, k: number, X: Float32Array, o: number) {
  writeMat(a, k, X[o], X[o + 1], X[o + 2], X[o + 3], X[o + 4], X[o + 5], X[o + 6], X[o + 7], X[o + 8], X[o + 9]);
}

/** A falling body's parts as the sim sent them, for drawing between frames and for its first moments (starting from the upright pose). */
interface Body {
  id: number;
  /** Per part: x, y, z, qx, qy, qz, qw (this frame and the one before). */
  cur: Float32Array;
  prev: Float32Array;
  hasPrev: boolean;
  /** Seconds between prev and cur. */
  dt: number;
  seen: number;
  /** Created this frame (a knock-down, or a frozen body hit again). */
  fresh: boolean;
  /** When it went over from upright (anim time; -1: no hand-off), and per part the offset, rotation and scale it started from. */
  hand: number;
  off: Float32Array;
  dq: Float32Array;
  sc: Float32Array;
}

/** Fields of a captured drop (Float64 each). */
const DROP_FIELDS = 20;

/** What the figures remember between frames, for a keyframe (see Minions.captureState). */
export interface MinionsState {
  frozen: Map<number, Float32Array>;
  teamOf: Map<number, number>;
  unitOf: Map<number, number>;
  torn: Map<number, number>;
  soaked: Map<number, number>;
  kegless: number[];
  drops: Float64Array[];
  nextDrop: number;
  lastParts: Float32Array;
  /** The figures' own clock (seconds): their idle sway, breath and a fallen man's last pose go by it. */
  time: number;
}

/** A piece of kit lying where it fell (a two-point stick, verlet). */
interface Drop {
  on: boolean;
  kind: number;
  owner: number;
  len: number;
  r: number;
  /** Its two ends: x, y, z, vx, vy, vz each. */
  a: Float32Array;
  b: Float32Array;
  age: number;
  still: number;
  sinkAt: number;
}

export class Minions implements FigureSink {
  readonly root = new THREE.Group();
  private parts: THREE.InstancedMesh[] = [];
  private helmet: THREE.InstancedMesh;
  private pike: THREE.InstancedMesh;
  /** Masons' mallets, ladder crews' and sappers' axes, and masons' caps. */
  private mallet: THREE.InstancedMesh;
  private axe: THREE.InstancedMesh;
  private cap: THREE.InstancedMesh;
  /** Musketeers' hats. */
  private hat: THREE.InstancedMesh;
  private nMallet = 0;
  private nAxe = 0;
  private nCap = 0;
  private nHat = 0;
  private counts = new Int32Array(NPARTS);
  private teamOf = new Map<number, number>();
  /** The unit kind of every minion seen upright (so a fallen mason still wears his cap and apron). */
  private unitOf = new Map<number, number>();
  private nHelmet = 0;
  private nPike = 0;
  private stumps: THREE.InstancedMesh;
  private nStump = 0;
  /** The joints of each fallen man that are broken (bits, in MINION_JOINTS' order), by minion id. */
  private torn = new Map<number, number>();
  /** How much blood each man wears, his own or others' (0 to 1), by minion id. */
  private soaked = new Map<number, number>();
  private lastParts = new Float32Array(0);
  private lastPartCount = 0;
  private gore: Gore = 2;
  /** A man's body has come to rest: who, his parts as they lie (PART_STRIDE each) and what is broken. */
  onSettled: ((id: number, body: Float32Array, torn: number) => void) | null = null;
  /** The fallen, by minion id: their parts as they froze (PART_STRIDE each). Drawn first, rewritten only when this changes. */
  private frozen = new Map<number, Float32Array>();
  private frozenDirty = false;
  private frozenCounts = new Int32Array(NPARTS);
  private frozenStumps = 0;
  private frozenHelmets = 0;
  private frozenCaps = 0;
  private frozenHats = 0;
  // M3: a sapper's keg on his shoulder, a musketeer's musket and ramrod.
  private keg: THREE.InstancedMesh;
  private musket: THREE.InstancedMesh;
  private rod: THREE.InstancedMesh;
  private nKeg = 0;
  private nMusket = 0;
  private nRod = 0;
  /** The pose of every upright figure. */
  readonly rig = new Rig();
  /** Falling bodies by minion id, and spare ones. */
  private bodies = new Map<number, Body>();
  /** The same, as a list (drawn every frame without iterating the map). */
  private bodyList: Body[] = [];
  private spare: Body[] = [];
  private frameNo = 0;
  private drops: Drop[] = [];
  private nextDrop = 0;
  /** Time spent posing and drawing (ms, smoothed), for tests and the HUD. */
  cost = 0;

  constructor() {
    this.root.name = "minions";
    const cloth = figureMaterial("minion-cloth", true), kit = kitMaterial("minion-kit");
    /** One instanced mesh of a shape; `own`: it takes a colour and an amount of blood per instance. */
    const mk = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, n: number, own: boolean) => {
      const mesh = new THREE.InstancedMesh(geo, mat, sharedCapacity(n));
      if (own) {
        const wet = new THREE.InstancedBufferAttribute(new Float32Array(sharedCapacity(n)), 1);
        wet.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute("iBlood", wet);
      }
      mesh.name = `minion-${name}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Allocate the colour buffer up front.
      if (own) mesh.setColorAt(0, _c.setRGB(1, 1, 1));
      this.root.add(mesh);
      return mesh;
    };
    const shapes = bodyShapes().map(shapeGeometry);
    for (let i = 0; i < NPARTS; i++) this.parts.push(mk(MINION_PARTS[i].name, shapes[i], cloth, CAPACITY, true));
    this.helmet = mk("helmet", shapeGeometry(helmet()), cloth, MAX_FIGURES, true);
    this.hat = mk("hat", shapeGeometry(hat()), cloth, MAX_FIGURES, true);
    this.cap = mk("cap", shapeGeometry(cap()), cloth, MAX_FIGURES, true);
    // Kit: a pike (local +y up from the butt), a mallet and an axe (+y from the grip to the head), a keg (its axis along x), a musket (+z from the butt), a ramrod out only while he loads.
    this.pike = mk("pike", shapeGeometry(pike()), kit, MAX_PIKES, false);
    this.mallet = mk("mallet", shapeGeometry(mallet()), kit, MAX_TOOLS, false);
    this.axe = mk("axe", shapeGeometry(axe()), kit, MAX_TOOLS, false);
    this.keg = mk("keg", shapeGeometry(keg()), kit, MAX_KIT, false);
    this.musket = mk("musket", shapeGeometry(musket()), kit, MAX_KIT, false);
    this.rod = mk("ramrod", shapeGeometry(ramrod()), kit, MAX_KIT, false);
    this.rod.castShadow = false;
    // Stump caps where something came off: raw flesh round a knob of bone.
    const sm = new THREE.MeshStandardNodeMaterial();
    applyCloudShadow(sm);
    sm.name = "minion-stump";
    sm.vertexColors = true;
    sm.roughness = 0.35;
    this.stumps = new THREE.InstancedMesh(stumpGeometry(), sm, MAX_STUMPS);
    this.stumps.name = "minion-stumps";
    this.stumps.count = 0;
    this.stumps.frustumCulled = false;
    this.root.add(this.stumps);
    for (let i = 0; i < MAX_DROPS; i++) this.drops.push({ on: false, kind: 0, owner: -1, len: 1, r: 0.03, a: new Float32Array(6), b: new Float32Array(6), age: 0, still: 0, sinkAt: -1 });
  }

  /** M3: a sapper set his keg against the wall: draw him without it from now on. */
  kegSet(id: number) {
    this.rig.kegless.add(id);
  }

  /** M3: where an upright minion stood in the last frame, and its yaw (for a musket's flash), or null. */
  positionOf(id: number): [number, number, number, number] | null {
    const s = this.rig.slot(id);
    if (s < 0) return null;
    const r = this.rig;
    return [r.px[s], r.py[s], r.pz[s], r.yaw[s]];
  }

  /** Draw the stump caps, helmets and kit once out of sight, so their shaders compile while loading, not at the first severed limb. */
  prime(on: boolean) {
    for (const mesh of [this.stumps, this.helmet, this.hat, this.mallet, this.axe, this.cap, this.keg, this.musket, this.rod]) {
      if (on && mesh.count === 0) {
        _m.makeTranslation(0, -500, 0);
        mesh.setMatrixAt(0, _m);
        mesh.count = 1;
        markInstances(mesh);
        mesh.userData.primed = true;
      } else if (!on && mesh.userData.primed) {
        mesh.count = 0;
        mesh.userData.primed = false;
      }
    }
  }

  setGore(g: Gore) {
    this.gore = g;
    // (At once: the setting is changed while the match stands still.)
    this.drawFrozen();
  }

  /** What a blow broke (EventKind.Torn): the joints of a man's body, as bits. */
  tear(id: number, joints: number) {
    this.torn.set(id, (this.torn.get(id) ?? 0) | joints);
    if (this.frozen.has(id)) this.frozenDirty = true;
  }

  /** Blood thrown at (x, y, z): whoever stands within reach wears some of it. */
  spatter(x: number, z: number, reach: number, amount: number) {
    const r = this.rig;
    for (const s of r.live()) {
      const dx = r.px[s] - x, dz = r.pz[s] - z, d2 = dx * dx + dz * dz;
      if (d2 > reach * reach) continue;
      const id = r.id[s];
      // (Never so much that his side cannot be told by his coat.)
      this.soaked.set(id, Math.min(0.6, (this.soaked.get(id) ?? 0) + amount * (1 - Math.sqrt(d2) / reach)));
    }
  }

  /**
   * Where the stump at one of a man's broken joints is, and which way it points: out[0..2] and out[3..5]. `side` 0: the end
   * nearer the middle of him, 1: the end of what came off. False: his body has gone.
   */
  stumpAt(id: number, joint: number, side: 0 | 1, out: Float32Array): boolean {
    const J = MINION_JOINTS[joint], part = side ? J.child : J.parent, S = STUMPS[joint][side];
    const b = this.bodies.get(id), f = b ? null : this.frozen.get(id);
    const from = b ? b.cur : f, o = b ? part * 7 : part * PART_STRIDE + 2;
    if (!from || from[o] !== from[o]) return false;
    _q.set(from[o + 3], from[o + 4], from[o + 5], from[o + 6]);
    _a.set(S[0], S[1], S[2]).applyQuaternion(_q);
    out[0] = from[o] + _a.x;
    out[1] = from[o + 1] + _a.y;
    out[2] = from[o + 2] + _a.z;
    _a.set(S[3], S[4], 0).applyQuaternion(_q);
    out[3] = _a.x;
    out[4] = _a.y;
    out[5] = _a.z;
    return true;
  }

  // --- per sim frame -------------------------------------------------------------------

  /** One sim frame: upright figures, moving bodies, and the fallen that froze or left since the last one. */
  update(f: Pick<FrameData, "tick" | "minions" | "minionCount" | "parts" | "partCount" | "settled" | "settledCount" | "gone"> & Partial<Pick<FrameData, "events" | "eventCount">>) {
    const { minions, minionCount, parts, partCount, settled, settledCount, gone } = f;
    const rig = this.rig;
    this.frameNo++;
    // The fallen: who left, who moves again, who froze.
    for (let i = 0; i < gone.length; i++) {
      const id = gone[i];
      if (this.frozen.delete(id)) this.frozenDirty = true;
      this.teamOf.delete(id);
      this.unitOf.delete(id);
      this.torn.delete(id);
      this.soaked.delete(id);
      for (const d of this.drops) if (d.on && d.owner === id && d.sinkAt < 0) d.sinkAt = rig.time;
    }
    const np = Math.max(0, partCount | 0);
    for (let i = 0; i < np; i++) {
      const id = parts[i * PART_STRIDE] | 0;
      if (this.frozen.delete(id)) this.frozenDirty = true;
    }
    let rested: number[] | null = null;
    for (let i = 0; i < (settledCount | 0); i++) {
      const o = i * PART_STRIDE;
      const id = settled[o] | 0, part = settled[o + 1] | 0;
      if (part < 0 || part >= NPARTS) continue;
      let body = this.frozen.get(id);
      if (!body) {
        body = new Float32Array(NPARTS * PART_STRIDE).fill(NaN);
        this.frozen.set(id, body);
        (rested ??= []).push(id);
      }
      body.set(settled.subarray(o, o + PART_STRIDE), part * PART_STRIDE);
      this.frozenDirty = true;
    }
    if (rested && this.onSettled) for (const id of rested) this.onSettled(id, this.frozen.get(id)!, this.torn.get(id) ?? 0);
    // Upright figures into the rig.
    rig.begin(f.tick ?? 0);
    const n = Math.min(minionCount | 0, MAX_FIGURES);
    for (let i = 0; i < n; i++) {
      const o = i * MINION_STRIDE;
      const id = minions[o] | 0;
      const team = minions[o + 6] | 0;
      const unit = minions[o + 9] | 0;
      this.teamOf.set(id, team);
      if (unit) this.unitOf.set(id, unit);
      // 3.6: a man at his gun's post is drawn by the crews (render/crews.ts), not here.
      if (drawnByCrews(unit, minions[o + 7] | 0)) continue;
      rig.take(id, minions[o + 1], minions[o + 2], minions[o + 3], minions[o + 4], minions[o + 5], team, minions[o + 7] | 0, minions[o + 8], unit);
    }
    rig.end();
    // Moving bodies: this frame's parts, the last frame's kept for drawing between them.
    for (let i = 0; i < np; i++) {
      const o = i * PART_STRIDE;
      const id = parts[o] | 0, part = parts[o + 1] | 0;
      if (part < 0 || part >= NPARTS || parts[o + 2] !== parts[o + 2]) continue;
      let b = this.bodies.get(id);
      if (!b) {
        b = this.spare.pop() ?? newBody();
        b.id = id;
        b.seen = -1;
        b.hasPrev = false;
        b.hand = -1;
        b.fresh = true;
        b.cur.fill(NaN);
        this.bodies.set(id, b);
      }
      if (b.seen !== this.frameNo) {
        if (b.seen === this.frameNo - 1) {
          b.prev.set(b.cur);
          b.hasPrev = true;
          b.dt = rig.frameSeconds;
        } else b.hasPrev = false;
        b.seen = this.frameNo;
      }
      const c = part * 7;
      for (let k = 0; k < 7; k++) b.cur[c + k] = parts[o + 2 + k];
    }
    this.bodyList.length = 0;
    for (const b of this.bodies.values()) {
      if (b.seen !== this.frameNo) {
        this.bodies.delete(b.id);
        this.spare.push(b);
        continue;
      }
      this.bodyList.push(b);
      if (b.fresh) {
        b.fresh = false;
        this.handOff(b, f);
      }
    }
    rig.sweep();
    if (this.lastParts.length < np * PART_STRIDE) this.lastParts = new Float32Array(np * PART_STRIDE * 2);
    this.lastParts.set(parts.subarray(0, np * PART_STRIDE));
    this.lastPartCount = np;
    if (this.frozenDirty) this.drawFrozen();
  }

  /** A man just knocked down: his fall starts from the pose he had, and what he held falls from his hands. */
  private handOff(b: Body, f: Partial<Pick<FrameData, "events" | "eventCount">>) {
    const rig = this.rig;
    const s = rig.slot(b.id);
    if (s < 0 || !rig.drawn[s]) return;
    const X = rig.xf, xo = s * XF_N;
    for (let p = 0; p < NPARTS; p++) {
      const c = p * 7, x = xo + p * XF_STRIDE;
      if (b.cur[c] !== b.cur[c]) {
        b.off.fill(0, p * 3, p * 3 + 3);
        b.dq.fill(0, p * 4, p * 4 + 3);
        b.dq[p * 4 + 3] = 1;
        b.sc.fill(1, p * 3, p * 3 + 3);
        continue;
      }
      b.off[p * 3] = X[x] - b.cur[c];
      b.off[p * 3 + 1] = X[x + 1] - b.cur[c + 1];
      b.off[p * 3 + 2] = X[x + 2] - b.cur[c + 2];
      // dq = q_upright * conj(q_ragdoll).
      const ax = X[x + 3], ay = X[x + 4], az = X[x + 5], aw = X[x + 6];
      const bx = -b.cur[c + 3], by = -b.cur[c + 4], bz = -b.cur[c + 5], bw = b.cur[c + 6];
      let qx = aw * bx + ax * bw + ay * bz - az * by;
      let qy = aw * by - ax * bz + ay * bw + az * bx;
      let qz = aw * bz + ax * by - ay * bx + az * bw;
      let qw = aw * bw - ax * bx - ay * by - az * bz;
      if (qw < 0) {
        qx = -qx;
        qy = -qy;
        qz = -qz;
        qw = -qw;
      }
      b.dq[p * 4] = qx;
      b.dq[p * 4 + 1] = qy;
      b.dq[p * 4 + 2] = qz;
      b.dq[p * 4 + 3] = qw;
      b.sc[p * 3] = X[x + 7];
      b.sc[p * 3 + 1] = X[x + 8];
      b.sc[p * 3 + 2] = X[x + 9];
    }
    b.hand = rig.time;
    // His kit falls: the pike, musket, axe or mallet; a sapper's keg unless it went off with him.
    const shows = rig.shows[s];
    const unit = rig.unit[s];
    const vx = rig.svx[s], vz = rig.svz[s];
    if (shows & SHOW_KIT) {
      const kind = unit === PIKEMAN ? DROP_PIKE : unit === MUSKETEER ? DROP_MUSKET : unit === MASON ? DROP_MALLET : DROP_AXE;
      this.drop(kind, b.id, X, xo + XF_KIT, vx, vz);
    }
    if (shows & SHOW_KEG && (unit === SAPPER || unit === POWDER_BOY)) {
      let burst = false;
      const ev = f.events, ne = f.eventCount ?? 0;
      if (ev) {
        for (let i = 0; i < ne; i++) {
          const o = i * EVENT_STRIDE;
          if (ev[o] !== EventKind.Explosion) continue;
          const dx = ev[o + 1] - rig.px[s], dz = ev[o + 3] - rig.pz[s];
          if (dx * dx + dz * dz < 9) burst = true;
        }
      }
      if (!burst) this.drop(DROP_KEG, b.id, X, xo + XF_KEG, vx, vz);
    }
  }

  /** Let a piece of kit fall from its transform at X[o], with the man's speed and a toss of its own. */
  private drop(kind: number, owner: number, X: Float32Array, o: number, vx: number, vz: number) {
    const d = this.drops[this.nextDrop];
    this.nextDrop = (this.nextDrop + 1) % MAX_DROPS;
    d.on = true;
    d.kind = kind;
    d.owner = owner;
    d.age = 0;
    d.still = 0;
    d.sinkAt = -1;
    d.len = kind === DROP_PIKE ? 4.52 : kind === DROP_MUSKET ? 1.43 : kind === DROP_AXE ? 0.74 : kind === DROP_MALLET ? 0.42 : 0.46;
    d.r = kind === DROP_KEG ? 0.22 : kind === DROP_MUSKET ? 0.04 : kind === DROP_MALLET ? 0.05 : 0.028;
    _q.set(X[o + 3], X[o + 4], X[o + 5], X[o + 6]);
    if (kind === DROP_MUSKET) _d.set(0, 0, 1);
    else if (kind === DROP_KEG) _d.set(1, 0, 0);
    else _d.set(0, 1, 0);
    _d.applyQuaternion(_q);
    // The keg's anchor is its middle; the rest hang from one end.
    const k = kind === DROP_KEG ? -0.5 : 0;
    const ax = X[o] + _d.x * d.len * k, ay = X[o + 1] + _d.y * d.len * k, az = X[o + 2] + _d.z * d.len * k;
    const h = hash01(owner, 31) - 0.5, h2 = hash01(owner, 32) - 0.5;
    // The man's speed, a little up, and the far end pushed sideways so it topples.
    const tx = vx + h * 1.2, tz = vz + h2 * 1.2;
    const A = d.a, B = d.b;
    A[0] = ax;
    A[1] = ay;
    A[2] = az;
    A[3] = tx;
    A[4] = 0.6;
    A[5] = tz;
    B[0] = ax + _d.x * d.len;
    B[1] = ay + _d.y * d.len;
    B[2] = az + _d.z * d.len;
    B[3] = tx + h2 * 1.5;
    B[4] = 0;
    B[5] = tz - h * 1.5;
  }

  // --- per rendered frame ---------------------------------------------------------------

  /** Advance the figures, the falling bodies and dropped kit, and draw them (every rendered frame). */
  step(dt: number, height: (x: number, z: number) => number, camera?: THREE.PerspectiveCamera) {
    const t0 = performance.now();
    this.counts.set(this.frozenCounts);
    this.nStump = this.frozenStumps;
    this.nHelmet = this.frozenHelmets;
    this.nCap = this.frozenCaps;
    this.nHat = this.frozenHats;
    this.nPike = this.nKeg = this.nMusket = this.nRod = this.nMallet = this.nAxe = 0;
    // Upright figures.
    const cam = camera?.position;
    const zoom = camera ? Math.tan((camera.fov * Math.PI) / 360) / Math.max(0.2, camera.zoom || 1) : 0.577;
    this.rig.animate(dt, height, cam ? cam.x : 0, cam ? cam.y : 1e4, cam ? cam.z : 0, zoom, this);
    // Bodies falling, between sim frames.
    this.drawBodies();
    // Dropped kit.
    this.stepDrops(dt, height);
    this.flush();
    this.cost = this.cost * 0.9 + (performance.now() - t0) * 0.1;
  }

  /** The rig's output for one upright figure: its parts, headgear and kit. */
  figure(s: number, id: number, team: number, unit: number, shows: number, X: Float32Array, o: number) {
    const dress = dressOf(unit);
    const wears = this.gore && this.soaked.size ? (this.soaked.get(id) ?? 0) : 0;
    const tint = this.rig.tint(s), skin = this.rig.skin(s);
    for (let p = 0; p < NPARTS; p++) {
      const k = this.counts[p];
      if (k >= CAPACITY) continue;
      this.counts[p] = k + 1;
      const mesh = this.parts[p];
      writeXf(mesh.instanceMatrix.array as Float32Array, k, X, o + p * XF_STRIDE);
      this.paint(mesh, k, p, team, dress, tint, skin, wears ? wears * WEARS[p] * (0.45 + 0.55 * hash01(id, 60 + p)) : 0);
    }
    const g = this.gear(dress, unit, team, wears * 0.6);
    if (g) writeXf(g.mesh.instanceMatrix.array as Float32Array, g.k, X, o + XF_HEAD_GEAR);
    if (shows & SHOW_KIT) {
      if (unit === PIKEMAN) {
        if (this.nPike < MAX_PIKES) writeXf(this.pike.instanceMatrix.array as Float32Array, this.nPike++, X, o + XF_KIT);
      } else if (unit === MUSKETEER) {
        if (this.nMusket < MAX_KIT) writeXf(this.musket.instanceMatrix.array as Float32Array, this.nMusket++, X, o + XF_KIT);
      } else if (unit === MASON) {
        if (this.nMallet < MAX_TOOLS) writeXf(this.mallet.instanceMatrix.array as Float32Array, this.nMallet++, X, o + XF_KIT);
      } else if (this.nAxe < MAX_TOOLS) writeXf(this.axe.instanceMatrix.array as Float32Array, this.nAxe++, X, o + XF_KIT);
    }
    if (shows & SHOW_KEG && this.nKeg < MAX_KIT) writeXf(this.keg.instanceMatrix.array as Float32Array, this.nKeg++, X, o + XF_KEG);
    if (shows & SHOW_ROD && this.nRod < MAX_KIT) writeXf(this.rod.instanceMatrix.array as Float32Array, this.nRod++, X, o + XF_ROD);
  }

  /** The next free place for what goes on a man's head (a soldier's morion, a musketeer's hat, a workman's cap), painted in his side's colour; null when there is no room. */
  private gear(dress: number, unit: number | undefined, team: number, blood: number): { mesh: THREE.InstancedMesh; k: number } | null {
    const g = this.gearAt;
    if (dress) {
      g.mesh = this.cap;
      g.k = this.nCap++;
    } else if (unit === MUSKETEER) {
      g.mesh = this.hat;
      g.k = this.nHat++;
    } else {
      g.mesh = this.helmet;
      g.k = this.nHelmet++;
    }
    if (g.k >= MAX_FIGURES) return null;
    const c = TEAM_RGB[team & 1], a = g.mesh.instanceColor!.array as Float32Array, f = dress ? 0.8 : 1;
    a[g.k * 3] = c[0] * f;
    a[g.k * 3 + 1] = c[1] * f;
    a[g.k * 3 + 2] = c[2] * f;
    bloodOf(g.mesh)[g.k] = blood;
    return g;
  }
  private readonly gearAt = { mesh: null as unknown as THREE.InstancedMesh, k: 0 };

  /** Colour of a part at instance k, a little lighter or darker from man to man; `blood`: how much of it is on this part (0 to 1). */
  private paint(mesh: THREE.InstancedMesh, k: number, part: number, team: number, dress: number, tint: number, look: number, blood = 0) {
    const c = partColour(part, team, dress, look);
    // His side's colour hardly varies: it is what tells friend from foe.
    const f = part === HEAD ? 1 : part >= THIGH_L ? tint : 1 + (tint - 1) * 0.4;
    const a = mesh.instanceColor!.array as Float32Array;
    a[k * 3] = c[0] * f;
    a[k * 3 + 1] = c[1] * f;
    a[k * 3 + 2] = c[2] * f;
    bloodOf(mesh)[k] = blood > 1 ? 1 : blood;
  }

  /** Falling bodies, carried on along their motion between sim frames; for a man just knocked down, eased out of his last pose. */
  private drawBodies() {
    const rig = this.rig;
    const since = Math.min(rig.since, 0.05);
    for (let i = 0; i < this.bodyList.length; i++) {
      const b = this.bodyList[i];
      const team = this.teamOf.get(b.id) ?? 0;
      const dress = dressOf(this.unitOf.get(b.id));
      const s = b.hasPrev && b.dt > 0 && b.dt < 0.1 ? Math.min(1.5, since / b.dt) : 0;
      let w = 0;
      if (b.hand >= 0) {
        const k = (rig.time - b.hand) / HANDOFF;
        if (k >= 1) b.hand = -1;
        else w = 1 - (k <= 0 ? 0 : k * k * (3 - 2 * k));
      }
      _body.fill(NaN);
      for (let p = 0; p < NPARTS; p++) {
        const c = p * 7, C = b.cur;
        if (C[c] !== C[c]) continue;
        let px = C[c], py = C[c + 1], pz = C[c + 2];
        let qx = C[c + 3], qy = C[c + 4], qz = C[c + 5], qw = C[c + 6];
        if (s > 0) {
          const Pv = b.prev;
          if (Pv[c] === Pv[c]) {
            px += (px - Pv[c]) * s;
            py += (py - Pv[c + 1]) * s;
            pz += (pz - Pv[c + 2]) * s;
            // d = cur * conj(prev), scaled by s (nlerp from identity), then times cur.
            const bx = -Pv[c + 3], by = -Pv[c + 4], bz = -Pv[c + 5], bw = Pv[c + 6];
            let dx = qw * bx + qx * bw + qy * bz - qz * by;
            let dy = qw * by - qx * bz + qy * bw + qz * bx;
            let dz = qw * bz + qx * by - qy * bx + qz * bw;
            let dw = qw * bw - qx * bx - qy * by - qz * bz;
            if (dw < 0) {
              dx = -dx;
              dy = -dy;
              dz = -dz;
              dw = -dw;
            }
            dx *= s;
            dy *= s;
            dz *= s;
            dw = 1 + (dw - 1) * s;
            const l = Math.sqrt(dx * dx + dy * dy + dz * dz + dw * dw) || 1;
            dx /= l;
            dy /= l;
            dz /= l;
            dw /= l;
            const nx = dw * qx + dx * qw + dy * qz - dz * qy;
            const ny = dw * qy - dx * qz + dy * qw + dz * qx;
            const nz = dw * qz + dx * qy - dy * qx + dz * qw;
            const nw = dw * qw - dx * qx - dy * qy - dz * qz;
            qx = nx;
            qy = ny;
            qz = nz;
            qw = nw;
          }
        }
        let sx = 1, sy = 1, sz = 1;
        if (w > 0) {
          px += b.off[p * 3] * w;
          py += b.off[p * 3 + 1] * w;
          pz += b.off[p * 3 + 2] * w;
          let dx = b.dq[p * 4] * w, dy = b.dq[p * 4 + 1] * w, dz = b.dq[p * 4 + 2] * w, dw = 1 + (b.dq[p * 4 + 3] - 1) * w;
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz + dw * dw) || 1;
          dx /= l;
          dy /= l;
          dz /= l;
          dw /= l;
          const nx = dw * qx + dx * qw + dy * qz - dz * qy;
          const ny = dw * qy - dx * qz + dy * qw + dz * qx;
          const nz = dw * qz + dx * qy - dy * qx + dz * qw;
          const nw = dw * qw - dx * qx - dy * qy - dz * qz;
          qx = nx;
          qy = ny;
          qz = nz;
          qw = nw;
          sx = 1 + (b.sc[p * 3] - 1) * w;
          sy = 1 + (b.sc[p * 3 + 1] - 1) * w;
          sz = 1 + (b.sc[p * 3 + 2] - 1) * w;
        }
        const o = p * 10;
        _body[o] = px;
        _body[o + 1] = py;
        _body[o + 2] = pz;
        _body[o + 3] = qx;
        _body[o + 4] = qy;
        _body[o + 5] = qz;
        _body[o + 6] = qw;
        _body[o + 7] = sx;
        _body[o + 8] = sy;
        _body[o + 9] = sz;
      }
      this.drawBody(b.id, team, dress);
    }
  }

  /** A fallen or falling body from _body: its parts, and the stumps where it is broken (with less gore, put together again). */
  private drawBody(id: number, team: number, dress: number) {
    const torn = this.torn.get(id) ?? 0, B = _body;
    if (torn && this.gore !== 2) mend(B);
    const wears = this.gore ? (this.soaked.get(id) ?? 0) : 0;
    for (let p = 0; p < NPARTS; p++) {
      const o = p * 10;
      if (B[o] !== B[o]) continue;
      // A dead man wears his own: most round what he lost.
      let blood = 0;
      if (this.gore) {
        blood = (0.3 + 0.35 * hash01(id, 60 + p)) * WEARS[p] + wears * 0.3;
        if (torn && this.gore === 2) for (let j = 0; j < MINION_JOINTS.length; j++) if (torn & (1 << j) && (MINION_JOINTS[j].parent === p || MINION_JOINTS[j].child === p)) blood = Math.max(blood, 0.44 + 0.24 * hash01(id, 80 + j));
      }
      this.drawPart(id, p, B[o], B[o + 1], B[o + 2], B[o + 3], B[o + 4], B[o + 5], B[o + 6], B[o + 7], B[o + 8], B[o + 9], team, dress, blood);
    }
    if (!torn || this.gore !== 2) return;
    for (let j = 0; j < MINION_JOINTS.length; j++) {
      if (!(torn & (1 << j))) continue;
      const J = MINION_JOINTS[j];
      for (let side = 0; side < 2; side++) {
        const part = side ? J.child : J.parent, o = part * 10, S = STUMPS[j][side];
        if (B[o] !== B[o] || this.nStump >= MAX_STUMPS) continue;
        _q.set(B[o + 3], B[o + 4], B[o + 5], B[o + 6]);
        _a.set(S[0], S[1], S[2]).applyQuaternion(_q);
        _d.set(S[3], S[4], 0).applyQuaternion(_q);
        _q2.setFromUnitVectors(_yAxis, _d);
        const r = S[5];
        writeMat(this.stumps.instanceMatrix.array as Float32Array, this.nStump++, B[o] + _a.x, B[o + 1] + _a.y, B[o + 2] + _a.z, _q2.x, _q2.y, _q2.z, _q2.w, r, r, j ? r : r * 0.8);
      }
    }
  }

  /** One part of a fallen or falling body. */
  private drawPart(id: number, part: number, px: number, py: number, pz: number, qx: number, qy: number, qz: number, qw: number, sx: number, sy: number, sz: number, team: number, dress: number, blood: number) {
    const k = this.counts[part];
    if (k >= CAPACITY) return;
    this.counts[part] = k + 1;
    const mesh = this.parts[part];
    writeMat(mesh.instanceMatrix.array as Float32Array, k, px, py, pz, qx, qy, qz, qw, sx, sy, sz);
    this.paint(mesh, k, part, team, dress, tintOf(id), lookOf(id), blood);
    if (part !== HEAD) return;
    // Headgear rides on the head, along the head's own up.
    _q.set(qx, qy, qz, qw);
    _a.set(0, 0.05 * sy, 0).applyQuaternion(_q);
    const g = this.gear(dress, this.unitOf.get(id), team, blood * 0.6);
    if (g) writeMat(g.mesh.instanceMatrix.array as Float32Array, g.k, px + _a.x, py + _a.y, pz + _a.z, qx, qy, qz, qw, sx, sy, sz);
  }

  /** Rewrite the fallen, which come first in every mesh. */
  private drawFrozen() {
    this.counts.fill(0);
    this.nStump = 0;
    this.nHelmet = 0;
    this.nCap = 0;
    this.nHat = 0;
    for (const [id, body] of this.frozen) {
      const team = this.teamOf.get(id) ?? 0;
      const dress = dressOf(this.unitOf.get(id));
      for (let k = 0; k < NPARTS; k++) {
        const o = k * PART_STRIDE + 2, t = k * 10;
        for (let n = 0; n < 7; n++) _body[t + n] = body[o + n];
        _body[t + 7] = _body[t + 8] = _body[t + 9] = 1;
      }
      this.drawBody(id, team, dress);
    }
    this.frozenCounts.set(this.counts);
    this.frozenStumps = this.nStump;
    this.frozenHelmets = this.nHelmet;
    this.frozenCaps = this.nCap;
    this.frozenHats = this.nHat;
    this.frozenDirty = false;
  }

  /** Kit on the ground: falling as a stick with two ends, toppling, settling; sinking away once old or its owner's body goes. */
  private stepDrops(dt: number, height: (x: number, z: number) => number) {
    const steps = dt <= 0 ? 0 : Math.min(4, Math.ceil(dt * 60 - 1e-6));
    const h = steps ? dt / steps : 0;
    const time = this.rig.time;
    for (const d of this.drops) {
      if (!d.on) continue;
      d.age += dt;
      if (d.sinkAt < 0 && d.age > DROP_LIFE) d.sinkAt = time;
      if (d.sinkAt >= 0 && time - d.sinkAt > 1.5) {
        d.on = false;
        continue;
      }
      if (d.still < 0.4) {
        const A = d.a, B = d.b;
        for (let n = 0; n < steps; n++) {
          fall(A, h);
          fall(B, h);
          // Keep its length: positions, and no stretching speed along it.
          let dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
          const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          const diff = ((l - d.len) / l) * 0.5;
          A[0] += dx * diff;
          A[1] += dy * diff;
          A[2] += dz * diff;
          B[0] -= dx * diff;
          B[1] -= dy * diff;
          B[2] -= dz * diff;
          dx /= l;
          dy /= l;
          dz /= l;
          const vr = ((B[3] - A[3]) * dx + (B[4] - A[4]) * dy + (B[5] - A[5]) * dz) * 0.5;
          A[3] += dx * vr;
          A[4] += dy * vr;
          A[5] += dz * vr;
          B[3] -= dx * vr;
          B[4] -= dy * vr;
          B[5] -= dz * vr;
          // The ground: no sinking in, a dull bounce and friction while touching.
          const touching = ground(A, d.r, h, height) + ground(B, d.r, h, height);
          const v2 = A[3] * A[3] + A[4] * A[4] + A[5] * A[5] + B[3] * B[3] + B[4] * B[4] + B[5] * B[5];
          if (touching === 2 && v2 < 0.02) d.still += h;
          else d.still = 0;
        }
      }
      // Draw it from its ends.
      const A = d.a, B = d.b;
      let dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
      const sink = d.sinkAt >= 0 ? Math.min(1, (time - d.sinkAt) / 1.5) * (d.r * 2 + 0.05) : 0;
      _d.set(dx, dy, dz);
      if (d.kind === DROP_MUSKET) _q.setFromUnitVectors(_zAxis, _d);
      else if (d.kind === DROP_KEG) _q.setFromUnitVectors(_xAxis, _d);
      else _q.setFromUnitVectors(_yAxis, _d);
      let ox = A[0], oy = A[1] - sink, oz = A[2];
      if (d.kind === DROP_KEG) {
        ox = (A[0] + B[0]) / 2;
        oy = (A[1] + B[1]) / 2 - sink;
        oz = (A[2] + B[2]) / 2;
      }
      const mesh = d.kind === DROP_PIKE ? this.pike : d.kind === DROP_MUSKET ? this.musket : d.kind === DROP_AXE ? this.axe : d.kind === DROP_MALLET ? this.mallet : this.keg;
      const n = d.kind === DROP_PIKE ? this.nPike++ : d.kind === DROP_MUSKET ? this.nMusket++ : d.kind === DROP_AXE ? this.nAxe++ : d.kind === DROP_MALLET ? this.nMallet++ : this.nKeg++;
      const cap = d.kind === DROP_PIKE ? MAX_PIKES : d.kind === DROP_AXE || d.kind === DROP_MALLET ? MAX_TOOLS : MAX_KIT;
      if (n >= cap) continue;
      writeMat(mesh.instanceMatrix.array as Float32Array, n, ox, oy, oz, _q.x, _q.y, _q.z, _q.w, 1, 1, 1);
    }
    this.nPike = Math.min(this.nPike, MAX_PIKES);
    this.nMusket = Math.min(this.nMusket, MAX_KIT);
    this.nKeg = Math.min(this.nKeg, MAX_KIT);
    this.nAxe = Math.min(this.nAxe, MAX_TOOLS);
    this.nMallet = Math.min(this.nMallet, MAX_TOOLS);
  }

  /** Counts and uploads for every mesh. */
  private flush() {
    for (let i = 0; i < NPARTS; i++) {
      const mesh = this.parts[i];
      mesh.count = this.counts[i];
      markInstances(mesh);
    }
    this.stumps.count = this.nStump;
    markInstances(this.stumps);
    show(this.helmet, Math.min(this.nHelmet, MAX_FIGURES));
    show(this.hat, Math.min(this.nHat, MAX_FIGURES));
    show(this.pike, this.nPike);
    show(this.keg, this.nKeg);
    show(this.musket, this.nMusket);
    show(this.rod, this.nRod);
    show(this.mallet, this.nMallet);
    show(this.axe, this.nAxe);
    show(this.cap, Math.min(this.nCap, MAX_FIGURES));
  }

  /**
   * Keyframe (S3): what the figures remember between frames: the fallen as they froze, whose side and
   * trade each man was, what is broken and who wears blood, kegs set down, dropped kit. Moving bodies and
   * upright figures are not kept: they come back with the frame applied after a restore.
   */
  captureState(): MinionsState {
    const frozen = new Map<number, Float32Array>();
    for (const [id, body] of this.frozen) frozen.set(id, body.slice());
    const time = this.rig.time;
    const drops: Float64Array[] = [];
    this.drops.forEach((d, slot) => {
      if (!d.on) return;
      const r = new Float64Array(DROP_FIELDS);
      r.set([slot, d.kind, d.owner, d.len, d.r], 0);
      r.set(d.a, 5);
      r.set(d.b, 11);
      r[17] = d.age;
      r[18] = d.still;
      r[19] = d.sinkAt < 0 ? -1 : time - d.sinkAt;
      drops.push(r);
    });
    return {
      frozen,
      teamOf: new Map(this.teamOf),
      unitOf: new Map(this.unitOf),
      torn: new Map(this.torn),
      soaked: new Map(this.soaked),
      kegless: [...this.rig.kegless],
      drops,
      nextDrop: this.nextDrop,
      lastParts: this.lastParts.slice(0, this.lastPartCount * PART_STRIDE),
      time,
    };
  }

  /** Keyframe (S3): forget everything, then put the captured state back. */
  restoreState(st: MinionsState) {
    this.clear();
    for (const [id, body] of st.frozen) this.frozen.set(id, body.slice());
    for (const [id, t] of st.teamOf) this.teamOf.set(id, t);
    for (const [id, u] of st.unitOf) this.unitOf.set(id, u);
    for (const [id, t] of st.torn) this.torn.set(id, t);
    for (const [id, w] of st.soaked) this.soaked.set(id, w);
    for (const id of st.kegless) this.rig.kegless.add(id);
    // The figures' clock goes back too, so a man knocked down after a restore leaves the same pose each time (S4).
    this.rig.time = st.time;
    this.rig.since = 0;
    const time = this.rig.time;
    for (const r of st.drops) {
      const d = this.drops[r[0]];
      if (!d) continue;
      d.on = true;
      d.kind = r[1];
      d.owner = r[2];
      d.len = r[3];
      d.r = r[4];
      for (let k = 0; k < 6; k++) {
        d.a[k] = r[5 + k];
        d.b[k] = r[11 + k];
      }
      d.age = r[17];
      d.still = r[18];
      d.sinkAt = r[19] < 0 ? -1 : time - r[19];
    }
    this.nextDrop = st.nextDrop;
    this.lastParts = st.lastParts.slice();
    this.lastPartCount = st.lastParts.length / PART_STRIDE;
    this.drawFrozen();
  }

  /** Forget the team of every minion (after a reset). */
  clear() {
    this.teamOf.clear();
    this.unitOf.clear();
    this.torn.clear();
    this.soaked.clear();
    this.frozen.clear();
    this.frozenCounts.fill(0);
    this.frozenStumps = 0;
    this.frozenHelmets = 0;
    this.frozenCaps = 0;
    this.frozenHats = 0;
    this.frozenDirty = false;
    this.lastPartCount = 0;
    this.stumps.count = 0;
    for (const m of this.parts) m.count = 0;
    this.helmet.count = this.hat.count = 0;
    this.pike.count = 0;
    this.mallet.count = this.axe.count = this.cap.count = 0;
    this.keg.count = 0;
    this.musket.count = 0;
    this.rod.count = 0;
    this.rig.forget();
    for (const b of this.bodies.values()) this.spare.push(b);
    this.bodies.clear();
    this.bodyList.length = 0;
    for (const d of this.drops) d.on = false;
  }

  dispose() {
    for (const m of [...this.parts, this.helmet, this.hat, this.pike, this.stumps, this.mallet, this.axe, this.cap, this.keg, this.musket, this.rod]) m.geometry.dispose();
    for (const m of [this.stumps, this.parts[0], this.pike]) (m.material as THREE.Material).dispose();
  }
}

/** A man's look by his id, the same standing (minionRig's own variety) and fallen: which of three skins and cloths, and how light. */
function lookOf(id: number): number {
  return Math.floor(hash01(id, 12) * 3);
}
function tintOf(id: number): number {
  return 0.9 + hash01(id, 13) * 0.18;
}

/** Draw the first n instances of a mesh (unless it is primed for loading). */
function show(mesh: THREE.InstancedMesh, n: number) {
  if (mesh.userData.primed) return;
  mesh.count = n;
  markInstances(mesh);
}

/** One end of a dropped piece of kit: gravity for h seconds. */
function fall(e: Float32Array, h: number) {
  e[4] -= 9.81 * h;
  e[0] += e[3] * h;
  e[1] += e[4] * h;
  e[2] += e[5] * h;
}

/** Keep an end of dropped kit (radius r) on the ground: 1 if it touches. */
function ground(e: Float32Array, r: number, h: number, height: (x: number, z: number) => number): number {
  const g = height(e[0], e[2]) + r;
  if (e[1] >= g) return 0;
  e[1] = g;
  if (e[4] < 0) e[4] *= -0.15;
  const f = Math.exp(-h * 14);
  e[3] *= f;
  e[5] *= f;
  return 1;
}

const _xAxis = new THREE.Vector3(1, 0, 0);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
/** The body being drawn: per part x, y, z, qx, qy, qz, qw and its scale. */
const _body = new Float32Array(NPARTS * 10);
/**
 * The stumps at each joint, on the end nearer the middle of him and on what came off: where in that part's own frame (x, y,
 * z), which way it looks (x, y), and how wide it is (m; a little more than life, so it is seen from a gun).
 */
type Stump = readonly [number, number, number, number, number, number];
const ELBOW: readonly [Stump, Stump] = [[0, -0.156, 0, 0, -1, 0.056], [0, 0.144, 0, 0, 1, 0.056]];
const KNEE: readonly [Stump, Stump] = [[0, -0.215, 0, 0, -1, 0.067], [0, 0.196, 0, 0, 1, 0.06]];
const STUMPS: ReadonlyArray<readonly [Stump, Stump]> = [
  [[0, 0.19, 0, 0, 1, 0.145], [0, -0.312, 0, 0, -1, 0.145]],
  [[0, 0.338, 0.01, 0, 1, 0.06], [0, -0.118, 0.02, 0, -1, 0.058]],
  [[0.168, 0.186, 0, 0.954, 0.3, 0.078], [0, 0.164, 0, 0, 1, 0.068]],
  ELBOW,
  [[-0.168, 0.186, 0, -0.954, 0.3, 0.078], [0, 0.164, 0, 0, 1, 0.068]],
  ELBOW,
  [[0.1, -0.195, 0, 0, -1, 0.1], [0, 0.218, 0, 0, 1, 0.09]],
  KNEE,
  [[-0.1, -0.195, 0, 0, -1, 0.1], [0, 0.218, 0, 0, 1, 0.09]],
  KNEE,
];
/** The amounts of blood on a mesh's instances. */
function bloodOf(mesh: THREE.InstancedMesh): Float32Array {
  return (mesh.geometry.getAttribute("iBlood") as THREE.InstancedBufferAttribute).array as Float32Array;
}
/** How readily each part takes blood: the chest and the arms most. */
const WEARS = [0.7, 1, 0.55, 0.9, 1, 0.9, 1, 0.6, 0.45, 0.6, 0.45];

/** Put a broken body together: from the chest out, every part back where its joint held it, turned as it is. */
function mend(B: Float32Array) {
  for (let j = 0; j < MINION_JOINTS.length; j++) {
    const J = MINION_JOINTS[j];
    // (The waist is the one joint walked from its child: the chest is where a body is.)
    const from = j === 0 ? J.child : J.parent, to = j === 0 ? J.parent : J.child;
    const a = from * 10, b = to * 10;
    if (B[a] !== B[a] || B[b] !== B[b]) continue;
    _q.set(B[a + 3], B[a + 4], B[a + 5], B[a + 6]);
    _a.set(J.at[0] - MINION_POSE[from][0], J.at[1] - MINION_POSE[from][1], J.at[2] - MINION_POSE[from][2]).applyQuaternion(_q);
    _q.set(B[b + 3], B[b + 4], B[b + 5], B[b + 6]);
    _b.set(J.at[0] - MINION_POSE[to][0], J.at[1] - MINION_POSE[to][1], J.at[2] - MINION_POSE[to][2]).applyQuaternion(_q);
    B[b] = B[a] + _a.x - _b.x;
    B[b + 1] = B[a + 1] + _a.y - _b.y;
    B[b + 2] = B[a + 2] + _a.z - _b.z;
  }
}

/** A stump: a ragged cap of flesh, +y out of it, with the end of a bone in the middle. Radius 1. */
function stumpGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const flesh = lin(0x7a0f0c), dark = lin(0x3a0606), bone = lin(0xd9c7a4);
  const N = 9;
  const ring = (r: number, y: number, c: Rgb, rough: number) => {
    const at = pos.length / 3;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, k = r * (1 + rough * (((i * 7) % 5) / 4 - 0.5));
      pos.push(Math.cos(a) * k, y + rough * (((i * 3) % 4) / 3 - 0.4), Math.sin(a) * k);
      col.push(...c);
    }
    return at;
  };
  const join = (a: number, b: number) => {
    for (let i = 0; i < N; i++) {
      const n = (i + 1) % N;
      idx.push(a + i, b + i, a + n, a + n, b + i, b + n);
    }
  };
  const r0 = ring(1, -0.25, dark, 0), r1 = ring(1.04, 0.05, flesh, 0.22), r2 = ring(0.55, 0.2, flesh, 0.25), r3 = ring(0.3, 0.16, dark, 0.05);
  join(r0, r1);
  join(r1, r2);
  join(r2, r3);
  const b0 = ring(0.27, 0.16, bone, 0), b1 = ring(0.24, 0.52, bone, 0.12);
  join(b0, b1);
  const top = pos.length / 3;
  pos.push(0, 0.5, 0);
  col.push(...bone);
  for (let i = 0; i < N; i++) idx.push(b1 + i, top, b1 + ((i + 1) % N));
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function newBody(): Body {
  return {
    id: -1,
    cur: new Float32Array(NPARTS * 7),
    prev: new Float32Array(NPARTS * 7),
    hasPrev: false,
    dt: 1 / 60,
    seen: -1,
    fresh: false,
    hand: -1,
    off: new Float32Array(NPARTS * 3),
    dq: new Float32Array(NPARTS * 4),
    sc: new Float32Array(NPARTS * 3),
  };
}
