// December 28 (content's BREACH, the owner: "multiple times direct hits with a cannon, and not a single block would fall"): what
// a ball does to masonry it has been at before, at an edge, and when it only brushes past; and what becomes of a keep's banner
// when the keep goes over low, or only loses its head.
import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { BREACH, CASTLE_SHAPE, KEEP_STOREYS, layoutFor, STRUCTURE, structureList, WEAPONS, type CastleLayout, type FortName } from "@keepfall/content";
import { SandboxSim, StaticState, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const P = WEAPONS.longGun.projectile, S = CASTLE_SHAPE;
const FACE = S.keepZ - S.keepHalf;
const castles = new Map<FortName, CastleLayout>();
const castle = (fort: FortName) => castles.get(fort) ?? castles.set(fort, layoutFor([fort, "square"])).get(fort)!;
const world = (fort: FortName) => new SandboxSim(R, castle(fort), { seed: 7, minions: 0 });

/** How much of castle 0 is gone to dust, or lies more than half a metre from where it was laid. */
function down(sim: SandboxSim, lay: CastleLayout): number {
  let n = 0;
  for (const id of sim.castle.dynList) {
    const s = lay.stones[id];
    if (s.castle !== 0 || s.part === "banner") continue;
    const t = sim.castle.shattered[id] ? null : sim.castle.bodies[id].translation();
    if (!t || Math.hypot(t.x - s.x, t.y - s.y, t.z - s.z) > 0.5) n++;
  }
  return n;
}
/** A round shot at so many m/s, from fifteen metres short of (x, y, z) as the gate gun's come in; three seconds later, what more is down. */
function shot(sim: SandboxSim, lay: CastleLayout, x: number, y: number, z: number, v: [number, number, number] = [0, -9, 100]): number {
  const was = down(sim, lay), k = 15 / Math.hypot(...v);
  sim.castle.fire(x - v[0] * k, y - v[1] * k, z - v[2] * k, ...v, { radius: P.radius, density: P.density, restitution: P.restitution, blast: P.blast, ricochet: true, gravity: 0, power: P.power, life: 180 });
  for (let i = 0; i < 180; i++) sim.step();
  return down(sim, lay) - was;
}

for (const fort of ["square", "cairn"] as const) {
  test(`${fort}: a ball at the keep brings some of it down, and so does the next one in the same place, in the middle and at the edge`, () => {
    for (const [x, y] of [[0, 8], [-3, 12.5], [4.7, 10]] as const) {
      const sim = world(fort), lay = castle(fort), n = [shot(sim, lay, x, y, FACE), shot(sim, lay, x, y, FACE)];
      assert.ok(n[0] >= 1 && n[1] >= 1, `at ${x}, ${y}: ${n.join(" and ")} pieces`);
      sim.free();
    }
  });
}

test("a stone knocked loose and still in its place is broken up by the ball that strikes it; a ball that has lost its way in the rubble leaves it be", () => {
  const lay = castle("square");
  for (const [speed, goes] of [[90, true], [BREACH.still - 8, false]] as const) {
    const sim = world("square");
    const s = lay.stones.filter((q) => q.castle === 0 && q.part === "wall" && q.course === 4 && Math.abs(q.x - 7) < 1).sort((a, b) => a.z - b.z)[0];
    sim.castle.knockLoose(s.id, 0, 0, 0);
    for (let i = 0; i < 30; i++) sim.step();
    assert.ok(sim.castle.dynamic[s.id] && !sim.castle.shattered[s.id], "loose, in its place");
    shot(sim, lay, s.x, s.y, s.z - s.hz, [0, 0, speed]);
    const p = sim.castle.shattered[s.id] ? null : sim.castle.bodies[s.id].translation();
    const gone = !p || Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) > 0.5;
    assert.equal(gone, goes, `struck at ${speed} m/s`);
    sim.free();
  }
});

test("a stone that slid part of the way out of its wall is struck like the wall; one that lies on the ground out in front goes to dust", () => {
  const lay = castle("square");
  for (const out of [0.8, 6]) {
    const sim = world("square");
    const s = lay.stones.filter((q) => q.castle === 0 && q.part === "wall" && q.course === 0 && Math.abs(q.x - 7) < 1).sort((a, b) => a.z - b.z)[0];
    sim.castle.knockLoose(s.id, 0, 0, 0);
    sim.castle.bodies[s.id].setTranslation({ x: s.x, y: s.y, z: s.z - out }, true);
    // (Three seconds on, it has settled where it lies.)
    for (let i = 0; i < 240; i++) sim.step();
    const at = sim.castle.bodies[s.id].translation();
    assert.ok(!sim.castle.standsInPlace(s.id) && Math.abs(s.z - at.z - out) < 0.4, `lies ${(s.z - at.z).toFixed(2)} m out`);
    shot(sim, lay, at.x, at.y, at.z - s.hz, [0, -2, 95]);
    assert.equal(sim.castle.shattered[s.id], 1, `struck ${out} m out of its wall`);
    sim.free();
  }
});

