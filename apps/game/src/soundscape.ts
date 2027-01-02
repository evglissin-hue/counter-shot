// The battle's sound from what the sim reports (cosmetic, page only): what
// each impact strikes (stone, timber, earth or water), the footfalls of
// marching ranks near the camera, pikes meeting where minions fight, men
// shouting and the low roar wherever the fighting is, the stream's murmur
// near the water, and crows over the woods when it is quiet. Sound.ts makes
// the sounds; this decides when and where. The battle's shape is here too:
// waves setting out, marching drums and tramp, cries and falls, gate blows,
// buildings rising and falling, masons' ropes, and your castle's alarms. And
// rope and spring (5.5): bolts going home or past the ear, and the harpoons'
// ropes from the cast until they are on the drum again.

import { BRIDGES, CRANE, hillAt, isBolt, isLine, MID_Z, ORGAN_KINDS, SLOTS_PER_CASTLE, STREAM, plotCentre, streamOffset, streamWidth, valleyHeight, type CastleLayout, type WeaponKind } from "@keepfall/content";
import { BOLT_STRIDE, BoltNews, BoltOn, CartNews, CartState, EVENT_STRIDE, EventKind, FIRE_STRIDE, GiantNews, HillNews, KEG_STRIDE, LADDER_STRIDE, LINE_STRIDE, LineNews, LineOn, LineState, MINION_STRIDE, PART_STRIDE, PLOT_STRIDE, PROJECTILE_STRIDE, ProjectileKind, WAGON_STRIDE, WORKS_STRIDE, type FrameData } from "@keepfall/sim";
import type { Listener } from "./render/api";
import { organWatch } from "./organWatch";
import type { RopeNow, Sound, Stuff } from "./sound";
import { pieceAt } from "./march/ropeWatch";
import { giantPart } from "./march/tallWatch";

export type Material = "stone" | "wood" | "earth" | "water";

/** Upright actions (sim army.ts Action). */
const WALK = 0, FIGHT = 2;
/** Footfalls a second of one marching pikeman (two a stride of 1.4 m at about 1.6 m/s). */
const STEPS_PER_MAN = 2.3;
/** At most this many pike clashes start in one sim frame. */
const CLASHES = 3;
/** Minion unit of a mason (they walk to work, not in a march). */
const MASON = 1;
/** Seconds a stone takes to be lifted (render/works.ts LAY_SECONDS). */
const LIFT = 1.15;
/** What a gate blow's impact strength is (sim army.ts). */
const BLOW = 0.12;
/** Plot states (structures.ts PlotState). */
const RISING = 1, STANDING = 2, RUINED = 3;
/** 5.5: a bolt is heard to go by from this near (m). */
const PAST = 13;
/** What a rope does, by lines.ts LineState (Coiled: it is on its drum, and not spoken of). */
const DOES: Record<number, RopeNow["does"] | undefined> = { [LineState.Out]: "out", [LineState.Fast]: "fast", [LineState.Drag]: "drag", [LineState.Back]: "back" };

/** The part of a MatchInfo this reads. */
interface MatchView {
  waves: [number, number];
  standing: [number, number];
  gateHits: [number, number];
  ladders: [number, number];
  /** 3.5: each castle's organs (the bell, the crane, the signal mast), if the match has them. */
  organs?: [Array<{ up: boolean }>, Array<{ up: boolean }>];
  result?: unknown;
}

export class Soundscape {
  /** How much blood the page shows (render/blood.ts): what comes off a man is heard only where it is seen. */
  gore: 0 | 1 | 2 = 2;
  /** Each fighting minion's ticks since its last blow, as last seen (a drop means a new blow). */
  private lastAct = new Map<number, number>();
  private walk = { w: 0, x: 0, y: 0, z: 0 };
  private fight = { n: 0, x: 0, y: 0, z: 0 };
  /** Where some of the fighters are (x, y, z triples), for shouts. */
  private fighters: number[] = [];
  private stepDebt = 0;
  private shoutDebt = 0;
  private crowIn = 18 + Math.random() * 25;
  /** Gate leaves (centres), which are timber. */
  private gates: Array<[number, number, number]> = [];
  /** Which castle is yours and which the enemy's (set by match()). */
  private me = 1;
  private foe = 0;
  private keepsSet = false;
  /** Seconds of page time (counted in update()), for rate limits. */
  private t = 0;
  private last = new Map<string, number>();
  private prevMatch: MatchView | null = null;
  private lastGateBlow = -99;
  /** The two nearest marching groups, and where each drum is in its beat. */
  private drums: Array<{ x: number; y: number; z: number } | null> = [null, null];
  private drumIn = [0, 0];
  private drumCount = [0, 0];
  /** Where fights were last seen (x, z, time), for a war cry when two lines first meet. */
  private fights: Array<{ x: number; z: number; t: number }> = [];
  /** Plots' states as last seen (castle * 8 + plot), the rising ones to saw at, and their stroke timers. */
  private plotState = new Map<number, number>();
  private sawing: Array<{ key: number; x: number; z: number }> = [];
  private sawIn = new Map<number, number>();
  /** The keg positions seen last frame (to tell a new one). */
  private kegs = new Set<string>();
  /** When each rope creak in the air ends. */
  private creaks: number[] = [];
  /** 3.5: each castle's bell and crane: the key piece's stone and where it is now (the jib, the bell itself), and whether it works. */
  private keyOf: Array<{ bell: number; crane: number }> = [{ bell: -1, crane: -1 }, { bell: -1, crane: -1 }];
  private keyAt: Array<{ bell: [number, number, number]; crane: [number, number, number] }> = [0, 1].map(() => ({ bell: [0, 10, 0], crane: [0, 5, 0] }));
  private organUp: boolean[][] = [[true, true, true], [true, true, true]];
  /** The side of the stream each marching man was last seen on (+1 towards +z), to tell one crossing. */
  private sides = new Map<number, number>();

