// A castle's name on the war table: under its lowest wall, never upside down, and not hopping about as the table turns.

import assert from "node:assert/strict";
import { test } from "node:test";
import { underWall } from "../src/mapNames";

/** A square seen from above at a slant, turned by `turn` radians: its corners in order, on the screen. */
function seen(turn: number, r = 100): Array<{ x: number; y: number }> {
  return [0, 1, 2, 3].map((k) => {
    const a = turn + (k * Math.PI) / 2;
    return { x: 500 + Math.cos(a) * r, y: 400 + Math.sin(a) * r * 0.6 };
  });
}

test("a name lies under the lowest wall, and reads from left to right", () => {
  for (let t = 0; t < Math.PI * 2; t += 0.13) {
    const c = seen(t), p = underWall(c);
    for (let k = 0; k < 4; k++) assert.ok(p.y >= (c[k].y + c[(k + 1) % 4].y) / 2 - 1e-6, `wall ${k} is not lower at ${t}`);
    assert.ok(p.y > 400, "it is on the near side");
    assert.ok(Math.abs(p.angle) <= 0.5, `it slopes gently at ${t}: ${p.angle}`);
    assert.ok(p.span > 50);
  }
});

test("it stays under its wall until another is clearly lower", () => {
  let wall = underWall(seen(0.1)).wall, moves = 0;
  // Turned slowly past the next corner and trembling a little all the way, it moves once.
  for (let t = 0.1; t < 2.2; t += 0.01) {
    const p = underWall(seen(t + Math.sin(t * 400) * 0.01), wall);
    if (p.wall !== wall) moves++;
    wall = p.wall;
  }
  assert.equal(moves, 1);
});
