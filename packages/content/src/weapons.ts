// The four Ashwright weapons and where they sit on the player's castle.
// Angles in radians. Yaw 0 points along +Z (towards the target castle),
// positive yaw turns towards +X. Pitch 0 is level, positive is up.
// Starting numbers for tuning: everything here is data.

/**
 * (The giant is no gun: it is somebody who throws. See isGiant. The bombard is the great gun on the hill: 5.9, road.ts, GREAT_GUN.
 * The springald and the harpoon are rope and spring, and need no powder: 5.5, rope.ts.)
 */
export type WeaponKind = "longGun" | "mortar" | "chainShot" | "swivel" | "trebuchet" | "catapult" | "giant" | "bombard" | "springald" | "harpoon";

/**
 * Phase 5: the engines. Machines that throw because of what they weigh or how they are wound (engines.ts): they stand on open
 * ground, need no powder, and what they throw leaves them a while after the pin is pulled.
 */
export type EngineKind = "trebuchet" | "catapult";
export const isEngine = (kind: WeaponKind): kind is EngineKind => kind === "trebuchet" || kind === "catapult";
/** 5.4: a giant with a boulder and somebody on his shoulder (giantDuty.ts, GIANT_RIDE). */
export const isGiant = (kind: WeaponKind): kind is "giant" => kind === "giant";

export interface ProjectileDef {
  /** Ball radius in metres (each ball, for chain shot and grapeshot). */
  radius: number;
  /** Material density, kg per cubic metre. */
  density: number;
  /** Gravity multiplier: lobbed shells fall faster than real so they land in seconds, not ages; round shot falls twice as fast (phase 5), so distance has to be judged. */
  gravity: number;
  /**
   * How much more the wind has of it than of a ball that size (phase 5; default 1). December 28 (the owner: "it flies exactly
   * where you are aiming it"): six times for round shot, so a wind of 5 m/s across the line carries it 2.7 m by the time it is
   * at the keep and 2 m at the wall, and a gunner has to read the wind and hold off for it (the arms of the sight: sightMarks.ts).
   */
  wind?: number;
  /**
   * How much of the wind along its line of fire it has, where that is less than across it (default: as much). With six times
   * of a wind in its face a round shot reached the keep at 86 m/s, and with it behind at 113: of thirty-one battles the winner
   * had it at his back in twenty-one. What cannot be held off for should not decide a battle.
   */
  tail?: number;
  /** Drag coefficient of the shape (a sphere is about 0.47). */
  cd: number;
  /** How hard a hit on masonry blasts it: 1 is a full cannon blast, 0 none. */
  blast: number;
  restitution: number;
  /** A full blast's radius as a multiple of a cannonball's at the same speed (heavy shot: more). Default 1. */
  power?: number;
}

/** A powder burst (mortar shells): what it does to masonry, minions and the ground. */
export interface BurstDef {
  /** Fixed masonry within this radius (m) is hit; loose rubble out to 1.3 times it is thrown. */
  radius: number;
  /** Share of the radius that turns to dust outright. */
  shatter: number;
  /** Throw speed (m/s) given to masonry at the centre; a quarter of it at the edge. */
  power: number;
  /** Upward share of the throw, so debris goes up and out rather than sideways. */
  lift: number;
  /** A shell that strikes masonry bursts this far inside it (m), so roofs and wall tops cave in. */
  bite: number;
  /** Minions within this radius (m) are thrown, at `knockSpeed` (m/s) at the centre. */
  knock: number;
  knockSpeed: number;
  /** Crater radius and depth (m) when it bursts at or near the ground. */
  crater: number;
  depth: number;
}

