// Post processing per quality tier: GTAO (high, ultra), bloom (medium and
// up), the picture's own curve from light to paint (film), anti-aliasing (FXAA
// on low and medium, SMAA on high and ultra), the mood's grade (saturation,
// contrast, lift and gain, vignette, grain) and last the engraver (ink.ts),
// which can draw the picture as a plate.

import * as THREE from "three/webgpu";
import {
  Fn,
  clamp,
  unpackRGBToNormal,
  packNormalToRGB,
  max,
  pow,
  select,
  toneMappingExposure,
  dot,
  float,
  hash,
  If,
  length,
  mix,
  mrt,
  normalView,
  output,
  pass,
  sample,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { fxaa } from "three/addons/tsl/display/FXAANode.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import type { Picture } from "./api";
import { Ink } from "./ink";
import type { MoodNumbers } from "./moods";
import type { StylePreset } from "./styles";
import type { N } from "./tslUtils";

export type QualityTier = "low" | "medium" | "high" | "ultra";

export interface TierSettings {
  pixelRatioCap: number;
  pixelRatioScale: number;
  shadowMap: number;
  shadowTaps: number;
  softShadows: boolean;
  ao: "off" | "half" | "full";
  bloom: boolean;
  aa: "fxaa" | "smaa";
  halfTrees: boolean;
  /** L3: grass in tufts near the camera. */
  tufts: boolean;
  /** The share of the meadow that stands (meadow.ts). */
  meadow: number;
  /** L2: chipped edges on every block. */
  chips: boolean;
  /** The small things on the castles (mouldings, ivy, hangings) throw shadows. */
  fineShadows: boolean;
}

export const TIERS: Record<QualityTier, TierSettings> = {
  low: { pixelRatioCap: 1, pixelRatioScale: 0.75, shadowMap: 1024, shadowTaps: 4, softShadows: false, ao: "off", bloom: false, aa: "fxaa", halfTrees: true, tufts: false, meadow: 0.3, chips: false, fineShadows: false },
  medium: { pixelRatioCap: 1, pixelRatioScale: 1, shadowMap: 2048, shadowTaps: 8, softShadows: true, ao: "off", bloom: true, aa: "fxaa", halfTrees: false, tufts: false, meadow: 0.65, chips: false, fineShadows: true },
  high: { pixelRatioCap: 1.5, pixelRatioScale: 1, shadowMap: 2048, shadowTaps: 12, softShadows: true, ao: "half", bloom: true, aa: "smaa", halfTrees: false, tufts: true, meadow: 1, chips: true, fineShadows: true },
  ultra: { pixelRatioCap: 2, pixelRatioScale: 1, shadowMap: 4096, shadowTaps: 16, softShadows: true, ao: "full", bloom: true, aa: "smaa", halfTrees: false, tufts: true, meadow: 1, chips: true, fineShadows: true },
};

/** The muted picture setting: less colour, a little more grain (for those who liked it grim). */
const MUTED = { saturation: 0.72, grain: 0.02 };

/** Nothing in the picture is brighter than white by more than this: a burst or a flame at its hottest. */
const HOTTEST = 3.2;

/**
 * The scene's light at the mood's exposure, with what is brighter than white held back: it nears HOTTEST and never passes
 * it, and it keeps its hue. So a burst glows orange and does not burn a hole in the picture, and the bloom it feeds stays a glow.
 */
export function held(scene: N): N {
  return Fn(() => {
    const c: N = max(vec3(scene.rgb), 0.0).mul(toneMappingExposure as N).toVar();
    const peak: N = max(max(c.r, c.g), max(c.b, 1e-4));
    const over: N = max(peak.sub(1.0), 0.0);
    const top: N = over.div(over.div(HOTTEST - 1).add(1.0)).add(1.0);
    return vec4(c.mul(select(peak.greaterThan(1.0), top.div(peak), float(1.0))), scene.a);
  })();
}

/** Where the curve's middle lies (this much light comes out at half), and how steep it is. */
const MIDDLE = 0.19;
const STEEP = 1.05;

/** No colour comes pure off a palette: this much of its own grey is in each. */
const GREY = 0.07;

/**
 * From light to paint: one S from black to white, straight to what the screen is given (display colours). Taken channel by
 * channel it gives bright things a pale hot heart but bleaches them; taken by the brightest channel alone it keeps every
 * hue but looks like enamel. A painter does half of each.
 */
export function film(light: N): N {
  return Fn(() => {
    const c: N = mix(light.rgb, vec3(dot(light.rgb, vec3(0.2126, 0.7152, 0.0722))), GREY).toVar();
    const curve = (x: N): N => {
      const p: N = pow(max(x, 1e-5).div(MIDDLE), STEEP);
      return p.div(p.add(1.0)).mul(1.03);
    };
    const peak: N = max(max(c.r, c.g), max(c.b, 1e-4)).toVar();
    const each: N = curve(c);
    const whole: N = pow(c.div(peak), vec3(1 / 2.2)).mul(curve(peak));
    return vec4(mix(each, whole, 0.5), light.a);
  })();
}

/**
 * The mood's grade (saturation, contrast, lift and gain, vignette, grain) applied after
 * tone mapping. `node` takes the uv to measure the vignette from: the screen's for the main
 * view, the quad's own for the impact cam's inset, which covers only part of the screen.
 */
export class Grade {
  readonly u = {
    saturation: uniform(1),
    contrast: uniform(1),
    lift: uniform(new THREE.Vector3()),
    gain: uniform(new THREE.Vector3(1, 1, 1)),
    vignette: uniform(0),
    grain: uniform(0),
    time: uniform(0),
    /** L1.6: the gunner's glass (0..1): a soft dark ring outside the sight's circle and a touch more contrast inside it. Only the main view sets it. */
    glass: uniform(0),
  };

  /** The mood's numbers, through the player's picture settings (plain uniforms, no rebuild). */
  apply(n: MoodNumbers, p: Picture) {
    const u = this.u;
    u.saturation.value = n.sat * (p.muted ? MUTED.saturation : 1);
    u.contrast.value = n.contrast;
    u.lift.value.set(n.liftR, n.liftG, n.liftB);
    u.gain.value.set(n.gainR, n.gainG, n.gainB);
    u.vignette.value = n.vignette;
    u.grain.value = n.grain + (p.muted ? MUTED.grain : 0);
  }

  node(input: N, uvNode: N): N {
    const u = this.u;
    return Fn(() => {
      const c: N = input.rgb.toVar();
      c.assign(c.mul(u.gain).add(u.lift.mul(float(1).sub(c))));
      const l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c.assign(mix(vec3(l), c, u.saturation));
      // The telescope's circle: r is the distance from the centre in half screen heights (1 at the top and bottom edges).
      const r = length(uvNode.sub(0.5).mul(vec2(screenSize.x.div(screenSize.y).mul(2.0), 2.0)));
      const inside = float(1).sub(smoothstep(0.85, 1.05, r));
      c.assign(c.sub(0.5).mul(u.contrast).mul(float(1).add(u.glass.mul(inside).mul(0.05))).add(0.5));
      const p = uvNode.sub(0.5).mul(vec2(1.25, 1.0));
      const vig = float(1).sub(smoothstep(0.35, 0.95, length(p)).mul(u.vignette));
      c.mulAssign(vig);
      // Outside the circle at most 45% darker, from r = 0.92 (the ring never touches the sight), never black.
      c.mulAssign(float(1).sub(smoothstep(0.92, 1.3, r).mul(u.glass).mul(0.45)));
      const g = hash(screenCoordinate.x.add(screenCoordinate.y.mul(4096.0)).add(u.time.mul(60.0).floor().mul(7919.0)).add(1.0)).sub(0.5);
      c.addAssign(g.mul(u.grain));
      return vec4(c.clamp(0.0, 1.0), 1.0);
    })();
  }
}

export class Post {
  readonly pipeline: THREE.RenderPipeline;
  private readonly u = { aoStrength: uniform(0.8) };
  private readonly grade = new Grade();
  /** The engraver, last in the chain. */
  readonly ink: Ink;
  private bloomStrength = 0.12;
  private aoNode: N = null;
  private bloomNode: N = null;
  private scenePass: N = null;
  private aoBase = 1;
  private disposables: N[] = [];

  constructor(renderer: THREE.WebGPURenderer, noise: THREE.Texture) {
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.ink = new Ink(noise);
  }

  build(scene: THREE.Scene, camera: THREE.Camera, tier: TierSettings, style: StylePreset) {
    for (const d of this.disposables) d.dispose?.();
    this.disposables = [];
    this.aoNode = null;
    this.bloomNode = null;

    const scenePass: N = pass(scene, camera);
    this.scenePass = scenePass;
    this.disposables.push(scenePass);
    let colorNode: N;
    // L1.6: the glass blurs the scene's edge a little (the rest of the pipeline reads this instead of the raw pass).
    const rawColor: N = scenePass.getTextureNode("output");
    const glassed: N = this.glassBlur(rawColor);
    if (tier.ao !== "off") {
      // The normal target blends as each material does (opaque and smoke overwrite it as before; additive light adds the
      // nothing it writes, see `noAoNormal`), not overwritten by every transparent quad.
      scenePass.setMRT(mrt({ output, normal: packNormalToRGB(normalView) }).setBlendMode("normal", new THREE.BlendMode(THREE.MaterialBlending)));
      const normalTex = scenePass.getTexture("normal");
      normalTex.type = THREE.UnsignedByteType;
      const sceneColor: N = glassed;
      const normalNode: N = scenePass.getTextureNode("normal");
      const sceneNormal: N = sample((uvNode: N) => unpackRGBToNormal(normalNode.sample(uvNode)));
      const sceneDepth: N = scenePass.getTextureNode("depth");
      const aoPass: N = ao(sceneDepth, sceneNormal, camera);
      aoPass.resolutionScale = tier.ao === "half" ? 0.5 : 1;
      this.aoBase = aoPass.resolutionScale;
      aoPass.samples.value = tier.ao === "half" ? 12 : 16;
      this.aoNode = aoPass;
      this.disposables.push(aoPass);
      const aoTex: N = aoPass.getTextureNode();
      colorNode = held(vec4(sceneColor.rgb.mul(mix(float(1), aoTex.r, this.u.aoStrength)), sceneColor.a));
    } else {
      colorNode = held(glassed);
    }
    if (tier.bloom) {
      const b: N = bloom(colorNode, this.bloomStrength, style.bloom.radius, style.bloom.threshold);
      this.bloomNode = b;
      this.disposables.push(b);
      colorNode = colorNode.add(b);
    }
    const toned: N = film(colorNode);
    const aa: N = tier.aa === "smaa" ? smaa(toned) : fxaa(toned);
    this.disposables.push(aa);
    const graded: N = this.grade.node(aa, screenUV);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = this.ink.node(graded, rawColor, scenePass.getTextureNode("depth"));
    this.pipeline.needsUpdate = true;
    this.applyStyle(style);
  }

  /**
   * The edge of the gunner's glass: four taps of the scene diagonally round each pixel, a radius that grows from the ring's inner
   * edge to about 3 px at the corners, all scaled by the glass. With no glass it is the pixel itself (and the taps are skipped).
   * It blurs the scene before the occlusion, bloom, tone map and anti-aliasing (the anti-aliased image cannot be sampled at offsets here).
   */
  private glassBlur(tex: N): N {
    const g = this.grade.u.glass;
    return Fn(() => {
      const c: N = vec4(tex).toVar();
      If(g.greaterThan(0.001), () => {
        const size = screenSize;
        const r = length(screenUV.sub(0.5).mul(vec2(size.x.div(size.y).mul(2.0), 2.0)));
        const px = smoothstep(0.92, 1.45, r).mul(g).mul(3.0);
        const o = vec2(px.div(size.x), px.div(size.y));
        const acc: N = c.mul(0.36).toVar();
        acc.addAssign(tex.sample(screenUV.add(vec2(o.x, o.y))).mul(0.16));
        acc.addAssign(tex.sample(screenUV.add(vec2(o.x.negate(), o.y))).mul(0.16));
        acc.addAssign(tex.sample(screenUV.add(vec2(o.x, o.y.negate()))).mul(0.16));
        acc.addAssign(tex.sample(screenUV.add(vec2(o.x.negate(), o.y.negate()))).mul(0.16));
        c.assign(acc);
      });
      return c;
    })();
  }

  /** The mood's grade and glow (plain uniforms). */
  setMood(n: MoodNumbers, p: Picture) {
    this.grade.apply(n, p);
    this.bloomStrength = n.bloom;
    if (this.bloomNode) this.bloomNode.strength.value = n.bloom;
    this.ink.u.light.value = n.plate;
  }

  /** L1.6: the gunner's glass for the main view (0..1). */
  setGlass(v: number) {
    this.grade.u.glass.value = v;
  }

  /** Style values that are plain uniforms (no rebuild). */
  applyStyle(style: StylePreset) {
    const u = this.u;
    u.aoStrength.value = style.ao.strength;
    if (this.aoNode) {
      this.aoNode.radius.value = style.ao.radius;
      this.aoNode.thickness.value = style.ao.thickness;
      this.aoNode.scale.value = style.ao.power;
    }
    if (this.bloomNode) {
      this.bloomNode.strength.value = this.bloomStrength;
      this.bloomNode.radius.value = style.bloom.radius;
      this.bloomNode.threshold.value = style.bloom.threshold;
    }
  }

  /**
   * Dynamic resolution: draw the scene (and its ambient occlusion) at this share
   * of the full resolution. Shadows, bloom, anti-aliasing and the grade are unchanged.
   */
  setScale(scale: number) {
    this.scenePass?.setResolutionScale(scale);
    if (this.aoNode) this.aoNode.resolutionScale = this.aoBase * scale;
  }

  render(time: number) {
    this.grade.u.time.value = time;
    this.pipeline.render();
  }

  dispose() {
    for (const d of this.disposables) d.dispose?.();
    this.pipeline.dispose();
  }
}

