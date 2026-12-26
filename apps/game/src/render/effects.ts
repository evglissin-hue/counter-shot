// The aim help (render only): the predicted flight as dots that keep clear of
// one another in your eye, and the ghost trail of the shot before. Pooled: no
// allocations after construction. (What a blow throws up is blows.ts.)

import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  cameraProjectionMatrix,
  cameraWorldMatrix,
  clamp,
  color,
  float,
  fract,
  max,
  min,
  mix,
  positionGeometry,
  smoothstep,
  uniform,
  varying,
  vec4,
} from "three/tsl";
import type { StyleName, StylePreset } from "./styles";
import type { N } from "./tslUtils";
import { layDots, type Eye } from "./flightDots";

const MAX_ARC = 512;
const MAX_TRAIL = 768;
/** The half height of the guns' widest sight (55 degrees), as a tangent: the aim help's dots keep the size on screen they have there. */
const TAN_WIDE = Math.tan((55 / 2) * (Math.PI / 180));
/** An aim dot's size on screen, as an angle at the widest sight (radians), and how many of its own widths part two dots. */
const ARC_DOT = 0.008, ARC_GAP = 2.1;

export class Effects {
  readonly root = new THREE.Group();
  private time: N;

  private arc: THREE.Mesh;
  private arcArr = new Float32Array(MAX_ARC * 4);
  private arcAttr: THREE.InstancedBufferAttribute;
  private arcLen = uniform(1);
  private trail: THREE.Mesh;
  private trailArr = new Float32Array(MAX_TRAIL * 4);
  private trailAttr: THREE.InstancedBufferAttribute;
  private trailLen = uniform(1);

  private mats = new Map<StyleName, { arc: THREE.Material; trail: THREE.Material }>();

  constructor(time: N) {
    this.time = time;
    this.root.name = "effects";
    const quad = new THREE.PlaneGeometry(1, 1);

    // Aim arc and ghost trail: instanced dots.
    const dotGeo = (arr: Float32Array) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(quad.index);
      g.setAttribute("position", quad.attributes.position);
      const a = new THREE.InstancedBufferAttribute(arr, 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("iDot", a);
      g.instanceCount = 0;
      return { g, a };
    };
    const ad = dotGeo(this.arcArr);
    this.arcAttr = ad.a;
    this.arc = new THREE.Mesh(ad.g);
    this.arc.name = "aim-arc";
    this.arc.frustumCulled = false;
    this.arc.renderOrder = 20;
    this.arc.visible = false;
    const td = dotGeo(this.trailArr);
    this.trailAttr = td.a;
    this.trail = new THREE.Mesh(td.g);
    this.trail.name = "ghost-trail";
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 8; // before the smoke: the end of it is hidden as the ground is
    this.trail.visible = false;

    this.root.add(this.trail, this.arc);
  }

  // --- materials ------------------------------------------------------------

  private dotMaterial(style: StylePreset, trail: boolean): THREE.Material {
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = `${style.name}-${trail ? "trail" : "arc"}`;
    m.transparent = true;
    m.depthWrite = false;
    m.fog = false;
    const d: N = attribute("iDot", "vec4");
    const centre: N = d.xyz;
    const dist: N = centre.sub(cameraPosition).length();
    // A dot keeps about the same size on screen however far along the flight it is. The floor is small: the first
    // dots are a few metres off the muzzle, and a larger one (14 cm) swelled them into a string of beads up the sight.
    const base = trail ? 0.0032 : ARC_DOT;
    // Zoomed in, a dot shrinks with the view, so it keeps its size on screen: at a fixed angle the full zoom swelled
    // it to some 24 px, wider than a man at the far castle, and an aiming mark must never hide a man or the target.
    const tanHalf: N = float(1).div((cameraProjectionMatrix as N).element(1).y);
    const zoomK: N = min(float(1), tanHalf.div(TAN_WIDE));
    const size: N = clamp(dist.mul(base), trail ? 0.015 : 0.035, trail ? 0.8 : 1.6).mul(zoomK);
    const right: N = (cameraWorldMatrix as N).element(0).xyz;
    const up: N = (cameraWorldMatrix as N).element(1).xyz;
    const qp: N = positionGeometry.xy;
    m.positionNode = centre.add(right.mul(qp.x.mul(size))).add(up.mul(qp.y.mul(size)));
    const vuv: N = varying(qp.mul(2.0), "vDotUV");
    const vs: N = varying(d.w, "vDotS");
    const len: N = trail ? this.trailLen : this.arcLen;
    const r: N = vuv.length();
    if (trail) {
      m.colorNode = vec4(color(style.ghost), 1.0);
      m.opacityNode = float(1).sub(smoothstep(0.55, 1.0, r)).mul(0.32).mul(smoothstep(0.0, 6.0, vs));
    } else {
      const pulse: N = smoothstep(0.55, 1.0, fract(vs.div(7.0).sub(this.time.mul(1.1))));
      const core: N = color(style.aim).mul(float(1.1).add(pulse.mul(0.5)));
      m.colorNode = Fn(() => {
        const ring = smoothstep(0.45, 0.6, r);
        return vec4(mix(core, color(style.aimEdge), ring), 1.0);
      })();
      const endFade: N = float(1).sub(smoothstep(0.75, 1.0, vs.div(max(len, 0.001))));
      m.opacityNode = float(1).sub(smoothstep(0.88, 1.0, r)).mul(endFade).mul(smoothstep(0.0, 3.0, vs).mul(0.6).add(0.4));
    }
    return m;
  }

