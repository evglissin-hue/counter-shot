// What rides on the walls of the two castles that are not brick, each piece
// on its own stone or pole and gone with it: small stones driven into the
// joints of the Cairn, and along the Hold's palisade the two rails its poles
// are lashed to. Where they are is plain numbers (Node tests it); they are
// drawn as great stones and logs are (greatStones.ts), only smaller.

import * as THREE from "three/webgpu";
import { CASTLE_SHAPE, wedgeOf, type CastleLayout, type Stone } from "@keepfall/content";
import { ROPED, boulderGeometry, boulderPaint, logGeometry } from "./greatStones";
import { Riders, type Rider } from "./riders";
import { faceOf, onFace, outOf } from "./trims";

export interface GreatRider extends Rider {
  hx: number;
  hy: number;
  hz: number;
  /** As its material reads it (boulderPaint, logPaint). */
  paint: readonly [number, number, number, number];
}

const frac = (x: number) => x - Math.floor(x);

/** The small stones in the joints: at the lower corners of some of those that show. */
export function pinnings(layout: CastleLayout): GreatRider[] {
  const S = CASTLE_SHAPE, out: GreatRider[] = [];
  for (const s of layout.stones) {
    if (s.look !== "boulder" || s.part === "merlon" || s.castle > 1 || layout.forts[s.castle as 0 | 1] !== "cairn") continue;
    const pick = frac(s.shade * 77.7), side = pick < 0.5 ? -1 : 1;
    if (frac(s.shade * 311.1) > 0.46) continue;
    let nx: number, nz: number;
    const cz = layout.castleZ[s.castle as 0 | 1];
    if (s.shape === "wedge") [nx, nz] = outOf(s);
    else {
      const alongX = Math.abs(Math.abs(s.z - cz) - S.half) < 1.1 && s.hx > 0 && Math.abs(s.x) < S.half - 1;
      [nx, nz] = alongX ? [0, Math.sign(s.z - cz)] : [Math.sign(s.x), 0];
      const face = alongX ? Math.abs(s.z - cz) + s.hz : Math.abs(s.x) + s.hx;
      if (face < S.half + S.wallThick / 2 - 0.1) continue;
    }
    const F = faceOf(s, nx, nz, wedgeOf(layout, s)), hy = s.shape === "wedge" ? wedgeOf(layout, s).hy : s.hy;
    const big = 0.08 + 0.06 * frac(s.shade * 171.3), p = onFace(s, nx, nz, side * (F.half - 0.03), -hy + 0.02, F.out - 0.13), lean = (frac(s.shade * 53.3) - 0.5) * 1.2, a = Math.sin(lean / 2), b = Math.cos(lean / 2);
    const [r, g, bl] = boulderPaint({ ...s, shade: frac(s.shade * 19.7) });
    out.push({ stone: s.id, x: p.x, y: p.y, z: p.z, q: [p.sy * a, p.sy * b, p.cy * a, p.cy * b], hx: big * 1.5, hy: big, hz: 0.13, paint: [r * 0.9, g * 0.9, bl * 0.9, s.castle === 1 ? 1 : 0] });
  }
  return out;
}

/** How high the palisade's rails run (m), and how thick they are. */
const RAILS = [2.25, 7.3], RAIL = 0.13;

/** The rails outside the palisade, pole by pole, lashed at every other. */
export function rails(layout: CastleLayout): GreatRider[] {
  const S = CASTLE_SHAPE, out: GreatRider[] = [], face = S.half + S.wallThick / 2 - 0.05;
  for (const s of layout.stones) {
    if (s.look !== "log" || s.part !== "wall" || s.castle > 1 || s.hy < Math.max(s.hx, s.hz)) continue;
    const z = s.z - layout.castleZ[s.castle as 0 | 1], outX = Math.abs(Math.abs(s.x) + s.hx - face) < 0.03, outZ = Math.abs(Math.abs(z) + s.hz - face) < 0.03;
    if (!outX && !outZ) continue;
    const nx = outX ? Math.sign(s.x) : 0, nz = outX ? 0 : Math.sign(z), wide = outX ? s.hz : s.hx, along = outX ? z : s.x;
    RAILS.forEach((y, k) => {
      if (Math.abs(y - s.y) > s.hy) return;
      const p = onFace(s, nx, nz, 0, y - s.y, faceOf(s, nx, nz, layout.wedge).out + RAIL * 0.55), one = frac((nx * 3 + nz * 7 + k * 0.37 + s.castle) * 0.618);
      out.push({ stone: s.id, x: p.x, y: p.y, z: p.z, q: [0, p.sy, 0, p.cy], hx: wide + 0.006, hy: RAIL, hz: RAIL, paint: [0.95 + 0.25 * one, frac(s.shade * 37.1), 3, (s.castle === 1 ? 1 : 0) + (Math.round((along + 60) / 0.6) % 2 ? ROPED : 0)] });
    });
  }
  return out;
}

export class GreatRiders {
  readonly mesh: THREE.Mesh;
  readonly riders: Riders<GreatRider>;

  /** `home`: where every stone was laid (dressing.ts). */
  constructor(layout: CastleLayout, readonly kind: "rock" | "log", home: Float32Array) {
    this.riders = new Riders(layout, kind === "rock" ? pinnings(layout) : rails(layout), (r, i) => frac(layout.stones[r.stone].shade * 5.31 + i * 0.137));
    const list = this.riders.list, n = Math.max(1, list.length), stat = new Float32Array(n * 8), laid = new Float32Array(n * 4);
    list.forEach((r, i) => {
      stat.set([r.hx, r.hy, r.hz, 0, ...r.paint], i * 8);
      laid.set([home[r.stone * 4] + r.x, home[r.stone * 4 + 1] + r.z, home[r.stone * 4 + 2] + r.y, 0], i * 4);
    });
    const base = kind === "rock" ? boulderGeometry() : logGeometry(false), g = new THREE.InstancedBufferGeometry(), both = new THREE.InstancedInterleavedBuffer(stat, 8, 1);
    g.setIndex(base.index);
    for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a);
    this.riders.attach(g);
    g.setAttribute("iSize", new THREE.InterleavedBufferAttribute(both, 4, 0));
    g.setAttribute("iColor", new THREE.InterleavedBufferAttribute(both, 4, 4));
    g.setAttribute("iHome", new THREE.InstancedBufferAttribute(laid, 4));
    g.setAttribute("iOpen", new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4));
    this.mesh = new THREE.Mesh(g);
    this.mesh.name = kind === "rock" ? "pinnings" : "rails";
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = list.length > 0;
  }

  /** On the lightest setting there are no stones in the joints. */
  setFine(on: boolean) {
    this.mesh.visible = this.riders.count > 0 && (on || this.kind === "log");
    this.mesh.castShadow = on && this.kind === "log";
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}
