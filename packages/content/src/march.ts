// The March: the campaign, as data. Eight short sieges up one valley, each
// with a lord to beat, a light to fight in, one new thing to learn and three
// honours to earn. The rules of a siege (SiegeRules) are plain JSON and travel
// inside MatchOptions, so a siege replays from its log like any match; the
// words and the light are for the page. Siege (@keepfall/rules) runs them.
// Starting numbers for tuning: everything here is data.
//
// Pairs are by castle: [the enemy's, yours].

import type { AiLevel, AiName, AiStep } from "./ai";
import type { UnitKind } from "./army";
import type { BuildingKind } from "./buildings";
import type { CastleLayout } from "./castle";
import { CASTLE_SHAPE } from "./castle";
import { dailyDay, dailySiege } from "./daily";
import { DRY } from "./dry";
import { LEAN } from "./lean";
import { SLACK } from "./rope-road";
import { TALL } from "./tall";
import type { FortName } from "./forts";
import type { NationName } from "./nations";
import type { RouteName } from "./map";
import type { OrganKind } from "./organs";
import { structureList } from "./structure";
import type { WeaponKind } from "./weapons";

/** Our own men's coats and banners (sRGB hex). No lord dresses his in anything you could take for it: a test sees to that. */
export const OUR_CLOTH = 0xb3202a;

/** What wins a siege. Whatever the goal, bringing down their keep or storming their courtyard wins too, and losing yours loses. */
export type SiegeGoal =
  /** Bring down so many of their corner towers. */
  | { kind: "towers"; count: number }
  /** Still hold your castle after so many seconds (or once every wave of the script is beaten). */
  | { kind: "hold"; seconds: number }
  /** Blow up their powder magazine. */
  | { kind: "magazine" }
  /** Knock out so many different guns of theirs. */
  | { kind: "guns"; count: number }
  /** Break their gate, then storm the courtyard. */
  | { kind: "storm" }
  /** Topple the keep. */
  | { kind: "keep" }
  /** 3.7: burn so many pieces of their timber to ash. */
  | { kind: "burn"; count: number }
  /** 3.7: knock down so many of their men. */
  | { kind: "kills"; count: number }
  /** 5.2: keep so many of the wagons on their pay road from coming home (lost once too many have). */
  | { kind: "wagons"; count: number }
  /** 5.2: have your men on your own hill when so many seconds are up (lost if the other side takes it). */
  | { kind: "hill"; seconds: number }
  /** 5.4: bring down so many of their giants. */
  | { kind: "giants"; count: number }
  /** Keep or courtyard, as in a skirmish. */
  | { kind: "match" };

/** A seal of the three each siege can earn. Counted only when the siege is won. */
export type SiegeHonour =
  /** At most so many shots fired by hand. */
  | { kind: "shots"; max: number }
  /** Won within so many seconds. */
  | { kind: "time"; max: number }
  /** At most so many of your men lost. */
  | { kind: "losses"; max: number }
  /** At least so many of theirs knocked down. */
  | { kind: "kills"; min: number }
  /** Your gate never took a blow. */
  | { kind: "gate" }
  /** At most so many times a gun of yours was knocked out. */
  | { kind: "gunsKept"; max: number }
  /** One of their organs brought down (their bell). */
  | { kind: "organ"; organ: OrganKind }
  /** Their gate broken open. */
  | { kind: "gateOpen" }
  /** So many of their towers brought down. */
  | { kind: "towers"; min: number }
  /** So many trick shots (ricochets, crushed by masonry, many with one ball). */
  | { kind: "tricks"; min: number }
  /** Won without firing this gun by hand. */
  | { kind: "without"; weapon: WeaponKind }
  /** Their keep still stands to its roof. */
  | { kind: "keepWhole" }
  /** So many volleys ordered. */
  | { kind: "volleys"; min: number }
  /** So many things built or bought. */
  | { kind: "built"; min: number }
  /** They never stood in your courtyard. */
  | { kind: "court" }
  /** 3.7: so many men with a single ball. */
  | { kind: "ball"; min: number }
  /** 3.7: no more than so many pieces of your own timber burnt. */
  | { kind: "unburnt"; max: number }
  /** Phase 5: so many of their guns (or engines) knocked out. */
  | { kind: "silenced"; min: number }
  /** Phase 5: so many men with one catapult's bucketful. */
  | { kind: "bucket"; min: number }
  /** 5.2: at most so many of their wagons came home; and the hill never taken from your men. */
  | { kind: "wagons"; max: number }
  | { kind: "hill" }
  /** 5.4: no giant of theirs lays a hand on your wall. */
  | { kind: "untouched" }
  /** 5.4: take the head off one of them. */
  | { kind: "headless" }
  /** 5.4: bring down so many of them. */
  | { kind: "felled"; min: number }
  /** 5.4: none of yours is brought down. */
  | { kind: "spared" }
  /** 5.5: at most so many of your harpoon's ropes lost: parted, or cut. */
  | { kind: "ropes"; max: number }
  /** 5.5: so many of their giants brought down with a bolt through the foot. */
  | { kind: "nailed"; min: number };

