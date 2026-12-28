// Phase 5, 5.2 and 5.9: the pay roads and the hill, as ground.

import { test } from "node:test";
import assert from "node:assert/strict";
import { DIST, HILL, HILL_MEN, HILL_ROAD, hillAt, hillFoot, hillYaw, MATCH_EMPLACEMENTS, HILL_SLOT, MID_Z, PAY, PAY_ROAD, payLines, SLOTS_PER_CASTLE, STREAM, streamOffset, streamUnder, streamWidth, valleyHeight } from "@keepfall/content";

const across = (z: number) => 2 * MID_Z - z;

const steepest = (line: ArrayLike<number>) => {
  let most = 0;
  for (let k = 0; k + 3 < line.length; k += 2) {
    const dx = line[k + 2] - line[k], dz = line[k + 3] - line[k + 1], d = Math.hypot(dx, dz);
    if (d > 0.2) most = Math.max(most, Math.abs(valleyHeight(line[k + 2], line[k + 3]) - valleyHeight(line[k], line[k + 1])) / d);
  }
  return most;
};

test("neither castle has the better road or the shorter way to the hill: each has the other's seen across the stream", () => {
  const a = payLines(1), b = payLines(0);
  for (const k of ["home", "over", "away", "gone"] as const) {
    assert.equal(a[k].length, b[k].length);
    for (let i = 0; i + 1 < a[k].length; i += 2) {
      assert.ok(Math.abs(a[k][i] - b[k][i]) < 1e-9, `${k} ${i}`);
      assert.ok(Math.abs(across(a[k][i + 1]) - b[k][i + 1]) < 1e-9, `${k} ${i}`);
    }
  }
  const h = hillAt(), f = hillFoot(1), g = hillFoot(0);
  assert.equal(h.z, MID_Z, "half way between them");
  assert.ok(f.x === g.x && Math.abs(across(f.z) - g.z) < 1e-9);
  // Both ways up are as high as each other all along, and as steep.
  for (let k = 0; k <= 20; k++) {
    const t = k / 20, y = valleyHeight(f.x + (h.x - f.x) * t, f.z + (h.z - f.z) * t), z = valleyHeight(g.x + (h.x - g.x) * t, g.z + (h.z - g.z) * t);
    assert.ok(Math.abs(y - z) < 0.12, `${(t * 100).toFixed(0)}% of the way: ${y.toFixed(2)} and ${z.toFixed(2)}`);
  }
});

test("the pay road is a road for oxen: no steep pitch, never in the water, its first half on its own bank", () => {
  const L = payLines(1);
  assert.ok(steepest(L.home) < 0.34, `steepest ${steepest(L.home).toFixed(2)}`);
  let length = 0;
  for (let k = 0; k + 1 < L.home.length; k += 2) {
    const x = L.home[k], z = L.home[k + 1];
    assert.ok(z < MID_Z + streamOffset(x) - streamWidth(x) / 2 - 1, `at ${x.toFixed(0)}, ${(z - MID_Z).toFixed(0)}: on its own bank`);
    assert.ok(valleyHeight(x, z) > STREAM.level, "dry");
    if (k) length += Math.hypot(x - L.home[k - 2], z - L.home[k - 1]);
  }
  assert.ok(length > 110 && length < 150, `${length.toFixed(0)} m`);
});

test("the hill has a level top wide enough to fight on, two ways up a man can walk, and steep sides", () => {
  const h = hillAt(), top = valleyHeight(h.x, h.z);
  assert.ok(top > 6, `${top.toFixed(1)} m high`);
  for (let a = 0; a < 16; a++) {
    const t = (a / 16) * Math.PI * 2, at = (r: number) => valleyHeight(h.x + Math.cos(t) * r, h.z + Math.sin(t) * r);
    assert.ok(Math.abs(at(HILL.top - 1) - top) < 0.3, "level");
  }
  for (const castle of [0, 1]) {
    const f = hillFoot(castle), way = [f.x, f.z, h.x, h.z], line: number[] = [];
    for (let k = 0; k <= 24; k++) line.push(way[0] + ((way[2] - way[0]) * k) / 24, way[1] + ((way[3] - way[1]) * k) / 24);
    assert.ok(steepest(line) < 0.45, `castle ${castle}: ${steepest(line).toFixed(2)}`);
    for (let k = 0; k < 24; k++) assert.ok(valleyHeight(line[k * 2], line[k * 2 + 1]) > STREAM.level + 0.4, "and dry");
  }
  // On the side of the valley the side is a side: nobody walks up there.
  assert.ok(valleyHeight(h.x - HILL.top, h.z - 8) - valleyHeight(h.x - HILL.top, h.z - HILL.foot + 1) > 2.5);
});

