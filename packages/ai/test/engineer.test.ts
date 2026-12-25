// Phase 5, 5.1: an enemy who throws back. Its engineer lays a trebuchet or a catapult by hand: it turns it at the machine's own
// pace, fills the box, lets go near the moment, and takes a share of the miss out of the next stone.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { AI_LEVELS, buildLayout, ENGINE_SLOT, GAME_LAYOUT, MATCH_EMPLACEMENTS, SLOTS_PER_CASTLE, TREBUCHET, weaponOf, type AiLevel, type EngineKind } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { MinionState, Role, type Rapier } from "@keepfall/sim";
import { duelOptions, Match, Team, type MatchInput } from "@keepfall/rules";
import { AiPlayer, Engineer } from "@keepfall/ai";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const HERS = ENGINE_SLOT + SLOTS_PER_CASTLE;
const quiet = { barracks: false, garrison: false, masons: false, gunnery: false, plan: false } as const;
/** A match in still air with an engine at one of the enemy's places (and ours on the field, if asked). */
const withEngine = (kind: EngineKind, slot: number, ours = false, seed = 5, extra: Record<string, unknown> = {}) => {
  const m = new Match(R, layout, { seed, ...quiet, emplacements: MATCH_EMPLACEMENTS.map((e) => (e.id === slot ? { ...e, weapon: kind, empty: undefined } : ours && e.id === ENGINE_SLOT ? { ...e, weapon: "trebuchet" as const, empty: undefined } : { ...e })), ...extra });
  m.world.wind.x = m.world.wind.z = 0;
  return m;
};
/** An engineer for the enemy, and everything it has asked for. */
const hire = (m: Match, level: AiLevel, seed = 9) => {
  const sent: { tick: number; input: MatchInput }[] = [];
  const e = new Engineer(m, Team.Enemy, level, new Rng(seed), (tick, input) => {
    sent.push({ tick, input });
    m.queue(tick, Team.Enemy, input);
  });
  return { e, sent };
};
/** Its mind on the keep, nothing else to think of. */
const keen: AiLevel = { ...AI_LEVELS.knight, warmup: 0, look: 30, focus: 1, counter: -1 };

test("it turns, fills and lets go as a player must, and its stones come nearer one by one", () => {
  const m = withEngine("trebuchet", HERS), w = m.world, e = m.emplacements[HERS];
  // A bad first guess, and a steady hand.
  const { e: eng, sent } = hire(m, { ...keen, firstErrM: 26, firstErrPerM: 0, noiseM: 0.5, learn: 0.6, slip: 0.02 });
  const fell: number[] = [];
  const b = layout.stones[layout.bannerIds[1]];
  for (let t = 0; t < 60 * 90 && fell.length < 3 && !m.result; t++) {
    eng.step(m.tick);
    // (Its crew are quick today: the winding down is not what is looked at.)
    if (w.reload[HERS] > 90) w.reload[HERS] = 90;
    m.step();
    for (const l of w.landings) if (l.emplacement === HERS) fell.push(Math.hypot(l.x - b.x, l.z - b.z));
  }
  assert.equal(fell.length, 3, `three stones: ${fell.map((v) => v.toFixed(0))}`);
  assert.ok(fell[2] < fell[0], `the third is nearer than the first: ${fell.map((v) => v.toFixed(1))}`);
  assert.ok(fell[2] < 12, `and at the keep: ${fell[2].toFixed(1)}`);
  // As a player could: it took the seat, and turned no faster than the machine does.
  assert.ok(sent.some((s) => s.input.kind === "man" && s.input.emplacement === HERS));
  const rate = weaponOf(e).yawRate / 60;
  let yaw = e.baseYaw, at = 0, fires = 0, looses = 0;
  for (const s of sent) {
    if (s.input.kind === "aim" || s.input.kind === "fire") {
      assert.ok(Math.abs(s.input.yaw - yaw) <= rate * Math.max(1, s.tick - at + 8) + 0.003, `turned ${(s.input.yaw - yaw).toFixed(3)} in ${s.tick - at} ticks`);
      yaw = s.input.yaw;
      at = s.tick;
    }
    if (s.input.kind === "fire") fires++;
    if (s.input.kind === "loose") {
      looses++;
      assert.ok(Math.abs(s.input.at - TREBUCHET.best) < 0.05);
    }
  }
  assert.equal(fires, looses, "every stone was let go");
  m.free();
});

