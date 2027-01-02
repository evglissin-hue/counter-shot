// The AI's line hand (phase 5, 5.5): it serves its castle's harpoon the way a
// player does. It makes up its mind what the next dart is for, turns the
// engine at the engine's own pace, leads whoever walks, and when the dart has
// hold of something it winds: a Squire lets go too soon or not at all, a
// Knight keeps to what the rope bears and lets it breathe, a Warlord rides
// just over that and knows when the other end is about to give.
//
// Deterministic: it reads the match and draws from a stream of its own.

import { CASTLE_SHAPE, castleOfEmp, isLine, keepStructure, LINE, MUSTER, SLOTS_PER_CASTLE, structureList, weaponOf, type AiLevel, type Emplacement, type WeaponKind } from "@keepfall/content";
import { dcos, dsin, dsqrt, type Rng } from "@keepfall/core";
import { clampAim, GiantMode, holdOf, holdOff, LineOn, LineState, solveAim, StaticState, stepAim, type AimSolution, type AimState, type Line } from "@keepfall/sim";
import { firstSlot, type Match, type MatchInput } from "@keepfall/rules";
import * as V from "./view";

/** What a dart is for. */
export const enum Prey {
  Giant = 1,
  /** A gun of theirs (an engine, a harpoon, the great gun on the hill): + its emplacement. */
  Gun = 2,
  Gate = 3,
  Keep = 4,
  Wall = 5,
}
/** The same by name (for tools). */
export const PREY_NAMES = ["", "giant", "gun", "gate", "keep", "wall"] as const;

/** A giant is worth a dart from so near its own gate (m). */
const TALL = 92;
/** Where on him: between his legs at the knee, so much to the side of the nearer one (m). Anywhere else a dart comes out of him again. */
const LEGS = { up: 1.75, side: 0.35 };
/** So many men of its own this near the enemy's gate (m) are worth a leaf of it. */
const COMPANY = { men: 3, near: 42 };
/** What a gun of theirs is worth to it, when it has been hit by it lately and when it has not. */
const GUNS: Partial<Record<WeaponKind, readonly [number, number]>> = {
  longGun: [62, 36], trebuchet: [60, 44], bombard: [64, 50], mortar: [60, 36], harpoon: [60, 44], chainShot: [42, 24], springald: [40, 22], catapult: [34, 20], swivel: [26, 14],
};
/** How long a hit is remembered (ticks); and how long guns are left alone after a dart for one of them (after one that was fetched: AiLevel.counterRest). */
const LATELY = 25 * 60, GUNS_REST = 30 * 60;
/**
 * The keep. It pulls at one narrow band of it from `low` up (m), as low as a dart comes over the curtain wall, until that is cut through
 * (AiLevel.winch.band): spread over the whole front the same ropes never bring it down. With nothing of that band in sight any more it
 * looks so much higher (`more`). The near side is what lies so much nearer than the middle (`near`, a share of half its width). And once
 * the keep holds no more than `over`, it pulls as high up as it can reach (from `top`): there the rope has the longest lever, and over it goes.
 */
const KEEP = { low: 9, more: 3, near: 0.25, over: 0.16, top: 14.5 };
/** ... and the ways it may fall: straight at the engine, and over the corner on either hand of that (the cosine and sine of how far to the side). */
const WAYS = [[1, 0], [0.82, 0.57], [0.82, -0.57]] as const;
/** It looks at so many pieces of the keep before it makes up its mind; and a dart that passes as near as this to the middle of a loose one (m) is in it. */
const LOOKS = 44, LOOSE = 0.75;
/** The engine is on its lay within this (rad); on somebody who walks, within this. */
const ON_MARK = 0.0015, ON_MOVING = 0.006;
/** Ticks between aim inputs while it turns (so the other side sees it move); between two looks at somebody who walks. */
const AIM_EVERY = 8, FOLLOW = 5;
/** It gives a lay up after so long (ticks) and thinks again. */
const PATIENCE = 7 * 60;

/** What it is laying on. */
interface Mark {
  prey: Prey;
  /** The gun's emplacement, the giant, the stone. */
  id: number;
  x: number;
  y: number;
  z: number;
}

