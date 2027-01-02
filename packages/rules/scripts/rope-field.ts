// What the machines of rope and spring do in the field (phase 5, 5.5): a harpoon fired at one thing after another and wound by
// a captain who heaves and lets go, or by its crew alone; a springald against a company on the road. For each: how long until
// something gave, what gave, how hard they pulled, and what came along. Run it after any change to LINE or BOLT.
// npx rolldown packages/rules/scripts/rope-field.ts --format esm --platform node -o node_modules/.scratch/rope-field.mjs && slot sim node node_modules/.scratch/rope-field.mjs [what=wall,gate,tower,keep,gun,men,foot,giant,both,down] [fort=square|cairn|hold] [hand=steady|heave|crew] [n=3]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { CASTLE_SHAPE, Limb, LINE, NATIONS, SLOTS_PER_CASTLE, WEAPONS, layoutFor, type FortName, type NationName } from "@keepfall/content";
import { BoltNews, EVENT_STRIDE, EventKind, LineNews, LineState, MinionState, solveAim, Spin, type Rapier } from "@keepfall/sim";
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

/** A springald against twelve men who come up the road from so far out: how many bolts told, and how many men stay where they are. */
function men(seed: number, from: number): string {
  const m = new Match(RD as unknown as Rapier, layout, { ...nationOptions(seed, [other, "rope"]), masons: false, barracks: false, plan: false, gunnery: false, breeze: false });
  const gun = m.emplacements[0], events = (m.world as unknown as { events: number[] }).events;
  for (let t = 0; t < 30; t++) m.step();
  const first = m.world.minions.list.length;
  m.world.army!.spawnWave(Team.Enemy, 1, 12, { x: 0, z: gun.z + from });
  let seen = events.length, shots = 0, nailed = 0, sticks = 0;
  for (let t = 0; t < 60 * 25; t++) {
    const up = m.world.minions.list.slice(first).filter((q) => q.state === MinionState.Upright);
    if (m.world.reload[0] === 0 && up.length && t > 60) {
      // The man nearest the middle of them, where he will be when it gets there.
      const cx = up.reduce((a, q) => a + q.x, 0) / up.length, cz = up.reduce((a, q) => a + q.z, 0) / up.length;
      const q = up.slice().sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz))[0], fly = Math.hypot(q.x - gun.x, q.z - gun.z) / 84;
      const s = solveAim(gun, q.x + q.vx * fly, q.y + 1.1, q.z + q.vz * fly, { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
      if (s) {
        m.queue(m.tick, Team.Player, { kind: "fire", emplacement: 0, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
        shots++;
      }
    }
    m.step();
    if (events.length < seen) seen = 0;
    for (; seen + EVENT_STRIDE <= events.length; seen += EVENT_STRIDE) if (events[seen] === EventKind.Bolt) {
      const news = events[seen + 2] % 8;
      if (news === BoltNews.Man) nailed++;
      if (news === BoltNews.Sticks) sticks++;
    }
  }
  const left = m.world.minions.list.slice(first).filter((q) => q.state === MinionState.Upright).length;
  const out = `from ${from} m: ${shots} bolts in 25 s, ${nailed} men on them, ${sticks} stuck fast; ${left} of 12 still up`;
  m.free();
  return out;
}

/** A giant walks up to our castle: a bolt for his foot, a harpoon for his shin, or both. */
function giant(seed: number, how: string): string {
  const rocks = layoutFor([NATIONS.graniteborn.fort, NATIONS.rope.fort]);
  const m = new Match(RD as unknown as Rapier, rocks, { ...nationOptions(seed, ["graniteborn", "rope"]), masons: false, barracks: false, plan: false, gunnery: false, breeze: false });
  const G = m.world.giants!, events = (m.world as unknown as { events: number[] }).events, gun = m.emplacements[0], dart = m.emplacements[SLOT];
  const t = G.send(Team.Enemy, 1, 0)!;
  let seen = events.length, story = "", nails = 0, on = false, near = Number(arg("near", "70"));
  let felled = -1;
  for (let k = 0; k < 60 * 240; k++) {
    const p = t.g.middle, d = Math.hypot(p.x - dart.x, p.z - dart.z), l = m.world.lines!.list[0];
    // (His feet, a little ahead of where they are.)
    if (d < near && felled < 0) {
      const shin = t.g.bodies[15 + 0]?.translation();
      void shin;
      const limb = (i: number) => t.g.bodies[i].translation();
      const a = limb(FOOT[0]), b = limb(FOOT[1]), low = a.y < b.y ? a : b;
      if (how !== "giant" && m.world.reload[0] === 0) {
        const s = solveAim(gun, low.x, low.y + 0.3, low.z, { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
        if (s) m.queue(m.tick, Team.Player, { kind: "fire", emplacement: 0, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
      }
      if (how !== "foot" && m.world.reload[SLOT] === 0 && l.state === LineState.Coiled) {
        const q = limb(SHIN[a.y < b.y ? 0 : 1]), s = solveAim(dart, q.x, q.y, q.z, { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
        if (s) m.queue(m.tick, Team.Player, { kind: "fire", emplacement: SLOT, yaw: s.yaw, pitch: s.pitch, charge: 1, fuse: 0, spin: Spin.None });
      }
    }
    const want = hand !== "crew" && l.state === LineState.Fast && l.pull < LINE.safe;
    if (want !== on) {
      on = want;
      m.queue(m.tick, Team.Player, { kind: "haul", emplacement: SLOT, on });
    }
    m.step();
    if (events.length < seen) seen = 0;
    for (; seen + EVENT_STRIDE <= events.length; seen += EVENT_STRIDE) {
      if (events[seen] === EventKind.Bolt && events[seen + 2] % 8 === BoltNews.Nails) {
        nails++;
        story += ` nailed ${(k / 60).toFixed(1)}`;
      }
      if (events[seen] === EventKind.Line) story += ` ${NEWS[events[seen + 2] % 8]}/${ON[events[seen + 2] >> 3]} ${(k / 60).toFixed(1)}`;
    }
    if (felled < 0 && t.g.mode >= 2) felled = k;
    if (felled >= 0 && k > felled + 240) break;
  }
  const out = `${felled < 0 ? "stands" : `down at ${(felled / 60).toFixed(1)}s, ${Math.hypot(t.g.middle.x - dart.x, t.g.middle.z - dart.z).toFixed(0)} m from the engine`}; nailed ${nails} times;${story.slice(0, 420)}`;
  m.free();
  return out;
}
/** The keep and nothing but the keep, rope after rope: how many until it is down, and how. */
function down(seed: number): string {
  const m = new Match(RD as unknown as Rapier, layout, { ...nationOptions(seed, [other, "rope"]), masons: arg("masons", "") !== "", barracks: false, plan: false, gunnery: false, breeze: false });
  const gun = m.emplacements[SLOT], events = (m.world as unknown as { events: number[] }).events, C = m.world.castle;
  let seen = events.length, story = "", ropes = 0, gave = 0, snapped = 0, on = false, k = 0;
  const into: Record<string, number> = {};
  const front = Math.min(...layout.stones.filter((s) => s.castle === 0 && s.part === "keep").map((s) => s.z)), from = Number(arg("low", "9.5")), to = Number(arg("high", "15"));
  const face = layout.stones.filter((s) => s.castle === 0 && s.part === "keep" && s.z < front + 0.9 && s.y > from && s.y < to);
  for (; k < 60 * 600 && !m.result; k++) {
    const l = m.world.lines!.list[0];
    if (l.state === LineState.Coiled && m.world.reload[SLOT] === 0 && k % 6 === 0) {
      const up = face.filter((s) => !C.dynamic[s.id] && !C.shattered[s.id]);
      const s = up.length ? up[(ropes * 7919) % up.length] : layout.stones.find((q) => q.castle === 0 && q.part === "keep" && !C.dynamic[q.id] && q.y > from);
      const a = s && solveAim(gun, s.x, s.y, s.z, { x: m.world.wind.x, z: m.world.wind.z, read: 1 });
      if (a) {
        ropes++;
        m.queue(m.tick, Team.Player, { kind: "fire", emplacement: SLOT, yaw: a.yaw, pitch: a.pitch, charge: 1, fuse: 0, spin: Spin.None });
      }
    }
    const want = hand !== "crew" && l.state === LineState.Fast && (on ? l.pull < LINE.safe * 1.1 : l.pull < LINE.safe * 0.8);
    if (want !== on) {
      on = want;
      m.queue(m.tick, Team.Player, { kind: "haul", emplacement: SLOT, on });
    }
    m.step();
    if (events.length < seen) seen = 0;
    for (; seen + EVENT_STRIDE <= events.length; seen += EVENT_STRIDE) {
      if (events[seen] === EventKind.Topple) story += ` goes over at ${(k / 60).toFixed(0)} s (course ${events[seen + 2]});`;
      if (events[seen] === EventKind.Crush) story += ` is crushed at ${(k / 60).toFixed(0)} s;`;
      if (events[seen] === EventKind.Line && events[seen + 2] % 8 === LineNews.Gives) gave++;
      if (events[seen] === EventKind.Line && events[seen + 2] % 8 === LineNews.Fast) {
        const o = events[seen + 2] >> 3, what = o === 1 ? layout.stones[m.world.lines!.list[0].id]?.part : ON[o];
        into[what] = (into[what] ?? 0) + 1;
        if (DEBUG && o === 1) {
          const id = m.world.lines!.list[0].id, q = layout.stones[id], b = C.bodies[id].translation();
          console.log(`rope ${ropes} at ${(k / 60).toFixed(0)} s in ${q.part} ${id}, course ${q.course}, ${C.dynamic[id] ? "loose" : "standing"}, moved ${Math.hypot(b.x - q.x, b.y - q.y, b.z - q.z).toFixed(2)} m, fills ${C.fills(id)}, gave so far ${gave}`);
        }
      }
      if (events[seen] === EventKind.Line && events[seen + 2] % 8 === LineNews.Snaps) snapped++;
    }
  }
  const out = `${m.result ? `down at ${(k / 60).toFixed(0)} s` : `stands after ${(k / 60).toFixed(0)} s`}: ${ropes} ropes, ${gave} gave, ${snapped} parted; in ${Object.entries(into).map(([w, n]) => `${w} ${n}`).join(", ")}; ${C.dynamic.reduce((n: number, d, i) => n + (d && layout.stones[i].castle === 0 && layout.stones[i].part === "keep" ? 1 : 0), 0)} of ${layout.stones.filter((q) => q.castle === 0 && q.part === "keep").length} keep stones out, floors ${m.floorsUnder(0)};${story}`;
  m.free();
  return out;
}
const FOOT = [Limb.FootL, Limb.FootR], SHIN = [Limb.ShinL, Limb.ShinR];

for (const what of arg("what", "wall,gate,tower,keep,gun").split(",")) {
  const rows: string[] = [];
  if (what === "men" || what === "foot" || what === "giant" || what === "both" || what === "down") {
    for (let k = 0; k < N; k++) rows.push(what === "down" ? down(40 + k) : what === "men" ? men(40 + k, [30, 60, 90][k % 3]) : giant(40 + k, what));
    console.log(`${what} (${hand}):`);
    for (const r of rows) console.log("   " + r);
    continue;
  }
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
