// The hill (phase 5, 5.9): one, half way between the castles, with a great gun
// on top that is whoever's men have it. Nobody lives there. Men who come by the
// foot of it go up: a whole company while it is not theirs, as many as are
// missing while it is. Whose men have stood up there alone for a while have the
// hill; those there is no work for march on, and the rest stay, two at the gun
// and the others round it, until somebody throws them off.
//
// Deterministic: men are told off in the order they think, seats in order,
// + - * / and comparisons only.

import { HILL, HILL_MEN, HILL_SLOT, hillAt, hillFoot, hillYaw, MARCH, Unit, type Emplacement } from "@keepfall/content";
import { dcos, dsin, dsqrt } from "@keepfall/core";
import type { Army } from "./army";
import { Action, climbing } from "./army";
import { EventKind } from "./frame";
import { LocalFields, LOCAL_INF } from "./local";
import { MinionState, Role, isWorker, type Minion, type Minions } from "./minions";
import type { NavGrid } from "./nav";

/** What a Hill event tells (its second number). */
export const enum HillNews {
  /** A side's men have the hill, and the gun on it. */
  Taken = 0,
  /** Nobody is left of those who had it. */
  Lost = 1,
}

/** Ticks between looks at who is on top. */
const LOOK = 10;
/** A man who has stood so long with no way up (ticks) gives it up. */
const GIVE_UP = 10 * 60;
/** Where else on the top the ways may lead to (m from its middle). */
const ASIDE: ReadonlyArray<readonly [number, number]> = [[0, 0], [3, 0], [0, 3], [0, -3], [-3, 0], [3, 3], [3, -3], [-3, 3], [-3, -3]];
/** Half the side of the box men find their way in (m): the hill, the feet of both ways up and the path beside them. */
const BOX = 24;

export class Hills {
  readonly x: number;
  readonly z: number;
  /** The gun's emplacement for each castle: one gun, in a place of each (the enemy's, yours: by castle). */
  readonly guns: readonly [number, number];
  /** Whose it is (-1: nobody's), whose men are alone on it, and for how long (ticks). */
  holder = -1;
  alone = -1;
  ticks = 0;
  /** Per team: the men told off for it, by seat (-1: none). Of whoever has it only the first HILL_MEN.men are filled, and the first HILL_MEN.crew of those serve the gun. */
  readonly seats: [number[], number[]] = [none(), none()];
  /** Ticks each side has had it, and how often it has taken it (from the other, or from nobody). */
  readonly held: [number, number] = [0, 0];
  readonly takes: [number, number] = [0, 0];
  /** Somebody has it now: what the gun of this emplacement needs before it can be fired (the sandbox sets its reload). */
  taken: (emp: number) => void = () => {};
  private feet = [hillFoot(0), hillFoot(1)];
  private ways: LocalFields;
  private dir: [number, number] = [0, 0];
  /** The point on the top the ways lead to: its middle, or another where something lies on that. */
  private goal: { x: number; z: number };
  /** Per team: until when nobody is told off for it, because those who were found no way up (tick). */
  private shut: [number, number] = [0, 0];
  private now = 0;

  constructor(
    private minions: Minions,
    private army: Army,
    nav: NavGrid,
    emplacements: Emplacement[],
    private emit: (kind: EventKind, a: number, b: number, c: number, d: number) => void,
  ) {
    const at = hillAt();
    this.x = at.x;
    this.z = at.z;
    this.goal = at;
    this.ways = new LocalFields(nav, [at.z], BOX, BOX, [at.x]);
    const slots = emplacements.length / 2;
    this.guns = [slots + HILL_SLOT, HILL_SLOT];
  }

  /** Is this the gun on the hill? */
  is(emp: number): boolean {
    return emp === this.guns[0] || emp === this.guns[1];
  }

  /** May the hill's gun be fired from this emplacement (its castle's men have the hill, and are at it)? Any other gun: yes. */
  ready(emp: number): boolean {
    return !this.is(emp) || this.crew(emp) > 0;
  }

  /** Men of its crew at the hill's gun now, for the castle this emplacement is of. */
  crew(emp: number): number {
    const team = emp === this.guns[1] ? 1 : 0;
    if (!this.is(emp) || this.holder !== team) return 0;
    let n = 0;
    for (let k = 0; k < HILL_MEN.crew; k++) {
      const id = this.seats[team][k];
      if (id < 0) continue;
      const m = this.minions.list[id], p = this.post(team, k);
      const dx = m.x - p.x, dz = m.z - p.z;
      if (m.state === MinionState.Upright && dx * dx + dz * dz < 1.2) n++;
    }
    return n;
  }

