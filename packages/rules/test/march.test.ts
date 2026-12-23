import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, marchSiege, plotCentre, structureList, type SiegeRules } from "@keepfall/content";
import { solveAim, Spin, type Rapier } from "@keepfall/sim";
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
