// The sky dome: a gradient that goes from the sun's side to the side across
// from it, laid on in broad strokes; the sun's glow and disc, or the moon in
// its ring; thin high streaks and low bars along the horizon; stars at night;
// and a deck of cloud when the sky is quite covered (the heaped clouds of a
// fair one are cloudHeaps.ts).
//
// And the air under it, which everything solid is seen through: clear as far
// as the castle that is aimed at, then thickening, so the hills stand one
// behind the other and the last melt into the sky's own horizon; with mist
// lying in the hollows (mistLogic.ts). Every number comes from the mood
// (moods.ts) through uniforms.

import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  abs,
  atan,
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
  sqrt,
  step,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { discVector, sunVector, type MoodState } from "./moods";
import { MIST, mistAt, mistLevel } from "./mistLogic";
import type { N } from "./tslUtils";

function u3(hex: number) {
  return uniform(new THREE.Color(hex));
}

/** Noise units the sky's clouds move per metre of wind. */
const CLOUD_UV_PER_M = 0.0004;
/** Mist takes this much of what is behind it with each metre it lies deep and each metre you look through (at 1). */
const MIST_K = 0.05;

let mistTex: THREE.DataTexture | null = null;

/** The level mist lies to over the valley, as a texture. */
function mistTexture(): THREE.DataTexture {
  if (mistTex) return mistTex;
  const L = mistLevel();
  const t = new THREE.DataTexture(Uint16Array.from(L, (h) => THREE.DataUtils.toHalfFloat(h)), MIST.n, MIST.n, THREE.RedFormat, THREE.HalfFloatType);
  t.name = "mist-level";
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  mistTex = t;
  return t;
}

