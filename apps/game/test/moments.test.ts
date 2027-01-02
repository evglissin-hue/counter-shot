import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLayout, GAME_LAYOUT, repairSections, structureList } from "@keepfall/content";
import { BoltNews, Cause, EVENT_STRIDE, EventKind, LINE_STRIDE, LineNews, LineOn, LineState, MINION_STRIDE, OutCause, PART_STRIDE, type FrameData } from "@keepfall/sim";
import { Moments, scoreOf, type MatchView, type Moment } from "../src/moments";

const layout = buildLayout(1, GAME_LAYOUT);
const secs = repairSections(layout);
const towerOf = (castle: number) => secs.find((s) => s.castle === castle && s.kind === "towers")!;

type Ev = [number, number, number, number, number];
interface Spec {
  events?: Ev[];
  /** [id, x, z, team] */
  men?: Array<[number, number, number, number]>;
  /** [id, x, y, z] part 0 of a body in flight */
  parts?: Array<[number, number, number, number]>;
  settled?: Array<[number, number, number, number]>;
  plots?: number[][];
  /** [emplacement, state, on, x, y, z, 0, 0, 0, strain] */
  lines?: number[][];
}
function frame(tick: number, s: Spec = {}): FrameData {
  const events = new Float32Array((s.events ?? []).flat());
  const minions = new Float32Array((s.men ?? []).flatMap(([id, x, z, team]) => [id, x, 0, z, 0, 0, team, 0, 0, 0]));
  const parts = new Float32Array((s.parts ?? []).flatMap(([id, x, y, z]) => [id, 0, x, y, z, 0, 0, 0, 1]));
  const settled = new Float32Array((s.settled ?? []).flatMap(([id, x, y, z]) => [id, 0, x, y, z, 0, 0, 0, 1]));
  const plots = new Float32Array((s.plots ?? []).flat());
  return {
    tick,
    events,
    eventCount: events.length / EVENT_STRIDE,
    minions,
    minionCount: minions.length / MINION_STRIDE,
    parts,
    partCount: parts.length / PART_STRIDE,
    settled,
    settledCount: settled.length / PART_STRIDE,
    gone: new Int32Array(0),
    plots,
    plotCount: plots.length / 6,
    lines: new Float32Array((s.lines ?? []).flatMap((l) => [...l, ...Array(LINE_STRIDE - l.length).fill(0)])),
    lineCount: s.lines?.length ?? 0,
  } as unknown as FrameData;
}
const muzzle = (emp: number, shot: number): Ev => [EventKind.Muzzle, emp, shot, 0, 0];
const down = (id: number, cause: number, shot: number, speed = 5): Ev => [EventKind.Down, id, cause, shot, speed];

function rig() {
  let now = 1000;
  const m = new Moments({
    layout,
    me: () => 1,
    clock: () => now++,
    gun: (emp) => (emp === 0 ? { team: 1, name: "long gun", x: 0, y: 5, z: 0 } : emp === 8 ? { team: 0, name: "long gun", x: 0, y: 5, z: 100 } : null),
  });
  const got: Moment[] = [];
  m.onMoment((x) => got.push(x));
  return { m, got };
}
/** Run quiet frames until a tick. */
function quiet(m: Moments, from: number, to: number) {
  for (let t = from; t <= to; t += 30) m.frame(frame(t));
}
const view = (o: Partial<MatchView> = {}): MatchView => ({ tick: 0, earned: new Float32Array(0), gateOpen: [false, false], storm: [0, 0], keeps: [3, 3], result: null, ...o });

