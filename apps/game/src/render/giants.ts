// The giants (phase 5, 5.4) as the match has them: fifteen heaps of stone to each, wherever the physics has put them, with
// his lord's colour over his chest and his belt. What has been struck is cracked, what has come off lies where it fell, and
// he looks out of two small eyes until he does not. All of it from the frame, so a replay draws the same. Render only.

import * as THREE from "three/webgpu";
import { attribute, float, vertexColor } from "three/tsl";
import { GIANT_PARTS, GIANT_THROW, Limb } from "@keepfall/content";
import { GIANT_STRIDE, GiantMode } from "@keepfall/sim";
import { MOST_GIANTS } from "../timeline";
import { applyCloudShadow } from "./clouds";
import { boulderGeometry, rockMaterial } from "./engineModel";
import { clothGeometry, EYES, eyeGeometry, giantGeometry, giantMaterial } from "./giantModel";
import { markInstances, sharedCapacity } from "./instancing";
import { TEAM_RGB } from "./teams";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";

const PARTS = GIANT_PARTS.length;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();

/** One of his pieces, for all of them at once. */
class Piece {
  readonly mesh: THREE.InstancedMesh;
  private crack: THREE.InstancedBufferAttribute | null = null;
  n = 0;

  constructor(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, readonly most: number, cracks: boolean) {
    if (cracks) {
      this.crack = new THREE.InstancedBufferAttribute(new Float32Array(sharedCapacity(most)), 1);
      this.crack.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute("aCrack", this.crack);
    }
    this.mesh = new THREE.InstancedMesh(geo, mat, sharedCapacity(most));
    this.mesh.name = `giant-${name}`;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.visible = false;
    for (let i = 0; i < most; i++) this.mesh.setColorAt(i, _c.setRGB(1, 1, 1));
  }

  put(m: THREE.Matrix4, crack = 0, rgb?: readonly number[], k = 1) {
    if (this.n >= this.most) return;
    this.mesh.setMatrixAt(this.n, m);
    if (this.crack) (this.crack.array as Float32Array)[this.n] = crack;
    if (rgb) this.mesh.setColorAt(this.n, _c.setRGB(rgb[0] * k, rgb[1] * k, rgb[2] * k));
    this.n++;
  }

  flush() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    markInstances(this.mesh, this.n);
    if (this.crack && this.n) this.crack.needsUpdate = true;
    this.n = 0;
  }
}

export class GiantModels {
  readonly root = new THREE.Group();
  private parts: Piece[];
  private sash: Piece;
  private apron: Piece;
  private eyes: Piece;
  /** What he throws, while he has it. */
  private stone: Piece;
  private shown = 0;
  /** Everything as last set, for whoever asks where a part of one is. */
  private rows: Float32Array = new Float32Array(0);
  private count = 0;

  constructor(noise: THREE.Texture) {
    this.root.name = "giants";
    const stone = giantMaterial(noise), cloth = clothMaterial(), eye = eyeMaterial();
    this.parts = GIANT_PARTS.map((p, i) => new Piece(p.name, giantGeometry(i as Limb), stone, MOST_GIANTS, true));
    this.sash = new Piece("sash", clothGeometry("sash"), cloth, MOST_GIANTS, false);
    this.apron = new Piece("apron", clothGeometry("apron"), cloth, MOST_GIANTS, false);
    this.eyes = new Piece("eyes", eyeGeometry(), eye, MOST_GIANTS * 2, false);
    this.eyes.mesh.castShadow = false;
    this.stone = new Piece("stone", boulderGeometry(GIANT_THROW.radius, 1), rockMaterial(noise), MOST_GIANTS, false);
    for (const p of this.all()) this.root.add(p.mesh);
  }

  private all(): Piece[] {
    return [...this.parts, this.sash, this.apron, this.eyes, this.stone];
  }

  /** As the page's clock has them (GIANT_STRIDE each). */
  set(rows: Float32Array, count: number, time: number) {
    this.rows = rows;
    this.count = count;
    if (!count && !this.shown) return;
    this.shown = count;
    for (let i = 0; i < count; i++) {
      const o = i * GIANT_STRIDE, id = rows[o], team = rows[o + 1], alive = rows[o + 2] < GiantMode.Dead;
      for (let b = 0; b < PARTS; b++) {
        const w = o + 8 + b * 7;
        _m.compose(_p.set(rows[w], rows[w + 1], rows[w + 2]), _q.set(rows[w + 3], rows[w + 4], rows[w + 5], rows[w + 6]), _s);
        this.parts[b].put(_m, rows[o + 8 + PARTS * 7 + b]);
        if (b === Limb.Chest) this.sash.put(_m, 0, TEAM_RGB[team], alive ? 1 : 0.6);
        else if (b === Limb.Pelvis) this.apron.put(_m, 0, TEAM_RGB[team], alive ? 1 : 0.6);
        else if (b === Limb.Head && alive) this.look(_m, id, time);
      }
      const at = o + 8 + PARTS * 8;
      if (rows[at + 3]) this.stone.put(_m.compose(_p.set(rows[at], rows[at + 1], rows[at + 2]), _q.identity(), _s));
    }
    for (const p of this.all()) p.flush();
  }

  /** His eyes, which he shuts for a moment every few seconds. */
  private look(head: THREE.Matrix4, id: number, time: number) {
    const beat = (time * 0.23 + id * 0.37) % 1, shut = beat < 0.035 ? Math.abs(beat / 0.0175 - 1) : 1;
    for (const e of EYES) {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(e[0], e[1], e[2]), _q.identity(), new THREE.Vector3(1, Math.max(0.08, shut), 1));
      this.eyes.put(m.premultiply(head));
    }
  }

  /** Where one of a giant's parts is now (null: there is no such giant). */
  partAt(id: number, part: number): [number, number, number] | null {
    for (let i = 0; i < this.count; i++) {
      const o = i * GIANT_STRIDE;
      if (this.rows[o] === id) return [this.rows[o + 8 + part * 7], this.rows[o + 9 + part * 7], this.rows[o + 10 + part * 7]];
    }
    return null;
  }

  dispose() {
    for (const p of this.all()) {
      p.mesh.geometry.dispose();
      p.mesh.dispose();
    }
    for (const m of [this.parts[0], this.sash, this.eyes, this.stone]) (m.mesh.material as THREE.Material).dispose();
  }
}

/** Coarse cloth in his lord's colour (the instance's). */
function clothMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "giant-cloth";
  m.side = THREE.DoubleSide;
  // (No light of its own: what shines by itself has not its lord's colour, which is the instance's.)
  m.colorNode = (vertexColor() as N).rgb.mul(0.72);
  m.roughnessNode = float(0.95);
  m.metalness = 0;
  applyCloudShadow(m, { snow: true, fire: 0.12 });
  return m;
}

/** Two coals: by day you have to look for them, by night you do not. */
function eyeMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "giant-eyes";
  const col: N = (attribute("color", "vec3") as N);
  m.colorNode = col.mul(0.6);
  m.emissiveNode = col.mul(float(0.55).add((WEATHER.night as N).mul(3.2)));
  m.roughnessNode = float(0.4);
  m.metalness = 0;
  return m;
}
