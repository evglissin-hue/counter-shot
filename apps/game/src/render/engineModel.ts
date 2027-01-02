// The carpentry of the engines (phase 5, 5.1): a trebuchet and a catapult in the same worn timber, iron and rope as the
// guns, built to the measures the sim swings (content engines.ts): the arm that is drawn is the arm that throws. Pieces are
// merged per material, so an engine is a handful of draws. Render only.
//
// Everything is in the machine's own frame: the foot of its axle on the ground at 0, y up, +z the way it throws, and +x to
// the gunner's left. A trebuchet's arm turns about its axle with its short end at +z; its box hangs from the pin at the end.

import * as THREE from "three/webgpu";
import { clamp, color, float, mix, normalWorld, positionLocal, smoothstep, texture, vec2, vertexColor } from "three/tsl";
import { CATAPULT, TREBUCHET } from "@keepfall/content";
import { block, box, grain, grainRound, paint, rod } from "./gunModel";
import { bumpNormal, type N } from "./tslUtils";
import { applyCloudShadow } from "./clouds";
import { WEATHER } from "./weather";

type Geo = THREE.BufferGeometry;
type P3 = readonly [number, number, number];

const V = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);
const Z = new THREE.Vector3(0, 0, 1);

/** A small hash of whole numbers to 0..1, for the wear on each timber (render only). */
const worn = (a: number, b: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};
let count = 0;
/** From here on timbers are worn as the n-th and those after it are (so that what is built looks the same whenever it is built). */
export const wornFrom = (n: number) => void (count = n);
/** Paint a timber: each a little lighter or darker, greyer or browner than the next; where it is pale already (a worn edge) it stays the paler. */
export const timber = (g: Geo, k = 1): Geo => {
  const t = (0.8 + worn(++count, 3) * 0.32) * k, w = worn(count, 9) * 0.07, was = g.attributes.color;
  if (!was) return paint(g, t, t * (0.985 - w * 0.4), t * (0.97 - w));
  for (let i = 0; i < was.count; i++) was.setXYZ(i, was.getX(i) * t, was.getY(i) * t * (0.985 - w * 0.4), was.getZ(i) * t * (0.97 - w));
  return g;
};

/** A squared timber from a to b, w across and h deep (h towards `up`), its ends sawn square, its edges knocked off by years of handling. */
export function beam(a: P3, b: P3, w: number, h: number, k = 1, up: P3 = [0, 1, 0]): Geo {
  const A = V(a), B = V(b), d = new THREE.Vector3().subVectors(B, A), len = d.length();
  d.normalize();
  const U = V(up), side = new THREE.Vector3().crossVectors(U, d);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const top = new THREE.Vector3().crossVectors(d, side);
  const g = block(w, h, len, 0, 0, 0, Math.min(0.03, Math.min(w, h) * 0.12), 1.2);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(side, top, d));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return timber(g, k);
}

