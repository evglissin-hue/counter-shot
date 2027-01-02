// A small engraving for each siege: the one thing its castle is known for, in
// the light it is fought in, with its lord's flag over it. They stand on the
// map of the roads. A castle still to be taken is bare print; once it is taken
// the colourist has been at it (the "w" marks of engrave.ts, pages.css).

import type { MarchSiege } from "@keepfall/content";
import { Burin, type Mark, type Pt } from "./engrave";
import { boarded, boulders, cow, giant, hawser, IDLE, leaning, palisade, rock } from "./props";

/** Every engraving's own size: they stand on y = 80, and what flies is above. */
export const PLATE_W = 132, PLATE_H = 96;
const FOOT = 80;

/** The colour the air is washed with, by the light of the siege (render/moods.ts). */
const AIR: Record<string, string> = {
  dawn: "#e9a184",
  noon: "#7fb0d6",
  rain: "#7f90a2",
  harvest: "#e3ad4e",
  night: "#3d5292",
  dusk: "#dc6b43",
  winter: "#a9c6e0",
  gold: "#efbf72",
};

const n = (v: number) => String(Math.round(v * 10) / 10);
const round = (x: number, y: number, rx: number, ry = rx) => `M${n(x - rx)} ${n(y)}a${n(rx)} ${n(ry)} 0 1 0 ${n(rx * 2)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-rx * 2)} 0z`;

/** A house with its gable to the right: walls, a roof of thatch or snow. */
function house(b: Burin, x: number, y: number, w: number, h: number, side: number, o: { frame?: boolean; roof?: Mark; bare?: boolean } = {}) {
  const top = y - h, peak = h * 0.95, over = 1.8, mid = x + w + side / 2;
  const front: Pt[] = [[x, y], [x, top], [x + w, top], [x + w, y]], gable: Pt[] = [[x + w, y], [x + w, top], [mid, top - peak * 0.62], [x + w + side, top - 1], [x + w + side, y - 1.5]];
  const roof: Pt[] = [[x - over, top + 1.6], [x + side * 0.34, top - peak * 0.66], [mid + 0.6, top - peak * 0.66], [x + w + 0.4, top + 1.8]];
  b.fill("p", gable).fill("p", front).fill("w stone", front).fill("w stone", gable).hatch("b", gable, -4, 1.5);
  if (o.frame) {
    b.line("b", [[x, top + h * 0.52], [x + w, top + h * 0.52]]);
    for (const t of [0.2, 0.42, 0.64, 0.84]) b.line("b", [[x + w * t, top], [x + w * t, y]]);
    b.line("b", [[x, y], [x + w * 0.2, top + h * 0.52]]).line("b", [[x + w, y], [x + w * 0.84, top + h * 0.52]]);
  }
  b.fill("p", roof).fill(o.roof ?? "w roof", roof);
  if (!o.bare) b.hatch("a", roof, 78, 1.25, 0.24, 0.22).line("a", [[x - over + 0.6, top + 0.2], [x + w, top + 0.4]]);
  else b.hatch("a", roof, 80, 3.4, 0.72, 0.2);
  b.line("c", [[x, y], [x, top + 1.6]]).line("c", [[x + w, y], [x + w, top + 1.8]]).line("c", [[x + w + side, y - 1.5], [x + w + side, top - 1], [mid, top - peak * 0.62]]).line("c", roof, true);
}

/** A cask on its end, or lying with its head to us. */
function cask(b: Burin, x: number, y: number, s: number, lying = false) {
  if (lying) return void b.mark("p", round(x, y, s)).mark("w roof", round(x, y, s)).mark("b", round(x, y, s) + round(x, y, s * 0.74)).hatch("a", [[x + s * 0.1, y - s * 0.66], [x + s * 0.6, y - s * 0.4], [x + s * 0.7, y + s * 0.1], [x + s * 0.4, y + s * 0.56], [x, y + s * 0.7]], 90, 1);
  const w = s * 0.86, h = s * 2.2, d = `M${n(x - w * 0.8)} ${n(y)}q${n(-w * 0.4)} ${n(-h / 2)} 0 ${n(-h)}q${n(w * 0.8)} ${n(-w * 0.34)} ${n(w * 1.6)} 0q${n(w * 0.4)} ${n(h / 2)} 0 ${n(h)}q${n(-w * 0.8)} ${n(w * 0.34)} ${n(-w * 1.6)} 0z`;
  b.mark("p", d).mark("w roof", d).hatch("a", [[x + w * 0.1, y - h], [x + w * 0.9, y - h * 0.9], [x + w * 0.95, y - h * 0.1], [x + w * 0.1, y]], 90, 0.9);
  b.mark("b", `${d}M${n(x - w * 0.96)} ${n(y - h * 0.3)}q${n(w)} ${n(w * 0.36)} ${n(w * 1.92)} 0M${n(x - w * 0.96)} ${n(y - h * 0.7)}q${n(w)} ${n(w * 0.36)} ${n(w * 1.92)} 0`);
}

/** A cart's wheel. */
function wheel(b: Burin, x: number, y: number, r: number) {
  b.mark("p", round(x, y, r)).mark("w roof", round(x, y, r));
  let d = round(x, y, r) + round(x, y, r * 0.8) + round(x, y, r * 0.2);
  for (let k = 0; k < 8; k++) d += `M${n(x + Math.cos((k * Math.PI) / 4) * r * 0.2)} ${n(y + Math.sin((k * Math.PI) / 4) * r * 0.2)}L${n(x + Math.cos((k * Math.PI) / 4) * r * 0.8)} ${n(y + Math.sin((k * Math.PI) / 4) * r * 0.8)}`;
  b.mark("b", d);
}

/** A beam between two points, w thick, with its grain. */
function beam(b: Burin, p: Pt, q: Pt, w: number) {
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (-(q[1] - p[1]) / l) * (w / 2), ny = ((q[0] - p[0]) / l) * (w / 2);
  const s: Pt[] = [[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]];
  b.fill("p", s).fill("w roof", s).line("b", s, true, 0.15);
  if (w > 1.7) b.line("a", [[p[0] + nx * 0.2, p[1] + ny * 0.2], [q[0] + nx * 0.2, q[1] + ny * 0.2]], false, 0.2);
}

/** A tree with no leaves on it. */
function bareTree(b: Burin, x: number, y: number, h: number) {
  const limb = (x0: number, y0: number, a: number, l: number, k: number) => {
    const x1 = x0 + Math.cos(a) * l, y1 = y0 - Math.sin(a) * l;
    b.line(k > 2 ? "c" : k > 1 ? "b" : "a", [[x0, y0], [x1, y1]], false, 0.5);
    if (k > 0) for (const s of [-1, 1]) limb(x1, y1, a + s * b.r(0.28, 0.6), l * b.r(0.62, 0.78), k - 1);
  };
  limb(x, y, 1.62, h * 0.34, 4);
}

