// Stains (phase 5): what blood leaves on the ground and on masonry, for the
// rest of the battle: splashes with fingers, long ones where it came in low,
// pools that spread, and splashes on a wall that run down it. Bright and wet at
// first, brown and dry within a couple of minutes. And scars: the pale star
// round a dark pit that a ball leaves on stone, with dust under it. A ring of
// instanced quads
// painted in the shader, each laid on its surface. One on a stone remembers the
// stone and its place in the stone's frame, so it rides along if the stone
// moves. Cosmetic only.

import * as THREE from "three/webgpu";
import { Fn, abs, atan, attribute, clamp, color, cos, cross, dot, float, floor, fract, length, max, min, mix, normalLocal, normalize, positionGeometry, select, sin, smoothstep, texture, uniform, varying, vec2, vec3 } from "three/tsl";
import type { StoneSet } from "./stones";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

const MAX = 4096;
/** Seconds after which a stain begins to go, and is gone (a long battle's oldest go first anyway: the ring comes round). */
const FADE_START = 900;
const FADE_END = 1000;
/** Kinds of stain. */
const SPLASH = 0, POOL = 1, WALL = 2, SPATTER = 3, SCAR = 4;
/** Seconds a pool takes to spread. */
const SPREAD = 7;
/** Fingers a splash throws out, and drops in a spatter. */
const FINGERS = 7, DROPS = 13;
/** Splashes one square metre of ground keeps: past that the turf is soaked, and one more would not be seen. */
const CROWD = 7;

/** What the blood decals remember, for a keyframe. */
export interface DecalState {
  a: Float32Array;
  b: Float32Array;
  c: Float32Array;
  n: Float32Array;
  stoneOf: Int32Array;
  local: Float32Array;
  age: Float64Array;
  next: number;
}

export class Decals {
  readonly mesh: THREE.Mesh;
  private a = new Float32Array(MAX * 4);
  private b = new Float32Array(MAX * 4);
  /** How much longer than wide, and which kind. */
  private c = new Float32Array(MAX * 2);
  private attrC: THREE.InstancedBufferAttribute;
  private lo = Infinity;
  private hi = -1;
  /** Off: no blood is drawn (the stains are kept; a scar is no blood). */
  readonly shown = uniform(1);
  /** The ground's height, for stains that lie on a slope. */
  ground: ((x: number, z: number) => number) | null = null;
  /** Where a stain on the ground has to make room for a new one: the turf keeps it (x, z, its size). */
  faded: ((x: number, z: number, size: number) => void) | null = null;
  private attrA: THREE.InstancedBufferAttribute;
  private attrB: THREE.InstancedBufferAttribute;
  private n = new Float32Array(MAX * 3);
  private attrN: THREE.InstancedBufferAttribute;
  /** Per slot: stone id (-1 on the ground), spawn time, offset and normal in the stone's frame. */
  private stoneOf = new Int32Array(MAX).fill(-1);
  private born = new Float32Array(MAX);
  private local = new Float32Array(MAX * 6);
  private tmp = new Float32Array(7);
  private scratch = [0, 0, 0, 0, 0, 0];
  private next = 0;
  private used = 0;
  /** Splashes lying in each square metre of ground, and the square each slot lies in (-1: none). */
  private crowd = new Map<number, number>();
  private square = new Int32Array(MAX).fill(-1);