export interface WeaponDef {
  kind: WeaponKind;
  name: string;
  /** Muzzle speed in m/s at full charge. */
  speed: number;
  /** Lowest muzzle speed (weapons with a charge); equal to speed if fixed. */
  minSpeed: number;
  minPitch: number;
  maxPitch: number;
  /** Elevation the weapon starts at (render and page only). */
  restPitch: number;
  /** Top turning speeds, rad/s. Fine aim multiplies them by `fine`. */
  yawRate: number;
  pitchRate: number;
  fine: number;
  /**
   * Aiming with the keys has weight (page only): while a key is held the gun
   * gathers speed over `spinUp` seconds up to `rate` of its top turning
   * speed, and when it is let go the gun coasts to a stop over `coast`
   * seconds. Heavier guns are slower to start and to stop. The mouse sets
   * where the gun should point, and it turns there at its top speed.
   */
  keys: { rate: number; spinUp: number; coast: number };
  /** Ticks between shots (60 per second). */
  reload: number;
  projectile: ProjectileDef;
  /** Balls per shot (grapeshot) and their cone half-angle. */
  pellets: number;
  spread: number;
  /** Mortar fuse range in ticks; 0 means the shell bursts on impact. */
  fuseMin: number;
  fuseMax: number;
  /** Chain shot: chain length (m) and launch spin (rad/s) of the pair. */
  chainLength: number;
  chainSpin: number;
  /** Long gun: spin (rad/s) given by the spin setting. */
  spinRate: number;
  /** Seconds of the predicted arc the aim help shows. */
  arcSeconds: number;
  /**
   * Shot to shot scatter, so two identical aims do not land on the same
   * stone: the barrel throws up to `angle` (radians) off the aim and the
   * charge varies by up to `speed` (a share of the muzzle speed). Rifled
   * barrels (a Foundry upgrade) will tighten it.
   */
  scatter: { angle: number; speed: number };
  /** The shell's powder burst, for weapons whose shot explodes. */
  burst: BurstDef | null;
  /** Sight field of view range in degrees (render only). */
  fov: [number, number];
}

const IRON = 7800;

