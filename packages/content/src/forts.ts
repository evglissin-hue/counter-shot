// Castles (phase 5, 5.3). Every castle stands on the same plan: a yard thirty
// metres across between four towers, a gate in the front wall, a keep behind,
// walls eight metres high, towers twelve and a keep twenty, so guns, ladders,
// household, plots and roads are where they always were. What it is built of is
// its own business, and with it how it falls:
//
// - the Square: brick on brick. Any ball makes a hole, and holes add up.
// - the Cairn: rough stones the weight of ten oxen, laid dry, and a round keep.
//   There are few of them, and one blow only cracks one: hit the same stone
//   twice and it goes, and a great deal goes with it.
// - the Timber Hold: a palisade and an oak tower. A ball goes straight through
//   it and comes out of the other side; but it burns.
//
// Here is how each is laid out, piece by piece, in castle 0's own frame (its
// middle at the origin, its gate side at z = -15), as castle.ts builds the
// Square: castle 1 is mirrored by the layout. The numbers of the plan are
// CASTLE_SHAPE's, kept here so that this file needs nothing from castle.ts at
// run time. Units: metres.

import { DPI, dcos, dsin, dsqrt, quatY } from "@keepfall/core";
import type { Mason, Quat, Stone } from "./castle";

export type FortName = "square" | "cairn" | "hold" | "rigged";
export const FORT_NAMES: FortName[] = ["square", "cairn", "hold", "rigged"];
/** Is it built of whole trees? */
export const ofLogs = (f: FortName) => f === "hold" || f === "rigged";

export interface Fort {
  name: FortName;
  /** On the page. */
  title: string;
  /** What it asks of whoever is outside it, in a line. */
  blurb: string;
  /** The sizes of wedge its rings are laid of, each at its own place in the layout's list (CastleLayout.wedges). */
  rings: ReadonlyArray<{ ring: number; rIn: number; rOut: number; count: number; height: number }>;
  /** What most of it is, for the painter and for whatever hangs on a wall. */
  fabric: "brick" | "boulder" | "timber";
  build(b: Mason): void;
}

const T = 15, COURSE = 0.5, GAP = 0.004, WALL = 2.0, WALL_TOP = 8, TOWER_TOP = 12, TOWER_R = 3.6, KEEP_TOP = 20, KEEP_HALF = 5, KEEP_Z = 4;
const GATE_HALF = 2, GATE_TOP = 5, STOREYS = [7, 13.5, KEEP_TOP];
const WALL_COURSE = WALL_TOP / COURSE, TOWER_COURSE = TOWER_TOP / COURSE, KEEP_COURSE = KEEP_TOP / COURSE;
/** Walls end just inside the towers. */
const END = T - (TOWER_R - 0.13);
const IDENTITY: Quat = [0, 0, 0, 1];
const courseAt = (y: number) => Math.floor(y / COURSE + 0.01);

type Piece = Omit<Stone, "id" | "castle" | "grounded" | "shade" | "shape" | "q"> & { q?: Quat };
const lay = (b: Mason, p: Piece) => b.add({ ...p, shape: "box", q: p.q ?? IDENTITY });

/** The four walls: which way each runs, where its middle line is and which way is out. */
const WALLS = [
  { along: "x", at: -T, out: -1 },
  { along: "x", at: T, out: 1 },
  { along: "z", at: -T, out: -1 },
  { along: "z", at: T, out: 1 },
] as const;
type WallLine = (typeof WALLS)[number];

/** A box in a wall: from a to b along it, y0 to y1, and across it from the middle line (positive: outwards). */
function inWall(b: Mason, w: WallLine, a0: number, a1: number, y0: number, y1: number, c0: number, c1: number, p: Partial<Piece>) {
  const ha = (a1 - a0) / 2 - GAP, hy = (y1 - y0) / 2 - GAP, hc = (c1 - c0) / 2 - GAP;
  const a = (a0 + a1) / 2, c = w.at + w.out * ((c0 + c1) / 2), y = (y0 + y1) / 2;
  const at = { part: "wall" as const, material: "stone" as const, course: courseAt(y0), hy, y, ...p };
  return w.along === "x" ? lay(b, { ...at, hx: ha, hz: hc, x: a, z: c }) : lay(b, { ...at, hx: hc, hz: ha, x: c, z: a });
}

