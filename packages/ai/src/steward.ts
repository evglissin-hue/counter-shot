// The AI's steward and general: it builds and buys by its plan in data
// (rebuilding a ruin first, keeping gold back for its masons), sets its
// barracks' mixes and routes, gives its waves their orders and works its
// repair switches. It sends the inputs a player would, and the match judges
// them the same way: a build it cannot pay for is refused.

import {
  AI_PLANS,
  allowedOn,
  BUILDING_KINDS,
  BUILDING_REBUILD,
  BUILDINGS,
  BUTTRESS,
  GUN_HITS,
  HIRE,
  hillAt,
  keepStructure,
  MIX_NAMES,
  PLOTS,
  POWDER,
  SLOTS_PER_CASTLE,
  REGISTER,
  REPAIR_KINDS,
  ROUTE_NAMES,
  TUTOR,
  UPGRADES,
  WAVES,
  WEAPON_COST,
  StationKind,
  type AiLevel,
  type FirstKind,
  type HireKind,
  type AiStep,
  type AiName,
  type MixName,
  type RepairKind,
  type RouteName,
  priceOf,
} from "@keepfall/content";
import type { Rng } from "@keepfall/core";
import { Order, PlotState, StaticState } from "@keepfall/sim";
import { firstSlot, type Match, type MatchInput } from "@keepfall/rules";
import * as V from "./view";

/** 3.3: the building kind number of a magazine, and the stock under which it buys powder. */
const MAGAZINE = BUILDING_KINDS.indexOf("magazine");
export const BUY_BELOW = 20;
/** 5.7: this much gold over what it keeps back is lying about: it hires, whatever its plan is waiting for. */
const RICH = 600;

export class Steward {
  /** The next step of its plan, and a step it has asked for and waits to see done. */
  step = 0;
  private asked = -1;
  private askedAt = 0;
  private plan: AiStep[];
  private order: Order = Order.Advance;
  /** Tick its standing order was last changed (an order holds a while before it changes again). */
  private orderAt = -1e9;
  private repairs: Record<RepairKind, boolean> = { gate: true, walls: true, towers: true, keep: true, works: true };
  /** Each barracks plot's route and mix as it last set them (to send only changes), and which route its waves take next in turn. */
  private routes: Array<RouteName | null> = PLOTS.map(() => null);
  private mixes: Array<MixName | null> = PLOTS.map(() => null);
  private turn = 0;
  private leaves: number[][] | null = null;
  /** 3.2: the roads it has sent waves down; the tick it last sent a wave to relay each bridge; and the barracks it has sent down a downed road for one wave. */
  private used = new Set<number>();
  private gangSent = [-1e9, -1e9, -1e9];
  private gang: { plot: number; route: RouteName; waves: number } | null = null;
  /** 3.3: the tick it last asked for a magazine (a rebuild or a new one), -1e9 if never. */
  private magAskedAt = -1e9;
  /** 3.3: the tick it first found its magazine a ruin with none standing or rising (-1: none). */
  private ruinAt = -1;

  constructor(
    private m: Match,
    private team: number,
    difficulty: AiName,
    private L: AiLevel,
    private rng: Rng,
    private send: (tick: number, input: MatchInput) => void,
    /** M6: the tutor's stage (it builds, buys and repairs by it); null for every other AI. */
    private stage: (() => number) | null = null,
    /** For tools: a plan to follow instead of the level's own. */
    plan?: AiStep[],
  ) {
    const own = m.nations[team]?.plans;
    this.plan = [...(plan ?? (own && difficulty !== "tutor" ? own[difficulty] : AI_PLANS[difficulty]))]; // its own copy: a step that must wait can be put behind the next one
    // Its castle as it finds it (M5 audit: taking over a friend's castle mid-match, it assumed Advance and every repair on).
    this.order = m.army.order[team] as Order;
    this.repairs = { ...m.repairs[team] };
    this.first = m.world.household?.first[team] ?? "guns";
  }

  private get gold(): number {
    return this.m.gold[this.team];
  }

