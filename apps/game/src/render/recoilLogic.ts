// The gun's kick and its reload stage (look round L1): pure rules, no three, so Node can test them.
//
// A gun that has fired leaps back on its carriage, stays back while the crew load, and is run out again late in
// the reload, so a gun that sits run out is a loaded gun. All of it is a function of two numbers the renderer keeps
// per gun: the age of the shot (seconds on the renderer's clock) and the reload stage (0 just fired, 1 loaded).
// Nothing here feeds the match.

import type { WeaponKind } from "@keepfall/content";

/** Metres the gun's carriage and barrel roll back on a shot (the mortar's and the swivel's are their own kick, see `kick`). */
export const RECOIL_BACK: Record<WeaponKind, number> = { longGun: 0.55, chainShot: 0.6, mortar: 0, swivel: 0.12, trebuchet: 0, catapult: 0, giant: 0, bombard: 0.9, springald: 0.08, harpoon: 0.14 };
/** How long the leap back takes (s), eased to a stop; how much farther the ropes let it go as they take it up (m), and for how long. */
export const LEAP_TIME = 0.07;
const STRETCH = 0.026, STRETCH_TIME = 0.17;
/** The barrel jumps in its carriage: its muzzle goes up this far (radians), and it is back on its quoin, a little bounce and all, in this time (s). */
const JUMP = 0.024, JUMP_TIME = 0.34;
/** The taut ropes hum: how wide (m), how fast (a second), and how soon it dies away (s). */
const HUM = 0.016, HUM_RATE = 15, HUM_FADE = 0.13;
/** The run out: from this reload stage to that one the crew heave the gun forward again. */
export const RUN_OUT_FROM = 0.75;
export const RUN_OUT_TO = 0.92;
/** They heave it out in so many heaves, with a breath between. */
const HEAVES = 3;
/** The mortar's bed thuds down this far (m), comes back in MORTAR_TIME, and its barrel kicks up a little (radians). */
export const MORTAR_DIP = 0.05;
export const MORTAR_PITCH = 0.03;
export const MORTAR_TIME = 0.25;
/** The swivel's barrel springs back along its axis in this time (s). */
export const SWIVEL_TIME = 0.2;
/** How long a springald and a harpoon shudder after a shot (s), and how far their nose nods (rad). */
const SPRING_TIME = { springald: 0.34, harpoon: 0.6 }, SPRING_NOD = { springald: 0.02, harpoon: 0.028 };
/** Guns that are run out again late in the reload (the mortar and the swivel are not; the great gun on its sledge is, but it has no ropes to hum). */
export function runsOut(kind: WeaponKind): boolean {
  return kind === "longGun" || kind === "chainShot";
}

export function smooth01(u: number): number {
  const c = u < 0 ? 0 : u > 1 ? 1 : u;
  return c * c * (3 - 2 * c);
}

/** How far out the crew have heaved it (0..1) when so much of the time for it has gone. */
function heaved(u: number): number {
  if (u <= 0 || u >= 1) return u <= 0 ? 0 : 1;
  const k = Math.floor(u * HEAVES);
  return (k + smooth01((u * HEAVES - k) / 0.62)) / HEAVES;
}

/** How far the breeching ropes swing (m) `age` seconds after the shot: they are plucked as the gun fetches up on them. */
export function ropeHum(kind: WeaponKind, age: number): number {
  const t = age - LEAP_TIME;
  return !runsOut(kind) || t <= 0 || t > 0.8 ? 0 : HUM * Math.exp(-t / HUM_FADE) * Math.sin(2 * Math.PI * HUM_RATE * t);
}

/** What a gun's carriage is doing: `back` metres back along its own -Z (the swivel's: its barrel along its axis), `down` metres (the mortar's bed), `pitch` radians of extra barrel elevation. */
export interface Kick {
  back: number;
  down: number;
  pitch: number;
}

/** The kick of `kind`, `age` seconds after its shot, at reload stage `stage` (1 for a gun that never fired: age Infinity). */
export function kick(kind: WeaponKind, age: number, stage: number, out: Kick = { back: 0, down: 0, pitch: 0 }): Kick {
  out.back = 0;
  out.down = 0;
  out.pitch = 0;
  if (age < 0) age = 0;
  if (kind === "longGun" || kind === "chainShot" || kind === "bombard") {
    const u = Math.min(1, age / LEAP_TIME);
    const leap = 1 - (1 - u) * (1 - u) * (1 - u);
    const give = (age - LEAP_TIME) / STRETCH_TIME;
    out.back = RECOIL_BACK[kind] * leap * (1 - heaved((stage - RUN_OUT_FROM) / (RUN_OUT_TO - RUN_OUT_FROM))) + (give > 0 && give < 1 ? STRETCH * Math.sin(Math.PI * give) : 0);
    const j = age / JUMP_TIME;
    // Up at once and down again under its own weight, then once more, a quarter as high.
    if (j < 1) out.pitch = j < 0.7 ? JUMP * Math.sin(Math.PI * Math.sqrt(j / 0.7)) : JUMP * 0.22 * Math.sin((Math.PI * (j - 0.7)) / 0.3);
  } else if (kind === "mortar") {
    if (age < MORTAR_TIME) {
      const rise = Math.min(1, age / 0.03);
      const fall = 1 - smooth01((age - 0.03) / (MORTAR_TIME - 0.03));
      out.down = MORTAR_DIP * rise * fall;
      out.pitch = MORTAR_PITCH * rise * fall;
    }
  } else if (kind === "springald" || kind === "harpoon") {
    // A spring let go: the whole of it jumps on its foot, nose down and up again, and shudders to a stand.
    const T = SPRING_TIME[kind];
    if (age < T) {
      const u = age / T, rise = Math.min(1, age / 0.02), fade = (1 - u) * (1 - u);
      out.back = RECOIL_BACK[kind] * rise * fade * Math.cos(u * Math.PI * 2.5);
      out.pitch = -SPRING_NOD[kind] * rise * fade * Math.sin(u * Math.PI * 5 + 0.9);
    }
  } else if (kind === "swivel" && age < SWIVEL_TIME) {
    const rise = Math.min(1, age / 0.025);
    out.back = RECOIL_BACK.swivel * rise * (1 - smooth01((age - 0.025) / (SWIVEL_TIME - 0.025)));
  }
  return out;
}

