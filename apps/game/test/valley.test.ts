// The valley round the battle: what covers the land and where it is planted
// (landCover, planting), the turf's relief, the far things on the hills
// (farShapes), the sheep (herd). All of it without three.js.

import { test } from "node:test";
import assert from "node:assert/strict";
import { MID_Z, valleyHeight } from "@keepfall/content";
import { chimneys, farShapes } from "../src/render/farShapes";
import { Herd, FRIGHT, type SheepPose } from "../src/render/herd";
import { CHURCH, COVER_CELL, COVER_REACH, COVER_SIZE, FARM, FIELDS, MILL, WAYS, ahead, bothSides, coverAt, landCover, newCover, shadeUnder, wayLine, waySides } from "../src/render/landCover";
import { placeBushes, placeRocks, sowTrees } from "../src/render/planting";
import { SWARD_SIZE, swardSheet } from "../src/render/swardSheet";
import { bridgeDistance, castleDistance, inFiringLane, landHeight, routeEdge, streamEdge } from "../src/render/valleyWays";

test("the land's cover is the same from both castles where it is laid out, and even at its rim", () => {
  const a = newCover(), b = newCover();
  for (const [v0, v1, a0, a1] of [[100, 160, 60, 140], [30, 90, -110, -50]] as const) {
    let far = 0, n = 0;
    for (let v = v0; v < v1; v += 7) for (let l = a0; l < a1; l += 7) {
      const [[x0, z0], [x1, z1]] = bothSides(l, v);
      assert.deepEqual(ahead(x0, z0), [l, v]);
      assert.deepEqual(ahead(x1, z1), [l, v]);
      coverAt(x0, z0, a);
      coverAt(x1, z1, b);
      assert.ok(Math.abs(a.crop - b.crop) < 0.02 && Math.abs(a.way - b.way) < 0.03, `fields and ways at ${l},${v}`);
      far += Math.abs(a.wood - b.wood);
      n++;
    }
    assert.ok(far / n < 0.45, "woods stand in the same places, more or less");
  }
  const { land } = landCover(), S = COVER_SIZE;
  assert.equal(land.length, S * S * 4);
  for (let i = 0; i < S; i++) for (const o of [i, (S - 1) * S + i, i * S, i * S + S - 1]) assert.ok(land[o * 4 + 1] === 0 && land[o * 4] === 0, "nothing is drawn out past the rim");
  assert.equal(COVER_REACH * 2, S * COVER_CELL);
});

test("the ways are drawn where they are laid, and nothing tall stands on them", () => {
  const c = newCover();
  for (const w of WAYS) for (const [a, v] of wayLine(w)) for (const [x, z] of waySides(w, a, v)) {
    coverAt(x, z, c);
    assert.ok(c.way > 0.72, `a way at ${a.toFixed(0)},${v.toFixed(0)}: ${c.way}`);
    assert.ok(c.hay < 0.75, "no hay in the middle of it");
  }
});

test("woods stand in woods: trees keep off the roads, the water, the castles, the line of fire and the yards, and most have neighbours", () => {
  const trees = sowTrees();
  assert.ok(trees.length > 4000 && trees.length < 7000, `${trees.length} trees`);
  assert.deepEqual(trees.slice(0, 50), sowTrees().slice(0, 50), "the same every time");
  const c = newCover();
  let inside = 0, mapped = 0;
  for (const t of trees) {
    assert.ok(Number.isFinite(t.y) && t.s > 0.3 && t.s < 2, `${t.kind} of size ${t.s}`);
    assert.ok(!inFiringLane(t.x, t.z) && castleDistance(t.x, t.z) >= 36 && routeEdge(t.x, t.z) > 4 && streamEdge(t.x, t.z) > 3 && bridgeDistance(t.x, t.z) > 9, `${t.kind} at ${t.x.toFixed(0)},${t.z.toFixed(0)}`);
    for (const p of [FARM, MILL, CHURCH]) for (const [x, z] of bothSides(p.a, p.v)) assert.ok(Math.hypot(t.x - x, t.z - z) > 14, "off the yards");
    if (Math.max(Math.abs(t.x), Math.abs(t.z - MID_Z)) > 230) continue;
    mapped++;
    if (coverAt(t.x, t.z, c).wood > 0.5) inside++;
  }
  assert.ok(inside > mapped * 0.88, `${inside} of ${mapped} in a wood`);
  // Half of them (Low) are still spread over the whole of the land.
  const near = (list: typeof trees) => list.filter((t) => Math.hypot(t.x, t.z - 70) < 90).length;
  assert.ok(Math.abs(near(trees.slice(0, trees.length / 2)) * 2 - near(trees)) < near(trees) * 0.2);
  // The wood behind either castle is dark and even: spruces, and nothing pale before the keep.
  for (const side of [1, -1]) {
    const behind = trees.filter((t) => { const [a, v] = ahead(t.x, t.z); return (t.z > MID_Z ? 1 : -1) === side && Math.abs(a) < 26 && v > 112 && v < 170; });
    assert.ok(behind.length > 60, `${behind.length} trees behind the castle`);
    assert.ok(behind.filter((t) => t.kind.startsWith("spruce")).length > behind.length * 0.9);
  }
  for (const b of [...placeBushes(400), ...placeRocks(400)]) assert.ok(routeEdge(b.x, b.z) > 0.5 && castleDistance(b.x, b.z) > 23, "bushes and stones too");
});

test("a lone tree stands on a dark spot of its own", () => {
  const c = newCover();
  let x = 0, z = 0;
  for (let a = 60; a < 140; a += 3) if (coverAt(a, MID_Z + 200, c).wood === 0) (x = a), (z = MID_Z + 200);
  assert.ok(x > 0, "there is open land on the hill");
  shadeUnder([{ x, z, s: 1.2 }]);
  assert.ok(coverAt(x, z, c).wood > 0.4 && coverAt(x + 8, z, c).wood < 0.1);
});

