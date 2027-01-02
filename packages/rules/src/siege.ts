// A siege of the march (content march.ts): what the script sends, when the
// siege is won or lost, and which honours are still in reach. It lives inside
// the match and steps with it, so a siege replays from its options and its
// inputs like any match. A match without siege rules never makes one.
//
// The enemy's castle is 0 and yours 1, as in Versus AI. It reads the match and
// spawns the script's companies; it draws no random numbers of its own.

import { BARREL, Earn, ENGINE_SLOT, isBolt, isLine, Limb, LINE, Load, MATCH_EMPLACEMENTS, ORGAN_KINDS, ruinPieces, SLOTS_PER_CASTLE, UNIT_NUMBER, ROUTE_NAMES, WEAPON_KINDS, weaponOf, type CastleLayout, type Emplacement, type SiegeRules, type WeaponKind } from "@keepfall/content";
import { GiantMode, GiantPhase, LineState, MinionState, Order, solveAim, Spin, StaticState, stepAim } from "@keepfall/sim";
import type { Match, MatchOptions, MatchResult } from "./match";

/** The places of both castles with these guns in them (by castle, then by slot; null or left out: empty). */
export function armPlaces(guns: readonly [readonly (WeaponKind | null)[], readonly (WeaponKind | null)[]]): Emplacement[] {
  // MATCH_EMPLACEMENTS holds your castle's slots first, then the enemy's.
  return MATCH_EMPLACEMENTS.map((e) => {
    const castle = e.id < SLOTS_PER_CASTLE ? 1 : 0;
    const weapon = guns[castle][e.id % SLOTS_PER_CASTLE];
    if (!weapon) return { ...e, empty: true };
    const { empty, ...armed } = e;
    void empty;
    return weapon === e.weapon ? armed : { ...armed, weapon, barrel: BARREL[weapon] };
  });
}

/** What a siege's match is built from: guns, buildings and orders as the siege has them. */
export function siegeOptions(rules: SiegeRules, seed: number, layout: CastleLayout): MatchOptions {
  const emplacements = armPlaces(rules.guns);
  return {
    seed,
    plan: false,
    rotate: false,
    emplacements,
    startBuildings: rules.buildings,
    gunnery: rules.gunnery,
    orders: [rules.hold[0] ? Order.Hold : Order.Advance, rules.hold[1] ? Order.Hold : Order.Advance],
    powder: rules.powder,
    ruin: ruinPieces(layout, rules.ruins),
    galleries: rules.galleries,
    breeze: rules.breeze,
    rain: rules.rain === undefined ? undefined : rules.rain * 60,
    sound: rules.sound,
    keen: rules.keen ?? [1, 1],
    stones: rules.stones,
    ...(rules.forts ? { forts: rules.forts } : {}),
    ...(rules.nations ? { nations: rules.nations } : {}),
    siege: rules,
  };
}

/** How each honour stands: still in reach, earned already (nothing can take it away), or out of reach. */
export const enum HonourState {
  Open = 0,
  Won = 1,
  Lost = -1,
}

export interface SiegeStatus {
  /** How far the goal has come, of how much (hold: seconds). */
  done: number;
  need: number;
  honours: [number, number, number];
}

/** A tower with less than this share of its pieces standing is down. */
const STUMP = 0.45;

/** What the match tells the siege each tick. */
interface Ends {
  /** A castle's keep is down; a castle's courtyard is taken. */
  keep: [boolean, boolean];
  court: [boolean, boolean];
}