/** A dart of its own in the air: what for, and the still-air aim for the point it wanted (to learn from where it went). */
interface Cast {
  mark: Mark;
  sYaw: number;
  sPitch: number;
  tick: number;
}

/** How it means to wind this rope. */
const enum Hand {
  Right = 0,
  /** Whatever it hears. */
  Greedy = 1,
  /** It lets go as soon as the rope comes tight. */
  Timid = 2,
}

export class LineHand {
  /** Its engine. */
  readonly e: Emplacement;
  /** Its hands are at it: from the first shove of the lever until what the dart has hold of has come, or the rope has gone. */
  at = false;
  /** Darts fired, by what they were for (Prey), for tools. */
  readonly cast = [0, 0, 0, 0, 0, 0];
  /** What it is laying on now, and what the dart in the air, or fast in something, was for. */
  mark: Mark | null = null;
  private out: Cast | null = null;
  private aim: AimState;
  /** The lay: its errors, drawn once; the aim for the mark; the still-air aim; when it was begun, and last looked at. */
  private errs = { yaw: 0, pitch: 0 };
  private lay: AimState | null = null;
  private still: AimState = { yaw: 0, pitch: 0 };
  private since = 0;
  private looked = 0;
  /** What it has learned of this engine and the wind, and what for. */
  private off = { yaw: 0, pitch: 0, eye: 0 as Prey | 0 };
  private sentAt = -100;
  private sent: AimState = { yaw: NaN, pitch: NaN };
  private readyAt = 0;
  private nextLook = 0;
  /** It has told them to wind; how it winds this rope. */
  private winds = false;
  private hand: Hand = Hand.Right;
  /** Guns are left alone until then (ticks). */
  private gunsAt = 0;
  private leaves: number[][] | null = null;
  private face: number[] | null = null;
  private over = new Map<number, number[]>();

  /** Its castle's harpoon (null: it has none, and needs no line hand). */
  static engineOf(m: Match, team: number): Emplacement | null {
    const first = firstSlot(team);
    for (let i = first; i < first + SLOTS_PER_CASTLE; i++) {
      const e = m.emplacements[i];
      if (e && !e.empty && isLine(e.weapon)) return e;
    }
    return null;
  }

  constructor(
    private m: Match,
    private team: number,
    e: Emplacement,
    private L: AiLevel,
    private rng: Rng,
    private send: (tick: number, input: MatchInput) => void,
    /** Are its hands at something else that will not wait (a catapult's cup half filled)? */
    private busy: () => boolean = () => false,
    /** The tick a gun of theirs last hit its castle (Gunner.hurtBy). */
    private hurt: (emp: number) => number | undefined = () => undefined,
  ) {
    this.e = e;
    this.aim = { yaw: e.baseYaw, pitch: m.guns[e.id]?.pitch ?? 0 };
    this.readyAt = L.warmup;
  }

  private get foe(): 0 | 1 {
    return (1 - this.team) as 0 | 1;
  }

  /** Ticks before the dart is laid at which it goes to the engine: time to take the seat and to turn it. */
  private get early(): number {
    return this.L.winch.brisk ? this.L.react + this.L.settle + 40 : 0;
  }

  step(tick: number) {
    const m = this.m, l = m.world.lines?.of(this.e.id);
    if (!l) return;
    this.learn(tick, l);
    if (!m.world.mounts.up(this.e.id)) {
      this.leave(tick);
      return;
    }
    if (l.state === LineState.Coiled) this.turns(tick);
    else if (l.state === LineState.Fast) this.wind(tick, l);
    // (What has come loose comes in by itself, and so does an empty rope.)
    else if (l.state !== LineState.Out) this.leave(tick);
  }

  /** Is this giant on its rope? */
  has(giant: number): boolean {
    const l = this.m.world.lines?.of(this.e.id);
    return !!l && l.state === LineState.Fast && l.on === LineOn.Giant && l.id === giant;
  }

  /** Nothing to do for its hands here. */
  private leave(tick: number) {
    this.mark = this.lay = null;
    this.at = false;
    if (this.winds) this.haul(tick, false);
  }

  private haul(tick: number, on: boolean) {
    this.winds = on;
    this.send(tick, { kind: "haul", emplacement: this.e.id, on });
  }

