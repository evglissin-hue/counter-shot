// Phase 5, 5.1: the engines. A trebuchet and a catapult are machines of parts in small worlds of their own: what they throw
// hangs on the weight (or the winding) and the moment of letting go alone, twice the same; the table the page and the AI lay
// them by is what the machines do; a press that arrives late goes from where the gunner saw the stone.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, CASTLE_SHAPE, CATAPULT, ENGINE_SLOT, GAME_LAYOUT, HEAP, KEEP_STOREYS, MATCH_EMPLACEMENTS, SLOTS_PER_CASTLE, THROWS, TREBUCHET, WEAPONS, type EngineKind } from "@keepfall/content";
import { ENGINE_STRIDE, EnginePhase, EventKind, EVENT_STRIDE, Fling, NavKind, navCell, PROJECTILE_STRIDE, ProjectileKind, SandboxSim, Spin, Swing, throwAt, throwOnce, throwRange, type Flung, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const DEG = Math.PI / 180;
const speed = (f: Flung) => Math.hypot(f.vx, f.vy, f.vz);
const way = (f: Flung) => Math.atan2(f.vy, f.vz) / DEG;
/** Every slot as a match has it, but with an engine where one stands. */
const armed = (kind: EngineKind, slot = ENGINE_SLOT) => MATCH_EMPLACEMENTS.map((e) => (e.id === slot ? { ...e, weapon: kind, empty: undefined } : { ...e }));

test("the table of throws is what the machines do", () => {
  for (const kind of ["trebuchet", "catapult"] as const)
    for (const row of [0, 3, 6, 8]) {
      const { bits, t } = throwOnce(R, kind, row / 8, TREBUCHET.best), [y, z, vy, vz, ticks] = THROWS[kind][row];
      assert.equal(bits.length, kind === "trebuchet" ? 1 : CATAPULT.stones);
      const mid = [...bits].sort((a, b) => a.vz - b.vz)[bits.length >> 1];
      const v = Math.hypot(vy, vz);
      assert.ok(Math.abs(speed(mid) - v) < v * (kind === "trebuchet" ? 0.01 : 0.08), `${kind} ${row}: ${speed(mid).toFixed(2)} m/s, the table says ${v.toFixed(2)}`);
      assert.ok(Math.abs(mid.y - y) < 0.5 && Math.abs(mid.z - z) < 0.6, `${kind} ${row}: leaves at ${mid.y.toFixed(2)}, ${mid.z.toFixed(2)}`);
      assert.ok(Math.abs(t - ticks) <= 1);
    }
});

test("the same throw twice is the same to the last bit, and more in the box throws farther", () => {
  for (const kind of ["trebuchet", "catapult"] as const) assert.deepEqual(throwOnce(R, kind, 0.4), throwOnce(R, kind, 0.4));
  let last = 0;
  for (let c = 0; c <= 1; c += 0.25) {
    const v = speed(throwOnce(R, "trebuchet", c).bits[0]);
    assert.ok(v > last);
    last = v;
  }
});

test("let go early it goes up, late it goes flat, and if nobody lets go the sling slips late", () => {
  const early = throwOnce(R, "trebuchet", 0.5, 75 * DEG).bits[0], late = throwOnce(R, "trebuchet", 0.5, 20 * DEG).bits[0];
  assert.ok(Math.abs(way(early) - 75) < 3 && Math.abs(way(late) - 20) < 3, `${way(early).toFixed(0)}, ${way(late).toFixed(0)}`);
  const s = new Swing(R, 0.5);
  let bits: Flung[] | null = null;
  for (let i = 0; i < 600 && !bits; i++) bits = s.step();
  assert.ok(bits && way(bits[0]) < 15 && way(bits[0]) > 8, "by itself: flat");
  assert.ok(s.gone);
  while (!s.rest) assert.equal(s.step(), null, "and only once");
  s.free();
});

test("a press that comes ten ticks late goes from where the gunner saw the stone", () => {
  const fly = (f: Flung) => f.z + f.vz * ((f.vy + Math.sqrt(f.vy * f.vy + 2 * 9.81 * f.y)) / 9.81);
  const go = (delay: number) => {
    const s = new Swing(R, 0.5);
    let saw = NaN, at = -1, bits: Flung[] | null = null;
    for (let i = 0; i < 600 && !bits; i++) {
      const f = s.pose().held[0];
      if (at < 0 && Math.hypot(f.vy, f.vz) > 6 && f.vz > 0 && Math.atan2(f.vy, f.vz) < 50 * DEG) {
        saw = Math.atan2(f.vy, f.vz);
        at = i;
      }
      if (at >= 0 && i === at + delay) s.loose(saw);
      bits = s.step();
    }
    s.free();
    return { far: fly(bits![0]), late: delay };
  };
  const now = go(0), later = go(10);
  assert.ok(Math.abs(now.far - later.far) < 2, `${now.far.toFixed(1)} m, and ten ticks late ${later.far.toFixed(1)} m`);
});

test("a machine knocked out while it throws lets go of what it holds as it is going", () => {
  for (const [s, wait, n] of [[new Swing(R, 0.5), 60, 1], [new Fling(R, 0.5), 8, CATAPULT.stones]] as const) {
    for (let i = 0; i < wait; i++) assert.equal(s.step(), null);
    s.break();
    assert.equal(s.step()?.length, n);
    assert.ok(s.gone);
    s.free();
  }
});

test("in a match: the pin, then the stone; it burns no powder, and it is a while before the next", () => {
  const sim = new SandboxSim(R, layout, { seed: 3, minions: 0, emplacements: armed("trebuchet") });
  const e = sim.emplacements[ENGINE_SLOT], at = throwAt(e, sim.engines!.floor(ENGINE_SLOT), -15, 5, -14);
  assert.ok(at, "his tower is in reach");
  sim.queue(0, { kind: "fire", emplacement: ENGINE_SLOT, yaw: at!.yaw, pitch: 0, charge: at!.charge, fuse: 0, spin: Spin.None });
  sim.queue(1, { kind: "loose", emplacement: ENGINE_SLOT, at: TREBUCHET.best });
  let pin = -1, muzzle = -1, landed: number[] | null = null, boulder = false, threw = false;
  for (let i = 0; i < 60 * 14 && !landed; i++) {
    sim.step();
    const f = sim.collect();
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      if (f.events[o] === EventKind.Pin) pin = i;
      if (f.events[o] === EventKind.Muzzle) muzzle = i;
      if (f.events[o] === EventKind.Landed) landed = [...f.events.slice(o + 1, o + 5)];
    }
    if (f.engineCount && f.engines[1] === EnginePhase.Throw && f.engines[9] === 1) threw = true;
    if (f.projectileCount && f.projectiles[0] === ProjectileKind.Boulder) boulder = true;
    assert.equal(f.engines.length, f.engineCount * ENGINE_STRIDE);
    assert.equal(f.projectiles.length, f.projectileCount * PROJECTILE_STRIDE);
  }
  assert.equal(pin, 0);
  assert.ok(muzzle > 100 && muzzle < 220, `the stone leaves after ${muzzle} ticks`);
  assert.ok(threw && boulder);
  assert.ok(sim.reload[ENGINE_SLOT] > 0);
  assert.ok(landed && Math.abs(landed[1] + 15) < 4 && Math.abs(landed[3] + 16) < 6, `it comes down on the tower: ${landed}`);
  sim.free();
});

