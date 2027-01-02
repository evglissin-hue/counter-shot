// Repairs (phase 2 M4): each castle's masons walk from their yard by the
// workshop to the damage and rebuild it, a section at a time and the lowest
// course first: a stone goes back only where what it rests on stands and its
// place is clear. Rubble in the way is carried off (or, if it is a stone of
// the same section whose own place is ready, set back there), fallen bodies
// are carried out of the way, and anything else in the place (a minion, a
// shot, a ladder) makes them wait. Every stone costs gold, paid through the
// match's policy, which also says which kinds of section a castle repairs.
// Masons run from enemy minions close by and go back once it is calm; a
// mason knocked down is replaced at the yard after a while. While timber in
// their castle burns they leave all that and throw water (3.7): each at the
// nearest, lowest, hottest piece the others are not at.
// Deterministic: crews and masons in a fixed order, Rapier's deterministic
// queries sorted, + - * / and comparisons.

import { CRANE, FIRE, keepDoor, MARCH, masonRefuge, masonYard, ORGAN_KINDS, REPAIR, REPAIR_ORDER, repairCost, repairSections, sectionOf, StationKind, STRUCTURE, Unit, workSpot, type RepairKind, type RepairSection } from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt } from "@keepfall/core";
import { Action, type Army, type Emit } from "./army";
import type { CastleSim } from "./castleSim";
import { EventKind, WORKS_STRIDE } from "./frame";
import { MinionState, Role, yawOf, type Minion, type Minions } from "./minions";
import type { Fire } from "./fire";
import type { Household } from "./household";
import { navCell, navWalkable, type NavGrid } from "./nav";
import { LOCAL_INF } from "./local";
import { OrganWait, type Organs } from "./organs";
import type { Terrain } from "./terrain";

/** What a match decides about repairs: which kinds of section a castle repairs, and paying for each stone. */
export interface WorksPolicy {
  allowed(team: number, kind: RepairKind): boolean;
  /** Take `cost` gold from the team; false (and nothing taken) if it cannot pay. */
  pay(team: number, cost: number): boolean;
}

/** What a mason is doing (Minion.task). */
export const enum MasonTask {
  Home = 0,
  Walk = 1,
  Work = 2,
  Flee = 3,
  /** 3.7: fighting a fire. */
  Fire = 4,
}

/** Why a crew is not putting stones back right now (for the HUD). */
export const enum WorksHold {
  /** At work. */
  None = 0,
  /** Waiting for gold. */
  Gold = 1,
  /** Something they cannot move is in the way (a minion, a shot, a ladder). */
  Blocked = 2,
  /** Enemy minions at the damage. */
  Danger = 3,
  /** Nothing to repair (or nothing allowed). */
  Idle = 4,
  /** 3.7: fighting a fire. */
  Fire = 5,
}

interface Crew {
  castle: 0 | 1;
  wave: number;
  /** Per place in the crew: its mason (minion id) or -1, and the tick a replacement comes (-1: none due). */
  masons: number[];
  due: number[];
  /** The section being rebuilt (index into repairSections) and the stone that goes back next, or -1. */
  job: number;
  next: number;
  /** Where the masons stand for the next stone (world x, z), and the job that place was chosen for. */
  spotX: number;
  spotZ: number;
  spotJob: number;
  hold: WorksHold;
  /** Pieces still down in the job's section. */
  left: number;
  /** 3.7: per place in the crew, the burning piece he is throwing at (-1: none), where he stands to throw, and ticks to his next bucket. */
  at: number[];
  atX: number[];
  atZ: number[];
  pour: number[];
  /** Stones put back, pieces of rubble and bodies carried off, and gold spent. */
  laid: number;
  cleared: number;
  spent: number;
}

/** Places checked for the next stone each time a crew plans. */
const CHECKS = 16;
/** A mason's mallet comes down this often while it works (ticks): the renderer and the sound follow `act`. */
const STROKE = 45;
/** Masons work on stones up to this far (m) from where they stand before they move along. */
const REACH = 5;

export class Works {
  readonly crews: Crew[];
  /** Set by the match; without one, every section is repaired for nothing. */
  policy: WorksPolicy | null = null;
  /** 5.5: this stone lies in the other side's meadow: until then there is nothing to put back. */
  taken(id: number, until: number) {
    this.leave.set(id, until);
  }

