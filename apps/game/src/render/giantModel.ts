// What a giant looks like (phase 5, 5.4): fifteen heaps of old stone, one to each body the physics has of him (content
// giants.ts), cut the way the valley's rocks are. Moss where the rain lies on him, turf and a birch on his shoulders, ivy for
// a beard, two small patient eyes, and a cloth in his lord's colour, which is the only thing about him anybody ever asked him
// to wear. Colours are painted on the pieces; the material adds weather and light. Render only.
//
// Each part is in its body's own frame: its middle at 0, y up, +z the way he faces, +x to his left.

import * as THREE from "three/webgpu";
import { abs, attribute, color, float, fwidth, length, max, mix, normalGeometry, normalWorld, positionGeometry, smoothstep, texture, vec2, vec3, vertexColor } from "three/tsl";
import { Limb } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { fittedStone } from "./rockShapes";
import { mergeGeometries } from "./geometry";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

type Geo = THREE.BufferGeometry;
type P3 = readonly [number, number, number];

/** Colours, linear. */
const STONE: P3 = [0.17, 0.163, 0.148];
const DARK: P3 = [0.05, 0.047, 0.043];
const GRASS: P3 = [0.085, 0.135, 0.022];
const IVY: P3 = [0.045, 0.085, 0.02];
const ROPE: P3 = [0.27, 0.19, 0.095];
const BARK: P3 = [0.55, 0.53, 0.48];

const chance = (a: number, b: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** Give a geometry one colour (each corner a touch lighter or darker) and say how much moss it may grow. */
function dress(g: Geo, c: P3, moss: number, vary = 0.08, seed = 1): Geo {
  const n = g.attributes.position.count, col = new Float32Array(n * 3), m = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const k = 1 + (chance(i, seed) - 0.5) * 2 * vary;
    col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
    m[i] = moss;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aMoss", new THREE.BufferAttribute(m, 1));
  g.deleteAttribute("uv");
  return g.index ? g : g;
}

interface Rock {
  at: P3;
  h: P3;
  seed: number;
  cuts?: number;
  wear?: number;
  square?: number;
  turn?: P3;
  tone?: number;
  moss?: number;
}

/** One stone of him. Every face has its own shade, as if it had weathered by itself. */
function rock(r: Rock): Geo {
  const s = fittedStone(r.seed, r.h[0], r.h[1], r.h[2], r.cuts ?? 14, r.wear ?? 0.055, r.square ?? 0.5), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.nor, 3));
  g.setIndex(s.idx);
  const tone = (r.tone ?? 1) * (0.88 + chance(r.seed, 3) * 0.26), warm = chance(r.seed, 9) - 0.5;
  const n = s.pos.length / 3, col = new Float32Array(n * 3), m = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const face = Math.round(s.nor[i * 3] * 7) * 3 + Math.round(s.nor[i * 3 + 1] * 7) * 17 + Math.round(s.nor[i * 3 + 2] * 7) * 31;
    // Darker underneath and low down in itself, where it never dries.
    const low = 0.86 + 0.14 * Math.min(1, Math.max(0, s.pos[i * 3 + 1] / r.h[1] * 0.5 + 0.7));
    const k = tone * low * (0.9 + chance(face, r.seed) * 0.2);
    col.set([STONE[0] * k * (1 + warm * 0.1), STONE[1] * k, STONE[2] * k * (1 - warm * 0.12)], i * 3);
    m[i] = r.moss ?? 1;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("aMoss", new THREE.BufferAttribute(m, 1));
  if (r.turn) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(r.turn[0], r.turn[1], r.turn[2])));
  g.translate(r.at[0], r.at[1], r.at[2]);
  return g;
}

/** A thin thing from a to b that tapers. */
function spike(a: P3, b: P3, r0: number, r1: number, c: P3, seg = 4, moss = 0): Geo {
  const p = new THREE.Vector3(...a), q = new THREE.Vector3(...b), d = q.clone().sub(p), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, seg, 1);
  g.translate(0, l / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.multiplyScalar(1 / l)));
  g.translate(p.x, p.y, p.z);
  return dress(g, c, moss, 0.14, l * 91 + a[0] * 7);
}

