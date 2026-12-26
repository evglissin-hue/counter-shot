// A match between nations (phase 5, 5.4), as options: each side's castle, the
// guns it begins with and the places it may buy more for. What its companies
// are and what things cost it the estate reads from the nation itself.

import { BUILDINGS, MATCH_EMPLACEMENTS, NATIONS, SLOTS_PER_CASTLE, type BuildingKind, type Emplacement, type Nation, type NationName } from "@keepfall/content";
import type { MatchOptions } from "./match";
import { armPlaces } from "./siege";

/** Whose castle a place is in: yours come first (MATCH_EMPLACEMENTS), then the enemy's. */
const castleOf = (id: number): 0 | 1 => (id < SLOTS_PER_CASTLE ? 1 : 0);

/** Both castles' places as these nations have them (the enemy's nation first). */
export function nationPlaces(nations: readonly [NationName, NationName]): Emplacement[] {
  const armed = armPlaces([NATIONS[nations[0]].guns, NATIONS[nations[1]].guns]);
  return armed.map((e, i) => {
    const allowed = [...NATIONS[nations[castleOf(e.id)]].places[e.id % SLOTS_PER_CASTLE]];
    // (An empty place is drawn as the first gun it could have.)
    return e.empty && allowed.length ? { ...e, weapon: allowed.includes(MATCH_EMPLACEMENTS[i].weapon) ? MATCH_EMPLACEMENTS[i].weapon : allowed[0], allowed } : { ...e, allowed };
  });
}

export function nationOptions(seed: number, nations: readonly [NationName, NationName]): MatchOptions {
  return {
    seed,
    plan: false,
    rotate: false,
    nations: [nations[0], nations[1]],
    forts: [NATIONS[nations[0]].fort, NATIONS[nations[1]].fort],
    emplacements: nationPlaces(nations),
  };
}

/** What a building costs a nation (null: whoever everybody was before there were nations). */
export function priceOf(nation: Nation | null, kind: BuildingKind): number {
  return Math.round(BUILDINGS[kind].cost * (nation?.price[kind] ?? 1));
}
