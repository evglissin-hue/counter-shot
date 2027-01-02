// The AI's engineer (phase 5, 5.1): it lays its castle's trebuchet and
// catapult the way a player does. It turns the machine by hand at the
// machine's own pace, fills the box for as long as you must, lets go of the
// sling somewhere near the right moment, watches where the stone comes down
// and takes a share of the miss out of the next: the same eye as the gunner's
// (gunner.ts), the same levels.
//
// Deterministic: it reads the match and draws from a stream of its own.

import { CASTLE_SHAPE, castleOfEmp, isEngine, isLine, MID_Z, MUSTER, SLOTS_PER_CASTLE, TREBUCHET, CATAPULT, weaponOf, type AiLevel, type Emplacement, type EngineKind } from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt, type Rng } from "@keepfall/core";
import { chargeOver, Spin, stepAim, throwAt, type AimState } from "@keepfall/sim";
import { firstSlot, type Match, type MatchInput } from "@keepfall/rules";
import * as V from "./view";

/** What a throw is for. */
export const enum Mark {
  Keep = 1,
  /** His engine: a stone on it is worth a wall. */
  Engine = 2,
  /** Men on the road (a catapult's). */
  Men = 3,
  /** What is in front of it: his front towers, the wall either side of his gate. */
  Front = 4,
}

/** So many of its first stones a nation's engineer throws at the other castle's front. */
const OPENS = 3;
/** A share of its throws that goes for his engine rather than his keep while there is one to hit. */
const AT_ENGINE = 0.3;
/** Ticks between aim inputs while it turns (so the other side sees it move). */
const AIM_EVERY = 8;
/** Ticks from its lay to the first stone in the box, and seconds to fill it to the brim. */
const BEFORE = 20;
const FILL: Record<EngineKind, number> = { trebuchet: TREBUCHET.fill, catapult: CATAPULT.fill };
/** Ticks from pulling the pin until the stone has gone (about). */
const OVER = 150;
/** It is on its lay within this (rad). */
const ON_MARK = 0.002;
/** A knot of so many men within `spread` m is worth a bucket. */
const MEN = { spread: 7, min: 4, reach: 34 };

interface Throw {
  mark: Mark;
  x: number;
  y: number;
  z: number;
  /** Men on the move: metres a second. */
  vx: number;
  vz: number;
}

/** One machine and what is being done with it. */
interface Station {
  e: Emplacement;
  aim: AimState;
  sentAt: number;
  sentYaw: number;
  /** What it is laid for, the lay, and the tick its box is full. */
  t: Throw | null;
  yaw: number;
  charge: number;
  full: number;
  /** It has looked again at men on the move, with the machine round on them. */
  again: boolean;
  /** A stone of its own in the air, for this point; since when. */
  flying: { x: number; z: number; tick: number } | null;
  /** Not before this tick. */
  ready: number;
  /** What it has learned, taken off the point it lays on, and what for. */
  offX: number;
  offZ: number;
  eye: Mark | 0;
}

export class Engineer {
  private readonly stations: Station[] = [];
  /** Stones thrown (for tools). */
  thrown = 0;
  /** Its hands are at a machine: from the first shove of a lever until the stone has gone. */
  get at(): boolean {
    return this.m.tick < this.until || this.stations.some((s) => s.t !== null);
  }
  private until = 0;
  /** 5.5: its hands are at a harpoon just now (AiPlayer; null: it has none): it begins on nothing. */
  waits: (() => boolean) | null = null;

  constructor(
    private m: Match,
    private team: number,
    private L: AiLevel,
    private rng: Rng,
    private send: (tick: number, input: MatchInput) => void,
    /** Is its gunner at a gun of its own (then the machine is laid without anybody taking its seat)? */
    private busy: () => boolean = () => false,
  ) {
    const first = firstSlot(team);
    for (let i = first; i < first + SLOTS_PER_CASTLE; i++) {
      const e = m.emplacements[i];
      if (!e || e.empty || !isEngine(e.weapon)) continue;
      this.stations.push({ e, aim: { yaw: e.baseYaw, pitch: 0 }, sentAt: -100, sentYaw: NaN, t: null, yaw: e.baseYaw, charge: 0, full: 0, again: false, flying: null, ready: L.warmup, offX: 0, offZ: 0, eye: 0 });
    }
  }

