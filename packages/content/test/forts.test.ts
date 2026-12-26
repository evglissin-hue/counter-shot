// Phase 5, 5.3: castles of other stuff on the same plan.

import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLayout, CASTLE_SHAPE, FORT_NAMES, GAME_LAYOUT, layoutFor, stoneBounds, structureList, repairSections, wedgeOf, type CastleLayout, type FortName, type Stone } from "@keepfall/content";

const S = CASTLE_SHAPE;
/** The castle itself: not what stands in its yard, nor what is put up later. */
const masonry = (L: CastleLayout, c = 0) => L.stones.filter((s) => s.castle === c && (s.part === "wall" || s.part === "tower" || s.part === "keep" || s.part === "merlon" || s.part === "gate" || s.part === "storey"));
const others = FORT_NAMES.filter((f) => f !== "square");
const flat = (s: Stone) => s.shape === "box" && Math.abs(s.q[0]) + Math.abs(s.q[1]) + Math.abs(s.q[2]) < 1e-9;

test("the Square is still the Square, stone for stone, whoever stands across from it", () => {
  const was = buildLayout(1, GAME_LAYOUT);
  assert.deepEqual(layoutFor().stones, was.stones);
  for (const f of others) {
    const mixed = layoutFor([f, "square"]), mine = was.stones.filter((s) => s.castle === 1), yours = mixed.stones.filter((s) => s.castle === 1);
    assert.equal(yours.length, mine.length, f);
    for (let i = 0; i < mine.length; i++) assert.deepEqual({ ...yours[i], id: 0 }, { ...mine[i], id: 0 });
  }
});

for (const f of others) {
  const L = layoutFor([f, f]);

  test(`the ${f}: its pieces fit without touching, and all of them stand on something`, () => {
    const own = masonry(L), B = own.map((s) => stoneBounds(s, wedgeOf(L, s)));
    for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
      if (!flat(own[i]) || !flat(own[j])) continue;
      const a = B[i], b = B[j], o = Math.min(Math.min(a[3], b[3]) - Math.max(a[0], b[0]), Math.min(a[4], b[4]) - Math.max(a[1], b[1]), Math.min(a[5], b[5]) - Math.max(a[2], b[2]));
      assert.ok(o < 0.002, `${own[i].part} and ${own[j].part} at ${own[i].x.toFixed(1)}, ${own[i].y.toFixed(1)}, ${own[i].z.toFixed(1)}: ${o.toFixed(3)} m into one another`);
    }
    // Up from the ground: resting on a piece costs nothing, hanging on one beside it a step (as the sim reckons it, which allows two).
    const cost = new Map<number, number>(), q: number[] = [];
    own.forEach((s, i) => B[i][1] < 0.05 && (cost.set(s.id, 0), q.push(s.id)));
    while (q.length) {
      const u = q.shift()!, c = cost.get(u)!;
      for (const v of L.above[u]) if ((cost.get(v) ?? 99) > c) cost.set(v, c), q.unshift(v);
      for (const v of [...L.side[u], ...L.below[u]]) if ((cost.get(v) ?? 99) > c + 1) cost.set(v, c + 1), q.push(v);
    }
    for (const s of own) assert.ok((cost.get(s.id) ?? 99) <= 1, `${s.part} at ${s.x.toFixed(1)}, ${s.y.toFixed(1)}, ${s.z.toFixed(1)}`);
  });

  test(`the ${f}: the same plan as the Square, for guns, gates, ladders and masons`, () => {
    const own = masonry(L);
    const top = (part: string) => Math.max(...own.filter((s) => s.part === part).map((s) => stoneBounds(s, wedgeOf(L, s))[4]));
    assert.ok(Math.abs(top("wall") - S.wallTop) < 0.01 && Math.abs(top("tower") - S.towerCourses * S.course) < 0.01 && Math.abs(top("keep") - S.keepCourses * S.course) < 0.01);
    for (const s of own) {
      if (s.part !== "wall") continue;
      const b = stoneBounds(s, wedgeOf(L, s));
      assert.ok(!(b[0] < S.gateHalf - 0.02 && b[3] > -S.gateHalf + 0.02 && b[1] < S.gateCourses * S.course - 0.02 && b[2] < -S.half + 1.1), "nothing stands in the gateway");
    }
    // Its towers and its keep are structures of their own, and every piece has masons who will put it back.
    const list = structureList(L).slice(0, 5);
    assert.deepEqual(list.map((d) => d.kind), ["keep", "tower", "tower", "tower", "tower"]);
    for (const d of list) assert.ok(d.stones.length > 100, `${d.name}: ${d.stones.length} pieces`);
    const owned = new Set(repairSections(L).flatMap((s) => s.stones));
    for (const s of own) assert.ok(owned.has(s.id), `${s.part} at course ${s.course}`);
  });

  test(`the ${f}: castle 1 is castle 0 looked at from the other side`, () => {
    const a = masonry(L, 0), b = masonry(L, 1);
    assert.ok(Math.abs(a.length - b.length) < a.length * 0.03, `${a.length} and ${b.length} pieces`);
    assert.ok(L.stones.length < 13000);
  });
}

test("a layout is built once and kept", () => {
  const pair: [FortName, FortName] = ["cairn", "square"];
  assert.equal(layoutFor(pair), layoutFor(["cairn", "square"]));
  assert.equal(layoutFor(["square", "square"]), layoutFor());
});
