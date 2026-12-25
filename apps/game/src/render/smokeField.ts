// The smoke over the field, drawn (3.7, part B): the simulation's own cells as
// a body of air you look into. One box round all there is of it; every pixel
// that sees the box walks its line of sight through the cells, taking in light
// and losing sight as it goes, as far as whatever solid thing stands there.
//
// What it hides is the rules' business (SMOKE.blind): the cells, the height it
// lies to and the curve of what counts are theirs, and every tier of quality
// walks the same cells, only in finer steps (docs/phase-3.md rule 8). The
// billows, the light and the drift are for the eye: on the whole they add up
// to nothing.
//
// Lit like the dust: by the light of the hour, brighter against the sun,
// darker deep down, warm where something burns, and white for a moment when a
// gun goes off in it.

import * as THREE from "three/webgpu";
import {
  Break,
  Fn,
  If,
  Loop,
  cameraFar,
  cameraNear,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  dot,
  exp,
  float,
  fract,
  int,
  max,
  min,
  mix,
  mrt,
  normalize,
  output,
  perspectiveDepthToViewZ,
  positionWorld,
  pow,
  screenCoordinate,
  select,
  smoothstep,
  texture3D,
  uniform,
  vec2,
  vec3,
  vec4,
  viewportDepthTexture,
} from "three/tsl";
import { SMOKE, SMOKE_GRID } from "@keepfall/content";
import type { FlashLight } from "./bursts";
import type { FireLamp } from "./fire";
import { PUFF_NOISE, puffNoise } from "./puffNoise";
import { GROUND_LOW, GROUND_SPAN, SMOKE_K, smokeBytes, smokeCell, smokeCounts, smokeSun, smokeTexture, smokeThere } from "./smokeCells";
import { SmokeCells } from "./smokeLogic";
import type { Sky } from "./sky";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

const G = SMOKE_GRID;
/** Metres after which its billows come round again. */
const ROUND = 19;
/** Steps along a line of sight, by tier (the same air in finer steps). */
export const SMOKE_STEPS = { low: 14, medium: 20, high: 30, ultra: 40 } as const;

/** Powder smoke and wet straw; the dust of a fallen tower (SMOKE.dusk of the way to soot); soot. */
const PALE = [0.78, 0.775, 0.75], DUST = [0.56, 0.47, 0.36], SOOT = [0.06, 0.053, 0.048];
const EMBER = [1.0, 0.42, 0.13];

export class SmokeField {
  readonly mesh: THREE.Mesh;
  readonly cells = new SmokeCells();
  private lo = uniform(new THREE.Vector3());
  private hi = uniform(new THREE.Vector3());
  /** How far the wind has carried its billows (m), and how far they have risen. */
  private drift = uniform(new THREE.Vector3());
  private steps = uniform(SMOKE_STEPS.high, "int");
  private glowAt = -1;
  private lamps: ReadonlyArray<FireLamp> = [];
  private lumps: THREE.Data3DTexture;