  step(tick: number) {
    for (const s of this.stations) this.work(s, tick);
  }

  private work(s: Station, tick: number) {
    const m = this.m, w = m.world, e = s.e;
    this.learn(s, tick);
    if (!w.mounts.up(e.id)) {
      s.t = null;
      return;
    }
    if (s.flying || tick < s.ready || w.reload[e.id] > 60 || w.engines?.stones(e.id) === 0) return;
    if (!s.t) {
      if (this.waits?.()) return;
      const t = e.weapon === "catapult" ? this.men(e) : this.great(e);
      if (!t || !this.lay(s, t)) {
        s.ready = tick + 40;
        return;
      }
      s.t = t;
      s.full = 0;
      s.again = false;
      if (!this.busy() && m.manned[this.team] !== e.id) this.send(tick, { kind: "man", emplacement: e.id });
    }
    // Round to its bearing, at the machine's own pace.
    s.aim = stepAim(s.aim, { dYaw: s.yaw - s.aim.yaw, dPitch: 0, fine: false }, e, weaponOf(e));
    if (s.aim.yaw !== s.sentYaw && tick - s.sentAt >= AIM_EVERY) {
      this.send(tick, { kind: "aim", emplacement: e.id, yaw: s.aim.yaw, pitch: 0 });
      s.sentAt = tick;
      s.sentYaw = s.aim.yaw;
    }
    const off = s.aim.yaw - s.yaw;
    if (off > ON_MARK || off < -ON_MARK || w.reload[e.id] > 0) return;
    // Men do not wait for it: one more look at them before it is wound.
    if (s.t.mark === Mark.Men && !s.again) {
      s.again = true;
      const t = this.men(e);
      if (t && this.lay(s, t)) {
        s.t = t;
        return;
      }
    }
    // Then the box, for as long as anybody's takes.
    if (!s.full) s.full = tick + BEFORE + Math.round(FILL[e.weapon as EngineKind] * 60 * s.charge);
    if (tick < s.full) return;
    this.send(tick, { kind: "fire", emplacement: e.id, yaw: s.aim.yaw, pitch: 0, charge: s.charge, fuse: 0, spin: Spin.None });
    if (e.weapon === "trebuchet") {
      const slip = (this.rng.next() + this.rng.next() - 1) * this.L.slip;
      this.send(tick + 1, { kind: "loose", emplacement: e.id, at: TREBUCHET.best + slip });
    }
    this.thrown++;
    if (e.weapon === "trebuchet") this.until = tick + OVER;
    s.flying = { x: s.t.x, z: s.t.z, tick };
    s.t = null;
  }

  /** What a great stone is for: his engine, now and then, while he has one that stands; else the highest floor of his keep. */
  private great(e: Emplacement): Throw | null {
    const m = this.m, foe = 1 - this.team;
    if (this.rng.next() < AT_ENGINE + this.L.counter) {
      // (5.5: a harpoon is one.)
      for (const g of m.emplacements) if (!g.empty && (isEngine(g.weapon) || isLine(g.weapon)) && castleOfEmp(g) === foe && m.world.mounts.up(g.id)) return { mark: Mark.Engine, x: g.x, y: isLine(g.weapon) ? g.y - 0.5 : m.world.engines!.floor(g.id) + 2, z: g.z, vx: 0, vz: 0 };
    }
    // 5.4: a nation with an army behind its engine breaks the front first, towers and wall, and lets its men in; then the keep.
    const opens = m.nations[this.team] !== null && this.thrown < OPENS;
    if (opens || this.rng.next() > this.L.focus) {
      // (A gunner with his mind on it goes for the keep; another for whatever sticks up nearest.)
      const x = this.rng.range(-1, 1) < 0 ? -1 : 1, tower = this.rng.next() < 0.6;
      return { mark: Mark.Front, x: x * (tower ? CASTLE_SHAPE.half : 7), y: tower ? 6 : 5, z: V.frontFaceZ(foe), vx: 0, vz: 0 };
    }
    void e;
    const b = V.banner(m, foe);
    return { mark: Mark.Keep, x: b.x, y: b.floor + 0.6, z: b.z, vx: 0, vz: 0 };
  }

