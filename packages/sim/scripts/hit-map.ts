// What does one round shot do to a keep, wherever it strikes? Fires the long gun's ball at a grid of points over the enemy
// keep's front as seen from the gate gun (and at its two edges, where a ball half misses), each on a fresh world, a few shots
// at the same mark one after the other, and prints how many pieces each shot brought down: gone to dust, or more than half a
// metre from where they were laid three seconds later. A ball that strikes something still standing there and brings nothing
// down, nor breaks up a piece that was down already, is a fault: exits 1 when there is one. (One that flies through a hole an
// earlier one made is marked with a dot.)
// npx rolldown packages/sim/scripts/hit-map.ts --format esm --platform node -o node_modules/.scratch/hit-map.mjs && node node_modules/.scratch/hit-map.mjs [fort=square] [shots=3] [part=keep|tower|wall] [xs=-5,0,5] [ys=8,12,16]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, CASTLE_SHAPE, GAME_LAYOUT, KEEP_STOREYS, WEAPONS, type FortName } from "@keepfall/content";
import { flightCoef, predictPath, SandboxSim, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const arg = (k: string) => process.argv.find((a) => a.startsWith(k + "="))?.split("=")[1];
const nums = (k: string, d: number[]) => arg(k)?.split(",").map(Number) ?? d;
const fort = (arg("fort") ?? "square") as FortName;
const shots = Number(arg("shots") ?? 3);
const part = arg("part") ?? "keep";
const layout = buildLayout(1, { ...GAME_LAYOUT, forts: [fort, "square"] });
// hard=, foot=: try a keep of another hardness above and below its lowest floor.
for (const s of layout.stones) if (s.castle === 0 && s.part === "keep") s.hard = Number((s.course < KEEP_STOREYS[0] ? arg("foot") : arg("hard")) ?? s.hard ?? 1);
const S = CASTLE_SHAPE;
// The gate gun's muzzle, and how a ball comes in from there.
const gun = { x: 0, y: 9.7, z: -133.6 };
const w = WEAPONS.longGun, p = w.projectile;
const FACE = part === "keep" ? S.keepZ - S.keepHalf : -S.half - (part === "tower" ? S.towerOut : S.wallThick / 2);
const xs = nums("xs", part === "keep" ? [-5.1, -4.8, -4.2, -3, -1.5, 0, 1.5, 3, 4.2, 4.8, 5.1] : part === "tower" ? [-18.4, -17.5, -16, -15, -14, -12.5, -11.6] : [-10, -8, -6, -4, 4, 6, 8, 10]);
const ys = nums("ys", part === "keep" ? [19, 16, 13, 10, 8, 5, 2] : part === "tower" ? [11, 8, 5, 2] : [7, 5, 3, 1]);

/** The ball's place and speed fifteen metres short of the mark, laid to pass through it. */
function incoming(x: number, y: number, z: number) {
  const yaw = Math.atan2(x - gun.x, z - gun.z), reach = Math.hypot(x - gun.x, z - gun.z);
  let lo = -0.2, hi = 0.35, best: number[] | null = null;
  for (let i = 0; i < 40; i++) {
    const pitch = (lo + hi) / 2, c = Math.cos(pitch);
    const v: [number, number, number] = [Math.sin(yaw) * c * w.speed, Math.sin(pitch) * w.speed, Math.cos(yaw) * c * w.speed];
    const path = predictPath([gun.x, gun.y, gun.z], v, null, 0, 0, flightCoef(p), 6, 1);
    let k = 1;
    while ((k + 1) * 3 < path.length && Math.hypot(path[k * 3] - gun.x, path[k * 3 + 2] - gun.z) < reach) k++;
    const y1 = path[k * 3 + 1];
    if (y1 < y) lo = pitch;
    else hi = pitch;
    const b = Math.max(1, k - 9);
    best = [path[b * 3], path[b * 3 + 1], path[b * 3 + 2], (path[b * 3 + 3] - path[b * 3]) * 60, (path[b * 3 + 4] - path[b * 3 + 1]) * 60, (path[b * 3 + 5] - path[b * 3 + 2]) * 60];
  }
  return best!;
}

let faults = 0, all = 0, sum = 0, through = 0;
console.log(`${fort}, ${part}: pieces down after each of ${shots} balls at one mark (loose but still in place in brackets)`);
console.log("   y \\ x " + xs.map((x) => x.toFixed(1).padStart(14)).join(""));
for (const y of ys) {
  const row: string[] = [];
  for (const x of xs) {
    const sim = new SandboxSim(R, layout, { seed: 7, minions: 0 });
    const castle = sim.castle;
    const down = () => {
      let n = 0, loose = 0;
      for (const id of castle.dynList) {
        const s = layout.stones[id];
        if (s.castle !== 0 || s.part === "banner") continue;
        if (castle.shattered[id]) { n++; continue; }
        const t = castle.bodies[id].translation();
        if (Math.hypot(t.x - s.x, t.y - s.y, t.z - s.z) > 0.5) n++;
        else loose++;
      }
      return [n, loose];
    };
    const cells: string[] = [];
    // (Buildings not built and piers not bought are out of the world from the start.)
    let was = down()[0];
    const dust = () => castle.dynList.reduce((n, id) => n + (layout.stones[id].castle === 0 && layout.stones[id].part !== "banner" ? castle.shattered[id] : 0), 0);
    for (let k = 0; k < shots; k++) {
      const dusty = dust();
      const b = incoming(x, y, FACE);
      castle.fire(b[0], b[1], b[2], b[3], b[4], b[5], { radius: p.radius, density: p.density, restitution: p.restitution, blast: p.blast, ricochet: true, gravity: p.gravity, power: p.power, life: 60 * 3 });
      // What it struck of the castle while it flew: a piece that stood, or that was loose and had not left its place.
      const ball = castle.balls[castle.balls.length - 1];
      let struck = false;
      for (let i = 0; i < 180; i++) {
        const there = i < 60 ? layout.stones.map((s) => s.castle === 0 && s.plot === undefined && castle.standsInPlace(s.id)) : null;
        sim.step();
        if (there && ball.struck >= 0 && there[ball.struck]) struck = true;
      }
      const [n, loose] = down();
      cells.push(`${n - was}${struck ? "" : "."}(${loose})`);
      // (The two outermost columns graze the edge: a ball that only brushes past need not bring anything down.)
      const square = part !== "keep" || Math.abs(x) <= S.keepHalf;
      if (square && !struck) through++;
      if (square && struck) {
        all++;
        sum += n - was;
        if (n - was < 1 && dust() === dusty) faults++;
      }
      was = n;
    }
    row.push(cells.join(" ").padStart(14));
    sim.castle.free();
  }
  console.log(y.toFixed(1).padStart(8) + row.join(""));
}
console.log(`${all} direct hits, ${(sum / all).toFixed(1)} pieces down on average, ${faults} with nothing broken (${((100 * faults) / all).toFixed(0)}%); ${through} more flew through a hole`);
process.exit(faults ? 1 : 0);
