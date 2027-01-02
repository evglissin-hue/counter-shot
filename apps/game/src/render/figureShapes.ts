// The men, modelled: soldiers, workmen and gun crews of the pike and shot
// years. One body holds everything any of them may wear (a morion, a broad
// hat, a cap, beards, a long coat or a short doublet, an apron, a breastplate,
// a sash, boots, a sword); a man's row in the figures' sheet says which of it
// is his and in what colours (figureDress.ts), so one drawing makes them all.
//
// He is built from numbers (`Build`): where his joints are and how big his
// head, hands and feet. Another kind of creature is another table; another
// nation of men is the same table drawn broader or leaner (figureModel.ts) in
// other clothes, and a woman is that with her own cut to them (`form`). Every piece is a few
// rings swept along an axis (`loft`), painted face by face, and tied to the
// bones it moves with: each corner to one bone or, near a joint, to two, so a
// knee bends under the cloth and a skirt swings with the thighs. The first
// eleven bones are the sim's parts (its MINION_PARTS); hands, fingers, feet,
// hat, skirts and chest are the page's own. When a joint is torn its corners
// let go of the second bone, and the pieces part cleanly.
//
// No three.js in here, so Node can test it.
//
// Frame: x to his left, y up from his soles, z forward, as he stands with his
// arms hanging. That is how every bone stands at rest, unturned.

/** A colour (linear), and what it is: 0 a colour of its own; else a shade of one of the figure's colours (SLOT). */
export type Paint = readonly [number, number, number, number];

export interface Shape {
  pos: number[];
  nor: number[];
  paint: number[];
  idx: number[];
}

/** A shape tied to bones. `bone`: the bone a corner goes with, a second one, that one's share (0 to 1), and the joint between them (-1: none). `more`: what it is a part of (FEATURE; -1: every man has it; `without(f)`: every man without f), how far it swells on a stout man (m), how it shines (0 cloth, 1 steel), how much cloth's folds show on it. `form`: how far a corner is out, or in, on a woman (m). */
export interface FigureShape extends Shape {
  bone: number[];
  more: number[];
  form: number[];
}

/** The figure's own colours, in the order his row holds them. (0: white, for what has a colour of its own.) */
export const SLOT = { own: 0, coat: 1, sleeve: 2, breeches: 3, hose: 4, skin: 5, hair: 6, felt: 7, team: 8, linen: 9, leather: 10 } as const;
export const SLOTS = 11;

/** The bones: the sim's eleven parts in their order, then the page's own. */
export const BONE = { pelvis: 0, torso: 1, head: 2, upperArmL: 3, lowerArmL: 4, upperArmR: 5, lowerArmR: 6, thighL: 7, shinL: 8, thighR: 9, shinR: 10, handL: 11, handR: 12, fingersL: 13, fingersR: 14, footL: 15, footR: 16, hat: 17, skirt: 18, chest: 19 } as const;
export const BONES = 20;

/** What not every man wears: a bit each in his row (24 to a word: that many pass through a float). */
export const FEATURE = {
  morion: 0,
  hat: 1,
  cap: 2,
  plume: 3,
  bandage: 4,
  hair: 5,
  beard: 6,
  moustache: 7,
  ruff: 8,
  collar: 9,
  coat: 10,
  doublet: 11,
  apron: 12,
  breast: 13,
  sash: 14,
  strap: 15,
  flasks: 16,
  sleeved: 17,
  rolled: 18,
  boots: 19,
  sword: 20,
  roll: 21,
  pot: 22,
  chisel: 23,
  fur: 24,
  tunic: 25,
  bare: 26,
  bound: 27,
  iron: 28,
  plaits: 29,
  shield: 30,
  garter: 31,
  long: 32,
  coif: 33,
  tail: 34,
  hood: 35,
  knit: 36,
  kerchief: 37,
  coil: 38,
  hank: 39,
  jerkin: 40,
  slim: 41,
  scarf: 42,
  gear: 43,
} as const;

/** What only a man without `feature` shows, as `more` holds it. */
const without = (feature: number) => -2 - feature;

/** The joints that may be torn, in the order of the sim's bits (its MINION_JOINTS). */
const J = { waist: 0, neck: 1, shoulderL: 2, elbowL: 3, shoulderR: 4, elbowR: 5, hipL: 6, kneeL: 7, hipR: 8, kneeR: 9 } as const;

/** A build: heights of the joints above the soles as he stands, how far his hips and shoulders are from the middle, the lengths of his arm, and how big his head, hands and feet are against a man's of flesh (all metres, or 1). */
export interface Build {
  ankle: number;
  knee: number;
  hip: number;
  waist: number;
  ribs: number;
  shoulder: number;
  neck: number;
  head: number;
  hipX: number;
  shoulderX: number;
  upperArm: number;
  foreArm: number;
  headSize: number;
  handSize: number;
  footSize: number;
  /** How thick his trunk, his arms and his legs are (1: a man's). */
  girth: number;
  arms: number;
  legs: number;
}

/** A man: the joints are the sim's ragdoll's (within a few centimetres), the head, hands and feet a little large, so they read from the wall. */
export const MAN: Build = { ankle: 0.095, knee: 0.505, hip: 0.915, waist: 1.075, ribs: 1.27, shoulder: 1.435, neck: 1.5, head: 1.665, hipX: 0.104, shoulderX: 0.222, upperArm: 0.275, foreArm: 0.25, headSize: 1.2, handSize: 1.22, footSize: 1.12, girth: 1, arms: 1, legs: 1 };

/** Where the middles of the sim's parts are on a man of this build, and where the page's own bones turn (x, y, z each). */
export function restOf(b: Build): number[] {
  const elbow = b.shoulder - b.upperArm, wrist = elbow - b.foreArm, palm = 0.066 * b.handSize;
  const out: number[] = [];
  const at = (x: number, y: number, z = 0) => out.push(x, y, z);
  at(0, b.hip + 0.03);
  at(0, b.waist + 0.17);
  at(0, b.head - 0.012);
  for (const s of [1, -1]) {
    at(s * b.shoulderX, b.shoulder - 0.15);
    at(s * b.shoulderX, elbow - 0.14);
  }
  for (const s of [1, -1]) {
    at(s * b.hipX, b.hip - 0.2);
    at(s * b.hipX, b.knee - 0.21);
  }
  for (const s of [1, -1]) at(s * b.shoulderX, wrist);
  for (const s of [1, -1]) at(s * b.shoulderX, wrist - palm);
  for (const s of [1, -1]) at(s * b.hipX, b.ankle);
  at(0, b.head);
  at(0, b.waist - 0.02);
  at(0, b.ribs);
  return out;
}

function lin(hex: number, k = 1): Paint {
  const f = (s: number) => {
    const c = s / 255;
    return (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)) * k;
  };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255), SLOT.own];
}

/** A shade of one of the figure's colours. */
const of = (slot: number, k = 1): Paint => [k, k, k, slot];

/** A colour of its own, darker or lighter. */
const shaded = (p: Paint, k: number): Paint => [p[0] * k, p[1] * k, p[2] * k, p[3]];

const EYE = lin(0x17100c);
const WHITE = lin(0xcfc3a8);
const LIP = lin(0x8a4a3c);
const STEEL = lin(0x99a2aa);
const BRIGHT_STEEL = lin(0xb9c2c8);
const DARK_STEEL = lin(0x50555a);
const BRASS = lin(0xc39a4a);
const ASH = lin(0x9a7a50);
const WALNUT = lin(0x5f3d25);
const DARK_LEATHER = lin(0x34241a);
const CANVAS = lin(0x8a7a5c);
const SHOE = lin(0x2b221b);
const SOLE = lin(0x1b1511);
const OAK = lin(0x6a4a2e);
const IRON = lin(0x26272a);
const BRONZE = lin(0x8d6a38);
/** Rope as it is when it has been out in all weathers, in the light and in its lay; and the end of one, whipped and tarred. */
const HEMP = lin(0xc4ad7c);
const HEMP_LAY = lin(0xb29b6a);
const HEMP_DARK = lin(0x7f683f);
const TAR = lin(0x3a2f24);

type V3 = [number, number, number];
type Face = { a: V3; b: V3; c: V3; p: Paint };

function newShape(): Shape {
  return { pos: [], nor: [], paint: [], idx: [] };
}

/** Several shapes as one. */
export function join(...list: Shape[]): Shape {
  const out = newShape();
  for (const s of list) {
    const base = out.pos.length / 3;
    for (const v of s.pos) out.pos.push(v);
    for (const v of s.nor) out.nor.push(v);
    for (const v of s.paint) out.paint.push(v);
    for (const i of s.idx) out.idx.push(i + base);
  }
  return out;
}

/** A place as one number, to a tenth of a millimetre. */
const placeKey = (v: V3): number => (Math.round(v[0] * 1e4 + 30000) * 65536 + Math.round(v[1] * 1e4 + 30000)) * 65536 + Math.round(v[2] * 1e4 + 30000);

/** Faces with their paints into a shape with soft normals (every corner at one place shares them). */
function build(faces: Face[]): Shape {
  const s = newShape();
  const place = new Map<number, number>(), sums: number[] = [], paints: Paint[] = [], made = new Map<number, number>();
  const corners: number[] = [];
  for (const f of faces) {
    const ka = placeKey(f.a), kb = placeKey(f.b), kc = placeKey(f.c);
    // (A face with two corners in one place is none.)
    if (ka === kb || kb === kc || ka === kc) continue;
    const ux = f.b[0] - f.a[0], uy = f.b[1] - f.a[1], uz = f.b[2] - f.a[2], wx = f.c[0] - f.a[0], wy = f.c[1] - f.a[1], wz = f.c[2] - f.a[2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    let p = paints.findIndex((q) => q === f.p || (q[0] === f.p[0] && q[1] === f.p[1] && q[2] === f.p[2] && q[3] === f.p[3]));
    if (p < 0) p = paints.push(f.p) - 1;
    for (const [k, v] of [[ka, f.a], [kb, f.b], [kc, f.c]] as const) {
      let at = place.get(k);
      if (at === undefined) {
        at = sums.length / 3;
        place.set(k, at);
        sums.push(0, 0, 0);
      }
      sums[at * 3] += nx;
      sums[at * 3 + 1] += ny;
      sums[at * 3 + 2] += nz;
      // One corner for each paint that meets here.
      const own = at * 4096 + p;
      let i = made.get(own);
      if (i === undefined) {
        i = s.pos.length / 3;
        made.set(own, i);
        s.pos.push(v[0], v[1], v[2]);
        s.paint.push(f.p[0], f.p[1], f.p[2], f.p[3]);
        corners.push(at);
      }
      s.idx.push(i);
    }
  }
  for (const at of corners) {
    const x = sums[at * 3], y = sums[at * 3 + 1], z = sums[at * 3 + 2], l = Math.hypot(x, y, z);
    if (l > 1e-12) s.nor.push(x / l, y / l, z / l);
    else s.nor.push(0, 1, 0);
  }
  return s;
}

/** A ring of a loft: how far along the axis, its half widths, its middle's offset, how square it is (1 an ellipse, less is squarer), and the paint from here to the next ring. */
interface Ring {
  y: number;
  x: number;
  z: number;
  ox?: number;
  oz?: number;
  sq?: number;
  p: Paint;
}

/** A place on a ring at angle a (0 the front, a quarter turn his left). */
function onRing(r: Ring, a: number): V3 {
  const s = Math.sin(a), c = Math.cos(a), q = r.sq ?? 1;
  const f = (v: number) => (q === 1 ? v : Math.sign(v) * Math.pow(Math.abs(v), q));
  return [(r.ox ?? 0) + f(s) * r.x, r.y, (r.oz ?? 0) + f(c) * r.z];
}

/**
 * Rings joined along y, closed at both ends. `paint` may paint a face for itself: its band (from the first ring), and the
 * middle of the face round the axis (0 the front, a quarter turn his left).
 */
function loft(rings: Ring[], seg: number, paint?: (band: number, turn: number) => Paint | null, open?: { low?: boolean; high?: boolean }): Shape {
  const faces: Face[] = [];
  const at = (r: Ring, k: number): V3 => onRing(r, (k / seg) * Math.PI * 2);
  const up = rings[rings.length - 1].y >= rings[0].y;
  const push = (a: V3, b: V3, c: V3, p: Paint) => faces.push(up ? { a, b, c, p } : { a, b: c, c: b, p });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      let turn = ((k + 0.5) / seg) * Math.PI * 2;
      if (turn > Math.PI) turn -= Math.PI * 2;
      const p = paint?.(i, turn) ?? rings[i].p;
      const a = at(rings[i], k), b = at(rings[i], k + 1), c = at(rings[i + 1], k), d = at(rings[i + 1], k + 1);
      push(a, b, c, p);
      push(b, d, c, p);
    }
  }
  for (const end of [0, rings.length - 1]) {
    if (end === 0 ? open?.low : open?.high) continue;
    const r = rings[end], mid: V3 = [r.ox ?? 0, r.y, r.oz ?? 0], p = rings[Math.min(end, rings.length - 2)].p;
    for (let k = 0; k < seg; k++) {
      const a = at(r, k), b = at(r, k + 1);
      if (end === 0) push(mid, b, a, p);
      else push(mid, a, b, p);
    }
  }
  return build(faces);
}

/** Cloth hung in rings, seen from both sides, from angle `from` to `to` round the axis at each ring (0 the front); `inside` paints the lining (null: one side only). */
function drape(rings: Ring[], seg: number, from: (i: number) => number, to: (i: number) => number, inside: Paint | null, paint?: (band: number, k: number) => Paint | null): Shape {
  const out: Face[] = [], back: Face[] = [];
  const at = (i: number, k: number): V3 => onRing(rings[i], from(i) + ((to(i) - from(i)) * k) / seg);
  const up = rings[rings.length - 1].y >= rings[0].y;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      const p = paint?.(i, k) ?? rings[i].p;
      const a = at(i, k), b = at(i, k + 1), c = at(i + 1, k), d = at(i + 1, k + 1);
      const f: Face[] = up ? [{ a, b, c, p }, { a: b, b: d, c, p }] : [{ a, b: c, c: b, p }, { a: b, b: c, c: d, p }];
      out.push(...f);
      if (inside) for (const g of f) back.push({ a: g.a, b: g.c, c: g.b, p: inside });
    }
  }
  return inside ? join(build(out), build(back)) : build(out);
}

/** Turn a shape a quarter turn so what ran along y runs along z (and what faced forward faces down). */
function lay(s: Shape): Shape {
  const out = join(s);
  for (const a of [out.pos, out.nor]) {
    for (let i = 0; i < a.length; i += 3) {
      const y = a[i + 1], z = a[i + 2];
      a[i + 1] = -z;
      a[i + 2] = y;
    }
  }
  return out;
}

function shift(s: Shape, x: number, y: number, z: number, k = 1): Shape {
  const out = join(s);
  for (let i = 0; i < out.pos.length; i += 3) {
    out.pos[i] = out.pos[i] * k + x;
    out.pos[i + 1] = out.pos[i + 1] * k + y;
    out.pos[i + 2] = out.pos[i + 2] * k + z;
  }
  return out;
}

/** Turn about the x axis (his left to right) or z (front to back) by an angle. */
function turn(s: Shape, axis: "x" | "z", a: number): Shape {
  const out = join(s), c = Math.cos(a), n = Math.sin(a), i0 = axis === "x" ? 1 : 0, i1 = axis === "x" ? 2 : 1;
  for (const v of [out.pos, out.nor]) {
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i + i0], y = v[i + i1];
      v[i + i0] = x * c - y * n;
      v[i + i1] = x * n + y * c;
    }
  }
  return out;
}

/** The same on his other side. */
function mirror(s: Shape): Shape {
  const out = join(s);
  for (let i = 0; i < out.pos.length; i += 3) {
    out.pos[i] = -out.pos[i];
    out.nor[i] = -out.nor[i];
  }
  for (let i = 0; i < out.idx.length; i += 3) {
    const k = out.idx[i + 1];
    out.idx[i + 1] = out.idx[i + 2];
    out.idx[i + 2] = k;
  }
  return out;
}

