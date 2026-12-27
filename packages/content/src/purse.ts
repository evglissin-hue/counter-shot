// Where a castle's gold goes when its captain has better things to do (the
// owner, December 25: "building aspects are a bit overwhelming"). He says one
// of three words, men, guns or walls, and the gold is spent as it comes on the
// first thing in that word's list the castle does not have yet. Every list
// ends with everything there is to build, and after that with men (HIRE), of
// whom there is always one company more to be had: so gold never lies about.
// Tools and pages read it; the match knows only the inputs that come of it,
// and what a hiring costs.

import type { BuildingKind } from "./buildings";
import type { ButtressFace } from "./structure";
import type { MixName } from "./army";
import type { UpgradeKind, WeaponKind } from "./weapons";

export type PurseLine = "men" | "guns" | "walls";
export const PURSE_LINES: readonly PurseLine[] = ["men", "guns", "walls"];

/** Whom gold hires: a company as large as a barracks sends, at the gate at once; or one more giant, where a nation has them. */
export type HireKind = "company" | "giant";
export const HIRE_KINDS: readonly HireKind[] = ["company", "giant"];
/** What a hiring costs (gold), how long after one the next may follow (ticks), and with how many giants of its own about a side is told there is no other to be had. */
export const HIRE = { price: { company: 120, giant: 300 } as Record<HireKind, number>, every: 20 * 60, tall: 3 } as const;

/** One thing to have: so many of a building, so many of a gun, an upgrade on the first gun that can take it, a pier against a face of the keep. Or a hiring, which can be had again and again: a list ends with one. */
export type Wish = { have: BuildingKind; n: number } | { gun: WeaponKind; n: number } | { better: UpgradeKind } | { prop: ButtressFace } | { hire: HireKind };

/** What everybody needs before anything else: somewhere to keep the powder (it is built from the start; this puts it back). */
const FIRST: Wish[] = [{ have: "magazine", n: 1 }];
/** What is left once a list's own things are had. */
const REST: Wish[] = [
  { have: "barracks", n: 2 },
  { have: "mill", n: 1 },
  { have: "foundry", n: 1 },
  { gun: "swivel", n: 2 },
  { gun: "mortar", n: 2 },
  { better: "quickLoader" },
  { better: "heavyShot" },
  { have: "spotter", n: 1 },
  { have: "barracks", n: 3 },
  { gun: "longGun", n: 2 },
  { gun: "chainShot", n: 2 },
  { prop: "front" },
  { better: "canister" },
  { better: "longChain" },
  { better: "heavyShell" },
  { better: "rifled" },
  { prop: "left" },
  { prop: "right" },
  { prop: "back" },
  { hire: "company" },
];

export const PURSE: Record<PurseLine, readonly Wish[]> = {
  men: [...FIRST, { have: "barracks", n: 2 }, { have: "mill", n: 1 }, { have: "barracks", n: 3 }, ...REST],
  guns: [...FIRST, { have: "mill", n: 1 }, { gun: "swivel", n: 2 }, { have: "foundry", n: 1 }, { better: "quickLoader" }, { gun: "mortar", n: 2 }, { better: "heavyShot" }, { gun: "longGun", n: 2 }, { gun: "chainShot", n: 2 }, ...REST],
  walls: [...FIRST, { have: "mill", n: 1 }, { prop: "front" }, { have: "barracks", n: 2 }, { have: "spotter", n: 1 }, { prop: "left" }, { prop: "right" }, { gun: "swivel", n: 2 }, ...REST],
};

/** What the second and the third barracks of a castle send, so that the companies are not all alike (the first sends pikes). */
export const PURSE_MIX: readonly MixName[] = ["pikemen", "breach", "volley"];

/** Plots a new building takes first: the back ones, out of the enemy's easy reach, then the sides, then the front. */
export const PLOT_ORDER: readonly number[] = [6, 7, 4, 5, 2, 3, 1, 0];