  // ---- Laying it ----

  private turns(tick: number) {
    const m = this.m, e = this.e, left = m.world.reload[e.id];
    if (this.winds) this.haul(tick, false);
    if (!this.mark) {
      this.at = false;
      if (left > this.early || tick + left < this.L.warmup || this.busy()) return;
      // (Not brisk: it sees at its next look round that the dart is laid.)
      if (!this.L.winch.brisk && this.nextLook < tick - 1) this.nextLook = tick + this.L.think;
      if (tick < this.nextLook) return;
      const k = this.choose(tick);
      if (!k) {
        this.nextLook = tick + 60;
        return;
      }
      this.take(tick, k);
    } else if (tick - this.looked >= (this.mark.prey === Prey.Giant ? FOLLOW : 30)) {
      // Is it still there, and where is he now? (A giant comes before anything else, whatever it was laying on.)
      const tall = this.mark.prey === Prey.Giant ? null : this.giant();
      if (tall) this.take(tick, tall);
      else if (!this.follow(tick)) {
        this.mark = null;
        return;
      }
    }
    const mark = this.mark as Mark | null, lay = this.lay;
    if (!mark || !lay || tick - this.since > PATIENCE) {
      this.mark = null;
      this.nextLook = tick + 30;
      return;
    }
    const a = stepAim(this.aim, { dYaw: lay.yaw - this.aim.yaw, dPitch: lay.pitch - this.aim.pitch, fine: false }, e, weaponOf(e));
    this.aim = a;
    if ((a.yaw !== this.sent.yaw || a.pitch !== this.sent.pitch) && tick - this.sentAt >= AIM_EVERY) {
      this.send(tick, { kind: "aim", emplacement: e.id, yaw: a.yaw, pitch: a.pitch });
      this.sent = a;
      this.sentAt = tick;
    }
    if (left > 0 || tick < this.readyAt) return;
    const dy = a.yaw - lay.yaw, dp = a.pitch - lay.pitch, near = mark.prey === Prey.Giant ? ON_MOVING : ON_MARK;
    if (dy > near || dy < -near || dp > near || dp < -near) return;
    this.send(tick, { kind: "fire", emplacement: e.id, yaw: a.yaw, pitch: a.pitch, charge: 1, fuse: 0, spin: 0 });
    this.cast[mark.prey]++;
    if (mark.prey === Prey.Gun) this.gunsAt = tick + GUNS_REST;
    this.out = { mark, sYaw: this.still.yaw, sPitch: this.still.pitch, tick };
    const W = this.L.winch, r = this.rng.next();
    this.hand = r < W.greedy ? Hand.Greedy : r < W.greedy + W.timid ? Hand.Timid : Hand.Right;
    this.mark = this.lay = null;
  }

  /** It goes to the engine and lays it on this. */
  private take(tick: number, k: Mark) {
    const m = this.m, e = this.e, o = this.off, L = this.L, rng = this.rng;
    if (!this.at || m.manned[this.team] !== e.id) {
      this.send(tick, { kind: "man", emplacement: e.id });
      const g = m.guns[e.id];
      this.aim = { yaw: g.yaw, pitch: g.pitch };
      this.sent = { yaw: NaN, pitch: NaN };
      this.readyAt = Math.max(this.readyAt, tick + L.react + L.settle);
    }
    this.at = true;
    this.mark = k;
    this.since = tick;
    // (A new kind of thing: what it learned half holds, and its eye is off afresh: as the gunner's.)
    if (o.eye !== k.prey) {
      o.eye = k.prey;
      o.yaw = o.yaw * 0.5 + rng.range(-1, 1) * L.firstErr;
      o.pitch = o.pitch * 0.5 + rng.range(-1, 1) * L.firstErr * 0.5;
    }
    this.errs = { yaw: rng.range(-1, 1) * L.noise, pitch: rng.range(-1, 1) * L.noise * 0.5 };
    if (!this.follow(tick)) this.mark = null;
  }