  setStyle(style: StylePreset) {
    let s = this.mats.get(style.name);
    if (!s) {
      s = {
        arc: this.dotMaterial(style, false),
        trail: this.dotMaterial(style, true),
      };
      this.mats.set(style.name, s);
    }
    this.arc.material = s.arc;
    this.trail.material = s.trail;
  }

  // --- API --------------------------------------------------------------------

  private fillDots(points: Float32Array | null, arr: Float32Array, attr: THREE.InstancedBufferAttribute, mesh: THREE.Mesh, max: number, spacing: number, lenU: N) {
    const g = mesh.geometry as THREE.InstancedBufferGeometry;
    if (!points || points.length < 6) {
      g.instanceCount = 0;
      mesh.visible = false;
      return;
    }
    const np = Math.floor(points.length / 3);
    let total = 0;
    for (let i = 1; i < np; i++) {
      const dx = points[i * 3] - points[i * 3 - 3];
      const dy = points[i * 3 + 1] - points[i * 3 - 2];
      const dz = points[i * 3 + 2] - points[i * 3 - 1];
      total += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    const step = Math.max(spacing, total / (max - 1));
    let n = 0;
    let acc = 0;
    let nextAt = 0;
    for (let i = 1; i < np && n < max; i++) {
      const ax = points[i * 3 - 3], ay = points[i * 3 - 2], az = points[i * 3 - 1];
      const bx = points[i * 3], by = points[i * 3 + 1], bz = points[i * 3 + 2];
      const seg = Math.hypot(bx - ax, by - ay, bz - az);
      while (nextAt <= acc + seg && n < max) {
        const f = seg > 0 ? (nextAt - acc) / seg : 0;
        const o = n * 4;
        arr[o] = ax + (bx - ax) * f;
        arr[o + 1] = ay + (by - ay) * f;
        arr[o + 2] = az + (bz - az) * f;
        arr[o + 3] = nextAt;
        n++;
        nextAt += step;
      }
      acc += seg;
    }
    lenU.value = total;
    g.instanceCount = n;
    mesh.visible = n > 0;
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, n * 4);
    attr.needsUpdate = true;
  }

  /** The aim's flight, seen from `eye` through a view of `fov` degrees: its dots keep clear of one another on screen. */
  setAimArc(points: Float32Array | null, eye: Eye, fov: number) {
    const g = this.arc.geometry as THREE.InstancedBufferGeometry;
    if (!points || points.length < 6) {
      g.instanceCount = 0;
      this.arc.visible = false;
      return;
    }
    const zoom = Math.min(1, Math.tan((fov / 2) * (Math.PI / 180)) / TAN_WIDE);
    const { n, length } = layDots(points, eye, 0.9, ARC_DOT * ARC_GAP * zoom, this.arcArr, MAX_ARC);
    this.arcLen.value = length;
    g.instanceCount = n;
    this.arc.visible = n > 0;
    this.arcAttr.clearUpdateRanges();
    this.arcAttr.addUpdateRange(0, n * 4);
    this.arcAttr.needsUpdate = true;
  }

  setGhostTrail(points: Float32Array | null) {
    this.fillDots(points, this.trailArr, this.trailAttr, this.trail, MAX_TRAIL, 0.55, this.trailLen);
  }

  dispose() {
    this.arc.geometry.dispose();
    this.trail.geometry.dispose();
    for (const s of this.mats.values()) for (const m of Object.values(s)) m.dispose();
  }
}