export class Siege {
  done = 0;
  readonly need: number;
  readonly honours: [number, number, number] = [0, 0, 0];
  /** Enemy guns that have been knocked out at least once, by slot. */
  readonly silenced = new Uint8Array(SLOTS_PER_CASTLE);
  /** Shots you fired by hand with each kind of gun. */
  readonly fired: Record<WeaponKind, number> = { longGun: 0, mortar: 0, chainShot: 0, swivel: 0, trebuchet: 0, catapult: 0, giant: 0, bombard: 0, springald: 0, harpoon: 0 };
  /** Volleys you ordered that found a mark to fire at. */
  volleys = 0;
  private sent = 0;
  private gateLeaves: number[];
  private gunsLost = 0;
  private towersDown = 0;
  /** A tower knocked down to a stump has come down, whatever still stands of it (by structure). */
  private stump = [false, false, false, false, false];
  /** 5.4: giants the script has sent; one of theirs has laid a hand on your wall; one has lost his head. */
  private rose = 0;
  private touched = false;
  private headless = false;
  private tall: NonNullable<SiegeRules["giants"]>;
  /** 5.5: ropes of yours that parted or were cut (and whether the last one has been counted). */
  ropes = 0;
  private torn = false;
  /** ... who of theirs has been nailed to the ground, and when he was last seen so; and how many of those went over with the bolt in them. */
  private nails: Array<[giant: number, seen: number]> = [];
  nailed = 0;
  /** ... and whether the dart that is out was the crew's own (SiegeRules.hands). */
  private theirs = false;
  /** They have stood in your courtyard. */
  private entered = false;
  /** 5.2: wagons the script has sent, and has your hill been taken from you? */
  private rolled = 0;
  private evicted = false;
  private bellDown = [false, false, false];
  private gateOpen = false;
  private theirGate: number[];
  private waves: SiegeRules["waves"];
  /** Their corner towers that stood whole at the start (1 to 4): a ruin is nobody's prize. */
  private whole: number[];

  constructor(
    private m: Match,
    readonly rules: SiegeRules,
  ) {
    const g = rules.goal;
    this.need = "count" in g ? g.count : g.kind === "hold" || g.kind === "hill" ? g.seconds : 1;
    this.gateLeaves = m.world.castle.layout.stones.filter((s) => s.castle === 1 && s.part === "gate").map((s) => s.id);
    this.theirGate = m.world.castle.layout.stones.filter((s) => s.castle === 0 && s.part === "gate").map((s) => s.id);
    this.waves = [...rules.waves].sort((a, b) => a.at - b.at);
    this.tall = [...(rules.giants ?? [])].sort((a, b) => a.at - b.at);
    this.whole = [1, 2, 3, 4].filter((t) => !rules.ruins.some((r) => r.castle === 0 && "tower" in r && r.tower === t));
  }

  /** Does the script still have companies to send? */
  get pending(): boolean {
    return this.sent < this.waves.length;
  }

  /** Before the world steps: the companies whose time has come. */
  before(tick: number) {
    while (this.sent < this.waves.length && this.waves[this.sent].at * 60 <= tick) {
      const w = this.waves[this.sent++];
      this.m.army.spawnMix(w.team, ROUTE_NAMES.indexOf(w.route), w.units.map((u) => UNIT_NUMBER[u]), w.offset ?? 0, undefined, { ladder: w.ladder === true, file: w.file });
      this.m.waves[w.team]++;
    }
    while (this.rose < this.tall.length && this.tall[this.rose].at * 60 <= tick) {
      const t = this.tall[this.rose++];
      this.m.world.giants?.send(t.team, ROUTE_NAMES.indexOf(t.route), tick, t.on ?? 0);
    }
    if (this.rules.hands) this.crew(tick);
    const W = this.rules.wagons;
    if (W) while (this.rolled < W.at.length && W.at[this.rolled] * 60 <= tick) {
      this.rolled++;
      this.m.world.wagons?.send(W.castle, Load.Gold);
    }
  }

