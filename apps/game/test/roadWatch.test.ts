import { test } from "node:test";
import assert from "node:assert/strict";
import { hillAt, Load } from "@keepfall/content";
import { CartNews, EVENT_STRIDE, EventKind, HillNews, MINION_STRIDE, WAGON_STRIDE, type FrameData } from "@keepfall/sim";
import { RoadWatch } from "../src/march/roadWatch.ts";

const ME = 1 as const;

/** A frame with these wagons ([id, castle, team, load]) and these events. */
function frame(wagons: Array<[number, number, number, number]>, events: Array<[number, number, number, number?]>): FrameData {
  const w = new Float32Array(wagons.length * WAGON_STRIDE), e = new Float32Array(events.length * EVENT_STRIDE);
  wagons.forEach((c, i) => w.set(c, i * WAGON_STRIDE));
  events.forEach((v, i) => e.set([v[0], v[1], v[2], v[3] ?? 0], i * EVENT_STRIDE));
  return { wagons: w, wagonCount: wagons.length, events: e, eventCount: events.length } as unknown as FrameData;
}
const W = EventKind.Wagon, H = EventKind.Hill;

test("each wagon is told of as it comes: ours with a bell, theirs with a hint, and no line twice running", () => {
  const w = new RoadWatch();
  const say = (f: FrameData) => (w.frame(f, ME), w.look(null, ME, 0));
  const a = say(frame([[1, 1, 1, Load.Gold]], [[W, 1, CartNews.Out]]));
  assert.equal(a.length, 1);
  assert.ok(a[0].bell && /pay/.test(a[0].text));
  const b = say(frame([[2, 0, 0, Load.Gold]], [[W, 2, CartNews.Out]]));
  assert.ok(!b[0].bell && b[0].tone === "info");
  const c = say(frame([[3, 1, 1, Load.Gold]], [[W, 3, CartNews.Out]]));
  assert.notEqual(c[0].text, a[0].text);
  // Home: said the first time, and after that the gold says it.
  assert.equal(say(frame([[1, 1, 1, Load.None]], [[W, 1, CartNews.Home]])).length, 1);
  assert.equal(say(frame([[3, 1, 1, Load.None]], [[W, 3, CartNews.Home]])).length, 0);
});

test("a wagon seized, driven off, got back; and theirs broken on the road: once, whatever becomes of the pieces", () => {
  const w = new RoadWatch();
  const say = (f: FrameData) => (w.frame(f, ME), w.look(null, ME, 0));
  say(frame([[1, 1, 1, Load.Gold]], []));
  assert.deepEqual(say(frame([[1, 1, 1, Load.Gold]], [[W, 1, CartNews.Held]])).map((n) => [n.key, n.tone, n.prio]), [["road-held", "bad", 3]]);
  assert.equal(say(frame([[1, 1, 0, Load.Gold]], [[W, 1, CartNews.Taken]]))[0].key, "road-taken");
  assert.equal(say(frame([[1, 1, 1, Load.Gold]], [[W, 1, CartNews.Back]]))[0].key, "road-back");
  say(frame([[4, 0, 0, Load.Gold]], []));
  const s = say(frame([[4, 0, 0, Load.None]], [[W, 4, CartNews.Over], [W, 4, CartNews.Smashed]]));
  assert.deepEqual(s.map((n) => [n.key, n.tone]), [["road-smashedTheirs", "good"]]);
  assert.equal(w.count.stopped, 1);
});

test("the hill: whose men have it, and what it is good for", () => {
  const w = new RoadWatch();
  const say = (news: number, by: number) => (w.frame(frame([], [[H, by, news, by]]), ME), w.look(null, ME, 0).map((n) => [n.key, n.tone]));
  assert.deepEqual(say(HillNews.Taken, 1), [["road-hill", "good"], ["road-calls", "info"]], "the first time he says about the wind as well");
  assert.deepEqual(say(HillNews.Lost, 1), [["road-hillLost", "bad"]]);
  assert.deepEqual(say(HillNews.Taken, 0), [["road-theirHill", "bad"]]);
  assert.deepEqual(say(HillNews.Lost, 0), [["road-theirHillLost", "good"]]);
  assert.deepEqual(say(HillNews.Taken, 1), [["road-hill", "good"]]);
});

test("your friend on the far side has the hill on his left and the gold on his right, and is told so", () => {
  const told = (me: 0 | 1) => {
    const w = new RoadWatch();
    w.frame(frame([[1, me, me, Load.Gold]], [[W, 1, CartNews.Out], [H, me, HillNews.Lost, me]]), me);
    return w.look(null, me, 0).map((n) => n.text).join(" ");
  };
  assert.ok(/on the left/.test(told(1)) && /company right/.test(told(1)), told(1));
  assert.ok(/on the right/.test(told(0)) && /company left/.test(told(0)), told(0));
});