test("one shot that fells four men is one multi-kill moment with the count, emitted once", () => {
  const { m, got } = rig();
  m.frame(frame(10, { events: [muzzle(0, 5)], men: [[1, 0, -50, 0], [2, 1, -50, 0], [3, 2, -50, 0], [4, 3, -50, 0]] }));
  m.frame(frame(40, { events: [down(1, Cause.Ball, 5), down(2, Cause.Ball, 5), down(3, Cause.Ball, 5)] }));
  m.frame(frame(45, { events: [down(4, Cause.Ball, 5)] }));
  assert.equal(got.length, 0, "nothing until the shot's window closes");
  quiet(m, 60, 400);
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "multiKill");
  assert.equal(got[0].size, 4);
  assert.equal(got[0].team, 1);
  assert.equal(got[0].shot, 5);
  assert.match(got[0].text, /Four men/);
  quiet(m, 430, 900);
  assert.equal(got.length, 1, "never twice");
});

test("a man of the shooter's own side does not count; one man alone is no moment", () => {
  const { m, got } = rig();
  m.frame(frame(10, { events: [muzzle(0, 5)], men: [[1, 0, -50, 1], [2, 1, -50, 1], [3, 2, -50, 0]] }));
  m.frame(frame(20, { events: [down(1, Cause.Ball, 5), down(2, Cause.Ball, 5), down(3, Cause.Ball, 5)] }));
  quiet(m, 40, 400);
  assert.equal(got.length, 0);
});

test("a ricochet credit from the earned feed makes a one-man shot a ricochet kill", () => {
  const { m, got } = rig();
  m.frame(frame(10, { events: [muzzle(0, 6)], men: [[1, 0, -50, 0]] }));
  const earned = new Float32Array([1, 20, 3, 0, 2, -50]); // team 1, 20 gold, Earn.Ricochet
  m.match(view({ tick: 15, earned }));
  m.frame(frame(20, { events: [down(1, Cause.Ball, 6)] }));
  quiet(m, 40, 300);
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "ricochetKill");
  assert.equal(got[0].team, 1);
});

test("men killed by masonry with no big structure is a collapse kill", () => {
  const { m, got } = rig();
  const c = layout.stones.find((s) => s.castle === 0 && s.part === "wall")!;
  m.frame(frame(10, { men: [[1, c.x, c.z, 0], [2, c.x + 1, c.z, 0], [3, c.x + 2, c.z, 0]] }));
  m.frame(frame(30, { events: [down(1, Cause.Masonry, -1), down(2, Cause.Masonry, -1), down(3, Cause.Masonry, -1)] }));
  quiet(m, 60, 500);
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "collapseKill");
  assert.equal(got[0].size, 3);
  assert.equal(got[0].team, 1, "the doing of the other castle's side");
});

test("a tower coming down with men and a gun is one moment with all three counts", () => {
  const { m, got } = rig();
  const t = towerOf(0);
  const c = layout.stones[t.stones[0]];
  const men: Array<[number, number, number, number]> = [];
  const downs: Ev[] = [];
  for (let i = 0; i < 9; i++) {
    men.push([i + 1, c.x, c.z, 0]);
    downs.push(down(i + 1, Cause.Masonry, -1));
  }
  m.frame(frame(10, { men }));
  m.frame(frame(30, { events: [[EventKind.Fell, 0, t.index, t.stones.length, 0], ...downs, [EventKind.GunOut, 8, 0, -1, 0]] }));
  quiet(m, 60, 500);
  const tower = got.filter((x) => x.kind === "towerDown");
  assert.equal(tower.length, 1);
  assert.equal(tower[0].men, 9);
  assert.equal(tower[0].stones, t.stones.length);
  assert.equal(tower[0].guns, 1);
  assert.match(tower[0].text, new RegExp(`^Tower down: ${t.stones.length} stones, 9 men, a gun$`));
  assert.equal(got.filter((x) => x.kind === "collapseKill").length, 0, "its men are part of the tower moment");
});

test("a wall losing stones opens a breach; a few stones are nothing", () => {
  const { m, got } = rig();
  const wall = secs.find((s) => s.castle === 0 && s.kind === "walls")!;
  m.frame(frame(10, { events: [[EventKind.Fell, 0, wall.index, 6, 0]] }));
  quiet(m, 30, 400);
  assert.equal(got.length, 0);
  m.frame(frame(500, { events: [[EventKind.Fell, 0, wall.index, 30, 0]] }));
  quiet(m, 520, 900);
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "breachOpened");
  assert.equal(got[0].size, 30);
});

