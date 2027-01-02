// One voice. Everything the game has to tell you in a battle comes from
// Sergeant Tallow, one line at a time: this decides which line, when, and for
// how long. A line has a weight; a heavier one cuts in, a lighter one waits
// its turn or is let go, and the same thing is not said twice in a row. Pure
// (the page draws the line it is given), so it is tested in Node.

import type { MarchSiege } from "@keepfall/content";

export type Tone = "info" | "good" | "bad";

export interface Line {
  text: string;
  /** 0 idle talk (dropped if anything is being said), 1 worth saying, 2 you should hear this, 3 now. */
  prio: 0 | 1 | 2 | 3;
  tone: Tone;
  /** Shown until (ms). */
  until: number;
  /** What it is about: the same thing is not said again for a while. */
  key: string;
}

export interface SayOptions {
  prio?: 0 | 1 | 2 | 3;
  tone?: Tone;
  key?: string;
  /** How long to leave it up (ms); worked out from its length unless given. */
  ms?: number;
  /** How long before the same key may be said again (ms). */
  again?: number;
}

/** Time to read a line: a beat, then about twenty characters a second. */
export function readingTime(text: string): number {
  return Math.max(2300, Math.min(7500, 1500 + text.length * 52));
}

/** How long before the same line may come again: longer each time he has said it, up to a minute and a quarter. */
const AGAIN = 9000, AGAIN_MOST = 75000;
/** A waiting line that has not been said by now is stale. */
const STALE = 6000;
/** He takes a breath between lines: anything short of "you should hear this" waits so long after the last one. */
const BREATH = 3500;

export class Voice {
  current: Line | null = null;
  private breath = -1e9;
  private waiting: Array<{ line: Omit<Line, "until">; ms: number; at: number }> = [];
  private said = new Map<string, { at: number; n: number }>();
  /** Everything said, newest last (the war table keeps a short log). */
  readonly log: Array<{ text: string; tone: Tone; at: number }> = [];

  constructor(private clock: () => number) {}

  say(text: string, o: SayOptions = {}): boolean {
    const now = this.clock();
    const prio = o.prio ?? 1, key = o.key ?? text, tone = o.tone ?? "info";
    const last = this.said.get(key);
    if (last && now - last.at < (o.again ?? Math.min(AGAIN_MOST, AGAIN * 2 ** (last.n - 1)))) return false;
    const mark = { at: now, n: (last?.n ?? 0) + 1 };
    const line = { text, prio, tone, key };
    const ms = o.ms ?? readingTime(text);
    const cur = this.current;
    const free = !cur || now >= cur.until;
    if (free ? prio >= 2 || now >= this.breath : prio > cur!.prio) {
      this.said.set(key, mark);
      this.show(line, ms, now);
      return true;
    }
    if (prio === 0) return false;
    this.said.set(key, mark);
    // One or two may wait; the lightest gives way.
    this.waiting.push({ line, ms, at: now });
    if (this.waiting.length > 2) {
      let k = 0;
      this.waiting.forEach((w, i) => {
        if (w.line.prio < this.waiting[k].line.prio) k = i;
      });
      this.waiting.splice(k, 1);
    }
    return true;
  }

  private show(line: Omit<Line, "until">, ms: number, now: number) {
    this.current = { ...line, until: now + ms };
    this.breath = now + ms + BREATH;
    this.log.push({ text: line.text, tone: line.tone, at: now });
    if (this.log.length > 40) this.log.shift();
  }

  /** The line to show now, or null. */
  tick(): Line | null {
    const now = this.clock();
    if (this.current && now < this.current.until) return this.current;
    this.current = null;
    while (this.waiting.length) {
      // The heaviest first, then the oldest.
      let k = 0;
      this.waiting.forEach((w, i) => {
        if (w.line.prio > this.waiting[k].line.prio) k = i;
      });
      if (this.waiting[k].line.prio < 2 && now < this.breath) {
        // Nothing that cannot wait for his breath: but what goes stale meanwhile is let go.
        this.waiting = this.waiting.filter((w) => now - w.at <= STALE);
        return null;
      }
      const [w] = this.waiting.splice(k, 1);
      if (now - w.at > STALE && w.line.prio < 3) continue;
      this.show(w.line, w.ms, now);
      return this.current;
    }
    return null;
  }

  clear() {
    this.current = null;
    this.breath = -1e9;
    this.waiting = [];
    this.said.clear();
    this.log.length = 0;
  }
}

/**
 * What a line is about, where a siege may have none of it: gold to spend, companies of yours to order, the castle's works,
 * men of theirs on their way, a gate worth breaking, powder of your own. He does not bring up what is not there.
 */
export type About = "gold" | "army" | "works" | "foes" | "gate" | "powder";

