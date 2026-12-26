// What the castles are made up with: painted stone, what a block breaks into,
// where each stone was laid, the things about the yard and what is in the
// keep. All of it without three.js.

import { test } from "node:test";
import assert from "node:assert/strict";
import { CASTLE_SHAPE, GARRISON, GAME_LAYOUT, LADDER_SPOTS, PLOTS, buildLayout } from "@keepfall/content";
import { CRENEL, dressCastles } from "../src/render/dressing";
import { furnish } from "../src/render/furnishings";
import { brokenBlock, splinters } from "../src/render/rubbleShapes";
import { STONE_SHEET_SIZE, stoneSheet } from "../src/render/stoneSheet";
import { THINGS, YardState, thingAt } from "../src/render/yardThings";

const layout = buildLayout(1, GAME_LAYOUT), S = CASTLE_SHAPE;

test("the stone sheet joins itself on every side and is neither lighter nor darker than the stone it is laid on", () => {
  const t = stoneSheet(), n = STONE_SHEET_SIZE;
  assert.equal(t.length, n * n * 4);
  for (const c of [0, 1, 2, 3]) {
    let sum = 0, across = 0, inside = 0;
    const step = (a: number, b: number) => Math.abs(t[a * 4 + c] - t[b * 4 + c]);
    for (let i = 0; i < n * n; i++) sum += t[i * 4 + c];
    assert.ok(Math.abs(sum / n / n - 127.5) < 9, `channel ${c} is ${sum / n / n} on the whole`);
    for (let i = 0; i < n; i++) {
      across += step(i * n, i * n + n - 1) + step(i, (n - 1) * n + i);
      // (Two steps side by side: the crumbling is drawn in blocks of two.)
      for (const at of [200, 201]) inside += (step(i * n + at, i * n + at + 1) + step(at * n + i, (at + 1) * n + i)) / 2;
    }
    assert.ok(across < inside * 1.5 + n, `channel ${c}: a step of ${across / n} at the seam, ${inside / n} inside`);
  }
});

test("a broken block's lumps are closed and together fill the block they came from", () => {
  for (const [fine, least] of [[true, 7.4], [false, 7.99]] as const) {
    const s = brokenBlock(fine), n = s.pos.length / 3;
    assert.equal(s.lump.length, n * 4);
    assert.ok(s.idx.length / 3 < 150, `${s.idx.length / 3} triangles`);
    assert.ok(s.pos.every((v) => Math.abs(v) <= 1 + 1e-9));
    let all = 0;
    for (let t = 0; t < s.idx.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => [0, 1, 2].map((q) => s.pos[s.idx[t + k] * 3 + q]));
      all += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
    assert.ok(all > least && all < 8.0001, `they come to ${all} of 8`);
  }
  const c = splinters(8);
  assert.equal(c.at.length / 4, c.pos.length / 3);
  assert.ok(c.at.every((v, i) => i % 4 > 1 || Math.abs(v) <= 1));
});

test("every stone knows where in its wall it was laid, and the rain comes down between the merlons", () => {
  const { home, open, indoors } = dressCastles(layout);
  for (const s of layout.stones) {
    if (s.castle > 1 || s.plot !== undefined) continue;
    const k = s.id * 4;
    assert.ok(home.subarray(k, k + 4).every(Number.isFinite));
    if (s.part === "wall") assert.equal(home[k + 3], S.wallTop);
    if (s.part === "keep") assert.equal(home[k + 3], S.keepCourses * S.course);
    if (s.part === "merlon") {
      // Half a pitch from the nearest gap, along its own wall.
      const along = s.hx > s.hz ? home[k] : s.course === S.towerCourses ? home[k] : home[k + 1];
      const off = Math.abs(along / CRENEL - Math.round(along / CRENEL));
      assert.ok(off > 0.4, `the merlon at ${s.x}, ${s.z} is ${off} from a gap`);
    }
  }
  assert.ok(layout.stones.filter((s) => s.part === "keep").every((s) => indoors[s.id] !== 0));
  // Every opening has its own stones, and more over and under it for the soot and the run of the rain.
  assert.ok(layout.stones.filter((s) => open[s.id * 4 + 2] > 0).length > 300);
});