/** Tongues of flame along a line. */
function flames(b: Burin, x: number, y: number, w: number, h: number, count: number) {
  for (let k = 0; k < count; k++) {
    const c = x + (w * (k + 0.5)) / count, t = h * b.r(0.7, 1.1) * (k % 2 ? 0.75 : 1), s = (w / count) * 0.62;
    const d = `M${n(c - s)} ${n(y)}c${n(-s * 0.4)} ${n(-t * 0.4)} ${n(s * 0.9)} ${n(-t * 0.5)} ${n(s * 0.8)} ${n(-t)}c${n(s * 0.8)} ${n(t * 0.3)} ${n(s * 0.2)} ${n(t * 0.45)} ${n(s * 0.8)} ${n(t * 0.55)}c${n(s * 0.4)} ${n(t * 0.2)} ${n(s * 0.1)} ${n(t * 0.4)} ${n(-s * 0.1)} ${n(t * 0.45)}z`;
    b.mark("p", d).mark("w fire", d).mark("b", d).mark("a", `M${n(c)} ${n(y)}q${n(-s * 0.1)} ${n(-t * 0.25)} ${n(s * 0.3)} ${n(-t * 0.5)}`);
  }
}

/** The great engine: two frames, the long arm, the box of stones, and a stone in its sling. */
function trebuchet(b: Burin, x: number, y: number, s: number) {
  const p = (u: number, v: number): Pt => [x + u * s, y - v * s];
  beam(b, p(-22, 1), p(24, 1), 2.6 * s);
  beam(b, p(-13, 2), p(1, 31), 2 * s);
  beam(b, p(-1, 31), p(4, 2), 1.8 * s);
  // The arm, its box on the short end.
  beam(b, p(12, 24), p(-32, 51), 2.3 * s);
  const box: Pt[] = [p(7, 24), p(19, 23), p(20.5, 10), p(8, 11)];
  b.fill("p", box).fill("w roof", box).hatch("b", box, 88, 1.6 * s, 0.3).line("c", box, true).line("b", [p(7.6, 17), p(19.8, 16.4)]);
  b.mark("b", `M${n(x + 9 * s)} ${n(y - 24 * s)}L${n(x + 12 * s)} ${n(y - 26 * s)}L${n(x + 16 * s)} ${n(y - 24 * s)}`);
  beam(b, p(16, 2), p(1, 32), 2 * s);
  beam(b, p(-9, 11), p(11, 11), 1.5 * s);
  b.mark("k", round(x, y - 31 * s, 1.7 * s));
  // The sling, hanging, with a stone in it.
  b.line("b", [p(-32, 51), p(-35, 33)], false, 0.6).line("b", [p(-32, 51), p(-29, 32)], false, 0.6).ball(x - 32 * s, y - 29 * s, 4.4 * s);
}

/** A covered wagon with a lantern on its pole, going to the right behind its ox. */
function wagon(b: Burin, x: number, y: number, s: number) {
  const p = (u: number, v: number): Pt => [x + u * s, y - v * s], at = (u: number, v: number) => `${n(x + u * s)} ${n(y - v * s)}`;
  const hood = `M${at(-1, 10)}C${at(-2, 19)} ${at(1, 23)} ${at(6, 23)}L${at(23, 23)}C${at(28, 23)} ${at(31, 19)} ${at(30, 10)}z`;
  b.line("c", [p(29, 7), p(47, 7.6)], false, 0);
  b.mark("p", hood).mark("w snow", hood).hatch("a", [p(20, 22.4), p(28, 21), p(30, 11), p(20, 11)], 90, 1.5 * s, 0.1).mark("b", `M${at(8, 23)}Q${at(5.6, 17)} ${at(7, 10)}M${at(15, 23)}Q${at(13.6, 17)} ${at(14.6, 10)}M${at(22, 23)}Q${at(22, 17)} ${at(22.4, 10)}`).mark("c", hood);
  b.fill("p", [p(-2, 10.4), p(31, 10.4), p(30, 5), p(-1, 5)]).fill("w roof", [p(-2, 10.4), p(31, 10.4), p(30, 5), p(-1, 5)]).line("b", [p(-1.6, 7.8), p(30.6, 7.8)]).line("c", [p(-2, 10.4), p(31, 10.4), p(30, 5), p(-1, 5)], true, 0.1);
  wheel(b, x + 5 * s, y - 4.8 * s, 4.8 * s);
  wheel(b, x + 24 * s, y - 4.8 * s, 4.8 * s);
  // The ox, all of a piece against the light of it.
  b.mark("k", `M${at(40, 8.6)}q${n(1 * s)} ${n(-1.6 * s)} ${n(4 * s)} ${n(-1.4 * s)}l${n(8 * s)} ${n(-0.7 * s)}q${n(2.4 * s)} ${n(-0.8 * s)} ${n(4 * s)} ${n(-1.6 * s)}l${n(-0.6 * s)} ${n(-3 * s)}l${n(2.2 * s)} ${n(2.4 * s)}l${n(2.6 * s)} ${n(4.4 * s)}l${n(-1.2 * s)} ${n(1.4 * s)}l${n(-3.4 * s)} ${n(-0.8 * s)}q${n(-0.8 * s)} ${n(2.6 * s)} ${n(-2 * s)} ${n(3.4 * s)}l${n(0.3 * s)} ${n(4.5 * s)}h${n(-1.6 * s)}l${n(-0.7 * s)} ${n(-4.3 * s)}h${n(-7 * s)}l${n(-0.6 * s)} ${n(4.3 * s)}h${n(-1.6 * s)}l${n(-0.4 * s)} ${n(-5 * s)}q${n(-1.6 * s)} ${n(-1.6 * s)} ${n(-2 * s)} ${n(-3.6 * s)}z`);
  // The light they go by.
  b.line("b", [p(30.6, 10), p(33.4, 21), p(37, 20)], false, 0).mark("p", round(x + 37 * s, y - 16.6 * s, 2 * s)).mark("w fire", round(x + 37 * s, y - 16.6 * s, 6 * s)).mark("b", `${round(x + 37 * s, y - 16.6 * s, 1.8 * s)}M${at(37, 20)}V${n(y - 18.4 * s)}`);
  let rays = "";
  for (let k = 0; k < 8; k++) rays += `M${n(x + 37 * s + Math.cos((k * Math.PI) / 4 + 0.4) * 3.4 * s)} ${n(y - 16.6 * s + Math.sin((k * Math.PI) / 4 + 0.4) * 3.4 * s)}l${n(Math.cos((k * Math.PI) / 4 + 0.4) * 2.4 * s)} ${n(Math.sin((k * Math.PI) / 4 + 0.4) * 2.4 * s)}`;
  b.mark("a", rays);
}

/** The harpoon's drum on its sledge, its bars through it, and whoever leans on them (`lads`: how many). Gives back where the rope leaves it. */
function winch(b: Burin, x: number, y: number, s: number, lads = 2): Pt {
  const p = (u: number, v: number): Pt => [x + u * s, y - v * s], c = p(0, 11), r = 7.4 * s;
  beam(b, p(-15, 1.2), p(17, 1.2), 2.6 * s);
  beam(b, p(-9, 2), p(1.5, 15), 2 * s);
  for (const a of [0.5, 2.07, 3.64, 5.21]) b.line("c", [[c[0] + Math.cos(a) * r * 0.5, c[1] + Math.sin(a) * r * 0.5], [c[0] + Math.cos(a) * r * 1.62, c[1] + Math.sin(a) * r * 1.62]], false, 0);
  b.mark("p", round(c[0], c[1], r)).mark("w roof", round(c[0], c[1], r)).mark("c", round(c[0], c[1], r)).mark("a", round(c[0], c[1], r * 0.83) + round(c[0], c[1], r * 0.67) + round(c[0], c[1], r * 0.51)).mark("b", round(c[0], c[1], r * 0.35)).mark("k", round(c[0], c[1], r * 0.14));
  beam(b, p(10, 2), p(-0.5, 15), 2 * s);
  // (Bent to it: all of their weight on the bar.)
  for (let k = 0; k < lads; k++) {
    const q = (u: number, v: number): Pt => [x + (-17.5 - k * 6.4 + u) * s, y + (1.4 + k * 0.8 - v) * s];
    b.fill("k", [q(-3.6, 0), q(-2.2, 0), q(0.2, 4), q(1.2, 0.2), q(2.5, 0.2), q(2, 5), q(3.2, 8.6), q(6.6, 9.6), q(6.4, 10.8), q(2.6, 10.6), q(0, 8.8), q(-0.8, 5)]).mark("k", round(q(3.3, 12)[0], q(3.3, 12)[1], 1.55 * s));
  }
  return [c[0] + r * 0.36, c[1] - r * 0.92];
}

