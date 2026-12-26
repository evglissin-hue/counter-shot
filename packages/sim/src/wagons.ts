// The wagons on the pay roads (phase 5, 5.2). Each is a cart behind two oxen
// that rolls along its road to its castle's gate, where its load goes up the
// wall on a rope; then it leaves, empty, round the back. While it rolls it is
// moved along its line; what happens to it is the physics': a shot breaks it
// into its planks and wheels and what lay on it rolls away, a burst close by
// throws it, and if it comes down on its wheels it goes on, else its load is on
// the road. Soldiers who reach the other side's wagon turn it round and take it
// home over the bridge; it is still a cart on a road, and can be shot, or taken
// back. The oxen are never hurt. They bolt, up the road and into the hills.
//
// Deterministic: wagons in the order they set out, men in id order, + - * / and
// core's sine and square root; bodies are made and removed in a fixed order.

import { KEG, Load, PAY, payLines, Unit, UNITS, valleyHeight, WAGON, WAGON_FRAME, WAGON_HITS, WAGON_LOAD, type BurstDef, type WagonBitDef } from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt } from "@keepfall/core";
import type { Rapier } from "./castleSim";
import { Action, climbing, type Army } from "./army";
import { EventKind } from "./frame";
import { MinionState, Role, isWorker, yawOf, type Minion, type Minions } from "./minions";
import { navCell, navWalkable, type NavGrid } from "./nav";
import type { Steer } from "./specialists";

type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;

export const enum CartState {
  /** On its way (or waiting for whoever is driving it off to come up). */
  Roll = 0,
  /** Somebody of the other side has hold of it. */
  Held = 1,
  /** Being turned round. */
  Turn = 2,
  /** At a gate, its load on the rope. */
  Unload = 3,
  /** Thrown: the physics has it until it lies still. */
  Loose = 4,
}

/** What a Wagon event tells (its second number). */
export const enum CartNews {
  /** Set out. */
  Out = 0,
  /** Unloaded at its own gate. */
  Home = 1,
  /** The other side has hold of it. */
  Held = 2,
  /** It is theirs now, and on its way to them; or its own side has it back. */
  Taken = 3,
  Back = 4,
  /** Broken up. */
  Smashed = 5,
  /** On its side, its load on the road. */
  Over = 6,
  /** Unloaded at the other side's gate. */
  Robbed = 7,
}

/** One stretch of a wagon's way: along a line from s0 to s1 (metres from its start), forwards or back. */
interface Leg {
  line: Line;
  from: number;
  to: number;
}

/** A line with the distance of each of its points from the first. */
interface Line {
  p: Float64Array;
  at: Float64Array;
  len: number;
}

export interface Cart {
  id: number;
  /** Whose pay it is, and who has it now (where it goes). */
  castle: 0 | 1;
  team: 0 | 1;
  load: Load;
  state: CartState;
  legs: Leg[];
  leg: number;
  /** Where its front axle is on that leg (metres from the line's start). */
  s: number;
  /** Speed (m/s), distance rolled (m), and ticks in this state. */
  v: number;
  roll: number;
  t: number;
  /** Its middle, the ground under its axles, and the way it points. */
  x: number;
  z: number;
  front: number;
  rear: number;
  yaw: number;
  /** The way it is turned to (while it turns). */
  turnTo: number;
  /** How far off its line it was put back on the road after being thrown: it eases in. */
  offX: number;
  offZ: number;
  /** Ticks with nobody beside it, once it has been taken. */
  lone: number;
  /** Fighting men of each side who have hold of it, and who are about. */
  hold: [number, number];
  near: [number, number];
  /** Men of each side who go with it or for it this tick. */
  with: [number, number];
  body: Body;
  handles: number[];
  /** Ticks it has lain still, once thrown. */
  still: number;
  /** Its load has been spilt. */
  spilt: boolean;
}

interface Bit {
  kind: number;
  body: Body | null;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/** What is left of a wagon. */
interface Wreck {
  id: number;
  at: number;
  bits: Bit[];
}

/** An ox on the run. */
interface Ox {
  id: number;
  legs: Leg[];
  leg: number;
  s: number;
  side: number;
  x: number;
  z: number;
  yaw: number;
  run: number;
}

/** The whole cart, lying on its side: a piece of a wreck like the others (its own kind, after content's). */
export const BIT_CART = 6;

/** Wagons: [id, castle, team, Load, CartState, x, y, z (its middle, on the ground), quaternion, metres rolled, speed, share of a turn or an unloading done, are its oxen in the yoke, and where they walk: x, y, z, yaw]. */
export const WAGON_STRIDE = 20;
/** Pieces of wrecks: [wagon id, kind (content WagonBit, or BIT_CART), x, y, z, quaternion]. */
export const BIT_STRIDE = 9;
/** Oxen on the run: [id, x, y, z, yaw, metres run]. */
export const OX_STRIDE = 6;

const W = WAGON, H = WAGON_HITS;
/** Wrecks meet everything but men who stand (their capsules) and one another's loose pieces lightly. */
const TURN = 0.035;
/** Its wheels follow the ground by at most this much a tick (m); a floor further below than this has gone from under it. */
const DIP = 0.05;
const DROP = 0.9;
/** A cart with nobody at its head stops this short of men it would run over (m). */
const COUNT_EVERY = 3;

function lineOf(p: Float64Array): Line {
  const at = new Float64Array(p.length / 2);
  for (let k = 1; k < at.length; k++) {
    const dx = p[k * 2] - p[k * 2 - 2], dz = p[k * 2 + 1] - p[k * 2 - 1];
    at[k] = at[k - 1] + dsqrt(dx * dx + dz * dz);
  }
  return { p, at, len: at[at.length - 1] };
}

/** The point `s` metres along a line. */
function along(l: Line, s: number, out: [number, number]) {
  const n = l.at.length;
  if (s <= 0) {
    out[0] = l.p[0];
    out[1] = l.p[1];
    return;
  }
  if (s >= l.len) {
    out[0] = l.p[n * 2 - 2];
    out[1] = l.p[n * 2 - 1];
    return;
  }
  let a = 0, b = n - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (l.at[m] <= s) a = m;
    else b = m;
  }
  const t = (s - l.at[a]) / (l.at[b] - l.at[a]);
  out[0] = l.p[a * 2] + (l.p[b * 2] - l.p[a * 2]) * t;
  out[1] = l.p[a * 2 + 1] + (l.p[b * 2 + 1] - l.p[a * 2 + 1]) * t;
}