test("the turf's relief joins itself on every side and leans no way on the whole", () => {
  const t = swardSheet(), n = SWARD_SIZE;
  const step = (a: number, b: number) => Math.abs(t[a * 4 + 2] - t[b * 4 + 2]);
  let across = 0, within = 0;
  const mean = [0, 0];
  for (let i = 0; i < n; i++) {
    across += step(i * n, i * n + n - 1) + step(i, (n - 1) * n + i);
    within += step(i * n + 200, i * n + 201) + step(200 * n + i, 201 * n + i);
  }
  for (let o = 0; o < n * n; o++) for (const k of [0, 1]) mean[k] += t[o * 4 + k] / (n * n);
  assert.ok(across < within * 1.6 + n, `a step of ${across / n} at the seam, ${within / n} inside`);
  assert.ok(Math.abs(mean[0] - 127.5) < 3 && Math.abs(mean[1] - 127.5) < 3, `${mean}`);
});

test("the farm, the mill and the church are whole, stand on the ground, and look out of it", () => {
  const s = farShapes(), n = s.pos.length / 3;
  assert.ok(s.pos.every(Number.isFinite) && s.nor.every(Number.isFinite));
  assert.ok(s.idx.every((i) => i >= 0 && i < n) && s.paint.length === n * 4 && s.spin.length === n * 4);
  assert.ok(s.idx.length / 3 < 6000, `${s.idx.length / 3} triangles`);
  // Every face is wound the way its normal looks.
  for (let t = 0; t < s.idx.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => s.idx[t + k] * 3), p = s.pos;
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], v = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    assert.ok(x[0] * s.nor[a] + x[1] * s.nor[a + 1] + x[2] * s.nor[a + 2] >= -1e-6, `triangle ${t / 3}`);
  }
  // Round things look out of themselves: no haycock is a hood one sees into.
  const straw = [0, 1, 2].map((k) => ((0xcfae62 >> (16 - k * 8)) & 255) / 255), hay: number[] = [];
  for (let i = 0; i < n; i++) if (straw.every((v, k) => Math.abs(v - s.paint[i * 4 + k]) < 1e-6)) hay.push(i);
  assert.ok(hay.length > 500, `${hay.length} points of hay`);
  let out = 0;
  for (const i of hay) {
    const near = hay.filter((j) => Math.hypot(s.pos[j * 3] - s.pos[i * 3], s.pos[j * 3 + 2] - s.pos[i * 3 + 2]) < 2.3), mid = (c: number) => near.reduce((q, j) => q + s.pos[j * 3 + c], 0) / near.length;
    if ((s.pos[i * 3] - mid(0)) * s.nor[i * 3] + (s.pos[i * 3 + 2] - mid(2)) * s.nor[i * 3 + 2] > -0.05) out++;
  }
  assert.ok(out > hay.length * 0.97, `${out} of ${hay.length} look out`);
  for (const [x, y, z] of chimneys()) assert.ok(y > valleyHeight(x, z) + 6 && y < valleyHeight(x, z) + 14);
  for (const f of FIELDS) for (const [a, v] of f.corners) for (const [x, z] of bothSides(a, v)) assert.ok(castleDistance(x, z) > 40);
});

test("sheep graze, run when a gun goes off near them, and are where the clock says they are", () => {
  const h = new Herd(), n = h.sheep.length, p: SheepPose = { x: 0, y: 0, z: 0, yaw: 0, graze: 0, run: 0, gait: 0 };
  assert.ok(n > 15 && n < 40, `${n} sheep`);
  const at = (t: number) => h.sheep.map((_, i) => ({ ...h.pose(i, t, p) }));
  const calm = at(3);
  for (const s of calm) {
    assert.ok(Math.abs(s.y - landHeight(s.x, s.z)) < 1e-6 && routeEdge(s.x, s.z) > 1 && streamEdge(s.x, s.z) > 1, "on the grass");
    assert.ok(Math.abs(s.x) > 12, "off the line of fire");
  }
  // Too far away to hear, then a shot in the meadow.
  h.noise(0, MID_Z - FRIGHT - 200, 10);
  assert.ok(h.fled.every(Number.isNaN));
  h.noise(0, -40, 10);
  assert.ok(h.fled.every((t) => t === 10));
  h.noise(0, -40, 30);
  assert.ok(h.fled.every((t) => t === 10), "they run once");
  let was = at(10), ran = 0;
  for (let t = 10; t < 90; t += 1 / 30) {
    const now = at(t);
    now.forEach((s, i) => {
      const d = Math.hypot(s.x - was[i].x, s.z - was[i].z);
      assert.ok(d < 0.42, `sheep ${i} jumps ${d.toFixed(2)} m at ${(t - 10).toFixed(2)} s`);
      assert.ok([s.x, s.y, s.z, s.yaw, s.graze, s.run, s.gait].every(Number.isFinite));
      if (s.run > 0.5) ran++;
    });
    was = now;
  }
  assert.ok(ran > 1000);
  // They have left the meadow, and a replay that comes back finds each where it was.
  assert.ok(was.every((s, i) => Math.hypot(s.x - calm[i].x, s.z - calm[i].z) > 40 || Math.abs(s.x) > 60));
  const kept = h.capture(40), then = at(40);
  h.reset();
  assert.ok(at(40).some((s, i) => Math.hypot(s.x - then[i].x, s.z - then[i].z) > 5));
  h.apply(kept, 40);
  assert.deepEqual(at(40), then);
});
