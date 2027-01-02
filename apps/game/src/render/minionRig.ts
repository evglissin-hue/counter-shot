// Procedural animation for upright minions (render only: nothing here feeds
// the sim, so it may use Math.sin and friends freely).
//
// The sim sends each upright minion once a frame: where it stands, its yaw,
// its walk phase, its action and `act` (ticks since its last blow, stroke or
// shot). The rig keeps a small record per figure and derives the rest:
// speed, turn rate and acceleration from positions and yaw between frames,
// its own gait (stride and cadence follow the real speed, a foot on the
// ground stays where it is put, and men who march fall loosely into step),
// how long it has been doing what it does, when an enemy's blow comes at it
// (a parry) and when something bursts near it (he ducks, and looks round).
// Each render frame it extrapolates the figure a little past the last frame
// (smooth on fast screens and in slow motion), builds a pose in the figure's
// own space (figurePose.ts: x left, y up, z forward), blends from the last
// pose for a few tenths of a second when the figure changes what it does,
// and has the skeleton write one transform per bone and per piece of kit.
//
// Pure maths and typed arrays, allocation free per frame, testable in Node.

import { haulHands, HAUL_TICKS } from "./powderLogic";
import { FIRE, type NationName } from "@keepfall/content";
import { BONE, MAN } from "./figureShapes";
import {
  KM_BACK,
  KM_BELT,
  KM_FREE,
  KM_HAND,
  KM_HAND_BACK,
  KM_NONE,
  POSE_N,
  P_ANK_L,
  P_ANK_R,
  P_CHE_A,
  P_CURL_L,
  P_CURL_R,
  P_FOOT_L,
  P_FOOT_R,
  P_GRIP_L,
  P_GRIP_R,
  P_HAND_L,
  P_HAND_R,
  P_HEAD_A,
  P_KEG,
  P_KEG_A,
  P_KEG_ON,
  P_KIT,
  P_KIT_D,
  P_KIT_M,
  P_KIT_T,
  P_PEL,
  P_PEL_A,
  P_POLE_L,
  P_POLE_R,
  P_ROD,
  P_ROD_D,
  P_ROD_ON,
  P_SCALE,
  P_SHRUG_L,
  P_SHRUG_R,
  P_SKIRT,
  P_TOR_A,
  Skeleton,
  XF_KEG,
  XF_KIT,
  XF_N,
  XF_ROD,
  XF_SCALE,
  XF_STRIDE,
  XF_TOOL,
  euler,
  frame,
  norm,
  turnOwn,
} from "./figurePose";

/** Upright actions (army.ts Action, specialists.ts). */
export const WALK = 0, STAND = 1, FIGHT = 2, BATTER = 3, WORK = 4, CARRY = 5, CLIMB = 6, RAISE = 7, PLANT = 8, AIM = 9;
/** Unit kinds (content's Unit). */
export const PIKEMAN = 0, MASON = 1, CREW = 2, SAPPER = 3, MUSKETEER = 4, POWDER_BOY = 5;
/** 3.6: one of the household (content's Unit.Crew) at a post of his own, or walking out to one; his hoist at a post's foot (sim CrewAction.Hoist) is drawn as a man on a rope. */
export const HOUSEHOLD = 6, A_HOIST_CREW = 14;
/** A powder boy's actions (carriers.ts ACTION_KEG, ACTION_HOIST): a keg on his shoulder, hauling one up. */
export const A_KEG = 10, A_HOIST = 11;
/** 3.7: a mason throwing water (army.ts Action.Throw): act counts from the throw, and the next follows after content's FIRE.bucket.every. */
export const THROW = 12;
const BUCKET = FIRE.bucket.every;
/** Where in a mason's stroke the mallet strikes, and the stroke's length (ticks; works.ts STROKE, the page's knock). */
export const MALLET_HIT = 14;
export const MALLET_STROKE = 45;

/** Figures the rig keeps at once (upright only). */
export const MAX_SLOTS = 640;

// A man's measures (figureShapes.ts): how high his ankle is, where his hips' middle is as he stands easy, his leg.
const ANKLE = MAN.ankle;
const PELVIS_Y = MAN.hip + 0.03;
const EASY = PELVIS_Y - 0.014;
const LEG = MAN.hip - MAN.ankle;
const HIP_DROP = 0.03;
/** Behind the ankle to the heel's edge, ahead of it to where the foot rolls over the toes. */
const HEEL = 0.075 * MAN.footSize, TOES = 0.165 * MAN.footSize;

/** Bits of `shows`: kit, keg, ramrod, a second tool (an axe) drawn this frame. */
export const SHOW_KIT = 1, SHOW_KEG = 2, SHOW_ROD = 4, SHOW_TOOL = 8;

/** Pose families: a change of family blends from the last pose. */
const F_LOCO = 0, F_FIGHT = 1, F_BATTER = 2, F_WORK = 3, F_CARRY = 4, F_RAISE = 5, F_LADDER = 6, F_ROPE = 7, F_PLANT = 8, F_AIM = 9, F_CHOP = 10, F_JAB = 11, F_HOIST = 12, F_THROW = 13;

/** Blows: ticks between blows and from meeting an enemy to the first one (content's UNITS, by unit). */
const BLOW_MIN = [70, 0, 60, 70, 70];
const BLOW_MAX = [110, 0, 95, 110, 110];
const READY_MIN = [15, 0, 12, 20, 20];
const REACH = [2.6, 0, 1.7, 1.3, 1.4];
/** A musketeer's shot: the kick, then the reload (MUSKET.reloadMin is 255 ticks, then 30 of aiming). */
const RECOIL = 14;

/** Per-figure variety, from its id: [scale, stride, arm swing, lean, stance width, lead foot, idle style, seed a, seed b, seed c, his place in the step, slouch, toes out, how long his pastimes are, how broad he is]. */
const VAR_N = 15;
const V_SCALE = 0, V_STRIDE = 1, V_ARMS = 2, V_LEAN = 3, V_WIDTH = 4, V_LEAD = 5, V_STYLE = 6, V_SA = 7, V_SB = 8, V_SC = 9, V_STEP = 10, V_SLOUCH = 11, V_TOES = 12, V_SPELL = 13, V_BROAD = 14;

/** Level of detail by distance (metres, scaled by the camera's zoom): idle life and the pike's sway only near. */
const NEAR = 34;
const MID = 80;

/** Steps a company takes a second, about: men on the march drift towards this common beat (cycles of two steps). */
const DRUM = 1.12;
/** How long a man keeps his head down after a burst near him, and how long a side cheers (s). */
const DUCK = 2.4;
const CHEER = 5.5;
/** How far a man is carried away by a cheer that went up `t` seconds ago (0 to 1; each starts a little after the first). */
export function cheering(t: number, id: number): number {
  const at = t - 1.1 * hash01(id, 22);
  return at <= 0 || at >= CHEER ? 0 : smooth(0, 0.3, at) * (1 - smooth(CHEER - 1.6, CHEER - 0.6, at));
}

const TAU = Math.PI * 2;

