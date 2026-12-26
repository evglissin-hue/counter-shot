import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three/webgpu";
import { buildLayout } from "@keepfall/content";
import { valleyHeight } from "@keepfall/content";
import { MOODS, MOOD_IDS, blendMoods, dayAt, discVector, moodState, sunVector } from "../src/render/moods";
import { MIST, mistAlong, mistAt, mistLevel } from "../src/render/mistLogic";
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
    for (const k of ["snow", "wet", "rain", "flakes", "night", "clouds", "cirrus", "bars", "halo", "cover", "depth", "spare", "mist", "shadow"] as const) assert.ok(m.n[k] >= 0 && m.n[k] <= 1, `${id}.${k}`);
    assert.ok(m.n.el > 5 && m.n.el < 80, `${id}: the light comes in over the hills`);
    // From wherever it comes, some of it falls on the front of the castle that is aimed at.
    const to = sunVector(m.n, false, new THREE.Vector3());
    assert.ok(-to.z > 0.15, `${id}: the front of the far castle is lit`);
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

test("two lights on two sides of the sky: the one goes down before the other comes up", () => {
  const a = moodState(MOODS.night), b = moodState(MOODS.dawn), out = moodState(MOODS.gold);
  blendMoods(a, b, 0.3, out);
  assert.equal(out.n.sunI, a.n.sunI, "the moon is up for most of its half");
  let last = Infinity;
  for (const t of [0.35, 0.4, 0.45, 0.49]) {
    blendMoods(a, b, t, out);
    assert.equal(out.n.az, a.n.az, "stays where it is");
    assert.ok(out.n.sunI < last, "and sinks");
    last = out.n.sunI;
  }
  blendMoods(a, b, 0.5, out);
  assert.ok(out.n.sunI < 1e-9 && out.n.glowI < 1e-9 && out.n.discI < 1e-9, "for a moment neither is up");
  assert.ok(Math.abs(out.c.horizon.r - out.c.away.r) < 1e-6, "and the sky is the same all round");
  assert.ok(out.n.hemiI > 2 * Math.max(a.n.hemiI, b.n.hemiI), "but bright");
  blendMoods(a, b, 0.75, out);
  assert.equal(out.n.az, b.n.az, "then the sun, from its own side");
  blendMoods(a, b, 1, out);
  assert.deepEqual(out.n, b.n);
  // Gold to dusk to night is one light going round, without such a break.
  blendMoods(moodState(MOODS.gold), moodState(MOODS.dusk), 0.5, out);
  assert.ok(out.n.sunI > 4);
  blendMoods(moodState(MOODS.dusk), moodState(MOODS.night), 0.5, out);
  assert.ok(out.n.sunI > 2);
});

test("the far player's sun is turned with the valley, and its disc with it", () => {
  for (const id of MOOD_IDS) {
    const n = MOODS[id].n;
    for (const f of [sunVector, discVector]) {
      const near = f(n, false, new THREE.Vector3()), far = f(n, true, new THREE.Vector3());
      assert.ok(Math.abs(near.x + far.x) + Math.abs(near.z + far.z) + Math.abs(near.y - far.y) < 1e-9);
    }
  }
  // By day the light comes from the disc itself.
  const n = MOODS.noon.n;
  assert.ok(sunVector(n, false, new THREE.Vector3()).distanceTo(discVector(n, false, new THREE.Vector3())) < 1e-9);
});

test("mist lies in the hollows, thinly over the field, and leaves the crests bare", () => {
  assert.equal(mistLevel().length, MIST.n * MIST.n);
  const deep = (x: number, z: number) => mistAt(x, z) - valleyHeight(x, z);
  assert.ok(deep(75, 0) > 2 && deep(-75, 0) > 2, "along the foot of the hills");
  assert.ok(deep(0, 35) > 1, "behind the castle");
  assert.ok(deep(100, -75) > 3, "in the stream's gorge");
  for (let z = -130; z <= -15; z += 5) if (Math.abs(z + 75) > 14) assert.ok(deep(0, z) < 0.6, `not on the road at ${z}`);
  let bare = 0;
  for (let k = 0; k < 200; k++) if (deep(-400 + ((k * 137) % 800), -475 + ((k * 211) % 800)) < 0) bare++;
  assert.ok(bare > 50 && bare < 160, `${bare} of 200 places stand out of it`);
});

test("how much mist lies along a way through it", () => {
  assert.equal(mistAlong(-5, -1, 100), 0, "over it all the way");
  assert.ok(Math.abs(mistAlong(2, 2, 10) - 20) < 1e-9, "level through two metres of it");
  assert.ok(Math.abs(mistAlong(0, 4, 10) - 20) < 1e-9, "down into it from its surface");
  assert.ok(Math.abs(mistAlong(-4, 4, 20) - mistAlong(0, 4, 10)) < 1e-9, "only the part of the way that is in it counts");
  assert.ok(Math.abs(mistAlong(3, -1, 40) - mistAlong(-1, 3, 40)) < 1e-9, "the same both ways");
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
