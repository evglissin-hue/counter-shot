// The film and the photo (track S, step S5).
//
// The film: a title card, then the best clips of the reel in the order they happened, played one after
// another through the replay player. Its picture (the bars, the caption, the title card) is drawn by one 2D
// function, `drawOverlay`, used both on the page and for the recording, so the saved file shows what the
// screen showed. Saving records a 2D composite (the game canvas drawn right after the renderer drew it, plus
// the overlay) and the game's sound with the browser's MediaRecorder, and follows the GAME's clock: a film
// frame is a fixed 1/25 s of game time however long it took to draw, and the recorder only runs for 1/30 s of
// wall time per frame (paused while the next frame is drawn).
//
// Photo mode: a free camera over a paused replay or a waiting match (`PhotoCam`, pure).
//
// Nothing here feeds the match. Page code, not physics: the math is free.

import { replayFileName } from "./matchLog";
import type { ReplayView } from "./replay";
import type { Clip } from "./recorder";

// ---- the plan ------------------------------------------------------------------------------------

export const FILM = {
  /** Clips in a full film. */
  clips: 5,
  /** Seconds of title card. */
  title: 3,
  /** The film as planned with a full reel: between min and max, aimed at target. */
  min: 30,
  target: 40,
  max: 45,
  /** No clip is given more than this many seconds, lead included (a film of fewer clips is just shorter). */
  perClipMax: 9,
  /** Seconds each clip spends under the cover before its take (the replay player's lead: LEAD_TICKS at 60 a second). */
  lead: 20 / 60,
  /** Game seconds one film frame advances while saving: 25 a second, so a frame's slot is two whole Opus frames of sound (the recorder rounds each paused-and-resumed stretch of sound up to 20 ms). */
  frame: 1 / 25,
  /** The title card fades out over this many seconds at its end. */
  fadeOut: 0.5,
} as const;

/** The clips of a film: the best by score (the later one wins a tie), at most `max`, then in the order they happened. */
export function chooseClips<T extends { moment: { score: number; tick: number } }>(reel: readonly T[], max: number = FILM.clips): T[] {
  const ranked = reel.map((c, i) => ({ c, i })).sort((a, b) => b.c.moment.score - a.c.moment.score || b.c.moment.tick - a.c.moment.tick || b.i - a.i);
  return ranked
    .slice(0, max)
    .sort((a, b) => a.c.moment.tick - b.c.moment.tick || a.i - b.i)
    .map((x) => x.c);
}

export interface FilmPlan {
  clips: number;
  title: number;
  /** The director's budget for each clip (seconds of play, lead not counted). */
  budgets: number[];
  /** Title plus every clip's budget and lead: the longest the film can run. */
  total: number;
}

/** Share the film's time out: `scale` shrinks everything (tests). */
export function planFilm(n: number, scale = 1): FilmPlan {
  const count = Math.max(0, Math.min(FILM.clips, Math.floor(n)));
  const per = count ? Math.min(FILM.perClipMax, (FILM.target - FILM.title) / count) : 0;
  // The lead under the cover is the player's own and does not shrink with the scale.
  const budget = Math.max(0.5, per * scale - FILM.lead);
  const budgets = Array.from({ length: count }, () => budget);
  const title = FILM.title * scale;
  return { clips: count, title, budgets, total: title + budgets.reduce((s, b) => s + b + FILM.lead, 0) };
}

/** What the Status says about the film on offer. */
export function filmNote(n: number): string {
  const p = planFilm(n);
  const secs = Math.round(p.total);
  if (!p.clips) return "No film: the reel is empty.";
  return `The film is its ${p.clips === 1 ? "best moment" : `${p.clips} best moments`}, about ${secs} seconds.`;
}

// ---- the title card ------------------------------------------------------------------------------

export interface TitleSide {
  name: string;
  team: number;
  /** Its cloth, for the flag beside its name. */
  cloth: string;
}