  /**
   * 5.5: you are at another machine, and your harpoon's crew have their hands free: they keep it on whichever giant is nearest
   * the castle, and as soon as somebody has nailed one to the ground they let fly at his shins, and haul, with nobody to wait for.
   */
  private crew(tick: number) {
    const m = this.m, w = m.world, e = m.emplacements[ENGINE_SLOT], l = w.lines?.of(e.id);
    if (!l) return;
    if (m.manned[1] === e.id || !w.mounts.up(e.id)) {
      this.theirs = false;
      return;
    }
    if (l.state !== LineState.Coiled) {
      if (this.theirs && l.state === LineState.Fast && l.idle <= LINE.waits) l.idle = LINE.waits + 1;
      return;
    }
    this.theirs = false;
    const g = m.guns[e.id], far = (x: number, z: number) => (x - e.x) * (x - e.x) + (z - e.z) * (z - e.z);
    let at: { x: number; y: number; z: number } | null = null, near = Infinity, held = false;
    for (const t of w.giants?.list ?? []) {
      if (t.team !== 0 || t.g.mode >= GiantMode.Dead) continue;
      const p = t.g.middle, d = far(p.x, p.z), nailed = t.g.nailed >= 0;
      if (d > LINE.rope * LINE.rope * 0.9 || (held && !nailed) || (held === nailed && d >= near)) continue;
      const leg = t.g.bodies[t.g.nailed === 0 ? Limb.ShinL : t.g.nailed === 1 ? Limb.ShinR : t.g.stance ? Limb.ShinR : Limb.ShinL].translation();
      if (!solveAim(e, leg.x, leg.y, leg.z)) continue;
      at = leg;
      near = d;
      held = nailed;
    }
    const s = at && solveAim(e, at.x, at.y, at.z, { x: w.wind.x, z: w.wind.z, read: 1 });
    if (!s) return;
    const a = stepAim({ yaw: g.yaw, pitch: g.pitch }, { dYaw: s.yaw - g.yaw, dPitch: s.pitch - g.pitch, fine: false }, e, weaponOf(e)), dy = a.yaw - s.yaw, dp = a.pitch - s.pitch;
    g.yaw = a.yaw;
    g.pitch = a.pitch;
    if (!held || w.reload[e.id] > 0 || dy * dy + dp * dp > 1e-6) return;
    m.autoShots[1]++;
    this.theirs = true;
    w.queue(tick, { kind: "fire", emplacement: e.id, yaw: a.yaw, pitch: a.pitch, charge: 1, fuse: 0, spin: Spin.None, auto: true });
  }

  /** You fired this gun by hand. */
  shot(weapon: WeaponKind) {
    this.fired[weapon]++;
  }

