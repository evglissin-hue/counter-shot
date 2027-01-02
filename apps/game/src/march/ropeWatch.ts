// What the sergeant has to say about rope and spring (phase 5, 5.5): what our
// harpoon has hold of and what becomes of it, whom a bolt has nailed; and where
// the harpoon is theirs, what it has hold of and what to do about that. It
// reads the frames' own events and rows, and says each thing in few words and
// not too often. A case has a few lines: another of them begins each battle,
// and none comes twice before all of its case have been said. Pure, so it is
// tested in Node.

import { BUILDING_KINDS, LINE, SLOTS_PER_CASTLE, WEAPONS, type CastleLayout, type Emplacement, type Stone } from "@keepfall/content";
import { BOLT_STRIDE, BoltNews, BoltOn, EVENT_STRIDE, EventKind, FIRE_STRIDE, LINE_STRIDE, LineNews, LineOn, LineState, type FrameData } from "@keepfall/sim";
import type { RoadNews } from "./roadWatch";

/** {gun}: which one. {what}: what of ours, or of theirs, the dart is in. {two}: how many. */
export const LINES = {
  // Ours.
  bite: ["It has bitten. Hold fire and they wind. Let go, and she breathes.", "That has hold. Wind, captain, and listen to the rope.", "In. Now it is only fishing.", "We have a rope in their castle. Let us see what comes home with it."],
  caught: ["We have caught a man. They are bringing him in all the same.", "That is only a man, captain. Throw him back."],
  edge: ["Let her breathe, captain. That is hemp, not iron.", "Those are strands going. Ease off.", "There were eight strands in that rope. I hear fewer.", "I am standing next to that rope, captain. A little less.", "Any harder, and we keep one half of it."],
  stone: ["Out it comes, like a tooth.", "That was holding something up.", "No powder, no noise, and no wall.", "One stone, and all its friends.", "They have a window there now."],
  gun: ["Their gunner is still up there, captain. His {gun} is not.", "Their {gun} came down the quick way. The way back up is stairs.", "Off the wall. They will be the better part of a minute putting that back.", "One {gun}, off its bed and into the daisies."],
  leaf: ["There is half their gate, captain. It opens outward now.", "That leaf is off. Whoever is going in had better go now.", "They will feel the draught in there.", "That was their front door."],
  tall: ["We have a giant on the line. Wind, captain, before he thinks about it.", "He is leaning on it. So lean harder.", "Got him! Do not stop winding for anything.", "That is the biggest thing I ever had on a line."],
  felled: ["He was ready for guns. Nobody told him about rope.", "Eight metres of him, full length on the grass.", "All that hill, and one rope."],
  leans: ["She is leaning our way, captain. Keep winding.", "That whole {what} is on our rope now. Do not let go.", "Look at the top of that {what}. A few more turns.", "It is coming to us. Wind, and then stand back."],
  parted: ["That was one pull too many.", "There goes the rope. Has everybody still got both ears?", "It will want splicing. Ten seconds, and mind the end of it.", "That is what it sounds like, captain. A little less, next time."],
  cut: ["That is our rope in two, and none of our doing.", "They have had the rope through. I would have done the same.", "Cut. Keep their men off it, captain, and it lasts longer.", "Somebody over there has sense. Splice it."],
  over: ["The harpoon is on its side. Half a minute, and they have it up.", "We have lost the harpoon. It does rather stand out on a meadow.", "The harpoon is down. Somebody fetch the long levers."],
  nailed: ["That one is staying where he is.", "Nailed to the grass. They will have to walk round him.", "He went along with it."],
  hung: ["He is on his own wall now, like a coat.", "Somebody will want a ladder for that one."],
  pair: ["{Two} of them on one bolt. That is thrift.", "{Two} with the one. They were walking too close together."],
  foot: ["He is nailed down. Now, while he is looking at his foot.", "Through the foot and into the road. Five seconds, captain. The rope!", "That one is going nowhere for a moment. Everything you have."],
  ready: ["The harpoon is strung, captain. Pick something.", "The harpoon is ready. The lads were ready a while ago.", "There is a dart in the harpoon, whenever you like."],
  // Theirs.
  sight: ["They fish for castles, this lot. The rod is out on their meadow. Break it.", "That is a harpoon on their meadow. It pulls walls down. Knock it over.", "See that bow on their meadow? It has a rope on it, and we are the fish."],
  tinder: ["Everything they own is timber and string, captain. I should light it.", "There is not a stone in that castle. Hot shot, captain, when we have it.", "That castle is one long woodpile. Somebody ought to drop something."],
  rope: ["They have a rope in our {what}! Men to it, or a shell beside it.", "They are pulling at our {what}. A ball through that rope would stop it.", "That is a rope in our {what}. It hangs low in the middle. Cut it there.", "Our {what} is on their line. Cut it, or burn them, but quickly."],
  gunOff: ["There goes our {gun}, over the edge like a bucket down a well.", "Our {gun} has gone to lie in the grass. I envy it.", "They have had our {gun} off the wall. The better part of a minute, now."],
  ourTall: ["There is a rope on our tall one. He does not like it, and nor do I.", "That rope goes to their harpoon, captain. So should the next shot.", "They have our giant on a line. Somebody get to that rope."],
  freed: ["That is their rope in two. Good.", "It has let go. They will be ten seconds splicing it.", "Cut. They may keep their end of it."],
  burning: ["That is what comes of building in firewood.", "They will smell of that until spring.", "You could read by that from here."],
} as const;
export type RopeCase = keyof typeof LINES;

