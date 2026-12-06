import { test } from "node:test";
import assert from "node:assert/strict";
import { placeTip, splitKeys } from "../src/ui/tooltip";

test("splitKeys cuts a trailing key off a title", () => {
  assert.deepEqual(splitKeys("Build (B)"), { text: "Build", keys: ["B"] });
  assert.deepEqual(splitKeys("Close (J, Esc)"), { text: "Close", keys: ["J", "Esc"] });
  assert.deepEqual(splitKeys("Masons repair the bell, the crane and the signal mast (Alt+5)"), { text: "Masons repair the bell, the crane and the signal mast", keys: ["Alt+5"] });
  assert.deepEqual(splitKeys("Orders for all your waves (Ctrl+1, 2, 3)"), { text: "Orders for all your waves", keys: ["Ctrl+1", "2", "3"] });
  assert.deepEqual(splitKeys("Fuse (])"), { text: "Fuse", keys: ["]"] });
});

test("splitKeys leaves other titles alone", () => {
  assert.deepEqual(splitKeys("Gold a second"), { text: "Gold a second", keys: [] });
  assert.deepEqual(splitKeys("A tower (the tall one) holds the bell"), { text: "A tower (the tall one) holds the bell", keys: [] });
  assert.deepEqual(splitKeys("Powder is kept (and lost when it blows)"), { text: "Powder is kept (and lost when it blows)", keys: [] });
  assert.deepEqual(splitKeys("Holds 100% (weakest course)"), { text: "Holds 100% (weakest course)", keys: [] });
  assert.deepEqual(splitKeys("(B)"), { text: "(B)", keys: [] });
});

test("placeTip puts the tip above, centred, and inside the viewport", () => {
  const view = { w: 1000, h: 700 };
  const p = placeTip({ w: 200, h: 40 }, { left: 400, top: 300, width: 100, height: 20 }, view);
  assert.deepEqual(p, { left: 350, top: 252, below: false });
  const edge = placeTip({ w: 200, h: 40 }, { left: 0, top: 300, width: 20, height: 20 }, view);
  assert.equal(edge.left, 8);
  const right = placeTip({ w: 200, h: 40 }, { left: 980, top: 300, width: 20, height: 20 }, view);
  assert.equal(right.left, 1000 - 8 - 200);
});

test("placeTip goes below when there is no room above, and never leaves the viewport", () => {
  const view = { w: 1000, h: 700 };
  const p = placeTip({ w: 200, h: 40 }, { left: 400, top: 20, width: 100, height: 20 }, view);
  assert.equal(p.below, true);
  assert.equal(p.top, 48);
  const low = placeTip({ w: 200, h: 40 }, { left: 400, top: 690, width: 100, height: 20 }, view);
  assert.ok(low.top >= 8 && low.top + 40 <= 700 - 8);
  const huge = placeTip({ w: 2000, h: 40 }, { left: 400, top: 300, width: 100, height: 20 }, view);
  assert.equal(huge.left, 8);
});
