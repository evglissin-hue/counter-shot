import { test } from "node:test";
import assert from "node:assert/strict";
import { MID_Z } from "@keepfall/content";
import {
  BARE,
  TREE_FADE,
  TREE_KINDS,
  TREE_NEAR_X,
  TREE_NEAR_Z,
  deadTree,
  drawsAsCard,
  drawsAsModel,
  fallenLog,
  gorse,
  inWinter,
  shrub,
  spruce,
  stump,
  treeCardShare,
  treeEdgeDistance,
  triangleCount,
  type Soup,
  type TreeKind,
} from "../src/render/treeShapes";
import { cardStats, packCards, rasterCard } from "../src/render/treeRaster";

const PAL = { leaf: 0x24382a, leafLight: 0x3a5238, leafDark: 0x15241a, trunk: 0x2e251d };

function bounds(s: Soup) {
  let minY = 1e9, maxY = -1e9, maxR = 0;
  for (let i = 0; i < s.pos.length; i += 3) {
    minY = Math.min(minY, s.pos[i + 1]);
    maxY = Math.max(maxY, s.pos[i + 1]);
    maxR = Math.max(maxR, Math.hypot(s.pos[i], s.pos[i + 2]));
  }
  return { minY, maxY, maxR };
}

/** The width (max x extent) between two heights, from the points its wood runs through and its leaves hang from. */
function widthAt(s: Soup, y0: number, y1: number, part = -1): number {
  let w = 0;
  for (let i = 0; i < s.pos.length; i += 3) if (s.pos[i + 1] >= y0 && s.pos[i + 1] < y1 && (part < 0 || s.part[i / 3] === part)) w = Math.max(w, Math.abs(s.pos[i]));
  return w;
}

/** How low its leaves come. */
function lowestLeaf(s: Soup): number {
  let y = Infinity;
  s.part.forEach((p, i) => {
    if (p) y = Math.min(y, s.pos[i * 3 + 1] + Math.min(0, s.off[i * 2 + 1]));
  });
  return y;
}

const kind = (id: string): TreeKind => TREE_KINDS.find((k) => k.id === id)!;

test("every kind is deterministic and well formed", () => {
  for (const k of TREE_KINDS) {
    const a = k.build(), b = k.build();
    assert.deepEqual(a.pos, b.pos, k.id);
    assert.deepEqual(a.idx, b.idx, k.id);
    assert.equal(a.part.length, a.pos.length / 3);
    assert.equal(a.shade.length, a.pos.length / 3);
    assert.ok(a.idx.every((i) => i >= 0 && i < a.pos.length / 3), `${k.id} indices in range`);
    assert.ok(a.pos.every(Number.isFinite), `${k.id} finite`);
    assert.ok(bounds(a).minY > -0.2, `${k.id} stands on the ground`);
  }
});

test("a spruce is narrow at the top: a spire above its tiers, its branches clear of the ground", () => {
  const s = kind("spruce-a").build();
  const b = bounds(s);
  assert.ok(b.maxY > 9.5 && b.maxY < 9.7);
  assert.ok(widthAt(s, 8.7, 9.7) < 0.9, "the spire is slender");
  assert.ok(widthAt(s, 1.9, 3.5) > 1.5, "the lower tiers are broad");
  assert.ok(widthAt(s, 0, 0.5, 0) < 0.3, "the trunk is a trunk");
  assert.ok(lowestLeaf(s) > 0.3, `the lowest branches hang to ${lowestLeaf(s)}`);
  // The outline narrows going up: width in each third is under the one below it.
  const w1 = widthAt(s, 2, 4.5), w2 = widthAt(s, 4.5, 7), w3 = widthAt(s, 7, 9.7);
  assert.ok(w1 > w2 && w2 > w3);
});