  private layout!: CastleLayout;

  constructor(
    private sound: Sound,
    layout: CastleLayout,
  ) {
    this.setLayout(layout);
  }

  /** The castles that stand there (5.3: a match may bring others). */
  setLayout(layout: CastleLayout) {
    this.layout = layout;
    this.keepsSet = false;
    this.gates = layout.stones.filter((s) => s.part === "gate").map((s) => [s.x, s.y, s.z]);
    for (const o of layout.organs ?? []) {
      const kind = ORGAN_KINDS[o.organ];
      if (kind !== "bell" && kind !== "crane") continue;
      this.keyOf[o.castle][kind] = o.key;
      const s = layout.stones[o.key];
      this.keyAt[o.castle][kind] = [s.x, s.y, s.z];
    }
  }

  /** What an impact at a point struck. */
  material(x: number, y: number, z: number): Material {
    const half = streamWidth(x) / 2 + 0.4;
    const dz = z - (MID_Z + streamOffset(x));
    if (dz > -half && dz < half && y < STREAM.level + 0.8) return "water";
    for (const b of BRIDGES) {
      if (Math.abs(x - b.x) < b.width / 2 + 1.2 && Math.abs(z - b.z) < b.length / 2 + 1.2 && y < 2.5) return "wood";
    }
    for (const g of this.gates) {
      const gx = x - g[0], gz = z - g[2];
      if (gx * gx + gz * gz < 2.6 * 2.6 && y < 5.6) return "wood";
    }
    const ground = valleyHeight(x, z), c = this.castleAt(x, z);
    if (c >= 0 && y > ground + 0.35) return this.timber(c) ? "wood" : "stone";
    return y - ground < 1.0 ? "earth" : "stone";
  }

  /** The castle whose ground this is (-1: nobody's), and whether it is built of logs (5.3: the Timber Hold). */
  private castleAt(x: number, z: number): number {
    return Math.abs(x) < 20 ? this.layout.castleZ.findIndex((cz) => Math.abs(z - cz) < 20) : -1;
  }
  private timber(castle: number): boolean {
    return this.layout.forts?.[castle] === "hold";
  }

  /**
   * An impact the sim reported: the sound of what it struck (masonry keeps
   * the stone hit). `open` is the page's own budget for impacts this frame;
   * a blow on a gate has its own (three a second).
   */
  impact(x: number, y: number, z: number, strength: number, open = true) {
    const material = this.material(x, y, z);
    if (material === "wood" && Math.abs(strength - BLOW) < 0.004) {
      if (this.every("batter", 1 / 3)) this.sound.gateBoom(x, y, z);
      return;
    }
    if (!open) return;
    switch (material) {
      case "water":
        this.sound.splash(x, y, z, Math.min(1.4, 0.3 + strength));
        break;
      case "wood":
        this.sound.woodHit(x, y, z, strength);
        break;
      case "earth":
        this.sound.earthHit(x, y, z, strength);
        break;
      default:
        this.sound.impact(x, y, z, strength);
    }
  }

  /** A shot's first touch: into the ground it thumps (masonry, timber and water have their own sounds). */
  landed(x: number, y: number, z: number, weapon: WeaponKind | null) {
    // Only a touch at the ground itself: a ball that first meets a man has its thud already.
    if (y - valleyHeight(x, z) > 0.45 || this.material(x, y, z) !== "earth") return;
    // (A bolt has little earth to throw: what it has to say, it says where it sticks.)
    const s = weapon === "trebuchet" || weapon === "giant" || weapon === "bombard" ? 1.4 : weapon === "swivel" || weapon === "catapult" || (weapon !== null && (isBolt(weapon) || isLine(weapon))) ? 0.3 : weapon === "chainShot" ? 0.6 : weapon === "mortar" ? 0.7 : 0.85;
    this.sound.earthHit(x, y, z, s);
  }

