import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, COURTYARD, DECK_TOP, GAME_LAYOUT, GARRISON, holdMarker, inCourtyard, MATCH_EMPLACEMENTS, MUSTER, STREAM, Unit } from "@keepfall/content";
import { Action, MinionState, navCell, NavKind, Order, SandboxSim, type Minion, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const world = (seed = 7) => new SandboxSim(R, layout, { seed, minions: 0, army: true, powder: false, emplacements: MATCH_EMPLACEMENTS });
const upright = (sim: SandboxSim, team: number): Minion[] => sim.minions.list.filter((m) => m.team === team && m.state === MinionState.Upright);
const run = (sim: SandboxSim, seconds: number, each?: (sim: SandboxSim) => void) => {
  for (let i = 0; i < seconds * 60; i++) {
    sim.step();
    each?.(sim);
  }
};
const LEFT = 0, CENTRE = 1, RIGHT = 2;

test("waves march down the centre road, cross on the deck and fight where they meet", () => {
  const sim = world();
  sim.army!.spawnWave(1, CENTRE, 8);
  sim.army!.spawnWave(0, CENTRE, 8);
  let onDeck = 0, fights = 0;
  run(sim, 45, (s) => {
    for (const m of s.minions.list) {
      if (m.state !== MinionState.Upright) continue;
      if (m.action === Action.Fight) fights++;
      if (m.z > -80 && m.z < -70 && Math.abs(m.y - DECK_TOP) < 0.03) onDeck++;
    }
  });
  assert.ok(onDeck > 100, `walked on the deck (${onDeck} minion-ticks at deck height)`);
  assert.ok(fights > 100, `fought (${fights} minion-ticks fighting)`);
  const down = sim.minions.list.filter((m) => m.state !== MinionState.Upright).length;
  assert.ok(down >= 6, `${down} knocked down`);
  // The fight was on and around the bridge: most of the fallen lie on the deck or the banks (a spread fight on a 3 m deck
  // knocks one or two off it, the army pass), and nobody sinks through the stream's bed.
  const fallen = sim.minions.list.filter((m) => m.state !== MinionState.Upright);
  const wet = fallen.filter((m) => m.parts[0].translation().y < -1.2).length;
  assert.ok(wet * 4 <= fallen.length, `${wet} of ${fallen.length} fallen lie in the stream`);
  for (const m of fallen) assert.ok(m.parts[0].translation().y > STREAM.level - STREAM.depth - 0.3, `minion ${m.id} lies at ${m.parts[0].translation().y.toFixed(2)}`);
  sim.free();
});

test("an unopposed wave batters the enemy gate loose and gathers in the courtyard", () => {
  const sim = world();
  sim.army!.spawnWave(1, CENTRE, 8, { x: 0, z: -42 });
  const leaves = layout.stones.filter((s) => s.castle === 0 && s.part === "gate").map((s) => s.id);
  let battered = 0;
  run(sim, 50, (s) => {
    for (const m of upright(s, 1)) if (m.action === Action.Batter) battered++;
  });
  assert.ok(battered > 200, `battered (${battered} minion-ticks)`);
  for (const id of leaves) assert.equal(sim.castle.dynamic[id], 1, `gate leaf ${id} came loose after ${sim.army!.gateHits.get(id)} blows`);
  const c = COURTYARD[0];
  const inside = upright(sim, 1).filter((m) => m.x >= c.x0 - 1 && m.x <= c.x1 + 1 && m.z >= c.z0 - 1 && m.z <= c.z1 + 1);
  assert.ok(inside.length >= 5, `${inside.length} gathered in the enemy courtyard`);
  // Only the gate gave way: the wall over it still stands.
  const wall = layout.stones.filter((s) => s.castle === 0 && s.part === "wall" && sim.castle.dynamic[s.id]).length;
  assert.equal(wall, 0, "no wall pieces came loose");
  sim.free();
});

test("with the centre bridge down, the next wave takes another bridge together and holds at its marker", () => {
  const sim = world();
  const s = layout.bridges[1].site;
  sim.explode(s.x + 0.3, DECK_TOP - 0.4, s.z + 0.5);
  run(sim, 4);
  assert.deepEqual(sim.bridgesOpen(), [true, false, true]);
  sim.army!.setOrder(1, Order.Hold);
  sim.army!.spawnWave(1, CENTRE, 8);
  run(sim, 1);
  const routes = new Set(upright(sim, 1).map((m) => m.route));
  assert.equal(routes.size, 1, "the wave stays together");
  const route = [...routes][0];
  assert.notEqual(route, CENTRE, "it left the centre road");
  run(sim, 55);
  const mark = holdMarker(1, route === LEFT ? "left" : "right");
  const team = upright(sim, 1);
  assert.equal(team.length, 8);
  for (const m of team) {
    assert.ok(Math.abs(m.x - mark.x) < 5 && m.z < mark.z + 1.6 && m.z > mark.z - 6, `holds near (${mark.x}, ${mark.z.toFixed(1)}): at (${m.x.toFixed(1)}, ${m.z.toFixed(1)})`);
    assert.equal(m.action, Action.Stand);
  }
  sim.free();
});

test("on Push a wave goes in through a breach in the wall and leaves the gate alone", () => {
  const sim = world();
  // Two long gun balls at the foot of the enemy front wall, west of the gate.
  for (const [k, x] of [[0, -8.5], [1, -7.5]] as const) {
    sim.queue(10 + k * 250, { kind: "fire", emplacement: 0, yaw: Math.atan2(x, 120), pitch: 0.0252, charge: 1, fuse: 0, spin: 0 });
  }
  run(sim, 14);
  sim.army!.setOrder(1, Order.Push);
  sim.army!.spawnWave(1, CENTRE, 8, { x: -6, z: -40 });
  let battered = 0;
  run(sim, 30, (s) => {
    for (const m of upright(s, 1)) if (m.action === Action.Batter) battered++;
  });
  assert.equal(battered, 0, "nobody battered the gate");
  // 3.4: the two balls also cut the east foot of the front left tower, which topples towards the gate and may knock a
  // leaf off; what matters here is that no man battered it.
  assert.equal(sim.army!.gateHits.size, 0, "no blow fell on the gate");
  const inside = upright(sim, 1).filter((m) => m.z > -13);
  assert.ok(inside.length >= 5, `${inside.length} inside the enemy walls`);
  sim.free();
});

test("the fallen stay as floor to walk on, and past the cap the oldest sink and leave the world", () => {
  const sim = world();
  sim.minions.cap = 10;
  for (let k = 0; k < 3; k++) sim.army!.spawnWave(1, CENTRE, 8, { x: -3 + k * 3, z: -100 });
  run(sim, 0.2);
  const bodiesBefore = sim.castle.world.bodies.len();
  sim.explode(0, 0.5, -101);
  run(sim, 12);
  const states = sim.minions.list.map((m) => m.state);
  const gone = states.filter((s) => s === MinionState.Gone).length;
  const lying = states.filter((s) => s === MinionState.Frozen || s === MinionState.Ragdoll).length;
  assert.ok(gone >= 8, `${gone} sank and left the world`);
  assert.ok(lying <= 10, `${lying} bodies stay`);
  // The world holds exactly the bodies that stay: the 24 capsules became ragdolls, and the sunk ones left.
  assert.equal(sim.castle.world.bodies.len(), bodiesBefore - 24 + lying * 11, "the sunk bodies left the world");
  // A frozen body raises the floor under it: walkable rubble.
  const body = sim.minions.list.find((m) => m.state === MinionState.Frozen)!;
  const p = body.parts[0].translation();
  assert.equal(sim.nav.kind[navCell(p.x, p.z)], NavKind.Rubble, "the ground under a body is rubble to scramble over");
  const f = sim.collect();
  assert.ok(f.gone.length >= 8, "the frame reports who left");
  sim.free();
});

test("a man left on a stone that settled under him lets himself down and marches on; off a height nobody could, he does not", () => {
  const sim = world();
  const nav = sim.nav as unknown as { kind: Uint8Array; floor: Float32Array; topo: number };
  // Three cells by three of a block's top, `up` m over the road, and him in the middle of it.
  const heap = (x: number, z: number, up: number): Minion => {
    sim.army!.spawnWave(1, CENTRE, 1, { x, z });
    const m = upright(sim, 1).at(-1)!;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const c = navCell(m.x + i * 0.5, m.z + j * 0.5);
      nav.kind[c] = NavKind.Rubble;
      nav.floor[c] = m.y + up;
    }
    nav.topo++;
    m.y += up;
    return m;
  };
  const low = heap(-3, -100, 1.3), high = heap(4, -100, 3.4);
  const from = [low.z, high.z], top = high.y;
  let fell = 0;
  run(sim, 6, () => {
    if (low.state !== MinionState.Upright) fell++;
  });
  assert.equal(fell, 0, "he got down on his feet");
  assert.ok(low.y < 0.6 && low.z > from[0] + 3, `he is down and on his way (y ${low.y.toFixed(2)}, ${(low.z - from[0]).toFixed(1)} m on)`);
  assert.ok(high.state === MinionState.Upright && Math.abs(high.y - top) < 0.05 && Math.abs(high.z - from[1]) < 0.8, `the other stays where he is (y ${high.y.toFixed(2)})`);
  sim.free();
});

