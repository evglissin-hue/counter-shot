// Fire (phase 3 milestone 3.7): every piece of timber in the valley can catch,
// burn and come down as ash. A burning piece warms the timber it touches and,
// across a gap, whatever stands near it; the wind carries the heat, and it
// climbs. A piece that has gathered enough heat lights. What burns is gone
// when its fuel is, and what it held up falls by the castle's own support
// check: so a floor burns out from under a banner and a gate burns open.
//
// Burning pitch (a fire shell's) and a hot ball lying where it stopped are
// "spots": they burn for a while where they lie, warm timber beside them and
// put down whoever walks into them.
//
// Deterministic: whole numbers stepped four times a second, pieces in id
// order, + - * / and comparisons, and one Rng stream of its own for what a
// powder burst lights.

import { bucketAt, BUILDING_KINDS, CASTLE_SHAPE, FIRE, fuelOf, PLOTS, stoneBounds, tinder, wedgeOf, type CastleLayout, type Stone, type Tinder } from "@keepfall/content";
import { dcos, dsin, dsqrt, type Rng } from "@keepfall/core";
import type { CastleSim, Rapier } from "./castleSim";
import { EventKind, FIRE_STRIDE } from "./frame";
import { Cause, MinionState, type Minions } from "./minions";
import { NAV_GRID, type NavGrid } from "./nav";

type Emit = (kind: EventKind, a: number, b: number, c: number, d: number) => void;

/** The timber of a layout and what stands near what: worked out once. */
interface Timber {
  /** Stone ids of what burns, in id order, and each stone's place in that list (-1: it does not burn). */
  ids: Int32Array;
  at: Int32Array;
  kind: Tinder[];
  limit: Int32Array;
  full: Int32Array;
  /** Bounds as built: min xyz, max xyz. */
  box: Float32Array;
  /** Who it warms: places in the list, the share of its heat each gets in still air, and which way each lies (a unit vector along the ground). */
  off: Int32Array;
  nb: Int32Array;
  share: Float32Array;
  dx: Float32Array;
  dz: Float32Array;
  /** The castle's plot whose magazine it is part of (castle * 8 + plot), or -1. */
  magazine: Int16Array;
}

const cache = new WeakMap<CastleLayout, Timber>();
const MAGAZINE = BUILDING_KINDS.indexOf("magazine");
/** Pieces this close (m) touch. */
const TOUCH = 0.08;

/** How far apart two boxes are along the three axes (0: they overlap there). */
function gap(a: Float32Array, i: number, b: Float32Array, j: number): number {
  let s = 0;
  for (let k = 0; k < 3; k++) {
    const g = Math.max(0, a[i + k] - b[j + k + 3], b[j + k] - a[i + k + 3]);
    s += g * g;
  }
  return dsqrt(s);
}

/** How much of a burning piece's heat gets across a gap, before the wind has its say. */
function across(g: number, reach: number): number {
  if (g <= TOUCH) return 1;
  if (g >= reach) return 0;
  const k = 1 - g / reach;
  return FIRE.gap * k * k;
}

function climb(dy: number): number {
  return dy > 0.4 ? FIRE.up : dy < -0.4 ? FIRE.down : 1;
}

