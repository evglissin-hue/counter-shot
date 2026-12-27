// The giants (phase 5, 5.4): eight metres of old mossy stone. Here are his
// parts, how strong his muscles are and how he goes; sim giant.ts builds him
// and moves him. Measures in metres, kilograms, seconds, newtons and radians,
// in his own frame: standing with his feet on the ground at 0, facing +z, his
// left at +x, y up.

/** His parts, in the order the sim makes them. */
export const enum Limb {
  Pelvis = 0,
  Chest = 1,
  Head = 2,
  UpperArmL = 3,
  LowerArmL = 4,
  HandL = 5,
  UpperArmR = 6,
  LowerArmR = 7,
  HandR = 8,
  ThighL = 9,
  ShinL = 10,
  FootL = 11,
  ThighR = 12,
  ShinR = 13,
  FootR = 14,
}

export interface GiantPart {
  name: string;
  /** Half extents of a block of stone, or a rounded limb: half its length between the ends' middles (along y) and its radius. */
  box?: readonly [number, number, number];
  round?: readonly [number, number];
  /** Its middle, as he stands. */
  at: readonly [number, number, number];
  mass: number;
  /** How it grips what it lies on (friction; stone: 0.8). */
  grip?: number;
}

export const GIANT_PARTS: readonly GiantPart[] = [
  { name: "pelvis", box: [0.85, 0.42, 0.55], at: [0, 3.9, 0], mass: 3200 },
  { name: "chest", box: [1.35, 1.05, 0.8], at: [0, 5.45, 0.05], mass: 7000 },
  { name: "head", box: [0.52, 0.65, 0.58], at: [0, 7.3, 0.25], mass: 1200 },
  { name: "upperArmL", round: [0.55, 0.38], at: [1.7, 5.2, 0.05], mass: 700 },
  { name: "lowerArmL", round: [0.48, 0.42], at: [1.7, 3.42, 0.05], mass: 750 },
  { name: "handL", box: [0.36, 0.5, 0.42], at: [1.7, 2.05, 0.05], mass: 450 },
  { name: "upperArmR", round: [0.55, 0.38], at: [-1.7, 5.2, 0.05], mass: 700 },
  { name: "lowerArmR", round: [0.48, 0.42], at: [-1.7, 3.42, 0.05], mass: 750 },
  { name: "handR", box: [0.36, 0.5, 0.42], at: [-1.7, 2.05, 0.05], mass: 450 },
  { name: "thighL", round: [0.5, 0.46], at: [0.68, 2.85, 0], mass: 1100 },
  { name: "shinL", round: [0.42, 0.42], at: [0.68, 1.275, 0], mass: 800 },
  { name: "footL", box: [0.46, 0.25, 0.78], at: [0.68, 0.25, 0.2], mass: 700, grip: 1.6 },
  { name: "thighR", round: [0.5, 0.46], at: [-0.68, 2.85, 0], mass: 1100 },
  { name: "shinR", round: [0.42, 0.42], at: [-0.68, 1.275, 0], mass: 800 },
  { name: "footR", box: [0.46, 0.25, 0.78], at: [-0.68, 0.25, 0.2], mass: 700, grip: 1.6 },
];

/** A joint: what it joins, where, a ball or a hinge (across, about x), and its muscle: how stiffly it holds a pose (N m a radian, and a radian a second) and the most it can pull (N m). */
export interface GiantJoint {
  name: string;
  parent: Limb;
  child: Limb;
  at: readonly [number, number, number];
  hinge?: boolean;
  /** A hinge's reach (rad). */
  limits?: readonly [number, number];
  stiff: number;
  damp: number;
  strength: number;
}

export const enum Joints {
  Waist = 0,
  Neck = 1,
  ShoulderL = 2,
  ElbowL = 3,
  WristL = 4,
  ShoulderR = 5,
  ElbowR = 6,
  WristR = 7,
  HipL = 8,
  KneeL = 9,
  AnkleL = 10,
  HipR = 11,
  KneeR = 12,
  AnkleR = 13,
}

