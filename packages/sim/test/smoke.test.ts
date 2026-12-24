// Smoke (3.7, part B): the wind carries it and it thins, what makes it, what a
// smoke shell hides and for how long, a musketeer who cannot see, and the same
// on every run.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { BUILDING_KINDS, buildLayout, FIRE, GAME_LAYOUT, MATCH_EMPLACEMENTS, SMOKE, SMOKE_GRID, structureList, tinder, VALLEY_GRID, type BuildingKind } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, ProjectileKind, PROJECTILE_STRIDE, SandboxSim, Smoke, smokeAloft, smokeAt, smokeDepth, smokeVeil, solveAim, Spin, type Rapier, type SandboxOptions } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const both = (list: Array<[number, BuildingKind]>) => [0, 1].flatMap((castle) => list.map(([plot, kind]) => ({ castle, plot, kind })));
const world = (o: Partial<SandboxOptions> = {}) => new SandboxSim(R, layout, { seed: 7, minions: 0, emplacements: MATCH_EMPLACEMENTS, powder: false, buildings: both([[0, "barracks"], [1, "foundry"], [4, "mill"]]), ...o });
const flat = { heightAt: () => 0 };
const total = (s: Smoke) => s.thick.reduce((a, b) => a + b, 0) / 256;
/** The middle of what there is of it. */
const middle = (s: Smoke) => {
  let x = 0, z = 0, n = 0;
  for (let k = 0; k < s.thick.length; k++) {
    const v = s.thick[k];
    x += v * (SMOKE_GRID.x0 + ((k % SMOKE_GRID.nx) + 0.5) * SMOKE_GRID.cell);
    z += v * (SMOKE_GRID.z0 + (Math.floor(k / SMOKE_GRID.nx) + 0.5) * SMOKE_GRID.cell);
    n += v;
  }
  return { x: x / n, z: z / n };
};
const seconds = (s: Smoke, from: number, n: number) => {
  for (let t = from * 60; t < (from + n) * 60; t++) s.step(t);
};

test("the cells cover the whole valley", () => {
  const V = VALLEY_GRID, G = SMOKE_GRID;
  assert.ok(G.x0 <= V.x0 && G.z0 <= V.z0);
  assert.ok(G.x0 + G.nx * G.cell >= V.x0 + (V.nx - 1) * V.cell && G.z0 + G.nz * G.cell >= V.z0 + (V.nz - 1) * V.cell);
});

test("the wind carries it, none is made or lost on the way, and half of it is gone in about eleven seconds", () => {
  const wind = { x: 4, z: -2 };
  const s = new Smoke(flat, wind, null);
  for (let k = 0; k < 5; k++) for (let i = -1; i <= 1; i++) s.puff(i * 4, -75 + i * 2, 80);
  const was = total(s), from = middle(s);
  seconds(s, 0, 1);
  const thinned = Math.pow(1 - SMOKE.thin, 6);
  assert.ok(Math.abs(total(s) / was - thinned) < 0.004, `${(total(s) / was).toFixed(4)} left after a second, ${thinned.toFixed(4)} by the numbers`);
  seconds(s, 1, 9);
  assert.ok(total(s) / was > 0.48 && total(s) / was < 0.56, `${(total(s) / was).toFixed(2)} left after ten`);
  const to = middle(s);
  assert.ok(Math.abs(to.x - from.x - 4 * SMOKE.drift * 10) < 1.5 && Math.abs(to.z - from.z + 2 * SMOKE.drift * 10) < 1.5, `it went ${(to.x - from.x).toFixed(1)}, ${(to.z - from.z).toFixed(1)} m`);
  seconds(s, 10, 100);
  assert.equal(s.any, false, "and in the end there is none at all");
  assert.equal(total(s), 0);
});

test("in the rain it is gone twice as fast; a gust against the edge of the field loses it, and nothing else", () => {
  const dry = new Smoke(flat, { x: 0, z: 0 }, null), wet = new Smoke(flat, { x: 0, z: 0 }, { smokes: () => {}, raining: () => true });
  for (const s of [dry, wet]) {
    s.puff(0, -75, 200);
    seconds(s, 0, 6);
  }
  assert.ok(Math.abs(total(wet) - (total(dry) * total(dry)) / 200) < 4, `${total(wet).toFixed(0)} against ${total(dry).toFixed(0)}`);
  const edge = new Smoke(flat, { x: 11, z: 0 }, null);
  edge.puff(94, -75, 200);
  seconds(edge, 0, 4);
  assert.ok(total(edge) < 20 && [...edge.thick].every((v) => v >= 0), `${total(edge).toFixed(1)} is left by the edge`);
});

