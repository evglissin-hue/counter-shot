// All castle pieces as a handful of instanced meshes (one per geometry and
// material group). Positions and rotations live in one interleaved, dynamic
// instance buffer per group: [x, y, z, shade, qx, qy, qz, qw]. Moving a stone
// is eight float writes; the GPU applies the rotation in the vertex shader.
// A third attribute per group, iWear (vec4: faces, soot, crack, dust), holds the
// per-stone wear that wear.ts owns; it is written only when a stone's wear changes.
// Masonry has two more that never change: iOpen and iHome (dressing.ts), what is
// cut into a stone and where in its wall it was laid.

import * as THREE from "three/webgpu";
import { ofLogs, type CastleLayout, type Stone } from "@keepfall/content";
import { boxStoneGeometry, wedgeStoneGeometry } from "./geometry";
import { GreatRiders } from "./greatRiders";
import { boulderGeometry, boulderPaint, boulderProxy, boulderSize, isLog, logGeometry, logPaint } from "./greatStones";
import { GroupKind, makeGroupMaterial, makeProxyMaterial } from "./stoneMaterials";
import { drawnByOrgans } from "./organsLogic";

/** Layer seen only by the shadow cameras (stone shadow proxies live there). */
export const SHADOW_LAYER = 1;
import type { StyleName, StylePreset } from "./styles";
import { dressCastles, type Dressing } from "./dressing";
import type { Riders } from "./riders";
import { Rubble, type StoneLook } from "./rubble";
import { TrimMesh } from "./trimMesh";
import { castleTrims } from "./trims";
import { FACE_LOOSE } from "./wearLogic";

/** Added to a stone's faces where the walls are drawn: the rubble has it, so the wall leaves it out (masonry.ts). */
const ELSEWHERE = 256;
/** In `broken`: it has left its place, but in one piece, and is drawn as it was. */
const WHOLE = 2;

const KINDS: GroupKind[] = ["stone", "wedge", "rock", "log", "wood", "plaster", "roof", "pole", "iron"];

function kindOf(s: Stone): GroupKind {
  if (s.look === "boulder") return "rock";
  if (isLog(s)) return "log";
  if (s.material === "stone") return s.shape === "wedge" ? "wedge" : "stone";
  if (s.material === "wood") return "wood";
  if (s.material === "plaster") return "plaster";
  if (s.material === "roof") return "roof";
  if (s.material === "iron") return "iron";
  return "pole";
}

interface Group {
  kind: GroupKind;
  count: number;
  ids: Int32Array;
  dyn: THREE.InstancedInterleavedBuffer;
  stat: THREE.InstancedInterleavedBuffer;
  dynArray: Float32Array;
  statArray: Float32Array;
  initial: Float32Array;
  /** By style, and logs with fewer sides for the lightest setting. */
  geometries: Map<string, THREE.InstancedBufferGeometry>;
  materials: Map<StyleName, THREE.MeshStandardNodeMaterial>;
  mesh: THREE.Mesh;
  proxy: THREE.Mesh;
  dmin: number;
  dmax: number;
  /** Per-stone wear [faces, soot, crack, dust], slot order. */
  wearArray: Float32Array;
  wear: THREE.InstancedBufferAttribute;
  wmin: number;
  wmax: number;
  /** Per stone: its opening and where it was laid (dressing.ts), slot order; only masonry reads them. */
  open: THREE.InstancedBufferAttribute;
  home: THREE.InstancedBufferAttribute;
}

const _c = new THREE.Color();

function frac(x: number): number {
  return x - Math.floor(x);
}

