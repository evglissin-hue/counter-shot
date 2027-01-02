// What a foundry does for a harpoon's rope (5.5): a double one bears a third more, a greased drum runs home faster, and neither
// is anything else. What the build menu says is what there is.
import assert from "node:assert/strict";
import { test } from "node:test";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { BARREL, GAME_LAYOUT, LINE, MATCH_EMPLACEMENTS, UPGRADES, buildLayout, type Emplacement, type UpgradeKind } from "@keepfall/content";
import { LINE_STRIDE, LineOn, LineState, SandboxSim, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier, layout = buildLayout(1, GAME_LAYOUT), HARPOON = 8;
/** A stone in the front wall before it. */
const stone = layout.stones.find((s) => s.castle === 0 && s.part === "wall" && s.z < -14 && s.y > 3 && s.y < 5 && Math.abs(s.x) < 10)!;

/** A harpoon with this done to it, its dart in that stone, and so much on the rope (N; 0: it is on its way home from there). */
function rope(upgrade: UpgradeKind | undefined, pull: number) {
  const emplacements: Emplacement[] = MATCH_EMPLACEMENTS.map((e) => (e.id === HARPOON ? { ...e, weapon: "harpoon", barrel: BARREL.harpoon, empty: false, upgrade } : { ...e }));
  const sim = new SandboxSim(R, layout, { seed: 1, minions: 0, emplacements }), l = sim.lines!.of(HARPOON)!, e = sim.emplacements[HARPOON];
  for (let t = 0; t < 2; t++) sim.step();
  const far = Math.hypot(stone.x - e.x, stone.y - e.y, stone.z - e.z);
  Object.assign(l, { state: pull ? LineState.Fast : LineState.Back, on: LineOn.Stone, id: stone.id, x: stone.x, y: stone.y, z: stone.z, at: [0, 0, 0], way: [0, 0, 1], len: far - pull / LINE.stiff, heave: true, t: 0 });
  return { sim, l, far };
}
/** The strain as the page is told it. */
const told = (sim: SandboxSim) => {
  const row = new Float32Array(LINE_STRIDE);
  return sim.lines!.collect(row) ? row[9] : 0;
};

test("a double rope bears a third more: what frays another leaves it whole, and what parts another it still holds", () => {
  const more = UPGRADES.doubleRope.bears!, frays = (LINE.safe * (1 + more)) / 2, parts = (LINE.snap * (1 + more)) / 2;
  assert.ok(more > 1.3 && more < 1.4);
  for (const [upgrade, frayed, fast] of [[undefined, true, false], ["greasedDrum", true, false], ["doubleRope", false, true]] as const) {
    const a = rope(upgrade, frays);
    a.sim.step();
    assert.equal(a.l.frayed > 0, frayed, `${upgrade}: strands part`);
    // (The notch on the page is a share of what this rope bears: it stands where its strands begin to part, whatever rope it is.)
    assert.equal(told(a.sim) > LINE.safe / LINE.snap, frayed, `${upgrade}: over the notch`);
    a.sim.free();
    const b = rope(upgrade, parts);
    b.sim.step();
    assert.equal(b.l.state === LineState.Fast, fast, `${upgrade}: still fast`);
    b.sim.free();
  }
});

test("a greased drum has the rope home sooner", () => {
  const way = (upgrade?: UpgradeKind) => {
    const { sim, l, far } = rope(upgrade, 0);
    let t = 0;
    while (l.state !== LineState.Coiled && t < 600) sim.step(), t++;
    sim.free();
    return { t, far };
  };
  const plain = way(), quick = way("greasedDrum");
  assert.ok(Math.abs(plain.t - (plain.far / LINE.back) * 60) < 4, `${plain.t} ticks for ${plain.far.toFixed(0)} m`);
  assert.ok(Math.abs(quick.t - plain.t / UPGRADES.greasedDrum.runs!) < 4, `${quick.t} ticks, ${plain.t} without`);
  assert.ok(Math.abs(way("doubleRope").t - plain.t) < 2);
});
