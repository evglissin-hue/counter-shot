// Audit E (docs/audit.md): for everything that can hurt a castle, the seconds from the first moment the threat exists to the harm.
// Knight against Knight, both pairings of the two nations, seeds 1 and 2, cut at 600 s. Both sides are measured (each is "the player" to the other).
// (Add staged=1 for single companies sent at a castle with nothing else acting.)
// npx rolldown packages/ai/scripts/threats.ts --format esm --platform node -o node_modules/.scratch/threats.mjs && node node_modules/.scratch/threats.mjs label=before [seeds=1-2] [secs=600]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { writeFileSync, mkdirSync } from "node:fs";
import { GREAT_GUN, HILL, hillAt, KEG, layoutFor, MID_Z, NATIONS, SLOTS_PER_CASTLE, STORM, MATCH, streamOffset, structureList, Unit, type NationName } from "@keepfall/content";
import { CartNews, EVENT_STRIDE, EventKind, GiantNews, HillNews, Order, WAGON_STRIDE, type Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team } from "@keepfall/rules";
import { AiPlayer } from "@keepfall/ai";
await RD.init();
const R = RD as unknown as Rapier;
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const [s0, s1] = arg("seeds", "1-2").split("-").map(Number), secs = Number(arg("secs", "600")), label = arg("label", "run");
const S: Record<string, number[]> = {}, N: Record<string, number> = {};
const add = (k: string, ticks: number) => (S[k] ??= []).push(Math.round(ticks / 6) / 10);
const count = (k: string) => (N[k] = (N[k] ?? 0) + 1);
const matches: string[] = [];
const castleOfEmp = (e: number) => (e < SLOTS_PER_CASTLE ? 1 : 0);
const cz = [0, 2 * MID_Z];
const inCastle = (c: number, x: number, z: number) => Math.abs(x) <= 18 && Math.abs(z - cz[c]) <= 18;
const crossed = (team: number, x: number, z: number) => (team === 0 ? z < MID_Z + streamOffset(x) : z > MID_Z + streamOffset(x));
const dump = () => {
  const out: Record<string, object> = {};
  for (const k of Object.keys(S).sort()) {
    const a = [...S[k]].sort((x, y) => x - y);
    out[k] = { n: a.length, median: a[a.length >> 1], shortest: a[0], longest: a[a.length - 1] };
  }
  mkdirSync("tools/audit/results", { recursive: true });
  writeFileSync(`tools/audit/results/threats-${label}${arg("staged", "") ? "-staged" : ""}.json`, JSON.stringify({ seeds: [s0, s1], secs, matches, seconds: out, counts: N }, null, 1));
  return out;
};

// staged=1: one company sent alone at a castle (no gun fires, no other company), for what the battles may not show.
if (arg("staged", "") === "1") {
  const nations: [NationName, NationName] = ["graniteborn", "ashwright"];
  const layout = layoutFor([NATIONS[nations[0]].fort, NATIONS[nations[1]].fort]);
  const kinds: Array<[string, number[], boolean]> = [
    ["breach (2 sappers)", [0, 0, 0, 0, Unit.Sapper, 0, 0, Unit.Sapper], false],
    ["pikemen", [0, 0, 0, 0, 0, 0, 0, 0], false],
    ["pikemen with a ladder", [0, 0, 0, 0, 0, 0, 0, 0], true],
  ];
  for (const [name, units, ladder] of kinds) for (const team of [0, 1] as const) for (let seed = 1; seed <= 1; seed++) {
    const m = new Match(R, layout, { ...nationOptions(seed, nations), barracks: false, gunnery: false, gold: false, pay: false, masons: false });
    const W = m.world, c = 1 - team, gate = layout.stones.filter((s) => s.part === "gate" && s.castle === c).map((s) => s.id);
    m.army.spawnMix(team, 1, units, 0, undefined, { ladder });
    m.army.setOrder(team, Order.Advance);
    let crossAt = -1, hit = -1, down = -1, keg = -1, up = -1, four = -1, i = 0;
    for (; i < 180 * 60 && !m.result; i++) {
      m.step();
      const f = W.collect();
      for (let k = 0; k < f.eventCount; k++) {
        const o = k * EVENT_STRIDE;
        if (f.events[o] === EventKind.Keg && keg < 0) keg = i;
        if (f.events[o] === EventKind.Ladder && f.events[o + 2] === 2 && up < 0) up = i;
      }
      if (crossAt < 0 && W.minions.list.some((x) => x.team === team && x.state === 0 && x.role === 0 && crossed(team, x.x, x.z))) crossAt = i;
      if (hit < 0 && gate.some((id) => (m.army.gateHits.get(id) ?? 0) > 0)) hit = i;
      if (down < 0 && gate.some((id) => W.castle.dynamic[id] === 1)) down = i;
      if (four < 0 && m.army.attackers[c] >= 4) four = i;
    }
    if (crossAt >= 0) {
      if (hit >= 0) add(`${name}: crosses the stream to first blow on the gate`, hit - crossAt);
      if (hit >= 0 && down >= 0) add(`${name}: first blow to gate down`, down - hit);
      if (down >= 0) add(`${name}: crosses the stream to gate down`, down - crossAt);
      if (keg >= 0) add(`${name}: crosses the stream to keg burst`, keg + KEG.fuse - crossAt);
      if (up >= 0) add(`${name}: crosses the stream to ladder up`, up - crossAt);
      if (up >= 0 && four >= 0) add(`${name}: ladder up to four in the yard`, four - up);
      if (four >= 0) add(`${name}: crosses the stream to four in the yard`, four - crossAt);
    }
    if (four >= 0 && m.result?.reason === "storm") add(`${name}: four in the yard to yard taken`, m.result.tick - four);
    matches.push(`${name} team${team} s${seed}: cross ${crossAt} hit ${hit} down ${down} keg ${keg} ladder ${up} four ${four} end ${m.result?.reason ?? "none"}`);
    console.log(matches[matches.length - 1]);
    dump();
    m.free();
  }
  console.log(JSON.stringify(dump()));
  process.exit(0);
}

