// Phase 5, 5.4: the giant. A ragdoll with muscles, eight metres tall: he walks where he is sent and stands there, goes down on a
// knee when a ball takes his leg, twice, and loses it the third time, comes down on a wall like a tower, takes one apart with his
// hands, throws boulders, treads men down who hack at his ankles, and does it all twice the same.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, GIANT_HURT, GIANT_THROW, Joints, Limb } from "@keepfall/content";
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

test("a leg gives twice, down on that knee and up again, and breaks the third time", () => {
  const { g, run } = field();
  g.walk([{ x: 0, z: 200 }]);
  run(450);
  for (const down of GIANT_HURT.kneel) {
    shoot(g, Limb.ShinL);
    run(240);
    assert.equal(g.mode, GiantMode.Kneel);
    assert.equal(g.knee, 0);
    assert.ok(g.middle.y < 3, "he is down");
    run(down - 240 + 260);
    assert.equal(g.mode, GiantMode.Up);
    assert.ok(g.middle.y > 3.1, `and up again: ${g.middle.y.toFixed(2)}`);
  }
  shoot(g, Limb.ShinL);
  run(200);
  assert.ok(g.mode >= GiantMode.Dead);
  assert.ok(g.torn & (1 << Joints.KneeL), "it is off");
  assert.ok(g.bodies[Limb.Chest].translation().y < 2.6, "he lies");
});

test("down on a knee he bears a ball in the leg he has left; a trebuchet's stone in a leg fells him at once", () => {
  const { g, run } = field();
  g.walk([{ x: 0, z: 200 }]);
  run(450);
  shoot(g, Limb.ShinR);
  run(200);
  shoot(g, Limb.ThighL);
  run(200);
  assert.equal(g.mode, GiantMode.Kneel);
  const other = field();
  other.run(60);
  other.g.strike(Limb.ThighL, { x: 0, y: 0, z: -70000 }, other.g.bodies[Limb.ThighL].translation());
  assert.equal(other.g.mode, GiantMode.Dead);
});

test("he heaves a boulder to his shoulder and throws it: on the same tick every time, the way he is asked to, and he stands", () => {
  const { g, run } = field();
  run(60);
  const falls: number[] = [];
  for (let n = 0; n < 3; n++) {
    assert.ok(g.load());
    for (let t = 0; !g.ready; t++) {
      run(1);
      assert.ok(t < 600, "it is in his hand");
    }
    assert.ok(!g.hurl(0, 14.7, -16.3), "not behind him");
    assert.ok(g.hurl(0, 14.7, 16.3));
    let left = 0;
    run(GIANT_THROW.wind, (t) => { if (g.thrown) left = t; });
    assert.equal(left, 0, "not before");
    assert.ok(g.thrown, "and then");
    const { x, y, z, vx, vy, vz } = g.thrown!, from = g.leaves(), t = (vy + Math.sqrt(vy * vy + 2 * 9.81 * y)) / 9.81;
    assert.ok(Math.hypot(x - from.x, y - from.y, z - from.z) < 1.6, "from about where he said");
    assert.ok(Math.hypot(vx, vy - 14.7, vz - 16.3) < 2);
    falls.push(z + vz * t);
    run(420);
    assert.equal(g.mode, GiantMode.Up);
  }
  assert.ok(Math.max(...falls) - Math.min(...falls) < 5, `they fall at ${falls.map((f) => f.toFixed(1)).join(", ")} m`);
});

test("men with pikes at his ankles bring him to his knee, but he does not only stand there", () => {
  const siege = (temper: boolean) => {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), g = new Giant(R, sim.castle.world, sim.terrain, 0, -40, 0, sim.castle);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, x = Math.cos(a) * 1.9, z = -40 + Math.sin(a) * 1.9;
      sim.minions.spawn(1, x, z, x, z, x, z, true);
    }
    let men = 0, t = 0;
    for (; t < 1500 && g.mode === GiantMode.Up; t++) {
      g.before();
      sim.step();
      g.after();
      // (Hacked at by hand, he has nobody to strike at.)
      if (temper) men += g.sweep(sim.minions, sim.tick, 0).length;
      else for (const leg of [0, 1] as const) g.hacked(leg, 4);
    }
    return { mode: g.mode, t, men };
  };
  const still = siege(false), angry = siege(true);
  assert.equal(still.mode, GiantMode.Kneel);
  assert.ok(still.t > 8 * 60 && still.t < 16 * 60, `${(still.t / 60).toFixed(1)} s`);
  assert.ok(angry.men >= 4, `he gets ${angry.men} of them`);
});

