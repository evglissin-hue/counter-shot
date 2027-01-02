// The carpentry of the machines of rope and spring (5.5): the springald on its
// foot, the harpoon on its sledge, a bolt and a dart, in the same worn timber
// and iron as the guns and the engines, and a great deal of hemp. Both are the
// same bow twice: two arms in two skeins of twisted rope, a stock between them,
// a slide with a claw that takes the string back. Pieces are merged per thing
// that moves; what iron and rope there is on a part that moves by itself is
// painted into its timber (gunMaterials.ts, STUFF), so such a part is one draw.
// Render only.
//
// Everything is in the machine's own frame: its pivot at 0, y up, z the way it
// shoots, x to the gunner's left (springLogic.ts has the measures).

import * as THREE from "three/webgpu";
import { BOLT, LINE, LINE_GROUND } from "@keepfall/content";
import { beam, lashing, taper, timber, wornFrom } from "./engineModel";
import { STUFF } from "./gunMaterials";
import { block, box, cyl, grain, grainRound, paint, platformGeos, profileExtrude, rod } from "./gunModel";
import { CRANK, DRUM, HARPOON, RACK, SPRINGALD, type Bow } from "./springLogic";

type Geo = THREE.BufferGeometry;
type P3 = readonly [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Say of every vertex what it is of (STUFF), where the wood's own material draws it all. */
function stuff(g: Geo, kind: number): Geo {
  const a = g.attributes.aGrain as THREE.BufferAttribute | undefined, n = g.attributes.position.count, to = a ?? new THREE.BufferAttribute(new Float32Array(n * 4), 4);
  for (let i = 0; i < n; i++) to.setW(i, kind);
  if (!a) g.setAttribute("aGrain", to);
  return g;
}
/** Iron on a part that is drawn in the wood's material. */
const ironed = (g: Geo, k = 1): Geo => paint(stuff(g, STUFF.plain), 0.062 * k, 0.057 * k, 0.052 * k);
/** Rope on such a part. */
const roped = (g: Geo, k = 1): Geo => {
  if (!g.attributes.color) paint(g, k, k, k);
  return stuff(g, STUFF.rope);
};
/** A cord from a to b. */
const cord = (a: P3, b: P3, r: number, k = 1, sides = 6): Geo => {
  const A = V(...a), B = V(...b), len = A.distanceTo(B), g = grainRound(new THREE.CylinderGeometry(r, r, len, sides, 1, true), len, 0, 0, false, STUFF.rope);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize()));
  return paint(g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2), k, k * 0.98, k * 0.94);
};
/** Turns of cord round something round that runs along z (`axis` 2) or x (0), at `at` along it. */
function turns(n: number, r: number, thick: number, at: number, axis: 0 | 2, k = 1): Geo[] {
  return Array.from({ length: n }, (_, i) => {
    const g = grainRound(new THREE.TorusGeometry(r, thick, 5, 12), 2 * Math.PI * r, 0, 0, true, STUFF.rope), c = k * (0.9 + ((i * 7) % 5) * 0.05);
    if (axis === 0) g.rotateY(Math.PI / 2);
    g.translate(axis === 0 ? at + i * thick * 1.9 : 0, 0, axis === 2 ? at + i * thick * 1.9 : 0);
    return paint(g, c, c * 0.98, c * 0.94);
  });
}

/** `n` turns of cord, `r` thick, hard round a timber w across and h high that runs along z, from 0 on. */
function bound(w: number, h: number, n: number, r: number): Geo[] {
  return Array.from({ length: n }, (_, i) => {
    const g = new THREE.TorusGeometry(0.5, 0.5, 4, 4), p = g.attributes.position as THREE.BufferAttribute, uvs = g.attributes.uv as THREE.BufferAttribute, W = w / 2 + r * 0.55, H = h / 2 + r * 0.55, c = 0.84 + ((i * 7) % 5) * 0.06;
    // (A ring of four straight runs, its corners at the timber's.)
    for (let v = 0; v < p.count; v++) {
      const k = Math.round(uvs.getX(v) * 4) % 4, a = uvs.getY(v) * Math.PI * 2, x = k === 0 || k === 3 ? 1 : -1, y = k < 2 ? 1 : -1, o = Math.cos(a) * r;
      p.setXYZ(v, x * (W + o), y * (H + o), i * r * 1.9 + Math.sin(a) * r);
    }
    g.computeVertexNormals();
    return paint(grainRound(g, 2 * (w + h), 0, 0, true, STUFF.rope), c, c * 0.98, c * 0.94);
  });
}

