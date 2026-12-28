// Phase 5, 5.6: the gunners' duel is an ordinary match with everything but the guns left out.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, DUEL, GAME_LAYOUT, SLOTS_PER_CASTLE } from "@keepfall/content";
import { solveAim, Spin, type Rapier } from "@keepfall/sim";
import { duelOptions, Match, Team } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const duel = (seed = 3, extra: Record<string, unknown> = {}) => new Match(R, layout, { ...duelOptions(seed), ...extra });

test("four guns a side, the same for both, and nobody about but the household", () => {
  const m = duel();
  const guns = [0, 1].map((side) => m.emplacements.filter((e) => !e.empty && (e.id < SLOTS_PER_CASTLE ? 1 : 0) === side).map((e) => e.weapon));
  assert.deepEqual(guns[0], ["longGun", "mortar", "longGun", "trebuchet"]);
  assert.deepEqual(guns[1], guns[0]);
  assert.equal(m.emplacements[2].barrel, m.emplacements[0].barrel, "a long gun on the tower is as long as the one on the wall");
  for (let i = 0; i < 200; i++) m.step();
  assert.deepEqual([m.army.standing(0), m.army.standing(1)], [0, 0], "no garrison, no companies");
  assert.deepEqual([m.army.garrisonCount(0), m.army.garrisonCount(1)], [0, 0]);
  assert.deepEqual(m.waves, [0, 0]);
  m.free();
});

test("there is no gold: none to begin with, none comes in, and nothing can be bought or built", () => {
  const m = duel(), lay = solveAim(m.emplacements[0], 0, 9, 0)!;
  assert.deepEqual(m.gold, [0, 0]);
  m.queue(5, Team.Player, { kind: "fire", emplacement: 0, yaw: lay.yaw, pitch: lay.pitch, charge: 1, fuse: 0, spin: Spin.None });
  m.queue(6, Team.Player, { kind: "build", plot: 0, building: "barracks" });
  m.queue(6, Team.Player, { kind: "buy", emplacement: 4, weapon: "swivel" });
  for (let i = 0; i < 300; i++) m.step();
  assert.ok(m.masonryDown(0) > 0, "the shot struck home");
  assert.deepEqual(m.gold, [0, 0], "and paid nothing");
  assert.deepEqual([m.earned[1], m.spent[1]], [0, 0]);
  assert.ok(m.emplacements[4].empty, "nothing bought");
  assert.equal(m.applied.filter((a) => a[1] === 1).length, 0, "nothing built");
  m.free();
});

test("the bell goes after five minutes; level castles are a draw, and a stone knocked off is enough to win by", () => {
  assert.equal(duelOptions(1).timeLimitTick, DUEL.seconds * 60);
  const even = duel(3, { timeLimitTick: 90 });
  for (let i = 0; i < 120; i++) even.step();
  assert.deepEqual([even.result?.winner, even.result?.reason], [-1, "time"]);
  even.free();
  const m = duel(3, { timeLimitTick: 400 }), lay = solveAim(m.emplacements[0], 7, 5, -17)!;
  m.queue(5, Team.Player, { kind: "fire", emplacement: 0, yaw: lay.yaw, pitch: lay.pitch, charge: 1, fuse: 0, spin: Spin.None });
  for (let i = 0; i < 420; i++) m.step();
  assert.deepEqual([m.floorsUnder(0), m.floorsUnder(1)], [3, 3]);
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Player, "time"]);
  m.free();
});

test("no powder is burnt, and a gun nobody is at stays silent", () => {
  const m = duel(), lay = solveAim(m.emplacements[0], 0, 1, -60)!; // (Into the meadow: four at a keep may be enough of them.)
  assert.equal(m.world.carriers, null);
  for (let k = 0; k < 6; k++) m.queue(k * 260 + 5, Team.Player, { kind: "fire", emplacement: 0, yaw: lay.yaw, pitch: lay.pitch, charge: 1, fuse: 0, spin: Spin.None });
  for (let i = 0; i < 6 * 260 + 20; i++) m.step();
  assert.deepEqual(m.shots, [0, 6]);
  assert.deepEqual(m.autoShots, [0, 0]);
  m.free();
});
