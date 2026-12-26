// Fire, as it is drawn (3.7): tongues of flame on every piece of timber that
// burns, leaning with the wind and taller where many burn together; sparks
// carried off downwind; dark smoke, lit from below where it leaves the fire;
// timber going black and glowing in its cracks; and the light of it on the
// walls around. What burns, and how hard, is the sim's word (frame.fires);
// where flames stand is fireLogic.ts. For the eye only.

import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  attribute,
  cameraPosition,
  cameraWorldMatrix,
  clamp,
  cos,
  exp,
  float,
  max,
  mix,
  normalize,
  positionGeometry,
  pow,
  select,
  sin,
  smoothstep,
  step,
  texture,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { CASTLE_SHAPE, type CastleLayout } from "@keepfall/content";
import { EventKind, EVENT_STRIDE, FIRE_STRIDE, PROJECTILE_STRIDE, ProjectileKind, type FrameData } from "@keepfall/sim";
import { fireColour } from "./billow";
import { ANCHOR, anchorsOf, charOf, COOLS, HeatMap, hearths, MAX_FLAMES, spot, taller, type Hearth } from "./fireLogic";
import type { StoneSet } from "./stones";
import { noAoNormal, type N } from "./tslUtils";
import type { StoneWear } from "./wear";
import { WEATHER } from "./weather";

const MAX_SPARKS = 640;
/** Hearts of the fire that throw a glow into the air over them. */
const MAX_GLOWS = 8;
/** Seconds a spark lives, at most. */
const SPARK_LIFE = 3.2;
/** Puffs of smoke a second, at most (the pool has room for these for as long as they live). */
const SMOKE = 13;

/** What the fire asks of the renderer's pools. */
export interface FirePools {
  /** Dark smoke off a fire, at a point, by its size; steam off a doused piece. */
  smoke(x: number, y: number, z: number, scale: number): void;
  steam(x: number, y: number, z: number, scale: number): void;
  ash(x: number, y: number, z: number, scale: number): void;
}

/** A light for the walls: x, y, z, strength, and the middle (z) of the castle it burns inside of (its walls hold it in), or NaN. */
export type FireLamp = [number, number, number, number, number];

export class FireView {
  readonly root = new THREE.Group();
  private flames: THREE.Mesh;
  private a = new Float32Array(MAX_FLAMES * 4);
  private b = new Float32Array(MAX_FLAMES * 4);
  private attrA: THREE.InstancedBufferAttribute;
  private attrB: THREE.InstancedBufferAttribute;
  private sparks: THREE.Mesh;
  private sa = new Float32Array(MAX_SPARKS * 4);
  private sb = new Float32Array(MAX_SPARKS * 4);
  private sAttrA: THREE.InstancedBufferAttribute;
  private sAttrB: THREE.InstancedBufferAttribute;
  private glows: THREE.Mesh;
  private ga = new Float32Array(MAX_GLOWS * 4);
  private gb = new Float32Array(MAX_GLOWS);
  private gAttrA: THREE.InstancedBufferAttribute;
  private gAttrB: THREE.InstancedBufferAttribute;
  private nextSpark = 0;
  private sparksTill = -1;
  private sparksDirty = false;
  private mats: THREE.Material[] = [];
  private layout: CastleLayout | null = null;
  private stones: StoneSet | null = null;
  private wear: StoneWear | null = null;
  private anchors = new Map<number, Float32Array>();
  private fires: Float32Array = new Float32Array(0);
  private count = 0;
  /** Pieces that glowed in the last frame, and those that have gone out and are cooling (seconds left). */
  private lit = new Map<number, number>();
  private cooling = new Map<number, number>();
  private heat = new HeatMap();
  private list: Hearth[] = [];
  private listAt = -1e9;
  private wearAt = -1e9;
  private smokeDue = 0;
  private puffs = 0;
  private sparkDue = 0;
  private tick = 0;
  private pose = new Float32Array(7);
  /** Shots that shed sparks: when each sheds its next. */
  private shed = new Map<number, number>();
  private resuming = false;
  private primed = false;
  readonly lamps: FireLamp[] = [];

