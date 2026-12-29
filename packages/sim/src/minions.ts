// Minion bodies: the sandbox's test patrol in front of the target castle and
// the waves of a match (army.ts steers those). Upright, each is one kinematic
// capsule (cheap). A ball, a blast, a falling stone or a blow turns it into a
// ragdoll of eleven jointed capsules, which settles and freezes. The fallen
// stay as frozen bodies (the nav grid walks on them); past BODY_CAP the
// oldest sink into the ground and leave the world. Deterministic: fixed
// creation order, Rng streams, and every decision from + - * / and
// comparisons.

import { BODY_CAP, WOUND } from "@keepfall/content";
import { dcos, dsin, dsqrt, quatY, type Rng } from "@keepfall/core";
import type { Rapier } from "./castleSim";
import { MINION_HEIGHT, MINION_PARTS, MINION_STRIDE, PART_STRIDE } from "./frame";
import type { NavGrid } from "./nav";
import type { Terrain } from "./terrain";

type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;

const WALK = 1.3; // m/s
const CAP_HALF = 0.55;
const CAP_R = 0.3;
const PART_GROUP = 0x0002;
/** Parts belong to group 2 and collide with everything except other parts. */
const PART_GROUPS = (PART_GROUP << 16) | (0xffff & ~PART_GROUP);
const MASS_SCALE = 1000; // part density (kg/m^3): about 70 kg per pikeman

/** Standing pose in minion space (facing +Z, feet at 0): part centres. Left is +X. */
const POSE: Array<[number, number, number]> = [
  [0, 0.95, 0], // pelvis
  [0, 1.25, 0], // torso
  [0, 1.65, 0], // head
  [0.24, 1.3, 0], // upper arm L
  [0.24, 1.02, 0], // lower arm L
  [-0.24, 1.3, 0], // upper arm R
  [-0.24, 1.02, 0], // lower arm R
  [0.1, 0.72, 0], // thigh L
  [0.1, 0.3, 0], // shin L
  [-0.1, 0.72, 0], // thigh R
  [-0.1, 0.3, 0], // shin R
];
/** Joints: [parent, child, joint point in minion space, revolute (knee/elbow)]. A wound is a set of these broken (a bit for each, in this order). */
const JOINTS: Array<[number, number, [number, number, number], boolean]> = [
  [0, 1, [0, 1.08, 0], false],
  [1, 2, [0, 1.52, 0], false],
  [1, 3, [0.24, 1.45, 0], false],
  [3, 4, [0.24, 1.16, 0], true],
  [1, 5, [-0.24, 1.45, 0], false],
  [5, 6, [-0.24, 1.16, 0], true],
  [0, 7, [0.1, 0.92, 0], false],
  [7, 8, [0.1, 0.51, 0], true],
  [0, 9, [-0.1, 0.92, 0], false],
  [9, 10, [-0.1, 0.51, 0], true],
];

/** The body's joints, in the order of a wound's bits (Minion.torn, EventKind.Torn). */
export const enum Joint {
  Waist = 0,
  Neck = 1,
  ShoulderL = 2,
  ElbowL = 3,
  ShoulderR = 4,
  ElbowR = 5,
  HipL = 6,
  KneeL = 7,
  HipR = 8,
  KneeR = 9,
}
/** The same for the page: which two parts each joint holds (MINION_PARTS), and where it is on a man standing with his feet at 0. */
export const MINION_JOINTS: ReadonlyArray<{ parent: number; child: number; at: readonly [number, number, number] }> = JOINTS.map(([parent, child, at]) => ({ parent, child, at }));
/** Where each part is on a man standing with his feet at 0. */
export const MINION_POSE: ReadonlyArray<readonly [number, number, number]> = POSE;
const PELVIS = 0, TORSO = 1;
/** The joint a part hangs by (the pelvis hangs by none: the waist stands for it). */
const HANGS: readonly number[] = [Joint.Waist, Joint.Waist, Joint.Neck, Joint.ShoulderL, Joint.ElbowL, Joint.ShoulderR, Joint.ElbowR, Joint.HipL, Joint.KneeL, Joint.HipR, Joint.KneeR];
const ALL_JOINTS = (1 << JOINTS.length) - 1;

/** A whole number from a man and a number, the same every time (no draw from any stream). */
function mix(id: number, n: number): number {
  let h = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(n + 7, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35);
  return (h ^ (h >>> 13)) >>> 0;
}

