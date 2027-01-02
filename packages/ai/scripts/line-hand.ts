// The line hand by itself (phase 5, 5.5): a captain's harpoon against a castle that does not answer. Every dart, what it was for,
// what it was fast in and what came of it, and when the keep fell if it did. Run it after any change to linehand.ts or to LINE.
// npx rolldown packages/ai/scripts/line-hand.ts --format esm --platform node -o node_modules/.scratch/line-hand.mjs && slot trial node node_modules/.scratch/line-hand.mjs [other=ashwright|graniteborn|rope] [level=knight] [secs=180] [seed=1] [masons=0] [giant=0] [captain=0] [log=1]
// (giant=1, 2 or 3: one of the Graniteborn's tall ones comes down the left, the middle or the right road. captain=1: the whole captain, with his springald.)
import RD from "@dimforge/rapier3d-deterministic-compat";
import { AI_LEVELS, layoutFor, NATIONS, type Difficulty, type NationName } from "@keepfall/content";
import { hashString, Rng } from "@keepfall/core";
import type { Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team } from "@keepfall/rules";
import { AiPlayer, LineHand, PREY_NAMES } from "@keepfall/ai";
import { RopeCount } from "./rope-count";

await RD.init();
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const other = arg("other", "ashwright") as NationName, secs = Number(arg("secs", "180")), [s0, s1] = arg("seed", "1").split("-").map(Number), giant = Number(arg("giant", "0"));
const layout = layoutFor([NATIONS[other].fort, NATIONS.rope.fort]);
for (const level of arg("level", "knight").split(",") as Difficulty[]) for (let seed = s0; seed <= (s1 ?? s0); seed++) {
  const m = new Match(RD as unknown as Rapier, layout, { ...nationOptions(seed, [other, "rope"]), masons: arg("masons", "0") === "1", barracks: false, gunnery: false });
  const ai = arg("captain", "0") === "1" ? new AiPlayer(m, Team.Player, level, seed, { plan: [] }) : null;
  const count = new RopeCount(m), hand = ai?.line ?? new LineHand(m, Team.Player, LineHand.engineOf(m, Team.Player)!, AI_LEVELS[level], new Rng(hashString("line") ^ seed), (tick, input) => m.queue(tick, Team.Player, input));
  if (arg("log", "1") === "1") count.say = (l) => console.log(`   ${l}${/gives|fells/.test(l) ? `; the keep holds ${m.world.statics!.status(0).holds.toFixed(2)}` : ""}`);
  if (giant) m.world.giants!.send(Team.Enemy, giant - 1, 0);
  const t0 = Date.now();
  let hauls = 0;
  m.onInput = (_t, _team, i) => {
    if (i.kind === "haul") hauls++;
  };
  for (let i = 0; i < secs * 60 && !m.result; i++) {
    if (ai) ai.step();
    else hand.step(m.tick);
    m.step();
    count.step();
  }
  const r = m.result;
  console.log(`${level} v ${other}, seed ${seed}: ${r ? `${r.winner === Team.Player ? "won" : "lost"} by ${r.reason} at ${(r.tick / 60).toFixed(0)}s` : `open after ${secs}s`}; darts for ${hand.cast.map((n, k) => (n ? `${PREY_NAMES[k]} ${n}` : "")).filter(Boolean).join(", ")}; haul inputs ${hauls}; ${count.line(Team.Player)}; their castle down ${m.masonryDown(0)}, keep holds ${m.world.statics!.status(0).holds.toFixed(2)} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  m.free();
}
