// The geometry of the guns (look round L1): cast bronze barrels turned from a profile, iron mortars and swivels, worn
// carriages, breeching ropes, garlands of shot, powder boxes with their kegs and a linstock in its tub. Pieces are built
// small and merged per material (gunMaterials.ts), so a gun is a handful of draws. The gun you sit behind is made finer
// (gunFine.ts). Render only.

import * as THREE from "three/webgpu";
import { float, smoothstep, uv, vec3 } from "three/tsl";
import { noAoNormal, type N } from "./tslUtils";
import { mergeGeometries } from "./geometry";
import { DECO, STUFF } from "./gunMaterials";

type Geo = THREE.BufferGeometry;

const Y = new THREE.Vector3(0, 1, 0);

// --- geometry helpers --------------------------------------------------------------------------

/** Position, normal, a vertex colour (white unless painted) and how its grain lies: what every gun piece carries, so any may merge with any. */
export function prep(g: Geo): Geo {
  if (g.attributes.uv) g.deleteAttribute("uv");
  if (!g.attributes.color) paint(g, 1, 1, 1);
  if (!g.attributes.aGrain) g.setAttribute("aGrain", new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 4), 4));
  return g;
}

/** Paint every vertex one colour (the materials multiply their own colour by it). */
export function paint(g: Geo, r: number, gr: number, b: number): Geo {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([r, gr, b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  return g;
}

/** Merge pieces (an empty list gives null). Where one of them has ornament cast in it, the rest have none. */
export function merge(list: Geo[]): Geo | null {
  if (!list.length) return null;
  const cast = list.some((g) => g.attributes.aDeco);
  return mergeGeometries(
    list.map((g) => {
      const p = prep(g);
      if (cast && !p.attributes.aDeco) p.setAttribute("aDeco", new THREE.BufferAttribute(new Float32Array(p.attributes.position.count * 3), 3));
      return p;
    }),
  );
}

/** A number of its own (0..1) for a piece, by its measures and place: no two timbers have the same grain. */
const own = (...k: number[]): number => {
  let h = 0;
  for (const v of k) h = Math.sin(h * 57.31 + v * 127.1 + 3.7) * 43758.5453 % 1;
  return h - Math.floor(h);
};

/** Lay a timber's grain along one of its axes (0 x, 1 y, 2 z), as it is before it is turned: the faces across that axis are its sawn ends. */
export function grain(g: Geo, axis: 0 | 1 | 2, piece: number): Geo {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 4);
  const at = (q: typeof p, i: number, k: number) => (k === 0 ? q.getX(i) : k === 1 ? q.getY(i) : q.getZ(i));
  const b = (axis + 1) % 3, c = (axis + 2) % 3;
  for (let i = 0; i < p.count; i++) {
    const nb = at(n, i, b), nc = at(n, i, c), end = Math.abs(at(n, i, axis)) > 0.75;
    // Round the timber the grain runs on from face to face, each a piece further on.
    a.set(end ? [at(p, i, b), at(p, i, c), piece, STUFF.end] : [at(p, i, axis), (Math.abs(nb) > Math.abs(nc) ? at(p, i, c) + (nb > 0 ? 0.31 : 0.83) : at(p, i, b) + (nc > 0 ? 0 : 0.57)), piece, STUFF.side], i * 4);
  }
  g.setAttribute("aGrain", new THREE.BufferAttribute(a, 4));
  return g;
}
/** The same for something round whose uv runs about it (u) and along it (v), or the other way (`turned`: a ring), `len` long and r across: a pole, a hoop, a rope (r 0). */
export function grainRound(g: Geo, len: number, r: number, piece: number, turned = false, stuff: number = STUFF.side): Geo {
  const uvs = g.attributes.uv, n = g.attributes.position.count, a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const u = uvs ? uvs.getX(i) : 0, v = uvs ? uvs.getY(i) : 0;
    a.set([(turned ? u : v) * len + 0.01, r > 0 ? (turned ? v : u) * Math.PI * 2 * r : (turned ? v : u), piece, stuff], i * 4);
  }
  g.setAttribute("aGrain", new THREE.BufferAttribute(a, 4));
  return g;
}

export function box(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0): Geo {
  const g = grain(new THREE.BoxGeometry(w, h, d), w >= h && w >= d ? 0 : h >= d ? 1 : 2, own(w, h, d, x, y, z));
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

let finely = true;
/** Whether what is made from now on has all its small work, or (on the lowest tier) square timbers and no more on the deck than the gun needs. */
export function makeFinely(on: boolean) {
  finely = on;
}

/** A timber with its edges taken off, as every worn one has: `cut` m wide, and pale where it is worn (`edge`: how light). */
export function block(w: number, h: number, d: number, x: number, y: number, z: number, cut = 0.009, edge = 1.18, ry = 0): Geo {
  if (!finely) return paint(box(w, h, d, x, y, z, ry), 1, 1, 1);
  const X = w / 2, Y = h / 2, Z = d / 2, c = Math.min(cut, X * 0.4, Y * 0.4, Z * 0.4);
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const quad = (p: number[][], n: number[], t: number) => {
    const o = pos.length / 3;
    for (const q of p) {
      pos.push(...q);
      nor.push(...n);
      col.push(t, t, t);
    }
    idx.push(o, o + 1, o + 2);
    if (p.length > 3) idx.push(o, o + 2, o + 3);
  };
  // Each face pulled in from its edges, a slope along each edge, a small triangle on each corner. (Points of a face go round it as seen from outside.)
  const H = [X, Y, Z], put = (k: number, a: number, i: number, u: number, j: number, v: number) => {
    const q = [0, 0, 0];
    q[k] = a;
    q[i] = u;
    q[j] = v;
    return q;
  };
  for (let k = 0; k < 3; k++) {
    const i = (k + 1) % 3, j = (k + 2) % 3;
    for (const s of [-1, 1]) {
      const n = [0, 0, 0], a = H[i] - c, b = H[j] - c;
      n[k] = s;
      const f = [put(k, s * H[k], i, -a, j, -b), put(k, s * H[k], i, a, j, -b), put(k, s * H[k], i, a, j, b), put(k, s * H[k], i, -a, j, b)];
      quad(s > 0 ? f : f.reverse(), n, 1);
    }
    // The four edges along axis k.
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      const n = [0, 0, 0], L = H[k] - c;
      n[i] = s * Math.SQRT1_2;
      n[j] = t * Math.SQRT1_2;
      const e = [put(k, -L, i, s * H[i], j, t * (H[j] - c)), put(k, L, i, s * H[i], j, t * (H[j] - c)), put(k, L, i, s * (H[i] - c), j, t * H[j]), put(k, -L, i, s * (H[i] - c), j, t * H[j])];
      quad(s * t > 0 ? e.reverse() : e, n, edge);
    }
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const q = 1 / Math.sqrt(3), t = [[sx * X, sy * (Y - c), sz * (Z - c)], [sx * (X - c), sy * Y, sz * (Z - c)], [sx * (X - c), sy * (Y - c), sz * Z]];
    quad(sx * sy * sz > 0 ? t : t.reverse(), [sx * q, sy * q, sz * q], edge);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  grain(g, w >= h && w >= d ? 0 : h >= d ? 1 : 2, own(w, h, d, x, y, z));
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

export function cyl(r0: number, r1: number, h: number, seg: number, x: number, y: number, z: number, open = false): Geo {
  const g = grainRound(new THREE.CylinderGeometry(r1, r0, h, seg, 1, open), h, r0, own(r0, h, x, y, z));
  g.translate(x, y, z);
  return g;
}

export function ball(r: number, x: number, y: number, z: number, seg = 10): Geo {
  const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2));
  g.translate(x, y, z);
  return g;
}