/** A tussock. */
function tuft(at: P3, h: number, n: number, seed: number, c: P3 = GRASS): Geo[] {
  return Array.from({ length: n }, (_, i) => {
    const a = i * 2.4 + seed, out = 0.25 + 0.5 * chance(i, seed), t = h * (0.6 + 0.6 * chance(i, seed + 2)), k = 0.75 + chance(i, seed + 5) * 0.7;
    return spike([at[0] + Math.cos(a) * 0.05, at[1] - 0.03, at[2] + Math.sin(a) * 0.05], [at[0] + Math.cos(a) * out * t, at[1] + t, at[2] + Math.sin(a) * out * t], 0.028, 0.002, [c[0] * k, c[1] * k, c[2] * k], 3);
  });
}

/** A few leaves in a clump. */
function leaves(at: P3, r: number, c: P3, seed: number): Geo {
  const g = new THREE.IcosahedronGeometry(r, 0), p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = 0.72 + 0.5 * chance(Math.round(p.getX(i) * 40) + Math.round(p.getY(i) * 40) * 3 + Math.round(p.getZ(i) * 40) * 7, seed);
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  g.translate(at[0], at[1], at[2]);
  return dress(g, c, 0, 0.18, seed);
}

/** The birch that has seeded itself on his shoulder. */
function birch(at: P3): Geo[] {
  const out: Geo[] = [], top: P3 = [at[0] + 0.24, at[1] + 1.75, at[2] - 0.12], mid: P3 = [at[0] + 0.05, at[1] + 0.85, at[2] - 0.02];
  out.push(spike(at, mid, 0.062, 0.046, BARK, 6), spike(mid, top, 0.046, 0.016, BARK, 5));
  for (let i = 0; i < 5; i++) {
    const y = 0.3 + i * 0.24, x = at[0] + 0.05 * (y / 0.85);
    out.push(dress(new THREE.BoxGeometry(0.1, 0.02, 0.1).translate(x, at[1] + y, at[2]), DARK, 0));
  }
  const sprig = (a: P3, b: P3, r: number, i: number) => {
    out.push(spike(a, b, 0.018, 0.006, [0.2, 0.15, 0.1], 3));
    const y = 0.75 + chance(i, 4) * 0.6;
    out.push(leaves(b, r, [0.2 * y, 0.21 * y, 0.03], i));
  };
  sprig(mid, [mid[0] - 0.42, mid[1] + 0.4, mid[2] + 0.18], 0.25, 1);
  sprig([mid[0] + 0.05, mid[1] + 0.25, mid[2]], [mid[0] + 0.5, mid[1] + 0.55, mid[2] - 0.24], 0.27, 2);
  sprig([mid[0] + 0.1, mid[1] + 0.5, mid[2]], [mid[0] - 0.16, mid[1] + 0.86, mid[2] - 0.32], 0.24, 3);
  sprig([top[0] - 0.05, top[1] - 0.2, top[2]], [top[0] + 0.06, top[1] + 0.12, top[2] + 0.16], 0.29, 4);
  sprig(mid, [mid[0] + 0.28, mid[1] + 0.18, mid[2] + 0.4], 0.2, 5);
  return out;
}

const all = (list: Geo[]): Geo => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)))!;
/** The same on his other side. */
const other = (r: Rock, seed: number): Rock => ({ ...r, seed: r.seed + seed, at: [-r.at[0], r.at[1], r.at[2]], turn: r.turn ? [r.turn[0], -r.turn[1], -r.turn[2]] : undefined });

