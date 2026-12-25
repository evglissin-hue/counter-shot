import { test } from "node:test";
import assert from "node:assert/strict";
import { SallyWatch } from "../src/march/sallyWatch.ts";

const ME = 1 as const;

test("men who form up behind our gate are spoken of once, and again when they go out together", () => {
  const w = new SallyWatch();
  const said: string[] = [];
  let horns = 0;
  const look = (tick: number, ranks: [number, number], beset: [boolean, boolean]) => {
    for (const n of w.look(tick, ME, ranks, beset)) {
      said.push(n.key);
      if (n.out !== undefined) horns++;
    }
  };
  for (let t = 0; t < 600; t += 6) look(t, [0, 8], [false, true]);
  assert.deepEqual(said, ["ranks-ours"]);
  // Another wave joins them; then there are enough.
  for (let t = 600; t < 900; t += 6) look(t, [0, 16], [false, true]);
  look(906, [0, 0], [false, false]);
  look(912, [0, 0], [false, false]);
  assert.deepEqual(said, ["ranks-ours", "sally-ours"]);
  assert.equal(horns, 1);
});

test("nobody goes out when they leave their ranks to fight in the gateway, nor long after", () => {
  const w = new SallyWatch();
  const said: string[] = [];
  const look = (tick: number, ranks: [number, number], beset: [boolean, boolean]) => said.push(...w.look(tick, ME, ranks, beset).map((n) => n.key));
  for (let t = 0; t < 300; t += 6) look(t, [9, 0], [true, false]);
  assert.deepEqual(said, ["ranks-theirs"]);
  // The enemy is in the gateway: they are at him, still beset; it is over a while later.
  for (let t = 300; t < 600; t += 6) look(t, [0, 0], [true, false]);
  look(606, [0, 0], [false, false]);
  assert.deepEqual(said, ["ranks-theirs"]);
});

test("a few men, or a moment, are not worth his breath; a new battle starts afresh", () => {
  const w = new SallyWatch();
  for (let t = 0; t < 600; t += 6) assert.deepEqual(w.look(t, ME, [3, 4], [true, true]), []);
  for (let t = 600; t < 660; t += 6) assert.deepEqual(w.look(t, ME, [0, 9], [false, true]), []);
  assert.deepEqual(w.look(0, ME, [0, 0], [false, false]), []);
});