/** Battlements where the Square has them (so nothing stands before a gun that did not before): `piece` lays what is there. */
function battlements(from: number, to: number, piece: (a0: number, a1: number) => void) {
  const pitch = 1.8, span = to - from, n = Math.max(1, Math.floor((span + 0.8) / pitch)), start = from + (span - (n * pitch - 0.8)) / 2;
  for (let i = 0; i < n; i++) piece(start + i * pitch, start + i * pitch + 1);
}

/** The two leaves of a gate. */
function leaves(b: Mason) {
  for (const side of [-1, 1]) lay(b, { part: "gate", material: "wood", hx: GATE_HALF / 2 - GAP, hy: GATE_TOP / 2 - GAP, hz: 0.15, x: side * (GATE_HALF / 2), y: GATE_TOP / 2, z: -T - 0.4, course: 0 });
}

// ---------------------------------------------------------------------------
// The Cairn

/** A great stone takes two blows, and a blast gets half as far into it. */
const ROCK = { material: "stone", look: "boulder", tough: 2, hard: 1.15 } as const;
/** The heights of the layers of its walls (m): the heaviest at the foot. Five metres of them make the gate's height. */
const LAYERS = [1.5, 1.5, 1, 1, 1, 1, 1];

/** A layer of a wall in great stones: some right through it, most in two leaves, no two of a length. */
function rough(b: Mason, w: WallLine, from: number, to: number, y0: number, y1: number) {
  let a = from;
  while (to - a > 0.4) {
    const left = to - a, through = b.rng.next() < 0.35;
    let len = through ? 0.95 + b.rng.next() * 0.5 : 1.5 + b.rng.next() * 1.1;
    // The last one takes what is left, and none is left with a sliver.
    if (left - len < 1) len = left < 2.9 ? left : left / 2;
    if (through) inWall(b, w, a, a + len, y0, y1, -WALL / 2, WALL / 2, ROCK);
    else {
      const seam = (b.rng.next() - 0.5) * 0.3;
      inWall(b, w, a, a + len, y0, y1, seam, WALL / 2 - b.rng.next() * 0.06, ROCK);
      inWall(b, w, a, a + len, y0, y1, -WALL / 2 + b.rng.next() * 0.06, seam, ROCK);
    }
    a += len;
  }
}

/** A ring of great wedges a metre high, each layer half a stone on from the last. */
function ring(b: Mason, part: "tower" | "keep", cx: number, cz: number, index: number, rc: number, count: number, hy: number, top: number, more: (y: number) => Partial<Piece>) {
  const step = (2 * DPI) / count;
  for (let k = 0; k * 2 * hy < top - 0.01; k++) {
    const y = (2 * k + 1) * hy, turn = (k & 1) === 1 ? step / 2 : 0;
    for (let i = 0; i < count; i++) {
      const a = i * step + turn;
      b.add({ part, material: "stone", look: "boulder", shape: "wedge", ring: index, hx: 0, hy: hy - GAP, hz: 0, x: cx + rc * dcos(a), y, z: cz + rc * dsin(a), q: quatY(DPI / 2 - a), course: courseAt(y - hy), ...more(y) });
    }
  }
}

/** Standing stones round a rim. */
function standing(b: Mason, cx: number, cz: number, r: number, n: number, y: number, course: number, more: Partial<Piece> = {}) {
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * 2 * DPI, h = 0.7 + b.rng.next() * 0.55;
    lay(b, { part: "merlon", material: "stone", look: "boulder", hx: 0.44, hy: h / 2 - GAP, hz: 0.27, x: cx + r * dcos(a), y: y + h / 2, z: cz + r * dsin(a), q: quatY(DPI / 2 - a), course, ...more });
  }
}