  /** After the world has stepped and the match has counted the storms: how the siege stands, and its end if it has come. */
  after(tick: number, ends: Ends): MatchResult | null {
    const m = this.m, w = m.world;
    // What the honours and the goal watch.
    for (const e of m.emplacements) {
      if (e.id >= SLOTS_PER_CASTLE && !e.empty && !w.mounts.up(e.id)) this.silenced[e.id - SLOTS_PER_CASTLE] = 1;
    }
    this.gunsLost = m.economy.silenced[0];
    if (m.army.attackers[1] > 0) this.entered = true;
    if (w.hills && w.hills.holder === 0) this.evicted = true;
    if (w.giants) for (const t of w.giants.list) {
      if (t.team !== 0) continue;
      if (t.phase >= GiantPhase.Wall && t.phase < GiantPhase.Dead) this.touched = true;
      if (t.g.torn & (1 << Limb.Head)) this.headless = true;
      if (!w.bolts) continue;
      // (Over while the bolt is in his foot, or within a breath of pulling it out.)
      const n = this.nails.find((q) => q[0] === t.id);
      if (t.g.nailed >= 0) {
        if (n) n[1] = tick;
        else this.nails.push([t.id, tick]);
      } else if (n && t.g.mode >= GiantMode.Dead) {
        if (n[1] >= 0 && tick - n[1] <= 120) this.nailed++;
        n[1] = -1;
      }
    }
    const rope = w.lines?.of(ENGINE_SLOT);
    if (rope) {
      if (rope.broken && !this.torn) this.ropes++;
      this.torn = rope.broken;
    }
    if (!this.gateOpen) this.gateOpen = this.theirGate.some((id) => w.castle.dynamic[id] === 1);
    if (w.organs) for (let k = 0; k < ORGAN_KINDS.length; k++) if (!w.organs.working(0, k)) this.bellDown[k] = true;
    if (w.statics) {
      let n = 0;
      for (const i of this.whole) {
        // Fallen, or knocked down to a stump.
        if (w.statics.status(i).state === StaticState.Fallen) n++;
        else if (tick % 10 === 0 || this.stump[i]) {
          const ids = w.statics.list[i].stones, dyn = w.castle.dynamic;
          let up = 0;
          for (const id of ids) if (!dyn[id]) up++;
          this.stump[i] = up < ids.length * STUMP;
          if (this.stump[i]) n++;
        }
      }
      this.towersDown = n;
    }
    let won = false, spent = false;
    const g = this.rules.goal;
    switch (g.kind) {
      case "towers":
        this.done = this.towersDown;
        won = this.done >= g.count;
        // 5.4: with nothing but giants to do it, and none left.
        spent = w.giants !== null && this.rose >= this.tall.length && w.giants.alive(1) === 0 && this.rules.guns[1].every((k) => !k);
        break;
      case "guns": {
        let n = 0;
        for (const s of this.silenced) n += s;
        this.done = n;
        won = n >= g.count;
        break;
      }
      case "magazine":
        this.done = m.estate.magazine(0) < 0 ? 1 : 0;
        won = this.done > 0;
        break;
      case "hold":
        this.done = Math.min(g.seconds, Math.floor(tick / 60));
        won = tick >= g.seconds * 60 || (!this.pending && tick % 30 === 0 && m.army.standing(0) - m.army.garrisonCount(0) <= 0);
        break;
      case "burn":
        this.done = Math.min(g.count, w.fire?.ash[0] ?? 0);
        won = this.done >= g.count;
        break;
      case "kills":
        if (tick % 6 === 0) {
          let n = 0;
          for (const x of w.minions.list) if (x.team === 0 && x.wave >= 0 && x.state !== MinionState.Upright) n++;
          this.done = Math.min(g.count, n);
        }
        won = this.done >= g.count;
        break;
      case "wagons": {
        const n = w.wagons?.count, W = this.rules.wagons;
        if (!n || !W) break;
        this.done = Math.min(g.count, n.lost[W.castle] + n.robbed[W.castle]);
        won = this.done >= g.count;
        // Too many have come home for what is still to come to be enough.
        spent = W.at.length - n.home[W.castle] < g.count;
        break;
      }
      case "giants":
        this.done = Math.min(g.count, w.giants?.fallen[0] ?? 0);
        won = this.done >= g.count;
        // One of them is through the wall: after him comes everybody else.
        spent = w.giants?.list.some((t) => t.team === 0 && t.phase >= GiantPhase.Yard && t.phase < GiantPhase.Dead) ?? false;
        break;
      case "hill": {
        const holder = w.hills?.holder ?? -1;
        this.done = Math.min(g.seconds, Math.floor(tick / 60));
        spent = holder === 0;
        won = tick >= g.seconds * 60 && holder === 1;
        break;
      }
      default:
        break;
    }
    const lost = ends.keep[1] || ends.court[1] || spent;
    if (ends.keep[0] || ends.court[0]) won = true;
    if (tick % 30 === 0 || won || lost) this.judge(tick, won);
    if (won && lost) return { winner: -1, reason: ends.keep[0] || ends.keep[1] ? "keep" : "storm", tick };
    if (lost) return { winner: 0, reason: ends.keep[1] ? "keep" : ends.court[1] ? "storm" : "goal", tick };
    if (won) return { winner: 1, reason: ends.keep[0] ? "keep" : ends.court[0] ? "storm" : "goal", tick };
    return null;
  }