test("sky shows through an oak's crown, a dead tree is mostly sky, and a crown stands on a bare trunk", () => {
  const o = kind("oak-a").build();
  const so = cardStats(rasterCard(o, PAL, 200)), sd = cardStats(rasterCard(deadTree({ seed: 5, limbs: 5 }), PAL, 200)), ss = cardStats(rasterCard(kind("spruce-a").build(), PAL, 200));
  assert.ok(so.gaps > 0.03, `oak gaps ${so.gaps}`);
  assert.ok(lowestLeaf(o) > 1.7 && lowestLeaf(kind("birch").build()) > 1, "you can walk under it");
  assert.ok(sd.gaps > so.gaps, "a dead tree is mostly bare sky");
  assert.ok(so.covered > 0.15 && so.covered < 0.5, `oak coverage ${so.covered}`);
  assert.ok(ss.covered > 0.2, `spruce coverage ${ss.covered}`);
});

test("the triangle budget of a model stays modest", () => {
  for (const k of TREE_KINDS) {
    const n = triangleCount(k.build());
    assert.ok(n > 100 && n < 400, `${k.id} has ${n} triangles`);
  }
  for (const [name, s, most] of [["a shrub", shrub(51), 24], ["gorse", gorse(52), 24], ["a log", fallenLog(81), 220], ["a stump", stump(83), 160]] as const) {
    assert.ok(triangleCount(s) <= most, `${name} has ${triangleCount(s)}`);
    assert.ok(s.pos.every(Number.isFinite) && s.nor.every(Number.isFinite), `${name} is finite`);
    assert.ok(s.idx.every((i) => i >= 0 && i < s.part.length), `${name} is whole`);
  }
});

test("a bent trunk is one piece: every ring of it is shared by the length above and the one below", () => {
  const s = deadTree({ seed: 5, limbs: 0 });
  // Four joints of a six-sided trunk come first: 4 rings of 7 points, 3 lengths of 12 triangles.
  const used = new Map<number, number>();
  for (const i of s.idx.slice(0, 3 * 36)) used.set(i, (used.get(i) ?? 0) + 1);
  assert.equal(used.size, 28);
  for (let ring = 1; ring < 3; ring++) for (let k = 0; k < 7; k++) assert.ok(used.get(ring * 7 + k)! >= 3, `ring ${ring} point ${k}`);
});

test("the card painter fills a silhouette, leaves its edge soft and the empty pixels coloured", () => {
  const img = rasterCard(spruce({ seed: 47, whorls: 11, fingers: 8, height: 8.6, radius: 2.1 }), PAL, 128);
  assert.equal(img.height, 128);
  assert.equal(img.data.length, img.width * img.height * 4);
  let soft = 0, solid = 0, empty = 0;
  for (let i = 3; i < img.data.length; i += 4) {
    const a = img.data[i];
    if (a === 0) empty++;
    else if (a === 255) solid++;
    else soft++;
  }
  assert.ok(solid > 500 && soft > 100 && empty > 1000, `${solid} solid, ${soft} soft, ${empty} empty`);
  // Empty pixels carry the mean colour, not black.
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3] === 0) {
    assert.ok(img.data[i + 1] > 10);
    break;
  }
  // The card is as wide and tall as the model.
  assert.ok(Math.abs(img.tall - 8.6 * 1.02) < 0.3);
});

test("a card is painted as the material paints: dark in the shade, light at the tips, wood brown", () => {
  /** The mean colour of a card's covered pixels. */
  const mean = (s: Soup) => {
    const { data } = rasterCard(s, PAL, 64), sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) {
      n++;
      for (const k of [0, 1, 2]) sum[k] += data[i + k];
    }
    return sum.map((v) => v / n);
  };
  const s = kind("oak-a").build(), shaded = (k: number) => mean({ ...s, shade: s.shade.map(() => k) });
  const dark = shaded(0.1), lit = shaded(1), wood = mean(kind("dead").build());
  assert.ok(lit.every((v, k) => v > dark[k] * 1.2), `${lit} for ${dark}`);
  assert.ok(wood[0] > wood[2], `${wood}`);
});

