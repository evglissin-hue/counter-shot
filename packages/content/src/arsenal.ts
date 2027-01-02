// A castle's guns in a match (phase 2 M3), as data: its ten emplacements
// (the four armed ones, four empty slots to buy guns for, the ground an
// engine stands on in battles that have one, and the gun on its hill in
// battles where pay comes by road), what a gun
// costs, and the Foundry's upgrades, each a trade-off. armedWeapon() gives
// the weapon a gun fires as, with its upgrade worked in: the sim fires it and
// the page aims with it, so the aim help knows every upgrade.
// Starting numbers for tuning: everything here is data.

import { DPI } from "@keepfall/core";
import { DIST } from "./field";
import { HILL, hillAt } from "./map";
import { HILL_MEN, hillYaw } from "./road";
import { GIANT_RIDE } from "./giants";
import { ASHWRIGHT_EMPLACEMENTS, isEngine, WEAPONS, type Emplacement, type UpgradeKind, type WeaponDef, type WeaponKind } from "./weapons";

/**
 * The most guns a castle has of its own (the owner, December 28: "the number of guns right now is a little bit overwhelming.
 * We can have maybe up to 4 or 5 max active guns per castle"). It used to come to ten: four to begin with, four more to buy, a
 * great engine and the one on the hill. Now nations buy no guns at all: each has its three or four, all of them different,
 * and the gun on the hill is the fifth, for as long as its men hold it (nations.ts). This is the rule behind that, for a
 * siege in which a place is for sale: whoever has so many buys no more.
 */
export const GUNS_MOST = 5;

/** Gold for a gun in an empty slot. */
export const WEAPON_COST: Record<WeaponKind, number> = { longGun: 220, mortar: 300, chainShot: 160, swivel: 120, trebuchet: 360, catapult: 180, giant: 0, bombard: 0, springald: 150, harpoon: 260 };

/**
 * Guns stand on real masonry and can be knocked out (the owner's request
 * after M5: something besides the keep worth shooting at). A gun goes out of
 * action when the masonry it stands on gives way (its tower top or wall walk:
 * the top two courses under it), when a ball strikes the gun itself, or when a
 * shell bursts beside it (3.6: a chain shot sweeps its crew down as men, and
 * leaves the gun up). Distances are from the gun's trunnions.
 */
export const GUN_HITS = {
  /** A single ball must strike the gun itself, square: the radius of its barrel and carriage (m), by kind (an engine: of its frame). */
  body: { longGun: 0.45, mortar: 0.5, chainShot: 0.45, swivel: 0.3, trebuchet: 2.6, catapult: 1.1, giant: 0, bombard: 1.1, springald: 0.5, harpoon: 1.2 } as Record<WeaponKind, number>,
  /** Where that is on an engine, over the ground it stands on (m): the middle of its frame, not its axle. */
  engine: { trebuchet: 3.4, catapult: 0.9 },
  /** A shell bursting within this share of its burst's radius of a gun blows it off its bed. */
  burst: 0.65,
  /** The slowest a shot may fly and still knock a gun out (m/s). */
  minSpeed: 15,
  /** A gun falls once less than this share of the masonry under it stands, and is put back only once this much stands again. */
  mountOut: 0.5,
  mountBack: 0.8,
  /** A gun on a timber frame (REMOUNT.timber) is struck by whatever passes this near it (m): it, the planks its crew stand on and the heads of the posts. Lower down a ball goes through between them. */
  frame: 1.1,
  /** Masonry under a gun: pieces whose tops lie within this far below the floor it stands on (two courses). */
  mountDepth: 0.9,
  /** On a wall walk, pieces within this far of the gun (m); in a tower, the whole top of the ring. */
  mountReach: 1.7,
} as const;

/**
 * Putting a knocked-out gun back: its crew needs this long, and the masonry
 * under it must stand again (masons rebuild it like any other damage). Free:
 * a share of the gun's cost starved behind the masons, who spend every coin
 * as it comes in, and a castle that lost its guns could never get them back.
 */
export const REMOUNT = {
  /** Ticks from being knocked out until it can be put back. */
  ticks: 30 * 60,
  /**
   * December 28: with its masonry still down after so many ticks its crew sets it up on a timber frame where the wall was, good
   * until the next ball that strikes it or until the wall is back. (In a battle, not in a siege of the march.) With walls that
   * give to every ball a gun on one was out for four or five minutes of a battle of six, and with five guns that is a fifth of
   * them gone at a stroke.
   */
  timber: 75 * 60,
  /** Gold, as a share of what the gun costs (rounded). */
  share: 0,
} as const;