for (let seed = s0; seed <= s1; seed++) for (const nations of [["graniteborn", "ashwright"], ["ashwright", "graniteborn"]] as [NationName, NationName][]) {
  const layout = layoutFor([NATIONS[nations[0]].fort, NATIONS[nations[1]].fort]);
  const STRUCTS = structureList(layout);
  {
    const m = new Match(R, layout, nationOptions(seed, nations));
    const ais = [Team.Enemy, Team.Player].map((t) => new AiPlayer(m, t, "knight", seed + t));
    const W = m.world, gates = [0, 1].map((c) => layout.stones.filter((s) => s.part === "gate" && s.castle === c).map((s) => s.id));
    const shots = new Map<number, { t: number; emp: number; weapon: string; landed: boolean }>();
    const great: [number, number] = [-1, -1], loaded: [number, number] = [-1, -1];
    let holder = -1, hillThreat = -1;
    const cross = new Map<number, number>(), kegSeen = new Set<number>();
    const ladderCross = new Map<number, number>();
    const hits = [0, 0], lastHit = [-1e9, -1e9], gateOpen = [false, false], gateFirst = [-1, -1];
    const giants = new Map<number, { team: number; born: number; wall: number; through: boolean; keep: boolean; fell: boolean }>();
    const four = [-1, -1];
    const strain = new Map<number, number>();
    const fire = [{ since: -1, last: -1e9, ash: false }, { since: -1, last: -1e9, ash: false }];
    const dry = [-1, -1];
    const wagons = new Map<number, { castle: number; out: number; held: number }>();
    const structTicks: number[] = [];
    let i = 0;
    for (; i < secs * 60 && !m.result; i++) {
      if (i && i % 3600 === 0) {
        dump();
        console.log(`  ${nations[0].slice(0, 5)} s${seed}: ${i / 60} s`);
      }
      for (const ai of ais) ai.step();
      m.step();
      const f = W.collect(), tick = i;
      for (let k = 0; k < f.wagonCount; k++) {
        const o = k * WAGON_STRIDE, id = f.wagons[o];
        if (!wagons.has(id)) wagons.set(id, { castle: f.wagons[o + 1], out: tick, held: -1 });
      }
      for (let k = 0; k < f.eventCount; k++) {
        const o = k * EVENT_STRIDE, e = f.events, kind = e[o], a = e[o + 1], b = e[o + 2], c = e[o + 3], d = e[o + 4];
        if (kind === EventKind.Muzzle) {
          const emp = m.emplacements[a];
          shots.set(b, { t: tick, emp: a, weapon: emp.weapon, landed: false });
          const team = castleOfEmp(a);
          if (emp.weapon === "bombard") {
            if (great[team] >= 0) add("great gun: hill taken (turned to you) to shot fired", tick - great[team]);
            great[team] = -1;
            if (loaded[team] >= 0) add("great gun: loaded to fired", tick - loaded[team]);
            loaded[team] = -1;
          }
        } else if (kind === EventKind.Landed) {
          const emp = a < 0 ? -a - 1 : a, x = b, z = d;
          let best: { t: number; emp: number; weapon: string; landed: boolean } | null = null;
          for (const s of shots.values()) if (s.emp === emp && !s.landed && (!best || s.t < best.t)) best = s;
          if (best) {
            best.landed = true;
            const target = 1 - castleOfEmp(emp);
            count(`shots landed: ${best.weapon}`);
            if (inCastle(target, x, z)) add(`shot into the castle: ${best.weapon}`, tick - best.t);
          }
        } else if (kind === EventKind.GunOut) {
          const s = shots.get(c);
          if (s && castleOfEmp(s.emp) !== castleOfEmp(a)) add("gun of yours knocked out: shot leaves to gun out", tick - s.t);
          else count(`gun out without an enemy shot, cause ${b}`);
        } else if (kind === EventKind.MagazineBlew) {
          const s = shots.get(d);
          if (s && castleOfEmp(s.emp) !== a) add("magazine: shot leaves to blow", tick - s.t);
          else count("magazine blew without an enemy shot");
        } else if (kind === EventKind.Hill) {
          const team = a;
          if (b === HillNews.Taken) {
            if (hillThreat >= 0 && holder >= 0 && team !== holder) add("hill: first enemy on the slope to hill lost", tick - hillThreat);
            holder = team;
            great[team] = tick;
            hillThreat = -1;
          } else {
            if (hillThreat >= 0) add("hill: first enemy on the slope to hill lost", tick - hillThreat);
            holder = -1;
            great[team] = loaded[team] = -1;
            hillThreat = -1;
          }
        } else if (kind === EventKind.Keg) {
          const at = cross.get(a);
          add("keg: set to burst (fuse)", KEG.fuse);
          if (at !== undefined) add("keg: sapper crosses the stream to burst", tick + KEG.fuse - at);
          kegSeen.add(a);
        } else if (kind === EventKind.Ladder && b === 2) {
          const L = W.ladders!.list.find((l) => l.id === a);
          const at = L ? ladderCross.get(L.id) : undefined;
          if (at !== undefined) add("ladder: crew crosses the stream to ladder up", tick - at);
        } else if (kind === EventKind.Giant) {
          const news = b & 31;
          if (news === GiantNews.Comes) {
            const t = W.giants!.list.find((g) => g.id === a)?.team ?? -1;
            giants.set(a, { team: t, born: tick, wall: -1, through: false, keep: false, fell: false });
            count("giants stood up");
          }
          const g = giants.get(a);
          if (!g) continue;
          if (news === GiantNews.Wall && g.wall < 0) {
            g.wall = tick;
            add("giant: stands up to at your wall", tick - g.born);
          } else if (news === GiantNews.Through && !g.through) {
            g.through = true;
            add("giant: stands up to through the wall", tick - g.born);
            if (g.wall >= 0) add("giant: at your wall to through it", tick - g.wall);
          } else if (news === GiantNews.Keep && !g.keep) {
            g.keep = true;
            add("giant: stands up to throwing at your keep", tick - g.born);
          }
        } else if (kind === EventKind.Fell) {
          for (const g of giants.values()) if (g.wall >= 0 && !g.fell && a === 1 - g.team) {
            g.fell = true;
            add("giant: at your wall to first masonry down", tick - g.wall);
          }
        } else if (kind === EventKind.Strain) {
          strain.set(a, tick);
          count(`strain: ${STRUCTS[a].kind}`);
        } else if (kind === EventKind.Saved) {
          strain.delete(a);
          count("strain saved");
        } else if (kind === EventKind.Topple || kind === EventKind.Crush) {
          const at = strain.get(a);
          if (at !== undefined) add(`statics: groan to ${STRUCTS[a].kind} giving way`, tick - at);
          strain.delete(a);
        } else if (kind === EventKind.Lit) {
          const s = layout.stones[a];
          if (!s || s.castle > 1) continue;
          const F = fire[s.castle];
          if (tick - F.last > 25 * 60) Object.assign(F, { since: tick, ash: false });
          F.last = tick;
        } else if (kind === EventKind.Ash) {
          const s = layout.stones[a];
          if (!s || s.castle > 1) continue;
          const F = fire[s.castle];
          F.last = tick;
          if (F.since >= 0 && !F.ash) (F.ash = true), add("fire: first timber alight to first timber ash", tick - F.since);
        } else if (kind === EventKind.Wagon) {
          const w = wagons.get(a);
          if (b === CartNews.Out) wagons.set(a, { castle: w?.castle ?? -1, out: tick, held: -1 });
          else if (w) {
            if (b === CartNews.Held && w.held < 0) w.held = tick;
            if (b === CartNews.Taken && w.held >= 0) add("wagon: seized (held) to driven off", tick - w.held);
            if (b === CartNews.Robbed && w.held >= 0) add("wagon: seized (held) to pay lost at their gate", tick - w.held);
            if (b === CartNews.Home || b === CartNews.Smashed || b === CartNews.Over) w.held = -1;
          }
        }
      }
      // The great gun loaded.
      if (holder >= 0 && W.hills) {
        const r = W.reload[W.hills.guns[holder]];
        if (r === 0 && loaded[holder] < 0) loaded[holder] = tick;
      }
      for (const man of W.minions.list) {
        if (man.state !== 0 || man.wave < 0) continue;
        if (!cross.has(man.id) && man.role === 0 && crossed(man.team, man.x, man.z)) cross.set(man.id, tick);
        if (holder >= 0 && hillThreat < 0 && man.team !== holder) {
          const h = hillAt(), dx = man.x - h.x, dz = man.z - h.z;
          if (man.y > 1.8 && dx * dx + dz * dz < (HILL.foot - 2) ** 2) hillThreat = tick;
        }
      }
      for (const L of W.ladders!.list) if (!ladderCross.has(L.id) && crossed(L.team, W.minions.list[L.front].x, W.minions.list[L.front].z)) ladderCross.set(L.id, tick);
      for (const c of [0, 1]) {
        const h = gates[c].reduce((n, id) => n + (W.army!.gateHits.get(id) ?? 0), 0);
        if (h > hits[c]) {
          // (A company's first blow: nothing on the gate for the 20 s before.)
          if (tick - lastHit[c] > 20 * 60) {
            let near: (typeof W.minions.list)[number] | null = null, nd = 1e9;
            for (const man of W.minions.list) if (man.state === 0 && man.team !== c && man.role === 0) {
              const dd = Math.hypot(man.x, man.z - (cz[c] + (c === 0 ? -15 : 15)));
              if (dd < nd) (nd = dd), (near = man);
            }
            const at = near ? cross.get(near.id) : undefined;
            if (at !== undefined) add("company: crosses the stream to first blow on your gate", tick - at);
            if (gateFirst[c] < 0) gateFirst[c] = tick;
          }
          lastHit[c] = tick;
        }
        hits[c] = h;
        const open = gates[c].some((id) => W.castle.dynamic[id] === 1);
        if (open && !gateOpen[c] && gateFirst[c] >= 0) add("company: first blow on your gate to gate down", tick - gateFirst[c]);
        if (!open && gateOpen[c]) gateFirst[c] = -1;
        gateOpen[c] = open;
        const army = W.army!;
        if (army.attackers[c] >= 4 && four[c] < 0) four[c] = tick;
        if (army.attackers[c] === 0 && m.storm[c] === 0) four[c] = -1;
        if (W.carriers && i % 30 === 0) {
          const st = W.carriers.status(c);
          if (st.stock === 0 && dry[c] === -1) dry[c] = tick;
          if (dry[c] >= 0 && m.emplacements.some((e) => !e.empty && castleOfEmp(e.id) === c && e.weapon !== "bombard" && !W.carriers!.canPay(e.id))) {
            add("powder: store empty to first gun that cannot fire", tick - dry[c]);
            dry[c] = -2;
          }
          if (st.stock > 0) dry[c] = -1;
        }
      }
    }
    if (m.result?.reason === "storm" && m.result.winner >= 0) {
      const c = 1 - m.result.winner;
      if (four[c] >= 0) add("storm: four of theirs in your yard to yard taken", m.result.tick - four[c]);
    }
    matches.push(`${nations[0].slice(0, 5)}/${nations[1].slice(0, 5)} s${seed}: ${m.result ? `${m.result.reason} w${m.result.winner}` : "open"} ${Math.round(i / 60)}s`);
    console.log(matches[matches.length - 1]);
    m.free();
    dump();
  }
}
for (const [k, v] of Object.entries(dump())) console.log(k, JSON.stringify(v));
console.log(JSON.stringify(N), JSON.stringify({ stormMin: STORM.min, hold: MATCH.hold / 60, greatTurn: GREAT_GUN.turn / 60, greatOwn: GREAT_GUN.own / 60 }));
