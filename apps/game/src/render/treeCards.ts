// Flat cards for far trees (look round L3.5). A card is one quad per tree that
// turns about its vertical axis to face the camera, textured with its kind's
// silhouette and shading, alpha tested. The pictures of every kind lie on one
// sheet painted once at load (treeRaster), so all the woods on the hills, which
// are seen only from afar, are one draw and two triangles a tree.
//
// The switch between model and card is a static split by distance from the
// battlefield (treeShapes.treeEdgeDistance): inside the box a tree is a model;
// beyond it the model fades out and the card fades in over TREE_FADE metres,
// each a dither of the same noise so the two never both show or both miss, so
// nothing pops when the camera orbits.
//
// A tree's shadow is thrown by such a card too, turned to the sun and seen by
// the shadow map only: the same silhouette on the ground for a hundredth of
// the triangles, and every crown keeps one lit side and one in shade.

import * as THREE from "three/webgpu";
import { Fn, abs, attribute, cameraPosition, dot, float, fract, max, mix, normalize, positionWorld, screenCoordinate, smoothstep, sqrt, step, texture, transformDirection, vec2, vec3, vec4, varying, cameraViewMatrix } from "three/tsl";
import { MID_Z } from "@keepfall/content";
import type { CardCell, CardSheet } from "./treeRaster";
import { TREE_FADE, TREE_NEAR_X, TREE_NEAR_Z } from "./treeShapes";
import { plantLean } from "./plantWind";
import type { N } from "./tslUtils";
import type { WindField } from "./windField";
import { applyCloudShadow } from "./clouds";
import { WEATHER } from "./weather";

/** Interleaved gradient noise from the pixel position: a steady dither pattern, 0..1. */
function ditherNoise(): N {
  return fract(fract(dot(screenCoordinate, vec2(0.06711056, 0.00583715))).mul(52.9829189));
}

/** The share of a tree that has become a card (0..1) at a world xz: the node twin of treeCardShare. */
function cardShareAt(xz: N): N {
  const dx: N = max(abs(xz.x).sub(TREE_NEAR_X), 0);
  const dz: N = max(abs(xz.y.sub(MID_Z)).sub(TREE_NEAR_Z), 0);
  return smoothstep(0, TREE_FADE, sqrt(dx.mul(dx).add(dz.mul(dz))));
}

/** The model's fade-out: 1 where the model is drawn at this pixel, 0 where it has handed over to its card. Fragment stage. */
export function modelVisible(): N {
  return ditherNoise().greaterThanEqual(cardShareAt(positionWorld.xz)).select(1, 0);
}

export function cardTexture(sheet: CardSheet): THREE.DataTexture {
  const tex = new THREE.DataTexture(sheet.levels[0].data, sheet.width, sheet.height, THREE.RGBAFormat);
  tex.name = "tree-cards";
  tex.mipmaps = sheet.levels;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface CardSpot {
  x: number;
  y: number;
  z: number;
  /** Width and height scale (as the model's instance scale), the width negative to mirror the card. */
  sx: number;
  sy: number;
  /** Colour multiplier (the instance tint). */
  r: number;
  g: number;
  b: number;
  /** Its picture, and the one it has in winter (the same for one that keeps its needles). */
  cell: CardCell;
  bare: CardCell;
  /** How far its top leans per unit of the wind's bend (m), and how light a stroke of its picture must be to carry snow. */
  lean: number;
  snowAt: number;
}

/** One quad per spot, drawn instanced: where it stands, its size, its tint and its picture. */
export function cardGeometry(spots: CardSpot[]): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  // Unit-scaled: the vertex stage multiplies by the card's size.
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const n = spots.length;
  const origin = new Float32Array(n * 4), size = new Float32Array(n * 3), tint = new Float32Array(n * 3), cell = new Float32Array(n * 4), bare = new Float32Array(n * 4);
  spots.forEach((s, i) => {
    origin.set([s.x, s.y, s.z, s.lean], i * 4);
    size.set([s.sx * s.cell.wide, s.sy * s.cell.tall, s.snowAt], i * 3);
    tint.set([s.r, s.g, s.b], i * 3);
    cell.set([s.cell.u, s.cell.v, s.cell.w, s.cell.h], i * 4);
    bare.set([s.bare.u, s.bare.v, s.bare.w, s.bare.h], i * 4);
  });
  g.setAttribute("aOrigin", new THREE.InstancedBufferAttribute(origin, 4));
  g.setAttribute("aScale", new THREE.InstancedBufferAttribute(size, 3));
  g.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
  g.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 4));
  g.setAttribute("aBare", new THREE.InstancedBufferAttribute(bare, 4));
  g.instanceCount = n;
  let radius = 1;
  for (const s of spots) radius = Math.max(radius, Math.hypot(s.x, s.z) + Math.max(Math.abs(s.sx * s.cell.wide), s.sy * s.cell.tall));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), radius * 1.05);
  return g;
}

