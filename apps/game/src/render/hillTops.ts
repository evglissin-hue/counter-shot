// What stands on the hill (phase 5, 5.9): a tall staff that flies the colour of whoever has it (bare: nobody's), baskets of
// earth in arcs along the rim, and on the side away from the ways up a heap of the great gun's stone balls, a tripod with
// block and tackle to lift them, and powder barrels under a sheet of canvas. The ways up and the trodden top are painted on
// the ground (landCover.ts); the great gun is greatGun.ts's. Render only.

import * as THREE from "three/webgpu";
import { hillAt } from "@keepfall/content";
import { boulderGeometry } from "./engineModel";
import { STUFF } from "./gunMaterials";
import { cyl, gabionGeometry, merge, paint, rod } from "./gunModel";
import { markInstances, sharedCapacity } from "./instancing";
import { Pennants } from "./pennants";
import type { StoneSet } from "./stones";
import type { WindField } from "./windField";

type Geo = THREE.BufferGeometry;

const RING = 0.46, HIGH = 1.02;
/** Places round the hill's middle are (angle, distance), the angle as a yaw is: 0 is +z, positive turns towards +x. */
const at = (a: number, r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r];

/** The baskets (angle, distance, size): an arc behind each way up, on the far side from them, and a few between the two. */
const BASKETS: ReadonlyArray<readonly [number, number, number]> = [
  [3.05, 5.55, 1], [3.23, 5.6, 1.04], [3.41, 5.55, 0.96],
  [5.86, 5.55, 1.02], [6.04, 5.6, 0.97], [6.22, 5.55, 1.03], [6.4, 5.6, 0.98],
  [1.43, 5.5, 0.98], [1.61, 5.55, 1.02], [1.79, 5.5, 0.96],
];

/** Where the big things stand (m from the hill's middle). */
export const PILE = at(4.55, 4.85);
export const TRIPOD = at(3.86, 5.05);
export const POWDER = at(5.45, 4.95);
export const STAFF = at(5.03, 5.5);
export const STAFF_HIGH = 6;
/** The radius of a great stone ball. */
const BALL = 0.56;

/** Every prop on the top as a circle on the ground (from the hill's middle): what a test holds clear of the men's places and the ways up. */
export const HILL_PROPS: ReadonlyArray<{ x: number; z: number; r: number }> = [
  ...BASKETS.map(([a, r, k]) => ({ x: at(a, r)[0], z: at(a, r)[1], r: RING * k })),
  { x: PILE[0], z: PILE[1], r: BALL * 2 },
  { x: TRIPOD[0], z: TRIPOD[1], r: 0.9 },
  { x: POWDER[0], z: POWDER[1], r: 0.75 },
  { x: STAFF[0], z: STAFF[1], r: 0.2 },
];

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The five balls of the pile (a square of four and one on top) and the one in the sling under the tripod, about their places, y from the ground. */
export function ballPlaces(): Array<[number, number, number]> {
  const [px, pz] = PILE, [tx, tz] = TRIPOD, d = BALL * 0.99, y = BALL - 0.05;
  return [[px - d, y, pz - d], [px + d, y, pz - d], [px - d, y, pz + d], [px + d, y, pz + d], [px, y + BALL * 1.414, pz], [tx, BALL + 0.16, tz]];
}

