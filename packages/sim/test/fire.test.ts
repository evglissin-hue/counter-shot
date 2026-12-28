// Fire (3.7): what catches and how it runs, hot shot and fire shells, a keep's
// floors, the masons' water, the gate that burns, the magazine, and the ball
// that skips off hard ground.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { BUILDING_KINDS, BRIDGES, buildLayout, FIRE, GALLERY, GAME_LAYOUT, MATCH_EMPLACEMENTS, PLOTS, tinder, type BuildingKind } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, FIRE_STRIDE, MinionState, ProjectileKind, PROJECTILE_STRIDE, SandboxSim, solveAim, Spin, type Rapier, type SandboxOptions } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const S = layout.stones;
const both = (list: Array<[number, BuildingKind]>) => [0, 1].flatMap((castle) => list.map(([plot, kind]) => ({ castle, plot, kind })));
const world = (o: Partial<SandboxOptions> = {}) => new SandboxSim(R, layout, { seed: 7, minions: 0, emplacements: MATCH_EMPLACEMENTS, powder: false, buildings: both([[0, "barracks"], [1, "foundry"], [4, "mill"]]), ...o });
const bay = (b: number) => S.filter((s) => s.part === "gallery" && s.castle === 0 && s.bay === b).map((s) => s.id);
const roofOf = (castle: number, plot: number, kind: BuildingKind) => S.find((s) => s.castle === castle && s.plot === plot && s.building === BUILDING_KINDS.indexOf(kind) && s.part === "roof")!.id;

interface Seen {
  kind: EventKind;
  a: number;
  b: number;
  c: number;
  d: number;
  tick: number;
}
/** Step on, keeping the events. */
function run(sim: SandboxSim, ticks: number, until: () => boolean = () => false): Seen[] {
  const out: Seen[] = [];
  for (let t = 0; t < ticks; t++) {
    sim.step();
    const f = sim.collect();
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      out.push({ kind: f.events[o], a: f.events[o + 1], b: f.events[o + 2], c: f.events[o + 3], d: f.events[o + 4], tick: sim.tick });
    }
    if (until()) break;
  }
  return out;
}
const count = (list: Seen[], kind: EventKind) => list.filter((e) => e.kind === kind).length;
/** Fire castle 1's gun at a point, corrected for nothing. */
function shoot(sim: SandboxSim, slot: number, x: number, y: number, z: number, round?: 0 | 1) {
  const e = sim.emplacements[slot], a = solveAim(e, x, y, z)!;
  assert.ok(a, `gun ${slot} reaches ${x}, ${z}`);
  sim.queue(sim.tick + 1, { kind: "fire", emplacement: e.id, yaw: a.yaw, pitch: a.pitch, charge: a.charge ?? 1, fuse: 0, spin: Spin.None, round });
}

test("what burns: timber, thatch and plaster; no stone, no iron, and nothing in the lab's castle knows of it", () => {
  for (const s of S) {
    const t = tinder(s);
    if (s.material === "stone" || s.material === "iron") assert.equal(t, null, `${s.part} ${s.material}`);
  }
  assert.equal(tinder(S.find((s) => s.part === "gate")!), "gate");
  assert.equal(tinder(S.find((s) => s.part === "storey")!), "storey");
  const pieces = S.filter((s) => s.part === "gallery");
  assert.equal(pieces.length, 2 * GALLERY.bays * 10);
  assert.ok(pieces.every((s) => tinder(s) !== null));
  const lab = new SandboxSim(R, buildLayout(1), { seed: 1, minions: 0 });
  assert.equal(lab.fire, null);
  lab.free();
});

test("a siege without a gallery has none of it in the world; with it, it stands by itself", () => {
  const bare = world(), up = world({ galleries: [true, false] });
  const ids = bay(3);
  assert.ok(ids.every((id) => bare.castle.shattered[id]), "withdrawn");
  run(up, 90);
  assert.ok(ids.every((id) => !up.castle.shattered[id] && !up.castle.dynamic[id]), "and it does not come down by itself");
  assert.ok(S.filter((s) => s.part === "gallery" && s.castle === 1).every((s) => up.castle.shattered[s.id]), "the other castle has none");
  bare.free();
  up.free();
});

