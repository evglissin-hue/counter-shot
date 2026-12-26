// Phase 5, 5.2: an enemy who knows where the money comes from.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { AI_LEVELS, buildLayout, GAME_LAYOUT, Load, type AiLevel } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import type { Rapier } from "@keepfall/sim";
import { Match, Team, type MatchInput } from "@keepfall/rules";
import { AIM_GROUPS, Gunner, Steward } from "@keepfall/ai";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const quiet = { barracks: false, garrison: false, masons: false, gunnery: false, plan: false, powder: false } as const;
const WAGON = AIM_GROUPS.indexOf("wagon");
const start = (seed = 5) => {
  const m = new Match(R, layout, { seed, ...quiet });
  m.world.wind.x = m.world.wind.z = 0;
  return m;
};
const hire = (m: Match, level: AiLevel, seed = 9) => new Gunner(m, Team.Enemy, level, new Rng(seed), (tick, input) => m.queue(tick, Team.Enemy, input));
/** Its mind on the money, with a hand that does not shake. */
const keen: AiLevel = { ...AI_LEVELS.knight, warmup: 0, think: 20, counter: -1, marks: 0, cut: 0, organs: false, firstErr: 0, firstErrM: 0, firstErrPerM: 0, noise: 0.0005, noiseM: 0.2, wagons: 1, wagonShots: 2 };

test("it lays a gun on a place ahead of a wagon and fires as the wagon gets there; it leaves the first minute's alone", () => {
  const m = start(), g = hire(m, keen), W = m.world.wagons!;
  for (let t = 0; t < 60 * 60; t++) {
    g.step(m.tick);
    m.step();
  }
  assert.equal(g.byAim[WAGON], 0, "none in the first minute");
  assert.equal(W.count.home[Team.Player], 1);
  for (let t = 0; t < 60 * 120 && W.count.lost[Team.Player] === 0; t++) {
    g.step(m.tick);
    m.step();
  }
  assert.ok(g.byAim[WAGON] >= 1, `${g.byAim}`);
  assert.equal(W.count.lost[Team.Player], 1, `a steady hand hits what it leads: ${g.byAim[WAGON]} shots`);
  assert.equal(W.count.lost[Team.Enemy], 0, "and never its own");
  m.free();
});

test("one that does not care for money never shoots at it, and one that does spends no more shots on a wagon than it means to", () => {
  const m = start(), W = m.world.wagons!;
  const idle = hire(m, { ...keen, wagons: 0 }), wild = hire(m, { ...keen, firstErr: 0.2, noise: 0.05, learn: 0 });
  // (Two gunners cannot both have the seat: the second looks on by himself once the first has shown he will not.)
  for (let t = 0; t < 60 * 90; t++) {
    idle.step(m.tick);
    m.step();
  }
  assert.equal(idle.byAim[WAGON], 0);
  const seen = new Set<number>();
  for (let t = 0; t < 60 * 60; t++) {
    wild.step(m.tick);
    m.step();
    for (const c of W.list) if (c.castle === Team.Player && c.load !== Load.None) seen.add(c.id);
  }
  assert.ok(wild.byAim[WAGON] <= 2 * seen.size, `${wild.byAim[WAGON]} shots at ${seen.size} wagons`);
  m.free();
});

test("its companies go where the money is: to its own hill while nobody is on it, to its own road when wagons have been lost there", () => {
  const m = start(), W = m.world.wagons!;
  const sent: MatchInput[] = [];
  const s = new Steward(m, Team.Enemy, "knight", AI_LEVELS.knight, new Rng(4), (_t, input) => sent.push(input)) as unknown as { matters(n: number, open: boolean[]): string | null };
  const open = [true, true, true];
  // The enemy's right is the player's left, and the other way about.
  assert.equal(s.matters(0, open), "left", "its hill is empty");
  assert.equal(s.matters(1, open), null, "one company is enough for that");
  m.world.hills!.garrison(Team.Enemy, m.army);
  assert.equal(s.matters(0, open), null);
  W.count.lost[Team.Enemy] = 2;
  assert.equal(s.matters(0, open), "right", "two wagons gone: somebody had better walk with the next");
  assert.equal(sent.length, 0);
  m.free();
  const squire = new Steward(m, Team.Enemy, "squire", AI_LEVELS.squire, new Rng(4), () => {}) as unknown as { matters(n: number, open: boolean[]): string | null };
  assert.equal(squire.matters(0, open), null, "a Squire has not thought of it");
});
