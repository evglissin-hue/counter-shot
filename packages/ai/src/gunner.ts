// The AI's gunner: it rides one gun at a time, like you, and its other guns
// fire on their own. It lays the gun with the same flight prediction the aim
// help uses (still air), held off for as much of the wind as its level reads
// (all of it while its men have the hill), plus an error: a new target's first shot is off by
// the level's first error, every shot adds the hand's noise, and each landing
// it sees takes a share of the miss out of its aim, so the wind and its eye
// are corrected away over a few shots (as you do with your trail and landing
// marker). The barrel turns at the gun's own rates, it waits for the reload,
// and it waits to see where a shot came down before it fires again.

import { BOLT, BRIDGES, BUILDING_KINDS, CASTLE_SHAPE, crewPostXZ, GIANT_GAIT, HILL, HILL_MEN, isBolt, isLine, Limb, Load, ofLogs, roundDef, SMOKE, keepStructure, MID_Z, ORGAN_KINDS, MUSTER, PLOTS, REGISTER, SLOTS_PER_CASTLE, shotCost, structureList, tinder, WAGON, weaponOf, type AiLevel, type Emplacement, type Round, type WeaponDef, type WeaponKind, GIANT_AIM } from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt, Rng } from "@keepfall/core";
import { BoltOn, CartState, GiantMode, clampAim, clearOfCastle, DEFAULT_SIM, holdOff, LineOn, LineState, MinionState, Role, solveAim, Spin, StaticState, stepAim, type AimSolution, type AimState, type Air, type Line } from "@keepfall/sim";
import { firstSlot, type Match, type MatchInput } from "@keepfall/rules";
import * as V from "./view";

/** What a shot is for. */
export const enum Aim {
  Keep = 1,
  Crowd = 2,
  Breach = 3,
  /** 3.4: opening the way to the enemy keep's foot (its gate's leaves, or the foot of its front wall in line with the keep). */
  Open = 4,
  /** 3.4: cutting the enemy keep (a point on its foot, or a shell at the foot of the face being cut). */
  Cut = 5,
  /** 3.5: the enemy's bell (a shell on the tower top, or the long gun at its frame). */
  Bell = 6,
  /** 3.5: the enemy's crane (a shell on its wheel, or the long gun at its jib). */
  Crane = 7,
  /** 3.5: the enemy's signal mast (a shell on the roof by its foot, or the long gun at its yard). */
  Mast = 8,
  /** 3.7: a smoke shell on its own men (or before its own gate). */
  Veil = 9,
  /** A shell on an enemy building: + its plot. */
  Raid = 10,
  Masons = 20,
  /** 5.5: a castle of logs, with something that burns: its keep's front, its front towers (on -x and on +x). */
  Timber = 21,
  /** After M5: an enemy gun, its crew swept off its wall or its pit shelled: + its emplacement. */
  Gun = 30,
  /** 5.2: a wagon on the enemy's pay road (or one of its own in the enemy's hands). */
  Wagon = 60,
  /** 5.4: a giant, at his legs: + who he is (by thirties). */
  Giant = 61,
  /** 5.9: the other side's men on the hill, or on their way up it. */
  Hill = 95,
  /** 5.5: a rope that is fast in something of its own. */
  Rope = 96,
  /** 3.2: ranging a spot of ground to mark: + the spot's number (see spots()). */
  Range = 100,
}

/** The kinds of target shots are counted by (for tools): Aim.Raid + plot counts as "raid", Aim.Gun + emplacement as "gun". */
export const AIM_GROUPS = ["keep", "crowd", "breach", "raid", "masons", "gun", "range", "open", "cut", "bell", "crane", "mast", "veil", "wagon", "giant", "hill", "timber", "rope"] as const;

/** The index in AIM_GROUPS of a target's key. */
function aimGroup(key: number): number {
  if (key >= Aim.Bell && key <= Aim.Veil) return 9 + key - Aim.Bell;
  if (key === Aim.Cut) return 8;
  if (key === Aim.Open) return 7;
  if (key >= Aim.Range) return 6;
  if (key === Aim.Rope) return 17;
  if (key >= Aim.Timber && key < Aim.Timber + 3) return 16;
  if (key === Aim.Wagon) return 13;
  if (key === Aim.Hill) return 15;
  if (key >= Aim.Giant) return 14;
  if (key >= Aim.Gun) return 5;
  if (key >= Aim.Masons) return 4;
  if (key >= Aim.Raid) return 3;
  if (key === Aim.Breach) return 2;
  if (key === Aim.Crowd) return 1;
  return 0;
}

interface Target {
  /** What it is (Aim, a raid with its plot): a new key is a new target, whose first shot carries the eye's first error. */
  key: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  /** 5.2: a wagon: x and z are a place on its way, and the shot goes when it will be there as the shot comes down. */
  cart?: number;
  /** 5.5: a giant, by the foot he stands on: the shot goes when it will find him still standing on it. */
  foot?: number;
}

/** How the gun is laid for its next shot, and the still-air aim for the point it wants (to learn from the landing). */
interface Lay {
  yaw: number;
  pitch: number;
  charge: number;
  sYaw: number;
  sPitch: number;
  x: number;
  y: number;
  z: number;
  /** Seconds the shot is on its way. */
  time: number;
}

/** A shot of its own in the air, waiting to see where it comes down. */
interface InFlight {
  emp: number;
  tick: number;
  lobbed: boolean;
  x: number;
  y: number;
  z: number;
  sYaw: number;
  sPitch: number;
  /** 3.2: the ground this shot was laid for, if a landing there may be marked (a road spot, an enemy gun, the foot of the wall it breaches). */
  mark: { x: number; z: number; kind: "road" | "gate" | "gun" | "wall"; spot: number } | null;
}

/** What it has learned about a gun: how far off its aim runs (the wind, its eye), and the target that is for. */
interface Offset {
  yaw: number;
  pitch: number;
  x: number;
  z: number;
  key: number;
}

/** 3.4: a point on the foot of a keep it may cut at (one for each piece, on its outward face). */
interface Cand {
  id: number;
  course: number;
  x: number;
  y: number;
  z: number;
}

/** A point it can see from a gun, and the flight there. */
interface Seen {
  c: Cand;
  f: V.Flight;
}

/** 3.4: points of the keep's foot it looks at from a gun in one look (drawn from all of them). */
const LOOKS = 48;

/** The barrel is on its lay within this (rad). */
const ON_MARK = 0.0015;
/** Ticks between aim inputs while the barrel turns (so the other side sees it move). */
const AIM_EVERY = 8;
/** Longest a shot is waited for (ticks) before it is given up for lost. */
const LOST = 10 * 60;
/** 5.9: ticks between two shots at the men on the hill, and how long one who was not minded to (AiLevel.hill) leaves it before he thinks of it again. */
const HILL_REST = 30 * 60, HILL_LOOK = 10 * 60;
/** ... and when it clears the top for a company of its own: from this level of AiLevel.hill, with so many of them within `far` of it and none nearer than `near` (m), not twice in `rest` ticks. */
const HILL_HELP = { from: 0.3, men: 4, near: 19, far: 52, rest: 8 * 60 };
/** After M5: an enemy gun that hit its castle within this long (ticks) is one it may go after. */
const HURT_TICKS = 20 * 60;
/** A2: a gate mark with less than this left (ticks) is ranged again, so it stands when its waves arrive. */
const GATE_RENEW = 30 * 60;
/** 3.3: a raid goes for the enemy magazine when it holds this many charges or more. */
export const RAID_STOCK = 80;
/** 3.5: the building kind number of a spotter's tower. */
const SPOTTER = BUILDING_KINDS.indexOf("spotter");
const MAGAZINE = BUILDING_KINDS.indexOf("magazine");
/** 3.5: the enemy's men in the field must be at least this many times its own, and at least ORGAN_MEN, for it to go after the roof and mast. */
const MAST_RATIO = 1.5;
const ORGAN_MEN = 6;
/** 3.5: its waves past the stream before it goes after the bell. */
const BELL_WAVES = 2;
/**
 * 3.7: smoke for its own wave: a knot of so many of its men on their way to the enemy's gate, with so many of the enemy's
 * guns there to see them. It makes up its mind when they are `plan` m off, and keeps its mortar loaded for them (`wait`
 * ticks at the most); lays it once they are under the guns, between `far` and `near`, so many seconds of wind to windward
 * (`up`) and of their own pace ahead of them (`on`: it takes a moment to thicken); and lets `rest` ticks go by after a
 * shell, or `pass` after deciding that this wave can do without.
 */
const VEIL = { men: 6, plan: 60, far: 50, near: 9, wait: 8 * 60, guns: 2, up: 2.5, on: 3, rest: 40 * 60, pass: 30 * 60 };
/** A2: this many of its own marching men within REGISTER.aiWallNear of its gate or wall mark: its waves are arriving. */
const ARRIVE_MEN = 3;
/**
 * 5.5: a springald in the hand. A company is worth a bolt from `men` m on (half of them tell there), `least` of them in a knot of
 * `spread` m; a giant from `tall` m (or, with a harpoon still to come, from `close` m before its gate). A leaf of the gate with so many of its own (`own`) this near it (`near`, m). Of the time it
 * takes to look where a shot came down it wants this share (`look`): a bolt is soon there, and can be seen all the way.
 */
const BOLTS = { men: 85, spread: 5, least: 3, tall: 88, close: 48, own: 3, near: 45, look: 0.5 };
/** 5.5: a rope is cut where it passes a gun of its own no nearer than this (m), and not where the shot would come too late (ticks from now). */
const CUTS = { near: 9, late: 6.5 * 60 };
/** ... and it lets fly at a foot within this of its lay (rad), with so many ticks to spare before he lifts it. */
const ON_FOOT = 0.004, FOOT_SPARE = 4;

export class Gunner {
  /** The emplacement it rides (-1: none). */
  riding = -1;
  /** Phase 5: its hands are at a trebuchet or a catapult just now (AiPlayer; null: it has none). */
  busy: (() => boolean) | null = null;
  /** 5.5: ... or at a harpoon (AiPlayer; null: it has none); and where its line hand would have the keep pulled at, from a gun of its own, or that it is after the gate itself. */
  hauls: (() => boolean) | null = null;
  slot: ((e: Emplacement) => { x: number; y: number; z: number } | null) | null = null;
  atGate: (() => boolean) | null = null;
  /** ... and is this giant on its rope? Has it an engine that could have him on one? */
  roped: ((giant: number) => boolean) | null = null;
  rope: (() => boolean) | null = null;
  shotsFired = 0;
  /** Shots fired by what they were laid for, indexed as AIM_GROUPS (for tools; sums to shotsFired). */
  readonly byAim = AIM_GROUPS.map(() => 0);
  private aim: AimState = { yaw: 0, pitch: 0 };
  private target: Target | null = null;
  private lay: Lay | null = null;
  private readyAt = 0;
  private nextThink = 0;
  private flight: InFlight | null = null;
  private offsets = new Map<number, Offset>();
  private aimSentAt = -100;
  private sentYaw = NaN;
  private sentPitch = NaN;
  /** Which of the keep's face it hits next (left, middle, right). */
  private faceStep = 0;
  private breachSide = 1;
  /** A gun it could not lay on its target just now, passed over until then (so it moves on to another gun rather than trying the same one for ever). */
  private stuck = { emp: -1, until: 0 };
  /** After M5: the enemy guns that hit its castle, and when they last did; and the tick until which it leaves guns alone. */
  readonly hurtBy = new Map<number, number>();
  private counterUntil = 0;
  /** 3.6: the enemy gun it last went after by the counter, and the tick it did. */
  private counterGun = -1;
  private counterAt = 0;
  /** 3.2: the ground it ranges (computed once; spot 0 is the enemy gate), tries without a mark per spot, spots left alone until a tick, a mark waiting to be sent, and the tick of its last salvo order. */
  private _spots: Array<{ x: number; z: number; gate: boolean }> | null = null;
  private tries: number[] = [];
  private restUntil: number[] = [];
  private pendingMark: { emp: number; at: number } | null = null;
  private salvoSentAt = -1e9;
  /** 3.5: which of the enemy's organs worked at its last look (a fall starts its rest from organs), and the tick until which it leaves organs alone. */
  private foeUp: boolean[] = ORGAN_KINDS.map(() => true);
  private organUntil = 0;
  /** 3.7: the tick until which it lays no smoke, and that until which its mortar waits for a wave it means to cover. */
  private veilUntil = 0;
  private veilFor = 0;