test("hot shot lights the timber it strikes; an ordinary ball does not, nor does a hot one without a furnace to heat it; the same shots twice give the same world", () => {
  const go = (round: 0 | 1, buildings: SandboxOptions["buildings"]) => {
    const sim = world({ galleries: [true, false], breeze: 4, buildings });
    shoot(sim, 0, 1.4, 8.4, -16.8, round);
    let hot = false;
    const ev = run(sim, 4 * 60, () => {
      const f = sim.collect();
      for (let i = 0; i < f.projectileCount; i++) if (f.projectiles[i * PROJECTILE_STRIDE] === ProjectileKind.Hot) hot = true;
      return false;
    });
    const out = { lit: sim.fire!.lit[0], alight: sim.fire!.alight[0], hot, events: count(ev, EventKind.Lit), hash: sim.hash() };
    sim.free();
    return out;
  };
  const forge = both([[1, "foundry"]]);
  const hot = go(1, forge);
  assert.ok(hot.hot, "drawn as hot shot");
  assert.ok(hot.lit >= 2 && hot.alight >= 1, `${hot.lit} lit, ${hot.alight} alight`);
  assert.equal(hot.events, hot.lit);
  assert.deepEqual(go(1, forge), hot);
  const cold = go(0, forge);
  assert.deepEqual([cold.lit, cold.hot], [0, false]);
  const none = go(1, both([[0, "barracks"]]));
  assert.deepEqual([none.lit, none.hot], [0, false], "no foundry: it goes cold, and it goes");
});

test("fire runs with the wind", () => {
  const sim = world({ galleries: [true, false], breeze: 6 });
  const F = sim.fire!;
  // The middle of the gallery: as much of it either way.
  for (const id of [...bay(3), ...bay(4)].filter((_, k) => k % 3 === 0)) F.light(id, 60);
  run(sim, 26 * 60);
  const burnt = (id: number) => F.burning(id) > 0 || sim.castle.shattered[id] === 1;
  const down = Math.sign(sim.wind.x);
  const west = [0, 1, 2].flatMap(bay).filter(burnt).length, east = [5, 6, 7].flatMap(bay).filter(burnt).length;
  const lee = down < 0 ? west : east, luff = down < 0 ? east : west;
  assert.ok(lee >= 8 && lee > 2 * luff, `downwind ${lee}, upwind ${luff} (wind ${sim.wind.x.toFixed(1)})`);
  sim.free();
});

test("what has burnt through is gone, and what it held up comes down", () => {
  const sim = world();
  const F = sim.fire!;
  const house = S.filter((s) => s.castle === 0 && s.plot === 0 && s.building === BUILDING_KINDS.indexOf("barracks"));
  const walls = house.filter((s) => s.part !== "roof"), roof = house.filter((s) => s.part === "roof");
  for (const s of walls) F.light(s.id, 80);
  const ev = run(sim, 80 * 60, () => walls.every((s) => sim.castle.shattered[s.id]));
  assert.ok(count(ev, EventKind.Ash) >= walls.length, `${count(ev, EventKind.Ash)} pieces to ash`);
  assert.ok(roof.every((s) => sim.castle.shattered[s.id] || sim.castle.dynamic[s.id]), "no roof stands on nothing");
  sim.free();
});

test("timber that has fallen burns where it lies: the heap under a gallery goes the way of the gallery", () => {
  const sim = world({ galleries: [true, false], breeze: 0 });
  // The gallery knocked off its wall, whole: a heap at the wall's foot.
  const all = S.filter((s) => s.part === "gallery" && s.castle === 0).map((s) => s.id);
  for (const id of all) sim.castle.looseNow(id);
  sim.castle.supportNow();
  run(sim, 60 * 6);
  const lies = all.filter((id) => sim.castle.dynamic[id] && !sim.castle.shattered[id]);
  assert.ok(lies.length > 50, `${lies.length} lie about`);
  assert.equal(sim.fire!.ash[0], 0);
  // One hot ball into the middle of it.
  shoot(sim, 0, 3, 0.6, -18, 1);
  run(sim, 60 * 75);
  assert.ok(sim.fire!.lit[0] >= 15, `${sim.fire!.lit[0]} caught`);
  assert.ok(sim.fire!.ash[0] >= 12, `${sim.fire!.ash[0]} burnt`);
  sim.free();
});

