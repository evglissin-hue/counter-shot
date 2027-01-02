// The nations (phase 5, 5.4), as data: two peoples who go about the same
// business in opposite ways. A nation is a castle, what may stand in each of
// its places, who walks in its companies, what things cost it, and where its
// gold goes when its captain says men, guns or walls. The rules read it where
// a match says which side is which (MatchOptions.nations); where it does not,
// both sides are what they were before there were nations.
//
// - The Ashwright, the shooters: brick, good crews, three guns that are three
//   different things and one great engine that needs no powder, once they have put it together. Their men are few and dear to them.
//   They want you at a distance.
// - The Graniteborn, the army: rough stone, bigger companies, cheaper
//   barracks that take their time, and with every third company somebody
//   eight metres tall. They have no long gun and do not see the point of one.
//   They want to be at your wall.
// - The third (5.5; its name is ROPE_NAME below, and nowhere else), rope and
//   spring: a castle of whole trees, not a grain of powder, small companies
//   that come often and run. They nail men to the ground, and what they get a
//   harpoon into they pull: a stone out of a wall, a gun off it, a giant off
//   his feet, a keep over. And everything they have burns.
//
// Starting numbers for tuning: everything here is data.

import type { AiStep } from "./ai";
import type { MixName, UnitKind } from "./army";
import { BUILDINGS, type BuildingKind } from "./buildings";
import type { FortName } from "./forts";
import { PURSE, type PurseLine, type Wish } from "./purse";
import type { WeaponKind } from "./weapons";

export type NationName = "ashwright" | "graniteborn" | "rope";
export const NATION_NAMES: NationName[] = ["ashwright", "graniteborn", "rope"];
/** What the nation of rope is called: a working name, for Evgeny and Kat to choose. It is written here and nowhere else. */
export const ROPE_NAME = "The Ropewalkers";

export interface Nation {
  name: NationName;
  title: string;
  /** Who they are, in two or three words, and in a line. */
  kind: string;
  blurb: string;
  fort: FortName;
  /**
   * The gun in each of its places when a match begins (null: none), and what may be bought for a place that is empty (nothing,
   * since December 28: three or four guns, and the one on the hill for whoever takes it. Never more than five to look after).
   */
  guns: ReadonlyArray<WeaponKind | null>;
  places: ReadonlyArray<ReadonlyArray<WeaponKind>>;
  /** Places whose gun is the garrison's: its crew looks after the ground before the gate by itself, and the captain has no key for it. */
  garrison: ReadonlyArray<number>;
  /** A gun it begins with that takes so long to put together (ticks) before it can be used at all. */
  rigs: Partial<Record<WeaponKind, number>>;
  /** Who is in a barracks' company, by its mix, rank by rank from the front. */
  companies: Record<MixName, UnitKind[]>;
  /** How long its barracks take over a company (ticks; WAVES.every where nations are not spoken of). */
  muster: number;
  /** A building costs it this share of the price. */
  price: Partial<Record<BuildingKind, number>>;
  /** Every so many of a barracks' companies a giant walks with (0: never), from its so manieth on; and the most of them about at once. */
  giants: { every: number; from: number; most: number };
  /** Where its gold goes. */
  purse: Record<PurseLine, readonly Wish[]>;
  /** Does it make, keep and carry powder? (Without: no magazine, no boys with kegs, nothing to run out of. The great gun on the hill asks nobody.) */
  powder: boolean;
  /** What stands in its yard when a battle begins (null: what stands in everybody's). */
  start: ReadonlyArray<{ plot: number; kind: BuildingKind }> | null;
  /** How its soldiers differ from anybody's: how much faster they go, and how often a blow of theirs tells, as multiples. */
  men: { speed: number; hit: number };
  /** Its companies bring something to climb with from their so manieth on, and then every so many; and is that a rope with a hook, and not a ladder? */
  climbs: { from: number; every: number; rope: boolean } | null;
  /** What the AI builds and buys, by its level. */
  plans: Record<"squire" | "knight" | "warlord", AiStep[]> | null;
}

const pikes = (n: number): UnitKind[] => Array.from({ length: n }, () => "pikeman" as UnitKind);
const NONE = null;
const FIRST: Wish[] = [{ have: "magazine", n: 1 }];
/** What is left for the Graniteborn once a list's own things are had. */
const ROCK_REST: Wish[] = [
  { have: "barracks", n: 2 }, { have: "barracks", n: 3 }, { have: "mill", n: 1 }, { have: "foundry", n: 1 }, { better: "canister" }, { have: "spotter", n: 1 },
  // (Then more of the tall ones, and when no more of those will come, companies.)
  { hire: "giant" }, { hire: "company" },
];