/** A strip of cloth or leather, both faces: points along its middle, half its width along `w`. */
function ribbon(pts: V3[], w: V3[], p: Paint, both = true): Shape {
  const faces: Face[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = (k: number): V3 => [pts[k][0] - w[k][0], pts[k][1] - w[k][1], pts[k][2] - w[k][2]];
    const r = (k: number): V3 => [pts[k][0] + w[k][0], pts[k][1] + w[k][1], pts[k][2] + w[k][2]];
    faces.push({ a: l(i), b: r(i), c: l(i + 1), p }, { a: r(i), b: r(i + 1), c: l(i + 1), p });
  }
  const front = build(faces);
  return both ? join(front, build(faces.map((f) => ({ a: f.a, b: f.c, c: f.b, p: f.p })))) : front;
}

/** A place on the way of a rope: where its middle is, which way is out from what it lies on, and its half width across and its half thickness. */
interface Bight {
  at: V3;
  out: V3;
  wide: number;
  thick: number;
}

/** A rope, or whatever else is long and round, swept along its way; `closed`: it comes back to where it began (else its ends are left open: draw them in to nothing). `paint`: by the place along it and the side. */
function sweep(way: Bight[], sides: number, paint: (along: number, side: number) => Paint, closed = false): Shape {
  const n = way.length, faces: Face[] = [], rings: V3[][] = [];
  const unit = (v: V3): V3 => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  };
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  way.forEach((w, i) => {
    const a = way[closed ? (i + n - 1) % n : Math.max(0, i - 1)].at, b = way[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].at;
    const along = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), across = unit(cross(along, w.out)), up = cross(across, along);
    rings.push(Array.from({ length: sides }, (_v, k) => {
      const t = ((k + 0.5) / sides) * Math.PI * 2, x = Math.cos(t) * w.wide, y = Math.sin(t) * w.thick;
      return [w.at[0] + across[0] * x + up[0] * y, w.at[1] + across[1] * x + up[1] * y, w.at[2] + across[2] * x + up[2] * y] as V3;
    }));
  });
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = rings[i], b = rings[(i + 1) % n];
    for (let k = 0; k < sides; k++) {
      const q = (k + 1) % sides, p = paint(i, k);
      faces.push({ a: a[k], b: b[k], c: a[q], p }, { a: a[q], b: b[k], c: b[q], p });
    }
  }
  return build(faces);
}

/** A smooth way through these places (and the directions that go with them), in `n` steps. */
function bend(pts: ReadonlyArray<readonly [V3, V3]>, n: number, closed: boolean): Array<[V3, V3]> {
  const m = pts.length, get = (i: number) => pts[closed ? ((i % m) + m) % m : clamp(i, 0, m - 1)];
  return Array.from({ length: n }, (_v, k) => {
    const u = (k / (closed ? n : n - 1)) * (closed ? m : m - 1), i = Math.min(Math.floor(u), closed ? m - 1 : m - 2), t = u - i;
    const [a, b, c, d] = [get(i - 1), get(i), get(i + 1), get(i + 2)];
    const at = (w: 0 | 1): V3 => [0, 1, 2].map((q) => 0.5 * (2 * b[w][q] + (c[w][q] - a[w][q]) * t + (2 * a[w][q] - 5 * b[w][q] + 4 * c[w][q] - d[w][q]) * t * t + (3 * b[w][q] - a[w][q] - 3 * c[w][q] + d[w][q]) * t * t * t)) as V3;
    return [at(0), at(1)];
  });
}

function box(x: number, y: number, z: number, p: Paint): Shape {
  const out: Shape[] = [];
  const side = (o: V3, u: V3, v: V3) => {
    const q = (a: number, b: number): V3 => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b];
    out.push(build([{ a: q(-1, -1), b: q(1, -1), c: q(1, 1), p }, { a: q(-1, -1), b: q(1, 1), c: q(-1, 1), p }]));
  };
  side([x, 0, 0], [0, 0, -z], [0, y, 0]);
  side([-x, 0, 0], [0, 0, z], [0, y, 0]);
  side([0, y, 0], [x, 0, 0], [0, 0, -z]);
  side([0, -y, 0], [x, 0, 0], [0, 0, z]);
  side([0, 0, z], [x, 0, 0], [0, y, 0]);
  side([0, 0, -z], [-x, 0, 0], [0, y, 0]);
  return join(...out);
}

// --- the body ----------------------------------------------------------------------

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const ease = (v: number) => {
  const t = clamp(v);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Which bones a corner goes with: one, a second, the second's share, and the joint between them. */
type Tie = (x: number, y: number, z: number) => readonly [number, number, number, number];
const rigid = (bone: number): Tie => () => [bone, bone, 0, -1];

interface Made {
  feature?: number;
  /** How far a corner swells on a stout man (m). (What does is cut for a woman too: `Maker.cut`.) */
  swell?: (x: number, y: number, z: number) => number;
  /** How far it is out, or in, on a woman (m), where that is not the cut of a coat. */
  form?: (x: number, y: number, z: number) => number;
  shine?: number;
  fold?: number;
  /** Shade by where a corner is and which way it looks: what lies in the shadow of an arm, a brim or a skirt is painted darker. */
  shade?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number;
}

/** The body as it is put together: pieces go in with the bones they are tied to. */
class Maker implements FigureShape {
  pos: number[] = [];
  nor: number[] = [];
  paint: number[] = [];
  idx: number[] = [];
  bone: number[] = [];
  more: number[] = [];
  form: number[] = [];
  /** A woman's coat against a man's: out over the breast and the hips, in at the waist and the shoulders. */
  constructor(private readonly cut: (x: number, y: number, z: number) => number) {}
  add(s: Shape, tie: Tie, o: Made = {}) {
    const base = this.pos.length / 3, n = s.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
      const nx = s.nor[i * 3], ny = s.nor[i * 3 + 1], nz = s.nor[i * 3 + 2];
      const k = (1 - 0.24 * Math.max(0, -ny)) * (o.shade?.(x, y, z, nx, ny, nz) ?? 1);
      this.pos.push(x, y, z);
      this.nor.push(nx, ny, nz);
      this.paint.push(s.paint[i * 4] * k, s.paint[i * 4 + 1] * k, s.paint[i * 4 + 2] * k, s.paint[i * 4 + 3]);
      const [a, b, w, j] = tie(x, y, z);
      this.bone.push(a, b, w, j);
      this.more.push(o.feature ?? -1, o.swell?.(x, y, z) ?? 0, o.shine ?? 0, o.fold ?? 0);
      this.form.push(o.form?.(x, y, z) ?? (o.swell ? this.cut(x, y, z) : 0));
    }
    for (const i of s.idx) this.idx.push(i + base);
  }
}

/** How close a figure is seen: 0 across the valley, 1 in the field, 2 beside you. */
export type Detail = 0 | 1 | 2;

/** The coat's body on a man (his waist, ribs, shoulders and neck give the heights): height, half widths, forward. */
function coatRings(b: Build): Array<[number, number, number, number]> {
  const g = b.girth;
  return [
    [b.waist - 0.075, 0.149 * g, 0.112 * g, 0.0],
    [b.waist - 0.015, 0.149 * g, 0.114 * g, 0.002],
    [b.waist + 0.075, 0.166 * g, 0.133 * g, 0.012],
    [b.ribs - 0.02, 0.188 * g, 0.149 * g, 0.016],
    [b.ribs + 0.08, 0.206 * g, 0.145 * g, 0.006],
    [b.shoulder - 0.01, 0.218 * g, 0.127 * g, -0.006],
    [b.shoulder + 0.042, 0.196 * g, 0.108 * g, -0.014],
    [b.neck + 0.022, 0.118 * g, 0.088 * g, -0.012],
    [b.neck + 0.05, 0.068 * g, 0.07 * g, -0.006],
  ];
}

/** Half widths and offset of the coat at a height. */
function coatAt(rows: Array<[number, number, number, number]>, y: number): [number, number, number] {
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    if (y <= b[0] || i === rows.length - 2) {
      const t = clamp((y - a[0]) / (b[0] - a[0]));
      return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];
    }
  }
  return [rows[0][1], rows[0][2], rows[0][3]];
}

/** The skull round its middle, for a head of 1: height, half widths, forward. */
const SKULL: Array<[number, number, number, number]> = [
  [-0.128, 0.03, 0.03, 0.05],
  [-0.112, 0.053, 0.053, 0.036],
  [-0.074, 0.074, 0.079, 0.018],
  [-0.03, 0.082, 0.092, 0.008],
  [0.014, 0.085, 0.094, 0.004],
  [0.044, 0.088, 0.102, 0.004],
  [0.082, 0.083, 0.099, -0.003],
  [0.11, 0.062, 0.077, -0.007],
  [0.126, 0.026, 0.034, -0.008],
];

/** The face's surface at (x, y) from the head's middle: how far forward. */
function faceZ(x: number, y: number): number {
  const [hx, hz, oz] = coatAt(SKULL, y);
  return oz + hz * Math.sqrt(Math.max(0, 1 - (x / hx) ** 2));
}

