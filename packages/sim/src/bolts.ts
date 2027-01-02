// The springald's bolts (phase 5, 5.5). A bolt flies like any shot; whoever it
// goes through goes along on it, and where it sticks, there he stays: on the
// turf, on a wall, on the man behind him. A nail is a joint of the physics
// engine between his chest and whatever the bolt is in, so if that is a stone
// and the stone comes down, he comes down with it. A piece of a wall a bolt
// strikes is split out of its place. And a giant who gets one through the foot
// while it is on the ground is nailed to the valley for a while, which he may
// try to walk away from.
//
// Deterministic: bolts in the order they were shot, + - * / and core's root.

import { BOLT, GIANT_PARTS, Limb } from "@keepfall/content";
import { dsqrt } from "@keepfall/core";
import type { CastleSim, Rapier } from "./castleSim";
import { EventKind } from "./frame";
import { GiantMode } from "./giant";
import type { Giants } from "./giants";
import { Cause, MinionState, type Minions } from "./minions";
import type { Terrain } from "./terrain";

type World = InstanceType<Rapier["World"]>;
type Body = ReturnType<World["createRigidBody"]>;
type Joint = ReturnType<World["createImpulseJoint"]>;

/** What a bolt is in. */
export const enum BoltOn {
  /** It is on its way. */
  Air = 0,
  Turf = 1,
  Stone = 2,
  /** In a part of a giant. */
  Giant = 3,
  /** It glanced off, or fell short of its strength: it lies there. */
  Flat = 4,
}

/** What a Bolt event tells (its second number). */
export const enum BoltNews {
  /** It has gone through a man, and he goes along. */
  Man = 1,
  /** It sticks (in turf, in a stone), with so many men on it. */
  Sticks = 2,
  /** It has nailed a giant's foot to the ground. He has pulled it out. */
  Nails = 3,
  Free = 4,
}

interface Bolt {
  id: number;
  team: 0 | 1;
  on: BoltOn;
  /** The ball it is while it flies (-1), and its shot. */
  slot: number;
  shot: number;
  /** The stone it is in, or the giant and the part of him. */
  host: number;
  part: number;
  /** Where its point is and which way it points: in the world (Turf, Flat), or in the frame of what it is in. */
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  /** The men on it, and what holds them to it. */
  men: Array<{ id: number; joint: Joint | null }>;
  /** The nail itself, where it is in the turf; and a giant's foot held by it, until when. */
  nail: Body | null;
  foot: Joint | null;
  until: number;
}

/** Per bolt that flies no more: [id, team, BoltOn, x, y, z of its point, dx, dy, dz, men on it]. */
export const BOLT_STRIDE = 10;

