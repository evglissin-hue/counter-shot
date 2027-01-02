// Minions: every man on the field. Upright ones are posed by the rig
// (minionRig.ts) every rendered frame from what they are doing: a walk whose
// stride follows their real speed, idle life, fights with a wind-up, a thrust
// and a parry, masons' strokes, ladders carried, raised and climbed, kegs set,
// muskets fired and reloaded. Ragdolls take each of their eleven parts from the
// sim, carried on a little between frames; a man knocked down starts his fall
// from the pose he had, drops what he held and, more often than not, loses his
// hat. The fallen arrive once, when they freeze, and are kept until they move
// again or sink away, so a field of bodies costs nothing per frame. All of them
// are drawn as one (figureModel.ts); what they carry is one instanced mesh a
// kind of thing.
//
// What a blow takes off a man is physics (sim minions.ts: the joints of his
// falling body break, and the pieces roll where they roll); here the ends are
// capped with flesh and bone and his clothes take the blood. With less gore
// than all of it (the page's setting) a body is drawn whole: each piece is put
// back where it hung.

import * as THREE from "three/webgpu";
import type { NationName } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, MINION_JOINTS, MINION_PARTS, MINION_POSE, MINION_STRIDE, PART_STRIDE, type FrameData } from "@keepfall/sim";
import type { InsetPose, QualityTier } from "./api";
import type { Gore } from "./blood";
import { Colours } from "./colours";
import { Figures, kitMaterial, shapeGeometry, type Seen } from "./figureModel";
import { dressMan, leads, newDress, wornBy, type Dress } from "./figureDress";
import { XF_KEG, XF_KIT, XF_N, XF_ROD, XF_SCALE, XF_STRIDE, XF_TOOL, OWN_N, follow, holdOwn } from "./figurePose";
import { BONE, FEATURE, HOOK, MAN, axe, boatHook, crossbow, keg, mallet, musket, pike, ramrod } from "./figureShapes";
import { markInstances, sharedCapacity } from "./instancing";
import { drawnByCrews } from "./crewLogic";
import {
  MASON,
  MUSKETEER,
  PIKEMAN,
  POWDER_BOY,
  Rig,
  SAPPER,
  SHOW_KEG,
  SHOW_KIT,
  SHOW_ROD,
  SHOW_TOOL,
  WORK,
  hash01,
  sizeOf,
  type FigureSink,
} from "./minionRig";
import { applyCloudShadow } from "./clouds";
import { TEAM_NATION, TEAM_RGB, livery } from "./teams";
import type { N } from "./tslUtils";

/** Figures taken from a frame at most (upright; the sim keeps at most 240 bodies besides). */
const MAX_FIGURES = 640;
/** The sim's parts of a body. */
const NPARTS = MINION_PARTS.length;
const MAX_PIKES = 400;
/** Stumps drawn at once (two for every joint broken). */
const MAX_STUMPS = 1200;
const MAX_TOOLS = 160;
const MAX_KIT = 200;
/** Things dropped by the fallen (pikes, muskets, axes, mallets, unlit kegs, hats). */
const MAX_DROPS = 224;
/** How long a pike is (m), and a hill man's spear against it. */
const PIKE = 4.52, SPEAR = 0.92;
/** How far down its pole a company's colours are tied on each nation's (m, against a pike's): under the leaf of a spear, under the iron of a boat hook. */
const LOWER: Record<NationName, number> = { ashwright: 0, graniteborn: PIKE * (1 - SPEAR), rope: 1.62 };
/** Has this side boat hooks where others have pikes? */
const hooked = (team: number) => TEAM_NATION[team & 1] === "rope";
/** Seconds a falling man takes to go from his last pose to the ragdoll's. */
const HANDOFF = 0.3;
/** Seconds what was dropped lies on the field before it sinks away (sooner if its owner's body goes). */
const DROP_LIFE = 150;
const DROP_PIKE = 0, DROP_MUSKET = 1, DROP_AXE = 2, DROP_MALLET = 3, DROP_KEG = 4, DROP_HAT = 5;
/** The pieces that sit on a man's head and may fall off it. */
const HATS = (1 << FEATURE.morion) | (1 << FEATURE.pot) | (1 << FEATURE.hat) | (1 << FEATURE.cap) | (1 << FEATURE.plume), CAPS = (1 << (FEATURE.iron - 24)) | (1 << (FEATURE.knit - 24));

