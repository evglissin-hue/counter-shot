// What one shot of fire, or an ordinary one, does to the castle of the nation of rope with its masons at work (phase 5, 5.5): how
// many pieces are alight, have been lit and are ash, every ten seconds. Run it after any change to FIRE or GREEN_OAK.
// npx rolldown packages/rules/scripts/burn.ts --format esm --platform node -o node_modules/.scratch/burn.mjs && slot sim node node_modules/.scratch/burn.mjs [secs=100] [only=hot]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { layoutFor, NATIONS, SLOTS_PER_CASTLE } from "@keepfall/content";
import { solveAim, Spin, type Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team } from "@keepfall/rules";
await RD.init();
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const layout = layoutFor([NATIONS.ashwright.fort, NATIONS.rope.fort]);
// what: which enemy gun fires once, at what, with which round
for (const [name, slot, at, round] of ([["shell on the keep's roof", 1, [0, 20, -154], 0], ["shell in the yard", 1, [8, 0.5, -145], 0], ["ball at the keep", 0, [0, 11, -149], 0], ["hot shot at the keep", 0, [0, 11, -149], 1], ["fire shell on the keep", 1, [0, 20, -154], 1], ["hot shot at a tower", 0, [13, 8, -133], 1], ["hot shot at the wall", 0, [7, 5, -135], 1]] as const).filter((w) => w[0].includes(arg("only", "")))) for (const seed of [1, 2]) {
  const m = new Match(RD as unknown as Rapier, layout, { ...nationOptions(seed, ["ashwright", "rope"]), barracks: false, gunnery: false, startBuildings: [[{ plot: 0, kind: "barracks" }, { plot: 3, kind: "foundry" }, { plot: 4, kind: "mill" }], [{ plot: 0, kind: "barracks" }]] });
  const e = m.emplacements[SLOTS_PER_CASTLE + slot], out: string[] = [];
  for (let i = 0; i < 60 * Number(arg("secs", "100")) && !m.result; i++) {
    if (i === 60) {
      const s = solveAim(e, at[0], at[1], at[2], { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
      if (s) m.queue(m.tick, Team.Enemy, { kind: "fire", emplacement: e.id, yaw: s.yaw, pitch: s.pitch, charge: s.charge, fuse: 0, spin: Spin.None, round });
      else out.push("no aim");
    }
    m.step();
    const F = m.world.fire!;
    if (i % 600 === 599) out.push(`${Math.round(i / 60)}s ${F.alight[1]}/${F.lit[1]}/${F.ash[1]}`);
  }
  console.log(`${name} seed ${seed} (alight/lit/ash, doused ${m.world.fire!.doused[1]}): ${out.join("  ")}; down ${m.masonryDown(1)} ${m.result ? m.result.reason : ""}`);
  m.free();
}