  /** One look at the castle: a build or a buy, the barracks, the orders, the repairs, who its reserve replaces first. */
  look(tick: number) {
    this.build(tick);
    this.barracks(tick);
    this.orders(tick);
    this.switches(tick);
    this.household(tick);
  }

  /** 3.6: who its reserve replaces first, as it last set it (a match starts at guns), and the tick of its next look at it. */
  private first: FirstKind;
  private nextFirst = 0;

  /** What it should replace first now: its masons when two are lost and pieces are down, its boys when two are lost and a gun cannot pay (guns come first while a seasoned crew is short), else its guns. */
  chooseFirst(): FirstKind {
    const m = this.m, team = this.team;
    if (V.seatsLost(m, team, StationKind.Mason) >= 2 && m.world.works && m.world.works.status(team).left > 0) return "walls";
    if (V.seatsLost(m, team, StationKind.Boy) >= 2 && !V.veteranShort(m, team) && this.gunCannotPay()) return "powder";
    return "guns";
  }

  /** Does one of its armed guns lack the powder for a shot? (With no magazine system, none does.) */
  private gunCannotPay(): boolean {
    const c = this.m.world.carriers;
    if (!c) return false;
    const first = firstSlot(this.team);
    for (let i = first; i < first + SLOTS_PER_CASTLE; i++) {
      const e = this.m.emplacements[i];
      if (e && !e.empty && !c.canPay(e.id)) return true;
    }
    return false;
  }

  /** Every 10 s: send the household's order only when its choice changes. */
  private household(tick: number) {
    if (!this.L.household || this.stage || tick < this.nextFirst) return;
    this.nextFirst = tick + 10 * 60;
    const want = this.chooseFirst();
    if (want === this.first) return;
    this.first = want;
    this.send(tick, { kind: "household", first: want });
  }

  private build(tick: number) {
    if (this.stage && this.stage() < 1) return; // the tutor asleep builds and buys nothing
    const m = this.m, team = this.team, st = m.world.structures!;
    // 3.4: a keep being cut gets its buttress before anything else, even out of the gold it keeps back for its masons.
    if (!this.stage && this.buttress(tick)) return;
    // 3.3: a magazine it has lost comes before anything else: a ruin is rebuilt, and with none standing, rising or in ruins
    // (or its ruin not rising 60 s after it asked) a new one goes up on a free plot, back plots first.
    if (!this.stage && this.magazine(tick)) return;
    // A ruin first (the magazine, then a barracks), whenever it can be paid for: it costs half.
    for (const kind of [MAGAZINE, 0, 1, 2]) {
      for (let p = 0; p < PLOTS.length; p++) {
        const s = st.slot(team, p);
        if (s.state !== PlotState.Ruined || s.kind !== kind) continue;
        if (kind === MAGAZINE && this.hasMagazine()) continue; // a team holds one: a ruin beside it stays a ruin
        const k = BUILDING_KINDS[kind];
        if (this.gold >= Math.round(priceOf(this.m.nations[team], k) * BUILDING_REBUILD)) {
          this.send(tick, { kind: "build", plot: p, building: k });
          if (kind === MAGAZINE) this.magAskedAt = Math.max(this.magAskedAt, tick);
        }
        return;
      }
    }
    // 3.3: it buys powder while its stock is low (and never stacks it high): after a rebuild, before its plan's next step.
    if (!this.stage && this.buyPowder(tick)) return;
    // 5.7: gold that piles up while the plan waits for something (masons under a gun's place, a road) buys men.
    if (!this.stage && this.gold >= this.L.reserve + RICH && this.hire(tick)) return;
    // Then its plan, in order: a step it asked for is checked first.
    if (this.asked === this.step) {
      if (this.done(this.plan[this.step])) {
        const s = this.plan[this.step];
        if (s.kind === "build" && s.building === "barracks" && (s.mix || s.route)) this.send(tick, { kind: "barracks", plot: s.plot, mix: s.mix, route: s.route });
        if (s.kind === "build" && s.building === "barracks") {
          this.mixes[s.plot] = s.mix ?? "pikemen";
          this.routes[s.plot] = s.route ?? "centre";
        }
        this.step++;
        this.asked = -1;
      } else if (tick - this.askedAt < 3 * 60) return; // give it a moment to land
      else this.asked = -1;
    }
    for (; this.step < this.plan.length; this.step++) {
      let s = this.plan[this.step];
      if (this.done(s)) continue;
      if (!this.possible(s)) continue; // the plot is taken, the slot armed: passed over
      if (this.stage && (s.stage ?? 0) > this.stage()) return; // the tutor's step waits for its stage
      if (this.blocked(s)) {
        // After M5: the masonry under the slot is down, and no gun goes there until masons put it back. It asked
        // again every few seconds and built nothing else meanwhile; now the next step it can take goes first.
        const k = this.plan.findIndex((q, i) => i > this.step && !this.done(q) && this.possible(q) && !this.blocked(q));
        if (k < 0) return;
        s = this.plan.splice(k, 1)[0];
        this.plan.splice(this.step, 0, s);
      }
      // A step waits for its time, unless the gold is piling up (then it hurries on).
      if (tick < (s.after ?? 0) * 60 && this.gold < this.L.reserve + 350) return;
      const cost = this.cost(s);
      if (cost < 0) return; // not yet (an upgrade waiting for its Foundry)
      if (this.gold < cost + this.L.reserve) return;
      this.send(tick, this.input(s));
      this.asked = this.step;
      this.askedAt = tick;
      return;
    }
    // 5.7: with everything on its plan done there is always one company more to be had.
    if (!this.stage) this.hire(tick);
  }