function timberOf(layout: CastleLayout): Timber {
  const hit = cache.get(layout);
  if (hit) return hit;
  const list = layout.stones.filter((s) => tinder(s) !== null);
  const n = list.length;
  const ids = Int32Array.from(list, (s) => s.id);
  const at = new Int32Array(layout.stones.length).fill(-1);
  const box = new Float32Array(n * 6);
  const magazine = new Int16Array(n).fill(-1);
  list.forEach((s, i) => {
    at[s.id] = i;
    box.set(stoneBounds(s, wedgeOf(layout, s)), i * 6);
    if (s.building === MAGAZINE && s.plot !== undefined) magazine[i] = s.castle * 8 + s.plot;
  });
  // Pairs within reach, by a coarse grid over the ground.
  const CELL = 6, R = FIRE.reach;
  const grid = new Map<number, number[]>();
  const cells = (i: number, pad: number, fn: (k: number) => void) => {
    for (let cx = Math.floor((box[i * 6] - pad) / CELL); cx <= Math.floor((box[i * 6 + 3] + pad) / CELL); cx++)
      for (let cz = Math.floor((box[i * 6 + 2] - pad) / CELL); cz <= Math.floor((box[i * 6 + 5] + pad) / CELL); cz++) fn((cx + 1000) * 4096 + cz + 1000);
  };
  for (let i = 0; i < n; i++)
    cells(i, 0, (k) => {
      const l = grid.get(k);
      if (l) l.push(i);
      else grid.set(k, [i]);
    });
  const nbs: number[][] = [];
  for (let i = 0; i < n; i++) {
    const near = new Set<number>();
    cells(i, R, (k) => {
      for (const j of grid.get(k) ?? []) if (j !== i) near.add(j);
    });
    const a = list[i];
    nbs.push(
      [...near]
        .filter((j) => {
          const b = list[j];
          // Two kinds of building laid out on one plot never stand there together.
          if (a.castle === b.castle && a.plot !== undefined && a.plot === b.plot && a.building !== b.building) return false;
          return gap(box, i * 6, box, j * 6) < R;
        })
        .sort((p, q) => p - q),
    );
  }
  const off = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) off[i + 1] = off[i] + nbs[i].length;
  const nb = new Int32Array(off[n]), share = new Float32Array(off[n]), dx = new Float32Array(off[n]), dz = new Float32Array(off[n]);
  for (let i = 0; i < n; i++) {
    nbs[i].forEach((j, q) => {
      const k = off[i] + q, a = list[i], b = list[j];
      nb[k] = j;
      share[k] = across(gap(box, i * 6, box, j * 6), R) * climb(b.y - a.y);
      const ex = b.x - a.x, ez = b.z - a.z, d = dsqrt(ex * ex + ez * ez);
      dx[k] = d > 0.05 ? ex / d : 0;
      dz[k] = d > 0.05 ? ez / d : 0;
    });
  }
  const t: Timber = {
    ids, at, box, off, nb, share, dx, dz, magazine,
    kind: list.map((s) => tinder(s)!),
    limit: Int32Array.from(list, (s) => FIRE.limit[tinder(s)!] * (s.slow ?? 1)),
    full: Int32Array.from(list, (s) => fuelOf(s)),
  };
  cache.set(layout, t);
  return t;
}

/** Burning pitch, or a hot ball where it lies. */
interface Spot {
  x: number;
  y: number;
  z: number;
  blaze: number;
  /** Steps it still burns, and how many it began with. */
  left: number;
  of: number;
  shot: number;
  /** A hot ball, not pitch. */
  ball: boolean;
}

export class Fire {
  private T: Timber;
  private stones: Stone[];
  /** Per piece of timber: heat gathered, how hard it burns (0: not alight), steps of fuel left, 1 when it was doused (it takes more to light), and the shot that began its fire (-1: none known). */
  readonly heat: Int32Array;
  readonly blaze: Uint8Array;
  readonly fuel: Int16Array;
  private wet: Uint8Array;
  /** Steps it burns no harder: water has just gone on it. */
  private damp: Uint8Array;
  private by: Int32Array;
  private stood: Uint8Array;
  readonly spots: Spot[] = [];
  /** Pieces alight now, per castle (2: the bridges). */
  readonly alight: [number, number, number] = [0, 0, 0];
  /** Since the start: pieces that caught, that burnt away and that were put out, per castle (2: the bridges). */
  readonly lit: [number, number, number] = [0, 0, 0];
  readonly ash: [number, number, number] = [0, 0, 0];
  readonly doused: [number, number, number] = [0, 0, 0];
  /** Is any timber warm? With nothing alight either, a step has nothing to do. */
  private warm = false;
  /** Scratch: the most heat any one burning thing gives a piece this step, that thing's shot, and what they all give it. */
  private most: Float32Array;
  private from: Int32Array;
  private sum: Float32Array;
  /** Scratch: timber that has fallen and lies about unlit (places in the list), and each one's box as it lies. */
  private heap: number[] = [];
  private lies: Float32Array;
  /** Steps each magazine's timber has burnt hard, by castle * 8 + plot. */
  private hotFor = new Uint8Array(2 * PLOTS.length);
  /** The tick it begins to rain: from then on fires catch and spread by FIRE.rain. */
  rainFrom = Infinity;
  private rain = 1;
  /** Set by the world: a magazine whose timber burns goes up. */
  ignite: ((castle: number, plot: number, shot: number) => void) | null = null;
  private b6 = new Float32Array(6);
  private close: number[] = [];

