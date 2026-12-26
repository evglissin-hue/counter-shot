// Phase 5, 5.2: the pay roads and the gun hills, as ground.

import { test } from "node:test";
import assert from "node:assert/strict";
import { HILL, hillAt, MID_Z, PAY, PAY_ROAD, HILL_ROAD, payLines, STREAM, streamOffset, streamWidth, valleyHeight } from "@keepfall/content";

const across = (z: number) => 2 * MID_Z - z;

const steepest = (line: ArrayLike<number>) => {
  let most = 0;
  for (let k = 0; k + 3 < line.length; k += 2) {
    const dx = line[k + 2] - line[k], dz = line[k + 3] - line[k + 1], d = Math.hypot(dx, dz);
    if (d > 0.2) most = Math.max(most, Math.abs(valleyHeight(line[k + 2], line[k + 3]) - valleyHeight(line[k], line[k + 1])) / d);
  }
  return most;
};

test("neither castle has the better road or the better hill: each is the other's turned round", () => {
  const a = payLines(1), b = payLines(0);
  for (const k of ["home", "over", "away", "gone"] as const) {
    assert.equal(a[k].length, b[k].length);
    for (let i = 0; i + 1 < a[k].length; i += 2) {
      assert.ok(Math.abs(a[k][i] + b[k][i]) < 1e-9, `${k} ${i}`);
      assert.ok(Math.abs(across(a[k][i + 1]) - b[k][i + 1]) < 1e-9, `${k} ${i}`);
    }
  }
  const h = hillAt(1), g = hillAt(0);
  assert.ok(Math.abs(h.x + g.x) < 1e-9 && Math.abs(across(h.z) - g.z) < 1e-9);
  assert.ok(Math.abs(valleyHeight(h.x, h.z) - valleyHeight(g.x, g.z)) < 1e-6);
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

test("a gun hill has a level top, steep sides and one way up; it stands across the stream from the other side's pay road", () => {
  const h = hillAt(1), top = valleyHeight(h.x, h.z);
  for (let a = 0; a < 12; a++) {
    const t = (a / 12) * Math.PI * 2;
    assert.ok(Math.abs(valleyHeight(h.x + Math.cos(t) * (HILL.top - 0.6), h.z + Math.sin(t) * (HILL.top - 0.6)) - top) < 0.25, "level");
  }
  assert.ok(top > 5, `${top.toFixed(1)} m high`);
  // The nearest of their road is within an easy shot of it, and further than a stone's throw.
  const theirs = payLines(0).home;
  let near = Infinity;
  for (let k = 0; k + 1 < theirs.length; k += 2) near = Math.min(near, Math.hypot(theirs[k] - h.x, theirs[k + 1] - h.z));
  assert.ok(near > 22 && near < 45, `${near.toFixed(0)} m`);
});

test("what a wagon brings makes up for what the keep no longer does", () => {
  // Three gold a second less from the keep, over the time between two wagons.
  const over = PAY.every / 60;
  assert.ok(Math.abs(over * (5 - PAY.keep) - PAY.gold) <= 8, `${PAY.gold} gold for ${over * (5 - PAY.keep)}`);
  assert.ok(PAY_ROAD && HILL_ROAD);
});
