// How the nation of rope has rigged its Timber Hold (the fort `rigged`;
// rigging.ts draws it): like a ship. Shrouds with their ratlines from the keep's head down
// to the front wall, stays to the side walls and the back towers and from the
// signal mast to the front ones, a spar on each front tower to hoist by, coils
// hung on whatever has a nail in it, and old sails for a roof or a fender.
// Everything hangs between two pieces of the castle or more, each known by its
// stone: with one of them gone it falls from there and hangs by the other.
// Nothing crosses the gate, the keep's front or a gun's field of fire, and the
// ball does not know that it is there.
//
// Here is where it all goes, how a rope hangs and how it falls. Pure, so Node
// can test it.
//
// Places are in a castle's own frame: x as it is, `d` how deep into the castle
// from its middle (the front wall at -15, the keep's middle at 4).

import { CASTLE_SHAPE, valleyHeight, type CastleLayout, type Part, type Stone } from "@keepfall/content";
import type { Rider } from "./riders";

/** What a thing is made of: rope tarred black that always stands, rope that runs, oak, iron, sacking. */
export const TARRED = 0, HEMP = 1, OAK = 2, IRON = 3, SACK = 4;

/** Something on a rope: how far along it (0 to 1), how long and how thick (m). A block, mostly. */
export interface Bead {
  at: number;
  long: number;
  r: number;
  tone: number;
}

/** A rope from one place to another (by number, in `holds`), or hanging free from one (`b` -1). */
export interface Line {
  castle: 0 | 1;
  a: number;
  b: number;
  /** Its length against the straight way (1: taut); of one that hangs free its length (m). */
  long: number;
  r: number;
  tone: number;
  beads: Bead[];
  /** What is on the end of one that hangs free. */
  load: "hook" | "bundle" | null;
}

/** A ratline: across from one shroud to the next, so far down both. */
export interface Rung {
  castle: 0 | 1;
  a: number;
  b: number;
  at: number;
}

/** A sail, by what holds its corners: the two at its head and the two at its foot, left and right. */
export interface Sail {
  castle: 0 | 1;
  corners: [number, number, number, number];
  /** Its width and depth (m), and how much cloth there is for it (1: stretched flat). */
  w: number;
  h: number;
  full: number;
}

/** A spar or a post: its half length along its own y, and how thick it is. */
export interface Spar extends Rider {
  castle: 0 | 1;
  half: number;
  r: number;
}

/** A coil hung up: its own +z looks out from what it hangs on. `size` 1: a metre high. */
export interface Coil extends Rider {
  castle: 0 | 1;
  size: number;
}

export interface Rigging {
  holds: Rider[];
  lines: Line[];
  rungs: Rung[];
  sails: Sail[];
  spars: Spar[];
  coils: Coil[];
}

type V3 = [number, number, number];
const STRAIGHT = [0, 0, 0, 1] as const;

/** The pieces a rope may be made fast to. */
const FAST: ReadonlySet<Part> = new Set<Part>(["wall", "tower", "merlon", "keep", "storey", "organ"]);

