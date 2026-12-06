import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyRecords, parseRecords, recordResult, recordLine, outcomeOf, clockOf, loadRecords, saveRecords, OnceGuard, RECORDS_KEY } from "../src/ui/records";

test("a broken, missing or foreign value reads as empty", () => {
  assert.deepEqual(parseRecords(null), emptyRecords());
  assert.deepEqual(parseRecords(""), emptyRecords());
  assert.deepEqual(parseRecords("{not json"), emptyRecords());
  assert.deepEqual(parseRecords('{"v":2,"levels":{"knight":{"wins":5}}}'), emptyRecords());
  assert.deepEqual(parseRecords("42"), emptyRecords());
  const r = parseRecords('{"v":1,"levels":{"knight":{"wins":3,"losses":"x","bestTicks":-5}},"friend":null}');
  assert.equal(r.levels.knight.wins, 3);
  assert.equal(r.levels.knight.losses, 0);
  assert.equal(r.levels.knight.bestTicks, 0);
  assert.deepEqual(r.friend, { wins: 0, losses: 0, draws: 0 });
});

test("each outcome counts at its level and round trips through the text", () => {
  let r = emptyRecords();
  r = recordResult(r, { mode: "versus", level: "knight", outcome: "won", ticks: 600 * 60 }).records;
  r = recordResult(r, { mode: "versus", level: "knight", outcome: "lost", ticks: 300 * 60 }).records;
  r = recordResult(r, { mode: "versus", level: "knight", outcome: "draw", ticks: 900 * 60 }).records;
  assert.deepEqual(r.levels.knight, { wins: 1, losses: 1, draws: 1, bestTicks: 600 * 60, streak: 0, bestStreak: 1 });
  assert.equal(r.levels.squire.wins, 0);
  assert.deepEqual(parseRecords(JSON.stringify(r)), r);
});

test("the news: a first win, a faster win, a longer streak", () => {
  let r = emptyRecords();
  let out = recordResult(r, { mode: "versus", level: "knight", outcome: "won", ticks: 602 * 60 });
  assert.deepEqual(out.news.map((n) => n.text), ["First win against the Knight"]);
  r = out.records;
  out = recordResult(r, { mode: "versus", level: "knight", outcome: "won", ticks: 521 * 60 });
  assert.deepEqual(out.news.map((n) => n.kind), ["fastest", "streak"]);
  assert.equal(out.news[0].text, "Fastest win at this level: 8:41 (was 10:02)");
  assert.equal(out.news[1].text, "2 wins in a row");
  r = out.records;
  // Slower and the streak only equals nothing before: a streak of 3 is news, the time is not.
  out = recordResult(r, { mode: "versus", level: "knight", outcome: "won", ticks: 700 * 60 });
  assert.deepEqual(out.news.map((n) => n.text), ["3 wins in a row"]);
  assert.equal(out.records.levels.knight.bestTicks, 521 * 60);
  // A loss ends the streak; winning again is no news until it passes the best.
  r = recordResult(out.records, { mode: "versus", level: "knight", outcome: "lost", ticks: 100 }).records;
  assert.equal(r.levels.knight.streak, 0);
  assert.equal(r.levels.knight.bestStreak, 3);
  out = recordResult(r, { mode: "versus", level: "knight", outcome: "won", ticks: 800 * 60 });
  assert.deepEqual(out.news, []);
});

test("a surrender is a loss and ends the streak", () => {
  assert.equal(outcomeOf({ winner: 0, reason: "surrender" }, 1), "lost");
  assert.equal(outcomeOf({ winner: 1, reason: "surrender" }, 1), "won");
  assert.equal(outcomeOf({ winner: -1, reason: "surrender" }, 1), "draw");
  let r = recordResult(emptyRecords(), { mode: "versus", level: "squire", outcome: "won", ticks: 3600 }).records;
  r = recordResult(r, { mode: "versus", level: "squire", outcome: outcomeOf({ winner: 0, reason: "surrender" }, 1), ticks: 600 }).records;
  assert.equal(r.levels.squire.losses, 1);
  assert.equal(r.levels.squire.streak, 0);
});

test("a replay, the Practice range and a level-less versus record nothing", () => {
  const r = emptyRecords();
  for (const mode of ["watch", "practice"]) {
    const out = recordResult(r, { mode, level: "knight", outcome: "won", ticks: 600 });
    assert.equal(out.records, r);
    assert.deepEqual(out.news, []);
  }
  assert.deepEqual(recordResult(r, { mode: "versus", outcome: "won", ticks: 600 }).records, r);
});

test("a friend's match and the guided match", () => {
  let out = recordResult(emptyRecords(), { mode: "online", outcome: "won", ticks: 600 });
  assert.deepEqual(out.records.friend, { wins: 1, losses: 0, draws: 0 });
  assert.equal(out.news[0].text, "First win against a friend");
  out = recordResult(out.records, { mode: "online", outcome: "lost", ticks: 600 });
  assert.deepEqual(out.records.friend, { wins: 1, losses: 1, draws: 0 });
  out = recordResult(out.records, { mode: "guided", outcome: "won", ticks: 600 });
  assert.equal(out.records.guided.wins, 1);
  assert.equal(out.news[0].kind, "first");
  assert.equal(recordResult(out.records, { mode: "guided", outcome: "lost", ticks: 600 }).records.guided.wins, 1);
});

test("the menu's record line", () => {
  assert.equal(recordLine(emptyRecords().levels.knight), "");
  assert.equal(recordLine({ wins: 3, losses: 1, draws: 0, bestTicks: 521 * 60 }), "3 won, 1 lost, best 8:41");
  assert.equal(recordLine({ wins: 0, losses: 2, draws: 1, bestTicks: 0 }), "0 won, 2 lost, 1 drawn");
  assert.equal(recordLine({ wins: 1, losses: 0, draws: 0 }), "1 won, 0 lost");
  assert.equal(clockOf(0), "0:00");
  assert.equal(clockOf(3661 * 60), "61:01");
});

test("records survive a reload through the store; a store that throws reads as empty", () => {
  const m = new Map<string, string>();
  const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  const r = recordResult(emptyRecords(), { mode: "versus", level: "warlord", outcome: "won", ticks: 999 }).records;
  saveRecords(r, store);
  assert.ok(m.has(RECORDS_KEY));
  assert.deepEqual(loadRecords(store), r);
  const bad = {
    getItem: (): string | null => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.deepEqual(loadRecords(bad), emptyRecords());
  assert.doesNotThrow(() => saveRecords(r, bad));
  assert.deepEqual(loadRecords(null), emptyRecords());
});

test("one match is recorded once, however often its end screen opens", () => {
  const once = new OnceGuard();
  assert.equal(once.take("3:5400"), true);
  assert.equal(once.take("3:5400"), false);
  assert.equal(once.take("4:5400"), true);
});
