// Phase 5, 5.1: the people of an engine. A trebuchet stands on the meadow before the gate and a catapult on a tower: men struck
// down at either are replaced from the household, and get there on foot.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, ENGINE_SLOT, GAME_LAYOUT, marchSiege, SLOTS_PER_CASTLE } from "@keepfall/content";
import { Cause, MinionState, type Rapier } from "@keepfall/sim";
import { Match, siegeOptions } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);

/** Seconds until an engine has two men again after both are struck down (Infinity: not within a minute and a half). */
function remanned(siege: string, slot: number): number {
  const m = new Match(R, layout, siegeOptions(marchSiege(siege)!.rules, 3, layout)), e = m.emplacements[slot], H = m.world.household!, list = m.world.minions.list;
  for (let i = 0; i < 30; i++) m.step();
  assert.equal(H.crew(slot), 2, "two men to begin with");
  const team = slot < SLOTS_PER_CASTLE ? 1 : 0;
  for (const x of list) {
    if (x.team !== team || x.state !== MinionState.Upright || Math.hypot(x.x - e.x, x.z - e.z) > 8) continue;
    m.world.minions.knock({ minion: list.indexOf(x), vx: 0.5, vy: 1, vz: 0, px: x.x, py: x.y + 1, pz: x.z, extra: 1, cause: Cause.Ball, shot: -1 }, m.tick);
  }
  m.step();
  assert.equal(H.crew(slot), 0, "both are down");
  let at = Infinity;
  for (let i = 0; i < 60 * 90 && at === Infinity; i++) {
    m.step();
    if (H.crew(slot) === 2) at = i / 60;
  }
  m.free();
  return at;
}

test("the trebuchet's new men walk out over the meadow, on either side", () => {
  for (const slot of [ENGINE_SLOT, SLOTS_PER_CASTLE + ENGINE_SLOT]) {
    const s = remanned("stones", slot);
    assert.ok(s < 60, `slot ${slot}: two men again after ${s.toFixed(0)} s`);
  }
});

test("a catapult's come out of the keep, and up its tower", () => {
  const s = remanned("bucket", 2);
  assert.ok(s < 70, `two men again after ${s.toFixed(0)} s`);
});
