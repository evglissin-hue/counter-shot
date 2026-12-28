// What does a stone of the great gun (5.9) do to a keep, and how many of them bring its banner down? In a match with nothing
// else in it (no waves, no masons, the other side idle) your men have the hill and somebody lays the gun at the keep each time
// it is loaded: `how=hand` where a good captain would (the middle of the floor under the banner), `how=crew` as its own crew
// do (GREAT_GUN.at, off by GREAT_GUN.err). Prints a line a stone (floors left, stones brought down), then how many it took.
// The number behind the gun's projectile and what it does to a floor (Ball.flat): run it after a change to those, to MATCH_KEEP or to a fort.
// npx rolldown packages/rules/scripts/great-gun.ts --format esm --platform node -o node_modules/.scratch/great-gun.mjs && node node_modules/.scratch/great-gun.mjs [fort=square|cairn|hold] [seeds=1-4] [how=hand|crew] [most=8] [power=]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { CASTLE_SHAPE, GREAT_GUN, HILL_SLOT, KEEP_STOREYS, layoutFor, WEAPONS, type FortName } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { solveAim, Spin, type Rapier } from "@keepfall/sim";
import { Match, Team } from "@keepfall/rules";

await RD.init();
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const fort = arg("fort", "square") as FortName, how = arg("how", "hand"), most = Number(arg("most", "8"));
const [s0, s1] = arg("seeds", "1-4").split("-").map(Number);
// power=: try a stone that breaks more or less of the wall.
const power = Number(arg("power", "0"));
if (power) (WEAPONS.bombard.projectile as { power?: number }).power = power;
const floors = KEEP_STOREYS.map((c) => c * CASTLE_SHAPE.course), layout = layoutFor([fort, "square"]);
const all: number[] = [];
for (let seed = s0; seed <= (s1 ?? s0); seed++) {
  const m = new Match(RD as unknown as Rapier, layout, { seed, forts: [fort, "square"], plan: false, barracks: false, garrison: false, masons: false });
  const H = m.world.hills!, gun = m.emplacements[HILL_SLOT], rng = new Rng(seed * 7 + 1), out: string[] = [];
  H.garrison(1, m.army);
  for (let i = 0; i < 30; i++) m.step();
  let n = 0;
  for (; n < most && !m.result; n++) {
    const was = m.masonryDown(0), b = m.world.castle.bannerAt(0);
    let floor = floors[0];
    for (const y of floors) if (y <= b.y - 0.5) floor = y;
    const off = how === "crew" ? GREAT_GUN.err : 1.2, y = how === "crew" ? GREAT_GUN.at : Math.max(8, floor - 1);
    const s = solveAim(gun, rng.range(-off, off), y + rng.range(-off, off) * 0.4, CASTLE_SHAPE.keepZ, { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
    if (!s) break;
    m.world.reload[HILL_SLOT] = 0;
    m.queue(m.tick, Team.Player, { kind: "fire", emplacement: HILL_SLOT, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
    for (let i = 0; i < 60 * 12 && !m.result; i++) m.step();
    out.push(`${m.floorsUnder(0)}/${m.masonryDown(0) - was}`);
  }
  all.push(m.result ? n : most + 1);
  console.log(`${fort} ${how} seed ${seed}: ${m.result ? `down with the ${n}.` : `stands after ${n}`}  (floors left/stones down: ${out.join(" ")})`);
  m.free();
}
all.sort((a, b) => a - b);
console.log(`${fort}, ${how}: stones to the banner ${all.map((n) => (n > most ? `>${most}` : n)).join(" ")}`);
