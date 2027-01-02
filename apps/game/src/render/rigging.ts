// The Timber Hold as the nation of rope keeps it: rigged like a ship
// (riggingLines.ts says what goes where, and how it hangs and falls). Drawn
// only, and only where those people live; a ball goes through all of it. Every
// rope and sail is made fast to stones by their numbers and rides along with
// them while they settle; when one goes, what was fast to it comes down and
// hangs by what is left, and when the masons have put it back somebody rigs it
// again. Ropes are one mesh, sails one, spars and coils one each, whatever the
// number of castles; nothing is written while nothing moves.

import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, color, cos, faceDirection, float, fract, length, max, min, mix, normalize, positionGeometry, select, sin, smoothstep, step, texture, transformDirection, uniform, uv, varying, vec2, vec3 } from "three/tsl";
import type { CastleLayout, NationName } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { Riders } from "./riders";
import { ROPE_NODES, SAIL_ACROSS, SAIL_DOWN, along, cutsOf, readHolds, rigUp, ropeWeb, sailWeb, type Coil, type Cut, type Rigging as Plan, type Spar, type Web } from "./riggingLines";
import { qrot, type N } from "./tslUtils";
import { WEATHER } from "./weather";
import { WIND_MAX, type WindField } from "./windField";

/** What things are made of (riggingLines.ts: TARRED, HEMP, OAK, IRON, SACK), as they weather. */
const TONES = [0x372c22, 0xa38d63, 0x6f5234, 0x2c2b2a, 0x9a8760].map((h) => new THREE.Color(h));
/** Corners round a rope, and round a ratline. */
const SIDES = 7, THIN = 4;
/** How thick a ratline is (m), and how far one may be drawn out before it parts. */
const RATLINE = 0.019, DRAWN = 2.2;
/** No rope is drawn thinner than so much of the picture's height (half its width): a hair at a hundred metres is no rope. */
const LEAST = 0.0012;

/** A rope's share of the mesh: its cuts, and where its corners begin. */
interface Strand {
  web: Web;
  cuts: Cut[];
  first: number;
}
interface Ratline {
  a: Strand;
  b: Strand;
  at: number;
  first: number;
}

const _p = new Float32Array(6);
const _q = new Float32Array(6);

export class Rigging {
  readonly root = new THREE.Group();
  /** What rides on the stones: the places things are made fast to (never drawn), the spars, the coils. */
  readonly riders: Riders[];
  private readonly plan: Plan;
  private readonly fast: Riders;
  private readonly built: Float32Array;
  private readonly now: Float32Array;
  /** By castle: do those people live there? */
  private readonly lived = [uniform(0), uniform(0)];
  private readonly strands: Strand[] = [];
  private readonly ratlines: Ratline[] = [];
  private readonly sails: Array<{ web: Web; first: number }> = [];
  private ropeAt!: THREE.BufferAttribute;
  private ropeN!: THREE.BufferAttribute;
  private sailAt!: THREE.BufferAttribute;
  private sailN!: THREE.BufferAttribute;
  /** Meshes that throw a shadow where the page has any to spare. */
  readonly casts: THREE.Mesh[] = [];

  constructor(layout: CastleLayout, wind: WindField, time: N, noise: THREE.Texture) {
    this.root.name = "rigging";
    this.plan = rigUp(layout);
    // (Riders are kept in the order of their stones: each hold remembers its own number.)
    const holds = this.plan.holds.map((h, i) => ({ ...h, hold: i }));
    const fast = new Riders(layout, holds, () => 0), at = new Int32Array(holds.length);
    fast.list.forEach((h, i) => (at[h.hold] = i));
    for (const l of this.plan.lines) {
      l.a = at[l.a];
      if (l.b >= 0) l.b = at[l.b];
    }
    for (const s of this.plan.sails) s.corners = s.corners.map((c) => at[c]) as typeof s.corners;
    this.fast = fast;
    this.built = (fast.dyn.array as Float32Array).slice();
    this.now = new Float32Array(holds.length * 4);
    const spars = new Riders<Spar>(layout, this.plan.spars, (s) => s.castle), coils = new Riders<Coil>(layout, this.plan.coils, (c) => c.castle);
    this.riders = [fast, spars, coils];
    if (!this.plan.lines.length) return;
    const place = (h: number): [number, number, number] => [this.built[h * 8], this.built[h * 8 + 1], this.built[h * 8 + 2]];
    this.ropes(place, wind, time, noise);
    this.cloth(place, wind, time, noise);
    this.solids(spars, coils, noise);
  }

