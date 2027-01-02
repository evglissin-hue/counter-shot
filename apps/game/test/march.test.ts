import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyId, dailySiege, DRY, LEAN, EVERY_SIEGE, honourHeld, SIEGES, TALL } from "@keepfall/content";
import { readingTime, reword, talkOf, Voice } from "../src/march/voice";
import { BEATS, Beats, muted, pressWords, type BeatCtx, type Fall } from "../src/march/beats";
import { Hints, type HintCtx } from "../src/march/hints";
import { loadMarch, MARCH_KEY, nextSiege, numeral, record, roadOf, roadOpen, saveMarch, sealsWon, siegeAfter, unlocked, walked } from "../src/march/progress";
import { chargeFor, onArc } from "../src/march/charge";
import { bestLine, DAILY_KEY, dateWords, dayLine, loadDays, recordDay, saveDays, shareLine, week } from "../src/march/today";
import type { MatchInfo } from "../src/protocol";
import { dryNote, FULL_NOTE, KEG_BOY_NOTE, magazineBlewNote, millBlewNote } from "../src/powder";
import { structureWords } from "../src/eye";

const store = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

// ---- the voice ------------------------------------------------------------------------

test("one line at a time: a heavier one cuts in, a lighter one waits its turn, idle talk is let go", () => {
  let now = 0;
  const v = new Voice(() => now);
  assert.ok(v.say("Left of it. Come right.", { prio: 1 }));
  assert.equal(v.tick()?.text, "Left of it. Come right.");
  assert.equal(v.say("Nice morning.", { prio: 0 }), false);
  v.say("Marked.", { prio: 1 });
  assert.equal(v.tick()?.text, "Left of it. Come right.", "the second waits");
  v.say("They are in the courtyard!", { prio: 3, tone: "bad" });
  assert.equal(v.tick()?.text, "They are in the courtyard!");
  now += readingTime("They are in the courtyard!") + 1;
  assert.equal(v.tick(), null, "he takes a breath");
  now += 1000;
  v.say("Short. Lift her a touch.", { prio: 1 });
  assert.equal(v.tick(), null, "what can wait for it waits");
  now += 2600;
  assert.equal(v.tick()?.text, "Short. Lift her a touch.", "and the news it waited behind is old by now");
  now += readingTime("Short. Lift her a touch.") + 1;
  v.say("Both flanks at once.", { prio: 2 });
  assert.equal(v.tick()?.text, "Both flanks at once.", "what cannot, does not");
  now += 12000;
  assert.equal(v.tick(), null);
});

test("the same thing is not said twice in a row, and what has waited too long is not said at all", () => {
  let now = 0;
  const v = new Voice(() => now);
  assert.ok(v.say("They are at the gate.", { key: "gate" }));
  now += 5000;
  assert.equal(v.say("They are at the gate.", { key: "gate" }), false);
  now += 6000;
  assert.ok(v.say("They are at the gate.", { key: "gate", ms: 7400 }));
  v.say("The masons would like paying.");
  now += 7401;
  assert.equal(v.tick(), null, "stale news");
});

test("no line is up for less than it takes to read", () => {
  for (const s of EVERY_SIEGE) for (const b of BEATS[s.id]) for (const t of typeof b.say === "string" ? [b.say] : b.say) assert.ok(readingTime(t) >= 1500 + Math.min(6000, t.length * 40), t);
});

