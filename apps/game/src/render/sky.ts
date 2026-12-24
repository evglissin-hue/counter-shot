// The sky dome: a gradient, the sun's (or the moon's) glow and disc, thin high
// streaks, stars at night, and a deck of cloud when the sky is quite covered
// (the heaped clouds of a fair one are cloudHeaps.ts), plus a matching height
// fog. The fog colour blends into the sky's own horizon colour
// with distance, so far hills melt into the sky. Every number comes from the
// mood (moods.ts) through uniforms.

import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  cameraPosition,
  clamp,
  dot,
  exp,
  floor,
  float,
  fog,
  fract,
  hash,
  max,
  mix,
  normalize,
  positionWorld,
  pow,
  screenSize,
  screenUV,
  select,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
} from "three/tsl";
import type { MoodState } from "./moods";
import type { N } from "./tslUtils";

function u3(hex: number) {
  return uniform(new THREE.Color(hex));
}

/** Noise units the sky's clouds move per metre of wind. */
const CLOUD_UV_PER_M = 0.0004;

export class Sky {
  readonly mesh: THREE.Mesh;
  readonly sunDir = uniform(new THREE.Vector3(0, 1, 0));
  readonly time = uniform(0);
  /** L1.6: the gunner's glass (0..1). Inside the sight's circle the haze is cut by a third at full glass. The page's view sets it; the impact cam's inset pass sets it to 0. */
  readonly glass = uniform(0);
  /** Where the clouds overhead have drifted to (noise units): they ride the game's wind, as their shadows on the land do. */
  readonly cloudDrift = uniform(new THREE.Vector2(0, 0));
  /** The mood's colours and numbers as uniforms (cloudHeaps.ts lights the clouds by them too). */
  readonly u = {
    zenith: u3(0x5f97d6),
    horizon: u3(0xf6e3c4),
    mid: u3(0xb8d0e0),
    ground: u3(0xd8cdb4),
    glow: u3(0xffc68c),
    glowPower: uniform(6),
    glowStrength: uniform(0.8),
    sunDisc: u3(0xffffff),
    sunDiscSize: uniform(0.9994),
    haze: u3(0xffffff),
    hazeHeight: uniform(0.2),
    clouds: uniform(0.4),
    cloudColor: u3(0xffffff),
    cloudShade: u3(0xcccccc),
    cloudScale: uniform(1),
    cloudSharp: uniform(0.5),
    cloudFade: uniform(0.18),
    cirrus: uniform(0),
    night: uniform(0),
    fogColor: u3(0xc0c8d0),
    fogSun: u3(0xffe0c0),
    fogDensity: uniform(0.001),
    fogFalloff: uniform(0.01),
    sunIntensity: uniform(1),
    band: u3(0xc49a6c),
    bandStrength: uniform(0),
  };
  private noise: THREE.Texture;

  constructor(noise: THREE.Texture) {
    this.noise = noise;
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.side = THREE.BackSide;
    mat.depthWrite = false;
    mat.fog = false;
    mat.name = "sky";
    const dir = normalize(positionWorld.sub(cameraPosition));
    mat.colorNode = this.skyColor(dir, true);
    const geo = new THREE.SphereGeometry(4000, 48, 24);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = "sky";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
  }

