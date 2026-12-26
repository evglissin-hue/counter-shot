// What is left of a wall. A block that has left its place is no longer drawn
// as a block (stones.ts lets it go to this file): it is half a dozen lumps of
// raw stone that still fit together while a tower leans, and fall apart as it
// comes down, so a heap is a heap of stone and not of boxes. A block that
// stands at the edge of a breach is drawn the same way, with some of its lumps
// gone, so the wall that is left ends ragged. And for every
// block that lies on the ground, or was knocked to dust, there are splinters
// about where it fell or stood: broken walls stand in their own rubble.
//
// It all follows from where the stones are now, so a replay that jumps draws
// the same ruin. Pictures only: a man walks over it as the simulation has it.

import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cos, diffuseColor, fract, max, mix, normalWorld, positionGeometry, select, sin, smoothstep, step, texture, varying, vec2, vec3 } from "three/tsl";
import type { CastleLayout, WedgeSpec } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { masonry, stoneTexture } from "./masonry";
import { brokenBlock, splinters } from "./rubbleShapes";
import type { StylePreset } from "./styles";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

/** The most blocks drawn broken at once, and the most that leave splinters. */
const BLOCKS = 1100, HEAPS = 2600;
/** A block this far from its place (m) has begun to come apart, and has come apart altogether. */
const WHOLE = 0.4, APART = 3.2;
/** How high splinters are heaped at most (m), and how much each block adds to its square metre. */
const HEAPED = 0.34, ADDS = 0.028;

/** A list with no gaps of the stones that have something: stone id to slot and back. */
class Slots {
  readonly at = new Map<number, number>();
  readonly ids: number[] = [];
  constructor(readonly most: number) {}
  /** The slot of a stone, made for it if there is room (else -1). */
  hold(id: number): number {
    const k = this.at.get(id);
    if (k !== undefined) return k;
    if (this.ids.length >= this.most) return -1;
    this.at.set(id, this.ids.length);
    return this.ids.push(id) - 1;
  }
  /** Let a stone go: the last one takes its slot. Returns [slot, the slot that moved into it], or null. */
  free(id: number): [number, number] | null {
    const k = this.at.get(id);
    if (k === undefined) return null;
    const last = this.ids.length - 1;
    this.ids[k] = this.ids[last];
    this.at.set(this.ids[k], k);
    this.ids.pop();
    this.at.delete(id);
    return [k, last];
  }
  clear() {
    this.at.clear();
    this.ids.length = 0;
  }
}

/** One instanced attribute whose touched range goes to the GPU once a frame. */
class Rows {
  readonly data: Float32Array;
  readonly attr: THREE.InstancedBufferAttribute;
  private lo = Infinity;
  private hi = -1;
  constructor(n: number, private readonly wide: number) {
    this.data = new Float32Array(n * wide);
    this.attr = new THREE.InstancedBufferAttribute(this.data, wide, false, 1);
    this.attr.setUsage(THREE.DynamicDrawUsage);
  }
  set(k: number, v: ArrayLike<number>) {
    this.data.set(v, k * this.wide);
    this.touch(k);
  }
  touch(k: number) {
    if (k < this.lo) this.lo = k;
    if (k > this.hi) this.hi = k;
  }
  move(from: number, to: number) {
    this.data.copyWithin(to * this.wide, from * this.wide, (from + 1) * this.wide);
    this.touch(to);
  }
  flush() {
    if (this.hi < this.lo) return;
    this.attr.clearUpdateRanges();
    this.attr.addUpdateRange(this.lo * this.wide, (this.hi - this.lo + 1) * this.wide);
    this.attr.needsUpdate = true;
    this.lo = Infinity;
    this.hi = -1;
  }
}

/** What of a stone never changes, as the walls have it: [half sizes, 0], [colour, flags], where it was laid, what is cut into it. */
export interface StoneLook {
  size: ArrayLike<number>;
  color: ArrayLike<number>;
  home: ArrayLike<number>;
  open: ArrayLike<number>;
}

export class Rubble {
  readonly root = new THREE.Group();
  /** The ground's height as drawn, craters and all. */
  groundAt: (x: number, z: number) => number = () => 0;
  private readonly blocks: THREE.Mesh;
  private readonly heaps: THREE.Mesh;
  private readonly shapes: [THREE.InstancedBufferGeometry, THREE.InstancedBufferGeometry];
  private readonly chips: [THREE.InstancedBufferGeometry, THREE.InstancedBufferGeometry];
  private readonly held = new Slots(BLOCKS);
  private readonly fallen = new Slots(HEAPS);
  private readonly rows = { iPosShade: new Rows(BLOCKS, 4), iQuat: new Rows(BLOCKS, 4), iSize: new Rows(BLOCKS, 4), iColor: new Rows(BLOCKS, 4), iWear: new Rows(BLOCKS, 4), iHome: new Rows(BLOCKS, 4), iOpen: new Rows(BLOCKS, 4) };
  private readonly heapRows = { iHeap: new Rows(HEAPS, 4), iStone: new Rows(HEAPS, 4) };
  /** How high the splinters lie, metre by metre. */
  private readonly high = new Map<number, number>();