test("a company that forms up where rubble lies appears beside it, before the gate and in its yard, and nobody is killed by it", () => {
  // (Eight men who formed up in a heap in their stormed yard were all killed by it on the spot: their own bodies sent the stones flying.)
  const sim = world(), C = sim.castle, muster = MUSTER[0], G = GARRISON.muster;
  // Stones of its own rear wall where the ranks form up: a few before the gate, and a heap of them, four high, inside.
  const spare = layout.stones.filter((s) => s.castle === 0 && s.part === "wall" && s.course >= 5 && s.z > 10 && s.hx < 1.2 && s.hz < 1.2).slice(0, 22);
  assert.equal(spare.length, 22);
  spare.forEach((s, k) => {
    const j = k - 6, at = k < 6 ? { x: muster.x - 1.9 + (k % 3) * 1.9, y: 0.3, z: muster.z + Math.floor(k / 3) * 1.6 } : { x: G.x + G.beside[1] + (j % 2) * 1.3, y: 0.3 + Math.floor(j / 4) * 0.52, z: G.z - (Math.floor(j / 2) % 2) * 2.4 };
    C.knockLoose(s.id, 0, 0, 0);
    C.bodies[s.id].setTranslation(at, true);
  });
  run(sim, 1);
  const before = upright(sim, 0).length;
  sim.army!.spawnMix(0, CENTRE, new Array(8).fill(Unit.Pikeman));
  sim.army!.spawnMix(0, CENTRE, new Array(8).fill(Unit.Pikeman), 0, undefined, { inside: true, nth: 1 });
  const men = upright(sim, 0).slice(before);
  assert.equal(men.length, 16);
  for (const [k, m] of men.entries()) {
    assert.equal(inCourtyard(0, m.x, m.z), k >= 8, `man ${k} on his own side of the wall`);
    for (const o of men) assert.ok(o === m || Math.hypot(o.x - m.x, o.z - m.z) > 0.8, "nobody in another's place");
    for (const s of spare) {
      const t = C.bodies[s.id].translation();
      assert.ok(Math.hypot(t.x - m.x, t.z - m.z) > 0.45, "nobody in a stone");
    }
  }
  // And they walk off among loose stones without sending those into each other.
  run(sim, 2);
  assert.deepEqual(men.filter((m) => m.state !== MinionState.Upright).map((m) => men.indexOf(m)), [], "all on their feet");
  // Where nothing lies they form up in their ranks as before.
  const near = sim.minions.list.length;
  sim.army!.spawnWave(1, CENTRE, 4);
  for (const m of sim.minions.list.slice(near)) assert.ok(Math.abs(m.z - MUSTER[1].z) < 0.2, "in the front rank");
  sim.free();
});

