// Phase 5, 5.5: a captain with a harpoon. What he lays it on first, how he winds by his level, that he lets go when it is over, that
// he has one pair of hands; and what the captains of the other nations do about it: a shot through the rope, hot shot at his logs.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { AI_LEVELS, BUILDING_KINDS, keepStructure, layoutFor, LINE, NATIONS, PLOTS, SLOTS_PER_CASTLE, structureList, type AiLevel, type NationName } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { EVENT_STRIDE, EventKind, GiantMode, LineNews, LineState, OutCause, PlotState, type Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team, type MatchInput } from "@keepfall/rules";
import { AiPlayer, LineHand, Prey } from "@keepfall/ai";

await RD.init();
const R = RD as unknown as Rapier;
const quiet = { barracks: false, garrison: false, masons: false, gunnery: false, plan: false } as const;
const OURS = Team.Player, THEIRS = Team.Enemy;

/** The nation of rope on our side, another across the field; its harpoon put together already, and the air still. */
const field = (other: NationName, extra: Record<string, unknown> = {}, seed = 5) => {
  const m = new Match(R, layoutFor([NATIONS[other].fort, NATIONS.rope.fort]), { ...nationOptions(seed, [other, "rope"]), ...quiet, ...extra });
  m.world.wind.x = m.world.wind.z = 0;
  const e = LineHand.engineOf(m, OURS)!;
  m.world.reload[e.id] = 0;
  return { m, e };
};
/** A line hand of ours, and everything it has asked for. */
const hire = (m: Match, level: AiLevel, seed = 9, hurt: (emp: number) => number | undefined = () => undefined) => {
  const sent: Array<{ tick: number; input: MatchInput }> = [];
  const h = new LineHand(m, OURS, LineHand.engineOf(m, OURS)!, level, new Rng(seed), (tick, input) => {
    sent.push({ tick, input });
    m.queue(tick, OURS, input);
  }, () => false, hurt);
  return { h, sent, choose: () => (h as unknown as { choose(tick: number): { prey: Prey; id: number } | null }).choose(m.tick) };
};
/** His mind on what he is doing, a steady hand, and no waiting. */
const keen = (name: "squire" | "knight" | "warlord"): AiLevel => ({ ...AI_LEVELS[name], warmup: 0, focus: 1, firstErr: 0, noise: 0, settle: 10, react: 6, think: 20 });
/** What has been told of ropes since the last look. */
const news = (m: Match) => {
  const ev = (m.world as unknown as { events: number[] }).events, out: number[] = [];
  for (let k = 0; k + EVENT_STRIDE <= ev.length; k += EVENT_STRIDE) if (ev[k] === EventKind.Line) out.push(ev[k + 2] % 8);
  ev.length = 0;
  return out;
};

test("a giant who is near comes before a gun, a gun that has hurt us before the keep, and the keep before nothing", () => {
  const { m } = field("graniteborn", { giants: true });
  const gun = m.emplacements.find((e) => e.id >= SLOTS_PER_CASTLE && !e.empty && e.weapon === "longGun")!;
  let hurt: number | undefined = m.tick;
  const { choose } = hire(m, keen("knight"), 9, (emp) => (emp === gun.id ? hurt : undefined));
  // He stands up far behind his own castle: nothing to do with us yet.
  const far = m.world.giants!.send(THEIRS, 1, 0)!;
  for (let t = 0; t < 30; t++) m.step();
  assert.equal(choose()!.prey, Prey.Gun, "the gun that hits us");
  assert.equal(choose()!.id, gun.id);
  far.g.die();
  // Another, half way here down the middle road.
  const way = far.road.way, near = way.findIndex((p) => p.z < -60);
  const tall = m.world.giants!.send(THEIRS, 1, 0, near)!;
  for (let t = 0; t < 60; t++) m.step();
  const k = choose()!;
  assert.equal(k.prey, Prey.Giant, "one of the tall ones, on our side of the field");
  assert.equal(k.id, tall.id);
  tall.g.die();
  for (let t = 0; t < 5; t++) m.step();
  assert.ok(tall.g.mode >= GiantMode.Dead);
  // Nothing of theirs has hurt us for a good while: the keep is what it is here for.
  hurt = undefined;
  for (const e of m.emplacements) if (e.id >= SLOTS_PER_CASTLE && !e.empty) m.world.mounts.knockOut(e.id, OutCause.Shot, -1, m.tick);
  assert.equal(choose()!.prey, Prey.Keep);
  m.free();
});

test("a Knight keeps to what the rope bears and lets it breathe; it never parts; and he lets go once the stone has come", () => {
  // (The Graniteborn's keep is the hardest thing there is to pull at.)
  const { m, e } = field("graniteborn"), { h, sent } = hire(m, keen("knight")), l = m.world.lines!.of(e.id)!;
  let top = 0, gave = 0, home = 0, windsAtHome = false;
  for (let t = 0; t < 60 * 60 && home < 3; t++) {
    h.step(m.tick);
    m.step();
    if (l.pull > top) top = l.pull;
    assert.equal(l.frayed, 0, "not a strand of it has gone");
    for (const n of news(m)) {
      assert.notEqual(n, LineNews.Snaps, "the rope has parted");
      if (n === LineNews.Gives) gave++;
      if (n === LineNews.Home) home++;
    }
    if (l.state === LineState.Coiled && l.heave) windsAtHome = true;
  }
  assert.ok(gave >= 3, `something came out on ${gave} ropes`);
  assert.ok(top > LINE.safe * 0.9 && top <= LINE.safe, `he goes to the edge of it and no further: ${(top / LINE.safe).toFixed(3)}`);
  assert.ok(!windsAtHome, "nobody winds a rope that is home");
  // He sends a word only when it changes, and ends every rope with the last one.
  const hauls = sent.filter((s) => s.input.kind === "haul").map((s) => (s.input as { on: boolean }).on);
  for (let k = 1; k < hauls.length; k++) assert.notEqual(hauls[k], hauls[k - 1], "the same word twice");
  assert.equal(hauls[hauls.length - 1], false);
  m.free();
});