test("a ball through an arm at a wall counts, and so does a stone that falls on him", () => {
  const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), g = new Giant(R, sim.castle.world, sim.terrain, 6.5, -20, 0, sim.castle);
  g.breach(6.5, -16, 0);
  for (let t = 0; t < 500; t++) tick(sim, g);
  assert.ok(g.pulled > 0 && g.mode === GiantMode.Up);
  const hit = () => g.cracks[Limb.UpperArmL] + g.cracks[Limb.LowerArmL] + g.cracks[Limb.HandL];
  for (let n = 0; n < 4 && !hit(); n++) {
    const p = g.bodies[Limb.UpperArmL].translation();
    sim.castle.fire(p.x + 3.5, p.y, p.z, -98, 0, 0, { radius: 0.11, density: 7200, gravity: 1, blast: 0 });
    for (let t = 0; t < 12; t++) tick(sim, g);
  }
  assert.ok(hit() > 0, "the arm is cracked");
  const head = g.cracks[Limb.Head], p = g.bodies[Limb.Head].translation(), world = sim.castle.world, id = layout.stones.find((s) => s.castle === 0 && s.part === "wall" && s.y > 7.4 && s.x < -8 && s.z < -14)!.id;
  sim.castle.looseNow(id);
  sim.castle.bodies[id].setTranslation({ x: p.x, y: p.y + 5, z: p.z }, true);
  sim.castle.bodies[id].setLinvel({ x: 0, y: -12, z: 0 }, true);
  assert.ok(world);
  for (let t = 0; t < 60; t++) tick(sim, g);
  assert.ok(g.cracks[Limb.Head] + g.cracks[Limb.Chest] > head, "the stone that fell on him cracks him");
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

test("fallen he is a heap within a quarter of a minute, though a shin of his rolls on and a hand has gone over the edge of the world", () => {
  const { g, run } = field();
  run(60);
  // (His hand is off him and falls for ever; without its share of GIANT_HURT.gone it kept him from ever being still.)
  for (let i = 0; i < 6; i++) g.strike(Limb.HandL, { x: 9000, y: 0, z: 0 }, g.bodies[Limb.HandL].translation());
  assert.ok(g.torn & (1 << Joints.WristL), "it is off");
  g.bodies[Limb.HandL].setTranslation({ x: 400, y: 3, z: 0 }, true);
  g.strike(Limb.ThighL, { x: 0, y: 0, z: -70000 }, g.bodies[Limb.ThighL].translation());
  assert.equal(g.mode, GiantMode.Dead);
  let at = 0;
  run(GIANT_HURT.heap + 5, (t) => {
    // Somebody kicks his shin along, the whole time.
    if (g.mode === GiantMode.Dead) g.bodies[Limb.ShinL].setLinvel({ x: 0.5, y: g.bodies[Limb.ShinL].linvel().y, z: 0 }, true);
    else at ||= t;
  });
  assert.equal(g.mode, GiantMode.Still);
  assert.ok(at > GIANT_HURT.heap - 5, `after ${at} ticks`);
  assert.ok(g.bodies.every((b) => b.isFixed()));
  assert.ok(g.bodies[Limb.HandL].translation().y > GIANT_HURT.gone - 1, "nobody follows it down for ever");
});

test("what is off him, or he himself once he is down, does not roll away", () => {
  const { g, run } = field();
  run(60);
  g.strike(Limb.ThighL, { x: 0, y: 0, z: -70000 }, g.bodies[Limb.ThighL].translation());
  run(240);
  const s = g.bodies[Limb.ShinL], p = { ...s.translation() };
  s.setLinvel({ x: 2, y: 0, z: 0 }, true);
  run(300);
  const q = s.translation(), far = Math.hypot(q.x - p.x, q.z - p.z);
  assert.ok(far < 8, `${far.toFixed(1)} m`);
});