/** Everything there is for the castles of this layout that are rigged. */
export function rigUp(layout: CastleLayout): Rigging {
  const S = CASTLE_SHAPE, out: Rigging = { holds: [], lines: [], rungs: [], sails: [], spars: [], coils: [] };
  for (const castle of [0, 1] as const) {
    if (layout.forts[castle] !== "rigged") continue;
    const cz = layout.castleZ[castle], in_ = castle === 0 ? 1 : -1, mine = layout.stones.filter((s) => s.castle === castle && FAST.has(s.part));
    const world = (x: number, y: number, d: number): V3 => [x, y, cz + in_ * d];
    /** The piece at a place, or the nearest to it. */
    const piece = (p: V3, parts: readonly Part[]): Stone => {
      let best: Stone | null = null, far = Infinity;
      for (const s of mine) {
        if (!parts.includes(s.part)) continue;
        const q = Math.hypot(Math.max(0, Math.abs(p[0] - s.x) - s.hx), Math.max(0, Math.abs(p[1] - s.y) - s.hy), Math.max(0, Math.abs(p[2] - s.z) - s.hz));
        if (q < far) {
          far = q;
          best = s;
        }
      }
      return best!;
    };
    /** As somebody who rides on `s`. (Every log of a hold lies square to the world.) */
    const on = (s: Stone, p: V3) => ({ stone: s.id, x: p[0] - s.x, y: p[1] - s.y, z: p[2] - s.z });
    const hold = (x: number, y: number, d: number, ...parts: Part[]): number => {
      const p = world(x, y, d);
      return out.holds.push({ ...on(piece(p, parts), p), q: STRAIGHT }) - 1;
    };
    const line = (a: number, b: number, long: number, r: number, tone = TARRED, beads: Bead[] = []) => out.lines.push({ castle, a, b, long, r, tone, beads, load: null }) - 1;
    /** Two blocks with the fall between them, near the foot of a stay: what it is set up with. */
    const tackle = (at: number, apart: number): Bead[] => [
      { at, long: 0.34, r: 0.13, tone: OAK },
      { at: at + apart / 2, long: 0.9, r: 0.075, tone: HEMP },
      { at: at + apart, long: 0.34, r: 0.13, tone: OAK },
    ];
    /** A spar from one place to another, on the piece that is at `foot`. */
    const spar = (foot: V3, head: V3, r: number, ...parts: Part[]): { s: Stone; head: V3 } => {
      const a = world(...foot), b = world(...head), s = piece(a, parts), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz);
      // (From straight up to the way it leans.)
      const w = 1 + dy / l, k = Math.hypot(dz / l, dx / l, w);
      out.spars.push({ ...on(s, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]), q: [dz / l / k, 0, -dx / l / k, w / k], castle, half: l / 2, r });
      return { s, head: b };
    };
    /** Made fast to something that stands on a stone already known. */
    const upon = (s: Stone, p: V3): number => out.holds.push({ ...on(s, p), q: STRAIGHT }) - 1;

    const K = S.keepHalf, top = S.keepCourses * S.course, walk = S.wallTop, T = S.half, head = S.towerCourses * S.course, edge = T - S.wallThick / 2;
    const mast = mine.find((s) => s.organ === 2 && s.hx > 0.5) ?? null;
    /** The tower at the back that has no bell on it. */
    const free = castle === 0 ? -1 : 1;

    for (const s of [-1, 1]) {
      // The shrouds: four from each front corner of the keep's head, spread along the wall walk, and the ratlines across them.
      const shrouds = [0, 1, 2, 3].map((i) => line(hold(s * (K - 0.02), top - 0.28 - 0.09 * i, S.keepZ - K + 0.02 + 0.2 * i, "keep"), hold(s * (6.35 + 1.62 * i), walk + 0.02, -edge + 0.03, "wall"), 1.002, 0.042, TARRED, [{ at: 0.955, long: 0.3, r: 0.1, tone: OAK }]));
      for (let k = 0; k < 9; k++) for (let i = 0; i < 3; i++) out.rungs.push({ castle, a: shrouds[i], b: shrouds[i + 1], at: 0.17 + k * 0.088 });
      // Stays to the side wall, to the tower behind, and forward to the tower in front.
      line(hold(s * (K + 0.02), top - 0.3, S.keepZ - 1.4, "keep"), hold(s * (edge - 0.02), walk + 0.02, -0.2, "wall"), 1.006, 0.045, TARRED, tackle(0.84, 0.09));
      line(hold(s * (K + 0.02), top - 0.3, S.keepZ + 1.6, "keep"), hold(s * (edge - 0.02), walk + 0.02, 7.2, "wall"), 1.006, 0.045, TARRED, tackle(0.84, 0.09));
      line(hold(s * (K - 0.05), top - 0.3, S.keepZ + K - 0.05, "keep"), hold(s * (T - 2.75), head + 0.72, T - 2.95, "merlon"), 1.008, 0.045, TARRED, tackle(0.8, 0.1));
      line(hold(s * (K - 0.05), top - 0.85, S.keepZ - K + 0.02, "keep"), hold(s * (T - 2.75), head + 0.72, -T + 2.95, "merlon"), 1.008, 0.045, TARRED, tackle(0.8, 0.1));
      if (mast) {
        const m: V3 = [mast.x + s * (mast.hx - 0.08), mast.y, mast.z];
        line(upon(mast, m), hold(s * (T - 2.95), head + 0.8, -T + 2.75, "merlon"), 1.002, 0.036);
      }

      // Each front tower is guyed to two pegs in the turf outside it. (A peg goes with the lowest log of its tower.)
      for (const [fore, x, d] of [[-1, 25.2, -T - 6.4], [1, 26, -T + 1.2]] as const) {
        const [px, , pz] = world(s * x, 0, d), y = valleyHeight(px, pz), foot = piece(world(s * (T + 3.2), 0.2, -T), ["tower"]);
        out.spars.push({ ...on(foot, [px + s * 0.06, y + 0.12, pz]), q: [0, 0, -s * 0.2, 0.98], castle, half: 0.42, r: 0.07 });
        line(hold(s * (T + 3.44), head - 0.55, -T + fore * 2.9, "tower"), upon(foot, [px, y + 0.3, pz]), 1.004, 0.045, TARRED, tackle(0.8, 0.09));
      }

      // A spar on the front tower, leaning out over the outside: its lift, a guy to the wall, and the fall with its hook, or with what came up last.
      const d = spar([s * (T + 2.55), head - 0.05, -T + 3.12], [s * (T + 7.3), head + 5.5, -T + 4.3], 0.15, "tower"), tip = (dy: number, along = 0): number => upon(d.s, [d.head[0] - s * along, d.head[1] + dy, d.head[2]]);
      line(tip(-0.02), hold(s * (K + 0.02), top - 0.5, S.keepZ - 3.6, "keep"), 1.005, 0.036, HEMP, tackle(0.06, 0.07));
      line(tip(-0.06), hold(s * (T + 0.66), walk + 0.9, -4.1, "merlon"), 1.01, 0.03, HEMP);
      const drop = s < 0 ? 6.6 : 7.6;
      for (const k of [-1, 0, 1]) out.lines.push({ castle, a: tip(-0.16, 0.05 + 0.07 * k), b: -1, long: drop + (k ? -0.28 : 0), r: 0.026, tone: HEMP, beads: k ? [] : [{ at: 0.045, long: 0.4, r: 0.15, tone: OAK }, { at: 0.95, long: 0.42, r: 0.16, tone: OAK }], load: k ? null : s * free < 0 ? "hook" : "bundle" });

      // Old sails: one over the front wall for a fender, one over the walk of the side wall, for whoever stands there in the rain.
      const x0 = s * 9.02, out_ = T + S.wallThick / 2;
      sail([hold(x0 - 1.78, walk + 1.06, -out_ - 0.0, "merlon"), hold(x0 + 1.78, walk + 1.0, -out_ - 0.0, "merlon"), hold(x0 - 1.7, 5.5, -out_ - 0.02, "wall"), hold(x0 + 1.74, 5.3, -out_ - 0.02, "wall")], 3.56, 3.6, 1.012);
      const posts = [-7.6, -2.4].map((at) => spar([s * (edge + 0.16), walk - 0.1, at], [s * (edge + 0.1), walk + 2.5, at], 0.07, "wall"));
      sail([upon(posts[0].s, posts[0].head), upon(posts[1].s, posts[1].head), hold(s * (T + 0.72), walk + 1.02, -7.7, "merlon"), hold(s * (T + 0.72), walk + 1.02, -2.3, "merlon")], 5.3, 2.25, 1.03);
    }
    // One over the tower that has no bell, for whoever sleeps there.
    {
      const bx = free * T, posts = [-2.95, 2.95].map((at) => spar([bx + at, head - 0.05, T - 3.05], [bx + at, head + 3.3, T - 3.1], 0.085, "tower"));
      sail([upon(posts[0].s, posts[0].head), upon(posts[1].s, posts[1].head), hold(bx - 3.1, head + 0.95, T + 3.25, "merlon"), hold(bx + 3.1, head + 0.95, T + 3.25, "merlon")], 6, 6.9, 1.03);
    }
    // And one in the yard, off the wall on the side that has no crane.
    {
      const posts = [-5.0, 0.7].map((at) => spar([-edge + 2.55, 0, at], [-edge + 2.6, 4.2, at], 0.08, "wall"));
      sail([hold(-edge + 0.03, 6.1, -5.1, "wall"), hold(-edge + 0.03, 6.1, 0.8, "wall"), upon(posts[0].s, posts[0].head), upon(posts[1].s, posts[1].head)], 5.8, 3.2, 1.025);
    }

    // Coils, where there was a nail: on both faces of the front wall, on the towers, on the keep.
    const coil = (x: number, y: number, d: number, nx: number, nd: number, size: number, part: Part) => {
      const p = world(x, y, d), yaw = Math.atan2(nx, nd * in_);
      out.coils.push({ ...on(piece(p, [part]), [p[0] + nx * 0.02, p[1], p[2] + nd * in_ * 0.02]), q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], castle, size });
    };
    const face = T + S.wallThick / 2 - 0.05, tower = S.towerOut - 0.14;
    for (const s of [-1, 1]) {
      coil(s * 5.35, 7.35, -face, 0, -1, 1, "wall");
      coil(s * 6.25, 7.1, -face, 0, -1, 0.86, "wall");
      coil(s * (T - 1.75), 11.2, -T - tower, 0, -1, 1.1, "tower");
      coil(s * (T + 1.85), 10.9, -T - tower, 0, -1, 0.95, "tower");
      coil(s * 3.35, 18.2, S.keepZ - K, 0, -1, 1.25, "keep");
      coil(s * 4.25, 13.1, S.keepZ - K, 0, -1, 1.05, "keep");
      coil(s * (T + tower), 10.8, -T + 1.3, s, 0, 1.1, "tower");
      coil(s * K, 12.6, S.keepZ + 0.7, s, 0, 1.2, "keep");
      coil(s * 9.6, 5.6, -T + S.wallThick / 2 - 0.05, 0, 1, 1, "wall");
      coil(s * 10.7, 5.2, -T + S.wallThick / 2 - 0.05, 0, 1, 0.85, "wall");
    }

    function sail(corners: [number, number, number, number], w: number, h: number, full: number) {
      out.sails.push({ castle, corners, w, h, full });
    }
  }
  return out;
}