/** Which parts still hang together with a part once these joints are broken (a bit for each part). */
export function partsWith(part: number, torn: number): number {
  let got = 1 << part;
  for (let grew = true; grew; ) {
    grew = false;
    for (let j = 0; j < JOINTS.length; j++) {
      if (torn & (1 << j)) continue;
      const a = 1 << JOINTS[j][0], b = 1 << JOINTS[j][1];
      if ((got & a) !== 0 !== ((got & b) !== 0)) {
        got |= a | b;
        grew = true;
      }
    }
  }
  return got;
}

export const enum MinionState {
  Upright = 0,
  Ragdoll = 1,
  Frozen = 2,
  /** A frozen body past the cap, going down into the ground. */
  Sinking = 3,
  /** Its bodies have left the world. */
  Gone = 4,
}

/** Ticks a body takes to sink out of sight, and how far it goes down each tick. */
const SINK_TICKS = 90;
const SINK_STEP = 0.02;
/**
 * Army bodies settle sooner than the patrol's (many fall in a match): damped
 * harder after DAMP_AFTER ticks down, and frozen once nearly still after
 * LATE_AFTER ticks, so a burst's victims stop costing physics within seconds.
 */
const DAMP_AFTER = 180;
const LATE_AFTER = 480;
const LATE_SPEED2 = 1.0;
const LATE_REST = 10;

export interface Minion {
  id: number;
  team: number;
  state: MinionState;
  x: number;
  z: number;
  yaw: number;
  phase: number;
  /** Patrol between two points. */
  ax: number;
  az: number;
  bx: number;
  bz: number;
  toB: boolean;
  capsule: Body | null;
  parts: Body[];
  rest: number;
  /** Tick it fell, for scoring. */
  fellAt: number;
  /** M3: what knocked it down (Cause), the shot that did (-1: none) and the stone that fell on it (-1: none). */
  downCause?: number;
  downShot?: number;
  downStone?: number;
  /** Height of the floor it stands on (feet). */
  y: number;
  /** Army minions: the wave it marched with (-1 for the patrol), its route (index into ROUTE_NAMES) and marching speed (m/s). */
  wave: number;
  route: number;
  speed: number;
  /** Velocity over the last tick (m/s): carried into a fall, and used to lead shots. */
  vx: number;
  vz: number;
  /** The enemy it is fighting or closing on (-1: none), ticks to its next blow, and the tick until which it ignores far enemies. */
  target: number;
  cool: number;
  calmUntil: number;
  /** What it is doing (army.ts Action) and ticks since its last blow began, for the renderer. */
  action: number;
  act: number;
  /** Ticks spent sinking. */
  sunk: number;
  /** Phase 5: the joints of his body that are broken (a bit each, Joint). */
  torn: number;
  /** What it is (content's Unit: pikeman, mason, ladder crew) and its part in the army (Role). */
  unit: number;
  role: number;
  /** A step of whatever it is doing for its role (masons: Works; climbers: Ladders), a point it is making for, and a number that step needs (a ladder, metres climbed). */
  task: number;
  tx: number;
  tz: number;
  aux: number;
  /** Which castle it belongs to inside (garrison, masons) and its post or place in its crew. */
  home: number;
  post: number;
  /** Metres along the step of a climb it is on (ladders.ts). */
  climb: number;
}

/** A minion's part in the army (Minion.role). */
export const enum Role {
  /** Marches with its wave on the enemy (the default). */
  March = 0,
  /** Stays in its own courtyard and fights whoever gets in. */
  Garrison = 1,
  /** A wave mustered inside a courtyard under attack: defends it until it is clear, then marches. */
  Defend = 2,
  /** One of a castle's masons (works.ts). */
  Mason = 3,
  /** One of two men of a wave who relay a blown bridge deck (gangs.ts). */
  Gang = 4,
  /** One of a castle's powder boys (carriers.ts). */
  Carrier = 5,
  /** 3.6: one of the household at a station of its own (a gun's crew, the bell ringer, the signaller, the spotter) or walking out to one (household.ts). */
  Crew = 6,
  /** 5.2: told off from his company for the gun on a hill (hills.ts; aux: whose hill, post: his seat). */
  Hill = 7,
}

/** A castle's worker (a mason, a powder boy, 3.6: a gun's crew or a keeper): never counted among its fighting men, never fights, never chased. */
export function isWorker(m: { role: number }): boolean {
  return m.role === Role.Mason || m.role === Role.Carrier || m.role === Role.Crew;
}