/** How much each matters, whether it is good news, and how many ticks until the same case is worth another word (Infinity: once a battle). */
const SAYS: Record<RopeCase, [prio: RoadNews["prio"], tone: RoadNews["tone"], gap: number]> = {
  bite: [2, "good", Infinity],
  caught: [1, "good", 90 * 60],
  edge: [3, "bad", 20 * 60],
  stone: [1, "good", 35 * 60],
  gun: [3, "good", 4 * 60],
  leaf: [2, "good", 10 * 60],
  tall: [3, "good", 8 * 60],
  felled: [3, "good", 60],
  leans: [3, "good", 25 * 60],
  parted: [3, "bad", 8 * 60],
  cut: [2, "bad", 8 * 60],
  over: [2, "bad", 10 * 60],
  nailed: [1, "good", 75 * 60],
  hung: [1, "good", 75 * 60],
  pair: [1, "good", 40 * 60],
  foot: [3, "good", 6 * 60],
  ready: [1, "info", 45 * 60],
  sight: [2, "bad", Infinity],
  tinder: [1, "info", Infinity],
  rope: [3, "bad", 25 * 60],
  gunOff: [3, "bad", 4 * 60],
  ourTall: [3, "bad", 12 * 60],
  freed: [2, "good", 15 * 60],
  burning: [2, "good", 120 * 60],
};

/** Ticks the strain has to be past the edge before he says so (one touch of it is how one winds), and how much of the rope has to have gone. */
const PAST = 15, GONE = 0.07;
/** A keep or a tower is as near to going over as this when he looks up at it. */
const LEANS = 0.6;
/** The harpoon could not be fired for so many ticks: that it can again is worth a word. An ordinary shot, brought in and laid again, takes less. */
const LONG = 20 * 60;
/** When he points theirs out, and when he brings up that they are all timber (ticks). So many pieces alight are a castle burning. */
const SIGHT = 15 * 60, TINDER = 80 * 60, BLAZE = 12;

const NUMBER = ["No", "One", "Two", "Three", "Four"];
/** (Under its own key the giants' watch would say that he falls a moment later: once is enough.) */
const KEY: Partial<Record<RopeCase, string>> = { felled: "tall-theirsFalls" };

export interface RopeNews extends RoadNews {
  of: RopeCase;
  /** To be left up so long (ms): a warning is short. */
  ms?: number;
}

