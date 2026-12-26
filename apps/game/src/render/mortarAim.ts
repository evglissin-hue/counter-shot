// The mortar's marks on the ground (after M5; the owner found the old top-down
// observer view weird). The bearing: dashes along the ground in the direction
// the mortar points, from its nearest range to its farthest. The charge ring:
// where the shell would come down as the charge builds, a soft patch about
// the size of the shell's scatter (in still air with the standard aim help:
// reading the wind is the gunner's job), or a sharp ring with the burst's
// reach with the easy aim help. Pale over a dark outline (readability rule 4),
// and laid as gunners lay such marks: lime strewn on the turf by hand, thick
// here and thin there, ragged at its edges. Render only: the page works out
// where everything goes.

import * as THREE from "three/webgpu";
import { abs, float, length, max, positionWorld, smoothstep, texture, uniform, uv, vec2 } from "three/tsl";
import { getNoiseTexture } from "./noiseTexture";
import type { N } from "./tslUtils";

/** Lime, and the dark that holds it against pale ground. */
const LIME = 0xf4f2e8, DARK = 0x07090b;

/** Dashes along the bearing: this long, this far apart (m). */
const DASH = 2.2;
const EVERY = 5;
const MAX_DASHES = 48;
/** The wind mark's radius (m). */
const WIND_RING = 1.3;
/** Phase 5: points along the line where a weight throws, and how far to either side of the bearing it runs (rad). */
const REACH_POINTS = 41;
const REACH_HALF = 0.13;

/** How thick the lime lies at a place on the ground (0..1). From far off it is even. */
function strewn(): N {
  const at: N = vec2(positionWorld.x, positionWorld.z), n = getNoiseTexture();
  return texture(n, at.mul(0.47)).g.mul(0.6).add(texture(n, at.mul(1.9)).g.mul(0.4));
}

/** A mark lying flat. `ragged`: it is lime; `edge` (0 along its middle to 1 at its sides), where its shape has one, is where it runs out. */
function flatMaterial(hex: number, opacity: number, ragged = false, edge: N | null = null): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial();
  m.color = new THREE.Color(hex);
  m.transparent = true;
  m.opacity = opacity;
  if (ragged) {
    const lies = strewn(), thick: N = smoothstep(0.26, 0.56, lies).mul(0.5).add(0.5);
    m.opacityNode = (edge ? thick.mul(float(1).sub(smoothstep(0.6, 1.0, edge.add(lies.sub(0.5).mul(1.1))))) : thick).mul(opacity);
  }
  m.depthWrite = false;
  m.fog = false;
  m.side = THREE.DoubleSide;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -4;
  m.polygonOffsetUnits = -4;
  return m;
}

