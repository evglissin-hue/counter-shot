// What the sergeant has to say about the pay roads and the hill (phase 5, 5.2
// and 5.9): a wagon that sets out, is taken, comes home or does not, whose men
// are on the hill, and what the great gun up there is about. It reads the
// frames' own events and says each thing in turn, in few words. Pure, so it is
// tested in Node.

import { HILL, HILL_ROAD, hillAt, Load, PAY_ROAD } from "@keepfall/content";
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

/** Each line in turn, and round again without the first (it was for the first time). {gold} and {hill}: the side of the valley each is on, as you see it. */
const LINES = {
  ours: ["There goes our pay, captain, down the road on the {gold}. A hundred and thirty, if it gets home.", "Pay on the road.", "Another wagon out."],
  theirs: ["That is their pay, across the stream from ours. It would be a pity if something happened to it.", "Their wagon is on the road.", "Here comes their next one."],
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
  hill: ["We have the hill! Twenty seconds to turn the great gun round, and it is yours.", "The hill is ours again, and the great gun with it.", "Ours again. Mind your ears."],
  calls: ["They call the wind from up there: the marks on your sight lean with it."],
  hillLost: ["Nobody of ours is left on the hill. Send the next company {hill}, before theirs gets there.", "The hill has gone quiet. Somebody had better go up."],
  hillLostLed: ["Nobody of ours is left on the hill. The next company goes up, before theirs does.", "The hill has gone quiet. More of ours are on the way."],
  climb: ["They are going up the hill, captain. Chain shot, while they are on the slope of it.", "They are after the hill again."],
  theirHill: ["They have the hill, and the great gun on it. Clear them off, captain, or it is our wall next.", "They have the hill again. Heads down."],
  theirHillLost: ["That is them off the hill. It is nobody's now: a company to the {hill}, and quickly.", "The hill is anybody's."],
  theirHillLostLed: ["That is them off the hill. It is nobody's now, and the next company goes up.", "The hill is anybody's. Ours are on the way."],
  first: ["There is a great gun on the hill, captain, and nobody with it. Send a company {hill}, and it is ours."],
  firstLed: ["There is a great gun on that hill, captain. The first company goes up and gets it for you."],
  loading: ["They are loading the great gun. A shell on top of that hill would be a kindness.", "That gun of theirs is nearly loaded."],
  ready: ["The great gun is loaded. One stone, and then a minute to think about it.", "The great gun is ready when you are."],
} as const;

export class RoadWatch {
  private known = new Map<number, Known>();
  private turn = new Map<string, number>();
  private news: RoadNews[] = [];
  private waited = -1;
  /** How many of the enemy's are on the slope of the hill now, or on top of it. */
  climbers = 0;
  private warned = false;
  private me: 0 | 1 = 1;
  /** The great gun is being loaded; and has he said that theirs nearly is? */
  private loading = false;
  private told = false;
  private greeted = false;
  /** The companies go where the sergeant sends them (lead.ts): he does not ask the captain to send any. */
  private led = false;
  /** Wagons of the other side's this team has broken, tipped or taken so far, and its own that came home (for the page's own marks). */
  readonly count = { stopped: 0, home: 0 };

  reset() {
    this.known.clear();
    this.turn.clear();
    this.news = [];
    this.waited = -1;
    this.climbers = 0;
    this.warned = this.loading = this.told = this.greeted = false;
    this.count.stopped = this.count.home = 0;
  }

  private line(k: keyof typeof LINES): string {
    const L = LINES[k] as readonly string[], n = this.turn.get(k) ?? 0;
    this.turn.set(k, n + 1);
    // (Your left is the other side's right.)
    const [gold, hill] = this.me === 1 ? [PAY_ROAD, HILL_ROAD] : [HILL_ROAD, PAY_ROAD];
    return L[n < L.length ? n : L.length === 1 ? 0 : 1 + ((n - 1) % (L.length - 1))].replace("{gold}", gold).replace("{hill}", hill);
  }

  private add(k: keyof typeof LINES, prio: RoadNews["prio"], tone: RoadNews["tone"], o: { again?: number; bell?: boolean } = {}) {
    // Often enough the first time is all there is to say.
    this.news.push({ text: this.line(k), prio, tone, key: `road-${k}`, ...o });
  }

  /** A frame of the match, with everything that happened in it. */
  frame(f: FrameData, me: 0 | 1, led = false) {
    this.me = me;
    this.led = led;
    // (Whoever is a man's height up the side of it is on his way to the top.)
    const at = hillAt(), r2 = (HILL.foot - 2) * (HILL.foot - 2);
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
        const ours = e[o + 1] === me;
        if (e[o + 2] === HillNews.Lost) ours ? this.add(this.led ? "hillLostLed" : "hillLost", 2, "bad", { again: 20000 }) : this.add(this.led ? "theirHillLostLed" : "theirHillLost", 2, "good", { again: 30000 });
        else if (!ours) this.add("theirHill", 3, "bad", { again: 20000 });
        else {
          const first = !this.turn.has("hill");
          this.add("hill", 3, "good", { again: 15000 });
          if (first) this.add("calls", 1, "info");
        }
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
    // The first word about it, once the battle is under way: while it is still anybody's.
    if (info?.hill && !this.greeted && tick > 6 * 60) {
      this.greeted = true;
      if (info.hill.holder < 0) this.add(this.led ? "firstLed" : "first", 1, "info");
    }
    // Up they come: said once for each lot of them, while it is ours to lose.
    if (this.climbers === 0) this.warned = false;
    else if (this.climbers > 1 && !this.warned && info?.hill?.holder === me) {
      this.warned = true;
      this.add("climb", 2, "bad", { again: 20000 });
    }
    // The great gun: ours when it is loaded, theirs ten seconds before.
    const h = info?.hill;
    if (h && h.holder >= 0) {
      if (h.holder === me) {
        if (h.load === 0 && this.loading) this.add("ready", 2, "good", { again: 100000 });
      } else if (h.load > 0 && h.load < 10 * 60 && !this.told) {
        this.told = true;
        this.add("loading", 2, "bad", { again: 100000 });
      }
      this.loading = h.load > 0;
      if (h.load === 0 || h.load > 20 * 60) this.told = false;
    } else this.loading = this.told = false;
    const out = this.news;
    this.news = [];
    return out;
  }
}
