// The sight (phase 5, the owner: "cannon and even mortar are too easy to aim").
// No drawn flight by default: what a gunner has is his eye, and the marks under
// the cross. The cross is where the ball passes at one distance; each mark is
// where it has fallen to at another, for the gun as it is armed now, seen from
// where you stand behind it. Which mark is the right one is yours to judge. A
// spotter's tower tells you how far off the thing under the cross is.
//
// December 28 (the owner: "it flies exactly where you are aiming it"): and that
// is only so in still air. The wind has a good hold on the ball, so each mark
// has arms: from its middle to its end is what a wind of ARM m/s across the line
// does by the time the ball is that far out, and the dot beyond is twice that. A
// streamer over the sight says how much of the wind is across it now, and which
// way: hold off against it by as much. While your men have the hill, their
// lookout calls the wind and the marks lean with it: then what is under a mark
// is what will be hit.
//
// The numbers (`seenAt`, `sightOf`, `pxOf`) are pure and tested; the class puts
// them on the page and moves them when the glass closes in.

import { isLine, type WeaponDef, type WeaponKind } from "@keepfall/content";
import { flightCoef, predictPath } from "@keepfall/sim";

/** Where you stand behind a gun: this far behind its pivot, and this far above it (m). */
export const EYE = { back: 3.2, up: 1.1 } as const;
/** (Behind the great gun on a mounting block: what it throws falls so far that you look over it from up there, or not at all.) */
const EYE_GREAT = { back: 4.2, up: 3.4 } as const;
/**
 * (5.5: a bow stands right across the view, and its skeins are as tall as a child: one looks over them, or sees the field through a slit. Behind a
 * springald high enough for who comes up the road forty metres off; behind a harpoon so far back that one has its drum and its men before one too.)
 */
const EYE_SPRING = { back: 4.3, up: 1.9 } as const, EYE_LINE = { back: 6.6, up: 2.9 } as const;
export const eyeOf = (kind: WeaponKind): { readonly back: number; readonly up: number } => (kind === "bombard" ? EYE_GREAT : kind === "springald" ? EYE_SPRING : kind === "harpoon" ? EYE_LINE : EYE);
/** The wind across the line (m/s) that carries the ball from the middle of a mark to the end of its arm. */
export const ARM = 5;

/** For each gun: the distance its cross stands for, and those of the marks over and under it (m). A swivel is for what is in front of you: it has a ring. */
export const SIGHTS: Record<WeaponKind, { cross: number; marks: readonly number[] } | null> = {
  longGun: { cross: 100, marks: [75, 125, 150, 175] },
  chainShot: { cross: 50, marks: [75, 100] },
  swivel: null,
  mortar: null,
  trebuchet: null,
  catapult: null,
  giant: null,
  // 5.5: the springald is for the near half of the valley first: its cross is for who comes over the stream. The harpoon's is for the
  // wall before it, its marks for the road there, the keep behind that wall, and what is behind the keep.
  springald: { cross: 50, marks: [75, 100, 125] },
  harpoon: { cross: 90, marks: [60, 75, 105, 120] },
  // (From the hill the front towers are at 80 m and the keep at 100.)
  bombard: { cross: 100, marks: [60, 80, 120] },
};
/** How far below the barrel's line a gun without marks looks (rad). */
const PLAIN = 0.05;

/**
 * Where the ball is, seen from behind the gun, when it is `d` m out (rad), for each distance in order: how far below the
 * barrel's line, and how far to its right. In a wind of so many m/s `along` the line (away from you) and `across` it (to the right).
 */
export function seenAt(w: WeaponDef, barrel: number, distances: readonly number[], along = 0, across = 0): Array<{ below: number; right: number }> {
  // Laid level, high over the ground: what the flight falls does not hang on how the gun is laid (within these few degrees). A harpoon
  // is never laid level, it throws up at all it wants: as it stands, then.
  // (It flies towards +z, and to the right of somebody who looks that way is -x.)
  const E = eyeOf(w.kind), H = 2000, lay = isLine(w.kind) ? w.restPitch : 0, s = Math.sin(lay), c = Math.cos(lay);
  const path = predictPath([0, H + barrel * s, barrel * c], [0, w.speed * s, w.speed * c], null, -across, along, flightCoef(w.projectile), 6, 1);
  return distances.map((d) => {
    let i = 1;
    while ((i + 1) * 3 < path.length && path[i * 3 + 2] < d) i++;
    const z0 = path[i * 3 - 1], z1 = path[i * 3 + 2], k = z1 > z0 ? Math.max(0, Math.min(1, (d - z0) / (z1 - z0))) : 1;
    const x = path[i * 3 - 3] + (path[i * 3] - path[i * 3 - 3]) * k, y = path[i * 3 - 2] + (path[i * 3 + 1] - path[i * 3 - 2]) * k;
    return { below: lay + Math.atan2(H - E.back * s - y + E.up, d + E.back * c), right: Math.atan2(-x, d + E.back * c) };
  });
}