export interface TitleCard {
  heading: string;
  /** Where it was fought: "The Toll Tower", "A skirmish". */
  place: string;
  /** The two castles, the player's first. */
  sides: [TitleSide, TitleSide];
  /** "Taken", "Victory", "Defeat", "A draw". */
  result: string;
  /** How it ended and when, a sentence. */
  line: string;
  /** "Tuesday 10 November 2026". */
  day: string;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "Tuesday 10 November 2026" (the viewer's local day). */
export function dayText(d: Date): string {
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function titleCard(o: { place: string; me: TitleSide; foe: TitleSide; winner: number | null; short: string; clock: string; date: Date; siege?: boolean }): TitleCard {
  const result = o.winner === null ? "So far" : o.winner === o.me.team ? (o.siege ? "Taken" : "Victory") : o.winner === o.foe.team ? (o.siege ? "Driven off" : "Defeat") : "A draw";
  return { heading: "Keepfall", place: o.place, sides: [o.me, o.foe], result, line: `${o.short}, ${o.clock} on the clock`, day: dayText(o.date) };
}

// ---- the picture ---------------------------------------------------------------------------------

/** Everything the overlay draws: one state, drawn the same on the page and in the recording. */
export interface OverlayState {
  /** How far the bars have closed (0 open, 1 closed). */
  bars: number;
  /** A sheet of paper over the picture (1 hides it). */
  cover: number;
  caption: { name: string; text: string } | null;
  /** "1/4" or null. */
  speed: string | null;
  card: TitleCard | null;
  /** The title page's opacity (the paper behind it stays). */
  cardAlpha: number;
}

export function emptyOverlay(): OverlayState {
  return { bars: 0, cover: 0, caption: null, speed: null, card: null, cardAlpha: 0 };
}

/** The subset of the 2D context the overlay needs (a test can pass a recorder of calls). */
export type Ctx2D = CanvasRenderingContext2D;

/** The page's own paper, ink and red (march.css), so a saved film is a book of plates like the game's. */
export const PAPER = "#f2e8d0";
const INK = "#1c1610", DIM = "#5e5140", WAX = "#a3202a", RULE = "rgba(28,22,16,0.62)";
const FELL = `"IM Fell English", "Iowan Old Style", Palatino, Georgia, serif`;
const FELL_SC = `"IM Fell English SC", "IM Fell English", "Iowan Old Style", Palatino, Georgia, serif`;
/** How much of the picture's height each band of paper takes. */
const BAND = 0.11;

/** Draw the film's overlay over what is already on `g` (w by h): the title page, the bands and their caption, the cover. */
export function drawOverlay(g: Ctx2D, w: number, h: number, st: OverlayState): void {
  // Type keeps to the narrower side: a phone held upright films too.
  const u = Math.min(h / 720, w / 560);
  g.save();
  g.textBaseline = "alphabetic";
  if (st.cover > 0.001) {
    g.globalAlpha = Math.min(1, st.cover);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
  }
  const band = h * BAND * Math.max(0, Math.min(1, st.bars));
  if (band > 0.5) {
    g.fillStyle = PAPER;
    g.fillRect(0, 0, w, band);
    g.fillRect(0, h - band, w, band);
    g.fillStyle = RULE;
    const hair = Math.max(1, u);
    g.fillRect(0, band, w, hair);
    g.fillRect(0, h - band - hair, w, hair);
  }
  if (st.caption && st.bars > 0.05) {
    // The caption is printed in the lower band, its name in red.
    const x = Math.max(24 * u, w * 0.05), y = h - (h * BAND) / 2 + 8 * u;
    g.globalAlpha = Math.min(1, st.bars);
    g.textAlign = "left";
    g.font = `400 ${27 * u}px ${FELL_SC}`;
    g.fillStyle = WAX;
    g.fillText(st.caption.name, x, y);
    const at = x + g.measureText(st.caption.name).width + 20 * u;
    g.font = `italic 400 ${19 * u}px ${FELL}`;
    g.fillStyle = INK;
    if (st.caption.text !== st.caption.name) g.fillText(fit(g, st.caption.text, w * 0.95 - at), at, y - 1 * u);
  }
  g.restore();
  if (st.card && st.cardAlpha > 0.001) drawCard(g, w, h, st.card, st.cardAlpha);
}

/** As much of a line as there is room for. */
function fit(g: Ctx2D, text: string, room: number): string {
  if (g.measureText(text).width <= room) return text;
  let t = text;
  while (t.length > 4 && g.measureText(`${t}...`).width > room) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

/** The title page: the day, the game's name, where it was fought, by whom, and how it ended. */
function drawCard(g: Ctx2D, w: number, h: number, c: TitleCard, alpha: number) {
  const u = Math.min(h / 720, w / 760), cx = w / 2;
  g.save();
  g.fillStyle = PAPER;
  g.fillRect(0, 0, w, h);
  g.globalAlpha = alpha;
  g.textBaseline = "alphabetic";
  // A frame of two rules, as every page of it has.
  g.strokeStyle = RULE;
  for (const [inset, wide] of [[22, 1.6], [28, 1]] as const) {
    g.lineWidth = Math.max(1, wide * u);
    g.strokeRect(inset * u, inset * u, w - 2 * inset * u, h - 2 * inset * u);
  }
  g.translate(0, (h - 720 * u) / 2);
  const line = (text: string, y: number, font: string, colour: string) => {
    g.textAlign = "center";
    g.font = font;
    g.fillStyle = colour;
    g.fillText(fit(g, text, w - 90 * u), cx, y * u);
  };
  line(c.day, 118, `italic 400 ${23 * u}px ${FELL}`, DIM);
  line(c.heading, 258, `400 ${138 * u}px ${FELL_SC}`, INK);
  // A rule with a lozenge in it.
  g.fillStyle = INK;
  const ry = 306 * u;
  g.fillRect(cx - 150 * u, ry, 132 * u, Math.max(1, 1.4 * u));
  g.fillRect(cx + 18 * u, ry, 132 * u, Math.max(1, 1.4 * u));
  g.fillStyle = WAX;
  g.beginPath();
  g.moveTo(cx, ry - 7 * u);
  g.lineTo(cx + 7 * u, ry + 1 * u);
  g.lineTo(cx, ry + 9 * u);
  g.lineTo(cx - 7 * u, ry + 1 * u);
  g.closePath();
  g.fill();
  line(c.place, 378, `400 ${50 * u}px ${FELL_SC}`, INK);
  // The two sides on one line, each behind its flag.
  const nameFont = `400 ${27 * u}px ${FELL}`, midFont = `italic 400 ${23 * u}px ${FELL}`;
  const flag = 34 * u, gap = 11 * u, mid = "against";
  g.font = nameFont;
  const aW = g.measureText(c.sides[0].name).width, bW = g.measureText(c.sides[1].name).width;
  g.font = midFont;
  const mW = g.measureText(mid).width + 44 * u;
  let x = cx - (flag * 2 + gap * 2 + aW + bW + mW) / 2;
  const y = 440 * u;
  g.textAlign = "left";
  const side = (s: TitleSide, wide: number) => {
    const t = y - 20 * u, d = 20 * u;
    g.fillStyle = s.cloth;
    g.beginPath();
    g.moveTo(x, t);
    g.lineTo(x + flag, t);
    g.lineTo(x + flag * 0.74, t + d / 2);
    g.lineTo(x + flag, t + d);
    g.lineTo(x, t + d);
    g.closePath();
    g.fill();
    g.lineWidth = Math.max(1, u);
    g.strokeStyle = "rgba(28,22,16,0.45)";
    g.stroke();
    x += flag + gap;
    g.font = nameFont;
    g.fillStyle = INK;
    g.fillText(s.name, x, y);
    x += wide;
  };
  side(c.sides[0], aW);
  g.font = midFont;
  g.fillStyle = DIM;
  g.fillText(mid, x + 22 * u, y);
  x += mW;
  side(c.sides[1], bW);
  line(c.result, 556, `400 ${64 * u}px ${FELL_SC}`, WAX);
  line(c.line, 604, `italic 400 ${23 * u}px ${FELL}`, DIM);
  g.restore();
}

// ---- the film's state ----------------------------------------------------------------------------

/** What the film asks of the page. */
export interface FilmHost {
  /** Begin one clip through the replay player; call `onEnd` when it has ended or been skipped (the live view is already back then). */
  playClip(clip: Clip, budget: number, onEnd: () => void): void;
  /** Stop the playing clip at once for good (the live view goes back, `onEnd` is not called). */
  cancelClip(): void;
  /** One page frame of the playing clip: the player draws (and calls `Film.afterRender` through the renderer hook); sound goes on. */
  updateClip(dt: number): void;
  /** The HUD steps aside for the film (true) and comes back (false). */
  show(on: boolean): void;
  /** Draw the overlay where it is shown (the page, and the recording): `world` is false for the title card (black behind it). */
  paint(st: OverlayState, world: boolean): void;
  /** The film has finished (`completed`) or was ended early. */
  done(completed: boolean): void;
}

export type FilmPhase = "idle" | "title" | "clip";

export interface FilmOptions {
  /** Shrinks every time in the plan (tests). */
  scale?: number;
  saving?: boolean;
}

export class Film {
  phase: FilmPhase = "idle";
  readonly overlay: OverlayState = emptyOverlay();
  private clips: Clip[] = [];
  private plan: FilmPlan = planFilm(0);
  private card: TitleCard | null = null;
  private at = 0;
  private t = 0;
  private time = 0;
  private count = 0;
  /** The moment ticks of the clips as they were played, in order. */
  readonly played: number[] = [];
  saving = false;

  constructor(private host: FilmHost) {}

  get active(): boolean {
    return this.phase !== "idle";
  }

  /** Game seconds the film has run, and film frames drawn. */
  get elapsed(): number {
    return this.time;
  }
  get frames(): number {
    return this.count;
  }
  get planned(): FilmPlan {
    return this.plan;
  }
  get index(): number {
    return this.at;
  }

  /** Begin: the title card, then the clips. `reel` is the whole reel; the film chooses. Returns the plan, or null when there is nothing to show. */
  start(reel: readonly Clip[], card: TitleCard, opts: FilmOptions = {}): FilmPlan | null {
    if (this.active) return null;
    this.clips = chooseClips(reel);
    if (!this.clips.length) return null;
    this.plan = planFilm(this.clips.length, opts.scale ?? 1);
    this.saving = !!opts.saving;
    this.card = card;
    this.at = 0;
    this.t = 0;
    this.time = 0;
    this.count = 0;
    this.played.length = 0;
    this.phase = "title";
    Object.assign(this.overlay, emptyOverlay());
    this.host.show(true);
    this.setCard(0);
    return this.plan;
  }

  /** A page frame of `dt` seconds (the film's own clock while saving: always FILM.frame). */
  update(dt: number): void {
    if (this.phase === "idle") return;
    this.time += dt;
    this.count++;
    if (this.phase === "title") {
      this.t += dt;
      this.setCard(this.t);
      this.host.paint(this.overlay, false);
      if (this.t >= this.plan.title) this.next();
      return;
    }
    this.host.updateClip(dt);
  }

  /** Called right after the renderer drew a frame of a clip: paint the picture. */
  afterRender(): void {
    if (this.phase === "clip") this.host.paint(this.overlay, true);
  }

  /** End the whole film now (Esc, Skip): the live view comes back. */
  cancel(): void {
    if (this.phase === "idle") return;
    const was = this.phase;
    this.phase = "idle";
    if (was === "clip") this.host.cancelClip();
    this.finish(false);
  }

  private setCard(t: number) {
    const o = this.overlay;
    o.card = this.card;
    const fade = Math.min(1, Math.max(0, (this.plan.title - t) / Math.max(0.01, FILM.fadeOut * (this.plan.title / FILM.title))));
    const fadeIn = Math.min(1, t / 0.4);
    o.cardAlpha = Math.min(fade, fadeIn);
    o.cover = 0;
    o.bars = 0;
    o.caption = null;
    o.speed = null;
  }

  /** The title is over or a clip ended: the next clip, or the end. */
  private next() {
    const i = this.at;
    if (i >= this.clips.length) {
      this.phase = "idle";
      this.finish(true);
      return;
    }
    this.at = i + 1;
    this.phase = "clip";
    const o = this.overlay;
    o.card = null;
    o.cardAlpha = 0;
    o.cover = 1;
    const clip = this.clips[i];
    this.played.push(clip.moment.tick);
    this.host.playClip(clip, this.plan.budgets[i], () => this.clipEnded(clip));
  }

  private clipEnded(clip: Clip) {
    if (this.phase !== "clip" || this.clips[this.at - 1] !== clip) return;
    this.next();
  }

  private finish(completed: boolean) {
    Object.assign(this.overlay, emptyOverlay());
    this.host.show(false);
    this.host.done(completed);
  }
}

/**
 * The replay player's view while a film plays: bars, cover, caption and speed go into the film's overlay (drawn by `drawOverlay`,
 * on the page and in the recording) and not into the page's own bars; `show` always goes to the page's screen. With no film
 * playing everything passes through, so plain replays look as they did.
 */
export function filmView(film: Film, dom: ReplayView): ReplayView {
  const live = () => film.active;
  return {
    show: (on) => {
      // A film's own HUD cover is kept up by the film between clips (show(false) then show(true) in one call).
      dom.show(on);
    },
    bars: (a) => {
      if (live()) film.overlay.bars = a;
      else dom.bars(a);
    },
    cover: (a) => {
      if (live()) film.overlay.cover = a;
      else dom.cover(a);
    },
    caption: (n, t) => {
      if (live()) film.overlay.caption = { name: n, text: t };
      else dom.caption(n, t);
    },
    speed: (l) => {
      if (live()) film.overlay.speed = l;
      else dom.speed(l);
    },
  };
}

// ---- the recording -------------------------------------------------------------------------------

/** The type to record in: webm where the browser offers it, else mp4 (Safari); null when neither. */
export function pickFilmType(supported: (type: string) => boolean): { mime: string; ext: "webm" | "mp4" } | null {
  const tries: Array<[string, "webm" | "mp4"]> = [
    ["video/webm;codecs=vp9,opus", "webm"],
    ["video/webm;codecs=vp8,opus", "webm"],
    ["video/webm", "webm"],
    ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "mp4"],
    ["video/mp4", "mp4"],
  ];
  for (const [mime, ext] of tries) if (supported(mime)) return { mime, ext };
  return null;
}

/** `keepfall-film-2026-11-10-1432.webm`, named as the replay file is. */
export function filmFileName(ext: string, d = new Date()): string {
  return replayFileName(d).replace("-replay-", "-film-").replace(/\.json$/, `.${ext}`);
}

/** `keepfall-photo-2026-11-10-1432.png`. */
export function photoFileName(d = new Date()): string {
  return replayFileName(d).replace("-replay-", "-photo-").replace(/\.json$/, ".png");
}

export interface FilmAudio {
  stream: MediaStream;
  ctx: AudioContext;
}

/**
 * Records a composite canvas and the game's sound, frame by frame on the game's clock.
 *
 * `frame()` is called once per film frame, right after the composite was drawn: it runs the recorder for exactly one film
 * frame of wall time (1/25 s) around `requestFrame()`, then pauses the recorder and suspends the audio, so however long the
 * next frame takes to draw, the file gets only the one slot per frame. The slot lengths are balanced against a running total
 * so timer jitter does not add up.
 */
export class FilmRecorder {
  private rec: MediaRecorder;
  private track: CanvasCaptureMediaStreamTrack;
  private chunks: Blob[] = [];
  private running = 0;
  private framesDone = 0;
  private stopped: Promise<Blob>;
  private audioOn = false;
  readonly type: { mime: string; ext: "webm" | "mp4" };
  /** Wall time spent drawing between slots, for the report (ms). */
  drawMs = 0;
  /** Pauses made (one per frame), and fields the tools read (a sound trim and a lateness count are kept at 0: see the Status). */
  pauses = 0;
  lateMs = 0;
  audioTrimMs = 0;
  private lastSlotEnd = 0;

  constructor(
    composite: HTMLCanvasElement,
    private audio: FilmAudio | null,
    private slotMs = FILM.frame * 1000,
  ) {
    const type = pickFilmType((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error("This browser cannot record a film");
    this.type = type;
    const stream = composite.captureStream(0);
    this.track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
    if (audio) for (const t of audio.stream.getAudioTracks()) stream.addTrack(t);
    this.rec = new MediaRecorder(stream, { mimeType: type.mime, videoBitsPerSecond: 8_000_000 });
    this.rec.ondataavailable = (e) => {
      if (e.data && e.data.size) this.chunks.push(e.data);
    };
    this.stopped = new Promise((resolve, reject) => {
      this.rec.onstop = () => resolve(new Blob(this.chunks, { type: type.mime.split(";")[0] }));
      this.rec.onerror = () => reject(new Error("The recorder failed"));
    });
    this.rec.start();
    this.rec.pause();
    if (audio) void audio.ctx.suspend();
    this.lastSlotEnd = performance.now();
  }

  /** Film frames recorded so far. */
  get frames(): number {
    return this.framesDone;
  }

  /** Record this frame (the composite is drawn) for one slot of wall time; resolves when the slot is over and the recorder paused again. */
  frame(): Promise<void> {
    this.pending = this.slot();
    return this.pending;
  }

  private pending: Promise<void> = Promise.resolve();

  /** The audio context's own clock (it stands still while suspended) when the first slot began. */
  private audioT0 = -1;

  private async slot(): Promise<void> {
    const audio = this.audio;
    if (audio && this.audioT0 < 0) {
      // The audio clock only counts while the context runs: find where it stands once it has been stopped.
      await audio.ctx.suspend().catch(() => {});
      this.audioT0 = audio.ctx.currentTime;
    }
    const start = performance.now();
    this.drawMs += start - this.lastSlotEnd;
    if (this.rec.state === "paused") this.rec.resume();
    if (audio && !this.audioOn) {
      this.audioOn = true;
      await audio.ctx.resume().catch(() => {});
    }
    this.track.requestFrame();
    this.framesDone++;
    // Run until the running total of wall time, and the audio clock, each reach this frame's share of the film's clock.
    // (Resuming and suspending the audio take a moment each, so its clock, not the timer, says when its slot is full.)
    const wall = this.framesDone * this.slotMs - this.running;
    // The recorder rounds each stretch of sound up to whole 20 ms Opus frames: aim a little under the slot so it never spills into one more.
    const audioTarget = (audio ? audio.ctx.currentTime : 0) + this.slotMs / 1000 - 0.008;
    for (;;) {
      const waited = performance.now() - start;
      if (waited >= wall && (!audio || audio.ctx.currentTime >= audioTarget)) break;
      await new Promise((r) => setTimeout(r, 2));
    }
    this.running += performance.now() - start;
    if (this.rec.state === "recording") this.rec.pause();
    this.pauses++;
    if (audio && this.audioOn) {
      this.audioOn = false;
      await audio.ctx.suspend().catch(() => {});
    }
    this.lastSlotEnd = performance.now();
  }

  /** Stop and give the file. */
  async finish(): Promise<Blob> {
    await this.pending;
    // Let the last frame reach the encoder before the stop.
    if (this.rec.state === "paused") this.rec.resume();
    await new Promise((r) => setTimeout(r, 120));
    if (this.rec.state !== "inactive") this.rec.stop();
    const blob = await this.stopped;
    this.release();
    return blob;
  }

  /** Throw the recording away. */
  abort() {
    try {
      if (this.rec.state !== "inactive") this.rec.stop();
    } catch {}
    this.release();
  }

  /** Stop the video track, and let the game's sound run again (its audio track is the game's own, kept for the next film). */
  private release() {
    this.track.stop();
    if (this.audio) void this.audio.ctx.resume();
  }
}

// ---- photo mode ----------------------------------------------------------------------------------

export const PHOTO = {
  /** Metres a second; shift multiplies. */
  speed: 14,
  fast: 4,
  /** Radians per pixel of mouse movement. */
  sens: 0.0022,
  fov: { min: 12, max: 90, step: 1.08 },
  /** Clip ticks a step moves (a tenth of a second). */
  stepTicks: 6,
  /** Two fingers: metres a pixel, and metres for a spread of e. */
  finger: 0.05,
  stride: 34,
  /** Where it may go: metres over the ground, over the valley floor, and from the middle of the valley (z). */
  low: 0.6,
  high: 130,
  middle: -75,
  reach: 210,
} as const;

/** How a picture is drawn: the painting, the plate, or the plate with the painting's colours washed over it (setInk's three numbers). */
export const PHOTO_LOOKS = {
  paint: { amount: 0, wash: 0, rule: 1 },
  ink: { amount: 1, wash: 0, rule: 1 },
  wash: { amount: 1, wash: 0.92, rule: 0.55 },
} as const;
export type PhotoLook = keyof typeof PHOTO_LOOKS;

/** Which of them the picture has now. */
export function lookOf(k: { amount: number; wash: number }): PhotoLook {
  return k.amount < 0.5 ? "paint" : k.wash > 0.4 ? "wash" : "ink";
}

/** The sheet a picture of w by h is printed on: its size, the margin round the picture, and the unit its type is set in. */
export function plateSize(w: number, h: number): { w: number; h: number; margin: number; foot: number; u: number } {
  // Type goes by the shorter side, so a phone's upright picture has a name that fits under it.
  const u = Math.min(h / 720, w / 760), margin = Math.round(44 * u), foot = Math.round(122 * u);
  return { w: w + margin * 2, h: h + margin + foot, margin, foot, u };
}

/** A picture as a plate from the game's own book: on its paper, inside its rules, with the place and the day under it. */
export function drawPlate(g: Ctx2D, picture: CanvasImageSource, w: number, h: number, o: { name: string; line: string }): void {
  const p = plateSize(w, h), { u, margin: m } = p;
  g.save();
  g.fillStyle = PAPER;
  g.fillRect(0, 0, p.w, p.h);
  g.drawImage(picture, m, m, w, h);
  g.strokeStyle = RULE;
  for (const [out, wide] of [[1, 1], [7, 1.6]] as const) {
    g.lineWidth = Math.max(1, wide * u);
    g.strokeRect(m - out * u, m - out * u, w + 2 * out * u, h + 2 * out * u);
  }
  g.textBaseline = "alphabetic";
  g.textAlign = "center";
  g.font = `400 ${44 * u}px ${FELL_SC}`;
  g.fillStyle = INK;
  g.fillText(fit(g, o.name, w), p.w / 2, m + h + 58 * u);
  g.font = `italic 400 ${23 * u}px ${FELL}`;
  g.fillStyle = DIM;
  g.fillText(fit(g, o.line, w), p.w / 2, m + h + 92 * u);
  g.restore();
}

export interface PhotoKeys {
  /** -1, 0, 1 each: left/right, back/forward, down/up. */
  x: number;
  z: number;
  y: number;
  fast: boolean;
}

/** The photo mode's free camera: a position, yaw and pitch (yaw 0 looks along +z), a field of view in degrees. */
export class PhotoCam {
  x = 0;
  y = 10;
  z = 0;
  yaw = 0;
  pitch = 0;
  fov = 50;

  /** Start from where a camera stands and looks (a unit forward vector). */
  static from(p: { x: number; y: number; z: number; fx: number; fy: number; fz: number }, fov: number): PhotoCam {
    const c = new PhotoCam();
    c.x = p.x;
    c.y = p.y;
    c.z = p.z;
    c.yaw = Math.atan2(p.fx, p.fz);
    c.pitch = Math.asin(Math.max(-1, Math.min(1, p.fy)));
    c.fov = Math.max(PHOTO.fov.min, Math.min(PHOTO.fov.max, fov));
    return c;
  }

  look(dx: number, dy: number, sens: number = PHOTO.sens) {
    this.yaw -= dx * sens;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy * sens));
  }

  /** A drag of so many pixels in a window this high: the world goes with the pointer, as if it had been taken hold of. */
  drag(dx: number, dy: number, height: number) {
    this.look(-dx, -dy, (this.fov * Math.PI) / 180 / Math.max(1, height));
  }

  /** Two fingers: across and up by a drag (px), and forward by how far they spread (1: not at all). */
  walk(panX: number, panY: number, pinch: number) {
    const s = PHOTO.finger, c = Math.cos(this.pitch), d = Math.log(Math.max(0.2, Math.min(5, pinch))) * PHOTO.stride;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.x += fz * panX * s + fx * c * d;
    this.z += -fx * panX * s + fz * c * d;
    this.y += panY * s + Math.sin(this.pitch) * d;
  }

  /** Keep it over the ground and inside the valley. */
  keepIn(groundAt: (x: number, z: number) => number) {
    const r = Math.hypot(this.x, this.z - PHOTO.middle);
    if (r > PHOTO.reach) {
      this.x *= PHOTO.reach / r;
      this.z = PHOTO.middle + ((this.z - PHOTO.middle) * PHOTO.reach) / r;
    }
    this.y = Math.max(groundAt(this.x, this.z) + PHOTO.low, Math.min(PHOTO.high, this.y));
  }

  move(dt: number, k: PhotoKeys) {
    const s = PHOTO.speed * (k.fast ? PHOTO.fast : 1) * dt;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    // Right of forward (yaw 0 faces +z, so right is -x).
    const rx = -fz, rz = fx;
    this.x += (fx * k.z + rx * k.x) * s;
    this.z += (fz * k.z + rz * k.x) * s;
    this.y += k.y * s;
  }

  /** Wheel steps (positive: towards the user) narrow or widen the view. */
  zoom(wheel: number) {
    if (!wheel) return;
    const f = wheel > 0 ? PHOTO.fov.step : 1 / PHOTO.fov.step;
    this.fov = Math.max(PHOTO.fov.min, Math.min(PHOTO.fov.max, this.fov * f ** Math.abs(wheel)));
  }

  pose(): { mode: "free"; x: number; y: number; z: number; tx: number; ty: number; tz: number; fov: number; snap: true } {
    const c = Math.cos(this.pitch);
    return {
      mode: "free",
      x: this.x,
      y: this.y,
      z: this.z,
      tx: this.x + Math.sin(this.yaw) * c,
      ty: this.y + Math.sin(this.pitch),
      tz: this.z + Math.cos(this.yaw) * c,
      fov: this.fov,
      snap: true,
    };
  }
}

/** Where a step through a clip lands: ticks from `at` by `n` steps, kept inside the take. */
export function stepTick(at: number, n: number, start: number, end: number): number {
  return Math.max(start, Math.min(end, at + n * PHOTO.stepTicks));
}