/** Gold to put a gun of this kind back on its mount. */
export function remountCost(kind: WeaponKind): number {
  return Math.round(WEAPON_COST[kind] * REMOUNT.share);
}

/** A gun's muzzle distance from its pivot (m): what a slot takes when a gun is bought for it. */
export const BARREL: Record<WeaponKind, number> = { longGun: 1.8, mortar: 0.9, chainShot: 1.6, swivel: 1.1, trebuchet: 0, catapult: 0, giant: 0, bombard: 3, springald: 1.1, harpoon: 2.2 };

const WALL_GUNS: WeaponKind[] = ["longGun", "chainShot", "swivel"];

/** The slot an engine stands in (phase 5), and the one for the gun on the castle's hill (5.2). */
export const ENGINE_SLOT = 8;
export const HILL_SLOT = 9;
/** 5.4: and the one on a giant's shoulder: it goes where he goes, and is nowhere while there is none to ride. */
export const GIANT_SLOT = 10;

/**
 * The player's castle's eleven emplacements (castle 1, facing +z): the Practice
 * range's four guns as they are, then four empty slots: the front wall either
 * side of the gate (in a crenel), the back left tower, and a second mortar pit
 * beside the first, in front of the keep; then the ground for an engine, the
 * gun on the hill, and a giant's shoulder.
 * Ids 0 to 10.
 */
export const ASHWRIGHT_SLOTS: Emplacement[] = [
  { ...ASHWRIGHT_EMPLACEMENTS[0], allowed: ["longGun"], place: "the gate wall" },
  { ...ASHWRIGHT_EMPLACEMENTS[1], allowed: ["mortar"], place: "the mortar pit" },
  { ...ASHWRIGHT_EMPLACEMENTS[2], allowed: ["chainShot"], place: "the front right tower" },
  { ...ASHWRIGHT_EMPLACEMENTS[3], allowed: ["swivel"], place: "the front left tower" },
  { id: 4, weapon: "longGun", empty: true, allowed: WALL_GUNS, place: "the front wall, left of the gate", x: 8.1, y: 9.7, z: -133.6, baseYaw: 0, yawLimit: 0.8, barrel: BARREL.longGun },
  { id: 5, weapon: "longGun", empty: true, allowed: WALL_GUNS, place: "the front wall, right of the gate", x: -8.1, y: 9.7, z: -133.6, baseYaw: 0, yawLimit: 0.8, barrel: BARREL.longGun },
  { id: 6, weapon: "longGun", empty: true, allowed: WALL_GUNS, place: "the back left tower, for long shots", x: 15, y: 13.8, z: -165, baseYaw: -0.06, yawLimit: 0.75, barrel: BARREL.longGun },
  // A second pit beside the first, in front of the keep (M5 audit: behind the keep, its shells hit its own keep).
  { id: 7, weapon: "mortar", empty: true, allowed: ["mortar"], place: "the second mortar pit", x: 3.2, y: 0.9, z: -147.2, baseYaw: 0, yawLimit: 0.9, barrel: BARREL.mortar },
  // Phase 5: the engine's ground, on the meadow before the gate, on its owner's right and clear of the roads. Nothing can be bought for it: a battle has an engine there or it has not (engines.ts).
  { id: ENGINE_SLOT, weapon: "trebuchet", empty: true, allowed: [], place: "the meadow before the gate", x: -15, y: 1, z: -106, baseYaw: 0, yawLimit: 0.56, barrel: BARREL.trebuchet },
  // Phase 5: the gun on the hill. Nobody buys it: it is there where pay comes by road (Hills), and soldiers serve it. 5.9: there is one hill, so this place and
  // the other castle's are the same, and the gun in them is the same great gun, turned to face the one or the other by whoever has it. (Each a finger's
  // breadth to its own side of the middle, so that whoever tells a gun's castle by where it stands is told right.)
  { id: HILL_SLOT, weapon: "bombard", empty: true, allowed: [], place: "the hill", x: hillAt(1).x, y: HILL.h + HILL_MEN.y, z: hillAt(1).z - 0.01, baseYaw: hillYaw(1), yawLimit: HILL_MEN.yawLimit, barrel: BARREL.bombard },
  // 5.4: a giant's shoulder (Giants.ride moves it about; he turns all the way round).
  { id: GIANT_SLOT, weapon: "giant", empty: true, allowed: [], place: "a giant's shoulder", x: 0, y: GIANT_RIDE.up, z: -170, baseYaw: 0, yawLimit: GIANT_RIDE.turn, barrel: BARREL.giant },
];

