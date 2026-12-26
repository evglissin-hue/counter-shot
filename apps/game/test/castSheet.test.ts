// The founder's patterns (castSheet.ts): what is cast in the bronze of the gun one sits behind.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAST, CAST_H, CAST_LETTERS, CAST_W, GUN_NAMES, paintCast } from "../src/render/castSheet";

const sheet = paintCast();
const at = (x: number, y: number) => sheet[y * CAST_W + x];

test("the patterns lie side by side on the sheet, none over another's edge", () => {
  assert.equal(sheet.length, CAST_W * CAST_H);
  const boxes = [CAST.leaves, CAST.vine, { ...CAST.names, h: CAST.names.h * GUN_NAMES.length }];
  for (const b of boxes) assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= CAST_W && b.y + b.h <= CAST_H);
  for (const a of boxes) for (const b of boxes) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
});

test("every gun has a name of its own, in letters the founder has", () => {
  assert.equal(new Set(GUN_NAMES).size, GUN_NAMES.length);
  for (const n of GUN_NAMES) for (const c of n) assert.ok(CAST_LETTERS.includes(c), `${n}: ${c}`);
});

test("each name stands up from its ribbon, and clear of the ribbon's ends", () => {
  const N = CAST.names;
  GUN_NAMES.forEach((name, k) => {
    let high = 0, left = N.w, right = 0;
    for (let y = 0; y < N.h; y++) for (let x = 0; x < N.w; x++) {
      if (at(N.x + x, N.y + k * N.h + y) < 200) continue;
      high++;
      left = Math.min(left, x);
      right = Math.max(right, x);
    }
    assert.ok(high > name.length * 40, `${name}: ${high} pixels of lettering`);
    assert.ok(left > 40 && right < N.w - 40, `${name} runs from ${left} to ${right}`);
    assert.ok(Math.abs(left - (N.w - right)) < 16, `${name} stands in the middle`);
  });
});

test("the leaves and the vine go round a barrel without a seam", () => {
  for (const b of [CAST.leaves, CAST.vine]) {
    let worst = 0, inside = 0;
    for (let y = b.y; y < b.y + b.h; y++) {
      worst = Math.max(worst, Math.abs(at(b.x, y) - at(b.x + b.w - 1, y)));
      for (let x = b.x; x < b.x + b.w - 1; x++) inside = Math.max(inside, Math.abs(at(x, y) - at(x + 1, y)));
    }
    assert.ok(worst <= inside, `step at the seam ${worst}, inside ${inside}`);
    assert.ok(worst < 130);
  }
});
