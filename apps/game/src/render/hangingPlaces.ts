// Where the lords' hangings are fixed (hangings.ts draws them): long banners on
// the front wall, the front towers and the four faces of the keep, a shield on
// the lintel over the gate, and one in each of the keep's two rooms, facing
// whoever breaks in from the gate's side. Clear of the slits, the windows and
// the places where ladders lean. Pure, so Node can test it.

import { ofLogs, CASTLE_SHAPE, wedgeOf, type CastleLayout, type Stone } from "@keepfall/content";
import type { Rider } from "./riders";
import { alongSign, faceOf, onFace, outOf } from "./trims";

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
    const cz = layout.castleZ[castle], f = castle === 0 ? -1 : 1, kz = cz - f * S.keepZ, fort = layout.forts[castle];
    const mine = layout.stones.filter((s) => s.castle === castle);
    // (Great stones belly out of the wall they are laid in: a cloth hangs clear of them.)
    const clear = fort === "cairn" ? 0.09 : 0;
    /** On a flat face: `plane` out from (ox, oz) the way it looks, `u` along it. */
    const hang = (part: Stone["part"], ox: number, oz: number, plane: number, nx: number, nz: number, u: number, y: number, w: number, h: number, off: number, shield = false, indoors = false) => {
      const at = (along: number) => mine.find((q) => {
        if (q.part !== part || q.shape === "wedge" || Math.abs(q.y - y) > q.hy + 0.004) return false;
        const x = q.x - ox, z = q.z - oz, F = faceOf(q, nx, nz, layout.wedge);
        return Math.abs((nx ? x * nx : z * nz) + F.out - plane) < 0.12 && Math.abs((nx ? z : x) * alongSign(nx, nz) - along) <= F.half + 0.01;
      });
      const s = at(u);
      if (!s) return;
      const F = faceOf(s, nx, nz, layout.wedge), mid = (nx ? s.z - oz : s.x - ox) * alongSign(nx, nz);
      const p = onFace(s, nx, nz, u - mid, y - s.y, F.out), end = (side: number) => (shield ? s : (at(u + side * (w / 2 - 0.1)) ?? s)).id;
      out.push({ stone: s.id, castle, x: p.x, y: p.y, z: p.z, q: [0, p.sy, 0, p.cy], w, h, off: off + clear, shield, indoors, ends: [end(-1), end(1)] });
    };
    /** On a round tower or keep: the stone that looks most nearly that way (from within: the one at your back). */
    const round = (part: Stone["part"], ox: number, oz: number, nx: number, nz: number, y: number, w: number, h: number, off: number, indoors = false) => {
      const way = indoors ? -1 : 1;
      const s = mine.filter((q) => q.part === part && q.shape === "wedge" && Math.abs(q.y - y) <= q.hy + 0.004 && Math.abs(q.x - ox) < S.half / 2 && Math.abs(q.z - oz) < S.half / 2).sort((a, b) => {
        const [ax, az] = outOf(a), [bx, bz] = outOf(b);
        return (bx * nx + bz * nz - ax * nx - az * nz) * way;
      })[0];
      if (!s) return;
      const [ox2, oz2] = outOf(s), W = wedgeOf(layout, s), c = Math.cos(W.halfAngle), p = onFace(s, ox2 * way, oz2 * way, 0, y - s.y, way > 0 ? W.rOut * c - W.rc : W.rc - W.rIn * c);
      out.push({ stone: s.id, castle, x: p.x, y: p.y, z: p.z, q: [0, p.sy, 0, p.cy], w, h, off: off + clear, shield: false, indoors, ends: [s.id, s.id] });
    };
    const wall = S.half + S.wallThick / 2;
    for (const u of [-3.35, 3.35]) hang("wall", 0, cz, wall, 0, f, u, 6.96, 1.3, 3.8, 0.05);
    // On the lintel, under the struts of the gun that stands over the gate.
    hang("wall", 0, cz, wall, 0, f, 0, ofLogs(fort) ? 5.3 : 5.72, 0.96, 1.12, 0, true);
    for (const [nx, nz] of [[0, f], [0, -f], [1, 0], [-1, 0]] as const) {
      if (fort === "cairn") round("keep", 0, kz, nx, nz, 15.4, 2.1, 4.0, 0.2);
      else hang("keep", 0, kz, S.keepHalf, nx, nz, 0, 15.4, 2.3, 4.0, 0.12);
    }
    // Indoors: over the table in the hall, and at the head of his chamber.
    if (fort === "cairn") for (const [y, w, h] of [[11.7, 1.9, 3.6], [18.1, 1.3, 2.7]] as const) round("keep", 0, kz, 0, f, y, w, h, 0.05, true);
    else {
      const board = mine.find((s) => s.part === "storey");
      if (board) for (const [u, y, w, h] of [[0.4, 11.9, 2.6, 3.9], [1.3, 18.1, 1.5, 2.9]] as const) hang("keep", 0, kz, -(board.hx + 0.004), 0, f, u, y, w, h, 0.05, false, true);
    }
    // The front towers, on the side that looks out over the field.
    for (const sx of [-1, 1]) {
      const tx = sx * S.half, tz = cz + f * S.half;
      if (ofLogs(fort)) hang("tower", tx, tz, S.towerOut - 0.14, 0, f, 0, 10.45, 1.05, 3.6, 0.05);
      else round("tower", tx, tz, 0, f, 10.45, 1.05, 3.6, fort === "cairn" ? 0.06 : 0.08);
    }
  }
  return out;
}
