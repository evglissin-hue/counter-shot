import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, marchSiege, plotCentre, ROUNDS, structureList, tinder, type SiegeRules } from "@keepfall/content";
import { MinionState, solveAim, Spin, type Rapier } from "@keepfall/sim";
import { Match, siegeOptions, Team } from "@keepfall/rules";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const list = structureList(layout);

function begin(id: string, over: Partial<SiegeRules> = {}, seed = 1): Match {
  return new Match(R, layout, siegeOptions({ ...marchSiege(id)!.rules, ...over }, seed, layout));
}
function shoot(m: Match, slot: number, x: number, y: number, z: number) {
  const a = solveAim(m.emplacements[slot], x, y, z);
  assert.ok(a, `slot ${slot} reaches ${x}, ${y}, ${z}`);
  m.queue(m.tick, Team.Player, { kind: "man", emplacement: slot });
  m.queue(m.tick, Team.Player, { kind: "fire", emplacement: slot, yaw: a.yaw, pitch: a.pitch, charge: a.charge, fuse: 0, spin: Spin.None });
}

/** The toll tower as its order asks: a ball at the foot of each front tower. */
function toll(): Match {
  const m = begin("toll");
  for (let i = 0; i < 60 * 40 && !m.result; i++) {
    if (i % 240 === 60) {
      const t = [1, 2].map((k) => list[k]).find((d) => d.stones.filter((id) => !m.world.castle.dynamic[id]).length > d.stones.length * 0.45);
      if (t) shoot(m, 0, t.cx, 2, t.cz - 3.4);
    }
    m.step();
  }
  return m;
}

test("the toll tower: both front towers down win it, with the honours told apart, and it plays the same twice", () => {
  const a = toll(), b = toll();
  assert.ok(a.result, "it ended");
  assert.equal(a.result.winner, Team.Player);
  assert.equal(a.result.reason, "goal");
  assert.equal(a.siege!.done, 2);
  assert.deepEqual(a.siege!.honours.slice(0, 2), [1, 1], "few shots, quickly");
  assert.deepEqual(a.hash(), b.hash());
  a.free();
  b.free();
});

test("a ruined castle stands as it is left: nothing more falls while nobody shoots", () => {
  const m = begin("toll");
  const down = m.masonryDown(0);
  assert.ok(down > 100, "the ruin is there from the first tick");
  for (let i = 0; i < 180; i++) m.step();
  assert.ok(m.masonryDown(0) - down <= 4, `${m.masonryDown(0) - down} pieces fell by themselves`);
  assert.equal(m.siege!.done, 0, "a ruined tower is nobody's prize");
  m.free();
});

test("holding out: still standing when the bell rings wins, and the script's companies come on time", () => {
  const m = begin("ford", { goal: { kind: "hold", seconds: 5 } });
  let sent = 0;
  for (let i = 0; i < 60 * 8 && !m.result; i++) {
    m.step();
    if (i === 60 * 3) sent = m.waves[Team.Enemy];
  }
  assert.equal(sent, 1);
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Player, "goal"]);
  // What must be reached and was not is lost; what must not break and did not is won.
  assert.deepEqual(m.siege!.honours, [1, -1, -1]);
  m.free();
});

test("the powder house: a shell in the yard sets the magazine off, and that is the end of it", () => {
  const m = begin("powder");
  const p = plotCentre(0, 5);
  // The wind carries a shell off a still-air lay: a gunner walks his shells about until one tells.
  const walk = [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5], [2.5, 2.5], [-2.5, -2.5], [5, 0], [-5, 0], [0, 5], [0, -5]];
  let shots = 0;
  for (let i = 0; i < 60 * 150 && !m.result; i++) {
    if (i >= 60 && m.world.reload[1] <= 0) {
      const [dx, dz] = walk[shots++ % walk.length];
      shoot(m, 1, p.x + dx, 1.5, p.z + dz);
      m.step();
    }
    m.step();
  }
  console.log("powder house", m.result, "shells", shots);
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Player, "goal"]);
  m.free();
});

test("a match without a siege knows nothing of one", () => {
  const m = new Match(R, layout, { seed: 3 });
  assert.equal(m.siege, null);
  m.free();
});

// ---- the dry year (3.7) -------------------------------------------------------------------

const timberOf = (m: Match, pick: (s: (typeof layout.stones)[number]) => boolean) => layout.stones.filter((s) => pick(s) && tinder(s) !== null && !m.world.castle.shattered[s.id]).map((s) => s.id);
/** Set pieces alight with next to nothing left in them, so that a test need not sit and watch them burn. */
function flash(m: Match, ids: number[]) {
  const F = m.world.fire!, wood = layout.stones.filter((s) => tinder(s) !== null).map((s) => s.id);
  for (const id of ids) {
    F.light(id, 100);
    F.fuel[wood.indexOf(id)] = 2;
  }
}

