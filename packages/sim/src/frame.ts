import { VALLEY_GRID } from "@keepfall/content";

// What the simulation reports to the renderer every frame, as flat arrays so
// the worker can transfer them without copying. Strides are fixed here.

/** Moving masonry: [id, x, y, z, qx, qy, qz, qw]. A shattered stone reports y = -1000 once. */
export const STONE_STRIDE = 8;

export const enum ProjectileKind {
  Ball = 0, // long gun round shot
  Shell = 1, // mortar shell (fuse lit)
  Chain = 2, // one ball of a chain-shot pair
  Grape = 3, // grapeshot pellet
  Hot = 4, // 3.7: long gun shot, red from the furnace
  Fire = 5, // 3.7: mortar shell full of pitch
  Smoke = 6, // 3.7: mortar shell full of wet straw
  Boulder = 7, // phase 5: a trebuchet's great stone
  Stones = 8, // phase 5: one of a catapult's bucketful
  Bolt = 9, // 5.5: a springald's bolt
  Dart = 10, // 5.5: a harpoon, its rope behind it (the rope itself: FrameData.lines)
}

/** Projectiles: [kind, shot id, x, y, z, radius, vx, vy, vz]. A shot id matches its Muzzle event. */
export const PROJECTILE_STRIDE = 9;

/** Chains between chain-shot balls: [x1, y1, z1, x2, y2, z2]. */
export const CHAIN_STRIDE = 6;

/**
 * Upright minions: [id, x, y, z, yaw, walkPhase (0..1), team, action, act, unit].
 * Feet at y. Action (army.ts): 0 walking, 1 standing, 2 fighting, 3
 * battering a gate, 4 a mason at work, 5 carrying a ladder, 6 climbing
 * (a ladder or the rope inside), 7 raising a ladder, 8 a sapper setting his
 * keg, 9 a musketeer with his musket up, 10 a powder boy with a keg on his
 * shoulder (walking or standing), 11 a powder boy hoisting a keg up to its
 * gun, 12 (3.7) a mason throwing water; act counts ticks since its last blow (or mallet stroke, or shot) began
 * (a hoist: ticks into it). Unit is content's Unit (0 pikeman, 1 mason, 2
 * ladder crew, 3 sapper, 4 musketeer, 5 powder boy).
 */
export const MINION_STRIDE = 10;

/**
 * Plot buildings (M3): [castle, plot, kind, state, share raised, health].
 * Kind is an index into BUILDING_KINDS (-1: none); state is structures.ts
 * PlotState (0 empty, 1 rising, 2 standing, 3 ruined); share raised and
 * health are 0..1 (health: the share of its pieces standing).
 */
export const PLOT_STRIDE = 6;

/** Kegs set against a wall (M3): [x, y, z, ticks left]. */
export const KEG_STRIDE = 4;

/**
 * Ladders: [id, team, state, footX, footY, footZ, topX, topY, topZ, t, hook].
 * State (ladders.ts LadderState): 0 carried, 1 being raised (t: 0..1), 2
 * planted against a wall, 3 down (knocked off a wall or dropped: its ends as
 * its body lies). t is the share raised, or for a planted ladder 1 once a
 * rope hangs down inside. Last (5.5): 1 for a hook with rungs of rope, 0 for a ladder.
 */
export const LADDER_STRIDE = 11;

/**
 * Repairs under way, one per castle at work: [castle, slotX, slotY, slotZ,
 * workX, workZ, stoneId, masonsAtWork]. The slot is where the next stone
 * goes; the work spot is where its masons stand (the hoist's foot).
 */
export const WORKS_STRIDE = 8;

/**
 * 3.7: what burns: [stone id, x, y, z, how hard (0..1), fuel left (0..1)]. x, y, z is the piece's middle where it is now.
 * Id -1: burning pitch; -2: a hot ball where it lies.
 */
export const FIRE_STRIDE = 6;

/** Phase 5: what an engine is doing. */
export const enum EnginePhase {
  /** Loaded, or being wound down again (its reload says how far). */
  Rest = 0,
  /** The pin is out and what it throws is still in it. */
  Throw = 1,
  /** What it threw has gone; the arm swings on. */
  After = 2,
}
/**
 * Phase 5, engines: [emplacement, EnginePhase, yaw it throws at, weight or winding (0..1), the ground it stands on, sine and
 * cosine of half its arm's turn, of half its box's, how many things it still holds, the first one's speed up and along (m/s),
 * then x, y, z of up to ENGINE_HOLDS of them in the machine's own frame, and last the great stones lying beside it (-1: nobody counts
 * them)]. The turns are there only outside Rest.
 */
