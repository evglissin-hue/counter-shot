import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutFor, LINE, MATCH_EMPLACEMENTS, SLOTS_PER_CASTLE, WEAPONS, type Emplacement, type Stone } from "@keepfall/content";
import { BOLT_STRIDE, BoltNews, BoltOn, EVENT_STRIDE, EventKind, FIRE_STRIDE, LINE_STRIDE, LineNews, LineOn, LineState, OutCause, type FrameData } from "@keepfall/sim";
import { LINES, pieceAt, RopeWatch, type RopeCase, type RopeNews, type RopeView } from "../src/march/ropeWatch.ts";
import { reword, talkOf } from "../src/march/voice.ts";

const ME = 1 as const;
/** Ours is the Timber Hold (castle 1), theirs the Square. */
const layout = layoutFor(["square", "hold"]);
/** Both sides have a harpoon on the meadow, and guns on their walls. */
const OURS = 8, THEIRS = SLOTS_PER_CASTLE + 8;
const guns: Emplacement[] = MATCH_EMPLACEMENTS.map((e) => (e.id === OURS || e.id === THEIRS ? { ...e, weapon: "harpoon", empty: undefined } : { ...e }));
const piece = (castle: number, part: Stone["part"]) => layout.stones.find((s) => s.castle === castle && s.part === part && s.y > 2)!;

interface Row {
  emp?: number;
  state?: LineState;
  on?: LineOn;
  at?: readonly [number, number, number];
  strain?: number;
  gone?: number;
}
/** A frame: its tick, the ropes that are out, its events, the bolts that stick, how many pieces of a castle burn. */
function frame(tick: number, o: { ropes?: Row[]; events?: number[][]; bolts?: number[][]; burns?: [castle: number, n: number] } = {}): FrameData {
  const ropes = o.ropes ?? [], events = o.events ?? [], bolts = o.bolts ?? [];
  const lines = new Float32Array(ropes.length * LINE_STRIDE), e = new Float32Array(events.length * EVENT_STRIDE), b = new Float32Array(bolts.length * BOLT_STRIDE);
  ropes.forEach((r, i) => lines.set([r.emp ?? OURS, r.state ?? LineState.Fast, r.on ?? LineOn.Stone, ...(r.at ?? [0, 0, 0]), 0, 0, 1, r.strain ?? 0, 0, r.gone ?? 0, 90, 1], i * LINE_STRIDE));
  events.forEach((v, i) => e.set(v, i * EVENT_STRIDE));
  bolts.forEach((v, i) => b.set(v, i * BOLT_STRIDE));
  const burning = o.burns ? layout.stones.filter((s) => s.castle === o.burns![0]).slice(0, o.burns[1]) : [], fires = new Float32Array(burning.length * FIRE_STRIDE);
  burning.forEach((s, i) => fires.set([s.id, s.x, s.y, s.z, 1, 1], i * FIRE_STRIDE));
  return { tick, lines, lineCount: ropes.length, events: e, eventCount: events.length, bolts: b, boltCount: bolts.length, fires, fireCount: burning.length } as unknown as FrameData;
}
const line = (news: LineNews, on: LineOn, at: readonly [number, number, number], emp = OURS) => [EventKind.Line, emp, news + on * 8, at[0], at[2]];

/** A battle with the watch: everything it wants said is said. */
function battle(seed = 0, o: Partial<RopeView> = {}) {
  const w = new RopeWatch(layout), all: RopeNews[] = [];
  w.reset(seed);
  const view = { guns, reload: new Int16Array(guns.length), structures: null, timber: false, powder: true, ...o };
  const look = (tick: number, more: Partial<RopeView> = {}) => {
    const out = w.look({ tick, ...view, ...more });
    for (const n of out) w.said(n);
    all.push(...out);
    return out.map((n) => n.of);
  };
  return { w, all, look, frame: (f: FrameData, more: Partial<RopeView> = {}) => (w.frame(f, ME), look(f.tick, more)) };
}
const at = (s: Stone) => [s.x, s.y, s.z] as const;
const wall = at(piece(0, "wall")), gate = at(piece(0, "gate")), keep = at(piece(0, "keep"));
// (Ours is loaded from the start here, and theirs has been spoken of: these begin after that.)
const quiet = (b: ReturnType<typeof battle>) => (b.frame(frame(1)), b.frame(frame(1000)), b);

test("the first bite of a battle is worth a word, the next is not; turf never is, and a man is another matter", () => {
  const b = quiet(battle());
  const bites = (t: number, on: LineOn, where: readonly [number, number, number]) => {
    const said = b.frame(frame(t, { ropes: [{ on, at: where }], events: [line(LineNews.Fast, on, where)] }));
    b.frame(frame(t + 300, { events: [line(LineNews.Home, on, where)] }));
    return said;
  };
  assert.deepEqual(bites(2000, LineOn.Turf, [0, 0, -60]), []);
  assert.deepEqual(bites(3000, LineOn.Stone, wall), ["bite"]);
  assert.deepEqual(bites(4000, LineOn.Stone, wall), []);
  assert.deepEqual(bites(5000, LineOn.Man, [3, 1, -70]), ["caught"]);
});