  /** 3.4: may masons put this piece back (a buttress only once it is bought)? Set by the world when the layout has buttresses. */
  mendable: ((id: number) => boolean) | null = null;
  /** 3.4 rule 12: what the statics pass knows of the keeps and towers (a load / carry ratio per course, a structure's holds); null without one. */
  statics: {
    ratio(i: number, course: number): number;
    structureOf(id: number): number;
    status(i: number): { holds: number };
  } | null = null;
  /** 3.5: the world's organs (set by the sandbox once both exist; null without organs). Masons obey the crane and say why an organ waits. */
  organs: Organs | null = null;
  /**
   * 3.6: the household, once the match has one. With it set a mason who falls is reported to it (lostWorker) and never
   * replaced here (REPAIR.respawn is for worlds without a household): the household sends the next of its reserve,
   * through refill().
   */
  household: Household | null = null;
  /** 3.7: what burns (set by the world). */
  fire: Fire | null = null;
  /** Burning pieces nobody could get near, passed over until the crews look afresh. */
  private hopeless = new Set<number>();
  /** Sections nobody can get near at the moment (looked at again as often). */
  private noWay = new Set<number>();
  /** Stones just set, and when; and those that came loose again at once, and until when they are let be (REPAIR.leave). */
  private fresh = new Map<number, number>();
  private leave = new Map<number, number>();
  private tick = 0;
  private sections: RepairSection[];
  private sectionOf: Int16Array;
  /** Per castle, per organ (ORGAN_KINDS order): its Works section (index into sections), or -1. */
  private organSec: number[][];
  private dir: [number, number] = [0, 0];

  constructor(
    private minions: Minions,
    private castle: CastleSim,
    private terrain: Terrain,
    private army: Army,
    private nav: NavGrid,
    private emit: Emit,
  ) {
    this.sections = repairSections(castle.layout);
    this.sectionOf = sectionOf(castle.layout);
    this.organSec = [0, 1].map((c) => {
      const mine = this.sections.filter((sec) => sec.castle === c && sec.kind === "works");
      return ORGAN_KINDS.map((_, k) => (mine[k] ? mine[k].index : -1));
    });
    this.crews = [0, 1].map((c) => ({
      castle: c as 0 | 1, wave: -1, masons: [], due: [], job: -1, next: -1, spotX: 0, spotZ: 0, spotJob: -1, hold: WorksHold.Idle, left: 0, at: [], atX: [], atZ: [], pour: [], laid: 0, cleared: 0, spent: 0,
    }));
  }

  /** A castle's masons, at their yard (the start of a match). */
  spawnCrew(castle: 0 | 1, count = REPAIR.crew) {
    const crew = this.crews[castle];
    if (crew.wave < 0) crew.wave = this.army.newWave(castle, 1, true);
    for (let k = 0; k < count; k++) {
      crew.masons.push(-1);
      crew.due.push(-1);
      this.spawnMason(crew, crew.masons.length - 1);
    }
  }

  /** 3.6: the household's next hand takes a fallen mason's place: a new mason out of the keep's door (he walks to his work by his own rules). Returns his minion (-1: this castle has no crew or no such place). */
  refill(castle: 0 | 1, slot: number): number {
    const crew = this.crews[castle];
    if (!crew || crew.wave < 0 || slot < 0 || slot >= crew.masons.length || crew.masons[slot] >= 0) return -1;
    const d = keepDoor(castle);
    return this.spawnMason(crew, slot, d.x + ((slot % 2) - 0.5) * 1.2, d.z).id;
  }

  private spawnMason(crew: Crew, slot: number, atX?: number, atZ?: number): Minion {
    const y = masonYard(crew.castle);
    const x = atX ?? y.x + ((slot % 2) - 0.5) * 1.2, z = atZ ?? y.z + (Math.floor(slot / 2) - 0.5) * 1.2;
    const m = this.army.spawnAt(crew.castle, crew.wave, Unit.Mason, x, z, 0);
    m.role = Role.Mason;
    m.home = crew.castle;
    m.post = slot;
    m.task = MasonTask.Home;
    m.cool = 0;
    crew.masons[slot] = m.id;
    crew.at[slot] = -1;
    crew.atX[slot] = crew.atZ[slot] = crew.pour[slot] = 0;
    return m;
  }

  /** Every crew plans and every mason moves and works (after the army's step, before physics). */
  step(tick: number) {
    this.tick = tick;
    if (tick % 120 === 0) {
      this.hopeless.clear();
      this.noWay.clear();
      for (const [id, until] of this.leave) if (tick >= until) this.leave.delete(id);
    }
    if (tick % 15 === 0) {
      for (const [id, at] of this.fresh) {
        if (this.castle.dynamic[id]) this.leave.set(id, tick + REPAIR.leave);
        else if (tick - at < REPAIR.gave) continue;
        this.fresh.delete(id);
      }
    }
    for (const crew of this.crews) {
      if (crew.wave < 0) continue;
      for (let k = 0; k < crew.masons.length; k++) {
        const id = crew.masons[k];
        if (id >= 0 && this.minions.list[id].state !== MinionState.Upright) {
          crew.masons[k] = -1;
          if (this.household?.started) this.household.lostWorker(crew.castle, StationKind.Mason, k, tick);
          else crew.due[k] = tick + REPAIR.respawn;
        }
        if (crew.masons[k] < 0 && crew.due[k] >= 0 && tick >= crew.due[k]) {
          crew.due[k] = -1;
          this.spawnMason(crew, k);
        }
      }
      if ((tick + crew.castle * 15) % 30 === 0 || (crew.next < 0 && crew.job >= 0 && tick % 5 === 0)) {
        this.plan(crew);
        if (crew.at.some((id) => id >= 0)) crew.hold = WorksHold.Fire;
      }
      for (let k = 0; k < crew.masons.length; k++) {
        const id = crew.masons[k];
        if (id >= 0) this.think(crew, this.minions.list[id], k, tick);
      }
    }
  }