  /** Sky radiance in direction `dir` (unit). `withSun` adds the disc, the clouds and the stars. */
  skyColor(dir: N, withSun: boolean): N {
    const u = this.u;
    const sunDir = this.sunDir;
    const noise = this.noise;
    return Fn(() => {
      const y = dir.y;
      const up = max(y, 0.0);
      // Three colours: straight from a warm horizon to a blue zenith a sky goes mauve; a pale clear band lies between.
      const t = pow(up, 0.5);
      const c: N = mix(mix(u.horizon, u.mid, smoothstep(0.06, 0.46, t)), u.zenith, smoothstep(0.3, 0.95, t)).toVar();
      // Haze band hugging the horizon.
      c.assign(mix(c, u.haze, exp(up.div(u.hazeHeight).negate()).mul(0.6)));
      const sd = max(dot(dir, sunDir), 0.0);
      // Broad glow around the sun, plus a tighter halo.
      c.addAssign(u.glow.mul(pow(sd, u.glowPower).mul(u.glowStrength)));
      c.addAssign(u.glow.mul(pow(sd, u.glowPower.mul(8.0)).mul(u.glowStrength.mul(0.8))));
      // A warm band low along the horizon towards the sun: the light of a low sun through haze.
      const flat = vec2(dir.x, dir.z).add(vec2(0.0001, 0.0)).normalize();
      const toward = max(dot(flat, vec2(sunDir.x, sunDir.z).normalize()), 0.0);
      c.addAssign(u.band.mul(pow(toward, 3.0).mul(exp(up.div(0.085).negate())).mul(u.bandStrength)));
      if (withSun) {
        // Stars: a cell of sky holds one or none; the brighter ones are rarer. They go behind the clouds.
        const k = float(1).div(max(y, 0.0).add(0.13));
        const plane: N = vec2(dir.x, dir.z).mul(k);
        const cell: N = plane.mul(46.0);
        const id: N = floor(cell);
        const h1 = hash(id.x.add(id.y.mul(157.0)).add(7000.0));
        const h2 = hash(id.x.mul(31.0).add(id.y).add(9100.0));
        const off = vec2(h2, fract(h2.mul(17.3))).mul(0.6).add(0.2);
        const twinkle = this.time.mul(2.1).add(h2.mul(60.0)).sin().mul(0.25).add(0.75);
        const star: N = float(1).sub(smoothstep(0.0, h1.mul(0.05).add(0.045), fract(cell).sub(off).length())).mul(smoothstep(0.62, 1.0, h1)).mul(twinkle);
        c.addAssign(vec3(0.85, 0.92, 1.0).mul(star).mul(u.night).mul(smoothstep(0.02, 0.3, y)).mul(1.1));
        // High thin streaks, drawn out along one bearing, warmed by the sun near it.
        const streakUv = vec2(plane.x.mul(0.021).add(plane.y.mul(0.012)), plane.y.mul(0.15).sub(plane.x.mul(0.05))).sub(this.cloudDrift.mul(0.5));
        const s1 = texture(noise, streakUv).r;
        const s2 = texture(noise, streakUv.mul(vec2(2.3, 3.1)).add(0.41)).g;
        const streak = smoothstep(0.5, 0.86, s1.mul(0.62).add(s2.mul(0.4))).mul(u.cirrus).mul(smoothstep(0.03, 0.28, y));
        const streakCol: N = (u.cloudColor as N).add((u.glow as N).mul(pow(sd, 6.0).mul(0.5)));
        c.assign(mix(c, streakCol, streak.mul(0.62)));
        // Heaped clouds on a plane: a body from broad noise, heads from the cells, and ragged edges.
        const heap = (p: N): N => {
          const a = texture(noise, p).r;
          const b = texture(noise, p.mul(2.3).add(0.37)).b;
          const e = texture(noise, p.mul(3.9).add(0.11)).g;
          return a.mul(0.66).add(b.mul(0.16)).add(e.mul(0.3)).sub(0.06);
        };
        const cuv = plane.mul(u.cloudScale.mul(0.047)).sub(this.cloudDrift);
        const n = clamp(heap(cuv).sub(0.5).mul(2.5).add(0.5), 0.0, 1.0);
        const thr = float(1).sub(u.clouds);
        const soft = mix(0.34, 0.07, u.cloudSharp);
        const dens = smoothstep(thr.sub(soft.mul(0.4)), thr.add(soft), n);
        // Lit from the sun's side: the same field a step towards the sun. Thick middles are the shaded bellies.
        const step2 = vec2(sunDir.x, sunDir.z).normalize().mul(0.02);
        const n3 = clamp(heap(cuv.add(step2)).sub(0.5).mul(2.5).add(0.5), 0.0, 1.0);
        const depth2 = smoothstep(thr, thr.add(0.5), n);
        const lit = clamp(n.sub(n3).mul(2.6).add(0.68).sub(depth2.mul(0.55)), 0.0, 1.0);
        const rim = dens.mul(float(1).sub(dens)).mul(4.0).mul(pow(sd, 5.0));
        const cloudCol: N = (mix(u.cloudShade, u.cloudColor, lit) as N).add(u.glow.mul(pow(sd, 4.0).mul(0.22))).add(u.glow.mul(rim.mul(0.7)));
        // A fair sky's clouds are heaps of their own (cloudHeaps.ts): this deck closes over as the sky fills.
        const deck = smoothstep(0.56, 0.76, u.clouds);
        const fade = smoothstep(0.0, this.u.cloudFade, y).mul(deck);
        // Far clouds take the haze's colour, as far hills do.
        const farCol: N = mix(cloudCol, u.haze, exp(up.div(0.1).negate()).mul(0.5));
        c.assign(mix(c, farCol, dens.mul(fade)));
        // Sun disc (HDR, feeds the bloom), dimmed behind clouds.
        const disc = smoothstep(u.sunDiscSize, u.sunDiscSize.add(0.00025), dot(dir, sunDir));
        c.addAssign(u.sunDisc.mul(disc.mul(float(1).sub(dens.mul(deck).mul(0.92))).mul(u.sunIntensity).mul(22.0)));
      }
      // Below the horizon.
      c.assign(mix(c, u.ground, float(1).sub(smoothstep(-0.06, 0.0, y))));
      return c;
    })();
  }

