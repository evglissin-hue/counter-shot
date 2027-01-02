// What is decided in a skirmish, and by whom (the audit of January 2, 2027, item 13): skirmishes.ts with everything counted.
// AI against AI, one JSON line a battle on stdout, progress on stderr. Same arguments as skirmishes.ts (log is not used; secs is 900).
// The first nation has the far side (Team.Enemy's), the second the near one. A battle undecided at `secs` is stopped.
// The counting only watches: it wraps methods and passes everything on, so the match plays as it does without it.
// out=file: append one JSON line a battle to that file (as well as stdout), and skip a battle (nations, pair, seed, secs) that is
// already in it, so a run can be stopped and taken up again. tables=file: print the tables of a file of such lines, and play nothing.
// npx rolldown packages/ai/scripts/decisions.ts --format esm --platform node -o node_modules/.scratch/decisions.mjs && node node_modules/.scratch/decisions.mjs nations=graniteborn,ashwright pair=knight:knight seeds=1-6 [secs=900]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { GREAT_GUN, HILL_ROAD, layoutFor, NATIONS, PAY_ROAD, ROUTE_NAMES, SLOTS_PER_CASTLE, type AiName, type NationName } from "@keepfall/content";
import type { Rapier } from "@keepfall/sim";
import { Match, nationOptions, Team } from "@keepfall/rules";
import { AIM_GROUPS, AiPlayer } from "@keepfall/ai";
await RD.init();
const R = RD as unknown as Rapier;
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.slice(k.length + 1) ?? d;
const nations = arg("nations", "graniteborn,ashwright").split(",") as [NationName, NationName];
const [a, b] = arg("pair", "knight:knight").split(":") as (AiName | "idle")[];
const [s0, s1] = arg("seeds", "1-6").split("-").map(Number), secs = Number(arg("secs", "900"));
const out = arg("out", "");
/** The battles in a file of lines (a line cut short by a stopped run is passed over). */
const read = (file: string): any[] => (existsSync(file) ? readFileSync(file, "utf8").split("\n").flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } }) : []);
const key = (x: { nations: string[]; pair: string; seed: number; limit?: number }) => `${x.nations.join()} ${x.pair} ${x.seed} ${x.limit ?? 900}`;
const done = new Set(out ? read(out).map(key) : []);

/** The tables: who wins and how long, what each side did (per side a battle), and how the side that did more of a thing fared. */
function tables(all: any[]) {
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const groups = new Map<string, any[]>();
  for (const x of all) { const k = `${x.nations.join(" (far) v ")} (near) ${x.pair}`; groups.set(k, [...(groups.get(k) ?? []), x]); }
  for (const [k, xs] of [...groups, ["ALL", all] as [string, any[]]]) {
    const wins: Tally = {}, t = xs.map((x) => x.secs).sort((p, q) => p - q);
    for (const x of xs) add(wins, `${x.winner < 0 ? "nobody" : `${x.nations[x.winner]} ${x.winner ? "near" : "far"}`} by ${x.reason}`);
    console.log(`${k}: n=${xs.length}; ${JSON.stringify(wins)}; length shortest ${clock(t[0])}, middle ${clock((t[(t.length - 1) >> 1] + t[t.length >> 1]) >> 1)}, longest ${clock(t[t.length - 1])}`);
  }
  console.log("\nBattles (floors: far-near at the end; leads are [far, near])");
  for (const x of all) console.log(`${x.nations.join(" v ")} seed ${x.seed}: winner ${x.winner < 0 ? "none" : x.nations[x.winner]} by ${x.reason} at ${clock(x.secs)}; floors ${x.floorsNow.join("-")}; down ${x.down.join("-")}; floor lead ${x.floorLead}; masonry lead ${x.masonLead}; comeback floor ${x.comebackFloor} masonry ${x.comebackMason}; turns floor ${x.floorTurns} masonry ${x.masonTurns}; sure floor ${x.sureFloor}s masonry ${x.sureMason}s; hill held ${x.hill?.held} takes ${x.hill?.takes} great gun ${x.hill?.greatShots}\n  floors every 30 s: ${x.floors.join(" ")}`);
  // Every count a side has, by name.
  const flat = (s: any) => {
    const f: Tally = {};
    for (const [k, v] of Object.entries(s)) {
      if (typeof v === "number") f[k] = v;
      else for (const [q, n] of Object.entries(v as Tally)) f[`${k}.${q}`] = n;
    }
    // Time a gun was out, as a share of the time it was there.
    for (const q of Object.keys(s.guns)) f[`gunOutShare.${q}`] = Math.round((100 * (s.gunOut[q] ?? 0)) / s.guns[q]);
    return f;
  };
  const sides = all.map((x) => ({ x, f: x.sides.map(flat) }));
  const names = [...new Set(sides.flatMap((s) => s.f.flatMap((f: Tally) => Object.keys(f))))].filter((k) => !k.startsWith("guns.")).sort();
  console.log("\n| what | mean a side | sides that did it | mean by the winners | by the losers | battles where one side did more | of those, it won |\n|---|---|---|---|---|---|---|");
  for (const k of names) {
    let sum = 0, did = 0, n = 0, won = 0, w = 0, l = 0, decided = 0;
    for (const { x, f } of sides) {
      const v = [f[0][k] ?? 0, f[1][k] ?? 0];
      sum += v[0] + v[1];
      did += v.filter((q) => q > 0).length;
      if (x.winner < 0) continue;
      decided++;
      w += v[x.winner];
      l += v[1 - x.winner];
      if (v[0] !== v[1]) { n++; if (v[x.winner] > v[1 - x.winner]) won++; }
    }
    const r = (q: number) => Math.round(q * 10) / 10;
    console.log(`| ${k} | ${r(sum / (2 * sides.length))} | ${did}/${2 * sides.length} | ${r(w / (decided || 1))} | ${r(l / (decided || 1))} | ${n} | ${won} |`);
  }
}
const layout = layoutFor([NATIONS[nations[0]].fort, NATIONS[nations[1]].fort]);
type Tally = Record<string, number>;
const add = (t: Tally, k: string, n = 1) => { t[k] = (t[k] ?? 0) + n; };

