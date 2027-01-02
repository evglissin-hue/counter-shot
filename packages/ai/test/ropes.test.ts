// Phase 5, 5.5: what the captains of the other nations do about the nation of rope: a shot through a rope that is fast in their keep, a
// ball for the harpoon on its meadow, and hot shot for a castle of logs, as soon as there is somebody to make it.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { AI_LEVELS, layoutFor, NATIONS, SLOTS_PER_CASTLE, type AiLevel, type BuildingKind, type Difficulty } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, LineNews, LineState, solveAim, Spin, type Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team, type MatchInput } from "@keepfall/rules";
import { AiPlayer, AIM_GROUPS, LineHand } from "@keepfall/ai";

await RD.init();
const R = RD as unknown as Rapier;
const OURS = Team.Player, THEIRS = Team.Enemy, layout = layoutFor([NATIONS.ashwright.fort, NATIONS.rope.fort]);

/** The Ashwright across the field, with a captain; the nation of rope on our side with nobody, and its harpoon ready. */
const field = (who: Difficulty, level: Partial<AiLevel>, seed: number, built: BuildingKind[] = ["barracks"]) => {
  const m = new Match(R, layout, { ...nationOptions(seed, ["ashwright", "rope"]), barracks: false, garrison: false, masons: false, gunnery: false, startBuildings: [built.map((kind, k) => ({ plot: [0, 3, 4, 6][k], kind })), [{ plot: 0, kind: "barracks" }]] });
  const ai = new AiPlayer(m, THEIRS, who, seed, { plan: [], level: { warmup: 0, ...level } }), e = LineHand.engineOf(m, OURS)!;
  m.world.reload[e.id] = 0;
  return { m, ai, e, l: m.world.lines!.of(e.id)! };
};

/** So many darts into the front of their keep, each of which would hold for eight seconds: how many of the ropes were cut. */
const cuts = (who: Difficulty, darts: number, seed = 4) => {
  const { m, ai, e, l } = field(who, {}, seed), ev = (m.world as unknown as { events: number[] }).events;
  let cut = 0, fast = 0, since = 0;
  for (let t = 0; t < 60 * 20 * darts && fast < darts + 1; t++) {
    if (l.state === LineState.Coiled && m.world.reload[e.id] > 30) m.world.reload[e.id] = 30;
    if (l.state === LineState.Coiled && m.world.reload[e.id] === 0) {
      if (fast === darts) break;
      const s = solveAim(e, [-2.5, 2.5, 0][fast % 3], 11, -1, { x: m.world.wind.x, z: m.world.wind.z, read: 1 })!;
      m.queue(m.tick, OURS, { kind: "fire", emplacement: e.id, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
    }
    // (It is nobody's business here what gives: it holds, and then it is let go.)
    if (l.state === LineState.Fast && ++since < 60 * 8) l.worn = l.frayed = 0;
    ai.step();
    m.step();
    for (let k = 0; k + EVENT_STRIDE <= ev.length; k += EVENT_STRIDE) if (ev[k] === EventKind.Line) {
      if (ev[k + 2] % 8 === LineNews.Fast) {
        fast++;
        since = 0;
      }
      if (ev[k + 2] % 8 === LineNews.Cut) cut++;
    }
    ev.length = 0;
  }
  const shots = ai.gunner.byAim[AIM_GROUPS.indexOf("rope")];
  m.free();
  return { cut, fast, shots };
};

test("a Warlord shoots at the ropes in his keep, and is through most of them; a Squire does not think of it", () => {
  const w = cuts("warlord", 5), s = cuts("squire", 3);
  assert.ok(w.shots >= 3, `${w.shots} shots at ${w.fast} ropes`);
  assert.ok(w.cut >= 2, `${w.cut} of ${w.fast} were cut`);
  assert.equal(s.shots, 0);
  assert.ok(AI_LEVELS.squire.timber.cuts === 0 && AI_LEVELS.knight.timber.cuts < AI_LEVELS.warlord.timber.cuts);
});

test("the harpoon on its meadow is worth a ball", () => {
  const { m, ai, e } = field("knight", { timber: { burns: 0, cuts: 0, engine: 1 }, firstErr: 0.004, noise: 0.002 }, 6);
  let down = false;
  for (let t = 0; t < 60 * 60 && !down; t++) {
    ai.step();
    m.step();
    if (!m.world.mounts.up(e.id)) down = true;
  }
  assert.ok(down, "it has been knocked over within the minute");
  m.free();
});

test("with a foundry a Knight fires hot shot at a castle of logs, and some of it burns; without one he cannot", () => {
  const trial = (built: BuildingKind[]) => {
    const { m, ai } = field("knight", { timber: { burns: 1, cuts: 0, engine: 0 } }, 8, built), hot: MatchInput[] = [];
    m.onInput = (_t, team, input) => {
      if (team === THEIRS && input.kind === "fire" && input.round === 1) hot.push(input);
    };
    for (let t = 0; t < 60 * 45 && !m.result; t++) {
      ai.step();
      m.step();
    }
    const lit = m.world.fire!.lit[OURS];
    m.free();
    return { hot, lit };
  };
  const hot = trial(["barracks", "foundry"]), cold = trial(["barracks"]);
  assert.ok(hot.hot.length >= 2 && hot.hot.every((i) => i.kind === "fire" && i.emplacement === SLOTS_PER_CASTLE), `${hot.hot.length} hot shots`);
  assert.ok(hot.lit > 5, `${hot.lit} pieces were lit`);
  assert.equal(cold.hot.length, 0);
});