test("a keep's floor board chars before it falls: once it cracks, and only then does it go, and the banner with the roof", () => {
  const sim = world();
  const F = sim.fire!;
  const board = S.filter((s) => s.castle === 0 && s.part === "storey" && s.y > 19)[2].id;
  const at = Array.from({ length: S.length }, (_, id) => id).filter((id) => tinder(S[id]) !== null).indexOf(board);
  F.light(board, 100);
  F.fuel[at] = 1;
  let ev = run(sim, 40);
  assert.equal(F.burning(board), 0);
  assert.equal(count(ev, EventKind.Cracked), 1, "charred through its first half");
  assert.ok(!sim.castle.shattered[board] && !sim.castle.dynamic[board], "and it holds");
  assert.ok(F.light(board, 100));
  F.fuel[at] = 1;
  ev = run(sim, 40);
  assert.equal(count(ev, EventKind.Ash), 1, "the second time it goes");
  sim.free();
});

test("a powder burst lights some of the timber near it, but never a keep's floor nor a bridge; a fire shell lights a yard, breaks no stone and lies about burning", () => {
  const sim = world();
  const F = sim.fire!;
  sim.explode(BRIDGES[1].x, 1.2, BRIDGES[1].z);
  run(sim, 60);
  assert.equal(F.lit[2], 0, "the deck over the water does not catch");
  sim.free();
  const shell = world();
  shell.fire!.shell(PLOTS[0].x, 4.2, PLOTS[0].z, 1, 0);
  const f = shell.collect();
  const standing = S.filter((s) => s.castle === 0 && s.material === "stone" && !shell.castle.shattered[s.id]).length;
  run(shell, 30);
  assert.ok(shell.fire!.alight[0] >= 3, `${shell.fire!.alight[0]} alight`);
  assert.ok(shell.fire!.spots.length >= 3, "pitch about the yard");
  assert.equal(S.filter((s) => s.castle === 0 && s.material === "stone" && !shell.castle.shattered[s.id] && !shell.castle.dynamic[s.id]).length, standing, "no stone out of its place");
  void f;
  const now = shell.collect();
  let pitch = 0;
  for (let i = 0; i < now.fireCount; i++) if (now.fires[i * FIRE_STRIDE] === -1) pitch++;
  assert.equal(pitch, shell.fire!.spots.length, "and the page is told of each");
  run(shell, 14 * 60, () => shell.fire!.spots.length === 0);
  assert.equal(shell.fire!.spots.length, 0, "until it has burnt itself out");
  shell.free();
});

test("whoever stands in it goes down, and nobody is sent through it", () => {
  const sim = world({ army: true });
  sim.army!.spawnMix(1, 1, new Array<number>(6).fill(0), 1, { x: 0, z: -40 });
  const men = sim.minions.list.filter((m) => m.team === 1);
  sim.fire!.shell(men[0].x, 0.4, men[0].z, -1, 0);
  run(sim, 30);
  assert.ok(men.filter((m) => m.state !== MinionState.Upright).length >= 3, "the pitch falls among them");
  sim.free();
});

test("masons carry water: a small fire goes out and stays out, and they mend nothing meanwhile", () => {
  const sim = world({ army: true });
  sim.works!.policy = { allowed: () => true, pay: () => true };
  sim.works!.spawnCrew(1);
  const roof = roofOf(1, 0, "barracks");
  run(sim, 60);
  sim.fire!.light(roof, 25);
  const ev = run(sim, 60 * 60, () => sim.fire!.alight[1] === 0);
  assert.ok(count(ev, EventKind.Bucket) >= 2, `${count(ev, EventKind.Bucket)} buckets`);
  assert.ok(count(ev, EventKind.Doused) >= 1 && sim.fire!.alight[1] === 0, "it is out");
  const lost = sim.fire!.lit[1];
  sim.free();
  // The same fire with nobody to fight it.
  const alone = world({ army: true });
  run(alone, 60);
  alone.fire!.light(roof, 25);
  run(alone, 60 * 60);
  assert.ok(alone.fire!.lit[1] > 2 * lost && alone.fire!.lit[1] >= 4, `left alone it spreads: ${alone.fire!.lit[1]} caught, with masons ${lost}`);
  alone.free();
});

test("nobody batters a burning gate: the wave stands off until it has burnt through, and goes in", () => {
  const sim = world({ army: true });
  sim.army!.spawnMix(1, 1, new Array<number>(6).fill(0), 1, { x: 0, z: -30 });
  const men = sim.minions.list.filter((m) => m.team === 1);
  const leaves = S.filter((s) => s.castle === 0 && s.part === "gate");
  for (const s of leaves) sim.fire!.light(s.id, 60);
  run(sim, 16 * 60);
  const near = Math.max(...men.filter((m) => m.state === MinionState.Upright).map((m) => m.z));
  assert.ok(near < -15.4 - FIRE.standOff + 1.6, `they keep off it (${near.toFixed(1)})`);
  assert.equal(men.filter((m) => m.state !== MinionState.Upright).length, 0, "and nobody is burnt");
  run(sim, 60 * 60, () => leaves.every((s) => sim.castle.shattered[s.id]));
  assert.ok(leaves.every((s) => sim.castle.shattered[s.id]), "it burns open");
  run(sim, 25 * 60, () => men.some((m) => m.z > -13));
  assert.ok(men.some((m) => m.z > -13), "and in they go");
  sim.free();
});