/** Timber floors across a round keep: boards cut to the ring. */
function roundFloors(b: Mason, rIn: number, tough: number) {
  const n = 6, wide = rIn * 0.9, bw = (2 * wide) / n;
  for (const y of STOREYS) for (let k = 0; k < n; k++) {
    const z = -wide + bw * (k + 0.5), edge = Math.abs(z) + bw / 2;
    lay(b, { part: "storey", material: "wood", hx: dsqrt(rIn * rIn - edge * edge) - 0.02, hy: 0.15 - GAP, hz: bw / 2 - GAP, x: 0, y: y - 0.15, z: KEEP_Z + z, course: courseAt(y) - 1, tough });
  }
}

const CAIRN_TOWER = { ring: 1, rIn: 2.1, rOut: TOWER_R, count: 12, height: 1 }, CAIRN_KEEP = { ring: 2, rIn: 3, rOut: KEEP_HALF, count: 16, height: 1 };
const middle = (r: { rIn: number; rOut: number }) => (r.rIn + r.rOut) / 2;

function cairn(b: Mason) {
  let y = 0;
  for (const h of LAYERS) {
    for (const w of WALLS) {
      // The front wall opens at the gate, between two stones set on end, under one great lintel.
      const post = GATE_HALF + 1.2;
      if (w.along === "x" && w.at < 0 && y < GATE_TOP) {
        rough(b, w, -END, -post, y, y + h);
        rough(b, w, post, END, y, y + h);
      } else if (w.along === "x" && w.at < 0 && y < GATE_TOP + 0.5) {
        rough(b, w, -END, -post - 0.3, y, y + h);
        inWall(b, w, -post - 0.3, post + 0.3, y, y + h, -WALL / 2, WALL / 2, { ...ROCK, tough: 3 });
        rough(b, w, post + 0.3, END, y, y + h);
      } else rough(b, w, -END, END, y, y + h);
    }
    y += h;
  }
  for (const s of [-1, 1]) inWall(b, WALLS[0], s < 0 ? -GATE_HALF - 1.2 : GATE_HALF, s < 0 ? -GATE_HALF : GATE_HALF + 1.2, 0, GATE_TOP, -WALL / 2, WALL / 2, { ...ROCK, tough: 3 });
  for (const w of WALLS) battlements(-END, END, (a0, a1) => inWall(b, w, a0, a1, WALL_TOP, WALL_TOP + 0.7 + b.rng.next() * 0.5, 0.42, 1, { ...ROCK, tough: undefined, part: "merlon", course: WALL_COURSE }));
  leaves(b);
  for (const [x, z] of [[-T, -T], [T, -T], [-T, T], [T, T]] as const) {
    ring(b, "tower", x, z, CAIRN_TOWER.ring, middle(CAIRN_TOWER), CAIRN_TOWER.count, 0.5, TOWER_TOP, () => ({ tough: 2, hard: 1.15 }));
    standing(b, x, z, TOWER_R - 0.34, 9, TOWER_TOP, TOWER_COURSE);
  }
  ring(b, "keep", 0, KEEP_Z, CAIRN_KEEP.ring, middle(CAIRN_KEEP), CAIRN_KEEP.count, 0.5, KEEP_TOP, (y) => ({ tough: 2, hard: y < STOREYS[0] ? 5 : 3 }));
  roundFloors(b, CAIRN_KEEP.rIn, 2);
  standing(b, 0, KEEP_Z, KEEP_HALF - 0.36, 12, KEEP_TOP, KEEP_COURSE, { hard: 2 });
}

// ---------------------------------------------------------------------------
// The Timber Hold

const LOGS = { material: "wood", look: "log" } as const;
/** How thick its logs are, the palisade's and the towers'. */
const POLE = 0.6, BEAM = 0.5;
/** The joints of its upright poles: no two neighbours are cut at one height (m). */
const JOINTS = [[2.9, 5.4], [2, 4.6], [3.4, 5.9], [2.5, 5]];
const WALK = 0.24;

