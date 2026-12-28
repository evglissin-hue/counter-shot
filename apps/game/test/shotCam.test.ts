import assert from "node:assert/strict";
import { test } from "node:test";
import { Glide, LOOKS, wantsGun } from "../src/shotCam";

const DT = 1 / 60;
/** A camera flown at `v` m/s towards `at` from `d` metres short of it, and then left to itself. */
function flown(v: number, d: number, up = 6) {
  const at = { x: 0, y: 10, z: 0 }, g = new Glide(0, at.y + up, -d - v * 0.5);
  for (let i = 1; i <= 30; i++) g.to(0, at.y + up, -d - v * 0.5 + v * i * DT, DT);
  return { g, at };
}

test("the camera never stops dead: it runs on, slows, and is still moving when it is done looking", () => {
  for (const [v, d] of [[45, 30], [100, 26], [12, 40]] as const) {
    const { g, at } = flown(v, d);
    let last = { x: g.x, y: g.y, z: g.z }, was = Infinity, slowest = Infinity, start = 0;
    for (let i = 0; i < (LOOKS.stone / 1000) * 60; i++) {
      g.run(DT, at);
      const step = Math.hypot(g.x - last.x, g.y - last.y, g.z - last.z) / DT;
      if (i === 0) start = step;
      // It does not jerk on its way to rest either.
      assert.ok(step < was + 3, `flown at ${v}: from ${was.toFixed(1)} to ${step.toFixed(1)} m/s`);
      was = step;
      slowest = Math.min(slowest, step);
      last = { x: g.x, y: g.y, z: g.z };
    }
    assert.ok(start > Math.min(v, 34) * 0.5, `it runs on at first: ${start.toFixed(1)} m/s after ${v}`);
    assert.ok(slowest > 0.8, `and never stands: ${slowest.toFixed(2)} m/s at its slowest`);
  }
});

test("it stays clear of what it looks at, however fast it came", () => {
  for (const [v, d] of [[45, 30], [110, 20], [60, 16]] as const) {
    const { g, at } = flown(v, d);
    let near = Infinity;
    for (let i = 0; i < 240; i++) {
      g.run(DT, at);
      near = Math.min(near, Math.hypot(g.x - at.x, g.y - at.y, g.z - at.z));
    }
    assert.ok(near > 13, `${near.toFixed(1)} m at ${v} m/s from ${d} m`);
  }
});

test("a key of the gun's takes him back at once; the mouse when the shot is down, or when he plainly means it", () => {
  const no = { fire: false, skip: false, turn: false };
  for (const k of ["fire", "skip", "turn"] as const) for (const down of [true, false]) assert.ok(wantsGun({ ...no, [k]: true }, 0, down));
  assert.ok(!wantsGun(no, 0, true));
  assert.ok(!wantsGun(no, 80, false), "a hand still on the mouse is not asking");
  assert.ok(wantsGun(no, 80, true));
  assert.ok(wantsGun(no, 400, false));
});

test("it looks for less time than it did", () => {
  assert.ok(LOOKS.shell < 2000 && LOOKS.ball < 1300 && LOOKS.stone < 3000);
});