test("a man thrown 25 m is a moment once his body settles", () => {
  const { m, got } = rig();
  m.frame(frame(10, { events: [muzzle(0, 9)], men: [[7, 0, -40, 0]] }));
  m.frame(frame(20, { events: [down(7, Cause.Burst, 9, 18)], parts: [[7, 0, 1, -40]] }));
  m.frame(frame(40, { parts: [[7, 10, 6, -40]] }));
  m.frame(frame(60, { parts: [[7, 20, 2, -40]] }));
  quiet(m, 70, 100);
  assert.equal(got.filter((x) => x.kind === "thrown").length, 0, "still in the air");
  m.frame(frame(120, { settled: [[7, 25, 0.2, -40]] }));
  const th = got.filter((x) => x.kind === "thrown");
  assert.equal(th.length, 1);
  assert.equal(th[0].size, 25);
  assert.equal(th[0].team, 1);
  assert.equal(th[0].text, "A man thrown 25 m");
  quiet(m, 150, 800);
  assert.equal(got.filter((x) => x.kind === "thrown").length, 1);
});

test("a man thrown only 8 m is nothing", () => {
  const { m, got } = rig();
  m.frame(frame(10, { events: [muzzle(0, 9)], men: [[7, 0, -40, 0]] }));
  m.frame(frame(20, { events: [down(7, Cause.Ball, 9, 18)] }));
  m.frame(frame(120, { settled: [[7, 8, 0.2, -40]] }));
  assert.equal(got.filter((x) => x.kind === "thrown").length, 0);
});

test("a gate going down, a storm, a floor and the last blow come from the match report, once each", () => {
  const { m, got } = rig();
  m.match(view({ tick: 1 }));
  m.match(view({ tick: 100, gateOpen: [true, false] }));
  m.match(view({ tick: 101, gateOpen: [true, false] }));
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "gateDown");
  assert.equal(got[0].team, 1, "the enemy gate: your doing");
  m.match(view({ tick: 200, gateOpen: [true, false], storm: [30, 0] }));
  assert.equal(got[1].kind, "stormBegun");
  assert.equal(got[1].team, 1, "you storm the enemy courtyard");
  m.match(view({ tick: 300, gateOpen: [true, false], storm: [0, 0] }));
  assert.equal(got[2].kind, "stormBeaten");
  assert.equal(got[2].team, 0, "the enemy beat it off");
  m.match(view({ tick: 400, gateOpen: [true, false], keeps: [2, 3] }));
  assert.equal(got[3].kind, "floorCaved");
  assert.equal(got[3].team, 1);
  m.match(view({ tick: 500, gateOpen: [true, false], keeps: [0, 3], result: { winner: 1, reason: "keep", tick: 500 } }));
  assert.deepEqual(got.slice(4).map((x) => x.kind), ["lastBlow"]);
  m.match(view({ tick: 501, keeps: [0, 3], result: { winner: 1, reason: "keep", tick: 500 } }));
  assert.equal(got.length, 5, "the end is told once");
});

test("a bridge dropping with men on it is a moment; an empty one is not", () => {
  const { m, got } = rig();
  const b = layout.bridges[1].site;
  m.frame(frame(10, { men: [[1, b.x, b.z, 0], [2, b.x, b.z + 1, 0]] }));
  m.bridges([true, true, true], [true, false, true]);
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "bridgeDown");
  assert.equal(got[0].men, 2);
  m.frame(frame(20));
  m.bridges([true, false, true], [true, false, false]);
  assert.equal(got.length, 1);
});

