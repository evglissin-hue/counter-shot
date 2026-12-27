// The AI with more gold than its plan has use for (5.7): it hires, a giant where its nation has them; a Squire forgets.
import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, HIRE, layoutFor, NATIONS } from "@keepfall/content";
import type { Rapier } from "@keepfall/sim";
import { Match, nationOptions } from "@keepfall/rules";
import { AiPlayer } from "@keepfall/ai";

await RD.init();
const R = RD as unknown as Rapier;

/** A minute and a half with so much gold and nothing on its plan. */
function rich(level: "squire" | "knight", gold: number) {
  const m = new Match(R, buildLayout(1, GAME_LAYOUT), { seed: 4, plan: false });
  const ai = new AiPlayer(m, 0, level, 4, { plan: [] });
  m.gold[0] = gold;
  for (let i = 0; i < 90 * 60 && !m.result; i++) {
    ai.step();
    m.step();
  }
  const out = { hired: m.hired[0], gold: m.gold[0], spent: m.spent[0] };
  m.free();
  return out;
}

test("a Knight with everything on his plan done hires as fast as he may; a Squire forgets he has gold", () => {
  const k = rich("knight", 2000);
  assert.ok(k.hired >= 3 && k.hired <= 5, `${k.hired} hired in a minute and a half`);
  assert.ok(k.spent >= k.hired * HIRE.price.company);
  assert.equal(rich("squire", 2000).hired, 0);
});

test("where the match will have none of it, its plan goes on meanwhile", () => {
  // (No companies march here, so nobody can be hired; the gold would have had it ask for ever and build nothing.)
  const m = new Match(R, buildLayout(1, GAME_LAYOUT), { seed: 6, plan: false, barracks: false });
  const ai = new AiPlayer(m, 1, "knight", 6);
  m.gold[1] = 5000;
  for (let i = 0; i < 40 * 60; i++) {
    ai.step();
    m.step();
  }
  assert.equal(m.hired[1], 0);
  assert.ok(m.applied.filter((x) => x[1] === 1).length >= 2, m.applied.map((x) => x[2]).join(", "));
  m.free();
});

test("the army's nation asks for giants first", () => {
  const m = new Match(R, layoutFor([NATIONS.graniteborn.fort, NATIONS.ashwright.fort]), nationOptions(4, ["graniteborn", "ashwright"]));
  const ai = new AiPlayer(m, 0, "knight", 4, { plan: [] });
  m.gold[0] = 1500;
  let most = 0;
  for (let i = 0; i < 60 * 60 && !m.result; i++) {
    ai.step();
    m.step();
    most = Math.max(most, m.world.giants!.alive(0));
  }
  assert.ok(m.hired[0] >= 2 && m.world.giants!.sent[0] > m.hired[0] - 1 && most <= HIRE.tall, `${m.hired[0]} hired, ${m.world.giants!.sent[0]} giants sent, ${most} at once`);
  m.free();
});