  /** Per sim frame: who marches near the camera, who fights, and the new blows (pikes meeting). */
  frame(f: FrameData, ear: Listener) {
    const M = f.minions;
    let w = 0, wx = 0, wy = 0, wz = 0;
    let n = 0, fx = 0, fy = 0, fz = 0;
    let clashes = 0;
    this.fighters.length = 0;
    const seen = new Set<number>();
    const groups = new Map<number, { n: number; x: number; y: number; z: number }>();
    let marching = 0, mx = 0, my = 0, mz = 0;
    for (let i = 0; i < f.minionCount; i++) {
      const o = i * MINION_STRIDE;
      const id = M[o] | 0;
      const x = M[o + 1], y = M[o + 2], z = M[o + 3];
      const action = M[o + 7] | 0, act = M[o + 8];
      const dx = x - ear.x, dy = y - ear.y, dz = z - ear.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (action === WALK && (M[o + 9] | 0) !== MASON && d2 < 140 * 140) {
        // A marching group: men of a team within a 10 m cell.
        const key = ((Math.floor(x / 10) + 200) * 4096 + Math.floor(z / 10) + 2000) * 2 + ((M[o + 6] | 0) & 1);
        const g = groups.get(key);
        if (g) {
          g.n++;
          g.x += x;
          g.y += y;
          g.z += z;
        } else groups.set(key, { n: 1, x, y, z });
        if (d2 < 80 * 80) {
          marching++;
          mx += x;
          my += y;
          mz += z;
        }
      }
      if (action === WALK) {
        // Near ranks count most: a quarter at 14 m.
        const k = 1 / (1 + d2 / (14 * 14) * 3);
        w += k;
        wx += x * k;
        wy += y * k;
        wz += z * k;
      } else if (action === FIGHT) {
        seen.add(id);
        n++;
        fx += x;
        fy += y;
        fz += z;
        if (this.fighters.length < 48) this.fighters.push(x, y + 1.4, z);
        const prev = this.lastAct.get(id);
        this.lastAct.set(id, act);
        if (prev !== undefined && act < prev && clashes < CLASHES && d2 < 90 * 90) {
          clashes++;
          this.sound.clash(x, y + 1.3, z);
        }
      }
    }
    // Forget those no longer fighting.
    if (this.lastAct.size > seen.size + 64) for (const id of this.lastAct.keys()) if (!seen.has(id)) this.lastAct.delete(id);
    this.walk = w > 0 ? { w, x: wx / w, y: wy / w, z: wz / w } : { w: 0, x: 0, y: 0, z: 0 };
    this.fight = n > 0 ? { n, x: fx / n, y: fy / n, z: fz / n } : { n: 0, x: 0, y: 0, z: 0 };
    this.march(groups, marching, mx, my, mz, ear);
    this.meetings(f, ear);
    this.events(f, ear);
    this.organs(f);
    this.plots(f, ear);
    this.kegsSet(f);
    this.fire(f, ear);
    this.wheels(f, ear);
    this.passing(f, ear);
  }

  // ---- 5.5: rope and spring ----

  /** Each harpoon's rope that is out: where its engine stands, what its dart is in, and how hard it was pulled when last seen. */
  private ropes = new Map<number, { from: [number, number, number] | null; into: Stuff; strain: number }>();
  /** Bolts and darts that have been past the ear. */
  private gone = new Set<number>();

  private ropeOf(emp: number) {
    let r = this.ropes.get(emp);
    if (!r) this.ropes.set(emp, (r = { from: null, into: "turf", strain: 0 }));
    return r;
  }

  /** The harpoons' ropes as they are drawn (lines.ts LINE_STRIDE each), every page frame; `guns`: where every gun stands. */
  lines(rows: Float32Array, count: number, guns: ReadonlyArray<{ x: number; y: number; z: number }>) {
    for (let i = 0; i < count; i++) {
      const o = i * LINE_STRIDE, emp = rows[o] | 0, g = guns[emp], does = DOES[rows[o + 1]];
      if (!g || !does) continue;
      const r = this.ropeOf(emp), to = [rows[o + 3], rows[o + 4], rows[o + 5]] as const, from = (r.from = [g.x, g.y, g.z]), pulls = does === "fast" || does === "drag";
      if (pulls) r.strain = rows[o + 9];
      this.sound.rope(emp, {
        ours: (emp < SLOTS_PER_CASTLE ? 1 : 0) === this.me, does, from, to, into: r.into, strain: pulls ? rows[o + 9] : 0, loose: rows[o + 10], gone: rows[o + 11],
        length: pulls ? rows[o + 12] : Math.hypot(to[0] - g.x, to[1] - g.y, to[2] - g.z),
      });
    }
  }

  /** Is a harpoon's rope of ours off its drum? (Then it is neither wound nor loaded, whatever its clock says.) */
  private roped(): boolean {
    return [...this.ropes.keys()].some((e) => (e < SLOTS_PER_CASTLE ? 1 : 0) === this.me);
  }

  /** A ladder goes up against a wall (state 2), or comes down; or what this nation brings instead: an iron hook with a rope to it. */
  ladder(f: FrameData, id: number, state: number, x: number, z: number) {
    let hook = false;
    for (let i = 0; i < f.ladderCount; i++) if (f.ladders[i * LADDER_STRIDE] === id) hook = f.ladders[i * LADDER_STRIDE + 10] === 1;
    if (hook) this.sound.hook(x, state === 2 ? 7.5 : 2, z, state === 2);
    else if (state === 2) this.sound.ladderUp(x, 7.5, z);
    else this.sound.ladderDown(x, 1, z);
  }

  /** What is at this point of a castle, for the ear. */
  private stuffAt(x: number, y: number, z: number): Stuff {
    const s = pieceAt(this.layout, x, y, z);
    if (!s) return this.material(x, y, z) === "wood" ? "wood" : "stone";
    return s.part === "gate" ? "gate" : s.material === "stone" ? "stone" : "wood";
  }

