// The Timber Hold's rigging without three.js: what is made fast where, that it is in nobody's way, and how it comes down.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CASTLE_SHAPE, MATCH_EMPLACEMENTS, layoutFor, valleyHeight } from "@keepfall/content";
import { ROPE_NODES, along, cutsOf, readHolds, rigUp, ropeWeb, sailWeb, type Web } from "../src/render/riggingLines";

const layout = layoutFor(["rigged", "rigged"]), S = CASTLE_SHAPE, plan = rigUp(layout), T = S.half;
type V3 = [number, number, number];
const place = (h: number): V3 => {
  const q = plan.holds[h], s = layout.stones[q.stone];
  return [s.x + q.x, s.y + q.y, s.z + q.z];
};
/** A place in its castle's own frame: x, y and how deep into it. */
const own = (castle: 0 | 1, [x, y, z]: V3): V3 => [x, y, (z - layout.castleZ[castle]) * (castle === 0 ? 1 : -1)];
const ropes = plan.lines.map((l) => ropeWeb(l, place)), sails = plan.sails.map((s) => sailWeb(s, place));

test("only their own castle is rigged, and both sides' alike", () => {
  for (const forts of [["square", "cairn"], ["hold", "square"]] as const) {
    const none = rigUp(layoutFor(forts));
    assert.equal(none.holds.length + none.lines.length + none.sails.length + none.spars.length + none.coils.length, 0);
  }
  const of = (castle: number) => [plan.lines, plan.rungs, plan.sails, plan.spars, plan.coils].map((l) => l.filter((x) => x.castle === castle).length);
  assert.deepEqual(of(0), of(1));
  assert.ok(of(0)[0] > 20 && of(0)[2] >= 5 && of(0)[4] >= 12, of(0).join());
});

test("everything is made fast to a piece of its own castle, and really touches it", () => {
  const near = (stone: number, castle: number, p: V3, far: number, what: string) => {
    const s = layout.stones[stone], d = Math.hypot(Math.max(0, Math.abs(p[0] - s.x) - s.hx), Math.max(0, Math.abs(p[1] - s.y) - s.hy), Math.max(0, Math.abs(p[2] - s.z) - s.hz));
    assert.equal(s.castle, castle, what);
    assert.ok(s.plot === undefined && s.part !== "buttress" && s.part !== "gallery", `${what} is fast to something that is always there`);
    assert.ok(d < far, `${what} is ${d.toFixed(2)} m off its ${s.part}`);
  };
  // (A spar stands on its piece with its foot: whoever is fast to its head hangs from that.)
  const spars = new Set(plan.spars.map((s) => s.stone)), heads = plan.spars.map((s) => {
    const st = layout.stones[s.stone], [x, y, z, w] = s.q;
    return [st.x + s.x + 2 * (x * y - w * z) * s.half, st.y + s.y + (1 - 2 * (x * x + z * z)) * s.half, st.z + s.z + 2 * (y * z + w * x) * s.half] as V3;
  });
  const fast = (h: number, castle: number, what: string) => {
    const p = place(h), stone = plan.holds[h].stone;
    if (spars.has(stone) && heads.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 0.4)) assert.equal(layout.stones[stone].castle, castle);
    else near(stone, castle, p, 0.3, what);
  };
  plan.lines.forEach((l, i) => [l.a, l.b].filter((h) => h >= 0).forEach((h) => fast(h, l.castle, `rope ${i}`)));
  plan.sails.forEach((s, i) => s.corners.forEach((h) => fast(h, s.castle, `sail ${i}`)));
  plan.coils.forEach((c, i) => near(c.stone, c.castle, [layout.stones[c.stone].x + c.x, layout.stones[c.stone].y + c.y, layout.stones[c.stone].z + c.z], 0.12, `coil ${i}`));
  plan.spars.forEach((s, i) => {
    const st = layout.stones[s.stone], [x, y, z, w] = s.q, foot: V3 = [st.x + s.x - 2 * (x * y - w * z) * s.half, st.y + s.y - (1 - 2 * (x * x + z * z)) * s.half, st.z + s.z - 2 * (y * z + w * x) * s.half];
    // (On its piece, or in the turf before it.)
    const turf = Math.abs(foot[1] - valleyHeight(foot[0], foot[2])) < 0.5;
    near(s.stone, s.castle, turf ? [st.x, st.y, st.z] : foot, 0.5, `spar ${i}`);
  });
});

