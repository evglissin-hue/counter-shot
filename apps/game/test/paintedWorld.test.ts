// What the world is painted and dressed with: the sheets that are drawn at
// load (leaves, turf, clouds, smoke, arms), the rocks and the men, and what is
// fixed to the castles' stones. All of it without three.js.

import { test } from "node:test";
import assert from "node:assert/strict";
import { CASTLE_SHAPE, EVERY_SIEGE, GAME_LAYOUT, LADDER_SPOTS, buildLayout, stoneBounds, type Stone } from "@keepfall/content";
import { ARMS, ARMS_CELLS, ARMS_COUNT, ARMS_SIZE, armsOf, paintArms } from "../src/render/armsSheet";
import { CLOUD_CELL_H, CLOUD_CELL_W, CLOUD_COLS, CLOUD_ROWS, cloudSheet } from "../src/render/cloudSheet";
import { LIMB_LENGTH, axe, apron, bodyShapes, cap, hat, helmet, keg, mallet, musket, pike, ramrod, type Shape } from "../src/render/figureShapes";
import { placeHangings } from "../src/render/hangingPlaces";
import { growIvy } from "../src/render/ivyGrowth";
import { CELLS, cellCover, leafLevels, type CellName } from "../src/render/leafAtlas";
import { PUFF_CELL, PUFF_GRID, puffSheet } from "../src/render/puffSheet";
import { rockPile, rockShape } from "../src/render/rockShapes";
import { PIERS, PIER_HALF, castleTrims } from "../src/render/trims";
import type { Rider } from "../src/render/riders";
import { TURF_SIZE, turfSheet } from "../src/render/turfSheet";

const layout = buildLayout(1, GAME_LAYOUT);
const S = CASTLE_SHAPE;

/** Where a rider is in the world while its stone stands. */
function placed(r: Rider): [number, number, number] {
  const s = layout.stones[r.stone];
  const [qx, qy, qz, qw] = s.q;
  const tx = 2 * (qy * r.z - qz * r.y), ty = 2 * (qz * r.x - qx * r.z), tz = 2 * (qx * r.y - qy * r.x);
  return [s.x + r.x + qw * tx + (qy * tz - qz * ty), s.y + r.y + qw * ty + (qz * tx - qx * tz), s.z + r.z + qw * tz + (qx * ty - qy * tx)];
}
/** Which way its +z looks (level part). */
function looks(r: Rider): [number, number] {
  const s = layout.stones[r.stone];
  const [ax, ay, az, aw] = s.q, [bx, by, bz, bw] = r.q;
  const x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
  return [2 * (x * z + w * y), 1 - 2 * (x * x + y * y)];
}
/** A point in its castle's own frame: x, y and how far it is out along the way the gate looks. */
function own(castle: number, p: [number, number, number]): [number, number, number] {
  return [p[0], p[1], (p[2] - layout.castleZ[castle as 0 | 1]) * (castle === 0 ? -1 : 1)];
}
const FRONT = S.half + S.wallThick / 2;
const isUnit = (nor: number[]) => nor.every(Number.isFinite) && nor.every((_, i) => i % 3 || Math.abs(Math.hypot(nor[i], nor[i + 1], nor[i + 2]) - 1) < 0.01);

test("the leaf sheet: every level keeps a cell's cover, so crowns neither thin out nor fill in", () => {
  const L = leafLevels();
  assert.equal(L[L.length - 1].w, 1);
  for (const [name, c] of Object.entries(CELLS) as Array<[CellName, { w: number; h: number; solid?: boolean }]>) {
    const full = cellCover(L[0], name);
    if (c.solid) {
      assert.ok(full > 0.99, `${name} is whole`);
      continue;
    }
    assert.ok(full > 0.08 && full < 0.95, `${name} covers ${full}`);
    for (let k = 1; k < 5; k++) assert.ok(Math.abs(cellCover(L[k], name) - full) < 0.09, `${name} at level ${k}: ${cellCover(L[k], name)} for ${full}`);
  }
});

test("the turf sheet joins itself on every side", () => {
  const t = turfSheet(), n = TURF_SIZE;
  assert.equal(t.length, n * n * 4);
  const step = (a: number, b: number) => Math.abs(t[a * 4] - t[b * 4]);
  let across = 0, inside = 0;
  for (let i = 0; i < n; i++) {
    across += step(i * n, i * n + n - 1) + step(i, (n - 1) * n + i);
    inside += step(i * n + 200, i * n + 201) + step(200 * n + i, 201 * n + i);
  }
  assert.ok(across < inside * 1.6 + n, `a step of ${across / n} at the seam, ${inside / n} inside`);
});