export const WEAPONS: Record<WeaponKind, WeaponDef> = {
  longGun: {
    kind: "longGun",
    name: "Long gun",
    speed: 115,
    minSpeed: 115,
    minPitch: -0.2,
    maxPitch: 0.35,
    restPitch: 0.06,
    yawRate: 0.35,
    pitchRate: 0.25,
    fine: 0.2,
    keys: { rate: 0.45, spinUp: 0.7, coast: 0.3 },
    reload: 4 * 60,
    projectile: { radius: 0.22, density: IRON, gravity: 2, wind: 6, tail: 2, cd: 0.47, blast: 1, restitution: 0.1 },
    pellets: 1,
    spread: 0,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 40,
    arcSeconds: 0.5,
    scatter: { angle: 0.004, speed: 0.008 },
    burst: null,
    fov: [14, 55],
  },
  mortar: {
    kind: "mortar",
    name: "Mortar",
    // M5: 84 m/s (was 82) puts the whole roof of the sturdier enemy keep in reach in still air; a headwind still takes its back half away.
    speed: 84,
    minSpeed: 36,
    minPitch: 0.68,
    maxPitch: 1.35,
    restPitch: 1.0,
    yawRate: 0.5,
    pitchRate: 0.3,
    fine: 0.2,
    keys: { rate: 0.4, spinUp: 0.6, coast: 0.25 },
    // A big event: few shells, each caving in a roof or a wall section, or a wave.
    reload: 12 * 60,
    projectile: { radius: 0.28, density: 3200, gravity: 3.2, cd: 0.47, blast: 0, restitution: 0.35 },
    pellets: 1,
    spread: 0,
    fuseMin: 30,
    fuseMax: 8 * 60,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 1.0,
    scatter: { angle: 0.006, speed: 0.008 },
    burst: { radius: 4.6, shatter: 0.45, power: 30, lift: 1.1, bite: 0.9, knock: 12, knockSpeed: 18, crater: 4.0, depth: 1.6 },
    fov: [12, 55],
  },
  chainShot: {
    kind: "chainShot",
    name: "Chain shot",
    speed: 80,
    minSpeed: 80,
    minPitch: -0.3,
    maxPitch: 0.45,
    restPitch: 0.06,
    yawRate: 0.6,
    pitchRate: 0.4,
    fine: 0.25,
    keys: { rate: 0.45, spinUp: 0.55, coast: 0.25 },
    reload: 5 * 60,
    projectile: { radius: 0.16, density: IRON, gravity: 1, wind: 2, cd: 0.9, blast: 0.35, restitution: 0.1 },
    pellets: 2,
    spread: 0,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 2.4,
    chainSpin: 14,
    spinRate: 0,
    arcSeconds: 0.4,
    scatter: { angle: 0.008, speed: 0.01 },
    burst: null,
    fov: [18, 55],
  },
  swivel: {
    kind: "swivel",
    name: "Swivel gun",
    speed: 70,
    minSpeed: 70,
    minPitch: -0.6,
    maxPitch: 0.4,
    restPitch: 0.06,
    yawRate: 1.6,
    pitchRate: 1.2,
    fine: 0.25,
    keys: { rate: 0.3, spinUp: 0.3, coast: 0.15 },
    reload: 2 * 60,
    projectile: { radius: 0.05, density: 7000, gravity: 1, cd: 0.47, blast: 0, restitution: 0.25 },
    pellets: 12,
    spread: 0.06,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 0.3,
    scatter: { angle: 0.004, speed: 0.01 },
    burst: null,
    fov: [30, 65],
  },
  // The engines throw what their parts give them (engines.ts): the speeds here are only about what that comes to at the least
  // and the most weight or winding, and their elevation is the gunner's moment of letting go, or the beam that stops the arm.
  trebuchet: {
    kind: "trebuchet",
    name: "Trebuchet",
    speed: 41,
    minSpeed: 25,
    minPitch: 0,
    maxPitch: 0,
    restPitch: 0,
    // Four men and two levers under the back of the frame.
    yawRate: 0.2,
    pitchRate: 0,
    fine: 0.3,
    keys: { rate: 0.6, spinUp: 1.1, coast: 0.6 },
    reload: 22 * 60,
    projectile: { radius: 0.56, density: 2719, gravity: 1, cd: 0.47, blast: 1, restitution: 0.1, power: 2.8 },
    pellets: 1,
    spread: 0,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 1.0,
    // The same weight let go at the same moment falls in the same place, near enough: what you learn from one throw holds for the next.
    scatter: { angle: 0.003, speed: 0.003 },
    burst: null,
    fov: [14, 58],
  },
  catapult: {
    kind: "catapult",
    name: "Catapult",
    speed: 28,
    minSpeed: 14,
    minPitch: 0,
    maxPitch: 0,
    restPitch: 0,
    yawRate: 0.55,
    pitchRate: 0,
    fine: 0.3,
    keys: { rate: 0.5, spinUp: 0.6, coast: 0.3 },
    reload: 8 * 60,
    projectile: { radius: 0.135, density: 2700, gravity: 1, cd: 0.6, blast: 0, restitution: 0.2 },
    pellets: 18,
    // (Of its speed, to either side: they do not leave the cup in step.)
    spread: 0.032,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 0.6,
    scatter: { angle: 0.006, speed: 0.01 },
    burst: null,
    fov: [20, 58],
  },
  // 5.4: a giant throws a trebuchet's stone as far as you ask him to, up to a third of its way. His elevation is his own.
  giant: {
    kind: "giant",
    name: "Giant",
    speed: 24,
    minSpeed: 8,
    minPitch: 0,
    maxPitch: 0,
    restPitch: 0,
    yawRate: 0.9,
    pitchRate: 0,
    fine: 0.3,
    keys: { rate: 0.7, spinUp: 0.5, coast: 0.4 },
    reload: 7 * 60,
    projectile: { radius: 0.56, density: 2719, gravity: 1, cd: 0.47, blast: 1, restitution: 0.1, power: 2.8 },
    pellets: 1,
    spread: 0,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 1.0,
    scatter: { angle: 0.004, speed: 0.006 },
    burst: null,
    fov: [20, 62],
  },
  // 5.9: the great gun on the hill. One stone a minute, as heavy as a trebuchet's and twice as fast: from the hill it takes two
  // seconds to either castle, in an arc that just clears a front tower on its way to the upper half of the keep.
  bombard: {
    kind: "bombard",
    name: "Great gun",
    speed: 48,
    minSpeed: 48,
    minPitch: -0.12,
    maxPitch: 0.6,
    restPitch: 0.22,
    // Six men and two levers.
    yawRate: 0.16,
    pitchRate: 0.12,
    fine: 0.3,
    keys: { rate: 0.6, spinUp: 1.0, coast: 0.5 },
    reload: 60 * 60,
    projectile: { radius: 0.56, density: 2719, gravity: 1, cd: 0.47, blast: 1, restitution: 0.1, power: 2.8 },
    pellets: 1,
    spread: 0,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 1.0,
    scatter: { angle: 0.004, speed: 0.006 },
    burst: null,
    fov: [14, 55],
  },
  // 5.5: two arms in twisted sinew, and a bolt of ash as long as a man. Quick to lay and quick to wind; flat as far as the
  // stream, and falling after it, so that the far wall has to be judged. What it does to what it strikes: rope.ts, BOLT.
  springald: {
    kind: "springald",
    name: "Springald",
    speed: 88,
    minSpeed: 88,
    minPitch: -0.35,
    maxPitch: 0.35,
    restPitch: 0.05,
    yawRate: 0.8,
    pitchRate: 0.5,
    fine: 0.22,
    keys: { rate: 0.4, spinUp: 0.4, coast: 0.2 },
    reload: 200,
    projectile: { radius: 0.09, density: 7860, gravity: 1.7, wind: 2.5, tail: 1.5, cd: 0.3, blast: 0, restitution: 0.05 },
    pellets: 1,
    spread: 0,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 0.5,
    scatter: { angle: 0.003, speed: 0.006 },
    burst: null,
    fov: [16, 55],
  },
  // 5.5: the same again three times the size, on a frame of whole trees, with a drum of rope behind it. Its dart goes as far
  // as the enemy's keep and not much further. Then the work begins: rope.ts, LINE.
  harpoon: {
    kind: "harpoon",
    name: "Harpoon",
    speed: 62,
    minSpeed: 62,
    minPitch: -0.06,
    maxPitch: 0.5,
    // (As it stands its dart goes into the tower before it: whoever only fires has hold of something.)
    restPitch: 0.18,
    // Two men and a lever.
    yawRate: 0.32,
    pitchRate: 0.24,
    fine: 0.25,
    keys: { rate: 0.5, spinUp: 0.7, coast: 0.35 },
    // (From the moment the rope is on its drum again.)
    reload: 6 * 60,
    projectile: { radius: 0.12, density: 8290, gravity: 1.3, wind: 2, tail: 1, cd: 0.35, blast: 0, restitution: 0.02 },
    pellets: 1,
    spread: 0,
    fuseMin: 0,
    fuseMax: 0,
    chainLength: 0,
    chainSpin: 0,
    spinRate: 0,
    arcSeconds: 0.7,
    scatter: { angle: 0.003, speed: 0.006 },
    burst: null,
    fov: [16, 55],
  },
};

