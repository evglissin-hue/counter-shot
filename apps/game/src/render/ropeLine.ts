// A harpoon's rope (5.5): from the drum between the rails of the stock to the
// eye under its nose, and from there to wherever the dart is. Slack it hangs in
// a curve and lies on the grass; the harder they wind the straighter it is, and
// near what it bears it shivers from end to end, sheds the wet, and lets its
// strands go one after the other at the near end, where the gunner has them
// before his nose. Parted, the near half comes back at us like a whip and falls,
// and the far half drops from the dart. One mesh for all of it, its points laid
// afresh every frame; thick and thin, it is never drawn finer than the eye can
// follow (ropeLine's own material). Render only.

import * as THREE from "three/webgpu";
import { attribute, cameraPosition, cameraProjectionMatrix, max, mix, normalGeometry, positionGeometry, positionWorld, smoothstep, varying, vec3 } from "three/tsl";
import { ropeMaterial } from "./gunMaterials";
import type { N } from "./tslUtils";

/** Points of the rope between the machine and the dart, inside the machine, and of the half that is left at the far end. */
const SPAN = 64, INNER = 4, FAR = 18;
/** Strands that come loose at the near end, and the points of each; drops of wet and flecks of hemp in the air at once. */
const STRANDS = 24, CURL = 9, DROPS = 44;
const SIDES = 6, RING = SIDES + 1;
/** How thick it is (m), a strand of it, and the least it is drawn: half its width, as a share of the picture's height. */
export const ROPE_R = 0.033;
const STRAND_R = 0.0068, DROP_R = 0.0055, LEAST = 0.00082;
/** How many steps a second a loose half is moved in. */
const STEP = 1 / 90;