export class StoneSet {
  readonly root = new THREE.Group();
  layout: CastleLayout;
  groups: Group[] = [];
  /** Per stone id: group index and slot inside the group. */
  groupOf: Uint8Array;
  slotOf: Int32Array;
  private noise: THREE.Texture;
  private styleName: StyleName | null = null;
  private style: StylePreset | null = null;
  /** Everything as fine as it goes (not on the lightest setting). */
  private fine = true;
  /** Stone ids per group (castle 0, castle 1, the bridges), for picking. */
  private castleIds: [Int32Array, Int32Array, Int32Array];
  /** Half extents per stone id (x is negative for wedges). */
  private half: Float32Array;
  /** The planes of each size of wedge in the layout, and how far its corners lie from its middle (squared); per stone id, which size it is. */
  private wedgePlanes: Array<{ planes: Float64Array; r2: number }> = [];
  private ringOf: Uint8Array;
  private local = new Float64Array(6);
  /** Called for every stone the page moves (wear.ts watches for stones leaving their place). */
  onBody: ((id: number, x: number, y: number, z: number) => void) | null = null;
  /** 3.5: stones the organs' view draws itself (the bell's box, the crane's treadwheel box): not drawn as boxes here. */
  private apart: Set<number>;
  private dressing: Dressing;
  /** What stands proud of the walls (trims.ts), each on its stone. */
  readonly trims: TrimMesh[];
  /** What rides on great stones and on logs, drawn as they are. */
  private readonly great: GreatRiders[];
  /** Everything that rides on a stone: the trimmings, and what else is fixed to the walls (ride). */
  private riders: Riders[] = [];
  /** Masonry that has left its place is drawn there, broken up, and so is what still stands at the edge of a breach; per stone id, whether it is. */
  readonly rubble: Rubble;
  private broken: Uint8Array;
  /** Per stone id, the faces (wearLogic.ts) that are the edge of a breach once they are bare: a block's two ends along its wall, and its top. */
  private ends: Uint8Array;
  /** How many of the keeps' stones are gone (0: nobody can see into a room). */
  keepsOpen = 0;

