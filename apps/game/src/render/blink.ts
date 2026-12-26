// A hit that reads at 150 m (look round L1.7): the star of the blow, there and
// gone in a tenth of a second, before the dust. A camera-facing quad per slot
// of a ring, sized in the shader from the distance to the camera that is
// drawing (so it shows in the impact cam's inset too): it springs open, its
// heart goes out first and its spikes last. In the colour of what was struck,
// or white hot where powder goes off. One draw, no allocation after
// construction.

import * as THREE from "three/webgpu";
import {
  cameraPosition,
  cameraWorldMatrix,
  clamp,
  cos,
  float,
  instanceIndex,
  mix,
  normalize,
  positionGeometry,
  select,
  sin,
  smoothstep,
  uniformArray,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { fireColour, strokeAt } from "./billow";
import { STROKES } from "./strokeSheet";
import { noAoNormal, type N } from "./tslUtils";

export const BLINK_SLOTS = 24;
/** Seconds a star lasts. */
export const BLINK_LIFE = 0.15;
/** Half its breadth is this share of the distance, between these two sizes (m), times the blow's size. */
const SIZE_PER_M = 0.03;
const SIZE_MIN = 1.5;
const SIZE_MAX = 5.2;

export class Blink {
  readonly mesh: THREE.Mesh;
  private a: THREE.Vector4[] = [];
  private b: THREE.Vector4[] = [];
  private c: THREE.Vector4[] = [];
  private next = 0;
  private until = -1;
  private primed = false;

  constructor(time: N) {
    for (let i = 0; i < BLINK_SLOTS; i++) {
      this.a.push(new THREE.Vector4(0, -100, 0, -1000));
      this.b.push(new THREE.Vector4(1, 1, 0, 0));
      this.c.push(new THREE.Vector4(1, 1, 1, 0));
    }
    const uA: N = uniformArray(this.a, "vec4");
    const uB: N = uniformArray(this.b, "vec4");
    const uC: N = uniformArray(this.c, "vec4");
    const quad = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    geo.instanceCount = BLINK_SLOTS;

    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "blink";
    m.transparent = true;
    m.depthWrite = false;
    noAoNormal(m);
    m.fog = false;
    // A: where, when. B: size, how long, its turn, which star. C: colour, how hot (0: it is the light of the blow itself, no fire).
    const A: N = uA.element(instanceIndex), B: N = uB.element(instanceIndex), C: N = uC.element(instanceIndex);
    const t: N = time.sub(A.w);
    const u: N = clamp(t.div(B.y), 0.0, 1.0);
    const alive: N = t.greaterThanEqual(0.0).and(t.lessThan(B.y));
    const dist: N = A.xyz.sub(cameraPosition).length();
    const grow: N = mix(0.5, 1.0, float(1).sub(float(1).sub(u).pow(3.0)));
    const size: N = clamp(dist.mul(SIZE_PER_M), SIZE_MIN, SIZE_MAX).mul(B.x).mul(grow);
    const s: N = select(alive, size, float(0.0));
    const right: N = (cameraWorldMatrix as N).element(0).xyz;
    const up: N = (cameraWorldMatrix as N).element(1).xyz;
    // A little towards the camera, so a hit on a wall is not half sunk into it.
    const centre: N = A.xyz.add(normalize(cameraPosition.sub(A.xyz)).mul(s.mul(0.45)));
    const qp: N = positionGeometry.xy.mul(2), co: N = cos(B.z), si: N = sin(B.z);
    m.positionNode = centre.add(right.mul(qp.x.mul(co).sub(qp.y.mul(si)).mul(s))).add(up.mul(qp.x.mul(si).add(qp.y.mul(co)).mul(s)));
    const uv: N = varying(qp, "vBlinkUV"), vU: N = varying(u, "vBlinkU"), colour: N = varying(C, "vBlinkC");
    const cell: N = varying(vec3(B.w.mul(2).add(STROKES.star.col), STROKES.star.row, 2), "vBlinkCell");
    const st: N = strokeAt(cell, uv.x, uv.y.mul(0.5).add(0.5)), r: N = vec2(uv.x, uv.y).length();
    // Its heart is spent first: what is left of it at the end is the ends of its spikes, flying out.
    const thick: N = st.a.sub(smoothstep(0.6, 0.0, r).mul(smoothstep(0.35, 0.85, vU)).mul(1.2)), cut: N = vU.mul(0.5).add(0.04);
    const heat: N = clamp(st.b.mul(1.2).add(0.12).sub(vU.mul(0.5)), 0, 1);
    // (A little over white in the middle, for the glow to take. Powder's is sharp to its points; one of stone or earth is no more
    // than dust jumping out of it, and thins out to the colour of that dust.)
    const burning: N = smoothstep(0, 0.1, colour.w), cold: N = colour.xyz.mul(vec3(1.0, 0.86, 0.66)).mul(st.b.mul(st.b).mul(1.1).add(0.72)), hot: N = fireColour(heat).mul(heat.mul(heat).mul(colour.w).add(0.6));
    m.colorNode = vec4(mix(cold, hot, burning) as N, 1.0);
    m.opacityNode = smoothstep(cut, cut.add(mix(float(0.55), float(0.16), burning)), thick).mul(float(1).sub(smoothstep(0.8, 1.0, vU)));
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = "blink";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 14;
  }

  /** One star at a blow: its size (1: a round shot's), its colour (linear), how hot (0: no fire), its turn and which of them (`chance`, 0..1). */
  spawn(now: number, x: number, y: number, z: number, size: number, colour: THREE.Color, heat = 0, chance = 0.5, life = BLINK_LIFE) {
    const k = this.next;
    this.next = (k + 1) % BLINK_SLOTS;
    this.a[k].set(x, y, z, now);
    this.b[k].set(size, life, chance * 6.283, (chance * 53) % 1 < 0.5 ? 0 : 1);
    this.c[k].set(colour.r, colour.g, colour.b, heat);
    this.until = Math.max(this.until, now + life);
  }

  /** Once a rendered frame: drawn only while there is one. */
  update(now: number) {
    this.mesh.visible = this.primed || now < this.until;
  }

  prime(on: boolean) {
    this.primed = on;
    this.mesh.visible = on;
  }

  clear() {
    for (const a of this.a) a.set(0, -100, 0, -1000);
    this.until = -1;
  }

  /** Keyframe (S3): empty, and the ring back at its first slot, so the same spawns land in the same slots. */
  reset() {
    this.clear();
    this.next = 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
