// What of a castle is drawn as rubble, and that a replay which jumps finds it so.

import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three/webgpu";
import { GAME_LAYOUT, buildLayout } from "@keepfall/content";
import { StoneSet } from "../src/render/stones";
import { StoneWear } from "../src/render/wear";

const layout = buildLayout(1, GAME_LAYOUT);

/** The stones drawn as rubble now, and those that leave splinters. */
const broken = (s: StoneSet) => {
  const r = s.rubble as unknown as { held: { ids: number[] }; fallen: { ids: number[] } };
  return [[...r.held.ids].sort((a, b) => a - b), [...r.fallen.ids].sort((a, b) => a - b)];
};
const frame = (rows: number[][]) => Float32Array.from(rows.flat());

test("a breach is drawn as rubble with its ragged edge, comes back from a keyframe as it was, and is gone after a reset", () => {
  const stones = new StoneSet(layout, new THREE.Texture()), wear = new StoneWear(layout, stones);
  const hole = layout.stones.filter((s) => s.castle === 0 && s.part === "wall" && s.z < -14 && Math.abs(s.x - 7) < 2);
  assert.deepEqual(broken(stones), [[], []]);
  // Every other one goes to dust, the rest lie before the wall.
  const rows = hole.map((s, i) => (i % 2 ? [s.id, s.x, -1000, s.z, 0, 0, 0, 1] : [s.id, s.x + 1, 0.4, s.z - 3, 0, 0, 0, 1]));
  stones.updateBodies(frame(rows), rows.length);
  wear.update(1, 0.016);
  const [held, fallen] = broken(stones), lie = rows.filter((r) => r[2] > 0).map((r) => r[0]);
  assert.ok(lie.every((id) => held.includes(id)), "what lies there is rubble");
  const edge = held.filter((id) => !lie.includes(id));
  assert.ok(edge.length > 8 && edge.length < 60 && edge.every((id) => !hole.some((s) => s.id === id)), `${edge.length} stones stand at the edge`);
  assert.ok(hole.every((s) => fallen.includes(s.id)), "all of them leave splinters");

  // As GameRenderer.apply does it: the stones, their wear, the stones once more.
  const moved = stones.captureMoved(), worn = wear.capture();
  stones.resetStones();
  wear.clear();
  assert.deepEqual(broken(stones), [[], []]);
  stones.restoreMoved(moved);
  wear.apply(worn);
  assert.deepEqual(broken(stones), [held, fallen]);
  stones.restoreMoved(moved);
  assert.deepEqual(broken(stones), [held, fallen], "laid twice, they are still broken");
});
