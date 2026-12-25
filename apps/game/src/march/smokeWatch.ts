// What the sergeant has to say about smoke (3.7, part B): whose it is, what it
// is for, and why our crews have stopped firing. It reads the frames' own
// events and says each thing once in a while. Pure, so it is tested in Node.

import { EVENT_STRIDE, EventKind, PROJECTILE_STRIDE, ProjectileKind, type FrameData } from "@keepfall/sim";

export interface SmokeNews {
  text: string;
  prio: 1 | 2;
  tone: "info" | "good" | "bad";
  key: string;
  /** Milliseconds before the same line may be said again. */
  again: number;
}

/** Ticks our crews must have been blind before he says so (a wisp across the gate is not news). */
const BLIND_FOR = 75;

export class SmokeWatch {
  /** Smoke shells in the air: whose gun each left, and where it was last seen. */
  private flying = new Map<number, { emp: number; x: number; z: number; at: number }>();
  /** Which gun each shot left (the last few). */
  private from = new Map<number, number>();
  private blindSince = -1;
  private lastTick = -1;
  /** Smoke shells that have burst, ours and theirs. */
  readonly laid: [number, number] = [0, 0];

  reset() {
    this.flying.clear();
    this.from.clear();
    this.blindSince = this.lastTick = -1;
    this.laid.fill(0);
  }

  /**
   * What there is to say about this frame. `me`: our team; `castleOf`: whose an emplacement is; `blind`: some gun of ours
   * would fire, but its crew sees nobody for the smoke.
   */
  frame(f: FrameData, me: 0 | 1, castleOf: (emplacement: number) => 0 | 1, blind: boolean): SmokeNews[] {
    const out: SmokeNews[] = [];
    if (f.tick < this.lastTick) this.reset();
    this.lastTick = f.tick;
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      if (f.events[o] === EventKind.Muzzle) this.from.set(f.events[o + 2] | 0, f.events[o + 1] | 0);
    }
    for (let k = 0; k < f.projectileCount; k++) {
      const o = k * PROJECTILE_STRIDE;
      if (f.projectiles[o] !== ProjectileKind.Smoke) continue;
      const id = f.projectiles[o + 1] | 0;
      this.flying.set(id, { emp: this.from.get(id) ?? -1, x: f.projectiles[o + 2], z: f.projectiles[o + 4], at: f.tick });
    }
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      if (f.events[o] !== EventKind.Smoke) continue;
      const x = f.events[o + 1], z = f.events[o + 3];
      let best = -1, bd = Infinity;
      for (const [id, s] of this.flying) {
        const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z);
        if (d < bd) (bd = d), (best = id);
      }
      const s = best >= 0 ? this.flying.get(best) : undefined;
      if (best >= 0) this.flying.delete(best);
      if (!s || s.emp < 0) continue;
      const whose = castleOf(s.emp);
      this.laid[whose]++;
      if (whose === me) out.push({ text: "There it goes. Nobody lays a gun on what he cannot see.", prio: 1, tone: "good", key: "smoke-ours", again: 90000 });
      else out.push({ text: "They have laid smoke. There will be somebody walking about inside it.", prio: 2, tone: "bad", key: "smoke-theirs", again: 60000 });
    }
    // Forget what never came down, and shots long gone.
    for (const [id, s] of this.flying) if (f.tick - s.at > 120) this.flying.delete(id);
    if (this.from.size > 64) for (const id of [...this.from.keys()].slice(0, this.from.size - 64)) this.from.delete(id);
    if (!blind) this.blindSince = -1;
    else if (this.blindSince < 0) this.blindSince = f.tick;
    else if (f.tick - this.blindSince >= BLIND_FOR) {
      out.push({ text: "Our crews cannot see for smoke. Put one into the middle of it yourself.", prio: 2, tone: "bad", key: "smoke-blind", again: 75000 });
      this.blindSince = Infinity; // said: not again until it has cleared
    }
    return out;
  }
}
