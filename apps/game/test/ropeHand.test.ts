// The harpoon in the hand (5.5): one button fires it and winds it, and the match hears only of changes.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LINE, WEAPONS } from "@keepfall/content";
import { LINE_STRIDE, LineOn, LineState } from "@keepfall/sim";
import { brings, hasHold, LEAN, NOTCH, readyIn, RopeEye, RopeHand, ropeOf, wayTo, type HandIn, type Haul, type Rope } from "../src/ropeHand";

const rope = (o: Partial<Rope> = {}): Rope => ({ state: LineState.Fast, on: LineOn.Stone, x: 0, y: 5, z: 0, strain: 0, loose: 0, gone: 0, winds: false, ...o });
const EMP = 8;
/** A hand and everything it has told the match. */
function hand() {
  const h = new RopeHand(), told: Haul[] = [];
  let fired = 0;
  const step = (i: Partial<HandIn>) => {
    const o = h.step({ emp: EMP, pressed: false, held: false, rope: null, loaded: true, ...i });
    told.push(...o.haul);
    if (o.fire) fired++;
    return o;
  };
  return { h, told, step, get fired() { return fired; } };
}

test("whoever fires and never lets go winds as soon as the dart has hold", () => {
  const t = hand();
  assert.equal(t.step({ pressed: true, held: true }).fire, true);
  // The dart is laid and gone: the page knows of no rope yet, and the gun is not loaded.
  assert.equal(t.step({ held: true, loaded: false }).fire, false);
  for (let k = 0; k < 90; k++) t.step({ held: true, loaded: false, rope: rope({ state: LineState.Out }) });
  assert.deepEqual(t.told, [], "in the air there is nothing to wind");
  for (let k = 0; k < 60; k++) t.step({ held: true, loaded: false, rope: rope() });
  assert.deepEqual(t.told, [{ emp: EMP, on: true }], "told once, not every frame");
  assert.equal(t.fired, 1);
});

test("let go, and they let it breathe; take hold again, and they wind", () => {
  const t = hand();
  t.step({ held: true, rope: rope() });
  t.step({ held: false, rope: rope({ strain: 0.8 }) });
  t.step({ held: false, rope: rope({ strain: 0.6 }) });
  t.step({ pressed: true, held: true, rope: rope({ strain: 0.5 }) });
  assert.deepEqual(t.told, [{ emp: EMP, on: true }, { emp: EMP, on: false }, { emp: EMP, on: true }]);
  assert.equal(t.fired, 0, "a press at a fast rope is no shot");
});

test("he leaves the gun, opens a page, goes to another window: they stop, and hear it once", () => {
  for (const leave of ["gun", "page", "window"] as const) {
    const t = hand();
    t.step({ held: true, rope: rope() });
    if (leave === "gun") t.step({ emp: 0, held: true, rope: null });
    else if (leave === "page") t.step({ emp: -1, held: true, rope: rope() });
    else t.told.push(...t.h.leave());
    assert.deepEqual(t.told.at(-1), { emp: EMP, on: false }, leave);
    assert.deepEqual(t.h.leave(), [], "there is nothing more to say");
    assert.equal(t.told.length, 2);
  }
});

test("from one harpoon to another with the button down: the one stops, the other winds", () => {
  const t = hand();
  t.step({ held: true, rope: rope() });
  t.step({ emp: 19, held: true, rope: rope() });
  assert.deepEqual(t.told, [{ emp: EMP, on: true }, { emp: EMP, on: false }, { emp: 19, on: true }]);
});

test("the rope parts, or what it held comes away: he has let go, and holding on fires nothing", () => {
  for (const state of [LineState.Back, LineState.Drag]) {
    const t = hand();
    t.step({ held: true, rope: rope({ strain: 0.9 }) });
    t.step({ held: true, rope: rope({ state }) });
    assert.deepEqual(t.told.at(-1), { emp: EMP, on: false });
    for (let k = 0; k < 200; k++) t.step({ held: true, loaded: false, rope: rope({ state }) });
    // Home, and the next dart laid, with the button down all the while.
    for (let k = 0; k < 10; k++) t.step({ held: true, loaded: true });
    assert.equal(t.fired, 0, "a shot wants a press");
    assert.equal(t.told.length, 2);
    t.step({ pressed: true, held: true });
    assert.equal(t.fired, 1);
  }
});