const side = (s: 1 | -1, k: "L" | "R", arm: Limb, leg: Limb): GiantJoint[][] => [
  [
    { name: `shoulder${k}`, parent: Limb.Chest, child: arm, at: [s * 1.7, 6.1, 0.05], stiff: 1.1e6, damp: 2.0e5, strength: 4.0e5 },
    { name: `elbow${k}`, parent: arm, child: arm + 1, at: [s * 1.7, 4.3, 0.05], hinge: true, limits: [-2.5, 0], stiff: 4.0e5, damp: 6.0e4, strength: 2.2e5 },
    { name: `wrist${k}`, parent: arm + 1, child: arm + 2, at: [s * 1.7, 2.55, 0.05], stiff: 6.0e4, damp: 7.0e3, strength: 6.0e4 },
  ],
  [
    { name: `hip${k}`, parent: Limb.Pelvis, child: leg, at: [s * 0.68, 3.65, 0], stiff: 2.4e6, damp: 3.2e5, strength: 6.0e5 },
    { name: `knee${k}`, parent: leg, child: leg + 1, at: [s * 0.68, 2.05, 0], hinge: true, limits: [0, 2.5], stiff: 8.0e5, damp: 9.0e4, strength: 4.0e5 },
    { name: `ankle${k}`, parent: leg + 1, child: leg + 2, at: [s * 0.68, 0.5, 0], stiff: 1.5e5, damp: 1.6e4, strength: 8.0e4 },
  ],
];
const [armL, legL] = side(1, "L", Limb.UpperArmL, Limb.ThighL);
const [armR, legR] = side(-1, "R", Limb.UpperArmR, Limb.ThighR);

export const GIANT_JOINTS: readonly GiantJoint[] = [
  { name: "waist", parent: Limb.Pelvis, child: Limb.Chest, at: [0, 4.35, 0], stiff: 5.0e6, damp: 7.0e5, strength: 7.0e5 },
  { name: "neck", parent: Limb.Chest, child: Limb.Head, at: [0, 6.5, 0.1], stiff: 1.6e5, damp: 2.4e4, strength: 5.0e4 },
  ...armL,
  ...armR,
  ...legL,
  ...legR,
];

/** How he goes: a few numbers. */
export const GIANT_GAIT = {
  /** Metres a second at a walk. */
  speed: 1.7,
  /** Seconds a step takes, and the share of it he has both feet on the ground. */
  step: 1.3,
  both: 0.24,
  /** The paces he may go at, as multiples of his own: a little sooner or later, or much sooner when he is thrown off his balance. */
  paces: [0.8, 0.9, 1, 1.12, 1.27, 1.5, 1.8, 2.1],
  /** How far apart his feet go down (their middles), and how high the one in the air is carried. */
  width: 1.35,
  lift: 0.45,
  /** How high his hips ride over his ankles, and how much they rise and sink in a stride. */
  hips: 2.96,
  bob: 0.09,
  /** The longest step he can take to save himself; how far out to the side; and, when he must, how far across the foot he stands on. */
  reach: 2.7,
  wide: 2.5,
  cross: 0.7,
  /** How far his arms swing (rad), and how much his chest turns against his hips. */
  arms: 0.42,
  twist: 0.12,
  /** The most he turns in a step (rad). */
  turn: 0.42,
  /** Ground steeper than this (a slope: up over along) he goes round if he can, and low and careful if he cannot. */
  steep: 0.4,
} as const;

/** How he keeps upright. */
export const GIANT_POISE = {
  /** How far the spot he stands on can move inside a foot, as a share of the foot; and how much of the foot his posture may use. */
  spot: 0.6,
  foot: 0.85,
  /**
   * What his feet cannot bear of keeping him upright, the weight in his chest does, up to so much (N m): a turning moment, never a
   * push, and only while a sound leg stands on the ground. It lets the spot he stands on seem to lie so far (m) outside his foot.
   * This one number is how steady he is: without it half the shoves of a ball's weight throw him, with it hardly any.
   */
  gyro: 200000,
  beyond: 0.4,
  /** How hard he brings his trunk upright (its own turn, squared; rad a second). */
  upright: 30,
  /** The most he lets himself down and pushes himself up (m/s). */
  down: 2.4,
  up: 0.8,
} as const;

/**
 * What it takes to hurt him. He is stone: every blow cracks what it strikes by what it brings (N s: a long gun's ball some
 * 33,000, one of a pair on a chain 10,000, a trebuchet's stone 80,000, a pellet of canister 240), and what has taken as much as
 * it holds comes off. Nothing else is counted.
 */
