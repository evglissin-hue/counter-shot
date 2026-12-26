// The gun you sit behind, made as well as anything in the game: you look down it for the whole match. The same gun as the
// others of its kind (gunModel.ts), to the same measures, with everything on it that one only sees from its own seat: rings
// and hollows turned finely, leaves and a vine and its name cast in the bronze, the lifting handles as the leaping dolphins
// they are called after, straps with their bolts, steps worn pale, a carriage of real timbers. Built when you first take
// the gun, and shown only while it is yours. Render only.

import * as THREE from "three/webgpu";
import { DECO } from "./gunMaterials";
import { Profile, blackened, block, boreRadius, box, carriageShape, cyl, grain, paint, profileExtrude, rod, ropeBolts, turned, ventAt, type BarrelSpec, type Carriage } from "./gunModel";

type Geo = THREE.BufferGeometry;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where things stand along a barrel, from the breech (z, metres from the pivot). */
interface Along {
  /** The body's radius from place to place, as shares of the breech's; between two of them it runs straight. */
  body: Array<[z: number, r: number]>;
  rings: Array<[z: number, half: number, high: number]>;
  bands: Array<[kind: number, z0: number, z1: number]>;
}

/** How a long gun and a chain shot's gun are laid out. `name`: which ribbon it bears. */
function layout(s: BarrelSpec, chain: boolean, name: number): Along {
  const { r0, r1, z0, z1 } = s, c = r1 / r0;
  if (chain)
    return {
      body: [[z0 + 0.14, 0.985], [-0.03, 0.93], [0.0, 0.88], [0.44, 0.84], [0.47, 0.8], [1.2, c * 1.12], [1.32, c * 1.02], [z1 - 0.15, c]],
      rings: [[-0.4, 0.013, 0.05], [-0.27, 0.01, 0.04], [-0.015, 0.02, 0.075], [0.03, 0.009, 0.04], [0.45, 0.018, 0.07], [0.61, 0.009, 0.035], [1.2, 0.014, 0.1], [1.25, 0.008, 0.06]],
      bands: [[DECO.leaves, -0.385, -0.285], [DECO.name + name, -0.245, -0.045], [DECO.arms, 0.1, 0.4], [DECO.vine, 0.475, 0.6]],
    };
  return {
    body: [[z0 + 0.14, 0.975], [-0.36, 0.935], [-0.3, 0.87], [0.48, 0.775], [0.56, 0.735], [1.38, c * 1.12], [1.48, c * 1.0], [z1 - 0.2, c * 0.98]],
    rings: [[-0.84, 0.013, 0.05], [-0.68, 0.01, 0.04], [-0.365, 0.01, 0.04], [-0.325, 0.021, 0.085], [-0.285, 0.01, 0.04], [0.49, 0.01, 0.045], [0.53, 0.02, 0.085], [0.57, 0.009, 0.04], [0.745, 0.009, 0.035], [1.38, 0.013, 0.12], [1.42, 0.008, 0.06], [1.49, 0.009, 0.075]],
    bands: [[DECO.leaves, -0.82, -0.7], [DECO.name + name, -0.655, -0.385], [DECO.arms, 0.15, 0.46], [DECO.vine, 0.585, 0.73]],
  };
}

