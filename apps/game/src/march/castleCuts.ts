// A castle of each stuff (packages/content/src/forts.ts), for the shields one
// chooses between: cut like the sieges' engravings, on the same plate.

import type { FortName } from "@keepfall/content";
import type { Burin } from "./engrave";
import { boarded, boulders, palisade, rock } from "./props";
import { cut } from "./vignettes";

const FORTS: Record<FortName, (b: Burin) => void> = {
  // Brick on brick: a square keep behind its two towers.
  square: (b) => {
    b.blot("w sky", 66, 46, 54, 30);
    b.hill(26, 72, 46, 9).hill(108, 72, 48, 8).fir(14, 74, 14).oak(121, 75, 13);
    b.keep(54, 72, 20, 46, 9, { windows: 3 }).flag(64, 25, 13, 12);
    b.wall([34, 80], [100, 80], 17).arch(60, 80, 12, 12, true);
    b.drum(24, 81, 17, 31, { windows: 2 }).drum(92, 81, 17, 31, { windows: 2 });
    b.ground(16, 118, 84, 3).tuft(22, 86).tuft(112, 85, 0.9);
  },
  // Rough stones the weight of ten oxen, laid dry, and a round keep.
  cairn: (b) => {
    b.blot("w sky", 66, 46, 54, 30);
    b.hill(24, 73, 50, 12).hill(110, 73, 50, 11);
    boulders(b, [[51, 74], [53, 30], [57, 27], [63, 28.5], [70, 26], [77, 29], [80, 33], [82, 74]], 8);
    b.flag(66, 27, 14, 12);
    boulders(b, [[36, 81], [36, 65], [44, 63], [58, 65], [74, 63.5], [90, 65], [98, 63], [98, 81]], 3);
    b.arch(61, 81, 11, 12);
    boulders(b, [[21, 82], [23, 52], [28, 50], [34, 52], [38, 51], [41, 82]], 5);
    boulders(b, [[91, 82], [94, 51], [99, 52.5], [105, 50], [109, 53], [111, 82]], 5);
    b.ground(14, 120, 85, 3).tuft(18, 87).tuft(116, 86);
    rock(b, [46, 88.6], 7, 5.4);
    rock(b, [84, 89.4], 8, 6, 0.3);
  },
  // A palisade, and an oak tower.
  hold: (b) => {
    b.blot("w sky", 66, 46, 54, 30);
    b.hill(26, 72, 48, 9).hill(108, 72, 46, 9).fir(112, 75, 19).fir(120, 77, 15).fir(12, 75, 17);
    boarded(b, 53, 72, 24, 31);
    b.flag(65, 26, 13, 12);
    palisade(b, 22, 108, 82, 17.6, [60.4, 71.8]);
    b.arch(60.5, 82, 11.4, 13);
    b.ground(14, 118, 85, 3).tuft(24, 88).tuft(104, 87);
  },
  // (5.5: the same, until somebody has cut its rigging.)
  rigged: (b) => FORTS.hold(b),
};

/** The small picture of a castle, coloured where it stands in something that is `won` (pages.css). */
export const fortCut = (fort: FortName): string => cut(`fort ${fort}`, FORTS[fort]);
