// The heaped clouds of a fair sky: some forty of them on one level high over
// the valley, near ones overhead and the rest in ranks down to the horizon,
// each a square of the cloud sheet (cloudSheet) turned to the camera and lit by
// the sun or the moon where it stands in the sky: bright on its side, blue in
// the creases and under the flat base, the edge on fire when it is behind. They
// ride the game's wind with their shadows on the land. How many are out is the
// mood's (its `clouds`); a sky quite covered is the dome's own (sky.ts), and
// then these are the dark scud that blows along under it.

import * as THREE from "three/webgpu";
import { Fn, attribute, cameraPosition, clamp, cross, dot, exp, float, floor, fract, max, mix, normalize, pow, smoothstep, sqrt, texture, varying, vec2, vec3, vec4 } from "three/tsl";
import { Rng } from "@keepfall/core";
import { CLOUD_CELL_H, CLOUD_CELL_W, CLOUD_COLS, CLOUD_KINDS, CLOUD_ROWS, cloudSheet } from "./cloudSheet";
import type { Sky } from "./sky";
import { noAoNormal, type N } from "./tslUtils";

const COUNT = 46;
/** The clouds stand in a square this far each way (in heights of the cloud level), and drift out of one side and in at the other. */
const REACH = 13;
/** Where their squares are drawn (m): behind the far mountains, before the dome. */
const FAR = 3920;
/** The dome moves its noise by this much a height of the cloud level: the same drift carries both. */
const DOME = 0.047;

let sheet: THREE.DataTexture | null = null;

function cloudTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  const t = new THREE.DataTexture(cloudSheet(), CLOUD_CELL_W * CLOUD_COLS, CLOUD_CELL_H * CLOUD_ROWS, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = "cloud-sheet";
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  sheet = t;
  return t;
}

