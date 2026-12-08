import { test } from "node:test";
import assert from "node:assert/strict";
import { TIPS, tipsFor, tipAt, shuffled } from "../src/ui/tips";

test("at least 24 tips, each short, plain and ending with a full stop", () => {
  assert.ok(TIPS.length >= 24, `only ${TIPS.length} tips`);
  for (const t of TIPS) {
    assert.ok(t.text.length <= 110, `too long (${t.text.length}): ${t.text}`);
    assert.ok(!/[\u2013\u2014]/.test(t.text), `a dash: ${t.text}`);
    assert.ok(t.text.endsWith("."), `no full stop: ${t.text}`);
    assert.ok(!t.text.endsWith(".."), `an ellipsis: ${t.text}`);
  }
  assert.equal(new Set(TIPS.map((t) => t.text)).size, TIPS.length, "two tips are equal");
});

test("each place has its tips", () => {
  const menu = tipsFor("menu");
  const loading = tipsFor("loading");
  assert.ok(menu.length >= 12 && loading.length >= 12);
  assert.ok(loading.every((t) => t.where !== "menu"));
  assert.ok(menu.every((t) => t.where !== "loading"));
});

test("tipAt cycles both ways", () => {
  const l = ["a", "b", "c"];
  assert.equal(tipAt(l, 0), "a");
  assert.equal(tipAt(l, 4), "b");
  assert.equal(tipAt(l, -1), "c");
});

test("shuffled is a stable permutation of the list from its seed", () => {
  const l = Array.from({ length: 30 }, (_, i) => i);
  const a = shuffled(l, 1234);
  assert.deepEqual(shuffled(l, 1234), a);
  assert.deepEqual([...a].sort((x, y) => x - y), l);
  assert.notDeepEqual(a, l);
  assert.notDeepEqual(shuffled(l, 1235), a);
  assert.deepEqual(l, Array.from({ length: 30 }, (_, i) => i), "the list itself is left alone");
  assert.deepEqual(shuffled([], 7), []);
});
