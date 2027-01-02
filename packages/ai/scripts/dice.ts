// Audit E (docs/audit.md): the dice. Scatter in metres, crew skill, streaks without a success, clashes of foot, the wind's turns, the AI's aim.
// npx rolldown packages/ai/scripts/dice.ts --format esm --platform node -o node_modules/.scratch/dice.mjs && node node_modules/.scratch/dice.mjs label=before
import RD from "@dimforge/rapier3d-deterministic-compat";
import { writeFileSync, mkdirSync } from "node:fs";
import { AI_LEVELS, BARREL, buildLayout, FIRE, GAME_LAYOUT, HILL_MEN, HOUSEHOLD, isEngine, layoutFor, MUSKET, NATIONS, Unit, UNITS, UNMANNED, WEAPONS, weaponOf, type Emplacement, type WeaponKind } from "@keepfall/content";
import { hashString, Rng, dsqrt, dcos, dsin } from "@keepfall/core";
import { aimDir, chargeOver, flightCoef, flightDv, G, muzzle, Order, solveAim, throwRange, Wind, type Rapier } from "@keepfall/sim";
import { Match, nationPlaces } from "@keepfall/rules";
await RD.init();
const R = RD as unknown as Rapier;
const label = process.argv.find((a) => a.startsWith("label="))?.slice(6) ?? "run";
const out: Record<string, unknown> = {};
const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))];

// --- scatter: the draws of SandboxSim.apply, flown with the game's drag in still air.
const places = nationPlaces(["graniteborn", "ashwright"]).concat(nationPlaces(["ashwright", "graniteborn"]));
const fly = (e: Emplacement, yaw: number, pitch: number, speed: number, dist: number, lob: boolean) => {
  const w = weaponOf(e), c = flightCoef(w.projectile), [x0, y0, z0] = muzzle(e, yaw, pitch), d = aimDir(yaw, pitch);
  const p = [x0, y0, z0], v: [number, number, number] = [d[0] * speed, d[1] * speed, d[2] * speed], dv: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 1500; i++) {
    const q = [p[0], p[1], p[2]];
    flightDv(v, null, 0, 0, c, dv);
    v[0] += dv[0]; v[1] += dv[1] - (G * c.gravity) / 60; v[2] += dv[2];
    p[0] += v[0] / 60; p[1] += v[1] / 60; p[2] += v[2] / 60;
    const far = lob ? p[1] <= 0 && v[1] < 0 : Math.hypot(p[0] - e.x, p[2] - e.z) >= dist;
    if (far) {
      const f = lob ? q[1] / (q[1] - p[1]) : (dist - Math.hypot(q[0] - e.x, q[2] - e.z)) / (Math.hypot(p[0] - e.x, p[2] - e.z) - Math.hypot(q[0] - e.x, q[2] - e.z));
      return [q[0] + (p[0] - q[0]) * f, q[1] + (p[1] - q[1]) * f, q[2] + (p[2] - q[2]) * f];
    }
  }
  return null;
};
const scatter: Record<string, object> = {};
for (const kind of ["longGun", "mortar", "chainShot", "swivel", "trebuchet", "catapult", "bombard"] as WeaponKind[]) {
  const base = places.find((e) => e.weapon === kind) ?? places[0];
  const e = { ...base, weapon: kind, barrel: BARREL[kind], upgrade: undefined, empty: false } as Emplacement;
  const w = WEAPONS[kind];
  for (const want of [130, 60]) {
    const rng = new Rng(7), miss: number[] = [], green: number[] = [], best: number[] = [];
    const levels = HOUSEHOLD.skill.scatter as readonly number[];
    let shot: ((sk: number, u: number, turn: number, k: number) => number) | null = null;
    if (isEngine(kind)) {
      const under = 0, c = chargeOver(e, want, under), base0 = throwRange(e, c, under).far;
      if (Math.abs(base0 - want) < 1) shot = (sk, u, turn, k) => {
        const a = w.scatter.angle * sk * u, far = throwRange(e, c * (1 + w.scatter.speed * sk * k), under).far;
        return Math.hypot(far * dsin(a * dcos(turn)), far * dcos(a * dcos(turn)) - want);
      };
    } else {
      const lob = w.minSpeed < w.speed;
      const tz = e.z + dcos(e.baseYaw) * want, tx = e.x + dsin(e.baseYaw) * want;
      const s = solveAim(e, tx, lob ? 0 : 6, tz);
      if (s) {
        const speed = w.minSpeed + (w.speed - w.minSpeed) * s.charge, mid = fly(e, s.yaw, s.pitch, speed, want, lob)!;
        shot = (sk, u, turn, k) => {
          const r = w.scatter.angle * sk * u;
          const p = fly(e, s.yaw + r * dcos(turn), s.pitch + r * dsin(turn), speed * (1 + w.scatter.speed * sk * k), want, lob);
          return p ? Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]) : NaN;
        };
      }
    }
    if (!shot) { if (want === 130) scatter[kind] = { at130: "out of reach (still air)" }; continue; }
    for (let i = 0; i < 4000; i++) {
      const u = dsqrt(rng.next()), turn = rng.range(0, 6.283185307179586), k = rng.next() * 2 - 1;
      miss.push(shot(1, u, turn, k)); green.push(shot(levels[0], u, turn, k)); best.push(shot(levels[levels.length - 1], u, turn, k));
    }
    scatter[kind] = { ...(scatter[kind] ?? {}), distance: want, kind: isEngine(kind) || w.minSpeed < w.speed ? "on the ground" : "on a plane across the line", p50: r2(pct(miss, 0.5)), p90: r2(pct(miss, 0.9)), p90green: r2(pct(green, 0.9)), p90best: r2(pct(best, 0.9)), angle: w.scatter.angle, speed: w.scatter.speed };
    break;
  }
}
out.scatter = scatter;
out.crew = { scatter: HOUSEHOLD.skill.scatter, reload: HOUSEHOLD.skill.reload };

