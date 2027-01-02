// The strain on a harpoon's rope, before the eye (phase 5, 5.5): an arc beside
// the sight, where the mortar has its charge. It fills from its foot as they
// wind. Two thirds of the way up is a notch: over that the rope is paying for
// it, and the arc is no longer one line but the strands of one, standing apart
// and glowing. Inside it runs a thin line, which is the rope: what is gone of
// it goes from the top, and when there is none left it parts.
//
// No numbers and no words. It is there while the rope is fast and not a moment
// longer. What it draws is worked out in `strainOf` (pure, and tested); the
// class puts that on the page.

import { onArc } from "../march/charge";
import { NOTCH } from "../ropeHand";

const R = 122, INNER = 15;
const NS = "http://www.w3.org/2000/svg";

export interface StrainState {
  show: boolean;
  /** What is on the rope, of what parts it at once (0 to 1); how much of it is gone. */
  strain: number;
  gone: number;
  /** They are winding. */
  winds: boolean;
}

/** The arc as it is drawn: how far the line goes (to the notch at most), how far the strands go from there (0 to 1 of what is over it), and how much of the rope is left. */
export interface StrainShape {
  line: number;
  strands: number;
  left: number;
  over: boolean;
}
const unit = (v: number): number => (v > 0 ? (v < 1 ? v : 1) : 0);
export function strainOf(strain: number, gone: number): StrainShape {
  const s = unit(strain);
  return { line: s < NOTCH ? s : NOTCH, strands: unit((s - NOTCH) / (1 - NOTCH)), left: 1 - unit(gone), over: s > NOTCH };
}

const node = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  return e;
};
/** A piece of the arc, from a to b of its length (0 at the foot), r from the middle. */
const piece = (a: number, b: number, r = R): string => {
  const p = onArc(a, r), q = onArc(b, r);
  return `M${p.x.toFixed(2)} ${p.y.toFixed(2)}A${r} ${r} 0 0 0 ${q.x.toFixed(2)} ${q.y.toFixed(2)}`;
};
const across = (at: number, from: number, to: number): string => {
  const p = onArc(at, from), q = onArc(at, to);
  return `M${p.x.toFixed(2)} ${p.y.toFixed(2)}L${q.x.toFixed(2)} ${q.y.toFixed(2)}`;
};

export class StrainMark {
  readonly root = document.createElement("div");
  private line = node("path", { d: piece(0, NOTCH), class: "line", pathLength: 1 });
  private strands = [-4.2, 0, 4.2].map((r) => node("path", { d: piece(NOTCH, 1, R + r), class: "strand", pathLength: 1 }));
  private rope = node("path", { d: piece(0, 1, R - INNER), class: "rope", pathLength: 1 });
  private needle = node("path", { class: "needle" });
  private shown = "";

  constructor(host: HTMLElement) {
    const svg = node("svg", { viewBox: "-190 -130 380 260", "aria-hidden": "true" });
    svg.append(
      node("path", { d: piece(0, 1), class: "edge" }),
      node("path", { d: piece(0, NOTCH), class: "bed" }),
      // (Over the notch the arc is dotted: nobody is meant to stay there.)
      node("path", { d: piece(NOTCH, 1), class: "bed over" }),
      node("path", { d: piece(0, 1, R - INNER), class: "edge thin" }),
      node("path", { d: piece(0, 1, R - INNER), class: "went" }),
      this.rope,
      this.line,
      ...this.strands,
      node("path", { d: across(NOTCH, R - 8, R + 13), class: "edge notch" }),
      node("path", { d: across(NOTCH, R - 7, R + 12), class: "notch" }),
      this.needle,
    );
    this.root.className = "f-strain";
    this.root.hidden = true;
    this.root.append(svg);
    host.append(this.root);
  }

  update(s: StrainState) {
    if (this.root.hidden === s.show) this.root.hidden = !s.show;
    if (!s.show) {
      this.shown = "";
      return;
    }
    const a = strainOf(s.strain, s.gone), key = `${a.line.toFixed(3)}|${a.strands.toFixed(3)}|${a.left.toFixed(3)}|${s.winds}`;
    if (key === this.shown) return;
    this.shown = key;
    this.root.className = `f-strain${a.over ? " over" : ""}${a.left < 0.999 ? " frays" : ""}${s.winds ? " winds" : ""}`;
    this.line.setAttribute("stroke-dasharray", `${(a.line / NOTCH).toFixed(4)} 2`);
    for (const e of this.strands) e.setAttribute("stroke-dasharray", `${a.strands.toFixed(4)} 2`);
    this.rope.setAttribute("stroke-dasharray", `${a.left.toFixed(4)} 2`);
    this.needle.setAttribute("d", across(unit(s.strain), R - 9, R + 9));
  }
}