export class Wagons {
  readonly list: Cart[] = [];
  /** Unloaded this step: [team that has it now, Load, whose pay it was, x, z] each (the match pays). */
  readonly paid: number[] = [];
  /** Broken or spilt this step: [the team that had it, Load, x, z] each. */
  readonly broken: number[] = [];
  /** Wagons sent, brought home, robbed and lost on the road, by whose pay it was (for the end screen and tools). */
  readonly count: { sent: [number, number]; home: [number, number]; robbed: [number, number]; lost: [number, number] } = { sent: [0, 0], home: [0, 0], robbed: [0, 0], lost: [0, 0] };
  private wrecks: Wreck[] = [];
  private oxen: Ox[] = [];
  private next = 0;
  private byHandle = new Map<number, number>();
  private lines: Array<{ home: Line; over: Line; away: Line; gone: Line; fork: number }>;
  private pt: [number, number] = [0, 0];
  private seat: [number, number] = [0, 0];

  constructor(
    private R: Rapier,
    private world: World,
    private minions: Minions,
    private nav: NavGrid,
    private army: Army,
    private emit: (kind: EventKind, a: number, b: number, c: number, d: number) => void,
    private explode: (x: number, y: number, z: number, burst: BurstDef, shot: number) => void,
  ) {
    this.lines = ([0, 1] as const).map((c) => {
      const L = payLines(c);
      return { home: lineOf(L.home), over: lineOf(L.over), away: lineOf(L.away), gone: lineOf(L.gone), fork: L.fork };
    });
  }

  // ---- Setting out ---------------------------------------------------------

  /** Is a castle's road free: no enemy soldier near it on its own bank, or before its gate? */
  clear(castle: 0 | 1): boolean {
    const l = this.lines[castle].home, r2 = PAY.clear * PAY.clear;
    for (const m of this.minions.list) {
      if (m.team === castle || m.state !== MinionState.Upright || m.wave < 0 || isWorker(m) || climbing(m)) continue;
      // (Every fourth point of the line: they are a metre apart.)
      for (let k = 0; k < l.at.length; k += 4) {
        const dx = l.p[k * 2] - m.x, dz = l.p[k * 2 + 1] - m.z;
        if (dx * dx + dz * dz < r2) return false;
      }
    }
    return true;
  }

