import assert from "node:assert/strict";
import { test } from "node:test";
import { EVENT_STRIDE, EventKind, Joint, TORN_TEAM } from "@keepfall/sim";
import { BloodWatch, billText, countOf } from "../src/march/bloodWatch";

const bits = (...j: number[]) => j.reduce((s, k) => s | (1 << k), 0);
const frame = (tick: number, torn: Array<[number, number]>) => {
  const events = new Float32Array(Math.max(1, torn.length) * EVENT_STRIDE);
  torn.forEach(([id, b], k) => events.set([EventKind.Torn, id, b, 1, 0], k * EVENT_STRIDE));
  return { tick, events, eventCount: torn.length };
};

test("an arm is an arm, whether it went at the shoulder, the elbow or both", () => {
  assert.deepEqual(countOf(bits(Joint.ShoulderL, Joint.ElbowL)), { heads: 0, arms: 1, legs: 0, halves: 0 });
  assert.deepEqual(countOf(bits(Joint.Waist, Joint.Neck, Joint.ElbowL, Joint.ShoulderR, Joint.KneeR)), { heads: 1, arms: 2, legs: 1, halves: 1 });
});

test("the bill is read out in plain words", () => {
  assert.equal(billText(countOf(0)), "");
  assert.equal(billText({ heads: 1, arms: 0, legs: 0, halves: 0 }), "a head");
  assert.equal(billText({ heads: 3, arms: 9, legs: 1, halves: 0 }), "3 heads, 9 arms and a leg");
  assert.equal(billText({ heads: 0, arms: 0, legs: 2, halves: 2 }), "2 legs and 2 men in halves");
});

test("each man is counted once for each thing he lost, on his own side's bill", () => {
  const w = new BloodWatch();
  w.frame(frame(10, [[4, bits(Joint.ElbowL)], [9, bits(Joint.Neck) | TORN_TEAM]]), 1);
  w.frame(frame(12, [[4, bits(Joint.ShoulderL)], [4, bits(Joint.KneeL)]]), 1);
  assert.deepEqual(w.bill[0], { heads: 0, arms: 1, legs: 1, halves: 0 });
  assert.deepEqual(w.bill[1], { heads: 1, arms: 0, legs: 0, halves: 0 });
  assert.equal(w.limbs(0) + w.limbs(1), 3);
  assert.equal(billText(w.sum()), "a head, an arm and a leg");
  // The same battle over again starts from nothing.
  w.frame(frame(3, []), 1);
  assert.equal(w.limbs(0) + w.limbs(1), 0);
});

test("the sergeant speaks of ours with a longer face than of theirs, and of many at once", () => {
  const w = new BloodWatch();
  assert.equal(w.frame(frame(5, [[1, bits(Joint.Neck)]]), 1)[0].tone, "good");
  assert.equal(w.frame(frame(6, [[2, bits(Joint.HipL) | TORN_TEAM]]), 1)[0].tone, "bad");
  // A second blow to the same man is nothing new.
  assert.equal(w.frame(frame(7, [[1, bits(Joint.Waist)]]), 1).length, 0);
  const many = w.frame(frame(20, [[11, 4], [12, 4], [13, 4], [14, 4]]), 1);
  assert.ok(many.some((n) => n.key === "blood-many"));
});