/** A squared timber along z that narrows from one end to the other, in lengths of about a metre (it bends: engines.ts), its edges planed off. */
export function taper(z0: number, w0: number, h0: number, z1: number, w1: number, h1: number, k = 1): Geo {
  const len = Math.abs(z1 - z0), rows = Math.max(1, Math.round(len)), g = new THREE.BufferGeometry(), pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  /** Round the timber: four faces and the four slopes where its corners were, each with its own way out (x, y, then the way, then how pale). */
  const C = 0.09, E = Math.SQRT1_2, round: Array<[number, number, number, number, number]> = [];
  for (const [nx, ny] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
    // From this face's own two edges, the second of which is where the slope to the next face begins.
    const k = 0.5 - C, b: [number, number] = [nx * 0.5 - ny * k, ny * 0.5 + nx * k], sx = (nx - ny) * E, sy = (ny + nx) * E;
    round.push([nx * 0.5 + ny * k, ny * 0.5 - nx * k, nx, ny, 1], [...b, nx, ny, 1], [...b, sx, sy, 1.2], [nx * k - ny * 0.5, ny * k + nx * 0.5, sx, sy, 1.2]);
  }
  for (let i = 0; i <= rows; i++) {
    const t = i / rows, w = w0 + (w1 - w0) * t, h = h0 + (h1 - h0) * t;
    for (const [x, y, nx, ny, tone] of round) {
      pos.push(x * w, y * h, z0 + (z1 - z0) * t);
      nor.push(nx, ny, 0);
      col.push(tone, tone, tone);
    }
  }
  const S = round.length, turn = z1 > z0;
  for (let i = 0; i < rows; i++) for (let j = 0; j < S; j += 2) {
    const a = i * S + j, b = a + 1, c = a + S, d = b + S;
    if (turn) idx.push(a, b, c, c, b, d);
    else idx.push(a, c, b, b, c, d);
  }
  // Its sawn ends.
  for (const [row, n] of [[0, turn ? -1 : 1], [rows, turn ? 1 : -1]] as const) {
    const o = pos.length / 3, t = row / rows, w = w0 + (w1 - w0) * t, h = h0 + (h1 - h0) * t;
    for (const [x, y] of round) {
      pos.push(x * w, y * h, z0 + (z1 - z0) * t);
      nor.push(0, 0, n);
      col.push(1, 1, 1);
    }
    for (let j = 1; j + 1 < S; j++) if (n > 0) idx.push(o, o + j, o + j + 1);
    else idx.push(o, o + j + 1, o + j);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return timber(grain(g, 2, worn(count, 5)), k);
}

/** An iron strap round a timber along z. */
export const strap = (z: number, w: number, h: number, wide = 0.09): Geo => box(w + 0.05, h + 0.05, wide, 0, 0, z);

/** Turns of rope laid side by side round a timber along z. */
export function lashing(z: number, w: number, h: number, turns: number): Geo[] {
  const out: Geo[] = [];
  for (let i = 0; i < turns; i++) {
    const g = grainRound(new THREE.TorusGeometry(0.5, 0.042, 5, 4), 2 * (w + h), 0, 0, true);
    g.rotateZ(Math.PI / 4);
    g.scale((w + 0.07) * Math.SQRT2, (h + 0.07) * Math.SQRT2, 1);
    g.translate(0, 0, z - i * 0.075);
    const k = 0.85 + worn(i, z * 10) * 0.3;
    out.push(paint(g, k, k, k));
  }
  return out;
}

/** A spoked wheel about x whose spokes run on past the rim as handles: what the crew wind an engine down with. */
function windingWheel(x: number, y: number, z: number, r: number, spokes: number): { wood: Geo[]; iron: Geo[] } {
  const wood: Geo[] = [], iron: Geo[] = [];
  const rim = grainRound(new THREE.TorusGeometry(r, 0.055, 6, 20), 2 * Math.PI * r, 0.055, 0.4, true);
  rim.rotateY(Math.PI / 2);
  rim.translate(x, y, z);
  wood.push(timber(rim, 0.9));
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    wood.push(beam([x, y, z], [x, y + s * (r + 0.32), z + c * (r + 0.32)], 0.075, 0.075, 1, [1, 0, 0]));
  }
  iron.push(rod(V([x - 0.1, y, z]), V([x + 0.1, y, z]), 0.17, 10));
  return { wood, iron };
}

/** What an engine is drawn from: the frame, and what turns with the arm, with the box and with the winch, each per material. */
export interface EngineGeos {
  frame: { wood: Geo[]; iron: Geo[]; rope: Geo[] };
  /** About the axle: at the origin, the short end towards +z (a catapult's arm lies back along -z). */
  arm: { wood: Geo[]; iron: Geo[]; rope: Geo[] };
  /** Hung from the pin, which is its origin (a catapult has none). */
  box: { wood: Geo[]; iron: Geo[] };
  /** About its own axis along x, at `winchAt`. */
  winch: { wood: Geo[]; iron: Geo[]; rope: Geo[] };
  winchAt: P3;
  /** Where the pennon's staff ends (it shows the wind), and where the stones lie that are waiting (each a place for one). */
  staff: P3;
  heap: P3[];
}