test("kegs set off in a chain are one moment; kegs among their own setters are a keg sent back", () => {
  const { m, got } = rig();
  const kegs: Ev[] = [[EventKind.Keg, 1, 10, 1, 0], [EventKind.Keg, 1, 20, 1, 0], [EventKind.Keg, 1, 30, 1, 0]];
  m.frame(frame(10, { men: [[1, 10, 0, 0], [11, 12, 0, 0], [12, 14, 0, 0], [13, 22, 0, 0]], events: kegs.map((k, i) => [k[0], 1, 10 * (i + 1), 1, 0] as Ev) }));
  m.frame(frame(100, { events: [[EventKind.Explosion, 10, 1, 0, 6], [EventKind.Explosion, 20, 1, 0, 6], [EventKind.Explosion, 30, 1, 0, 6], down(11, Cause.Burst, -1), down(12, Cause.Burst, -1), down(13, Cause.Burst, -1)] }));
  quiet(m, 130, 500);
  const kinds = got.map((x) => x.kind).sort();
  assert.deepEqual(kinds, ["kegBack", "kegChain"]);
  const chain = got.find((x) => x.kind === "kegChain")!;
  assert.equal(chain.size, 3);
  assert.equal(chain.team, 0, "the setters' keg chain");
  assert.equal(got.find((x) => x.kind === "kegBack")!.team, 1);
});

test("a gun knocked out is a moment for the other side", () => {
  const { m, got } = rig();
  m.frame(frame(10, { events: [[EventKind.GunOut, 8, 1, 3, 0]] }));
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "gunSilenced");
  assert.equal(got[0].team, 1);
  assert.equal(got[0].text, "Enemy long gun silenced");
});

test("a building going to ruin is a moment", () => {
  const { m, got } = rig();
  m.frame(frame(10, { plots: [[0, 1, 1, 2, 1, 1]] }));
  m.frame(frame(20, { plots: [[0, 1, 1, 3, 1, 0]] }));
  m.frame(frame(30, { plots: [[0, 1, 1, 3, 1, 0]] }));
  assert.equal(got.length, 1);
  assert.equal(got[0].kind, "buildingWrecked");
  assert.equal(got[0].text, "Powder Mill wrecked");
});

test("a magazine blowing up is one moment, sized by its stock, and its ruin is not a second one", () => {
  const { m, got } = rig();
  m.frame(frame(10, { plots: [[0, 5, 3, 2, 1, 1]] }));
  m.frame(frame(20, { events: [[EventKind.MagazineBlew, 0, 5, 80, 7]], plots: [[0, 5, 3, 3, 1, 0]] }));
  m.frame(frame(30, { plots: [[0, 5, 3, 3, 1, 0]] }));
  assert.equal(got.length, 1, "the blast, not also a building wrecked");
  assert.equal(got[0].kind, "magazine");
  assert.equal(got[0].team, 1, "the doing of the castle's enemy");
  assert.equal(got[0].size, 80);
  assert.equal(got[0].shot, 7);
  assert.equal(got[0].text, "Magazine blown up: 80 charges");
  assert.ok(scoreOf("magazine", 120) > scoreOf("bannerDown", 1) && scoreOf("magazine", 120) > scoreOf("floorCaved", 1), "the biggest blast in the game");
});

test("a mill going to ruin still counts as a building wrecked", () => {
  const { m, got } = rig();
  m.frame(frame(10, { plots: [[1, 2, 1, 2, 1, 1]] }));
  m.frame(frame(20, { events: [[EventKind.MillBlew, 1, 2, 0, -1]], plots: [[1, 2, 1, 3, 1, 0]] }));
  assert.deepEqual(got.map((g) => g.kind), ["buildingWrecked"]);
});

