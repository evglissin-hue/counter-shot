// The aim dots: clear of one another in the gunner's eye, and sliding, never hopping, as the aim moves.

import assert from "node:assert/strict";
import { test } from "node:test";
import { layDots, type Eye } from "../src/render/flightDots";

const SPACING = 0.9, GAP = 0.0168;

/** A ball's flight from the origin, laid at `pitch` and `yaw`, down to where it started. */
function flight(pitch: number, yaw = 0, speed = 70): Float32Array {
  const p: number[] = [];
  const vx = Math.sin(yaw) * Math.cos(pitch) * speed, vy = Math.sin(pitch) * speed, vz = Math.cos(yaw) * Math.cos(pitch) * speed;
  for (let t = 0; t < 12; t += 1 / 30) {
    const y = vy * t - 4.9 * t * t;
    p.push(vx * t, y, vz * t);
    if (y < 0) break;
  }
  return new Float32Array(p);
}

function lay(points: Float32Array, eye: Eye, max = 512) {
  const out = new Float32Array(max * 4);
  const { n, length } = layDots(points, eye, SPACING, GAP, out, max);
  const dots = Array.from({ length: n }, (_, i) => ({ x: out[i * 4], y: out[i * 4 + 1], z: out[i * 4 + 2], s: out[i * 4 + 3] }));
  return { dots, length };
}

function angle(eye: Eye, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number {
  const ax = a.x - eye.x, ay = a.y - eye.y, az = a.z - eye.z, bx = b.x - eye.x, by = b.y - eye.y, bz = b.z - eye.z;
  return Math.acos(Math.min(1, (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz))));
}

const BEHIND: Eye = { x: 0, y: 1.2, z: -3 };

test("no two dots of a flight stand closer than the spacing, on the ground or in the eye", () => {
  for (const pitch of [0.02, 0.08, 0.2, 0.5]) {
    const { dots } = lay(flight(pitch), BEHIND);
    assert.ok(dots.length > 3, `a flight at ${pitch} has dots`);
    for (let i = 1; i < dots.length; i++) {
      assert.ok(dots[i].s - dots[i - 1].s >= SPACING - 1e-3, `dots ${i - 1} and ${i} are ${dots[i].s - dots[i - 1].s} m apart`);
      assert.ok(angle(BEHIND, dots[i - 1], dots[i]) >= GAP * 0.97, `dots ${i - 1} and ${i} are ${angle(BEHIND, dots[i - 1], dots[i])} apart in the eye`);
    }
  }
});

test("a flight seen from behind the gun is a few clear dots, not a cord", () => {
  const p = flight(0.08);
  const { dots, length } = lay(p, BEHIND);
  assert.ok(length > 60, "the flight is long");
  assert.ok(dots.length < length / SPACING / 3, `${dots.length} dots over ${length.toFixed(0)} m`);
});

test("a flight seen from the side keeps a dot every 0.9 m", () => {
  const { dots } = lay(flight(0.3).slice(0, 36), { x: 14, y: 3, z: 12 });
  for (let i = 1; i < dots.length; i++) assert.ok(Math.abs(dots[i].s - dots[i - 1].s - SPACING) < 0.02, `dot ${i} stands ${dots[i].s - dots[i - 1].s} m on`);
});

test("the dots slide with the aim: none hops when it moves by a hair", () => {
  const a = lay(flight(0.12, 0), BEHIND).dots, b = lay(flight(0.1201, 0.0002), BEHIND).dots;
  assert.ok(Math.abs(a.length - b.length) <= 1);
  // (The turn at the top is where the eye's spacing stretches most: a hair there is a few metres of flight.)
  for (let i = 0; i < Math.min(a.length, b.length) - 2; i++) assert.ok(angle(BEHIND, a[i], b[i]) < 0.004, `dot ${i} moved ${angle(BEHIND, a[i], b[i])}`);
});

test("there are never more dots than there is room for, and none for no flight", () => {
  assert.equal(lay(flight(0.3), { x: 40, y: 3, z: 60 }, 20).dots.length, 20);
  assert.equal(layDots(new Float32Array(3), BEHIND, SPACING, GAP, new Float32Array(16), 4).n, 0);
});
