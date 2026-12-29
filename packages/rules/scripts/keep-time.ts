// How long does a keep last against somebody with a long gun and a mortar who hits what he aims at? In a match with nothing
// else in it (MATCH_OPTIONS: no waves, no masons, the other side idle) he fires both guns as fast as they load: the balls at
// whatever he can see of the keep's front over the wall (`at=any`), or left, middle, right of the floor under the banner in
// turn (`at=three`), held off for the wind; the shells on the floor under the banner. Prints for each seed when the keep went
// over or was crushed, when the banner was down (which ends a battle) and what it took, then the median and the mean. It is
// the number behind MATCH_KEEP, the forts' keeps and STRUCTURE.headless, ruin and over: run it after any change to those.
// npx rolldown packages/rules/scripts/keep-time.ts --format esm --platform node -o node_modules/.scratch/keep-time.mjs && node node_modules/.scratch/keep-time.mjs [fort=square|cairn|hold] [seeds=1-6] [how=both|balls|shells] [at=any|three] [hard=] [foot=] [hard=]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { CASTLE_SHAPE, KEEP_STOREYS, layoutFor, type FortName } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { EVENT_STRIDE, EventKind, solveAim, Spin, type Rapier } from "@keepfall/sim";
import { Match, MATCH_OPTIONS, Team } from "@keepfall/rules";

await RD.init();
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const fort = arg("fort", "square") as FortName, how = arg("how", "both"), at = arg("at", "any"), hard = Number(arg("hard", "0")), foot = Number(arg("foot", "0"));
const [s0, s1] = arg("seeds", "1-6").split("-").map(Number), most = 300;
const FACE = CASTLE_SHAPE.keepZ - CASTLE_SHAPE.keepHalf, floors = KEEP_STOREYS.map((c) => c * CASTLE_SHAPE.course);
const layout = layoutFor([fort, "square"]);
// hard=, foot=: try a keep of another hardness above its lowest floor, and in it.
if (hard) for (const s of layout.stones) if (s.castle === 0 && s.part === "keep" && (s.hard ?? 1) > 1) s.hard = s.course >= KEEP_STOREYS[0] ? hard : foot || s.hard;

const all: number[] = [];
for (let seed = s0; seed <= (s1 ?? s0); seed++) {
  const m = new Match(RD as unknown as Rapier, layout, { ...MATCH_OPTIONS, seed, forts: [fort, "square"] }), C = m.world.castle, rng = new Rng(seed);
  const gun = m.emplacements[0], mortar = m.emplacements[1], events = (m.world as unknown as { events: number[] }).events;
  let balls = 0, shells = 0, seen = 0, story = "";
  for (let t = 0; t < 60 * most && !m.result; t++) {
    const b = C.bannerAt(0);
    let floor = floors[0];
    for (const y of floors) if (y <= b.y - 0.5) floor = y;
    if (how !== "shells" && t >= 45 && m.world.reload[0] === 0 && t % 10 === 5) {
      const x = at === "three" ? [-2.6, 0, 2.6][balls % 3] : rng.range(-4, 4), y = at === "three" ? Math.max(10.5, floor - 1.5) : rng.range(9.5, Math.max(10.5, Math.min(floor, 18)));
      const s = solveAim(gun, x, y, FACE, { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
      if (s) {
        m.queue(t, Team.Player, { kind: "fire", emplacement: 0, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
        balls++;
      }
    }
    if (how !== "balls" && t >= 30 && m.world.reload[1] === 0 && t % 10 === 0) {
      const boards = layout.stones.filter((q) => q.castle === 0 && q.part === "storey" && !C.dynamic[q.id] && Math.abs(q.y - floor) < 0.8);
      boards.sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z) || p.id - q.id);
      for (const q of boards) {
        const s = solveAim(mortar, q.x, floor - 0.3, q.z);
        if (!s) continue;
        m.queue(t, Team.Player, { kind: "fire", emplacement: 1, yaw: s.yaw, pitch: s.pitch, charge: s.charge, fuse: 0, spin: Spin.None });
        shells++;
        break;
      }
    }
    m.step();
    for (; seen + EVENT_STRIDE <= events.length; seen += EVENT_STRIDE) {
      if ((events[seen] !== EventKind.Topple && events[seen] !== EventKind.Crush) || events[seen + 1] !== 0) continue;
      story += `; ${events[seen] === EventKind.Topple ? "goes over" : "is crushed"} at ${(t / 60).toFixed(0)} s, course ${events[seen + 2]}`;
    }
  }
  const secs = m.result ? m.result.tick / 60 : most;
  all.push(secs);
  console.log(`${fort} seed ${seed}: ${m.result ? `down at ${secs.toFixed(0)} s` : `stands after ${most} s`}, ${balls} balls, ${shells} shells${story}`);
  m.free();
}
all.sort((a, b) => a - b);
console.log(`${fort}, ${how}, ${at}${hard ? `, hard ${hard}${foot ? `/${foot}` : ""}` : ""}: median ${((all[(all.length - 1) >> 1] + all[all.length >> 1]) / 2).toFixed(0)} s, mean ${(all.reduce((a, b) => a + b, 0) / all.length).toFixed(0)} s`);
