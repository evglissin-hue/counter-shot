// The two castles that are not brick, as they are drawn: what a great stone
// and a log are cut from, and that what hangs, grows and is wedged on them
// sits on a wall of its own castle.

import { test } from "node:test";
import assert from "node:assert/strict";
import { CASTLE_SHAPE, layoutFor, stoneBounds, wedgeOf, type Stone } from "@keepfall/content";
import { dressCastles } from "../src/render/dressing";
import { furnish } from "../src/render/furnishings";
import { boulderShape, logShape, type Shape } from "../src/render/greatShapes";
import { boulderSize, isLog, logPaint } from "../src/render/greatStones";
import { pinnings, rails } from "../src/render/greatRiders";
import { placeHangings } from "../src/render/hangingPlaces";
import { growIvy } from "../src/render/ivyGrowth";
import type { Rider } from "../src/render/riders";
import { castleTrims } from "../src/render/trims";
import { WearModel, WEAR_STRIDE } from "../src/render/wearLogic";

const S = CASTLE_SHAPE, cairn = layoutFor(["cairn", "cairn"]), hold = layoutFor(["hold", "hold"]);

/** Every edge of a closed body is shared by two faces, one running each way. */
const closed = (s: Shape, at: (i: number) => string) => {
  const edges = new Map<string, number>();
  for (let t = 0; t < s.idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = at(s.idx[t + k]), b = at(s.idx[t + ((k + 1) % 3)]);
    if (a === b) continue;
    edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
  }
  for (const [e, n] of edges) {
    const [a, b] = e.split(">");
    assert.equal(edges.get(`${b}>${a}`), n, `the edge ${e}`);
  }
};
/** Where a rider sits in the world. */
const placed = (L: typeof cairn, r: Rider): [number, number, number] => {
  const s = L.stones[r.stone], [x, y, z, w] = s.q, tx = 2 * (y * r.z - z * r.y), ty = 2 * (z * r.x - x * r.z), tz = 2 * (x * r.y - y * r.x);
  return [s.x + r.x + w * tx + (y * tz - z * ty), s.y + r.y + w * ty + (z * tx - x * tz), s.z + r.z + w * tz + (x * ty - y * tx)];
};
const onItsStone = (L: typeof cairn, r: Rider, slack: number) => {
  const s = L.stones[r.stone], b = stoneBounds(s, wedgeOf(L, s)), p = placed(L, r);
  return p[0] > b[0] - slack && p[0] < b[3] + slack && p[1] > b[1] - slack && p[1] < b[4] + slack && p[2] > b[2] - slack && p[2] < b[5] + slack;
};

test("a great stone and a log are closed bodies of few faces", () => {
  const b = boulderShape(), l = logShape(8);
  assert.equal(b.idx.length / 3, 56);
  assert.ok(l.idx.length / 3 <= 44);
  // (A stone's corners come in threes, one to a face, and its edges and corners are filled between them.)
  closed(b, (i) => `${b.pos.slice(i * 3, i * 3 + 3).join()}|${b.nor.slice(i * 3, i * 3 + 3).map(Math.abs).join()}`);
  closed(l, (i) => [0, 1, 2].map((k) => Math.round(l.pos[i * 3 + k] * 1000)).join());
});

test("every great stone and every log is drawn as large as it is", () => {
  for (const s of cairn.stones) {
    if (s.look !== "boulder") continue;
    const [x, y, z, w] = boulderSize(cairn, s);
    assert.ok([x, y, z, w].every(Number.isFinite) && y > 0 && z > 0);
    if (s.shape === "wedge") {
      const W = wedgeOf(cairn, s);
      assert.ok(x < 0 && Math.abs((w + z) * -x - W.rOut * Math.sin(W.halfAngle)) < 1e-6 && Math.abs((w - z) * -x - W.rIn * Math.sin(W.halfAngle)) < 1e-6, "as wide as its wedge at both ends");
    } else assert.deepEqual([x, y, z], [s.hx, s.hy, s.hz]);
  }
  const logs = hold.stones.filter((s) => isLog(s));
  assert.ok(logs.length > 4000);
  // Only the sides of towers run on past the corner, and every course of them at one end or both.
  for (const s of logs) {
    const { ends } = logPaint(hold, s);
    assert.ok(ends === 0 || s.part === "tower" || s.part === "keep");
  }
  assert.ok(logs.filter((s) => logPaint(hold, s).ends > 0).length > 400);
});