  /** The aim for what it is laying on, as that stands or goes now. False: it has gone, or cannot be had from here. */
  private follow(tick: number): boolean {
    const k = this.mark!, m = this.m, e = this.e;
    this.looked = tick;
    let x = k.x, y = k.y, z = k.z;
    if (k.prey === Prey.Giant) {
      const t = m.world.giants?.list.find((g) => g.id === k.id);
      if (!t || t.g.mode >= GiantMode.Dead) return false;
      const at = this.legs(t.g), first = solveAim(e, at.x, at.y, at.z);
      if (!first) return false;
      // Where he will be when it gets there.
      x = at.x + t.g.way.x * first.time;
      z = at.z + t.g.way.z * first.time;
      y = m.world.terrain.heightAt(x, z) + LEGS.up;
    } else if (k.prey === Prey.Gun) {
      if (!m.world.mounts.up(k.id) || !m.world.mounts.live(k.id)) return false;
    } else if (m.world.castle.dynamic[k.id]) return false;
    const s = solveAim(e, x, y, z);
    if (!s) return false;
    this.still = { yaw: s.yaw, pitch: s.pitch };
    const h = holdOff(e, s, x, y, z, { x: m.world.wind.x, z: m.world.wind.z, read: this.L.wind });
    this.lay = clampAim({ yaw: h.yaw + this.off.yaw + this.errs.yaw, pitch: h.pitch + this.off.pitch + this.errs.pitch }, e, weaponOf(e));
    return true;
  }

  /** Where the last dart went in: a share of the miss comes off the next. */
  private learn(tick: number, l: Line) {
    const c = this.out;
    if (!c) return;
    for (const g of this.m.world.landings) {
      if (g.emplacement !== this.e.id) continue;
      const s = solveAim(this.e, g.x, g.y, g.z), k = this.L.learn, held = (v: number) => (v < -0.08 ? -0.08 : v > 0.08 ? 0.08 : v);
      this.out = null;
      if (!s) return;
      this.off.yaw = held(this.off.yaw + k * (c.sYaw - s.yaw));
      this.off.pitch = held(this.off.pitch + k * (c.sPitch - s.pitch));
      return;
    }
    if (l.state === LineState.Out || tick < c.tick + 2) return;
    // (In a gun, in a man, in a giant: it is where it was meant to be, or near enough.)
    this.out = null;
  }

  // ---- Winding ----

  /** Can its springald have the foot of this giant now (Gunner.nails)? */
  nails: (giant: number) => boolean = () => false;

  /** The dart has hold of something. (What came of it, if it was only the turf, they see to themselves.) */
  private wind(tick: number, l: Line) {
    if (l.on === LineOn.Gun) this.gunsAt = tick + (this.L.counterRest || GUNS_REST);
    // (A giant on a rope, and a bolt for his foot: then they wind by themselves while he sees to that. Nailed he has nothing to catch himself with.)
    if (l.on === LineOn.Turf || l.on === LineOn.Man || (l.on === LineOn.Giant && this.L.winch.brisk && this.nails(l.id))) return this.leave(tick);
    this.at = true;
    if (l.t < this.L.react) return;
    const want = this.pulls(l);
    if (want !== this.winds) this.haul(tick, want);
  }

  /** Do they wind now? By what the rope bears, what is left of it, and how far the other end has worked loose. */
  private pulls(l: Line): boolean {
    const W = this.L.winch, strain = l.pull / LINE.safe;
    if (this.hand === Hand.Greedy) return true;
    if (this.hand === Hand.Timid) return this.winds ? strain < 0.5 : strain < 0.12;
    let to = W.to;
    if (to > 1) {
      // It rides over what the rope bears while there is rope to spare, and to the end when the other end will give first.
      const sure = l.worn > 0.5 && this.gives(l) < this.parts(l) * 0.75;
      if (sure) return l.pull < LINE.snap * 0.97;
      if (l.frayed > W.frays) to = 0.98;
    }
    return this.winds ? strain < to : strain < (to < 1 ? W.back : W.back * 0.98);
  }

