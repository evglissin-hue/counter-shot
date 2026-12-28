// The gun hills (phase 5, 5.2): on each castle's right, on its own bank, a hill
// that looks across the stream at the other side's pay road, with a long gun
// dug in on top. Nobody lives there: the first men of a company that comes by
// its foot climb it, two to serve the gun and two to keep them company, and
// once they have stood there alone for a while the gun is their castle's to
// use like any other. When they fall, it is silent until the next company
// comes by. Men of the other side who come by while it is held go up as well,
// twice as many: they clear it, spike the gun and march on.
//
// Deterministic: men are told off in the order they think, seats in order,
// + - * / and comparisons only.

import { HILL, HILL_MEN, HILL_SLOT, hillAt, hillFoot, MARCH, Unit, type Emplacement } from "@keepfall/content";
import { dcos, dsin, dsqrt } from "@keepfall/core";
import type { Army } from "./army";
import { Action, climbing } from "./army";
import { EventKind } from "./frame";
import { LocalFields, LOCAL_INF } from "./local";
import { MinionState, Role, isWorker, type Minion, type Minions } from "./minions";
import { OutCause, type Mounts } from "./mounts";
import type { NavGrid } from "./nav";

/** What a Hill event tells (its second number). */
export const enum HillNews {
  /** A side's men have the hill: its own have their gun, the others the gun's silence. */
  Taken = 0,
  /** Nobody is left of those who had it. */
  Lost = 1,
}

interface Hill {
  castle: 0 | 1;
  /** Its gun's emplacement. */
  emp: number;
  x: number;
  z: number;
  foot: { x: number; z: number };
  /** Per team: the men told off for it, by seat (-1: none): HILL_MEN.men of the castle's own, the first HILL_MEN.crew of whom serve the gun, and HILL_MEN.raid of the other side's. */
  seats: [number[], number[]];
  /** Whose it is (-1: nobody's), whose men are alone on it and for how long (ticks), and has the gun been dug in once? */
  holder: number;
  alone: number;
  ticks: number;
  dug: boolean;
}

/** Ticks between looks at who is on top. */
const LOOK = 10;
/** Half the side of the box men find their way in (m): the hill, its foot and the path beside it. */
const BOX = 21;

export class Hills {
  readonly list: Hill[];
  private ways: LocalFields;
  private dir: [number, number] = [0, 0];

  constructor(
    private minions: Minions,
    private army: Army,
    nav: NavGrid,
    private mounts: Mounts,
    emplacements: Emplacement[],
    private emit: (kind: EventKind, a: number, b: number, c: number, d: number) => void,
  ) {
    const at = [hillAt(0), hillAt(1)];
    this.ways = new LocalFields(nav, at.map((p) => p.z), BOX, BOX, at.map((p) => p.x));
    const slots = emplacements.length / 2;
    this.list = ([0, 1] as const).map((castle) => ({
      castle,
      emp: (castle === 1 ? 0 : slots) + HILL_SLOT,
      ...at[castle],
      foot: hillFoot(castle),
      seats: [none(castle, 0), none(castle, 1)],
      holder: -1,
      alone: -1,
      ticks: 0,
      dug: false,
    }));
  }

  private of(emp: number): Hill | undefined {
    return this.list.find((h) => h.emp === emp);
  }

  /** Is this the gun on a hill? */
  is(emp: number): boolean {
    return this.of(emp) !== undefined;
  }

  /** May a hill's gun be fired (its castle's men have the hill)? Any other gun: yes. */
  ready(emp: number): boolean {
    const h = this.of(emp);
    return !h || (h.holder === h.castle && this.crew(emp) > 0);
  }

  /** Men of a hill's crew at their gun now. */
  crew(emp: number): number {
    const h = this.of(emp);
    if (!h || h.holder !== h.castle) return 0;
    let n = 0;
    for (let k = 0; k < HILL_MEN.crew; k++) {
      const id = h.seats[h.castle][k];
      if (id < 0) continue;
      const m = this.minions.list[id], p = this.post(h, h.castle, k);
      const dx = m.x - p.x, dz = m.z - p.z;
      if (m.state === MinionState.Upright && dx * dx + dz * dz < 1.2) n++;
    }
    return n;
  }