/** A hose of `r` along these points, round and laid like a rope; `tone`: how light it is from point to point. */
function hose(pts: THREE.Vector3[], r: number, sides: number, tone: (u: number) => number, kind: number = STUFF.rope): Geo {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], gr: number[] = [], idx: number[] = [], t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), S = sides + 1;
  let along = 0;
  pts.forEach((p, i) => {
    if (i) along += p.distanceTo(pts[i - 1]);
    t.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    u.crossVectors(t, Math.abs(t.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize();
    v.crossVectors(t, u);
    const c = tone(i / (pts.length - 1));
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a), nx = u.x * x + v.x * y, ny = u.y * x + v.y * y, nz = u.z * x + v.z * y;
      pos.push(p.x + nx * r, p.y + ny * r, p.z + nz * r);
      nor.push(nx, ny, nz);
      col.push(c, c * 0.98, c * 0.94);
      gr.push(along + 0.01, k / sides, 0, kind);
      if (i && k < sides) {
        const o = (i - 1) * S + k;
        idx.push(o, o + 1, o + S, o + 1, o + S + 1, o + S);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  for (const [name, a, n] of [["position", pos, 3], ["normal", nor, 3], ["color", col, 3], ["aGrain", gr, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
  g.setIndex(idx);
  return g;
}

/**
 * A skein: cords from washer to washer, twisted from either end towards the arm that stands through their middle, so that
 * they spread at their heads and draw in at the waist. `side`: 1 the gunner's left, -1 his right (they are twisted against each other).
 */
function skein(b: Bow, side: number): Geo[] {
  const out: Geo[] = [], n = 11, H = b.half, R = b.r, lay = R * 0.335, at = (a: number, r: number, y: number) => V(side * b.x + Math.cos(a) * r, y, b.z + Math.sin(a) * r);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + 0.15, pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 10; k++) {
      const y = H * (1 - k / 5), w = Math.abs(y) / H;
      pts.push(at(a0 + side * 1.5 * w, R * (0.56 + 0.3 * w * w) - lay * 0.2, y * 1.03));
    }
    const t = 0.82 + ((i * 5) % 7) * 0.055;
    out.push(hose(pts, lay, 6, (u) => t * (1 - 0.34 * Math.exp(-(((u - 0.5) / 0.09) ** 2)))));
  }
  // What one sees between them: more of the same, in the dark.
  out.push(paint(grainRound(new THREE.CylinderGeometry(R * 0.55, R * 0.55, 2 * H, 8, 1, true), 2 * H, 0, 0, false, STUFF.rope).translate(side * b.x, 0, b.z), 0.3, 0.29, 0.27));
  // Seized with a few turns under each washer.
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) {
    const g = grainRound(new THREE.TorusGeometry(R * 0.98, lay * 0.42, 5, 14), 2 * Math.PI * R, 0, 0, true, STUFF.rope);
    out.push(paint(g.rotateX(Math.PI / 2).translate(side * b.x, s * (H - lay * (0.7 + k * 0.85)), b.z), 1.05, 1, 0.92));
  }
  return out;
}

/** The washers a skein is wound up with: a ring of iron, a bar across it, and the cords that go over the bar. */
function washers(b: Bow, side: number, thick: number): { iron: Geo[]; rope: Geo[] } {
  const iron: Geo[] = [], rope: Geo[] = [], R = b.r * 1.22;
  for (const s of [-1, 1]) {
    const y = s * (b.half + thick + 0.022), turn = side * 0.5 + (s > 0 ? 0.3 : 1.1);
    iron.push(paint(cyl(R, R * 0.94, 0.045, 16, 0, 0, 0), 1.05, 1.05, 1.05).rotateX(s > 0 ? 0 : Math.PI).translate(side * b.x, y, b.z));
    iron.push(paint(box(R * 2.15, 0.05, 0.045, 0, 0, 0), 1.25, 1.25, 1.25).rotateY(turn).translate(side * b.x, y + s * 0.045, b.z));
    for (const k of [-1, 0, 1]) {
      const g = grainRound(new THREE.TorusGeometry(b.r * 0.34, b.r * 0.19, 5, 8, Math.PI), 1.1 * b.r, 0, 0, true, STUFF.rope).scale(1, 0.72, 1);
      if (s < 0) g.rotateX(Math.PI);
      rope.push(paint(g.rotateY(Math.PI / 2).translate(k * b.r * 0.42, 0, 0).rotateY(turn).translate(side * b.x, y + s * 0.02, b.z), 0.95 - Math.abs(k) * 0.1, 0.93 - Math.abs(k) * 0.1, 0.88));
    }
  }
  return { iron, rope };
}

/** An arm of a bow, about the skein it stands in, along +x: tapered, lashed where it would split, shod at the end with a nock for the string. */
function arm(b: Bow): Geo[] {
  const k = b.arm / 0.74, lay = (g: Geo) => g.rotateY(Math.PI / 2), out: Geo[] = [lay(taper(-0.17 * k, 0.1 * k, 0.125 * k, b.arm + 0.02, 0.05 * k, 0.062 * k, 1.12))];
  for (const [z, w, h, n] of [[0.24, 0.083, 0.103, 4], [0.5, 0.067, 0.083, 3], [0.64, 0.058, 0.072, 3]] as const) out.push(...bound(w * k, h * k, n, 0.013 * k).map((g) => lay(g.translate(0, 0, z * k))));
  out.push(ironed(lay(box(0.066 * k, 0.076 * k, 0.075 * k, 0, 0, b.arm - 0.03 * k)), 1.3));
  const nock = new THREE.TorusGeometry(0.034 * k, 0.012 * k, 4, 9);
  out.push(ironed(nock.rotateX(Math.PI / 2).translate(b.arm + 0.012, 0, 0), 1.7));
  return out;
}

/** The slide, its claw at 0, lying back along -z: `k` how big. */
function slide(k: number): Geo[] {
  const out: Geo[] = [timber(block(0.078 * k, 0.085 * k, 0.3 * k, 0, 0.005, -0.175 * k, 0.008), 1.05)];
  for (const s of [-1, 1]) out.push(ironed(rod(V(s * 0.022 * k, 0.05 * k, -0.17 * k), V(s * 0.022 * k, 0.062 * k, 0.018 * k), 0.011 * k, 5), 1.6), ironed(rod(V(s * 0.022 * k, 0.062 * k, 0.018 * k), V(s * 0.022 * k, 0.012 * k, 0.034 * k), 0.011 * k, 5), 1.6));
  out.push(ironed(box(0.088 * k, 0.03 * k, 0.05 * k, 0, 0.052 * k, -0.13 * k), 1.2), ironed(rod(V(0, 0.05 * k, -0.2 * k), V(0, 0.15 * k, -0.25 * k), 0.012 * k, 5), 1.5));
  const ring = new THREE.TorusGeometry(0.03 * k, 0.01 * k, 4, 9);
  out.push(ironed(ring.rotateX(Math.PI / 2).translate(0, 0.005, -0.345 * k), 1.5));
  return out;
}

/** The two timbers a skein stands between and the head and foot they are let into: `out` how far to the side they reach, `deep` along z. */
function frame(b: Bow, out: number, deep: number, thick: number, wood: Geo[], iron: Geo[]) {
  const H = b.half, y = H + thick / 2, post = 0.085 * (b.r / 0.125);
  wood.push(timber(block(2 * out, thick, deep, 0, -y, b.z, 0.016)));
  for (const s of [-1, 1]) {
    const x0 = b.x - b.r - post * 0.75, mid = (x0 - post / 2 + out) / 2;
    wood.push(timber(block(out - x0 + post / 2, thick, deep, s * mid, y, b.z, 0.016), 1.04));
    wood.push(timber(block(post, 2 * H, deep * 0.82, s * x0, 0, b.z, 0.012), 0.95));
    // (The outer one stands forward, out of the arm's way.)
    wood.push(timber(block(post, 2 * H, deep * 0.44, s * (b.x + b.r + post * 0.75), 0, b.z + deep * 0.26, 0.012), 0.9));
    for (const t of [-1, 1]) {
      iron.push(box(0.05, thick + 0.022, deep + 0.022, s * (out - 0.045), t * y, b.z), box(0.05, thick + 0.022, deep + 0.022, s * x0, t * y, b.z));
      for (const z of [-0.36, 0.36]) iron.push(cyl(0.022, 0.018, 0.03, 6, s * (out - 0.045), t * (H + thick + 0.018), b.z + z * deep), cyl(0.022, 0.018, 0.03, 6, s * x0, t * (H + thick + 0.018), b.z + z * deep));
    }
    // Tied corner to corner across its face.
    const f = b.z + deep * 0.5 + 0.012;
    iron.push(rod(V(s * (x0 - 0.01), -y, f), V(s * (out - 0.05), y, f), 0.013, 5), rod(V(s * (x0 - 0.01), y, f), V(s * (out - 0.05), -y, f), 0.013, 5));
    iron.push(cyl(0.035, 0.03, 0.02, 8, 0, 0, 0).rotateX(Math.PI / 2).translate(s * ((x0 + out - 0.06) / 2), 0, f + 0.006));
  }
}

/** What a machine is drawn from, by what moves with what. Wood takes rope and painted iron with it; iron is for the great pieces. */
export interface SpringGeos {
  /** On the ground, or on its wall: it stays as it was set up. */
  stand: { wood: Geo[]; iron: Geo[] };
  /** Turns from side to side with the aim, and stays level. */
  turn: { wood: Geo[]; iron: Geo[] };
  /** Turns and tilts: the stock, the frame, the skeins. */
  head: { wood: Geo[]; iron: Geo[] };
  /** One arm, in its skein at 0 along +x (the other is its mirror). */
  arm: Geo[];
  /** The slide, its claw at 0. */
  slide: Geo[];
  /** What the crew turn, about its own axis along x; where that is, and whether it tilts with the stock. */
  crank: Geo[];
  crankAt: P3;
  tilts: boolean;
  /** Where the bolts that wait lie: the middle of the top one, in the frame that stays. */
  rack: P3;
}

// --- a bolt and a dart -------------------------------------------------------------------------------

/** A vane from the shaft outwards, turned `a` about it. */
const vane = (tail: number, long: number, r: number, high: number, a: number, k: number): Geo => {
  const g = profileExtrude([[tail, r * 0.7], [tail - 0.02, high], [tail + long * 0.42, high * 0.97], [tail + long, r * 0.7]], 0.011, 0);
  return paint(g, 1.42 * k, 1.34 * k, 1.16 * k).rotateZ(a);
};

/** A bolt, its point at 0 and the rest of it along -z: ash, a square point of iron, three vanes of split wood bound on with cord. */
export function boltGeos(): Geo[] {
  const L = BOLT.length, out: Geo[] = [], along = (g: Geo, z: number) => g.rotateX(Math.PI / 2).translate(0, 0, z);
  const shaft = grainRound(new THREE.CylinderGeometry(0.036, 0.027, L - 0.26, 8, 3), L - 0.26, 0.034, 0.37);
  out.push(paint(along(shaft, -(L - 0.26) / 2 - 0.25), 1.08, 1.03, 0.95));
  out.push(ironed(along(new THREE.CylinderGeometry(0.034, 0.045, 0.24, 8), -0.29), 1.1));
  const point = new THREE.CylinderGeometry(0.002, 0.056, 0.2, 4, 1).toNonIndexed();
  point.computeVertexNormals();
  out.push(ironed(along(point, -0.1), 2));
  for (const [a, k] of [[0, 1], [1.46, 0.94], [-1.46, 1.06]] as const) out.push(vane(-L + 0.05, 0.46, 0.03, 0.118, a, k));
  out.push(...turns(3, 0.029, 0.007, -L + 0.52, 2, 0.8), ...turns(3, 0.027, 0.007, -L + 0.022, 2, 0.8));
  out.push(...turns(4, 0.033, 0.006, -0.42, 2, 0.75));
  return out;
}

/** Where on a dart its rope is made fast (m behind its point). */
export const DART_RING = LINE.length - 0.34;

/** A harpoon's dart, its point at 0: a long iron with barbs in the end of a young ash, and near its tail the ring the rope is spliced to. */
export function dartGeos(): Geo[] {
  const L = LINE.length, out: Geo[] = [], along = (g: Geo, z: number) => g.rotateX(Math.PI / 2).translate(0, 0, z);
  const shaft = grainRound(new THREE.CylinderGeometry(0.06, 0.047, L - 0.62, 9, 3), L - 0.62, 0.055, 0.73);
  out.push(paint(along(shaft, -(L - 0.62) / 2 - 0.61), 1.0, 0.96, 0.89));
  const point = new THREE.CylinderGeometry(0.003, 0.075, 0.3, 4, 1).toNonIndexed();
  point.computeVertexNormals();
  out.push(ironed(along(point, -0.15), 1.9), ironed(along(new THREE.CylinderGeometry(0.036, 0.04, 0.34, 7), -0.46), 1.2), ironed(along(new THREE.CylinderGeometry(0.052, 0.07, 0.2, 9), -0.7), 1.1));
  // Four barbs, swept back: two great, two small.
  for (const [a, h] of [[0.785, 1], [0.785 + Math.PI, 1], [0.785 + Math.PI / 2, 0.72], [0.785 - Math.PI / 2, 0.72]] as const) {
    const g = profileExtrude([[-0.2, 0.03], [-0.5 * h - 0.04, 0.2 * h], [-0.44 * h - 0.04, 0.12 * h], [-0.36, 0.03]], 0.024, 0);
    out.push(ironed(g, 1.5).rotateZ(a));
  }
  // The socket's straps run on down the shaft.
  for (const s of [-1, 1]) out.push(ironed(box(0.03, 0.014, 0.62, 0, s * 0.056, -1.02), 1.25));
  for (const z of [-0.86, -1.28]) out.push(ironed(along(new THREE.CylinderGeometry(0.065, 0.065, 0.035, 10, 1, true), z), 1.35));
  for (const [a, k] of [[0, 1], [1.42, 0.94], [-1.42, 1.05]] as const) out.push(vane(-L + 0.03, 0.36, 0.05, 0.15, a, k * 0.95));
  const ring = new THREE.TorusGeometry(0.072, 0.017, 6, 14);
  out.push(ironed(ring.rotateX(0.35).translate(0, -0.012, -DART_RING), 1.8));
  out.push(...turns(5, 0.056, 0.012, -DART_RING + 0.05, 2, 0.95));
  return out;
}

// --- the springald ------------------------------------------------------------------------------------

/** How high its pivot is over the deck it stands on where it is set up on a wall (m), and how high the step is its crew stand on. */
export const SPRING_FOOT = 0.78, SPRING_STEP = 0.36;

/**
 * A springald whose pivot is `drop` over the floor. `end`: how far before the pivot the wall under it ends (null: it stands on a
 * tower's top, or on the ground).
 */
export function springaldGeos(drop: number, end: number | null): SpringGeos {
  wornFrom(300);
  const B = SPRINGALD, stand = { wood: [] as Geo[], iron: [] as Geo[] }, turn = { wood: [] as Geo[], iron: [] as Geo[] }, head = { wood: [] as Geo[], iron: [] as Geo[] };

  // The stock: a baulk with two rails on it, and the bolt's groove between them.
  head.wood.push(timber(block(0.2, 0.135, 2.44, 0, -0.103, -0.225, 0.014), 1.02));
  for (const s of [-1, 1]) head.wood.push(timber(block(0.055, 0.052, 2.32, s * 0.0735, -0.011, -0.165, 0.009), 1.16));
  for (const z of [0.96, 0.24, -0.3, -0.86]) head.iron.push(box(0.216, 0.142, 0.05, 0, -0.104, z));
  head.iron.push(box(0.226, 0.05, 0.03, 0, -0.01, 1.0));
  head.wood.push(timber(block(0.17, 0.12, 0.62, 0, -0.225, 0.02, 0.014), 0.9), beam([0, -0.22, -0.3], [0, -0.33, 0.4], 0.12, 0.1, 0.9), timber(block(0.26, 0.16, 0.3, 0, -0.255, B.z, 0.012), 0.9));
  frame(B, 0.71, 0.36, 0.1, head.wood, head.iron);
  for (const s of [-1, 1]) {
    head.wood.push(...skein(B, s));
    const w = washers(B, s, 0.1);
    head.iron.push(...w.iron);
    head.wood.push(...w.rope);
    // The cheeks the winch turns in.
    head.wood.push(timber(block(0.05, 0.3, 0.17, s * 0.136, 0.0, -1.3, 0.01), 0.96));
    head.iron.push(box(0.062, 0.05, 0.19, s * 0.136, 0.13, -1.3), box(0.062, 0.03, 0.19, s * 0.136, -0.05, -1.3));
    head.iron.push(cyl(0.05, 0.05, 0.075, 12, 0, 0, 0).rotateZ(Math.PI / 2).translate(s * 0.135, 0, 0));
  }
  // The pawl, and the handle that lets the claw go, with its cord.
  head.iron.push(rod(V(0.168, 0.19, -1.16), V(0.168, 0.155, -1.27), 0.012, 5), rod(V(-0.11, -0.05, -1.02), V(-0.24, 0.1, -1.12), 0.013, 6), cyl(0.024, 0.024, 0.03, 8, -0.24, 0.11, -1.12));
  head.wood.push(cord([-0.24, 0.09, -1.12], [-0.25, -0.2, -1.17], 0.008, 0.9, 5));

  // The fork it lies in, on its post.
  for (const s of [-1, 1]) {
    turn.wood.push(timber(block(0.065, 0.5, 0.2, s * 0.147, -0.22, 0, 0.012), 0.92));
    turn.iron.push(box(0.078, 0.04, 0.22, s * 0.147, 0.045, 0), box(0.075, 0.05, 0.215, s * 0.147, -0.4, 0));
  }
  turn.wood.push(timber(block(0.42, 0.11, 0.3, 0, -0.475, 0, 0.014), 0.9));
  turn.iron.push(cyl(0.165, 0.165, 0.035, 14, 0, -0.545, 0));

  const wall = end !== null && drop < 2.2, deck = wall ? -SPRING_FOOT : -drop, tall = -0.56 - deck;
  if (wall) {
    const p = platformGeos(drop - SPRING_FOOT, end);
    for (const [from, to] of [[p.wood, stand.wood], [p.iron, stand.iron]] as const) for (const g of from) to.push(g.translate(0, deck, 0));
  }
  // The foot: two sleepers crossed, the post in their middle, and shores to it where it is tall enough to need them.
  const reach = tall > 0.6 ? 0.92 : 0.8;
  stand.wood.push(timber(block(0.2, 0.15, 2 * reach, 0, deck + 0.075, 0, 0.016), 0.88), timber(block(2 * reach, 0.13, 0.2, 0, deck + 0.075, 0, 0.016), 0.94));
  stand.wood.push(timber(cyl(0.15, 0.135, tall, 12, 0, deck + tall / 2, 0), 0.9));
  stand.iron.push(cyl(0.16, 0.16, 0.05, 12, 0, deck + tall - 0.03, 0));
  if (tall > 0.6) {
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) stand.wood.push(beam([x * (reach - 0.12), deck + 0.12, z * (reach - 0.12)], [x * 0.11, deck + tall * 0.72, z * 0.11], 0.1, 0.12, 0.92, [z, 0, x]));
    for (let k = 0; k < 5; k++) stand.wood.push(paint(grainRound(new THREE.TorusGeometry(0.165, 0.02, 5, 12), 1.04, 0, 0, true, STUFF.rope).rotateX(Math.PI / 2).translate(0, deck + tall * 0.72 + 0.03 + k * 0.038, 0), 0.9 + (k % 2) * 0.1, 0.88 + (k % 2) * 0.1, 0.85));
  } else for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    // (Low, it is wedged.)
    const g = profileExtrude([[0.1, 0], [0.42, 0], [0.1, 0.13]], 0.12, 0, 0.01).rotateY(Math.atan2(x, z)).translate(0, deck + 0.14, 0);
    stand.wood.push(timber(g, 1.0));
  }
  // The step behind it: two trestles of offcuts and four boards.
  for (const x of [-1.25, 0, 1.25]) stand.wood.push(timber(block(0.2, SPRING_STEP - 0.05, 0.84, x, -drop + (SPRING_STEP - 0.05) / 2, -1.82, 0.012), 0.8));
  for (let k = 0; k < 4; k++) stand.wood.push(timber(block(3.1 - ((k * 7) % 3) * 0.09, 0.05, 0.225, ((k * 5) % 3) * 0.03 - 0.03, -drop + SPRING_STEP - 0.025 - (k % 2) * 0.004, -2.17 + k * 0.236, 0.008), 1.02));

  // The bolts that wait: on two notched boards at the gunner's right hand.
  const rack: P3 = RACK.springald;
  for (const z of [-0.62, 0.42]) {
    const foot = deck, top = rack[1] - 0.15;
    stand.wood.push(timber(block(0.5, 0.06, 0.09, rack[0], top - 0.03, z, 0.008), 0.95));
    for (const s of [-1, 1]) stand.wood.push(timber(block(0.055, top - foot + 0.1, 0.08, rack[0] + s * 0.235, (top + foot + 0.1) / 2, z, 0.008), 0.9));
  }
  const pile: Array<[number, number, number, number]> = [[-0.14, 0, 0.03, 0.4], [0, 0, -0.05, 2.2], [0.14, 0, 0.02, 1.1], [-0.07, 1, -0.02, 2.9]];
  for (const [dx, up, dz, roll] of pile) for (const g of boltGeos()) stand.wood.push(g.rotateZ(roll).translate(rack[0] + dx, rack[1] - 0.108 + up * 0.108, rack[2] + BOLT.length / 2 + dz));

  // The winch: a barrel between the cheeks, a toothed wheel for the pawl, a crank at either end.
  const crank: Geo[] = [timber(cyl(0.062, 0.062, 0.22, 10, 0, 0, 0).rotateZ(Math.PI / 2), 1.05), ironed(rod(V(-0.45, 0, 0), V(0.45, 0, 0), 0.021, 8), 1.2)];
  crank.push(...turns(6, 0.068, 0.011, -0.052, 0, 0.95));
  crank.push(ironed(cyl(0.092, 0.092, 0.024, 9, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.19, 0, 0), 1.3));
  for (let k = 0; k < 9; k++) crank.push(ironed(box(0.024, 0.03, 0.034, 0, 0.096, 0).rotateX(0.5).rotateX((k / 9) * Math.PI * 2).translate(0.19, 0, 0), 1.5));
  for (const s of [-1, 1]) {
    crank.push(ironed(box(0.032, CRANK.r + 0.05, 0.05, s * 0.44, (s * CRANK.r) / 2, 0), 1.3), ironed(rod(V(s * 0.44, s * CRANK.r, 0), V(s * 0.68, s * CRANK.r, 0), 0.013, 6), 1.3));
    crank.push(paint(rod(V(s * 0.47, s * CRANK.r, 0), V(s * 0.67, s * CRANK.r, 0), 0.027, 8), 1.35, 1.25, 1.08));
  }
  return { stand, turn, head, arm: arm(B), slide: slide(1), crank, crankAt: [0, CRANK.y, CRANK.z], tilts: true, rack };
}

// --- the harpoon --------------------------------------------------------------------------------------

/** Where the rope leaves it: under the nose of the stock (in the head's frame). */
export const GUIDE: P3 = [0, -0.19, 1.93];
/** Where it comes up between the rails, behind (the same). */
export const THROAT: P3 = [0, -0.16, -0.86];

/** A stake driven in on the slant, its head beaten broad and pale. */
function stake(x: number, z: number, ground: number, high: number, lean: number, r = 0.075): Geo[] {
  const a = V(x, ground - 0.3, z + 0.3 * lean), b = V(x, ground + high, z - high * lean), g = timber(rod(a, b, r, 8), 0.92), d = b.clone().sub(a).normalize();
  const cap = paint(cyl(r * 1.05, r * 1.22, 0.05, 9, 0, 0, 0), 1.5, 1.42, 1.25).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)).translate(b.x, b.y, b.z);
  const band = ironed(cyl(r * 1.12, r * 1.12, 0.04, 9, 0, 0, 0), 1.2).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d)).translate(b.x - d.x * 0.1, b.y - d.y * 0.1, b.z - d.z * 0.1);
  return [g, cap, band];
}