  /** Whether there is anything to rig in this layout at all. */
  get any(): boolean {
    return this.plan.lines.length > 0;
  }

  // --- each frame ------------------------------------------------------------------------------

  /** Once a frame: who lives where, what holds and what has come loose. */
  update(dt: number, folk: readonly (NationName | null)[], ground: (x: number, z: number) => number) {
    if (!this.any) return;
    this.lived.forEach((u, c) => (u.value = folk[c] === "rope" ? 1 : 0));
    this.root.visible = this.lived.some((u) => u.value > 0);
    if (!this.root.visible) return;
    this.move(dt, ground);
  }

  /** A moment of the battle is put back: what has come down by now has come down, and hangs still. */
  settle(ground: (x: number, z: number) => number) {
    if (!this.any) return;
    readHolds(this.fast.dyn.array, this.built, this.fast.wear.array, this.plan.holds.length, this.now);
    for (const { web } of [...this.strands, ...this.sails]) {
      web.rig();
      for (let k = 0; k < 90 && web.update(1 / 15, this.now, ground); k++);
    }
    this.move(0, ground, true);
  }

  private move(dt: number, ground: (x: number, z: number) => number, all = false) {
    readHolds(this.fast.dyn.array, this.built, this.fast.wear.array, this.plan.holds.length, this.now);
    let ropes = all, sails = all;
    const moved = new Set<Strand>();
    for (const s of this.strands) {
      if (!s.web.update(dt, this.now, ground) && !all) continue;
      moved.add(s);
      this.drawRope(s);
      ropes = true;
    }
    for (const r of this.ratlines) if (moved.has(r.a) || moved.has(r.b)) this.drawRatline(r);
    for (const s of this.sails) {
      if (!s.web.update(dt, this.now, ground) && !all) continue;
      this.drawSail(s.web, s.first);
      sails = true;
    }
    if (ropes) this.ropeAt.needsUpdate = this.ropeN.needsUpdate = true;
    if (sails) this.sailAt.needsUpdate = this.sailN.needsUpdate = true;
  }

  // --- ropes ------------------------------------------------------------------------------------