test("nobody appears in a gap among the rubble that he could not walk out of", () => {
  const sim = world(), C = sim.castle, nav = sim.nav as unknown as { kind: Uint8Array; roomy(c: number, n: number): boolean }, P = { x: MUSTER[0].x + 0.7, z: MUSTER[0].z };
  assert.ok(nav.roomy(navCell(P.x, P.z), 240), "open ground before the gate");
  // Shut in, a metre and a half all round him; and there is rubble about.
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (Math.max(Math.abs(i), Math.abs(j)) >= 3) nav.kind[navCell(P.x + i * 0.5, P.z + j * 0.5)] = NavKind.Blocked;
  assert.ok(!nav.roomy(navCell(P.x, P.z), 240));
  const s = layout.stones.find((q) => q.castle === 0 && q.part === "wall" && q.course >= 5 && q.z > 10)!;
  C.knockLoose(s.id, 0, 0, 0);
  C.bodies[s.id].setTranslation({ x: 6, y: 0.3, z: MUSTER[0].z }, true);
  const [x, z] = sim.army!.room(0, P.x, P.z);
  assert.ok(Math.max(Math.abs(x - P.x), Math.abs(z - P.z)) > 1.9 && Math.hypot(x - P.x, z - P.z) < 4, `put at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  assert.ok(nav.roomy(navCell(x, z), 240));
  sim.free();
});