  constructor(
    private time: N,
    private wind: N,
    private noise: THREE.Texture,
    private pools: FirePools,
  ) {
    this.root.name = "fire";
    // Flames: standing sheets, four spans high so they can bend with the wind.
    const sheet = new THREE.PlaneGeometry(1, 1, 1, 5);
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex(sheet.index);
    g.setAttribute("position", sheet.attributes.position);
    this.attrA = new THREE.InstancedBufferAttribute(this.a, 4);
    this.attrB = new THREE.InstancedBufferAttribute(this.b, 4);
    for (const at of [this.attrA, this.attrB]) at.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iFa", this.attrA);
    g.setAttribute("iFb", this.attrB);
    g.instanceCount = 0;
    this.flames = new THREE.Mesh(g, this.flameMaterial());
    this.flames.name = "flames";
    this.flames.frustumCulled = false;
    this.flames.renderOrder = 12;
    this.flames.visible = false;

    const quad = new THREE.PlaneGeometry(1, 1);
    const sg = new THREE.InstancedBufferGeometry();
    sg.setIndex(quad.index);
    sg.setAttribute("position", quad.attributes.position);
    for (let i = 0; i < MAX_SPARKS; i++) this.sa[i * 4 + 3] = -1000;
    this.sAttrA = new THREE.InstancedBufferAttribute(this.sa, 4);
    this.sAttrB = new THREE.InstancedBufferAttribute(this.sb, 4);
    for (const at of [this.sAttrA, this.sAttrB]) at.setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute("iSa", this.sAttrA);
    sg.setAttribute("iSb", this.sAttrB);
    sg.instanceCount = MAX_SPARKS;
    this.sparks = new THREE.Mesh(sg, this.sparkMaterial());
    this.sparks.name = "fire-sparks";
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 13;
    this.sparks.visible = false;

    const gg = new THREE.InstancedBufferGeometry();
    gg.setIndex(quad.index);
    gg.setAttribute("position", quad.attributes.position);
    this.gAttrA = new THREE.InstancedBufferAttribute(this.ga, 4);
    this.gAttrB = new THREE.InstancedBufferAttribute(this.gb, 1);
    for (const at of [this.gAttrA, this.gAttrB]) at.setUsage(THREE.DynamicDrawUsage);
    gg.setAttribute("iGa", this.gAttrA);
    gg.setAttribute("iGb", this.gAttrB);
    gg.instanceCount = 0;
    this.glows = new THREE.Mesh(gg, this.glowMaterial());
    this.glows.name = "fire-glow";
    this.glows.frustumCulled = false;
    this.glows.renderOrder = 10;
    this.glows.visible = false;
    this.root.add(this.glows, this.flames, this.sparks);
  }