/** The tripod's three legs and the block at their head, the rope through it down to the sling and made fast to a leg. */
export function tripodGeos(): { wood: Geo[]; iron: Geo[]; rope: Geo[] } {
  const [x, z] = TRIPOD, head = 3.1, wood: Geo[] = [], iron: Geo[] = [], rope: Geo[] = [];
  const foot = (k: number) => V(x + Math.sin(k * 2.094 + 0.5) * 0.86, -0.08, z + Math.cos(k * 2.094 + 0.5) * 0.86);
  for (let k = 0; k < 3; k++) {
    const f = foot(k), up = V(x, head, z);
    wood.push(paint(rod(f, up.clone().add(up.clone().sub(f).multiplyScalar(0.08)), 0.085, 7), 0.9 + k * 0.07, 0.88 + k * 0.07, 0.84 + k * 0.07));
  }
  iron.push(cyl(0.17, 0.17, 0.12, 8, x, head, z));
  const sheave = (y: number) => {
    const g = new THREE.TorusGeometry(0.11, 0.04, 5, 10);
    g.translate(x, y, z);
    iron.push(g);
    iron.push(cyl(0.025, 0.025, 0.16, 6, x, y + 0.13, z));
  };
  sheave(head - 0.3);
  sheave(1.85);
  for (const s of [-1, 1]) rope.push(rod(V(x + s * 0.1, head - 0.32, z), V(x + s * 0.1, 1.84, z), 0.022, 5));
  // The sling about the ball, and the fall of the rope made fast low on a leg.
  const top = V(x, 1.72, z), ball = V(x, BALL + 0.16, z);
  for (let k = 0; k < 4; k++) {
    const a = k * 1.5708 + 0.4, side = V(x + Math.sin(a) * (BALL + 0.02), ball.y, z + Math.cos(a) * (BALL + 0.02));
    rope.push(rod(top, side, 0.022, 5), rod(side, V(x, ball.y - BALL - 0.02, z), 0.022, 5));
  }
  const leg = foot(0).lerp(V(x, head, z), 0.3);
  rope.push(rod(V(x + 0.11, head - 0.3, z), leg, 0.022, 5));
  return { wood, iron, rope };
}

/** Three powder barrels standing together. */
export function powderGeos(): { wood: Geo[]; iron: Geo[] } {
  const [x, z] = POWDER, wood: Geo[] = [], iron: Geo[] = [];
  for (const [dx, dz, k] of [[-0.34, -0.14, 1], [0.34, -0.1, 0.92], [0.02, 0.38, 0.84]] as const) {
    const bx = x + dx, bz = z + dz;
    for (const [r0, r1, y] of [[0.27, 0.32, 0.21], [0.32, 0.27, 0.63]] as const) wood.push(paint(cyl(r0, r1, 0.42, 10, bx, y, bz, true), k, k * 0.95, k * 0.9));
    const lid = new THREE.CircleGeometry(0.27, 10);
    lid.rotateX(-Math.PI / 2);
    lid.translate(bx, 0.83, bz);
    wood.push(paint(lid, k * 1.1, k, k * 0.9));
    for (const [y, r] of [[0.08, 0.29], [0.3, 0.325], [0.55, 0.325], [0.77, 0.29]] as const) iron.push(cyl(r, r, 0.045, 10, bx, y, bz, true));
  }
  return { wood, iron };
}

