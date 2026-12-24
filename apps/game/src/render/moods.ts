// The light a battle is fought in, as data. A mood is a flat list of colours
// and numbers (the sun, the sky, the haze, the grade, the season, what falls
// from the sky), so any two can be blended: a briefing's light turns into the
// battle's, and a long skirmish runs from morning into night.
//
// Every mood starts from GOLD and says only what differs. Nothing here is
// baked into a shader: the renderer pushes a mood into uniforms.

import * as THREE from "three/webgpu";

/** Colours of a mood (hex, sRGB). */
export interface MoodColors {
  sun: number;
  /** Light from the sky above and from the ground below. */
  hemiSky: number;
  hemiGround: number;
  /** A soft light from the side away from the sun. */
  fill: number;
  zenith: number;
  /** The pale clear band between the horizon and the zenith. */
  mid: number;
  horizon: number;
  /** Below the horizon (seen only past the far hills). */
  ground: number;
  /** The glow round the sun, and its disc. */
  glow: number;
  disc: number;
  haze: number;
  cloudLit: number;
  cloudShade: number;
  /** The warm band low along the horizon under the sun. */
  band: number;
  fog: number;
  fogSun: number;
  /** Multiplies the grass and the leaves (white: as painted). */
  grass: number;
  leaf: number;
}

/** Numbers of a mood. */
export interface MoodNumbers {
  /** Where the sun (or moon) stands: degrees from straight ahead of the player's guns, turning left, and degrees up. */
  az: number;
  el: number;
  sunI: number;
  shadow: number;
  hemiI: number;
  fillI: number;
  glowPower: number;
  glowI: number;
  discSize: number;
  discI: number;
  hazeH: number;
  /** Heaped clouds: how much of the sky (0..1), their size, how crisp their edges are, how high above the horizon they start. */
  clouds: number;
  cloudScale: number;
  cloudSharp: number;
  cloudFade: number;
  /** High thin streaks of cloud (0..1). */
  cirrus: number;
  bandI: number;
  fogD: number;
  fogFall: number;
  exposure: number;
  bloom: number;
  sat: number;
  contrast: number;
  vignette: number;
  grain: number;
  liftR: number;
  liftG: number;
  liftB: number;
  gainR: number;
  gainG: number;
  gainB: number;
  /** Shadows of the clouds on the land: how much of it, and how dark. */
  cover: number;
  depth: number;
  /** Snow lying (0..1), wet ground (0..1), rain and snow falling (0..1), stars and firelight (0 by day, 1 at night). */
  snow: number;
  wet: number;
  rain: number;
  flakes: number;
  night: number;
  /** How much its light is raised when it is engraved or drawn as a map: lit ground is bare paper in any light (measured on the land). */
  plate: number;
}

export interface Mood {
  id: string;
  /** What the menus call it. */
  name: string;
  c: MoodColors;
  n: MoodNumbers;
}

/** The game's own light: the last two hours of a clear day after rain, the sun behind your left shoulder. */
export const GOLD: Mood = {
  id: "gold",
  name: "Golden evening",
  c: {
    sun: 0xffc889,
    hemiSky: 0x86a4dc,
    hemiGround: 0x59503a,
    fill: 0x93abea,
    zenith: 0x1f5ab6,
    mid: 0xa6c9e2,
    horizon: 0xf7d29c,
    ground: 0xb7a688,
    glow: 0xffb469,
    disc: 0xfff0d2,
    haze: 0xffd9a6,
    cloudLit: 0xfff1da,
    cloudShade: 0x8b92b8,
    band: 0xff9c4e,
    fog: 0xabb6cf,
    fogSun: 0xffd19a,
    grass: 0xffffff,
    leaf: 0xffffff,
  },
  n: {
    az: 122, el: 18, sunI: 6.8, shadow: 0.93, hemiI: 1.0, fillI: 0.36,
    glowPower: 5, glowI: 0.42, discSize: 0.9994, discI: 0.35, hazeH: 0.085,
    clouds: 0.46, cloudScale: 0.95, cloudSharp: 0.6, cloudFade: 0.06, cirrus: 0.3, bandI: 0.46,
    fogD: 0.0011, fogFall: 0.02, exposure: 1.12, bloom: 0.12,
    sat: 1.22, contrast: 1.16, vignette: 0.26, grain: 0.012,
    liftR: 0.004, liftG: 0.006, liftB: 0.02, gainR: 1.03, gainG: 1, gainB: 0.96,
    cover: 0.4, depth: 0.45, snow: 0, wet: 0, rain: 0, flakes: 0, night: 0, plate: 1.32,
  },
};