export class Sky {
  readonly mesh: THREE.Mesh;
  /** Towards where the light comes from, and towards the disc in the sky (moods.ts says when they are two places). */
  readonly sunDir = uniform(new THREE.Vector3(0, 1, 0));
  readonly discDir = uniform(new THREE.Vector3(0, 1, 0));
  readonly time = uniform(0);
  /** L1.6: the gunner's glass (0..1). Inside the sight's circle the haze is cut by a third at full glass. The page's view sets it; the impact cam's inset pass sets it to 0. */
  readonly glass = uniform(0);
  /** Where the clouds overhead have drifted to (noise units): they ride the game's wind, as their shadows on the land do. */
  readonly cloudDrift = uniform(new THREE.Vector2(0, 0));
  /** The mood's colours and numbers as uniforms (cloudHeaps.ts lights the clouds by them too). */
  readonly u = {
    zenith: u3(0x5f97d6),
    horizon: u3(0xf6e3c4),
    away: u3(0xf6e3c4),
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
    bars: uniform(0),
    halo: uniform(0),
    beams: uniform(0),
    night: uniform(0),
    /** Curtains of rain over the far hills (0..1). */
    showers: uniform(0),
    fogColor: u3(0xc0c8d0),
    fogSun: u3(0xffe0c0),
    fogDensity: uniform(0.001),
    fogFalloff: uniform(0.01),
    fogFrom: uniform(150),
    mist: u3(0xe0e4ea),
    /** How thick the mist is, how deep over level ground, and how far under its surface the eye is (m). */
    mistK: uniform(0),
    mistTop: uniform(1),
    mistEye: uniform(-10),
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

  /** Sky radiance in direction `dir` (unit). `withSun` adds the disc, the clouds and the stars, and the strokes it is painted in. */
  skyColor(dir: N, withSun: boolean): N {
    const u = this.u;
    const disc = this.discDir;
    const noise = this.noise;
    return Fn(() => {
      const y = dir.y;
      const up = max(y, 0.0);
      // How far round from the sun: 1 towards it, -1 across from it.
      const flat = vec2(dir.x, dir.z).add(vec2(0.0001, 0.0)).normalize();
      const toward: N = dot(flat, vec2(disc.x, disc.z).normalize());
      const low: N = mix(u.away, u.horizon, smoothstep(-0.9, 0.85, toward));
      // Three colours: straight from a warm horizon to a blue zenith a sky goes mauve; a pale clear band lies between.
      const t: N = pow(up, 0.5).toVar();
      const turns: N = withSun ? atan(dir.x, dir.z).div(Math.PI * 2) : float(0);
      if (withSun) {
        // Laid on in broad level strokes: here a little more of the lower colour, there a little more of the upper.
        const dab: N = this.byBearing(vec2(turns.mul(3.0), up.mul(2.3)));
        t.addAssign(dab.r.sub(0.5).mul(0.1).add(dab.g.sub(0.5).mul(0.04)).mul(smoothstep(0.02, 0.2, up)));
      }
      const c: N = mix(mix(low, u.mid, smoothstep(0.06, 0.46, t)), u.zenith, smoothstep(0.3, 0.95, t)).toVar();
      // Haze band hugging the horizon, thinner on the side away from the sun.
      c.assign(mix(c, u.haze, exp(up.div(u.hazeHeight).negate()).mul(smoothstep(-1.0, 0.8, toward).mul(0.45).add(0.12))));
      const sd = max(dot(dir, disc), 0.0);
      // Broad glow around the sun, plus a tighter halo.
      c.addAssign(u.glow.mul(pow(sd, u.glowPower).mul(u.glowStrength)));
      c.addAssign(u.glow.mul(pow(sd, u.glowPower.mul(8.0)).mul(u.glowStrength.mul(0.8))));
      // A warm band low along the horizon towards the sun: the light of a low sun through haze.
      c.addAssign(u.band.mul(pow(max(toward, 0.0), 3.0).mul(exp(up.div(0.085).negate())).mul(u.bandStrength)));
      if (withSun) {
        const k = float(1).div(up.add(0.13));
        const plane: N = vec2(dir.x, dir.z).mul(k);
        // Stars: a cell of sky holds one or none; bright ones are rare, and they keep together in drifts. They go behind the clouds.
        If(u.night.greaterThan(0.001), () => {
          const cell: N = plane.mul(40.0);
          const id: N = floor(cell);
          const h1 = hash(id.x.add(id.y.mul(157.0)).add(7000.0));
          const h2 = hash(id.x.mul(31.0).add(id.y).add(9100.0));
          const off = vec2(h2, fract(h2.mul(17.3))).mul(0.6).add(0.2);
          const many: N = smoothstep(0.4, 0.66, texture(noise, plane.mul(0.13).add(0.3)).r).mul(0.2);
          const size: N = h2.mul(h2).mul(0.055).add(0.035);
          const star: N = float(1).sub(smoothstep(0.0, size, fract(cell).sub(off).length())).mul(smoothstep(float(0.8).sub(many), 1.0, h1));
          c.addAssign(vec3(0.8, 0.9, 1.0).mul(star).mul(u.night).mul(smoothstep(0.1, 0.4, y)));
        });
        // The moon's face with its grey seas, and the ring it stands in when the air is full of ice.
        If(u.halo.greaterThan(0.001), () => {
          const off: N = sqrt(max(dot(dir, disc).oneMinus().mul(2.0), 0.0));
          const lit: N = exp(off.div(-0.06)).mul(0.42).add(exp(off.div(-0.24)).mul(0.1));
          const ring: N = off.sub(0.15).div(0.018);
          c.addAssign(u.glow.mul(lit).mul(u.halo));
          c.addAssign(mix(vec3(0.62, 0.5, 0.42), u.glow, smoothstep(-0.8, 0.8, ring)).mul(exp(ring.mul(ring).negate()).mul(0.13)).mul(u.halo));
        });
        // High thin streaks: mares' tails, combed out along one bearing in tufts, warmed by the sun near it.
        const drift: N = this.cloudDrift;
        const bend: N = texture(noise, plane.mul(0.03).add(0.13)).r.sub(0.5).mul(1.5).toVar();
        const comb: N = vec2(plane.x.mul(0.52).add(plane.y.mul(0.85)), plane.y.mul(0.52).sub(plane.x.mul(0.85)).add(bend));
        const hair: N = texture(noise, comb.mul(vec2(0.03, 0.36)).sub(drift.mul(0.5))).g.mul(0.62).add(texture(noise, comb.mul(vec2(0.075, 1.0)).add(vec2(0.3, 0.6))).g.mul(0.38));
        const tuft: N = smoothstep(0.42, 0.66, texture(noise, plane.mul(0.06).add(vec2(0.71, 0.2)).sub(drift.mul(0.5))).r);
        const streak: N = smoothstep(0.36, 0.78, hair).mul(tuft).mul(u.cirrus).mul(smoothstep(0.04, 0.26, y));
        c.assign(mix(c, (u.cloudColor as N).add((u.glow as N).mul(pow(sd, 6.0).mul(0.5))), streak.mul(0.7)));
        // Low bars of cloud, one over another along the horizon: dark on the side away from the sun, on fire along their edges towards it.
        const bar: N = this.byBearing(vec2(turns.mul(4.0).add(drift.x), up.mul(7.0).add(0.21))).r.mul(0.7).add(this.byBearing(vec2(turns.mul(7.0).sub(drift.x), up.mul(11.0).add(0.6))).g.mul(0.3));
        const barred: N = smoothstep(0.5, 0.62, bar).mul(smoothstep(0.0, 0.04, up)).mul(float(1).sub(smoothstep(0.1, 0.3, up))).mul(u.bars);
        const fire: N = pow(toward.mul(0.5).add(0.5), 4.0);
        const barCol: N = mix(mix(u.cloudShade, low, 0.45), u.cloudColor, fire.mul(0.6)).add(u.glow.mul(barred.mul(float(1).sub(barred)).mul(4.0).mul(fire).mul(0.8)));
        c.assign(mix(c, barCol, barred.mul(0.75)));
        // A fair sky's clouds are heaps of their own (cloudHeaps.ts). As the sky fills a ragged ceiling closes over them, dragged out by the wind.
        const dens: N = float(0).toVar();
        const deck: N = smoothstep(0.66, 0.84, u.clouds).toVar();
        If(deck.greaterThan(0.001), () => {
          const torn = (p: N): N => clamp(texture(noise, p.mul(vec2(0.03, 0.075)).add(vec2(0.4, 0.2))).r.mul(0.62).add(texture(noise, p.mul(vec2(0.085, 0.21)).add(vec2(0.1, 0.7))).g.mul(0.38)).sub(0.5).mul(2.6).add(0.5), 0.0, 1.0);
          const along = (v: N): N => vec2(v.x.mul(0.34).sub(v.y.mul(0.94)), v.x.mul(0.94).add(v.y.mul(0.34)));
          const at: N = along(plane.sub(drift.mul(21.0))).add(vec2(0.0, bend.mul(0.8)));
          const n: N = torn(at).toVar();
          // It is torn open low down towards the light: a long gash with the clear sky behind it.
          const tear: N = smoothstep(0.1, 0.95, toward).mul(float(1).sub(smoothstep(0.08, 0.3, up.add(n.sub(0.5).mul(0.24))))).toVar();
          dens.assign(smoothstep(-0.05, 0.25, n.add(u.clouds.sub(0.8))).mul(float(1).sub(tear.mul(0.95))).mul(smoothstep(0.0, u.cloudFade, y)).mul(deck));
          // Lit from the light's side: the same field a step towards it. Thick middles are the shaded bellies.
          const n3: N = torn(at.add(along(vec2(disc.x, disc.z).normalize()).mul(0.35)));
          const lit: N = clamp(n.sub(n3).mul(1.7).add(0.42).sub(smoothstep(0.2, 0.8, n).mul(0.42)).add(tear.mul(0.5)), 0.0, 1.0);
          const rim: N = dens.mul(float(1).sub(dens)).mul(4.0).mul(smoothstep(0.2, 1.0, toward)).mul(float(1).sub(smoothstep(0.1, 0.5, up)));
          const cloudCol: N = (mix(u.cloudShade, u.cloudColor, lit) as N).add(u.glow.mul(rim.mul(0.5)));
          // Far clouds take the haze's colour, as far hills do.
          c.assign(mix(c, mix(cloudCol, u.haze, exp(up.div(0.09).negate()).mul(0.45)), dens));
          // Curtains of rain hang from it here and there down to the hills.
          c.assign(mix(c, u.fogColor.mul(0.8), this.showers(turns, up).mul(float(1).sub(smoothstep(0.1, 0.42, up))).mul(0.75)));
        });
        If(u.beams.greaterThan(0.001), () => {
          c.addAssign(u.fogSun.mul(this.shafts(dir)).mul(float(1).sub(smoothstep(0.25, 0.7, up))).mul(0.5));
        });
        // The disc itself (HDR, feeds the bloom), dimmed behind clouds; the moon's has its seas on it.
        const face: N = smoothstep(u.sunDiscSize, u.sunDiscSize.add(0.00012), dot(dir, disc));
        If(face.greaterThan(0.0), () => {
          const across: N = normalize(vec3(disc.z, 0.0, disc.x.negate()));
          const at: N = vec2(dot(dir, across), dir.y.sub(disc.y));
          const seas: N = smoothstep(0.42, 0.66, this.byBearing(at.mul(3.4).add(vec2(0.31, 0.12))).r).mul(0.5).mul(u.halo);
          c.addAssign(u.sunDisc.mul(face.mul(float(1).sub(seas)).mul(float(1).sub(dens.mul(0.92))).mul(u.sunIntensity).mul(22.0)));
        });
      }
      // Below the horizon.
      c.assign(mix(c, u.ground, float(1).sub(smoothstep(-0.06, 0.0, y))));
      return c;
    })();
  }

  /** The noise read by bearing, a whole number of times round the sky: at its finest level, for where the bearing jumps from one end to the other a pixel would take the coarsest and show as a seam. */
  private byBearing(at: N): N {
    return texture(this.noise, at, float(0));
  }

  /** Where rain hangs in curtains from the clouds (0..1), by bearing (turns) and height: a few round the sky, leaning, riding the wind. */
  private showers(turns: N, up: N): N {
    return smoothstep(0.5, 0.68, this.byBearing(vec2(turns.mul(3.0).add(up.mul(0.3)).add(this.cloudDrift.x.mul(0.5)), 0.37)).r).mul(this.u.showers);
  }

  /** Shafts of light that fan down and out from a tear in the clouds high over the disc's place (0..1): in the sky, and in the air before the far hills. */
  private shafts(dir: N): N {
    const over: N = normalize(vec3(this.discDir.x, 1.03, this.discDir.z));
    const across: N = normalize(vec3(over.z, 0.0, over.x.negate()));
    const x: N = dot(dir, across), y: N = dot(dir, over.cross(across)).negate();
    const turn: N = atan(x, max(y, 0.001)), off: N = vec2(x, y).length();
    const ray: N = this.byBearing(vec2(turn.mul(0.62).add(this.cloudDrift.x).add(0.13), 0.61)).r.mul(0.6).add(this.byBearing(vec2(turn.mul(1.7).sub(this.cloudDrift.x).add(0.4), 0.23)).g.mul(0.4));
    return smoothstep(0.47, 0.68, ray).mul(smoothstep(0.1, 0.35, off)).mul(float(1).sub(smoothstep(0.75, 1.35, off))).mul(step(0.0, dot(dir, over))).mul(this.u.beams);
  }

  /** The aerial haze colour seen in direction dir: its own, and on the sun's side what the sun makes of it. */
  hazeColor(dir: N): N {
    return mix(this.u.fogColor, this.u.fogSun, this.lit(dir).mul(0.9));
  }

  /** How much of the sun is scattered towards you by the air in direction dir (0..1): most of it near the sun, still some a good way round. */
  private lit(dir: N): N {
    return pow(dot(dir, this.discDir).mul(0.5).add(0.5), 4.0);
  }

  /** How much air lies along `dist` metres in direction dir (as an optical depth). It is clear as far as the castle you aim at and thickens after. */
  private air(dir: N, dist: N): N {
    const u = this.u;
    const k: N = u.fogFalloff.mul(dir.y).mul(dist);
    const kk: N = select((abs(k) as N).greaterThan(0.001), float(1).sub(exp(k.negate())).div(k), float(1));
    return u.fogDensity.mul(exp(u.fogFalloff.mul(cameraPosition.y).negate())).mul(dist.mul(dist).div(dist.add(u.fogFrom))).mul(kk);
  }

  /** The air between the eye and something `dist` metres off in direction `dir`: how much of it one sees (0..1), and its colour (for what is no surface of its own: smoke). */
  airTo(dir: N, dist: N): { amount: N; color: N } {
    return { amount: float(1).sub(exp(this.air(dir, dist).negate())), color: this.hazeColor(dir) };
  }

  /** Node for scene.fogNode: the air with the sun in it, fading to the sky's horizon, and the mist in the hollows. */
  fogNode(): N {
    const u = this.u;
    // The colour that lies over a thing, and how much of it.
    const over: N = Fn(() => {
      const at: N = vec3(positionWorld).toVar();
      const toFrag: N = at.sub(cameraPosition).toVar();
      const dist: N = max(toFrag.length(), 0.001).toVar();
      const dir: N = toFrag.div(dist).toVar();
      const od: N = this.air(dir, dist).toVar();
      If(u.showers.greaterThan(0.001), () => {
        const turns: N = atan(dir.x, dir.z).div(Math.PI * 2), up: N = max(dir.y, 0.0);
        od.addAssign(this.showers(turns, up).mul(smoothstep(230.0, 700.0, dist)).mul(1.5));
        // Nearer by it comes over in thin veils, one after another.
        const veil: N = this.byBearing(vec2(turns.mul(22.0).add(dir.y.mul(1.6)).add(this.time.mul(0.03)), dir.y.mul(0.8).add(this.time.mul(0.35)))).g;
        od.addAssign(smoothstep(0.45, 0.75, veil).mul(smoothstep(25.0, 110.0, dist)).mul(u.showers).mul(0.065));
      });
      // The telescope's clear circle: r is the distance from the screen's centre in half screen heights.
      const p = screenUV.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y), 1.0)).mul(2.0);
      const inside = float(1).sub(smoothstep(0.85, 1.05, p.length()));
      const cut: N = float(1).sub(this.glass.mul(inside).mul(0.33)).toVar();
      const f: N = float(1).sub(exp(od.negate())).mul(cut).toVar();
      const horizonDir = normalize(vec3(dir.x, max(dir.y, 0.0).mul(0.25).add(0.015), dir.z));
      // (Under a closed sky it is the cloud that stands behind them, not the clear band along the horizon.)
      const open: N = float(1).sub(smoothstep(0.66, 0.84, u.clouds).mul(0.75));
      const c: N = mix(this.hazeColor(dir), this.skyColor(horizonDir, false), smoothstep(0.5, 1.0, f).mul(open)).toVar();
      If(u.beams.greaterThan(0.001), () => {
        const ray: N = this.shafts(dir).mul(smoothstep(170.0, 330.0, dist)).mul(cut).mul(0.42).toVar();
        const all: N = f.add(ray.mul(float(1).sub(f))).toVar();
        c.assign(mix(c, u.fogSun, ray.div(max(all, 0.001))));
        f.assign(all);
      });
      If(u.mistK.greaterThan(0.001), () => {
        // How far under the mist's surface the thing is, and so how much mist lies along the way to it (mistLogic.mistAlong).
        const level: N = texture(mistTexture(), at.xz.sub(vec2(MIST.x0, MIST.z0)).div(MIST.n * MIST.cell), float(0)).r;
        const here: N = level.add(u.mistTop).sub(at.y);
        const a: N = max(u.mistEye, 0.0), b: N = max(here, 0.0), d: N = here.sub(u.mistEye);
        const lies: N = dist.mul(b.mul(b).sub(a.mul(a))).div(select((abs(d) as N).greaterThan(0.02), d, float(0.02)).mul(2.0));
        // In drifts and wisps that the wind carries.
        const wisp: N = texture(this.noise, at.xz.mul(vec2(0.009, 0.014)).sub(this.cloudDrift.mul(9.0))).r.mul(2.2).sub(0.45);
        const m: N = float(1).sub(exp(max(lies, 0.0).mul(clamp(wisp, 0.15, 1.3)).mul(u.mistK).negate())).mul(0.86).mul(cut).toVar();
        const all: N = float(1).sub(float(1).sub(m).mul(float(1).sub(f))).toVar();
        c.assign(mix(c, mix(u.mist, u.fogSun, this.lit(dir).mul(0.7)), m.mul(float(1).sub(f)).div(max(all, 0.001))));
        f.assign(all);
      });
      return vec4(c, f);
    })().toVar();
    return fog(over.rgb, over.a);
  }

  /** The mood's sky and haze (uniforms only). `mirrored`: for the player on the far side of the field. */
  setMood(m: MoodState, mirrored: boolean) {
    const u = this.u;
    const { c, n } = m;
    u.zenith.value.copy(c.zenith);
    u.horizon.value.copy(c.horizon);
    u.away.value.copy(c.away);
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
    u.bars.value = n.bars;
    u.halo.value = n.halo;
    u.beams.value = n.beams;
    u.night.value = n.night;
    u.showers.value = n.rain;
    u.fogColor.value.copy(c.fog);
    u.fogSun.value.copy(c.fogSun);
    u.fogDensity.value = n.fogD;
    u.fogFalloff.value = n.fogFall;
    u.fogFrom.value = n.fogFrom;
    u.mist.value.copy(c.mist);
    u.mistK.value = n.mist * MIST_K;
    u.mistTop.value = n.mistTop;
    u.band.value.copy(c.band);
    u.bandStrength.value = n.bandI;
    sunVector(n, mirrored, this.sunDir.value);
    discVector(n, mirrored, this.discDir.value);
  }

  /** Keep the dome centred on the camera, and know how deep in the mist it stands. */
  follow(camera: THREE.Camera) {
    const p = camera.position;
    this.mesh.position.copy(p);
    this.u.mistEye.value = mistAt(p.x, p.z) + this.u.mistTop.value - p.y;
  }

  /** Drift the clouds overhead with the wind (m/s at the ground): about the old fixed crawl at 4 m/s. */
  driftClouds(windX: number, windZ: number, dt: number) {
    const d = this.cloudDrift.value;
    d.x += windX * CLOUD_UV_PER_M * dt;
    d.y += windZ * CLOUD_UV_PER_M * dt;
  }
}
