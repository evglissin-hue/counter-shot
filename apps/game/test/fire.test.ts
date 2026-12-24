// Fire on the page (3.7): where flames stand, how a fire's heart is found, how
// timber chars and glows, and what the sergeant says about it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLayout, GAME_LAYOUT, tinder } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, FIRE_STRIDE, ProjectileKind, type FrameData } from "@keepfall/sim";
import { ANCHOR, anchorsOf, charOf, fireSize, HeatMap, hearths, HEARTH, MOST_ON_ONE, taller } from "../src/render/fireLogic";
import { TRAIL_BALL, TRAIL_SHELL, trailKind } from "../src/render/trailLogic";
import { WearModel, WEAR_STRIDE } from "../src/render/wearLogic";
import { FireWatch, partOf } from "../src/march/fireWatch";

const layout = buildLayout(1, GAME_LAYOUT);
const S = layout.stones;

test("flames stand on a piece's own faces, the same places every time, more of them on a bigger piece", () => {
  for (const s of S.filter((x) => tinder(x) !== null).slice(0, 400)) {
    const a = anchorsOf(s.id, s.hx, s.hy, s.hz), h = [s.hx, s.hy, s.hz];
    assert.deepEqual(a, anchorsOf(s.id, s.hx, s.hy, s.hz));
    const n = a.length / ANCHOR;
    assert.ok(n >= 1 && n <= MOST_ON_ONE);
    for (let k = 0; k < n; k++) {
      const o = k * ANCHOR, face = [a[o + 3], a[o + 4], a[o + 5]].findIndex((v) => v !== 0);
      assert.ok(Math.abs(Math.abs(a[o + face]) - h[face]) < 1e-5, "on a face");
      for (let d = 0; d < 3; d++) assert.ok(Math.abs(a[o + d]) <= h[d] + 1e-6, "and not off its edge");
      assert.ok(a[o + 6] > 0.2 && a[o + 6] < 2.2);
    }
  }
  assert.ok(anchorsOf(5, 1.4, 0.1, 1.2).length > anchorsOf(5, 0.1, 0.4, 0.1).length);
});

const fires = (list: Array<[number, number, number, number, number, number]>) => ({ fires: Float32Array.from(list.flat()), n: list.length });

test("a fire's hearts are where the most of it burns, hottest first, and flames stand taller there", () => {
  const f = fires([
    [1, 0.4, 8, 0.4, 1, 1], [2, 0.8, 9, 0.9, 1, 1], [3, 1.2, 7, 0.2, 0.5, 0.4],
    [4, 40, 2, -90, 0.3, 1],
  ]);
  const h = hearths(f.fires, f.n);
  assert.equal(h.length, 2);
  assert.ok(Math.abs(h[0].heat - 2.5) < 1e-5 && h[0].top === 9 && h[0].n === 3);
  assert.ok(h[0].x > 0.4 && h[0].x < 1 && h[0].y > 7.9 && h[0].y < 8.6);
  assert.ok(Math.abs(h[1].x - 40) < 1e-3);
  const m = new HeatMap();
  m.set(h);
  assert.ok(m.at(0.5, 0.5) >= 2.5 && m.at(0.5 + HEARTH, 0.5) > 0.9 && m.at(20, 20) === 0);
  assert.ok(taller(0) === 1 && taller(20) > taller(3) && taller(1000) < 2.4);
  assert.ok(Math.abs(fireSize(f.fires, f.n) - 2.8) < 1e-5);
  assert.deepEqual([charOf(1), charOf(0)], [0, 1]);
});

test("burning timber goes black and stays black, glows while it burns, and is new timber once it is put back", () => {
  const w = new WearModel(S);
  const id = S.find((s) => s.part === "gate")!.id, o = id * WEAR_STRIDE;
  w.setBurn(id, 0.4, 0.9);
  assert.ok(Math.abs(w.wear[o + 1] - 1.4) < 1e-5 && Math.abs(w.wear[o + 2] - 1.9) < 1e-5);
  w.setBurn(id, 0.2, 0.3);
  assert.ok(Math.abs(w.wear[o + 1] - 1.4) < 1e-5, "char does not heal");
  assert.ok(Math.abs(w.glowOf(id) - 0.3) < 1e-5);
  w.setBurn(id, 0, 0);
  assert.deepEqual([w.glowOf(id), w.wear[o + 2]], [0, 0], "out");
  assert.ok(w.wear[o + 1] > 1);
  w.laid(id);
  assert.deepEqual([w.wear[o + 1], w.wear[o + 2]], [0, 0]);
  // The wall by a fire is sooted, and never takes on the look of char.
  const s = S.find((x) => x.part === "wall" && x.castle === 0)!;
  for (let k = 0; k < 200; k++) w.scorch(s.x, s.y, s.z, 1.9, 0.1);
  assert.ok(w.wear[s.id * WEAR_STRIDE + 1] > 0.8 && w.wear[s.id * WEAR_STRIDE + 1] <= 1);
});

