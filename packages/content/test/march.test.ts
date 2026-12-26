import { test } from "node:test";
import assert from "node:assert/strict";
import { allowedOn, bucketAt, buildLayout, DAILY_KINDS, DAILY_PAR, dailyDay, dailyId, dailySiege, dayNumber, DRY, ENGINE_SLOT, EVERY_SIEGE, FIRE, fuelOf, GAME_LAYOUT, GARRISON, GIANT_SLOT, HILL_SLOT, isEngine, LEAN, marchSiege, MATCH_EMPLACEMENTS, OUR_CLOTH, PLOTS, ROADS, ROUNDS, ruinPieces, SIEGES, SLOTS_PER_CASTLE, structureList, TALL, tinder } from "@keepfall/content";

const layout = buildLayout(1, GAME_LAYOUT);

test("four roads, eight sieges and three times five, in order, each with an order, a lord and three honours", () => {
  assert.deepEqual([SIEGES.length, DRY.length, LEAN.length, TALL.length], [8, 5, 5, 5]);
  assert.deepEqual(ROADS, [SIEGES, DRY, LEAN, TALL]);
  assert.deepEqual(EVERY_SIEGE.map((s) => s.n), EVERY_SIEGE.map((_, i) => i + 1));
  assert.equal(EVERY_SIEGE.length, 23);
  assert.equal(new Set(EVERY_SIEGE.map((s) => s.id)).size, 23);
  assert.equal(new Set(EVERY_SIEGE.map((s) => s.lord.name)).size, 23);
  for (const s of EVERY_SIEGE) assert.equal(marchSiege(s.id), s);
  for (const s of EVERY_SIEGE) {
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

/** How far apart two colours look (CIE L*a*b*, D65): 10 is a shade of the same, 40 cannot be mistaken. */
function apart(a: number, b: number): number {
  const lab = (h: number) => {
    const [r, g, u] = [16, 8, 0].map((s) => ((h >> s) & 255) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * u) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * u, (0.0193 * r + 0.1192 * g + 0.9505 * u) / 1.08883].map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

test("nobody dresses his men in anything you could take for ours", () => {
  for (const s of EVERY_SIEGE) assert.ok(apart(s.lord.cloth, OUR_CLOTH) > 40, `${s.lord.name}: ${apart(s.lord.cloth, OUR_CLOTH).toFixed(0)}`);
  for (let d = 20000; d < 20400; d++) {
    const { lord } = dailySiege(d);
    assert.ok(apart(lord.cloth, OUR_CLOTH) > 40, `${lord.name} on day ${d}: ${apart(lord.cloth, OUR_CLOTH).toFixed(0)}`);
  }
});

test("every siege's castle can be built: a gun you ride, guns its slots take, buildings its plots take", () => {
  for (const s of EVERY_SIEGE) {
    const r = s.rules;
    // (You may start on a giant's shoulder, if there is one of yours to sit on from the first.)
    if (s.ride === GIANT_SLOT) assert.ok(r.giants?.some((g) => g.team === 1 && g.at === 0), `${s.id}: nobody to ride`);
    else assert.ok(r.guns[1][s.ride], `${s.id}: you start at an empty place`);
    // A road is walked by as many giants as the goal, or an honour, asks for.
    const tall = (team: number) => (r.giants ?? []).filter((g) => g.team === team).length;
    if (r.goal.kind === "giants") assert.ok(tall(0) >= r.goal.count, s.id);
    const felled = r.honours.find((h) => h.kind === "felled");
    if (felled?.kind === "felled" && !r.nations) assert.ok(tall(0) >= felled.min, s.id);
    if (r.honours.some((h) => h.kind === "headless")) assert.ok(tall(0) > 0, s.id);
    if (r.honours.some((h) => h.kind === "spared")) assert.ok(tall(1) > 0, s.id);
    for (const c of [0, 1] as const) {
      assert.ok(r.guns[c].length >= 8 && r.guns[c].length <= SLOTS_PER_CASTLE, s.id);
      r.guns[c].forEach((w, slot) => {
        const e = MATCH_EMPLACEMENTS.find((x) => x.id === (c === 1 ? slot : SLOTS_PER_CASTLE + slot))!;
        // (An engine cannot be bought: a siege puts one on its own ground, or a catapult on a tower's top.)
        if (w && isEngine(w)) assert.ok(slot === ENGINE_SLOT || (w === "catapult" && [2, 3, 6].includes(slot)), `${s.id}: ${w} on slot ${slot}`);
        // (Nor can the gun on a hill: where there is one, there are men on the hill to serve it, or companies to send up.)
        else if (w && slot === HILL_SLOT) assert.ok(r.hills?.[c] || r.barracks[c], s.id);
        else if (w && e.empty) assert.ok(e.allowed?.includes(w), `${s.id}: ${w} on slot ${slot}`);
      });
      const plots = new Set<number>();
      for (const b of r.buildings[c]) {
        assert.ok(b.plot < PLOTS.length && allowedOn(b.kind, b.plot) && !plots.has(b.plot), `${s.id}: ${b.kind} on ${b.plot}`);
        plots.add(b.plot);
      }
    }
    if (r.goal.kind === "magazine") assert.ok(r.buildings[0].some((b) => b.kind === "magazine"), s.id);
    // Enough wagons are sent, one after another, for the goal to be met.
    if (r.goal.kind === "wagons") assert.ok(r.wagons?.castle === 0 && r.wagons.at.length > r.goal.count && r.wagons.at.every((t, i, a) => !i || t > a[i - 1] + 20), s.id);
    if (r.goal.kind === "guns") assert.ok(r.guns[0].filter(Boolean).length >= r.goal.count, s.id);
    for (const w of r.waves) assert.ok(w.units.length > 0 && w.units.length <= 14, s.id);
    // A gun that starts with its other round in it has the building that round comes from.
    if (s.loaded) {
      const def = ROUNDS[r.guns[1][s.ride]!]![s.loaded - 1];
      assert.ok(def && r.buildings[1].some((b) => b.kind === def.needs), `${s.id}: nothing to heat it with`);
    }
    for (const n of r.garrison) assert.ok(n <= GARRISON.posts.length, `${s.id}: a garrison of ${n}, and posts for ${GARRISON.posts.length}`);
    // Men sent by the script are all that come: an honour for knocking them down asks for no more than most of them.
    const kills = r.honours.find((h) => h.kind === "kills");
    if (kills?.kind === "kills" && !r.barracks[0]) assert.ok(r.waves.reduce((n, w) => n + w.units.length, 0) * 0.8 >= kills.min, `${s.id}: ${kills.min} to knock down`);
    if (r.goal.kind === "kills") assert.ok(r.waves.reduce((n, w) => n + w.units.length, 0) >= r.goal.count * 1.5, `${s.id}: enough men, and some to spare`);
    // Enough to burn: his gallery, and what stands in his yard.
    if (r.goal.kind === "burn") {
      const yard = new Set(r.buildings[0].map((b) => b.plot));
      const wood = layout.stones.filter((x) => x.castle === 0 && tinder(x) !== null && ((x.part === "gallery" && r.galleries?.[0]) || (x.plot !== undefined && yard.has(x.plot)))).length;
      assert.ok(wood >= r.goal.count * 1.25, `${s.id}: ${wood} timbers`);
    }
  }
});

test("a new thing is taught before it is asked for", () => {
  const seen = { rack: false, army: false, build: false, powder: false, volley: false, eye: false, works: false, rounds: false };
  let fresh = 0;
  for (const s of EVERY_SIEGE) {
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
  assert.equal(fresh, 8);
  assert.ok(SIEGES.every((s) => !s.shows.rounds), "no other round is spoken of on the first road");
});

test("fire's numbers hold together: water reaches as high as the wall, a beam outlasts a board, and nothing burns for ever", () => {
  assert.ok(bucketAt(1) === FIRE.bucket.water && bucketAt(8) < bucketAt(4) && bucketAt(60) === FIRE.bucket.least);
  assert.ok(fuelOf({ hx: 0.1, hy: 0.1, hz: 0.1 }) < fuelOf({ hx: 1.4, hy: 0.15, hz: 1.2 }));
  for (const s of layout.stones) if (tinder(s) !== null) assert.ok(fuelOf(s) >= 60 && fuelOf(s) <= FIRE.most);
  // A keep's boards take longest to catch and thatch the least.
  assert.ok(FIRE.limit.storey > FIRE.limit.plaster && FIRE.limit.plaster > FIRE.limit.wood && FIRE.limit.wood > FIRE.limit.roof);
});

test("ruins take masonry away, the same pieces every time, and never the keep", () => {
  for (const s of EVERY_SIEGE) {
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
      const e = MATCH_EMPLACEMENTS.find((x) => x.id === (c === 1 ? slot : SLOTS_PER_CASTLE + slot))!;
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
