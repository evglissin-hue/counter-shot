// After M5: guns stand on real masonry and can be knocked out; the chain
// shot's chain sweeps. The Practice range's world has the match's sixteen
// emplacements: the first nine the player's castle, then the target castle's
// (HIS its long gun on the gate wall, HIS + 1 its mortar in the courtyard).
import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, REMOUNT, SLOTS_PER_CASTLE } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, OutCause, SandboxSim, solveAim, Spin, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
/** The target castle's first gun: its long gun. */
const HIS = SLOTS_PER_CASTLE;

/** Step a sim, collecting the events of the kinds asked for: [kind, a, b, c, d] each. */
function run(sim: SandboxSim, ticks: number, kinds: EventKind[]): number[][] {
  const out: number[][] = [];
  for (let t = 0; t < ticks; t++) {
    sim.step();
    const f = sim.collect();
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      if (kinds.includes(f.events[o])) out.push(Array.from(f.events.subarray(o, o + EVENT_STRIDE)));
    }
  }
  return out;
}

test("after M5: a gun falls with the masonry under it, cannot fire while it is out, and is back once that masonry stands again", () => {
  const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 });
  const M = sim.mounts;
  assert.ok(M.pieces[HIS].length >= 6, `the gate wall's long gun stands on its wall walk (${M.pieces[HIS].length} pieces)`);
  assert.ok(M.pieces[HIS + 2].length >= 30, `a tower's gun stands on the top of its ring (${M.pieces[HIS + 2].length} pieces)`);
  assert.equal(M.pieces[HIS + 1].length, 0, "a mortar stands on the ground");
  // The wall walk under the long gun gives way.
  for (const id of M.pieces[HIS]) sim.castle.knockLoose(id, 0, -50, 0);
  const outs = run(sim, 2, [EventKind.GunOut]);
  assert.deepEqual(outs.map((e) => [e[1], e[2]]), [[HIS, OutCause.Mount]], "it fell with its masonry");
  assert.equal(M.up(HIS), false);
  // Out, it cannot fire.
  sim.queue(sim.tick, { kind: "fire", emplacement: HIS, yaw: sim.emplacements[HIS].baseYaw, pitch: 0, charge: 1, fuse: 0, spin: Spin.None });
  assert.equal(run(sim, 3, [EventKind.Muzzle]).length, 0, "a knocked-out gun does not fire");
  // Its crew's time passes, but the masonry is still down: it waits.
  assert.equal(run(sim, REMOUNT.ticks, [EventKind.GunBack]).length, 0, "not back while its masonry is down");
  // Masons put the wall walk back: its crew has it on its mount again, loaded afresh.
  for (const id of M.pieces[HIS]) sim.castle.restore(id);
  const backs = run(sim, 2, [EventKind.GunBack]);
  assert.deepEqual(backs.map((e) => e[1]), [HIS], "back once its masonry stands");
  assert.equal(M.up(HIS), true);
  assert.ok(sim.reload[HIS] > 0, "and loaded afresh");
  sim.free();
});

test("after M5 and 3.6: a chain shot's balls knock a gun out only by striking it, and a shell beside one blows it off its bed", () => {
  // The player's chain shot (2) on the target castle's long gun (8), in still air: the chain sweeps its flank, its balls clear of the body.
  const sim = new SandboxSim(R, layout, { seed: 4, minions: 0 });
  sim.wind.x = sim.wind.z = 0;
  const g = sim.emplacements[HIS];
  const s = solveAim(sim.emplacements[2], g.x, g.y - 0.3, g.z);
  assert.ok(s, "the chain shot can reach the gate wall");
  sim.queue(0, { kind: "fire", emplacement: 2, yaw: s!.yaw, pitch: s!.pitch, charge: 1, fuse: 0, spin: Spin.None });
  const outs = run(sim, 150, [EventKind.GunOut]);
  assert.deepEqual(outs, [], "the chain no longer takes a gun out by its crew (they are men now: sweep.ts)");
  assert.equal(sim.mounts.up(HIS), true);
  // A shell bursting beside the target castle's mortar in its pit.
  const m = sim.emplacements[HIS + 1];
  sim.explode(m.x + 1.5, m.y, m.z + 1);
  const burst = run(sim, 1, [EventKind.GunOut]);
  assert.deepEqual(burst.map((e) => [e[1], e[2]]), [[HIS + 1, OutCause.Burst]], "blown off its bed");
  sim.free();
});