test("the stream goes in under the hill at one foot of it and comes out at the other", () => {
  const mid = (x: number) => valleyHeight(x, MID_Z + streamOffset(x)), C = HILL.culvert;
  for (const x of [C.from + 1, -48, C.to - 1]) {
    assert.equal(streamUnder(x), 0);
    assert.ok(mid(x) < STREAM.level - 0.8, `water at ${x}`);
  }
  for (let x = C.to + 2; x <= C.from - 2; x++) assert.ok(mid(x) > STREAM.level + 1.5, `the hill goes on over it at ${x}`);
});

test("the great gun is one gun in a place of each castle's, pointing straight at the other's", () => {
  const ours = MATCH_EMPLACEMENTS[HILL_SLOT], theirs = MATCH_EMPLACEMENTS[SLOTS_PER_CASTLE + HILL_SLOT], h = hillAt();
  for (const [e, castle, z] of [[ours, 1, 0], [theirs, 0, -DIST]] as const) {
    assert.equal(e.weapon, "bombard");
    assert.ok(Math.hypot(e.x - h.x, e.z - h.z) < 0.02 && Math.abs(e.y - HILL.h - HILL_MEN.y) < 1e-9);
    assert.ok(Math.abs(Math.atan2(-h.x, z - h.z) - hillYaw(castle)) < 0.002, `${Math.atan2(-h.x, z - h.z)}`);
    assert.equal(e.baseYaw, hillYaw(castle));
  }
  // (Whoever tells a castle by where its gun stands is told right.)
  assert.ok(ours.z < MID_Z && theirs.z > MID_Z);
});

test("what a wagon brings makes up for what the keep no longer does", () => {
  // Three gold a second less from the keep, over the time between two wagons.
  const over = PAY.every / 60;
  assert.ok(Math.abs(over * (5 - PAY.keep) - PAY.gold) <= 8, `${PAY.gold} gold for ${over * (5 - PAY.keep)}`);
  assert.notEqual(PAY_ROAD, HILL_ROAD, "the gold on one side of the valley, the great gun on the other");
});

test("the same gun faces the hill, and the gold, from both castles: the far one's stand as in a mirror, and their places are named as their owner sees them", () => {
  for (let s = 0; s < SLOTS_PER_CASTLE; s++) {
    const a = MATCH_EMPLACEMENTS[s], b = MATCH_EMPLACEMENTS[SLOTS_PER_CASTLE + s];
    assert.equal(b.x, a.x, `slot ${s}`);
    assert.ok(Math.abs(a.z + b.z + DIST) < 1e-9, `slot ${s}`);
    // Laid the same way across, and the other way along.
    assert.ok(Math.abs(Math.sin(a.baseYaw) - Math.sin(b.baseYaw)) < 1e-9 && Math.abs(Math.cos(a.baseYaw) + Math.cos(b.baseYaw)) < 1e-9, `slot ${s}`);
  }
  assert.equal(MATCH_EMPLACEMENTS[2].place, "the front right tower");
  assert.equal(MATCH_EMPLACEMENTS[SLOTS_PER_CASTLE + 2].place, "the front left tower");
  assert.equal(MATCH_EMPLACEMENTS[SLOTS_PER_CASTLE + 4].place, "the front wall, right of the gate");
  assert.equal(MATCH_EMPLACEMENTS[SLOTS_PER_CASTLE].place, "the gate wall");
});