// --- how it hangs, and how it falls ------------------------------------------------------------

/** Nodes of a rope; of a sail across and down. */
export const ROPE_NODES = 10, SAIL_ACROSS = 7, SAIL_DOWN = 6;
/** A piece that has moved so far (m) has let go of what was fast to it, and so has one burnt as black as this. */
const LOST = 0.32, BURNT = 0.92;
/** How long something that has come loose goes on moving (s), and how long what has nothing left to hang by lies about. */
const SETTLES = 7, LIES = 16;

/** A net of nodes with links between them, held at some: a rope or a sail. Still while nothing happens to what holds it. */
export class Web {
  readonly n: number;
  /** x, y, z of each node now and a moment ago. */
  readonly at: Float32Array;
  private readonly was: Float32Array;
  private readonly links: number[] = [];
  /** Which node is held by which hold, and whether it still is. */
  readonly pins: Array<{ node: number; hold: number; on: boolean }>;
  /** Seconds it will still move, and how long it has had nothing to hang by. */
  private awake = 0;
  private loose = 0;
  /** It has gone from the picture. */
  gone = false;

  constructor(readonly castle: 0 | 1, n: number, pins: ReadonlyArray<readonly [node: number, hold: number]>, private readonly shape: (at: Float32Array) => void) {
    this.n = n;
    this.at = new Float32Array(n * 3);
    this.was = new Float32Array(n * 3);
    this.pins = pins.map(([node, hold]) => ({ node, hold, on: true }));
  }

