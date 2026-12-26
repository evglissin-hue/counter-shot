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
  /** Low in the sky on the sun's side, and on the side across from it: a sky goes from the one to the other. */
  horizon: number;
  away: number;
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
  /** The air between you and what is far: its colour, and what it turns to where you look towards the sun. */
  fog: number;
  fogSun: number;
  /** The mist that lies in the hollows. */
  mist: number;
  /** Multiplies the grass and the leaves (white: as painted). */
  grass: number;
  leaf: number;
}

/** Numbers of a mood. */
export interface MoodNumbers {
  /** Where its light comes from: degrees from straight ahead of the player's guns, turning left, and degrees up. */
  az: number;
  el: number;
  /**
   * How far from there its disc (and the glow round it) stands in the sky, turning left and up. As painters do it: a
   * moon hangs in the picture, or a sunset burns behind the ridge, while the light comes in from the side and shows the
   * form of things. 0: the light comes from the disc itself.
   */
  discAz: number;
  discEl: number;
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
  /** Low bars of cloud along the horizon, lit from beneath by a low sun (0..1). */
  bars: number;
  /** A ring round the moon (0..1). */
  halo: number;
  /** Shafts of light that come down through a torn sky, above the disc's place (0..1). */
  beams: number;
  /** The air: how thick, how fast it thins with height, and how far off it begins (m), so that the castle aimed at stands clear and the woods behind it do not. */
  fogD: number;
  fogFall: number;
  fogFrom: number;
  /** Mist: how thick where it lies (0..1), and how deep over level ground (m; deeper in the hollows: mist.ts). */
  mist: number;
  mistTop: number;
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
  /** Shadows of the clouds on the land: how much of it, how dark, and how far they keep off the castle that is aimed at (0..1). */
  cover: number;
  depth: number;
  spare: number;
  /** The hills' own shade when the sun is almost gone: how high it stands in the valley (m); only what is higher has the sun. (Far below the ground: there is none.) */
  shade: number;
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
  /** Where its clouds stand when a battle opens in it (Sky.cloudDrift): each light has a sky of its own, composed for the view from the guns. */
  sky: [number, number];
  c: MoodColors;
  n: MoodNumbers;
}

/** The game's own light, a Dutch evening: honey from the left, low enough to rake the field, and blue in every shade. */
export const GOLD: Mood = {
  id: "gold",
  name: "Golden evening",
  sky: [0.249, -0.599],
  c: {
    sun: 0xffbd76,
    hemiSky: 0x86a4e2,
    hemiGround: 0x6b5a3a,
    fill: 0x7f9cec,
    zenith: 0x1d58b0,
    mid: 0x8fc0de,
    horizon: 0xffc67a,
    away: 0xd9cfd0,
    ground: 0xb7a688,
    glow: 0xffb05a,
    disc: 0xfff0d2,
    haze: 0xffd092,
    cloudLit: 0xfff0d4,
    cloudShade: 0x858cb6,
    band: 0xff9a48,
    fog: 0x9db2d6,
    fogSun: 0xffcd8c,
    mist: 0xe8d6b8,
    grass: 0xffffff,
    leaf: 0xffffff,
  },
  n: {
    az: 119, el: 15, discAz: 0, discEl: 0, sunI: 8.2, shadow: 0.95, hemiI: 1.25, fillI: 0.3,
    glowPower: 4, glowI: 0.5, discSize: 0.9994, discI: 0.35, hazeH: 0.08,
    clouds: 0.44, cloudScale: 0.95, cloudSharp: 0.6, cloudFade: 0.06, cirrus: 0.45, bandI: 0.5, bars: 0.35, halo: 0, beams: 0,
    fogD: 0.0013, fogFall: 0.012, fogFrom: 170, mist: 0.12, mistTop: 0.6, exposure: 1.1, bloom: 0.12,
    sat: 1.12, contrast: 1.04, vignette: 0.2, grain: 0.01,
    liftR: 0.0, liftG: 0.004, liftB: 0.02, gainR: 1.02, gainG: 1, gainB: 0.97,
    cover: 0.42, depth: 0.55, spare: 0.8, shade: -60, snow: 0, wet: 0, rain: 0, flakes: 0, night: 0, plate: 1.33,
  },
};

function mood(id: string, name: string, sky: [number, number], c: Partial<MoodColors>, n: Partial<MoodNumbers>): Mood {
  return { id, name, sky, c: { ...GOLD.c, ...c }, n: { ...GOLD.n, ...n } };
}