test("a press that can do nothing says why", () => {
  const t = hand(), why = (o: Partial<HandIn>) => t.step({ pressed: true, held: true, loaded: false, ...o }).wait;
  assert.equal(why({ rope: rope({ state: LineState.Out }) }), "flies");
  assert.equal(why({ rope: rope({ state: LineState.Back }) }), "winds");
  assert.equal(why({ rope: rope({ state: LineState.Drag }) }), "brings");
  assert.equal(why({ rope: rope({ on: LineOn.Turf }) }), "turf");
  assert.equal(why({}), "lays");
  assert.equal(why({ emp: -1 }), null, "nor is there anything to say to somebody who is not there");
  assert.deepEqual(t.told, [], "and nothing of it is the match's business");
});

test("the turf gives the dart back by itself: nobody winds at it", () => {
  const t = hand();
  for (let k = 0; k < 30; k++) t.step({ held: true, loaded: false, rope: rope({ on: LineOn.Turf }) });
  assert.deepEqual(t.told, []);
  assert.equal(hasHold(rope({ on: LineOn.Turf })), false);
  assert.equal(hasHold(rope({ on: LineOn.Giant })), true);
  assert.equal(brings(rope({ state: LineState.Drag, on: LineOn.Man })), true);
});

test("a rope is read from its own row", () => {
  const rows = new Float32Array(2 * LINE_STRIDE);
  rows.set([19, LineState.Out, 0, 1, 2, 3], 0);
  rows.set([EMP, LineState.Fast, LineOn.Gun, 4, 5, 6, 0, 0, 1, 0.5, 0.25, 0.125, 90, 1], LINE_STRIDE);
  assert.deepEqual(ropeOf(rows, 2, EMP), { state: LineState.Fast, on: LineOn.Gun, x: 4, y: 5, z: 6, strain: 0.5, loose: 0.25, gone: 0.125, winds: true });
  assert.equal(ropeOf(rows, 1, EMP), null, "it lies on its drum");
});

test("the line under it fills once: over the rope's way home, and then the laying of the next dart", () => {
  const all = WEAPONS.harpoon.reload, fill = (r: ReturnType<typeof readyIn>) => 1 - r.left / r.of;
  const out = readyIn(rope(), 95, 40, all);
  assert.equal(out.word, "Rope out");
  assert.equal(fill(out), 0, "nobody knows how long it will be");
  let was = 0;
  for (let far = 95; far > 1; far -= LINE.back / 60) {
    const r = readyIn(rope({ state: LineState.Back }), far, 0, all);
    assert.equal(r.word, "Winding in");
    assert.ok(fill(r) >= was && r.left > all, `${far.toFixed(0)} m`);
    was = fill(r);
  }
  for (let left: number = all; left >= 0; left--) {
    const r = readyIn(null, 0, left, all);
    assert.ok(fill(r) >= was - 1e-9, `${left} ticks left`);
    was = fill(r);
  }
  assert.equal(was, 1);
  // A rope that has parted is spliced first, and the line knows.
  const spliced = readyIn(null, 0, Math.round(all * LINE.spliced), all, true);
  assert.ok(Math.abs(fill(spliced) - fill(readyIn(rope({ state: LineState.Back }), 0.1, 0, all, true))) < 0.01);
});