test("clouds and smoke stay inside their squares", () => {
  const edgeless = (data: Uint8Array, width: number, cw: number, ch: number, cols: number, rows: number, name: string) => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let full = 0, rim = 0;
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const a = data[((r * ch + y) * width + c * cw + x) * 4 + 3];
        if (a > 200) full++;
        if (x === 0 || y === 0 || x === cw - 1 || y === ch - 1) rim = Math.max(rim, a);
      }
      assert.ok(rim < 12, `${name} ${c},${r} reaches its rim (${rim})`);
      assert.ok(full > cw * ch * 0.1, `${name} ${c},${r} is there`);
    }
  };
  edgeless(cloudSheet(), CLOUD_COLS * CLOUD_CELL_W, CLOUD_CELL_W, CLOUD_CELL_H, CLOUD_COLS, CLOUD_ROWS, "cloud");
  edgeless(puffSheet(), PUFF_GRID * PUFF_CELL, PUFF_CELL, PUFF_CELL, PUFF_GRID, PUFF_GRID, "billow");
});

test("every lord bears arms of his own, and every charge stands clear in its square", () => {
  const lords = EVERY_SIEGE.map((s) => armsOf(s.lord.name));
  assert.equal(new Set(lords).size, EVERY_SIEGE.length, "no two alike");
  assert.ok(!lords.includes(8), "none bears yours");
  for (const name of ["Sir Nobody", "Ann of the Hill", "Old Tom"]) {
    assert.equal(armsOf(name), armsOf(name));
    assert.ok(armsOf(name) >= 0 && armsOf(name) < ARMS_COUNT && armsOf(name) !== 8);
  }
  const a = paintArms(), cell = ARMS_SIZE / ARMS_CELLS;
  assert.ok(ARMS_COUNT <= ARMS_CELLS * ARMS_CELLS && Object.values(ARMS).every((k) => k < ARMS_COUNT));
  for (let k = 0; k < ARMS_COUNT; k++) {
    const cx = (k % ARMS_CELLS) * cell, cy = Math.floor(k / ARMS_CELLS) * cell;
    let on = 0, rim = 0;
    for (let y = 0; y < cell; y++) for (let x = 0; x < cell; x++) {
      const v = a[((cy + y) * ARMS_SIZE + cx + x) * 4];
      if (v > 127) on++;
      if (x < 3 || y < 3 || x > cell - 4 || y > cell - 4) rim = Math.max(rim, v);
    }
    assert.ok(on > cell * cell * 0.06 && on < cell * cell * 0.6, `charge ${k} covers ${on / cell / cell}`);
    assert.ok(rim < 20, `charge ${k} touches its rim`);
  }
});

test("a rock is a closed body with no hole at a worn edge", () => {
  for (const wear of [0, 0.06, 0.1]) {
    const r = rockShape({ seed: 73, cuts: 14, wear, tall: 0.72 });
    assert.ok(r.pos.every(Number.isFinite) && isUnit(r.nor));
    // Every edge of every triangle (by place, not by index) is walked once each way.
    const key = (i: number) => [0, 1, 2].map((k) => Math.round(r.pos[i * 3 + k] * 500)).join(",");
    const edges = new Map<string, number>();
    for (let t = 0; t < r.idx.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = key(r.idx[t + k]), b = key(r.idx[t + ((k + 1) % 3)]);
      if (a === b) continue;
      const e = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(e, (edges.get(e) ?? 0) + (a < b ? 1 : -1));
    }
    const open = [...edges.values()].filter((n) => n !== 0).length;
    assert.ok(open <= edges.size * 0.02, `${open} open edges of ${edges.size} at wear ${wear}`);
  }
  const pile = rockPile([{ shape: rockShape({ seed: 1, cuts: 9, wear: 0 }), at: [0, 0, 0], size: 1, yaw: 0 }, { shape: rockShape({ seed: 2, cuts: 9, wear: 0 }), at: [0.6, 0, 0], size: 0.5, yaw: 1 }]);
  assert.ok(pile.idx.every((i) => i < pile.pos.length / 3));
});

test("the men are men: eleven parts and their kit, whole, painted and in size", () => {
  const whole = (s: Shape, name: string) => {
    const n = s.pos.length / 3;
    assert.ok(n > 0 && s.idx.length > 0, `${name} is there`);
    assert.ok(s.pos.every(Number.isFinite) && isUnit(s.nor), `${name} is finite`);
    assert.equal(s.paint.length, n * 4, `${name} is painted`);
    assert.ok(s.idx.every((i) => i >= 0 && i < n), `${name} is whole`);
    assert.ok(s.pos.every((v) => Math.abs(v) < 5), `${name} is in size`);
  };
  {
    const parts = bodyShapes();
    assert.equal(parts.length, LIMB_LENGTH.length);
    let tris = 0;
    parts.forEach((p, i) => {
      whole(p, `part ${i}`);
      tris += p.idx.length / 3;
      // A limb reaches from joint to joint along y.
      if (LIMB_LENGTH[i]) {
        let lo = 9, hi = -9;
        for (let k = 1; k < p.pos.length; k += 3) {
          lo = Math.min(lo, p.pos[k]);
          hi = Math.max(hi, p.pos[k]);
        }
        assert.ok(hi - lo > LIMB_LENGTH[i] * 0.9 && hi - lo < LIMB_LENGTH[i] * 1.9, `part ${i} is ${hi - lo} m for ${LIMB_LENGTH[i]}`);
      }
    });
    assert.ok(tris < 1600, `a man is ${tris} triangles`);
  }
  for (const [name, s] of Object.entries({ helmet: helmet(), hat: hat(), cap: cap(), apron: apron(), pike: pike(), mallet: mallet(), axe: axe(), keg: keg(), musket: musket(), ramrod: ramrod() })) whole(s, name);
});