test("a worse hand is farther off the moment", () => {
  const spread = (slip: number) => {
    const m = withEngine("trebuchet", HERS), { e: eng, sent } = hire(m, { ...keen, slip });
    for (let t = 0; t < 60 * 40 && !m.result; t++) {
      eng.step(m.tick);
      if (m.world.reload[HERS] > 30) m.world.reload[HERS] = 30;
      m.step();
    }
    m.free();
    const off = sent.flatMap((s) => (s.input.kind === "loose" ? [Math.abs(s.input.at - TREBUCHET.best)] : []));
    assert.ok(off.length >= 3, `${off.length} stones in forty seconds`);
    return off.reduce((a, v) => a + v, 0) / off.length;
  };
  assert.ok(AI_LEVELS.squire.slip > AI_LEVELS.knight.slip && AI_LEVELS.knight.slip > AI_LEVELS.warlord.slip);
  assert.ok(spread(AI_LEVELS.squire.slip) > 2 * spread(AI_LEVELS.warlord.slip));
});

test("it goes for your engine when it has a mind to, and not once that is on its side; with no stones it waits", () => {
  const m = withEngine("trebuchet", HERS, true, 5, { stones: [1, 0] });
  const { e: eng, sent } = hire(m, { ...keen, counter: 1, firstErrM: 0, firstErrPerM: 0, noiseM: 0, slip: 0 });
  let first: number[] | null = null;
  for (let t = 0; t < 60 * 30 && !first; t++) {
    eng.step(m.tick);
    m.step();
    for (const l of m.world.landings) if (l.emplacement === HERS) first = [l.x, l.z];
  }
  const ours = m.emplacements[ENGINE_SLOT];
  assert.ok(first && Math.hypot(first[0] - ours.x, first[1] - ours.z) < 7, `it comes down at our engine: ${first}`);
  // That was its only stone: nothing more is asked for until its crew have another.
  const asked = sent.filter((s) => s.input.kind === "fire").length;
  for (let t = 0; t < 60 * 24; t++) {
    eng.step(m.tick);
    m.step();
    assert.equal(sent.filter((s) => s.input.kind === "fire").length, asked, "nothing to throw");
  }
  m.free();
});

test("a bucket of stones is for men: none is thrown at an empty road, and it is laid ahead of men who walk", () => {
  const slot = SLOTS_PER_CASTLE + 2, m = withEngine("catapult", slot, false, 7), { e: eng, sent } = hire(m, { ...keen, firstErrM: 0, firstErrPerM: 0, noiseM: 0 });
  const throws = () => sent.filter((s) => s.input.kind === "fire").length;
  for (let t = 0; t < 60 * 8; t++) {
    eng.step(m.tick);
    m.step();
  }
  assert.equal(throws(), 0, "nobody there");
  // Twelve of ours on the road, on their way to its gate.
  m.army.spawnWave(Team.Player, 1, 12, { x: 0, z: -72 });
  const men = () => m.world.minions.list.filter((x) => x.team === Team.Player && x.state === MinionState.Upright && x.role === Role.March);
  let there = NaN, came = NaN, down = 0;
  for (let t = 0; t < 60 * 20 && Number.isNaN(came); t++) {
    const before = throws();
    eng.step(m.tick);
    m.step();
    if (throws() > before && Number.isNaN(there)) there = men().reduce((a, x) => a + x.z, 0) / men().length;
    for (const l of m.world.landings) if (l.emplacement === slot && Number.isNaN(came)) came = l.z;
  }
  for (let t = 0; t < 60; t++) m.step();
  down = 12 - men().length;
  assert.ok(came - there > 1.5, `thrown at where they will be: they were at ${there.toFixed(1)}, it came down at ${came.toFixed(1)}`);
  assert.ok(down >= 4, `${down} of twelve are down`);
  m.free();
});

test("one pair of hands: in a duel its guns wait while it is at the trebuchet, and it serves them all", () => {
  const m = new Match(R, layout, duelOptions(4)), ai = new AiPlayer(m, Team.Enemy, "knight", 4, { plan: [] });
  const fires: { tick: number; weapon: string }[] = [], looses: number[] = [];
  m.onInput = (tick, team, input) => {
    if (team !== Team.Enemy) return;
    if (input.kind === "fire") fires.push({ tick, weapon: m.emplacements[input.emplacement].weapon });
    if (input.kind === "loose") looses.push(tick);
  };
  for (let i = 0; i < 60 * 75 && !m.result; i++) {
    ai.step();
    m.step();
  }
  assert.ok(looses.length >= 2, `${looses.length} stones thrown`);
  assert.deepEqual([...new Set(fires.map((f) => f.weapon))].sort(), ["longGun", "mortar", "trebuchet"], "every kind of gun it has");
  for (const t of looses) for (const f of fires) if (f.weapon !== "trebuchet") assert.ok(f.tick < t - 60 || f.tick > t + 130, `a ${f.weapon} fired ${f.tick - t} ticks from letting go of a stone`);
  m.free();
});
