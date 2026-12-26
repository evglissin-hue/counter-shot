// The impact cam's second camera pass: the same scene from a second camera,
// drawn at a third of the main view's resolution into a rectangle of the
// screen after the main post pass. No ambient occlusion, bloom or edge
// smoothing (the downsample softens the edges); the same tone mapping and
// per-style grade. The sun's shadow map is the main pass's (the caller stops
// it re-rendering shadows while this draws). It is mounted as the plates in the
// game's book are: a strip of paper round it, a ruled line inside that, and the
// picture a little darker towards its corners, so that it reads as a picture of
// a place and not as a hole in the view.

import * as THREE from "three/webgpu";
import { float, min, mix, pass, renderOutput, smoothstep, uniform, uv, vec3, vec4 } from "three/tsl";
import type { InsetRect, Picture } from "./api";
import type { MoodNumbers } from "./moods";
import { Grade } from "./post";
import type { N } from "./tslUtils";

/** The inset's share of the main view's resolution (linear). */
export const INSET_SCALE = 1 / 3;
export const INSET_ASPECT = 16 / 9;
/** The strip of paper, how far in the ruled line runs and how thick it is (CSS pixels). */
const MOUNT = 2.5, RULE = 4.2, RULE_THICK = 0.8;

export class Inset {
  readonly camera = new THREE.PerspectiveCamera(45, INSET_ASPECT, 0.3, 9000);
  private readonly pipeline: THREE.RenderPipeline;
  private readonly grade = new Grade();
  private readonly scenePass: N;
  /** The rectangle it is drawn into (CSS pixels). */
  private readonly size = uniform(new THREE.Vector2(320, 180));
  private width = 320;
  private height = 180;

  constructor(
    private readonly renderer: THREE.WebGPURenderer,
    scene: THREE.Scene,
  ) {
    const scenePass: N = pass(scene, this.camera);
    this.scenePass = scenePass;
    // The pass sizes its target from the drawing buffer each frame; this one keeps the inset's own 16 by 9 shape.
    const setSize = scenePass.setSize.bind(scenePass) as (w: number, h: number) => void;
    scenePass.setSize = () => setSize(this.width, this.height);
    const toned: N = renderOutput(scenePass.getTextureNode("output"));
    this.pipeline = new THREE.RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = this.mounted(this.grade.node(toned, uv()));
    // The blit lands on top of the main view: it neither clears nor depth-tests.
    const material = (this.pipeline as unknown as { _quadMesh: { material: THREE.Material } })._quadMesh.material;
    material.depthTest = false;
    material.depthWrite = false;
  }

  private mounted(picture: N): N {
    const p: N = uv(), size: N = this.size, in2: N = min(min(p.x, float(1).sub(p.x)).mul(size.x), min(p.y, float(1).sub(p.y)).mul(size.y));
    const corner: N = p.sub(0.5).mul(2).abs(), dark: N = smoothstep(0.75, 1.9, corner.x.mul(corner.x).add(corner.y.mul(corner.y))).mul(0.38);
    const line: N = float(1).sub(smoothstep(RULE_THICK * 0.5, RULE_THICK * 0.5 + 0.7, in2.sub(RULE).abs()));
    const inked: N = mix(picture.rgb.mul(float(1).sub(dark)), vec3(0.12, 0.09, 0.07), line.mul(0.85));
    return vec4(mix(vec3(0.925, 0.885, 0.79), inked, smoothstep(MOUNT - 0.4, MOUNT + 0.4, in2)), 1);
  }

  /** The same grade as the main view. */
  setMood(n: MoodNumbers, p: Picture) {
    this.grade.apply(n, p);
  }

  /** Draw the scene from `camera` into `rect` of the canvas (`canvasW` by `canvasH` CSS pixels). */
  draw(rect: InsetRect, canvasW: number, canvasH: number, time: number) {
    const r = this.renderer;
    const buf = r.getDrawingBufferSize(new THREE.Vector2());
    this.width = Math.max(96, Math.round(buf.width * INSET_SCALE));
    this.height = Math.round(this.width / INSET_ASPECT);
    this.size.value.set(Math.max(1, rect.w), Math.max(1, rect.h));
    this.grade.u.time.value = time;
    const clear = r.autoClear;
    r.autoClear = false;
    r.setViewport(rect.x, rect.y, rect.w, rect.h);
    this.pipeline.render();
    r.setViewport(0, 0, canvasW, canvasH);
    r.autoClear = clear;
  }

  dispose() {
    this.scenePass.dispose?.();
    this.pipeline.dispose();
  }
}
