// The Lean Year: the third road, as data (phase 5, 5.1). The mills went up with
// everything else in the dry year and there is not a thimble of powder left in
// the valley, so everybody has gone to look in the barn. Sieges that teach the
// engines: a trebuchet, a catapult, and whose the stones are.
// Sieges like the others in every way (march.ts); the road to them opens once
// the second is walked.

import type { UnitKind } from "./army";
import type { MarchSiege, SiegeShows } from "./march";

const NONE = null;
const pikes = (n: number): UnitKind[] => Array.from({ length: n }, () => "pikeman" as UnitKind);
const nothing: SiegeShows = { rack: false, army: false, build: false, powder: false, volley: false, eye: false, works: false, rounds: false };
/** Eight empty places. */
const bare = [NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE];

export const LEAN: MarchSiege[] = [
  {
    id: "patience",
    n: 14,
    name: "Old Patience",
    lord: { name: "Squire Tobias Loft", style: "who builds upwards", cloth: 0x4f8f8a, stone: 0xefe6d6 },
    mood: "dawn",
    brief: "The mills went up with everything else last summer, and there is not a thimble of powder left in the valley. My grandmother's engine has been found under the hay. She throws a stone the weight of two oxen, and she will not be hurried.",
    order: "Bring down two of his towers",
    toy: "The trebuchet",
    won: "Squire Loft is measuring what is left, and thinks he may build a little wider next time.",
    honours: ["Five stones or fewer", "Done in two and a half minutes", "Leave his keep whole"],
    ai: null,
    rules: {
      goal: { kind: "towers", count: 2 },
      honours: [{ kind: "shots", max: 5 }, { kind: "time", max: 150 }, { kind: "keepWhole" }],
      guns: [[...bare], [...bare, "trebuchet"]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 6, kind: "spotter" }], [{ plot: 0, kind: "barracks" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [8, 0],
      masons: [false, false],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins: [],
      breeze: 2,
    },
    shows: nothing,
    ride: 8,
  },
  {
    id: "bucket",
    n: 15,
    name: "The Bucket",
    lord: { name: "Master Abel Rung", style: "maker of ladders", cloth: 0xd9a23a, stone: 0xe8dcc0 },
    mood: "harvest",
    brief: "Master Rung has sold a ladder to everybody in the valley who wants our castle, and today they are all coming to try them. We have no powder. We have two buckets on arms, and a field full of stones.",
    order: "Hold the castle until the bell",
    toy: "The catapult",
    won: "Master Rung is offering ladders at half price. Nobody left standing seems to want one.",
    honours: ["Nobody lays a hand on your gate", "Knock down fifty of them", "Five with one bucket"],
    ai: null,
    rules: {
      goal: { kind: "hold", seconds: 170 },
      honours: [{ kind: "gate" }, { kind: "kills", min: 50 }, { kind: "bucket", min: 5 }],
      guns: [[...bare], [NONE, NONE, "catapult", "catapult", NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 1, kind: "barracks" }], [{ plot: 0, kind: "barracks" }, { plot: 6, kind: "spotter" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [6, 10],
      masons: [false, true],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [
        { at: 1, team: 0, route: "centre", units: pikes(8) },
        { at: 24, team: 0, route: "left", units: pikes(8) },
        { at: 44, team: 0, route: "centre", units: pikes(10), ladder: true },
        { at: 66, team: 0, route: "right", units: pikes(8) },
        { at: 74, team: 0, route: "left", units: pikes(8) },
        { at: 92, team: 0, route: "centre", units: pikes(10), offset: -4 },
        { at: 98, team: 0, route: "centre", units: pikes(10), ladder: true, offset: 4 },
        { at: 120, team: 0, route: "right", units: pikes(8) },
      ],
      ruins: [],
      breeze: 2,
      sound: true,
    },
    shows: { ...nothing, rack: true },
    ride: 3,
  },
  {
    id: "stones",
    n: 16,
    name: "Their Own Stones",
    lord: { name: "Dame Hester Mull", style: "who never threw anything away", cloth: 0x5a6fb0, stone: 0xd8cfc4 },
    mood: "dusk",
    brief: "Dame Hester has never thrown anything away in her life, and she is making an exception for us. She has an engine, eight good stones and a grudge. We have three. But what comes down on our grass is ours, and she is not the best of shots.",
    order: "Bring down her keep",
    toy: "Stones that come back",
    won: "Dame Hester would like her stones back. I have told her where she can find them.",
    honours: ["Knock out her engine", "Eight stones or fewer", "Never lose your own engine"],
    ai: { name: "squire", level: { warmup: 9 * 60, look: 3 * 60, firstErrM: 11, noiseM: 5, learn: 0.3, slip: 0.4 }, plan: [] },
    rules: {
      goal: { kind: "keep" },
      honours: [{ kind: "silenced", min: 1 }, { kind: "shots", max: 8 }, { kind: "gunsKept", max: 0 }],
      guns: [[...bare, "trebuchet"], [...bare, "trebuchet"]],
      buildings: [[{ plot: 0, kind: "barracks" }], [{ plot: 0, kind: "barracks" }, { plot: 6, kind: "spotter" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [8, 6],
      masons: [false, false],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins: [],
      breeze: 2,
      stones: [8, 3],
    },
    shows: nothing,
    ride: 8,
  },
];
