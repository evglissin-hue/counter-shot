// The blow: the sheet its strokes are painted on, what each material says when
// it is struck, where shots meet the turf, and what a shell leaves on it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { GAME_LAYOUT, buildLayout } from "@keepfall/content";
import { PROJECTILE_STRIDE, ProjectileKind } from "@keepfall/sim";
import { GroundMarksData, MARK_STRIDE, SCORCH, TRODDEN } from "../src/render/groundMarksLogic";
import { CELL_H, CELL_W, STROKES, STROKE_H, STROKE_W, strokeSheet } from "../src/render/strokeSheet";
import { FALLS, Touches, type Touch } from "../src/render/touches";
import { VOICES, bigness, blowSize, struckPiece } from "../src/render/voices";

test("every stroke stands inside its cell, and is there", () => {
  const s = strokeSheet();
  assert.equal(s.length, STROKE_W * STROKE_H * 4);
  const taken = new Set<string>();
  for (const [name, k] of Object.entries(STROKES)) {
    for (let i = 0; i < k.n; i++) {
      const w = CELL_W * k.wide, ox = (k.col + i * k.wide) * CELL_W, oy = k.row * CELL_H;
      assert.ok(ox + w <= STROKE_W && oy + CELL_H <= STROKE_H, `${name} ${i} is on the sheet`);
      for (let c = 0; c < k.wide; c++) {
        const at = `${k.col + i * k.wide + c},${k.row}`;
        assert.ok(!taken.has(at), `${name} ${i} has its cell to itself`);
        taken.add(at);
      }
      let rim = 0, on = 0;
      for (let y = 0; y < CELL_H; y++) for (let x = 0; x < w; x++) {
        const a = s[((oy + y) * STROKE_W + ox + x) * 4 + 3];
        if (a > 128) on++;
        if (x === 0 || y === 0 || x === w - 1 || y === CELL_H - 1) rim = Math.max(rim, a);
      }
      assert.ok(rim < 12, `${name} ${i} reaches its rim (${rim})`);
      assert.ok(on > w * CELL_H * 0.02 && on < w * CELL_H * 0.7, `${name} ${i} covers ${on / w / CELL_H}`);
    }
  }
});

test("each material has a voice of its own, and every piece of a castle one of them", () => {
  const says = Object.values(VOICES).map((v) => `${v.dust},${v.stroke},${v.bits.shape.join()}`);
  assert.equal(new Set(says).size, says.length, "no two sound alike");
  const seen = new Set<string>();
  for (const s of buildLayout(1, GAME_LAYOUT).stones) seen.add(`${s.castle} ${struckPiece(s)}`);
  for (const w of ["0 stone", "1 brick", "0 timber", "1 timber", "2 timber", "0 tile"]) assert.ok(seen.has(w), `${w}: ${[...seen].join("; ")}`);
  assert.ok(!seen.has("0 brick") && !seen.has("1 stone"));
  // A pellet is a fleck beside a round shot, and nothing is larger than a full blow.
  assert.ok(blowSize(0.15) < blowSize(1) * 0.35 && blowSize(5) === blowSize(1) && blowSize(-1) === blowSize(0));
  for (let s = 0; s < 1; s += 0.05) assert.ok(blowSize(s + 0.05) >= blowSize(s));
  // A pellet's is told small already; the trebuchet's stone (0.56 m) shows for what it weighs.
  assert.ok(bigness(0.05) === 1 && Math.abs(bigness(0.22) - 1) < 1e-9 && bigness(0.56) > 1.5 && bigness(0.56) < 1.8);
});

const shot = (list: Array<[number, number, number, number, number, number, number]>) => {
  const p = new Float32Array(list.length * PROJECTILE_STRIDE);
  list.forEach(([id, x, y, z, vx, vy, vz], i) => p.set([ProjectileKind.Ball, id, x, y, z, 0.22, vx, vy, vz], i * PROJECTILE_STRIDE));
  return p;
};

test("a ball that strikes the turf is seen to, once, where it struck; one that flies, rolls or meets a wall is not", () => {
  const t = new Touches(), got: Touch[] = [];
  const level = () => 0, see = (q: Touch) => got.push({ ...q });
  // Down at 20 m/s from 0.5 m, on at 60: it is on the ground within a sixtieth of a second, and springs up.
  t.frame(shot([[1, 0, 0.5, 0, 0, -20, 60]]), 1, level, see);
  t.frame(shot([[1, 0, 0.3, 1, 0, 4, 50]]), 1, level, see);
  assert.equal(got.length, 1);
  assert.ok(Math.abs(got[0].z - 60 * (0.28 / 20)) < 0.01 && got[0].y === 0 && got[0].vz === 60, JSON.stringify(got[0]));
  t.frame(shot([[1, 0, 0.36, 1.8, 0, 3.8, 50]]), 1, level, see);
  assert.equal(got.length, 1, "it rises: nothing more");
  // High up it slows for another reason (a wall); low down but hardly falling it only rolls.
  got.length = 0;
  t.frame(shot([[2, 0, 6, 0, 0, -20, 60], [3, 5, 0.3, 0, 0, -FALLS + 0.5, 10]]), 2, level, see);
  t.frame(shot([[2, 0, 5.8, 1, 0, -2, 5], [3, 5, 0.25, 0.2, 0, 0, 9]]), 2, level, see);
  assert.equal(got.length, 0);
  // Pellets of one shot are told apart by their order in it.
  t.clear();
  t.frame(shot([[4, 0, 0.4, 0, 0, -10, 50], [4, 2, 0.4, 0, 0, -10, 50]]), 2, level, see);
  t.frame(shot([[4, 0, 0.24, 0.8, 0, -10.2, 50], [4, 2, 0.24, 0.8, 0, 1, 40]]), 2, level, see);
  assert.deepEqual(got.map((q) => q.x), [2]);
});

test("a shell burns the turf in the middle and throws earth out past that, ragged but the same every time", () => {
  const grid = { x0: 0, z0: 0, cell: 1, nx: 60, nz: 60 };
  const g = new GroundMarksData(grid), h = new GroundMarksData(grid);
  g.explosion(30, 0.3, 30, 4.6, 0);
  h.explosion(30, 0.3, 30, 4.6, 0);
  assert.deepEqual(g.capture(), h.capture());
  const at = (x: number, z: number, ch: number) => g.data[(z * grid.nx + x) * MARK_STRIDE + ch];
  assert.ok(at(30, 30, SCORCH) > 0.9 && at(30, 30, TRODDEN) > 0.7);
  let burnt = 0, earth = 0;
  for (let z = 0; z < 60; z++) for (let x = 0; x < 60; x++) {
    const d = Math.hypot(x - 30, z - 30);
    if (at(x, z, SCORCH) > 0.05) burnt = Math.max(burnt, d);
    if (at(x, z, TRODDEN) > 0.05) earth = Math.max(earth, d);
  }
  assert.ok(burnt > 2.5 && burnt < 4.6 && earth > burnt + 1.5 && earth < 12, `burnt to ${burnt}, earth to ${earth}`);
  assert.ok(g.dig(10, 10, 1.1, 0.8) > 0 && at(10, 10, TRODDEN) > 0.7 && at(10, 10, SCORCH) === 0);
});