  constructor(
    private m: Match,
    private team: number,
    private L: AiLevel,
    private rng: Rng,
    private send: (tick: number, input: MatchInput) => void,
    /** M6: the tutor's stage (its hand is still before stage 2, its mortar silent before stage 3); null for every other AI. */
    private stage: (() => number) | null = null,
    /** 3.4: its own stream for choosing how to cut (so the draws of its other choices stay as they were). */
    private cutRng: Rng = new Rng(0x6b656570 + team),
    /** 3.5: its own stream for choosing to go after an organ (so the draws of its other choices stay as they were). */
    private organRng: Rng = new Rng(0x6f726761 + team),
    /** 3.7: its own stream for choosing the other round (so the draws of its other choices stay as they were). */
    private fireRng: Rng = new Rng(0x66697265 + team),
    /** 3.7: and one for choosing to lay smoke. */
    private veilRng: Rng = new Rng(0x7665696c + team),
    /** 5.2: and one for choosing to go for a wagon. */
    private cartRng: Rng = new Rng(0x63617274 + team),
    private hillRng: Rng = new Rng(0x68696c6c + team),
    /** 5.5: and one for what it does about ropes, the engine they come from, and timber. */
    private ropeRng: Rng = new Rng(0x726f7065 + team),
  ) {
    // No shot by hand before its warm-up is over (it takes and lays its gun meanwhile).
    this.readyAt = L.warmup;
    const first = firstSlot(team), theirs = m.nations[team]?.garrison, other = m.nations[1 - team];
    this.logs = L.timber.burns > 0 && !!other && ofLogs(other.fort);
    this.ropes = m.emplacements.some((e) => !e.empty && isLine(e.weapon) && (e.id < first || e.id >= first + SLOTS_PER_CASTLE));
    this.springs = m.emplacements.some((e) => e.id >= first && e.id < first + SLOTS_PER_CASTLE && !e.empty && isBolt(e.weapon) && !theirs?.includes(e.id - first));
  }

  private get foe(): number {
    return 1 - this.team;
  }

  /** 3.3: does the gun's box hold a shot's cost? (With no carriers, as on the Practice range, every gun can.) */
  private canPay(e: Emplacement): boolean {
    const c = this.m.world.carriers;
    return !c || c.canPay(e.id);
  }

  /** 3.3: does the gun's box hold two shots (a gun with one shot left is passed over for one with two)? */
  private twoShots(e: Emplacement): boolean {
    const c = this.m.world.carriers;
    return !c || c.box(e.id) >= 2 * shotCost(e);
  }

  /** The team's armed guns of a kind (after M5: those not knocked out). */
  private guns(kind: WeaponKind): Emplacement[] {
    const first = firstSlot(this.team);
    const out: Emplacement[] = [];
    const mounts = this.m.world.mounts;
    if (this.stage && kind === "mortar" && this.stage() < 3) return out;
    // (5.5: one of two springalds is the garrison's.)
    const theirs = isBolt(kind) ? this.m.nations[this.team]?.garrison : undefined;
    for (let i = first; i < first + SLOTS_PER_CASTLE; i++) {
      const e = this.m.emplacements[i];
      if (theirs?.includes(i - first)) continue;
      if (e && !e.empty && e.weapon === kind && mounts.up(i) && this.canPay(e) && this.m.world.hills?.ready(i) !== false) out.push(e);
    }
    return out;
  }

  /**
   * After M5: the enemy gun to go after, if it stands to be taken now. 3.6: among the guns that hit its castle in the last
   * 20 s (a crew swept off a gun stays off until the reserve sends a green hand, so the gain lasts) the one with the most
   * skilled crew; an enemy gun with no crew at it (it neither fires on its own nor can be swept) is left alone unless the
   * enemy rides it. With none hurting it, a gun whose crew is seasoned or better may be the target all the same.
   */
  private threat(tick: number): Emplacement | null {
    const m = this.m, mounts = m.world.mounts, ridden = m.manned[this.foe];
    let best: Emplacement | null = null, bl = -1, bc = -1, bt = -1;
    for (let pass = 0; pass < 2 && !best; pass++) {
      const first = firstSlot(this.foe);
      for (let id = first; id < first + SLOTS_PER_CASTLE; id++) {
        const e = m.emplacements[id];
        if (!e || e.empty || !mounts.up(id)) continue;
        const [men, level] = V.crewOf(m, id);
        let at = -1;
        if (pass === 0) {
          const t = this.hurtBy.get(id);
          if (t === undefined || tick - t > HURT_TICKS) continue;
          if (men === 0 && id !== ridden) continue;
          at = t;
        } else if (men === 0 || level < 2) continue;
        // Most skilled crew first (its level, then its men), then the one that hit it last, then the lower id.
        if (level > bl || (level === bl && (men > bc || (men === bc && at > bt)))) {
          best = e;
          bl = level;
          bc = men;
          bt = at;
        }
      }
    }
    return best;
  }

  /** After M5: note the enemy's shots that came down on its castle (by hand), and its own knock-outs. */
  private watch(tick: number) {
    const m = this.m, cz = m.world.castle.layout.castleZ[this.team];
    if (this.springs) for (const G of m.world.giants?.list ?? []) if (G.g.nailed >= 0) this.bitten.set(G.id, tick);
    for (const l of m.world.landings) {
      if (l.auto || l.emplacement < 0) continue;
      const e = m.emplacements[l.emplacement];
      if (!e || (e.z < MID_Z ? 1 : 0) !== this.foe) continue;
      const dz = l.z - cz;
      if (l.x > -26 && l.x < 26 && dz > -26 && dz < 26) this.hurtBy.set(l.emplacement, tick);
    }
    // 3.6: a crew swept off the gun it went after (it is no longer a gun that fires on its own) starts its rest, as a knock-out did.
    if (this.counterGun >= 0) {
      if (tick - this.counterAt > HURT_TICKS || V.crewOf(m, this.counterGun)[0] === 0) {
        if (V.crewOf(m, this.counterGun)[0] === 0) this.counterUntil = tick + this.L.counterRest;
        this.counterGun = -1;
      }
    }
    const outs = m.world.mounts.outs;
    for (let k = 0; k + 2 < outs.length; k += 3) {
      const info = m.world.shotInfo.get(outs[k + 2]);
      if (info && (m.emplacements[info.emplacement].z < MID_Z ? 1 : 0) === this.team) this.counterUntil = tick + this.L.counterRest;
    }
  }

  /** Ticks until a gun could fire if it took it now (its reload, plus settling in if it is not the one it rides). */
  private readyIn(e: Emplacement): number {
    return this.m.world.reload[e.id] + (e.id === this.riding ? 0 : this.L.settle);
  }

  /**
   * Is gun `a` to be ridden before gun `b` (of a kind)? A gun whose box holds two shots goes before one holding a single
   * shot; 3.6: then one with a crew before one with none (ridden alone it loads in twice the time); then the one ready
   * first, except that within a second of each other the better crew goes (two men over one, then the higher level).
   */
  private prefer(a: Emplacement, b: Emplacement): boolean {
    const a2 = this.twoShots(a), b2 = this.twoShots(b);
    if (a2 !== b2) return a2;
    const [ma, la] = V.crewOf(this.m, a.id), [mb, lb] = V.crewOf(this.m, b.id);
    if ((ma > 0) !== (mb > 0)) return ma > 0;
    const dr = this.readyIn(a) - this.readyIn(b);
    if (dr > 60 || dr < -60) return dr < 0;
    if (ma !== mb) return ma > mb;
    if (la !== lb) return la > lb;
    return dr < 0;
  }

  /**
   * The gun of a kind that would be ready first (of those that can reach a
   * point, if one is given, without hitting their own castle on the way: a
   * gun on the back tower cannot fire short over its own front).
   */
  private soonest(kind: WeaponKind, x?: number, y?: number, z?: number): Emplacement | null {
    let best: Emplacement | null = null;
    for (const e of this.guns(kind)) {
      if (best && !this.prefer(e, best)) continue;
      if (e.id === this.stuck.emp && this.m.tick < this.stuck.until) continue;
      if (x !== undefined) {
        const s = reach(e, x, y!, z!);
        if (!s || !clearOfCastle(e, s.yaw, s.pitch, s.charge, this.team, x, z!)) continue;
      }
      best = e;
    }
    return best;
  }