/** What the page knows that the frames do not say. */
export interface RopeView {
  tick: number;
  /** Every gun and its place (a match's numbering), and the ticks until each can be fired. */
  guns: ReadonlyArray<Pick<Emplacement, "id" | "weapon" | "empty" | "x" | "z">>;
  reload: ArrayLike<number>;
  /** The keeps and towers as last reported. */
  structures: ReadonlyArray<{ castle: number; kind: string; cx: number; cz: number; half: number; toppleNear: number }> | null;
  /** Is theirs the nation of rope; and have we powder, to light anything with? */
  timber: boolean;
  powder: boolean;
}

/** How far a point is from a piece (m; 0: inside it). */
function away(s: Stone, x: number, y: number, z: number): number {
  const [a, b, c, w] = s.q, dx = x - s.x, dy = y - s.y, dz = z - s.z;
  // (Turned back into the piece's own frame.)
  const tx = 2 * (b * dz - c * dy), ty = 2 * (c * dx - a * dz), tz = 2 * (a * dy - b * dx);
  const px = dx - w * tx + b * tz - c * ty, py = dy - w * ty + c * tx - a * tz, pz = dz - w * tz + a * ty - b * tx;
  const r = s.shape === "wedge" ? 0.9 : 0, ox = Math.abs(px) - (r || s.hx), oy = Math.abs(py) - s.hy, oz = Math.abs(pz) - (r || s.hz);
  return Math.hypot(Math.max(0, ox), Math.max(0, oy), Math.max(0, oz));
}

/**
 * Which piece of a castle is at this point, as built (null: none is). What may not stand there, a building on its plot or a
 * gallery before the wall, is only asked when nothing else is near.
 */
export function pieceAt(layout: CastleLayout, x: number, y: number, z: number): Stone | null {
  let best: Stone | null = null, near = 0.7, other: Stone | null = null, far = 1.6;
  for (const s of layout.stones) {
    if (Math.abs(s.x - x) > 5 || Math.abs(s.z - z) > 5 || Math.abs(s.y - y) > 5 || s.part === "banner") continue;
    const d = away(s, x, y, z), maybe = s.plot !== undefined || s.part === "gallery" || s.part === "buttress";
    if (!maybe && d < near) [best, near] = [s, d];
    else if (d < far) [other, far] = [s, d];
  }
  return best ?? other;
}

/** What a piece of ours, or of theirs, is called. */
function nameOf(s: Stone | null): string {
  if (!s) return "wall";
  if (s.building !== undefined) return BUILDING_KINDS[s.building];
  return s.part === "gate" ? "gate" : s.part === "tower" ? "tower" : s.part === "keep" || s.part === "storey" || s.part === "buttress" ? "keep" : "wall";
}

const teamOf = (emp: number): 0 | 1 => (emp < SLOTS_PER_CASTLE ? 1 : 0);

export class RopeWatch {
  private news: RopeNews[] = [];
  /** How often each case has been said, when (tick), and which of its lines began this battle. */
  private count = new Map<RopeCase, number>();
  private at = new Map<RopeCase, number>();
  private first = 0;
  private tick = 0;
  /** Each rope that has hold of something: what that is, how long it has been past the edge, and whether he has said that it leans. */
  private ropes = new Map<number, { piece: Stone | null; what: string; past: number; leans: boolean; x: number; z: number }>();
  /** Is our rope off its drum, wherever the end of it is? */
  private out = false;
  private guns: RopeView["guns"] = [];
  /** Since when our harpoon could not be fired (-1: it can). */
  private since = 0;
  private me: 0 | 1 = 1;
  /** Has he seen anything of this battle? (A replay is not news.) */
  private there = false;
  /** Pieces of theirs alight as of the last frame, and whether any has been. */
  private alight = 0;
  private lit = false;

  constructor(private layout: CastleLayout) {}

  /** Other castles stand there now. */
  setLayout(layout: CastleLayout) {
    this.layout = layout;
    this.reset(this.first);
  }

  /** A new battle; `seed`: its number, so that it does not begin with the lines the last one began with. */
  reset(seed = 0) {
    this.news = [];
    this.count.clear();
    this.at.clear();
    this.ropes.clear();
    this.first = Math.abs(Math.floor(seed)) % 1000;
    this.tick = this.since = this.alight = 0;
    this.lit = this.out = this.there = false;
  }

