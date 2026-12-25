import assert from "node:assert/strict";
import { test } from "node:test";
import { Dice, landing } from "../src/render/blood";

test("a drop comes down where it would: thrown flat from 1.2 m it is on the ground in half a second", () => {
  const L = landing(0, 1.2, 0, 6, 0, 0, () => 0)!;
  const t = Math.sqrt((2 * 1.2) / 9.81);
  assert.ok(Math.abs(L.t - t) < 0.02, `${L.t} s for ${t}`);
  assert.ok(Math.abs(L.x - 6 * t) < 0.1 && L.y === 0 && L.z === 0);
  // Uphill it lands sooner, and on the slope.
  const up = landing(0, 1.2, 0, 6, 0, 0, (x) => x * 0.4)!;
  assert.ok(up.t < L.t && Math.abs(up.y - up.x * 0.4) < 1e-6);
  // Over a pit it finds nothing in its time.
  assert.equal(landing(0, 1.2, 0, 1, 0, 0, () => -400), null);
});

test("the dice of one event always fall the same way", () => {
  const a = new Dice(0.37), b = new Dice(0.37), c = new Dice(0.38);
  const one = Array.from({ length: 20 }, () => a.next()), two = Array.from({ length: 20 }, () => b.next());
  assert.deepEqual(one, two);
  assert.notDeepEqual(one, Array.from({ length: 20 }, () => c.next()));
  assert.ok(one.every((v) => v >= 0 && v < 1));
  let sum = 0;
  for (let i = 0; i < 4000; i++) {
    const v = a.bell();
    assert.ok(v >= -1 && v <= 1);
    sum += v;
  }
  assert.ok(Math.abs(sum / 4000) < 0.03);
});