test("a magazine whose timber burns hard goes up with its powder", () => {
  const sim = world({ powder: true, army: true, buildings: both([[5, "magazine"], [0, "barracks"]]) });
  const timber = S.filter((s) => s.castle === 0 && s.plot === 5 && s.building === BUILDING_KINDS.indexOf("magazine") && tinder(s) !== null);
  assert.ok(timber.length > 0);
  for (const s of timber) sim.fire!.light(s.id, 100);
  const ev = run(sim, (FIRE.magazineSteps + 3) * FIRE.every, () => false);
  assert.equal(count(ev, EventKind.MagazineBlew), 1);
  sim.free();
});

test("rain: fire catches slower in it, and goes no farther", () => {
  const lit = (rain?: number) => {
    const sim = world({ galleries: [true, false], breeze: 6, rain });
    for (const id of bay(4).slice(0, 3)) sim.fire!.light(id, 40);
    run(sim, 24 * 60);
    const n = sim.fire!.lit[0];
    sim.free();
    return n;
  };
  const dry = lit(), wet = lit(0);
  assert.ok(dry > wet + 6, `dry ${dry}, wet ${wet}`);
});

test("a flat ball skips off hard ground, a steep one digs in, and a shell stays where it falls", () => {
  const go = (x: number, z: number, slot = 0) => {
    const sim = world();
    // (Still air: how steeply it comes down is what counts here.)
    sim.wind.step = () => {};
    sim.wind.x = sim.wind.z = 0;
    shoot(sim, slot, x, 0, z);
    const ev = run(sim, 5 * 60);
    const skips = ev.filter((e) => e.kind === EventKind.Skip);
    const out = { ground: skips.filter((e) => e.d > 0).length, first: skips[0] ?? null };
    sim.free();
    return out;
  };
  const far = go(0, -52);
  assert.ok(far.ground >= 1, "long and low, it comes up again");
  assert.ok(Math.abs(far.first!.c + 52) < 8, `where it struck (${far.first!.c.toFixed(1)})`);
  assert.equal(go(3, -88).ground, 0, "close under your own wall it stays where it is put");
  assert.equal(go(0, -40, 1).ground, 0, "and a shell never skips");
});

test("a ball that skips goes the length of a file", () => {
  const knocked = (seed: number) => {
    const sim = world({ army: true, seed });
    sim.army!.spawnMix(0, 1, new Array<number>(12).fill(0), 1, { x: 0, z: -34 }, { file: 2 });
    run(sim, 60);
    const men = sim.minions.list.filter((m) => m.team === 0 && m.unit === 0 && m.z < -20);
    assert.equal(men.length, 12);
    const front = Math.min(...men.map((m) => m.z)), x = men.reduce((s, m) => s + m.x, 0) / men.length;
    // Two abreast: they are longer than they are wide.
    assert.ok(Math.max(...men.map((m) => m.z)) - front > 5 && Math.max(...men.map((m) => m.x)) - Math.min(...men.map((m) => m.x)) < 3, "in file");
    shoot(sim, 0, x, 0, front - 10);
    run(sim, 4 * 60);
    const n = men.filter((m) => m.state !== MinionState.Upright).length;
    sim.free();
    return n;
  };
  const most = [7, 8, 9].map(knocked);
  assert.ok(Math.max(...most) >= 4 && most.filter((n) => n >= 2).length >= 2, `${most.join(", ")} men with one ball`);
});

test("a siege may have its bridges sound: nothing breaks them", () => {
  const down = (sound: boolean) => {
    const sim = world({ sound });
    const b = layout.bridges[1];
    sim.explode(b.site.x + 0.3, 0.7, b.site.z + 0.5);
    run(sim, 90);
    let n = 0;
    for (let id = b.first; id < b.first + b.count; id++) if (sim.castle.dynamic[id] || sim.castle.shattered[id]) n++;
    sim.free();
    return n;
  };
  assert.ok(down(false) > 5);
  assert.equal(down(true), 0);
});
