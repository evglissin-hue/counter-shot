// A pay wagon and its oxen (phase 5, 5.2), built from small pieces to the measures the sim breaks it up by (content
// road.ts): planks, stakes and spoked wheels in the guns' own worn timber, a chest and kegs of coin or kegs of powder under
// a cloth, and two oxen in a yoke. One material, its colours painted on the pieces. Render only.
//
// The wagon's frame: the ground under its middle at 0, y up, +z the way it goes, +x to its left.

import * as THREE from "three/webgpu";
import { color, float, mix, normalWorld, positionLocal, smoothstep, texture, vec2, vertexColor } from "three/tsl";
import { WAGON, WagonBit, WAGON_FRAME, WAGON_LOAD, type WagonBitDef } from "@keepfall/content";
import { beam } from "./engineModel";
import { ball, box, merge, paint, rod } from "./gunModel";
import type { N } from "./tslUtils";
import { applyCloudShadow } from "./clouds";
import { WEATHER } from "./weather";

type Geo = THREE.BufferGeometry;
type P3 = readonly [number, number, number];
const W = WAGON;
const V = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);
const worn = (a: number, b: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** Colours, linear: what the vertex colour holds (the material adds only wear and light). */
const OAK: P3 = [0.17, 0.115, 0.07];
const PALE: P3 = [0.3, 0.22, 0.13];
const IRON: P3 = [0.055, 0.052, 0.05];
const BRASS: P3 = [0.62, 0.4, 0.1];
const tint = (g: Geo, c: P3, k = 1): Geo => paint(g, c[0] * k, c[1] * k, c[2] * k);
let nth = 0;
/** A timber, each a little lighter or darker than the next. */
const oak = (g: Geo, k = 1): Geo => tint(g, OAK, (0.82 + worn(++nth, 5) * 0.42) * k);
const stick = (a: P3, b: P3, w: number, h: number, k = 1, up: P3 = [0, 1, 0]) => oak(beam(a, b, w, h, 1, up), k);

/** A keg along x: staves that belly, hoops, ends. */
function keg(r: number, half: number, wood: P3, hoop: P3): Geo[] {
  const seg = 12, rings: Array<[number, number, P3]> = [
    [-half, r * 0.84, wood], [-half * 0.86, r * 0.89, hoop], [-half * 0.7, r * 0.93, hoop], [-half * 0.68, r * 0.92, wood],
    [0, r, wood], [half * 0.68, r * 0.92, wood], [half * 0.7, r * 0.93, hoop], [half * 0.86, r * 0.89, hoop], [half, r * 0.84, wood],
  ];
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  rings.forEach(([x, rr, c], i) => {
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2, s = Math.sin(a), q = Math.cos(a), stave = 0.86 + worn(k % seg, i > 3 ? 1 : 1) * 0.28;
      pos.push(x, s * rr, q * rr);
      nor.push(0, s, q);
      const t = c === wood ? stave : 1;
      col.push(c[0] * t, c[1] * t, c[2] * t);
    }
    if (!i) return;
    for (let k = 0; k < seg; k++) {
      const a = (i - 1) * (seg + 1) + k, b = i * (seg + 1) + k;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  // Its two ends, let in a little.
  for (const s of [-1, 1]) {
    const o = pos.length / 3, x = s * half * 0.93;
    pos.push(x, 0, 0);
    nor.push(s, 0, 0);
    col.push(wood[0] * 0.8, wood[1] * 0.8, wood[2] * 0.8);
    for (let k = 0; k <= seg; k++) {
      const a = (k / seg) * Math.PI * 2;
      pos.push(x, Math.sin(a) * r * 0.84, Math.cos(a) * r * 0.84);
      nor.push(s, 0, 0);
      const t = 0.62 + worn(k % 5, 7) * 0.3;
      col.push(wood[0] * t, wood[1] * t, wood[2] * t);
      if (k) s > 0 ? idx.push(o, o + k + 1, o + k) : idx.push(o, o + k, o + k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return [g];
}

/** A strong chest, its lid a little rounded, bands of brass and a lock. */
function chest(hx: number, hy: number, hz: number): Geo[] {
  const red: P3 = [0.2, 0.045, 0.03], out: Geo[] = [];
  out.push(tint(box(hx * 2, hy * 1.35, hz * 2, 0, -hy * 0.325, 0), red));
  const lid = new THREE.CylinderGeometry(hz * 1.02, hz * 1.02, hx * 2.03, 12, 1, false, Math.PI / 2, Math.PI);
  lid.rotateZ(Math.PI / 2);
  lid.scale(1, 0.66, 1);
  lid.translate(0, hy * 0.35, 0);
  out.push(tint(lid, red, 1.12));
  for (const x of [-hx * 0.72, 0, hx * 0.72]) {
    out.push(tint(box(0.06, hy * 1.38, hz * 2 + 0.03, x, -hy * 0.325, 0), BRASS));
    const band = new THREE.CylinderGeometry(hz * 1.06, hz * 1.06, 0.06, 12, 1, false, Math.PI / 2, Math.PI);
    band.rotateZ(Math.PI / 2);
    band.scale(1, 0.68, 1);
    band.translate(x, hy * 0.35, 0);
    out.push(tint(band, BRASS));
  }
  for (const s of [-1, 1]) out.push(tint(box(0.13, 0.14, 0.03, 0, hy * 0.2, s * (hz + 0.02)), BRASS, 1.2));
  return out;
}

/** A wheel about x: hub, spokes, felloes and an iron tyre. */
export function wheelGeometry(): Geo {
  const r = W.wheel, out: Geo[] = [];
  const rim = new THREE.TorusGeometry(r - 0.065, 0.052, 5, 20);
  rim.rotateY(Math.PI / 2);
  rim.scale(1.15, 1, 1);
  out.push(oak(rim, 0.95));
  const tyre = new THREE.CylinderGeometry(r, r, W.tread * 2 - 0.02, 20, 1, true);
  tyre.rotateZ(Math.PI / 2);
  out.push(tint(tyre, IRON));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    out.push(stick([0, c * 0.08, s * 0.08], [0, c * (r - 0.07), s * (r - 0.07)], 0.055, 0.045, 1.1, [1, 0, 0]));
  }
  const hub = new THREE.CylinderGeometry(0.095, 0.115, 0.24, 10);
  hub.rotateZ(Math.PI / 2);
  out.push(oak(hub, 0.8));
  out.push(tint(rod(V([-0.15, 0, 0]), V([0.15, 0, 0]), 0.045, 8), IRON, 1.6));
  return merge(out)!;
}

/** Where a wagon's lantern hangs, in the cart's own frame. */
export const LANTERN: P3 = [W.half + 0.3, W.floor + 1.02, W.long + 0.14];

/** Bed, sides, axles, pole and yoke: all of it that does not turn. */
export function bodyGeometry(): Geo {
  const out: Geo[] = [], h = W.half, l = W.long, f = W.floor;
  // The floor in planks, and the two long bearers under it.
  for (let k = 0; k < 6; k++) out.push(oak(box((h * 2) / 6 - 0.012, 0.055, l * 2, -h + ((k + 0.5) * h * 2) / 6, f, 0), 1.12));
  for (const s of [-1, 1]) out.push(stick([s * (h - 0.14), f - 0.1, -l], [s * (h - 0.14), f - 0.1, l], 0.1, 0.13));
  // Sides: rails on stakes that lean out, boards between.
  for (const s of [-1, 1]) {
    const x0 = s * h, x1 = s * (h + 0.13), y1 = f + W.sides + 0.12;
    for (const z of [-l + 0.08, -l * 0.36, l * 0.36, l - 0.08]) out.push(stick([x0, f - 0.12, z], [x1, y1, z], 0.06, 0.07, 1, [0, 0, 1]));
    out.push(stick([x1 - s * 0.02, y1 - 0.05, -l - 0.12], [x1 - s * 0.02, y1 - 0.05, l + 0.12], 0.06, 0.085));
    for (const t of [0.24, 0.6]) out.push(stick([x0 + s * 0.13 * t, f + W.sides * t, -l], [x0 + s * 0.13 * t, f + W.sides * t, l], 0.03, 0.15, 1.05));
  }
  // Head and tail boards.
  for (const s of [-1, 1]) for (const y of [0.13, 0.31]) out.push(oak(box(h * 2 + 0.06, 0.15, 0.035, 0, f + y, s * (l - 0.02)), 1.05));
  // The axles with their bolsters, and the perch between them.
  for (const s of [-1, 1]) {
    out.push(stick([-W.track + 0.06, W.wheel, s * W.axle], [W.track - 0.06, W.wheel, s * W.axle], 0.11, 0.11, 0.85, [0, 1, 0]));
    out.push(stick([-h, f - 0.2, s * W.axle], [h, f - 0.2, s * W.axle], 0.12, 0.1));
  }
  out.push(stick([0, W.wheel + 0.02, -W.axle], [0, W.wheel + 0.02, W.axle], 0.08, 0.09, 0.85));
  // The pole to the yoke, and the yoke across the oxen's necks.
  // (It lies on their necks, before the hump.)
  const y: P3 = [0, 1.57, W.oxen + 0.56];
  out.push(stick([0, 0.62, W.axle], [0, 0.86, W.oxen - 0.2], 0.09, 0.09));
  out.push(stick([0, 0.86, W.oxen - 0.2], [0, y[1] - 0.12, y[2] + 0.12], 0.08, 0.08));
  out.push(stick([-W.yoke - 0.34, y[1], y[2]], [W.yoke + 0.34, y[1], y[2]], 0.11, 0.13, 1.1));
  for (const s of [-1, 1]) for (const d of [-0.17, 0.17]) out.push(stick([s * W.yoke + d, y[1], y[2]], [s * W.yoke + d * 0.95, y[1] - 0.62, y[2] - 0.1], 0.035, 0.035, 1.3));
  // Iron: straps on the sides, pins, the ring at the pole's end.
  for (const s of [-1, 1]) for (const z of [-l * 0.7, l * 0.7]) out.push(tint(box(0.02, 0.4, 0.05, s * (h + 0.075), f + 0.24, z), IRON, 1.4));
  // A horn lantern on a crooked stick at the front corner (it is lit at night: wagons.ts).
  const [lx, ly, lz] = LANTERN;
  out.push(stick([h + 0.08, f - 0.05, l - 0.12], [h + 0.16, ly + 0.34, l - 0.02], 0.045, 0.045, 0.9), stick([h + 0.16, ly + 0.34, l - 0.02], [lx, ly + 0.26, lz], 0.032, 0.032, 0.9));
  const horn = new THREE.CylinderGeometry(0.075, 0.085, 0.2, 7), lid = new THREE.ConeGeometry(0.11, 0.09, 7);
  horn.translate(lx, ly, lz);
  lid.translate(lx, ly + 0.145, lz);
  out.push(tint(horn, [0.62, 0.42, 0.2]), tint(lid, IRON, 1.5), tint(box(0.19, 0.025, 0.19, lx, ly - 0.105, lz), IRON, 1.5));
  return merge(out)!;
}

/** The cloth over the tail of a load, in its lord's colour (the instance's): it hangs over the sides in folds. */
export function clothGeometry(): Geo {
  const nx = 12, nz = 7, pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1, v = j / nz, a = Math.abs(u);
      // Over the kegs, down over the rails, with folds that deepen towards the hem.
      const hem = Math.max(0, (a - 0.62) / 0.38), fold = Math.sin(v * 17 + (u > 0 ? 1 : 4)) * hem;
      const x = Math.sign(u) * (a < 0.62 ? (a / 0.62) * (W.half + 0.16) : W.half + 0.16 + hem * 0.07 + fold * 0.035);
      const top = W.floor + 0.62 + 0.09 * Math.cos(u * 2.4) + 0.05 * Math.sin(v * 9 + 1) - v * 0.03;
      pos.push(x, a < 0.62 ? top - Math.max(0, a - 0.4) * 0.5 : top - 0.11 - hem * 0.36 + Math.cos(v * 17) * 0.02 * hem, -W.long + 0.02 + v * 1.62 + fold * 0.02);
      const k = 0.78 + 0.3 * (0.5 + 0.5 * Math.sin(v * 17 + 1.2 + u)) * (0.4 + 0.6 * hem) - (i === 0 || i === nx ? 0.25 : 0);
      col.push(k, k, k);
      if (i && j) {
        const b = j * (nx + 1) + i, c = b - nx - 1;
        idx.push(c - 1, b - 1, b, c - 1, b, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const COIN: P3 = [0.34, 0.21, 0.09];
/** A piece as the sim breaks the wagon up (its own middle at 0). */
export function bitGeometry(kind: WagonBit): Geo {
  const all: readonly WagonBitDef[] = [...WAGON_FRAME, ...WAGON_LOAD[0]];
  const d = all.find((q) => q.kind === kind)!;
  if (kind === WagonBit.Wheel) return wheelGeometry();
  if (kind === WagonBit.Chest) return merge(chest(d.hx, d.hy, d.hz))!;
  if (kind === WagonBit.Keg) return merge(keg(d.hy, d.hx, COIN, BRASS))!;
  const out: Geo[] = [];
  if (kind === WagonBit.Pole) out.push(stick([0, 0, -d.hz], [0, 0, d.hz], 0.09, 0.09));
  else if (kind === WagonBit.Plank) for (let k = 0; k < 3; k++) out.push(oak(box((d.hx * 2) / 3 - 0.012, 0.055, d.hz * (2 - worn(k, 2) * 0.24), -d.hx + ((k + 0.5) * d.hx * 2) / 3, 0, (worn(k, 4) - 0.5) * 0.2), 1.12));
  else {
    for (const y of [-0.12, 0.1]) out.push(stick([0, y, -d.hz], [0, y, d.hz], 0.035, 0.15, 1.05));
    for (const z of [-d.hz + 0.08, -d.hz * 0.36, d.hz * 0.36, d.hz - 0.08]) out.push(stick([0, -d.hy - 0.05, z], [0, d.hy + 0.05, z], 0.06, 0.07, 1, [0, 0, 1]));
  }
  return merge(out)!;
}

/** What lies on it. Coin: the chest and the kegs just where they will roll from. Powder: five black kegs, roped, with a red rag on a stick. */
export function loadGeometry(powder: boolean): Geo {
  const out: Geo[] = [];
  if (!powder) {
    for (const d of WAGON_LOAD[0]) {
      const g = d.kind === WagonBit.Chest ? chest(d.hx, d.hy, d.hz) : keg(d.hy, d.hx, COIN, BRASS);
      for (const q of g) q.translate(d.at[0], d.at[1], d.at[2]);
      out.push(...g);
    }
    return merge(out)!;
  }
  const black: P3 = [0.05, 0.042, 0.038], red: P3 = [0.55, 0.035, 0.02], r = 0.27;
  for (const [y, z] of [[0, 0.95], [0, 0.37], [0, -0.21], [0.44, 0.66], [0.44, 0.08]]) {
    for (const g of keg(r, 0.42, black, [0.4, 0.05, 0.03])) {
      g.translate(0, W.floor + r + 0.03 + y, z);
      out.push(g);
    }
  }
  out.push(stick([0.4, W.floor, 1.2], [0.46, W.floor + 1.75, 1.2], 0.035, 0.035, 1.4, [0, 0, 1]));
  const flag = new THREE.PlaneGeometry(0.62, 0.36, 5, 2), p = flag.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 0.31;
    p.setXYZ(i, 0.46 + Math.sin(x * 9) * 0.05, p.getY(i) + W.floor + 1.55 - x * 0.12, 1.2 - x);
  }
  flag.computeVertexNormals();
  const back = flag.clone();
  back.setIndex([...(back.index!.array as unknown as number[])].reverse());
  back.computeVertexNormals();
  out.push(tint(flag, red), tint(back, red, 0.8));
  return merge(out)!;
}

// --- oxen -------------------------------------------------------------------------------------------

/** An egg: a ball stretched along each axis and turned about x. */
function egg(rx: number, ry: number, rz: number, x: number, y: number, z: number, tilt = 0, seg = 12): Geo {
  const g = ball(1, 0, 0, 0, seg);
  g.scale(rx, ry, rz);
  if (tilt) g.rotateX(tilt);
  g.computeVertexNormals();
  g.translate(x, y, z);
  return g;
}
/** A limb from a to b, thick at one end and thin at the other. */
function limb(a: P3, b: P3, ra: number, rb: number, seg = 7): Geo {
  const A = V(a), B = V(b), d = new THREE.Vector3().subVectors(B, A), len = d.length();
  const g = new THREE.CylinderGeometry(rb, ra, len, seg, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  return g;
}
/** Hide: the instance's colour over this (white: as it is), lighter underneath, a pale patch here and there. */
function hide(g: Geo, dark = 1): Geo {
  const p = g.attributes.position as THREE.BufferAttribute, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const under = Math.max(0, Math.min(1, (0.86 - p.getY(i)) * 3)), k = dark * (1 + under * 0.35);
    c.set([k, k, k], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

/** Where an ox's legs hang and its neck begins, in its own frame (the ground under its middle at 0, +z the way it looks). */
export const OX = {
  hips: [[0.19, 0.86, 0.5], [-0.19, 0.86, 0.5], [0.2, 0.9, -0.62], [-0.2, 0.9, -0.62]] as const,
  neck: [0, 1.2, 0.72] as const,
};

export function oxBodyGeometry(): Geo {
  const out: Geo[] = [];
  out.push(hide(egg(0.33, 0.37, 0.82, 0, 1.03, -0.05, 0, 14)));
  out.push(hide(egg(0.3, 0.42, 0.42, 0, 1.06, 0.48, 0.15)));
  out.push(hide(egg(0.33, 0.38, 0.42, 0, 1.09, -0.58, -0.1)));
  // The withers and the hips stand up; the dewlap hangs.
  out.push(hide(egg(0.15, 0.16, 0.34, 0, 1.4, 0.4, 0.1), 0.92));
  for (const s of [-1, 1]) out.push(hide(egg(0.12, 0.13, 0.17, s * 0.19, 1.37, -0.6), 1.04));
  out.push(hide(egg(0.07, 0.24, 0.24, 0, 0.8, 0.72, 0.5), 1.1));
  // Tail and tuft.
  out.push(hide(limb([0, 1.34, -0.95], [0, 0.72, -1.1], 0.035, 0.02, 5), 0.8), tint(egg(0.045, 0.14, 0.05, 0, 0.62, -1.11), [0.1, 0.08, 0.06]));
  return merge(out)!;
}

export function oxHeadGeometry(): Geo {
  const out: Geo[] = [];
  out.push(hide(limb([0, -0.02, -0.18], [0, 0.03, 0.4], 0.27, 0.17, 10), 1));
  out.push(hide(egg(0.15, 0.17, 0.23, 0, 0.02, 0.52, 0.5), 1.02));
  out.push(hide(limb([0, -0.02, 0.56], [0, -0.26, 0.82], 0.125, 0.1, 9), 1.06));
  // A pale muzzle, dark nostrils and eyes.
  out.push(tint(egg(0.11, 0.085, 0.09, 0, -0.28, 0.83, 0.5), [0.42, 0.33, 0.27]));
  for (const s of [-1, 1]) {
    out.push(tint(egg(0.022, 0.018, 0.02, s * 0.05, -0.265, 0.915), [0.02, 0.015, 0.015]), tint(egg(0.03, 0.034, 0.03, s * 0.125, 0.045, 0.6), [0.012, 0.01, 0.01]));
    // Ears, and horns that go out, up and a little forward.
    out.push(hide(egg(0.12, 0.05, 0.035, s * 0.24, 0.08, 0.42), 0.8));
    const horn: P3 = [0.6, 0.53, 0.38], tip: P3 = [0.09, 0.075, 0.06];
    out.push(tint(limb([s * 0.09, 0.14, 0.44], [s * 0.28, 0.2, 0.46], 0.042, 0.036), horn), tint(limb([s * 0.28, 0.2, 0.46], [s * 0.41, 0.34, 0.5], 0.036, 0.024), horn, 0.95), tint(limb([s * 0.41, 0.34, 0.5], [s * 0.42, 0.47, 0.54], 0.024, 0.007), tip));
  }
  return merge(out)!;
}

/** A leg that hangs from its hip: thigh, shank and hoof. */
export function oxLegGeometry(): Geo {
  const out: Geo[] = [hide(limb([0, 0.1, 0], [0, -0.4, 0.03], 0.15, 0.075, 8), 1), hide(limb([0, -0.38, 0.03], [0, -0.78, -0.01], 0.07, 0.05, 7), 1.02)];
  out.push(hide(egg(0.072, 0.075, 0.075, 0, -0.4, 0.03), 1), tint(limb([0, -0.77, -0.01], [0, -0.87, 0.02], 0.062, 0.082, 7), [0.035, 0.028, 0.024]));
  return merge(out)!;
}

/** Hides, linear: red, dun, brindle, black and cream (an ox has the one its number gives it). */
export const HIDES: readonly P3[] = [[0.3, 0.115, 0.05], [0.42, 0.27, 0.14], [0.16, 0.095, 0.055], [0.06, 0.05, 0.045], [0.58, 0.47, 0.33], [0.36, 0.17, 0.085]];

/** Everything a wagon is made of: the painted colours, worn and lit like the guns' timber. */
export function wagonMaterial(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "wagon";
  const P: N = positionLocal;
  const fleck: N = texture(noise, vec2(P.z.mul(0.9).add(P.x.mul(0.5)), P.y.mul(2.4).add(P.x.mul(1.3)))).g;
  const top: N = smoothstep(0.4, 0.95, normalWorld.y);
  const base: N = (vertexColor() as N).rgb.mul(fleck.mul(0.7).add(0.68));
  const col: N = mix(base, base.mul(1.25).add(color(0x4a4236).mul(0.12)), top.mul(0.6));
  m.colorNode = col;
  // A little of the sky's bounce, as on the guns' carriages, so that nothing in shade is a hole in the picture.
  m.emissiveNode = col.mul(WEATHER.air).mul(0.13);
  m.roughnessNode = float(0.88);
  m.metalness = 0;
  applyCloudShadow(m, { snow: true, fire: 0.1 });
  return m;
}
