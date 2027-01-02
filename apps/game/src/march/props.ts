// What stands in more than one of the engravings (vignettes.ts, castleCuts.ts):
// walls of rough stones laid dry, walls of tree trunks, and the people who live
// behind such walls, some of whom are rather large.

import type { Burin, Pt } from "./engrave";

const n = (v: number) => String(Math.round(v * 10) / 10);

/** A rough stone wall or tower: great blocks laid dry, no two alike, on an outline. */
export function boulders(b: Burin, shape: readonly Pt[], courses: number): void {
  const ys = shape.map((p) => p[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), h = (y1 - y0) / courses;
  /** From where to where the outline goes at a height. */
  const span = (y: number): Pt => {
    const xs = shape.flatMap((p, k) => {
      const q = shape[(k + 1) % shape.length];
      return (p[1] <= y) === (q[1] <= y) ? [] : [p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1])];
    });
    return [Math.min(...xs), Math.max(...xs)];
  };
  b.fill("p", shape).fill("w rock", shape);
  for (let k = 0; k < courses; k++) {
    const y = y1 - k * h, [l, r] = span(Math.min(y - h * 0.5, y1 - 0.5));
    if (k) b.line("b", [[l + 0.6, y + b.r(-0.5, 0.5)], [(l + r) / 2, y + b.r(-0.7, 0.7)], [r - 0.6, y + b.r(-0.5, 0.5)]], false, 0.3);
    for (let x = l + b.r(3, 7); x < r - 3; x += b.r(6, 10)) b.line("b", [[x, y - 0.4], [x + b.r(-0.8, 0.8), Math.max(y - h, y0 + 2.5) + 0.5]], false, 0.4);
  }
  const lit = (y: number): number => span(y)[0] + (span(y)[1] - span(y)[0]) * 0.62;
  b.hatch("a", [[lit(y0 + 3), y0 + 3], [span(y0 + 3)[1], y0 + 3], [span(y1 - 0.5)[1], y1], [lit(y1 - 0.5), y1]], 64, 1.5, 0.2, 0.3).line("c", shape, true, 0.5);
}

/** A tower of boards on y, w wide and h high, with a wider storey under its roof. */
export function boarded(b: Burin, x: number, y: number, w: number, h: number): void {
  const boards = (x0: number, foot: number, wide: number, high: number, count: number) => {
    const s: Pt[] = [[x0, foot], [x0, foot - high], [x0 + wide, foot - high], [x0 + wide, foot]];
    b.fill("p", s).fill("w roof", s);
    for (let k = 1; k < count; k++) b.line("b", [[x0 + (wide * k) / count, foot], [x0 + (wide * k) / count, foot - high]], false, 0.2);
    b.hatch("a", [[x0 + wide * 0.6, foot - high], [x0 + wide, foot - high], [x0 + wide, foot], [x0 + wide * 0.6, foot]], 0, 1.7, 0.3).line("c", s, true, 0.2);
  };
  const top = h * 0.2, out = w * 0.17, eave = y - h - top, roof: Pt[] = [[x - out * 1.8, eave + 1], [x + w * 0.12, eave - h * 0.3], [x + w * 0.9, eave - h * 0.3], [x + w + out * 1.8, eave + 1]];
  boards(x, y, w, h, 6);
  boards(x - out, y - h + 1, w + out * 2, top + 1, 8);
  b.fill("p", roof).fill("w roof", roof).hatch("b", roof, 76, 1.7, 0.25).line("c", roof, true);
  for (const t of [0.34, 0.58]) b.mark("k", `M${n(x + w * t)} ${n(y - h * 0.4)}v${n(-h * 0.16)}h${n(w * 0.12)}v${n(h * 0.16)}z`);
}

/** A tower of logs laid crosswise, w wide and h high on y, their ends showing at the corners and stakes round its head. */
export function crib(b: Burin, x: number, y: number, w: number, h: number): void {
  const body: Pt[] = [[x, y], [x, y - h], [x + w, y - h], [x + w, y]], count = Math.round(h / 3.1), step = h / count, r = step * 0.43;
  for (let k = 0; k < 5; k++) {
    const t = x + w * (k / 4), s: Pt[] = [[t - 1.3, y - h], [t - 1.3, y - h - 2.9], [t, y - h - b.r(4.6, 5.8)], [t + 1.3, y - h - 2.9], [t + 1.3, y - h]];
    b.fill("p", s).fill("w roof", s).line("b", s, true, 0.15);
  }
  b.fill("p", body).fill("w roof", body);
  for (let k = 1; k < count; k++) b.line("b", [[x, y - k * step], [x + w, y - k * step]], false, 0.25);
  b.hatch("a", [[x + w * 0.6, y - h], [x + w, y - h], [x + w, y], [x + w * 0.6, y]], 0, 1.05, 0.25).line("c", body, true, 0.2);
  // (Every other one lies the other way, and one sees the end of it.)
  for (let k = 0; k < count; k++) {
    for (const t of k % 2 ? [x + 0.4, x + w - 0.4] : []) {
      const end = `M${n(t - r)} ${n(y - (k + 0.5) * step)}a${n(r)} ${n(r)} 0 1 1 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 1 ${n(-r * 2)} 0z`;
      b.mark("p", end).mark("b", end);
    }
  }
}

