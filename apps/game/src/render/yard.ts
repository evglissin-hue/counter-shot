// The things about a castle's yard (yardThings.ts says what and where), built
// of a few boxes, casks and cloths and painted in dabs like the walls. One mesh
// for both castles; what has been struck lies flat and strewn.

import * as THREE from "three/webgpu";
import { abs, attribute, clamp, cos, diffuseColor, float, fract, mix, normalLocal, positionGeometry, positionWorld, select, sin, smoothstep, texture, uniformArray, varying, vec2, vec3, Fn } from "three/tsl";
import { applyCloudShadow } from "./clouds";
import { mergeGeometries } from "./geometry";
import { stoneTexture } from "./masonry";
import { THINGS, YardState, thingAt, type Thing } from "./yardThings";
import { until, type N } from "./tslUtils";
import { WEATHER } from "./weather";

type RGB = readonly [number, number, number];
const OAK: RGB = [0.2, 0.135, 0.075], PALE: RGB = [0.36, 0.26, 0.15], BARK: RGB = [0.115, 0.085, 0.06], CUT: RGB = [0.5, 0.36, 0.2], STRAW: RGB = [0.5, 0.36, 0.13], SACK: RGB = [0.4, 0.31, 0.19], IRON: RGB = [0.055, 0.055, 0.06];
const LINEN: RGB = [0.68, 0.64, 0.55], BLUE: RGB = [0.13, 0.2, 0.3], MADDER: RGB = [0.42, 0.1, 0.06], WATER: RGB = [0.035, 0.05, 0.05];
/** What a piece is made of: how it is painted, and whether it stirs in the wind. */
const WOOD = 0, HAY = 1, CLOTH = 2;

