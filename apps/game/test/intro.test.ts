import { test } from "node:test";
import assert from "node:assert/strict";
import { INTRO, INTRO_GOAL, TEAM_COLOURS, introLines, introPhase } from "../src/ui/intro";

test("the card's lines for each kind of match", () => {
  const v = introLines({ mode: "versus", level: "Knight", team: 1 });
  assert.deepEqual(v, { title: "Versus AI: the Knight", side: "You hold the oxblood castle", goal: INTRO_GOAL, colour: "#d8424a" });
  const o = introLines({ mode: "online", friend: "Ada", team: 0 });
  assert.equal(o?.title, "Against Ada");
  assert.equal(o?.side, "You hold the green castle");
  assert.equal(o?.colour, TEAM_COLOURS[0]);
  assert.equal(o?.colour, "#c8d43a");
  assert.equal(introLines({ mode: "guided", team: 1 })?.title, "Guided match");
  assert.equal(INTRO_GOAL, "Bring down the enemy keep, or hold its courtyard for 20\u00a0s");
});

test("no card in the Practice range, a replay or with no mode", () => {
  assert.equal(introLines({ mode: "practice", team: 1 }), null);
  assert.equal(introLines({ mode: "watch", team: 1 }), null);
  assert.equal(introLines({ mode: null, team: 1 }), null);
});

test("missing names fall back to plain words", () => {
  assert.equal(introLines({ mode: "versus", team: 1 })?.title, "Versus AI");
  assert.equal(introLines({ mode: "online", friend: "", team: 0 })?.title, "Against a friend");
});

test("4.5 s shown, a 0.6 s fade, then gone; dismissed is gone at once", () => {
  assert.equal(introPhase(-1, false), "wait");
  assert.equal(introPhase(0, false), "show");
  assert.equal(introPhase(4.49, false), "show");
  assert.equal(introPhase(INTRO.hold, false), "fade");
  assert.equal(introPhase(5.09, false), "fade");
  assert.equal(introPhase(5.1, false), "gone");
  assert.equal(introPhase(1, true), "gone");
  assert.equal(introPhase(-1, true), "gone");
});