interface Turned {
  x: number;
  y: number;
  z: number;
  w: number;
}
function turned(q: Turned, x: number, y: number, z: number): [number, number, number] {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
}
const unturned = (q: Turned, x: number, y: number, z: number) => turned({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, x, y, z);

export class Bolts {
  readonly list: Bolt[] = [];
  giants: Giants | null = null;
  /** Men a side has nailed, and giants' feet. */
  readonly nailed: [number, number] = [0, 0];
  readonly feet: [number, number] = [0, 0];
  /** Giants who have had one through a foot, and until when they mind where they put it. */
  private wary: Array<[giant: number, until: number]> = [];

  constructor(
    private R: Rapier,
    private world: World,
    private castle: CastleSim,
    private terrain: Terrain,
    private minions: Minions,
    private emit: (kind: EventKind, a: number, b: number, c: number, d: number) => void,
  ) {}

  /** One is on its way: this ball, of this shot. */
  shoot(slot: number, shot: number, team: 0 | 1) {
    const b = this.castle.balls[slot].body;
    b.lockRotations(true, true);
    this.list.push({ id: shot, team, on: BoltOn.Air, slot, shot, host: -1, part: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 1, men: [], nail: null, foot: null, until: -1 });
    while (this.list.length > BOLT.keep) {
      const k = this.list.findIndex((o) => o.on !== BoltOn.Air);
      if (k < 0) break;
      this.drop(this.list.splice(k, 1)[0]);
    }
  }

  /** The bolt this ball is (null: none). */
  of(slot: number): Bolt | null {
    for (const b of this.list) if (b.on === BoltOn.Air && b.slot === slot) return b;
    return null;
  }

  /** It has met a man: he goes along, if there is room on it; then it has so much more to carry. */
  man(b: Bolt, id: number, tick: number) {
    const ball = this.castle.balls[b.slot], B = BOLT;
    if (b.men.some((m) => m.id === id)) return;
    const m = ball.body.mass(), was = m + B.man * b.men.length, k = was / (was + B.man), v = dsqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz) * k, c = v > B.most ? B.most / v : 1;
    const vx = ball.vx * k * c, vy = ball.vy * k * c, vz = ball.vz * k * c, p = ball.body.translation();
    const upright = this.minions.list[id]?.state === MinionState.Upright;
    this.minions.knock({ minion: id, vx, vy: vy + B.lift, vz, px: p.x, py: p.y, pz: p.z, extra: 0.2, cause: Cause.Ball, shot: b.shot }, tick);
    if (b.men.length >= B.men) return;
    const chest = this.minions.list[id]?.parts[1];
    if (!chest) return;
    const t = chest.translation();
    const joint = this.world.createImpulseJoint(this.R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: t.x - p.x, y: t.y - p.y, z: t.z - p.z }), chest, ball.body, true);
    joint.setContactsEnabled(false);
    b.men.push({ id, joint });
    ball.body.setLinvel({ x: vx, y: vy + B.lift * 0.5, z: vz }, true);
    // (What it meets in this same step is met at the speed it has now.)
    ball.vx = vx;
    ball.vy = vy;
    ball.vz = vz;
    if (upright) this.nailed[b.team]++;
    this.emit(EventKind.Bolt, b.id, BoltNews.Man, p.x, p.z);
  }

  /** It has struck a giant, here on him. In a foot he stands on it goes on into the ground. */
  giant(b: Bolt, id: number, part: number, tick: number) {
    const t = this.giants?.list.find((g) => g.id === id);
    if (!t) return;
    const ball = this.castle.balls[b.slot], p = ball.body.translation(), v = dsqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz) + 1e-9, body = t.g.bodies[part], q = body.rotation(), o = body.translation();
    const foot = part === Limb.ShinL || part === Limb.FootL ? Limb.FootL : part === Limb.ShinR || part === Limb.FootR ? Limb.FootR : -1;
    b.on = BoltOn.Giant;
    b.host = id;
    b.part = part;
    [b.x, b.y, b.z] = unturned(q, p.x - o.x, p.y - o.y, p.z - o.z);
    [b.dx, b.dy, b.dz] = unturned(q, ball.vx / v, ball.vy / v, ball.vz / v);
    this.ends(b);
    if (foot < 0 || t.g.mode !== GiantMode.Up || this.wary.some((w) => w[0] === id && w[1] > tick)) return;
    const f = t.g.bodies[foot], at = f.translation(), low = at.y - GIANT_PARTS[foot].box![1] - this.terrain.heightAt(at.x, at.z);
    // (Only through a foot that stands, or nearly.)
    if (low > 0.25 || p.y - this.terrain.heightAt(p.x, p.z) > BOLT.low) return;
    b.nail = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(at.x, at.y, at.z));
    b.foot = this.world.createImpulseJoint(this.R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), f, b.nail, true);
    b.until = tick + BOLT.nails;
    t.g.nailed = foot === Limb.FootL ? 0 : 1;
    this.wary = [...this.wary.filter((w) => w[0] !== id), [id, b.until + BOLT.wary]];
    this.feet[b.team]++;
    this.emit(EventKind.Bolt, b.id, BoltNews.Nails, at.x, at.z);
  }

  /** After the world's step: has one struck something that holds it? */
  after(tick: number) {
    const C = this.castle;
    for (const b of this.list) {
      if (b.foot && (tick >= b.until || (this.giants?.list.find((g) => g.id === b.host)?.g.mode ?? GiantMode.Dead) >= GiantMode.Dead)) this.free(b);
      if (b.on !== BoltOn.Air) continue;
      const ball = C.balls[b.slot];
      if (!ball || !ball.alive) {
        // (It has left the field.)
        b.on = BoltOn.Flat;
        b.y = -100;
        this.ends(b);
        continue;
      }
      if (!ball.touchedNow) continue;
      const p = ball.body.translation(), v = dsqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz) + 1e-9, x = ball.vx / v, y = ball.vy / v, z = ball.vz / v;
      if (ball.struck >= 0) {
        const s = ball.struck;
        if (v < BOLT.sticks) {
          this.lies(b, p, x, z);
          continue;
        }
        C.split(s, x, y, z, v * BOLT.splits);
        if (C.shattered[s]) {
          // It has gone to dust under it: the bolt falls where it was.
          this.lies(b, p, x, z);
          continue;
        }
        const body = C.bodies[s], q = body.rotation(), o = body.translation(), px = p.x + x * BOLT.bite, py = p.y + y * BOLT.bite, pz = p.z + z * BOLT.bite;
        b.on = BoltOn.Stone;
        b.host = s;
        [b.x, b.y, b.z] = unturned(q, px - o.x, py - o.y, pz - o.z);
        [b.dx, b.dy, b.dz] = unturned(q, x, y, z);
        this.hang(b, body, p);
      } else if (C.foreign.some((f) => f[0] === b.slot && this.terrain.handles.has(f[1]))) {
        if (v < BOLT.sticks && !b.men.length) {
          this.lies(b, p, x, z);
          continue;
        }
        b.on = BoltOn.Turf;
        b.x = p.x + x * BOLT.bite;
        b.y = p.y + y * BOLT.bite;
        b.z = p.z + z * BOLT.bite;
        b.dx = x;
        b.dy = y;
        b.dz = z;
        if (b.men.length) b.nail = this.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z));
        this.hang(b, b.nail, p);
      } else continue;
      this.emit(EventKind.Bolt, b.id, BoltNews.Sticks + 8 * b.men.length, p.x, p.z);
    }
  }

  /** What is on it hangs from what it is in now. */
  private hang(b: Bolt, on: Body | null, p: { x: number; y: number; z: number }) {
    for (const m of b.men) {
      if (m.joint?.isValid()) this.world.removeImpulseJoint(m.joint, true);
      m.joint = null;
      const chest = this.minions.list[m.id]?.parts[1];
      if (!chest || !on || this.minions.list[m.id].state !== MinionState.Ragdoll) continue;
      const t = chest.translation(), o = on.translation(), q = on.rotation(), a = unturned(q, t.x - o.x, t.y - o.y, t.z - o.z);
      m.joint = this.world.createImpulseJoint(this.R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: a[0], y: a[1], z: a[2] }), chest, on, true);
      m.joint.setContactsEnabled(false);
    }
    void p;
    this.ends(b);
  }

  /** It lies on the ground: nobody is nailed by it. */
  private lies(b: Bolt, p: { x: number; y: number; z: number }, x: number, z: number) {
    const d = dsqrt(x * x + z * z) + 1e-9;
    b.on = BoltOn.Flat;
    b.x = p.x;
    b.y = this.terrain.heightAt(p.x, p.z) + 0.06;
    b.z = p.z;
    b.dx = x / d;
    b.dy = 0;
    b.dz = z / d;
    for (const m of b.men) if (m.joint?.isValid()) this.world.removeImpulseJoint(m.joint, true);
    b.men.length = 0;
    this.ends(b);
  }

  /** It is no ball any more. */
  private ends(b: Bolt) {
    if (b.slot >= 0) this.castle.removeBall(b.slot);
    b.slot = -1;
  }

  /** He has his foot back. */
  private free(b: Bolt) {
    if (b.foot?.isValid()) this.world.removeImpulseJoint(b.foot, true);
    b.foot = null;
    if (b.nail) this.world.removeRigidBody(b.nail);
    b.nail = null;
    const t = this.giants?.list.find((g) => g.id === b.host), at = t?.g.middle;
    if (t && !this.list.some((o) => o !== b && o.foot && o.host === b.host)) t.g.nailed = -1;
    if (t && at && t.g.mode < GiantMode.Dead) this.emit(EventKind.Bolt, b.id, BoltNews.Free, at.x, at.z);
  }

  /** Gone from the world, and whoever hung on it falls. */
  private drop(b: Bolt) {
    this.ends(b);
    for (const m of b.men) if (m.joint?.isValid()) this.world.removeImpulseJoint(m.joint, true);
    if (b.foot) this.free(b);
    else if (b.nail) this.world.removeRigidBody(b.nail);
  }

  hashInto(out: number[]) {
    out.push(this.list.length, this.nailed[0], this.nailed[1], this.feet[0], this.feet[1]);
    for (const w of this.wary) out.push(w[0], w[1]);
    for (const b of this.list) out.push(b.id, b.on, b.host, b.part, b.x, b.y, b.z, b.men.length, b.until);
  }

  collect(out: Float32Array): number {
    let n = 0;
    for (const b of this.list) {
      if (b.on === BoltOn.Air || b.y < -50 || (n + 1) * BOLT_STRIDE > out.length) continue;
      let x = b.x, y = b.y, z = b.z, dx = b.dx, dy = b.dy, dz = b.dz;
      const body = b.on === BoltOn.Stone ? (this.castle.shattered[b.host] ? null : this.castle.bodies[b.host]) : b.on === BoltOn.Giant ? (this.giants?.list.find((g) => g.id === b.host)?.g.bodies[b.part] ?? null) : undefined;
      if (body === null) continue;
      if (body) {
        const p = body.translation(), q = body.rotation();
        [x, y, z] = turned(q, x, y, z);
        x += p.x;
        y += p.y;
        z += p.z;
        [dx, dy, dz] = turned(q, dx, dy, dz);
      }
      out.set([b.id, b.team, b.on, x, y, z, dx, dy, dz, b.men.length], n * BOLT_STRIDE);
      n++;
    }
    return n;
  }
}
