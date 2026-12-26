// 3.2: the marks of your own battery, drawn as chalk crosses on the ground (or on
// the masonry a shot came down on) with the mark's number standing over each, so
// they read in the sight and from the overview. Two strokes of a lump of chalk each,
// broken where they skip over the grain. A cross fades with the mark's time.
// Render only: the marks come from the worker (MatchInfo.marks, your team's alone).

import * as THREE from "three/webgpu";
import { abs, float, materialOpacity, positionLocal, smoothstep, texture, vec2 } from "three/tsl";
import { getNoiseTexture } from "./noiseTexture";
import type { N } from "./tslUtils";

const MAX = 6;
/** Chalk white, and how long (m) a cross's arms are and how wide. */
const CHALK = 0xf3eedb;
const ARM = 3.4, WIDTH = 0.42;
/** How high the number stands over its cross (in the cross's scale: the crosshair sits on the cross, so the number is lifted clear of it), and its size (m). */
const TAG_LIFT = 4.4, TAG_SIZE = 1.8;
const FIGURES = '100px "IM Fell English", Georgia, serif';
const _v = new THREE.Vector3();
/** Turns a cross lying flat (its face up) to face along +z: with the camera's turn, it faces the camera. */
const FACE = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

export interface ChalkMark {
  n: number;
  x: number;
  y: number;
  z: number;
  /** 0..1 of its life still to run. */
  life: number;
}

export class Chalk {
  readonly root = new THREE.Group();
  private slots: Array<{ g: THREE.Group; cross: THREE.Group; tag: THREE.Mesh; mats: THREE.MeshBasicNodeMaterial[]; shown: boolean; wall: boolean }> = [];
  private geos: THREE.BufferGeometry[] = [];
  private textures: THREE.Texture[] = [];

  constructor() {
    this.root.name = "chalk-marks";
    const arm = new THREE.PlaneGeometry(2 * ARM, WIDTH);
    arm.rotateX(-Math.PI / 2);
    const tagGeo = new THREE.PlaneGeometry(TAG_SIZE, TAG_SIZE);
    this.geos.push(arm, tagGeo);
    for (let i = 0; i < MAX; i++) {
      const g = new THREE.Group();
      g.name = `chalk-${i + 1}`;
      g.visible = false;
      const mats: THREE.MeshBasicNodeMaterial[] = [];
      const make = (hex: number, map?: THREE.Texture) => {
        const m = new THREE.MeshBasicNodeMaterial();
        m.color = new THREE.Color(hex);
        if (map) m.map = map;
        else if (hex === CHALK) {
          // The lump skips along the stroke and wears off at its sides (each stroke in its own way, by its number).
          const at: N = vec2(positionLocal.x.mul(0.16).add(i * 0.37 + mats.length * 0.21), positionLocal.z.mul(0.9)), n: N = texture(getNoiseTexture(), at).g;
          const side: N = abs(positionLocal.z).mul(2 / WIDTH);
          m.opacityNode = materialOpacity.mul(smoothstep(0.3, 0.46, n).mul(0.6).add(0.4)).mul(float(1).sub(smoothstep(0.66, 1.0, side.add(n.sub(0.5).mul(0.9)))));
        }
        m.transparent = true;
        m.depthWrite = false;
        m.fog = false;
        m.polygonOffset = true;
        m.polygonOffsetFactor = -4;
        m.polygonOffsetUnits = -4;
        mats.push(m);
        return m;
      };
      const cross = new THREE.Group();
      for (const [ang, order] of [[Math.PI / 4, 23], [-Math.PI / 4, 23]] as const) {
        const a = new THREE.Mesh(arm, make(CHALK));
        a.rotation.y = ang;
        a.renderOrder = order;
        cross.add(a);
      }
      // A dark underlay a little wider, so the chalk holds against pale ground.
      for (const ang of [Math.PI / 4, -Math.PI / 4]) {
        const u = new THREE.Mesh(arm, make(0x0b0d10));
        u.rotation.y = ang;
        u.scale.set(1.04, 1, 2.1);
        u.position.y = -0.01;
        u.renderOrder = 22;
        cross.add(u);
      }
      g.add(cross);
      const tex = this.numberTexture(i + 1);
      this.textures.push(tex);
      const tag = new THREE.Mesh(tagGeo, make(0xffffff, tex));
      tag.renderOrder = 24;
      tag.position.y = TAG_LIFT;
      g.add(tag);
      this.root.add(g);
      this.slots.push({ g, cross, tag, mats, shown: false, wall: false });
    }
  }