  /** A rope's or a bolt's event, the k-th of this frame: the live battle's (events()) and a replay's alike. */
  spring(f: FrameData, k: number) {
    const o = k * EVENT_STRIDE, E = f.events, id = E[o + 1] | 0, news = E[o + 2] & 7, more = E[o + 2] >> 3, x = E[o + 3], z = E[o + 4];
    if (E[o] === EventKind.Bolt) return this.bolt(f, id, news, x, z);
    const r = this.ropeOf(id);
    let y = valleyHeight(x, z) + 1;
    for (let i = 0; i < f.lineCount; i++) if (f.lines[i * LINE_STRIDE] === id) y = f.lines[i * LINE_STRIDE + 4];
    const at = [x, y, z] as const, from = r.from ?? at;
    switch (news) {
      case LineNews.Fast:
        r.into = more === LineOn.Man ? "man" : more === LineOn.Giant ? "giant" : more === LineOn.Gun ? "iron" : more === LineOn.Turf ? "turf" : this.stuffAt(x, y, z);
        r.strain = 0;
        if (r.into === "man") this.sound.boltMan(x, y, z);
        else this.sound.boltHome(r.into, x, y, z, true);
        break;
      case LineNews.Gives:
        this.sound.ropeGives(r.into, x, y, z, r.from, r.strain);
        break;
      case LineNews.Snaps:
        this.sound.ropeParts(from, (id < SLOTS_PER_CASTLE ? 1 : 0) === this.me, r.strain);
        break;
      case LineNews.Cut:
        this.sound.ropeCut(from, at, r.strain);
        break;
      case LineNews.Fells:
        this.sound.ropeSings(from, r.strain);
        break;
      case LineNews.Home:
        this.sound.drumHome(x, valleyHeight(x, z) + 1, z);
        this.ropes.delete(id);
        break;
    }
  }

  private bolt(f: FrameData, id: number, news: number, x: number, z: number) {
    const ground = valleyHeight(x, z);
    if (news === BoltNews.Man) {
      // (It flies on with him: how high is the projectile's to say.)
      let y = ground + 1.2;
      for (let i = 0; i < f.projectileCount; i++) if (f.projectiles[i * PROJECTILE_STRIDE + 1] === id) y = f.projectiles[i * PROJECTILE_STRIDE + 3];
      this.sound.boltMan(x, y, z);
    } else if (news === BoltNews.Sticks) {
      for (let i = 0; i < f.boltCount; i++) {
        const o = i * BOLT_STRIDE, B = f.bolts;
        if (B[o] === id) this.sound.boltHome(B[o + 2] === BoltOn.Turf ? "turf" : this.stuffAt(B[o + 3], B[o + 4], B[o + 5]), x, B[o + 4], z);
      }
    } else if (news === BoltNews.Nails) {
      this.sound.boltHome("giant", x, ground + 0.5, z);
      this.sound.boltHome("turf", x, ground, z, true);
    } else if (news === BoltNews.Free) this.sound.boltOut(x, ground + 0.5, z);
  }

  /** A bolt or a dart that goes by close to the ear is heard as it does, once. */
  private passing(f: FrameData, ear: Listener) {
    for (let i = 0; i < f.projectileCount; i++) {
      const o = i * PROJECTILE_STRIDE, P = f.projectiles;
      if (P[o] !== ProjectileKind.Bolt && P[o] !== ProjectileKind.Dart) continue;
      const dx = P[o + 2] - ear.x, dy = P[o + 3] - ear.y, dz = P[o + 4] - ear.z, vx = P[o + 6], vy = P[o + 7], vz = P[o + 8];
      // Seconds until it is nearest (gone by, or only now leaving: less than none).
      const t = -(dx * vx + dy * vy + dz * vz) / (vx * vx + vy * vy + vz * vz + 1e-6);
      if (t < 0 || t > 1 / 30 || this.gone.has(P[o + 1])) continue;
      const qx = dx + vx * t, qy = dy + vy * t, qz = dz + vz * t, d = Math.hypot(qx, qy, qz);
      if (d > PAST) continue;
      if (this.gone.size > 32) this.gone.clear();
      this.gone.add(P[o + 1]);
      this.sound.boltPast(ear.x + qx, ear.y + qy, ear.z + qz, 1 - d / PAST);
    }
  }

  /** 5.2: the nearest wagon that is rolling, by how fast (a walking pace is all of it). */
  private wheels(f: FrameData, ear: Listener) {
    const n = f.wagonCount ?? 0, W = f.wagons;
    let best = -1, near = 90;
    for (let i = 0; i < n && W; i++) {
      const o = i * WAGON_STRIDE;
      if (W[o + 4] !== CartState.Roll && W[o + 4] !== CartState.Turn) continue;
      const d = Math.hypot(W[o + 5] - ear.x, W[o + 6] - ear.y, W[o + 7] - ear.z);
      if (d < near) [best, near] = [o, d];
    }
    if (best >= 0 && W) this.sound.setWheels(Math.min(1, W[best + 13] / 1.3), W[best + 5], W[best + 6], W[best + 7]);
    else this.sound.setWheels(0, 0, 0, 0);
  }

  /** 3.7: how much burns, weighed by how near it is, and where the heart of it is. */
  private fire(f: FrameData, ear: Listener) {
    let w = 0, x = 0, y = 0, z = 0, all = 0;
    for (let i = 0; i < f.fireCount; i++) {
      const o = i * FIRE_STRIDE, b = f.fires[o + 4];
      const d = Math.hypot(f.fires[o + 1] - ear.x, f.fires[o + 2] - ear.y, f.fires[o + 3] - ear.z);
      const k = b / (1 + d / 30);
      all += b;
      w += k;
      x += f.fires[o + 1] * k;
      y += f.fires[o + 2] * k;
      z += f.fires[o + 3] * k;
    }
    if (w > 0) this.sound.setFire(Math.min(1, Math.sqrt(all) / 6.5), x / w, y / w, z / w);
    else this.sound.setFire(0, 0, 0, 0);
  }