/** Where the great stones lie beside a trebuchet, the first six for show; as many as there are where they are counted. */
export const GREAT_HEAP: P3[] = [[4.3, 0.5, -5.2], [4.5, 0.5, -3.95], [5.5, 0.5, -4.7], [5.35, 0.5, -3.4], [4.75, 1.36, -4.5], [5.4, 0.5, -6.0], [6.7, 0.5, -5.35], [6.6, 0.5, -4.0], [5.95, 1.36, -5.3], [5.9, 1.36, -4.1], [6.5, 0.5, -2.75], [7.8, 0.5, -4.6]];

/** The great machine: sills on the ground, two trestles with the axle across them, a trough for the stone, a windlass behind. */
export function trebuchetGeos(): EngineGeos {
  count = 0;
  const T = TREBUCHET, H = T.axle;
  const wood: Geo[] = [], iron: Geo[] = [], rope: Geo[] = [];
  const X = 1.78;
  for (const s of [-1, 1]) {
    const x0 = s * (X + 0.14), x1 = s * X;
    // Sills along, long behind where the arm comes down.
    wood.push(beam([x0, 0.27, -6.6], [x0, 0.27, 4.7], 0.46, 0.5, 0.86));
    // The trestle: two legs, a post under the axle, two rails, and braces between.
    wood.push(beam([x0, 0.45, -3.7], [x1, H - 0.18, -0.24], 0.4, 0.44, 1, [0, 0, 1]), beam([x0, 0.45, 3.5], [x1, H - 0.18, 0.24], 0.4, 0.44, 1, [0, 0, -1]));
    wood.push(beam([x0, 0.5, 0], [x1, H - 0.3, 0], 0.32, 0.34, 0.94, [0, 0, 1]));
    wood.push(beam([x0, 2.35, -2.75], [x0, 2.35, 2.6], 0.24, 0.32), beam([x1, 4.6, -1.52], [x1, 4.6, 1.46], 0.24, 0.3));
    wood.push(beam([x0 + s * 0.2, 0.5, -2.9], [x1 + s * 0.2, 4.55, -0.1], 0.16, 0.24, 0.92, [0, 0, 1]), beam([x0 + s * 0.2, 0.5, 2.7], [x1 + s * 0.2, 4.55, 0.1], 0.16, 0.24, 0.92, [0, 0, -1]));
    // A shore from an outrigger, so that it does not walk over sideways as the box comes down.
    wood.push(beam([s * 3.7, 0.36, -0.55], [s * (X + 0.2), 5.7, -0.08], 0.26, 0.28, 0.95, [0, 0, 1]), beam([s * 3.7, 0.36, 0.55], [s * (X + 0.2), 5.7, 0.08], 0.26, 0.28, 0.95, [0, 0, 1]));
    // The block the axle turns in, capped with iron.
    wood.push(timber(box(0.62, 0.62, 0.92, x1, H - 0.16, 0), 0.9));
    iron.push(box(0.66, 0.09, 0.96, x1, H + 0.2, 0), box(0.68, 0.5, 0.08, x1, H - 0.1, 0.4), box(0.68, 0.5, 0.08, x1, H - 0.1, -0.4));
    for (const [y, z] of [[2.35, -2.72], [2.35, 2.56], [4.6, -1.5], [4.6, 1.44]] as const) iron.push(box(0.5, 0.16, 0.16, y > 3 ? x1 : x0, y, z));
    // The windlass's posts.
    wood.push(beam([x0, 0.4, -5.3], [x0, 2.05, -5.3], 0.3, 0.42, 0.95, [0, 0, 1]), beam([x0, 0.5, -4.1], [x0, 1.7, -5.15], 0.18, 0.22, 0.9, [0, 0, 1]));
    iron.push(box(0.36, 0.08, 0.5, x0, 1.92, -5.3));
    // Where the timbers of the foot are bound.
    for (const z of [-3.6, 3.4]) rope.push(...lashing(z + 0.1, 0.5, 0.54, 4).map((g) => (g.translate(x0, 0.3, 0), g)));
  }
  // Sleepers across, the middle ones out to the shores.
  for (const [z, half] of [[-6.2, 2.3], [-3.7, 2.4], [-0.55, 4.0], [0.55, 4.0], [3.5, 2.4], [4.4, 2.2]] as const) wood.push(beam([-half, 0.1, z], [half, 0.1, z], 0.4, 0.3, 0.8));
  // The trough the stone slides along: boards, and a low rail either side.
  for (let i = 0; i < 4; i++) wood.push(timber(box(0.29, 0.07, 11.6, (i - 1.5) * 0.305, 0.0, -3.4), 1.06));
  for (const s of [-1, 1]) wood.push(beam([s * 0.72, 0.16, -9.2], [s * 0.72, 0.16, 2.4], 0.1, 0.3, 0.95));
  for (const z of [-8.6, -7.4]) wood.push(beam([-0.95, -0.08, z], [0.95, -0.08, z], 0.22, 0.14, 0.8));

  // The arm: a mast's worth of timber, heavy at the butt, bound with iron and rope.
  const A = { wood: [] as Geo[], iron: [] as Geo[], rope: [] as Geo[] };
  A.wood.push(taper(T.short + 0.42, 0.62, 0.74, -0.8, 0.62, 0.74), taper(-0.8, 0.56, 0.68, -4.6, 0.46, 0.52, 1.05), taper(-4.6, 0.42, 0.46, -7.9, 0.33, 0.35), taper(-7.9, 0.3, 0.31, -T.long - 0.12, 0.2, 0.2, 1.08));
  // A fish on either side where the pieces of the mast are scarfed together.
  for (const s of [-1, 1]) A.wood.push(taper(-3.7, 0.12, 0.34, -5.6, 0.1, 0.28, 0.9).translate(s * 0.27, 0, 0));
  for (const [z, w, h] of [[T.short + 0.25, 0.62, 0.74], [1.5, 0.62, 0.74], [0.55, 0.62, 0.74], [-0.55, 0.62, 0.74], [-2.2, 0.52, 0.63], [-9.2, 0.25, 0.26]] as const) A.iron.push(strap(z, w, h));
  for (const [z, w, h, n] of [[-3.75, 0.6, 0.55, 5], [-5.25, 0.56, 0.45, 5], [-7.2, 0.38, 0.4, 4], [-8.45, 0.3, 0.31, 3]] as const) A.rope.push(...lashing(z, w, h, n));
  A.iron.push(rod(V([-X - 0.42, 0, 0]), V([X + 0.42, 0, 0]), 0.17, 12), rod(V([-1.32, 0, T.short]), V([1.32, 0, T.short]), 0.1, 10));
  // The prong the free end of the sling slips off.
  A.iron.push(rod(V([0, 0, -T.long]), V([0, 0.1, -T.long - 0.34]), 0.045, 6), rod(V([0, 0.1, -T.long - 0.34]), V([0, 0.3, -T.long - 0.5]), 0.035, 6));

  // The box: a crate as deep as a man, open at the top, on two iron hangers.
  const B = { wood: [] as Geo[], iron: [] as Geo[] };
  const top = -T.hang + 0.95, foot = -T.hang - 0.95, half = 1.08;
  for (const s of [-1, 1]) {
    for (const u of [-1, 1]) {
      B.iron.push(rod(V([s * 1.2, 0.02, 0]), V([s * (half + 0.03), top - 0.1, u * 0.78]), 0.055, 6));
      B.wood.push(beam([s * (half - 0.05), foot - 0.06, u * (half - 0.05)], [s * (half - 0.05), top + 0.08, u * (half - 0.05)], 0.2, 0.2, 0.9, [0, 0, 1]));
    }
    for (let k = 0; k < 6; k++) {
      const y = foot + 0.17 + k * 0.32;
      B.wood.push(timber(box(0.08, 0.3, 2 * half, s * half, y, 0)), timber(box(2 * half, 0.3, 0.08, 0, y, s * half)));
    }
    for (const y of [foot + 0.3, top - 0.28]) B.iron.push(box(0.03, 0.12, 2 * half + 0.06, s * (half + 0.05), y, 0), box(2 * half + 0.06, 0.12, 0.03, 0, y, s * (half + 0.05)));
  }
  B.wood.push(timber(box(2 * half, 0.12, 2 * half, 0, foot, 0), 0.7));
  for (const z of [-0.55, 0.55]) B.wood.push(beam([-half - 0.08, foot - 0.12, z], [half + 0.08, foot - 0.12, z], 0.2, 0.16, 0.85));

  // The windlass: a drum with the hauling rope on it, and a wheel at either end.
  const W = { wood: [] as Geo[], iron: [] as Geo[], rope: [] as Geo[] };
  W.wood.push(paint(rod(V([-1.75, 0, 0]), V([1.75, 0, 0]), 0.2, 12), 1, 0.97, 0.93));
  for (let i = 0; i < 9; i++) {
    const g = grainRound(new THREE.TorusGeometry(0.235, 0.042, 5, 14), 1.48, 0, 0, true);
    g.rotateY(Math.PI / 2);
    g.translate((i - 4) * 0.085, 0, 0);
    W.rope.push(paint(g, 0.95, 0.95, 0.95));
  }
  for (const s of [-1, 1]) {
    const w = windingWheel(s * 2.34, 0, 0, 0.98, 8);
    W.wood.push(...w.wood);
    W.iron.push(...w.iron, rod(V([s * 1.7, 0, 0]), V([s * 2.3, 0, 0]), 0.075, 8));
  }
  wood.push(beam([X, H + 0.1, -0.1], [X, H + 3.4, -0.1], 0.09, 0.09, 0.9, [0, 0, 1]));
  // Two rungs of a ladder up the near trestle, for whoever greases the axle.
  for (let i = 0; i < 7; i++) wood.push(beam([-X - 0.42, 0.9 + i * 0.68, -3.05 + i * 0.335], [-X + 0.3, 0.9 + i * 0.68, -3.05 + i * 0.335], 0.07, 0.07, 1.1));

  return { frame: { wood, iron, rope }, arm: A, box: B, winch: W, winchAt: [0, 1.9, -5.3], staff: [X, H + 3.4, -0.1], heap: GREAT_HEAP };
}

