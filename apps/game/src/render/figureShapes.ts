// The men, modelled: soldiers, masons and gun crews of the pike and shot years,
// one shape for each of a figure's eleven parts (the sim's MINION_PARTS, whose
// joints these keep to), their headgear and what they carry. A coat with a
// linen collar and cuffs, a belt and a shoulder strap, its skirts flared over
// baggy breeches; stockings and shoes; a face with a beard. Small as they are
// on the field, it is these blocks of colour that make them people.
//
// Every shape is a few rings swept along an axis (`loft`), painted face by
// face. A paint is a colour of its own (skin, linen, leather, steel) or a shade
// of the figure's colour for that part (a coat in his side's cloth), which the
// instance gives: `aPaint` holds rgb and, in the fourth number, 1 for the
// first and 0 for the second. No three.js in here, so Node can test it.
//
// Frames: x to his left, y up, z forward, as he stands. A limb's part runs from
// its joint near the body (+y) to its far joint (-y).

export type Paint = readonly [number, number, number, number];

export interface Shape {
  pos: number[];
  nor: number[];
  paint: number[];
  idx: number[];
}

function lin(hex: number, k = 1): Paint {
  const f = (s: number) => {
    const c = s / 255;
    return (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)) * k;
  };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255), 1];
}

const own = (k: number): Paint => [k, k, k, 0];

/** The figure's own colour for the part, and shades of it. */
export const OWN = own(1);
const DEEP = own(0.6);
const PALE = own(1.22);
const LINEN = lin(0xded3b8);
const LEATHER = lin(0x6e4a2c);
const DARK_LEATHER = lin(0x3d2a1c);
const SHOE = lin(0x2f251d);
const SKIN = lin(0xa9795a);
const HAIR = lin(0x3b2819);
const EYE = lin(0x14100d);
const STEEL = lin(0xa9b2ba);
const DARK_STEEL = lin(0x50555a);
const BRASS = lin(0xc39a4a);
const ASH = lin(0x9a7a50);
const WALNUT = lin(0x5f3d25);
const FELT = lin(0x43352a);
const OAK = lin(0x6a4a2e);
const IRON = lin(0x26272a);

type V3 = [number, number, number];

export function newShape(): Shape {
  return { pos: [], nor: [], paint: [], idx: [] };
}

/** Several shapes as one. */
export function join(...list: Shape[]): Shape {
  const out = newShape();
  for (const s of list) {
    const base = out.pos.length / 3;
    out.pos.push(...s.pos);
    out.nor.push(...s.nor);
    out.paint.push(...s.paint);
    for (const i of s.idx) out.idx.push(i + base);
  }
  return out;
}

/** Faces with their paints into a shape with soft normals (every corner at one place shares them). */
function build(faces: Array<{ a: V3; b: V3; c: V3; p: Paint }>): Shape {
  const s = newShape();
  const sum = new Map<string, V3>();
  const key = (v: V3) => `${Math.round(v[0] * 1e4)},${Math.round(v[1] * 1e4)},${Math.round(v[2] * 1e4)}`;
  for (const f of faces) {
    const u = [f.b[0] - f.a[0], f.b[1] - f.a[1], f.b[2] - f.a[2]], w = [f.c[0] - f.a[0], f.c[1] - f.a[1], f.c[2] - f.a[2]];
    const n: V3 = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of [f.a, f.b, f.c]) {
      const k = key(v), t = sum.get(k);
      if (t) {
        t[0] += n[0];
        t[1] += n[1];
        t[2] += n[2];
      } else sum.set(k, [...n]);
    }
  }
  const made = new Map<string, number>();
  for (const f of faces) {
    for (const v of [f.a, f.b, f.c]) {
      const k = `${key(v)}|${f.p.join(",")}`;
      let i = made.get(k);
      if (i === undefined) {
        const n = sum.get(key(v))!, l = Math.hypot(n[0], n[1], n[2]) || 1;
        i = s.pos.length / 3;
        s.pos.push(v[0], v[1], v[2]);
        s.nor.push(n[0] / l, n[1] / l, n[2] / l);
        s.paint.push(f.p[0], f.p[1], f.p[2], f.p[3]);
        made.set(k, i);
      }
      s.idx.push(i);
    }
  }
  return s;
}

/** A ring of a loft: how far along the axis, its half widths, its middle's offset, and the paint from here to the next ring. */
interface Ring {
  y: number;
  x: number;
  z: number;
  ox?: number;
  oz?: number;
  p: Paint;
}