  /** True at most once in `gap` seconds for a kind of sound. */
  private every(key: string, gap: number): boolean {
    if (this.t - (this.last.get(key) ?? -99) < gap) return false;
    this.last.set(key, this.t);
    return true;
  }

  /** The two nearest marching groups carry a drum; the tramp bed grows with the men marching near. */
  private march(groups: Map<number, { n: number; x: number; y: number; z: number }>, n: number, x: number, y: number, z: number, ear: Listener) {
    const near: Array<{ d: number; x: number; y: number; z: number }> = [];
    for (const g of groups.values()) {
      if (g.n < 3) continue;
      const gx = g.x / g.n, gy = g.y / g.n, gz = g.z / g.n;
      const d = Math.hypot(gx - ear.x, gy - ear.y, gz - ear.z);
      if (d < 60) near.push({ d, x: gx, y: gy + 1.2, z: gz });
    }
    near.sort((a, b) => a.d - b.d);
    for (let i = 0; i < 2; i++) this.drums[i] = near[i] ?? null;
    if (n > 0) this.sound.setTramp(Math.min(1, n / 36), x / n, y / n, z / n);
    else this.sound.setTramp(0, 0, 0, 0);
  }

  /** A fight starting where none was within 20 m for 5 s: a war cry as the lines meet (one every 4 s). */
  private meetings(f: FrameData, ear: Listener) {
    const M = f.minions;
    for (const p of this.fights) if (this.t - p.t > 5) p.t = -99;
    let k = 0;
    for (let i = 0; i < f.minionCount && k < 96; i++) {
      const o = i * MINION_STRIDE;
      if ((M[o + 7] | 0) !== FIGHT) continue;
      k++;
      const x = M[o + 1], z = M[o + 3];
      let known = false;
      for (const p of this.fights) {
        if (p.t < 0 || (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) > 400) continue;
        known = true;
        p.t = this.t;
        break;
      }
      if (known) continue;
      let slot = this.fights.find((p) => p.t < 0);
      if (!slot) {
        if (this.fights.length >= 48) continue;
        slot = { x, z, t: this.t };
        this.fights.push(slot);
      }
      slot.x = x;
      slot.z = z;
      slot.t = this.t;
      if (Math.hypot(x - ear.x, z - ear.z) < 160 && this.every("warcry", 4)) this.sound.warCry(x, M[o + 2] + 1.4, z);
    }
  }

