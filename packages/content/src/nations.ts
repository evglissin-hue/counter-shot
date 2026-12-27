// The nations (phase 5, 5.4), as data: two peoples who go about the same
// business in opposite ways. A nation is a castle, what may stand in each of
// its places, who walks in its companies, what things cost it, and where its
// gold goes when its captain says men, guns or walls. The rules read it where
// a match says which side is which (MatchOptions.nations); where it does not,
// both sides are what they were before there were nations.
//
// - The Ashwright, the shooters: brick, good crews, four kinds of gun and one
//   great engine that needs no powder, once they have put it together. Their men are few and dear to them.
//   They want you at a distance.
// - The Graniteborn, the army: rough stone, bigger companies, cheaper
//   barracks that take their time, and with every third company somebody
//   eight metres tall. They have no long gun and do not see the point of one.
//   They want to be at your wall.
//
// Starting numbers for tuning: everything here is data.

import type { AiStep } from "./ai";
import type { MixName, UnitKind } from "./army";
import { BUILDINGS, type BuildingKind } from "./buildings";
import type { FortName } from "./forts";
import { PURSE, type PurseLine, type Wish } from "./purse";
import type { WeaponKind } from "./weapons";

export type NationName = "ashwright" | "graniteborn";
export const NATION_NAMES: NationName[] = ["ashwright", "graniteborn"];

export interface Nation {
  name: NationName;
  title: string;
  /** Who they are, in two or three words, and in a line. */
  kind: string;
  blurb: string;
  fort: FortName;
  /** The gun in each of its places when a match begins (null: none), and what may be bought for a place that is empty. */
  guns: ReadonlyArray<WeaponKind | null>;
  places: ReadonlyArray<ReadonlyArray<WeaponKind>>;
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
  /** What the AI builds and buys, by its level. */
  plans: Record<"squire" | "knight" | "warlord", AiStep[]> | null;
}

const pikes = (n: number): UnitKind[] => Array.from({ length: n }, () => "pikeman" as UnitKind);
const NONE = null;
const FIRST: Wish[] = [{ have: "magazine", n: 1 }];
/** What is left for the Graniteborn once a list's own things are had. */
const ROCK_REST: Wish[] = [
  { have: "barracks", n: 2 }, { have: "barracks", n: 3 }, { have: "mill", n: 1 }, { gun: "swivel", n: 2 }, { have: "foundry", n: 1 }, { better: "canister" }, { have: "spotter", n: 1 }, { gun: "swivel", n: 3 }, { gun: "swivel", n: 4 },
  // (Then more of the tall ones, and when no more of those will come, companies.)
  { hire: "giant" }, { hire: "company" },
];