  /** Whose the hill is (-1: nobody's), whose men are alone up there, and how far those are with taking it (0..1). */
  status(): { holder: number; alone: number; share: number } {
    return { holder: this.holder, alone: this.alone, share: this.holder === this.alone ? 1 : Math.min(1, this.ticks / HILL_MEN.take) };
  }

  /** So many of a team's men are told off for it now. */
  men(team: number): number {
    let n = 0;
    for (const id of this.seats[team]) if (id >= 0) n++;
    return n;
  }

  /** Is he up there behind the baskets (HILL_MEN.cover)? Men on their way up have nothing before them. */
  covers(m: Minion): boolean {
    const dx = m.x - this.x, dz = m.z - this.z;
    return m.role === Role.Hill && dx * dx + dz * dz <= HILL.top * HILL.top && m.y >= HILL.h * HILL_MEN.high;
  }

  /** Where a man of a seat stands: by the way his side's gun points. (More of them than there are places to stand: the rest between.) */
  private post(team: number, k: number): { x: number; z: number; yaw: number } {
    const P = HILL_MEN.posts, near = k < P.length ? 1 : 0.55, across = P[k % P.length][0] * near, along = P[k % P.length][1] * near, yaw = hillYaw(team);
    const s = dsin(yaw), c = dcos(yaw);
    return { x: this.x + across * c + along * s, z: this.z - across * s + along * c, yaw };
  }

  /** A marching man passes the foot of a way up: is he told off for the hill? */
  call(m: Minion): boolean {
    if (m.role !== Role.March || (m.unit !== Unit.Pikeman && m.unit !== Unit.Musketeer) || m.task !== 0 || this.now < this.shut[m.team]) return false;
    let near = false;
    for (const f of this.feet) {
      const dx = m.x - f.x, dz = m.z - f.z;
      if (dx * dx + dz * dz <= HILL_MEN.call * HILL_MEN.call) near = true;
    }
    if (!near) return false;
    const k = this.seats[m.team].indexOf(-1);
    if (k < 0 || k >= (this.holder === m.team ? HILL_MEN.men : HILL_MEN.raid)) return false;
    this.seats[m.team][k] = m.id;
    m.role = Role.Hill;
    m.aux = 0;
    m.post = k;
    return true;
  }

  /** A castle's men have the hill from the start (a siege). */
  garrison(team: 0 | 1, army: Army) {
    const wave = army.newWave(team, 2);
    for (let k = 0; k < HILL_MEN.men; k++) {
      const p = this.post(team, k), m = army.spawnAt(team, wave, Unit.Pikeman, p.x, p.z, p.yaw);
      m.role = Role.Hill;
      m.aux = 0;
      m.post = k;
      this.seats[team][k] = m.id;
    }
    this.holder = this.alone = team;
  }

  /** How far a man on hill duty looks for a fight (m): the gun's crew only at who is upon them. */
  sight(m: Minion): number {
    return this.holder === m.team && m.post < HILL_MEN.crew ? HILL_MEN.near : HILL_MEN.far;
  }

  /** The way for a man on hill duty with nobody to fight: up, and to his seat. Leaves the direction in `out`; the yaw to stand by when he is there. */
  steer(m: Minion, out: [number, number]): { go: boolean; yaw: number } {
    const p = this.post(m.team, m.post);
    const dx = p.x - m.x, dz = p.z - m.z, d2 = dx * dx + dz * dz;
    if (d2 < 0.04) return { go: false, yaw: p.yaw };
    const ox = m.x - this.x, oz = m.z - this.z;
    if (ox * ox + oz * oz < HILL.top * HILL.top * 1.4 && this.army.walkLine(m.x, m.z, p.x, p.z)) {
      const d = dsqrt(d2);
      out[0] = dx / d;
      out[1] = dz / d;
      return { go: true, yaw: NaN };
    }
    if (this.ways.covers(0, m.x, m.z) && this.ways.steer(0, this.goal.x, this.goal.z, m.x, m.z, this.dir)) {
      out[0] = this.dir[0];
      out[1] = this.dir[1];
      m.aux = 0;
      return { go: true, yaw: NaN };
    }
    // Called while still short of the ground the ways up are reckoned over: along the path to the foot on his own bank.
    if (!this.ways.covers(0, m.x, m.z)) {
      const f = this.feet[m.team], fx = f.x - m.x, fz = f.z - m.z, d = dsqrt(fx * fx + fz * fz) + 1e-6;
      out[0] = fx / d;
      out[1] = fz / d;
      return { go: true, yaw: NaN };
    }
    m.aux++;
    return { go: false, yaw: NaN };
  }