/** What knocked a minion down (M3: bounties and trick shots). */
export const enum Cause {
  Unknown = 0,
  /** A ball (a shot's): Knock.shot says which. */
  Ball = 1,
  /** A powder burst (a shell's, or a keg's): Knock.shot says whose shell, if any. */
  Burst = 2,
  /** Masonry falling on it: Knock.stone says which piece. */
  Masonry = 3,
  /** A blow in a fight. */
  Blow = 4,
  /** Its floor went from under it. */
  Fall = 5,
  /** A musket ball. */
  Musket = 6,
  /** 3.7: something burning. */
  Fire = 7,
}

export interface Knock {
  minion: number;
  /** Velocity change for the whole body, plus extra for the part nearest the point. */
  vx: number;
  vy: number;
  vz: number;
  px: number;
  py: number;
  pz: number;
  extra: number;
  /** M3: what did it, the shot (its id) and the falling stone, if any. */
  cause?: number;
  shot?: number;
  stone?: number;
  /** Phase 5: what may take a part of him off. */
  wound?: Wound;
}

/** A ball through him (its own velocity, mass and radius), a chain at a height, or a burst (1 beside it, 0 at the end of its reach). */
export type Wound = { by: "ball"; vx: number; vy: number; vz: number; mass: number; radius: number } | { by: "chain"; y: number } | { by: "burst"; near: number };

export class Minions {
  list: Minion[] = [];
  /** Capsule collider handle -> minion id. */
  private byHandle = new Map<number, number>();
  /** Part collider handle -> minion id. */
  private partHandle = new Map<number, number>();
  /** Every minion that has fallen, in the order they fell: the oldest frozen ones sink first once there are too many bodies. */
  private fallen: number[] = [];
  private fallenHead = 0;
  /** Bodies on the field (ragdolls and frozen), and how many may stay before the oldest sink. */
  bodies = 0;
  cap = BODY_CAP;
  /** Minions that froze, and that left the world, since the last collect (ids). */
  private settledSince: number[] = [];
  private goneSince: number[] = [];
  private sinking: number[] = [];
  /** Where frozen bodies are registered as floor, once the world has a nav grid. */
  nav: NavGrid | null = null;
  /** M3: when set, every knockdown is listed in `downs` as [minion, cause, shot, stone], for the match to pay for. */
  recordDowns = false;
  downs: number[] = [];
  /** Page events only (not state): every knockdown as [minion, cause, shot, speed], drained by the world into Down events. */
  downLog: number[] = [];
  /** Page events only (not state): every wound as [minion, joints broken by it (bits), the blow along x, along z (m/s)], drained into Torn events. */
  tornLog: number[] = [];
  /** The joints of each falling body, for as long as it has any (by minion id, in the order of JOINTS; null: broken). */
  private joints = new Map<number, Array<ReturnType<World["createImpulseJoint"]> | null>>();

  constructor(private R: Rapier, private world: World, private terrain: Terrain) {}

  /** A patrol of pikemen in front of the target castle. */
  spawnPatrol(rng: Rng, count: number, team = 0) {
    for (let k = 0; k < count; k++) {
      const row = k % 3;
      const z = -24 - row * 6 + rng.range(-1, 1);
      const span = 10 + rng.range(0, 6);
      const cx = rng.range(-8, 8);
      const ax = cx - span, bx = cx + span;
      const x = rng.range(ax, bx);
      this.spawn(team, x, z, ax, z, bx, z, rng.next() < 0.5);
    }
  }

