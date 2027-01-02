// A castle of each stuff (packages/content/src/forts.ts), for the shields one
// chooses between: cut like the sieges' engravings, on the same plate.

import type { FortName } from "@keepfall/content";
import type { Burin, Pt } from "./engrave";
import { boarded, boulders, crib, palisade, rock, slung } from "./props";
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
  // Theirs: towers and a keep of logs laid crosswise, and all of it rigged like a ship, with a mast, its yard and stays, shrouds down to the wall and a spar to hoist by.
  rigged: (b) => {
    b.blot("w sky", 66, 46, 54, 30);
    b.hill(26, 72, 48, 9).hill(108, 72, 46, 9).fir(121, 77, 15).fir(10, 76, 15);
    b.line("c", [[70, 36], [70, 11]], false, 0.1).line("c", [[63, 15.5], [77, 15.5]], false, 0.2);
    b.flag(57.4, 32, 12, 10.5);
    slung(b, [63.4, 15.8], [28, 50], 1.2);
    slung(b, [76.6, 15.8], [102, 50], 1.2);
    // (Made fast to pegs outside.)
    slung(b, [22, 51], [7, 83], -1.2);
    slung(b, [108, 51], [125, 83], -1.2);
    crib(b, 54, 76, 23, 42);
    for (const [x, way] of [[54, -1], [77, 1]] as const) {
      const foot = (k: number): Pt => [x + way * (5 + k * 5), 68], on = (k: number, t: number): Pt => [x + (foot(k)[0] - x) * t, 37 + 31 * t];
      for (let k = 0; k < 3; k++) b.line("b", [[x, 37], foot(k)], false, 0.1);
      for (const t of [0.36, 0.55, 0.74, 0.92]) b.line("a", [on(0, t), on(2, t)], false, 0.15);
    }
    palisade(b, 35, 97, 81, 15, [60.4, 71.8]);
    b.arch(60.5, 81, 11.4, 12.5);
    crib(b, 20, 82, 15, 29);
    crib(b, 95, 82, 15, 29);
    b.line("c", [[98, 54], [119, 32]], false, 0.2);
    slung(b, [119, 32], [77, 38], 1.8);
    b.line("b", [[118.6, 32.6], [118.6, 50]], false, 0.1).mark("k", "M117 49.4h3.2v3.6h-3.2z").mark("b", "M118.6 53v2.2c3.4 .6 3.2 5 0 5c-2.2 0-3-1.5-2.8-2.9");
    b.ground(14, 118, 85, 3).tuft(18, 88).tuft(112, 87);
  },
};

/** The small picture of a castle, coloured where it stands in something that is `won` (pages.css). */
export const fortCut = (fort: FortName): string => cut(`fort ${fort}`, FORTS[fort]);
