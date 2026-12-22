// The picture settings: brightness, and full or muted colour, over whatever light the battle is fought in.
// Pure: reading and writing them in storage. Page code, not physics: nothing here feeds the match.

import type { Picture } from "../render/api";

export type Colour = "full" | "muted";
export const COLOURS: readonly Colour[] = ["full", "muted"];

export interface PictureSettings {
  /** Multiplies the tone mapping exposure: 0.8 to 1.3, 1 is the light as drawn. */
  brightness: number;
  colour: Colour;
}

export const BRIGHTNESS = { min: 0.8, max: 1.3, def: 1 } as const;
export const PICTURE_DEFAULT: PictureSettings = { brightness: BRIGHTNESS.def, colour: "full" };
export const PICTURE_KEYS = { brightness: "keepfall.brightness", colour: "keepfall.colour2" } as const;

export function clampBrightness(v: number): number {
  if (!Number.isFinite(v)) return BRIGHTNESS.def;
  return Math.min(BRIGHTNESS.max, Math.max(BRIGHTNESS.min, v));
}

/** What the renderer takes. */
export function pictureFor(s: PictureSettings): Picture {
  return { brightness: clampBrightness(s.brightness), muted: s.colour === "muted" };
}

/** The slider's 80 to 130 as a brightness, and back. */
export const sliderToBrightness = (v: number | string): number => clampBrightness(Number(v) / 100);
export const brightnessToSlider = (b: number): number => Math.round(clampBrightness(b) * 100);

export function parseBrightness(raw: string | null | undefined): number {
  if (raw === null || raw === undefined || raw.trim() === "") return BRIGHTNESS.def;
  return clampBrightness(Number(raw));
}

export function parseColour(raw: string | null | undefined): Colour {
  return raw === "muted" ? "muted" : "full";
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