/** Where on the sheet a corner of the card reads: its own picture, or its winter one while snow lies. */
function cardUv(lp: N, size: N): N {
  const rect: N = mix(attribute("aCell", "vec4"), attribute("aBare", "vec4"), step(0.5, WEATHER.snow));
  return rect.xy.add(vec2(size.x.lessThan(0).select(lp.x.negate(), lp.x).add(0.5), lp.y).mul(rect.zw));
}

/** The card material: faces the camera, leans in the wind with the plants, takes the fog, the sky light, the clouds' shade and the snow. */
export function cardMaterial(name: string, tex: THREE.Texture, wind: WindField, time: N): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = name;
  mat.metalness = 0;
  mat.roughness = 0.95;
  mat.side = THREE.DoubleSide;
  mat.alphaTest = 0.5;
  const origin: N = attribute("aOrigin", "vec4");
  const size: N = attribute("aScale", "vec3");
  const lp: N = attribute("position", "vec3");
  const toCam: N = vec2(cameraPosition.x.sub(origin.x), cameraPosition.z.sub(origin.z));
  const face: N = normalize(toCam.add(vec2(1e-4, 0)));
  const right: N = vec3(face.y, 0, face.x.negate());
  const at: N = origin.xyz.add(right.mul(lp.x.mul(abs(size.x)))).add(vec3(0, lp.y.mul(size.y), 0));
  const lean: N = plantLean(wind, time, vec2(origin.x, origin.z), lp.y, 1, float(1)).mul(origin.w);
  mat.positionNode = at.add(lean);
  const vOrigin: N = varying(vec2(origin.x, origin.z), "vCardOrigin");
  const vTint: N = varying(vec4(attribute("aTint", "vec3"), size.z), "vCardTint");
  const vUp: N = varying(lp.y, "vCardUp");
  const tex4: N = texture(tex, varying(cardUv(lp, size), "vCardUv"));
  mat.colorNode = Fn(() => {
    const c: N = tex4.rgb.mul(vTint.xyz).mul(WEATHER.leaf).toVar();
    // Snow on every bough that lies to the sky, more towards the top; the dark between the boughs stays dark.
    const lit: N = smoothstep(vTint.w.mul(0.62), vTint.w.mul(1.5), dot(tex4.rgb, vec3(0.3, 0.6, 0.1)).mul(vUp.mul(0.5).add(0.75)));
    return mix(c, vec3(0.8, 0.86, 0.95), lit.mul(WEATHER.snow).mul(0.86));
  })();
  // Alpha is the tree's coverage, cut by the dither that hands the tree over from its model.
  mat.opacityNode = Fn(() => tex4.a.mul(ditherNoise().lessThan(cardShareAt(vOrigin)).select(1, 0)))();
  // A card is lit as the round crown it stands for: its normal turns from one side of the crown to the other and up over its top.
  const side: N = lp.x.mul(2.0);
  const vNor: N = varying(vec3(face.x.mul(0.62).add(right.x.mul(side).mul(0.75)), lp.y.mul(0.8).add(0.2), face.y.mul(0.62).add(right.z.mul(side).mul(0.75))), "vCardN");
  mat.normalNode = transformDirection(normalize(vNor) as N, cameraViewMatrix);
  applyCloudShadow(mat, { snow: false });
  return mat;
}

/** What throws a tree's shadow: its picture turned to the sun, a little behind its stem, so the side of the crown to the sun stays clear of it. `sun`: the direction to the sun. */
export function cardShadowMaterial(tex: THREE.Texture, sun: N): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = "tree-shadows";
  mat.side = THREE.DoubleSide;
  const origin: N = attribute("aOrigin", "vec4");
  const size: N = attribute("aScale", "vec3");
  const lp: N = attribute("position", "vec3");
  const face: N = normalize(vec2(sun.x, sun.z).add(vec2(1e-4, 0)));
  const wide: N = abs(size.x);
  mat.positionNode = origin.xyz.add(vec3(face.y, 0, face.x.negate()).mul(lp.x.mul(wide))).add(vec3(0, lp.y.mul(size.y), 0)).sub(vec3(face.x, 0, face.y).mul(wide.mul(0.16)));
  mat.maskNode = texture(tex, varying(cardUv(lp, size), "vCardUv")).a.greaterThan(0.5);
  return mat;
}
