// What the machines of rope and spring do in the field (phase 5, 5.5): a harpoon fired at one thing after another and wound by
// a captain who heaves and lets go, or by its crew alone; a springald against a company on the road. For each: how long until
// something gave, what gave, how hard they pulled, and what came along. Run it after any change to LINE or BOLT.
// npx rolldown packages/rules/scripts/rope-field.ts --format esm --platform node -o node_modules/.scratch/rope-field.mjs && slot sim node node_modules/.scratch/rope-field.mjs [what=wall,gate,tower,keep,gun] [fort=square|cairn|hold] [hand=steady|heave|crew] [n=3]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { CASTLE_SHAPE, LINE, NATIONS, SLOTS_PER_CASTLE, WEAPONS, layoutFor, type FortName, type NationName } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, LineNews, LineState, solveAim, Spin, type Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team } from "@keepfall/rules";

await RD.init();
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const fort = arg("fort", "square") as FortName, hand = arg("hand", "heave"), N = Number(arg("n", "3")), DEBUG = arg("debug", "") !== "";
const other: NationName = fort === "square" ? "ashwright" : fort === "cairn" ? "graniteborn" : "rope";
const layout = layoutFor([NATIONS[other].fort, NATIONS.rope.fort]);
const SLOT = NATIONS.rope.guns.indexOf("harpoon");
const NEWS = ["", "fast", "gives", "snaps", "cut", "fells", "home"], ON = ["turf", "stone", "man", "giant", "gun"];

/** Where to put a dart for each thing (x, y, z), by turns. */
const at = (what: string, k: number, m: Match): [number, number, number] => {
  const S = CASTLE_SHAPE, stones = layout.stones.filter((s) => s.castle === 0), side = k % 2 ? -1 : 1;
  const pick = (f: (s: (typeof stones)[number]) => boolean) => {
    const all = stones.filter(f).sort((a, b) => a.z - b.z || a.id - b.id), front = all.filter((s) => s.z < all[0].z + 1.2);
    return front[(k * 7919) % front.length];
  };
  if (what === "gun") {
    const guns = m.emplacements.filter((e) => e.id >= SLOTS_PER_CASTLE && e.id < SLOTS_PER_CASTLE + 8 && !e.empty), e = guns[k % guns.length], c = m.world.mounts.centre(e.id);
    return [c[0], c[1], c[2]];
  }
  const s = what === "gate" ? pick((q) => q.part === "gate") : what === "keep" ? pick((q) => q.part === "keep" && q.y > 11 && q.y < 17) : what === "tower" ? pick((q) => q.part === "tower" && q.y > 4 && q.x * side > 5) : pick((q) => q.part === "wall" && Math.abs(q.x) > 3.5 && Math.abs(q.x) < 12 && q.y > 2.5 && q.y < 6);
  void S;
  return [s.x, s.y, s.z];
};

for (const what of arg("what", "wall,gate,tower,keep,gun").split(",")) {
  const rows: string[] = [];
  for (let k = 0; k < N; k++) {
    const m = new Match(RD as unknown as Rapier, layout, { ...nationOptions(40 + k, [other, "rope"]), masons: false, barracks: false, plan: false, gunnery: false, breeze: false });
    const C = m.world.castle, L = m.world.lines!, gun = m.emplacements[SLOT], events = (m.world as unknown as { events: number[] }).events;
    // (It is put together first: NATIONS.rope.rigs.)
    for (let t = 0; t < 60 * 60 && (t < 30 || m.world.reload[SLOT] > 0); t++) m.step();
    const p = at(what, k, m), s = solveAim(gun, p[0], p[1], p[2], { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
    if (!s) {
      rows.push(`no aim at ${p.map((v) => v.toFixed(1))}`);
      m.free();
      continue;
    }
    let seen = events.length, story = "", top = 0, on = false, fast = 0, t0 = m.tick;
    const loose = () => C.dynamic.reduce((n: number, d, i) => n + (d && layout.stones[i].castle === 0 ? 1 : 0), 0);
    const before = loose();
    m.queue(m.tick, Team.Player, { kind: "fire", emplacement: SLOT, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
    for (let t = 0; t < 60 * 60; t++) {
      const l = L.list[0], pull = l.pull;
      top = Math.max(top, pull);
      // The captain: heaves until the rope is at the edge of what it bears, lets it breathe, heaves again. ("steady": never lets go.)
      const want = hand === "crew" ? false : hand === "steady" ? l.state === LineState.Fast : l.state === LineState.Fast && (on ? pull < LINE.safe * 1.06 : pull < LINE.safe * 0.8);
      if (hand !== "crew" && want !== on) {
        on = want;
        m.queue(m.tick, Team.Player, { kind: "haul", emplacement: SLOT, on });
      }
      if (DEBUG && t % 15 === 0 && l.state !== LineState.Coiled) console.log(`${(t / 60).toFixed(2)} state ${l.state} on ${ON[l.on]} pull ${(pull / 1000).toFixed(0)}kN worn ${l.worn.toFixed(2)} frayed ${l.frayed.toFixed(2)} len ${l.len.toFixed(1)}`);
      m.step();
      if (events.length < seen) seen = 0;
      for (; seen + EVENT_STRIDE <= events.length; seen += EVENT_STRIDE) {
        const ev = events[seen];
        if (ev === EventKind.Topple) story += ` TOPPLES`;
        if (ev !== EventKind.Line) continue;
        const news = events[seen + 2] % 8, o = events[seen + 2] >> 3, sec = (m.tick - t0) / 60;
        if (news === LineNews.Fast) fast = m.tick;
        story += `${story ? ", " : ""}${news === LineNews.Fast ? `in ${ON[o]}` : NEWS[news]} ${sec.toFixed(1)}s`;
        if (news === LineNews.Home) t = 1e9;
      }
    }
    void fast;
    rows.push(`${story}; top ${(top / 1000).toFixed(0)} kN; ${loose() - before} pieces down`);
    m.free();
  }
  console.log(`${fort} ${what} (${hand}):`);
  for (const r of rows) console.log("   " + r);
}
void WEAPONS;
