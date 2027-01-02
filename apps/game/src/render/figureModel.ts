// Every man on the page, drawn: soldiers, the falling and the fallen, workmen
// and gun crews. One body (figureShapes.ts) at three levels of detail, drawn
// instanced, so a whole army is three draws, and a fourth for its shadows
// (cast by the plainest of the three, whatever is seen). What makes each man himself is
// his row in a sheet of numbers (a float texture, one row a man): his bones,
// the colours of his clothes, which of all the things a man may wear are his,
// how stout he is, what is torn and how bloody each part is. The vertex
// shader reads it.
//
// What men carry (pikes, muskets, axes, kegs) is drawn apart, with a material
// of its own (`kitMaterial`).

import * as THREE from "three/webgpu";
import { Fn, attribute, color, diffuseColor, float, int, ivec2, max, mix, normalGeometry, normalLocal, positionGeometry, select, smoothstep, texture, textureLoad, uint, varying, vec2, vec3 } from "three/tsl";
import type { QualityTier } from "./api";
import { applyCloudShadow } from "./clouds";
import type { Dress } from "./figureDress";
import { XF_SCALE, XF_STRIDE } from "./figurePose";
import { BONES, MAN, SLOTS, figureShape, restOf, type Build, type Detail, type FigureShape, type Shape } from "./figureShapes";
import { getNoiseTexture } from "./noiseTexture";
import { SHADOW_LAYER } from "./stones";
import { boxUV, qrot, type N } from "./tslUtils";
import { WEATHER } from "./weather";

/** A row of the sheet, in texels of four numbers: two to a bone (its turn; where it is, and the blood on it), one to a colour, one for the rest (pieces worn, girth, joints torn, size). The first colour is no colour (SLOT.own is white), so its texel holds the breadth, whether it is a woman (0 or 1), nothing, and the second word of pieces. */
const AT_COLOURS = BONES * 2, AT_REST = AT_COLOURS + SLOTS, ROW = AT_REST + 1;
/** Rows to begin with; more are made when they are needed. */
const ROWS = 128;

/** How tall a man must stand on the screen (his share of its height) to be drawn in full, and in the middle detail. */
const SEEN: Record<QualityTier, readonly [number, number]> = { low: [9, 0.2], medium: [0.42, 0.1], high: [0.21, 0.055], ultra: [0.13, 0.032] };

/** A place something is seen from: the eye, and how wide it sees (the tangent of half its field of view). */
export interface Seen {
  x: number;
  y: number;
  z: number;
  /** The way it looks (a unit vector). */
  fx: number;
  fy: number;
  fz: number;
  half: number;
}

export function shapeGeometry(s: Shape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.nor, 3));
  g.setAttribute("aPaint", new THREE.Float32BufferAttribute(s.paint, 4));
  g.setIndex(s.idx);
  return g;
}

/** The light that comes back off the ground and whoever stands near, so a face or a coat turned from the sun is not a hole. */
function bounce(m: THREE.MeshStandardNodeMaterial, k: number) {
  const n = m as unknown as { emissiveNode: N | null };
  const back: N = vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(k);
  n.emissiveNode = n.emissiveNode ? n.emissiveNode.add(back) : back;
}