  private allowed(team: number, kind: RepairKind): boolean {
    return this.policy ? this.policy.allowed(team, kind) : true;
  }

  /** Pieces of a section that are down (and that masons may put back). */
  private down(sec: RepairSection): number {
    let n = 0;
    for (const id of sec.stones) if (this.castle.dynamic[id] && this.may(id)) n++;
    return n;
  }

  /** 3.4: may masons put this piece back (not a buttress that is not bought)? 3.5: and, with the crane down, only low work. */
  private may(id: number): boolean {
    return !this.castle.busy[id] && !this.leave.has(id) && (this.mendable === null || this.mendable(id)) && !this.high(id);
  }

  /** 3.5: is this piece high work (its foot at CRANE.low or above) while its castle's crane does not work? The crane's own pieces are never high work. */
  private high(id: number): boolean {
    const o = this.organs;
    if (!o) return false;
    const s = this.castle.layout.stones[id];
    if (s.castle === 2) return false;
    const crane = ORGAN_KINDS.indexOf("crane");
    if (s.organ === crane || o.working(s.castle, crane)) return false;
    return s.y - s.hy >= CRANE.low;
  }

  /**
   * 3.5: can masons do the work that saves this section's structure now? With the crane working, yes; with it down, only
   * if the down piece (standing on something) in the course carrying the most for what is left is low work. A tower whose
   * cut is above CRANE.low waits for the crane, not the crew laying low pieces that do not save it.
   */
  private savable(sec: RepairSection): boolean {
    const o = this.organs, st = this.statics;
    if (!o || !st || o.working(sec.castle, ORGAN_KINDS.indexOf("crane"))) return true;
    const i = st.structureOf(sec.stones[0]);
    if (i < 0) return true;
    const L = this.castle.layout;
    let best = -Infinity, high = false;
    for (const id of sec.stones) {
      if (!this.castle.dynamic[id] || this.castle.busy[id] || (this.mendable !== null && !this.mendable(id)) || !this.supported(id)) continue;
      const q = st.ratio(i, L.stones[id].course);
      if (q > best) {
        best = q;
        high = L.stones[id].y - L.stones[id].hy >= CRANE.low;
      }
    }
    return best > -Infinity && !high;
  }

  /** 3.5: the crane's section when it does not work and has a piece that can go back now, else -1. */
  private craneFirst(crew: Crew): number {
    const o = this.organs;
    const crane = ORGAN_KINDS.indexOf("crane");
    const k = this.organSec[crew.castle][crane];
    if (!o || k < 0 || o.working(crew.castle, crane) || !this.allowed(crew.castle, "works")) return -1;
    const sec = this.sections[k];
    for (const id of sec.stones) {
      if (!this.castle.dynamic[id] || !this.may(id) || !this.supported(id)) continue;
      const w = workSpot(this.castle.layout, sec, id);
      return this.army.enemyNear(crew.castle, w.x, w.z, unsafe(sec)) ? -1 : k;
    }
    return -1;
  }

  /** 3.5: say why each organ of the crew's castle that is down is not being put back (Organs.wait). */
  private setWaits(crew: Crew) {
    const o = this.organs;
    if (!o) return;
    const crane = ORGAN_KINDS.indexOf("crane");
    const craneUp = o.working(crew.castle, crane);
    for (let k = 0; k < ORGAN_KINDS.length; k++) {
      const i = o.index(crew.castle, k);
      if (i < 0) continue;
      let w: OrganWait;
      if (o.works[i] || (crew.job >= 0 && crew.job === this.organSec[crew.castle][k])) w = OrganWait.None;
      else if (!this.allowed(crew.castle, "works")) w = OrganWait.Off;
      else {
        let ground = 0, low = 0;
        for (const id of o.ids[i]) {
          if (!this.castle.dynamic[id] || !this.supported(id)) continue;
          ground++;
          if (!this.high(id)) low++;
        }
        w = ground === 0 ? OrganWait.Footing : !craneUp && k !== crane && low === 0 ? OrganWait.Crane : OrganWait.Busy;
      }
      o.wait[i] = w;
    }
  }

