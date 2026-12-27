// The giants of a match (phase 5, 5.4): who they are, where they go and what
// becomes of them. Each is a Giant (giant.ts): fifteen bodies in the match's
// own world, with nothing behind them but his orders. He comes round his own
// castle, joins the road, wades the stream beside the bridge, takes the
// enemy's wall apart and goes through, and from the yard he throws stones at
// the keep until it comes down. What stops him is what is done to his bodies:
// there is no health to take away.
//
// Deterministic: giants think in the order they came; + - * / and what the
// engine says, in the engine's own order.

import { GIANT_DUTY, GIANT_HURT, GIANT_PARTS, GIANT_RIDE, GIANT_SLOT, GIANT_THROW, giantWay, ROUTE_NAMES, SLOTS_PER_CASTLE, WEAPONS, type Emplacement, type GiantWay } from "@keepfall/content";
import { dcos, dsin, dsqrt } from "@keepfall/core";
import type { CastleSim, Rapier } from "./castleSim";
import type { Thrown } from "./engines";
import { EventKind } from "./frame";
import { Giant, GiantMode, yawTo, type Ground } from "./giant";
import { MinionState, type Minions } from "./minions";

/** What a Giant event tells (its second number, with the part struck times 32 where there is one). */
export const enum GiantNews {
  /** He has stood up from behind his castle. */
  Comes = 0,
  /** A foot has come down (its place follows). */
  Step = 1,
  /** A part of him was struck (how hard, in thousands of N s). */
  Struck = 2,
  /** A leg gave: down on that knee. He is up again. He falls. He lies still. */
  Knee = 3,
  Up = 4,
  Falls = 5,
  Lies = 6,
  /** He sets to work on a wall. He is through it. He stands before the keep, and starts to throw stones at it. */
  Wall = 7,
  Through = 8,
  Keep = 9,
  /** The heap he left has sunk away. */
  Gone = 10,
}

export const enum GiantPhase {
  Way = 0,
  Wall = 1,
  Yard = 2,
  Keep = 3,
  /** Nothing left for him to do: he stands there. */
  Done = 4,
  Dead = 5,
}

export interface Tall {
  id: number;
  team: 0 | 1;
  g: Giant;
  road: GiantWay;
  phase: GiantPhase;
  /** His collision bit while he moves (0: his heap has none of its own any more). */
  bit: number;
  /** As last told: steps taken, how he stood, how much of the last look at his blows has been told. */
  steps: number;
  mode: GiantMode;
  /** The rest of his way, while he stands for whoever rides him (null: he is going his own). */
  halted: Array<{ x: number; z: number }> | null;
  /** When he came, and when he fell (-1). */
  came: number;
  fell: number;
  /** Stones he has thrown at the keep. */
  pelted: number;
  /** He stands before the gate until his brother is through with the wall. */
  waits: boolean;
  /** For how long he has been on his way from the hole to his place in the yard (ticks). */
  slow: number;
}

/** Whoever sits on a giant's shoulder (one to a side): which giant that is, or would be; is he up there; where he looks; the throw he has asked for; and for how many ticks yet the giant stands for him. */
interface Seat {
  t: Tall | null;
  on: boolean;
  yaw: number;
  asked: { yaw: number; charge: number } | null;
  stands: number;
}

const SHOULDER = WEAPONS.giant;

const TURN = 6.283185307179586;
/** How far apart two bearings are (rad, 0 to half a turn). */
function apart(a: number, b: number): number {
  let d = a - b;
  while (d > TURN / 2) d -= TURN;
  while (d < -TURN / 2) d += TURN;
  return d < 0 ? -d : d;
}

