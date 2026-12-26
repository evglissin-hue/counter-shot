// How a tree or a bush is drawn: one instanced mesh per kind, its wood and its
// squares of painted leaves (treeShapes, leafAtlas) in one geometry. The
// vertex stage stands each plant in its place, bends it in the match's wind
// and turns every square of leaves to whoever looks: the camera, or the sun
// when the shadow map is drawn, so a crown is full and throws a full shadow
// from every side. The leaves tremble a little in the wind on top of the lean.
//
// The light: a crown is lit as heaps of round clumps, not as flat squares, so
// each square's normal swells from its middle and leans out from the crown;
// leaves between you and a low sun let some of its light through.

import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  cameraWorldMatrix,
  color,
  cos,
  cross,
  dot,
  float,
  fract,
  max,
  min,
  mix,
  normalize,
  positionWorld,
  pow,
  sin,
  smoothstep,
  step,
  texture,
  transformDirection,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { ATLAS_H, ATLAS_W, CELLS, leafLevels } from "./leafAtlas";
import { applyCloudShadow } from "./clouds";
import { plantLean } from "./plantWind";
import { RAMP, type PlantColors } from "./treeRaster";
import { SHED, type Soup } from "./treeShapes";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";
import { WIND_MAX, type WindField } from "./windField";

/** Bare twigs in winter. */
export const TWIG = 0x5d5044;

let sheet: THREE.DataTexture | null = null;

/** The leaf sheet as a texture, with its own levels (each keeps the leaves' cover). */
export function leafTexture(): THREE.DataTexture {
  if (sheet) return sheet;
  const L = leafLevels();
  const t = new THREE.DataTexture(L[0].data, ATLAS_W, ATLAS_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = "leaf-sheet";
  t.mipmaps = L.map((l) => ({ data: l.data, width: l.w, height: l.h }));
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  sheet = t;
  return t;
}

/** One plant: where it stands, how it is turned, its width and height scale and the tint of its leaves. */
export interface PlantSpot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  r: number;
  g: number;
  b: number;
}

/** A plant's geometry, instanced over its spots. */
export function plantGeometry(soup: Soup, spots: PlantSpot[]): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(soup.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(soup.nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(soup.uv, 2));
  const n = soup.part.length;
  const leaf = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) leaf.set([soup.off[i * 2], soup.off[i * 2 + 1], soup.part[i], soup.shade[i]], i * 4);
  g.setAttribute("aLeaf", new THREE.BufferAttribute(leaf, 4));
  if (soup.axis.some((x) => x !== 0)) g.setAttribute("aAxis", new THREE.Float32BufferAttribute(soup.axis, 3));
  g.setIndex(soup.idx);
  const at = new Float32Array(spots.length * 4), size = new Float32Array(spots.length * 2), tint = new Float32Array(spots.length * 3);
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  let reach = 0;
  for (let i = 0; i < soup.pos.length; i += 3) reach = Math.max(reach, Math.hypot(soup.pos[i], soup.pos[i + 1], soup.pos[i + 2]) + Math.hypot(soup.off[(i / 3) * 2], soup.off[(i / 3) * 2 + 1]));
  spots.forEach((s, i) => {
    at.set([s.x, s.y, s.z, s.yaw], i * 4);
    size.set([s.w, s.h], i * 2);
    tint.set([s.r, s.g, s.b], i * 3);
    const k = reach * Math.max(s.w, s.h) + 1;
    box.expandByPoint(p.set(s.x - k, s.y - k, s.z - k)).expandByPoint(p.set(s.x + k, s.y + k, s.z + k));
  });
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(at, 4));
  g.setAttribute("aSize", new THREE.InstancedBufferAttribute(size, 2));
  g.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
  g.instanceCount = spots.length;
  g.boundingBox = box;
  g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return g;
}