  /** Whose the hill is (-1: nobody's), and how far those on it are with taking it (0..1). */
  status(castle: number): { holder: number; alone: number; share: number } {
    const h = this.list[castle];
    return { holder: h.holder, alone: h.alone, share: h.holder === h.alone ? 1 : Math.min(1, h.ticks / this.takes(h)) };
  }

  private takes(h: Hill): number {
    return h.dug ? HILL_MEN.dig / 3 : HILL_MEN.dig;
  }

  /** Where a man of a seat stands: the castle's own by the way their gun points, the others by theirs. */
  private post(h: Hill, team: number, k: number): { x: number; z: number; yaw: number } {
    // (More of them than there are places to stand: the rest between.)
    const P = HILL_MEN.posts, near = k < P.length ? 1 : 0.55, across = P[k % P.length][0] * near, along = P[k % P.length][1] * near, yaw = (team === 1 ? 0 : 3.141592653589793) + HILL_MEN.yaw;
    const s = dsin(yaw), c = dcos(yaw);
    return { x: h.x + across * c + along * s, z: h.z - across * s + along * c, yaw };
  }

  /** Do any of a team's men told off for this hill still stand? */
  private held(h: Hill, team: number): boolean {
    return h.seats[team].some((id) => id >= 0);
  }

  /** A marching man passes a hill's foot: is he told off for it? His own while it wants for men; the enemy's while they have it. */
  call(m: Minion): boolean {
    if (m.role !== Role.March || (m.unit !== Unit.Pikeman && m.unit !== Unit.Musketeer) || m.task !== 0) return false;
    for (const h of this.list) {
      const dx = m.x - h.foot.x, dz = m.z - h.foot.z;
      if (dx * dx + dz * dz > HILL_MEN.call * HILL_MEN.call) continue;
      if (h.castle !== m.team && !this.held(h, h.castle)) continue;
      const k = h.seats[m.team].indexOf(-1);
      if (k < 0) continue;
      h.seats[m.team][k] = m.id;
      m.role = Role.Hill;
      m.aux = h.castle;
      m.post = k;
      return true;
    }
    return false;
  }

  /** A castle's men are on its hill from the start, and its gun is dug in. */
  garrison(team: 0 | 1, army: Army) {
    const h = this.list[team], wave = army.newWave(team, team === 1 ? 2 : 0);
    for (let k = 0; k < HILL_MEN.men; k++) {
      const p = this.post(h, team, k), m = army.spawnAt(team, wave, Unit.Pikeman, p.x, p.z, p.yaw);
      m.role = Role.Hill;
      m.aux = team;
      m.post = k;
      h.seats[team][k] = m.id;
    }
    h.holder = team;
    h.dug = true;
  }

  /** How far a man on hill duty looks for a fight (m): the crew only at who is upon them. */
  sight(m: Minion): number {
    return this.list[m.aux]?.castle === m.team && m.post < HILL_MEN.crew ? 3.4 : 7;
  }