function frac(x: number): number {
  return x - Math.floor(x);
}
function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}
function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
/** From a to b as t goes 0 to 1, leaving at speed da and arriving at speed db. */
function glide(a: number, b: number, da: number, db: number, t: number): number {
  const t2 = t * t, t3 = t2 * t;
  return a * (2 * t3 - 3 * t2 + 1) + da * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + db * (t3 - t2);
}
/** Smooth noise in about [-1, 1] (three sines). */
function noise(t: number, s: number): number {
  return Math.sin(t + s) * 0.55 + Math.sin(t * 1.73 + s * 2.1) * 0.3 + Math.sin(t * 2.91 + s * 3.7) * 0.15;
}
/** A stable hash of (id, k) in [0, 1). */
export function hash01(id: number, k: number): number {
  let h = Math.imul(id ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x27d4eb2f, 0xc2b2ae35);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
/** Wrap an angle into (-pi, pi]. */
function wrap(a: number): number {
  while (a > Math.PI) a -= TAU;
  while (a <= -Math.PI) a += TAU;
  return a;
}
/** Smooth minimum (polynomial, width k). */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** A foot at a moment of its stride: how far its ankle is ahead of the hips, how high, and the foot's pitch (toes down). */
export interface Step {
  z: number;
  y: number;
  pitch: number;
}

/**
 * One foot through a stride of L metres: it comes down on its heel at u = 0, lies flat, rolls over its toes and leaves the
 * ground at u = beta, and swings through to 1. While it is down it does not move over the ground: the body goes over it
 * (L metres in all while u goes 0 to 1). `run`: 0 a walk, 1 a run.
 */
export function stepAt(u: number, beta: number, L: number, run: number, out: Step): Step {
  const strike = mix(-0.32, -0.1, run), off = mix(1.0, 1.1, run);
  const first = beta * L * mix(0.385, 0.36, run);
  const down = (uu: number) => {
    const s = uu / beta, flat = first - L * uu;
    const pitch = s < 0.14 ? strike * (1 - smooth(0, 0.14, s)) : off * smooth(0.5, 1.04, s) ** 1.25;
    // It turns on its heel's edge, then on its toes.
    const edge = pitch < 0 ? HEEL : -TOES;
    const c = Math.cos(pitch), n = Math.sin(pitch);
    out.y = ANKLE * c - edge * n;
    out.z = flat - edge + ANKLE * n + edge * c;
    out.pitch = pitch;
  };
  if (u < beta) {
    down(u);
    return out;
  }
  down(beta);
  const z0 = out.z, y0 = out.y, p0 = out.pitch;
  down(0);
  const z1 = out.z, y1 = out.y, p1 = out.pitch;
  const w = (u - beta) / (1 - beta), back = -L * (1 - beta);
  out.z = glide(z0, z1, back * mix(0.35, 0.2, run), back * 0.55, w);
  out.y = mix(y0, y1, smooth(0, 0.9, w)) + mix(0.045, 0.2, run) * Math.sin(Math.PI * Math.min(1, w * 1.12)) ** 1.2;
  out.pitch = mix(p0, p1, smooth(0.02, 0.82, w)) + mix(0.0, 0.25, run) * Math.sin(Math.PI * Math.min(1, w * 1.8));
  return out;
}
const _step: Step = { z: 0, y: 0, pitch: 0 };

/** Writes per-figure output: the rig calls it once per upright figure drawn. */
export interface FigureSink {
  figure(slot: number, id: number, team: number, unit: number, shows: number, xf: Float32Array, o: number): void;
}

/** What one man does to pass the time: which (0 nothing), and how far into it he is (0 to 1 and back). */
interface Pastime {
  kind: number;
  e: number;
  t: number;
}
const BROW = 1, WALL = 2, ROUND = 3, STAMP = 4, HAT = 5;

export class Rig {
  /** Animation clock (sim seconds: slow motion slows it). */
  time = 0;
  /** Sim seconds since the last frame was taken in. */
  since = 0;
  private fresh = false;
  /** Seconds between the last two frames. */
  private frameDt = 1 / 60;
  private lastTick = -1;
  /** Frames taken in. */
  private frame = 0;

  readonly slotOf = new Map<number, number>();
  private freeList = new Int32Array(MAX_SLOTS);
  private nFree = MAX_SLOTS;
  /** Slots in the order of the last frame's list. */
  readonly order = new Int32Array(MAX_SLOTS);
  orderCount = 0;

  readonly id = new Int32Array(MAX_SLOTS).fill(-1);
  private seen = new Int32Array(MAX_SLOTS);
  private samples = new Int32Array(MAX_SLOTS);
  readonly team = new Int8Array(MAX_SLOTS);
  readonly unit = new Int8Array(MAX_SLOTS);
  readonly action = new Int8Array(MAX_SLOTS);
  private act = new Float32Array(MAX_SLOTS);
  /** Ticks the current action has lasted (from frames, so it matches act). */
  private actTicks = new Float32Array(MAX_SLOTS);
  readonly px = new Float32Array(MAX_SLOTS);
  readonly py = new Float32Array(MAX_SLOTS);
  readonly pz = new Float32Array(MAX_SLOTS);
  readonly yaw = new Float32Array(MAX_SLOTS);
  private vx = new Float32Array(MAX_SLOTS);
  private vy = new Float32Array(MAX_SLOTS);
  private vz = new Float32Array(MAX_SLOTS);
  private wy = new Float32Array(MAX_SLOTS);
  /** Smoothed speed over the ground (m/s). */
  readonly svx = new Float32Array(MAX_SLOTS);
  readonly svz = new Float32Array(MAX_SLOTS);
  private sw = new Float32Array(MAX_SLOTS);
  private sax = new Float32Array(MAX_SLOTS);
  private saz = new Float32Array(MAX_SLOTS);
  private phase = new Float32Array(MAX_SLOTS);
  private shuffle = new Float32Array(MAX_SLOTS);
  /** On a climb: 0 not yet known, 1 a ladder, 2 the rope inside. */
  private climbKind = new Int8Array(MAX_SLOTS);
  private family = new Int8Array(MAX_SLOTS);
  private blendAt = new Float32Array(MAX_SLOTS);
  private blendDur = new Float32Array(MAX_SLOTS);
  private parryAt = new Float32Array(MAX_SLOTS);
  private parrySide = new Float32Array(MAX_SLOTS);
  /** When a sapper stopped setting his keg (he runs from it). */
  private fledAt = new Float32Array(MAX_SLOTS);
  /** When something last burst near him, how near (1 at his feet), and which way it was (world yaw). */
  private duckAt = new Float32Array(MAX_SLOTS);
  private duckBy = new Float32Array(MAX_SLOTS);
  private duckTo = new Float32Array(MAX_SLOTS);
  /** The same of men a keyframe brings back, until they are seen again. */
  private readonly recalled = new Map<number, readonly [number, number, number]>();
  /** When each side last had something to cheer. */
  readonly cheerAt: [number, number] = [-100, -100];
  /** The pike's nod and sway against the hand (angle and rate, twice), near figures only. */
  private sp = new Float32Array(MAX_SLOTS * 4);
  private vars = new Float32Array(MAX_SLOTS * VAR_N);
  readonly pose = new Float32Array(MAX_SLOTS * POSE_N);
  private snap = new Float32Array(MAX_SLOTS * POSE_N);
  /** World transforms of each figure as last drawn (also what a falling body starts from). */
  readonly xf = new Float32Array(MAX_SLOTS * XF_N);
  readonly shows = new Uint8Array(MAX_SLOTS);
  /** Whether the slot was drawn at least once (its xf is valid). */
  readonly drawn = new Uint8Array(MAX_SLOTS);
  /** Sappers who have set their kegs (ids). */
  readonly kegless = new Set<number>();
  /** Blows struck this frame (slots), for parries. */
  private blows = new Int32Array(64);
  private nBlows = 0;
  readonly skeleton = new Skeleton(MAN);
  /** Whose men each side's are (teams.ts TEAM_NATION): their bodies differ. */
  people: readonly [NationName | null, NationName | null] = [null, null];

  // The figure being posed.
  private P = new Float32Array(POSE_N);
  private Q = new Float32Array(POSE_N);
  private s = 0;
  private u = 0;
  private a = 0;
  private cAct = 0;
  private cAT = 0;
  private cV = 0;
  private cVf = 0;
  private cVs = 0;
  private cW = 0;
  private cR = 0;
  private cG = 0;
  private cAcc = 0;
  /** Stride: metres per walk cycle (two steps). */
  private cL = 1.4;
  private cLod = 0;
  private cVar = 0;
  private cGround = 0;
  private cX = 0;
  private cY = 0;
  private cZ = 0;
  private cYaw = 0;
  private readonly past: Pastime = { kind: 0, e: 0, t: 0 };
  /** How broad the figure being posed is (1: as a man is built): what is beside him stands off by it. */
  private broad = 1;
  /** Whether he is of the nation of rope: quick, bent forward, and a boat hook in his hands where others have a pike. */
  private rigger = false;

  constructor() {
    for (let i = 0; i < MAX_SLOTS; i++) this.freeList[i] = MAX_SLOTS - 1 - i;
  }

  // --- frames in -----------------------------------------------------------------

  /** Seconds between the last two frames. */
  get frameSeconds(): number {
    return this.frameDt;
  }

  /** Start taking in a frame at `tick`. */
  begin(tick: number) {
    if (this.lastTick >= 0 && tick > this.lastTick) this.frameDt = Math.min(0.25, (tick - this.lastTick) / 60);
    else this.frameDt = 1 / 60;
    this.lastTick = tick;
    this.frame++;
    this.orderCount = 0;
    this.nBlows = 0;
    this.since = 0;
    this.fresh = true;
  }

  /** One upright minion of the frame. Returns its slot (-1 when full). */
  take(id: number, x: number, y: number, z: number, yaw: number, walk: number, team: number, action: number, act: number, unit: number): number {
    let s = this.slotOf.get(id);
    const dt = this.frameDt;
    if (s === undefined) {
      if (this.nFree === 0) return -1;
      s = this.freeList[--this.nFree];
      this.slotOf.set(id, s);
      this.id[s] = id;
      this.samples[s] = 0;
      this.vx[s] = this.vy[s] = this.vz[s] = this.wy[s] = 0;
      this.svx[s] = this.svz[s] = this.sw[s] = this.sax[s] = this.saz[s] = 0;
      this.phase[s] = walk;
      this.shuffle[s] = 0;
      this.climbKind[s] = 0;
      this.family[s] = -1;
      this.blendAt[s] = -100;
      this.blendDur[s] = 0;
      this.parryAt[s] = -100;
      this.fledAt[s] = -100;
      const was = this.recalled.get(id);
      this.duckAt[s] = was ? was[0] : -100;
      this.duckBy[s] = was ? was[1] : 0;
      this.duckTo[s] = was ? was[2] : 0;
      this.actTicks[s] = 0;
      this.action[s] = action;
      this.drawn[s] = 0;
      const sp = s * 4;
      this.sp[sp] = this.sp[sp + 1] = this.sp[sp + 2] = this.sp[sp + 3] = 0;
      const v = s * VAR_N;
      const V = this.vars;
      V[v + V_STRIDE] = 0.95 + hash01(id, 3) * 0.1;
      V[v + V_ARMS] = 0.75 + hash01(id, 4) * 0.5;
      V[v + V_LEAN] = (hash01(id, 5) - 0.5) * 0.09;
      V[v + V_WIDTH] = (hash01(id, 6) - 0.5) * 0.05;
      V[v + V_LEAD] = hash01(id, 7) < 0.5 ? -1 : 1;
      V[v + V_STYLE] = Math.floor(hash01(id, 8) * 4);
      V[v + V_SA] = hash01(id, 9) * 100;
      V[v + V_SB] = hash01(id, 10) * 100;
      V[v + V_SC] = hash01(id, 11) * 100;
      V[v + V_STEP] = (hash01(id, 14) - 0.5) * 0.15 + (hash01(id, 15) < 0.06 ? 0.45 : 0);
      V[v + V_SLOUCH] = hash01(id, 16);
      V[v + V_TOES] = 0.12 + hash01(id, 17) * 0.24;
      V[v + V_SPELL] = 6 + hash01(id, 18) * 5;
      this.measure(s, id, unit, team);
    } else {
      const gap = this.seen[s] !== this.frame - 1;
      const dx = x - this.px[s], dy = y - this.py[s], dz = z - this.pz[s];
      const d2 = dx * dx + dz * dz;
      if (gap || d2 > 2.5 * 2.5 || dy * dy > 1.5 * 1.5) {
        // A jump (placed at the foot of a ladder or the rope, or a figure we lost for a frame): no speed from it.
        this.vx[s] = this.vy[s] = this.vz[s] = this.wy[s] = 0;
      } else {
        this.vx[s] = dx / dt;
        this.vy[s] = dy / dt;
        this.vz[s] = dz / dt;
        this.wy[s] = wrap(yaw - this.yaw[s]) / dt;
      }
      const k = this.samples[s] <= 1 ? 1 : 1 - Math.exp(-dt / 0.12);
      const ox = this.svx[s], oz = this.svz[s];
      this.svx[s] += (this.vx[s] - this.svx[s]) * k;
      this.svz[s] += (this.vz[s] - this.svz[s]) * k;
      this.sw[s] += (this.wy[s] - this.sw[s]) * (this.samples[s] <= 1 ? 1 : 1 - Math.exp(-dt / 0.1));
      if (this.samples[s] > 1) {
        const ka = 1 - Math.exp(-dt / 0.15);
        this.sax[s] += ((this.svx[s] - ox) / dt - this.sax[s]) * ka;
        this.saz[s] += ((this.svz[s] - oz) / dt - this.saz[s]) * ka;
      }
      // A blow, a stroke or a shot: act went back to zero.
      if (act < this.act[s] - 0.5 && action === this.action[s] && (action === FIGHT || action === BATTER) && this.nBlows < this.blows.length) this.blows[this.nBlows++] = s;
      if (action !== this.action[s]) {
        if (this.action[s] === PLANT) this.fledAt[s] = this.time;
        this.actTicks[s] = 0;
      } else this.actTicks[s] += dt * 60;
    }
    this.seen[s] = this.frame;
    this.samples[s]++;
    this.px[s] = x;
    this.py[s] = y;
    this.pz[s] = z;
    this.yaw[s] = yaw;
    this.team[s] = team;
    this.unit[s] = unit;
    this.action[s] = action;
    this.act[s] = act;
    if (action !== CLIMB) this.climbKind[s] = 0;
    else if (this.climbKind[s] === 0 || this.samples[s] > 1) {
      // Down the rope inside or up a ladder: by which way he moves (kept while he waits).
      if (this.vy[s] < -0.5) this.climbKind[s] = 2;
      else if (this.vy[s] > 0.3) this.climbKind[s] = 1;
    }
    if (this.orderCount < MAX_SLOTS) this.order[this.orderCount++] = s;
    return s;
  }

  /**
   * After the frame's figures: whoever a blow was aimed at and still stands
   * parries it. Then figures not in this frame are let go (call after any
   * use of their last transforms, such as a fall).
   */
  end() {
    for (let b = 0; b < this.nBlows; b++) {
      const s = this.blows[b];
      if (this.action[s] !== FIGHT) continue;
      const reach = (REACH[this.unit[s]] || 2) + 0.6;
      const fx = Math.sin(this.yaw[s]), fz = Math.cos(this.yaw[s]);
      let best = -1, bd = reach * reach;
      for (let k = 0; k < this.orderCount; k++) {
        const t = this.order[k];
        if (this.team[t] === this.team[s]) continue;
        const dx = this.px[t] - this.px[s], dz = this.pz[t] - this.pz[s];
        const d2 = dx * dx + dz * dz;
        if (d2 >= bd || dx * fx + dz * fz < 0.5 * Math.sqrt(d2)) continue;
        bd = d2;
        best = t;
      }
      if (best >= 0) {
        this.parryAt[best] = this.time;
        // Which way the point is beaten aside (stable per pair of figures).
        this.parrySide[best] = hash01(this.id[s], this.id[best]) < 0.5 ? -1 : 1;
      }
    }
  }

  /** Something burst at (x, z), felt as far as `reach`: whoever stands there ducks, the more the nearer. */
  burst(x: number, z: number, reach: number) {
    for (let k = 0; k < this.orderCount; k++) {
      const s = this.order[k], dx = x - this.px[s], dz = z - this.pz[s], d = Math.sqrt(dx * dx + dz * dz);
      if (d > reach) continue;
      const by = 0.3 + 0.7 * (1 - d / reach);
      // (A lesser one does not lift his head again.)
      const left = this.duckBy[s] * (1 - (this.time - this.duckAt[s]) / DUCK);
      if (by < left) continue;
      this.duckAt[s] = this.time + 0.03 + d * 0.006 + 0.09 * hash01(this.id[s], 21);
      this.duckBy[s] = by;
      this.duckTo[s] = Math.atan2(dx, dz);
    }
  }

  /** Who still has his head down (for a keyframe): his id, and when, how much and towards what. */
  ducking(): Map<number, readonly [number, number, number]> {
    const out = new Map<number, readonly [number, number, number]>();
    for (const s of this.live()) if (this.time - this.duckAt[s] < DUCK) out.set(this.id[s], [this.duckAt[s], this.duckBy[s], this.duckTo[s]]);
    return out;
  }
  recall(ducks: ReadonlyMap<number, readonly [number, number, number]>, cheers: readonly [number, number]) {
    this.recalled.clear();
    for (const [id, d] of ducks) this.recalled.set(id, d);
    this.cheerAt[0] = cheers[0];
    this.cheerAt[1] = cheers[1];
  }

  private measure(s: number, id: number, unit: number, team: number) {
    const people = this.people[team & 1], v = s * VAR_N;
    this.vars[v + V_SCALE] = sizeOf(id, unit, people);
    this.vars[v + V_BROAD] = breadthOf(id, unit, people);
  }
  /** Whose men they are has changed: everybody is measured again. */
  measureAll() {
    for (const s of this.live()) this.measure(s, this.id[s], this.unit[s], this.team[s]);
  }

  /** Let go of figures not seen in the last frame. */
  sweep() {
    for (let s = 0; s < MAX_SLOTS; s++) {
      const id = this.id[s];
      if (id < 0 || this.seen[s] === this.frame) continue;
      this.slotOf.delete(id);
      this.id[s] = -1;
      this.freeList[this.nFree++] = s;
    }
  }

  /** The slot of an upright minion seen in the last frame (or still held), or -1. */
  slot(id: number): number {
    return this.slotOf.get(id) ?? -1;
  }
  /** The slots of every upright minion. */
  live(): IterableIterator<number> {
    return this.slotOf.values();
  }

  forget() {
    for (let s = 0; s < MAX_SLOTS; s++) {
      if (this.id[s] >= 0) this.slotOf.delete(this.id[s]);
      this.id[s] = -1;
      this.freeList[s] = MAX_SLOTS - 1 - s;
    }
    this.nFree = MAX_SLOTS;
    this.orderCount = 0;
    this.kegless.clear();
    this.lastTick = -1;
    this.cheerAt[0] = this.cheerAt[1] = -100;
    this.recalled.clear();
  }

  // --- render frames ---------------------------------------------------------------

  /**
   * Advance the clock by dt (sim seconds) and pose every figure of the last
   * frame: `ground` gives the terrain height, `eye` and `zoom` (tan of half
   * the vertical field of view) set the level of detail.
   */
  animate(dt: number, ground: (x: number, z: number) => number, ex: number, ey: number, ez: number, zoom: number, sink: FigureSink) {
    this.time += dt;
    if (this.fresh) this.fresh = false;
    else this.since += dt;
    const since = Math.min(this.since, 0.05);
    const lodK = zoom / 0.577;
    for (let k = 0; k < this.orderCount; k++) {
      const s = this.order[k];
      // Where it is now: the last frame carried on along its velocity for a moment.
      const x = this.px[s] + this.vx[s] * since;
      const y = this.py[s] + this.vy[s] * since;
      const z = this.pz[s] + this.vz[s] * since;
      const turn = clamp(this.wy[s] * since, -0.12, 0.12);
      const yaw = this.yaw[s] + turn;
      const dx = x - ex, dy = y - ey, dz = z - ez;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) * lodK;
      this.cLod = dist < NEAR ? 0 : dist < MID ? 1 : 2;
      this.cGround = ground(x, z);
      this.cX = x;
      this.cY = y;
      this.cZ = z;
      this.cYaw = yaw;
      this.posePrep(s, dt, since, yaw);
      this.solve(s, x, y, z, yaw);
      this.drawn[s] = 1;
      sink.figure(s, this.id[s], this.team[s], this.unit[s], this.shows[s], this.xf, s * XF_N);
    }
  }

  /** Work out the figure's state for this render frame, build its pose and blend it. */
  private posePrep(s: number, dt: number, since: number, yaw: number) {
    this.s = s;
    this.u = this.unit[s];
    this.a = this.action[s];
    this.cVar = s * VAR_N;
    const V = this.vars, vo = this.cVar;
    this.broad = this.skeleton.broad = V[vo + V_BROAD];
    this.rigger = this.people[this.team[s] & 1] === "rope";
    // Speed, in the figure's own frame.
    const vx = this.svx[s], vz = this.svz[s];
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    this.cVf = vx * sy + vz * cy;
    this.cVs = vx * cy - vz * sy;
    this.cV = Math.sqrt(vx * vx + vz * vz);
    this.cW = this.sw[s];
    this.cAcc = this.sax[s] * sy + this.saz[s] * cy;
    this.cAct = Math.min(600, this.act[s] + since * 60);
    this.cAT = (this.actTicks[s] + since * 60) / 60;
    // Gait: weight, running, stride, phase.
    const v = this.cV;
    this.cG = smooth(0.05, 0.32, v);
    this.cR = this.a === CARRY || this.a === A_KEG ? 0 : smooth(1.84, 2.0, v);
    const L = clamp(0.5 + mix(0.58, 0.52, this.cR) * v, 0.6, 1.75) * V[vo + V_STRIDE] * (this.a === CARRY || this.a === A_KEG ? 0.84 : 1);
    // On the march he listens for the beat: he steps a little shorter or longer until he is with it.
    const beat = this.cR < 0.5 && v > 1.2 ? 0.12 * Math.sin(TAU * (this.time * DRUM + V[vo + V_STEP] - this.phase[s])) : 0;
    const rate = (v / L) * (1 + beat);
    // (In his own measure: a short man's step covers as much ground as it does.)
    this.cL = (rate > 1e-4 ? v / rate : L) / (this.a === CARRY ? 1 : V[vo + V_SCALE]);
    this.phase[s] = frac(this.phase[s] + rate * dt);
    // Turning on the spot: the feet step round.
    const tw = Math.abs(this.cW);
    this.shuffle[s] = frac(this.shuffle[s] + Math.min(tw / 1.6, 2.4) * dt);
    // Climbing: which way, if not known yet.
    if (this.a === CLIMB && this.climbKind[s] === 0) this.climbKind[s] = this.cY - this.cGround > 4 ? 2 : 1;
    const fam = this.familyOf();
    if (fam !== this.family[s]) {
      if (this.family[s] >= 0 && this.drawn[s]) {
        this.snap.set(this.pose.subarray(s * POSE_N, s * POSE_N + POSE_N), s * POSE_N);
        this.blendAt[s] = this.time;
        this.blendDur[s] = fam === F_LADDER || fam === F_ROPE || this.family[s] === F_PLANT ? 0.18 : this.family[s] === F_FIGHT || this.family[s] === F_CHOP ? 0.32 : 0.28;
      }
      this.family[s] = fam;
    }
    const P = this.P;
    this.clean(P);
    switch (fam) {
      case F_FIGHT:
      case F_JAB:
        if (this.rigger && fam === F_FIGHT) this.grapple();
        else this.fight();
        break;
      case F_BATTER:
        this.hew();
        break;
      case F_CHOP:
        this.chop();
        break;
      case F_WORK:
        this.masonWork();
        break;
      case F_THROW:
        this.throwWater();
        break;
      case F_CARRY:
        this.carry();
        break;
      case F_RAISE:
        this.raise();
        break;
      case F_LADDER:
        this.ladder();
        break;
      case F_ROPE:
        this.rope();
        break;
      case F_PLANT:
        this.plant();
        break;
      case F_HOIST:
        this.hoist();
        break;
      case F_AIM:
        if (this.rigger) this.shootBow();
        else this.aim();
        break;
      default:
        this.loco(dt);
    }
    if (fam !== F_LADDER && fam !== F_ROPE && fam !== F_PLANT && fam !== F_CARRY) this.turnSteps(fam === F_LOCO ? 1 - this.cG : 1);
    if (this.cLod < 2 && (fam === F_FIGHT || fam === F_JAB || fam === F_CHOP || fam === F_LOCO)) this.parry();
    if (fam !== F_LADDER && fam !== F_ROPE && fam !== F_CARRY && fam !== F_RAISE) this.duck(fam === F_FIGHT || fam === F_JAB || fam === F_CHOP || fam === F_AIM ? 0.4 : 1);
    // Blend from the pose it had when it began this.
    const o = s * POSE_N;
    const bt = (this.time - this.blendAt[s]) / (this.blendDur[s] || 1);
    if (bt < 1 && this.cLod < 2) this.between(this.snap, o, P, bt <= 0 ? 0 : bt * bt * (3 - 2 * bt), P);
    this.pose.set(P, o);
  }

  /** A pose with nothing in its hands and its body as it stands; kit starts where it was, so a blend never pulls it towards stale numbers. */
  private clean(P: Float32Array) {
    const po = this.s * POSE_N, was = this.pose;
    P.fill(0);
    for (let i = P_KIT; i < P_KIT + 6; i++) P[i] = was[po + i];
    for (let i = P_KEG; i < P_KEG + 6; i++) P[i] = was[po + i];
    for (let i = P_ROD; i < P_ROD + 6; i++) P[i] = was[po + i];
    P[P_SCALE] = this.vars[this.cVar + V_SCALE];
    P[P_CURL_L] = P[P_CURL_R] = 0.3;
  }

  /** The pose a share w of the way from A (at ao) to B, into O. */
  private between(A: Float32Array, ao: number, B: Float32Array, w: number, O: Float32Array) {
    for (let i = 0; i < POSE_N; i++) {
      if (i === P_KIT_M || i === P_KEG_ON || i === P_ROD_ON) O[i] = w < 0.5 ? A[ao + i] : B[i];
      else O[i] = A[ao + i] + (B[i] - A[ao + i]) * w;
    }
    // Directions stay unit length.
    norm(O, P_KIT_D);
    norm(O, P_ROD_D);
    if (O[P_GRIP_L + 3] > 0) norm(O, P_GRIP_L);
    if (O[P_GRIP_R + 3] > 0) norm(O, P_GRIP_R);
  }

  private familyOf(): number {
    const a = this.a, u = this.u;
    if (a === CLIMB) return this.climbKind[this.s] === 2 ? F_ROPE : F_LADDER;
    if (a === CARRY) return F_CARRY;
    if (a === RAISE) return F_RAISE;
    if (u === POWDER_BOY) return a === A_HOIST ? F_HOIST : F_LOCO;
    if (u === HOUSEHOLD) return a === A_HOIST_CREW ? F_ROPE : F_LOCO;
    if (u === MASON) return a === WORK ? F_WORK : a === THROW ? F_THROW : F_LOCO;
    if (a === FIGHT) return u === CREW || u === SAPPER ? F_CHOP : u === MUSKETEER ? F_JAB : F_FIGHT;
    if (a === BATTER) return F_BATTER;
    if (a === PLANT) return F_PLANT;
    if (a === AIM && u === MUSKETEER) return F_AIM;
    return F_LOCO;
  }

  // --- pose building blocks --------------------------------------------------------

  private set3(P: Float32Array, i: number, x: number, y: number, z: number) {
    P[i] = x;
    P[i + 1] = y;
    P[i + 2] = z;
  }

  /** Hips, chest and head: where the hips are and how each is turned (twist, roll, pitch, in the figure's frame). The small of the back goes half the way. */
  private trunk(P: Float32Array, x: number, y: number, z: number, hTwist: number, hRoll: number, hPitch: number, twist: number, roll: number, lean: number, yaw: number, tilt: number, nod: number) {
    this.set3(P, P_PEL, x, y, z);
    this.set3(P, P_PEL_A, hTwist, hRoll, hPitch);
    this.set3(P, P_TOR_A, mix(hTwist, twist, 0.45), mix(hRoll, roll, 0.5), mix(hPitch, lean, 0.62));
    this.set3(P, P_CHE_A, twist, roll, lean);
    this.set3(P, P_HEAD_A, yaw, tilt, nod);
  }

  /** Where a shoulder is (side 1 left, -1 right), for the trunk already in the pose: into the skeleton's rx, ry, rz. */
  private shoulder(P: Float32Array, side: number): Skeleton {
    this.skeleton.shoulder(P, side);
    return this.skeleton;
  }

  private hand(P: Float32Array, side: number, x: number, y: number, z: number, px: number, py: number, pz: number) {
    this.set3(P, side > 0 ? P_HAND_L : P_HAND_R, x, y, z);
    this.set3(P, side > 0 ? P_POLE_L : P_POLE_R, px, py, pz);
  }

  /** A hand closed along a direction (towards its thumb). */
  private grip(P: Float32Array, side: number, x: number, y: number, z: number, curl = 0.95) {
    const g = side > 0 ? P_GRIP_L : P_GRIP_R;
    this.set3(P, g, x, y, z);
    P[g + 3] = 1;
    norm(P, g);
    P[side > 0 ? P_CURL_L : P_CURL_R] = curl;
  }

  /** An arm hanging from its shoulder, swung forward by `a` with the elbow bent by `bend`, `out` to the side (rad). */
  private arm(P: Float32Array, side: number, a: number, bend: number, out: number) {
    const S = this.shoulder(P, side), t = P[P_CHE_A] * 0.6, up = MAN.upperArm, fore = MAN.foreArm + 0.055;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(a + bend), sb = Math.sin(a + bend);
    const x = side * (Math.sin(out) * up + Math.sin(out * 0.5) * fore), y = -(ca * up + cb * fore) * Math.cos(out * 0.8), z = sa * up + sb * fore;
    const c = Math.cos(t), s = Math.sin(t);
    this.hand(P, side, S.rx + x * c + z * s, S.ry + y, S.rz - x * s + z * c, side * 0.25, -sa - 0.05, -ca);
  }

  /** With both hands busy: a pike or a musket slung across the back, a tool at the belt. */
  private slung(): number {
    return this.u === PIKEMAN || this.u === MUSKETEER ? KM_BACK : KM_BELT;
  }

  private kit(P: Float32Array, mode: number, x: number, y: number, z: number, dx: number, dy: number, dz: number) {
    P[P_KIT_M] = mode;
    this.set3(P, P_KIT, x, y, z);
    this.set3(P, P_KIT_D, dx, dy, dz);
    norm(P, P_KIT_D);
  }

  private keg(P: Float32Array, x: number, y: number, z: number, twist: number, roll: number, pitch: number) {
    P[P_KEG_ON] = 1;
    this.set3(P, P_KEG, x, y, z);
    this.set3(P, P_KEG_A, twist, roll, pitch);
  }

  /** Both feet flat: left and right ankles at (x, z), toes turned out. */
  private feet(P: Float32Array, lx: number, lz: number, rx: number, rz: number, ly = 0.15, ry = -0.35) {
    this.set3(P, P_ANK_L, lx * this.broad, ANKLE, lz);
    this.set3(P, P_ANK_R, rx * this.broad, ANKLE, rz);
    P[P_FOOT_L] = P[P_FOOT_R] = 0;
    P[P_FOOT_L + 1] = ly;
    P[P_FOOT_R + 1] = ry;
  }

  /** A foot that stands flat goes up on its toes by `a` (rad). */
  private onToes(P: Float32Array, side: number, a: number) {
    const i = side > 0 ? P_ANK_L : P_ANK_R, f = side > 0 ? P_FOOT_L : P_FOOT_R, c = Math.cos(a), n = Math.sin(a), on = TOES + ANKLE * n - TOES * c;
    P[i] += on * Math.sin(P[f + 1]);
    P[i + 1] += ANKLE * c + TOES * n - ANKLE;
    P[i + 2] += on * Math.cos(P[f + 1]);
    P[f] = a;
  }

  /** Hips no higher than a leg that stands can reach. */
  private reach(P: Float32Array, y: number, side: number, k = 0.045): number {
    const i = side > 0 ? P_ANK_L : P_ANK_R, dx = P[P_PEL] + side * MAN.hipX * this.broad - P[i], dz = P[P_PEL + 2] - P[i + 2], r = LEG * 0.992;
    return smin(y, P[i + 1] + Math.sqrt(Math.max(0.01, r * r - dx * dx - dz * dz)) + HIP_DROP, k);
  }

  /** Idle life near the camera: a slow sway, breathing and looking about (0 far away). */
  private idle(scale: number): { sway: number; breath: number; look: number; nod: number } {
    const o = this.idleOut;
    if (this.cLod > 0 || scale <= 0) {
      o.sway = o.breath = o.look = o.nod = 0;
      return o;
    }
    const V = this.vars, vo = this.cVar, t = this.time;
    o.sway = noise(t * 0.45, V[vo + V_SA]) * scale;
    o.breath = Math.sin(t * 1.7 + V[vo + V_SB]) * scale;
    o.look = noise(t * 0.3, V[vo + V_SB]) * scale;
    o.nod = noise(t * 0.5, V[vo + V_SC]) * scale;
    return o;
  }
  private idleOut = { sway: 0, breath: 0, look: 0, nod: 0 };

  /** What he does to pass the time now: a function of the clock and who he is. */
  private pastime(): Pastime {
    const o = this.past, V = this.vars, vo = this.cVar;
    o.kind = 0;
    o.e = o.t = 0;
    if (this.cLod > 1) return o;
    const spell = V[vo + V_SPELL], at = this.time / spell + V[vo + V_SA], n = Math.floor(at), t = (at - n) * spell, k = hash01(this.id[this.s] * 13 + n, 40);
    const kind = k < 0.17 ? BROW : k < 0.4 ? WALL : k < 0.56 ? ROUND : k < 0.68 ? STAMP : k < 0.8 ? HAT : 0;
    const last = kind === WALL ? 4.2 : 2.7;
    if (!kind || t > last) return o;
    o.kind = kind;
    o.t = t;
    o.e = smooth(0, 0.55, t) * (1 - smooth(last - 0.6, last, t));
    return o;
  }

  // --- on his feet: standing, walking, running, turning ----------------------------------------

  private loco(dt: number) {
    const P = this.P, g = this.cG, r = this.cR;
    if (g <= 0.001) this.standing(P);
    else {
      if (r <= 0.001) this.walking(P, 0);
      else if (r >= 0.999) this.walking(P, 1);
      else {
        this.walking(P, 0);
        this.clean(this.Q);
        this.walking(this.Q, 1);
        this.between(P, 0, this.Q, r, P);
      }
      if (g < 0.999) {
        this.clean(this.Q);
        this.standing(this.Q);
        this.between(this.Q, 0, P, g, P);
      }
    }
    this.rejoice(P);
    if (P[P_KIT_M] === KM_FREE && this.u === PIKEMAN) this.sway(P, dt);
  }

  /** Is something heavy on his left shoulder? */
  private loaded(): boolean {
    return (this.u === SAPPER && !this.kegless.has(this.id[this.s])) || (this.u === POWDER_BOY && this.a === A_KEG);
  }

  /** The legs of a walk (run 0) or a run (1), and the trunk over them: weight dropping on the leading foot, hips and shoulders turning against each other. */
  private walking(P: Float32Array, run: number) {
    const V = this.vars, vo = this.cVar, s = this.s, u = this.u;
    const v = this.cV, ph = this.phase[s], L = this.cL;
    const beta = mix(0.62, 0.4, run), dirx = v > 0.05 ? this.cVs / v : 0, dirz = v > 0.05 ? this.cVf / v : 1, away = this.cVf < -0.1;
    const wide = (mix(0.085, 0.06, run) + V[vo + V_WIDTH] * 0.4) * this.broad;
    const c = Math.cos(TAU * ph), n = Math.sin(TAU * ph);
    // (A boat hook is no weight: whoever runs with one runs as if he had nothing, and well forward.)
    const heavy = this.loaded() ? 1 : 0, pike = u === PIKEMAN && !this.rigger ? 1 : 0, keen = this.rigger ? 1 : 0;
    P[P_PEL] = 0.024 * n * (1 - run * 0.5);
    let y = EASY - 0.002 - 0.045 * run - 0.02 * heavy - 0.019 * Math.cos(2 * TAU * (ph - 0.07)) * (1 - run) - 0.034 * Math.cos(2 * TAU * (ph - beta * 0.5)) * run;
    for (let side = 1; side >= -1; side -= 2) {
      const uu = frac(ph + (side > 0 ? 0 : 0.5)), st = stepAt(away ? frac(beta - uu + 1) : uu, beta, L, run, _step), ai = side > 0 ? P_ANK_L : P_ANK_R, f = side > 0 ? P_FOOT_L : P_FOOT_R;
      const along = away ? -st.z : st.z;
      this.set3(P, ai, side * wide + dirx * along, st.y, dirz * along * (away ? -1 : 1));
      P[f] = st.pitch;
      P[f + 1] = side * V[vo + V_TOES] * 0.55;
      // (He is coming down on the leading foot a little before it lands.)
      if (uu < beta) y = this.reach(P, y, side);
      else if (uu > 0.86) y = mix(y, this.reach(P, y, side), smooth(0.86, 1, uu));
      // The jolt as the heel takes his weight.
      if (uu < 0.16) y -= 0.013 * (1 + run) * Math.sin((uu / 0.16) * Math.PI);
    }
    const free = 1 - 0.45 * pike * (1 - run) - 0.5 * heavy, slouch = V[vo + V_SLOUCH];
    const lean = 0.06 + V[vo + V_LEAN] + 0.02 * v + 0.055 * pike + 0.1 * heavy + (0.2 + 0.17 * keen) * run + clamp(this.cAcc * 0.05, -0.1, 0.14) + 0.02 * Math.cos(2 * TAU * (ph - 0.02));
    const turn = clamp(this.cW * 0.06, -0.25, 0.25);
    const hips = -0.12 * (1 + run * 0.4) * c - turn * 0.3, list = 0.055 * n * (1 - run * 0.4);
    // (Running with a levelled pike, his left shoulder leads.)
    const chest = (0.15 + 0.12 * run) * c * free * (0.7 + 0.3 * V[vo + V_ARMS]) + turn - 0.42 * pike * run;
    this.trunk(P, P[P_PEL], y, 0.01, hips, list, 0.04 + (0.06 + 0.13 * keen) * run, chest, -0.4 * list - 0.04 * heavy - 0.02 * pike, lean + 0.12 * slouch * (1 - run), -(chest + 0.42 * pike * run) * 0.35 + clamp(this.cW * 0.1, -0.45, 0.45), -0.2 * list, 0.02 + 0.1 * slouch - lean * 0.45 + 0.025 * Math.cos(2 * TAU * (ph - 0.16)));
    // The skirts hang back from the stride and lift at each step.
    P[P_SKIRT] = -0.05 - 0.02 * v - this.cAcc * 0.03 + 0.05 * Math.cos(2 * TAU * (ph - 0.2));
    P[P_SKIRT + 1] = -0.05 * Math.sin(TAU * (ph - 0.08));
    if (u === SAPPER && this.time - this.fledAt[s] < 6 && v > 1) {
      // A look back at the keg he lit, once, about a second into the run.
      const k = this.time - this.fledAt[s], look = smooth(0.6, 1.0, k) * (1 - smooth(1.6, 2.1, k)) * V[vo + V_LEAD];
      P[P_HEAD_A] += look * 1.2;
      P[P_CHE_A] += look * 0.4;
    }
    // Arms swing against the legs, further and bent at a run.
    const A = mix(0.37, 0.6, run) * V[vo + V_ARMS] * clamp(v / 1.4, 0.4, 1.15), bend = mix(0.24, 1.35, run);
    const left = -A * c, right = A * c;
    if (heavy) this.shoulderKeg(P, 0.012 * c);
    else if (u === PIKEMAN && !run && V[vo + V_STYLE] === 1) this.onHilt(P);
    else this.arm(P, 1, left + 0.04 + 0.1 * run, bend + 0.28 * Math.max(0, left / (A || 1)), 0.13);
    if (u === PIKEMAN) {
      if (this.rigger) this.hookMoving(P, run, c);
      else this.pikeMoving(P, run, c);
    } else if (u === MUSKETEER) this.musketMoving(P, c);
    else if (u === MASON || u === CREW) this.toolMoving(P, right, bend, run);
    else {
      this.arm(P, -1, right + 0.04 + 0.1 * run, bend + 0.28 * Math.max(0, right / (A || 1)), 0.13);
      // A sapper's hatchet is at his belt; a powder boy and the household have none.
      if (u === SAPPER) P[P_KIT_M] = KM_BELT;
    }
    if (run) P[P_CURL_L] = P[P_CURL_R] = Math.max(0.8, P[P_CURL_R]);
  }

  /** At ease: his weight on one leg, the hip out over it, the other knee slack; now and then he changes over. */
  private standing(P: Float32Array) {
    const V = this.vars, vo = this.cVar, u = this.u, i = this.idle(1), t = this.time;
    const near = this.cLod < 2, lead = V[vo + V_LEAD], heavy = this.loaded() ? 1 : 0;
    // Which leg, eased from one to the other.
    const w = near ? Math.sin((t * TAU) / (15 + 9 * V[vo + V_SLOUCH]) + V[vo + V_SB]) : lead, q = clamp(w * 4, -1, 1) * (1 - 0.6 * heavy);
    for (let side = 1; side >= -1; side -= 2) {
      const slack = Math.max(0, -side * q), a = side > 0 ? P_ANK_L : P_ANK_R, f = side > 0 ? P_FOOT_L : P_FOOT_R;
      this.set3(P, a, side * (0.125 + V[vo + V_WIDTH] + 0.045 * slack) * this.broad, ANKLE, (side === lead ? 0.03 : -0.03) + 0.1 * slack);
      P[f] = 0;
      P[f + 1] = side * (V[vo + V_TOES] + 0.25 * slack);
    }
    const pike = u === PIKEMAN, both = (pike || u === MUSKETEER) && V[vo + V_STYLE] === 1, past = this.pastime();
    const lean = 0.03 + V[vo + V_LEAN] * 0.7 + (both ? 0.13 : 0) + heavy * 0.1 + 0.012 * i.breath, slouch = 0.1 * V[vo + V_SLOUCH];
    P[P_PEL] = 0.045 * q + 0.012 * i.sway;
    let y = EASY - 0.004;
    y = this.reach(P, y, q > 0 ? 1 : -1, 0.02);
    this.trunk(P, P[P_PEL], y, both ? 0.02 : -0.01, 0.1 * q, 0.075 * q, 0.02, 0.06 * i.sway - 0.08 * q, -0.065 * q - 0.05 * heavy, lean + slouch, 0.4 * i.look, 0.05 * q + 0.03 * i.nod, 0.03 + slouch * 0.6 + (both ? 0.06 : 0) + 0.05 * i.nod - lean * 0.3);
    P[P_SHRUG_L] = P[P_SHRUG_R] = 0.006 * i.breath;
    // The left arm: hanging, a hand on the hip or on the hilt.
    const style = V[vo + V_STYLE];
    if (heavy) this.shoulderKeg(P, 0);
    else if (style === 0 || (u === HOUSEHOLD && style === 3)) this.onHip(P, 1);
    else if (style === 3 && (pike || u === MUSKETEER)) this.onHilt(P);
    else this.arm(P, 1, 0.06 + 0.03 * i.sway, 0.3, 0.14);
    if (pike) this.pikeStanding(P, style);
    else if (u === MUSKETEER) this.musketStanding(P, style);
    else if (u === MASON || u === CREW) {
      if (style === 2) this.toolMoving(P, 0, 0.3, 0);
      else {
        this.arm(P, -1, 0.05, 0.35, 0.15);
        P[P_KIT_M] = KM_HAND;
        P[P_KIT_T] = 0.5;
        P[P_CURL_R] = 0.95;
      }
    } else {
      if (style === 2) this.onHip(P, -1);
      else this.arm(P, -1, 0.05 - 0.03 * i.sway, 0.32, 0.14);
      if (u === SAPPER) P[P_KIT_M] = KM_BELT;
    }
    if (past.kind) this.passTime(P, past, heavy > 0 || both);
  }

  /** Wiping his brow, looking up at the enemy's wall or round at the others, stamping his feet, setting his hat straight. */
  private passTime(P: Float32Array, o: Pastime, busy: boolean) {
    const e = o.e, V = this.vars, lead = V[this.cVar + V_LEAD];
    if (o.kind === WALL) {
      const ez = this.team[this.s] === 1 ? 0 : -150, dx = -this.cX, dz = ez - this.cZ, away = Math.sqrt(dx * dx + dz * dz) || 1;
      const to = clamp(wrap(Math.atan2(dx, dz) - this.cYaw), -1.25, 1.25);
      P[P_HEAD_A] = mix(P[P_HEAD_A], to, e);
      P[P_CHE_A] += to * 0.3 * e;
      P[P_HEAD_A + 2] = mix(P[P_HEAD_A + 2], -Math.min(0.45, 9 / away) - 0.04, e);
    } else if (o.kind === ROUND) {
      const to = 0.95 * lead * Math.sin(Math.min(1, o.t / 2.6) * Math.PI * 1.6);
      P[P_HEAD_A] += to * e;
      P[P_CHE_A] += to * 0.22 * e;
    } else if (o.kind === STAMP) {
      const k = Math.sin(o.t * 5.2), i = k > 0 ? P_ANK_L : P_ANK_R;
      P[i + 1] += Math.abs(k) * 0.09 * e;
      P[i + 2] += Math.abs(k) * 0.04 * e;
      P[P_PEL + 1] -= 0.012 * Math.abs(k) * e;
      P[P_SHRUG_L] += 0.02 * e;
      P[P_SHRUG_R] += 0.02 * e;
    } else if (!busy) {
      // His left hand goes up: the back of it across the brow, or to the brim.
      const wipe = o.kind === BROW ? Math.sin(o.t * 3.6) * 0.06 : 0.0;
      const up = MAN.head + (o.kind === BROW ? 0.075 : 0.12), k = P_HAND_L;
      this.bow(P, o.kind === BROW ? 0.12 * e : 0.05 * e);
      P[k] = mix(P[k], (o.kind === BROW ? 0.02 : 0.15) + wipe, e);
      P[k + 1] = mix(P[k + 1], up, e);
      P[k + 2] = mix(P[k + 2], o.kind === BROW ? 0.17 : 0.12, e);
      this.set3(P, P_POLE_L, mix(P[P_POLE_L], 0.9, e), mix(P[P_POLE_L + 1], -0.5, e), mix(P[P_POLE_L + 2], 0.1, e));
      P[P_CURL_L] = mix(P[P_CURL_L], o.kind === BROW ? 0.15 : 0.5, e);
      P[P_SHRUG_L] += 0.03 * e;
      if (P[P_GRIP_L + 3] > 0) P[P_GRIP_L + 3] *= 1 - e;
    }
  }

  private bow(P: Float32Array, a: number) {
    P[P_HEAD_A + 2] += a;
    P[P_CHE_A + 2] += a * 0.4;
  }

  /** A hand on his hip, the elbow out. */
  private onHip(P: Float32Array, side: number) {
    this.hand(P, side, P[P_PEL] + side * 0.195 * this.broad, P[P_PEL + 1] + 0.1, 0.035, side, 0.0, -0.45);
    this.grip(P, side, 0, -0.5, 0.86, 0.55);
    P[side > 0 ? P_GRIP_L + 3 : P_GRIP_R + 3] = 0.7;
  }

  /** His left hand on his sword's hilt. */
  private onHilt(P: Float32Array) {
    this.hand(P, 1, P[P_PEL] + 0.215 * this.broad, P[P_PEL + 1] + 0.125, 0.085, 0.8, -0.3, -0.7);
    this.grip(P, 1, 0.1, 0.72, 0.68, 0.7);
  }

  /** The keg on his left shoulder, his arm round it, his head aside. */
  private shoulderKeg(P: Float32Array, bob: number) {
    const S = this.shoulder(P, 1), x = S.rx + 0.075, y = S.ry + 0.265, z = S.rz - 0.03;
    this.keg(P, x, y, z, Math.PI / 2, 0, P[P_CHE_A + 1]);
    // (His palm flat against its end.)
    this.hand(P, 1, x + 0.06, y - 0.02 + bob, z + 0.265, 0.9, -0.7, 0.3);
    this.grip(P, 1, 1, 0, 0, 0.12);
    P[P_HEAD_A + 1] += 0.16;
    P[P_SHRUG_L] += 0.02;
  }

  /** A pike on the march: sloped back over his right shoulder, his hand on it before his chest, its butt low in front. At a run: levelled in both hands. */
  private pikeMoving(P: Float32Array, run: number, c: number) {
    const V = this.vars, vo = this.cVar;
    if (!run) {
      P[P_SHRUG_R] = 0.022;
      const S = this.shoulder(P, -1), e = 1.06 + V[vo + V_LEAN] * 1.6 + 0.02 * Math.cos(2 * TAU * this.phase[this.s]);
      const x = S.rx + 0.05, y = S.ry + 0.085, z = S.rz - 0.01, dx = -0.05 + (V[vo + V_SLOUCH] - 0.5) * 0.08, dy = Math.sin(e), dz = -Math.cos(e);
      this.kit(P, KM_FREE, x - dx * 1.36, y - dy * 1.36, z - dz * 1.36, dx, dy, dz);
      const k = 0.4 + 0.05 * V[vo + V_SLOUCH];
      this.hand(P, -1, x - dx * k, y - dy * k, z - dz * k, -0.7, -1, -0.25);
      this.grip(P, -1, dx, dy, dz);
      return;
    }
    const S = this.shoulder(P, -1), bob = 0.03 * Math.cos(2 * TAU * this.phase[this.s]);
    const rx = S.rx - 0.03, ry = S.ry - 0.38 + bob, rz = S.rz + 0.06 + 0.04 * c, up = 0.3 + V[vo + V_LEAN] * 2, dx = 0.12, dy = up, dz = 0.94;
    this.kit(P, KM_FREE, rx - dx * 1.25, ry - dy * 1.25, rz - dz * 1.25, dx, dy, dz);
    norm(P, P_KIT_D);
    const ax = P[P_KIT_D], ay = P[P_KIT_D + 1], az = P[P_KIT_D + 2];
    this.hand(P, -1, rx, ry, rz, -0.6, -0.4, -0.9);
    this.hand(P, 1, rx + ax * 0.4, ry + ay * 0.4, rz + az * 0.4, 0.7, -1, -0.2);
    this.grip(P, -1, ax, ay, az);
    this.grip(P, 1, ax, ay, az);
  }

  /** A boat hook on the move: at the trail in his right hand, its iron low and ahead of him, going with his arm; or back over his shoulder, the hook in the air behind him. Whoever has the company's colours on his carries it upright before him. */
  private hookMoving(P: Float32Array, run: number, c: number) {
    const V = this.vars, vo = this.cVar, bob = 0.02 * Math.cos(2 * TAU * this.phase[this.s]);
    if (leads(this.id[this.s], this.u)) {
      const S = this.shoulder(P, -1), dx = 0.1, dy = 0.95, dz = 0.3 - 0.1 * run, l = Math.sqrt(dx * dx + dy * dy + dz * dz), x = S.rx + 0.1, y = S.ry - 0.3 + bob, z = S.rz + 0.27;
      this.kit(P, KM_FREE, x - (dx / l) * 0.62, y - (dy / l) * 0.62, z - (dz / l) * 0.62, dx, dy, dz);
      const ax = P[P_KIT_D], ay = P[P_KIT_D + 1], az = P[P_KIT_D + 2];
      this.hand(P, -1, x, y, z, -0.8, -0.7, -0.5);
      this.grip(P, -1, ax, ay, az);
      if (!run) return;
      this.hand(P, 1, x + ax * 0.34, y + ay * 0.34, z + az * 0.34, 0.9, -0.6, -0.1);
      this.grip(P, 1, ax, ay, az);
      return;
    }
    if (V[vo + V_STYLE] < 2) {
      const S = this.shoulder(P, -1), up = 0.13 + V[vo + V_LEAN] * 1.6 + 0.03 * c, x = S.rx - 0.045, y = S.ry - 0.475 + bob, z = S.rz + mix(0.03, 0.12, run) + (0.05 + 0.06 * run) * c;
      this.kit(P, KM_FREE, x - 0.06 * 1.32, y - up * 1.32, z - 0.99 * 1.32, 0.06, up, 0.99);
      this.hand(P, -1, x, y, z, -0.55, -0.1, -1);
      this.grip(P, -1, P[P_KIT_D], P[P_KIT_D + 1], P[P_KIT_D + 2]);
      return;
    }
    P[P_SHRUG_R] = 0.016;
    const S = this.shoulder(P, -1), e = mix(0.78, 0.62, run) + V[vo + V_LEAN] * 1.8 + 0.03 * Math.cos(2 * TAU * (this.phase[this.s] - 0.1));
    const x = S.rx + 0.045, y = S.ry + 0.08, z = S.rz - 0.01, dx = -0.1 + (V[vo + V_SLOUCH] - 0.5) * 0.14, dy = Math.sin(e), dz = -Math.cos(e), k = 0.42;
    this.kit(P, KM_FREE, x - dx * 0.86, y - dy * 0.86, z - dz * 0.86, dx, dy, dz);
    this.hand(P, -1, x - P[P_KIT_D] * k, y - P[P_KIT_D + 1] * k, z - P[P_KIT_D + 2] * k, -0.7, -1, -0.25);
    this.grip(P, -1, P[P_KIT_D], P[P_KIT_D + 1], P[P_KIT_D + 2]);
  }

  /** A pike at rest, its butt on the ground: upright at his side, leaned on with both hands, or in the crook of his arm. */
  private pikeStanding(P: Float32Array, style: number) {
    const V = this.vars, vo = this.cVar;
    // Now and then he shifts his grip.
    const beat = this.cLod === 0 ? frac(this.time / (6.5 + V[vo + V_SA] * 0.04) + V[vo + V_SB] * 0.01) : 0.5, slip = beat < 0.08 ? Math.sin((beat / 0.08) * Math.PI) * 0.07 : 0;
    const S = this.shoulder(P, -1), sx = S.rx, sy = S.ry, sz = S.rz;
    let bx = -0.33, bz = 0.14, tx = sx - 0.07, ty = sy - 0.17, tz = sz + 0.21;
    if (style === 1) {
      bx = -0.05;
      bz = 0.46;
      tx = -0.07;
      ty = sy - 0.17;
      tz = sz + 0.28;
    } else if (style === 2) {
      bx = -0.25;
      bz = 0.15;
      tx = -0.16;
      ty = sy - 0.24;
      tz = sz + 0.19;
    }
    // (Its foot is beside him, however broad he is.)
    bx *= this.broad;
    bz *= this.broad;
    const dx = tx - bx, dz = tz - bz, l = Math.sqrt(dx * dx + ty * ty + dz * dz), ax = dx / l, ay = ty / l, az = dz / l;
    this.kit(P, KM_FREE, bx, 0, bz, ax, ay, az);
    this.hand(P, -1, tx + ax * slip, ty + ay * slip, tz + az * slip, -0.8, -1, -0.2);
    this.grip(P, -1, ax, ay, az);
    if (style === 1 || style === 2) {
      const up = style === 1 ? 0.13 : -0.13;
      this.hand(P, 1, tx + ax * up, ty + ay * up, tz + az * up, 0.8, -1, -0.1);
      this.grip(P, 1, ax, ay, az);
    }
  }

  /** The pike's weight against the hand: it nods with the step and swings wide as he turns (near the camera; a damped spring). */
  private sway(P: Float32Array, dt: number) {
    const o = this.s * 4, SP = this.sp;
    if (this.cLod > 0 || dt <= 0) {
      if (dt > 0) SP[o] = SP[o + 1] = SP[o + 2] = SP[o + 3] = 0;
      return;
    }
    const h = Math.min(dt, 1 / 30), g = this.cG;
    for (let k = 0; k < 2; k++) {
      const drive = k === 0 ? -this.cAcc * 0.05 + 0.2 * Math.sin(2 * TAU * this.phase[this.s]) * g : -this.cW * 0.03 + 0.06 * Math.sin(TAU * this.phase[this.s]) * g;
      SP[o + k * 2 + 1] += (-60 * SP[o + k * 2] - 7 * SP[o + k * 2 + 1] + drive * 40) * h;
      SP[o + k * 2] = clamp(SP[o + k * 2] + SP[o + k * 2 + 1] * h, -0.12, 0.12);
    }
    // Turned about the hand that holds it.
    const hx = P[P_HAND_R], hy = P[P_HAND_R + 1], hz = P[P_HAND_R + 2], k = Math.sqrt((hx - P[P_KIT]) ** 2 + (hy - P[P_KIT + 1]) ** 2 + (hz - P[P_KIT + 2]) ** 2);
    const free = mix(0.35, 1, g);
    P[P_KIT_D] += SP[o + 2] * free;
    P[P_KIT_D + 2] += SP[o] * free;
    norm(P, P_KIT_D);
    this.set3(P, P_KIT, hx - P[P_KIT_D] * k, hy - P[P_KIT_D + 1] * k, hz - P[P_KIT_D + 2] * k);
    if (g < 0.5 && P[P_KIT + 1] < 0) P[P_KIT + 1] = 0;
  }

  /** A musket at the slope on his right shoulder, its butt in his hand. */
  private musketMoving(P: Float32Array, c: number) {
    P[P_SHRUG_R] = 0.018;
    const S = this.shoulder(P, -1), dx = 0.05, dy = 0.86, dz = -0.5, l = Math.sqrt(dx * dx + dy * dy + dz * dz), k = 0.56;
    const x = S.rx + 0.03, y = S.ry + 0.07, z = S.rz + 0.0;
    this.kit(P, KM_FREE, x - (dx / l) * k, y - (dy / l) * k, z - (dz / l) * k, dx, dy, dz);
    const q = 0.4 + 0.01 * c;
    this.hand(P, -1, x - (dx / l) * (k - 0.1), y - (dy / l) * (k - 0.1), z - (dz / l) * q, -0.7, -0.6, -0.9);
    this.grip(P, -1, dx, dy, dz);
  }

  /** A musket at rest: its butt by his right foot, a hand near the muzzle; or both hands on the muzzle, leaning. */
  private musketStanding(P: Float32Array, style: number) {
    const S = this.shoulder(P, -1), sx = S.rx, sz = S.rz, both = style === 1;
    const bx = both ? -0.03 : -0.31, bz = both ? 0.4 : 0.14, tx = both ? -0.03 : sx - 0.05, tz = both ? sz + 0.28 : sz + 0.2;
    const dx = tx - bx, dz = tz - bz, l = Math.sqrt(dx * dx + 1.25 * 1.25 + dz * dz);
    this.kit(P, KM_FREE, bx, 0.02, bz, dx / l, 1.25 / l, dz / l);
    this.hand(P, -1, tx, both ? 1.4 : 1.24, tz, -0.8, -1, -0.2);
    if (both) {
      // One hand over the other on the muzzle.
      this.grip(P, -1, 0.9, 0.1, 0.2, 0.5);
      this.hand(P, 1, tx + 0.02, 1.46, tz - 0.005, 0.8, -1, -0.1);
      this.grip(P, 1, -0.9, 0.1, 0.2, 0.45);
    } else this.grip(P, -1, dx, 1.25, dz);
  }

  /** A mallet or an axe on the move: swinging in his right hand, or over his shoulder. */
  private toolMoving(P: Float32Array, swing: number, bend: number, run: number) {
    if (this.vars[this.cVar + V_STYLE] >= 2 && !run) {
      const S = this.shoulder(P, -1), dx = 0.02, dy = 0.62, dz = -0.78;
      this.hand(P, -1, S.rx + 0.02, S.ry - 0.17 + 0.02 * swing, S.rz + 0.27, -0.6, -1, -0.2);
      this.grip(P, -1, dx, dy, dz);
      const long = this.u === MASON ? 0.05 : 0.12;
      this.kit(P, KM_FREE, S.rx + 0.02 - dx * long, S.ry - 0.17 + 0.02 * swing - dy * long, S.rz + 0.27 - dz * long, dx, dy, dz);
      return;
    }
    this.arm(P, -1, swing * 0.8 + 0.06, bend + 0.3, 0.14);
    P[P_KIT_M] = KM_HAND;
    P[P_KIT_T] = 0.35;
    P[P_CURL_R] = 0.95;
  }

  /** Turning on the spot: the feet step round in turn instead of the figure spinning on its heels. */
  private turnSteps(weight: number) {
    const tw = Math.abs(this.cW);
    const amp = clamp((tw - 0.3) / 2.2, 0, 1) * weight;
    if (amp < 0.01) return;
    const P = this.P;
    const ps = this.shuffle[this.s];
    const dir = this.cW > 0 ? 1 : -1;
    for (let side = 1; side >= -1; side -= 2) {
      const uu = frac(ps + (side > 0 ? 0 : 0.5));
      const ai = side > 0 ? P_ANK_L : P_ANK_R, f = side > 0 ? P_FOOT_L : P_FOOT_R;
      // Swing for the first half (lift and catch up with the body), planted for the second (the body turns over it).
      let ang: number, lift = 0;
      if (uu < 0.5) {
        const w = uu / 0.5;
        ang = -0.35 + 0.7 * w * w * (3 - 2 * w);
        lift = Math.sin(Math.PI * w) * 0.07;
      } else ang = 0.35 - 0.7 * ((uu - 0.5) / 0.5);
      ang *= dir * amp;
      const x = P[ai], z = P[ai + 2];
      const c = Math.cos(ang), s = Math.sin(ang);
      P[ai] = x * c + z * s;
      P[ai + 2] = -x * s + z * c;
      P[ai + 1] += lift * amp;
      P[f + 1] += ang;
    }
  }

  // --- what happens to him ------------------------------------------------------------------

  /** A parry or a flinch: the point beaten aside, the body pulled back (an enemy's blow came at him and missed). */
  private parry() {
    const k = (this.time - this.parryAt[this.s]) / 0.42;
    if (k < 0 || k >= 1) return;
    const P = this.P;
    const e = Math.sin(Math.PI * Math.min(1, k * 1.6)) * (1 - k);
    const side = this.parrySide[this.s];
    P[P_CHE_A + 2] -= 0.24 * e;
    P[P_TOR_A + 2] -= 0.12 * e;
    P[P_CHE_A] += 0.3 * side * e;
    P[P_PEL + 2] -= 0.1 * e;
    P[P_PEL + 1] -= 0.03 * e;
    P[P_HEAD_A + 2] -= 0.12 * e;
    P[P_HEAD_A + 1] -= 0.16 * side * e;
    // The front hand (and so the point) knocked aside and up.
    P[P_HAND_L] += 0.17 * side * e;
    P[P_HAND_L + 1] += 0.09 * e;
    if (P[P_KIT_M] === KM_FREE) {
      P[P_KIT_D] += 0.2 * side * e;
      P[P_KIT_D + 1] += 0.09 * e;
      norm(P, P_KIT_D);
    }
  }

  /** Something burst near him: head between his shoulders, knees bent, his free arm over his head; then a look at where it was. */
  private duck(share: number) {
    const t = this.time - this.duckAt[this.s];
    if (t < 0 || t >= DUCK || this.cLod > 1) return;
    const P = this.P, by = this.duckBy[this.s] * share, e = smooth(0, 0.11, t) * (1 - smooth(0.5, 1.25, t)) * by, look = smooth(0.7, 1.1, t) * (1 - smooth(1.8, DUCK, t)) * by;
    const to = clamp(wrap(this.duckTo[this.s] - this.cYaw), -1.3, 1.3);
    P[P_PEL + 1] -= 0.17 * e;
    P[P_PEL + 2] -= 0.03 * e;
    P[P_TOR_A + 2] += 0.2 * e;
    P[P_CHE_A + 2] += 0.42 * e;
    P[P_CHE_A] -= to * 0.2 * e;
    P[P_HEAD_A + 2] += 0.42 * e;
    P[P_HEAD_A] += -to * 0.3 * e + to * 0.85 * look;
    P[P_SHRUG_L] += 0.05 * e;
    P[P_SHRUG_R] += 0.05 * e;
    // An arm that holds nothing goes up over his head.
    if (P[P_GRIP_L + 3] < 0.5 && !P[P_KEG_ON] && share > 0.5) {
      const k = P_HAND_L, w = Math.min(1, e * 1.3), y = P[P_PEL + 1] + 0.86;
      P[k] = mix(P[k], 0.06, w);
      P[k + 1] = mix(P[k + 1], y, w);
      P[k + 2] = mix(P[k + 2], 0.3, w);
      this.set3(P, P_POLE_L, mix(P[P_POLE_L], 1, w), mix(P[P_POLE_L + 1], 0.2, w), mix(P[P_POLE_L + 2], 0.5, w));
    }
  }

  /** Their keep is coming down: whoever has his hands free enough throws them up and shouts. */
  private rejoice(P: Float32Array) {
    const t = this.time - this.cheerAt[this.team[this.s] === 1 ? 1 : 0], e = cheering(t, this.id[this.s]) * (1 - this.cR) * (1 - 0.5 * this.cG);
    if (e < 0.01 || this.loaded()) return;
    const V = this.vars, vo = this.cVar, beat = t * (4.6 + V[vo + V_ARMS]) + V[vo + V_SC], pump = 0.5 + 0.5 * Math.sin(beat), hop = Math.max(0, Math.sin(beat)) * 0.07 * e * (1 - this.cG);
    P[P_PEL + 1] += hop - 0.03 * (1 - pump) * e;
    for (const a of [P_ANK_L, P_ANK_R]) P[a + 1] += hop;
    P[P_HEAD_A + 2] -= 0.3 * e;
    P[P_CHE_A + 2] -= 0.1 * e;
    P[P_SHRUG_R] += 0.04 * e;
    const S = this.shoulder(P, -1), x = mix(P[P_HAND_R], S.rx - 0.08, e), y = mix(P[P_HAND_R + 1], S.ry + 0.22 + 0.14 * pump, e), z = mix(P[P_HAND_R + 2], S.rz + 0.12, e);
    if (P[P_KIT_M] === KM_FREE) {
      // His pike (or his musket) goes up with it, upright.
      const dx = P[P_HAND_R] - P[P_KIT], dy = P[P_HAND_R + 1] - P[P_KIT + 1], dz = P[P_HAND_R + 2] - P[P_KIT + 2], k = Math.sqrt(dx * dx + dy * dy + dz * dz);
      this.set3(P, P_KIT_D, mix(P[P_KIT_D], 0.06 * Math.sin(beat * 0.5), e), mix(P[P_KIT_D + 1], 1, e), mix(P[P_KIT_D + 2], 0.05, e));
      norm(P, P_KIT_D);
      const low = Math.min(k, y);
      this.set3(P, P_KIT, x - P[P_KIT_D] * low, y - P[P_KIT_D + 1] * low, z - P[P_KIT_D + 2] * low);
      this.grip(P, -1, P[P_KIT_D], P[P_KIT_D + 1], P[P_KIT_D + 2]);
    }
    this.hand(P, -1, x, y, z, -1, -0.4, 0.1);
    if (P[P_GRIP_L + 3] < 0.5 || V[vo + V_STYLE] !== 1) {
      P[P_SHRUG_L] += 0.04 * e;
      const T = this.shoulder(P, 1);
      this.hand(P, 1, mix(P[P_HAND_L], T.rx + 0.1, e), mix(P[P_HAND_L + 1], T.ry + 0.3 + 0.12 * (1 - pump), e), mix(P[P_HAND_L + 2], T.rz + 0.1, e), 1, -0.4, 0.1);
      P[P_GRIP_L + 3] *= 1 - e;
      P[P_CURL_L] = mix(P[P_CURL_L], 0.95, e);
    }
  }

  // --- fighting ----------------------------------------------------------------------------

  /** How far a blow has come: `out` 1 as it lands and falling off, `wind` 1 while he waits, drawn back, for the next (due from the last one, or from when he closed). */
  private blow(min: number, max: number, ready: number, lands: number, held: number, back: number): { out: number; wind: number } {
    const act = this.cAct, o = this.blowOut;
    o.out = act < lands ? smooth(0, lands, act) : act < held ? 1 : 1 - smooth(held, back, act);
    const struck = act <= this.actTicks[this.s] + 1;
    const due = struck ? act : this.cAT * 60 + min - ready;
    o.wind = act < back ? 0 : smooth(min - 20, min - 3, due) * (1 - smooth(max + 12, max + 40, due));
    return o;
  }
  private blowOut = { out: 0, wind: 0 };

  /**
   * A pike (or a musket for a jab) levelled at an enemy: low on bent knees with the left foot
   * forward, the shaft drawn back as the next blow comes due, then driven home from the back leg,
   * hips first and shoulders after, the shaft running through the front hand; and a step back on guard.
   */
  private fight() {
    const P = this.P, u = this.u, V = this.vars, vo = this.cVar, musket = u === MUSKETEER;
    const { out, wind } = this.blow(BLOW_MIN[u] || 70, BLOW_MAX[u] || 110, READY_MIN[u] || 15, 4, 9, 28);
    const t = this.time, live = this.cLod < 2 ? 1 : 0;
    // Waiting on guard he shifts and feints.
    const weave = live * noise(t * 1.6, V[vo + V_SA]) * (1 - wind * 0.6) * (1 - out), feint = live * Math.max(0, Math.sin(t * 2.1 + V[vo + V_SB]) - 0.55) * 0.3 * (1 - wind) * (1 - out);
    this.feet(P, 0.13, 0.3 + 0.12 * out + 0.03 * weave, -0.14, -0.3 - 0.03 * weave, 0.1, -0.95);
    if (out > 0.02) {
      P[P_FOOT_R + 1] = mix(-0.95, -0.35, out);
      this.onToes(P, -1, 0.62 * out);
    }
    const drive = out - 0.55 * wind + 0.35 * feint;
    const z = -0.05 + 0.2 * out - 0.09 * wind + 0.02 * weave, drop = 0.09 + 0.05 * out + 0.03 * wind + 0.012 * weave;
    const lean = 0.16 + 0.24 * out - 0.04 * wind + 0.08 * feint + V[vo + V_LEAN];
    const chest = -0.62 + 0.72 * out - 0.16 * wind;
    P[P_PEL] = -0.02;
    this.trunk(P, -0.02, EASY - drop, z, -0.42 + 0.34 * out, 0.02, 0.06 + 0.1 * out, chest, 0.03, lean, 0.12 + 0.1 * weave, 0.03, 0.08 - lean * 0.35);
    P[P_SHRUG_L] = P[P_SHRUG_R] = 0.012 + 0.015 * wind;
    P[P_SKIRT] = 0.06 * out;
    // The back hand drives; the front one guides. The point is kept at his enemy's breast.
    const push = drive * 0.42, rx = (-0.2 + 0.08 * out) * this.broad, ry = 1.05 - drop * 0.5 + 0.09 * out + 0.03 * wind, rz = z - 0.12 + push;
    const fx = 0.02 + 0.03 * weave, fy = ry + 0.075 + 0.02 * weave - 0.03 * out, fz = z + (musket ? 0.35 : 0.42) + drive * 0.12;
    const dx = fx - rx, dy = fy - ry, dz = fz - rz, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    // (On guard the point looks past his enemy's shoulder; it comes in as he drives it home. A pike is held near its middle at this distance.)
    const ax = mix(0.085, 0.02, Math.max(out, wind * 0.6)) * (musket ? 0.4 : 1), ay = dy / l, az = dz / l, back = musket ? 0.3 : 2.12;
    this.kit(P, KM_FREE, rx - ax * back, ry - ay * back, rz - az * back, ax, ay, az);
    const kx = P[P_KIT_D], ky = P[P_KIT_D + 1], kz = P[P_KIT_D + 2], far = l * 0.98;
    this.hand(P, -1, rx, ry, rz, -0.7, -0.55, -0.75);
    this.hand(P, 1, rx + kx * far, ry + ky * far, rz + kz * far, 0.75, -1, 0.0);
    this.grip(P, -1, kx, ky, kz);
    this.grip(P, 1, kx, ky, kz);
  }

  /**
   * A boat hook in a fight, in both hands and never still. Half of them thrust with the point, from farther out than it looks
   * as if they could; the other half swing the iron over and down behind whoever it is, and haul him off his feet with it.
   */
  private grapple() {
    const P = this.P, V = this.vars, vo = this.cVar, { out, wind } = this.blow(BLOW_MIN[0], BLOW_MAX[0], READY_MIN[0], 4, 10, 30);
    const t = this.time, act = this.cAct, live = this.cLod < 2 ? 1 : 0, swings = V[vo + V_STYLE] >= 2 ? 1 : 0;
    // He is on his toes, and gives ground and takes it.
    const weave = live * noise(t * 2.3, V[vo + V_SA]) * (1 - wind * 0.6) * (1 - out), haul = swings * smooth(5, 17, act) * (1 - smooth(20, 40, act));
    this.feet(P, 0.13, 0.3 + 0.2 * out - 0.16 * haul + 0.05 * weave, -0.15, -0.28 - 0.05 * weave, 0.1, -0.9);
    if (out > 0.02) this.onToes(P, -1, 0.7 * out * (1 - haul));
    const z = -0.05 + 0.27 * out - 0.1 * wind - 0.3 * haul + 0.04 * weave, drop = 0.1 + 0.07 * out + 0.02 * wind + 0.05 * haul + 0.015 * weave;
    const lean = 0.2 + 0.32 * out - 0.1 * wind - 0.42 * haul + V[vo + V_LEAN], chest = -0.55 + 0.66 * out - 0.2 * wind - 0.35 * haul;
    P[P_PEL] = -0.02;
    this.trunk(P, -0.02, EASY - drop, z, -0.36 + 0.3 * out - 0.1 * haul, 0.02, 0.07 + 0.12 * out - 0.1 * haul, chest, 0.03, lean, 0.12 + 0.12 * weave, 0.03, 0.08 - lean * 0.35);
    P[P_SHRUG_L] = P[P_SHRUG_R] = 0.014 + 0.03 * wind;
    P[P_SKIRT] = 0.06 * out - 0.05 * haul;
    // The back hand at the butt end, the front one two feet up the pole. Thrusting it lies level; swinging, its iron goes up over his head and comes down.
    const rise = swings ? mix(mix(0.5, 1.28, wind), -0.06, out) : mix(mix(0.3, 0.16, wind), 0.06, out), push = swings ? 0.24 * out - 0.34 * haul - 0.06 * wind : 0.56 * out - 0.3 * wind;
    const rx = (-0.21 + 0.1 * out) * this.broad, ry = 1.02 - drop * 0.5 + 0.1 * out + swings * 0.12 * wind + 0.02 * weave, rz = z - 0.08 + push;
    const dx = mix(0.1, 0.03, out) + 0.03 * weave, dy = Math.sin(rise), dz = Math.cos(rise), back = 0.62;
    this.kit(P, KM_FREE, rx - dx * back, ry - dy * back, rz - dz * back, dx, dy, dz);
    const kx = P[P_KIT_D], ky = P[P_KIT_D + 1], kz = P[P_KIT_D + 2], far = mix(0.58, 0.36, out);
    this.hand(P, -1, rx, ry, rz, -0.8, -0.45, -0.7);
    this.hand(P, 1, rx + kx * far, ry + ky * far, rz + kz * far, 0.8, -1, 0.0);
    this.grip(P, -1, kx, ky, kz);
    this.grip(P, 1, kx, ky, kz);
  }

  /** At a gate: his pike on his back and an axe in both hands, swung over the shoulder into the planks; the blade bites, he wrenches it out. */
  private hew() {
    const P = this.P, V = this.vars, vo = this.cVar;
    const { out, wind } = this.blow(BLOW_MIN[0], BLOW_MAX[0], READY_MIN[0], 4, 13, 34);
    // How far round the axe is: 0.1 level with the ground before him, 2.5 back over his shoulder.
    const act = this.cAct, stuck = act >= 4 && act < 15 ? Math.sin(act * 2.4) * 0.03 * (1 - (act - 4) / 11) : 0;
    const round = mix(mix(0.95, 2.55, wind), 0.12, out) + stuck, k = (round - 0.12) / 2.43;
    const V0 = V[vo + V_LEAD];
    this.feet(P, 0.17, 0.24, -0.17, -0.2, 0.15, -0.6);
    if (out > 0.02) this.onToes(P, -1, 0.4 * out);
    const lean = 0.1 + 0.36 * out - 0.2 * wind + V[vo + V_LEAN], z = 0.0 + 0.07 * out - 0.06 * wind;
    this.trunk(P, 0, EASY - 0.05 - 0.09 * out + 0.01 * wind, z, -0.12 - 0.12 * wind + 0.1 * out, 0, 0.04 + 0.12 * out, -0.1 - 0.5 * wind + 0.24 * out, -0.1 * wind, lean, 0.05 + 0.2 * wind, 0, 0.1 - lean * 0.4);
    P[P_SHRUG_L] = P[P_SHRUG_R] = 0.05 * wind;
    P[P_SKIRT] = 0.07 * out - 0.04 * wind;
    const cx = -0.06 * k, cy = 1.06 + 0.56 * smooth(0, 0.9, k), cz = z + 0.5 - 0.47 * smooth(0.1, 1, k);
    const dx = -0.32 * Math.sin(clamp(k, 0, 1) * Math.PI * 0.5) + 0.03 * V0, dy = Math.sin(round), dz = Math.cos(round);
    this.kit(P, KM_HAND_BACK, cx - dx * 0.24, cy - dy * 0.24, cz - dz * 0.24, dx, dy, dz);
    // The right hand slides down the helve as it comes over.
    const up = mix(0.02, 0.22, smooth(0.2, 0.9, k));
    this.hand(P, 1, cx - dx * 0.17, cy - dy * 0.17, cz - dz * 0.17, 0.9, -0.6, 0.1);
    this.hand(P, -1, cx + dx * up, cy + dy * up, cz + dz * up, -0.9, -0.6, 0.1);
    this.grip(P, 1, dx, dy, dz);
    this.grip(P, -1, dx, dy, dz);
  }

  /** A ladder crewman's axe (or a sapper's hatchet): on guard with his left fist up, the axe back over his shoulder, a chop with his weight behind it. */
  private chop() {
    const P = this.P, u = this.u, V = this.vars, vo = this.cVar;
    const { out, wind } = this.blow(BLOW_MIN[u] || 60, BLOW_MAX[u] || 95, READY_MIN[u] || 12, 4, 10, 26);
    const live = this.cLod < 2 ? 1 : 0, weave = live * noise(this.time * 1.9, V[vo + V_SA]) * (1 - out) * (1 - 0.6 * wind);
    this.feet(P, 0.14, 0.24 + 0.1 * out, -0.15, -0.22, 0.1, -0.8);
    if (out > 0.02) this.onToes(P, -1, 0.5 * out);
    const lean = 0.13 + 0.3 * out - 0.12 * wind + V[vo + V_LEAN], z = 0.12 * out - 0.05 * wind + 0.02 * weave;
    this.trunk(P, 0.015 * weave, EASY - 0.07 - 0.07 * out - 0.01 * weave, z, -0.25 - 0.1 * wind + 0.3 * out, 0, 0.05, -0.35 - 0.4 * wind + 0.75 * out, 0.06 * out - 0.06 * wind, lean, 0.12 + 0.2 * wind - 0.15 * out, 0, 0.06 - lean * 0.35);
    P[P_SHRUG_R] = 0.05 * wind;
    P[P_SKIRT] = 0.05 * out;
    // The left fist up as a guard, thrown back as the axe comes down.
    const S = this.shoulder(P, 1);
    this.hand(P, 1, S.rx - 0.08 + 0.1 * out, S.ry - 0.12 - 0.12 * out + 0.03 * weave, S.rz + 0.32 - 0.3 * out, 0.8, -1, -0.2);
    P[P_CURL_L] = 0.95;
    // The axe goes round on an arc from behind his head to low before him.
    const a = mix(mix(1.3, 2.7, wind), 0.5, out), T = this.shoulder(P, -1), r = mix(0.44, 0.3, wind) + 0.08 * out;
    const hx = T.rx + 0.02 + 0.14 * out, hy = T.ry - Math.cos(a) * r, hz = T.rz + Math.sin(a) * r;
    this.hand(P, -1, hx, hy, hz, -0.9, -0.25, -0.3);
    const b = mix(mix(1.35, 2.5, wind), 0.02, out);
    const dx = -0.12 + 0.1 * out, dy = Math.sin(b), dz = Math.cos(b);
    this.kit(P, KM_FREE, hx - dx * 0.1, hy - dy * 0.1, hz - dz * 0.1, dx, dy, dz);
    this.grip(P, -1, dx, dy, dz);
    if (this.loaded()) this.shoulderKeg(P, 0);
  }

  // --- powder boys -------------------------------------------------------------------------------

  /** A powder boy at the foot of a gun, hauling a keg up on its rope hand over hand: feet braced, his whole weight hung on each pull in turn (HAUL_TICKS a pull). */
  private hoist() {
    const P = this.P, act = this.cAct, V = this.vars, vo = this.cVar;
    const u = (act % HAUL_TICKS) / HAUL_TICKS, hands = haulHands(act);
    this.feet(P, 0.16, 0.2, -0.16, -0.14, 0.2, -0.4);
    const n = Math.sin(TAU * u), dip = 0.05 + 0.05 * Math.cos(2 * TAU * (u - 0.2));
    this.trunk(P, 0.03 * n, EASY - 0.05 - dip, -0.07, 0.1 * n, 0.06 * n, -0.05, 0.26 * n, -0.1 * n, -0.12 + V[vo + V_LEAN] + dip * 0.8, 0, 0, -0.4);
    for (const side of [1, -1]) {
      // The rope hangs before his face; each hand reaches up, takes it and pulls down to the hip.
      const h = side > 0 ? hands.left : hands.right;
      P[side > 0 ? P_SHRUG_L : P_SHRUG_R] = 0.05 * h;
      this.hand(P, side, side * 0.02, 1.0 + h * 0.77, 0.26 - (1 - h) * 0.03, side * 0.9, -0.7, -0.2);
      this.grip(P, side, 0, 1, 0.04);
    }
  }

  // --- the masons -----------------------------------------------------------------------------

  /** A mason at work: the chisel held to the stone in his left hand, the mallet raised and brought down on it once a stroke. */
  private masonWork() {
    const P = this.P, t = this.cAct % MALLET_STROKE, V = this.vars, vo = this.cVar;
    // Raise (0..9), strike (9..14), a bounce off the chisel, rest, raise again.
    let a: number;
    if (t < 9) a = mix(1.0, 2.35, smooth(0, 9, t));
    else if (t < MALLET_HIT) a = mix(2.35, 0.95, ((t - 9) / (MALLET_HIT - 9)) ** 1.6);
    else if (t < MALLET_HIT + 6) a = 0.95 + Math.sin(((t - MALLET_HIT) / 6) * Math.PI) * 0.18;
    else a = mix(0.95, 1.0, smooth(MALLET_HIT + 6, MALLET_STROKE, t));
    const hit = t >= MALLET_HIT && t < MALLET_HIT + 5 ? 1 - (t - MALLET_HIT) / 5 : 0;
    const raise = smooth(0, 9, t) * (1 - smooth(9, MALLET_HIT, t));
    this.feet(P, 0.15, 0.18, -0.16, -0.14, 0.15, -0.45);
    const lean = 0.24 + V[vo + V_LEAN] + hit * 0.06 - raise * 0.06;
    this.trunk(P, 0.02, EASY - 0.05 - hit * 0.018, -0.02, -0.08, 0.03, 0.06, -0.06 - 0.24 * raise + 0.1 * hit, 0.02 - 0.06 * raise, lean, 0.06, 0.05, 0.28 - lean * 0.2 + hit * 0.06);
    P[P_SHRUG_R] = 0.04 * raise;
    // The chisel hand at the stone; it shifts a little between strokes.
    const shift = this.cLod === 0 ? Math.sin(this.time * 0.9 + V[vo + V_SA]) * 0.02 : 0;
    this.hand(P, 1, 0.06 + shift, 1.13 + hit * -0.015, 0.46, 0.8, -0.8, -0.2);
    this.grip(P, 1, -0.2, 0.55, -0.6);
    const S = this.shoulder(P, -1), hx = -0.17 + 0.03 * hit, hy = S.ry - Math.cos(a) * 0.42, hz = S.rz + Math.sin(a) * 0.42, b = a * 0.86 + 0.02;
    this.hand(P, -1, hx, hy, hz, -0.9, -0.4, -0.3);
    const dx = 0.32, dy = Math.sin(b), dz = Math.cos(b);
    this.kit(P, KM_FREE, hx - dx * 0.05, hy - dy * 0.05, hz - dz * 0.05, dx, dy, dz);
    this.grip(P, -1, dx, dy, dz);
  }

  /** 3.7: a mason at a fire: the bucket flung up and out, down again, dipped, lifted to the hip, swung back, and flung. */
  private throwWater() {
    const P = this.P, V = this.vars, vo = this.cVar;
    const t = this.cAct % BUCKET;
    // How far each part of it has come (0..1): out at the end of the throw, down at the trough, back behind the hip.
    const out = Math.max(t < 11 ? 1 : 1 - smooth(11, 33, t), smooth(BUCKET - 10, BUCKET, t));
    const low = smooth(36, 54, t) * (1 - smooth(BUCKET - 60, BUCKET - 36, t));
    const back = smooth(BUCKET - 28, BUCKET - 11, t) * (1 - smooth(BUCKET - 10, BUCKET - 4, t));
    const lean = 0.1 + V[vo + V_LEAN] + 0.62 * low - 0.16 * back + 0.12 * out;
    this.feet(P, 0.17, 0.24, -0.16, -0.24, 0.15, -0.5);
    if (out > 0.02) this.onToes(P, -1, 0.4 * out);
    this.trunk(P, 0, EASY - 0.05 - 0.24 * low - 0.02 * back, 0.05 * out - 0.04 * back - 0.08 * low, -0.25 * back + 0.1 * out, 0, 0.05 + 0.3 * low, -0.5 * back + 0.2 * out, 0, lean, 0.25 * back, 0, 0.18 * low - 0.35 * out);
    const x = -0.24 * back, y = 0.9 - 0.52 * low - 0.06 * back + 0.62 * out, z = 0.34 + 0.12 * low - 0.44 * back + 0.4 * out;
    // Both hands to it, one at the rim and one under it. (Held upright, its mouth goes over as it is flung.)
    this.keg(P, x, y, z, 0, Math.PI / 2, 1.35 * out - 0.35 * back);
    this.hand(P, 1, x + 0.17, y + 0.06, z - 0.04, 0.8, -0.4, -0.5);
    this.hand(P, -1, x - 0.16, y - 0.12 + 0.1 * low, z - 0.06, -0.8, -0.5, -0.5);
    P[P_CURL_L] = P[P_CURL_R] = 0.6;
    P[P_KIT_M] = KM_BELT;
  }

  // --- ladder crews and climbers ------------------------------------------------------------------

  /** Carrying the ladder on the right shoulder: both hands up on its rails, bent under it, a heavier, shorter step. */
  private carry() {
    const P = this.P, g = this.cG;
    if (g < 0.999) this.standing(P);
    if (g > 0.001) {
      this.clean(this.Q);
      this.walking(this.Q, 0);
      this.between(P, 0, this.Q, g, P);
    }
    // (It rides steady at 1.52 m: the shoulders go up and down under it.)
    P[P_PEL + 1] -= 0.03;
    P[P_CHE_A] = P[P_CHE_A] * 0.4 - 0.05;
    P[P_CHE_A + 1] = -0.1;
    P[P_CHE_A + 2] += 0.06;
    P[P_TOR_A + 2] += 0.03;
    this.set3(P, P_HEAD_A, 0.12, -0.16, 0.08);
    P[P_SHRUG_R] = 0.03;
    this.hand(P, -1, -0.44, 1.585, 0.1, -0.8, -0.6, -0.3);
    this.hand(P, 1, -0.07, 1.56, 0.3, 0.7, -1, 0.1);
    this.grip(P, -1, 0, 0.1, 1);
    this.grip(P, 1, 0, 0.1, 1);
    P[P_KIT_M] = this.slung();
    P[P_KEG_ON] = 0;
    P[P_SCALE] = 1;
  }

  /** Raising a ladder: down on their hams for the heave, up with it to the chest, over the head, and walked up against the wall at arm's length (2 s). */
  private raise() {
    const P = this.P, k = clamp(this.cAT / 2, 0, 1);
    // Hands follow the ladder: low at first, overhead at about two thirds, then pushed forward.
    const lift = smooth(0.12, 0.62, k), push = smooth(0.6, 0.95, k), crouch = (1 - smooth(0.08, 0.52, k)) * smooth(0, 0.1, k);
    const shake = Math.sin(this.time * 31 + this.s) * 0.006 * Math.sin(Math.PI * clamp(k * 1.2, 0, 1)) * (this.cLod === 0 ? 1 : 0);
    const hy = mix(0.58, 1.88, lift) + push * 0.02 + shake, hz = mix(0.26, 0.24, lift) + push * 0.26;
    this.feet(P, 0.16, 0.22 + 0.06 * push, -0.17, -0.26, 0.15, -0.5);
    if (push > 0.02) this.onToes(P, -1, 0.65 * push);
    const lean = mix(0.62, -0.1, lift) + push * 0.36;
    this.trunk(P, 0, EASY - 0.03 - crouch * 0.33 - 0.02 * push, -crouch * 0.12 + push * 0.12, 0, 0, 0.25 * crouch + 0.1 * push, 0.05 * push, 0, lean, 0, 0, -0.35 * lift + 0.05);
    P[P_SHRUG_L] = P[P_SHRUG_R] = 0.06 * lift;
    for (const side of [1, -1]) {
      this.hand(P, side, side * 0.2, hy + (side < 0 ? 0.03 : 0), hz, side * 0.8, -0.9 + 0.5 * crouch, -0.2);
      this.grip(P, side, -side, 0, 0, 0.75);
    }
    P[P_KIT_M] = this.slung();
    P[P_SCALE] = 1;
  }

  /**
   * Up a ladder (it leans at about 71 degrees, its rung line 0.22 m in front
   * of his feet): hand over hand on the rungs, feet stepping up in turn, the
   * body at arm's length; each limb holds still against the ladder while
   * the body rises past it, then moves up two rungs.
   */
  private ladder() {
    const P = this.P;
    // Climb cycle: one per metre along the ladder; each limb moves once a cycle, two rungs up.
    const c = (this.cY - this.cGround) / 0.944;
    for (let limb = 0; limb < 4; limb++) {
      const handLimb = limb < 2;
      const side = limb % 2 === 0 ? 1 : -1;
      // Diagonal pairs move together: the left hand with the right foot.
      const off = handLimb ? (side > 0 ? 0 : 0.5) : side > 0 ? 0.5 : 0;
      const uu = frac(c + off);
      // (Rungs are half a metre apart from 0.35 m up: a hand closes on one, a sole stands on one.)
      const top = handLimb ? 1.85 * 0.944 : 0.35 * 0.944 + 0.024;
      let h: number, outz = 0, up = 0;
      if (uu < 0.5) h = top - 0.944 * uu;
      else {
        const w = (uu - 0.5) / 0.5;
        h = top - 0.472 + 0.472 * w * w * (3 - 2 * w);
        up = Math.sin(Math.PI * w);
        outz = up * (handLimb ? 0.08 : 0.12);
      }
      const lz = 0.22 + 0.348 * h;
      if (handLimb) {
        this.hand(P, side, side * 0.17, h, lz - 0.02 - outz, side * 0.9, -0.7, -0.35);
        this.grip(P, side, -side, 0, 0, 0.95 - 0.6 * up);
        P[side > 0 ? P_SHRUG_L : P_SHRUG_R] = 0.06 * smooth(1.35, 1.7, h);
      } else {
        const f = side > 0 ? P_FOOT_L : P_FOOT_R;
        this.set3(P, side > 0 ? P_ANK_L : P_ANK_R, side * 0.12, h + ANKLE, lz - 0.07 - outz);
        P[f] = -0.12 + 0.55 * up;
        P[f + 1] = side * 0.2;
      }
    }
    // The body parallel to the ladder, off it; it swings over the leg that pushes, and the shoulder of the hand that reaches goes up.
    const sway = Math.sin(TAU * (c + 0.05)), py = 0.82 + 0.018 * Math.cos(2 * TAU * c);
    this.trunk(P, -sway * 0.045, py, 0.22 + 0.348 * py - 0.38, sway * 0.1, -sway * 0.1, 0.34, -sway * 0.16, sway * 0.13, 0.3, sway * 0.06, sway * 0.04, -0.3 + 0.05 * Math.sin(TAU * c * 0.5));
    P[P_SKIRT] = -0.12;
    P[P_KIT_M] = this.slung();
    P[P_SCALE] = 1;
  }

  /** Down the rope inside the wall, facing it: hand under hand, legs round the rope, sliding fast. */
  private rope() {
    const P = this.P;
    const c = (this.cY - this.cGround) / 0.9;
    for (let side = 1; side >= -1; side -= 2) {
      const uu = frac(c + (side > 0 ? 0 : 0.5));
      // Each hand holds while the body slides down past it (so it rises against him), then moves down below the other.
      let h: number;
      if (uu < 0.5) h = 1.5 + 0.35 * (uu / 0.5);
      else {
        const w = (uu - 0.5) / 0.5;
        h = 1.85 - 0.35 * w * w * (3 - 2 * w);
      }
      this.hand(P, side, side * 0.02, h, 0.2, side * 0.9, -0.7, -0.2);
      this.grip(P, side, 0, 1, 0);
      P[side > 0 ? P_SHRUG_L : P_SHRUG_R] = 0.05;
    }
    // Legs round the rope: knees forward and bent, feet crossed on it.
    this.set3(P, P_ANK_L, 0.04, 0.3, 0.17);
    this.set3(P, P_ANK_R, -0.04, 0.2, 0.13);
    P[P_FOOT_L] = P[P_FOOT_R] = 0.6;
    P[P_FOOT_L + 1] = -0.4;
    P[P_FOOT_R + 1] = 0.4;
    const swing = 0.08 * Math.sin(this.time * 1.7 + this.s);
    this.trunk(P, 0.02 * swing, 0.92, -0.1, swing, 0, -0.16, swing, 0, -0.06, 0.3 * Math.sin(this.time * 0.8), 0, 0.3);
    P[P_SKIRT] = 0.1;
    P[P_KIT_M] = this.slung();
    P[P_SCALE] = 1;
  }

  // --- sappers ----------------------------------------------------------------------------------

  /**
   * Setting the keg (75 ticks): he kneels and swings it off his shoulder to
   * stand against the wall, packs it, strikes a light, lights the fuse and
   * starts to rise; the keg is where the burning one will stand.
   */
  private plant() {
    const P = this.P;
    const t = this.cAct;
    const kneel = smooth(0, 14, t) * (1 - smooth(69, 75, t) * 0.5);
    // Feet: left forward, flat; right knee down behind, on its toes.
    this.feet(P, 0.14, mix(0.04, 0.22, kneel), -0.13, mix(-0.06, -0.42, kneel), 0.2, -0.1);
    this.onToes(P, -1, 1.0 * kneel);
    const lean = mix(0.1, 0.42, kneel);
    this.trunk(P, 0, EASY - kneel * 0.44, -kneel * 0.1, 0, 0, 0.1 * kneel, 0, 0, lean, 0, 0, 0.3 * kneel);
    // The keg: off the left shoulder (lying along it) to standing on the ground in front.
    const S = this.shoulder(P, 1);
    const down = smooth(2, 16, t);
    const kx = mix(S.rx + 0.075, 0, down), ky = mix(S.ry + 0.265, 0.23, down), kz = mix(S.rz - 0.03, 0.34, down);
    const arc = Math.sin(down * Math.PI) * 0.16;
    this.keg(P, kx, ky + arc, kz + arc * 0.5, mix(Math.PI / 2, 0, down), mix(0, Math.PI / 2, down), 0);
    // Hands: on the keg as it comes down and while he packs it, then flint and steel, then the fuse.
    // Each step eases into the next over a few ticks.
    const pack = t > 18 ? Math.sin((t - 18) * 0.7) * 0.03 : 0;
    const strike = t > 40 ? Math.abs(Math.sin((t - 40) * 0.9)) * 0.07 : 0;
    const w1 = smooth(37, 42, t), w2 = smooth(55, 60, t), w3 = smooth(68, 73, t);
    // On the keg; striking a light over the fuse (the right hand strikes down on the left); the light held to the fuse on top; rising.
    // (On the ground it is held by its upper rim.)
    const rim = 0.05 + 0.2 * down;
    const lx = mix(mix(mix(kx + 0.2 - 0.03 * down, 0.04, w1), 0.18, w2), 0.22, w3);
    const ly = mix(mix(mix(ky + arc + rim, 0.66, w1), 0.5, w2), 0.75, w3);
    const lz = mix(mix(mix(kz + arc * 0.5 - 0.05 + pack, 0.3, w1), 0.16, w2), 0.08, w3);
    const rx = mix(mix(mix(kx - 0.2 + 0.03 * down, -0.04, w1), -0.02, w2), -0.2, w3);
    const ry = mix(mix(mix(ky + arc + rim, 0.7 + strike, w1), 0.52, w2), 0.8, w3);
    const rz = mix(mix(mix(kz + arc * 0.5 - 0.05 - pack, 0.28, w1), 0.33, w2), 0.1, w3);
    this.hand(P, 1, lx, ly, lz, 0.9, -0.3, -0.4);
    this.hand(P, -1, rx, ry, rz, -0.9, -0.3, -0.4);
    P[P_CURL_L] = P[P_CURL_R] = mix(0.35, 0.8, w1);
    P[P_KIT_M] = this.slung();
  }

  // --- musketeers --------------------------------------------------------------------------------

  /**
   * Aiming and firing, and the reload between shots (act counts from the
   * shot; a reload takes at least 255 ticks, then 30 of aiming): the kick,
   * down to the ground, a cartridge bitten and poured, the ramrod drawn,
   * three strokes, the rod back, the pan primed, up to the shoulder, aim.
   */
  private aim() {
    const P = this.P, V = this.vars, vo = this.cVar;
    const t = this.cAct;
    const kick = t < RECOIL ? Math.sin((t / RECOIL) * Math.PI) * (1 - t / RECOIL) : 0;
    // Down to the reload (butt grounded), up to make ready, then present: to the shoulder again.
    const down = smooth(14, 36, t);
    const ready = smooth(166, 196, t);
    const present = smooth(196, 230, t);
    const lower = down * (1 - present);
    const aimW = 1 - lower;
    // Feet: side-on, left forward; at the reload he stands easier.
    this.feet(P, 0.13, mix(0.24, 0.1, lower), mix(-0.13, -0.15, lower), mix(-0.2, -0.06, lower), 0.05, mix(-1.1, -0.4, lower));
    const sway = this.cLod < 2 ? noise(this.time * 0.9, V[vo + V_SA]) : 0;
    const breath = Math.sin(this.time * 1.6 + V[vo + V_SB]);
    const ram = t >= 90 && t < 150 ? 0.5 - 0.5 * Math.cos(TAU * frac((t - 90) / 20)) : 0;
    const lean = mix(0.12 - kick * 0.24, 0.12 + 0.09 * ram, lower) + V[vo + V_LEAN] * 0.5;
    this.trunk(P, 0.02 * aimW, EASY - 0.025 * aimW - lower * (0.01 + 0.03 * ram), 0.03 * aimW - kick * 0.05, -0.45 * aimW, 0, 0.03, -0.72 * aimW + 0.004 * sway, 0.02 * aimW, lean, mix(0.0, 0.06, lower), mix(0.2, 0, lower) - kick * 0.1, mix(0.06, 0.24 + 0.05 * ram, lower) - kick * 0.2);
    P[P_SHRUG_R] = 0.035 * aimW;
    P[P_SHRUG_L] = 0.02 * aimW;
    // Aimed: the butt at the right shoulder, the barrel along the left hand at the mark.
    const S = this.shoulder(P, -1);
    const ax = S.rx + 0.05, ay = S.ry - 0.005 + kick * 0.05 + 0.006 * breath * aimW, az = S.rz + 0.06 - kick * 0.1;
    const apitch = -0.03 - kick * 0.35 + 0.006 * sway;
    const adx = 0.02 - 0.004 * sway, ady = Math.sin(-apitch), adz = Math.cos(apitch);
    // At the reload: the musket upright in front of his right side, butt on the ground.
    const rdx = 0.02, rdy = 1, rdz = 0.1;
    // Make ready: across the waist, muzzle up and forward.
    const mdx = 0.15, mdy = 0.7, mdz = 0.7;
    const dx = mix(mix(mix(adx, rdx, down), mdx, ready), adx, present), dy = mix(mix(mix(ady, rdy, down), mdy, ready), ady, present), dz = mix(mix(mix(adz, rdz, down), mdz, ready), adz, present);
    const bx = mix(mix(mix(ax, -0.03, down), -0.13, ready), ax, present), by = mix(mix(mix(ay, 0.02, down), 0.82, ready), ay, present), bz = mix(mix(mix(az, 0.2, down), 0.02, ready), az, present);
    this.kit(P, KM_FREE, bx, by, bz, dx, dy, dz);
    const ux = P[P_KIT_D], uy = P[P_KIT_D + 1], uz = P[P_KIT_D + 2];
    // Hands: the left supports the barrel, the right at the lock; the reload is the right hand's work.
    const la = mix(mix(0.6, 1.05, smooth(0.7, 1, down)), 0.56, ready);
    this.hand(P, 1, bx + ux * la, by + uy * la - 0.01, bz + uz * la, 0.7, -1, -0.1);
    this.grip(P, 1, ux, uy, uz, 0.8);
    let rx = bx + ux * 0.3, ry = by + uy * 0.3 - 0.03 * aimW, rz = bz + uz * 0.3;
    let curl = 0.9, held = 1;
    const muzzle = 1.43;
    const mx = bx + ux * muzzle, my = by + uy * muzzle, mz = bz + uz * muzzle;
    if (lower > 0.5 && t >= 36 && t < 196) {
      // The reload, with the musket grounded (the muzzle about at his chin).
      let ramrod = 0;
      held = 0;
      if (t < 48) {
        // To the cartridge box at his right hip.
        const k = smooth(36, 46, t);
        rx = mix(rx, -0.2, k);
        ry = mix(ry, 0.95, k);
        rz = mix(rz, 0.02, k);
      } else if (t < 56) {
        // Bite it open.
        const k = smooth(48, 54, t);
        rx = mix(-0.2, -0.05, k);
        ry = mix(0.95, 1.6, k);
        rz = mix(0.02, 0.22, k);
      } else if (t < 74) {
        // Pour it down the barrel.
        const k = smooth(56, 62, t);
        rx = mix(-0.05, mx - 0.02, k);
        ry = mix(1.6, my + 0.1 + Math.sin(t * 1.3) * 0.015 * k, k);
        rz = mix(0.22, mz, k);
      } else if (t < 90) {
        // Draw the ramrod from under the barrel.
        const k = smooth(74, 80, t), k2 = smooth(80, 90, t);
        rx = mx - 0.04;
        ry = mix(mix(my + 0.1, by + uy * 0.9, k), my + 0.6, k2);
        rz = mz + 0.03;
        ramrod = k2;
        curl = 0.8;
      } else if (t < 150) {
        // Ram it home: three strokes.
        rx = mx;
        ry = my + 0.06 + (1 - ram) * 0.36;
        rz = mz;
        ramrod = 1;
      } else if (t < 166) {
        // Back under the barrel.
        const k = smooth(150, 158, t), k2 = smooth(158, 166, t);
        rx = mx - 0.04;
        ry = mix(mix(my + 0.42, my + 0.6, k), by + uy * 0.9, k2);
        rz = mz + 0.03;
        ramrod = 1 - k2;
      }
      if (ramrod > 0.02) {
        // The rod from the hand down into the barrel (it goes in as the hand comes down).
        P[P_ROD_ON] = 1;
        this.set3(P, P_ROD_D, ux, uy, uz);
        const len = 1.0;
        this.set3(P, P_ROD, rx - ux * len, ry - uy * len, rz - uz * len);
      }
    } else if (ready > 0.3 && present < 0.6) {
      // Priming the pan and cocking: the right hand at the lock.
      rx = bx + ux * 0.5 - 0.05;
      ry = by + uy * 0.5 + 0.03;
      rz = bz + uz * 0.5;
      held = 0.4;
    }
    this.hand(P, -1, rx, ry, rz, -0.9, mix(-0.5, -1, lower), -0.3);
    this.grip(P, -1, ux, uy, uz, curl);
    P[P_GRIP_R + 3] = held;
  }

  /**
   * The same with a crossbow, in the same time: the shot, which hardly moves him; its nose down on the grass and his foot in
   * the stirrup; he bends, takes the string in both hands and comes up with it; a quarrel from his belt, and up again.
   */
  private shootBow() {
    const P = this.P, V = this.vars, vo = this.cVar, t = this.cAct;
    const kick = t < 10 ? Math.sin((t / 10) * Math.PI) * (1 - t / 10) : 0;
    const down = smooth(12, 40, t) * (1 - smooth(176, 208, t)), up = 1 - down;
    // How far he is bent over it, and how far the string has come up with him.
    const bend = smooth(40, 62, t) * (1 - smooth(74, 128, t)), laid = smooth(128, 150, t) * (1 - smooth(172, 184, t));
    this.feet(P, mix(0.13, 0.05, down), mix(0.24, 0.27, down), mix(-0.13, -0.17, down), mix(-0.2, -0.12, down), 0.05, mix(-1.1, -0.35, down));
    const sway = this.cLod < 2 ? noise(this.time * 0.9, V[vo + V_SA]) : 0, breath = Math.sin(this.time * 1.6 + V[vo + V_SB]), strain = bend * (t > 62 ? 1 : 0) * 0.01 * Math.sin(t * 1.9);
    const lean = mix(0.14 - kick * 0.07, 0.2 + 0.68 * bend, down) + V[vo + V_LEAN] * 0.5;
    this.trunk(P, 0.02 * up, EASY - 0.03 * up - down * (0.03 + 0.17 * bend), 0.03 * up - kick * 0.02 - 0.13 * bend * down, -0.45 * up, 0, 0.03 + 0.34 * bend * down, -0.72 * up + 0.004 * sway, 0.02 * up, lean, 0.06 * down, 0.2 * up, mix(0.07, 0.34 - 0.1 * bend, down));
    P[P_SHRUG_R] = 0.035 * up;
    P[P_SHRUG_L] = 0.02 * up;
    // At his shoulder; or on end before him, butt up, held against his knee.
    const S = this.shoulder(P, -1), ax = S.rx + 0.05, ay = S.ry - 0.005 + 0.006 * breath * up + kick * 0.012, az = S.rz + 0.07 - kick * 0.03, pitch = -0.03 + 0.006 * sway - kick * 0.06;
    this.kit(P, KM_FREE, mix(ax, 0.035, down), mix(ay, 0.935, down), mix(az, 0.25, down), mix(0.02 - 0.004 * sway, 0.0, down), mix(-Math.sin(pitch), -1, down), mix(Math.cos(pitch), 0.1, down));
    const bx = P[P_KIT], by = P[P_KIT + 1], bz = P[P_KIT + 2], ux = P[P_KIT_D], uy = P[P_KIT_D + 1], uz = P[P_KIT_D + 2];
    // Aiming, one hand under the stock and one at the tricker; spanning it, both on the string, from low down up to the nut.
    const pull = mix(0.62, 0.42, smooth(64, 104, t)) - strain, both = smooth(40, 58, t) * (1 - smooth(112, 130, t));
    const at = (k: number, off: number): [number, number, number] => [bx + ux * k + off, by + uy * k, bz + uz * k];
    const [lx, ly, lz] = at(0.5, 0.0), [rx, ry, rz] = at(0.24, 0.0), [sx, sy, sz] = at(pull, 0.0);
    this.hand(P, 1, mix(lx, sx + 0.075, both), mix(ly - 0.02 * up, sy, both), mix(lz, sz + 0.05, both), 0.8, mix(-1, -0.3, both), mix(-0.1, -0.7, both));
    this.grip(P, 1, mix(ux, 1, both), mix(uy, 0, both), mix(uz, 0, both), 0.85);
    // (The quarrel: from his belt to the groove.)
    const quarrel = smooth(128, 138, t) * (1 - smooth(140, 156, t)) * laid;
    this.hand(P, -1, mix(mix(rx, sx - 0.075, both), -0.22, quarrel), mix(mix(ry - 0.02 * up, sy, both), 0.96, quarrel), mix(mix(rz, sz + 0.05, both), 0.02, quarrel), -0.85, mix(-0.6, -0.3, both), mix(-0.3, -0.7, both));
    this.grip(P, -1, mix(ux, -1, both), mix(uy, 0, both), mix(uz, 0, both), 0.85);
    P[P_GRIP_R + 3] = 1 - quarrel;
  }

  // --- the bones ----------------------------------------------------------------------------

  /** The pose into the world: every bone (the skeleton's work), then what he carries. */
  private solve(s: number, x: number, y: number, z: number, yaw: number) {
    const P = this.pose, o = s * POSE_N, X = this.xf, xo = s * XF_N, K = this.skeleton, u = this.unit[s], broad = this.broad;
    K.solve(P, o, x, y, z, yaw, X, xo);
    let shows = 0;
    const mode = P[o + P_KIT_M], long = u === PIKEMAN || u === MUSKETEER;
    if (mode === KM_FREE || mode === KM_HAND_BACK) {
      const tool = mode === KM_HAND_BACK;
      this.along(!tool && u === MUSKETEER, P[o + P_KIT_D], P[o + P_KIT_D + 1], P[o + P_KIT_D + 2]);
      K.put(0, P[o + P_KIT], P[o + P_KIT + 1], P[o + P_KIT + 2], xo + (tool ? XF_TOOL : XF_KIT));
      shows |= tool ? SHOW_TOOL : SHOW_KIT;
    } else if (mode === KM_HAND) {
      // Out of the fist past the thumb, tilted at the wrist.
      const h = xo + BONE.handR * XF_STRIDE, k = xo + XF_KIT, g = MAN.handSize * X[xo + XF_SCALE];
      K.qx = X[h + 3];
      K.qy = X[h + 4];
      K.qz = X[h + 5];
      K.qw = X[h + 6];
      K.rot(0.034 * g * broad, -0.052 * g, -0.05);
      X[k] = X[h] + K.rx;
      X[k + 1] = X[h + 1] + K.ry;
      X[k + 2] = X[h + 2] + K.rz;
      turnOwn(K, 0, Math.PI / 2 + P[o + P_KIT_T]);
      X[k + 3] = K.qx;
      X[k + 4] = K.qy;
      X[k + 5] = K.qz;
      X[k + 6] = K.qw;
      shows |= SHOW_KIT;
    } else if (mode === KM_BELT && !long) {
      // Hanging at the right hip, head up, following the hips.
      euler(P[o + P_PEL_A], P[o + P_PEL_A + 1], P[o + P_PEL_A + 2], K);
      K.rot(-0.2 * broad, -0.4, 0.0);
      const bx = P[o + P_PEL] + K.rx, by = P[o + P_PEL + 1] + K.ry, bz = P[o + P_PEL + 2] + K.rz;
      K.rot(0.0, 1, 0.14);
      this.along(false, K.rx, K.ry, K.rz);
      K.put(0, bx, by, bz, xo + XF_KIT);
      shows |= SHOW_KIT;
    }
    if ((mode === KM_BACK || mode === KM_HAND_BACK) && long) {
      // Slung across his back: butt low on the right, point (or muzzle) up past the left shoulder.
      const musket = u === MUSKETEER;
      euler(P[o + P_CHE_A], P[o + P_CHE_A + 1], P[o + P_CHE_A + 2], K);
      const cx = P[o + P_PEL], cy = P[o + P_PEL + 1] + 0.3, cz = P[o + P_PEL + 2] + Math.sin(P[o + P_TOR_A + 2]) * 0.3;
      // (Behind his shield, if his people carry one there, or his rope.)
      const people = this.people[this.team[s] & 1];
      K.rot(musket ? -0.27 : -0.42, musket ? -0.45 : -0.95, people === "graniteborn" ? -0.34 : people === "rope" ? -0.29 : -0.215);
      const bx = cx + K.rx, by = cy + K.ry, bz = cz + K.rz;
      K.rot(0.32, 0.94, -0.06);
      this.along(musket, K.rx, K.ry, K.rz);
      K.put(0, bx, by, bz, xo + XF_KIT);
      shows |= SHOW_KIT;
    }
    if (P[o + P_KEG_ON] > 0.5 && (u === POWDER_BOY || u === MASON || (u === SAPPER && !this.kegless.has(this.id[s])))) {
      euler(P[o + P_KEG_A], P[o + P_KEG_A + 1], P[o + P_KEG_A + 2], K);
      K.put(0, P[o + P_KEG], P[o + P_KEG + 1], P[o + P_KEG + 2], xo + XF_KEG);
      shows |= SHOW_KEG;
    }
    if (P[o + P_ROD_ON] > 0.5 && u === MUSKETEER) {
      this.along(false, P[o + P_ROD_D], P[o + P_ROD_D + 1], P[o + P_ROD_D + 2]);
      K.put(0, P[o + P_ROD], P[o + P_ROD + 1], P[o + P_ROD + 2], xo + XF_ROD);
      shows |= SHOW_ROD;
    }
    this.shows[s] = shows;
  }

  /** What is made along +y (an axe with its edge to +z) laid along a direction, its edge away from him; or a musket, made along +z, its lock up. */
  private along(musket: boolean, dx: number, dy: number, dz: number) {
    const K = this.skeleton;
    if (!musket) {
      frame(dx, dy, dz, 0, -dz - 0.05, dy, K);
      return;
    }
    // Up, squared to the barrel.
    const d = dy, uy = 1 - dy * d, ux = -dx * d, uz = -dz * d;
    if (uy > 0.02) frame(ux, uy, uz, dx, dy, dz, K);
    else frame(0, 0, -1, dx, dy, dz, K);
  }
}