test("the game's notes come out in his words, or not at all", () => {
  assert.equal(reword("Your gate is under attack", "bad")?.text, "They are at the gate.");
  assert.equal(reword("Enemy mortar silenced", "good")?.text, "That is their mortar quiet.");
  assert.equal(reword("Enemy masons repairing the gate", "info"), null);
  assert.equal(reword("Your courtyard is being stormed", "bad")?.prio, 3);
  assert.equal(reword("Something nobody thought of", "info")?.text, "Something nobody thought of.");
  // Everything the game says of itself in a battle has been given to him: none of it comes through as it was.
  for (const t of [
    "Your bell is down: your guns fire late", "Your crane is down: masons build only the lowest 4 m", "Your signal mast is down: orders reach only new waves", "Your bell rings again", "Your crane is back", "Your signal mast is back up",
    "The bell waits for its tower", "The signal mast waits for the keep's roof", "The crane is down: high work waits", "Works repairs are off (Alt+5)", "Your bell ringer is down: the bell is silent", "Your signaller is down: the signal mast is silent",
    dryNote("Long gun", { eta: 200 } as never, 5, false), dryNote("Mortar", { eta: -1 } as never, 5, true), dryNote("Mortar", { eta: -1 } as never, 0, false), dryNote("Mortar", { eta: -1 } as never, 0, false, true), dryNote("Mortar", { eta: -1 } as never, 9, false),
    FULL_NOTE, KEG_BOY_NOTE, magazineBlewNote(true, 40).note, magazineBlewNote(false, 40).note, millBlewNote(true).note, millBlewNote(false).note,
    ...(["keep", "tower"] as const).flatMap((kind) => [true, false].flatMap((mine) => { const w = structureWords({ kind, name: "the front left tower" }, mine); return [w.groan, w.falling, w.saved]; })),
    "Not enough gold: 220 needed", "Barracks: not now", "Building on plot 3, left, by the keep", "Buttress rising on the front of your keep", "Out: back in 24 s: Q or E for another gun",
    "Your reserve is empty: places stay empty until it gains one (one a minute)", "4 of your household are down", "Tom Ash, mason, is down. A green hand takes his place.", "Five minutes left: then the taller keep wins", "One minute left",
    "Your gate is down", "Your gate is under attack", "The enemy gate is down", "Your gate is repaired", "The enemy gate is repaired", "Enemy ladder on your wall", "Your ladder is up", "Storming their courtyard: hold it for 20 s", "Your storm was beaten off", "Your courtyard is being stormed", "Storm beaten off",
    "Enemy masons repairing the gate", "Your masons are waiting for gold", "Sudden death: double income, faster reloads", "Your mortar is out: a shell", "Your swivel gun is out: its masonry fell", "Your swivel gun is out: its masonry fell, and goes up on timber", "Your swivel gun is back on timber, reloading", "Out: up on timber in 43 s: Q or E for another gun", "Enemy long gun silenced", "Your swivel gun is back, reloading", "300 gold unspent: press B to build", "left bridge down: send a wave down that road to relay it",
    "Waves take the centre road", "Waves take the left flank", "Gate repairs on", "Tower repairs off", "Barracks built: eight men", "Your Foundry is wrecked: rebuild it for half (B)", "The enemy is building a Powder Mill", "Enemy Barracks wrecked: its waves stop",
  ]) {
    const r = reword(t, "info");
    assert.ok(r === null || (r.text.replace(/[.!?]$/, "").toLowerCase() !== t.toLowerCase() && r.text.length <= 90), `as it was: ${t} -> ${r?.text}`);
    assert.ok(!r || (/^[A-Z]/.test(r.text) && /[.!?]$/.test(r.text) && !/\$\d/.test(r.text)), r?.text);
  }
});

test("he does not bring up what a siege has none of", () => {
  const said = (id: string, note: string) => {
    const r = reword(note, "info")!;
    return !r.about || talkOf(SIEGES.find((s) => s.id === id)!)(r.about);
  };
  const crane = "Your crane is down: masons build only the lowest 4 m", mast = "Your signal mast is down: orders reach only new waves", pay = "Your masons are waiting for gold", our = "Your gate is down", their = "The enemy gate is down";
  assert.deepEqual([crane, mast, pay, our, their].map((n) => said("brothers", n)), [false, false, false, false, false], "guns, and nothing but guns");
  assert.deepEqual([crane, mast, pay, our, their].map((n) => said("winter", n)), [true, true, true, true, true], "a whole castle");
  assert.deepEqual([said("ford", our), said("ford", their), said("toll", their), said("gate", mast), said("quoin", their)], [true, false, true, true, true]);
  assert.ok(talkOf(null)("gold") && talkOf(null)("works"), "a skirmish has everything");
});

test("the more often a thing has been said, the longer until it is said again", () => {
  let now = 0;
  const v = new Voice(() => now);
  const at: number[] = [];
  for (; now < 400_000; now += 500) if (v.say("They threw us out. We will go again.", { prio: 2 })) at.push(now / 1000);
  assert.deepEqual(at.slice(0, 5), [0, 9, 27, 63, 135]);
  assert.ok(at.length <= 9, `${at.length} times in seven minutes`);
});