  /** Men on their way here, thickest within a catapult's reach. */
  private men(e: Emplacement): Throw | null {
    const m = this.m, dir = MUSTER[this.team].dir;
    const c = V.crowdNear(m, 1 - this.team, e.x * 0.5, e.z + dir * 42, MEN.reach, MEN.spread, MEN.min);
    return c ? { mark: Mark.Men, x: c.x, y: m.world.terrain.heightAt(c.x, c.z) + 0.6, z: c.z, vx: c.vx, vz: c.vz } : null;
  }

  /** Bearing and weight for a throw, with the hand's and the eye's errors (a shell's: AiLevel). */
  private lay(s: Station, t: Throw): boolean {
    const L = this.L, rng = this.rng, e = s.e, floor = this.m.world.engines!.floor(e.id);
    if (s.eye !== t.mark) {
      s.eye = t.mark;
      s.offX *= 0.5;
      s.offZ *= 0.5;
      const r = (L.firstErrM + L.firstErrPerM * V.flat(e.x, e.z, t.x, t.z)) * dsqrt(rng.next()), th = rng.range(0, 2 * DPI);
      s.offX += r * dcos(th);
      s.offZ += r * dsin(th);
    }
    let x = t.x + s.offX + rng.range(-1, 1) * L.noiseM, z = t.z + s.offZ + rng.range(-1, 1) * L.noiseM;
    let a = throwAt(e, floor, x, t.y, z);
    if (a && (t.vx !== 0 || t.vz !== 0)) {
      // Where they will be: while it is turned, while it is wound, and while the stones are in the air.
      const turn = a.yaw - s.aim.yaw, wait = (turn < 0 ? -turn : turn) / weaponOf(e).yawRate + (BEFORE + FILL[e.weapon as EngineKind] * 60 * a.charge) / 60;
      x += t.vx * (a.time + wait);
      z += t.vz * (a.time + wait);
      a = throwAt(e, floor, x, t.y, z) ?? a;
    }
    // (Out of its reach, short or long: as near as it goes.)
    const yaw = a ? a.yaw : throwAt(e, floor, e.x + (x - e.x) * 0.8, floor, e.z + (z - e.z) * 0.8)?.yaw;
    if (yaw === undefined) return false;
    s.yaw = yaw < e.baseYaw - e.yawLimit ? e.baseYaw - e.yawLimit : yaw > e.baseYaw + e.yawLimit ? e.baseYaw + e.yawLimit : yaw;
    s.charge = a ? a.charge : chargeOver(e, V.flat(e.x, e.z, x, z), floor - t.y);
    return true;
  }

  /** Where its last stone came down: a share of the miss comes off the next. */
  private learn(s: Station, tick: number) {
    const f = s.flying;
    if (!f) return;
    for (const l of this.m.world.landings) {
      if (l.emplacement !== s.e.id || l.auto) continue;
      s.flying = null;
      s.ready = tick + this.L.look;
      // (What came down on its own bank was a slip of the sling, and teaches it nothing.)
      if ((l.z < MID_Z) === (s.e.z < MID_Z)) return;
      const k = this.L.learn, held = (v: number) => (v < -25 ? -25 : v > 25 ? 25 : v);
      s.offX = held(s.offX - k * (l.x - f.x));
      s.offZ = held(s.offZ - k * (l.z - f.z));
      return;
    }
    if (tick - f.tick > 14 * 60) {
      s.flying = null;
      s.ready = tick + this.L.look;
    }
  }
}