/** ... and for the nation of rope. */
const ROPE_REST: Wish[] = [
  { have: "barracks", n: 2 }, { have: "foundry", n: 1 }, { better: "doubleRope" }, { have: "barracks", n: 3 }, { better: "steelArms" }, { have: "spotter", n: 1 },
  { hire: "company" },
];

export const NATIONS: Record<NationName, Nation> = {
  ashwright: {
    name: "ashwright",
    title: "The Ashwright",
    kind: "the shooters",
    blurb: "Good guns, good crews, and a great engine that needs no powder. Keep them at a distance.",
    fort: "square",
    guns: ["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE, "trebuchet", "bombard"],
    rigs: { trebuchet: 120 * 60 },
    places: [["longGun"], ["mortar"], ["chainShot"], ["swivel"], [], [], [], [], ["trebuchet"], []],
    // The swivel on the front left tower: nobody rides it, and it never sleeps.
    garrison: [3],
    companies: {
      pikemen: pikes(8),
      breach: [...pikes(4), "sapper", ...pikes(2), "sapper"],
      volley: [...pikes(4), "musketeer", "pikeman", "musketeer", "musketeer"],
      mixed: [...pikes(4), "sapper", "musketeer", "musketeer", "sapper"],
    },
    muster: 25 * 60,
    price: {},
    powder: true,
    start: null,
    men: { speed: 1, hit: 1 },
    climbs: null,
    giants: { every: 0, from: 0, most: 0 },
    purse: {
      men: PURSE.men,
      guns: PURSE.guns,
      walls: PURSE.walls,
    },
    plans: {
      squire: [
        { kind: "build", plot: 1, building: "mill", after: 60 },
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "centre", after: 180 },
        { kind: "build", plot: 3, building: "foundry", after: 330 },
        { kind: "upgrade", slot: 0, upgrade: "heavyShot", after: 420 },
        { kind: "build", plot: 4, building: "mill", after: 540 },
      ],
      knight: [
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "left", after: 45 },
        { kind: "build", plot: 1, building: "mill", after: 170 },
        { kind: "build", plot: 3, building: "foundry", after: 230 },
        { kind: "upgrade", slot: 0, upgrade: "heavyShot" },
        { kind: "upgrade", slot: 1, upgrade: "quickLoader", after: 300 },
        { kind: "build", plot: 7, building: "spotter", after: 340 },
        { kind: "upgrade", slot: 2, upgrade: "longChain", after: 390 },
        { kind: "upgrade", slot: 3, upgrade: "canister", after: 420 },
      ],
      warlord: [
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "left", after: 20 },
        { kind: "build", plot: 1, building: "mill", after: 60 },
        { kind: "build", plot: 3, building: "foundry", after: 110 },
        { kind: "upgrade", slot: 1, upgrade: "quickLoader" },
        { kind: "upgrade", slot: 0, upgrade: "heavyShot" },
        { kind: "build", plot: 7, building: "spotter", after: 220 },
        { kind: "upgrade", slot: 2, upgrade: "longChain" },
        { kind: "upgrade", slot: 3, upgrade: "canister" },
      ],
    },
  },
  graniteborn: {
    name: "graniteborn",
    title: "The Graniteborn",
    kind: "the army",
    blurb: "Big companies, few guns, and giants who take a wall apart by hand. Get to it.",
    fort: "cairn",
    guns: ["swivel", NONE, "catapult", "longGun", NONE, NONE, NONE, NONE, NONE, "bombard"],
    rigs: {},
    places: [["swivel"], [], ["catapult"], ["longGun"], [], [], [], [], [], []],
    garrison: [],
    companies: { pikemen: pikes(12), breach: pikes(12), volley: pikes(12), mixed: pikes(12) },
    muster: 32 * 60,
    price: { barracks: 0.8 },
    powder: true,
    start: null,
    men: { speed: 1, hit: 1 },
    climbs: null,
    giants: { every: 3, from: 2, most: 2 },
    purse: {
      men: [...FIRST, { have: "barracks", n: 2 }, { have: "barracks", n: 3 }, { have: "mill", n: 1 }, ...ROCK_REST],
      guns: [...FIRST, { have: "mill", n: 1 }, { have: "foundry", n: 1 }, { better: "canister" }, { have: "spotter", n: 1 }, ...ROCK_REST],
      walls: [...FIRST, { have: "barracks", n: 2 }, { have: "mill", n: 1 }, { have: "spotter", n: 1 }, ...ROCK_REST],
    },
    plans: {
      squire: [
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "centre", after: 80 },
        { kind: "build", plot: 4, building: "mill", after: 170 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "left", after: 330 },
      ],
      knight: [
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "left", after: 45 },
        { kind: "build", plot: 4, building: "mill", after: 130 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "right", after: 210 },
        { kind: "build", plot: 3, building: "foundry", after: 310 },
        { kind: "upgrade", slot: 0, upgrade: "canister" },
        { kind: "build", plot: 7, building: "spotter", after: 400 },
      ],
      warlord: [
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "left" },
        { kind: "build", plot: 4, building: "mill", after: 80 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "right", after: 120 },
        { kind: "build", plot: 3, building: "foundry", after: 170 },
        { kind: "upgrade", slot: 0, upgrade: "canister" },
        { kind: "build", plot: 7, building: "spotter", after: 220 },
      ],
    },
  },
  rope: {
    name: "rope",
    title: ROPE_NAME,
    kind: "rope and spring",
    blurb: "No powder at all. They nail men down and pull castles over. Quick, clever, and everything they have burns.",
    fort: "rigged",
    guns: ["springald", NONE, "catapult", "springald", NONE, NONE, NONE, NONE, "harpoon", "bombard"],
    // (The harpoon is soon up: a frame, a drum and a rope.)
    rigs: { harpoon: 30 * 60 },
    places: [["springald"], [], ["catapult"], ["springald"], [], [], [], [], ["harpoon"], []],
    // The springald on the front left tower is the garrison's, as the swivel is the Ashwright's.
    garrison: [3],
    companies: {
      pikemen: pikes(6),
      // (No powder, no kegs: whoever would carry one brings a rope.)
      breach: pikes(6),
      volley: [...pikes(4), "musketeer", "musketeer"],
      mixed: [...pikes(4), "musketeer", "musketeer"],
    },
    muster: 18 * 60,
    price: { barracks: 0.75, foundry: 0.8 },
    powder: false,
    start: [{ plot: 0, kind: "barracks" }],
    men: { speed: 1.28, hit: 0.95 },
    climbs: { from: 1, every: 2, rope: true },
    giants: { every: 0, from: 0, most: 0 },
    purse: {
      men: [{ have: "barracks", n: 2 }, { have: "barracks", n: 3 }, ...ROPE_REST],
      guns: [{ have: "foundry", n: 1 }, { better: "doubleRope" }, { better: "steelArms" }, { have: "spotter", n: 1 }, ...ROPE_REST],
      walls: [{ have: "barracks", n: 2 }, { have: "spotter", n: 1 }, { prop: "front" }, ...ROPE_REST],
    },
    plans: {
      squire: [
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "centre", after: 120 },
        { kind: "build", plot: 3, building: "foundry", after: 300 },
        { kind: "upgrade", slot: 8, upgrade: "doubleRope", after: 400 },
      ],
      knight: [
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "left", after: 40 },
        { kind: "build", plot: 3, building: "foundry", after: 150 },
        { kind: "upgrade", slot: 8, upgrade: "doubleRope" },
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "right", after: 240 },
        { kind: "upgrade", slot: 0, upgrade: "steelArms", after: 300 },
        { kind: "build", plot: 7, building: "spotter", after: 340 },
      ],
      warlord: [
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "left", after: 15 },
        { kind: "build", plot: 3, building: "foundry", after: 80 },
        { kind: "upgrade", slot: 8, upgrade: "doubleRope" },
        { kind: "upgrade", slot: 0, upgrade: "steelArms" },
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "right", after: 160 },
        { kind: "build", plot: 7, building: "spotter", after: 220 },
      ],
    },
  },
};

/** What a building costs a nation (null: whoever everybody was before there were nations). */
export function priceOf(nation: Nation | null | undefined, kind: BuildingKind): number {
  return Math.round(BUILDINGS[kind].cost * (nation?.price[kind] ?? 1));
}

const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
/** What a building does for a nation, in a line: a barracks sends what that nation's barracks send. */
export function sayOf(nation: Nation | null | undefined, kind: BuildingKind): string {
  if (!nation || kind !== "barracks") return BUILDINGS[kind].blurb;
  return `${NUMBERS[nation.companies.pikemen.length]} men every ${Math.round(nation.muster / 60)} seconds, by the road you choose`;
}