  step(tick: number) {
    // The tutor asleep or stirring takes no gun, lays none and fires none.
    if (this.stage && this.stage() < 2) return;
    this.learn(tick);
    this.watch(tick);
    this.watchOrgans(tick);
    if (this.pendingMark && tick >= this.pendingMark.at) {
      this.send(tick, { kind: "mark", emplacement: this.pendingMark.emp });
      this.pendingMark = null;
    }
    // After M5: the gun it rides was knocked out: drop what it was laying on and look again.
    if (this.riding >= 0 && !this.m.world.mounts.up(this.riding) && this.target) {
      this.target = null;
      this.lay = null;
      this.nextThink = tick;
    }
    if (this.ropes && tick % 6 === 0) this.atRope(tick);
    // (5.5: nor does it look for anything else to do while it is at a harpoon.)
    if (tick >= this.nextThink && !this.hauls?.()) {
      this.salvo(tick);
      this.think(tick);
      this.nextThink = tick + this.L.think;
    }
    // Phase 5: it is at an engine: its gun stands as it is until it is back.
    if (this.busy?.()) {
      this.readyAt = Math.max(this.readyAt, tick + this.L.react);
      // (5.5: a harpoon is laid and wound from its own seat: then there is this one to go back to.)
      if (this.hauls?.()) this.away = true;
      return;
    }
    if (this.away) this.back(tick);
    if (this.riding < 0 || !this.target || !this.m.world.mounts.up(this.riding)) return;
    const e = this.m.emplacements[this.riding];
    const w = weaponOf(e);
    // 3.3: the gun it rides cannot pay now (a salvo or a shot by another hand drained its box): drop the target and look again at once.
    if (!this.canPay(e)) {
      this.target = null;
      this.lay = null;
      this.nextThink = tick;
      return;
    }
    let stands = true;
    if (this.target.foot !== undefined) {
      const f = this.onFoot(e, this.target);
      if (!f) {
        this.target = null;
        this.lay = null;
        this.nextThink = tick + 1;
        return;
      }
      stands = f.ticks > this.lay!.time * 60 + FOOT_SPARE;
    }
    if (!this.lay) {
      this.lay = this.layFor(e, w, this.target);
      if (!this.lay) {
        // It cannot lay this gun on it now: pass the gun over for a while and look again at once.
        this.stuck = { emp: e.id, until: tick + 8 * 60 };
        this.target = null;
        this.nextThink = tick + 1;
        return;
      }
    }
    // Turn towards the lay at the gun's own rates (the limiter the page aims through).
    const a = stepAim(this.aim, { dYaw: this.lay.yaw - this.aim.yaw, dPitch: this.lay.pitch - this.aim.pitch, fine: false }, e, w);
    this.aim = a;
    if ((a.yaw !== this.sentYaw || a.pitch !== this.sentPitch) && tick - this.aimSentAt >= AIM_EVERY) {
      this.send(tick, { kind: "aim", emplacement: e.id, yaw: a.yaw, pitch: a.pitch });
      this.aimSentAt = tick;
      this.sentYaw = a.yaw;
      this.sentPitch = a.pitch;
    }
    // Fire once laid, loaded and settled, and once the last shot has been seen to land.
    if (this.flight || tick < this.readyAt || this.m.world.reload[e.id] > 0) return;
    const dy = a.yaw - this.lay.yaw, dp = a.pitch - this.lay.pitch, near = this.target.foot === undefined ? ON_MARK : ON_FOOT;
    if (dy > near || dy < -near || dp > near || dp < -near || !stands) return;
    if (this.target.cart !== undefined) {
      // 5.2: laid on a place on its way: wait for it, and look again if it has gone by, or gone.
      const due = this.meets(this.target.cart, this.lay);
      if (due < 0) {
        this.target = null;
        this.lay = null;
        this.nextThink = tick + 1;
        return;
      }
      if (due === 0) return;
    }
    const round = this.roundOf(e, this.target);
    this.send(tick, { kind: "fire", emplacement: e.id, yaw: a.yaw, pitch: a.pitch, charge: this.lay.charge, fuse: 0, spin: Spin.None, ...(round ? { round } : {}) });
    this.sentYaw = a.yaw;
    this.sentPitch = a.pitch;
    this.shotsFired++;
    this.byAim[aimGroup(this.target.key)]++;
    if (this.target.cart !== undefined) this.carts.set(this.target.cart, (this.carts.get(this.target.cart) ?? 1) - 1);
    if (this.target.key === Aim.Hill) {
      this.onHill = false;
      this.hillUntil = tick + HILL_REST;
      this.helpUntil = tick + HILL_HELP.rest;
    }
    const L = this.lay;
    this.flight = { emp: e.id, tick, lobbed: w.minSpeed < w.speed, x: L.x, y: L.y, z: L.z, sYaw: L.sYaw, sPitch: L.sPitch, mark: this.markFor(this.target) };
    if (this.target.key === Aim.Keep) this.faceStep++;
    if (this.target.key === Aim.Veil) {
      this.veilUntil = tick + VEIL.rest;
      this.veilFor = 0;
    }
    // The next shot is laid afresh: the target may have moved, and the hand is never the same twice.
    this.lay = null;
  }

  /**
   * 3.2: the ground it ranges: the enemy gate (so its waves arrive on a mark: A2), the centre road before its own gate,
   * then the road 8 m short of each bridge on its own side.
   */
  private spots(): Array<{ x: number; z: number; gate: boolean }> {
    if (this._spots) return this._spots;
    const dir = MUSTER[this.team].dir;
    const out = [{ x: 0, z: V.frontFaceZ(this.foe), gate: true }, { x: 0, z: V.frontFaceZ(this.team) + dir * 20, gate: false }];
    // Its own side of the stream is its castle's side: opposite to the way its waves march.
    for (const b of BRIDGES) out.push({ x: b.x, z: b.z - dir * (b.length / 2 + 8), gate: false });
    this.tries = out.map(() => 0);
    this.restUntil = out.map(() => 0);
    return (this._spots = out);
  }

  /** 3.2: nothing presses: no crowd at its gate, no gun of its own threatened, not breaching with its waves close to the wall. */
  private quiet(tick: number, crowd: boolean): boolean {
    if (crowd || this.threat(tick)) return false;
    const gate = MUSTER[this.foe];
    return !(V.marchers(this.m, this.team, gate.x, gate.z, 30) >= 3 && !V.wayIn(this.m, this.team));
  }

  /** Is ground within a mark of one of the team's? */
  private marked(x: number, z: number): boolean {
    for (const k of this.m.register.list(this.team)) if (V.flat(k.x, k.z, x, z) <= REGISTER.radius) return true;
    return false;
  }

  /** A2: is ground within a mark of one of the team's that still has at least `left` ticks to run? */
  private held(x: number, z: number, left: number, tick: number): boolean {
    for (const k of this.m.register.list(this.team)) if (k.fades - tick >= left && V.flat(k.x, k.z, x, z) <= REGISTER.radius) return true;
    return false;
  }

  /**
   * A2: is this ground the enemy gate (from a Knight up) or, for the Warlord, the foot of the wall it breaches (x = 7 either
   * side of the gate): the marks its waves' salvo is ordered at as they arrive?
   */
  private holds(x: number, z: number): boolean {
    if (this.L.marks < 1) return false;
    const fz = V.frontFaceZ(this.foe);
    if (V.flat(x, z, 0, fz) <= REGISTER.radius) return true;
    return this.L.marks >= 2 && (V.flat(x, z, 7, fz) <= REGISTER.radius || V.flat(x, z, -7, fz) <= REGISTER.radius);
  }