test("it stands on its own ground, and men go round it; a match without one has none", () => {
  const sim = new SandboxSim(R, layout, { seed: 3, minions: 0, emplacements: armed("trebuchet") }), e = sim.emplacements[ENGINE_SLOT];
  for (const dz of [-4, 0, 3]) assert.equal(sim.nav.kind[navCell(e.x, e.z + dz)], NavKind.Blocked);
  assert.equal(sim.nav.kind[navCell(e.x + 4, e.z)], NavKind.Ground);
  sim.free();
  const plain = new SandboxSim(R, layout, { seed: 3, minions: 0 });
  assert.equal(plain.engines, null);
  assert.equal(plain.nav.kind[navCell(e.x, e.z)], NavKind.Ground);
  assert.equal(plain.collect().engineCount, 0);
  plain.free();
});

test("a catapult on a tower throws a bucketful over its own wall", () => {
  const sim = new SandboxSim(R, layout, { seed: 3, minions: 0, emplacements: armed("catapult", 2) });
  const floor = sim.engines!.floor(2);
  assert.ok(Math.abs(floor - 12) < 0.1, `on the tower's top: ${floor}`);
  const e = sim.emplacements[2], far = throwRange(e, 0.6, floor).far;
  sim.queue(0, { kind: "fire", emplacement: 2, yaw: 0, pitch: 0, charge: 0.6, fuse: 0, spin: Spin.None });
  let most = 0;
  const down: number[] = [];
  for (let i = 0; i < 60 * 6; i++) {
    sim.step();
    const f = sim.collect();
    most = Math.max(most, f.projectileCount);
    for (let k = 0; k < f.projectileCount; k++) if (f.projectiles[k * PROJECTILE_STRIDE] === ProjectileKind.Stones && f.projectiles[k * PROJECTILE_STRIDE + 3] < 0.6 && down.length < 200) down.push(f.projectiles[k * PROJECTILE_STRIDE + 4] - e.z);
  }
  assert.equal(most, CATAPULT.stones);
  const first = Math.min(...down);
  assert.ok(first > 20 && Math.abs(first - far) < 22, `they come down from ${first.toFixed(0)} m out (the scale says ${far.toFixed(0)})`);
  sim.free();
});