  constructor(sky: Sky, flash: FlashLight) {
    const lumps = new THREE.Data3DTexture(puffNoise(), PUFF_NOISE, PUFF_NOISE, PUFF_NOISE);
    lumps.name = "puff-noise";
    lumps.format = THREE.RedFormat;
    lumps.type = THREE.UnsignedByteType;
    lumps.minFilter = lumps.magFilter = THREE.LinearFilter;
    lumps.wrapS = lumps.wrapT = lumps.wrapR = THREE.RepeatWrapping;
    lumps.unpackAlignment = 1;
    lumps.needsUpdate = true;
    this.lumps = lumps;

    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "smoke-field";
    m.transparent = true;
    m.depthWrite = false;
    m.depthTest = false; // what stands in it is read from the depth of the scene, pixel by pixel
    m.side = THREE.BackSide; // so it is drawn from inside as well
    m.fog = false;
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    const pale = vec3(PALE[0], PALE[1], PALE[2]), stone = vec3(DUST[0], DUST[1], DUST[2]), soot = vec3(SOOT[0], SOOT[1], SOOT[2]), ember = vec3(EMBER[0], EMBER[1], EMBER[2]);
    const [low, top] = SMOKE.top;
    const billow = (p: N): N => texture3D(lumps, p.sub(this.drift as N).div(ROUND), float(0)).r;
    const over = (cell: N, y: N): N => y.sub(cell.a.mul(GROUND_SPAN).add(GROUND_LOW));
    /**
     * What there is of the smoke at a point, for the cell read there, the height over the ground and its billow (0 to 1):
     * thin smoke is broken up into rags, thick smoke only heaped, and what the billows leave out is made up in the rest
     * (puffNoise.ts), so that on the whole it is as thick as the rules have it.
     */
    const dense = (cell: N, h: N, n: N): N => {
      const c: N = min(cell.r.mul(0.75).add(0.55), 1.3);
      const heap: N = clamp(n.sub(float(1).sub(c)).div(c), 0.0, 1.0).div(max(c.sub(1.0).mul(0.7).add(0.461), 0.15));
      const aloft: N = float(1).sub(smoothstep(low, top, h.sub(n.sub(0.46).mul(6.5))));
      return smokeCounts(cell).mul(aloft).mul(heap);
    };
    const walk = Fn(() => {
      const ro: N = vec3(cameraPosition).toVar();
      const rd: N = normalize(positionWorld.sub(cameraPosition)).toVar();
      // Into the box and out of it again.
      const safe: N = select(rd.abs().lessThan(vec3(1e-5)), vec3(1e-5), rd);
      const a: N = (this.lo as N).sub(ro).div(safe), b: N = (this.hi as N).sub(ro).div(safe);
      const near: N = min(a, b), far: N = max(a, b);
      const t: N = max(max(near.x, near.y), max(near.z, 0.05)).toVar();
      // As far as whatever stands there.
      const view: N = cameraViewMatrix.mul(vec4(rd, 0.0)).z;
      const solid: N = perspectiveDepthToViewZ(viewportDepthTexture(), cameraNear, cameraFar).div(min(view, -1e-4));
      const end: N = min(min(far.x, min(far.y, far.z)), solid).toVar();
      const light: N = vec3(0).toVar(), left: N = float(1).toVar(), along: N = float(0).toVar();
      const sun: N = sky.sunDir as N;
      const toward: N = pow(max(dot(rd, sun), 0.0), 5.0).mul(0.75).add(1.0);
      const n0: N = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
      const step: N = float(1.4).toVar();
      t.addAssign(step.mul(n0));
      Loop({ start: int(0), end: this.steps as N, type: "int", condition: "<" }, ({ i }: { i: N }) => {
        If(t.greaterThanEqual(end).or(left.lessThan(0.015)), () => {
          Break();
        });
        const p: N = ro.add(rd.mul(t)).toVar();
        const cell: N = smokeCell(p.xz).toVar();
        const h: N = over(cell, p.y).toVar();
        // The rest of the way in the steps that are left, or finer where there is smoke to see and longer where there is none.
        step.assign(max(end.sub(t).div(float((this.steps as N).sub(i))), select(cell.r.greaterThan(0.008), 1.2, 3.2)));
        If(cell.r.greaterThan(0.008), () => {
          const n: N = billow(p).toVar();
          const d: N = dense(cell, h, n).mul(SMOKE_K).toVar();
          If(d.greaterThan(0.0005), () => {
            // How much stands between here and the sun: the billow next to it, and the bank beyond.
            const s1: N = p.add(sun.mul(2.0)), s2: N = p.add(sun.mul(7.0));
            const c2: N = smokeCell(s2.xz);
            const bank: N = smokeCounts(c2).mul(float(1).sub(smoothstep(low, top, over(c2, s2.y)))).mul(SMOKE_K);
            const od: N = dense(cell, h.add(sun.y.mul(2.0)), billow(s1)).mul(SMOKE_K).mul(2.6).add(bank.mul(3.4));
            const shade: N = exp(od.negate()).mul(0.78).add(exp(od.mul(-0.22)).mul(0.22));
            const deep: N = clamp(h.div(top), 0.0, 1.0);
            const body: N = mix(mix(pale, stone, smoothstep(0.0, SMOKE.dusk, cell.g)), soot, smoothstep(SMOKE.dusk, 1.0, cell.g));
            const hour: N = (WEATHER.air as N).mul(mix(float(0.26), float(0.46), deep).mul(mix(float(0.6), float(1.15), n)).add(shade.mul(toward).mul(0.92)));
            const fire: N = ember.mul(cell.b.mul(cell.b).mul(2.6)).add(vec3(1.0, 0.66, 0.36).mul(flash.at(p)).mul(0.9));
            const c: N = body.mul(hour).add(body.mul(0.7).add(0.22).mul(fire));
            const take: N = float(1).sub(exp(d.mul(step).negate()));
            light.addAssign(c.mul(take).mul(left));
            along.addAssign(t.mul(take).mul(left));
            left.mulAssign(float(1).sub(take));
          });
        });
        t.addAssign(step);
      });
      const there: N = float(1).sub(left).toVar();
      // The air between it and you.
      const air = sky.airTo(rd, along.div(max(there, 0.001)));
      return vec4(mix(light, air.color.mul(there), air.amount), there);
    })();
    m.colorNode = walk;
    // (For the pass's normal target at High and up: it faces you, as much as it is there.)
    (m as THREE.Material & { mrtNode: N }).mrtNode = mrt({ output, normal: vec4(vec3(0.5, 0.5, 1.0).mul((output as N).a), (output as N).a) });
    this.mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
    this.mesh.name = "smoke-field";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.visible = false;
  }