test("what stands in the yard is against a wall, off the plots, clear of the gate's way, the ropes and the garrison", () => {
  const inner = S.half - S.wallThick / 2, keepFront = S.keepZ - S.keepHalf;
  for (const t of THINGS) {
    const along = Math.abs(Math.cos(t.yaw)) > 0.5, hx = along ? t.half : t.deep, hz = along ? t.deep : t.half;
    assert.ok(Math.abs(t.x) + hx <= inner + 0.35 && Math.abs(t.z) + hz <= inner + 0.35, `${t.kind} is inside`);
    const toWall = Math.min(inner - Math.abs(t.x) - hx, inner - Math.abs(t.z) - hz, Math.abs(t.x) < S.keepHalf ? Math.abs(keepFront - t.z) - hz : 9);
    assert.ok(toWall < 0.25, `${t.kind} stands ${toWall} m out from a wall`);
    for (const p of PLOTS) assert.ok(Math.abs(t.x - p.x) > hx + p.w / 2 || Math.abs(t.z - p.z) > hz + p.d / 2, `${t.kind} is on the plot ${p.name}`);
    assert.ok(Math.abs(t.x) - hx > S.gateHalf || t.z > -3, `${t.kind} is in the gate's way`);
    if (t.z < -12) for (const l of LADDER_SPOTS) assert.ok(Math.abs(t.x - l) > hx + 0.3, `${t.kind} is under the rope at ${l}`);
    for (const [x, z] of GARRISON.posts) assert.ok(Math.hypot(t.x - x, t.z - z) > 2.5);
  }
});

test("what masonry comes down on is broken and stays so, and a replay finds it as it was", () => {
  const y = new YardState(), hay = THINGS.findIndex((t) => t.kind === "hay"), at = thingAt(0, THINGS[hay]), built = layout.stones;
  y.stones([5, at.x, 0.4, at.z + 9, 0, 0, 0, 1], 1, built);
  y.stones(built.flatMap((s) => [s.id, s.x, s.y + 0.02, s.z, ...s.q]), built.length, built);
  y.step(1);
  assert.ok(y.crushed.every((v) => v === 0), "a stone nine metres off touches nothing, nor do walls and houses that stand");
  y.stones([5, at.x + 0.3, 0.6, at.z, 0, 0, 0, 1, 6, 0, -1000, 0, 0, 0, 0, 1], 2, built);
  y.step(0.05);
  const half = y.capture();
  assert.ok(y.crushed[hay] > 0 && y.crushed[hay] < 1);
  y.step(1);
  assert.equal(y.crushed[hay], 1);
  assert.equal(y.crushed.filter((v) => v > 0).length, 1);
  y.clear();
  assert.ok(y.crushed.every((v) => v === 0));
  y.apply(half);
  assert.deepEqual(y.capture(), half);
  y.step(1);
  assert.equal(y.crushed[hay], 1, "it goes on from there");
  // A shell by the other castle's washing.
  const line = THINGS.findIndex((t) => t.kind === "washing"), w = thingAt(1, THINGS[line]);
  y.blast(w.x, 0.2, w.z + 1, 4);
  y.step(1);
  assert.equal(y.crushed[THINGS.length + line], 1);
  assert.equal(y.crushed[line], 0);
});

test("the keep is furnished: every piece on a board or in a wall of its own keep, inside its room", () => {
  const list = furnish(layout);
  assert.ok(list.length > 150 && list.length < 700, `${list.length} pieces`);
  for (const p of list) {
    const s = layout.stones[p.stone];
    assert.ok(s.part === "storey" || s.part === "keep");
    assert.ok([p.x, p.y, p.z, p.hx, p.hy, p.hz].every(Number.isFinite) && Math.min(p.hx, p.hy, p.hz) > 0);
    const x = s.x + p.x, z = s.z + p.z - layout.castleZ[s.castle as 0 | 1] - (s.castle === 0 ? 1 : -1) * S.keepZ;
    assert.ok(Math.abs(x) < 3.1 && Math.abs(z) < 3.1, `a piece at ${x}, ${z}`);
  }
});