  /** Does what this piece rests on stand (or is there masonry beside it to bond to)? Gate leaves do not carry the wall over them for this. */
  private supported(id: number): boolean {
    const L = this.castle.layout;
    const s = L.stones[id];
    if (s.grounded) return true;
    const dyn = this.castle.dynamic;
    let any = false;
    for (const b of L.below[id]) {
      if (!dyn[b]) any = true;
      else if (L.stones[b].part !== "gate") return false;
    }
    if (any) return true;
    for (const b of L.side[id]) if (!dyn[b]) return true;
    return false;
  }

  /** Is everything in the way something masons can carry off (rubble, fallen bodies)? */
  private movable(other: number[]): boolean {
    for (const h of other) {
      const mid = this.minions.of(h);
      if (mid === undefined || this.minions.list[mid].state !== MinionState.Frozen) return false;
    }
    return true;
  }

  /** Choose the crew's section and the stone that goes back next, then say why each organ that is down waits. */
  private plan(crew: Crew) {
    this.planJob(crew);
    this.setWaits(crew);
  }

  /**
   * Choose the crew's section (keep it while it has work) and the stone that goes back next. `avoid`: a section given up
   * on this plan (the crane, when every piece of it that could go back is blocked where it goes).
   */
  private planJob(crew: Crew, avoid = -1) {
    const team = crew.castle;
    if (crew.job >= 0) {
      const sec = this.sections[crew.job];
      if (!this.allowed(team, sec.kind) || this.down(sec) === 0) crew.job = -1;
    }
    // Rule 12: a keep or tower near falling is mended before anything else, whatever the crew is at, while the course
    // that saves it is work they can do (3.5: low work, with the crane down). 3.5: then, with the crane down, the crane
    // (its own pieces are low work) before anything else: without it nothing above CRANE.low goes back.
    let cf = this.craneFirst(crew);
    if (cf === avoid || this.noWay.has(cf)) cf = -1;
    const cur = crew.job >= 0 ? this.sections[crew.job] : null;
    if (!(cur && this.statics && this.urgent(cur) && this.savable(cur))) {
      const u = this.statics ? this.pickUrgent(crew) : -1;
      if (u >= 0) crew.job = u;
      else if (cf >= 0) crew.job = cf;
    }
    if (crew.job < 0) crew.job = this.pickJob(crew);
    if (crew.job < 0) {
      crew.next = -1;
      crew.left = 0;
      crew.hold = WorksHold.Idle;
      return;
    }
    const sec = this.sections[crew.job];
    crew.left = this.down(sec);
    // Candidates: pieces that can go back now, in the lowest few courses that have any, nearest the crew first
    // (a course higher costs as much as four metres of walking), so they build up the gap without crossing it for every stone.
    const L = this.castle.layout;
    const cand: number[] = [];
    let lowest = -1;
    const structure = this.statics && (sec.kind === "keep" || sec.kind === "towers") ? this.statics.structureOf(sec.stones[0]) : -1;
    if (structure >= 0) {
      // Rule 12: the course carrying the most (highest load / carry) goes back first; ties go to the lower course.
      let best = -Infinity;
      for (const id of sec.stones) {
        if (!this.castle.dynamic[id] || !this.may(id) || !this.supported(id)) continue;
        const c = L.stones[id].course;
        const q = this.statics!.ratio(structure, c);
        if (lowest < 0 || q > best || (q === best && c < lowest)) {
          best = q;
          lowest = c;
        }
      }
      if (lowest >= 0) {
        for (const id of sec.stones) {
          if (this.castle.dynamic[id] && this.may(id) && this.supported(id) && L.stones[id].course === lowest) cand.push(id);
        }
      }
    } else {
      for (const id of sec.stones) {
        if (!this.castle.dynamic[id] || !this.may(id) || !this.supported(id)) continue;
        const c = L.stones[id].course;
        if (lowest < 0) lowest = c;
        if (c > lowest + 2) break;
        cand.push(id);
      }
    }
    const here = crew.spotJob === crew.job;
    const score = (id: number) => {
      const s = L.stones[id];
      if (!here) return s.course * 1000 + id * 0.001;
      const w = workSpot(L, sec, id);
      const dx = w.x - crew.spotX, dz = w.z - crew.spotZ;
      return (s.course - lowest) * 4 + dsqrt(dx * dx + dz * dz) + id * 1e-6;
    };
    const keyed = cand.map((id) => ({ id, k: score(id) }));
    keyed.sort((a, b) => a.k - b.k);
    let found = -1, blocked = -1, checks = 0;
    for (const { id } of keyed) {
      if (checks++ >= CHECKS) break;
      const p = this.castle.inPlace(id, this.terrain.handles);
      if (p.other.length && !this.movable(p.other)) {
        if (blocked < 0) blocked = id;
        continue;
      }
      found = id;
      break;
    }
    crew.next = found >= 0 ? found : blocked;
    // 3.5: the crane first, unless every piece of it that could go back is blocked where it goes: then other work meanwhile.
    const craneBlocked = cf >= 0 && crew.job === cf && found < 0;
    if (crew.next < 0 || craneBlocked) {
      // Nothing here can go back yet (what it rests on is down in another section): another job first.
      const other = this.pickJob(crew, crew.job);
      if (other >= 0 && other !== crew.job) {
        crew.job = other;
        this.planJob(crew, craneBlocked ? cf : -1);
        return;
      }
      if (crew.next < 0) {
        crew.hold = WorksHold.Idle;
        return;
      }
    }
    // The crew keeps its place while the next stone is within reach of it, so they do not re-form for every stone.
    const w = workSpot(this.castle.layout, sec, crew.next);
    const mx = w.x - crew.spotX, mz = w.z - crew.spotZ;
    if (crew.job !== crew.spotJob || mx * mx + mz * mz > REACH * REACH) {
      crew.spotX = w.x;
      crew.spotZ = w.z;
      crew.spotJob = crew.job;
    }
    const at = this.standing(crew, crew.spotX, crew.spotZ);
    if (!at) {
      // Rubble or a ruin all round it: something else until that has changed.
      this.noWay.add(sec.index);
      crew.job = crew.next = crew.spotJob = -1;
      crew.hold = WorksHold.Blocked;
      return;
    }
    crew.spotX = at.x;
    crew.spotZ = at.z;
    crew.hold = found < 0 ? WorksHold.Blocked : this.army.enemyNear(team, w.x, w.z, unsafe(sec)) ? WorksHold.Danger : crew.hold === WorksHold.Gold ? WorksHold.Gold : WorksHold.None;
  }

