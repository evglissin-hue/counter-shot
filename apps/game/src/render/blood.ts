// Blood (phase 5; the owner: "the game has to include gore"). Paint, not
// anatomy: ropes of it that fly the way the blow went and pull apart
// (strokes.ts), strings of thick dark drops behind them that fall and leave a
// stain where each of them lands; spurts from where something came off, for
// as long as a heart would keep it up; a pool that spreads under whoever lies
// still. Stains are decals.ts, the turf that soaks it up is groundMarks.ts, the
// men who wear it minions.ts. What comes off whom is physics (sim minions.ts):
// here it is only drawn, so the page's setting changes nothing in a match.
//
// The drops are one instanced draw whose whole motion is in the vertex shader;
// where each lands is worked out once, when it leaves. Everything random is
// drawn from the event's own place and tick, so a battle watched again bleeds
// the same.

import * as THREE from "three/webgpu";
import { Fn, attribute, cameraPosition, clamp, color, cross, float, length, max, mix, normalize, positionGeometry, select, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import { STREAM } from "@keepfall/content";
import type { Decals } from "./decals";
import type { Strokes } from "./strokes";
import { noAoNormal, type N } from "./tslUtils";
import { WEATHER } from "./weather";

/** How much of it the page shows: none (dust, and bodies drawn whole), a little (spray and stains, bodies whole), all of it. */
export type Gore = 0 | 1 | 2;
/** 1 where blood is shown at all: the ground's stains and the decals ask it (render only). */
export const GORE = uniform(1);

const DROPS = 2400;
/** Seconds after which a drop that found no ground is given up. */
const LONGEST = 3.2;
const G = 9.81;
/** A stump bleeds in beats: this many a second, each a little weaker. */
const BEATS = 2.3;

/** Ropes and drops in the air: thick, dark, never pink. */
const ROPE = new THREE.Color(0x6a0805);

/** A small generator, seeded by the event (render only). */
export class Dice {
  private s: number;
  constructor(seed: number) {
    this.s = (Math.floor(seed * 4294967296) ^ 0x9e3779b9) >>> 0 || 1;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Between -1 and 1, mostly near 0. */
  bell(): number {
    return (this.next() + this.next() + this.next()) / 1.5 - 1;
  }
}

/** Where a drop lands: its flight stepped until it meets the ground (null: it met none). */
export function landing(
  x: number, y: number, z: number, vx: number, vy: number, vz: number,
  ground: (x: number, z: number) => number,
): { t: number; x: number; y: number; z: number; vx: number; vz: number } | null {
  const h = 0.06;
  let px = x, py = y, pz = z;
  for (let t = h; t <= LONGEST; t += h) {
    const nx = x + vx * t, ny = y + vy * t - 0.5 * G * t * t, nz = z + vz * t, g = ground(nx, nz);
    if (ny <= g) {
      const over = py - ground(px, pz), k = over > 0 ? over / (over + g - ny + 1e-6) : 0;
      return { t: t - h + h * k, x: px + (nx - px) * k, y: ground(px + (nx - px) * k, pz + (nz - pz) * k), z: pz + (nz - pz) * k, vx, vz };
    }
    px = nx;
    py = ny;
    pz = nz;
  }
  return null;
}

/** A stain on its way: when it falls due and what it will be. */
interface Due {
  at: number;
  x: number;
  y: number;
  z: number;
  size: number;
  /** Along the flight (radians), and how much longer than wide. */
  angle: number;
  stretch: number;
  seed: number;
  /** A handful of small drops together, not one big one. */
  many: boolean;
}
/** A stump that bleeds: whose, which joint, which side of it (0: the body's, 1: what came off), since when and how long. */
interface Spurt {
  id: number;
  joint: number;
  side: 0 | 1;
  from: number;
  lasts: number;
  next: number;
  dice: Dice;
}

export class Blood {
  readonly root = new THREE.Group();
  gore: Gore = 2;
  /** The ground under a point, and the turf that soaks it up. */
  ground: (x: number, z: number) => number = () => 0;
  soak: ((x: number, z: number, radius: number, amount: number) => void) | null = null;
  private a = new Float32Array(DROPS * 4);
  private b = new Float32Array(DROPS * 4);
  private c = new Float32Array(DROPS * 2);
  private attrs: THREE.InstancedBufferAttribute[] = [];
  private next = 0;
  private used = 0;
  private lo = Infinity;
  private hi = -1;
  private due: Due[] = [];
  private spurts: Spurt[] = [];
  private mesh: THREE.Mesh;

  /** `strokes` draws the ropes. */
  constructor(time: N, noise: THREE.Texture, private decals: Decals, private strokes: Strokes | null = null) {
    this.root.name = "blood";
    const quad = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    for (const [name, arr, n] of [["iDropA", this.a, 4], ["iDropB", this.b, 4], ["iDropC", this.c, 2]] as const) {
      const at = new THREE.InstancedBufferAttribute(arr, n);
      at.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, at);
      this.attrs.push(at);
    }
    geo.instanceCount = 0;
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "blood-drops";
    m.transparent = true;
    m.depthWrite = false;
    noAoNormal(m);
    m.side = THREE.DoubleSide;
    const A: N = attribute("iDropA", "vec4"), B: N = attribute("iDropB", "vec4"), C: N = attribute("iDropC", "vec2");
    const t: N = time.sub(A.w);
    const alive: N = t.greaterThanEqual(0).and(t.lessThan(B.w));
    const vel: N = B.xyz.add(vec3(0, -G, 0).mul(t));
    const at: N = A.xyz.add(B.xyz.mul(t)).add(vec3(0, -0.5 * G, 0).mul(t.mul(t)));
    const speed: N = max(length(vel), 0.001);
    const along: N = vel.div(speed);
    const see: N = normalize(cameraPosition.sub(at));
    const side: N = normalize(cross(along, see).add(vec3(0, 0.0001, 0)));
    // A drop is a stroke: as long as the way it goes in a sixtieth of a second or so, and never thinner than a hair at any distance.
    const far: N = length(cameraPosition.sub(at));
    const wide: N = max(C.x, far.mul(0.0008));
    const long: N = wide.mul(1.15).add(speed.mul(0.0105));
    const q: N = positionGeometry.xy;
    m.positionNode = select(alive, at.add(along.mul(q.y.mul(long))).add(side.mul(q.x.mul(wide))), vec3(0, -500, 0));
    const uv: N = varying(q, "vDropUV"), seed: N = varying(C.y, "vDropSeed");
    m.colorNode = Fn(() => {
      const n: N = texture(noise, uv.mul(0.2).add(seed)).g;
      // Lit from above: the upper side of a stroke is brighter, its middle is thick and dark.
      const base: N = mix(color(0x3a0302), color(0x860e0a), clamp(n.mul(0.8).add(uv.x.abs().mul(0.5)).sub(0.1), 0, 1));
      return vec4(base.mul(WEATHER.air), 1);
    })();
    m.opacityNode = Fn(() => {
      // A teardrop with a ragged tail.
      const n: N = texture(noise, uv.mul(vec2(0.5, 0.16)).add(vec2(seed.mul(3.1), seed))).r;
      const w: N = float(1).sub(uv.y.mul(0.5).add(0.5).oneMinus().pow(2.2)).mul(float(1).sub(smoothstep(0.55, 1.0, uv.y)));
      const d: N = uv.x.abs().sub(w.mul(n.mul(0.5).add(0.62)));
      return float(1).sub(smoothstep(-0.12, 0.1, d)).mul(0.96).mul(GORE);
    })();
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = "blood-drops";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.root.add(this.mesh);
  }

  /** One drop: it flies, and what it leaves (nothing, a stain of its own, or a spatter for all the small ones about it) falls due where it lands. */
  private drop(now: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, seed: number, leaves: 0 | 1 | 2) {
    const L = landing(x, y, z, vx, vy, vz, this.ground);
    const k = this.next;
    this.next = (k + 1) % DROPS;
    this.used = Math.min(DROPS, this.used + 1);
    this.a.set([x, y, z, now], k * 4);
    this.b.set([vx, vy, vz, L ? L.t : LONGEST], k * 4);
    this.c.set([r, seed], k * 2);
    if (k < this.lo) this.lo = k;
    if (k > this.hi) this.hi = k;
    if (!leaves || !L || L.y < STREAM.level - 0.05) return;
    const flat = Math.hypot(L.vx, L.vz), many = leaves === 2;
    this.due.push({ at: now + L.t, x: L.x, y: L.y, z: L.z, size: many ? 0.3 + seed * 0.35 : 0.05 + r * (4.5 + seed * 6), angle: Math.atan2(L.vz, L.vx), stretch: 1 + Math.min(many ? 1.2 : 2.2, flat * 0.16), seed, many });
  }

  /**
   * A man is struck at (x, y, z): `strength` 0 to 1, (dx, dy, dz) the way the blow went (a unit vector, or zero for a burst of
   * its own), `chance` the event's own number. `more`: it comes with another, which has left most of the stains already.
   */
  spray(now: number, x: number, y: number, z: number, strength: number, dx: number, dy: number, dz: number, chance: number, more = false) {
    if (this.gore === 0) return;
    const dice = new Dice(chance), s = Math.max(0.1, Math.min(1, strength)), much = this.gore === 2 ? 1 : 0.4;
    const spatters = more ? 1 : this.gore === 2 ? 2 + Math.round(3 * s) : 1;
    const led = dx * dx + dy * dy + dz * dz > 0.1;
    /** A way out of him: on with the blow in a cone, one in five straight back, or anywhere for a burst of its own. Into _w. */
    const out = (wide: number) => {
      const with_ = led ? (dice.next() < 0.8 ? 1 : -0.45) : 0, w = led ? wide : 0.9;
      _w.set(dx * with_ + dice.bell() * w, dy * with_ * 0.5 + 0.2 + dice.bell() * wide * 0.8, dz * with_ + dice.bell() * w).normalize();
    };
    // The ropes: there for half a second, and what is seen of it from afar.
    const ropes = Math.round((2 + 5 * s) * much * (more ? 0.5 : 1));
    for (let i = 0; i < ropes; i++) {
      out(0.4);
      const g = this.ground(x, z);
      this.strokes?.lay(now, x + _w.x * 0.1, y + _w.y * 0.1, z + _w.z * 0.1, { kind: "rope", way: [_w.x, _w.y, _w.z], reach: (0.8 + dice.next() * 2.1) * (0.45 + 0.75 * s), wide: 0.34 + dice.next() * 0.42 * s, life: 0.34 + dice.next() * 0.3, drag: 7, fall: 9, foot: 0.45, colour: ROPE, wet: 0.7, floor: g }, dice.next());
    }
    // Strings of drops along the same ways: one direction each, the first of a string the fastest.
    const n = Math.round((16 + 74 * s) * much * (more ? 0.6 : 1));
    let v0 = 0, left = 0;
    for (let i = 0; i < n; i++) {
      if (left-- <= 0) {
        out(0.42);
        v0 = 2.6 + dice.next() * dice.next() * 15 * s;
        left = 2 + Math.floor(dice.next() * 7);
      }
      const v = v0 * (0.55 + 0.45 * dice.next()) * (led ? 1 : 0.7);
      const vx = _w.x * v + dice.bell() * 0.45, vz = _w.z * v + dice.bell() * 0.45, vy = _w.y * v + 0.9 + dice.next() * 1.6;
      const big = dice.next();
      const r = 0.007 + big * big * big * big * 0.036 * (0.5 + s);
      this.drop(now, x + dice.bell() * 0.12, y + dice.bell() * 0.2, z + dice.bell() * 0.12, vx, vy, vz, r, dice.next(), i < spatters ? 2 : big > (more ? 0.95 : 0.89) ? 1 : 0);
    }
    this.soak?.(x + dx * 0.8, z + dz * 0.8, 0.7 + s * 0.9, (0.16 + 0.3 * s) * (this.gore === 2 ? 1 : 0.4) * (more ? 0.4 : 1));
  }

  /** Something came off at a joint: both ends of it bleed (the body's side for longer). */
  bleed(now: number, id: number, joint: number, lasts: number, chance: number) {
    if (this.gore !== 2) return;
    this.spurts.push({ id, joint, side: 0, from: now, lasts, next: now, dice: new Dice(chance) }, { id, joint, side: 1, from: now, lasts: lasts * 0.4, next: now, dice: new Dice(chance * 0.71 + 0.13) });
    if (this.spurts.length > 160) this.spurts.splice(0, this.spurts.length - 160);
  }

  /** A body lies still: what is left in it spreads under it. */
  pool(now: number, x: number, z: number, size: number, chance: number) {
    if (this.gore === 0) return;
    const y = this.ground(x, z);
    if (y < STREAM.level - 0.05) return;
    const s = size * (this.gore === 2 ? 1 : 0.55);
    this.decals.pool(now, x, y, z, s, chance);
    this.soak?.(x, z, s * 1.1, 0.4);
  }

  /** Every rendered frame. `stump(id, joint, side, out)`: where a stump is (out[0..2]) and which way it points (out[3..5]); false: it is gone. */
  step(now: number, stump: (id: number, joint: number, side: 0 | 1, out: Float32Array) => boolean) {
    const o = _o;
    for (let i = this.spurts.length - 1; i >= 0; i--) {
      const s = this.spurts[i], age = now - s.from;
      if (age > s.lasts || age < -0.5 || !stump(s.id, s.joint, s.side, o)) {
        this.spurts.splice(i, 1);
        continue;
      }
      for (let k = 0; s.next <= now && k < 6; k++) {
        const left = 1 - Math.max(0, s.next - s.from) / s.lasts;
        const beat = Math.max(0, Math.sin((s.next - s.from) * BEATS * Math.PI * 2));
        const v = (0.7 + beat * beat * 4.6) * (0.35 + 0.65 * left), d = s.dice;
        const r = 0.008 + d.next() * 0.013 * (0.5 + beat);
        this.drop(s.next, o[0], o[1], o[2], o[3] * v + d.bell() * 0.5, o[4] * v + 0.5 + d.bell() * 0.4, o[5] * v + d.bell() * 0.5, r, d.next(), d.next() < 0.024 ? 1 : 0);
        s.next += 0.02 + 0.045 * (1 - beat) * (1.4 - left);
      }
    }
    // What has landed by now.
    for (let i = this.due.length - 1; i >= 0; i--) {
      const q = this.due[i];
      if (q.at > now) continue;
      this.due.splice(i, 1);
      if (now - q.at > 1.5) continue;
      if (q.many) this.decals.spatter(now, q.x, q.y, q.z, q.size, q.angle, q.stretch, q.seed);
      else this.decals.splash(now, q.x, q.y, q.z, q.size, q.angle, q.stretch, q.seed);
    }
    if (this.hi >= 0) {
      for (const at of this.attrs) {
        at.clearUpdateRanges();
        at.addUpdateRange(this.lo * at.itemSize, (this.hi - this.lo + 1) * at.itemSize);
        at.needsUpdate = true;
      }
      this.lo = Infinity;
      this.hi = -1;
      (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.used;
    }
    this.mesh.visible = this.gore > 0;
  }

  setGore(g: Gore) {
    this.gore = g;
    GORE.value = g ? 1 : 0;
    if (g !== 2) this.spurts.length = 0;
  }

  /** Draw one drop out of sight, so its shader compiles while loading and not at the first blow. */
  prime(on: boolean) {
    if (this.used > 0) return;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = on ? 1 : 0;
    this.mesh.visible = on;
  }

  clear() {
    this.a.fill(0);
    for (let k = 0; k < DROPS; k++) this.a[k * 4 + 3] = -1e6;
    this.due.length = 0;
    this.spurts.length = 0;
    this.next = this.used = 0;
    this.lo = Infinity;
    this.hi = -1;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
const _o = new Float32Array(6), _w = new THREE.Vector3();