  /** 5.7: men for the gold it has no other use for: one of the tall ones, where its nation has them and fewer than HIRE.tall are about, else a company. True if it asked for one. */
  private hire(tick: number): boolean {
    const m = this.m, team = this.team;
    if (!this.L.hires || m.nextHireIn(team as 0 | 1) > 0 || m.siege?.rules.barracks[team] === false || m.estate.workingBarracks(team).length === 0) return false;
    const tall = m.giantToHire(team as 0 | 1);
    const what: HireKind = tall ? "giant" : "company";
    if (this.gold < HIRE.price[what] + this.L.reserve || (!tall && V.standing(m, team) > WAVES.maxStanding - 16)) return false;
    // (Refused the last time, for a reason it does not see: it leaves that alone for a while, and goes on with its plan.)
    if (m.hired[team] === this.hiredThen && tick - this.hireAt < HIRE.every) return false;
    this.hiredThen = m.hired[team];
    this.hireAt = tick;
    this.send(tick, { kind: "hire", what });
    return true;
  }
  /** When it last asked for a hiring, and how many it had had by then. */
  private hireAt = -1e9;
  private hiredThen = -1;

  /**
   * 3.4: its keep holds under 0.5 (the mason's eye) and the face being cut (the one whose outward normal is nearest the
   * way it would fall) has no buttress: it buys one there (one order every 10 s). True if it asked for one this look.
   */
  private buttress(tick: number): boolean {
    const m = this.m, st = m.world.statics;
    if (!this.L.buttresses || !st || tick - this.buttressAt < 10 * 60 || this.gold < BUTTRESS.gold) return false;
    const s = st.status(keepStructure(this.team));
    if (s.state !== StaticState.Standing || s.weakest < 0 || s.holds >= 0.5) return false;
    const face = V.faceTowards(this.team, s.dirX, s.dirZ);
    if (m.buttress(this.team, face) !== 0) return false;
    this.buttressAt = tick;
    this.send(tick, { kind: "buttress", face });
    return true;
  }
  private buttressAt = -1e9;