  /**
   * Where the crew stands to work from (x, z): there, if somebody out of the keep's door or one of the masons can walk to it;
   * else the nearest place round it that can be walked to and from which they still reach. Null: nowhere.
   */
  private standing(crew: Crew, x: number, z: number): { x: number; z: number } | null {
    const L = this.army.local, c = crew.castle, d = keepDoor(c);
    const from = [{ x: d.x, z: d.z }];
    for (const id of crew.masons) if (id >= 0 && this.minions.list[id].state === MinionState.Upright) from.push({ x: this.minions.list[id].x, z: this.minions.list[id].z });
    for (const p of from) if (L.cost(c, x, z, p.x, p.z) < LOCAL_INF) return { x, z };
    for (const p of from) {
      for (let r = 1; r <= REACH; r++) {
        let best: { x: number; z: number } | null = null, bc = LOCAL_INF;
        for (let k = 0; k < 12; k++) {
          const a = (k * DPI) / 6, px = x + r * dcos(a), pz = z + r * dsin(a);
          const cost = L.cost(c, p.x, p.z, px, pz);
          if (cost < bc) {
            bc = cost;
            best = { x: px, z: pz };
          }
        }
        if (best) return best;
      }
    }
    return null;
  }

  /**
   * The most urgent section with work that can start now: the gate, then
   * walls, towers and the keep (as allowed); the lowest gap first, then the
   * most damage. `skip` is left out (a section that must wait for another).
   */
  private pickJob(crew: Crew, skip = -1): number {
    if (this.statics) {
      const u = this.pickUrgent(crew, skip);
      if (u >= 0) return u;
    }
    let best = -1, bestScore = Infinity;
    for (let k = 0; k < REPAIR_ORDER.length; k++) {
      const kind = REPAIR_ORDER[k];
      if (!this.allowed(crew.castle, kind)) continue;
      for (const sec of this.sections) {
        if (sec.castle !== crew.castle || sec.kind !== kind || sec.index === skip || this.noWay.has(sec.index)) continue;
        let n = 0, low = 1000, first = -1;
        for (const id of sec.stones) {
          if (!this.castle.dynamic[id] || !this.may(id)) continue;
          n++;
          const c = this.castle.layout.stones[id].course;
          if (c < low && this.supported(id)) {
            low = c;
            first = id;
          }
        }
        if (!n || first < 0) continue;
        const w = workSpot(this.castle.layout, sec, first);
        if (this.army.enemyNear(crew.castle, w.x, w.z, unsafe(sec))) continue;
        const score = k * 100000 + low * 100 - (n < 99 ? n : 99);
        if (score < bestScore) {
          bestScore = score;
          best = sec.index;
        }
      }
    }
    return best;
  }

  /** 3.4 rule 12: is this a keep or tower section whose structure holds under 1 - STRUCTURE.urgent? */
  private urgent(sec: RepairSection): boolean {
    if (!this.statics || (sec.kind !== "keep" && sec.kind !== "towers")) return false;
    const i = this.statics.structureOf(sec.stones[0]);
    return i >= 0 && this.statics.status(i).holds < 1 - STRUCTURE.urgent;
  }