test("trimmings: each on a stone of a castle, standing out of it, with the gate and the ladders' places left clear", () => {
  const list = castleTrims(layout);
  assert.ok(list.length > 1500 && list.length < 3200, `${list.length} pieces`);
  assert.deepEqual(castleTrims(layout), list, "the same every time");
  const kinds = new Set<Stone["part"]>();
  for (const t of list) {
    const s = layout.stones[t.stone];
    kinds.add(s.part);
    assert.equal(s.castle, t.castle);
    assert.ok(s.material === "stone" && s.plot === undefined && s.organ === undefined);
    assert.ok([t.x, t.y, t.z, t.hx, t.hy, t.hz, ...t.q].every(Number.isFinite) && Math.min(t.hx, t.hy, t.hz) > 0);
    assert.ok(Math.abs(Math.hypot(...t.q) - 1) < 1e-6);
    // Its outer end is a little way out of its stone, never far.
    const [nx, nz] = t.cut ? [0, 0] : looks(t), p = placed(t), b = stoneBounds(s, layout.wedge);
    if (nx || nz) {
      const face = nx * (nx > 0 ? b[3] : b[0]) + nz * (nz > 0 ? b[5] : b[2]);
      const proud = nx * p[0] + nz * p[2] + t.hz - face;
      if (s.part !== "tower" && s.course !== S.towerCourses) assert.ok(proud > 0.02 && proud < 0.3, `${s.part} ${t.stone}: ${proud}`);
    }
    // Nothing hangs in the gateway.
    const [x, y, out] = own(s.castle, p);
    if (out > S.half - 1.2 && y + t.hy < S.gateCourses * S.course) assert.ok(Math.abs(x) + Math.max(t.hx, t.hy) > S.gateHalf, `in the gateway: ${x}, ${y}`);
  }
  assert.deepEqual([...kinds].sort(), ["keep", "merlon", "tower", "wall"]);
  for (const p of PIERS) for (const l of LADDER_SPOTS) assert.ok(Math.abs(Math.abs(l) - p) > PIER_HALF + 0.35, "a ladder can lean beside a pier");
});

test("ivy climbs clear of the gate and the ladders, and each piece clings to one stone", () => {
  const list = growIvy(layout);
  assert.ok(list.length > 800 && list.length < 4500, `${list.length} pieces`);
  assert.deepEqual(growIvy(layout).slice(0, 40), list.slice(0, 40), "the same every time");
  for (const castle of [0, 1]) assert.ok(list.some((p) => layout.stones[p.stone].castle === castle && p.clump === 1));
  for (const p of list) {
    const s = layout.stones[p.stone];
    assert.ok(s.part === "wall" || s.part === "tower" || s.part === "keep");
    assert.ok([p.x, p.y, p.z, p.w, p.h, p.tone, ...p.q, ...p.uv].every(Number.isFinite) && p.w > 0 && p.h > 0);
    assert.ok(p.uv.every((v) => v >= 0 && v <= 1));
    const at = placed(p), b = stoneBounds(s, layout.wedge);
    assert.ok(at[0] > b[0] - 0.6 && at[0] < b[3] + 0.6 && at[1] > b[1] - 0.3 && at[1] < b[4] + 0.3 && at[2] > b[2] - 0.6 && at[2] < b[5] + 0.6, "on its stone");
    const [x, , out] = own(s.castle, at);
    if (s.part === "wall" && out > FRONT - 0.1) for (const l of LADDER_SPOTS) assert.ok(Math.abs(x - l) > p.w / 2 + 0.3, `ivy at ${x} by the ladder at ${l}`);
  }
});

test("hangings: two by each gate, one on each front tower, one on each side of the keep and two in its hall, a shield over the gate", () => {
  const list = placeHangings(layout);
  for (const castle of [0, 1] as const) {
    const mine = list.filter((h) => h.castle === castle);
    assert.equal(mine.filter((h) => h.shield).length, 1);
    const cloth = mine.filter((h) => !h.shield);
    const on = (part: Stone["part"]) => cloth.filter((h) => layout.stones[h.stone].part === part);
    assert.deepEqual([on("wall").length, on("keep").length, on("tower").length], [2, 6, 2]);
    for (const h of on("wall")) {
      const [x, y, out] = own(castle, placed(h));
      assert.ok(Math.abs(out - FRONT) < 0.1 && y - h.h > 2.5, "on the front wall, over a man's head");
      assert.ok(Math.abs(x) - h.w / 2 > S.gateHalf + 0.5, "beside the gate");
      for (const l of LADDER_SPOTS) assert.ok(Math.abs(x - l) > h.w / 2 + 0.35, "a ladder can lean beside it");
    }
    const [sx, sy, out] = own(castle, placed(mine.find((h) => h.shield)!));
    assert.ok(Math.abs(sx) < 0.01 && sy > S.gateCourses * S.course && Math.abs(out - FRONT) < 0.1);
  }
});
