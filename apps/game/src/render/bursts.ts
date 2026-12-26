// Pooled, GPU-animated particle bursts: smoke, fire, dust, water. One Burst is
// one instanced draw of camera-facing quads; each spawn takes the next of a
// ring of slots (a few vec4 uniforms: position + spawn time, scale + direction,
// the ground, its colour) and every particle computes its own motion from
// those and its instance index. Smoke, dust and fire are billows (billow.ts):
// lit by the sun, each for itself and all of a burst as one heap, dark in their
// creases, turning a little and eaten away as they age. Fire cools from the
// outside in, so it glows on in the creases of its own smoke. A burst with
// nothing in the air is not drawn. Purely cosmetic, no allocations after
// construction.

import * as THREE from "three/webgpu";
import {
  Fn,
  cameraProjectionMatrix,
  cameraViewMatrix,
  cameraWorldMatrix,
  clamp,
  color,
  cos,
  cross,
  dot,
  exp,
  float,
  hash,
  instanceIndex,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  select,
  sin,
  smoothstep,
  sqrt,
  texture,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { billow, billowLight, daylight, fireColour } from "./billow";
import type { ClearView } from "./clearview";
import { noAoNormal, type N } from "./tslUtils";
import { WEATHER } from "./weather";

export interface BurstConfig {
  name: string;
  slots: number;
  /** Particles per spawn. */
  per: number;
  /** Lifetime range per particle, seconds. */
  life: [number, number];
  color: number;
  /** Colour the particles cool to as they age (fire). Defaults to `color`. */
  colorEnd?: number;
  /** Additive and unlit (flashes, sparks); otherwise alpha blended and lit by the sun. */
  additive: boolean;
  /** Burning: it glows by its heat, white to red, and cools to soot of `colorEnd` (with `glow` its brightness at its hottest). */
  fire?: boolean;
  /** Plain soft drops and sparks, not billows. */
  drops?: boolean;
  /** 3.7: it is only ever seen beside a fire (steam, a bucket of water), so by night it takes the fire's light and not the moon's. */
  fireside?: boolean;
  /** Brightness multiplier (above 1 feeds the bloom). */
  glow: number;
  /** Launch speed range, m/s (times the spawn scale). */
  speed: [number, number];
  /** Quad size at birth and fully grown, metres (times the spawn scale). */
  size: [number, number];
  /** How fast the size grows towards its end value (1/s). */
  grow: number;
  gravity: number;
  /** Buoyant rise, m/s. */
  rise: number;
  /** Air drag on the launch speed (1/s). */
  drag: number;
  /** How much the wind carries the particles (0..1). */
  windScale: number;
  /** 0 = all along the spawn direction, larger = more random. */
  spread: number;
  opacity: number;
  /** Keep particles above y = 0 (the field). */
  floor: boolean;
  /** With `floor`: keep them above the height they were thrown from instead (dust thrown up from a wall walk). */
  floorAtSpawn?: boolean;
  /** How much the sun shades the puffs (0 flat, 1 fully lit). Defaults to 1. */
  lighting?: number;
  /** Thin out near the aim line and crosshair (readability rule 6). */
  clearAim?: boolean;
  /** Particles below this height vanish (droplets falling back into the water). */
  sink?: number;
  /** Smoke off a fire: lit from beneath while it is young, this strongly. */
  under?: number;
  /** How much of its light a puff takes as a part of the whole heap, and not for itself (0..1): the heap has one bright side and one dark. Defaults to 0.55. */
  heap?: number;
  /** Its height against its width: dust that runs along the ground is flatter than it is wide. */
  flat?: number;
  /** Seconds over which its particles leave, one after another (a crater that goes on smoking). */
  pours?: number;
  /** Fire: the share of its life after which the last of it is smoke. */
  burns?: number;
  /** Dark smoke. Before a bright sky what is half there is hardly there, so it keeps its body and goes by being torn. */
  dark?: boolean;
  /** Thrown out in a ring round the direction it is given, so many times as fast outwards as onwards (a gun's smoke ring). */
  ring?: number;
}

/** The flash light of muzzles and bursts, for particles that should glow near it. */
export interface FlashLight {
  /** Warm glow (0..~1.5) at a world point. */
  at(p: N): N;
}

/** Largest share of the screen's height one particle may cover. Close up, big puffs would otherwise fill the screen many times over. */
export const MAX_SCREEN_SHARE = 0.3;

/**
 * A particle's size, capped so it covers at most MAX_SCREEN_SHARE of the
 * screen's height, and a fade for particles right at the camera. Overdraw
 * (the same pixel drawn under many transparent puffs) is what makes a burst
 * seen close up expensive; at normal distances nothing changes.
 */
export function screenCap(centre: N, size: N): { size: N; near: N } {
  const depth: N = cameraViewMatrix.mul(vec4(centre, 1.0)).z.negate().max(0.1);
  const focal: N = (cameraProjectionMatrix as N).element(1).y; // 1 / tan(fov / 2)
  return { size: min(size, depth.mul(2 * MAX_SCREEN_SHARE).div(focal)), near: smoothstep(1.5, 5.0, depth) };
}

/** The lie of the ground at a point, for bursts and dust: its height there and its rise along x and along z. Without a ground, far below. */
export function lieOfGround(ground: ((x: number, z: number) => number) | null, x: number, z: number, out: THREE.Vector4) {
  if (!ground) out.set(-1000, 0, 0, 0);
  else {
    // Read a few metres off: under the burst itself there may be a crater by now.
    const e = 4;
    const l = ground(x - e, z), r = ground(x + e, z), n = ground(x, z - e), f = ground(x, z + e);
    out.set((l + r + n + f) / 4, (r - l) / (2 * e), (f - n) / (2 * e), 0);
  }
}

/** How high that ground is under a point (`G` from lieOfGround at `at`), level again past a few metres. */
export function groundUnder(p: N, G: N, at: N): N {
  const d: N = p.xz.sub(at.xz).clamp(-7, 7);
  return G.x.add(G.y.mul(d.x)).add(G.z.mul(d.y));
}

/** How much of a billow shows at this height over the ground: it lies on it, and is not cut off by it in a line. */
export function restsOn(above: N, size: N): N {
  return smoothstep(0.0, size.mul(0.38).clamp(0.1, 1.3), above);
}

/** A direction square to an axis, turned about it by an angle. */
function roundAbout(axis: N, angle: N): N {
  const n: N = normalize(axis), a: N = normalize(cross(n, select(n.y.abs().greaterThan(0.9), vec3(1, 0, 0), vec3(0, 1, 0))));
  return a.mul(cos(angle)).add(cross(n, a).mul(sin(angle)));
}

function rnd(i: N, salt: number): N {
  return hash(i.toUint().mul(9781).add(salt));
}

export class Burst {
  readonly mesh: THREE.Mesh;
  private a: THREE.Vector4[] = [];
  private b: THREE.Vector4[] = [];
  /** The ground under each burst, and its colour. */
  private g: THREE.Vector4[] = [];
  private c: THREE.Vector4[] = [];
  private primed = false;
  /** The clock up to which something of it is in the air. */
  private until = -1;
  /** The height of the ground, once there is one (GameRenderer sets it). */
  ground: ((x: number, z: number) => number) | null = null;
  private next = 0;
  private cfg: BurstConfig;

  constructor(cfg: BurstConfig, time: N, wind: N, sunDir: N, noise: THREE.Texture, clear: ClearView | null = null, flash: FlashLight | null = null) {
    this.cfg = cfg;
    for (let i = 0; i < cfg.slots; i++) {
      this.a.push(new THREE.Vector4(0, -100, 0, -1000));
      this.b.push(new THREE.Vector4(0, 0, 1, 0));
      this.g.push(new THREE.Vector4(-1000, 0, 0, 0));
      this.c.push(new THREE.Vector4(1, 1, 1, 0));
    }
    const uG: N = uniformArray(this.g, "vec4");
    const uC: N = uniformArray(this.c, "vec4");
    const uA: N = uniformArray(this.a, "vec4");
    const uB: N = uniformArray(this.b, "vec4");
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    geo.instanceCount = cfg.slots * cfg.per;

    const m = new THREE.MeshBasicNodeMaterial();
    m.name = `burst-${cfg.name}`;
    m.transparent = true;
    m.depthWrite = false;
    noAoNormal(m);
    if (cfg.additive) {
      m.blending = THREE.AdditiveBlending;
      m.fog = false;
    }
    const idx: N = instanceIndex;
    const slot: N = idx.div(cfg.per);
    const A: N = uA.element(slot);
    const B: N = uB.element(slot);
    const scale: N = B.x;
    const r1 = rnd(idx, 7), r2 = rnd(idx, 19), r3 = rnd(idx, 31), r4 = rnd(idx, 43), r5 = rnd(idx, 59);
    const t: N = time.sub(A.w).sub(cfg.pours ? float(idx.mod(cfg.per)).div(cfg.per).mul(cfg.pours) : 0);
    const life: N = mix(cfg.life[0], cfg.life[1], r4);
    const az: N = r1.mul(6.2831853);
    const cz: N = r2.mul(2.0).sub(1.0);
    const sz: N = sqrt(max(float(1).sub(cz.mul(cz)), 0.0));
    const rand: N = vec3(sz.mul(cos(az)), cz, sz.mul(sin(az)));
    const axis: N = vec3(B.y, B.z, B.w).add(vec3(0, 0.0001, 0));
    const dir: N = cfg.ring === undefined ? normalize(axis.add(rand.mul(cfg.spread))) : roundAbout(axis, float(idx.mod(cfg.per)).add(r1.mul(0.5)).div(cfg.per).mul(6.2831853)).mul(cfg.ring).add(axis).add(rand.mul(cfg.spread));
    const speed: N = (cfg.ring === undefined ? mix(cfg.speed[0], cfg.speed[1], r3) : mix(float(cfg.speed[0]), float(cfg.speed[1]), r3.mul(0.4).add(0.3))).mul(scale);
    const travel: N = float(1).sub(exp(t.mul(-cfg.drag))).div(cfg.drag);
    const drift: N = vec3((wind as N).x.mul(cfg.windScale), cfg.rise, (wind as N).y.mul(cfg.windScale)).mul(t);
    const size: N = mix(cfg.size[0], cfg.size[1], float(1).sub(exp(t.mul(-cfg.grow)))).mul(scale).mul(mix(0.7, 1.3, r5));
    const p0: N = A.xyz.add(dir.mul(speed).mul(travel)).add(drift).add(vec3(0, -0.5 * cfg.gravity, 0).mul(t.mul(t)));
    const G: N = uG.element(slot);
    const tall = cfg.flat ?? 1;
    const centre: N = cfg.floor ? vec3(p0.x, max(p0.y, size.mul(0.3 * tall).add(cfg.floorAtSpawn ? A.y : max(groundUnder(p0, G, A), -0.3))), p0.z) : p0;
    const alive: N = cfg.sink === undefined ? t.greaterThanEqual(0.0).and(t.lessThan(life)) : t.greaterThanEqual(0.0).and(t.lessThan(life)).and(p0.y.greaterThan(cfg.sink));
    const right: N = (cameraWorldMatrix as N).element(0).xyz;
    const up: N = (cameraWorldMatrix as N).element(1).xyz;
    const qp: N = positionGeometry.xy;
    // Each quad stands at a turn of its own, so overlapping puffs do not line up, and rolls slowly on from it.
    // (A flat one keeps its foot down: it only rocks.)
    const ang: N = cfg.flat ? r5.sub(0.5).mul(0.5) : r5.mul(6.283).add(t.mul(r3.sub(0.5)).mul(0.7).div(t.mul(0.35).add(1)));
    const rq: N = vec2(qp.x.mul(cos(ang)).sub(qp.y.mul(sin(ang))), qp.x.mul(sin(ang)).add(qp.y.mul(cos(ang))));
    const cap = screenCap(centre, size);
    const s: N = select(alive, cap.size, float(0.0));
    const wpos: N = centre.add(right.mul(rq.x.mul(s))).add(up.mul(rq.y.mul(s).mul(tall)));
    m.positionNode = wpos;
    const clearFade: N = (clear && cfg.clearAim ? clear.fade(wpos) : float(1)).mul(cap.near);

    // How high each corner stands over the ground, in the billow's own softness.
    const vAbove: N = varying(vec2(wpos.y.sub(groundUnder(wpos, G, A)), s), `v${cfg.name}Above`);
    const vuv: N = varying(qp.mul(2.0), `v${cfg.name}UV`);
    const age: N = clamp(t.div(life), 0.0, 1.0);
    const vAge: N = varying(age, `v${cfg.name}Age`);
    // A billow goes by being eaten away as much as by fading; drops and flashes only fade.
    const fades = cfg.additive || cfg.drops ? smoothstep(0.35, 1.0, age) : smoothstep(0.45, 1.0, age);
    const there: N = smoothstep(0.0, cfg.fire ? 0.01 : 0.04, age).mul(float(1).sub(fades)).mul(mix(0.72, 1.0, r2)).mul(cfg.opacity), gone: N = float(1).sub(there);
    const vAlpha: N = varying((cfg.dark ? float(1).sub(gone.mul(gone)) : there).mul(clearFade), `v${cfg.name}A`);
    const vSeed: N = varying(r1, `v${cfg.name}Seed`);
    const vTurn: N = varying(vec2(cos(ang), sin(ang)), `v${cfg.name}Turn`);
    // Lit from inside by a burst's flash: warm, falling off over about 12 m.
    const vFlash: N = flash && !cfg.additive && !cfg.fire ? varying(flash.at(centre), `v${cfg.name}Flash`) : float(0);
    const sunView: N = normalize(cameraViewMatrix.mul(vec4(sunDir, 0.0)).xyz);
    const tint: N = varying(uC.element(slot).xyz, `v${cfg.name}Tint`);
    const c0: N = color(cfg.color).mul(tint);
    const c1: N = color(cfg.colorEnd ?? cfg.color).mul(tint);
    const soft = cfg.additive || cfg.drops;
    // Where it is in the heap: from the heap's middle, in half its breadths.
    const mean = (cfg.speed[0] + cfg.speed[1]) / 2;
    const middle: N = A.xyz.add(axis.mul(scale.mul(travel).mul(mean * 0.45))).add(drift);
    const inHeap: N = centre.sub(middle).div(scale.mul(travel).mul(mean * 0.8).add(size.mul(0.4)).add(0.05));
    const vHeap: N = varying(vec4(cameraViewMatrix.mul(vec4(inHeap, 0.0)).xyz, inHeap.length()), `v${cfg.name}Heap`);
    // It runs together as it gets older: its lumps lose their outlines long before it is thin, dark smoke's most.
    const thin: N = max(clamp(float(1).sub(vAlpha.div(cfg.opacity)).mul(1.15), 0.0, 1.0), smoothstep(0.03, 0.35, vAge).mul(cfg.dark ? 0.7 : 0.45));
    const own = soft ? null : billow(vuv, vSeed, vTurn, smoothstep(0.12, 1.0, vAge), thin);
    const share = cfg.heap ?? 0.55;
    const puff = own && { ...own, normal: normalize(own.normal.mul(1 - share * 0.55).add(vHeap.xyz.mul(share * 1.25))) };
    const air: N = cfg.fireside ? mix(WEATHER.air, vec3(0.95, 0.72, 0.52), WEATHER.night.mul(0.72).add(0.1)) : WEATHER.air;
    m.colorNode = Fn(() => {
      const base: N = mix(c0 as N, c1 as N, smoothstep(0.0, 0.6, vAge) as N);
      if (cfg.additive) return vec4(base.mul(cfg.glow), 1.0);
      if (!puff) {
        const nz: N = sqrt(max(float(1).sub(dot(vuv, vuv)), 0.0));
        const lit: N = clamp(dot(vec3(vuv.x, vuv.y, nz), sunView).mul(0.5).add(0.5), 0.0, 1.0);
        return vec4(base.mul(air).mul(mix(0.5, 1.05, lit)).mul(cfg.glow), 1.0);
      }
      const L = cfg.lighting ?? 1;
      const lit: N = billowLight(puff, sunView);
      // (Beside a fire, by night, it is the fire that lights it.)
      const day: N = cfg.fireside ? base.mul(air).mul(mix(1.0 - 0.52 * L, 1.0 + 0.16 * L, lit)) : daylight(base, lit, puff.light, L);
      if (cfg.fire) {
        // All of it burns at first, hottest where it bulges; then it goes to smoke from the outside in, and what still burns
        // shows in the creases and low down in the heart of it.
        const burns = cfg.burns ?? 0.45;
        const left: N = float(1).sub(vAge.div(burns)), crease: N = float(1).sub(puff.light);
        const within: N = float(1.1).sub(vHeap.w.mul(0.45));
        const heat: N = clamp(mix(puff.light.mul(0.55).add(0.4), crease.mul(1.5).add(0.12), smoothstep(0.8, 0.3, left)).mul(within).mul(left.mul(0.9).add(0.14)), 0.0, 1.0);
        const flame: N = fireColour(heat).mul(heat.mul(heat).mul(cfg.glow).add(0.4));
        const smoke: N = daylight(c1, lit, puff.light, L).add(vec3(1.0, 0.32, 0.06).mul(clamp(left, 0.0, 1.0).mul(crease).mul(0.35)));
        return vec4(mix(smoke, flame, smoothstep(0.13, 0.36, heat) as N) as N, 1.0);
      }
      const warm: N = vec3(1.0, 0.42, 0.14).mul(vFlash).mul(puff.light.mul(0.8).add(0.3)).mul(base.mul(1.5).add(0.05));
      const out: N = day.mul(cfg.glow).add(warm);
      if (!cfg.under) return vec4(out, 1.0);
      // (By night the fire is most of the light it gets, and it shows from farther up.)
      const below: N = clamp(puff.normal.y.mul(-0.7).add(0.55), 0.0, 1.0).mul(float(1).sub(smoothstep(0.0, WEATHER.night.mul(0.28).add(0.2), vAge))).mul(WEATHER.night.mul(0.35).add(1));
      return vec4(out.add(vec3(1.0, 0.3, 0.05).mul(below.mul(below)).mul(cfg.under)), 1.0);
    })();
    const hole: N = clear && cfg.clearAim ? clear.hole() : float(1);
    m.opacityNode = Fn(() => {
      if (puff) return clamp(puff.body.mul(vAlpha), 0.0, 1.0).mul(cfg.floor && !cfg.floorAtSpawn ? restsOn(vAbove.x, vAbove.y) : float(1)).mul(hole);
      const r2d = dot(vuv, vuv);
      const wisp = texture(noise, vuv.mul(0.22).add(vec2(vSeed, vSeed.mul(1.7)))).r;
      const disc = float(1).sub(smoothstep(cfg.additive ? 0.0 : 0.05, 1.0, r2d));
      return clamp(disc.mul(disc).mul(wisp.mul(1.2).add(0.45)).mul(vAlpha), 0.0, 1.0).mul(hole);
    })();
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = `burst-${cfg.name}`;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = cfg.additive ? 12 : 11;
  }

  /** Start one burst. (dx, dy, dz) biases the launch direction (unit or zero); `tint` (linear) colours it. */
  spawn(now: number, x: number, y: number, z: number, scale: number, dx = 0, dy = 0.3, dz = 0, tint: THREE.Color | null = null) {
    const k = this.next;
    this.next = (k + 1) % this.cfg.slots;
    this.a[k].set(x, y, z, now);
    this.b[k].set(Math.max(0.01, scale), dx, dy, dz);
    if (tint) this.c[k].set(tint.r, tint.g, tint.b, 0);
    else this.c[k].set(1, 1, 1, 0);
    lieOfGround(this.ground, x, z, this.g[k]);
    this.until = Math.max(this.until, now + this.cfg.life[1] + (this.cfg.pours ?? 0));
  }

  /** Once a rendered frame: it is drawn only while something of it is in the air. */
  update(now: number) {
    this.mesh.visible = this.primed || now < this.until;
  }

  /** Drawn all the same, for the frames that warm up the shaders. */
  prime(on: boolean) {
    this.primed = on;
    this.mesh.visible = on;
  }

  clear() {
    for (const a of this.a) a.set(0, -100, 0, -1000);
    this.until = -1;
  }

  /** Keyframe (S3): empty, and the ring back at its first slot, so the same spawns land in the same slots (the particles draw their motion from the slot). */
  reset() {
    this.clear();
    this.next = 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