/** A rod (a cylinder) from a to b. */
export function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 6): Geo {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(1e-4, d.length());
  const g = grainRound(new THREE.CylinderGeometry(r, r, len, seg, 1), len, r, own(a.x, a.y, b.z, r));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.multiplyScalar(1 / len)));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** A wheel's tyre: an open iron band round a truck, axis along X. */
function tyre(r: number, w: number, x: number, y: number, z: number): Geo {
  const g = new THREE.CylinderGeometry(r, r, w, 14, 1, true);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

function truck(r: number, w: number, x: number, y: number, z: number): Geo {
  const g = grain(new THREE.CylinderGeometry(r - 0.004, r - 0.004, w, 14, 1), 1, own(r, w, x, y, z));
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** One point of a turned profile: its radius and z, how light its metal is (rubbed bright on a ring's crest, dark in a groove), and what is cast there. */
export interface Turn {
  r: number;
  z: number;
  tone: number;
  /** How far through a band of ornament it is (0 to 1), and which (DECO). */
  v: number;
  deco: number;
}

/** A turned shape about +Z. Where the profile bends sharply its edge is sharp; elsewhere it is smooth. `soot`: how much of the powder's black each place takes. */
export function turned(points: Turn[], seg: number, soot: (x: number, y: number, z: number) => number = () => 0): Geo {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], deco: number[] = [], idx: number[] = [];
  const n = points.length;
  /** Each length's own way out, as (radial, z). */
  const out = points.slice(1).map((q, i) => {
    const p = points[i], dr = q.r - p.r, dz = q.z - p.z, l = Math.hypot(dr, dz) || 1;
    return [dz / l, -dr / l] as const;
  });
  const row = (p: Turn, nr: number, nz: number) => {
    const at = pos.length / 3;
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, x = Math.sin(a), y = Math.cos(a), r = Math.max(1e-4, p.r);
      pos.push(x * r, y * r, p.z);
      nor.push(x * nr, y * nr, nz);
      col.push(p.tone, p.tone, p.tone);
      deco.push(p.v, p.deco, soot(x * r, y * r, p.z));
    }
    return at;
  };
  let last = -1;
  for (let i = 0; i < n - 1; i++) {
    const me = out[i];
    const meet = (o: readonly [number, number] | undefined): readonly [number, number] => {
      if (!o || o[0] * me[0] + o[1] * me[1] < 0.8) return me;
      const x = o[0] + me[0], y = o[1] + me[1], l = Math.hypot(x, y);
      return [x / l, y / l];
    };
    const before = out[i - 1], smooth = last >= 0 && before && before[0] * me[0] + before[1] * me[1] >= 0.8;
    const n0 = meet(before), n1 = meet(out[i + 1]);
    const a = smooth ? last : row(points[i], n0[0], n0[1]), b = row(points[i + 1], n1[0], n1[1]);
    for (let k = 0; k < seg; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
    last = b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("aDeco", new THREE.Float32BufferAttribute(deco, 3));
  g.setIndex(idx);
  return g;
}

/** A shape in (z, y) extruded across x (centred on x0, thickness t), its grain along z. `cut`: how far its edges are taken off (0: sharp), and they are worn pale. */
export function profileExtrude(points: Array<[number, number]>, t: number, x0: number, cut = 0): Geo {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, cut > 0 ? { depth: t - 2 * cut, bevelEnabled: true, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 1, steps: 1 } : { depth: t, bevelEnabled: false, steps: 1 });
  // Shape x -> world z, shape y -> world y, depth -> world x.
  g.rotateY(-Math.PI / 2);
  g.translate(x0 + t / 2 - cut, 0, 0);
  if (cut > 0) {
    const n = g.attributes.normal, col = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) col.fill(Math.abs(n.getX(i)) > 0.2 && Math.abs(n.getX(i)) < 0.95 ? 1.2 : 1, i * 3, i * 3 + 3);
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  }
  return grain(g, 2, own(x0, t, points.length));
}

// --- the cast barrel ---------------------------------------------------------------------------

export interface BarrelSpec {
  /** Radius at the breech, at the chase, z of the breech face and of the muzzle (the pivot is z = 0). */
  r0: number;
  r1: number;
  z0: number;
  z1: number;
  /** The muzzle's flare (1: none). */
  flare: number;
}

/** The bore's radius at the muzzle. */
export function boreRadius(s: BarrelSpec): number {
  return s.r1 * 0.62;
}

/** Adds points to a profile. */
export class Profile {
  readonly pts: Turn[] = [];
  at(r: number, z: number, tone = 1): this {
    this.pts.push({ r, z, tone, v: 0, deco: 0 });
    return this;
  }
  /** A rounded ring of half width w and height h on a surface of radius r, a dark groove cut at each side of it. */
  ring(z: number, r: number, w: number, h: number): this {
    this.at(r * 0.985, z - w * 1.25, 0.5);
    const n = w < 0.0125 ? 4 : 6;
    for (let k = 0; k <= n; k++) {
      const a = (Math.PI * k) / n;
      this.at(r + h * Math.sin(a), z - w * Math.cos(a), 0.72 + 0.62 * Math.sin(a));
    }
    return this.at(r * 0.985, z + w * 1.25, 0.5);
  }
  /** A length from (r0, z0) to (r1, z1) with ornament cast in it. */
  band(kind: number, r0: number, z0: number, r1: number, z1: number, rows = 1): this {
    for (let i = 0; i <= rows; i++) this.pts.push({ r: r0 + ((r1 - r0) * i) / rows, z: z0 + ((z1 - z0) * i) / rows, tone: 1, v: i / rows, deco: kind });
    return this;
  }
}

/** A long gun's cast profile: cascabel, base ring, vent field, reinforces between their rings, chase, astragal, neck, tulip, mouth. */
function gunProfile(s: BarrelSpec): Turn[] {
  const { r0, r1, z0, z1 } = s;
  const L = z1 - z0;
  const Z = (t: number) => z0 + L * t;
  const k = r0 / 0.22;
  const p = new Profile();
  // The cascabel: a button on a neck.
  const cas: Array<[number, number, number]> = [[0, -0.36, 1.1], [0.03, -0.35, 1.15], [0.062, -0.325, 1.2], [0.082, -0.28, 1.15], [0.085, -0.235, 1.05], [0.07, -0.19, 0.8], [0.05, -0.16, 0.6], [0.042, -0.12, 0.55], [0.045, -0.07, 0.6], [0.06, -0.03, 0.7]];
  for (const [r, dz, tone] of cas) p.at(r * k, z0 + dz * k, tone);
  p.at(r0 * 0.85, z0 - 0.004, 0.6).at(r0 * 1.02, z0 + 0.014 * k, 1.1);
  p.ring(z0 + 0.085 * k, r0 * 0.99, 0.05 * k, r0 * 0.1);
  // The vent field, and a band of leaves before the first reinforce.
  const v1 = Math.min(z0 + 0.36 * k, Z(0.16)), v2 = v1 + 0.15 * k;
  p.at(r0 * 0.975, v1 - 0.03 * k).ring(v1, r0 * 0.965, 0.013 * k, r0 * 0.045);
  p.band(DECO.leaves, r0 * 0.965, v1 + 0.02 * k, r0 * 0.955, v2).ring(v2 + 0.02 * k, r0 * 0.95, 0.01 * k, r0 * 0.035);
  p.at(r0 * 0.93, Z(0.285));
  p.ring(Z(0.293), r0 * 0.93, 0.012, r0 * 0.05).at(r0 * 1.0, Z(0.301), 1.2).at(r0 * 1.0, Z(0.326), 1.15).at(r0 * 0.9, Z(0.331), 0.7).ring(Z(0.338), r0 * 0.85, 0.012, r0 * 0.05);
  // The second reinforce, with the arms on top of it, and its ring.
  const a0 = Z(0.455), a1 = Math.min(Z(0.555), a0 + 0.42);
  p.at(r0 * 0.835, Z(0.352)).at(r0 * 0.798, a0 - 0.004).band(DECO.arms, r0 * 0.798, a0, r0 * 0.768, a1).at(r0 * 0.767, a1 + 0.003);
  p.at(r0 * 0.76, Z(0.558)).ring(Z(0.564), r0 * 0.76, 0.01, r0 * 0.045).at(r0 * 0.83, Z(0.571), 1.2).at(r0 * 0.83, Z(0.59), 1.15).at(r0 * 0.74, Z(0.594), 0.7);
  // The chase, tapering from a second band of leaves.
  const c0 = Math.max(r1 * 1.22, r0 * 0.7), b1 = Z(0.603) + 0.12 * k;
  p.ring(Z(0.599), c0, 0.009, r0 * 0.035).band(DECO.leaves, c0 * 0.995, Z(0.604), c0 * 0.975, b1).at(c0 * 0.972, b1 + 0.003);
  p.at(r1 * 1.12, Z(0.86));
  p.ring(Z(0.875), r1 * 1.1, 0.012, r1 * 0.2);
  p.at(r1 * 1.0, Z(0.893));
  p.ring(Z(0.905), r1 * 1.0, 0.009, r1 * 0.13);
  p.at(r1 * 0.97, Z(0.925), 0.85);
  // The muzzle swell (the tulip) and its mouth ring.
  const tul = 1 + (s.flare - 1) * 1.8;
  for (let i = 0; i <= 5; i++) {
    const u = i / 5;
    p.at(r1 * (1 + (tul - 1) * Math.pow(u, 1.6)), Z(0.935 + 0.045 * u), 0.85 + 0.3 * u);
  }
  p.at(r1 * tul * 0.98, Z(0.981), 0.6).at(r1 * tul * 1.06, Z(0.983), 1.25).at(r1 * tul * 1.06, z1 - 0.014, 1.25).at(r1 * tul * 0.99, z1, 1.2).at(boreRadius(s), z1, 0.6);
  return p.pts;
}

/** A mortar's squat cast profile: a stub lug, rings round a thick body, a swelled mouth. */
function mortarProfile(s: BarrelSpec): Turn[] {
  const { r0, r1, z0, z1 } = s;
  const L = z1 - z0;
  const Z = (t: number) => z0 + L * t;
  const p = new Profile();
  for (const [r, dz] of [[0, -0.12], [0.07, -0.11], [0.11, -0.05], [0.11, -0.01]] as Array<[number, number]>) p.at(r, z0 + dz);
  p.at(r0 * 0.7, z0, 0.7).at(r0 * 0.96, z0 + 0.02, 1.1);
  p.ring(z0 + 0.11, r0 * 0.99, 0.055, r0 * 0.1);
  p.at(r0 * 0.99, Z(0.28)).ring(Z(0.33), r0 * 0.97, 0.033, r0 * 0.12);
  p.at(r0 * 0.96, Z(0.62)).ring(Z(0.67), r0 * 0.95, 0.033, r0 * 0.12);
  p.at(r1 * 0.97, Z(0.88), 0.8).at(r1 * s.flare, Z(0.9), 1.25).at(r1 * s.flare * 1.02, z1 - 0.02, 1.2).at(r1 * s.flare * 0.97, z1, 1.2).at(boreRadius(s), z1, 0.6);
  return p.pts;
}

/** Where the vent is (z). */
export const ventAt = (s: BarrelSpec, mortar = false): number => (mortar ? s.z0 + 0.25 : s.z0 + 0.2 * (s.r0 / 0.22));

/** Where powder blackens a barrel: its last foot or so, all round, and about the vent, from where it blows back over the breech. */
export const blackened = (s: BarrelSpec, vz: number) => (x: number, y: number, z: number): number => {
  const mouth = Math.max(0, 1 - (s.z1 - z) / (3.4 * s.r1));
  const dz = z - vz, vent = y > 0 ? Math.exp(-(x * x) / (s.r0 * s.r0 * 0.28) - (dz * dz) / (dz < 0 ? 0.045 : 0.014)) : 0;
  return Math.max(mouth ** 1.2, vent * 0.9);
};

/** The barrel's pieces (about its pivot, along +Z), turned with `seg` sides: the cast body, the trunnions, a vent with its dark hole, the dark bore. All in one material's list. */
export function barrelGeos(s: BarrelSpec, kind: "gun" | "mortar" | "swivel", seg: number): Geo[] {
  const out: Geo[] = [];
  const pts = kind === "mortar" ? mortarProfile(s) : gunProfile(s);
  out.push(turned(pts, seg, blackened(s, ventAt(s, kind === "mortar"))));
  // Trunnions at the pivot, with shoulders.
  const trR = s.r0 * 0.38;
  const tr = new THREE.CylinderGeometry(trR, trR, s.r0 * 2 + 0.2, 10, 1);
  tr.rotateZ(Math.PI / 2);
  out.push(tr);
  for (const sx of [-1, 1]) {
    const sh = new THREE.CylinderGeometry(trR * 1.28, trR * 1.28, 0.04, 10, 1);
    sh.rotateZ(Math.PI / 2);
    sh.translate(sx * (s.r0 * 0.98 + 0.01), 0, 0);
    out.push(sh);
  }
  // A long gun is slung by its dolphins: two lifting handles over the point where it hangs level.
  if (kind === "gun") {
    const lift = s.r0 * 0.8, from = 0.16, span = 0.15;
    for (const sx of [-1, 1]) {
      const h = new THREE.TorusGeometry(span, 0.021, 6, 12, Math.PI);
      h.scale(1, 0.8, 1);
      h.rotateY(-Math.PI / 2);
      h.rotateZ(-sx * 0.42);
      h.translate(sx * s.r0 * 0.36, lift * 0.94, from + span);
      out.push(paint(h, 1.2, 1.2, 1.2));
    }
  }
  // The vent, a raised field on top near the breech, with its hole.
  const vz = ventAt(s, kind === "mortar");
  const top = s.r0 * (kind === "mortar" ? 0.99 : 0.985);
  const vf = cyl(s.r0 * 0.2, s.r0 * 0.24, 0.03, 10, 0, top + 0.002, vz);
  out.push(vf);
  const hole = new THREE.CircleGeometry(s.r0 * 0.07, 8);
  hole.rotateX(-Math.PI / 2);
  hole.translate(0, top + 0.0175, vz);
  out.push(paint(hole, 0.01, 0.01, 0.01));
  // The dark bore.
  const bore = new THREE.CircleGeometry(boreRadius(s), 16);
  bore.translate(0, 0, s.z1 + 0.001);
  out.push(paint(bore, 0.01, 0.01, 0.01));
  return out;
}

// --- the carriage ------------------------------------------------------------------------------

export interface Carriage {
  wood: Geo[];
  iron: Geo[];
  /** The cheek bolt on each side (the carriage's frame) where a breeching rope is made fast, and the ring bolt on the floor it runs to (the gun's yaw frame). */
  bolts: Array<{ a: THREE.Vector3; b: THREE.Vector3 }>;
  /** The top of the stool bed under the breech, and the axial position (from the pivot) the quoin sits at. */
  bedTop: number;
  quoinS: number;
}

/** The measures of a long gun's or a chain shot's carriage, plain or fine. `ch`: how high its trunnions are over the floor it stands on. */
export function carriageShape(ch: number, chain: boolean, z0: number) {
  const F = -ch, yT = -0.05, yB = F + 0.16, span = Math.max(0.1, yT - yB), wrF = 0.2, wrR = 0.17;
  return {
    /** The floor; the cheeks' top, their foot and the height between; the tops of their two steps down to the back. */
    F, yT, yB, span, y1: yT - 0.28 * span, y2: yT - 0.55 * span,
    zRear: chain ? -0.82 : -1.05, zFront: chain ? 0.72 : 0.85,
    /** The trucks: radius and axle, front and rear. */
    wrF, wrR, zWF: chain ? 0.28 : 0.3, zWR: chain ? -0.55 : -0.78,
    /** The middle of a cheek, and how thick it is. */
    CX: 0.3, CT: 0.12,
    bedTop: F + wrR + 0.16, quoinS: z0 + (chain ? 0.3 : 0.33),
  };
}
type CarriageShape = ReturnType<typeof carriageShape>;

/** The eye bolts the breeching ropes are fast to (they go into `iron`), and the places on the floor they run to. */
export function ropeBolts(C: CarriageShape, iron: Geo[]): Carriage["bolts"] {
  const zb = C.zFront - 0.13, yb = (C.yB + C.yT) / 2, bolts: Carriage["bolts"] = [];
  for (const sx of [-1, 1]) {
    const eye = new THREE.TorusGeometry(0.03, 0.009, 5, 8);
    eye.rotateY(Math.PI / 2);
    eye.translate(sx * (C.CX + C.CT / 2 + 0.035), yb, zb);
    iron.push(eye);
    const shank = cyl(0.012, 0.012, 0.05, 6, 0, 0, 0);
    shank.rotateZ(Math.PI / 2);
    shank.translate(sx * (C.CX + C.CT / 2 + 0.01), yb, zb);
    iron.push(shank);
    bolts.push({ a: new THREE.Vector3(sx * (C.CX + C.CT / 2 + 0.06), yb, zb), b: new THREE.Vector3(sx * 0.82, C.F, 1.1) });
  }
  return bolts;
}

/**
 * A long gun's or chain shot's carriage: two cheeks of stepped profile, transoms, axletrees, four trucks with iron tyres,
 * iron cap squares over the trunnions, a stool bed. `ch` is the height of the trunnions over the floor it stands on.
 */
export function carriageGeos(ch: number, chain: boolean, z0: number): Carriage {
  const wood: Geo[] = [];
  const iron: Geo[] = [];
  const C = carriageShape(ch, chain, z0);
  const { F, zRear, zFront, wrF, wrR, zWF, zWR, yT, yB, span, y1, y2, CX, CT, bedTop } = C;
  const cheek: Array<[number, number]> = [[zFront, yB], [zFront, yT - 0.04], [zFront - 0.05, yT], [0.15, yT], [0.15, y1], [-0.3, y1], [-0.3, y2], [zRear + 0.33, y2], [zRear, yB + 0.1 * span], [zRear, yB]];
  for (const sx of [-1, 1]) wood.push(profileExtrude(cheek, CT, sx * CX));
  // Transoms between the cheeks, an axletree under each pair of trucks, the stool bed under the breech.
  wood.push(box(0.5, 0.13, 0.14, 0, yT - 0.2 * span - 0.04, 0.5));
  wood.push(box(0.5, 0.12, 0.14, 0, y2 - 0.03, zRear + 0.2));
  wood.push(box(0.92, 0.12, 0.14, 0, F + wrF, zWF));
  wood.push(box(0.92, 0.11, 0.13, 0, F + wrR, zWR));
  wood.push(box(0.5, 0.1, 0.5, 0, bedTop - 0.05, zWR + 0.02));
  // Trucks, with iron tyres and linchpins.
  for (const sx of [-1, 1]) {
    for (const [r, z] of [[wrF, zWF], [wrR, zWR]] as Array<[number, number]>) {
      wood.push(truck(r, 0.1, sx * 0.47, F + r, z));
      iron.push(tyre(r + 0.012, 0.115, sx * 0.47, F + r, z));
      iron.push(box(0.03, 0.04, 0.06, sx * 0.55, F + r, z));
    }
  }
  // Iron: cap squares over the trunnions (with bolts), a strap round the front transom, bolt heads on the cheeks.
  for (const sx of [-1, 1]) {
    iron.push(box(0.17, 0.035, 0.26, sx * CX, 0.098, 0));
    iron.push(box(0.17, 0.12, 0.035, sx * CX, 0.05, 0.12));
    iron.push(box(0.17, 0.12, 0.035, sx * CX, 0.05, -0.12));
    for (const dz of [-0.09, 0.09]) iron.push(cyl(0.014, 0.014, 0.03, 6, sx * CX, 0.12, dz));
    for (const [z, top] of [[0.6, yT], [-0.1, y1], [zRear + 0.4, y2]] as Array<[number, number]>) {
      const bh = cyl(0.02, 0.02, 0.025, 6, 0, 0, 0);
      bh.rotateZ(Math.PI / 2);
      bh.translate(sx * (CX + CT / 2 + 0.01), (top + yB) / 2, z);
      iron.push(bh);
    }
  }
  return { wood, iron, bolts: ropeBolts(C, iron), bedTop, quoinS: C.quoinS };
}

/** The quoin: a wedge of unit height, thick end forward, to be scaled to fit under the breech. */
export function quoinGeo(): Geo {
  const g = profileExtrude([[-0.21, 0], [0.21, 0], [0.21, 1], [-0.21, 0.22]], 0.3, 0);
  return prep(g);
}

/**
 * What a long gun stands on where the walk is too low for it: a deck of planks on cross timbers and two sills, its foot
 * `h` below the deck's top (at y = 0), its front along +z. `out`: how far (m, from its middle) the wall below it ends;
 * past that it is carried on struts that lean back to the wall's face.
 */
export function platformGeos(h: number, out: number | null): { wood: Geo[]; iron: Geo[] } {
  const wood: Geo[] = [], iron: Geo[] = [];
  const W = 1.0, L = 1.3, PLANK = 0.07;
  const tone = (g: Geo, k: number) => paint(g, k, k * 0.97, k * 0.93);
  // Planks across, each a little longer or shorter than the next, some newer.
  const n = 11;
  for (let i = 0; i < n; i++) {
    const j = (i * 7) % 5, z = -L + (i + 0.5) * ((2 * L) / n);
    const plank = block(2 * W + 0.1 - j * 0.022, PLANK, (2 * L) / n - 0.012, ((i * 3) % 4) * 0.012 - 0.018, -PLANK / 2 - (j % 2) * 0.006, z, 0.01, 1.12), c = plank.attributes.color as THREE.BufferAttribute, k = 0.94 + ((i * 5) % 7) * 0.05;
    for (let v = 0; v < c.count; v++) c.setXYZ(v, c.getX(v) * k, c.getY(v) * k * 0.97, c.getZ(v) * k * 0.93);
    wood.push(plank);
    for (const sx of [-1, 1]) iron.push(box(0.03, 0.014, 0.03, sx * (W - 0.14), 0.002, z));
  }
  // The timbers under them, laid log-cabin fashion down to the walk.
  const layers = Math.max(1, Math.round((h - PLANK) / 0.24)), t = (h - PLANK) / layers;
  for (let k = 0; k < layers; k++) {
    const y = -PLANK - (k + 0.5) * t;
    if (k % 2 === 0) for (const sx of [-1, 0, 1]) wood.push(tone(box(0.2, t - 0.012, 2 * L + 0.16, sx * (W - 0.14), y, 0), 0.8));
    else for (const sz of [-1, -0.34, 0.34, 1]) wood.push(tone(box(2 * W + 0.06, t - 0.012, 0.2, 0, y, sz * (L - 0.14)), 0.74));
  }
  if (out !== null && out < L - 0.3) {
    // A sill along the outer end, and struts from it back to a foot against the wall.
    const y0 = -h - 0.09, drop = 1.25, z1 = L - 0.12, z0 = out + 0.09;
    wood.push(tone(box(2 * W + 0.14, 0.18, 0.2, 0, y0, z1), 0.78), tone(box(2 * W + 0.02, 0.18, 0.16, 0, y0 - drop, z0), 0.72));
    const len = Math.hypot(drop, z1 - z0), lean = Math.atan2(z1 - z0, drop);
    for (const sx of [-1, 1]) {
      const strut = box(0.17, len, 0.17, 0, 0, 0);
      strut.rotateX(lean);
      strut.translate(sx * (W - 0.14), y0 - drop / 2, (z0 + z1) / 2);
      wood.push(tone(strut, 0.84), tone(box(0.18, 0.18, z1 - z0, sx * (W - 0.14), y0, (z0 + z1) / 2), 0.76), tone(box(0.18, drop, 0.14, sx * (W - 0.14), y0 - drop / 2, z0 - 0.03), 0.7));
      for (const [y, z] of [[y0, z1], [y0 - drop, z0]] as const) iron.push(box(0.215, 0.05, 0.215, sx * (W - 0.14), y, z));
    }
  }
  return { wood, iron };
}

/** A basket of woven withies filled with earth, as gunners stand before them: r across, h high, its foot at (x, y, z); taller by what grows in it. */
function gabion(x: number, y: number, z: number, r: number, h: number, which: number): Geo[] {
  const out: Geo[] = [], wall = new THREE.CylinderGeometry(r, r, h, 16, 4, true), p = wall.attributes.position as THREE.BufferAttribute, uvs = wall.attributes.uv;
  const n = p.count, g = new Float32Array(n * 4), col = new Float32Array(n * 3), lean = (which % 2 ? -1 : 1) * 0.04;
  for (let i = 0; i < n; i++) {
    const v = uvs.getY(i), a = uvs.getX(i) * Math.PI * 2 + which, swell = 1 + 0.07 * Math.sin(v * Math.PI) + 0.018 * Math.sin(a * 3 + which);
    p.setXYZ(i, p.getX(i) * swell + lean * v * h, v * h, p.getZ(i) * swell);
    g.set([uvs.getX(i) * Math.PI * 2 * r, v * h, which * 0.37, STUFF.wicker], i * 4);
    // Paler at the rim, where it is dry; darker low down.
    const t = 0.7 + 0.36 * v;
    col.set([t, t * 0.98, t * 0.94], i * 3);
  }
  wall.setAttribute("aGrain", new THREE.BufferAttribute(g, 4));
  wall.setAttribute("color", new THREE.BufferAttribute(col, 3));
  out.push(wall);
  // The earth, heaped a little over the rim's level and slumped to one side.
  const soil = new THREE.CircleGeometry(r * 0.97, 14);
  soil.rotateX(-Math.PI / 2);
  const q = soil.attributes.position as THREE.BufferAttribute, e = new Float32Array(q.count * 4);
  for (let i = 0; i < q.count; i++) {
    const d = Math.hypot(q.getX(i), q.getZ(i)) / r;
    q.setY(i, h - 0.055 + 0.075 * (1 - d) + 0.02 * Math.sin(i * 2.3 + which));
    e.set([q.getX(i), q.getZ(i), which * 0.21, STUFF.earth], i * 4);
  }
  soil.computeVertexNormals();
  soil.setAttribute("aGrain", new THREE.BufferAttribute(e, 4));
  soil.translate(lean * h, 0, 0);
  out.push(soil);
  // The stakes it was woven round stand out at the top, no two alike.
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + 0.2, tall = 0.03 + 0.032 * own(k, which);
    out.push(paint(rod(new THREE.Vector3(Math.sin(a) * r + lean * h, h - 0.05, Math.cos(a) * r), new THREE.Vector3(Math.sin(a) * r * 1.02 + lean * h, h + tall, Math.cos(a) * r * 1.02), 0.011, 5), 1.15, 1.12, 1.05));
  }
  // Grass has taken in it: a tuft of blades, seen from either side.
  const pos: number[] = [], nor: number[] = [], c2: number[] = [], cx = lean * h + Math.cos(which * 2.1) * r * 0.45, cz = Math.sin(which * 2.1) * r * 0.45;
  for (let k = 0; k < 13; k++) {
    const a = own(k, which, 1) * 6.283, l = 0.07 + 0.09 * own(k, which, 2), bx = cx + Math.cos(a) * 0.05, bz = cz + Math.sin(a) * 0.05, tx = bx + Math.cos(a) * l * 0.7, tz = bz + Math.sin(a) * l * 0.7, sx = -Math.sin(a) * 0.013, sz = Math.cos(a) * 0.013, by = h - 0.03;
    for (const s of [1, -1]) {
      pos.push(bx - sx * s, by, bz - sz * s, bx + sx * s, by, bz + sz * s, tx, by + l, tz);
      for (let i = 0; i < 3; i++) {
        nor.push(0, 1, 0);
        c2.push(...(i < 2 ? [0.07, 0.12, 0.025] : [0.2, 0.29, 0.07]));
      }
    }
  }
  const tuft = new THREE.BufferGeometry();
  tuft.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  tuft.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  tuft.setAttribute("color", new THREE.Float32BufferAttribute(c2, 3));
  const tg = new Float32Array((pos.length / 3) * 4);
  for (let i = 3; i < tg.length; i += 4) tg[i] = STUFF.plain;
  tuft.setAttribute("aGrain", new THREE.BufferAttribute(tg, 4));
  out.push(tuft);
  for (const o of out) o.translate(x, y, z);
  return out;
}