export const GIANT_HURT = {
  holds: { pelvis: 150000, chest: 160000, head: 18000, upperArm: 32000, lowerArm: 28000, hand: 20000, thigh: 66000, shin: 66000, foot: 66000 },
  /** Less than this rattles off him. */
  least: 2500,
  /** Falling masonry of so much (kg) and more cracks him where it lands, if it brings as much as this (N s in a tick). */
  stone: 900,
  lands: 4000,
  /** A blow like this on a leg and it gives: he goes down on that knee. */
  buckle: 12000,
  /**
   * Men with pikes at a foot he stands on: what each of them chips off that leg in a tick (N s, into its cracks), from how near its
   * middle (m), and after how much of it the leg gives as from a blow. Four at each foot: some twelve seconds.
   */
  hack: 9,
  pikes: 2.1,
  wears: 26000,
  /** Ticks a struck leg has no strength at all; and how long he stays on his knee before he gets up again, limping: the first time a leg gives, and the second. The third time it breaks. */
  numb: 24,
  kneel: [9 * 60, 6 * 60],
  /** A blow on either leg while he is down keeps him there at least so long yet (ticks). */
  longer: 3 * 60,
  /** So long after he has begun to get up a blow throws him back onto that knee (ticks). */
  rises: 80,
  /** What a limping leg is still good for, and how much shorter his steps are. */
  limp: 0.6,
  /** A burst at his feet or against him: the blow (N s) on a part right beside it, falling to nothing at so many metres, and the share of it that pushes him (the rest only cracks him). */
  burst: { blow: 30000, reach: 5.5, push: 0.3 },
  /**
   * Dead, or thrown off his feet, which is the same: he is stone again. He seizes as he stands, with so much of his muscles'
   * strength, and comes down like a tower and not like a sack; only his ankles and a leg that gave are slack. After so many ticks
   * he sags like that all over.
   */
  seize: 0.8,
  slack: 0.03,
  sags: 200,
  /** Falling, he comes apart where he strikes harder than this (m/s taken from a part in one tick); at the waist it takes so many times more. */
  shatter: 7,
  waist: 1.4,
  /**
   * What is stone again does not roll about for ever: how fast a part that is off him, or he himself once he is down, loses its spin
   * and its way (1/s); after so many ticks on the ground he is a heap whatever still stirs of him (a shin in the stream, a hand the
   * men kick along); and what has gone over the edge of the valley, so far down (m), is let go of.
   */
  rolls: 1.2,
  slides: 0.05,
  heap: 15 * 60,
  gone: -14,
} as const;

/** What he does to masonry he falls on, runs into or strikes. */
export const GIANT_CRASH = {
  /** A part going slower than this (m/s) breaks nothing. */
  speed: 1.2,
  /** The work (J) that knocks an ordinary piece out of a wall, by what a long gun's ball does with its own; harder masonry takes as many times more as a ball's blast reaches less into it. */
  work: 9000,
  /** An ordinary piece is so big (m3); a smaller one costs less. (A wedge of a round tower counts as whole.) */
  block: 1.1,
  /** How far from where it struck the pieces come out (m). */
  reach: 2.6,
  /** How far round him rubble and houses do not hold his feet up (m), and how wide a way he makes through a house (m to each side of him). */
  wades: 9,
  wide: 1.8,
} as const;

/** His hands at a wall: he takes it apart from the top, a piece in each hand by turns, until he can step through. */
export const GIANT_HANDS = {
  /** How far from the wall's face he stands (his middle, m), how wide a way he makes (to each side of him, m), and how much of it he leaves standing: he steps over that. */
  stand: 1.8,
  half: 2.1,
  sill: 0.9,
  /** How far back he steps to get from one such place to the next (m). */
  round: 4.5,
  /** The highest he takes hold of (its top, m): of a keep he takes the foot away. */
  top: 9.3,
  /** Ticks to reach for a piece, to lift it out and to swing it round behind him; how far behind his shoulder he lets it go (m); and how long the other hand waits. */
  reach: 52,
  lift: 26,
  swing: 70,
  away: 0.8,
  turn: 76,
  /** How many of its neighbours come loose with the piece he pulls out, and how fast he shoves them in over the wall (m/s). */
  tears: 2,
  shove: 5,
  /** With a hand on the wall he bears so many times more of being out of balance than his chest's weight alone can. */
  brace: 2.5,
  /** How far out of balance, or out of his place, he lets himself be before he takes a step (as many times as when he only stands). */
  stands: 1.5,
  /** How long after his work he still slips past everything but the ground (ticks): until he is through. */
  slim: 480,
  /** How low he bends for the lowest pieces: his hips (m), and his back at the hips and at the waist (rad). */
  crouch: 0.7,
  bow: 0.4,
  stoop: 0.5,
  /** How hard a shoulder at work turns the arm to where it should be (its turn, squared; rad a second), and the most it can (N m). */
  stiff: 45,
  strength: 4.5e5,
} as const;

