// What rides on a castle's stones: trimmings, ivy, hangings. Each has its place
// in the axes of one stone and goes where that stone goes, so a breach takes
// it along. One instanced buffer a set, [x, y, z, shade, qx, qy, qz, qw] each,
// written only for the stones that moved, and the stone's scars beside it
// ([made anew, soot, crack, dust], as in wear.ts).

import * as THREE from "three/webgpu";
import type { CastleLayout } from "@keepfall/content";
import { FACE_NEW } from "./wearLogic";

export interface Rider {
  stone: number;
  /** Its place in the stone's own axes (m), and how it is turned in them. */
  x: number;
  y: number;
  z: number;
  q: readonly [number, number, number, number];
}

export class Riders<T extends Rider = Rider> {
  /** In stone order. */
  readonly list: T[];
  /** Attribute buffers: place and turn (dynamic), and wear. */
  readonly dyn: THREE.InstancedInterleavedBuffer;
  readonly wear: THREE.InstancedBufferAttribute;
  /** Per stone id: where its riders begin in `list`. */
  private first: Int32Array;
  private at: Float32Array;
  private initial: Float32Array;
  private scars: Float32Array;
  private dmin = Infinity;
  private dmax = -Infinity;
  private wmin = Infinity;
  private wmax = -Infinity;

  constructor(layout: CastleLayout, list: readonly T[], shade: (r: T, i: number) => number) {
    this.list = [...list].sort((a, b) => a.stone - b.stone);
    const n = Math.max(1, this.list.length), ids = layout.stones.length;
    this.first = new Int32Array(ids + 1);
    for (const r of this.list) this.first[r.stone + 1]++;
    for (let i = 0; i < ids; i++) this.first[i + 1] += this.first[i];
    this.at = new Float32Array(n * 8);
    this.scars = new Float32Array(n * 4);
    this.list.forEach((r, i) => {
      const s = layout.stones[r.stone];
      this.at[i * 8 + 3] = shade(r, i);
      this.lay(i, s.x, s.y, s.z, s.q[0], s.q[1], s.q[2], s.q[3]);
    });
    this.initial = this.at.slice();
    this.dyn = new THREE.InstancedInterleavedBuffer(this.at, 8, 1);
    this.dyn.setUsage(THREE.DynamicDrawUsage);
    this.wear = new THREE.InstancedBufferAttribute(this.scars, 4, false, 1);
    this.wear.setUsage(THREE.DynamicDrawUsage);
  }

  get count(): number {
    return this.list.length;
  }

  shade(i: number): number {
    return this.at[i * 8 + 3];
  }

  /** The place and turn attributes on a geometry (iPosShade, iQuat), and the wear (iWear) if it reads it. */
  attach(g: THREE.InstancedBufferGeometry, wear = true) {
    g.setAttribute("iPosShade", new THREE.InterleavedBufferAttribute(this.dyn, 4, 0));
    g.setAttribute("iQuat", new THREE.InterleavedBufferAttribute(this.dyn, 4, 4));
    if (wear) g.setAttribute("iWear", this.wear);
    g.instanceCount = this.list.length;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -75), 400);
  }

  /** Rider i with its stone at (x, y, z) turned by (qx, qy, qz, qw). */
  private lay(i: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number) {
    const r = this.list[i], a = this.at, o = i * 8;
    const tx = 2 * (qy * r.z - qz * r.y), ty = 2 * (qz * r.x - qx * r.z), tz = 2 * (qx * r.y - qy * r.x);
    a[o] = x + r.x + qw * tx + (qy * tz - qz * ty);
    a[o + 1] = y + r.y + qw * ty + (qz * tx - qx * tz);
    a[o + 2] = z + r.z + qw * tz + (qx * ty - qy * tx);
    const [bx, by, bz, bw] = r.q;
    a[o + 4] = qw * bx + qx * bw + qy * bz - qz * by;
    a[o + 5] = qw * by - qx * bz + qy * bw + qz * bx;
    a[o + 6] = qw * bz + qx * by - qy * bx + qz * bw;
    a[o + 7] = qw * bw - qx * bx - qy * by - qz * bz;
  }

  /** Stone `id` has moved. */
  moved(id: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number) {
    const from = this.first[id], to = this.first[id + 1];
    if (from === to) return;
    for (let i = from; i < to; i++) this.lay(i, x, y, z, qx, qy, qz, qw);
    if (from < this.dmin) this.dmin = from;
    if (to - 1 > this.dmax) this.dmax = to - 1;
  }

  /** Its stone's scars: soot, cracks and dust; of the faces only whether the masons laid it anew. */
  setWear(id: number, faces: number, soot: number, crack: number, dust: number) {
    const from = this.first[id], to = this.first[id + 1];
    if (from === to) return;
    for (let i = from; i < to; i++) {
      const k = i * 4;
      this.scars[k] = faces & FACE_NEW;
      this.scars[k + 1] = soot;
      this.scars[k + 2] = crack;
      this.scars[k + 3] = dust;
    }
    if (from < this.wmin) this.wmin = from;
    if (to - 1 > this.wmax) this.wmax = to - 1;
  }

  /** Every stone is back as built. */
  reset() {
    if (!this.list.length) return;
    this.at.set(this.initial);
    this.dmin = 0;
    this.dmax = this.list.length - 1;
  }

  /** What was touched, to the GPU (once a frame). */
  flush() {
    if (this.dmin <= this.dmax) {
      this.dyn.clearUpdateRanges();
      this.dyn.addUpdateRange(this.dmin * 8, (this.dmax - this.dmin + 1) * 8);
      this.dyn.needsUpdate = true;
      this.dmin = Infinity;
      this.dmax = -Infinity;
    }
    if (this.wmin <= this.wmax) {
      this.wear.clearUpdateRanges();
      this.wear.addUpdateRange(this.wmin * 4, (this.wmax - this.wmin + 1) * 4);
      this.wear.needsUpdate = true;
      this.wmin = Infinity;
      this.wmax = -Infinity;
    }
  }
}