function pelvis(): Geo {
  const out = [
    rock({ at: [0, -0.02, 0], h: [0.98, 0.5, 0.66], seed: 11, cuts: 18, square: 0.6 }),
    rock({ at: [0.55, 0.2, -0.18], h: [0.5, 0.42, 0.5], seed: 12, cuts: 12 }),
    rock({ at: [-0.52, 0.18, -0.14], h: [0.5, 0.4, 0.52], seed: 13, cuts: 12 }),
    rock({ at: [0, -0.42, 0.05], h: [0.42, 0.24, 0.4], seed: 14, cuts: 10, tone: 0.85 }),
  ];
  // A rope for a belt, twice round.
  for (const [y, k] of [[0.08, 1], [-0.06, 1.02]] as const) {
    const n = 20;
    for (let i = 0; i < n; i++) {
      const p = (t: number): P3 => [Math.sin(t) * 1.06 * k, y + Math.sin(t * 3 + y * 9) * 0.02, Math.cos(t) * 0.78 * k];
      out.push(spike(p((i / n) * Math.PI * 2), p(((i + 1.05) / n) * Math.PI * 2), 0.062, 0.062, ROPE, 5));
    }
  }
  for (const x of [0.2, 0.3]) out.push(spike([x, 0.02, 0.8], [x + 0.08, -0.72, 0.86], 0.05, 0.035, ROPE, 5));
  return all(out);
}

function chest(): Geo {
  const out = [
    rock({ at: [0, -0.02, 0.02], h: [1.36, 0.98, 0.88], seed: 21, cuts: 22, square: 0.62, wear: 0.075 }),
    // Shoulders like two boulders somebody has rolled up there, and the hump of his back between them.
    rock({ at: [1.32, 0.62, -0.02], h: [0.74, 0.66, 0.72], seed: 22, cuts: 16 }),
    rock({ at: [-1.32, 0.58, 0], h: [0.76, 0.7, 0.7], seed: 23, cuts: 16 }),
    rock({ at: [0.1, 0.78, -0.42], h: [1.02, 0.58, 0.62], seed: 24, cuts: 16 }),
    rock({ at: [-0.32, 0.12, 0.62], h: [0.74, 0.56, 0.42], seed: 25, cuts: 13, tone: 1.06 }),
    rock({ at: [0.5, 0.2, 0.6], h: [0.62, 0.5, 0.4], seed: 26, cuts: 13, tone: 1.02 }),
    // His belly.
    rock({ at: [0.02, -0.82, 0.12], h: [0.98, 0.5, 0.76], seed: 27, cuts: 16, tone: 0.95 }),
    rock({ at: [0, 0.96, 0.12], h: [0.46, 0.24, 0.42], seed: 28, cuts: 10 }),
  ];
  // What has settled on him: turf on both shoulders, and on the left one a birch.
  out.push(rock({ at: [1.34, 1.16, -0.06], h: [0.56, 0.16, 0.52], seed: 31, cuts: 9, wear: 0.05, moss: 3 }), rock({ at: [-1.36, 1.17, -0.02], h: [0.5, 0.14, 0.48], seed: 32, cuts: 9, wear: 0.05, moss: 3 }), rock({ at: [0.05, 1.26, -0.5], h: [0.74, 0.14, 0.42], seed: 33, cuts: 9, wear: 0.05, moss: 3 }));
  for (const [x, y, z, h, s] of [[1.6, 1.25, 0.2, 0.34, 1], [1.05, 1.27, -0.3, 0.3, 2], [-1.6, 1.26, -0.2, 0.36, 3], [-1.15, 1.27, 0.2, 0.28, 4], [-0.35, 1.36, -0.6, 0.34, 5], [0.45, 1.36, -0.45, 0.3, 6], [-1.42, 1.28, 0.05, 0.26, 7], [1.74, 1.2, -0.25, 0.26, 8]] as const) out.push(...tuft([x, y, z], h, 6, s));
  out.push(...birch([1.3, 1.24, -0.2]));
  // Ferns down his back, and three mushrooms he does not know about.
  for (let i = 0; i < 9; i++) {
    const x = -0.8 + i * 0.2, y = 1.12 - Math.abs(i - 4) * 0.05;
    out.push(spike([x, y, -0.86], [x + (chance(i, 1) - 0.5) * 0.3, y - 0.35 - chance(i, 2) * 0.4, -1.12 - chance(i, 3) * 0.12], 0.05, 0.006, IVY, 3));
  }
  for (const [x, z, k] of [[-1.72, 0.12, 1], [-1.64, 0.24, 0.7], [-1.8, 0.22, 0.55]] as const) {
    const cap = new THREE.ConeGeometry(0.13 * k, 0.11 * k, 7).translate(x, 1.22 + 0.2 * k, z);
    out.push(spike([x, 1.18, z], [x, 1.22 + 0.17 * k, z], 0.035 * k, 0.03 * k, [0.5, 0.46, 0.38], 5), dress(cap, [0.42, 0.09, 0.035], 0));
  }
  return all(out);
}

