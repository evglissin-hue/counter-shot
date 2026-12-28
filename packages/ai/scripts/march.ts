// The march's sieges played by stand-ins, to see that each can be won, how
// long it takes and which honours come within reach.
//   who=idle    no inputs at all (what happens to someone who only watches)
//   who=hand    a hand that aims at what the siege asks for and corrects by where its last shot fell: err= radians of error a shot, wait= seconds of thought between shots
//   who=knight  the AI's own Knight in your place (the later sieges)
// npx rolldown packages/ai/scripts/march.ts --format esm --platform node -o node_modules/.scratch/march.mjs && node node_modules/.scratch/march.mjs [siege=toll] [who=hand] [seeds=1-3] [err=0.005] [wait=1.5] [secs=900] [log=1]
import RD from "@dimforge/rapier3d-deterministic-compat";
import { dailyId, ENGINE_SLOT, EVERY_SIEGE, GIANT_SLOT, HILL_SLOT, isEngine, GALLERY, layoutFor, Load, marchSiege, plotCentre, SLOTS_PER_CASTLE, structureList, tinder, type MarchSiege, type Round } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { CartState, giantAsk, GiantMode, MinionState, Order, solveAim, Spin, throwAt, type Rapier } from "@keepfall/sim";
import { Match, siegeOptions, Team } from "@keepfall/rules";
import { AiPlayer, crowdNear } from "@keepfall/ai";

await RD.init();
const R = RD as unknown as Rapier;
const arg = (k: string, d: string) => process.argv.find((a) => a.startsWith(k + "="))?.split("=")[1] ?? d;
/** The castles of the siege being played. */
let layout = layoutFor();
let list = structureList(layout);
const clock = (tick: number) => `${Math.floor(tick / 3600)}:${String(Math.floor(tick / 60) % 60).padStart(2, "0")}`;