/** A rope that is fast in something that will not come, and how he winds it: the strain of it tick by tick, and when it parted (-1: never). */
const atAnchor = (level: AiLevel, ticks: number, seed = 5) => {
  const { m, e } = field("graniteborn", {}, seed), { h } = hire(m, level, seed), l = m.world.lines!.of(e.id)!, pulls: number[] = [];
  let parted = -1;
  for (let t = 0; t < 60 * 30 && l.state !== LineState.Fast; t++) {
    h.step(m.tick);
    m.step();
  }
  assert.equal(l.state, LineState.Fast);
  for (let t = 0; t < ticks && parted < 0; t++) {
    l.worn = 0;
    h.step(m.tick);
    m.step();
    if (l.state !== LineState.Fast) parted = t;
    else pulls.push(l.pull / LINE.safe);
  }
  m.free();
  return { pulls, parted };
};

test("a Knight lets go before the rope parts, however long it takes; a Warlord goes over the edge and comes back; who holds on loses it", () => {
  const knight = atAnchor(keen("knight"), 60 * 40), edge = Math.max(...knight.pulls);
  assert.equal(knight.parted, -1, "forty seconds, and the rope is whole");
  assert.ok(edge > 0.9 && edge <= 1, `to the edge and no further: ${edge.toFixed(2)}`);
  // (It breathes: the strain goes down and up again, more than once.)
  let turns = 0, up = true;
  for (let k = 1; k < knight.pulls.length; k++) {
    const rises = knight.pulls[k] > knight.pulls[k - 1];
    if (rises !== up) turns++;
    up = rises;
  }
  assert.ok(turns >= 6, `it went up and down ${turns} times`);
  const warlord = atAnchor(keen("warlord"), 60 * 40);
  assert.ok(Math.max(...warlord.pulls) > 1.02, `a Warlord goes over it: ${Math.max(...warlord.pulls).toFixed(2)}`);
  assert.equal(warlord.parted, -1, "and does not lose it");
  const squire = keen("squire"), greedy = atAnchor({ ...squire, winch: { ...squire.winch, greedy: 1, timid: 0, brisk: true } }, 60 * 40), timid = atAnchor({ ...squire, winch: { ...squire.winch, greedy: 0, timid: 1, brisk: true } }, 60 * 40);
  assert.ok(greedy.parted > 60 * 3, `whoever holds on loses it after ${(greedy.parted / 60).toFixed(1)} s`);
  assert.ok(timid.parted < 0 && Math.max(...timid.pulls) < 0.6, "and whoever lets go at once never pulls hard");
});

test("one course of the keep after another: darts go where least is left to do, and not into loose stones", () => {
  const { m } = field("ashwright"), { h } = hire(m, keen("knight"), 3), k = structureList(m.world.castle.layout)[keepStructure(THEIRS)], before = m.world.statics!.status(k.index).holds;
  for (let t = 0; t < 60 * 170 && !m.result; t++) {
    h.step(m.tick);
    m.step();
  }
  const holds = m.world.statics!.status(k.index).holds;
  assert.ok(before === 1 && holds < 0.8, `after ${h.cast[Prey.Keep]} darts at it in under three minutes the keep holds ${holds.toFixed(2)}`);
  m.free();
});

test("one pair of hands: while he lays, or winds, nothing else of his fires; then he is back at his springald. And he wants no magazine", () => {
  const m = new Match(R, layoutFor([NATIONS.ashwright.fort, NATIONS.rope.fort]), { ...nationOptions(7, ["ashwright", "rope"]), barracks: false });
  const ai = new AiPlayer(m, OURS, "knight", 7), fires: string[] = [];
  m.gold[OURS] = 3000;
  m.onInput = (_tick, team, input) => {
    if (team !== OURS || input.kind !== "fire") return;
    const w = m.emplacements[input.emplacement].weapon;
    fires.push(w);
    if (w !== "harpoon") assert.ok(!ai.line!.at, `a ${w} was fired while he was at the harpoon`);
  };
  for (let t = 0; t < 60 * 100 && !m.result; t++) {
    ai.step();
    m.step();
  }
  assert.ok(fires.filter((w) => w === "harpoon").length >= 3, `darts: ${fires.filter((w) => w === "harpoon").length}`);
  assert.ok(fires.filter((w) => w === "springald").length >= 3, `bolts: ${fires.filter((w) => w === "springald").length}`);
  const st = m.world.structures!, kinds = PLOTS.map((_, p) => st.slot(OURS, p)).filter((s) => s.state !== PlotState.Empty).map((s) => BUILDING_KINDS[s.kind]);
  assert.ok(!kinds.includes("magazine") && !kinds.includes("mill"), `he has built ${kinds.join(", ")}`);
  assert.ok(kinds.length >= 2, "with three thousand gold he has built something");
  m.free();
});