function mood(id: string, name: string, c: Partial<MoodColors>, n: Partial<MoodNumbers>): Mood {
  return { id, name, c: { ...GOLD.c, ...c }, n: { ...GOLD.n, ...n } };
}

/** First light: the sun just up ahead and to the left, mist lying in the valley, the far castle a shape. */
const DAWN = mood(
  "dawn",
  "First light",
  {
    sun: 0xffc296, hemiSky: 0xa9b8ee, hemiGround: 0x5a5450, fill: 0xa9b6ee, zenith: 0x4d7ecf, mid: 0xd6dcea, horizon: 0xffcaa2, ground: 0xc6b2ae, glow: 0xffa878, disc: 0xffe6cf,
    haze: 0xffd2b4, cloudLit: 0xffe0cc, cloudShade: 0xa79bc6, band: 0xff9468, fog: 0xd4cfe0, fogSun: 0xffcba4, grass: 0xf0f6e8, leaf: 0xf2f4ea,
  },
  { az: 130, el: 15, sunI: 6.3, hemiI: 1.15, fillI: 0.4, fogD: 0.0021, fogFall: 0.06, clouds: 0.34, cirrus: 0.6, cloudSharp: 0.4, hazeH: 0.12, glowI: 0.5, sat: 1.2, contrast: 1.14, exposure: 1.22, vignette: 0.2, cover: 0.3, depth: 0.3, wet: 0.2, plate: 1.35 },
);

/** High noon in summer: hard white light, deep blue, tall white clouds. */
const NOON = mood(
  "noon",
  "High summer",
  {
    sun: 0xfff0d8, hemiSky: 0x8fb6f2, hemiGround: 0x6a6444, fill: 0x9db9f0, zenith: 0x1f5fb8, mid: 0x7fb2e6, horizon: 0xc6def0, ground: 0xa9b9b4, glow: 0xfff2d8, disc: 0xffffff,
    haze: 0xdcebf8, cloudLit: 0xffffff, cloudShade: 0x9db0ce, band: 0xffe8c0, fog: 0xb3c8e0, fogSun: 0xfff1da, grass: 0xf6ffe6, leaf: 0xf4ffe8,
  },
  { az: 138, el: 47, sunI: 6.2, shadow: 0.9, hemiI: 1.12, fillI: 0.3, glowI: 0.2, clouds: 0.52, cloudScale: 0.8, cloudSharp: 0.85, cirrus: 0.18, bandI: 0.06, fogD: 0.0008, exposure: 1.0, sat: 1.2, contrast: 1.12, vignette: 0.18, cover: 0.46, depth: 0.5, liftB: 0.012, gainR: 1.01, gainB: 1, plate: 1.15 },
);

/** Autumn after harvest: amber woods, a thin high sky. */
const HARVEST = mood(
  "harvest",
  "Harvest",
  {
    sun: 0xffd29a, hemiSky: 0x93aedd, hemiGround: 0x67573a, zenith: 0x2764b6, mid: 0xb2d0dc, horizon: 0xf6dca6, cloudLit: 0xfff2dc, cloudShade: 0xa39cb4, fog: 0xbfc0c4, fogSun: 0xffd8a2, grass: 0xffe08e, leaf: 0xffa23e,
  },
  { az: 128, el: 26, sunI: 6.2, clouds: 0.26, cirrus: 0.75, cloudFade: 0.08, fogD: 0.0012, sat: 1.26, contrast: 1.14, cover: 0.3, exposure: 1.08, plate: 1.28 },
);

