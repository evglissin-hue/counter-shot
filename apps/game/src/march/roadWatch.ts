// What the sergeant has to say about the pay roads and the gun hills (phase 5,
// 5.2): a wagon that sets out, is taken, comes home or does not, and whose men
// are on which hill. It reads the frames' own events and says each thing in
// turn, in few words. Pure, so it is tested in Node.

import { HILL, hillAt, Load } from "@keepfall/content";
import { CartNews, EVENT_STRIDE, EventKind, HillNews, MINION_STRIDE, WAGON_STRIDE, type FrameData } from "@keepfall/sim";
import type { RoadInfo } from "../protocol";

export interface RoadNews {
  text: string;
  prio: 0 | 1 | 2 | 3;
  tone: "info" | "good" | "bad";
  key: string;
  /** Milliseconds before the same line may be said again. */
  again?: number;
  /** For the ear: a hand bell as ours sets out. */
  bell?: boolean;
}

/** What is known of a wagon: whose pay it is, who has it, what is on it. */
interface Known {
  castle: number;
  team: number;
  load: number;
}

/** Each line in turn, and round again without the first (it was for the first time). */
const LINES = {
  ours: ["There goes our pay, captain, down the road on the left. A hundred and thirty, if it gets home.", "Pay on the road.", "Another wagon out."],
  theirs: ["That is their pay, over there on the right. It would be a pity if something happened to it.", "Their wagon is on the road.", "Here comes their next one."],
  powder: ["The one with the red rag is powder, captain. It does not like being hit.", "Powder on the road. Mind who is standing near it."],
  home: ["And home. A hundred and thirty in the chest."],
  held: ["They have our wagon! Somebody shoot somebody."],
  taken: ["They are driving off our pay! Stop it before the bridge. Rather nobody's than theirs.", "There goes our pay, the wrong way."],
  got: ["Our lads have their wagon. Let them bring it home.", "That is one of theirs coming our way."],
  back: ["We have it back. Home with it.", "Ours again."],
  smashedOurs: ["That was our pay. The oxen are all right.", "There goes this week's money.", "Planks and pennies. The oxen are all right."],
  smashedTheirs: ["There goes their pay! The oxen are all right.", "Money all over the road.", "Straight through the strongbox.", "They will be polishing that out of the ditch for a week."],
  robbed: ["Their pay, at our gate. I shall write them a receipt.", "And in it goes. Same chest, different owner."],
  lost: ["They have got it home. That is our money over there.", "That is what they are paying their men with now."],
  waiting: ["Nothing sets out while they stand on our road. Clear it, captain, and the pay comes in."],
  hill: ["We have the hill. The gun up there is yours, and the lads call the wind from it: the marks on your sight lean with it.", "The hill is ours again, and the wind with it."],
  hillLost: ["We have lost the men on the hill, and nobody calls the wind. The next company to go right will put that straight.", "The hill has gone quiet. We are back to wetting a finger."],
  climb: ["They are going up our hill, captain. Chain shot, while they are on the slope of it.", "They are after our hill again."],
  spiked: ["They are on our hill, and they have put a spike in the gun."],
  theirHill: ["They have a gun on their hill now, and somebody up there to call the wind for the rest of them.", "They have their hill back."],
  theirHillLost: ["That is their hill gone quiet."],
  spikedTheirs: ["Our lads are on their hill. That gun will not be saying much for a while."],
} as const;

export class RoadWatch {
  private known = new Map<number, Known>();
  private turn = new Map<string, number>();
  private news: RoadNews[] = [];
  private waited = -1;
  /** How many of the enemy's are on the slope of our hill now, or on top of it. */
  climbers = 0;
  private warned = false;
  /** Wagons of the other side's this team has broken, tipped or taken so far, and its own that came home (for the page's own marks). */
  readonly count = { stopped: 0, home: 0 };

  reset() {
    this.known.clear();
    this.turn.clear();
    this.news = [];
    this.waited = -1;
    this.climbers = 0;
    this.warned = false;
    this.count.stopped = this.count.home = 0;
  }

  private line(k: keyof typeof LINES): string {
    const L = LINES[k] as readonly string[], n = this.turn.get(k) ?? 0;
    this.turn.set(k, n + 1);
    return L[n < L.length ? n : L.length === 1 ? 0 : 1 + ((n - 1) % (L.length - 1))];
  }

