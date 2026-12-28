// Phase 5, 5.2: the gun hills.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, HILL, HILL_MEN, HILL_SLOT, hillAt, MATCH_EMPLACEMENTS, Unit } from "@keepfall/content";
import { MinionState, Role, SandboxSim, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const RIGHT = 2;
/** A match's guns, with the one on each hill dug in. */
const guns = MATCH_EMPLACEMENTS.map((e) => {
  if (e.id % (MATCH_EMPLACEMENTS.length / 2) !== HILL_SLOT) return e;
  const { empty, ...rest } = e;
  void empty;
  return rest;
});
const world = (seed = 7) => new SandboxSim(R, layout, { seed, minions: 0, army: true, emplacements: guns });
const run = (sim: SandboxSim, seconds: number, until?: () => boolean) => {
  for (let i = 0; i < seconds * 60 && !until?.(); i++) sim.step();
};
test("four of a company passing the foot of their own hill climb it, and the gun is theirs to fire", () => {
  const sim = world(), H = sim.hills!;
  assert.ok(!H.ready(HILL_SLOT), "nobody is up there yet");
  assert.ok(H.ready(0), "any other gun answers to nobody's hill");
  sim.army!.spawnMix(1, RIGHT, new Array<number>(8).fill(Unit.Pikeman), 0);
  run(sim, 100, () => H.ready(HILL_SLOT));
  assert.ok(H.ready(HILL_SLOT), `after ${(sim.tick / 60).toFixed(0)} s: ${JSON.stringify(H.status(1))}`);
  const up = sim.minions.list.filter((m) => m.role === Role.Hill && m.state === MinionState.Upright);
  assert.equal(up.length, HILL_MEN.posts.length);
  const h = hillAt(1), top = sim.terrain.heightAt(h.x, h.z);
  for (const m of up) assert.ok(m.y > top - 0.6 && Math.hypot(m.x - h.x, m.z - h.z) < HILL.top + 1, "on top of it");
  // The rest of the company has gone on.
  assert.ok(sim.minions.list.filter((m) => m.team === 1 && m.role === Role.March && m.state === MinionState.Upright).length >= 4);
  sim.free();
});

test("a company of the enemy's that passes a held hill clears it (six of them go up, against four with the height of them), puts a spike in its gun and marches on", () => {
  const sim = world(), H = sim.hills!;
  H.garrison(1, sim.army!);
  run(sim, 2);
  assert.ok(H.ready(HILL_SLOT), "held from the start");
  sim.army!.spawnMix(0, RIGHT, new Array<number>(12).fill(Unit.Pikeman), 0, { x: -43, z: hillAt(1).z + 14 });
  let most = 0;
  run(sim, 45, () => {
    most = Math.max(most, sim.minions.list.filter((m) => m.team === 0 && m.role === Role.Hill && m.state === MinionState.Upright).length);
    return H.status(1).holder === 0;
  });
  assert.equal(most, HILL_MEN.raid, "so many told off for it, and the rest go on");
  assert.equal(H.status(1).holder, 0, JSON.stringify(H.status(1)));
  assert.ok(!sim.mounts.up(HILL_SLOT), "spiked");
  assert.ok(!H.ready(HILL_SLOT));
  // Nobody stays: they were on their way to the castle.
  run(sim, 25, () => H.status(1).holder < 0);
  assert.equal(sim.minions.list.filter((m) => m.team === 0 && m.role === Role.Hill && m.state === MinionState.Upright).length, 0, "back on the road");
  sim.free();
});

test("a hill nobody holds is left alone by the enemy", () => {
  const sim = world(), H = sim.hills!;
  sim.army!.spawnMix(0, RIGHT, new Array<number>(8).fill(Unit.Pikeman), 0, { x: -43, z: hillAt(1).z + 14 });
  run(sim, 12);
  assert.equal(sim.minions.list.filter((m) => m.role === Role.Hill).length, 0);
  assert.equal(H.status(1).holder, -1);
  assert.ok(sim.mounts.up(HILL_SLOT));
  sim.free();
});
