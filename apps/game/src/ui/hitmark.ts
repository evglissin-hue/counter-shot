// The hit mark: four short ticks at the middle of the screen, the instant your shot tells (the quality pass).
// Display only: it reads nothing from the match and sends nothing to it.

export type HitKind = "stone" | "man" | "gun" | "keep";

/** Never more than one flash in this many ms. */
export const HIT_GAP_MS = 120;
export const HIT_MS = 320;

/** The decision of whether a flash may play: one per shot per kind, one per 120 ms. */
export class HitGate {
  private last = -1e9;
  private seen = new Set<string>();

  constructor(private clock: () => number) {}

  /** `shot` names the shot the hit belongs to (null: no shot to count against, only the 120 ms gap applies). */
  take(kind: HitKind, shot: number | null = null): boolean {
    const now = this.clock();
    const key = shot === null ? "" : `${shot}:${kind}`;
    if (key && this.seen.has(key)) return false;
    if (now - this.last < HIT_GAP_MS) return false;
    this.last = now;
    if (key) {
      if (this.seen.size > 64) this.seen.clear();
      this.seen.add(key);
    }
    return true;
  }

  clear() {
    this.seen.clear();
    this.last = -1e9;
  }
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Four diagonal ticks around an open middle: each is an outer and an inner half so a big mark can run bad to brass. */
function build(el: HTMLElement) {
  if (el.firstChild) return;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "-12 -12 24 24");
  svg.setAttribute("aria-hidden", "true");
  const halves: Array<[string, number, number]> = [["o", 8.2, 11], ["i", 4.6, 8.2]];
  const k = Math.SQRT1_2;
  // The dark outline is drawn first, the coloured stroke over it.
  for (const pass of ["ink", "tick"] as const) {
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      for (const [cls, a, b] of halves) {
        const p = document.createElementNS(SVG_NS, "path");
        p.setAttribute("class", `${pass} ${cls}`);
        p.setAttribute("d", `M${(sx * a * k).toFixed(2)} ${(sy * a * k).toFixed(2)}L${(sx * b * k).toFixed(2)} ${(sy * b * k).toFixed(2)}`);
        svg.appendChild(p);
      }
    }
  }
  el.appendChild(svg);
}

/** Flash the mark on its element (restarting its animation). */
export function flashHit(el: HTMLElement, kind: HitKind) {
  build(el);
  el.hidden = false;
  el.className = `hitmark k-${kind}`;
  void el.offsetWidth; // restart
  el.classList.add("on");
}

/** Hide the mark at once (a menu, a replay). */
export function clearHit(el: HTMLElement) {
  el.hidden = true;
  el.classList.remove("on");
}