test("after M5: a ball must strike a gun square to knock it out; one passing over its crew does not", () => {
  const near = (dy: number) => {
    const sim = new SandboxSim(R, layout, { seed: 5, minions: 0 });
    sim.wind.x = sim.wind.z = 0;
    const g = sim.emplacements[HIS];
    const s = solveAim(sim.emplacements[0], g.x, g.y - 0.3 + dy, g.z);
    sim.queue(0, { kind: "fire", emplacement: 0, yaw: s!.yaw, pitch: s!.pitch, charge: 1, fuse: 0, spin: Spin.None });
    const outs = run(sim, 120, [EventKind.GunOut]).filter((e) => e[1] === HIS);
    sim.free();
    return outs.map((e) => e[2]);
  };
  assert.deepEqual(near(0), [OutCause.Shot], "a square hit smashes it");
  assert.deepEqual(near(1.6), [], "a ball 1.6 m over it flies on");
});

test("in a battle a gun whose wall stays down is set up again on timber; a ball through its posts leaves it up, one at the planks has it down, and the timber goes when the wall is back", () => {
  const sim = new SandboxSim(R, layout, { seed: 3, minions: 0, timber: true });
  sim.wind.step = () => {};
  sim.wind.x = sim.wind.z = 0;
  const M = sim.mounts, g = sim.emplacements[HIS], report = () => {
    const out = new Int16Array(sim.emplacements.length * 2);
    M.report(sim.tick, out);
    return [out[HIS * 2], out[HIS * 2 + 1]];
  };
  const fell = () => {
    for (const id of M.pieces[HIS]) if (!sim.castle.dynamic[id]) sim.castle.dust(id);
    sim.castle.supportNow();
  };
  fell();
  run(sim, 2, []);
  assert.equal(M.up(HIS), false);
  assert.equal(report()[0], 2, "its masonry is down");
  assert.ok(report()[1] > REMOUNT.timber - 10, "and the page can say how long the carpenters need");
  assert.equal(run(sim, REMOUNT.timber - 10, [EventKind.GunBack]).length, 0, "not a moment sooner");
  const back = run(sim, 20, [EventKind.GunBack]);
  assert.deepEqual(back.map((e) => [e[1], e[3]]), [[HIS, 1]], "up again, on timber");
  assert.deepEqual([M.up(HIS), M.propped[HIS], ...report()], [true, 1, 0, -1]);
  const shoot = (under: number) => {
    const s = solveAim(sim.emplacements[0], g.x, g.y - under, g.z)!;
    sim.queue(sim.tick, { kind: "fire", emplacement: 0, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
    return run(sim, 360, [EventKind.GunOut]).filter((e) => e[1] === HIS).map((e) => e[2]);
  };
  // Half way down between the posts a ball for the keep behind goes through.
  assert.deepEqual(shoot(3.6), []);
  assert.deepEqual([M.up(HIS), M.propped[HIS]], [true, 1]);
  // At the planks, where it would have gone by a gun on a wall: that has it down.
  assert.deepEqual(shoot(0.9), [OutCause.Shot]);
  assert.equal(M.propped[HIS], 0, "firewood");
  // Up once more; then the masons are done under it, and it stands on stone again without being out for a moment.
  run(sim, REMOUNT.timber + 20, []);
  assert.deepEqual([M.up(HIS), M.propped[HIS]], [true, 1]);
  for (const id of M.pieces[HIS]) sim.castle.restore(id);
  assert.equal(run(sim, 5, [EventKind.GunOut]).length, 0);
  assert.deepEqual([M.up(HIS), M.propped[HIS], ...report()], [true, 0, 0, 0]);
  sim.free();
});