/** A harpoon on its sledge. */
export function harpoonGeos(): SpringGeos {
  wornFrom(400);
  const B = HARPOON, G = -LINE_GROUND.up, stand = { wood: [] as Geo[], iron: [] as Geo[] }, turn = { wood: [] as Geo[], iron: [] as Geo[] }, head = { wood: [] as Geo[], iron: [] as Geo[] };

  // --- the sledge: two runners, three sills across them, and stakes before every sill, for it is from the front that it is pulled.
  for (const s of [-1, 1]) {
    const x = s * 1.14;
    stand.wood.push(beam([x, G + 0.16, -2.35], [x, G + 0.16, 1.95], 0.3, 0.34, 0.86), beam([x, G + 0.15, 1.86], [x, G + 0.42, 2.5], 0.29, 0.3, 0.84));
    stand.iron.push(box(0.325, 0.03, 0.12, x, G + 0.345, 1.75), box(0.325, 0.03, 0.12, x, G + 0.345, -2.1));
    for (const z of [1.3, 0.02, -1.5]) {
      const L = lashing(z + 0.13, 0.34, 0.5, 4);
      for (const g of L) stand.wood.push(roped(g.translate(x, G + 0.25, 0)));
    }
  }
  stand.wood.push(timber(block(3.1, 0.21, 0.3, 0, G + 0.37, 1.3, 0.02), 0.84), timber(block(3.0, 0.21, 0.34, 0, G + 0.37, 0.02, 0.02), 0.9), timber(block(3.6, 0.21, 0.32, 0, G + 0.37, -1.5, 0.02), 0.84));
  // (The last is the one its tail is hauled along: shod with iron, and greased.)
  stand.iron.push(box(3.3, 0.018, 0.2, 0, G + 0.482, -1.5), box(1.1, 0.018, 0.24, 0, G + 0.482, 0.02));
  for (const [x, z, h, l] of [[1.44, 1.56, 0.72, 0.2], [-1.44, 1.56, 0.66, 0.24], [0.52, 1.56, 0.5, 0.16], [-0.56, 1.56, 0.56, 0.2], [1.42, 0.3, 0.6, 0.2], [-1.42, 0.3, 0.7, 0.18], [1.72, -1.22, 0.66, 0.22], [-1.72, -1.22, 0.6, 0.2]] as const) stand.wood.push(...stake(x, z, G, h, l));
  // Two lines back from its heels to pegs in the turf.
  for (const s of [-1, 1]) {
    stand.wood.push(...stake(s * 1.3, -3.05, G, 0.34, 0.4, 0.06), cord([s * 1.14, G + 0.36, -2.2], [s * 1.3, G + 0.14, -3.0], 0.026, 1), cord([s * 1.14, G + 0.3, -2.32], [s * 1.3, G + 0.19, -3.02], 0.026, 0.88));
    for (let k = 0; k < 3; k++) stand.wood.push(paint(grainRound(new THREE.TorusGeometry(0.085, 0.024, 5, 10), 0.53, 0, 0, true, STUFF.rope).rotateX(Math.PI / 2 - 0.4).translate(s * 1.3, G + 0.1 + k * 0.045, -3.04), 1, 0.97, 0.9));
  }
  // A maul, left where the last stake went in; a bucket, for a wet rope neither burns nor slips; a coil to splice with.
  stand.wood.push(timber(cyl(0.13, 0.13, 0.34, 10, 0, 0, 0).rotateZ(Math.PI / 2).rotateY(0.6).translate(1.95, G + 0.13, 0.75), 1.1), timber(rod(V(1.95, G + 0.14, 0.75), V(2.42, G + 0.06, 1.42), 0.026, 7), 1.25));
  bucket(1.62, G, -2.35, stand.wood);
  for (let k = 0; k < 9; k++) {
    const r = 0.36 - (k % 4) * 0.055 - Math.floor(k / 4) * 0.02, g = grainRound(new THREE.TorusGeometry(r, 0.029, 5, 18), 2 * Math.PI * r, 0, 0, true, STUFF.rope), c = 0.84 + ((k * 5) % 4) * 0.07;
    stand.wood.push(paint(g.rotateX(Math.PI / 2 + Math.sin(k * 2.3) * 0.05).translate(-1.72 + Math.sin(k * 1.7) * 0.02, G + 0.03 + Math.floor(k / 4) * 0.054, -2.45 + Math.cos(k * 2.1) * 0.02), c, c * 0.98, c * 0.93));
  }
  // The darts that wait, on two low trestles at the gunner's right.
  const rack: P3 = RACK.harpoon;
  for (const z of [-0.85, 0.5]) {
    stand.wood.push(timber(block(0.56, 0.08, 0.11, rack[0], rack[1] - 0.14, z, 0.01), 0.95));
    for (const s of [-1, 1]) for (const t of [-1, 1]) stand.wood.push(beam([rack[0] + s * 0.25, G, z + t * 0.2], [rack[0] + s * 0.16, rack[1] - 0.16, z + t * 0.02], 0.07, 0.07, 0.92, [0, 0, 1]));
  }
  for (const [dx, roll, dz] of [[-0.15, 0.5, 0.04], [0.05, 2.5, -0.06]] as const) for (const g of dartGeos()) stand.wood.push(g.rotateZ(roll).translate(rack[0] + dx, rack[1] - 0.045, rack[2] + LINE.length / 2 + dz));

  // --- the carriage that turns on it: two cheeks, the posts the stock hangs between, the blocks the drum turns in.
  const C = 0.64, top = G + 0.79;
  for (const s of [-1, 1]) {
    const x = s * C;
    turn.wood.push(beam([x, G + 0.635, -1.95], [x, G + 0.635, 1.55], 0.22, 0.3, 0.95));
    turn.wood.push(beam([x, top - 0.05, 0.02], [s * 0.285, 0.02, 0.0], 0.17, 0.24, 1, [0, 0, 1]));
    turn.wood.push(beam([x, top - 0.06, 1.36], [s * 0.315, -0.15, 0.13], 0.14, 0.17, 0.97, [0, 1, 0]), beam([x, top - 0.06, -0.34], [s * 0.35, -0.34, -0.06], 0.13, 0.15, 0.93, [0, 1, 0]));
    turn.iron.push(box(0.15, 0.04, 0.27, s * 0.285, 0.05, 0), box(0.09, 0.26, 0.03, s * 0.31, -0.08, 0.13), box(0.09, 0.26, 0.03, s * 0.31, -0.08, -0.13), box(0.25, 0.03, 0.34, x, top + 0.005, 0.02));
    for (const z of [1.4, -1.8]) turn.iron.push(box(0.245, 0.325, 0.06, x, G + 0.635, z));
    // The drum's bearings, with a cap over the axle.
    turn.wood.push(timber(block(0.2, 0.3, 0.46, x, DRUM.y - 0.1, DRUM.z, 0.016), 0.92));
    const cap = new THREE.TorusGeometry(0.15, 0.034, 5, 10, Math.PI);
    turn.iron.push(paint(cap.rotateY(Math.PI / 2).translate(x, DRUM.y + 0.01, DRUM.z), 1.2, 1.2, 1.2), box(0.16, 0.035, 0.1, x, DRUM.y + 0.03, DRUM.z + 0.18), box(0.16, 0.035, 0.1, x, DRUM.y + 0.03, DRUM.z - 0.18), box(0.215, 0.06, 0.48, x, DRUM.y - 0.2, DRUM.z));
    // Two shoes under its tail.
    turn.iron.push(box(0.26, 0.05, 0.3, x, G + 0.505, -1.5));
  }
  turn.wood.push(timber(block(1.5, 0.2, 0.2, 0, G + 0.66, 1.5, 0.016), 0.9), timber(block(1.5, 0.2, 0.2, 0, G + 0.66, -1.88, 0.016), 0.88), timber(block(1.1, 0.2, 0.3, 0, G + 0.6, 0.02, 0.016), 0.85));
  for (const [z, t] of [[1.5, -1], [-1.88, 1]] as const) for (const s of [-1, 1]) {
    turn.wood.push(...bound(0.22, 0.3, 4, 0.02).map((g) => g.translate(s * C, G + 0.637, z + t * 0.13 - (t < 0 ? 0.11 : 0))));
    for (const k of [-1, 1]) turn.wood.push(...bound(0.2, 0.2, 3, 0.02).map((g) => g.rotateY(Math.PI / 2).translate(s * C + k * 0.15 - 0.04, G + 0.66, z)));
  }

  // --- the bow: two rails with the dart on them and the rope between them.
  for (const s of [-1, 1]) head.wood.push(timber(block(0.105, 0.21, 2.86, s * 0.104, -0.13, 0.42, 0.014), 1.05));
  for (const z of [1.72, 0.42, -0.34, -0.92]) head.iron.push(box(0.34, 0.06, 0.07, 0, -0.245, z), box(0.016, 0.22, 0.07, 0.164, -0.13, z), box(0.016, 0.22, 0.07, -0.164, -0.13, z));
  for (const s of [-1, 1]) head.iron.push(box(0.03, 0.012, 2.7, s * 0.068, -0.021, 0.44));
  head.wood.push(timber(block(0.31, 0.13, 0.4, 0, -0.29, 0, 0.016), 0.9), timber(block(0.4, 0.27, 0.44, 0, -0.375, B.z, 0.016), 0.9));
  for (const s of [-1, 1]) head.iron.push(cyl(0.085, 0.085, 0.09, 14, 0, 0, 0).rotateZ(Math.PI / 2).translate(s * 0.2, 0, 0), box(0.02, 0.2, 0.3, s * 0.17, -0.06, 0));
  head.wood.push(beam([0, -0.34, 0.1], [0, -0.5, 0.92], 0.18, 0.14, 0.92));
  frame(B, 1.19, 0.5, 0.13, head.wood, head.iron);
  for (const s of [-1, 1]) {
    head.wood.push(...skein(B, s));
    const w = washers(B, s, 0.13);
    head.iron.push(...w.iron);
    head.wood.push(...w.rope);
    for (const t of [-1, 1]) head.wood.push(...bound(0.5, 0.13, 4, 0.024).map((g) => g.rotateY(Math.PI / 2).translate(s * 1.025 - 0.07, t * (B.half + 0.065), B.z)));
  }
  // The eye the rope runs out through, in a block under the nose.
  head.wood.push(timber(block(0.34, 0.2, 0.16, 0, -0.2, 1.84, 0.014), 0.95));
  const eye = new THREE.TorusGeometry(0.078, 0.026, 7, 16);
  head.iron.push(paint(eye.translate(GUIDE[0], GUIDE[1], GUIDE[2] + 0.005), 1.35, 1.35, 1.35), cyl(0.022, 0.022, 0.4, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, -0.1, 1.9));
  head.iron.push(rod(V(-0.17, -0.1, -0.72), V(-0.33, 0.08, -0.86), 0.016, 6), cyl(0.03, 0.03, 0.04, 8, -0.33, 0.1, -0.86));

  // --- the drum: a barrel of staves between two great cheeks, and two bars through either end of its axle.
  const crank: Geo[] = [timber(cyl(0.1, 0.1, 2.2, 10, 0, 0, 0).rotateZ(Math.PI / 2), 0.95), timber(cyl(DRUM.core - 0.01, DRUM.core - 0.01, DRUM.wide, 12, 0, 0, 0).rotateZ(Math.PI / 2), 0.8)];
  const R = 0.55;
  for (const s of [-1, 1]) {
    const x = s * (DRUM.wide / 2 + 0.035), cheek = grain(new THREE.CylinderGeometry(R, R, 0.065, 22, 1), 2, s > 0 ? 0.21 : 0.67);
    crank.push(timber(cheek.rotateZ(Math.PI / 2).translate(x, 0, 0), 1.02));
    // Battens across the outside of it, a rim of iron, and its bolts.
    for (const z of [-0.24, 0.24]) crank.push(timber(block(0.05, 2 * Math.sqrt(R * R - 0.1) - 0.02, 0.11, x + s * 0.055, 0, z, 0.008), 0.9));
    crank.push(ironed(grainRound(new THREE.TorusGeometry(R, 0.022, 5, 22), 3.4, 0, 0, true).rotateY(Math.PI / 2).translate(x, 0, 0), 1.2));
    for (let k = 0; k < 6; k++) crank.push(ironed(box(0.03, 0.04, 0.04, x + s * 0.04, Math.cos(k * 1.047 + 0.5) * 0.44, Math.sin(k * 1.047 + 0.5) * 0.44), 1.6));
    crank.push(ironed(cyl(0.118, 0.118, 0.05, 12, 0, 0, 0).rotateZ(Math.PI / 2).translate(s * 0.64, 0, 0), 1.3));
    // The heads the bars go through.
    crank.push(timber(block(0.36, 0.25, 0.25, s * DRUM.x, 0, 0, 0.014), 0.98), ironed(box(0.04, 0.27, 0.27, s * (DRUM.x + 0.165), 0, 0), 1.2), ironed(box(0.04, 0.27, 0.27, s * (DRUM.x - 0.165), 0, 0), 1.2));
    for (const [k, dx] of [[0, -0.065], [1, 0.065]] as const) {
      const bar = (from: number, to: number, r: number, tone: number) => timber(rod(V(0, from, 0), V(0, to, 0), r, 8), tone).rotateX((k * Math.PI) / 2 + (s < 0 ? Math.PI / 4 : 0)).translate(s * DRUM.x + dx, 0, 0);
      // (Worn pale where the hands go.)
      crank.push(bar(-DRUM.bar + 0.3, DRUM.bar - 0.3, 0.044, 1.05), bar(DRUM.bar - 0.32, DRUM.bar, 0.039, 1.5), bar(-DRUM.bar, -DRUM.bar + 0.32, 0.039, 1.5));
    }
  }
  return { stand, turn, head, arm: arm(B), slide: slide(1.5), crank, crankAt: [0, DRUM.y, DRUM.z], tilts: false, rack };
}