/** A rope laid down in a flat coil, r across, at (x, y, z). */
function coil(x: number, y: number, z: number, r: number): Geo[] {
  const out: Geo[] = [];
  for (let k = 0; k < 4; k++) {
    const R = r - k * 0.036, t = grainRound(new THREE.TorusGeometry(R, 0.017, 4, 14), 2 * Math.PI * R, 0, 0, true, STUFF.rope);
    t.rotateX(Math.PI / 2);
    t.translate(x + (k % 2) * 0.006, y + 0.016, z);
    out.push(paint(t, 1 - k * 0.05, 1 - k * 0.05, 1 - k * 0.05));
  }
  return out;
}

/** A basket of earth by itself, for other places than a gun's platform (hillTops.ts): its foot at 0, in the guns' own wood. */
export const gabionGeometry = (r: number, h: number, which: number): Geo => merge(gabion(0, 0, 0, r, h, which))!;

/**
 * Where a gun on a wall fires through: two baskets of earth on the platform's outriggers, one either side of its muzzle, low
 * enough that they stand under the sight wherever it looks; and what is kept handy at the front of the deck. In the
 * platform's frame (its deck at y = 0), `h` and `out` as in `platformGeos`.
 */
export function batteryGeos(h: number, out: number | null): { wood: Geo[]; iron: Geo[] } {
  const wood: Geo[] = [], iron: Geo[] = [], dim = (g: Geo, k: number) => paint(g, k, k * 0.97, k * 0.93);
  const X = 1.5, Z = 0.66;
  for (const z of [0.38, 0.94]) wood.push(dim(box(2 * X + 0.66, 0.15, 0.17, 0, -0.145, z), 0.82));
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 3; k++) wood.push(dim(box(0.22, 0.055, 0.86, sx * (1.24 + k * 0.235), -0.04, Z + ((k + 1) % 2) * 0.02), 0.92 + k * 0.07));
    if (out !== null) {
      // Struts back to the wall's face, as under the deck.
      const y1 = -0.2, y0 = y1 - 1.1, z0 = out + 0.08, z1 = 0.94, len = Math.hypot(y1 - y0, z1 - z0), s = box(0.13, len, 0.13, 0, 0, 0);
      s.rotateX(Math.atan2(z1 - z0, y1 - y0));
      s.translate(sx * (X + 0.02), (y0 + y1) / 2, (z0 + z1) / 2);
      wood.push(dim(s, 0.8), dim(box(0.15, 0.95, 0.12, sx * (X + 0.02), y0 + 0.4, z0 - 0.02), 0.72));
      iron.push(box(0.17, 0.045, 0.19, sx * (X + 0.02), y1 - 0.03, z1));
    } else for (const z of [0.38, 0.94]) wood.push(dim(box(0.15, Math.max(0.05, h - 0.2), 0.15, sx * (X + 0.02), -0.2 - (h - 0.2) / 2, z), 0.78));
    wood.push(...gabion(sx * X, -0.012, Z, sx > 0 ? 0.335 : 0.32, sx > 0 ? 0.42 : 0.44, sx > 0 ? 1 : 2));
  }
  // The spare sponge lies along the deck's edge with its head out over the front; a coil of rope and a few balls stand at the front either side of the barrel.
  if (finely) wood.push(...coil(-0.55, 0, 1.12, 0.155));
  const a = new THREE.Vector3(-0.93, 0.03, -1.15), b = new THREE.Vector3(-0.965, 0.045, 1.42);
  wood.push(paint(rod(a, b, 0.019, 7), 1.15, 1.1, 1.0));
  const fleece = new THREE.CapsuleGeometry(0.052, 0.17, 3, 9), n = fleece.attributes.position.count, fg = new Float32Array(n * 4);
  for (let i = 3; i < fg.length; i += 4) fg[i] = STUFF.plain;
  fleece.deleteAttribute("uv");
  fleece.setAttribute("aGrain", new THREE.BufferAttribute(fg, 4));
  fleece.rotateX(Math.PI / 2);
  fleece.translate(-0.967, 0.06, 1.44);
  wood.push(paint(fleece, 0.3, 0.27, 0.22));
  for (const [x, y, z] of [[0.64, 0.078, 1.2], [0.475, 0.078, 1.17], [0.565, 0.078, 1.05], [0.56, 0.206, 1.14]] as const) iron.push(paint(ball(0.078, x, y, z, 12), 0.8, 0.76, 0.72));
  return { wood, iron };
}