  /** The line of this case whose turn it is. */
  private line(of: RopeCase): string {
    const L = LINES[of] as readonly string[];
    return L[(this.first + (this.count.get(of) ?? 0)) % L.length];
  }

  private say(of: RopeCase, fill: { gun?: string; what?: string; men?: number } = {}) {
    const [prio, tone, gap] = SAYS[of], at = this.at.get(of);
    if ((at !== undefined && this.tick - at < gap) || this.news.some((n) => n.of === of)) return;
    const n = NUMBER[Math.min(4, Math.max(0, fill.men ?? 1))];
    const text = this.line(of).replace("{gun}", fill.gun ?? "gun").replace("{what}", fill.what ?? "wall").replace("{Two}", n).replace("{two}", n.toLowerCase());
    this.news.push({ of, text, prio, tone, key: KEY[of] ?? `rope-${of}`, again: 0, ...(of === "edge" ? { ms: 2600 } : {}) });
  }

  /** It was said: the next time it is another line's turn. */
  said(n: RopeNews) {
    this.count.set(n.of, (this.count.get(n.of) ?? 0) + 1);
    this.at.set(n.of, this.tick);
  }

  private gun(emp: number): string {
    const g = this.guns.find((e) => e.id === emp);
    return g ? WEAPONS[g.weapon].name.toLowerCase() : "gun";
  }

  /** The row of a rope in a frame (-1: it is not in it). */
  private row(f: FrameData, emp: number): number {
    for (let i = 0; i < f.lineCount; i++) if (f.lines[i * LINE_STRIDE] === emp) return i * LINE_STRIDE;
    return -1;
  }

