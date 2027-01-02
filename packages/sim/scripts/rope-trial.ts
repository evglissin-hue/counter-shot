// What a hauled rope does to a giant (phase 5, 5.5): he walks on flat ground, a harpoon with a rope to a winch `off` metres
// before him sits in one of his parts, and the crew winds: the rope is a spring, its pull the work of the winch. Does he go
// over, after how long, which way, and how hard had they to pull? Run it after any change to ROPE or to a giant's balance.
// npx rolldown packages/sim/scripts/rope-trial.ts --format esm --platform node -o node_modules/.scratch/rope-trial.mjs && node node_modules/.scratch/rope-trial.mjs
import RD from "@dimforge/rapier3d-deterministic-compat";
import { Limb } from "@keepfall/content";
import { Giant, GiantMode, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const STIFF = Number(arg("stiff", "90000")), SPEED = Number(arg("speed", "1.6")), OFF = Number(arg("off", "60")), SEEDS = Number(arg("seeds", "6")), NAIL = arg("nail", "");

function trial(seed: number, part: Limb, most: number, side: number): string {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  world.numSolverIterations = 4;
  world.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0).setFriction(0.85));
  const g = new Giant(R, world, { heightAt: () => 0 }, 0, 0, 0), from = 420 + seed * 13;
  g.walk([{ x: 0, z: 400 }]);
  let len = 0, top = 0, at = -1, where = { x: 0, z: 0 }, slack = 0;
  const win = { x: 0, y: 2, z: 0 };
  let nail: ReturnType<typeof world.createImpulseJoint> | null = null;
  for (let t = 0; t < 3000; t++) {
    if (NAIL && t === from - 30) {
      // (As bolts.ts does it: the foot that stands, for five seconds.)
      const i = g.stance, f = g.bodies[i ? Limb.FootR : Limb.FootL], p = f.translation(), b = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z));
      nail = world.createImpulseJoint(R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), f, b, true);
      g.nailed = i;
    }
    if (nail && t === from - 30 + 300) {
      world.removeImpulseJoint(nail, true);
      nail = null;
      g.nailed = -1;
    }
    g.before();
    if (t === from) {
      const p = g.bodies[part].translation();
      Object.assign(win, { x: p.x + side * OFF, z: p.z + (side ? OFF * 0.3 : OFF) });
      len = Math.hypot(win.x - p.x, win.y - p.y, win.z - p.z);
      where = { x: g.middle.x, z: g.middle.z };
    }
    if (NAIL !== "only" && t >= from && g.mode < GiantMode.Dead) {
      const b = g.bodies[part], p = b.translation(), dx = win.x - p.x, dy = win.y - p.y, dz = win.z - p.z, d = Math.hypot(dx, dy, dz);
      // The crew winds as long as they can pull so hard; what walks towards them lets it go slack.
      let pull = d > len ? (d - len) * STIFF : 0;
      if (pull < most) len = Math.min(len, d) - (SPEED * (1 - pull / most)) / 60;
      if (pull > most) pull = most;
      if (pull === 0) slack++;
      top = Math.max(top, pull);
      const k = pull / 60 / (d + 1e-9);
      b.applyImpulseAtPoint({ x: dx * k, y: dy * k, z: dz * k }, p, true);
    }
    world.step();
    g.after();
    if (at < 0 && t > from && g.mode >= GiantMode.Dead) at = t - from;
    if (at >= 0 && t > from + at + 200) break;
    if (t - from > 900) break;
  }
  const c = g.bodies[Limb.Chest].translation();
  const out = at < 0 ? `stands (mode ${g.mode}, moved ${Math.hypot(g.middle.x - where.x, g.middle.z - where.z).toFixed(0)} m)` : `${(at / 60).toFixed(1)}s falls ${side ? (c.x - g.middle.x + (g.middle.x - where.x) > 1 ? "to us" : "elsewhere") : c.z > where.z ? "on" : "back"} `;
  world.free();
  return `${out} ${(top / 1000).toFixed(0)}kN`;
}
const NAMES: Array<[string, Limb]> = [["shin", Limb.ShinL], ["foot", Limb.FootL], ["thigh", Limb.ThighL], ["chest", Limb.Chest], ["forearm", Limb.LowerArmL]];
for (const side of arg("side", "0,1").split(",").map(Number)) for (const [name, part] of NAMES.filter(([n]) => arg("part", "shin,foot,thigh,chest,forearm").split(",").includes(n))) for (const most of arg("most", "80,120,180,240").split(",").map((v) => Number(v) * 1000)) {
  const rows: string[] = [];
  for (let s = 0; s < SEEDS; s++) rows.push(trial(s, part, most, side));
  const fell = rows.filter((r) => !r.startsWith("stands"));
  console.log(`${side ? "from the side" : "from ahead   "} ${name.padEnd(8)} ${String(most / 1000).padStart(4)} kN: fell ${fell.length}/${SEEDS}  ${rows.slice(0, 3).join(" | ")}`);
}
