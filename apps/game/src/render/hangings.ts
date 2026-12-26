// The lords' hangings: long banners down the front wall, the front towers and
// the four faces of the keep, one in each of its rooms, and a carved and
// painted shield over the gate. Each hangs from one stone (riders.ts): when
// the stone goes the banner goes with it, still hanging down, until the rubble
// has it. When only the stone at one end of its rod goes, it swings down and
// hangs by the other.

import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraViewMatrix, color, cos, float, max, mix, normalize, positionGeometry, select, sign, sin, smoothstep, step, texture, transformDirection, uv, varying, vec2, vec3 } from "three/tsl";
import type { CastleLayout } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { mergeGeometries } from "./geometry";
import { blazon } from "./heraldry";
import { placeHangings, type Hanging } from "./hangingPlaces";
import { Riders } from "./riders";
import type { StoneSet } from "./stones";
import { qrot, type N } from "./tslUtils";
import { WEATHER } from "./weather";
import { WIND_MAX, type WindField } from "./windField";

/** The cloth: a sheet in rows (0 at the rod), forked at its foot; and its rod. aKind: 0 cloth, 1 rod. */
function clothGeometry(): THREE.BufferGeometry {
  const cols = 10, rows = 14, pos: number[] = [], tex: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const x = i / cols - 0.5, t = j / rows;
    pos.push(x, -t * (1 - 0.15 * (1 - Math.abs(2 * x))), 0);
    tex.push(i / cols, 1 - t);
    if (i < cols && j < rows) {
      const a = j * (cols + 1) + i, b = a + cols + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  cloth.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  cloth.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2));
  cloth.setIndex(idx);
  // The rod is as long as the cloth is wide: its length is stretched with it, its knobs are not (they sit at |x| = 0.5).
  const rod = new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1);
  rod.rotateZ(Math.PI / 2);
  const parts = [cloth, rod];
  for (const s of [-1, 1]) {
    const knob = new THREE.SphereGeometry(0.075, 7, 5);
    knob.translate(s * 0.5, 0, 0);
    parts.push(knob);
  }
  parts.forEach((g, k) => g.setAttribute("aKind", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1)));
  return mergeGeometries(parts);
}

/** A shield, 1 wide and 1 high, a little domed, its middle at the origin. */
function shieldGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], tex: number[] = [], idx: number[] = [];
  const half = (y: number) => 0.5 * (y > 0.05 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((0.05 - y) / 0.55, 2))));
  const rim: Array<[number, number]> = [];
  for (const y of [0.5, 0.25, 0.05, -0.1, -0.22, -0.32, -0.4, -0.46]) rim.push([half(y), y]);
  rim.push([0, -0.5]);
  for (let i = rim.length - 2; i >= 0; i--) rim.push([-rim[i][0], rim[i][1]]);
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
    const l = Math.hypot(nx, ny, nz);
    pos.push(x, y, z);
    nor.push(nx / l, ny / l, nz / l);
    tex.push(x + 0.5, y + 0.5);
    return pos.length / 3 - 1;
  };
  const mid = put(0, 0.04, 0.17, 0, 0, 1);
  const face = rim.map(([x, y]) => put(x, y, 0.1, x * 1.1, y * 0.9, 1));
  const edge = rim.map(([x, y]) => [put(x, y, 0.1, x, y, 0.15), put(x * 1.02, y * 1.02, -0.05, x, y, 0)]);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length;
    idx.push(mid, face[j], face[i], edge[i][0], edge[j][0], edge[i][1], edge[j][0], edge[j][1], edge[i][1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2));
  g.setIndex(idx);
  return g;
}

export class Hangings {
  readonly root = new THREE.Group();
  readonly riders: Riders<Hanging>[] = [];
  /** The banners, and per banner how far it has swung down: below 0 about its end at -x, above 0 about the one at +x. */
  private readonly banners: Array<{ list: readonly Hanging[]; swung: THREE.InstancedBufferAttribute }> = [];
  /** Those in the keeps' rooms, drawn only when a keep is open. */
  private indoors!: THREE.Mesh;
  private readonly place = new Float32Array(7);