/** Rain coming over: slate cloud, one long gash of light on the far castle. */
const RAIN = mood(
  "rain",
  "Rain on the wind",
  {
    sun: 0xffeec8, hemiSky: 0x93a9c2, hemiGround: 0x474a40, fill: 0x8ea4c0, zenith: 0x55677e, mid: 0x93a2b0, horizon: 0xd2dada, ground: 0x8a9296, glow: 0xe9e2cf, disc: 0xf2f0ea,
    haze: 0xd6dcd8, cloudLit: 0xccd2d4, cloudShade: 0x465364, band: 0xf0d8a4, fog: 0xa6b4be, fogSun: 0xdcd8c2, grass: 0xdcead0, leaf: 0xd6e2d0,
  },
  { az: 124, el: 27, sunI: 5.0, shadow: 0.82, hemiI: 1.12, fillI: 0.3, glowI: 0.22, clouds: 0.8, cloudScale: 0.75, cloudSharp: 0.35, cloudFade: 0.02, cirrus: 0, bandI: 0.35, fogD: 0.0013, exposure: 1.34, sat: 1.1, contrast: 1.16, vignette: 0.28, cover: 0.52, depth: 0.62, wet: 1, rain: 1, gainR: 1, gainB: 1.01, liftB: 0.016, plate: 1.36 },
);

/** The sun gone behind the hills: a red west, long blue shade, the first fires. */
const DUSK = mood(
  "dusk",
  "Red dusk",
  {
    sun: 0xff8a54, hemiSky: 0x7a86cc, hemiGround: 0x4a3b40, fill: 0x7b88d8, zenith: 0x2a3f86, mid: 0xb0789c, horizon: 0xff9c64, ground: 0x7e6470, glow: 0xff6e3a, disc: 0xffc79a,
    haze: 0xff9d72, cloudLit: 0xff9f78, cloudShade: 0x54487c, band: 0xff5a2c, fog: 0x837ba6, fogSun: 0xff9468, grass: 0xe6e0da, leaf: 0xe8dcd8,
  },
  { az: 118, el: 10, sunI: 5.6, hemiI: 1.02, fillI: 0.42, glowI: 0.62, clouds: 0.5, cirrus: 0.7, cloudSharp: 0.5, bandI: 0.8, fogD: 0.0014, exposure: 1.2, bloom: 0.2, sat: 1.12, contrast: 1.12, vignette: 0.34, cover: 0.3, depth: 0.3, night: 0.45, liftB: 0.03, gainB: 0.98, plate: 1.75 },
);

/** Night by a high moon: silver edges, warm fires on the walls, every gun a flash you can lay on. */
const NIGHT = mood(
  "night",
  "Moonlight",
  {
    sun: 0xa9c2ff, hemiSky: 0x4a66b8, hemiGround: 0x20263c, fill: 0x4d68b8, zenith: 0x060f28, mid: 0x11204c, horizon: 0x2c4378, ground: 0x18223e, glow: 0x8fb0ff, disc: 0xf4f7ff,
    haze: 0x3b5590, cloudLit: 0x6f8ac8, cloudShade: 0x16224a, band: 0x4a68a8, fog: 0x2c3e6c, fogSun: 0x5673b0, grass: 0xc4d4f0, leaf: 0xb8c8e8,
  },
  { az: 132, el: 34, sunI: 2.5, shadow: 0.92, hemiI: 0.72, fillI: 0.22, glowPower: 24, glowI: 0.32, discSize: 0.99955, discI: 0.12, clouds: 0.36, cirrus: 0.4, bandI: 0.1, fogD: 0.0013, exposure: 1.42, bloom: 0.34, sat: 0.98, contrast: 1.12, vignette: 0.42, grain: 0.02, cover: 0.34, depth: 0.5, night: 1, liftB: 0.034, liftG: 0.012, gainR: 0.98, gainB: 1.04, plate: 2.15 },
);

