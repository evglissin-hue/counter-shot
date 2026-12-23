// Ivy on the castles (ivyGrowth.ts says where), one instanced mesh of painted
// squares that ride on the stones. Fire scorches it brown; snow lies in it.

import * as THREE from "three/webgpu";
import { Fn, attribute, cameraViewMatrix, color, float, mix, normalize, positionGeometry, sin, smoothstep, step, texture, transformDirection, varying, vec2, vec3 } from "three/tsl";
import type { CastleLayout } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { growIvy, type IvyPiece } from "./ivyGrowth";
import { leafTexture } from "./plantMaterial";
import { Riders } from "./riders";
import { qrot, type N } from "./tslUtils";
import { WEATHER } from "./weather";
import { WIND_MAX, type WindField } from "./windField";

export class Ivy {
  readonly mesh: THREE.Mesh;
  readonly riders: Riders<IvyPiece>;

  constructor(layout: CastleLayout, wind: WindField, time: N) {
    this.riders = new Riders(layout, growIvy(layout), (p) => p.tone);
    const list = this.riders.list, n = Math.max(1, list.length);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const size = new Float32Array(n * 4), uv = new Float32Array(n * 4);
    list.forEach((p, i) => {
      size.set([p.w, p.h, p.clump, 0], i * 4);
      uv.set(p.uv, i * 4);
    });
    g.setAttribute("iCard", new THREE.InstancedBufferAttribute(size, 4));
    g.setAttribute("iUv", new THREE.InstancedBufferAttribute(uv, 4));
    this.riders.attach(g);
    this.mesh = new THREE.Mesh(g, this.material(wind, time));
    this.mesh.name = "ivy";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.visible = list.length > 0;
  }

  private material(wind: WindField, time: N): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "ivy";
    m.side = THREE.DoubleSide;
    m.metalness = 0;
    m.roughness = 0.8;
    const at: N = attribute("iPosShade", "vec4"), q: N = attribute("iQuat", "vec4"), card: N = attribute("iCard", "vec4"), box: N = attribute("iUv", "vec4");
    const p: N = positionGeometry;
    // The clumps nod in the wind; what clings to the stone does not.
    const blow: N = wind.at(vec2(at.x, at.z)).length().div(WIND_MAX).min(1.2);
    const nod: N = sin(time.mul(3.4).add(at.x.mul(2.3)).add(at.y.mul(1.7)).add(at.z.mul(2.9))).mul(blow.mul(0.09).add(0.01)).mul(card.z);
    const local: N = vec3(p.x.mul(card.x), p.y.mul(card.y), p.y.add(0.5).mul(nod));
    m.positionNode = qrot(q, local).add(at.xyz);
    // Each clump is lit as a round heap, and all of it leans to the sky a little.
    const swell: N = vec3(p.x.mul(1.5), p.y.mul(1.3).add(0.25), 1.0);
    const n: N = mix(vec3(0, 0.22, 1) as N, swell, card.z);
    const vN: N = varying(qrot(q, n), "vIvyN");
    m.normalNode = transformDirection(normalize(vN) as N, cameraViewMatrix);
    const vUv: N = varying(mix(box.xy, box.zw, p.xy.add(0.5)), "vIvyUv");
    const vTone: N = varying(vec2(at.w, card.z), "vIvyTone");
    const wear: N = varying(attribute("iWear", "vec4"), "vWear");
    const stroke: N = texture(leafTexture(), vUv);
    m.maskNode = stroke.a.greaterThan(0.5);
    m.colorNode = Fn(() => {
      const k: N = vTone.x.add(stroke.r.sub(0.5).mul(0.95)).add(stroke.g.sub(0.5).mul(0.2)).toVar();
      const c: N = mix(color(0x1f3a1c), color(0x476b2a), smoothstep(0.12, 0.58, k)).toVar();
      c.assign(mix(c, color(0x8fa548), smoothstep(0.62, 1.05, k)));
      c.mulAssign(stroke.r.mul(0.5).add(0.75));
      c.mulAssign(WEATHER.leaf);
      // Scorched where the stone is.
      const burnt: N = smoothstep(0.12, 0.6, wear.y);
      c.assign(mix(c, color(0x2a1c12).mul(stroke.r.add(0.4)), burnt.mul(0.9)));
      return mix(c, vec3(0.6, 0.56, 0.46), wear.w.mul(0.35).mul(float(1).sub(step(0.99, burnt))));
    })();
    m.emissiveNode = (m.colorNode as N).mul(WEATHER.air).mul(0.07);
    applyCloudShadow(m);
    return m;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
