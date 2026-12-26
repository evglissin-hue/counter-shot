// The beasts of the valley: crows (birds.ts) and sheep (sheep.ts). They are
// told of every shot and burst together, and a replay keeps them together.

import * as THREE from "three/webgpu";
import { Birds } from "./birds";
import type { ClearView } from "./clearview";
import { SheepView } from "./sheep";
import type { N } from "./tslUtils";

export class Wildlife {
  readonly root = new THREE.Group();
  private readonly birds: Birds;
  private readonly sheep: SheepView;

  constructor(time: N, clear: ClearView, noise: THREE.Texture) {
    this.birds = new Birds(time, clear);
    this.sheep = new SheepView(noise);
    this.root.name = "wildlife";
    this.root.add(this.birds.root, this.sheep.mesh);
  }

  /** A shot or a burst at (x, y, z): crows near it rise, sheep run. */
  noise(x: number, y: number, z: number, now: number) {
    this.birds.noise(x, y, z, now);
    this.sheep.herd.noise(x, z, now);
  }

  /** Once a frame: game time, and the wind (a sampler of the game's wind field). */
  update(now: number, wind: (x: number, z: number, out: { x: number; z: number }) => void) {
    this.birds.update(now, wind);
    this.sheep.update(now);
  }

  /** For a replay's keyframe; times as ages before `now`. */
  capture(now: number) {
    return { crows: this.birds.capture(now), sheep: this.sheep.herd.capture(now) };
  }

  apply(saved: ReturnType<Wildlife["capture"]>, now: number) {
    this.birds.apply(saved.crows, now);
    this.sheep.herd.apply(saved.sheep, now);
  }

  /** As it was before the first shot (a new match). */
  reset() {
    this.birds.reset();
    this.sheep.herd.reset();
  }

  dispose() {
    this.birds.dispose();
    this.sheep.dispose();
  }
}