  /** The way for a man on hill duty with nobody to fight: up, and to his seat. Leaves the direction in `out`; the yaw to stand by when he is there. */
  steer(m: Minion, out: [number, number]): { go: boolean; yaw: number } {
    const h = this.list[m.aux];
    const p = this.post(h, m.team, m.post);
    const dx = p.x - m.x, dz = p.z - m.z, d2 = dx * dx + dz * dz;
    if (d2 < 0.04) return { go: false, yaw: p.yaw };
    const ox = m.x - h.x, oz = m.z - h.z;
    if (ox * ox + oz * oz < HILL.top * HILL.top * 2 && this.army.walkLine(m.x, m.z, p.x, p.z)) {
      const d = dsqrt(d2);
      out[0] = dx / d;
      out[1] = dz / d;
      return { go: true, yaw: NaN };
    }
    if (this.ways.covers(h.castle, m.x, m.z) && this.ways.steer(h.castle, h.x, h.z, m.x, m.z, this.dir)) {
      out[0] = this.dir[0];
      out[1] = this.dir[1];
      return { go: true, yaw: NaN };
    }
    // Called while still short of the ground the way up is reckoned over: along the path to its foot.
    if (!this.ways.covers(h.castle, m.x, m.z)) {
      const fx = h.foot.x - m.x, fz = h.foot.z - m.z, d = dsqrt(fx * fx + fz * fz) + 1e-6;
      out[0] = fx / d;
      out[1] = fz / d;
      return { go: true, yaw: NaN };
    }
    return { go: false, yaw: NaN };
  }

  /** The way up is shot away under him, or he has been thrown off it: he climbs with his hands to the nearest place that leads on. */
  clamber(m: Minion): boolean {
    const h = this.list[m.aux];
    return this.army.clamber(m, (_c, x, z) => this.ways.cost(h.castle, h.x, h.z, x, z) < LOCAL_INF, MARCH.ladder, MARCH.ladder);
  }

  /** Who is up there (before the army's step). */
  step(tick: number) {
    for (const h of this.list) {
      for (const team of [0, 1] as const) {
        const seats = h.seats[team];
        for (let k = 0; k < seats.length; k++) {
          const m = seats[k] >= 0 ? this.minions.list[seats[k]] : null;
          if (m && (m.state !== MinionState.Upright || m.role !== Role.Hill)) seats[k] = -1;
        }
      }
      if (tick % LOOK !== 0) continue;
      const on = [0, 0];
      const r2 = HILL_MEN.on * HILL_MEN.on, high = HILL.h * HILL_MEN.high;
      for (const m of this.minions.list) {
        if (m.state !== MinionState.Upright || m.wave < 0 || isWorker(m) || climbing(m) || m.y < high) continue;
        const dx = m.x - h.x, dz = m.z - h.z;
        if (dx * dx + dz * dz <= r2) on[m.team]++;
      }
      const alone: number = on[0] > 0 && on[1] === 0 ? 0 : on[1] > 0 && on[0] === 0 ? 1 : -1;
      if (alone !== h.alone) h.ticks = 0;
      h.alone = alone;
      if (alone < 0) {
        // Nobody up there: whoever had it has lost it. Both: it is being fought for, and stays whose it was.
        if (on[0] === 0 && h.holder >= 0) {
          this.emit(EventKind.Hill, h.castle, HillNews.Lost, h.holder, 0);
          h.holder = -1;
        }
        continue;
      }
      if (h.holder === alone) continue;
      h.ticks += LOOK;
      if (h.ticks < this.takes(h)) continue;
      h.holder = alone;
      if (alone === h.castle) h.dug = true;
      else {
        this.mounts.knockOut(h.emp, OutCause.Spiked, -1, tick);
        // Their work is done: on with the others.
        const theirs = alone as 0 | 1;
        for (const id of h.seats[theirs]) if (id >= 0) this.dismiss(this.minions.list[id]);
        h.seats[theirs] = none(h.castle, theirs);
      }
      this.emit(EventKind.Hill, h.castle, HillNews.Taken, alone, 0);
    }
  }

  private dismiss(m: Minion) {
    m.role = Role.March;
    m.aux = -1;
    m.post = -1;
    m.action = Action.Stand;
  }

  hashInto(out: number[]) {
    for (const h of this.list) out.push(h.holder, h.alone, h.ticks, h.dug ? 1 : 0, ...h.seats[0], ...h.seats[1]);
  }
}

/** Nobody told off for a castle's hill, of this team's. */
function none(castle: number, team: number): number[] {
  return Array.from({ length: castle === team ? HILL_MEN.men : HILL_MEN.raid }, () => -1);
}