/** Yours from the start until you break it (a limit to keep), rather than something still to be done. */
export const honourHeld = (h: SiegeHonour): boolean =>
  h.kind === "shots" || h.kind === "time" || h.kind === "losses" || h.kind === "gate" || h.kind === "gunsKept" || h.kind === "without" || h.kind === "keepWhole" || h.kind === "court" || h.kind === "unburnt" || h.kind === "wagons" || h.kind === "hill" || h.kind === "untouched" || h.kind === "spared" || h.kind === "ropes";

/** A company the script sends: when (seconds), whose, down which road, who is in it. */
export interface SiegeWave {
  at: number;
  team: 0 | 1;
  route: RouteName;
  units: UnitKind[];
  /** Two of them carry a ladder. */
  ladder?: boolean;
  /** Formed up side by side with another company sent at the same time (m to the right). */
  offset?: number;
  /** 3.7: so many abreast (a column on the march; else four). */
  file?: number;
}

/**
 * Masonry that is already down when the siege begins, so the same castle is a
 * different place each time. Heights in metres.
 */
export type Ruin =
  /** A corner tower (1 front left, 2 front right, 3 back left, 4 back right, as its owner sees them) broken off at about this height, higher towards one side. */
  | { castle: 0 | 1; tower: 1 | 2 | 3 | 4; top: number; rough: number; seed: number }
  /** A stretch of a wall broken down to about this height, from and to (share of its length: from its owner's left, or from the front). */
  | { castle: 0 | 1; wall: "front" | "left" | "right" | "back"; top: number; rough: number; seed: number; from?: number; to?: number }
  /** A wound at a tower's foot, on the side its owner looks out from: so many metres wide and high; `deep`: it goes in as far as this share of the tower's half width from its middle (0.35). */
  | { castle: 0 | 1; wound: 1 | 2 | 3 | 4; wide: number; high: number; deep?: number }
  /** 3.7: its gate is off its hinges: the way in stands open. */
  | { castle: 0 | 1; gate: true };