/** First light, from the other side of the valley: a peach sun just up, lilac across from it, mist on the stream and in the hollows with the treetops out of it. */
const DAWN = mood(
  "dawn",
  "First light",
  [-0.129, -0.008],
  {
    sun: 0xffb68c, hemiSky: 0x93b2ea, hemiGround: 0x5a5a60, fill: 0x93a8e8, zenith: 0x3f7cc8, mid: 0xa9cfe6, horizon: 0xffb878, away: 0xa9a6d8, ground: 0xc6b2ae, glow: 0xffb27c, disc: 0xffe6cf,
    haze: 0xffcf9e, cloudLit: 0xffdcc4, cloudShade: 0x9a94c4, band: 0xffa070, fog: 0xaebfe0, fogSun: 0xffd8ae, mist: 0xe4e6f0, grass: 0xe6f2e6, leaf: 0xecf2ea,
  },
  { az: 242, el: 11, discAz: 58, discEl: -6, sunI: 7.8, hemiI: 1.15, fillI: 0.3, fogD: 0.0017, fogFall: 0.02, fogFrom: 210, mist: 0.8, mistTop: 1.0, clouds: 0.2, cirrus: 0.55, cloudSharp: 0.4, hazeH: 0.11, glowPower: 5, glowI: 0.5, bandI: 0.45, bars: 0.6, sat: 1.06, contrast: 1.0, exposure: 1.12, vignette: 0.16, cover: 0.24, depth: 0.35, wet: 0.2, plate: 1.53 },
);

/** High noon in summer: hard white light, deep blue, tall white clouds and their shadows sailing over the land. */
const NOON = mood(
  "noon",
  "High summer",
  [0.36, 0.008],
  {
    sun: 0xfff2dc, hemiSky: 0x7faef4, hemiGround: 0x75703f, fill: 0x9db9f0, zenith: 0x1450ae, mid: 0x62a2e4, horizon: 0xbcdaf2, away: 0xaccfee, ground: 0xa9b9b4, glow: 0xfff2d8, disc: 0xffffff,
    haze: 0xd8eafa, cloudLit: 0xffffff, cloudShade: 0x8fa6cc, band: 0xffe8c0, fog: 0x9cbce6, fogSun: 0xeaf0f6, mist: 0xd8e6f0, grass: 0xecf6dc, leaf: 0xecf8e0,
  },
  { az: 160, el: 52, sunI: 6.4, shadow: 0.92, hemiI: 1.15, fillI: 0.2, glowI: 0.16, clouds: 0.62, cloudScale: 0.8, cloudSharp: 0.85, cirrus: 0.12, bandI: 0.03, bars: 0, fogD: 0.0009, fogFrom: 200, mist: 0, exposure: 1.0, sat: 1.04, contrast: 1.06, vignette: 0.14, cover: 0.5, depth: 0.66, liftB: 0.012, gainR: 1.01, gainB: 1, plate: 1.06 },
);

/** Autumn after harvest, the sun behind your right shoulder: copper woods and stubble under a thin high sky, the distance blue-green. */
const HARVEST = mood(
  "harvest",
  "Harvest",
  [0.456, -0.523],
  {
    sun: 0xffd8a0, hemiSky: 0x8fb4e4, hemiGround: 0x6f5a36, zenith: 0x226cb0, mid: 0x92c6d6, horizon: 0xf8dca0, away: 0xdfe0cc, glow: 0xffe0a8, haze: 0xf6e2b8, cloudLit: 0xfffaec, cloudShade: 0xa4a8bc, band: 0xffdc9c, fog: 0x9fc2cc, fogSun: 0xf6e4b4, mist: 0xe6e2cc, grass: 0xffd97c, leaf: 0xff9c38,
  },
  { az: 228, el: 27, sunI: 6.6, clouds: 0.14, cirrus: 0.8, cloudFade: 0.08, bars: 0.1, bandI: 0.25, fogD: 0.0013, fogFrom: 190, mist: 0.08, sat: 1.1, contrast: 1.04, cover: 0.26, exposure: 1.0, plate: 1.38 },
);

