// What stands on the gun hills (phase 5, 5.2): baskets of earth in a ring round the gun, open behind and before the
// muzzle, a few planks to work on, a sheet of canvas over the gun while nobody serves it, and a staff that flies the
// colour of whoever has the hill (bare: nobody's). The gun itself is a gun like the others (guns.ts), drawn once its
// castle's men are at it. Render only.

import * as THREE from "three/webgpu";
import { hillAt, hillYaw } from "@keepfall/content";
import { markInstances, sharedCapacity } from "./instancing";
import { box, gabionGeometry, merge, paint } from "./gunModel";
import { Pennants } from "./pennants";
import type { StoneSet } from "./stones";
import type { WindField } from "./windField";

/** Where the baskets stand: the angle from the way the gun points (rad), the distance from it (m), and how big. A gap before the muzzle, and the way up behind it. */
const BASKETS: ReadonlyArray<readonly [number, number, number]> = [
  // (None on the gunner's left at the back: his match burns in its tub there.)
  [0.5, 2.75, 1], [0.86, 2.9, 1.04], [1.22, 2.95, 0.96], [1.58, 2.9, 1.02],
  [-0.5, 2.75, 1.02], [-0.86, 2.9, 0.97], [-1.22, 2.95, 1.03], [-1.58, 2.9, 0.98], [-1.95, 2.95, 1.02],
];
const RING = 0.46, HIGH = 1.02;

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);

/** Canvas thrown over a gun: it stands up over the wheels and the barrel, and lies in folds round them. */
function coverGeometry(): THREE.BufferGeometry {
  const nx = 14, nz = 20, pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1, v = (j / nz) * 2 - 1, x = u * 1.15, z = v * 1.9;
      const ridge = Math.exp(-((u / 0.3) ** 2)) * (0.98 + 0.1 * v), wheels = Math.exp(-(((Math.abs(u) - 0.42) / 0.2) ** 2)) * Math.exp(-(((Math.abs(v) - 0.32) / 0.2) ** 2)) * 0.62;
      const edge = Math.max(Math.abs(u), Math.abs(v)), drop = Math.max(0, 1 - Math.max(0, edge - 0.55) / 0.45), fold = Math.sin(z * 6 + u * 5) * 0.045 + Math.sin(x * 11 + v * 3) * 0.03;
      const y = Math.max(ridge * 0.95, wheels, 0.28) * drop * drop + fold * drop + 0.03;
      pos.push(x * (1 - (1 - drop) * 0.04), y, z);
      const k = 0.82 + fold * 3 + (y > 0.6 ? 0.1 : 0);
      col.push(0.36 * k, 0.32 * k, 0.24 * k);
      if (i && j) {
        const b = j * (nx + 1) + i, c = b - nx - 1;
        idx.push(c - 1, b - 1, b, c - 1, b, c);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class HillTops {
  readonly root = new THREE.Group();
  /** Two basket makers, so no two that stand side by side are alike. */
  private baskets: THREE.InstancedMesh[];
  private covers: THREE.Mesh[] = [];
  private flags = new Pennants();
  private holders: [number, number] = [-1, -1];
  private on = false;

  /** `mat` is the wagons' (painted colours, worn and lit): one program for both. `wood` is the guns', for the baskets. */
  constructor(mat: THREE.Material, wood: THREE.Material, private groundAt: (x: number, z: number) => number) {
    this.root.name = "hill-tops";
    this.root.visible = false;
    this.baskets = [1, 2].map((which) => {
      const m = new THREE.InstancedMesh(gabionGeometry(RING, HIGH, which), wood, sharedCapacity(BASKETS.length));
      m.name = "hill-baskets";
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      return m;
    });
    const cover = coverGeometry(), boards = merge([-0.9, -0.3, 0.3, 0.9].map((x, i) => paint(box(0.52, 0.06, 3.3 - (i % 2) * 0.3, x, 0.02, -0.25), 0.2 + (i % 3) * 0.02, 0.145, 0.09)))!;
    for (const castle of [0, 1]) {
      const h = hillAt(castle), floor = new THREE.Mesh(boards, mat), c = new THREE.Mesh(cover, mat);
      for (const m of [floor, c]) {
        m.position.set(h.x, 0, h.z);
        m.rotation.y = hillYaw(castle);
        m.receiveShadow = true;
        this.root.add(m);
      }
      c.castShadow = true;
      this.covers[castle] = c;
    }
    this.root.add(this.flags.root);
  }

  /** The hills have their guns in this battle, or they are only hills. */
  show(on: boolean) {
    if (on === this.on) return;
    this.on = this.root.visible = on;
    if (!on) return;
    const at: Array<{ x: number; y: number; z: number }> = [];
    let n = 0;
    for (const m of this.baskets) m.count = 0;
    for (const castle of [0, 1]) {
      const h = hillAt(castle), yaw = hillYaw(castle);
      for (const [a, r, k] of BASKETS) {
        const x = h.x + Math.sin(yaw + a) * r, z = h.z + Math.cos(yaw + a) * r, m = this.baskets[n++ & 1];
        m.setMatrixAt(m.count++, _m.compose(_p.set(x, this.groundAt(x, z) - 0.06, z), _q.setFromAxisAngle(_y, a * 3.1 + castle), _s.set(k, k * (0.96 + (n % 3) * 0.04), k)));
      }
      for (const m of this.root.children) if (m.position.x === h.x && m.position.z === h.z) m.position.y = this.groundAt(h.x, h.z);
      const fx = h.x + Math.sin(yaw + 2.45) * 3.1, fz = h.z + Math.cos(yaw + 2.45) * 3.1;
      at.push({ x: fx, y: this.groundAt(fx, fz) - 0.1, z: fz });
    }
    for (const m of this.baskets) markInstances(m);
    this.flags.plant(at);
    this.holders = [-1, -1];
  }

  /** Whose each hill is, and does its gun stand uncovered? */
  set(holders: readonly [number, number], manned: readonly [boolean, boolean]) {
    this.holders = [holders[0], holders[1]];
    for (const c of [0, 1]) this.covers[c].visible = !manned[c];
  }

  update(stones: StoneSet, wind: WindField, dt: number, eye: THREE.Vector3 | null) {
    if (!this.on) return;
    this.flags.fly(this.holders);
    this.flags.update(stones, wind, dt, eye);
  }

  dispose() {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.flags.dispose();
  }
}