export interface SiegeRules {
  goal: SiegeGoal;
  honours: [SiegeHonour, SiegeHonour, SiegeHonour];
  /** The gun in each of a castle's slots (null or left out: empty). The ninth (ENGINE_SLOT) is the ground an engine stands on, the tenth (HILL_SLOT) the top of its gun hill. */
  guns: [(WeaponKind | null)[], (WeaponKind | null)[]];
  buildings: [Array<{ plot: number; kind: BuildingKind }>, Array<{ plot: number; kind: BuildingKind }>];
  gold: [number, number];
  /** Income as a share of a skirmish's. */
  income: [number, number];
  /** Men in each courtyard at the start (and topped up to), no more than there are posts for (GARRISON.posts). */
  garrison: [number, number];
  masons: [boolean, boolean];
  /** Does each side's barracks send its waves on the clock? */
  barracks: [boolean, boolean];
  /** Do the guns nobody rides fire on their own? */
  gunnery: [boolean, boolean];
  /** Do your waves wait at the marker until you send them in? */
  hold: [boolean, boolean];
  /** Do shots burn powder? */
  powder: boolean;
  waves: SiegeWave[];
  ruins: Ruin[];
  /** 3.7: which castles have the timber gallery along their front wall (neither, if absent). */
  galleries?: [boolean, boolean];
  /** 3.7: a steady wind (m/s) across the valley, from one side or the other by the seed, in place of one that comes and goes. */
  breeze?: number;
  /** 3.7: nothing breaks the bridges (the siege wants them on the road). */
  sound?: boolean;
  /** 3.7: how much truer and faster than usual each side's guns nobody rides are served. */
  keen?: [number, number];
  /** 3.7: it begins to rain after so many seconds: fires catch and spread half as well from then on. */
  rain?: number;
  /** Phase 5: so many great stones lie beside each castle's trebuchet, and what comes to rest on its own bank is its own (HEAP). Left out: nobody counts them. */
  stones?: [number, number];
  /** 5.2: wagons on a castle's pay road, each at its time (seconds). Left out: pay does not come by road here. */
  wagons?: { castle: 0 | 1; at: number[] };
  /** 5.2: which castles have men on their gun hill, and the gun dug in, when the siege begins. */
  hills?: [boolean, boolean];
  /** 5.3: what each castle is built as (the enemy's, yours). Left out: two Squares. */
  forts?: [FortName, FortName];
  /** 5.4: giants, each with the time he comes (seconds), whose he is, the road he takes, and how many of the points on it he has behind him already (giantWay). */
  giants?: Array<{ at: number; team: 0 | 1; route: RouteName; on?: number }>;
  /** 5.4: which nation each castle is of (its companies, its prices, its giants). Left out: neither is of any. */
  nations?: [NationName, NationName];
  /** 5.4: so many seconds before the guns of each castle are loaded for the first time. Left out: they stand loaded (but for what a nation puts together first: Nation.rigs). */
  late?: [number, number];
  /** 5.5: in which castles nobody puts a gun back once it is down. */
  gone?: [boolean, boolean];
  /** 5.5: while you are at another machine your harpoon's crew let fly by themselves at a giant who is nailed to the ground, and haul. */
  hands?: boolean;
}

/** What the page shows of the castle's machinery in this siege: nothing appears before the siege that teaches it. */
export interface SiegeShows {
  /** More than one gun: the rack, and changing guns. */
  rack: boolean;
  /** Companies: orders and roads on the war table. */
  army: boolean;
  /** Gold, building and buying. */
  build: boolean;
  /** Powder: the boxes and the store. */
  powder: boolean;
  /** Marks and the volley. */
  volley: boolean;
  /** The mason's eye. */
  eye: boolean;
  /** Masons, the household, the organs. */
  works: boolean;
  /** 3.7: a gun's other round: hot shot, the fire shell. */
  rounds: boolean;
}

export interface MarchSiege {
  id: string;
  /** Its place on the road, from 1. */
  n: number;
  name: string;
  lord: { name: string; style: string; cloth: number; stone: number };
  /** The light it is fought in, and the one it turns to over its length, if any (render moods). */
  mood: string;
  moodTo?: { mood: string; from: number; over: number };
  /** Two or three lines before the battle. */
  brief: string;
  /** What to do, in one line (the HUD keeps it). */
  order: string;
  /** What is new. */
  toy: string;
  /** Said when it is won. */
  won: string;
  /** What each honour asks, in the rules' order. */
  honours: [string, string, string];
  /** Who commands the other castle (null: nobody; the script alone). */
  ai: { name: AiName; level?: Partial<AiLevel>; plan?: AiStep[] } | null;
  rules: SiegeRules;
  shows: SiegeShows;
  /** The gun you ride first (slot). */
  ride: number;
  /** 3.7: your guns begin with this one of their other rounds chosen (it is what the siege is about). */
  loaded?: 1 | 2;
  /** 5.5: the first castle of a road anybody may begin on, whatever he has walked before. Left out: it opens where the road before it ends. */
  free?: true;
}

const NONE = null;
const pikes = (n: number): UnitKind[] => Array.from({ length: n }, () => "pikeman" as UnitKind);
/** Pikemen in front, these behind. */
const withRear = (n: number, rear: UnitKind[]): UnitKind[] => [...pikes(n), ...rear];
const nothing: SiegeShows = { rack: false, army: false, build: false, powder: false, volley: false, eye: false, works: false, rounds: false };

