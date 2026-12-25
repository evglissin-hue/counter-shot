// What the sergeant has to say when a castle's men form up behind their gate
// because the enemy stands before it (3.7: SALLY in packages/content), and
// when they go out together. Pure, so it is tested in Node.

export interface SallyNews {
  text: string;
  prio: 1 | 2;
  tone: "info" | "good" | "bad";
  key: string;
  /** Milliseconds before the same line may be said again. */
  again: number;
  /** They go out: ours (true) or theirs (false). For the horn. */
  out?: boolean;
}

/** So many in the ranks are worth a word, once they have stood there for so many ticks. */
const FEW = 6;
const STOOD = 90;

export class SallyWatch {
  /** Per castle: the tick its ranks were first worth a word (-1: they are not; Infinity: he has said so), the last tick they were, and whether it was beset when last seen. */
  private since: [number, number] = [-1, -1];
  private stood: [number, number] = [-1e9, -1e9];
  private beset: [boolean, boolean] = [false, false];
  private last = -1;

  reset() {
    this.since.fill(-1);
    this.stood.fill(-1e9);
    this.beset.fill(false);
    this.last = -1;
  }

  /**
   * What there is to say at this tick. `me`: our castle; `ranks`: the men in the ranks behind each castle's gate; `beset`:
   * whether each castle's men wait inside until they are the more.
   */
  look(tick: number, me: 0 | 1, ranks: readonly [number, number], beset: readonly [boolean, boolean]): SallyNews[] {
    if (tick < this.last) this.reset();
    this.last = tick;
    const out: SallyNews[] = [];
    for (const c of [0, 1] as const) {
      const ours = c === me;
      // They were in their ranks a moment ago and need not wait any longer: out they go. (With an enemy in the gateway they leave their ranks too, but to fight him there.)
      if (this.beset[c] && !beset[c] && tick - this.stood[c] <= 30) {
        out.push(
          ours
            ? { text: "Out they go, all together!", prio: 2, tone: "good", key: "sally-ours", again: 20000, out: true }
            : { text: "They are coming out, with everything they have.", prio: 2, tone: "bad", key: "sally-theirs", again: 30000, out: false },
        );
      }
      this.beset[c] = beset[c];
      if (ranks[c] < FEW) {
        this.since[c] = -1;
        continue;
      }
      this.stood[c] = tick;
      if (this.since[c] < 0) this.since[c] = tick;
      else if (tick - this.since[c] >= STOOD) {
        this.since[c] = Infinity;
        out.push(
          ours
            ? { text: "They are before our gate. Our lads form up inside until there are enough of them.", prio: 2, tone: "info", key: "ranks-ours", again: 90000 }
            : { text: "They are forming up behind their gate. A shell in that yard would find them all at home.", prio: 1, tone: "info", key: "ranks-theirs", again: 120000 },
        );
      }
    }
    return out;
  }
}
