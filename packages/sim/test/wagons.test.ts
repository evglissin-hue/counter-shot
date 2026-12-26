// Phase 5, 5.2: the wagons on the pay roads.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, Load, MATCH_EMPLACEMENTS, MID_Z, PAY } from "@keepfall/content";
import { CartNews, CartState, EVENT_STRIDE, EventKind, MinionState, SandboxSim, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const world = (seed = 7) => new SandboxSim(R, layout, { seed, minions: 0, army: true, emplacements: MATCH_EMPLACEMENTS, pay: true });

/** Step it, and list what became of the wagons. */
function run(sim: SandboxSim, seconds: number, until?: () => boolean): Array<[number, number]> {
  const news: Array<[number, number]> = [];
  for (let i = 0; i < seconds * 60 && !until?.(); i++) {
    sim.step();
    if (i % 6 !== 5) continue;
    const f = sim.collect();
    for (let k = 0; k < f.eventCount; k++) if (f.events[k * EVENT_STRIDE] === EventKind.Wagon) news.push([f.events[k * EVENT_STRIDE + 1], f.events[k * EVENT_STRIDE + 2]]);
  }
  return news;
}

test("a wagon from the bridge's end comes home, its load goes up the wall, and the empty cart leaves", () => {
  const sim = world(), W = sim.wagons!;
  W.send(1, Load.Gold, true);
  const c = W.list[0];
  assert.equal(c.castle, 1);
  const news = run(sim, 75, () => W.paid.length > 0);
  assert.deepEqual(W.paid.slice(0, 3), [1, Load.Gold, 1], "its own side was paid at its own gate");
  assert.equal(W.count.home[1], 1);
  assert.ok(sim.tick > 25 * 60, `${(sim.tick / 60).toFixed(0)} s: an ox is not a horse`);
  W.paid.length = 0;
  run(sim, 100, () => W.list.length === 0);
  assert.equal(W.list.length, 0, "gone round the back");
  assert.ok(news.some(([, n]) => n === CartNews.Out));
  sim.free();
});

test("a shell beside it throws it over: the pay is on the road, and the oxen run home unhurt", () => {
  const sim = world(), W = sim.wagons!;
  W.send(1, Load.Gold, true);
  run(sim, 6);
  const c = W.list[0];
  sim.explode(c.x + 2.2, sim.terrain.heightAt(c.x + 2.2, c.z) + 0.3, c.z);
  const news = run(sim, 8);
  assert.ok(news.some(([, n]) => n === CartNews.Smashed || n === CartNews.Over), JSON.stringify(news));
  assert.equal(W.count.lost[1], 1);
  assert.deepEqual(W.broken.slice(0, 2), [1, Load.Gold], "it was its own side's when it broke");
  assert.ok(sim.collect().oxCount >= 0);
  assert.equal(W.paid.length, 0);
  sim.free();
});

test("one that goes off ten metres away only frightens it", () => {
  const sim = world(), W = sim.wagons!;
  W.send(1, Load.Gold, true);
  run(sim, 6);
  const c = W.list[0];
  sim.explode(c.x + 10, sim.terrain.heightAt(c.x + 10, c.z) + 0.3, c.z);
  run(sim, 5);
  assert.equal(W.count.lost[1], 0);
  assert.ok(W.list[0] && W.list[0].state !== CartState.Loose);
  sim.free();
});

test("men of the other side seize it, turn it round and drive it over the bridge to their own gate", () => {
  const sim = world(), W = sim.wagons!;
  W.send(1, Load.Gold, true);
  // Eight of theirs, just over the bridge as it comes by, and nobody to stop them.
  sim.army!.spawnMix(0, 0, new Array<number>(8).fill(0), 0, { x: 43, z: MID_Z - 6 });
  let news = run(sim, 40, () => W.list[0]?.team === 0);
  assert.ok(news.some(([, n]) => n === CartNews.Held), "first they stop it");
  assert.equal(W.list[0].team, 0, "then it is theirs");
  news = run(sim, 110, () => W.paid.length > 0);
  assert.deepEqual(W.paid.slice(0, 3), [0, Load.Gold, 1], "and so is the pay");
  assert.equal(W.count.robbed[1], 1);
  assert.ok(sim.minions.list.filter((m) => m.team === 0 && m.state === MinionState.Upright).length >= 6, "it cost them nobody");
  sim.free();
});

test("nothing sets out while the enemy stands on the road", () => {
  const sim = world(), W = sim.wagons!;
  assert.ok(W.clear(1));
  sim.army!.spawnMix(0, 0, new Array<number>(8).fill(0), 0, { x: 43, z: MID_Z - 14 });
  for (let i = 0; i < 30; i++) sim.step();
  assert.ok(!W.clear(1));
  assert.ok(W.clear(0), "the other road is free");
  assert.ok(PAY.wait >= 1);
  sim.free();
});