/** A rope from a to b, hanging by `sag` in the middle. */
export function slung(b: Burin, from: Pt, to: Pt, sag: number): void {
  b.mark("b", `M${n(from[0])} ${n(from[1])}Q${n((from[0] + to[0]) / 2)} ${n((from[1] + to[1]) / 2 + sag * 2)} ${n(to[0])} ${n(to[1])}`);
}

/** Trunks side by side on y from x0 to x1, each cut to a point about h up; none where the gate is. */
export function palisade(b: Burin, x0: number, x1: number, y: number, h: number, gate: [number, number] = [0, 0]): void {
  const w = 4.2;
  for (let x = x0; x < x1; x += w) {
    if (x + w > gate[0] && x < gate[1]) continue;
    const t = y - h * b.r(0.94, 1.07), s: Pt[] = [[x, y], [x, t + 3], [x + w / 2, t], [x + w, t + 3], [x + w, y]];
    b.fill("p", s).fill("w roof", s).hatch("a", [[x + w * 0.57, t + 3], [x + w, t + 3], [x + w, y], [x + w * 0.57, y]], 90, 0.9, 0.1).line("c", s, true, 0.2);
  }
  // (The rail they are pegged to.)
  for (const [a, c] of gate[1] > gate[0] ? [[x0, gate[0]], [gate[1], x1]] : [[x0, x1]]) b.line("b", [[a, y - h * 0.62], [c, y - h * 0.62]]);
}

/** A rope under strain: two edges and the lay of the strands between them, as straight as it will go. */
export function hawser(b: Burin, p: Pt, q: Pt, w = 1.5): void {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l, at = (d: number, o: number): Pt => [p[0] + ux * d - uy * o * w, p[1] + uy * d + ux * o * w];
  b.fill("p", [at(0, -0.5), at(l, -0.5), at(l, 0.5), at(0, 0.5)]).line("b", [at(0, -0.5), at(l, -0.5)], false, 0).line("b", [at(0, 0.5), at(l, 0.5)], false, 0);
  for (let d = 0.8; d < l - 1.4; d += 1.9) b.line("a", [at(d, 0.5), at(d + 1.3, -0.5)], false, 0);
}

/**
 * A round tower on its way over to the left, standing on the corner of its foot at (x, y): w wide, h high, leaning by `a` (radians),
 * with the bite out of its foot that began it. Gives back where a place on it is: so far along its width, so far up it.
 */
export function leaning(b: Burin, x: number, y: number, w: number, h: number, a: number): (u: number, v: number) => Pt {
  const c = Math.cos(a), s = Math.sin(a), at = (u: number, v: number): Pt => [x + u * c - v * s, y - u * s - v * c], out = w * 0.1, neck = h - w * 0.62, rim = h - w * 0.5, deck = h - w * 0.3;
  const teeth: Pt[] = [], m = 4, step = (w + out * 2) / (m * 2 - 1);
  for (let k = 0; k < m; k++) teeth.push(at(-out + k * 2 * step, deck), at(-out + k * 2 * step, h), at(-out + (k * 2 + 1) * step, h), at(-out + (k * 2 + 1) * step, deck));
  const body: Pt[] = [...teeth, at(w + out, rim), at(w, neck), at(w, 0), at(0, 0), at(0, neck), at(-out, rim)];
  b.fill("p", body).fill("w stone", body);
  for (let v = 1.4; v < neck - 0.6; v += 1.7 * b.r(0.9, 1.1)) b.line("b", [at(w * b.r(0.44, 0.58), v - 0.5), at(w * 0.8, v - 0.7), at(w, v)], false, 0.1);
  b.hatch("a", [at(w * 0.52, deck), at(w + out, deck), at(w + out, rim), at(w * 0.52, rim)], 90 - (a * 180) / Math.PI, 1.1);
  for (let k = 0; k < 7; k++) {
    const u = w * b.r(0.06, 0.34), v = h * b.r(0.34, 0.74);
    b.line("a", [at(u, v), at(u + w * 0.13, v), at(u + w * 0.13, v - 1.5)], false, 0);
  }
  b.line("b", [at(-out, rim), at(w + out, rim)], false, 0.15).line("a", [at(0, neck), at(w, neck)], false, 0.15);
  b.fill("k", [at(w * 0.2, neck - 4.6), at(w * 0.2, neck - 8.6), at(w * 0.33, neck - 8.6), at(w * 0.33, neck - 4.6), at(w * 0.265, neck - 3.5)]);
  // The bite, and the crack that runs up from it.
  b.fill("k", [at(0, 0), at(0, h * 0.13), at(w * 0.1, h * 0.17), at(w * 0.18, h * 0.24), at(w * 0.34, h * 0.21), at(w * 0.44, h * 0.27), at(w * 0.58, h * 0.19), at(w * 0.7, h * 0.16), at(w * 0.74, h * 0.07), at(w * 0.82, 0)]);
  b.line("b", [at(w * 0.44, h * 0.27), at(w * 0.4, h * 0.36), at(w * 0.52, h * 0.43), at(w * 0.48, h * 0.52)], false, 0.2);
  b.line("c", [at(0, h * 0.13), at(0, neck), at(-out, rim), ...teeth, at(w + out, rim), at(w, neck), at(w, 0), at(w * 0.82, 0)], false, 0.15);
  return at;
}

