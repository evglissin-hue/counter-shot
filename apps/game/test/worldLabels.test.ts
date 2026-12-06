import { test } from "node:test";
import assert from "node:assert/strict";
import { DIST } from "@keepfall/content";
import { WORLD_LABELS, boxFits, boxesMeet, keepTop, labelBox, labelsFor, onScreen, type LabelsInput } from "../src/ui/worldLabels";

const enemy = keepTop(0), own = keepTop(1);
const base: LabelsInput = { t: 1, view: "sight", sinceOverview: Infinity, blocked: false, enemy, own, gun: { x: 0, z: -DIST + 60 } };

test("the keeps' tops: castle 0 at the origin, castle 1 mirrored at -DIST, a floor gone lowers the top", () => {
  assert.deepEqual(enemy, { x: 0, y: 20, z: 4 });
  assert.deepEqual(own, { x: 0, y: 20, z: -DIST - 4 });
  assert.equal(keepTop(0, 2).y, 13.5);
  assert.equal(keepTop(0, 1).y, 7);
  assert.equal(keepTop(0, 0).y, 7);
  assert.equal(keepTop(0, 9).y, 20);
});

test("both labels in the first 12 s, the enemy's with the ground range in metres", () => {
  const o = labelsFor(base);
  assert.equal(o.enemy.show, true);
  assert.equal(o.own.show, true);
  // From z = -90 to the enemy keep at z = 4: 94 m.
  assert.equal(o.enemy.text, "Enemy keep, 94 m");
  assert.equal(o.own.text, "Your keep");
  const off = labelsFor({ ...base, gun: { x: 3.4, z: -DIST + 60 } });
  assert.equal(off.enemy.text, `Enemy keep, ${Math.round(Math.hypot(3.4, 94))} m`);
});

test("none before the match is up or after 12 s", () => {
  assert.equal(labelsFor({ ...base, t: -1 }).enemy.show, false);
  assert.equal(labelsFor({ ...base, t: WORLD_LABELS.start }).enemy.show, false);
  assert.equal(labelsFor({ ...base, t: 30 }).own.show, false);
});

test("4 s each time the overview opens, with no range there", () => {
  const o = labelsFor({ ...base, t: 60, view: "overview", sinceOverview: 1 });
  assert.equal(o.enemy.show, true);
  assert.equal(o.enemy.text, "Enemy keep");
  assert.equal(labelsFor({ ...base, t: 60, view: "overview", sinceOverview: 4 }).enemy.show, false);
  // Left the overview: the overview's 4 s do not follow into the sight.
  assert.equal(labelsFor({ ...base, t: 60, view: "sight", sinceOverview: 1 }).enemy.show, false);
  // The first 12 s in the overview: no range either.
  assert.equal(labelsFor({ ...base, view: "overview" }).enemy.text, "Enemy keep");
});

test("hidden while a menu, the build menu or photo mode is up", () => {
  const o = labelsFor({ ...base, blocked: true });
  assert.equal(o.enemy.show, false);
  assert.equal(o.own.show, false);
  assert.equal(labelsFor({ ...base, t: 60, view: "overview", sinceOverview: 0, blocked: true }).own.show, false);
});

test("no gun, no range", () => {
  assert.equal(labelsFor({ ...base, gun: null }).enemy.text, "Enemy keep");
});

test("a label that would meet the opening card waits; one clear of it shows", () => {
  const card = { left: 300, top: 160, right: 660, bottom: 280 };
  assert.equal(boxesMeet(labelBox({ x: 480, y: 230 }, "Enemy keep, 138 m"), card), true);
  // Just under the card: the pill (46 px over its foot) reaches into it.
  assert.equal(boxesMeet(labelBox({ x: 480, y: 300 }, "Enemy keep"), card), true);
  assert.equal(boxesMeet(labelBox({ x: 480, y: 330 }, "Enemy keep"), card), false);
  assert.equal(boxesMeet(labelBox({ x: 100, y: 230 }, "Your keep"), card), false);
  const b = labelBox({ x: 200, y: 100 }, "Your keep");
  assert.equal(b.bottom, 100);
  assert.equal(b.top, 54);
  assert.ok(b.left < 200 && b.right > 200);
});

test("off screen or behind the camera: hidden, never clamped", () => {
  assert.equal(onScreen(null, 800, 600), null);
  assert.equal(onScreen({ x: -1, y: 10 }, 800, 600), null);
  assert.equal(onScreen({ x: 801, y: 10 }, 800, 600), null);
  assert.equal(onScreen({ x: 10, y: 601 }, 800, 600), null);
  assert.equal(onScreen({ x: Number.NaN, y: 10 }, 800, 600), null);
  assert.deepEqual(onScreen({ x: 400, y: 300 }, 800, 600), { x: 400, y: 300 });
  // A label whose pill would run off an edge hides too.
  assert.equal(boxFits(labelBox({ x: 400, y: 300 }, "Your keep"), 800, 600), true);
  assert.equal(boxFits(labelBox({ x: 790, y: 300 }, "Your keep"), 800, 600), false);
  assert.equal(boxFits(labelBox({ x: 400, y: 20 }, "Your keep"), 800, 600), false);
});
