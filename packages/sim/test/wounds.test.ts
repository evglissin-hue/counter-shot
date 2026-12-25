// Phase 5: what a blow takes off a man (content WOUND, minions.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, MATCH_EMPLACEMENTS, Unit, WOUND } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, Joint, MINION_JOINTS, MINION_PARTS, MinionState, partsWith, SandboxSim, TORN_TEAM, type Minion, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const world = () => new SandboxSim(R, layout, { seed: 7, minions: 0, army: true, powder: false, emplacements: MATCH_EMPLACEMENTS });
/** A man standing in the meadow. */
function man(sim: SandboxSim, x = 6, z = -40): Minion {
  const wave = sim.army!.newWave(0, 1, true);
  const m = sim.army!.spawnAt(0, wave, Unit.Pikeman, x, z, 0);
  m.speed = 0;
  return m;
}
const HEAD = 2, SHIN_L = 8;
const bits = (n: number) => [...Array(MINION_JOINTS.length).keys()].filter((j) => n & (1 << j));
const iron = { mass: 348, radius: 0.22 };

test("a round shot takes off what it strikes and leaves the rest of him where he stood", () => {
  const sim = world();
  for (let i = 0; i < 3; i++) sim.step();
  const m = man(sim);
  sim.step();
  const y = m.y + 1.65;
  sim.minions.knock({ minion: m.id, vx: 0, vy: 0, vz: 80, px: m.x, py: y, pz: m.z - 0.2, extra: 1, wound: { by: "ball", vx: 0, vy: 0, vz: 95, ...iron } }, sim.tick);
  assert.deepEqual(bits(m.torn), [Joint.Neck], "his head");
  const x0 = m.x, z0 = m.z;
  for (let i = 0; i < 150; i++) sim.step();
  const head = m.parts[HEAD].translation(), torso = m.parts[1].translation();
  assert.ok(head.z - z0 > 6, `his head went with the ball (${(head.z - z0).toFixed(1)} m)`);
  assert.ok(Math.hypot(torso.x - x0, torso.z - z0) < 6, `he did not (${Math.hypot(torso.x - x0, torso.z - z0).toFixed(1)} m)`);
  sim.free();
});

test("struck in the middle he comes in two, at the shin he loses the leg; a great stone leaves nothing joined; a slow or a light ball takes nothing", () => {
  const sim = world();
  for (let i = 0; i < 3; i++) sim.step();
  const hit = (h: number, side: number, w: Partial<{ vz: number; mass: number; radius: number }> = {}) => {
    const m = man(sim, 6 + sim.minions.list.length * 3, -40);
    sim.minions.knock({ minion: m.id, vx: 0, vy: 0, vz: 10, px: m.x + side, py: m.y + h, pz: m.z - 0.2, extra: 1, wound: { by: "ball", vx: 0, vy: 0, vz: 90, ...iron, ...w } }, sim.tick);
    return m;
  };
  assert.ok(hit(1.1, 0.05).torn & (1 << Joint.Waist), "in two at the waist");
  assert.ok(bits(hit(1.1, 0.05).torn).some((j) => j === Joint.ShoulderL || j === Joint.ShoulderR), "and the nearer arm with it");
  const leg = hit(0.3, 0.45);
  assert.deepEqual(bits(leg.torn), [Joint.KneeL], "one leg from the knee, struck from outside");
  assert.equal(partsWith(SHIN_L, leg.torn), 1 << SHIN_L, "the shin is on its own");
  assert.equal(bits(hit(1.1, 0, { mass: 2000, radius: 0.56 }).torn).length, MINION_JOINTS.length, "a two tonne stone");
  assert.equal(hit(1.1, 0, { vz: WOUND.ball.speed - 1 }).torn, 0, "a spent ball");
  assert.equal(hit(1.1, 0, { mass: 4, radius: 0.05 }).torn, 0, "grapeshot");
  sim.free();
});

test("a chain cuts him at the height it passes, a shell takes him apart beside it and not at the end of its reach", () => {
  const sim = world();
  for (let i = 0; i < 3; i++) sim.step();
  const cut = (h: number) => {
    const m = man(sim, 6 + sim.minions.list.length * 3, -40);
    sim.minions.knock({ minion: m.id, vx: 0, vy: 2, vz: 20, px: m.x, py: m.y + h, pz: m.z, extra: 1, wound: { by: "chain", y: m.y + h } }, sim.tick);
    return bits(m.torn);
  };
  assert.deepEqual(cut(0.5), [Joint.KneeL, Joint.KneeR]);
  assert.ok(cut(1.05).includes(Joint.Waist));
  assert.ok(cut(1.5).includes(Joint.Neck));
  const burst = (near: number) => {
    const m = man(sim, 6 + sim.minions.list.length * 3, -40);
    sim.minions.knock({ minion: m.id, vx: 3, vy: 5, vz: 0, px: m.x - 1, py: m.y, pz: m.z, extra: 0.6, wound: { by: "burst", near } }, sim.tick);
    return bits(m.torn).length;
  };
  assert.equal(burst(0.3), 0);
  assert.equal(burst(WOUND.burst.within), 1);
  assert.equal(burst(0.999), WOUND.burst.most);
  sim.free();
});

test("the page hears of it, a body in pieces settles, lies low where the rest of him is, and goes with him", () => {
  const sim = world();
  for (let i = 0; i < 3; i++) sim.step();
  const m = man(sim, 6, -40);
  sim.minions.knock({ minion: m.id, vx: 0, vy: 0, vz: 80, px: m.x, py: m.y + 1.1, pz: m.z - 0.2, extra: 1, wound: { by: "ball", vx: 0, vy: 0, vz: 95, ...iron } }, sim.tick);
  let told = 0;
  for (let i = 0; i < 60 * 12 && m.state !== MinionState.Frozen; i++) {
    sim.step();
    const f = sim.collect();
    for (let k = 0; k < f.eventCount; k++) if (f.events[k * EVENT_STRIDE] === EventKind.Torn && f.events[k * EVENT_STRIDE + 1] === m.id) told |= f.events[k * EVENT_STRIDE + 2] & (TORN_TEAM - 1);
  }
  assert.equal(told, m.torn, "every joint it broke");
  assert.equal(m.state, MinionState.Frozen, "he lies still in twelve seconds");
  // The floor he raises is no longer than a man lying down, however far his legs are.
  const own = partsWith(1, m.torn), far = m.parts.map((b, i) => [b.translation(), i] as const).filter(([, i]) => own & (1 << i));
  const span = Math.max(...far.map(([p]) => p.z)) - Math.min(...far.map(([p]) => p.z)) + 2 * (MINION_PARTS[1].half + MINION_PARTS[1].radius);
  assert.ok(span < 2.2, `${span.toFixed(1)} m`);
  assert.ok(sim.minions.bury(m.id));
  for (let i = 0; i < 120; i++) sim.step();
  assert.equal(m.state, MinionState.Gone);
  assert.equal(m.parts.length, 0);
  sim.free();
});