/** Builds one thing about its own middle: x along the wall, z out from it, y up. */
class Maker {
  readonly parts: THREE.BufferGeometry[] = [];
  private k = 0;
  private put(g: THREE.BufferGeometry, m: THREE.Matrix4, c: RGB, stuff: number) {
    g.deleteAttribute("uv");
    g.applyMatrix4(m);
    const n = g.attributes.position.count, paint = new Float32Array(n * 4), lot = (this.k++ * 0.618034) % 1;
    for (let i = 0; i < n; i++) paint.set([...c, stuff + lot * 0.98], i * 4);
    g.setAttribute("aPaint", new THREE.BufferAttribute(paint, 4));
    this.parts.push(g);
  }
  private static at(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 {
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, c: RGB, rx = 0, ry = 0, rz = 0) {
    this.put(new THREE.BoxGeometry(w, h, d), Maker.at(x, y, z, rx, ry, rz), c, WOOD);
  }
  /** A round piece about its own y: `r` at its ends, `belly` at its middle. */
  round(r: number, belly: number, h: number, x: number, y: number, z: number, c: RGB, rx = 0, rz = 0, sides = 8) {
    const g = belly === r ? new THREE.CylinderGeometry(r, r, h, sides, 1) : new THREE.LatheGeometry([[0, -0.5], [r, -0.5], [belly, 0], [r, 0.5], [0, 0.5]].map(([a, b]) => new THREE.Vector2(a, b * h)), sides);
    this.put(g, Maker.at(x, y, z, rx, 0, rz), c, WOOD);
  }
  cask(x: number, z: number, s: number, c: RGB = OAK, lying = false) {
    const y = lying ? 0.36 * s : 0.45 * s, tip = lying ? Math.PI / 2 : 0;
    this.round(0.27 * s, 0.35 * s, 0.9 * s, x, y, z, c, tip, 0, 9);
    for (const v of [-0.27, 0.27]) this.put(new THREE.CylinderGeometry(0.325 * s, 0.325 * s, 0.05 * s, 9, 1, true), Maker.at(x, lying ? y : y + v * s, lying ? z + v * s : z, tip), IRON, WOOD);
  }
  /** A heap: a dome with lumps in it. */
  heap(wide: number, high: number, deep: number, x: number, z: number, c: RGB, stuff: number, seed: number, y = 0) {
    const g = new THREE.SphereGeometry(1, 11, 5, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i), b = p.getY(i), d = p.getZ(i), l = 1 + 0.12 * Math.sin(a * 5 + seed) * Math.cos(d * 4.3 + seed * 1.7) + 0.07 * Math.sin(b * 9 + a * 7);
      // (Steep above and spread at its foot, as a heap lies.)
      const out = (1 - b * 0.28) * l;
      p.setXYZ(i, a * wide * out, Math.pow(b, 1.35) * high * l, d * deep * out);
    }
    g.computeVertexNormals();
    this.put(g, Maker.at(x, y, z), c, stuff);
  }
  ball(r: number, x: number, y: number, z: number, c: RGB, squash = 1, sides = 6) {
    const g = new THREE.SphereGeometry(r, sides, Math.ceil(sides * 0.65));
    g.scale(1, squash, 1);
    this.put(g, Maker.at(x, y, z), c, WOOD);
  }
  /** A sack of meal, `lean` from upright. */
  sack(x: number, z: number, s: number, lean: number) {
    const line = [[0, 0], [0.24, 0.02], [0.29, 0.2], [0.25, 0.44], [0.13, 0.6], [0.055, 0.66], [0.12, 0.76], [0, 0.74]], g = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r * s, y * s)), 8);
    g.scale(1, 1, 0.8);
    this.put(g, Maker.at(x, lean > 1 ? 0.22 * s : 0, z, 0, x * 9, lean), SACK, WOOD);
  }
  /** A cloth hung by its upper edge. */
  cloth(w: number, h: number, x: number, y: number, z: number, c: RGB) {
    const g = new THREE.PlaneGeometry(w, h, 4, 3);
    g.translate(0, -h / 2, 0);
    this.put(g, Maker.at(x, y, z), c, CLOTH);
  }
  wheel(r: number, x: number, y: number, z: number) {
    // (Lying in the plane of x and y, as a cart's stands when it is pushed along x.)
    this.put(new THREE.TorusGeometry(r, 0.045, 3, 12), Maker.at(x, y, z), OAK, WOOD);
    for (let k = 0; k < 3; k++) this.box(r * 1.9, 0.055, 0.04, x, y, z, OAK, 0, 0, (k * Math.PI) / 3);
    this.round(0.08, 0.08, 0.14, x, y, z, BARK, Math.PI / 2, 0, 6);
  }
}

