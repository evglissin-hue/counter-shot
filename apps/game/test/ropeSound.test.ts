import { test } from "node:test";
import assert from "node:assert/strict";
import { layoutFor, MATCH_EMPLACEMENTS, SLOTS_PER_CASTLE, valleyHeight, type Stone } from "@keepfall/content";
import { BOLT_STRIDE, BoltNews, BoltOn, EVENT_STRIDE, EventKind, LINE_STRIDE, LineNews, LineOn, LineState, PROJECTILE_STRIDE, ProjectileKind, type FrameData } from "@keepfall/sim";
import { ropeNote, type RopeNow, type Sound } from "../src/sound.ts";
import { Soundscape } from "../src/soundscape.ts";

/** Theirs is the Square, ours the Timber Hold. */
const layout = layoutFor(["square", "hold"]);
const OURS = 8, THEIRS = SLOTS_PER_CASTLE + 8;
const ear = { x: -15, y: 3, z: -109, rx: -1, ry: 0, rz: 0, fx: 0, fy: 0, fz: 1 };

/** A soundscape with nobody listening: every call it makes is written down. */
function scape() {
  const calls: Array<[string, ...unknown[]]> = [];
  const sound = new Proxy({ rubble: { x: 0, y: 0, z: 0 } } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => void calls.push([k, ...a])) });
  const s = new Soundscape(sound as unknown as Sound, layout);
  return { s, sound, take: (...names: string[]) => calls.splice(0).filter((c) => !names.length || names.includes(c[0])) };
}
const none = new Float32Array(0);
function frame(o: { lines?: number[][]; events?: number[][]; bolts?: number[][]; shots?: number[][] }): FrameData {
  const pack = (rows: number[][] | undefined, stride: number) => {
    const a = new Float32Array((rows?.length ?? 0) * stride);
    rows?.forEach((r, i) => a.set(r, i * stride));
    return a;
  };
  return {
    tick: 100, minions: none, minionCount: 0, stones: none, stoneCount: 0, parts: none, partCount: 0, plots: none, plotCount: 0, kegs: none, kegCount: 0, fires: none, fireCount: 0, works: none, worksCount: 0, wagons: none, wagonCount: 0, giants: none, giantCount: 0,
    lines: pack(o.lines, LINE_STRIDE), lineCount: o.lines?.length ?? 0, events: pack(o.events, EVENT_STRIDE), eventCount: o.events?.length ?? 0, bolts: pack(o.bolts, BOLT_STRIDE), boltCount: o.bolts?.length ?? 0, projectiles: pack(o.shots, PROJECTILE_STRIDE), projectileCount: o.shots?.length ?? 0,
  } as unknown as FrameData;
}
const row = (emp: number, state: LineState, on: LineOn, at: readonly number[], strain = 0) => [emp, state, on, at[0], at[1], at[2], 0, 0, 1, strain, 0.2, 0, 88, 1];
const news = (emp: number, n: LineNews, on: LineOn, at: readonly number[]) => [EventKind.Line, emp, n + on * 8, at[0], at[2]];
const piece = (castle: number, part: Stone["part"]) => {
  const s = layout.stones.find((q) => q.castle === castle && q.part === part && q.y > 2)!;
  return [s.x, s.y, s.z] as const;
};

