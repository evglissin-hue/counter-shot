// Projectiles in flight: iron round shot (red from the furnace when it is hot
// shot), mortar shells with a fuse that spits as it burns (readability rule 3:
// threats glow) or burning pitch, chain-shot balls and the links between each
// pair, and grapeshot pellets, each a short streak. All instanced; the page
// sends the flat arrays from the sim every frame.
//
// A ball is followed by eye over 150 m, dark against the sky and lost against a
// wood: so it is never drawn smaller than a few pixels, and the air it tears
// shows round it as a faint pale bloom.

import * as THREE from "three/webgpu";
import { Fn, abs, atan, attribute, cameraPosition, cameraProjectionMatrix, cameraWorldMatrix, clamp, color, cos, cross, float, floor, hash, max, mix, normalGeometry, normalLocal, normalWorld, positionGeometry, pow, select, sin, smoothstep, step, texture, varying, vec3, vec4 } from "three/tsl";
import { CHAIN_STRIDE, PROJECTILE_STRIDE, ProjectileKind } from "@keepfall/sim";
import type { StylePreset } from "./styles";
import { noAoNormal, type N } from "./tslUtils";
import { fireColour } from "./billow";
import { applyCloudShadow } from "./clouds";
import { mergeGeometries } from "./geometry";
import { WEATHER } from "./weather";

