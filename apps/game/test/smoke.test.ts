// Smoke on the page (3.7, part B): the cells eased from state to state, the
// box they are drawn in, what is hidden by them, billows that hide as much on
// the whole as the rules say, the shells that lie smoking, and what the
// sergeant says about it.

import { test } from "node:test";
import assert from "node:assert/strict";
import { SMOKE, SMOKE_GRID as G } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, ProjectileKind, PROJECTILE_STRIDE, Smoke, type FrameData } from "@keepfall/sim";
import { billowAt, billowed, billowShare, puffNoise, PUFF_NOISE } from "../src/render/puffNoise";
import { SMOKE_CELLS, SmokeCells, SmokePots } from "../src/render/smokeLogic";
import { SmokeWatch } from "../src/march/smokeWatch";

const flat = () => 0;
const cloud = (x = 0, z = -75) => {
  const s = new Smoke({ heightAt: flat }, { x: 0, z: 0 }, null);
  s.shell(x, z);
  for (let t = 0; t < 60 * 8; t++) s.step(t);
  return s;
};

test("the cells go from one state to the next in the time between two, and the box holds all there is to see", () => {
  const C = new SmokeCells(), s = cloud();
  assert.equal(C.seen, false);
  const to = s.collect();
  C.state(to);
  C.update(SMOKE.every / 60 / 2);
  const k = to.findIndex((v, i) => i % 2 === 0 && v > 200);
  assert.ok(Math.abs(C.now[k] - to[k] / 2) < 1, "half way");
  C.update(1);
  assert.equal(C.now[k], to[k]);
  assert.ok(C.seen && !C.update(1), "and there it stays");
  const B = C.box;
  for (let c = 0; c < SMOKE_CELLS; c++) {
    const x = G.x0 + ((c % G.nx) + 0.5) * G.cell, z = G.z0 + (Math.floor(c / G.nx) + 0.5) * G.cell;
    if (to[c * 2] >= 2) assert.ok(x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1);
  }
  assert.ok(B.x1 - B.x0 < 60 && B.z1 - B.z0 < 60, "a box round the cloud, not round the valley");
  // A keyframe brings it back as it was; an empty state clears it.
  const D = new SmokeCells();
  D.apply(C.capture());
  assert.ok(Math.abs(D.now[k] - C.now[k]) < 1 && D.seen);
  C.state(new Uint8Array(SMOKE_CELLS * 2));
  C.update(1);
  assert.ok(!C.seen && !C.any && C.capture() === null);
  C.state(new Uint8Array(7)); // junk is no smoke
  assert.equal(C.any, false);
});

test("what the rules hide the page hides, and the map shows it where it is", () => {
  const C = new SmokeCells(), s = cloud();
  C.state(s.collect());
  C.update(1);
  assert.ok(s.hides(0, 9, -115, 0, 1.2, -75));
  assert.equal(C.clearTo(flat, 0, 9, -115, 0, 1.2, -75), 0);
  assert.equal(C.clearTo(flat, 60, 9, -115, 60, 1.2, -75), 1);
  const edge = C.clearTo(flat, 9.5, 9, -115, 9.5, 1.2, -75);
  assert.ok(edge >= 0 && edge < 1);
  assert.ok(C.over(0, -75) > 0.8 && C.over(40, -75) === 0 && C.over(4000, 0) === 0);
});

test("the billows join on every side, and take as much out of the smoke as is made up again", () => {
  const v = puffNoise(), N = PUFF_NOISE;
  assert.equal(v.length, N ** 3);
  assert.ok(v.includes(0) && v.includes(255));
  // Across the seam it changes no more than anywhere else.
  let seam = 0, inside = 0;
  for (let k = 0; k < N; k++) for (let j = 0; j < N; j++) {
    const row = (k * N + j) * N;
    seam += Math.abs(v[row] - v[row + N - 1]);
    inside += Math.abs(v[row + 15] - v[row + 16]);
  }
  assert.ok(seam < inside * 1.4, `${seam} at the seam, ${inside} inside`);
  for (const thick of [90, 140, 200, 255]) {
    const c = billowed(thick);
    let sum = 0;
    for (const n of v) sum += billowAt(n / 255, c);
    const whole = sum / v.length / billowShare(c);
    assert.ok(whole > 0.85 && whole < 1.15, `at ${thick} the billows hold ${whole.toFixed(2)} of what they should`);
  }
});

