// The aim solver, and how a gunner holds off for the wind (December 28: the wind has six times the hold on a round shot that it
// has on a ball that size, so where a shot falls is no longer where it was pointed).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ASHWRIGHT_EMPLACEMENTS, weaponOf, type Emplacement } from "@keepfall/content";
import { aimDir, flightCoef, muzzle, predictPath, solveAim, type Air, type AimSolution } from "@keepfall/sim";

const GUN = ASHWRIGHT_EMPLACEMENTS[0], CHAIN = ASHWRIGHT_EMPLACEMENTS[2], MORTAR = ASHWRIGHT_EMPLACEMENTS[1];

/** How far from (x, y, z) a shot laid like this passes, across the line of fire and in height, in this wind (m). */
function miss(e: Emplacement, s: AimSolution, x: number, y: number, z: number, wind: { x: number; z: number }): { across: number; high: number } {
  const w = weaponOf(e), d = aimDir(s.yaw, s.pitch), path = predictPath(muzzle(e, s.yaw, s.pitch), [d[0] * w.speed, d[1] * w.speed, d[2] * w.speed], null, wind.x, wind.z, flightCoef(w.projectile), 6, 1);
  const dx = x - e.x, dz = z - e.z, far = Math.hypot(dx, dz);
  for (let i = 3; i < path.length; i += 3) {
    const a = ((path[i - 3] - e.x) * dx + (path[i - 1] - e.z) * dz) / far, b = ((path[i] - e.x) * dx + (path[i + 2] - e.z) * dz) / far;
    if (b < far) continue;
    const k = (far - a) / (b - a), px = path[i - 3] + (path[i] - path[i - 3]) * k, pz = path[i - 1] + (path[i + 2] - path[i - 1]) * k;
    return { across: ((px - e.x) * -dz + (pz - e.z) * dx) / far, high: path[i - 2] + (path[i + 1] - path[i - 2]) * k - y };
  }
  return { across: NaN, high: NaN };
}

test("the wind puts a round shot metres off its aim: what a gunner has to read", () => {
  const s = solveAim(GUN, 0, 12, -1)!;
  const calm = miss(GUN, s, 0, 12, -1, { x: 0, z: 0 }), five = miss(GUN, s, 0, 12, -1, { x: 5, z: 0 }), head = miss(GUN, s, 0, 12, -1, { x: 0, z: -8 });
  assert.ok(Math.hypot(calm.across, calm.high) < 0.1, "in still air it goes where it is laid");
  assert.ok(Math.abs(five.across) > 2 && Math.abs(five.across) < 3.2, `a wind of five across: ${five.across.toFixed(2)} m`);
  // (Along its way the wind has less of it: nobody can hold off for a ball that comes in slower.)
  assert.ok(head.high < -0.1 && head.high > -0.7, `one of eight in its face: ${head.high.toFixed(2)} m`);
});

test("who reads all of it hits, who reads none of it is as far off as the wind, and half is half", () => {
  for (const e of [GUN, CHAIN]) for (const wind of [{ x: 7, z: 2 }, { x: -4, z: -6 }, { x: -10, z: 3 }]) {
    const at: [number, number, number] = e === GUN ? [3, 11, -1] : [-6, 1, -60];
    const off = (read: number) => {
      const air: Air = { ...wind, read }, s = solveAim(e, ...at, air)!, m = miss(e, s, ...at, wind);
      return Math.hypot(m.across, m.high);
    };
    const none = off(0), half = off(0.5), all = off(1);
    assert.ok(none > 0.5, `${e.weapon}: ${none.toFixed(2)} m`);
    assert.ok(all < 0.2 + none * 0.06, `${e.weapon}: ${all.toFixed(2)} m of ${none.toFixed(2)}`);
    assert.ok(Math.abs(half / none - 0.5) < 0.08, `${e.weapon}: ${half.toFixed(2)} m of ${none.toFixed(2)}`);
  }
});

test("a shell is laid as if there were no wind, whoever reads it: its gunner learns it from where the last one fell", () => {
  assert.deepEqual(solveAim(MORTAR, 0, 1, -20, { x: 8, z: -3, read: 1 }), solveAim(MORTAR, 0, 1, -20));
});