  constructor(layout: CastleLayout, noise: THREE.Texture) {
    this.layout = layout;
    this.dressing = dressCastles(layout);
    this.apart = new Set(drawnByOrgans(layout));
    this.noise = noise;
    const n = layout.stones.length;
    this.broken = new Uint8Array(n);
    this.ends = new Uint8Array(n);
    for (const s of layout.stones) if (s.part === "wall" || s.part === "tower" || s.part === "keep") this.ends[s.id] = 4 | (s.shape === "wedge" || s.hz > s.hx ? 3 : 48);
    this.rubble = new Rubble(layout, (id) => this.lookOf(id));
    this.root.add(this.rubble.root);
    this.groupOf = new Uint8Array(n).fill(255);
    this.slotOf = new Int32Array(n).fill(-1);
    this.root.name = "stones";
    this.half = new Float32Array(n * 3);
    this.ringOf = Uint8Array.from(layout.stones, (s) => s.ring ?? 0);
    const groups: [number[], number[], number[]] = [[], [], []];
    for (const s of layout.stones) {
      groups[s.castle].push(s.id);
      this.half[s.id * 3] = s.shape === "wedge" ? -1 : s.hx;
      this.half[s.id * 3 + 1] = s.hy;
      this.half[s.id * 3 + 2] = s.hz;
    }
    this.castleIds = [Int32Array.from(groups[0]), Int32Array.from(groups[1]), Int32Array.from(groups[2])];
    for (const w of layout.wedges) {
      if (!w) {
        this.wedgePlanes.push({ planes: new Float64Array(24), r2: 0 });
        continue;
      }
      const sa = Math.sin(w.halfAngle);
      const ca = Math.cos(w.halfAngle);
      const zIn = w.rIn * ca - w.rc;
      const zOut = w.rOut * ca - w.rc;
      this.wedgePlanes.push({ planes: Float64Array.from([ca, 0, -sa, sa * w.rc, -ca, 0, -sa, sa * w.rc, 0, 1, 0, w.hy, 0, -1, 0, w.hy, 0, 0, 1, zOut, 0, 0, -1, -zIn]), r2: (w.rOut * sa) ** 2 + w.hy ** 2 + Math.max(zOut, -zIn) ** 2 });
    }

    const buckets = new Map<GroupKind, Stone[]>();
    for (const k of KINDS) buckets.set(k, []);
    for (const s of layout.stones) buckets.get(kindOf(s))!.push(s);

    for (const kind of KINDS) {
      const list = buckets.get(kind)!;
      const count = list.length;
      const gi = this.groups.length;
      const dynArray = new Float32Array(Math.max(1, count) * 8);
      const statArray = new Float32Array(Math.max(1, count) * 8);
      const ids = new Int32Array(count);
      let roofPair = 0;
      for (let i = 0; i < count; i++) {
        const s = list[i];
        ids[i] = s.id;
        this.groupOf[s.id] = gi;
        this.slotOf[s.id] = i;
        const o = i * 8;
        dynArray[o] = s.x;
        // M3: plot buildings start out of sight; the sim's first frame puts up what stands (3.4: buttresses too, until bought; 3.7: galleries, until a siege has them: GameRenderer.setGalleries).
        dynArray[o + 1] = s.plot !== undefined || s.part === "buttress" || s.part === "gallery" ? -1000 : s.y;
        dynArray[o + 2] = s.z;
        dynArray[o + 3] = s.shade;
        dynArray[o + 4] = s.q[0];
        dynArray[o + 5] = s.q[1];
        dynArray[o + 6] = s.q[2];
        dynArray[o + 7] = s.q[3];
        statArray[o] = s.hx;
        statArray[o + 1] = s.hy;
        statArray[o + 2] = s.hz;
        if (kind === "roof") {
          // Which way local +Z points along the slope (for the tile rows).
          const [qx, qy, qz, qw] = s.q;
          const zy = 2 * (qy * qz - qw * qx);
          statArray[o + 7] = zy > 0 ? 1 : -1;
          statArray[o + 3] = roofPair++ >> 1; // house index, temporarily
        } else {
          statArray[o + 7] = frac(s.shade * 7.31);
        }
      }
      const wearArray = new Float32Array(Math.max(1, count) * 4);
      const mine = (all: Float32Array) => {
        const a = new Float32Array(Math.max(1, count) * 4);
        for (let i = 0; i < count; i++) a.set(all.subarray(ids[i] * 4, ids[i] * 4 + 4), i * 4);
        return new THREE.InstancedBufferAttribute(a, 4, false, 1);
      };
      const wear = new THREE.InstancedBufferAttribute(wearArray, 4, false, 1);
      wear.setUsage(THREE.DynamicDrawUsage);
      const dyn = new THREE.InstancedInterleavedBuffer(dynArray, 8, 1);
      dyn.setUsage(THREE.DynamicDrawUsage);
      const stat = new THREE.InstancedInterleavedBuffer(statArray, 8, 1);
      const mesh = new THREE.Mesh(new THREE.InstancedBufferGeometry());
      mesh.name = `stones-${kind}`;
      mesh.frustumCulled = false;
      // Shadows come from the plain-box proxy below (12 triangles per stone).
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.visible = count > 0;
      this.root.add(mesh);
      const proxyBase = kind === "wedge" ? wedgeStoneGeometry(layout.wedge, 0, 0) : boxStoneGeometry(0);
      const proxyGeo = new THREE.InstancedBufferGeometry();
      proxyGeo.setIndex(proxyBase.index);
      proxyGeo.setAttribute("position", proxyBase.attributes.position);
      proxyGeo.setAttribute("normal", proxyBase.attributes.normal);
      proxyGeo.setAttribute("iPosShade", new THREE.InterleavedBufferAttribute(dyn, 4, 0));
      proxyGeo.setAttribute("iQuat", new THREE.InterleavedBufferAttribute(dyn, 4, 4));
      proxyGeo.setAttribute("iSize", new THREE.InterleavedBufferAttribute(stat, 4, 0));
      proxyGeo.setAttribute("iColor", new THREE.InterleavedBufferAttribute(stat, 4, 4));
      proxyGeo.instanceCount = count;
      const proxy = new THREE.Mesh(proxyGeo, kind === "rock" ? boulderProxy() : makeProxyMaterial(kind === "wedge"));
      proxy.name = `stones-${kind}-shadow`;
      proxy.frustumCulled = false;
      proxy.castShadow = true;
      proxy.receiveShadow = false;
      proxy.layers.set(SHADOW_LAYER);
      proxy.visible = count > 0;
      this.root.add(proxy);
      this.groups.push({
        kind,
        count,
        ids,
        dyn,
        stat,
        dynArray,
        statArray,
        initial: dynArray.slice(),
        geometries: new Map(),
        materials: new Map(),
        mesh,
        proxy,
        dmin: Infinity,
        dmax: -Infinity,
        wearArray,
        wear,
        wmin: Infinity,
        wmax: -Infinity,
        open: mine(this.dressing.open),
        home: mine(this.dressing.home),
      });
    }
    const trims = castleTrims(layout);
    this.trims = [false, true].map((cut) => new TrimMesh(layout, trims, cut, this.dressing.home, makeProxyMaterial(false)));
    for (const t of this.trims) {
      t.proxy.layers.set(SHADOW_LAYER);
      this.root.add(t.mesh, t.proxy);
      this.ride(t.riders);
    }
    this.great = (["rock", "log"] as const).filter((k) => layout.forts.some((f) => (k === "rock" ? f === "cairn" : ofLogs(f)))).map((k) => new GreatRiders(layout, k, this.dressing.home));
    for (const t of this.great) {
      this.root.add(t.mesh);
      this.ride(t.riders);
    }
  }

