// Men for gold (5.5): when there is nothing left to build a side may hire a company, or a giant where its nation has them.
import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, HIRE, layoutFor, NATIONS, WAVES, type NationName } from "@keepfall/content";
import type { Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team, type MatchInput } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const run = (m: Match, ticks: number) => {
  for (let i = 0; i < ticks; i++) m.step();
};
const hire = (m: Match, team: Team, what: "company" | "giant" = "company") => {
  m.queue(m.tick, team, { kind: "hire", what });
  m.step();
};
const nations = (a: NationName, b: NationName) => new Match(R, layoutFor([NATIONS[a].fort, NATIONS[b].fort]), nationOptions(5, [a, b]));

test("a company is hired for gold at once, as large as the barracks' own; no gold, no company; and one hiring at a time", () => {
  const m = new Match(R, layout, { seed: 3, plan: false });
  m.gold[Team.Player] = HIRE.price.company - 1;
  run(m, 20);
  const none = m.army.standing(Team.Player), waves = m.waves[Team.Player];
  hire(m, Team.Player);
  assert.deepEqual([m.army.standing(Team.Player), m.hired[1], m.nextHireIn(Team.Player)], [none, 0, 0], "a gold short");
  m.gold[Team.Player] = 1000;
  const spent = m.spent[Team.Player];
  hire(m, Team.Player);
  assert.equal(m.army.standing(Team.Player), none + WAVES.size);
  assert.deepEqual([m.hired[1], m.spent[Team.Player] - spent, m.waves[Team.Player]], [1, HIRE.price.company, waves], "over and above what the barracks sends");
  assert.ok(m.nextHireIn(Team.Player) > HIRE.every - 5);
  hire(m, Team.Player);
  assert.equal(m.hired[1], 1, "not so soon after the last");
  assert.equal(m.nextHireIn(Team.Enemy), 0, "each side by itself");
  run(m, HIRE.every);
  hire(m, Team.Player);
  assert.equal(m.hired[1], 2);
  m.free();
});

test("they come to a barracks: with none standing there is nobody to be had; nor for a side that has its share of men about; nor a giant for people who have none", () => {
  const m = new Match(R, layout, { seed: 3, plan: false, startBuildings: [[{ plot: 0, kind: "barracks" }], [{ plot: 5, kind: "magazine" }]] });
  m.gold[0] = m.gold[1] = 5000;
  hire(m, Team.Player);
  hire(m, Team.Enemy, "giant");
  assert.deepEqual(m.hired, [0, 0]);
  hire(m, Team.Enemy);
  assert.deepEqual(m.hired, [1, 0]);
  // Up to the cap on men standing and no further.
  for (let i = 0; i < 12; i++) m.army.spawnMix(0, 1, Array.from({ length: 8 }, () => 0), 0);
  assert.ok(m.army.standing(0) > WAVES.maxStanding - 8);
  run(m, HIRE.every);
  const gold = m.gold[0];
  hire(m, Team.Enemy);
  assert.equal(m.hired[0], 1);
  assert.ok(m.gold[0] >= gold, "and nothing paid");
  m.free();
});

test("the army's nation hires another giant while fewer than three of its own are about; the shooters have nobody of the kind", () => {
  const m = nations("ashwright", "graniteborn"), G = m.world.giants!;
  m.gold[0] = m.gold[1] = 5000;
  run(m, 30);
  hire(m, Team.Enemy, "giant");
  assert.deepEqual([m.hired[0], G.sent[0]], [0, 0]);
  // Two for gold; the third came by himself (NATIONS.graniteborn.giants), and then no more are to be had for gold.
  hire(m, Team.Player, "giant");
  run(m, HIRE.every);
  hire(m, Team.Player, "giant");
  assert.deepEqual([m.hired[1], G.sent[1]], [2, 2]);
  let full = 0;
  for (let i = 0; i < HIRE.every * 2; i++) {
    const three = G.alive(1) >= HIRE.tall, hired = m.hired[1];
    if (i % 60 === 0) m.queue(m.tick, Team.Player, { kind: "hire", what: "giant" });
    m.step();
    if (!three || G.alive(1) < HIRE.tall) continue;
    full++;
    assert.equal(m.hired[1], hired, "three about: no more");
  }
  assert.ok(full > 60, `three at once for ${full} ticks`);
  m.free();
});

test("the same hirings at the same ticks play out the same, and nonsense is refused", () => {
  const play = (more: MatchInput[]) => {
    const m = new Match(R, layout, { seed: 9, plan: false });
    m.gold[Team.Player] = 600;
    run(m, 100);
    for (const i of more) m.queue(m.tick, Team.Player, i);
    run(m, 500);
    const h = m.hash();
    m.free();
    return h.state;
  };
  const once = play([{ kind: "hire", what: "company" }]);
  assert.equal(play([{ kind: "hire", what: "company" }]), once);
  const never = play([]);
  assert.notEqual(once, never);
  assert.equal(play([{ kind: "hire", what: "army" } as never, { kind: "hire" } as never]), never);
});