const MAX_BALLS = 256;
const MAX_SPARKS = 48;
const MAX_CHAINS = 32;
/** The least a ball is drawn, its radius as a share of the picture's height, and a pellet of grapeshot; and how many times as long as wide a pellet is. */
const LEAST = 0.0029, LEAST_PELLET = 0.0012, STREAK = 3.6;
/** Links in a chain, and how long and how thick one is drawn (metres, at the length the chain is taut at). */
const LINKS = 20, LINK = 0.2, IRON = 0.021, TAUT = 2.4;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _d = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class Projectiles {
  readonly root = new THREE.Group();
  private balls: THREE.Mesh;
  private ballArr = new Float32Array(MAX_BALLS * 4);
  private kindArr = new Float32Array(MAX_BALLS);
  private ballAttr: THREE.InstancedBufferAttribute;
  private kindAttr: THREE.InstancedBufferAttribute;
  /** The way each flies (a unit vector), for what is drawn along it. */
  private wayArr = new Float32Array(MAX_BALLS * 3);
  private wayAttr: THREE.InstancedBufferAttribute;
  private sparks: THREE.Mesh;
  private sparkArr = new Float32Array(MAX_SPARKS * 4);
  private sparkAttr: THREE.InstancedBufferAttribute;
  private chains: THREE.InstancedMesh;

  constructor(style: StylePreset, time: N, noise: THREE.Texture) {
    this.root.name = "projectiles";
    const ico = new THREE.IcosahedronGeometry(1, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", ico.attributes.position);
    g.setAttribute("normal", ico.attributes.normal);
    this.ballAttr = new THREE.InstancedBufferAttribute(this.ballArr, 4);
    this.ballAttr.setUsage(THREE.DynamicDrawUsage);
    this.kindAttr = new THREE.InstancedBufferAttribute(this.kindArr, 1);
    this.kindAttr.setUsage(THREE.DynamicDrawUsage);
    this.wayAttr = new THREE.InstancedBufferAttribute(this.wayArr, 3);
    this.wayAttr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("iBall", this.ballAttr);
    g.setAttribute("iWay", this.wayAttr);
    g.setAttribute("iKind", this.kindAttr);
    g.instanceCount = 0;
    const bm = new THREE.MeshStandardNodeMaterial();
    applyCloudShadow(bm);
    bm.name = "projectiles";
    const b: N = attribute("iBall", "vec4");
    const kind: N = attribute("iKind", "float");
    const way: N = attribute("iWay", "vec3");
    const pellet: N = kind.greaterThan(2.5).and(kind.lessThan(3.5));
    // (1 / tan of half the view's height: with it a distance gives what a share of the picture's height is there.)
    const focal: N = (cameraProjectionMatrix as N).element(1).y, off: N = b.xyz.sub(cameraPosition).length();
    const size: N = max(b.w, off.mul(2.0).div(focal).mul(select(pellet, float(LEAST_PELLET), float(LEAST))));
    // It turns as it flies: round shot over and over, the way it goes; a shell about its own fuse, which trails behind it. By the
    // way it has come and not by the clock, so what lies still does not spin.
    const shell: N = step(0.5, kind).mul(step(kind, 1.5)).add(step(4.5, kind)), UP: N = vec3(0, 1, 0), come: N = b.z.add(b.x.mul(0.3));
    const flat: N = cross(UP, way).add(vec3(1e-4, 0, 0)).normalize(), over: N = cross(way, flat), a: N = come.mul(0.16).add(b.w.mul(40.0)), ca: N = cos(a), sa: N = sin(a);
    const tail: N = way.mul(-0.9).add(vec3(0, 0.4, 0)).normalize(), sx: N = cross(UP, tail).add(vec3(1e-4, 0, 0)).normalize(), sz: N = cross(sx, tail), k: N = come.mul(0.07), ck: N = cos(k), sk: N = sin(k);
    const e1: N = mix(flat, sx.mul(ck).add(sz.mul(sk)), shell), e2: N = mix(over.mul(ca).add(way.mul(sa)), tail, shell), e3: N = mix(way.mul(ca).sub(over.mul(sa)), sz.mul(ck).sub(sx.mul(sk)), shell);
    const turned = (v: N): N => e1.mul(v.x).add(e2.mul(v.y)).add(e3.mul(v.z));
    const at: N = turned(positionGeometry), drawn: N = at.add(way.mul(at.dot(way)).mul(select(pellet, float(STREAK - 1), float(0))));
    bm.positionNode = Fn(() => {
      normalLocal.assign(turned(normalGeometry));
      return drawn.mul(size).add(b.xyz);
    })();
    // (Its shadow is the ball's own size: the sun's view is no eye.)
    (bm as THREE.MeshStandardNodeMaterial & { castShadowPositionNode: N }).castShadowPositionNode = drawn.mul(b.w).add(b.xyz);
    const vKind: N = varying(kind, "vProjKind");
    const P: N = positionGeometry, rust: N = texture(noise, P.xy.mul(0.8).add(P.z.mul(0.31))).r;
    const iron: N = mix(color(style.iron), color(0x5a3d2a), smoothstep(0.5, 0.75, rust).mul(0.6));
    // Shells: dull black cast iron with the seam of the mould round them, and in the boss at the top of each a plug of beech the fuse is driven into; grape pellets tiny and dark.
    const seam: N = float(1).sub(smoothstep(0.012, 0.03, abs(P.x))), boss: N = smoothstep(0.895, 0.91, P.y), plug: N = smoothstep(0.952, 0.96, P.y);
    const cast: N = mix(color(0x171514), color(0x2c2520), smoothstep(0.45, 0.8, rust)), bossed: N = mix(cast, color(0x3d3935), max(seam.mul(0.8), boss)), cased: N = mix(bossed, color(0x7a5a38), plug);
    bm.colorNode = select(vKind.equal(1).or(vKind.greaterThan(4.5)), cased, select(vKind.equal(3), color(0x24211e), iron));
    bm.metalness = 0.6;
    bm.roughness = 0.6;
    // 3.7: hot shot, bright orange with darker scale on it; a fire shell shows its fire through the holes in its case.
    const scale: N = smoothstep(0.35, 0.75, texture(noise, P.xy.mul(0.55).add(P.z.mul(0.27))).g);
    const hot: N = fireColour(float(0.62).sub(scale.mul(0.3))).mul(3.2);
    const pitch: N = fireColour(float(0.55)).mul(smoothstep(0.6, 0.8, scale)).mul(3.0);
    const was = bm as unknown as { emissiveNode: N | null };
    // The fuse lights the end of the shell it stands in.
    const byFuse: N = vec3(1.0, 0.5, 0.16).mul(cased).mul(pow(smoothstep(-0.1, 1.0, P.y), 2.0)).mul(5.0).mul(varying(shell, "vProjShell"));
    const glow: N = select(vKind.greaterThan(3.5).and(vKind.lessThan(4.5)), hot, select(vKind.greaterThan(4.5).and(vKind.lessThan(5.5)), pitch.add(byFuse), byFuse));
    was.emissiveNode = was.emissiveNode ? was.emissiveNode.add(glow) : glow;
    this.balls = new THREE.Mesh(g, bm);
    this.balls.name = "projectile-balls";
    this.balls.frustumCulled = false;
    this.balls.castShadow = true;
    this.balls.receiveShadow = true;
    this.balls.visible = false;

    // Fuse sparks: camera-facing glow quads, a little larger with distance so they stay visible. The same quads carry the pale
    // bloom of torn air round a ball of cold iron (`iSpark.w` below 0), which is no light of its own.
    const quad = new THREE.PlaneGeometry(1, 1);
    const sg = new THREE.InstancedBufferGeometry();
    sg.setIndex(quad.index);
    sg.setAttribute("position", quad.attributes.position);
    this.sparkAttr = new THREE.InstancedBufferAttribute(this.sparkArr, 4);
    this.sparkAttr.setUsage(THREE.DynamicDrawUsage);
    sg.setAttribute("iSpark", this.sparkAttr);
    sg.instanceCount = 0;
    const sm = new THREE.MeshBasicNodeMaterial();
    sm.name = "fuse-sparks";
    sm.transparent = true;
    sm.depthWrite = false;
    sm.blending = THREE.AdditiveBlending;
    noAoNormal(sm);
    sm.fog = false;
    const sp: N = attribute("iSpark", "vec4");
    const air: N = step(sp.w, -0.5);
    const dist: N = sp.xyz.sub(cameraPosition).length();
    const flicker: N = sin(time.mul(53.0).add(sp.w.mul(17.0))).mul(0.25).add(sin(time.mul(31.0).add(sp.w)).mul(0.15)).add(1.0);
    const wide: N = mix(clamp(dist.mul(0.014), 0.5, 3.4).mul(flicker), max(float(1.5), dist.mul(2.0).div(focal).mul(LEAST * 7)), air);
    const right: N = (cameraWorldMatrix as N).element(0).xyz;
    const upv: N = (cameraWorldMatrix as N).element(1).xyz;
    const qp: N = positionGeometry.xy;
    sm.positionNode = sp.xyz.add(right.mul(qp.x.mul(wide))).add(upv.mul(qp.y.mul(wide)));
    const vuv: N = varying(qp.mul(2.0), "vSparkUV"), vAir: N = varying(air, "vSparkAir");
    const r: N = vuv.length();
    // A fuse burns white at its heart and throws thin needles of fire, now this way and now that.
    const core: N = float(1).sub(smoothstep(0.0, 0.2, r));
    const halo: N = float(1).sub(smoothstep(0.05, 1.0, r));
    const own: N = varying(sp.w, "vSparkId"), turn: N = atan(vuv.y, vuv.x), beat: N = floor(time.mul(24.0)).add(own);
    const chance = (k: number): N => hash(beat.add(k));
    const reach: N = float(1).sub(smoothstep(0.15, 0.55, r.add(chance(13).mul(0.35))));
    const needles: N = pow(abs(sin(turn.mul(2.5).add(chance(0).mul(6.28)))), 26.0).add(pow(abs(sin(turn.mul(1.5).add(chance(77).mul(6.28)))), 40.0)).mul(reach);
    const fire: N = mix(vec3(1.0, 0.42, 0.08).mul(2.2), vec3(1.0, 0.85, 0.55).mul(5.0), clamp(core.add(needles.mul(0.6)), 0.0, 1.0));
    sm.colorNode = vec4(mix(fire, vec3(WEATHER.air).mul(vec3(0.95, 1.0, 1.05)), vAir), 1.0);
    // (Near by, where one sees the shot itself, both draw in, or they would lie over it like a veil.)
    const away: N = varying(smoothstep(10.0, 50.0, dist), "vSparkAway"), soft: N = halo.mul(halo), torn: N = soft.mul(away.mul(0.17));
    sm.opacityNode = clamp(mix(core.add(needles.mul(0.8)).add(mix(soft.mul(halo).mul(0.16), soft.mul(0.55), away)), torn, vAir), 0.0, 1.0);
    this.sparks = new THREE.Mesh(sg, sm);
    this.sparks.name = "fuse-sparks";
    this.sparks.frustumCulled = false;
    this.sparks.renderOrder = 13;
    this.sparks.visible = false;

    // Chains: real links, every other one turned on its side, a chain as long as it is drawn.
    const cm = new THREE.MeshStandardNodeMaterial();
    cm.name = "chains";
    cm.colorNode = mix(color(0x2a2724), color(0x5b5650), smoothstep(0.2, 0.9, normalWorld.y));
    applyCloudShadow(cm);
    cm.metalness = 0.5;
    cm.roughness = 0.55;
    const link: THREE.BufferGeometry[] = [];
    for (let i = 0; i < LINKS; i++) {
      const t = new THREE.TorusGeometry(1, 0.42, 5, 8);
      t.scale(IRON / 0.42, LINK / 2.84 / TAUT, IRON / 0.42);
      if (i % 2) t.rotateY(Math.PI / 2);
      t.translate(0, (i + 0.5) / LINKS - 0.5, 0);
      t.deleteAttribute("uv");
      link.push(t);
    }
    this.chains = new THREE.InstancedMesh(mergeGeometries(link), cm, MAX_CHAINS);
    this.chains.name = "chains";
    this.chains.count = 0;
    this.chains.frustumCulled = false;
    this.chains.castShadow = true;
    this.root.add(this.balls, this.chains, this.sparks);
  }

  private primed = false;
  /** Draw shells, sparks and chains once out of sight, so their shaders compile while loading. */
  prime(on: boolean) {
    const g = this.balls.geometry as THREE.InstancedBufferGeometry;
    const sg = this.sparks.geometry as THREE.InstancedBufferGeometry;
    if (on) {
      if (this.balls.visible || this.sparks.visible || this.chains.count) return;
      this.primed = true;
      this.ballArr.set([0, -500, 0, 0.1], 0);
      this.sparkArr.set([0, -500, 0, 0], 0);
      g.instanceCount = 1;
      sg.instanceCount = 1;
      this.ballAttr.needsUpdate = this.kindAttr.needsUpdate = this.sparkAttr.needsUpdate = true;
      this.balls.visible = this.sparks.visible = true;
      _m.makeTranslation(0, -500, 0);
      this.chains.setMatrixAt(0, _m);
      this.chains.count = 1;
      this.chains.instanceMatrix.needsUpdate = true;
    } else if (this.primed) {
      this.primed = false;
      g.instanceCount = 0;
      sg.instanceCount = 0;
      this.balls.visible = this.sparks.visible = false;
      this.chains.count = 0;
    }
  }

  update(proj: Float32Array, count: number, chains: Float32Array, chainCount: number) {
    let n = 0;
    let ns = 0;
    for (let j = 0; j < count && n < MAX_BALLS; j++) {
      const o = j * PROJECTILE_STRIDE;
      const kind = proj[o];
      // (Stones an engine threw are stones: engines.ts draws them.)
      if (kind >= ProjectileKind.Boulder) continue;
      const i = n++;
      const r = proj[o + 5];
      this.ballArr[i * 4] = proj[o + 2];
      this.ballArr[i * 4 + 1] = proj[o + 3];
      this.ballArr[i * 4 + 2] = proj[o + 4];
      this.ballArr[i * 4 + 3] = r;
      this.kindArr[i] = kind;
      const vx = proj[o + 6], vy = proj[o + 7], vz = proj[o + 8];
      const vl = Math.hypot(vx, vy, vz) || 1;
      this.wayArr[i * 3] = vx / vl;
      this.wayArr[i * 3 + 1] = vy / vl;
      this.wayArr[i * 3 + 2] = vz / vl;
      if ((kind === ProjectileKind.Ball || kind === ProjectileKind.Chain) && vl > 12 && ns < MAX_SPARKS) this.sparkArr.set([proj[o + 2], proj[o + 3], proj[o + 4], -1], ns++ * 4);
      else if ((kind === ProjectileKind.Shell || kind >= ProjectileKind.Hot) && ns < MAX_SPARKS) {
        // The fuse burns at the end of its plug, just off the shell: behind it as it flies, on top where it lies.
        const k = ns * 4, tx = (vx / vl) * -0.9, ty = (vy / vl) * -0.9 + 0.4, tz = (vz / vl) * -0.9, out = (r * 1.15) / (Math.hypot(tx, ty, tz) || 1);
        this.sparkArr[k] = proj[o + 2] + tx * out;
        this.sparkArr[k + 1] = proj[o + 3] + ty * out;
        this.sparkArr[k + 2] = proj[o + 4] + tz * out;
        this.sparkArr[k + 3] = proj[o + 1];
        // A hot ball glows all round, not at a fuse.
        if (kind === ProjectileKind.Hot) this.sparkArr.set([proj[o + 2], proj[o + 3], proj[o + 4]], k);
        ns++;
      }
    }
    const g = this.balls.geometry as THREE.InstancedBufferGeometry;
    g.instanceCount = n;
    this.balls.visible = n > 0;
    if (n > 0) {
      this.ballAttr.clearUpdateRanges();
      this.ballAttr.addUpdateRange(0, n * 4);
      this.ballAttr.needsUpdate = true;
      this.kindAttr.clearUpdateRanges();
      this.kindAttr.addUpdateRange(0, n);
      this.kindAttr.needsUpdate = true;
      this.wayAttr.clearUpdateRanges();
      this.wayAttr.addUpdateRange(0, n * 3);
      this.wayAttr.needsUpdate = true;
    }
    const sg = this.sparks.geometry as THREE.InstancedBufferGeometry;
    sg.instanceCount = ns;
    this.sparks.visible = ns > 0;
    if (ns > 0) {
      this.sparkAttr.clearUpdateRanges();
      this.sparkAttr.addUpdateRange(0, ns * 4);
      this.sparkAttr.needsUpdate = true;
    }

    const nc = Math.max(0, Math.min(MAX_CHAINS, chainCount | 0));
    for (let i = 0; i < nc; i++) {
      const o = i * CHAIN_STRIDE;
      _p.set((chains[o] + chains[o + 3]) / 2, (chains[o + 1] + chains[o + 4]) / 2, (chains[o + 2] + chains[o + 5]) / 2);
      _d.set(chains[o + 3] - chains[o], chains[o + 4] - chains[o + 1], chains[o + 5] - chains[o + 2]);
      const len = _d.length();
      if (len > 1e-4) _q.setFromUnitVectors(_up, _d.multiplyScalar(1 / len));
      else _q.identity();
      _s.set(1, Math.max(len, 0.01), 1);
      _m.compose(_p, _q, _s);
      this.chains.setMatrixAt(i, _m);
    }
    this.chains.count = nc;
    if (nc > 0) this.chains.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.balls.geometry.dispose();
    this.sparks.geometry.dispose();
    this.chains.geometry.dispose();
    for (const m of [this.balls, this.sparks, this.chains]) (m.material as THREE.Material).dispose();
  }
}
