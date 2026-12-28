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

test("a keep that goes over below its middle floor takes its banner with it, wherever the stump's floors are", () => {
  const lay = castle("square"), sim = world("square");
  cut(sim, lay, KEEP_STOREYS[0] + 2, KEEP_STOREYS[0] + 5);
  let at = -1;
  for (let i = 0; i < 25 * 60 && at < 0; i++) {
    sim.step();
    if (sim.castle.toppled[0]) at = i;
  }
  assert.ok(at >= 0, "the banner is down");
  assert.equal(sim.statics!.status(0).state, StaticState.Fallen);
  sim.free();
});

test("one that only loses its head stands on, its banner upright on the next floor, and falls when it is cut lower down", () => {
  const lay = castle("square"), sim = world("square"), banner = lay.bannerIds[0], was = lay.stones[banner];
  assert.ok(STRUCTURE.headless + 5 < S.keepCourses, "there is a head to lose");
  cut(sim, lay, STRUCTURE.headless + 2, STRUCTURE.headless + 5);
  let tipped = false;
  for (let i = 0; i < 25 * 60; i++) {
    sim.step();
    tipped ||= sim.statics!.status(0).state === StaticState.Toppling;
  }
  assert.ok(tipped, "the head went over");
  assert.ok(!sim.castle.toppled[0], "and the banner did not");
  const b = sim.castle.bodies[banner], p = b.translation(), q = b.rotation();
  assert.ok(p.y < was.y - 4 && p.y > 8, `it stands on the next floor: ${p.y.toFixed(1)} m, from ${was.y.toFixed(1)}`);
  assert.ok(Math.abs(q.w * was.q[3] + q.x * was.q[0] + q.y * was.q[1] + q.z * was.q[2]) > 0.98, "upright");
  assert.equal(sim.statics!.status(0).state, StaticState.Standing, "what is left is judged like any keep");
  cut(sim, lay, 4, 8);
  let fell = false;
  for (let i = 0; i < 25 * 60 && !fell; i++) {
    sim.step();
    fell = !!sim.castle.toppled[0];
  }
  assert.ok(fell, "and falls when its foot is cut");
  sim.free();
});