export function cloudHeaps(sky: Sky): THREE.Mesh {
  const rng = new Rng(8501);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  // Where each stands, how high its base, its width, which cell, mirrored or not, and its place in the order they come out in.
  const at = new Float32Array(COUNT * 4), what = new Float32Array(COUNT * 4);
  const list: Array<{ x: number; z: number; h: number; w: number; cell: number; flip: number; rank: number }> = [];
  for (let i = 0; i < COUNT; i++) {
    // Spread evenly over the square by a low-discrepancy walk, so there is never a bald half to the sky.
    const u = (0.5 + i * 0.7548776662) % 1, v = (0.5 + i * 0.5698402909) % 1;
    list.push({
      x: (u * 2 - 1) * REACH,
      z: (v * 2 - 1) * REACH,
      h: 0.92 + rng.next() * 0.3,
      w: 1.5 + Math.pow(rng.next(), 1.6) * 2.4,
      cell: i % CLOUD_KINDS,
      flip: rng.next() < 0.5 ? -1 : 1,
      rank: (i * 0.618034 + rng.next() * 0.1) % 1,
    });
  }
  // Far ones first, so near ones lie over them (they drift little in a battle).
  list.sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z));
  list.forEach((c, i) => {
    at.set([c.x, c.z, c.h, c.w], i * 4);
    what.set([c.cell, c.flip, c.rank, rng.next()], i * 4);
  });
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 4));
  g.setAttribute("aWhat", new THREE.InstancedBufferAttribute(what, 4));
  g.instanceCount = COUNT;

  const u = sky.u;
  const sun: N = sky.discDir;
  const m = new THREE.MeshBasicNodeMaterial();
  m.name = "cloud-heaps";
  m.transparent = true;
  m.depthWrite = false;
  m.fog = false;
  m.side = THREE.DoubleSide;
  noAoNormal(m);
  const A: N = attribute("aAt", "vec4"), K: N = attribute("aWhat", "vec4"), lp: N = attribute("position", "vec3");
  const wrap = (x: N): N => fract(x.div(REACH * 2).add(0.5)).sub(0.5).mul(REACH * 2);
  const px: N = wrap(A.x.add(sky.cloudDrift.x.div(DOME))), pz: N = wrap(A.y.add(sky.cloudDrift.y.div(DOME)));
  const p: N = vec3(px, A.z, pz);
  const d: N = p.length();
  const dir: N = p.div(d);
  const right: N = normalize(vec3(dir.z, 0, dir.x.negate()));
  const up: N = cross(dir, right);
  // How many are out: each comes at its own share of cover, swelling as it does.
  const cover: N = clamp((u.clouds as N).sub(0.08).div(0.62), 0, 1);
  const out: N = smoothstep(K.z.sub(0.1), K.z.add(0.03), cover);
  const edge: N = float(1).sub(smoothstep(REACH * 0.86, REACH, max(px.abs() as N, pz.abs() as N)));
  const w: N = A.w.mul(FAR).div(d).mul(out.mul(0.4).add(0.6)).mul(cover.mul(0.35).add(0.82)).mul(out.greaterThan(0.001).select(1, 0));
  const h: N = w.mul(CLOUD_CELL_H / CLOUD_CELL_W);
  m.positionNode = cameraPosition.add(dir.mul(FAR)).add(right.mul(lp.x.mul(w))).add(up.mul(lp.y.mul(h)));

  const col: N = K.x.mod(CLOUD_COLS), row: N = floor(K.x.div(CLOUD_COLS));
  const vUv: N = varying(vec2(lp.x.mul(K.y).add(0.5).mul(0.98).add(0.01).add(col).div(CLOUD_COLS), lp.y.mul(0.98).add(0.01).add(row).div(CLOUD_ROWS)), "vCloudUv");
  // The sun as this cloud sees it: to its right, above it, and before it.
  const vSun: N = varying(vec3((dot(sun, right) as N).mul(K.y), dot(sun, up) as N, (dot(sun, dir) as N).negate()), "vCloudSun");
  const vDir: N = varying(dir.add(right.mul(lp.x.mul(w).div(FAR))).add(up.mul(lp.y.mul(h).div(FAR))), "vCloudDir");
  const vOut: N = varying(out.mul(edge), "vCloudOut");
  const s: N = texture(cloudTexture(), vUv);
  const full: N = Fn(() => {
    const nx: N = s.r.mul(2).sub(1), ny: N = s.g.mul(2).sub(1);
    const n: N = vec3(nx, ny, sqrt(max(float(1).sub(nx.mul(nx)).sub(ny.mul(ny)), 0)));
    const eye: N = normalize(vDir);
    const toSun: N = max(dot(eye, sun), 0);
    const facing: N = dot(n, vSun).mul(0.5).add(0.5);
    // Light comes round a cloud: three soft tones, not a hard edge. Creases and the base keep to the shade.
    const lit: N = smoothstep(0.26, 0.86, facing.add(vSun.y.mul(0.08))).mul(s.b.mul(1.25).sub(0.12)).add(s.b.sub(0.55).mul(0.3));
    // Under a closed deck no sun reaches their tops.
    const deck: N = smoothstep(0.66, 0.84, u.clouds as N);
    const c: N = mix((u.cloudShade as N).mul(deck.mul(-0.2).add(0.95)), (u.cloudColor as N).mul(deck.mul(-0.7).add(1.25)), clamp(lit, 0, 1)).toVar();
    // Behind it the sun or the moon: its thin edges burn, and the whole takes a little of the glow.
    const thin: N = float(1).sub(smoothstep(0.5, 1.0, s.a)).mul(smoothstep(0.2, 0.5, s.b));
    c.addAssign((u.glow as N).mul(pow(toSun, 5).mul(0.12).add(pow(toSun, 6).mul(thin).mul(1.5))));
    // Far ones take the colour of the sky they stand in, as far hills do.
    const hi: N = max(eye.y, 0);
    const toward: N = dot(normalize(eye.xz as N), normalize(sun.xz as N));
    c.assign(mix(c, mix(u.away as N, u.haze as N, smoothstep(-0.6, 0.9, toward)), exp(hi.div(0.1).negate()).mul(0.6)));
    const a: N = s.a.mul(vOut).mul(smoothstep(0.004, 0.05, hi));
    return vec4(c, a);
  })();
  m.colorNode = full.rgb;
  m.opacityNode = full.a;

  const mesh = new THREE.Mesh(g, m);
  mesh.name = "cloud-heaps";
  mesh.frustumCulled = false;
  mesh.renderOrder = -900;
  mesh.castShadow = mesh.receiveShadow = false;
  return mesh;
}