test("a ball that glances off a wall takes the stone it brushed along", () => {
  const lay = castle("square"), sim = world("square");
  // Along the face of the front wall, clear of the gate, and a few degrees into it.
  const n = shot(sim, lay, 7, 4.2, -S.half - S.wallThick / 2, [96, 0, 20]);
  assert.ok(n >= 1, `${n} pieces`);
  sim.free();
});

const L = (lay: CastleLayout) => structureList(lay)[0];
/** Dust the front of the keep and half its sides, courses c0 to c1: it goes over to the front. */
function cut(sim: SandboxSim, lay: CastleLayout, c0: number, c1: number) {
  for (const id of L(lay).stones) {
    const s = lay.stones[id], x = s.x - L(lay).cx, z = s.z - L(lay).cz;
    if (s.part === "keep" && s.course >= c0 && s.course <= c1 && (z < -3 || (Math.abs(x) > 3 && z < 0.5)) && !sim.castle.dynamic[id]) sim.castle.dust(id);
  }
  sim.castle.supportNow();
}
/** Dust whatever of the keep is there for the picking. */
function dust(sim: SandboxSim, lay: CastleLayout, which: (s: CastleLayout["stones"][number]) => boolean) {
  for (const id of L(lay).stones) if (!sim.castle.dynamic[id] && which(lay.stones[id])) sim.castle.dust(id);
  sim.castle.supportNow();
}
/** Step until the banner is down, so many seconds at the most: when it was (s), or -1; and whether the keep went over on the way. */
function watch(sim: SandboxSim, secs: number): { down: number; over: number } {
  let over = -1;
  for (let i = 0; i < secs * 60; i++) {
    sim.step();
    if (over < 0 && sim.statics!.status(0).state >= StaticState.Toppling) over = i / 60;
    if (sim.castle.toppled[0]) return { down: i / 60, over };
  }
  return { down: -1, over };
}

for (const [where, course] of [["low", KEEP_STOREYS[0] + 2], ["above its middle floor", STRUCTURE.headless + 2]] as const) {
  test(`a keep that goes over takes its banner with it: cut ${where}`, () => {
    const lay = castle("square"), sim = world("square");
    cut(sim, lay, course, course + 3);
    const r = watch(sim, 25);
    assert.ok(r.over >= 0 && r.down >= 0, JSON.stringify(r));
    // It tips for a second or two; and then it is over, wherever the banner has been left.
    assert.ok(r.down - r.over < STRUCTURE.tipTicks / 60 + STRUCTURE.over / 60 + 0.2, JSON.stringify(r));
    assert.equal(sim.statics!.status(0).state, StaticState.Fallen);
    sim.free();
  });
}

test("a keep whose banner had dropped a floor already loses only its head to a high break, and stands on; a low one brings the rest down, banner and all", () => {
  const lay = castle("square"), sim = world("square");
  dust(sim, lay, (s) => s.part === "storey" && s.course >= KEEP_STOREYS[2] - 1); // (a floor's boards lie in the course under the one they carry)
  assert.equal(watch(sim, 6).down, -1);
  const at = () => sim.castle.bannerAt(0).y;
  assert.ok(at() > 15 && at() < 16, `on the middle floor: ${at().toFixed(1)} m`);
  // (What falls on that floor may well break it: how high the cut is, and how hard the keep, decides. Here it does not.)
  cut(sim, lay, STRUCTURE.headless + 3, STRUCTURE.headless + 6);
  const high = watch(sim, 15);
  assert.ok(high.over >= 0 && high.down === -1, JSON.stringify(high));
  assert.ok(at() > 15, "the floor under it holds");
  assert.equal(sim.statics!.status(0).state, StaticState.Standing, "what is left is judged like any keep");
  cut(sim, lay, KEEP_STOREYS[0] + 2, KEEP_STOREYS[0] + 5);
  assert.ok(watch(sim, 20).down >= 0, "and falls when it is cut lower down");
  sim.free();
});

test("a keep of which only a ruin is left comes down, though nothing was ever cut through", () => {
  const lay = castle("square"), sim = world("square");
  // From the top: what is left stands on whole courses, and carries less than it ever did.
  dust(sim, lay, (s) => s.course >= KEEP_STOREYS[0] + 12);
  const half = watch(sim, 8);
  assert.equal(half.down, -1, "half of it is no ruin");
  const holds = sim.statics!.status(0).holds;
  assert.ok(holds < 0.4 && holds > 0, `but it says how near it is to one: ${holds.toFixed(2)}`);
  dust(sim, lay, (s) => s.part === "keep" && s.course >= KEEP_STOREYS[0] + 6);
  assert.ok(watch(sim, 8).down >= 0);
  assert.equal(sim.statics!.status(0).state, StaticState.Fallen);
  sim.free();
});