  /** Whether the trimmings throw shadows of their own, and rubble has all its lumps (not on the lightest setting). */
  fineShadows(on: boolean) {
    for (const t of this.trims) t.proxy.visible = on && t.riders.count > 0;
    this.rubble.setFine(on);
    for (const t of this.great) t.setFine(on);
    if (on === this.fine) return;
    this.fine = on;
    // (Logs have fewer sides there.)
    for (const g of this.groups) if (g.kind === "log" && g.count > 0 && this.style) g.mesh.geometry = this.geometryFor(g, this.style);
  }

  /** How a stone is drawn in its wall, for its rubble. */
  private lookOf(id: number): StoneLook {
    const g = this.groups[this.groupOf[id]], s = this.slotOf[id], o = s * 8, k = s * 4, a = g.statArray;
    return { size: [a[o], a[o + 1], a[o + 2], 0], color: a.subarray(o + 4, o + 8), home: g.home.array.slice(k, k + 4) as Float32Array, open: g.open.array.slice(k, k + 4) as Float32Array };
  }

  /** Masonry that has broken goes over to the rubble; what the masons put back comes home. Whether it is drawn there. (A great stone or a log falls as it is.) */
  private breakUp(id: number, g: Group, slot: number, loose: boolean): boolean {
    const keep = this.layout.stones[id].part === "keep" ? 1 : 0;
    if (loose && g.kind !== "stone" && g.kind !== "wedge") {
      if (!this.broken[id]) this.keepsOpen += keep;
      this.broken[id] = WHOLE;
      return false;
    }
    if (!loose) {
      if (this.broken[id]) {
        this.rubble.release(id);
        this.keepsOpen -= keep;
      }
      this.broken[id] = 0;
      return false;
    }
    const a = g.dynArray, k = slot * 8;
    if (!this.broken[id] && this.rubble.take(id, a[k], a[k + 1], a[k + 2], a[k + 4], a[k + 5], a[k + 6], a[k + 7])) {
      this.broken[id] = 1;
      this.keepsOpen += keep;
    }
    return this.broken[id] === 1;
  }

  /** From now on these go where their stones go. */
  ride(riders: Riders) {
    this.riders.push(riders);
  }