const DT = 1 / 60;
test("the view leans in over half a second, goes to the dart and back to the gun, and never jumps", () => {
  const eye = new RopeEye(), lay = { yaw: 0.1, pitch: 0.05 }, dart = { yaw: 0.02, pitch: -0.01 };
  let was = { ...lay }, most = 0;
  const go = (n: number, to: typeof dart | null, strain = 0) => {
    for (let k = 0; k < n; k++) {
      eye.step(DT, to, lay, strain);
      const v = eye.view(lay, 40, true), step = Math.hypot(v.yaw - was.yaw, v.pitch - was.pitch);
      most = Math.max(most, step);
      was = v;
    }
    return was;
  };
  go(10, null);
  assert.equal(eye.zoom, 1);
  go(Math.round(LEAN.in * 60) + 1, dart);
  assert.ok(Math.abs(eye.zoom - 0.75) < 1e-9, `a quarter closer: ${eye.zoom}`);
  const there = go(60, dart);
  assert.ok(Math.hypot(there.yaw - dart.yaw, there.pitch - dart.pitch) < 0.002, "and it looks at the dart");
  const back = go(60, null);
  assert.ok(Math.hypot(back.yaw - lay.yaw, back.pitch - lay.pitch) < 1e-9 && eye.zoom === 1, "and then along the gun again, to a hair");
  assert.ok(most < 0.012, `never more than ${most.toFixed(4)} rad in a frame`);
});

test("he may look about while they wind; when his hand rests the dart has his eye again", () => {
  const eye = new RopeEye(), lay = { yaw: 0, pitch: 0 }, dart = { yaw: 0.1, pitch: 0 };
  for (let k = 0; k < 120; k++) eye.step(DT, dart, lay, 0.3);
  for (let k = 0; k < 30; k++) {
    eye.turn(0.01, 0);
    eye.step(DT, dart, lay, 0.3);
  }
  assert.ok(Math.abs(eye.view(lay, 40, true).yaw - 0.4) < 0.01, "all of it is his");
  for (let k = 0; k < 50; k++) eye.step(DT, dart, lay, 0.3);
  assert.ok(Math.abs(eye.view(lay, 40, true).yaw - 0.4) < 0.01, "it stays for a moment");
  for (let k = 0; k < 420; k++) eye.step(DT, dart, lay, 0.3);
  assert.ok(Math.abs(eye.view(lay, 40, true).yaw - 0.1) < 0.02);
});

test("the strain shakes the picture a little, more past the notch, and not for somebody who would rather it did not", () => {
  const shake = (strain: number, still = false) => {
    const eye = new RopeEye(), lay = { yaw: 0, pitch: 0 };
    let most = 0;
    for (let k = 0; k < 400; k++) {
      eye.step(DT, lay, lay, strain);
      if (k > 200) most = Math.max(most, Math.abs(eye.view(lay, 30, still).pitch));
    }
    // (In pixels of a picture 720 high.)
    return (most / ((30 * Math.PI) / 180)) * 720;
  };
  assert.equal(shake(0.1), 0);
  assert.ok(shake(NOTCH) > 0.5 && shake(NOTCH) < 2, `${shake(NOTCH).toFixed(2)} px at the notch`);
  assert.ok(shake(0.98) > shake(NOTCH) * 2 && shake(0.98) < 7, `${shake(0.98).toFixed(2)} px at the end of it`);
  assert.equal(shake(0.98, true), 0);
});

test("something gives: the view kicks back once, and is where it was before a blink is over", () => {
  const eye = new RopeEye(), lay = { yaw: 0, pitch: 0 };
  for (let k = 0; k < 60; k++) eye.step(DT, lay, lay, 0);
  eye.kick();
  let top = 0, over = 0;
  for (let k = 1; k <= 30; k++) {
    eye.step(DT, lay, lay, 0);
    const b = eye.view(lay, 30).back;
    top = Math.max(top, b);
    if (b < 0.05 && !over) over = k / 60;
  }
  assert.ok(top > 0.15, `${top.toFixed(2)} m`);
  assert.ok(over > 0.05 && over <= 0.17, `${over.toFixed(2)} s`);
  assert.equal(eye.view(lay, 30).back, 0);
});

test("the way from an eye to a place is the sim's own way of counting", () => {
  assert.deepEqual(wayTo(0, 0, 0, 0, 0, 10), { yaw: 0, pitch: 0 });
  assert.ok(wayTo(0, 0, 0, 5, 0, 5).yaw > 0, "towards +x is a positive yaw");
  assert.ok(wayTo(0, 0, 0, 0, 3, 5).pitch > 0);
});