  link(a: number, b: number, rest: number) {
    this.links.push(a, b, rest);
  }

  /** As it was rigged. */
  rig() {
    this.shape(this.at);
    this.was.set(this.at);
    this.awake = this.loose = 0;
    this.gone = false;
    for (const p of this.pins) p.on = true;
  }

  /** Let it find how it hangs, from where its nodes are now. */
  relax(steps: number) {
    for (let k = 0; k < steps; k++) this.step(1 / 60, null);
    this.was.set(this.at);
  }

  /**
   * A frame. `holds`: where each hold is now (x, y, z, and how far that is from where it was built; 9: lost). True when it has
   * moved (its picture must be drawn anew).
   */
  update(dt: number, holds: Float32Array, ground: (x: number, z: number) => number): boolean {
    let all = true, lost = false, moved = false;
    for (const p of this.pins) {
      const o = p.hold * 4, home = holds[o + 3] < LOST;
      if (!home) all = false;
      if (!p.on) {
        lost = true;
        continue;
      }
      if (!home) {
        p.on = false;
        lost = moved = true;
        continue;
      }
      const k = p.node * 3, dx = holds[o] - this.at[k], dy = holds[o + 1] - this.at[k + 1], dz = holds[o + 2] - this.at[k + 2];
      if (dx * dx + dy * dy + dz * dz > 1e-4) {
        this.at[k] = this.was[k] = holds[o];
        this.at[k + 1] = this.was[k + 1] = holds[o + 1];
        this.at[k + 2] = this.was[k + 2] = holds[o + 2];
        moved = true;
      }
    }
    if (lost && all) {
      // The masons have put it all back: somebody has been up there with a rope.
      this.rig();
      return true;
    }
    if (moved) this.awake = SETTLES;
    if (!this.pins.some((p) => p.on)) {
      if (this.gone) return false;
      this.loose += dt;
      if (this.loose > LIES) return (this.gone = true);
    }
    if (this.awake <= 0 || dt <= 0) return moved;
    this.awake -= dt;
    const steps = Math.min(4, Math.max(1, Math.round(dt * 60)));
    for (let k = 0; k < steps; k++) this.step(Math.min(dt / steps, 1 / 30), ground);
    return true;
  }