export class MortarAim {
  readonly root = new THREE.Group();
  private dashGeo = new THREE.BufferGeometry();
  private dashPos = new Float32Array(MAX_DASHES * 4 * 3);
  /** The bearing the dashes were last laid for (they are rebuilt only when it changes). */
  private laid = { shown: false, x: 0, z: 0, dx: 0, dz: 0, near: 0, far: 0 };
  private dashes: THREE.Mesh[] = [];
  private ring = new THREE.Group();
  private soft: THREE.Mesh;
  private sharp = new THREE.Group();
  private softOpacity = uniform(0.75);
  /**
   * An upright mark over the ring, facing the camera and drawn over walls: a
   * ring lying on a keep's roof is seen edge on from the spotter, behind its
   * battlements. It keeps about the same size on screen.
   */
  private pin = new THREE.Group();
  /** 3.5: with the spotter's tower, a fainter ring where the shell would come down in the wind, and a short line to it from the still-air ring. */
  private windRing = new THREE.Group();
  private windLine!: THREE.Mesh;
  private windLinePos = new Float32Array(12);
  /** Phase 5: a trebuchet's reach: a chalk line across the field, up the walls and over them, where what is in the box throws; what lies behind something shows through it, faintly. */
  private reachGeo = [new THREE.BufferGeometry(), new THREE.BufferGeometry()];
  private reachPos = [new Float32Array((REACH_POINTS + 2) * 2 * 3), new Float32Array((REACH_POINTS + 2) * 2 * 3)];
  private reach: THREE.Mesh[] = [];
  private reached = { shown: false, x: 0, z: 0, dx: 0, dz: 0, far: 0, wait: 0 };
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];

  constructor() {
    this.root.name = "mortar-aim";
    // The bearing: quads, two triangles each, rebuilt when the mortar turns (a few dozen vertices).
    const idx: number[] = [];
    for (let i = 0; i < MAX_DASHES; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    this.dashGeo.setIndex(idx);
    this.dashGeo.setAttribute("position", new THREE.BufferAttribute(this.dashPos, 3));
    // Across each dash and along it, 0 to 1.
    const du = new Float32Array(MAX_DASHES * 4 * 2);
    for (let i = 0; i < MAX_DASHES; i++) du.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
    this.dashGeo.setAttribute("uv", new THREE.BufferAttribute(du, 2));
    this.dashGeo.setDrawRange(0, 0);
    const under = flatMaterial(DARK, 0.3);
    const p: N = uv(), over = flatMaterial(LIME, 0.62, true, max(abs(p.x.mul(2).sub(1)), abs(p.y.mul(2).sub(1)).mul(1.02)));
    this.mats.push(under, over);
    // The dark outline is the same strip drawn first, a touch lower: it shows as an edge where the ground is lit.
    const a = new THREE.Mesh(this.dashGeo, under);
    a.renderOrder = 20;
    a.scale.set(1, 1, 1);
    const b = new THREE.Mesh(this.dashGeo, over);
    b.renderOrder = 21;
    b.position.y = 0.03;
    this.dashes.push(a, b);
    this.root.add(a, b);
    this.geos.push(this.dashGeo);

    // The soft patch: a disc that fades out to its edge.
    const disc = new THREE.CircleGeometry(1, 48);
    disc.rotateX(-Math.PI / 2);
    this.geos.push(disc);
    const softMat = new THREE.MeshBasicNodeMaterial();
    softMat.color = new THREE.Color(LIME);
    softMat.transparent = true;
    softMat.depthWrite = false;
    softMat.fog = false;
    softMat.polygonOffset = true;
    softMat.polygonOffsetFactor = -4;
    softMat.polygonOffsetUnits = -4;
    const r: N = length(uv().sub(vec2(0.5, 0.5))).mul(2);
    // Brightest in a band just inside the edge, faint in the middle: "about here", not a bullseye.
    softMat.opacityNode = smoothstep(float(1.0), float(0.82), r).mul(smoothstep(float(0.2), float(0.8), r).mul(0.75).add(0.25)).mul(smoothstep(0.24, 0.6, strewn()).mul(0.6).add(0.6)).mul(this.softOpacity);
    this.mats.push(softMat);
    this.soft = new THREE.Mesh(disc, softMat);
    this.soft.renderOrder = 22;
    this.ring.add(this.soft);

    // The sharp ring (easy aim help): the burst's reach, an outline and a dot.
    const ringGeo = (r0: number, r1: number) => {
      const g = new THREE.RingGeometry(r0, r1, 72, 1);
      g.rotateX(-Math.PI / 2);
      this.geos.push(g);
      return g;
    };
    const dark = flatMaterial(DARK, 0.6), light = flatMaterial(LIME, 1, true), dot = flatMaterial(LIME, 0.95);
    this.mats.push(dark, light, dot);
    const m1 = new THREE.Mesh(ringGeo(0.95, 1.0), dark);
    const m2 = new THREE.Mesh(ringGeo(0.965, 0.99), light);
    const m3 = new THREE.Mesh(ringGeo(0, 0.05), dot);
    m1.renderOrder = 21;
    m2.renderOrder = 22;
    m3.renderOrder = 22;
    this.sharp.add(m1, m2, m3);
    this.ring.add(this.sharp);
    this.ring.visible = false;
    this.root.add(this.ring);

    // The pin: a small open circle and a stem down to the ring, pale over a dark edge, never hidden.
    const onTop = (hex: number, opacity: number) => {
      const m = new THREE.MeshBasicNodeMaterial();
      m.color = new THREE.Color(hex);
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
      m.depthTest = false;
      m.fog = false;
      this.mats.push(m);
      return m;
    };
    const darkTop = onTop(DARK, 0.6), lightTop = onTop(LIME, 0.95);
    const circle = (r0: number, r1: number) => {
      const g = new THREE.RingGeometry(r0, r1, 40, 1);
      g.translate(0, 1.6, 0);
      this.geos.push(g);
      return g;
    };
    const stem = (w: number) => {
      const g = new THREE.PlaneGeometry(w, 1.0);
      g.translate(0, 0.5, 0);
      this.geos.push(g);
      return g;
    };
    const parts: Array<[THREE.BufferGeometry, THREE.Material, number]> = [
      [circle(0.36, 0.6), darkTop, 30],
      [stem(0.16), darkTop, 30],
      [circle(0.42, 0.54), lightTop, 31],
      [stem(0.06), lightTop, 31],
    ];
    for (const [g, m, order] of parts) {
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      this.pin.add(mesh);
    }
    this.pin.visible = false;
    this.root.add(this.pin);

    // The wind ring: the sharp ring's shape, fainter, and a thin line from the still-air ring.
    const wDark = flatMaterial(DARK, 0.3), wLight = flatMaterial(LIME, 0.62, true), wLine = flatMaterial(LIME, 0.5, true);
    this.mats.push(wDark, wLight, wLine);
    const wGeo = (r0: number, r1: number) => {
      const g = new THREE.RingGeometry(r0, r1, 72, 1);
      g.rotateX(-Math.PI / 2);
      this.geos.push(g);
      return g;
    };
    const w1 = new THREE.Mesh(wGeo(0.9, 1.0), wDark), w2 = new THREE.Mesh(wGeo(0.93, 0.98), wLight), w3 = new THREE.Mesh(wGeo(0, 0.12), wLight);
    w1.renderOrder = 21;
    w2.renderOrder = 22;
    w3.renderOrder = 22;
    this.windRing.add(w1, w2, w3);
    this.windRing.visible = false;
    this.root.add(this.windRing);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setIndex([0, 1, 2, 2, 1, 3]);
    lineGeo.setAttribute("position", new THREE.BufferAttribute(this.windLinePos, 3));
    this.geos.push(lineGeo);
    this.windLine = new THREE.Mesh(lineGeo, wLine);
    this.windLine.renderOrder = 22;
    this.windLine.frustumCulled = false;
    this.windLine.visible = false;
    this.root.add(this.windLine);

    const ri: number[] = [];
    for (let i = 0; i < REACH_POINTS - 1; i++) ri.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    ri.push(REACH_POINTS * 2, REACH_POINTS * 2 + 1, REACH_POINTS * 2 + 2, REACH_POINTS * 2 + 2, REACH_POINTS * 2 + 1, REACH_POINTS * 2 + 3);
    this.reachGeo.forEach((g, i) => {
      g.setIndex(ri);
      g.setAttribute("position", new THREE.BufferAttribute(this.reachPos[i], 3));
      this.geos.push(g);
    });
    // Chalk over a dark edge; behind a wall the same, fainter.
    const edge = flatMaterial(DARK, 0.5), seen = flatMaterial(0xfff3cf, 1), hidEdge = flatMaterial(DARK, 0.28), hid = flatMaterial(0xfff3cf, 0.5);
    hid.depthTest = hidEdge.depthTest = false;
    this.mats.push(edge, seen, hidEdge, hid);
    for (const [m, order, wide] of [[hidEdge, 20, 1], [hid, 21, 0], [edge, 22, 1], [seen, 23, 0]] as const) {
      const mesh = new THREE.Mesh(this.reachGeo[wide], m);
      mesh.renderOrder = order;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.reach.push(mesh);
      this.root.add(mesh);
    }
  }

  /** Phase 5: the line `far` metres out from (x, z) about the unit direction (dx, dz), lying on whatever stands there (`top`). Null hides it. */
  setReach(r: { x: number; z: number; dx: number; dz: number; far: number } | null, top: (x: number, z: number) => number) {
    const L = this.reached;
    for (const m of this.reach) m.visible = !!r;
    if (!r) {
      L.shown = false;
      return;
    }
    // Laid again when it moves, and now and then for what has come down since.
    if (L.shown && L.x === r.x && L.z === r.z && Math.abs(L.dx - r.dx) < 1e-4 && Math.abs(L.dz - r.dz) < 1e-4 && Math.abs(L.far - r.far) < 0.1 && --L.wait > 0) return;
    Object.assign(L, { shown: true, x: r.x, z: r.z, dx: r.dx, dz: r.dz, far: r.far, wait: 40 });
    // It stands up like a rope on stakes (lying flat it was thinner than a hair from where the gunner stands), about as thick on
    // the screen however far off, with a taller stake in the middle: that way, that far.
    const [p, q] = this.reachPos, h = 0.1 + r.far * 0.0052, e = 0.03 + r.far * 0.0017, mid = (REACH_POINTS - 1) / 2;
    for (let i = 0; i < REACH_POINTS; i++) {
      const a = (i / (REACH_POINTS - 1) - 0.5) * 2 * REACH_HALF, c = Math.cos(a), s = Math.sin(a);
      const ux = r.dx * c + r.dz * s, uz = r.dz * c - r.dx * s;
      const x = r.x + ux * r.far, z = r.z + uz * r.far, y = top(x, z) + 0.12 + e;
      p.set([x, y, z, x, y + h, z], i * 6);
      q.set([x + ux * 0.05, y - e, z + uz * 0.05, x + ux * 0.05, y + h + e, z + uz * 0.05], i * 6);
      if (i !== mid) continue;
      const sx = r.dz * h * 0.42, sz = -r.dx * h * 0.42, k = REACH_POINTS * 6, f = 1 + e / h;
      p.set([x - sx, y, z - sz, x + sx, y, z + sz, x - sx, y + h * 3.4, z - sz, x + sx, y + h * 3.4, z + sz], k);
      q.set([x - sx * f, y - e, z - sz * f, x + sx * f, y - e, z + sz * f, x - sx * f, y + h * 3.4 + e, z - sz * f, x + sx * f, y + h * 3.4 + e, z + sz * f], k);
    }
    for (const g of this.reachGeo) (g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  }

  /**
   * The wind mark at `p` (null hides it): a small ring with a dot, the point the shell would reach in the wind now (the
   * soft patch is "about here"; this is where the wind puts it), with a short line to it from `from`, the still-air ring.
   * The line is drawn only when the wind moves the shell by more than a ring's width or two.
   */
  setWind(p: { x: number; y: number; z: number } | null, from: { x: number; y: number; z: number } | null) {
    this.windRing.visible = !!p;
    this.windLine.visible = false;
    if (!p || !from) {
      this.windRing.visible = false;
      return;
    }
    const radius = WIND_RING;
    this.windRing.position.set(p.x, p.y + 0.12, p.z);
    this.windRing.scale.setScalar(radius);
    const dx = p.x - from.x, dz = p.z - from.z, len = Math.hypot(dx, dz);
    if (len < radius * 2.5) return;
    // A strip between the two rings' edges, flat on the ground.
    const ux = dx / len, uz = dz / len, rx = -uz * 0.09, rz = ux * 0.09;
    const ax = from.x + ux * radius, az = from.z + uz * radius, bx = p.x - ux * radius, bz = p.z - uz * radius;
    const ay = from.y + 0.14, by = p.y + 0.14;
    this.windLinePos.set([ax - rx, ay, az - rz, ax + rx, ay, az + rz, bx - rx, by, bz - rz, bx + rx, by, bz + rz]);
    (this.windLine.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    this.windLine.visible = true;
  }

  /** Each frame: the pin faces the camera and keeps about the same size on screen. */
  update(camera: THREE.Camera) {
    if (!this.pin.visible) return;
    this.pin.quaternion.copy(camera.quaternion);
    const d = this.pin.position.distanceTo(camera.position);
    this.pin.scale.setScalar(Math.max(0.35, d * 0.012));
  }

  /**
   * The bearing: from (x0, z0) along the unit direction (dx, dz), dashes from
   * `near` to `far` metres out, lying on the ground (height(x, z)). Null hides it.
   */
  setBearing(b: { x: number; z: number; dx: number; dz: number; near: number; far: number } | null, height: (x: number, z: number) => number) {
    // Called every frame: rebuilt only when the bearing (or its range) changes.
    const L = this.laid;
    if (!b) {
      if (L.shown) this.dashGeo.setDrawRange(0, 0);
      L.shown = false;
      return;
    }
    if (L.shown && L.x === b.x && L.z === b.z && Math.abs(L.dx - b.dx) < 1e-5 && Math.abs(L.dz - b.dz) < 1e-5 && Math.abs(L.near - b.near) < 0.05 && L.far === b.far) return;
    Object.assign(L, { shown: true, x: b.x, z: b.z, dx: b.dx, dz: b.dz, near: b.near, far: b.far });
    const p = this.dashPos;
    const rx = -b.dz, rz = b.dx; // across the bearing
    let n = 0;
    for (let d = b.near; d + DASH <= b.far && n < MAX_DASHES; d += EVERY) {
      // Wider farther out, so a dash at the enemy keep still reads.
      const w0 = 0.07 + d * 0.0042, w1 = 0.07 + (d + DASH) * 0.0042;
      const ax = b.x + b.dx * d, az = b.z + b.dz * d, bx = b.x + b.dx * (d + DASH), bz = b.z + b.dz * (d + DASH);
      const ay = height(ax, az) + 0.12, by = height(bx, bz) + 0.12;
      const o = n * 12;
      p[o] = ax - rx * w0;
      p[o + 1] = ay;
      p[o + 2] = az - rz * w0;
      p[o + 3] = ax + rx * w0;
      p[o + 4] = ay;
      p[o + 5] = az + rz * w0;
      p[o + 6] = bx - rx * w1;
      p[o + 7] = by;
      p[o + 8] = bz - rz * w1;
      p[o + 9] = bx + rx * w1;
      p[o + 10] = by;
      p[o + 11] = bz + rz * w1;
      n++;
    }
    (this.dashGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    this.dashGeo.setDrawRange(0, n * 6);
    this.dashGeo.computeBoundingSphere();
  }

  /** The charge ring at a point (null hides it): soft (standard aim help) or sharp with the burst's reach (easy). */
  setRing(p: { x: number; y: number; z: number } | null, radius: number, soft: boolean) {
    this.ring.visible = !!p;
    this.pin.visible = !!p;
    if (!p) return;
    this.pin.position.set(p.x, p.y + 0.12, p.z);
    this.ring.position.set(p.x, p.y + 0.12, p.z);
    this.ring.scale.setScalar(radius);
    this.soft.visible = soft;
    this.sharp.visible = !soft;
  }

  dispose() {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