/** How far from him a boulder comes down (m) that he throws so hard (0 to 1), onto ground as high as what he stands on, with no wind. */
export function giantThrows(charge: number): number {
  const v = SHOULDER.minSpeed + (SHOULDER.speed - SHOULDER.minSpeed) * charge, up = v * dsin(GIANT_RIDE.loft), on = v * dcos(GIANT_RIDE.loft);
  return (on * (up + dsqrt(up * up + 2 * 9.81 * GIANT_THROW.from[1]))) / 9.81 + GIANT_THROW.from[2];
}
/** How hard he has to be asked (0 to 1) for that far (m). */
export function giantAsk(range: number): number {
  let a = 0, b = 1;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (giantThrows(m) < range) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/** Per giant: [id, team, mode, torn, phase, is his captain on his shoulder, has he a boulder in his hand, 1 to spare], fifteen parts of [x, y, z, qx, qy, qz, qw], how far each is cracked (0 to 1), and the boulder in his hand or at his feet: [x, y, z, is there one]. */
export const GIANT_STRIDE = 8 + GIANT_PARTS.length * 8 + 4;

const BITS = [0x0020, 0x0040, 0x0080, 0x0100];
/** A heap is ground like any other: everything lies on it, whatever its own giant's bit was. */
const HEAP = 0x0001ffff;

const HOLDS = GIANT_PARTS.map((p) => GIANT_HURT.holds[p.name.replace(/[LR]$/, "") as keyof typeof GIANT_HURT.holds]);

export class Giants {
  readonly list: Tall[] = [];
  /** How many have come and fallen, by side. */
  readonly sent: [number, number] = [0, 0];
  readonly fallen: [number, number] = [0, 0];
  private next = 0;
  private others: Minions["list"] = [];
  private readonly seats: [Seat, Seat] = [0, 1].map(() => ({ t: null, on: false, yaw: 0, asked: null, stands: 0 })) as [Seat, Seat];
  private left: Thrown[] = [];

  constructor(
    private R: Rapier,
    private castle: CastleSim,
    private minions: Minions,
    private ground: Ground,
    private emit: (kind: EventKind, a: number, b: number, c: number, d: number) => void,
  ) {}

  /** On his feet, or down on a knee: how many of a side's. */
  alive(team: 0 | 1): number {
    let n = 0;
    for (const t of this.list) if (t.team === team && t.g.mode < GiantMode.Dead) n++;
    return n;
  }

  /** Is there room in the world for one more? (Four at once, on their feet or falling; a heap takes nobody's place.) */
  get room(): boolean {
    return BITS.some((b) => !this.list.some((t) => t.bit === b));
  }

  /** One of a side's goes down a road, `on` of its points behind him already (null: there is no room for another now). */
  send(team: 0 | 1, route: number, tick: number, on = 0): Tall | null {
    const bit = BITS.find((b) => !this.list.some((t) => t.bit === b));
    if (bit === undefined) return null;
    const road = giantWay(team, ROUTE_NAMES[route] ?? "centre");
    const at = on > 0 ? road.way[on - 1] : road.from;
    const g = new Giant(this.R, this.castle.world, this.ground, at.x, at.z, road.from.yaw, this.castle, bit);
    g.walk(road.way.slice(on));
    const t: Tall = { id: this.next++, team, g, road, phase: GiantPhase.Way, bit, steps: 0, mode: GiantMode.Up, halted: null, came: tick, fell: -1, pelted: 0, waits: false, slow: 0 };
    this.list.push(t);
    this.sent[team]++;
    this.emit(EventKind.Giant, t.id, GiantNews.Comes, at.x, at.z);
    return t;
  }

  /** The giant a collider is of, and which part of him (null: nobody's). */
  of(handle: number): { t: Tall; part: number } | null {
    for (const t of this.list) {
      const part = t.g.own.get(handle);
      if (part !== undefined) return { t, part };
    }
    return null;
  }

  // ---- Riding one ----

  /** Is there one of this side's that somebody could sit on now? (On his way to the wall, on his feet or on a knee; at work he has no time for it.) */
  ready(team: 0 | 1): boolean {
    return this.seats[team].t !== null;
  }

  /** The one it is (null: none). */
  carrier(team: 0 | 1): Tall | null {
    return this.seats[team].t;
  }

  /** Who sits up there now, and where he looks. The place itself (`e`) goes where the giant goes. */
  ride(team: 0 | 1, on: boolean, yaw: number, e: Emplacement) {
    const s = this.seats[team];
    if (s.t && (s.t.phase !== GiantPhase.Way || s.t.g.mode >= GiantMode.Dead)) s.t = null;
    if (!s.t) {
      s.t = this.list.find((t) => t.team === team && t.phase === GiantPhase.Way && t.g.mode < GiantMode.Dead) ?? null;
      s.asked = null;
      s.stands = 0;
    }
    s.on = on && s.t !== null;
    s.yaw = yaw;
    if (!s.t) return;
    if (!s.on) {
      s.asked = null;
      s.stands = 0;
    }
    const p = s.t.g.middle;
    e.x = p.x;
    e.z = p.z;
    e.y = this.ground.heightAt(p.x, p.z) + GIANT_RIDE.up;
  }

  /** His captain has a mind to throw something: he stands, and gets himself a stone. */
  halt(team: 0 | 1, yaw: number) {
    const s = this.seats[team];
    if (!s.t || !s.on) return;
    s.stands = GIANT_RIDE.stands;
    s.yaw = yaw;
  }

  /** His captain says throw: that way, and so hard (0 to 1). False: there is nobody to say it to. */
  ask(team: 0 | 1, yaw: number, charge: number): boolean {
    const s = this.seats[team];
    if (!s.t || !s.on) return false;
    s.asked = { yaw, charge };
    s.stands = GIANT_RIDE.stands;
    s.yaw = yaw;
    return true;
  }

  /** What has left a giant's hand in this tick (after `before`). */
  flung(): Thrown[] {
    const out = this.left;
    this.left = [];
    return out;
  }

  /** His captain wants something thrown: he stands, turns to where his captain looks, keeps a boulder in his hand and throws it when he is told to. */
  private carry(t: Tall, s: Seat) {
    const g = t.g;
    if (g.mode !== GiantMode.Up) return;
    if (!t.halted) {
      // (Where he was going, for later.)
      t.halted = g.ahead.map((q) => ({ x: q.x, z: q.z }));
      g.walk([]);
    }
    const a = s.asked, want = a ? a.yaw : s.yaw;
    if (a && g.ready) {
      const v = SHOULDER.minSpeed + (SHOULDER.speed - SHOULDER.minSpeed) * a.charge, flat = v * dcos(GIANT_RIDE.loft);
      if (g.hurl(flat * dsin(a.yaw), v * dsin(GIANT_RIDE.loft), flat * dcos(a.yaw))) s.asked = null;
      else g.face(want);
    } else if (!g.engaged && (g.loaded || !g.load()) && apart(want, g.heading) > GIANT_RIDE.nudge) g.face(want);
  }

  /** Before the world's step: his orders, and everything his muscles do. */
  before() {
    for (const t of this.list) {
      const s = this.seats[t.team];
      if (s.t === t && s.on && s.stands > 0) {
        this.carry(t, s);
        // (He gives his captain time from when he has a stone to throw, and is not asked for it already.)
        if (!s.asked && !t.g.engaged && t.g.mode === GiantMode.Up) s.stands--;
      } else if (t.halted && t.g.mode === GiantMode.Up && !t.g.engaged) {
        // Nobody has anything more to say: he lets his stone drop and walks on.
        t.g.walk(t.halted);
        t.halted = null;
      } else if (!t.halted) this.order(t);
      t.g.before();
      const h = t.g.thrown;
      if (h) this.left.push({ emplacement: (t.team === 1 ? 0 : SLOTS_PER_CASTLE) + GIANT_SLOT, auto: false, bits: [{ x: h.x, y: h.y, z: h.z, vx: h.vx, vy: h.vy, vz: h.vz }], past: t.bit | (t.bit << 4) });
    }
  }

  private order(t: Tall) {
    const g = t.g, R = t.road;
    if (g.mode !== GiantMode.Up) return;
    if (t.phase === GiantPhase.Way) {
      const e = R.way[R.way.length - 1];
      // One at a time: what a giant pulls out of a wall comes down on whoever is beside him. The next one stands before the gate until that is over.
      if (g.ahead.length <= 2 && this.list.some((o) => o !== t && o.team === t.team && o.phase === GiantPhase.Wall && o.g.mode < GiantMode.Dead)) {
        if (!t.waits) g.walk([{ x: t.id % 2 ? 5 : -5, z: e.z + (e.z - R.wall.z) }]);
        t.waits = true;
        return;
      }
      if (t.waits) {
        t.waits = false;
        g.walk([e]);
        return;
      }
      // Near the last of his points already: he goes on to the wall without a stop.
      const dx = e.x - g.middle.x, dz = e.z - g.middle.z;
      if (g.route.length || dx * dx + dz * dz > 16) return;
      g.breach(R.wall.x, R.wall.z, R.wall.yaw, R.yard);
      t.phase = GiantPhase.Wall;
      this.emit(EventKind.Giant, t.id, GiantNews.Wall, R.wall.x, R.wall.z);
    } else if (t.phase === GiantPhase.Wall) {
      if (g.job) return;
      t.phase = GiantPhase.Yard;
      if (this.list.some((o) => o !== t && o.team === t.team && (o.phase === GiantPhase.Yard || o.phase === GiantPhase.Keep) && o.g.mode < GiantMode.Dead)) {
        // There is only room for one of them in the yard: the other throws from the hole he has made.
        t.road = { ...R, yard: R.yard.slice(0, 1) };
        g.walk(t.road.yard);
      }
      this.emit(EventKind.Giant, t.id, GiantNews.Through, R.wall.x, R.wall.z);
    } else if (t.phase === GiantPhase.Yard) {
      const e = R.yard[R.yard.length - 1], dx = e.x - g.middle.x, dz = e.z - g.middle.z;
      if (g.route.length || dx * dx + dz * dz > 4) {
        // He cannot get over what lies in the hole: then he throws from where he stands.
        if (++t.slow < GIANT_DUTY.patience) return;
        g.walk([]);
      }
      t.phase = GiantPhase.Keep;
      this.emit(EventKind.Giant, t.id, GiantNews.Keep, R.keep.x, R.keep.z);
    } else if (t.phase === GiantPhase.Keep) this.pelt(t);
  }

  /** In the yard: he breaks a stone out of the ground and throws it at the keep's foot, and the next one a little further along, and so on. */
  private pelt(t: Tall) {
    const g = t.g, K = t.road.keep, D = GIANT_DUTY;
    if (g.engaged) return;
    const [a, up] = D.marks[t.pelted % D.marks.length], y = this.ground.heightAt(K.x, K.z) + up, x = K.x + a, want = yawTo(K.x - g.middle.x, K.z - g.middle.z);
    if (!g.loaded) {
      if (!g.load()) g.face(want);
      return;
    }
    const from = g.leaves(), dx = x - from.x, dz = K.z - from.z, d = dsqrt(dx * dx + dz * dz), T = d / D.pelts;
    if (g.hurl((dx / d) * D.pelts, (y - from.y) / T + 4.905 * T, (dz / d) * D.pelts)) t.pelted++;
    else g.face(want);
  }

  /** A ball has met this collider in the step: true if it was a giant's (the ball goes on as he lets it). */
  ball(slot: number, handle: number): boolean {
    const hit = this.of(handle), ball = this.castle.balls[slot];
    if (!hit || !ball.alive) return hit !== null;
    const on = hit.t.g.struck(hit.part, { x: ball.vx, y: ball.vy, z: ball.vz }, ball.body.linvel(), ball.body.mass(), ball.body.translation());
    ball.body.setLinvel(on, true);
    return true;
  }

  /** A powder burst, as many times as strong as a shell's. */
  burst(x: number, y: number, z: number, strength: number) {
    for (const t of this.list) t.g.burst(x, y, z, strength);
  }

  /** After the world's step: his feet, his falls, and the men he gets. */
  after(tick: number) {
    for (const t of this.list) {
      const g = t.g;
      if (t.phase === GiantPhase.Dead && g.mode === GiantMode.Still) continue;
      g.after();
      this.sweep(t, tick);
      for (let k = 0; k + 4 < g.blows.length; k += 5) this.emit(EventKind.Giant, t.id, GiantNews.Struck + 32 * g.blows[k], g.blows[k + 1] / 1000, 0);
      g.blows.length = 0;
      if (g.steps !== t.steps) {
        t.steps = g.steps;
        const f = g.bodies[g.stance ? 14 : 11].translation();
        this.emit(EventKind.Giant, t.id, GiantNews.Step, f.x, f.z);
      }
      if (g.mode !== t.mode) {
        const was = t.mode;
        t.mode = g.mode;
        const at = g.middle;
        if (g.mode === GiantMode.Kneel) this.emit(EventKind.Giant, t.id, GiantNews.Knee, at.x, at.z);
        else if (g.mode === GiantMode.Up) this.emit(EventKind.Giant, t.id, GiantNews.Up, at.x, at.z);
        else if (was < GiantMode.Dead) {
          t.phase = GiantPhase.Dead;
          t.fell = tick;
          this.fallen[t.team]++;
          this.emit(EventKind.Giant, t.id, GiantNews.Falls, at.x, at.z);
        }
        if (g.mode === GiantMode.Still) {
          // A heap of stone: his bit is free for the next.
          for (const c of g.colliders) c.setCollisionGroups(HEAP);
          t.bit = 0;
          this.emit(EventKind.Giant, t.id, GiantNews.Lies, at.x, at.z);
        }
      }
    }
    let heaps = 0;
    for (const t of this.list) if (t.bit === 0) heaps++;
    if (heaps > GIANT_DUTY.heaps) {
      const k = this.list.findIndex((t) => t.bit === 0), t = this.list[k];
      t.g.free();
      this.list.splice(k, 1);
      this.emit(EventKind.Giant, t.id, GiantNews.Gone, t.g.middle.x, t.g.middle.z);
    }
  }

  /** The men too near him: the other side's he treads down without noticing; his own keep from under his feet while he is on them. */
  private sweep(t: Tall, tick: number) {
    const g = t.g, all = this.minions.list, spare = g.mode < GiantMode.Dead, c = g.middle;
    this.others.length = 0;
    for (const m of all) {
      if (m.state !== MinionState.Upright) continue;
      const dx = m.x - c.x, dz = m.z - c.z;
      if (dx * dx + dz * dz > 81) continue;
      if (spare && m.team === t.team) this.minions.yielding(m);
      else this.others.push(m);
    }
    g.sweep(Object.assign(Object.create(this.minions) as Minions, { list: this.others }), tick, t.team);
  }

  hashInto(out: number[]) {
    out.push(this.next, this.sent[0], this.sent[1], this.fallen[0], this.fallen[1], this.list.length);
    for (const s of this.seats) out.push(s.t ? s.t.id : -1, s.on ? 1 : 0, s.asked ? 1 : 0, s.asked?.yaw ?? 0, s.asked?.charge ?? 0, s.stands);
    for (const t of this.list) {
      out.push(t.id, t.team, t.phase, t.bit, t.came, t.fell, t.halted ? t.halted.length : -1, t.pelted, t.waits ? 1 : 0, t.slow, t.road.yard.length);
      t.g.hashInto(out);
    }
  }

  /** For the page (GIANT_STRIDE): how many. */
  collect(out: Float32Array): number {
    let n = 0;
    for (const t of this.list) {
      const o = n * GIANT_STRIDE;
      if (o + GIANT_STRIDE > out.length) break;
      out[o] = t.id;
      out[o + 1] = t.team;
      out[o + 2] = t.g.mode;
      out[o + 3] = t.g.torn;
      out[o + 4] = t.phase;
      out[o + 5] = this.seats[t.team].t === t && this.seats[t.team].on ? 1 : 0;
      out[o + 6] = t.g.loaded ? 1 : 0;
      out[o + 7] = 0;
      const at = t.g.collect(out, o + 8);
      for (let i = 0; i < GIANT_PARTS.length; i++) out[at + i] = Math.min(1, t.g.cracks[i] / HOLDS[i]);
      const b = t.g.boulder?.translation(), last = at + GIANT_PARTS.length;
      out[last] = b ? b.x : 0;
      out[last + 1] = b ? b.y : 0;
      out[last + 2] = b ? b.z : 0;
      out[last + 3] = b ? 1 : 0;
      n++;
    }
    return n;
  }
}