  constructor(time: N, noise: THREE.Texture) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(quad.index);
    geo.setAttribute("position", quad.attributes.position);
    geo.setAttribute("normal", quad.attributes.normal);
    this.attrA = new THREE.InstancedBufferAttribute(this.a, 4);
    this.attrB = new THREE.InstancedBufferAttribute(this.b, 4);
    this.attrA.setUsage(THREE.DynamicDrawUsage);
    this.attrB.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("iDecalA", this.attrA);
    geo.setAttribute("iDecalB", this.attrB);
    this.attrN = new THREE.InstancedBufferAttribute(this.n, 3);
    this.attrN.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("iDecalN", this.attrN);
    this.attrC = new THREE.InstancedBufferAttribute(this.c, 2);
    this.attrC.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("iDecalC", this.attrC);
    geo.instanceCount = 0;
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "blood-decals";
    m.transparent = true;
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
    m.metalness = 0;
    const A: N = attribute("iDecalA", "vec4");
    const B: N = attribute("iDecalB", "vec4");
    const C: N = attribute("iDecalC", "vec2");
    const age: N = time.sub(A.w);
    const kind: N = C.y;
    const isPool: N = kind.greaterThan(POOL - 0.5).and(kind.lessThan(POOL + 0.5));
    // A pool spreads: fast at first, then as slowly as it thickens.
    const grown: N = select(isPool, clamp(age.div(SPREAD), 0.0, 1.0).oneMinus().pow(2.4).oneMinus().mul(0.88).add(0.12), float(1));
    const qp: N = positionGeometry.xy;
    // A tangent frame around the surface normal: on the ground x is x and y is z, on a wall x runs along it and y up it.
    const nrm: N = normalize(attribute("iDecalN", "vec3"));
    const flat: N = abs(nrm.y).greaterThan(0.6);
    // (Turned over on the ground, so the quad's face looks up and is lit as the ground is.)
    const ca: N = cos(B.y), sa: N = sin(B.y);
    const long: N = qp.x.mul(C.x), over: N = select(flat, qp.y.negate(), qp.y);
    const r: N = vec2(long.mul(ca).sub(over.mul(sa)), long.mul(sa).add(over.mul(ca))).mul(B.x).mul(grown);
    const t1: N = normalize(select(flat, vec3(1, 0, 0).sub(nrm.mul(nrm.x)), cross(vec3(0, 1, 0), nrm)));
    const t2: N = select(flat, cross(t1, nrm), cross(nrm, t1));
    m.side = THREE.DoubleSide;
    m.positionNode = Fn(() => {
      normalLocal.assign(nrm);
      return A.xyz.add(t1.mul(r.x)).add(t2.mul(r.y)).add(nrm.mul(0.028));
    })();
    const vuv: N = varying(qp, "vDecalUV");
    const vSeed: N = varying(B.z, "vDecalSeed");
    const vAge: N = varying(age, "vDecalAge");
    const vStr: N = varying(B.w, "vDecalStr");
    const vKind: N = varying(kind, "vDecalKind");
    const dry: N = smoothstep(6.0, 110.0, vAge);
    const isScar: N = vKind.greaterThan(SCAR - 0.5);
    /** How thick it lies here: 0 none, 1 the middle of it. */
    const thick: N = Fn(() => {
      const d: N = length(vuv);
      const turn: N = atan(vuv.y, vuv.x).div(6.2831853);
      // The rim, by the way round it: slow swells, and fingers where it was thrown.
      const slow: N = texture(noise, vec2(turn, vSeed)).r;
      // The body of it: a blot with soft lobes; out of it a handful of fingers, each its own length, that end in a drop.
      let far: N = d.sub(slow.sub(0.5).mul(0.42).add(0.36));
      for (let k = 0; k < FINGERS; k++) {
        const h: N = fract(sin(vSeed.mul(91.7).add(k * 12.9898)).mul(43758.5453)), g: N = fract(h.mul(57.31).add(k * 0.37));
        const a: N = h.add(k).mul(6.2831853 / FINGERS), way: N = vec2(cos(a), sin(a));
        const reach: N = g.mul(g).mul(0.62).add(0.3), wide: N = h.mul(0.035).add(0.022);
        const along: N = clamp(dot(vuv, way), 0.0, reach);
        const off: N = length(vuv.sub(way.mul(along)));
        // Thick at the root, a thread, and the drop it ran into (some of them thrown clear of their thread).
        const thread: N = off.sub(wide.mul(float(1.7).sub(along.div(reach).mul(1.35))));
        const drop: N = length(vuv.sub(way.mul(reach.add(g.mul(0.08))))).sub(wide.mul(1.25));
        const m: N = min(thread, drop);
        // (A smooth joint where a finger leaves the blot.)
        const t: N = clamp(far.sub(m).div(0.09).mul(0.5).add(0.5), 0.0, 1.0);
        far = mix(far, m, t).sub(t.mul(t.oneMinus()).mul(0.09));
      }
      const edge: N = texture(noise, vuv.mul(0.34).add(vSeed.mul(7.0))).g.sub(0.5).mul(0.08);
      const splash: N = float(1).sub(smoothstep(-0.045, 0.01, far.add(edge)));
      const still: N = float(0.66).add(slow.sub(0.5).mul(0.8)).add(edge.mul(1.6));
      const pool: N = float(1).sub(smoothstep(still.sub(0.09), still.add(0.012), d));
      // On a wall it runs: out of the blot, some of the columns under it, each its own length, slowly, thin with a drop at its end.
      const col: N = vuv.x.mul(11.0).add(vSeed.mul(17.0));
      const own: N = texture(noise, vec2(floor(col).mul(0.137), vSeed.mul(5.1))).r;
      const down: N = own.sub(0.36).max(0.0).mul(3.4).min(0.93).mul(clamp(vAge.div(own.mul(11.0).add(1.5)), 0.0, 1.0)).mul(float(1).sub(smoothstep(0.2, 0.36, vuv.x.abs())));
      const drip: N = down.add(vuv.y).abs().mul(5.0), thin: N = float(0.1).add(float(1).sub(smoothstep(0.0, 0.3, drip)).mul(0.12)).add(smoothstep(-0.25, 0.0, vuv.y).mul(0.14));
      const run: N = float(1).sub(smoothstep(thin, thin.add(0.1), fract(col).sub(0.5).abs())).mul(float(1).sub(smoothstep(down.sub(0.03), down, vuv.y.negate()))).mul(smoothstep(0.06, -0.02, vuv.y)).mul(smoothstep(0.0, 0.06, down));
      const wall: N = max(splash, run.mul(0.9));
      // Drops that fell together: a dozen small round ones, more of them near the middle.
      let near: N = float(1);
      for (let k = 0; k < DROPS; k++) {
        const h: N = fract(sin(vSeed.mul(57.3).add(k * 78.233)).mul(43758.5453)), g: N = fract(h.mul(91.7).add(k * 0.618));
        const a: N = h.mul(6.2831853), r: N = g.mul(0.8).add(0.06);
        near = min(near, length(vuv.sub(vec2(cos(a), sin(a)).mul(r))).sub(fract(h.mul(37.9)).mul(0.075).add(0.022)));
      }
      const spatter: N = float(1).sub(smoothstep(-0.02, 0.008, near));
      // A scar: a flake broken out of the face, no two sides alike, and a little dust hanging down the stone from it.
      const flake: N = slow.sub(0.5).mul(1.1).add(edge.mul(2.6)).add(0.4);
      const hung: N = float(1).sub(smoothstep(0.0, 0.28, vuv.x.abs().add(vuv.y.mul(0.1)))).mul(smoothstep(0.05, -0.15, vuv.y)).mul(smoothstep(-1.0, -0.2, vuv.y)).mul(slow).mul(0.55);
      const scar: N = max(float(1).sub(smoothstep(flake.sub(0.05), flake.add(0.02), d)), max(hung, float(0.3).mul(float(1).sub(smoothstep(0.2, 0.85, d)))));
      const isSpatter: N = vKind.greaterThan(SPATTER - 0.5).and(vKind.lessThan(SPATTER + 0.5));
      const isWall: N = vKind.greaterThan(WALL - 0.5);
      const pooled: N = vKind.greaterThan(POOL - 0.5).and(vKind.lessThan(POOL + 0.5));
      return clamp(select(isScar, scar, select(isSpatter, spatter, select(isWall, wall, select(pooled, pool, splash)))), 0.0, 1.0);
    })();
    const hue: N = Fn(() => {
      // Thick in the middle and nearly black, a clear red where it lies thin.
      const n: N = texture(noise, vuv.mul(0.45).add(vSeed)).g;
      const thin: N = smoothstep(0.35, 0.9, length(vuv).add(n.sub(0.5).mul(0.7)));
      const wet: N = mix(color(0x2e0302), color(0x720a07), thin.mul(0.75).add(n.mul(0.25)));
      const brown: N = mix(color(0x1f0906), color(0x3d1710), thin.mul(0.6).add(n.mul(0.4)));
      // Fresh stone (or brick, by its strength), hollow: the light falls on the lower lip of it, and the upper lies in its shade.
      const hollow: N = clamp(vuv.y.negate().mul(1.5).add(n.sub(0.5).mul(1.2)), -1.0, 1.0).mul(float(1).sub(smoothstep(0.3, 0.6, length(vuv))));
      const bared: N = mix(color(0xc6bba2), color(0xa0604a), vStr.sub(0.5).sign().mul(0.5).add(0.5)).mul(hollow.mul(0.42).add(0.86)).mul(n.mul(0.4).add(0.8));
      return select(isScar, bared, mix(wet, brown, dry));
    })();
    m.colorNode = hue;
    // (What light comes back off the ground and the walls: a stain in the shade is still red.)
    m.emissiveNode = hue.mul(WEATHER.air).mul(0.3);
    // (Wet, but painted: a low sun must not turn it white.)
    m.roughnessNode = mix(float(0.58), float(0.92), dry);
    m.opacityNode = Fn(() => {
      const fade: N = float(1).sub(smoothstep(FADE_START, FADE_END, vAge)).mul(smoothstep(-0.01, 0.05, vAge));
      return thick.mul(fade).mul(mix(0.82, 0.97, vStr)).mul(select(isScar, float(0.9), mix(float(1), float(0.86), dry).mul(this.shown)));
    })();
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = "blood-decals";
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
  }

  private touch(k: number) {
    if (k < this.lo) this.lo = k;
    if (k > this.hi) this.hi = k;
  }

  /** What changed since the last call goes to the GPU. */
  private flush() {
    if (this.hi < 0) return;
    for (const at of [this.attrA, this.attrB, this.attrC, this.attrN]) {
      at.clearUpdateRanges();
      at.addUpdateRange(this.lo * at.itemSize, (this.hi - this.lo + 1) * at.itemSize);
      at.needsUpdate = true;
    }
    this.lo = Infinity;
    this.hi = -1;
  }

  private lay(now: number, x: number, y: number, z: number, size: number, angle: number, stretch: number, seed: number, strength: number, kind: number, nx: number, ny: number, nz: number, stone: number, stones: StoneSet | null) {
    const k = this.next;
    this.next = (k + 1) % MAX;
    this.used = Math.min(MAX, this.used + 1);
    if (this.square[k] >= 0) this.faded?.(this.a[k * 4], this.a[k * 4 + 2], this.b[k * 4]);
    this.leave(k);
    if ((kind === SPLASH || kind === SPATTER) && stone < 0) this.enter(k, x, z);
    this.a.set([x, y, z, now], k * 4);
    this.b.set([size, angle, seed, Math.max(0, Math.min(1, strength))], k * 4);
    this.c.set([stretch, kind], k * 2);
    this.n.set([nx, ny, nz], k * 3);
    this.stoneOf[k] = stones ? stone : -1;
    this.born[k] = now;
    if (stones && stone >= 0) {
      // Offset and normal in the stone's frame.
      stones.getTransform(stone, this.tmp);
      const t = this.tmp;
      const qx = -t[3], qy = -t[4], qz = -t[5], qw = t[6];
      rot(this.local, k * 6, qx, qy, qz, qw, x - t[0], y - t[1], z - t[2]);
      rot(this.local, k * 6 + 3, qx, qy, qz, qw, nx, ny, nz);
    }
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.used;
    this.mesh.visible = true;
    this.touch(k);
  }

  private enter(k: number, x: number, z: number) {
    const s = squareOf(x, z);
    this.square[k] = s;
    this.crowd.set(s, (this.crowd.get(s) ?? 0) + 1);
  }
  private leave(k: number) {
    const s = this.square[k];
    if (s < 0) return;
    this.square[k] = -1;
    const n = (this.crowd.get(s) ?? 0) - 1;
    if (n > 0) this.crowd.set(s, n);
    else this.crowd.delete(s);
  }

  /** The way the ground leans at a point, into _n. */
  private lean(x: number, z: number) {
    const g = this.ground;
    if (!g) return _n.set(0, 1, 0);
    return _n.set(g(x - 0.4, z) - g(x + 0.4, z), 0.8, g(x, z - 0.4) - g(x, z + 0.4)).normalize();
  }

  /** A drop landed on the ground: a splash `size` m across its half, `stretch` times as long the way it was going (`angle`, from +x towards +z). */
  splash(now: number, x: number, y: number, z: number, size: number, angle: number, stretch: number, seed: number) {
    if ((this.crowd.get(squareOf(x, z)) ?? 0) >= CROWD) return;
    const n = this.lean(x, z);
    this.lay(now, x, y, z, size, angle, stretch, seed, 0.8, SPLASH, n.x, n.y, n.z, -1, null);
  }

  /** Small drops that came down together over `size` m each way, `stretch` times as long the way they were going. */
  spatter(now: number, x: number, y: number, z: number, size: number, angle: number, stretch: number, seed: number) {
    if ((this.crowd.get(squareOf(x, z)) ?? 0) >= CROWD) return;
    const n = this.lean(x, z);
    this.lay(now, x, y, z, size, angle, stretch, seed, 0.7, SPATTER, n.x, n.y, n.z, -1, null);
  }

  /** A pool that spreads to `size` m from here. */
  pool(now: number, x: number, y: number, z: number, size: number, seed: number) {
    const n = this.lean(x, z);
    this.lay(now, x, y, z, size, seed * 6.283, 1.15 + seed * 0.35, seed, 1, POOL, n.x, n.y, n.z, -1, null);
  }

  /** A splash `size` m across its half on a stone at (x, y, z) facing (nx, ny, nz): it rides on that stone from then on, and on an upright face it runs. */
  wall(now: number, x: number, y: number, z: number, size: number, strength: number, seed: number, nx: number, ny: number, nz: number, stone: number, stones: StoneSet) {
    const upright = Math.abs(ny) < 0.6;
    this.lay(now, x, y, z, size, upright ? 0 : seed * 6.283, 1, seed, strength, upright ? WALL : SPLASH, nx, ny, nz, stone, stones);
  }

  /** What a ball or a pellet leaves on a stone: a scar `size` m across its half, on that stone from then on. */
  scar(now: number, x: number, y: number, z: number, size: number, brick: boolean, seed: number, nx: number, ny: number, nz: number, stone: number, stones: StoneSet) {
    this.lay(now, x, y, z, size, Math.abs(ny) < 0.6 ? 0 : seed * 6.283, 1, seed, brick ? 1 : 0, SCAR, nx, ny, nz, stone, stones);
  }

  /** Draw one long-faded decal out of sight, so the shader compiles while loading, not at the first hit. */
  prime(on: boolean) {
    const g = this.mesh.geometry as THREE.InstancedBufferGeometry;
    if (this.used > 0) return;
    if (on) {
      this.a.set([0, -500, 0, -1e6], 0);
      this.b.set([0.1, 0, 0, 0], 0);
      this.attrA.needsUpdate = this.attrB.needsUpdate = true;
    }
    g.instanceCount = on ? 1 : 0;
    this.mesh.visible = on;
  }

  /** Move decals that sit on stones along with them (once per frame). */
  follow(stones: StoneSet | null, now: number) {
    if (!stones) return this.flush();
    const t = this.tmp;
    for (let k = 0; k < this.used; k++) {
      const id = this.stoneOf[k];
      if (id < 0) continue;
      if (now - this.born[k] > FADE_END) {
        this.stoneOf[k] = -1;
        continue;
      }
      stones.getTransform(id, t);
      const o = k * 6;
      const L = this.local;
      const p = this.scratch;
      rotArr(p, 0, t[3], t[4], t[5], t[6], L[o], L[o + 1], L[o + 2]);
      rotArr(p, 3, t[3], t[4], t[5], t[6], L[o + 3], L[o + 4], L[o + 5]);
      const x = t[0] + p[0], y = t[1] + p[1], z = t[2] + p[2];
      const a = this.a;
      if (Math.abs(a[k * 4] - x) + Math.abs(a[k * 4 + 1] - y) + Math.abs(a[k * 4 + 2] - z) < 1e-4) continue;
      a[k * 4] = x;
      a[k * 4 + 1] = y;
      a[k * 4 + 2] = z;
      this.n[k * 3] = p[3];
      this.n[k * 3 + 1] = p[4];
      this.n[k * 3 + 2] = p[5];
      this.touch(k);
    }
    this.flush();
  }

  /** Keyframe (S3): every splat laid (the ring's first `used` slots), its age, and where the ring stands. */
  captureState(now: number): DecalState {
    const n = this.used;
    const age = new Float64Array(n);
    for (let k = 0; k < n; k++) age[k] = now - this.born[k];
    // The born time rides in a's fourth column; the age carries it instead.
    const a = this.a.slice(0, n * 4);
    for (let k = 0; k < n; k++) a[k * 4 + 3] = 0;
    return {
      a,
      b: this.b.slice(0, n * 4),
      c: this.c.slice(0, n * 2),
      n: this.n.slice(0, n * 3),
      stoneOf: this.stoneOf.slice(0, n),
      local: this.local.slice(0, n * 6),
      age,
      next: this.next,
    };
  }

  /** Keyframe (S3): the splats as captured, born at `now` minus their age. `show`: whether the page draws gore. */
  restoreState(st: DecalState, now: number, show: boolean) {
    this.clear();
    const n = st.age.length;
    this.a.set(st.a);
    this.b.set(st.b);
    this.c.set(st.c);
    this.n.set(st.n);
    this.stoneOf.set(st.stoneOf);
    this.local.set(st.local);
    for (let k = 0; k < n; k++) {
      this.born[k] = now - st.age[k];
      this.a[k * 4 + 3] = this.born[k];
    }
    this.used = n;
    this.next = st.next;
    for (let k = 0; k < n; k++) if ((this.c[k * 2 + 1] === SPLASH || this.c[k * 2 + 1] === SPATTER) && this.stoneOf[k] < 0) this.enter(k, this.a[k * 4], this.a[k * 4 + 2]);
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n;
    this.mesh.visible = n > 0;
    this.shown.value = show ? 1 : 0;
    this.lo = 0;
    this.hi = Math.max(0, n - 1);
    this.flush();
  }

  clear() {
    this.stoneOf.fill(-1);
    this.square.fill(-1);
    this.crowd.clear();
    this.used = 0;
    this.next = 0;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = 0;
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const _n = new THREE.Vector3();

/** A whole number for the square metre a point is in. */
function squareOf(x: number, z: number): number {
  return (Math.floor(x) + 2048) * 4096 + Math.floor(z) + 2048;
}

function rot(out: Float32Array, at: number, qx: number, qy: number, qz: number, qw: number, x: number, y: number, z: number) {
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out[at] = x + qw * tx + (qy * tz - qz * ty);
  out[at + 1] = y + qw * ty + (qz * tx - qx * tz);
  out[at + 2] = z + qw * tz + (qx * ty - qy * tx);
}

function rotArr(out: number[], at: number, qx: number, qy: number, qz: number, qw: number, x: number, y: number, z: number) {
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out[at] = x + qw * tx + (qy * tz - qz * ty);
  out[at + 1] = y + qw * ty + (qz * tx - qx * tz);
  out[at + 2] = z + qw * tz + (qx * ty - qy * tx);
}
