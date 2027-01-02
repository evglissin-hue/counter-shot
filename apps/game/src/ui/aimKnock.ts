// The knock (the quality pass, the owner's ask of December 6: aiming a bit more interesting and harder): a gun fired by
// hand jumps off its lay as the shot leaves, so the gunner lays it again before the next one. Page only: the jump moves
// the lay the page sends with the next `fire` (an input like any other), never the shot that made it.
// Pure and deterministic: a small integer hash of (seed, slot, shot), no Math.random, so a check sees the same jumps.

import type { WeaponKind } from "@keepfall/content";

/**
 * Aim help: by eye (the standard since phase 5, the owner: "too easy to aim"): the marks on the sight and where your last
 * shot fell, no drawn flight; the first part of the flight; or the whole of it (easy).
 */
export type AimHelp = "eye" | "partial" | "full";

/** Read a stored or chosen aim help; anything unknown is the standard. */
export function parseAimHelp(v: string | null | undefined): AimHelp {
  return v === "full" || v === "partial" ? v : "eye";
}

const DEG = Math.PI / 180;

/**
 * The most a weapon jumps per shot, in degrees: bearing and elevation. (December 28, the owner: "it flies exactly where you are
 * aiming it". A third of a degree was half a metre at the wall, and the next ball went where the last one had; a degree is two
 * metres, so every shot is laid.)
 */
export const KNOCK_DEG: Record<WeaponKind, { yaw: number; pitch: number }> = {
  longGun: { yaw: 1.1, pitch: 0.8 },
  chainShot: { yaw: 1.1, pitch: 0.8 },
  swivel: { yaw: 0.4, pitch: 0.4 },
  // The mortar's charge sets its range: it jumps in bearing only.
  mortar: { yaw: 1, pitch: 0 },
  // Fifteen tonnes of timber stay where they are; a catapult hops.
  trebuchet: { yaw: 0, pitch: 0 },
  catapult: { yaw: 0.9, pitch: 0 },
  giant: { yaw: 0, pitch: 0 },
  // 5.5: the quick one hardly moves; the harpoon is not laid again until its rope is in.
  springald: { yaw: 0.5, pitch: 0.4 },
  harpoon: { yaw: 0.4, pitch: 0.3 },
  // Nine tonnes of iron on a sledge: it goes back, not aside. And a minute goes by before the next.
  bombard: { yaw: 0.5, pitch: 0.3 },
};

/** The most a kind jumps (a kind not in the table jumps as the long gun). */
export function knockMost(weapon: string): { yaw: number; pitch: number } {
  return (KNOCK_DEG as Record<string, { yaw: number; pitch: number }>)[weapon] ?? KNOCK_DEG.longGun;
}

/** Each axis jumps between this share of its most and all of it. */
export const KNOCK_LEAST = 0.35;
/** The crew's skill, green (0) to veteran (3), steadies the gun. */
export const CREW_SCALE = [1, 0.85, 0.7, 0.5] as const;
/** A gun with nobody at its posts, laid and fired by your own hand alone. */
export const ALONE_SCALE = 1.15;

/** How much a crew steadies its gun: `crew` is the men at its posts (0: you alone), null when there is no household. */
export function crewScale(level: number, crew: number | null): number {
  if (crew === 0) return ALONE_SCALE;
  return CREW_SCALE[Math.max(0, Math.min(3, level | 0))];
}

/** A small integer hash (32 bit) of a few integers, evenly spread. */
function mix(...n: number[]): number {
  let h = 0x9e3779b9;
  for (const v of n) {
    h = Math.imul(h ^ (v | 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}
/** 0 (inclusive) to 1 (exclusive) from the hash of the inputs and a lane. */
const unit = (seed: number, slot: number, shot: number, lane: number) => mix(seed, slot, shot, lane) / 4294967296;

export interface KnockInput {
  weapon: string;
  /** The crew's skill level, 0 to 3. */
  level: number;
  /** Men at the gun's posts (0: you alone), or null where there is no household (the Practice range). */
  crew: number | null;
  /** The match's seed. */
  seed: number;
  /** The gun's slot. */
  slot: number;
  /** That gun's count of shots fired by hand this match before this one (0 for the first). */
  shot: number;
}

/** The gun's jump for this shot, in radians. */
export function knockFor(k: KnockInput): { yaw: number; pitch: number } {
  const most = knockMost(k.weapon);
  const s = crewScale(k.level, k.crew);
  const axis = (deg: number, lane: number) => {
    if (deg <= 0) return 0;
    const size = KNOCK_LEAST + (1 - KNOCK_LEAST) * unit(k.seed, k.slot, k.shot, lane);
    const sign = unit(k.seed, k.slot, k.shot, lane + 1) < 0.5 ? -1 : 1;
    return sign * size * deg * DEG * s;
  };
  return { yaw: axis(most.yaw, 1), pitch: axis(most.pitch, 3) };
}

/**
 * Does a knock apply (1) or not (0)? Not in the guided match, a replay or the title, nor with the easy aim help. In a siege
 * it does (phase 5), but for the first two, where the gun itself is what is being learned (`learning`).
 */
export function knockScale(o: { mode: string | null; aimHelp: AimHelp; learning?: boolean }): 0 | 1 {
  if (o.aimHelp === "full" || o.learning) return 0;
  return o.mode === "versus" || o.mode === "online" || o.mode === "practice" || o.mode === "siege" ? 1 : 0;
}

/** Seconds the jump takes to come in after the shot leaves. */
export const KNOCK_SECONDS = 0.18;
/** Ease out: the share of the jump in by `u` (0 to 1) of its time. */
export function knockEase(u: number): number {
  const c = u < 0 ? 0 : u > 1 ? 1 : u;
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

/** The first part of the arc is this share of what it was before the quality pass. */
export const ARC_SHARE = 0.7;

/** Seconds your last shot's trail stays after it lands (with the first part of the flight shown): 6 s, or the reload and 2 s. */
export function marksHold(reloadSeconds: number): number {
  return Math.max(6, reloadSeconds + 2);
}

/** The first-time note. */
export const KNOCK_NOTE = "The gun jumps when it fires. Lay it again before the next shot";
export const KNOCK_TOLD_KEY = "keepfall.knockTold";