/**
 * Rings joined along y, closed at both ends. `paint` may paint a face for itself: its band (from the first ring), and the
 * middle of the face round the axis (0 the front, a quarter turn his left).
 */
export function loft(rings: Ring[], seg: number, paint?: (band: number, turn: number) => Paint | null, open?: { low?: boolean; high?: boolean }): Shape {
  const faces: Array<{ a: V3; b: V3; c: V3; p: Paint }> = [];
  const at = (r: Ring, k: number): V3 => {
    const a = (k / seg) * Math.PI * 2;
    return [(r.ox ?? 0) + Math.sin(a) * r.x, r.y, (r.oz ?? 0) + Math.cos(a) * r.z];
  };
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

function shift(s: Shape, x: number, y: number, z: number): Shape {
  const out = join(s);
  for (let i = 0; i < out.pos.length; i += 3) {
    out.pos[i] += x;
    out.pos[i + 1] += y;
    out.pos[i + 2] += z;
  }
  return out;
}

/** Turn about z (his front to back axis) by an angle. */
function roll(s: Shape, a: number): Shape {
  const out = join(s), c = Math.cos(a), n = Math.sin(a);
  for (const v of [out.pos, out.nor]) {
    for (let i = 0; i < v.length; i += 3) {
      const x = v[i], y = v[i + 1];
      v[i] = x * c - y * n;
      v[i + 1] = x * n + y * c;
    }
  }
  return out;
}

/** A strip of cloth or leather, both faces: points along its middle, half its width along `w`. */
function ribbon(pts: V3[], w: V3[], p: Paint): Shape {
  const faces: Array<{ a: V3; b: V3; c: V3; p: Paint }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const l = (k: number): V3 => [pts[k][0] - w[k][0], pts[k][1] - w[k][1], pts[k][2] - w[k][2]];
    const r = (k: number): V3 => [pts[k][0] + w[k][0], pts[k][1] + w[k][1], pts[k][2] + w[k][2]];
    faces.push({ a: l(i), b: r(i), c: l(i + 1), p }, { a: r(i), b: r(i + 1), c: l(i + 1), p });
  }
  const front = build(faces);
  const back = build(faces.map((f) => ({ a: f.a, b: f.c, c: f.b, p: f.p })));
  return join(front, back);
}