/** A few of our stones, or theirs, in a heap. */
function heap(b: Burin, x: number, y: number, r: number, rows: number[]) {
  rows.forEach((c, k) => {
    for (let j = 0; j < c; j++) b.ball(x + (j - (c - 1) / 2) * r * 2.02 + b.r(-0.3, 0.3), y - r - k * r * 1.72, r * b.r(0.94, 1.02));
  });
}

const SCENES: Record<string, (b: Burin) => void> = {
  // A tower across the road, its bar, and a wheel that has not paid.
  toll: (b) => {
    b.blot("w sky", 62, 46, 58, 30);
    b.sun(22, 63, 7, true).hill(30, 66, 48, 9).hill(104, 66, 56, 13).fir(88, 67, 13).fir(95, 68, 10);
    b.wall([30, 78], [58, 79], 15, { tooth: 0.1 }).drum(52, FOOT, 25, 52, { windows: 2 }).flag(64.5, 30, 16, 15);
    b.line("b", [[90, 80], [124, 74]], false, 0.6).line("b", [[82, 90], [130, 83]], false, 0.8);
    beam(b, [88, 81], [88, 62], 2.6);
    beam(b, [82, 66.4], [124, 61], 2.2);
    for (const t of [0.2, 0.42, 0.64, 0.86]) b.fill("k", [[82 + 42 * t, 65.2 - 5.4 * t], [87 + 42 * t, 64.6 - 5.4 * t], [87 + 42 * t, 66.9 - 5.4 * t], [82 + 42 * t, 67.5 - 5.4 * t]]);
    wheel(b, 113, 79, 7.5);
    b.ground(28, 84, 82).ground(96, 128, 88, 2).tuft(46, 86);
  },
  // A bridge of three arches, and her tower at the end of it.
  ford: (b) => {
    b.blot("w sky", 66, 38, 60, 28);
    b.sun(104, 20, 6).cloud(40, 22, 30).hill(48, 60, 52, 9).hill(98, 60, 50, 7).oak(118, 62, 16).oak(108, 62, 12);
    b.drum(10, 66, 20, 41, { windows: 2 }).flag(20, 26, 14, 13);
    b.water([[4, 72], [128, 70], [122, 92], [14, 92]], 1.9);
    const deck: Pt[] = [[24, 60], [66, 54], [112, 60], [118, 64], [118, 74], [24, 76]];
    b.fill("p", deck).fill("w stone", deck).joints(26, 60, 88, 8, 13).hatch("a", [[24, 60], [66, 54], [112, 60], [112, 62], [66, 56.4], [24, 62.4]], 0, 1);
    for (const [x, w, h] of [[32, 19, 9], [57, 22, 12], [86, 19, 9]]) {
      const d = `M${x} 76a${w / 2} ${h} 0 0 1 ${w} 0z`;
      b.mark("p", d).mark("w water", d).hatch("b", [[x + w * 0.4, 76 - h * 0.98], [x + w * 0.8, 76 - h * 0.7], [x + w, 76], [x + w * 0.3, 76]], 0, 1.3).mark("c", d);
    }
    b.line("c", [[24, 60], [66, 54], [112, 60], [118, 64]]).line("b", [[24, 62.6], [66, 56.6], [112, 62.6]]).tuft(12, 90).tuft(120, 88, 1.1).tuft(30, 93, 0.8);
  },
  // The powder house, its casks, and a shell on its way down.
  powder: (b) => {
    b.blot("w sky", 66, 34, 60, 26);
    b.cloud(8, 25, 58, true).cloud(62, 20, 60, true).rain(12, 24, 122, 62, 46);
    b.wall([8, 74], [34, 72], 20).wall([98, 72], [126, 75], 19, { shade: true });
    const body: Pt[] = [[36, 78], [36, 53], [82, 53], [82, 78]], roof: Pt[] = [[31, 55], [59, 27], [87, 55]];
    b.fill("p", body).fill("w stone", body).hatch("b", [[60, 53], [82, 53], [82, 78], [60, 78]], 0, 1.6, 0.4, 0.3).joints(37, 56, 26, 20, 7).line("c", body.slice(0, 2)).line("c", body.slice(2));
    b.fill("p", roof).fill("w roof", roof).hatch("a", [[59, 28], [87, 55], [58, 55]], 66, 1.5, 0.1).hatch("b", [[66, 34], [87, 55], [70, 55]], 66, 1.6).line("c", roof, true).ball(59, 25.4, 2.3).flag(59, 23.6, 13, 13);
    b.arch(50, 78, 11, 15);
    b.line("a", [[104, 9], [97, 17], [93, 26], [91.4, 34]], false, 0.8).ball(91, 38, 3.4, true).line("b", [[91, 34.4], [92.4, 31.6]]);
    for (const [x, y] of [[86, 80], [95, 80], [104, 80]]) cask(b, x, y, 4.8);
    for (const [x, y] of [[90.4, 69.4], [99.6, 69.4]]) cask(b, x, y, 4.8);
    b.ground(14, 122, 82);
  },
  // One gate, and she does not mean to open it.
  gate: (b) => {
    b.blot("w sky", 66, 44, 60, 30);
    b.sun(114, 22, 6.4).birds([22, 26, 4], [32, 20, 3], [40, 27, 3]).hill(24, 68, 44, 10).hill(110, 68, 44, 8);
    b.wall([4, 79], [36, 78], 24).wall([98, 78], [128, 80], 24, { shade: true });
    const mid: Pt[] = [[48, FOOT], [48, 42], [84, 42], [84, FOOT]];
    b.fill("p", mid).fill("w stone", mid).joints(50, 44, 30, 12, 7).hatch("a", [[48, 42], [84, 42], [84, 45], [48, 45]], 0, 0.9).line("c", [[48, 42], [52, 42], [52, 38], [57, 38], [57, 42], [62, 42], [62, 38], [70, 38], [70, 42], [75, 42], [75, 38], [80, 38], [80, 42], [84, 42]], false, 0.1);
    b.arch(55, FOOT, 22, 28, true).drum(30, FOOT, 20, 50).drum(82, FOOT, 20, 50).flag(66, 38, 18, 15);
    for (const x of [111, 120]) {
      b.fill("p", [[x - 4, 88], [x - 1.4, 80], [x - 5, 72], [x + 5, 72], [x + 1.4, 80], [x + 4, 88]]).fill("w roof", [[x - 4, 88], [x - 1.4, 80], [x - 5, 72], [x + 5, 72], [x + 1.4, 80], [x + 4, 88]]);
      for (const k of [-2, -1, 0, 1, 2]) b.line("b", [[x + k * 1.8, 88], [x + k * 0.6, 80], [x + k * 2.4, 71 + Math.abs(k)]], false, 0.4);
      b.line("c", [[x - 1.8, 80], [x + 1.8, 80]], false, 0);
    }
    b.ground(8, 104, 82);
  },
  // Four black eyes in a wall by moonlight, and one of them has just spoken.
  brothers: (b) => {
    b.night(30, 20, 8, [6, 4, 128, 56]);
    const wall: Pt[] = [[6, FOOT], [6, 38], [18, 38], [18, 50], [30, 50], [30, 38], [44, 38], [44, 50], [56, 50], [56, 38], [70, 38], [70, 50], [82, 50], [82, 38], [96, 38], [96, 50], [108, 50], [108, 38], [126, 38], [126, FOOT]];
    b.smoke(114, 34, 9, [[-0.2, -1.5, 0.8], [0.7, -0.8, 0.9], [-0.5, 0.1, 1]]);
    b.fill("p", wall).fill("w stone", wall).joints(8, 56, 114, 20, 24).hatch("b", [[6, 74], [126, 74], [126, FOOT], [6, FOOT]], 0, 1.5);
    for (const [x0, x1] of [[6, 18], [30, 44], [56, 70], [82, 96], [108, 126]]) b.hatch("b", [[x0 + (x1 - x0) * 0.5, 38], [x1, 38], [x1, 58], [x0 + (x1 - x0) * 0.5, 58]], 0, 1.5, 0.3, 0.3).line("b", [[x0, 41], [x1, 41]]);
    b.line("c", wall.slice(1, -1), false, 0.2);
    for (const x of [24, 50, 76, 102]) b.mark("p", round(x, 50, 6.6)).mark("w roof", round(x, 50, 6.6)).mark("c", round(x, 50, 6.6)).mark("b", round(x, 50, 5)).mark("k", round(x, 50, 3.5));
    b.line("b", [[105, 41], [107, 36]]).line("b", [[101, 41], [100, 35]]).line("b", [[110, 45], [114, 42]]).line("b", [[94.6, 44], [91, 40.6]]);
    b.flag(63, 38, 17, 14).ground(10, 122, 83);
  },
  // Snow on everything, and a barn that is full.
  winter: (b) => {
    b.blot("w sky", 66, 38, 60, 30);
    b.sun(24, 26, 5.6).hill(28, 70, 54, 12).hill(104, 68, 60, 14).fir(14, 70, 16).fir(22, 71, 12);
    b.keep(48, 78, 25, 45, 12).flag(58, 32, 15, 14);
    // Snow lies along the battlements, and heaped at its foot.
    b.mark("p", "M46.4 37.2q2-2.4 5-1.4q3-2 6.4-.6q3.4-1.8 7 0q3-1.6 5.6 0q4.8-3.2 8.4-2.2q4-1.8 7.6-1.4l-.4 3q-8 1-15.4 4.2q-12-1.6-24.6.6z").mark("b", "M46.4 37.2q2-2.4 5-1.4q3-2 6.4-.6q3.4-1.8 7 0q3-1.6 5.6 0q4.8-3.2 8.4-2.2q4-1.8 7.6-1.4");
    house(b, 90, 80, 20, 12, 12, { bare: true, roof: "w snow" });
    bareTree(b, 34, 82, 34);
    b.mark("p", "M4 84q18-9 34-4.6q16 4.2 30-.4q20-6 34 0q14 4.6 26 1.4V94H8z").mark("b", "M4 84q18-9 34-4.6q16 4.2 30-.4q20-6 34 0q14 4.6 26 1.4").mark("a", "M20 86q10-3 18-1M54 88q14-3.6 24-1.6M92 87q12-1 20 1.4M34 91q12-2 22 0M84 92q12-2 20-.6").flakes(8, 8, 126, 74, 40);
  },
  // His keep in its scaffold, and a stone on its way up.
  quoin: (b) => {
    b.blot("w sky", 66, 44, 60, 30);
    b.sun(20, 68, 8, true).hill(26, 70, 50, 7).hill(108, 70, 48, 9).birds([30, 26, 3.4], [38, 31, 3]);
    b.keep(42, FOOT, 29, 46, 15).flag(52, 34, 16, 14);
    for (const x of [38, 53, 68]) b.line("b", [[x, 84], [x + 0.6, 40]], false, 0.4);
    for (const y of [72, 60, 48]) b.line("b", [[35, y], [72, y + 0.6]], false, 0.4).line("a", [[35, y + 1.3], [72, y + 1.9]], false, 0.3);
    b.line("a", [[38, 72], [53, 60]]).line("a", [[53, 60], [68, 48]]);
    // The crane: a mast, a jib, a wheel, a rope and the stone.
    beam(b, [98, 84], [98, 30], 2.4);
    beam(b, [94, 40], [122, 22], 2.2);
    b.line("b", [[98, 30], [122, 22]], false, 0.3).line("b", [[121, 23], [121, 52]], false, 0.2);
    wheel(b, 98, 72, 8.5);
    const s: Pt[] = [[115, 53], [127, 53], [127, 61], [115, 61]];
    b.line("b", [[115, 53], [121, 48.6], [127, 53]], false, 0).fill("p", s).fill("w stone", s).hatch("a", s, 0, 1.4, 0.5).line("c", s, true);
    b.fill("p", [[104, 84], [104, 78], [115, 78], [115, 84]]).line("b", [[104, 84], [104, 78], [115, 78], [115, 84]], true).ground(30, 122, 84);
  },
  // The last of the eight, on its rock.
  keepfall: (b) => {
    b.night(104, 19, 8, [8, 3, 128, 56], 1.7);
    const rock: Pt[] = [[10, 88], [22, 76], [28, 78], [36, 66], [96, 64], [104, 73], [112, 74], [124, 88]];
    b.drum(34, 68, 15, 27).drum(86, 66, 15, 27, { lit: 0.3 });
    b.keep(50, 66, 25, 52, 13, { windows: 3 }).flag(61, 15.5, 13, 14).wall([48, 70], [92, 69], 13);
    b.fill("p", rock).fill("w stone", rock);
    for (const [x, y, x2, y2] of [[30, 78, 20, 88], [44, 68, 38, 88], [58, 70, 56, 88], [74, 68, 76, 88], [88, 67, 94, 88], [102, 74, 110, 88]]) b.line("b", [[x, y], [(x + x2) / 2 + 2, (y + y2) / 2], [x2, y2]], false, 0.8);
    b.hatch("b", [[44, 68], [58, 70], [56, 88], [38, 88]], 74, 2, 0.35, 0.3).hatch("b", [[74, 68], [88, 67], [94, 88], [76, 88]], 74, 1.8, 0.2, 0.3).hatch("b", [[102, 74], [112, 74], [124, 88], [110, 88]], 60, 1.7, 0.1).hatch("a", [[22, 76], [28, 78], [20, 88], [10, 88]], 70, 2, 0.4);
    b.line("c", rock.slice(0, 4)).line("c", rock.slice(4)).birds([20, 36, 4], [28, 30, 3.4], [16, 46, 3]).ground(8, 126, 90, 2);
  },
  // An oak gallery along his wall, and more oak in front of it.
  timber: (b) => {
    b.blot("w sky", 66, 42, 60, 30);
    b.sun(112, 18, 6).hill(20, 66, 40, 9).hill(112, 66, 44, 11);
    b.wall([10, FOOT], [120, FOOT], 30, { tooth: 0.1 });
    const roof: Pt[] = [[6, 45], [14, 31], [118, 31], [125, 45]], walk: Pt[] = [[10, 45], [121, 45], [121, 58], [10, 58]];
    b.fill("p", walk).fill("w roof", walk);
    b.hatch("a", [[10, 53], [121, 53], [121, 58], [10, 58]], 90, 2.3).fill("k", [[11, 46], [120, 46], [120, 49.6], [11, 49.6]]);
    for (let k = 0; k <= 7; k++) beam(b, [12 + k * 15.2, 45], [12 + k * 15.2, 59], 2.2);
    for (let k = 0; k < 7; k++) b.line("b", [[13.2 + k * 15.2, 58], [12 + (k + 1) * 15.2 - 1, 50.5]], false, 0.2);
    for (let k = 0; k <= 7; k++) b.line("b", [[12 + k * 15.2, 59], [15.5 + k * 15.2, 66]], false, 0.2);
    b.line("b", [[10, 53], [121, 53]]).line("c", [[8, 58.5], [123, 58.5]]).fill("p", roof).fill("w roof", roof).hatch("a", roof, 78, 2, 0.12, 0.2).line("c", roof, true).flag(66, 31, 18, 15);
    for (const [x, y] of [[80, 84], [90, 84], [100, 84], [110, 84], [85, 75.6], [95, 75.6], [105, 75.6], [90, 67.2], [100, 67.2]]) b.mark("p", round(x, y, 4.9)).mark("w roof", round(x, y, 4.9)).mark("b", round(x, y, 4.9)).mark("a", round(x, y, 3.2) + round(x, y, 1.5)).hatch("a", [[x + 1, y - 4], [x + 4.4, y - 1], [x + 3.4, y + 3.4], [x, y + 4.5]], 60, 1.3);
    b.ground(12, 126, 88, 2).tuft(28, 88);
  },
  // Nine of them in the road, and a ball on its way.
  ninepins: (b) => {
    b.blot("w sky", 66, 38, 60, 28);
    b.sun(26, 20, 6.4).cloud(78, 24, 36).hill(20, 56, 44, 8).hill(114, 56, 44, 9);
    b.drum(52, 57, 9, 22, { gap: 1.5, windows: 0 }).drum(78, 57, 9, 22, { gap: 1.5, windows: 0 }).wall([60, 57], [79, 57], 13).arch(66, 57, 6.6, 8).flag(69, 44, 13, 11);
    b.line("b", [[60, 58], [16, 92]], false, 0.8).line("b", [[78, 58], [118, 92]], false, 0.8);
    const pin = (x: number, y: number, s: number) => {
      const d = `M${n(x - 1.7 * s)} ${n(y)}q${n(-2.2 * s)} ${n(-6 * s)} ${n(0.7 * s)} ${n(-9.6 * s)}a${n(1.9 * s)} ${n(2 * s)} 0 1 1 ${n(2 * s)} 0q${n(2.9 * s)} ${n(3.6 * s)} ${n(0.7 * s)} ${n(9.6 * s)}z`;
      b.mark("p", d).mark("w roof", d).hatch("a", [[x + 0.3 * s, y - 9 * s], [x + 1.9 * s, y - 8 * s], [x + 2.6 * s, y - 4 * s], [x + 1.5 * s, y], [x, y]], 8, 1.2).mark("c", d).mark("b", `M${n(x - 1.3 * s)} ${n(y - 8.7 * s)}q${n(1.3 * s)} ${n(0.8 * s)} ${n(2.6 * s)} 0`);
    };
    for (const [x, y, s] of [[69, 64, 0.95], [62, 68, 1.05], [76, 68, 1.05], [55, 73, 1.18], [69, 73, 1.18], [83, 73, 1.18], [61.5, 79, 1.3], [77, 79, 1.3], [69, 86, 1.45]]) pin(x, y, s);
    b.ball(36, 84, 6, true).line("a", [[28, 80], [14, 79]], false, 0.5).line("a", [[27.5, 84], [8, 85]], false, 0.5).line("a", [[29, 88], [16, 90]], false, 0.5).line("a", [[31, 91.4], [42, 91.6]]).ground(88, 126, 88, 2);
  },
  // Thatch, tallow, and the sign of the candles.
  chandler: (b) => {
    b.night(106, 20, 8, [6, 4, 128, 58]);
    house(b, 6, 74, 26, 13, 12, { frame: true });
    house(b, 60, 78, 40, 17, 20, { frame: true });
    b.fill("p", [[70, 72], [70, 64], [78, 64], [78, 72]]).fill("w fire", [[70, 72], [70, 64], [78, 64], [78, 72]]).line("b", [[70, 72], [70, 64], [78, 64], [78, 72]], true, 0).line("b", [[74, 64], [74, 72]], false, 0).line("b", [[70, 68], [78, 68]], false, 0);
    b.arch(86, 78, 8, 12);
    beam(b, [46, 88], [46, 30], 2.4);
    beam(b, [44, 34], [66, 34], 2);
    b.line("b", [[47, 42], [56, 35]]);
    for (const [x, l] of [[52.5, 17], [57.5, 20], [62.5, 17]]) {
      const c: Pt[] = [[x - 1.5, 40], [x + 1.5, 40], [x + 1.7, 40 + l], [x - 1.7, 40 + l]];
      b.line("a", [[x, 35], [x, 40]], false, 0).fill("p", c).fill("w fire", c).hatch("a", [[x + 0.4, 40], [x + 1.5, 40], [x + 1.7, 40 + l], [x + 0.4, 40 + l]], 0, 1.4).line("b", c, true, 0.1);
    }
    b.flag(98, 57, 20, 14).ground(12, 124, 82);
  },
  // A mown meadow, a gate off its hinges, and something coming that nobody can see.
  meadow: (b) => {
    b.blot("w sky", 66, 42, 60, 28);
    b.sun(66, 58, 8, true).hill(28, 62, 56, 9).hill(104, 61, 56, 11).oak(122, 62, 13);
    b.drum(84, 68, 13, 30, { gap: 1.6 }).drum(112, 68, 13, 30, { gap: 1.6 }).wall([95, 68], [114, 68], 19).arch(100, 68, 9.6, 13).flag(104.6, 49, 16, 13);
    const leaf: Pt[] = [[92, 70], [97, 57.5], [101, 59], [97, 71.5]];
    b.fill("p", leaf).fill("w roof", leaf).hatch("a", leaf, 66, 1.4).line("c", leaf, true);
    for (let k = 0; k < 6; k++) b.line("a", [[60 - k * 11, 92], [84 - k * 4, 70]], false, 0.8);
    for (const [x, t, y] of [[16, 34, 62], [21, 30, 62], [26, 33, 60], [31, 29, 60], [36, 32, 60], [41, 30, 62], [46, 34, 62], [51, 31, 64]]) b.line("b", [[x, y], [x + 3, t]], false, 0.2).fill("k", [[x + 2.3, t + 1], [x + 3.6, t - 4], [x + 4.2, t + 1.4]]);
    b.smoke(34, 74, 11, [[-1.4, -0.3, 1], [1.7, -0.35, 1.05], [-0.5, -0.9, 0.95], [0.8, -0.95, 0.9], [-2.1, 0.5, 0.9], [2.5, 0.5, 0.9], [-0.9, 0.45, 1.1], [0.9, 0.5, 1.15]]);
    b.ground(68, 126, 74).ground(12, 66, 90, 2);
  },
  // Everything of hers is alight, and the rook has seen worse.
  ember: (b) => {
    b.blot("w sky", 66, 42, 60, 32);
    b.smoke(74, 22, 10, [[2.6, -0.9, 0.9], [1.5, -0.55, 1.05], [0.5, 0.1, 1]], "w sky");
    b.hill(24, 72, 46, 9).hill(112, 72, 42, 10);
    b.drum(38, FOOT, 17, 34).drum(92, FOOT, 17, 32, { broken: true });
    flames(b, 58, 40, 28, 18, 5);
    b.keep(56, FOOT, 25, 43, 13).flag(48, 46, 14, 12).wall([53, 81], [95, 81], 15);
    flames(b, 94, 58, 13, 13, 3);
    beam(b, [18, 92], [18, 66], 2.6);
    beam(b, [8, 72], [29, 71], 2);
    // The rook, on her fence.
    b.mark("k", "M9.5 71.5c.6-2.4 1.8-4.2 3.6-5.6c1.4-3.4 4-6.2 7.4-7c.6-2 2.6-3 4.5-2.3c1.2.4 1.9 1.2 2.2 2.2l4.4 1.5l-4.6.5c-.6 1.9-1.6 3.3-1.8 5.2c-.4 3-2.6 4.6-5.5 5.2l.2 2h-1.1l-.4-1.9c-3.4.3-6.3-.4-8.9.2z").mark("p", round(24.1, 58.7, 0.55));
    b.ground(30, 124, 83).tuft(24, 92);
  },
  // My grandmother's engine.
  patience: (b) => {
    b.blot("w sky", 66, 46, 60, 32);
    b.sun(112, 66, 7.5, true).hill(24, 70, 48, 9).hill(104, 69, 52, 8);
    b.drum(108, 72, 9, 20, { gap: 1.5, windows: 0 }).flag(112.5, 52, 11, 10);
    trebuchet(b, 60, FOOT + 2, 1.18);
    b.mark("p", "M84 90q2-11 14-12q12 .6 15 12z").mark("w roof", "M84 90q2-11 14-12q12 .6 15 12z").mark("b", "M84 90q2-11 14-12q12 .6 15 12").hatch("a", [[88, 84], [98, 78.5], [108, 81], [112, 89], [86, 89]], 58, 1.9, 0.2, 0.3);
    b.ground(16, 122, 84).tuft(20, 88);
  },
  // A bucket on an arm, a field full of stones, and a ladder that will not be needed.
  bucket: (b) => {
    b.blot("w sky", 66, 42, 60, 32);
    b.sun(22, 22, 6).hill(30, 70, 50, 9).hill(106, 70, 50, 10).oak(120, 71, 14).flag(108, 71, 24, 13);
    beam(b, [26, 82], [86, 82], 4);
    beam(b, [64, 81], [64, 44], 3.4);
    beam(b, [66, 47], [82, 80], 2.4);
    beam(b, [57, 47], [71, 47], 3.4);
    wheel(b, 34, 82, 6.5);
    wheel(b, 79, 82, 6.5);
    beam(b, [40, 79], [60, 34], 2.6);
    b.fill("p", [[52, 36], [53, 24], [70, 30], [66, 40]]).fill("w roof", [[52, 36], [53, 24], [70, 30], [66, 40]]).hatch("b", [[60, 27], [70, 30], [66, 40], [59, 38]], 20, 1.4).line("c", [[53, 24], [52, 36], [66, 40], [70, 30]]).mark("b", "M53 24q8-2.4 17 6q-9 1.6-17-6z").mark("c", "M40 79a4 4 0 1 0-.2.2");
    for (const [x, y, r] of [[84, 22, 3.2], [94, 27, 2.6], [92, 15, 2.2], [103, 21, 3], [112, 31, 2.4], [105, 33, 2]]) b.ball(x, y, r);
    for (const [x, y] of [[76, 24], [84, 31], [94, 36]]) b.line("a", [[x, y], [x - 8, y + 2.5]], false, 0.6);
    b.line("b", [[90, 92], [124, 80]]).line("b", [[92, 95], [126, 83]]);
    for (const t of [0.1, 0.27, 0.44, 0.61, 0.78, 0.94]) b.line("b", [[90 + 34 * t, 92 - 12 * t], [92 + 34 * t, 95 - 12 * t]], false, 0);
    heap(b, 14, 90, 3.4, [2, 1]);
    b.ground(20, 90, 90, 2);
  },
  // Eight good stones, and where they came from.
  stones: (b) => {
    b.blot("w sky", 66, 44, 60, 32);
    b.sun(112, 64, 8, true).hill(100, 66, 56, 9).hill(30, 68, 48, 8).birds([92, 28, 3.6], [101, 33, 3]);
    b.keep(12, 74, 15, 31, 8).flag(19, 45, 13, 11).wall([4, 76], [40, 76], 12);
    b.line("a", [[34, 40], [46, 22], [62, 13], [78, 15], [88, 25]], false, 0.8).ball(91, 30.5, 5.4).line("a", [[84, 21], [78, 12]]).line("a", [[90, 22], [86, 12]]);
    heap(b, 78, 90, 8, [4, 3, 1]);
    b.ground(22, 126, 90, 2).tuft(40, 90).tuft(118, 86, 0.9);
  },
  // Silver on its way home in the dark, with a lantern so as not to lose the road.
  pay: (b) => {
    b.night(24, 19, 5.4, [6, 5, 128, 50]);
    b.hill(26, 64, 48, 10).hill(74, 64, 44, 7).fir(8, 67, 12).fir(16, 68, 9);
    b.wall([88, 70], [112, 70], 15).arch(93, 70, 9, 11).drum(107, 71, 15, 33, { windows: 2 }).flag(114.5, 39, 14, 12);
    wagon(b, 53, 75, 0.6);
    wagon(b, 14, 91, 1.12);
    b.ground(50, 122, 78, 2).ground(8, 100, 93, 1);
  },
  // Her ladyship's hill, her ladyship's bench, and somebody else's gun.
  seat: (b) => {
    b.blot("w sky", 66, 40, 60, 30);
    b.sun(24, 22, 6).birds([42, 18, 3.6], [51, 23, 3]).hill(20, 80, 40, 7);
    b.keep(8, 78, 9, 20, 5, { windows: 1 }).flag(12, 57.6, 11, 9).wall([2, 80], [27, 80], 7);
    const hill: Pt[] = [[26, 91], [38, 83], [48, 68], [56, 55], [64, 49], [74, 47], [94, 47], [102, 50], [111, 60], [120, 76], [129, 86], [131, 91]];
    b.fill("p", hill).fill("w land", hill).hatch("a", [[88, 48], [102, 50], [111, 60], [120, 76], [129, 86], [131, 91], [100, 91]], 60, 2.3, 0.16, 0.4).line("c", hill, false, 0.5);
    b.flag(103, 50, 24, 15);
    beam(b, [80, 42], [96, 46.4], 2.2);
    const barrel: Pt[] = [[60, 38.4], [60.6, 34.4], [88, 36.6], [89.4, 41.8], [86, 42.4]];
    b.fill("p", barrel).fill("w roof", barrel).hatch("b", [[61, 38.4], [61, 36.8], [89, 39.6], [89.4, 41.8], [86, 42.4]], 5, 1).line("c", barrel, true, 0.1).line("b", [[63.4, 34.6], [63, 38.8]]).line("b", [[76, 35.6], [75.4, 40.4]]).ball(91, 39.4, 1.4);
    wheel(b, 80, 42.6, 5);
    for (const x of [58, 66]) cask(b, x, 52.5, 3.2);
    // The bench, where we put it.
    beam(b, [46, 84], [66, 82], 1.8);
    beam(b, [46, 79], [66, 77], 1.8);
    b.line("c", [[49, 90], [48.4, 78]]).line("c", [[64, 88], [63.4, 76.4]]);
    b.ground(30, 126, 91, 2).tuft(74, 74).tuft(98, 84, 0.9).tuft(86, 62, 0.8);
  },
  // He had no patience with masons, so he cut down a wood and stood it on end.
  logs: (b) => {
    b.blot("w sky", 70, 44, 58, 30);
    b.sun(22, 68, 8, true).hill(24, 72, 48, 9).hill(112, 72, 46, 10).birds([36, 26, 3.4], [44, 31, 2.8]);
    boarded(b, 66, 74, 22, 27);
    b.flag(76, 36, 13, 12);
    palisade(b, 42, 121, 82, 17, [72, 82]);
    b.arch(72.4, 82, 9.6, 12);
    // What is left of the wood: stumps, his axe in one of them, and the ends nobody needed.
    for (const [x, y, w] of [[30, 84, 7], [15, 80, 5], [47, 93, 6.4]]) {
      const d = `M${n(x - w / 2)} ${n(y - 5)}l${n(-w * 0.16)} 6q${n(w * 0.66)} 2.2 ${n(w * 1.32)} 0l${n(-w * 0.16)} -6z`, top = round(x, y - 5, w / 2, w * 0.2);
      b.mark("p", d).mark("w roof", d).hatch("a", [[x, y - 4], [x + w / 2, y - 5], [x + w * 0.62, y + 1], [x, y + 1.6]], 90, 1).mark("b", d).mark("p", top).mark("b", top + round(x, y - 5, w * 0.24, w * 0.09));
    }
    b.line("c", [[31, 78.6], [39, 67]], false, 0.2).fill("k", [[28.6, 79.6], [31.6, 75.4], [34.6, 77.6], [30.4, 80.4]]);
    for (const [x, y] of [[8, 90], [16.4, 90], [12.2, 83]]) cask(b, x, y, 4.2, true);
    b.ground(22, 122, 86, 3).tuft(60, 90).tuft(104, 90, 0.9);
  },
  // Nobody built it: it was here. The cow is there for the size of the stones.
  cairn: (b) => {
    b.blot("w sky", 66, 44, 58, 30);
    b.sun(108, 66, 8, true).hill(26, 70, 54, 14).hill(104, 71, 54, 11);
    boulders(b, [[49, 73], [51.5, 27], [57, 23], [64, 25], [72, 22], [79, 26], [81, 73]], 8);
    b.flag(66, 23, 13, 12);
    boulders(b, [[33, 80], [33.6, 62], [44, 60], [58, 62], [74, 60.5], [90, 62], [99, 60], [100, 80]], 3);
    b.arch(60, 80, 12, 13);
    boulders(b, [[17, 82], [19.6, 48], [25, 45.6], [32, 48], [37, 46.4], [40, 82]], 6);
    boulders(b, [[91, 82], [94, 46.6], [100, 48.4], [107, 45.8], [111, 49], [113.6, 82]], 6);
    b.ground(12, 122, 85, 3).tuft(18, 88).tuft(118, 87);
    rock(b, [54, 89.6], 10, 7.6, 0.2);
    rock(b, [44.6, 91.4], 6.4, 5);
    cow(b, 64, 93.4, 4);
  },
  // Somebody at the gate. He knocks first.
  knock: (b) => {
    b.blot("w sky", 60, 42, 56, 32);
    b.cloud(2, 24, 54, true).cloud(50, 18, 40, true).rain(8, 22, 86, 66, 46).hill(20, 74, 44, 9).hill(66, 74, 40, 7);
    b.wall([96, 80], [131, 82], 47, { shade: true, tooth: 4.4 });
    const gate: Pt[] = [[84, 81], [84, 28], [109, 28], [109, 81]];
    b.fill("p", gate).fill("w stone", gate).joints(86, 34, 21, 14, 9).hatch("b", [[101, 34], [109, 34], [109, 81], [101, 81]], 0, 1.7, 0.4).line("b", [[84, 33.4], [109, 33.4]]).line("c", [[84, 81], [84, 28], [88.2, 28], [88.2, 23.6], [92.4, 23.6], [92.4, 28], [96.6, 28], [96.6, 23.6], [100.8, 23.6], [100.8, 28], [105, 28], [105, 23.6], [109, 23.6], [109, 81]], false, 0.1);
    b.arch(88, 81, 15, 30, true).ground(8, 124, 83, 3);
    giant(b, 52, 84, 6.9, { arms: [[[-2.3, 4.5], [-2.2, 2.8]], [[3.05, 5.3], [4.5, 6.5]]], legs: [[[-0.9, 2.1], [-1.05, 0]], [[0.8, 2.1], [0.95, 0]]], lean: 0.08, look: 1 });
    for (const [x0, y0, x1, y1] of [[75.6, 31.6, 72.8, 28.4], [79.4, 29.4, 78.2, 25], [73.8, 35, 69.8, 33.6]]) b.line("b", [[x0, y0], [x1, y1]], false, 0);
    b.tuft(20, 88).tuft(74, 91, 0.9);
  },
  // His stones, and what they are for.
  boulder: (b) => {
    b.blot("w sky", 72, 40, 56, 32);
    b.hill(24, 72, 46, 9).hill(74, 71, 60, 8).hill(116, 71, 40, 7);
    b.keep(103, 72, 11, 28, 5, { windows: 2 }).flag(109, 43, 10, 10);
    b.wall([97, 76], [122, 76], 11).arch(106, 76, 7.4, 7.6, true);
    b.drum(91, 77, 10.4, 21, { windows: 1 }).drum(118, 77, 10.4, 21, { windows: 1 });
    b.line("a", [[56, 17], [69, 12], [82, 15.6], [91, 26], [95.4, 40]], false, 0.8);
    rock(b, [96, 44.4], 7, 6, 0.6);
    b.ground(12, 78, 84, 3).ground(84, 126, 77, 2);
    const s = 6.3;
    giant(b, 40, 85, s, { arms: [[[-2.35, 7.5], [-1.35, 9.2]], [[2.3, 7.6], [1.3, 9.3]]], legs: [[[-1.2, 2.1], [-1.7, 0]], [[1.15, 2.2], [1.8, 0]]], lean: -0.1, look: 0.8 });
    rock(b, [33.8, 19], 2.9 * s, 2.5 * s, 0.4);
    for (const [x, y, w] of [[68.6, 87.4, 10], [79, 88, 8.4], [73.6, 80.6, 8.6]]) rock(b, [x, y], w, w * 0.84, w);
    b.tuft(16, 89).tuft(62, 90, 0.9);
  },
  // Two of them, and everything else as well.
  tall: (b) => {
    b.blot("w sky", 66, 42, 60, 33);
    b.hill(34, 72, 50, 8).hill(100, 72, 52, 9).birds([60, 16, 3.6], [70, 21, 3], [79, 15, 3.2]);
    boulders(b, [[57, 73], [58.6, 42], [63, 39], [68, 41], [73, 38.6], [76.6, 42], [78, 73]], 6);
    b.flag(66, 40, 13, 12);
    boulders(b, [[44, 75], [44, 62], [56, 60.4], [68, 62], [80, 60.6], [92, 62], [92, 75]], 2);
    b.arch(63, 75, 9, 10);
    b.smoke(88, 58, 6, [[0.2, -1.6, 0.9], [-0.4, -0.7, 0.9], [0.6, 0.1, 1]]);
    // Their pikes, coming up between.
    for (let k = 0; k < 9; k++) {
      const x = 53 + k * 3.6, y = 84 + (k % 2) * 2.4;
      b.line("b", [[x, y], [x + 1.6, y - 17]], false, 0.2).fill("k", [[x + 1.1, y - 16.4], [x + 1.9, y - 20], [x + 2.2, y - 16.2]]).mark("k", `${round(x - 0.4, y - 6.4, 1.2)}M${n(x - 2)} ${n(y)}l.5-4.4q1.1-1.4 2.2 0l.5 4.4z`);
    }
    giant(b, 108, 87, 6.1, { ...IDLE, arms: [[[-2.6, 4.7], [-3.3, 3.2]], [[2.2, 4.5], [2.3, 2.85]]], look: -1 });
    giant(b, 26, 89, 7.3, { arms: [[[-2.3, 4.6], [-2.6, 3]], [[2.5, 4.9], [3.3, 3.5]]], legs: [[[-0.8, 2.1], [-1.2, 0]], [[1.05, 2.5], [1.35, 0.5]]], lean: 0.06, look: 0.9 });
    b.ground(4, 128, 90, 2);
  },
  // One of them is loose already, and here is somebody with a rope.
  teeth: (b) => {
    b.blot("w sky", 66, 42, 60, 32);
    b.sun(24, 24, 6.2).birds([88, 15, 3.4], [97, 20, 3], [80, 21, 2.8]).hill(30, 66, 50, 9).hill(112, 68, 44, 9);
    b.keep(97, 70, 15, 37, 7).flag(104, 34, 15, 13);
    // A wall with nothing along the top of it but his guns, like teeth.
    const wall: Pt[] = [[84, 64], [130, 64], [130, 81], [84, 80]];
    b.fill("p", wall).fill("w stone", wall).joints(86, 68, 42, 10, 9).hatch("a", [[84, 64], [130, 64], [130, 66.2], [84, 66.2]], 0, 0.9).line("c", [[84, 64], [130, 64]]).line("b", [[84, 66.4], [130, 66.4]]);
    for (const x of [93.6, 108.6, 123.6]) {
      const barrel: Pt[] = [[x - 6.6, 58.8], [x - 6.6, 54.6], [x + 4.4, 53.6], [x + 4.4, 59.4]];
      b.fill("p", barrel).fill("w roof", barrel).line("c", barrel, true, 0).line("b", [[x - 1, 54.2], [x - 1, 59]]).fill("k", [[x - 7.8, 59.8], [x - 7.8, 53.6], [x - 5.4, 53.6], [x - 5.4, 59.8]]);
      wheel(b, x + 0.6, 60.4, 3.5);
    }
    const at = leaning(b, 68, 81, 19, 42, 0.26);
    // What stood on top of it has gone on ahead.
    b.fill("p", [[36.6, 31.4], [51.4, 24.6], [53.4, 28.8], [38.2, 35]]).fill("w roof", [[36.6, 31.4], [51.4, 24.6], [53.4, 28.8], [38.2, 35]]).line("c", [[36.6, 31.4], [51.4, 24.6], [53.4, 28.8], [38.2, 35]], true, 0).line("b", [[41.4, 29.2], [43, 33]]).line("b", [[46.8, 26.8], [48.6, 30.8]]).fill("k", [[35.4, 31], [37.6, 30], [39.6, 34.6], [37.4, 35.6]]);
    wheel(b, 50.4, 32.6, 3.6);
    for (const [x, y] of [[57.4, 25.4], [58.6, 30.4], [55, 21]]) b.line("a", [[x, y], [x + 6.6, y - 3]], false, 0.4);
    const drum = winch(b, 30, 90, 0.94), dart = at(1.2, 32);
    hawser(b, drum, dart);
    b.fill("k", [[dart[0] - 3.4, dart[1] + 3.6], [dart[0] + 2.6, dart[1] - 2.4], [dart[0] + 1, dart[1] + 2.2]]);
    b.ground(62, 128, 84, 3).ground(44, 78, 90, 2).tuft(56, 90).tuft(118, 90, 0.9);
    rock(b, [64, 86.6], 5, 3.8);
    rock(b, [71.6, 87.6], 3.4, 2.8, 0.4);
  },
  // Feet first. He has brothers.
  boys: (b) => {
    b.blot("w sky", 74, 42, 58, 32);
    b.sun(112, 66, 7.6, true).hill(70, 70, 50, 7).hill(116, 71, 40, 9);
    giant(b, 119, 75, 3.7, { ...IDLE, look: -1 });
    b.ground(40, 128, 86, 3);
    palisade(b, -3, 29, 84, 25);
    // The bolt came from up there.
    beam(b, [13, 58], [13, 48], 2.4);
    beam(b, [1, 44.6], [27.4, 48.2], 2.6);
    b.mark("c", "M23.6 33.6c-2.6 4.4-1.4 7.2.6 10.4c1.4 2.4 1.2 5.6-.8 8.8c-1.4 2.2-3.4 4.2-5.6 5.8").line("b", [[23.6, 33.6], [5.4, 45.4], [17.8, 58.6]], false, 0).fill("k", [[27.4, 46.6], [32.4, 48.9], [27.2, 49.9]]);
    b.ground(0, 34, 87, 2);
    giant(b, 84, 86, 7.1, { arms: [[[-3, 6.3], [-4.9, 6.6]], [[1.1, 7.6], [-0.9, 8.9]]], legs: [[[-0.8, 2.1], [-0.3, 0]], [[1.9, 2.7], [3.3, 1.4]]], lean: -0.44, look: -1 });
    // ... and went on through his foot into the ground.
    b.line("c", [[66.6, 69.6], [84.6, 88.4]], false, 0).fill("k", [[65, 65.6], [69.4, 67], [70.6, 71.6], [67, 70.4]]).line("b", [[66.6, 69.6], [63.4, 64.4]], false, 0);
    const drum = winch(b, 18, 96, 0.82, 0);
    hawser(b, drum, [79, 76.4]);
    b.tuft(54, 92).tuft(104, 90, 0.9).tuft(44, 88, 0.8);
  },
};

/** What a day's siege is after, as the sieges of the roads have it. */
const DAILY: Record<string, string> = { magazine: "powder", towers: "toll", guns: "brothers", keep: "quoin" };

const drawn = new Map<string, string>();

/** An engraving cut to order, as an <svg>: coloured where it stands in something that is `won` (pages.css). `id` is its name: it is cut once, and the same way each time. */
export function cut(id: string, draw: (b: Burin) => void, air = AIR.gold): string {
  let body = drawn.get(id);
  if (body === undefined) {
    const b = new Burin(id.length * 977 + id.charCodeAt(0) * 31 + id.charCodeAt(1));
    draw(b);
    drawn.set(id, (body = b.done()));
  }
  return `<svg class="vig" viewBox="0 0 ${PLATE_W} ${PLATE_H}" aria-hidden="true" style="--air:${air}">${body}</svg>`;
}

/** The engraving of a siege. */
export function vignette(s: MarchSiege): string {
  const id = SCENES[s.id] ? s.id : (DAILY[s.rules.goal.kind] ?? "toll");
  return cut(id, SCENES[id], AIR[s.mood]);
}
