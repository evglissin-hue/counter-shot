import { test } from "node:test";
import assert from "node:assert/strict";
import { FORT_NAMES, NATION_NAMES, NATIONS } from "@keepfall/content";
import { fortCut } from "../src/march/castleCuts";
import { asNation, loadShields, nextNation, otherNation, pairUp, saveShields, SHIELDS_KEY } from "../src/march/shields";

const store = (raw: string | null = null) => {
  let v = raw;
  return { getItem: (k: string) => (k === SHIELDS_KEY ? v : null), setItem: (_k: string, x: string) => void (v = x) };
};

test("the shields are what they were last time; at first the shooters stand against the army", () => {
  const first = { mine: "ashwright", theirs: "graniteborn", friend: null };
  for (const s of [null, store(), store("not json"), store("null"), store('{"mine":"the moon","friend":7}')]) assert.deepEqual(loadShields(s), first);
  const s = store();
  saveShields(s, { mine: "graniteborn", theirs: "graniteborn", friend: "ashwright" });
  assert.deepEqual(loadShields(s), { mine: "graniteborn", theirs: "graniteborn", friend: "ashwright" });
  // Any two of them, the same one twice among them.
  for (const mine of NATION_NAMES) for (const theirs of NATION_NAMES) {
    saveShields(s, { mine, theirs, friend: null });
    assert.deepEqual(loadShields(s), { mine, theirs, friend: null });
  }
});

test("a card is turned from nation to nation and round again", () => {
  let n = NATION_NAMES[0];
  const seen = NATION_NAMES.map(() => (n = nextNation(n)));
  assert.deepEqual([...seen].sort(), [...NATION_NAMES].sort());
  assert.equal(n, NATION_NAMES[0]);
  assert.deepEqual([asNation("ashwright"), asNation("Ashwright"), asNation(undefined)], ["ashwright", null, null]);
});

test("two friends: each has what he chose, and whoever said nothing has the other one", () => {
  assert.deepEqual(pairUp("graniteborn", "graniteborn"), ["graniteborn", "graniteborn"]);
  assert.deepEqual(pairUp("ashwright", "graniteborn"), ["ashwright", "graniteborn"]);
  assert.deepEqual(pairUp(undefined, "graniteborn"), ["ashwright", "graniteborn"]);
  assert.deepEqual(pairUp("ashwright", null), ["ashwright", "graniteborn"]);
  assert.deepEqual(pairUp(undefined, undefined), ["graniteborn", "ashwright"]);
  assert.deepEqual(pairUp("rope", "rope"), ["rope", "rope"]);
  assert.deepEqual(pairUp("rope", undefined), ["rope", "ashwright"]);
  for (const n of NATION_NAMES) {
    assert.notEqual(otherNation(n), n);
    for (const [g, h] of [pairUp(n, undefined), pairUp(undefined, n)]) assert.notEqual(g, h, `${g} against ${h}`);
  }
  // What the host has settled the guest's page reads the same way.
  for (const g of [...NATION_NAMES, undefined]) for (const h of NATION_NAMES) assert.deepEqual(pairUp(...pairUp(g, h)), pairUp(g, h));
});

test("every castle has its small picture, and every nation words that fit a card", () => {
  const cuts = new Set(FORT_NAMES.map((f) => fortCut(f)));
  assert.equal(cuts.size, FORT_NAMES.length);
  for (const v of cuts) assert.ok(v.includes('class="f"') && !/NaN|undefined/.test(v));
  for (const n of NATION_NAMES) assert.ok(NATIONS[n].title.length <= 18 && NATIONS[n].kind.length <= 13 && NATIONS[n].blurb.length <= 88, `${n}: ${NATIONS[n].blurb.length}`);
});