/** Men in his way. */
export const GIANT_SWEEP = {
  /** What of him goes slower than this (m/s) hurts nobody, and how near it must come to a man's middle line (m). */
  speed: 0.8,
  touch: 0.35,
  /** Only men this near his middle are looked at (m): on his feet, and as he falls. */
  near: 6,
  far: 9,
  /** What of its speed a man takes over, how fast he is lifted besides (m/s), and how badly one is hurt who is trodden on (as a burst: 0 to 1). */
  share: 0.9,
  lift: 1.5,
  crush: 0.5,
} as const;

/** He throws: a boulder out of the ground at his feet, heaved to his shoulder, swung over it. */
export const GIANT_THROW = {
  /** The boulder: the trebuchet's stone. */
  radius: 0.56,
  mass: 2000,
  /** Ticks to bend for it, and to heave it to his shoulder. */
  stoop: 70,
  heave: 80,
  /** From the order to the moment it leaves his hand (ticks): always the same. For so much of that he winds up, the rest is the swing. */
  wind: 72,
  back: 28,
  /** The swing: how far round his shoulder the arm goes (rad), how far it is sent beyond where it should let go (it lags), and how long it is from the shoulder to the hand (m). */
  stroke: 1.8,
  lead: 1.2,
  /** How far behind his middle he stands on the ground in the swing, for every metre a second the stone is to go forward (m): that pushes him and the stone on. */
  into: 0.073,
  arm: 3.85,
  /** ... and how long his arm swings on after it, and he braces himself still. */
  follow: 100,
  /** The most his arm gives a stone (m/s), what the swing above gives, and how far to a side of where he faces he can throw (rad). */
  most: 24,
  full: 22,
  aside: 0.6,
  /** Where the stone leaves him when all goes well, from the middle between his feet: to the side of the hand he throws with, up, on (m). */
  from: [1, 8.5, -3.35],
  /** ... and how fast it goes in his hand then (m/s: out to that side, up across its way, along its way); of what a blow or a stumble makes of that, so much goes into the throw. */
  hand: [-1.3, 4.5, 19.3],
  feel: 0.12,
  /** How hard his shoulder drives the arm in a throw, and the most it can (as GIANT_HANDS). */
  stiff: 140,
  strength: 7.0e5,
} as const;

/** What he does about men at his feet when he stands: by turns he stamps on one of them and bends down to sweep them away. */
export const GIANT_TEMPER = {
  /** So many of them, so near (m), are enough; and how long he bears it between two blows (ticks). */
  men: 2,
  near: 4,
  bears: 130,
  /** How far aside he puts his foot to tread on one (m). */
  aside: 0.8,
  /** Ticks for the sweep of an arm: back, and round before him; how high over the ground the hand goes (m). */
  back: 34,
  round: 40,
  low: 1,
} as const;

/** His head: it turns to what he goes for, to a burst, to where a blow came from. */
export const GIANT_GAZE = {
  /** How far round and how far down (or half as far up) it turns (rad), and how fast (rad a tick). */
  round: 1.1,
  down: 0.6,
  fast: 0.035,
  /** How long he looks where a blow came from or a shell burst (ticks), and how far off a burst still turns his head (m). */
  stares: 110,
  hears: 70,
  /** Standing idle: how far he shifts his weight from foot to foot (m) and looks about (rad), and how slowly (rad a tick). */
  shifts: 0.2,
  about: 0.5,
  slow: 0.017,
} as const;

/** Riding one: his captain sits on his shoulder, says which way and how hard, and he throws. */
export const GIANT_RIDE = {
  /** Where his captain looks out from, over the ground he stands on (m), and how far he turns either way (rad: all the way). */
  up: 8.7,
  turn: 3.2,
  /** How steeply a boulder goes up (rad): as he throws it, always. */
  loft: 0.66,
  /** He turns when his captain looks this far past his nose (rad); a little less than that he throws to the side. */
  nudge: 0.4,
  /** Ticks he stands with a stone in his hand, waiting to be told where, before he walks on. */
  stands: 5 * 60,
} as const;
