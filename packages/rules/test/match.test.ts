import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, GARRISON, holdMarker, MATCH, PAY, ROUTE_NAMES, Unit, WAVES } from "@keepfall/content";
import { MinionState, Order, Role, Spin, type Rapier } from "@keepfall/sim";
import { Match, MATCH_HASH, runMatchSession, runWaveMatch, Team, WAVE_MATCH_HASH } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;

const layout = buildLayout(1, GAME_LAYOUT);

test("both keeps earn gold on the match clock: all a castle gets, or the lesser part of it where the rest comes by road", () => {
  for (const pay of [false, true]) {
    const m = new Match(R, layout, { seed: 3, pay });
    for (let i = 0; i < 10 * 60; i++) m.step();
    const want = MATCH.startGold + 10 * (pay ? PAY.keep : MATCH.keepIncome);
    assert.deepEqual(m.gold, [want, want]);
    assert.equal(m.result, null);
    m.free();
  }
});

test("a team fires only its own emplacements, and only after they reload", () => {
  const m = new Match(R, layout, { seed: 3 });
  const shot = { kind: "fire" as const, emplacement: 0, yaw: 0, pitch: 0.03, charge: 1, fuse: 0, spin: Spin.None };
  m.queue(5, Team.Enemy, shot);
  m.queue(6, Team.Player, shot);
  m.queue(7, Team.Player, shot);
  for (let i = 0; i < 20; i++) m.step();
  assert.deepEqual(m.shots, [0, 1]);
  m.free();
});

test("the scripted match: long gun hits and shells down the sturdy enemy keep win it, and nothing counts after the end", () => {
  const a = runMatchSession(R);
  const b = runMatchSession(R);
  assert.deepEqual(a.hash, b.hash);
  console.log("match hash", a.hash, "result", a.result, "gold", a.gold, "shots", a.shots);
  assert.ok(a.result, "the match ended");
  assert.equal(a.result.winner, Team.Player);
  assert.equal(a.result.reason, "keep");
  // 3.4: the long gun's hits just under the banner's floor cut the keep there too; it falls by its floors or by that cut.
  // 3.5: the first shell brings down the signal mast on the enemy keep's roof; the script was written again on 3.5's tree, merged with the banner rule and the budget.
  // 3.6: written again with the household in the keep (its crews are figures on the walls and the keep's roof, the signaller beside the mast).
  // 3.7: written again on fire's tree (the galleries' pieces moved castle 1's stones along the list, and with them who falls on whom): four shots fewer.
  // Phase 5: written again for round shot that falls (it comes down on the floors as well as against them): seven shots fewer.
  // 5.1: and for a banner that stands up on the next floor when its own goes (it used to fall over, and could roll out through the breach): seven shots more.
  // 5.2: and on the new ground, with another wind: eight more for the last floor.
  // 5.7: written again for a keep that no longer comes apart by itself, with shells laid on boards that still stand: as many shots as before.
  // 5.8: and for balls that always bring something down, held off for a wind that matters: twelve shots fewer.
  // 5.9: and for a keep a little harder, at five marks in turn and not three (a ball through a hole does little): nine shots more.
  assert.ok(a.result.tick > 4845 && a.result.tick < 5075, `won at tick ${a.result.tick}, after the last shot`);
  assert.deepEqual(a.shots, [0, 28], "the shell and the shot after the end and the enemy's borrowed gun were refused");
  const incomeTicks = Math.floor((a.result.tick + 1) / MATCH.incomeEvery);
  // (5.2: and one wagon has come home on each side.)
  const income = incomeTicks * PAY.keep + PAY.gold;
  assert.equal(a.earned[0], income, "the enemy earned its keep's income and its pay and nothing more, and income stops at the end");
  // M3: the player's shots brought enemy keep masonry down and struck the keep itself: both pay.
  assert.ok(a.earned[1] > income + 30, `the player earned ${a.earned[1] - income} gold besides income`);
  assert.deepEqual([a.gold[0] + a.spent[0], a.gold[1] + a.spent[1]], [MATCH.startGold + a.earned[0], MATCH.startGold + a.earned[1]], "what was not earned was not spent");
  // Nothing to build, no masons: the enemy spends nothing in this match.
  assert.equal(a.spent[0], 0);
  assert.deepEqual(a.hash, MATCH_HASH);
});

