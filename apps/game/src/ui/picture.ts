// The picture settings (quality pass): brightness and the colour variant, on top of the one Gritty look.
// Pure: settings to the numbers the renderer applies, and reading and writing them in storage.
// Page code, not physics: nothing here feeds the match.

import type { Picture } from "../render/api";

export type Colour = "gritty" | "vivid";
export const COLOURS: readonly Colour[] = ["gritty", "vivid"];

export interface PictureSettings {
  /** Multiplies the tone mapping exposure: 0.8 to 1.3, 1 is the look as drawn. */
  brightness: number;
  colour: Colour;
}

export const BRIGHTNESS = { min: 0.8, max: 1.3, def: 1 } as const;
export const PICTURE_DEFAULT: PictureSettings = { brightness: BRIGHTNESS.def, colour: "gritty" };
export const PICTURE_KEYS = { brightness: "keepfall.brightness", colour: "keepfall.colour" } as const;

/**
 * Vivid: the same look with more colour and separation. Only these fields change; tone mapping and lights stay.
 * The brief's numbers, kept after the side by side stills (they keep the overcast mood and lift the far castle off the hills).
 */
export const VIVID = { saturation: 0.94, contrast: 1.2, vignette: 0.3, grain: 0.02, fogScale: 0.8 } as const;

/** What of a style the picture settings read (a StylePreset fits). */
export interface PictureBase {
  exposure: number;
  grade: { saturation: number; contrast: number; vignette: number; grain: number };
  fog: { density: number };
}

export function clampBrightness(v: number): number {
  if (!Number.isFinite(v)) return BRIGHTNESS.def;
  return Math.min(BRIGHTNESS.max, Math.max(BRIGHTNESS.min, v));
}

/** The numbers to apply for `style` with these settings. Gritty at brightness 1 is the style's own numbers. */
export function pictureFor(style: PictureBase, s: PictureSettings): Picture {
  const b = clampBrightness(s.brightness);
  const g = style.grade;
  const exposure = style.exposure * b;
  if (s.colour === "vivid") {
    return { exposure, saturation: VIVID.saturation, contrast: VIVID.contrast, vignette: VIVID.vignette, grain: VIVID.grain, fogDensity: style.fog.density * VIVID.fogScale };
  }
  return { exposure, saturation: g.saturation, contrast: g.contrast, vignette: g.vignette, grain: g.grain, fogDensity: style.fog.density };
}

/** The slider's 80 to 130 as a brightness, and back. */
export const sliderToBrightness = (v: number | string): number => clampBrightness(Number(v) / 100);
export const brightnessToSlider = (b: number): number => Math.round(clampBrightness(b) * 100);

export function parseBrightness(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw.trim() === "") return BRIGHTNESS.def;
  return clampBrightness(Number(raw));
}

export function parseColour(raw: string | null | undefined): Colour {
  return raw === "vivid" ? "vivid" : "gritty";
}

/** The minimum of Storage this needs (localStorage fits). */
export interface PictureStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The stored settings, or the defaults (storage blocked or holding junk). */
export function loadPicture(store: PictureStore | null | undefined): PictureSettings {
  let b: string | null = null, c: string | null = null;
  try {
    b = store?.getItem(PICTURE_KEYS.brightness) ?? null;
    c = store?.getItem(PICTURE_KEYS.colour) ?? null;
  } catch {
    return { ...PICTURE_DEFAULT };
  }
  return { brightness: parseBrightness(b), colour: parseColour(c) };
}

export function savePicture(store: PictureStore | null | undefined, s: PictureSettings): void {
  try {
    store?.setItem(PICTURE_KEYS.brightness, String(clampBrightness(s.brightness)));
    store?.setItem(PICTURE_KEYS.colour, parseColour(s.colour));
  } catch {
    // storage blocked: the settings last for the visit
  }
}