function head(): Geo {
  const out = [
    rock({ at: [0, 0.06, -0.04], h: [0.58, 0.68, 0.6], seed: 41, cuts: 20, square: 0.62, wear: 0.06 }),
    // Brows that fall away at their outer ends, nose, cheeks, jaw: a face the weather made, and a kind one, if a little put upon.
    rock({ at: [0.29, 0.245, 0.49], h: [0.33, 0.12, 0.2], seed: 42, cuts: 9, square: 0.7, tone: 1.05, turn: [0, 0.12, -0.3] }),
    rock({ at: [-0.29, 0.25, 0.49], h: [0.33, 0.125, 0.2], seed: 142, cuts: 9, square: 0.7, tone: 1.03, turn: [0, -0.12, 0.26] }),
    rock({ at: [0, 0.38, 0.4], h: [0.4, 0.16, 0.2], seed: 143, cuts: 9, square: 0.6, tone: 0.98 }),
    rock({ at: [0.01, -0.07, 0.62], h: [0.15, 0.27, 0.2], seed: 43, cuts: 8, square: 0.55, turn: [-0.18, 0, 0], tone: 1.1, moss: 0.4 }),
    rock({ at: [0.33, -0.16, 0.45], h: [0.2, 0.2, 0.17], seed: 44, cuts: 8, tone: 1.04, moss: 0.5 }),
    rock({ at: [-0.33, -0.16, 0.45], h: [0.2, 0.19, 0.17], seed: 45, cuts: 8, tone: 1.02, moss: 0.5 }),
    rock({ at: [0, -0.52, 0.2], h: [0.44, 0.24, 0.42], seed: 46, cuts: 12, square: 0.7, tone: 0.98 }),
    rock({ at: [0.56, 0, -0.02], h: [0.12, 0.24, 0.17], seed: 47, cuts: 7 }),
    rock({ at: [-0.56, 0.02, -0.02], h: [0.12, 0.23, 0.17], seed: 48, cuts: 7 }),
    rock({ at: [0, 0.7, -0.08], h: [0.42, 0.12, 0.42], seed: 49, cuts: 9, wear: 0.04, moss: 3 }),
  ];
  for (const s of [-1, 1]) {
    // Two hollows (and something in them that looks out: eyesGeometry).
    out.push(dress(new THREE.IcosahedronGeometry(0.14, 1).scale(1.1, 0.86, 0.5).translate(s * 0.245, 0.05, 0.54), DARK, 0, 0));
    // A lid over each, half down.
    out.push(rock({ at: [s * 0.245, 0.105, 0.575], h: [0.12, 0.045, 0.1], seed: 150 + s, cuts: 5, square: 0.8, wear: 0.015, tone: 0.9, moss: 0, turn: [0.25, 0, -s * 0.22] }));
  }
  // His mouth: a crack, a little down at one end.
  out.push(dress(new THREE.BoxGeometry(0.42, 0.04, 0.1).rotateZ(0.07).translate(0.01, -0.345, 0.575), DARK, 0, 0));
  // A beard of ivy, and grass for hair.
  for (let i = 0; i < 46; i++) {
    const a = (((i * 0.618) % 1) - 0.5) * 2.7, row = i % 3, x = Math.sin(a) * (0.5 - row * 0.03), z = 0.14 + Math.cos(a) * (0.5 - row * 0.03), l = 0.3 + 0.5 * (1 - Math.abs(a) / 1.7) + chance(i, 7) * 0.22, k = 0.6 + chance(i, 8) * 1.1;
    const y = -0.42 - row * 0.09 + chance(i, 5) * 0.06, c: P3 = [IVY[0] * k, IVY[1] * k, IVY[2] * k], mid: P3 = [x * 1.02 + (chance(i, 6) - 0.5) * 0.08, y - l * 0.5, z * 1.03 + 0.05];
    out.push(spike([x, y, z], mid, 0.022, 0.04, c, 4), spike(mid, [x * 0.7 + (chance(i, 6) - 0.5) * 0.16, y - l * 1.15, z * 0.86 + 0.08], 0.04, 0.004, c, 4));
    out.push(leaves([mid[0] * 1.03, mid[1] + 0.06 + chance(i, 2) * 0.1, mid[2] + 0.03], 0.06 + chance(i, 9) * 0.045, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.4], i));
  }
  for (let i = 0; i < 6; i++) out.push(...tuft([Math.sin(i * 2.1) * 0.3, 0.79, -0.08 + Math.cos(i * 2.1) * 0.28], 0.3, 5, 40 + i));
  return all(out);
}