test("the timber yard: his burnt timbers are counted and forty-five of them win it; his gate burnt open is an honour, and ours burning is nothing to it", () => {
  const m = begin("timber");
  assert.deepEqual([m.siege!.done, m.siege!.need], [0, 45]);
  const gallery = timberOf(m, (s) => s.part === "gallery" && s.castle === 0);
  assert.equal(gallery.length, 80);
  flash(m, timberOf(m, (s) => s.castle === 1 && s.plot === 0).slice(0, 5));
  flash(m, gallery.slice(0, 20));
  for (let i = 0; i < 90; i++) m.step();
  assert.ok(m.siege!.done >= 12 && m.siege!.done <= 20, `${m.siege!.done} of the 20 lit (a floor chars first)`);
  assert.equal(m.siege!.need - m.siege!.done > 0, true, "not won yet");
  flash(m, timberOf(m, (s) => s.part === "gate" && s.castle === 0));
  for (let i = 0; i < 60; i++) m.step();
  assert.equal(m.siege!.honours[2], 1, "the gate is burnt");
  flash(m, gallery.slice(20));
  for (let i = 0; i < 240 && !m.result; i++) m.step();
  assert.deepEqual([m.result?.winner, m.result?.reason], [Team.Player, "goal"]);
  assert.deepEqual(m.siege!.honours, [1, 1, 1]);
  m.free();
});

test("ninepins: his men are counted as they fall, and the best ball is remembered; his bridges are sound", () => {
  const m = begin("ninepins");
  let shots = 0;
  for (let i = 0; i < 60 * 52; i++) {
    const men = m.world.minions.list.filter((x) => x.team === 0 && x.wave >= 0 && x.state === MinionState.Upright && x.z > -48);
    if (men.length >= 6 && m.world.reload[0] <= 0) {
      const front = Math.min(...men.map((x) => x.z)), x = men.reduce((s, q) => s + q.x, 0) / men.length;
      if (front < -26 && front > -46) {
        shoot(m, 0, x, 0, front - 9);
        shots++;
        m.step();
      }
    }
    m.step();
  }
  assert.ok(shots >= 3, `${shots} shots`);
  assert.ok(m.siege!.done >= 4, `${m.siege!.done} down`);
  assert.ok(m.economy.ball[1] >= 2 && m.economy.ball[0] === 0, `${m.economy.ball[1]} with one ball`);
  assert.ok(m.siege!.done >= m.economy.ball[1]);
  for (const b of layout.bridges) for (let id = b.first; id < b.first + b.count; id++) assert.equal(m.world.castle.dynamic[id], 0, "the road over the water holds");
  m.free();
});

test("the other round: it takes two charges and two seconds more, a box that cannot pay fires the ordinary one, and nonsense is refused", () => {
  const m = new Match(R, layout, { seed: 5, barracks: false, plan: false, masons: false, startBuildings: [[], [{ plot: 0, kind: "barracks" }, { plot: 3, kind: "foundry" }, { plot: 5, kind: "magazine" }]] });
  for (let i = 0; i < 30; i++) m.step();
  const fire = (round: unknown) => ({ kind: "fire", emplacement: 0, yaw: 0, pitch: 0.02, charge: 1, fuse: 0, spin: Spin.None, round }) as never;
  for (const bad of [3, -1, 0.5, "1", null, NaN]) m.queue(m.tick, Team.Player, fire(bad));
  m.step();
  assert.deepEqual(m.shots, [0, 0], "nonsense is refused whole");
  // (Its box is its own business: a test may look in and take some out.)
  const boxes = (m.world.carriers as unknown as { boxes: number[] }).boxes, full = boxes[0];
  m.queue(m.tick, Team.Player, fire(0));
  m.step();
  const cost = full - boxes[0], reload = m.world.reload[0];
  assert.ok(cost > 0 && reload > 0);
  while (m.world.reload[0] > 0) m.step();
  boxes[0] = full;
  m.queue(m.tick, Team.Player, fire(1));
  m.step();
  assert.equal(full - boxes[0], cost + ROUNDS.longGun![0].powder);
  assert.equal(m.world.reload[0], reload + ROUNDS.longGun![0].reload);
  while (m.world.reload[0] > 0) m.step();
  boxes[0] = cost + 1;
  m.queue(m.tick, Team.Player, fire(1));
  m.step();
  assert.deepEqual([boxes[0], m.world.reload[0], m.shots[1]], [1, reload, 3], "cold iron, for want of powder to heat it by");
  m.free();
});