/** The turned body with all that is cast on it. */
function body(s: BarrelSpec, A: Along, seg: number): Geo {
  const { r0, r1, z0, z1 } = s, k = r0 / 0.22, p = new Profile();
  const R = (z: number) => {
    const B = A.body;
    let i = 0;
    while (i < B.length - 2 && z > B[i + 1][0]) i++;
    const u = Math.min(1, Math.max(0, (z - B[i][0]) / (B[i + 1][0] - B[i][0])));
    return r0 * (B[i][1] + (B[i + 1][1] - B[i][1]) * u);
  };
  // The cascabel: a ball on a neck, with a collar and a flower of rings on the breech's face.
  const cas: Array<[number, number, number]> = [[0, -0.365, 1.15], [0.022, -0.36, 1.2], [0.046, -0.345, 1.25], [0.068, -0.318, 1.3], [0.08, -0.285, 1.3], [0.082, -0.25, 1.2], [0.074, -0.215, 1.0], [0.058, -0.188, 0.75], [0.047, -0.165, 0.6], [0.043, -0.14, 0.6], [0.046, -0.115, 0.7], [0.062, -0.1, 1.15], [0.068, -0.09, 1.25], [0.062, -0.08, 1.0], [0.07, -0.055, 0.6], [0.1, -0.035, 0.75]];
  for (const [r, dz, tone] of cas) p.at(r * k, z0 + dz * k, tone);
  p.at(r0 * 0.6, z0 - 0.022 * k, 0.9).at(r0 * 0.64, z0 - 0.014 * k, 1.2).at(r0 * 0.68, z0 - 0.02 * k, 0.6).at(r0 * 0.9, z0 - 0.006, 0.85).at(r0 * 0.98, z0 + 0.004 * k, 1.25).at(r0 * 1.02, z0 + 0.018 * k, 1.3);
  // The base ring, broad and rubbed, between two fillets.
  p.ring(z0 + 0.037 * k, r0 * 1.0, 0.012 * k, r0 * 0.04).ring(z0 + 0.085 * k, r0 * 0.995, 0.03 * k, r0 * 0.095).ring(z0 + 0.128 * k, r0 * 0.985, 0.01 * k, r0 * 0.035);
  // Along the body, what comes next: a ring, a band of ornament, or plain metal.
  const marks = [...A.rings.map(([z, half, high]) => ({ z, to: z + half * 1.25, put: () => void p.ring(z, R(z), half, r0 * high) })), ...A.bands.map(([kind, a, b]) => ({ z: a, to: b, put: () => void p.at(R(a), a - 0.0005).band(kind, R(a), a, R(b), b, 4).at(R(b), b + 0.0005) }))].sort((a, b) => a.z - b.z);
  let at = z0 + 0.145 * k;
  const plain = (to: number) => {
    for (let z = at; z < to - 0.02; z += 0.055) p.at(R(z), z);
  };
  for (const m of marks) {
    plain(m.z - 0.012);
    m.put();
    at = m.to + 0.006;
  }
  plain(z1 - 0.2);
  // The muzzle swells like a tulip, leaves climbing up it, to a mouth of three rings.
  const tul = 1 + (s.flare - 1) * 1.7, from = z1 - 0.19, rows = 7;
  const swell = (u: number) => r1 * (1 + (tul - 1) * Math.pow(u, 1.7));
  p.ring(from - 0.008, r1 * 0.98, 0.008, r1 * 0.09);
  p.at(r1, from + 0.0075);
  for (let i = 0; i <= rows; i++) p.pts.push({ r: swell(i / rows), z: from + 0.008 + (0.115 * i) / rows, tone: 1, v: i / rows, deco: DECO.leaves });
  p.at(r1 * tul * 0.985, z1 - 0.062, 0.55).ring(z1 - 0.049, r1 * tul * 1.0, 0.009, r1 * 0.06).ring(z1 - 0.022, r1 * tul * 1.0, 0.016, r1 * 0.11);
  p.at(r1 * tul * 0.96, z1 - 0.002, 1.15).at(boreRadius(s) * 1.16, z1, 1.0).at(boreRadius(s), z1 - 0.006, 0.4);
  return turned(p.pts, seg, blackened(s, ventAt(s)));
}

