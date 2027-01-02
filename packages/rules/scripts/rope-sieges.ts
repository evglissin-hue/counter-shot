// The slack year's sieges played by stand-ins (rope-hand.ts), to see that each can be won, by whom, how long it takes and which
// honours come within reach.
//   who=idle       no inputs at all (what happens to someone who only watches)
//   who=hand       both machines, one at a time
//   who=harpoon    only ever the harpoon
//   who=springald  only ever the springald (and the harpoon's crew do what they do: SiegeRules.hands)
// npx rolldown packages/rules/scripts/rope-sieges.ts --format esm --platform node -o node_modules/.scratch/rope-sieges.mjs && slot sim node node_modules/.scratch/rope-sieges.mjs [siege=teeth,boys] [who=hand] [seeds=1-3] [err=0.005] [wait=1.2] [wind=heave|steady|crew] [secs=420] [log=1]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { layoutFor, SLACK, SLOTS_PER_CASTLE } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { BoltNews, EVENT_STRIDE, EventKind, GiantMode, GiantNews, LineNews, type Rapier } from "@keepfall/sim";
import { Match, siegeOptions } from "@keepfall/rules";
import { ropeHand } from "./rope-hand";

await RD.init();
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const [a, b] = arg("seeds", "1-3").split("-").map(Number), who = arg("who", "hand"), log = arg("log", "") !== "", secs = Number(arg("secs", "420"));
const NEWS = ["", "in", "gives", "PARTS", "CUT", "fells him", "home"], ON = ["turf", "a stone", "a man", "a giant", "a gun"];
for (const s of SLACK) {
  if (!arg("siege", SLACK.map((q) => q.id).join()).split(",").includes(s.id)) continue;
  const layout = layoutFor(s.rules.forts);
  for (let seed = a; seed <= (b || a); seed++) {
    const m = new Match(RD as unknown as Rapier, layout, siegeOptions(s.rules, seed, layout)), events = (m.world as unknown as { events: number[] }).events;
    const act = who === "idle" ? null : ropeHand(m, s, new Rng(seed * 77), { err: Number(arg("err", "0.005")), wait: Number(arg("wait", "1.2")), wind: arg("wind", "heave") as "heave", ...(who === "hand" ? {} : { only: who as "harpoon" }) });
    let seen = 0, story = "", nails = 0;
    const t0 = Date.now(), at = () => `${Math.round(m.tick / 60)}s`;
    for (let i = 0; i < secs * 60 && !m.result; i++) {
      act?.();
      m.step();
      if (events.length < seen) seen = 0;
      for (; seen + EVENT_STRIDE <= events.length; seen += EVENT_STRIDE) {
        const [k, p, q] = [events[seen], events[seen + 1], events[seen + 2]];
        if (k === EventKind.Line && q % 8 !== LineNews.Home) story += `${q % 8 === LineNews.Fast ? "\n   " : ""} ${NEWS[q % 8]}${q % 8 === LineNews.Fast ? ` ${ON[q >> 3]}` : ""} ${at()}`;
        else if (k === EventKind.GunOut) story += ` [${m.emplacements[p].weapon} ${p - SLOTS_PER_CASTLE} out]`;
        else if (k === EventKind.Topple) story += ` [structure ${p} goes over ${at()}]`;
        else if (k === EventKind.Bolt && q % 8 === BoltNews.Nails) (nails++, (story += ` nailed ${at()}`));
        else if (k === EventKind.Giant && (q & 31) === GiantNews.Comes) story += `\n   giant ${p} comes ${at()}`;
        else if (k === EventKind.Giant && (q & 31) === GiantNews.Falls) story += ` GIANT ${p} DOWN ${at()}`;
        else if (k === EventKind.Giant && (q & 31) === GiantNews.Wall) story += ` giant ${p} AT THE WALL ${at()}`;
        else if (k === EventKind.Giant && (q & 31) === GiantNews.Through) story += ` giant ${p} THROUGH ${at()}`;
      }
    }
    const r = m.result, c = m.armyCounts(), G = m.world.giants;
    console.log(`${s.n} ${s.id} seed ${seed} ${who}: ${r ? `${r.winner === 1 ? "WON" : r.winner === 0 ? "LOST" : "DRAW"} by ${r.reason}` : "no end"} at ${Math.floor(m.tick / 3600)}:${String(Math.floor(m.tick / 60) % 60).padStart(2, "0")}, ${m.siege!.done}/${m.siege!.need}  shots ${m.shots[1]} (crews' ${m.autoShots[1]})  honours ${m.siege!.honours}  ropes lost ${m.siege!.ropes}  nails ${nails}, felled nailed ${m.siege!.nailed}  fetched ${m.world.lines!.fetched[1]}  fell ${c.fallen}  ${((Date.now() - t0) / 1000).toFixed(0)}s${r ? "" : `; up: ${(G?.list ?? []).filter((t) => t.g.mode < GiantMode.Dead).map((t) => `${t.id} at ${t.g.middle.x.toFixed(0)},${t.g.middle.z.toFixed(0)} phase ${t.phase}`).join("; ")}`}${log ? story : ""}`);
    m.free();
  }
}
