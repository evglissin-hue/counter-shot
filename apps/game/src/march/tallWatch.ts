// What the sergeant has to say about giants (phase 5, 5.4): one has got up, he
// is down on a knee, he is at the wall, he will not be getting up again. It
// reads the frames' own events and says each thing in turn, in few words, and
// tells the page what to shake. Pure, so it is tested in Node.

import { EVENT_STRIDE, EventKind, GIANT_STRIDE, GiantNews, type FrameData } from "@keepfall/sim";
import type { RoadNews } from "./roadWatch";

/** Each line in turn, and round again without the first (it was for the first time). */
const LINES = {
  theirs: ["Captain. The hill behind their castle has stood up, and it is coming this way.", "Another of their tall ones, captain. Legs.", "That is not a hill either.", "Here comes one more. Low and steady."],
  theirsKnee: ["He is down on a knee! The same again, captain, before he gets up.", "On his knee. Now, captain.", "That leg has had enough. Give him another."],
  theirsUp: ["Up again. Stubborn, for a rock.", "He is up. So are we."],
  theirsFalls: ["Down he comes! Mind your toes, everyone.", "And that is a hill again.", "Down. I almost feel sorry for him.", "There. Somebody can build a wall out of that."],
  theirsWall: ["He is at the wall, and he is taking it apart by hand. No gun of ours reaches him there.", "Another one at the wall. By hand, mind you."],
  theirsThrough: ["He is through the wall! He is in the yard, captain."],
  theirsKeep: ["He is throwing the yard at our keep, stone by stone. Whatever you have left, captain, now."],
  ours: ["There goes ours, captain. Climb up on his shoulder if you like: he does not mind, and he throws.", "Another of ours has got up. There is room on his shoulder.", "One more of ours on his way. Keep their long guns busy."],
  oursKnee: ["Ours is down on a knee. He will get up, if they let him.", "They have got him in the leg."],
  oursFalls: ["They have brought him down. He was here before the castle was.", "There goes ours. He will make a good hill."],
  oursWall: ["Ours is at their wall. Listen to that.", "He has got his hands on it."],
  oursThrough: ["He is through! After him, everybody."],
  oursKeep: ["He is throwing their own yard at their keep. I would not want to be the plasterer."],
} as const;

interface Known {
  team: number;
}

export class TallWatch {
  private known = new Map<number, Known>();
  private turn = new Map<string, number>();
  private news: RoadNews[] = [];
  /** How many of the other side's this team has seen fall, and of its own. */
  readonly count = { felled: 0, lost: 0 };

  reset() {
    this.known.clear();
    this.turn.clear();
    this.news = [];
    this.count.felled = this.count.lost = 0;
  }

  private add(k: keyof typeof LINES, prio: RoadNews["prio"], tone: RoadNews["tone"], again: number) {
    const L = LINES[k] as readonly string[], n = this.turn.get(k) ?? 0;
    this.turn.set(k, n + 1);
    this.news.push({ text: L[n < L.length ? n : L.length === 1 ? 0 : 1 + ((n - 1) % (L.length - 1))], prio, tone, key: `tall-${k}`, again });
  }

  /** A frame of the match, with everything that happened in it. */
  frame(f: FrameData, me: 0 | 1) {
    for (let i = 0; i < f.giantCount; i++) this.known.set(f.giants[i * GIANT_STRIDE], { team: f.giants[i * GIANT_STRIDE + 1] });
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE, e = f.events;
      if (e[o] !== EventKind.Giant) continue;
      const g = this.known.get(e[o + 1]);
      if (!g) continue;
      const ours = g.team === me;
      switch (e[o + 2] & 31) {
        case GiantNews.Comes:
          ours ? this.add("ours", 2, "good", 20000) : this.add("theirs", 3, "bad", 12000);
          break;
        case GiantNews.Knee:
          ours ? this.add("oursKnee", 1, "bad", 30000) : this.add("theirsKnee", 3, "good", 6000);
          break;
        case GiantNews.Up:
          if (!ours) this.add("theirsUp", 1, "bad", 20000);
          break;
        case GiantNews.Falls:
          if (ours) {
            this.count.lost++;
            this.add("oursFalls", 2, "bad", 15000);
          } else {
            this.count.felled++;
            this.add("theirsFalls", 3, "good", 5000);
          }
          break;
        case GiantNews.Wall:
          ours ? this.add("oursWall", 1, "good", 40000) : this.add("theirsWall", 3, "bad", 30000);
          break;
        case GiantNews.Through:
          ours ? this.add("oursThrough", 2, "good", 40000) : this.add("theirsThrough", 3, "bad", 30000);
          break;
        case GiantNews.Keep:
          ours ? this.add("oursKeep", 2, "good", 60000) : this.add("theirsKeep", 3, "bad", 30000);
          break;
      }
    }
  }

  /** What there is to say now. */
  look(): RoadNews[] {
    const out = this.news;
    this.news = [];
    return out;
  }
}

/** Where a part of a giant is in a frame (null: he is not in it). */
export function giantPart(f: Pick<FrameData, "giants" | "giantCount">, id: number, part: number): { x: number; y: number; z: number; team: number } | null {
  for (let i = 0; i < f.giantCount; i++) {
    const o = i * GIANT_STRIDE;
    if (f.giants[o] === id) return { x: f.giants[o + 8 + part * 7], y: f.giants[o + 9 + part * 7], z: f.giants[o + 10 + part * 7], team: f.giants[o + 1] };
  }
  return null;
}
