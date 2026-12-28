// Phase 5, 5.2: an enemy who knows where the money comes from.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { AI_LEVELS, buildLayout, GAME_LAYOUT, HILL_ROAD, HILL_SLOT, Load, PAY_ROAD, SLOTS_PER_CASTLE, type AiLevel } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import type { Rapier } from "@keepfall/sim";
import { Match, Team, type MatchInput } from "@keepfall/rules";
import { AIM_GROUPS, AiPlayer, Gunner, Steward } from "@keepfall/ai";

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

test("its companies go where they matter: to the hill while it is not its own, to the pay roads when wagons have been lost there", () => {
  const m = start(), W = m.world.wagons!, H = m.world.hills!;
  const sent: MatchInput[] = [];
  const s = new Steward(m, Team.Enemy, "knight", AI_LEVELS.knight, new Rng(4), (_t, input) => sent.push(input)) as unknown as { matters(n: number, open: boolean[]): string | null };
  const open = [true, true, true];
  assert.equal(s.matters(0, open), HILL_ROAD, "nobody has it yet");
  assert.equal(s.matters(1, open), null, "one company is enough for that");
  assert.equal(s.matters(0, [true, true, false]), HILL_ROAD, "nor does it want for a bridge");
  m.waves[Team.Enemy] = 2;
  assert.equal(s.matters(0, open), PAY_ROAD, "every third goes where the gold is");
  m.waves[Team.Enemy] = 0;
  H.garrison(Team.Enemy, m.army);
  assert.equal(s.matters(0, open), null, "it has it, with all its men");
  const all = [...H.seats[Team.Enemy]];
  for (const k of [2, 3]) H.seats[Team.Enemy][k] = -1;
  assert.equal(s.matters(0, open), HILL_ROAD, "two of them are gone: somebody has to take their places");
  all.forEach((id, k) => (H.seats[Team.Enemy][k] = id));
  W.count.lost[Team.Enemy] = 2;
  assert.equal(s.matters(0, open), PAY_ROAD, "two wagons gone: somebody had better walk with the next");
  assert.equal(sent.length, 0);
  m.free();
  const squire = new Steward(m, Team.Enemy, "squire", AI_LEVELS.squire, new Rng(4), () => {}) as unknown as { matters(n: number, open: boolean[]): string | null };
  assert.equal(squire.matters(0, open), null, "a Squire has not thought of it");
});

test("a Knight fires the great gun himself once it is his and loaded, and shells whoever else has the hill", () => {
  const HILL_AIM = AIM_GROUPS.indexOf("hill");
  // Theirs: their captain takes the great gun as soon as it is loaded, before his crew would.
  const m = start(), ai = new AiPlayer(m, Team.Enemy, "knight", 5), gun = SLOTS_PER_CASTLE + HILL_SLOT;
  m.world.hills!.garrison(Team.Enemy, m.army);
  let rode = false;
  for (let t = 0; t < 60 * 60 && !rode; t++) {
    ai.step();
    m.step();
    if (m.manned[Team.Enemy] === gun && m.world.reload[gun] > 0) rode = true;
  }
  assert.ok(rode, `by hand, at ${(m.tick / 60).toFixed(0)} s`);
  m.free();
  // Ours: he has a shell for the men up there before long, and stays with it until it is gone, though he looks round every two
  // seconds and there is always something else to shoot at.
  const n = start(), foe = new AiPlayer(n, Team.Enemy, "knight", 5);
  n.world.hills!.garrison(Team.Player, n.army);
  for (let t = 0; t < 60 * 80 && foe.gunner.byAim[HILL_AIM] === 0; t++) {
    foe.step();
    n.step();
  }
  assert.ok(foe.gunner.byAim[HILL_AIM] > 0, "a shot at the hill");
  n.free();
});
