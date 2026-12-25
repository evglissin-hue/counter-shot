import assert from "node:assert/strict";
import { test } from "node:test";
import { ASHWRIGHT_EMPLACEMENTS, WEAPONS } from "@keepfall/content";
import { aimDir, flightCoef, muzzle, predictPath } from "@keepfall/sim";
import { EYE, fallBelow, pxOf, sightOf, SIGHTS } from "../src/ui/sightMarks";

const GUN = ASHWRIGHT_EMPLACEMENTS[0], LONG = WEAPONS.longGun;

test("a mark laid on a thing hits it: at each distance the sight has, whatever way the gun looks", () => {
  for (const kind of ["longGun", "chainShot"] as const) {
    const w = WEAPONS[kind], e = ASHWRIGHT_EMPLACEMENTS.find((x) => x.weapon === kind)!, s = sightOf(w, e.barrel);
    for (const pitch of [-0.06, 0.02, 0.09]) {
      const [dx, dy, dz] = aimDir(0, pitch), path = predictPath(muzzle({ ...e, x: 0, z: 0, y: 1000 }, 0, pitch), [dx * w.speed, dy * w.speed, dz * w.speed], null, 0, 0, flightCoef(w.projectile), 5, 1);
      const eye = { y: 1000 + EYE.up - dy * EYE.back, z: -dz * EYE.back };
      for (const m of [{ at: s.cross, below: 0 }, ...s.marks]) {
        // Where the line through that mark meets the upright plane at its distance, and where the ball is there.
        const line = eye.y + Math.tan(pitch - s.down - m.below) * (m.at - eye.z);
        let i = 0;
        while (path[i * 3 + 2] < m.at) i++;
        // (Two thirds of a metre at the far end of the field: less than the gun's own scatter there.)
        assert.ok(Math.abs(path[i * 3 + 1] - line) < 0.67, `${kind} at ${m.at} m, laid ${pitch}: the ball at ${path[i * 3 + 1].toFixed(2)}, the mark at ${line.toFixed(2)}`);
      }
    }
  }
});

test("the marks lie in order, near ones over the far ones, and far enough apart to lay by", () => {
  const s = sightOf(LONG, GUN.barrel);
  assert.deepEqual(s.marks.map((m) => m.at), [...SIGHTS.longGun!.marks]);
  const all = [...s.marks, { at: s.cross, below: 0 }].sort((a, b) => a.at - b.at);
  for (let i = 1; i < all.length; i++) {
    assert.ok(all[i].below > all[i - 1].below);
    // Through the glass, a finger's width of screen between any two.
    assert.ok(pxOf(all[i].below - all[i - 1].below, LONG.fov[0], 540) > 24, `${all[i - 1].at} to ${all[i].at}`);
  }
  // A swivel has none, and looks a little below its barrel like any other.
  assert.equal(sightOf(WEAPONS.swivel, 1.1).marks.length, 0);
});

test("distance has to be judged: taking the keep for the gate puts the ball metres high", () => {
  const [near, far] = fallBelow(LONG, GUN.barrel, [118, 150]);
  assert.ok((far - near) * 118 > 2.4, `${((far - near) * 118).toFixed(1)} m at the gate`);
});
