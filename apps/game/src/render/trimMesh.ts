// The trimmings of trims.ts as instanced meshes, one per shape (plain blocks,
// and mouldings with an edge cut away). They wear the walls' own stone
// (stoneMaterials.ts) and ride on it (riders.ts).

import * as THREE from "three/webgpu";
import type { CastleLayout } from "@keepfall/content";
import { boxStoneGeometry } from "./geometry";
import { Riders } from "./riders";
import type { StylePreset } from "./styles";
import type { Trim } from "./trims";

/** A unit block (-1 to 1 each way) whose lower outer edge is cut away: z is out of the wall. */
export function trimGeometry(): THREE.BufferGeometry {
  // Its outline in (z, y), going round; one flat side per edge.
  const line: Array<[number, number]> = [[-1, -1], [-0.1, -1], [1, 0], [1, 1], [-1, 1]];
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    return pos.length / 3 - 1;
  };
  for (let i = 0; i < line.length; i++) {
    const [z0, y0] = line[i], [z1, y1] = line[(i + 1) % line.length];
    // The cut's own slope depends on how the block is stretched: this is about right for all of them.
    const [ny, nz] = i === 1 ? [-0.62, 0.785] : [-(z1 - z0), y1 - y0];
    const l = Math.hypot(ny, nz);
    const a = put(-1, y0, z0, 0, ny / l, nz / l), b = put(1, y0, z0, 0, ny / l, nz / l), c = put(1, y1, z1, 0, ny / l, nz / l), d = put(-1, y1, z1, 0, ny / l, nz / l);
    idx.push(a, b, c, a, c, d);
  }
  for (const sx of [-1, 1]) {
    const ring = line.map(([z, y]) => put(sx, y, z, sx, 0, 0));
    for (let i = 1; i < ring.length - 1; i++) idx.push(ring[0], sx > 0 ? ring[i + 1] : ring[i], sx > 0 ? ring[i] : ring[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

const _c = new THREE.Color();
const frac = (x: number) => x - Math.floor(x);

export class TrimMesh {
  readonly mesh: THREE.Mesh;
  readonly proxy: THREE.Mesh;
  readonly riders: Riders<Trim>;
  private stat: THREE.InstancedInterleavedBuffer;
  private statArray: Float32Array;

  constructor(
    private readonly layout: CastleLayout,
    trims: readonly Trim[],
    cut: boolean,
    /** Where every stone was laid (dressing.ts). */
    home: Float32Array,
    shadowMaterial: THREE.Material,
  ) {
    this.riders = new Riders(layout, trims.filter((t) => t.cut === cut), (t, i) => frac(layout.stones[t.stone].shade * 5.31 + i * 0.137));
    const list = this.riders.list, n = Math.max(1, list.length), laid = new Float32Array(n * 4);
    this.statArray = new Float32Array(n * 8);
    list.forEach((t, i) => {
      this.statArray.set([t.hx, t.hy, t.hz, 0], i * 8);
      // Its place in its wall is its stone's, and a little on; it looks along its own z, whichever way the wall does.
      const k = t.stone * 4, onZ = layout.stones[t.stone].shape === "wedge" || Math.abs(t.z) >= Math.abs(t.x);
      laid.set([onZ ? home[k] + t.x : home[k + 1] + t.z, 0, home[k + 2] + t.y, home[k + 3]], i * 4);
    });
    const homes = new THREE.InstancedBufferAttribute(laid, 4, false, 1), none = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4, false, 1);
    this.stat = new THREE.InstancedInterleavedBuffer(this.statArray, 8, 1);
    const base = cut ? trimGeometry() : boxStoneGeometry(0);
    const make = (full: boolean) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(base.index);
      g.setAttribute("position", base.attributes.position);
      g.setAttribute("normal", base.attributes.normal);
      this.riders.attach(g, full);
      g.setAttribute("iSize", new THREE.InterleavedBufferAttribute(this.stat, 4, 0));
      g.setAttribute("iColor", new THREE.InterleavedBufferAttribute(this.stat, 4, 4));
      if (full) {
        // (No openings in them; the walls' material asks.)
        g.setAttribute("iOpen", none);
        g.setAttribute("iHome", homes);
      }
      return g;
    };
    this.mesh = new THREE.Mesh(make(true));
    this.mesh.name = cut ? "stones-moulding" : "stones-trim";
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.proxy = new THREE.Mesh(make(false), shadowMaterial);
    this.proxy.name = `${this.mesh.name}-shadow`;
    this.proxy.castShadow = true;
    this.proxy.receiveShadow = false;
    for (const m of [this.mesh, this.proxy]) {
      m.frustumCulled = false;
      m.visible = list.length > 0;
    }
  }

  setStyle(style: StylePreset, stone: THREE.Material) {
    this.mesh.material = stone;
    const pal = style.stone.colors, a = this.statArray;
    this.riders.list.forEach((t, i) => {
      const o = i * 8;
      _c.setHex(pal[Math.floor(frac(this.layout.stones[t.stone].shade * 5.123) * pal.length) % pal.length]);
      _c.multiplyScalar(t.tone * (0.94 + 0.12 * this.riders.shade(i)));
      a[o + 4] = _c.r;
      a[o + 5] = _c.g;
      a[o + 6] = _c.b;
      a[o + 7] = t.castle === 1 ? 6 : 4;
    });
    this.stat.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.proxy.geometry.dispose();
    (this.proxy.material as THREE.Material).dispose();
  }
}
