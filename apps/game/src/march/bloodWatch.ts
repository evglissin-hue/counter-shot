// The butcher's bill (phase 5): what has come off whom in this battle, for the
// end page, and the few words the sergeant has about it. It reads the frames'
// own events. Pure, so it is tested in Node.

import { EVENT_STRIDE, EventKind, Joint, TORN_TEAM, type FrameData } from "@keepfall/sim";

export interface BloodNews {
  text: string;
  prio: 0 | 1;
  tone: "good" | "bad";
  key: string;
}

export interface Bill {
  heads: number;
  arms: number;
  legs: number;
  /** Men who came in two. */
  halves: number;
}

const LEFT_ARM = (1 << Joint.ShoulderL) | (1 << Joint.ElbowL), RIGHT_ARM = (1 << Joint.ShoulderR) | (1 << Joint.ElbowR);
const LEFT_LEG = (1 << Joint.HipL) | (1 << Joint.KneeL), RIGHT_LEG = (1 << Joint.HipR) | (1 << Joint.KneeR);

/** What a man without these joints is without. */
export function countOf(joints: number): Bill {
  return {
    heads: joints & (1 << Joint.Neck) ? 1 : 0,
    arms: (joints & LEFT_ARM ? 1 : 0) + (joints & RIGHT_ARM ? 1 : 0),
    legs: (joints & LEFT_LEG ? 1 : 0) + (joints & RIGHT_LEG ? 1 : 0),
    halves: joints & (1 << Joint.Waist) ? 1 : 0,
  };
}

/** "3 heads, 9 arms and a leg": the bill as it is read out ("" when there is nothing on it). */
export function billText(b: Bill): string {
  const one = (n: number, what: string, few: string) => (n === 1 ? what : `${n} ${few}`);
  const list: string[] = [];
  if (b.heads) list.push(one(b.heads, "a head", "heads"));
  if (b.arms) list.push(one(b.arms, "an arm", "arms"));
  if (b.legs) list.push(one(b.legs, "a leg", "legs"));
  if (b.halves) list.push(one(b.halves, "a man in halves", "men in halves"));
  return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** So many men in pieces within this many ticks are worth a word. */
const MANY = 4, TOGETHER = 40;

export class BloodWatch {
  private men = new Map<number, number>();
  private lastTick = -1;
  private lately: number[] = [];
  /** What each side has lost. */
  readonly bill: [Bill, Bill] = [countOf(0), countOf(0)];

  reset() {
    this.men.clear();
    this.lately.length = 0;
    this.lastTick = -1;
    this.bill[0] = countOf(0);
    this.bill[1] = countOf(0);
  }

  /** How many things are on a side's bill. */
  limbs(team: 0 | 1): number {
    const b = this.bill[team];
    return b.heads + b.arms + b.legs + b.halves;
  }

  /** Both sides' bills together. */
  sum(): Bill {
    const [a, b] = this.bill;
    return { heads: a.heads + b.heads, arms: a.arms + b.arms, legs: a.legs + b.legs, halves: a.halves + b.halves };
  }

  /** What there is to say about this frame. `me`: our team. */
  frame(f: Pick<FrameData, "tick" | "events" | "eventCount">, me: 0 | 1): BloodNews[] {
    const out: BloodNews[] = [];
    if (f.tick < this.lastTick) this.reset();
    this.lastTick = f.tick;
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      if (f.events[o] !== EventKind.Torn) continue;
      const id = f.events[o + 1] | 0, bits = f.events[o + 2] | 0, team = bits & TORN_TEAM ? 1 : 0;
      const was = this.men.get(id) ?? 0, now = was | (bits & (TORN_TEAM - 1));
      if (now === was) continue;
      this.men.set(id, now);
      const a = countOf(was), b = countOf(now), bill = this.bill[team];
      bill.heads += b.heads - a.heads;
      bill.arms += b.arms - a.arms;
      bill.legs += b.legs - a.legs;
      bill.halves += b.halves - a.halves;
      if (was) continue;
      if (team === me) {
        out.push({ text: "We shall want the surgeon up here. And the big basket.", prio: 1, tone: "bad", key: "blood-ours" });
        continue;
      }
      while (this.lately.length && f.tick - this.lately[0] > TOGETHER) this.lately.shift();
      this.lately.push(f.tick);
      if (this.lately.length === MANY) out.push({ text: "They will be burying those by the bucket.", prio: 1, tone: "good", key: "blood-many" });
      else if (b.heads) out.push({ text: "That one has lost his head. I do not think he was using it.", prio: 1, tone: "good", key: "blood-head" });
      else if (b.halves) out.push({ text: "That one is going home in two directions.", prio: 1, tone: "good", key: "blood-half" });
    }
    return out;
  }
}
