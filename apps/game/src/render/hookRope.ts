// A rope with a hook (5.5): what the nation of rope brings where others bring a
// ladder (ladders.ts). An iron with three prongs, a hemp rope with a knot every
// half a metre, and through each knot a stick somebody cut on the way. Its
// shapes: taut up a wall, lying as it fell, carried between two, and its parts
// for when it is thrown. All in the guns' own wood material (STUFF). Along +y
// from its foot, +z the side whoever climbs is on. Render only.

import * as THREE from "three/webgpu";
import { STUFF } from "./gunMaterials";
import { grainRound, merge, paint, rod } from "./gunModel";

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Half a metre from knot to knot, the first so high: where a ladder has its rungs (ladders.ts). */
const STEP = 0.5, FIRST = 0.35, R = 0.024;

const own = (a: number, b: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7 + 4.7) * 43758.5453;
  return h - Math.floor(h);
};
const plain = (g: Geo, r: number, gr: number, b: number): Geo => {
  const n = g.attributes.position.count, a = new Float32Array(n * 4);
  for (let i = 3; i < a.length; i += 4) a[i] = STUFF.plain;
  g.setAttribute("aGrain", new THREE.BufferAttribute(a, 4));
  return paint(g, r, gr, b);
};
const iron = (g: Geo, k = 1): Geo => plain(g, 0.085 * k, 0.078 * k, 0.07 * k);

/** A rope through these points. */
function along(pts: THREE.Vector3[], r: number, k = 1, rows = pts.length * 2): Geo {
  const c = new THREE.CatmullRomCurve3(pts), g = grainRound(new THREE.TubeGeometry(c, rows, r, 6), c.getLength(), 0, 0, true, STUFF.rope);
  g.deleteAttribute("uv");
  return paint(g, k, k * 0.98, k * 0.94);
}

/** The iron: a shank with an eye, its root at 0 and its crown up at +y, and three prongs that come back down and out. */
function irons(): Geo[] {
  const out: Geo[] = [iron(rod(V(0, 0, 0), V(0, 0.36, 0), 0.02, 7), 1.1), iron(new THREE.TorusGeometry(0.04, 0.013, 5, 10).translate(0, -0.035, 0), 1.3), iron(new THREE.SphereGeometry(0.034, 8, 6).translate(0, 0.36, 0), 1.2)];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2 + Math.PI / 2, c = Math.cos(a), s = Math.sin(a), at = (r: number, y: number) => V(c * r, y, s * r), arc = new THREE.CatmullRomCurve3([at(0, 0.35), at(0.09, 0.42), at(0.19, 0.36), at(0.235, 0.22)]);
    const g = new THREE.TubeGeometry(arc, 7, 0.016, 5);
    g.deleteAttribute("uv");
    out.push(iron(g, 1.15), iron(new THREE.ConeGeometry(0.03, 0.11, 4).rotateX(Math.PI).translate(c * 0.243, 0.17, s * 0.243), 1.9));
  }
  return out;
}

/** The iron by itself (in the air): its eye at 0, the crown away along +y. */
export const grapnelGeo = (): Geo => merge(irons())!;
/** A metre of the rope, from 0 along +y (stretched to whatever length of it is wanted). */
export const throwGeo = (): Geo => paint(grainRound(new THREE.CylinderGeometry(R, R, 1, 6, 1, true).translate(0, 0.5, 0), 1, 0, 0, false, STUFF.rope), 1, 0.97, 0.92);

/** Where the wall's edge is, along the rope and off the line from its foot to where a ladder's top would be (m; a ladder stands half a metre over the wall, and a hand's breadth out from it: content, `ladderSpots`), and how that line leans (rad from level). */
const EDGE = { before: 0.43, in: 0.235, lean: 1.236 } as const;
/** Where the iron lies, from the top of that line: over the edge and on the stone, its crown inwards (m: how far under it, how far in). */
export const IRON = { under: 0.44, in: 0.15 } as const;