/** The floor of a tower's top, `r` across from its middle: boards laid side by side, their tops at y = 0, their ends let into the ring of stone. */
export function towerDeck(r: number): Geo[] {
  const out: Geo[] = [], wide = 0.34, n = Math.floor(r / wide);
  for (let i = -n; i <= n; i++) {
    const x = i * wide, half = Math.sqrt(Math.max(0.04, r * r - x * x)), k = 0.86 + ((i * 7 + 70) % 5) * 0.07;
    // One board or two, butted where the joists are.
    const cut = ((i * 5 + 50) % 3) - 1;
    const parts: Array<[number, number]> = cut === 0 ? [[-half, half]] : [[-half, cut * 0.7], [cut * 0.7 + 0.008, half]];
    for (const [a, b] of parts) if (b - a > 0.05) out.push(paint(box(wide - 0.012, 0.12, b - a, x, -0.075 - ((i + 40) % 3) * 0.004, (a + b) / 2), k, k * 0.98, k * 0.95));
  }
  return out;
}

/** A mortar's bed: two thick cheeks, a base and cross timbers, with iron straps and trunnion caps. */
export function mortarBedGeos(drop: number): { wood: Geo[]; iron: Geo[] } {
  const wood: Geo[] = [];
  const iron: Geo[] = [];
  const bedH = Math.max(0.3, drop - 0.05);
  const top = -drop + bedH;
  wood.push(box(0.3, bedH, 1.4, 0.55, -drop + bedH / 2, 0));
  wood.push(box(0.3, bedH, 1.4, -0.55, -drop + bedH / 2, 0));
  wood.push(box(1.4, 0.2, 1.5, 0, -drop + 0.1, 0));
  wood.push(box(0.8, 0.14, 0.16, 0, -drop + 0.3, 0.5));
  wood.push(box(0.8, 0.14, 0.16, 0, -drop + 0.3, -0.5));
  for (const sx of [-1, 1]) {
    iron.push(box(0.34, 0.04, 0.3, sx * 0.55, top + 0.02, 0));
    iron.push(box(0.34, 0.07, 0.03, sx * 0.55, top - 0.03, 0.15));
    iron.push(box(0.34, 0.07, 0.03, sx * 0.55, top - 0.03, -0.15));
    for (const z of [-0.55, 0, 0.55]) iron.push(box(0.04, 0.2, 0.1, sx * 0.71, top - 0.2, z));
    for (const z of [-0.6, 0.6]) iron.push(box(0.34, 0.03, 0.1, sx * 0.55, top + 0.005, z));
  }
  iron.push(box(1.42, 0.035, 0.12, 0, -drop + 0.205, 0.55));
  iron.push(box(1.42, 0.035, 0.12, 0, -drop + 0.205, -0.55));
  return { wood, iron };
}