  /** The number as a white figure on a dark disc (a canvas texture), in the page's own face once the browser has it. */
  private numberTexture(n: number): THREE.Texture {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.drawNumber(c, n);
    void document.fonts?.load(FIGURES).then(() => {
      this.drawNumber(c, n);
      t.needsUpdate = true;
    });
    return t;
  }

  private drawNumber(c: HTMLCanvasElement, n: number) {
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.fillStyle = "rgba(11, 13, 16, 0.78)";
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#f3eedb";
    ctx.stroke();
    ctx.fillStyle = "#f3eedb";
    ctx.font = FIGURES;
    ctx.textAlign = "center";
    // (Old figures: some stand on the line and some hang under it. Each is set in the middle by what it measures.)
    const text = String(n), m = ctx.measureText(text);
    ctx.fillText(text, 64, 64 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }

  /** Your team's marks as the worker last said them (none: clear). `height` is the ground's height at a point. */
  set(marks: ChalkMark[], height: (x: number, z: number) => number) {
    const have = new Set<number>();
    for (const m of marks) {
      const s = this.slots[m.n - 1];
      if (!s) continue;
      have.add(m.n);
      s.shown = true;
      s.g.visible = true;
      const ground = height(m.x, m.z);
      // On masonry the cross lies on the surface the shot hit; on the ground, on the ground.
      s.wall = m.y > ground + 0.5;
      s.g.position.set(m.x, (s.wall ? m.y : ground) + 0.07, m.z);
      if (!s.wall) s.cross.quaternion.identity();
      // Fades over the last fifth of its life, so a mark is plain until it is nearly gone.
      const op = Math.max(0.15, Math.min(1, m.life / 0.2));
      // The materials are the two chalk arms, the two underlays, then the number.
      s.mats.forEach((mat, k) => (mat.opacity = k < 2 ? 0.92 * op : k < 4 ? 0.55 * op : op));
    }
    for (let i = 0; i < this.slots.length; i++) {
      if (have.has(i + 1)) continue;
      this.slots[i].shown = false;
      this.slots[i].g.visible = false;
    }
  }

  /**
   * Every frame: the numbers face the camera, and everything grows a little with distance so it reads from the overview.
   * Numbers that would overlap on screen are nudged apart (the later number rises over the earlier).
   */
  face(cam: THREE.Camera) {
    cam.updateMatrixWorld();
    const placed: Array<{ ax: number; ay: number; sa: number }> = [];
    for (const s of this.slots) {
      if (!s.shown) continue;
      const d = cam.position.distanceTo(s.g.position);
      const k = Math.max(1, Math.min(4.5, d / 70));
      s.cross.scale.setScalar(k);
      s.tag.scale.setScalar(k);
      s.tag.quaternion.copy(cam.quaternion);
      const size = TAG_SIZE * k;
      let lift = TAG_LIFT * k;
      // Where the badge stands as seen from the camera (angles, so near and far compare): two overlap when they are within about a badge's size across and up.
      let ax = 0, ay = 0, sa = 0;
      for (let tries = 0; tries < 8; tries++) {
        _v.copy(s.g.position);
        _v.y += lift;
        _v.applyMatrix4(cam.matrixWorldInverse);
        const depth = Math.max(0.1, -_v.z);
        ax = _v.x / depth;
        ay = _v.y / depth;
        sa = size / depth;
        const hit = placed.some((q) => Math.abs(q.ax - ax) < (q.sa + sa) * 0.55 && Math.abs(q.ay - ay) < (q.sa + sa) * 0.55);
        if (!hit) break;
        lift += size * 1.1;
      }
      placed.push({ ax, ay, sa });
      s.tag.position.y = lift;
      // A mark on masonry (a wall face stands upright): its cross faces the camera instead of lying flat.
      if (s.wall) s.cross.quaternion.copy(cam.quaternion).multiply(FACE);
    }
  }

  dispose() {
    for (const g of this.geos) g.dispose();
    for (const t of this.textures) t.dispose();
    for (const s of this.slots) for (const m of s.mats) m.dispose();
  }
}