  /** The sim's events that sound here: men knocked down, the chain's sweep, a stone's lift. */
  private events(f: FrameData, ear: Listener) {
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      const kind = f.events[o];
      const a = f.events[o + 1], b = f.events[o + 2], c = f.events[o + 3], d = f.events[o + 4];
      if (kind === EventKind.Blood) {
        const dist = Math.hypot(a - ear.x, b - ear.y, c - ear.z);
        // A hard strike (a ball, a blast) keeps the body's thud; every man down cries and falls.
        if (d > 0.5 && this.every("thud", 0.16)) this.sound.thud(a, b, c, d);
        if (dist < 90) {
          if (this.every("cry", 1 / 3)) this.sound.cry(a, b, c);
          if (this.every("fall", 0.25)) this.sound.bodyFall(a, b - 0.9, c);
        }
      } else if (kind === EventKind.Torn) {
        // Where the most of him is.
        if (this.gore === 2 && this.every("rend", 0.09)) {
          for (let i = 0; i < f.partCount; i++) {
            const p = i * PART_STRIDE;
            if ((f.parts[p] | 0) !== (a | 0) || (f.parts[p + 1] | 0) !== 1) continue;
            this.sound.rend(f.parts[p + 2], f.parts[p + 3], f.parts[p + 4], 0.5 + Math.min(0.5, Math.hypot(c, d) / 60));
            break;
          }
        }
      } else if (kind === EventKind.Swept) {
        if (this.every("swish", 0.3)) this.sound.swish(b, c, d);
      } else if (kind === EventKind.Lit) {
        // Big pieces are heard to catch; sticks are not.
        const s = this.layout.stones[a | 0], v = s ? s.hx * s.hy * s.hz * 8 : 0;
        if (this.every("catch", 0.4)) this.sound.whoomp(b, c, d, Math.min(0.6, 0.15 + v * 0.2));
      } else if (kind === EventKind.Flare) {
        this.sound.whoomp(a, b, c, 1);
      } else if (kind === EventKind.Smoke) {
        this.sound.smokeShell(a, b, c);
      } else if (kind === EventKind.Ash) {
        if (this.every("ash", 0.3)) this.sound.woodHit(b, c, d, 0.55);
      } else if (kind === EventKind.Bucket) {
        if (this.every("bucket", 0.3)) this.sound.hiss(b, c, d, false);
      } else if (kind === EventKind.Doused) {
        if (this.every("doused", 0.5)) this.sound.hiss(b, c, d, true);
      } else if (kind === EventKind.Skip) {
        // (Off water its speed is given below nothing: that is a splash.)
        if (d < 0) this.sound.splash(a, b, c, 0.8);
        else this.sound.skip(a, b, c, Math.min(1, d / 75));
      } else if (kind === EventKind.Wagon) {
        // 5.2: a wagon broken up (the timbers, what it carried, and the oxen's opinion of it), seized, or its load going up.
        const y = valleyHeight(c, d) + 0.8, news = b | 0;
        if (news === CartNews.Smashed || news === CartNews.Over) {
          this.sound.crash(c, y, d);
          this.sound.spill(c, y, d);
          this.sound.low(c, y, d);
        } else if (news === CartNews.Held || news === CartNews.Taken || news === CartNews.Back) this.sound.low(c, y, d);
        else if (news === CartNews.Home || news === CartNews.Robbed) this.sound.creak(c, y + 4, d, 1.6);
      } else if (kind === EventKind.Giant) {
        // 5.4: a giant: his feet, what he has to say, what hits him, and all of him coming down at once.
        const news = b & 31, at = news === GiantNews.Struck ? giantPart(f, a, b >> 5) : null, y = valleyHeight(c, d);
        if (news === GiantNews.Step) this.sound.giantStep(c, y, d);
        else if (news === GiantNews.Comes) this.sound.giantVoice(c, y + 6, d, "wake");
        else if (at) {
          if (this.every(`giant-hit-${a}`, 0.12)) this.sound.giantHit(at.x, at.y, at.z, c / 40);
          if (c > 12 && this.every(`giant-hurt-${a}`, 2.5)) this.sound.giantVoice(at.x, at.y, at.z, "hurt");
        } else if (news === GiantNews.Knee) {
          this.sound.giantVoice(c, y + 5, d, "kneel");
          this.sound.giantStep(c, y, d);
        } else if (news === GiantNews.Falls) this.sound.giantVoice(c, y + 6, d, "fall");
        else if (news === GiantNews.Lies) this.sound.structureFall(c, y, d, 0.2);
      } else if (kind === EventKind.Line || kind === EventKind.Bolt) {
        this.spring(f, k);
      } else if (kind === EventKind.Hill) {
        if ((b | 0) === HillNews.Taken) {
          const h = hillAt(a | 0);
          this.sound.hornCall(h.x, valleyHeight(h.x, h.z) + 2, h.z, 0.25);
        }
      } else if (kind === EventKind.Laid) {
        this.lift(a | 0);
      } else if (kind === EventKind.OrganDown && (b | 0) === ORGAN_KINDS.indexOf("bell") && (a === 0 || a === 1)) {
        // 3.5: the bell falls: a ring in the air is cut short, with a clang.
        const [x, y, z] = this.keyAt[a].bell;
        this.sound.bellFall(a, x, y, z);
        organWatch.cut(a);
      }
    }
  }

  /**
   * 3.5: the bell rings from its tower when enemy men cross the stream towards that castle (at most once every 20 s a
   * castle), and the crane's wheel creaks while masons lay a piece at or above CRANE.low and the crane works.
   */
  private organs(f: FrameData) {
    if (!(this.layout.organs?.length)) return;
    // Where the key pieces are now (a stone that moved is in the frame).
    const bellId = [this.keyOf[0].bell, this.keyOf[1].bell], craneId = [this.keyOf[0].crane, this.keyOf[1].crane];
    for (let i = 0; i < f.stoneCount; i++) {
      const o = i * 8;
      const id = f.stones[o] | 0;
      for (const c of [0, 1]) {
        if (id === bellId[c]) this.keyAt[c].bell = [f.stones[o + 1], f.stones[o + 2], f.stones[o + 3]];
        else if (id === craneId[c]) this.keyAt[c].crane = [f.stones[o + 1], f.stones[o + 2], f.stones[o + 3]];
      }
    }
    // Crossings of the stream by men marching on a castle.
    const M = f.minions;
    const seen = new Set<number>();
    for (let i = 0; i < f.minionCount; i++) {
      const o = i * MINION_STRIDE;
      if ((M[o + 7] | 0) !== WALK || (M[o + 9] | 0) !== 0) continue; // pikemen on the march
      const id = M[o] | 0, x = M[o + 1], z = M[o + 3], team = (M[o + 6] | 0) & 1;
      const side = z - (MID_Z + streamOffset(x)) > 0 ? 1 : -1;
      seen.add(id);
      const was = this.sides.get(id);
      this.sides.set(id, side);
      if (was === undefined || was === side) continue;
      const castle = 1 - team;
      if (side === (this.layout.castleZ[castle] > MID_Z ? 1 : -1)) this.bellRings(castle);
    }
    if (this.sides.size > seen.size + 64) for (const id of this.sides.keys()) if (!seen.has(id)) this.sides.delete(id);
    // The crane's wheel.
    for (const c of [0, 1]) {
      let high = false;
      for (let i = 0; i < f.worksCount && !high; i++) {
        const o = i * WORKS_STRIDE;
        if ((f.works[o] | 0) !== c || f.works[o + 7] <= 0) continue;
        const s = this.layout.stones[f.works[o + 6] | 0];
        if (s && s.y - s.hy >= CRANE.low) high = true;
      }
      const [x, y, z] = this.keyAt[c].crane;
      this.sound.craneCreak(c, x, y - 7, z, high && this.organUp[c][1]);
    }
  }

  /** A castle's bell rings (if it works, and not within 20 s of its last ring). */
  private bellRings(castle: number) {
    if (!this.organUp[castle][0] || !this.every(`bell${castle}`, 20)) return;
    const [x, y, z] = this.keyAt[castle].bell;
    this.sound.bellRing(castle, x, y, z);
    organWatch.ring(castle);
  }

  /** A stone goes up the hoist: the rope and pulley at the gin pole (at most two at once). */
  private lift(id: number) {
    this.creaks = this.creaks.filter((e) => e > this.t);
    if (this.creaks.length >= 2) return;
    const s = this.layout.stones[id];
    if (!s) return;
    this.creaks.push(this.t + LIFT);
    this.sound.creak(s.x, Math.max(3, s.y), s.z, LIFT);
  }

  /** Plots: a buy of yours going through, buildings rising (sawing) and wrecked (a crash). */
  private plots(f: FrameData, ear: Listener) {
    for (let i = 0; i < f.plotCount; i++) {
      const o = i * PLOT_STRIDE;
      const castle = f.plots[o] | 0, plot = f.plots[o + 1] | 0, state = f.plots[o + 3] | 0;
      const key = castle * 8 + plot;
      const was = this.plotState.get(key);
      this.plotState.set(key, state);
      if (was === undefined || was === state) continue;
      const pc = plotCentre(castle, plot);
      if (state === RISING && was !== STANDING && castle === this.me) this.sound.purchase(pc.x, 1.5, pc.z);
      else if (state === RUINED && (was === STANDING || was === RISING) && this.every("crash", 0.5)) this.sound.crash(pc.x, 2, pc.z);
    }
    // One saw voice for each rising building, the nearest two.
    const rising: Array<{ key: number; d: number; x: number; z: number }> = [];
    for (const [key, st] of this.plotState) {
      if (st !== RISING) continue;
      const pc = plotCentre(key >> 3, key & 7);
      rising.push({ key, d: Math.hypot(pc.x - ear.x, pc.z - ear.z), x: pc.x, z: pc.z });
    }
    rising.sort((a, b) => a.d - b.d);
    this.sawing = rising.slice(0, 2);
  }

  /** A keg newly set at your wall: a short shrill whistle. */
  private kegsSet(f: FrameData) {
    const now = new Set<string>();
    for (let i = 0; i < f.kegCount; i++) {
      const o = i * KEG_STRIDE;
      const x = f.kegs[o], z = f.kegs[o + 2];
      const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
      now.add(key);
      if (this.kegs.has(key)) continue;
      if (Math.abs(z - this.layout.castleZ[this.me]) < 30 && this.every("alarm-keg", 20)) this.sound.alarm("keg");
    }
    this.kegs = now;
  }

  /**
   * The match as it is reported (each sim frame): waves setting out, blows on
   * your gate, ladders on your wall. `me` and `foe` are the castle indices.
   */
  match(info: MatchView, me: number, foe: number) {
    if (this.me !== me || this.foe !== foe || !this.keepsSet) {
      this.me = me;
      this.foe = foe;
      this.keepsSet = true;
      this.sound.setKeeps(this.keep(me), this.keep(foe));
    }
    if (info.organs) for (const c of [0, 1]) this.organUp[c] = info.organs[c].map((o) => o.up && (o as { keeper?: boolean }).keeper !== false);
    const prev = this.prevMatch;
    this.prevMatch = { waves: [info.waves[0], info.waves[1]], standing: [info.standing[0], info.standing[1]], gateHits: [info.gateHits[0], info.gateHits[1]], ladders: [info.ladders[0], info.ladders[1]] };
    if (!prev || info.result) return;
    for (const c of [me, foe]) {
      // A wave set out: the count rose and more men stand than before.
      if (info.waves[c] > prev.waves[c] && info.standing[c] > prev.standing[c] && this.every(`wave${c}`, 2)) {
        const g = this.gate(c);
        this.sound.drumFlourish(g.x, 3, g.z);
        if (c === foe) this.sound.hornCall(g.x, 8, g.z, 0.3);
      }
    }
    // Alarms for your castle, each at most once every 20 s.
    if (info.gateHits[me] > prev.gateHits[me]) {
      const quiet = this.t - this.lastGateBlow > 20;
      this.lastGateBlow = this.t;
      if (quiet && this.every("alarm-gate", 20)) this.sound.alarm("gate");
    }
    if (info.ladders[me] > prev.ladders[me] && this.every("alarm-ladder", 20)) this.sound.alarm("ladder");
  }

  /** A castle's keep, where its bell hangs. */
  private keep(c: number): { x: number; z: number } {
    let n = 0, x = 0, z = 0;
    for (const s of this.layout.stones) {
      if (s.part !== "keep" || Math.abs(s.z - this.layout.castleZ[c]) > 30) continue;
      n++;
      x += s.x;
      z += s.z;
    }
    return n ? { x: x / n, z: z / n } : { x: 0, z: this.layout.castleZ[c] };
  }

  /** The middle of a castle's gate. */
  private gate(c: number): { x: number; z: number } {
    let n = 0, x = 0, z = 0;
    for (const g of this.gates) {
      if (Math.abs(g[2] - this.layout.castleZ[c]) > 40) continue;
      n++;
      x += g[0];
      z += g[2];
    }
    return n ? { x: x / n, z: z / n } : { x: 0, z: this.layout.castleZ[c] };
  }

  /** A gun bought or upgraded in a slot of yours: coins and the first mallet there. */
  purchase(x: number, y: number, z: number) {
    this.sound.purchase(x, y, z);
  }

  private aimPrev: { yaw: number; pitch: number; weapon: WeaponKind | null } = { yaw: 0, pitch: 0, weapon: null };
  private reloadFor: WeaponKind | null = null;
  private reloadHeard = true;

  /** The gun you ride (every rendered frame): its carriage grinds as it turns. `riding` is false away from the sight. */
  gun(weapon: WeaponKind, yaw: number, pitch: number, yawRate: number, dt: number, riding: boolean) {
    const p = this.aimPrev;
    let speed = 0;
    if (riding && p.weapon === weapon && dt > 0) speed = Math.hypot(yaw - p.yaw, pitch - p.pitch) / dt / yawRate;
    this.aimPrev = { yaw, pitch, weapon };
    const heavy = weapon === "longGun" || weapon === "trebuchet" || weapon === "bombard" || weapon === "harpoon" ? 1 : weapon === "mortar" ? 0.85 : weapon === "chainShot" ? 0.7 : weapon === "springald" ? 0.4 : 0.25;
    this.sound.traverse(riding ? speed : 0, heavy, dt);
  }

  /** The reload of the gun you ride (each sim frame): the crew is heard at work a little past halfway (5.5: at a crank, from the start: it is most of what they do). */
  reload(weapon: WeaponKind, left: number, total: number, riding: boolean) {
    if (weapon !== this.reloadFor) {
      this.reloadFor = weapon;
      this.reloadHeard = true;
      return;
    }
    const winds = isBolt(weapon) || isLine(weapon), out = isLine(weapon) && this.roped();
    if (left <= 0) {
      this.reloadHeard = true;
      return;
    }
    if (left > total * 0.9) this.reloadHeard = false;
    if (!this.reloadHeard && !out && left < total * (winds ? 0.86 : 0.45)) {
      this.reloadHeard = true;
      if (riding) this.sound.reloadWork(weapon);
    }
  }

  /** ... and it can be fired again. */
  ready(weapon: WeaponKind) {
    if (!isLine(weapon) || !this.roped()) this.sound.ready(weapon);
  }

  /** The marching drums' beats and the saws' strokes. */
  private beats(dt: number) {
    for (let i = 0; i < 2; i++) {
      const d = this.drums[i];
      if (!d) {
        this.drumIn[i] = 0;
        continue;
      }
      this.drumIn[i] -= dt;
      if (this.drumIn[i] <= 0) {
        this.drumIn[i] = Math.max(0, this.drumIn[i]) + 0.52;
        this.sound.marchDrum(d.x, d.y, d.z, this.drumCount[i]++ % 2 === 0);
      }
    }
    const live = new Set<number>();
    for (const w of this.sawing) {
      live.add(w.key);
      const left = (this.sawIn.get(w.key) ?? Math.random() * 0.6) - dt;
      if (left <= 0) {
        this.sound.saw(w.x, 2, w.z);
        this.sawIn.set(w.key, 0.85 + Math.random() * 0.4);
      } else this.sawIn.set(w.key, left);
    }
    for (const key of this.sawIn.keys()) if (!live.has(key)) this.sawIn.delete(key);
  }

  /** Per rendered frame: footfalls, shouts, the beds (stream, fighting) and the crows. */
  update(dt: number, ear: Listener) {
    const s = this.sound;
    this.t += dt;
    s.rubble.timber = this.timber(this.castleAt(s.rubble.x, s.rubble.z));
    this.beats(dt);
    // Footfalls of the ranks nearest the camera, spread around where they are.
    const walk = this.walk;
    if (walk.w > 0.02) {
      this.stepDebt += Math.min(16, walk.w * STEPS_PER_MAN) * dt;
      let k = 0;
      while (this.stepDebt >= 1 && k < 4) {
        this.stepDebt -= 1;
        k++;
        const j = 2 + 3 * Math.random();
        const a = Math.random() * Math.PI * 2;
        s.footstep(walk.x + Math.cos(a) * j, walk.y, walk.z + Math.sin(a) * j, Math.min(1, 0.35 + walk.w * 0.12));
      }
      if (this.stepDebt > 3) this.stepDebt = 3;
    } else this.stepDebt = 0;
    // Shouting where the fighting is: more men, more voices.
    const fight = this.fight;
    if (fight.n > 0 && this.fighters.length) {
      this.shoutDebt += Math.min(2.4, 0.2 + fight.n * 0.12) * dt;
      while (this.shoutDebt >= 1) {
        this.shoutDebt -= 1 + Math.random() * 0.5;
        const k = Math.floor(Math.random() * (this.fighters.length / 3)) * 3;
        s.shout(this.fighters[k], this.fighters[k + 1], this.fighters[k + 2], 0.6 + 0.4 * Math.random());
      }
    } else this.shoutDebt = 0;
    // The stream's murmur near the water (less from high up), and the roar of the fighting.
    const dz = Math.abs(ear.z - (MID_Z + streamOffset(ear.x))) - streamWidth(ear.x) / 2;
    const near = 1 - Math.min(1, Math.max(0, dz) / 45);
    const high = 1 - 0.75 * Math.min(1, Math.max(0, ear.y - 3) / 60);
    s.setBeds(near * high, Math.min(1, fight.n / 14), fight.x, fight.y + 1, fight.z);
    // A crow now and then over the woods, when the valley is quiet.
    this.crowIn -= dt;
    if (this.crowIn <= 0) {
      this.crowIn = 22 + Math.random() * 48;
      if (fight.n < 6) {
        const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 70;
        s.crow(ear.x + Math.cos(a) * r, 18 + Math.random() * 10, ear.z + Math.sin(a) * r);
      }
    }
  }
}
