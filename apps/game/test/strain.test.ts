// The strain before the eye (5.5): one line up to the notch, strands over it, and the rope that is left.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LINE } from "@keepfall/content";
import { NOTCH } from "../src/ropeHand";
import { strainOf } from "../src/ui/strain";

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
