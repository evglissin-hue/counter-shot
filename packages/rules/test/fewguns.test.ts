// Few guns, and each of them another thing (the owner, December 28: "maybe up to 4 or 5 max active guns per castle").
import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, EVERY_SIEGE, GAME_LAYOUT, GUNS_MOST, HILL_SLOT, layoutFor, NATION_NAMES, NATIONS, PURSE, PURSE_LINES, SLOTS_PER_CASTLE, type NationName } from "@keepfall/content";
import type { Rapier } from "@keepfall/sim";
import { Match, nationOptions, nationPlaces, Team } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;
const nations = (a: NationName, b: NationName) => new Match(R, layoutFor([NATIONS[a].fort, NATIONS[b].fort]), nationOptions(5, [a, b]));

test("a nation has its guns and no more are for sale, however much gold there is; the hill's is one of the five", () => {
  for (const [a, b] of [["graniteborn", "ashwright"], ["ashwright", "graniteborn"]] as const) {
    const m = nations(a, b);
    const armed = () => m.emplacements.filter((e) => !e.empty).map((e) => e.id).join();
    const had = armed();
    m.gold[0] = m.gold[1] = 5000;
    for (let id = 0; id < 2 * SLOTS_PER_CASTLE; id++) for (const weapon of ["longGun", "mortar", "chainShot", "swivel", "catapult"] as const) m.queue(m.tick, id < SLOTS_PER_CASTLE ? Team.Player : Team.Enemy, { kind: "buy", emplacement: id, weapon });
    for (let i = 0; i < 5; i++) m.step();
    assert.equal(armed(), had, "nothing was sold");
    for (const [team, n] of [[Team.Enemy, a], [Team.Player, b]] as const) {
      // (An engine that is still being put together is one of them; the garrison's own is not.)
      const mine = NATIONS[n].guns.filter((g, i) => g && !NATIONS[n].garrison.includes(i)).length + (NATIONS[n].giants.every ? 1 : 0);
      assert.ok(mine <= GUNS_MOST && NATIONS[n].guns[HILL_SLOT], `${n}: ${mine}`);
      assert.ok(m.estate.guns(team) <= GUNS_MOST, `${n}: ${m.estate.guns(team)}`);
    }
    m.free();
  }
});

test("where a place is for sale, whoever has five guns buys no sixth", () => {
  const m = new Match(R, buildLayout(1, GAME_LAYOUT), { seed: 3, barracks: false, plan: false, pay: false });
  m.gold[1] = 5000;
  assert.equal(m.estate.guns(Team.Player), 4);
  m.queue(m.tick, Team.Player, { kind: "buy", emplacement: 4, weapon: "swivel" });
  m.step();
  m.step();
  assert.equal(m.estate.guns(Team.Player), GUNS_MOST);
  const gold = m.gold[1];
  for (const [emplacement, weapon] of [[5, "swivel"], [6, "longGun"], [7, "mortar"]] as const) m.queue(m.tick, Team.Player, { kind: "buy", emplacement, weapon });
  m.step();
  m.step();
  assert.equal(m.estate.guns(Team.Player), GUNS_MOST);
  assert.ok(m.gold[1] >= gold, "and nothing is paid for what is not had");
  m.free();
});

test("no plan and no purse sets out to buy what it cannot have", () => {
  for (const n of NATION_NAMES) {
    for (const plan of Object.values(NATIONS[n].plans ?? {})) assert.ok(!plan.some((s) => s.kind === "buy"), n);
    for (const line of PURSE_LINES) assert.ok(!NATIONS[n].purse[line].some((w) => "gun" in w), `${n}, ${line}`);
    assert.ok(nationPlaces([n, n]).every((e) => !e.empty || !e.allowed?.length), n);
  }
  for (const line of PURSE_LINES) assert.ok(!PURSE[line].some((w) => "gun" in w), line);
  for (const s of EVERY_SIEGE) for (const side of s.rules.guns) assert.ok(side.filter(Boolean).length <= GUNS_MOST, s.id);
});