  /** The urgent section (a keep or tower near falling) with work that can start now, the lowest holds first; -1 if none. */
  private pickUrgent(crew: Crew, skip = -1): number {
    let best = -1, bestHolds = Infinity;
    for (const sec of this.sections) {
      if (sec.castle !== crew.castle || sec.index === skip || this.noWay.has(sec.index) || !this.allowed(crew.castle, sec.kind) || !this.urgent(sec) || !this.savable(sec)) continue;
      let first = -1;
      for (const id of sec.stones) {
        if (this.castle.dynamic[id] && this.may(id) && this.supported(id)) {
          first = id;
          break;
        }
      }
      if (first < 0) continue;
      const w = workSpot(this.castle.layout, sec, first);
      if (this.army.enemyNear(crew.castle, w.x, w.z, unsafe(sec))) continue;
      const h = this.statics!.status(this.statics!.structureOf(sec.stones[0])).holds;
      if (h < bestHolds) {
        bestHolds = h;
        best = sec.index;
      }
    }
    return best;
  }

  private think(crew: Crew, m: Minion, slot: number, tick: number) {
    const team = crew.castle;
    const army = this.army;
    // Something went up or fell across where he stands: he steps off it to open ground close by.
    const off = army.stepOff(m.x, m.z, MARCH.cutOffSearch);
    if (off) {
      m.x = off.x;
      m.z = off.z;
      m.y = army.surface(off.x, off.z, navCell(off.x, off.z));
    }
    // On the lookout: run from enemy minions close by, back once it has been calm for a while.
    if ((tick + m.id) % 6 === 0) {
      if (army.enemyNear(team, m.x, m.z, REPAIR.flee)) {
        m.task = MasonTask.Flee;
        m.cool = REPAIR.calmTicks;
      } else if (m.task === MasonTask.Flee && army.enemyNear(team, m.x, m.z, REPAIR.calm)) m.cool = REPAIR.calmTicks;
    }
    if (m.task === MasonTask.Flee) {
      if (--m.cool <= 0) m.task = MasonTask.Home;
      const r = masonRefuge(team);
      const tx = r.x + ((slot % 2) - 0.5) * 1.4, tz = r.z + (Math.floor(slot / 2) - 0.5) * 1.0;
      this.walkTo(m, tx, tz, m.speed * 1.25);
      return;
    }
    if (this.fight(crew, m, slot, tick)) return;
    const working = crew.job >= 0 && crew.next >= 0 && crew.hold !== WorksHold.Danger;
    let tx: number, tz: number;
    if (working) {
      // Spread along the face, square to the line from the spot to the stone.
      const s = this.castle.layout.stones[crew.next];
      let nx = s.x - crew.spotX, nz = s.z - crew.spotZ;
      const nl = dsqrt(nx * nx + nz * nz) + 1e-9;
      nx /= nl;
      nz /= nl;
      const along = (slot - (crew.masons.length - 1) / 2) * REPAIR.spread;
      tx = crew.spotX - nz * along;
      tz = crew.spotZ + nx * along;
    } else {
      const y = masonYard(team);
      tx = y.x + ((slot % 2) - 0.5) * 1.2;
      tz = y.z + (Math.floor(slot / 2) - 0.5) * 1.2;
    }
    // A mason at work stays at it when he is nudged a little off his place; one on his way stops close to it.
    const near = m.task === MasonTask.Work && working ? 0.9 : 0.4;
    const far = (x: number, z: number) => (x - m.x) * (x - m.x) + (z - m.z) * (z - m.z) > near * near;
    if (working && far(tx, tz) && army.local.cost(team, tx, tz, m.x, m.z) >= LOCAL_INF) {
      // His place along the face is inside a wall, or shut off by rubble: he joins the others at the spot itself.
      tx = crew.spotX;
      tz = crew.spotZ;
    }
    if (far(tx, tz)) {
      m.task = MasonTask.Walk;
      if (!this.walkTo(m, tx, tz, m.speed)) army.move(m, 0, 0, 0, NaN, Action.Stand);
      return;
    }
    if (!working) {
      m.task = MasonTask.Home;
      army.move(m, 0, 0, 0, team === 0 ? DPI : 0, Action.Stand);
      return;
    }
    if (m.task !== MasonTask.Work) {
      m.task = MasonTask.Work;
      // Staggered, so the crew's mallets do not fall together.
      if (m.cool < 12 + slot * 9) m.cool = 12 + slot * 9;
      m.act = (slot * 11) % STROKE;
    }
    const s = this.castle.layout.stones[crew.next];
    const fx = s.x - m.x, fz = s.z - m.z;
    const fl = dsqrt(fx * fx + fz * fz);
    if (--m.cool <= 0) this.work(crew, m);
    army.move(m, 0, 0, 0, fl > 0.05 ? yawOf(fx / fl, fz / fl) : m.yaw, Action.Work);
    if (m.act >= STROKE) m.act = 0;
  }