/** Someone who can shoot: aims where the siege asks, corrects nothing, thinks between shots. */
function hand(m: Match, s: MarchSiege, rng: Rng, err: number, wait: number) {
  let next = 60 * 4;
  let sent = false;
  /** When it last sent smoke to each stretch of the road. */
  const smokeSent = new Map<number, number>();
  const seedSide = m.seed % 2 ? 1 : -1;
  // What each gun's last shot missed by (the wind, mostly), taken off the next: a gunner's eye.
  const bias = new Map<number, { x: number; z: number; tx: number; ty: number; tz: number }>();
  const watch = () => {
    for (const l of m.world.landings) {
      const b = bias.get(l.emplacement);
      if (!b || l.auto || l.emplacement >= SLOTS_PER_CASTLE || l.y > b.ty + 3 || Math.hypot(l.x - b.tx, l.z - b.tz) > 25) continue;
      b.x += (b.tx - l.x) * 0.75;
      b.z += (b.tz - l.z) * 0.75;
    }
  };
  const fire = (slot: number, x: number, y: number, z: number, round: Round = 0): boolean => {
    const e = m.emplacements[slot];
    if (e.empty || m.world.reload[slot] > 0 || !m.world.mounts.up(slot)) return false;
    const b = bias.get(slot) ?? { x: 0, z: 0, tx: x, ty: y, tz: z };
    bias.set(slot, { ...b, tx: x, ty: y, tz: z });
    const lob = s.rules.guns[1][slot] === "mortar";
    // Into a stiff wind the full correction can be out of reach: as much of it as there is.
    const a = lob ? solveAim(e, x + b.x, y, z + b.z) ?? solveAim(e, x + b.x, y, z + b.z * 0.5) ?? solveAim(e, x + b.x, y, z) : solveAim(e, x, y, z);
    if (!a) return false;
    const g = () => (rng.next() + rng.next() + rng.next() - 1.5) * 1.1;
    m.queue(m.tick, Team.Player, { kind: "man", emplacement: slot });
    m.queue(m.tick, Team.Player, { kind: "fire", emplacement: slot, yaw: a.yaw + g() * err, pitch: a.pitch + g() * err, charge: Math.min(1, Math.max(0, a.charge + g() * err * 3)), fuse: 0, spin: Spin.None, round });
    return true;
  };
  /** Phase 5, an engine: laid for a point in still air (and corrected by where the last one fell), its sling let go near the best moment. */
  const sling = (slot: number, x: number, y: number, z: number): boolean => {
    const e = m.emplacements[slot], E = m.world.engines;
    if (e.empty || !E || m.world.reload[slot] > 0 || !m.world.mounts.up(slot) || E.stones(slot) === 0) return false;
    const b = bias.get(slot) ?? { x: 0, z: 0, tx: x, ty: y, tz: z };
    bias.set(slot, { ...b, tx: x, ty: y, tz: z });
    const a = throwAt(e, E.floor(slot), x + b.x, y, z + b.z) ?? throwAt(e, E.floor(slot), x, y, z);
    if (!a) return false;
    const g = () => (rng.next() + rng.next() + rng.next() - 1.5) * 1.1;
    m.queue(m.tick, Team.Player, { kind: "man", emplacement: slot });
    m.queue(m.tick, Team.Player, { kind: "fire", emplacement: slot, yaw: a.yaw + g() * err * 2, pitch: 0, charge: Math.min(1, Math.max(0, a.charge + g() * err * 4)), fuse: 0, spin: Spin.None });
    if (e.weapon === "trebuchet") m.queue(m.tick + 1, Team.Player, { kind: "loose", emplacement: slot, at: Math.PI / 4 + g() * err * 35 });
    return true;
  };
  const standing = (pick: (st: (typeof layout.stones)[number]) => boolean) => layout.stones.filter((st) => pick(st) && !m.world.castle.dynamic[st.id]);
  return () => {
    const t = m.tick;
    watch();
    if (t < next) return;
    const g = s.rules.goal;
    let shot = false;
    if (g.kind === "towers" && s.ride === GIANT_SLOT) {
      // From a giant's shoulder: as soon as he is near enough, at the nearest tower's face, low.
      const G = m.world.giants!.carrier(1);
      m.queue(t, Team.Player, { kind: "man", emplacement: GIANT_SLOT });
      if (G) {
        const p = G.g.middle, up = [1, 2, 3, 4].map((i) => list[i]).filter((d) => d.stones.filter((id) => !m.world.castle.dynamic[id]).length > d.stones.length * 0.45).sort((q, r) => Math.hypot(q.cx - p.x, q.cz - p.z) - Math.hypot(r.cx - p.x, r.cz - p.z))[0];
        if (up) {
          const far = Math.hypot(up.cx - p.x, up.cz - p.z) - 1.5, gauss = () => (rng.next() + rng.next() + rng.next() - 1.5) * 1.1;
          if (far < 60 && far > 14) {
            m.queue(t, Team.Player, { kind: "loose", emplacement: GIANT_SLOT, at: Math.atan2(up.cx - p.x, up.cz - p.z) });
            if (m.world.reload[GIANT_SLOT] === 0) {
              m.queue(t, Team.Player, { kind: "fire", emplacement: GIANT_SLOT, yaw: Math.atan2(up.cx - p.x, up.cz - p.z) + gauss() * err * 2, pitch: 0, charge: Math.min(1, Math.max(0, giantAsk(far) + gauss() * err * 6)), fuse: 0, spin: Spin.None });
              shot = true;
            }
          }
        }
      }
    } else if (g.kind === "towers") {
      const ruined = s.rules.ruins.flatMap((r) => ("tower" in r ? [r.tower as number] : []));
      const up = [1, 2, 3, 4].filter((i) => !ruined.includes(i)).map((i) => list[i]).filter((d) => d.stones.filter((id) => !m.world.castle.dynamic[id]).length > d.stones.length * 0.45);
      const front = up.find((d) => d.index <= 2), back = up.find((d) => d.index > 2);
      const tower = front ?? back;
      if (s.rules.guns[1][ENGINE_SLOT]) shot = !!tower && sling(ENGINE_SLOT, tower.cx, 5.5, tower.cz - 2.5);
      // And the guns beside it, at the foot of the one nearest them.
      if (!shot && front && s.rules.guns[1][ENGINE_SLOT]) for (const slot of [0, 4, 5]) if (s.rules.guns[1][slot] === "longGun" && fire(slot, front.cx, 2, front.cz - 3.4)) {
        shot = true;
        break;
      }
      else if (front && !s.rules.guns[1][ENGINE_SLOT]) shot = fire(0, front.cx, 2, front.cz - 3.4);
      // The back towers: over the wall at what shows of them, or a shell at their foot.
      if (!shot && back && !s.rules.guns[1][ENGINE_SLOT]) shot = (m.shots[1] % 3 !== 2 && fire(0, back.cx, 8.6, back.cz - 3.2)) || fire(1, back.cx, 1.5, back.cz - 4.2);
    } else if (g.kind === "magazine") {
      const p = plotCentre(0, s.rules.buildings[0].find((b) => b.kind === "magazine")!.plot);
      shot = fire(1, p.x, 1.5, p.z);
    } else if (g.kind === "keep" && s.loaded === 1) {
      // A keep of timber: hot shot into the face of it, here and there, while little of it burns.
      const K = list[0], F = m.world.fire!;
      const hot = K.stones.reduce((n, id) => n + (F.burning(id) > 0 && !m.world.castle.dynamic[id] ? 1 : 0), 0);
      if (hot < 6) shot = fire(0, K.cx + (rng.next() - 0.5) * 7, 6.5 + rng.next() * 9, K.cz - 4.4, 1);
    } else if (g.kind === "keep") {
      if (s.rules.guns[1][ENGINE_SLOT]) {
        // His engine first, while it stands and has hit nothing yet; then down through his keep's floors.
        const his = m.emplacements[SLOTS_PER_CASTLE + ENGINE_SLOT], up = layout.stones.filter((st) => st.castle === 0 && st.part === "storey" && !m.world.castle.dynamic[st.id]);
        const top = up.reduce((y, st) => Math.max(y, st.y), 4);
        shot = !his.empty && m.world.mounts.up(his.id) && !m.siege!.silenced[ENGINE_SLOT] ? sling(ENGINE_SLOT, his.x, m.world.engines!.floor(his.id) + 1.5, his.z) : sling(ENGINE_SLOT, list[0].cx, top + 0.6, list[0].cz);
      } else if (s.rules.guns[1][0] === null) {
        // Mortars only: down through its floors.
        const K = list[0], top = layout.stones.filter((st) => st.castle === 0 && st.part === "storey" && !m.world.castle.dynamic[st.id]).reduce((y, st) => Math.max(y, st.y), 4);
        shot = fire(1, K.cx, top, K.cz) || fire(7, K.cx, top, K.cz);
      } else {
        // The keep's foot, all on one side.
        const K = list[0], side = seedSide;
        const foot = K.stones.map((id) => layout.stones[id]).filter((st) => !m.world.castle.dynamic[st.id] && st.z < K.cz - 3 && st.x * side > -1 && st.y > 0.6 && st.y < 5);
        const pick = foot.sort((p, q) => p.y - q.y || p.x * side - q.x * side)[0];
        for (const slot of [0, 4, 5]) if (pick && fire(slot, pick.x, Math.max(1.4, pick.y), pick.z - 0.6)) {
          shot = true;
          break;
        }
      }
    } else if (g.kind === "guns") {
      for (const slot of [0, 2, 3, 1, 4]) {
        const t0 = m.emplacements.find((e) => e.id >= SLOTS_PER_CASTLE && !e.empty && m.world.mounts.up(e.id) && !m.siege!.silenced[e.id - SLOTS_PER_CASTLE] && (slot === 1 || e.y > 5));
        if (!t0) continue;
        if (fire(slot, t0.x, t0.y - 0.2, t0.z)) {
          shot = true;
          break;
        }
      }
    } else if (g.kind === "storm" && s.loaded === 2) {
      // Smoke over the stretch of road their guns look down on, a little up the wind of it, renewed while a company is on it or
      // about to be: first where they come under fire, then the rest of the way to the gate.
      const w = m.world.wind, S = m.world.smoke!;
      const men = m.world.minions.list.filter((n) => n.team === 1 && n.wave >= 0 && n.state === MinionState.Upright);
      for (const [z, from, to] of [[-51, -68, -44], [-36, -52, -30]] as const) {
        if (men.filter((n) => n.z > from && n.z < to).length < 5) continue;
        // Is it thick there still, and will it be in five seconds?
        const lying = S.pots.some((p) => Math.abs(p.z - z) < 7 && p.left > 6 * 11);
        if (lying || (smokeSent.get(z) ?? -1e9) > t - 60 * 9) continue;
        if (fire(1, -w.x * 1.6, 0.4, z - w.z * 1.6, 2)) {
          smokeSent.set(z, t);
          shot = true;
          break;
        }
      }
    } else if (g.kind === "storm") {
      const gate = standing((st) => st.castle === 0 && st.part === "gate");
      if (gate.length === 2) shot = fire(0, gate[0].x * 0.5, 1.6, gate[0].z);
      else {
        if (!sent) {
          sent = true;
          m.queue(t, Team.Player, { kind: "order", order: Order.Push });
        }
        const gun = m.emplacements.find((e) => e.id >= SLOTS_PER_CASTLE && !e.empty && m.world.mounts.up(e.id));
        shot = gun ? fire(0, gun.x, gun.y - 0.2, gun.z) || fire(2, gun.x, gun.y, gun.z) : false;
      }
    } else if (g.kind === "burn") {
      const lob = s.rules.guns[1][1] === "mortar";
      const F = m.world.fire!;
      if (s.rules.galleries?.[0]) {
        // The upwind end of what still hangs there and does not burn; then his gate; then a wait for it all to catch.
        const wx = m.world.wind.x;
        const bays = layout.galleries.filter((b) => b.castle === 0).filter((b) => {
          let n = 0;
          for (let id = b.first; id < b.first + b.count; id++) if (!m.world.castle.dynamic[id] && !F.burning(id)) n++;
          return n > b.count * 0.6;
        });
        bays.sort((p, q) => (wx > 0 ? p.bay - q.bay : q.bay - p.bay));
        const b = bays[0], gate = standing((st) => st.castle === 0 && st.part === "gate" && !F.burning(st.id))[0];
        if (b && F.alight[0] < 14) shot = fire(0, (b.bay - GALLERY.bays / 2 + 0.5) * GALLERY.width, 7.7, -17.9, 1);
        else if (gate) shot = fire(0, gate.x, 2.4, gate.z, 1);
      } else if (lob) {
        // The house with the most timber in it that does not burn yet.
        const houses = s.rules.buildings[0].map((b) => ({ b, n: standing((st) => st.castle === 0 && st.plot === b.plot && tinder(st) !== null && !F.burning(st.id)).length })).filter((h) => h.n > 6);
        houses.sort((p, q) => q.n - p.n || p.b.plot - q.b.plot);
        const h = houses[0];
        if (h) {
          const p = plotCentre(0, h.b.plot);
          shot = fire(1, p.x, h.b.kind === "spotter" ? 8 : 3.4, p.z, 1);
        }
      }
    } else if (g.kind === "wagons") {
      // The nearest wagon still on the road, where it will be when the ball gets there.
      const W = m.world.wagons!, T = m.world.terrain, at: [number, number] = [0, 0];
      const c = W.list.find((c) => c.castle === 0 && c.load !== Load.None && c.state <= CartState.Turn && Math.abs(c.x) < 80);
      const flight = c && solveAim(m.emplacements[0], c.x, T.heightAt(c.x, c.z) + 0.9, c.z)?.time;
      if (c && flight) {
        W.ahead(c, flight * 60, at);
        shot = fire(0, at[0], T.heightAt(at[0], at[1]) + 0.9, at[1]);
      }
    } else if (g.kind === "giants") {
      // The one nearest the wall, at the shins, where he will be; not one who has got in under the guns.
      const G = m.world.giants!.list.filter((q) => q.team === 0 && q.g.mode < GiantMode.Dead).sort((p, q) => p.g.middle.z - q.g.middle.z)[0];
      if (G) {
        const p = G.g.middle, v = G.g.way, lead = Math.hypot(p.x - 10, p.z + 150) / 95, y = m.world.terrain.heightAt(p.x, p.z) + 1.4;
        for (const slot of [0, 4]) if (fire(slot, p.x + v.x * lead, y, p.z + v.z * lead)) {
          shot = true;
          break;
        }
      }
    } else if (g.kind === "hill") {
      // The great gun at her nearer front tower whenever it is loaded; the wall's at whoever comes up the hill in the thickest bunch, led a little.
      if (m.world.hills!.ready(HILL_SLOT)) shot = fire(HILL_SLOT, -15, 8, -15);
      const e = m.emplacements[0], H = m.world.hills!, foe = m.world.minions.list.filter((n) => n.team === 0 && n.state === MinionState.Upright && n.wave >= 0 && Math.hypot(n.x - H.x, n.z - H.z) < 32);
      let best: (typeof foe)[number] | null = null, thick = 0;
      for (const n of foe) {
        const t = foe.filter((q) => Math.hypot(q.x - n.x, q.z - n.z) < 3.2).length + (60 - Math.hypot(n.x - e.x, n.z - e.z)) / 40;
        if (t > thick) {
          thick = t;
          best = n;
        }
      }
      const lead = best ? Math.hypot(best.x - e.x, best.z - e.z) / 80 : 0;
      if (best) for (const slot of [2, 0]) if (shot || fire(slot, best.x + best.vx * lead, best.y + 0.8, best.z + best.vz * lead)) {
        shot = true;
        break;
      }
    } else if (g.kind === "kills") {
      // Down the road at the head of a column: the ball lands short of it and skips in.
      let best: { x: number; z: number; vx: number; vz: number } | null = null;
      for (const n of m.world.minions.list) if (n.team === 0 && n.state === MinionState.Upright && n.wave >= 0 && n.z < -24 && (!best || n.z < best.z)) best = n;
      if (best) {
        const z = best.z + best.vz * 1.1, x = best.x + best.vx * 1.1;
        shot = z < -112 ? fire(3, x, 0.9, z) || fire(0, x, 0.8, z) : fire(0, x, 0.2, z - (z > -88 ? 7 : 1));
      }
    } else {
      // The nearest of theirs coming on.
      let best: { x: number; y: number; z: number; vx: number; vz: number } | null = null, bd = 1e9;
      for (const n of m.world.minions.list) {
        if (n.team !== 0 || n.state !== MinionState.Upright || n.wave < 0 || n.z > -25) continue;
        const d = n.z + 150;
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      if (best && isEngine(s.rules.guns[1][s.ride] ?? "longGun")) {
        // The thickest of them on the road, not those already under the wall, where a bucket cannot reach.
        const c = crowdNear(m, Team.Enemy, 0, -92, 27, 5, 1), lead = 3.6;
        if (c) for (const slot of c.x > 0 ? [3, 2] : [2, 3]) if (sling(slot, c.x + c.vx * lead, 0.8, c.z + c.vz * lead)) {
          shot = true;
          break;
        }
      } else if (best) for (const slot of bd < 75 ? [3, 2, 0] : [2, 0, 3]) {
        const lead = bd < 75 ? 0.5 : 1.0;
        if (fire(slot, best.x + best.vx * lead, best.y + 0.9, best.z + best.vz * lead)) {
          shot = true;
          break;
        }
      }
    }
    next = shot ? t + Math.round(wait * 60) : t + 6;
  };
}

const [a, b] = arg("seeds", "1-3").split("-").map(Number);
const only = arg("siege", ""), who = arg("who", "hand"), err = Number(arg("err", "0.005")), wait = Number(arg("wait", "1.5")), secs = Number(arg("secs", "900"));
// days=20810-20817: those days' sieges in place of the march's.
const [d0, d1] = arg("days", "0-0").split("-").map(Number);
const all = d0 ? Array.from({ length: d1 - d0 + 1 }, (_, k) => marchSiege(dailyId(d0 + k))!) : EVERY_SIEGE;
for (const s of all) {
  if (only && !only.split(",").includes(s.id)) continue;
  layout = layoutFor(s.rules.forts);
  list = structureList(layout);
  for (let seed = a; seed <= (b || a); seed++) {
    const m = new Match(R, layout, siegeOptions(s.rules, seed, layout));
    const foe = s.ai ? new AiPlayer(m, Team.Enemy, s.ai.name, seed, { level: s.ai.level, plan: s.ai.plan }) : null;
    const me = who === "knight" || who === "warlord" || who === "squire" ? new AiPlayer(m, Team.Player, who, seed) : null;
    const act = who === "hand" ? hand(m, s, new Rng(seed * 77), err, wait) : null;
    const loose0 = m.masonryDown(0), t0 = Date.now();
    let settled = 0;
    for (let i = 0; i < secs * 60 && !m.result; i++) {
      foe?.step();
      me?.step();
      act?.();
      m.step();
      if (i === 120) settled = m.masonryDown(0) - loose0;
      if (arg("log", "") && i % (15 * 60) === 0) console.log(`   ${clock(i)} goal ${m.siege!.done}/${m.siege!.need} honours ${m.siege!.honours} shots ${m.shots} standing ${m.army.standing(0)}/${m.army.standing(1)} storm ${m.storm} down ${m.masonryDown(0) - loose0}/${m.masonryDown(1)} silenced ${m.economy.silenced} alight ${m.world.fire!.alight} ash ${m.world.fire!.ash} out ${m.world.fire!.doused} ball ${m.economy.ball[1]} stands ${list.slice(0, 5).map((d) => { const q = m.world.statics!.status(d.index); return `${q.state}/${q.holds.toFixed(2)}`; }).join(" ")}`);
    }
    if (arg("ends", "")) {
      // How it ended: where each banner is, and what stands of each keep's floors.
      for (const k of [0, 1]) {
        const b = m.world.castle.bodies[layout.bannerIds[k]].translation(), up = layout.stones.filter((st) => st.castle === k && st.part === "storey" && !m.world.castle.dynamic[st.id]);
        console.log(`   castle ${k}: banner at ${b.x.toFixed(1)}, ${b.y.toFixed(1)}, ${b.z.toFixed(1)}; boards standing ${[...new Set(up.map((st) => st.y.toFixed(0)))].map((y) => `${up.filter((st) => st.y.toFixed(0) === y).length} at ${y} m`).join(", ") || "none"}`);
      }
    }
    const r = m.result, c = m.armyCounts();
    console.log(`${s.n} ${s.id.padEnd(9)} seed ${seed} ${who}: ${r ? `${r.winner === 1 ? "WON" : r.winner === 0 ? "LOST" : "DRAW"} by ${r.reason}` : "no end"} at ${clock(m.tick)}  shots ${m.shots[1]} (theirs ${m.shots[0]}, our keep ${m.floorsUnder(1)} floors, ${m.masonryDown(1)} pieces down)  honours ${m.siege!.honours}  fell ${c.fallen}  ruin ${loose0} (${settled} settled)  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    m.free();
  }
}
