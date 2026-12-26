// The meadow: grass, flowers and fern standing all over the open valley, from
// the castle walls to the woods (grassLogic plants them, grassCards draws
// them; one draw call for the lot). A crater or a fire takes the plants where
// it falls, and the routes men march thin as they are trodden. For the eye
// only: nothing stands tall enough to hide a man or a shot.

import * as THREE from "three/webgpu";
import { float, smoothstep } from "three/tsl";
import { valleyHeight } from "@keepfall/content";
import { grassCardMaterial, grassCards, type GrassCards } from "./grassCards";
import { plantMeadow } from "./grassLogic";
import type { StylePreset } from "./styles";
import type { N } from "./tslUtils";
import type { WindField } from "./windField";

/** Plants looked over each frame for what has been trodden or burnt since. */
const SLICE = 400;

export interface MeadowGround {
  heightAt(x: number, z: number): number;
  /** The share of its grass still standing at a point (0..1). */
  grassLeft(x: number, z: number): number;
}

export class Meadow {
  readonly root = new THREE.Group();
  readonly count: number;
  private cards: GrassCards;
  /** Heights as planted. */
  private full: Float32Array;
  private mesh: THREE.Mesh;
  private mat: THREE.Material | null = null;
  private share = 1;
  private at = 0;
  /** All of it goes to the GPU with the next frame (a range on top would send only the range). */
  private whole = false;
  private readonly wind: WindField;
  private readonly noise: THREE.Texture;
  private readonly sun: N;
  private readonly ground: MeadowGround;

  constructor(wind: WindField, noise: THREE.Texture, sun: N, ground: MeadowGround) {
    this.wind = wind;
    this.noise = noise;
    this.sun = sun;
    this.ground = ground;
    const p = plantMeadow(valleyHeight, (x, z) => ground.heightAt(x, z));
    this.count = p.count;
    this.full = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) this.full[i] = p.pos[i * 4 + 3];
    this.cards = grassCards(p.pos, p.look, p.rise);
    this.cards.pos.setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(this.cards.geometry);
    this.mesh.name = "meadow";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.root.name = "meadow";
    this.root.add(this.mesh);
  }

  setStyle(style: StylePreset) {
    this.mat?.dispose();
    // Full from a few metres off (nearer, the tufts of grass.ts take over and a card would fill the lens), gone where it would be a speck.
    this.mat = grassCardMaterial("meadow", style, this.noise, this.wind, this.sun, (d: N) => smoothstep(1.2, 4, d).mul(float(1).sub(smoothstep(190, 260, d))));
    this.mesh.material = this.mat;
  }

  /** How much of it is drawn (0..1): the plants are in a shuffled order, so a part is an even thinning. */
  setShare(share: number) {
    this.share = share;
    this.cards.geometry.instanceCount = Math.round(this.count * share);
    this.mesh.visible = share > 0;
  }

  /** The ground changed inside a rectangle (m), or everywhere: the plants there stand on it as it is now, or are gone. */
  disturb(x0 = -Infinity, z0 = -Infinity, x1 = Infinity, z1 = Infinity) {
    const P = this.cards.pos.array as Float32Array;
    let changed = false;
    for (let i = 0; i < this.count; i++) {
      const x = P[i * 4], z = P[i * 4 + 2];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      P[i * 4 + 1] = this.ground.heightAt(x, z) - 0.03;
      P[i * 4 + 3] = this.full[i] * this.ground.grassLeft(x, z);
      changed = true;
    }
    if (!changed) return;
    this.whole = true;
    this.cards.pos.clearUpdateRanges();
    this.cards.pos.needsUpdate = true;
  }

  /** Once a frame: look over the next few plants for what feet and fire have done to them. */
  update() {
    const n = Math.round(this.count * this.share);
    if (n === 0) return;
    const P = this.cards.pos.array as Float32Array;
    if (this.at >= n) this.at = 0;
    const from = this.at, to = Math.min(n, from + SLICE);
    let changed = false;
    for (let i = from; i < to; i++) {
      const h = this.full[i] * this.ground.grassLeft(P[i * 4], P[i * 4 + 2]);
      if (Math.abs(h - P[i * 4 + 3]) > 0.02) {
        P[i * 4 + 3] = h;
        changed = true;
      }
    }
    this.at = to;
    if (changed && !this.whole) {
      this.cards.pos.addUpdateRange(from * 4, (to - from) * 4);
      this.cards.pos.needsUpdate = true;
    }
    this.whole = false;
  }

  dispose() {
    this.cards.geometry.dispose();
    this.mat?.dispose();
  }
}