  /** A wagon sets out for a castle (or, with `bridge`, is as far as the bridge's end already). */
  send(castle: 0 | 1, load: Load, bridge = false) {
    const l = this.lines[castle].home, s = bridge ? this.lines[castle].fork : W.axle * 2;
    along(l, s, this.pt);
    const [fx, fz] = this.pt;
    along(l, s - W.axle * 2, this.pt);
    const [rx, rz] = this.pt;
    const R = this.R;
    const x = (fx + rx) / 2, z = (fz + rz) / 2, front = this.ground(fx, fz), rear = this.ground(rx, rz);
    const body = this.world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, (front + rear) / 2, z));
    const c: Cart = {
      id: this.next++, castle, team: castle, load, state: CartState.Roll, legs: [{ line: l, from: 0, to: l.len }], leg: 0, s, v: PAY.speed, roll: 0, t: 0,
      x, z, front, rear, yaw: yawOf(fx - rx, fz - rz), turnTo: 0, offX: 0, offZ: 0, lone: 0, hold: [0, 0], near: [0, 0], with: [0, 0], body, handles: [], still: 0, spilt: false,
    };
    // The body: the bed and what is on it, and its four wheels.
    const add = (d: ReturnType<typeof R.ColliderDesc.cuboid>) => {
      const co = this.world.createCollider(d.setFriction(0.8).setRestitution(0.05).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body);
      c.handles.push(co.handle);
      this.byHandle.set(co.handle, c.id);
    };
    const h = (W.sides + 0.2) / 2;
    add(R.ColliderDesc.cuboid(W.half, h, W.long).setTranslation(0, W.floor - 0.1 + h, 0).setMass(W.mass * 0.7 + W.load));
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const q = dsin(DPI / 4);
      add(R.ColliderDesc.cylinder(W.tread, W.wheel).setTranslation(sx * W.track, W.wheel, sz * W.axle).setRotation({ x: 0, y: 0, z: q, w: q }).setMass(W.mass * 0.075));
    }
    this.pose(c);
    this.list.push(c);
    this.count.sent[castle]++;
    this.emit(EventKind.Wagon, c.id, CartNews.Out, c.x, c.z);
  }

  /** The ground a wheel stands on: a bridge's deck, a heap; out in the hills, past the physics' ground, the land itself. */
  private ground(x: number, z: number): number {
    const c = navCell(x, z);
    return c < 0 ? valleyHeight(x, z) : this.army.surface(x, z, c);
  }

  // ---- What men do about them ------------------------------------------------

  /** Can a wagon still be taken, or led? */
  private live(c: Cart): boolean {
    return c.load !== Load.None && c.state !== CartState.Unload && c.state !== CartState.Loose;
  }

  /**
   * A marching man with nobody to fight: is there a wagon for him? The other side's (or his own in their hands) he goes and
   * takes hold of; one his side is driving home he goes along with. No more than PAY.escort to each.
   */
  leads(m: Minion, out: Steer): boolean {
    if (m.role !== Role.March || m.task !== 0 || (m.unit !== Unit.Pikeman && m.unit !== Unit.Musketeer)) return false;
    let best: Cart | null = null, bd = PAY.sight * PAY.sight;
    for (const c of this.list) {
      if (!this.live(c) || (c.team === m.team && c.castle === m.team) || c.with[m.team] >= PAY.escort) continue;
      const dx = c.x - m.x, dz = c.z - m.z, d = dx * dx + dz * dz;
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    if (!best) return false;
    const k = best.with[m.team];
    // His place beside it: by the oxen's heads, by the wheels, at the tail; the near side first.
    const s = dsin(best.yaw), co = dcos(best.yaw);
    const right = (m.x - best.x) * co - (m.z - best.z) * s < 0 ? -1 : 1;
    const side = (k & 1 ? -right : right) * 1.75, on = 2.4 - (k >> 1) * 1.9;
    const px = best.x + side * co + on * s, pz = best.z - side * s + on * co;
    const dx = px - m.x, dz = pz - m.z, d = dsqrt(dx * dx + dz * dz);
    if (d > 1.2 && !this.army.walkLine(m.x, m.z, px, pz)) {
      // No straight way to that place: to the wagon itself, if there is one.
      if (!this.army.walkLine(m.x, m.z, best.x, best.z)) return false;
    }
    best.with[m.team]++;
    out.face = NaN;
    out.action = Action.Walk;
    if (d < 0.3) {
      out.mx = s;
      out.mz = co;
      out.speed = best.state === CartState.Roll ? best.v : 0;
      out.face = best.state === CartState.Roll ? best.yaw : yawOf(best.x - m.x, best.z - m.z);
      if (out.speed < 0.2) out.action = Action.Stand;
      return true;
    }
    out.mx = dx / d;
    out.mz = dz / d;
    const most = m.speed * UNITS.pikeman.charge, want = best.v + d * 1.5;
    out.speed = best.team === m.team && want < most ? want : most;
    return true;
  }

  /** The push on somebody at (x, z) out of the way of a wagon and its oxen (into `out`); false with none so near. */
  crowds(x: number, z: number, out: [number, number]): boolean {
    let any = false;
    out[0] = out[1] = 0;
    for (const c of this.list) {
      const dx = x - c.x, dz = z - c.z;
      if (dx * dx + dz * dz > 30) continue;
      const s = dsin(c.yaw), co = dcos(c.yaw);
      let a = dx * s + dz * co;
      a = a < -W.long ? -W.long : a > W.oxen + 0.9 ? W.oxen + 0.9 : a;
      const ox = dx - a * s, oz = dz - a * co, d2 = ox * ox + oz * oz;
      if (d2 >= PAY.berth * PAY.berth) continue;
      any = true;
      const d = dsqrt(d2);
      if (d < 1e-3) {
        out[0] += co;
        out[1] -= s;
        continue;
      }
      const q = ((PAY.berth - d) / PAY.berth) * 1.6;
      out[0] += (ox / d) * q;
      out[1] += (oz / d) * q;
    }
    return any;
  }

  /** Who is beside each wagon and who is about. */
  private look() {
    for (const c of this.list) c.hold[0] = c.hold[1] = c.near[0] = c.near[1] = 0;
    for (const m of this.minions.list) {
      if (m.state !== MinionState.Upright || m.wave < 0 || isWorker(m) || climbing(m)) continue;
      for (const c of this.list) {
        const dx = m.x - c.x, dz = m.z - c.z;
        if (dx * dx + dz * dz > 100) continue;
        const s = dsin(c.yaw), co = dcos(c.yaw);
        let a = dx * s + dz * co;
        a = a < -W.long ? -W.long : a > W.oxen ? W.oxen : a;
        const ox = dx - a * s, oz = dz - a * co, d2 = ox * ox + oz * oz;
        if (d2 < PAY.hold * PAY.hold) c.hold[m.team]++;
        if (d2 < PAY.free * PAY.free) c.near[m.team]++;
      }
    }
  }

  // ---- Rolling ---------------------------------------------------------------

  /** Before the physics step. */
  step(tick: number) {
    if (tick % COUNT_EVERY === 0 && this.list.length) this.look();
    for (const c of [...this.list]) {
      c.with[0] = c.with[1] = 0;
      c.t++;
      if (c.state === CartState.Loose) continue;
      if (c.state === CartState.Unload) {
        if (c.t >= PAY.unload) this.unloaded(c);
        this.pose(c);
        continue;
      }
      if (c.load !== Load.None) this.hands(c, tick);
      if (!this.list.includes(c)) continue;
      if (c.state === CartState.Turn) this.turning(c);
      else this.rolls(c, tick);
      if (this.list.includes(c)) this.pose(c);
    }
    for (let k = this.oxen.length - 1; k >= 0; k--) if (!this.runs(this.oxen[k])) this.oxen.splice(k, 1);
  }

  /** Who has hold of it, and what comes of that. */
  private hands(c: Cart, tick: number) {
    const own = c.team, foe = (1 - own) as 0 | 1;
    if (c.state === CartState.Turn) return;
    if (c.hold[foe] > 0) {
      if (c.state !== CartState.Held) {
        c.state = CartState.Held;
        c.t = 0;
        this.emit(EventKind.Wagon, c.id, CartNews.Held, c.x, c.z);
      }
      if (c.hold[foe] < PAY.hands || c.near[own] > 0) {
        c.t = 0;
        return;
      }
      if (c.t < PAY.turn / 2) return;
      // It is theirs: round with it, and home. Where the bridge is down they cannot take it: they break it.
      if (foe !== c.castle && !this.army.bridgeOpen[c.castle === 1 ? 0 : 2]) {
        this.smash(c, tick, -1, null);
        return;
      }
      this.give(c, foe);
      return;
    }
    if (c.state === CartState.Held) {
      c.state = CartState.Roll;
      c.t = 0;
    }
    // Driven off, but nobody is left to drive it: the oxen stand a while, and then they go home.
    if (c.team !== c.castle) {
      c.lone = c.near[c.team] > 0 ? 0 : c.lone + 1;
      if (c.lone > PAY.alone) this.give(c, c.castle);
    }
  }

  /** It changes hands: the way it goes from here. */
  private give(c: Cart, team: 0 | 1) {
    const L = this.lines[c.castle], on = c.legs[c.leg].line;
    c.team = team;
    c.lone = 0;
    if (team === c.castle) c.legs = on === L.home ? [{ line: L.home, from: c.s, to: L.home.len }] : [{ line: L.over, from: c.s, to: 0 }, { line: L.home, from: L.fork, to: L.home.len }];
    else c.legs = [{ line: L.home, from: c.s, to: L.fork }, { line: L.over, from: 0, to: L.over.len }];
    c.leg = 0;
    c.state = CartState.Turn;
    c.t = 0;
    // The way it is to point: along its new way from where it stands.
    const f = c.legs[0], ahead = f.to >= f.from ? 1 : -1;
    along(f.line, c.s, this.pt);
    const [ax, az] = this.pt;
    along(f.line, c.s + ahead * 1.5, this.pt);
    let yaw = yawOf(this.pt[0] - ax, this.pt[1] - az);
    if (this.pt[0] === ax && this.pt[1] === az) yaw = c.yaw;
    c.turnTo = yaw;
    this.emit(EventKind.Wagon, c.id, team === c.castle ? CartNews.Back : CartNews.Taken, c.x, c.z);
  }

  /** Pushed round where it stands. */
  private turning(c: Cart) {
    c.v = 0;
    let d = c.turnTo - c.yaw;
    while (d > DPI) d -= 2 * DPI;
    while (d < -DPI) d += 2 * DPI;
    c.yaw += d > TURN ? TURN : d < -TURN ? -TURN : d;
    if (c.yaw > DPI) c.yaw -= 2 * DPI;
    else if (c.yaw < -DPI) c.yaw += 2 * DPI;
    this.settleAxles(c);
    if (c.t < PAY.turn / 2) return;
    // Its front axle is where its new way begins (that is behind it, if it was turned right round).
    const f = c.legs[c.leg];
    const x = c.x + dsin(c.yaw) * W.axle, z = c.z + dcos(c.yaw) * W.axle;
    c.s = this.nearest(f, x, z);
    along(f.line, c.s, this.pt);
    c.offX = x - this.pt[0];
    c.offZ = z - this.pt[1];
    c.state = CartState.Roll;
    c.t = 0;
  }

  /** The place on a leg nearest to a point (searched along the whole of it, half a metre at a time). */
  private nearest(f: Leg, x: number, z: number): number {
    const a = f.from < f.to ? f.from : f.to, b = f.from < f.to ? f.to : f.from;
    const lo = a - 4 < 0 ? 0 : a - 4, hi = b;
    let best = f.from, bd = Infinity;
    for (let s = lo; s <= hi; s += 0.5) {
      along(f.line, s, this.pt);
      const d = (this.pt[0] - x) * (this.pt[0] - x) + (this.pt[1] - z) * (this.pt[1] - z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  /** One tick along its way. */
  private rolls(c: Cart, tick: number) {
    const f = c.legs[c.leg], ahead = f.to >= f.from ? 1 : -1;
    // How fast it would go: not at all with a hand on its bridle, or driven with nobody beside it.
    const free = c.load === Load.None ? PAY.empty : c.team === c.castle ? PAY.speed : PAY.driven;
    const want = c.state === CartState.Held || (c.load !== Load.None && c.team !== c.castle && c.near[c.team] === 0) ? 0 : free;
    // It slows for the end of its way.
    const left = c.leg === c.legs.length - 1 && c.load !== Load.None ? (f.to - c.s) * ahead : Infinity;
    const top = left < 3 ? (want < left * 0.6 + 0.15 ? want : left * 0.6 + 0.15) : want;
    c.v = c.v < top ? (c.v + PAY.ease < top ? c.v + PAY.ease : top) : c.v - PAY.ease * 2 > top ? c.v - PAY.ease * 2 : top;
    if (c.v <= 0) {
      this.settleAxles(c);
      return;
    }
    const step = c.v / 60;
    c.s += step * ahead;
    c.roll += step;
    let end = false;
    if ((f.to - c.s) * ahead <= 0) {
      if (c.leg < c.legs.length - 1) {
        c.leg++;
        c.s = c.legs[c.leg].from;
      } else {
        c.s = f.to;
        end = true;
      }
    }
    // Its front axle goes along the line, its tail is drawn after it.
    c.offX *= 0.97;
    c.offZ *= 0.97;
    along(c.legs[c.leg].line, c.s, this.pt);
    const fx = this.pt[0] + c.offX, fz = this.pt[1] + c.offZ;
    const bx = c.x - dsin(c.yaw) * W.axle, bz = c.z - dcos(c.yaw) * W.axle;
    const dx = fx - bx, dz = fz - bz, d = dsqrt(dx * dx + dz * dz);
    if (d > 1e-6) {
      c.yaw = yawOf(dx / d, dz / d);
      c.x = fx - (dx / d) * W.axle;
      c.z = fz - (dz / d) * W.axle;
    }
    if (!this.settleAxles(c)) {
      // The deck has gone from under it.
      this.loose(c, dsin(c.yaw) * c.v, 0, dcos(c.yaw) * c.v, 0, 0, 0);
      return;
    }
    if (!end) return;
    if (c.load === Load.None) {
      this.remove(c);
      return;
    }
    c.state = CartState.Unload;
    c.t = 0;
    c.v = 0;
    void tick;
  }

  /** Its axles follow the ground under them; false if the floor under one has gone. */
  private settleAxles(c: Cart): boolean {
    const s = dsin(c.yaw) * W.axle, k = dcos(c.yaw) * W.axle;
    const f = this.ground(c.x + s, c.z + k), r = this.ground(c.x - s, c.z - k);
    if (c.front - f > DROP || c.rear - r > DROP) return false;
    const df = f - c.front, dr = r - c.rear;
    c.front += df > DIP ? DIP : df < -DIP ? -DIP : df;
    c.rear += dr > DIP ? DIP : dr < -DIP ? -DIP : dr;
    return true;
  }

  /** Its body where it stands: turned to its way, and tilted by the ground under its axles. */
  private pose(c: Cart) {
    if (c.state === CartState.Loose) return;
    const q = tilted(c.yaw, (c.front - c.rear) / (2 * W.axle));
    c.body.setNextKinematicTranslation({ x: c.x, y: (c.front + c.rear) / 2, z: c.z });
    c.body.setNextKinematicRotation(q);
  }

  /** Its load is up the wall: paid. It goes, empty, round the back. */
  private unloaded(c: Cart) {
    this.paid.push(c.team, c.load, c.castle, c.x, c.z);
    const own = c.team === c.castle;
    this.count[own ? "home" : "robbed"][c.castle]++;
    this.emit(EventKind.Wagon, c.id, own ? CartNews.Home : CartNews.Robbed, c.x, c.z);
    c.load = Load.None;
    c.state = CartState.Roll;
    c.t = 0;
    const L = this.lines[c.castle], l = own ? L.away : L.gone;
    c.legs = [{ line: l, from: 0, to: l.len }];
    c.leg = 0;
    c.s = 0;
    // (Drawn round by the oxen from where it stands.)
    along(l, 0, this.pt);
    c.offX = c.x + dsin(c.yaw) * W.axle - this.pt[0];
    c.offZ = c.z + dcos(c.yaw) * W.axle - this.pt[1];
  }

  private remove(c: Cart) {
    for (const h of c.handles) this.byHandle.delete(h);
    this.world.removeRigidBody(c.body);
    this.list.splice(this.list.indexOf(c), 1);
  }

  // ---- Hit, near and square ----------------------------------------------------

  /** A shot touched a collider: is it a wagon's? If it struck hard enough the wagon is broken up. Returns true if the ball goes on through (with WAGON_HITS.through of its speed). */
  hitByBall(handle: number, vx: number, vy: number, vz: number, mass: number, x: number, y: number, z: number, shot: number, tick: number): boolean {
    const id = this.byHandle.get(handle);
    if (id === undefined) return false;
    const c = this.list.find((c) => c.id === id);
    const v = dsqrt(vx * vx + vy * vy + vz * vz);
    if (!c || v < H.speed || mass * v < H.push) return false;
    this.smash(c, tick, shot, { x, y, z, vx: vx * H.share, vy: vy * H.share + 1.5, vz: vz * H.share });
    return true;
  }

  /** A falling stone touched one. */
  hitByStone(handle: number, vx: number, vy: number, vz: number, tick: number): boolean {
    const id = this.byHandle.get(handle);
    if (id === undefined) return false;
    const c = this.list.find((c) => c.id === id);
    if (c && vx * vx + vy * vy + vz * vz > H.stone * H.stone) this.smash(c, tick, -1, { x: c.x, y: 2, z: c.z, vx: vx * 0.3, vy: 1, vz: vz * 0.3 });
    return true;
  }

  /** A burst: what is close is broken up, what is near is thrown. */
  blast(x: number, y: number, z: number, burst: BurstDef, shot: number, tick: number) {
    for (const c of [...this.list]) {
      if (!this.list.includes(c)) continue;
      const p = c.body.translation();
      const cx = p.x, cy = p.y + W.floor, cz = p.z;
      const dx = cx - x, dy = cy - y, dz = cz - z;
      const d = dsqrt(dx * dx + dy * dy + dz * dz);
      // From its side, not from its middle.
      const near = d - W.half > 0 ? d - W.half : 0;
      if (near >= burst.knock) continue;
      const n = d + 0.3, f = burst.knockSpeed * (1 - near / burst.knock);
      const vx = (dx / n) * f, vy = (dy / n) * f + f * 0.5, vz = (dz / n) * f;
      if (near < burst.radius * H.smash) this.smash(c, tick, shot, { x, y, z, vx: vx * 0.5, vy: vy * 0.6, vz: vz * 0.5 });
      else {
        // Pushed from low on the side of the burst: it lifts there, and leans away.
        const k = H.throw, s = c.state === CartState.Loose ? null : { x: dsin(c.yaw) * c.v, z: dcos(c.yaw) * c.v };
        const spin = f * k * 0.55;
        this.loose(c, vx * k + (s ? s.x : 0), vy * k * 0.8, vz * k + (s ? s.z : 0), (dz / n) * spin, 0, (-dx / n) * spin);
      }
    }
  }

  /** The physics has it now. */
  private loose(c: Cart, vx: number, vy: number, vz: number, ax: number, ay: number, az: number) {
    if (c.state !== CartState.Loose) {
      c.state = CartState.Loose;
      c.t = 0;
      c.body.setBodyType(this.R.RigidBodyType.Dynamic, true);
      c.body.setLinearDamping(0.25);
      c.body.setAngularDamping(0.7);
      this.bolt(c);
    }
    c.still = 0;
    const l = c.body.linvel(), a = c.body.angvel();
    c.body.setLinvel({ x: l.x * 0.4 + vx, y: l.y * 0.4 + vy, z: l.z * 0.4 + vz }, true);
    c.body.setAngvel({ x: a.x * 0.4 + ax, y: a.y * 0.4 + ay, z: a.z * 0.4 + az }, true);
  }

  /** The oxen are out of the yoke and off, back the way it came, up the road into the hills. */
  private bolt(c: Cart) {
    if (c.load === Load.None && c.legs[0].line !== this.lines[c.castle].home) {
      // (From behind a castle: they run on the way they were going.)
      for (const side of [1, -1]) this.oxen.push({ id: c.id * 2 + (side > 0 ? 0 : 1), legs: [{ ...c.legs[c.leg], from: c.s }], leg: 0, s: c.s, side: side * W.yoke, x: c.x, z: c.z, yaw: c.yaw, run: 0 });
      return;
    }
    const L = this.lines[c.castle], on = c.legs[c.leg].line;
    const legs: Leg[] = on === L.over ? [{ line: L.over, from: c.s, to: 0 }, { line: L.home, from: L.fork, to: 0 }] : [{ line: L.home, from: c.s, to: 0 }];
    const s = dsin(c.yaw), k = dcos(c.yaw);
    for (const side of [1, -1]) this.oxen.push({ id: c.id * 2 + (side > 0 ? 0 : 1), legs, leg: 0, s: c.s, side: side * W.yoke * 1.6, x: c.x + s * W.oxen + k * side * W.yoke, z: c.z + k * W.oxen - s * side * W.yoke, yaw: c.yaw, run: 0 });
  }

  /** One tick of an ox's run; false once it is home. */
  private runs(o: Ox): boolean {
    const f = o.legs[o.leg], ahead = f.to >= f.from ? 1 : -1;
    const v = o.run < 4 ? 1.5 + o.run * 0.9 : H.bolt;
    o.s += (v / 60) * ahead;
    if ((f.to - o.s) * ahead <= 0) {
      if (o.leg >= o.legs.length - 1) return false;
      o.leg++;
      o.s = o.legs[o.leg].from;
    }
    const l = o.legs[o.leg];
    along(l.line, o.s, this.pt);
    const [ax, az] = this.pt;
    along(l.line, o.s + (l.to >= l.from ? 1.2 : -1.2), this.pt);
    const dx = this.pt[0] - ax, dz = this.pt[1] - az, d = dsqrt(dx * dx + dz * dz) + 1e-9;
    // Beside the middle of the road, each on its own side of it.
    const gx = ax + (dz / d) * o.side, gz = az - (dx / d) * o.side;
    const ex = gx - o.x, ez = gz - o.z, e = dsqrt(ex * ex + ez * ez);
    const step = v / 60;
    if (e > 1e-6) {
      const k = e < step * 1.5 ? 1 : (step * 1.5) / e;
      const mx = ex * k, mz = ez * k;
      o.x += mx;
      o.z += mz;
      const m = dsqrt(mx * mx + mz * mz);
      o.run += m;
      if (m > 1e-4) {
        let t = yawOf(mx / m, mz / m) - o.yaw;
        while (t > DPI) t -= 2 * DPI;
        while (t < -DPI) t += 2 * DPI;
        o.yaw += t > 0.12 ? 0.12 : t < -0.12 ? -0.12 : t;
      }
    }
    return true;
  }

  /** Broken up: its pieces as bodies where they were, thrown by the blow. Powder goes off. */
  private smash(c: Cart, tick: number, shot: number, blow: { x: number; y: number; z: number; vx: number; vy: number; vz: number } | null) {
    const p = c.body.translation(), q = c.body.rotation(), v = c.body.linvel();
    const own = c.state === CartState.Loose ? { x: v.x, y: v.y, z: v.z } : { x: dsin(c.yaw) * c.v, y: 0, z: dcos(c.yaw) * c.v };
    if (c.state !== CartState.Loose) this.bolt(c);
    this.remove(c);
    const load = c.spilt ? [] : WAGON_LOAD[c.load];
    this.wreck(c.id, tick, p, q, [...WAGON_FRAME, ...load], own, blow);
    if (c.load !== Load.None && !c.spilt) {
      this.broken.push(c.team, c.load, p.x, p.z);
      this.count.lost[c.castle]++;
    }
    this.emit(EventKind.Wagon, c.id, CartNews.Smashed, p.x, p.z);
    if (c.load === Load.Powder && !c.spilt && shot !== -2) this.explode(p.x, p.y + W.floor, p.z, { ...KEG.burst, ...H.powder }, shot);
  }

  private wreck(id: number, tick: number, p: { x: number; y: number; z: number }, q: { x: number; y: number; z: number; w: number }, defs: readonly WagonBitDef[], own: { x: number; y: number; z: number }, blow: { x: number; y: number; z: number; vx: number; vy: number; vz: number } | null, more: Bit[] = []) {
    const R = this.R, bits: Bit[] = [...more];
    for (const d of defs) {
      const [rx, ry, rz] = rotate(q, d.at[0], d.at[1], d.at[2]);
      const x = p.x + rx, y = p.y + ry, z = p.z + rz;
      let vx = own.x, vy = own.y, vz = own.z, sx = 0, sy = 0, sz = 0;
      if (blow) {
        // The nearer the blow, the more of it; and outwards from it.
        const dx = x - blow.x, dy = y - blow.y, dz = z - blow.z, r = dsqrt(dx * dx + dy * dy + dz * dz) + 0.25;
        const k = 1 / (0.55 + r * 0.55), power = dsqrt(blow.vx * blow.vx + blow.vy * blow.vy + blow.vz * blow.vz);
        vx += blow.vx * k + (dx / r) * power * 0.3 * k;
        vy += blow.vy * k + (dy / r) * power * 0.3 * k + 1.2;
        vz += blow.vz * k + (dz / r) * power * 0.3 * k;
        // Light pieces fly, heavy ones are shoved.
        const lift = d.mass < 65 ? 1 : 0.55;
        vx *= lift;
        vy *= lift;
        vz *= lift;
        sx = (dz / r) * power * 0.35 * k;
        sy = (dx - dz) * 0.8 * k;
        sz = (-dx / r) * power * 0.35 * k;
      }
      const cap = 16, v2 = vx * vx + vy * vy + vz * vz;
      if (v2 > cap * cap) {
        const k = cap / dsqrt(v2);
        vx *= k;
        vy *= k;
        vz *= k;
      }
      const b = this.world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(x, y, z).setRotation(q).setLinvel(vx, vy, vz).setAngvel({ x: sx, y: sy, z: sz }).setLinearDamping(0.1).setAngularDamping(0.5));
      const round = d.kind === 2 || d.kind === 5, half = dsin(DPI / 4);
      const col = round ? R.ColliderDesc.cylinder(d.hx, d.hy).setRotation({ x: 0, y: 0, z: half, w: half }) : R.ColliderDesc.cuboid(d.hx, d.hy, d.hz);
      this.world.createCollider(col.setMass(d.mass).setFriction(0.7).setRestitution(0.15), b);
      bits.push({ kind: d.kind, body: b, x, y, z, qx: q.x, qy: q.y, qz: q.z, qw: q.w });
    }
    this.wrecks.push({ id, at: tick, bits });
    while (this.wrecks.length > H.wrecks) this.clearWreck(this.wrecks.shift()!);
  }

  private clearWreck(w: Wreck) {
    for (const b of w.bits) if (b.body) this.world.removeRigidBody(b.body);
  }

  /** After the physics step: thrown wagons that have come to rest, and the pieces of the others. */
  afterStep(tick: number) {
    for (const c of [...this.list]) {
      if (c.state !== CartState.Loose) continue;
      const v = c.body.linvel(), a = c.body.angvel(), p = c.body.translation(), q = c.body.rotation();
      const up = 1 - 2 * (q.x * q.x + q.z * q.z);
      c.x = p.x;
      c.z = p.z;
      // Far enough over that nothing would stay on it: its load is on the road.
      if (!c.spilt && up < 0.45) {
        c.spilt = true;
        if (c.load !== Load.None) {
          this.broken.push(c.team, c.load, p.x, p.z);
          this.count.lost[c.castle]++;
          // (Kegs of powder roll away like any others: it takes a blow to set them off.)
          this.wreck(c.id, tick, p, q, c.load === Load.Powder ? WAGON_LOAD[Load.Gold].slice(1) : WAGON_LOAD[c.load], { x: v.x, y: v.y, z: v.z }, null);
        }
        this.emit(EventKind.Wagon, c.id, CartNews.Over, p.x, p.z);
      }
      const quiet = v.x * v.x + v.y * v.y + v.z * v.z < 0.05 && a.x * a.x + a.y * a.y + a.z * a.z < 0.05;
      c.still = quiet ? c.still + 1 : 0;
      if (c.still < H.still && c.t < H.lie && p.y > -6) continue;
      if (up > H.upright && !c.spilt && p.y > -2.5 && this.again(c, q)) continue;
      // On its side it stays, as it lies: part of the wreck.
      this.remove(c);
      const left: Bit = { kind: BIT_CART, body: null, x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
      const own = this.wrecks.find((w) => w.id === c.id);
      if (own) own.bits.push(left);
      else {
        if (c.load !== Load.None && !c.spilt) {
          this.broken.push(c.team, c.load, p.x, p.z);
          this.count.lost[c.castle]++;
          this.emit(EventKind.Wagon, c.id, CartNews.Over, p.x, p.z);
        }
        this.wrecks.push({ id: c.id, at: tick, bits: [left] });
      }
    }
    for (let k = this.wrecks.length - 1; k >= 0; k--) {
      const w = this.wrecks[k], age = tick - w.at;
      if (age > H.gone) {
        this.clearWreck(w);
        this.wrecks.splice(k, 1);
        continue;
      }
      for (const b of w.bits) {
        if (!b.body) continue;
        const p = b.body.translation(), r = b.body.rotation();
        b.x = p.x;
        b.y = p.y;
        b.z = p.z;
        b.qx = r.x;
        b.qy = r.y;
        b.qz = r.z;
        b.qw = r.w;
        if (b.body.isSleeping() || age > H.rest || p.y < -8) {
          this.world.removeRigidBody(b.body);
          b.body = null;
        }
      }
    }
  }

  /** It came down on its wheels: the oxen are fetched, and it goes on from there, if its road is near. */
  private again(c: Cart, q: { x: number; y: number; z: number; w: number }): boolean {
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y), l = dsqrt(fx * fx + fz * fz);
    if (l < 1e-6) return false;
    const yaw = yawOf(fx / l, fz / l), x = c.x + (fx / l) * W.axle, z = c.z + (fz / l) * W.axle;
    const f = c.legs[c.leg], s = this.nearest(f, x, z);
    along(f.line, s, this.pt);
    const ox = x - this.pt[0], oz = z - this.pt[1];
    if (ox * ox + oz * oz > 64) return false;
    const cell = navCell(c.x, c.z);
    if (cell >= 0 && !navWalkable(this.nav.kind[cell])) return false;
    c.s = s;
    c.offX = ox;
    c.offZ = oz;
    c.yaw = yaw;
    c.front = this.ground(x, z);
    c.rear = this.ground(c.x - (fx / l) * W.axle, c.z - (fz / l) * W.axle);
    c.v = 0;
    c.still = 0;
    c.t = 0;
    c.body.setBodyType(this.R.RigidBodyType.KinematicPositionBased, true);
    c.state = CartState.Roll;
    this.oxen = this.oxen.filter((o) => o.id >> 1 !== c.id);
    return true;
  }

  // ---- For the page and the AI --------------------------------------------------

  /** Where a wagon will be in `ticks`, if nothing happens to it (x, z into `out`): along its way at the speed it goes. */
  ahead(c: Cart, ticks: number, out: [number, number]) {
    let left = (c.v / 60) * ticks, k = c.leg, s = c.s;
    for (;;) {
      const f = c.legs[k], way = f.to >= f.from ? 1 : -1, room = (f.to - s) * way;
      if (left <= room || k === c.legs.length - 1) {
        along(f.line, s + (left < room ? left : room) * way, out);
        break;
      }
      left -= room;
      k++;
      s = c.legs[k].from;
    }
    // (The line is where its front axle goes.)
    out[0] += c.offX - dsin(c.yaw) * W.axle;
    out[1] += c.offZ - dcos(c.yaw) * W.axle;
  }

  collect(out: Float32Array): number {
    let n = 0;
    for (const c of this.list) {
      const o = n * WAGON_STRIDE;
      if (o + WAGON_STRIDE > out.length) break;
      const loose = c.state === CartState.Loose;
      const p = loose ? c.body.translation() : { x: c.x, y: (c.front + c.rear) / 2, z: c.z };
      const q = loose ? c.body.rotation() : tilted(c.yaw, (c.front - c.rear) / (2 * W.axle));
      const share = c.state === CartState.Turn ? c.t / (PAY.turn / 2) : c.state === CartState.Unload ? c.t / PAY.unload : c.state === CartState.Held ? c.t / (PAY.turn / 2) : 0;
      // The oxen walk where the road goes, not where the cart points.
      const f = c.legs[c.leg], way = f.to >= f.from ? 1 : -1;
      let ox = c.x + dsin(c.yaw) * W.oxen, oz = c.z + dcos(c.yaw) * W.oxen, yaw = c.yaw;
      if (c.state === CartState.Roll && (f.to - c.s) * way > W.oxen) {
        along(f.line, c.s + way * (W.oxen - W.axle), this.pt);
        ox = this.pt[0] + c.offX * 0.6;
        oz = this.pt[1] + c.offZ * 0.6;
        const dx = ox - (c.x + dsin(c.yaw) * W.axle), dz = oz - (c.z + dcos(c.yaw) * W.axle), d = dsqrt(dx * dx + dz * dz);
        if (d > 1e-6) yaw = yawOf(dx / d, dz / d);
      }
      out[o] = c.id;
      out[o + 1] = c.castle;
      out[o + 2] = c.team;
      out[o + 3] = c.spilt ? Load.None : c.load;
      out[o + 4] = c.state;
      out[o + 5] = p.x;
      out[o + 6] = p.y;
      out[o + 7] = p.z;
      out[o + 8] = q.x;
      out[o + 9] = q.y;
      out[o + 10] = q.z;
      out[o + 11] = q.w;
      out[o + 12] = c.roll;
      out[o + 13] = c.v;
      out[o + 14] = share > 1 ? 1 : share;
      out[o + 15] = loose ? 0 : 1;
      out[o + 16] = ox;
      out[o + 17] = loose ? 0 : this.ground(ox, oz);
      out[o + 18] = oz;
      out[o + 19] = yaw;
      n++;
    }
    return n;
  }

  collectBits(out: Float32Array): number {
    let n = 0;
    for (const w of this.wrecks) {
      for (const b of w.bits) {
        const o = n * BIT_STRIDE;
        if (o + BIT_STRIDE > out.length) return n;
        out[o] = w.id;
        out[o + 1] = b.kind;
        out[o + 2] = b.x;
        out[o + 3] = b.y;
        out[o + 4] = b.z;
        out[o + 5] = b.qx;
        out[o + 6] = b.qy;
        out[o + 7] = b.qz;
        out[o + 8] = b.qw;
        n++;
      }
    }
    return n;
  }

  collectOxen(out: Float32Array): number {
    let n = 0;
    for (const x of this.oxen) {
      const o = n * OX_STRIDE;
      if (o + OX_STRIDE > out.length) break;
      out[o] = x.id;
      out[o + 1] = x.x;
      out[o + 2] = this.ground(x.x, x.z);
      out[o + 3] = x.z;
      out[o + 4] = x.yaw;
      out[o + 5] = x.run;
      n++;
    }
    return n;
  }

  hashInto(out: number[]) {
    out.push(this.next, this.list.length, this.wrecks.length, this.oxen.length);
    for (const c of this.list) out.push(c.id, c.castle, c.team, c.load, c.state, c.leg, c.s, c.v, c.t, c.x, c.z, c.yaw, c.front, c.rear, c.lone, c.offX, c.offZ, c.still, c.spilt ? 1 : 0);
    for (const o of this.oxen) out.push(o.id, o.leg, o.s, o.x, o.z);
  }
}

/** The turn about the vertical, then the tilt of a slope whose sine is `rise` (nose up for more than 0). */
function tilted(yaw: number, rise: number): { x: number; y: number; z: number; w: number } {
  const sp = rise > 0.95 ? 0.95 : rise < -0.95 ? -0.95 : rise, cp = dsqrt(1 - sp * sp);
  const ch = dsqrt((1 + cp) / 2), sh = (sp < 0 ? 1 : -1) * dsqrt((1 - cp) / 2);
  const sy = dsin(yaw / 2), cy = dcos(yaw / 2);
  // q = turn * tilt (about x: nose up is a turn of less than nothing).
  return { x: cy * sh, y: sy * ch, z: -sy * sh, w: cy * ch };
}

function rotate(q: { x: number; y: number; z: number; w: number }, x: number, y: number, z: number): [number, number, number] {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
}