test("two tonnes on the roof take the floor under them, whole, and no other; the banner stands up on the next", () => {
  const sim = new SandboxSim(R, layout, { seed: 4, minions: 0, emplacements: armed("trebuchet") });
  const boards = layout.stones.filter((s) => s.castle === 0 && s.part === "storey"), top = Math.max(...boards.map((s) => s.y)), roof = boards.filter((s) => s.y > top - 0.1);
  const under = boards.filter((s) => s.y < top - 0.1), next = Math.max(...under.map((s) => s.y)), second = under.filter((s) => s.y > next - 0.1);
  const banner = sim.castle.bodies[layout.bannerIds[0]], was = banner.translation().y;
  // Straight down on it, as fast as one comes.
  const slot = sim.castle.fire(0, 30, 4, 0, -33, 4, { radius: 0.56, density: 2719, blast: 1, ricochet: true, power: 2.3, life: 600, heavy: true });
  assert.ok(slot >= 0);
  for (let i = 0; i < 240; i++) sim.step();
  assert.ok(roof.every((s) => sim.castle.dynamic[s.id]), "every board of the roof is down");
  assert.ok(second.filter((s) => !sim.castle.dynamic[s.id]).length > second.length / 2, "the floor below it holds");
  const p = banner.translation(), q = banner.rotation();
  assert.ok(p.y < was - 2 && p.y > next, `the banner came down one floor: ${was.toFixed(1)} to ${p.y.toFixed(1)}`);
  assert.ok(1 - 2 * (q.x * q.x + q.z * q.z) > 0.97, "and stands");
  sim.free();
});