const wave = (a: number, b: number) => {
  const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** The guns' own rope, drawn round a middle line: as thick as it is, or as a far eye needs; dark against the sky and pale before a wood. */
export function lineMaterial(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = ropeMaterial(noise);
  m.name = "harpoon-rope";
  const r: N = attribute("aThick", "float"), off: N = positionGeometry.sub(cameraPosition).length(), focal: N = (cameraProjectionMatrix as N).element(1).y;
  const least: N = off.mul(2).div(focal).mul(LEAST).mul(r.div(ROPE_R));
  m.positionNode = positionGeometry.add(normalGeometry.mul(max(r, least)));
  (m as THREE.MeshStandardNodeMaterial & { castShadowPositionNode: N }).castShadowPositionNode = positionGeometry.add(normalGeometry.mul(r.mul(1.2)));
  const far: N = varying(smoothstep(12, 45, off), "vRopeFar"), up: N = positionWorld.sub(cameraPosition).normalize().y;
  const against: N = mix(vec3(1.3, 1.24, 1.12), vec3(0.34, 0.32, 0.3), smoothstep(0.035, 0.1, up));
  m.colorNode = (m.colorNode as N).mul(mix(vec3(1), against, far));
  m.emissiveNode = (m.emissiveNode as N).mul(mix(vec3(1), against, far));
  return m;
}

/** A length of rope that nobody holds at one end or the other: points, and where they were a moment ago. */
class Loose {
  readonly p: Float32Array;
  private was: Float32Array;
  private rest = 0;
  long = 0;
  on = false;

  constructor(readonly n: number) {
    this.p = new Float32Array(n * 3);
    this.was = new Float32Array(n * 3);
  }

  /** It is let go as it lies between a and b; `back`: how fast (m/s) its far end flies towards a. */
  let(a: THREE.Vector3, b: THREE.Vector3, sag: number, back: number, which: number) {
    const n = this.n, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), o = i * 3, k = back * u * u * STEP, up = back * 0.16 * u * Math.sin(u * 9 + which) * STEP, side = back * 0.1 * u * Math.sin(u * 7 + which * 2.1) * STEP;
      this.p[o] = a.x + dx * u;
      this.p[o + 1] = a.y + dy * u - 4 * sag * u * (1 - u);
      this.p[o + 2] = a.z + dz * u;
      this.was[o] = this.p[o] + (dx / d) * k + (dz / d) * side;
      this.was[o + 1] = this.p[o + 1] + (dy / d) * k - up;
      this.was[o + 2] = this.p[o + 2] + (dz / d) * k - (dx / d) * side;
    }
    this.rest = 0;
    this.long = d * 1.02;
    this.on = true;
  }

  /** A moment of it, its first point held at a; `long`: how much of it there still is. */
  move(dt: number, a: THREE.Vector3, long: number, groundAt: (x: number, z: number) => number) {
    this.rest = Math.min(0.1, this.rest + dt);
    const P = this.p, W = this.was, n = this.n, seg = Math.max(0.01, long / (n - 1));
    while (this.rest >= STEP) {
      this.rest -= STEP;
      for (let i = 1; i < n; i++) {
        const o = i * 3, low = P[o + 1] - groundAt(P[o], P[o + 2]) < 0.07, drag = low ? 0.9 : 0.992;
        for (let c = 0; c < 3; c++) {
          const v = (P[o + c] - W[o + c]) * drag;
          W[o + c] = P[o + c];
          P[o + c] += v - (c === 1 ? 9.81 * STEP * STEP : 0);
        }
      }
      for (let it = 0; it < 7; it++) {
        P[0] = a.x;
        P[1] = a.y;
        P[2] = a.z;
        for (let i = 0; i < n - 1; i++) {
          const q = i * 3, r = q + 3, dx = P[r] - P[q], dy = P[r + 1] - P[q + 1], dz = P[r + 2] - P[q + 2], d = Math.hypot(dx, dy, dz) + 1e-6;
          if (d <= seg) continue;
          const g = (d - seg) / d, wa = i === 0 ? 0 : 0.5, wb = 1 - wa;
          P[q] += dx * g * wa;
          P[q + 1] += dy * g * wa;
          P[q + 2] += dz * g * wa;
          P[r] -= dx * g * wb;
          P[r + 1] -= dy * g * wb;
          P[r + 2] -= dz * g * wb;
        }
      }
      for (let i = 1; i < n; i++) {
        const o = i * 3, g = groundAt(P[o], P[o + 2]) + 0.035;
        if (P[o + 1] < g) P[o + 1] = g;
      }
    }
  }
}

/** How a rope is at a moment. */
export interface RopeLay {
  /** Where it comes off the drum, where it goes in between the rails, and the eye under the nose (world). */
  drum: THREE.Vector3;
  throat: THREE.Vector3;
  eye: THREE.Vector3;
  /** Where the dart has it (null: it lies on its drum). */
  ring: THREE.Vector3 | null;
  /** How deep it hangs in the middle (m), how wide it shivers (m), how much of it is gone (0 to 1). */
  sag: number;
  hum: number;
  gone: number;
  /** It is running out behind the dart (0 to 1: how much it still wavers), and how hard something has just let go of it (1, dying away). */
  runs: number;
  whip: number;
  /** What it throws off now: so many drops and flecks a second. */
  sheds: number;
}

export class RopeLine {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.BufferGeometry();
  private pos: Float32Array;
  private nor: Float32Array;
  private thick: Float32Array;
  private line = new Float32Array((INNER + SPAN) * 3);
  private curl = new Float32Array(CURL * 3);
  /** Each drop: where it is, how fast, and how long it has still to fall (s). */
  private drops = new Float32Array(DROPS * 7);
  private nextDrop = 0;
  private owed = 0;
  private cast = 0;
  private near = new Loose(30);
  private far = new Loose(FAR);
  private held = new THREE.Vector3();
  /** Since when the half at the far end has hung there (s), and how long the near half was when it parted. */
  private left = 0;
  private cut = 1;
  private t = new THREE.Vector3();
  private u = new THREE.Vector3();
  private v = new THREE.Vector3();