/** Linear RGB of an sRGB hex colour (what setColorAt would store). */
function lin(hex: number): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
type Rgb = [number, number, number];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();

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
/** writeMat from a rig transform (x, y, z, qx, qy, qz, qw) at X[o], unscaled. */
function writeXf(a: Float32Array, k: number, X: Float32Array, o: number) {
  writeMat(a, k, X[o], X[o + 1], X[o + 2], X[o + 3], X[o + 4], X[o + 5], X[o + 6], 1, 1, 1);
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
  /** When it went over from upright (anim time; -1: no hand-off), per part the offset and rotation it started from, and how the page's own bones (hands, feet, chest) were turned on theirs. */
  hand: number;
  off: Float32Array;
  dq: Float32Array;
  own: Float32Array;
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
  hatless: number[];
  drops: Float64Array[];
  nextDrop: number;
  lastParts: Float32Array;
  /** Who has his head down after a burst, and when each side last cheered. */
  ducks: Map<number, readonly [number, number, number]>;
  cheers: [number, number];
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
  /** Everybody's body (the gun crews' too: crews.ts adds them). */
  readonly figures = new Figures();
  private readonly colours: Colours;
  /** What the men looked like when last drawn, by id (made again when a side's colour changes). */
  private dresses = new Map<number, Dress>();
  private dressedIn = "";
  private pike: THREE.InstancedMesh;
  /** 5.5: the nation of rope's boat hooks, and the crossbows they have for muskets. */
  private hook: THREE.InstancedMesh;
  private bow: THREE.InstancedMesh;
  private nHook = 0;
  private nBow = 0;
  /** Masons' mallets; ladder crews' and sappers' axes, and those men take to a gate. */
  private mallet: THREE.InstancedMesh;
  private axe: THREE.InstancedMesh;
  private nMallet = 0;
  private nAxe = 0;
  private teamOf = new Map<number, number>();
  /** The unit kind of every minion seen upright (so a fallen mason still wears his cap and apron). */
  private unitOf = new Map<number, number>();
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
  private frozenStumps = 0;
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
  /** The hats that have come off, by whose they are. */
  private hats = new Map<number, Drop>();
  /** Whose hats have come off and are gone. */
  private hatless = new Set<number>();
  private nextDrop = 0;
  /** Time spent posing and drawing (ms, smoothed), for tests and the HUD. */
  cost = 0;

  constructor(time: N) {
    this.root.name = "minions";
    this.rig.people = TEAM_NATION;
    this.colours = new Colours(time);
    this.root.add(this.figures.root, this.colours.mesh);
    const kit = kitMaterial("minion-kit");
    /** One instanced mesh of a thing men carry. */
    const mk = (name: string, geo: THREE.BufferGeometry, n: number) => {
      const mesh = new THREE.InstancedMesh(geo, kit, sharedCapacity(n));
      mesh.name = `minion-${name}`;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      return mesh;
    };
    // A pike (local +y up from the butt), a mallet and an axe (+y from the grip to the head), a keg (its axis along x), a musket (+z from the butt), a ramrod out only while he loads.
    this.pike = mk("pike", shapeGeometry(pike()), MAX_PIKES);
    this.hook = mk("boat-hook", shapeGeometry(boatHook()), MAX_PIKES);
    this.mallet = mk("mallet", shapeGeometry(mallet()), MAX_TOOLS);
    this.axe = mk("axe", shapeGeometry(axe()), MAX_TOOLS);
    this.keg = mk("keg", shapeGeometry(keg()), MAX_KIT);
    this.musket = mk("musket", shapeGeometry(musket()), MAX_KIT);
    this.bow = mk("crossbow", shapeGeometry(crossbow()), MAX_KIT);
    this.rod = mk("ramrod", shapeGeometry(ramrod()), MAX_KIT);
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

  /** 5.5: whether a soldier's shot is a quarrel from a crossbow: no flash, and no smoke. */
  quiet(id: number): boolean {
    return hooked(this.teamOf.get(id) ?? 0);
  }

  /** Draw the stump caps and kit once out of sight, so their shaders compile while loading, not at the first severed limb. */
  prime(on: boolean) {
    this.figures.prime(on);
    this.colours.prime(on);
    for (const mesh of [this.stumps, this.hook, this.bow, this.mallet, this.axe, this.keg, this.musket, this.rod]) {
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

  /** A side has something to cheer about. */
  cheer(team: number) {
    this.rig.cheerAt[team ? 1 : 0] = this.rig.time;
  }

  /** How closely men are drawn (the page's quality). */
  setTier(tier: QualityTier) {
    this.figures.tier = tier;
  }

  setGore(g: Gore) {
    this.gore = g;
    this.frozenDirty = true;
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
      this.dresses.delete(id);
      this.hatless.delete(id);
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
    this.hear(f);
    if (this.lastParts.length < np * PART_STRIDE) this.lastParts = new Float32Array(np * PART_STRIDE * 2);
    this.lastParts.set(parts.subarray(0, np * PART_STRIDE));
    this.lastPartCount = np;
  }

  /** What the men on their feet make of the frame's noise: a burst, a ball against stone, a keep or a tower going over. */
  private hear(f: Partial<Pick<FrameData, "events" | "eventCount" | "windX" | "windZ">>) {
    const ev = f.events, rig = this.rig;
    this.colours.windX = f.windX ?? 0;
    this.colours.windZ = f.windZ ?? 0;
    for (let i = 0; ev && i < (f.eventCount ?? 0); i++) {
      const o = i * EVENT_STRIDE, kind = ev[o];
      if (kind === EventKind.Explosion) rig.burst(ev[o + 1], ev[o + 3], 5 + 2.4 * ev[o + 4]);
      else if (kind === EventKind.Impact && ev[o + 4] > 0.3) rig.burst(ev[o + 1], ev[o + 3], 1.5 + 5 * Math.min(1, ev[o + 4]));
      // (Five structures a castle: its keep, then its towers.)
      else if (kind === EventKind.Topple || kind === EventKind.Crush) this.cheer(ev[o + 1] < 5 ? 1 : 0);
    }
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
    }
    holdOwn(X, xo, b.own);
    b.hand = rig.time;
    // His kit falls: the pike, musket, axe or mallet; a sapper's keg unless it went off with him.
    const shows = rig.shows[s];
    const unit = rig.unit[s];
    const vx = rig.svx[s], vz = rig.svz[s];
    if (shows & SHOW_KIT) {
      const kind = unit === PIKEMAN ? DROP_PIKE : unit === MUSKETEER ? DROP_MUSKET : unit === MASON ? DROP_MALLET : DROP_AXE;
      this.drop(kind, b.id, X, xo + XF_KIT, vx, vz);
    }
    if (shows & SHOW_TOOL) this.drop(DROP_AXE, b.id, X, xo + XF_TOOL, vx, vz);
    // His hat (mostly).
    const dress = this.dressOf(b.id, unit);
    if ((dress.mask & HATS || dress.more & CAPS) && hash01(b.id, 33) < 0.72) this.drop(DROP_HAT, b.id, X, xo + BONE.hat * XF_STRIDE, vx, vz);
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
    this.away(d);
    d.on = true;
    d.kind = kind;
    d.owner = owner;
    d.age = 0;
    d.still = 0;
    d.sinkAt = -1;
    d.len = kind === DROP_PIKE ? (hooked(this.teamOf.get(owner) ?? 0) ? HOOK : PIKE) : kind === DROP_MUSKET ? (hooked(this.teamOf.get(owner) ?? 0) ? 0.9 : 1.43) : kind === DROP_AXE ? 0.74 : kind === DROP_MALLET ? 0.42 : kind === DROP_HAT ? 0.26 : 0.46;
    d.r = kind === DROP_KEG ? 0.22 : kind === DROP_MUSKET ? 0.04 : kind === DROP_MALLET ? 0.05 : kind === DROP_HAT ? 0.07 : 0.028;
    _q.set(X[o + 3], X[o + 4], X[o + 5], X[o + 6]);
    if (kind === DROP_MUSKET || kind === DROP_HAT) _d.set(0, 0, 1);
    else if (kind === DROP_KEG) _d.set(1, 0, 0);
    else _d.set(0, 1, 0);
    _d.applyQuaternion(_q);
    // A keg's and a hat's anchor is the middle; the rest hang from one end.
    const k = kind === DROP_KEG || kind === DROP_HAT ? -0.5 : 0;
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
    if (kind === DROP_HAT) {
      // It flies up off his head, turning over.
      A[1] += 0.12;
      B[1] += 0.12;
      A[3] += h2 * 1.6;
      A[4] = 2.2 + h * 1.2;
      A[5] += h * 1.6;
      B[4] = 3.1 + h2 * 1.6;
      this.hats.set(owner, d);
    }
  }

  // --- per rendered frame ---------------------------------------------------------------

  /** Advance the figures, the falling bodies and dropped kit, and draw them (every rendered frame). `inset`: what the impact cam sees, if it is on. */
  step(dt: number, height: (x: number, z: number) => number, camera?: THREE.PerspectiveCamera, inset: InsetPose | null = null) {
    const t0 = performance.now();
    this.dressAnew();
    if (this.frozenDirty) this.drawFrozen();
    this.figures.begin();
    this.colours.begin();
    this.nStump = this.frozenStumps;
    this.nPike = this.nHook = this.nBow = this.nKeg = this.nMusket = this.nRod = this.nMallet = this.nAxe = 0;
    this.look(camera, inset);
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

  /** Where the page looks from: how closely each man is drawn goes by it. */
  private look(camera: THREE.PerspectiveCamera | undefined, inset: InsetPose | null) {
    const E = this.figures.eyes, [a, b] = this.seen;
    E.length = 0;
    if (camera) {
      const p = camera.position;
      camera.getWorldDirection(_d);
      E.push(Object.assign(a, { x: p.x, y: p.y, z: p.z, fx: _d.x, fy: _d.y, fz: _d.z, half: Math.tan((camera.fov * Math.PI) / 360) }));
    }
    if (inset) {
      _d.set(inset.tx - inset.x, inset.ty - inset.y, inset.tz - inset.z).normalize();
      // (A small picture: what is drawn in it is that much smaller.)
      E.push(Object.assign(b, { x: inset.x, y: inset.y, z: inset.z, fx: _d.x, fy: _d.y, fz: _d.z, half: 2 * Math.tan((inset.fov * Math.PI) / 360) }));
    }
  }
  private readonly seen: [Seen, Seen] = [
    { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, half: 1 },
    { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: 1, half: 1 },
  ];

  /** How a man looks (the same for as long as his side's colour is). */
  private dressOf(id: number, unit: number): Dress {
    let d = this.dresses.get(id);
    if (!d) {
      const team = (this.teamOf.get(id) ?? 0) & 1;
      d = dressMan(id, unit, TEAM_RGB[team], newDress(), TEAM_NATION[team]);
      if (this.hatless.has(id)) {
        d.mask &= ~HATS;
        d.more &= ~CAPS;
      }
      this.dresses.set(id, d);
    }
    return d;
  }
  /** Another battle's colours, or other people: everybody is dressed again. */
  private dressAnew() {
    const now = livery();
    if (now === this.dressedIn) return;
    this.rig.measureAll();
    this.figures.wear(wornBy(TEAM_NATION));
    this.dressedIn = now;
    this.dresses.clear();
    this.frozenDirty = true;
  }

  /** The rig's output for one upright figure: his body, and what he carries. */
  figure(s: number, id: number, team: number, unit: number, shows: number, X: Float32Array, o: number) {
    const wears = this.gore && this.soaked.size ? (this.soaked.get(id) ?? 0) : 0;
    if (wears) for (let p = 0; p < NPARTS; p++) _blood[p] = wears * WEARS[p] * (0.45 + 0.55 * hash01(id, 60 + p));
    // (A mason at the stone has his chisel in his other hand.)
    this.figures.add(X, o, this.dressOf(id, unit), 0, wears ? _blood : null, unit === MASON && this.rig.action[s] === WORK ? 1 << FEATURE.chisel : 0);
    if (shows & SHOW_KIT) {
      const k = o + XF_KIT;
      if (unit === PIKEMAN) {
        this.putPike(team, X[k], X[k + 1], X[k + 2], X[k + 3], X[k + 4], X[k + 5], X[k + 6]);
        if (leads(id, unit)) this.fly(team, id, X, k, this.rig.svx[s], this.rig.svz[s]);
      } else if (unit === MUSKETEER) {
        if (hooked(team)) {
          if (this.nBow < MAX_KIT) writeXf(this.bow.instanceMatrix.array as Float32Array, this.nBow++, X, k);
        } else if (this.nMusket < MAX_KIT) writeXf(this.musket.instanceMatrix.array as Float32Array, this.nMusket++, X, k);
      } else if (unit === MASON) {
        if (this.nMallet < MAX_TOOLS) writeXf(this.mallet.instanceMatrix.array as Float32Array, this.nMallet++, X, k);
      } else if (this.nAxe < MAX_TOOLS) writeXf(this.axe.instanceMatrix.array as Float32Array, this.nAxe++, X, k);
    }
    if (shows & SHOW_TOOL && this.nAxe < MAX_TOOLS) writeXf(this.axe.instanceMatrix.array as Float32Array, this.nAxe++, X, o + XF_TOOL);
    if (shows & SHOW_KEG && this.nKeg < MAX_KIT) writeXf(this.keg.instanceMatrix.array as Float32Array, this.nKeg++, X, o + XF_KEG);
    if (shows & SHOW_ROD && this.nRod < MAX_KIT) writeXf(this.rod.instanceMatrix.array as Float32Array, this.nRod++, X, o + XF_ROD);
  }

  /** A pike; the hill people's is a spear, shorter in the shaft and stouter, with a leaf as broad as a hand; the nation of rope's a boat hook. */
  private putPike(team: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number) {
    if (hooked(team)) {
      if (this.nHook < MAX_PIKES) writeMat(this.hook.instanceMatrix.array as Float32Array, this.nHook++, x, y, z, qx, qy, qz, qw, 1, 1, 1);
      return;
    }
    if (this.nPike >= MAX_PIKES) return;
    const spear = TEAM_NATION[team & 1] === "graniteborn", thick = spear ? 1.22 : 1;
    writeMat(this.pike.instanceMatrix.array as Float32Array, this.nPike++, x, y, z, qx, qy, qz, qw, thick, spear ? SPEAR : 1, thick);
  }

  /** The company's colours on the pike at X[k]. */
  private fly(team: number, id: number, X: Float32Array, k: number, vx: number, vz: number) {
    const qx = X[k + 3], qy = X[k + 4], qz = X[k + 5], qw = X[k + 6];
    this.unfurl(team, id, X[k], X[k + 1], X[k + 2], 2 * (qx * qy - qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qw * qx), vx, vz, false);
  }
  private unfurl(team: number, id: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, vx: number, vz: number, down: boolean) {
    const low = LOWER[TEAM_NATION[team & 1] ?? "ashwright"];
    this.colours.add(team, hash01(id, 34), x - dx * low, y - dy * low, z - dz * low, dx, dy, dz, vx, vz, down);
  }

  /** Falling bodies, carried on along their motion between sim frames; for a man just knocked down, eased out of his last pose. */
  private drawBodies() {
    const rig = this.rig;
    const since = Math.min(rig.since, 0.05);
    for (let i = 0; i < this.bodyList.length; i++) {
      const b = this.bodyList[i];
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
        }
        const o = p * XF_STRIDE;
        _body[o] = px;
        _body[o + 1] = py;
        _body[o + 2] = pz;
        _body[o + 3] = qx;
        _body[o + 4] = qy;
        _body[o + 5] = qz;
        _body[o + 6] = qw;
      }
      this.drawBody(b.id, b.own, w);
    }
  }

  /** A fallen or falling body from _body: the man he was, and the stumps where he is broken (with less gore, put together again). `own`, `w`: how he held his hands and feet as he was struck, and how much of it is left. */
  private drawBody(id: number, own: Float32Array | null, w: number) {
    const torn = this.torn.get(id) ?? 0, B = _body, unit = this.unitOf.get(id) ?? 0;
    if (torn && this.gore !== 2) mend(B);
    const wears = this.gore ? (this.soaked.get(id) ?? 0) : 0;
    if (this.gore) {
      for (let p = 0; p < NPARTS; p++) {
        // A dead man wears his own: most round what he lost.
        let blood = (0.3 + 0.35 * hash01(id, 60 + p)) * WEARS[p] + wears * 0.3;
        if (torn && this.gore === 2) for (let j = 0; j < MINION_JOINTS.length; j++) if (torn & (1 << j) && (MINION_JOINTS[j].parent === p || MINION_JOINTS[j].child === p)) blood = Math.max(blood, 0.44 + 0.24 * hash01(id, 80 + j));
        _blood[p] = Math.min(1, blood);
      }
    }
    B[XF_SCALE] = sizeOf(id, unit, TEAM_NATION[(this.teamOf.get(id) ?? 0) & 1]);
    follow(B, 0, this.rig.skeleton, own, w);
    const hat = this.hats.get(id);
    if (hat) hatLies(hat, B, BONE.hat * XF_STRIDE);
    this.figures.add(B, 0, this.dressOf(id, unit), this.gore === 2 ? torn : 0, this.gore ? _blood : null);
    if (!torn || this.gore !== 2) return;
    for (let j = 0; j < MINION_JOINTS.length; j++) {
      if (!(torn & (1 << j))) continue;
      const J = MINION_JOINTS[j];
      for (let side = 0; side < 2; side++) {
        const part = side ? J.child : J.parent, o = part * XF_STRIDE, S = STUMPS[j][side];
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

  /** Write the fallen anew: they come first among the figures and stay as they are. */
  private drawFrozen() {
    this.figures.rewrite();
    this.nStump = 0;
    let settling = false;
    for (const [id, body] of this.frozen) {
      for (let k = 0; k < NPARTS; k++) for (let n = 0; n < 7; n++) _body[k * XF_STRIDE + n] = body[k * PART_STRIDE + 2 + n];
      this.drawBody(id, null, 0);
      if ((this.hats.get(id)?.still ?? 1) < 0.4) settling = true;
    }
    this.figures.keep();
    this.frozenStumps = this.nStump;
    // (Again next time, while a hat of theirs is still rolling.)
    this.frozenDirty = settling;
  }

  /** What was dropped is gone. */
  private away(d: Drop) {
    d.on = false;
    if (d.kind !== DROP_HAT || this.hats.get(d.owner) !== d) return;
    this.hats.delete(d.owner);
    if (!this.teamOf.has(d.owner)) return;
    this.hatless.add(d.owner);
    this.dresses.delete(d.owner);
    if (this.frozen.has(d.owner)) this.frozenDirty = true;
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
        this.away(d);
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
      // (A hat is drawn with its man.)
      if (d.kind === DROP_HAT) continue;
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
      if (d.kind === DROP_PIKE) this.putPike(this.teamOf.get(d.owner) ?? 0, ox, oy, oz, _q.x, _q.y, _q.z, _q.w);
      else {
        const bow = d.kind === DROP_MUSKET && hooked(this.teamOf.get(d.owner) ?? 0), mesh = bow ? this.bow : d.kind === DROP_MUSKET ? this.musket : d.kind === DROP_AXE ? this.axe : d.kind === DROP_MALLET ? this.mallet : this.keg;
        const n = bow ? this.nBow++ : d.kind === DROP_MUSKET ? this.nMusket++ : d.kind === DROP_AXE ? this.nAxe++ : d.kind === DROP_MALLET ? this.nMallet++ : this.nKeg++;
        if (n >= (d.kind === DROP_AXE || d.kind === DROP_MALLET ? MAX_TOOLS : MAX_KIT)) continue;
        writeMat(mesh.instanceMatrix.array as Float32Array, n, ox, oy, oz, _q.x, _q.y, _q.z, _q.w, 1, 1, 1);
      }
      // The colours lie with the pike they were on.
      if (d.kind === DROP_PIKE && leads(d.owner, this.unitOf.get(d.owner) ?? 0)) this.unfurl(this.teamOf.get(d.owner) ?? 0, d.owner, ox, oy + 0.03, oz, dx, dy, dz, 0, 0, Math.abs(dy) < 0.4);
    }
    this.nMusket = Math.min(this.nMusket, MAX_KIT);
    this.nBow = Math.min(this.nBow, MAX_KIT);
    this.nKeg = Math.min(this.nKeg, MAX_KIT);
    this.nAxe = Math.min(this.nAxe, MAX_TOOLS);
    this.nMallet = Math.min(this.nMallet, MAX_TOOLS);
  }

  /** Counts and uploads for every mesh. */
  private flush() {
    this.figures.flush();
    this.colours.flush();
    this.stumps.count = this.nStump;
    markInstances(this.stumps);
    show(this.pike, this.nPike);
    show(this.hook, this.nHook);
    show(this.keg, this.nKeg);
    show(this.musket, this.nMusket);
    show(this.bow, this.nBow);
    show(this.rod, this.nRod);
    show(this.mallet, this.nMallet);
    show(this.axe, this.nAxe);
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
      hatless: [...this.hatless],
      drops,
      nextDrop: this.nextDrop,
      lastParts: this.lastParts.slice(0, this.lastPartCount * PART_STRIDE),
      ducks: this.rig.ducking(),
      cheers: [...this.rig.cheerAt],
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
    for (const id of st.hatless) this.hatless.add(id);
    // The figures' clock goes back too, so a man knocked down after a restore leaves the same pose each time (S4).
    this.rig.time = st.time;
    this.rig.recall(st.ducks, st.cheers);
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
      if (d.kind === DROP_HAT) this.hats.set(d.owner, d);
    }
    this.nextDrop = st.nextDrop;
    this.lastParts = st.lastParts.slice();
    this.lastPartCount = st.lastParts.length / PART_STRIDE;
    this.frozenDirty = true;
  }

  /** Forget the team of every minion (after a reset). */
  clear() {
    this.teamOf.clear();
    this.unitOf.clear();
    this.torn.clear();
    this.soaked.clear();
    this.frozen.clear();
    this.frozenStumps = 0;
    this.frozenDirty = false;
    this.figures.rewrite();
    this.dresses.clear();
    this.hats.clear();
    this.hatless.clear();
    this.lastPartCount = 0;
    this.stumps.count = 0;
    this.pike.count = this.hook.count = 0;
    this.mallet.count = this.axe.count = 0;
    this.keg.count = 0;
    this.musket.count = this.bow.count = 0;
    this.rod.count = 0;
    this.rig.forget();
    for (const b of this.bodies.values()) this.spare.push(b);
    this.bodies.clear();
    this.bodyList.length = 0;
    for (const d of this.drops) d.on = false;
  }

  dispose() {
    this.figures.dispose();
    this.colours.dispose();
    for (const m of [this.pike, this.hook, this.bow, this.stumps, this.mallet, this.axe, this.keg, this.musket, this.rod]) m.geometry.dispose();
    for (const m of [this.stumps, this.pike]) (m.material as THREE.Material).dispose();
  }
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
/** The body being drawn (figurePose.ts's transforms), and the blood on each of its parts. */
const _body = new Float32Array(XF_N);
const _blood = new Float32Array(NPARTS);

/** Where a hat lies, or flies, that has come off a head: the bone it is drawn by, at X[o], from the two ends it falls by. */
function hatLies(d: Drop, X: Float32Array, o: number) {
  const A = d.a, B = d.b;
  _d.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).normalize();
  // It turns over in the air and comes to lie on its brim, a little askew; one in four on its crown.
  const lie = (hash01(d.owner, 35) - 0.5) * 0.7 + (hash01(d.owner, 36) < 0.25 ? Math.PI : 0), e = Math.exp(-d.age * 3.2);
  const roll = lie * (1 - e) + Math.PI * 2 * (hash01(d.owner, 37) < 0.5 ? 1 : -1) * (1 - Math.exp(-d.age * 2.4));
  _b.set(0, 1, 0).addScaledVector(_d, -_d.y);
  if (_b.lengthSq() < 1e-3) _b.set(1, 0, 0).addScaledVector(_d, -_d.x);
  _b.normalize();
  _a.crossVectors(_b, _d);
  // Its own up, rolled about its length.
  _p.copy(_b).multiplyScalar(Math.cos(roll)).addScaledVector(_a, Math.sin(roll));
  _a.crossVectors(_p, _d);
  _q.setFromRotationMatrix(_m.makeBasis(_a, _p, _d));
  const sink = d.sinkAt >= 0 ? 0.1 : 0, up = 0.075 * MAN.headSize;
  X[o] = (A[0] + B[0]) / 2 - _p.x * up;
  X[o + 1] = (A[1] + B[1]) / 2 - _p.y * up - sink;
  X[o + 2] = (A[2] + B[2]) / 2 - _p.z * up;
  X[o + 3] = _q.x;
  X[o + 4] = _q.y;
  X[o + 5] = _q.z;
  X[o + 6] = _q.w;
}
/**
 * The stumps at each joint, on the end nearer the middle of him and on what came off: where in that part's own frame (x, y,
 * z), which way it looks (x, y), and how wide it is (m; a little more than life, so it is seen from a gun).
 */
type Stump = readonly [number, number, number, number, number, number];
const ELBOW: readonly [Stump, Stump] = [[0, -0.156, 0, 0, -1, 0.054], [0, 0.166, 0, 0, 1, 0.054]];
const KNEE: readonly [Stump, Stump] = [[0, -0.236, 0, 0, -1, 0.062], [0, 0.232, 0, 0, 1, 0.056]];
const STUMPS: ReadonlyArray<readonly [Stump, Stump]> = [
  [[0, 0.19, 0, 0, 1, 0.13], [0, -0.25, 0, 0, -1, 0.142]],
  [[0, 0.33, 0, 0, 1, 0.06], [0, -0.138, 0.01, 0, -1, 0.058]],
  [[0.196, 0.18, 0, 0.954, 0.3, 0.078], [0, 0.17, 0, 0, 1, 0.07]],
  ELBOW,
  [[-0.196, 0.18, 0, -0.954, 0.3, 0.078], [0, 0.17, 0, 0, 1, 0.07]],
  ELBOW,
  [[0.1, -0.14, 0, 0, -1, 0.1], [0, 0.222, 0, 0, 1, 0.088]],
  KNEE,
  [[-0.1, -0.14, 0, 0, -1, 0.1], [0, 0.222, 0, 0, 1, 0.088]],
  KNEE,
];
/** How readily each part takes blood: the chest and the arms most. */
const WEARS = [0.7, 1, 0.55, 0.9, 1, 0.9, 1, 0.6, 0.45, 0.6, 0.45];

/** Put a broken body together: from the chest out, every part back where its joint held it, turned as it is. */
function mend(B: Float32Array) {
  for (let j = 0; j < MINION_JOINTS.length; j++) {
    const J = MINION_JOINTS[j];
    // (The waist is the one joint walked from its child: the chest is where a body is.)
    const from = j === 0 ? J.child : J.parent, to = j === 0 ? J.parent : J.child;
    const a = from * XF_STRIDE, b = to * XF_STRIDE;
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
    own: new Float32Array(OWN_N),
  };
}
