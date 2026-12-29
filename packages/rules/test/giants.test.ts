// Phase 5, 5.4: giants in a match: their way to the enemy's wall, and riding one.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { GIANT_HURT, GIANT_SLOT, giantWay, layoutFor, marchSiege, MID_Z, NATIONS, ROUTE_NAMES, SLOTS_PER_CASTLE, type SiegeRules } from "@keepfall/content";
import { Match, nationOptions, siegeOptions, Team } from "@keepfall/rules";
import { Cause, EVENT_STRIDE, EventKind, giantAsk, giantThrows, GiantMode, GiantPhase, MinionState, Order, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const siege = (id: string, over: Partial<SiegeRules> = {}) => {
  const s = marchSiege(id)!, rules = { ...s.rules, ...over }, L = layoutFor(rules.forts);
  return new Match(R, L, siegeOptions(rules, 1, L));
};

test("a giant's way: round his own castle, through the stream beside the bridge, to the wall; each side's is the other's in a mirror", () => {
  for (const route of ROUTE_NAMES) {
    const [a, b] = [giantWay(0, route), giantWay(1, route)];
    assert.equal(a.way.length, b.way.length);
    a.way.forEach((p, i) => {
      // (The middle road bends one way before the bridge and the other way after it.)
      assert.ok(Math.abs(p.x - b.way[i].x) < (route === "centre" ? 6 : 1.5), `${route} ${i}: ${p.x} and ${b.way[i].x}`);
      // (But at the ford: the stream bends, and is not the same from both banks.)
      const off = Math.abs(p.z - MID_Z + (b.way[i].z - MID_Z));
      assert.ok(off < (Math.abs(p.z - MID_Z) < 14 ? 9 : 1e-6), `${route} ${i}: ${off}`);
    });
    // (Never farther apart than he is seen to walk straight.)
    for (let i = 1; i < b.way.length; i++) assert.ok(Math.hypot(b.way[i].x - b.way[i - 1].x, b.way[i].z - b.way[i - 1].z) < 32, `${route}: from ${i - 1} to ${i}`);
  }
});

test("how far he throws rises with how hard he is asked, and asking for a distance gives it", () => {
  let last = 0;
  for (let c = 0; c <= 1.001; c += 0.1) {
    const d = giantThrows(c);
    assert.ok(d > last, `${c}: ${d}`);
    last = d;
  }
  for (const d of [15, 30, 45, 60]) assert.ok(Math.abs(giantThrows(giantAsk(d)) - d) < 0.05, `${d} m`);
});

test("he carries his captain, stops for a stone when he is asked, throws it where he is told, and walks on by himself", () => {
  const m = siege("boulder", { giants: [{ at: 0, team: 1, route: "centre", on: 6 }], guns: [[], []] }), G = m.world.giants!;
  m.queue(0, Team.Player, { kind: "man", emplacement: GIANT_SLOT });
  const run = (ticks: number, until?: () => boolean) => {
    for (let i = 0; i < ticks && !until?.(); i++) m.step();
  };
  run(1);
  const z0 = G.carrier(1)!.g.middle.z;
  run(5 * 60);
  const t = G.carrier(1)!, at = { ...t.g.middle };
  assert.ok(G.ready(1));
  assert.equal(m.manned[1], GIANT_SLOT);
  assert.ok(Math.hypot(m.emplacements[GIANT_SLOT].x - at.x, m.emplacements[GIANT_SLOT].z - at.z) < 0.6, "the place goes with him");
  assert.ok(at.z > z0 + 2, "he goes on walking with somebody up there");
  m.queue(m.tick, Team.Player, { kind: "loose", emplacement: GIANT_SLOT, at: 0.1 });
  run(12 * 60, () => t.g.loaded);
  assert.ok(t.g.loaded, "a stone on his shoulder");
  const p = { ...t.g.middle }, range = 40;
  m.queue(m.tick, Team.Player, { kind: "fire", emplacement: GIANT_SLOT, yaw: 0.1, pitch: 0, charge: giantAsk(range), fuse: 0, spin: 0 });
  let left = -1, down: [number, number] | null = null;
  for (let i = 0; i < 10 * 60 && !down; i++) {
    m.step();
    if (m.tick % 2) continue;
    const f = m.world.collect();
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      if (f.events[o] === EventKind.Muzzle && f.events[o + 1] === GIANT_SLOT) left = m.tick;
      if (f.events[o] === EventKind.Landed && f.events[o + 1] === GIANT_SLOT) down = [f.events[o + 2], f.events[o + 4]];
    }
  }
  assert.ok(left > 0, "it left his hand");
  assert.ok(down, "and came down");
  const far = Math.hypot(down![0] - p.x, down![1] - p.z), way = Math.atan2(down![0] - p.x, down![1] - p.z);
  assert.ok(Math.abs(far - range) < 7, `${far.toFixed(1)} m for ${range}`);
  assert.ok(Math.abs(way - 0.1) < 0.15, `to ${way.toFixed(2)}`);
  assert.equal(m.shots[1], 1);
  // Nobody asks for anything more.
  run(12 * 60, () => t.halted === null);
  assert.equal(t.halted, null);
  const z = t.g.middle.z;
  run(6 * 60);
  assert.ok(t.g.middle.z > z + 4, "on his way again");
  m.free();
});