  constructor(private readonly layout: CastleLayout, private readonly lookOf: (id: number) => StoneLook) {
    this.root.name = "rubble";
    const instanced = (base: Record<string, [number[], number]>, idx: number[], rows: Record<string, Rows>): THREE.InstancedBufferGeometry => {
      const g = new THREE.InstancedBufferGeometry();
      for (const [name, [a, n]] of Object.entries(base)) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
      for (const [name, r] of Object.entries(rows)) g.setAttribute(name, r.attr);
      g.setIndex(idx);
      g.instanceCount = 0;
      return g;
    };
    const block = (fine: boolean) => {
      const b = brokenBlock(fine);
      return instanced({ position: [b.pos, 3], normal: [b.nor, 3], aLump: [b.lump, 4], aTorn: [b.torn, 1] }, b.idx, this.rows);
    };
    const chip = (n: number) => {
      const c = splinters(n);
      return instanced({ position: [c.pos, 3], normal: [c.pos, 3], aChip: [c.at, 4] }, c.idx, this.heapRows);
    };
    this.shapes = [block(true), block(false)];
    this.chips = [chip(7), chip(3)];
    this.blocks = new THREE.Mesh(this.shapes[0]);
    this.heaps = new THREE.Mesh(this.chips[0]);
    this.blocks.name = "rubble-blocks";
    this.heaps.name = "rubble-splinters";
    for (const m of [this.blocks, this.heaps]) {
      m.frustumCulled = false;
      m.receiveShadow = true;
      this.root.add(m);
    }
    this.clear();
  }

  setStyle(style: StylePreset, wedge: WedgeSpec, noise: THREE.Texture) {
    this.blocks.material = masonry(style, wedge, noise, "rubble");
    this.heaps.material = splinterMaterial(style);
  }

  /** The lightest setting draws fewer and plainer pieces. */
  setFine(fine: boolean) {
    this.blocks.geometry = this.shapes[fine ? 0 : 1];
    this.heaps.geometry = this.chips[fine ? 0 : 1];
  }

  /** A stone that is broken, where it is now. False: there is no room for it here, and it stays a block. */
  take(id: number, x: number, y: number, z: number, qx: number, qy: number, qz: number, qw: number): boolean {
    this.heap(id, x, y, z);
    if (y < -500) {
      this.drop(id);
      return true;
    }
    const known = this.held.at.has(id), k = this.held.hold(id);
    if (k < 0) return false;
    const s = this.layout.stones[id], R = this.rows;
    if (!known) {
      const look = this.lookOf(id);
      R.iSize.set(k, look.size);
      R.iColor.set(k, look.color);
      R.iHome.set(k, look.home);
      R.iOpen.set(k, look.open);
      R.iWear.set(k, [0, 0, 0, 0]);
    }
    R.iPosShade.set(k, [x, y, z, s.shade]);
    R.iQuat.set(k, [qx, qy, qz, qw]);
    // (Half sizes and, last, how far it has come apart.)
    const t = Math.min(1, Math.max(0, (Math.hypot(x - s.x, y - s.y, z - s.z) - WHOLE) / (APART - WHOLE)));
    R.iSize.data[k * 4 + 3] = t * t * (3 - 2 * t);
    R.iSize.touch(k);
    return true;
  }

  /** Its scars, and the dust that lies on whatever has fallen. */
  setWear(id: number, faces: number, soot: number, crack: number, dust: number) {
    const k = this.held.at.get(id);
    if (k !== undefined) this.rows.iWear.set(k, [faces, soot, crack, Math.max(dust, 0.3 * this.rows.iSize.data[k * 4 + 3])]);
  }

  /** The stone is back in its wall (or out of the world): no rubble of it. */
  release(id: number) {
    this.drop(id);
    this.sweep(id);
  }

  private sweep(id: number) {
    const f = this.fallen.free(id);
    if (f) for (const r of Object.values(this.heapRows)) r.move(f[1], f[0]);
  }

  private drop(id: number) {
    const f = this.held.free(id);
    if (f) for (const r of Object.values(this.rows)) r.move(f[1], f[0]);
  }

