// The stream's water: a ribbon along the centreline across the whole land
// (through the gorges at both ends), flat at the water level and a little
// wider than the water. Each vertex carries its distance along the stream and
// across it, for ripples that flow downstream; the shader works out the depth
// per pixel from the channel's shape, so the water is clear over the pebbles
// at the edges, with the sun's light dancing on them, and green and deep in
// the middle. It carries the sky, and under it the dark line of the woods; it
// breaks in white along the banks and behind the bridge piers, and is clipped
// to the channel.

import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, clamp, color, dot, exp, float, max, mix, normalize, positionWorld, pow, reflect, smoothstep, step, texture, transformNormalToView, varying, vec2, vec3 } from "three/tsl";
import { STREAM, streamOffset, streamSlope, streamWidth, MID_Z } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { turfAt } from "./groundPaint";
import type { Sky } from "./sky";
import type { StylePreset } from "./styles";
import type { N } from "./tslUtils";
import { streamEdgeNode } from "./valleyNodes";
import { PIER_POSTS } from "./valleyWays";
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
  // Foam: in broken lines at the water's edge, and around and behind each pier post.
  const lap: N = texture(noise, vec2(along.add(flow.mul(0.8)).div(2.3), across.div(1.1).add(0.5))).r;
  const foamEdge: N = float(1).sub(smoothstep(-0.55, -0.05, edge.add(lap.sub(0.5).mul(0.5)))).mul(smoothstep(-0.9, -0.35, edge)).mul(smoothstep(0.35, 0.6, lap));
  let pier: N = float(0);
  for (const [px, pz] of PIER_POSTS) {
    const dx: N = wp.x.sub(px);
    const dz: N = wp.z.sub(pz);
    const ring: N = float(1).sub(smoothstep(0.18, 0.75, dx.mul(dx).add(dz.mul(dz)).sqrt()));
    // The water runs towards -x: the wake trails that way only, widening and fading (none upstream).
    const down: N = max(dx.negate(), 0.0);
    const wake: N = exp(down.mul(-0.45)).mul(float(1).sub(smoothstep(0.05, down.mul(0.18).add(0.3), abs(dz)))).mul(smoothstep(0.0, 0.35, down));
    pier = max(pier, max(ring, wake));
  }
  const streaks: N = smoothstep(0.42, 0.75, texture(noise, vec2(along.add(flow.mul(1.3)).div(1.7), across.div(0.6))).g);
  const foam: N = clamp(foamEdge.mul(0.5).add(pier.mul(0.85)).mul(streaks.mul(0.7).add(0.4)), 0, 1);
  mat.colorNode = Fn(() => {
    const viewDir: N = toEye.div(dist).negate();
    const r: N = reflect(viewDir, nrm);
    const fres: N = pow(float(1).sub(max(dot(viewDir.negate(), nrm), 0.0)), 4.0).mul(0.86).add(0.07);
    // What it carries: the sky, and low down the ragged line of the woods and hills across the valley.
    const bearing: N = r.x.div(max(r.z.abs(), 0.05));
    const line: N = texture(noise, vec2(bearing.mul(0.6), 0.31)).g.mul(0.12).add(0.05);
    const skyRefl: N = sky.skyColor(normalize(vec3(r.x, max(r.y, 0.03), r.z)), false);
    const woods: N = mix(color(0x1f3a2c), color(0x5d6b3a), smoothstep(0.35, 0.65, n1.r)).mul(WEATHER.air).mul(0.8);
    const above: N = mix(woods, skyRefl, smoothstep(line, line.add(0.06), r.y));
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
    return c;
  })();
  mat.normalNode = transformNormalToView(nrm);
  mat.roughnessNode = mix(float(0.09), float(0.6), foam);
  applyCloudShadow(mat, { snow: false });
  return mat;
}
