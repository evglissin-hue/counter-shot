// The mortar's charge, drawn round the sight: an arc that fills from near (at
// its foot) to far (at its head) while the trigger is held, with the distances
// printed beside it and a red notch where you let go last time. It stands by
// the ground you are looking at, so the eye never leaves it.

const R = 122;
/** The arc on the right of the sight, from this many degrees below level to as many above. */
const SPAN = 50;
const NS = "http://www.w3.org/2000/svg";

/** Where a charge of n (0..1) lies on the arc, r from the middle. */
export function onArc(n: number, r = R): { x: number; y: number } {
  const a = ((SPAN - 2 * SPAN * Math.max(0, Math.min(1, n))) * Math.PI) / 180;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}

/** The charge (0..1) that throws a shell this far (the arc runs evenly from the nearest range to the farthest), or null off its ends. */
export function chargeFor(near: number, far: number, metres: number): number | null {
  const n = (metres - near) / Math.max(1e-6, far - near);
  return n >= 0 && n <= 1 ? n : null;
}

const node = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  return e;
};

export interface ChargeState {
  show: boolean;
  /** The needle, 0..1, or -1 while nothing is held. */
  n: number;
  /** Where it was let go last time, or -1. */
  last: number;
  /** What the shell would fly now ("124 m"), or what it did. */
  text: string;
  /** The gun can fire: else the arc is dimmed. */
  ready: boolean;
  /** The still-air range at an empty and at a full charge (m). */
  near: number;
  far: number;
}

export class ChargeArc {
  readonly root = document.createElement("div");
  private svg = node("svg", { viewBox: "-190 -130 380 260", "aria-hidden": "true" }) as SVGSVGElement;
  private fill: SVGElement;
  private needle: SVGElement;
  private notch: SVGElement;
  private ticks = node("g", { class: "ticks" });
  private label = document.createElement("b");
  private span = "";
  private shown = "";

  constructor(host: HTMLElement) {
    const a = onArc(0), b = onArc(1);
    const d = `M${a.x.toFixed(2)} ${a.y.toFixed(2)}A${R} ${R} 0 0 0 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
    this.fill = node("path", { d, class: "fill", pathLength: 1 });
    this.needle = node("path", { d: `M${R - 9} 0h18`, class: "needle" });
    this.notch = node("path", { d: `M${R - 7} 0h14`, class: "notch" });
    this.svg.append(node("path", { d, class: "edge" }), node("path", { d, class: "bed" }), this.fill, this.ticks, this.notch, this.needle);
    this.root.className = "f-charge";
    this.root.hidden = true;
    this.root.append(this.svg, this.label);
    host.append(this.root);
  }

  private turn(e: SVGElement, n: number) {
    e.setAttribute("transform", `rotate(${(SPAN - 2 * SPAN * n).toFixed(2)})`);
  }

  update(s: ChargeState) {
    if (this.root.hidden === s.show) this.root.hidden = !s.show;
    if (!s.show) return;
    const span = `${Math.round(s.near)}|${Math.round(s.far)}`;
    if (span !== this.span) {
      this.span = span;
      this.ticks.textContent = "";
      for (const m of [25, 50, 75, 100, 125, 150]) {
        const n = chargeFor(s.near, s.far, m);
        if (n === null) continue;
        const big = m % 50 === 0, p = onArc(n, R + 4), q = onArc(n, R + (big ? 11 : 8)), t = onArc(n, R + 16);
        this.ticks.append(node("path", { d: `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}` }));
        if (big) {
          const w = node("text", { x: t.x.toFixed(1), y: (t.y + 4.5).toFixed(1) });
          w.textContent = String(m);
          this.ticks.append(w);
        }
      }
    }
    const key = `${s.n.toFixed(3)}|${s.last.toFixed(3)}|${s.text}|${s.ready}`;
    if (key === this.shown) return;
    this.shown = key;
    const on = s.n >= 0;
    this.root.className = `f-charge${on ? " on" : ""}${s.ready ? "" : " wait"}`;
    this.fill.setAttribute("stroke-dasharray", `${Math.max(0, s.n).toFixed(4)} 2`);
    this.needle.setAttribute("visibility", on ? "visible" : "hidden");
    if (on) this.turn(this.needle, s.n);
    this.notch.setAttribute("visibility", s.last >= 0 ? "visible" : "hidden");
    if (s.last >= 0) this.turn(this.notch, s.last);
    if (this.label.textContent !== s.text) this.label.textContent = s.text;
    const p = onArc(on ? s.n : 0.5, R - 16);
    this.label.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-100%, -50%)`;
  }
}
