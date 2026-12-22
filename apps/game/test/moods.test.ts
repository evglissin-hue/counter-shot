import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three/webgpu";
import { buildLayout } from "@keepfall/content";
import { MOODS, MOOD_IDS, blendMoods, dayAt, moodState, sunVector } from "../src/render/moods";
import { dressCastles } from "../src/render/dressing";
import { pickPennants } from "../src/render/pennants";
import { pickBraziers } from "../src/render/brazierLogic";

test("every mood says everything, in range", () => {
  assert.deepEqual(Object.keys(MOODS).sort(), [...MOOD_IDS].sort());
  const colours = Object.keys(MOODS.gold.c).sort(), numbers = Object.keys(MOODS.gold.n).sort();
  for (const id of MOOD_IDS) {
    const m = MOODS[id];
    assert.equal(m.id, id);
    assert.deepEqual(Object.keys(m.c).sort(), colours);
    assert.deepEqual(Object.keys(m.n).sort(), numbers);
    for (const k of ["snow", "wet", "rain", "flakes", "night", "clouds", "cirrus", "cover", "depth", "shadow"] as const) assert.ok(m.n[k] >= 0 && m.n[k] <= 1, `${id}.${k}`);
    assert.ok(m.n.el > 5 && m.n.el < 80, `${id}: the sun stands above the hills`);
  }
});

test("a blend starts at one mood, ends at the other, and turns the sun the short way", () => {
  const a = moodState(MOODS.gold), b = moodState(MOODS.night), out = moodState(MOODS.gold);
  blendMoods(a, b, 0, out);
  assert.deepEqual(out.n, a.n);
  blendMoods(a, b, 1, out);
  for (const k of Object.keys(b.n) as (keyof typeof b.n)[]) assert.ok(Math.abs(out.n[k] - b.n[k]) < 1e-9, k);
  a.n.az = 350;
  b.n.az = 10;
  blendMoods(a, b, 0.5, out);
  assert.ok(Math.abs((((out.n.az % 360) + 360) % 360) - 0) < 1e-9);
});

test("the far player's sun is turned with the valley", () => {
  const n = MOODS.gold.n;
  const near = sunVector(n, false, new THREE.Vector3()), far = sunVector(n, true, new THREE.Vector3());
  assert.ok(Math.abs(near.x + far.x) < 1e-9 && Math.abs(near.z + far.z) < 1e-9 && near.y === far.y);
});

test("a skirmish runs from gold through dusk into night and stays there", () => {
  assert.deepEqual(dayAt(0), { a: "gold", b: "gold", t: 0 });
  const mid = dayAt(7);
  assert.equal(mid.a, "gold");
  assert.equal(mid.b, "dusk");
  assert.ok(Math.abs(mid.t - 0.5) < 1e-9);
  assert.deepEqual(dayAt(60), { a: "night", b: "night", t: 0 });
});

test("dressing: windows on the keep, slits in the walls, pale corners on the brick; nothing beyond the stones", () => {
  const layout = buildLayout();
  const d = dressCastles(layout);
  assert.equal(d.open.length, layout.stones.length * 4);
  assert.ok(layout.stones.some((s) => s.part === "keep" && d.open[s.id * 4 + 2] > 0));
  assert.ok(layout.stones.some((s) => s.part === "wall" && d.open[s.id * 4 + 2] > 0));
  assert.ok(layout.stones.some((s) => s.castle === 1 && d.pale[s.id] > 0));
});

test("a pennant on each corner tower, never on a brazier's merlon", () => {
  const layout = buildLayout();
  const fires = new Set(pickBraziers(layout).map((b) => b.stone));
  const p = pickPennants(layout, fires);
  assert.equal(p.length, 8);
  assert.equal(new Set(p.map((q) => q.stone)).size, 8);
  for (const q of p) {
    assert.ok(!fires.has(q.stone));
    assert.equal(layout.stones[q.stone].part, "merlon");
    assert.equal(layout.stones[q.stone].castle, q.castle);
  }
});