test("the strain past the edge: not for a touch of it, not while the rope is whole, once a while, and never of theirs", () => {
  const b = quiet(battle()), edge = LINE.safe / LINE.snap;
  const pull = (from: number, n: number, strain: number, gone: number, emp = OURS) => {
    const said: RopeCase[] = [];
    for (let t = 0; t < n; t++) said.push(...b.frame(frame(from + t, { ropes: [{ emp, at: wall, strain, gone }], events: t ? [] : [line(LineNews.Fast, LineOn.Stone, wall, emp)] })));
    return said.filter((k) => k !== "bite" && k !== "rope" && k !== "ready");
  };
  assert.deepEqual(pull(2000, 300, edge - 0.02, 0), [], "up to the edge is how it is done");
  assert.deepEqual(pull(2400, 10, edge + 0.05, 0.1), [], "a touch of it as well");
  assert.deepEqual(pull(2500, 200, edge + 0.05, 0.01), [], "and while nothing has gone");
  assert.deepEqual(pull(3000, 200, edge + 0.05, 0.2), ["edge"]);
  assert.deepEqual(pull(3300, 200, edge + 0.05, 0.3), [], "he has just said so");
  assert.deepEqual(pull(3200 + 20 * 60, 200, edge + 0.05, 0.3), ["edge"]);
  assert.deepEqual(pull(9000, 200, edge + 0.1, 0.6, THEIRS), [], "their rope is their affair");
});

test("what gives: a stone, the gate's leaf, a gun by its name, a giant; the last in place of what the giants' watch would say", () => {
  const b = quiet(battle()), gun = guns[SLOTS_PER_CASTLE], from = [gun.x, gun.y, gun.z] as const;
  const fetched = (t: number, on: LineOn, where: readonly [number, number, number], news = LineNews.Gives) => {
    b.frame(frame(t, { ropes: [{ on, at: where }], events: [line(LineNews.Fast, on, where)] }));
    const out = b.frame(frame(t + 200, { ropes: [{ on, at: where, state: LineState.Drag }], events: [line(news, on, where)] }));
    b.frame(frame(t + 400, { events: [line(LineNews.Home, on, where)] }));
    return out;
  };
  assert.deepEqual(fetched(2000, LineOn.Stone, wall), ["stone"]);
  assert.deepEqual(fetched(3000, LineOn.Stone, wall), [], "not every one of them");
  assert.deepEqual(fetched(4000, LineOn.Stone, gate), ["leaf"]);
  assert.deepEqual(fetched(5000, LineOn.Gun, from), ["gun"]);
  assert.match(b.all[b.all.length - 1].text, new RegExp(`${WEAPONS[gun.weapon].name.toLowerCase()}|minute`));
  assert.deepEqual(fetched(6000, LineOn.Giant, [4, 3, -70], LineNews.Fells), ["felled"]);
  assert.ok(b.all.some((n) => n.of === "tall" && n.prio === 3), "that he is on the rope comes first");
  assert.equal(b.all[b.all.length - 1].key, "tall-theirsFalls");
});

test("the rope parts, is cut, or goes over with its engine: one thing each time", () => {
  const b = quiet(battle());
  const ends = (t: number, ...events: number[][]) => {
    b.frame(frame(t, { ropes: [{ at: wall }], events: [line(LineNews.Fast, LineOn.Stone, wall)] }));
    return b.frame(frame(t + 200, { ropes: [{ at: wall, state: LineState.Back }], events }));
  };
  assert.deepEqual(ends(2000, line(LineNews.Snaps, LineOn.Stone, wall)), ["parted"]);
  assert.deepEqual(ends(3000, line(LineNews.Cut, LineOn.Stone, wall)), ["cut"]);
  assert.deepEqual(ends(4000, [EventKind.GunOut, OURS, OutCause.Shot, 7, 0], line(LineNews.Cut, LineOn.Stone, wall)), ["over"]);
  assert.deepEqual(ends(5000, [EventKind.GunOut, 0, OutCause.Shot, 7, 0]), [], "another gun of ours is not this watch's business");
});