  /** 3.2: the first spot of ground not marked yet (and not given up on for a while) that one of its guns can lay on, and that gun. */
  private rangePick(tick: number): { e: Emplacement; t: Target } | null {
    const spots = this.spots();
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      // The gate mark is renewed before it fades (a landing inside it refreshes it), so it stands when the waves arrive.
      if (tick < this.restUntil[i] || (s.gate ? this.held(s.x, s.z, GATE_RENEW, tick) : this.marked(s.x, s.z))) continue;
      const t: Target = { key: Aim.Range + i, x: s.x, y: this.m.world.terrain.heightAt(s.x, s.z) + (s.gate ? 1.5 : 0.4), z: s.z, vx: 0, vz: 0 };
      let e: Emplacement | null = null;
      // A flat gun where it can: by the gate and the bridges a ball is steady, a shell is wide; before its own gate only the mortar bears.
      for (const kind of i === 1 ? (["mortar"] as const) : (["longGun", "chainShot"] as const)) {
        const c = this.soonest(kind, t.x, t.y, t.z);
        if (c && (!e || this.readyIn(c) < this.readyIn(e))) e = c;
      }
      if (!e && s.gate) e = this.soonest("mortar", t.x, t.y, t.z);
      if (e) return { e, t };
    }
    return null;
  }

  /** 3.2: the ground a shot laid for this target may mark (marks 2 adds an enemy gun it hits and the foot of the wall it breaches). */
  private markFor(t: Target): InFlight["mark"] {
    if (t.key >= Aim.Range) return { x: t.x, z: t.z, kind: t.key === Aim.Range ? "gate" : "road", spot: t.key - Aim.Range };
    if (this.L.marks < 2) return null;
    if (t.key === Aim.Breach) return { x: t.x, z: t.z, kind: "wall", spot: -1 };
    if (t.key >= Aim.Gun) return { x: t.x, z: t.z, kind: "gun", spot: -1 };
    return null;
  }

  /** 3.2: a shot of its own came down at (x, z): mark it if it is where it was laid for (within a mark's reach less a metre), after its reaction time. */
  private landed(f: InFlight, x: number, z: number, tick: number) {
    const k = f.mark;
    const hit = !!k && V.flat(x, z, k.x, k.z) <= REGISTER.radius - 1;
    if (k && k.spot >= 0) {
      if (hit) this.tries[k.spot] = 0;
      else if (++this.tries[k.spot] >= 5) {
        this.tries[k.spot] = 0;
        this.restUntil[k.spot] = tick + 60 * 60; // not getting it: the next spot first, this one again in a minute
      }
    }
    // A2: a shot by hand of any kind that came down on the gate (or the wall it breaches) is worth a mark: it costs no shot.
    const spare = !hit && this.holds(x, z);
    if ((!hit && !spare) || this.pendingMark) return;
    // A landing inside a mark refreshes it (the rules): nothing to make twice. The other kinds never push a road or gate
    // mark out of its place (a gate mark itself may replace the oldest).
    if (this.marked(x, z)) return;
    if ((spare || (k && k.kind !== "road" && k.kind !== "gate")) && this.m.register.list(this.team).length >= REGISTER.max) return;
    this.pendingMark = { emp: f.emp, at: tick + this.L.react };
  }

  /** 3.2: fire for effect, from a Knight up: at the mark with most of the enemy's marching men on it, or (marks 2) its wall mark as its own waves close on the wall. */
  private salvo(tick: number) {
    const L = this.L, m = this.m, team = this.team, reg = m.register;
    if (!L.salvo || tick - reg.salvoAt[team] < REGISTER.salvoEvery || tick - this.salvoSentAt < 120) return;
    let best = 0, bestN = 0;
    for (const k of reg.list(team)) {
      const n = V.marchers(m, this.foe, k.x, k.z, REGISTER.radius);
      if (n > bestN) {
        bestN = n;
        best = k.n;
      }
    }
    if (bestN < REGISTER.aiSalvoMen) best = 0;
    let mortar = false;
    if (!best) {
      // A2: its gate mark (the Warlord's also its wall mark), as its own waves arrive: the mortar fires too when it bears.
      for (const k of reg.list(team)) {
        if (!this.holds(k.x, k.z)) continue;
        if (V.marchers(m, team, k.x, k.z, REGISTER.aiWallNear) >= ARRIVE_MEN) {
          best = k.n;
          mortar = true;
          break;
        }
      }
    }
    if (!best || reg.bearing(team, best, mortar).length === 0) return;
    this.salvoSentAt = tick;
    this.send(tick + L.react, mortar ? { kind: "salvo", mark: best, mortar } : { kind: "salvo", mark: best });
  }

  /** For tools: what it is doing. */
  debug(): string {
    const t = this.target, l = this.lay, f = this.flight;
    return `riding ${this.riding} target ${t ? `${t.key}@(${t.x.toFixed(1)},${t.y.toFixed(1)},${t.z.toFixed(1)})` : "-"} lay ${l ? `${l.yaw.toFixed(3)}/${l.pitch.toFixed(3)}` : "-"} aim ${this.aim.yaw.toFixed(3)}/${this.aim.pitch.toFixed(3)} flight ${f ? f.tick : "-"} readyAt ${this.readyAt} reload ${this.riding >= 0 ? this.m.world.reload[this.riding] : "-"}`;
  }

  /** Where its last shot came down: take a share of the miss out of the gun's aim. */
  private learn(tick: number) {
    const f = this.flight;
    if (!f) return;
    if (tick - f.tick > LOST) {
      this.flight = null;
      return;
    }
    const B = this.m.world.bolts, bolt = B !== null && isBolt(this.m.emplacements[f.emp].weapon), look = bolt ? Math.round(this.L.look * BOLTS.look) : this.L.look;
    for (const l of this.m.world.landings) {
      if (l.emplacement !== f.emp || l.auto) continue;
      this.flight = null;
      this.readyAt = Math.max(this.readyAt, tick + look);
      // (5.5: one with men on it has come down where they took it.)
      if (bolt && B.list.some((b) => b.shot === l.shot && b.men.length > 0)) return;
      this.landed(f, l.x, l.z, tick);
      // 3.7: what comes down in smoke teaches it nothing.
      if (!this.sees(this.m.emplacements[f.emp], l.x, l.y + 0.5, l.z)) return;
      const o = this.offset(f.emp);
      const k = this.L.learn;
      if (f.lobbed) {
        // A shell: the miss on the ground, taken off the point it lays on.
        o.x -= k * (l.x - f.x);
        o.z -= k * (l.z - f.z);
        o.x = clamp(o.x, 25);
        o.z = clamp(o.z, 25);
      } else {
        // Flat fire: the aim that would have put the shot where it landed, against the aim for the point it wanted.
        const s = solveAim(this.m.emplacements[f.emp], l.x, l.y, l.z);
        if (s) {
          o.yaw = clamp(o.yaw + k * (f.sYaw - s.yaw), 0.08);
          o.pitch = clamp(o.pitch + k * (f.sPitch - s.pitch), 0.08);
        }
      }
      return;
    }
    // 5.5: a bolt that is in somebody, or in a giant, has come down nowhere: but it flies no more.
    if (bolt && tick > f.tick + 2 && !B.list.some((b) => b.on === BoltOn.Air && this.m.world.shotInfo.get(b.shot)?.emplacement === f.emp)) {
      this.flight = null;
      this.readyAt = Math.max(this.readyAt, tick + look);
    }
  }

  private offset(emp: number): Offset {
    let o = this.offsets.get(emp);
    if (!o) this.offsets.set(emp, (o = { yaw: 0, pitch: 0, x: 0, z: 0, key: -1 }));
    return o;
  }

  /** Choose what to shoot and with which gun. */
  private think(tick: number) {
    if (this.flight) return; // watching a shot come down
    const m = this.m, L = this.L, foe = this.foe;
    const home = MUSTER[this.team];
    // 5.4: one of the tall ones on his way: nothing else is as urgent.
    let pick: { e: Emplacement; t: Target } | null = m.world.giants ? this.giantPick() : null;
    // 5.5: whoever has a springald has no powder: of what follows only the great gun and the men round it are for him.
    if (!pick && this.springs) pick = this.greatPick() ?? this.boltPick(tick);
    // 1. A crowd at its own gate or inside: only a shell fired by hand breaks them up there (no gun depresses that far).
    const crowd = !pick && this.guns("mortar").length ? V.crowdNear(m, foe, home.x, home.z, 48, 6, L.crowd, this.team) : null;
    // Never near a bridge: a shell that falls short or long would cut a route for both sides (the burst's reach and its aim's error).
    // 3.7: nor into smoke it cannot see them in, unless it has the ground marked.
    if (crowd && !V.nearBridge(crowd.x, crowd.z, 4.6 + L.firstErrM + L.noiseM) && (this.marked(crowd.x, crowd.z) || this.sees(this.guns("mortar")[0], crowd.x, m.world.terrain.heightAt(crowd.x, crowd.z) + 1.2, crowd.z))) {
      const g = m.world.terrain.heightAt(crowd.x, crowd.z);
      const t: Target = { key: Aim.Crowd, x: crowd.x, y: g + 0.4, z: crowd.z, vx: crowd.vx, vz: crowd.vz };
      const e = this.soonest("mortar", t.x, t.y, t.z);
      if (e && this.readyIn(e) < 5 * 60) pick = { e, t };
    }
    if (L.smoke > 0) {
      this.veilPlan(tick);
      if (!pick && tick < this.veilFor) pick = this.veilPick();
    }
    if (!pick && L.arson > 0 && this.fireRng.next() < L.arson) pick = this.arsonPick();
    // 5.9: the great gun, once it is loaded or nearly so: one stone a minute is not to be left to its crew.
    if (!pick && m.world.hills) pick = this.greatPick() ?? this.hillPick(tick);
    if (!pick && L.counter > 0 && tick >= this.counterUntil && this.rng.next() < L.counter) {
      // After M5: the gun that has been hitting it. On a wall or a tower its crew is swept off by the chain shot; a mortar in its pit takes a shell.
      const g = this.threat(tick);
      if (g) {
        // The chain's whirl (about 1.5 m) takes the men it passes: aim between the layer and the loader, 2.8 m apart.
        const wall = g.y > 5;
        let cx = g.x, cz = g.z;
        if (wall) {
          const a = crewPostXZ(g, 0), b = crewPostXZ(g, 1);
          cx = (a.x + b.x) / 2;
          cz = (a.z + b.z) / 2;
        }
        const t: Target = { key: Aim.Gun + g.id, x: cx, y: g.y - 0.3, z: cz, vx: 0, vz: 0 };
        const e = wall ? this.soonest("chainShot", t.x, t.y, t.z) : this.soonest("mortar", t.x, g.y, t.z);
        // Loaded or nearly (its reload, not the time to settle in on it, as for the mortar below).
        if (e && this.m.world.reload[e.id] < (e.weapon === "mortar" ? 90 : 3 * 60)) {
          pick = { e, t };
          this.counterGun = g.id;
          this.counterAt = tick;
        }
      }
    }
    if (!pick && this.ropes && L.timber.engine > 0 && tick >= this.counterUntil) pick = this.linePick(tick);
    if (!pick && L.wagons > 0 && this.m.world.wagons) pick = this.wagonPick(tick);
    if (!pick && L.organs && tick >= this.organUntil) pick = this.organPick();
    if (!pick && L.marks >= 1 && this.quiet(tick, crowd !== null)) {
      // 3.2: nothing presses: range a spot of ground it has not marked. Before its gate the mortar (no gun lays flat that
      // low); by a bridge only flat fire (the long gun, the chain shot): a shell that falls long would cut the road for both sides.
      pick = this.rangePick(tick);
    }
    if (!pick && tick >= this.veilFor) {
      // 2. A loaded mortar: on the keep, or (from a Knight up) now and then on the enemy's buildings or masons.
      const t = this.footTarget() ?? this.shellTarget();
      const e = this.soonest("mortar", t.x, t.y, t.z);
      // Loaded or nearly: its reload, not the time to settle in on it (which would rule out every level but the Warlord).
      if (e && this.m.world.reload[e.id] < 90) pick = { e, t };
    }
    if (!pick && this.logs) pick = this.burnPick();
    if (!pick) {
      // 3. The long gun: a way in for its waves, or the keep (3.4: its foot, or the way to it).
      const t = this.longTarget();
      if (t.key === Aim.Keep && L.cut > 0 && this.cutRng.next() < L.cut) pick = this.cutPick();
      if (!pick) {
        const e = this.soonest("longGun", t.x, t.y, t.z);
        if (e) pick = { e, t };
      }
    }
    if (!pick) return;
    // A less focused gunner is slow to change guns: it may stay on the one it rides for now.
    if (pick.e.id !== this.riding && this.riding >= 0 && pick.t.key !== Aim.Veil && this.rng.next() > L.focus) return;
    if (pick.e.id !== this.riding) this.take(pick.e, tick);
    // Its target as it stands now (a crowd moves, a banner drops a floor); a gun's first error comes only with a new kind of target.
    this.target = pick.t;
    this.lay = null;
  }

  /**
   * 3.7: which round for this shot, from a Knight up, once its castle can make the other: a fire shell on a house or the
   * masons, hot shot at the keep's upper floors once the wall in front of them is open (against whole stone it only cools).
   * Never near a bridge: it never aims at one, and a road that burns is shut to its own waves too.
   */
  private roundOf(e: Emplacement, t: Target): Round {
    const w = this.m.world, def = roundDef(e.weapon, 1);
    if (t.key === Aim.Veil) return w.roundFor(e, 2);
    if (!def || this.L.fire <= 0 || !w.roundFor(e, 1)) return 0;
    if (w.carriers && !w.carriers.canPay(e.id, def.powder)) return 0;
    // 5.5: whole logs do burn.
    if (t.key >= Aim.Timber && t.key < Aim.Timber + 3) return 1;
    if (this.logs && e.weapon === "mortar" && t.key === Aim.Keep) return this.ropeRng.next() < this.L.timber.burns ? 1 : 0;
    if (e.weapon === "mortar") {
      if (t.key < Aim.Raid || t.key > Aim.Masons) return 0;
    } else {
      if (t.key !== Aim.Keep) return 0;
      this.nearIds.length = 0;
      w.castle.standingNear(t.x, t.y, t.z, 1.6, this.nearIds);
      let wall = 0;
      const L = w.castle.layout.stones;
      for (const id of this.nearIds) if (L[id].part === "keep" && L[id].castle === this.foe && (L[id].x - t.x) * (L[id].x - t.x) + (L[id].y - t.y) * (L[id].y - t.y) + (L[id].z - t.z) * (L[id].z - t.z) < 1.6 * 1.6) wall++;
      if (wall > 2) return 0;
    }
    return this.fireRng.next() < this.L.fire ? 1 : 0;
  }

  /**
   * 3.7: can it see a point? From the gun it lays; from a mortar in its pit it sees what the keep's roof sees. Only smoke is
   * asked about (what stands in the way is the gun's own business).
   */
  private sees(e: Emplacement, x: number, y: number, z: number): boolean {
    const S = this.m.world.smoke;
    if (!S || !S.any) return true;
    if (e.y > 5) return !S.hides(e.x, e.y, e.z, x, y, z);
    const b = V.banner(this.m, this.team);
    return !S.hides(b.x, b.floor + 2, b.z, x, y, z);
  }

  /** 3.7: is there a gun of its own that could lay smoke, now or once it is loaded? */
  private canVeil(): boolean {
    return this.guns("mortar").some((e) => this.m.world.roundFor(e, 2) === 2);
  }

  /** 3.7: a wave of its own is on its way to guns that will see it, or its gate wants hanging with the enemy before it: does it cover them this time? Then its mortar waits for them. */
  private veilPlan(tick: number) {
    const m = this.m, foe = this.foe, gate = MUSTER[foe];
    if (this.veilFor > 0 && tick >= this.veilFor) {
      // They never came under the guns (or there was smoke on them already): the mortar has other work for a while.
      this.veilFor = 0;
      this.veilUntil = tick + VEIL.pass;
    }
    if (tick < this.veilUntil || tick < this.veilFor || !this.canVeil()) return;
    const wave = V.crowdNear(m, this.team, gate.x, gate.z, VEIL.plan, 7, VEIL.men);
    if (!(wave && V.flat(wave.x, wave.z, gate.x, gate.z) > VEIL.near && V.watching(m, foe) >= VEIL.guns) && !this.gateWants()) return;
    if (this.veilRng.next() < this.L.smoke) this.veilFor = tick + VEIL.wait;
    else this.veilUntil = tick + VEIL.pass;
  }

  /** 3.7: its masons are hanging its gate again with the enemy before it (only a level that lays a good deal of smoke thinks of that). */
  private gateWants(): boolean {
    const m = this.m, home = MUSTER[this.team];
    return this.L.smoke >= 0.6 && m.world.works!.status(this.team).job === "gate" && V.marchers(m, this.foe, home.x, home.z, 40) > 0;
  }

  /**
   * 3.7: a smoke shell where its own men are being looked at: on the knot of its wave that has come under the enemy's guns,
   * or before its own gate. A little up the wind of them, so that the smoke goes over them as it drifts.
   */
  private veilPick(): { e: Emplacement; t: Target } | null {
    const m = this.m, w = m.world, S = w.smoke, gate = MUSTER[this.foe], home = MUSTER[this.team];
    if (!S || !this.canVeil()) return null;
    let at: { x: number; z: number; vx: number; vz: number } | null = null;
    const c = V.crowdNear(m, this.team, gate.x, gate.z, VEIL.far, 7, VEIL.men);
    if (c && V.flat(c.x, c.z, gate.x, gate.z) > VEIL.near) at = c;
    else if (this.gateWants()) at = { x: home.x, z: V.frontFaceZ(this.team) + home.dir * 5, vx: 0, vz: 0 };
    // Not there yet; or there is smoke on them already.
    if (!at || S.at(at.x, at.z) > 80) return null;
    const x = at.x + at.vx * VEIL.on - w.wind.x * SMOKE.drift * VEIL.up, z = at.z + at.vz * VEIL.on - w.wind.z * SMOKE.drift * VEIL.up;
    const y = w.terrain.heightAt(x, z) + 0.3;
    const e = this.soonest("mortar", x, y, z);
    if (!e || w.reload[e.id] >= 90) return null;
    return { e, t: { key: Aim.Veil, x, y, z, vx: at.vx, vz: at.vz } };
  }

  // ---- 5.2: wagons ----

  /**
   * A wagon the other side has, on the open road: the gun that can be on it soonest, laid on the place it will have got to
   * by the time the gun is round, loaded and its shot has flown there. Never near a bridge, nor on men of its own.
   */
  private wagonPick(tick: number): { e: Emplacement; t: Target } | null {
    const m = this.m, W = m.world.wagons!, at: [number, number] = [0, 0];
    let best: { e: Emplacement; t: Target } | null = null, soonest = Infinity;
    for (const c of W.list) {
      if (c.team === this.team || c.load === Load.None || c.state > CartState.Turn) continue;
      // Each wagon is judged once, when it is first seen: to be shot at, or left alone. None in the first minute.
      if (!this.carts.has(c.id)) this.carts.set(c.id, tick >= 60 * 60 && this.cartRng.next() < this.L.wagons ? this.L.wagonShots : 0);
      if (c.castle === this.team && !this.stolen.has(c.id)) {
        this.stolen.add(c.id);
        this.carts.set(c.id, 3);
      }
      if (this.carts.get(c.id)! <= 0) continue;
      for (const kind of ["longGun", "chainShot", "mortar"] as const) {
        const y = m.world.terrain.heightAt(c.x, c.z) + (kind === "mortar" ? 0.3 : WAGON.floor);
        const e = this.soonest(kind, c.x, y, c.z);
        if (!e) continue;
        const w = weaponOf(e), first = reach(e, c.x, y, c.z);
        if (!first) continue;
        const yaw = e.id === this.riding ? this.aim.yaw : m.guns[e.id].yaw, turn = (Math.abs(first.yaw - yaw) / w.yawRate) * 60;
        const wait = Math.max(turn, m.world.reload[e.id], e.id === this.riding ? this.readyAt - tick : this.L.react + this.L.settle, 0) + first.time * 60 + 40;
        W.ahead(c, wait, at);
        const [x, z] = at;
        if (wait >= soonest || V.nearBridge(x, z, kind === "mortar" ? 9 : 4) || V.ownNear(m, this.team, x, z, 5)) continue;
        const gy = m.world.terrain.heightAt(x, z) + (kind === "mortar" ? 0.3 : WAGON.floor), s = reach(e, x, gy, z);
        if (!s || !clearOfCastle(e, s.yaw, s.pitch, s.charge, this.team, x, z)) continue;
        soonest = wait;
        best = { e, t: { key: Aim.Wagon, x, y: gy, z, vx: 0, vz: 0, cart: c.id } };
      }
    }
    return best;
  }

  /**
   * 5.4: a giant of the other side's: the one nearest its gate, at his shins, where he will be when the ball gets there; with a
   * mortar at the ground he comes to. (Before its own wall no gun reaches down to him: that is for its men.)
   */
  private giantPick(): { e: Emplacement; t: Target } | null {
    const m = this.m, home = MUSTER[this.team];
    let best: { e: Emplacement; t: Target } | null = null, near = Infinity;
    for (const G of m.world.giants!.list) {
      if (G.team === this.team || G.g.mode >= GiantMode.Dead) continue;
      const p = G.g.middle, v = G.g.way, dx = p.x - home.x, dz = p.z - home.z, d = dsqrt(dx * dx + dz * dz);
      if (d >= near || d > GIANT_AIM.near) continue;
      const y = m.world.terrain.heightAt(p.x, p.z), key = Aim.Giant + (G.id % 30);
      for (const kind of ["longGun", "mortar"] as const) {
        if (kind === "mortar" && d > GIANT_AIM.mortar) continue;
        const up = kind === "longGun" ? 1.4 : 0.3, e = this.soonest(kind, p.x, y + up, p.z);
        if (!e || this.readyIn(e) > 7 * 60 || V.ownNear(m, this.team, p.x, p.z, kind === "mortar" ? 6 : 1.5)) continue;
        best = { e, t: { key, x: p.x, y: y + up, z: p.z, vx: v.x, vz: v.z } };
        near = d;
        break;
      }
    }
    return best;
  }

  // ---- 5.5: against logs and ropes ----

  /** Is the other castle built of logs, and does it mind that? Has the other side a harpoon? */
  private readonly logs: boolean;
  private readonly ropes: boolean;
  /** The last dart of theirs it has thought about (its shot), and whether it does something about the rope on it. */
  private dart = -1;
  private cuts = false;

  /**
   * Hot shot, from the moment it can be had, for a share of the long gun's shots (AiLevel.timber): one in a wall or a keep is soon put
   * out if their masons have nothing else to do, so it lights them somewhere else each time, a front tower before the keep: a tower burns
   * from the inside, and there is a gun on it.
   */
  private burnPick(): { e: Emplacement; t: Target } | null {
    const m = this.m, w = m.world, foe = this.foe, def = roundDef("longGun", 1)!;
    if (!this.guns("longGun").some((e) => w.roundFor(e, 1) === 1 && (!w.carriers || w.carriers.canPay(e.id, def.powder))) || this.ropeRng.next() >= this.L.timber.burns) return null;
    const turn = (this.ropeRng.next() * 3) | 0, C = w.castle, z = V.frontFaceZ(foe), on = CASTLE_SHAPE.half, near: number[] = [];
    for (let k = 0; k < 3; k++) {
      const i = (turn + k) % 3, b = V.banner(m, foe);
      const t: Target = i === 0 ? { key: Aim.Timber, x: this.ropeRng.range(-3, 3), y: b.floor - 2 > 10.5 ? b.floor - 2 : 10.5, z: V.keepFaceZ(foe), vx: 0, vz: 0 }
        : { key: Aim.Timber + i, x: i === 1 ? -on : on, y: 7.5 + this.ropeRng.next() * 3, z: z + (foe === 0 ? -1 : 1) * (CASTLE_SHAPE.towerOut - CASTLE_SHAPE.wallThick / 2), vx: 0, vz: 0 };
      // (Nothing left there to burn, or it burns already.)
      near.length = 0;
      C.standingNear(t.x, t.y, t.z, 2, near);
      if (near.filter((id) => C.layout.stones[id].castle === foe && tinder(C.layout.stones[id]) && !w.fire?.burning(id)).length < 5) continue;
      const e = this.soonest("longGun", t.x, t.y, t.z);
      if (e && w.roundFor(e, 1) === 1) return { e, t };
    }
    return null;
  }

  /** The harpoon itself, out on its meadow: now and then, and oftener while it is doing harm. A ball is soon there; else a shell beside it. */
  private linePick(tick: number): { e: Emplacement; t: Target } | null {
    const m = this.m, first = firstSlot(this.foe);
    for (let id = first; id < first + SLOTS_PER_CASTLE; id++) {
      const g = m.emplacements[id];
      if (!g || g.empty || !isLine(g.weapon) || !m.world.mounts.up(id)) continue;
      const was = this.hurtBy.get(id), share = this.L.timber.engine * (was !== undefined && tick - was < HURT_TICKS ? 2 : 1);
      if (this.ropeRng.next() >= share) return null;
      const [x, y, z] = m.world.mounts.centre(id);
      for (const kind of ["longGun", "mortar"] as const) {
        const e = this.soonest(kind, x, y, z);
        if (!e || m.world.reload[e.id] > (kind === "mortar" ? 90 : 3 * 60)) continue;
        this.counterGun = id;
        this.counterAt = tick;
        return { e, t: { key: Aim.Gun + id, x, y: kind === "mortar" ? y - 1 : y, z, vx: 0, vz: 0 } };
      }
    }
    return null;
  }

  /**
   * A rope of theirs is fast in something that matters (its gate, its keep, a tower, a gun, a giant of its own), and it is one it does
   * something about (AiLevel.timber.cuts, drawn once for each): whatever it was doing, it takes the flat gun that can be through that rope
   * soonest, and lays it on where the rope passes nearest. While it is at that it looks at nothing else.
   */
  private atRope(tick: number) {
    const m = this.m, l = m.world.lines!.list.find((r) => r.team !== this.team && r.state === LineState.Fast && this.minds(r));
    if (!l || l.shot !== this.dart) {
      if (this.target?.key === Aim.Rope) {
        this.target = null;
        this.lay = null;
        this.nextThink = tick + 1;
      }
      if (!l) return;
      this.dart = l.shot;
      this.cuts = this.ropeRng.next() < this.L.timber.cuts;
    }
    if (!this.cuts || this.target?.key === Aim.Rope || l.t < this.L.react) return;
    let best: { e: Emplacement; t: Target } | null = null, soon = CUTS.late;
    const H = m.emplacements[l.emp];
    for (const kind of ["chainShot", "longGun"] as const) for (const e of this.guns(kind)) {
      const yaw = e.id === this.riding ? this.aim.yaw : m.guns[e.id].yaw, seat = e.id === this.riding ? Math.max(0, this.readyAt - tick) : this.L.react + this.L.settle;
      for (let k = 2; k < 10; k++) {
        const a = k / 10, x = H.x + (l.x - H.x) * a, y = H.y + (l.y - H.y) * a, z = H.z + (l.z - H.z) * a;
        if (V.flat(x, z, e.x, e.z) < CUTS.near) continue;
        const s = solveAim(e, x, y, z);
        if (!s || !clearOfCastle(e, s.yaw, s.pitch, 1, this.team, x, z)) continue;
        const turn = ((s.yaw < yaw ? yaw - s.yaw : s.yaw - yaw) / weaponOf(e).yawRate) * 60, wait = Math.max(m.world.reload[e.id], seat + turn) + s.time * 60;
        if (wait >= soon) continue;
        soon = wait;
        best = { e, t: { key: Aim.Rope, x, y, z, vx: 0, vz: 0 } };
      }
    }
    if (!best) {
      this.cuts = false;
      return;
    }
    this.flight = null;
    if (best.e.id !== this.riding) this.take(best.e, tick);
    else this.readyAt = Math.min(this.readyAt, tick + this.L.react);
    this.target = best.t;
    this.lay = null;
    this.nextThink = tick + Math.round(CUTS.late);
  }

  /** Is what this rope is fast in worth a shot to it? */
  private minds(l: Line): boolean {
    const m = this.m;
    if (l.on === LineOn.Gun) return true;
    if (l.on === LineOn.Giant) return m.world.giants?.list.some((g) => g.id === l.id && g.team === this.team) === true;
    if (l.on !== LineOn.Stone) return false;
    const s = m.world.castle.layout.stones[l.id];
    return s.castle === this.team && (s.part === "gate" || s.part === "keep" || s.part === "tower");
  }

  // ---- 5.5: bolts ----

  /** Has its castle a springald for its captain? */
  private readonly springs: boolean;
  /** The errors of the shot at a foot it is laying (rad), drawn once for it. */
  private footErr = { yaw: 0, pitch: 0 };

  /**
   * What the next bolt is for, the first of these there is: the foot a giant stands on; a company on the road; the crew of a gun that
   * hurts it, now and then; the men round the great gun; a leaf of the gate, with a company of its own before it; else the keep, where
   * the harpoon is at it.
   */
  private boltPick(tick: number): { e: Emplacement; t: Target } | null {
    const e = this.guns("springald")[0], m = this.m;
    if (!e || (e.id === this.stuck.emp && tick < this.stuck.until)) return null;
    const at = (key: number, x: number, y: number, z: number, vx = 0, vz = 0): { e: Emplacement; t: Target } | null => {
      const s = solveAim(e, x, y, z);
      if (!s || !clearOfCastle(e, s.yaw, s.pitch, 1, this.team, x, z)) return null;
      const f = V.flightTo(e, s.yaw, s.pitch, 1, x, z, 200);
      return f && !V.ownBelow(m, this.team, f.path) ? { e, t: { key, x, y, z, vx, vz } } : null;
    };
    const tall = this.footPick(e);
    if (tall) return tall;
    const men = this.companyPick(e);
    if (men) {
      const k = at(Aim.Crowd, men.x, men.y + 1.1, men.z, men.vx, men.vz);
      if (k) return k;
    }
    if (this.L.counter > 0 && tick >= this.counterUntil && this.rng.next() < this.L.counter) {
      const g = this.threat(tick), man = g && this.crewman(g), k = man && at(Aim.Gun + g.id, man.x, man.y + 1.35, man.z);
      if (k) {
        this.counterGun = g.id;
        this.counterAt = tick;
        return k;
      }
    }
    if (m.world.hills) {
      const k = this.hillPick(tick);
      if (k) return k;
    }
    const foe = this.foe, gate = MUSTER[foe], leaves = (this._leaves ??= V.gateLeaves(m))[foe], C = m.world.castle;
    if (!this.stage && !this.atGate?.() && V.marchers(m, this.team, gate.x, gate.z, BOLTS.near) >= BOLTS.own && !V.wayIn(m, this.team)) {
      // (High on it, over the heads of whoever stands before it.)
      for (const id of leaves) {
        const s = C.layout.stones[id], k = C.dynamic[id] ? null : at(Aim.Open, s.x, s.y + s.hy * 0.35, s.z);
        if (k) return k;
      }
    }
    const k = this.slot?.(e) ?? this.longTarget();
    return at(Aim.Keep, k.x, k.y, k.z);
  }

  /** The man in the middle of the thickest knot of theirs within reach of a bolt. */
  private companyPick(e: Emplacement) {
    const m = this.m, c = V.crowdNear(m, this.foe, e.x, e.z, BOLTS.men, BOLTS.spread, BOLTS.least);
    if (!c) return null;
    let best: (typeof m.world.minions.list)[number] | null = null, near = Infinity;
    for (const mi of m.world.minions.list) {
      if (mi.team !== this.foe || mi.state !== MinionState.Upright || mi.wave < 0 || mi.role !== Role.March) continue;
      const d = V.flat(mi.x, mi.z, c.x, c.z);
      if (d < near) {
        near = d;
        best = mi;
      }
    }
    // (Not on a bridge: a bolt takes a plank out of it, and its own men want to go that way too.)
    return best && !V.nearBridge(best.x, best.z, 1) && this.sees(e, best.x, best.y + 1.1, best.z) ? best : null;
  }

  /** One of the men at a gun of theirs, or null: they are all down. */
  private crewman(g: Emplacement) {
    let best: (typeof this.m.world.minions.list)[number] | null = null, near = 3.6;
    for (const mi of this.m.world.minions.list) {
      if (mi.team !== this.foe || mi.state !== MinionState.Upright || mi.role !== Role.Crew) continue;
      const d = V.flat(mi.x, mi.z, g.x, g.z);
      if (d < near) {
        near = d;
        best = mi;
      }
    }
    return best;
  }

  /** The giants that had a bolt through the foot, and when they last had it there: for a good while after that they mind their feet (BOLT.wary). */
  private bitten = new Map<number, number>();

  /** 5.5: can it nail this giant by the foot now: its springald loaded, or nearly, his feet in reach, and he not on his guard? */
  nails(giant: number): boolean {
    const e = this.guns("springald")[0];
    return !!e && this.m.world.reload[e.id] < 50 && this.onFoot(e, { key: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, foot: giant }, false) !== null && !this.wary(giant);
  }

  private wary(giant: number): boolean {
    const at = this.bitten.get(giant);
    return at !== undefined && this.m.tick - at < BOLT.wary;
  }

  /**
   * The giant of theirs nearest its gate, if a bolt can get at his feet. He is nailed once in a good while, and nailed and on a rope he
   * goes over: so whoever has a harpoon keeps that bolt for when he is on it, unless he comes too near.
   */
  private footPick(e: Emplacement): { e: Emplacement; t: Target } | null {
    const m = this.m, home = MUSTER[this.team];
    let best: { e: Emplacement; t: Target } | null = null, near = Infinity;
    for (const G of m.world.giants?.list ?? []) {
      if (G.team === this.team || G.g.mode >= GiantMode.Dead || this.wary(G.id)) continue;
      const p = G.g.middle, d = V.flat(p.x, p.z, home.x, home.z);
      if (d >= near || V.flat(p.x, p.z, e.x, e.z) > BOLTS.tall || V.ownNear(m, this.team, p.x, p.z, 1.6)) continue;
      if (d > BOLTS.close && this.rope?.() && !this.roped?.(G.id)) continue;
      const t: Target = { key: Aim.Giant + (G.id % 30), x: p.x, y: 0.4, z: p.z, vx: 0, vz: 0, foot: G.id };
      if (!this.onFoot(e, t, false)) continue;
      best = { e, t };
      near = d;
    }
    if (best) {
      const L = this.L;
      this.footErr = { yaw: this.rng.range(-1, 1) * L.noise, pitch: this.rng.range(-1, 1) * L.noise * 0.5 };
    }
    return best;
  }

  /**
   * The lay for the foot he stands on, as it is now (into `lay`), and for how many ticks yet he stands on it: he puts the other down
   * at the end of this step, and lifts this one a moment after. Null: he is down, or cannot be had from here.
   */
  private onFoot(e: Emplacement, t: Target, lays = true): { ticks: number } | null {
    const G = this.m.world.giants?.list.find((g) => g.id === t.foot), A = GIANT_GAIT;
    if (!G || G.g.mode >= GiantMode.Dead || G.g.nailed >= 0) return null;
    const g = G.g, L = g.bodies[Limb.FootL].translation(), R = g.bodies[Limb.FootR].translation(), p = g.walking ? (g.stance ? R : L) : V.flat(L.x, L.z, e.x, e.z) < V.flat(R.x, R.z, e.x, e.z) ? L : R;
    const y = p.y + BOLT.low * 0.25, s = solveAim(e, p.x, y, p.z);
    if (!s || !clearOfCastle(e, s.yaw, s.pitch, 1, this.team, p.x, p.z)) return null;
    if (lays) {
      const o = this.offset(e.id), key = t.key;
      if (o.key !== key) {
        o.key = key;
        o.yaw = o.yaw * 0.5 + this.rng.range(-1, 1) * this.L.firstErr;
        o.pitch = o.pitch * 0.5 + this.rng.range(-1, 1) * this.L.firstErr * 0.5;
      }
      const h = holdOff(e, s, p.x, y, p.z, this.air()), c = clampAim({ yaw: h.yaw + o.yaw + this.footErr.yaw, pitch: h.pitch + o.pitch + this.footErr.pitch }, e, weaponOf(e));
      this.lay = { yaw: c.yaw, pitch: c.pitch, charge: 1, sYaw: s.yaw, sPitch: s.pitch, x: p.x, y, z: p.z, time: s.time };
    }
    return { ticks: g.walking ? ((1 - g.phase + A.both * 0.8) * A.step * 60) / (g.rate > 0.5 ? g.rate : 0.5) : 60 };
  }

  /** 5.9: the great gun on the hill, while its men have it: at the keep, a little under the floor its banner stands on, over the front tower. */
  private greatPick(): { e: Emplacement; t: Target } | null {
    const e = this.guns("bombard")[0];
    if (!e || this.m.world.reload[e.id] > this.L.settle + this.L.react + 60 || (e.id === this.stuck.emp && this.m.tick < this.stuck.until)) return null;
    const b = V.banner(this.m, this.foe), y = b.floor - 1.5 > 9 ? b.floor - 1.5 : 9;
    return { e, t: { key: Aim.Keep, x: b.x, y, z: b.z, vx: 0, vz: 0 } };
  }

  /**
   * 5.9: a shell, else a chain shot, on the other side's men on top of the hill while they have it or are taking it, and none
   * of its own are up there: now and then (AiLevel.hill), and from a Knight up whenever a company of its own is on its way to
   * the top, so that they do not come up at eight men who are waiting for them.
   */
  private hillPick(tick: number): { e: Emplacement; t: Target } | null {
    const m = this.m, H = m.world.hills!, was = this.onHill, list = m.world.minions.list;
    this.onHill = false;
    if (this.L.hill <= 0 || H.men(this.foe) < 2) return null;
    let coming = 0, near = Infinity;
    for (const id of H.seats[this.team]) {
      if (id < 0) continue;
      const d = V.flat(list[id].x, list[id].z, H.x, H.z);
      if (d < HILL_HELP.far) coming++;
      if (d < near) near = d;
    }
    // (Once it has made up its mind it stays with it until the shot is gone: it looks round every two seconds, and laying takes longer.)
    if (!was && !(this.L.hill >= HILL_HELP.from && coming >= HILL_HELP.men && near > HILL_HELP.near && tick >= this.helpUntil)) {
      if (tick < this.hillUntil) return null;
      if (this.hillRng.next() >= this.L.hill) {
        this.hillUntil = tick + HILL_LOOK;
        return null;
      }
    }
    // The middle of those of them who are up there already.
    let x = 0, z = 0, n = 0;
    for (const id of H.seats[this.foe]) {
      const p = id >= 0 ? list[id] : null;
      if (!p || V.flat(p.x, p.z, H.x, H.z) > HILL.top + 1.5) continue;
      x += p.x;
      z += p.z;
      n++;
    }
    if (n < 2) return null;
    x /= n;
    z /= n;
    const y = m.world.terrain.heightAt(x, z);
    for (const kind of ["mortar", "chainShot", "springald"] as const) {
      const up = kind === "mortar" ? 0.4 : 1.2, e = this.soonest(kind, x, y + up, z);
      // (A shell takes men on the slope from further off than those behind the baskets.)
      if (!e || m.world.reload[e.id] >= 90 || V.ownNear(m, this.team, x, z, kind === "mortar" ? 13 : 7)) continue;
      this.onHill = true;
      return { e, t: { key: Aim.Hill, x, y: y + up, z, vx: 0, vz: 0 } };
    }
    return null;
  }
  private helpUntil = 0;
  private hillUntil = 0;
  private onHill = false;

  /** The shots it still means to spend on each wagon it has seen; and those of its own it has seen in the enemy's hands. */
  private carts = new Map<number, number>();
  private stolen = new Set<number>();

  /** Will the wagon be where this shot comes down as it comes down? 1: now. 0: not yet. -1: it has gone by, or it is no longer to be had. */
  private meets(id: number, l: Lay): number {
    const c = this.m.world.wagons?.list.find((q) => q.id === id);
    if (!c || c.team === this.team || c.load === Load.None || c.state > CartState.Turn) return -1;
    const at: [number, number] = [0, 0], on: [number, number] = [0, 0], W = this.m.world.wagons!;
    W.ahead(c, l.time * 60, at);
    W.ahead(c, l.time * 60 + 30, on);
    const dx = l.x - at[0], dz = l.z - at[1];
    // Standing still, or there within half a length.
    if (dx * dx + dz * dz < 1.1) return 1;
    if (c.v < 0.05) return -1;
    return dx * (on[0] - at[0]) + dz * (on[1] - at[1]) > 0 ? 0 : -1;
  }

  /** 3.7: the plot whose house it means to burn down (-1: none yet). */
  private house = -1;

  /** 3.7: a fire shell for one of their houses that still has timber to burn, but not for the magazine: that is no fire but a bang (Dame Ember's habit: see `arson`). */
  private arsonPick(): { e: Emplacement; t: Target } | null {
    const w = this.m.world, foe = this.foe, F = w.fire;
    if (!F || !this.guns("mortar").some((e) => w.roundFor(e, 1) && w.reload[e.id] < 90)) return null;
    const c = w.castle, left = new Array<number>(PLOTS.length).fill(0);
    for (const s of c.layout.stones) if (s.castle === foe && s.plot !== undefined && s.building !== MAGAZINE && !c.dynamic[s.id] && tinder(s) && !F.burning(s.id)) left[s.plot]++;
    const plots = left.flatMap((n, p) => (n >= 8 ? [p] : []));
    if (!plots.length) return null;
    // The house she is at until it is done with (each shell on it is laid better than the last), then another.
    if (!plots.includes(this.house)) this.house = plots[(this.fireRng.next() * plots.length) | 0];
    const p = this.house, at = V.plotTarget(foe, p);
    const e = this.soonest("mortar", at.x, at.y, at.z);
    return e && w.reload[e.id] < 90 ? { e, t: { key: Aim.Raid + p, x: at.x, y: at.y, z: at.z, vx: 0, vz: 0 } } : null;
  }

  /** What a loaded mortar shells: the keep's floor under the banner, or a raid. */
  private shellTarget(): Target {
    const foe = this.foe, m = this.m;
    if (this.L.raids && this.rng.next() < this.L.raidShare) {
      // 3.3: the magazine first when its kegs stand in plain sight at 80 charges or more; then mills (its gold),
      // barracks (its waves) and the Foundry; or the masons putting the keep back.
      const stock = m.world.carriers?.status(foe).stock ?? 0;
      // 3.5: its spotter's tower (the marks its guns share) comes before the mills.
      for (const kind of stock >= RAID_STOCK ? [3, SPOTTER, 1, 0, 2] : [SPOTTER, 1, 0, 2]) {
        const plots = V.working(m, foe, kind);
        if (plots.length) {
          const p = plots[(this.rng.next() * plots.length) | 0];
          const t = V.plotTarget(foe, p);
          return { key: Aim.Raid + p, x: t.x, y: t.y, z: t.z, vx: 0, vz: 0 };
        }
      }
      const crew = m.world.works!.crews[foe];
      if (m.world.works!.status(foe).masons >= 2 && crew.job >= 0) {
        const g = m.world.terrain.heightAt(crew.spotX, crew.spotZ);
        return { key: Aim.Masons, x: crew.spotX, y: g + 0.4, z: crew.spotZ, vx: 0, vz: 0 };
      }
    }
    const b = V.banner(m, foe);
    return { key: Aim.Keep, x: b.x, y: b.floor, z: b.z, vx: 0, vz: 0 };
  }

  /** What the long gun shoots: the foot of the enemy front wall when its waves are near and there is no way in, else the keep's face. */
  private longTarget(): Target {
    const m = this.m, foe = this.foe;
    const gate = MUSTER[foe];
    const leaves = (this._leaves ??= V.gateLeaves(m));
    // M6: the tutor never opens a way in for its waves (a castle that never sent its waves had its wall breached
    // beside the gate and was stormed at 8:00); it shells your keep, where you can watch the damage on the tracker.
    if (!this.stage && V.marchers(m, this.team, gate.x, gate.z, 45) >= 3 && !V.wayIn(m, this.team) && V.gateStands(m, foe, leaves)) {
      const x = 7 * this.breachSide;
      if (!V.ownNear(m, this.team, x, V.frontFaceZ(foe), 6)) return { key: Aim.Breach, x, y: 1.1, z: V.frontFaceZ(foe), vx: 0, vz: 0 };
      this.breachSide = -this.breachSide;
    }
    const b = V.banner(m, foe);
    // Just under the floor the banner stands on (its wall gives way, the floor with it), above the front wall.
    const y = b.floor - 1.5 > 10.5 ? b.floor - 1.5 : 10.5;
    const x = [-2.6, 0, 2.6][this.faceStep % 3];
    return { key: Aim.Keep, x, y, z: V.keepFaceZ(foe), vx: 0, vz: 0 };
  }
  private _leaves: number[][] | undefined;

  // ---- 3.4: cutting the keep ----

  /**
   * Points on the foot of the enemy keep (its courses below its lowest floor) and of its buttress piers, one for each
   * piece: the middle of the face a gun can meet (the keep's outward face; a pier's outer face and its two flanks),
   * computed once.
   */
  private cands(): Cand[] {
    if (this._cands) return this._cands;
    const out: Cand[] = [];
    const layout = this.m.world.castle.layout, foe = this.foe;
    const keep = structureList(layout)[keepStructure(foe)];
    const faceOf = new Map<number, [number, number]>();
    for (const b of layout.buttresses) {
      if (b.castle !== foe) continue;
      const n = V.faceNormal(foe, b.face);
      for (let id = b.first; id < b.first + b.count; id++) faceOf.set(id, n);
    }
    for (const s of layout.stones) {
      if (s.castle !== foe || s.course >= V.FOOT_COURSES) continue;
      if (s.part === "keep") {
        // The wall's outward face: along the axis of its side of the keep.
        const rx = s.x - keep.cx, rz = s.z - keep.cz;
        const alongX = Math.abs(rz) > Math.abs(rx);
        out.push({ id: s.id, course: s.course, x: alongX ? s.x : s.x + (rx < 0 ? -s.hx : s.hx), y: s.y, z: alongX ? s.z + (rz < 0 ? -s.hz : s.hz) : s.z });
      } else if (s.part === "buttress") {
        const n = faceOf.get(s.id);
        if (!n) continue;
        const ax = n[0] !== 0 ? s.hx : s.hz, at = n[0] !== 0 ? s.hz : s.hx;
        const tx = -n[1], tz = n[0];
        out.push({ id: s.id, course: s.course, x: s.x + n[0] * ax, y: s.y, z: s.z + n[1] * ax });
        out.push({ id: s.id, course: s.course, x: s.x + tx * at, y: s.y, z: s.z + tz * at });
        out.push({ id: s.id, course: s.course, x: s.x - tx * at, y: s.y, z: s.z - tz * at });
      }
    }
    return (this._cands = out);
  }
  private _cands: Cand[] | undefined;

  /** The long guns it may ride now, the one ready first before the others (as `soonest` would take them). */
  private longGuns(): Emplacement[] {
    const out = this.guns("longGun").filter((e) => !(e.id === this.stuck.emp && this.m.tick < this.stuck.until));
    out.sort((a, b) => (this.prefer(a, b) ? -1 : this.prefer(b, a) ? 1 : a.id - b.id));
    return out;
  }

  /**
   * Cut the keep: from the first long gun that sees any point on the foot of the enemy keep (its flight there meets
   * no standing piece of the castle on the way), forecast the hit of some of those points with the mason's eye (what
   * the keep would hold with the pieces the ball would reach gone) and take the one that leaves it holding least.
   * With nothing in sight it opens the way: the gate's leaves while the gate stands, else the foot of the front wall
   * in line with the keep. Null: it will shell floors instead (the keep is falling already, or nothing can be done).
   */
  private cutPick(): { e: Emplacement; t: Target } | null {
    const m = this.m, foe = this.foe, st = m.world.statics;
    if (!st) return null;
    const ki = keepStructure(foe);
    if (st.status(ki).state !== StaticState.Standing) return null;
    const guns = this.longGuns();
    if (!guns.length) return null;
    const all = this.cands();
    if (!all.length) return null;
    const layout = m.world.castle.layout, dyn = m.world.castle.dynamic;
    const def = st.list[ki];
    for (const e of guns) {
      const seen: Seen[] = [];
      for (let k = 0; k < LOOKS; k++) {
        const c = all[(this.cutRng.next() * all.length) | 0];
        if (dyn[c.id]) continue;
        const s = solveAim(e, c.x, c.y, c.z);
        if (!s || !clearOfCastle(e, s.yaw, s.pitch, 1, this.team, c.x, c.z)) continue;
        const f = V.flightTo(e, s.yaw, s.pitch, 1, c.x, c.z);
        if (!f || !V.lineClear(m, foe, f.path, c.x, c.y, c.z)) continue;
        if (!seen.some((q) => q.c === c)) seen.push({ c, f });
      }
      if (!seen.length) continue;
      if (!this.m.spotter(this.team)) {
        // 3.5: the mason's eye is earned: with no spotter's tower of its own it forecasts nothing and cuts at one point of
        // the foot it can see, drawn at random (a guess, as a player without the eye makes). Taking the lowest, middlemost
        // point every time cut better than the forecasts do and felled keeps within 2:15 in the quick run.
        const q = seen[(this.cutRng.next() * seen.length) | 0];
        return { e, t: { key: Aim.Cut, x: q.c.x, y: q.c.y, z: q.c.z, vx: 0, vz: 0 } };
      }
      // It forecasts a few of them: drawn from those it can see.
      const w = weaponOf(e), power = w.projectile.power ?? 1;
      let best: Seen | null = null, bestHolds = Infinity;
      for (let k = 0, n = Math.min(this.L.cutTries, seen.length); k < n; k++) {
        const q = seen.splice((this.cutRng.next() * seen.length) | 0, 1)[0];
        const r = (DEFAULT_SIM.blastBase + q.f.speed * DEFAULT_SIM.blastPerSpeed) * power, r2 = r * r;
        // As castleSim's blast: the damage centres a metre along the shot; a piece within r / hard of it goes.
        const bx = q.c.x + q.f.dx, by = q.c.y + q.f.dy, bz = q.c.z + q.f.dz;
        const gone: number[] = [];
        for (const id of def.stones) {
          if (dyn[id]) continue;
          const p = layout.stones[id], h = p.hard ?? 1;
          const dx = p.x - bx, dy = p.y - by, dz = p.z - bz;
          if ((dx * dx + dy * dy + dz * dz) * h * h <= r2) gone.push(id);
        }
        const holds = st.whatIf(ki, gone).holds;
        // Ties go to the lower course, then the lower id.
        const tie = best !== null && Math.abs(holds - bestHolds) <= 1e-9 && (q.c.course < best.c.course || (q.c.course === best.c.course && q.c.id < best.c.id));
        if (holds < bestHolds - 1e-9 || tie) {
          best = q;
          bestHolds = holds;
        }
      }
      if (!best) continue;
      return { e, t: { key: Aim.Cut, x: best.c.x, y: best.c.y, z: best.c.z, vx: 0, vz: 0 } };
    }
    // Nothing in sight: open the way.
    const t = this.openTarget();
    if (!t) return null;
    const e = this.soonest("longGun", t.x, t.y, t.z);
    return e ? { e, t } : null;
  }

  /** The gate's leaves while the gate stands; else the foot of the front wall in line with the keep (a side with stone standing there). Null: nothing to open. */
  private openTarget(): Target | null {
    const m = this.m, foe = this.foe;
    const leaves = (this._leaves ??= V.gateLeaves(m));
    const fz = V.frontFaceZ(foe);
    if (V.gateStands(m, foe, leaves)) {
      let gz = 0, n = 0;
      for (const id of leaves[foe]) {
        gz += m.world.castle.layout.stones[id].z;
        n++;
      }
      return { key: Aim.Open, x: 0, y: 2.5, z: n ? gz / n : fz, vx: 0, vz: 0 };
    }
    for (let k = 0; k < 2; k++) {
      const x = 3.5 * this.breachSide;
      this.breachSide = -this.breachSide;
      this.nearIds.length = 0;
      m.world.castle.standingNear(x, 1.1, fz, 1.5, this.nearIds);
      if (this.nearIds.some((id) => m.world.castle.layout.stones[id].castle === foe && m.world.castle.layout.stones[id].part === "wall")) return { key: Aim.Open, x, y: 1.1, z: fz, vx: 0, vz: 0 };
    }
    return null;
  }
  private nearIds: number[] = [];

  // ---- 3.5: the enemy's organs ----

  /** Note when one of the enemy's organs goes down (it then leaves organs alone for a while). */
  private watchOrgans(tick: number) {
    if (!this.L.organs) return;
    for (let k = 0; k < ORGAN_KINDS.length; k++) {
      const up = this.m.organUp(this.foe, ORGAN_KINDS[k]);
      if (this.foeUp[k] && !up) this.organUntil = tick + this.L.organRest;
      this.foeUp[k] = up;
    }
  }

  /** Where a shell and a flat shot are laid for an enemy organ: [the mortar's point, the long gun's point], from the layout. */
  private organPoints(kind: number): [Target, Target] | null {
    const layout = this.m.world.castle.layout;
    const o = layout.organs[this.m.world.organs ? this.m.world.organs.index(this.foe, kind) : -1];
    if (!o || o.key < 0) return null;
    const at = (id: number, key: number): Target => {
      const p = layout.stones[id];
      return { key, x: p.x, y: p.y, z: p.z, vx: 0, vz: 0 };
    };
    const key = Aim.Bell + kind;
    const long = at(o.key, key);
    if (kind === 0) return [long, long];
    if (kind === 2) return [at(o.first, key), long]; // the mast's foot, on the keep's roof
    // The crane's wheel: the one thick piece (the treadwheel) in its range.
    let wheel = o.first;
    for (let id = o.first; id < o.first + o.count; id++) if (layout.stones[id].hx > layout.stones[wheel].hx) wheel = id;
    return [at(wheel, key), long];
  }

  /**
   * From a Knight up, in a share of its looks: an enemy organ that works and that its own side is about to make the most
   * of. The bell when two of its waves are past the stream, the crane while a way into the enemy courtyard is open, the
   * roof and mast when the enemy's men in the field outnumber its own by half again. A loaded mortar first, else the long gun.
   */
  private organPick(): { e: Emplacement; t: Target } | null {
    const m = this.m, foe = this.foe, L = this.L;
    if (!m.world.organs) return null;
    const want: number[] = [];
    if (m.organUp(foe, "bell") && V.wavesPast(m, this.team) >= BELL_WAVES) want.push(0);
    if (m.organUp(foe, "crane") && V.wayIn(m, this.team)) want.push(1);
    if (m.organUp(foe, "mast")) {
      const theirs = V.marchers(m, foe);
      if (theirs >= ORGAN_MEN && theirs >= MAST_RATIO * V.marchers(m, this.team)) want.push(2);
    }
    if (!want.length || this.organRng.next() >= L.organAims) return null;
    for (const k of want) {
      const pts = this.organPoints(k);
      if (!pts) continue;
      const [shell, ball] = pts;
      const mortar = this.soonest("mortar", shell.x, shell.y, shell.z);
      if (mortar && m.world.reload[mortar.id] < 90) return { e: mortar, t: shell };
      const gun = this.soonest("longGun", ball.x, ball.y, ball.z);
      if (gun) return { e: gun, t: ball };
    }
    return null;
  }

  /**
   * From the Warlord up: the keep holds under 0.6 and its weakest course is at the foot: a shell at the foot of the face
   * being cut (just outside it, on the ground, on the side it would fall), in the share of looks that cut.
   */
  private footTarget(): Target | null {
    const m = this.m, L = this.L, st = m.world.statics;
    if (!L.footShell || !st || this.cutRng.next() >= L.cut) return null;
    const ki = keepStructure(this.foe), s = st.status(ki);
    if (s.state !== StaticState.Standing || s.holds >= 0.6 || s.weakest < 0 || s.weakest >= V.FOOT_COURSES) return null;
    const [nx, nz] = V.faceNormal(this.foe, V.faceTowards(this.foe, s.dirX, s.dirZ));
    const def = st.list[ki], d = def.half + 0.8;
    const x = def.cx + nx * d, z = def.cz + nz * d;
    return { key: Aim.Cut, x, y: m.world.terrain.heightAt(x, z) + 0.4, z, vx: 0, vz: 0 };
  }

  /** Take a gun: the one it rode goes back to its crew, laid where it last aimed. */
  private take(e: Emplacement, tick: number) {
    const left = this.riding >= 0 ? { emplacement: this.riding, yaw: this.aim.yaw, pitch: this.aim.pitch } : undefined;
    this.send(tick, { kind: "man", emplacement: e.id, left });
    this.riding = e.id;
    const g = this.m.guns[e.id];
    this.aim = { yaw: g.yaw, pitch: g.pitch };
    this.sentYaw = this.sentPitch = NaN;
    this.readyAt = Math.max(this.readyAt, tick + this.L.react + this.L.settle);
    this.lay = null;
  }

  /** 5.5: it has been at the harpoon: back to its own gun, as it stands now. */
  private away = false;
  private back(tick: number) {
    this.away = false;
    if (this.riding < 0) return;
    this.send(tick, { kind: "man", emplacement: this.riding });
    const g = this.m.guns[this.riding];
    this.aim = { yaw: g.yaw, pitch: g.pitch };
    this.sentYaw = this.sentPitch = NaN;
    this.readyAt = Math.max(this.readyAt, tick + this.L.react + this.L.settle);
    this.target = null;
    this.lay = null;
    this.nextThink = tick;
  }

  /** The wind as it reads it: as well as it can, or as its lookout calls it while its men have the hill. */
  private air(): Air {
    const w = this.m.world, called = w.hills?.holder === this.team ? HILL_MEN.lookout : 0;
    return { x: w.wind.x, z: w.wind.z, read: Math.max(this.L.wind, called) };
  }

  /** Lay a gun on a target: the still-air aim held off for the wind it reads, plus what it has learned, its first error on a new target, and the hand's noise. */
  private layFor(e: Emplacement, w: WeaponDef, t: Target): Lay | null {
    const L = this.L, rng = this.rng;
    const lobbed = w.minSpeed < w.speed;
    const o = this.offset(e.id);
    // 3.4: cutting the keep or opening the way to it is the same castle, the same eye: no new first error for it.
    const eye = t.key === Aim.Cut || t.key === Aim.Open ? Aim.Keep : t.key;
    if (o.key !== eye) {
      // A new target: what it learned of the wind on this gun half holds; its eye is off afresh.
      o.key = eye;
      o.yaw *= 0.5;
      o.pitch *= 0.5;
      o.x *= 0.5;
      o.z *= 0.5;
      if (lobbed) {
        const r = (L.firstErrM + L.firstErrPerM * V.flat(e.x, e.z, t.x, t.z)) * dsqrt(rng.next());
        const th = rng.range(0, 2 * DPI);
        o.x += r * dcos(th);
        o.z += r * dsin(th);
      } else {
        o.yaw += rng.range(-1, 1) * L.firstErr;
        o.pitch += rng.range(-1, 1) * L.firstErr * 0.5;
      }
    }
    // Lead a moving target by the shot's flight.
    const first = reach(e, t.x, t.y, t.z);
    if (!first) return null;
    const x = t.x + t.vx * first.time, z = t.z + t.vz * first.time;
    if (lobbed) {
      const ax = x + o.x + rng.range(-1, 1) * L.noiseM, az = z + o.z + rng.range(-1, 1) * L.noiseM;
      const s = reach(e, ax, t.y, az);
      if (!s) return null;
      const c = clampAim({ yaw: s.yaw, pitch: s.pitch }, e, w);
      if (!clearOfCastle(e, c.yaw, c.pitch, s.charge, this.team, ax, az)) return null;
      return { yaw: c.yaw, pitch: c.pitch, charge: s.charge, sYaw: s.yaw, sPitch: s.pitch, x, y: t.y, z, time: s.time };
    }
    const s = reach(e, x, t.y, z);
    if (!s) return null;
    // It holds off for as much of the wind as it reads; the rest it learns from where the shot falls.
    const h = holdOff(e, s, x, t.y, z, this.air());
    const c = clampAim({ yaw: h.yaw + o.yaw + rng.range(-1, 1) * L.noise, pitch: h.pitch + o.pitch + rng.range(-1, 1) * L.noise * 0.5 }, e, w);
    if (!clearOfCastle(e, c.yaw, c.pitch, 1, this.team, x, z)) return null;
    return { yaw: c.yaw, pitch: c.pitch, charge: 1, sYaw: s.yaw, sPitch: s.pitch, x, y: t.y, z, time: s.time };
  }
}

/**
 * The still-air aim for a point, or for the nearest point short of it that
 * can be reached (a shell against a headwind, or an aim its corrections have
 * pushed past the gun's reach: the playtest pass found a Squire stalled there).
 */
function reach(e: Emplacement, x: number, y: number, z: number): AimSolution | null {
  const dx = x - e.x, dz = z - e.z;
  const d = dsqrt(dx * dx + dz * dz) + 1e-9;
  for (let back = 0; back <= 30; back += back < 6 ? 0.5 : 2) {
    const s = solveAim(e, x - (dx / d) * back, y, z - (dz / d) * back);
    if (s) return s;
  }
  return null;
}

function clamp(v: number, r: number): number {
  return v < -r ? -r : v > r ? r : v;
}
