// The names on the war table's map: each castle's, written along its foot as a
// map maker would, in ink on the paper. It lies under whichever wall is lowest
// on the screen, follows it as the table is turned, and is never upside down.
// DOM text over the canvas; page only.

import type { Projector } from "./overviewMarks";

export interface MapName {
  text: string;
  /** The middle of what it names, and half its width (m). */
  x: number;
  z: number;
  half: number;
}

/** Where a name goes: its middle, its slope (radians) and how many pixels its wall spans. */
export interface NamePlace {
  x: number;
  y: number;
  angle: number;
  span: number;
  /** Which wall it lies under (0..3). */
  wall: number;
}

/** Pixels another wall must be lower by before a name moves to it, so it does not hop to and fro. */
const LINGER = 14;
/** A name slopes at most so far (radians). */
const STEEPEST = 0.5;

/**
 * Under which of a square's walls a name lies. `corners` are its four corners in order round it, on the screen;
 * `was` is the wall it lay under before (-1: none).
 */
export function underWall(corners: Array<{ x: number; y: number }>, was = -1): NamePlace {
  const low = (k: number) => (corners[k].y + corners[(k + 1) % 4].y) / 2;
  let wall = 0;
  for (let k = 1; k < 4; k++) if (low(k) > low(wall)) wall = k;
  if (was >= 0 && low(wall) - low(was) < LINGER) wall = was;
  let a = corners[wall], b = corners[(wall + 1) % 4];
  if (a.x > b.x) [a, b] = [b, a];
  const angle = Math.max(-STEEPEST, Math.min(STEEPEST, Math.atan2(b.y - a.y, b.x - a.x)));
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle, span: Math.hypot(b.x - a.x, b.y - a.y), wall };
}

export class MapNames {
  private names: Array<{ el: HTMLElement; at: MapName; wall: number }> = [];

  constructor(private host: HTMLElement) {}

  /** Write these names on the map (none: wipe it). */
  set(names: MapName[]) {
    for (const n of this.names) n.el.remove();
    this.names = names.map((at) => {
      const el = document.createElement("div");
      el.className = "map-name";
      el.textContent = at.text;
      this.host.appendChild(el);
      return { el, at, wall: -1 };
    });
  }

  /** Every rendered frame while there is a map. */
  place(project: Projector) {
    for (const n of this.names) {
      const { x, z, half } = n.at;
      const c = [[-half, -half], [half, -half], [half, half], [-half, half]].map(([dx, dz]) => project(x + dx, 0, z + dz));
      if (c.some((p) => !p)) {
        n.el.style.opacity = "0";
        continue;
      }
      const p = underWall(c as Array<{ x: number; y: number }>, n.wall);
      n.wall = p.wall;
      // As large as the wall lets it be, within what can be read and what would shout.
      const size = Math.max(14, Math.min(26, p.span / 8.5));
      n.el.style.opacity = "1";
      n.el.style.fontSize = `${size.toFixed(1)}px`;
      n.el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0) rotate(${p.angle.toFixed(3)}rad) translate(-50%, 0.35em)`;
    }
  }
}
