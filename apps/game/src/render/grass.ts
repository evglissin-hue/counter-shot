// Grass in tufts near the camera (look round L3.3), at High and Ultra
// (TIERS[tier].tufts): short, thick grass at your feet, between the plants of
// the meadow (meadow.ts). Tufts are scattered over the ground near the camera
// on grid-snapped tiles (see grassLogic.ts): a tile is worked out once when it
// comes into range and given up when it leaves, so a moving camera costs a few
// tiles a step and a still one nothing.
//
// They are drawn as the meadow is (grassCards.ts), shrink to nothing towards
// the edge of the ring (and right at the lens) so no edge shows, and cast no
// shadow. They stand 0.15 to 0.45 m high: never tall enough to hide a man or a
// shot.

import * as THREE from "three/webgpu";
import { float, smoothstep } from "three/tsl";
import { valleyHeight } from "@keepfall/content";
import { grassCardMaterial, grassCards, type GrassCards } from "./grassCards";
import { BLADES_PER_CLUMP, CLUMPS_PER_TILE, MAX_TILES, RANGE, TUFT_A, TUFT_B, TileRing, placeTile, tileKey, type GrassGround } from "./grassLogic";
import type { StylePreset } from "./styles";
import type { N } from "./tslUtils";
import type { WindField } from "./windField";

export class GrassTufts {
  readonly root = new THREE.Group();
  /** Clumps standing now (blades are this times BLADES_PER_CLUMP). */
  clumps = 0;
  private mesh: THREE.Mesh;
  private cards: GrassCards;
  private mat: THREE.Material | null = null;
  private ring = new TileRing();
  private slots = new Map<number, number>();
  private used: Uint8Array = new Uint8Array(MAX_TILES);
  private perSlot = new Int32Array(MAX_TILES);
  private high = 0;
  private enabled = false;
  private stale = false;
  private lastStale = -10;
  private dirty = false;
  private readonly wind: WindField;
  private readonly noise: THREE.Texture;
  private readonly sun: N;
  private readonly ground: GrassGround;

  constructor(wind: WindField, noise: THREE.Texture, sun: N, ground: GrassGround) {
    this.wind = wind;
    this.noise = noise;
    this.sun = sun;
    this.ground = ground;
    const n = MAX_TILES * CLUMPS_PER_TILE;
    this.cards = grassCards(new Float32Array(n * 4), new Float32Array(n * 4), new Float32Array(n * 2));
    this.cards.pos.setUsage(THREE.DynamicDrawUsage);
    this.cards.look.setUsage(THREE.DynamicDrawUsage);
    this.cards.rise.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) this.cards.pos.array[i * 4 + 1] = -1000;
    this.mesh = new THREE.Mesh(this.cards.geometry);
    this.mesh.name = "grass-tufts";
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.root.name = "grass";
    this.root.add(this.mesh);
  }

  setStyle(style: StylePreset) {
    this.mat?.dispose();
    // Full size within the ring, shrinking to nothing at its edge (and at the lens).
    this.mat = grassCardMaterial("grass-tufts", style, this.noise, this.wind, this.sun, (d: N) => smoothstep(0.5, 2.0, d).mul(float(1).sub(smoothstep(RANGE - 12, RANGE, d))));
    this.mesh.material = this.mat;
  }

  /** On at High and Ultra only (TIERS[tier].tufts). Off gives every tile back. */
  setEnabled(on: boolean) {
    if (on === this.enabled) return;
    this.enabled = on;
    this.mesh.visible = on;
    if (!on) this.releaseAll();
  }

  /** The ground changed under the ring (a crater, a reset): the tiles in range are worked out again soon. */
  invalidate() {
    this.stale = true;
  }

  /** Blades standing now. */
  get blades(): number {
    return this.clumps * BLADES_PER_CLUMP;
  }

  /** Once a frame with the camera's position and the game's clock. */
  update(camX: number, camZ: number, now: number) {
    if (!this.enabled) return;
    if (this.stale && now - this.lastStale > 0.5) {
      this.stale = false;
      this.lastStale = now;
      this.releaseAll();
    }
    this.ring.update(
      camX,
      camZ,
      (tx, tz) => this.enter(tx, tz),
      (tx, tz) => this.leave(tx, tz),
    );
    if (this.dirty) {
      this.dirty = false;
      this.cards.pos.needsUpdate = true;
      this.cards.look.needsUpdate = true;
      this.cards.rise.needsUpdate = true;
      this.cards.geometry.instanceCount = this.high * CLUMPS_PER_TILE;
    }
  }

  private releaseAll() {
    this.ring.reset((tx, tz) => this.leave(tx, tz));
  }

  private enter(tx: number, tz: number) {
    let s = -1;
    for (let i = 0; i < MAX_TILES; i++) {
      if (!this.used[i]) {
        s = i;
        break;
      }
    }
    if (s < 0) return;
    this.used[s] = 1;
    this.slots.set(tileKey(tx, tz), s);
    if (s + 1 > this.high) this.high = s + 1;
    const P = this.cards.pos.array as Float32Array, V = this.cards.look.array as Float32Array, R = this.cards.rise.array as Float32Array;
    let k = s * CLUMPS_PER_TILE;
    const end = k + CLUMPS_PER_TILE;
    const n = placeTile(tx, tz, valleyHeight, this.ground, (x, z, h, yaw, tint, phase, rise) => {
      P[k * 4] = x;
      P[k * 4 + 1] = this.ground.drawn(x, z) - 0.02;
      P[k * 4 + 2] = z;
      P[k * 4 + 3] = h;
      // The yaw of old: a square always faces the camera, so it mirrors one tuft in two and picks which is painted.
      V[k * 4] = h * 2.3 * (yaw > Math.PI ? 1 : -1);
      V[k * 4 + 1] = tint;
      V[k * 4 + 2] = phase;
      V[k * 4 + 3] = (yaw * 2) % 1 < 0.55 ? TUFT_A : TUFT_B;
      R[k * 2] = rise[0];
      R[k * 2 + 1] = rise[1];
      k++;
    });
    this.perSlot[s] = n;
    this.clumps += n;
    for (; k < end; k++) {
      P[k * 4 + 1] = -1000;
      P[k * 4 + 3] = 0;
    }
    this.dirty = true;
  }

  private leave(tx: number, tz: number) {
    const key = tileKey(tx, tz);
    const s = this.slots.get(key);
    if (s === undefined) return;
    this.slots.delete(key);
    this.used[s] = 0;
    this.clumps -= this.perSlot[s];
    this.perSlot[s] = 0;
    const P = this.cards.pos.array as Float32Array;
    for (let k = s * CLUMPS_PER_TILE; k < (s + 1) * CLUMPS_PER_TILE; k++) {
      P[k * 4 + 1] = -1000;
      P[k * 4 + 3] = 0;
    }
    while (this.high > 0 && !this.used[this.high - 1]) this.high--;
    this.dirty = true;
  }

  dispose() {
    this.cards.geometry.dispose();
    this.mat?.dispose();
  }
}
