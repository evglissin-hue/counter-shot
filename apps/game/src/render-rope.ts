// The machines of rope and spring, staged for the renderer test page
// (render-test.html ?scene=rope): the Timber Hold with its springalds and the
// harpoon on the meadow before it, looking at the Square. A script (or the
// console, by __test.rope) sets what is going on: how far a reload has got,
// where a rope is fast and how hard it is wound, bolts that stick, one that
// flies, hooks at the wall. Not part of the game.

import { LADDER, LINE, MATCH_EMPLACEMENTS, ladderSpots, layoutFor, valleyHeight, type CastleLayout, type Emplacement } from "@keepfall/content";
import { nationPlaces } from "@keepfall/rules";
import { BOLT_STRIDE, BoltOn, LADDER_STRIDE, LINE_STRIDE, LineState, MINION_PARTS, MINION_STRIDE, PART_STRIDE, PROJECTILE_STRIDE, ProjectileKind, type FrameData } from "@keepfall/sim";

/** A rope as the scene is told it is: the dart where, in what state, how hard wound (0 to 1 of what snaps it), how much of it gone, slack (m). */
export interface StagedLine {
  state: number;
  to: [number, number, number];
  strain?: number;
  gone?: number;
  spare?: number;
  winds?: boolean;
  on?: number;
}

export type RopeParts = Pick<FrameData, "lines" | "lineCount" | "bolts" | "boltCount" | "parts" | "partCount" | "projectiles" | "projectileCount" | "ladders" | "ladderCount" | "minions" | "minionCount">;

export class RopeScene {
  readonly layout: CastleLayout = layoutFor(["square", "hold"]);
  readonly emplacements: Emplacement[] = nationPlaces(["ashwright", "rope"]);
  /** The harpoon's place, and how high its dart lies. */
  readonly harpoon = MATCH_EMPLACEMENTS[8];
  line: StagedLine | null = null;
  /** Bolts: [what they are in, the point's x, y, z, the way they point, and whether a man hangs on it]. */
  bolts: Array<[number, number, number, number, number, number, number, boolean?]> = [];
  /** What flies: [kind, x, y, z, vx, vy, vz]. */
  air: Array<[number, number, number, number, number, number, number]> = [];
  /** Hooks at the target castle's wall: how far up each is (below 1: being thrown), by spot; and one on its way there. */
  hooks: number[] = [];
  carried: [number, number] | null = null;

  get pivot(): [number, number, number] {
    const e = this.harpoon;
    return [e.x, valleyHeight(e.x, e.z) + 1.75, e.z];
  }