export const NATIONS: Record<NationName, Nation> = {
  ashwright: {
    name: "ashwright",
    title: "The Ashwright",
    kind: "the shooters",
    blurb: "Good guns, good crews, and a great engine that needs no powder. Keep them at a distance.",
    fort: "square",
    guns: ["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE, "trebuchet", "longGun"],
    rigs: { trebuchet: 120 * 60 },
    places: [["longGun"], ["mortar"], ["chainShot"], ["swivel"], ["longGun", "chainShot", "swivel"], ["longGun", "chainShot", "swivel"], ["longGun", "chainShot", "swivel"], ["mortar"], ["trebuchet"], []],
    companies: {
      pikemen: pikes(8),
      breach: [...pikes(4), "sapper", ...pikes(2), "sapper"],
      volley: [...pikes(4), "musketeer", "pikeman", "musketeer", "musketeer"],
      mixed: [...pikes(4), "sapper", "musketeer", "musketeer", "sapper"],
    },
    muster: 25 * 60,
    price: {},
    giants: { every: 0, from: 0, most: 0 },
    purse: {
      men: PURSE.men,
      guns: PURSE.guns,
      walls: PURSE.walls,
    },
    plans: {
      squire: [
        { kind: "build", plot: 1, building: "mill", after: 60 },
        { kind: "buy", slot: 4, weapon: "swivel", after: 140 },
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "centre", after: 220 },
        { kind: "buy", slot: 5, weapon: "chainShot", after: 340 },
        { kind: "build", plot: 4, building: "mill", after: 540 },
      ],
      knight: [
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "left", after: 45 },
        { kind: "build", plot: 1, building: "mill", after: 170 },
        { kind: "buy", slot: 4, weapon: "chainShot", after: 210 },
        { kind: "buy", slot: 5, weapon: "swivel", after: 250 },
        { kind: "build", plot: 3, building: "foundry", after: 300 },
        { kind: "upgrade", slot: 0, upgrade: "heavyShot" },
        { kind: "build", plot: 7, building: "spotter", after: 340 },
        { kind: "buy", slot: 7, weapon: "mortar", after: 390 },
        { kind: "upgrade", slot: 1, upgrade: "quickLoader" },
        { kind: "buy", slot: 6, weapon: "longGun", after: 600 },
      ],
      warlord: [
        { kind: "build", plot: 2, building: "barracks", mix: "volley", route: "left", after: 20 },
        { kind: "build", plot: 1, building: "mill", after: 60 },
        { kind: "buy", slot: 4, weapon: "chainShot", after: 90 },
        { kind: "build", plot: 3, building: "foundry", after: 130 },
        { kind: "upgrade", slot: 1, upgrade: "quickLoader" },
        { kind: "build", plot: 7, building: "spotter", after: 220 },
        { kind: "upgrade", slot: 0, upgrade: "heavyShot" },
        { kind: "buy", slot: 5, weapon: "swivel" },
        { kind: "buy", slot: 6, weapon: "longGun", after: 330 },
        { kind: "buy", slot: 7, weapon: "mortar" },
        { kind: "upgrade", slot: 6, upgrade: "rifled" },
      ],
    },
  },
  graniteborn: {
    name: "graniteborn",
    title: "The Graniteborn",
    kind: "the army",
    blurb: "Big companies, few guns, and giants who take a wall apart by hand. Get to it.",
    fort: "cairn",
    guns: ["swivel", NONE, "catapult", "catapult", NONE, NONE, NONE, NONE, NONE, "longGun"],
    rigs: {},
    places: [["swivel"], [], ["catapult"], ["catapult"], ["swivel"], ["swivel"], ["swivel"], [], [], []],
    companies: { pikemen: pikes(12), breach: pikes(12), volley: pikes(12), mixed: pikes(12) },
    muster: 32 * 60,
    price: { barracks: 0.8 },
    giants: { every: 3, from: 2, most: 2 },
    purse: {
      men: [...FIRST, { have: "barracks", n: 2 }, { have: "barracks", n: 3 }, { have: "mill", n: 1 }, ...ROCK_REST],
      guns: [...FIRST, { gun: "swivel", n: 2 }, { have: "mill", n: 1 }, { gun: "swivel", n: 3 }, { have: "foundry", n: 1 }, { better: "canister" }, { gun: "swivel", n: 4 }, ...ROCK_REST],
      walls: [...FIRST, { have: "barracks", n: 2 }, { have: "mill", n: 1 }, { have: "spotter", n: 1 }, { gun: "swivel", n: 2 }, ...ROCK_REST],
    },
    plans: {
      squire: [
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "centre", after: 80 },
        { kind: "build", plot: 4, building: "mill", after: 170 },
        { kind: "buy", slot: 4, weapon: "swivel", after: 260 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "left", after: 380 },
        { kind: "buy", slot: 5, weapon: "swivel", after: 480 },
      ],
      knight: [
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "left", after: 45 },
        { kind: "buy", slot: 4, weapon: "swivel", after: 110 },
        { kind: "build", plot: 4, building: "mill", after: 150 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "right", after: 240 },
        { kind: "buy", slot: 5, weapon: "swivel", after: 300 },
        { kind: "build", plot: 3, building: "foundry", after: 340 },
        { kind: "upgrade", slot: 0, upgrade: "canister" },
        { kind: "build", plot: 7, building: "spotter", after: 400 },
      ],
      warlord: [
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "left" },
        { kind: "buy", slot: 4, weapon: "swivel", after: 60 },
        { kind: "build", plot: 4, building: "mill", after: 90 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "right", after: 120 },
        { kind: "build", plot: 3, building: "foundry", after: 170 },
        { kind: "upgrade", slot: 0, upgrade: "canister" },
        { kind: "build", plot: 7, building: "spotter", after: 220 },
        { kind: "buy", slot: 5, weapon: "swivel" },
        { kind: "buy", slot: 6, weapon: "swivel" },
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