/** A lifting handle: a dolphin in mid leap along z, its beak in the metal ahead, its tail laid on it behind. `lift`: how high it leaps. */
function dolphin(span: number, lift: number): Geo[] {
  const N = 16, SIDES = 9, pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const way = (t: number) => V(0, lift * Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.02)) ** 0.85, span * (2 * t - 1));
  /** How thick he is, and how much deeper than wide: slim at the tail, full behind the head, a beak. */
  const girth = (t: number) => (t < 0.8 ? 0.011 + 0.026 * Math.sin((Math.PI / 2) * (t / 0.8)) ** 1.4 : 0.037 - 0.022 * ((t - 0.8) / 0.2) ** 1.5);
  for (let i = 0; i <= N; i++) {
    const t = i / N, c = way(t), a = way(Math.max(0, t - 0.03)), b = way(Math.min(1, t + 0.03)), along = b.sub(a).normalize(), up = V(1, 0, 0).cross(along).normalize().negate(), r = girth(t);
    for (let k = 0; k <= SIDES; k++) {
      const q = (k / SIDES) * Math.PI * 2, x = Math.cos(q), y = Math.sin(q);
      pos.push(c.x + x * r * 0.86, c.y + up.y * y * r * 1.15, c.z + up.z * y * r * 1.15);
      nor.push(x, up.y * y, up.z * y);
      const tone = y > 0.2 ? 1.3 : 0.95;
      col.push(tone, tone, tone);
      if (i < N && k < SIDES) {
        const o = i * (SIDES + 1) + k;
        idx.push(o, o + 1, o + SIDES + 1, o + SIDES + 1, o + 1, o + SIDES + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const out = [g];
  const lump = (rx: number, ry: number, rz: number, x: number, y: number, z: number, tilt: number, tone: number) => {
    const e = new THREE.SphereGeometry(1, 8, 6);
    e.scale(rx, ry, rz);
    e.rotateX(tilt);
    e.translate(x, y, z);
    out.push(paint(e, tone, tone, tone));
  };
  // His back fin, his flippers, his eyes, and the two blades of his tail.
  const f = way(0.52), e = way(0.86), h = way(0.72);
  lump(0.006, 0.034, 0.03, f.x, f.y + 0.034, f.z - 0.012, -0.5, 1.35);
  for (const x of [-1, 1]) {
    lump(0.007, 0.008, 0.008, x * 0.029, e.y + 0.012, e.z, 0, 0.45);
    lump(0.024, 0.006, 0.014, x * 0.042, h.y - 0.016, h.z - 0.006, 0.5, 1.2);
    lump(0.026, 0.006, 0.022, x * 0.022, 0.012, -span + 0.004, 0.35, 1.25);
  }
  return out;
}

/** The barrel of the gun you sit behind (about its pivot, along +Z), all in the bronze's list. */
export function fineBarrel(s: BarrelSpec, chain: boolean, name: number, seg: number): Geo[] {
  const A = layout(s, chain, name), out: Geo[] = [body(s, A, seg)];
  // Trunnions with their shoulders, and a boss on the end of each.
  const trR = s.r0 * 0.38;
  for (const [r, w, x, tone] of [[trR, 0.73, 0, 1.1], [trR * 1.3, 0.05, s.r0 * 0.98, 1], [trR * 0.55, 0.016, 0.37, 1.25]] as const) for (const sx of x ? [-1, 1] : [1]) {
    const t = new THREE.CylinderGeometry(r, r, w, 16, 1);
    t.rotateZ(Math.PI / 2);
    t.translate(sx * x, 0, 0);
    out.push(paint(t, tone, tone, tone));
  }
  if (!chain) for (const sx of [-1, 1]) for (const d of dolphin(0.15, 0.115)) {
    d.rotateZ(-sx * 0.44);
    d.translate(sx * s.r0 * 0.37, s.r0 * 0.745, 0.305);
    out.push(d);
  }
  // The vent in a raised shell, with a pan behind it for the priming.
  const vz = ventAt(s), top = s.r0 * 0.955;
  for (let i = 0; i < 7; i++) {
    const a = ((i - 3) / 3) * 0.95, rib = new THREE.SphereGeometry(1, 7, 5);
    rib.scale(s.r0 * 0.05, 0.016, s.r0 * 0.15);
    rib.translate(0, 0, s.r0 * 0.13);
    rib.rotateY(a);
    rib.translate(0, top + 0.004, vz);
    out.push(paint(rib, 1.12, 1.12, 1.12));
  }
  out.push(cyl(s.r0 * 0.14, s.r0 * 0.12, 0.03, 14, 0, top + 0.012, vz));
  const hole = new THREE.CircleGeometry(s.r0 * 0.06, 10);
  hole.rotateX(-Math.PI / 2);
  hole.translate(0, top + 0.0275, vz);
  out.push(paint(hole, 0.01, 0.01, 0.01));
  const bore = new THREE.CircleGeometry(boreRadius(s), 20);
  bore.translate(0, 0, s.z1 - 0.006);
  out.push(paint(bore, 0.01, 0.01, 0.01));
  return out;
}

/** An iron strap bent over a trunnion of radius r and down flat on the cheek either side of it, at height `flat` under the trunnion's middle, `w` wide across x. */
function capSquare(x: number, w: number, r: number, flat: number, reach: number, t: number): Geo {
  const P: Array<[number, number]> = [], Q: Array<[number, number]> = [], R = r + 0.006, S = R + t, n = 9;
  const a0 = Math.asin(Math.min(0.99, (flat + t * 0.5) / S));
  P.push([-reach, flat], [-reach, flat + t]);
  for (let i = 0; i <= n; i++) {
    const a = Math.PI - a0 - ((Math.PI - 2 * a0) * i) / n;
    P.push([Math.cos(a) * S, Math.max(flat + t, Math.sin(a) * S)]);
    if (Math.sin(a) * R > flat + 0.012) Q.push([Math.cos(a) * R, Math.sin(a) * R]);
  }
  P.push([reach, flat + t], [reach, flat], [Q[Q.length - 1][0], flat]);
  return profileExtrude([...P, ...Q.reverse(), [Q[Q.length - 1][0], flat] as [number, number]].reverse(), w, x, 0.004);
}

/** A bolt's square nut on its washer, its shank up (+y) at (x, y, z). */
function nut(x: number, y: number, z: number, out: Geo[], turn = 0.3) {
  const n = new THREE.CylinderGeometry(0.017, 0.019, 0.018, 4, 1);
  n.rotateY(turn);
  n.translate(x, y + 0.012, z);
  out.push(cyl(0.026, 0.025, 0.006, 10, x, y + 0.002, z), paint(n, 1.25, 1.25, 1.25), paint(cyl(0.008, 0.007, 0.014, 6, x, y + 0.027, z), 1.35, 1.35, 1.35));
}

/** The carriage it lies in: cut as the plain one is (`carriageGeos`), of timbers with worn edges, bound with iron that is bolted through. */
export function fineCarriage(ch: number, chain: boolean, r0: number, z0: number): Carriage {
  const wood: Geo[] = [], iron: Geo[] = [], C = carriageShape(ch, chain, z0);
  const { F, zRear, zFront, wrF, wrR, zWF, zWR, yT, yB, span, y1, y2, CX, CT } = C;
  // The cheeks, each step rounded over like a stair that has been climbed for years (from the front along the top and down to the back).
  const over = (z: number, y: number, r: number): Array<[number, number]> => [3, 2, 1, 0].map((i) => [z + r - Math.cos((i / 3) * (Math.PI / 2)) * r, y - r + Math.sin((i / 3) * (Math.PI / 2)) * r]);
  const cheek: Array<[number, number]> = [[zFront, yB], [zFront, yT - 0.06], [zFront - 0.02, yT - 0.018], [zFront - 0.06, yT], ...over(0.15, yT, 0.05), [0.15, y1], ...over(-0.3, y1, 0.05), [-0.3, y2], ...over(zRear + 0.22, y2, 0.05), [zRear + 0.22, yB + 0.1 * span], [zRear, yB + 0.1 * span], [zRear, yB]];
  for (const sx of [-1, 1]) wood.push(profileExtrude(cheek, CT, sx * CX, 0.009));
  wood.push(block(0.5, 0.13, 0.14, 0, yT - 0.2 * span - 0.04, 0.5), block(0.5, 0.12, 0.14, 0, y2 - 0.03, zRear + 0.2), block(0.92, 0.13, 0.15, 0, F + wrF, zWF), block(0.92, 0.12, 0.14, 0, F + wrR, zWR), block(0.5, 0.1, 0.5, 0, C.bedTop - 0.05, zWR + 0.02));
  // The trucks: discs sawn from a trunk, tyred, each on the rounded arm of its axletree with a pin through it.
  for (const sx of [-1, 1]) for (const [r, z] of [[wrF, zWF], [wrR, zWR]] as const) {
    const t = grain(new THREE.CylinderGeometry(r - 0.004, r - 0.004, 0.1, 22, 1), 1, 0.37 + sx * 0.11 + z);
    t.rotateZ(Math.PI / 2);
    t.translate(sx * 0.47, F + r, z);
    const tyre = new THREE.CylinderGeometry(r + 0.012, r + 0.012, 0.072, 22, 1, true), hub = new THREE.CylinderGeometry(0.052, 0.056, 0.035, 12, 1), arm = grain(new THREE.CylinderGeometry(0.036, 0.036, 0.09, 10, 1), 1, 0.6);
    for (const g of [tyre, hub, arm]) g.rotateZ(Math.PI / 2);
    tyre.translate(sx * 0.47, F + r, z);
    hub.translate(sx * 0.53, F + r, z);
    arm.translate(sx * 0.565, F + r, z);
    wood.push(t, arm);
    iron.push(paint(tyre, 0.95, 0.93, 0.9), hub, paint(box(0.014, 0.1, 0.02, sx * 0.585, F + r, z), 1.2, 1.2, 1.2));
  }
  const trR = r0 * 0.38;
  for (const sx of [-1, 1]) {
    // The strap over the trunnion, bolted down through the cheek; a plate under it.
    iron.push(box(CT + 0.012, 0.012, 0.5, sx * CX, yT + 0.005, 0.02 + 0.12), capSquare(sx * CX, CT - 0.012, trR, yT + 0.011, 0.215, 0.022));
    for (const z of [-0.178, 0.178]) nut(sx * CX, yT + 0.033, z, iron, 0.3 + z * 3);
    // Along the rest of the top edge and down the steps: straps let into the wood, with nails.
    for (const [z, y] of [[zFront - 0.17, yT], [zFront - 0.42, yT], [-0.12, y1], [zRear + 0.42, y2]] as const) {
      iron.push(box(CT + 0.014, 0.01, 0.055, sx * CX, y + 0.004, z));
      for (const dx of [-0.036, 0.036]) iron.push(paint(cyl(0.009, 0.004, 0.008, 6, sx * CX + dx, y + 0.012, z), 1.3, 1.3, 1.3));
    }
    // Bolts through the cheeks, on square washers, inside and out.
    for (const [z, top] of [[0.6, yT], [0.05, y1 + 0.02], [-0.12, y1], [zRear + 0.4, y2]] as const) for (const side of [-1, 1]) {
      const at = sx * CX + side * (CT / 2 + 0.004), y = (top + yB) / 2, b = cyl(0.016, 0.012, 0.016, 6, 0, 0, 0);
      b.rotateZ(-side * (Math.PI / 2));
      b.translate(at + side * 0.008, y, z);
      iron.push(box(0.008, 0.05, 0.05, at, y, z), paint(b, 1.25, 1.25, 1.25));
    }
  }
  // The quoin's bed has a rail either side for it to slide between.
  for (const sx of [-1, 1]) wood.push(block(0.03, 0.035, 0.46, sx * 0.175, C.bedTop + 0.012, zWR + 0.02, 0.005));
  return { wood, iron, bolts: ropeBolts(C, iron), bedTop: C.bedTop, quoinS: C.quoinS };
}

/** The quoin's handle: a turned knob on the thick end's back, for whoever kneels behind the breech to shift it. */
export function quoinHandle(): Geo[] {
  return [paint(rod(V(0, 0.4, -0.21), V(0, 0.4, -0.31), 0.014, 7), 1.2, 1.2, 1.2), paint(rod(V(0, 0.4, -0.3), V(0, 0.4, -0.35), 0.026, 8), 1.3, 1.3, 1.3)];
}

/**
 * The swivel you stand behind: an old breech loader, hooped like a barrel. Its charge lies in a chamber like a beer mug, set
 * in a trough behind the tube and driven home with a wedge that hangs on a chain so that nobody loses it.
 */
export function fineSwivel(s: BarrelSpec): { iron: Geo[]; wood: Geo[]; yoke: Geo[] } {
  const iron: Geo[] = [], { r1, z1 } = s, p = new Profile(), from = -0.13;
  const R = (z: number) => r1 * (1.16 - 0.14 * ((z - from) / (z1 - from)));
  p.at(0, from, 0.5).at(r1 * 1.5, from, 0.9).at(r1 * 1.58, from + 0.012, 1.3).at(r1 * 1.56, from + 0.052, 1.2).at(r1 * 1.44, from + 0.062, 0.8);
  // Hoops shrunk on hot, close together where the powder burns.
  for (const z of [0.0, 0.1, 0.24, 0.4, 0.57, 0.74, 0.9]) p.at(R(z), z - 0.024, 0.55).at(R(z) + 0.011, z - 0.02, 1.1).at(R(z) + 0.013, z, 1.3).at(R(z) + 0.011, z + 0.02, 1.1).at(R(z), z + 0.024, 0.55);
  p.at(R(z1), z1 - 0.075, 0.6).at(r1 * 1.36, z1 - 0.055, 1.15).at(r1 * 1.5, z1 - 0.03, 1.3).at(r1 * 1.44, z1 - 0.006, 1.25).at(r1 * 1.2, z1, 1).at(boreRadius(s), z1, 0.5);
  const tube = turned(p.pts, 20);
  tube.deleteAttribute("aDeco");
  iron.push(tube);
  const bore = new THREE.CircleGeometry(boreRadius(s), 14);
  bore.translate(0, 0, z1 + 0.001);
  iron.push(paint(bore, 0.01, 0.01, 0.01));
  // The trough: two straps from the tube back to a cheek of iron, a bar under them.
  const back = -0.47;
  for (const sx of [-1, 1]) iron.push(paint(block(0.014, 0.062, from - back + 0.05, sx * 0.082, 0, (from + back) / 2 + 0.02, 0.003, 1.35), 1, 1, 1));
  iron.push(block(0.18, 0.1, 0.03, 0, 0, back, 0.005, 1.35), box(0.05, 0.016, from - back, 0, -0.056, (from + back) / 2));
  // The chamber, its neck in the tube, its handle stood up to the right hand; its touch hole.
  const mug = new Profile();
  for (const [r, z, t] of [[0, -0.375, 1], [0.05, -0.375, 1.15], [0.057, -0.368, 1.35], [0.057, -0.35, 1.25], [0.051, -0.345, 0.6], [0.051, -0.2, 0.95], [0.057, -0.195, 1.3], [0.057, -0.176, 1.25], [0.048, -0.168, 0.7], [0.04, -0.125, 0.8]] as const) mug.at(r, z, t);
  const cup = turned(mug.pts, 16);
  cup.deleteAttribute("aDeco");
  iron.push(cup);
  const grip = new THREE.TorusGeometry(0.062, 0.0085, 6, 12, Math.PI);
  grip.rotateY(Math.PI / 2);
  grip.rotateZ(0.5);
  grip.translate(-0.03, 0.042, -0.27);
  iron.push(paint(grip, 1.35, 1.35, 1.35), cyl(0.012, 0.01, 0.01, 8, 0, 0.053, -0.19), paint(cyl(0.004, 0.004, 0.002, 6, 0, 0.0585, -0.19), 0.02, 0.02, 0.02));
  // The wedge, driven in from the left across the back of it, and the chain it hangs by.
  const wedge = block(0.27, 0.044, 0.05, 0.025, 0.004, -0.415, 0.004, 1.4);
  iron.push(wedge);
  for (let i = 0; i < 9; i++) {
    const u = i / 8, l = new THREE.TorusGeometry(0.0125, 0.0035, 4, 8);
    l.scale(0.75, 1.15, 1);
    if (i % 2) l.rotateY(Math.PI / 2);
    l.rotateZ(1.2 - u * 2.2);
    l.translate(0.158 - u * 0.062, -0.006 - Math.sin(u * Math.PI) * 0.062 - u * 0.03, -0.415 + u * 0.05);
    iron.push(paint(l, 1.15, 1.15, 1.15));
  }
  // The tail one swings it by, bent down a little to the hand, with a grip of ash at its end.
  const T = [V(0, 0, back), V(0, -0.012, -0.66), V(0, -0.045, -0.83), V(0, -0.085, -0.93)];
  for (let i = 0; i + 1 < T.length; i++) iron.push(rod(T[i], T[i + 1], 0.0155 - i * 0.001, 8));
  const wood = [paint(rod(V(0, -0.078, -0.915), V(0, -0.142, -1.07), 0.026, 10), 1.12, 1.06, 0.98), paint(new THREE.SphereGeometry(0.034, 10, 8).translate(0, -0.146, -1.08), 1.2, 1.12, 1.02)];
  // A bead to lay it by.
  iron.push(paint(new THREE.SphereGeometry(0.009, 7, 6).translate(0, r1 * 1.5 + 0.007, z1 - 0.03), 1.4, 1.4, 1.4));

  // The fork it swings in: two arms bent up from one stem, capped over the trunnions, on a collar round the post's head.
  const yoke: Geo[] = [];
  const tr = new THREE.CylinderGeometry(0.02, 0.02, 0.3, 10, 1);
  tr.rotateZ(Math.PI / 2);
  iron.push(tr);
  for (const sx of [-1, 1]) {
    const A = [V(0, -0.2, 0), V(sx * 0.075, -0.178, 0), V(sx * 0.118, -0.125, 0), V(sx * 0.124, -0.02, 0)];
    for (let i = 0; i + 1 < A.length; i++) yoke.push(rod(A[i], A[i + 1], 0.019 - i * 0.001, 8));
    const eye = new THREE.TorusGeometry(0.029, 0.011, 6, 12);
    eye.rotateY(Math.PI / 2);
    eye.translate(sx * 0.124, 0, 0);
    yoke.push(paint(eye, 1.25, 1.25, 1.25));
  }
  yoke.push(cyl(0.024, 0.021, 0.07, 10, 0, -0.215, 0), paint(cyl(0.118, 0.118, 0.055, 16, 0, -0.262, 0), 1.05, 1.05, 1.05), cyl(0.112, 0.105, 0.012, 16, 0, -0.232, 0));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + 0.3;
    yoke.push(paint(new THREE.SphereGeometry(0.0085, 6, 5).translate(Math.sin(a) * 0.118, -0.262, Math.cos(a) * 0.118), 1.35, 1.35, 1.35));
  }
  return { iron, wood, yoke };
}