  /** Ticks until what it has hold of comes out at this strain; and until the rope parts. */
  private gives(l: Line): number {
    const C = this.m.world.castle, hold = l.on === LineOn.Gun ? LINE.gun : l.on === LineOn.Stone ? holdOf(C.layout.stones[l.id]) * (C.dynamic[l.id] ? LINE.loose : 1) : 0;
    if (!hold || l.pull <= 0) return Infinity;
    const r = l.pull / hold;
    return (1 - l.worn) / ((r * r * (0.4 + 0.6 * r) * (5 / LINE.wear)) / 60);
  }
  private parts(l: Line): number {
    if (l.pull <= LINE.safe) return Infinity;
    const over = (l.pull - LINE.safe) / (LINE.snap - LINE.safe);
    return (1 - l.frayed) / ((over * over * 0.8 + 0.2) / LINE.lasts);
  }

  // ---- What the next dart is for ----

  /** Somebody tall on his way here; else what is worth most of what it can see, or (a gunner whose mind wanders) something else of it. */
  private choose(tick: number): Mark | null {
    const tall = this.giant();
    if (tall) return tall;
    const list: Array<readonly [number, Mark]> = [];
    const gate = this.gate();
    if (gate) list.push([70, gate]);
    if (tick >= this.gunsAt) for (const g of this.guns(tick)) list.push(g);
    const keep = this.keep();
    if (keep) list.push(keep);
    if (!list.length) {
      const wall = this.wall();
      return wall;
    }
    list.sort((a, b) => b[0] - a[0] || a[1].id - b[1].id);
    if (this.rng.next() > this.L.focus) return list[(this.rng.next() * list.length) | 0][1];
    return list[0][1];
  }

  /** The giant of theirs nearest its gate, if one is near enough and can be had from here. */
  private giant(): Mark | null {
    const m = this.m, home = MUSTER[this.team];
    let best: Mark | null = null, near = TALL;
    for (const t of m.world.giants?.list ?? []) {
      if (t.team === this.team || t.g.mode >= GiantMode.Dead) continue;
      const p = t.g.middle, d = V.flat(p.x, p.z, home.x, home.z);
      if (d >= near) continue;
      const at = this.legs(t.g);
      // (Not into the back of one of its own who is at him already.)
      if (!solveAim(this.e, at.x, at.y, at.z) || V.ownNear(m, this.team, at.x, at.z, 1.2)) continue;
      best = { prey: Prey.Giant, id: t.id, ...at };
      near = d;
    }
    return best;
  }

  /** Between his legs at the knee, and a little over to the nearer. */
  private legs(g: { middle: { x: number; z: number }; heading: number }): { x: number; y: number; z: number } {
    const e = this.e, lx = dcos(g.heading), lz = -dsin(g.heading), side = (e.x - g.middle.x) * lx + (e.z - g.middle.z) * lz > 0 ? LEGS.side : -LEGS.side;
    const x = g.middle.x + lx * side, z = g.middle.z + lz * side;
    return { x, y: this.m.world.terrain.heightAt(x, z) + LEGS.up, z };
  }

  /** A leaf of their gate, with a company of its own before it and no way in. */
  private gate(): Mark | null {
    const m = this.m, at = MUSTER[this.foe];
    if (V.marchers(m, this.team, at.x, at.z, COMPANY.near) < COMPANY.men || V.wayIn(m, this.team)) return null;
    this.leaves ??= V.gateLeaves(m);
    let best: Mark | null = null, near = Infinity;
    for (const id of this.leaves[this.foe]) {
      const s = m.world.castle.layout.stones[id];
      if (m.world.castle.dynamic[id]) continue;
      // (High on it, over the heads of whoever stands before it.)
      const y = s.y + s.hy * 0.3, d = V.flat(this.e.x, this.e.z, s.x, s.z);
      if (d < near && this.sees(s.x, y, s.z)) {
        best = { prey: Prey.Gate, id, x: s.x, y, z: s.z };
        near = d;
      }
    }
    return best;
  }

  /** Guns of theirs that stand and can be seen from here, and what each is worth. */
  private guns(tick: number): Array<readonly [number, Mark]> {
    const m = this.m, mounts = m.world.mounts, out: Array<readonly [number, Mark]> = [], first = firstSlot(this.foe);
    for (let id = first; id < first + SLOTS_PER_CASTLE; id++) {
      const e = m.emplacements[id], worth = e && !e.empty ? GUNS[e.weapon] : undefined;
      if (!worth || castleOfEmp(e) !== this.foe || !mounts.up(id) || !mounts.live(id)) continue;
      // (One that will not fire for a good while does no harm yet.)
      if (m.world.reload[id] > 40 * 60) continue;
      const was = this.hurt(id), [x, y, z] = mounts.centre(id);
      if (!this.sees(x, y, z)) continue;
      out.push([was !== undefined && tick - was < LATELY ? worth[0] : worth[1], { prey: Prey.Gun, id, x, y, z }]);
    }
    return out;
  }