/** A sheet of canvas thrown over the barrels, hanging in folds half way down them, so that their hoops are seen below. */
function canvasGeometry(): Geo {
  const n = 12, pos: number[] = [], col: number[] = [], idx: number[] = [], [x, z] = POWDER;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const u = (i / n) * 2 - 1, v = (j / n) * 2 - 1;
      const px = u * 0.82, pz = v * 0.72 + 0.02, out = Math.max(Math.abs(u), Math.abs(v)), drop = Math.max(0, 1 - Math.max(0, out - 0.5) / 0.5);
      const fold = Math.sin(px * 7 + pz * 3) * 0.04 + Math.sin(pz * 11 - px * 2) * 0.025;
      const y = 0.52 + (0.37 + 0.04 * Math.cos(u * 3)) * Math.sqrt(drop) + fold * (0.4 + drop * 0.6) - Math.max(0, u) * 0.12 * (1 - drop);
      pos.push(x + px, y, z + pz);
      const k = 0.85 + fold * 3.4 + (y > 0.7 ? 0.12 : 0);
      col.push(0.29 * k, 0.215 * k, 0.11 * k);
      if (i && j) {
        const b = j * (n + 1) + i, c = b - n - 1;
        // Both faces: it lifts at the edges and its underside is seen.
        idx.push(c - 1, b - 1, b, c - 1, b, c, c - 1, b, b - 1, c - 1, c, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  g.dispose();
  return flat;
}

/** The staff, with a collar of stones' weight of timber at its foot. */
export function staffGeos(): Geo[] {
  const [x, z] = STAFF;
  const list: Geo[] = [cyl(0.12, 0.07, STAFF_HIGH, 9, x, STAFF_HIGH / 2 - 0.1, z), paint(cyl(0.24, 0.19, 0.3, 9, x, 0.1, z), 0.75, 0.72, 0.68)];
  const knob = new THREE.SphereGeometry(0.13, 8, 6);
  knob.translate(x, STAFF_HIGH, z);
  const n = knob.attributes.position.count, g = new Float32Array(n * 4);
  for (let i = 3; i < g.length; i += 4) g[i] = STUFF.plain;
  knob.setAttribute("aGrain", new THREE.BufferAttribute(g, 4));
  list.push(paint(knob, 0.5, 0.33, 0.07));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094 + 0.3;
    list.push(rod(V(x + Math.sin(a) * 0.55, -0.05, z + Math.cos(a) * 0.55), V(x, 0.9, z), 0.05, 5));
  }
  return list;
}

export class HillTops {
  readonly root = new THREE.Group();
  /** Two basket makers, so no two that stand side by side are alike. */
  private baskets: THREE.InstancedMesh[];
  /** What is only there for the great gun. */
  private forGreat: THREE.Object3D[] = [];
  private flag = new Pennants({ pole: STAFF_HIGH, long: 4.2, deep: 1.7 });
  private holder = -1;
  private on = false;

  /** `painted` is the wagons' material, `mats` the guns', `stone` the engines' rock. */
  constructor(painted: THREE.Material, mats: { wood: THREE.Material; iron: THREE.Material; rope: THREE.Material }, stone: THREE.Material, private groundAt: (x: number, z: number) => number) {
    this.root.name = "hill-tops";
    this.root.visible = false;
    this.baskets = [1, 2].map((which) => {
      const m = new THREE.InstancedMesh(gabionGeometry(RING, HIGH, which), mats.wood, sharedCapacity(BASKETS.length));
      m.name = "hill-baskets";
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      return m;
    });
    const h = hillAt(), y = groundAt(h.x, h.z);
    const mesh = (name: string, list: Geo[], mat: THREE.Material, great = false) => {
      const m = new THREE.Mesh(merge(list.map((g) => (g.index ? g.toNonIndexed() : g)))!, mat);
      m.name = name;
      m.position.set(h.x, y, h.z);
      m.castShadow = m.receiveShadow = true;
      this.root.add(m);
      if (great) this.forGreat.push(m);
      return m;
    };
    const tripod = tripodGeos(), powder = powderGeos();
    mesh("hill-timber", [...staffGeos(), ...powder.wood], mats.wood);
    mesh("hill-irons", powder.iron, mats.iron);
    mesh("hill-canvas", [canvasGeometry()], painted);
    mesh("hill-tripod", tripod.wood, mats.wood, true);
    mesh("hill-block", tripod.iron, mats.iron, true);
    mesh("hill-tackle", tripod.rope, mats.rope, true);
    mesh("hill-balls", ballPlaces().map(([x, by, z], i) => {
      const g = boulderGeometry(BALL, i + 2, 2);
      g.rotateY(i * 1.9);
      g.translate(x, by, z);
      return g;
    }), stone, true);
    this.root.add(this.flag.root);
  }

  /** There is a hill to hold in this battle, or it is only a hill. */
  show(on: boolean) {
    if (on === this.on) return;
    this.on = this.root.visible = on;
    if (!on) return;
    const h = hillAt();
    for (const m of this.baskets) m.count = 0;
    BASKETS.forEach(([a, r, k], n) => {
      const x = h.x + at(a, r)[0], z = h.z + at(a, r)[1], m = this.baskets[n & 1];
      m.setMatrixAt(m.count++, _m.compose(_p.set(x, this.groundAt(x, z) - 0.06, z), _q.setFromAxisAngle(_y, a * 3.1), _s.set(k, k * (0.96 + (n % 3) * 0.04), k)));
    });
    for (const m of this.baskets) markInstances(m);
    const x = h.x + STAFF[0], z = h.z + STAFF[1];
    this.flag.plant([{ x, y: this.groundAt(x, z) - 0.1, z }]);
    this.flag.fly([this.holder]);
  }

  /** Whose the hill is (-1: nobody's), and is the great gun on it (else an ordinary one, and none of its stones or tackle). */
  set(holder: number, great: boolean) {
    this.holder = holder;
    this.flag.fly([holder]);
    for (const o of this.forGreat) o.visible = great;
  }

  update(stones: StoneSet, wind: WindField, dt: number, eye: THREE.Vector3 | null) {
    if (!this.on) return;
    this.flag.update(stones, wind, dt, eye);
  }

  dispose() {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.flag.dispose();
  }
}
