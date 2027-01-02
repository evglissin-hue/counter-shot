// The harpoon's line (phase 5, 5.5). A harpoon flies like any shot, with a rope
// behind it. What it strikes it has hold of: a stone in a wall, a gun on its
// bed, a man, a giant's leg, or only the turf. Then its crew wind, and the rope
// comes tight. It is a spring and nothing else: how hard it pulls is how far it
// is stretched, and when something gives, what was in the spring goes into what
// came loose, which is why that comes flying. Or the rope gives: over what it
// can bear its strands part one after the other, so whoever is at the winch
// winds, listens, lets it breathe and winds again. What pulls at a keep that
// has been cut pulls it over (Statics.hauls). A giant is pulled by the leg,
// with the force there is in the rope, and what he makes of that is his affair.
//
// A rope can be cut: by men who get at it where it hangs low, by a burst beside
// it, by a ball through it. And while it is out, its engine waits.
//
// Deterministic: lines in the order of their emplacements, pieces by distance
// and id, + - * / and core's square root.

import { Limb, LINE, REMOUNT, SLOTS_PER_CASTLE, type Emplacement, type Stone } from "@keepfall/content";
import { dsqrt } from "@keepfall/core";
import type { CastleSim } from "./castleSim";
import { EventKind } from "./frame";
import { GiantMode } from "./giant";
import type { Giants } from "./giants";
import { isWorker, MinionState, type Minions } from "./minions";
import { OutCause, segPoint2, type Mounts } from "./mounts";
import type { Statics } from "./statics";
import type { Terrain } from "./terrain";
import { UPGRADES } from "@keepfall/content";

export const enum LineState {
  /** The rope lies on its drum (the next dart is laid, or about to be). */
  Coiled = 0,
  /** The dart is in the air, the rope running out behind it. */
  Out = 1,
  /** It has hold of something that holds. */
  Fast = 2,
  /** It has hold of something that has come loose, and brings it in. */
  Drag = 3,
  /** Nothing on the end of it: they wind it in. */
  Back = 4,
}

/** What the dart is in. */
export const enum LineOn {
  Turf = 0,
  Stone = 1,
  Man = 2,
  Giant = 3,
  Gun = 4,
}

/** What a Line event tells (its second number, with what the dart is in times 8). */
export const enum LineNews {
  /** It has hold. */
  Fast = 1,
  /** What it had hold of has come away. */
  Gives = 2,
  /** The rope has parted. */
  Snaps = 3,
  /** Somebody, or something, has cut it. */
  Cut = 4,
  /** The giant on the end of it is going over. */
  Fells = 5,
  /** It is wound in. */
  Home = 6,
}

export interface Line {
  emp: number;
  team: 0 | 1;
  state: LineState;
  on: LineOn;
  /** The stone, man, giant or emplacement it is in, and the part of a giant. */
  id: number;
  part: number;
  /** Where the dart is now and which way it points (a unit vector). */
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  /** The same in the frame of the body it is in (a stone's, a giant's part's). */
  at: [number, number, number];
  way: [number, number, number];
  /** How long the rope is between drum and dart when nothing pulls at it (m), and how hard it pulls now (N). */
  len: number;
  pull: number;
  /** How far what it has hold of has worked loose, and how much of the rope is gone (0 to 1). */
  worn: number;
  frayed: number;
  /** Is somebody winding, by his captain's word; and for how many ticks nobody has said a word. */
  heave: boolean;
  idle: number;
  /** Ticks in this state; ticks men have hacked at it; and whether it has to be spliced before it goes out again. */
  t: number;
  hacked: number;
  broken: boolean;
  /** For so many ticks what it brings in has hardly moved; or a giant who is nailed has been pulled at hard. */
  stuck: number;
  /** The ball that is the dart while it flies (-1), its shot, and where it was before this step. */
  slot: number;
  shot: number;
  from: [number, number, number];
}