// ---- the beats ------------------------------------------------------------------------

const info = (o: Partial<MatchInfo> = {}) => ({ tick: 0, shots: [0, 0], canMark: [], gateOpen: [false, false], order: 1, siege: { done: 0, need: 2, honours: [0, 0, 0] }, ...o }) as unknown as MatchInfo;
const ctx = (o: Partial<Omit<BeatCtx, "since">> = {}): Omit<BeatCtx, "since"> => ({ t: 1, idle: 0, shots: 0, info: info(), me: 1, foe: 0, gun: "longGun", view: "sight", fall: null, keepHolds: 1, skipped: 0, ...o });
const fell = (over: number, right: number, y = 0): Fall => ({ weapon: "longGun", over, right, y, n: 1 });

test("every siege has a good morning, and none of his lines has a dash or runs on", () => {
  for (const id of [...EVERY_SIEGE.map((s) => s.id), "daily", "squire", "knight", "warlord", "friend"]) {
    const list = BEATS[id];
    assert.ok(list?.some((b) => b.id === "hello"), id);
    for (const b of list) for (const t of typeof b.say === "string" ? [b.say] : b.say) {
      assert.ok(!/[\u2013\u2014]/.test(t), t);
      assert.ok(t.length <= 110, `${t.length}: ${t}`);
      for (const touch of [false, true]) assert.ok(!/[{}]/.test(pressWords(t, touch)), t);
    }
  }
  assert.deepEqual([muted("gate", "Their gate is open."), muted("quoin", "Their gate is open."), muted("brothers", "That is their mortar quiet."), muted(dailyId(20811), "That is their long gun quiet."), muted(null, "Their gate is open.")], [true, false, true, true, false]);
});

test("the toll: he greets you once, calls the fall of each shot, and says when the first is down", () => {
  const b = new Beats();
  b.start("toll");
  assert.match(b.due(ctx())[0].text, /^Morning, captain/);
  assert.equal(b.due(ctx({ t: 2 })).length, 0);
  assert.equal(b.due(ctx({ t: 5, shots: 1, fall: fell(-20, 0) }))[0].text, "Short. Lift her a touch.");
  assert.equal(b.due(ctx({ t: 9, shots: 1, fall: fell(0, 20) }))[0].text, "Right of it. Come left.");
  assert.equal(b.due(ctx({ t: 13, shots: 1, fall: fell(-18, 1) }))[0].text, "Grass again. A hair higher.", "the next way of saying it");
  assert.match(b.due(ctx({ t: 17, shots: 1, fall: fell(1, 1, 9) }))[0].text, /hat off/);
  const one = b.due(ctx({ t: 20, shots: 1, info: info({ siege: { done: 1, need: 2, honours: [0, 0, 0] } }) }));
  assert.ok(one.some((x) => x.text === "And down she comes. Now the other." && x.o.prio === 3));
  b.start("toll");
  assert.equal(b.due(ctx()).length, 1, "a new day, a new good morning");
});

test("the gate: he gives the word once it is open, and again if nobody moves", () => {
  const b = new Beats();
  b.start("gate");
  b.due(ctx());
  const open = info({ gateOpen: [true, false], order: 1 } as Partial<MatchInfo>);
  assert.match(b.due(ctx({ t: 30, info: open }))[0].text, /gate is open/);
  assert.equal(b.due(ctx({ t: 36, info: open })).length, 0);
  assert.match(b.due(ctx({ t: 46, info: open }))[0].text, /waiting for the word/);
  assert.equal(b.due(ctx({ t: 70, info: info({ gateOpen: [true, false], order: 2 } as Partial<MatchInfo>) })).length, 0, "once they go he leaves them to it");
  // Three times, each in other words, and then he lets it be.
  let said = 0;
  for (let t = 70; t < 400; t += 1) said += b.due(ctx({ t, info: open })).filter((x) => /word|gate|mind/.test(x.text)).length;
  assert.equal(said, 2);
});