/** Cloth, skin, leather and steel, from a man's row: `sheet` is the texture's node. */
function manMaterial(sheet: N): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "men";
  m.metalness = 0;
  const row: N = int(attribute("iRow", "float"));
  const px = (i: N): N => sheet.load(ivec2(i, row));
  const bone: N = attribute("aBone", "vec4"), more: N = attribute("aMore", "vec4"), paint: N = attribute("aPaint", "vec4");
  const rest: N = px(int(AT_REST)), body: N = px(int(AT_COLOURS));
  const has = (bits: N, n: N): N => float(uint(bits).shiftRight(uint(max(n, float(0)))).bitAnd(uint(1)));
  /** Whether he wears piece n (figureShapes.ts FEATURE: 24 to a word). */
  const wears = (n: N): N => { const late: N = n.greaterThan(23.5); return has(select(late, body.w, rest.x), select(late, n.sub(24.0), n)); };
  // Where a joint is torn, each side of it keeps to its own bone.
  const second: N = select(bone.w.greaterThanEqual(0.0), float(1).sub(has(rest.z, bone.w)), float(1)).mul(bone.z);
  const a: N = int(bone.x).mul(2), b: N = int(bone.y).mul(2);
  const ta: N = px(a.add(1)), tb: N = px(b.add(1));
  m.positionNode = Fn(() => {
    const w: N = float(second).toVar();
    const qa: N = px(a).toVar(), qb: N = px(b).toVar();
    // Stouter men are the same man, let out along his seams; women too, taken in at the waist. And a broad man is drawn out, but not upwards.
    const wide: N = vec3(body.x, 1.0, body.x), n: N = normalGeometry.mul(vec3(1.0, body.x, 1.0)).toVar();
    const p: N = positionGeometry.add(normalGeometry.mul(more.y.mul(rest.y).add(attribute("aForm", "float").mul(body.y)))).mul(wide).mul(rest.w).toVar();
    normalLocal.assign((mix(qrot(qa, n), qrot(qb, n), w) as N).normalize());
    const at: N = mix(qrot(qa, p).add(ta.xyz), qrot(qb, p).add(tb.xyz), w);
    // A piece he does not wear is folded away to nothing. (-2 and below: what shows only where he has none of a piece.)
    const worn: N = select(more.x.greaterThanEqual(0.0), wears(more.x), select(more.x.lessThan(-1.5), float(1).sub(wears(more.x.negate().sub(2))), float(1)));
    return select(worn.greaterThan(0.5), at, vec3(0, -500, 0));
  })();
  const dye: N = varying(select(paint.w.lessThan(0.5), vec3(1, 1, 1), px(int(paint.w).add(AT_COLOURS)).rgb).mul(paint.rgb), "vManDye");
  const kind: N = varying(more.zw, "vManKind");
  const blood: N = varying(mix(ta.w, tb.w, second), "vManBlood");
  const uv: N = boxUV(positionGeometry, normalGeometry);
  // The brush in the cloth: lighter and darker over it, and longer strokes down its folds, so a coat is not enamel.
  const brush: N = texture(getNoiseTexture(), uv.mul(1.7)).g.sub(0.5).mul(0.42).add(1);
  const folds: N = texture(getNoiseTexture(), vec2(uv.x.mul(2.6), uv.y.mul(0.5))).g.sub(0.5).mul(kind.y).mul(0.75).add(1);
  const cloth: N = dye.mul(brush).mul(folds);
  // Blood lies on it in splashes, over whatever it is. (Every man his own: the pattern is shifted by the amount itself, whose last digits are his.)
  const at: N = uv.mul(1.35).add(blood.mul(37.0).fract());
  const n: N = texture(getNoiseTexture(), at).r.mul(0.65).add(texture(getNoiseTexture(), at.mul(3.1)).g.mul(0.35));
  const need: N = float(0.7).sub(blood.mul(0.32));
  const wet: N = smoothstep(need.sub(0.015), need.add(0.045), n).mul(smoothstep(0.01, 0.06, blood));
  m.colorNode = mix(cloth, mix(color(0x360302), color(0x6a0a07), smoothstep(0.35, 0.65, n)), wet.mul(0.93));
  m.roughnessNode = mix(mix(float(0.88), float(0.36), kind.x), float(0.5), wet);
  applyCloudShadow(m);
  bounce(m, 0.12);
  return m;
}

/** What men carry: every face in its own colour. */
export function kitMaterial(name: string): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = name;
  m.metalness = 0;
  m.roughness = 0.62;
  m.colorNode = (varying(attribute("aPaint", "vec4"), "vKitPaint") as N).rgb;
  applyCloudShadow(m);
  bounce(m, 0.08);
  return m;
}

function figureGeometry(s: FigureShape): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.nor, 3));
  g.setAttribute("aPaint", new THREE.Float32BufferAttribute(s.paint, 4));
  g.setAttribute("aBone", new THREE.Float32BufferAttribute(s.bone, 4));
  g.setAttribute("aMore", new THREE.Float32BufferAttribute(s.more, 4));
  g.setAttribute("aForm", new THREE.Float32BufferAttribute(s.form, 1));
  g.setIndex(s.idx);
  g.instanceCount = 0;
  return g;
}

/** One level of detail: its mesh, and the rows it draws this frame. */
interface Level {
  mesh: THREE.Mesh;
  geo: THREE.InstancedBufferGeometry;
  rows: THREE.InstancedBufferAttribute;
  shape: FigureShape;
}

