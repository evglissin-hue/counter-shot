// What stands in the keep's two rooms and holds up their floors, piece by
// piece (rooms.ts draws it): joists under every floor, a table laid in the
// hall, the lord's bed and his chest over it, and in the walls the torn ends
// of the boards, which show when a floor has gone. Each piece rides on one
// board or one stone. No three.js, so Node can test it.

import { CASTLE_SHAPE, KEEP_STOREYS, type CastleLayout } from "@keepfall/content";
import type { Rider } from "./riders";

export interface RoomPiece extends Rider {
  hx: number;
  hy: number;
  hz: number;
  color: readonly [number, number, number];
}

type RGB = readonly [number, number, number];
const BEAM: RGB = [0.12, 0.08, 0.05], OAK: RGB = [0.24, 0.15, 0.075], TORN: RGB = [0.52, 0.38, 0.21], LINEN: RGB = [0.66, 0.61, 0.5], RED: RGB = [0.4, 0.055, 0.04], IRON: RGB = [0.07, 0.07, 0.075], PEWTER: RGB = [0.3, 0.3, 0.3], WAX: RGB = [0.7, 0.62, 0.42];

/** What stands on a floor: [x and z from the middle of the room, how high over the boards its foot is, half its size each way, its colour, its turn]. */
type Item = readonly [x: number, z: number, foot: number, hx: number, hy: number, hz: number, c: RGB, yaw?: number];
const ROOMS: readonly (readonly Item[])[] = [
  // The hall: a table on trestles, two benches, one of them pushed over, a jug and a loaf.
  [
    [0.2, 0.3, 0.72, 1.55, 0.045, 0.42, OAK], [-0.9, 0.3, 0, 0.05, 0.36, 0.34, BEAM], [1.3, 0.3, 0, 0.05, 0.36, 0.34, BEAM], [0.2, 0.3, 0.81, 0.7, 0.008, 0.3, LINEN],
    [0.1, -0.5, 0.4, 1.3, 0.035, 0.14, OAK], [-0.9, -0.5, 0, 0.05, 0.2, 0.12, BEAM], [1.1, -0.5, 0, 0.05, 0.2, 0.12, BEAM], [0.4, 1.3, 0.02, 1.25, 0.15, 0.04, OAK, 0.3],
    [-0.5, 0.25, 0.81, 0.07, 0.13, 0.07, PEWTER], [0.65, 0.4, 0.81, 0.16, 0.06, 0.1, TORN, 0.4], [0.25, 0.1, 0.81, 0.11, 0.012, 0.11, PEWTER], [-2.3, 1.9, 0, 0.35, 0.45, 0.35, OAK], [-2.35, 1.9, 0.9, 0.3, 0.05, 0.3, BEAM],
    [2.2, 2.2, 0, 0.5, 0.55, 0.28, OAK], [2.2, 2.2, 1.1, 0.42, 0.18, 0.2, PEWTER],
  ],
  // His chamber: a bed with a red tester and curtains, his chest, a stool, a candle.
  [
    [-1.7, 1.3, 0.15, 0.85, 0.2, 1.1, OAK], [-1.7, 1.3, 0.55, 0.8, 0.09, 1.05, LINEN], [-1.7, 0.95, 0.7, 0.84, 0.06, 0.72, RED], [-1.7, 2.2, 0.72, 0.5, 0.08, 0.17, LINEN],
    [-2.5, 0.25, 0, 0.05, 1.1, 0.05, BEAM], [-0.9, 0.25, 0, 0.05, 1.1, 0.05, BEAM], [-1.7, 1.3, 2.2, 0.9, 0.1, 1.15, RED], [-1.7, 2.42, 0.4, 0.88, 0.9, 0.03, RED], [-2.56, 0.55, 0.55, 0.03, 0.82, 0.3, RED], [-0.86, 0.5, 0.55, 0.03, 0.82, 0.24, RED],
    [1.7, 2.1, 0, 0.6, 0.26, 0.32, OAK], [1.7, 2.1, 0.52, 0.62, 0.08, 0.34, BEAM], [1.7, 1.77, 0.35, 0.07, 0.09, 0.015, IRON], [0.9, 0.2, 0, 0.18, 0.22, 0.18, OAK], [1.7, 2.1, 0.68, 0.03, 0.11, 0.03, WAX],
  ],
];

const STRAIGHT = [0, 0, 0, 1] as const;

/** Every piece in both keeps. */
export function furnish(layout: CastleLayout): RoomPiece[] {
  const S = CASTLE_SHAPE, out: RoomPiece[] = [];
  for (const castle of [0, 1] as const) {
    // (Into the room from the gate's side.)
    const inwards = castle === 0 ? 1 : -1, kz = layout.castleZ[castle] + inwards * S.keepZ;
    const mine = layout.stones.filter((s) => s.castle === castle);
    const fort = layout.forts[castle], boards = mine.filter((s) => s.part === "storey"), walls = fort === "square" ? mine.filter((s) => s.part === "keep" && s.hx > s.hz) : [];
    // (Everything stands a little closer in a round room.)
    const near = fort === "cairn" ? 0.8 : 1;
    KEEP_STOREYS.forEach((storey, level) => {
      const floor = boards.filter((b) => b.course === storey - 1);
      floor.forEach((b, k) => {
        for (const x of [-2, 0, 2]) if (Math.abs(x) < b.hx - 0.1) out.push({ stone: b.id, x, y: -b.hy - 0.13, z: 0, q: STRAIGHT, hx: 0.1, hy: 0.13, hz: b.hz + 0.004, color: BEAM });
        // Where its ends are let into the walls: slats of all lengths, inside the board while it is whole.
        for (const side of [-1, 1]) {
          const w = walls.find((s) => s.x * side > 0 && s.course === b.course && Math.abs(s.z - b.z) <= s.hz + 0.01);
          if (!w) continue;
          for (let i = 0; i < 4; i++) {
            const long = 0.12 + 0.5 * ((k * 0.37 + i * 0.618 + level * 0.21 + (side > 0 ? 0.13 : 0)) % 1), z = b.z + (i - 1.5) * 0.23;
            out.push({ stone: w.id, x: -side * (w.hx + long / 2 - 0.05), y: b.y - w.y + (i & 1 ? 0.03 : -0.02), z: z - w.z, q: STRAIGHT, hx: long / 2 + 0.05, hy: 0.07, hz: 0.1, color: TORN });
          }
        }
      });
      for (const [x, z, foot, hx, hy, hz, color, yaw = 0] of ROOMS[level] ?? []) {
        const wz = kz + inwards * z * near, b = floor.find((s) => Math.abs(s.z - wz) <= s.hz + 0.01);
        if (b) out.push({ stone: b.id, x: x * near - b.x, y: b.hy + foot + hy, z: wz - b.z, q: [0, Math.sin((yaw * inwards) / 2), 0, Math.cos(yaw / 2)], hx, hy, hz, color });
      }
    });
  }
  return out;
}