  /**
   * 3.7: while timber in his castle burns a mason leaves his work, runs to where he can reach it and throws a bucket every
   * FIRE.bucket.every ticks. False: nothing burns that he can get at (he goes on as before).
   */
  private fight(crew: Crew, m: Minion, slot: number, tick: number): boolean {
    const fire = this.fire, team = crew.castle;
    let id = crew.at[slot];
    if (!fire || fire.alight[team] === 0) {
      if (id >= 0) {
        crew.at[slot] = -1;
        m.cool = 20;
      }
      return false;
    }
    if (crew.pour[slot] > 0) crew.pour[slot]--;
    if (id >= 0 && !fire.burning(id)) id = crew.at[slot] = -1;
    if (id < 0 || (tick + slot * 11) % 90 === 0) {
      const taken = crew.at.filter((t, k) => k !== slot && t >= 0);
      for (let tries = 0; tries < 3; tries++) {
        const t = fire.target(team, m.x, m.z, taken, this.hopeless);
        if (t < 0) break;
        if (t === id) break; // still the one
        const p = fire.middle(t), door = keepDoor(team);
        const spot: [number, number] | null = fire.high(t) ? [door.x + (slot - (crew.masons.length - 1) / 2) * 1.1, door.z] : this.throwFrom(team, m, p.x, p.z);
        if (!spot) {
          this.hopeless.add(t);
          continue;
        }
        id = crew.at[slot] = t;
        crew.atX[slot] = spot[0];
        crew.atZ[slot] = spot[1];
        break;
      }
    }
    if (id < 0) return false;
    const army = this.army;
    const dx = crew.atX[slot] - m.x, dz = crew.atZ[slot] - m.z;
    if (dx * dx + dz * dz > 0.5 * 0.5) {
      if (m.task !== MasonTask.Fire || dx * dx + dz * dz > 1) {
        m.task = MasonTask.Walk;
        if (this.walkTo(m, crew.atX[slot], crew.atZ[slot], m.speed * 1.5)) return true;
        // The way there has closed since.
        this.hopeless.add(id);
        crew.at[slot] = -1;
        army.move(m, 0, 0, 0, NaN, Action.Stand);
        return true;
      }
    }
    m.task = MasonTask.Fire;
    const p = fire.middle(id);
    const fx = p.x - m.x, fz = p.z - m.z, fl = dsqrt(fx * fx + fz * fz);
    if (crew.pour[slot] <= 0) {
      crew.pour[slot] = FIRE.bucket.every;
      m.act = 0;
      this.emit(EventKind.Bucket, m.id, p.x, p.y, p.z);
      if (fire.douse(id)) crew.at[slot] = -1;
    }
    army.move(m, 0, 0, 0, fl > 0.05 ? yawOf(fx / fl, fz / fl) : m.yaw, Action.Throw);
    return true;
  }

  /** Where in his castle a mason can stand to throw at a point: walkable, near enough and not too near, the least walk from where he is. Null: nowhere. */
  private throwFrom(team: number, m: Minion, px: number, pz: number): [number, number] | null {
    const B = FIRE.bucket, nav = this.nav;
    const d0 = dsqrt((m.x - px) * (m.x - px) + (m.z - pz) * (m.z - pz));
    if (d0 <= B.from && d0 >= B.near) return [m.x, m.z];
    let best: [number, number] | null = null, bc = LOCAL_INF;
    for (const r of [B.near + 0.4, (B.near + B.from) / 2, B.from - 0.2]) {
      for (let k = 0; k < 12; k++) {
        const a = (k * DPI) / 6;
        const x = px + r * dcos(a), z = pz + r * dsin(a), c = navCell(x, z);
        if (c < 0 || !navWalkable(nav.kind[c])) continue;
        // (Walking there costs what walking back does: one field serves every place he might go.)
        const cost = this.army.local.cost(team, m.x, m.z, x, z);
        if (cost < bc) {
          bc = cost;
          best = [x, z];
        }
      }
    }
    return best;
  }

  /** Walk a mason towards a point in its castle, by the ladder if he is cut off from it; false if there is no way. */
  private walkTo(m: Minion, x: number, z: number, speed: number): boolean {
    const army = this.army;
    if (army.climbOut(m, m.home, x, z)) return true;
    // When his last step went nowhere (the blended way pushes him at a step he cannot take) he follows his own cell's way down, as the boys do.
    const L = army.local, stalled = m.vx * m.vx + m.vz * m.vz < 0.01;
    if (!(stalled && L.downhill(m.home, x, z, m.x, m.z, this.dir)) && !L.steer(m.home, x, z, m.x, m.z, this.dir)) return false;
    army.move(m, this.dir[0], this.dir[1], speed, NaN, Action.Walk);
    return true;
  }