  /** The splinters of a stone: under it once it has come down, or where it stood if it went to dust. */
  private heap(id: number, x: number, y: number, z: number) {
    const s = this.layout.stones[id], dust = y < -500;
    // (A building's rubble is carried off its plot.)
    if (dust && s.plot !== undefined) return this.sweep(id);
    const px = dust ? s.x : x, pz = dust ? s.z : z, low = dust || y - this.groundAt(x, z) < 1.1;
    const known = this.fallen.at.has(id);
    if (!known && !low) return;
    const k = this.fallen.hold(id);
    if (k < 0) return;
    const H = this.heapRows.iHeap;
    if (!low) {
      // It has been knocked up again.
      H.set(k, [px, -1000, pz, 0]);
      return;
    }
    if (!known || (dust && H.data[k * 4 + 3] < 1)) {
      const look = this.lookOf(id), c = look.color;
      this.heapRows.iStone.set(k, [c[0], c[1], c[2], Math.floor(s.shade * 4096) + 0.5 * (c[3] % 2) + (s.castle === 1 ? 0.25 : 0)]);
    }
    const cell = (Math.floor(px) + 512) * 1024 + Math.floor(pz) + 512, was = this.high.get(cell) ?? 0;
    if (!known) this.high.set(cell, Math.min(HEAPED, was + ADDS));
    // How wide they are strewn: the higher it stood the wider, and tight about a block that lies there. (1 more for dust.)
    const strewn = dust ? Math.min(0.99, 0.42 + s.y * 0.035) + 1 : 0.4;
    H.set(k, [px, this.groundAt(px, pz) + was, pz, strewn]);
  }

  /** Every stone back as built. */
  clear() {
    this.held.clear();
    this.fallen.clear();
    this.high.clear();
    this.rows.iSize.set(0, [0, 0, 0, 0]);
    this.heapRows.iHeap.set(0, [0, -1000, 0, 0]);
  }

  /** What was touched, to the GPU (once a frame). One of each is always drawn, if only out of sight, so that the first hit of a battle finds them ready. */
  flush() {
    for (const g of this.shapes) g.instanceCount = Math.max(1, this.held.ids.length);
    for (const g of this.chips) g.instanceCount = Math.max(1, this.fallen.ids.length);
    for (const r of Object.values(this.rows)) r.flush();
    for (const r of Object.values(this.heapRows)) r.flush();
  }

  dispose() {
    for (const g of [...this.shapes, ...this.chips]) g.dispose();
    for (const m of [this.blocks, this.heaps]) (m.material as THREE.Material).dispose();
  }
}

/** Splinters: raw stone or brick, some with a weathered side, dust on what lies level. */
function splinterMaterial(style: StylePreset): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = `${style.name}-splinters`;
  m.metalness = 0;
  m.roughness = 0.95;
  m.flatShading = true;
  const heap: N = attribute("iHeap", "vec4"), stone: N = attribute("iStone", "vec4"), at: N = attribute("aChip", "vec4");
  const seed: N = stone.w.div(4096), turn: N = seed.mul(6.2832 * 5), c: N = cos(turn), s: N = sin(turn);
  const own = (k: number): N => fract(seed.mul(k).add(at.w.mul(0.618034)));
  // Round the heap's middle, each heap turned its own way; big ones where a block lies, all sizes where one went to dust.
  const wide: N = mix(heap.w.mul(2.6), fract(heap.w).mul(3.4), step(1, heap.w));
  const big: N = at.z.mul(own(311.7).mul(0.2).add(0.13));
  const a2: N = own(97.3).mul(6.2832), c2: N = cos(a2), s2: N = sin(a2);
  const p: N = positionGeometry.mul(vec3(1, own(53.9).mul(0.5).add(0.55), own(191.3).mul(0.5).add(0.7)));
  const lie: N = vec3(p.x.mul(c2).sub(p.z.mul(s2)), p.y, p.x.mul(s2).add(p.z.mul(c2))).mul(big);
  const out: N = vec2(at.x.mul(c).sub(at.y.mul(s)), at.x.mul(s).add(at.y.mul(c))).mul(wide).mul(own(17.9).mul(0.5).add(0.75));
  const world: N = heap.xyz.add(vec3(out.x, big.mul(0.18), out.y)).add(lie);
  m.positionNode = world;
  const vP: N = varying(world, "vChipP"), vC: N = varying(stone, "vChipC"), vR: N = varying(own(71.1), "vChipR");
  m.colorNode = Fn(() => {
    const an: N = abs(normalWorld);
    const uv: N = select(an.y.greaterThan(max(an.x, an.z)), vP.xz, select(an.x.greaterThan(an.z), vP.zy, vP.xy)).mul(0.9);
    const dab: N = texture(stoneTexture(), uv).r.sub(0.5);
    const kind: N = fract(vC.w), brick: N = step(0.49, kind), second: N = step(0.2, fract(kind.mul(2)));
    const raw: N = mix(vec3(0.54, 0.485, 0.39), vec3(0.43, 0.17, 0.095), brick);
    const c: N = mix(vC.rgb, raw, smoothstep(0.25, 0.4, vR)).mul(vR.mul(0.5).add(0.72)).mul(dab.mul(1.2).add(1)).toVar();
    c.assign(mix(c, vec3(0.5, 0.46, 0.38), smoothstep(0.5, 0.95, an.y).mul(0.35)));
    return c.mul(mix(WEATHER.stone[0], WEATHER.stone[1], second));
  })();
  applyCloudShadow(m);
  const e = m as unknown as { emissiveNode: N };
  e.emissiveNode = e.emissiveNode.add(vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(0.06));
  return m;
}