/** A swivel gun's yoke (iron, fixed to the post) and its post's top plate. */
export function yokeGeos(): Geo[] {
  return [box(0.04, 0.22, 0.05, 0.11, -0.08, 0), box(0.04, 0.22, 0.05, -0.11, -0.08, 0), box(0.26, 0.04, 0.06, 0, -0.19, 0), box(0.07, 0.05, 0.07, 0.11, 0.035, 0), box(0.07, 0.05, 0.07, -0.11, 0.035, 0)];
}

// --- breeching ropes ------------------------------------------------------------------------------

const ROPE_R = 0.021;
/** Points along a rope, and its sides. */
const ROPE_N = 13, ROPE_SIDES = 6;

/**
 * Two breeching ropes: each from a bolt on a cheek forward and outward to a ring bolt on the floor. Slack, it hangs down
 * and lies along the planks in a bend; when the gun has leapt back as far as it goes it is as taut as a bar, and hums. The
 * ropes' vertices are written again whenever they move (and only then); the ring bolts are fixed.
 */
export class Breeching {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private nor: Float32Array;
  private geo: THREE.BufferGeometry;
  private bolts: Carriage["bolts"];
  private length: number[];
  private floor: number;
  private last = NaN;
  private hum = 0;
  private line = new Float32Array(ROPE_N * 3);
  private t = new THREE.Vector3();
  private u = new THREE.Vector3();
  private v = new THREE.Vector3();

