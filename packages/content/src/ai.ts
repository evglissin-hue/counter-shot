// The AI castle (phase 2 M5), as data: how quick, how accurate and how
// thrifty each difficulty is, and the build plan each one follows. The AI
// itself (@keepfall/ai) reads the match and sends the same inputs a player
// does; nothing here gives it powers a player lacks.
// Starting numbers for tuning: everything here is data.

import type { BuildingKind } from "./buildings";
import type { MixName } from "./army";
import type { RouteName } from "./map";
import type { RepairKind } from "./siege";
import type { UpgradeKind, WeaponKind } from "./weapons";

export type Difficulty = "squire" | "knight" | "warlord";
export const DIFFICULTIES: Difficulty[] = ["squire", "knight", "warlord"];
/**
 * M6: every AI there is: Versus AI's three difficulties (the menu offers only
 * those), and the tutor, the passive castle of the guided first match that
 * wakes up in stages (TUTOR).
 */
export type AiName = Difficulty | "tutor";

export interface AiLevel {
  name: string;
  /** What it says about itself on the start menu. */
  blurb: string;
  /** Ticks between looks at the field: choosing a target and a gun. */
  think: number;
  /** Ticks from deciding something to doing it (reaction time). */
  react: number;
  /** Ticks after taking a gun before it fires it (getting its eye in). */
  settle: number;
  /**
   * Ticks after a shot lands before the next one leaves (watching, correcting), on top of the reload. December 28: a gun that
   * jumps has to be laid again, by them as by you, so a Knight fires every six seconds or so and no longer as fast as he can
   * load (it was 100, a Squire's 360, a Warlord's 40). With castles that give sooner most battles between two Knights were over
   * in under five minutes the old way; now they take five or six, some nine.
   */
  look: number;
  /**
   * Ticks into the match before its first shot by hand: you get a moment to
   * take your own gun before its shots come in (it takes its gun and lays it
   * meanwhile, so you can watch the barrel turn).
   */
  warmup: number;
  /**
   * Aim. A new target's first shot is off by up to `firstErr` (rad, either
   * way, for flat fire) or `firstErrM` metres plus `firstErrPerM` of the range
   * (lobbed shells); every shot after adds the hand's own noise (`noise`, rad,
   * or `noiseM` m for shells). After each landing it takes `learn` of the
   * miss out of its aim, so the wind and its first error are corrected away
   * over a few shots, as you do with your trail and landing marker.
   */
  firstErr: number;
  firstErrM: number;
  firstErrPerM: number;
  noise: number;
  noiseM: number;
  learn: number;
  /** December 28: how much of the wind it reads and holds a flat gun off for before it fires (0 none of it, 1 all); what is left over it learns from the miss, like the rest. */
  wind: number;
  /** Phase 5: how far off its best moment it lets go of a trebuchet's sling, at the most (rad of the way the stone is going, either side). */
  slip: number;
  /** Share of its looks at the field in which it picks the best target rather than whatever is in front of it. */
  focus: number;
  /** It fires its mortar on enemy minions at its own gate (big events: only on a crowd of at least this many). */
  crowd: number;
  /** It shells the enemy's buildings and masons, not only walls, gate and keep: this share of its shells that nothing else has a claim on. */
  raids: boolean;
  raidShare: number;
  /**
   * After M5: in this share of its looks at the field it goes after the enemy
   * gun that has hit its castle in the last 20 seconds: its chain shot sweeps
   * the crew off a wall or tower, its mortar shells a mortar pit. 0: never.
   * After knocking a gun out it leaves the guns alone for `counterRest` ticks.
   */
  counter: number;
  counterRest: number;
  /** Ticks between looks at its build plan, its barracks, its orders and its repairs. */
  plan: number;
  /** Gold it keeps back for its masons before it builds or buys. */
  reserve: number;
  /** It sets its barracks' mixes and routes from what it sees (else it keeps its plan's). */
  adapts: boolean;
  /**
   * 3.2: what it marks (REGISTER), only where its own shot by hand landed:
   * 0 nothing; 1 the road just short of each bridge on its own side and the
   * ground before its own gate (in its warm-up and quiet looks); 2 also an
   * enemy gun it has hit and the foot of the wall it is breaching.
   */
  marks: 0 | 1 | 2;
  /** 3.2: it orders fire for effect (REGISTER.aiSalvoMen men on a mark, or its wall mark as its waves near it). */
  salvo: boolean;
  /** 3.2: when a bridge is down it sends a wave down that road, so a gang relays it (REGISTER.gang*). */
  gangs: boolean;
  /**
   * Its orders (the Knight and up; the Squire and the tutor never hold). It holds when the real threat (enemy marchers on its
   * side of the stream or near its gate) is over `holdRatio` times its own marchers plus `holdMargin`; a Hold lasts at most
   * `holdMax` ticks and none returns for `holdRest`. It pushes once a way in has stayed open `pushAfter` ticks and leaves Push
   * once it has stayed shut `pushLeave`. An order stands `orderDwell` ticks (a Push may come after `pushDwell`), and at
   * most `orderCap` changes in `orderSpan` ticks. With `holdNever` of the standing cap to spare it never holds (men to send).
   */
  holdRatio: number;
  holdMargin: number;
  holdMax: number;
  holdRest: number;
  pushAfter: number;
  pushLeave: number;
  orderDwell: number;
  pushDwell: number;
  orderCap: number;
  orderSpan: number;
  holdNever: number;
  /**
   * 3.4: in this share of its looks at the enemy keep with a long gun it cuts the keep (its foot, seen through the gate
   * or a breach) rather than shelling floors; 0: never. It forecasts the hit of up to `cutTries` points it can see (what
   * the mason's eye would say) and takes the best. When nothing can be seen it opens the way (the gate, or the foot of
   * the front wall).
   */
  cut: number;
  cutTries: number;
  /** 3.4: a loaded mortar drops a shell at the foot of the face being cut once the keep holds under 0.6 (from the Warlord up). */
  footShell: boolean;
  /** 3.4: it buys a buttress on the face being cut once its own keep holds under 0.5. */
  buttresses: boolean;
  /** 5.7: does it hire men with the gold it has no other use for (HIRE)? */
  hires: boolean;
  /**
   * 3.5: from a Knight up, it may go after the enemy's organs by hand (the bell when two of its waves are past the stream,
   * the crane while a way in is open, the roof and mast when the enemy's men outnumber its own by half again). organAims is
   * the share of its looks in which it does; after bringing an organ down it leaves organs alone for organRest ticks.
   */
  organs: boolean;
  organAims: number;
  organRest: number;
  /**
   * 3.6: it sets who its reserve replaces first by what it is short of (walls while its masons are lost and pieces are
   * down, powder while its boys are lost and a gun cannot pay, else guns), looked at every 10 s; the Squire and the tutor
   * leave it at guns.
   */
  household: boolean;
  /**
   * 3.7: the share of the shots a fire would help (a shell on a house or its masons, a ball into a keep the wall has
   * been opened of) for which it takes its gun's other round, once a working Foundry or Powder Mill makes them. 0: never.
   */
  fire: number;
  /** 3.7: in this share of its looks, with its mortar loaded, it throws a fire shell on one of the enemy's houses before anything but a crowd at its own gate. 0 (every level): only as one of its raids. */
  arson: number;
  /**
   * 3.7: the share of its waves it covers with a smoke shell as they come under the enemy's guns (and from 0.6 its own gate,
   * while its masons hang it again with the enemy before it), once a working Powder Mill makes them. 0: never.
   */
  smoke: number;
  /**
   * 5.2, where pay comes by road: the share of the other side's wagons it goes for with a gun (laid on a place ahead of it, to
   * fire as it gets there), and the shots it spends on one (one of its own in the enemy's hands it always goes for); and
   * whether it sends its companies by the roads that matter now: to the hill while it is not its own, and to the pay roads
   * when two wagons have been lost there lately.
   */
  wagons: number;
  wagonShots: number;
  roads: boolean;
  /** 5.9: the share of its looks in which it clears the hill of the other side's men with a gun, while they have it or are on their way up. */
  hill: number;
  /**
   * 5.5: its hand on a harpoon's winch. It winds until the rope is strained to `to` of what it bears for as long as you like
   * (LINE.safe), and lets it breathe down to `back` of that. Over 1 the strands part one after the other: it goes on so only while
   * less than `frays` of the rope is gone, or while it can tell that the other end will give first. And `greedy` and `timid`: the
   * shares of its ropes on which it forgets all that, and winds whatever it hears, or lets go as soon as the rope comes tight.
   * `band`: how broad a band of the keep it pulls at (m, from the curtain wall up): a narrow one cuts it through, a broad one only
   * makes holes. And is it at the engine before the next dart is laid (`brisk`), or does it see by and by that it is?
   */
  winch: { to: number; back: number; frays: number; greedy: number; timid: number; band: number; brisk: boolean };
  /**
   * 5.5: against whoever builds with logs and hauls with ropes. Of the shots at his castle that a fire would help, the share for which
   * it takes the other round (`burns`; AiLevel.fire is for stone, where there is little to light), once it has somebody to make it; the
   * share of the ropes fast in something of its own that it goes for (`cuts`); and, in a share of its looks, his harpoon itself (`engine`).
   */
  timber: { burns: number; cuts: number; engine: number };
}