test("banners hang on the outside of every castle, on a stone that is there", () => {
  for (const [L, out] of [[cairn, 0.45], [hold, 0.3]] as const) {
    const list = placeHangings(L);
    for (const castle of [0, 1] as const) {
      const mine = list.filter((h) => h.castle === castle && !h.shield), on = (part: Stone["part"]) => mine.filter((h) => L.stones[h.stone].part === part).length;
      assert.deepEqual([on("wall"), on("keep"), on("tower")], [2, 6, 2]);
      assert.equal(list.filter((h) => h.castle === castle && h.shield).length, 1);
    }
    for (const h of list) assert.ok(onItsStone(L, h, out), `a banner at ${placed(L, h).map((v) => v.toFixed(1))}`);
  }
});

test("ivy climbs the Cairn and not the Hold, neither has the Square's mouldings, and their keeps are furnished", () => {
  const ivy = growIvy(cairn);
  assert.ok(ivy.length > 500 && ivy.every((p) => onItsStone(cairn, p, 0.6)));
  assert.equal(growIvy(hold).length, 0);
  assert.equal(castleTrims(cairn).length + castleTrims(hold).length, 0);
  for (const L of [cairn, hold]) assert.ok(furnish(L).length > 60);
});

test("small stones are wedged in the Cairn's joints, and the Hold's rails run from tower to tower", () => {
  const p = pinnings(cairn);
  assert.ok(p.length > 600 && p.length < 2000, `${p.length}`);
  assert.ok(p.every((r) => onItsStone(cairn, r, 0.2)));
  const r = rails(hold), front = r.filter((q) => L0(q).castle === 0 && placed(hold, q)[2] < -S.half - 0.9);
  assert.ok(r.every((q) => onItsStone(hold, q, 0.3)));
  // Both rails, but the lower one leaves the gateway open.
  assert.ok(front.length > 70 && !front.some((q) => Math.abs(placed(hold, q)[0]) < S.gateHalf - 0.1 && placed(hold, q)[1] < 5));
  assert.equal(pinnings(hold).length + rails(cairn).length, 0);
});
const L0 = (q: Rider) => hold.stones[q.stone];

test("holes and windows are cut in stones and logs of both", () => {
  for (const [L, least] of [[cairn, 60], [hold, 150]] as const) {
    const { open } = dressCastles(L);
    for (const castle of [0, 1]) assert.ok(L.stones.filter((s) => s.castle === castle && s.look && open[s.id * 4 + 2] > 0).length > least);
  }
});

test("a great stone that takes a blow is split, one that only felt it is not, and the masons' new one is whole", () => {
  const m = new WearModel(cairn.stones, cairn.wedges), crack = (id: number) => m.wear[id * WEAR_STRIDE + 2];
  const wall = cairn.stones.find((s) => s.look === "boulder" && s.part === "wall" && s.tough === 2)!, post = cairn.stones.find((s) => s.look === "boulder" && s.tough === 3)!;
  for (let k = 0; k < 5; k++) m.impact(wall.x, wall.y, wall.z, 1);
  assert.ok(crack(wall.id) > 0.3 && crack(wall.id) < 0.66, `${crack(wall.id)}`);
  m.split(wall.id);
  assert.equal(crack(wall.id), 1);
  m.split(post.id);
  assert.ok(crack(post.id) > 0.7 && crack(post.id) < 0.9, "a post of the gate takes one more");
  m.split(post.id);
  assert.equal(crack(post.id), 1);
  m.laid(wall.id);
  assert.equal(crack(wall.id), 0);
  // The stones of a round tower know their neighbours, whatever ring they are of.
  for (const ring of [1, 2]) {
    const s = cairn.stones.find((q) => q.ring === ring && Math.abs(q.y - 3.5) < 0.1)!;
    assert.equal(m.contactsOf(s.id).length, 6, "two beside it, two under it and two over it");
  }
});