/** Your left is the right of whoever stands opposite. */
const across = (place: string | undefined): string | undefined => place?.replace(/\b(left|right)\b/, (w) => (w === "left" ? "right" : "left"));

/**
 * The enemy castle's emplacements: the player's, as in a mirror across the
 * middle of the field (both castles are symmetric across x = 0, so each lands
 * on the same wall or tower). Ids follow the player's. Yaws stay near the base
 * yaw, so turn limits work unchanged. The hill is the one place both have.
 * (5.9: they were turned round the middle until the hill and the gold lay on
 * the same side for both. The gun that looks at the hill from the one castle
 * has to look at it from the other as well: with a chain shot over it on one
 * side only, that side won seven battles of eight.)
 */
export const ENEMY_EMPLACEMENTS: Emplacement[] = ASHWRIGHT_SLOTS.map((e, i) => ({
  ...e, id: ASHWRIGHT_SLOTS.length + i, z: -DIST - e.z, baseYaw: i === HILL_SLOT ? hillYaw(0) : DPI - e.baseYaw, place: across(e.place),
}));

/** Every emplacement in a match: the player's castle first, then the enemy's. */
export const MATCH_EMPLACEMENTS: Emplacement[] = [...ASHWRIGHT_SLOTS, ...ENEMY_EMPLACEMENTS];

/** Slots per castle in a match. */
export const SLOTS_PER_CASTLE = ASHWRIGHT_SLOTS.length;

/**
 * The range's emplacements: a match's, but after the four guns come one of each engine, out on the meadow either side of the
 * road (nothing is bought there, so their places are free). The first RANGE_GUNS are yours to use.
 */
export const RANGE_GUNS = 6;
export const RANGE_EMPLACEMENTS: Emplacement[] = MATCH_EMPLACEMENTS.map((e) => {
  const { empty, ...ground } = ASHWRIGHT_SLOTS[ENGINE_SLOT];
  void empty;
  if (e.id === 4) return { ...ground, id: 4 };
  if (e.id === 5) return { ...ground, id: 5, weapon: "catapult", x: 10, z: -112, yawLimit: 0.7 };
  return e;
});

export interface UpgradeDef {
  kind: UpgradeKind;
  weapon: WeaponKind;
  name: string;
  /** What it gives and what it costs you, for the build wheel. */
  blurb: string;
  cost: number;
  /** Multiples of the weapon's own: muzzle speed, reload, scatter, a full blast's radius, a weak blast, a burst's reach, the grapeshot cone, the chain, the ball's density. */
  speed?: number;
  reload?: number;
  scatter?: number;
  power?: number;
  blast?: number;
  burst?: number;
  spread?: number;
  chain?: number;
  density?: number;
  /** Grapeshot balls per shot (instead of the weapon's own). */
  pellets?: number;
  /** 5.5: a harpoon's rope: what it bears before its strands part, and how fast it runs back on to its drum. */
  bears?: number;
  runs?: number;
}