test("a keep that leans under the rope: said while there is still something to be done about it, and only of what the rope is in", () => {
  const near = (toppleNear: number) => [{ castle: 0, kind: "keep", cx: 0, cz: 4, half: 7, toppleNear }];
  const hooked = (where: readonly [number, number, number], toppleNear: number) => {
    const b = quiet(battle());
    b.frame(frame(2000, { ropes: [{ at: where }], events: [line(LineNews.Fast, LineOn.Stone, where)] }));
    const said: RopeCase[] = [];
    for (let t = 2001; t < 2400; t++) said.push(...b.frame(frame(t, { ropes: [{ at: where }] }), { structures: t % 15 ? null : near(toppleNear) }));
    return said;
  };
  assert.deepEqual(hooked(keep, 0.75), ["leans"]);
  assert.deepEqual(hooked(keep, 0.3), []);
  assert.deepEqual(hooked(wall, 0.75), []);
});

test("loaded again: after a long wait, not after an ordinary shot", () => {
  const b = battle(), waits = (from: number, ticks: number) => {
    const said: RopeCase[] = [], reload = new Int16Array(guns.length);
    for (let t = from; t <= from + ticks; t += 10) {
      reload[OURS] = Math.max(0, from + ticks - t);
      said.push(...b.frame(frame(t), { reload }));
    }
    return said.filter((k) => k !== "sight");
  };
  assert.deepEqual(waits(0, 30 * 60), ["ready"], "it has to be put together first");
  assert.deepEqual(waits(6000, 16 * 60), []);
  assert.deepEqual(waits(9000, 25 * 60), ["ready"]);
  // A rope that is out with nothing left on the clock is not loaded.
  const c = quiet(battle());
  for (let t = 2000; t < 2000 + 30 * 60; t += 10) assert.deepEqual(c.frame(frame(t, { ropes: [{ state: LineState.Back }] })), []);
  assert.deepEqual(c.frame(frame(2000 + 30 * 60)), ["ready"]);
});

test("bolts: a man to the ground, one to the wall, two at once, a giant by the foot; rarely, and only ours", () => {
  const stuck = (id: number, team: number, on: BoltOn, men: number) => [id, team, on, 0, 1, -70, 0, 0, 1, men];
  const b = quiet(battle()), hit = (t: number, team: number, on: BoltOn, men: number, news = BoltNews.Sticks) => b.frame(frame(t, { bolts: [stuck(5, team, on, men)], events: [[EventKind.Bolt, 5, news + 8 * men, 0, -70]] }));
  assert.deepEqual(hit(2000, 1, BoltOn.Turf, 0), [], "an empty bolt is a bolt");
  assert.deepEqual(hit(2010, 1, BoltOn.Turf, 1), ["nailed"]);
  assert.deepEqual(hit(2300, 1, BoltOn.Turf, 1), [], "rarely");
  assert.deepEqual(hit(2310, 1, BoltOn.Stone, 1), ["hung"]);
  assert.deepEqual(hit(2320, 1, BoltOn.Turf, 3), ["pair"]);
  assert.match(b.all[b.all.length - 1].text, /^Three /);
  assert.deepEqual(hit(2330, 1, BoltOn.Giant, 0, BoltNews.Nails), ["foot"]);
  assert.deepEqual(hit(9000, 0, BoltOn.Turf, 2), []);
});

test("against them: their harpoon once, what of ours is on its rope, our gun off the wall, our giant, their rope in two", () => {
  const b = battle();
  for (let t = 0; t < 14 * 60; t += 30) assert.deepEqual(b.frame(frame(t)), []);
  const said: RopeCase[] = [];
  for (let t = 15 * 60; t < 60 * 60; t += 30) said.push(...b.frame(frame(t)));
  assert.deepEqual(said, ["sight"]);
  const tower = at(piece(1, "tower")), gun = guns[0], g = [gun.x, gun.y, gun.z] as const;
  const theirs = (t: number, on: LineOn, where: readonly [number, number, number], ...news: LineNews[]) => news.flatMap((n, i) => b.frame(frame(t + i * 100, { ropes: [{ emp: THEIRS, on, at: where }], events: [line(n, on, where, THEIRS)] })));
  assert.deepEqual(theirs(4000, LineOn.Stone, tower, LineNews.Fast, LineNews.Cut), ["rope", "freed"]);
  assert.match(b.all[b.all.length - 2].text, /tower/);
  assert.ok(b.all[b.all.length - 2].tone === "bad" && b.all[b.all.length - 2].prio === 3);
  assert.deepEqual(theirs(6000, LineOn.Gun, g, LineNews.Fast, LineNews.Gives), ["rope", "gunOff"]);
  for (const n of b.all.slice(-2)) assert.match(n.text, new RegExp(WEAPONS[gun.weapon].name.toLowerCase()), "by its name");
  assert.deepEqual(theirs(8000, LineOn.Giant, [4, 3, -70], LineNews.Fast, LineNews.Snaps), ["ourTall", "freed"]);
  assert.deepEqual(theirs(10000, LineOn.Stone, wall, LineNews.Fast), [], "a rope in their own wall");
});

