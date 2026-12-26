// What a blow says by what it strikes, as data: the colour of its dust and of
// what is thrown up, what breaks off and how much of it, whether it strikes
// sparks. The words are the same for all (a star, strokes, a puff, bits); each
// material has its own voice. No three.js in here, so Node can test it; the
// drawing is blows.ts.

import type { Stone } from "@keepfall/content";

/** What a shot can strike. */
export type Struck = "stone" | "brick" | "earth" | "timber" | "tile" | "plaster" | "iron";

export interface Voice {
  /** The puff at the point, the strokes thrown out of it, and the star of the blow itself. */
  dust: number;
  stroke: number;
  star: number;
  /** What breaks off: a few shades of it, how each is stretched (half sizes for one a metre across), and how small and how large they are (m). */
  bits: { shades: readonly number[]; shape: readonly [number, number, number]; size: readonly [number, number]; spring: number };
  /** How many bits a full blow breaks off, and sparks. */
  many: number;
  sparks: number;
  /** How much of a puff it gives (1: a wall's). */
  puff: number;
  /** What the strokes are: earth in fingers and crumbs, or dust in soft points. */
  as: "jet" | "brush";
  /** Strokes: how many of a full blow, how far they go (m), and how heavy what is in them is (m/s2). */
  strokes: number;
  reach: number;
  fall: number;
  /** Dust hangs down the face below it. */
  veil: boolean;
}

export const VOICES: Record<Struck, Voice> = {
  // Pale dust that bursts and hangs, hard grey chips with a spring in them.
  stone: { dust: 0xbdae94, stroke: 0xb3a487, star: 0xfff1d6, bits: { shades: [0xb4aa94, 0x9c927e, 0xc4baa2, 0x857b68], shape: [0.62, 0.42, 0.5], size: [0.06, 0.4], spring: 0.3 }, many: 52, sparks: 10, puff: 1, as: "brush", strokes: 16, reach: 5.8, fall: 3.6, veil: true },
  brick: { dust: 0xb8a18c, stroke: 0xa5907c, star: 0xffe4cc, bits: { shades: [0x8b4a36, 0x97533d, 0x7d4332, 0xb0644a], shape: [0.6, 0.36, 0.44], size: [0.06, 0.32], spring: 0.24 }, many: 56, sparks: 3, puff: 1, as: "brush", strokes: 16, reach: 5.4, fall: 3.8, veil: true },
  // Dark earth in a fountain, turf and clods that thud down and lie.
  earth: { dust: 0x857052, stroke: 0x3e372e, star: 0xe8cf9e, bits: { shades: [0x4a4034, 0x3a322a, 0x5c4f3f, 0x54702f], shape: [0.6, 0.5, 0.56], size: [0.05, 0.27], spring: 0.05 }, many: 40, sparks: 0, puff: 0.8, as: "jet", strokes: 11, reach: 5.6, fall: 9, veil: false },
  // Long splinters, clean inside and dark outside; hardly any dust.
  timber: { dust: 0x8f7a5c, stroke: 0x87704c, star: 0xffe6b0, bits: { shades: [0xc9a467, 0xb98f55, 0x7a6750, 0xd6b67c], shape: [0.075, 0.05, 0.62], size: [0.22, 1.05], spring: 0.22 }, many: 44, sparks: 0, puff: 0.5, as: "brush", strokes: 5, reach: 3, fall: 4, veil: false },
  // A clatter of thin slabs that slide down and break.
  tile: { dust: 0xae9688, stroke: 0x927567, star: 0xffdcc0, bits: { shades: [0x9a4a36, 0xa8553c, 0x86402f, 0x6a4a44], shape: [0.5, 0.07, 0.4], size: [0.16, 0.42], spring: 0.3 }, many: 54, sparks: 0, puff: 0.6, as: "brush", strokes: 8, reach: 4, fall: 7, veil: false },
  plaster: { dust: 0xc6b898, stroke: 0xbbac8c, star: 0xfff4dc, bits: { shades: [0xc6b797, 0xd8caac, 0xa99a7c, 0x6a5642], shape: [0.5, 0.2, 0.42], size: [0.06, 0.32], spring: 0.12 }, many: 42, sparks: 0, puff: 1.1, as: "brush", strokes: 13, reach: 4.8, fall: 3.6, veil: true },
  // It rings: sparks, and next to nothing else.
  iron: { dust: 0x8a857c, stroke: 0x9a9080, star: 0xffe2a8, bits: { shades: [0x34322f, 0x4a4640], shape: [0.5, 0.3, 0.4], size: [0.03, 0.1], spring: 0.35 }, many: 9, sparks: 34, puff: 0.35, as: "brush", strokes: 4, reach: 2.2, fall: 4, veil: false },
};

/** What a piece of a castle (or a bridge) is to a shot. Yours is of brick, unless it is of great stones; theirs of stone. */
export function struckPiece(s: Pick<Stone, "material" | "castle" | "part" | "look">): Struck {
  if (s.material === "wood" || s.material === "banner") return "timber";
  if (s.material === "roof") return "tile";
  if (s.material === "plaster") return "plaster";
  if (s.material === "iron") return "iron";
  return s.castle === 1 && s.look !== "boulder" ? "brick" : "stone";
}

/** How big a blow looks for its strength (0..1 as the simulation has it): a pellet's is a fleck, a round shot's fills its square. */
export function blowSize(strength: number): number {
  const s = Math.max(0, Math.min(1, strength));
  return s < 0.2 ? 0.16 + s * 0.9 : 0.34 + (s - 0.2) * 0.825;
}

/** How much bigger than a round shot's a blow is by the shot's radius (m): an engine's great stone shows for what it weighs. */
export const bigness = (radius: number): number => Math.max(1, Math.sqrt(radius / 0.22));