  constructor(material: THREE.Material, private groundAt: (x: number, z: number) => number) {
    const rings = INNER + SPAN + FAR, n = rings * RING + STRANDS * CURL * 4 + DROPS * 8, col = new Float32Array(n * 3), lay = new Float32Array(n * 4), idx: number[] = [];
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    this.thick = new Float32Array(n);
    const tube = (from: number, count: number, sides: number, tone: number) => {
      for (let i = 0; i < count; i++) for (let k = 0; k <= sides; k++) {
        const o = from + i * (sides + 1) + k;
        col.set([tone, tone * 0.98, tone * 0.93], o * 3);
        lay.set([0.01 + i * 0.5, k / sides, 0, 0], o * 4);
        if (i < count - 1 && k < sides) idx.push(o, o + 1, o + sides + 1, o + 1, o + sides + 2, o + sides + 1);
      }
    };
    tube(0, INNER + SPAN, SIDES, 1);
    tube((INNER + SPAN) * RING, FAR, SIDES, 0.95);
    for (let s = 0; s < STRANDS; s++) tube(rings * RING + s * CURL * 4, CURL, 3, 1.25 + (s % 3) * 0.1);
    for (let s = 0; s < DROPS; s++) tube(rings * RING + STRANDS * CURL * 4 + s * 8, 2, 3, s % 3 ? 2.4 : 1.3);
    const dyn = (name: string, a: Float32Array, size: number) => {
      const b = new THREE.BufferAttribute(a, size);
      b.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, b);
    };
    dyn("position", this.pos, 3);
    dyn("normal", this.nor, 3);
    dyn("aThick", this.thick, 1);
    this.geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    dyn("aGrain", lay, 4);
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.name = "harpoon-rope";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** It has parted, between `eye` and where the dart has it: each half goes its own way. */
  part(eye: THREE.Vector3, ring: THREE.Vector3, sag: number, strain: number) {
    const at = 0.16 + 0.2 * wave(eye.x + ring.x, ring.z), mid = this.t.lerpVectors(eye, ring, at).clone();
    mid.y -= 4 * sag * at * (1 - at);
    this.near.let(eye, mid, 0, 20 + 46 * strain, ring.z);
    this.held.copy(ring);
    this.far.let(ring, mid, sag * 0.5, 9 + 20 * strain, ring.x);
    this.cut = this.near.long;
    this.left = 0;
  }

  /** Nothing of an older rope is about any more. */
  clear() {
    this.near.on = this.far.on = false;
  }

  get parted(): boolean {
    return this.near.on;
  }