/** The numbers every level's orders share. */
const ORDERS = {
  holdRatio: 1.6,
  holdMargin: 4,
  holdMax: 45 * 60,
  holdRest: 60 * 60,
  pushAfter: 4 * 60,
  pushLeave: 10 * 60,
  orderDwell: 20 * 60,
  pushDwell: 10 * 60,
  orderCap: 6,
  orderSpan: 5 * 60 * 60,
  holdNever: 8,
};

export const AI_LEVELS: Record<AiName, AiLevel> = {
  squire: {
    name: "Squire",
    blurb: "Slow to aim, slow to learn, and forgets he has gold to spend. The place to start.",
    think: 4 * 60,
    react: 50,
    settle: 4 * 60,
    look: 8 * 60,
    warmup: 40 * 60,
    firstErr: 0.03,
    firstErrM: 9,
    firstErrPerM: 0.06,
    noise: 0.011,
    noiseM: 4,
    learn: 0.35,
    wind: 0.25,
    slip: 0.35,
    focus: 0.35,
    crowd: 7,
    raids: false,
    raidShare: 0.3,
    counter: 0,
    counterRest: 0,
    plan: 9 * 60,
    reserve: 40,
    adapts: false,
    marks: 0,
    salvo: false,
    gangs: false,
    ...ORDERS,
    cut: 0,
    cutTries: 0,
    footShell: false,
    buttresses: false,
    hires: false,
    organs: false,
    organAims: 0,
    organRest: 0,
    household: false,
    fire: 0,
    arson: 0,
    smoke: 0,
    wagons: 0,
    wagonShots: 0,
    roads: false,
    hill: 0.12,
    winch: { to: 0.9, back: 0.55, frays: 0.15, greedy: 0.34, timid: 0.33, band: 6, brisk: false },
    timber: { burns: 0, cuts: 0, engine: 0 },
  },
  knight: {
    name: "Knight",
    blurb: "A fair gunner. He corrects every shot and keeps a tidy castle.",
    think: 2 * 60,
    react: 30,
    settle: 2 * 60,
    look: 270,
    warmup: 15 * 60,
    firstErr: 0.018,
    firstErrM: 6,
    firstErrPerM: 0.04,
    noise: 0.005,
    noiseM: 2.2,
    learn: 0.6,
    wind: 0.6,
    slip: 0.17,
    focus: 0.7,
    crowd: 5,
    raids: true,
    raidShare: 0.3,
    counter: 0.2,
    counterRest: 75 * 60,
    plan: 4 * 60,
    reserve: 60,
    adapts: true,
    marks: 1,
    salvo: true,
    gangs: true,
    ...ORDERS,
    cut: 0.7,
    cutTries: 6,
    footShell: false,
    buttresses: true,
    hires: true,
    organs: true,
    organAims: 0.5,
    organRest: 45 * 60,
    household: true,
    fire: 0.6,
    arson: 0,
    smoke: 0.35,
    wagons: 0.15,
    wagonShots: 2,
    roads: true,
    hill: 0.35,
    winch: { to: 0.98, back: 0.86, frays: 0, greedy: 0, timid: 0, band: 2.4, brisk: true },
    timber: { burns: 0.5, cuts: 0.5, engine: 0.12 },
  },
  warlord: {
    name: "Warlord",
    blurb: "Quick, sharp of eye, and ruthless with his gold.",
    think: 60,
    react: 18,
    settle: 70,
    look: 170,
    warmup: 5 * 60,
    firstErr: 0.01,
    firstErrM: 3.5,
    firstErrPerM: 0.025,
    noise: 0.0028,
    noiseM: 1.2,
    learn: 0.8,
    wind: 0.8,
    slip: 0.06,
    focus: 0.92,
    crowd: 4,
    raids: true,
    raidShare: 0.3,
    counter: 0.3,
    counterRest: 45 * 60,
    plan: 2 * 60,
    reserve: 80,
    adapts: true,
    marks: 2,
    salvo: true,
    gangs: true,
    ...ORDERS,
    cut: 0.9,
    cutTries: 20,
    footShell: true,
    buttresses: true,
    hires: true,
    organs: true,
    organAims: 0.7,
    organRest: 30 * 60,
    household: true,
    fire: 0.85,
    arson: 0,
    smoke: 0.7,
    wagons: 0.35,
    wagonShots: 3,
    roads: true,
    hill: 0.6,
    winch: { to: 1.12, back: 1, frays: 0.55, greedy: 0, timid: 0, band: 2.4, brisk: true },
    timber: { burns: 0.8, cuts: 0.95, engine: 0.2 },
  },
  // M6: the guided first match's castle. Placeholder numbers (a slower,
  // looser Squire); the tutor's stages (TUTOR) decide when it does anything at all.
  tutor: {
    name: "Tutor",
    blurb: "The guided first match: asleep at first, it wakes up slowly",
    think: 8 * 60,
    react: 90,
    settle: 8 * 60,
    look: 14 * 60,
    warmup: 0, // its stages (TUTOR) decide when it fires by hand at all
    firstErr: 0.06,
    firstErrM: 20,
    firstErrPerM: 0.1,
    noise: 0.02,
    noiseM: 8,
    learn: 0.15,
    wind: 0,
    slip: 0.5,
    focus: 0.3,
    crowd: 9,
    raids: false,
    raidShare: 0.3,
    counter: 0,
    counterRest: 0,
    plan: 6 * 60,
    reserve: 40,
    adapts: false,
    marks: 0,
    salvo: false,
    gangs: false,
    ...ORDERS,
    cut: 0,
    cutTries: 0,
    footShell: false,
    buttresses: false,
    hires: false,
    organs: false,
    organAims: 0,
    organRest: 0,
    household: false,
    fire: 0,
    arson: 0,
    smoke: 0,
    wagons: 0,
    wagonShots: 0,
    roads: false,
    hill: 0,
    winch: { to: 0.8, back: 0.4, frays: 0, greedy: 0, timid: 0.5, band: 8, brisk: false },
    timber: { burns: 0, cuts: 0, engine: 0 },
  },
};

