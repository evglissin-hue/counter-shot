import { test } from "node:test";
import assert from "node:assert/strict";
import { nextTab, readoutText } from "../src/ui/helpPanel";

test("Left and Right move between the two tabs and wrap", () => {
  assert.equal(nextTab("controls", "ArrowRight"), "settings");
  assert.equal(nextTab("settings", "ArrowRight"), "controls");
  assert.equal(nextTab("controls", "ArrowLeft"), "settings");
  assert.equal(nextTab("settings", "ArrowLeft"), "controls");
});

test("Home and End jump to the first and last tab", () => {
  assert.equal(nextTab("settings", "Home"), "controls");
  assert.equal(nextTab("controls", "End"), "settings");
});

test("any other key leaves the tabs alone", () => {
  assert.equal(nextTab("controls", "ArrowUp"), null);
  assert.equal(nextTab("settings", "KeyH"), null);
  assert.equal(nextTab("controls", "Enter"), null);
});

test("a percent read-out is a whole number with a %", () => {
  assert.equal(readoutText("percent", "80"), "80%");
  assert.equal(readoutText("percent", 0), "0%");
  assert.equal(readoutText("percent", "100"), "100%");
  assert.equal(readoutText("percent", "62.5"), "63%");
});

test("the mouse speed read-out is a factor to one place", () => {
  assert.equal(readoutText("speed", "1"), "1.0x");
  assert.equal(readoutText("speed", "0.4"), "0.4x");
  assert.equal(readoutText("speed", "2.5"), "2.5x");
  assert.equal(readoutText("speed", 1.2000000000000002), "1.2x");
});

test("a value that is not a number reads as nothing", () => {
  assert.equal(readoutText("percent", ""), "");
  assert.equal(readoutText("percent", "abc"), "");
  assert.equal(readoutText("speed", "NaN"), "");
});
