// The match's opening card (quality pass): on three short lines, the match, which castle you hold and the goal.
// It shows in the upper middle as a match starts, never takes the mouse, and goes after 4.5 s (a 0.6 s fade) or at
// once when the player fires, opens a menu or the build menu, or the match ends.
// Page code, not physics: nothing here feeds the match.

/** The two teams' colours, as the keep meters draw them: team 0 lime, team 1 oxblood. */
export const TEAM_COLOURS = ["#c8d43a", "#d8424a"] as const;
export const TEAM_NAMES = ["green", "oxblood"] as const;

/** Seconds the card stays, and its fade. */
export const INTRO = { hold: 4.5, fade: 0.6 } as const;

export type IntroMode = "versus" | "online" | "guided" | "practice" | "watch" | "siege" | "show";

export interface IntroInput {
  mode: IntroMode | null;
  /** The AI's name (Versus AI): "Knight". */
  level?: string;
  /** The friend's name (a match against a friend). */
  friend?: string;
  /** The castle this page plays (ME). */
  team: 0 | 1;
}

export interface IntroLines {
  title: string;
  side: string;
  goal: string;
  /** The square's colour: the team you hold. */
  colour: string;
}

export const INTRO_GOAL = "Bring down the enemy keep, or hold its courtyard for 20\u00a0s";

/** The card's lines, or null where no card shows (the Practice range, a replay, no mode). */
export function introLines(i: IntroInput): IntroLines | null {
  let title: string;
  if (i.mode === "versus") title = i.level ? `Versus AI: the ${i.level}` : "Versus AI";
  else if (i.mode === "online") title = i.friend ? `Against ${i.friend}` : "Against a friend";
  else if (i.mode === "guided") title = "Guided match";
  else return null;
  return { title, side: `You hold the ${TEAM_NAMES[i.team]} castle`, goal: INTRO_GOAL, colour: TEAM_COLOURS[i.team] };
}

export type IntroPhase = "wait" | "show" | "fade" | "gone";

/** A box on screen (CSS px). */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the card is, `t` seconds after the match came up (negative: not yet), or gone once dismissed. */
export function introPhase(t: number, dismissed: boolean): IntroPhase {
  if (dismissed) return "gone";
  if (t < 0) return "wait";
  if (t < INTRO.hold) return "show";
  if (t < INTRO.hold + INTRO.fade) return "fade";
  return "gone";
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;"));
}

/** What the page tells the card each frame. */
export interface IntroFrame {
  /** The match is up (loaded, drawing). */
  ready: boolean;
  /** Fired, a menu or the build menu open, the match over: the card goes at once and does not come back. */
  dismiss: boolean;
}

/** The card on the page (`#intro`): only a class and `hidden` change per frame. */
export class Intro {
  private lines: IntroLines | null = null;
  private t0 = -1;
  private dismissed = true;
  private phase: IntroPhase = "gone";

  constructor(private readonly el: HTMLElement) {}

  /** A match starts: the card for it (null: none). It shows from the first frame the match is up. */
  start(lines: IntroLines | null) {
    this.lines = lines;
    this.t0 = -1;
    this.dismissed = !lines;
    this.set("gone");
    if (!lines) {
      this.el.innerHTML = "";
      return;
    }
    this.el.innerHTML =
      `<div class="intro-title">${esc(lines.title)}</div>` +
      `<div class="intro-rule"></div>` +
      `<div class="intro-side"><i class="intro-team" style="background:${lines.colour}"></i>${esc(lines.side)}</div>` +
      `<div class="intro-goal">${esc(lines.goal)}</div>`;
  }

  frame(nowMs: number, f: IntroFrame) {
    if (this.dismissed || !this.lines) return;
    if (f.ready && this.t0 < 0) this.t0 = nowMs;
    if (f.dismiss && this.t0 >= 0) this.dismissed = true;
    this.set(introPhase(this.t0 < 0 ? -1 : (nowMs - this.t0) / 1000, this.dismissed));
  }

  /** Gone at once (the match left). */
  clear() {
    this.dismissed = true;
    this.set("gone");
  }

  /** The card's box on screen while it shows (measured once as it comes up), else null: the keep labels keep off it. */
  box(): ScreenBox | null {
    if (this.phase !== "show" && this.phase !== "fade") return null;
    if (!this.measured) {
      const r = this.el.getBoundingClientRect();
      this.measured = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
    return this.measured;
  }

  private measured: ScreenBox | null = null;

  private set(p: IntroPhase) {
    if (p === this.phase) return;
    this.phase = p;
    const on = p === "show" || p === "fade";
    this.el.hidden = !on;
    this.el.classList.toggle("fading", p === "fade");
    if (!on) this.measured = null;
  }
}
