// The Slack Year: the fifth road, as data (phase 5, 5.5). A side road, and
// nobody asks who comes along it where he has been before: no powder, no iron
// to speak of, only what can be done with a rope and a strong back. Two sieges
// teach the machines of the nation of rope: the harpoon, which has hold of a
// thing until one of the two gives, and the springald, which puts a bolt
// through somebody's foot while the others fetch the rope.
// Sieges like the others in every way (march.ts), but that this road is open
// from the start (MarchSiege.free). Your castle is the nation's own.

import type { UnitKind } from "./army";
import type { MarchSiege, SiegeShows } from "./march";
import { ROPE_NAME } from "./nations";

const NONE = null;
const pikes = (n: number): UnitKind[] => Array.from({ length: n }, () => "pikeman" as UnitKind);
const nothing: SiegeShows = { rack: false, army: false, build: false, powder: false, volley: false, eye: false, works: false, rounds: false };
/** Eight empty places. */
const bare = [NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE];

export const SLACK: MarchSiege[] = [
  {
    id: "teeth",
    n: 24,
    name: "Loose Teeth",
    lord: { name: "Sir Barnaby Tusk", style: "who has all his own", cloth: 0xd98a94, stone: 0xf7f2e6 },
    mood: "harvest",
    free: true,
    brief: `Sir Barnaby owns five beautiful guns, and has never let anybody fire one, for fear of marks. ${ROPE_NAME} have lent us a harpoon. It goes in, we wind, and whatever it is in comes out.`,
    order: "Pull out all five of his guns",
    toy: "The harpoon",
    won: "Sir Barnaby would like them back. He says there is a draught.",
    honours: ["Seven ropes or fewer", "Never part a rope", "Fetch his gate as well"],
    ai: null,
    rules: {
      goal: { kind: "guns", count: 5 },
      honours: [{ kind: "shots", max: 7 }, { kind: "ropes", max: 0 }, { kind: "gateOpen" }],
      // One straight before you, on its own meadow; the one behind it stands on a tower with a hole in its foot.
      guns: [["longGun", NONE, "chainShot", "swivel", "longGun", NONE, NONE, NONE, "trebuchet"], [...bare, "harpoon"]],
      buildings: [[{ plot: 0, kind: "barracks" }, { plot: 6, kind: "spotter" }], [{ plot: 0, kind: "barracks" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 0],
      masons: [false, false],
      barracks: [false, false],
      gunnery: [false, false],
      hold: [false, false],
      powder: false,
      waves: [],
      // The loose one: a rope high up on it has it over (the strain it takes, and how high, are measured: a test holds them).
      ruins: [{ castle: 0, wound: 1, wide: 6.5, high: 7, deep: 0.25 }],
      breeze: 1,
      forts: ["square", "rigged"],
      nations: ["ashwright", "rope"],
      late: [0, 0],
      gone: [true, false],
    },
    shows: nothing,
    ride: 8,
  },
  {
    id: "boys",
    n: 25,
    name: "Feet First",
    lord: { name: "Nan Scree", style: "who has four boys, all growing", cloth: 0xd9c79c, stone: 0xffffff },
    mood: "dusk",
    brief: "Nan Scree has four boys, and somebody has told them of a castle made of firewood. A bolt through the foot keeps one where he is for a moment. A rope round the shin does the rest. None of them through the wall.",
    order: "Bring down all four giants",
    toy: "The springald",
    won: "Nan Scree came and carried them home, two under each arm. She says they sleep better after a fall.",
    honours: ["Not a hand on our wall", "Fell one with a bolt through his foot", "One rope for all four"],
    ai: null,
    rules: {
      goal: { kind: "giants", count: 4 },
      honours: [{ kind: "untouched" }, { kind: "nailed", min: 1 }, { kind: "ropes", max: 0 }],
      guns: [[...bare], ["springald", NONE, NONE, NONE, NONE, NONE, NONE, NONE, "harpoon"]],
      buildings: [[{ plot: 0, kind: "barracks" }], [{ plot: 0, kind: "barracks" }, { plot: 2, kind: "barracks" }]],
      gold: [0, 0],
      income: [0, 0],
      garrison: [4, 10],
      masons: [false, false],
      barracks: [false, false],
      // Whichever of the two you are not at is served all the same: the springald at men, the harpoon at whoever is nailed.
      gunnery: [false, true],
      hold: [false, false],
      powder: false,
      // One; then one with company; then two.
      giants: [{ at: 3, team: 0, route: "centre" }, { at: 58, team: 0, route: "right" }, { at: 118, team: 0, route: "centre" }, { at: 126, team: 0, route: "right" }],
      waves: [{ at: 62, team: 0, route: "centre", units: pikes(12) }],
      ruins: [],
      breeze: 2,
      forts: ["cairn", "rigged"],
      nations: ["graniteborn", "rope"],
      late: [0, 0],
      hands: true,
    },
    shows: { ...nothing, rack: true },
    ride: 0,
  },
];