// ---- the hints --------------------------------------------------------------------------

const hint = (o: Partial<HintCtx> = {}): HintCtx => ({ t: 20, view: "sight", locked: true, touch: false, pad: false, keys: false, noMouse: false, gun: "longGun", loaded: true, shots: 0, guns: 4, shows: SIEGES[7].shows, round: false, canVolley: false, gold: 0, building: false, tableDue: true, ...o });

test("one key at a time, gone once it has been used, and kept gone", () => {
  const s = store();
  const h = new Hints(s);
  assert.deepEqual(h.next(hint({ locked: false }))?.keys, ["Click"]);
  assert.equal(h.next(hint({ locked: false, keys: true }))?.text, "aim, and fire", "nobody who aims with the keys is asked for a mouse");
  assert.deepEqual(h.next(hint({ locked: false, noMouse: true }))?.keys, ["W A S D", "Space"], "nor anybody whose page may not have one");
  assert.equal(h.next(hint())?.text, "aim, and fire");
  for (let i = 0; i < 3; i++) h.use("fire");
  assert.equal(h.next(hint())?.text, "change guns");
  const again = new Hints(s);
  assert.equal(again.next(hint())?.text, "change guns");
  assert.deepEqual(new Hints(null).next(hint({ touch: true }))?.keys, ["Drag"], "a finger is told what a finger does");
});

test("a hint stays up long enough to read, rests, and does not take turns with another", () => {
  const h = new Hints(null);
  for (let i = 0; i < 3; i++) h.use("fire"), h.use("take"), h.use("guns");
  const shows = SIEGES[4].shows;
  const seen: string[] = [];
  // A volley that can be ordered every other second, as a busy battle has it.
  for (let t = 10; t < 130; t += 0.5) seen.push(h.next(hint({ t, shows, canVolley: Math.floor(t) % 2 === 0 }))?.text ?? "");
  const turns = seen.filter((x, i) => x !== (seen[i - 1] ?? "")).filter(Boolean).length;
  assert.ok(turns <= 3, `came up ${turns} times in two minutes`);
  assert.ok(seen.filter(Boolean).length <= 3 * 19, "nine seconds at a time");
  assert.equal(h.next(hint({ t: 1, shows, canVolley: true }))?.text, "a volley where that fell", "a new battle starts afresh");
});

test("nothing is hinted at before the siege that teaches it", () => {
  const h = new Hints(null);
  for (let i = 0; i < 3; i++) h.use("fire"), h.use("take");
  assert.equal(h.next(hint({ shows: SIEGES[0].shows, guns: 1, canVolley: true, gold: 500 })), null);
  // Through the Gate: the war table is shown once there is a word to give there.
  for (let i = 0; i < 2; i++) h.use("guns");
  assert.equal(h.next(hint({ shows: SIEGES[3].shows, tableDue: false })), null);
  assert.deepEqual(h.next(hint({ shows: SIEGES[3].shows }))?.keys, ["Tab"]);
});

// ---- the march --------------------------------------------------------------------------

test("the road opens one castle at a time and a win is kept", () => {
  const s = store();
  let m = loadMarch(s);
  assert.ok(unlocked(m, "toll") && !unlocked(m, "ford"));
  assert.equal(nextSiege(m), "toll");
  const lost = record(m, "toll", { won: false, honours: [1, 1, 1], ticks: 100, shots: 2 });
  assert.equal(sealsWon(lost.march), 0, "a lost siege earns nothing");
  const won = record(lost.march, "toll", { won: true, honours: [1, -1, 0], ticks: 3000, shots: 4 });
  m = won.march;
  assert.deepEqual(won.news, { fresh: [true, false, false], first: true, faster: false });
  assert.deepEqual([m.toll.won, m.toll.best, m.toll.shots, m.toll.tries], [true, 3000, 4, 2]);
  assert.ok(unlocked(m, "ford") && !unlocked(m, "powder"));
  // Seals add up over tries; the best time and the fewest shots stay.
  const better = record(m, "toll", { won: true, honours: [-1, 1, -1], ticks: 2000, shots: 9 });
  assert.deepEqual(better.march.toll.seals, [true, true, false]);
  assert.deepEqual([better.news.faster, better.march.toll.best, better.march.toll.shots], [true, 2000, 4]);
  saveMarch(s, better.march);
  assert.deepEqual(loadMarch(s), better.march);
});