  constructor(private readonly layout: CastleLayout, wind: WindField, time: N, noise: THREE.Texture) {
    this.root.name = "hangings";
    const all = placeHangings(layout), cloth = this.cloth(wind, time, noise);
    for (const kind of ["hangings", "shields", "hangings-indoors"] as const) {
      const shield = kind === "shields", indoors = kind === "hangings-indoors";
      const riders = new Riders(layout, all.filter((h) => h.shield === shield && h.indoors === indoors), (h) => h.castle);
      const list = riders.list, n = Math.max(1, list.length);
      const base = shield ? shieldGeometry() : clothGeometry();
      const g = new THREE.InstancedBufferGeometry();
      g.setIndex(base.index);
      for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a);
      const size = new Float32Array(n * 4);
      list.forEach((h, i) => size.set([h.w, h.h, h.off, i * 1.7], i * 4));
      g.setAttribute("iHang", new THREE.InstancedBufferAttribute(size, 4));
      if (!shield) {
        const swung = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
        swung.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute("iSwung", swung);
        this.banners.push({ list, swung });
      }
      riders.attach(g);
      const mesh = new THREE.Mesh(g, shield ? this.carved(noise) : cloth);
      mesh.name = kind;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = list.length > 0;
      if (indoors) this.indoors = mesh;
      this.root.add(mesh);
      this.riders.push(riders);
    }
  }

  /** Once a frame: whose rod has lost the stone at one end, and whether anyone can see into a keep. */
  update(stones: StoneSet, dt: number) {
    const k = 1 - Math.exp(-dt * 5);
    this.indoors.visible = stones.keepsOpen > 0;
    const gone = (id: number): boolean => {
      const s = this.layout.stones[id];
      stones.getTransform(id, this.place);
      return Math.hypot(this.place[0] - s.x, this.place[1] - s.y, this.place[2] - s.z) > 0.25;
    };
    for (const { list, swung } of this.banners) list.forEach((h, i) => {
      const a = swung.array, [l, r] = h.ends, to = l === r ? 0 : (gone(l) ? 1 : 0) - (gone(r) ? 1 : 0);
      if (Math.abs(to - a[i]) < 0.002) return;
      a[i] += (to - a[i]) * k;
      swung.needsUpdate = true;
    });
  }

  private cloth(wind: WindField, time: N, noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "hangings";
    m.side = THREE.DoubleSide;
    m.metalness = 0;
    m.roughness = 0.88;
    const at: N = attribute("iPosShade", "vec4"), q: N = attribute("iQuat", "vec4"), H: N = attribute("iHang", "vec4");
    const kind: N = attribute("aKind", "float"), p: N = positionGeometry;
    const isCloth: N = kind.lessThan(0.5);
    // Down the cloth, 0 at the rod.
    const t: N = p.y.negate(), x: N = p.x, ph: N = H.w;
    const blow: N = wind.at(vec2(at.x, at.z)).length().div(WIND_MAX).min(1.2);
    // It fills and falls back, ripples run down it, and it hangs in soft folds that open towards its foot.
    const fill: N = blow.mul(sin(time.mul(1.6).add(ph).add(t.mul(2.1))).mul(0.5).add(0.6)).mul(0.34);
    const a1: N = time.mul(5.2).add(ph).sub(t.mul(8.0)).add(x.mul(3.0)), k1: N = blow.mul(0.05);
    const a2: N = x.mul(13.0).add(ph.mul(2.1)).add(sin(time.mul(0.8).add(ph)).mul(t).mul(0.6)), k2: N = t.sqrt().mul(0.034);
    const stand: N = H.z.add(0.03).add(t.mul(fill)).add(sin(a1).mul(k1).mul(t)).add(sin(a2).add(1).mul(k2));
    const side: N = sin(time.mul(1.1).add(ph)).mul(blow).mul(t).mul(0.07);
    // Its slope across and down, for the light.
    const dx: N = cos(a2).mul(k2).mul(13.0).add(cos(a1).mul(k1).mul(t).mul(3.0)).div(H.x);
    const dy: N = fill.add(cos(a1).mul(k1).mul(t).mul(-8.0)).div(H.y);
    // Swung down: the rod about the end that still holds, the cloth straight down from wherever its rod is now.
    const swung: N = attribute("iSwung", "float"), hinge: N = H.x.mul(0.5).mul(sign(swung)), angle: N = swung.mul(1.08), ca: N = cos(angle), sa: N = sin(angle);
    const swing = (u: N, v: N): N => vec2(hinge.add(u.sub(hinge).mul(ca)).sub(v.mul(sa)), u.sub(hinge).mul(sa).add(v.mul(ca)));
    const held: N = swing(x.mul(H.x), float(0));
    const top: N = qrot(q, vec3(held.x.add(side), held.y, stand)).add(at.xyz);
    // A fallen stone's banner lies on the ground, not under it.
    const drop: N = vec3(top.x, max(top.y.sub(t.mul(H.y)), 0.06).min(top.y), top.z);
    const rod: N = qrot(q, vec3(swing(p.x.mul(H.x.add(0.12)), p.y), p.z.add(H.z).add(0.05))).add(at.xyz);
    m.positionNode = select(isCloth, drop, rod);
    const vN: N = varying(qrot(q, select(isCloth, vec3(dx.negate(), dy, 1.0), attribute("normal", "vec3") as N)), "vHangN");
    m.normalNode = Fn(() => transformDirection(normalize(vN) as N, cameraViewMatrix))();
    const vKind: N = varying(kind, "vHangKind"), team: N = varying(at.w, "vHangTeam"), size: N = varying(H.xy, "vHangSize");
    const wear: N = varying(attribute("iWear", "vec4"), "vWear");
    const w: N = uv();
    m.colorNode = Fn(() => {
      // The charge fills a square near the top; a pale line runs round the hem.
      const across: N = w.x.sub(0.5).mul(size.x), down: N = float(1).sub(w.y).mul(size.y);
      const square: N = size.x.mul(0.94);
      const badge: N = vec2(across.div(square).add(0.5), float(1).sub(down.sub(size.x.mul(0.14)).div(square)));
      const c: N = blazon(team, w, badge).toVar();
      const hem: N = size.x.mul(0.5).sub(abs(across));
      const line: N = smoothstep(0.045, 0.055, hem).mul(float(1).sub(smoothstep(0.085, 0.095, hem))).mul(step(0.12, down));
      const charge: N = mix(WEATHER.charge[0], WEATHER.charge[1], step(0.5, team));
      c.assign(mix(c, charge, line.mul(0.8)));
      const weave: N = texture(noise, vec2(across, down).mul(0.8)).g;
      c.mulAssign(weave.mul(0.3).add(0.84));
      // Sun-bleached above, soiled at the foot; scorched where its stone is.
      c.mulAssign(mix(1.06, 0.82, smoothstep(0.5, 1.0, down.div(size.y))));
      c.assign(mix(c, color(0x1c1410), smoothstep(0.15, 0.7, wear.y.add(weave.sub(0.5).mul(0.3))).mul(0.85)));
      return select(vKind.lessThan(0.5), c, select(vKind.lessThan(1.5), color(0x4a3a2c), color(0xa8843c)));
    })();
    m.emissiveNode = (m.colorNode as N).mul(0.07);
    applyCloudShadow(m, { snow: false });
    return m;
  }

  private carved(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = "shields";
    m.metalness = 0;
    m.roughness = 0.75;
    const at: N = attribute("iPosShade", "vec4"), q: N = attribute("iQuat", "vec4"), H: N = attribute("iHang", "vec4");
    const p: N = positionGeometry;
    m.positionNode = qrot(q, vec3(p.x.mul(H.x), p.y.mul(H.y), p.z.add(0.2))).add(at.xyz);
    const vN: N = varying(qrot(q, attribute("normal", "vec3")), "vShieldN");
    m.normalNode = Fn(() => transformDirection(normalize(vN) as N, cameraViewMatrix))();
    const team: N = varying(at.w, "vShieldTeam"), vP: N = varying(p, "vShieldP");
    const wear: N = varying(attribute("iWear", "vec4"), "vWear");
    m.colorNode = Fn(() => {
      const w: N = uv();
      const c: N = blazon(team, w, vec2(w.x.sub(0.5).div(0.74).add(0.5), w.y.sub(0.56).div(0.68).add(0.5))).toVar();
      const n: N = texture(noise, vP.xy.mul(1.3)).g;
      // Its rim and sides are bare stone; the paint has flaked.
      const x: N = abs(vP.x), y: N = vP.y;
      const edge: N = max(x.div(select(y.greaterThan(0.05), float(0.5), max(float(1).sub(float(0.05).sub(y).div(0.55).pow(2)), 0.001).sqrt().mul(0.5))), y.mul(2));
      const bare: N = max(smoothstep(0.86, 0.89, edge), float(1).sub(step(0.09, vP.z)));
      c.assign(mix(c.mul(n.mul(0.4).add(0.78)), color(0xb4aa94).mul(n.mul(0.4).add(0.8)), max(bare, smoothstep(0.68, 0.74, n).mul(0.6))));
      return mix(c, color(0x1c1410), smoothstep(0.1, 0.8, wear.y).mul(0.7));
    })();
    applyCloudShadow(m);
    return m;
  }

  dispose() {
    for (const o of this.root.children as THREE.Mesh[]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  }
}