  constructor(bolts: Carriage["bolts"], maxBack: number, floor: number, material: THREE.Material) {
    this.bolts = bolts;
    this.floor = floor;
    // Cut to just reach the ring bolts when the carriage is as far back as it goes.
    this.length = bolts.map((bt) => 1.004 * Math.hypot(bt.a.x - bt.b.x, bt.a.y - bt.b.y, bt.a.z - maxBack - bt.b.z));
    // The ropes' vertices come first; the ring bolts follow.
    const ringBolts: Geo[] = bolts.map((bt) => {
      const g = new THREE.TorusGeometry(0.06, 0.012, 5, 10);
      g.rotateX(Math.PI / 2);
      g.translate(bt.b.x, floor + 0.014, bt.b.z);
      return paint(g, 0.3, 0.3, 0.32);
    });
    for (const bt of bolts) ringBolts.push(paint(box(0.12, 0.012, 0.12, bt.b.x, floor + 0.006, bt.b.z), 0.3, 0.3, 0.32));
    const fixed = merge(ringBolts)!, S = ROPE_SIDES + 1;
    const nRope = bolts.length * ROPE_N * S, nVert = nRope + fixed.attributes.position.count;
    this.pos = new Float32Array(nVert * 3);
    this.nor = new Float32Array(nVert * 3);
    const col = new Float32Array(nVert * 3), lay = new Float32Array(nVert * 4);
    const idx: number[] = [];
    bolts.forEach((_, r) => {
      for (let i = 0; i < ROPE_N; i++) for (let k = 0; k < S; k++) {
        const o = (r * ROPE_N + i) * S + k;
        col.set([1.05, 1, 0.92], o * 3);
        lay.set([0.01 + (i / (ROPE_N - 1)) * this.length[r], k / ROPE_SIDES, r * 0.3, 0], o * 4);
        if (i < ROPE_N - 1 && k < ROPE_SIDES) idx.push(o, o + 1, o + S, o + 1, o + S + 1, o + S);
      }
    });
    this.pos.set(fixed.attributes.position.array as Float32Array, nRope * 3);
    this.nor.set(fixed.attributes.normal.array as Float32Array, nRope * 3);
    col.set(fixed.attributes.color.array as Float32Array, nRope * 3);
    const fi = fixed.index!;
    for (let i = 0; i < fi.count; i++) idx.push(fi.getX(i) + nRope);
    this.geo = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(this.pos, 3);
    pa.setUsage(THREE.DynamicDrawUsage);
    const na = new THREE.BufferAttribute(this.nor, 3);
    na.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("position", pa);
    this.geo.setAttribute("normal", na);
    this.geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.geo.setAttribute("aGrain", new THREE.BufferAttribute(lay, 4));
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    fixed.dispose();
    this.update(0);
  }

