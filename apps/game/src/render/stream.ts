// The stream's water: a ribbon along the centreline across the whole land
// (through the gorges at both ends), flat at the water level and a little
// wider than the water. Each vertex carries its distance along the stream and
// across it, for ripples that flow downstream; the shader works out the depth
// per pixel from the channel's shape, so the water is clear over the pebbles
// at the edges, with the sun's light dancing on them, and green and deep in
// the middle. It carries the sky, under it the dark line of the woods, and low
// down the bank across from you; it breaks in white along its edges, and is
// clipped to the channel. In deep winter ice grows out from its banks.
//
// Where it meets a bridge's post or a stone it heaps up before it and trails a
// wake: a patch of foam for each, laid on the water in one mesh of its own.

import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, clamp, color, dot, exp, float, max, mix, normalize, positionWorld, pow, reflect, sign, sin, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3 } from "three/tsl";
import { STREAM, streamOffset, streamSlope, streamWidth, MID_Z } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { turfAt } from "./groundPaint";
import type { Sky } from "./sky";
import type { StylePreset } from "./styles";
import { noAoNormal, type N } from "./tslUtils";
import { streamEdgeNode } from "./valleyNodes";
import { PIER_POSTS, STREAM_STONES } from "./valleyWays";
import { WEATHER } from "./weather";

/** Metres per second the water runs (towards -x). */
const FLOW = 0.45;
const ACROSS = [-1, -0.5, 0, 0.5, 1];

