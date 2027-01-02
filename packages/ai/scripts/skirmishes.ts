// A skirmish between nations (phase 5, 5.4), AI against AI: who wins, when and how, a line a match, and how it stood on the way
// (log=1: every 30 s). What to look at after anything that changes how hard a castle is to break or a gun to lay: does either
// nation win them all, how long do they last, does the hill change hands, and what does the great gun on it do. (The first nation has the far side, Team.Enemy's,
// the second the near one, yours. The same nation twice shows whether a side is worth something by itself.)
// npx rolldown packages/ai/scripts/skirmishes.ts --format esm --platform node -o node_modules/.scratch/skirmishes.mjs && node node_modules/.scratch/skirmishes.mjs nations=graniteborn,ashwright pair=knight:knight seeds=1-6 [secs=840] [log=1]
// (pair=knight:idle: how long somebody lasts who only looks on. rope=1: every rope and giant's foot as it happens, in a battle that has the nation of rope in it.)
import RD from "@dimforge/rapier3d-deterministic-compat";
import { GREAT_GUN, layoutFor, NATIONS, SLOTS_PER_CASTLE, type AiName, type NationName } from "@keepfall/content";
import type { Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team } from "@keepfall/rules";
import { AiPlayer, AIM_GROUPS, PREY_NAMES } from "@keepfall/ai";
import { RopeCount } from "./rope-count";
await RD.init();
const R = RD as unknown as Rapier;
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const nations = arg("nations", "graniteborn,ashwright").split(",") as [NationName, NationName];
const [a, b] = arg("pair", "knight:knight").split(":") as (AiName | "idle")[];
const [s0, s1] = arg("seeds", "1-6").split("-").map(Number), secs = Number(arg("secs", "840")), log = arg("log", "") === "1";
const clock = (t: number) => `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, "0")}`;
const layout = layoutFor([NATIONS[nations[0]].fort, NATIONS[nations[1]].fort]);
const wins: Record<string, number> = {}, times: number[] = [];
for (let seed = s0; seed <= (s1 ?? s0); seed++) {
  const m = new Match(R, layout, nationOptions(seed, nations));
  const ais = ([[Team.Enemy, a], [Team.Player, b]] as const).flatMap(([team, who]) => (who === "idle" ? [] : [new AiPlayer(m, team, who, seed + team)]));
  const line: string[] = [], floors: string[] = [], hill: string[] = [], great = [0, 0], was = [0, 0];
  const ropes = nations.includes("rope") ? new RopeCount(m) : null;
  if (ropes && arg("rope", "") === "1") ropes.say = (l) => console.log("   " + l);
  let last = "", had = -1;
  for (let i = 0; i < secs * 60 && !m.result; i++) {
    for (const ai of ais) ai.step();
    m.step();
    ropes?.step();
    const H = m.world.hills;
    if (H) {
      if (H.holder !== had) hill.push(`${clock(i)} ${H.holder < 0 ? "nobody" : H.holder ? "near" : "far"}`);
      had = H.holder;
      for (const c of [0, 1]) {
        const r = m.world.reload[H.guns[c]];
        // (Its reload leaps up when it is fired, by more than when it is turned round.)
        if (r > was[c] && r > GREAT_GUN.turn) great[c]++;
        was[c] = r;
      }
    }
    if (i % 60 === 0) {
      const f = `${m.floorsUnder(0)}-${m.floorsUnder(1)}`;
      if (f !== last) floors.push(`${clock(i)} ${f}`);
      last = f;
    }
    if (log && i % 1800 === 1799) line.push(`${clock(i)} floors ${last} down ${m.masonryDown(0)}-${m.masonryDown(1)} shots ${m.shots.join("-")} gold ${m.gold.map(Math.round).join("-")} guns ${[0, 1].map((c) => m.emplacements.filter((e) => !e.empty && (e.id < SLOTS_PER_CASTLE ? 1 : 0) === c).length).join("-")}`);
  }
  const r = m.result, who = r ? (r.winner < 0 ? "a draw" : `${nations[r.winner]}${nations[0] === nations[1] ? (r.winner === 0 ? " (far side)" : " (near side)") : ""}`) : "nobody yet";
  wins[`${who}${r ? ` by ${r.reason}` : ""}`] = (wins[`${who}${r ? ` by ${r.reason}` : ""}`] ?? 0) + 1;
  times.push(r ? r.tick : secs * 60);
  console.log(`${nations.join(" v ")} ${a}:${b} seed ${seed}: ${who}${r ? ` by ${r.reason}` : ""} at ${clock(r ? r.tick : secs * 60)}  shots by hand ${m.shots.join("-")}  down ${m.masonryDown(0)}-${m.masonryDown(1)}  floors ${floors.join(", ")}  hill ${m.world.hills ? `${m.world.hills.held.map(clock).join("-")}, taken ${m.world.hills.takes.join("-")} times, great gun fired ${great.join("-")}` : "none"}`);
  if (log) console.log(`   hill: ${hill.join(", ")}`);
  if (log) console.log("   " + line.join("\n   "));
  if (ropes) for (const ai of ais) {
    const byAim = ai.gunner.byAim.flatMap((n, k) => (n ? [`${AIM_GROUPS[k]} ${n}`] : []));
    console.log(`   ${nations[ai.team]}: shots for ${byAim.join(", ") || "nothing"}${ai.line ? `; darts for ${ai.line.cast.flatMap((n, k) => (n ? [`${PREY_NAMES[k]} ${n}`] : [])).join(", ")}` : ""}; engine ${ai.engineer.thrown}; waves ${m.waves[ai.team]}, hired ${m.hired[ai.team]}, storms begun ${m.stormsBegun[ai.team]}, stones relaid ${m.stats(ai.team).stonesRebuilt}`);
    console.log(`      ${ropes.line(ai.team)}`);
  }
  m.free();
}
console.log(`${Object.entries(wins).map(([k, n]) => `${k} ${n}`).join(", ")}; ${times.map(clock).join(" ")}`);
