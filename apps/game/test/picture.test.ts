import { test } from "node:test";
import assert from "node:assert/strict";
import { GRITTY } from "../src/render/styles";
import { BRIGHTNESS, PICTURE_KEYS, VIVID, brightnessToSlider, clampBrightness, loadPicture, parseBrightness, parseColour, pictureFor, savePicture, sliderToBrightness, type PictureStore } from "../src/ui/picture";

const ownNumbers = {
  exposure: GRITTY.exposure,
  saturation: GRITTY.grade.saturation,
  contrast: GRITTY.grade.contrast,
  vignette: GRITTY.grade.vignette,
  grain: GRITTY.grade.grain,
  fogDensity: GRITTY.fog.density,
};

test("gritty at 100 is the preset's own numbers, exactly", () => {
  assert.deepEqual(pictureFor(GRITTY, { brightness: 1, colour: "gritty" }), ownNumbers);
  // And the preset is still the owner's look.
  assert.equal(GRITTY.exposure, 1.18);
  assert.equal(GRITTY.grade.saturation, 0.74);
  assert.equal(GRITTY.grade.contrast, 1.16);
  assert.equal(GRITTY.grade.vignette, 0.4);
  assert.equal(GRITTY.grade.grain, 0.035);
  assert.equal(GRITTY.fog.density, 0.0015);
});

test("vivid changes only the five fields", () => {
  const v = pictureFor(GRITTY, { brightness: 1, colour: "vivid" });
  assert.equal(v.exposure, GRITTY.exposure);
  assert.equal(v.saturation, VIVID.saturation);
  assert.equal(v.contrast, VIVID.contrast);
  assert.equal(v.vignette, VIVID.vignette);
  assert.equal(v.grain, VIVID.grain);
  assert.equal(v.fogDensity, GRITTY.fog.density * VIVID.fogScale);
  assert.deepEqual(Object.keys(v).sort(), Object.keys(ownNumbers).sort());
  // The preset itself is untouched.
  assert.deepEqual(pictureFor(GRITTY, { brightness: 1, colour: "gritty" }), ownNumbers);
});

test("brightness scales the exposure and clamps to 0.8 .. 1.3", () => {
  assert.equal(pictureFor(GRITTY, { brightness: 1.2, colour: "gritty" }).exposure, GRITTY.exposure * 1.2);
  assert.equal(pictureFor(GRITTY, { brightness: 3, colour: "gritty" }).exposure, GRITTY.exposure * BRIGHTNESS.max);
  assert.equal(pictureFor(GRITTY, { brightness: 0.1, colour: "vivid" }).exposure, GRITTY.exposure * BRIGHTNESS.min);
  assert.equal(pictureFor(GRITTY, { brightness: Number.NaN, colour: "gritty" }).exposure, GRITTY.exposure);
  assert.equal(clampBrightness(Infinity), 1);
  // Brightness touches nothing else.
  const b = pictureFor(GRITTY, { brightness: 1.3, colour: "gritty" });
  assert.deepEqual({ ...b, exposure: 0 }, { ...ownNumbers, exposure: 0 });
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
  assert.equal(parseColour("vivid"), "vivid");
  assert.equal(parseColour("gritty"), "gritty");
  assert.equal(parseColour("neon"), "gritty");
  assert.equal(parseColour(null), "gritty");
});

function memStore(): PictureStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

test("stored settings survive a save and a load", () => {
  const s = memStore();
  assert.deepEqual(loadPicture(s), { brightness: 1, colour: "gritty" });
  savePicture(s, { brightness: 1.15, colour: "vivid" });
  assert.equal(s.data.get(PICTURE_KEYS.brightness), "1.15");
  assert.equal(s.data.get(PICTURE_KEYS.colour), "vivid");
  assert.deepEqual(loadPicture(s), { brightness: 1.15, colour: "vivid" });
  s.data.set(PICTURE_KEYS.brightness, "5");
  s.data.set(PICTURE_KEYS.colour, "x");
  assert.deepEqual(loadPicture(s), { brightness: 1.3, colour: "gritty" });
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
  assert.deepEqual(loadPicture(broken), { brightness: 1, colour: "gritty" });
  assert.doesNotThrow(() => savePicture(broken, { brightness: 1.2, colour: "vivid" }));
  assert.deepEqual(loadPicture(null), { brightness: 1, colour: "gritty" });
});