/** The small one: a low bed, a skein of twisted rope the arm stands in, a padded beam on two posts that stops it, a winch behind. */
export function catapultGeos(): EngineGeos {
  count = 100;
  const C = CATAPULT, H = C.axle;
  const wood: Geo[] = [], iron: Geo[] = [], rope: Geo[] = [];
  const X = 0.86;
  // Where the arm meets the beam.
  const s0 = Math.sin(C.stop), c0 = Math.cos(C.stop), at = 2.15, by = H + s0 * at, bz = -c0 * at;
  for (const s of [-1, 1]) {
    const x = s * X;
    wood.push(beam([x, 0.24, -4.5], [x, 0.24, 1.35], 0.26, 0.46, 0.88));
    // The cheeks the rope is twisted between.
    wood.push(timber(box(0.24, 1.25, 1.05, x, 0.92, 0), 0.95));
    iron.push(box(0.3, 0.08, 1.12, x, 1.5, 0), box(0.3, 1.2, 0.07, x, 0.92, 0.5), box(0.3, 1.2, 0.07, x, 0.92, -0.5));
    // The washer the skein is wound up with, outside each cheek.
    iron.push(rod(V([s * (X + 0.12), H, 0]), V([s * (X + 0.24), H, 0]), 0.3, 14), rod(V([s * (X + 0.27), H, -0.42]), V([s * (X + 0.27), H, 0.42]), 0.04, 6));
    // The posts and their props.
    wood.push(beam([x, 0.4, bz + 0.62], [x, by + 0.42, bz + 0.3], 0.24, 0.3, 1, [0, 0, 1]), beam([x, 0.42, 1.15], [x, by + 0.12, bz + 0.42], 0.18, 0.22, 0.95, [0, 0, 1]));
    for (const z of [-4.1, 1.1]) iron.push(box(0.3, 0.06, 0.12, x, 0.48, z));
  }
  for (const z of [-4.2, -2.4, 1.1]) wood.push(beam([-1.15, 0.12, z], [1.15, 0.12, z], 0.24, 0.24, 0.8));
  // The beam, with a straw bag lashed on it for the arm to come up against.
  const front: P3 = [0, by + 0.12, bz + 0.42];
  wood.push(beam([-X - 0.2, front[1], front[2]], [X + 0.2, front[1], front[2]], 0.34, 0.3, 0.95));
  // (Straw, wound round and round with cord.)
  const pad = grainRound(new THREE.CapsuleGeometry(0.17, 0.78, 4, 10), 0.6, 0, 0);
  pad.rotateZ(Math.PI / 2);
  pad.scale(1, 1.1, 0.9);
  pad.translate(0, by + 0.05, bz + 0.17);
  rope.push(paint(pad, 1.25, 1.2, 1.1));
  for (const x of [-0.34, 0, 0.34]) {
    const g = grainRound(new THREE.TorusGeometry(0.28, 0.03, 5, 12), 1.76, 0, 0, true);
    g.rotateY(Math.PI / 2);
    g.translate(x, front[1] - 0.02, front[2] - 0.12);
    rope.push(paint(g, 0.7, 0.7, 0.7));
  }
  // The skein: strands of rope from cheek to cheek, twisted, with the arm's foot through the middle.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 0.2, t = 1.1;
    for (const s of [-1, 1]) rope.push(paint(rod(V([s * 0.1, H + Math.sin(a) * r * 0.75, Math.cos(a) * r * 0.75]), V([s * (X - 0.1), H + Math.sin(a + s * t) * r, Math.cos(a + s * t) * r]), 0.042, 5), 0.8 + (i % 3) * 0.16, 0.8 + (i % 3) * 0.16, 0.78 + (i % 3) * 0.15));
  }
  // The winch's cheeks, at the back.
  for (const s of [-1, 1]) wood.push(beam([s * X, 0.4, -4.15], [s * X, 1.12, -4.15], 0.22, 0.34, 0.95, [0, 0, 1]));

  const A = { wood: [] as Geo[], iron: [] as Geo[], rope: [] as Geo[] };
  const cz = -C.arm - C.cup.out, k = C.cup.half;
  A.wood.push(taper(0.42, 0.26, 0.3, -C.arm - 0.1, 0.17, 0.19, 1.05));
  // The cup: a shallow tray with a high back edge, hooped.
  A.wood.push(timber(box(2 * k, 0.08, 2 * k, 0, 0.05, cz)), timber(box(2 * k, 0.4, 0.08, 0, 0.26, cz - k)), timber(box(0.08, 0.32, 2 * k, k, 0.22, cz)), timber(box(0.08, 0.32, 2 * k, -k, 0.22, cz)), timber(box(2 * k, 0.12, 0.07, 0, 0.12, cz + k)));
  A.iron.push(box(2 * k + 0.12, 0.06, 0.05, 0, 0.3, cz - k - 0.03), box(0.05, 0.06, 2 * k + 0.1, k + 0.04, 0.26, cz), box(0.05, 0.06, 2 * k + 0.1, -k - 0.04, 0.26, cz), strap(-2.15, 0.2, 0.23, 0.12), strap(-3.0, 0.18, 0.2));
  A.rope.push(...lashing(-1.0, 0.24, 0.27, 5), ...lashing(-2.7, 0.2, 0.22, 3));

  const W = { wood: [] as Geo[], iron: [] as Geo[], rope: [] as Geo[] };
  W.wood.push(paint(rod(V([-1.0, 0, 0]), V([1.0, 0, 0]), 0.11, 10), 1, 0.97, 0.93));
  for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
    const a = (i * Math.PI) / 2 + (s > 0 ? 0.6 : 0);
    W.wood.push(beam([s * 1.06, -Math.sin(a) * 0.52, -Math.cos(a) * 0.52], [s * 1.06, Math.sin(a) * 0.52, Math.cos(a) * 0.52], 0.06, 0.06, 1.05, [1, 0, 0]));
  }
  for (let i = 0; i < 5; i++) {
    const g = grainRound(new THREE.TorusGeometry(0.125, 0.026, 5, 12), 0.79, 0, 0, true);
    g.rotateY(Math.PI / 2);
    g.translate((i - 2) * 0.056, 0, 0);
    W.rope.push(paint(g, 0.95, 0.95, 0.95));
  }
  return { frame: { wood, iron, rope }, arm: A, box: { wood: [], iron: [] }, winch: W, winchAt: [0, 0.95, -4.15], staff: [-X, by + 0.4, bz + 0.3], heap: [[1.75, 0.16, -2.9], [1.95, 0.16, -2.55], [2.12, 0.16, -2.95], [1.72, 0.16, -2.2], [2.05, 0.16, -2.15], [1.9, 0.42, -2.7], [1.9, 0.42, -2.35], [2.4, 0.16, -2.6]] };
}