test("a look through it: thickness by the metre, less of it higher up, none over the top of it", () => {
  const s = new Smoke(flat, { x: 0, z: 0 }, null);
  for (let x = -10; x <= 10; x += 4) for (let z = -85; z <= -65; z += 4) for (let k = 0; k < 9; k++) s.puff(x, z, 255);
  assert.ok(Math.abs(s.at(0, -75) - 255) < 1);
  const low = s.depth(0, 1.5, -79, 0, 1.5, -71);
  assert.ok(Math.abs(low - smokeVeil(255) * 8) < 20 && smokeVeil(255) > 210 && smokeVeil(10) < 3, `8 m of the thickest is ${low.toFixed(0)}`);
  assert.equal(s.depth(0, SMOKE.top[1] + 0.1, -95, 0, SMOKE.top[1] + 0.1, -55), 0, "over the top of it");
  assert.ok(s.depth(0, 7, -79, 0, 7, -71) < low * 0.6 && smokeAloft(SMOKE.top[0]) === 1 && smokeAloft(SMOKE.top[1]) === 0);
  // The page asks the same of the bytes it is sent.
  const b = s.collect(), cell = (k: number) => b[k * 2];
  assert.ok(Math.abs(smokeDepth(cell, () => 0, 0, 1.5, -79, 0, 1.5, -71) - low) < 20 && Math.abs(smokeAt(cell, 3, -77) - s.at(3, -77)) < 1.1);
});

test("a smoke shell hides a company from the wall for half a minute, at any wind but a gale; not the keep behind it", () => {
  for (const W of [0, 3, 6]) {
    const s = new Smoke(flat, { x: W, z: 0 }, null);
    s.shell(0, -75);
    // A gun 8.6 m up on a wall 40 m off; men standing as far as 6 m from where it lies, down the wind.
    const hidden = () => [0, 2, 4, 6].every((x) => s.hides(x, 8.6, -115, x, 1.2, -75));
    seconds(s, 0, 5);
    assert.ok(hidden(), `wind ${W}: after five seconds`);
    seconds(s, 5, 17);
    assert.ok(hidden(), `wind ${W}: after twenty-two`);
    assert.equal(s.hides(0, 8.6, -115, 0, 20, -35), false, "the keep's roof stands over it");
    seconds(s, 22, 22);
    assert.ok(![-10, 0, 10, 20, 30].some((x) => s.hides(x, 8.6, -115, x, 1.2, -75)), `wind ${W}: after forty-four there is nothing to hide behind`);
  }
});

test("guns and bursts leave a little, a house on fire a great deal, a burning roof up on a keep none", () => {
  const sim = world({ breeze: 0.5 });
  const e = sim.emplacements[1];
  const a = solveAim(e, 4, 1, -40)!;
  sim.queue(sim.tick + 1, { kind: "fire", emplacement: e.id, yaw: a.yaw, pitch: a.pitch, charge: a.charge, fuse: 0, spin: Spin.None });
  let most = 0;
  for (let t = 0; t < 60 * 7; t++) {
    sim.step();
    most = Math.max(most, sim.smoke!.at(4, -40));
  }
  assert.ok(most > 8 && most < 90, `a burst: ${most.toFixed(0)}`);
  assert.equal(sim.smoke!.hides(4, 9, -80, 4, 1.2, -36), false, "nothing hides in the smoke of one shell");
  // Set the barracks of castle 0 alight.
  const S = layout.stones, house = S.filter((s) => s.castle === 0 && s.plot === 0 && s.building === BUILDING_KINDS.indexOf("barracks") && tinder(s) !== null);
  for (const s of house) sim.fire!.light(s.id, 60);
  const mx = house.reduce((n, s) => n + s.x, 0) / house.length, mz = house.reduce((n, s) => n + s.z, 0) / house.length;
  let thick = 0;
  for (let t = 0; t < 60 * 14; t++) {
    sim.step();
    thick = Math.max(thick, sim.smoke!.at(mx, mz));
  }
  assert.ok(thick > 140, `the barracks: ${thick.toFixed(0)}`);
  const b = sim.smoke!.collect();
  let soot = 0;
  for (let k = 0; k < b.length / 2; k++) if (b[k * 2] > 60) soot = Math.max(soot, b[k * 2 + 1]);
  assert.ok(soot > 240, "and it is black");
  sim.free();
  const high = world({ breeze: 0.5 });
  const floor = S.filter((s) => s.castle === 0 && s.part === "storey" && s.y > 2 * SMOKE.low + 1).slice(0, 12);
  assert.ok(floor.length > 4);
  for (const s of floor) high.fire!.light(s.id, 80);
  for (let t = 0; t < 60 * 8; t++) high.step();
  assert.ok(total(high.smoke!) < 1, "the smoke of a fire up there goes over everybody's head");
  high.free();
});

