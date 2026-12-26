// The farm, the mill, the church and the walls on the hills (farShapes builds
// them), drawn as one mesh, and the thread of smoke over the farm's chimney.
// The mill's sails turn with the page's clock; at night a window or two is
// lit. All of it is far away and keeps quiet: no shadow, no sound, nothing
// that moves faster than a sail. For the eye only.

import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  cos,
  cross,
  dot,
  float,
  normalize,
  positionWorld,
  sign,
  sin,
  smoothstep,
  texture,
  transformNormalToView,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MID_Z } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { AXLE, chimneys, farShapes } from "./farShapes";
import { noAoNormal, type N } from "./tslUtils";
import { WEATHER } from "./weather";
import type { WindField } from "./windField";

/** How fast the sails go round (radians a second): one turn in about eleven seconds. */
const TURN = 0.56;
/** The smoke: how high it rises (m), how wide it is at its foot and at its top, in how many lengths it is drawn. */
const SMOKE = { high: 34, foot: 0.5, top: 5.2, parts: 18 };

export class Landmarks {
  readonly root = new THREE.Group();
  private readonly parts: THREE.Mesh[] = [];

  constructor(noise: THREE.Texture, time: N, wind: WindField) {
    this.root.name = "landmarks";
    this.add("landmarks", builtGeometry(), builtMaterial(noise, time)).receiveShadow = true;
    this.add("farm-smoke", smokeGeometry(), smokeMaterial(noise, time, wind)).frustumCulled = false;
  }

  private add(name: string, geometry: THREE.BufferGeometry, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    this.root.add(mesh);
    this.parts.push(mesh);
    return mesh;
  }

  dispose() {
    for (const m of this.parts) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}

function builtGeometry(): THREE.BufferGeometry {
  const s = farShapes(), g = new THREE.BufferGeometry();
  const c = new THREE.Color(), paint = new Float32Array(s.paint.length);
  for (let i = 0; i < s.paint.length; i += 4) {
    c.setRGB(s.paint[i], s.paint[i + 1], s.paint[i + 2], THREE.SRGBColorSpace);
    paint.set([c.r, c.g, c.b, s.paint[i + 3]], i);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.nor, 3));
  g.setAttribute("aPaint", new THREE.BufferAttribute(paint, 4));
  g.setAttribute("aSpin", new THREE.Float32BufferAttribute(s.spin, 4));
  g.setIndex(s.idx);
  g.computeBoundingSphere();
  return g;
}

function builtMaterial(noise: THREE.Texture, time: N): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = "landmarks";
  mat.metalness = 0;
  mat.roughness = 0.95;
  const p: N = attribute("position", "vec3"), n: N = attribute("normal", "vec3"), spin: N = attribute("aSpin", "vec4");
  // The sails turn about their axle, which looks down the hill on either side of the field.
  const axle: N = vec3(AXLE[0], 0, AXLE[1]).mul(sign(spin.z.sub(MID_Z)));
  const angle: N = time.mul(TURN).mul(spin.w), c: N = cos(angle), s: N = sin(angle);
  const turn = (v: N): N => v.mul(c).add(cross(axle, v).mul(s)).add(axle.mul(dot(axle, v).mul(float(1).sub(c))));
  mat.positionNode = spin.w.greaterThan(0.5).select(spin.xyz.add(turn(p.sub(spin.xyz))), p);
  mat.normalNode = varying(transformNormalToView(spin.w.greaterThan(0.5).select(turn(n), n)), "vFarN");
  const paint: N = varying(attribute("aPaint", "vec4"), "vFarPaint");
  mat.colorNode = Fn(() => {
    const w: N = positionWorld;
    const grain: N = texture(noise, vec2(w.x.add(w.z), w.y.mul(1.7)).div(9)).g.sub(0.5).mul(0.5).add(texture(noise, vec2(w.x.sub(w.z), w.y).div(31)).r.sub(0.5).mul(0.5));
    return paint.xyz.mul(grain.add(1));
  })();
  mat.emissiveNode = vec3(1.0, 0.55, 0.2).mul(paint.w).mul(WEATHER.night).mul(1.5);
  applyCloudShadow(mat, { fire: 0 });
  return mat;
}

/** A strip for each chimney: its foot in `position`, how far up and to which side in `aUp`. */
function smokeGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], up: number[] = [], idx: number[] = [];
  for (const [x, y, z] of chimneys()) {
    const base = pos.length / 3;
    for (let i = 0; i <= SMOKE.parts; i++) for (const side of [-1, 1]) {
      pos.push(x, y, z);
      up.push(i / SMOKE.parts, side);
    }
    for (let i = 0; i < SMOKE.parts; i++) {
      const o = base + i * 2;
      idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aUp", new THREE.Float32BufferAttribute(up, 2));
  g.setIndex(idx);
  return g;
}

function smokeMaterial(noise: THREE.Texture, time: N, wind: WindField): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = "farm-smoke";
  mat.transparent = true;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;
  const foot: N = attribute("position", "vec3"), up: N = attribute("aUp", "vec2"), t: N = up.x;
  const away: N = vec2(cameraPosition.x.sub(foot.x), cameraPosition.z.sub(foot.z)).normalize();
  // It stands up from the chimney, then leans away with the wind and sways as it goes.
  const blown: N = wind.at(foot.xz).mul(t.mul(t).mul(2.1));
  const sway: N = sin(time.mul(0.5).sub(t.mul(7)).add(foot.x)).mul(t).mul(1.3);
  const wide: N = float(SMOKE.foot).add(t.pow(1.4).mul(SMOKE.top - SMOKE.foot)).mul(0.5);
  mat.positionNode = foot.add(vec3(blown.x, t.mul(SMOKE.high), blown.y)).add(vec3(away.y, 0, away.x.negate()).mul(up.y.mul(wide).add(sway)));
  const at: N = varying(up, "vSmokeUp");
  mat.colorNode = Fn(() => {
    // Rolls that climb with it, thinning out towards its top and its edges.
    const roll: N = texture(noise, vec2(at.y.mul(0.09), at.x.mul(0.9).sub(time.mul(0.022)))).r.mul(0.6).add(texture(noise, vec2(at.y.mul(0.2).add(0.4), at.x.mul(2.4).sub(time.mul(0.05)))).g.mul(0.4));
    const body: N = smoothstep(0.36, 0.62, roll.add(float(1).sub(at.y.mul(at.y)).mul(0.22)).sub(at.x.mul(0.16)));
    const a: N = body.mul(float(1).sub(at.y.mul(at.y))).mul(smoothstep(0, 0.04, at.x)).mul(float(1).sub(smoothstep(0.35, 1, at.x))).mul(0.5);
    return vec4(normalize(vec3(0.62, 0.63, 0.66)).mul(0.95).mul(WEATHER.air), a);
  })();
  noAoNormal(mat);
  return mat;
}
