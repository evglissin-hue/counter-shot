// From how far a captain's bolts tell (phase 5, 5.5): a company of eight comes up the road from so far out, and he has one bolt for it,
// the first he shoots at anybody (fresh=1), or one after many (fresh=0). By his level: the share of bolts with a man on them, and men a
// bolt. Where half of them tell is where he should begin (BOLTS in gunner.ts). Run it after any change to the springald or to AI_LEVELS.
// npx rolldown packages/ai/scripts/bolts.ts --format esm --platform node -o node_modules/.scratch/bolts.mjs && slot trial node node_modules/.scratch/bolts.mjs [level=squire,knight,warlord] [from=45,60,75,90,105] [n=12] [fresh=1]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { layoutFor, NATIONS, type Difficulty } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { BoltNews, Cause, EVENT_STRIDE, EventKind, MinionState, type Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team } from "@keepfall/rules";
import { AiPlayer } from "@keepfall/ai";

await RD.init();
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const N = Number(arg("n", "12")), fresh = arg("fresh", "1") === "1", layout = layoutFor([NATIONS.ashwright.fort, NATIONS.rope.fort]);
void Rng;
for (const level of arg("level", "squire,knight,warlord").split(",") as Difficulty[]) {
  const m = new Match(RD as unknown as Rapier, layout, { ...nationOptions(3, ["ashwright", "rope"]), masons: false, barracks: false, garrison: false, gunnery: false });
  const ai = new AiPlayer(m, Team.Player, level, 3, { plan: [], level: { warmup: 0, counter: 0, focus: 1, hill: 0 } }), ev = (m.world as unknown as { events: number[] }).events, gun = m.emplacements[0], row: string[] = [];
  for (const from of arg("from", "45,60,75,90,105").split(",").map(Number)) {
    let told = 0, men = 0, shots = 0;
    for (let k = 0; k < N; k++) {
      for (const mi of m.world.minions.list) if (mi.team === Team.Enemy && mi.state === MinionState.Upright) m.world.minions.knock({ minion: mi.id, vx: 0, vy: 0, vz: 0, px: mi.x, py: mi.y, pz: mi.z, extra: 0, cause: Cause.Ball, shot: -1 }, m.tick);
      // (By turns on the middle road and a little to either side of it.)
      m.army.spawnWave(Team.Enemy, 1, 8, { x: [0, -4, 4][k % 3], z: gun.z + from });
      const g = ai.gunner as unknown as { offsets: Map<number, { key: number }>; target: unknown; lay: unknown; flight: unknown; nextThink: number; readyAt: number };
      if (fresh) for (const o of g.offsets.values()) o.key = -1;
      g.target = g.lay = g.flight = null;
      g.nextThink = m.tick + 30;
      m.world.reload[0] = 0;
      let shot = -1, on = 0, over = 0;
      for (let t = 0; t < 60 * 9 && !over; t++) {
        // (Only his springald: the harpoon stays as it is.)
        m.world.reload[8] = 900;
        ai.gunner.step(m.tick);
        m.step();
        for (let i = 0; i + EVENT_STRIDE <= ev.length; i += EVENT_STRIDE) {
          if (ev[i] === EventKind.Muzzle && ev[i + 1] === 0 && shot < 0) shot = ev[i + 2];
          if (ev[i] === EventKind.Bolt && ev[i + 1] === shot && ev[i + 2] % 8 === BoltNews.Man) on++;
        }
        ev.length = 0;
        if (shot >= 0 && m.world.shotInfo.get(shot)?.ended !== -1) over = 1;
      }
      if (shot < 0) continue;
      shots++;
      men += on;
      if (on) told++;
    }
    row.push(`${from} m: ${told}/${shots} tell, ${(men / Math.max(1, shots)).toFixed(1)} men`);
  }
  console.log(`${level} (${fresh ? "the first bolt" : "with his eye in"}): ${row.join("   ")}`);
  m.free();
}