test("nothing hangs before the gate, before the keep or in front of a gun", () => {
  const at = new Float32Array(6), check = (castle: 0 | 1, p: V3, what: string) => {
    const [x, y, d] = own(castle, p);
    assert.ok(!(Math.abs(x) < 3.2 && y < 9 && d < -T + 1.5), `${what} hangs before the gate: ${x.toFixed(1)} ${y.toFixed(1)} ${d.toFixed(1)}`);
    assert.ok(!(Math.abs(x) < 4.6 && y > 1 && y < 19.4 && d < S.keepZ - S.keepHalf - 0.3 && d > -T), `${what} hangs before the keep: ${x.toFixed(1)} ${y.toFixed(1)} ${d.toFixed(1)}`);
    // The gun over the gate and those on the two front towers: from the gunner's eye, half a right angle to either side and as far up as they shoot.
    for (const slot of [0, 2, 3]) {
      const e = MATCH_EMPLACEMENTS[slot + (castle === 0 ? 11 : 0)], [gx, gy, gd] = own(castle, [e.x, e.y, e.z]), fore = gd + 3.2 - d, side = Math.abs(x - gx);
      if (fore < 0.3) continue;
      assert.ok(side > fore || y < gy - 0.5, `${what} is in the way of the gun in place ${slot}: ${x.toFixed(1)} ${y.toFixed(1)} ${d.toFixed(1)}`);
    }
  };
  ropes.forEach((w, i) => {
    for (let t = 0; t <= 1.0001; t += 0.05) {
      along(w.at, ROPE_NODES, t, at);
      check(w.castle, [at[0], at[1], at[2]], `rope ${i}`);
    }
  });
  sails.forEach((w, i) => {
    for (let k = 0; k < w.n; k++) check(w.castle, [w.at[k * 3], w.at[k * 3 + 1], w.at[k * 3 + 2]], `sail ${i}`);
  });
});

/** Where every hold is, with these pieces of the castle gone. */
function holdsWithout(gone: ReadonlySet<number>): Float32Array {
  const n = plan.holds.length, built = new Float32Array(n * 8), now = new Float32Array(n * 8), out = new Float32Array(n * 4);
  plan.holds.forEach((h, i) => {
    built.set(place(i), i * 8);
    now.set(gone.has(h.stone) ? [place(i)[0] + 2, 0.4, place(i)[2] - 3] : place(i), i * 8);
  });
  readHolds(now, built, new Float32Array(n * 4), n, out);
  return out;
}
const flat = () => 0;

test("while the castle stands nothing moves, so nothing is written", () => {
  const holds = holdsWithout(new Set());
  for (const w of [...ropes, ...sails]) {
    assert.ok(w.at.every(Number.isFinite));
    assert.equal(w.update(1 / 60, holds, flat), false);
  }
});

test("what was fast to a piece that goes falls and hangs by the other end; with neither left it lies, and is cleared away; put back, it is rigged again", () => {
  const run = (w: Web, holds: Float32Array, seconds: number) => {
    let drawn = 0;
    for (let k = 0; k < seconds * 60; k++) if (w.update(1 / 60, holds, flat)) drawn++;
    return drawn;
  };
  const k = plan.lines.findIndex((l) => l.b >= 0 && plan.holds[l.a].stone !== plan.holds[l.b].stone && place(l.a)[1] > 15), l = plan.lines[k], w = ropeWeb(l, place), was = w.at.slice();
  const long = Math.hypot(...[0, 1, 2].map((q) => place(l.a)[q] - place(l.b)[q]));
  const foot = new Set([plan.holds[l.b].stone]), both = new Set([...foot, plan.holds[l.a].stone]);
  assert.ok(run(w, holdsWithout(foot), 20) < 8 * 60, "it comes to rest");
  const top = place(l.a), end = [0, 1, 2].map((q) => w.at[(ROPE_NODES - 1) * 3 + q]);
  assert.ok(Math.hypot(w.at[0] - top[0], w.at[1] - top[1], w.at[2] - top[2]) < 0.01, "it still hangs from where it was fast");
  assert.ok(end[1] < top[1] - Math.min(long, top[1]) * 0.6 && end[1] >= 0, `its end is down: ${end[1].toFixed(1)} m`);
  assert.ok(!w.gone);
  run(w, holdsWithout(both), 8);
  for (let i = 0; i < ROPE_NODES; i++) assert.ok(w.at[i * 3 + 1] < 2.5, "it lies on the ground");
  run(w, holdsWithout(both), 20);
  assert.ok(w.gone);
  assert.equal(w.update(1 / 60, holdsWithout(new Set()), flat), true);
  assert.deepEqual(w.at, was);
  assert.ok(!w.gone);
  // A sail with one corner gone hangs by the three others.
  const s = plan.sails[0], c = sailWeb(s, place), held = c.pins.filter((p) => plan.holds[p.hold].stone !== plan.holds[s.corners[2]].stone);
  run(c, holdsWithout(new Set([plan.holds[s.corners[2]].stone])), 20);
  assert.ok(c.at.every(Number.isFinite));
  for (const p of held) assert.ok(Math.hypot(...[0, 1, 2].map((q) => c.at[p.node * 3 + q] - place(p.hold)[q])) < 0.02);
});

test("a rope is drawn whole: from one end to the other, its blocks on it in their order", () => {
  for (const l of plan.lines) {
    const far = l.b < 0 ? l.long : Math.hypot(...[0, 1, 2].map((q) => place(l.a)[q] - place(l.b)[q])), cuts = cutsOf(l, far);
    assert.ok(cuts.length < 40 && Math.abs(cuts[0].at) < 1e-6 && Math.abs(cuts[cuts.length - 1].at - 1) < 1e-6);
    for (let i = 1; i < cuts.length; i++) assert.ok(cuts[i].at >= cuts[i - 1].at - 1e-9, `cut ${i} at ${cuts[i].at}`);
    assert.ok(cuts.every((c) => c.r > 0 && c.r < 0.6));
  }
});