  /**
   * 3.3: the magazine it keeps: true if it asked for a magazine this look (and waits for it, so nothing else is built).
   * No magazine standing, rising or ruined: build a new one on a free plot; a ruin it asked to rebuild that did not start
   * to rise within 60 s: a new one beside it (a ruin does not count against the one magazine a team holds).
   */
  private magazine(tick: number): boolean {
    const st = this.m.world.structures!, team = this.team;
    if (this.hasMagazine()) {
      this.ruinAt = -1;
      return false;
    }
    let ruin = false;
    for (let p = 0; p < PLOTS.length; p++) {
      const s = st.slot(team, p);
      if (s.kind === MAGAZINE && s.state === PlotState.Ruined) ruin = true;
    }
    // A ruin is rebuilt by the loop below; only one that has not risen 60 s after it was asked for gives way to a new magazine.
    if (ruin) {
      if (this.ruinAt < 0) this.ruinAt = tick;
      if (this.magAskedAt < this.ruinAt || tick - this.magAskedAt < 60 * 60) return false;
    }
    const cost = BUILDINGS.magazine.cost;
    if (ruin && this.gold < cost) return false;
    // Back plots first (the plot numbers run front to back, so the last free one), on a plot a magazine may take (3.5).
    for (let p = PLOTS.length - 1; p >= 0; p--) {
      if (st.slot(team, p).state !== PlotState.Empty || !allowedOn("magazine", p)) continue;
      if (this.gold >= cost) {
        this.send(tick, { kind: "build", plot: p, building: "magazine" });
        this.magAskedAt = tick;
      }
      return true;
    }
    return false;
  }

  /** 3.3: a magazine stands or rises (a team holds one at a time). */
  private hasMagazine(): boolean {
    const st = this.m.world.structures!;
    for (let p = 0; p < PLOTS.length; p++) {
      const s = st.slot(this.team, p);
      if (s.kind === MAGAZINE && (s.state === PlotState.Standing || s.state === PlotState.Rising)) return true;
    }
    return false;
  }

  /** 3.3: buy powder (one buy a look) when the stock is under 20, a magazine works, the store has room and the gold stands above the price and the reserve. */
  private buyPowder(tick: number): boolean {
    const c = this.m.world.carriers;
    if (!c || c.status(this.team).magazine < 0) return false;
    if (c.status(this.team).stock >= BUY_BELOW || c.room(this.team) < POWDER.buy.charges) return false;
    if (this.gold < POWDER.buy.gold + this.L.reserve) return false;
    this.send(tick, { kind: "powder" });
    return true;
  }

  /** Is a step done already? */
  private done(s: AiStep | undefined): boolean {
    if (!s) return true;
    const m = this.m;
    if (s.kind === "build") {
      const slot = m.world.structures!.slot(this.team, s.plot);
      return slot.state !== PlotState.Empty && BUILDING_KINDS[slot.kind] === s.building;
    }
    const e = m.emplacements[firstSlot(this.team) + s.slot];
    if (s.kind === "buy") return !!e && !e.empty && e.weapon === s.weapon;
    return !!e && e.upgrade === s.upgrade;
  }

  /** Could a step still be done (or is it in the way of nothing)? */
  private possible(s: AiStep): boolean {
    const m = this.m;
    // 3.5: a build step on a plot its kind may not take is passed over (the match would refuse it).
    if (s.kind === "build") return allowedOn(s.building, s.plot) && m.world.structures!.slot(this.team, s.plot).state === PlotState.Empty;
    const e = m.emplacements[firstSlot(this.team) + s.slot];
    if (!e) return false;
    if (s.kind === "buy") return !!e.empty && (e.allowed ?? []).includes(s.weapon);
    const u = UPGRADES[s.upgrade];
    return !e.empty && !e.upgrade && !!u && u.weapon === e.weapon;
  }

  /** A gun for a slot whose masonry is down (after M5): the match refuses it until that masonry stands again. */
  private blocked(s: AiStep): boolean {
    return s.kind === "buy" && this.m.world.mounts.standing(firstSlot(this.team) + s.slot) < GUN_HITS.mountBack;
  }

