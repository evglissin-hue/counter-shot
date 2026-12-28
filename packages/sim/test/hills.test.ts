// Phase 5, 5.9: the hill between the castles, and the great gun on it.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, GREAT_GUN, HILL, HILL_MEN, HILL_SLOT, hillAt, hillFoot, MATCH_EMPLACEMENTS, SLOTS_PER_CASTLE, Unit, valleyHeight, WEAPONS } from "@keepfall/content";
import { MinionState, ProjectileKind, Role, SandboxSim, solveAim, Spin, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const RIGHT = 2, OURS = HILL_SLOT, THEIRS = SLOTS_PER_CASTLE + HILL_SLOT;
/** A match's guns, with the great one on the hill. */
const guns = MATCH_EMPLACEMENTS.map((e) => {
  if (e.id % SLOTS_PER_CASTLE !== HILL_SLOT) return e;
  const { empty, ...rest } = e;
  void empty;
  return rest;
});
const world = (seed = 7) => new SandboxSim(R, layout, { seed, minions: 0, army: true, emplacements: guns });
const run = (sim: SandboxSim, seconds: number, until?: () => boolean) => {
  for (let i = 0; i < seconds * 60 && !until?.(); i++) sim.step();
};
const onIt = (sim: SandboxSim, team: number) => sim.minions.list.filter((m) => m.team === team && m.role === Role.Hill && m.state === MinionState.Upright);
/** What is in the air. */
const flying = (sim: SandboxSim) => (sim as unknown as { shots: Array<{ kind: ProjectileKind; slots: number[] }> }).shots;
/** A company at the foot of its own way up. */
const send = (sim: SandboxSim, team: 0 | 1, n: number) => {
  const f = hillFoot(team);
  return sim.army!.spawnMix(team, RIGHT, new Array<number>(n).fill(Unit.Pikeman), 0, { x: f.x + 2, z: f.z + (team === 0 ? 12 : -12) });
};

test("a company that comes by goes up, all of it; once they have stood there alone the hill is theirs, eight stay and the rest march on", () => {
  for (const team of [1, 0] as const) {
    const sim = world(), H = sim.hills!, gun = team === 1 ? OURS : THEIRS;
    assert.ok(!H.ready(gun), "nobody is up there yet");
    assert.ok(H.ready(0), "any other gun answers to nobody's hill");
    send(sim, team, 12);
    run(sim, 8);
    assert.equal(onIt(sim, team).length, 12, "every one of them");
    run(sim, 40, () => H.holder === team);
    assert.equal(H.holder, team, `after ${(sim.tick / 60).toFixed(0)} s: ${JSON.stringify(H.status())}`);
    assert.equal(H.takes[team], 1);
    run(sim, 10);
    const up = onIt(sim, team), h = hillAt(), top = sim.terrain.heightAt(h.x, h.z);
    assert.equal(up.length, HILL_MEN.men);
    for (const m of up) assert.ok(m.y > top - 0.6 && Math.hypot(m.x - h.x, m.z - h.z) < HILL.top + 1, "on top of it");
    assert.equal(sim.minions.list.filter((m) => m.team === team && m.role === Role.March && m.state === MinionState.Upright).length, 12 - HILL_MEN.men, "the rest are on their way again");
    assert.equal(H.crew(gun), HILL_MEN.crew);
    assert.equal(H.crew(team === 1 ? THEIRS : OURS), 0, "and nobody at it for the other side");
    sim.free();
  }
});

test("the great gun is turned round and loaded first; then it throws a stone of two tonnes, once a minute", () => {
  const sim = world(), H = sim.hills!, h = hillAt();
  send(sim, 1, HILL_MEN.men);
  run(sim, 60, () => H.holder === 1);
  assert.ok(sim.reload[OURS] > GREAT_GUN.turn - 60, `${sim.reload[OURS]} ticks to go`);
  const e = guns[OURS], a = solveAim(e, 0, 12, -4)!;
  assert.ok(a && a.time > 1.5 && a.time < 3, "the enemy's keep is in its reach");
  const fire = () => sim.queue(sim.tick, { kind: "fire", emplacement: OURS, yaw: a.yaw, pitch: a.pitch, charge: 1, fuse: 0, spin: Spin.None });
  fire();
  sim.step();
  assert.equal(flying(sim).length, 0, "not before they are ready");
  run(sim, 30, () => sim.reload[OURS] === 0);
  fire();
  sim.step();
  assert.equal(flying(sim).length, 1);
  assert.equal(flying(sim)[0].kind, ProjectileKind.Boulder);
  assert.ok(Math.abs(sim.reload[OURS] - WEAPONS.bombard.reload) < 5, `${sim.reload[OURS]}`);
  assert.equal(sim.reload[THEIRS], 0, "it is not in the other place");
  let far = 0;
  for (let i = 0; i < 150; i++) {
    sim.step();
    for (const s of flying(sim)) {
      const p = sim.castle.balls[s.slots[0]].body.translation();
      far = Math.max(far, Math.hypot(p.x - h.x, p.z - h.z));
    }
  }
  assert.ok(far > 75, `it came down ${far.toFixed(0)} m away`);
  assert.ok(sim.castle.dynamic.reduce((n, d, i) => n + (d && layout.stones[i].castle === 0 ? 1 : 0), 0) > 30, "on their castle, and it felt it");
  sim.free();
});

test("those who hold it have the best of it against fewer, and a company with half as many again throws them off", () => {
  let few = 0, many = 0;
  for (const seed of [1, 2, 3, 4]) {
    for (const n of [6, 12]) {
      const sim = world(seed), H = sim.hills!;
      H.garrison(1, sim.army!);
      run(sim, 1);
      assert.equal(H.holder, 1, "held from the start");
      send(sim, 0, n);
      run(sim, 60, () => H.holder === 0 || (sim.tick > 600 && onIt(sim, 0).length === 0));
      if (H.status().holder === 0) n === 6 ? few++ : many++;
      sim.free();
    }
  }
  assert.ok(few <= 2, `six took it from eight ${few} times in four`);
  assert.ok(many >= 3, `twelve did ${many} times in four`);
});

test("a ball that finds the great gun puts it out for whoever has it, and for nobody else", () => {
  const sim = world(), H = sim.hills!, e = guns[OURS];
  H.garrison(0, sim.army!);
  run(sim, 1);
  assert.ok(sim.mounts.up(THEIRS) && H.ready(THEIRS));
  sim.mounts.sweep(e.x, e.y, e.z - 20, e.x, e.y, e.z + 20, 0.22, 7, 0, sim.tick);
  assert.ok(!sim.mounts.up(THEIRS), "theirs");
  assert.ok(sim.mounts.up(OURS), "there was no gun of ours up there to strike");
  run(sim, 31);
  assert.ok(sim.mounts.up(THEIRS), "and their men have it up again after half a minute");
  sim.free();
});

test("with nobody left up there the hill is nobody's, and nobody needs a bridge to go and take it", () => {
  const sim = world(), H = sim.hills!, A = sim.army!;
  H.garrison(0, A);
  run(sim, 1);
  for (const m of onIt(sim, 0)) sim.minions.knock({ minion: m.id, vx: 0, vy: 3, vz: 6, px: m.x, py: m.y + 1, pz: m.z, extra: 0, cause: 0 }, sim.tick);
  run(sim, 2);
  assert.equal(H.holder, -1);
  assert.ok(A.goes(RIGHT, 1) && A.goes(RIGHT, 0));
  // The bridge on that side goes: the road to the enemy's gate is shut, the way to the hill is not.
  A.bridgeOpen[RIGHT] = false;
  assert.ok(A.goes(RIGHT, 1), "while the hill is not theirs");
  H.holder = 1;
  assert.ok(!A.goes(RIGHT, 1), "once it is there is nothing down that road for them");
  assert.ok(A.goes(RIGHT, 0));
  sim.free();
});

test("a shell on the top clears the hill; one on the slope takes those who are nearest, for the baskets keep the rest of it off them; men on their way up have none", () => {
  const h = hillAt(), left = (dx: number, dz: number, n = HILL_MEN.men) => {
    const sim = world(), H = sim.hills!;
    H.garrison(1, sim.army!);
    run(sim, 1);
    assert.equal(onIt(sim, 1).length, n);
    const x = h.x + dx, z = h.z + dz;
    sim.explode(x, sim.terrain.heightAt(x, z) + 0.2, z);
    run(sim, 0.5);
    const n1 = onIt(sim, 1).length;
    sim.free();
    return n1;
  };
  assert.equal(left(0, 0), 0, "in the middle of them");
  const slope = [left(8.5, 0), left(-8.5, 0), left(0, 8.5), left(0, -8.5)];
  assert.ok(slope.every((n) => n >= 2 && n <= 7), `on the slope: ${slope.join(" ")} of eight are left`);
  // A company at the foot of the way up, as near to a burst: nobody is left of it.
  const sim = world(), f = hillFoot(1);
  send(sim, 1, 8);
  run(sim, 4);
  const up = onIt(sim, 1).filter((m) => m.y < HILL.h * HILL_MEN.high);
  assert.ok(up.length >= 6);
  sim.explode(f.x, sim.terrain.heightAt(f.x, f.z) + 0.2, f.z);
  run(sim, 0.5);
  assert.ok(onIt(sim, 1).length <= 2, `${onIt(sim, 1).length} left`);
  sim.free();
});

test("shells only scar the hill's top and the ways up: after two dozen of them a company still goes up and has it, and the gun stands level", () => {
  const sim = world(), H = sim.hills!, h = hillAt(), was = (x: number, z: number) => valleyHeight(x, z);
  for (let k = 0; k < 24; k++) {
    // On the top, all over it, and along the way up from our side.
    const f = hillFoot(1), t = (k % 6) / 6, a = k * 2.4;
    const [x, z] = k % 2 ? [h.x + Math.sin(a) * 3.5, h.z + Math.cos(a) * 3.5] : [f.x + (h.x - f.x) * t, f.z + (h.z - f.z) * t];
    sim.explode(x, sim.terrain.heightAt(x, z) + 0.1, z);
    sim.step();
  }
  for (const [dx, dz] of [[0, 0], [3, 0], [0, 3], [-3, 0], [0, -3]]) assert.ok(Math.abs(sim.terrain.heightAt(h.x + dx, h.z + dz) - was(h.x + dx, h.z + dz)) <= HILL.scar + 0.05, `at ${dx}, ${dz}`);
  // (Anywhere else a shell digs as deep as it ever did.)
  sim.explode(20, sim.terrain.heightAt(20, -100) + 0.1, -100);
  assert.ok(was(20, -100) - sim.terrain.heightAt(20, -100) > 1);
  send(sim, 1, 12);
  run(sim, 60, () => H.holder === 1);
  assert.equal(H.holder, 1, JSON.stringify(H.status()));
  sim.free();
});

test("men who find no way up do not stand at the foot of it for ever: they march on, and nobody else is told off for a while", () => {
  const sim = world(), H = sim.hills!, W = (H as unknown as { ways: { steer: () => boolean; cost: () => number } }).ways;
  const { steer, cost } = W;
  W.steer = () => false;
  W.cost = () => 0x3fffffff;
  send(sim, 1, 8);
  run(sim, 6);
  assert.ok(onIt(sim, 1).length >= 6, "told off");
  run(sim, 14);
  assert.equal(onIt(sim, 1).length, 0, "and let go");
  assert.equal(sim.minions.list.filter((m) => m.team === 1 && m.role === Role.March && m.state === MinionState.Upright).length, 8);
  // Open again: the next company goes up, once that while is over.
  W.steer = steer;
  W.cost = cost;
  run(sim, 20);
  send(sim, 1, 8);
  run(sim, 60, () => H.holder === 1);
  assert.equal(H.holder, 1);
  sim.free();
});
