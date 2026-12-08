// The quality pass: which music the page wants, how loud, and when a looping track hands over to its next pass.

import { test } from "node:test";
import assert from "node:assert/strict";
import { LOOP_FADE, musicFor, musicGain, nextPassAt, trackFor, type MusicView } from "../src/music";

const view = (v: Partial<MusicView>): MusicView => ({ mode: "versus", result: null, film: false, loading: false, ...v });

test("the title theme before a match, the bed under one, a piece for its end", () => {
  assert.equal(musicFor(view({ mode: null })), "title");
  assert.equal(musicFor(view({})), "siege");
  assert.equal(musicFor(view({ mode: "online" })), "siege");
  assert.equal(musicFor(view({ mode: "guided" })), "siege");
  assert.equal(musicFor(view({ mode: "practice" })), "siege");
  assert.equal(musicFor(view({ result: "won" })), "victory");
  assert.equal(musicFor(view({ result: "lost" })), "defeat");
  assert.equal(musicFor(view({ result: "draw" })), "after");
  assert.equal(musicFor(view({ loading: true })), "title", "the title theme plays while the walls go up");
  assert.equal(musicFor(view({ mode: "watch", loading: true })), "off");
});

test("no music in a replay file or while a film records, whatever else is on screen", () => {
  assert.equal(musicFor(view({ mode: "watch" })), "off");
  assert.equal(musicFor(view({ mode: "watch", result: "won" })), "off");
  assert.equal(musicFor(view({ film: true })), "off");
  assert.equal(musicFor(view({ film: true, result: "lost" })), "off");
  assert.equal(musicFor(view({ mode: null, film: true })), "off");
});

test("every state but off has a track; the bed and the end screen sit under the title theme", () => {
  assert.equal(trackFor("off"), null);
  assert.deepEqual(trackFor("title"), { track: "title", level: 1 });
  assert.equal(trackFor("after")?.track, "title");
  assert.ok((trackFor("after")?.level ?? 1) < 1);
  assert.equal(trackFor("siege")?.track, "siege");
  assert.ok((trackFor("siege")?.level ?? 1) < 1);
  assert.equal(trackFor("victory")?.track, "victory");
  assert.equal(trackFor("defeat")?.track, "defeat");
});

test("the music slider: silent at 0, full at 1, rising all the way, out of range clamped", () => {
  assert.equal(musicGain(0), 0);
  assert.equal(musicGain(1), 1);
  assert.equal(musicGain(-1), 0);
  assert.equal(musicGain(2), 1);
  let last = 0;
  for (let v = 0.05; v <= 1.0001; v += 0.05) {
    const g = musicGain(v);
    assert.ok(g > last, `rises at ${v.toFixed(2)}`);
    last = g;
  }
  assert.ok(musicGain(0.6) > 0.36, "the middle of the slider is louder than a square curve would make it");
});

test("a looping track's next pass starts a crossfade before this one ends; the two end pieces do not loop", () => {
  assert.equal(nextPassAt(10, 78.7, LOOP_FADE.title), 10 + 78.7 - LOOP_FADE.title);
  assert.equal(nextPassAt(0, 60, LOOP_FADE.siege), 60 - LOOP_FADE.siege);
  assert.ok(LOOP_FADE.title > 0 && LOOP_FADE.siege > 0);
  assert.equal(LOOP_FADE.victory, 0);
  assert.equal(LOOP_FADE.defeat, 0);
  assert.equal(nextPassAt(5, 0.5, 3), 6, "a broken, tiny track never loops faster than once a second");
});
