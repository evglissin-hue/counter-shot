// The match's economy and clock, as data. Phase 2 M1 has only the keep's own
// income; mills, bounties, masonry and trick shots join in M3. Since M4 gold
// pays for repairs (see siege.ts).

import { KEEP_STOREYS, type Stone } from "./castle";
import type { WeaponKind } from "./weapons";

/** Is this piece part of a keep (its walls, its floors, its battlements)? */
export function isKeepPiece(s: Stone): boolean {
  return s.castle !== 2 && (s.part === "keep" || s.part === "storey" || s.part === "floor" || (s.part === "merlon" && s.course === KEEP_STOREYS[KEEP_STOREYS.length - 1]));
}

export const MATCH = {
  /** Gold each castle starts with. */
  startGold: 150,
  /** Gold a standing keep earns its castle every `incomeEvery` ticks, where none comes by road (5.2: else PAY.keep, and the wagons bring the rest). */
  keepIncome: 5,
  incomeEvery: 60,
  /** Sudden death starts here: income doubles and every gun reloads in `suddenReload` of its time. */
  suddenDeathTick: 15 * 60 * 60,
  suddenIncome: 2,
  suddenReload: 0.6,
  /** Time is called here (25:00): the keep with more floors under its banner wins (see Match). */
  timeLimitTick: 25 * 60 * 60,
  /**
   * 3.7: how much truer and faster the guns nobody rides are served in an ordinary match (a siege of the march has its own:
   * SiegeRules.keen, 1 unless given). At 1 some six of a wave of eight reach a gate nobody watches, at 1.25 some four, at
   * 1.5 two, at 2 none: the gunner's own shots are to decide, so it is 1.
   */
  keen: 1,
  /**
   * 3.7: ticks a courtyard must be held to storm it in an ordinary match (a siege of the march: STORM.hold, 20 s). A castle
   * with no men left still shells its own yard every 12 s: one good shell in 20 s, two or three in 30. 5.9: forty, so that a
   * battle lasts, and so that whoever is at the great gun can come back and do something about it.
   */
  hold: 40 * 60,
} as const;

/**
 * Gold a team earns besides its income (phase 2 M3). Every enemy minion
 * knocked down pays a bounty, whatever knocked him down; enemy masonry
 * brought down pays a gold for every `masonryPer` pieces (the keep's count
 * `keepWeight` times). Trick shots pay only for shots a gunner fires himself.
 */
export const GOLD = {
  bounty: 4,
  masonryPer: 4,
  keepWeight: 2,
  trick: {
    /** A ball that glanced off stone, then knocked a minion down. */
    ricochet: 15,
    /** An enemy knocked down by his own castle's masonry falling. */
    collapse: 10,
    /**
     * One shot, at least `multiMin` enemies down (by the gun that fired it):
     * `multiPer` a man. A shell in the middle of a wave downs most of it by
     * design, so the mortar needs more for a trick. A shot's tally closes
     * `multiWait` ticks after its last knockdown.
     */
    multiMin: { longGun: 3, chainShot: 3, swivel: 4, mortar: 6, trebuchet: 3, catapult: 5, giant: 3, bombard: 3, springald: 3, harpoon: 3 } as Record<WeaponKind, number>,
    multiPer: 5,
    multiWait: 45,
    /** A shot whose first touch is the enemy keep. */
    keep: 10,
  },
  /** An enemy gun knocked out (after M5), whatever did it: its tower brought down, a ball, a chain shot, a shell. */
  silenced: 20,
} as const;

/** Kinds of earnings, for the page's feed (MatchInfo.earned). */
export const enum Earn {
  Income = 0,
  Bounty = 1,
  Masonry = 2,
  Ricochet = 3,
  Collapse = 4,
  MultiKill = 5,
  KeepHit = 6,
  /** An enemy gun knocked out (after M5). Not a trick shot: the end screen counts guns silenced on their own. */
  Silenced = 7,
  /** 5.2: a wagon unloaded at your gate (your own, or one of theirs brought home), and one broken on the road while they had it. */
  Pay = 8,
  Wagon = 9,
}