/** Against its wall at z < 0, looking out along +z. */
const MAKE: Record<Thing["kind"], (m: Maker) => void> = {
  hay: (m) => {
    m.heap(1.2, 1.15, 0.95, 0, -0.1, STRAW, HAY, 1.3);
    m.heap(0.75, 0.72, 0.7, 0.55, 0.15, STRAW, HAY, 4.1);
    m.heap(0.7, 0.16, 0.6, -0.5, 0.75, STRAW, HAY, 2.6);
    // A fork left in it.
    m.box(0.045, 1.7, 0.045, -0.35, 1.3, 0.35, PALE, 0.5, 0, 0.35);
  },
  timber: (m) => {
    for (let k = 0; k < 9; k++) {
      const row = k < 4 ? 0 : k < 7 ? 1 : 2, i = k - [0, 4, 7][row], n = [4, 3, 2][row];
      m.box(2.7 + ((k * 7) % 5) * 0.09, 0.19, 0.2, ((k * 3) % 4) * 0.07 - 0.1, 0.1 + row * 0.2, (i - (n - 1) / 2) * 0.235, k % 3 ? PALE : OAK, 0, ((k * 5) % 3) * 0.012 - 0.012);
    }
  },
  barrels: (m) => {
    m.cask(-0.52, -0.1, 0.95);
    m.cask(0.2, -0.16, 1, PALE);
    m.cask(0.62, 0.42, 0.72, OAK, true);
  },
  trough: (m) => {
    for (const z of [-0.27, 0.27]) m.box(1.8, 0.4, 0.07, 0, 0.32, z, OAK);
    for (const x of [-0.87, 0.87]) m.box(0.07, 0.46, 0.6, x, 0.3, 0, OAK);
    m.box(1.7, 0.06, 0.5, 0, 0.14, 0, OAK);
    m.box(1.68, 0.02, 0.48, 0, 0.42, 0, WATER);
    m.round(0.16, 0.18, 0.3, 1.2, 0.15, 0.2, PALE);
  },
  cart: (m) => {
    m.box(1.5, 0.07, 0.85, 0, 0.62, 0, PALE, 0, 0, 0.06);
    for (const z of [-0.42, 0.42]) m.box(1.5, 0.3, 0.05, 0, 0.8, z, OAK, 0, 0, 0.06);
    m.box(0.05, 0.3, 0.85, -0.74, 0.76, 0, OAK, 0, 0, 0.06);
    for (const z of [-0.52, 0.52]) m.wheel(0.42, -0.12, 0.44, z);
    m.box(0.07, 0.07, 1.1, -0.12, 0.46, 0, BARK);
    for (const z of [-0.3, 0.3]) m.box(1.3, 0.06, 0.06, 1.2, 0.62, z, PALE, 0, 0, -0.32);
    m.box(0.06, 0.55, 0.06, 0.6, 0.3, 0.3, OAK);
    m.heap(0.55, 0.36, 0.34, -0.1, 0, STRAW, HAY, 2.2, 0.66);
  },
  firewood: (m) => {
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9 - (r & 1); i++) {
      const s = 0.115 + ((i * 7 + r * 5) % 4) * 0.012;
      m.round(s, s, 0.55 + ((i * 3 + r) % 3) * 0.05, -1.05 + i * 0.262 + (r & 1) * 0.13, 0.13 + r * 0.232, 0, (i + r) % 3 ? CUT : BARK, Math.PI / 2, 0, 6);
    }
    for (const x of [-1.24, 1.24]) m.box(0.09, 1.15, 0.09, x, 0.55, 0.05, OAK);
  },
  sacks: (m) => {
    // Three stood up, tied at the neck, and one that has gone over.
    for (const [x, z, s] of [[-0.46, -0.08, 1], [0.06, -0.12, 1.08], [-0.2, 0.36, 0.92]] as const) m.sack(x, z, s, (x * 7) % 0.2);
    m.sack(0.62, 0.22, 0.95, 1.45);
  },
  ladder: (m) => {
    for (const x of [-0.24, 0.24]) m.box(0.065, 3.3, 0.065, x, 1.6, 0.05, PALE, -0.2);
    for (let k = 0; k < 8; k++) m.box(0.46, 0.045, 0.045, 0, 0.3 + k * 0.38, 0.31 - k * 0.077, OAK, -0.2);
    m.cask(0.75, 0.1, 0.9);
  },
  washing: (m) => {
    for (const x of [-1.85, 1.85]) m.box(0.08, 2.35, 0.08, x, 1.17, 0, OAK, 0, 0, x > 0 ? -0.05 : 0.05);
    for (let k = 0; k < 6; k++) {
      const a = -1.8 + k * 0.6, y = (x: number) => 2.24 - 0.14 * (1 - (x / 1.8) ** 2);
      m.box(0.62, 0.022, 0.022, a + 0.3, (y(a) + y(a + 0.6)) / 2, 0, SACK, 0, 0, Math.atan2(y(a + 0.6) - y(a), 0.6));
    }
    m.cloth(0.85, 1.1, -1.15, 2.14, 0, LINEN);
    m.cloth(0.5, 0.72, -0.35, 2.1, 0, MADDER);
    m.cloth(0.62, 0.95, 0.35, 2.1, 0, LINEN);
    m.cloth(0.55, 0.62, 1.12, 2.15, 0, BLUE);
    m.round(0.26, 0.3, 0.28, 1.5, 0.14, 0.35, PALE);
  },
  crates: (m) => {
    // Boards with a dark gap between them, and battens round the edges.
    for (const [w, h, d, x, y, a] of [[0.8, 0.6, 0.6, -0.35, 0, 0.08], [0.62, 0.46, 0.5, -0.28, 0.6, -0.16]] as const) {
      m.box(w - 0.05, h - 0.04, d - 0.05, x, y + h / 2, -0.05, BARK, 0, a);
      const c = Math.cos(a), s = Math.sin(a), at = (u: number, v: number): [number, number] => [x + u * c + v * s, -0.05 - u * s + v * c];
      for (let k = 0; k < 3; k++) {
        const [bx, bz] = at(0, 0);
        m.box(w, h / 3 - 0.03, d, bx, y + (k + 0.5) * (h / 3), bz, k % 2 ? PALE : OAK, 0, a);
      }
      for (const u of [-1, 1]) for (const v of [-1, 1]) {
        const [bx, bz] = at((u * w) / 2, (v * d) / 2);
        m.box(0.07, h, 0.07, bx, y + h / 2, bz, OAK, 0, a);
      }
      const [lx, lz] = at(0, 0);
      m.box(w + 0.05, 0.035, d + 0.05, lx, y + h, lz, PALE, 0, a);
    }
    m.cask(0.55, 0.02, 0.92);
  },
  pikes: (m) => {
    m.box(1.4, 0.08, 0.08, 0, 1.35, -0.12, OAK);
    for (const x of [-0.62, 0.62]) m.box(0.08, 1.4, 0.08, x, 0.7, -0.12, OAK);
    for (let k = 0; k < 5; k++) {
      // Leant this way and that, no two heads at one height.
      const x = -0.5 + k * 0.25, t = [0.05, -0.03, 0.07, -0.06, 0.02][k], h = 3.0 + ((k * 3) % 5) * 0.09;
      m.box(0.035, h, 0.035, x, h / 2, 0.04, PALE, -0.09, 0, t);
      m.round(0.028, 0.05, 0.24, x - Math.sin(t) * (h / 2 + 0.1), h + 0.08, 0.04 - 0.09 * (h / 2 + 0.1), IRON, -0.09, t, 4);
    }
  },
  shot: (m) => {
    // A pyramid of round shot, and what is left of the last one.
    for (const [row, n] of [[0, 3], [1, 2], [2, 1]] as const) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m.ball(0.1, (i - (n - 1) / 2) * 0.2 - 0.15, 0.1 + row * 0.145, (j - (n - 1) / 2) * 0.2, IRON);
    m.ball(0.1, 0.38, 0.1, 0.24, IRON);
    m.round(0.15, 0.17, 0.32, 0.55, 0.16, -0.15, OAK);
  },
  bench: (m) => {
    m.box(1.5, 0.07, 0.32, 0, 0.44, 0, PALE);
    for (const x of [-0.6, 0.6]) m.box(0.07, 0.42, 0.28, x, 0.21, 0, OAK);
    m.round(0.13, 0.15, 0.26, 0.95, 0.13, 0.1, PALE);
    m.round(0.05, 0.06, 0.14, -0.3, 0.54, 0, SACK, 0, 0, 7);
  },
};