// --- the longest run without a success in 1,000 tries, 200 seeds of the game's Rng.
const streak = (p: number) => {
  const worst: number[] = [];
  for (let seed = 1; seed <= 200; seed++) {
    const rng = new Rng((hashString("streak") ^ seed) >>> 0);
    let run = 0, most = 0;
    for (let i = 0; i < 1000; i++) {
      if (rng.next() < p) run = 0;
      else if (++run > most) most = run;
    }
    worst.push(most);
  }
  return { p: r2(p), median: pct(worst, 0.5), worst: Math.max(...worst) };
};
const odds: Record<string, number> = {};
for (const [k, u] of Object.entries(UNITS)) if (u.hit > 0) odds[`blow: ${u.name ?? k}`] = u.hit;
odds["blow: pikeman against the hill's holders"] = UNITS.pikeman.hit * HILL_MEN.uphill;
odds["musket at 6 m or less"] = MUSKET.hitNear;
odds[`musket at ${MUSKET.range} m`] = MUSKET.hitFar;
odds["timber catches from a shell burst (per piece)"] = FIRE.burstChance / 100;
odds["timber catches from a keg or magazine (per piece)"] = FIRE.kegChance / 100;
for (const L of ["squire", "knight", "warlord"] as const) {
  const l = AI_LEVELS[L] as unknown as Record<string, number>;
  for (const k of ["counter", "arson", "fire", "smoke", "cut", "wagons", "hill", "focus", "raidShare"]) if (l[k] > 0 && l[k] < 1) odds[`AI ${L} chooses: ${k}`] = l[k];
}
out.streaks = Object.fromEntries(Object.entries(odds).map(([k, p]) => [k, streak(p)]));

// --- clashes: pikemen on open ground on one bank, nothing else acting; each seed run with the sides swapped.
const layout = buildLayout(1, GAME_LAYOUT);
const clash = (a: number, b: number, seed: number, swap: boolean) => {
  const m = new Match(R, layout, { seed, plan: false, rotate: false, barracks: false, garrison: false, gunnery: false, masons: false, gold: false, pay: false });
  const big = (swap ? 1 : 0) as 0 | 1, small = (1 - big) as 0 | 1;
  const at = [{ x: 0, z: -38 }, { x: 0, z: -58 }];
  m.army.spawnMix(big, 1, Array.from({ length: a }, () => Unit.Pikeman), 0, at[big]);
  m.army.spawnMix(small, 1, Array.from({ length: b }, () => Unit.Pikeman), 0, at[small]);
  for (const t of [0, 1] as const) m.army.setOrder(t, Order.Advance);
  let s: [number, number] = [a, b], t = 0;
  for (; t < 90 * 60; t++) {
    m.step();
    if (t % 30 === 0) {
      const c = m.armyCounts().standing;
      s = [c[big], c[small]];
      if (!s[0] || !s[1]) break;
    }
  }
  m.free();
  return { s, t };
};
const clashes: Record<string, object> = {};
for (const [a, b] of [[8, 8], [12, 8]]) {
  let first = 0, second = 0, draw = 0;
  const left: number[] = [], secs: number[] = [], seq: number[] = [];
  for (let seed = 1; seed <= 10; seed++) for (const swap of [false, true]) {
    const { s, t } = clash(a, b, seed, swap);
    const w = s[0] > s[1] ? 1 : s[1] > s[0] ? 2 : 0;
    w === 1 ? first++ : w === 2 ? second++ : draw++;
    seq.push(w);
    left.push(Math.max(...s));
    secs.push(Math.round(t / 60));
  }
  clashes[`${a} v ${b}`] = { runs: 20, [a === b ? "company spawned first wins" : `${a} win`]: first, [a === b ? "company spawned second wins" : `${b} win`]: second, level: draw, winnerLeftMedian: pct(left, 0.5), winnerLeftMin: Math.min(...left), secondsMedian: pct(secs, 0.5), secondsMax: Math.max(...secs) };
  console.log(`${a} v ${b}`, JSON.stringify(clashes[`${a} v ${b}`]));
}
out.clashes = clashes;