/** Whether a pikeman carries his company's colours on his pike (about one of a wave's eight: their ids follow one another). */
export function leads(id: number, unit: number): boolean {
  return unit === PIKEMAN && id % 9 === 4;
}

/** Whether it is a woman: some of every nation's people are, of the nation of rope one in three (and nobody was before there were nations; a powder boy is a boy). */
export function isWoman(id: number, unit: number, people: NationName | null): boolean {
  return people !== null && unit !== POWDER_BOY && hash01(id, 41) < (people === "rope" ? 0.35 : 0.28);
}

/** A nation's people against a man as he is built: how tall they are and how much that varies, how broad a man and a woman are for their height and how much that does. */
const BUILT: Record<NationName, { tall: number; taller: number; man: number; woman: number; broader: number }> = {
  ashwright: { tall: 0.985, taller: 0.7, man: 0.94, woman: 0.9, broader: 0.07 },
  graniteborn: { tall: 0.865, taller: 0.65, man: 1.24, woman: 1.13, broader: 0.11 },
  rope: { tall: 0.945, taller: 0.8, man: 0.845, woman: 0.81, broader: 0.06 },
};

/** How tall a man is against the others, by his id (a powder boy is a boy): the Ashwright are tall, the hill people short, the nation of rope anything in between. */
export function sizeOf(id: number, unit: number, people: NationName | null = null): number {
  const h = hash01(id, 1) * 0.075 + hash01(id, 19) * 0.065, boy = unit === POWDER_BOY ? 0.86 : 1;
  if (!people) return (0.93 + h) * boy;
  return (BUILT[people].tall + h * BUILT[people].taller) * boy * (isWoman(id, unit, people) ? 0.955 : 1);
}

/** How broad he is for his height (1: as a man is built; the shader and the skeleton draw him out sideways and front to back by it): the Ashwright are lean, the hill people as broad as their doors, the nation of rope all sinew. */
export function breadthOf(id: number, unit: number, people: NationName | null): number {
  if (!people) return 1;
  const B = BUILT[people];
  return (isWoman(id, unit, people) ? B.woman : B.man) + B.broader * hash01(id, 42);
}
