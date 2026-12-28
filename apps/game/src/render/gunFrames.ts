// The timber a gun is set up on where its wall has gone (December 28: REMOUNT.timber): four legs that stand a little wider than
// the deck, rails and braces between them, and planks for the gun and its two men. It comes up out of the rubble while the crew
// is at it, and is gone when the gun is struck or the wall is back. Render only.

import * as THREE from "three/webgpu";
import { box, merge, paint } from "./gunModel";

/** Half the deck (m): the gun, and a man at either side of it. */
const HALF = 1.75;
/** How much further out the legs stand for every metre down. */
const SPLAY = 0.06;
/** How far they go into the ground, or into what lies on it. */
const SUNK = 0.5;
/** A rail and its braces for about so many metres of height. */
const STOREY = 2.6;

type Geo = THREE.BufferGeometry;

/** A timber from one point to another, w thick. */
function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, shade: number): Geo {
  const d = b.clone().sub(a), g = box(w, d.length(), w, 0, 0, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const m = a.clone().add(b).multiplyScalar(0.5);
  g.translate(m.x, m.y, m.z);
  return paint(g, 0.235 * shade, 0.165 * shade, 0.1 * shade);
}

/** The frame, its deck's top at the origin, `high` metres over the ground. */
export function gunFrameGeometry(high: number): Geo {
  const list: Geo[] = [], top = -0.12, foot = -high - SUNK, legs = HALF - 0.22;
  const at = (sx: number, sz: number, y: number) => {
    const r = legs + SPLAY * (top - y);
    return new THREE.Vector3(sx * r, y, sz * r);
  };
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  CORNERS.forEach(([x, z], k) => list.push(beam(at(x, z, foot), at(x, z, top), 0.24, 0.92 + k * 0.05)));
  const n = Math.max(1, Math.round(high / STOREY)), step = high / n;
  for (let i = 0; i < n; i++) {
    const y1 = top - 0.1 - i * step, y0 = i === n - 1 ? -high + 0.25 : y1 - step;
    for (let k = 0; k < 4; k++) {
      const [ax, az] = CORNERS[k], [bx, bz] = CORNERS[(k + 1) % 4];
      list.push(beam(at(ax, az, y1), at(bx, bz, y1), 0.17, 1.04 - (k % 2) * 0.06));
      // One brace a side, the other way on the next storey: from outside it reads as a zigzag.
      const flip = (i + k) % 2 === 0;
      list.push(beam(flip ? at(ax, az, y0) : at(ax, az, y1), flip ? at(bx, bz, y1) : at(bx, bz, y0), 0.13, 0.9));
    }
  }
  // The deck: planks, none of them quite as long as the next.
  for (let k = 0; k < 9; k++) {
    const w = (2 * HALF) / 9, over = ((k * 7) % 5) * 0.05;
    list.push(paint(box(w - 0.03, 0.1, 2 * HALF + over, -HALF + w * (k + 0.5), -0.06, (over - 0.1) / 2), 0.27 - (k % 3) * 0.022, 0.19 - (k % 3) * 0.016, 0.115));
  }
  return merge(list)!;
}

export class GunFrames {
  readonly root = new THREE.Group();
  private frames = new Map<number, { mesh: THREE.Mesh; high: number; floor: number }>();

  /** `mat` is the wagons' (painted colours, worn and lit). */
  constructor(private mat: THREE.Material, private groundAt: (x: number, z: number) => number) {
    this.root.name = "gun-frames";
  }

  /**
   * The frame under a gun: `up` 0 none, 1 it stands, between: so far out of the ground. `floor`: what the gun stood on (world m).
   * Returns how high the one was that stood there until now and is gone (0: none was).
   */
  set(id: number, at: { x: number; z: number }, floor: number, up: number): number {
    let f = this.frames.get(id);
    if (up <= 0) {
      const gone = f?.mesh.visible && f.mesh.position.y === f.floor ? f.high : 0;
      if (f) f.mesh.visible = false;
      return gone;
    }
    if (!f) {
      const high = Math.max(1, floor - this.groundAt(at.x, at.z)), mesh = new THREE.Mesh(gunFrameGeometry(high), this.mat);
      mesh.name = "gun-frame";
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
      f = { mesh, high, floor };
      this.frames.set(id, f);
    }
    f.mesh.visible = true;
    f.mesh.position.set(at.x, f.floor - (1 - Math.min(1, up)) * (f.high + SUNK), at.z);
    return 0;
  }

  /** Which guns stand on one now, or are about to (for the page's tests). */
  shown(): number[] {
    return [...this.frames].filter(([, f]) => f.mesh.visible).map(([id]) => id);
  }

  dispose() {
    for (const f of this.frames.values()) f.mesh.geometry.dispose();
    this.frames.clear();
    this.root.clear();
  }
}
