// The gunners' duel (phase 5, 5.6): an ordinary match with everything but the
// guns left out, all of it as options: no gold, so nothing is built or bought;
// no barracks, garrison or masons, so nobody comes and nothing is mended; no
// powder to run out of; guns nobody rides stay silent; and time is called
// after five minutes. What ends it and how a level match is settled are the
// match's own rules (the banner, then the floors under it, then the masonry).

import { DUEL } from "@keepfall/content";
import type { MatchOptions } from "./match";
import { armPlaces } from "./siege";

export function duelOptions(seed: number): MatchOptions {
  return {
    seed,
    plan: false,
    rotate: false,
    barracks: false,
    garrison: false,
    masons: false,
    gunnery: false,
    powder: false,
    gold: false,
    emplacements: armPlaces([DUEL.guns, DUEL.guns]),
    startBuildings: [[], []],
    timeLimitTick: DUEL.seconds * 60,
  };
}