/** A whole man of a build, with everything any man may wear, for how close he is seen. */
export function figureShape(b: Build, d: Detail): FigureShape {
  const bell = (v: number, wide: number) => Math.exp(-((v / wide) ** 2));
  const m = new Maker((x, y, z) => {
    const front = clamp(z / (0.11 * b.girth)), breast = 0.034 * bell(y - b.ribs - 0.04, 0.062) * front * (0.45 + 0.55 * bell(Math.abs(x) - 0.078 * b.girth, 0.05));
    return breast + 0.024 * bell(y - b.hip - 0.01, 0.1) - 0.024 * bell(y - b.waist - 0.035, 0.075) - 0.014 * ease((y - b.shoulder + 0.07) / 0.09);
  });
  const close = d === 2, some = d >= 1;
  const pick = (far: number, field: number, near: number) => (d === 0 ? far : d === 1 ? field : near);
  const W = b.waist, R = b.ribs, S = b.shoulder, N = b.neck, H = b.hip, K = b.knee, G = b.girth, A = b.arms, L = b.legs;
  const elbow = S - b.upperArm, wrist = elbow - b.foreArm;
  const rows = coatRings(b);

  // --- what goes with which bone
  /** The trunk: to the hips at the belt, to the chest at the ribs. */
  const trunk: Tie = (_x, y) => {
    if (y < W + 0.05) return [BONE.torso, BONE.pelvis, 0.5 * ease((W + 0.05 - y) / 0.07), J.waist];
    if (y > R + 0.07) return [BONE.chest, BONE.chest, 0, -1];
    return [BONE.torso, BONE.chest, ease((y - (R - 0.12)) / 0.19), -1];
  };
  const waist: Tie = () => [BONE.torso, BONE.pelvis, 0.5, J.waist];
  /** Cloth hung from the belt: with the hips at the top, more and more with the thigh of its side towards the hem (`mid`: how much of that in the middle, between the two); behind, half as much (a knee that comes up does not pull the tails under him). */
  const hung = (full: number, hem: number, mid = 0.55): Tie => (x, y, z) => {
    const down = ease((W - 0.05 - y) / Math.min(0.25, W - 0.05 - hem)), wide = clamp(Math.abs(x) / (0.09 * G)), behind = clamp(-z / (0.12 * G)), left = x > -1e-4;
    return [BONE.skirt, left ? BONE.thighL : BONE.thighR, full * down * (mid + (1 - mid) * wide) * (1 - 0.5 * behind), left ? J.hipL : J.hipR];
  };
  /** A limb's upper bone and lower bone at the joint between them (height y0), softened over `half` metres. */
  const upper = (up: number, low: number, joint: number, y0: number, half: number): Tie => (_x, y) => [up, low, clamp(0.5 - (0.5 * (y - y0)) / half, 0, 0.62), joint];
  const lower = (up: number, low: number, joint: number, y0: number, half: number): Tie => (_x, y) => [low, up, clamp(0.5 - (0.5 * (y0 - y)) / half, 0, 0.62), joint];

  /** A stout man's belly: everything on his trunk goes out with it. */
  const stout = (_x: number, y: number, z: number) => {
    const u = (y - (W + 0.07)) / 0.15;
    return 0.125 * G * Math.exp(-u * u) * (0.22 + 0.78 * clamp(0.5 + z / (0.26 * G)));
  };
  /** Under the arms and between the legs it is dark. */
  const arms = (_x: number, y: number, _z: number, nx: number) => 1 - 0.2 * clamp((Math.abs(nx) - 0.55) * 2.4) * ease((y - W) / 0.1) * (1 - ease((y - S + 0.05) / 0.08));
  const inward = (x: number, _y: number, _z: number, nx: number) => 1 - 0.22 * Math.max(0, -nx * Math.sign(x));

  // --- the trunk
  const seg = pick(6, 10, 16);
  const keep = pick(0, 1, 2);
  // (Fewer rings from far off; the belt, the ribs, the shoulders and the neck are always there.)
  const trunkRings = rows.filter((_r, i) => keep === 2 || (keep === 1 ? i !== 2 : i === 0 || i === 3 || i === 5 || i === 8));
  const TONE = [0.82, 0.9, 0.98, 1.03, 1.05, 1.04, 1.02, 0.96, 0.9];
  m.add(
    loft(trunkRings.map(([y, x, z, oz]) => ({ y, x, z, oz, sq: 0.9, p: of(SLOT.coat, TONE[rows.findIndex((r) => r[0] === y)]) })), seg),
    trunk,
    { swell: stout, fold: 1, shade: arms },
  );
  m.add(loft([{ y: N - 0.02, x: 0.06, z: 0.062, oz: -0.004, p: of(SLOT.skin, 0.62) }, { y: N + 0.09, x: 0.056, z: 0.06, oz: 0.004, p: of(SLOT.skin, 0.62) }], pick(4, 6, 8), undefined, { low: true, high: true }), (_x, y) => [BONE.chest, BONE.head, ease((y - N) / 0.08) * 0.6, J.neck], { shine: 0.1 });
  if (some) {
    // The coat's opening down the front, and its buttons.
    const seam: V3[] = [], w: V3[] = [];
    for (const y of [W - 0.05, W + 0.06, R - 0.02, R + 0.08, S - 0.005]) {
      const [, z, oz] = coatAt(rows, y);
      seam.push([0, y, oz + z + 0.0035]);
      w.push([0.0075, 0, 0]);
    }
    const opens = without(FEATURE.tunic);
    m.add(ribbon(seam, w, of(SLOT.coat, 0.5), false), trunk, { feature: opens, swell: stout, fold: 0.5 });
    if (close)
      for (let k = 0; k < 8; k++) {
        const y = W + 0.0 + k * 0.046, [, z, oz] = coatAt(rows, y);
        m.add(shift(box(0.008, 0.008, 0.005, BRASS), 0.017, y, oz + z + 0.004), trunk, { feature: opens, swell: stout, shine: 0.8 });
      }
  }
  // The belt, with its buckle.
  {
    const [x, z] = coatAt(rows, W - 0.01);
    m.add(
      loft([{ y: W - 0.036, x: x + 0.024, z: z + 0.026, sq: 0.94, p: of(SLOT.leather, 0.8) }, { y: W + 0.018, x: x + 0.016, z: z + 0.016, sq: 0.94, p: of(SLOT.leather, 0.8) }], seg, undefined, { low: true, high: true }),
      waist,
      { swell: stout, shine: 0.3 },
    );
    if (close) m.add(shift(box(0.024, 0.024, 0.006, BRASS), 0, W - 0.009, z + 0.026), waist, { swell: stout, shine: 1 });
  }
  // His seat, in his breeches, under whatever hangs over it.
  const seat: Ring[] = [{ y: H - 0.12, x: 0.09 * G, z: 0.085 * G, p: of(SLOT.breeches, 0.6) }, { y: H - 0.06, x: 0.148 * G, z: 0.122 * G, p: of(SLOT.breeches, 0.8) }, { y: H + 0.03, x: 0.156 * G, z: 0.126 * G, p: of(SLOT.breeches) }, { y: W - 0.02, x: 0.146 * G, z: 0.11 * G, p: of(SLOT.breeches) }, { y: W + 0.07, x: 0.09 * G, z: 0.07 * G, p: of(SLOT.breeches) }];
  m.add(
    loft(some ? seat : [seat[0], seat[2], seat[4]], pick(5, 8, 10)),
    (x, y) => [BONE.pelvis, x >= 0 ? BONE.thighL : BONE.thighR, y < H - 0.03 && Math.abs(x) > 0.02 ? 0.4 : 0, x >= 0 ? J.hipL : J.hipR],
    { swell: stout, fold: 1 },
  );

  // --- skirts: a coat's, parted in front, in pleats (to the knee and lined, on a gentleman); a doublet's short ones; a tunic's, closed all round
  const skirt = (feature: number, list: Array<[number, number, number]>, gap: number[], trim: Paint, lining = of(SLOT.coat, 0.3), vent: number[] = []) => {
    const n = pick(6, 10, 20), last = list.length - 1;
    const rings = list.map(([y, x, z], i) => ({ y, x: x * G, z: z * G, sq: 0.94, p: i === last - 1 && some ? trim : of(SLOT.coat, mix(0.98, 0.84, i / last)) }));
    const pleat = close ? (band: number, k: number) => (band === last - 1 ? null : of(SLOT.coat, (k % 2 ? 0.8 : 1.04) * mix(1, 0.9, band / last))) : undefined;
    // (A coat for riding is cut open behind as well: two halves, a little apart.)
    const s = vent.length
      ? join(drape(rings, n / 2, (i) => gap[i], (i) => Math.PI - vent[i], lining, pleat), drape(rings, n / 2, (i) => Math.PI + vent[i], (i) => Math.PI * 2 - gap[i], lining, pleat))
      : drape(rings, n, (i) => gap[i], (i) => Math.PI * 2 - gap[i], lining, pleat);
    if (close)
      for (let i = 0; i < s.pos.length; i += 3) {
        // (Every other fold lies deeper.)
        const a = Math.atan2(s.pos[i], s.pos[i + 2]), t = clamp((W - s.pos[i + 1]) / (W - list[last][0]));
        const k = 1 + 0.045 * t * Math.cos(a * (n / 2));
        s.pos[i] *= k;
        s.pos[i + 2] *= k;
      }
    // (Closed all round, it hangs between his knees.)
    m.add(s, hung(0.9, list[last][0], gap[last] ? 0.55 : 0.36), { feature, swell: stout, fold: 1 });
  };
  const hem = mix(K, H, 0.42);
  const long: Array<[number, number, number]> = [[W - 0.005, 0.156, 0.121], [W - 0.08, 0.182, 0.157], [mix(hem, W, 0.45), 0.223, 0.211], [hem + 0.035, 0.248, 0.236], [hem, 0.254, 0.242]];
  const short: Array<[number, number, number]> = [[W - 0.005, 0.156, 0.121], [W - 0.07, 0.186, 0.163], [H - 0.035, 0.224, 0.212]];
  skirt(FEATURE.coat, d === 0 ? [long[0], long[2], long[4]] : long, d === 0 ? [0.02, 0.1, 0.22] : [0.0, 0.04, 0.1, 0.19, 0.22], of(SLOT.team, 0.62));
  skirt(FEATURE.doublet, short, [0.0, 0.05, 0.12], of(SLOT.coat, 0.9));
  const knee: Array<[number, number, number]> = [[W - 0.005, 0.156, 0.121], [W - 0.08, 0.186, 0.158], [H - 0.09, 0.233, 0.202], [K + 0.13, 0.25, 0.23], [K + 0.02, 0.252, 0.238]];
  skirt(FEATURE.long, d === 0 ? [knee[0], knee[2], knee[4]] : knee, d === 0 ? [0.02, 0.14, 0.34] : [0.0, 0.05, 0.16, 0.28, 0.34], of(SLOT.coat, 0.62), of(SLOT.linen, 0.7), d === 0 ? [0, 0.01, 0.17] : [0, 0, 0.02, 0.12, 0.17]);
  const round: Array<[number, number, number]> = [[W - 0.005, 0.156, 0.121], [W - 0.08, 0.188, 0.16], [mix(K, H, 0.6), 0.24, 0.228], [mix(K, H, 0.43), 0.25, 0.242]];
  skirt(FEATURE.tunic, d === 0 ? [round[0], round[1], round[3]] : round, [0, 0, 0, 0], of(SLOT.team, 1.35));

  // --- legs
  for (const side of [1, -1]) {
    const thigh = side > 0 ? BONE.thighL : BONE.thighR, shin = side > 0 ? BONE.shinL : BONE.shinR, foot = side > 0 ? BONE.footL : BONE.footR;
    const hipJ = side > 0 ? J.hipL : J.hipR, kneeJ = side > 0 ? J.kneeL : J.kneeR, x0 = b.hipX * side;
    const on = (list: Array<[number, number, number, number, number, Paint]>) => list.map(([y, x, z, ox, oz, p]) => ({ y, x: x * L, z: z * L, ox: x0 + ox * side, oz, p }));
    const n = pick(4, 5, 10);
    // Baggy breeches, gathered at the knee.
    const br = (k: number) => of(SLOT.breeches, k);
    m.add(
      loft(
        on([
          [H + 0.03, 0.045, 0.055, 0.0, 0, br(1)],
          [H - 0.005, 0.085, 0.098, 0.004, 0, br(1)],
          ...(some ? [[mix(K, H, 0.72), 0.095, 0.112, 0.012, 0.002, br(1.04)] as [number, number, number, number, number, Paint]] : []),
          [mix(K, H, 0.42), 0.097, 0.114, 0.013, 0.004, br(1)],
          ...(some ? [[mix(K, H, 0.2), 0.086, 0.1, 0.01, 0.004, br(0.86)] as [number, number, number, number, number, Paint]] : []),
          [K + 0.035, 0.066, 0.073, 0.004, 0.002, br(0.62)],
          [K + 0.004, 0.061, 0.067, 0.002, 0.002, br(0.62)],
          [K - 0.035, 0.035, 0.04, 0, 0, br(0.62)],
        ]),
        n,
      ),
      (x, y) => (y > H - 0.07 ? [thigh, BONE.pelvis, 0.4 * ease((y - H + 0.07) / 0.09), hipJ] : upper(thigh, shin, kneeJ, K, 0.05)(x, y, 0)),
      { feature: without(FEATURE.slim), fold: 1, shade: inward },
    );
    // Or trousers cut close, for whoever climbs for his living: a long leg and nothing to catch on.
    m.add(
      loft(
        on([
          [H + 0.03, 0.045, 0.055, 0.0, 0, br(1)],
          [H - 0.01, 0.077, 0.092, 0.003, 0, br(1)],
          ...(some ? [[mix(K, H, 0.66), 0.079, 0.095, 0.006, 0.003, br(1.06)] as [number, number, number, number, number, Paint]] : []),
          [mix(K, H, 0.3), 0.067, 0.081, 0.004, 0.005, br(1)],
          ...(some ? [[K + 0.045, 0.061, 0.07, 0.002, 0.006, br(0.8)] as [number, number, number, number, number, Paint]] : []),
          ...(some ? [[K - 0.004, 0.061, 0.069, 0.001, 0.005, br(1.1)] as [number, number, number, number, number, Paint]] : []),
          [K - 0.075, 0.059, 0.065, 0, -0.004, br(0.74)],
        ]),
        n,
        undefined,
        { low: true },
      ),
      (x, y) => (y > H - 0.07 ? [thigh, BONE.pelvis, 0.4 * ease((y - H + 0.07) / 0.09), hipJ] : upper(thigh, shin, kneeJ, K, 0.05)(x, y, 0)),
      { feature: FEATURE.slim, fold: 1, shade: inward },
    );
    // Stockings, or what boots leave of them.
    const ho = (k: number) => of(SLOT.hose, k);
    m.add(
      loft(
        on([
          [K + 0.03, 0.034, 0.038, 0, 0, ho(0.9)],
          [K, 0.057, 0.062, 0, 0.002, ho(0.95)],
          ...(some ? [[mix(b.ankle, K, 0.86), 0.055, 0.06, 0, -0.002, ho(1)] as [number, number, number, number, number, Paint]] : []),
          [mix(b.ankle, K, 0.66), 0.06, 0.069, 0.002, -0.014, ho(1)],
          ...(some ? [[mix(b.ankle, K, 0.4), 0.05, 0.057, 0, -0.012, ho(0.94)] as [number, number, number, number, number, Paint]] : []),
          [b.ankle + 0.045, 0.039, 0.044, 0, -0.004, ho(0.8)],
          [b.ankle - 0.005, 0.038, 0.044, 0, -0.002, ho(0.8)],
        ]),
        n,
        undefined,
        { low: true, high: true },
      ),
      (x, y) => (y < b.ankle + 0.07 ? [shin, foot, 0.5 * ease((b.ankle + 0.07 - y) / 0.07), kneeJ] : lower(thigh, shin, kneeJ, K, 0.05)(x, y, 0)),
      { fold: 0.4, shade: inward },
    );
    if (close) {
      // A garter tied outside the knee.
      const garter = { feature: FEATURE.garter };
      m.add(loft(on([[K - 0.03, 0.062, 0.067, 0, 0, of(SLOT.team, 0.75)], [K - 0.052, 0.062, 0.067, 0, 0, of(SLOT.team, 0.75)]]), n, undefined, { low: true, high: true }), rigid(shin), garter);
      for (const q of [-1, 1]) m.add(ribbon([[x0 + 0.064 * side, K - 0.042, 0.004 * q], [x0 + 0.078 * side, K - 0.075, 0.026 * q], [x0 + 0.07 * side, K - 0.108, 0.03 * q]], [[0, 0.004, 0.009], [0, 0.006, 0.013], [0, 0.004, 0.012]], of(SLOT.team, 0.85)), rigid(shin), garter);
    }
    if (some) {
      // Or legs bound in strips of wool, from the ankle to under the knee, each turn over the end of the one below.
      const leg: Array<[number, number, number, number]> = [[b.ankle + 0.02, 0.043, 0.048, -0.003], [mix(b.ankle, K, 0.4), 0.05, 0.057, -0.012], [mix(b.ankle, K, 0.66), 0.06, 0.069, -0.014], [mix(b.ankle, K, 0.86), 0.055, 0.06, -0.002], [K, 0.057, 0.062, 0.002]];
      const turns = pick(0, 3, 7), list: Array<[number, number, number, number, number, Paint]> = [];
      for (let k = 0; k < turns; k++)
        for (const end of [0, 1]) {
          const y = mix(b.ankle + 0.025, K - 0.022, (k + end) / turns), [x, z, oz] = coatAt(leg, y);
          list.push([y - end * 0.001, x + (end ? 0.004 : 0.013), z + (end ? 0.004 : 0.013), 0, oz, of(SLOT.hose, k % 2 ? 0.74 : 1.06)]);
        }
      m.add(loft(on(list), n, undefined, { low: true, high: true }), (_x, y) => (y < b.ankle + 0.07 ? [shin, foot, 0.5 * ease((b.ankle + 0.07 - y) / 0.07), kneeJ] : [shin, shin, 0, -1]), { feature: FEATURE.bound, fold: 0.7, shade: inward });
    }
    // Boots to below the knee, their tops turned down.
    const bo = (k: number) => of(SLOT.leather, k);
    m.add(
      loft(
        on([
          [b.ankle - 0.02, 0.05, 0.058, 0, 0.002, bo(0.66)],
          ...(some ? [[mix(b.ankle, K, 0.35), 0.056, 0.064, 0, -0.01, bo(0.72)] as [number, number, number, number, number, Paint]] : []),
          [mix(b.ankle, K, 0.68), 0.071, 0.08, 0.002, -0.013, bo(0.76)],
          [mix(b.ankle, K, 0.9), 0.074, 0.083, 0.002, -0.006, bo(1.15)],
          [mix(b.ankle, K, 0.95), 0.094, 0.102, 0.003, -0.004, bo(1.2)],
          ...(close ? ([[mix(b.ankle, K, 0.76), 0.1, 0.108, 0.003, -0.008, bo(0.5)], [mix(b.ankle, K, 0.78), 0.076, 0.085, 0.002, -0.012, bo(0.5)]] as Array<[number, number, number, number, number, Paint]>) : []),
        ]),
        n,
        undefined,
        { low: true, high: true },
      ),
      (_x, y) => (y < b.ankle + 0.07 ? [shin, foot, 0.5 * ease((b.ankle + 0.07 - y) / 0.09), kneeJ] : [shin, shin, 0, -1]),
      { feature: FEATURE.boots, shine: 0.25, fold: 0.3, shade: inward },
    );
    // The shoe: swept from the heel forward to a blunt square toe, flat below, on a heel.
    const f = b.footSize;
    const shoe = lay(
      loft(
        (
          [
            [-0.088, 0.03, 0.03, 0.048],
            ...(some ? [[-0.066, 0.043, 0.046, 0.05]] : []),
            [-0.01, 0.045, 0.06, 0.055],
            ...(some ? [[0.05, 0.046, 0.043, 0.044], [0.115, 0.052, 0.034, 0.034]] : []),
            [0.168, 0.05, 0.029, 0.029],
            ...(some ? [[0.2, 0.036, 0.022, 0.023]] : []),
          ] as Array<[number, number, number, number]>
        ).map(([z, x, y, up]) => ({ y: z * f, x: x * f, z: y * f, oz: -up * f, sq: 0.85, p: SHOE })),
        pick(4, 6, 8),
      ),
    );
    for (let i = 1; i < shoe.pos.length; i += 3) if (shoe.pos[i] < 0.012 * f) shoe.pos[i] = 0.004 * f;
    m.add(shift(shoe, x0, 0, 0), rigid(foot), { shine: 0.3 });
    if (close) {
      m.add(shift(box(0.037 * f, 0.012 * f, 0.028 * f, SOLE), x0, 0.01, -0.052 * f), rigid(foot));
      // The rose on its tongue.
      m.add(shift(turn(box(0.022, 0.024, 0.006, of(SLOT.team, 0.7)), "x", -0.7), x0, 0.098 * f, 0.052 * f), rigid(foot), { feature: FEATURE.garter });
    }
  }

  // --- arms
  for (const side of [1, -1]) {
    const up = side > 0 ? BONE.upperArmL : BONE.upperArmR, low = side > 0 ? BONE.lowerArmL : BONE.lowerArmR, hand = side > 0 ? BONE.handL : BONE.handR, fingers = side > 0 ? BONE.fingersL : BONE.fingersR;
    const elbowJ = side > 0 ? J.elbowL : J.elbowR, x0 = b.shoulderX * side, h = b.handSize;
    const on = (list: Array<[number, number, number, Paint]>) => list.map(([y, x, z, p]) => ({ y, x: x * A, z: z * A, ox: x0, p }));
    const n = pick(4, 5, 10), sl = (k: number) => of(SLOT.sleeve, k);
    type Row = [number, number, number, Paint];
    // A full sleeve set into the shoulder under a wing of cloth.
    m.add(
      loft(
        on([
          [S + 0.056, 0.024, 0.026, of(SLOT.coat, 1)],
          [S + 0.04, 0.05, 0.054, of(SLOT.coat, 1.02)],
          [S + 0.005, 0.07, 0.077, of(SLOT.coat, 0.98)],
          ...(some ? ([[S - 0.034, 0.083, 0.09, of(SLOT.coat, 0.6)], [S - 0.05, 0.068, 0.075, sl(1)]] as Row[]) : []),
          [S - 0.12, 0.068, 0.074, sl(1.02)],
          ...(some ? ([[mix(elbow, S, 0.28), 0.06, 0.065, sl(0.96)]] as Row[]) : []),
          [elbow, 0.053, 0.057, sl(0.86)],
          [elbow - 0.036, 0.032, 0.035, sl(0.86)],
        ]),
        n,
      ),
      upper(up, low, elbowJ, elbow, 0.05),
      { fold: 1, shade: inward },
    );
    const fore = lower(up, low, elbowJ, elbow, 0.05);
    m.add(
      loft(
        on([
          [elbow + 0.034, 0.03, 0.033, sl(0.86)],
          [elbow, 0.053, 0.057, sl(0.92)],
          ...(some ? ([[elbow - 0.07, 0.054, 0.058, sl(1)]] as Row[]) : []),
          ...(some
            ? ([
                [wrist + 0.09, 0.046, 0.05, sl(0.94)],
                [wrist + 0.046, 0.043, 0.046, of(SLOT.linen, 0.9)],
                [wrist + 0.042, 0.058, 0.061, of(SLOT.linen)],
                [wrist - 0.004, 0.051, 0.054, of(SLOT.linen, 0.7)],
                [wrist + 0.006, 0.03, 0.034, of(SLOT.linen, 0.5)],
              ] as Row[])
            : ([[wrist + 0.042, 0.05, 0.054, of(SLOT.linen)], [wrist - 0.004, 0.05, 0.053, of(SLOT.linen)]] as Row[])),
        ]),
        n,
        undefined,
        { low: true },
      ),
      fore,
      { feature: FEATURE.sleeved, fold: 1, shade: inward },
    );
    // Or sleeves rolled above the elbow, and a bare forearm.
    const sk = (k: number) => of(SLOT.skin, k);
    m.add(
      loft(
        on([
          [elbow + 0.034, 0.03, 0.033, sl(0.9)],
          [elbow + 0.006, 0.057, 0.061, sl(1.05)],
          ...(some ? ([[elbow - 0.022, 0.066, 0.07, sl(1.05)]] as Row[]) : []),
          [elbow - 0.05, 0.057, 0.061, sl(0.6)],
          ...(some ? ([[elbow - 0.048, 0.045, 0.049, sk(0.86)], [mix(wrist, elbow, 0.58), 0.046, 0.051, sk(1)]] as Row[]) : []),
          [wrist + 0.05, 0.034, 0.039, sk(0.98)],
          [wrist - 0.004, 0.029, 0.036, sk(0.92)],
        ]),
        n,
        undefined,
        { low: true },
      ),
      fore,
      { feature: FEATURE.rolled, shine: 0.12, shade: inward },
    );
    // Or no sleeves at all, and a band of leather round the wrist.
    m.add(
      loft(
        on([
          [elbow + 0.034, 0.03, 0.033, sk(0.9)],
          ...(some ? ([[elbow + 0.002, 0.052, 0.056, sk(0.92)]] as Row[]) : []),
          [elbow - 0.055, 0.057, 0.063, sk(1)],
          ...(some ? ([[mix(wrist, elbow, 0.5), 0.048, 0.054, sk(1)], [wrist + 0.078, 0.038, 0.044, of(SLOT.leather, 0.9)], [wrist + 0.076, 0.043, 0.049, of(SLOT.leather, 1)], [wrist + 0.012, 0.038, 0.045, of(SLOT.leather, 0.6)], [wrist + 0.012, 0.03, 0.037, sk(0.92)]] as Row[]) : []),
          [wrist - 0.004, 0.03, 0.037, sk(0.92)],
        ]),
        n,
        undefined,
        { low: true, high: !some },
      ),
      fore,
      { feature: FEATURE.bare, shine: 0.12, shade: inward },
    );
    // The hand hangs with its palm to the thigh and its thumb forward; the fingers fold on the knuckles.
    const palm = wrist - 0.066 * h;
    if (!some) {
      // (From far off a hand is one small thing.)
      m.add(loft([{ y: wrist + 0.01, x: 0.024 * h, z: 0.03 * h, ox: x0, p: of(SLOT.skin) }, { y: wrist - 0.12 * h, x: 0.018 * h, z: 0.04 * h, ox: x0, p: of(SLOT.skin) }], 4), rigid(hand));
      continue;
    }
    const at = (list: Array<[number, number, number, number]>, p: Paint, k = close ? 8 : 4) => loft(list.map(([y, x, z, oz]) => ({ y, x: x * h, z: z * h, ox: x0, oz: oz * h, sq: 0.8, p })), k);
    m.add(at([[wrist + 0.014, 0.022, 0.026, 0], [wrist - 0.022 * h, 0.022, 0.036, 0.002], [palm - 0.004, 0.02, 0.041, 0.002]], sk(1)), (_x, y) => [hand, low, y > wrist - 0.01 ? 0.4 : 0, -1], { shine: 0.12, shade: inward });
    if (close) {
      for (let k = 0; k < 4; k++) {
        const z = (0.031 - k * 0.0205) * h, len = [0.066, 0.074, 0.07, 0.056][k] * h;
        m.add(
          loft([{ y: palm + 0.006, x: 0.0125 * h, z: 0.0105 * h, ox: x0, oz: z, p: sk(k % 2 ? 0.95 : 1.03) }, { y: palm - len * 0.5, x: 0.0125 * h, z: 0.0108 * h, ox: x0 - 0.003 * side, oz: z, p: sk(k % 2 ? 0.93 : 1.02) }, { y: palm - len, x: 0.008 * h, z: 0.008 * h, ox: x0 - 0.009 * side, oz: z, p: sk(0.9) }], 5),
          rigid(fingers),
          { shine: 0.12 },
        );
      }
    } else m.add(at([[palm + 0.004, 0.018, 0.04, 0.002], [palm - 0.068 * h, 0.012, 0.034, 0.001]], sk(0.96), 4), rigid(fingers), { shine: 0.12 });
    {
      const thumb = loft([{ y: 0.014 * h, x: 0.012 * h, z: 0.013 * h, p: sk(0.98) }, { y: -0.03 * h, x: 0.0115 * h, z: 0.0125 * h, p: sk(1.02) }, { y: -0.056 * h, x: 0.007 * h, z: 0.008 * h, p: sk(0.94) }], pick(4, 4, 6));
      m.add(shift(turn(turn(thumb, "x", -0.5), "z", -0.35 * side), x0 - 0.01 * h * side, wrist - 0.03 * h, 0.041 * h), rigid(hand), { shine: 0.12 });
    }
  }
  headAndHat(m, b, d);
  worn(m, b, d, rows, trunk, waist, hung, stout);
  hillWear(m, b, d);
  ropeWear(m, b, d, rows, trunk, hung, stout);
  return m;
}

