// The two mouths of the old culvert that carries the stream under the hill (5.9): a round arch of rough cut stones at each,
// a dark inside, spandrel courses and short wing walls that run back into the slope, and a turfed cap over them up to the
// ground, so the steep bank the ground has there is not seen. Always there: the hill is there in every mode. Render only.

import * as THREE from "three/webgpu";
import { HILL, MID_Z, STREAM, streamOffset } from "@keepfall/content";

/** The arch: half its opening, and where its half circle springs from (world y); its crown is 3 m over the water. */
export const ARCH_R = 2.7;
export const SPRING = STREAM.level + 0.3;
/** How far behind the face the dark inside is closed (m): in front of where the ground begins to climb. */
export const DARK_AT = 0.68;
/** Half the length of the face, wing walls and all. */
export const HALF_WALL = 6.5;
/** How far in front of where the ground closes the mouth's face stands (m). */
const PROUD = 0.7;
const FOOT = STREAM.level - 1.4;

/** A mouth: 1 faces +x (the hill's east foot), -1 faces -x. Its face's x, and the middle of the stream there. */
export function mouthAt(side: 1 | -1): { x: number; z: number } {
  const x = side > 0 ? HILL.culvert.from + PROUD : HILL.culvert.to - PROUD;
  return { x, z: MID_Z + streamOffset(x) };
}

/** The top of the walls at u metres from the middle (world y), and how far back from the face they stand there. */
const topAt = (u: number): number => {
  const a = Math.abs(u);
  return a <= 3.3 ? 3.55 : a <= 4.8 ? 3.55 - ((a - 3.3) / 1.5) * 0.85 : 2.7 - ((a - 4.8) / 1.7) * 1.0;
};
const backAt = (u: number): number => 0.14 + Math.max(0, Math.abs(u) - 3.4) * 0.55;

type RGB = readonly [number, number, number];
/** A place in a mouth's own measures: across (u, +z), up (world y), and back into the hill (d). */
type At = readonly [u: number, y: number, d: number];

const STONE: RGB = [0.165, 0.152, 0.124];
const MORTAR: RGB = [0.085, 0.077, 0.062];
const MOSS: RGB = [0.07, 0.12, 0.03];
const TURF: RGB = [0.092, 0.13, 0.028];
const EARTH: RGB = [0.14, 0.105, 0.06];
const BLACK: RGB = [0.003, 0.003, 0.004];

