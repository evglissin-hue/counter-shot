// What ropes and bolts do in a battle, counted for the scripts beside this (skirmishes.ts, line-hand.ts): what each side's ropes
// were fast in and what became of them, guns and giants fetched, men nailed, timber burnt, and how long a loaded harpoon stood idle.

import { SLOTS_PER_CASTLE } from "@keepfall/content";
import { BoltNews, EVENT_STRIDE, EventKind, LineNews, LineState } from "@keepfall/sim";
import type { Match } from "@keepfall/rules";

const ON = ["turf", "stone", "man", "giant", "gun"];

/** One dart: who, when it went in, in what, and what became of it ("gives", "snaps", "cut", "fells", "" while nothing has). */
export interface Rope {
  team: number;
  at: number;
  on: string;
  part: string;
  news: string;
  /** Ticks from the bite to that; and how hard they had to pull (share of what the rope bears for ever). */
  took: number;
  top: number;
}

export class RopeCount {
  readonly ropes: Rope[] = [];
  readonly nailed: [number, number] = [0, 0];
  readonly feet: [number, number] = [0, 0];
  readonly bolts: [number, number] = [0, 0];
  /** The longest a loaded harpoon stood with nothing done (ticks), and all such waits together. */
  readonly idle: [number, number] = [0, 0];
  readonly waited: [number, number] = [0, 0];
  /** Told of each thing as it happens (log). */
  say: (line: string) => void = () => {};
  private open = new Map<number, Rope>();
  private since = new Map<number, number>();

  constructor(private m: Match) {}

  /** After a step of the match. */
  step() {
    const m = this.m, w = m.world, events = (w as unknown as { events: number[] }).events, tick = m.tick, t = `${(tick / 60).toFixed(1)}s`;
    for (const l of w.lines?.list ?? []) {
      const r = this.open.get(l.emp);
      if (r && l.pull / 265000 > r.top) r.top = l.pull / 265000;
      const loaded = l.state === LineState.Coiled && w.reload[l.emp] === 0 && w.mounts.up(l.emp), from = this.since.get(l.emp) ?? -1;
      if (!loaded) this.since.set(l.emp, -1);
      else if (from < 0) this.since.set(l.emp, tick);
      else {
        this.waited[l.team]++;
        if (tick - from > this.idle[l.team]) this.idle[l.team] = tick - from;
      }
    }
    for (let k = 0; k + EVENT_STRIDE <= events.length; k += EVENT_STRIDE) {
      const a = events[k + 1], b = events[k + 2];
      if (events[k] === EventKind.Muzzle && m.emplacements[a]?.weapon === "springald") this.bolts[a < SLOTS_PER_CASTLE ? 1 : 0]++;
      if (events[k] === EventKind.Bolt) {
        const shot = w.shotInfo.get(a), team = shot ? (shot.emplacement < SLOTS_PER_CASTLE ? 1 : 0) : -1;
        if (team >= 0 && b % 8 === BoltNews.Man) this.nailed[team]++;
        if (team >= 0 && b % 8 === BoltNews.Nails) {
          this.feet[team]++;
          this.say(`${t} team ${team}: a giant's foot is nailed down`);
        }
      }
      if (events[k] !== EventKind.Line) continue;
      const news = b % 8, on = ON[b >> 3], team = a < SLOTS_PER_CASTLE ? 1 : 0, l = w.lines!.of(a)!;
      if (news === LineNews.Fast) {
        const s = on === "stone" ? w.castle.layout.stones[l.id] : null, part = s ? `${s.part}${s.castle === team ? " (its own)" : ""}` : on === "gun" ? m.emplacements[l.id].weapon : "";
        const r: Rope = { team, at: tick, on, part, news: "", took: 0, top: 0 };
        this.ropes.push(r);
        this.open.set(a, r);
        this.say(`${t} team ${team}: fast in ${on} ${part} at ${l.x.toFixed(0)},${l.y.toFixed(1)},${l.z.toFixed(0)}`);
        continue;
      }
      const r = this.open.get(a);
      if (!r || news === LineNews.Home) {
        this.open.delete(a);
        continue;
      }
      r.news = ["", "", "gives", "snaps", "cut", "fells"][news];
      r.took = tick - r.at;
      this.say(`${t} team ${team}: ${r.on} ${r.part} ${r.news} after ${(r.took / 60).toFixed(1)}s, pulled to ${r.top.toFixed(2)} of what the rope bears`);
      this.open.delete(a);
    }
    // (Nobody else reads them here.)
    events.length = 0;
  }

  /** A side's ropes in a line. */
  line(team: number): string {
    const mine = this.ropes.filter((r) => r.team === team), by = new Map<string, number>(), F = this.m.world.fire, f = this.m.world.lines?.fetched[team] ?? [0, 0, 0];
    for (const r of mine) {
      const what = r.on === "stone" ? r.part : r.on;
      by.set(what, (by.get(what) ?? 0) + 1);
    }
    const n = (news: string) => mine.filter((r) => r.news === news).length, used = mine.filter((r) => r.news === "gives" || r.news === "fells").length;
    return `ropes ${mine.length} (${[...by].map(([k, v]) => `${k} ${v}`).join(", ") || "none"}), something gave on ${used}, parted ${n("snaps")}, cut ${n("cut")}, fetched ${f[0]} pieces ${f[1]} guns ${f[2]} giants; bolts ${this.bolts[team]}, men nailed ${this.nailed[team]}, feet ${this.feet[team]}; loaded and idle at most ${(this.idle[team] / 60).toFixed(0)}s, ${(this.waited[team] / 60).toFixed(0)}s in all; of its own timber lit ${F?.lit[team] ?? 0}, ash ${F?.ash[team] ?? 0}`;
  }
}