test("the smoke shell: from a working mill, it breaks nothing and harms nobody, and lies there smoking; the same twice gives the same world", () => {
  const go = (buildings: SandboxOptions["buildings"]) => {
    const sim = world({ breeze: 3, buildings, minions: 30 });
    const e = sim.emplacements[1], a = solveAim(e, 0, 0.4, -45)!;
    sim.queue(sim.tick + 1, { kind: "fire", emplacement: e.id, yaw: a.yaw, pitch: a.pitch, charge: a.charge, fuse: 0, spin: Spin.None, round: 2 });
    let flew = -1, burst = 0, bang = 0, hid = 0, frames = 0;
    for (let t = 0; t < 60 * 16; t++) {
      sim.step();
      const f = sim.collect();
      if (f.projectileCount) flew = f.projectiles[0 * PROJECTILE_STRIDE];
      if (f.smoke) frames++;
      for (let k = 0; k < f.eventCount; k++) {
        const kind = f.events[k * EVENT_STRIDE];
        if (kind === EventKind.Smoke) burst++;
        if (kind === EventKind.Explosion || kind === EventKind.Flare) bang++;
      }
      if (sim.smoke!.hides(0, 9, -85, 2, 1.2, -45)) hid++;
    }
    const down = layout.stones.filter((s) => !layout.bannerIds.includes(s.id) && sim.castle.dynamic[s.id] && !sim.castle.shattered[s.id]).length;
    const out = { flew, burst, bang, hid, frames, down, men: sim.minionCounts().down, hash: sim.hash() };
    sim.free();
    return out;
  };
  const a = go(undefined), b = go(undefined);
  assert.deepEqual([a.flew, a.burst, a.bang, a.down, a.men], [ProjectileKind.Smoke, 1, 0, 0, 0]);
  assert.ok(a.hid > 60 * 6, `it hid the road for ${(a.hid / 60).toFixed(1)} s of the ten it had`);
  assert.ok(a.frames > 40 && a.frames < 110, `${a.frames} of the frames carried it`);
  assert.deepEqual(a.hash, b.hash);
  const bare = go(both([[0, "barracks"]]));
  assert.deepEqual([bare.flew, bare.burst, bare.bang], [ProjectileKind.Shell, 0, 1], "without a mill it is a shell like any other");
});

test("a tower that comes down raises a bank of dust where it falls, and it blows away", () => {
  const sim = world({ breeze: 2 });
  const list = structureList(layout), t = list[1];
  // Take its foot out from under it.
  for (const id of t.stones) if (layout.stones[id].course < 2) sim.castle.knockLoose(id, 0, 0, 0);
  let most = 0, at = 0;
  for (let k = 0; k < 60 * 12; k++) {
    sim.step();
    const here = Math.max(...[-6, 0, 6].flatMap((dx) => [-6, 0, 6].map((dz) => sim.smoke!.at(t.cx + dx, t.cz + dz))));
    if (here > most) (most = here), (at = k);
  }
  assert.ok(most > 80, `${most.toFixed(0)} at its thickest, ${(at / 60).toFixed(1)} s on`);
  const b = sim.smoke!.collect();
  let k0 = 0;
  for (let k = 0; k < b.length; k += 2) if (b[k] > b[k0]) k0 = k;
  assert.ok(b[k0 + 1] > 30 && b[k0 + 1] < 90, "grey, not black");
  for (let k = 0; k < 60 * 45; k++) sim.step();
  assert.ok(Math.max(...sim.smoke!.thick) / 256 < 12, "gone in under a minute");
  sim.free();
});

test("the lab's castle knows nothing of it", () => {
  const lab = new SandboxSim(R, buildLayout(1), { seed: 1, minions: 0 });
  assert.equal(lab.smoke, null);
  assert.equal(lab.collect().smoke, null);
  lab.free();
  assert.ok(FIRE.every > 0);
});