test("junk in the browser's store is a fresh march, not a broken one", () => {
  const s = store();
  for (const raw of ["", "nonsense", "[]", '{"toll":7}', '{"toll":{"won":"yes","seals":"all","best":-4}}']) {
    s.m.set(MARCH_KEY, raw);
    const m = loadMarch(s);
    assert.deepEqual(m.toll, { won: false, seals: [false, false, false], best: 0, shots: 0, tries: 0 }, raw);
  }
  const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  saveMarch(blocked, loadMarch(blocked));
});

test("each road opens where the one before it ends, and the last castle stays the next one once all are down", () => {
  let m = loadMarch(null);
  const win = (id: string) => (m = record(m, id, { won: true, honours: [1, 1, 1], ticks: 60, shots: 1 }).march);
  for (const s of SIEGES) {
    assert.ok(!unlocked(m, "timber") && !walked(m, 0), s.id);
    win(s.id);
  }
  assert.ok(walked(m, 0) && !walked(m, 1) && unlocked(m, "timber") && !unlocked(m, "ninepins"));
  assert.deepEqual([nextSiege(m), sealsWon(m), sealsWon(m, 0), sealsWon(m, 1)], ["timber", 24, 24, 0]);
  assert.deepEqual([siegeAfter("toll"), siegeAfter("keepfall"), siegeAfter("ember"), siegeAfter("stones"), siegeAfter("seat"), siegeAfter(TALL[TALL.length - 1].id), siegeAfter("daily:1")], ["ford", "timber", "patience", "pay", "logs", null, null]);
  assert.deepEqual([roadOf("keepfall"), roadOf("timber"), roadOf("bucket")], [0, 1, 2]);
  assert.ok(!roadOpen(m, 2));
  for (const s of DRY) win(s.id);
  assert.deepEqual([nextSiege(m), sealsWon(m), walked(m, 1), roadOpen(m, 2)], ["patience", 39, true, true]);
  for (const s of LEAN) win(s.id);
  assert.deepEqual([nextSiege(m), sealsWon(m), walked(m, 2), roadOpen(m, 3)], ["logs", 54, true, true]);
  for (const s of TALL) win(s.id);
  assert.deepEqual([nextSiege(m), sealsWon(m), walked(m, 3)], [TALL[TALL.length - 1].id, EVERY_SIEGE.length * 3, true]);
  assert.deepEqual([1, 4, 8, 9, 12].map(numeral), ["I", "IV", "VIII", "IX", "XII"]);
  // Somebody who had walked the first road before there was a second keeps every seal, and finds it open.
  const s = store();
  s.m.set(MARCH_KEY, JSON.stringify(Object.fromEntries(SIEGES.map((x) => [x.id, { won: true, seals: [true, false, true], best: 900, shots: 3, tries: 2 }]))));
  const old = loadMarch(s);
  assert.deepEqual([nextSiege(old), sealsWon(old), old.timber.won], ["timber", 16, false]);
});

test("somebody who knows his guns may ride ahead to the second road: it stays open once he has fought there, and the first keeps his place", () => {
  let m = loadMarch(null);
  const fight = (id: string, won: boolean) => (m = record(m, id, { won, honours: [1, 0, 0], ticks: 60, shots: 1 }).march);
  fight("toll", true);
  assert.deepEqual([roadOpen(m, 0), roadOpen(m, 1), nextSiege(m)], [true, false, "ford"]);
  fight("timber", false);
  assert.deepEqual([roadOpen(m, 1), unlocked(m, "timber"), unlocked(m, "ninepins"), nextSiege(m)], [true, true, false, "timber"], "a siege lost there is enough");
  assert.ok(unlocked(m, "ford") && !unlocked(m, "powder"), "the first road is as he left it");
  for (const s of DRY) fight(s.id, true);
  assert.deepEqual([walked(m, 1), nextSiege(m)], [true, "patience"], "and on to the third, which that one opens");
  for (const s of LEAN) fight(s.id, true);
  for (const s of TALL) fight(s.id, true);
  assert.deepEqual([walked(m, 3), nextSiege(m)], [true, "ford"], "and then back to the first");
});

