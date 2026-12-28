// How many round shot does it take to bring a keep down? A decent gunner at the gate gun fires at the enemy keep's front,
// over the curtain wall, every shot a little off its mark (`spread`, a standard deviation in metres), as fast as the gun
// loads, with nobody mending anything. `how=cut`: he works along one height, from side to side, as somebody does who knows
// how a keep falls; `how=spot`: he fires at the middle of it every time; `how=left`: he fires at whatever is left standing
// nearest the middle, as most people do. Prints, for each height
// and seed, the shots until the banner is down (or that it still flies after `most`), and what fell in all.
// npx rolldown packages/sim/scripts/fell.ts --format esm --platform node -o node_modules/.scratch/fell.mjs && node node_modules/.scratch/fell.mjs [fort=square] [ys=9,12,16] [seeds=1,2] [spread=0.9] [most=80] [part=keep|tower] [how=cut|spot|left] [hard=] [foot=]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, CASTLE_SHAPE, GAME_LAYOUT, KEEP_STOREYS, WEAPONS, type FortName } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { flightCoef, predictPath, SandboxSim, StaticState, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const arg = (k: string) => process.argv.find((a) => a.startsWith(k + "="))?.split("=")[1];
const nums = (k: string, d: number[]) => arg(k)?.split(",").map(Number) ?? d;
const fort = (arg("fort") ?? "square") as FortName, part = arg("part") ?? "keep";
const spread = Number(arg("spread") ?? 0.9), most = Number(arg("most") ?? 80);
const layout = buildLayout(1, { ...GAME_LAYOUT, forts: [fort, "square"] });
// hard=, foot=: try a keep of another hardness above and below its lowest floor.
for (const s of layout.stones) if (s.castle === 0 && s.part === "keep") s.hard = Number((s.course < KEEP_STOREYS[0] ? arg("foot") : arg("hard")) ?? s.hard ?? 1);
const S = CASTLE_SHAPE, gun = { x: 0, y: 9.7, z: -133.6 }, w = WEAPONS.longGun, p = w.projectile;
const FACE = part === "keep" ? S.keepZ - S.keepHalf : -S.half - S.towerOut;
const midX = part === "keep" ? 0 : -S.half;
const how = arg("how") ?? "cut";
/** Where along the face the next one goes (m from its middle). */
const ALONG = [-3.4, 0, 3.4, -1.7, 1.7, -4.4, 4.4];

function incoming(x: number, y: number, z: number) {
  const yaw = Math.atan2(x - gun.x, z - gun.z), reach = Math.hypot(x - gun.x, z - gun.z);
  let lo = -0.2, hi = 0.35, best: number[] | null = null;
  for (let i = 0; i < 30; i++) {
    const pitch = (lo + hi) / 2, c = Math.cos(pitch);
    const path = predictPath([gun.x, gun.y, gun.z], [Math.sin(yaw) * c * w.speed, Math.sin(pitch) * w.speed, Math.cos(yaw) * c * w.speed], null, 0, 0, flightCoef(p), 6, 1);
    let k = 1;
    while ((k + 1) * 3 < path.length && Math.hypot(path[k * 3] - gun.x, path[k * 3 + 2] - gun.z) < reach) k++;
    if (path[k * 3 + 1] < y) lo = pitch;
    else hi = pitch;
    const b = Math.max(1, k - 9);
    best = [path[b * 3], path[b * 3 + 1], path[b * 3 + 2], (path[b * 3 + 3] - path[b * 3]) * 60, (path[b * 3 + 4] - path[b * 3 + 1]) * 60, (path[b * 3 + 5] - path[b * 3 + 2]) * 60];
  }
  return best!;
}

const shotsAll: number[] = [];
for (const y of nums("ys", part === "keep" ? [9, 12, 16] : [3, 6])) {
  for (const seed of nums("seeds", [1, 2])) {
    const rng = new Rng(seed * 977 + Math.round(y * 10));
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rng.next())) * Math.cos(2 * Math.PI * rng.next());
    const sim = new SandboxSim(R, layout, { seed, minions: 0 });
    const c = sim.castle, st = sim.statics!;
    const from = c.dynList.length;
    let shots = 0;
    const over = () => (part === "keep" ? c.toppled[0] : st.status(1).state === StaticState.Fallen);
    let idle = 0, was = from;
    // What happened to it on the way: when it went over or was crushed, and each floor its banner came down by.
    const story: string[] = [];
    let state = StaticState.Standing as number, height = c.bodies[layout.bannerIds[0]].translation().y;
    const look = () => {
      const now = st.status(part === "keep" ? 0 : 1).state, y = c.bodies[layout.bannerIds[0]].translation().y;
      if (now !== state) {
        if (now === StaticState.Toppling || now === StaticState.Fallen) story.push(`${now === StaticState.Toppling ? "goes over" : "fallen"} at shot ${shots}`);
        state = now;
      }
      if (y < height - 5) {
        story.push(`banner at ${y.toFixed(0)} m by shot ${shots}`);
        height = y;
      }
    };
    while (shots < most && !over()) {
      let ax = midX + (how === "cut" ? ALONG[shots % ALONG.length] : 0), ay = y, az = FACE;
      if (how === "left") {
        let best = Infinity;
        for (const id of st.list[0].stones) {
          const q = layout.stones[id];
          // (As it looks: a piece knocked loose that never left its place looks as sound as the rest.)
          if (!c.standsInPlace(id) || q.part !== "keep" || q.y < 7 || q.y > 19.6) continue;
          // (The back of it is seen where the front has gone.)
          const d = Math.hypot(q.x, q.y - y) + rng.next() * 2.5 + (q.z > S.keepZ - 2 ? 6 : 0);
          if (d < best) {
            best = d;
            ax = q.x;
            ay = q.y;
            az = Math.max(FACE, q.z - 1);
          }
        }
        if (best === Infinity) {
          story.push(`nothing left to see of it by shot ${shots}`);
          break;
        }
      }
      const b = incoming(ax + gauss() * spread, ay + gauss() * spread, az);
      c.fire(b[0], b[1], b[2], b[3], b[4], b[5], { radius: p.radius, density: p.density, restitution: p.restitution, blast: p.blast, ricochet: true, gravity: p.gravity, power: p.power, life: 60 * 5 });
      shots++;
      for (let i = 0; i < w.reload && !over(); i++) {
        sim.step();
        look();
      }
      if (c.dynList.length === was) idle++;
      was = c.dynList.length;
    }
    for (let i = 0; i < 240 && !over(); i++) sim.step();
    if (over()) shotsAll.push(shots);
    else shotsAll.push(most * 1.25);
    console.log(`${fort} ${part} mark ${y} m seed ${seed}: ${over() ? "down" : "still up"} after ${shots} shots (${idle} loosened nothing), ${c.dynList.length - from} pieces loose, holds ${st.status(part === "keep" ? 0 : 1).holds.toFixed(2)}; ${story.join(", ")}`);
    c.free();
  }
}
console.log(`${fort}, ${how}: mean ${(shotsAll.reduce((a, b) => a + b, 0) / shotsAll.length).toFixed(1)} shots`);