export const SIEGES: MarchSiege[] = [
  {
    id: "toll",
    n: 1,
    name: "The Toll Tower",
    lord: { name: "Gaffer Pence", style: "who takes the toll", cloth: 0x8aa03c, stone: 0xdfe0c8 },
    mood: "dawn",
    brief: "The valley road is free by treaty. Gaffer Pence says the treaty lapsed and it is forty crowns a wheel. We have a great many wheels.",
    order: "Bring down both his towers",
    toy: "The long gun",
    won: "Pence has left by the back gate with the cash box under his arm. The road is open.",
    honours: ["Seven shots or fewer", "Done in a minute and a half", "Break his gate as well"],
    ai: null,
    rules: {
      goal: { kind: "towers", count: 2 },
      honours: [{ kind: "shots", max: 7 }, { kind: "time", max: 90 }, { kind: "gateOpen" }],
      guns: [[NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE], ["longGun", NONE, NONE, NONE, NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 0],
      masons: [false, false],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      // (Hardly a breath of it: here it is the distance that is learned.)
      breeze: 1,
      waves: [],
      // An old castle nobody has mended: only its front still looks the part, and not all of that.
      ruins: [
        { castle: 0, tower: 3, top: 6.4, rough: 2.6, seed: 11 },
        { castle: 0, tower: 4, top: 8.2, rough: 2.2, seed: 7 },
        { castle: 0, wall: "back", top: 3.6, rough: 2, seed: 3, from: 0.1, to: 0.9 },
        { castle: 0, wall: "left", top: 5.4, rough: 1.8, seed: 8, from: 0.3, to: 1 },
        { castle: 0, wall: "right", top: 5, rough: 2, seed: 5, from: 0.45, to: 1 },
        { castle: 0, wall: "front", top: 4.6, rough: 1.7, seed: 2, from: 0, to: 0.3 },
      ],
    },
    shows: nothing,
    ride: 0,
  },
  {
    id: "ford",
    n: 2,
    name: "The Ford",
    lord: { name: "Dame Oda Wick", style: "reeve of the ford", cloth: 0x2f74c0, stone: 0xf2f0ea },
    mood: "noon",
    brief: "News of the toll tower has reached Dame Oda, and she has sent everyone she has. They will come over the bridges in companies. All we have to do is still be here when the bell rings.",
    order: "Hold the castle until the bell",
    toy: "The swivel gun and the chain shot",
    won: "Dame Oda counts who came back, and asks for terms. The ford is ours.",
    honours: ["Nobody lays a hand on your gate", "Knock down fifty of them", "Three trick shots"],
    ai: null,
    rules: {
      goal: { kind: "hold", seconds: 160 },
      honours: [{ kind: "gate" }, { kind: "kills", min: 50 }, { kind: "tricks", min: 3 }],
      guns: [["longGun", NONE, "chainShot", NONE, NONE, NONE, NONE, NONE], ["longGun", NONE, "chainShot", "swivel", NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 1, kind: "barracks" }, { plot: 5, kind: "magazine" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 4],
      masons: [false, true],
      barracks: [false, false],
      gunnery: [false, true],
      hold: [false, false],
      powder: false,
      breeze: 2,
      waves: [
        { at: 2, team: 0, route: "centre", units: pikes(8) },
        { at: 28, team: 0, route: "left", units: pikes(8) },
        { at: 48, team: 0, route: "centre", units: pikes(12) },
        { at: 72, team: 0, route: "right", units: pikes(8), offset: -5.5 },
        { at: 72, team: 0, route: "left", units: pikes(8), offset: 5.5 },
        { at: 98, team: 0, route: "centre", units: pikes(12), ladder: true, offset: -5.5 },
        { at: 98, team: 0, route: "right", units: pikes(8), offset: 5.5 },
      ],
      ruins: [],
    },
    shows: { ...nothing, rack: true },
    ride: 2,
  },
  {
    id: "powder",
    n: 3,
    name: "The Powder House",
    lord: { name: "Brother Cinder", style: "maker of powder", cloth: 0x8650b8, stone: 0xb9bcc8 },
    mood: "rain",
    brief: "Brother Cinder keeps thirty barrels of powder behind a very good wall. We cannot shoot through it. We can shoot over it.",
    order: "Blow up the powder magazine",
    toy: "The mortar",
    won: "They heard that in the next county. Brother Cinder was out at the time, buying eggs.",
    honours: ["Six shells or fewer", "Done in two minutes", "Bring a tower down as well"],
    ai: null,
    rules: {
      goal: { kind: "magazine" },
      honours: [{ kind: "shots", max: 6 }, { kind: "time", max: 120 }, { kind: "towers", min: 1 }],
      guns: [["longGun", NONE, NONE, "swivel", NONE, NONE, NONE, NONE], ["longGun", "mortar", NONE, NONE, NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 1, kind: "foundry" }, { plot: 5, kind: "magazine" }, { plot: 4, kind: "mill" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 4],
      masons: [false, false],
      barracks: [false, false],
      gunnery: [false, true],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins: [{ castle: 0, tower: 3, top: 9, rough: 2.4, seed: 21 }],
    },
    shows: { ...nothing, rack: true },
    ride: 1,
  },
  {
    id: "gate",
    n: 4,
    name: "Through the Gate",
    lord: { name: "The Widow Hask", style: "of the one gate", cloth: 0x1f9488, stone: 0xf6d9c8 },
    mood: "harvest",
    brief: "The Widow Hask has one gate and no intention of opening it. Two of our companies are waiting at the bridge for the word. Open it for them, then give the word.",
    order: "Break the gate, then send your companies in",
    toy: "The war table and your companies",
    won: "The Widow Hask hands over the key to a gate that is no longer there.",
    honours: ["Lose no more than twenty men", "Done in five minutes", "Leave her keep whole"],
    ai: null,
    rules: {
      goal: { kind: "storm" },
      honours: [{ kind: "losses", max: 20 }, { kind: "time", max: 300 }, { kind: "keepWhole" }],
      guns: [[NONE, NONE, "chainShot", "swivel", NONE, NONE, NONE, NONE], ["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }], [{ plot: 0, kind: "barracks" }, { plot: 1, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 4],
      masons: [false, false],
      barracks: [false, true],
      gunnery: [true, true],
      hold: [false, true],
      powder: false,
      waves: [
        { at: 0, team: 1, route: "centre", units: pikes(8), offset: -5.5 },
        { at: 0, team: 1, route: "centre", units: pikes(8), offset: 5.5 },
        // She will not wait for you: two companies come out to break yours at the bridge.
        { at: 50, team: 0, route: "centre", units: pikes(8) },
        { at: 105, team: 0, route: "centre", units: pikes(12) },
      ],
      ruins: [],
    },
    shows: { ...nothing, rack: true, army: true },
    ride: 0,
  },
  {
    id: "brothers",
    n: 5,
    name: "Four Brothers",
    lord: { name: "The brothers Vane", style: "gunners, all four", cloth: 0xe3b32e, stone: 0xffffff },
    mood: "night",
    brief: "Four brothers, four guns, and the best eyes in the county. They open fire the moment they see us. It is dark, so look for their flashes, and make every gun you have answer at once.",
    order: "Silence all four of their guns",
    toy: "The volley",
    won: "Three of the brothers have surrendered. The fourth would like his gun back.",
    honours: ["Lose no more than one gun", "Done in three minutes", "Order three volleys"],
    ai: { name: "knight", level: { warmup: 12 * 60, counter: 0.9, counterRest: 20 * 60, raids: false, cut: 0, organs: false, gangs: false, firstErr: 0.02, noise: 0.006 }, plan: [] },
    rules: {
      goal: { kind: "guns", count: 4 },
      honours: [{ kind: "gunsKept", max: 1 }, { kind: "time", max: 180 }, { kind: "volleys", min: 3 }],
      guns: [["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE], ["longGun", "mortar", "chainShot", "swivel", "longGun", NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 4],
      masons: [false, true],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins: [],
    },
    shows: { ...nothing, rack: true, volley: true },
    ride: 0,
  },
  {
    id: "winter",
    n: 6,
    name: "The Long Winter",
    lord: { name: "Marl of the Barns", style: "who has grain till spring", cloth: 0x2e8a52, stone: 0xdde4ee },
    mood: "winter",
    brief: "Snow has shut the road behind us. Marl has grain, gold and all winter. We have an empty courtyard and a little gold. Men, guns or walls: say which comes first.",
    order: "Topple his keep or storm his courtyard",
    toy: "Gold and building",
    won: "Marl asks everyone in out of the cold. He has made a great deal of soup.",
    honours: ["A hundred of his men knocked down", "Won in ten minutes", "Keep them out of your courtyard"],
    ai: { name: "squire" },
    rules: {
      goal: { kind: "match" },
      honours: [{ kind: "kills", min: 100 }, { kind: "time", max: 600 }, { kind: "court" }],
      guns: [["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE], ["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [150, 250],
      income: [0.9, 1.3],
      garrison: [4, 4],
      masons: [true, true],
      barracks: [true, true],
      gunnery: [true, true],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins: [],
    },
    shows: { ...nothing, rack: true, army: true, build: true, volley: true, works: true },
    ride: 0,
  },
  {
    id: "quoin",
    n: 7,
    name: "The Mason Lord",
    lord: { name: "Master Quoin", style: "who built half the valley", cloth: 0xe07a24, stone: 0xffe6b8 },
    mood: "dusk",
    moodTo: { mood: "night", from: 240, over: 300 },
    brief: "Every hole you make, Quoin's masons fill by supper. Knocking his keep down from the top is a way to grow old. Cut it at the foot, on one side, and let it fall over.",
    order: "Fell the keep",
    toy: "The mason's eye, and powder that runs out",
    won: "Quoin walked twice round the stump of his keep and asked who had done the sums.",
    honours: ["Forty shots or fewer", "Won in eight minutes", "Without the mortar"],
    ai: { name: "squire", level: { warmup: 60 * 60, buttresses: true, raids: false }, plan: [{ kind: "build", plot: 1, building: "mill", after: 60 }, { kind: "buy", slot: 4, weapon: "swivel", after: 150 }, { kind: "buy", slot: 5, weapon: "chainShot", after: 330 }] },
    rules: {
      goal: { kind: "keep" },
      honours: [{ kind: "shots", max: 40 }, { kind: "time", max: 480 }, { kind: "without", weapon: "mortar" }],
      // He builds; he hardly shoots: no mortar.
      guns: [["longGun", NONE, "chainShot", "swivel", NONE, NONE, NONE, NONE], ["longGun", "mortar", "chainShot", "swivel", "longGun", NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }, { plot: 3, kind: "foundry" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }, { plot: 3, kind: "foundry" }]],
      gold: [300, 300],
      income: [1, 1.2],
      garrison: [4, 4],
      masons: [true, true],
      barracks: [false, false],
      gunnery: [true, true],
      hold: [false, false],
      powder: true,
      // He only wants you busy: a small company down one road or another, three quarters of a minute apart.
      waves: Array.from({ length: 12 }, (_, k) => ({ at: 25 + k * 45, team: 0 as const, route: (["centre", "left", "centre", "right"] as const)[k % 4], units: pikes(k < 3 ? 6 : 8), ladder: k % 4 === 3 })),
      ruins: [],
    },
    shows: { rack: true, army: false, build: true, powder: true, volley: true, eye: true, works: true, rounds: false },
    ride: 0,
  },
  {
    id: "keepfall",
    n: 8,
    name: "Keepfall",
    lord: { name: "The Baron of Keepfall", style: "last of the eight", cloth: 0xe9e4d2, stone: 0x9a97a6 },
    mood: "night",
    moodTo: { mood: "dawn", from: 420, over: 300 },
    brief: "This is the last one. The Baron has more guns than we do, more gold and a longer memory. He knows how the other seven fell, and he has put men in every place you would think of first.",
    order: "Bring him down",
    toy: "Everything",
    won: "The banner is down. It is morning, and the valley is quiet for the first time anyone can remember.",
    honours: ["Topple the keep before twelve minutes", "Keep them out of your courtyard", "Lose no more than a hundred men"],
    ai: { name: "knight", level: { think: 100, react: 26, settle: 100, look: 80, warmup: 30 * 60, firstErr: 0.015, noise: 0.0043, learn: 0.65, focus: 0.78, marks: 2, cut: 0.8, cutTries: 9, fire: 0 } },
    rules: {
      goal: { kind: "match" },
      honours: [{ kind: "time", max: 720 }, { kind: "court" }, { kind: "losses", max: 100 }],
      guns: [["longGun", "mortar", "chainShot", "swivel", "swivel", NONE, NONE, NONE], ["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }, { plot: 1, kind: "mill" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }, { plot: 1, kind: "mill" }]],
      gold: [250, 300],
      income: [1.1, 1.1],
      garrison: [4, 4],
      masons: [true, true],
      barracks: [true, true],
      gunnery: [true, true],
      hold: [false, false],
      powder: true,
      waves: [],
      ruins: [],
    },
    shows: { rack: true, army: true, build: true, powder: true, volley: true, eye: true, works: true, rounds: false },
    ride: 0,
  },
];

/** The roads, in the order they are walked: the march's eight sieges, the dry year's five, the lean year's and the tall year's; and the slack year's, which asks for none of those. */
export const ROADS: readonly MarchSiege[][] = [SIEGES, DRY, LEAN, TALL, SLACK];
/** Every siege on every road. */
export const EVERY_SIEGE: readonly MarchSiege[] = ROADS.flat();

/** A siege by its id: one on a road, or a day's ("daily:20809"). */
export function marchSiege(id: string): MarchSiege | null {
  const day = dailyDay(id);
  return day !== null ? dailySiege(day) : EVERY_SIEGE.find((s) => s.id === id) ?? null;
}

/** A fixed hash of a few whole numbers to 0..1 (plain integer arithmetic: the same everywhere). */
function mixed(a: number, b: number): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The pieces a siege's ruins take away before it begins (ids, in order). Same layout and ruins, same pieces, on every machine: plain arithmetic only. */
export function ruinPieces(layout: CastleLayout, ruins: Ruin[]): number[] {
  const S = CASTLE_SHAPE;
  const gone = new Set<number>();
  const list = structureList(layout);
  for (const r of ruins) {
    const own = layout.stones.filter((s) => s.castle === r.castle);
    // Castle 0's middle is the origin; its owner looks out along -z. Castle 1 is turned round.
    const cz = layout.castleZ[r.castle], out = r.castle === 0 ? -1 : 1;
    if ("tower" in r) {
      const t = list[r.castle * 5 + r.tower];
      // Higher towards one side, with a second, smaller unevenness; blocks at the edge come and go.
      const a = mixed(r.seed, 1) * 2 - 1, b = mixed(r.seed, 2) * 2 - 1;
      for (const s of own) {
        const dx = (s.x - t.cx) / t.half, dz = (s.z - t.cz) / t.half;
        if (dx * dx + dz * dz > 1.3 || s.part === "keep" || s.part === "storey" || s.part === "banner") continue;
        const h = r.top + r.rough * (dx * a + dz * b) + r.rough * 0.45 * (dx * dx - dz * dz) + (mixed(s.id, r.seed) - 0.5) * 0.5;
        if (s.y - s.hy >= h) gone.add(s.id);
      }
    } else if ("wall" in r) {
      const from = r.from ?? 0, to = r.to ?? 1, span = 2 * (S.half - S.towerOut);
      for (const s of own) {
        // In its owner's words: x to his right, z towards the back of the castle.
        const x = -s.x * out, z = (s.z - cz) * -out;
        const across = r.wall === "back" ? z : r.wall === "front" ? -z : r.wall === "right" ? x : -x;
        if (across < S.half - 1.6 || across > S.half + 1.6) continue;
        const u = ((r.wall === "back" || r.wall === "front" ? x : z) + S.half - S.towerOut) / span;
        if (u < from || u > to || u < 0 || u > 1) continue;
        const k = Math.floor(u * 9);
        const f = u * 9 - k, wave = mixed(k, r.seed) * (1 - f) + mixed(k + 1, r.seed) * f;
        // It rises back to full height at the ends of the gap.
        const lip = Math.min(1, Math.max(0, Math.min(u - from, to - u) * 9));
        const h = r.top + (wave - 0.5) * 2 * r.rough + (1 - lip) * 2.5 + (mixed(s.id, r.seed) - 0.5) * 0.5;
        if (s.y - s.hy >= h) gone.add(s.id);
      }
    } else if ("gate" in r) {
      for (const s of own) if (s.part === "gate") gone.add(s.id);
    } else {
      const t = list[r.castle * 5 + r.wound];
      for (const s of own) {
        if (s.part !== "tower") continue;
        const dx = s.x - t.cx, dz = (s.z - t.cz) * out;
        if (dx * dx + dz * dz > t.half * t.half * 1.3 || dz < t.half * (r.deep ?? 0.35)) continue;
        // Narrower towards its top.
        const w = (r.wide / 2) * (1 - (0.45 * (s.y - s.hy)) / r.high);
        if (Math.abs(dx) < w && s.y - s.hy < r.high - 0.1) gone.add(s.id);
      }
    }
  }
  return [...gone].sort((a, b) => a - b);
}