/** The whole of it, `len` long: taut (`fallen` false) and over the wall's edge, or in bends on the ground, its sticks every way. */
export function hookRopeGeo(len: number, fallen: boolean): Geo {
  const edge = len - EDGE.before, over = (y: number) => Math.max(0, Math.min(1, (y - edge) / 1.3 + 1));
  const out: Geo[] = [], n = Math.floor((len - FIRST - 0.2) / STEP) + 1, side = (y: number) => (fallen ? 0.5 * Math.sin(y * 1.25) + 0.22 * Math.sin(y * 2.9 + 1) : 0.012 * Math.sin(y * 2.3)), deep = (y: number) => (fallen ? 0.03 + 0.05 * Math.abs(Math.sin(y * 3.1)) : -0.05 * Math.sin((Math.PI * y) / len) * (1 - over(y)) - EDGE.in * over(y) ** 2);
  const top = fallen ? len - 0.12 : edge, pts: THREE.Vector3[] = [];
  for (let y = fallen ? 0 : 0.02; y < top - 0.2; y += fallen ? 0.28 : 0.55) pts.push(V(side(y), y, deep(y)));
  pts.push(V(side(top), top, deep(top)));
  // (Where the iron's eye is: the way up and the way in, along the rope and across it.)
  const up = Math.sin(EDGE.lean), on = Math.cos(EDGE.lean), eye = V(0, len - IRON.under * up + IRON.in * on, -IRON.under * on - IRON.in * up);
  if (!fallen) pts.push(eye);
  out.push(along(pts, R, 1, fallen ? 64 : 44));
  for (let k = 0; k < n; k++) {
    const y = FIRST + k * STEP, x = side(y), z = deep(y), c = 0.86 + own(k, 1) * 0.25;
    // The knot: two fat turns; the stick through it, neither quite level nor quite straight.
    for (const s of [-1, 1]) out.push(paint(grainRound(new THREE.TorusGeometry(0.033, 0.021, 5, 9), 0.21, 0, 0, true, STUFF.rope).rotateX(Math.PI / 2 + s * 0.35).translate(x, y + s * 0.021, z), c, c * 0.97, c * 0.92));
    const turn = fallen ? own(k, 5) * 3.14 : (own(k, 5) - 0.5) * 0.14, tilt = (own(k, 7) - 0.5) * (fallen ? 0.3 : 0.13), half = 0.235 + own(k, 9) * 0.035, t = 0.85 + own(k, 11) * 0.4;
    out.push(paint(rod(V(-half, 0, 0), V(half, 0, 0), 0.0175, 6).rotateZ(tilt).rotateY(turn).translate(x, y + 0.005, z + 0.018), t, t * 0.95, t * 0.87));
  }
  // The iron flat on the wall with two of its prongs in the joints; what is left of the rope in a heap at the foot.
  for (const g of irons()) out.push(fallen ? g.rotateX(1.35).translate(side(top), top - 0.05, deep(top)) : g.rotateX(0.24 - EDGE.lean).translate(eye.x, eye.y, eye.z));
  if (!fallen) {
    const heap: THREE.Vector3[] = [];
    for (let i = 0; i <= 22; i++) {
      const a = i * 0.72, r = 0.17 + 0.05 * Math.sin(i * 1.9) + i * 0.003;
      heap.push(V(Math.cos(a) * r * 1.2, 0.03 + (i % 5) * 0.006, 0.2 + Math.sin(a) * r + (i > 19 ? (i - 19) * 0.14 : 0)));
    }
    heap.unshift(V(0, 0.16, 0.0));
    // (It lies on the ground there, and the rope leans: turned back by as much.)
    out.push(along(heap, R, 0.95, 70).rotateX(-0.34));
  }
  return merge(out)!;
}

/** As two of them carry it: a coil over a shoulder each, a bight of rope between them, the iron hung from the front one. +y the way they go, +z up; 0 where the back end of a ladder would be. */
export function carriedHookGeo(len: number): Geo {
  const out: Geo[] = [], mid = len / 2;
  for (const [y, n, r] of [[mid + 1.8, 7, 0.27], [mid - 1.8, 5, 0.25]] as const) for (let k = 0; k < n; k++) {
    const c = 0.84 + own(k, 2) * 0.24, R2 = r + (own(k, 3) - 0.5) * 0.05, g = grainRound(new THREE.TorusGeometry(R2, R, 5, 16), 2 * Math.PI * R2, 0, 0, true, STUFF.rope);
    // Upright across his way, hanging from the shoulder on one side down to the hip on the other.
    out.push(paint(g.rotateX(Math.PI / 2).scale(0.78, 1, 1.2).rotateY(0.32).translate((own(k, 4) - 0.5) * 0.05, y + (k - n / 2) * 0.034, -0.27), c, c * 0.97, c * 0.92));
  }
  out.push(along([V(0.05, mid + 1.68, -0.02), V(0.02, mid + 1.1, -0.34), V(-0.02, mid, -0.56), V(0.0, mid - 1.1, -0.38), V(0.03, mid - 1.68, -0.02)], R, 0.95, 20));
  for (let k = 0; k < 4; k++) out.push(paint(rod(V(-0.23, 0, 0), V(0.23, 0, 0), 0.0175, 6).rotateY(own(k, 6)).translate(0, mid - 0.75 + k * 0.5, [-0.44, -0.54, -0.55, -0.45][k]), 1.05, 1, 0.9));
  for (const g of irons()) out.push(g.rotateX(Math.PI).scale(1, 1, 1).rotateX(Math.PI / 2).translate(0.3, mid + 1.95, -0.42));
  return merge(out)!;
}
