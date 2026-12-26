// The sheep as drawn: one low shape (a woolly barrel, a dark face, four thin
// legs), instanced over the herd. Heads go down to graze and legs run in the
// vertex stage; the CPU writes each sheep's place once a frame (herd.ts says
// where). They are small, pale and slow, so they read as sheep from the guns
// and as nothing else.

import * as THREE from "three/webgpu";
import { attribute, cos, float, mix, normalLocal, positionWorld, sin, smoothstep, texture, transformNormalToView, varying, vec2, vec3 } from "three/tsl";
import { applyCloudShadow } from "./clouds";
import { Herd, type SheepPose } from "./herd";
import type { N } from "./tslUtils";

/** A little over life size, so that a sheep is a sheep at a hundred metres. */
const SIZE = 1.18;

/** What each point of the shape belongs to. */
const WOOL = 0, HEAD = 1, LEG = 2;

/** One sheep looking along +z, its feet at y = 0. aPart: what a point belongs to, and for a leg which one steps with it. */
function shape(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], idx: number[] = [];
  /** Rings along z: middle height, half width, half height; lumpy where it is wool. */
  const loft = (rings: Array<[number, number, number, number]>, sides: number, kind: number, lump: number) => {
    const base = pos.length / 3;
    rings.forEach(([z, y, w, h], r) => {
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2 + (r % 2) * (Math.PI / sides), g = 1 + lump * Math.sin(k * 2.7 + r * 1.9);
        const c = Math.cos(a), s = Math.sin(a), ends = r === 0 ? -0.9 : r === rings.length - 1 ? 0.9 : ((r / (rings.length - 1)) * 2 - 1) * 0.5;
        const l = Math.hypot(c, s, ends);
        pos.push(c * w * g, y + s * h * g, z);
        nor.push(c / l, s / l, ends / l);
        part.push(kind, 0);
      }
    });
    for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < sides; k++) {
      const a = base + r * sides + k, b = base + r * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
      idx.push(a, b, c, b, d, c);
    }
    for (const [r, flip] of [[0, true], [rings.length - 1, false]] as const) for (let k = 1; k < sides - 1; k++) {
      const o = base + r * sides;
      if (flip) idx.push(o, o + k + 1, o + k);
      else idx.push(o, o + k, o + k + 1);
    }
  };
  loft([[-0.58, 0.62, 0.1, 0.12], [-0.5, 0.63, 0.24, 0.24], [-0.2, 0.62, 0.32, 0.29], [0.16, 0.63, 0.31, 0.29], [0.42, 0.68, 0.23, 0.23], [0.54, 0.74, 0.13, 0.14]], 8, WOOL, 0.07);
  loft([[0.46, 0.8, 0.1, 0.12], [0.6, 0.85, 0.095, 0.105], [0.78, 0.8, 0.055, 0.06]], 6, HEAD, 0);
  // Ears.
  for (const s of [-1, 1]) {
    const o = pos.length / 3;
    for (const p of [[s * 0.07, 0.9, 0.56], [s * 0.2, 0.87, 0.53], [s * 0.08, 0.85, 0.58]]) {
      pos.push(p[0], p[1], p[2]);
      nor.push(0, 0.8, 0.6);
      part.push(HEAD, 0);
    }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 1);
  }
  for (const [x, z, turn] of [[-0.15, 0.34, 0], [0.15, 0.34, Math.PI], [-0.16, -0.36, Math.PI], [0.16, -0.36, 0]] as const) {
    const o = pos.length / 3;
    for (const [y, r] of [[0.46, 0.055], [0, 0.034]] as const) for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      pos.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r);
      nor.push(Math.cos(a), 0, Math.sin(a));
      part.push(LEG, turn);
    }
    for (let k = 0; k < 3; k++) idx.push(o + k, o + ((k + 1) % 3), o + 3 + k, o + ((k + 1) % 3), o + 3 + ((k + 1) % 3), o + 3 + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 2));
  g.setIndex(idx);
  return g;
}

export class SheepView {
  readonly mesh: THREE.Mesh;
  readonly herd = new Herd();
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly act: THREE.InstancedBufferAttribute;
  private readonly pose: SheepPose = { x: 0, y: 0, z: 0, yaw: 0, graze: 0, run: 0, gait: 0 };