  /** Gold a step costs now, or -1 while it cannot be done yet. */
  private cost(s: AiStep): number {
    if (s.kind === "build") return priceOf(this.m.nations[this.team], s.building);
    if (s.kind === "buy") return WEAPON_COST[s.weapon];
    return this.m.estate.foundry(this.team) ? UPGRADES[s.upgrade].cost : -1;
  }

  private input(s: AiStep): MatchInput {
    if (s.kind === "build") return { kind: "build", plot: s.plot, building: s.building };
    if (s.kind === "buy") return { kind: "buy", emplacement: firstSlot(this.team) + s.slot, weapon: s.weapon };
    return { kind: "upgrade", emplacement: firstSlot(this.team) + s.slot, upgrade: s.upgrade };
  }

  /** Mixes and routes (from a Knight up: from what it sees), set in its last look before the waves leave. */
  private barracks(tick: number) {
    const m = this.m, team = this.team, foe = 1 - team;
    if (m.nextWaveIn(this.team) > this.L.plan + 30) return;
    const plots = m.estate.workingBarracks(team);
    if (!plots.length) return;
    this.leaves ??= V.gateLeaves(m);
    const open = m.army.bridgeOpen;
    const gateUp = V.gateStands(m, foe, this.leaves);
    const way = V.wayIn(m, team);
    // 3.2: a bridge gang works only when a wave comes down a road whose bridge is down; one barracks sends one for one wave.
    if (this.gang && m.waves[team] > this.gang.waves) this.gang = null;
    if (!this.gang && !this.stage) this.gang = this.startGang(tick, plots, open);
    for (const p of plots) {
      if (this.gang && this.gang.plot === p) {
        if (this.routes[p] !== this.gang.route) {
          this.routes[p] = this.gang.route;
          this.send(tick, { kind: "barracks", plot: p, route: this.gang.route });
        }
        continue;
      }
      let route = this.routes[p] ?? m.estate.barracks[team][p].route;
      let mix = this.mixes[p] ?? m.estate.barracks[team][p].mix;
      if (this.stage) {
        // The tutor: its first waves down a road the player's waves are not holding (the lesson: stop them with your
        // guns), later ones down the road they hold or march (an idle castle is not ground down); sappers once it fights.
        mix = TUTOR.mixes[this.stage()];
        const r = m.waves[team] < TUTOR.sneak ? this.bestRoute(open, p) : this.meetRoute(open);
        if (r) route = r;
      } else if (this.L.adapts) {
        // Its first barracks: pikes to batter a standing gate, a mixed wave to storm once there is a way in.
        if (p === 0) mix = way || !gateUp ? "mixed" : "pikemen";
        // Routes: a bridge still standing, the one with the fewest of the enemy on it, otherwise in turn.
        const r = this.matters(plots.indexOf(p), open) ?? this.bestRoute(open, p);
        if (r) route = r;
      }
      if (!open[ROUTE_NAMES.indexOf(route)]) {
        // Its bridge is down: the next one standing (its waves would reroute anyway, all together).
        const k = [0, 1, 2].find((i) => open[(ROUTE_NAMES.indexOf(route) + i) % 3]);
        if (k !== undefined) route = ROUTE_NAMES[(ROUTE_NAMES.indexOf(route) + k) % 3];
      }
      this.used.add(ROUTE_NAMES.indexOf(route));
      if (route !== this.routes[p] || mix !== this.mixes[p]) {
        this.routes[p] = route;
        this.mixes[p] = mix;
        this.send(tick, { kind: "barracks", plot: p, mix, route });
      }
    }
  }

