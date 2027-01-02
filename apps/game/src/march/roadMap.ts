// The map of a road: the way itself with two edges, a river with a bridge where
// the road goes over it, hills in short ranges, woods and hamlets, cut by the
// same hand as the castles that stand along it (engrave.ts). It is drawn at the
// size it is shown at, so nothing on it is ever stretched. The country is bare
// print until its castle is taken; then it has its colour. Pure.

import { Burin, type Pt } from "./engrave";

/** A sheet of the map for each road: what it is called, what is said of it, and what country it goes through. Where its castles stand follows from how many there are (lay). */
interface Sheet {
  name: string;
  /** Before a seal is earned, and once every castle on it is down. */
  begin: string;
  over: string;
  /** Which country it is: another number, other hills. */
  seed: number;
  /** Woods among the hills (0 to 1), and a river with no water in it. */
  woods: number;
  dry: boolean;
  /** The first castle stands in the upper row. */
  high: boolean;
}

/** Where everything lies on a sheet (percent of its width and height): its castles, the river from top to bottom, and how many castles stand on the near side of it. */
interface Lie {
  stops: readonly Pt[];
  river: readonly Pt[];
  near: number;
}

export const SHEETS: readonly Sheet[] = [
  {
    name: "The march",
    begin: "Eight lords hold the valley road. We are going to the end of it.",
    over: "Every castle on the road is down. Fight any of them again for the seals you missed.",
    seed: 41,
    woods: 0.55,
    dry: false,
    high: false,
  },
  {
    name: "The dry year",
    begin: "It has not rained since the Baron fell. Five castles, most of them kindling, and the ground like a skittle alley.",
    over: "Every castle on this road is ash, or damp. Fight any of them again for the seals you missed.",
    seed: 977,
    woods: 0.2,
    dry: true,
    high: true,
  },
  {
    name: "The lean year",
    begin: "There is not a thimble of powder left in the valley, so everybody has gone to look in the barn.",
    over: "Every castle on this road has been knocked down by its own grandmother's engine, or ours. Fight any of them again for the seals you missed.",
    seed: 311,
    woods: 0.45,
    dry: false,
    high: false,
  },
  {
    name: "The tall year",
    begin: "Over the top of the valley, where they build with whatever was lying about, and some of them are rather tall.",
    over: "Every castle on this road is down, and it took a good deal of lifting. Fight any of them again for the seals you missed.",
    seed: 1733,
    woods: 0.75,
    dry: false,
    high: true,
  },
  {
    name: "The slack year",
    begin: "No powder on this road at all, and nobody asks which of the others you have walked. Bring gloves.",
    over: "Whatever could be pulled over on this road has been. Fight any of them again for the seals you missed.",
    seed: 2203,
    woods: 0.6,
    dry: false,
    high: false,
  },
];

const r = (v: number) => Math.round(v * 10) / 10;
const path = (p: readonly Pt[]) => `M${p.map(([x, y]) => `${r(x)} ${r(y)}`).join("L")}`;

/**
 * A sheet for so many castles (two to nine of them): they stand in two rows, now low, now high, so that no name meets the
 * next, and the river comes down between the middle two, past the side of each that has no name on it.
 */
export function lay(S: Sheet, count: number): Lie {
  const b = new Burin(S.seed + 2), side = Math.max(7.5, 50 / count + 1), near = Math.ceil(count / 2);
  const stops = Array.from({ length: count }, (_, k): Pt => [side + ((100 - 2 * side) * k) / (count - 1), (k % 2 === 0) === S.high ? b.r(37.5, 41) : b.r(74.5, 77)]);
  const [a, c] = [stops[near - 1], stops[near]], x = (u: number) => a[0] + (c[0] - a[0]) * u, down = a[1] < c[1];
  // (At the top it keeps clear of what is written there, to the left of it and to the right.)
  return { stops, near, river: [[61.5, -72], [59, -24], [57, -3], [x(down ? 0.8 : 0.24), 20], [x(down ? 0.66 : 0.12), 41], [x(0.42), 59], [x(down ? 0.12 : 0.7), 80], [x(down ? 0.34 : 0.5), 118]] };
}

/** A castle in the upper half of the sheet has its name over it, where the road does not go. */
export const over = (stop: Pt): boolean => stop[1] < 56;

/** The road from off the left edge as far as a castle (`to`: how many of them): level where it passes each. */
export function wayTo(stops: readonly Pt[], to: number): Pt[] {
  const all: Pt[] = [[-stops[0][0] * 0.9, stops[0][1] + 22], ...stops.slice(0, to)], out: Pt[] = [all[0]];
  for (let k = 1; k < all.length; k++) {
    const [ax, ay] = all[k - 1], [bx, by] = all[k];
    for (let j = 1; j <= 24; j++) {
      const t = j / 24, e = t * t * (3 - 2 * t);
      out.push([ax + (bx - ax) * t, ay + (by - ay) * e]);
    }
  }
  return out;
}

/** A smooth line through points. */
function through(p: readonly Pt[]): Pt[] {
  const out: Pt[] = [p[0]];
  for (let k = 1; k < p.length; k++) {
    const a = p[Math.max(0, k - 2)], b = p[k - 1], c = p[k], d = p[Math.min(p.length - 1, k + 1)];
    for (let j = 1; j <= 12; j++) {
      const t = j / 12, on = (i: 0 | 1) => 0.5 * (2 * b[i] + (c[i] - a[i]) * t + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * t * t + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * t * t * t);
      out.push([on(0), on(1)]);
    }
  }
  return out;
}

