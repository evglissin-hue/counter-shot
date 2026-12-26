// Every pooled burst of the game, as data (bursts.ts says what each number
// is). Fire that goes to smoke, the smoke and dust of a shell, of a blow, of
// the guns; what hangs over fires, chimneys and braziers; water and steam.

import type { BurstConfig } from "./bursts";

export const BURSTS = {
  /** The soft light round a flash (the star itself is blink.ts). */
  flash: { name: "flash", slots: 12, per: 6, life: [0.05, 0.12], color: 0xffd9a0, colorEnd: 0xff7a2a, additive: true, glow: 1.5, speed: [1, 4], size: [0.5, 1.2], grow: 14, gravity: 0, rise: 0, drag: 8, windScale: 0, spread: 0.6, opacity: 0.8, floor: false },
  fire: { name: "fire", slots: 8, per: 14, life: [0.6, 1.4], color: 0xffb060, colorEnd: 0x352d27, additive: false, fire: true, burns: 0.62, glow: 1.05, speed: [3, 13], size: [0.35, 1.1], grow: 8, gravity: 0, rise: 1.6, drag: 7, windScale: 0.3, spread: 1.1, opacity: 0.92, floor: true, dark: true },
  /** A powder burst's heart: it rolls up burning and is brown smoke before it has stopped. */
  fireball: { name: "fireball", slots: 4, per: 20, life: [1.6, 3.2], color: 0xffd08a, colorEnd: 0x332b25, additive: false, fire: true, burns: 0.3, glow: 1.15, speed: [4, 17], size: [1.0, 3.3], grow: 8, gravity: 0, rise: 2.3, drag: 7, windScale: 0.4, spread: 0.95, opacity: 0.96, floor: true, heap: 0.6, clearAim: true, dark: true },
  smoke: { name: "smoke", slots: 10, per: 22, life: [3, 5.8], color: 0x3c342c, colorEnd: 0x82776a, additive: false, glow: 1, speed: [1.2, 5], size: [0.6, 2.3], grow: 1.0, gravity: 0, rise: 1.5, drag: 1.7, windScale: 0.75, spread: 0.95, opacity: 0.94, floor: true, lighting: 0.8, clearAim: true, pours: 0.35, heap: 0.8, dark: true },
  /** A tall column of dark smoke that goes on rising from the hole, leans with the wind and lingers. */
  column: { name: "column", slots: 4, per: 20, life: [5, 9.5], color: 0x332d27, colorEnd: 0x857a6c, additive: false, glow: 1, speed: [1.2, 4.4], size: [0.8, 3.9], grow: 0.55, gravity: 0, rise: 3.3, drag: 0.9, windScale: 1, spread: 0.4, opacity: 0.94, floor: true, lighting: 0.85, clearAim: true, pours: 1.3, heap: 0.8, dark: true },
  /** The dust that stands up over a fallen tower or keep, the colour of its stone. */
  plume: { name: "plume", slots: 6, per: 22, life: [4.5, 8.5], color: 0xb19a7a, colorEnd: 0xc6b89f, additive: false, glow: 1, speed: [1.5, 5.5], size: [1.0, 4.4], grow: 0.55, gravity: 0, rise: 1.9, drag: 1.2, windScale: 0.85, spread: 0.7, opacity: 0.62, floor: true, lighting: 0.85, clearAim: true, pours: 0.5 },
  /** The heavy dust low about the foot of such a fall. */
  cloud: { name: "cloud", slots: 6, per: 20, life: [3.4, 6], color: 0xb3a284, colorEnd: 0xc9bca2, additive: false, glow: 1, speed: [1.4, 6.5], size: [1.0, 3.9], grow: 0.85, gravity: 0, rise: 0.4, drag: 1.8, windScale: 0.9, spread: 0.85, opacity: 0.7, floor: true, lighting: 0.9, clearAim: true },
  /** Dust thrown out along the ground by the blast, in a ring. */
  skirt: { name: "skirt", slots: 4, per: 26, life: [1.5, 3.0], color: 0xa08a6a, colorEnd: 0xbbaa8c, additive: false, glow: 1, speed: [16, 22], size: [0.85, 3.3], grow: 2.6, gravity: 0, rise: 0.12, drag: 4.2, windScale: 0.55, spread: 0.14, ring: 1, flat: 0.62, opacity: 0.86, floor: true, lighting: 0.9, heap: 0.8, clearAim: true },
  /** The dust of a blow, in the colour of what was struck. */
  puff: { name: "puff", slots: 16, per: 13, life: [1.0, 2.7], color: 0xffffff, additive: false, glow: 1, speed: [1.4, 9], size: [0.3, 1.75], grow: 3.2, gravity: 0, rise: 0.2, drag: 5.2, windScale: 0.45, spread: 0.72, opacity: 0.9, floor: true, clearAim: true },
  /** A gun's smoke: thrown out thick, rolled up, and gone off with the wind by the time its ball is there. */
  muzzleSmoke: { name: "muzzle", slots: 10, per: 18, life: [0.8, 1.8], color: 0xc4c0b6, colorEnd: 0xa9a59c, additive: false, glow: 1, speed: [3, 19], size: [0.35, 2.2], grow: 2.6, gravity: 0, rise: 0.6, drag: 3.6, windScale: 0.9, spread: 0.3, opacity: 0.8, floor: true, lighting: 0.8, clearAim: true },
  /** The bank of it that stands to both sides of the muzzle a little longer. */
  bank: { name: "bank", slots: 16, per: 16, life: [1.2, 2.6], color: 0xb9b6ad, colorEnd: 0x9b9890, additive: false, glow: 1, speed: [1.6, 7], size: [0.7, 3.2], grow: 1.5, gravity: 0, rise: 0.5, drag: 2.2, windScale: 1.0, spread: 0.85, opacity: 0.5, floor: true, lighting: 0.75, clearAim: true },
  /** The ring that a good charge blows: it flies on towards the mark, opening as it goes, with the mark in the middle of it. */
  wreath: { name: "wreath", slots: 8, per: 18, life: [0.55, 1.15], color: 0xd2cec4, colorEnd: 0xb8b4aa, additive: false, glow: 1, speed: [15, 17], size: [0.25, 0.85], grow: 3, gravity: 0, rise: 0.25, drag: 2.2, windScale: 0.4, spread: 0.012, ring: 0.2, opacity: 0.62, floor: false, lighting: 0.8, heap: 0.2 },
  /** Dust that jumps from the floor round a carriage as its gun goes off. */
  ring: { name: "ring", slots: 64, per: 6, life: [0.8, 1.7], color: 0xb3a58c, colorEnd: 0x9a8e7a, additive: false, glow: 1, speed: [1.6, 4], size: [0.2, 0.9], grow: 2.8, gravity: 1.6, rise: 0.15, drag: 3, windScale: 0.5, spread: 0.45, flat: 0.75, opacity: 0.55, floor: true, floorAtSpawn: true, lighting: 0.85, clearAim: true },
  dust: { name: "dust", slots: 16, per: 8, life: [1.2, 2.2], color: 0x8f8168, additive: false, glow: 1, speed: [0.5, 2], size: [0.2, 0.8], grow: 2, gravity: 0, rise: 0.3, drag: 3, windScale: 0.4, spread: 1, opacity: 0.55, floor: true, clearAim: true },
  trickle: { name: "trickle", slots: 32, per: 6, life: [1.2, 2.2], color: 0x9c917e, additive: false, glow: 1, speed: [0.1, 0.4], size: [0.06, 0.3], grow: 1.5, gravity: 0, rise: -1.6, drag: 2, windScale: 0.3, spread: 0.6, opacity: 0.5, floor: true, clearAim: true },
  /** M3: a Foundry's chimney smoke, and the sparks off a burning fuse. */
  chimney: { name: "chimney", slots: 40, per: 3, life: [3.5, 6], color: 0x2a2826, colorEnd: 0x66615a, additive: false, glow: 1, speed: [0.2, 0.6], size: [0.35, 1.8], grow: 0.7, gravity: 0, rise: 1.4, drag: 1.2, windScale: 0.9, spread: 0.5, opacity: 0.55, floor: true, lighting: 0.6, clearAim: true },
  spark: { name: "spark", slots: 32, per: 4, life: [0.12, 0.32], color: 0xffd28a, colorEnd: 0xff6a20, additive: true, glow: 3, speed: [0.8, 2.2], size: [0.03, 0.07], grow: 1, gravity: 4, rise: 0, drag: 2, windScale: 0, spread: 1.2, opacity: 1, floor: true },
  /** 3.7: smoke off burning timber, lit from beneath as it leaves the fire; steam where water goes on it; what is left when a piece has burnt through; water thrown from a bucket; a smoke shell's white rolls; drops of burning pitch. */
  pyre: { name: "pyre", slots: 110, per: 2, life: [5.5, 9.5], color: 0x332c27, colorEnd: 0x7c7367, additive: false, glow: 1, speed: [0.3, 1.3], size: [0.95, 4.8], grow: 0.34, gravity: 0, rise: 2.4, drag: 0.8, windScale: 0.8, spread: 0.55, opacity: 0.64, floor: false, lighting: 0.7, heap: 0.4, clearAim: true, under: 0.62 },
  steam: { name: "steam", slots: 20, per: 7, life: [1.1, 2.6], color: 0xcfd0cd, colorEnd: 0xb9bab7, additive: false, glow: 1, speed: [0.6, 2.4], size: [0.3, 1.7], grow: 1.6, gravity: 0, rise: 2.0, drag: 1.8, windScale: 0.7, spread: 0.8, opacity: 0.6, floor: false, lighting: 0.7, clearAim: true, fireside: true },
  cinder: { name: "cinder", slots: 20, per: 7, life: [1.2, 2.8], color: 0x1f1b18, colorEnd: 0x57504a, additive: false, glow: 1, speed: [0.5, 2.2], size: [0.3, 1.5], grow: 1.2, gravity: 0, rise: 0.7, drag: 1.9, windScale: 0.6, spread: 1.0, opacity: 0.7, floor: true, lighting: 0.5, clearAim: true, under: 1.2 },
  water: { name: "water", slots: 28, per: 12, life: [0.5, 0.85], color: 0xb9c6cc, additive: false, drops: true, glow: 1, speed: [0.86, 1.05], size: [0.02, 0.034], grow: 3, gravity: 9.8, rise: 0, drag: 0.02, windScale: 0, spread: 0.09, opacity: 0.85, floor: false, fireside: true },
  pot: { name: "pot", slots: 72, per: 3, life: [2.6, 4.6], color: 0xdedcd4, colorEnd: 0xc9c7c0, additive: false, glow: 1, speed: [0.6, 2.6], size: [0.5, 3.4], grow: 0.75, gravity: 0, rise: 1.15, drag: 1.1, windScale: 0.75, spread: 0.7, opacity: 0.6, floor: true, lighting: 0.85 },
  pitch: { name: "pitch", slots: 6, per: 26, life: [0.5, 1.15], color: 0xffc060, colorEnd: 0xff5a14, additive: true, glow: 3.2, speed: [3, 9], size: [0.1, 0.2], grow: 1, gravity: 9.8, rise: 0, drag: 0.7, windScale: 0, spread: 1.1, opacity: 1, floor: true },
  /** L3: a brazier's thin thread of smoke. */
  brazier: { name: "brazier", slots: 24, per: 2, life: [3, 5], color: 0x3a3836, colorEnd: 0x6a665f, additive: false, glow: 1, speed: [0.1, 0.3], size: [0.1, 0.9], grow: 0.6, gravity: 0, rise: 1.2, drag: 1.2, windScale: 0.9, spread: 0.3, opacity: 0.4, floor: true, lighting: 0.4, clearAim: true },
} as const satisfies Record<string, BurstConfig>;

export type BurstName = keyof typeof BURSTS;