if (arg("tables", "")) tables(read(arg("tables", "")));
else for (let seed = s0; seed <= (s1 ?? s0); seed++) {
  if (done.has(key({ nations, pair: `${a}:${b}`, seed, limit: secs }))) { process.stderr.write(`${nations.join(" v ")} seed ${seed}: already in ${out}\n`); continue; }
  const t0 = Date.now();
  const m = new Match(R, layout, nationOptions(seed, nations));
  const ais = ([[Team.Enemy, a], [Team.Player, b]] as const).flatMap(([team, who]) => (who === "idle" ? [] : [new AiPlayer(m, team, who, seed + team)]));
  const side = [0, 1].map(() => ({
    byAim: {} as Tally, byGun: {} as Tally, gunAim: {} as Tally, companies: {} as Tally, orders: {} as Tally, inputs: {} as Tally,
    rode: {} as Tally, bought: {} as Tally, spent: {} as Tally, gunOut: {} as Tally, guns: {} as Tally, through: 0, pelted: 0,
  }));

  // Every input that does something: what it was, and what gold it cost there and then.
  const raw = m as unknown as { apply: (team: Team, input: any, tick: number) => void };
  const apply = raw.apply.bind(m);
  raw.apply = (team, input, tick) => {
    const s = side[team], gold = m.spent[team], shots = m.shots[team], made = m.applied.length;
    apply(team, input, tick);
    add(s.inputs, input.kind);
    if (input.kind === "order") add(s.orders, ["advance", "hold", "push"][input.order] ?? String(input.order));
    if (input.kind === "man" && input.emplacement >= 0) add(s.rode, m.emplacements[input.emplacement].weapon);
    if (m.shots[team] > shots) add(s.byGun, m.emplacements[input.emplacement].weapon);
    if (m.applied.length > made) add(s.bought, m.applied[m.applied.length - 1][2].replace(/ \d+$/, ""));
    const cost = m.spent[team] - gold;
    if (cost > 0) add(s.spent, input.kind === "build" || input.kind === "buy" || input.kind === "upgrade" || input.kind === "hire" ? `${input.kind} ${input.building ?? input.weapon ?? input.upgrade ?? input.what}` : input.kind, cost);
  };
  // What is paid for without an input: the masons' repairs, a gun put back, a bridge relaid.
  for (const [label, policy] of [["repairs", m.world.works!.policy], ["gun put back", m.world.mounts.policy], ["bridge gang", m.world.gangs!.policy]] as const) {
    const p = policy as unknown as { pay: (team: number, cost: number) => boolean };
    const pay = p.pay;
    p.pay = (team, cost) => { const ok = pay(team, cost); if (ok) add(side[team].spent, label, cost); return ok; };
  }
  // Every company that sets out, by its road (barracks' waves and hired companies).
  const army = m.army as unknown as { spawnMix: (...x: any[]) => unknown };
  const spawnMix = army.spawnMix.bind(m.army);
  army.spawnMix = (...x: any[]) => { add(side[x[0] as number].companies, ROUTE_NAMES[x[1] as number]); return spawnMix(...x); };

  const down0: number[] = [0, 0], floors: string[] = [], diffs: number[] = [], mason: number[] = [], great = [0, 0], was = [0, 0];
  let holder = -1, changes = 0;
  for (let i = 0; i < secs * 60 && !m.result; i++) {
    for (const ai of ais) {
      const before = ai.gunner.byAim.slice();
      ai.step();
      for (let k = 0; k < before.length; k++) if (ai.gunner.byAim[k] > before[k]) add(side[ai.team].gunAim, `${m.emplacements[ai.gunner.riding].weapon}:${AIM_GROUPS[k]}`);
    }
    m.step();
    for (const t of m.world.giants?.list ?? []) {
      const q = t as unknown as { wasThrough?: boolean };
      if (!q.wasThrough && (t.phase === 2 || t.phase === 3)) { q.wasThrough = true; side[t.team].through++; }
    }
    const H = m.world.hills;
    if (H) {
      if (H.holder !== holder) { if (H.holder >= 0) changes++; holder = H.holder; }
      for (const c of [0, 1]) {
        const r = m.world.reload[H.guns[c]];
        if (r > was[c] && r > GREAT_GUN.turn) great[c]++;
        was[c] = r;
      }
    }
    if (i === 120) { down0[0] = m.masonryDown(0); down0[1] = m.masonryDown(1); }
    if (i % 60 === 0 && i >= 120) {
      diffs.push(m.floorsUnder(0) - m.floorsUnder(1));
      // (Positive: the far side is ahead, having less of its own down.)
      mason.push((m.masonryDown(1) - down0[1]) - (m.masonryDown(0) - down0[0]));
      for (const e of m.emplacements) {
        if (e.empty || e.weapon === "giant") continue;
        const s = side[e.id < SLOTS_PER_CASTLE ? 1 : 0], key = `${e.weapon} ${e.id % SLOTS_PER_CASTLE}`;
        add(s.guns, key);
        if (!m.world.mounts.up(e.id)) add(s.gunOut, key);
      }
    }
    if (i % 1800 === 0) floors.push(`${m.floorsUnder(0)}-${m.floorsUnder(1)}`);
    if (i % (60 * 60) === 0) process.stderr.write(`${nations.join(" v ")} seed ${seed}: minute ${i / 3600}\n`);
  }

  const r = m.result, winner = r ? r.winner : -1, end = Math.round((r ? r.tick : secs * 60) / 60);
  // (The sample on the very last tick, so a keep that has just fallen is in the leads.)
  diffs.push(m.floorsUnder(0) - m.floorsUnder(1));
  mason.push((m.masonryDown(1) - down0[1]) - (m.masonryDown(0) - down0[0]));
  const lead = (xs: number[]) => [Math.max(0, ...xs), Math.max(0, ...xs.map((x) => -x))];
  const turns = (xs: number[]) => { let n = 0, last = 0; for (const x of xs) { const s = Math.sign(x); if (s && last && s !== last) n++; if (s) last = s; } return n; };
  // Seconds from the last sample at which the loser was level or ahead to the end (before the final sample, which the end itself decides).
  const sure = (xs: number[]) => {
    if (winner < 0) return null;
    const sign = winner === 0 ? 1 : -1;
    for (let k = xs.length - 2; k >= 0; k--) if (xs[k] * sign <= 0) return end - (k + 2);
    return end;
  };
  const behind = (xs: number[], by: number) => winner >= 0 && xs.some((x) => x * (winner === 0 ? 1 : -1) <= -by);
  const W = m.world.wagons, G = m.world.giants, H = m.world.hills;
  for (const ai of ais) for (let k = 0; k < AIM_GROUPS.length; k++) if (ai.gunner.byAim[k]) side[ai.team].byAim[AIM_GROUPS[k]] = ai.gunner.byAim[k];
  const line = JSON.stringify({
    nations, pair: `${a}:${b}`, seed, limit: secs, winner, reason: r?.reason ?? "stopped", secs: end, floors,
    floorsNow: [m.floorsUnder(0), m.floorsUnder(1)], down: [m.masonryDown(0) - down0[0], m.masonryDown(1) - down0[1]],
    floorLead: lead(diffs), masonLead: lead(mason), comebackFloor: behind(diffs, 1), comebackMason: behind(mason, 1), comebackMason20: behind(mason, 20),
    floorTurns: turns(diffs), masonTurns: turns(mason), sureFloor: sure(diffs), sureMason: sure(mason),
    roads: { hill: HILL_ROAD, pay: PAY_ROAD },
    hill: H ? { held: H.held.map((t) => Math.round(t / 60)), takes: [...H.takes], changes, greatShots: great } : null,
    sides: side.map((s, t) => ({
      ...s, shotsByHand: m.shots[t], autoShots: m.autoShots[t], waves: m.waves[t], earned: Math.round(m.earned[t]), spentAll: Math.round(m.spent[t]), goldLeft: Math.round(m.gold[t]),
      hired: m.hired[t], giantsSent: G?.sent[t] ?? 0, giantsFallen: G?.fallen[t] ?? 0,
      pelted: (G?.list ?? []).filter((q) => q.team === t).reduce((n, q) => n + q.pelted, 0),
      wagonsHome: W?.count.home[t] ?? 0, wagonsRobbed: W?.count.robbed[t] ?? 0, wagonsLost: W?.count.lost[t] ?? 0,
      stormsBegun: m.stormsBegun[t], stormsBeatenOff: m.stormsHeld[t],
    })),
    wall: Math.round((Date.now() - t0) / 1000),
  });
  console.log(line);
  if (out) appendFileSync(out, `${line}\n`);
  m.free();
}
