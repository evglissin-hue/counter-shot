import { test } from "node:test";
import assert from "node:assert/strict";
import { BRIGHTNESS, PICTURE_KEYS, brightnessToSlider, clampBrightness, loadPicture, parseBrightness, parseColour, pictureFor, savePicture, sliderToBrightness, type PictureStore } from "../src/ui/picture";

test("brightness is passed on, clamped to 0.8 .. 1.3; colour is full or muted", () => {
  assert.deepEqual(pictureFor({ brightness: 1, colour: "full" }), { brightness: 1, muted: false });
  assert.deepEqual(pictureFor({ brightness: 1.2, colour: "muted" }), { brightness: 1.2, muted: true });
  assert.equal(pictureFor({ brightness: 3, colour: "full" }).brightness, BRIGHTNESS.max);
  assert.equal(pictureFor({ brightness: 0.1, colour: "full" }).brightness, BRIGHTNESS.min);
  assert.equal(pictureFor({ brightness: Number.NaN, colour: "full" }).brightness, 1);
  assert.equal(clampBrightness(Infinity), 1);
});

test("the slider's 80 to 130", () => {
  assert.equal(sliderToBrightness("100"), 1);
  assert.equal(sliderToBrightness(85), 0.85);
  assert.equal(sliderToBrightness(200), 1.3);
  assert.equal(sliderToBrightness("junk"), 1);
  assert.equal(brightnessToSlider(1.15), 115);
  assert.equal(brightnessToSlider(0.5), 80);
});

test("parse: junk and nothing give the defaults", () => {
  assert.equal(parseBrightness(null), 1);
  assert.equal(parseBrightness(""), 1);
  assert.equal(parseBrightness("abc"), 1);
  assert.equal(parseBrightness("1.1"), 1.1);
  assert.equal(parseBrightness("9"), 1.3);
  assert.equal(parseColour("muted"), "muted");
  assert.equal(parseColour("full"), "full");
  assert.equal(parseColour("neon"), "full");
  assert.equal(parseColour(null), "full");
});

function memStore(): PictureStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

test("stored settings survive a save and a load", () => {
  const s = memStore();
  assert.deepEqual(loadPicture(s), { brightness: 1, colour: "full" });
  savePicture(s, { brightness: 1.15, colour: "muted" });
  assert.equal(s.data.get(PICTURE_KEYS.brightness), "1.15");
  assert.equal(s.data.get(PICTURE_KEYS.colour), "muted");
  assert.deepEqual(loadPicture(s), { brightness: 1.15, colour: "muted" });
  s.data.set(PICTURE_KEYS.brightness, "5");
  s.data.set(PICTURE_KEYS.colour, "x");
  assert.deepEqual(loadPicture(s), { brightness: 1.3, colour: "full" });
});

test("blocked storage: defaults, and saving does not throw", () => {
  const broken: PictureStore = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.deepEqual(loadPicture(broken), { brightness: 1, colour: "full" });
  assert.doesNotThrow(() => savePicture(broken, { brightness: 1.2, colour: "muted" }));
  assert.deepEqual(loadPicture(null), { brightness: 1, colour: "full" });
});
