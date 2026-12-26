// Smoke in a match (3.7, part B): the crews nobody rides with hold their fire
// at men they cannot see and find them again when it clears; the smoke shell
// costs less powder than a shell and needs the mill; the input is read whole.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, marchSiege, MUSTER, ROUNDS, SLOTS_PER_CASTLE } from "@keepfall/content";
import { MinionState, Spin, type Rapier } from "@keepfall/sim";
import { Match, siegeOptions, Team } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);

test("a gun nobody rides does not fire at men it cannot see, says so, and fires once the smoke has gone", () => {
  const go = (smoke: boolean) => {
    // Sir Rupert's column comes down the middle; a swivel and a chain shot of ours watch the gate.
    const m = new Match(R, layout, siegeOptions({ ...marchSiege("ninepins")!.rules, guns: [marchSiege("ninepins")!.rules.guns[0], [null, null, "chainShot", "swivel", null, null, null, null]] }, 4, layout));
    const gate = MUSTER[Team.Player];
    let near = -1, blind = 0, early = 0;
    for (let t = 0; t < 60 * 110 && !m.result; t++) {
      if (near < 0 && m.world.minions.list.some((k) => k.team === Team.Enemy && k.wave >= 0 && k.state === MinionState.Upright && k.z < gate.z + 40)) near = t;
      // Smoke on the last forty metres of the road for the first ten seconds they are on them.
      if (smoke && near >= 0 && t - near < 600 && t % 20 === 0) for (let z = gate.z + 6; z <= gate.z + 44; z += 6) for (const x of [-6, 0, 6]) m.world.smoke!.puff(x, z, 255);
      m.step();
      if (near >= 0 && t - near < 600) {
        early = m.autoShots[Team.Player];
        if (m.guns.some((g, i) => i < SLOTS_PER_CASTLE && g.blind)) blind++;
      }
      if (near >= 0 && t - near > 60 * 45) break;
    }
    const out = { near, early, all: m.autoShots[Team.Player], blind };
    m.free();
    return out;
  };
  const clear = go(false), smoky = go(true);
  assert.ok(clear.near > 0 && clear.early >= 2, `in clear air they fired ${clear.early} times in the first ten seconds`);
  assert.equal(clear.blind, 0);
  assert.equal(smoky.early, 0, "not a shot into the smoke");
  assert.ok(smoky.blind > 200, `and they said why for ${(smoky.blind / 60).toFixed(1)} s`);
  assert.ok(smoky.all >= 1, "it cleared, and they fired");
});

test("the smoke shell costs four charges less than a shell and loads a second sooner; without a mill a shell goes up instead", () => {
  const start = (mill: boolean) => new Match(R, layout, { seed: 5, barracks: false, plan: false, masons: false, startBuildings: [[], [{ plot: 0, kind: "barracks" }, ...(mill ? [{ plot: 4, kind: "mill" as const }] : []), { plot: 5, kind: "magazine" }]] });
  const fire = (round: unknown) => ({ kind: "fire", emplacement: 1, yaw: 0, pitch: 1.05, charge: 0.4, fuse: 0, spin: Spin.None, round }) as never;
  const cost = (m: Match, round: number) => {
    const boxes = (m.world.carriers as unknown as { boxes: number[] }).boxes;
    while (m.world.reload[1] > 0) m.step();
    boxes[1] = 20;
    m.queue(m.tick, Team.Player, fire(round));
    m.step();
    return [20 - boxes[1], m.world.reload[1]];
  };
  const m = start(true);
  for (let i = 0; i < 30; i++) m.step();
  const [shell, load] = cost(m, 0), [smoke, less] = cost(m, 2);
  const def = ROUNDS.mortar![1];
  assert.deepEqual([smoke - shell, less - load], [def.powder, def.reload]);
  assert.ok(def.powder < 0 && smoke > 0);
  // A box with six charges in it can still make smoke, and no more than that.
  const boxes = (m.world.carriers as unknown as { boxes: number[] }).boxes, shots = m.shots[Team.Player];
  while (m.world.reload[1] > 0) m.step();
  boxes[1] = smoke;
  m.queue(m.tick, Team.Player, fire(0));
  m.step();
  assert.equal(m.world.reload[1], 0, "it cannot pay for a shell");
  boxes[1] = smoke;
  m.queue(m.tick, Team.Player, fire(2));
  m.step();
  assert.deepEqual([boxes[1], m.shots[Team.Player]], [0, shots + 1]);
  m.free();
  const bare = start(false);
  for (let i = 0; i < 30; i++) bare.step();
  assert.deepEqual(cost(bare, 2), [shell, load], "an ordinary shell");
  bare.free();
});