test("the dry year: he teaches each new thing and says nothing of it before", () => {
  const b = new Beats();
  b.start("timber");
  assert.match(b.due(ctx())[0].text, /oak, captain/);
  assert.match(b.due(ctx({ t: 12 }))[0].text, /where the wind comes from/);
  assert.match(b.due(ctx({ t: 14, shots: 1, fall: fell(0, 0, 3) }))[0].text, /That was stone/);
  b.start("ninepins");
  const kills = (done: number) => info({ siege: { done, need: 70, honours: [0, 0, 0] } } as Partial<MatchInfo>);
  b.due(ctx({ info: kills(0) }));
  assert.match(b.due(ctx({ t: 14, shots: 1, info: kills(1) }))[0].text, /Hit the road in front of them/);
  assert.match(b.due(ctx({ t: 20, shots: 2, skipped: 1, info: kills(6) }))[0].text, /like a stone across a pond/);
  assert.ok(b.due(ctx({ t: 30, skipped: 4, info: kills(35) })).some((x) => /Half of them down/.test(x.text)));
  b.start("ember");
  b.due(ctx());
  assert.match(pressWords(b.due(ctx({ t: 40 })).map((x) => x.text).join(" "), false), /R changes what a gun is loaded with/);
  for (const s of SIEGES) for (const x of BEATS[s.id]) assert.ok(!/hot shot|fire shell|\{round\}/i.test([x.say].flat().join(" ")), s.id);
});

test("the other round is hinted at only where a gun has one, and until it has been used", () => {
  const h = new Hints(null);
  for (let i = 0; i < 3; i++) h.use("fire"), h.use("guns");
  const shows = DRY[0].shows;
  assert.equal(h.next(hint({ shows, guns: 1 })), null);
  assert.deepEqual(h.next(hint({ t: 21, shows, guns: 1, round: true }))?.keys, ["R"]);
  assert.deepEqual(new Hints(null).next(hint({ t: 21, shows, guns: 1, round: true, touch: true, loaded: false }))?.keys, ["Tap"]);
  h.use("round"), h.use("round");
  assert.equal(h.next(hint({ t: 90, shows, guns: 1, round: true })), null);
});

// ---- the mortar's arc --------------------------------------------------------------------

test("the arc runs from near at its foot to far at its head", () => {
  assert.equal(chargeFor(20, 170, 95), 0.5);
  assert.equal(chargeFor(20, 170, 10), null);
  assert.equal(chargeFor(20, 170, 171), null);
  assert.ok(onArc(0).y > 60 && onArc(1).y < -60, "screen y grows downwards");
  assert.ok(Math.abs(onArc(0.5).y) < 1e-9);
});

// ---- today's siege --------------------------------------------------------------------------

test("the day's best is the fewest shots, then the quickest, and the line says so", () => {
  const s = store(), day = 20809;
  let d = loadDays(s);
  assert.equal(bestLine(d[day]), "Not fought yet");
  d = recordDay(d, day, { won: false, honours: [0, 0, 0], ticks: 900, shots: 1 }).days;
  assert.equal(bestLine(d[day]), "One try, not taken yet");
  let r = recordDay(d, day, { won: true, honours: [1, -1, 1], ticks: 3240, shots: 5 });
  assert.deepEqual([r.news.best, r.news.fresh], [true, [true, false, true]]);
  r = recordDay(r.days, day, { won: true, honours: [1, -1, 1], ticks: 3000, shots: 6 });
  assert.equal(r.news.best, false, "quicker, but with more shots");
  r = recordDay(r.days, day, { won: true, honours: [1, 1, 1], ticks: 3250, shots: 3 });
  assert.deepEqual([r.news.best, r.days[day].tries, r.days[day].seals], [true, 4, [true, true, true]]);
  assert.equal(bestLine(r.days[day]), "Your best: 3 shots, 0:54");
  assert.equal(dateWords(day), "22 December");
  assert.equal(shareLine(dailySiege(day), day, r.days[day]), `Keepfall, 22 December. ${dailySiege(day).order}: 3 shots, 0:54.`);
  saveDays(s, r.days);
  assert.deepEqual(loadDays(s), r.days);
  const w = week(r.days, day);
  assert.deepEqual(w.map((x) => x.date), [16, 17, 18, 19, 20, 21, 22]);
  assert.deepEqual([w[6].shots, w[6].today, w[5].shots], [3, true, null]);
});

