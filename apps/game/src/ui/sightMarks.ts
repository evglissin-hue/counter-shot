// The sight (phase 5, the owner: "cannon and even mortar are too easy to aim").
// No drawn flight by default: what a gunner has is his eye, and the marks under
// the cross. The cross is where the ball passes at one distance; each mark is
// where it has fallen to at another, for the gun as it is armed now, seen from
// where you stand behind it. Put the right mark on the thing and it will be
// hit: which mark is the right one is yours to judge. A spotter's tower tells
// you how far off the thing under the cross is.
//
// The numbers (`marksFor`, `pxOf`) are pure and tested; the class puts them on
// the page and moves them when the glass closes in.

import type { WeaponDef, WeaponKind } from "@keepfall/content";
import { flightCoef, predictPath } from "@keepfall/sim";

/** Where you stand behind a gun: this far behind its pivot, and this far above it (m). */
export const EYE = { back: 3.2, up: 1.1 } as const;

/** For each gun: the distance its cross stands for, and those of the marks over and under it (m). A swivel is for what is in front of you: it has a ring. */
export const SIGHTS: Record<WeaponKind, { cross: number; marks: readonly number[] } | null> = {
  longGun: { cross: 100, marks: [75, 125, 150, 175] },
  chainShot: { cross: 50, marks: [75, 100] },
  swivel: null,
  mortar: null,
  trebuchet: null,
  catapult: null,
  giant: null,
};
/** How far below the barrel's line a gun without marks looks (rad). */
const PLAIN = 0.05;

/** How far below the barrel's line the ball is, seen from behind the gun, when it is `d` m out (rad), for each distance in order. */
export function fallBelow(w: WeaponDef, barrel: number, distances: readonly number[]): number[] {
  // Laid level, high over the ground: what the flight falls does not hang on how the gun is laid (within these few degrees).
  const H = 2000, path = predictPath([0, H, barrel], [0, 0, w.speed], null, 0, 0, flightCoef(w.projectile), 6, 1);
  return distances.map((d) => {
    let i = 1;
    while ((i + 1) * 3 < path.length && path[i * 3 + 2] < d) i++;
    const z0 = path[i * 3 - 1], z1 = path[i * 3 + 2], k = z1 > z0 ? Math.max(0, Math.min(1, (d - z0) / (z1 - z0))) : 1;
    const y = path[i * 3 - 2] + (path[i * 3 + 1] - path[i * 3 - 2]) * k;
    return Math.atan2(H - y + EYE.up, d + EYE.back);
  });
}

export interface Sight {
  /** How far below the barrel's line the gun's view looks (rad): the cross is the middle of the view. */
  down: number;
  /** The distance at the cross (m; 0: none). */
  cross: number;
  /** The marks: the distance, and how far below the cross (rad; above it, less than nothing). */
  marks: Array<{ at: number; below: number }>;
}

const seen = new Map<string, Sight>();
/** The sight of a gun as it is armed. */
export function sightOf(w: WeaponDef, barrel: number): Sight {
  const p = w.projectile, key = `${w.kind}/${w.speed}/${p.gravity}/${p.radius}/${p.density}/${p.cd}/${barrel}`;
  const hit = seen.get(key);
  if (hit) return hit;
  const s = SIGHTS[w.kind];
  let out: Sight = { down: PLAIN, cross: 0, marks: [] };
  if (s) {
    const [down, ...falls] = fallBelow(w, barrel, [s.cross, ...s.marks]);
    out = { down, cross: s.cross, marks: s.marks.map((at, i) => ({ at, below: falls[i] - down })) };
  }
  seen.set(key, out);
  return out;
}

/** An angle off the middle of the view in pixels: `fov` the view's height in degrees, `h` in pixels. */
export function pxOf(angle: number, fov: number, h: number): number {
  return (Math.tan(angle) / Math.tan(((fov * Math.PI) / 180) / 2)) * (h / 2);
}

const NS = "http://www.w3.org/2000/svg";
const node = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  return e;
};
/** Half the width of the mark for a distance: shorter the farther it stands for. */
const halfOf = (at: number) => Math.max(5, Math.min(14, 17 - at / 17));

export class SightMarks {
  private svg = node("svg", { viewBox: "-60 -160 120 480", class: "smarks", "aria-hidden": "true" }) as SVGSVGElement;
  private rows = node("g", {});
  private stem = [node("path", { class: "e" }), node("path", { class: "l" })];
  private range = document.createElement("b");
  private shape = "";
  private laid = "";
  private told = "";

  constructor(private host: HTMLElement) {
    this.svg.append(...this.stem, this.rows);
    this.range.className = "srange";
    host.append(this.svg, this.range);
    this.svg.style.display = this.range.style.display = "none";
  }

  /** `range`: what the spotter reads off for the thing under the cross ("134 m", or nothing). */
  update(s: Sight | null, fov: number, h: number, range: string) {
    const on = !!s && s.marks.length > 0;
    const shape = on ? `${s.cross}|${s.marks.map((m) => m.at).join()}` : "";
    if (shape !== this.shape) {
      this.shape = shape;
      this.laid = "";
      this.svg.style.display = on ? "" : "none";
      this.host.classList.toggle("marked", on);
      this.rows.textContent = "";
      s?.marks.forEach((m) => {
        const g = node("g", {}), w = Math.round(halfOf(m.at));
        const t = node("text", { x: w + 6, y: 4 });
        t.textContent = String(m.at);
        g.append(node("path", { d: `M${-w - 1} 0h${2 * w + 2}`, class: "e" }), node("path", { d: `M${-w} 0h${2 * w}`, class: "l" }), t);
        this.rows.append(g);
      });
    }
    if (on) {
      const ys = s.marks.map((m) => Math.round(pxOf(m.below, fov, h) * 2) / 2), laid = ys.join();
      if (laid !== this.laid) {
        this.laid = laid;
        ys.forEach((y, i) => (this.rows.children[i] as SVGElement).setAttribute("transform", `translate(0 ${y})`));
        const up = ys[0] < -10 ? `M0 -10V${ys[0]}` : "";
        const d = `${up}M0 10V${Math.max(10, ys[ys.length - 1])}`;
        for (const p of this.stem) p.setAttribute("d", d);
        // What the spotter reads off stands over the highest of them.
        this.host.style.setProperty("--up", `${Math.min(-30, ys[0] - 9)}px`);
        // With the glass down the marks lie close: only as many distances as there is room to read (the last always).
        let last = ys[ys.length - 1];
        for (let i = ys.length - 1; i >= 0; i--) {
          const room = i === ys.length - 1 || last - ys[i] >= 12;
          if (room) last = ys[i];
          (this.rows.children[i].lastChild as SVGElement).style.display = room ? "" : "none";
        }
      }
    }
    if (range !== this.told) {
      this.told = range;
      this.range.textContent = range;
      this.range.style.display = range ? "" : "none";
    }
  }
}
