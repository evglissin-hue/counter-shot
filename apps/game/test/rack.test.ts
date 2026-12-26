// The numbers of the guns: ten places, and whatever is armed is reached with the fewest of them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { numberOf, placeOf } from "../src/march/rack";
import { DUEL } from "@keepfall/content";

const armed = (...at: number[]) => Array.from({ length: 10 }, (_, i) => at.includes(i));
/** Every gun shown, by its number. */
const shown = (a: boolean[], open = a) => a.flatMap((on, i) => (on ? [numberOf(i, open)] : []));

test("the four guns everybody has keep their numbers", () => {
  assert.deepEqual(shown(armed(0, 1, 2, 3)), [1, 2, 3, 4]);
  assert.deepEqual(shown(armed(0, 3)), [1, 4]);
  assert.equal(placeOf(4, armed(0, 3)), 3);
  assert.equal(placeOf(2, armed(0, 3)), 3, "an empty place hands its number on");
});

test("a duel's four guns are 1 to 4", () => {
  const a = DUEL.guns.map((g) => g !== null);
  assert.deepEqual(shown(a), [1, 2, 3, 4]);
  for (const n of [1, 2, 3, 4]) assert.equal(numberOf(placeOf(n, a), a), n);
  assert.equal(placeOf(9, a), 8, "and its own number still finds it");
});

test("the only gun there is answers to 1", () => {
  assert.deepEqual(shown(armed(8)), [1]);
  for (let n = 1; n <= 9; n++) assert.equal(placeOf(n, armed(8)), 8);
});

test("where guns can be bought every place keeps its number, and an empty one can be gone to", () => {
  const a = armed(0, 1, 2, 3, 6), open = armed(0, 1, 2, 3, 4, 5, 6, 7);
  assert.deepEqual(shown(a, open), [1, 2, 3, 4, 7]);
  assert.equal(placeOf(5, open), 4);
  assert.equal(placeOf(9, open), -1, "nobody buys an engine, and the hill is not ours yet");
});

test("the gun on the hill is 9 in a match, once there are men at it", () => {
  const open = armed(0, 1, 2, 3, 4, 5, 6, 7, 9);
  assert.equal(numberOf(9, open), 9);
  assert.equal(placeOf(9, open), 9);
  // The Ashwright may buy a trebuchet as well: then the hill's is the tenth, on the key 0.
  const all = armed(0, 1, 2, 3, 4, 5, 6, 7, 8, 9);
  assert.deepEqual([numberOf(8, all), numberOf(9, all), placeOf(9, all), placeOf(10, all)], [9, 10, 8, 9]);
});

test("a number past the last gun finds nothing", () => {
  assert.equal(placeOf(5, armed(0, 1)), -1);
  assert.equal(placeOf(0, armed(0, 1)), -1);
});