export interface Sight {
  /** How far below the barrel's line the gun's view looks (rad): the cross is the middle of the view. */
  down: number;
  /** The distance at the cross (m; 0: none). */
  cross: number;
  /** The marks: the distance, how far below the cross (rad; above it, less than nothing), and to the end of an arm and to the dot beyond it. */
  marks: Array<{ at: number; below: number; arm: number; dot: number }>;
  /** The arm and the dot for the distance at the cross. */
  arm: number;
  dot: number;
}

/** The wind where you are aiming (m/s): across the line of fire (to the right) and along it (away from you). `called`: your men have the hill, and the marks lean with it. */
export interface SightWind {
  across: number;
  along: number;
  called: boolean;
}

const seen = new Map<string, Sight>();
/** The sight of a gun as it is armed. */
export function sightOf(w: WeaponDef, barrel: number): Sight {
  const p = w.projectile, key = `${w.kind}/${w.speed}/${p.gravity}/${p.wind}/${p.radius}/${p.density}/${p.cd}/${barrel}`;
  const hit = seen.get(key);
  if (hit) return hit;
  const s = SIGHTS[w.kind];
  let out: Sight = { down: PLAIN, cross: 0, marks: [], arm: 0, dot: 0 };
  if (s) {
    const all = [s.cross, ...s.marks], still = seenAt(w, barrel, all), one = seenAt(w, barrel, all, 0, ARM), two = seenAt(w, barrel, all, 0, 2 * ARM);
    out = { down: still[0].below, cross: s.cross, marks: s.marks.map((at, i) => ({ at, below: still[i + 1].below - still[0].below, arm: one[i + 1].right, dot: two[i + 1].right })), arm: one[0].right, dot: two[0].right };
  }
  seen.set(key, out);
  return out;
}

