// The gunners' duel (phase 5, 5.6): two castles, four guns each and five
// minutes. No gold, no companies, no masons, nothing to build: whoever brings
// the other's banner down first has won, and when the bell goes it is the keep
// with more floors under its banner, then the one that lost less of its stone.
// It is the shortest way to the guns, for an evening with one friend or a
// quarter of an hour alone.

import type { Difficulty } from "./ai";
import type { WeaponKind } from "./weapons";

const NONE = null;

export const DUEL = {
  /** Seconds to the bell. */
  seconds: 300,
  /** The last so many of them are counted out loud (the page). */
  last: 30,
  /**
   * The gun in each of a castle's places, the same for both sides: a long gun over the gate, the mortar in its pit, a
   * second long gun on the front right tower (a wider view, and it goes where its tower goes), and a trebuchet on the
   * meadow before the gate, where everything can reach it.
   */
  guns: ["longGun", "mortar", "longGun", NONE, NONE, NONE, NONE, NONE, "trebuchet"] as (WeaponKind | null)[],
  /** Who holds the other castle, in a line (the levels' own lines speak of gold and masons). */
  blurbs: {
    squire: "Slow to aim, slow to learn, and he lets go of the sling when he remembers to. The place to start.",
    knight: "A fair gunner. He corrects every shot, and he has a grudge against engines.",
    warlord: "He has your range by the second shot. Put his guns out before he puts out yours.",
  } as Record<Difficulty, string>,
} as const;