  /** A frame of the match, with everything that happened in it. */
  frame(f: FrameData, me: 0 | 1) {
    this.me = me;
    this.there = true;
    this.tick = f.tick;
    // An engine that goes over takes its rope with it: that is one thing, not two.
    let over = -1;
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      if (f.events[o] === EventKind.GunOut && this.guns.find((g) => g.id === f.events[o + 1])?.weapon === "harpoon") over = f.events[o + 1];
    }
    if (over >= 0 && teamOf(over) === me) this.say("over");
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE, kind = f.events[o], a = f.events[o + 1], b = f.events[o + 2];
      if (kind === EventKind.Line) {
        if (a !== over) this.rope(f, a, b & 7, b >> 3, f.events[o + 3], f.events[o + 4]);
      } else if (kind === EventKind.Bolt) this.bolt(f, a, b & 7, b >> 3);
    }
    this.strain(f);
    this.fires(f);
  }

  private rope(f: FrameData, emp: number, news: number, on: number, x: number, z: number) {
    const ours = teamOf(emp) === this.me, o = this.row(f, emp);
    if (news === LineNews.Home) return void this.ropes.delete(emp);
    if (news === LineNews.Fast) {
      const piece = on === LineOn.Stone && o >= 0 ? pieceAt(this.layout, f.lines[o + 3], f.lines[o + 4], f.lines[o + 5]) : null;
      const what = on === LineOn.Gun ? this.gun(this.nearest(x, z, ours ? 1 - this.me : this.me)) : nameOf(piece);
      this.ropes.set(emp, { piece, what, past: 0, leans: false, x, z });
      if (on === LineOn.Giant) return this.say(ours ? "tall" : "ourTall");
      if (on === LineOn.Man && ours) return this.say("caught");
      // (A stone of their own, or one lying on the bridge, is nobody's loss.)
      if (on !== LineOn.Gun && !(on === LineOn.Stone && (!piece || piece.castle === (ours ? 1 - this.me : this.me)))) return;
      if (ours) this.say("bite");
      else this.say("rope", { what });
      return;
    }
    const r = this.ropes.get(emp);
    if (news === LineNews.Gives && on === LineOn.Gun) this.say(ours ? "gun" : "gunOff", { gun: r?.what });
    else if (news === LineNews.Gives && on === LineOn.Stone && ours) this.say(r?.piece?.part === "gate" ? "leaf" : "stone");
    else if (news === LineNews.Fells && ours) this.say("felled");
    else if (news === LineNews.Snaps) this.say(ours ? "parted" : "freed");
    else if (news === LineNews.Cut) this.say(ours ? "cut" : "freed");
  }

  /** The gun of this side's that stands nearest (its place): the one a dart at (x, z) is in. */
  private nearest(x: number, z: number, team: number): number {
    let best = -1, d = Infinity;
    for (const g of this.guns) {
      if (g.empty || teamOf(g.id) !== team) continue;
      const q = (g.x - x) * (g.x - x) + (g.z - z) * (g.z - z);
      if (q < d) [best, d] = [g.id, q];
    }
    return best;
  }

  private bolt(f: FrameData, id: number, news: number, men: number) {
    let o = -1;
    for (let i = 0; i < f.boltCount; i++) if (f.bolts[i * BOLT_STRIDE] === id) o = i * BOLT_STRIDE;
    if (o < 0 || f.bolts[o + 1] !== this.me) return;
    if (news === BoltNews.Nails) this.say("foot");
    else if (news === BoltNews.Sticks && men > 1) this.say("pair", { men });
    else if (news === BoltNews.Sticks && men === 1) this.say(f.bolts[o + 2] === BoltOn.Stone ? "hung" : "nailed");
  }

  /** How hard ours is pulled. */
  private strain(f: FrameData) {
    this.out = false;
    for (let i = 0; i < f.lineCount; i++) {
      const o = i * LINE_STRIDE, r = this.ropes.get(f.lines[o]);
      if (teamOf(f.lines[o]) !== this.me) continue;
      this.out = true;
      if (!r) continue;
      if (f.lines[o + 1] !== LineState.Fast || f.lines[o + 9] * LINE.snap <= LINE.safe) r.past = 0;
      else if (++r.past >= PAST && f.lines[o + 11] > GONE) this.say("edge");
    }
  }

  private fires(f: FrameData) {
    let n = 0;
    for (let i = 0; i < f.fireCount; i++) {
      const id = f.fires[i * FIRE_STRIDE] | 0;
      if (id >= 0 && this.layout.stones[id]?.castle === 1 - this.me) n++;
    }
    this.alight = n;
    if (n > 0) this.lit = true;
  }

  /** What there is to say now. */
  look(v: RopeView): RopeNews[] {
    if (!this.there) return [];
    this.guns = v.guns;
    this.tick = Math.max(this.tick, v.tick);
    const mine = v.guns.find((g) => g.weapon === "harpoon" && !g.empty && teamOf(g.id) === this.me), theirs = v.guns.find((g) => g.weapon === "harpoon" && !g.empty && teamOf(g.id) !== this.me);
    if (mine) {
      // Can it be fired: loaded, and its rope on the drum?
      const ready = v.reload[mine.id] === 0 && !this.out;
      if (!ready) {
        if (this.since < 0) this.since = v.tick;
      } else {
        if (this.since >= 0 && v.tick - this.since >= LONG) this.say("ready");
        this.since = -1;
      }
      // What it has hold of leans: that is when nobody should let go.
      const r = this.ropes.get(mine.id);
      if (r && !r.leans && (r.what === "keep" || r.what === "tower")) {
        const s = v.structures?.find((q) => q.castle === 1 - this.me && Math.abs(q.cx - r.x) < q.half + 1.5 && Math.abs(q.cz - r.z) < q.half + 1.5);
        if (s && s.toppleNear >= LEANS) {
          r.leans = true;
          this.say("leans", { what: r.what });
        }
      }
    }
    if (theirs && v.tick >= SIGHT) this.say("sight");
    if (v.timber && this.alight >= BLAZE) this.say("burning");
    else if (v.timber && v.powder && v.tick >= TINDER && !this.lit) this.say("tinder");
    const out = this.news;
    this.news = [];
    return out;
  }
}
