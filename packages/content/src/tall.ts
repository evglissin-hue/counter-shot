// The Tall Year: the fourth road, as data (phase 5, 5.3 and 5.4). Up the valley
// and over the top of it, where nobody builds as we do: a castle of whole
// trees, a castle nobody remembers building, and the people who live in it,
// some of whom are rather large.
// Sieges like the others in every way (march.ts); the road to them opens once
// the third is walked.

import type { MarchSiege, SiegeShows } from "./march";

const NONE = null;
const nothing: SiegeShows = { rack: false, army: false, build: false, powder: false, volley: false, eye: false, works: false, rounds: false };
/** Eight empty places. */
const bare = [NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE];

export const TALL: MarchSiege[] = [
  {
    id: "logs",
    n: 19,
    name: "The Log Pile",
    lord: { name: "Reeve Alder Twigg", style: "who could not wait for a mason", cloth: 0x4a8f5a, stone: 0xe8dcc0 },
    mood: "dusk",
    brief: "Reeve Twigg had no patience with masons, so he cut down a wood and stood it on end. He can put a wall of it up again faster than we can knock it down. We have not come to knock it down.",
    order: "Bring down his keep",
    toy: "A castle of timber",
    won: "Reeve Twigg has gone to look for another wood. He asked us, very civilly, not to come and see it.",
    honours: ["Six shots or fewer", "Done in two and a half minutes", "Bring down two of his towers as well"],
    ai: null,
    rules: {
      goal: { kind: "keep" },
      honours: [{ kind: "shots", max: 6 }, { kind: "time", max: 150 }, { kind: "towers", min: 2 }],
      guns: [[...bare], ["longGun", NONE, NONE, NONE, NONE, NONE, NONE, NONE]],
      buildings: [[{ plot: 0, kind: "barracks" }], [{ plot: 0, kind: "barracks" }, { plot: 1, kind: "foundry" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 0],
      masons: [true, false],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins: [],
      breeze: 5,
      forts: ["hold", "square"],
    },
    shows: { ...nothing, rounds: true },
    ride: 0,
    loaded: 1,
  },
  {
    id: "cairn",
    n: 20,
    name: "The Cairn",
    lord: { name: "Old Mother Skerry", style: "who was here first", cloth: 0x6f7fa8, stone: 0xffffff },
    mood: "dawn",
    brief: "Nobody built the Cairn, says Mother Skerry: it was here, and her people moved in. Every stone of it is the size of a cow, and the first blow only cracks one. So hit the same one twice, and mind what comes off the top.",
    order: "Bring down two of her towers",
    toy: "A castle of great rough stones",
    won: "Mother Skerry says it has been knocked down before, and it always gets up again. She did not say who lifts it.",
    honours: ["Twelve shots or fewer", "Done in three minutes", "Leave her keep whole"],
    ai: null,
    rules: {
      goal: { kind: "towers", count: 2 },
      honours: [{ kind: "shots", max: 12 }, { kind: "time", max: 180 }, { kind: "keepWhole" }],
      guns: [[...bare], ["longGun", NONE, NONE, NONE, "longGun", NONE, NONE, NONE, "trebuchet"]],
      buildings: [[{ plot: 0, kind: "barracks" }], [{ plot: 0, kind: "barracks" }, { plot: 5, kind: "magazine" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 0],
      masons: [false, false],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [],
      ruins: [],
      breeze: 2,
      forts: ["cairn", "square"],
    },
    shows: { ...nothing, rack: true },
    ride: 0,
  },
];