  /**
   * The pieces of their keep it may pull at, and how far over each is along the three ways the keep may fall for it: straight at the
   * engine, and over the corner on either hand of that (WAYS; in half widths of the keep from its middle).
   */
  private facing(): number[] {
    if (this.face) return this.face;
    const layout = this.m.world.castle.layout, k = structureList(layout)[keepStructure(this.foe)], x = this.e.x - k.cx, z = this.e.z - k.cz, d = dsqrt(x * x + z * z) * k.half, out: number[] = [];
    for (const id of k.stones) {
      const s = layout.stones[id], ahead = ((s.x - k.cx) * x + (s.z - k.cz) * z) / d, aside = ((s.x - k.cx) * -z + (s.z - k.cz) * x) / d;
      if (s.part !== "keep" || s.y <= KEEP.low) continue;
      const over = WAYS.map(([c, n]) => ahead * c + aside * n);
      this.over.set(id, over);
      if (over.some((v) => v > KEEP.near)) out.push(id);
    }
    return (this.face = out);
  }

  /**
   * Where to pull at the keep. A keep goes over when one whole course of it is gone on the side it is to fall to: as long as one stone
   * of that course stands out there, the rest stands on it. So a good captain takes, of all the places he can see, the one that leaves
   * least to do of some course for one of the ways it may fall, and so finishes the row he has begun, and goes round the corner with it.
   * Whoever has a spotter's tower sees what each of a few such places would leave the keep with (3.5), and takes the worst. A poor one
   * pulls wherever he likes. Worth more the less it holds.
   */
  private keep(from: Emplacement = this.e): readonly [number, Mark] | null {
    const st = this.m.world.statics, status = st?.status(keepStructure(this.foe)), band = this.L.winch.band;
    if (status?.state === StaticState.Toppling || status?.state === StaticState.Fallen) return null;
    const holds = status?.holds ?? 1, k = (holds <= KEEP.over && band < 4 ? this.mouthful(from, KEEP.top, Infinity, true) : null) ?? this.mouthful(from, KEEP.low, KEEP.low + band) ?? this.mouthful(from, KEEP.low + band, KEEP.low + band + KEEP.more);
    return k ? [38 + 40 * (1 - holds), k] : null;
  }

  private mouthful(from: Emplacement, low: number, high: number, last = false): Mark | null {
    const m = this.m, C = m.world.castle, stones = C.layout.stones, all = this.facing().filter((id) => stones[id].y > low && stones[id].y < high && !C.dynamic[id]), st = m.world.statics;
    if (!all.length) return null;
    const keen = this.L.winch.band < 4, eye = keen && !last && st !== null && m.spotter(this.team), ki = keepStructure(this.foe), rubble = keen ? this.rubble() : [];
    // What still stands of each course for each way it may fall.
    const left = new Map<number, number>();
    for (const id of this.facing()) if (!C.dynamic[id]) this.over.get(id)!.forEach((v, w) => v > KEEP.near && left.set(stones[id].course * 8 + w, (left.get(stones[id].course * 8 + w) ?? 0) + 1));
    let best: Mark | null = null, most = -Infinity, seen = 0;
    for (let k = 0; k < LOOKS; k++) {
      const id = all[(this.rng.next() * all.length) | 0], s = stones[id];
      // (From in front, or from the side: a wall that runs away from it still shows it its face.)
      const aside = k % 2 === 1 && s.shape === "box";
      const [x, z] = aside ? V.sideOf(C.layout, id, from.x) : V.faceOf(C.layout, id, from.x, from.z), comes = last || !keen ? [] : this.comes(id, x, s.y, z);
      let worth = this.rng.next() * 0.05;
      if (last) worth += s.y;
      // (Of the course it would leave least of: how much of what is left of that comes now.)
      const takes = new Map<number, number>();
      let does = 0;
      for (const o of comes) this.over.get(o)?.forEach((v, w) => {
        if (v <= KEEP.near) return;
        const c = stones[o].course * 8 + w, n = (takes.get(c) ?? 0) + 1;
        takes.set(c, n);
        does = Math.max(does, n / left.get(c)!);
      });
      worth += does;
      if ((!eye && worth <= most) || !this.sees(x, s.y, z, from, rubble)) continue;
      if (eye) {
        worth = worth * 0.01 - st.whatIf(ki, comes).holds;
        if (++seen > this.L.cutTries) break;
        if (worth <= most) continue;
      }
      most = worth;
      best = { prey: Prey.Keep, id, x, y: s.y, z };
    }
    return best;
  }