test("hot shot leaves a ball's streak and a fire shell a shell's thread", () => {
  assert.deepEqual([trailKind(ProjectileKind.Hot), trailKind(ProjectileKind.Fire), trailKind(ProjectileKind.Grape)], [TRAIL_BALL, TRAIL_SHELL, -1]);
});

// ---- the sergeant on fire -----------------------------------------------------------------

const frame = (tick: number, events: Array<[number, number]>, burning: number[] = []) => {
  const ev = new Float32Array(events.length * EVENT_STRIDE);
  events.forEach(([kind, id], i) => ev.set([kind, id, S[id].x, S[id].y, S[id].z], i * EVENT_STRIDE));
  const f = new Float32Array(burning.length * FIRE_STRIDE);
  burning.forEach((id, i) => f.set([id, S[id].x, S[id].y, S[id].z, 1, 1], i * FIRE_STRIDE));
  return { tick, events: ev, eventCount: events.length, fires: f, fireCount: burning.length } as unknown as FrameData;
};
const piece = (castle: number, part: string) => S.filter((s) => s.castle === castle && s.part === part && s.plot === undefined).map((s) => s.id);
const shed = (castle: number, kind: number) => S.filter((s) => s.castle === castle && s.building === kind && tinder(s) !== null).map((s) => s.id);

test("he says what has caught, once and not once a timber, ours before theirs", () => {
  const w = new FireWatch(layout);
  const gate = piece(1, "gate"), theirs = shed(0, 0);
  const first = w.frame(frame(60, [[EventKind.Lit, theirs[0]], [EventKind.Lit, gate[0]]], [theirs[0], gate[0]]), 1, true);
  assert.equal(first.length, 1);
  assert.match(first[0].text, /^The gate is alight! Masons, buckets!$/);
  assert.equal(first[0].prio, 3);
  assert.deepEqual(w.burning, [1, 1]);
  assert.deepEqual(w.frame(frame(120, [[EventKind.Lit, gate[1]]], gate), 1, true), [], "the other leaf is the same fire");
  assert.match(w.frame(frame(60 * 60, [[EventKind.Lit, gate[0]]], gate), 1, false)[0].text, /^The gate is alight!$/, "half a minute on it is news again, and there is nobody to send");
  // Their castle seen from the other side is ours.
  assert.match(new FireWatch(layout).frame(frame(60, [[EventKind.Lit, theirs[0]]], [theirs[0]]), 0, true)[0].text, /^The barracks is on fire/);
});

test("he says when it is out, and who put it out; a stick or two is not worth a word", () => {
  const roof = shed(1, 0).slice(0, 6);
  const put = new FireWatch(layout);
  put.frame(frame(60, roof.map((id) => [EventKind.Lit, id]), roof), 1, true);
  assert.match(put.frame(frame(600, roof.map((id) => [EventKind.Doused, id])), 1, true)[0].text, /^That is the fire out/);
  const burnt = new FireWatch(layout);
  burnt.frame(frame(60, roof.map((id) => [EventKind.Lit, id]), roof), 1, true);
  assert.match(burnt.frame(frame(6000, roof.map((id) => [EventKind.Ash, id])), 1, true)[0].text, /^It has burnt itself out/);
  assert.deepEqual(burnt.ash, [0, 6]);
  const small = new FireWatch(layout);
  small.frame(frame(60, [[EventKind.Lit, roof[0]]], [roof[0]]), 1, true);
  assert.deepEqual(small.frame(frame(600, [[EventKind.Doused, roof[0]]]), 1, true), []);
});

test("every kind of timber has a name to be called by, and no line of his runs on", () => {
  const seen = new Set<string>();
  for (const s of S) {
    if (tinder(s) === null || s.castle > 1) continue;
    const p = partOf(s);
    assert.ok(p.what.length > 2);
    if (seen.has(p.what)) continue;
    seen.add(p.what);
    for (const me of [0, 1] as const) for (const masons of [true, false]) {
      const [n] = new FireWatch(layout).frame(frame(60, [[EventKind.Lit, s.id]], [s.id]), me, masons);
      assert.ok(n.text.length <= 110 && /[.!]$/.test(n.text) && !/[\u2013\u2014]/.test(n.text), n.text);
      assert.equal(n.tone, s.castle === me ? "bad" : "good");
    }
  }
  assert.ok(seen.size >= 8, [...seen].join(", "));
});