test("the near and far split: a model inside the battlefield box, a card beyond it, both in the fade", () => {
  assert.equal(treeEdgeDistance(0, MID_Z), 0);
  assert.equal(treeEdgeDistance(TREE_NEAR_X, MID_Z + TREE_NEAR_Z), 0);
  assert.equal(treeEdgeDistance(TREE_NEAR_X + 10, MID_Z), 10);
  assert.ok(Math.abs(treeEdgeDistance(TREE_NEAR_X + 30, MID_Z + TREE_NEAR_Z + 40) - 50) < 1e-9);
  for (const d of [0, 1, TREE_FADE / 2, TREE_FADE - 1]) assert.ok(drawsAsModel(d), `model at ${d}`);
  assert.ok(!drawsAsModel(TREE_FADE) && !drawsAsModel(500));
  assert.ok(!drawsAsCard(0) && drawsAsCard(0.01) && drawsAsCard(500));
  // The crossfade: all model at the edge, all card at the end of the fade, monotone between.
  assert.equal(treeCardShare(0), 0);
  assert.equal(treeCardShare(TREE_FADE), 1);
  let last = 0;
  for (let d = 0; d <= TREE_FADE; d += 1) {
    const c = treeCardShare(d);
    assert.ok(c >= last);
    last = c;
  }
  // Every tree is drawn as at least one of them: the two ranges overlap, never leave a gap.
  for (let d = 0; d < 600; d += 0.5) assert.ok(drawsAsModel(d) || drawsAsCard(d), `at ${d}`);
});

test("the far trees' pictures lie side by side on one sheet, and keep their cover as they grow small", () => {
  const pics = TREE_KINDS.map((k) => [k.id, rasterCard(k.build(), PAL, 64)] as const);
  const sheet = packCards(pics, 256);
  assert.equal(sheet.levels[0].data.length, sheet.width * sheet.height * 4);
  assert.equal(sheet.levels[sheet.levels.length - 1].width, 1);
  const boxes = [...sheet.cells.values()];
  assert.equal(boxes.length, TREE_KINDS.length);
  boxes.forEach((a, i) => {
    assert.ok(a.u >= 0 && a.v >= -1e-9 && a.u + a.w <= 1 && a.v + a.h <= 1 + 1e-9, "on the sheet");
    for (const b of boxes.slice(i + 1)) assert.ok(a.u + a.w <= b.u || b.u + b.w <= a.u || a.v + a.h <= b.v + 1e-9 || b.v + b.h <= a.v + 1e-9, "no two overlap");
  });
  const cover = (n: number) => {
    const { width, height, data } = sheet.levels[n];
    let on = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 127) on++;
    return on / (width * height);
  };
  for (let n = 1; n < 5; n++) assert.ok(Math.abs(cover(n) - cover(0)) < 0.05, `level ${n}: ${cover(n)} for ${cover(0)}`);
});

test("in winter a leafy tree is a thing of twigs: the same wood, less in the crown, more sky", () => {
  for (const k of TREE_KINDS.filter((t) => BARE[t.species])) {
    const s = k.build(), w = inWinter(s, BARE[k.species]!);
    assert.deepEqual(w.idx, s.idx);
    assert.deepEqual(w.pos, s.pos);
    s.part.forEach((p, i) => {
      if (p) assert.ok(w.uv[i * 2] >= 0.75 - 1e-6 && w.uv[i * 2] <= 0.875 + 1e-6 && w.uv[i * 2 + 1] <= 0.25 + 1e-6, "it wears the twigs' cell");
      else assert.equal(w.uv[i * 2], s.uv[i * 2]);
    });
    const a = cardStats(rasterCard(s, PAL, 128)), b = cardStats(rasterCard(w, PAL, 128));
    assert.ok(b.covered < a.covered * 0.8 && b.gaps > a.gaps, `${k.id}: ${b.covered} for ${a.covered}`);
  }
});
