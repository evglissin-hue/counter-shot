import assert from "node:assert/strict";
import { test } from "node:test";
import { ASHWRIGHT_EMPLACEMENTS, WEAPONS } from "@keepfall/content";
import { aimDir, flightCoef, muzzle, predictPath } from "@keepfall/sim";
import { ARM, EYE, leanOf, pxOf, seenAt, sightOf, SIGHTS } from "../src/ui/sightMarks";

const GUN = ASHWRIGHT_EMPLACEMENTS[0], LONG = WEAPONS.longGun;

/** Where a shot of a gun laid `pitch` is when it is `at` m out, and where a line of sight so far below the barrel's and to its right is there: up, and to the right (m). */
function seen(kind: "longGun" | "chainShot", pitch: number, at: number, below: number, right: number, across: number, along: number) {
  const w = WEAPONS[kind], e = ASHWRIGHT_EMPLACEMENTS.find((x) => x.weapon === kind)!;
  // (It looks along +z: to its right is -x.)
  const [dx, dy, dz] = aimDir(0, pitch), path = predictPath(muzzle({ ...e, x: 0, z: 0, y: 1000 }, 0, pitch), [dx * w.speed, dy * w.speed, dz * w.speed], null, -across, along, flightCoef(w.projectile), 5, 1);
  const eye = { y: 1000 + EYE.up - dy * EYE.back, z: -dz * EYE.back };
  let i = 0;
  while (path[i * 3 + 2] < at) i++;
  return { ball: { y: path[i * 3 + 1], right: -path[i * 3] }, line: { y: eye.y + Math.tan(pitch - below) * (at - eye.z), right: Math.tan(right) * (at - eye.z) } };
}

test("a mark laid on a thing hits it in still air: at each distance the sight has, whatever way the gun looks", () => {
  for (const kind of ["longGun", "chainShot"] as const) {
    const s = sightOf(WEAPONS[kind], ASHWRIGHT_EMPLACEMENTS.find((x) => x.weapon === kind)!.barrel);
    for (const pitch of [-0.06, 0.02, 0.09]) for (const m of [{ at: s.cross, below: 0 }, ...s.marks]) {
      const { ball, line } = seen(kind, pitch, m.at, s.down + m.below, 0, 0, 0);
      // (Two thirds of a metre at the far end of the field: less than the gun's own scatter there.)
      assert.ok(Math.abs(ball.y - line.y) < 0.67, `${kind} at ${m.at} m, laid ${pitch}: the ball at ${ball.y.toFixed(2)}, the mark at ${line.y.toFixed(2)}`);
    }
  }
});

test("a wind of five across the line carries the ball to the end of a mark's arm, and one of ten to the dot", () => {
  for (const kind of ["longGun", "chainShot"] as const) {
    const s = sightOf(WEAPONS[kind], ASHWRIGHT_EMPLACEMENTS.find((x) => x.weapon === kind)!.barrel);
    for (const m of [{ at: s.cross, below: 0, arm: s.arm, dot: s.dot }, ...s.marks]) for (const [blows, right] of [[ARM, m.arm], [-ARM, -m.arm], [2 * ARM, m.dot]] as const) {
      const { ball, line } = seen(kind, 0.02, m.at, s.down + m.below, right, blows, 0);
      assert.ok(Math.abs(ball.right - line.right) < 0.2, `${kind} at ${m.at} m in a wind of ${blows}: the ball ${ball.right.toFixed(2)} to the right, the arm ${line.right.toFixed(2)}`);
      assert.ok(Math.abs(ball.right) > 0.25, "and that is something to hold off for");
    }
  }
});

test("while the wind is called, what is under a mark is hit in it", () => {
  const at = [SIGHTS.longGun!.cross, ...SIGHTS.longGun!.marks], down = sightOf(LONG, GUN.barrel).down;
  for (const [across, along] of [[7, 0], [-4, 6], [2, -9]] as const) {
    const lean = leanOf(LONG, GUN.barrel, { across, along });
    at.forEach((d, i) => {
      const { ball, line } = seen("longGun", 0.04, d, down + lean[i].below, lean[i].right, across, along);
      assert.ok(Math.hypot(ball.y - line.y, ball.right - line.right) < 0.75, `at ${d} m in ${across}/${along}: ${ball.y.toFixed(2)} ${ball.right.toFixed(2)}, the mark ${line.y.toFixed(2)} ${line.right.toFixed(2)}`);
    });
  }
});

test("the marks lie in order, near ones over the far ones, and far enough apart to lay by; their arms widen with the distance", () => {
  const s = sightOf(LONG, GUN.barrel);
  assert.deepEqual(s.marks.map((m) => m.at), [...SIGHTS.longGun!.marks]);
  const all = [...s.marks, { at: s.cross, below: 0, arm: s.arm }].sort((a, b) => a.at - b.at);
  for (let i = 1; i < all.length; i++) {
    assert.ok(all[i].below > all[i - 1].below && all[i].arm > all[i - 1].arm);
    // Through the glass, a finger's width of screen between any two.
    assert.ok(pxOf(all[i].below - all[i - 1].below, LONG.fov[0], 540) > 24, `${all[i - 1].at} to ${all[i].at}`);
  }
  // A swivel has none, and looks a little below its barrel like any other.
  assert.equal(sightOf(WEAPONS.swivel, 1.1).marks.length, 0);
  assert.deepEqual(leanOf(WEAPONS.swivel, 1.1, { across: 5, along: 0 }), []);
});

test("distance has to be judged: taking the keep for the gate puts the ball metres high", () => {
  const [near, far] = seenAt(LONG, GUN.barrel, [118, 150]);
  assert.ok((far.below - near.below) * 118 > 2.4, `${((far.below - near.below) * 118).toFixed(1)} m at the gate`);
});

test("and so has the wind: a fresh one across the line carries a ball laid on the middle of the keep past the edge of it", () => {
  const [m] = seenAt(LONG, GUN.barrel, [137], 0, 9);
  assert.ok(Math.tan(m.right) * 140 > 5, `${(Math.tan(m.right) * 140).toFixed(1)} m`);
});