/** A number of its own (0..1) for whole numbers. */
const own = (a: number, b: number): number => {
  const h = Math.sin(a * 127.1 + b * 311.7 + 17.3) * 43758.5453;
  return h - Math.floor(h);
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function culvertGeometry(side: 1 | -1, groundAt: (x: number, z: number) => number): THREE.BufferGeometry {
  const mouth = mouthAt(side), pos: number[] = [], col: number[] = [];
  const world = (p: At): [number, number, number] => [mouth.x - side * p[2], p[1], mouth.z + p[0]];
  /** A triangle that faces the way `out` points (world). */
  const tri = (a: At, b: At, c: At, ca: RGB, cb: RGB, cc: RGB, out: readonly [number, number, number]) => {
    const A = world(a), B = world(b), C = world(c);
    const nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), ny = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), nz = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    const turn = nx * out[0] + ny * out[1] + nz * out[2] < 0;
    pos.push(...A, ...(turn ? C : B), ...(turn ? B : C));
    col.push(...ca, ...(turn ? cc : cb), ...(turn ? cb : cc));
  };
  const quad = (p: readonly At[], c: readonly RGB[], out: readonly [number, number, number]) => {
    tri(p[0], p[1], p[2], c[0], c[1], c[2], out);
    tri(p[0], p[2], p[3], c[0], c[2], c[3], out);
  };
  const front: [number, number, number] = [side, 0, 0];
  /** Mossy low down, by the water. */
  const weathered = (c: RGB, y: number, k: number): RGB => mix(c, MOSS, Math.max(0, Math.min(0.85, (STREAM.level + 1.35 - y) * (0.45 + k * 0.7))));
  /**
   * A rough stone of eight corners: four of its face (round it), four behind them. Its sides face away from its middle.
   * `deep`: how dark its far end is (a soffit going into the dark). The back face is never seen and is left out.
   */
  const stone = (face: readonly At[], back: readonly At[], tone: number, seed: number, deep = 0.75) => {
    const all = [...face, ...back], mid = all.reduce((s, p) => [s[0] + p[0] / 8, s[1] + p[1] / 8, s[2] + p[2] / 8], [0, 0, 0]);
    const m = world([mid[0], mid[1], mid[2]]);
    const paint = (p: At, k: number): RGB => {
      const c = weathered(STONE, p[1], own(seed, Math.round(p[0] * 7)));
      return [c[0] * k, c[1] * k, c[2] * k];
    };
    const faces: Array<[At[], number[]]> = [[[...face], [tone, tone, tone, tone]]];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      faces.push([[face[i], face[j], back[j], back[i]], [tone * 0.82, tone * 0.82, tone * deep, tone * deep]]);
    }
    for (const [p, k] of faces) {
      const f = world([(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2, (p[0][2] + p[2][2]) / 2]);
      quad(p, p.map((q, i) => paint(q, k[i])), [f[0] - m[0], f[1] - m[1], f[2] - m[2]]);
    }
  };
  /** A squared stone of a course, from u0 to u1, its top cut to the slope of the wall's top. */
  const block = (u0: number, u1: number, y0: number, y10: number, y11: number, d0: (u: number) => number, thick: number, seed: number, tone: number) => {
    const j = (k: number) => (own(seed, k) - 0.5) * 0.06;
    const face: At[] = [[u0 + j(1), y0 + j(2), d0(u0) + j(3)], [u1 + j(4), y0 + j(5), d0(u1) + j(6)], [u1 + j(7), y11 + j(8), d0(u1) + j(9)], [u0 + j(10), y10 + j(11), d0(u0) + j(12)]];
    stone(face, face.map((p) => [p[0], p[1], p[2] + thick] as At), tone, seed);
  };

  // The arch: thirteen voussoirs with ragged backs, and the keystone proud of them.
  const N = 13, rim = (a: number, r: number, d: number): At => [-Math.cos(a) * r, SPRING + Math.sin(a) * r, d];
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI + 0.008, a1 = ((i + 1) / N) * Math.PI - 0.008, key = i === (N - 1) / 2;
    const r0 = key ? 3.72 : 3.28 + own(i, 1) * 0.24, r1 = key ? 3.72 : 3.28 + own(i, 2) * 0.24, d = key ? -0.13 : (own(i, 3) - 0.5) * 0.07;
    const face = [rim(a0, ARCH_R, d), rim(a1, ARCH_R, d), rim(a1, r1, d), rim(a0, r0, d)];
    stone(face, [rim(a0, ARCH_R, DARK_AT), rim(a1, ARCH_R, DARK_AT), rim(a1, r1, 0.5), rim(a0, r0, 0.5)], key ? 1.22 : 0.92 + own(i, 4) * 0.28, i + 1, 0.14);
    // Dark in the joints behind.
    quad([rim((i / N) * Math.PI, ARCH_R + 0.03, 0.1), rim(((i + 1) / N) * Math.PI, ARCH_R + 0.03, 0.1), rim(((i + 1) / N) * Math.PI, 3.25, 0.1), rim((i / N) * Math.PI, 3.25, 0.1)], [MORTAR, MORTAR, MORTAR, MORTAR], front);
  }
  // The jambs under its springing.
  for (const s of [-1, 1]) {
    const high = (SPRING - FOOT) / 3;
    for (let k = 0; k < 3; k++) {
      const wide = 3.35 + (k % 2) * 0.28, u0 = Math.min(s * ARCH_R, s * wide), u1 = Math.max(s * ARCH_R, s * wide), y0 = FOOT + k * high, y1 = y0 + high - 0.03;
      const face: At[] = [[u0, y0, 0], [u1, y0, 0], [u1, y1, 0], [u0, y1, 0]];
      stone(face, face.map((p) => [p[0], p[1], Math.abs(p[0]) < ARCH_R + 0.1 ? DARK_AT : 0.5] as At), 0.95 + own(k, s + 3) * 0.2, 40 + k + s, 0.2);
    }
  }
  // The dark inside.
  for (let i = 0; i < 12; i++) tri([0, SPRING, DARK_AT], rim((i / 12) * Math.PI, ARCH_R + 0.12, DARK_AT), rim(((i + 1) / 12) * Math.PI, ARCH_R + 0.12, DARK_AT), BLACK, BLACK, BLACK, front);
  quad([[-ARCH_R - 0.12, FOOT - 0.3, DARK_AT], [ARCH_R + 0.12, FOOT - 0.3, DARK_AT], [ARCH_R + 0.12, SPRING, DARK_AT], [-ARCH_R - 0.12, SPRING, DARK_AT]], [BLACK, BLACK, BLACK, BLACK], front);

  // Behind the courses of the face, something to be seen in their joints: from the arch, or the foot, to the top.
  const across = [-HALF_WALL, -5.65, -4.8, -4.05, -3.4, -2.9, -2.2, -1.5, -0.75, 0, 0.75, 1.5, 2.2, 2.9, 3.4, 4.05, 4.8, 5.65, HALF_WALL];
  const under = (u: number) => (Math.abs(u) < 3.05 ? SPRING + Math.sqrt(3.05 * 3.05 - u * u) : Math.abs(u) <= 3.4 ? SPRING : FOOT);
  for (let i = 0; i + 1 < across.length; i++) {
    const a = across[i], b = across[i + 1], m = (a + b) / 2;
    const low = (u: number) => (Math.abs(m) > 3.4 ? FOOT : under(u));
    quad([[a, low(a), backAt(a) + 0.24], [b, low(b), backAt(b) + 0.24], [b, topAt(b) - 0.05, backAt(b) + 0.24], [a, topAt(a) - 0.05, backAt(a) + 0.24]], [MORTAR, MORTAR, MORTAR, MORTAR], front);
  }
  // The courses: spandrels over the arch and the wing walls beside it. Each stretch is laid by itself, so no stone is bent
  // round the corner where a wing begins, and over the arch each course ends where the voussoirs cover it.
  const COURSE = 0.62, RIM = 3.02;
  for (let row = 0, y = FOOT; y < 3.4; row++, y += COURSE) {
    const up = Math.max(0, y - SPRING), half = y + COURSE <= SPRING ? 3.25 : up < RIM ? Math.sqrt(RIM * RIM - up * up) : 0;
    const spans: Array<[number, number]> = [[-HALF_WALL, -3.4]];
    if (half === 0) spans.push([-3.4, 3.4]);
    else if (half < 3.4) spans.push([-3.4, -half], [half, 3.4]);
    spans.push([3.4, HALF_WALL]);
    spans.forEach(([a, b], k) => {
      const many = Math.max(1, Math.round((b - a) / 1.3));
      // Joints not over joints: each course shifts its own.
      const joint = (n: number) => (n <= 0 ? a : n >= many ? b : a + ((n + (own(row * 7 + k, n) - 0.5) * 0.55) * (b - a)) / many);
      for (let n = 0; n < many; n++) {
        const u0 = joint(n) + 0.02, u1 = joint(n + 1) - 0.02, seed = 100 + row * 31 + k * 7 + n;
        const y10 = Math.min(y + COURSE - 0.04, topAt(u0) - 0.03), y11 = Math.min(y + COURSE - 0.04, topAt(u1) - 0.03);
        if (u1 - u0 < 0.12 || Math.max(y10, y11) - y < 0.06) continue;
        // Not where it would be under the ground.
        const mid = (u0 + u1) / 2, before = world([mid, 0, backAt(mid) - 0.25]);
        if (groundAt(before[0], before[2]) > Math.max(y10, y11) + 0.1) continue;
        block(u0, u1, y, Math.max(y, y10), Math.max(y, y11), backAt, 0.4, seed, 0.8 + own(row, n + 31 + k) * 0.4);
      }
    });
  }
  // Coping stones along the top.
  const caps = [-HALF_WALL, -5.65, -4.8, -4.05, -3.3, -2.3, -1.25, -0.2, 0.9, 1.95, 3.3, 4.05, 4.8, 5.65, HALF_WALL];
  for (let i = 0; i + 1 < caps.length; i++) {
    const u0 = caps[i] + 0.02, u1 = caps[i + 1] - 0.02, seed = 300 + i, t0 = topAt(u0), t1 = topAt(u1), j = (own(seed, 1) - 0.5) * 0.06;
    const face: At[] = [[u0, t0 - 0.08, backAt(u0) - 0.12], [u1, t1 - 0.08, backAt(u1) - 0.12], [u1, t1 + 0.17 + j, backAt(u1) - 0.1], [u0, t0 + 0.17 - j, backAt(u0) - 0.1]];
    stone(face, face.map((p) => [p[0], p[1], p[2] + 0.6] as At), 1.05 + own(seed, 2) * 0.22, seed);
  }
  // The turfed cap, from behind the coping up to where the ground has come to its own height.
  const ROWS = 4;
  const cap = (i: number, k: number): { at: At; c: RGB } => {
    const u = across[i], t = k / ROWS, d = backAt(u) + 0.35 + t * (2.75 - 0.35), uu = u * (1 + t * 0.05);
    const w = world([uu, 0, d]), ground = groundAt(w[0], w[2]) + 0.05;
    const back = world([u * 1.05, 0, backAt(u) + 2.75]), end = groundAt(back[0], back[2]) + 0.05;
    // (At the wings' ends it goes down into the ground, so that no flap of it stands out over the slope.)
    const edge = i === 0 || i === across.length - 1;
    const y = k === ROWS ? end - 0.12 : edge && k ? ground - 0.25 : Math.max(topAt(u) + 0.04 + (end - topAt(u)) * t, k ? ground : -9);
    const c = mix(k < 1 ? EARTH : TURF, TURF, own(i + 5, k)), shade = 0.82 + own(k, i + 9) * 0.3;
    return { at: [uu, y, d], c: [c[0] * shade, c[1] * shade, c[2] * shade] };
  };
  const turfed = pos.length / 3;
  for (let i = 0; i + 1 < across.length; i++) {
    for (let k = 0; k < ROWS; k++) {
      const p = [cap(i, k), cap(i + 1, k), cap(i + 1, k + 1), cap(i, k + 1)];
      quad(p.map((q) => q.at), p.map((q) => q.c), [0, 1, 0]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  smooth(g, turfed);
  return g;
}

/** The turf is one rolling skin, not facets: from vertex `from` on, those at the same place take one normal, leant towards the sky. */
function smooth(g: THREE.BufferGeometry, from: number) {
  const p = g.attributes.position, n = g.attributes.normal, sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
  for (let i = from; i < p.count; i++) {
    const k = key(i), v = sum.get(k) ?? new THREE.Vector3(0, 0, 0);
    sum.set(k, v.add(new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i))));
  }
  for (const v of sum.values()) v.normalize().add(new THREE.Vector3(0, 0.8, 0)).normalize();
  for (let i = from; i < p.count; i++) {
    const v = sum.get(key(i))!;
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

export class Culvert {
  readonly root = new THREE.Group();

  /** `mat` is the wagons' (painted colours, worn and lit). */
  constructor(mat: THREE.Material, groundAt: (x: number, z: number) => number) {
    this.root.name = "culvert";
    for (const side of [1, -1] as const) {
      const m = new THREE.Mesh(culvertGeometry(side, groundAt), mat);
      m.name = side > 0 ? "culvert-east" : "culvert-west";
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
    }
  }

  dispose() {
    for (const m of this.root.children) (m as THREE.Mesh).geometry.dispose();
  }
}
