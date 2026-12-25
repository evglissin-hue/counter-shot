// The dial of a trebuchet's second press: a quarter of a circle about the sight, from straight up to level, with a needle
// that points the way the stone is going as the arm comes over. Let go and that is the way it flies: near the top it goes
// up and comes down steep and short, near the foot it goes in flat and short, and in the green it goes as far as it can.

const NS = "http://www.w3.org/2000/svg";
const R = 122;
/** The dial's ends, and the green on it (degrees above the level). */
export const DIAL = { top: 96, foot: 12, green: [24, 54] as const };

const at = (deg: number, r = R): [number, number] => [Math.cos((deg * Math.PI) / 180) * r, -Math.sin((deg * Math.PI) / 180) * r];
const node = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  return e;
};
const arc = (a: number, b: number, r = R) => {
  const p = at(a, r), q = at(b, r);
  return `M${p[0].toFixed(2)} ${p[1].toFixed(2)}A${r} ${r} 0 0 1 ${q[0].toFixed(2)} ${q[1].toFixed(2)}`;
};

export interface DialState {
  show: boolean;
  /** The way the stone goes now (degrees above the level), or NaN: it has none yet. */
  way: number;
  /** Where it was let go this time, or NaN. */
  let: number;
  /** Where it was let go the time before, or NaN. */
  last: number;
  text: string;
}

export class SwingDial {
  readonly root = document.createElement("div");
  private svg = node("svg", { viewBox: "-190 -190 380 380", "aria-hidden": "true" }) as SVGSVGElement;
  private needle: SVGElement;
  private mark: SVGElement;
  private notch: SVGElement;
  private label = document.createElement("b");
  private shown = "";

  constructor(host: HTMLElement) {
    this.root.className = "f-swing";
    this.root.hidden = true;
    const [a, b] = DIAL.green;
    this.needle = node("path", { d: `M${R - 40} 0H${R + 9}M${R - 2} -8L${R + 11} 0L${R - 2} 8`, class: "needle" });
    this.mark = node("path", { d: `M${R - 10} 0h20`, class: "mark" });
    this.notch = node("path", { d: `M${R - 7} 0h14`, class: "notch" });
    const ticks = node("g", { class: "ticks" });
    for (const deg of [90, 75, 60, 45, 30, 15]) {
      const p = at(deg, R + 5), q = at(deg, R + (deg % 45 === 0 ? 13 : 9));
      ticks.append(node("path", { d: `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}` }));
    }
    for (const [deg, word, anchor] of [[92, "high", "end"], [14, "flat", "start"]] as const) {
      const p = at(deg, R + 18), t = node("text", { x: p[0].toFixed(1), y: (p[1] + 5).toFixed(1), "text-anchor": anchor });
      t.textContent = word;
      ticks.append(t);
    }
    this.svg.append(node("path", { d: arc(DIAL.top, DIAL.foot), class: "edge" }), node("path", { d: arc(DIAL.top, DIAL.foot), class: "bed" }), node("path", { d: arc(b, a), class: "green" }), ticks, this.notch, this.mark, this.needle);
    this.root.append(this.svg, this.label);
    host.append(this.root);
  }

  private turn(e: SVGElement, deg: number) {
    const on = Number.isFinite(deg);
    e.setAttribute("visibility", on ? "visible" : "hidden");
    if (on) e.setAttribute("transform", `rotate(${(-Math.max(DIAL.foot - 4, Math.min(DIAL.top + 14, deg))).toFixed(2)})`);
  }

  update(s: DialState) {
    if (this.root.hidden === s.show) this.root.hidden = !s.show;
    if (!s.show) return;
    const key = `${s.way.toFixed(1)}|${s.let.toFixed(1)}|${s.last.toFixed(1)}|${s.text}`;
    if (key === this.shown) return;
    this.shown = key;
    const done = Number.isFinite(s.let), now = done ? s.let : s.way, [a, b] = DIAL.green;
    this.root.className = `f-swing${now <= b && now >= a ? " in" : ""}${done ? " done" : ""}`;
    this.turn(this.needle, done ? NaN : s.way);
    this.turn(this.mark, s.let);
    this.turn(this.notch, s.last);
    if (this.label.textContent !== s.text) this.label.textContent = s.text;
  }
}
