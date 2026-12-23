// What Sergeant Tallow says in each siege, as data: a line and when it is due.
// He teaches the one new thing, calls your shots while you find the range, and
// otherwise keeps quiet. Pure: the page hands him what it knows a few times a
// second (BeatCtx) and says what comes back. Nothing here feeds the match.

import type { MatchInfo } from "../protocol";
import type { WeaponKind } from "@keepfall/content";
import type { SayOptions } from "./voice";

/** Where a shot of yours came down, against the thing you were after. */
export interface Fall {
  weapon: WeaponKind;
  /** Metres past the target (short: negative) and to its right, seen from the gun, and its height. */
  over: number;
  right: number;
  y: number;
  /** How many shots have come down. */
  n: number;
}

export interface BeatCtx {
  /** Seconds since you took the field, and since you last did anything. */
  t: number;
  idle: number;
  shots: number;
  info: MatchInfo;
  me: 0 | 1;
  foe: 0 | 1;
  gun: WeaponKind | null;
  view: "sight" | "overview";
  /** The last shot down, once, on the tick it lands. */
  fall: Fall | null;
  /** The keep you are after: how much its weakest course holds (1 whole). */
  keepHolds: number;
  /** Seconds since a beat was said (-1: not yet). */
  since: (id: string) => number;
}

export interface Beat extends SayOptions {
  id: string;
  when: (c: BeatCtx) => boolean;
  say: string | string[];
  /** Said again each time it comes due (the lines in turn), not once: so many times at most, if given. */
  often?: boolean;
  times?: number;
}

const near = (f: Fall, r: number) => Math.abs(f.over) < r && Math.abs(f.right) < r;
const siege = (c: BeatCtx) => c.info.siege;
const done = (c: BeatCtx) => siege(c)?.done ?? 0;

/** Finding the range with a flat gun, against a target's foot. */
const RANGING: Beat[] = [
  { id: "wide-left", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "longGun" && c.fall.right < -5, say: ["Left of it. Come right.", "Left still. Right a little.", "Wide on the left."] },
  { id: "wide-right", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "longGun" && c.fall.right > 5, say: ["Right of it. Come left.", "Too far right.", "Wide on the right."] },
  { id: "short", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "longGun" && c.fall.over < -7, say: ["Short. Lift her a touch.", "Grass again. A hair higher.", "Short still. Up a little."] },
  { id: "over", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "longGun" && c.fall.over > 7, say: ["Over the top. Bring her down.", "Long. Down a hair.", "That one is still travelling. Lower."] },
];

const MORTAR: Beat[] = [
  { id: "m-short", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "mortar" && c.fall.over < -9, say: ["Short. Hold the charge longer.", "Short again. More powder.", "Not far enough. Hold it down longer."] },
  { id: "m-over", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "mortar" && c.fall.over > 9, say: ["Over. Let go a little sooner.", "Too much powder.", "Long. A shorter hold."] },
  { id: "m-left", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "mortar" && c.fall.right < -7 && Math.abs(c.fall.over) <= 9, say: ["Good distance. Come right.", "Right a little more."] },
  { id: "m-right", often: true, prio: 1, again: 1500, when: (c) => !!c.fall && c.fall.weapon === "mortar" && c.fall.right > 7 && Math.abs(c.fall.over) <= 9, say: ["Good distance. Come left.", "Left a little more."] },
];