/** A roof or two and a tree. */
function hamlet(b: Burin, x: number, y: number, s: number) {
  for (const [dx, dy] of [[-15, -2], [4, 1]]) {
    const at = (u: number, v: number): Pt => [x + (dx + u) * s, y + (dy - v) * s];
    b.fill("p", [at(0, 0), at(0, 6), at(3.5, 11), at(14, 11), at(17, 6), at(17, 0)]);
    b.hatch("a", [at(3.5, 11), at(14, 11), at(17, 6), at(7, 6)], 62, 2.2);
    b.line("b", [at(7, 0), at(0, 0), at(0, 6), at(3.5, 11), at(14, 11), at(17, 6), at(17, 0), at(7, 0), at(7, 6)], false, 0).line("b", [at(3.5, 11), at(7, 6), at(17, 6)], false, 0);
  }
  b.oak(x + 29 * s, y + 2 * s, 17 * s);
}

/**
 * The map under the castles, W by H pixels, as the inside of an <svg>. `size`: how wide a castle's engraving is shown;
 * `won` and `open`: which of them are taken, and how far the road may be walked.
 */
export function roadMap(S: Sheet, W: number, H: number, size: number, won: readonly boolean[], open: number): string {
  const b = new Burin(S.seed), L = lay(S, won.length), at = ([x, y]: Pt): Pt => [(x / 100) * W, (y / 100) * H];
  const stops = L.stops.map(at), river = through(L.river.map(at)), way = wayTo(stops, stops.length);
  // First the colour: a pool of it about each castle that is ours. (By a hand of its own: the country is the same with it and without.)
  const wash = new Burin(S.seed + 5);
  stops.forEach(([x, y], k) => {
    if (won[k]) wash.blot("w land", x, y - size * 0.02, Math.min(W * 0.105, size), Math.min(H * 0.22, size * 0.64));
  });

  // The country keeps clear of the castles and their names, of the river and of the road.
  const put: Array<[number, number, number, number]> = stops.flatMap(([x, y], k): Array<[number, number, number, number]> => [[x, y - size * 0.28, size * 0.56, size * 0.42], [x, y + size * (over(L.stops[k]) ? -0.86 : 0.27), size * 0.68, size * 0.24]]);
  const near = (line: Pt[], x: number, y: number, rx: number, ry: number) => line.some(([a, c]) => Math.abs(x - a) < rx + 9 && Math.abs(y - ry * 0.4 - c) < ry + 5);
  const want = Math.round((W * H) / 27000);
  for (let k = 0, tries = 0; k < want && tries < 900; tries++) {
    const x = b.r(0, W), y = b.r(0.03, 1) * H, wood = b.r() < S.woods, s = b.r(0.8, 1.15) * Math.min(1, W / 900), rx = 44 * s, ry = 15 * s;
    if (x < rx || x > W - rx || y < ry * 1.6 || y > H - 5 || put.some(([a, c, p, q]) => Math.abs(x - a) < p + rx && Math.abs(y - ry * 0.4 - c) < q + ry) || near(river, x, y, rx, ry) || near(way, x, y, rx, ry)) continue;
    put.push([x, y, rx, ry]);
    k++;
    if (!wood) b.hill(x - 18 * s, y - 4 * s, 46 * s, 13 * s).hill(x + 14 * s, y, 56 * s, 16 * s);
    else if (k % 5 === 0) hamlet(b, x, y, s);
    else {
      const m = 4 + Math.floor(b.r(0, 3));
      for (let j = 0; j < m; j++) {
        const u = x + (j - (m - 1) / 2) * 11 * s + b.r(-2, 2), v = y - (j % 2 ? 3 * s : -2 * s);
        if (k % 3) b.fir(u, v, b.r(13, 18) * s);
        else b.oak(u, v, b.r(12, 16) * s);
      }
    }
  }
  const land = b.done();

  // The river, and the bridge where the road comes nearest to it.
  const w = path(river), wet = !S.dry && won.slice(0, L.near).every(Boolean);
  let bridge = way[0], turn = 0, best = Infinity;
  way.forEach((p, k) => {
    for (const q of river) {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < best && k > 0) (best = d), (bridge = p), (turn = Math.atan2(p[1] - way[k - 1][1], p[0] - way[k - 1][0]));
    }
  });
  const water = S.dry
    ? `<path class="bank dry" d="${w}"/><path class="bed" d="${w}"/>`
    : `<path class="bank" d="${w}"/><path class="bed" d="${w}"/><path class="shoal" d="${w}"/><path class="deep" d="${w}"/>${wet ? `<path class="wash" d="${w}"/>` : ""}`;
  const far = path(way), trod = path(wayTo(stops, Math.max(1, open)));
  return (
    `<g class="washes">${wash.done()}</g><g class="country">${land}</g><g class="river">${water}</g>` +
    `<path class="way" d="${far}"/><path class="way-in" d="${far}"/><path class="way trod" d="${trod}"/><path class="way-in" d="${trod}"/>` +
    `<g class="bridge" transform="translate(${r(bridge[0])} ${r(bridge[1])}) rotate(${r((turn * 180) / Math.PI)})"><path d="M-14-4.5h28v9h-28z"/><path d="M-15-5.5q15-3 30 0M-15 5.5q15-3 30 0M-15-8v5M15-8v5M-15 3v5M15 3v5M-8-5v8.5M0-5.5v8.5M8-5v8.5"/></g>`
  );
}