/** The Foundry's upgrades: one per gun, two to choose from for each kind. */
export const UPGRADES: Record<UpgradeKind, UpgradeDef> = {
  heavyShot: { kind: "heavyShot", weapon: "longGun", name: "Heavy shot", blurb: "A 20% bigger breach; 12% slower, so it drops more", cost: 140, power: 1.2, speed: 0.88, density: 1.35 },
  rifled: { kind: "rifled", weapon: "longGun", name: "Rifled barrel", blurb: "Scatter cut to 40%; reloads 30% slower", cost: 140, scatter: 0.4, reload: 1.3 },
  heavyShell: { kind: "heavyShell", weapon: "mortar", name: "Heavy shell", blurb: "A 20% bigger burst; a little less reach", cost: 140, burst: 1.2, speed: 0.93 },
  quickLoader: { kind: "quickLoader", weapon: "mortar", name: "Quick loader", blurb: "Reloads in 70% of the time; scatters 60% more", cost: 140, reload: 0.7, scatter: 1.6 },
  longChain: { kind: "longChain", weapon: "chainShot", name: "Long chain", blurb: "Scythes 40% wider; weaker on stone", cost: 140, chain: 1.4, blast: 0.85 },
  heavyBalls: { kind: "heavyBalls", weapon: "chainShot", name: "Heavy balls", blurb: "50% harder on stone; 10% slower", cost: 140, blast: 1.5, speed: 0.9, density: 1.3 },
  canister: { kind: "canister", weapon: "swivel", name: "Canister", blurb: "18 balls in a wider cone", cost: 140, pellets: 18, spread: 1.35 },
  // 5.5: what a foundry is to those who have no gun to cast: it makes their iron.
  steelArms: { kind: "steelArms", weapon: "springald", name: "Steel arms", blurb: "A bolt flies 15% faster; 15% slower to wind", cost: 120, speed: 1.15, reload: 1.15 },
  quickWinch: { kind: "quickWinch", weapon: "springald", name: "Quick winch", blurb: "Wound in 70% of the time; scatters 60% more", cost: 120, reload: 0.7, scatter: 1.6 },
  doubleRope: { kind: "doubleRope", weapon: "harpoon", name: "Double rope", blurb: "Bears a third more before it parts; 30% longer to lay the next dart", cost: 160, bears: 1.33, reload: 1.3 },
  greasedDrum: { kind: "greasedDrum", weapon: "harpoon", name: "Greased drum", blurb: "The next dart laid in 60% of the time; it runs back faster too", cost: 160, runs: 1.5, reload: 0.6 },
  longBarrel: { kind: "longBarrel", weapon: "swivel", name: "Long barrel", blurb: "A tighter cone and 15% faster; reloads 25% slower", cost: 140, spread: 0.6, speed: 1.15, reload: 1.25 },
};

/** Weapon and upgrade kinds in a fixed order, wherever they are numbered (the page's messages, hashes). */
export const WEAPON_KINDS: WeaponKind[] = ["longGun", "mortar", "chainShot", "swivel", "trebuchet", "catapult", "giant", "bombard", "springald", "harpoon"];
export const UPGRADE_KINDS: UpgradeKind[] = ["heavyShot", "rifled", "heavyShell", "quickLoader", "longChain", "heavyBalls", "canister", "longBarrel", "steelArms", "quickWinch", "doubleRope", "greasedDrum"];

/** The two upgrades a weapon kind can take. */
export function upgradesFor(kind: WeaponKind): UpgradeDef[] {
  return Object.values(UPGRADES).filter((u) => u.weapon === kind);
}

const armed = new Map<string, WeaponDef>();

/**
 * The weapon a gun fires as: its kind's, with its upgrade worked in (the same
 * object as WEAPONS[kind] when it has none, so a gun without an upgrade fires
 * exactly as before). Deterministic: only + - * / of the weapon's numbers.
 */
export function armedWeapon(kind: WeaponKind, upgrade?: UpgradeKind): WeaponDef {
  const base = WEAPONS[kind];
  const u = upgrade ? UPGRADES[upgrade] : undefined;
  if (!u || u.weapon !== kind) return base;
  const key = `${kind}:${upgrade}`;
  const hit = armed.get(key);
  if (hit) return hit;
  const sp = u.speed ?? 1;
  const w: WeaponDef = {
    ...base,
    speed: base.speed * sp,
    minSpeed: base.minSpeed * sp,
    reload: Math.round(base.reload * (u.reload ?? 1)),
    scatter: { angle: base.scatter.angle * (u.scatter ?? 1), speed: base.scatter.speed * (u.scatter ?? 1) },
    projectile: {
      ...base.projectile,
      blast: base.projectile.blast * (u.blast ?? 1),
      density: base.projectile.density * (u.density ?? 1),
      power: (base.projectile.power ?? 1) * (u.power ?? 1),
    },
    pellets: u.pellets ?? base.pellets,
    spread: base.spread * (u.spread ?? 1),
    chainLength: base.chainLength * (u.chain ?? 1),
    burst: base.burst
      ? { ...base.burst, radius: base.burst.radius * (u.burst ?? 1), knock: base.burst.knock * (u.burst ?? 1), crater: base.burst.crater * (u.burst ?? 1) }
      : null,
  };
  armed.set(key, w);
  return w;
}

/** The weapon an emplacement fires as now (its kind and upgrade). */
export function weaponOf(e: Emplacement): WeaponDef {
  return armedWeapon(e.weapon, e.upgrade);
}

/** For tools: forget every upgraded weapon armedWeapon() has made (after content was tuned or restored). */
export function clearArmedCache() {
  armed.clear();
}
