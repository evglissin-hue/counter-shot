// A burin for the small pictures of the page: castles, hills, water, weather,
// cut in lines on bare paper as a printer's shop would have had them cut. A
// drawing is made back to front: each thing first lays bare paper over what
// stands behind it, then its colour if it is ever to have one, then its lines.
// Shade is always ruled on the right, away from the light. Everything comes out
// as SVG paths in a few kinds of mark (march.css, "The engravings"). Pure, and
// the same drawing every time for the same seed, so it is tested in Node.

export type Pt = readonly [number, number];

/**
 * Kinds of mark: a hair, a line and a heavy line; solid black; bare paper; the lord's cloth; and the colourist's
 * washes, laid on when a castle is taken ("w" and what is coloured).
 */
export type Mark = "a" | "b" | "c" | "k" | "p" | "f" | "w sky" | "w stone" | "w land" | "w water" | "w roof" | "w fire" | "w snow";

const n = (v: number): string => String(Math.round(v * 10) / 10);
const at = (p: Pt): string => `${n(p[0])} ${n(p[1])}`;

export class Burin {
  private out: string[] = [];
  private kind: Mark | "" = "";
  private d = "";

  constructor(private seed: number) {}

  /** The next number of the run, from a to b. */
  r(a = 0, b = 1): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return a + (b - a) * (((t ^ (t >>> 14)) >>> 0) / 4294967296);
  }

  /** Marks of one kind in a row become one path. */
  mark(kind: Mark, d: string): this {
    if (kind !== this.kind) this.flush();
    this.kind = kind;
    this.d += d;
    return this;
  }

  private flush() {
    if (this.d) this.out.push(`<path class="${this.kind}" d="${this.d}"/>`);
    this.d = "";
  }

  /** The drawing so far, as the inside of an <svg>. */
  done(): string {
    this.flush();
    this.kind = "";
    return this.out.join("");
  }

  /** A line through points, never quite straight. */
  line(kind: Mark, pts: Pt[], closed = false, loose = 0.3): this {
    let d = `M${at(pts[0])}`;
    const all = closed ? [...pts, pts[0]] : pts;
    for (let k = 1; k < all.length; k++) {
      const [a, b] = [all[k - 1], all[k]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 7 || !loose) d += `L${at(b)}`;
      else {
        const o = this.r(-loose, loose), t = this.r(0.35, 0.65);
        d += `Q${at([a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / l) * o, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / l) * o])} ${at(b)}`;
      }
    }
    return this.mark(kind, closed ? `${d}z` : d);
  }

  /** A flat shape: bare paper to hide what is behind it, a wash over that, solid black, or cloth. */
  fill(kind: Mark, pts: Pt[]): this {
    return this.mark(kind, `M${pts.map(at).join("L")}z`);
  }

  /** A pool of colour, its edge never quite round. */
  blot(kind: Mark, x: number, y: number, rx: number, ry: number): this {
    const p = Array.from({ length: 14 }, (_, k): Pt => [x + Math.cos((k / 14) * Math.PI * 2) * rx * this.r(0.82, 1.1), y + Math.sin((k / 14) * Math.PI * 2) * ry * this.r(0.82, 1.12)]);
    const mid = (k: number): Pt => [(p[k % 14][0] + p[(k + 1) % 14][0]) / 2, (p[k % 14][1] + p[(k + 1) % 14][1]) / 2];
    return this.mark(kind, `M${at(mid(13))}${p.map((q, k) => `Q${at(q)} ${at(mid(k))}`).join("")}z`);
  }

  /** Lines ruled across a shape at an angle (degrees; 0 level), `gap` apart. They begin at its shaded end and run out before the light: `lit` is the share left bare. */
  hatch(kind: Mark, shape: Pt[], angle: number, gap: number, lit = 0, ragged = 0.14): this {
    const a = (angle * Math.PI) / 180, ux = Math.cos(a), uy = Math.sin(a);
    const across = shape.map(([x, y]) => y * ux - x * uy);
    let d = "";
    for (let v = Math.min(...across) + gap * this.r(0.3, 0.8); v < Math.max(...across); v += gap * this.r(0.88, 1.12)) {
      const cuts: number[] = [];
      for (let k = 0; k < shape.length; k++) {
        const p = shape[k], q = shape[(k + 1) % shape.length], vp = across[k], vq = across[(k + 1) % shape.length];
        if (vp <= v === vq <= v) continue;
        const t = (v - vp) / (vq - vp);
        cuts.push((p[0] + (q[0] - p[0]) * t) * ux + (p[1] + (q[1] - p[1]) * t) * uy);
      }
      cuts.sort((x, y) => x - y);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const w = cuts[k + 1] - cuts[k], from = cuts[k] + w * Math.max(0, lit + (lit > 0 ? this.r(-ragged, ragged) : 0)), to = cuts[k + 1];
        if (to - from < 0.7) continue;
        d += `M${at([from * ux - v * uy, from * uy + v * ux])}L${at([to * ux - v * uy, to * uy + v * ux])}`;
      }
    }
    return d ? this.mark(kind, d) : this;
  }

  /** A row of merlons from a to b, standing on the line between them, as points (left to right). */
  private teeth(a: Pt, b: Pt, h: number, w: number): Pt[] {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(2, Math.round((l / w + 1) / 2)), step = 1 / (m * 2 - 1);
    const on = (t: number, up: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - up];
    const out: Pt[] = [];
    for (let k = 0; k < m; k++) {
      const s = k * 2 * step;
      out.push(on(s, 0), on(s, h), on(s + step, h), on(s + step, 0));
    }
    return out;
  }

  /** A few joints of the masonry on a lit face. */
  joints(x: number, y: number, w: number, h: number, count: number): this {
    let d = "";
    for (let k = 0; k < count; k++) {
      const a = x + this.r(0.06, 0.8) * w, b = y + this.r(0.05, 0.95) * h, l = this.r(1.6, 3.6);
      d += `M${n(a)} ${n(b)}h${n(Math.min(l, x + w - a - 0.6))}${this.r() < 0.5 ? `v${n(this.r(1.1, 1.9))}` : ""}`;
    }
    return this.mark("a", d);
  }

  /** A round tower standing on y, its battlements on a ring of corbels; `broken` leaves it a stump. */
  drum(x: number, y: number, w: number, h: number, o: { gap?: number; lit?: number; windows?: number; broken?: boolean; bare?: boolean } = {}): this {
    const { gap = 1.7, lit = 0.42, windows = 1, broken = false } = o, e = w * 0.09, top = y - h, out = broken ? 0 : w * 0.1;
    const crown: Pt[] = broken
      ? [[x, top + h * 0.12], [x + w * 0.2, top + h * 0.04], [x + w * 0.34, top + h * 0.2], [x + w * 0.52, top + h * 0.13], [x + w * 0.7, top + h * 0.34], [x + w * 0.86, top + h * 0.3], [x + w, top + h * 0.46]]
      : this.teeth([x - out, top + w * 0.3], [x + w + out, top + w * 0.3], w * 0.3, w * 0.19);
    const under: Pt[] = broken ? [] : [[x + w + out, top + w * 0.5], [x + w, top + w * 0.62]], left: Pt[] = broken ? [] : [[x, top + w * 0.62], [x - out, top + w * 0.5]];
    const body: Pt[] = [...crown, ...under, [x + w, y], [x + w * 0.5, y + e], [x, y], ...left];
    this.fill("p", body).fill("w stone", body);
    const from = broken ? top + h * 0.2 : top + w * 0.72;
    let d = "", d2 = "";
    for (let v = from; v < y - 0.4; v += gap * this.r(0.9, 1.1)) {
      const s = Math.max(0.04, lit + this.r(-0.1, 0.12)), c = e * Math.sqrt(Math.max(0, 1 - (2 * s - 1) ** 2));
      // (A broken top falls away to the right: nothing is ruled above it.)
      if (broken && v < top + h * (0.14 + 0.34 * s)) continue;
      const end = broken ? Math.min(1, Math.max(s + 0.1, (v - top) / h / 0.46)) : 1;
      d += `M${n(x + w * s)} ${n(v + c)}Q${n(x + w * (0.55 + 0.45 * end))} ${n(v + e * 0.85)} ${n(x + w * end)} ${n(v)}`;
      if (end === 1) d2 += `M${n(x + w * this.r(0.72, 0.8))} ${n(v + gap * 0.5 + e * 0.8)}L${n(x + w)} ${n(v + gap * 0.5)}`;
    }
    this.mark("b", d).mark("a", d2);
    this.joints(x + w * 0.06, from, w * Math.max(0.1, lit - 0.1), y - from, Math.round(h / 7));
    if (!broken) {
      this.hatch("a", [[x + w * 0.5, top + w * 0.32], [x + w + out, top + w * 0.32], [x + w + out, top + w * 0.5], [x + w * 0.5, top + w * 0.5]], 90, 1.1);
      this.line("b", [[x - out, top + w * 0.5], [x + w + out, top + w * 0.5]], false, 0.15).line("a", [[x, top + w * 0.62], [x + w, top + w * 0.62]], false, 0.15);
    }
    for (let k = 0; k < windows; k++) {
      const v = from + (y - from) * ((k + 0.7) / (windows + 0.6)), c = x + w * (k % 2 ? 0.3 : 0.4);
      this.mark("k", `M${n(c)} ${n(v)}v${n(-w * 0.2)}q${n(w * 0.05)} ${n(-w * 0.09)} ${n(w * 0.1)} 0v${n(w * 0.2)}z`);
    }
    return this.line("c", [...left.slice().reverse().slice(0, 1), ...crown, ...under], false, 0.2).line("c", [[x, top + (broken ? h * 0.12 : w * 0.62)], [x, y]]).line("c", [[x + w, broken ? top + h * 0.46 : top + w * 0.62], [x + w, y]]);
  }

  /** A square keep standing on y, its shaded side turned a little to us (`side` wide, its foot rising by `rise`). */
  keep(x: number, y: number, w: number, h: number, side: number, o: { rise?: number; gap?: number; windows?: number; low?: boolean } = {}): this {
    const { rise = side * 0.32, gap = 1.7, windows = 2, low = false } = o, top = y - h, m = Math.min(4.6, w * 0.16), out = low ? 0 : m * 0.45, sx = x + w + side;
    const front = this.teeth([x - out, top + m], [x + w + out, top + m], m, m), flank = this.teeth([x + w + out, top + m], [sx + out * 0.4, top + m - rise], m, m * 0.72);
    const face: Pt[] = [...front, [x + w + out, top + m * 1.7], [x + w, top + m * 2.3], [x + w, y], [x, y], [x, top + m * 2.3], [x - out, top + m * 1.7]];
    const back: Pt[] = [...flank, [sx + out * 0.4, top + m * 1.7 - rise], [sx, top + m * 2.3 - rise], [sx, y - rise], [x + w, y], [x + w, top + m * 2.3], [x + w + out, top + m * 1.7]];
    this.fill("p", back).fill("p", face).fill("w stone", back).fill("w stone", face);
    const wall: Pt[] = [[x + w, top + m * 2.3], [sx, top + m * 2.3 - rise], [sx, y - rise], [x + w, y]];
    const lean = (Math.atan2(-rise, side) * 180) / Math.PI;
    this.hatch("b", wall, lean, gap).hatch("a", wall, 62, gap * 1.5, 0.3);
    this.hatch("b", [[x + w * 0.62, top + m * 2.4], [x + w, top + m * 2.4], [x + w, y], [x + w * 0.62, y]], 0, gap * 1.3, 0.5, 0.3);
    this.joints(x, top + m * 2.6, w * 0.8, h - m * 3, Math.round((w * h) / 90));
    this.line("b", [[x - out, top + m * 1.7], [x + w + out, top + m * 1.7], [sx + out * 0.4, top + m * 1.7 - rise]], false, 0.15).line("a", [[x, top + m * 2.3], [x + w, top + m * 2.3], [sx, top + m * 2.3 - rise]], false, 0.15);
    for (let k = 0; k < windows; k++) {
      const v = top + m * 3 + (h - m * 4) * ((k + 0.55) / windows), c = x + w * (k % 2 ? 0.58 : 0.24), s = Math.min(2.2, w * 0.09);
      this.mark("k", `M${n(c)} ${n(v)}v${n(-s * 1.9)}q${n(s / 2)} ${n(-s * 0.7)} ${n(s)} 0v${n(s * 1.9)}z`);
    }
    return this.line("c", [[x, y], [x, top + m * 2.3], [x - out, top + m * 1.7], ...front, ...flank, [sx + out * 0.4, top + m * 1.7 - rise], [sx, top + m * 2.3 - rise], [sx, y - rise]], false, 0.2).line("c", [[x + w, y], [x + w, top + m * 2.3]]);
  }

  /** A curtain wall between two feet, h high, with its merlons. `shade`: it is turned from the light. */
  wall(a: Pt, b: Pt, h: number, o: { shade?: boolean; gap?: number; tooth?: number } = {}): this {
    const { shade = false, gap = 1.8, tooth = 2.6 } = o, crown = this.teeth([a[0], a[1] - h + tooth], [b[0], b[1] - h + tooth], tooth, tooth);
    const face: Pt[] = [...crown, b, a];
    this.fill("p", face).fill("w stone", face);
    const lean = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI, low: Pt[] = [[a[0], a[1] - h + tooth * 1.5], [b[0], b[1] - h + tooth * 1.5], b, a];
    if (shade) this.hatch("b", low, lean, gap);
    else this.joints(a[0], Math.min(a[1], b[1]) - h + tooth * 1.8, b[0] - a[0], h - tooth * 2, Math.round((h * Math.abs(b[0] - a[0])) / 45)).hatch("a", [[a[0], a[1] - h + tooth], [b[0], b[1] - h + tooth], [b[0], b[1] - h + tooth * 2], [a[0], a[1] - h + tooth * 2]], lean, 0.9);
    return this.line("c", crown, false, 0.15);
  }

  /** An archway with nothing but dark behind it. */
  arch(x: number, y: number, w: number, h: number, bars = false): this {
    const d = `M${n(x)} ${n(y)}v${n(-(h - w / 2))}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0v${n(h - w / 2)}z`;
    this.mark(bars ? "p" : "k", d);
    if (bars) {
      let g = "";
      for (let k = 1; k < 5; k++) g += `M${n(x + (w * k) / 5)} ${n(y - h + (k === 1 || k === 4 ? w * 0.2 : w * 0.05))}V${n(y - h * 0.32)}`;
      for (let v = y - h * 0.8; v < y - h * 0.36; v += h * 0.16) g += `M${n(x)} ${n(v)}h${n(w)}`;
      this.fill("k", [[x, y], [x, y - h * 0.3], [x + w, y - h * 0.3], [x + w, y]]).mark("b", g);
    }
    return this.mark("c", d);
  }

  /** A swallow-tailed flag in the lord's own colour. */
  flag(x: number, y: number, h: number, l = 11): this {
    const t = y - h, w = l * 0.42, d = `M${n(x + 0.4)} ${n(t)}q${n(l * 0.3)} ${n(-w * 0.35)} ${n(l * 0.55)} ${n(w * 0.05)}t${n(l * 0.45)} ${n(-w * 0.1)}l${n(-l * 0.22)} ${n(w * 0.55)} ${n(l * 0.2)} ${n(w * 0.5)}q${n(-l * 0.25)} ${n(w * 0.25)} ${n(-l * 0.5)} ${n(0)}t${n(-l * 0.48)} ${n(w * 0.05)}z`;
    return this.mark("p", d).mark("f", d).line("b", [[x, y], [x, t - 1.6]], false, 0).mark("b", d);
  }

  /** The ground a thing stands on: short level strokes that run out to either side. */
  ground(x0: number, x1: number, y: number, rows = 3, gap = 2.1): this {
    let d = "";
    for (let k = 0; k < rows; k++) {
      const v = y + k * gap, inset = (x1 - x0) * 0.08 * k;
      for (let x = x0 + inset + this.r(0, 5); x < x1 - inset; ) {
        const l = this.r(3, 15) * (1 - (k / rows) * 0.4), e = Math.min(x + l, x1 - inset + 2);
        d += `M${n(x)} ${n(v + this.r(-0.35, 0.35))}L${n(e)} ${n(v + this.r(-0.35, 0.35))}`;
        x = e + this.r(1.5, 6 + k * 4);
      }
    }
    return this.mark("b", d);
  }

  /** A tuft or two of grass. */
  tuft(x: number, y: number, s = 1): this {
    let d = "";
    for (const k of [-1.6, -0.7, 0.2, 1.1, 1.9]) d += `M${n(x + k * s)} ${n(y)}q${n(k * 0.3 * s)} ${n(-1.6 * s)} ${n(k * 0.9 * s)} ${n(-this.r(2, 3.4) * s)}`;
    return this.mark("b", d);
  }

  /** A hill as map makers drew them: a hump, and short strokes down its shaded side. */
  hill(x: number, y: number, w: number, h: number): this {
    const a = x - w / 2, b = x + w / 2, c = x - w * 0.06, lie = (t: number): Pt => {
      // A curve from foot to foot over the top.
      const u = 1 - t;
      return [u * u * u * a + 3 * u * u * t * (a + w * 0.2) + 3 * u * t * t * (c + w * 0.3) + t * t * t * b, y - 3 * u * u * t * h * 1.28 - 3 * u * t * t * h * 1.36];
    };
    const top: Pt[] = Array.from({ length: 13 }, (_, k) => lie(k / 12));
    this.fill("p", top).fill("w land", top);
    let d = "";
    for (let t = 0.46; t < 0.96; t += 3.1 / w) {
      const p = lie(t), l = (y - p[1]) * this.r(0.42, 0.72), s = (t - 0.4) * w * 0.12;
      d += `M${n(p[0] + 0.2)} ${n(p[1] + 0.8)}q${n(s * 0.3)} ${n(l * 0.45)} ${n(s)} ${n(l)}`;
    }
    return this.mark("a", d).mark("b", `M${at(top[0])}C${at([a + w * 0.2, y - h * 1.28])} ${at([c + w * 0.3, y - h * 1.36])} ${at(top[12])}`);
  }

  /** A fir. */
  fir(x: number, y: number, h: number): this {
    const w = h * 0.34, tiers = h > 10 ? 4 : 3;
    const side: Pt[] = [[x, y - h]];
    for (let k = 1; k <= tiers; k++) {
      const t = k / tiers, v = y - h * (1 - t * 0.88);
      side.push([x + w * t * 0.98, v], [x + w * t * 0.52, v - h * 0.035]);
    }
    side.pop();
    const all: Pt[] = [...side, ...side.slice(1).reverse().map(([a, b]): Pt => [2 * x - a, b])];
    this.fill("p", all).fill("w land", all);
    this.hatch("a", [[x + w * 0.02, y - h * 0.94], ...side.slice(1), [x + w * 0.05, y - h * 0.12]], 14, Math.max(1, h * 0.075), 0.02);
    return this.line("b", all, true, 0).mark("b", `M${n(x)} ${n(y - h * 0.12)}V${n(y)}`);
  }

  /** A round-headed tree: a cloud of leaves, dark beneath on the right. */
  oak(x: number, y: number, h: number): this {
    const r = h * 0.36, cy = y - h * 0.62, lobes = 8;
    let d = "";
    const rim: Pt[] = [];
    for (let k = 0; k <= lobes; k++) {
      const a = (k / lobes) * Math.PI * 2 + 0.3, q = r * (k % 2 ? 0.92 : 1.04);
      rim.push([x + Math.cos(a) * q * 1.08, cy + Math.sin(a) * q * 0.9]);
    }
    d = `M${at(rim[0])}`;
    for (let k = 1; k <= lobes; k++) d += `A${n(r * 0.44)} ${n(r * 0.42)} 0 0 1 ${at(rim[k])}`;
    this.mark("p", `${d}z`).mark("w land", `${d}z`);
    let s = "";
    for (let k = 0; k < Math.round(h * 0.9); k++) {
      const a = this.r(-0.5, 1.9), q = r * Math.sqrt(this.r(0.12, 0.86)), c = r * 0.16;
      s += `M${n(x + Math.cos(a) * q - c)} ${n(cy + Math.sin(a) * q * 0.86)}q${n(c)} ${n(c * 1.1)} ${n(c * 2)} 0`;
    }
    return this.mark("b", `M${n(x - h * 0.03)} ${n(cy + r * 0.86)}L${n(x - h * 0.045)} ${n(y)}M${n(x + h * 0.04)} ${n(cy + r * 0.86)}L${n(x + h * 0.055)} ${n(y)}`).mark("a", s).mark("b", `${d}z`);
  }

  /** A heap of smoke rolling to the right of (x, y): curls, each over the last. */
  smoke(x: number, y: number, r: number, puffs: Array<[number, number, number]>, wash: Mark = "w snow"): this {
    for (const [dx, dy, s] of puffs) {
      const cx = x + dx * r, cy = y + dy * r, q = r * s, k = 7;
      let d = "";
      for (let j = 0; j <= k; j++) {
        const a = -2.7 + (j / k) * Math.PI * 1.92, p: Pt = [cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.92];
        d += j ? `A${n(q * 0.5)} ${n(q * 0.48)} 0 0 1 ${at(p)}` : `M${at(p)}`;
      }
      this.mark("p", `${d}z`).mark(wash, `${d}z`).mark("b", d);
      let s2 = "";
      for (let j = 0; j < 3; j++) s2 += `M${n(cx + q * (0.5 - j * 0.16))} ${n(cy - q * (0.1 - j * 0.22))}q${n(q * 0.1)} ${n(q * 0.34)} ${n(-q * 0.3)} ${n(q * 0.44)}`;
      this.mark("a", s2);
    }
    return this;
  }

  /** A stone or a shot: a ball with its shade cut round it. */
  ball(x: number, y: number, r: number, black = false): this {
    const o = `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0z`;
    if (black) return this.mark("k", o).mark("p", `M${n(x - r * 0.55)} ${n(y - r * 0.4)}q${n(r * 0.2)} ${n(-r * 0.3)} ${n(r * 0.5)} ${n(-r * 0.2)}q${n(-r * 0.3)} ${n(r * 0.1)} ${n(-r * 0.5)} ${n(r * 0.2)}z`);
    this.mark("p", o).mark("w stone", o);
    let d = "";
    const m = Math.max(3, Math.round(r / 0.95));
    for (let k = 1; k <= m; k++) {
      const q = r * (1 - k * (0.72 / m)), a = 0.9 - k * 0.09, b = 1.05 - k * 0.12;
      d += `M${n(x + Math.cos(-a * 0.7) * q)} ${n(y + Math.sin(-a * 0.7) * q)}A${n(q)} ${n(q)} 0 0 1 ${n(x + Math.cos(b + 1.1) * q)} ${n(y + Math.sin(b + 1.1) * q)}`;
    }
    return this.mark("a", d).mark("b", o);
  }

  /** Still water: level lines, closer together towards the near bank. */
  water(shape: Pt[], gap = 2): this {
    this.fill("p", shape).fill("w water", shape);
    const ys = shape.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let d = "";
    for (let v = y0 + gap * 0.6; v < y1; v += gap * this.r(0.85, 1.15)) {
      const xs: number[] = [];
      for (let k = 0; k < shape.length; k++) {
        const p = shape[k], q = shape[(k + 1) % shape.length];
        if (p[1] <= v === q[1] <= v) continue;
        xs.push(p[0] + ((q[0] - p[0]) * (v - p[1])) / (q[1] - p[1]));
      }
      xs.sort((a, b) => a - b);
      for (let j = 0; j + 1 < xs.length; j += 2)
        for (let x = xs[j] + this.r(0, 4); x < xs[j + 1]; ) {
          const e = Math.min(xs[j + 1], x + this.r(5, 16));
          d += `M${n(x)} ${n(v)}q${n((e - x) / 2)} ${n(this.r(-0.7, 0.7))} ${n(e - x)} 0`;
          x = e + this.r(1, 5);
        }
    }
    return this.mark("a", d);
  }

  // --- the weather ------------------------------------------------------------------------------

  /** The sun, whole or half behind the land (`half`), with long and short rays. */
  sun(x: number, y: number, r: number, half = false): this {
    const a0 = half ? Math.PI : 0, a1 = half ? Math.PI * 2 : Math.PI * 2, m = half ? 13 : 20;
    const disc = half ? `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 0 1 ${n(r * 2)} 0z` : `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0z`;
    let d = "";
    for (let k = 0; k <= (half ? m - 1 : m - 1); k++) {
      const a = a0 + ((a1 - a0) * k) / (half ? m - 1 : m), long = k % 2 === 0, p = r * 1.35, q = r * (long ? 2.5 : 1.85);
      d += `M${n(x + Math.cos(a) * p)} ${n(y + Math.sin(a) * p)}L${n(x + Math.cos(a) * q)} ${n(y + Math.sin(a) * q)}`;
    }
    return this.mark("p", disc).mark("w fire", disc).mark("a", d).mark("b", disc);
  }

  /** A night sky: ruled across, with the moon left bare in it. */
  night(x: number, y: number, r: number, box: [number, number, number, number], gap = 1.9): this {
    const [x0, y0, x1, y1] = box, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
    this.blot("w sky", cx, cy, rx, ry);
    let d = "";
    for (let v = y0; v < y1; v += gap * this.r(0.92, 1.08)) {
      const q = 1 - ((v - cy) / ry) ** 2;
      if (q <= 0) continue;
      const w = rx * Math.sqrt(q), a = cx - w * this.r(0.86, 1.02), b = cx + w * this.r(0.86, 1.02);
      const m = (r + 1.6) ** 2 - (v - y) ** 2;
      if (m <= 0) {
        d += `M${n(a)} ${n(v)}H${n(b)}`;
        continue;
      }
      const s = Math.sqrt(m) * this.r(1, 1.12);
      if (x - s > a) d += `M${n(a)} ${n(v)}H${n(x - s)}`;
      if (x + s < b) d += `M${n(x + s)} ${n(v)}H${n(b)}`;
    }
    const moon = `M${n(x - r * 0.2)} ${n(y - r)}a${n(r)} ${n(r)} 0 1 1 ${n(-r * 0.2)} ${n(r * 1.98)}a${n(r * 0.86)} ${n(r * 0.98)} 0 0 0 ${n(r * 0.2)} ${n(-r * 1.98)}z`;
    return this.mark("a", d).mark("p", moon).mark("b", moon);
  }

  /** A low heap of cloud with a flat foot, ruled beneath. */
  cloud(x: number, y: number, w: number, dark = false): this {
    const h = w * 0.3;
    const d = `M${n(x)} ${n(y)}c${n(-w * 0.07)} ${n(-h * 0.5)} ${n(w * 0.07)} ${n(-h * 0.75)} ${n(w * 0.17)} ${n(-h * 0.6)}c${n(w * 0.03)} ${n(-h * 0.7)} ${n(w * 0.26)} ${n(-h * 0.8)} ${n(w * 0.33)} ${n(-h * 0.2)}c${n(w * 0.08)} ${n(-h * 0.45)} ${n(w * 0.27)} ${n(-h * 0.3)} ${n(w * 0.26)} ${n(h * 0.2)}c${n(w * 0.14)} ${n(-h * 0.1)} ${n(w * 0.2)} ${n(h * 0.3)} ${n(w * 0.2)} ${n(h * 0.6)}`;
    this.mark("p", `${d}z`).mark(dark ? "w sky" : "w snow", `${d}z`);
    let s = "";
    for (let k = 0; k < (dark ? 6 : 3); k++) s += `M${n(x + w * this.r(0.02, 0.2) + k)} ${n(y - 0.4 - k * 1.5)}H${n(x + w * this.r(0.62, 0.9) - k)}`;
    return this.mark("a", s).mark("b", d);
  }

  /** Rain on the wind, over a box. */
  rain(x0: number, y0: number, x1: number, y1: number, count: number): this {
    let d = "";
    for (let k = 0; k < count; k++) {
      const x = this.r(x0, x1), y = this.r(y0, y1), l = this.r(4, 9);
      d += `M${n(x)} ${n(y)}l${n(-l * 0.42)} ${n(l)}`;
    }
    return this.mark("a", d);
  }

  /** Snow in the air. */
  flakes(x0: number, y0: number, x1: number, y1: number, count: number): this {
    let d = "";
    for (let k = 0; k < count; k++) {
      const x = this.r(x0, x1), y = this.r(y0, y1), s = this.r(0.5, 1.05);
      d += `M${n(x - s)} ${n(y)}h${n(s * 2)}M${n(x)} ${n(y - s)}v${n(s * 2)}`;
    }
    return this.mark("a", d);
  }

  /** Crows, far off. */
  birds(...at_: Array<[number, number, number]>): this {
    return this.mark("b", at_.map(([x, y, s]) => `M${n(x - s)} ${n(y - s * 0.35)}q${n(s * 0.5)} ${n(-s * 0.5)} ${n(s)} ${n(s * 0.35)}q${n(s * 0.5)} ${n(-s * 0.85)} ${n(s)} ${n(-s * 0.3)}`).join(""));
  }
}