  private geometryFor(g: Group, style: StylePreset): THREE.InstancedBufferGeometry {
    const key = g.kind === "log" && !this.fine ? `${style.name} plain` : style.name;
    let geo = g.geometries.get(key);
    if (geo) return geo;
    const base = g.kind === "wedge" ? wedgeStoneGeometry(this.layout.wedge, 0, 0) : g.kind === "rock" ? boulderGeometry() : g.kind === "log" ? logGeometry(this.fine) : boxStoneGeometry(0);
    geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(base.index);
    for (const [name, a] of Object.entries(base.attributes)) geo.setAttribute(name, a);
    geo.setAttribute("iPosShade", new THREE.InterleavedBufferAttribute(g.dyn, 4, 0));
    geo.setAttribute("iQuat", new THREE.InterleavedBufferAttribute(g.dyn, 4, 4));
    geo.setAttribute("iSize", new THREE.InterleavedBufferAttribute(g.stat, 4, 0));
    geo.setAttribute("iColor", new THREE.InterleavedBufferAttribute(g.stat, 4, 4));
    geo.setAttribute("iWear", g.wear);
    if (g.kind === "stone" || g.kind === "wedge" || g.kind === "rock" || g.kind === "log") {
      geo.setAttribute("iOpen", g.open);
      geo.setAttribute("iHome", g.home);
    }
    geo.instanceCount = g.count;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -75), 400);
    g.geometries.set(key, geo);
    return geo;
  }

  /** Per-style instance data: size as drawn and base colour. */
  private writeStyleData(g: Group, style: StylePreset) {
    const a = g.statArray;
    const S = style.stone;
    const roofPairs: number[] = [];
    // A wall's blocks are of slightly different depths; they are drawn alike, or each would show a sliver of a side that no shadow
    // finds (between the least and the most of them, so that what is stained on a block still lies on its face).
    const deep = new Map<string, number>();
    for (const s of this.layout.stones) if (!s.look && (s.part === "wall" || s.part === "keep")) deep.set(s.part, Math.max(deep.get(s.part) ?? 0, s.hx, s.hz));
    for (let i = 0; i < g.count; i++) {
      const id = g.ids[i];
      const s = this.layout.stones[id];
      const o = i * 8;
      const shade = s.shade;
      // 3.5: a piece the organs' view draws as a bell or a wheel is not drawn as a box here (it stays in place for picking).
      if (this.apart.has(id)) {
        a[o] = a[o + 1] = a[o + 2] = a[o + 3] = 0;
        a[o + 4] = a[o + 5] = a[o + 6] = 1;
        continue;
      }
      if (g.kind === "rock") {
        a.set([...boulderSize(this.layout, s), ...boulderPaint(s)], o);
        continue;
      }
      if (g.kind === "log") {
        const { ends, paint } = logPaint(this.layout, s);
        a.set([s.hx, s.hy, s.hz, ends, ...paint], o);
        continue;
      }
      const through = deep.get(s.part);
      a[o] = through && s.hx > s.hz ? through - 0.012 : s.hx;
      a[o + 1] = s.hy;
      a[o + 2] = through && s.hz > s.hx ? through - 0.012 : s.hz;
      // Which of its faces looks into the keep's rooms.
      a[o + 3] = g.kind === "stone" ? this.dressing.indoors[id] : 0;
      if (g.kind === "stone" || g.kind === "wedge") {
        // The brick castle's corners, string courses and battlements are dressed stone.
        const brick = s.castle === 1 && !this.dressing.pale[id] && this.layout.forts[1] !== "cairn";
        const pal = brick ? [style.brick.color] : S.colors;
        // For the shader: brick or stone, whose castle (for its tint), and whether it is dressed.
        a[o + 7] = (brick ? 1 : 0) + (s.castle === 1 ? 2 : 0) + (this.dressing.pale[id] ? 4 : 0);
        const idx = Math.floor(frac(shade * 5.123) * pal.length) % pal.length;
        _c.setHex(pal[idx]);
        const hj = (frac(shade * 13.7) - 0.5) * S.hueJitter;
        // (Brick by brick it differs by itself.)
        const vj = (frac(shade * 7.9) - 0.5) * S.valueJitter * (brick ? 0.4 : 1);
        _c.offsetHSL(hj, (frac(shade * 3.3) - 0.5) * 0.06, 0);
        _c.multiplyScalar((1 + vj * 2) * this.dressing.tone[id]);
      } else if (g.kind === "roof") {
        if (roofPairs.length === 0) for (let k = 0; k < g.count; k++) roofPairs.push(k >> 1);
        // M3: a building's roof tells its trade from above (both halves alike).
        const b = s.building;
        const house = b !== undefined ? (s.plot ?? 0) * 3 + b + s.castle * 7 : roofPairs[i];
        const pal = b !== undefined ? (style.buildingRoofs[b] ?? style.roof) : style.roof;
        const pick = Math.floor(frac(house * 0.618 + 0.13) * pal.length);
        _c.setHex(pal[pick]);
        _c.multiplyScalar(1 + (frac(shade * 5.7) - 0.5) * 0.12);
      } else {
        _c.setRGB(1, 1, 1);
      }
      a[o + 4] = _c.r;
      a[o + 5] = _c.g;
      a[o + 6] = _c.b;
    }
    g.stat.needsUpdate = true;
  }

  setStyle(style: StylePreset) {
    if (this.styleName === style.name) return;
    this.styleName = style.name;
    this.style = style;
    for (const g of this.groups) {
      if (g.count === 0) continue;
      this.writeStyleData(g, style);
      g.mesh.geometry = this.geometryFor(g, style);
      let mat = g.materials.get(style.name);
      if (!mat) {
        mat = makeGroupMaterial(g.kind, { style, wedge: this.layout.wedge, noise: this.noise });
        g.materials.set(style.name, mat);
      }
      g.mesh.material = mat;
      if (g.kind === "stone") for (const t of this.trims) t.setStyle(style, mat);
      for (const t of this.great) if (t.kind === g.kind) t.mesh.material = mat;
    }
    this.rubble.setStyle(style, this.layout.wedge, this.noise);
  }

  /** Per moving body 8 floats: [id, x, y, z, qx, qy, qz, qw]. */
  updateBodies(data: Float32Array, count: number) {
    const groups = this.groups;
    const groupOf = this.groupOf;
    const slotOf = this.slotOf;
    const n = groupOf.length;
    for (let i = 0; i < count; i++) {
      const o = i * 8;
      const id = data[o] | 0;
      if (id < 0 || id >= n) continue;
      const gi = groupOf[id];
      if (gi === 255) continue;
      const g = groups[gi];
      const s = slotOf[id];
      const a = g.dynArray;
      const k = s * 8;
      a[k] = data[o + 1];
      a[k + 1] = data[o + 2];
      a[k + 2] = data[o + 3];
      a[k + 4] = data[o + 4];
      a[k + 5] = data[o + 5];
      a[k + 6] = data[o + 6];
      a[k + 7] = data[o + 7];
      if (s < g.dmin) g.dmin = s;
      if (s > g.dmax) g.dmax = s;
      for (const r of this.riders) r.moved(id, data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5], data[o + 6], data[o + 7]);
      if (this.broken[id] === 1) this.rubble.take(id, data[o + 1], data[o + 2], data[o + 3], data[o + 4], data[o + 5], data[o + 6], data[o + 7]);
      else if (this.broken[id] === WHOLE && g.kind === "rock") this.rubble.litter(id, data[o + 1], data[o + 2], data[o + 3]);
      if (this.onBody) this.onBody(id, data[o + 1], data[o + 2], data[o + 3]);
    }
  }

  /** Write one stone's wear [faces, soot, crack, dust] by id; flush() sends the touched range. */
  setWear(id: number, faces: number, soot: number, crack: number, dust: number) {
    const gi = this.groupOf[id];
    if (gi === 255 || gi === undefined) return;
    const g = this.groups[gi];
    const s = this.slotOf[id];
    const a = g.wearArray;
    const k = s * 4;
    const drawnThere = this.breakUp(id, g, s, faces >= FACE_LOOSE || (faces & this.ends[id]) !== 0);
    if (drawnThere) this.rubble.setWear(id, faces, soot, crack, dust);
    a[k] = faces + (drawnThere ? ELSEWHERE : 0);
    a[k + 1] = soot;
    a[k + 2] = crack;
    a[k + 3] = dust;
    if (s < g.wmin) g.wmin = s;
    if (s > g.wmax) g.wmax = s;
    for (const r of this.riders) r.setWear(id, faces, soot, crack, dust);
  }

  resetStones() {
    for (const g of this.groups) {
      g.dynArray.set(g.initial);
      g.dmin = 0;
      g.dmax = g.count - 1;
    }
    for (const r of this.riders) r.reset();
    this.broken.fill(0);
    this.keepsOpen = 0;
    this.rubble.clear();
  }

  /**
   * Keyframe (S3): every stone whose transform differs from its as-built one
   * (dust and withdrawn stones too, they sit at y -1000), as [id, x, y, z, qx, qy, qz, qw]
   * each: the layout `updateBodies` takes.
   */
  captureMoved(): Float32Array {
    let n = 0;
    const differs = (g: Group, o: number): boolean => {
      const a = g.dynArray, b = g.initial;
      return a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2] || a[o + 4] !== b[o + 4] || a[o + 5] !== b[o + 5] || a[o + 6] !== b[o + 6] || a[o + 7] !== b[o + 7];
    };
    for (const g of this.groups) for (let i = 0; i < g.count; i++) if (differs(g, i * 8)) n++;
    const out = new Float32Array(n * 8);
    let k = 0;
    for (const g of this.groups) {
      for (let i = 0; i < g.count; i++) {
        const o = i * 8;
        if (!differs(g, o)) continue;
        const a = g.dynArray;
        out[k] = g.ids[i];
        out[k + 1] = a[o];
        out[k + 2] = a[o + 1];
        out[k + 3] = a[o + 2];
        out[k + 4] = a[o + 4];
        out[k + 5] = a[o + 5];
        out[k + 6] = a[o + 6];
        out[k + 7] = a[o + 7];
        k += 8;
      }
    }
    return out;
  }

  /** Keyframe (S3): every stone back as built, then the captured ones put where they were, and what is broken of them drawn broken again. */
  restoreMoved(moved: Float32Array) {
    this.resetStones();
    this.updateBodies(moved, moved.length / 8);
    // (By the wear they have: it may have been put back before them, for a keyframe lays its stones twice.)
    for (const g of this.groups) {
      for (let i = 0; i < g.count; i++) {
        const [faces, soot, crack, dust] = g.wearArray.subarray(i * 4, i * 4 + 4);
        if (faces > 0) this.setWear(g.ids[i], faces % ELSEWHERE, soot, crack, dust);
      }
    }
  }

  /** Push the touched instance ranges to the GPU (once per frame). */
  flush() {
    for (const g of this.groups) {
      if (g.dmin > g.dmax) continue;
      g.dyn.clearUpdateRanges();
      g.dyn.addUpdateRange(g.dmin * 8, (g.dmax - g.dmin + 1) * 8);
      g.dyn.needsUpdate = true;
      g.dmin = Infinity;
      g.dmax = -Infinity;
    }
    for (const g of this.groups) {
      if (g.wmin > g.wmax) continue;
      g.wear.clearUpdateRanges();
      g.wear.addUpdateRange(g.wmin * 4, (g.wmax - g.wmin + 1) * 4);
      g.wear.needsUpdate = true;
      g.wmin = Infinity;
      g.wmax = -Infinity;
    }
    for (const r of this.riders) r.flush();
    this.rubble.flush();
  }

  /** Current transform of a stone: writes [x, y, z, qx, qy, qz, qw] into out. */
  getTransform(id: number, out: Float32Array | number[]) {
    const g = this.groups[this.groupOf[id]];
    const k = this.slotOf[id] * 8;
    const a = g.dynArray;
    out[0] = a[k];
    out[1] = a[k + 1];
    out[2] = a[k + 2];
    out[3] = a[k + 4];
    out[4] = a[k + 5];
    out[5] = a[k + 6];
    out[6] = a[k + 7];
  }

  /**
   * Nearest hit of a ray against the stones of one castle. Exact convex test
   * per stone (6 planes) after a bounding sphere reject. Returns t or -1.
   * No allocations.
   */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, castle: 0 | 1 | 2, maxT = Infinity): number {
    return this.raycastAmong(this.castleIds[castle], ox, oy, oz, dx, dy, dz, maxT);
  }

  /** The stones with a part of them within `r` m of a point, for several short rays from about there. */
  near(x: number, y: number, z: number, r: number): number[] {
    const out: number[] = [], half = this.half;
    for (const ids of this.castleIds) {
      for (let k = 0; k < ids.length; k++) {
        const id = ids[k], a = this.groups[this.groupOf[id]].dynArray, o = this.slotOf[id] * 8;
        const dx = a[o] - x, dy = a[o + 1] - y, dz = a[o + 2] - z, hx = half[id * 3];
        const e = r + (hx < 0 ? Math.sqrt(this.wedgePlanes[this.ringOf[id]].r2) : Math.hypot(hx, half[id * 3 + 1], half[id * 3 + 2]));
        if (dx * dx + dy * dy + dz * dz < e * e) out.push(id);
      }
    }
    return out;
  }

  /** The same as `raycast`, against these stones only. */
  raycastAmong(ids: ArrayLike<number>, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT = Infinity): number {
    const half = this.half;
    const L = this.local;
    let best = maxT;
    for (let k = 0; k < ids.length; k++) {
      const id = ids[k];
      const g = this.groups[this.groupOf[id]];
      const o = this.slotOf[id] * 8;
      const a = g.dynArray;
      const px = a[o] - ox, py = a[o + 1] - oy, pz = a[o + 2] - oz;
      const hx = half[id * 3], hy = half[id * 3 + 1], hz = half[id * 3 + 2];
      const isWedge = hx < 0;
      const { planes: P, r2: wedgeR2 } = this.wedgePlanes[this.ringOf[id]];
      const r2 = isWedge ? wedgeR2 : hx * hx + hy * hy + hz * hz;
      const tc = px * dx + py * dy + pz * dz;
      if (tc < -1) continue;
      const d2 = px * px + py * py + pz * pz - tc * tc;
      if (d2 > r2) continue;
      if (tc - Math.sqrt(r2) > best) continue;
      // Ray into the stone's frame: rotate by the conjugate quaternion.
      const qx = -a[o + 4], qy = -a[o + 5], qz = -a[o + 6], qw = a[o + 7];
      rotateInto(L, 0, qx, qy, qz, qw, -px, -py, -pz);
      rotateInto(L, 3, qx, qy, qz, qw, dx, dy, dz);
      let t0 = 0;
      let t1 = best;
      let hit = true;
      if (isWedge) {
        for (let p = 0; p < 24 && hit; p += 4) {
          const den = P[p] * L[3] + P[p + 1] * L[4] + P[p + 2] * L[5];
          const dist = P[p + 3] - (P[p] * L[0] + P[p + 1] * L[1] + P[p + 2] * L[2]);
          if (Math.abs(den) < 1e-9) {
            if (dist < 0) hit = false;
          } else {
            const t = dist / den;
            if (den < 0) {
              if (t > t0) t0 = t;
            } else if (t < t1) t1 = t;
            if (t0 > t1) hit = false;
          }
        }
      } else {
        for (let ax = 0; ax < 3 && hit; ax++) {
          const h = ax === 0 ? hx : ax === 1 ? hy : hz;
          const lo = L[ax], ld = L[3 + ax];
          if (Math.abs(ld) < 1e-9) {
            if (lo < -h || lo > h) hit = false;
          } else {
            let ta = (-h - lo) / ld, tb = (h - lo) / ld;
            if (ta > tb) {
              const t = ta;
              ta = tb;
              tb = t;
            }
            if (ta > t0) t0 = ta;
            if (tb < t1) t1 = tb;
            if (t0 > t1) hit = false;
          }
        }
      }
      if (hit && t0 < best) {
        best = t0;
        this.lastHitId = id;
      }
    }
    return best === maxT ? -1 : best;
  }

  /** Stone id of the nearest hit of the last raycast that hit something. */
  lastHitId = -1;

  /**
   * Outward face normal of a stone at a world point on its surface (boxes:
   * the face the point is nearest to; wedges: against the ray).
   */
  faceNormal(id: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, out: number[]) {
    const g = this.groups[this.groupOf[id]];
    const o = this.slotOf[id] * 8;
    const a = g.dynArray;
    const hx = this.half[id * 3];
    if (hx < 0) {
      out[0] = -dx;
      out[1] = -dy;
      out[2] = -dz;
      return;
    }
    const hy = this.half[id * 3 + 1], hz = this.half[id * 3 + 2];
    const L = this.local;
    rotateInto(L, 0, -a[o + 4], -a[o + 5], -a[o + 6], a[o + 7], x - a[o], y - a[o + 1], z - a[o + 2]);
    const rx = Math.abs(L[0]) / hx, ry = Math.abs(L[1]) / hy, rz = Math.abs(L[2]) / hz;
    let nx = 0, ny = 0, nz = 0;
    if (rx >= ry && rx >= rz) nx = Math.sign(L[0]) || 1;
    else if (ry >= rz) ny = Math.sign(L[1]) || 1;
    else nz = Math.sign(L[2]) || 1;
    rotateInto(L, 3, a[o + 4], a[o + 5], a[o + 6], a[o + 7], nx, ny, nz);
    out[0] = L[3];
    out[1] = L[4];
    out[2] = L[5];
  }

  dispose() {
    for (const g of this.groups) {
      for (const geo of g.geometries.values()) geo.dispose();
      for (const m of g.materials.values()) m.dispose();
      g.proxy.geometry.dispose();
      (g.proxy.material as THREE.Material).dispose();
    }
    for (const t of [...this.trims, ...this.great]) t.dispose();
    this.rubble.dispose();
  }
}

function rotateInto(out: Float64Array, at: number, qx: number, qy: number, qz: number, qw: number, x: number, y: number, z: number) {
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out[at] = x + qw * tx + (qy * tz - qz * ty);
  out[at + 1] = y + qw * ty + (qz * tx - qx * tz);
  out[at + 2] = z + qw * tz + (qx * ty - qy * tx);
}