/** Where his eyes are in his head: they blink, so they are pieces of their own, and when he has fallen they are not there. */
export const EYES: readonly P3[] = [[0.24, 0.045, 0.6], [-0.24, 0.045, 0.6]];
export function eyeGeometry(): Geo {
  return all([dress(new THREE.IcosahedronGeometry(0.07, 1), [1, 0.56, 0.13], 0, 0), dress(new THREE.IcosahedronGeometry(0.032, 1).translate(0, 0.004, 0.052), DARK, 0, 0)]);
}

const upperArm: Rock[] = [
  { at: [0.02, 0.32, 0], h: [0.44, 0.5, 0.44], seed: 51, cuts: 13 },
  { at: [0, -0.34, 0.02], h: [0.4, 0.5, 0.4], seed: 52, cuts: 13 },
];
const lowerArm: Rock[] = [
  { at: [0, 0.62, 0.02], h: [0.4, 0.34, 0.42], seed: 61, cuts: 11, tone: 1.04 },
  { at: [0.02, 0.06, 0], h: [0.5, 0.58, 0.5], seed: 62, cuts: 15 },
  { at: [0, -0.52, 0.02], h: [0.42, 0.42, 0.44], seed: 63, cuts: 12 },
];
/** A hand, hanging: the palm towards his leg, three fingers and a thumb. */
const hand: Rock[] = [
  { at: [0.02, 0.18, 0], h: [0.33, 0.36, 0.42], seed: 71, cuts: 12, square: 0.65 },
  ...[-0.27, 0, 0.27].flatMap((z, i): Rock[] => [
    { at: [0.02, -0.2, z], h: [0.17, 0.22, 0.135], seed: 72 + i, cuts: 7, square: 0.7, wear: 0.03, moss: 0.3 },
    { at: [-0.05, -0.49, z * 1.02], h: [0.15, 0.2, 0.12], seed: 75 + i, cuts: 7, square: 0.7, wear: 0.03, turn: [0, 0, 0.28], moss: 0.2 },
  ]),
  { at: [-0.12, 0.02, 0.4], h: [0.14, 0.25, 0.14], seed: 79, cuts: 7, square: 0.7, wear: 0.03, turn: [0.4, 0, 0.2], moss: 0.3 },
];
const thigh: Rock[] = [
  { at: [0.02, 0.3, 0], h: [0.54, 0.6, 0.56], seed: 81, cuts: 15 },
  { at: [0, -0.4, 0.02], h: [0.47, 0.52, 0.48], seed: 82, cuts: 14 },
];
const shin: Rock[] = [
  // The knee, then a calf like a milestone.
  { at: [0, 0.62, 0.14], h: [0.4, 0.34, 0.4], seed: 91, cuts: 11, tone: 1.06 },
  { at: [0, 0.02, -0.02], h: [0.48, 0.62, 0.5], seed: 92, cuts: 15 },
  { at: [0, -0.56, 0], h: [0.44, 0.34, 0.46], seed: 93, cuts: 11, tone: 0.92 },
];
const foot: Rock[] = [
  { at: [0, 0.02, -0.12], h: [0.48, 0.27, 0.62], seed: 101, cuts: 12, square: 0.75, tone: 0.9 },
  { at: [0, 0.16, -0.26], h: [0.38, 0.26, 0.38], seed: 102, cuts: 10, tone: 0.94 },
  ...[-0.31, 0, 0.31].map((x, i): Rock => ({ at: [x, -0.06, 0.56 - Math.abs(x) * 0.2], h: [0.17, 0.19, 0.25], seed: 103 + i, cuts: 8, square: 0.75, wear: 0.035, tone: 0.92, moss: 0.4 })),
];