  constructor(
    private R: Rapier,
    private castle: CastleSim,
    private minions: Minions,
    private nav: NavGrid,
    private wind: { x: number; z: number },
    private rng: Rng,
    private emit: Emit,
  ) {
    this.T = timberOf(castle.layout);
    this.stones = castle.layout.stones;
    const n = this.T.ids.length;
    this.heat = new Int32Array(n);
    this.blaze = new Uint8Array(n);
    this.fuel = Int16Array.from(this.T.full);
    this.wet = new Uint8Array(n);
    this.damp = new Uint8Array(n);
    this.by = new Int32Array(n).fill(-1);
    this.stood = new Uint8Array(n).fill(1);
    this.most = new Float32Array(n);
    this.from = new Int32Array(n).fill(-1);
    this.sum = new Float32Array(n);
    this.lies = new Float32Array(n * 6);
  }

  /** How hard a piece burns now (0 to 100; 0 for what does not burn). */
  burning(id: number): number {
    const i = this.T.at[id];
    return i < 0 ? 0 : this.blaze[i];
  }

  /** Is this piece in the world at all (standing, or lying about)? */
  private there(id: number): boolean {
    return this.castle.shattered[id] === 0;
  }

  /** A piece's box as it is now: as built while it stands, round its body once it is loose. Into b6. */
  private bounds(i: number): Float32Array {
    const id = this.T.ids[i], b = this.b6;
    if (!this.castle.dynamic[id]) {
      for (let k = 0; k < 6; k++) b[k] = this.T.box[i * 6 + k];
      return b;
    }
    const s = this.stones[id], body = this.castle.bodies[id];
    const t = body.translation(), q = body.rotation();
    const xx = q.x * q.x, yy = q.y * q.y, zz = q.z * q.z, xy = q.x * q.y, xz = q.x * q.z, yz = q.y * q.z, wx = q.w * q.x, wy = q.w * q.y, wz = q.w * q.z;
    const ex = Math.abs(1 - 2 * (yy + zz)) * s.hx + Math.abs(2 * (xy - wz)) * s.hy + Math.abs(2 * (xz + wy)) * s.hz;
    const ey = Math.abs(2 * (xy + wz)) * s.hx + Math.abs(1 - 2 * (xx + zz)) * s.hy + Math.abs(2 * (yz - wx)) * s.hz;
    const ez = Math.abs(2 * (xz - wy)) * s.hx + Math.abs(2 * (yz + wx)) * s.hy + Math.abs(1 - 2 * (xx + yy)) * s.hz;
    b[0] = t.x - ex;
    b[1] = t.y - ey;
    b[2] = t.z - ez;
    b[3] = t.x + ex;
    b[4] = t.y + ey;
    b[5] = t.z + ez;
    return b;
  }

  /** The middle of a piece as it is now. */
  middle(id: number): { x: number; y: number; z: number } {
    if (!this.castle.dynamic[id]) return this.stones[id];
    return this.castle.bodies[id].translation();
  }

  // ---- What lights ----------------------------------------------------------

  /** Set a piece alight, burning at least this hard. False if it does not burn, is gone, or was alight already. */
  light(id: number, blaze: number, shot = -1): boolean {
    const i = this.T.at[id];
    if (i < 0 || !this.there(id) || this.fuel[i] <= 0) return false;
    if (this.blaze[i] > 0) {
      if (blaze > this.blaze[i]) this.blaze[i] = blaze;
      return false;
    }
    this.blaze[i] = blaze;
    this.heat[i] = this.T.limit[i];
    this.wet[i] = 0;
    this.by[i] = shot;
    const c = this.stones[id].castle;
    this.alight[c]++;
    this.lit[c]++;
    const p = this.middle(id);
    this.emit(EventKind.Lit, id, p.x, p.y, p.z);
    return true;
  }