  setTier(tier: keyof typeof SMOKE_STEPS) {
    this.steps.value = SMOKE_STEPS[tier];
  }

  /** Towards the sun, for the shade it throws. */
  setSun(d: THREE.Vector3) {
    (smokeSun.value as THREE.Vector3).copy(d);
  }

  /** What burns, for the light in it. */
  setLamps(lamps: ReadonlyArray<FireLamp>) {
    this.lamps = lamps;
  }

  /** Once per rendered frame. `wind` in m/s at the ground. */
  update(dt: number, now: number, windX: number, windZ: number, ground: (x: number, z: number) => number) {
    const C = this.cells, d = this.drift.value;
    d.x += windX * SMOKE.drift * dt;
    d.z += windZ * SMOKE.drift * dt;
    d.y += 0.55 * dt;
    // (Its billows come round again: a whole round of drift is none.)
    d.set(d.x % ROUND, d.y % ROUND, d.z % ROUND);
    const moved = C.update(dt);
    this.mesh.visible = C.seen;
    smokeThere.value = C.seen ? 1 : 0;
    if (!C.seen) return;
    const glow = Math.abs(now - this.glowAt) > 0.12;
    if (!moved && !glow) return;
    if (glow) this.glowAt = now;
    const B = C.box, a = smokeBytes;
    let min = Infinity, max = -Infinity;
    for (let j = 0, k = 0; j < G.nz; j++)
      for (let i = 0; i < G.nx; i++, k++) {
        const o = k * 4, x = G.x0 + (i + 0.5) * G.cell, z = G.z0 + (j + 0.5) * G.cell;
        a[o] = C.now[k * 2];
        // (Outside the box nothing is read but the cells along its edge, which hold none.)
        if (x < B.x0 - G.cell || x > B.x1 + G.cell || z < B.z0 - G.cell || z > B.z1 + G.cell) continue;
        const y = ground(x, z);
        if (y < min) min = y;
        if (y > max) max = y;
        a[o + 1] = C.now[k * 2 + 1];
        if (glow) {
          let g = 0;
          for (const l of this.lamps) {
            const dx = l[0] - x, dz = l[2] - z, dy = l[1] - y - 3;
            g += l[3] / (1 + (dx * dx + dz * dz + dy * dy * 0.5) * 0.035);
          }
          a[o + 2] = Math.min(255, g * 90);
        }
        a[o + 3] = Math.max(0, Math.min(255, ((y - GROUND_LOW) / GROUND_SPAN) * 255));
      }
    smokeTexture.needsUpdate = true;
    const lo = this.lo.value.set(B.x0, min - 0.5, B.z0), hi = this.hi.value.set(B.x1, max + SMOKE.top[1] + 2.4, B.z1);
    this.mesh.position.set((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2);
    this.mesh.scale.set(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z);
    this.mesh.updateMatrixWorld();
  }

  clear() {
    this.cells.clear();
    smokeBytes.fill(0);
    smokeTexture.needsUpdate = true;
    smokeThere.value = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.lumps.dispose();
  }
}