/** His head, its hair and beard, and what he may wear on it. */
function headAndHat(m: Maker, b: Build, d: Detail) {
  const close = d === 2, some = d >= 1;
  const pick = (far: number, field: number, near: number) => (d === 0 ? far : d === 1 ? field : near);
  const k = b.headSize, y0 = b.head;
  const put = (s: Shape, bone: number, o: Made = {}) => m.add(shift(s, 0, y0, 0, k), rigid(bone), o);
  const sk = (r: number, g = r, bl = g): Paint => [r, g, bl, SLOT.skin];
  const hair = (v: number) => of(SLOT.hair, v);
  // The brow lies in the shadow of whatever he wears; cheeks and nose are ruddy with weather.
  const rows = SKULL.filter((_r, i) => some || i === 0 || i === 2 || i === 4 || i === 6 || i === 8);
  const seg = pick(6, 8, 14);
  put(
    loft(rows.map(([y, x, z, oz]) => ({ y, x, z, oz, sq: 0.93, p: y > 0.04 ? hair(1) : sk(1) })), seg, (band, t) => {
      const a = Math.abs(t), y = (rows[band][0] + rows[Math.min(rows.length - 1, band + 1)][0]) / 2;
      if (y > 0.066 || (a > 1.75 && y > -0.1) || (a > 1.45 && y > 0.0)) return hair(y > 0.066 ? 1 : 0.85);
      if (y > 0.0) return sk(0.78, 0.76, 0.76);
      if (y > -0.055 && a > 0.3 && a < 1.2) return sk(1.08, 0.94, 0.9);
      return y < -0.1 ? sk(0.84) : sk(1);
    }),
    BONE.head,
    { shine: 0.12, form: (_x, y) => -0.011 * ease((y0 - 0.03 - y) / 0.07) },
  );
  if (some) {
    const tip = 0.128;
    put(
      build([
        { a: [0, 0.03, faceZ(0, 0.03) - 0.002], b: [-0.02, -0.04, faceZ(0.02, -0.04) - 0.004], c: [0, -0.03, tip], p: sk(1.12, 0.93, 0.87) },
        { a: [0, 0.03, faceZ(0, 0.03) - 0.002], b: [0, -0.03, tip], c: [0.02, -0.04, faceZ(0.02, -0.04) - 0.004], p: sk(1.12, 0.93, 0.87) },
        { a: [-0.02, -0.04, faceZ(0.02, -0.04) - 0.004], b: [0.02, -0.04, faceZ(0.02, -0.04) - 0.004], c: [0, -0.03, tip], p: sk(0.55, 0.46, 0.44) },
      ]),
      BONE.head,
      { shine: 0.12 },
    );
    for (const s of [1, -1]) {
      // An eye in its hollow, a brow over it, an ear.
      const at = (x: number, y: number, out: number): V3 => [x * s, y, faceZ(x, y) + out];
      const two = (p: V3[], paint: Paint) => build(s > 0 ? [{ a: p[0], b: p[1], c: p[2], p: paint }, { a: p[0], b: p[2], c: p[3], p: paint }] : [{ a: p[0], b: p[2], c: p[1], p: paint }, { a: p[0], b: p[3], c: p[2], p: paint }]);
      put(two([at(0.016, 0.001, 0.0022), at(0.056, 0.003, 0.0026), at(0.054, 0.026, 0.0022), at(0.018, 0.024, 0.0022)], sk(0.5, 0.42, 0.4)), BONE.head);
      if (close) put(two([at(0.023, 0.008, 0.0044), at(0.048, 0.009, 0.005), at(0.047, 0.0195, 0.0046), at(0.024, 0.019, 0.0044)], WHITE), BONE.head, { shine: 0.4 });
      put(two([at(0.0305, 0.0075, 0.0066), at(0.0415, 0.0075, 0.0068), at(0.0415, 0.02, 0.0066), at(0.0305, 0.02, 0.0066)], EYE), BONE.head, { shine: 0.6 });
      put(two([at(0.012, 0.026, 0.005), at(0.058, 0.031, 0.004), at(0.06, 0.041, 0.003), at(0.012, 0.038, 0.007)], hair(0.7)), BONE.head);
      if (close) {
        const q = (x: number, y: number, z: number): V3 => [x * s, y, z];
        const a = q(0.083, 0.021, 0.012), b = q(0.083, -0.023, 0.01), c = q(0.107, 0.025, -0.017), e = q(0.099, -0.014, -0.014), f = q(0.08, 0.019, -0.026), g = q(0.08, -0.016, -0.022);
        const lug = sk(1.04, 0.84, 0.78), back = sk(0.86, 0.72, 0.68);
        const faces: Face[] = [{ a, b, c, p: lug }, { a: b, b: e, c, p: lug }, { a: c, b: e, c: f, p: back }, { a: e, b: g, c: f, p: back }, { a, b: c, c: f, p: lug }, { a: b, b: g, c: e, p: back }];
        // (Long hair hangs over it.)
        put(build(s > 0 ? faces : faces.map((v) => ({ a: v.a, b: v.c, c: v.b, p: v.p }))), BONE.head, { feature: without(FEATURE.hair), shine: 0.12 });
      }
    }
    // A mouth.
    if (close) {
      const f = (x: number, y: number): V3 => [x, y, faceZ(x, y) + 0.0032], low = f(0, -0.0735), top = f(0, -0.065);
      for (const s of [1, -1]) {
        const end = f(0.026 * s, -0.0705), up = f(0.018 * s, -0.064), faces: Face[] = [{ a: low, b: end, c: up, p: LIP }, { a: low, b: up, c: top, p: LIP }];
        put(build(s > 0 ? faces : faces.map((v) => ({ a: v.a, b: v.c, c: v.b, p: v.p }))), BONE.head);
      }
    }
  }
  if (!some) {
    // From far off: eyes and brows are two dark smudges on the flats of his face, a moustache a third.
    const smudge = (s: number, x0: number, x1: number, y0: number, y1: number, p: Paint, end0 = y0, end1 = y1) => {
      const [hx, hz, oz] = coatAt(SKULL, (y0 + y1) / 2), z = (x: number) => oz + hz * (1 - (0.54 * x) / hx) + 0.007;
      const a: V3 = [x0 * s, y0, z(x0)], b: V3 = [x1 * s, end0, z(x1)], c: V3 = [x1 * s, end1, z(x1)], e: V3 = [x0 * s, y1, z(x0)];
      return build(s > 0 ? [{ a, b, c, p }, { a, b: c, c: e, p }] : [{ a, b: c, c: b, p }, { a, b: e, c, p }]);
    };
    for (const s of [1, -1]) {
      put(smudge(s, 0.013, 0.059, 0.004, 0.035, sk(0.3, 0.23, 0.21)), BONE.head);
      put(smudge(s, 0, 0.062, -0.061, -0.043, hair(0.9), -0.049, -0.042), BONE.head, { feature: FEATURE.moustache });
    }
  }
  // A full beard, from ear to ear and down to the collar.
  {
    const n = pick(4, 6, 10), faces: Face[] = [], span = 1.62;
    const at = (i: number, j: number): V3 => {
      const a = -span + (2 * span * i) / n, u = Math.abs(a) / span, t = [0, 0.4, 0.75, 1][j];
      const top = mix(-0.066, 0.0, ease((u - 0.12) / 0.6)), low = mix(-0.19, -0.095, u ** 1.4);
      const y = mix(top, low, t);
      const [hx, hz, oz] = coatAt(SKULL, Math.max(y, -0.095));
      const swell = 0.006 + 0.012 * Math.sin(Math.PI * Math.min(1, t * 1.1)) - (t === 1 ? 0.022 * (1 - u) : 0);
      return [Math.sin(a) * (hx + swell) * (t === 1 ? 0.72 : 1), y, oz + Math.cos(a) * (hz + swell) * (t === 1 ? 0.86 : 1) + 0.012 * t];
    };
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < n; i++) {
        const p = hair((i % 2 ? 0.88 : 1.08) * [1.05, 0.95, 0.8][j]);
        faces.push({ a: at(i, j + 1), b: at(i + 1, j + 1), c: at(i, j), p }, { a: at(i + 1, j + 1), b: at(i + 1, j), c: at(i, j), p });
      }
    for (let i = 0; i < n; i++) faces.push({ a: at(i, 3), b: [0, -0.13, 0.03], c: at(i + 1, 3), p: hair(0.55) });
    put(build(faces), BONE.head, { feature: FEATURE.beard, fold: 0.6 });
  }
  if (some) {
    // A moustache, its ends turned up.
    for (const s of [1, -1]) {
      const z = (x: number, y: number) => faceZ(x, y) + 0.006;
      const wing = ribbon(
        [[0, -0.049, z(0, -0.049) + 0.004], [0.024 * s, -0.054, z(0.024, -0.054) + 0.003], [0.048 * s, -0.052, z(0.048, -0.052) + 0.003], [0.064 * s, -0.037, z(0.064, -0.037) + 0.006]],
        [[0, 0.011 * s, 0.002], [0, 0.0105 * s, 0.002], [0, 0.0075 * s, 0], [0, 0.002 * s, 0]],
        hair(0.92),
      );
      put(wing, BONE.head, { feature: FEATURE.moustache });
    }
    // A tuft under the lip goes with it.
    put(ribbon([[0, -0.082, faceZ(0, -0.082) + 0.006], [0, -0.108, faceZ(0, -0.108) + 0.012], [0, -0.142, 0.092]], [[-0.013, 0, 0], [-0.017, 0, 0], [-0.002, 0, 0]], hair(0.95)), BONE.head, { feature: FEATURE.moustache });
  }
  // Hair worn to the shoulders.
  put(
    drape(
      [
        { y: 0.05, x: 0.092, z: 0.107, oz: -0.004, p: hair(1) },
        { y: -0.045, x: 0.101, z: 0.113, oz: -0.006, p: hair(0.92) },
        { y: -0.12, x: 0.102, z: 0.108, oz: -0.014, p: hair(0.8) },
        { y: -0.195, x: 0.086, z: 0.092, oz: -0.022, p: hair(0.8) },
      ],
      pick(3, 6, 12),
      (i) => 1.28 + i * 0.07,
      (i) => Math.PI * 2 - 1.28 - i * 0.07,
      hair(0.4),
      close ? (_band, q) => hair(q % 2 ? 0.8 : 1.06) : undefined,
    ),
    BONE.head,
    { feature: FEATURE.hair, fold: 0.6 },
  );
  // And over the crown, in locks, down to an uneven edge on the brow (thin enough to go under any hat).
  {
    const n = pick(6, 10, 18), faces: Face[] = [], top: V3 = [0.004, 0.141, -0.012];
    const edge = (k: number): V3 => {
      const a = (k / n) * Math.PI * 2, c = Math.cos(a), up = ease((c + 0.25) / 0.7);
      return [Math.sin(a) * 0.0915, 0.03 + 0.034 * up + (some && k % 2 ? 0.015 : 0), c * 0.1055 - 0.002];
    };
    const high = (k: number): V3 => {
      const a = ((k + 0.5) / n) * Math.PI * 2, r = some && k % 2 ? 1.05 : 0.97;
      return [Math.sin(a) * 0.081 * r, 0.104 + (some && k % 2 ? 0.006 : 0), Math.cos(a) * 0.096 * r - 0.005];
    };
    for (let k = 0; k < n; k++) {
      const p = hair(k % 2 ? 0.78 : 1.08), a = edge(k), b = edge(k + 1), c = high(k), e = high(k + 1);
      faces.push({ a, b, c, p }, { a: b, b: e, c, p: hair(k % 2 ? 0.92 : 0.84) }, { a: c, b: e, c: top, p });
    }
    put(build(faces), BONE.head, { feature: FEATURE.hair, fold: 0.7 });
  }
  // A bandage round the brow, with a stain, its ends hanging behind.
  if (some) {
    put(
      loft([{ y: 0.03, x: 0.0935, z: 0.108, oz: 0.001, p: of(SLOT.linen, 0.9) }, { y: 0.055, x: 0.096, z: 0.111, oz: -0.001, p: of(SLOT.linen, 1) }, { y: 0.08, x: 0.09, z: 0.106, oz: -0.003, p: of(SLOT.linen, 1) }], pick(6, 8, 14), (_band, t) => (t > 0.35 && t < 0.95 ? [0.5, 0.13, 0.09, SLOT.linen] : null), { low: true, high: true }),
      BONE.head,
      { feature: FEATURE.bandage },
    );
    for (const q of [0, 1]) put(ribbon([[0.02 * q, 0.05, -0.112], [0.03 * q + 0.004, -0.02, -0.13], [0.05 * q, -0.08 - 0.02 * q, -0.125]], [[0.011, 0, 0], [0.013, 0, 0], [0.009, 0, 0]], of(SLOT.linen, 0.85)), BONE.head, { feature: FEATURE.bandage });
  }
  // A cap of white linen, tied under the chin of a gunner's wife (who is as good a gunner).
  {
    const cap = loft([{ y: 0.046, x: 0.1, z: 0.113, p: of(SLOT.linen, 0.94) }, ...(some ? [{ y: 0.092, x: 0.09, z: 0.103, p: of(SLOT.linen) }] : []), { y: 0.128, x: 0.05, z: 0.06, oz: -0.006, p: of(SLOT.linen, 1.04) }], pick(5, 8, 12), undefined, { low: true });
    const sides = some ? [drape([{ y: 0.05, x: 0.101, z: 0.114, p: of(SLOT.linen, 0.97) }, { y: -0.03, x: 0.104, z: 0.114, oz: -0.004, p: of(SLOT.linen, 0.9) }, { y: -0.1, x: 0.088, z: 0.094, oz: -0.01, p: of(SLOT.linen, 0.8) }], pick(0, 6, 10), (i) => 1.12 + 0.1 * i, (i) => Math.PI * 2 - 1.12 - 0.1 * i, of(SLOT.linen, 0.5))] : [];
    put(join(cap, ...sides), BONE.head, { feature: FEATURE.coif, fold: 0.5 });
  }
  // Plaits: two before the shoulders, or one down the back. (They hang from the head and lie on the chest.)
  {
    const S = b.shoulder, R = b.ribs, N = b.neck, H = b.head;
    const down: Tie = (_x, y) => [BONE.head, BONE.chest, ease((H - 0.05 - y) / (H - 0.05 - S)), J.neck];
    const plait = (way: V3[], thick: number) => {
      const n = pick(2, 5, 11), rings: Ring[] = [];
      for (let k = 0; k <= n; k++) {
        const t = (k / n) * (way.length - 1), i = Math.min(way.length - 2, Math.floor(t)), f = t - i, a = way[i], c = way[i + 1];
        const r = thick * (k === n ? 0.45 : 1 - 0.25 * (k / n)) * (some && k % 2 ? 0.76 : 1.1);
        rings.push({ y: mix(a[1], c[1], f), x: r, z: r, ox: mix(a[0], c[0], f), oz: mix(a[2], c[2], f), p: k === n - 1 && some ? of(SLOT.leather, 0.8) : hair(k % 2 ? 0.76 : 1.06) });
      }
      return loft(rings, pick(3, 4, 6), undefined, { low: true, high: !some });
    };
    for (const s of [1, -1]) m.add(plait([[0.098 * s, H - 0.03, -0.05], [0.12 * s, H - 0.14, -0.02], [0.126 * s, N + 0.012, 0.09], [0.112 * s, S + 0.02, 0.178], [0.1 * s, S - 0.09, 0.204], [0.098 * s, R + 0.02, 0.204]], 0.027), down, { feature: FEATURE.plaits, fold: 0.5 });
    m.add(plait([[0, H - 0.05, -0.102], [0, N + 0.05, -0.136], [0.012, S - 0.03, -0.168], [-0.006, R, -0.176], [0.004, R - 0.13, -0.166]], 0.031), down, { feature: FEATURE.tail, fold: 0.5 });
  }
  // On his head (made with their foot 5 cm over its middle).
  const top = (s: Shape, o: Made) => put(shift(s, 0, 0.05, 0), BONE.hat, o);
  top(morion(d), { feature: FEATURE.morion, shine: 1 });
  top(potHelmet(d), { feature: FEATURE.pot, shine: 0.9 });
  top(ironCap(d), { feature: FEATURE.iron, shine: 0.9 });
  top(feltHat(d), { feature: FEATURE.hat, fold: 0.4 });
  top(softCap(d), { feature: FEATURE.cap, fold: 0.6 });
  top(join(plume(0.07, 0.015, -0.045, 0.24, 0.05, 1.12, pick(2, 4, 8)), ...(close ? [plume(0.082, 0.015, -0.02, 0.18, 0.08, 0.8, 7)] : [])), { feature: FEATURE.plume, fold: 0.5 });
}