/** Rain coming over: slate everywhere, and one long gash of light, on the far castle. */
const RAIN = mood(
  "rain",
  "Rain on the wind",
  [0.013, 0.004],
  {
    sun: 0xffe8b8, hemiSky: 0x8496b0, hemiGround: 0x44473e, fill: 0x8090ac, zenith: 0x4a586c, mid: 0x6b7a8a, horizon: 0xd6d4b8, away: 0x7d8a94, ground: 0x7c868c, glow: 0xf2e2ba, disc: 0xf2f0ea,
    haze: 0xb4bab2, cloudLit: 0x98a3ac, cloudShade: 0x333e4e, band: 0xffe2a4, fog: 0x8898a8, fogSun: 0xd6d2b6, mist: 0xaab6bc, grass: 0xd4e4c8, leaf: 0xcad8c6,
  },
  { az: 128, el: 26, discAz: -98, discEl: -14, beams: 0.5, discI: 0, sunI: 6.6, shadow: 0.86, hemiI: 1.0, fillI: 0.26, glowPower: 6, glowI: 0.3, clouds: 0.86, cloudScale: 0.75, cloudSharp: 0.35, cloudFade: 0.02, cirrus: 0, bandI: 0.5, bars: 0.2, fogD: 0.0021, fogFrom: 200, mist: 0.3, mistTop: 0.8, exposure: 1.3, sat: 1.04, contrast: 1.06, vignette: 0.24, cover: 0.78, depth: 0.86, spare: 1, wet: 1, rain: 1, gainR: 1, gainB: 1.01, liftB: 0.016, plate: 1.35 },
);

/** The sun gone behind the ridge, which burns along its edge: the last of it is on the castle's front and the tops of the hills, and the field before it lies in blue shade with its first fires. */
const DUSK = mood(
  "dusk",
  "Red dusk",
  [0.215, 0.444],
  {
    sun: 0xff8440, hemiSky: 0x8094c4, hemiGround: 0x6a5650, fill: 0x7a92c4, zenith: 0x142f78, mid: 0x93a0a8, horizon: 0xff9a44, away: 0x5a659c, ground: 0x5a5470, glow: 0xff8432, disc: 0xffc79a,
    haze: 0xff7a3a, cloudLit: 0xff8e62, cloudShade: 0x3f4a74, band: 0xff6418, fog: 0x4f6f9c, fogSun: 0xff9a5c, mist: 0x5c7ba6, grass: 0xe2e6e6, leaf: 0xe4e0e0,
  },
  { az: 123, el: 10.5, discAz: -67, discEl: -7.5, sunI: 10.5, hemiI: 2.3, fillI: 0.5, glowPower: 8, glowI: 0.4, clouds: 0.42, cirrus: 0.6, cloudSharp: 0.5, bandI: 1.0, bars: 0.9, fogD: 0.0013, fogFrom: 180, mist: 0.3, mistTop: 0.8, exposure: 1.18, bloom: 0.18, sat: 1.06, contrast: 1.04, vignette: 0.26, cover: 0.2, depth: 0.3, shade: 1.8, night: 0.45, liftB: 0.03, gainB: 0.98, plate: 2.6 },
);

/** A clear night: the moon stands over the ridge in its ring, silver down one side of things, and everything warm is a fire, a window or a gun. */
const NIGHT = mood(
  "night",
  "Moonlight",
  [0.013, 0.004],
  {
    sun: 0xc6d6ff, hemiSky: 0x465c98, hemiGround: 0x182036, fill: 0x3a559c, zenith: 0x030818, mid: 0x0b1938, horizon: 0x30487a, away: 0x14244a, ground: 0x18223e, glow: 0x9ab8f4, disc: 0xf4f7ff,
    haze: 0x34507e, cloudLit: 0x7c94c8, cloudShade: 0x121c38, band: 0x4a68a8, fog: 0x18274c, fogSun: 0x4c669c, mist: 0x4a628e, grass: 0xa9bcd6, leaf: 0x8496b4,
  },
  { az: 118, el: 30, discAz: -97, discEl: -14, sunI: 4.7, shadow: 0.94, hemiI: 0.7, fillI: 0.16, glowPower: 20, glowI: 0.14, discSize: 0.99955, discI: 0.12, clouds: 0.3, cirrus: 0.22, bandI: 0.1, bars: 0.25, halo: 1, fogD: 0.0009, fogFrom: 190, mist: 0.22, mistTop: 0.8, exposure: 1.36, bloom: 0.26, sat: 0.98, contrast: 1.04, vignette: 0.34, grain: 0.016, cover: 0.3, depth: 0.5, night: 1, liftB: 0.03, liftG: 0.01, gainR: 0.98, gainB: 1.03, plate: 2.27 },
);