/** A palisade: two rows of poles on end, planks across their heads to walk on, stakes before whoever does. */
function palisade(b: Mason, w: WallLine, LOG: Partial<Piece> & { material: "wood" }) {
  const head = WALL_TOP - WALK, gated = w.along === "x" && w.at < 0, sill = GATE_TOP + POLE;
  // The front wall is three runs: the poles over the gate stand on a beam, and the beam on the poles beside it.
  const runs = gated ? [[-END, -GATE_HALF], [-GATE_HALF, GATE_HALF], [GATE_HALF, END]] : [[-END, END]];
  let i = 0, post = 0;
  runs.forEach(([from, to], r) => {
    const n = Math.round((to - from) / POLE), step = (to - from) / n, over = gated && r === 1;
    if (gated && r === 0) post = step;
    for (let k = 0; k < n; k++, i++) {
      const a0 = from + k * step, a1 = a0 + step, by = gated && ((r === 0 && k === n - 1) || (r === 2 && k === 0));
      for (const [row, c0, c1] of [[0, 0.35, 0.95], [1, -0.95, -0.35]] as const) {
        const [j0, j1] = JOINTS[(i + row * 2) % JOINTS.length];
        const cuts = over ? [sill, head] : by ? [0, j0, GATE_TOP] : [0, j0, j1, head];
        for (let t = 0; t + 1 < cuts.length; t++) inWall(b, w, a0, a1, cuts[t], cuts[t + 1], c0, c1, LOG);
        if (by) inWall(b, w, a0, a1, sill, head, c0, c1, LOG);
      }
      inWall(b, w, a0, a1, head, WALL_TOP, -WALL / 2, WALL / 2, { ...LOG, look: undefined });
    }
  });
  if (gated) for (const [c0, c1] of [[0.35, 0.95], [-0.95, -0.35]] as const) inWall(b, w, -GATE_HALF - post, GATE_HALF + post, GATE_TOP, sill, c0, c1, LOG);
  battlements(-END, END, (a0) => {
    for (let k = 0; k < 2; k++) inWall(b, w, a0 + k * 0.5, a0 + k * 0.5 + 0.5, WALL_TOP, WALL_TOP + 0.95 + b.rng.next() * 0.25, 0.42, 0.92, { ...LOG, part: "merlon", course: WALL_COURSE });
  });
}

/** A square tower of logs laid crosswise, each side cut in two or three, the cuts never over one another. */
function crib(b: Mason, part: "tower" | "keep", cx: number, cz: number, half: number, top: number, cuts: ReadonlyArray<ReadonlyArray<number>>, LOG: Partial<Piece> & { material: "wood" }, over: (course: number) => Partial<Piece>) {
  const courses = Math.ceil(top / COURSE - 0.01);
  for (let c = 0; c < courses; c++) {
    const more = over(c);
    const y0 = c * COURSE, y1 = Math.min(top, y0 + COURSE), xFirst = (c & 1) === 0, share = cuts[c % cuts.length];
    for (const along of ["x", "z"] as const) {
      const long = (along === "x") === xFirst, h = long ? half : half - BEAM;
      const at = [-1, ...share, 1];
      for (const s of [-1, 1]) for (let k = 0; k + 1 < at.length; k++) {
        const flip = s < 0 ? 1 : -1, a0 = flip > 0 ? at[k] * h : -at[k + 1] * h, a1 = flip > 0 ? at[k + 1] * h : -at[k] * h;
        const ha = (a1 - a0) / 2 - GAP, mid = (a0 + a1) / 2, off = s * (half - BEAM / 2), hb = BEAM / 2 - GAP, hy = (y1 - y0) / 2 - GAP, y = (y0 + y1) / 2;
        lay(b, along === "x" ? { part, ...LOG, hx: ha, hy, hz: hb, x: cx + mid, y, z: cz + off, course: c, ...more } : { part, ...LOG, hx: hb, hy, hz: ha, x: cx + off, y, z: cz + mid, course: c, ...more });
      }
    }
  }
}

/** Stakes round the head of a square tower, with a gap in the middle of each side. */
function stakes(b: Mason, cx: number, cz: number, half: number, y: number, course: number, LOG: Partial<Piece> & { material: "wood" }) {
  const off = half - 0.28;
  for (const along of ["x", "z"] as const) for (const s of [-1, 1]) for (const a of [-0.86, -0.7, -0.38, 0.38, 0.7, 0.86]) {
    if (along === "z" && Math.abs(a) > 0.8) continue;
    const h = 0.85 + b.rng.next() * 0.3, p = a * (half - 0.25);
    lay(b, { part: "merlon", ...LOG, hx: 0.24, hy: h / 2 - GAP, hz: 0.24, x: along === "x" ? cx + p : cx + s * off, y: y + h / 2, z: along === "x" ? cz + s * off : cz + p, course });
  }
}