/** What hangs on him: collars, belts, a sash, an apron, plate, a sword, a bag. */
function worn(
  m: Maker,
  b: Build,
  d: Detail,
  rows: Array<[number, number, number, number]>,
  trunk: Tie,
  waist: Tie,
  hung: (full: number, hem: number, mid?: number) => Tie,
  stout: (x: number, y: number, z: number) => number,
) {
  const close = d === 2, some = d >= 1;
  const pick = (far: number, field: number, near: number) => (d === 0 ? far : d === 1 ? field : near);
  const W = b.waist, R = b.ribs, S = b.shoulder, N = b.neck, H = b.hip, K = b.knee, G = b.girth;
  // A falling collar of linen, open at the throat, lying on his shoulders.
  {
    const collar = drape(
      [{ y: N - 0.05, x: 0.188 * G, z: 0.136 * G, oz: -0.008, p: of(SLOT.linen) }, { y: N + 0.016, x: 0.138 * G, z: 0.108 * G, oz: -0.008, p: of(SLOT.linen) }, { y: N + 0.062, x: 0.07, z: 0.073, oz: -0.002, p: of(SLOT.linen) }],
      pick(6, 8, 14),
      (i) => [0.34, 0.2, 0.1][i],
      (i) => Math.PI * 2 - [0.34, 0.2, 0.1][i],
      of(SLOT.linen, 0.5),
    );
    for (let i = 0; i < collar.pos.length; i += 3) if (collar.pos[i + 1] < N) collar.pos[i + 1] += 0.04 * (collar.pos[i] / (0.188 * G)) ** 2;
    m.add(collar, rigid(BONE.chest), { feature: FEATURE.collar });
  }
  // A ruff: a starched wheel in figures of eight.
  {
    const n = pick(8, 14, 32), faces: Face[] = [];
    const y = N + 0.032, wave = some ? 0.017 : 0;
    const at = (i: number, r: number, up: number): V3 => {
      const a = (i / n) * Math.PI * 2, s = i % 2 ? 1 : -1;
      return [Math.sin(a) * r, y + up + s * wave * ((r - 0.06) / 0.09) + 0.012 * (1 - Math.cos(a)), Math.cos(a) * r * 1.02 - 0.002];
    };
    for (let i = 0; i < n; i++) {
      const p = of(SLOT.linen, some && i % 2 ? 0.8 : 1.06), q = of(SLOT.linen, 0.55), r0 = 0.064, r1 = 0.152;
      faces.push({ a: at(i, r0, 0.016), b: at(i, r1, 0.01), c: at(i + 1, r0, 0.016), p }, { a: at(i + 1, r0, 0.016), b: at(i, r1, 0.01), c: at(i + 1, r1, 0.01), p });
      faces.push({ a: at(i, r1, 0.01), b: at(i, r1, -0.014), c: at(i + 1, r1, 0.01), p: of(SLOT.linen, some && i % 2 ? 0.95 : 0.7) }, { a: at(i + 1, r1, 0.01), b: at(i, r1, -0.014), c: at(i + 1, r1, -0.014), p: of(SLOT.linen, some && i % 2 ? 0.95 : 0.7) });
      faces.push({ a: at(i, r0, -0.02), b: at(i + 1, r0, -0.02), c: at(i, r1, -0.014), p: q }, { a: at(i + 1, r0, -0.02), b: at(i + 1, r1, -0.014), c: at(i, r1, -0.014), p: q });
    }
    m.add(build(faces), rigid(BONE.chest), { feature: FEATURE.ruff });
  }
  /** A band round the trunk from one shoulder to the other hip: `side` 1 over his left shoulder. */
  const across = (side: number, half: number, off: number, p: Paint, n: number, mid = R - 0.03, rise = 0.185): Shape => {
    const pts: V3[] = [], w: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, y = mid + rise * Math.sin(a) * side;
      const edge = (h: number): V3 => {
        const [x, z, oz] = coatAt(rows, y + h);
        return [Math.sin(a) * (x + off), y + h, oz + Math.cos(a) * (z + off)];
      };
      const lo = edge(-half), hi = edge(half);
      pts.push([(lo[0] + hi[0]) / 2, y, (lo[2] + hi[2]) / 2]);
      w.push([(lo[0] - hi[0]) / 2, -half, (lo[2] - hi[2]) / 2]);
    }
    return ribbon(pts, w, p, false);
  };
  // A leather strap from his right shoulder to his left hip.
  if (some) m.add(across(-1, 0.022, 0.011, of(SLOT.leather, 0.62), pick(6, 8, 16)), trunk, { feature: FEATURE.strap, swell: stout, shine: 0.25 });
  // A broad sash of his side's colour over the other shoulder, knotted at the hip.
  m.add(across(1, pick(0.05, 0.048, 0.046), 0.044, of(SLOT.team, 1.1), pick(6, 10, 18)), trunk, { feature: FEATURE.sash, swell: stout, fold: 0.7 });
  if (some)
    for (const q of [0, 1])
      m.add(
        ribbon([[-0.176 * G - 0.012, W + 0.03, 0.05], [-0.2 * G - 0.012, W - 0.09, 0.062 - 0.05 * q], [-0.222 * G - 0.012, W - 0.22 - 0.05 * q, 0.07 - 0.08 * q]], [[0.01, 0, 0.022], [0.012, 0, 0.034], [0.01, 0, 0.04]], of(SLOT.team, q ? 0.82 : 1.05)),
        hung(0.4, H - 0.1),
        { feature: FEATURE.sash, fold: 0.7 },
      );
  // A musketeer's bandolier: a strap over his left shoulder with his charges in little wooden bottles.
  if (some) {
    m.add(across(1, 0.02, 0.012, of(SLOT.leather, 0.8), pick(6, 8, 16)), trunk, { feature: FEATURE.flasks, swell: stout, shine: 0.25 });
    const n = close ? 7 : 3;
    for (let i = 0; i < n; i++) {
      const a = mix(0.95, -1.15, i / (n - 1)), y = R - 0.03 + 0.185 * Math.sin(a) - 0.045, [x, z, oz] = coatAt(rows, y);
      m.add(shift(loft([{ y: -0.032, x: 0.013, z: 0.013, p: OAK }, { y: 0.018, x: 0.013, z: 0.013, p: WALNUT }, { y: 0.034, x: 0.007, z: 0.007, p: WALNUT }], close ? 6 : 4), Math.sin(a) * (x + 0.028), y, oz + Math.cos(a) * (z + 0.028)), trunk, { feature: FEATURE.flasks, swell: stout, shine: 0.3 });
    }
  }
  // An apron from the chest to the knee.
  {
    const over = (y: number) => coatAt(rows, y).map((v) => v + (some ? 0.023 : 0.034));
    const bib = (y: number, half: number): [number, number, number, number] => [y, half, over(y)[0] / G, over(y)[1] / G];
    const list = [bib(R + 0.08, 0.5), bib(R - 0.02, 0.62), bib(W + 0.11, 0.74), bib(W + 0.05, 0.85), [W - 0.08, 1.0, 0.204, 0.186], [mix(K, H, 0.56), 0.92, 0.244, 0.25], [K + 0.03, 0.9, 0.246, 0.254]] as Array<[number, number, number, number]>;
    const rings = (some ? list : [list[0], list[4], list[6]]).map(([y, , x, z]) => ({ y, x: x * G, z: z * G, oz: 0.01, p: of(SLOT.leather, y < H ? 0.92 : 1.05) })), half = (some ? list : [list[0], list[4], list[6]]).map((r) => r[1]);
    // (Over whatever skirts he has.)
    const below = hung(0.82, K + 0.03, 0.4);
    m.add(drape(rings, pick(2, 4, 8), (i) => -half[i], (i) => half[i], of(SLOT.leather, 0.5)), (x, y, z) => (y > W ? trunk(x, y, z) : below(x, y, z)), { feature: FEATURE.apron, swell: stout, fold: 0.6, shine: 0.15 });
  }
  // A breastplate with its ridge, a rim of dark steel, and plates over the thighs.
  {
    const seg = pick(6, 10, 16), out = 0.016;
    const at = (y: number, more = 0) => coatAt(rows, y).map((v, i) => (i < 2 ? v + out + more : v + 0.006)) as [number, number, number];
    const ys = some ? [W + 0.002, W + 0.07, R - 0.02, R + 0.08, S - 0.03, S + 0.022] : [W, R, S + 0.01];
    m.add(
      loft(ys.map((y, i) => { const [x, z, oz] = at(y); return { y, x: x * (i === ys.length - 1 ? 0.9 : 1), z, oz: oz + 0.004, sq: 0.9, p: some && (i === 0 || i === ys.length - 2) ? DARK_STEEL : STEEL }; }), seg, (band, t) => (band > 0 && band < ys.length - 2 && Math.abs(t) < 0.32 ? BRIGHT_STEEL : null), { low: true, high: true }),
      trunk,
      { feature: FEATURE.breast, swell: stout, shine: 1 },
    );
    if (some)
      for (const s of [1, -1]) {
        const rings = [[W - 0.02, 0.178, 0.148], [W - 0.1, 0.214, 0.194], [W - 0.18, 0.243, 0.227]].map(([y, x, z], i) => ({ y, x: x * G, z: z * G, p: i === 1 ? STEEL : DARK_STEEL }));
        m.add(drape(rings, 3, (i) => (s > 0 ? 0.12 + i * 0.03 : -1.05), (i) => (s > 0 ? 1.05 : -0.12 - i * 0.03), DARK_STEEL), hung(0.75, W - 0.2), { feature: FEATURE.breast, swell: stout, shine: 1 });
      }
  }
  // A plain sword at his left hip.
  if (some) {
    const hilt: V3 = [0.2 * G, W - 0.03, 0.05], tip: V3 = [0.29 * G, W - 0.61, -0.3], n = pick(3, 4, 6);
    const l = Math.hypot(tip[0] - hilt[0], tip[1] - hilt[1], tip[2] - hilt[2]);
    const along = (s: Shape): Shape => {
      // (Made hanging straight down from the hilt, then slanted back and out.)
      const a = turn(turn(s, "x", Math.asin(clamp(-(tip[2] - hilt[2]) / l))), "z", Math.atan2(tip[0] - hilt[0], hilt[1] - tip[1]));
      return shift(a, hilt[0], hilt[1], hilt[2]);
    };
    // (It hangs against his thigh and goes where that goes.)
    const tie: Tie = (_x, y) => [BONE.skirt, BONE.thighL, 0.2 + 0.4 * ease((W - 0.05 - y) / 0.2), J.hipL];
    const o = { feature: FEATURE.sword, shine: 0.4 };
    m.add(along(loft([{ y: 0, x: 0.016, z: 0.024, p: DARK_LEATHER }, { y: -l + 0.05, x: 0.011, z: 0.017, p: BRASS }, { y: -l, x: 0.004, z: 0.006, p: BRASS }], n)), tie, o);
    m.add(along(loft([{ y: 0.012, x: 0.011, z: 0.011, p: WALNUT }, { y: 0.1, x: 0.012, z: 0.012, p: BRASS }, { y: 0.105, x: 0.02, z: 0.02, p: BRASS }, { y: 0.135, x: 0.01, z: 0.01, p: BRASS }], n)), tie, { feature: FEATURE.sword, shine: 0.8 });
    m.add(along(shift(box(0.008, 0.008, 0.075, STEEL), 0, 0.008, 0)), tie, { feature: FEATURE.sword, shine: 1 });
  }
  // A mason's chisel, in his left fist while he works.
  if (some) {
    const wrist = S - b.upperArm - b.foreArm, h = b.handSize;
    m.add(shift(lay(loft([{ y: -0.13, x: 0.013, z: 0.006, p: BRIGHT_STEEL }, { y: -0.07, x: 0.011, z: 0.011, p: DARK_STEEL }, { y: 0.09, x: 0.011, z: 0.011, p: DARK_STEEL }], 4)), b.shoulderX - 0.034 * h, wrist - 0.052 * h, 0), rigid(BONE.handL), { feature: FEATURE.chisel, shine: 0.8 });
  }
  // His bag on his back, on a cord.
  if (some)
    m.add(
      shift(loft([{ y: -0.13, x: 0.07, z: 0.045, p: CANVAS }, { y: -0.08, x: 0.105, z: 0.075, p: CANVAS }, { y: 0.03, x: 0.1, z: 0.068, p: CANVAS }, { y: 0.09, x: 0.05, z: 0.035, p: DARK_LEATHER }, { y: 0.105, x: 0.058, z: 0.04, p: CANVAS }, { y: 0.125, x: 0.045, z: 0.03, p: CANVAS }], pick(4, 6, 10)), -0.035, R - 0.06, -0.196 * G),
      (x, y, z) => trunk(x, y, z),
      { feature: FEATURE.roll, fold: 1 },
    );
}