/**
 * One step of an AI's build plan. Steps are taken in order, each as soon as
 * it can be paid for above the reserve; one that can no longer be done (the
 * plot is taken, the slot armed) is passed over. `after` holds a step back
 * until that many seconds of the match have passed. Slots are the castle's
 * own (0 to 7), plots its own (0 to 7; 3.5: each kind only on the plots it
 * may take, BUILDINGS[kind].plots).
 */
export type AiStep =
  | { kind: "build"; plot: number; building: BuildingKind; mix?: MixName; route?: RouteName; after?: number; stage?: number }
  | { kind: "buy"; slot: number; weapon: WeaponKind; after?: number; stage?: number }
  | { kind: "upgrade"; slot: number; upgrade: UpgradeKind; after?: number; stage?: number };

export const AI_PLANS: Record<AiName, AiStep[]> = {
  // A slow, plain plan: a mill, then guns, a second barracks late.
  squire: [
    { kind: "build", plot: 1, building: "mill", after: 60 },
    { kind: "buy", slot: 4, weapon: "swivel", after: 150 },
    { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "centre", after: 240 },
    { kind: "build", plot: 4, building: "mill", after: 330 },
    { kind: "build", plot: 3, building: "foundry", after: 540 },
    { kind: "upgrade", slot: 0, upgrade: "heavyShot", after: 600 },
  ],
  // Economy first, then a second front and better guns (plot 5 holds its magazine from the start: 3.3).
  knight: [
    { kind: "build", plot: 1, building: "mill", after: 20 },
    { kind: "build", plot: 2, building: "barracks", mix: "breach", route: "left", after: 90 },
    { kind: "build", plot: 4, building: "mill", after: 150 },
    { kind: "buy", slot: 4, weapon: "chainShot", after: 200 },
    { kind: "build", plot: 3, building: "foundry", after: 240 },
    { kind: "upgrade", slot: 0, upgrade: "heavyShot" },
    // 3.5: a spotter's tower behind the keep (marks that last and that every gun shares).
    { kind: "build", plot: 7, building: "spotter", after: 280 },
    { kind: "upgrade", slot: 1, upgrade: "quickLoader" },
    { kind: "upgrade", slot: 2, upgrade: "longChain", after: 390 },
  ],
  // Fast mills, three barracks and the guns to break a keep.
  warlord: [
    { kind: "build", plot: 1, building: "mill" },
    { kind: "build", plot: 4, building: "mill", after: 45 },
    { kind: "build", plot: 2, building: "barracks", mix: "breach", route: "left", after: 70 },
    { kind: "build", plot: 3, building: "foundry", after: 120 },
    { kind: "upgrade", slot: 1, upgrade: "quickLoader" },
    // 3.5: a spotter's tower behind the keep.
    { kind: "build", plot: 7, building: "spotter", after: 150 },
    { kind: "upgrade", slot: 0, upgrade: "heavyShot" },
    { kind: "buy", slot: 4, weapon: "chainShot" },
    { kind: "upgrade", slot: 2, upgrade: "longChain" },
  ],
  // M6: the tutor raises its barracks when it stirs (its castle starts without one: GUIDED_OPTIONS in @keepfall/rules), then a mill, then a swivel once it fights.
  // `stage` holds a step back until the tutor has reached that stage (TUTOR below).
  tutor: [
    { kind: "build", plot: 0, building: "barracks", mix: "pikemen", route: "left", stage: 1 },
    { kind: "build", plot: 1, building: "mill", stage: 1 },
    { kind: "buy", slot: 4, weapon: "swivel", stage: 3 },
  ],
};