export const BEATS: Record<string, Beat[]> = {
  daily: [
    // One of these each day, in turn.
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: ["One castle, captain, and nobody counting but the whole valley.", "Fewest shots wins. It is our powder, so I would be obliged.", "Everybody in the valley gets this one today. Let us not be last.", "The same castle for everyone, and the same wind. No excuses.", "A short day's work, if you aim it right."] },
    { id: "yard", when: (c) => !!c.fall && c.fall.weapon === "mortar" && near(c.fall, 7), prio: 2, tone: "good", say: "That is the place. Same again." },
    ...RANGING,
    ...MORTAR,
    { id: "one", when: (c) => done(c) === 1 && (siege(c)?.need ?? 1) > 1, prio: 2, tone: "good", say: "There is one." },
    { id: "last", when: (c) => (siege(c)?.need ?? 1) > 1 && done(c) === (siege(c)?.need ?? 1) - 1, prio: 2, tone: "good", say: "One left. Take your time over it." },
  ],
  toll: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Morning, captain. Two towers still standing. Hit them low and they will not be." },
    { id: "toll-high", often: true, prio: 1, again: 6000, when: (c) => !!c.fall && near(c.fall, 6) && c.fall.y > 5.5 && done(c) === 0, say: ["You have had his hat off. Go for the boots.", "Good line. Lower: it is the foot that holds it up."] },
    { id: "toll-wall", prio: 1, when: (c) => !!c.fall && Math.abs(c.fall.right) > 5 && Math.abs(c.fall.right) < 14 && Math.abs(c.fall.over) < 7, say: "That is only wall. The towers are the round ones." },
    { id: "one", when: (c) => done(c) === 1, prio: 3, tone: "good", say: "And down she comes. Now the other." },
    ...RANGING,
    { id: "slow", when: (c) => c.idle > 16 && c.shots === 0, prio: 0, say: "In your own time, captain. The toll goes up at noon." },
    { id: "zoom", when: (c) => c.shots >= 2 && done(c) === 0, prio: 1, say: "{zoom} brings it closer." },
  ],
  ford: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Here they come. Chain shot for a crowd, the swivel once they are close." },
    { id: "lead", when: (c) => c.t > 12 && c.shots > 0, prio: 1, say: "Shoot where they will be, not where they are." },
    { id: "tricks", when: (c) => c.t > 32, prio: 1, say: "Three men with one ball, one off the bounce, a wall on their heads. I call those tricks." },
    { id: "road", when: (c) => c.t > 48, prio: 2, say: "A dozen on the centre road. Catch them on the bridge." },
    { id: "two", when: (c) => c.t > 72, prio: 2, say: "Both flanks at once. Somebody over there can count." },
    { id: "ladder", when: (c) => c.t > 98, prio: 2, say: "They have brought a ladder. Shoot the men carrying it." },
    { id: "bell", when: (c) => !!siege(c) && siege(c)!.need - done(c) <= 30 && siege(c)!.need - done(c) > 0, prio: 2, say: "Half a minute to the bell." },
  ],
  powder: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "You cannot see the magazine from here. The mortar does not care." },
    { id: "yard", when: (c) => !!c.fall && c.fall.weapon === "mortar" && near(c.fall, 9), prio: 2, tone: "good", say: "In the yard! Same again." },
    ...MORTAR,
    { id: "wrong", when: (c) => c.gun === "longGun" && c.shots > 1 && done(c) === 0, prio: 1, say: "The long gun will never clear that wall. Try the mortar." },
  ],
  gate: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Two companies at the bridge. Break that gate and they will go through it." },
    { id: "sally", when: (c) => c.t > 52 && !c.info.gateOpen[c.foe], prio: 2, say: "She is coming out to meet them. Mind our own men." },
    { id: "send", when: (c) => c.info.gateOpen[c.foe] && c.info.order === 1, prio: 3, ms: 7000, say: "The gate is open! {Table}, then Charge." },
    { id: "nag", often: true, times: 3, again: 21000, when: (c) => c.info.gateOpen[c.foe] && c.info.order === 1 && c.since("send") > 13, prio: 2, say: ["They are still waiting for the word. {Table}, then Charge.", "An open gate, and nobody going through it.", "The men are asking whether you have changed your mind."] },
  ],
  brothers: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Four guns over there, one brother to each. Watch for the flash, then answer it." },
    { id: "volley", when: (c) => c.info.canMark.length > 0 && c.t > 6, prio: 2, say: "Good ground, that. Press {volley} and every gun we have fires where it fell." },
    { id: "one", when: (c) => done(c) === 1, prio: 2, tone: "good", say: "One brother quiet. Three to go." },
    { id: "two", when: (c) => done(c) === 2, prio: 2, tone: "good", say: "Two. They will be blaming each other by now." },
    { id: "three", when: (c) => done(c) === 3, prio: 2, tone: "good", say: "Three. One left, and he is frightened." },
    { id: "pit", when: (c) => c.t > 40 && done(c) < 4, prio: 1, say: "One of them is down in a pit behind the wall. That is mortar work." },
  ],
  winter: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Nothing in this yard but snow, captain. Press {build} and put up a second barracks." },
    { id: "gold", when: (c) => c.t > 40, prio: 1, say: "Every man of theirs you knock down is gold in the chest." },
    { id: "wave", when: (c) => c.t > 70 && c.info.order === 0, prio: 1, say: "A company leaves by the gate every half minute. The war table tells them where to go." },
    { id: "foundry", when: (c) => c.t > 150, prio: 1, say: "A foundry makes a good gun better. So does a second mortar." },
  ],
  quoin: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Look at the foot of that keep. Hold {eye} and you will see what is carrying the weight." },
    { id: "gate", when: (c) => c.t > 14 && !c.info.gateOpen[c.foe], prio: 1, say: "Open the gate first. You can see the keep's boots through it." },
    { id: "powder", when: (c) => c.t > 30, prio: 1, say: "Powder is counted from here on. The dots over a gun are the shots left in her box." },
    { id: "masons", when: (c) => c.t > 75, prio: 1, say: "His masons are at it already. Hit the same side again before they finish." },
    { id: "half", when: (c) => c.keepHolds < 0.6, prio: 2, tone: "good", say: "She is leaning on what is left. Same side, captain." },
    { id: "most", when: (c) => c.keepHolds < 0.3, prio: 3, tone: "good", say: "She is going. One more!" },
  ],
  // A skirmish, by who holds the other castle, and a match against a friend.
  squire: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "A squire has the other castle. Go easy on him, captain. Not very easy." },
    { id: "barracks", when: (c) => c.t > 26 && c.info.gold[c.me] >= 220, prio: 1, say: "Press {build}. A second barracks now is worth more than anything later." },
  ],
  knight: [{ id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "A knight has the other castle. He corrects every shot, so do not sit still." }],
  warlord: [{ id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "That is a warlord's banner. Quick, sharp and rude. Keep the masons paid." }],
  friend: [{ id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Somebody you know has the other castle. No mercy, captain." }],
  keepfall: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "That is him. Everything we have learned, captain, and all at once." },
    { id: "first", when: (c) => c.t > 20, prio: 1, say: "He shells first and asks nothing. Get the masons paid." },
    { id: "dawn", when: (c) => c.t > 470, prio: 2, say: "First light. Let us have this finished by breakfast." },
  ],
};

