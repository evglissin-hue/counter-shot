// The numbers of the guns: eleven places, five guns at the most, and they are 1 to 5 in the order they stand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { numberOf, placeOf } from "../src/march/rack";
import { DUEL, EVERY_SIEGE, GIANT_SLOT, GUNS_MOST, HILL_SLOT, NATIONS, NATION_NAMES, SLOTS_PER_CASTLE } from "@keepfall/content";

const armed = (...at: number[]) => Array.from({ length: SLOTS_PER_CASTLE }, (_, i) => at.includes(i));
/** Every gun shown, by its number. */
const shown = (a: boolean[], open = a) => a.flatMap((on, i) => (on ? [numberOf(i, open)] : []));

test("guns are numbered as they stand, with no gaps", () => {
  assert.deepEqual(shown(armed(0, 1, 2, 3)), [1, 2, 3, 4]);
  assert.deepEqual(shown(armed(0, 3)), [1, 2]);
  assert.equal(placeOf(2, armed(0, 3)), 3);
  assert.deepEqual(shown(armed(8)), [1], "the only gun there is answers to 1");
});

test("a number and a place find each other", () => {
  const a = DUEL.guns.map((g) => g !== null);
  assert.deepEqual(shown(a), [1, 2, 3, 4], "a duel's four guns are 1 to 4");
  for (const n of [1, 2, 3, 4]) assert.equal(numberOf(placeOf(n, a), a), n);
});

test("the hill keeps its number whether or not its gun is yours, and so does whoever comes after it", () => {
  const open = armed(0, 1, 2, 8, HILL_SLOT);
  assert.deepEqual(shown(armed(0, 1, 2, 8), open), [1, 2, 3, 4]);
  assert.equal(numberOf(HILL_SLOT, open), 5);
  assert.equal(placeOf(5, open), HILL_SLOT);
  const rock = armed(0, 2, 3, HILL_SLOT, GIANT_SLOT);
  assert.deepEqual(shown(armed(0, 2, 3, GIANT_SLOT), rock), [1, 2, 3, 5]);
});

test("a number past the last gun finds nothing", () => {
  assert.equal(placeOf(3, armed(0, 1)), -1);
  assert.equal(placeOf(0, armed(0, 1)), -1);
});

test("nobody has more than five guns to look after, in any battle", () => {
  for (const name of NATION_NAMES) {
    const n = NATIONS[name];
    // (The hill's gun is one of them, for as long as it is held, and so is a giant's shoulder where there are giants. The garrison's own are not.)
    const mine = n.guns.filter((g, i) => g !== null && !n.garrison.includes(i)).length + (n.giants.every ? 1 : 0);
    assert.ok(mine <= GUNS_MOST, `${name}: ${mine}`);
    assert.ok(n.places.every((p, i) => n.guns[i] !== null || p.length === 0), `${name} buys no more of them`);
  }
  for (const s of EVERY_SIEGE) for (const side of s.rules.guns) assert.ok(side.filter((g) => g !== null).length <= GUNS_MOST, s.id);
});