test("a smoke shell puffs as long as it smokes, slower as it dies; one in the air leaves a line of it", () => {
  const P = new SmokePots(), at: number[] = [];
  P.burst(1, 0, 2, 10);
  for (let t = 10; t < 10 + SMOKE.shell.seconds + 5; t += 1 / 60) P.update(t, (p, s) => (assert.ok(p.x === 1 && s > 0 && s <= 1), at.push(t)));
  assert.equal(P.list.length, 0);
  const early = at.filter((t) => t < 15).length / 5, late = at.filter((t) => t > 10 + SMOKE.shell.seconds - 2).length / 2;
  assert.ok(early > 4 && late < early && at[at.length - 1] <= 10 + SMOKE.shell.seconds, `${early} a second, then ${late}`);
  P.burst(1, 0, 2, 100);
  const flat4 = P.capture(103);
  P.apply(flat4, 50);
  assert.equal(P.list[0].born, 47);
  const shot = new Float32Array(PROJECTILE_STRIDE * 2);
  shot.set([ProjectileKind.Smoke, 7, 1, 20, 3, 0.3, 0, 0, 0], 0);
  shot.set([ProjectileKind.Shell, 8, 9, 9, 9, 0.3, 0, 0, 0], PROJECTILE_STRIDE);
  let n = 0;
  for (let t = 0; t < 1; t += 1 / 60) P.shots(shot, 2, t, (x) => (assert.equal(x, 1), n++));
  assert.ok(n >= 8 && n <= 11, `${n} puffs in a second of flight`);
});

/** A frame with these events and shots in it. */
const frame = (tick: number, events: number[][], shots: number[][] = []) => {
  const e = new Float32Array(events.length * EVENT_STRIDE), p = new Float32Array(shots.length * PROJECTILE_STRIDE);
  events.forEach((v, i) => e.set(v, i * EVENT_STRIDE));
  shots.forEach((v, i) => p.set(v, i * PROJECTILE_STRIDE));
  return { tick, events: e, eventCount: events.length, projectiles: p, projectileCount: shots.length } as unknown as FrameData;
};
const castleOf = (emp: number): 0 | 1 => (emp < 8 ? 1 : 0);

test("the sergeant knows whose smoke it is, and says why our crews have stopped once they have been blind a while", () => {
  const W = new SmokeWatch();
  // Theirs and ours in the air at once.
  assert.deepEqual(W.frame(frame(10, [[EventKind.Muzzle, 9, 31, 0, 0], [EventKind.Muzzle, 1, 32, 0, 0]], [[6, 31, 0, 30, -60], [6, 32, 0, 30, -100]]), 1, castleOf, false), []);
  W.frame(frame(20, [], [[6, 31, 2, 20, -90], [6, 32, 0, 20, -60]]), 1, castleOf, false);
  const theirs = W.frame(frame(30, [[EventKind.Smoke, 2, 0, -110, 11]], [[6, 32, 0, 9, -52]]), 1, castleOf, false);
  assert.deepEqual([theirs.length, theirs[0].key], [1, "smoke-theirs"]);
  const ours = W.frame(frame(40, [[EventKind.Smoke, 0, 0, -50, 11]]), 1, castleOf, false);
  assert.deepEqual([ours.length, ours[0].key], [1, "smoke-ours"]);
  assert.deepEqual(W.laid, [1, 1]);
  let said: number[] = [];
  for (let t = 50; t < 600; t += 5) for (const n of W.frame(frame(t, []), 1, castleOf, true)) (assert.equal(n.key, "smoke-blind"), said.push(t));
  assert.equal(said.length, 1);
  assert.ok(said[0] >= 120 && said[0] < 140, `after a little while: ${said[0]}`);
  W.frame(frame(605, []), 1, castleOf, false);
  said = [];
  for (let t = 610; t < 660; t += 5) for (const n of W.frame(frame(t, []), 1, castleOf, true)) said.push(n.prio);
  assert.equal(said.length, 0, "a wisp is no news");
  // A new match forgets the last one.
  assert.deepEqual(W.frame(frame(3, [[EventKind.Smoke, 0, 0, -50, 11]]), 1, castleOf, false), []);
  assert.deepEqual(W.laid, [0, 0]);
});