/** What there is to talk about: everything in a match, and in a siege only what it has. (5.5: `powder`: does your nation have any?) */
export function talkOf(s: Pick<MarchSiege, "rules" | "shows"> | null, powder = true): (about: About) => boolean {
  if (!s) return (about) => about !== "powder" || powder;
  const goal = s.rules.goal.kind;
  const has: Record<About, boolean> = {
    gold: s.shows.build,
    army: s.shows.army,
    works: s.shows.works,
    foes: s.rules.barracks[0] || s.rules.waves.some((w) => w.team === 0),
    gate: s.shows.army || goal === "keep" || goal === "match" || goal === "storm" || s.rules.honours.some((h) => h.kind === "gateOpen"),
    powder,
  };
  return (about) => has[about];
}

/** The game's own notes in the sergeant's words. null: not worth his breath. The first that matches wins; $1 is the first bracket; the last says what it is about, where that matters. */
const WORDS: Array<[RegExp, string | ((m: RegExpExecArray) => string) | null, (0 | 1 | 2 | 3)?, About?]> = [
  [/^Your gate is under attack/, "They are at the gate.", 2, "foes"],
  [/^Your gate is down/, "The gate is down. Every man to the yard!", 3, "foes"],
  [/^The enemy gate is down/, "Their gate is open.", 3, "gate"],
  [/^Your gate is repaired/, "The gate is back on its hinges.", 1, "foes"],
  [/^The enemy gate is repaired/, "They have hung a new gate.", 1, "gate"],
  [/^Enemy ladder on your wall/, "Ladder on the wall!", 3, "foes"],
  [/^Your ladder is up/, "Our ladder is up.", 1],
  [/^Storming their courtyard(?:: hold it for (\d+) s)?/, (m) => `We are in their yard. Hold it ${{ "20": "twenty", "30": "thirty", "40": "forty" }[m[1]] ?? m[1] ?? "some"} seconds and it is ours.`, 3],
  [/^Your storm was beaten off/, "They threw us out. We will go again.", 2],
  [/^Your courtyard is being stormed/, "They are in the courtyard!", 3],
  [/^Storm beaten off/, "That is them out. Shut the door.", 2],
  [/^Enemy masons repairing/, null],
  [/^Your masons are waiting for gold/, "The masons would like paying.", 1, "gold"],
  [/^Sudden death/, "Both sides are throwing in all they have.", 2],
  // (5.5: what a rope has to do with, and a harpoon, he has his own words for: ropeWatch.ts.)
  [/^Your harpoon is out: |^Your .+ is out: hauled off|^Enemy .+ hauled off/, null],
  [/^Your (.+) is out: its masonry fell, and goes up on timber/, "The wall went from under the $1. A minute, and they have it up on timber.", 2],
  [/^Your (.+) is out: its masonry fell/, "We have lost the $1, and the wall it stood on.", 2],
  [/^Your (.+) is out: /, "We have lost the $1. They will have it back up in half a minute.", 2],
  [/^Enemy (.+) silenced/, "That is their $1 quiet.", 1],
  [/^Your (.+) is back on timber, reloading/, "The $1 is up again, on timber. One good hit and it is firewood.", 1],
  [/^Your (.+) is back, reloading/, "The $1 is back up.", 1],
  [/roof is in: two floors to go/, "Their roof is in. Two floors to go.", 2],
  [/^(?:The enemy|.+'s) banner is on its last floor/, "Their banner is on its last floor!", 3],
  [/^Your roof is in/, "Our roof is in. Two floors left.", 3],
  [/^Your banner is on its last floor/, "One floor left under our banner!", 3],
  [/^(\d+) gold unspent/, "There is a chest of gold back here doing nothing, captain.", 1, "gold"],
  [/^(\w+) bridge down/, (m) => `The ${m[1].toLowerCase()} bridge is down. Send men that way and they will relay it.`, 1, "army"],
  [/bridge relaid$/, null],
  [/^They relaid/, null],
  [/^Bridge gang/, null],
  [/^Marked: (.+) \(/, "Marked.", 0],
  [/^Nothing to mark/, "Fire a shot first, then mark where it fell.", 1],
  [/^(?:Salvo ready in |Guns loading \()(\d+) s/, "Still loading. $1 seconds.", 1],
  [/^Fire for effect/, "All guns on the mark. Fire!", 2],
  [/^Waves take the (.+)/, "By the $1, then.", 1],
  [/^Waves advance on the gate/, "Forward!", 2],
  [/^Waves hold at midfield/, "Hold at the bridges!", 2],
  [/^Waves push the breach/, "In you go, lads. All of you!", 2],
  [/^(Gate|Wall|Tower|Keep|Works) repairs (on|off)/, (m) => `The masons will ${m[2] === "on" ? "see to" : "leave"} the ${{ Wall: "walls", Tower: "towers" }[m[1]] ?? m[1].toLowerCase()}.`, 1],
  [/^(.+) built: (.+)/, (m) => `The ${m[1].toLowerCase()} is up. ${m[2][0].toUpperCase()}${m[2].slice(1)}.`, 1],
  [/^Your (.+) is wrecked/, (m) => `They have wrecked the ${m[1].toLowerCase()}. Half price to put it back.`, 2, "gold"],
  [/^The enemy is building/, null],
  [/^Enemy (.+?) wrecked/, (m) => `That was their ${m[1].toLowerCase()}.`, 1],
  [/^The last blow/, null],
  [/of your household are down$/, null],
  [/ is down\. (?:A green hand|The reserve)/, null],
  [/ takes the .+ place$/, null],
  [/^Steward: (.+)/, "$1", 1],
  [/^Who's/, null],
  [/^The Knight takes over (.+)'s castle/, "$1 has gone. A Knight has the other castle now.", 3],
  // The works: the bell, the crane, the mast, and who keeps them.
  [/^Your bell is down/, "They have had the bell down. The guns will be slow to wake.", 2, "works"],
  [/^Your crane is down/, "The crane is down. The masons cannot reach above the door.", 1, "works"],
  [/^Your signal mast is down/, "The mast is down. Only new companies will hear your orders.", 2, "army"],
  [/^Your bell rings again/, "There is the bell again.", 1, "works"],
  [/^Your crane is back/, null],
  [/^Your signal mast is back/, "The mast is up. They can read us again.", 1, "army"],
  [/^Your bell ringer is down/, "The ringer is down, and the bell with him.", 1, "works"],
  [/^Your signaller is down/, "Our signaller is down. The field cannot hear us.", 1, "army"],
  [/ waits for (?:its tower|the keep's roof)$|high work waits$|^Works repairs are off/, null],
  // Powder.
  [/^No powder at the (.+): (?:the (?:magazine|cellar) is empty)/, "The $1 is dry, and so is the store.", 2, "powder"],
  [/^No powder at the (.+): a boy is/, "The $1 is dry. A boy is running with a keg. Use another gun.", 2, "powder"],
  [/^No powder at the (.+): /, "The $1 is dry. The boys have their hands full.", 2, "powder"],
  [/^Magazine full/, "The magazine is full to the door.", 1, "powder"],
  [/^Our magazine blew up/, "That was our own magazine!", 3, "powder"],
  [/^Their magazine went up/, "There goes their powder!", 3],
  // (That it is wrecked, and what it costs to put back, is said in the same breath.)
  [/^Our Powder Mill blew up/, null],
  [/^Their Powder Mill went up/, "That was their powder mill.", 1],
  [/^A powder boy's keg went off/, "We have lost a boy, and his keg with him.", 1, "powder"],
  // What is about to fall, and what has.
  [/^Your (.+) groans/, "Our $1 is groaning. Masons to it!", 3],
  [/^Their (.+) groans/, "Hear that? Their $1 is going.", 2],
  [/^Your (.+) is coming down/, "She is going. Get clear of the $1!", 3],
  [/^Their (.+) is coming down/, "Stand back and watch.", 3],
  [/^Your (.+) fell/, "We have lost the $1.", 2],
  [/^Their (.+) fell/, "Timber! That was their $1.", 2],
  [/^Your masons saved the (.+)/, "The masons have saved the $1. Buy them a drink.", 2],
  // Building and buying.
  [/^Not enough gold: (\d+) needed/, "That is $1 gold, captain, and we have not got it.", 1],
  [/: not now$/, "Not just now.", 1],
  [/^Building on plot \d+, (.+)/, "Breaking ground, $1.", 1],
  [/^Buttress rising on the (\w+)/, "Stone against the $1 of the keep. Sensible.", 1],
  [/Q or E for another gun$/, "She is no use to you yet. Try another gun.", 1],
  [/^Your reserve is empty/, "There is nobody left on the benches. A place that falls empty stays empty.", 2, "works"],
  [/^Five minutes left/, "Five minutes of light left. After that the taller keep has it.", 2],
  [/^One minute left/, "One minute, captain.", 3],
];

export interface Reworded {
  text: string;
  prio: 0 | 1 | 2 | 3;
  about?: About;
}

export function reword(text: string, tone: Tone): Reworded | null {
  for (const [re, to, prio, about] of WORDS) {
    const m = re.exec(text);
    if (!m) continue;
    if (to === null) return null;
    const out = typeof to === "function" ? to(m) : to.replace(/\$(\d)/g, (_, k: string) => m[Number(k)] ?? "");
    return { text: out[0].toUpperCase() + out.slice(1), prio: prio ?? 1, about };
  }
  // Anything else as it is, in a sentence.
  return { text: /[.!?]$/.test(text) ? text : `${text}.`, prio: tone === "bad" ? 2 : 1 };
}