/** How good its timber is: what a ball does to its towers and its keep (hard, by the course), and how much longer than dry wood it takes to light. */
interface Timber {
  tower: number;
  keep: number;
  foot: number;
  slow: number;
}
/** What Reeve Twigg cut down and stood on end: dry, and in a hurry. */
const DRY_WOOD: Timber = { tower: 1, keep: 1, foot: 1, slow: 1 };
/**
 * 5.5: what the nation of rope lives in, and has to last a battle: green oak, pegged and lashed, wet hides nailed over it. A ball
 * takes as much of its keep as of a brick one. Fire takes its time to get hold of it, and then it has it.
 */
export const GREEN_OAK: Timber = { tower: 1.25, keep: 2.6, foot: 4.8, slow: 2.6 };

function hold(b: Mason, wood: Timber) {
  const LOG = { ...LOGS, ...(wood.slow > 1 ? { slow: wood.slow } : {}) };
  const hard = (h: number): Partial<Piece> => (h > 1 ? { hard: h } : {});
  for (const w of WALLS) palisade(b, w, LOG);
  leaves(b);
  const half = TOWER_R - 0.14, deck = TOWER_TOP - WALK;
  for (const [x, z] of [[-T, -T], [T, -T], [-T, T], [T, T]] as const) {
    crib(b, "tower", x, z, half, deck, [[-0.2], [0.24], [-0.02]], LOG, () => hard(wood.tower));
    // Its floor: planks from side to side on the top logs.
    for (let k = 0; k < 7; k++) {
      const w = (2 * half) / 7;
      lay(b, { part: "tower", ...LOG, look: undefined, hx: half - GAP, hy: WALK / 2 - GAP, hz: w / 2 - GAP, x, y: TOWER_TOP - WALK / 2, z: z - half + w * (k + 0.5), course: TOWER_COURSE - 1 });
    }
    stakes(b, x, z, half, TOWER_TOP, TOWER_COURSE, LOG);
  }
  crib(b, "keep", 0, KEEP_Z, KEEP_HALF, KEEP_TOP, [[-0.4, 0.3], [-0.28, 0.38], [-0.34, 0.2]], LOG, (c) => hard(c * COURSE < STOREYS[0] - 0.01 ? wood.foot : wood.keep));
  const inner = KEEP_HALF - BEAM, bw = (2 * inner) / 6;
  for (const y of STOREYS) for (let k = 0; k < 6; k++) lay(b, { part: "storey", ...LOG, hx: inner - GAP, hy: 0.15 - GAP, hz: bw / 2 - GAP, x: 0, y: y - 0.15, z: KEEP_Z - inner + bw * (k + 0.5), course: courseAt(y) - 1, tough: 2 });
  stakes(b, 0, KEEP_Z, KEEP_HALF, KEEP_TOP, KEEP_COURSE, LOG);
}

export const FORTS: Record<FortName, Fort> = {
  square: { name: "square", title: "The Square", blurb: "Brick on brick: any ball makes a hole, and holes add up", rings: [], fabric: "brick", build: () => {} },
  cairn: { name: "cairn", title: "The Cairn", blurb: "Great rough stones: one blow cracks one, the second fetches it out, and a good deal with it", rings: [CAIRN_TOWER, CAIRN_KEEP], fabric: "boulder", build: cairn },
  hold: { name: "hold", title: "The Timber Hold", blurb: "Logs on end: a ball goes straight through, and it burns like a bonfire", rings: [], fabric: "timber", build: (b) => hold(b, DRY_WOOD) },
  rigged: { name: "rigged", title: "The Timber Hold", blurb: "Green oak under wet hides, lashed and guyed: it takes a ball as well as brick does, and fire badly", rings: [], fabric: "timber", build: (b) => hold(b, GREEN_OAK) },
};
