// The pay roads as the match has them (phase 5, 5.2): when a wagon sets out,
// what it carries, how long it waits in the hills while the enemy stands on its
// road, and what each side gets for it. The wagons themselves are the world's
// (sim wagons.ts). In a siege of the march the script sends them (Siege).

import { Earn, Load, PAY } from "@keepfall/content";
import type { SandboxSim } from "@keepfall/sim";
import type { Economy } from "./economy";

export class PayRoads {
  /** Per team: wagons waiting in the hills, sent so far, and the tick before which the next does not follow the last. */
  readonly waiting: [number, number] = [0, 0];
  readonly sent: [number, number] = [0, 0];
  private after: [number, number] = [0, 0];

  constructor(
    private world: SandboxSim,
    private economy: Economy,
    /** Are wagons sent by the clock (a match; in a siege the script sends them)? Does powder come too? */
    private timed: boolean,
    private powder: boolean,
  ) {}

  /** Ticks until the next wagon is due (its road free or not). */
  nextIn(tick: number): number {
    if (tick <= PAY.first) return PAY.first - tick;
    const k = (tick - PAY.first) % PAY.every;
    return k === 0 ? 0 : PAY.every - k;
  }

  /** Before the world steps. */
  before(tick: number) {
    const w = this.world.wagons;
    if (!w) return;
    if (this.timed && tick === 0) for (const t of [0, 1] as const) {
      w.send(t, Load.Gold, true);
      this.sent[t]++;
    }
    if (this.timed && tick >= PAY.first && (tick - PAY.first) % PAY.every === 0) for (const t of [0, 1]) if (this.waiting[t] < PAY.wait) this.waiting[t]++;
    if (tick % 15 !== 0) return;
    for (const t of [0, 1] as const) {
      if (this.waiting[t] <= 0 || tick < this.after[t] || !w.clear(t)) continue;
      this.waiting[t]--;
      this.after[t] = tick + PAY.gap;
      const n = ++this.sent[t];
      w.send(t, this.powder && n % PAY.powderEvery === 0 ? Load.Powder : Load.Gold);
    }
  }

  /** After it: what was unloaded, and what was broken. `scale`: sudden death's. */
  step(scale: number) {
    const w = this.world.wagons;
    if (!w) return;
    for (let k = 0; k + 4 < w.paid.length; k += 5) {
      const team = w.paid[k], load = w.paid[k + 1], castle = w.paid[k + 2], x = w.paid[k + 3], z = w.paid[k + 4];
      if (load === Load.Powder) this.world.carriers?.store(team, PAY.powder);
      else this.economy.earn(team, (team === castle ? PAY.gold : PAY.robbed) * scale, Earn.Pay, x, 3, z);
    }
    w.paid.length = 0;
    // Broken on the road: a little for whoever did not have it (whatever broke it).
    for (let k = 0; k + 3 < w.broken.length; k += 4) this.economy.earn(1 - w.broken[k], PAY.broken, Earn.Wagon, w.broken[k + 2], 2, w.broken[k + 3]);
    w.broken.length = 0;
  }

  hashInto(out: number[]) {
    out.push(...this.waiting, ...this.sent, ...this.after);
  }
}