/** A cow, all of a piece, looking to the right (`s`: units to the metre; she is two and a half of those long). */
export function cow(b: Burin, x: number, y: number, s: number): void {
  const p: Pt[] = [[0, 1.36], [0.7, 1.3], [1.7, 1.42], [1.98, 1.56], [2.02, 1.8], [2.12, 1.58], [2.5, 1.22], [2.4, 1.06], [2.08, 1.12], [1.88, 0.8], [1.8, 0], [1.62, 0], [1.56, 0.62], [0.52, 0.58], [0.44, 0], [0.26, 0], [0.2, 0.7], [0.03, 0.9], [-0.06, 0.42], [-0.13, 0.44], [-0.1, 1.2]];
  b.fill("k", p.map(([u, v]): Pt => [x + u * s, y - v * s]));
}

/** A great stone as it was found: a block with its corners off, turned by `turn` (radians), shaded on the right. */
export function rock(b: Burin, c: Pt, w: number, h: number, turn = 0): void {
  const p = Array.from({ length: 9 }, (_, k): Pt => {
    const a = (k / 9) * Math.PI * 2 + b.r(-0.16, 0.16), q = Math.pow(Math.abs(Math.cos(a)) ** 3.2 + Math.abs(Math.sin(a)) ** 3.2, -1 / 3.2) * b.r(0.92, 1.05), u = Math.cos(a) * q * (w / 2), v = Math.sin(a) * q * (h / 2);
    return [c[0] + u * Math.cos(turn) - v * Math.sin(turn), c[1] + u * Math.sin(turn) + v * Math.cos(turn)];
  });
  b.fill("p", p).fill("w rock", p).hatch("a", p, 14, 1.25, 0.56, 0.25).line("b", p, true, 0.35);
}

/** How a giant stands: his joints in metres from the ground between his feet, x to the right and y up. An arm: elbow and hand. A leg: knee and foot. The far one of each first. */
interface Stance {
  arms: readonly [readonly [Pt, Pt], readonly [Pt, Pt]];
  legs: readonly [readonly [Pt, Pt], readonly [Pt, Pt]];
  /** How far he leans (radians, to the right), and which way he looks (-1 to 1). */
  lean?: number;
  look?: number;
}

/**
 * A giant (render/giantModel.ts has the real ones): fifteen old stones, moss on his shoulders and a birch, ivy for a beard, two
 * small patient eyes, and a sash and apron of his lord's cloth. `s`: units to the metre; he is eight of those high.
 */