test("nobody rides a giant who is at work on a wall, or one who has fallen, or one of the other side's", () => {
  const m = siege("knock"), G = m.world.giants!;
  for (let i = 0; i < 5 * 60; i++) m.step();
  assert.ok(G.ready(0) && !G.ready(1), "theirs is on his way; we have none");
  m.queue(m.tick, Team.Player, { kind: "man", emplacement: GIANT_SLOT });
  m.queue(m.tick, Team.Player, { kind: "fire", emplacement: GIANT_SLOT, yaw: 0, pitch: 0, charge: 1, fuse: 0, spin: 0 });
  m.queue(m.tick, Team.Player, { kind: "man", emplacement: SLOTS_PER_CASTLE + GIANT_SLOT });
  m.step();
  assert.equal(m.manned[1], -1);
  assert.equal(m.shots[1], 0);
  const t = G.list[0];
  t.g.die();
  m.step();
  assert.equal(t.phase, GiantPhase.Dead);
  assert.ok(!G.ready(0));
  assert.ok(t.g.mode >= GiantMode.Dead);
  assert.deepEqual(G.fallen, [1, 0]);
  assert.equal(m.siege!.status().done, 1);
  m.free();
});

test("in a match he treads down the other side's men who are in his way, whatever their number on the roll", () => {
  // (He looked them up by their number in the short list of those near him, and trod on nobody.)
  const m = siege("knock"), G = m.world.giants!, men = m.world.minions;
  for (let i = 0; i < 5 * 60; i++) m.step();
  const from = men.list.length, last = () => { const c = G.list[0].g.middle; return { x: c.x, z: c.z }; };
  const a = last();
  for (let i = 0; i < 60; i++) m.step();
  const b = last(), d = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / d, uz = (b.z - a.z) / d;
  assert.ok(d > 0.3, "he walks");
  // Eight of ours, right before his feet (any farther off, and they walk on ahead of him).
  m.army.spawnWave(1, 1, 8, { x: b.x + ux, z: b.z + uz });
  const ours = men.list.slice(from).filter((x) => x.team === 1);
  assert.ok(from >= 20 && ours.length === 8, `${from} on the roll before them`);
  for (let i = 0; i < 3 * 60; i++) m.step();
  const trodden = ours.filter((x) => x.state !== MinionState.Upright && x.downCause === Cause.Masonry).length;
  assert.ok(trodden >= 3, `${trodden} of ours under his feet`);
  m.free();
});

test("The Knock is lost when one of them is through the wall; a brother waits before the gate while another has his hands in it", () => {
  const n = (r: "centre" | "left") => giantWay(0, r).way.length;
  const m = siege("knock", { giants: [{ at: 0, team: 0, route: "centre", on: n("centre") }, { at: 0, team: 0, route: "left", on: n("left") - 3 }] }), G = m.world.giants!;
  for (let i = 0; i < 40 * 60 && !G.list[1]?.waits; i++) m.step();
  const [a, b] = G.list;
  assert.equal(a.phase, GiantPhase.Wall);
  assert.ok(b.waits, "the second one stands and waits");
  assert.equal(b.phase, GiantPhase.Way);
  const end = () => m.result && { winner: m.result.winner, reason: m.result.reason };
  assert.equal(end(), null);
  // (Hours of masonry in a moment.)
  a.phase = GiantPhase.Yard;
  m.step();
  assert.deepEqual(end(), { winner: 0, reason: "goal" });
});

test("The Shoulder: the gunners opposite are late for work, and ours are not", () => {
  const m = siege("boulder"), late = m.emplacements.findIndex((e) => e.id >= SLOTS_PER_CASTLE && !e.empty);
  assert.ok(late > 0 && m.world.reload[late] === 28 * 60, `${m.world.reload[late]}`);
  const n = siege("logs");
  assert.ok(n.emplacements.every((e) => e.empty || n.world.reload[e.id] === 0));
});

test("one who cannot come with the third company, because two are about already, comes with the next one there is room for him beside; the dead keep nobody from coming", () => {
  const N = ["ashwright", "graniteborn"] as const, o = nationOptions(3, [...N]), m = new Match(R, layoutFor([NATIONS[N[0]].fort, NATIONS[N[1]].fort]), { ...o, startBuildings: [[], [{ plot: 0, kind: "barracks" }, { plot: 1, kind: "barracks" }]] }), G = m.world.giants!, most = NATIONS.graniteborn.giants.most;
  // Nobody over there, no guns and no men; and ours stand at the stream, or they would have the place in two minutes.
  for (const e of m.emplacements) if (e.id >= SLOTS_PER_CASTLE) e.empty = true;
  m.queue(m.tick, Team.Player, { kind: "order", order: Order.Hold });
  const until = (n: number, secs: number) => {
    for (let i = 0; i < secs * 60 && G.sent[1] < n; i++) m.step();
    return G.sent[1];
  };
  assert.equal(until(most, 240), most, "two of them on their way");
  const waves = m.waves[1];
  // Kept on their feet and out of harm's way, they leave no room for a third, however many companies go.
  const keep = () => G.list.forEach((t) => t.g.walk([]));
  for (let i = 0; i < 130 * 60 && m.waves[1] < waves + 4; i++) {
    if (i % 60 === 0) keep();
    m.step();
  }
  assert.ok(!m.result && m.waves[1] >= waves + 4 && G.alive(1) === most && G.sent[1] === most, `${m.waves[1] - waves} companies on, ${G.alive(1)} about, ${G.sent[1]} sent`);
  // Both fall: the next muster (two barracks, two companies) brings another, and within a quarter of a minute their places are free, whatever still rolls.
  for (const t of [...G.list]) t.g.die();
  assert.equal(G.alive(1), 0);
  const next = m.waves[1];
  until(most + 1, 60);
  assert.ok(G.sent[1] === most + 1 && m.waves[1] - next <= 2, `${G.sent[1]} sent, ${m.waves[1] - next} companies on`);
  for (let i = 0; i < GIANT_HURT.heap + 10; i++) m.step();
  assert.ok(G.room && G.list.filter((t) => t.bit === 0).length === 2, "two heaps");
  m.free();
});