  /** The carriage is `back` metres back, and the ropes swing `hum` metres to and fro: lay them (nothing is done if neither has moved). */
  update(back: number, hum = 0) {
    if (Math.abs(back - this.last) < 1e-4 && Math.abs(hum - this.hum) < 1e-5) return;
    this.last = back;
    this.hum = hum;
    const P = this.line, N = ROPE_N, low = this.floor + ROPE_R;
    this.bolts.forEach((bt, r) => {
      const az = bt.a.z - back, dx = bt.b.x - bt.a.x, dy = bt.b.y - bt.a.y, dz = bt.b.z - az, d = Math.hypot(dx, dy, dz), L = this.length[r];
      // What it has to spare hangs in a curve; what would lie under the floor lies along it in a bend, outward.
      const spare = L > d ? Math.sqrt(Math.max(0, L * L - d * d)) : 0, sag = spare * 0.75, out = Math.sign(bt.a.x);
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1), k = 4 * u * (1 - u), y = bt.a.y + dy * u - sag * k + hum * k, under = Math.max(0, low - y);
        P[i * 3] = bt.a.x + dx * u + out * (under * 0.55 + hum * 0.4 * k);
        P[i * 3 + 1] = Math.max(low, y);
        P[i * 3 + 2] = az + dz * u - Math.min(0.12, under * 0.3) * k;
      }
      for (let i = 0; i < N; i++) {
        const a = Math.max(0, i - 1) * 3, b = Math.min(N - 1, i + 1) * 3;
        this.ring((r * N + i) * (ROPE_SIDES + 1), i * 3, this.t.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]).normalize());
      }
    });
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
  }

  private ring(o: number, c: number, t: THREE.Vector3) {
    const u = this.u.crossVectors(t, Y);
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize();
    const v = this.v.crossVectors(t, u).normalize(), P = this.line;
    for (let k = 0; k <= ROPE_SIDES; k++) {
      const a = (k / ROPE_SIDES) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), nx = u.x * ca + v.x * sa, ny = u.y * ca + v.y * sa, nz = u.z * ca + v.z * sa, i = (o + k) * 3;
      this.pos[i] = P[c] + nx * ROPE_R;
      this.pos[i + 1] = P[c + 1] + ny * ROPE_R;
      this.pos[i + 2] = P[c + 2] + nz * ROPE_R;
      this.nor[i] = nx;
      this.nor[i + 1] = ny;
      this.nor[i + 2] = nz;
    }
  }

  dispose() {
    this.geo.dispose();
  }
}

// --- the props at the gun's side ---------------------------------------------------------------

export interface Props {
  wood: Geo[];
  iron: Geo[];
  /** Where each of the four kegs of the powder box stands (the props' frame, floor at y = 0), if the gun has one. */
  kegs: THREE.Vector3[];
  /** The glowing tip of the slow match, if it has a linstock. */
  match: THREE.Vector3 | null;
}

/** A shot garland: a low timber tray with a rail along each edge, and its round shot. */
function garland(kind: "round" | "chain", x: number, z: number, ry: number, wood: Geo[], iron: Geo[]) {
  const t = (g: Geo) => g.rotateY(ry).translate(x, 0, z);
  wood.push(t(box(1.1, 0.04, 0.42, 0, 0.02, 0)));
  wood.push(t(box(1.1, 0.07, 0.035, 0, 0.075, 0.19)));
  wood.push(t(box(1.1, 0.07, 0.035, 0, 0.075, -0.19)));
  wood.push(t(box(0.04, 0.09, 0.42, 0.53, 0.065, 0)));
  wood.push(t(box(0.04, 0.09, 0.42, -0.53, 0.065, 0)));
  if (kind === "round") {
    for (let i = 0; i < 4; i++) for (const dz of [-0.1, 0.1]) iron.push(t(ball(0.08, -0.42 + i * 0.28, 0.12, dz)));
  } else {
    for (let i = 0; i < 4; i++) {
      const cx = -0.39 + i * 0.26;
      iron.push(t(ball(0.07, cx, 0.11, -0.11)));
      iron.push(t(ball(0.07, cx, 0.11, 0.11)));
      iron.push(t(rod(new THREE.Vector3(cx, 0.11, -0.04), new THREE.Vector3(cx, 0.11, 0.04), 0.008, 5)));
    }
  }
}

/** The powder box: an open chest of planks, with iron corner straps; the kegs stand in it (see `kegGeometry`). */
function powderBox(x: number, z: number, ry: number, wood: Geo[], iron: Geo[]): THREE.Vector3[] {
  const t = (g: Geo) => g.rotateY(ry).translate(x, 0, z);
  const W = 0.62, D = 0.5, H = 0.34;
  wood.push(t(box(W, 0.04, D, 0, 0.02, 0)));
  wood.push(t(box(W, H, 0.03, 0, H / 2, D / 2 - 0.015)));
  wood.push(t(box(W, H, 0.03, 0, H / 2, -D / 2 + 0.015)));
  wood.push(t(box(0.03, H, D - 0.06, W / 2 - 0.015, H / 2, 0)));
  wood.push(t(box(0.03, H, D - 0.06, -W / 2 + 0.015, H / 2, 0)));
  wood.push(t(box(W + 0.04, 0.03, 0.05, 0, H + 0.005, D / 2 - 0.0)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) iron.push(t(box(0.04, H + 0.03, 0.04, sx * (W / 2 - 0.0), H / 2, sz * (D / 2 - 0.0))));
  iron.push(t(box(W + 0.01, 0.025, 0.035, 0, 0.19, D / 2 + 0.003)));
  iron.push(t(box(W + 0.01, 0.025, 0.035, 0, 0.19, -D / 2 - 0.003)));
  const ks: THREE.Vector3[] = [];
  for (const [kx, kz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const p = new THREE.Vector3(kx * 0.14, 0.04, kz * 0.11).applyAxisAngle(Y, ry);
    ks.push(p.add(new THREE.Vector3(x, 0, z)));
  }
  return ks;
}

/** A shell crate for a mortar: an open crate with four shells. */
function shellCrate(x: number, z: number, ry: number, wood: Geo[], iron: Geo[]) {
  const t = (g: Geo) => g.rotateY(ry).translate(x, 0, z);
  const W = 0.92, D = 0.92, H = 0.26;
  wood.push(t(box(W, 0.04, D, 0, 0.02, 0)));
  wood.push(t(box(W, H, 0.035, 0, H / 2, D / 2 - 0.0175)));
  wood.push(t(box(W, H, 0.035, 0, H / 2, -D / 2 + 0.0175)));
  wood.push(t(box(0.035, H, D - 0.07, W / 2 - 0.0175, H / 2, 0)));
  wood.push(t(box(0.035, H, D - 0.07, -W / 2 + 0.0175, H / 2, 0)));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      iron.push(t(ball(0.17, sx * 0.21, 0.04 + 0.17, sz * 0.21, 12)));
      wood.push(t(cyl(0.025, 0.025, 0.1, 6, sx * 0.21, 0.04 + 0.34, sz * 0.21)));
    }
  }
}