export const ENGINE_HOLDS = 18;
export const ENGINE_HEAP = 12 + 3 * ENGINE_HOLDS;
export const ENGINE_STRIDE = ENGINE_HEAP + 1;

/** Ragdoll parts: [minionId, part, x, y, z, qx, qy, qz, qw]. Part shapes are in MINION_PARTS. */
export const PART_STRIDE = 9;

export const enum EventKind {
  Impact = 0, // [kind, x, y, z, strength 0..1]: ball on masonry or ground
  Explosion = 1, // [kind, x, y, z, radius]
  Muzzle = 2, // [kind, emplacement, shot id, unmanned (1) or not (0), 0]
  Blood = 3, // [kind, x, y, z, strength]: cosmetic, the renderer may ignore it
  Landed = 4, // [kind, emplacement, x, y, z]: first touch of a shot, for the landing marker; emplacement is -(id + 1) for an unmanned shot
  /** [kind, stone id, x, y, z]: masons put a piece back at its place (x, y, z is where its body was; y < -100 if it had turned to dust). */
  Laid = 5,
  /** [kind, stone id, x, y, z]: masons carried a piece of rubble out of the way (it leaves the world). */
  Cleared = 6,
  /** [kind, ladder id, state, x, z]: a ladder was raised against a wall (state 2) or came down (state 3); x, z is its foot. */
  Ladder = 7,
  /** [kind, stone id, x, y, z]: a piece of a plot's building rose into its place (M3); x, y, z is the place. */
  Raised = 8,
  /** [kind, shooter (minion id), x, y, z]: a musketeer fired at the point x, y, z (M3). */
  Musket = 9,
  /** [kind, minion id, x, y, z]: a sapper set and lit his keg at x, y, z (M3). */
  Keg = 10,
  /** [kind, castle, plot, building kind, 0]: a plot's building is finished (M3). */
  Built = 11,
  /** [kind, stone id, x, y, z]: a blast cracked a tough piece (a keep floor board) without breaking it (M5); x, y, z is the piece's place. */
  Cracked = 12,
  /** [kind, emplacement, cause (mounts.ts OutCause), shot id (-1: none), 0]: a gun was knocked out (after M5). */
  GunOut = 13,
  /** [kind, emplacement, gold paid, 1 on timber (REMOUNT.timber), 0]: a knocked-out gun's crew put it back on its mount. */
  GunBack = 14,
  /** [kind, minion id, x, y, z]: a chain shot's chain swept a man off his feet (after M5); x, y, z is where. */
  Swept = 15,
  /** [kind, minion id, cause (minions.ts Cause), shot id (-1: none), speed m/s]: a man was knocked down; speed is his body's fastest part just after the blow. */
  Down = 16,
  /** [kind, castle, section (content sectionOf, -1: no section), count, 0]: pieces of a castle that came loose this tick, one event per castle and section. */
  Fell = 17,
  /** [kind, bridge (index in layout.bridges), team, x, z]: a bridge gang began work at the near end of its bridge (3.2). */
  GangStart = 18,
  /** [kind, bridge, team, x, z]: a gang put the last piece of a bridge back; it stands for both sides again (3.2). */
  Relaid = 19,
  /** [kind, castle, plot, stock, shot id (-1: none)]: a magazine blew up with this much powder in it (3.3). */
  MagazineBlew = 20,
  /** [kind, castle, plot, 0, shot id (-1: none)]: a Powder Mill that was working was wrecked and burst like a keg (3.3). */
  MillBlew = 21,
  /** [kind, emplacement, charges in the keg, boy (minion id), 0]: a boy began to hoist a keg up to a gun (3.3). */
  Hoist = 22,
  /** [kind, emplacement, charges, 0, 0]: a keg reached a gun's box (3.3). */
  Boxed = 23,
  /** [kind, boy (minion id), x, y, z]: a keg a boy carried went off where he fell (3.3). */
  KegBurst = 24,
  /**
   * [kind, structure (content structureList), course, mode (1 crush, 2 topple), 0]: a keep or a tower began to give way at
   * this course (3.4): it falls in STRUCTURE.hold ticks unless masons save it (the groan).
   */
  Strain = 25,
  /** [kind, structure, course, 0, 0]: a structure that was giving way holds again (masons put enough back in time). */
  Saved = 26,
  /** [kind, structure, course, dirX, dirZ]: the part of a structure above this course began to tip, towards (dirX, dirZ) (3.4). */
  Topple = 27,
  /** [kind, structure, course, x, z]: a course of a structure crushed; the part above comes straight down (3.4); x, z is the structure's middle. */
  Crush = 28,
  /** [kind, structure, stones let go, of them bodies, 0]: a toppling or crushed part was let go: its stones fall free (3.4). */
  Released = 29,
  /** [kind, castle, face (content BUTTRESS_FACES index), 0, 0]: a buttress against a keep's face is finished (3.4). */
  Buttressed = 30,
  /** [kind, castle, organ (content ORGAN_KINDS index), 0, 0]: an organ stopped working: too few of its pieces stand, or its key piece fell (3.5). */
  OrganDown = 31,
  /** [kind, castle, organ, 0, 0]: an organ works again (masons put enough of it back, its key piece among them) (3.5). */
  OrganUp = 32,
  /**
   * 3.6: one of the household is down at his station: a team, b the station
   * (Household.stations index), c the seat, d his person id (Household.person).
   * Every knockdown of a man at a post or walking out to one, and every mason
   * and powder boy (their own Down events say how).
   */
  HouseholdDown = 33,
  /** 3.6: a replacement from the reserve has taken a place (at his post, or a mason or powder boy at work): a team, b station, c seat, d person id. */
  HouseholdUp = 34,
  /** 3.6: a team's reserve has run dry (a: team), or gained one (b: 1) back from none. */
  Reserve = 35,
  /** 3.7: [kind, stone id, x, y, z]: a piece of timber caught fire. */
  Lit = 36,
  /** 3.7: [kind, stone id, x, y, z]: a piece burnt through and is ash; x, y, z is where it was. */
  Ash = 37,
  /** 3.7: [kind, stone id, x, y, z]: masons put a burning piece out. */
  Doused = 38,
  /** 3.7: [kind, mason (minion id), x, y, z]: a mason threw a bucket of water at x, y, z. */
  Bucket = 39,
  /** 3.7: [kind, x, y, z, reach]: a fire shell burst. */
  Flare = 40,
  /** 3.7: [kind, x, y, z, speed (m/s; negative off water)]: a round shot skipped. */
  Skip = 41,
  /** 3.7: [kind, x, y, z, reach]: a smoke shell burst, and lies there smoking. */
  Smoke = 42,
  /**
   * Phase 5: [kind, minion id, joints (a bit each, minions.ts Joint; TORN_TEAM too for a man of team 1), the blow along x,
   * along z (m/s)]: a blow broke these joints of a falling body: what hung by them comes away. Its parts say where.
   */
  Torn = 43,
  /** Phase 5: [kind, emplacement, weight or winding (0..1), 1 if nobody fired it by hand, 0]: an engine's pin is out. What it throws comes with a Muzzle event when it leaves. */
  Pin = 44,
  /** Phase 5: [kind, the engine whose heap has a stone more (-1: the stream has it), how many lie there now, x, z where it lay (dug up: 0, 0)], where great stones are counted. */
  Heap = 45,
  /** 5.2: [kind, whose hill (castle), hills.ts HillNews, the team whose men took it or lost it, 0]. */
  Hill = 46,
  /** 5.2: [kind, wagon id, wagons.ts CartNews, x, z]. */
  Wagon = 47,
  /** 5.5: [kind, the harpoon's emplacement, lines.ts LineNews (and what it is in, LineOn, times 8), x, z]. */
  Line = 49,
  /** 5.5: [kind, bolt (its shot id), bolts.ts BoltNews (and, where it sticks, the men on it times 8), x, z]. */
  Bolt = 50,
  /** 5.4: [kind, giant id, giants.ts GiantNews (and the part struck, times 32), x and z, or how hard he was struck in thousands of N s and 0]. */
  Giant = 48,
}
/** In a Torn event's joints: the man was of team 1. */
export const TORN_TEAM = 1 << 10;
export const EVENT_STRIDE = 5;

