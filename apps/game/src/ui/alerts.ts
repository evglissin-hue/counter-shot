// Notes by tone, the trail of notes just replaced, and the under fire cue (the quality pass). Display only: nothing
// here reads the match or sends an input. The clock is injected so every rule can be tested without a page.

export type NoteTone = "bad" | "good" | "info";

const BAD_WORDS = [" is down", " are down", " down:", "wrecked", "fell", "fallen", "under attack", "knocked out", "groans", "silent", "is empty", "lost", "breach", "storm", "burn", "blew", "blown", "cut"];
const GOOD_OWN = [" is back", "repaired", "rehung", "saved", "built", "ready", "stands again"];
const GOOD_FOE = [" is down", "fell", "fallen", "wrecked", "knocked out", "blew", "silenced", "breach"];

const has = (text: string, words: string[]): boolean => words.some((w) => text.includes(w));

/** Does the line speak of your own side (your castle, your household, a gun without powder)? */
export function isOwnNote(text: string): boolean {
  return text.startsWith("Your ") || text.startsWith("Our ") || text.startsWith("No ") || /, is down/.test(text) || / of your household /.test(text);
}

/** The tone of a note from its words: what a player would expect, bad news red, good news green, the rest plain. */
export function noteTone(text: string): NoteTone {
  if (isOwnNote(text) && has(text, BAD_WORDS)) return "bad";
  if ((text.startsWith("Your ") || text.startsWith("Our ")) && has(text, GOOD_OWN)) return "good";
  if ((text.startsWith("The enemy ") || text.startsWith("Their ")) && has(text, GOOD_FOE)) return "good";
  return "info";
}

/** A line shown for a while: a note that is current or one that was replaced and now trails. */
export interface NoteLine {
  text: string;
  tone: NoteTone;
  /** Clock time (ms) at which it goes. */
  until: number;
}

export const TRAIL_MAX = 2;
export const TRAIL_MIN_MS = 2500;
export const TRAIL_MAX_MS = 6000;
/** The fade a trail line takes at the end of its life (ms). */
export const TRAIL_FADE_MS = 300;

/**
 * The note and the lines it replaced. A note replaced before its time ran out moves to the trail for the time it had
 * left (at least 2.5 s, at most 6 s); at most two trail lines, newest first; the same text is never shown twice in a
 * row (a repeat only restarts the timer).
 */
export class NoteTrail {
  private cur: NoteLine | null = null;
  private lines: NoteLine[] = [];

  constructor(private clock: () => number) {}

  /** Show a note. Returns true when the current note changed text (false: its timer was only restarted). */
  show(text: string, ms: number, tone: NoteTone): boolean {
    const now = this.clock();
    const c = this.cur;
    if (c && c.text === text) {
      c.until = now + ms;
      c.tone = tone;
      return false;
    }
    if (c && c.until > now) this.lines.unshift({ text: c.text, tone: c.tone, until: now + Math.min(TRAIL_MAX_MS, Math.max(TRAIL_MIN_MS, c.until - now)) });
    this.cur = { text, tone, until: now + ms };
    // Never the same text twice: the new note takes any trail line of its own words, and a trail holds each text once.
    const seen = new Set<string>([text]);
    this.lines = this.lines.filter((l) => l.until > now && !seen.has(l.text) && !!seen.add(l.text)).slice(0, TRAIL_MAX);
    return true;
  }

  /** The trail lines alive now, newest first. */
  trail(): NoteLine[] {
    const now = this.clock();
    this.lines = this.lines.filter((l) => l.until > now);
    return this.lines.slice();
  }

  /** The note itself while its time has not run out. */
  current(): NoteLine | null {
    return this.cur && this.cur.until > this.clock() ? this.cur : null;
  }

  /** When the nearest trail line goes (ms on the clock), or -1 when there is none. */
  nextExpiry(): number {
    let t = -1;
    for (const l of this.lines) if (t < 0 || l.until < t) t = l.until;
    return t;
  }

  clear() {
    this.cur = null;
    this.lines = [];
  }
}

/** Draw the trail into its element: one div per line, tone as a class, fading in its last 300 ms. */
export function drawTrail(el: HTMLElement, lines: NoteLine[], now: number) {
  el.textContent = "";
  for (const l of lines) {
    const d = document.createElement("div");
    d.className = `trail-line tone-${l.tone}`;
    d.textContent = l.text;
    const left = Math.max(0, l.until - now);
    d.style.animation = `trail-out ${TRAIL_FADE_MS}ms linear ${Math.max(0, left - TRAIL_FADE_MS)}ms forwards`;
    el.appendChild(d);
  }
}

/** Rate and strength of the under fire pulse. */
export const UNDERFIRE_GAP_MS = 2500;
export const UNDERFIRE_MS = 700;
export const UNDERFIRE_STRONG_MS = 1100;

/** When the red edge may pulse: once every 2.5 s; a floor of your keep lost always may, unless one just did. */
export class UnderFire {
  private last = -1e9;
  private lastStrong = -1e9;

  constructor(private clock: () => number) {}

  /** Ask for a pulse: true (and counted) when it may play now. */
  take(strong = false): boolean {
    const now = this.clock();
    if (strong ? now - this.lastStrong < UNDERFIRE_STRONG_MS : now - this.last < UNDERFIRE_GAP_MS) return false;
    this.last = now;
    if (strong) this.lastStrong = now;
    return true;
  }
}

/** Play the pulse on the layer (restarting the animation); a no-op for reduced motion. */
export function pulseUnderFire(el: HTMLElement, strong: boolean) {
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  el.classList.remove("pulse", "strong");
  void el.offsetWidth; // restart
  el.classList.add("pulse");
  if (strong) el.classList.add("strong");
}

/** Does this note, at its tone, say your own castle is under fire? */
export function isUnderFireNote(text: string, tone: NoteTone): boolean {
  return tone === "bad" && (text.startsWith("Your ") || text.startsWith("Our "));
}