  /** Lay it: `home`: of a parted rope, how much of the near half is still out (0 to 1). */
  update(dt: number, now: number, s: RopeLay, home: number) {
    const L = this.line;
    L.set([s.drum.x, s.drum.y, s.drum.z], 0);
    L.set([(s.drum.x + s.throat.x * 2) / 3, (s.drum.y + s.throat.y * 2) / 3, (s.drum.z + s.throat.z * 2) / 3], 3);
    L.set([s.throat.x, s.throat.y, s.throat.z], 6);
    L.set([(s.throat.x + s.eye.x) / 2, (s.throat.y + s.eye.y) / 2, (s.throat.z + s.eye.z) / 2], 9);
    let count = INNER + SPAN;
    if (this.near.on) {
      if (home <= 0.02) this.near.on = false;
      else {
        this.near.move(dt, s.eye, this.cut * home, this.groundAt);
        const P = this.near.p, n = this.near.n;
        for (let i = 0; i < SPAN; i++) {
          // (Its points run between the loose half's own.)
          const x = Math.min(n - 1.001, (i / (SPAN - 1)) * (n - 1)), k = Math.floor(x), f = x - k;
          for (let c = 0; c < 3; c++) L[(INNER + i) * 3 + c] = P[k * 3 + c] + (P[k * 3 + 3 + c] - P[k * 3 + c]) * f;
        }
      }
    }
    if (!this.near.on) {
      if (!s.ring) {
        count = INNER + 1;
        L.set([s.eye.x, s.eye.y, s.eye.z], INNER * 3);
      } else this.span(now, s.eye, s.ring, s);
    }
    this.skin(0, L, count, INNER + SPAN, s.gone);
    // The half the dart still has.
    if (this.far.on) {
      this.left += dt;
      this.far.move(dt, this.held, this.far.long, this.groundAt);
      if (this.left > 9) this.far.on = false;
    }
    this.skin((INNER + SPAN) * RING, this.far.p, this.far.on ? FAR : 0, FAR, 0);
    this.fray(now, s);
    this.wet(dt, s);
    for (const name of ["position", "normal", "aThick", "aGrain"]) (this.geo.attributes[name] as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Is the half at the far end still there, and where its dart sits. */
  get remains(): boolean {
    return this.far.on;
  }

  /** From the eye to the dart. */
  private span(now: number, a: THREE.Vector3, b: THREE.Vector3, s: RopeLay) {
    const L = this.line, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1, h = Math.hypot(dx, dz) || 1, sx = dz / h, sz = -dx / h;
    const n1 = Math.max(2, Math.round(d / 11)), n2 = Math.max(3, Math.round(d / 4.3));
    for (let i = 0; i < SPAN; i++) {
      // (Closer together near us.)
      const t = i / (SPAN - 1), u = t * (0.35 + 0.65 * t), o = (INNER + i) * 3, belly = 4 * u * (1 - u), ends = Math.min(1, Math.min(u, 1 - u) * d * 0.45);
      let x = a.x + dx * u, y = a.y + dy * u - s.sag * belly, z = a.z + dz * u, side = 0, lift = 0;
      if (s.hum > 1e-4) {
        // Two waves that stand in it, too quick to be followed: what one sees is that it is no line any more.
        side += s.hum * ends * (Math.sin(Math.PI * n2 * u) * Math.sin(now * 131 + 1) + 0.6 * Math.sin(Math.PI * n1 * u) * Math.sin(now * 83));
        lift += s.hum * ends * (Math.sin(Math.PI * n2 * u + 0.7) * Math.cos(now * 117) + 0.5 * Math.sin(Math.PI * n1 * u) * Math.cos(now * 71 + 2));
      }
      if (s.runs > 0) {
        const p = (u * d) / 5.2 - now * 7.5, w = s.runs * ends * 0.2;
        side += w * Math.sin(p);
        lift += w * 1.3 * Math.cos(p * 0.83 + 1) + s.runs * 0.02 * d * belly;
      }
      if (s.whip > 0.01) {
        // Let go of at the far end: it throws itself about, from there to us.
        const p = u * 15 + now * 34, w = s.whip * ends * (0.25 + 0.75 * u);
        lift += w * 0.9 * Math.sin(p);
        side += w * 0.55 * Math.sin(p * 0.71 + 2);
      }
      x += sx * side;
      z += sz * side;
      y += lift;
      const g = this.groundAt(x, z) + ROPE_R;
      if (y < g) {
        // On the grass it lies, a little this way and that.
        const lies = Math.min(1, (g - y) * 0.9) * 0.28 * Math.sin(u * d * 0.42 + b.x) * ends;
        x += sx * lies;
        z += sz * lies;
        y = this.groundAt(x, z) + ROPE_R;
      }
      L[o] = x;
      L[o + 1] = y;
      L[o + 2] = z;
    }
  }

  /** Put a skin round `count` of the points (of `of` that there is room for; the rest lie in the last). */
  private skin(from: number, P: Float32Array, count: number, of: number, gone: number) {
    let along = 0;
    const lay = this.geo.attributes.aGrain.array as Float32Array, t = this.t, u = this.u, v = this.v;
    for (let i = 0; i < of; i++) {
      const c = Math.min(i, Math.max(0, count - 1)) * 3, a = Math.max(0, Math.min(i, count - 1) - 1) * 3, b = Math.min(count - 1, i + 1) * 3, drawn = i < count && count > 1;
      if (drawn) {
        t.set(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]).normalize();
        if (i) along += Math.hypot(P[c] - P[c - 3], P[c + 1] - P[c - 2], P[c + 2] - P[c - 1]);
        u.crossVectors(t, Y);
        if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
        u.normalize();
        v.crossVectors(t, u).normalize();
      }
      // (Where its strands have gone it is thinner.)
      const r = drawn ? ROPE_R * (1 - 0.38 * gone * Math.max(0, 1 - Math.abs(along - 2.6) / 2.4)) : 0;
      for (let k = 0; k < RING; k++) {
        const o = from + i * RING + k, q = (k / SIDES) * Math.PI * 2, x = Math.cos(q), y = Math.sin(q);
        this.pos[o * 3] = P[c];
        this.pos[o * 3 + 1] = count ? P[c + 1] : -500;
        this.pos[o * 3 + 2] = P[c + 2];
        this.nor[o * 3] = u.x * x + v.x * y;
        this.nor[o * 3 + 1] = u.y * x + v.y * y;
        this.nor[o * 3 + 2] = u.z * x + v.z * y;
        this.thick[o] = r;
        lay[o * 4] = along + 0.01;
      }
    }
  }

  /** The strands that have gone, on the first few metres: each springs away from the rope and curls back on itself. */
  private fray(now: number, s: RopeLay) {
    const from = (INNER + SPAN + FAR) * RING, L = this.line, shown = s.ring || this.near.on, t = this.t, u = this.u, v = this.v;
    for (let k = 0; k < STRANDS; k++) {
      const begins = 0.06 + 0.9 * (k / STRANDS), out = shown ? Math.max(0, Math.min(1, (s.gone - begins) / 0.1)) : 0, C = this.curl;
      if (out > 0) {
        // Where on the rope it lets go, along the first five metres.
        const at = 0.16 + 3.9 * wave(k, 3) ** 1.5;
        let run = 0, i = INNER;
        while (i < INNER + SPAN - 2) {
          const l = Math.hypot(L[i * 3 + 3] - L[i * 3], L[i * 3 + 4] - L[i * 3 + 1], L[i * 3 + 5] - L[i * 3 + 2]);
          if (run + l >= at) break;
          run += l;
          i++;
        }
        t.set(L[i * 3 + 3] - L[i * 3], L[i * 3 + 4] - L[i * 3 + 1], L[i * 3 + 5] - L[i * 3 + 2]);
        const l = t.length() || 1, f = (at - run) / l, ox = L[i * 3] + t.x * f, oy = L[i * 3 + 1] + t.y * f, oz = L[i * 3 + 2] + t.z * f;
        t.multiplyScalar(1 / l);
        u.crossVectors(t, Y).normalize();
        v.crossVectors(t, u);
        const a = wave(k, 7) * 6.283, ca = Math.cos(a), sa = Math.sin(a), long = (0.26 + 0.5 * wave(k, 11)) * (0.35 + 0.65 * out), shake = (0.012 + 0.4 * s.hum) * Math.sin(now * 61 + k * 2.3), way = wave(k, 13) < 0.5 ? -1 : 1, twist = 5 + 6 * wave(k, 19), open = 0.3 + 0.5 * wave(k, 23);
        for (let j = 0; j < CURL; j++) {
          // (It peels off along the rope, and the lay it had is still in it: a loose corkscrew that hangs.)
          const w = j / (CURL - 1), fwd = way * long * w * (1 - 0.35 * w), off = long * open * w ** 1.6 + ROPE_R * 0.75, curl = 0.045 * w * out, c1 = curl * Math.cos(twist * w), c2 = curl * Math.sin(twist * w) + shake * w * w;
          for (let c = 0; c < 3; c++) {
            const T = c === 0 ? t.x : c === 1 ? t.y : t.z, U = c === 0 ? u.x : c === 1 ? u.y : u.z, W = c === 0 ? v.x : c === 1 ? v.y : v.z;
            C[j * 3 + c] = (c === 0 ? ox : c === 1 ? oy : oz) + T * (fwd + c1) + (U * ca + W * sa) * off + (U * sa - W * ca) * c2 - (c === 1 ? w * w * long * 0.42 : 0);
          }
        }
      }
      for (let j = 0; j < CURL; j++) {
        const a = Math.max(0, j - 1) * 3, b = Math.min(CURL - 1, j + 1) * 3, q = j * 3, thick = out > 0 ? STRAND_R * (1.3 - 0.9 * (j / (CURL - 1))) : 0;
        if (out > 0) {
          t.set(C[b] - C[a], C[b + 1] - C[a + 1], C[b + 2] - C[a + 2]).normalize();
          u.crossVectors(t, Y);
          if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
          u.normalize();
          v.crossVectors(t, u);
        }
        for (let m = 0; m < 4; m++) {
          const o = from + (k * CURL + j) * 4 + m, e = (m / 3) * Math.PI * 2, x = Math.cos(e), y = Math.sin(e);
          this.pos[o * 3] = out > 0 ? C[q] : s.eye.x;
          this.pos[o * 3 + 1] = out > 0 ? C[q + 1] : s.eye.y;
          this.pos[o * 3 + 2] = out > 0 ? C[q + 2] : s.eye.z;
          this.nor[o * 3] = u.x * x + v.x * y;
          this.nor[o * 3 + 1] = u.y * x + v.y * y;
          this.nor[o * 3 + 2] = u.z * x + v.z * y;
          this.thick[o] = thick;
        }
      }
    }
  }

  /** Wound hard it sheds: drops if it has been wetted, hemp if it has not. They fall. */
  private wet(dt: number, s: RopeLay) {
    const D = this.drops, L = this.line, from = (INNER + SPAN + FAR) * RING + STRANDS * CURL * 4, dice = () => wave(++this.cast, 17);
    if (dt > 0 && s.ring && !this.near.on) {
      for (this.owed = Math.min(DROPS / 2, this.owed + s.sheds * dt); this.owed >= 1; this.owed--) {
        // (Most of them where we can see them.)
        const i = INNER + Math.floor((SPAN - 2) * dice() ** 1.6), f = dice(), o = this.nextDrop * 7, a = i * 3;
        this.nextDrop = (this.nextDrop + 1) % DROPS;
        for (let c = 0; c < 3; c++) D[o + c] = L[a + c] + (L[a + 3 + c] - L[a + c]) * f;
        D[o + 3] = (dice() - 0.5) * 1.6;
        D[o + 4] = (dice() - 0.25) * 1.5;
        D[o + 5] = (dice() - 0.5) * 1.6;
        D[o + 6] = 0.35 + 0.35 * dice();
      }
    }
    for (let k = 0; k < DROPS; k++) {
      const o = k * 7, on = D[o + 6] > 0;
      if (on && dt > 0) {
        D[o + 6] -= dt;
        D[o + 4] -= 9.81 * dt;
        for (let c = 0; c < 3; c++) D[o + c] += D[o + 3 + c] * dt;
      }
      const v = Math.hypot(D[o + 3], D[o + 4], D[o + 5]) || 1, long = 0.018 + 0.016 * v;
      for (let e = 0; e < 2; e++) for (let m = 0; m < 4; m++) {
        const q = from + k * 8 + e * 4 + m, a = (m / 3) * Math.PI * 2;
        for (let c = 0; c < 3; c++) this.pos[q * 3 + c] = D[o + c] - (e ? (D[o + 3 + c] / v) * long : 0);
        this.nor[q * 3] = Math.cos(a);
        this.nor[q * 3 + 1] = 0.3;
        this.nor[q * 3 + 2] = Math.sin(a);
        this.thick[q] = on ? DROP_R * (e ? 0.4 : 1) : 0;
      }
    }
  }

  dispose() {
    this.geo.dispose();
  }
}

const Y = new THREE.Vector3(0, 1, 0);