  /** What lies loose in and about the holes of their keep, over the curtain wall: where each piece is (x, y, z). A dart that goes into one of those fetches it, and the keep is none the worse. */
  private rubble(): number[] {
    const C = this.m.world.castle, out: number[] = [];
    for (const id of structureList(C.layout)[keepStructure(this.foe)].stones) {
      if (!C.dynamic[id] || C.shattered[id]) continue;
      const p = C.bodies[id].translation();
      if (p.y > KEEP.low - 1) out.push(p.x, p.y, p.z);
    }
    return out;
  }

  /** What a dart that sits here in this piece would fetch out with it (Lines.fetch). */
  private comes(id: number, x: number, y: number, z: number): number[] {
    const C = this.m.world.castle, stones = C.layout.stones, s = stones[id], near: number[] = [], T = LINE.takes, takes = s.look === "boulder" ? T.boulder : s.look === "log" ? T.log : s.material === "stone" ? T.brick : T.other;
    C.standingNear(x, y, z, LINE.tear, near);
    const along = near.filter((o) => o !== id && stones[o].part !== "storey" && stones[o].part !== "banner").map((o) => [(stones[o].x - x) * (stones[o].x - x) + (stones[o].y - y) * (stones[o].y - y) + (stones[o].z - z) * (stones[o].z - z), o] as const);
    return [id, ...along.filter((o) => o[0] <= LINE.tear * LINE.tear).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, takes).map((o) => o[1])];
  }

  /** Where the keep wants a bolt, from a gun of its own: beside the hole. */
  slot(from: Emplacement): { x: number; y: number; z: number } | null {
    return this.keep(from)?.[1] ?? null;
  }

  /** Nothing else in sight: the front wall, beside the gate. */
  private wall(): Mark | null {
    const m = this.m, C = m.world.castle, near: number[] = [], z = V.frontFaceZ(this.foe), side = this.rng.next() < 0.5 ? -1 : 1;
    C.standingNear(side * (4 + this.rng.next() * 5), 4.5, z, 1.5, near);
    for (const id of near) {
      const s = C.layout.stones[id];
      if (s.castle !== this.foe || s.part !== "wall" || s.y > CASTLE_SHAPE.wallTop) continue;
      const [x, fz] = V.faceOf(C.layout, id, this.e.x, this.e.z);
      if (this.sees(x, s.y, fz)) return { prey: Prey.Wall, id, x, y: s.y, z: fz };
    }
    return null;
  }

  /** Can a dart (or a shot of another gun's) get there: in its reach, with nothing of their castle in the way, nothing that lies loose before it (`rubble`), and nobody of its own. */
  private sees(x: number, y: number, z: number, from: Emplacement = this.e, rubble: readonly number[] = []): boolean {
    const s: AimSolution | null = solveAim(from, x, y, z);
    if (!s) return false;
    const f = V.flightTo(from, s.yaw, s.pitch, 1, x, z, 200);
    if (!f || !V.lineClear(this.m, this.foe, f.path, x, y, z) || V.ownBelow(this.m, this.team, f.path)) return false;
    const P = f.path;
    for (let i = Math.max(0, P.length - 15); i < P.length; i += 3)
      for (let k = 0; k < rubble.length; k += 3) {
        const dx = P[i] - rubble[k], dy = P[i + 1] - rubble[k + 1], dz = P[i + 2] - rubble[k + 2];
        if (dx * dx + dy * dy + dz * dz < LOOSE * LOOSE) return false;
      }
    return true;
  }
}