  private step(dt: number, ground: ((x: number, z: number) => number) | null) {
    const { at, was, links, n } = this, g = -9.81 * dt * dt;
    for (let i = 0; i < n * 3; i++) {
      const v = (at[i] - was[i]) * 0.985;
      was[i] = at[i];
      at[i] += v + (i % 3 === 1 ? g : 0);
    }
    const held = (k: number) => this.pins.some((p) => p.on && p.node === k);
    for (let round = 0; round < 6; round++)
      for (let l = 0; l < links.length; l += 3) {
        const a = links[l] * 3, b = links[l + 1] * 3, rest = links[l + 2], dx = at[b] - at[a], dy = at[b + 1] - at[a + 1], dz = at[b + 2] - at[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        // (Rope and cloth pull; they do not push.)
        if (d <= rest) continue;
        const fa = held(links[l]) ? 0 : 1, fb = held(links[l + 1]) ? 0 : 1, k = (d - rest) / d / (fa + fb || 1);
        for (const [q, f, s] of [[a, fa, 1], [b, fb, -1]] as const) {
          if (!f) continue;
          at[q] += dx * k * s;
          at[q + 1] += dy * k * s;
          at[q + 2] += dz * k * s;
        }
      }
    for (const p of this.pins) if (p.on) for (let c = 0; c < 3; c++) at[p.node * 3 + c] = was[p.node * 3 + c];
    if (ground)
      for (let i = 0; i < n * 3; i += 3) {
        const y = ground(at[i], at[i + 2]) + 0.05;
        if (at[i + 1] > y) continue;
        at[i + 1] = y;
        // It stays where it lies.
        was[i] += (at[i] - was[i]) * 0.6;
        was[i + 2] += (at[i + 2] - was[i + 2]) * 0.6;
      }
  }
}

/** Where each hold is now, from its rider's numbers (x, y, z, shade and the turn: riders.ts) against how it was built: into `out`, four to a hold. */
export function readHolds(now: ArrayLike<number>, built: ArrayLike<number>, wear: ArrayLike<number>, n: number, out: Float32Array) {
  for (let i = 0; i < n; i++) {
    const a = i * 8, o = i * 4, x = now[a], y = now[a + 1], z = now[a + 2], off = Math.hypot(x - built[a], y - built[a + 1], z - built[a + 2]);
    out[o] = x;
    out[o + 1] = y;
    out[o + 2] = z;
    out[o + 3] = y < -400 || wear[i * 4 + 1] > BURNT ? 9 : off;
  }
}

/** A rope as a web: from its first hold to its second, sagging by as much as it is too long, or straight down. `place`: where a hold was built. */
export function ropeWeb(l: Line, place: (hold: number) => V3): Web {
  const N = ROPE_NODES, a = place(l.a), b: V3 = l.b < 0 ? [a[0], a[1] - l.long, a[2]] : place(l.b), far = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const sag = l.b < 0 ? 0 : far * Math.sqrt((3 * (l.long - 1)) / 8);
  const web = new Web(l.castle, N, l.b < 0 ? [[0, l.a]] : [[0, l.a], [N - 1, l.b]], (at) => {
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      at[i * 3] = a[0] + (b[0] - a[0]) * t;
      at[i * 3 + 1] = a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t);
      at[i * 3 + 2] = a[2] + (b[2] - a[2]) * t;
    }
  });
  web.rig();
  for (let i = 0; i + 1 < N; i++) web.link(i, i + 1, Math.hypot(web.at[i * 3 + 3] - web.at[i * 3], web.at[i * 3 + 4] - web.at[i * 3 + 1], web.at[i * 3 + 5] - web.at[i * 3 + 2]) * 1.001);
  return web;
}