  /** The aerial haze colour seen in direction dir (fog colour plus sun in-scatter). */
  hazeColor(dir: N): N {
    const sd = max(dot(dir, this.sunDir), 0.0);
    return mix(this.u.fogColor, this.u.fogSun, pow(sd, 6.0).mul(0.9));
  }

  /** The air between the eye and something `dist` metres off in direction `dir`: how much of it one sees (0..1), and its colour (for what is no surface of its own: smoke). */
  airTo(dir: N, dist: N): { amount: N; color: N } {
    const u = this.u;
    const k: N = u.fogFalloff.mul(dir.y).mul(dist);
    const kk: N = select((abs(k) as N).greaterThan(0.001), float(1).sub(exp(k.negate())).div(k), float(1));
    const od = u.fogDensity.mul(exp(u.fogFalloff.mul(cameraPosition.y).negate())).mul(dist).mul(kk);
    return { amount: float(1).sub(exp(od.negate())), color: this.hazeColor(dir) };
  }

  /** Node for scene.fogNode: height fog with sun in-scatter, fading to the sky horizon. */
  fogNode(): N {
    const u = this.u;
    const sunDir = this.sunDir;
    const toFrag = positionWorld.sub(cameraPosition);
    const dist = toFrag.length();
    const dir = toFrag.div(max(dist, 0.001));
    const k = u.fogFalloff.mul(dir.y).mul(dist);
    const kk = select(abs(k).greaterThan(0.001), float(1).sub(exp(k.negate())).div(k), float(1));
    const od = u.fogDensity.mul(exp(u.fogFalloff.mul(cameraPosition.y).negate())).mul(dist).mul(kk);
    // The telescope's clear circle: r is the distance from the screen's centre in half screen heights.
    const p = screenUV.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1.0)).mul(2.0);
    const inside = float(1).sub(smoothstep(0.85, 1.05, p.length()));
    const f = float(1).sub(exp(od.negate())).mul(float(1).sub(this.glass.mul(inside).mul(0.33)));
    const sd = max(dot(dir, sunDir), 0.0);
    const haze = mix(u.fogColor, u.fogSun, pow(sd, 6.0).mul(0.9));
    const horizonDir = normalize(vec3(dir.x, max(dir.y, 0.0).mul(0.25).add(0.015), dir.z));
    const skyAt = this.skyColor(horizonDir, false);
    const fogCol = mix(haze, skyAt, smoothstep(0.55, 1.0, f));
    return fog(fogCol, f);
  }

  /** The mood's sky and haze (uniforms only). `sun` is the unit vector towards the sun. */
  setMood(m: MoodState, sun: THREE.Vector3) {
    const u = this.u;
    const { c, n } = m;
    u.zenith.value.copy(c.zenith);
    u.horizon.value.copy(c.horizon);
    u.mid.value.copy(c.mid);
    u.ground.value.copy(c.ground);
    u.glow.value.copy(c.glow);
    u.glowPower.value = n.glowPower;
    u.glowStrength.value = n.glowI;
    u.sunDisc.value.copy(c.disc);
    u.sunDiscSize.value = n.discSize;
    u.sunIntensity.value = n.discI;
    u.haze.value.copy(c.haze);
    u.hazeHeight.value = n.hazeH;
    u.clouds.value = n.clouds;
    u.cloudColor.value.copy(c.cloudLit);
    u.cloudShade.value.copy(c.cloudShade);
    u.cloudScale.value = n.cloudScale;
    u.cloudSharp.value = n.cloudSharp;
    u.cloudFade.value = n.cloudFade;
    u.cirrus.value = n.cirrus;
    u.night.value = n.night;
    u.fogColor.value.copy(c.fog);
    u.fogSun.value.copy(c.fogSun);
    u.fogDensity.value = n.fogD;
    u.fogFalloff.value = n.fogFall;
    u.band.value.copy(c.band);
    u.bandStrength.value = n.bandI;
    this.sunDir.value.copy(sun);
  }

  /** Keep the dome centred on the camera. */
  follow(camera: THREE.Camera) {
    this.mesh.position.copy(camera.position);
  }

  /** Drift the clouds overhead with the wind (m/s at the ground): about the old fixed crawl at 4 m/s. */
  driftClouds(windX: number, windZ: number, dt: number) {
    const d = this.cloudDrift.value;
    d.x += windX * CLOUD_UV_PER_M * dt;
    d.y += windZ * CLOUD_UV_PER_M * dt;
  }
}
