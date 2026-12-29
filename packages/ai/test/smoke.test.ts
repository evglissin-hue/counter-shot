// The AI and smoke (3.7, part B): it covers a wave of its own that has come
// under your guns, only with a mill to make the shells, and what comes down in
// smoke teaches its hand nothing.

import { test } from "node:test";
import assert from "node:assert/strict";
import RD from "@dimforge/rapier3d-deterministic-compat";
import { AI_LEVELS, buildLayout, GAME_LAYOUT, MUSTER, SMOKE } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, MinionState, type Rapier } from "@keepfall/sim";
import { Match, Team } from "@keepfall/rules";
import { AIM_GROUPS, AiPlayer } from "@keepfall/ai";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const VEIL = AIM_GROUPS.indexOf("veil" as never);

/** Smoke shells as they burst: where, and how many of team 0's men stand within so many metres of them soon after. */
function play(level: { smoke: number; counter?: number }, seconds: number, seed = 3) {
  // (No pay road and no hill here: its companies have nothing to do on the way to your gate.)
  const m = new Match(R, layout, { seed, pay: false });
  const ai = new AiPlayer(m, Team.Enemy, "knight", seed, { level });
  const events = (m.world as unknown as { events: number[] }).events;
  const gate = MUSTER[Team.Player];
  const bursts: Array<{ t: number; x: number; z: number; near: number; mill: boolean }> = [];
  let seen = 0;
  for (let t = 0; t < seconds * 60 && !m.result; t++) {
    ai.step();
    m.step();
    for (; seen + EVENT_STRIDE <= events.length; seen += EVENT_STRIDE)
      if (events[seen] === EventKind.Smoke) bursts.push({ t, x: events[seen + 1], z: events[seen + 3], near: 0, mill: m.estate.mills(0) > 0 });
    for (const b of bursts) {
      if (t - b.t > 6 * 60) continue;
      const w = m.world.wind;
      // The middle of its smoke has gone on with the wind.
      const s = (t - b.t) / 60 / 2, x = b.x + w.x * SMOKE.drift * s, z = b.z + w.z * SMOKE.drift * s;
      b.near = Math.max(b.near, m.world.minions.list.filter((n) => n.team === 0 && n.wave >= 0 && n.state === MinionState.Upright && Math.hypot(n.x - x, n.z - z) < 11).length);
    }
  }
  const out = { bursts, laid: ai.gunner.byAim[VEIL], fired: ai.gunner.shotsFired, gate };
  m.free();
  return out;
}

test("it lays smoke on its own men before your gate, and none if it never does", () => {
  assert.ok(VEIL > 0 && AI_LEVELS.squire.smoke === 0 && AI_LEVELS.knight.smoke > 0 && AI_LEVELS.warlord.smoke > AI_LEVELS.knight.smoke);
  // (It lets our guns alone here: smoke is for guns that can see, and it would have had them off the wall in half a minute.)
  // (In about every other match of three and a half minutes the moment comes: the first of these in which it does.)
  let a = play({ smoke: 1, counter: 0 }, 210, 5);
  for (const seed of [3, 1, 2, 4, 6]) if (!a.bursts.some((b) => b.near >= 4)) a = play({ smoke: 1, counter: 0 }, 210, seed);
  assert.ok(a.bursts.length >= 1 && a.laid >= a.bursts.length, `${a.bursts.length} smoke shells of ${a.laid} laid`);
  for (const b of a.bursts) {
    assert.ok(b.mill, "from a mill that works");
    assert.ok(Math.hypot(b.x - a.gate.x, b.z - a.gate.z) < 62, `at ${b.x.toFixed(0)}, ${b.z.toFixed(0)}: on the road before the gate`);
  }
  assert.ok(a.bursts.some((b) => b.near >= 4), `men in it: ${a.bursts.map((b) => b.near)}`);
  assert.ok(a.laid < a.fired / 3, `and it does other things as well: ${a.laid} of ${a.fired}`);
  const never = play({ smoke: 0 }, 100);
  assert.deepEqual([never.bursts.length, never.laid], [0, 0]);
});