/** A sail as a web: nodes in rows from its head down, left to right, let hang once so that it bellies as cloth does. */
export function sailWeb(s: Sail, place: (hold: number) => V3): Web {
  const A = SAIL_ACROSS, D = SAIL_DOWN, n = A * D, c = s.corners.map(place), id = (i: number, j: number) => j * A + i;
  let hung: Float32Array | null = null;
  const web: Web = new Web(s.castle, n, [[id(0, 0), s.corners[0]], [id(A - 1, 0), s.corners[1]], [id(0, D - 1), s.corners[2]], [id(A - 1, D - 1), s.corners[3]]], (at) => {
    if (hung) {
      at.set(hung);
      return;
    }
    for (let j = 0; j < D; j++) for (let i = 0; i < A; i++) for (let q = 0; q < 3; q++) {
      const u = i / (A - 1), v = j / (D - 1);
      at[id(i, j) * 3 + q] = (c[0][q] * (1 - u) + c[1][q] * u) * (1 - v) + (c[2][q] * (1 - u) + c[3][q] * u) * v;
    }
  });
  web.rig();
  const gap = (p: number, q: number) => Math.hypot(web.at[p * 3] - web.at[q * 3], web.at[p * 3 + 1] - web.at[q * 3 + 1], web.at[p * 3 + 2] - web.at[q * 3 + 2]);
  const join = (p: number, q: number) => web.link(p, q, gap(p, q) * s.full);
  for (let j = 0; j < D; j++) for (let i = 0; i < A; i++) {
    if (i + 1 < A) join(id(i, j), id(i + 1, j));
    if (j + 1 < D) join(id(i, j), id(i, j + 1));
    if (i + 1 < A && j + 1 < D) {
      join(id(i, j), id(i + 1, j + 1));
      join(id(i + 1, j), id(i, j + 1));
    }
  }
  web.relax(90);
  hung = web.at.slice();
  return web;
}