  /** The way up is shot away under him, or he has been thrown off it: he climbs with his hands to the nearest place that leads on. */
  clamber(m: Minion): boolean {
    return this.army.clamber(m, (_c, x, z) => this.ways.cost(0, this.goal.x, this.goal.z, x, z) < LOCAL_INF, MARCH.ladder, MARCH.ladder);
  }

  /** Where on the top the ways up lead to: its middle, or the nearest place beside it that can be walked to from the foot of one of them (a great stone may lie in the middle of it). */
  private aim() {
    const open = (x: number, z: number) => this.feet.some((f) => this.ways.cost(0, x, z, f.x, f.z) < LOCAL_INF);
    if (open(this.goal.x, this.goal.z)) return;
    for (const [dx, dz] of ASIDE) if (open(this.x + dx, this.z + dz)) {
      this.goal = { x: this.x + dx, z: this.z + dz };
      return;
    }
  }

  /** Who is up there (before the army's step). */
  step(tick: number) {
    this.now = tick;
    if (tick % LOOK === 0) this.aim();
    for (const team of [0, 1] as const) {
      const seats = this.seats[team];
      for (let k = 0; k < seats.length; k++) {
        const m = seats[k] >= 0 ? this.minions.list[seats[k]] : null;
        if (m && (m.state !== MinionState.Upright || m.role !== Role.Hill)) seats[k] = -1;
        else if (m && m.aux > GIVE_UP) {
          // No way up for him, whatever shut it: he marches on, and nobody else is told off for a while.
          seats[k] = -1;
          this.dismiss(m);
          this.shut[team] = tick + GIVE_UP * 2;
        }
      }
      // Whoever has it: the first seats are the ones that matter, so those who are left close up.
      if (this.holder === team) this.close(team);
    }
    if (this.holder >= 0) this.held[this.holder]++;
    if (tick % LOOK !== 0) return;
    const on = [0, 0];
    const r2 = HILL_MEN.on * HILL_MEN.on, high = HILL.h * HILL_MEN.high;
    for (const m of this.minions.list) {
      if (m.state !== MinionState.Upright || m.wave < 0 || isWorker(m) || climbing(m) || m.y < high) continue;
      const dx = m.x - this.x, dz = m.z - this.z;
      if (dx * dx + dz * dz <= r2) on[m.team]++;
    }
    const alone: number = on[0] > 0 && on[1] === 0 ? 0 : on[1] > 0 && on[0] === 0 ? 1 : -1;
    if (alone !== this.alone) this.ticks = 0;
    this.alone = alone;
    if (alone < 0) {
      // Nobody up there: whoever had it has lost it. Both: it is being fought for, and stays whose it was.
      if (on[0] === 0 && this.holder >= 0) {
        this.emit(EventKind.Hill, this.holder, HillNews.Lost, this.holder, 0);
        this.holder = -1;
      }
      return;
    }
    if (this.holder === alone) return;
    this.ticks += LOOK;
    if (this.ticks < HILL_MEN.take) return;
    this.holder = alone;
    this.takes[alone]++;
    this.ticks = 0;
    this.close(alone as 0 | 1);
    this.taken(this.guns[alone]);
    this.army.rejudge();
    this.emit(EventKind.Hill, alone, HillNews.Taken, alone, 0);
  }

  /** The men of whoever has the hill take the first seats, in their order; those there is none for march on. */
  private close(team: 0 | 1) {
    const seats = this.seats[team];
    let n = 0;
    for (let k = 0; k < seats.length; k++) {
      const id = seats[k];
      if (id < 0) continue;
      const m = this.minions.list[id];
      seats[k] = -1;
      if (n < HILL_MEN.men) {
        seats[n] = id;
        m.post = n++;
      } else this.dismiss(m);
    }
  }

  private dismiss(m: Minion) {
    m.role = Role.March;
    m.aux = -1;
    m.post = -1;
    m.action = Action.Stand;
  }

  hashInto(out: number[]) {
    out.push(this.goal.x, this.goal.z, this.shut[0], this.shut[1], this.holder, this.alone, this.ticks, this.held[0], this.held[1], this.takes[0], this.takes[1], ...this.seats[0], ...this.seats[1]);
  }
}

/** Nobody told off. */
function none(): number[] {
  return Array.from({ length: HILL_MEN.raid }, () => -1);
}