function box(x: number, y: number, z: number, p: Paint): Shape {
  const faces: Array<{ a: V3; b: V3; c: V3; p: Paint }> = [];
  const out: Shape[] = [];
  const side = (o: V3, u: V3, v: V3) => {
    const q = (a: number, b: number): V3 => [o[0] + u[0] * a + v[0] * b, o[1] + u[1] * a + v[1] * b, o[2] + u[2] * a + v[2] * b];
    faces.length = 0;
    faces.push({ a: q(-1, -1), b: q(1, -1), c: q(1, 1), p }, { a: q(-1, -1), b: q(1, 1), c: q(-1, 1), p });
    out.push(build([...faces]));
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

/** The coat's body: half widths at a height above the torso's middle. (Rounded off below his belt, for a man bent double.) */
const COAT: Array<[number, number, number, number]> = [
  // y, x, z, forward
  [-0.335, 0.075, 0.055, 0.0],
  [-0.29, 0.15, 0.112, 0.0],
  [-0.2, 0.15, 0.113, 0.002],
  [-0.06, 0.172, 0.128, 0.008],
  [0.08, 0.192, 0.137, 0.012],
  [0.165, 0.19, 0.122, 0.004],
  [0.225, 0.145, 0.098, 0.0],
  [0.262, 0.07, 0.07, 0.004],
];

function coatAt(y: number): [number, number, number] {
  for (let i = 0; i < COAT.length - 1; i++) {
    const a = COAT[i], b = COAT[i + 1];
    if (y <= b[0] || i === COAT.length - 2) {
      const t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
      return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t];
    }
  }
  return [COAT[0][1], COAT[0][2], COAT[0][3]];
}

function torso(): Shape {
  const body = loft(COAT.map(([y, x, z, oz]) => ({ y, x, z, oz, p: OWN })), 8);
  const neck = loft([{ y: 0.24, x: 0.056, z: 0.06, p: SKIN }, { y: 0.34, x: 0.052, z: 0.056, oz: 0.012, p: SKIN }], 6, undefined, { low: true, high: true });
  // A falling collar of linen, open at the throat.
  const collar = loft([{ y: 0.206, x: 0.138, z: 0.124, oz: 0.008, p: LINEN }, { y: 0.25, x: 0.1, z: 0.096, oz: 0.008, p: LINEN }, { y: 0.292, x: 0.062, z: 0.066, oz: 0.008, p: LINEN }], 8, undefined, { low: true, high: true });
  const belt = loft([{ y: -0.272, x: 0.159, z: 0.121, p: LEATHER }, { y: -0.212, x: 0.158, z: 0.121, p: LEATHER }], 8, (_b, turn) => (Math.abs(turn) < 0.4 ? BRASS : null), { low: true, high: true });
  // The coat's opening down the front.
  const seam: V3[] = [], w: V3[] = [];
  for (const y of [-0.2, -0.06, 0.08, 0.2]) {
    const [, z, oz] = coatAt(y);
    seam.push([0, y, oz + z + 0.004]);
    w.push([0.007, 0, 0]);
  }
  // A strap from his right shoulder to his left hip, all the way round, each edge lying on the coat at its own height.
  const strap: V3[] = [], sw: V3[] = [];
  for (let k = 0; k <= 10; k++) {
    const a = (k / 10) * Math.PI * 2, y = -0.01 - 0.17 * Math.sin(a);
    const edge = (h: number): V3 => {
      const [x, z, oz] = coatAt(y + h);
      return [Math.sin(a) * (x + 0.011), y + h, oz + Math.cos(a) * (z + 0.011)];
    };
    const lo = edge(-0.021), hi = edge(0.021);
    strap.push([(lo[0] + hi[0]) / 2, y, (lo[2] + hi[2]) / 2]);
    sw.push([(hi[0] - lo[0]) / 2, 0.021, (hi[2] - lo[2]) / 2]);
  }
  return join(body, neck, collar, belt, ribbon(seam, w, DEEP), ribbon(strap, sw, DARK_LEATHER));
}

/** The hips, in the skirts of the coat, flared over the thighs and dark inside. */
function pelvis(): Shape {
  const skirt = loft(
    [
      { y: 0.075, x: 0.151, z: 0.114, p: OWN },
      { y: 0.0, x: 0.166, z: 0.13, p: OWN },
      { y: -0.11, x: 0.196, z: 0.166, p: OWN },
      { y: -0.205, x: 0.222, z: 0.196, p: DEEP },
      { y: -0.224, x: 0.224, z: 0.198, p: DARK_LEATHER },
      { y: -0.19, x: 0.17, z: 0.14, p: DARK_LEATHER },
      { y: -0.1, x: 0.05, z: 0.05, p: DARK_LEATHER },
    ],
    8,
    undefined,
    { low: true },
  );
  // His belly, inside the coat's body while he stands: it fills the bend when he lies folded at the waist.
  const belly = loft(
    [
      { y: 0.06, x: 0.151, z: 0.114, p: OWN },
      { y: 0.15, x: 0.14, z: 0.106, p: OWN },
      { y: 0.215, x: 0.104, z: 0.08, p: OWN },
      { y: 0.25, x: 0.05, z: 0.04, p: OWN },
    ],
    8,
    undefined,
    { low: true },
  );
  return join(skirt, belly);
}

function head(): Shape {
  const skull = loft(
    [
      { y: -0.122, x: 0.034, z: 0.038, oz: 0.03, p: OWN },
      { y: -0.098, x: 0.062, z: 0.066, oz: 0.02, p: OWN },
      { y: -0.052, x: 0.08, z: 0.086, oz: 0.01, p: OWN },
      { y: 0.004, x: 0.088, z: 0.098, oz: 0.002, p: OWN },
      { y: 0.052, x: 0.088, z: 0.102, oz: -0.002, p: OWN },
      { y: 0.094, x: 0.068, z: 0.08, oz: -0.004, p: OWN },
      { y: 0.118, x: 0.03, z: 0.036, oz: -0.004, p: OWN },
    ],
    8,
    (band, turn) => {
      const t = Math.abs(turn);
      // Hair over the crown, round the back and down past the ears; a short beard.
      if (band >= 4 || (t > 1.5 && band >= 1)) return HAIR;
      if (band === 0 || (band === 1 && t < 0.8)) return HAIR;
      return null;
    },
  );
  const nose = build([
    { a: [0, 0.018, 0.097], b: [-0.016, -0.034, 0.096], c: [0, -0.03, 0.124], p: OWN },
    { a: [0, 0.018, 0.097], b: [0, -0.03, 0.124], c: [0.016, -0.034, 0.096], p: OWN },
    { a: [-0.016, -0.034, 0.096], b: [0.016, -0.034, 0.096], c: [0, -0.03, 0.124], p: DEEP },
  ]);
  const eye = (x: number): Shape => {
    const z = 0.0965, s = 0.011;
    return build([
      { a: [x - s, 0.016, z - 0.004], b: [x + s, 0.016, z - 0.004], c: [x, 0.016 + s, z - 0.002], p: EYE },
      { a: [x - s, 0.016, z - 0.004], b: [x, 0.016 - s * 0.8, z], c: [x + s, 0.016, z - 0.004], p: EYE },
    ]);
  };
  return join(skull, nose, eye(0.036), eye(-0.036));
}

function upperArm(): Shape {
  return loft(
    [
      { y: 0.176, x: 0.03, z: 0.032, p: OWN },
      { y: 0.158, x: 0.062, z: 0.064, p: OWN },
      { y: 0.11, x: 0.077, z: 0.079, p: OWN },
      { y: 0.052, x: 0.068, z: 0.071, p: DEEP },
      { y: 0.036, x: 0.06, z: 0.062, p: OWN },
      { y: -0.07, x: 0.053, z: 0.056, p: OWN },
      { y: -0.14, x: 0.051, z: 0.054, p: OWN },
      { y: -0.165, x: 0.026, z: 0.028, p: OWN },
    ],
    6,
  );
}

/** Forearm, a turned-back linen cuff and the hand. `left`: his left, whose thumb is on the other side. */
function lowerArm(left: boolean): Shape {
  const arm = loft(
    [
      { y: 0.152, x: 0.026, z: 0.028, p: OWN },
      { y: 0.128, x: 0.051, z: 0.053, p: OWN },
      { y: 0.03, x: 0.049, z: 0.051, p: OWN },
      { y: -0.056, x: 0.041, z: 0.043, p: LINEN },
      { y: -0.06, x: 0.054, z: 0.055, p: LINEN },
      { y: -0.1, x: 0.05, z: 0.051, p: SKIN },
      { y: -0.118, x: 0.03, z: 0.04, p: SKIN },
      { y: -0.168, x: 0.028, z: 0.04, p: SKIN },
      { y: -0.196, x: 0.016, z: 0.024, p: SKIN },
    ],
    6,
  );
  const s = left ? -1 : 1;
  const thumb = shift(box(0.01, 0.024, 0.011, SKIN), s * 0.026, -0.128, 0.026);
  return join(arm, thumb);
}

/** Baggy breeches gathered in a band at the knee. */
function thigh(): Shape {
  return loft(
    [
      { y: 0.235, x: 0.04, z: 0.045, p: OWN },
      { y: 0.2, x: 0.083, z: 0.09, p: OWN },
      { y: 0.05, x: 0.098, z: 0.106, p: OWN },
      { y: -0.09, x: 0.092, z: 0.1, p: OWN },
      { y: -0.158, x: 0.07, z: 0.075, p: DEEP },
      { y: -0.172, x: 0.063, z: 0.067, p: DEEP },
      { y: -0.206, x: 0.061, z: 0.065, p: OWN },
      { y: -0.228, x: 0.04, z: 0.044, p: OWN },
    ],
    6,
  );
}

/** Stocking and shoe. The part is drawn stretched by about a fifth along its length (minionRig's SHIN_STRETCH). */
function shin(): Shape {
  const leg = loft(
    [
      { y: 0.206, x: 0.034, z: 0.038, p: OWN },
      { y: 0.18, x: 0.054, z: 0.058, p: OWN },
      { y: 0.07, x: 0.057, z: 0.064, oz: -0.01, p: OWN },
      { y: -0.06, x: 0.044, z: 0.048, oz: -0.006, p: OWN },
      { y: -0.128, x: 0.037, z: 0.041, p: SHOE },
      { y: -0.15, x: 0.043, z: 0.05, p: SHOE },
      { y: -0.19, x: 0.043, z: 0.056, p: SHOE },
    ],
    6,
  );
  // The shoe: swept from the heel forward to a blunt toe, flat below.
  const foot = lay(
    loft(
      [
        { y: -0.074, x: 0.034, z: 0.024, oz: 0.176, p: SHOE },
        { y: -0.05, x: 0.043, z: 0.034, oz: 0.168, p: SHOE },
        { y: 0.05, x: 0.046, z: 0.032, oz: 0.17, p: SHOE },
        { y: 0.13, x: 0.049, z: 0.022, oz: 0.181, p: SHOE },
        { y: 0.172, x: 0.036, z: 0.016, oz: 0.186, p: SHOE },
      ],
      6,
    ),
  );
  return join(leg, foot);
}

/** The eleven parts, in MINION_PARTS' order, each upright as he stands (and as the sim's ragdoll starts). */
export function bodyShapes(): Shape[] {
  return [pelvis(), torso(), head(), upperArm(), lowerArm(true), upperArm(), lowerArm(false), thigh(), shin(), thigh(), shin()];
}

/** Joint to joint, in each part's own length (what a limb is stretched against when it is laid between two joints). */
export const LIMB_LENGTH = [0, 0, 0, 0.27, 0.25, 0.27, 0.25, 0.42, 0.39, 0.42, 0.39] as const;

// --- on their heads: the origin is 5 cm above the head's middle ---------------------------------

/** A feather in the figure's colour, rising from (x, y, z) and curling back. */
function plume(x: number, y: number, z: number, high: number, lean: number): Shape {
  const pts: V3[] = [], w: V3[] = [];
  for (let k = 0; k <= 5; k++) {
    const t = k / 5;
    pts.push([x + lean * t * t, y + high * Math.sin(t * 1.9) * 0.9, z - 0.2 * t * t]);
    const s = 0.012 + 0.03 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
    w.push([s * 0.55, 0, s * 0.85]);
  }
  return ribbon(pts, w, PALE);
}

/** A morion: a tall steel skull with a comb from front to back, its brim swept up to a point before and behind; a plume in his side's colour. */
export function helmet(): Shape {
  const skull = loft(
    [
      { y: -0.012, x: 0.112, z: 0.126, p: STEEL },
      { y: 0.036, x: 0.108, z: 0.122, p: STEEL },
      { y: 0.078, x: 0.086, z: 0.1, p: STEEL },
      { y: 0.108, x: 0.05, z: 0.062, p: STEEL },
      { y: 0.12, x: 0.014, z: 0.02, p: STEEL },
    ],
    10,
  );
  const faces: Array<{ a: V3; b: V3; c: V3; p: Paint }> = [];
  const n = 14;
  const rim = (k: number, out: boolean): V3 => {
    const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    if (!out) return [s * 0.108, -0.008, c * 0.122];
    const peak = Math.pow(Math.abs(c), 2.4);
    return [s * 0.166, -0.03 + peak * 0.078, c * (0.168 + peak * 0.058)];
  };
  for (let k = 0; k < n; k++) {
    const a = rim(k, false), b = rim(k + 1, false), c = rim(k, true), d = rim(k + 1, true);
    faces.push({ a, b: c, c: b, p: STEEL }, { a: b, b: c, c: d, p: STEEL });
  }
  const top = build(faces);
  const under = build(faces.map((f) => ({ a: f.a, b: f.c, c: f.b, p: DARK_STEEL })));
  // The comb: a thin crest, highest in the middle.
  const comb: Array<{ a: V3; b: V3; c: V3; p: Paint }> = [];
  const foot = (t: number): [number, number] => [Math.sin(t) * 0.124, -0.004 + Math.cos(t) * 0.12];
  const crest = (t: number): [number, number] => [Math.sin(t) * 0.142, 0.002 + Math.cos(t) * 0.172];
  for (let k = 0; k < 8; k++) {
    const t0 = -1.45 + (k / 8) * 2.9, t1 = -1.45 + ((k + 1) / 8) * 2.9;
    const [z0, y0] = foot(t0), [z1, y1] = foot(t1), [Z0, Y0] = crest(t0), [Z1, Y1] = crest(t1);
    for (const s of [-1, 1]) {
      const h = 0.009 * s;
      const a: V3 = [h * 1.5, y0, z0], b: V3 = [h * 1.5, y1, z1], c: V3 = [0, Y0, Z0], d: V3 = [0, Y1, Z1];
      if (s > 0) comb.push({ a, b: c, c: b, p: STEEL }, { a: b, b: c, c: d, p: STEEL });
      else comb.push({ a, b, c, p: STEEL }, { a: b, b: d, c, p: STEEL });
    }
  }
  return join(skull, top, under, build(comb), plume(0.05, 0.02, -0.1, 0.2, 0.05));
}

/** A musketeer's broad felt hat, one side of its brim pinned up, a band and a feather in his side's colour. */
export function hat(): Shape {
  const crown = loft(
    [
      { y: -0.012, x: 0.108, z: 0.12, p: OWN },
      { y: 0.018, x: 0.106, z: 0.118, p: FELT },
      { y: 0.09, x: 0.09, z: 0.1, p: FELT },
      { y: 0.112, x: 0.07, z: 0.078, p: FELT },
      { y: 0.1, x: 0.02, z: 0.03, p: FELT },
    ],
    10,
  );
  const faces: Array<{ a: V3; b: V3; c: V3; p: Paint }> = [];
  const n = 14;
  const rim = (k: number, out: number): V3 => {
    const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const pin = Math.max(0, s) ** 2; // his left side is turned up
    const r = 0.108 + out * (0.11 - pin * 0.035);
    return [s * r, -0.01 + out * (pin * 0.1 - 0.018 + c * c * 0.012), c * (r + 0.012)];
  };
  for (const [i, o] of [[0, 0.55], [0.55, 1]] as const) {
    for (let k = 0; k < n; k++) {
      const a = rim(k, i), b = rim(k + 1, i), c = rim(k, o), d = rim(k + 1, o);
      faces.push({ a, b: c, c: b, p: FELT }, { a: b, b: c, c: d, p: FELT });
    }
  }
  return join(crown, build(faces), build(faces.map((f) => ({ a: f.a, b: f.c, c: f.b, p: f.p }))), plume(0.1, 0.03, 0.02, 0.17, 0.03));
}

/** A workman's soft cap in his side's colour. */
export function cap(): Shape {
  return loft(
    [
      { y: -0.012, x: 0.1, z: 0.112, p: DEEP },
      { y: 0.016, x: 0.105, z: 0.117, p: OWN },
      { y: 0.03, x: 0.142, z: 0.147, ox: 0.008, oz: -0.014, p: OWN },
      { y: 0.056, x: 0.142, z: 0.146, ox: 0.016, oz: -0.02, p: OWN },
      { y: 0.086, x: 0.092, z: 0.094, ox: 0.018, oz: -0.02, p: OWN },
      { y: 0.094, x: 0.012, z: 0.012, ox: 0.018, oz: -0.02, p: DEEP },
    ],
    10,
  );
}

/** A leather apron from the chest to the knee, hung before a man (a crew's). */
export function apron(): Shape {
  const pts: V3[] = [[0, 0.24, -0.02], [0, 0.1, 0.0], [0, -0.06, 0.022], [0, -0.26, 0.05]];
  return ribbon(pts, [[0.085, 0, 0], [0.125, 0, 0], [0.15, 0, 0], [0.165, 0, 0]], OWN);
}

// --- in their hands ----------------------------------------------------------------------------

const rod = (y0: number, y1: number, r0: number, r1: number, seg: number, p: Paint): Shape => loft([{ y: y0, x: r0, z: r0, p }, { y: y1, x: r1, z: r1, p }], seg);

/** A pike, 4.5 m from its butt (local +y up): an ash shaft, a long leaf of steel, a tassel under it to stop the wet. */
export function pike(): Shape {
  const leaf = loft([{ y: 4.14, x: 0.02, z: 0.02, p: DARK_STEEL }, { y: 4.22, x: 0.024, z: 0.02, p: STEEL }, { y: 4.31, x: 0.052, z: 0.014, p: STEEL }, { y: 4.52, x: 0.004, z: 0.004, p: STEEL }], 6);
  return join(rod(0, 4.18, 0.027, 0.02, 5, ASH), leaf);
}

export function mallet(): Shape {
  return join(rod(0, 0.34, 0.019, 0.016, 5, ASH), shift(roll(loft([{ y: -0.095, x: 0.05, z: 0.05, p: OAK }, { y: 0, x: 0.06, z: 0.06, p: OAK }, { y: 0.095, x: 0.05, z: 0.05, p: OAK }], 8), Math.PI / 2), 0, 0.36, 0));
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
  return roll(body, Math.PI / 2);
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

/** The ramrod, a metre from its lower end (local +y). */
export function ramrod(): Shape {
  return rod(0, 1, 0.0065, 0.0065, 4, DARK_STEEL);
}