test("a rope from the cast to the drum: where it runs, what it bites, what gives, and how hard it was pulled when it did", () => {
  const { s, take } = scape(), wall = piece(0, "wall"), G = MATCH_EMPLACEMENTS;
  const draw = (r: number[]) => s.lines(Float32Array.from(r), 1, G);
  draw(row(OURS, LineState.Out, LineOn.Turf, [-10, 6, -60]));
  const [[name, id, now]] = take() as [[string, number, RopeNow]];
  assert.deepEqual([name, id, now.does, now.ours], ["rope", OURS, "out", true]);
  assert.deepEqual(now.from, [G[OURS].x, G[OURS].y, G[OURS].z]);
  assert.ok(Math.abs(now.length - Math.hypot(-10 - G[OURS].x, 6 - G[OURS].y, -60 - G[OURS].z)) < 1e-3, "as long as it is far");
  s.frame(frame({ lines: [row(OURS, LineState.Fast, LineOn.Stone, wall)], events: [news(OURS, LineNews.Fast, LineOn.Stone, wall)] }), ear);
  const [home] = take("boltHome");
  assert.ok(home[1] === "stone" && home[5] === true && Math.abs((home[3] as number) - wall[1]) < 1e-3, "a dart, in brick, at the height it is at");
  draw(row(OURS, LineState.Fast, LineOn.Stone, wall, 0.45));
  assert.equal((take()[0][2] as RopeNow).into, "stone");
  s.frame(frame({ lines: [row(OURS, LineState.Drag, LineOn.Stone, wall)], events: [news(OURS, LineNews.Gives, LineOn.Stone, wall)] }), ear);
  const [gives] = take("ropeGives");
  assert.equal(gives[1], "stone");
  assert.ok(Math.abs((gives[6] as number) - 0.45) < 1e-6, "as hard as it was pulled, not as it is now");
  s.frame(frame({ events: [news(OURS, LineNews.Home, LineOn.Stone, [G[OURS].x, 1, G[OURS].z])] }), ear);
  assert.equal(take("drumHome").length, 1);
});

test("what a dart is in: a gate, a gun, a man, a giant, the turf, a log; and each end of a rope has a sound", () => {
  const { s, take } = scape();
  const bite = (on: LineOn, at: readonly number[], emp = OURS) => {
    s.frame(frame({ lines: [row(emp, LineState.Fast, on, at)], events: [news(emp, LineNews.Fast, on, at)] }), ear);
    const [c] = take("boltHome", "boltMan");
    return c[0] === "boltMan" ? "man" : c[1];
  };
  assert.equal(bite(LineOn.Stone, piece(0, "gate")), "gate");
  assert.equal(bite(LineOn.Gun, [0, 9.4, -16.4]), "iron");
  assert.equal(bite(LineOn.Man, [3, 1, -60]), "man");
  assert.equal(bite(LineOn.Giant, [3, 3, -60]), "giant");
  assert.equal(bite(LineOn.Turf, [3, 0, -60]), "turf");
  assert.equal(bite(LineOn.Stone, piece(1, "wall"), THEIRS), "wood", "our own walls are logs");
  for (const [n, call] of [[LineNews.Snaps, "ropeParts"], [LineNews.Cut, "ropeCut"], [LineNews.Fells, "ropeSings"]] as const) {
    s.frame(frame({ lines: [row(OURS, LineState.Back, LineOn.Giant, [3, 3, -60])], events: [news(OURS, n, LineOn.Giant, [3, 3, -60])] }), ear);
    assert.equal(take(call).length, 1, call);
  }
});

test("bolts: into turf, timber and stone, through a man, and off a giant's foot", () => {
  const { s, take } = scape(), B = (id: number, on: BoltOn, at: readonly number[]) => [id, 1, on, at[0], at[1], at[2], 0, 0, 1, 0];
  const sticks = (on: BoltOn, at: readonly number[]) => {
    s.frame(frame({ bolts: [B(4, BoltOn.Turf, [9, 9, 9]), B(7, on, at)], events: [[EventKind.Bolt, 7, BoltNews.Sticks, at[0], at[2]]] }), ear);
    return take("boltHome").map((c) => c[1]);
  };
  assert.deepEqual(sticks(BoltOn.Turf, [4, 0, -60]), ["turf"]);
  assert.deepEqual(sticks(BoltOn.Stone, piece(0, "tower")), ["stone"]);
  assert.deepEqual(sticks(BoltOn.Stone, piece(1, "tower")), ["wood"]);
  s.frame(frame({ shots: [[ProjectileKind.Bolt, 7, 4, 2.5, -60, 0.09, 0, 0, 40]], events: [[EventKind.Bolt, 7, BoltNews.Man, 4, -60]] }), ear);
  assert.deepEqual(take("boltMan"), [["boltMan", 4, 2.5, -60]], "as high as it flies");
  s.frame(frame({ events: [[EventKind.Bolt, 7, BoltNews.Nails, 4, -60], [EventKind.Bolt, 7, BoltNews.Free, 4, -60]] }), ear);
  assert.deepEqual(take("boltHome", "boltOut").map((c) => c[0]), ["boltHome", "boltHome", "boltOut"]);
});

