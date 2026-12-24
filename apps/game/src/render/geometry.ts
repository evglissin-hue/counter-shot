// Geometry builders for the instanced stones and small props.
//
// Box stones use one shared geometry for every size: the `position` attribute
// holds the corner sign (+-1 per axis) and `normal` the surface normal. The
// vertex shader places each vertex at sign * (halfExtent - r) + normal * r,
// which is the Minkowski sum of a shrunken box and a sphere of radius r: a box
// with evenly rounded edges whatever its size. With r = 0 it is a plain box.

import * as THREE from "three/webgpu";
import type { WedgeSpec } from "@keepfall/content";
import { rockShape } from "./rockShapes";

function sgn(v: number): number {
  return v < 0 ? -1 : 1;
}

/** Box stone base geometry. segments 0 = sharp (12 triangles), 1 = 108, 2 = 300. */
export function boxStoneGeometry(segments: number): THREE.BufferGeometry {
  const m = segments <= 0 ? 1 : segments * 2 + 1;
  const box = new THREE.BoxGeometry(1, 1, 1, m, m, m);
  const pos = box.attributes.position as THREE.BufferAttribute;
  const nor = box.attributes.normal as THREE.BufferAttribute;
  const half = 0.5 / m;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (segments > 0) {
      n.set(p.x - sgn(p.x) * half, p.y - sgn(p.y) * half, p.z - sgn(p.z) * half).normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    pos.setXYZ(i, sgn(p.x), sgn(p.y), sgn(p.z));
  }
  box.deleteAttribute("uv");
  return box;
}

/**
 * The tower wedge (8 corners, 6 faces, same topology as a cube) with edges
 * rounded by radius r. Built in metres; every wedge is the same shape.
 */
export function wedgeStoneGeometry(spec: WedgeSpec, segments: number, radius: number): THREE.BufferGeometry {
  const sa = Math.sin(spec.halfAngle);
  const ca = Math.cos(spec.halfAngle);
  const zIn = spec.rIn * ca - spec.rc;
  const zOut = spec.rOut * ca - spec.rc;
  // Outward face normals and plane offsets (n . p = d) per axis and sign.
  const faceN = (axis: number, s: number): THREE.Vector3 => {
    if (axis === 0) return new THREE.Vector3(s * ca, 0, -sa);
    if (axis === 1) return new THREE.Vector3(0, s, 0);
    return new THREE.Vector3(0, 0, s);
  };
  const faceD = (axis: number, s: number): number => {
    if (axis === 0) return sa * spec.rc;
    if (axis === 1) return spec.hy;
    return s > 0 ? zOut : -zIn;
  };
  const r = segments > 0 ? radius : 0;
  // Inset corner for each sign combination: solve the three offset planes.
  const inset = new Map<number, THREE.Vector3>();
  const key = (sx: number, sy: number, sz: number) => (sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const a = faceN(0, sx), b = faceN(1, sy), c = faceN(2, sz);
        const m3 = new THREE.Matrix3().set(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        const rhs = new THREE.Vector3(faceD(0, sx) - r, faceD(1, sy) - r, faceD(2, sz) - r);
        const sol = rhs.applyMatrix3(m3.clone().invert());
        inset.set(key(sx, sy, sz), sol);
      }
    }
  }
  const m = segments <= 0 ? 1 : segments * 2 + 1;
  const box = new THREE.BoxGeometry(1, 1, 1, m, m, m);
  const pos = box.attributes.position as THREE.BufferAttribute;
  const nor = box.attributes.normal as THREE.BufferAttribute;
  const half = 0.5 / m;
  const p = new THREE.Vector3();
  const nb = new THREE.Vector3();
  const nw = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const sx = sgn(p.x), sy = sgn(p.y), sz = sgn(p.z);
    if (segments > 0) nb.set(p.x - sx * half, p.y - sy * half, p.z - sz * half).normalize();
    else nb.fromBufferAttribute(nor, i);
    nw.set(0, 0, 0)
      .addScaledVector(faceN(0, sx), Math.abs(nb.x))
      .addScaledVector(faceN(1, sy), Math.abs(nb.y))
      .addScaledVector(faceN(2, sz), Math.abs(nb.z))
      .normalize();
    const c = inset.get(key(sx, sy, sz))!;
    pos.setXYZ(i, c.x + nw.x * r, c.y + nw.y * r, c.z + nw.z * r);
    nor.setXYZ(i, nw.x, nw.y, nw.z);
  }
  box.deleteAttribute("uv");
  box.computeBoundingSphere();
  return box;
}

/** A shard of masonry: a few flat breaks, sharp edged, about a metre across (scaled per chip). */
export function chipGeometry(): THREE.BufferGeometry {
  const r = rockShape({ seed: 87, cuts: 8, wear: 0, tall: 0.62, deep: 0.74 });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(r.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(r.nor, 3));
  g.setIndex(r.idx);
  return g;
}

/** Concatenate indexed geometries that share the same attribute set. */
export function mergeGeometries(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const names = Object.keys(list[0].attributes);
  const arrays: Record<string, number[]> = {};
  const sizes: Record<string, number> = {};
  for (const n of names) {
    arrays[n] = [];
    sizes[n] = list[0].attributes[n].itemSize;
  }
  const idx: number[] = [];
  let base = 0;
  for (const g of list) {
    const ng = g;
    const count = ng.attributes.position.count;
    for (const n of names) {
      const a = ng.attributes[n] as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arrays[n].push(a.array[i * a.itemSize + c]);
    }
    if (ng.index) for (let i = 0; i < ng.index.count; i++) idx.push(ng.index.getX(i) + base);
    else for (let i = 0; i < count; i++) idx.push(i + base);
    base += count;
  }
  const out = new THREE.BufferGeometry();
  for (const n of names) out.setAttribute(n, new THREE.Float32BufferAttribute(arrays[n], sizes[n]));
  out.setIndex(idx);
  return out;
}