test("scores: a tower down with 9 men outranks a single kill and a three-man shot; the rare score more", () => {
  const tower = scoreOf("towerDown", 212, { men: 9, guns: 1 });
  assert.ok(tower > scoreOf("ricochetKill", 1, { men: 1 }));
  assert.ok(tower > scoreOf("multiKill", 3, { men: 3 }));
  assert.ok(scoreOf("multiKill", 1) < scoreOf("multiKill", 2));
  assert.ok(scoreOf("lastBlow", 1) > tower);
  assert.ok(scoreOf("bannerDown", 1) > scoreOf("floorCaved", 1));
});

test("subscribers can leave, and reset forgets what was in flight", () => {
  const { m, got } = rig();
  const more: Moment[] = [];
  const off = m.onMoment((x) => more.push(x));
  m.match(view({ tick: 1 }));
  m.match(view({ tick: 100, gateOpen: [true, false] }));
  assert.equal(more.length, 1);
  off();
  m.match(view({ tick: 200, gateOpen: [true, true] }));
  assert.equal(more.length, 1);
  assert.equal(got.length, 2);
  m.reset();
  assert.equal(m.log.length, 0);
});

test("a moment carries the tick it began where its kind knows it: a shot's first knockdown, a collapse's first fall, a chain's first burst, a man's blow", () => {
  // A shot: knockdowns at 40 and 45, closed later (its tick is the last knockdown's).
  let r = rig();
  r.m.frame(frame(10, { events: [muzzle(0, 5)], men: [[1, 0, -50, 0], [2, 1, -50, 0]] }));
  r.m.frame(frame(40, { events: [down(1, Cause.Ball, 5)] }));
  r.m.frame(frame(45, { events: [down(2, Cause.Ball, 5)] }));
  quiet(r.m, 60, 400);
  assert.equal(r.got[0].kind, "multiKill");
  assert.equal(r.got[0].first, 40);
  assert.equal(r.got[0].tick, 45);
  // A collapse: the first fall at 30, the last at 90.
  r = rig();
  const wall = secs.find((s) => s.castle === 0 && s.kind === "walls")!;
  r.m.frame(frame(30, { events: [[EventKind.Fell, 0, wall.index, 15, 0]] }));
  r.m.frame(frame(90, { events: [[EventKind.Fell, 0, wall.index, 15, 0]] }));
  quiet(r.m, 120, 500);
  const breach = r.got.find((x) => x.kind === "breachOpened")!;
  assert.equal(breach.first, 30);
  assert.equal(breach.tick, 90);
  // A keg chain: the first burst at 100, the last at 160.
  r = rig();
  const kegs: Ev[] = [[EventKind.Keg, 1, 10, 1, 0], [EventKind.Keg, 1, 20, 1, 0], [EventKind.Keg, 1, 30, 1, 0]];
  r.m.frame(frame(10, { men: [[1, 10, 0, 0]], events: kegs.map((k, i) => [k[0], 1, 10 * (i + 1), 1, 0] as Ev) }));
  r.m.frame(frame(100, { events: [[EventKind.Explosion, 10, 1, 0, 6]] }));
  r.m.frame(frame(130, { events: [[EventKind.Explosion, 20, 1, 0, 6]] }));
  r.m.frame(frame(160, { events: [[EventKind.Explosion, 30, 1, 0, 6]] }));
  quiet(r.m, 190, 600);
  const chain = r.got.find((x) => x.kind === "kegChain")!;
  assert.equal(chain.first, 100);
  assert.equal(chain.tick, 160);
  // A man thrown: the blow at 20, the moment when his body settles at 120.
  r = rig();
  r.m.frame(frame(10, { events: [muzzle(0, 9)], men: [[7, 0, -40, 0]] }));
  r.m.frame(frame(20, { events: [down(7, Cause.Burst, 9, 18)], parts: [[7, 0, 1, -40]] }));
  r.m.frame(frame(60, { parts: [[7, 20, 2, -40]] }));
  r.m.frame(frame(120, { settled: [[7, 25, 0.2, -40]] }));
  const th = r.got.find((x) => x.kind === "thrown")!;
  assert.equal(th.first, 20);
  assert.equal(th.tick, 120);
  // A kind that does not know when it began leaves it out.
  r = rig();
  r.m.match(view({ tick: 1 }));
  r.m.match(view({ tick: 100, gateOpen: [true, false] }));
  assert.equal(r.got[0].kind, "gateDown");
  assert.equal(r.got[0].first, undefined);
});