  private ropes(place: (h: number) => [number, number, number], wind: WindField, time: N, noise: THREE.Texture) {
    const more: number[] = [], tone: number[] = [], tex: number[] = [], idx: number[] = [];
    /** Corners for so many cuts; what does not change of each is written now. */
    const lay = (castle: number, cuts: ReadonlyArray<{ r: number; tone: number; sway: number; far: number }>, sides: number, phase: number): number => {
      const first = more.length / 4;
      cuts.forEach((c, i) => {
        for (let k = 0; k < sides; k++) {
          more.push(c.r, c.sway, phase, castle);
          tone.push(TONES[c.tone].r, TONES[c.tone].g, TONES[c.tone].b);
          tex.push(c.far, k / sides);
          if (i + 1 < cuts.length) {
            const a = first + i * sides + k, b = first + i * sides + ((k + 1) % sides);
            idx.push(a, b, a + sides, b, b + sides, a + sides);
          }
        }
      });
      return first;
    };
    this.plan.lines.forEach((l, i) => {
      const web = ropeWeb(l, place), a = place(l.a), b = l.b < 0 ? null : place(l.b), far = b ? Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) : l.long, cuts = cutsOf(l, far);
      // What hangs free swings from the top; the rest moves in the middle, a taut one hardly.
      const sway = (t: number) => (b ? 4 * t * (1 - t) * far * (0.2 + 26 * (l.long - 1)) * 0.035 : t * 0.9);
      this.strands.push({ web, cuts, first: lay(l.castle, cuts.map((c) => ({ r: c.r, tone: c.tone, sway: sway(c.at), far: c.at * far - c.off[1] })), SIDES, b ? i * 1.7 : 2 + Math.floor(i / 3)) });
    });
    for (const r of this.plan.rungs) {
      const first = lay(r.castle, [0, 1].map((k) => ({ r: RATLINE, tone: 0, sway: 0, far: k })), THIN, 0);
      // (`a` and `b` of a ratline are lines by their number in the plan.)
      this.ratlines.push({ a: this.strands[r.a], b: this.strands[r.b], at: r.at, first });
    }
    const n = more.length / 4, g = new THREE.BufferGeometry();
    this.ropeAt = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.ropeN = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    for (const a of [this.ropeAt, this.ropeN]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.ropeAt);
    g.setAttribute("normal", this.ropeN);
    g.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2));
    g.setAttribute("aRope", new THREE.Float32BufferAttribute(more, 4));
    g.setAttribute("aTone", new THREE.Float32BufferAttribute(tone, 3));
    g.setIndex(idx);
    for (const s of this.strands) this.drawRope(s);
    for (const r of this.ratlines) this.drawRatline(r);
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "rigging-ropes";
    m.metalness = 0;
    m.roughness = 0.94;
    const R: N = attribute("aRope", "vec4"), p: N = positionGeometry, out: N = attribute("normal", "vec3"), w: N = wind.at(vec2(p.x, p.z)), blow: N = w.length().div(WIND_MAX).min(1.2);
    m.positionNode = Fn(() => {
      const swing: N = sin(time.mul(1.15).add(R.z)).mul(0.7).add(sin(time.mul(2.7).add(R.z.mul(2.3))).mul(0.3)).mul(R.y).mul(blow.mul(0.55).add(0.05)).add(blow.mul(blow).mul(R.y).mul(0.3));
      const way: N = normalize(vec2(w.x, w.y).add(vec2(0.001, 0.0)));
      const at: N = p.add(vec3(way.x.mul(swing), abs(swing).mul(-0.12), way.y.mul(swing))).toVar();
      const least: N = length(at.sub(cameraPosition)).mul(LEAST).div((cameraProjectionMatrix as N).element(1).y);
      return select(this.here(R.w), at.add(out.mul(max(R.x, min(least, 0.16)))), vec3(0, -500, 0));
    })();
    const vN: N = varying(out, "vRopeN");
    m.normalNode = Fn(() => transformDirection(normalize(vN) as N, cameraViewMatrix))();
    const vFar: N = varying(length(p.sub(cameraPosition)), "vRopeFar"), dye: N = varying(attribute("aTone", "vec3"), "vRopeTone"), t: N = uv();
    // Its lay, where one stands near enough to see it, and weather all along it.
    const lay_: N = sin(t.x.mul(70).add(t.y.mul(Math.PI * 4))).mul(0.5).add(0.5), near: N = float(1).sub(smoothstep(6, 16, vFar));
    m.colorNode = vec3(dye).mul(mix(float(1), lay_.mul(0.55).add(0.62), near)).mul(texture(noise, vec2(t.x.mul(0.21), t.y)).g.mul(0.5).add(0.75));
    m.emissiveNode = (m.colorNode as N).mul(WEATHER.air).mul(0.05);
    applyCloudShadow(m, { snow: false });
    this.add(new THREE.Mesh(g, m), "rigging-ropes", false);
  }

  /** Whether what belongs to this castle is to be seen. */
  private here(castle: N): N {
    return select(castle.lessThan(0.5), this.lived[0] as N, this.lived[1] as N).greaterThan(0.5);
  }

  /** The corners of a ring about a place, across the way the rope runs there. */
  private ring(first: number, sides: number, x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    const P = this.ropeAt.array as Float32Array, O = this.ropeN.array as Float32Array, l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    // (Straight down, any side is a side.)
    let sx = tz, sz = -tx;
    const s = Math.sqrt(sx * sx + sz * sz);
    if (s < 0.05) {
      sx = 1;
      sz = 0;
    } else {
      sx /= s;
      sz /= s;
    }
    const ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), o = (first + k) * 3;
      P[o] = x;
      P[o + 1] = y;
      P[o + 2] = z;
      O[o] = sx * c + ux * n;
      O[o + 1] = uy * n;
      O[o + 2] = sz * c + uz * n;
    }
  }

  private drawRope(s: Strand) {
    if (s.web.gone) {
      for (let i = 0; i < s.cuts.length; i++) this.ring(s.first + i * SIDES, SIDES, 0, -500, 0, 0, 1, 0);
      return;
    }
    s.cuts.forEach((c, i) => {
      along(s.web.at, ROPE_NODES, c.at, _p);
      // (What hangs on its end goes its own way: a hook is bent.)
      const a = s.cuts[i - 1], b = s.cuts[i + 1], own = c.off[1] !== 0 && a;
      this.ring(s.first + i * SIDES, SIDES, _p[0] + c.off[0], _p[1] + c.off[1], _p[2] + c.off[2], own ? (b ?? c).off[0] - a.off[0] : _p[3], own ? (b ?? c).off[1] - a.off[1] : _p[4], own ? (b ?? c).off[2] - a.off[2] : _p[5]);
    });
  }

  private drawRatline(r: Ratline) {
    along(r.a.web.at, ROPE_NODES, r.at, _p);
    along(r.b.web.at, ROPE_NODES, r.at, _q);
    const dx = _q[0] - _p[0], dy = _q[1] - _p[1], dz = _q[2] - _p[2], gone = r.a.web.gone || r.b.web.gone || Math.hypot(dx, dy, dz) > DRAWN;
    for (const [k, p] of [[0, _p], [1, _q]] as const) this.ring(r.first + k * THIN, THIN, p[0], gone ? -500 : p[1], p[2], dx, dy, dz);
  }

  // --- sails ------------------------------------------------------------------------------------

  private cloth(place: (h: number) => [number, number, number], wind: WindField, time: N, noise: THREE.Texture) {
    const A = SAIL_ACROSS, D = SAIL_DOWN, n = this.plan.sails.length * A * D, tex = new Float32Array(n * 2), more = new Float32Array(n * 4), size = new Float32Array(n * 2), idx: number[] = [];
    this.sailAt = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.sailN = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    for (const a of [this.sailAt, this.sailN]) a.setUsage(THREE.DynamicDrawUsage);
    this.plan.sails.forEach((s, k) => {
      const first = k * A * D;
      for (let j = 0; j < D; j++) for (let i = 0; i < A; i++) {
        const o = first + j * A + i, u = i / (A - 1), v = j / (D - 1);
        tex.set([u, v], o * 2);
        size.set([s.w, s.h], o * 2);
        // (It is held at its corners, and by its edges a little.)
        more.set([(0.25 + 3 * u * (1 - u)) * (0.25 + 3 * v * (1 - v)) - 0.0625, k * 2.1, s.castle, (k * 0.377) % 1], o * 4);
        if (i + 1 < A && j + 1 < D) idx.push(o, o + A, o + 1, o + 1, o + A, o + A + 1);
      }
      this.sails.push({ web: sailWeb(s, place), first });
      this.drawSail(this.sails[k].web, first);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", this.sailAt);
    g.setAttribute("normal", this.sailN);
    g.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2));
    g.setAttribute("aSail", new THREE.Float32BufferAttribute(more, 4));
    g.setAttribute("aSize", new THREE.Float32BufferAttribute(size, 2));
    g.setIndex(idx);
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "rigging-sails";
    m.side = THREE.DoubleSide;
    m.metalness = 0;
    m.roughness = 0.93;
    const S: N = attribute("aSail", "vec4"), p: N = positionGeometry, out: N = attribute("normal", "vec3"), t: N = uv(), blow: N = wind.at(vec2(p.x, p.z)).length().div(WIND_MAX).min(1.2);
    const lift: N = sin(time.mul(2.1).add(S.y).add(t.x.mul(2.6)).add(t.y.mul(1.7))).mul(0.5).add(sin(time.mul(5.3).add(S.y.mul(3.0)).sub(t.x.mul(7.0))).mul(0.18)).mul(S.x).mul(blow.mul(0.42).add(0.03));
    m.positionNode = select(this.here(S.z), p.add(out.mul(lift)), vec3(0, -500, 0));
    const vN: N = varying(out, "vSailN"), seed: N = varying(S.w, "vSailSeed"), full: N = varying(attribute("aSize", "vec2"), "vSailSize"), castle: N = varying(S.z, "vSailOf");
    m.normalNode = Fn(() => transformDirection(normalize(vN) as N, cameraViewMatrix).mul(faceDirection))();
    m.colorNode = Fn(() => {
      const at: N = vec2(t.x.mul(full.x), t.y.mul(full.y)), weave: N = texture(noise, at.mul(0.55).add(seed.mul(7.0))).g, blots: N = texture(noise, at.mul(0.13).add(seed.mul(3.0))).r;
      // Strips of old canvas, no two bleached alike, sewn side to side.
      const strip: N = at.x.div(0.68), which: N = strip.floor(), seam: N = abs(fract(strip).sub(0.5)).mul(2).oneMinus();
      const c: N = mix(color(0xa8987a), color(0xc2b494), fract(which.mul(0.618).add(seed.mul(5.0)))).toVar();
      c.mulAssign(weave.mul(0.34).add(0.82));
      c.mulAssign(mix(float(0.72), float(1), smoothstep(0.03, 0.11, seam)));
      // Patches, each from another sail; and one cut from an old flag of their lord's.
      for (let k = 0; k < 4; k++) {
        const h = (q: number): N => fract(sin(seed.mul(91.7).add(k * 12.9898 + q * 78.233)).mul(437.585));
        const mid: N = vec2(h(1).mul(0.7).add(0.15), h(2).mul(0.64).add(0.18)).mul(full), half: N = vec2(h(3).mul(0.2).add(0.24), h(4).mul(0.18).add(0.22)), d: N = abs(at.sub(mid)).sub(half), edge: N = max(d.x, d.y);
        const dye: N = k === 0 ? mix(WEATHER.cloth[0], WEATHER.cloth[1], step(0.5, castle)).mul(0.62) : mix(color(0x8b7a5c), color(0xd0c4a6), h(5));
        c.assign(mix(c, vec3(dye).mul(weave.mul(0.4).add(0.78)), float(1).sub(step(0, edge))));
        // (Its stitches.)
        const run: N = select(d.x.greaterThan(d.y), at.y, at.x);
        c.mulAssign(float(1).sub(smoothstep(0.018, 0.03, abs(edge.add(0.035))).oneMinus().mul(step(0.45, fract(run.mul(9.0)))).mul(0.55)));
      }
      // A rope is sewn round its edge; rain has run down it, and it is greener at the foot.
      const rim: N = min(min(at.x, full.x.sub(at.x)), min(at.y, full.y.sub(at.y)));
      c.assign(mix(c, color(0x8d7850), smoothstep(0.045, 0.06, rim).oneMinus()));
      c.mulAssign(mix(float(1), float(0.7), smoothstep(0.5, 0.85, blots).mul(0.8)));
      return mix(c, c.mul(vec3(0.72, 0.76, 0.6)), smoothstep(0.55, 1.05, t.y.add(blots.sub(0.5).mul(0.5))).mul(0.7));
    })();
    // (The light comes through it.)
    m.emissiveNode = (m.colorNode as N).mul(WEATHER.air).mul(0.11);
    applyCloudShadow(m, { snow: false });
    this.add(new THREE.Mesh(g, m), "rigging-sails", true);
  }

  private drawSail(web: Web, first: number) {
    const P = this.sailAt.array as Float32Array, O = this.sailN.array as Float32Array, at = web.at, A = SAIL_ACROSS, D = SAIL_DOWN;
    for (let j = 0; j < D; j++) for (let i = 0; i < A; i++) {
      const o = (first + j * A + i) * 3, k = (j * A + i) * 3;
      const l = (j * A + Math.max(0, i - 1)) * 3, r = (j * A + Math.min(A - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * A + i) * 3, d = (Math.min(D - 1, j + 1) * A + i) * 3;
      const ax = at[r] - at[l], ay = at[r + 1] - at[l + 1], az = at[r + 2] - at[l + 2], bx = at[u] - at[d], by = at[u + 1] - at[d + 1], bz = at[u + 2] - at[d + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx, s = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      P[o] = at[k];
      P[o + 1] = web.gone ? -500 : at[k + 1];
      P[o + 2] = at[k + 2];
      O[o] = nx / s;
      O[o + 1] = ny / s;
      O[o + 2] = nz / s;
    }
  }

  // --- what rides on a stone as it is -------------------------------------------------------------

  private solids(spars: Riders<Spar>, coils: Riders<Coil>, noise: THREE.Texture) {
    const instanced = (base: THREE.BufferGeometry, riders: Riders, size: Float32Array): THREE.InstancedBufferGeometry => {
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(base.index);
      for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a);
      g.setAttribute("iSize", new THREE.InstancedBufferAttribute(size, 2));
      riders.attach(g);
      return g;
    };
    const look = (name: string, grain: (v: N, size: N) => N): THREE.MeshStandardNodeMaterial => {
      const m = new THREE.MeshStandardNodeMaterial();
      m.name = name;
      m.metalness = 0;
      m.roughness = 0.9;
      const at: N = attribute("iPosShade", "vec4"), q: N = attribute("iQuat", "vec4"), S: N = attribute("iSize", "vec2"), p: N = positionGeometry, wear: N = varying(attribute("iWear", "vec4"), "vWear");
      const big: N = vec3(p.x.mul(S.x), p.y.mul(S.y), p.z.mul(S.x));
      m.positionNode = select(this.here(at.w), qrot(q, big).add(at.xyz), vec3(0, -500, 0));
      const vN: N = varying(qrot(q, attribute("normal", "vec3")), "vRigN");
      m.normalNode = Fn(() => transformDirection(normalize(vN) as N, cameraViewMatrix))();
      const c: N = grain(varying(p, "vRigP"), varying(S, "vRigSize"));
      // Burnt where its stone is.
      m.colorNode = mix(c, color(0x17110c), smoothstep(0.12, 0.75, wear.y).mul(0.92));
      m.emissiveNode = (m.colorNode as N).mul(WEATHER.air).mul(0.06);
      applyCloudShadow(m);
      return m;
    };
    // A spar: eight sides, a little thinner at its head, bound with rope near both ends.
    const pole = new THREE.CylinderGeometry(0.72, 1, 2, 8, 6);
    const spar = look("rigging-spars", (p, s) => {
      const y: N = p.y.mul(s.y), n: N = texture(noise, vec2(p.x.add(p.z).mul(0.9), y.mul(0.22))).g, end: N = s.y.sub(abs(y));
      const bound: N = step(0.18, end).mul(step(end, 0.5)), turns: N = sin(y.mul(95)).mul(0.25).add(0.75);
      return mix(mix(color(0x5f4a34), color(0x8a6f4e), n), vec3(color(0xa08a60) as N).mul(turns), bound);
    });
    const size = (list: readonly (readonly [number, number])[]) => new Float32Array(Math.max(1, list.length) * 2).map((_v, i) => list[i >> 1]?.[i & 1] ?? 0);
    this.add(new THREE.Mesh(instanced(pole, spars, size(spars.list.map((s) => [s.r, s.half] as const))), spar), "rigging-spars", true);
    const hank = coilGeometry(), rope = look("rigging-coils", (p) => vec3(color(0xa8926a) as N).mul(sin(p.x.mul(60).add(p.y.mul(47))).mul(0.14).add(0.86)).mul(mix(float(0.55), float(1.06), smoothstep(0.0, 0.11, p.z))));
    this.add(new THREE.Mesh(instanced(hank, coils, size(coils.list.map((c) => [c.size, c.size] as const))), rope), "rigging-coils", true);
  }

  private add(mesh: THREE.Mesh, name: string, casts: boolean) {
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    if (casts) {
      mesh.castShadow = true;
      this.casts.push(mesh);
    }
    this.root.add(mesh);
  }

  dispose() {
    for (const o of this.root.children as THREE.Mesh[]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  }
}

/** A coil as it hangs from a nail (at the origin), a metre high, its turns drawn out long by their weight and bound at the top; it lies on what is behind it (z 0). */
function coilGeometry(): THREE.BufferGeometry {
  const turns = 5, steps = 16, sides = 5, pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const tube = (n: number, closed: boolean, at: (t: number) => [number, number, number], r: number) => {
    const first = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const [x, y, z] = at(i / n), [x1, y1] = at((i + 0.01) / n), l = Math.hypot(x1 - x, y1 - y) || 1, sx = -(y1 - y) / l, sy = (x1 - x) / l;
      for (let k = 0; k < sides; k++) {
        const a = (k / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(x + sx * c * r, y + sy * c * r, z + s * r);
        nor.push(sx * c, sy * c, s);
        if (closed || i + 1 < n) {
          const q = first + ((i + 1) % n) * sides, p = first + i * sides, m = (k + 1) % sides;
          idx.push(p + k, q + k, p + m, p + m, q + k, q + m);
        }
      }
    }
  };
  for (let t = 0; t < turns; t++) {
    const wide = 0.235 + 0.03 * ((t * 2) % 5) * 0.5, high = 0.4 + 0.022 * ((t * 3) % 5), lean = 0.02 * (t - 2), deep = 0.045 + 0.034 * (t % 3);
    tube(steps, true, (u) => {
      const a = u * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      // (Narrow at the nail and full at the foot.)
      return [s * wide * (1 - 0.34 * c) + lean * (1 - c) * 0.5, c * high - 0.43 + 0.012 * Math.sin(a * 3 + t), deep];
    }, 0.032);
  }
  // The end of it, three times round them all.
  for (let t = 0; t < 3; t++) tube(8, true, (u) => [Math.sin(u * Math.PI * 2) * 0.17 + 0.0, -0.1 - t * 0.05 + Math.cos(u * Math.PI * 2) * 0.012, 0.085 + Math.cos(u * Math.PI * 2) * 0.07], 0.026);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
