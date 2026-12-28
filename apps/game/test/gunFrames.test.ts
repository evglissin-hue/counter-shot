// The timber a gun is set up on where its wall has gone (render/gunFrames.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three/webgpu";
import { GunFrames, gunFrameGeometry } from "../src/render/gunFrames";

test("the timber reaches from the gun's feet into the ground, at any height a gun stands at", () => {
  for (const high of [1.5, 5, 7.5, 13]) {
    const g = gunFrameGeometry(high);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    assert.ok(Math.abs(b.max.y) < 0.02, `the deck's top is where the gun stood: ${b.max.y}`);
    assert.ok(b.min.y < -high - 0.2 && b.min.y > -high - 1, `${high} m: down to ${b.min.y}`);
    assert.ok(b.max.x - b.min.x > 3.4 && b.max.x - b.min.x < 6, `${high} m: ${b.max.x - b.min.x} m wide`);
    assert.ok(g.getAttribute("color"), "painted");
  }
});

test("it comes up out of the ground, stands under the gun, and says so when it is gone", () => {
  const frames = new GunFrames(new THREE.MeshBasicMaterial(), () => 0.5), at = { x: 15, z: -15 };
  assert.equal(frames.set(3, at, 7.5, 0), 0, "nothing stood there");
  assert.deepEqual(frames.shown(), []);
  frames.set(3, at, 7.5, 0.5);
  const mesh = frames.root.children[0] as THREE.Mesh;
  assert.ok(mesh.position.y < 7.5 - 3 && mesh.position.y > 0, `half way up: ${mesh.position.y}`);
  assert.equal(frames.set(3, at, 7.5, 0), 0, "one that never stood does not come down");
  frames.set(3, at, 7.5, 1);
  assert.equal(mesh.position.y, 7.5);
  assert.deepEqual(frames.shown(), [3]);
  assert.equal(frames.set(3, at, 7.5, 0), 7, "seven metres of it");
  assert.equal(frames.set(3, at, 7.5, 0), 0, "once");
  assert.equal(frames.root.children.length, 1);
  frames.dispose();
  assert.equal(frames.root.children.length, 0);
});