test("a bolt is heard to go by once, as it does, and only if it does", () => {
  const fly = (x: number, vz: number, from: number) => {
    const { s, take } = scape();
    let n = 0;
    for (let t = 0; t < 90; t++) {
      s.frame(frame({ shots: [[ProjectileKind.Bolt, 3, x, 4, from + (vz * t) / 60, 0.09, 0, 0, vz]] }), ear);
      n += take("boltPast").length;
    }
    return n;
  };
  assert.equal(fly(ear.x + 3, -80, -60), 1, "theirs, past the ear");
  assert.equal(fly(ear.x + 30, -80, -60), 0, "theirs, somewhere else");
  assert.equal(fly(ear.x, 80, ear.z + 2), 0, "our own, away from us");
});

test("what is struck of a castle of logs is wood, and what comes down of it knocks; the bolts' own thud in the grass is a small one", () => {
  const { s, sound, take } = scape(), [x, y, z] = piece(1, "wall"), b = piece(0, "wall");
  assert.equal(s.material(x, y, z), "wood");
  assert.equal(s.material(b[0], b[1], b[2]), "stone");
  (sound.rubble as { x: number; z: number }).z = z;
  s.update(0.016, ear);
  assert.equal((sound.rubble as { timber?: boolean }).timber, true);
  take();
  const ground = (w: "springald" | "longGun") => (s.landed(30, valleyHeight(30, -50), -50, w), take("earthHit")[0][4] as number);
  assert.ok(ground("springald") < ground("longGun") / 2);
});

test("the crank is heard from the start of a reload; the harpoon's not while its rope is out", () => {
  const { s, take } = scape();
  const winds = (w: "springald" | "harpoon" | "longGun", total: number) => {
    s.reload(w, 0, total, true);
    let at = -1;
    for (let left = total; left > 0; left--) {
      s.reload(w, left, total, true);
      if (take("reloadWork").length) at = left / total;
    }
    return at;
  };
  assert.ok(winds("springald", 200) > 0.8);
  assert.ok(Math.abs(winds("longGun", 240) - 0.45) < 0.02, "as it always was");
  s.lines(Float32Array.from(row(OURS, LineState.Fast, LineOn.Turf, [0, 0, -60])), 1, MATCH_EMPLACEMENTS);
  assert.equal(winds("harpoon", 360), -1);
  s.frame(frame({ events: [news(OURS, LineNews.Home, LineOn.Turf, [-15, 1, -106])] }), ear);
  take();
  assert.ok(winds("harpoon", 360) > 0.8);
});

test("loaded is heard when it is so: not of a harpoon whose clock has run out while its rope is in somebody's wall", () => {
  const { s, take } = scape(), said = (w: "harpoon" | "springald") => (s.ready(w), take("ready").length);
  assert.deepEqual([said("harpoon"), said("springald")], [1, 1]);
  s.lines(Float32Array.from(row(OURS, LineState.Fast, LineOn.Turf, [0, 0, -60])), 1, MATCH_EMPLACEMENTS);
  assert.deepEqual([said("harpoon"), said("springald")], [0, 1]);
});

test("a rope with a hook is not a ladder", () => {
  const { s, take } = scape(), L = (id: number, hook: number) => [id, 0, 2, 0, 0, 0, 0, 7, 0, 1, hook];
  const f = { ladders: Float32Array.from([...L(3, 0), ...L(4, 1)]), ladderCount: 2 } as unknown as FrameData;
  for (const [id, state] of [[3, 2], [3, 3], [4, 2], [4, 3]]) s.ladder(f, id, state, 2, -20);
  assert.deepEqual(take().map((c) => c[0]), ["ladderUp", "ladderDown", "hook", "hook"]);
});

test("the note of a rope climbs all the way, with the strain and with every strand that goes", () => {
  let was = 0;
  for (let s = 0.1; s <= 1; s += 0.05) {
    assert.ok(ropeNote(s) > was * 1.01, `at ${s.toFixed(2)}`);
    was = ropeNote(s);
  }
  assert.ok(ropeNote(0.9) / ropeNote(0.2) > 2, "more than an octave between an easy pull and a hard one");
  assert.ok(ropeNote(0.8, 0.5) > ropeNote(0.8, 0.2));
});