/** Where the marks stand in this wind, the cross's distance first: how far below the cross and to its right (rad). */
export function leanOf(w: WeaponDef, barrel: number, wind: { across: number; along: number }): Array<{ below: number; right: number }> {
  const s = SIGHTS[w.kind];
  if (!s) return [];
  const down = sightOf(w, barrel).down;
  return seenAt(w, barrel, [s.cross, ...s.marks], wind.along, wind.across).map((m) => ({ below: m.below - down, right: m.right }));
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
const px = (v: number) => Math.round(v * 2) / 2;

/** One mark: a line as wide as its arms, a dot out at twice that either side, and its distance. */
interface Row {
  g: SVGElement;
  lines: SVGElement[];
  dots: SVGElement[];
  text: SVGElement;
}

export class SightMarks {
  private svg = node("svg", { viewBox: "-60 -160 120 480", class: "smarks", "aria-hidden": "true" }) as SVGSVGElement;
  private rows = node("g", {});
  private list: Row[] = [];
  private stem = [node("path", { class: "e" }), node("path", { class: "l" })];
  /** Where a shot at the cross's own distance goes while the wind is called. */
  private here = node("path", { class: "here", d: "M0 -5L5 0L0 5L-5 0Z" });
  private flag = node("g", { class: "flag" });
  private cloth = [node("path", { class: "e" }), node("path", { class: "f" })];
  private knots = node("text", { y: 0 });
  private range = document.createElement("b");
  private shape = "";
  private laid = "";
  private told = "";
  private flown = "";
  private lean: { key: string; at: ReturnType<typeof leanOf> } = { key: "", at: [] };

  constructor(private host: HTMLElement) {
    this.flag.append(...this.cloth, this.knots);
    this.svg.append(...this.stem, this.rows, this.here, this.flag);
    this.range.className = "srange";
    host.append(this.svg, this.range);
    this.svg.style.display = this.range.style.display = this.here.style.display = "none";
  }

  /** `w` and `barrel`: the gun you look over (null: none). `range`: what the spotter reads off for the thing under the cross ("134 m", or nothing). */
  update(w: WeaponDef | null, barrel: number, fov: number, h: number, range: string, wind: SightWind) {
    const s = w ? sightOf(w, barrel) : null;
    const on = !!s && s.marks.length > 0;
    const shape = on ? `${s.cross}|${s.marks.map((m) => m.at).join()}` : "";
    if (shape !== this.shape) {
      this.shape = shape;
      this.laid = this.flown = "";
      this.svg.style.display = on ? "" : "none";
      this.host.classList.toggle("marked", on);
      this.rows.textContent = "";
      this.list = (s?.marks ?? []).map((m) => {
        const g = node("g", {}), lines = [node("path", { class: "e" }), node("path", { class: "l" })], dots = [node("circle", { r: 1.7, class: "d" }), node("circle", { r: 1.7, class: "d" })], text = node("text", { y: 4 });
        text.textContent = String(m.at);
        g.append(...lines, ...dots, text);
        this.rows.append(g);
        return { g, lines, dots, text };
      });
    }
    if (on) {
      // While the wind is called the marks stand where the ball will be in it; else where it would be in still air.
      const called = wind.called ? `${wind.across.toFixed(1)}/${wind.along.toFixed(1)}` : "";
      const key = `${shape}|${called}|${w!.speed}`;
      if (key !== this.lean.key) this.lean = { key, at: called ? leanOf(w!, barrel, wind) : [{ below: 0, right: 0 }, ...s.marks.map((m) => ({ below: m.below, right: 0 }))] };
      const at = this.lean.at.map((m) => ({ x: px(pxOf(m.right, fov, h)), y: px(pxOf(m.below, fov, h)) }));
      const laid = `${called}|${at.map((p) => `${p.x},${p.y}`).join()}|${px(pxOf(s.arm, fov, h))}`;
      if (laid !== this.laid) {
        this.laid = laid;
        const rows = at.slice(1), first = rows[0], last = rows[rows.length - 1];
        this.list.forEach((r, i) => {
          const m = s.marks[i], a = Math.max(5, px(pxOf(m.arm, fov, h))), d = Math.max(a + 5, px(pxOf(m.dot, fov, h)));
          r.g.setAttribute("transform", `translate(${rows[i].x} ${rows[i].y})`);
          r.lines[0].setAttribute("d", `M${-a - 1} 0h${2 * a + 2}`);
          r.lines[1].setAttribute("d", `M${-a} 0h${2 * a}`);
          r.dots[0].setAttribute("cx", String(-d));
          r.dots[1].setAttribute("cx", String(d));
          r.text.setAttribute("x", String(d + 7));
        });
        // The line they hang on goes from one to the next: straight down, or over with the wind.
        const c = at[0], up = first.y < c.y - 10, below = rows.filter((p) => p.y > c.y + 9);
        const d = `${up ? `M${c.x} ${c.y - 10}L${first.x} ${first.y}` : ""}${below.length ? `M${c.x} ${c.y + 10}${below.map((p) => `L${p.x} ${p.y}`).join("")}` : ""}`;
        for (const p of this.stem) p.setAttribute("d", d);
        this.here.style.display = called ? "" : "none";
        this.here.setAttribute("transform", `translate(${c.x} ${c.y})`);
        this.svg.classList.toggle("called", !!called);
        // What the spotter reads off stands over the highest of them, and the streamer over that.
        this.host.style.setProperty("--up", `${Math.min(-30, first.y - 9)}px`);
        this.flown = "";
        // With the glass down the marks lie close: only as many distances as there is room to read (the last always).
        let y = last.y;
        for (let i = rows.length - 1; i >= 0; i--) {
          const room = i === rows.length - 1 || y - rows[i].y >= 12;
          if (room) y = rows[i].y;
          this.list[i].text.style.display = room ? "" : "none";
        }
      }
      this.fly(Math.min(-30, at[1].y - 9) - (range ? 20 : 2), wind.across);
    }
    if (range !== this.told) {
      this.told = range;
      this.range.textContent = range;
      this.range.style.display = range ? "" : "none";
    }
  }

  /** The streamer: it flies the way the wind goes across the line, longer and straighter the harder it blows, with the number at its end (m/s: ARM of them is one arm). */
  private fly(y: number, across: number) {
    const n = Math.round(Math.abs(across)), side = across < 0 ? -1 : 1, key = `${y}|${n * side}`;
    if (key === this.flown) return;
    this.flown = key;
    const long = n === 0 ? 7 : 14 + Math.min(n, 11) * 2.8, hang = Math.max(0, 10 - n * 1.7);
    this.flag.setAttribute("transform", `translate(0 ${y})`);
    const cloth = `M0 0V-20M0 -19.5L${px(side * long)} ${px(-15 + hang)}L0 -10.5`;
    for (const p of this.cloth) p.setAttribute("d", cloth);
    this.knots.textContent = String(n);
    this.knots.setAttribute("x", String(px(side * (long + 5))));
    this.knots.setAttribute("y", String(px(-9.5 + hang)));
    this.knots.setAttribute("text-anchor", side < 0 ? "end" : "start");
  }
}