test("a keep or tower toppling or crushing is a moment, the doing of the castle's enemy, above a magazine blowing", () => {
  const { m, got } = rig();
  // Structure 0 is castle 0's keep, 1 its front left tower, 5 castle 1's keep.
  m.frame(frame(10, { events: [[EventKind.Topple, 0, 6, 0, 1]] }));
  m.frame(frame(20, { events: [[EventKind.Crush, 1, 4, 15, 100]] }));
  m.frame(frame(30, { events: [[EventKind.Topple, 5, 8, 0, -1]] }));
  assert.deepEqual(got.map((g) => g.kind), ["keepFelled", "towerFelled", "keepFelled"]);
  assert.deepEqual(got.map((g) => g.team), [1, 1, 0]);
  assert.deepEqual(got.map((g) => g.size), [1, 0, 1]);
  assert.equal(got[0].text, "Keep felled");
  assert.equal(got[1].text, "Tower felled");
  assert.ok(scoreOf("towerFelled", 1) > scoreOf("magazine", 120) && scoreOf("keepFelled", 1) > scoreOf("towerFelled", 1));
});

test("3.7: a castle well alight is a moment, told once at its height; a few sticks are not", () => {
  const { m, got } = rig();
  const timber = layout.stones.filter((s) => s.castle === 0 && s.part === "gallery").map((s) => s.id);
  const burn = (tick: number, n: number) => {
    const f = frame(tick) as FrameData & { fires: Float32Array; fireCount: number };
    f.fires = Float32Array.from(timber.slice(0, n).flatMap((id) => [id, layout.stones[id].x, layout.stones[id].y, layout.stones[id].z, 1, 1]));
    f.fireCount = n;
    m.frame(f);
  };
  for (let t = 0; t < 600; t += 15) burn(t, 12);
  assert.equal(got.length, 0);
  for (let t = 600; t <= 1200; t += 15) burn(t, Math.min(48, 12 + Math.floor((t - 600) / 15)));
  assert.equal(got.length, 0, "still growing");
  for (let t = 1215; t < 1800; t += 15) burn(t, Math.max(0, 48 - Math.floor((t - 1200) / 15) * 2));
  assert.equal(got.length, 1);
  assert.deepEqual([got[0].kind, got[0].team, got[0].size, got[0].score], ["blaze", 1, 48, scoreOf("blaze", 48)]);
  assert.ok(got[0].tick >= 1140 && got[0].tick <= 1200 && got[0].y > 6.5, `at its height, up on the wall (${got[0].tick})`);
  // Alight again at once: the same fire, and no news.
  for (let t = 1800; t < 3000; t += 15) burn(t, t < 2400 ? 40 : 0);
  assert.equal(got.length, 1);
  // A siege won by burning is won where it burns.
  burn(3000, 40);
  const view = (o: Partial<MatchView> = {}): MatchView => ({ tick: 3000, earned: new Float32Array(0), gateOpen: [false, false], storm: [0, 0], keeps: [3, 3], result: null, ...o });
  m.match(view());
  m.match(view({ tick: 3001, result: { winner: 1, reason: "goal", tick: 3001 } }));
  const last = got[got.length - 1];
  assert.equal(last.kind, "lastBlow");
  assert.ok(last.y > 6.5 && Math.abs(last.z + 16.6) < 3, `${last.x}, ${last.y}, ${last.z}`);
});

// ---- rope and spring (5.5): emplacement 0 is yours, 8 the other side's -------------------------
const told = (emp: number, news: LineNews, on: LineOn, x = 0, z = 0): Ev => [EventKind.Line, emp, news + on * 8, x, z];