test("barracks send a wave every 25 seconds down each team's route; orders and routes reach the waves", () => {
  const m = new Match(R, layout, { seed: 3 });
  m.queue(10, Team.Player, { kind: "route", route: "right" });
  m.queue(10, Team.Enemy, { kind: "man", emplacement: 1 }); // the player's mortar: refused
  m.queue(20, Team.Player, { kind: "order", order: Order.Hold });
  for (let i = 0; i < WAVES.first + 1; i++) m.step();
  assert.deepEqual(m.waves, [1, 1]);
  assert.equal(m.manned[0], -1, "the enemy cannot ride the player's gun");
  assert.equal(m.army.order[1], Order.Hold);
  const player = m.world.minions.list.filter((x) => x.team === Team.Player && x.wave >= 0 && x.role === Role.March);
  assert.equal(player.length, WAVES.size);
  for (const x of player) assert.equal(ROUTE_NAMES[x.route], "right");
  assert.equal(m.nextWaveIn(), WAVES.every - 1);
  for (let i = 0; i < WAVES.every; i++) m.step();
  assert.deepEqual(m.waves, [2, 2]);
  m.free();
});

test("the army pass: a route input moves the team's waves out that have not crossed (holding on the left as in the guided setup, they walk to the centre marker); a barracks' own route does not", () => {
  // The guided setup's player side (orders and routes): your waves hold on the left flank. The enemy holds too, so nobody meets.
  const m = new Match(R, layout, { seed: 3, plan: false, rotate: false, gunnery: false, masons: false, orders: [Order.Hold, Order.Hold], routes: ["centre", "left"] });
  const left = holdMarker(Team.Player, "left"), centre = holdMarker(Team.Player, "centre");
  const near = (x: { x: number; z: number }, p: { x: number; z: number }, r: number) => Math.hypot(x.x - p.x, x.z - p.z) < r;
  while (m.tick < 60 * 60) m.step();
  const out = m.world.minions.list.filter((x) => x.team === Team.Player && x.state === MinionState.Upright && x.role === Role.March);
  assert.ok(out.length >= 16, `${out.length} of the player's men out`);
  const first = out.filter((x) => x.wave === out[0].wave);
  assert.ok(first.every((x) => near(x, left, 7)), "the first wave holds at the left marker");
  // A barracks' own route (the AI's per-plot input) is for its next waves only.
  m.queue(m.tick, Team.Player, { kind: "barracks", plot: 0, route: "right" });
  m.step();
  for (const x of out) assert.equal(ROUTE_NAMES[x.route], "left");
  m.queue(m.tick, Team.Player, { kind: "route", route: "centre" });
  m.step();
  for (const x of out) assert.equal(ROUTE_NAMES[x.route], "centre", `man ${x.id} of wave ${x.wave} takes the centre road`);
  for (let i = 0; i < 60 * 60; i++) m.step();
  const pikes = out.filter((x) => x.state === MinionState.Upright && x.unit === Unit.Pikeman);
  const there = pikes.filter((x) => near(x, centre, 7));
  assert.ok(there.length >= pikes.length - 1, `${there.length} of ${pikes.length} pikemen hold at the centre marker 60 s later: ${pikes.filter((x) => !near(x, centre, 7)).map((x) => `(${x.x.toFixed(0)}, ${x.z.toFixed(0)})`).join(" ")}`);
  m.free();
});

test("weapons nobody mans fire at enemy minions coming at their walls; the one you ride does not", () => {
  const m = new Match(R, layout, { seed: 3 });
  m.queue(0, Team.Player, { kind: "man", emplacement: 0 }); // the player rides the long gun
  // An enemy wave already across the stream, 35 m from the player's gate.
  m.army.spawnWave(Team.Enemy, 1, 8, { x: 0, z: -97 });
  for (let i = 0; i < 12 * 60; i++) m.step();
  assert.ok(m.autoShots[Team.Player] > 0, `the player's unmanned guns fired ${m.autoShots[Team.Player]} times`);
  assert.equal(m.autoShots[Team.Enemy], 0, "the enemy's guns had nothing in reach");
  assert.equal(m.shots[Team.Player], 0, "the player fired nothing by hand");
  assert.equal(m.guns[0].target, -1, "the long gun is manned: it lays on nothing");
  const down = m.world.minions.list.filter((x) => x.team === Team.Enemy && x.state !== MinionState.Upright).length;
  assert.ok(down > 0, `${down} of the enemy wave knocked down`);
  m.free();
});