/**
 * M6: the tutor's stages (seconds of match time; the AI turns them to ticks).
 * Stage 0 asleep, 1 stirs, 2 wakes, 3 fights. The stage only goes up, one at a
 * time, judged from the match alone (what the player has built, bought and
 * ordered), so a guided match replays from its seed and the player's inputs.
 */
export const TUTOR = {
  /** Stage 1: once the player has built, bought or ordered, but not before `stirsFrom`; at `stirsBy` at the latest. */
  stirsFrom: 90,
  stirsBy: 320,
  /** Stage 2: this long after stage 1, or once the player's order is Advance or Push, but not before `wakesSoonest` after stage 1. */
  wakesAfter: 90,
  wakesSoonest: 30,
  /** Stage 3: this long after stage 2. */
  fightsAfter: 150,
  /**
   * Its first `sneak` waves come down a road the player's waves are not
   * holding (something to stop with the guns: the guided match's lesson);
   * later ones take the road the player's waves hold or are sent down, so a
   * castle that never sends its waves is not ground down by the tutor. One:
   * with two, a castle that never moved was stormed at about 8:00 on two
   * seeds of five (sixteen men at its gate before its defence mustered).
   */
  sneak: 1,
  /** Its barracks' mix at each stage (sappers carry kegs from stage 3: something to shoot). */
  mixes: ["pikemen", "pikemen", "pikemen", "breach"] as MixName[],
  /**
   * What it repairs at each stage: never its keep, and never its gate (the
   * player's chair: its masons hung gate leaves back as fast as the player's
   * pikemen battered them off, so waves alone could never break in; ten
   * minutes of waves at its gate and no storm began). Walls and towers mended
   * show the masons at work and close the breaches a long gun opens.
   */
  repairs: [[], [], ["walls", "works"], ["walls", "towers", "works"]] as RepairKind[][],
};