/** A bucket of staves with two hoops and a cord to carry it by. */
function bucket(x: number, y: number, z: number, wood: Geo[]) {
  const wall = grainRound(new THREE.CylinderGeometry(0.17, 0.14, 0.3, 12, 1, true), 0.3, 0.16, 0.4), foot = new THREE.CircleGeometry(0.155, 12).rotateX(-Math.PI / 2).translate(0, 0.08, 0);
  foot.deleteAttribute("uv");
  wood.push(timber(wall.translate(x, y + 0.15, z), 1), paint(stuff(foot.translate(x, y + 0.14, z), STUFF.plain), 0.03, 0.035, 0.04));
  for (const h of [0.06, 0.24]) wood.push(ironed(new THREE.CylinderGeometry(0.152 + h * 0.1, 0.149 + h * 0.1, 0.03, 12, 1, true).translate(x, y + h, z), 1.2));
  const grip = grainRound(new THREE.TorusGeometry(0.165, 0.012, 4, 10, Math.PI), 0.52, 0, 0, true, STUFF.rope);
  wood.push(paint(grip.rotateX(0.9).translate(x, y + 0.29, z), 1, 0.97, 0.9));
}

/** The rope on the drum: turns side by side, a metre in radius (it is drawn as fat as the drum is), along x. */
export function coilGeo(): Geo {
  const n = Math.floor(DRUM.wide / DRUM.rope), seg = 26, per = 5, pos: number[] = [], nor: number[] = [], col: number[] = [], gr: number[] = [], idx: number[] = [], rows = n * per + 1, S = seg + 1;
  for (let j = 0; j < rows; j++) {
    const u = j / (rows - 1), x = (u - 0.5) * DRUM.wide, p = (j % per) / per, hump = Math.sin(Math.PI * p), slope = Math.cos(Math.PI * p);
    // (Round each turn stands out, and between two of them it is dark.)
    const r = 1 - 0.075 * (1 - hump), c = (0.42 + 0.62 * hump) * (0.92 + ((Math.floor(j / per) * 7) % 5) * 0.045);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, y = Math.cos(a), z = Math.sin(a);
      pos.push(x, y * r, z * r);
      const nx = -slope * 0.75, l = Math.hypot(nx, 1);
      nor.push(nx / l, y / l, z / l);
      col.push(c, c * 0.98, c * 0.93);
      gr.push((k / seg) * 2.1 + j * 0.37, p * 0.5, 0, STUFF.rope);
      if (j && k < seg) {
        const o = (j - 1) * S + k;
        idx.push(o, o + 1, o + S, o + 1, o + S + 1, o + S);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a, m] of [["position", pos, 3], ["normal", nor, 3], ["color", col, 3], ["aGrain", gr, 4]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, m));
  g.setIndex(idx);
  return g;
}