test("a castle of timber: lit, and he says what that looks like; not lit, and he brings it up, if we have anything to light it with", () => {
  const said = (burns: number, o: Partial<RopeView>) => {
    const b = battle(0, o), out: RopeCase[] = [];
    for (let t = 0; t < 110 * 60; t += 30) out.push(...b.frame(frame(t, burns ? { burns: [0, burns] } : {})));
    return out.filter((k) => k !== "sight" && k !== "ready");
  };
  assert.deepEqual(said(0, { timber: true }), ["tinder"]);
  assert.deepEqual(said(0, { timber: true, powder: false }), []);
  assert.deepEqual(said(3, { timber: true }), [], "it has caught: nothing to add");
  assert.deepEqual(said(20, { timber: true }), ["burning"]);
  assert.deepEqual(said(20, { timber: false }), [], "a gallery before a wall of stone is the fire watch's");
});

test("no line of a case comes again before all of them have been said, and another begins the next battle", () => {
  const stones = (seed: number, n: number) => {
    const b = quiet(battle(seed));
    for (let i = 0; i < n; i++) b.frame(frame(3000 + i * 3000, { ropes: [{ at: wall }], events: [line(LineNews.Gives, LineOn.Stone, wall)] }));
    return b.all.filter((x) => x.of === "stone").map((x) => x.text);
  };
  const n = LINES.stone.length, two = stones(0, 2 * n);
  assert.equal(two.length, 2 * n);
  assert.equal(new Set(two.slice(0, n)).size, n);
  assert.deepEqual(two.slice(n), two.slice(0, n));
  assert.notEqual(stones(1, 1)[0], two[0]);
  // What he had no breath for is not used up.
  const w = new RopeWatch(layout), gives = (t: number) => (w.frame(frame(t, { ropes: [{ at: wall }], events: [line(LineNews.Gives, LineOn.Stone, wall)] }), ME), w.look({ tick: t, guns, reload: [], structures: null, timber: false, powder: true }).filter((x) => x.of === "stone"));
  const [first] = gives(3000), [again] = gives(3100);
  assert.equal(again.text, first.text);
  w.said(again);
  assert.equal(gives(3200).length, 0);
});

test("a replay, whose frames it is not shown, is no news", () => {
  const w = new RopeWatch(layout);
  assert.deepEqual(w.look({ tick: 9000, guns, reload: [], structures: null, timber: true, powder: true }), []);
});

test("his words: none longer than his longest, no dashes, nothing drawn together, few raised voices, and none of them twice", () => {
  const all = Object.values(LINES).flat() as string[];
  for (const t of all) {
    assert.ok(t.length <= 74, `${t.length}: ${t}`);
    assert.ok(!/[\u2013\u2014]/.test(t), t);
    assert.ok(!/n't|'ll|'re|'ve|'m |\b(it|that|there|he|she|what)'s\b/i.test(t), t);
    assert.ok(/^(\{Two\}|[A-Z])/.test(t) && /[.!?]$/.test(t), t);
    assert.ok(!/Ropewalkers/.test(t), "their name is written in one place");
  }
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.filter((t) => t.includes("!")).length <= all.length / 8);
  for (const [k, L] of Object.entries(LINES)) assert.ok(L.length >= 2 && L.length <= 5, k);
});

test("what the rope's watch says, the game's own notes do not say as well; and to a nation without powder nobody speaks of it", () => {
  assert.equal(reword("Your harpoon is out: a direct hit", "bad"), null);
  assert.equal(reword("Your long gun is out: hauled off its bed", "bad"), null);
  assert.equal(reword("Enemy swivel gun hauled off its bed", "good"), null);
  assert.ok(reword("Your springald is out: a direct hit", "bad"));
  assert.ok(reword("Your harpoon is back, reloading", "info"));
  for (const t of ["Magazine full", "Our magazine blew up", "A powder boy's keg went off", "No powder at the Long gun: the cellar is empty"]) assert.equal(reword(t, "info")?.about, "powder", t);
  assert.ok(!talkOf(null, false)("powder") && talkOf(null, false)("gold") && talkOf(null)("powder"));
});

test("the piece a dart is in is found as the castle was built, not what might have been built there", () => {
  for (const s of layout.stones.filter((q) => q.castle < 2 && q.part !== "banner" && q.part !== "gallery" && q.part !== "buttress" && q.plot === undefined).filter((_, i) => i % 97 === 0)) {
    const p = pieceAt(layout, s.x, s.y, s.z);
    assert.ok(p && p.castle === s.castle, `${s.id} ${s.part}`);
    assert.ok(Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 1.6, `${s.part} ${s.id} found ${p.part} ${p.id}`);
  }
  assert.equal(pieceAt(layout, 40, 1, -60), null, "nothing stands out on the grass");
});
