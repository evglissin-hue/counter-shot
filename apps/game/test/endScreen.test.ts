import { test } from "node:test";
import assert from "node:assert/strict";
import { tiles, betterSide, adviceFor, FAST_WIN_TICKS, type AdviceInput, pulledText } from "../src/ui/endScreen";

test("tiles: what you did to them on the left, with your share", () => {
  const t = tiles({ masonry: [120, 40], fallen: [30, 10], shots: [50, 70], stats: [{ goldEarned: 900 }, { goldEarned: 300 }] }, 1, 0);
  assert.deepEqual(
    t.map((x) => [x.label, x.you, x.them]),
    [
      ["Masonry brought down", 120, 40],
      ["Men felled", 30, 10],
      ["Gold earned", 300, 900],
      ["Shots fired", 70, 50],
    ],
  );
  assert.equal(t[0].share, 0.75);
  assert.equal(t[2].share, 0.25);
});

test("tiles: an empty bar when both are 0, a tile left out with no numbers", () => {
  const t = tiles({ masonry: null, fallen: [0, 0], shots: [0, 4], stats: null }, 0, 1);
  assert.deepEqual(t.map((x) => x.label), ["Men felled", "Shots fired"]);
  assert.equal(t[0].share, null);
  assert.equal(t[1].share, 0);
});

test("betterSide: the lower is better for things lost, the higher otherwise", () => {
  assert.equal(betterSide("Masonry lost", 10, 40), "you");
  assert.equal(betterSide("Men lost", 40, 10), "them");
  assert.equal(betterSide("Household lost", 3, 3), "even");
  assert.equal(betterSide("Gold earned", 900, 300), "you");
  assert.equal(betterSide("Guns silenced", 1, 4), "them");
  assert.equal(betterSide("Shots fired", "", ""), "even");
  assert.equal(betterSide("Trick shots", "none", 2), "even");
});

const base: AdviceInput = { outcome: "lost", reason: "keep", mode: "versus", level: "knight", ticks: 20 * 3600, wavesMine: 6, wavesTheirs: 6, goldLeft: 50, gunsSilenced: 3, gunsLost: 3 };

test("advice for a loss: waves first, then gold unspent, then guns silenced, then a storm, then the fallback", () => {
  assert.equal(adviceFor({ ...base, wavesMine: 4, wavesTheirs: 9, goldLeft: 900 }), "They sent 9 waves to your 4. A second barracks doubles yours.");
  // Two more is not enough to say so.
  assert.doesNotMatch(adviceFor({ ...base, wavesMine: 4, wavesTheirs: 6 }), /waves to your/);
  assert.equal(adviceFor({ ...base, goldLeft: 420, gunsLost: 9 }), "You ended with 420 gold unspent. Spend it in the build menu (B) while the walls stand.");
  assert.equal(adviceFor({ ...base, gunsSilenced: 2, gunsLost: 6 }), "Your guns were silenced 6 times to their 2. Keep masons on the towers under them.");
  assert.doesNotMatch(adviceFor({ ...base, gunsSilenced: null, gunsLost: 6 }), /silenced/);
  assert.match(adviceFor({ ...base, reason: "storm" }), /held your courtyard/);
  assert.match(adviceFor(base), /Mark where your shots land/);
  assert.match(adviceFor({ ...base, reason: "surrender" }), /Mark where your shots land/);
});

test("advice for a win and a draw", () => {
  const won: AdviceInput = { ...base, outcome: "won" };
  assert.equal(adviceFor({ ...won, ticks: 9 * 3600 + 12 * 60 }), "Won in 9:12. Try the next level up: the Warlord.");
  assert.equal(adviceFor({ ...won, level: "squire", ticks: FAST_WIN_TICKS }), "Won in 12:00. Try the next level up: the Knight.");
  assert.equal(adviceFor({ ...won, level: "warlord", ticks: 3600 * 5 }), "Won in 5:00 against the Warlord.");
  assert.equal(adviceFor({ ...won, ticks: FAST_WIN_TICKS + 60 }), "A win. The next one can come sooner.");
  assert.equal(adviceFor({ ...won, mode: "online", level: undefined, ticks: 600 }), "A win. The next one can come sooner.");
  assert.match(adviceFor({ ...won, mode: "guided", level: undefined }), /Squire is next/);
  assert.equal(adviceFor({ ...base, outcome: "draw" }), "Even to the last. Another match settles it.");
});

test("what the harpoons fetched, as it is read out", () => {
  assert.equal(pulledText(null), "");
  assert.equal(pulledText([0, 0, 0]), "");
  assert.equal(pulledText([1, 0, 0]), "a stone");
  assert.equal(pulledText([31, 2, 1]), "31 stones, 2 guns and a giant");
  assert.equal(pulledText([12, 0, 2]), "12 stones and 2 giants");
});
