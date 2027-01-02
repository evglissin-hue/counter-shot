// A plain captain for the machines of rope and spring, as the stand-ins of ai/scripts/march.ts are for the guns: he goes for what
// the siege asks for, misses by so much, sits at one machine at a time, winds as hard as the rope likes and lets it breathe. For
// rope-sieges.ts and the test of the slack year. Tools only: nothing here is in the game.
import { ENGINE_SLOT, Limb, LINE, SLOTS_PER_CASTLE, structureList, type MarchSiege } from "@keepfall/content";
import type { Rng } from "@keepfall/core";
import { GiantMode, LineOn, LineState, MinionState, solveAim, Spin, StaticState } from "@keepfall/sim";
import { Team, type Match } from "@keepfall/rules";

export interface RopeHandOptions {
  /** How far off he lays (rad), and how long he thinks between two things (s). */
  err: number;
  wait: number;
  /** He only ever touches this one. */
  only?: "harpoon" | "springald";
  /** How he winds: to what the rope bears, and lets it breathe; without ever letting go; or not at all (his crew do). */
  wind?: "heave" | "steady" | "crew";
}

const SPRINGALD = 0;

/** His orders for a tick, each tick before the match steps. */
export function ropeHand(m: Match, s: MarchSiege, rng: Rng, o: RopeHandOptions): () => void {
  const W = m.world, L = W.lines!.of(ENGINE_SLOT)!, H = m.emplacements[ENGINE_SLOT], B = m.emplacements[SPRINGALD], towers = structureList(W.castle.layout);
  const gauss = () => (rng.next() + rng.next() + rng.next() - 1.5) * 1.1, air = () => ({ x: W.wind.x, z: W.wind.z, read: 0.6 });
  const two = !B.empty && B.weapon === "springald";
  let at = o.only === "springald" ? SPRINGALD : o.only === "harpoon" || !two ? ENGINE_SLOT : s.ride, free = 60, winds = false;
  /** Who he has nailed, and when: another bolt into the same foot is wasted for a while. */
  const nailed = new Map<number, number>();
  const sit = (slot: number) => {
    if (at === slot) return;
    at = slot;
    free = m.tick + 40;
    m.queue(m.tick, Team.Player, { kind: "man", emplacement: slot });
  };
  m.queue(m.tick, Team.Player, { kind: "man", emplacement: at });
  const fire = (slot: number, x: number, y: number, z: number): boolean => {
    const e = m.emplacements[slot];
    if (at !== slot || m.tick < free || W.reload[slot] > 0 || !W.mounts.up(slot) || (slot === ENGINE_SLOT && L.state !== LineState.Coiled)) return false;
    const a = solveAim(e, x, y, z, air());
    if (!a) return false;
    m.queue(m.tick, Team.Player, { kind: "fire", emplacement: slot, yaw: a.yaw + gauss() * o.err, pitch: a.pitch + gauss() * o.err, charge: 1, fuse: 0, spin: Spin.None });
    free = m.tick + Math.round(o.wait * 60);
    return true;
  };
  /** A part of a giant, where it will be when something as fast as this gets there, more or less. */
  const limb = (g: (typeof W.giants & object)["list"][number], part: number, from: { x: number; z: number }, speed: number, on: number) => {
    const p = g.g.bodies[part].translation(), v = g.g.nailed >= 0 || g.g.mode !== GiantMode.Up ? { x: 0, z: 0 } : g.g.way, t = (Math.hypot(p.x - from.x, p.z - from.z) / speed) * on * (1 + gauss() * 0.15);
    return { x: p.x + v.x * t, y: p.y, z: p.z + v.z * t };
  };
  /** The foot he stands on. */
  const stands = (g: (typeof W.giants & object)["list"][number]) => (g.g.bodies[Limb.FootL].translation().y < g.g.bodies[Limb.FootR].translation().y ? 0 : 1);

  return () => {
    for (const g of W.giants?.list ?? []) if (g.g.nailed >= 0 && !nailed.has(g.id)) nailed.set(g.id, m.tick);
    for (const [id, t] of nailed) if (m.tick - t > 26 * 60) nailed.delete(id);
    // The rope has hold of something: he winds.
    if (at === ENGINE_SLOT) {
      const fast = L.state === LineState.Fast && L.on !== LineOn.Turf;
      const want = o.wind === "crew" ? false : o.wind === "steady" ? fast : fast && (winds ? L.pull < LINE.safe * 1.05 : L.pull < LINE.safe * 0.8);
      if (want !== winds) {
        winds = want;
        m.queue(m.tick, Team.Player, { kind: "haul", emplacement: ENGINE_SLOT, on: want });
      }
      if (L.state === LineState.Out || fast) return;
    }
    if (s.rules.goal.kind === "guns") {
      // What is nearest first; a gun on a tower that is half down already comes down with its tower.
      const his = m.emplacements.filter((e) => e.id >= SLOTS_PER_CASTLE && !e.empty && !m.siege!.silenced[e.id - SLOTS_PER_CASTLE]).sort((p, q) => Math.hypot(p.x - H.x, p.z - H.z) - Math.hypot(q.x - H.x, q.z - H.z))[0];
      if (!his) return;
      const under = towers.find((t) => t.castle === 0 && t.kind === "tower" && Math.hypot(t.cx - his.x, t.cz - his.z) < 2), w = under && W.statics!.status(under.index), c = W.mounts.centre(his.id);
      if (under && w && w.state === StaticState.Standing && w.holds < 0.3) fire(ENGINE_SLOT, under.cx, 10, under.cz - 3.2);
      else fire(ENGINE_SLOT, c[0], c[1], c[2]);
      return;
    }
    // Giants, the one nearest the castle first.
    const tall = (W.giants?.list ?? []).filter((g) => g.team === 0 && g.g.mode < GiantMode.Dead).sort((p, q) => p.g.middle.z - q.g.middle.z);
    const reach = (e: { x: number; z: number }, g: (typeof tall)[number], from: number, to: number) => {
      const d = Math.hypot(g.g.middle.x - e.x, g.g.middle.z - e.z);
      return d > from && d < to;
    };
    const roped = tall.find((g) => reach(H, g, 10, 118) && solveAim(H, g.g.middle.x, 1.3, g.g.middle.z));
    const nail = tall.find((g) => !nailed.has(g.id) && g.g.mode === GiantMode.Up && reach(B, g, 24, 105) && solveAim(B, g.g.middle.x, 0.5, g.g.middle.z));
    const drum = L.state === LineState.Coiled && W.reload[ENGINE_SLOT] < 40 && W.mounts.up(ENGINE_SLOT);
    if (at === ENGINE_SLOT) {
      if (roped && drum) {
        const leg = stands(roped), p = limb(roped, leg ? Limb.ShinR : Limb.ShinL, H, 60, 0.75);
        fire(ENGINE_SLOT, p.x, p.y, p.z);
      } else if (!o.only && two && !(roped && L.state === LineState.Coiled)) sit(SPRINGALD);
      return;
    }
    // At the springald. One who is nailed is the harpoon's.
    if (!o.only && roped && drum && (roped.g.nailed >= 0 || nailed.has(roped.id))) return sit(ENGINE_SLOT);
    if (nail) {
      const foot = stands(nail), p = limb(nail, foot ? Limb.FootR : Limb.FootL, B, 84, 0.3);
      fire(SPRINGALD, p.x, p.y + 0.25, p.z);
      return;
    }
    // Men on the road, where they are thickest.
    let best: { x: number; y: number; z: number; vx: number; vz: number } | null = null, thick = 0;
    const foes = W.minions.list.filter((n) => n.team === 0 && n.state === MinionState.Upright && n.wave >= 0 && n.z > B.z + 14 && n.z < -45);
    for (const n of foes) {
      const k = foes.filter((q) => Math.abs(q.x - n.x) < 1 && Math.abs(q.z - n.z) < 5).length + (n.z < -100 ? 3 : 0);
      if (k > thick) (thick = k), (best = n);
    }
    if (best) {
      const t = Math.hypot(best.x - B.x, best.z - B.z) / 84;
      fire(SPRINGALD, best.x + best.vx * t, best.y + 1, best.z + best.vz * t);
    }
  };
}