  /** The air over a fire, warm with it: a wide soft light that shows over a wall the fire is behind. iGa: x, y, z, radius; iGb: strength. */
  private glowMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "fire-glow";
    m.transparent = true;
    m.depthWrite = false;
    m.fog = false;
    m.blending = THREE.AdditiveBlending;
    noAoNormal(m);
    const A: N = attribute("iGa", "vec4"), B: N = attribute("iGb", "float");
    const right: N = (cameraWorldMatrix as N).element(0).xyz, up: N = (cameraWorldMatrix as N).element(1).xyz;
    const q: N = positionGeometry.xy;
    const p: N = A.xyz.add(right.mul(q.x.mul(A.w).mul(2))).add(up.mul(q.y.mul(A.w).mul(2)));
    m.positionNode = p;
    // (It is the air over the fire, not in front of it: nothing of it hangs lower than the flames' tops.)
    // It is seen from outside: an eye that comes in among it does not look through it like a pane of coloured glass.
    const near: N = smoothstep(A.w.mul(0.8), A.w.mul(2.4), cameraPosition.sub(A.xyz).length());
    const uv: N = varying(q.mul(2), "vGlUv"), power: N = varying(B.mul(near), "vGlPow"), over: N = varying(p.y.sub(A.y), "vGlUp");
    const r2: N = uv.dot(uv);
    m.colorNode = vec4(mix(vec3(1.0, 0.26, 0.045), vec3(1.0, 0.5, 0.16), exp(r2.mul(-9.0))), 1.0);
    m.opacityNode = clamp(exp(r2.mul(-3.6)).mul(float(1).sub(smoothstep(0.6, 1.0, r2))).mul(smoothstep(-3.2, 1.2, over)).mul(power), 0.0, 1.0);
    this.mats.push(m);
    return m;
  }

  /** iFa: foot (x, y, z) and height; iFb: width, how hot, a seed, and which way the wall it burns on looks (4 and its bearing in radians; 0: it stands by itself). */
  private flameMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "flames";
    m.transparent = true;
    m.depthWrite = false;
    m.side = THREE.DoubleSide;
    m.fog = false;
    // It adds its light and hides a little of what is behind it, so it shows against a bright sky too.
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor;
    m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    noAoNormal(m);
    const A: N = attribute("iFa", "vec4"), B: N = attribute("iFb", "vec4");
    const t: N = this.time;
    const q: N = positionGeometry.xy;
    const v: N = q.y.add(0.5);
    const seed: N = B.z;
    // Each on a beat of its own: it leaps, sinks and leaps again.
    const beat: N = sin(t.mul(seed.mul(3.1).add(5.2)).add(seed.mul(61.0))).mul(0.13).add(sin(t.mul(11.7).add(seed.mul(97.0))).mul(0.07)).add(0.94);
    const H: N = A.w.mul(beat), W: N = B.x;
    // It stands up out of the wind's way less the higher it is.
    const w: N = this.wind as N;
    const blow: N = vec3(w.x, 0, w.y).mul(0.085).mul(H).mul(pow(v, 1.55));
    const sway: N = sin(t.mul(3.4).add(seed.mul(40.0)).add(v.mul(2.6))).mul(v).mul(v).mul(W).mul(0.16);
    const eye: N = cameraPosition.sub(A.xyz);
    // It faces you. On a wall it faces more the way the wall does, and stands off it, or half of it would be inside the timber;
    // one on a side that is turned from you comes out towards you round the edge.
    const here: N = normalize(vec3(eye.x, 0.0001, eye.z)), bears: N = B.w.sub(4), out: N = vec3(cos(bears), 0, sin(bears)), wall: N = step(0.5, B.w);
    const front: N = smoothstep(0.15, 0.5, out.dot(here)).mul(wall);
    const flat: N = normalize(here.add(out.mul(front.mul(1.35))));
    const side: N = vec3(flat.z.negate(), 0, flat.x);
    const p: N = A.xyz.add(mix(here.mul(W.mul(0.45)), out.mul(W.mul(0.24).add(0.05)), front).mul(wall)).add(vec3(0, 1, 0).mul(v.mul(H).sub(H.mul(0.07)))).add(side.mul(q.x.mul(W).add(sway))).add(blow);
    m.positionNode = p;
    const uv: N = varying(vec2(q.x.mul(2), v), "vFlUv");
    const vSeed: N = varying(seed, "vFlSeed");
    const vHeat: N = varying(B.y, "vFlHeat");
    // Broad flames show more, finer tongues.
    const vWide: N = varying(vec2(W, H), "vFlSize");
    const noise = this.noise;
    /**
     * How deep in the fire a pixel lies (0 at its rim, 1 in its heart). A body that is fullest low down in the middle, and two
     * noises that run up through it, the small one faster: they eat into its sides, draw it out in tongues, and higher up part
     * whole licks from it, which go on up by themselves.
     */
    const at = Fn(() => {
      const u: N = uv.x, y: N = uv.y, s: N = vSeed.mul(7.3);
      // (A small one has as many tongues as a big one, only smaller.)
      const x: N = u.mul(vWide.x.max(1.5)).mul(0.5), up: N = y.mul(vWide.y.max(2.1));
      const lean: N = texture(noise, vec2(s, up.mul(0.1).sub(t.mul(0.27)))).r.sub(0.5);
      const broad: N = texture(noise, vec2(x.mul(0.36).add(s.mul(1.3)), up.mul(0.17).sub(t.mul(0.46)))).g.sub(0.5);
      const small: N = texture(noise, vec2(x.mul(0.8).add(s.mul(2.9)), up.mul(0.36).sub(t.mul(1.02)))).g.sub(0.5);
      const off: N = abs(u.add(lean.mul(y).mul(1.7)));
      const hull: N = float(0.96).sub(off.mul(off).mul(mix(float(1.05), float(0.82), smoothstep(0.7, 1.7, vWide.x)))).sub(y.mul(0.98));
      return hull.add(broad.mul(y.mul(2.1).add(0.75))).add(small.mul(y.mul(1.25).add(0.4))).mul(float(1).sub(smoothstep(0.9, 1.0, off)));
    });
    const f: N = at();
    // (It comes out of what burns by degrees: it has no lower edge of its own.)
    const cover: N = smoothstep(0.13, 0.24, f).mul(smoothstep(0.03, 0.3, uv.y.add(uv.x.mul(uv.x).mul(-0.06))));
    const heat: N = clamp(f.sub(0.13).mul(1.12).sub(uv.y.mul(0.44)).add(0.17), 0.0, 1.0).mul(vHeat.mul(0.25).add(0.75));
    m.colorNode = Fn(() => {
      // In bands, as fire is painted: a red skin, orange under it, yellow in its heart and at its root.
      // (No brighter than it must be: the picture's tone turns bright yellow into white.)
      const skin: N = mix(vec3(0.5, 0.03, 0.0), vec3(0.92, 0.14, 0.0), smoothstep(0.02, 0.2, heat));
      const inner: N = mix(skin, vec3(1.25, 0.36, 0.0), smoothstep(0.24, 0.42, heat));
      return vec4(mix(inner, vec3(2.0, 0.95, 0.05), smoothstep(0.5, 0.78, heat)).mul(cover).mul(vHeat.mul(0.3).add(0.7)), 1.0);
    })();
    // Its heart hides what is behind it; its skin only colours it, so flames that stand together are one fire.
    m.opacityNode = cover.mul(smoothstep(0.0, 0.5, heat).mul(0.38).add(0.56)).mul(mix(float(1), float(0.8), uv.y));
    this.mats.push(m);
    return m;
  }

  /** iSa: where it left and when; iSb: how it left (m/s) and a seed. */
  private sparkMaterial(): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "fire-sparks";
    m.transparent = true;
    m.depthWrite = false;
    m.fog = false;
    m.blending = THREE.AdditiveBlending;
    noAoNormal(m);
    const A: N = attribute("iSa", "vec4"), B: N = attribute("iSb", "vec4");
    const t: N = this.time.sub(A.w);
    const seed: N = B.w;
    const life: N = mix(1.1, SPARK_LIFE, seed);
    const on: N = t.greaterThanEqual(0.0).and(t.lessThan(life));
    const age: N = clamp(t.div(life), 0.0, 1.0);
    const run: N = float(1).sub(exp(t.mul(-1.1))).div(1.1);
    const w: N = this.wind as N;
    const curl: N = vec3(sin(t.mul(5.1).add(seed.mul(63.0))), sin(t.mul(3.7).add(seed.mul(27.0))).mul(0.6), cos(t.mul(4.3).add(seed.mul(41.0)))).mul(t.mul(0.16).min(0.42));
    const p: N = A.xyz.add(B.xyz.mul(run)).add(vec3(w.x, 0, w.y).mul(t.mul(0.82).sub(run.mul(0.35)))).add(vec3(0, 1, 0).mul(t.mul(1.05).sub(t.mul(t).mul(0.21)))).add(curl);
    const d: N = p.sub(cameraPosition).length();
    // A spark keeps a pixel or so whatever the distance.
    const size: N = select(on, clamp(d.mul(0.0024), 0.03, 0.42).mul(mix(1.25, 0.7, age)), float(0));
    const right: N = (cameraWorldMatrix as N).element(0).xyz, up: N = (cameraWorldMatrix as N).element(1).xyz;
    const q: N = positionGeometry.xy;
    m.positionNode = p.add(right.mul(q.x.mul(size))).add(up.mul(q.y.mul(size)));
    const uv: N = varying(q.mul(2), "vSpUv");
    const vAge: N = varying(age, "vSpAge");
    const twinkle: N = varying(sin(t.mul(seed.mul(20.0).add(18.0)).add(seed.mul(90.0))).mul(0.3).add(0.75), "vSpTw");
    m.colorNode = vec4(fireColour(float(0.58).sub(vAge.mul(0.36))).mul(2.7).mul(twinkle), 1.0);
    m.opacityNode = clamp(float(1).sub(smoothstep(0.15, 1.0, uv.length())).mul(float(1).sub(smoothstep(0.7, 1.0, vAge))), 0.0, 1.0);
    this.mats.push(m);
    return m;
  }

  build(layout: CastleLayout, stones: StoneSet, wear: StoneWear) {
    this.layout = layout;
    this.stones = stones;
    this.wear = wear;
    this.anchors.clear();
    this.reset();
  }

  /** How many pieces and spots burn now (for tools). */
  get burning(): number {
    return this.count;
  }

  /** Does anything burn, or still glow? */
  get alive(): boolean {
    return this.count > 0 || this.cooling.size > 0 || this.sparksTill > 0;
  }

  /** The fire's heart cells as of the last look, hottest first. */
  get hearts(): readonly Hearth[] {
    return this.list;
  }

  /** A sim frame: what burns now, and what its events say. */
  frame(f: FrameData, now: number) {
    if (!this.stones || !this.layout) return;
    this.fires = f.fires ?? this.fires;
    this.count = f.fireCount ?? 0;
    this.tick = f.tick;
    const ev = f.events, S = this.layout.stones;
    for (let i = 0; i < f.eventCount; i++) {
      const o = i * EVENT_STRIDE, k = ev[o];
      if (k !== EventKind.Ash && k !== EventKind.Doused) continue;
      const s = S[ev[o + 1] | 0];
      if (!s) continue;
      const big = Math.min(1.5, 0.45 + Math.cbrt(s.hx * s.hy * s.hz) * 1.1);
      const x = ev[o + 2], y = ev[o + 3], z = ev[o + 4];
      if (k === EventKind.Ash) {
        this.pools.ash(x, y, z, big);
        this.throwSparks(now, x, y, z, Math.max(s.hx, s.hz), 14, 1.6);
      } else this.pools.steam(x, y, z, big);
    }
    const seen = new Set<number>();
    for (let i = 0; i < this.count; i++) {
      const id = this.fires[i * FIRE_STRIDE] | 0;
      if (id < 0) continue;
      seen.add(id);
      this.lit.set(id, now);
      this.cooling.delete(id);
    }
    for (const id of this.lit.keys()) {
      if (seen.has(id)) continue;
      this.lit.delete(id);
      this.cooling.set(id, COOLS);
    }
    if (this.resuming) {
      this.resuming = false;
      const w = this.wear;
      if (w) for (let id = 0; id < S.length; id++) if (w.model.glowOf(id) > 0 && !seen.has(id)) this.cooling.set(id, (w.model.glowOf(id) / 0.7) * COOLS);
    }
  }

  /** A keyframe has been put back: the next frame says what burns, and what else still glows goes on cooling. */
  resume() {
    this.reset();
    this.resuming = true;
  }

  /** Hot shot and fire shells in the air shed sparks as they go. */
  shots(proj: Float32Array, count: number, now: number) {
    let any = false;
    for (let i = 0; i < count; i++) {
      const o = i * PROJECTILE_STRIDE, kind = proj[o];
      if (kind !== ProjectileKind.Hot && kind !== ProjectileKind.Fire) continue;
      any = true;
      const id = proj[o + 1], due = this.shed.get(id) ?? 0;
      if (now < due && due < now + 1) continue;
      this.shed.set(id, now + (kind === ProjectileKind.Hot ? 0.025 : 0.05));
      this.throwSparks(now, proj[o + 2], proj[o + 3], proj[o + 4], 0.12, 1, 1.6);
    }
    if (!any && this.shed.size) this.shed.clear();
  }

  /** Sparks thrown off a point (its half width `r`), so many, so fast. */
  throwSparks(now: number, x: number, y: number, z: number, r: number, n: number, speed: number) {
    for (let k = 0; k < n; k++) {
      const i = this.nextSpark;
      this.nextSpark = (i + 1) % MAX_SPARKS;
      const q = Math.floor(now * 97) + i * 13, o = i * 4;
      const a = spot(q, 1) * Math.PI * 2, s = speed * (0.25 + spot(q, 2));
      this.sa[o] = x + (spot(q, 3) * 2 - 1) * r;
      this.sa[o + 1] = y + (spot(q, 4) - 0.2) * 0.5;
      this.sa[o + 2] = z + (spot(q, 5) * 2 - 1) * r;
      this.sa[o + 3] = now + spot(q, 6) * 0.12;
      this.sb[o] = Math.cos(a) * s * 0.7;
      this.sb[o + 1] = s * (0.6 + spot(q, 7));
      this.sb[o + 2] = Math.sin(a) * s * 0.7;
      this.sb[o + 3] = spot(q, 8);
    }
    this.sparksTill = Math.max(this.sparksTill, now + SPARK_LIFE + 0.2);
    this.sparksDirty = true;
  }

  private anchorsFor(id: number): Float32Array {
    let a = this.anchors.get(id);
    if (!a) {
      const s = this.layout!.stones[id];
      this.anchors.set(id, (a = anchorsOf(id, s.hx, s.hy, s.hz)));
    }
    return a;
  }

  /** Once a rendered frame. */
  update(dt: number, now: number) {
    if (!this.stones || !this.layout) return;
    const n = this.count;
    if (now - this.listAt > 0.2 || now < this.listAt) {
      this.listAt = now;
      this.list = n ? hearths(this.fires, n) : [];
      this.heat.set(this.list);
    }
    // The flames.
    let k = 0;
    const P = this.pose, S = this.layout.stones;
    for (let i = 0; i < n && k < MAX_FLAMES; i++) {
      const o = i * FIRE_STRIDE;
      const id = this.fires[o] | 0, blaze = this.fires[o + 4], fuel = this.fires[o + 5];
      const near = taller(this.heat.at(this.fires[o + 1], this.fires[o + 3]));
      if (id < 0) {
        // Burning pitch: low, broad and yellow, three tongues of it. A hot ball in the grass: two small ones.
        const ball = id < -1, n3 = ball ? 2 : 3, r = ball ? 0.16 : 0.34;
        for (let q = 0; q < n3 && k < MAX_FLAMES; q++) {
          const s = spot(Math.round(this.fires[o + 1] * 40) + q * 7, Math.round(this.fires[o + 3] * 40)), a = s * 6.28 + q * 2.1;
          const tall = (ball ? 0.42 : 0.62 + 0.5 * s) * (0.4 + 0.6 * blaze) * (ball ? 1 : near);
          this.put(k++, this.fires[o + 1] + Math.cos(a) * r, this.fires[o + 2], this.fires[o + 3] + Math.sin(a) * r, tall, ball ? 0.34 : 0.85, 0.5 + 0.5 * blaze, s, 0);
        }
        continue;
      }
      const s = S[id];
      if (!s) continue;
      this.stones.getTransform(id, P);
      if (P[1] < -500) continue;
      const an = this.anchorsFor(id);
      // It dies down as its fuel goes.
      const h = blaze * (0.55 + 0.45 * Math.min(1, fuel * 5));
      for (let q = 0; q < an.length && k < MAX_FLAMES; q += ANCHOR) {
        const [x, y, z] = turn(P, an[q], an[q + 1], an[q + 2]);
        const [nx, ny, nz] = turn(P, an[q + 3], an[q + 4], an[q + 5], false);
        const wide = an[q + 6], sd = spot(id, q + 11);
        // A small fire is a few low tongues; one well alight stands up.
        const tall = (0.35 + 1.25 * h) * (0.55 + 0.5 * wide) * near * (0.75 + 0.5 * sd);
        this.put(k++, x, y - (ny < -0.5 ? 0 : 0.05), z, tall, wide * (0.55 + 0.5 * h) * (0.85 + 0.25 * near), 0.4 + 0.6 * h, sd, Math.abs(ny) < 0.5 ? 4 + Math.atan2(nz, nx) : 0);
      }
    }
    const g = this.flames.geometry as THREE.InstancedBufferGeometry;
    if (!this.primed) {
      g.instanceCount = k;
      this.flames.visible = k > 0;
    }
    if (k > 0)
      for (const at of [this.attrA, this.attrB]) {
        at.clearUpdateRanges();
        at.addUpdateRange(0, k * 4);
        at.needsUpdate = true;
      }
    this.burn(now, dt);
    this.emit(now, dt);
    if (!this.primed) this.sparks.visible = now < this.sparksTill;
    if (now >= this.sparksTill) this.sparksTill = -1;
    if (this.sparksDirty) {
      this.sparksDirty = false;
      this.sAttrA.needsUpdate = this.sAttrB.needsUpdate = true;
    }
    this.light(now);
  }

  private put(k: number, x: number, y: number, z: number, h: number, w: number, heat: number, seed: number, wall: number) {
    const o = k * 4;
    this.a[o] = x;
    this.a[o + 1] = y;
    this.a[o + 2] = z;
    this.a[o + 3] = h;
    this.b[o] = w;
    this.b[o + 1] = heat;
    this.b[o + 2] = seed;
    this.b[o + 3] = wall;
  }

  /** Eight times a second: the timber goes black and glows, what is over it is sooted, and what has gone out cools. */
  private burn(now: number, dt: number) {
    if (now >= this.wearAt && now - this.wearAt < 0.12) return;
    const step = now < this.wearAt ? 0 : Math.min(0.5, now - this.wearAt);
    this.wearAt = now;
    void dt;
    const w = this.wear;
    if (!w) return;
    for (let i = 0; i < this.count; i++) {
      const o = i * FIRE_STRIDE, id = this.fires[o] | 0, blaze = this.fires[o + 4];
      if (id >= 0) w.setBurn(id, Math.max(0.04, charOf(this.fires[o + 5])), blaze * (0.35 + 0.65 * charOf(this.fires[o + 5])));
      w.scorch(this.fires[o + 1], this.fires[o + 2] + 0.7, this.fires[o + 3], 1.9, 0.055 * blaze * step * 8);
    }
    for (const [id, left] of this.cooling) {
      const l = left - step;
      if (l <= 0) this.cooling.delete(id);
      else this.cooling.set(id, l);
      w.setBurn(id, 0, Math.max(0, l / COOLS) * 0.7);
    }
  }

  /** Smoke off the hearts of the fire by their size, and sparks. */
  private emit(now: number, dt: number) {
    const total = this.list.reduce((s, h) => s + h.heat, 0);
    if (total <= 0) {
      this.smokeDue = this.sparkDue = 0;
      return;
    }
    // At most SMOKE puffs a second for the whole field (the pool holds no more), each off a heart picked by how hard it burns.
    this.smokeDue += dt * Math.min(SMOKE, 2.4 + 2.1 * Math.sqrt(total));
    for (let q = 0; this.smokeDue >= 1 && q < 4; q++) {
      this.smokeDue -= 1;
      const n = ++this.puffs;
      const roots = this.list.reduce((s, h) => s + Math.sqrt(h.heat), 0);
      let pick = spot(n * 17 + 5, 3) * roots, h = this.list[0];
      for (const c of this.list) {
        h = c;
        pick -= Math.sqrt(c.heat);
        if (pick <= 0) break;
      }
      const size = Math.min(1.7, 0.5 + 0.3 * Math.sqrt(h.heat));
      this.pools.smoke(h.x + (spot(n, 7) - 0.5) * 2, h.top + 0.4 + 0.5 * size, h.z + (spot(n, 9) - 0.5) * 2, size);
    }
    // Sparks by how much burns, from the hottest hearts most.
    this.sparkDue += dt * Math.min(95, 5 + total * 3.2);
    let guard = 0;
    while (this.sparkDue >= 1 && guard++ < 24) {
      this.sparkDue -= 1;
      let pick = spot(this.nextSpark * 31 + this.tick, 9) * total;
      let h = this.list[0];
      for (const q of this.list) {
        h = q;
        pick -= q.heat;
        if (pick <= 0) break;
      }
      this.throwSparks(now, h.x, h.y + 0.6 + spot(this.nextSpark, 5) * 1.2, h.z, 1.2, 1, 1.4);
    }
    if (guard >= 24) this.sparkDue = 0;
  }

  /** The fire's light on the walls, hottest hearts first (GameRenderer shares the lamps out). */
  private light(now: number) {
    this.lamps.length = 0;
    const night = WEATHER.night.value as number;
    let n = 0;
    for (const h of this.list) {
      const f = 0.82 + 0.13 * Math.sin(now * 11 + h.key) * Math.sin(now * 6.3 + h.key * 0.7) + 0.05 * Math.sin(now * 27 + h.key * 1.3);
      if (this.lamps.length < 6) {
        // Inside a castle its walls hold the light in.
        const home = this.layout!.castleZ.find((cz) => Math.abs(h.x) < CASTLE_SHAPE.half && Math.abs(h.z - cz) < CASTLE_SHAPE.half) ?? NaN;
        this.lamps.push([h.x, h.y + 1.2, h.z, Math.min(7.5, 1.1 * Math.sqrt(h.heat) + 0.35 * h.heat) * f, home]);
      }
      if (n < MAX_GLOWS && !this.primed) {
        const o = n * 4;
        this.ga[o] = h.x;
        this.ga[o + 1] = h.top + 2.2;
        this.ga[o + 2] = h.z;
        this.ga[o + 3] = 5.5 + 2.4 * Math.sqrt(h.heat);
        this.gb[n++] = Math.min(1, Math.sqrt(h.heat) / 2.6) * (0.05 + 0.33 * night) * f;
      }
    }
    if (this.primed) return;
    (this.glows.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.glows.visible = n > 0;
    if (n > 0) this.gAttrA.needsUpdate = this.gAttrB.needsUpdate = true;
  }

  /** Draw one flame and one spark out of sight, so their shaders compile while loading. */
  prime(on: boolean) {
    const g = this.flames.geometry as THREE.InstancedBufferGeometry;
    if (on) {
      if (this.flames.visible || this.sparks.visible) return;
      this.primed = true;
      this.put(0, 0, -500, 0, 1, 1, 1, 0.5, 0);
      this.attrA.needsUpdate = this.attrB.needsUpdate = true;
      g.instanceCount = 1;
      this.ga.set([0, -500, 0, 1], 0);
      this.gAttrA.needsUpdate = true;
      (this.glows.geometry as THREE.InstancedBufferGeometry).instanceCount = 1;
      this.flames.visible = this.sparks.visible = this.glows.visible = true;
    } else if (this.primed) {
      this.primed = false;
      g.instanceCount = 0;
      (this.glows.geometry as THREE.InstancedBufferGeometry).instanceCount = 0;
      this.flames.visible = this.sparks.visible = this.glows.visible = false;
    }
  }

  /** A new match, or a leap in a replay: nothing burns until a frame says so. */
  reset() {
    this.count = 0;
    this.lit.clear();
    this.cooling.clear();
    this.shed.clear();
    this.smokeDue = this.puffs = 0;
    this.resuming = false;
    this.list = [];
    this.heat.set([]);
    this.listAt = this.wearAt = -1e9;
    this.sparkDue = 0;
    this.nextSpark = 0;
    this.sparksTill = -1;
    for (let i = 0; i < MAX_SPARKS; i++) this.sa[i * 4 + 3] = -1000;
    this.sparksDirty = true;
    this.lamps.length = 0;
    if (!this.primed) {
      (this.flames.geometry as THREE.InstancedBufferGeometry).instanceCount = 0;
      this.flames.visible = this.sparks.visible = this.glows.visible = false;
    }
  }

  dispose() {
    this.flames.geometry.dispose();
    this.sparks.geometry.dispose();
    this.glows.geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}

const _t: [number, number, number] = [0, 0, 0];
/** A point of a piece's own frame in the world (`at` false: a direction). */
function turn(P: Float32Array, x: number, y: number, z: number, at = true): [number, number, number] {
  const qx = P[3], qy = P[4], qz = P[5], qw = P[6];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  _t[0] = x + qw * tx + (qy * tz - qz * ty) + (at ? P[0] : 0);
  _t[1] = y + qw * ty + (qz * tx - qx * tz) + (at ? P[1] : 0);
  _t[2] = z + qw * tz + (qx * ty - qy * tx) + (at ? P[2] : 0);
  return _t;
}