/** The ribbon, from x = -reach to +reach. */
export function buildStreamGeometry(reach = 1500): THREE.BufferGeometry {
  // Fine near the battlefield, coarser out in the hills.
  const xs: number[] = [];
  for (let x = -130; x <= 130; x += 1) xs.push(x);
  let step = 1;
  for (let x = 130; x < reach; ) {
    step *= 1.045;
    x += step;
    xs.push(x);
    xs.unshift(-x);
  }
  const nA = ACROSS.length;
  const pos = new Float32Array(xs.length * nA * 3);
  const along = new Float32Array(xs.length * nA);
  const across = new Float32Array(xs.length * nA);
  const side = new Float32Array(xs.length * nA * 2);
  let s = 0;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    if (i > 0) {
      const px = xs[i - 1];
      s += Math.hypot(x - px, streamOffset(x) - streamOffset(px));
    }
    const zc = MID_Z + streamOffset(x);
    const sl = streamSlope(x);
    const l = Math.hypot(1, sl);
    const nx = -sl / l, nz = 1 / l;
    const half = streamWidth(x) / 2 + 1.0;
    for (let k = 0; k < nA; k++) {
      const off = ACROSS[k] * half;
      const vx = x + nx * off, vz = zc + nz * off;
      const o = i * nA + k;
      pos[o * 3] = vx;
      pos[o * 3 + 1] = STREAM.level;
      pos[o * 3 + 2] = vz;
      along[o] = s;
      across[o] = off;
      side.set([nx, nz], o * 2);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    for (let k = 0; k < nA - 1; k++) {
      const a = i * nA + k, b = a + 1, c = a + nA, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("aAlong", new THREE.BufferAttribute(along, 1));
  g.setAttribute("aAcross", new THREE.BufferAttribute(across, 1));
  // Which way "across" points there.
  g.setAttribute("aSide", new THREE.BufferAttribute(side, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function makeStreamMaterial(style: StylePreset, sky: Sky, noise: THREE.Texture, time: N): THREE.MeshStandardNodeMaterial {
  const W = style.water;
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-stream`;
  mat.metalness = 0;
  const along: N = varying(attribute("aAlong", "float"), "vAlong");
  const across: N = varying(attribute("aAcross", "float"), "vAcross");
  const wp: N = positionWorld;
  // Depth per pixel from the channel's own shape (as content's valleyHeight cuts it):
  // the bed falls as (1 - q^2) from the water's edge (q = 1) to the middle (q = 0).
  const { edge, half } = streamEdgeNode(wp.x, wp.z);
  const q: N = clamp(edge.add(half).div(half), 0.0, 2.0);
  const depth: N = float(STREAM.depth).mul(float(1).sub(q.mul(q)));
  // Only inside the channel: where the coarse far ground dips under the water level, no water shows.
  mat.alphaTest = 0.5;
  mat.opacityNode = float(1).sub(step(0.25, edge));
  // Two layers of ripples drifting downstream at different speeds, drawn out along the current, and a slow swirl; calmer to the eye far off.
  const flow: N = time.mul(FLOW);
  const toEye: N = cameraPosition.sub(wp);
  const dist: N = toEye.length();
  const near: N = float(1).sub(smoothstep(20.0, 150.0, dist)).mul(0.65).add(0.35);
  const n1: N = texture(noise, vec2(along.add(flow).div(11.0), across.div(3.4)));
  const n2: N = texture(noise, vec2(along.add(flow.mul(1.7)).div(3.9), across.div(1.3).add(0.37)));
  const n3: N = texture(noise, vec2(along.add(flow.mul(0.5)).div(23.0), across.div(11.0).add(0.71)));
  const ripple: N = vec2(n1.g.sub(0.5).mul(0.5).add(n2.g.sub(0.5).mul(0.7)), n1.r.sub(0.5).mul(0.9).add(n2.r.sub(0.5).mul(1.1)).add(n3.r.sub(0.5).mul(0.5))).mul(near.mul(0.34));
  const nrm: N = normalize(vec3(ripple.x, 1.0, ripple.y));
  // Foam in broken lines at the water's edge.
  const lap: N = texture(noise, vec2(along.add(flow.mul(0.8)).div(2.3), across.div(1.1).add(0.5))).r;
  const foamEdge: N = float(1).sub(smoothstep(-0.55, -0.05, edge.add(lap.sub(0.5).mul(0.5)))).mul(smoothstep(-0.9, -0.35, edge)).mul(smoothstep(0.35, 0.6, lap));
  const streaks: N = smoothstep(0.42, 0.75, texture(noise, vec2(along.add(flow.mul(1.3)).div(1.7), across.div(0.6))).g);
  const foam: N = clamp(foamEdge.mul(0.55).mul(streaks.mul(0.7).add(0.4)), 0, 1);
  // Ice: a shelf along each bank with a broken rim, wider on some stretches than on others. It lies still, so it is read where it is and not where the water has got to.
  const shelf: N = texture(noise, vec2(along.div(23.0), across.div(11.0).add(0.71))), chip: N = texture(noise, vec2(along, across).div(4.3).add(0.5));
  const ice: N = smoothstep(-1.25, -1.05, edge.add(shelf.r.sub(0.5).mul(2.6)).add(chip.r.sub(0.5).mul(0.3)).add(chip.b.mul(0.12))).mul(smoothstep(0.5, 0.9, WEATHER.snow));
  const sideways: N = varying(attribute("aSide", "vec2"), "vSide");
  mat.colorNode = Fn(() => {
    const viewDir: N = toEye.div(dist).negate();
    const r: N = reflect(viewDir, nrm);
    const fres: N = pow(float(1).sub(max(dot(viewDir.negate(), nrm), 0.0)), 4.0).mul(0.86).add(0.07);
    // What it carries: the sky, and low down the ragged line of the woods and hills across the valley.
    const bearing: N = r.x.div(max(r.z.abs(), 0.05));
    const line: N = texture(noise, vec2(bearing.mul(0.6), 0.31)).g.mul(0.12).add(0.05);
    const skyRefl: N = sky.skyColor(normalize(vec3(r.x, max(r.y, 0.03), r.z)), false);
    const woods: N = mix(color(0x1f3a2c), color(0x5d6b3a), smoothstep(0.35, 0.65, n1.r)).mul(WEATHER.air).mul(0.8);
    const above: N = mix(woods, skyRefl, smoothstep(line, line.add(0.06), r.y)).toVar();
    // Looked at along its surface, it shows the bank over there: how high up that bank does this ripple look?
    const over: N = r.x.mul(sideways.x).add(r.z.mul(sideways.y));
    const high: N = r.y.mul(half.sub(across.mul(sign(over))).add(0.4)).div(max(abs(over), 0.05));
    const top: N = n3.g.mul(0.6).add(0.3);
    const bank: N = mix(color(style.ground.wetMud), color(style.ground.grassDark).mul(WEATHER.grass), smoothstep(0.12, 0.5, high)).mul(WEATHER.air).mul(n1.g.mul(0.5).add(0.45));
    above.assign(mix(above, mix(bank, vec3(0.42, 0.5, 0.62), WEATHER.snow.mul(0.7)), float(1).sub(smoothstep(top.sub(0.25), top.add(0.2), high))));
    // The bed: pebbles, seen clearly where it is shallow, with the light that the ripples gather running over them; then deep green.
    const turf = turfAt(wp.xz.add(ripple.mul(depth).mul(1.4)), dist);
    const net: N = texture(noise, vec2(along.add(flow.mul(0.6)), across).div(2.6)).b.min(texture(noise, vec2(across.add(flow.mul(0.4)), along).div(3.3).add(0.4)).b.mul(1.2));
    const bright: N = float(1).sub(smoothstep(0.0, 0.16, net)).mul(near).mul(0.55);
    const bed: N = color(style.ground.gravel).mul(turf.earth.mul(1.2).add(0.25)).mul(bright.add(0.85));
    const murk: N = float(1).sub(exp(depth.mul(-2.3)));
    const body: N = mix(bed.mul(color(0xcfe8dc)), mix(color(W.shallow), color(W.deep), smoothstep(0.2, 0.95, depth)), murk);
    const c: N = mix(body, above, clamp(fres.mul(W.reflect), 0.0, 1.0)).toVar();
    // Strokes of light where a ripple turns up to the sky.
    const stroke: N = smoothstep(0.57, 0.66, n1.g.mul(0.55).add(n2.g.mul(0.45))).mul(0.3).mul(near);
    c.assign(mix(c, skyRefl, stroke));
    c.assign(mix(c, vec3(0.86, 0.9, 0.9), foam.mul(0.72)));
    // Grey ice with white cracks in it, and snow on it towards the bank.
    const crackle: N = float(1).sub(smoothstep(0.0, 0.05, texture(noise, vec2(along, across).div(6.5)).b));
    c.assign(mix(c, mix(vec3(0.42, 0.55, 0.62), vec3(0.86, 0.9, 0.96), max(crackle.mul(0.6), smoothstep(-0.62, 0.0, edge.add(chip.r.sub(0.5).mul(0.8))))), ice.mul(0.94)));
    return c;
  })();
  mat.normalNode = transformNormalToView(normalize(mix(nrm, vec3(0, 1, 0), ice)));
  mat.roughnessNode = mix(float(0.09), float(0.6), max(foam, ice.mul(0.6)));
  applyCloudShadow(mat, { snow: false });
  return mat;
}

/** The foam's patches: for each thing in the stream a flat square from a little above it to where its wake is gone (metres). */
const PATCH = { before: 1.3, behind: 5.2, half: 1.9 };

/** One patch for each of the bridges' posts and each stone; aFoam: metres downstream of it, metres beside it, its half width, a number of its own. */
export function buildFoamGeometry(): THREE.BufferGeometry {
  const things: Array<readonly [number, number, number]> = [...PIER_POSTS.map(([x, z]) => [x, z, 0.16] as const), ...STREAM_STONES.map(([x, z, r]) => [x, z, r * 0.78] as const)];
  const pos: number[] = [], foam: number[] = [], idx: number[] = [];
  things.forEach(([x, z, r], i) => {
    // The water runs towards -x; the patch lies along the stream there.
    const l = Math.hypot(1, streamSlope(x)), dx = -1 / l, dz = -streamSlope(x) / l, long = PATCH.behind * (0.55 + r * 0.7);
    const at = (s: number, t: number) => {
      pos.push(x + dx * s - dz * t, STREAM.level + 0.018, z + dz * s + dx * t);
      foam.push(s, t, r, (i * 0.381) % 1);
    };
    const o = i * 4;
    at(-PATCH.before, -PATCH.half);
    at(-PATCH.before, PATCH.half);
    at(long, -PATCH.half);
    at(long, PATCH.half);
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute("aFoam", new THREE.Float32BufferAttribute(foam, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

export function makeFoamMaterial(noise: THREE.Texture, time: N): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = "stream-foam";
  mat.transparent = true;
  mat.depthWrite = false;
  mat.side = THREE.DoubleSide;
  mat.metalness = 0;
  mat.roughness = 0.7;
  const f: N = varying(attribute("aFoam", "vec4"), "vFoam");
  const s: N = f.x, t: N = f.y, r: N = f.z;
  const run: N = time.mul(FLOW * 1.6).add(f.w.mul(7));
  const rough: N = texture(noise, vec2(s.sub(run).div(2.6), t.div(1.5).add(f.w))).g, fine: N = texture(noise, vec2(s.sub(run.mul(1.3)).div(0.9), t.div(0.7))).r;
  const d: N = vec2(s, t).length().add(rough.sub(0.5).mul(0.22));
  // Heaped up before it, thin and broken at its sides; then two arms that spread and tremble as they go, and broken white between them.
  const collar: N = float(1).sub(smoothstep(r.mul(0.96), r.add(0.28), d)).mul(smoothstep(0.34, 0.6, rough.add(fine.sub(0.5).mul(0.6))).mul(0.65).add(0.35)).mul(float(1).sub(smoothstep(-0.9, 0.7, s.div(r.add(0.2)))).mul(0.65).add(0.35));
  const down: N = max(s, 0);
  const spread: N = r.mul(0.95).add(down.mul(0.2)).add(sin(down.mul(3.1).sub(run.mul(2))).mul(0.05));
  const fade: N = exp(down.mul(-0.5).div(r.add(0.55)));
  const arms: N = float(1).sub(smoothstep(0.0, down.mul(0.05).add(0.17), abs(abs(t).sub(spread)).add(fine.sub(0.5).mul(0.2)))).mul(smoothstep(-0.1, 0.25, s)).mul(smoothstep(0.3, 0.62, rough.add(fine.sub(0.5).mul(0.5)))).mul(0.8);
  const churn: N = float(1).sub(smoothstep(spread.mul(0.4), spread, abs(t))).mul(smoothstep(0, 0.3, s)).mul(smoothstep(0.5, 0.68, rough.mul(0.6).add(fine.mul(0.45)))).mul(0.8);
  mat.colorNode = vec3(0.86, 0.9, 0.9);
  mat.opacityNode = clamp(max(collar, max(arms, churn).mul(fade)).mul(fine.mul(0.8).add(0.5)), 0, 1).mul(0.86).mul(float(1).sub(WEATHER.snow.mul(0.5)));
  noAoNormal(mat);
  applyCloudShadow(mat, { snow: false });
  return mat;
}