test("a gun hauled off its wall is a moment of its own, worth more than one that was hit, and begins with the bite", () => {
  const { m, got } = rig();
  m.frame(frame(100, { events: [told(0, LineNews.Fast, LineOn.Gun)] }));
  m.frame(frame(250, { events: [[EventKind.GunOut, 8, OutCause.Hauled, 3, 0]] }));
  assert.deepEqual(got.map((x) => [x.kind, x.team, x.first, x.text]), [["gunHauled", 1, 100, "Enemy long gun pulled off its wall"]]);
  assert.ok(got[0].score > scoreOf("gunSilenced", 1, { guns: 1 }));
  m.frame(frame(900, { events: [[EventKind.GunOut, 8, OutCause.Ball, 3, 0]] }));
  assert.equal(got[1].kind, "gunSilenced", "any other way it is silenced, as ever");
});

test("a giant pulled off his feet is a moment, a giant who only falls is none", () => {
  const { m, got } = rig();
  m.frame(frame(60, { events: [told(0, LineNews.Fast, LineOn.Giant, 4, -30)] }));
  m.frame(frame(200, { events: [told(0, LineNews.Gives, LineOn.Giant, 4, -30)] }));
  assert.equal(got.length, 0);
  m.frame(frame(300, { events: [told(0, LineNews.Fells, LineOn.Giant, 5, -32)] }));
  assert.deepEqual(got.map((x) => [x.kind, x.team, x.x, x.z, x.first]), [["giantHauled", 1, 5, -32, 60]]);
});

test("a keep that goes over while a rope pulls at it was pulled over; otherwise it was felled", () => {
  const list = structureList(layout), k = list.findIndex((s) => s.castle === 0 && s.kind === "keep"), keep = list[k];
  for (const [strain, ago, kind] of [[0.5, 30, "pulledOver"], [0.5, 600, "keepFelled"], [0.02, 30, "keepFelled"]] as const) {
    const { m, got } = rig();
    m.frame(frame(1000 - 90 - ago, { events: [told(0, LineNews.Fast, LineOn.Stone, keep.cx, keep.cz)] }));
    for (let t = 1000 - 80 - ago; t <= 1000 - ago; t += 10) m.frame(frame(t, { lines: [[0, LineState.Fast, LineOn.Stone, keep.cx, 12, keep.cz - 4, 0, 0, 1, strain]] }));
    m.frame(frame(1000, { events: [[EventKind.Topple, k, 0, 0, -1]] }));
    assert.deepEqual(got.map((x) => x.kind), [kind], `${strain} of its strength, ${ago} ticks ago`);
  }
  // Somebody else's rope, or one in the wall before it, has nothing to do with it.
  const { m, got } = rig();
  for (let t = 0; t < 90; t += 10) m.frame(frame(t, { events: t ? [] : [told(0, LineNews.Fast, LineOn.Stone)], lines: [[0, LineState.Fast, LineOn.Stone, keep.cx, 5, keep.cz - 17, 0, 0, 1, 0.6]] }));
  m.frame(frame(100, { events: [[EventKind.Topple, k, 0, 0, -1]] }));
  assert.equal(got[0].kind, "keepFelled");
});

test("two men on one bolt", () => {
  const { m, got } = rig();
  m.frame(frame(10, { events: [muzzle(0, 5)] }));
  m.frame(frame(40, { events: [[EventKind.Bolt, 5, BoltNews.Sticks + 8, 3, -60]] }));
  assert.equal(got.length, 0, "one man on a bolt is a Tuesday");
  m.frame(frame(60, { events: [muzzle(0, 6)] }));
  m.frame(frame(90, { events: [[EventKind.Bolt, 6, BoltNews.Sticks + 2 * 8, 3, -60]] }));
  assert.deepEqual(got.map((x) => [x.kind, x.team, x.size, x.text]), [["nailed", 1, 2, "Two men on one bolt"]]);
});
