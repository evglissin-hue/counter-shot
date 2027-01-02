// The machines of rope and spring (phase 5, 5.5): the springald on its wall, the
// harpoon on its frame with the drum behind it, the rope from there to whatever
// the dart is in, and every bolt that sticks somewhere. The sim says where
// things are (lines.ts LINE_STRIDE, bolts.ts BOLT_STRIDE, guns as ever); this
// draws them.
//
// (First form: stand-ins of the right size in the right places. The models, the
// rope that hums and the crew at the drum come with the look of it.)

import type { Material } from "three/webgpu";
import * as THREE from "three/webgpu";
import { BOLT, LINE, isBolt, isLine, type WeaponKind } from "@keepfall/content";
import { BOLT_STRIDE, LINE_STRIDE, LineState } from "@keepfall/sim";

export interface SpringSlot {
  id: number;
  weapon: WeaponKind;
  empty?: boolean;
  x: number;
  y: number;
  z: number;
  baseYaw: number;
  /** What it stands on (m). */
  floor: number;
}

interface Machine {
  slot: SpringSlot;
  root: THREE.Group;
  /** Turns with its aim. */
  head: THREE.Group;
}

const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export class Springs {
  readonly root = new THREE.Group();
  private list: Machine[] = [];
  private ropes: THREE.Mesh[] = [];
  private darts: THREE.Mesh[] = [];
  private bolts: THREE.InstancedMesh;
  private ropeGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6).translate(0, 0.5, 0);
  private shaft = new THREE.CylinderGeometry(0.035, 0.035, BOLT.length, 6).rotateX(Math.PI / 2).translate(0, 0, -BOLT.length / 2);
  private dart = new THREE.CylinderGeometry(0.07, 0.07, LINE.length, 6).rotateX(Math.PI / 2).translate(0, 0, -LINE.length / 2);
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);

  constructor(private mats: { wood: Material; iron: Material; rope: Material }) {
    this.root.name = "springs";
    this.bolts = new THREE.InstancedMesh(this.shaft, mats.wood, 40);
    this.bolts.count = 0;
    this.bolts.frustumCulled = false;
    this.bolts.castShadow = true;
    this.root.add(this.bolts);
  }

  /** Every one of them there is among these slots (called again when a slot is armed or emptied). */
  build(slots: readonly SpringSlot[]) {
    const want = slots.filter((e) => !e.empty && (isBolt(e.weapon) || isLine(e.weapon)));
    if (want.length === this.list.length && want.every((e, i) => this.list[i].slot.id === e.id && this.list[i].slot.weapon === e.weapon && Math.abs(this.list[i].slot.floor - e.floor) < 1e-3)) return;
    for (const m of this.list) this.root.remove(m.root);
    this.list = want.map((slot) => {
      const root = new THREE.Group(), head = new THREE.Group(), big = isLine(slot.weapon) ? 1.9 : 1;
      root.position.set(slot.x, slot.y, slot.z);
      head.add(new THREE.Mesh(new THREE.BoxGeometry(0.16 * big, 0.16 * big, 2.2 * big), this.mats.wood), new THREE.Mesh(new THREE.BoxGeometry(1.9 * big, 0.1 * big, 0.12 * big).translate(0, 0, 0.7 * big), this.mats.wood));
      root.add(head, new THREE.Mesh(new THREE.BoxGeometry(0.5 * big, slot.y - slot.floor, 0.5 * big).translate(0, -(slot.y - slot.floor) / 2, 0), this.mats.wood));
      this.root.add(root);
      return { slot, root, head };
    });
  }

  /** Where one points, whether it is off its mount, how far it is wound (0 just shot, 1 ready). */
  aim(id: number, yaw: number, pitch: number, out: boolean, wound: number) {
    const m = this.list.find((k) => k.slot.id === id);
    if (!m) return;
    m.root.visible = !out;
    m.head.rotation.set(-pitch, yaw, 0, "YXZ");
    void wound;
  }

  /** The ropes that are out, at the page's clock. */
  setLines(rows: Float32Array, count: number) {
    for (let i = 0; i < Math.max(count, this.ropes.length); i++) {
      if (i >= this.ropes.length) {
        this.ropes.push(new THREE.Mesh(this.ropeGeo, this.mats.rope));
        this.darts.push(new THREE.Mesh(this.dart, this.mats.iron));
        this.root.add(this.ropes[i], this.darts[i]);
      }
      const o = i * LINE_STRIDE, on = i < count, m = on ? this.list.find((k) => k.slot.id === rows[o]) : undefined;
      this.ropes[i].visible = this.darts[i].visible = !!m;
      if (!m) continue;
      this.a.copy(m.root.position);
      this.b.set(rows[o + 3], rows[o + 4], rows[o + 5]);
      const d = this.b.clone().sub(this.a), len = d.length() || 1;
      this.ropes[i].position.copy(this.a);
      this.ropes[i].quaternion.setFromUnitVectors(UP, d.divideScalar(len));
      this.ropes[i].scale.set(1, len, 1);
      this.darts[i].position.copy(this.b);
      this.darts[i].quaternion.setFromUnitVectors(Z, this.a.set(rows[o + 6], rows[o + 7], rows[o + 8]).normalize());
      this.darts[i].visible = rows[o + 1] !== LineState.Out;
    }
  }

  /** The bolts that stick somewhere. */
  setBolts(rows: Float32Array, count: number) {
    const n = Math.min(40, count);
    for (let i = 0; i < n; i++) {
      const o = i * BOLT_STRIDE;
      this.q.setFromUnitVectors(Z, this.a.set(rows[o + 6], rows[o + 7], rows[o + 8]).normalize());
      this.m.compose(this.b.set(rows[o + 3], rows[o + 4], rows[o + 5]), this.q, this.one);
      this.bolts.setMatrixAt(i, this.m);
    }
    this.bolts.count = n;
    this.bolts.instanceMatrix.needsUpdate = true;
  }

  update(dt: number) {
    void dt;
  }

  dispose() {
    for (const g of [this.ropeGeo, this.shaft, this.dart]) g.dispose();
    this.bolts.dispose();
  }
}