  /** The frame's own parts that are this scene's. */
  frame(t: number): RopeParts {
    const lines = new Float32Array(LINE_STRIDE), L = this.line, [hx, hy, hz] = this.pivot;
    if (L) {
      const [x, y, z] = L.to, dx = x - hx, dy = y - hy, dz = z - hz, d = Math.hypot(dx, dy, dz) || 1, pull = (L.strain ?? 0) * LINE.snap;
      lines.set([this.harpoon.id, L.state, L.on ?? 1, x, y, z, dx / d, dy / d - 0.12, dz / d, L.strain ?? 0, 0, L.gone ?? 0, L.state === LineState.Out ? 0 : pull > 0 ? d - pull / LINE.stiff : d + (L.spare ?? 0.6), L.winds ? 1 : 0]);
    }
    const bolts = new Float32Array(Math.max(1, this.bolts.length) * BOLT_STRIDE), hung = this.bolts.filter((b) => b[7]);
    this.bolts.forEach((b, i) => bolts.set([300 + i, 1, b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7] ? 1 : 0], i * BOLT_STRIDE));
    // Whoever hangs on a bolt: limp from the chest.
    const parts = new Float32Array(Math.max(1, hung.length) * MINION_PARTS.length * PART_STRIDE), at: Array<[number, number, number]> = [[0, -0.32, 0], [0, 0, 0], [0, 0.34, 0.16], [0.2, -0.06, 0.06], [0.24, -0.36, 0.12], [-0.2, -0.06, 0.06], [-0.24, -0.36, 0.12], [0.1, -0.62, 0.05], [0.13, -1.04, 0.0], [-0.1, -0.62, 0.05], [-0.13, -1.04, 0.0]];
    hung.forEach((b, i) => {
      // (He is on the shaft a hand's breadth out of the wall, his back to it.)
      const k = 0.55 + 0.25, x = b[1] - b[4] * k, y = b[2] - b[5] * k, z = b[3] - b[6] * k, yaw = Math.atan2(-b[4], -b[6]), c = Math.cos(yaw), s = Math.sin(yaw);
      at.forEach(([px, py, pz], p) => parts.set([200 + i, p, x + c * px + s * pz, y + py, z - s * px + c * pz, Math.sin(0.12) * c, Math.sin(yaw / 2), -Math.sin(0.12) * s, Math.cos(yaw / 2)], (i * MINION_PARTS.length + p) * PART_STRIDE));
    });
    const projectiles = new Float32Array(Math.max(1, this.air.length) * PROJECTILE_STRIDE);
    this.air.forEach((a, i) => projectiles.set([a[0], 400 + i, a[1], a[2], a[3], a[0] === ProjectileKind.Dart ? 0.12 : 0.09, a[4], a[5], a[6]], i * PROJECTILE_STRIDE));
    const spots = ladderSpots().filter((s) => s.castle === 0), ladders = new Float32Array(6 * LADDER_STRIDE), minions = new Float32Array(24 * MINION_STRIDE);
    let nl = 0, nm = 0;
    const man = (id: number, x: number, y: number, z: number, yaw: number, walk: number, action: number, unit = 0) => minions.set([id, x, y, z, yaw, ((walk % 1) + 1) % 1, 1, action, 0, unit], nm++ * MINION_STRIDE);
    this.hooks.forEach((k, i) => {
      const s = spots[i], y0 = valleyHeight(s.x, s.footZ);
      if (k >= 1) {
        ladders.set([i, 1, 2, s.x, y0, s.footZ, s.x, s.topY, s.topZ, 1, 1], nl++ * LADDER_STRIDE);
        for (const [j, d] of [[0, 1.4 + ((t * 0.6) % 1)], [1, 4.6 + ((t * 0.6) % 1)]] as const) {
          const u = d / LADDER.length;
          man(40 + i * 4 + j, s.x, y0 + (s.topY - y0) * u, s.footZ + (s.topZ - s.footZ) * u - 0.22, 0, t * 0.7 + j * 0.5, 6);
        }
        man(42 + i * 4, s.x + 0.5, y0, s.footZ - 1.1, 0.2, 0, 1);
      } else {
        const lean = Math.atan2(s.topY, s.topZ - s.footZ), th = (Math.PI - lean) * (k * k * (3 - 2 * k));
        ladders.set([i, 1, 1, s.x, y0, s.footZ, s.x, y0 + LADDER.length * Math.sin(th), s.footZ - LADDER.length * Math.cos(th), k, 1], nl++ * LADDER_STRIDE);
        man(40 + i * 4, s.x, y0, s.footZ - 0.5, 0, 0, 7, 2);
      }
    });
    if (this.carried) {
      const [x, z] = this.carried, y = valleyHeight(x, z);
      man(90, x, y, z, 0, t * 0.95, 5, 2);
      man(91, x, y, z - 3.6, 0, t * 0.95 + 0.5, 5, 2);
      ladders.set([9, 1, 0, x, y + 1.52, z - 1.8 - 4.5, x, y + 1.52, z - 1.8 + 4.5, 0, 1], nl++ * LADDER_STRIDE);
    }
    return { lines, lineCount: L ? 1 : 0, bolts, boltCount: this.bolts.length, parts, partCount: hung.length * MINION_PARTS.length, projectiles, projectileCount: this.air.length, ladders, ladderCount: nl, minions, minionCount: nm };
  }
}
export { BoltOn, LineState, ProjectileKind };