export interface PlantLook {
  name: string;
  colors: PlantColors;
  /** The plant's height (model metres) that counts as 1 up the stem, and how far its top leans per unit of the wind's bend (m). */
  height: number;
  lean: number;
  /** Its leaves are sprays along branches (a spruce) and not clusters. */
  sprays?: boolean;
  /** How much of a low sun comes through its leaves (0 to 1). */
  glow?: number;
  /** How far towards the sun a leaf looks before its neighbours shade it (m). */
  open?: number;
  /** How far a leaf trembles (radians at a full wind). */
  tremble?: number;
  /** It stands bare while snow lies: how many cells of its leaves' size the leaf sheet has across and up (treeShapes.BARE). */
  bare?: readonly [number, number];
  /** 1 where this pixel of the plant is drawn (a tree handing over to its far card). */
  visible?: () => N;
}

/** The material of one kind of plant. `sun`: the direction to the sun (a node). */
export function plantMaterial(L: PlantLook, wind: WindField, time: N, sun: N): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = L.name;
  mat.metalness = 0;
  mat.roughness = 0.95;
  mat.side = THREE.DoubleSide;
  const P = L.colors;

  // --- where it stands ---
  const at: N = attribute("aAt", "vec4");
  const size: N = attribute("aSize", "vec2");
  const leaf: N = attribute("aLeaf", "vec4");
  const lp: N = attribute("position", "vec3");
  const cy: N = cos(at.w), sy: N = sin(at.w);
  const turn = (v: N): N => vec3(v.x.mul(cy).add(v.z.mul(sy)), v.y, v.z.mul(cy).sub(v.x.mul(sy)));
  const stem: N = turn(lp.mul(vec3(size.x, size.y, size.x))).add(at.xyz);
  const lean: N = plantLean(wind, time, vec2(at.x, at.z), lp.y.div(L.height), L.lean, leaf.z);

  // --- its leaves, turned to the viewer ---
  const right: N = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
  const up: N = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
  const back: N = cameraWorldMatrix.mul(vec4(0, 0, 1, 0)).xyz;
  const blow: N = min(wind.at(vec2(at.x, at.z)).length().div(WIND_MAX), 1.2);
  const beat: N = sin(time.mul(4.3).add(lp.x.mul(2.7)).add(lp.y.mul(1.9)).add(lp.z.mul(3.1)).add(at.x));
  const shake: N = beat.mul(blow.mul(L.tremble ?? 0.09).add(0.012));
  const isLeaf: N = leaf.z;
  // A cluster: square to the viewer, a little in front of the point it hangs from, so it hides the twig that bears it.
  const c: N = cos(shake), s: N = sin(shake);
  const ox: N = leaf.x.mul(c).sub(leaf.y.mul(s)), oy: N = leaf.x.mul(s).add(leaf.y.mul(c));
  const span: N = max(leaf.xy.length(), 1e-4);
  let off: N = right.mul(ox).add(up.mul(oy)).add(back.mul(span.mul(0.2))).mul(size.x.add(size.y).mul(0.5));
  const winter: N = step(0.5, WEATHER.snow);
  // Bare, a tree has lost many of its clusters, and the rest are twigs (treeShapes.inWinter).
  if (L.bare) off = off.mul(max(float(1).sub(winter), step(SHED, fract(lp.x.mul(7.31).add(lp.y.mul(3.17)).add(lp.z.mul(5.73))))));
  let swell: N = right.mul(leaf.x).add(up.mul(leaf.y)).div(span).mul(0.8);
  if (L.sprays) {
    // A spray: across its branch, square to the line of sight.
    const axis: N = turn(attribute("aAxis", "vec3"));
    const across: N = cross(axis, back);
    const w: N = across.div(max(across.length(), 1e-4));
    const isSpray: N = dot(axis, axis).greaterThan(0.5);
    off = isSpray.select(w.mul(leaf.x).mul(size.x).add(vec3(0, shake.mul(lp.x.abs().add(lp.z.abs())).mul(0.35), 0)), off);
    swell = isSpray.select(w.mul(leaf.x.sign()).mul(0.5), swell);
  }
  const root: N = stem.add(lean).toVar();
  const spread: N = off.mul(isLeaf).toVar();
  mat.positionNode = root.add(spread);
  // Where a leaf asks for its shadow: not where its square lies but on the plane through its root that faces the sun, a little nearer the sun.
  // A square would otherwise cut its own shadow, and its neighbours', in straight lines.
  mat.receivedShadowPositionNode = varying(root.add(spread.sub(sun.mul(dot(spread, sun)))).add(sun.mul(isLeaf.mul(L.open ?? 0.35))), "vPlantLight");

  // --- the light on it ---
  // Leaves lean to the sky a little more than the crown's own round, so its underside takes the light that comes through from above.
  const vN: N = varying(turn(attribute("normal", "vec3")).add(swell.add(vec3(0, 0.32, 0)).mul(leaf.z)), "vPlantN");
  let uv: N = attribute("uv", "vec2");
  if (L.bare) {
    const T = CELLS.twigs, own: N = fract(uv.mul(vec2(L.bare[0], L.bare[1])));
    uv = mix(uv, vec2(own.x.mul(T.w).add(T.x).div(ATLAS_W), float(1).sub(float(T.y + T.h).sub(own.y.mul(T.h)).div(ATLAS_H))), winter.mul(leaf.z));
  }
  const vUv: N = varying(uv, "vPlantUv");
  const vLeaf: N = varying(leaf.zw, "vPlantLeaf");
  const vTint: N = varying(attribute("aTint", "vec3"), "vPlantTint");
  mat.normalNode = transformDirection(normalize(vN) as N, cameraViewMatrix);

  // --- its colour ---
  const stroke: N = texture(leafTexture(), vUv);
  const part: N = vLeaf.x, shade: N = vLeaf.y;
  const cover: N = part.lessThan(0.5).or(stroke.a.greaterThan(0.5));
  mat.maskNode = L.visible ? cover.and(L.visible().greaterThan(0.5)) : cover;
  // The shadow map reaches the battlefield only, where no tree hands over to its card.
  mat.maskShadowNode = cover;
  const leaves: N = Fn(() => {
    const k: N = shade.mul(RAMP.shade).add(stroke.r.sub(0.5).mul(RAMP.value)).add(stroke.g.sub(0.5).mul(RAMP.warm)).toVar();
    const c: N = mix(color(P.leafDark), color(P.leaf), smoothstep(RAMP.dark[0], RAMP.dark[1], k)).toVar();
    c.assign(mix(c, color(P.leafLight), smoothstep(RAMP.light[0], RAMP.light[1], k)));
    c.mulAssign(stroke.r.mul(RAMP.stroke).add(1 - RAMP.stroke * 0.5));
    // The season's tint and the tree's own are on the leaves only.
    c.mulAssign(WEATHER.leaf.mul(vTint));
    if (P.flower !== undefined) c.assign(mix(c, color(P.flower).mul(stroke.r.mul(0.8).add(0.55)).mul(float(1).sub(WEATHER.snow.mul(0.6))), stroke.b));
    if (L.bare) c.assign(mix(c, color(TWIG).mul(stroke.r.mul(1.5).add(0.25)), WEATHER.snow));
    return c;
  })().toVar();
  mat.colorNode = Fn(() => {
    const wood: N = color(P.trunk).mul(stroke.r.mul(RAMP.wood[1]).add(RAMP.wood[0])).mul(shade.mul(0.6).add(0.5));
    const c: N = mix(wood, leaves, part).toVar();
    // Snow lies on the boughs' upper sides and out at their ends; in under them, and on the lee of the stem, the tree stays dark.
    const held: N = shade.mul(0.5).add(stroke.r.sub(0.5).mul(1.15)).add(normalize(vN).y.mul(0.42));
    const lies: N = mix(smoothstep(0.62, 0.9, normalize(vN).y), smoothstep(0.5, 0.78, held), part);
    return mix(c, vec3(0.84, 0.885, 0.965), lies.mul(WEATHER.snow).mul(0.92));
  })();
  // Light that comes from all round through a crown (leaves in the shade are never black), and a low sun showing through the leaves before it.
  const eye: N = normalize(positionWorld.sub(cameraPosition));
  const through: N = pow(max(dot(eye, sun), 0), 5).mul(L.glow ?? 0);
  // What comes through a leaf is greener and deeper than what comes back off it.
  mat.emissiveNode = (mat.colorNode as N).mul(WEATHER.air.mul(0.1).add(WEATHER.sun.mul(vec3(0.72, 0.8, 0.3)).mul(through.mul(part)).mul(smoothstep(0.35, 0.95, shade).mul(0.75).add(0.25))));
  applyCloudShadow(mat, { snow: false });
  return mat;
}