export class Yard {
  readonly mesh: THREE.Mesh;
  readonly state = new YardState();
  private readonly slots: THREE.Vector4[];

  constructor(time: N) {
    this.slots = Array.from({ length: this.state.n }, () => new THREE.Vector4());
    const all: THREE.BufferGeometry[] = [];
    for (const castle of [0, 1]) THINGS.forEach((t, i) => {
      const m = new Maker(), at = thingAt(castle, t);
      MAKE[t.kind](m);
      for (const g of m.parts) {
        const flat = g.index ? g.toNonIndexed() : g, n = flat.attributes.position.count, thing = new Float32Array(n * 3);
        // (Castle 1 is turned about the field's middle: along x it is the same, along z the other way round.)
        flat.applyMatrix4(new THREE.Matrix4().makeRotationY(castle === 0 ? t.yaw : Math.PI - t.yaw).setPosition(at.x, 0, at.z));
        for (let v = 0; v < n; v++) thing.set([at.x, at.z, castle * THINGS.length + i], v * 3);
        flat.setAttribute("aThing", new THREE.BufferAttribute(thing, 3));
        all.push(flat);
      }
    });
    this.mesh = new THREE.Mesh(mergeGeometries(all), this.material(time));
    for (const g of all) g.dispose();
    this.mesh.name = "yard";
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  private material(time: N): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "yard";
    m.metalness = 0;
    m.roughness = 0.9;
    m.side = THREE.DoubleSide;
    const paint: N = attribute("aPaint", "vec4"), thing: N = attribute("aThing", "vec3"), p: N = positionGeometry;
    const crushed: N = (uniformArray(this.slots, "vec4") as N).element(thing.z.add(0.5).toInt()).x;
    const lot: N = fract(paint.w), stuff: N = paint.w.sub(lot);
    // Struck: it lies where it stood, flat, its pieces thrown a little apart and turned.
    const from: N = p.xz.sub(thing.xy), a: N = lot.mul(6.2832), t: N = crushed.mul(lot.sub(0.5)).mul(1.7), c: N = cos(t), s: N = sin(t);
    const turned: N = vec2(from.x.mul(c).sub(from.y.mul(s)), from.x.mul(s).add(from.y.mul(c))).mul(crushed.mul(0.25).add(1)).add(vec2(cos(a), sin(a)).mul(crushed).mul(0.45));
    const y: N = mix(p.y, p.y.mul(0.09).add(lot.mul(0.1)).add(0.03), crushed);
    // The washing stirs, least where it is pegged.
    const sway: N = sin(time.mul(1.9).add(p.x.mul(2.1)).add(lot.mul(9))).mul(float(2.2).sub(p.y).max(0)).mul(0.09).mul(smoothstep(1.5, 1.6, stuff)).mul(crushed.oneMinus());
    m.positionNode = Fn(() => {
      normalLocal.assign(mix(normalLocal, vec3(0, 1, 0), crushed.mul(0.7)).normalize());
      return vec3(thing.x.add(turned.x), y, thing.y.add(turned.y).add(sway));
    })();
    const vPaint: N = varying(paint, "vYardPaint"), vP: N = varying(p, "vYardP"), vN: N = varying(attribute("normal", "vec3"), "vYardN");
    m.colorNode = Fn(() => {
      const an: N = abs(vN), k: N = fract(vPaint.w), made: N = vPaint.w.sub(k);
      const uv: N = select(an.y.greaterThan(0.6), vP.xz, select(an.x.greaterThan(an.z), vP.zy, vP.xy));
      // Timber in long strokes, hay in short crossed ones, cloth plain.
      const wood: N = texture(stoneTexture(), uv.mul(vec2(0.9, 0.9)).add(k.mul(3.7)));
      const hay: N = texture(stoneTexture(), vec2(uv.x.add(uv.y.mul(0.7)), uv.y.sub(uv.x.mul(0.5))).mul(1.7));
      const isHay: N = smoothstep(0.5, 0.6, made).mul(until(1.5, 1.6, made)), isCloth: N = smoothstep(1.5, 1.6, made);
      const dab: N = mix(mix(wood.r, hay.r.mul(1.5).sub(0.25), isHay), wood.r.mul(0.3).add(0.35), isCloth).sub(0.5);
      const c: N = vPaint.rgb.mul(k.mul(0.36).add(0.84)).mul(dab.mul(1.25).add(1)).toVar();
      // Dirty and dark at the foot.
      c.mulAssign(mix(0.62, 1.0, clamp(positionWorld.y.mul(2.6), 0, 1)));
      return c;
    })();
    applyCloudShadow(m);
    const e = m as unknown as { emissiveNode: N };
    e.emissiveNode = e.emissiveNode.add(vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(0.08));
    return m;
  }

  /** Once a drawn frame. */
  update(dt: number) {
    if (this.state.step(dt)) this.state.crushed.forEach((v, k) => (this.slots[k].x = v));
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