/** Per line that is out: [emplacement, state, on, x, y, z, dx, dy, dz, the strain (share of what snaps it), how far its hold has worked loose, how much of the rope is gone, the rope's length, 1 while they wind]. */
export const LINE_STRIDE = 14;

type V3 = [number, number, number];
interface Turned {
  x: number;
  y: number;
  z: number;
  w: number;
}
/** A vector turned by a rotation, and back. */
function turned(q: Turned, x: number, y: number, z: number): V3 {
  const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
  return [x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz, z + q.w * tz + q.x * ty - q.y * tx];
}
const unturned = (q: Turned, x: number, y: number, z: number): V3 => turned({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, x, y, z);

/** The parts of a giant a dart sits in as if in a tree. */
const LEGS: readonly number[] = [Limb.ThighL, Limb.ThighR, Limb.ShinL, Limb.ShinR, Limb.FootL, Limb.FootR];

/** What it takes to fetch this piece out of its place (N). */
export function holdOf(s: Stone): number {
  const H = LINE.hold, base = s.part === "gate" ? H.gate : s.part === "storey" ? H.floor : s.look === "boulder" ? H.boulder : s.look === "log" || s.material === "wood" ? H.log : s.material === "stone" ? H.brick : H.other;
  const k = s.hard ?? 1;
  if (k <= 1) return base;
  // (k to the power LINE.hard, near enough, without a logarithm: between its square root and itself.)
  const r = dsqrt(k), q = dsqrt(r);
  return base * (q + (r - q) * ((LINE.hard - 0.25) / 0.25));
}

export class Lines {
  /** One for every harpoon, in the order of their emplacements. */
  readonly list: Line[] = [];
  /** Ticks each of them still has to wait before it can be fired is the sandbox's business: it is told here when the rope is home. */
  home: (emp: number, scale: number) => void = () => {};
  /** ... and so are the masons, who have nothing to put back where a stone has been fetched away, until then. */
  taken: (id: number, until: number) => void = () => {};
  giants: Giants | null = null;
  /** What they have just fetched, on its way out past what it was wedged between: until when, and what it collides with otherwise. */
  private slips: Array<{ id: number; until: number; groups: number }> = [];
  private now = 0;
  /** How many of each kind a side has fetched: pieces of masonry, guns, giants (for the end, and for a siege's honours). */
  readonly fetched: [V3, V3] = [[0, 0, 0], [0, 0, 0]];

  constructor(
    private castle: CastleSim,
    private terrain: Terrain,
    private minions: Minions,
    private mounts: Mounts,
    private statics: Statics | null,
    private emplacements: readonly Emplacement[],
    private emit: (kind: EventKind, a: number, b: number, c: number, d: number) => void,
  ) {
    for (const e of emplacements) {
      if (e.weapon !== "harpoon" || e.empty) continue;
      this.list.push({ emp: e.id, team: e.id < SLOTS_PER_CASTLE ? 1 : 0, state: LineState.Coiled, on: LineOn.Turf, id: -1, part: 0, x: e.x, y: e.y, z: e.z, dx: 0, dy: 0, dz: 1, at: [0, 0, 0], way: [0, 0, 1], len: 0, pull: 0, worn: 0, frayed: 0, heave: false, idle: 0, t: 0, hacked: 0, broken: false, stuck: 0, slot: -1, shot: -1, from: [e.x, e.y, e.z] });
    }
  }

  of(emp: number): Line | null {
    return this.list.find((l) => l.emp === emp) ?? null;
  }

  /** The line whose dart this ball is (null: none's). */
  dart(slot: number): Line | null {
    for (const l of this.list) if (l.state === LineState.Out && l.slot === slot) return l;
    return null;
  }

  /** Is the rope on its drum? */
  coiled(emp: number): boolean {
    const l = this.of(emp);
    return !l || l.state === LineState.Coiled;
  }

  /** The dart is on its way: this ball, of this shot. */
  cast(emp: number, slot: number, shot: number) {
    const l = this.of(emp), e = this.emplacements[emp];
    if (!l) return;
    Object.assign(l, { state: LineState.Out, on: LineOn.Turf, id: -1, part: 0, len: 0, pull: 0, worn: 0, frayed: 0, heave: false, idle: 0, t: 0, hacked: 0, broken: false, stuck: 0, slot, shot });
    l.from = [e.x, e.y, e.z];
    l.x = e.x;
    l.y = e.y;
    l.z = e.z;
  }

  /** His captain says wind, or stop winding. */
  haul(emp: number, on: boolean) {
    const l = this.of(emp);
    if (!l) return;
    l.heave = on && l.state !== LineState.Coiled;
    l.idle = 0;
  }

  /** Where the rope leaves the engine. */
  private head(l: Line): V3 {
    const e = this.emplacements[l.emp];
    return [e.x, e.y, e.z];
  }

  /** What a foundry has done for a rope: it bears so many times as much, or runs home so many times as fast. */
  private made(l: Line, what: "bears" | "runs"): number {
    const u = this.emplacements[l.emp].upgrade;
    return (u && UPGRADES[u][what]) || 1;
  }

  /** Before the world's step: they wind, and the rope pulls. */
  before(tick: number) {
    this.now = tick;
    if (this.slips.length) this.slips = this.slips.filter((q) => !this.clear(q));
    if (this.statics) this.statics.hauls.length = 0;
    for (const l of this.list) {
      if (l.state !== LineState.Fast && l.state !== LineState.Drag) continue;
      if (!this.mounts.up(l.emp)) {
        // The engine is down, and the rope with it.
        this.part(l, LineNews.Cut);
        continue;
      }
      if (!this.follow(l)) {
        this.back(l);
        continue;
      }
      const [hx, hy, hz] = this.head(l), rx = hx - l.x, ry = hy - l.y, rz = hz - l.z, far = dsqrt(rx * rx + ry * ry + rz * rz) + 1e-9;
      this.wind(l, far);
      if (l.pull > 0) this.tug(l, rx / far, ry / far, rz / far, far, tick);
    }
  }

  /** The drum: how long the rope is now, how hard it pulls, and what that does to it. */
  private wind(l: Line, far: number) {
    const L = LINE, own = !l.heave && l.idle++ > L.waits, drag = l.state === LineState.Drag, big = l.on === LineOn.Giant;
    // (What has come loose is brought in at a run. A giant who leans on the rope has to be taken off his feet before he has his balance again.)
    const most = drag && !big ? L.light : (big ? L.giant.crew : L.crew) * (own ? L.own.pull : 1), speed = drag && !big ? L.brings : (big ? L.giant.winch : L.winch) * (own ? L.own.speed : 1);
    if (l.heave || own || drag) {
      // (Slack is taken in at once: it only has to be picked up.)
      if (l.len > far) l.len = far;
      const k = 1 - l.pull / most;
      if (k > 0) l.len -= (speed * k) / 60;
      else if (drag) l.len = far - most / L.stiff;
    } else l.len += (L.ease * (l.pull > 0 ? 1 : 0)) / 60;
    l.pull = far > l.len ? (far - l.len) * L.stiff : 0;
    const bears = this.made(l, "bears");
    if (l.pull > L.safe * bears) {
      const over = (l.pull - L.safe * bears) / ((L.snap - L.safe) * bears);
      l.frayed += (over * over * 0.8 + 0.2) / L.lasts;
    }
    l.t++;
  }

  /** What the pull does at the other end: (x, y, z) is the way to the engine. */
  private tug(l: Line, x: number, y: number, z: number, far: number, tick: number) {
    const L = LINE, C = this.castle, J = l.pull / 60;
    if (l.on === LineOn.Stone) {
      const s = C.layout.stones[l.id];
      if (l.state === LineState.Fast && C.fills(l.id)) {
        const loose = C.dynamic[l.id] === 1, i = this.statics && !loose ? this.statics.structureOf(l.id) : -1;
        if (i >= 0) this.statics!.hauls.push(i, l.y, x * l.pull * L.leans, z * l.pull * L.leans);
        this.work(l, holdOf(s) * (loose ? L.loose : 1));
        return;
      }
      const b = C.bodies[l.id];
      if (C.frozen[l.id]) C.shove(l.id, 0, 0, 0);
      const v = b.linvel(), fast = v.x * x + v.y * y + v.z * z;
      if (fast < L.most) b.applyImpulse({ x: x * J, y: y * J + J * 0.1, z: z * J }, true);
      l.stuck = fast < 0.5 ? l.stuck + 1 : 0;
      return;
    }
    if (l.on === LineOn.Gun) return this.work(l, L.gun);
    if (l.on === LineOn.Giant) {
      const t = this.giants!.list.find((g) => g.id === l.id)!, b = t.g.bodies[l.part];
      if (b.isDynamic()) b.applyImpulseAtPoint({ x: x * J, y: y * J, z: z * J }, { x: l.x, y: l.y, z: l.z }, true);
      l.stuck = t.g.nailed >= 0 && l.pull > L.giant.trips ? l.stuck + 1 : 0;
      if (l.stuck >= L.giant.trip) t.g.die();
      return;
    }
    if (l.on === LineOn.Man) {
      const b = this.minions.list[l.id].parts[1];
      if (!b) return;
      const v = b.linvel(), near = far - L.near, go = near < 6 ? L.man * (near > 0 ? near / 6 : 0) : L.man;
      // (He weighs nothing to speak of: he comes as fast as the drum turns.)
      b.setLinvel({ x: v.x + (x * go - v.x) * 0.2, y: v.y + (l.y - this.terrain.heightAt(l.x, l.z) < 0.9 ? 0.5 : 0), z: v.z + (z * go - v.z) * 0.2 }, true);
      if (l.pull > 4000) {
        l.pull = 4000;
        l.len = far - l.pull / L.stiff;
      }
    }
    void tick;
  }

  /** What holds works loose under the strain. */
  private work(l: Line, hold: number) {
    const r = l.pull / hold;
    l.worn += (r * r * (0.4 + 0.6 * r) * (5 / LINE.wear)) / 60;
  }

  /** Where the dart is now, by what it is in. False: it has nothing to hold on to any more. */
  private follow(l: Line): boolean {
    const C = this.castle;
    if (l.on === LineOn.Turf) return true;
    if (l.on === LineOn.Gun) return this.mounts.up(l.id);
    if (l.on === LineOn.Stone) {
      if (C.shattered[l.id] || C.busy[l.id] === 2) return false;
      const b = C.bodies[l.id];
      this.pose(l, b.translation(), b.rotation());
      return true;
    }
    if (l.on === LineOn.Man) {
      const m = this.minions.list[l.id], b = m?.parts[1];
      if (!b || m.state !== MinionState.Ragdoll) return false;
      this.pose(l, b.translation(), b.rotation());
      return true;
    }
    const t = this.giants?.list.find((g) => g.id === l.id);
    if (!t) return false;
    const b = t.g.bodies[l.part];
    this.pose(l, b.translation(), b.rotation());
    return true;
  }

  private pose(l: Line, p: { x: number; y: number; z: number }, q: Turned) {
    const a = turned(q, l.at[0], l.at[1], l.at[2]), w = turned(q, l.way[0], l.way[1], l.way[2]);
    l.x = p.x + a[0];
    l.y = p.y + a[1];
    l.z = p.z + a[2];
    l.dx = w[0];
    l.dy = w[1];
    l.dz = w[2];
  }

  /** The dart has gone into something (`id`, `part`); the body it is in, if it is in one. */
  private bite(l: Line, on: LineOn, id: number, part = 0, body: { translation(): { x: number; y: number; z: number }; rotation(): Turned } | null = null) {
    if (l.slot >= 0) this.castle.removeBall(l.slot);
    l.slot = -1;
    l.state = on === LineOn.Man ? LineState.Drag : LineState.Fast;
    l.on = on;
    l.id = id;
    l.part = part;
    l.t = l.idle = l.hacked = 0;
    l.worn = 0;
    const [hx, hy, hz] = this.head(l);
    l.len = dsqrt((l.x - hx) * (l.x - hx) + (l.y - hy) * (l.y - hy) + (l.z - hz) * (l.z - hz)) + 0.6;
    l.pull = 0;
    if (body) {
      const p = body.translation(), q = body.rotation();
      l.at = unturned(q, l.x - p.x, l.y - p.y, l.z - p.z);
      l.way = unturned(q, l.dx, l.dy, l.dz);
    }
    this.emit(EventKind.Line, l.emp, LineNews.Fast + on * 8, l.x, l.z);
  }

  /** The dart has met a man on its way: he is on the end of it. */
  man(l: Line, id: number) {
    const b = this.minions.list[id]?.parts[1];
    if (b) this.bite(l, LineOn.Man, id, 0, b);
  }

  /** ... or a giant, in this part of him. */
  giant(l: Line, id: number, part: number) {
    const t = this.giants?.list.find((g) => g.id === id);
    if (t && t.g.mode < GiantMode.Dead) this.bite(l, LineOn.Giant, id, part, t.g.bodies[part]);
  }

  /** After the world's step: where the dart has got to, and what has given. */
  after(tick: number) {
    for (const l of this.list) {
      if (l.state === LineState.Coiled) continue;
      if (l.state === LineState.Out) this.flies(l, tick);
      else if (l.state === LineState.Back) {
        l.t++;
        const [hx, hy, hz] = this.head(l), dx = hx - l.x, dy = hy - l.y, dz = hz - l.z, d = dsqrt(dx * dx + dy * dy + dz * dz), step = (LINE.back * this.made(l, "runs")) / 60;
        if (d <= step) {
          l.state = LineState.Coiled;
          l.heave = false;
          this.emit(EventKind.Line, l.emp, LineNews.Home, hx, hz);
          this.home(l.emp, l.broken ? LINE.spliced : 1);
          continue;
        }
        const k = step / d;
        l.x += dx * k;
        l.z += dz * k;
        // (It is dragged along the ground.)
        const g = this.terrain.heightAt(l.x, l.z) + 0.1, y = l.y + dy * k;
        l.y = y > g + 0.5 ? y - 0.1 : g;
      } else this.holds(l, tick);
    }
  }

  private flies(l: Line, tick: number) {
    const C = this.castle, ball = C.balls[l.slot];
    l.t++;
    if (!ball || !ball.alive) return this.back(l);
    const p = ball.body.translation(), v = dsqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz) + 1e-9;
    l.x = p.x;
    l.y = p.y;
    l.z = p.z;
    l.dx = ball.vx / v;
    l.dy = ball.vy / v;
    l.dz = ball.vz / v;
    // A gun in its way, of the other side's.
    const from = l.from, foe = l.team === 1 ? SLOTS_PER_CASTLE : 0;
    for (let i = foe; i < foe + SLOTS_PER_CASTLE; i++) {
      const e = this.emplacements[i];
      if (!e || e.empty || !this.mounts.up(i) || !this.mounts.live(i)) continue;
      const [cx, cy, cz] = this.mounts.centre(i), r = this.mounts.girth(i) + 0.25;
      if (segPoint2(from[0], from[1], from[2], p.x, p.y, p.z, cx, cy, cz) > r * r) continue;
      l.x = cx;
      l.y = cy;
      l.z = cz;
      return this.bite(l, LineOn.Gun, i);
    }
    l.from = [p.x, p.y, p.z];
    if (ball.touchedNow) {
      if (ball.struck >= 0 && !C.shattered[ball.struck]) {
        if (C.layout.stones[ball.struck].part === "banner" || C.spared?.[ball.struck]) return this.back(l, true);
        return this.bite(l, LineOn.Stone, ball.struck, 0, C.bodies[ball.struck]);
      }
      if (C.foreign.some((f) => f[0] === l.slot && this.terrain.handles.has(f[1]))) return this.bite(l, LineOn.Turf, -1);
    }
    const [hx, hy, hz] = this.head(l), far = (p.x - hx) * (p.x - hx) + (p.y - hy) * (p.y - hy) + (p.z - hz) * (p.z - hz);
    if (far > LINE.rope * LINE.rope || l.t > 600) this.back(l, true);
    void tick;
  }

  /** It has hold of something: has that given, or the rope? */
  private holds(l: Line, tick: number) {
    const L = LINE;
    if (l.pull >= L.snap * this.made(l, "bears") || l.frayed >= 1) return this.part(l, LineNews.Snaps);
    if (l.on === LineOn.Turf) {
      if (l.t >= L.turf) this.back(l);
      return;
    }
    if (l.t % 10 === 0 && this.hack(l)) return this.part(l, LineNews.Cut);
    if (l.on === LineOn.Stone) {
      if (l.state === LineState.Fast) {
        // (It has come down by itself, or somebody else has had it down: it is fetched all the same. Loose in its hole, it is wall.)
        if (!this.castle.fills(l.id)) {
          l.state = LineState.Drag;
          l.t = l.stuck = 0;
        } else if (l.worn >= 1) this.fetch(l);
      } else if (l.t >= L.drags || l.stuck >= L.stuck || this.close(l)) this.back(l);
    } else if (l.on === LineOn.Gun) {
      if (l.worn < 1) return;
      this.mounts.knockOut(l.id, OutCause.Hauled, l.shot, tick);
      this.mounts.guns[l.id].at = tick + L.remount - REMOUNT.ticks;
      this.fetched[l.team][1]++;
      this.emit(EventKind.Line, l.emp, LineNews.Gives + LineOn.Gun * 8, l.x, l.z);
      this.back(l);
    } else if (l.on === LineOn.Man) {
      if (l.t >= L.drags * 2 || this.close(l)) this.back(l);
    } else this.fells(l);
  }

  /** What became of the giant on the end of it. */
  private fells(l: Line) {
    const G = LINE.giant, t = this.giants?.list.find((g) => g.id === l.id);
    if (!t) return this.back(l);
    if (t.g.mode >= GiantMode.Dead) {
      if (!l.broken && l.state === LineState.Fast) {
        // He is going over: they let him.
        l.state = LineState.Drag;
        l.t = 0;
        this.fetched[l.team][2]++;
        this.emit(EventKind.Line, l.emp, LineNews.Fells + LineOn.Giant * 8, l.x, l.z);
      }
      if (l.t > 90) this.back(l);
      return;
    }
    if (l.pull < (LEGS.includes(l.part) ? G.leg : G.holds) && l.t < G.lasts) return;
    // It tears out of him, and a piece of him with it.
    const [hx, hy, hz] = this.head(l), x = hx - l.x, y = hy - l.y, z = hz - l.z, d = dsqrt(x * x + y * y + z * z) + 1e-9, k = G.tears / d;
    t.g.strike(l.part, { x: x * k, y: y * k, z: z * k }, { x: l.x, y: l.y, z: l.z });
    this.emit(EventKind.Line, l.emp, LineNews.Gives + LineOn.Giant * 8, l.x, l.z);
    this.back(l);
  }

  /** Is what it brings in near enough to let go of? */
  private close(l: Line): boolean {
    const [hx, , hz] = this.head(l);
    return (hx - l.x) * (hx - l.x) + (hz - l.z) * (hz - l.z) < LINE.near * LINE.near;
  }

  /** The stone comes out of its wall, and its neighbours with it, as fast as what was in the rope sends them. */
  private fetch(l: Line) {
    const L = LINE, C = this.castle, stones = C.layout.stones, s = stones[l.id], near: number[] = [];
    const kind = s.look === "boulder" ? "boulder" : s.look === "log" ? "log" : s.material === "stone" ? "brick" : "other";
    C.standingNear(l.x, l.y, l.z, L.tear, near);
    const far = (k: number) => { const o = stones[k]; return (o.x - l.x) * (o.x - l.x) + (o.y - l.y) * (o.y - l.y) + (o.z - l.z) * (o.z - l.z); };
    const along = near.filter((k) => k !== l.id && stones[k].part !== "banner" && stones[k].part !== "storey" && !C.spared?.[k] && !C.busy[k] && far(k) <= L.tear * L.tear)
      .map((k) => [far(k), k] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, L.takes[kind]).map((a) => a[1]);
    const out = [l.id, ...along].filter((k) => {
      if (C.dynamic[k]) C.shove(k, 0, 0, 0);
      else C.looseNow(k);
      return !C.shattered[k];
    });
    if (!C.shattered[l.id]) {
      const c = C.bodies[l.id].collider(0);
      if (!this.slips.some((q) => q.id === l.id)) this.slips.push({ id: l.id, until: this.now + L.slips, groups: c.collisionGroups() });
      c.setCollisionGroups(0);
    }
    let mass = 0;
    for (const k of out) mass += C.bodies[k].mass();
    const [hx, hy, hz] = this.head(l), x = hx - l.x, y = hy - l.y, z = hz - l.z, d = dsqrt(x * x + y * y + z * z) + 1e-9;
    const E = ((l.pull * l.pull) / (2 * L.stiff)) * L.share, v = mass > 0 ? dsqrt((2 * E) / mass) : 0, go = v < L.most ? v : L.most;
    for (const k of out) {
      // (The one it is in comes first, the others after it.)
      const g = k === l.id ? go : go * 0.75;
      C.bodies[k].setLinvel({ x: (x / d) * g, y: (y / d) * g + go * L.up, z: (z / d) * g }, true);
    }
    C.supportNow();
    C.impacts.push({ x: l.x, y: l.y, z: l.z, strength: 0.6 });
    for (const k of out) this.taken(k, this.now + L.taken);
    this.fetched[l.team][0] += 1 + along.length;
    this.emit(EventKind.Line, l.emp, LineNews.Gives + LineOn.Stone * 8, l.x, l.z);
    if (C.shattered[l.id]) return this.back(l);
    l.state = LineState.Drag;
    l.t = l.stuck = 0;
    l.worn = 0;
    // (It has spent most of what was in it.)
    l.len = d - L.light / L.stiff;
  }

  /** Is it out of its wall, or on the ground? Then it is a stone like any other again. */
  private clear(q: { id: number; until: number; groups: number }): boolean {
    const C = this.castle;
    if (C.shattered[q.id]) return true;
    const b = C.bodies[q.id], p = b.translation();
    if (this.now < q.until && p.y - C.layout.stones[q.id].hy > this.terrain.heightAt(p.x, p.z) + 0.05) return false;
    b.collider(0).setCollisionGroups(q.groups);
    return true;
  }

  /** Men of the other side at the rope, where they can reach it: have they got through? */
  private hack(l: Line): boolean {
    const K = LINE.cut, [hx, hy, hz] = this.head(l), x = l.x - hx, y = l.y - hy, z = l.z - hz, d = dsqrt(x * x + y * y + z * z) + 1e-9;
    let hands = 0;
    for (const m of this.minions.list) {
      if (m.team === l.team || m.state !== MinionState.Upright || m.wave < 0 || isWorker(m)) continue;
      // Where the rope passes him.
      const a = ((m.x - hx) * x + (m.z - hz) * z) / (x * x + z * z + 1e-9);
      if (a < 0.03 || a > 1) continue;
      const px = hx + x * a - m.x, pz = hz + z * a - m.z;
      if (px * px + pz * pz > K.near * K.near || hy + y * a - m.y > K.low || hy + y * a < m.y - 0.5) continue;
      if (++hands >= 4) break;
    }
    void d;
    l.hacked = hands ? l.hacked + 10 * hands : l.hacked > 5 ? l.hacked - 5 : 0;
    return l.hacked >= K.ticks;
  }

  /** A burst beside the rope. */
  burst(x: number, y: number, z: number, radius: number) {
    const r = radius * LINE.cut.burst;
    for (const l of this.list) {
      if (l.state !== LineState.Fast && l.state !== LineState.Drag) continue;
      const [hx, hy, hz] = this.head(l);
      if (segPoint2(hx, hy, hz, l.x, l.y, l.z, x, y, z) < r * r) this.part(l, LineNews.Cut);
    }
  }

  /** A shot that went from a to b in this step: through a rope? */
  crossed(shot: number, a: V3, b: V3, radius: number) {
    for (const l of this.list) {
      if ((l.state !== LineState.Fast && l.state !== LineState.Drag) || l.shot === shot) continue;
      const r = radius + LINE.cut.ball;
      if (lineGap2(this.head(l), [l.x, l.y, l.z], a, b) < r * r) this.part(l, LineNews.Cut);
    }
  }

  /** The rope is in two. */
  private part(l: Line, news: LineNews) {
    this.emit(EventKind.Line, l.emp, news + l.on * 8, l.x, l.z);
    l.broken = true;
    this.back(l, true);
  }

  /** They wind it in. `broken`: what hangs on the drum is the near half of it. */
  private back(l: Line, short = false) {
    if (l.slot >= 0) this.castle.removeBall(l.slot);
    l.slot = -1;
    l.state = LineState.Back;
    l.pull = 0;
    l.t = 0;
    l.worn = 0;
    void short;
  }

  hashInto(out: number[]) {
    for (const l of this.list) out.push(l.emp, l.state, l.on, l.id, l.part, l.x, l.y, l.z, l.len, l.pull, l.worn, l.frayed, l.heave ? 1 : 0, l.idle, l.t, l.hacked, l.broken ? 1 : 0, l.stuck, l.slot, l.shot);
    for (const f of this.fetched) out.push(...f);
    for (const q of this.slips) out.push(q.id, q.until);
  }

  collect(out: Float32Array): number {
    let n = 0;
    for (const l of this.list) {
      if (l.state === LineState.Coiled || (n + 1) * LINE_STRIDE > out.length) continue;
      out.set([l.emp, l.state, l.on, l.x, l.y, l.z, l.dx, l.dy, l.dz, l.pull / (LINE.snap * this.made(l, "bears")), l.worn > 1 ? 1 : l.worn, l.frayed > 1 ? 1 : l.frayed, l.len, l.heave || (l.idle > LINE.waits && l.state === LineState.Fast) ? 1 : 0], n * LINE_STRIDE);
      n++;
    }
    return n;
  }
}

/** The square of the nearest two stretches come to each other. */
export function lineGap2(p0: V3, p1: V3, q0: V3, q1: V3): number {
  const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = q1[0] - q0[0], vy = q1[1] - q0[1], vz = q1[2] - q0[2];
  const wx = p0[0] - q0[0], wy = p0[1] - q0[1], wz = p0[2] - q0[2];
  const a = ux * ux + uy * uy + uz * uz, b = ux * vx + uy * vy + uz * vz, c = vx * vx + vy * vy + vz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz;
  const clamp = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const D = a * c - b * b;
  let s = D > 1e-9 ? clamp((b * e - c * d) / D) : 0;
  const t = c > 1e-12 ? clamp((b * s + e) / c) : 0;
  s = a > 1e-12 ? clamp((b * t - d) / a) : 0;
  const x = wx + ux * s - vx * t, y = wy + uy * s - vy * t, z = wz + uz * s - vz * t;
  return x * x + y * y + z * z;
}
