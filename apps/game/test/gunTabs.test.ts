import { test } from "node:test";
import assert from "node:assert/strict";
import { tabState, type TabInput } from "../src/ui/gunTabs";
import { splitPowderText } from "../src/powder";

const base: TabInput = { empty: false, out: false, reloadLeft: 0, reloadTotal: 240, dry: false, crew: 2 };
const s = (o: Partial<TabInput>) => tabState({ ...base, ...o });

test("each state reads as itself", () => {
  assert.deepEqual(s({}), { cls: "loaded", fill: 1, label: "loaded" });
  assert.deepEqual(s({ reloadLeft: 60 }), { cls: "loading", fill: 0.75, label: "reloading, 1 s" });
  assert.equal(s({ reloadLeft: 230 }).label, "reloading, 4 s");
  assert.deepEqual(s({ dry: true }), { cls: "dry", fill: 1, label: "loaded, waiting for powder" });
  assert.deepEqual(s({ crew: 0 }), { cls: "nocrew", fill: 1, label: "no crew, fires only by your own hand" });
  assert.deepEqual(s({ out: true }), { cls: "out", fill: 0, label: "knocked out" });
  assert.equal(s({ empty: true }).cls, "emptyslot");
  assert.equal(s({ empty: true }).fill, 0);
});

test("a gun that is out fills as its crew brings it back; where that hangs on gold or masons it says only that it is out", () => {
  assert.deepEqual(s({ out: true, backIn: 45 * 60, backOf: 60 * 60 }), { cls: "out", fill: 0.25, label: "knocked out, back in 45 s" });
  assert.deepEqual(s({ out: true, backIn: 1, backOf: 60 * 60 }).label, "knocked out, back in 1 s");
  assert.deepEqual(s({ out: true, backIn: 0, backOf: 60 * 60 }), { cls: "out", fill: 0, label: "knocked out" });
  // (A wall that falls again starts the wait anew: never more than the whole of it, never less than nothing.)
  assert.equal(s({ out: true, backIn: 90 * 60, backOf: 60 * 60 }).fill, 0);
});

test("one man or no household is not a missing crew", () => {
  assert.equal(s({ crew: 1 }).cls, "loaded");
  assert.equal(s({ crew: null }).cls, "loaded");
});

test("priority: empty, then out, then no crew, then dry, then loading, then loaded", () => {
  const all = { empty: true, out: true, crew: 0, dry: true, reloadLeft: 100 };
  assert.equal(s(all).cls, "emptyslot");
  assert.equal(s({ ...all, empty: false }).cls, "out");
  assert.equal(s({ ...all, empty: false, out: false }).cls, "nocrew");
  assert.equal(s({ ...all, empty: false, out: false, crew: 2, reloadLeft: 0 }).cls, "dry");
  assert.equal(s({ ...all, empty: false, out: false, crew: 2, dry: false }).cls, "loading");
  assert.equal(s({ ...all, empty: false, out: false, crew: 2, dry: false, reloadLeft: 0 }).cls, "loaded");
});

test("a gun with no crew still shows its reload", () => {
  assert.equal(s({ crew: 0, reloadLeft: 120 }).fill, 0.5);
});

test("the powder line splits into its stock and its rate", () => {
  assert.deepEqual(splitPowderText("43 +0.4/s"), { head: "43", rate: "+0.4/s" });
  assert.deepEqual(splitPowderText("Cellar 24/30 +0.4/s"), { head: "Cellar 24/30", rate: "+0.4/s" });
  assert.deepEqual(splitPowderText("Magazine full"), { head: "Magazine full", rate: "" });
});

test("a harpoon says what its rope is doing, before anything else but that it is out", () => {
  assert.deepEqual(s({ rope: "Rope out", reloadLeft: 600, reloadTotal: 600 }), { cls: "loading", fill: 0, label: "its rope is out" });
  assert.deepEqual(s({ rope: "Winding in", reloadLeft: 450, reloadTotal: 600, crew: 0 }), { cls: "loading", fill: 0.25, label: "winding its rope in" });
  assert.equal(s({ rope: "Rope out", out: true }).cls, "out");
  assert.equal(s({ rope: null }).label, "loaded");
});
