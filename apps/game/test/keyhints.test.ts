import { test } from "node:test";
import assert from "node:assert/strict";
import { hintsFor, HintStore, LEARNED_AT, loadEnabled, saveEnabled, type HintState } from "../src/ui/keyhints";

const base: HintState = {
  view: "sight",
  weapon: "longGun",
  locked: true,
  usedPad: false,
  riding: false,
  following: false,
  canMark: false,
  buildOpen: false,
  hasEmptySlot: false,
  isMatch: true,
  hasMarks: false,
  paused: false,
};

const ids = (s: Partial<HintState>, used: Record<string, number> = {}) => hintsFor({ ...base, ...s }, used).map((h) => h.id);

test("the sight, long gun: fire, zoom, then the context, at most three", () => {
  const h = hintsFor(base, {});
  assert.deepEqual(h.map((x) => x.id), ["fire", "zoom", "spin"]);
  assert.deepEqual(h[0], { id: "fire", keys: ["Space"], text: "Fire" });
  assert.deepEqual(h[1].keys, ["Right mouse"]);
});

test("the sight, mortar: hold then let go, and the fuse keys", () => {
  const h = hintsFor({ ...base, weapon: "mortar" }, {});
  assert.deepEqual(h.map((x) => x.id), ["fire", "zoom", "fuse"]);
  assert.equal(h[0].text, "Hold, then let go");
  assert.deepEqual(h[2].keys, ["[", "]"]);
});

test("a landing that may be marked, and marks held, come first among the context", () => {
  assert.deepEqual(ids({ canMark: true }), ["fire", "zoom", "mark"]);
  assert.deepEqual(ids({ hasMarks: true }), ["fire", "zoom", "salvo"]);
  assert.deepEqual(ids({ canMark: true, hasMarks: true }, { fire: 3 }), ["zoom", "mark", "salvo"]);
});

test("learned hints (three uses) are dropped and the next one comes up", () => {
  assert.deepEqual(ids({}, { fire: LEARNED_AT }), ["zoom", "spin", "shotcam"]);
  assert.deepEqual(ids({}, { fire: 2 }), ["fire", "zoom", "spin"]);
  assert.deepEqual(ids({}, { fire: 3, zoom: 3, spin: 3, shotcam: 3, overview: 3, build: 3, gun: 3 }), []);
});

test("a practice range has no build hint; an empty slot pulls build forward", () => {
  assert.ok(!ids({ isMatch: false }, { fire: 3, zoom: 3 }).includes("build"));
  assert.deepEqual(ids({ hasEmptySlot: true }, { fire: 3, zoom: 3 }), ["build", "spin", "shotcam"]);
});

test("the mouse free: no zoom hint", () => {
  assert.ok(!ids({ locked: false }).includes("zoom"));
});

test("the overview: drag, back to the gun, click a plot (a match), then scroll", () => {
  assert.deepEqual(ids({ view: "overview" }), ["ov-orbit", "ov-back", "ov-build"]);
  assert.deepEqual(ids({ view: "overview", isMatch: false }), ["ov-orbit", "ov-back", "ov-zoom"]);
  assert.deepEqual(ids({ view: "overview" }, { "ov-orbit": 3 }), ["ov-back", "ov-build", "ov-zoom"]);
});

test("nothing riding a shell, with a gamepad, paused, building, unticked or suppressed", () => {
  assert.deepEqual(ids({ riding: true }), []);
  assert.deepEqual(ids({ usedPad: true }), []);
  assert.deepEqual(ids({ paused: true }), []);
  assert.deepEqual(ids({ buildOpen: true }), []);
  assert.deepEqual(hintsFor({ ...base, enabled: false }, {}), []);
  assert.deepEqual(hintsFor({ ...base, suppressed: true }, {}), []);
  assert.ok(hintsFor({ ...base, enabled: true }, {}).length > 0);
});

test("the store counts to three and keeps it in storage", () => {
  const mem = new Map<string, string>();
  const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const s = new HintStore(st);
  for (let i = 0; i < 5; i++) s.use("fire");
  assert.equal(s.uses().fire, LEARNED_AT);
  assert.equal(new HintStore(st).uses().fire, LEARNED_AT);
  assert.ok(mem.get("keepfall.hints")?.includes("fire"));
});

test("the store holds counts in memory when storage fails", () => {
  const bad = {
    getItem: () => {
      throw new Error("no storage");
    },
    setItem: () => {
      throw new Error("no storage");
    },
  };
  const s = new HintStore(bad);
  assert.ok(s.use("zoom"));
  assert.equal(s.uses().zoom, 1);
  assert.equal(loadEnabled(bad), true);
  assert.doesNotThrow(() => saveEnabled(false, bad));
  const none = new HintStore(null);
  none.use("a");
  assert.equal(none.uses().a, 1);
});

test("the store survives a damaged value", () => {
  const st = { getItem: () => "{not json", setItem: () => {} };
  assert.deepEqual(new HintStore(st).uses(), {});
});

test("the setting defaults on and keeps what was saved", () => {
  const mem = new Map<string, string>();
  const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  assert.equal(loadEnabled(st), true);
  saveEnabled(false, st);
  assert.equal(loadEnabled(st), false);
  saveEnabled(true, st);
  assert.equal(loadEnabled(st), true);
});

test("a harpoon: fire and hold; while its rope is out there is one thing to do with it", () => {
  const h = hintsFor({ ...base, weapon: "harpoon" }, {});
  assert.deepEqual(h[0], { id: "cast", keys: ["Space"], text: "Fire, and hold to wind" });
  assert.deepEqual(hintsFor({ ...base, weapon: "harpoon", rope: "fast" }, {}).map((x) => x.text), ["Hold to wind"]);
  assert.deepEqual(hintsFor({ ...base, weapon: "harpoon", rope: "over" }, {}).map((x) => x.text), ["Let go to let it breathe"]);
  assert.deepEqual(hintsFor({ ...base, weapon: "harpoon", rope: "home" }, {}), [{ id: "home", keys: [], text: "Winding in" }]);
  assert.deepEqual(hintsFor({ ...base, weapon: "springald" }, {})[0].text, "Fire");
});
