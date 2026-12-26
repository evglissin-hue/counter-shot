// Where the lords' hangings are fixed (hangings.ts draws them): long banners on
// the front wall, the front towers and the four faces of the keep, a shield on
// the lintel over the gate, and one in each of the keep's two rooms, facing
// whoever breaks in from the gate's side. Clear of the slits, the windows and
// the places where ladders lean. Pure, so Node can test it.

import { CASTLE_SHAPE, type CastleLayout, type Stone } from "@keepfall/content";
import type { Rider } from "./riders";
import { alongSign, away, faceOf, onFace } from "./trims";

export interface Hanging extends Rider {
  castle: 0 | 1;
  /** Width and length of the cloth (m); a shield's width and height. */
  w: number;
  h: number;
  /** The least it stands off the wall (m), to clear a string course. */
  off: number;
  shield: boolean;
  /** It hangs in one of the keep's rooms. */
  indoors: boolean;
  /** The stones its rod's two ends are fixed to (at -x and at +x): with one of them gone it hangs by the other. */
  ends: readonly [number, number];
}

/** Where they hang. The rod of each sits in one stone; its place is the rod's middle. */
export function placeHangings(layout: CastleLayout): Hanging[] {
  const S = CASTLE_SHAPE, out: Hanging[] = [];
  for (const castle of [0, 1] as const) {
    const cz = layout.castleZ[castle], f = castle === 0 ? -1 : 1, kz = cz - f * S.keepZ;
    const mine = layout.stones.filter((s) => s.castle === castle);
    const hang = (part: Stone["part"], from: number, plane: number, nx: number, nz: number, u: number, y: number, w: number, h: number, off: number, shield = false, indoors = false) => {
      const at = (along: number) => mine.find((q) => {
        if (q.part !== part || Math.abs(q.y - y) > S.course / 2) return false;
        const z = q.z - from, F = faceOf(q, nx, nz, layout.wedge);
        return Math.abs((nx ? q.x * nx : z * nz) + F.out - plane) < 0.12 && Math.abs((nx ? z : q.x) * alongSign(nx, nz) - along) <= F.half + 0.01;
      });
      const s = at(u);
      if (!s) return;
      const F = faceOf(s, nx, nz, layout.wedge), mid = (nx ? s.z - from : s.x) * alongSign(nx, nz);
      const p = onFace(s, nx, nz, u - mid, y - s.y, F.out), end = (side: number) => (shield ? s : (at(u + side * (w / 2 - 0.1)) ?? s)).id;
      out.push({ stone: s.id, castle, x: p.x, y: p.y, z: p.z, q: [0, p.sy, 0, p.cy], w, h, off, shield, indoors, ends: [end(-1), end(1)] });
    };
    const wall = S.half + S.wallThick / 2;
    for (const u of [-3.35, 3.35]) hang("wall", cz, wall, 0, f, u, 6.96, 1.3, 3.8, 0.05);
    // On the lintel, under the struts of the gun that stands over the gate.
    hang("wall", cz, wall, 0, f, 0, 5.72, 0.96, 1.12, 0, true);
    for (const [nx, nz] of [[0, f], [0, -f], [1, 0], [-1, 0]] as const) hang("keep", kz, S.keepHalf, nx, nz, 0, 15.4, 2.3, 4.0, 0.12);
    // Indoors: over the table in the hall, and at the head of his chamber.
    const board = mine.find((s) => s.part === "storey");
    if (board) for (const [u, y, w, h] of [[0.4, 11.9, 2.6, 3.9], [1.3, 18.1, 1.5, 2.9]] as const) hang("keep", kz, -(board.hx + 0.004), 0, f, u, y, w, h, 0.05, false, true);
    // The front towers, on the side that looks out over the field.
    for (const sx of [-1, 1]) {
      const s = mine.filter((q) => q.part === "tower" && Math.abs(q.y - 10.45) <= S.course / 2 && Math.sign(q.x) === sx && Math.sign(q.z - cz) === f).sort((a, b) => away(b, cz)[1] * f - away(a, cz)[1] * f)[0];
      if (!s) continue;
      const [nx, nz] = away(s, cz), p = onFace(s, nx, nz, 0, 10.45 - s.y, faceOf(s, nx, nz, layout.wedge).out);
      out.push({ stone: s.id, castle, x: p.x, y: p.y, z: p.z, q: [0, p.sy, 0, p.cy], w: 1.05, h: 3.6, off: 0.08, shield: false, indoors: false, ends: [s.id, s.id] });
    }
  }
  return out;
}
