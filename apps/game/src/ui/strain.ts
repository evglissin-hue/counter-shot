// The strain on a harpoon's rope, before the eye (phase 5, 5.5): an arc beside
// the sight, where the mortar has its charge. It fills from its foot as they
// wind. Two thirds of the way up is a notch: over that the rope is paying for
// it, and the arc is no longer one line but the strands of one, standing apart
// and glowing. Inside it runs a thin line, which is the rope: what is gone of
// it goes from the top, and when there is none left it parts.
//
// Round the dart itself, out there, cracks open as the thing it is in works
// loose: they are what a strain is for, and they do not close again while he
// gives the rope its breath.
//
// No numbers and no words. It is there while the rope is fast and not a moment
// longer. What it draws is worked out in `strainOf` and `cracksOf` (pure, and
// tested); the class puts that on the page.

import { onArc } from "../march/charge";
import { NOTCH } from "../ropeHand";

const R = 122, INNER = 15;
const NS = "http://www.w3.org/2000/svg";

export interface StrainState {
  /** What is on the rope, of what parts it at once (0 to 1); how much of it is gone. */
  strain: number;
  gone: number;
  /** They are winding. */
  winds: boolean;
  /** How far what it has hold of has worked loose (0 to 1), and where on the page that is (null: out of sight). */
  loose: number;
  at: { x: number; y: number } | null;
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

/** The cracks round the dart: which way each of them runs (degrees), how far it gets (px), and how loose the thing is when it begins. */
const CRACKS = [[24, 27, 0], [203, 30, 0.05], [118, 21, 0.16], [318, 24, 0.28], [70, 15, 0.44], [262, 18, 0.58]] as const;
/** How much of each of them is open (0 to 1). */
export const cracksOf = (loose: number): number[] => CRACKS.map(([, , from]) => unit((unit(loose) - from) / (1 - from)));
/** Where a crack is off its straight way, so far along it: a wall does not split along a ruler. */
const STEPS = [[0, 0], [0.3, 2.8], [0.55, -1.6], [0.78, 2.1], [1, -0.8]] as const;
/** One of them, `open` so far (0 to 1): widest at the dart, and nothing at its end. */
function crack([way, far]: (typeof CRACKS)[number], i: number, open: number): string {
  if (open <= 0) return "";
  const a = (way * Math.PI) / 180, x = Math.cos(a), y = Math.sin(a), side = i % 2 ? 1 : -1, wide = 1.1 + 1.3 * open;
  const at = (d: number, off: number) => `${(x * d - y * off).toFixed(1)} ${(y * d + x * off).toFixed(1)}`, up: string[] = [], down: string[] = [];
  for (const [u, off] of STEPS) {
    const d = 5 + far * open * u, w = wide * (1 - u) ** 0.8;
    up.push(at(d, off * side + w));
    down.unshift(at(d, off * side - w));
  }
  return `M${[...up, ...down].join("L")}Z`;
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
  /** ... and the cracks, out at the dart. */
  private out = document.createElement("div");
  private cracks = CRACKS.map(() => node("path", {}));
  private shown = "";
  private open = "";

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
    const far = node("svg", { viewBox: "-40 -40 80 80", "aria-hidden": "true" });
    far.append(...this.cracks);
    this.out.className = "f-loose";
    this.out.hidden = true;
    this.out.append(far);
    host.append(this.root, this.out);
  }

  /** Null: the rope has hold of nothing, or something else is before his eyes. */
  update(s: StrainState | null) {
    const opens = !!s?.at && s.loose > 0.01;
    if (this.root.hidden === !!s) this.root.hidden = !s;
    if (this.out.hidden === opens) this.out.hidden = !opens;
    if (!s) {
      this.shown = this.open = "";
      return;
    }
    if (opens) {
      const key = s.loose.toFixed(2);
      this.out.style.transform = `translate(${s.at!.x.toFixed(1)}px, ${s.at!.y.toFixed(1)}px)`;
      if (key !== this.open) cracksOf(s.loose).forEach((u, i) => this.cracks[i].setAttribute("d", crack(CRACKS[i], i, u)));
      this.open = key;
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
