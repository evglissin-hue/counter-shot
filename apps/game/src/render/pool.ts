// A ring of instances that are laid by hand: each new one takes the place of
// the oldest, its numbers go to the graphics card once, and the drawing works
// out the rest from the clock. Strokes, sparks and debris are such rings.

import * as THREE from "three/webgpu";

export class Pool {
  readonly geometry = new THREE.InstancedBufferGeometry();
  readonly attributes: THREE.InstancedBufferAttribute[] = [];
  private arrays: Float32Array[] = [];
  private next = 0;
  private used = 0;
  private lo = Infinity;
  private hi = -1;
  /** The clock up to which something of it is to be seen. */
  private until = -1;

  /** `names`: what the shader calls its four numbers each. */
  constructor(shape: THREE.BufferGeometry, readonly size: number, names: readonly string[]) {
    this.geometry.setIndex(shape.index);
    for (const n of ["position", "normal"]) if (shape.attributes[n]) this.geometry.setAttribute(n, shape.attributes[n]);
    for (const n of names) {
      const arr = new Float32Array(size * 4), at = new THREE.InstancedBufferAttribute(arr, 4);
      at.setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(n, at);
      this.arrays.push(arr);
      this.attributes.push(at);
    }
    this.reset();
  }

  /** Lay one: four numbers for each name, in order. It is over at `until`. */
  lay(until: number, ...v: number[]) {
    const k = this.next;
    this.next = (k + 1) % this.size;
    this.used = Math.min(this.size, Math.max(this.used, k + 1));
    this.arrays.forEach((a, i) => {
      for (let c = 0; c < 4; c++) a[k * 4 + c] = v[i * 4 + c];
    });
    if (k < this.lo) this.lo = k;
    if (k > this.hi) this.hi = k;
    if (until > this.until) this.until = until;
  }

  /** Once a rendered frame: what is new goes to the card. True while there is something to see. */
  flush(now: number): boolean {
    if (this.hi >= 0) {
      for (const at of this.attributes) {
        at.clearUpdateRanges();
        at.addUpdateRange(this.lo * 4, (this.hi - this.lo + 1) * 4);
        at.needsUpdate = true;
      }
      this.lo = Infinity;
      this.hi = -1;
      this.geometry.instanceCount = this.used;
    }
    return now < this.until;
  }

  /** Nothing in it, and the ring back at its first place (born long ago: the first number of a place's fourth is when it was laid). */
  reset() {
    for (const a of this.arrays) a.fill(0);
    for (let k = 0; k < this.size; k++) this.arrays[0][k * 4 + 3] = -1e6;
    this.next = this.used = 0;
    this.lo = 0;
    this.hi = this.size - 1;
    this.until = -1;
  }

  /** Something to draw, out of sight, so the shader is made while loading. */
  prime(on: boolean) {
    if (this.used === 0) this.geometry.instanceCount = on ? 1 : 0;
  }

  dispose() {
    this.geometry.dispose();
  }
}