/** What the hill people wear besides: fur over their shoulders, and a round shield on their backs. */
function hillWear(m: Maker, b: Build, d: Detail) {
  const close = d === 2, some = d >= 1;
  const pick = (far: number, field: number, near: number) => (d === 0 ? far : d === 1 ? field : near);
  const R = b.ribs, S = b.shoulder, N = b.neck, G = b.girth;
  // A mantle of fur, open at the throat (there is a beard to come through), its hem in tufts. It goes up with the arms.
  {
    const n = pick(7, 14, 26);
    const all: Array<[number, number, number, number, number]> = [[N + 0.066, 0.092, 0.094, 0.62, 1.16], [N + 0.046, 0.19, 0.15, 0.66, 1.08], [S + 0.096, 0.285, 0.174, 0.74, 1], [S - 0.008, 0.354, 0.19, 0.84, 0.86], [S - 0.1, 0.352, 0.198, 0.94, 0.7]];
    const rings = some ? all : [all[0], all[2], all[4]], last = rings.length - 1;
    const at = (i: number, k: number): V3 => {
      const [y, x, z, gap] = rings[i], a = gap + ((Math.PI * 2 - gap * 2) * k) / n, tuft = some && i > 0 ? (k % 2 ? 1 : -1) * (i === last ? 1 : 0.4) : 0;
      return [Math.sin(a) * x * G * (1 + 0.035 * tuft), y - (i === last ? 0.032 : 0.012) * (i === last ? 1 + tuft : tuft), Math.cos(a) * z * G * (1 + 0.05 * tuft) - 0.012];
    };
    const faces: Face[] = [];
    for (let i = 0; i < last; i++)
      for (let k = 0; k < n; k++) {
        const p = of(SLOT.felt, rings[i][4] * (some ? (k % 2 ? 0.76 : 1.16) : 1)), a = at(i, k), e = at(i, k + 1), c = at(i + 1, k), f = at(i + 1, k + 1);
        faces.push({ a, b: c, c: e, p }, { a: e, b: c, c: f, p });
      }
    const over = build(faces), under = some ? [build(faces.map((f) => ({ a: f.a, b: f.c, c: f.b, p: of(SLOT.felt, 0.36) })))] : [];
    m.add(join(over, ...under), (x, y) => [BONE.chest, x >= 0 ? BONE.upperArmL : BONE.upperArmR, 0.78 * ease((Math.abs(x) / G - 0.17) / 0.13) * ease((S + 0.1 - y) / 0.1), x >= 0 ? J.shoulderL : J.shoulderR], { feature: FEATURE.fur, fold: 1.5 });
    // A bronze pin holds it.
    if (close) m.add(shift(box(0.02, 0.02, 0.01, BRONZE), -0.222 * G, S - 0.0, 0.142 * G), rigid(BONE.chest), { feature: FEATURE.fur, shine: 1 });
  }
  // A round shield slung on his back, quartered in his side's colour, an iron rim and boss. (Narrower than it is high: it is drawn out with the man, who is broader than he is built.)
  {
    const n = pick(8, 12, 20), high = 0.385, wide = high / 1.29, y0 = R - 0.035;
    const rings: Array<[number, number]> = close ? [[0, 0.088], [0.12, 0.074], [0.2, 0.042], [0.88, 0.014], [1, 0]] : some ? [[0, 0.08], [0.2, 0.04], [0.88, 0.014], [1, 0]] : [[0, 0.05], [1, 0]];
    const at = (q: number, out: number, k: number): V3 => {
      const a = (k / n) * Math.PI * 2, y = Math.cos(a) * high * q;
      return [Math.sin(a) * wide * q, y0 + y, -(0.206 + out + 0.05 * y) * G];
    };
    const faces: Face[] = [];
    for (let i = 0; i < rings.length - 1; i++)
      for (let k = 0; k < n; k++) {
        const turn = (k + 0.5) / n, first = Math.floor(turn * 4) % 2 === 0;
        const p = some && i === rings.length - 2 ? IRON : some && i < rings.length - 3 ? STEEL : of(first ? SLOT.team : SLOT.linen, first ? 1 : 0.72);
        const [q0, o0] = rings[i], [q1, o1] = rings[i + 1], a = at(q0, o0, k), e = at(q0, o0, k + 1), c = at(q1, o1, k), f = at(q1, o1, k + 1);
        faces.push({ a, b: c, c: e, p }, { a: e, b: c, c: f, p });
      }
    for (let k = 0; k < n; k++) faces.push({ a: at(0, -0.012, k), b: at(1, -0.012, k + 1), c: at(1, -0.012, k), p: OAK });
    m.add(build(faces), rigid(BONE.chest), { feature: FEATURE.shield, shine: 0.2 });
  }
}

/**
 * What the riggers and poachers wear: hoods with a point to them, knitted caps, a cloth tied over the hair; a short jerkin laced
 * with cord and cut in dags; and rope, which is how one knows them: a hank of it over the left shoulder and across the chest, as
 * thick as an arm, and with some a great coil more on the back.
 */