  /** One mason's turn of work on the crew's next stone: carry off what is in the way, or put the stone back. */
  private work(crew: Crew, m: Minion) {
    const id = crew.next;
    const castle = this.castle;
    if (id < 0 || !castle.dynamic[id]) {
      crew.next = -1;
      m.cool = 20;
      return;
    }
    const p = castle.inPlace(id, this.terrain.handles);
    for (const h of p.other) {
      const mid = this.minions.of(h);
      if (mid !== undefined && this.minions.list[mid].state === MinionState.Frozen) {
        const b = this.minions.list[mid].parts[1].translation();
        this.minions.bury(mid);
        this.emit(EventKind.Cleared, -1, b.x, b.y, b.z);
        crew.cleared++;
        m.cool = REPAIR.clear;
        return;
      }
    }
    if (p.other.length) {
      crew.hold = WorksHold.Blocked;
      m.cool = 30;
      return;
    }
    if (p.pieces.length) {
      // Rubble in the place: a stone of this section whose own place is ready goes back there; anything else is carried off.
      const r = p.pieces[0];
      const t = castle.bodies[r].translation();
      if (this.sectionOf[r] === crew.job && this.supported(r) && !this.high(r)) {
        const q = castle.inPlace(r, this.terrain.handles);
        if (!q.pieces.length && !q.other.length && this.lay(crew, m, r, t.x, t.y, t.z)) return;
        if (crew.hold === WorksHold.Gold) return;
      }
      castle.carryOff(r);
      this.emit(EventKind.Cleared, r, t.x, t.y, t.z);
      crew.cleared++;
      m.cool = REPAIR.clear;
      return;
    }
    const was = castle.shattered[id] ? null : castle.bodies[id].translation();
    if (this.lay(crew, m, id, was ? was.x : 0, was ? was.y : -1000, was ? was.z : 0)) crew.next = -1;
  }

  /** Put a piece back, if the castle can pay for it. */
  private lay(crew: Crew, m: Minion, id: number, wx: number, wy: number, wz: number): boolean {
    const s = this.castle.layout.stones[id];
    const cost = repairCost(s);
    if (this.policy && !this.policy.pay(crew.castle, cost)) {
      crew.hold = WorksHold.Gold;
      m.cool = 30;
      return false;
    }
    this.castle.restore(id);
    this.fresh.set(id, this.tick);
    this.emit(EventKind.Laid, id, wx, wy, wz);
    if (s.part === "gate") this.army.gateHits.delete(id);
    crew.laid++;
    crew.spent += cost;
    if (crew.hold === WorksHold.Gold) crew.hold = WorksHold.None;
    m.cool = s.part === "gate" ? REPAIR.hang : s.part === "keep" ? REPAIR.layKeep : REPAIR.lay;
    m.act = 0;
    return true;
  }

  /** Repairs under way for the renderer (WORKS_STRIDE each). Returns the count. */
  collect(out: Float32Array): number {
    let n = 0;
    for (const crew of this.crews) {
      if (crew.job < 0 || crew.next < 0 || (n + 1) * WORKS_STRIDE > out.length) continue;
      let at = 0;
      for (const id of crew.masons) if (id >= 0 && this.minions.list[id].task === MasonTask.Work) at++;
      if (!at) continue;
      const s = this.castle.layout.stones[crew.next];
      const o = n * WORKS_STRIDE;
      out[o] = crew.castle;
      out[o + 1] = s.x;
      out[o + 2] = s.y;
      out[o + 3] = s.z;
      out[o + 4] = crew.spotX;
      out[o + 5] = crew.spotZ;
      out[o + 6] = crew.next;
      out[o + 7] = at;
      n++;
    }
    return n;
  }

  /** A crew's state for the HUD: the section's name, pieces left, why it waits, masons standing. */
  status(castle: number): { job: string; left: number; hold: WorksHold; masons: number; laid: number; cleared: number; spent: number } {
    const crew = this.crews[castle];
    let up = 0;
    for (const id of crew.masons) if (id >= 0 && this.minions.list[id].state === MinionState.Upright) up++;
    return { job: crew.job >= 0 ? this.sections[crew.job].name : "", left: crew.left, hold: crew.hold, masons: up, laid: crew.laid, cleared: crew.cleared, spent: crew.spent };
  }

  hashInto(out: number[]) {
    for (const c of this.crews) {
      out.push(c.wave, c.job, c.next, c.hold, c.left, c.laid, c.cleared, c.spent, c.spotX, c.spotZ, ...c.masons, ...c.due, ...c.at, ...c.atX, ...c.atZ, ...c.pour);
    }
    for (const [id, until] of this.leave) out.push(id, until);
  }
}

/** How close enemy minions keep masons off a section: a gate is not rehung with the enemy near enough to batter it down again. */
function unsafe(sec: RepairSection): number {
  return sec.kind === "gate" ? REPAIR.gateUnsafe : REPAIR.unsafe;
}