/** A place along a rope (0 to 1): into `out`, and the way it runs there (three more). */
export function along(at: Float32Array, n: number, t: number, out: Float32Array | number[]) {
  const u = Math.min(0.9999, Math.max(0, t)) * (n - 1), i = Math.floor(u), f = u - i, a = i * 3;
  for (let q = 0; q < 3; q++) {
    out[q] = at[a + q] + (at[a + 3 + q] - at[a + q]) * f;
    out[q + 3] = at[a + 3 + q] - at[a + q];
  }
}

/** A cut across something long and round: where along its rope, how far from there (m, in the world's axes: what hangs on its end), how thick, and what it is. */
export interface Cut {
  at: number;
  off: readonly [number, number, number];
  r: number;
  tone: number;
}

/** The cuts a rope is drawn by: thin from end to end, thick where a block is, and at its foot whatever it has hold of. */
export function cutsOf(l: Line, far: number): Cut[] {
  // (Two blocks that are nearly together share what is between them.)
  const out: Cut[] = [], put = (at: number, r: number, tone: number, off: readonly [number, number, number] = [0, 0, 0]) => out.push({ at: Math.max(at, out.length ? out[out.length - 1].at : 0), off, r, tone });
  const beads = [...l.beads].sort((a, b) => a.at - b.at), steps = l.b < 0 ? 4 : 9;
  const marks = Array.from({ length: steps + 1 }, (_v, k) => k / steps).filter((t) => !beads.some((b) => Math.abs(t - b.at) < (b.long / 2 / far) * 1.3));
  let k = 0;
  const plain = (until: number) => {
    while (k < marks.length && marks[k] <= until) put(marks[k++], l.r, l.tone);
  };
  for (const b of beads) {
    const h = b.long / 2 / far;
    plain(b.at - h);
    put(b.at - h, l.r, l.tone);
    put(b.at - h * 0.98, b.r * 0.6, b.tone);
    put(b.at - h * 0.6, b.r, b.tone);
    put(b.at + h * 0.6, b.r, b.tone);
    put(b.at + h * 0.98, b.r * 0.6, b.tone);
    put(b.at + h, l.r, l.tone);
  }
  plain(1);
  if (l.load === "hook") {
    for (const [y, z, r] of [[-0.05, 0, 0.05], [-0.2, 0, 0.05], [-0.34, 0.06, 0.055], [-0.52, 0.1, 0.062], [-0.68, 0.02, 0.066], [-0.72, -0.14, 0.06], [-0.62, -0.27, 0.048], [-0.46, -0.3, 0.03], [-0.38, -0.29, 0.004]] as const) put(1, r, IRON, [0, y, z]);
  } else if (l.load === "bundle") {
    for (const [y, r] of [[-0.05, 0.03], [-0.34, 0.05], [-0.42, 0.13], [-0.62, 0.34], [-0.95, 0.52], [-1.3, 0.55], [-1.6, 0.42], [-1.76, 0.18], [-1.78, 0.01]] as const) put(1, r, r > 0.1 || y < -1.7 ? SACK : HEMP, [0, y, 0]);
  }
  return out;
}
