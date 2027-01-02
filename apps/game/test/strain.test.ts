// The strain before the eye (5.5): one line up to the notch, strands over it, and the rope that is left.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LINE } from "@keepfall/content";
import { NOTCH } from "../src/ropeHand";
import { cracksOf, strainOf } from "../src/ui/strain";

test("the notch is where the strands begin to part", () => {
  assert.equal(NOTCH, LINE.safe / LINE.snap);
  assert.ok(NOTCH > 0.55 && NOTCH < 0.85, `there is room to stay under it and room to go over: ${NOTCH.toFixed(2)}`);
});

test("under the notch it is one line, over it the line stands still and the strands go on", () => {
  assert.deepEqual(strainOf(0.3, 0), { line: 0.3, strands: 0, left: 1, over: false });
  const o = strainOf((1 + NOTCH) / 2, 0.25);
  assert.equal(o.line, NOTCH);
  assert.ok(Math.abs(o.strands - 0.5) < 1e-9);
  assert.equal(o.left, 0.75);
  assert.equal(o.over, true);
  assert.deepEqual(strainOf(1.4, 2), { line: NOTCH, strands: 1, left: 0, over: true });
  assert.deepEqual(strainOf(NaN, NaN), { line: 0, strands: 0, left: 1, over: false });
});

test("the cracks open one after the other as the thing comes loose, and are all open when it gives", () => {
  assert.ok(cracksOf(0).every((u) => u === 0));
  assert.ok(cracksOf(1).every((u) => u === 1));
  let was = cracksOf(0);
  for (let l = 0.05; l <= 1; l += 0.05) {
    const now = cracksOf(l);
    assert.ok(now.every((u, i) => u >= was[i]), "none of them closes");
    assert.ok(now.reduce((a, b) => a + b) > was.reduce((a, b) => a + b) + 0.05, `at ${l.toFixed(2)} there is more to see than before`);
    was = now;
  }
  assert.deepEqual(cracksOf(NaN), cracksOf(0));
});