  spawn(team: number, x: number, z: number, ax: number, az: number, bx: number, bz: number, toB: boolean): Minion {
    const R = this.R;
    const y = this.terrain.heightAt(x, z);
    const body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, y + CAP_HALF + CAP_R, z));
    const col = this.world.createCollider(
      R.ColliderDesc.capsule(CAP_HALF, CAP_R).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS),
      body,
    );
    const m: Minion = {
      id: this.list.length, team, state: MinionState.Upright, x, z, yaw: 0, phase: 0, ax, az, bx, bz, toB, capsule: body, parts: [], rest: 0, fellAt: -1, torn: 0,
      y, wave: -1, route: 1, speed: WALK, vx: 0, vz: 0, target: -1, cool: 0, calmUntil: 0, action: 0, act: 0, sunk: 0,
      unit: 0, role: Role.March, task: 0, tx: x, tz: z, aux: -1, home: -1, post: -1, climb: 0,
    };
    this.byHandle.set(col.handle, m.id);
    this.list.push(m);
    return m;
  }

  /** Minion id for a capsule or part collider, or undefined. */
  of(handle: number): number | undefined {
    return this.byHandle.get(handle) ?? this.partHandle.get(handle);
  }

  /** Walk the patrol's upright minions (before the physics step); army.ts walks the waves. */
  walk(tick: number) {
    for (const m of this.list) {
      if (m.state !== MinionState.Upright || !m.capsule || m.wave >= 0) continue;
      const tx = m.toB ? m.bx : m.ax, tz = m.toB ? m.bz : m.az;
      const dx = tx - m.x, dz = tz - m.z;
      const d = dsqrt(dx * dx + dz * dz);
      if (d < 0.2) {
        m.toB = !m.toB;
        continue;
      }
      const step = WALK / 60;
      m.x += (dx / d) * step;
      m.z += (dz / d) * step;
      // Face the way it walks: yaw from the direction, by quadrant (no atan2).
      m.yaw = yawOf(dx / d, dz / d);
      m.phase = (m.phase + step / 1.4) % 1;
      const y = this.terrain.heightAt(m.x, m.z);
      m.y = y;
      m.capsule.setNextKinematicTranslation({ x: m.x, y: y + CAP_HALF + CAP_R, z: m.z });
      const q = quatY(m.yaw);
      m.capsule.setNextKinematicRotation({ x: q[0], y: q[1], z: q[2], w: q[3] });
      void tick;
    }
  }

  /** Move an upright minion's capsule to where it now stands (army minions, before the physics step). */
  place(m: Minion) {
    if (!m.capsule) return;
    m.capsule.setNextKinematicTranslation({ x: m.x, y: m.y + CAP_HALF + CAP_R, z: m.z });
    const q = quatY(m.yaw);
    m.capsule.setNextKinematicRotation({ x: q[0], y: q[1], z: q[2], w: q[3] });
  }

  /**
   * 3.6: put an upright minion's capsule where it now stands at once, with no motion (a man hoisted to his post on a wall,
   * or climbing down from it). A kinematic move over metres in one step sweeps the capsule at hundreds of m/s and flings
   * any loose stone in its way into the masonry (towers and keeps came down early in the first household matches).
   */
  teleport(m: Minion) {
    if (!m.capsule) return;
    const t = { x: m.x, y: m.y + CAP_HALF + CAP_R, z: m.z };
    const q = quatY(m.yaw);
    const r = { x: q[0], y: q[1], z: q[2], w: q[3] };
    m.capsule.setTranslation(t, false);
    m.capsule.setRotation(r, false);
    m.capsule.setNextKinematicTranslation(t);
    m.capsule.setNextKinematicRotation(r);
  }

  /**
   * 3.6: an upright minion's capsule still reports what touches it (a stone, a ball) but pushes on nothing: the household,
   * which keeps clear of slow stone (HOUSEHOLD.stone), would otherwise stand in the rubble as immovable posts that loose
   * stones are pinned against, breaking the masonry beside them (a keep's foot broke by the mortar pit's men). 5.9: and so
   * for whoever holds his own courtyard, until he marches out of it (`on` false: he pushes again).
   */
  yielding(m: Minion, on = true) {
    m.capsule?.collider(0).setSolverGroups(on ? 0 : 0xffffffff);
  }

  /** Turn an upright minion into a ragdoll and push it. */
  knock(k: Knock, tick: number) {
    const m = this.list[k.minion];
    if (!m || m.state === MinionState.Sinking || m.state === MinionState.Gone) return;
    if (m.state === MinionState.Frozen) this.thaw(m);
    let fresh = false;
    if (m.state === MinionState.Upright) {
      // M3: what knocked it down, for bounties and trick shots.
      m.downCause = k.cause ?? Cause.Unknown;
      m.downShot = k.shot ?? -1;
      m.downStone = k.stone ?? -1;
      if (this.recordDowns) this.downs.push(m.id, m.downCause, m.downShot, m.downStone);
      this.toRagdoll(m, tick);
      fresh = true;
    }
    // Push every part, and the part nearest the hit point extra.
    let best = 0, bestD = 1e9;
    for (let i = 0; i < m.parts.length; i++) {
      const p = m.parts[i].translation();
      const d = (p.x - k.px) * (p.x - k.px) + (p.y - k.py) * (p.y - k.py) + (p.z - k.pz) * (p.z - k.pz);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const cut = k.wound ? this.wound(m, k, k.wound, best) : -1;
    if (cut < 0) {
      for (let i = 0; i < m.parts.length; i++) {
        const b = m.parts[i];
        const s = i === best ? 1 + k.extra : 1;
        const v = b.linvel();
        b.setLinvel({ x: v.x + k.vx * s, y: v.y + k.vy * s, z: v.z + k.vz * s }, true);
      }
    } else if (cut > 0) this.tornLog.push(m.id, cut, k.vx, k.vz);
    if (fresh) {
      let top2 = 0;
      for (const b of m.parts) {
        const v = b.linvel();
        const s2 = v.x * v.x + v.y * v.y + v.z * v.z;
        if (s2 > top2) top2 = s2;
      }
      this.downLog.push(m.id, m.downCause ?? Cause.Unknown, m.downShot ?? -1, dsqrt(top2));
    }
  }

  /**
   * Phase 5: what a blow takes off him: his joints are broken and every part gets its own share of the blow. The joints broken
   * now (bits; 0: he had none of them left), or -1 when this blow takes nothing off (he is then pushed whole).
   */
  private wound(m: Minion, k: Knock, w: Wound, best: number): number {
    const W = WOUND;
    let cut = 0;
    if (w.by === "ball") {
      const B = W.ball, speed = dsqrt(w.vx * w.vx + w.vy * w.vy + w.vz * w.vz);
      if (speed < B.speed || w.mass < B.mass) return -1;
      const great = w.radius >= B.great;
      if (great) cut = ALL_JOINTS;
      else {
        cut = 1 << HANGS[best];
        // The other leg stands close beside the one it struck.
        const other = best >= 9 ? best - 2 : best >= 7 ? best + 2 : -1;
        if (other >= 0) {
          const p = m.parts[other].translation();
          if ((p.x - k.px) * (p.x - k.px) + (p.y - k.py) * (p.y - k.py) + (p.z - k.pz) * (p.z - k.pz) < (w.radius + B.both) * (w.radius + B.both)) cut |= 1 << HANGS[other];
        }
        // Through the middle of him it takes the nearer arm as well.
        if (best <= TORSO) {
          const l = m.parts[3].translation(), r = m.parts[5].translation();
          const dl = (l.x - k.px) * (l.x - k.px) + (l.z - k.pz) * (l.z - k.pz), dr = (r.x - k.px) * (r.x - k.px) + (r.z - k.pz) * (r.z - k.pz);
          cut |= 1 << (dl <= dr ? Joint.ShoulderL : Joint.ShoulderR);
        }
      }
      cut = this.tear(m, cut);
      const body = partsWith(TORSO, m.torn), trunk = body | partsWith(PELVIS, m.torn);
      const ux = w.vx / speed, uy = w.vy / speed, uz = w.vz / speed;
      const least = (a: number, b: number) => (a < b ? a : b);
      for (let i = 0; i < m.parts.length; i++) {
        const bit = 1 << i, b = m.parts[i], v = b.linvel(), h = mix(m.id, i);
        // Which piece of him this part is on: a limb or his head that came off, his upper half when it went through the middle, the rest.
        const took = great || !(trunk & bit);
        const s = took ? least(speed * B.carry, B.most) * (0.7 + (h % 7) * 0.05) : best <= TORSO && (body & bit) !== 0 ? least(speed * B.middle, B.half) : least(speed * B.shove, B.push);
        const up = B.lift * (took ? 1.6 : 1), side = took ? ((h >>> 5) % 9 - 4) * 0.5 : 0;
        // It brings each piece up to that speed and no further: a ball is on him for several steps together.
        const has = v.x * ux + v.z * uz, more = has < s ? s - has : 0, new_ = more / s;
        const rise = v.y < up ? up - (v.y > 0 ? v.y : 0) : 0;
        b.setLinvel({ x: v.x + ux * more - uz * side * new_, y: v.y + uy * more * 0.5 + rise, z: v.z + uz * more + ux * side * new_ }, true);
      }
      return cut;
    }
    if (w.by === "chain") {
      const C = W.chain, h = w.y - (m.wave >= 0 ? m.y : this.terrain.heightAt(m.x, m.z));
      let near = 0;
      for (let j = 0; j < JOINTS.length; j++) {
        const d = JOINTS[j][2][1] - h, e = JOINTS[near][2][1] - h;
        if (d <= C.near && d >= -C.near) cut |= 1 << j;
        if ((d < 0 ? -d : d) < (e < 0 ? -e : e)) near = j;
      }
      cut = this.tear(m, cut || 1 << near);
      for (let i = 0; i < m.parts.length; i++) {
        const b = m.parts[i], v = b.linvel(), s = POSE[i][1] >= h ? C.over : C.under;
        b.setLinvel({ x: v.x + k.vx * s, y: v.y + k.vy * s, z: v.z + k.vz * s }, true);
      }
      return cut;
    }
    const X = W.burst;
    if (w.near < X.within) return -1;
    const n = 1 + Math.floor(((w.near - X.within) / (1 - X.within)) * (X.most - 0.001));
    const from = mix(m.id, 31) % JOINTS.length;
    for (let i = 0; i < n; i++) cut |= 1 << ((from + i * 3) % JOINTS.length);
    cut = this.tear(m, cut);
    for (let i = 0; i < m.parts.length; i++) {
      // Each piece goes its own way: the one it hangs from is named by its lowest part.
      const piece = partsWith(i, m.torn);
      let low = 0;
      while (!(piece & (1 << low))) low++;
      const h = mix(m.id, 40 + low), b = m.parts[i], v = b.linvel();
      const sx = ((h % 17) / 8 - 1) * X.spread, sy = (((h >>> 6) % 9) / 8) * X.spread, sz = (((h >>> 11) % 17) / 8 - 1) * X.spread;
      b.setLinvel({ x: v.x + k.vx + sx, y: v.y + k.vy + sy, z: v.z + k.vz + sz }, true);
    }
    return cut;
  }

  /** Break these joints of a falling body, those that still hold: which they were. */
  private tear(m: Minion, bits: number): number {
    const js = this.joints.get(m.id);
    let cut = 0;
    if (!js) return 0;
    for (let j = 0; j < js.length; j++) {
      const joint = js[j];
      if (!(bits & (1 << j)) || !joint) continue;
      this.world.removeImpulseJoint(joint, true);
      js[j] = null;
      cut |= 1 << j;
    }
    m.torn |= cut;
    return cut;
  }

  private toRagdoll(m: Minion, tick: number) {
    const R = this.R;
    if (m.capsule) {
      this.world.removeRigidBody(m.capsule);
      m.capsule = null;
    }
    m.state = MinionState.Ragdoll;
    m.fellAt = tick;
    m.target = -1;
    this.fallen.push(m.id);
    this.bodies++;
    const army = m.wave >= 0;
    const y0 = army ? m.y : this.terrain.heightAt(m.x, m.z);
    const s = dsin(m.yaw), c = dcos(m.yaw);
    const q = quatY(m.yaw);
    const rot = { x: q[0], y: q[1], z: q[2], w: q[3] };
    // Minion space to world: rotate (x, z) by yaw. Facing +Z at yaw 0, so x' = x cos + z sin, z' = -x sin + z cos.
    const toWorld = (p: [number, number, number]) => ({ x: m.x + p[0] * c + p[2] * s, y: y0 + p[1], z: m.z - p[0] * s + p[2] * c });
    // Walking speed carries into the fall.
    let vx: number, vz: number;
    if (army) {
      vx = m.vx;
      vz = m.vz;
    } else {
      const tx = m.toB ? m.bx : m.ax, tz = m.toB ? m.bz : m.az;
      const dx = tx - m.x, dz = tz - m.z;
      const d = dsqrt(dx * dx + dz * dz) + 1e-6;
      vx = (dx / d) * WALK;
      vz = (dz / d) * WALK;
    }
    for (let i = 0; i < POSE.length; i++) {
      const w = toWorld(POSE[i]);
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic().setTranslation(w.x, w.y, w.z).setRotation(rot).setLinvel(vx, 0, vz).setLinearDamping(0.05).setAngularDamping(0.6),
      );
      const shape = MINION_PARTS[i];
      const cd = shape.half > 0 ? R.ColliderDesc.capsule(shape.half, shape.radius) : R.ColliderDesc.ball(shape.radius);
      const col = this.world.createCollider(cd.setDensity(MASS_SCALE).setFriction(0.8).setCollisionGroups(PART_GROUPS), body);
      this.partHandle.set(col.handle, m.id);
      m.parts.push(body);
    }
    const js: Array<ReturnType<World["createImpulseJoint"]> | null> = [];
    this.joints.set(m.id, js);
    for (const [a, b, p, hinge] of JOINTS) {
      const pa = POSE[a], pb = POSE[b];
      const a1 = { x: p[0] - pa[0], y: p[1] - pa[1], z: p[2] - pa[2] };
      const a2 = { x: p[0] - pb[0], y: p[1] - pb[1], z: p[2] - pb[2] };
      const data = hinge ? R.JointData.revolute(a1, a2, { x: 1, y: 0, z: 0 }) : R.JointData.spherical(a1, a2);
      js.push(this.world.createImpulseJoint(data, m.parts[a], m.parts[b], true));
    }
  }

  private thaw(m: Minion) {
    this.nav?.removeBody(m.id);
    for (const b of m.parts) {
      b.setBodyType(this.R.RigidBodyType.Dynamic, true);
      b.wakeUp();
    }
    m.state = MinionState.Ragdoll;
    m.rest = 0;
  }

  /** After the physics step: freeze ragdolls that have settled. */
  settle(tick = 0) {
    for (const m of this.list) {
      if (m.state !== MinionState.Ragdoll) continue;
      const age = m.wave >= 0 ? tick - m.fellAt : 0;
      if (age === DAMP_AFTER) {
        for (const b of m.parts) {
          b.setLinearDamping(0.5);
          b.setAngularDamping(2);
        }
      }
      const late = age > LATE_AFTER;
      const still = late ? LATE_SPEED2 : 0.04;
      let asleep = true;
      for (const b of m.parts) {
        const v = b.linvel();
        if (v.x * v.x + v.y * v.y + v.z * v.z > still) {
          asleep = false;
          break;
        }
      }
      if (!asleep) {
        m.rest = 0;
        continue;
      }
      if (++m.rest >= (late ? LATE_REST : 60)) {
        for (const b of m.parts) b.setBodyType(this.R.RigidBodyType.Fixed, false);
        m.state = MinionState.Frozen;
        this.settledSince.push(m.id);
        this.registerBody(m);
      }
    }
    this.sink();
  }

  /** A frozen body raises the floor where it lies (its parts' bounds; what came off him and lies elsewhere raises nothing). */
  private registerBody(m: Minion) {
    if (!this.nav) return;
    const own = m.torn ? partsWith(TORSO, m.torn) : -1;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < m.parts.length; i++) {
      if (!(own & (1 << i))) continue;
      const t = m.parts[i].translation();
      const e = MINION_PARTS[i].half + MINION_PARTS[i].radius;
      const r = MINION_PARTS[i].radius;
      if (t.x - e < x0) x0 = t.x - e;
      if (t.x + e > x1) x1 = t.x + e;
      if (t.z - e < z0) z0 = t.z - e;
      if (t.z + e > z1) z1 = t.z + e;
      if (t.y - r < y0) y0 = t.y - r;
      if (t.y + r > y1) y1 = t.y + r;
    }
    this.nav.addBody(m.id, x0, y0, z0, x1, y1, z1);
  }

  /** Past the cap, the oldest frozen body sinks into the ground; sinking ones go down and then leave the world. */
  private sink() {
    if (this.bodies > this.cap) {
      for (let k = this.fallenHead; k < this.fallen.length; k++) {
        const m = this.list[this.fallen[k]];
        if (m.state !== MinionState.Frozen) continue;
        m.state = MinionState.Sinking;
        m.sunk = 0;
        this.bodies--;
        this.nav?.removeBody(m.id);
        this.sinking.push(m.id);
        break;
      }
      // The front of the queue holds only bodies on their way out: skip them from now on.
      while (this.fallenHead < this.fallen.length && this.list[this.fallen[this.fallenHead]].state >= MinionState.Sinking) this.fallenHead++;
    }
    if (!this.sinking.length) return;
    const still: number[] = [];
    for (const id of this.sinking) {
      const m = this.list[id];
      if (++m.sunk >= SINK_TICKS) {
        for (const b of m.parts) this.world.removeRigidBody(b);
        m.parts = [];
        this.joints.delete(m.id);
        m.state = MinionState.Gone;
        this.goneSince.push(m.id);
        continue;
      }
      for (const body of m.parts) {
        const t = body.translation();
        body.setTranslation({ x: t.x, y: t.y - SINK_STEP, z: t.z }, false);
      }
      still.push(id);
    }
    this.sinking = still;
  }

  /** Minions whose body is within `radius` of a point (fixed order). */
  near(x: number, y: number, z: number, radius: number): Array<{ id: number; d: number; cx: number; cy: number; cz: number }> {
    const out: Array<{ id: number; d: number; cx: number; cy: number; cz: number }> = [];
    const r2 = radius * radius;
    for (const m of this.list) {
      let cx: number, cy: number, cz: number;
      if (m.state >= MinionState.Sinking) continue;
      if (m.state === MinionState.Upright) {
        cx = m.x;
        cy = (m.wave >= 0 ? m.y : this.terrain.heightAt(m.x, m.z)) + MINION_HEIGHT / 2;
        cz = m.z;
      } else {
        const p = m.parts[1].translation();
        cx = p.x;
        cy = p.y;
        cz = p.z;
      }
      const d2 = (cx - x) * (cx - x) + (cy - y) * (cy - y) + (cz - z) * (cz - z);
      if (d2 <= r2) out.push({ id: m.id, d: dsqrt(d2), cx, cy, cz });
    }
    return out;
  }

  collectUpright(out: Float32Array): number {
    let n = 0;
    for (const m of this.list) {
      if (m.state !== MinionState.Upright || (n + 1) * MINION_STRIDE > out.length) continue;
      const o = n * MINION_STRIDE;
      out[o] = m.id;
      out[o + 1] = m.x;
      out[o + 2] = m.wave >= 0 ? m.y : this.terrain.heightAt(m.x, m.z);
      out[o + 3] = m.z;
      out[o + 4] = m.yaw;
      out[o + 5] = m.phase;
      out[o + 6] = m.team;
      out[o + 7] = m.action;
      out[o + 8] = m.act;
      out[o + 9] = m.unit;
      n++;
    }
    return n;
  }

  /**
   * Masons carry a fallen body out of the way: it sinks into the ground and
   * leaves the world, as the oldest do past the cap. Only frozen bodies.
   */
  bury(id: number): boolean {
    const m = this.list[id];
    if (!m || m.state !== MinionState.Frozen) return false;
    m.state = MinionState.Sinking;
    m.sunk = 0;
    this.bodies--;
    this.nav?.removeBody(m.id);
    this.sinking.push(m.id);
    return true;
  }

  /** Parts of every moving body (ragdolls, and frozen bodies sinking): [minionId, part, x, y, z, qx, qy, qz, qw]. Returns the count. */
  collectParts(out: Float32Array): number {
    let n = 0;
    for (const m of this.list) {
      if (m.state !== MinionState.Ragdoll && m.state !== MinionState.Sinking) continue;
      n = this.writeParts(m, out, n);
      if (n < 0) return -n - 1;
    }
    return n;
  }

  /**
   * Parts of bodies that froze since the last call, once each (the renderer
   * keeps them until they move again or leave). Bodies that do not fit wait
   * for the next call. Returns the count.
   */
  collectSettled(out: Float32Array): number {
    let n = 0;
    let k = 0;
    for (; k < this.settledSince.length; k++) {
      const m = this.list[this.settledSince[k]];
      if (m.state !== MinionState.Frozen) continue;
      if ((n + m.parts.length) * PART_STRIDE > out.length) break;
      n = this.writeParts(m, out, n);
    }
    this.settledSince.splice(0, k);
    return n;
  }

  /** Ids of minions whose bodies left the world since the last call. */
  collectGone(): number[] {
    const out = this.goneSince;
    this.goneSince = [];
    return out;
  }

  /** Write a body's parts from slot n; returns the next slot, or -(n + 1) when out is full. */
  private writeParts(m: Minion, out: Float32Array, n: number): number {
    for (let i = 0; i < m.parts.length; i++) {
      if ((n + 1) * PART_STRIDE > out.length) return -n - 1;
      const t = m.parts[i].translation();
      const r = m.parts[i].rotation();
      const o = n * PART_STRIDE;
      out[o] = m.id;
      out[o + 1] = i;
      out[o + 2] = t.x;
      out[o + 3] = t.y;
      out[o + 4] = t.z;
      out[o + 5] = r.x;
      out[o + 6] = r.y;
      out[o + 7] = r.z;
      out[o + 8] = r.w;
      n++;
    }
    return n;
  }

  /** Positions of every body, for the state hash. */
  hashInto(out: number[]) {
    for (const m of this.list) {
      out.push(m.state, m.x, m.z, m.yaw, m.torn);
      if (m.wave >= 0) out.push(m.y, m.target, m.cool, m.action, m.speed, m.vx, m.vz, m.unit, m.role, m.task, m.tx, m.tz, m.aux, m.post, m.climb);
      for (const b of m.parts) {
        const t = b.translation();
        const r = b.rotation();
        out.push(t.x, t.y, t.z, r.x, r.y, r.z, r.w);
      }
    }
  }
}

/** Yaw (0 = +Z, positive towards +X) of a unit direction (dx, dz), without atan2. */
export function yawOf(dx: number, dz: number): number {
  const a = asin(dx < -1 ? -1 : dx > 1 ? 1 : dx);
  if (dz >= 0) return a;
  return dx >= 0 ? 3.141592653589793 - a : -3.141592653589793 - a;
}

/** asin by bisection on dsin over [-pi/2, pi/2] (monotonic there). */
function asin(v: number): number {
  let lo = -1.5707963267948966, hi = 1.5707963267948966;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (dsin(mid) < v) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