/** Deep winter: snow on every ledge, a low white sun, blue shade. */
const WINTER = mood(
  "winter",
  "Deep winter",
  {
    sun: 0xffe2c0, hemiSky: 0xa9c4f4, hemiGround: 0x8e9cb8, fill: 0xa6c0f4, zenith: 0x5284c6, mid: 0xb9d0ec, horizon: 0xf4e8e0, ground: 0xc4ccd8, glow: 0xffe0bc, disc: 0xffffff,
    haze: 0xf4ece6, cloudLit: 0xfdf6f0, cloudShade: 0xa8b4d0, band: 0xffd0a4, fog: 0xc6d0e2, fogSun: 0xffe6cc, grass: 0xd8d6c6, leaf: 0xc9d2cc,
  },
  { az: 124, el: 15, sunI: 5.0, shadow: 0.9, hemiI: 1.0, fillI: 0.3, clouds: 0.55, cloudSharp: 0.3, cirrus: 0.5, bandI: 0.3, fogD: 0.0021, fogFall: 0.022, exposure: 0.98, sat: 1.04, contrast: 1.1, vignette: 0.2, cover: 0.35, depth: 0.3, snow: 1, flakes: 0.7, gainR: 1.01, gainB: 1.01, plate: 1.0 },
);

export const MOODS: Record<string, Mood> = Object.fromEntries([GOLD, DAWN, NOON, HARVEST, RAIN, DUSK, NIGHT, WINTER].map((m) => [m.id, m]));
export type MoodId = "gold" | "dawn" | "noon" | "harvest" | "rain" | "dusk" | "night" | "winter";
export const MOOD_IDS: MoodId[] = ["gold", "dawn", "noon", "harvest", "rain", "dusk", "night", "winter"];

/** A mood ready to blend: linear colours and plain numbers. */
export interface MoodState {
  c: Record<keyof MoodColors, THREE.Color>;
  n: MoodNumbers;
}

export function moodState(m: Mood): MoodState {
  const c = {} as MoodState["c"];
  for (const k of Object.keys(m.c) as (keyof MoodColors)[]) c[k] = new THREE.Color(m.c[k]);
  return { c, n: { ...m.n } };
}

/** out = a towards b by t (0..1); the sun goes the short way round. */
export function blendMoods(a: MoodState, b: MoodState, t: number, out: MoodState): MoodState {
  for (const k of Object.keys(out.c) as (keyof MoodColors)[]) out.c[k].copy(a.c[k]).lerp(b.c[k], t);
  for (const k of Object.keys(out.n) as (keyof MoodNumbers)[]) {
    if (k === "az") {
      const d = ((((b.n.az - a.n.az) % 360) + 540) % 360) - 180;
      out.n.az = a.n.az + d * t;
    } else out.n[k] = a.n[k] + (b.n[k] - a.n[k]) * t;
  }
  return out;
}

/** Unit vector towards the sun. `mirrored`: for the player on the far side of the field, whose sky is turned with the valley, so both players' targets are lit alike. */
export function sunVector(n: MoodNumbers, mirrored: boolean, out: THREE.Vector3): THREE.Vector3 {
  const a = ((n.az + (mirrored ? 180 : 0)) * Math.PI) / 180, e = (n.el * Math.PI) / 180;
  return out.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).normalize();
}

/**
 * The day of a skirmish: which light it is fought in as its clock runs (minutes). A quick match sees one or two; a long
 * one is decided by firelight. For the eye only.
 */
export const DAY: Array<{ at: number; mood: MoodId }> = [
  { at: 0, mood: "gold" },
  { at: 5, mood: "gold" },
  { at: 9, mood: "dusk" },
  { at: 13, mood: "dusk" },
  { at: 16, mood: "night" },
];

/** The two moods the clock stands between, and how far. */
export function dayAt(minutes: number, day = DAY): { a: MoodId; b: MoodId; t: number } {
  if (minutes <= day[0].at) return { a: day[0].mood, b: day[0].mood, t: 0 };
  for (let i = 1; i < day.length; i++) {
    if (minutes < day[i].at) return { a: day[i - 1].mood, b: day[i].mood, t: (minutes - day[i - 1].at) / (day[i].at - day[i - 1].at) };
  }
  const last = day[day.length - 1].mood;
  return { a: last, b: last, t: 0 };
}