// --- wind: 1,000 turns of each of 20 seeds.
{
  const speeds: number[] = [], gaps: number[] = [], run: number[] = [];
  for (let seed = 1; seed <= 20; seed++) {
    const w = new Wind(new Rng(seed).fork("wind"));
    let turns = 0, last = 0, calm = 0, most = 0, px = NaN;
    for (let t = 1; turns < 1000; t++) {
      if (w.nextChangeIn(t) > 0) continue;
      w.step(t);
      const next = t + w.nextChangeIn(t);
      gaps.push((next - t) / 60);
      for (let u = t; u < t + 8 * 60; u += 60) w.step(u);
      const v = Math.hypot(w.x, w.z);
      speeds.push(v);
      if (v < 4) most = Math.max(most, ++calm); else calm = 0;
      turns++;
      last = t;
      t = next - 1;
    }
    run.push(most);
  }
  out.wind = { secondsBetweenTurns: [r2(Math.min(...gaps)), r2(pct(gaps, 0.5)), r2(Math.max(...gaps))], speedP10P50P90: [r2(pct(speeds, 0.1)), r2(pct(speeds, 0.5)), r2(pct(speeds, 0.9))], longestRunUnder4ms: { median: pct(run, 0.5), worst: Math.max(...run) } };
  const e = places.find((x) => x.weapon === "longGun")!, s = solveAim(e, e.x, 6, e.z + dcos(e.baseYaw) * 130)!;
  const air = { x: 11, z: 0 }, c = flightCoef(WEAPONS.longGun.projectile);
  const end = (wx: number) => {
    const d = aimDir(s.yaw, s.pitch), p = muzzle(e, s.yaw, s.pitch), v: [number, number, number] = [d[0] * WEAPONS.longGun.speed, d[1] * WEAPONS.longGun.speed, d[2] * WEAPONS.longGun.speed], dv: [number, number, number] = [0, 0, 0];
    while (Math.abs(p[2] - e.z) < 130) { flightDv(v, null, wx, 0, c, dv); v[0] += dv[0]; v[1] += dv[1] - (G * c.gravity) / 60; v[2] += dv[2]; p[0] += v[0] / 60; p[1] += v[1] / 60; p[2] += v[2] / 60; }
    return p[0];
  };
  (out.wind as Record<string, unknown>).longGunDriftM130At11ms = r2(Math.abs(end(air.x) - end(0)));
}

// --- the AI's and the unmanned crews' first aim, metres at 130 m (90th percentile, from the formulas in gunner.ts and match.ts).
const ai: Record<string, object> = {};
for (const L of ["squire", "knight", "warlord"] as const) {
  const l = AI_LEVELS[L] as unknown as Record<string, number>, rng = new Rng(5), flat: number[] = [];
  for (let i = 0; i < 20000; i++) flat.push(Math.hypot((rng.range(-1, 1) * l.firstErr + rng.range(-1, 1) * l.noise) * 130, (rng.range(-1, 1) * l.firstErr * 0.5 + rng.range(-1, 1) * l.noise * 0.5) * 130));
  ai[L] = { longGunFirstP90: r2(pct(flat, 0.9)), mortarFirstP90: r2((l.firstErrM + l.firstErrPerM * 130) * Math.sqrt(0.9)), noiseM: l.noiseM, learn: l.learn };
}
ai.unmanned = Object.fromEntries(Object.entries(UNMANNED).filter(([, u]) => u).map(([k, u]) => [k, { errAt130P90: r2((u!.errBase + u!.errPerM * 130) * Math.sqrt(0.9)), reachM: u!.maxRange }]));
out.aim = ai;

mkdirSync("tools/audit/results", { recursive: true });
writeFileSync(`tools/audit/results/dice-${label}.json`, JSON.stringify(out, null, 1));
for (const [k, v] of Object.entries(out)) console.log(k, JSON.stringify(v));