/** A linstock stood in a small tub of sand: a pole with a forked head, a coil of slow match and its burning end. Returns the burning end. */
function linstock(x: number, z: number, lean: THREE.Vector3, wood: Geo[]): THREE.Vector3 {
  const staves = new Profile();
  for (const [r, z1, tone] of [[0, 0, 1], [0.17, 0, 1], [0.18, 0.02, 1], [0.2, 0.26, 0.7], [0.2, 0.28, 0.7], [0.185, 0.28, 0.7], [0.18, 0.24, 0.5], [0.17, 0.215, 1.45], [0, 0.215, 1.45]]) staves.at(r, z1, tone);
  const tub = turned(staves.pts, 14);
  tub.deleteAttribute("aDeco");
  tub.rotateX(-Math.PI / 2);
  tub.translate(x, 0, z);
  wood.push(tub);
  // Hoops on the tub.
  for (const h of [0.07, 0.2]) {
    const hp = new THREE.TorusGeometry(0.19 + (h - 0.07) * 0.04, 0.012, 4, 14);
    hp.rotateX(Math.PI / 2);
    hp.translate(x, h, z);
    wood.push(paint(hp, 0.35, 0.33, 0.3));
  }
  const dir = lean.clone().setY(0).normalize().multiplyScalar(Math.sin(0.12)).setY(Math.cos(0.12));
  const base = new THREE.Vector3(x, 0.2, z);
  const top = base.clone().addScaledVector(dir, 1.55);
  wood.push(rod(base, top, 0.017, 6));
  // The forked head: two prongs and a crosspiece.
  const side = new THREE.Vector3().crossVectors(dir, Y).normalize();
  const p1 = top.clone().addScaledVector(side, 0.05).addScaledVector(dir, 0.13);
  const p2 = top.clone().addScaledVector(side, -0.05).addScaledVector(dir, 0.13);
  wood.push(rod(top, p1, 0.01, 5));
  wood.push(rod(top, p2, 0.01, 5));
  // The coil of match round the pole, and a tail to the fork.
  for (let i = 0; i < 4; i++) {
    const c = new THREE.TorusGeometry(0.03, 0.007, 4, 9);
    c.rotateX(Math.PI / 2);
    c.translate(0, 0, 0);
    paint(c, 0.28, 0.26, 0.22);
    c.translate(base.x + dir.x * (0.95 + i * 0.022), base.y + dir.y * (0.95 + i * 0.022), base.z + dir.z * (0.95 + i * 0.022));
    wood.push(c);
  }
  const tip = p1.clone().addScaledVector(dir, 0.07).addScaledVector(side, 0.02);
  wood.push(paint(rod(base.clone().addScaledVector(dir, 1.05), tip, 0.006, 4), 0.25, 0.22, 0.18));
  return tip;
}

/** The things stood beside a gun (the gun's rest frame: +Z ahead, +X to the gunner's left, y = 0 the floor). Swivel: none. */
export function propsFor(kind: "longGun" | "mortar" | "chainShot" | "swivel"): Props {
  const wood: Geo[] = [];
  const iron: Geo[] = [];
  let kegs: THREE.Vector3[] = [];
  let match: THREE.Vector3 | null = null;
  const toGun = (x: number, z: number) => new THREE.Vector3(-x, 0, -z);
  if (kind === "longGun") {
    kegs = powderBox(1.95, -1.75, 0, wood, iron);
    garland("round", -1.95, -1.75, 0, wood, iron);
    // (Out to the side: anywhere behind the gun, or before it, it stands up into the gunner's view when he has turned that way.)
    match = linstock(2.55, -1.35, toGun(2.55, -1.35), wood);
  } else if (kind === "chainShot") {
    kegs = powderBox(1.35, -0.85, 0, wood, iron);
    garland("chain", -1.5, -0.5, Math.PI / 2, wood, iron);
    match = linstock(2.05, -0.35, toGun(2.05, -0.35), wood);
  } else if (kind === "mortar") {
    kegs = powderBox(1.9, -0.9, 0, wood, iron);
    shellCrate(-1.9, -0.5, 0, wood, iron);
    match = linstock(1.5, 0.6, toGun(1.5, 0.6), wood);
  }
  return { wood, iron, kegs, match };
}

/** One powder keg standing on its base (y from 0 to 0.36), axis up, with iron hoops painted in. */
export function kegGeometry(): Geo {
  const pts: Array<[number, number]> = [];
  const cols: Array<[number, number, number]> = [];
  const wood: [number, number, number] = [1, 1, 1];
  const band: [number, number, number] = [0.34, 0.32, 0.3];
  const prof: Array<[number, number, boolean]> = [[0, 0, false], [0.085, 0, false], [0.103, 0.09, false], [0.108, 0.095, true], [0.108, 0.12, true], [0.116, 0.18, false], [0.108, 0.24, true], [0.108, 0.265, true], [0.103, 0.27, false], [0.086, 0.36, false], [0, 0.36, false]];
  for (const [r, y, b] of prof) {
    pts.push([r, y]);
    cols.push(b ? band : wood);
  }
  const g = new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)),
    10,
  );
  grainRound(g, 0.36, 0.1, 0.3);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set(cols[i % pts.length], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
  g.deleteAttribute("uv");
  return g;
}

/** The slow match's bead and glow: a small sphere and a camera facing quad in one geometry (uv at the sphere's middle, so it burns brightest), drawn additively as one instanced mesh for every gun. */
export function glowGeometry(): Geo {
  const quad = new THREE.PlaneGeometry(0.17, 0.17);
  const bead = new THREE.SphereGeometry(0.018, 6, 4);
  const uv = new Float32Array(bead.attributes.position.count * 2).fill(0.5);
  bead.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return mergeGeometries([quad, bead]);
}

// --- the slow match's glow -------------------------------------------------------------------------

/** The slow match's glow: additive, warm orange, brightest at the middle of its quad. */
export function glowMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial();
  m.name = "gun-glow";
  m.transparent = true;
  m.depthWrite = false;
  m.blending = THREE.AdditiveBlending;
  m.toneMapped = false;
  const d: N = uv().sub(0.5).length().mul(2);
  const f: N = float(1).sub(smoothstep(0, 1, d));
  const f2: N = f.mul(f);
  m.colorNode = vec3(1.0, 0.38, 0.08).mul(f2.mul(1.3));
  m.opacityNode = f2;
  noAoNormal(m);
  return m;
}