  /**
   * 3.2, from a Knight up: a bridge is down, no wave has been sent to it in the last minute (the sim reports gangs at work: gangs.status())
   * and no gang works it now) and there is gold for a gang: one working barracks sends its next wave down that road,
   * which a gang then relays. A road it has used goes first.
   */
  private startGang(tick: number, plots: number[], open: boolean[]): { plot: number; route: RouteName; waves: number } | null {
    if (!this.L.gangs || this.gold < REGISTER.gangCost + this.L.reserve) return null;
    const working = this.m.world.gangs?.status() ?? [];
    const down = [0, 1, 2].filter((r) => !open[r] && tick - this.gangSent[r] >= 60 * 60 && !working.some((g) => g.route === r));
    if (!down.length) return null;
    down.sort((a, b) => Number(this.used.has(b)) - Number(this.used.has(a)) || a - b);
    this.gangSent[down[0]] = tick;
    return { plot: plots[0], route: ROUTE_NAMES[down[0]], waves: this.m.waves[this.team] };
  }

  /**
   * 5.2, from a Knight up: the road that matters now, for its nth working barracks. Its own hill while nobody of its own is
   * on it (men called up it need no bridge); its own pay road when two wagons have been lost there in the last three
   * minutes, or the enemy's men hold one now; every third muster the road to the enemy's pay; and (December 28) the muster
   * before that one the road under the enemy's hill, while the enemy's men have it and call the wind for his guns. One
   * company each, and the rest go where bestRoute sends them.
   */
  private matters(n: number, open: boolean[]): RouteName | null {
    const m = this.m, w = m.world.wagons, team = this.team;
    if (!this.L.roads || !w || !m.world.hills) return null;
    const side = Math.sign(hillAt(team).x);
    const flank = (s: number) => [0, 1, 2].find((r) => Math.sign(V.bridgeOf(r).x) === s && Math.abs(V.bridgeOf(r).x) > 10) ?? -1;
    const own = flank(side), pay = flank(-side);
    const tick = m.tick, lost = w.count.lost[team] + w.count.robbed[team];
    if (lost > this.lostSeen) this.lostAt.push(...Array<number>(lost - this.lostSeen).fill(tick));
    this.lostSeen = lost;
    this.lostAt = this.lostAt.filter((t) => tick - t < 180 * 60);
    // (Musters, not companies: with three barracks the match's own count goes up by three at a time, and every one was the third.)
    if (m.waves[team] !== this.wavesSeen) {
      this.wavesSeen = m.waves[team];
      this.musters++;
    }
    const want: number[] = [];
    if (m.world.hills.status(team).holder !== team) want.push(own);
    if (this.lostAt.length >= 2 || w.list.some((c) => c.castle === team && c.team !== team && c.load !== 0)) want.push(pay);
    if (!want.includes(own) && open[own] && this.musters % 3 === 2) want.push(own);
    // (The enemy's hill lies over this castle's own pay road.)
    if (!want.includes(pay) && open[pay] && this.musters % 3 === 1 && m.world.hills.status(1 - team).holder === 1 - team) want.push(pay);
    const r = want[n];
    return r === undefined || r < 0 ? null : ROUTE_NAMES[r];
  }
  private lostSeen = 0;
  private lostAt: number[] = [];
  private wavesSeen = 0;
  private musters = 0;

  /** A route for a barracks: the open bridges, the fewest enemy marchers near them; ties go in turn. */
  private bestRoute(open: boolean[], plot: number): RouteName | null {
    const foe = 1 - this.team;
    let best = -1, bestN = 1e9;
    for (let k = 0; k < 3; k++) {
      const r = (k + this.turn + plot) % 3;
      if (!open[r]) continue;
      const b = V.bridgeOf(r);
      const n = V.marchers(this.m, foe, b.x, b.z, 30);
      if (n < bestN) {
        bestN = n;
        best = r;
      }
    }
    this.turn++;
    return best >= 0 ? ROUTE_NAMES[best] : null;
  }

  /**
   * M6, the tutor's later waves: the road with the most of the player's men
   * within 30 m of its bridge; with none near any, the road the player sends
   * its waves down (they meet there); a road whose bridge is down is passed over.
   */
  private meetRoute(open: boolean[]): RouteName | null {
    const foe = 1 - this.team;
    let best = -1, bestN = 0;
    for (let r = 0; r < 3; r++) {
      if (!open[r]) continue;
      const b = V.bridgeOf(r);
      const n = V.marchers(this.m, foe, b.x, b.z, 30);
      if (n > bestN) {
        bestN = n;
        best = r;
      }
    }
    if (best < 0) {
      const k = ROUTE_NAMES.indexOf(this.m.route[foe]);
      if (k >= 0 && open[k]) best = k;
    }
    return best >= 0 ? ROUTE_NAMES[best] : null;
  }