  constructor(noise: THREE.Texture) {
    const n = this.herd.sheep.length, base = shape(), g = new THREE.InstancedBufferGeometry();
    for (const k of ["position", "normal", "aPart"]) g.setAttribute(k, base.getAttribute(k));
    g.setIndex(base.getIndex());
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.act = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.at.setUsage(THREE.DynamicDrawUsage);
    this.act.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aAt", this.at);
    g.setAttribute("aAct", this.act);
    g.instanceCount = n;
    this.mesh = new THREE.Mesh(g, sheepMaterial(noise));
    this.mesh.name = "sheep";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.update(0);
  }

  /** Once a frame: every sheep where the clock has it. */
  update(now: number) {
    const A = this.at.array as Float32Array, B = this.act.array as Float32Array, p = this.pose;
    for (let i = 0; i < this.herd.sheep.length; i++) {
      this.herd.pose(i, now, p);
      const own = this.herd.sheep[i].own;
      A.set([p.x, p.y, p.z, p.yaw], i * 4);
      // Its last number is its size, and below nothing for the black one of the flock.
      B.set([p.graze, p.run, p.gait, (0.88 + own * 0.22) * (i % 11 === 4 ? -1 : 1)], i * 4);
    }
    this.at.needsUpdate = true;
    this.act.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

function sheepMaterial(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = "sheep";
  mat.metalness = 0;
  mat.roughness = 1;
  const at: N = attribute("aAt", "vec4"), act: N = attribute("aAct", "vec4"), part: N = attribute("aPart", "vec2"), lp: N = attribute("position", "vec3");
  const isHead: N = part.x.sub(HEAD).abs().lessThan(0.5), isLeg: N = part.x.greaterThan(1.5);
  // The head goes down about the shoulder, its nose to the grass; the legs swing from the hip, the hind pair against the fore.
  const down: N = act.x.mul(1.05), c: N = cos(down), s: N = sin(down), hy: N = lp.y.sub(0.7), hz: N = lp.z.sub(0.4);
  const head: N = vec3(lp.x, hy.mul(c).sub(hz.mul(s)).add(0.7), hz.mul(c).add(hy.mul(s)).add(0.4));
  const swing: N = sin(act.z.add(part.y)).mul(act.y).mul(0.42).mul(float(0.46).sub(lp.y));
  const leg: N = lp.add(vec3(0, 0, swing));
  const bent: N = isHead.select(head, isLeg.select(leg, lp));
  // Running it bounds, nose down and tail up by turns.
  const beat: N = sin(act.z);
  const y: N = bent.y.add(beat.abs().mul(act.y).mul(0.13)).add(bent.z.mul(sin(act.z.add(0.7))).mul(act.y).mul(0.12));
  const cy: N = cos(at.w), sy: N = sin(at.w), size: N = act.w.abs().mul(SIZE);
  const turn = (v: N): N => vec3(v.x.mul(cy).add(v.z.mul(sy)), v.y, v.z.mul(cy).sub(v.x.mul(sy)));
  mat.positionNode = turn(vec3(bent.x, y, bent.z)).mul(size).add(at.xyz);
  mat.normalNode = varying(transformNormalToView(turn(normalLocal)), "vSheepN").normalize();
  const vPart: N = varying(part.x, "vSheepPart"), vBlack: N = varying(act.w.lessThan(0).select(1, 0), "vSheepBlack"), vLow: N = varying(lp.y, "vSheepLow");
  const curl: N = texture(noise, vec2(positionWorld.x.add(positionWorld.y), positionWorld.z.sub(positionWorld.y)).div(1.3)).g;
  const wool: N = mix(vec3(0.72, 0.65, 0.52), vec3(0.075, 0.066, 0.06), vBlack).mul(curl.mul(0.5).add(0.72)).mul(smoothstep(0.3, 0.75, vLow).mul(0.4).add(0.6));
  mat.colorNode = mix(wool, vec3(0.05, 0.043, 0.038), smoothstep(0.4, 0.6, vPart));
  applyCloudShadow(mat);
  return mat;
}