test("the great gun: ours is spoken of when it is loaded, theirs ten seconds before", () => {
  const w = new RoadWatch(), info = (holder: number, load: number) => ({ pay: true, next: 0, waiting: [0, 0], home: [0, 0], robbed: [0, 0], lost: [0, 0], hill: { holder, alone: holder, share: 1, load } }) as never;
  const say = (holder: number, load: number) => w.look(info(holder, load), ME, 0).map((n) => n.key);
  assert.deepEqual(say(1, 1200), []);
  assert.deepEqual(say(1, 300), []);
  assert.deepEqual(say(1, 0), ["road-ready"]);
  assert.deepEqual(say(1, 0), [], "once");
  assert.deepEqual(say(0, 1200), []);
  assert.deepEqual(say(0, 500), ["road-loading"]);
  assert.deepEqual(say(0, 100), [], "once for each stone");
  assert.deepEqual(say(0, 0), []);
  assert.deepEqual(say(0, 3500), []);
  assert.deepEqual(say(0, 400), ["road-loading"]);
  assert.deepEqual(say(-1, -1), []);
});

test("men on the slope of our hill: said once for each lot of them, and only while it is ours", () => {
  const w = new RoadWatch(), h = hillAt();
  const men = (n: number, team: number, y: number) => {
    const m = new Float32Array(n * MINION_STRIDE);
    for (let i = 0; i < n; i++) m.set([i, h.x + 6 + i, y, h.z, 0, 0, team, 0, 0, 0], i * MINION_STRIDE);
    return { ...frame([], []), minions: m, minionCount: n } as FrameData;
  };
  const say = (f: FrameData, holder: number) => (w.frame(f, ME), w.look({ pay: true, next: 0, waiting: [0, 0], home: [0, 0], robbed: [0, 0], lost: [0, 0], hill: { holder, alone: -1, share: 1, load: 900 } } as never, ME, 0).map((n) => n.key));
  assert.deepEqual(say(men(5, ME, 3), ME), [], "our own are welcome");
  assert.deepEqual(say(men(5, 0, 0.4), ME), [], "on the road at the foot of it they may only be passing");
  assert.deepEqual(say(men(5, 0, 3), ME), ["road-climb"]);
  assert.deepEqual(say(men(4, 0, 4), ME), [], "once");
  assert.deepEqual(say(men(0, 0, 0), ME), []);
  assert.deepEqual(say(men(6, 0, 3), ME), ["road-climb"], "and the next lot again");
  say(men(0, 0, 0), ME);
  assert.deepEqual(say(men(6, 0, 3), -1), [], "not when it is not ours");
});

test("a wagon that cannot set out is spoken of after a while, once", () => {
  const w = new RoadWatch(), info = { pay: true, next: 0, waiting: [0, 1], home: [0, 0], robbed: [0, 0], lost: [0, 0], hill: null } as never;
  const said: string[] = [];
  for (let t = 0; t < 30 * 60; t += 30) said.push(...w.look(info, ME, t).map((n) => n.key));
  assert.deepEqual(said, ["road-waiting"]);
});

test("the first word about the great gun comes once the battle is under way and while nobody has it; who sends the companies is who is asked to", () => {
  const info = (holder: number) => ({ pay: true, next: 0, waiting: [0, 0], home: [0, 0], robbed: [0, 0], lost: [0, 0], hill: { holder, alone: -1, share: 0, load: -1, men: [0, 0] } }) as never;
  const said = (led: boolean, holder = -1) => {
    const w = new RoadWatch(), out: string[] = [];
    for (let t = 0; t < 40 * 60; t += 30) {
      w.frame(frame([], []), ME, led);
      out.push(...w.look(info(holder), ME, t).map((n) => `${n.key} ${n.text}`));
    }
    return out;
  };
  const asked = said(false), told = said(true);
  assert.equal(asked.length, 1);
  assert.ok(/^road-first .*Send a company right/.test(asked[0]), asked[0]);
  assert.equal(told.length, 1);
  assert.ok(/^road-firstLed /.test(told[0]) && !/Send/.test(told[0]), told[0]);
  assert.deepEqual(said(true, 0), [], "somebody was quicker: that has been said already");
  // Lost: a captain who leads is asked for a company, one who leaves it to the sergeant is told that one goes.
  const lost = (led: boolean) => {
    const w = new RoadWatch();
    w.frame(frame([], [[H, ME, HillNews.Lost, ME]]), ME, led);
    return w.look(null, ME, 0)[0].text;
  };
  assert.ok(/Send the next company right/.test(lost(false)), lost(false));
  assert.ok(!/Send/.test(lost(true)), lost(true));
});
