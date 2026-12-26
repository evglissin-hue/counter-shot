// Crows (look round L3.4): small dark birds in one instanced mesh.
// The flocks' behaviour (rest, rise at gunfire, wheel, settle) lives in
// flocks.ts; this file draws them. The flap is in the vertex shader; the CPU
// writes each bird's place and heading once a frame (a few dozen birds). They
// thin out near the aim line and the crosshair (ClearView) and shrink away
// close to the camera, so one never crosses the sight. On the ground they
// stand with folded wings and peck: each point of the shape has two places,
// one in flight and one on foot.

import * as THREE from "three/webgpu";
import { attribute, cameraPosition, cos, float, length, positionGeometry, select, sin, smoothstep, vec3 } from "three/tsl";
import type { ClearView } from "./clearview";
import { Flock, makeFlocks, type FlockSaved } from "./flocks";
import type { N } from "./tslUtils";

/** Wingspan scale: a crow is about a metre across; drawn a little larger so it reads as a speck at 100 m. */
const SPAN = 2.4;

type P3 = readonly [number, number, number];
/** A crow's points: where each is in flight (in wingspans: x to a side, y up, z ahead), and where when the bird stands on the ground (m). Those with an x are on both sides of it. */
const CROW = {
  beak: [[0, 0, 0.35], [0, 0.385, 0.33]],
  crown: [[0, 0.03, 0.25], [0, 0.46, 0.19]],
  nape: [[0, 0.035, 0.16], [0, 0.405, 0.07]],
  throat: [[0, -0.02, 0.23], [0, 0.35, 0.19]],
  cheek: [[0.028, 0.005, 0.23], [0.04, 0.4, 0.17]],
  breast: [[0, -0.04, 0.14], [0, 0.24, 0.15]],
  back: [[0, 0.035, -0.02], [0, 0.33, -0.06]],
  belly: [[0, -0.045, 0.02], [0, 0.13, 0.03]],
  flank: [[0.05, 0, 0.05], [0.09, 0.27, 0.05]],
  tail: [[0.055, 0, -0.36], [0.05, 0.1, -0.35]],
  shoulder: [[0.02, 0.01, 0.16], [0.07, 0.345, 0.1]],
  hip: [[0.02, 0.01, -0.15], [0.085, 0.2, -0.05]],
  wrist: [[0.24, 0, 0.17], [0.09, 0.32, 0.02]],
  elbow: [[0.27, 0, -0.17], [0.08, 0.17, -0.15]],
  tip: [[0.52, 0, -0.08], [0.035, 0.13, -0.39]],
  thigh: [[0, 0, 0], [0.025, 0.15, 0.04]],
  hock: [[0, 0, 0], [0.055, 0.15, 0]],
  foot: [[0, 0, 0], [0.045, -0.01, 0.05]],
} as const satisfies Record<string, readonly [P3, P3]>;
type Point = keyof typeof CROW;
/** Its faces on one side; the other side has the same. */
const FACES: ReadonlyArray<readonly [Point, Point, Point]> = [
  ["beak", "crown", "cheek"], ["beak", "cheek", "throat"], ["crown", "nape", "cheek"], ["throat", "cheek", "breast"], ["cheek", "nape", "flank"], ["cheek", "flank", "breast"],
  ["nape", "back", "flank"], ["back", "tail", "flank"], ["breast", "flank", "belly"], ["belly", "flank", "tail"],
  ["shoulder", "hip", "elbow"], ["shoulder", "elbow", "wrist"], ["wrist", "elbow", "tip"], ["thigh", "hock", "foot"],
];
/** The points that the wing beat lifts, and those that stay put when it bows. */
const WING: readonly Point[] = ["wrist", "elbow", "tip"], LEG: readonly Point[] = ["thigh", "hock", "foot"];

/** One crow: `position` in flight, `aStand` on the ground, `aWing` 1 on its wings and -1 on its legs. */
function crow(): Record<"position" | "aStand" | "aWing", THREE.BufferAttribute> {
  const fly: number[] = [], stand: number[] = [], wing: number[] = [];
  const put = (p: Point, side: number) => {
    const [f, s] = CROW[p];
    fly.push(f[0] * side, f[1], f[2]);
    stand.push(s[0] * side, s[1], s[2]);
    wing.push(WING.includes(p) ? 1 : LEG.includes(p) ? -1 : 0);
  };
  for (const side of [-1, 1]) for (const f of FACES) for (const p of f) put(p, side);
  for (const p of ["back", "belly"] as const) {
    put(p, 1);
    put("tail", -1);
    put("tail", 1);
  }
  return { position: new THREE.Float32BufferAttribute(fly, 3), aStand: new THREE.Float32BufferAttribute(stand, 3), aWing: new THREE.Float32BufferAttribute(wing, 1) };
}

export class Birds {
  readonly root = new THREE.Group();
  readonly flocks: Flock[];
  private mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private mat: THREE.MeshBasicNodeMaterial;
  private aPos: THREE.InstancedBufferAttribute;
  private aDir: THREE.InstancedBufferAttribute;
  private last = -1;
  private total: number;
  private dirty = true;