/** The men of the page, by rows: those kept from frame to frame first (the fallen), then those written anew each frame. */
export class Figures {
  readonly root = new THREE.Group();
  private data = new Float32Array(ROW * 4 * ROWS);
  private tex = this.sheet();
  private readonly node: N = textureLoad(this.tex);
  private readonly material = manMaterial(this.node);
  private readonly levels: Level[] = [];
  /** What casts the shadows: everybody, at the lowest detail, in the sun's pass alone. */
  private readonly shade: Level;
  /** Where each row's man is (for his level of detail). */
  private at = new Float32Array(ROWS * 3);
  private capacity = ROWS;
  private used = 0;
  private kept = 0;
  private primed = false;
  private readonly rest: number[];
  tier: QualityTier = "high";
  /** Where the page looks from this frame: its camera first, then any picture in the picture. */
  readonly eyes: Seen[] = [];

  /** A people is a build (figureShapes.ts): another one is another of these. */
  constructor(build: Build = MAN) {
    this.root.name = "men";
    this.rest = restOf(build);
    const level = (geo: THREE.InstancedBufferGeometry, name: string, shape: FigureShape): Level => {
      const mesh = new THREE.Mesh(geo, this.material);
      mesh.name = name;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      return { geo, mesh, rows: this.rowsOf(geo), shape };
    };
    for (const d of [2, 1, 0] as Detail[]) {
      const shape = figureShape(build, d), l = level(figureGeometry(shape), `men-${d}`, shape);
      l.mesh.receiveShadow = true;
      this.levels.push(l);
    }
    // The same corners as the plainest, and a list of its own.
    const plain = this.levels[2].geo, geo = new THREE.InstancedBufferGeometry();
    for (const name of ["position", "normal", "aPaint", "aBone", "aMore", "aForm"]) geo.setAttribute(name, plain.getAttribute(name));
    geo.setIndex(plain.index);
    geo.instanceCount = 0;
    this.shade = level(geo, "men-shadows", this.levels[2].shape);
    this.shade.mesh.castShadow = true;
    this.shade.mesh.layers.set(SHADOW_LAYER);
    this.everybody();
  }

  /**
   * What anybody on this field may have on (figureDress.ts wornBy: two words of 24 pieces): the rest of everybody's clothes is
   * left out of the drawing, a third of a man or so.
   */
  wear([mask, more]: readonly [number, number]) {
    const has = (f: number) => f < 0 || ((f < 24 ? mask >> f : more >> (f - 24)) & 1) !== 0;
    for (const l of this.levels) {
      const at = l.geo.index!, list = at.array as Uint32Array | Uint16Array, { idx, more: of } = l.shape;
      let n = 0;
      for (let t = 0; t < idx.length; t += 3) if (has(of[idx[t] * 4])) for (let k = 0; k < 3; k++) list[n++] = idx[t + k];
      at.needsUpdate = true;
      l.geo.setDrawRange(0, n);
      if (l === this.levels[2]) this.shade.geo.setDrawRange(0, n);
    }
  }

