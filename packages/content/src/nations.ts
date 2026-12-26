// The nations (phase 5, 5.4), as data: two peoples who go about the same
// business in opposite ways. A nation is a castle, what may stand in each of
// its places, who walks in its companies, what things cost it, and where its
// gold goes when its captain says men, guns or walls. The rules read it where
// a match says which side is which (MatchOptions.nations); where it does not,
// both sides are what they were before there were nations.
//
// - The Ashwright, the shooters: brick, good crews, five kinds of gun and one
//   great engine that needs no powder. Their men are few and dear to them.
//   They want you at a distance.
// - The Graniteborn, the army: rough stone, companies half as big again,
//   barracks for two thirds of the price, and with every third company
//   somebody eight metres tall. They have no long gun and do not see the point
//   of one. They want to be at your wall.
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
  /** Who is in a barracks' company, by its mix, rank by rank from the front. */
  companies: Record<MixName, UnitKind[]>;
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
  { have: "barracks", n: 2 }, { have: "barracks", n: 3 }, { have: "mill", n: 1 }, { gun: "swivel", n: 2 }, { have: "foundry", n: 1 }, { better: "quickLoader" }, { gun: "mortar", n: 2 }, { have: "spotter", n: 1 }, { gun: "swivel", n: 3 },
  { better: "canister" }, { better: "heavyShell" },
];

export const NATIONS: Record<NationName, Nation> = {
  ashwright: {
    name: "ashwright",
    title: "The Ashwright",
    kind: "the shooters",
    blurb: "Good guns, good crews, and a great engine that needs no powder. Keep them at a distance.",
    fort: "square",
    guns: ["longGun", "mortar", "chainShot", "swivel", NONE, NONE, NONE, NONE, NONE, "longGun"],
    places: [["longGun"], ["mortar"], ["chainShot"], ["swivel"], ["longGun", "chainShot", "swivel"], ["longGun", "chainShot", "swivel"], ["longGun", "chainShot", "swivel"], ["mortar"], ["trebuchet"], []],
    companies: {
      pikemen: pikes(8),
      breach: [...pikes(4), "sapper", ...pikes(2), "sapper"],
      volley: [...pikes(4), "musketeer", "pikeman", "musketeer", "musketeer"],
      mixed: [...pikes(4), "sapper", "musketeer", "musketeer", "sapper"],
    },
    price: {},
    giants: { every: 0, from: 0, most: 0 },
    purse: {
      men: PURSE.men,
      guns: [...FIRST, { have: "mill", n: 1 }, { gun: "swivel", n: 2 }, { gun: "trebuchet", n: 1 }, ...PURSE.guns.slice(3)],
      walls: PURSE.walls,
    },
    plans: null,
  },
  graniteborn: {
    name: "graniteborn",
    title: "The Graniteborn",
    kind: "the army",
    blurb: "Big companies, cheap barracks, and giants who take a wall apart by hand. Get to it.",
    fort: "cairn",
    guns: ["swivel", "mortar", "catapult", "catapult", NONE, NONE, NONE, NONE, NONE, "longGun"],
    places: [["swivel"], ["mortar"], ["catapult"], ["catapult"], ["swivel"], ["swivel"], ["swivel"], ["mortar"], [], []],
    companies: { pikemen: pikes(12), breach: pikes(12), volley: pikes(12), mixed: pikes(12) },
    price: { barracks: 2 / 3 },
    giants: { every: 3, from: 2, most: 2 },
    purse: {
      men: [...FIRST, { have: "barracks", n: 2 }, { have: "barracks", n: 3 }, { have: "mill", n: 1 }, ...ROCK_REST],
      guns: [...FIRST, { gun: "swivel", n: 2 }, { have: "mill", n: 1 }, { gun: "swivel", n: 3 }, { have: "foundry", n: 1 }, { better: "quickLoader" }, { gun: "mortar", n: 2 }, ...ROCK_REST],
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
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "left", after: 15 },
        { kind: "build", plot: 4, building: "mill", after: 80 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "right", after: 140 },
        { kind: "buy", slot: 4, weapon: "swivel", after: 200 },
        { kind: "build", plot: 3, building: "foundry", after: 260 },
        { kind: "upgrade", slot: 1, upgrade: "quickLoader" },
        { kind: "build", plot: 7, building: "spotter", after: 320 },
        { kind: "buy", slot: 7, weapon: "mortar", after: 360 },
        { kind: "buy", slot: 5, weapon: "swivel" },
      ],
      warlord: [
        { kind: "build", plot: 1, building: "barracks", mix: "pikemen", route: "left" },
        { kind: "build", plot: 4, building: "mill", after: 40 },
        { kind: "build", plot: 2, building: "barracks", mix: "pikemen", route: "right", after: 60 },
        { kind: "build", plot: 3, building: "foundry", after: 120 },
        { kind: "upgrade", slot: 1, upgrade: "quickLoader" },
        { kind: "buy", slot: 7, weapon: "mortar", after: 170 },
        { kind: "build", plot: 7, building: "spotter", after: 200 },
        { kind: "buy", slot: 4, weapon: "swivel" },
        { kind: "upgrade", slot: 7, upgrade: "heavyShell" },
        { kind: "buy", slot: 5, weapon: "swivel" },
      ],
    },
  },
};

/** What a building costs a nation (null: whoever everybody was before there were nations). */
export function priceOf(nation: Nation | null | undefined, kind: BuildingKind): number {
  return Math.round(BUILDINGS[kind].cost * (nation?.price[kind] ?? 1));
}