  constructor(time: N, clear: ClearView | null, flocks: Flock[] = makeFlocks()) {
    this.flocks = flocks;
    this.total = flocks.reduce((n, f) => n + f.birds.length, 0);
    for (const [name, a] of Object.entries(crow())) this.geo.setAttribute(name, a);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(this.total * 4), 4);
    this.aDir = new THREE.InstancedBufferAttribute(new Float32Array(this.total * 4), 4);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aDir.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("aPos", this.aPos);
    this.geo.setAttribute("aDir", this.aDir);
    this.geo.instanceCount = this.total;

    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "birds";
    m.side = THREE.DoubleSide;
    m.colorNode = vec3(0.045, 0.042, 0.04);
    const P: N = attribute("aPos", "vec4");
    const D: N = attribute("aDir", "vec4");
    const w: N = attribute("aWing", "float");
    const lp: N = positionGeometry;
    // Flap: the tips beat up and down, the wing tilting with them.
    const beat: N = sin((time as N).mul(D.w).add(D.z));
    const y: N = lp.y.add(w.max(0).mul(beat.mul(0.34).add(0.04)).mul(lp.x.abs().mul(2)));
    // On the ground: wings folded along its sides, and every few seconds it bows about its hips to peck.
    const sits: N = D.w.lessThan(0.5);
    const peck: N = smoothstep(0.55, 0.95, sin((time as N).mul(1.7).add(D.z.mul(3))).mul(sin((time as N).mul(5.3).add(D.z)))).mul(select(w.lessThan(0), float(0), float(1.05)));
    const st: N = attribute("aStand", "vec3"), over: N = st.y.sub(0.2);
    const bow: N = vec3(st.x, over.mul(cos(peck)).sub(st.z.mul(sin(peck))).add(0.2), st.z.mul(cos(peck)).add(over.mul(sin(peck))));
    // Keep away from the lens and thin out near the aim line and the crosshair.
    const dist: N = length(P.xyz.sub(cameraPosition));
    let vis: N = select(sits, smoothstep(3, 9, dist), smoothstep(18, 55, dist));
    if (clear) vis = vis.mul(smoothstep(0.2, 0.6, clear.fade(P.xyz)));
    const s: N = select(P.w.greaterThan(0.5), select(sits, float(1), P.w).mul(vis), float(0));
    const fx: N = D.x, fz: N = D.y;
    const b: N = select(sits, bow, vec3(lp.x, y, lp.z));
    m.positionNode = P.xyz.add(vec3(b.x.mul(fz).add(b.z.mul(fx)), b.y, b.z.mul(fz).sub(b.x.mul(fx))).mul(s));
    this.mat = m;

    this.mesh = new THREE.Mesh(this.geo, m);
    this.mesh.name = "birds";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.visible = false;
    this.root.add(this.mesh);
  }

  /** The flocks for a replay's keyframe (S3); times as ages before `now`. */
  capture(now: number): { flocks: FlockSaved[]; since: number } {
    return { flocks: this.flocks.map((f) => f.capture(now)), since: this.last < 0 ? -1 : now - this.last };
  }

  apply(saved: { flocks: FlockSaved[]; since: number }, now: number) {
    this.flocks.forEach((f, i) => f.apply(saved.flocks[i], now));
    this.last = saved.since < 0 ? -1 : now - saved.since;
    this.dirty = true;
  }

  /** A shot or a burst at (x, y, z): flocks near it rise. */
  noise(x: number, y: number, z: number, now: number) {
    for (const f of this.flocks) if (f.noise(x, y, z, now)) this.dirty = true;
  }

  /** Once a frame: game time, its step, and the wind (a sampler of the game's wind field). */
  update(now: number, wind: (x: number, z: number, out: { x: number; z: number }) => void) {
    const dt = this.last < 0 ? 0 : Math.max(0, Math.min(0.25, now - this.last));
    this.last = now;
    const out = { x: 0, z: 0 };
    let up = false, seen = false;
    const P = this.aPos.array as Float32Array, D = this.aDir.array as Float32Array;
    let i = 0;
    for (const f of this.flocks) {
      const wasUp = f.state === "up";
      if (wasUp) {
        const h = f.here;
        wind(h[0], h[2], out);
        f.step(now, dt, out.x, out.z);
      }
      const active = wasUp || this.dirty;
      for (const b of f.birds) {
        if (active) {
          P[i * 4] = b.x;
          P[i * 4 + 1] = b.y;
          P[i * 4 + 2] = b.z;
          P[i * 4 + 3] = b.shown ? SPAN : 0;
          D[i * 4] = b.fx;
          D[i * 4 + 1] = b.fz;
          D[i * 4 + 2] = b.phase;
          D[i * 4 + 3] = b.sits ? 0 : b.rate;
        }
        if (b.shown) seen = true;
        i++;
      }
      if (f.state === "up") up = true;
    }
    if (this.dirty || up) {
      this.aPos.needsUpdate = true;
      this.aDir.needsUpdate = true;
    }
    this.dirty = up;
    this.mesh.visible = seen;
  }

  /** Back to rest (a new match). */
  reset() {
    for (const f of this.flocks) f.rest();
    this.dirty = true;
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}
