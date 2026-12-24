// Timber galleries (3.7): roofed fighting galleries hung along the outside of a
// castle's front wall, on beams let into the stone, as castles had them in a
// siege. Eight bays from tower to tower, planks from end to end, so a fire in
// one is soon a fire in the next: which way it runs is the wind's business.
//
// Laid out for both castles and taken out of the world at the start, unless a
// siege puts them up (SiegeRules.galleries). In castle 0's frame: the front
// wall's outer face is at z = -16, its top at 8 m; castle 1 is mirrored.

import { dcos, dsin } from "@keepfall/core";
import type { Material, Part, Quat } from "./castle";

export const GALLERY = {
  /** Bays along the front wall, and each one's width (m). */
  bays: 8,
  width: 2.8,
  /** A bay is down with less than this share of its pieces standing. */
  stands: 0.4,
} as const;

export interface GalleryPiece {
  part: Part;
  material: Material;
  hx: number;
  hy: number;
  hz: number;
  x: number;
  y: number;
  z: number;
  q: Quat;
  course: number;
}

const GAP = 0.004;
const IDENTITY: Quat = [0, 0, 0, 1];
/** The wall's outer face, how far out the gallery reaches, and the height of its floor. */
const FACE = -16, DEEP = 1.9, FLOOR = 7.1;
/** The roof's pitch (rad). */
const PITCH = 0.4;

/** The pieces of one bay (0 to GALLERY.bays - 1, from castle 0's left end, -x, on), lowest first. */
export function galleryPieces(bay: number): GalleryPiece[] {
  const out: GalleryPiece[] = [];
  const w = GALLERY.width, x0 = (bay - GALLERY.bays / 2) * w, cx = x0 + w / 2;
  const add = (material: Material, hx: number, hy: number, hz: number, x: number, y: number, z: number, course: number, q: Quat = IDENTITY) =>
    out.push({ part: "gallery", material, hx: hx - GAP, hy: hy - GAP, hz: hz - GAP, x, y, z, q, course });
  // Two beams out of the wall.
  for (const s of [-1, 1]) add("wood", 0.1, 0.12, DEEP / 2, cx + s * (w / 2 - 0.4), FLOOR - 0.12, FACE - DEEP / 2, 14);
  // Its floor, in two long boards.
  const deck = 0.05;
  for (const k of [0, 1]) add("wood", w / 2, deck, DEEP / 4, cx, FLOOR + deck, FACE - DEEP * (0.25 + 0.5 * k), 15);
  // Posts at the outer edge, boarding between them with a slit to shoot through.
  const low = FLOOR + 2 * deck, top = low + 2.2, front = FACE - DEEP + 0.08;
  for (const s of [-1, 1]) add("wood", 0.07, (top - low) / 2, 0.07, cx + s * (w / 2 - 0.08), (low + top) / 2, front, 16);
  add("wood", w / 2 - 0.17, 0.52, 0.045, cx, low + 0.52, front, 16);
  add("wood", w / 2 - 0.17, 0.34, 0.045, cx, top - 0.34, front, 18);
  // A lean-to roof up to the battlements, in two slabs.
  const run = DEEP + 0.75, slope = run / dcos(PITCH), thick = 0.05;
  const mid = FACE - DEEP - 0.25 + run / 2;
  const q: Quat = [dsin(-PITCH / 2), 0, 0, dcos(-PITCH / 2)];
  for (const s of [-1, 1]) add("roof", w / 4, thick, slope / 2, cx + s * (w / 4), top + thick + 0.02 + (run / 2) * (dsin(PITCH) / dcos(PITCH)) - 0.1, mid, 21, q);
  return out;
}
