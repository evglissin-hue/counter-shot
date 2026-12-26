// Phase 5, 5.2: pay that comes by road, and the gun on the hill, as a match has them.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, HILL_SLOT, hillAt, Load, marchSiege, MATCH, MID_Z, PAY, payLines, type SiegeRules } from "@keepfall/content";
import { CartState, solveAim, Spin, type Rapier } from "@keepfall/sim";
import { duelOptions, GUIDED_OPTIONS, Match, siegeOptions, Team } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
/** A match with nobody in it but the wagons. */
const quiet = (over: Record<string, unknown> = {}) => new Match(R, layout, { seed: 3, plan: false, barracks: false, garrison: false, masons: false, gunnery: false, ...over });
const siege = (id: string, over: Partial<SiegeRules> = {}) => new Match(R, layout, siegeOptions({ ...marchSiege(id)!.rules, ...over }, 1, layout));

test("the keep earns less where pay comes by road, and the first wagon makes it up", () => {
  const m = quiet();
  const [a] = m.gold;
  for (let i = 0; i < 600; i++) m.step();
  const slow = m.gold[1] - a;
  assert.ok(Math.abs(slow - 10 * PAY.keep) <= PAY.keep, `${slow} gold in ten seconds`);
  for (let i = 0; i < 60 * 60 && m.world.wagons!.count.home[1] === 0; i++) m.step();
  assert.deepEqual(m.world.wagons!.count.home, [1, 1], "both roads are the same length");
  assert.ok(m.tick < 60 * 60, `home at ${(m.tick / 60).toFixed(0)} s`);
  const at = Math.floor(m.tick / 60);
  assert.ok(Math.abs(m.gold[1] - a - at * PAY.keep - PAY.gold) <= 2 * PAY.keep, `${m.gold[1] - a} gold at ${at} s`);
  assert.deepEqual(m.gold[0], m.gold[1]);
  // The next one set out by the clock meanwhile.
  assert.ok(m.pay!.sent[1] >= 2);
  assert.equal(m.world.wagons!.list.filter((c) => c.castle === 1 && c.load !== Load.None).length, m.pay!.sent[1] - 1, "and they are on the road");
  m.free();
});

test("no roads where there is no gold, where the keep is to earn it all, or before they have been explained", () => {
  for (const over of [{ pay: false }, duelOptions(3), { ...GUIDED_OPTIONS }]) {
    const m = quiet(over as Record<string, unknown>);
    assert.equal(m.pay, null);
    assert.equal(m.world.wagons, null);
    assert.ok(m.emplacements[HILL_SLOT].empty, "nor a gun on the hill");
    m.free();
  }
  const m = quiet({ pay: false }), a = m.gold[1];
  for (let i = 0; i < 600; i++) m.step();
  assert.ok(Math.abs(m.gold[1] - a - 10 * MATCH.keepIncome) <= MATCH.keepIncome);
  m.free();
  for (const id of ["toll", "winter", "keepfall", "stones"]) assert.equal(marchSiege(id)!.rules.wagons, undefined, id);
});

test("a gun on a hill nobody holds cannot be fired, bought or improved", () => {
  const m = quiet(), e = m.emplacements[HILL_SLOT], h = hillAt(0);
  assert.ok(!e.empty && !(e.allowed ?? []).length);
  const lay = solveAim(e, -h.x + 20, 3, h.z)!;
  m.queue(2, Team.Player, { kind: "man", emplacement: HILL_SLOT });
  m.queue(4, Team.Player, { kind: "fire", emplacement: HILL_SLOT, yaw: lay?.yaw ?? 0, pitch: lay?.pitch ?? 0, charge: 1, fuse: 0, spin: Spin.None });
  m.queue(5, Team.Player, { kind: "upgrade", emplacement: HILL_SLOT, upgrade: 0 } as never);
  for (let i = 0; i < 30; i++) m.step();
  assert.equal(m.shots[Team.Player], 0);
  assert.ok(!e.upgrade);
  m.free();
});

/** The pay wagon's siege, played by somebody who leads the nearest wagon properly. */
test("the pay wagon: three broken on the road win it, and every shot is a wagon", () => {
  const m = siege("pay", { breeze: 0 }), W = m.world.wagons!;
  assert.equal(m.pay !== null, true);
  let next = 60 * 20;
  for (let i = 0; i < 60 * 150 && !m.result; i++) {
    const c = W.list.find((c) => c.load !== Load.None && c.state <= CartState.Turn && Math.abs(c.x) < 80);
    if (c && i >= next && m.world.reload[0] <= 0) {
      const at: [number, number] = [0, 0];
      let a = solveAim(m.emplacements[0], c.x, m.world.terrain.heightAt(c.x, c.z) + 0.9, c.z);
      for (let k = 0; k < 3 && a; k++) {
        W.ahead(c, a.time * 60, at);
        a = solveAim(m.emplacements[0], at[0], m.world.terrain.heightAt(at[0], at[1]) + 0.9, at[1]);
      }
      if (a) {
        m.queue(m.tick, Team.Player, { kind: "fire", emplacement: 0, yaw: a.yaw, pitch: a.pitch, charge: a.charge, fuse: 0, spin: Spin.None });
        next = i + 5 * 60;
      }
    }
    m.step();
  }
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Player, "goal"], `${W.count.lost[0]} broken, ${W.count.home[0]} home`);
  assert.equal(m.siege!.done, 3);
  assert.deepEqual(m.siege!.honours, [1, 1, 1], `${m.shots[1]} shots in ${(m.tick / 60).toFixed(0)} s`);
  m.free();
});

test("the pay wagon: once too many are home it is lost", () => {
  // Only one to come, and it is nearly there.
  const m = siege("pay", { goal: { kind: "wagons", count: 1 }, wagons: { castle: 0, at: [0] } });
  for (let i = 0; i < 60 * 120 && !m.result; i++) m.step();
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Enemy, "goal"]);
  m.free();
});

test("the high seat: your men and your gun are on the hill from the start, and still being there at the bell wins it", () => {
  const m = siege("seat", { waves: [], goal: { kind: "hill", seconds: 4 } }), H = m.world.hills!;
  for (let i = 0; i < 30; i++) m.step();
  assert.ok(H.ready(HILL_SLOT));
  assert.equal(H.status(1).holder, 1);
  assert.ok(Math.abs(m.emplacements[HILL_SLOT].z - MID_Z) > 15);
  // What it is up there for: her pay road and her bridge lie open below it.
  const road = payLines(0).home, k = 2 * Math.floor(road.length / 6), x = road[k], z = road[k + 1];
  assert.ok(solveAim(m.emplacements[HILL_SLOT], x, m.world.terrain.heightAt(x, z) + 0.9, z), "her pay road");
  assert.equal(m.result, null);
  for (let i = 0; i < 60 * 5 && !m.result; i++) m.step();
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Player, "goal"]);
  assert.equal(m.tick, 4 * 60);
  m.free();
});

test("the high seat: nobody up there, and the first of her companies to come by has the hill and the siege", () => {
  const m = siege("seat", { hills: [false, false], garrison: [4, 0], gunnery: [false, false], waves: [{ at: 0, team: 0, route: "right", units: Array.from({ length: 8 }, () => "pikeman" as const), file: 2 }], goal: { kind: "hill", seconds: 170 } });
  for (let i = 0; i < 60 * 170 && !m.result; i++) m.step();
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Enemy, "goal"]);
  assert.ok(m.tick < 120 * 60, `taken at ${(m.tick / 60).toFixed(0)} s`);
  assert.equal(m.world.hills!.status(1).holder, 0);
  m.free();
});