test("M6: a team's guns nobody mans can be kept off (the guided match's tutor, whose crews are not at its guns); the other side's still fire", () => {
  const m = new Match(R, layout, { seed: 3, gunnery: [false, true] });
  // A wave of each side 35 m from the other's gate.
  m.army.spawnWave(Team.Enemy, 1, 8, { x: 0, z: -97 });
  m.army.spawnWave(Team.Player, 1, 8, { x: 0, z: -53 });
  for (let i = 0; i < 12 * 60; i++) m.step();
  assert.ok(m.autoShots[Team.Player] > 0, `the player's unmanned guns fired ${m.autoShots[Team.Player]} times`);
  assert.equal(m.autoShots[Team.Enemy], 0, "the enemy's crews are not at its guns");
  m.free();
});

test("M6 (match rules version 8): at the cap on men standing a castle still tops up its garrison, and a wave musters inside when the enemy is in", () => {
  const m = new Match(R, layout, { seed: 5, plan: false, gunnery: false, masons: false, orders: [Order.Hold, Order.Hold] });
  // The player's men wait out in the field up to the cap, and two of its garrison are knocked down.
  while (m.army.standing(Team.Player) < WAVES.maxStanding) m.army.spawnWave(Team.Player, 0, 8, { x: 45, z: -95 });
  const field = () => m.world.minions.list.filter((x) => x.team === Team.Player && x.state === MinionState.Upright && x.role === Role.March).length;
  const out = field();
  for (const g of m.world.minions.list.filter((x) => x.team === Team.Player && x.role === Role.Garrison).slice(0, 2)) {
    m.world.minions.knock({ minion: g.id, vx: 0, vy: 0, vz: 0, extra: 0, px: g.x, py: g.y + 1, pz: g.z }, m.tick);
  }
  assert.equal(m.army.garrisonCount(Team.Player), GARRISON.size - 2);
  for (let i = 0; i <= WAVES.first; i++) m.step();
  assert.equal(m.army.garrisonCount(Team.Player), GARRISON.size, "the garrison is whole again at the cap");
  assert.equal(field(), out, "no marching wave at the cap");
  // Enemy men in its courtyard as the next wave is due: it musters inside to defend, cap or not.
  while (m.tick < WAVES.first + WAVES.every - 3) m.step();
  const before = m.army.standing(Team.Player);
  m.army.spawnWave(Team.Enemy, 1, 6, { x: 0, z: -141 });
  for (let i = 0; i < 6; i++) m.step();
  assert.ok(m.army.standing(Team.Player) >= before + 6, `a wave mustered inside at the cap (${m.army.standing(Team.Player) - before} more men)`);
  m.free();
});

test("unmanned guns thin a wave on its way in, but most of it reaches the gate (the gunner's own shots decide)", () => {
  const m = new Match(R, layout, { seed: 1, barracks: false });
  m.queue(0, Team.Player, { kind: "man", emplacement: -1 }); // in the overview: every gun fires on its own (the mortar never does)
  m.army.spawnWave(Team.Enemy, 1, 8, { x: 0, z: -84 });
  let reached = 0;
  for (let i = 0; i < 40 * 60 && !reached; i++) {
    m.step();
    const up = m.world.minions.list.filter((x) => x.team === Team.Enemy && x.state === MinionState.Upright && x.role === Role.March);
    if (up.some((x) => x.action === 3)) reached = up.length;
  }
  assert.ok(m.autoShots[Team.Player] >= 3, `${m.autoShots[Team.Player]} unmanned shots`);
  assert.ok(reached >= 3 && reached < 8, `${reached} of 8 reached the gate`);
  m.free();
});

test("the wave match: both barracks, orders, a breach and unmanned guns replay to their pinned hash", () => {
  const a = runWaveMatch(R);
  console.log("wave match hash", a.hash, "waves", a.waves, "standing", a.standing, "fallen", a.fallen, "shots", a.shots, "auto", a.autoShots);
  assert.equal(a.result, null);
  // M3: the breach west of the enemy gate may spray the enemy's barracks behind it: then it misses a wave while it is rebuilt.
  assert.equal(a.waves[1], 3);
  assert.ok(a.waves[0] >= 2 && a.waves[0] <= 3, `the enemy sent ${a.waves[0]} waves`);
  assert.ok(a.spent[0] > 0, "the enemy paid for repairs (and any rebuilding)");
  assert.deepEqual(a.shots, [0, 4], "four shots by hand: down the road, one marked, and two at the wall");
  assert.ok(a.autoShots[1] > 0, "3.2: the player's guns nobody mans fired on the marked road (before marks they never fired in this match)");
  // 3.5: without a spotter's tower a mark serves only its own gun, so the player's unmanned guns thin the wave better and may lose no pikemen.
  assert.ok(a.fallen[0] > 0, "the enemy lost pikemen");
  assert.deepEqual(a.hash, WAVE_MATCH_HASH);
});