test("the book of days keeps two months and shrugs at junk", () => {
  let d = loadDays(null);
  for (let k = 0; k < 80; k++) d = recordDay(d, 20000 + k, { won: true, honours: [1, 1, 1], ticks: 60, shots: 1 }).days;
  assert.equal(Object.keys(d).length, 60);
  assert.ok(d[20079] && !d[20000]);
  const s = store();
  for (const raw of ["x", "[1]", '{"a":1,"20809":{"shots":"many"}}']) {
    s.m.set(DAILY_KEY, raw);
    for (const r of Object.values(loadDays(s))) assert.deepEqual(r, { won: false, shots: 0, ticks: 0, tries: 0, seals: [false, false, false] });
  }
});

test("the title says each sort of day in a few words", () => {
  const lines = [0, 1, 2, 3].map((k) => dayLine(dailySiege(20808 + k)));
  assert.deepEqual([lines[0], lines[1], lines[3]], ["A magazine, in the fewest shots", "Three towers, in the fewest shots", "A keep, in the fewest shots"]);
  assert.match(lines[2], /^(Three|Four) guns, in the fewest shots$/);
});

test("a seal shows as wax from the start only where it is a limit to keep", () => {
  const held = (id: string) => SIEGES.find((s) => s.id === id)!.rules.honours.map(honourHeld);
  assert.deepEqual(held("toll"), [true, true, false], "shots, time, and a gate still to be broken");
  assert.deepEqual(held("ford"), [true, false, false], "the gate kept, men and tricks still to come");
  assert.deepEqual(held("keepfall"), [true, true, true]);
});

test("the day's siege has the sergeant's lines too", () => {
  const b = new Beats();
  const hello = (day: number) => {
    b.start(dailyId(day));
    return b.due(ctx())[0].text;
  };
  const week = [0, 1, 2, 3, 4].map((k) => hello(20810 + k));
  assert.equal(new Set(week).size, 5, "another good morning each day");
  assert.equal(hello(20810), week[0], "and the same one all that day");
});

// ---- a harpoon's four lines (5.5) ----------------------------------------------------------

test("what there is to know about a harpoon is said once each, at the moment it matters", () => {
  const h = new Hints(null), at = (o: Partial<HintCtx> = {}) => h.next(hint({ gun: "harpoon", ...o }))?.text ?? null;
  const fast = { fast: true, over: false, parted: false };
  assert.equal(at(), "it flies, it sticks, and they wind", "as he first stands at it");
  h.use("cast");
  assert.notEqual(at({ t: 21 }), "aim, and fire", "a harpoon is not a gun");
  assert.equal(at({ t: 22, loaded: false, rope: { fast: false, over: false, parted: false } }), at({ t: 22, loaded: false }), "in the air there is nothing new");
  assert.equal(at({ t: 23, loaded: false, rope: fast }), "they wind until something gives");
  assert.match(at({ t: 27, loaded: false, rope: { fast: false, over: true, parted: false } })!, /let it breathe/, "over the notch that comes first");
  h.use("breathe");
  h.use("haul");
  for (const rope of [fast, { fast: false, over: true, parted: false }]) assert.ok(!/wind/.test(at({ t: 60, loaded: false, rope }) ?? ""), "and never again");
  assert.match(at({ t: 70, loaded: false, rope: { fast: false, over: false, parted: true } })!, /a rope lasts a few seconds/);
  h.use("parted");
  assert.ok(!/rope/.test(at({ t: 90, loaded: false, rope: { fast: false, over: false, parted: true } }) ?? ""));
  assert.deepEqual(new Hints(null).next(hint({ gun: "harpoon", touch: true, locked: false }))?.keys, ["Hold"]);
  assert.equal(new Hints(null).next(hint({ gun: "springald" }))?.text, "aim, and fire", "a springald is like any gun");
});