/** 5.5: it throws a bolt, which stays in what it strikes (rope.ts, BOLT). */
export const isBolt = (kind: WeaponKind): kind is "springald" => kind === "springald";
/** 5.5: it throws a harpoon with a rope to it, and its crew haul (rope.ts, LINE). It stands on open ground, as the engines do. */
export const isLine = (kind: WeaponKind): kind is "harpoon" => kind === "harpoon";
/** What needs no powder: machines of rope and timber, and whoever throws with his own arm. */
export const isSpring = (kind: WeaponKind): boolean => isEngine(kind) || isBolt(kind) || isLine(kind);

/** 5.9: a gun that fires a stone of two tonnes: what it does is what a trebuchet's does. */
export const isGreat = (kind: WeaponKind): kind is "bombard" => kind === "bombard";

/** Foundry upgrades (M3, arsenal.ts): one per gun, each a trade-off. */
export type UpgradeKind = "heavyShot" | "rifled" | "heavyShell" | "quickLoader" | "longChain" | "heavyBalls" | "canister" | "longBarrel" | "steelArms" | "quickWinch" | "doubleRope" | "greasedDrum";

export interface Emplacement {
  id: number;
  /** The gun it holds (for an empty slot, the first it could take: see `empty`). */
  weapon: WeaponKind;
  /** An empty slot (M3): no gun until one is bought; it never fires. */
  empty?: boolean;
  /** The guns this slot can take (M3). */
  allowed?: WeaponKind[];
  /** Its Foundry upgrade, if it has one (M3). */
  upgrade?: UpgradeKind;
  /** Where it is, as its owner would say it (M3). */
  place?: string;
  /** Pivot point of the weapon in world space. */
  x: number;
  y: number;
  z: number;
  /** Rest aim, and how far it may turn either side of it. */
  baseYaw: number;
  yawLimit: number;
  /** Muzzle distance from the pivot along the barrel: shots start there. */
  barrel: number;
}

/** The player's castle (castle 1, centred at z = -150, facing +Z). */
export const ASHWRIGHT_EMPLACEMENTS: Emplacement[] = [
  { id: 0, weapon: "longGun", x: 0, y: 9.7, z: -133.6, baseYaw: 0, yawLimit: 0.7, barrel: 1.8 },
  { id: 1, weapon: "mortar", x: 0, y: 0.9, z: -146.5, baseYaw: 0, yawLimit: 0.9, barrel: 0.9 },
  { id: 2, weapon: "chainShot", x: -15, y: 13.8, z: -135, baseYaw: 0.08, yawLimit: 0.9, barrel: 1.6 },
  { id: 3, weapon: "swivel", x: 15, y: 13.8, z: -135, baseYaw: -0.08, yawLimit: 1.2, barrel: 1.1 },
];

/** Gameplay air: drag uses real sphere drag scaled by this, so wind and drag read in a 150 m valley. */
export const AIR_DENSITY = 1.225;
export const AIR_SCALE = 8;