  private add(k: keyof typeof LINES, prio: RoadNews["prio"], tone: RoadNews["tone"], o: { again?: number; bell?: boolean } = {}) {
    // Often enough the first time is all there is to say.
    this.news.push({ text: this.line(k), prio, tone, key: `road-${k}`, ...o });
  }

  /** A frame of the match, with everything that happened in it. */
  frame(f: FrameData, me: 0 | 1) {
    // (Whoever is a man's height up the side of it is on his way to the top.)
    const at = hillAt(me), r2 = (HILL.foot - 2) * (HILL.foot - 2);
    let up = 0;
    for (let i = 0, o = 0; i < (f.minionCount ?? 0); i++, o += MINION_STRIDE) {
      const m = f.minions, dx = m[o + 1] - at.x, dz = m[o + 3] - at.z;
      if (m[o + 6] !== me && m[o + 2] > 1.8 && dx * dx + dz * dz < r2) up++;
    }
    this.climbers = up;
    for (let i = 0; i < f.wagonCount; i++) {
      const o = i * WAGON_STRIDE, w = f.wagons;
      if (w[o + 3] !== Load.None || !this.known.has(w[o])) this.known.set(w[o], { castle: w[o + 1], team: w[o + 2], load: w[o + 3] });
    }
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE, e = f.events;
      if (e[o] === EventKind.Hill) {
        const ours = e[o + 1] === me, by = e[o + 3] === me;
        if (e[o + 2] === HillNews.Lost) {
          if (ours && by) this.add("hillLost", 2, "bad", { again: 25000 });
          else if (!ours && !by) this.add("theirHillLost", 1, "good", { again: 60000 });
        } else if (ours) by ? this.add("hill", 2, "good", { again: 20000 }) : this.add("spiked", 2, "bad", { again: 30000 });
        else by ? this.add("spikedTheirs", 2, "good", { again: 30000 }) : this.add("theirHill", 1, "bad", { again: 60000 });
        continue;
      }
      if (e[o] !== EventKind.Wagon) continue;
      const c = this.known.get(e[o + 1]);
      if (!c) continue;
      const ours = c.castle === me;
      switch (e[o + 2]) {
        case CartNews.Out:
          if (c.load === Load.Powder) this.add("powder", 1, "info", { again: 60000, bell: ours });
          else if (ours) this.add("ours", (this.turn.get("ours") ?? 0) ? 0 : 1, "info", { again: 40000, bell: true });
          else this.add("theirs", 1, "info", { again: 40000 });
          break;
        case CartNews.Home:
          if (!ours) break;
          this.count.home++;
          if (this.count.home === 1) this.add("home", 1, "good");
          break;
        case CartNews.Held:
          if (ours && c.team === me) this.add("held", 3, "bad", { again: 30000 });
          break;
        case CartNews.Taken:
          if (ours) this.add("taken", 3, "bad", { again: 20000 });
          else {
            this.count.stopped++;
            this.add("got", 2, "good", { again: 20000 });
          }
          break;
        case CartNews.Back:
          if (ours) this.add("back", 2, "good", { again: 20000 });
          break;
        case CartNews.Smashed:
        case CartNews.Over:
          if (c.load === Load.None) break;
          if (c.team === me) this.add("smashedOurs", 2, "bad", { again: 15000 });
          else {
            if (!ours) this.count.stopped++;
            this.add("smashedTheirs", 2, "good", { again: 8000 });
          }
          // (It is said once, whatever becomes of what is left.)
          c.load = Load.None;
          break;
        case CartNews.Robbed:
          ours ? this.add("lost", 2, "bad", { again: 20000 }) : this.add("robbed", 2, "good", { again: 20000 });
          break;
      }
    }
  }

  /** What there is to say now. */
  look(info: RoadInfo | null, me: 0 | 1, tick: number): RoadNews[] {
    if (info?.pay && info.waiting[me] > 0) {
      if (this.waited < 0) this.waited = tick;
      else if (tick - this.waited > 8 * 60) {
        this.waited = Infinity;
        this.add("waiting", 2, "bad", { again: 90000 });
      }
    } else this.waited = -1;
    // Up they come: said once for each lot of them, while it is ours to lose.
    if (this.climbers === 0) this.warned = false;
    else if (this.climbers > 1 && !this.warned && info?.hills?.[me]?.holder === me) {
      this.warned = true;
      this.add("climb", 2, "bad", { again: 20000 });
    }
    const out = this.news;
    this.news = [];
    return out;
  }
}