// --- the reload stage ----------------------------------------------------------------------------

/** One gun's reload stage and what it is following. */
export interface StageState {
  /** 0 just fired .. 1 loaded. */
  stage: number;
  /** Ticks the whole reload takes (a first guess from the content, then the largest the feed has shown). */
  full: number;
  /** The stage the last feed since the shot gave, or -1 when none has come. */
  fed: number;
  /** Seconds since the last shot on the renderer clock (1e6 for a gun that never fired). */
  age: number;
  /** The shots it has fired, which blacken it, and how hot they have made it (0..1), which it loses again. */
  shots: number;
  heat: number;
}

export function newStage(): StageState {
  return { stage: 1, full: 1, fed: -1, age: 1e6, shots: 0, heat: 0 };
}

/** What a shot adds to a gun's heat, and the seconds in which it loses two thirds of it: one that fires as fast as it is loaded is hot after four or five. */
const HEAT_SHOT = 0.27, HEAT_FADE = 28;
/** How black a gun is after so many shots (0..1): most of it comes with the first half dozen. */
export function sootOf(shots: number): number {
  return 1 - Math.exp(-shots / 5);
}

/** A shot: the reload starts over, and its length is a guess until the feed says. */
export function stageFire(s: StageState, fullGuess: number) {
  s.stage = 0;
  s.full = Math.max(1, fullGuess);
  s.fed = -1;
  s.age = 0;
  s.shots++;
  s.heat = Math.min(1, s.heat + HEAT_SHOT);
}

/** The reload starts over without a shot (5.5: a harpoon's, once its rope is home). */
export function stageAgain(s: StageState, fullGuess: number) {
  s.stage = 0;
  s.full = Math.max(1, fullGuess);
  s.fed = -1;
}

/** The page's reload for this gun (ticks left, as the match reports it). A feed only ever moves the stage forward. */
export function stageFeed(s: StageState, left: number) {
  if (left > 0) {
    s.full = Math.max(s.full, left);
    const f = 1 - left / s.full;
    s.fed = f;
    if (f > s.stage) s.stage = f;
  } else {
    s.fed = 1;
    s.stage = 1;
  }
}

/** A frame of the renderer's own clock (slow motion slows it): the stage creeps on between feeds, never far past the last one. */
export function stageStep(s: StageState, dt: number) {
  if (dt > 0) {
    s.age = Math.min(1e6, s.age + dt);
    s.heat *= Math.exp(-dt / HEAT_FADE);
  }
  if (s.stage >= 1 || !(dt > 0)) return;
  const next = s.stage + (dt * 60) / s.full;
  const limit = s.fed >= 0 ? Math.min(1, s.fed + 2 / s.full) : 1;
  const to = Math.min(limit, next);
  if (to > s.stage) s.stage = to;
}

// --- a bent beam ---------------------------------------------------------------------------------

/** How far a beam is bent, and how fast that changes. */
export interface Bent {
  flex: number;
  flexV: number;
}

/** `dt` seconds of a beam springing towards `to`: `rate` (rad/s) is how fast it swings, `still` (1/s) how soon it is at rest, and it never bends past `most`. */
export function springBeam(b: Bent, to: number, rate: number, still: number, most: number, dt: number) {
  if (!(dt > 0)) return;
  const n = Math.ceil(dt * Math.max(60, rate * 4)), h = dt / n;
  for (let i = 0; i < n; i++) {
    b.flexV += (rate * rate * (to - b.flex) - 2 * still * b.flexV) * h;
    b.flex = Math.max(-most, Math.min(most, b.flex + b.flexV * h));
  }
}

// --- the powder box --------------------------------------------------------------------------------

export const BOX_KEGS = 4;

/** Kegs shown in a gun's powder box: none for no charges, else the share of its capacity, rounded up, at most four. */
export function kegCount(charges: number, capacity: number): number {
  if (!(charges > 0)) return 0;
  if (!(capacity > 0)) return BOX_KEGS;
  return Math.min(BOX_KEGS, Math.max(1, Math.ceil((BOX_KEGS * charges) / capacity)));
}
