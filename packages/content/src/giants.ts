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
  /** How far apart his feet go down (their middles), and how high the one in the air is lifted. */
  width: 1.35,
  lift: 0.45,
  /** How high his hips ride over his ankles, and how much they rise and sink in a stride. */
  hips: 2.96,
  bob: 0.09,
  /** The longest step he can take to save himself. */
  reach: 2.7,
  /** ... and how far out to the side. */
  wide: 2.5,
  /** ... and, when he must, how far across the foot he stands on. */
  cross: 0.7,
  /** How far his arms swing (rad), and how much his chest turns against his hips. */
  arms: 0.42,
  twist: 0.12,
  /** The most he turns in a step (rad). */
  turn: 0.42,
} as const;
