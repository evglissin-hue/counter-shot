// One voice. Everything the game has to tell you in a battle comes from
// Sergeant Tallow, one line at a time: this decides which line, when, and for
// how long. A line has a weight; a heavier one cuts in, a lighter one waits
// its turn or is let go, and the same thing is not said twice in a row. Pure
// (the page draws the line it is given), so it is tested in Node.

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

const AGAIN = 9000;
/** A waiting line that has not been said by now is stale. */
const STALE = 6000;

export class Voice {
  current: Line | null = null;
  private waiting: Array<{ line: Omit<Line, "until">; ms: number; at: number }> = [];
  private said = new Map<string, number>();
  /** Everything said, newest last (the war table keeps a short log). */
  readonly log: Array<{ text: string; tone: Tone; at: number }> = [];

  constructor(private clock: () => number) {}

  say(text: string, o: SayOptions = {}): boolean {
    const now = this.clock();
    const prio = o.prio ?? 1, key = o.key ?? text, tone = o.tone ?? "info";
    const last = this.said.get(key);
    if (last !== undefined && now - last < (o.again ?? AGAIN)) return false;
    const line = { text, prio, tone, key };
    const ms = o.ms ?? readingTime(text);
    const cur = this.current;
    if (!cur || now >= cur.until || prio > cur.prio) {
      this.said.set(key, now);
      this.show(line, ms, now);
      return true;
    }
    if (prio === 0) return false;
    this.said.set(key, now);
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
      const [w] = this.waiting.splice(k, 1);
      if (now - w.at > STALE && w.line.prio < 3) continue;
      this.show(w.line, w.ms, now);
      return this.current;
    }
    return null;
  }

  clear() {
    this.current = null;
    this.waiting = [];
    this.said.clear();
    this.log.length = 0;
  }
}

/** The game's own notes in the sergeant's words. null: not worth his breath. The first that matches wins; $1 is the first bracket. */
const WORDS: Array<[RegExp, string | null, (0 | 1 | 2 | 3)?, string?]> = [
  [/^Your gate is under attack/, "They are at the gate.", 2],
  [/^Your gate is down/, "The gate is down. Every man to the yard!", 3],
  [/^The enemy gate is down/, "Their gate is open.", 3],
  [/^Your gate is repaired/, "The gate is back on its hinges.", 1],
  [/^The enemy gate is repaired/, "They have hung a new gate.", 1],
  [/^Enemy ladder on your wall/, "Ladder on the wall!", 3],
  [/^Your ladder is up/, "Our ladder is up.", 1],
  [/^Storming their courtyard/, "We are in their yard. Hold it twenty seconds and it is ours.", 3],
  [/^Your storm was beaten off/, "They threw us out. We will go again.", 2],
  [/^Your courtyard is being stormed/, "They are in the courtyard!", 3],
  [/^Storm beaten off/, "That is them out. Shut the door.", 2],
  [/^Enemy masons repairing/, null],
  [/^Your masons are waiting for gold/, "The masons would like paying.", 1],
  [/^Sudden death/, "Both sides are throwing in all they have.", 2],
  [/^Your (.+) is out: /, "We have lost the $1. They will have it back up in half a minute.", 2],
  [/^Enemy (.+) silenced/, "That is their $1 quiet.", 2],
  [/^Your (.+) is back, reloading/, "The $1 is back up.", 1],
  [/roof is in: two floors to go/, "Their roof is in. Two floors to go.", 2],
  [/^(?:The enemy|.+'s) banner is on its last floor/, "Their banner is on its last floor!", 3],
  [/^Your roof is in/, "Our roof is in. Two floors left.", 3],
  [/^Your banner is on its last floor/, "One floor left under our banner!", 3],
  [/^(\d+) gold unspent/, "There is a chest of gold back here doing nothing, captain.", 1],
  [/^(\w+) bridge down/, "The $1 bridge is down. Send men that way and they will relay it.", 1],
  [/bridge relaid$/, null],
  [/^They relaid/, null],
  [/^Bridge gang/, null],
  [/^Marked: (.+) \(/, "Marked.", 0],
  [/^Nothing to mark/, "Fire a shot first, then mark where it fell.", 1],
  [/^Salvo ready in (\d+) s/, "Still loading. $1 seconds.", 1],
  [/^Fire for effect/, "All guns on the mark. Fire!", 2],
  [/^Waves take the (.+)/, "By the $1, then.", 1],
  [/^Waves advance on the gate/, "Forward!", 2],
  [/^Waves hold at midfield/, "Hold at the bridges!", 2],
  [/^Waves push the breach/, "In you go, lads. All of you!", 2],
  [/^(\w+) repairs (on|off)/, "$1 repairs $2.", 0],
  [/^(.+) built: (.+)/, "The $1 is up. $2", 1],
  [/^Your (.+) is wrecked/, "They have wrecked the $1. Half price to put it back.", 2],
  [/^The enemy is building/, null],
  [/^Enemy (.+) wrecked/, "That was their $1.", 2],
  [/^The last blow/, null],
  [/of your household are down$/, null],
  [/ is down\. (?:A green hand|The reserve)/, null],
  [/ takes the .+ place$/, null],
  [/^Steward: (.+)/, "$1", 1],
  [/^Who's|^The Knight takes over/, null],
];

export interface Reworded {
  text: string;
  prio: 0 | 1 | 2 | 3;
}

export function reword(text: string, tone: Tone): Reworded | null {
  for (const [re, to, prio] of WORDS) {
    const m = re.exec(text);
    if (!m) continue;
    if (to === null) return null;
    const out = to.replace(/\$(\d)/g, (_, k: string) => m[Number(k)] ?? "");
    return { text: out[0].toUpperCase() + out.slice(1), prio: prio ?? 1 };
  }
  // Anything else as it is, in a sentence.
  return { text: /[.!?]$/.test(text) ? text : `${text}.`, prio: tone === "bad" ? 2 : 1 };
}