  /** A list of rows for a level, with room for every row there is. */
  private rowsOf(geo: THREE.InstancedBufferGeometry): THREE.InstancedBufferAttribute {
    const rows = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity), 1);
    rows.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("iRow", rows);
    return rows;
  }

  /** The shadows' list: all rows in order, once and for all. */
  private everybody() {
    const a = this.shade.rows.array as Float32Array;
    for (let i = 0; i < a.length; i++) a[i] = i;
    this.shade.rows.needsUpdate = true;
  }

  private sheet(): THREE.DataTexture {
    const t = new THREE.DataTexture(this.data, ROW, this.data.length / (ROW * 4), THREE.RGBAFormat, THREE.FloatType);
    t.name = "men";
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }

  /** Room for twice as many. */
  private grow() {
    const old = this.data, was = this.at;
    this.capacity *= 2;
    this.data = new Float32Array(ROW * 4 * this.capacity);
    this.data.set(old);
    this.at = new Float32Array(this.capacity * 3);
    this.at.set(was);
    this.tex.dispose();
    this.tex = this.sheet();
    this.node.value = this.tex;
    for (const l of [...this.levels, this.shade]) l.rows = this.rowsOf(l.geo);
    this.everybody();
  }

  /** Forget everybody and write the ones to keep first (then `keep`). */
  rewrite() {
    this.used = this.kept = 0;
  }
  /** Everybody written since `rewrite` stays till the next one. */
  keep() {
    this.kept = this.used;
  }
  /** A new frame: only the kept are left. */
  begin() {
    this.used = this.kept;
  }

  /** A man: his bones at X[xo] (figurePose.ts), how he looks, which joints are torn (bits), and the blood on each of the sim's parts (at blood[0..10]; null: none); `also`: pieces he has on him just now, besides what he wears. */
  add(X: Float32Array, xo: number, dress: Dress, torn: number, blood: Float32Array | null, also = 0) {
    if (this.used >= this.capacity) this.grow();
    const row = this.used++, D = this.data, R = this.rest, s = X[xo + XF_SCALE], wide = s * dress.breadth;
    let o = row * ROW * 4;
    this.at[row * 3] = X[xo];
    this.at[row * 3 + 1] = X[xo + 1];
    this.at[row * 3 + 2] = X[xo + 2];
    for (let b = 0; b < BONES; b++, o += 8) {
      const k = xo + b * XF_STRIDE, qx = X[k + 3], qy = X[k + 4], qz = X[k + 5], qw = X[k + 6];
      D[o] = qx;
      D[o + 1] = qy;
      D[o + 2] = qz;
      D[o + 3] = qw;
      // Its middle at rest taken off here, so the shader only turns and shifts.
      const x = R[b * 3] * wide, y = R[b * 3 + 1] * s, z = R[b * 3 + 2] * wide;
      const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
      D[o + 4] = X[k] - (x + qw * tx + qy * tz - qz * ty);
      D[o + 5] = X[k + 1] - (y + qw * ty + qz * tx - qx * tz);
      D[o + 6] = X[k + 2] - (z + qw * tz + qx * ty - qy * tx);
      D[o + 7] = blood ? blood[PART[b]] : 0;
    }
    const C = dress.colours;
    D[o] = dress.breadth;
    D[o + 1] = dress.woman ? 1 : 0;
    D[o + 2] = 0;
    D[o + 3] = dress.more;
    o += 4;
    for (let k = 1; k < SLOTS; k++, o += 4) {
      D[o] = C[k * 3];
      D[o + 1] = C[k * 3 + 1];
      D[o + 2] = C[k * 3 + 2];
      D[o + 3] = 1;
    }
    D[o] = dress.mask | also;
    D[o + 1] = dress.girth;
    D[o + 2] = torn;
    D[o + 3] = s;
  }

  /** Send the frame's men to the GPU, each at the detail he is seen in from the nearest of the eyes. */
  flush() {
    const [full, half] = SEEN[this.tier];
    const n = [0, 0, 0], L = this.levels;
    for (let i = 0; i < this.used; i++) {
      const x = this.at[i * 3], y = this.at[i * 3 + 1], z = this.at[i * 3 + 2];
      let share = 0;
      for (const e of this.eyes) {
        const dx = x - e.x, dy = y - e.y, dz = z - e.z, ahead = dx * e.fx + dy * e.fy + dz * e.fz;
        // (Behind the eye only his shadow may be seen.)
        if (ahead < -1.5) continue;
        share = Math.max(share, 0.9 / (Math.max(0.3, Math.sqrt(dx * dx + dy * dy + dz * dz)) * e.half));
      }
      const k = share > full ? 0 : share > half ? 1 : 2;
      (L[k].rows.array as Float32Array)[n[k]++] = i;
    }
    for (let k = 0; k < 3; k++) {
      const l = L[k];
      l.geo.instanceCount = this.primed ? Math.max(1, n[k]) : n[k];
      if (!n[k]) continue;
      l.rows.clearUpdateRanges();
      l.rows.addUpdateRange(0, n[k]);
      l.rows.needsUpdate = true;
    }
    this.shade.geo.instanceCount = this.used;
    if (this.used) this.tex.needsUpdate = true;
  }

  /** Draw every level at least once while the page loads, so nothing is compiled when the first man comes near. */
  prime(on: boolean) {
    this.primed = on;
    for (const l of this.levels) if (on && l.geo.instanceCount === 0) l.geo.instanceCount = 1;
  }

  dispose() {
    for (const l of [...this.levels, this.shade]) l.geo.dispose();
    this.material.dispose();
    this.tex.dispose();
  }
}

/** Whose blood a bone shows: the sim's part it goes with. */
const PART = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 4, 6, 4, 6, 8, 10, 2, 0, 1];