  /** The tick a Hold began, until when none may begin, the ticks of its recent order changes, and since when a way in has stood open or shut. */
  private holdAt = -1e9;
  private holdBan = -1e9;
  private changes: number[] = [];
  private openSince = -1;
  private shutSince = -1;

  /**
   * Orders: push through a way in that stays open; hold at the markers only against a real threat (enemy men on its side of
   * the stream or at its gate, far more than its own), for a while at most; else advance. The tutor and the Squire keep the
   * old rules (a way in pushes, nothing holds).
   */
  private orders(tick: number) {
    const m = this.m, team = this.team, L = this.L;
    if (this.stage || !L.adapts) {
      let order: Order = Order.Advance;
      if (!this.stage && V.wayIn(m, team)) order = Order.Push;
      if (order !== this.order && tick - this.orderAt >= (this.order === Order.Push ? 20 : 10) * 60) this.change(tick, order);
      return;
    }
    const way = V.wayIn(m, team);
    if (way) {
      this.shutSince = -1;
      if (this.openSince < 0) this.openSince = tick;
    } else {
      this.openSince = -1;
      if (this.shutSince < 0) this.shutSince = tick;
    }
    let want: Order;
    if (this.order === Order.Push) {
      const left = !way && this.shutSince >= 0 && tick - this.shutSince >= L.pushLeave;
      want = left ? Order.Advance : Order.Push;
    } else if (way && this.openSince >= 0 && tick - this.openSince >= L.pushAfter) want = Order.Push;
    else want = Order.Advance;
    if (want === Order.Advance) {
      const mine = V.marchers(m, team), theirs = V.threat(m, team);
      const grave = theirs > mine * L.holdRatio + L.holdMargin && V.standing(m, team) < WAVES.maxStanding - L.holdNever;
      if (this.order === Order.Hold) {
        if (grave && tick - this.holdAt < L.holdMax) want = Order.Hold;
      } else if (grave && tick >= this.holdBan) want = Order.Hold;
    }
    if (want === this.order) return;
    const dwell = want === Order.Push ? L.pushDwell : L.orderDwell;
    if (tick - this.orderAt < dwell) return;
    this.changes = this.changes.filter((t) => tick - t < L.orderSpan);
    if (this.changes.length >= L.orderCap) return;
    this.change(tick, want);
  }

  private change(tick: number, order: Order) {
    if (this.order === Order.Hold) this.holdBan = tick + this.L.holdRest;
    if (order === Order.Hold) this.holdAt = tick;
    this.order = order;
    this.orderAt = tick;
    this.changes.push(tick);
    this.send(tick, { kind: "order", order });
  }

  /** Repairs: the keep, the gate and (3.5) the works always; walls and towers while there is gold for them. */
  private switches(tick: number) {
    const g = this.gold, r = this.repairs;
    // With a margin either way, so the switches do not flick back and forth as gold comes and goes.
    const tutor = this.stage ? TUTOR.repairs[this.stage()] : null;
    const want: Record<RepairKind, boolean> = tutor
      ? { gate: tutor.includes("gate"), walls: tutor.includes("walls"), towers: tutor.includes("towers"), keep: false, works: tutor.includes("works") }
      : { gate: true, keep: true, works: true, walls: r.walls ? g >= 15 : g >= 40, towers: r.towers ? g >= 50 : g >= 120 };
    for (const k of REPAIR_KINDS) {
      if (want[k] === this.repairs[k]) continue;
      this.repairs[k] = want[k];
      this.send(tick, { kind: "repair", repair: k, on: want[k] });
    }
    void MIX_NAMES;
  }
}