test("where great stones are counted, what comes down on your grass is yours, the stream keeps its own, and one is dug up when there are none", () => {
  const FOE = ENGINE_SLOT + SLOTS_PER_CASTLE, both = MATCH_EMPLACEMENTS.map((e) => (e.id === ENGINE_SLOT || e.id === FOE ? { ...e, weapon: "trebuchet" as const, empty: undefined } : { ...e }));
  const sim = new SandboxSim(R, layout, { seed: 5, minions: 0, emplacements: both, stones: [0, 2] }), E = sim.engines!;
  const left = () => [E.stones(FOE), E.stones(ENGINE_SLOT)];
  assert.deepEqual(left(), [0, 2]);
  /** Throw one, and follow it until somebody has it: who, how many he has then, and where it lay. */
  const send = (charge: number, deg: number): number[] => {
    sim.reload[ENGINE_SLOT] = 0;
    sim.queue(sim.tick, { kind: "fire", emplacement: ENGINE_SLOT, yaw: 0, pitch: 0, charge, fuse: 0, spin: Spin.None });
    sim.queue(sim.tick + 1, { kind: "loose", emplacement: ENGINE_SLOT, at: deg * DEG });
    for (let i = 0; i < 60 * 40; i++) {
      sim.step();
      const f = sim.collect();
      for (let k = 0; k < f.eventCount; k++) if (f.events[k * EVENT_STRIDE] === EventKind.Heap) return [...f.events.slice(k * EVENT_STRIDE + 1, k * EVENT_STRIDE + 5)];
    }
    return [];
  };
  // Let go far too early, it goes up and comes down on the thrower's own side.
  const own = send(0, 84);
  assert.deepEqual([own[0], own[1]], [ENGINE_SLOT, 2], `it is rolled back to the engine it came from: ${own}`);
  assert.deepEqual(left(), [0, 2]);
  // Thrown well, it is a present.
  const gift = send(0.3, 45);
  assert.deepEqual([gift[0], gift[1]], [FOE, 1], `it is his now: ${gift}`);
  assert.deepEqual(left(), [1, 1]);
  // The last of them away, and none may be thrown; after a while the crew have found one in the field.
  send(0.3, 45);
  assert.deepEqual(left(), [2, 0]);
  sim.reload[ENGINE_SLOT] = 0;
  sim.queue(sim.tick, { kind: "fire", emplacement: ENGINE_SLOT, yaw: 0, pitch: 0, charge: 0.3, fuse: 0, spin: Spin.None });
  sim.step();
  assert.equal(E.swinging(ENGINE_SLOT), false, "nothing to throw");
  assert.equal(sim.reload[ENGINE_SLOT], 0);
  for (let i = 0; i < HEAP.dig + 5; i++) sim.step();
  assert.deepEqual(left(), [2, 1]);
  sim.free();
});

test("two tonnes on a keep's roof: in a siege the floor goes with it at once, in a battle it cracks under the first and goes with the second; out of the great gun, flat, the same in both", () => {
  // The boards of each floor that still hang where they were built, the topmost first.
  const floors = [...KEEP_STOREYS].reverse().map((c) => c * CASTLE_SHAPE.course);
  const boards = (sim: SandboxSim) => floors.map((y) => layout.stones.filter((s) => s.castle === 0 && s.part === "storey" && Math.abs(s.y - y) < 0.8 && !sim.castle.dynamic[s.id]).length);
  const high = layout.stones.filter((s) => s.castle === 0 && s.part === "storey" && Math.abs(s.y - floors[0]) < 0.8).sort((a, b) => a.x - b.x || a.z - b.z);
  // (The second a little way from the first, which is still lying up there.)
  const drop = (sim: SandboxSim, flat: boolean, top = high[0]) => {
    const p = WEAPONS.trebuchet.projectile;
    // (Down through the roof, from well over the battlements.)
    sim.castle.fire(top.x, top.y + 14, top.z, 0, -34, 0, { radius: p.radius, density: p.density, restitution: p.restitution, blast: p.blast, power: p.power, heavy: true, flat, life: 60 * 40 });
    for (let i = 0; i < 150; i++) sim.step();
  };
  for (const [battle, flat, first] of [[false, false, 0], [true, false, 1], [false, true, 1]] as const) {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0, battle });
    const whole = boards(sim)[0];
    assert.ok(whole > 0);
    drop(sim, flat);
    const one = boards(sim)[0];
    assert.ok(first ? one > whole * 0.5 : one < whole * 0.2, `battle ${battle}, flat ${flat}: ${one} of ${whole} boards hang after the first`);
    if (first) {
      drop(sim, flat, high[high.length - 1]);
      assert.ok(boards(sim)[0] < whole * 0.2, `battle ${battle}, flat ${flat}: ${boards(sim)[0]} of ${whole} after the second`);
    }
    sim.free();
  }
});