/** A rectangle of the terrain height grid that changed (craters). */
export interface TerrainPatch {
  /** First vertex column and row in TERRAIN_GRID, and the size of the patch. */
  i0: number;
  j0: number;
  ni: number;
  nj: number;
  /** Heights, row by row (j outer, i inner). */
  h: Float32Array;
}

/** The physics terrain grid (the valley's): vertex (i, j) is at x = x0 + i * cell, z = z0 + j * cell. */
export const TERRAIN_GRID = VALLEY_GRID;

export interface FrameData {
  tick: number;
  stones: Float32Array;
  stoneCount: number;
  projectiles: Float32Array;
  projectileCount: number;
  chains: Float32Array;
  chainCount: number;
  minions: Float32Array;
  minionCount: number;
  /** Parts of moving bodies (ragdolls, and frozen bodies sinking into the ground). */
  parts: Float32Array;
  partCount: number;
  /** Parts of bodies that froze since the last frame, sent once: keep drawing them until their id moves again or is gone. */
  settled: Float32Array;
  settledCount: number;
  /** Minions whose bodies left the world (sank into the ground). */
  gone: Int32Array;
  /** Every ladder on the field (LADDER_STRIDE each). */
  ladders: Float32Array;
  ladderCount: number;
  /** Repairs under way (WORKS_STRIDE each). */
  works: Float32Array;
  worksCount: number;
  events: Float32Array;
  eventCount: number;
  terrain: TerrainPatch[];
  /** Wind in m/s along x and z. */
  windX: number;
  windZ: number;
  /** Where the wind is heading (m/s along x and z) and the ticks until it gets there (the gust easing in now; for the page only, see Wind.lead). */
  gustX?: number;
  gustZ?: number;
  gustIn?: number;
  /** Every plot's building (M3, PLOT_STRIDE each; empty without plots). */
  plots: Float32Array;
  plotCount: number;
  /** Kegs burning at the foot of a wall (M3, KEG_STRIDE each). */
  kegs: Float32Array;
  kegCount: number;
  /** 3.7: what burns (FIRE_STRIDE each). */
  fires: Float32Array;
  fireCount: number;
  /** Phase 5: the engines (ENGINE_STRIDE each; empty without any). */
  engines: Float32Array;
  engineCount: number;
  /** 5.2: the wagons on the pay roads (wagons.ts WAGON_STRIDE each), the pieces of broken ones (BIT_STRIDE), and oxen on the run (OX_STRIDE); empty where pay does not come by road. */
  wagons: Float32Array;
  wagonCount: number;
  wagonBits: Float32Array;
  wagonBitCount: number;
  oxen: Float32Array;
  oxCount: number;
  /** 5.4: the giants, GIANT_STRIDE floats each (giants.ts). */
  giants: Float32Array;
  giantCount: number;
  /** 5.5: the harpoons' ropes that are out (lines.ts LINE_STRIDE each), and the bolts that stick somewhere (bolts.ts BOLT_STRIDE each). */
  lines: Float32Array;
  lineCount: number;
  bolts: Float32Array;
  boltCount: number;
  /** 3.7: the smoke, when it changed (null: as it was): two bytes for each cell of SMOKE_GRID, row by row (x inner): how thick it is, and how much of that is soot (0 to 255 each). */
  smoke: Uint8Array | null;
}

/** Ragdoll body parts: capsule half-length (between sphere centres) and radius, in metres. */
export const MINION_PARTS = [
  { name: "pelvis", half: 0.08, radius: 0.14 },
  { name: "torso", half: 0.14, radius: 0.16 },
  { name: "head", half: 0.0, radius: 0.12 },
  { name: "upperArmL", half: 0.1, radius: 0.05 },
  { name: "lowerArmL", half: 0.1, radius: 0.045 },
  { name: "upperArmR", half: 0.1, radius: 0.05 },
  { name: "lowerArmR", half: 0.1, radius: 0.045 },
  { name: "thighL", half: 0.14, radius: 0.07 },
  { name: "shinL", half: 0.14, radius: 0.055 },
  { name: "thighR", half: 0.14, radius: 0.07 },
  { name: "shinR", half: 0.14, radius: 0.055 },
] as const;
/** Upright minion: total height and the capsule used for hits. */
export const MINION_HEIGHT = 1.75;
