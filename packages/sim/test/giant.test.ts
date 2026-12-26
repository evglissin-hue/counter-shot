// Phase 5, 5.4: the giant, a trial. A ragdoll with muscles, eight metres tall: he walks where he is sent and stands there, goes
// down on a knee when a ball takes his leg and falls at the second, comes down on a wall like a tower, takes one apart with his
// hands, treads men down, and does it all twice the same.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, GIANT_HURT, Joints, Limb } from "@keepfall/content";
import { hashBytes } from "@keepfall/core";
import { Giant, GiantMode, SandboxSim, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);

/** A flat field and he. */
function field() {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  world.numSolverIterations = 4;
  world.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0).setFriction(0.85));
  const g = new Giant(R, world, { heightAt: () => 0 }, 0, 0, 0);
  const run = (ticks: number, each?: (t: number) => void) => {
    for (let t = 0; t < ticks; t++) {
      each?.(t);
      g.before();
      world.step();
      g.after();
    }
  };
  return { world, g, run };
}
/** A long gun's ball, from before him. */
const shoot = (g: Giant, part: Limb) => g.strike(part, { x: 0, y: 0, z: -33000 }, g.bodies[part].translation());
const hash = (g: Giant) => {
  const out: number[] = [];
  g.hashInto(out);
  return hashBytes(new Uint8Array(new Float64Array(out).buffer));
};
/** A tick of a battle with him in it. */
const tick = (sim: SandboxSim, g: Giant) => {
  g.before();
  sim.step();
  g.after();
  return g.sweep(sim.minions, sim.tick).length;
};

test("he walks where he is sent, by way of a point, and stands there facing as he was told", () => {
  const { g, run } = field();
  g.walk([{ x: 6, z: 12 }, { x: 0, z: 24, yaw: 0 }]);
  run(1800);
  assert.equal(g.mode, GiantMode.Up);
  assert.ok(Math.hypot(g.middle.x, g.middle.z - 24) < 2, `stands at ${g.middle.x.toFixed(1)}, ${g.middle.z.toFixed(1)}`);
  assert.ok(!g.walking && Math.abs(Math.sin(g.heading)) < 0.3);
  assert.ok(g.middle.y > 3.6, "upright");
});

test("a shove such as a ball gives does not throw him", () => {
  for (const [x, z] of [[30000, 0], [0, 30000], [-22000, -22000]]) {
    const { g, run } = field();
    run(500, (t) => t === 90 && g.bodies[Limb.Chest].applyImpulse({ x, y: 0, z }, true));
    assert.equal(g.mode, GiantMode.Up);
  }
});

test("a ball in the leg: down on that knee, and up again; another in either leg and he falls for good", () => {
  const { g, run } = field();
  g.walk([{ x: 0, z: 200 }]);
  run(450);
  shoot(g, Limb.ShinL);
  run(240);
  assert.equal(g.mode, GiantMode.Kneel);
  assert.equal(g.knee, 0);
  assert.ok(g.middle.y < 3, "he is down");
  run(GIANT_HURT.kneel);
  assert.equal(g.mode, GiantMode.Up);
  assert.ok(g.middle.y > 3.2, "and up again");
  shoot(g, Limb.ThighR);
  run(200);
  assert.ok(g.mode >= GiantMode.Dead);
  assert.ok(g.bodies[Limb.Chest].translation().y < 2.5, "he lies");
});

test("an arm comes off and he goes on without it; canister rattles off him", () => {
  const { g, run } = field();
  g.walk([{ x: 0, z: 200 }]);
  run(400);
  for (let i = 0; i < 12; i++) g.strike(Limb.Chest, { x: 0, y: 0, z: -240 }, g.bodies[Limb.Chest].translation());
  assert.equal(Math.max(...g.cracks), 0);
  shoot(g, Limb.LowerArmR);
  const weighed = g.mass;
  assert.ok(g.torn & (1 << Joints.ElbowR) && g.torn & (1 << Joints.WristR) && !(g.torn & (1 << Joints.ShoulderR)));
  run(600);
  assert.equal(g.mode, GiantMode.Up);
  assert.equal(g.mass, weighed);
  assert.ok(g.middle.z > 14, `he goes on: ${g.middle.z.toFixed(1)}`);
});

test("dead he comes down like a tower: the farther he falls the more of the wall comes with him", () => {
  const fall = (off: number) => {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), g = new Giant(R, sim.castle.world, sim.terrain, 6.5, -16 - off, 0, sim.castle);
    for (let t = 0; t < 40; t++) tick(sim, g);
    const loose = sim.castle.dynList.length;
    g.die();
    g.bodies[Limb.Chest].applyImpulse({ x: 0, y: 0, z: 26000 }, true);
    for (let t = 0; t < 200; t++) tick(sim, g);
    return sim.castle.dynList.length - loose;
  };
  const near = fall(3), far = fall(6);
  assert.ok(far > 20 && far < 150 && far > near * 2, `${near} pieces from 3 m, ${far} from 6 m`);
});

test("he takes hold of a wall and pulls it down from the top; twice the same; and men in his way are trodden down", () => {
  const run = () => {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), g = new Giant(R, sim.castle.world, sim.terrain, 6.5, -21, 0, sim.castle);
    for (let i = 0; i < 6; i++) sim.minions.spawn(1, 5 + i * 0.6, -19.2, 5, -19.2, 5, -19.2, true);
    g.breach(6.5, -16, 0);
    let men = 0;
    for (let t = 0; t < 1100; t++) men += tick(sim, g);
    return { g, men, hash: hash(g) };
  };
  const a = run(), b = run();
  assert.equal(a.g.mode, GiantMode.Up);
  assert.ok(a.g.pulled >= 6, `${a.g.pulled} pieces`);
  assert.ok(a.men >= 2, `${a.men} men`);
  assert.equal(a.hash, b.hash);
});