function ropeWear(m: Maker, b: Build, d: Detail, rows: Array<[number, number, number, number]>, trunk: Tie, hung: (full: number, hem: number, mid?: number) => Tie, stout: (x: number, y: number, z: number) => number) {
  const close = d === 2, some = d >= 1;
  const pick = (far: number, field: number, near: number) => (d === 0 ? far : d === 1 ? field : near);
  const W = b.waist, R = b.ribs, S = b.shoulder, N = b.neck, H = b.hip, G = b.girth, k = b.headSize, y0 = b.head;
  const head = (s: Shape, bone: number, o: Made = {}) => m.add(shift(s, 0, y0, 0, k), rigid(bone), o);
  /** The front (or the back) of his chest at (x, y), `off` in front of it. */
  const chestAt = (x: number, y: number, off: number, back = false): V3 => {
    const [sx, sz, oz] = coatAt(rows, y), z = sz * Math.sqrt(Math.max(0.05, 1 - (x / sx) ** 2)) + off;
    return [x, y, back ? oz - z : oz + z];
  };
  const fe = (v: number) => of(SLOT.felt, v);

  // --- the rope
  /** Which way a hank goes round him: over the left shoulder by the neck, down across the chest, loose round the right hip, and up his back. */
  const round: Array<readonly [V3, V3]> = [
    [[0.14 * G, N + 0.024, -0.01], [0.25, 1, 0]],
    [[0.139 * G, N - 0.006, 0.086 * G], [0.3, 0.9, 0.55]],
    [[0.12 * G, S - 0.028, 0.152 * G], [0.25, 0.4, 1]],
    [[0.06 * G, R + 0.052, 0.186 * G], [0.1, 0.12, 1]],
    [[-0.042 * G, R - 0.044, 0.197 * G], [-0.1, 0.05, 1]],
    [[-0.146 * G, W + 0.02, 0.168 * G], [-0.55, 0, 0.85]],
    [[-0.226 * G, W - 0.088, 0.028], [-1, -0.1, 0.08]],
    [[-0.165 * G, W + 0.02, -0.142 * G], [-0.6, 0, -0.8]],
    [[-0.055 * G, R - 0.022, -0.176 * G], [-0.1, 0.05, -1]],
    [[0.056 * G, R + 0.088, -0.178 * G], [0.1, 0.12, -1]],
    [[0.116 * G, S - 0.022, -0.16 * G], [0.25, 0.4, -1]],
    [[0.139 * G, N - 0.006, -0.102 * G], [0.3, 0.9, -0.55]],
  ];
  /** The strands of it, side by side: each a little nearer or farther out than the next, never quite straight, and heaped on one another where they begin (on the shoulder). */
  const strands = (way: ReadonlyArray<readonly [V3, V3]>, n: number, steps: number, gap: number, thick: number, seed: number, heaped = 0): Shape => {
    const line = bend(way, steps, true), out: Shape[] = [], sides = pick(3, 4, 5);
    for (let i = 0; i < n; i++) {
      const u = i - (n - 1) / 2;
      const turns = line.map(([at, up], q): Bight => {
        const a = line[(q + steps - 1) % steps][0], c = line[(q + 1) % steps][0], t: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = (Math.hypot(...t) || 1) * (Math.hypot(...up) || 1), ul = Math.hypot(...up) || 1;
        const x: V3 = [(t[1] * up[2] - t[2] * up[1]) / l, (t[2] * up[0] - t[0] * up[2]) / l, (t[0] * up[1] - t[1] * up[0]) / l];
        const w = (q / steps) * Math.PI * 2, heap = heaped * Math.max(0, Math.cos(w)) ** 2;
        const side = u * gap * (1 - 0.5 * heap) + (some ? 0.008 * Math.sin(w * 3 + i * 2.1 + seed) : 0), lift = some ? 0.01 * ((i * 2 + seed) % 3) + 0.005 * Math.sin(w * 2 + i * 1.7) + heap * 0.013 * ((i + seed) % 2) : 0;
        return { at: [at[0] + x[0] * side + (up[0] / ul) * lift, at[1] + x[1] * side + (up[1] / ul) * lift, at[2] + x[2] * side + (up[2] / ul) * lift], out: up, wide: thick * (n === 1 ? 3.1 : 1), thick: thick * (n === 1 ? 1.35 : 1) };
      });
      // (Its lay, in two shades; and what is turned to his coat or to the next strand is in the dark.)
      const lit = (side: number) => (Math.sin(((side + 1) / sides) * Math.PI * 2) > -0.2 ? 1 : 0.55);
      out.push(sweep(turns, sides, (q, side) => shaded(n === 1 || (q + side + i) % 2 ? HEMP : HEMP_LAY, lit(side) * (0.9 + 0.14 * ((i * 3 + seed) % 2))), true));
    }
    return join(...out);
  };
  m.add(strands(round, pick(1, 3, 4), pick(9, 14, 24), pick(0, 0.05, 0.041), pick(0.027, 0.026, 0.022), 0, 1), trunk, { feature: FEATURE.coil, swell: stout, fold: 0.5 });
  if (some) {
    // It is whipped round with its own end, low on the chest, so that it stays a hank.
    const at = bend(round, 72, true), lash: Bight[] = [];
    for (let q = 0; q < (close ? 5 : 2); q++) {
      const [p, out] = at[27 + q * (close ? 1 : 4)];
      lash.push({ at: [p[0], p[1], p[2]], out, wide: 0.096, thick: 0.037 + (q % 2 ? 0.004 : 0) });
    }
    m.add(sweep(lash, pick(4, 6, 7), (q) => (q % 2 ? HEMP_LAY : HEMP_DARK)), trunk, { feature: FEATURE.coil, swell: stout, fold: 0.5 });
  }
  // A great coil of it on his back, hung from the same shoulder.
  {
    const ring: Array<readonly [V3, V3]> = Array.from({ length: 8 }, (_v, q) => {
      const a = (q / 8) * Math.PI * 2, x = Math.sin(a) * 0.185, y = Math.cos(a) * 0.235;
      return [[x * G - 0.015, R - 0.045 + y, -(0.212 + 0.02 * Math.cos(a)) * G], [0.25 * Math.sin(a), 0.25 * Math.cos(a), -1]] as const;
    });
    m.add(strands(ring, pick(1, 2, 3), pick(8, 12, 20), pick(0, 0.055, 0.041), pick(0.026, 0.028, 0.0225), 1), trunk, { feature: FEATURE.hank, fold: 0.5 });
    if (some) for (const s of [1, -1]) m.add(sweep([0, 2].map((q): Bight => ({ at: [s * 0.185 * G - 0.015, R - 0.045 + (q - 1) * 0.034, -0.214 * G], out: [0.3 * s, 0, -1], wide: pick(0, 0.082, 0.078), thick: 0.035 })), pick(4, 5, 7), () => HEMP_DARK), trunk, { feature: FEATURE.hank, fold: 0.5 });
  }

  // --- the jerkin: short, its hem cut in dags; open at the throat over a shirt, and laced
  {
    const n = pick(6, 10, 20), list: Array<[number, number, number]> = [[W - 0.005, 0.156, 0.121], [W - 0.06, 0.178, 0.15], [H + 0.0, 0.196, 0.176]];
    const rings = list.map(([y, x, z], i) => ({ y, x: x * G, z: z * G, sq: 0.94, p: of(SLOT.coat, [1, 0.94, 0.8][i]) })), gap = [0, 0.05, 0.14];
    const s = drape(rings, n, (i) => gap[i], (i) => Math.PI * 2 - gap[i], some ? of(SLOT.coat, 0.34) : null, some ? (band, q) => of(SLOT.coat, (q % 2 ? 0.84 : 1.05) * (band ? 0.88 : 1)) : undefined);
    if (some) {
      // (Its hem was cut by eye.)
      for (let i = 0; i < s.pos.length; i += 3) {
        if (s.pos[i + 1] > H + 0.03) continue;
        const a = Math.atan2(s.pos[i], s.pos[i + 2]), q = Math.round(((a < 0 ? a + Math.PI * 2 : a) - 0.14) / ((Math.PI * 2 - 0.28) / n));
        s.pos[i + 1] += [0.006, -0.026, -0.012, -0.034, 0.012, -0.018, -0.03][(q * 3) % 7];
      }
    }
    m.add(s, hung(0.85, H - 0.05), { feature: FEATURE.jerkin, swell: stout, fold: 1 });
  }
  if (some) {
    // The shirt in the opening, its edges, and the cord that closes it.
    const foot = R - 0.02, top = N - 0.012, half = (y: number) => 0.006 + 0.062 * clamp((y - foot) / (top - foot)) ** 0.9, ys = close ? [foot, R + 0.05, R + 0.11, S - 0.005, top] : [foot, R + 0.09, top];
    m.add(ribbon(ys.map((y) => chestAt(0, y, 0.006)), ys.map((y) => [half(y), 0, 0]), of(SLOT.linen, 0.94), false), trunk, { feature: FEATURE.jerkin, swell: stout, fold: 0.8 });
    if (close) {
      for (const s of [1, -1]) m.add(ribbon(ys.map((y) => chestAt(half(y) * s, y, 0.0095)), ys.map(() => [0.008, 0, 0]), of(SLOT.leather, 1), false), trunk, { feature: FEATURE.jerkin, swell: stout, shine: 0.2 });
      for (let q = 0; q < 4; q++) {
        const a = foot + 0.006 + q * 0.041, c = a + 0.034;
        for (const s of [1, -1]) m.add(ribbon([chestAt(-half(a) * s * 1.05, a, 0.0125), chestAt(half(c) * s * 1.05, c, 0.0125)], [[0, 0.0045, 0], [0, 0.0045, 0]], HEMP, false), trunk, { feature: FEATURE.jerkin, swell: stout });
      }
      // (And where it was torn once, a piece of sailcloth, sewn on by somebody who mends sails.)
      const px = 0.118, py = R - 0.075, patch: V3[] = [], wide: V3[] = [];
      for (const y of [py - 0.04, py, py + 0.036]) {
        patch.push(chestAt(px, y, 0.007, true));
        wide.push([0.036, 0.004, 0.011]);
      }
      m.add(ribbon(patch, wide, of(SLOT.linen, 0.72)), trunk, { feature: FEATURE.jerkin, swell: stout, fold: 0.8 });
    }
  }

  // --- a cloth about his neck, in his side's colour, knotted before
  {
    const n = pick(5, 7, 12);
    m.add(
      loft([{ y: N - 0.018, x: 0.112 * G, z: 0.108 * G, oz: 0.002, p: of(SLOT.team, 0.8) }, ...(some ? [{ y: N + 0.018, x: 0.103, z: 0.103, oz: 0.004, p: of(SLOT.team, 1.05) }] : []), { y: N + 0.062, x: 0.07, z: 0.075, oz: 0.004, p: of(SLOT.team, 0.7) }], n, close ? (band, t) => of(SLOT.team, (band ? 1 : 0.9) * (Math.round(t * 5) % 2 ? 0.82 : 1.08)) : undefined, { low: true, high: true }),
      rigid(BONE.chest),
      { feature: FEATURE.scarf, fold: 0.8 },
    );
    for (const s of some ? [1, -1] : []) m.add(ribbon([[0.006 * s, N + 0.004, 0.112 * G], [0.034 * s, N - 0.05, 0.142 * G], [0.05 * s, N - 0.118 - 0.02 * s, 0.158 * G]], [[0.016, 0.008, 0], [0.024, 0.008 * s, 0], [0.006, 0, 0]], of(SLOT.team, s > 0 ? 1.1 : 0.92)), rigid(BONE.chest), { feature: FEATURE.scarf, fold: 0.8 });
  }

  // --- on his head
  /** A hood, drawn up: close round the face, deep enough to shade it, its point hanging behind. */
  {
    const n = pick(4, 8, 12);
    const all: Array<[number, number, number, number, number, number]> = [[-0.178, 0.086, 0.092, -0.006, 0.5, 0.86], [-0.095, 0.108, 0.118, -0.004, 0.74, 0.92], [-0.01, 0.114, 0.13, -0.002, 0.84, 1], [0.05, 0.113, 0.134, -0.002, 0.74, 1.05], [0.087, 0.104, 0.13, -0.004, 0.4, 1.08], [0.1, 0.097, 0.126, -0.006, 0, 1.1], [0.138, 0.06, 0.08, -0.024, 0, 1.06], [0.154, 0.0005, 0.0005, -0.036, 0, 1]];
    const rings = d === 0 ? [all[0], all[2], all[5], all[7]] : d === 1 ? [all[0], all[1], all[2], all[3], all[5], all[6], all[7]] : all;
    const ring: Ring[] = rings.map(([y, x, z, oz, , v]) => ({ y, x, z, oz, p: fe(v) }));
    const hood = drape(ring, n, (i) => rings[i][4], (i) => Math.PI * 2 - rings[i][4], some ? fe(0.26) : null, close ? (band, q) => fe(rings[band][5] * (q % 3 === 1 ? 0.88 : 1.04)) : undefined);
    const tail = sweep(
      (d === 0 ? [[0, 0.1, -0.07, 0.05], [0.005, 0.03, -0.2, 0.03], [0.01, -0.11, -0.235, 0.004]] : [[0, 0.108, -0.06, 0.056], [0.002, 0.094, -0.13, 0.05], [0.006, 0.045, -0.186, 0.037], [0.012, -0.035, -0.212, 0.027], [0.016, -0.12, -0.214, 0.018], [0.014, -0.18, -0.206, 0.003]]).map(([x, y, z, r]): Bight => ({ at: [x, y, z], out: [0, 0.3, -1], wide: r, thick: r * 0.8 })),
      pick(3, 5, 7),
      (q, side) => fe((side % 2 ? 0.9 : 1.05) * (1 - 0.03 * q)),
    );
    head(join(hood, tail), BONE.head, { feature: FEATURE.hood, fold: 1 });
    if (close) {
      // Its edge is turned back.
      const rim = (s: number): Bight[] => rings.slice(0, 6).map(([y, x, z, oz, gap]) => ({ at: onRing({ y, x: x * 1.012, z: z * 1.012, oz, p: fe(1) }, gap * s), out: [0.4 * s, 0, 1], wide: 0.0105, thick: 0.0085 }));
      for (const s of [1, -1]) head(sweep(rim(s), 5, () => fe(1.22)), BONE.head, { feature: FEATURE.hood, fold: 0.6 });
    }
    // The cape of it, over his shoulders, its hem in dags.
    const capes: Array<[number, number, number, number, number]> = [[N + 0.062, 0.082, 0.086, 0.02, 0.84], [N + 0.018, 0.136, 0.114, 0.05, 1], [S + 0.05, 0.214, 0.134, 0.08, 1.04], [S - 0.006, 0.262, 0.152, 0.12, 0.98], [S - 0.064, 0.276, 0.16, 0.2, 0.84]];
    const C = some ? capes : [capes[0], capes[4]], c = pick(6, 12, 22), end = C.length - 1;
    const cape = drape(C.map(([y, x, z, , v]) => ({ y, x: x * G, z: z * G, oz: -0.008, p: fe(v) })), c, (i) => C[i][3], (i) => Math.PI * 2 - C[i][3], some ? fe(0.34) : null, some ? (band, q) => fe(C[band][4] * (q % 2 ? 0.88 : 1.05)) : undefined);
    if (some)
      for (let i = 0; i < cape.pos.length; i += 3) {
        if (cape.pos[i + 1] > S - 0.05) continue;
        const a = Math.atan2(cape.pos[i], cape.pos[i + 2] + 0.008), q = Math.round(((a < 0 ? a + Math.PI * 2 : a) - C[end][3]) / ((Math.PI * 2 - 2 * C[end][3]) / c));
        cape.pos[i + 1] += [-0.02, 0.008, -0.034, -0.006, -0.026, 0.012, -0.012][(q * 2) % 7];
      }
    m.add(cape, (x, y) => [BONE.chest, x >= 0 ? BONE.upperArmL : BONE.upperArmR, 0.7 * ease((Math.abs(x) / G - 0.15) / 0.13) * ease((S + 0.06 - y) / 0.1), x >= 0 ? J.shoulderL : J.shoulderR], { feature: FEATURE.hood, fold: 1 });
  }
  // A knitted cap, its edge rolled up, the rest of it slouched back.
  {
    const n = pick(6, 8, 14), rib = (v: number) => (close ? (_b: number, t: number) => fe(v * (Math.round((t / Math.PI) * 14) % 2 ? 0.86 : 1.06)) : undefined);
    const roll = loft([{ y: -0.034, x: 0.1, z: 0.114, p: fe(0.74) }, { y: -0.016, x: 0.113, z: 0.127, p: fe(0.95) }, ...(some ? [{ y: 0.016, x: 0.115, z: 0.129, p: fe(1.05) }] : []), { y: 0.032, x: 0.102, z: 0.115, p: fe(0.8) }], n, rib(0.9), { low: true, high: true });
    const crown = loft([{ y: 0.02, x: 0.103, z: 0.116, p: fe(1) }, { y: 0.058, x: 0.105, z: 0.121, oz: -0.008, p: fe(1.05) }, ...(some ? [{ y: 0.09, x: 0.094, z: 0.112, oz: -0.021, p: fe(1.08) }] : []), { y: 0.113, x: 0.068, z: 0.086, ox: 0.004, oz: -0.042, p: fe(1.06) }, ...(some ? [{ y: 0.122, x: 0.034, z: 0.046, ox: 0.006, oz: -0.06, p: fe(0.96) }] : []), { y: 0.12, x: 0.006, z: 0.008, ox: 0.008, oz: -0.068, p: fe(0.8) }], n, rib(1.02), { low: true });
    head(shift(join(roll, crown), 0, 0.05, 0), BONE.hat, { feature: FEATURE.knit, fold: 0.9 });
  }
  // A cloth tied over the hair, its knot and its ends behind.
  {
    const n = pick(6, 8, 14);
    const cloth = loft([{ y: 0.036, x: 0.0955, z: 0.11, oz: 0.002, p: fe(0.7) }, { y: 0.058, x: 0.098, z: 0.1135, oz: 0, p: fe(0.96) }, ...(some ? [{ y: 0.104, x: 0.089, z: 0.106, oz: -0.005, p: fe(1.04) }, { y: 0.134, x: 0.053, z: 0.066, oz: -0.01, p: fe(1.1) }] : []), { y: 0.147, x: 0.014, z: 0.018, oz: -0.012, p: fe(1.1) }], n, close ? (band, t) => (band === 0 ? null : fe(Math.round(t * 3.5) % 2 ? 0.9 : 1.08)) : undefined, { low: true });
    for (let i = 0; i < cloth.pos.length; i += 3) {
      // (Lower behind than over the brow.)
      if (cloth.pos[i + 1] < 0.07) cloth.pos[i + 1] -= 0.042 * clamp(-cloth.pos[i + 2] / 0.1);
    }
    const ends = some ? [shift(box(0.02, 0.016, 0.014, fe(1.12)), 0.004, 0.008, -0.117), ...[1, -1].map((s) => ribbon([[0.006 * s, 0.006, -0.124], [0.03 * s, -0.045, -0.154], [0.036 * s + 0.01, -0.105 - 0.018 * s, -0.16]], [[0.012, 0.003, 0], [0.02, 0.004 * s, 0], [0.008, 0, 0]], fe(s > 0 ? 1.06 : 0.9)))] : [];
    head(join(cloth, ...ends), BONE.head, { feature: FEATURE.kerchief, fold: 0.8 });
  }

  // --- at his belt: a knife in its sheath behind the right hip, and a block with a fathom of line on the left
  if (some) {
    const o = { feature: FEATURE.gear, shine: 0.25 }, at = hung(0.5, H - 0.12);
    m.add(shift(turn(join(shift(box(0.017, 0.085, 0.011, DARK_LEATHER), 0, -0.07, 0), shift(box(0.011, 0.042, 0.011, WALNUT), 0, 0.056, 0), ...(close ? [shift(box(0.019, 0.008, 0.013, BRASS), 0, 0.014, 0)] : [])), "z", -0.2), -0.168 * G, W - 0.035, -0.126 * G), at, o);
    const block = join(shift(box(0.019, 0.05, 0.036, OAK), 0, 0, 0), ...(close ? [shift(box(0.0215, 0.056, 0.0085, IRON), 0, 0.002, 0), shift(box(0.0225, 0.014, 0.014, TAR), 0, 0.004, 0)] : []));
    m.add(shift(turn(block, "x", 0.25), 0.212 * G, W - 0.125, 0.035), at, o);
    if (close) m.add(sweep([[0.19, W - 0.03, 0.03], [0.214, W - 0.075, 0.034], [0.222, W - 0.17, 0.05], [0.226, W - 0.27, 0.03], [0.214, W - 0.31, 0.0]].map(([x, y, z]): Bight => ({ at: [x * G, y, z], out: [1, 0, 0], wide: 0.0085, thick: 0.0085 })), 4, (q, side) => ((q + side) % 2 ? HEMP : HEMP_DARK)), at, o);
  }
}

// --- on their heads: the origin is 5 cm above the head's middle ---------------------------------

/** A feather in the side's colour, rising from (x, y, z) and curling back; `n` steps of it. It has a body, so it is seen from every side. */
function plume(x: number, y: number, z: number, high: number, lean: number, shade: number, n: number): Shape {
  const mid = (t: number): V3 => [x + lean * Math.sin(t * 2.2), y + high * Math.sin(t * 2.0) * 0.92, z - 0.27 * t * t];
  const faces: Face[] = [];
  const ring = (k: number): V3[] => {
    const t = k / n, c = mid(t), e = mid(t + 0.02), u = [e[0] - c[0], e[1] - c[1], e[2] - c[2]], l = Math.hypot(u[0], u[1], u[2]);
    const s = (0.012 + 0.04 * Math.sin(Math.min(1, t * 1.06 + 0.04) * Math.PI) ** 0.8) * (k === n ? 0.3 : 1) * (k % 2 ? 1.12 : 0.92);
    // Broad from side to side, thinner along the way it curls.
    const along: V3 = [0, -u[2] / l, u[1] / l];
    return [[c[0] + s, c[1], c[2]], [c[0], c[1] + along[1] * s * 0.62, c[2] + along[2] * s * 0.62], [c[0] - s, c[1], c[2]], [c[0], c[1] - along[1] * s * 0.62, c[2] - along[2] * s * 0.62]];
  };
  for (let k = 0; k < n; k++) {
    const a = ring(k), b = ring(k + 1);
    for (let i = 0; i < 4; i++) {
      const q = (i + 1) % 4, p = of(SLOT.team, shade * (k % 2 ? 0.86 : 1.06) * (i === 1 || i === 2 ? 1 : 0.86));
      faces.push({ a: a[i], b: a[q], c: b[i], p }, { a: a[q], b: b[q], c: b[i], p });
    }
  }
  return build(faces);
}