/** Deep winter as Avercamp saw it: an ivory sky, a low sun, and every shadow on the snow long and blue. */
const WINTER = mood(
  "winter",
  "Deep winter",
  [-0.327, 0.475],
  {
    sun: 0xffd6aa, hemiSky: 0x8fb8ea, hemiGround: 0x8ea4d2, fill: 0x8fb0f4, zenith: 0x3f80c6, mid: 0xa8cfe6, horizon: 0xffdcae, away: 0xd6cbdc, ground: 0xc4ccd8, glow: 0xffd8a8, disc: 0xffffff,
    haze: 0xffe8c8, cloudLit: 0xfff4e4, cloudShade: 0x9dabd0, band: 0xffc694, fog: 0xb0c6e6, fogSun: 0xffe2c0, mist: 0xe4ebf6, grass: 0xd8d6c6, leaf: 0xc9d2cc,
  },
  { az: 240, el: 11, sunI: 5.4, discSize: 0.9997, shadow: 0.95, hemiI: 0.95, fillI: 0.2, clouds: 0.3, cloudSharp: 0.3, cirrus: 0.5, bandI: 0.4, bars: 0.5, fogD: 0.0019, fogFall: 0.012, fogFrom: 180, mist: 0.35, mistTop: 0.7, exposure: 0.88, sat: 1.06, contrast: 1.06, vignette: 0.16, cover: 0.3, depth: 0.4, snow: 1, flakes: 0.7, gainR: 1.01, gainB: 1.01, plate: 1.1 },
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

/** Two lights stand this far apart (degrees round the sky) at most for the one to travel to where the other is. */
const APART = 75;
/** If they stand farther: the last 1 / GAP of the one's time it goes down in, and the first of the other's it comes up in; and how much brighter the sky is while neither is up. */
const GAP = 4;
const BETWEEN = 3.2;

/** out = a towards b by t (0..1); the sun goes the short way round. If it is too far to go, the one light sets as the other comes up. */
export function blendMoods(a: MoodState, b: MoodState, t: number, out: MoodState): MoodState {
  const turn = ((((b.n.az - a.n.az) % 360) + 540) % 360) - 180;
  for (const k of Object.keys(out.c) as (keyof MoodColors)[]) out.c[k].copy(a.c[k]).lerp(b.c[k], t);
  const from = a.n, to = b.n;
  if (Math.abs(turn) <= APART) {
    for (const k of Object.keys(out.n) as (keyof MoodNumbers)[]) out.n[k] = k === "az" ? from.az + turn * t : from[k] + (to[k] - from[k]) * t;
    return out;
  }
  // Which of the two is up, and how far: everything that has a side to it (the light, its glow, the two halves of the sky)
  // goes with it. Each stays up for most of its half; between them the sky alone is bright enough to aim by.
  const one = t < 0.5 ? from : to, up = Math.min(1, Math.abs(2 * t - 1) * GAP);
  const { az, el, discAz, discEl, sunI, discI, glowI, bandI } = one;
  for (const k of Object.keys(out.n) as (keyof MoodNumbers)[]) out.n[k] = from[k] + (to[k] - from[k]) * t;
  Object.assign(out.n, { az, el, discAz, discEl, sunI: sunI * up, discI: discI * up, glowI: glowI * up, bandI: bandI * up });
  out.n.hemiI *= 1 + (BETWEEN - 1) * (1 - up);
  _even.copy(out.c.horizon).lerp(out.c.away, 0.5);
  out.c.horizon.lerp(_even, 1 - up);
  out.c.away.lerp(_even, 1 - up);
  out.c.fogSun.lerp(out.c.fog, 1 - up);
  return out;
}

const _even = new THREE.Color();

/** Unit vector towards where the light comes from. `mirrored`: for the player on the far side of the field, whose sky is turned with the valley, so both players' targets are lit alike. */
export function sunVector(n: MoodNumbers, mirrored: boolean, out: THREE.Vector3): THREE.Vector3 {
  return bearing(n.az, n.el, mirrored, out);
}

/** Unit vector towards its disc in the sky. */
export function discVector(n: MoodNumbers, mirrored: boolean, out: THREE.Vector3): THREE.Vector3 {
  return bearing(n.az + n.discAz, n.el + n.discEl, mirrored, out);
}

function bearing(az: number, el: number, mirrored: boolean, out: THREE.Vector3): THREE.Vector3 {
  const a = ((az + (mirrored ? 180 : 0)) * Math.PI) / 180, e = (el * Math.PI) / 180;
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
