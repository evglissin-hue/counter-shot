import { test } from "node:test";
import assert from "node:assert/strict";
import { dailySiege, EVERY_SIEGE, ROADS } from "@keepfall/content";
import { Burin } from "../src/march/engrave";
import { PLATE_H, PLATE_W, vignette } from "../src/march/vignettes";
import { lay, roadMap, SHEETS, wayTo } from "../src/march/roadMap";
import { sealArt } from "../src/march/art";

/** Where the marks of a drawing begin (the absolute moves in its paths). */
const starts = (svg: string): Array<[number, number]> => [...svg.matchAll(/M(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

test("every siege of the roads has an engraving of its own, cut the same way each time, on its plate", () => {
  const seen = new Set<string>();
  for (const s of EVERY_SIEGE) {
    const v = vignette(s);
    assert.equal(vignette(s), v, s.id);
    assert.ok(!/NaN|undefined|Infinity/.test(v), s.id);
    assert.ok(v.includes('class="f"'), `${s.id} flies its lord's flag`);
    assert.ok(/class="w /.test(v), `${s.id} can be coloured`);
    for (const [x, y] of starts(v)) assert.ok(x > -6 && x < PLATE_W + 6 && y > -4 && y < PLATE_H + 2, `${s.id}: ${x} ${y}`);
    seen.add(v.replace(/^<svg[^>]*>/, ""));
  }
  assert.equal(seen.size, EVERY_SIEGE.length, "no two alike");
});

test("a day's siege borrows the engraving that shows what it is after", () => {
  const body = (v: string) => v.replace(/^<svg[^>]*>/, "");
  for (let day = 20800; day < 20804; day++) {
    const s = dailySiege(day), like = { magazine: "powder", towers: "toll", guns: "brothers", keep: "quoin" }[s.rules.goal.kind as "keep"];
    assert.equal(body(vignette(s)), body(vignette(EVERY_SIEGE.find((q) => q.id === like)!)));
  }
});

test("shade is ruled inside the shape it is on", () => {
  const box: Array<[number, number]> = [[10, 10], [40, 10], [40, 30], [10, 30]];
  for (const angle of [0, 30, 62, 90, -40]) {
    const d = new Burin(3).hatch("a", box, angle, 2).done();
    const p = [...d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
    assert.ok(p.length > 10);
    for (const [x, y] of p) assert.ok(x >= 9.9 && x <= 40.1 && y >= 9.9 && y <= 30.1, `${angle}: ${x} ${y}`);
  }
});

test("each road has its sheet", () => assert.equal(SHEETS.length, ROADS.length));

test("a road has a place for every castle, however many it has, and goes to all of them", () => {
  for (const S of SHEETS)
    for (let count = 2; count <= 9; count++) {
      const { stops, river, near } = lay(S, count), way = wayTo(stops, count);
      assert.equal(stops.length, count);
      for (const [x, y] of stops) assert.ok(x > 5 && x < 95 && way.some(([a, b]) => Math.abs(a - x) < 1e-6 && Math.abs(b - y) < 1e-6));
      for (let i = 1; i < way.length; i++) assert.ok(way[i][0] > way[i - 1][0], "it never turns back");
      assert.ok(near > 0 && near < count);
      // Down the middle: past the castles on this side of it, and before those on the other.
      const across = (y: number) => river.reduce((p, q) => (Math.abs(q[1] - y) < Math.abs(p[1] - y) ? q : p))[0];
      stops.forEach(([x, y], k) => assert.ok(k < near ? across(y) > x : across(y) < x, `${S.name}, ${count} castles: the river at ${k}`));
    }
});

test("the country beside a road is the same whoever holds it, and keeps clear of the castles", () => {
  const country = (m: string) => /<g class="country">(.*?)<\/g>/.exec(m)![1];
  SHEETS.forEach((S, road) => {
    for (const count of [ROADS[road].length, 4, 7])
      for (const [w, h, size] of [[1300, 640, 164], [776, 262, 92]]) {
        const { stops } = lay(S, count), bare = roadMap(S, w, h, size, stops.map(() => false), 1), ours = roadMap(S, w, h, size, stops.map(() => true), count);
        assert.equal(country(bare), country(ours));
        assert.equal(/<g class="washes">(.*?)<\/g>/.exec(bare)![1], "", "no colour before a castle is taken");
        assert.equal((/<g class="washes">(.*?)<\/g>/.exec(ours)![1].match(/z/g) ?? []).length, count);
        for (const [x, y] of starts(country(bare)))
          for (const [a, b] of stops) {
            // (An engraving reaches a little below the point its castle stands on, and most of its height above.)
            const down = y - (b / 100) * h;
            assert.ok(Math.abs(x - (a / 100) * w) > size * 0.3 || down < size * -0.62 || down > size * 0.13, `${S.name}, ${count} castles: ${x} ${y}`);
          }
      }
  });
});

test("a seal says what it is for, earned or not", () => {
  for (const s of [...EVERY_SIEGE, dailySiege(20813)])
    s.rules.honours.forEach((h, k) => {
      const on = sealArt(true, h.kind, k), off = sealArt(false, h.kind, k);
      const device = / d="([^"]+)" opacity/.exec(off)![1];
      assert.ok(on.includes(device), `${s.id} ${h.kind}`);
      assert.ok(!/undefined|NaN/.test(on + off));
    });
});