/** A boulder about a metre through: a round of stone somebody has knocked the corners off, r its radius. Which one it is says how it is shaped. */
export function boulderGeometry(r: number, which: number, detail = 3): Geo {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position as THREE.BufferAttribute;
  // A few flats cut on it, and a slow unevenness.
  const flats = Array.from({ length: 9 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / 9, a = i * 2.39996 + which * 1.7, s = Math.sqrt(1 - y * y);
    return new THREE.Vector4(Math.cos(a) * s, y, Math.sin(a) * s, 0.86 + worn(which + 1, i) * 0.12);
  });
  const v = new THREE.Vector3(), col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let d = 1 + 0.035 * Math.sin(v.x * 5 + which) * Math.sin(v.y * 4.3 + which * 2) + 0.02 * Math.sin(v.z * 11 + which * 3) * Math.sin(v.x * 9);
    for (const f of flats) {
      const k = v.x * f.x + v.y * f.y + v.z * f.z;
      if (k > 0.01) d = Math.min(d, f.w / k);
    }
    // Paler along the edges between flats.
    const edge = flats.map((f) => (v.x * f.x + v.y * f.y + v.z * f.z) / f.w).sort((a, b) => b - a), near = Math.max(0, 1 - (edge[0] - edge[1]) * 14);
    const t = 0.88 + near * 0.26 + worn(which, Math.round(v.x * 6) + Math.round(v.y * 6) * 13) * 0.08;
    col.set([t, t * 0.985, t * 0.95], i * 3);
    p.setXYZ(i, v.x * d * r, v.y * d * r, v.z * d * r);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.deleteAttribute("uv");
  g.computeVertexNormals();
  return g;
}

