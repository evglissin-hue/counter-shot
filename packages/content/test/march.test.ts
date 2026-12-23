import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedOn, buildLayout, DAILY_KINDS, DAILY_PAR, dailyDay, dailyId, dailySiege, dayNumber, GAME_LAYOUT, marchSiege, PLOTS, ruinPieces, SIEGES, MATCH_EMPLACEMENTS, structureList } from "@keepfall/content";

const layout = buildLayout(1, GAME_LAYOUT);

test("eight sieges, in order, each with an order, a lord and three honours", () => {
  assert.equal(SIEGES.length, 8);
  assert.deepEqual(SIEGES.map((s) => s.n), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(new Set(SIEGES.map((s) => s.id)).size, 8);
  for (const s of SIEGES) {
    assert.equal(s.honours.length, 3, s.id);
    assert.equal(s.rules.honours.length, 3, s.id);
    assert.equal(new Set(s.honours).size, 3, s.id);
    for (const t of [s.name, s.brief, s.order, s.toy, s.won, s.lord.name, s.lord.style, ...s.honours]) {
      assert.ok(t.length > 0, s.id);
      assert.ok(!/[\u2013\u2014]/.test(t), `${s.id}: a dash in "${t}"`);
    }
    assert.ok(s.brief.length < 260 && s.order.length < 48, `${s.id}: too long to read before a battle`);
  }
});

test("every siege's castle can be built: a gun you ride, guns its slots take, buildings its plots take", () => {
  for (const s of SIEGES) {
    const r = s.rules;
    assert.ok(r.guns[1][s.ride], `${s.id}: you start at an empty place`);
    for (const c of [0, 1] as const) {
      assert.equal(r.guns[c].length, 8, s.id);
      r.guns[c].forEach((w, slot) => {
        const e = MATCH_EMPLACEMENTS.find((x) => x.id === (c === 1 ? slot : 8 + slot))!;
        if (w && e.empty) assert.ok(e.allowed?.includes(w), `${s.id}: ${w} on slot ${slot}`);
      });
      const plots = new Set<number>();
      for (const b of r.buildings[c]) {
        assert.ok(b.plot < PLOTS.length && allowedOn(b.kind, b.plot) && !plots.has(b.plot), `${s.id}: ${b.kind} on ${b.plot}`);
        plots.add(b.plot);
      }
    }
    if (r.goal.kind === "magazine") assert.ok(r.buildings[0].some((b) => b.kind === "magazine"), s.id);
    if (r.goal.kind === "guns") assert.ok(r.guns[0].filter(Boolean).length >= r.goal.count, s.id);
    for (const w of r.waves) assert.ok(w.units.length > 0 && w.units.length <= 12, s.id);
  }
});

test("a new thing is taught before it is asked for", () => {
  const seen = { rack: false, army: false, build: false, powder: false, volley: false, eye: false, works: false };
  let fresh = 0;
  for (const s of SIEGES) {
    let now = 0;
    for (const k of Object.keys(seen) as (keyof typeof seen)[]) {
      if (s.shows[k] && !seen[k]) {
        seen[k] = true;
        now++;
      }
    }
    // Never more than two or three at once: building brings its masons with it, the mason's eye its powder.
    assert.ok(now <= 2, `${s.id} shows ${now} new things at once`);
    fresh += now;
    // The volley's honour only where the volley is shown, and so on.
    for (const h of s.rules.honours) {
      if (h.kind === "volleys") assert.ok(s.shows.volley, s.id);
      if (h.kind === "built") assert.ok(s.shows.build, s.id);
    }
  }
  assert.equal(fresh, 7);
});

test("ruins take masonry away, the same pieces every time, and never the keep", () => {
  for (const s of SIEGES) {
    const a = ruinPieces(layout, s.rules.ruins), b = ruinPieces(layout, s.rules.ruins);
    assert.deepEqual(a, b, s.id);
    assert.equal(a.length > 0, s.rules.ruins.length > 0, s.id);
    for (const id of a) assert.ok(layout.stones[id].part !== "keep" && layout.stones[id].castle === 0, `${s.id}: ${id}`);
  }
  // The toll house keeps the two towers it asks you to bring down.
  const toll = new Set(ruinPieces(layout, SIEGES[0].rules.ruins));
  const list = structureList(layout);
  for (const t of [1, 2]) assert.ok(list[t].stones.every((id) => !toll.has(id)), `front tower ${t} is whole`);
});

// ---- today's siege ------------------------------------------------------------------------

test("a day has one siege, the same for everyone, and its id brings it back", () => {
  const day = dayNumber(2026, 12, 22);
  assert.equal(day, 20809);
  assert.equal(dayNumber(2027, 1, 1) - dayNumber(2026, 12, 31), 1);
  // Every day of forty years follows the one before it, leap days and all, from a known one.
  const len = (y: number, m: number) => (m === 2 ? (y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0) ? 29 : 28) : [4, 6, 9, 11].includes(m) ? 30 : 31);
  assert.deepEqual([dayNumber(1970, 1, 1), dayNumber(2000, 3, 1)], [0, 11017]);
  let n = dayNumber(2010, 1, 1);
  for (let y = 2010; y < 2050; y++) for (let m = 1; m <= 12; m++) for (let d = 1; d <= len(y, m); d++) assert.equal(dayNumber(y, m, d), n++, `${y}-${m}-${d}`);
  assert.deepEqual(dailySiege(day), dailySiege(day));
  assert.deepEqual(marchSiege(dailyId(day)), dailySiege(day));
  assert.deepEqual([dailyDay(dailyId(day)), dailyDay("toll"), dailyDay("daily:x")], [day, null, null]);
});

test("four years of days: each can be built, has its goal in it, and is not the day before again", () => {
  const seen = new Set<string>();
  for (let d = 20809; d < 20809 + 1461; d++) {
    const s = dailySiege(d), r = s.rules;
    assert.ok(r.guns[1][s.ride], `${d}: an empty place to start at`);
    for (const c of [0, 1] as const) r.guns[c].forEach((w, slot) => {
      const e = MATCH_EMPLACEMENTS.find((x) => x.id === (c === 1 ? slot : 8 + slot))!;
      if (w) assert.ok(e.empty ? e.allowed?.includes(w) : e.weapon === w, `${d}: ${w} on ${slot}`);
    });
    for (const c of [0, 1] as const) {
      const plots = r.buildings[c].map((b) => b.plot);
      assert.equal(new Set(plots).size, plots.length, `${d}: two buildings on a plot`);
      for (const b of r.buildings[c]) assert.ok(allowedOn(b.kind, b.plot), `${d}: ${b.kind} on ${b.plot}`);
    }
    if (r.goal.kind === "guns") assert.equal(r.guns[0].filter(Boolean).length, r.goal.count, String(d));
    if (r.goal.kind === "towers") assert.equal(4 - r.ruins.filter((x) => "tower" in x).length, r.goal.count, String(d));
    assert.notEqual(r.goal.kind, dailySiege(d + 1).rules.goal.kind);
    assert.ok(!/[\u2013\u2014]/.test(s.brief + s.order + s.honours.join()) && s.order.length < 48, String(d));
    seen.add(JSON.stringify([s.lord, s.mood, r]));
  }
  assert.ok(seen.size > 1400, `only ${seen.size} different days`);
  for (const k of DAILY_KINDS) assert.ok(DAILY_PAR[k].fine < DAILY_PAR[k].good);
});