  /** Every piece of timber in the world within r of a point, by its box, in id order: [place in the list, distance]. */
  private within(x: number, y: number, z: number, r: number): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    const T = this.T;
    for (let i = 0; i < T.ids.length; i++) {
      const id = T.ids[i];
      if (!this.there(id)) continue;
      if (!this.castle.dynamic[id]) {
        // Quickly: nowhere near.
        const o = i * 6;
        if (T.box[o] > x + r || T.box[o + 3] < x - r || T.box[o + 1] > y + r || T.box[o + 4] < y - r || T.box[o + 2] > z + r || T.box[o + 5] < z - r) continue;
      }
      const b = this.bounds(i);
      const gx = Math.max(0, b[0] - x, x - b[3]), gy = Math.max(0, b[1] - y, y - b[4]), gz = Math.max(0, b[2] - z, z - b[5]);
      const d = dsqrt(gx * gx + gy * gy + gz * gz);
      if (d <= r) out.push([i, d]);
    }
    return out;
  }

  /** A hot ball strikes a piece (-1: it only came to rest here): the timber it struck, and whatever is near, lights. */
  hotBall(x: number, y: number, z: number, struck: number, shot: number) {
    const S = FIRE.shot;
    if (struck >= 0) this.light(struck, S.blaze, shot);
    for (const [i] of this.within(x, y, z, S.near)) this.light(this.T.ids[i], S.spark, shot);
  }

  /** A hot ball has stopped: it goes on burning where it lies. */
  rest(x: number, y: number, z: number, shot: number) {
    this.spot(x, y, z, FIRE.pitch.ball, shot, true);
  }

  private spot(x: number, y: number, z: number, seconds: number, shot: number, ball = false) {
    const left = Math.round((seconds * 60) / FIRE.every);
    this.spots.push({ x, y, z, blaze: FIRE.pitch.blaze, left, of: left, shot, ball });
  }

  /** A fire shell bursts: timber round it lights, burning pitch falls about, men beside it go down. It breaks nothing. */
  shell(x: number, y: number, z: number, shot: number, tick: number) {
    const S = FIRE.shell;
    this.emit(EventKind.Flare, x, y, z, S.reach);
    for (const [i, d] of this.within(x, y, z, S.reach)) {
      if (this.T.kind[i] === "storey" && d > S.near) continue;
      this.light(this.T.ids[i], d <= S.near ? S.blaze : S.spark, shot);
    }
    // Pitch: one where it burst, the rest in a ring round it, each on whatever stands or lies under it.
    const turn = this.rng.range(0, 6.283185307179586);
    for (let k = 0; k < S.pitch; k++) {
      const a = turn + (k * 6.283185307179586) / (S.pitch - 1);
      const r = k === 0 ? 0 : S.spread * (0.45 + 0.55 * this.rng.next());
      const px = x + r * dcos(a), pz = z + r * dsin(a);
      const py = this.under(px, y + 0.6, pz);
      if (py !== null) this.spot(px, py, pz, S.seconds * (0.7 + 0.3 * this.rng.next()), shot);
    }
    for (const n of this.minions.near(x, y, z, S.men)) {
      const d = n.d + 0.3;
      this.minions.knock({ minion: n.id, vx: ((n.cx - x) / d) * 2, vy: 1.5, vz: ((n.cz - z) / d) * 2, px: x, py: y, pz: z, extra: 0.4, cause: Cause.Fire, shot }, tick);
    }
  }

  /** The height of the first standing thing under a point (masonry, timber or ground), up to 14 m down; null for none. */
  private under(x: number, y: number, z: number): number | null {
    const R = this.R;
    const hit = this.castle.world.castRay(new R.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), 14, true, R.QueryFilterFlags.ONLY_FIXED);
    return hit ? y - hit.timeOfImpact : null;
  }

  /**
   * A powder burst: some of the timber left standing near it, or thrown from it, catches. `chance` in 100 for each piece.
   * Never a keep's floors nor the mast on its roof, nor a bridge over its water: it takes a hot ball or burning pitch to light
   * those (and somebody who means to).
   */
  burst(x: number, y: number, z: number, radius: number, chance: number, shot: number) {
    for (const [i] of this.within(x, y, z, radius * FIRE.burstReach)) {
      if (this.high(this.T.ids[i]) || this.stones[this.T.ids[i]].castle === 2 || this.blaze[i] > 0) continue;
      // (5.5: a spark finds it harder to get under wet hides.)
      if (this.rng.next() * 100 < chance / (this.stones[this.T.ids[i]].slow ?? 1)) this.light(this.T.ids[i], FIRE.spark, shot);
    }
  }

  // ---- What it does ---------------------------------------------------------

  private windAt(dx: number, dz: number): number {
    const k = 1 + FIRE.wind * (dx * this.wind.x + dz * this.wind.z);
    return k < FIRE.windMin ? FIRE.windMin : k > FIRE.windMax ? FIRE.windMax : k;
  }

  /** Four times a second, after the world's step and before the nav grid looks again. */
  step(tick: number) {
    if (tick % FIRE.every !== FIRE.every - 1) return;
    this.rain = tick >= this.rainFrom ? FIRE.rain : 1;
    const T = this.T, n = T.ids.length, castle = this.castle;
    // A piece put back is new timber; one that has gone out of the world takes its fire with it.
    for (let i = 0; i < n; i++) {
      const id = T.ids[i], up = castle.dynamic[id] === 0;
      if (up && !this.stood[i]) {
        this.fuel[i] = T.full[i];
        this.heat[i] = 0;
        this.wet[i] = 0;
      }
      this.stood[i] = up ? 1 : 0;
      if (this.blaze[i] > 0 && !this.there(id)) this.out(i);
    }
    if (!this.busyNow()) {
      this.nav.setFire([]);
      return;
    }
    this.spread();
    this.burnDown();
    this.men(tick);
    this.block();
    this.magazines();
  }

  private busyNow(): boolean {
    return this.warm || this.spots.length > 0 || this.alight[0] + this.alight[1] + this.alight[2] > 0;
  }

  /** This much heat for a piece, from one burning thing (and the shot that lit it). */
  private give(j: number, heat: number, by: number) {
    this.sum[j] += heat;
    if (heat <= this.most[j]) return;
    this.most[j] = heat;
    this.from[j] = by;
  }

  /** Everything alight warms what is near it, by the wind; timber hot enough lights, and what is not warmed cools. */
  private spread() {
    const T = this.T, n = T.ids.length, castle = this.castle, heap = this.heap;
    this.most.fill(0);
    this.sum.fill(0);
    heap.length = 0;
    for (let j = 0; j < n; j++) {
      const id = T.ids[j];
      if (!castle.dynamic[id] || this.blaze[j] || this.fuel[j] <= 0 || castle.busy[id] || !this.there(id)) continue;
      this.lies.set(this.bounds(j), j * 6);
      heap.push(j);
    }
    for (let i = 0; i < n; i++) {
      const b = this.blaze[i];
      if (!b) continue;
      const id = T.ids[i], give = (FIRE.give * b) / 100, by = this.by[i];
      if (!castle.dynamic[id]) {
        for (let k = T.off[i]; k < T.off[i + 1]; k++) {
          const j = T.nb[k];
          if (this.blaze[j] || castle.dynamic[T.ids[j]]) continue;
          this.give(j, give * T.share[k] * this.windAt(T.dx[k], T.dz[k]), by);
        }
        if (heap.length) this.catching(this.bounds(i), FIRE.reach, give, by);
      } else if (!castle.busy[id]) {
        const q = this.bounds(i);
        this.catching(q, FIRE.reach, give, by);
        const x = (q[0] + q[3]) / 2, y = (q[1] + q[4]) / 2, z = (q[2] + q[5]) / 2;
        this.warmth(x, y, z, Math.max(q[3] - q[0], q[5] - q[2]) / 2, FIRE.reach, give, by);
      }
    }
    const b6 = this.b6;
    for (const s of this.spots) {
      const give = (FIRE.give * s.blaze * 1.5) / 100;
      b6[0] = b6[3] = s.x;
      b6[1] = b6[4] = s.y;
      b6[2] = b6[5] = s.z;
      this.catching(b6, FIRE.pitch.reach, give, s.shot);
      this.warmth(s.x, s.y, s.z, 0, FIRE.pitch.reach, give, s.shot);
    }
    this.warm = false;
    for (let j = 0; j < n; j++) {
      if (this.blaze[j]) continue;
      if (this.most[j] > 0) this.heat[j] += Math.floor((this.most[j] + (this.sum[j] - this.most[j]) * FIRE.more) * this.rain);
      this.heat[j] -= FIRE.cool;
      if (this.heat[j] <= 0) {
        this.heat[j] = 0;
        continue;
      }
      this.warm = true;
      if (this.heat[j] >= T.limit[j] + (this.wet[j] ? FIRE.wet : 0)) this.light(T.ids[j], FIRE.spark, this.from[j]);
    }
  }

  /** Something burning in this box warms the fallen timber that lies within `reach` of it: a heap burns like a house. */
  private catching(q: Float32Array, reach: number, give: number, by: number) {
    const L = this.lies;
    const x = (q[0] + q[3]) / 2, y = (q[1] + q[4]) / 2, z = (q[2] + q[5]) / 2;
    for (const j of this.heap) {
      const o = j * 6;
      const gx = Math.max(0, L[o] - q[3], q[0] - L[o + 3]), gz = Math.max(0, L[o + 2] - q[5], q[2] - L[o + 5]);
      if (gx >= reach || gz >= reach) continue;
      const gy = Math.max(0, L[o + 1] - q[4], q[1] - L[o + 4]);
      const w = across(dsqrt(gx * gx + gy * gy + gz * gz), reach);
      if (w <= 0) continue;
      const ex = (L[o] + L[o + 3]) / 2 - x, ez = (L[o + 2] + L[o + 5]) / 2 - z, d = dsqrt(ex * ex + ez * ez);
      this.give(j, give * w * climb((L[o + 1] + L[o + 4]) / 2 - y) * (d > 0.05 ? this.windAt(ex / d, ez / d) : 1), by);
    }
  }

  /** Something burning at a point (its own half size `r`) warms the standing timber within `reach` of it. */
  private warmth(x: number, y: number, z: number, r: number, reach: number, give: number, by: number) {
    const T = this.T, castle = this.castle;
    this.close.length = 0;
    castle.standingNear(x, y, z, r + reach + 2.5, this.close);
    for (const id of this.close) {
      const j = T.at[id];
      if (j < 0 || this.blaze[j]) continue;
      const o = j * 6;
      const gx = Math.max(0, T.box[o] - x - r, x - r - T.box[o + 3]), gy = Math.max(0, T.box[o + 1] - y, y - T.box[o + 4]), gz = Math.max(0, T.box[o + 2] - z - r, z - r - T.box[o + 5]);
      const g = dsqrt(gx * gx + gy * gy + gz * gz);
      const w = across(g, reach);
      if (w <= 0) continue;
      const s = this.stones[id];
      const ex = s.x - x, ez = s.z - z, d = dsqrt(ex * ex + ez * ez);
      this.give(j, give * w * climb(s.y - y) * (d > 0.05 ? this.windAt(ex / d, ez / d) : 1), by);
    }
  }

  /** What is alight burns harder and shorter; what has burnt through goes, and what it held up falls. */
  private burnDown() {
    const T = this.T, castle = this.castle;
    let fell = false;
    for (let i = 0; i < T.ids.length; i++) {
      if (!this.blaze[i]) continue;
      if (this.damp[i]) this.damp[i]--;
      else this.blaze[i] = Math.min(100, this.blaze[i] + FIRE.grow);
      const id = T.ids[i];
      if (--this.fuel[i] > 0 || castle.busy[id]) continue;
      const s = this.stones[id], p = this.middle(id), x = p.x, y = p.y, z = p.z;
      if (!castle.dynamic[id]) {
        if (!castle.burnt(id)) {
          // A thick floor board is charred through its first half and stands: another fire, or a shell, has the rest.
          this.out(i);
          this.fuel[i] = Math.round(T.full[i] * 0.7);
          this.wet[i] = 1;
          continue;
        }
        fell = true;
      } else {
        castle.carryOff(id);
        castle.thawAt(x, y, z, 1.6);
      }
      this.out(i);
      this.fuel[i] = 0;
      this.ash[s.castle]++;
      this.emit(EventKind.Ash, id, x, y, z);
    }
    if (fell) castle.supportNow();
    for (let k = this.spots.length - 1; k >= 0; k--) {
      const s = this.spots[k];
      if (--s.left <= 0) this.spots.splice(k, 1);
      else if (s.left < 8) s.blaze = Math.min(s.blaze, 20 + s.left * 6);
    }
  }

  /** This piece burns no more. */
  private out(i: number) {
    this.blaze[i] = 0;
    this.heat[i] = 0;
    this.alight[this.stones[this.T.ids[i]].castle]--;
  }

  /** Whoever touches something burning goes down. */
  private men(tick: number) {
    const men = this.minions.list.filter((m) => m.state === MinionState.Upright);
    if (!men.length) return;
    const T = this.T, r = FIRE.touch;
    for (let i = 0; i < T.ids.length; i++) {
      if (this.blaze[i] < FIRE.hurts) continue;
      const b = this.bounds(i);
      for (const m of men) {
        if (m.x < b[0] - r || m.x > b[3] + r || m.z < b[2] - r || m.z > b[5] + r || m.y > b[4] + 0.5 || m.y + 1.7 < b[1]) continue;
        this.scorch(m.id, (b[0] + b[3]) / 2, (b[2] + b[5]) / 2, this.by[i], tick);
      }
    }
    for (const s of this.spots) {
      if (s.blaze < FIRE.hurts) continue;
      for (const m of men) {
        const dx = m.x - s.x, dz = m.z - s.z;
        if (dx * dx + dz * dz > FIRE.pitch.men * FIRE.pitch.men || m.y > s.y + 1 || m.y + 1.7 < s.y) continue;
        this.scorch(m.id, s.x, s.z, s.shot, tick);
      }
    }
  }

  private scorch(minion: number, x: number, z: number, shot: number, tick: number) {
    const m = this.minions.list[minion];
    if (m.state !== MinionState.Upright) return;
    const ex = m.x - x, ez = m.z - z, d = dsqrt(ex * ex + ez * ez) + 0.2;
    this.minions.knock({ minion, vx: (ex / d) * 1.4, vy: 0.6, vz: (ez / d) * 1.4, px: m.x, py: m.y + 0.9, pz: m.z, extra: 0.3, cause: Cause.Fire, shot }, tick);
  }

  /** Nobody walks where something burns: those cells of the nav grid are shut until it is out. */
  private block() {
    const T = this.T, G = NAV_GRID, nav = this.nav;
    const cells = new Set<number>();
    const add = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => {
      const i0 = Math.max(0, Math.floor((x0 - G.x0) / G.cell)), i1 = Math.min(G.nx - 1, Math.floor((x1 - G.x0) / G.cell));
      const j0 = Math.max(0, Math.floor((z0 - G.z0) / G.cell)), j1 = Math.min(G.nz - 1, Math.floor((z1 - G.z0) / G.cell));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const c = j * G.nx + i, f = nav.floor[c];
          if (f < y1 + 0.35 && f + 1.7 > y0) cells.add(c);
        }
    };
    for (let i = 0; i < T.ids.length; i++) {
      if (this.blaze[i] < FIRE.hurts) continue;
      const b = this.bounds(i);
      // Less than its box: a cell counts only where a good part of it burns.
      add(b[0] + 0.15, b[2] + 0.15, Math.max(b[0] + 0.15, b[3] - 0.15), Math.max(b[2] + 0.15, b[5] - 0.15), b[1], b[4]);
    }
    for (const s of this.spots) add(s.x - 0.45, s.z - 0.45, s.x + 0.45, s.z + 0.45, s.y, s.y + 0.4);
    nav.setFire([...cells].sort((a, b) => a - b));
  }

  /** A magazine whose timber has burnt hard for a while goes up with everything in it. */
  private magazines() {
    const T = this.T;
    const hot = new Uint8Array(this.hotFor.length);
    const by = new Int32Array(this.hotFor.length).fill(-1);
    for (let i = 0; i < T.ids.length; i++) {
      const m = T.magazine[i];
      if (m < 0 || this.blaze[i] < FIRE.magazine || this.castle.dynamic[T.ids[i]]) continue;
      hot[m] = 1;
      by[m] = this.by[i];
    }
    for (let m = 0; m < hot.length; m++) {
      if (!hot[m]) {
        if (this.hotFor[m] > 0) this.hotFor[m]--;
        continue;
      }
      if (++this.hotFor[m] < FIRE.magazineSteps) continue;
      this.hotFor[m] = 0;
      this.ignite?.(Math.floor(m / 8), m % 8, by[m]);
    }
  }

  // ---- Fighting it ----------------------------------------------------------

  /**
   * The burning piece of a castle that a mason at (x, z) should throw at: near him, low and burning hard, and not one
   * others are at already (`taken`, by stone id). A magazine's timber before any other (it goes up if it burns for long), a
   * keep's floors last (`high`). -1: none.
   */
  target(castle: number, x: number, z: number, taken: readonly number[], skip: ReadonlySet<number>): number {
    const T = this.T;
    let best = -1, bs = Infinity;
    for (let i = 0; i < T.ids.length; i++) {
      if (!this.blaze[i]) continue;
      const id = T.ids[i];
      if (this.stones[id].castle !== castle || skip.has(id)) continue;
      const p = this.middle(id);
      const dx = p.x - x, dz = p.z - z;
      let s = this.high(id) ? 14 - this.blaze[i] * 0.04 : dsqrt(dx * dx + dz * dz) + Math.max(0, p.y - 3) * 0.5 - this.blaze[i] * 0.04;
      if (T.magazine[i] >= 0) s -= 12;
      for (const t of taken) if (t === id) s += 7;
      if (s < bs) {
        bs = s;
        best = id;
      }
    }
    return best;
  }

  /** Is this timber inside a keep, or on its roof (its floors and the mast): water goes up to it from the keep's door? */
  high(id: number): boolean {
    const s = this.stones[id];
    return s.part === "storey" || (s.part === "organ" && !this.castle.dynamic[id] && s.y > CASTLE_SHAPE.keepCourses * CASTLE_SHAPE.course);
  }

  /** A bucket of water on a piece. True if it is out. */
  douse(id: number): boolean {
    const i = this.T.at[id];
    if (i < 0 || !this.blaze[i]) return true;
    const p = this.middle(id);
    const w = this.stones[id].slow ? FIRE.bucket.lines : this.high(id) ? FIRE.bucket.keep : bucketAt(p.y);
    if (this.blaze[i] > w) {
      this.blaze[i] -= w;
      this.damp[i] = FIRE.bucket.damp;
      return false;
    }
    this.out(i);
    this.wet[i] = 1;
    this.doused[this.stones[id].castle]++;
    this.emit(EventKind.Doused, id, p.x, p.y, p.z);
    return true;
  }

  /** Does something burn so near this point that a man standing there would go down (or soon would)? Nobody is sent to a post like that. */
  near(x: number, y: number, z: number, r = 1.6): boolean {
    for (const s of this.spots) if ((s.x - x) * (s.x - x) + (s.z - z) * (s.z - z) < 1.4 * 1.4 && y < s.y + 1 && y + 1.8 > s.y) return true;
    if (this.alight[0] + this.alight[1] + this.alight[2] === 0) return false;
    for (let i = 0; i < this.T.ids.length; i++) {
      if (!this.blaze[i]) continue;
      const b = this.bounds(i);
      if (x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r && y < b[4] + 1 && y + 1.8 > b[1]) return true;
    }
    return false;
  }

  // ---- For the page and the hash --------------------------------------------

  /** What burns now, FIRE_STRIDE each: [stone id (-1: pitch, -2: a hot ball), x, y, z, how hard (0..1), fuel left (0..1)]. Returns the count. */
  collect(out: Float32Array): number {
    let k = 0;
    const max = Math.floor(out.length / FIRE_STRIDE), T = this.T;
    const put = (id: number, x: number, y: number, z: number, b: number, f: number) => {
      if (k >= max) return;
      out.set([id, x, y, z, b, f], k++ * FIRE_STRIDE);
    };
    for (let i = 0; i < T.ids.length; i++) {
      if (!this.blaze[i]) continue;
      const p = this.middle(T.ids[i]);
      put(T.ids[i], p.x, p.y, p.z, this.blaze[i] / 100, this.fuel[i] / T.full[i]);
    }
    for (const s of this.spots) put(s.ball ? -2 : -1, s.x, s.y, s.z, s.blaze / 100, s.left / s.of);
    return k;
  }

  /** Is it raining at this tick? */
  raining(tick: number): boolean {
    return tick >= this.rainFrom;
  }

  /** 3.7: everything alight that smokes: each burning piece where it is, and burning pitch, with how hard it burns. */
  smokes(fn: (x: number, y: number, z: number, blaze: number) => void) {
    if (this.alight[0] + this.alight[1] + this.alight[2] > 0)
      for (let i = 0; i < this.T.ids.length; i++) {
        if (!this.blaze[i]) continue;
        const p = this.middle(this.T.ids[i]);
        fn(p.x, p.y, p.z, this.blaze[i]);
      }
    for (const s of this.spots) if (!s.ball) fn(s.x, s.y, s.z, s.blaze);
  }

  hashInto(out: number[]) {
    for (let i = 0; i < this.T.ids.length; i++) {
      if (!this.blaze[i] && !this.heat[i] && !this.wet[i] && this.fuel[i] === this.T.full[i]) continue;
      out.push(i, this.heat[i], this.blaze[i], this.fuel[i], this.wet[i], this.damp[i], this.by[i]);
    }
    for (const s of this.spots) out.push(s.x, s.y, s.z, s.blaze, s.left);
    out.push(...this.hotFor, ...this.lit, ...this.ash, ...this.doused);
  }
}