/** A morion: a tall steel skull with a comb from front to back, its brim swept up to a point before and behind. */
function morion(d: Detail): Shape {
  const pick = (far: number, field: number, near: number) => (d === 0 ? far : d === 1 ? field : near);
  const skull = loft(
    [
      { y: -0.012, x: 0.112, z: 0.126, p: STEEL },
      ...(d ? [{ y: 0.036, x: 0.108, z: 0.122, p: STEEL }] : []),
      { y: 0.078, x: 0.086, z: 0.1, p: BRIGHT_STEEL },
      ...(d ? [{ y: 0.108, x: 0.05, z: 0.062, p: BRIGHT_STEEL }] : []),
      { y: 0.12, x: 0.014, z: 0.02, p: BRIGHT_STEEL },
    ],
    pick(5, 8, 12),
    undefined,
    { low: true },
  );
  const faces: Face[] = [];
  const n = pick(8, 10, 18);
  const rim = (k: number, out: boolean): V3 => {
    const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    if (!out) return [s * 0.108, -0.008, c * 0.122];
    const peak = Math.pow(Math.abs(c), 2.4);
    return [s * 0.166, -0.03 + peak * 0.078, c * (0.168 + peak * 0.058)];
  };
  for (let k = 0; k < n; k++) {
    const a = rim(k, false), b = rim(k + 1, false), c = rim(k, true), e = rim(k + 1, true);
    faces.push({ a, b: c, c: b, p: STEEL }, { a: b, b: c, c: e, p: STEEL });
  }
  const top = build(faces);
  const under = build(faces.map((f) => ({ a: f.a, b: f.c, c: f.b, p: DARK_STEEL })));
  // The comb: a thin crest, highest in the middle.
  const comb: Face[] = [], steps = pick(3, 5, 9);
  const foot = (t: number): [number, number] => [Math.sin(t) * 0.124, -0.004 + Math.cos(t) * 0.12];
  const crest = (t: number): [number, number] => [Math.sin(t) * 0.142, 0.002 + Math.cos(t) * 0.18];
  for (let k = 0; k < steps; k++) {
    const t0 = -1.45 + (k / steps) * 2.9, t1 = -1.45 + ((k + 1) / steps) * 2.9;
    const [z0, y0] = foot(t0), [z1, y1] = foot(t1), [Z0, Y0] = crest(t0), [Z1, Y1] = crest(t1);
    for (const s of [-1, 1]) {
      const h = 0.009 * s;
      const a: V3 = [h * 1.5, y0, z0], b: V3 = [h * 1.5, y1, z1], c: V3 = [0, Y0, Z0], e: V3 = [0, Y1, Z1];
      if (s > 0) comb.push({ a, b: c, c: b, p: STEEL }, { a: b, b: c, c: e, p: STEEL });
      else comb.push({ a, b, c, p: STEEL }, { a: b, b: e, c, p: STEEL });
    }
  }
  // Brass rosettes along its foot.
  const studs = d === 2 ? Array.from({ length: 10 }, (_v, i) => shift(box(0.006, 0.006, 0.006, BRASS), Math.sin((i / 10) * Math.PI * 2 + 0.3) * 0.113, 0.004, Math.cos((i / 10) * Math.PI * 2 + 0.3) * 0.127)) : [];
  return join(skull, top, under, build(comb), ...studs);
}

/** A sapper's iron pot: a plain round skull with a narrow brim. */
function potHelmet(d: Detail): Shape {
  const n = d === 0 ? 5 : d === 1 ? 8 : 12;
  return join(
    loft([{ y: -0.02, x: 0.112, z: 0.125, p: DARK_STEEL }, { y: 0.03, x: 0.112, z: 0.124, p: DARK_STEEL }, { y: 0.082, x: 0.088, z: 0.099, p: DARK_STEEL }, { y: 0.108, x: 0.03, z: 0.036, p: DARK_STEEL }], n, undefined, { low: true }),
    loft([{ y: -0.026, x: 0.108, z: 0.12, p: IRON }, { y: -0.034, x: 0.15, z: 0.165, p: IRON }, { y: -0.018, x: 0.112, z: 0.125, p: DARK_STEEL }], n, undefined, { low: true, high: true }),
  );
}

/** The hill people's cap: a round dome of iron plates, a band of bronze about it and one over it each way, a bar before the nose. */
function ironCap(d: Detail): Shape {
  const n = d === 0 ? 6 : d === 1 ? 8 : 14;
  const dome = loft(
    [
      { y: -0.032, x: 0.11, z: 0.124, p: BRONZE },
      { y: 0.006, x: 0.112, z: 0.126, p: d ? BRONZE : DARK_STEEL },
      ...(d ? [{ y: 0.007, x: 0.107, z: 0.121, p: DARK_STEEL }] : []),
      { y: 0.058, x: 0.096, z: 0.109, p: DARK_STEEL },
      ...(d ? [{ y: 0.098, x: 0.064, z: 0.074, p: STEEL }] : []),
      { y: 0.128, x: 0.012, z: 0.014, p: STEEL },
    ],
    n,
    undefined,
    { low: true },
  );
  if (!d) return dome;
  const nose = shift(box(0.012, 0.034, 0.006, BRONZE), 0, -0.058, 0.128);
  if (d === 1) return join(dome, nose);
  const over = (side: boolean): Shape => {
    const pts: V3[] = [], w: V3[] = [];
    // (Along the dome, a hair's breadth off it.)
    const way: Array<[number, number]> = [[1, 0.006], [0.9, 0.06], [0.605, 0.1015], [0, 0.132], [-0.605, 0.1015], [-0.9, 0.06], [-1, 0.006]];
    for (const [r, y] of way) {
      pts.push(side ? [r * 0.11, y, 0] : [0, y, r * 0.1245]);
      w.push(side ? [0, 0, 0.012] : [-0.012, 0, 0]);
    }
    return ribbon(pts, w, BRONZE);
  };
  return join(dome, nose, over(false), over(true));
}

/** A broad felt hat, one side of its brim pinned up, a band in the side's colour. */
function feltHat(d: Detail): Shape {
  const n = d === 0 ? 8 : d === 1 ? 10 : 18, fl = (k: number) => of(SLOT.felt, k);
  const crown = loft(
    [
      { y: -0.012, x: 0.108, z: 0.12, p: of(SLOT.team, 1) },
      { y: 0.02, x: 0.106, z: 0.118, p: fl(1) },
      { y: 0.09, x: 0.092, z: 0.102, p: fl(1.05) },
      { y: 0.116, x: 0.07, z: 0.078, p: fl(1.1) },
      { y: 0.1, x: 0.02, z: 0.03, p: fl(0.8) },
    ],
    d === 0 ? 6 : d === 1 ? 8 : 12,
    undefined,
    { low: true },
  );
  const faces: Face[] = [];
  const rim = (k: number, out: number): V3 => {
    const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const pin = Math.max(0, s) ** 2; // his left side is turned up
    const r = 0.108 + out * (0.122 - pin * 0.035);
    return [s * r, -0.01 + out * (pin * 0.11 - 0.02 + c * c * 0.014), c * (r + 0.012)];
  };
  for (const [i, o] of d < 2 ? ([[0, 1]] as const) : ([[0, 0.55], [0.55, 1]] as const)) {
    for (let k = 0; k < n; k++) {
      const a = rim(k, i), b = rim(k + 1, i), c = rim(k, o), e = rim(k + 1, o);
      faces.push({ a, b: c, c: b, p: fl(1.05) }, { a: b, b: c, c: e, p: fl(1.05) });
    }
  }
  return join(crown, build(faces), build(faces.map((f) => ({ a: f.a, b: f.c, c: f.b, p: fl(0.5) }))));
}

/** A workman's soft cap in his side's colour. */
function softCap(d: Detail): Shape {
  const tc = (k: number) => of(SLOT.team, k);
  return loft(
    [
      { y: -0.018, x: 0.1, z: 0.113, p: tc(0.55) },
      { y: 0.014, x: 0.106, z: 0.118, p: tc(0.95) },
      { y: 0.03, x: 0.142, z: 0.147, ox: 0.008, oz: -0.014, p: tc(1) },
      { y: 0.058, x: 0.142, z: 0.146, ox: 0.018, oz: -0.022, p: tc(1.06) },
      { y: 0.088, x: 0.092, z: 0.094, ox: 0.022, oz: -0.022, p: tc(1.02) },
      { y: 0.096, x: 0.012, z: 0.012, ox: 0.022, oz: -0.022, p: tc(0.7) },
    ],
    d === 0 ? 6 : d === 1 ? 8 : 12,
    undefined,
    { low: true },
  );
}

// --- in their hands ----------------------------------------------------------------------------

const rod = (y0: number, y1: number, r0: number, r1: number, seg: number, p: Paint): Shape => loft([{ y: y0, x: r0, z: r0, p }, { y: y1, x: r1, z: r1, p }], seg);

/** A pike, 4.5 m from its butt (local +y up): an ash shaft and a long leaf of steel. */
export function pike(): Shape {
  const leaf = loft([{ y: 4.14, x: 0.02, z: 0.02, p: DARK_STEEL }, { y: 4.22, x: 0.024, z: 0.02, p: STEEL }, { y: 4.31, x: 0.052, z: 0.014, p: STEEL }, { y: 4.52, x: 0.004, z: 0.004, p: STEEL }], 6);
  return join(rod(0, 4.18, 0.027, 0.02, 5, ASH), leaf);
}

/** How long a boat hook is (m), and where its iron begins. */
export const HOOK = 2.9, HOOK_IRON = 2.5;

/** A boat hook, from its butt (local +y up): an ash pole as thick as a wrist, and on it a point to push off with and a hook to fetch things in with, its bite towards +z. */
export function boatHook(): Shape {
  const pole = loft([{ y: 0, x: 0.029, z: 0.029, p: DARK_STEEL }, { y: 0.07, x: 0.028, z: 0.028, p: ASH }, { y: 1.02, x: 0.027, z: 0.027, p: HEMP_DARK }, { y: 1.3, x: 0.027, z: 0.027, p: ASH }, { y: HOOK_IRON - 0.16, x: 0.026, z: 0.026, p: TAR }, { y: HOOK_IRON - 0.08, x: 0.032, z: 0.032, p: IRON }, { y: HOOK_IRON + 0.06, x: 0.027, z: 0.027, p: DARK_STEEL }], 6);
  const point = loft([{ y: HOOK_IRON + 0.04, x: 0.022, z: 0.022, p: DARK_STEEL }, { y: HOOK_IRON + 0.13, x: 0.027, z: 0.019, p: STEEL }, { y: HOOK, x: 0.003, z: 0.003, p: STEEL }], 6);
  const hook = sweep(
    ([[0.01, 0.02, 0.024], [0.075, 0.064, 0.022], [0.145, 0.05, 0.021], [0.186, -0.022, 0.02], [0.176, -0.104, 0.017], [0.138, -0.166, 0.011], [0.108, -0.19, 0.002]] as const).map(([z, y, r]): Bight => ({ at: [0, HOOK_IRON + y, z], out: [1, 0, 0], wide: r, thick: r * 0.85 })),
    5,
    (q) => (q > 3 ? STEEL : DARK_STEEL),
  );
  return join(pole, point, hook);
}

export function mallet(): Shape {
  return join(rod(0, 0.34, 0.019, 0.016, 5, ASH), shift(turn(loft([{ y: -0.095, x: 0.05, z: 0.05, p: OAK }, { y: 0, x: 0.06, z: 0.06, p: OAK }, { y: 0.095, x: 0.05, z: 0.05, p: OAK }], 8), "z", Math.PI / 2), 0, 0.36, 0));
}

export function axe(): Shape {
  const blade = build([
    { a: [0.013, 0.72, 0.01], b: [0.013, 0.61, 0.01], c: [0.003, 0.76, 0.15], p: STEEL },
    { a: [0.013, 0.61, 0.01], b: [0.003, 0.56, 0.14], c: [0.003, 0.76, 0.15], p: STEEL },
    { a: [-0.013, 0.72, 0.01], b: [-0.003, 0.76, 0.15], c: [-0.013, 0.61, 0.01], p: STEEL },
    { a: [-0.013, 0.61, 0.01], b: [-0.003, 0.76, 0.15], c: [-0.003, 0.56, 0.14], p: STEEL },
    { a: [0.013, 0.72, 0.01], b: [0.003, 0.76, 0.15], c: [-0.013, 0.72, 0.01], p: STEEL },
    { a: [-0.013, 0.61, 0.01], b: [0.003, 0.56, 0.14], c: [0.013, 0.61, 0.01], p: STEEL },
  ]);
  return join(rod(0, 0.76, 0.02, 0.017, 5, ASH), blade, shift(box(0.02, 0.058, 0.026, DARK_STEEL), 0, 0.665, -0.004));
}

/** A powder keg: oak staves bellied out between iron hoops, its axis along local x. */
export function keg(): Shape {
  const body = loft(
    [
      { y: -0.24, x: 0.17, z: 0.17, p: OAK },
      { y: -0.2, x: 0.184, z: 0.184, p: IRON },
      { y: -0.16, x: 0.196, z: 0.196, p: OAK },
      { y: -0.07, x: 0.214, z: 0.214, p: IRON },
      { y: -0.035, x: 0.217, z: 0.217, p: OAK },
      { y: 0.035, x: 0.217, z: 0.217, p: IRON },
      { y: 0.07, x: 0.214, z: 0.214, p: OAK },
      { y: 0.16, x: 0.196, z: 0.196, p: IRON },
      { y: 0.2, x: 0.184, z: 0.184, p: OAK },
      { y: 0.24, x: 0.17, z: 0.17, p: OAK },
    ],
    10,
  );
  return turn(body, "z", Math.PI / 2);
}

/** A matchlock musket along local +z from its butt: a walnut stock that drops to the shoulder, a dark barrel, a brass-bound lock. */
export function musket(): Shape {
  const barrel = shift(lay(rod(0.28, 1.43, 0.02, 0.0155, 6, DARK_STEEL)), 0, 0.036, 0);
  const stock = lay(
    loft(
      [
        { y: 0, x: 0.024, z: 0.068, oz: 0.016, p: WALNUT },
        { y: 0.2, x: 0.023, z: 0.05, oz: 0.008, p: WALNUT },
        { y: 0.36, x: 0.021, z: 0.03, oz: -0.008, p: WALNUT },
        { y: 0.62, x: 0.022, z: 0.03, oz: -0.012, p: WALNUT },
        { y: 1.3, x: 0.017, z: 0.02, oz: -0.018, p: WALNUT },
      ],
      6,
    ),
  );
  return join(barrel, stock, shift(box(0.006, 0.026, 0.062, BRASS), 0.027, 0.02, 0.5), shift(box(0.006, 0.03, 0.006, DARK_STEEL), 0.03, 0.06, 0.47));
}

/** A crossbow along local +z from its butt, spanned, its quarrel in the groove: what the nation of rope shoots with, who have no powder. */
export function crossbow(): Shape {
  const stock = lay(loft([{ y: 0, x: 0.024, z: 0.06, oz: 0.014, p: WALNUT }, { y: 0.16, x: 0.023, z: 0.046, oz: 0.008, p: WALNUT }, { y: 0.34, x: 0.02, z: 0.03, oz: -0.008, p: WALNUT }, { y: 0.8, x: 0.018, z: 0.025, oz: -0.008, p: OAK }], 6));
  const way = (pts: ReadonlyArray<V3>, r: number, p: Paint, sides = 4): Shape => sweep(pts.map((at): Bight => ({ at, out: [0, 1, 0], wide: r, thick: r })), sides, () => p);
  const bow = sweep(([[-0.44, 0.59, 0.006], [-0.32, 0.68, 0.014], [-0.15, 0.73, 0.018], [0, 0.745, 0.021], [0.15, 0.73, 0.018], [0.32, 0.68, 0.014], [0.44, 0.59, 0.006]] as const).map(([x, z, r]): Bight => ({ at: [x, 0.02, z], out: [0, 1, 0], wide: r * 0.9, thick: r * 1.5 })), 5, () => TAR);
  const string = join(...[-1, 1].map((s) => way([[0.44 * s, 0.022, 0.592], [0.004 * s, 0.034, 0.42]], 0.0045, HEMP, 3)));
  const lashing = shift(box(0.032, 0.036, 0.03, HEMP_LAY), 0, 0.01, 0.735), nut = shift(box(0.016, 0.012, 0.012, BRASS), 0, 0.03, 0.415);
  const stirrup = way([[-0.02, 0.0, 0.79], [-0.06, 0.0, 0.86], [-0.045, 0.0, 0.925], [0.045, 0.0, 0.925], [0.06, 0.0, 0.86], [0.02, 0.0, 0.79]], 0.009, IRON);
  return join(stock, bow, string, lashing, nut, stirrup, shift(lay(rod(0.42, 0.84, 0.0075, 0.0075, 4, ASH)), 0, 0.036, 0), shift(lay(rod(0.84, 0.9, 0.012, 0.002, 4, STEEL)), 0, 0.036, 0));
}

/** The ramrod, a metre from its lower end (local +y). */
export function ramrod(): Shape {
  return rod(0, 1, 0.0065, 0.0065, 4, DARK_STEEL);
}
