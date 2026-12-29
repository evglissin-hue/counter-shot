// Phase 5, 5.2: pay that comes by road, and the gun on the hill, as a match has them.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, GREAT_GUN, HILL_SLOT, Load, marchSiege, MATCH, PAY, SLOTS_PER_CASTLE, type SiegeRules } from "@keepfall/content";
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

test("the great gun on a hill nobody holds cannot be fired, bought or improved", () => {
  const m = quiet(), e = m.emplacements[HILL_SLOT];
  assert.ok(!e.empty && !(e.allowed ?? []).length);
  const lay = solveAim(e, 0, 10, 0);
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
  assert.equal(H.holder, 1);
  // What it is up there for: her towers and her keep, one stone a minute, the first of them now.
  assert.equal(m.world.reload[HILL_SLOT], 0);
  for (const [x, y, z] of [[-15, 8, -15], [15, 9, -15], [0, 12, 0]]) assert.ok(solveAim(m.emplacements[HILL_SLOT], x, y, z), `${x}, ${z}`);
  for (let i = 0; i < 60 * 5 && !m.result; i++) m.step();
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Player, "goal"]);
  assert.equal(m.result!.tick, 4 * 60);
  m.free();
});

test("the high seat: with nobody at the guns her companies take the hill, and that is the siege lost", () => {
  const m = siege("seat");
  for (let i = 0; i < 60 * 170 && !m.result; i++) m.step();
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Enemy, "goal"]);
  assert.equal(m.world.hills!.holder, 0);
  m.free();
});

test("the great gun: loaded and with nobody to lay it, its crew fire it at the other side's keep; whoever rides it has it to himself", () => {
  const m = new Match(R, layout, { seed: 5, plan: false, barracks: false, garrison: false, masons: false }), H = m.world.hills!, gun = HILL_SLOT;
  H.garrison(1, m.army);
  let at = -1;
  for (let i = 0; i < 60 * 30 && at < 0; i++) {
    m.step();
    if (m.world.reload[gun] > 0) at = m.tick;
  }
  assert.ok(at >= GREAT_GUN.own && at < GREAT_GUN.own + 6 * 60, `fired at ${(at / 60).toFixed(1)} s`);
  assert.equal(m.shots[Team.Player], 0, "not by your hand");
  const down = [m.masonryDown(0), m.masonryDown(1)];
  for (let i = 0; i < 240; i++) m.step();
  assert.ok(m.masonryDown(0) > down[0] + 20, `${m.masonryDown(0) - down[0]} stones of theirs`);
  assert.equal(m.masonryDown(1), down[1], "and none of ours");
  // Yours now: it waits for you.
  m.queue(m.tick, Team.Player, { kind: "man", emplacement: gun });
  for (let i = 0; i < 60 * 90; i++) m.step();
  assert.equal(m.world.reload[gun], 0, "loaded, and nobody has touched it");
  assert.ok(m.stats(Team.Player).hillHeld > 60 * 90 && m.stats(Team.Enemy).hillHeld === 0);
  assert.equal(m.world.reload[SLOTS_PER_CASTLE + gun], 0);
  m.free();
});