export function giant(b: Burin, x: number, y: number, s: number, o: Stance): void {
  const lean = o.lean ?? 0, look = o.look ?? 0;
  /** From his own metres to the plate; what is over his hips leans with him. */
  const at = ([u, v]: Pt): Pt => [x + u * s, y - v * s];
  const up = ([u, v]: Pt): Pt => at([u * Math.cos(lean) + (v - 3.8) * Math.sin(lean), 3.8 + (v - 3.8) * Math.cos(lean) - u * Math.sin(lean)]);
  const limb = (p: Pt, q: Pt, w: number) => rock(b, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], w * s, Math.hypot(q[0] - p[0], q[1] - p[1]) + w * s * 0.3, Math.atan2(p[0] - q[0], q[1] - p[1]));
  const leg = ([knee, foot]: readonly [Pt, Pt], hip: number) => {
    limb(at([hip, 3.7]), at(knee), 1.12);
    limb(at(knee), at([foot[0], foot[1] + 0.45]), 0.98);
    rock(b, at([foot[0] + 0.16, foot[1] + 0.28]), 1.45 * s, 0.62 * s);
  };
  const arm = ([elbow, hand]: readonly [Pt, Pt], side: number) => {
    limb(up([side * 1.72, 6.05]), up(elbow), 0.92);
    limb(up(elbow), up(hand), 1);
    rock(b, up(hand), 1 * s, 1.06 * s, 0.2);
  };
  const cloth = (p: readonly Pt[]) => b.fill("p", p).fill("f", p).line("b", p, true, 0.3);
  arm(o.arms[0], -1);
  leg(o.legs[0], -0.62);
  leg(o.legs[1], 0.62);
  rock(b, at([0, 3.95]), 2.1 * s, 1.1 * s, lean);
  cloth([up([-0.95, 4.4]), up([0.95, 4.4]), at([1.02, 2.9]), at([0.6, 2.35]), at([0.28, 2.65]), at([-0.1, 2.15]), at([-0.5, 2.6]), at([-0.98, 2.7])]);
  rock(b, up([0, 5.55]), 3.05 * s, 2.3 * s, lean);
  // (His back carries turf, and the birch came up in it by itself.)
  const root = up([-1.25, 6.7]), crown = up([-1.75, 8.6]);
  b.line("b", [root, crown], false, 0.3).tuft(root[0] - 1, root[1] + 0.8, 0.75).tuft(up([1.3, 6.65])[0], up([1.3, 6.65])[1] + 0.8, 0.7);
  for (const [t, d] of [[0.35, -1], [0.5, 1], [0.68, -1], [0.82, 1], [1, -0.4]]) {
    const p: Pt = [root[0] + (crown[0] - root[0]) * t, root[1] + (crown[1] - root[1]) * t], q: Pt = [p[0] + d * s * 0.42, p[1] - s * 0.34], r = s * 0.27, leaf = `M${n(q[0] - r)} ${n(q[1])}a${n(r)} ${n(r * 0.8)} 0 1 1 ${n(r * 2)} 0a${n(r)} ${n(r * 0.8)} 0 1 1 ${n(-r * 2)} 0z`;
    b.line("a", [p, q], false, 0.2).mark("p", leaf).mark("w land", leaf).mark("a", leaf);
  }
  cloth([up([-1.32, 6.5]), up([-0.72, 6.68]), up([1.3, 4.75]), up([0.9, 4.45])]);
  // His head, low between his shoulders: a heavy brow, a long nose, and eyes that have seen a good deal of weather.
  const face = (u: number, v: number): Pt => up([0.12 + look * 0.22 + u, 7.36 + v]);
  rock(b, face(0, 0), 1.44 * s, 1.72 * s, lean);
  const beard: Pt[] = [face(-0.7, -0.05), face(-0.5, -0.36), face(-0.12, -0.44), face(0.14, -0.4), face(0.5, -0.36), face(0.72, -0.05), face(0.6, -0.85), face(0.3, -1.25), face(0.1, -1.62), face(-0.16, -1.2), face(-0.52, -0.9)];
  b.fill("p", beard).fill("w land", beard).line("b", beard, true, 0.4);
  for (let k = 0; k < 8; k++) {
    const p = face(b.r(-0.42, 0.44), b.r(-1.05, -0.55));
    b.mark("a", `M${n(p[0])} ${n(p[1])}q${n(s * 0.1)} ${n(-s * 0.12)} ${n(s * 0.2)} ${n(s * 0.02)}q${n(-s * 0.06)} ${n(s * 0.12)} ${n(-s * 0.2)} ${n(-s * 0.02)}`);
  }
  const nose = look * 0.2, r = Math.max(0.6, s * 0.1);
  b.line("b", [face(nose - 0.02, 0.26), face(nose + look * 0.16 + 0.04, -0.22), face(nose - 0.12, -0.26)], false, 0);
  for (const k of [-1, 1]) {
    const e = face(nose + k * 0.33, 0.08);
    b.mark("k", `M${n(e[0] - r)} ${n(e[1])}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0z`).line("b", [face(nose + k * 0.14, 0.46), face(nose + k * 0.56, 0.26)], false, 0);
  }
  arm(o.arms[1], 1);
}

/** Standing about, his hands hanging. */
export const IDLE: Stance = { arms: [[[-2.1, 4.4], [-2.15, 2.75]], [[2.1, 4.4], [2.2, 2.75]]], legs: [[[-0.75, 2.1], [-0.8, 0]], [[0.75, 2.1], [0.85, 0]]] };