/** What a player presses, in the sergeant's mouth: the keys of a keyboard, or the buttons a phone shows. */
const PRESS: Record<string, [string, string]> = {
  "{zoom}": ["The right mouse button", "The glass"],
  "{Table}": ["Tab for the war table", "Open the war table"],
  "{volley}": ["F", "Volley"],
  "{build}": ["B", "Build"],
  "{eye}": ["C", "the eye"],
};
export function pressWords(text: string, touch: boolean): string {
  return text.replace(/\{\w+\}/g, (k) => PRESS[k]?.[touch ? 1 : 0] ?? k);
}

/** The game's own notes a siege's beats already say better (how each begins). */
const MUTED: Record<string, readonly string[]> = {
  gate: ["Their gate is open."],
  brothers: ["That is their "],
  daily: ["That is their "],
};
export const muted = (id: string | null, text: string): boolean => !!id && !!MUTED[id.split(":")[0]]?.some((m) => text.startsWith(m));

/** The sergeant's place in a siege: what he has said, and what is due now. */
export class Beats {
  private said = new Map<string, number>();
  private turn = new Map<string, number>();
  private list: Beat[] = [];

  start(id: string | null) {
    const [name, day] = (id ?? "").split(":");
    this.list = BEATS[name] ?? [];
    this.said.clear();
    this.turn.clear();
    // Another good morning each day.
    const hello = this.list.find((b) => b.id === "hello")?.say;
    if (day && Array.isArray(hello)) this.turn.set("hello", Number(day) % hello.length || 0);
  }

  /** The beats that have come due, each marked as said. */
  due(c: Omit<BeatCtx, "since">): Array<{ text: string; o: SayOptions }> {
    const ctx: BeatCtx = { ...c, since: (id) => (this.said.has(id) ? c.t - this.said.get(id)! : -1) };
    const out: Array<{ text: string; o: SayOptions }> = [];
    for (const b of this.list) {
      if (!b.often && this.said.has(b.id)) continue;
      if (b.often && this.said.has(b.id) && (c.t - this.said.get(b.id)!) * 1000 < (b.again ?? 0)) continue;
      if (!b.when(ctx)) continue;
      const k = this.turn.get(b.id) ?? 0;
      if (b.times !== undefined && k >= b.times) continue;
      this.turn.set(b.id, k + 1);
      this.said.set(b.id, c.t);
      // The lines in turn, and then round again without the first (it was for the first time).
      const L = typeof b.say === "string" ? [b.say] : b.say;
      const text = L[k < L.length ? k : L.length === 1 ? 0 : 1 + ((k - 1) % (L.length - 1))];
      out.push({ text, o: { prio: b.prio, tone: b.tone, ms: b.ms, key: b.often ? `${b.id}:${k}` : b.id, again: b.often ? 0 : undefined } });
      // One call a shot is enough.
      if (c.fall) break;
    }
    return out;
  }
}