/** The fifteen parts of him (Limb order). */
export function giantGeometry(limb: Limb): Geo {
  const both = (list: Rock[], left: boolean, seed: number) => all(list.map((r) => rock(left ? r : other(r, seed))));
  switch (limb) {
    case Limb.Pelvis:
      return pelvis();
    case Limb.Chest:
      return chest();
    case Limb.Head:
      return head();
    case Limb.UpperArmL:
    case Limb.UpperArmR:
      return both(upperArm, limb === Limb.UpperArmL, 300);
    case Limb.LowerArmL:
    case Limb.LowerArmR:
      return both(lowerArm, limb === Limb.LowerArmL, 310);
    case Limb.HandL:
    case Limb.HandR:
      return both(hand, limb === Limb.HandL, 320);
    case Limb.ThighL:
    case Limb.ThighR:
      return both(thigh, limb === Limb.ThighL, 330);
    case Limb.ShinL:
    case Limb.ShinR:
      return both(shin, limb === Limb.ShinL, 340);
    default:
      return both(foot, limb === Limb.FootL, 350);
  }
}

/** A strip of cloth along these points, so wide, its lower end torn. `lean` turns its width: the way across it at each point. */
function strip(points: P3[], across: P3[], width: number[], torn: boolean): Geo {
  const pos: number[] = [], idx: number[] = [], cols = 6;
  points.forEach((p, i) => {
    for (let k = 0; k <= cols; k++) {
      const t = (k / cols - 0.5) * width[i], a = across[i], last = torn && i === points.length - 1;
      const fold = Math.sin(k * 1.9 + i * 0.7) * 0.035 * Math.min(1, i / 2);
      pos.push(p[0] + a[0] * t, p[1] + a[1] * t - (last ? (k & 1 ? 0.16 : 0) + chance(k, i) * 0.1 : 0), p[2] + a[2] * t + fold);
    }
    if (!i) return;
    for (let k = 0; k < cols; k++) {
      const a = (i - 1) * (cols + 1) + k, b = i * (cols + 1) + k;
      idx.push(a, b, a + 1, a + 1, b, b + 1, a, a + 1, b, a + 1, b + 1, b);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return dress(flat, [1, 1, 1], 0, 0.05, 5);
}

/** His cloths, white (the colour is his lord's, by the instance): the sash over his chest, and the one that hangs from his belt before and behind. */
export function clothGeometry(which: "sash" | "apron"): Geo {
  if (which === "sash") {
    // Over the left shoulder, down across the front, under the right arm and up the back.
    const front: P3[] = [[0.98, 1.36, 0.12], [0.9, 1.1, 0.76], [0.66, 0.72, 1.1], [0.32, 0.36, 1.22], [-0.12, 0.0, 1.24], [-0.66, -0.46, 1.1], [-1.12, -0.82, 0.7], [-1.42, -0.92, 0.02]];
    const back: P3[] = [[0.98, 1.36, 0.1], [0.88, 1.36, -0.72], [0.62, 0.96, -1.16], [0.3, 0.6, -1.2], [-0.16, 0.16, -1.12], [-0.72, -0.38, -1.04], [-1.16, -0.8, -0.66], [-1.42, -0.92, 0.04]];
    const lean = (s: P3[]): P3[] => s.map((p, i) => {
      const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      return i === 0 ? [1, 0, 0] : [-dy / l, dx / l, 0];
    });
    const w = front.map(() => 0.44);
    return all([strip(front, lean(front), w, false), strip(back, lean(back), w, false)]);
  }
  const fall = (z: number, out: number): P3[] => [0.06, -0.3, -0.72, -1.14, -1.5].map((y, i) => [0, y, z + out * [0, 0.07, 0.1, 0.09, 0.06][i]] as P3);
  const wide = [1.02, 1.08, 1.12, 1.1, 1.02], x: P3[] = wide.map(() => [1, 0, 0]);
  return all([strip(fall(0.84, 1), x, wide, true), strip(fall(-0.84, -1), x, wide, true)]);
}

/**
 * Old stone that has stood out in the rain: every face its own grey, moss wherever water lies, lichen in rounds. Where he has
 * been struck he is cracked (`aCrack`, 0 to 1, one for each instance): dark lines that open, and the clean stone beside them.
 */
export function giantMaterial(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "giant";
  // (The pieces' own places, not the world's: what is painted on him goes where he goes.)
  const P: N = positionGeometry, moss: N = attribute("aMoss", "float"), crack: N = attribute("aCrack", "float");
  const big: N = texture(noise, vec2(P.x.mul(0.31).add(P.y.mul(0.17)), P.z.mul(0.33).add(P.y.mul(0.23)))).r;
  const fine: N = texture(noise, vec2(P.x.mul(1.3).add(P.z.mul(0.7)), P.y.mul(1.5).sub(P.z.mul(0.4)))).g;
  const spots: N = texture(noise, vec2(P.z.mul(0.34).sub(P.y.mul(0.22)), P.x.mul(0.36).add(P.y.mul(0.2)))).b;
  const other: N = texture(noise, vec2(P.x.mul(0.19).sub(P.z.mul(0.13)).add(0.37), P.y.mul(0.21).add(P.z.mul(0.11)).add(0.61))).r;
  const base: N = (vertexColor() as N).rgb;
  // Rough all over, with veins where two noises agree, and pale rounds of lichen.
  const vein: N = smoothstep(0.035, 0.0, abs(big.sub(fine.mul(0.35)).sub(0.33))).mul(0.45);
  const grey: N = base.mul(fine.mul(0.62).add(0.66)).mul(float(1).sub(vein.mul(moss.min(1.0))));
  const lichen: N = smoothstep(0.7, 0.8, spots).mul(smoothstep(0.0, 0.5, moss)).mul(0.38);
  const aged: N = mix(grey, vec3(0.34, 0.33, 0.24), lichen);
  // Moss: on what looks up as he stands, more where there is more of it to begin with, and it creeps down over the edges.
  const up: N = normalGeometry.y.add(big.sub(0.5).mul(0.9)).add(fine.sub(0.5).mul(0.35));
  const cover: N = smoothstep(0.28, 0.72, up.add(moss.sub(1).max(0.0).mul(0.6))).mul(smoothstep(0.0, 0.9, moss));
  const green: N = mix(vec3(0.045, 0.075, 0.014), vec3(0.14, 0.185, 0.035), fine.mul(0.8).add(big.mul(0.35)));
  const grown: N = mix(aged, green, cover.mul(0.92));
  // The cracks run where two slow noises pass their middles; beside them the moss is off and the stone is new. How far a spot is
  // from the nearest is reckoned in metres (what the noise differs by, over how fast it changes there), so a crack is as narrow
  // where the noise lies flat as where it is steep. The second set opens only once he has taken a good deal.
  const near: N = length(fwidth(P)).max(1e-5);
  const from = (n: N): N => abs(n.sub(0.5)).div(fwidth(n).div(near).max(0.35));
  const run: N = from(big).min(from(other).add(smoothstep(0.75, 0.35, crack)));
  const wide: N = crack.mul(0.03).add(0.006), hit: N = smoothstep(0.02, 0.12, crack);
  const open: N = smoothstep(wide, wide.mul(0.35), run).mul(hit), fresh: N = smoothstep(wide.mul(4.5), wide.mul(1.2), run).mul(smoothstep(0.05, 0.4, crack)).mul(0.7);
  const col: N = mix(mix(grown, vec3(0.36, 0.34, 0.3), max(fresh, 0)), vec3(0.018, 0.016, 0.014), max(open, 0));
  m.colorNode = col;
  const top: N = smoothstep(-0.4, 0.9, normalWorld.y).mul(0.5).add(0.5);
  m.emissiveNode = col.mul(WEATHER.air).mul(0.12).mul(top).add(color(0x000000));
  m.roughnessNode = float(0.93);
  m.metalness = 0;
  applyCloudShadow(m, { snow: true, fire: 0.12 });
  return m;
}
