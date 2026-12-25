// The gunners' duel (phase 5, 5.6), AI against AI: who wins, when and how, a line a match (log=1: and how it stood every 15 s).
// npx rolldown packages/ai/scripts/duels.ts --format esm --platform node -o node_modules/.scratch/duels.mjs && node node_modules/.scratch/duels.mjs pair=knight:squire seeds=1-4 [log=1]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { buildLayout, GAME_LAYOUT, SLOTS_PER_CASTLE, type AiName } from "@keepfall/content";
import type { Rapier } from "@keepfall/sim";
import { duelOptions, Match, Team } from "@keepfall/rules";
import { AiPlayer } from "@keepfall/ai";
await RD.init();
const R = RD as unknown as Rapier, layout = buildLayout(1, GAME_LAYOUT);
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const [a, b] = arg("pair", "knight:knight").split(":") as AiName[];
const [s0, s1] = arg("seeds", "1-4").split("-").map(Number);
const log = arg("log", "") === "1";
for (let seed = s0; seed <= (s1 ?? s0); seed++) {
  const t0 = Date.now(), m = new Match(R, layout, duelOptions(seed));
  const A = new AiPlayer(m, Team.Enemy, a, seed, { plan: [] }), B = b === ("idle" as AiName) ? null : new AiPlayer(m, Team.Player, b, seed + 1, { plan: [] });
  const line: string[] = [];
  let worst = 0;
  for (let i = 0; i < 60 * 310 && !m.result; i++) {
    A.step();
    B?.step();
    const t = performance.now();
    m.step();
    worst = Math.max(worst, performance.now() - t);
    if (log && i % 900 === 899) line.push(`${Math.floor(i / 3600)}:${String(Math.floor(i / 60) % 60).padStart(2, "0")} floors ${m.floorsUnder(0)}-${m.floorsUnder(1)} down ${m.masonryDown(0)}-${m.masonryDown(1)} shots ${m.shots.join("-")} stones ${A.engineer.thrown}-${B?.engineer.thrown ?? 0} guns out ${[0, 1].map((c) => m.emplacements.filter((e) => !e.empty && (e.id < SLOTS_PER_CASTLE ? 1 : 0) === c && !m.world.mounts.up(e.id)).map((e) => e.weapon[0]).join("") || "-").join(" ")}`);
  }
  const r = m.result;
  console.log(`${a}:${b} seed ${seed}: ${r ? `${r.winner === 1 ? "B" : r.winner === 0 ? "A" : "level"} by ${r.reason} at ${Math.floor(r.tick / 3600)}:${String(Math.floor(r.tick / 60) % 60).padStart(2, "0")}` : "open"}  floors ${m.floorsUnder(0)}-${m.floorsUnder(1)}  down ${m.masonryDown(0)}-${m.masonryDown(1)}  shots ${m.shots.join("-")} stones ${A.engineer.thrown}-${B?.engineer.thrown ?? 0}  silenced ${m.economy.silenced.join("-")}  gold ${m.gold.join("-")}  worst step ${worst.toFixed(0)} ms  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  if (log) console.log("   " + line.join("\n   "));
  m.free();
}