/** What fills a trebuchet's box: rubble heaped level, from y = 0 (its foot) to 1 (as full as it goes); stretched up as it is loaded. */
export function rubbleGeos(half: number): Geo[] {
  const out: Geo[] = [paint(box(2 * half, 0.86, 2 * half, 0, 0.43, 0), 0.6, 0.58, 0.55)];
  for (let i = 0; i < 26; i++) {
    const a = worn(i, 1) * 2 - 1, b = worn(i, 2) * 2 - 1, r = 0.2 + worn(i, 3) * 0.16;
    const g = boulderGeometry(r, i, 1);
    g.translate(a * (half - r * 0.9), 0.84 + (1 - Math.max(Math.abs(a), Math.abs(b))) * 0.16, b * (half - r * 0.9));
    out.push(g);
  }
  return out;
}

/** Quarried stone, out in the weather: grey, warm where it was split, lichen on what looks up. */
export function rockMaterial(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "engine-stone";
  const P: N = positionLocal;
  const n: N = texture(noise, vec2(P.x.mul(0.9).add(P.z.mul(0.5)), P.y.mul(0.9).sub(P.z.mul(0.35)))).r;
  const fine: N = texture(noise, vec2(P.x.mul(3.3).sub(P.y.mul(1.7)), P.z.mul(3.1).add(P.y.mul(2.3)))).g;
  const base: N = mix(color(0x6f6a60), color(0xa39a86), clamp(n.mul(0.75).add(fine.mul(0.35)), 0, 1));
  const moss: N = smoothstep(0.35, 0.9, normalWorld.y).mul(smoothstep(0.5, 0.78, n)).mul(0.35);
  const col: N = mix(base, color(0x6c7050), moss).mul(vertexColor().rgb);
  m.colorNode = col;
  m.normalNode = bumpNormal(n.mul(0.05).add(fine.mul(0.03)), float(1.0));
  m.emissiveNode = col.mul(WEATHER.air).mul(0.1);
  m.roughness = 0.94;
  m.metalness = 0;
  applyCloudShadow(m, { snow: false, fire: 0.1 });
  return m;
}

/** A quaternion that turns +z to run from a to b (for a rope drawn as a rod of length one along z). */
export function alongTo(q: THREE.Quaternion, d: THREE.Vector3): THREE.Quaternion {
  return q.setFromUnitVectors(Z, d);
}
