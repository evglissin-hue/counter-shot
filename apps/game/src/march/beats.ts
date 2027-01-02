// What Sergeant Tallow says in each siege, as data: a line and when it is due.
// He teaches the one new thing, calls your shots while you find the range, and
// otherwise keeps quiet. Pure: the page hands him what it knows a few times a
// second (BeatCtx) and says what comes back. Nothing here feeds the match.

import type { MatchInfo } from "../protocol";
import { POWDER, type WeaponKind } from "@keepfall/content";
import type { SayOptions } from "./voice";

/** Where a shot of yours came down, against the thing you were after. */
export interface Fall {
  weapon: WeaponKind;
  /** Metres past the target (short: negative) and to its right, seen from the gun, and its height. (NaN where there is nothing in particular you were after: a skirmish.) */
  over: number;
  right: number;
  y: number;
  /** December 28: how far the wind carried a flat gun's shot to the right on its way there (m; to the left: negative). */
  blown?: number;
  /** How many shots have come down. */
  n: number;
  /** Phase 5: how the stone was going when a trebuchet's sling was let go (degrees above the level); NaN: nobody did. */
  let?: number;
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
  /** 3.7: balls of yours that have skipped off the ground so far. */
  skipped: number;
  /** The captain buys by hand (else the sergeant spends the gold: purse.ts). */
  hand: boolean;
  /** He has been told about the wind often enough (hints.ts, "streamer"). */
  windKnown?: boolean;
  /**
   * Phase 5, where great stones are counted: how many lie beside your engine, how many of theirs have come to you, and what
   * was fetched since the last look (once): one of theirs for you, one of yours for them, one the stream keeps, one dug up.
   */
  heap?: { mine: number; gave: number; just: "ours" | "theirs" | "stream" | "dug" | null };
  /** Phase 5, in a duel: seconds to the bell, and the floors left under each banner (yours, theirs). */
  bell?: { left: number; mine: number; theirs: number };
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
/** Is a powder mill at work over there (more powder coming in than the keep's cellar makes)? */
const herMill = (c: BeatCtx) => !c.info.powder || c.info.powder[c.foe].rate > POWDER.cellar + 0.05;
const done = (c: BeatCtx) => siege(c)?.done ?? 0;
/** Is this tower of theirs down (1 to 4: front left, front right, back left, back right, as they see them)? */
const down = (c: BeatCtx, tower: number) => c.info.structures?.[c.foe * 5 + tower]?.state === 3;

/** The wind on a flat gun, and what the streamer and the arms of the sight are for: said when the wind had the ball, until he knows it. */
const blown = (c: BeatCtx) => (c.windKnown ? 0 : c.fall?.blown ?? 0);
const WIND: Beat[] = [
  { id: "blown", often: true, times: 3, prio: 2, again: 22000, ms: 6500, when: (c) => Math.abs(blown(c)) > 2, say: ["The wind had that one, captain. The streamer over your sight says which way it blows. Lay into it.", "Blown again. For every five of wind, one arm of the mark you are using.", "Still the wind. Lay into it, or wait for it to draw breath."] },
];

/** Finding the range with a flat gun, against a target's foot. */
const RANGING: Beat[] = [
  // (When it was the wind that put it wide, that is what he says.)
  ...WIND.map((b) => ({ ...b, again: 12000, when: (c: BeatCtx) => Math.abs(blown(c)) > 1.2 && Math.abs(c.fall!.right) > 2.5 && c.fall!.right * blown(c) > 0 })),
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

/** Phase 5: a trebuchet: first the moment, which is the harder half, then the weight. */
const slung = (c: BeatCtx) => (c.fall && c.fall.weapon === "trebuchet" ? c.fall : null);
const TREB: Beat[] = [
  { id: "t-none", often: true, times: 3, prio: 2, again: 4000, when: (c) => !!slung(c) && Number.isNaN(slung(c)!.let), say: ["Nobody let go of the sling. Press again while the arm is coming over.", "It slipped off by itself. The second press is yours, captain."] },
  { id: "t-soon", often: true, prio: 1, again: 1500, when: (c) => (slung(c)?.let ?? 0) > 62, say: ["Too soon. That went up, not out.", "Up, and nearly down on our own heads. Wait for the green.", "Early. Let it come over the top."] },
  { id: "t-late", often: true, prio: 1, again: 1500, when: (c) => !!slung(c) && slung(c)!.let! < 22 && slung(c)!.over < -6, say: ["Late. That went in flat and short.", "You held on to that one."] },
  { id: "t-short", often: true, prio: 1, again: 1500, when: (c) => !!slung(c) && slung(c)!.let! >= 22 && slung(c)!.let! <= 62 && slung(c)!.over < -7, say: ["Well slung, and short. More in the box.", "Short. Another ton of stones."] },
  { id: "t-over", often: true, prio: 1, again: 1500, when: (c) => !!slung(c) && slung(c)!.over > 7, say: ["Over the top. Less in the box.", "Long. Take a few out."] },
  { id: "t-left", often: true, prio: 1, again: 1500, when: (c) => !!slung(c) && slung(c)!.right < -5 && Math.abs(slung(c)!.over) <= 7, say: ["Good distance. Lever her right.", "A hand to the right."] },
  { id: "t-right", often: true, prio: 1, again: 1500, when: (c) => !!slung(c) && slung(c)!.right > 5 && Math.abs(slung(c)!.over) <= 7, say: ["Good distance. Lever her left.", "A hand to the left."] },
];

export const BEATS: Record<string, Beat[]> = {
  // The gunners' duel: a word at the start, and the bell.
  duel: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6000, say: ["Four guns each, five minutes, and nobody to mend anything. First banner down has lost.", "No gold, no masons, nobody to send. I have not been this happy in years.", "Five minutes to the bell, captain. Whatever comes down stays down."] },
    ...WIND,
    { id: "d-engine", when: (c) => c.t > 26 && c.shots >= 3 && !!c.fall && c.fall.weapon !== "trebuchet", prio: 0, say: "The engine is loaded, captain. One good stone of hers is a whole floor." },
    { id: "d-minute", when: (c) => !!c.bell && c.bell.left <= 60, prio: 2, say: "A minute to the bell." },
    { id: "d-ahead", when: (c) => !!c.bell && c.bell.left <= 40 && c.bell.mine > c.bell.theirs, prio: 1, tone: "good", say: "Ours is the taller. Keep it that way for half a minute." },
    { id: "d-behind", when: (c) => !!c.bell && c.bell.left <= 40 && c.bell.mine < c.bell.theirs, prio: 1, say: "Theirs is the taller, captain. Anything that takes a floor, and soon." },
    { id: "d-level", when: (c) => !!c.bell && c.bell.left <= 40 && c.bell.mine === c.bell.theirs, prio: 1, say: "Floor for floor. It goes to whoever has knocked off more stone." },
    { id: "d-last", when: (c) => !!c.bell && c.bell.left <= 11, prio: 2, say: "Ten seconds. Anything that is loaded!" },
  ],
  // The lean year: no powder, and grandmother's engines.
  patience: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "Hold fire and we fill the box. The heavier it is, the farther she throws." },
    { id: "t-line", when: (c) => c.t > 8.5 && c.shots === 0, prio: 2, ms: 6500, say: "The line across the grass is where that weight throws. Put it on a tower, and let go." },
    { id: "t-press", when: (c) => c.t > 16 && c.shots === 0, prio: 1, say: "Then watch the stone. Press again as it comes up over, and she lets it go." },
    { id: "one", when: (c) => done(c) === 1, prio: 3, tone: "good", say: "My grandmother did that for a living, captain. The other one, if you please." },
    { id: "t-wait", when: (c) => c.shots === 1 && c.idle > 6, prio: 0, say: "They are winding her down again. It takes as long as it takes." },
    ...TREB,
  ],
  bucket: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "Hold to wind it, let go to loose. The farther back it goes, the farther they fly." },
    { id: "b-lead", when: (c) => c.t > 12, prio: 1, say: "They are three seconds in the air. Throw at where the men will be by then." },
    { id: "b-wall", when: (c) => c.t > 32, prio: 1, say: "Catch them on the bridges, captain. Under the wall a bucket cannot reach them." },
    { id: "b-ladder", when: (c) => c.t > 46, prio: 2, say: "One of Master Rung's best, coming up the middle. Never mind the ladder. Mind who is carrying it." },
    { id: "b-two", when: (c) => c.t > 68, prio: 2, say: "Both flanks now. There is a bucket on each tower, so you need not choose." },
    { id: "b-many", when: (c) => c.t > 94, prio: 2, say: "All the rest of them, up the middle, shoulder to shoulder. I could not have asked them nicer." },
    { id: "bell", when: (c) => !!siege(c) && siege(c)!.need - done(c) <= 30 && siege(c)!.need - done(c) > 0, prio: 2, say: "Half a minute to the bell." },
  ],
  stones: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "She has eight good stones and we have three. What lands on our grass is ours, captain." },
    { id: "s-first", when: (c) => c.t > 10 && c.shots === 0, prio: 1, say: "Her engine is down by the stream, and her keep is behind it. Either would do." },
    { id: "s-ours", when: (c) => c.heap?.just === "ours", often: true, times: 4, prio: 2, tone: "good", say: ["That one is ours now. Very good of her.", "Another for the heap. She is too kind.", "Roll it over here, lads. Same address.", "We shall run out of places to put them."] },
    { id: "s-last", when: (c) => c.heap?.mine === 0, prio: 2, say: "That was the last of them. Now we wait for the post." },
    { id: "s-stream", when: (c) => c.heap?.just === "stream", prio: 1, say: "In the stream. Nobody is going in after that." },
    { id: "s-dug", when: (c) => c.heap?.just === "dug", prio: 1, say: "They have dug one up out of the field. It is not her best work, but it will fly." },
    { id: "one", when: (c) => siege(c)?.honours[0] === 1, prio: 2, tone: "good", say: "Her engine is on its side! Half a minute before they have it up again." },
    ...TREB.filter((b) => b.id !== "t-none"),
  ],
  // The two roads round the castles.
  pay: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "There is the first of them, captain, with a lantern on it. That is thoughtful." },
    { id: "p-lead", when: (c) => c.t > 9, prio: 1, ms: 7000, say: "Aim at the oxen and the ball will find the cart. They walk out of the way by themselves." },
    { id: "p-miss", when: (c) => c.shots >= 2 && done(c) === 0 && !!c.fall, prio: 1, say: ["Behind it. It has gone on while the ball was in the air. More to the front of it."] },
    { id: "p-wait", when: (c) => c.shots >= 4 && done(c) === 0, prio: 1, say: "Or lay on a stretch of road and wait. It will come to you. They always do." },
    { id: "p-one", when: (c) => done(c) === 1 && c.t > 1, prio: 2, tone: "good", say: "One. The oxen know the way home, bless them." },
    { id: "p-home", when: (c) => c.info.road?.home[c.foe] === 1, prio: 2, say: "That one got home. He can have one more. Not two." },
    { id: "p-two", when: (c) => done(c) === 2, prio: 2, tone: "good", say: "Two. One more, and nobody over there is paid until Easter." },
    { id: "p-last", when: (c) => c.info.road?.home[c.foe] === 2, prio: 3, tone: "bad", say: "Two of them home. We need every one that is left, captain." },
  ],
  seat: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "Mind the edge. That is her road over there, and those are her people, coming to complain." },
    { id: "h-road", when: (c) => c.t > 10, prio: 1, ms: 6500, say: "Two abreast, and straight at us. Get them on the road, captain. On the hill it is pikes." },
    { id: "h-pay", when: (c) => c.t > 22, prio: 1, say: "And that is her pay, down on the left of it. You can not see that from the castle half so well." },
    { id: "h-ours", when: (c) => c.t > 40, prio: 1, tone: "good", say: "More of ours are on the road behind us. Whoever is missing up here, they will make up." },
    { id: "h-low", when: (c) => c.t > 58, prio: 1, say: "Under the crest she will not point low enough. That part of it is the lads' affair." },
    { id: "h-many", when: (c) => c.t > 104, prio: 2, say: "Two dozen, one lot behind the other. She is quite upset." },
    { id: "bell", when: (c) => !!siege(c) && siege(c)!.need - done(c) <= 30 && siege(c)!.need - done(c) > 0, prio: 2, say: "Half a minute to the bell." },
  ],
  // The tall year: a castle that burns, and one that has to be hit twice.
  logs: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "Every stick of it is timber, captain, keep and all. She is loaded hot." },
    { id: "l-wind", when: (c) => c.t > 9 && c.shots === 0, prio: 1, say: "Put it in low, on the side the wind comes from. After that it climbs by itself." },
    { id: "l-wait", when: (c) => c.shots >= 3 && c.idle > 7, prio: 1, say: "Let it work. You would not poke a stew." },
    { id: "l-sag", when: (c) => c.keepHolds < 0.7, prio: 2, tone: "good", say: "Hear that? That was something the rest of it was standing on." },
    { id: "l-spare", when: (c) => c.t > 60, prio: 0, say: "His towers are the same stuff, if you have the iron to spare." },
    ...RANGING,
  ],
  cairn: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "What a ball strikes comes out, and what is beside it cracks. So the next one goes beside the first, captain." },
    { id: "k-low", often: true, times: 3, prio: 1, again: 7000, when: (c) => !!c.fall && near(c.fall, 6) && c.fall.y > 6 && done(c) === 0, say: ["Lower. Take one out from under and the rest will come and look.", "You are only dusting the top of it."] },
    { id: "k-engine", when: (c) => c.t > 24 && c.gun !== "trebuchet", prio: 0, say: "The great engine is loaded too. She throws them back their own size." },
    { id: "one", when: (c) => done(c) === 1, prio: 3, tone: "good", say: "I felt that one in my teeth. The next, if you please." },
    ...RANGING,
    ...TREB,
  ],
  // (What the giants are about he says as it happens: tallWatch.ts.)
  knock: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "It is very quiet over there, captain. I do not care for it." },
    { id: "g-lead", when: (c) => c.t > 15 && c.shots === 0, prio: 1, ms: 6500, say: "He is slow, but they are long steps. Lay on where the shin is going to be." },
    { id: "g-pair", when: (c) => c.t > 32 && done(c) === 0, prio: 1, say: "Two guns, captain. One to put him on his knee, and the other while he is there." },
    { id: "one", when: (c) => done(c) === 1, prio: 2, tone: "good", say: "That is one of them sitting down for good. I am told they come in pairs." },
  ],
  boulder: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Mind your hat up there, captain. He does not always notice branches." },
    { id: "g-throw", when: (c) => c.t > 18 && c.shots === 0, prio: 1, ms: 6500, say: "Hold on until he has it over his head, and then let go. He likes to be sure you mean it." },
    { id: "g-near", when: (c) => c.t > 50 && done(c) === 0, prio: 1, say: "He walks while you think about it, and the nearer he is, the harder it lands." },
    { id: "one", when: (c) => done(c) === 1, prio: 2, tone: "good", say: "A tower, by hand! Our masons have asked me not to tell theirs." },
  ],
  tall: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6500, say: "All of them at once. It is the same job as ever, captain, only some of it is taller." },
    { id: "g-swivel", when: (c) => c.t > 42, prio: 1, say: "The small ones you may leave to the chain shot. Keep the long gun for the tall ones." },
    { id: "g-after", when: (c) => c.t > 150, prio: 1, say: "Let ours go first, and send the lads in after him. He is better than a gate." },
    { id: "g-keep", when: (c) => c.keepHolds < 0.6, prio: 2, tone: "good", say: "His keep is feeling its age. One good stone in the same place." },
  ],
  // The slack year: rope and spring. (What the rope itself is about he says as it happens: ropeWatch.ts.)
  teeth: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6000, say: "He has left his engine out on the grass for us, captain. Let fly at it, and hold on." },
    { id: "r-aim", when: (c) => c.t > 10 && c.shots === 0, prio: 1, say: "She is pointing the right way already. I saw to that." },
    { id: "r-loose", when: (c) => done(c) === 1 && !down(c, 1), prio: 2, ms: 6500, say: "The tower behind it is loose as well: somebody has been at its boots. Put one in high up, and hold." },
    { id: "r-tower", when: (c) => down(c, 1), prio: 2, tone: "good", say: "Gun and all. I do not think he meant us to have the tower." },
    { id: "r-wall", when: (c) => done(c) === 2, prio: 1, say: "The ones along the wall are smaller. So was the barrel you practised on, I hope." },
    { id: "r-gate", when: (c) => done(c) === 3 && !c.info.gateOpen[c.foe], prio: 0, say: "If there is a rope to spare, captain, I have always wanted a gate of my own." },
    { id: "last", when: (c) => done(c) === 4, prio: 2, tone: "good", say: "One left. He will be smiling with his mouth shut after this." },
  ],
  // (And what the tall ones are about: tallWatch.ts.)
  boys: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, ms: 6000, say: "Springald up here, harpoon down on the grass. Whichever you are not at, the lads will see to." },
    { id: "b-foot", when: (c) => c.t > 15 && done(c) === 0, prio: 1, say: "Through the foot, while it is flat on the ground. Anything else he takes for a gnat." },
    { id: "b-rope", when: (c) => c.t > 27 && done(c) === 0, prio: 1, say: "Once he is nailed he stands still for a breath or two. That is the time for the rope." },
    { id: "b-friends", when: (c) => c.t > 63, prio: 2, say: "That one has brought his friends, and they will go for the rope. See to them first, captain." },
    { id: "b-two", when: (c) => c.t > 127, prio: 2, say: "Two of them at once. Nail the one, and fetch the other." },
    { id: "last", when: (c) => done(c) === 3, prio: 2, tone: "good", say: "One left. I do not think anybody has told him about the other three." },
  ],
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
    { id: "toll-marks", when: (c) => c.t > 7 && c.shots === 0, prio: 1, say: "The cross is a hundred metres, the mark under it a hundred and twenty-five. His towers lie between." },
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
    { id: "far", when: (c) => c.t > 8 && c.shots === 0, prio: 1, say: "I make it a hundred and fifty metres to his magazine. The distances are on the arc." },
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
    ...WIND,
  ],
  winter: [
    { id: "hello", when: (c) => c.t > 0.6 && !c.hand, prio: 2, say: "Nothing in this yard but snow, captain. The gold goes on men first, unless you say guns or walls." },
    { id: "hello-hand", when: (c) => c.t > 0.6 && c.hand, prio: 2, say: "Nothing in this yard but snow, captain. Press {build} and put up a second barracks." },
    { id: "gold", when: (c) => c.t > 40, prio: 1, say: "Every man of theirs you knock down is gold in the chest." },
    { id: "wave", when: (c) => c.t > 70 && c.info.order === 0, prio: 1, say: "A company leaves by the gate every half minute. The war table tells them where to go." },
    { id: "foundry", when: (c) => c.t > 150 && c.hand, prio: 1, say: "A foundry makes a good gun better. So does a second mortar." },
    { id: "guns", when: (c) => c.t > 150 && !c.hand, prio: 1, say: "Better guns would shorten this, captain. Say so, and the gold goes there." },
    ...WIND,
  ],
  quoin: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Look at the foot of that keep. Hold {eye} and you will see what is carrying the weight." },
    { id: "gate", when: (c) => c.t > 14 && !c.info.gateOpen[c.foe], prio: 1, say: "Open the gate first. You can see the keep's boots through it." },
    { id: "powder", when: (c) => c.t > 30, prio: 1, say: "Powder is counted from here on. The dots over a gun are the shots left in her box." },
    { id: "masons", when: (c) => c.t > 75, prio: 1, say: "His masons are at it already. Hit the same side again before they finish." },
    { id: "half", when: (c) => c.keepHolds < 0.6, prio: 2, tone: "good", say: "She is leaning on what is left. Same side, captain." },
    { id: "most", when: (c) => c.keepHolds < 0.3, prio: 3, tone: "good", say: "She is going. One more!" },
    ...WIND,
  ],
  // The dry year: fire, and ground hard enough to skip a ball along.
  timber: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "All that brown along the top of his wall is oak, captain, and dry as a sermon. She is loaded hot." },
    { id: "wind", when: (c) => c.t > 11 && done(c) === 0, prio: 1, say: "Light it where the wind comes from. The wind is working for nothing today." },
    { id: "low", often: true, prio: 1, again: 6000, when: (c) => !!c.fall && near(c.fall, 6) && c.fall.y < 6.4 && done(c) === 0, say: ["That was stone. Stone does not burn. The wood starts higher up.", "Up a little. It is the boards you want."] },
    ...RANGING,
    { id: "buckets", when: (c) => c.t > 26 && done(c) > 2 && done(c) < (siege(c)?.need ?? 0) / 2, prio: 2, say: "He has sent for buckets. Give them two fires to run between." },
    { id: "half", when: (c) => done(c) >= (siege(c)?.need ?? 1e9) / 2, prio: 2, tone: "good", say: "Half of it gone. Listen to those joints." },
    { id: "last", when: (c) => done(c) >= (siege(c)?.need ?? 1e9) - 6, prio: 2, tone: "good", say: "A few sticks more and he can call it a stone wall." },
  ],
  ninepins: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Two abreast and all in step, heaven help them. Lay her low, captain, and aim short." },
    { id: "short", when: (c) => c.t > 13 && c.shots > 0 && c.skipped === 0, prio: 2, say: "Lower. Hit the road in front of them and let it come up off the ground." },
    { id: "skipped", when: (c) => c.skipped > 0 && c.t > 4, prio: 2, tone: "good", say: "There she goes, like a stone across a pond. The whole file will do for one ball." },
    { id: "six", when: (c) => c.t > 38, prio: 1, say: "Six with one ball. I have seen it done once, by a man who was aiming at a cow." },
    { id: "swivel", when: (c) => c.t > 56, prio: 1, say: "Whatever gets past the ball is the swivel's business." },
    { id: "half", when: (c) => done(c) >= (siege(c)?.need ?? 1e9) / 2, prio: 2, tone: "good", say: "Half of them down, and he is still calling the step." },
    { id: "last", when: (c) => done(c) >= (siege(c)?.need ?? 1e9) - 10, prio: 2, tone: "good", say: "Ten more. One good roll." },
  ],
  chandler: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Seven sheds of candles, captain. Tallow, most of it. That is my own family over there. Aim well." },
    { id: "yard", when: (c) => !!c.fall && c.fall.weapon === "mortar" && near(c.fall, 7), prio: 2, tone: "good", say: "In among the candles. Somewhere else next time: that one will look after itself." },
    ...MORTAR,
    { id: "wait", when: (c) => c.shots >= 4 && done(c) < 20, prio: 1, say: "Let it take hold. Shells cost money, captain. Fire is free." },
    { id: "pitch", when: (c) => c.t > 9 && c.shots === 0, prio: 1, say: "She is loaded with pitch. It breaks nothing and it lights everything." },
    { id: "wind", when: (c) => c.t > 34, prio: 1, say: "It goes the way the wind goes. Light the near side of it." },
    { id: "half", when: (c) => done(c) >= (siege(c)?.need ?? 1e9) / 2, prio: 2, tone: "good", say: "Half the yard. I can smell the lavender ones from here." },
    { id: "last", when: (c) => done(c) >= (siege(c)?.need ?? 1e9) - 10, prio: 2, tone: "good", say: "Nearly all of it. Somebody over there is going to have a dark winter." },
  ],
  meadow: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "There goes our first company, captain, straight up the middle. She can count their buttons from there." },
    { id: "lay", when: (c) => c.t > 9 && c.shots === 0, prio: 2, say: "She is loaded with smoke. Lay it on the road before her gate, and let them walk into it." },
    { id: "wind", when: (c) => c.t > 22, prio: 1, say: "It goes where the wind goes. A little to windward, captain." },
    { id: "again", when: (c) => c.shots >= 1 && c.t > 56, prio: 1, say: "Half a minute is all you get from one. Have the next in the air before it thins." },
    { id: "lost", when: (c) => c.info.fallen[c.me] >= 11 && c.info.attackers[c.foe] === 0, prio: 2, tone: "bad", say: "That was a whole company. Sooner, and nearer the wall: she sees over the top of it from up there." },
    { id: "through", when: (c) => c.info.attackers[c.foe] >= 2, prio: 3, tone: "good", say: "They are in the yard! Keep it thick behind them." },
    { id: "nearly", when: (c) => c.info.stormHold > 0 && c.info.storm[c.foe] / c.info.stormHold > 0.5, prio: 2, tone: "good", say: "Hold on to it, lads. She is looking for her spectacles." },
  ],
  ember: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Dame Ember, captain. If it comes over the wall glowing, it is hers." },
    { id: "water", when: (c) => c.t > 15, prio: 2, say: "Look after the masons. When they are not building they carry water." },
    { id: "ours", when: (c) => c.t > 34, prio: 1, say: "Our furnace is as hot as hers. {round} changes what a gun is loaded with." },
    { id: "mill", when: (c) => c.t > 62 && herMill(c), prio: 1, say: "Her fire shells come out of that powder mill, captain. No mill, no fire shells." },
    { id: "millgone", when: (c) => c.t > 20 && !herMill(c), prio: 2, tone: "good", say: "There goes her mill. She will have to throw iron now, like honest people." },
    { id: "rain", when: (c) => c.info.tick >= 462 * 60, prio: 2, say: "Rain! She will not like that. Nothing catches in the wet." },
  ],
  // A skirmish, by who holds the other castle, and a match against a friend.
  squire: [
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "A squire has the other castle. Go easy on him, captain. Not very easy." },
    { id: "barracks", when: (c) => c.t > 26 && c.hand && c.info.gold[c.me] >= 220, prio: 1, say: "Press {build}. A second barracks now is worth more than anything later." },
    { id: "purse", when: (c) => c.t > 12 && !c.hand, prio: 1, say: "I am putting the gold into men. Say guns, or walls, and it goes there." },
    ...WIND,
  ],
  knight: [{ id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "A knight has the other castle. He corrects every shot, so do not sit still." }, ...WIND],
  warlord: [{ id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "That is a warlord's banner. Quick, sharp and rude." }, ...WIND],
  friend: [{ id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "Somebody you know has the other castle. No mercy, captain." }, ...WIND],
  keepfall: [
    ...WIND,
    { id: "hello", when: (c) => c.t > 0.6, prio: 2, say: "That is him. Everything we have learned, captain, and all at once." },
    { id: "first", when: (c) => c.t > 20, prio: 1, say: "He shells first and asks nothing. Mind the walls." },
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
  "{round}": ["R", "A tap on the gun"],
};
export function pressWords(text: string, touch: boolean): string {
  return text.replace(/\{\w+\}/g, (k) => PRESS[k]?.[touch ? 1 : 0] ?? k);
}

/** The game's own notes a siege's beats already say better (how each begins). */
const MUTED: Record<string, readonly string[]> = {
  gate: ["Their gate is open."],
  brothers: ["That is their "],
  daily: ["That is their "],
  chandler: ["That was their "],
  ember: ["That was their powder mill."],
  stones: ["That is their "],
  teeth: ["That is their "],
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