  /** Where each honour stands. `final`: the siege is won now, so whatever has not failed is earned. */
  private judge(tick: number, final: boolean) {
    const m = this.m;
    const fallen = [0, 0];
    for (const x of m.world.minions.list) if (x.wave >= 0 && x.state !== MinionState.Upright) fallen[x.team]++;
    this.rules.honours.forEach((h, i) => {
      if (this.honours[i] !== HonourState.Open) return;
      /** Reached: it cannot be lost any more. Broken: it cannot be earned any more. Neither: open until the end. */
      let reached = false, broken = false, needs = false;
      switch (h.kind) {
        case "shots":
          broken = m.shots[1] > h.max;
          break;
        case "time":
          broken = tick > h.max * 60;
          break;
        case "losses":
          broken = fallen[1] > h.max;
          break;
        case "gate":
          broken = this.gateLeaves.some((id) => (m.army.gateHits.get(id) ?? 0) > 0 || m.world.castle.dynamic[id] === 1);
          break;
        case "gunsKept":
          broken = this.gunsLost > h.max;
          break;
        case "without":
          broken = this.fired[h.weapon] > 0;
          break;
        case "keepWhole":
          broken = m.floorsUnder(0) < 3;
          break;
        case "court":
          broken = this.entered;
          break;
        case "unburnt":
          broken = (m.world.fire?.ash[1] ?? 0) > h.max;
          break;
        case "ball":
          needs = true;
          reached = m.economy.ball[1] >= h.min;
          break;
        case "wagons":
          broken = (m.world.wagons?.count.home[0] ?? 0) > h.max;
          break;
        case "hill":
          broken = this.evicted;
          break;
        case "untouched":
          broken = this.touched;
          break;
        case "headless":
          needs = true;
          reached = this.headless;
          break;
        case "spared":
          broken = (m.world.giants?.fallen[1] ?? 0) > 0;
          break;
        case "felled":
          needs = true;
          reached = (m.world.giants?.fallen[0] ?? 0) >= h.min;
          break;
        case "ropes":
          broken = this.ropes > h.max;
          break;
        case "nailed":
          needs = true;
          reached = this.nailed >= h.min;
          break;
        case "bucket":
          needs = true;
          reached = m.economy.bucket[1] >= h.min;
          break;
        case "kills":
          needs = true;
          reached = fallen[0] >= h.min;
          break;
        case "organ":
          needs = true;
          reached = this.bellDown[ORGAN_KINDS.indexOf(h.organ)];
          break;
        case "gateOpen":
          needs = true;
          reached = this.gateOpen;
          break;
        case "silenced": {
          needs = true;
          let n = 0;
          for (const s of this.silenced) n += s;
          reached = n >= h.min;
          break;
        }
        case "towers":
          needs = true;
          reached = this.towersDown >= h.min;
          break;
        case "tricks": {
          needs = true;
          const t = m.economy.tricks[1];
          reached = t[Earn.Ricochet] + t[Earn.Collapse] + t[Earn.MultiKill] >= h.min;
          break;
        }
        case "volleys":
          needs = true;
          reached = this.volleys >= h.min;
          break;
        case "built":
          needs = true;
          reached = m.applied.reduce((n, a) => n + (a[1] === 1 && a[2] !== "powder" && !a[2].startsWith("hire") ? 1 : 0), 0) >= h.min;
          break;
      }
      if (reached) this.honours[i] = HonourState.Won;
      else if (broken) this.honours[i] = HonourState.Lost;
      else if (final) this.honours[i] = needs ? HonourState.Lost : HonourState.Won;
    });
  }

  status(): SiegeStatus {
    return { done: this.done, need: this.need, honours: [...this.honours] };
  }

  hashInto(out: number[]) {
    out.push(this.sent, this.done, ...this.honours, ...this.silenced, this.volleys, this.gunsLost, this.towersDown, this.entered ? 1 : 0, this.gateOpen ? 1 : 0, this.rolled, this.evicted ? 1 : 0, this.rose, this.touched ? 1 : 0, this.headless ? 1 : 0);
    // (Rope and spring only where there is any: the sieges before them keep their hashes.)
    for (const k of WEAPON_KINDS) if (this.fired[k] || !(isBolt(k) || isLine(k))) out.push(this.fired[k]);
    for (const b of this.bellDown) out.push(b ? 1 : 0);
    if (this.m.world.lines) out.push(this.ropes, this.torn ? 1 : 0, this.nailed, this.theirs ? 1 : 0, ...this.nails.flat());
  }
}
