// The short ways in and around a castle (local.ts).
import assert from "node:assert/strict";
import test from "node:test";
import { LocalFields, NAV_GRID, NavGrid, NavKind, navCell } from "@keepfall/sim";

/** Open ground with a heap on it, as the nav grid would have it: only what the fields read. */
function ground(heap: Array<[number, number, number]>) {
  const n = NAV_GRID.nx * NAV_GRID.nz;
  const nav = { kind: new Uint8Array(n).fill(NavKind.Ground), floor: new Float32Array(n), topo: 1, passable: NavGrid.prototype.passable } as unknown as NavGrid;
  for (const [x, z, h] of heap) {
    const c = navCell(x + 0.5, z + 0.5);
    nav.kind[c] = NavKind.Rubble;
    nav.floor[c] = h;
  }
  return nav;
}

test("a man on the edge of a heap goes round by the way down, and does not rock at the edge for ever", () => {
  // Two cells of a heap 1.4 m high with a drop all round, and a ramp down at the east end; he stands at the west edge and is wanted in the west.
  const nav = ground([[0, 0, 1.4], [1, 0, 1.4], [2, 0, 0.7]]);
  const local = new LocalFields(nav, [0]);
  const goal: [number, number] = [-6, 0.5];
  for (const [x0, z0] of [[0.05, 0.5], [0.3, 0.2], [0.48, 0.9]]) {
    let x = x0, z = z0, vx = 0, vz = 0;
    const dir: [number, number] = [0, 0];
    assert.ok(local.cost(0, goal[0], goal[1], x, z) > 40, "the way is round by the ramp");
    // As Works.walkTo and Army.move have it: his own cell's way when his last step went nowhere, else the way; a step refused slides along an axis.
    const free = (nx: number, nz: number) => {
      const a = navCell(x, z), b = navCell(nx, nz);
      return a === b || nav.passable(a, b);
    };
    let t = 0;
    for (; t < 20 * 60 && Math.hypot(goal[0] - x, goal[1] - z) > 0.5; t++) {
      const stalled = vx * vx + vz * vz < 0.01;
      if (!(stalled && local.downhill(0, goal[0], goal[1], x, z, dir))) assert.ok(local.steer(0, goal[0], goal[1], x, z, dir), "there is a way");
      const nx = x + dir[0] / 30, nz = z + dir[1] / 30, px = x, pz = z;
      if (free(nx, nz)) [x, z] = [nx, nz];
      else if (free(nx, z)) x = nx;
      else if (free(x, nz)) z = nz;
      vx = (x - px) * 60;
      vz = (z - pz) * 60;
    }
    assert.ok(t < 20 * 60, `from (${x0}, ${z0}) he got to (${x.toFixed(2)}, ${z.toFixed(2)}) in 20 s`);
  }
});
