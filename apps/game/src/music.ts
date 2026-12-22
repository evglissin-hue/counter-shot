// The quality pass: music. Four recorded tracks (see assets/music/README.md) under the game's own sound: a title
// theme on the menu, a low bed under a match, a short piece when a match is won or lost, then the title theme
// again, softly, on the end screen. Nothing plays in a replay file or while a film records. The page tells the
// player what it shows (`musicFor`); the player fetches a track the first time it is wanted and loops it with a
// crossfade (the tracks are not cut to loop on the sample). It plays into a bus the game's Sound hands out, so
// the master volume, mute and pause cover it; a page that cannot fetch or decode a track simply has no music.

export type MusicState = "off" | "title" | "siege" | "victory" | "defeat" | "after";
export type TrackName = "title" | "siege" | "victory" | "defeat";

/** What the page shows, as far as the music cares. */
export interface MusicView {
  /** The mode on screen (null before the first match of a visit). */
  mode: "versus" | "online" | "guided" | "watch" | "practice" | "siege" | "show" | null;
  /** How the match on screen ended for this player, or null while it runs (or on the practice range). */
  result: "won" | "lost" | "draw" | null;
  /** A film is being recorded. */
  film: boolean;
  /** The walls are still going up (the loading screen). */
  loading: boolean;
}

/** Which music the page wants: pure, so it can be tested. */
export function musicFor(v: MusicView): MusicState {
  if (v.film || v.mode === "watch") return "off";
  if (v.mode === null || v.loading) return "title";
  if (v.result === "won") return "victory";
  if (v.result === "lost") return "defeat";
  if (v.result === "draw") return "after";
  return "siege";
}

/** A state's track and how loud it sits (1 = the track as recorded). */
export function trackFor(s: MusicState): { track: TrackName; level: number } | null {
  switch (s) {
    case "title":
      return { track: "title", level: 1 };
    case "after":
      return { track: "title", level: 0.5 };
    case "siege":
      return { track: "siege", level: 0.6 };
    case "victory":
      return { track: "victory", level: 1 };
    case "defeat":
      return { track: "defeat", level: 1 };
    default:
      return null;
  }
}

/** The slider's 0 to 1 as a gain: a gentler curve than a square, so the middle of the slider is still heard. */
export function musicGain(volume: number): number {
  const v = Math.max(0, Math.min(1, volume));
  return v * Math.sqrt(v);
}

/** Seconds two passes of a looping track overlap. */
export const LOOP_FADE: Record<TrackName, number> = { title: 3, siege: 4, victory: 0, defeat: 0 };
/** Seconds of quiet after a won or lost piece before the title theme comes back. */
export const AFTER_GAP = 1.5;

/** When the next pass of a looping track starts, given when this one did. */
export function nextPassAt(startedAt: number, duration: number, fade: number): number {
  return startedAt + Math.max(1, duration - fade);
}

const url = (name: TrackName): string => {
  switch (name) {
    case "title":
      return new URL("./assets/music/title.mp3", import.meta.url).href;
    case "siege":
      return new URL("./assets/music/siege.mp3", import.meta.url).href;
    case "victory":
      return new URL("./assets/music/victory.mp3", import.meta.url).href;
    default:
      return new URL("./assets/music/defeat.mp3", import.meta.url).href;
  }
};

const CURVE_N = 24;
const RISE = new Float32Array(CURVE_N);
const FALL = new Float32Array(CURVE_N);
for (let i = 0; i < CURVE_N; i++) {
  const u = i / (CURVE_N - 1);
  RISE[i] = Math.sin((u * Math.PI) / 2);
  FALL[i] = Math.cos((u * Math.PI) / 2);
}

interface Playing {
  track: TrackName;
  /** The level of this track as a whole (the state's level, and the fade when the music changes). */
  gain: GainNode;
  buffer: AudioBuffer;
  /** When the pass now sounding started, and when the next is due (Infinity for a piece played once). */
  startedAt: number;
  nextAt: number;
  endsAt: number;
  sources: AudioBufferSourceNode[];
}

export interface MusicBus {
  ctx: AudioContext;
  bus: GainNode;
}

export class Music {
  volume = 0.6;
  private buffers = new Map<TrackName, AudioBuffer | "loading" | "failed">();
  private now: Playing | null = null;
  private wanted: MusicState = "off";
  /** The won or lost piece has been played for the end now on screen. */
  private stingDone = false;

  constructor(private readonly getBus: () => MusicBus | null) {
    try {
      const v = localStorage.getItem("keepfall.music");
      if (v !== null && !Number.isNaN(Number(v))) this.volume = Math.max(0, Math.min(1, Number(v)));
    } catch {}
  }

  /** For the checks: the state wanted, the track sounding and the tracks fetched so far. */
  get view(): { wanted: MusicState; track: TrackName | null; loaded: TrackName[]; failed: TrackName[] } {
    const of = (what: "ok" | "failed") => [...this.buffers].filter(([, b]) => (what === "failed" ? b === "failed" : typeof b !== "string")).map(([n]) => n);
    return { wanted: this.wanted, track: this.now?.track ?? null, loaded: of("ok"), failed: of("failed") };
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    try {
      localStorage.setItem("keepfall.music", String(this.volume));
    } catch {}
    const b = this.getBus();
    if (b) b.bus.gain.setTargetAtTime(musicGain(this.volume), b.ctx.currentTime, 0.05);
  }

  /** Call a few times a second with what the page wants: starts, loops, changes and stops the music. */
  update(state: MusicState) {
    const b = this.getBus();
    if (!b) return;
    const { ctx, bus } = b;
    const t = ctx.currentTime;
    if (state !== this.wanted) {
      if (state === "victory" || state === "defeat") this.stingDone = false;
      this.wanted = state;
    }
    bus.gain.setTargetAtTime(musicGain(this.volume), t, 0.05);
    let eff: MusicState = this.volume <= 0 ? "off" : this.wanted;
    if ((eff === "victory" || eff === "defeat") && this.stingDone) eff = "after";
    const want = trackFor(eff);
    const cur = this.now;
    // The piece played once is over: a breath, then the title theme, low.
    if (cur && cur.nextAt === Infinity && t > cur.endsAt + AFTER_GAP) {
      this.stop(cur, t, 0.05);
      this.now = null;
      this.stingDone = true;
      return;
    }
    if (cur && (!want || want.track !== cur.track)) {
      this.stop(cur, t, eff === "off" ? 0.08 : 0.5);
      this.now = null;
    }
    if (!want) return;
    if (this.now) {
      this.now.gain.gain.setTargetAtTime(want.level, t, 0.6);
      this.keepLooping(ctx, this.now, t);
      return;
    }
    const buf = this.buffers.get(want.track);
    if (buf === undefined) {
      this.load(ctx, want.track);
      // The other pieces a match will want, while there is time.
      if (want.track === "siege") {
        this.load(ctx, "victory");
        this.load(ctx, "defeat");
      }
      return;
    }
    if (buf === "loading") return;
    if (buf === "failed") {
      // No piece to play for this end: straight on to the title theme.
      if (eff === "victory" || eff === "defeat") this.stingDone = true;
      return;
    }
    const gain = ctx.createGain();
    gain.gain.value = want.level;
    gain.connect(bus);
    const loop = LOOP_FADE[want.track] > 0;
    const startAt = t + 0.05;
    const p: Playing = { track: want.track, gain, buffer: buf, startedAt: startAt, nextAt: loop ? nextPassAt(startAt, buf.duration, LOOP_FADE[want.track]) : Infinity, endsAt: startAt + buf.duration, sources: [] };
    this.pass(ctx, p, startAt, loop ? 1.2 : 0);
    this.now = p;
  }

  /** One pass of a track: in over `rise` seconds, and (a looping track) out under the next pass at its end. */
  private pass(ctx: AudioContext, p: Playing, at: number, rise: number) {
    const src = ctx.createBufferSource();
    src.buffer = p.buffer;
    const g = ctx.createGain();
    const fade = LOOP_FADE[p.track];
    const dur = p.buffer.duration;
    if (rise > 0) {
      g.gain.value = 0;
      g.gain.setValueCurveAtTime(RISE, at, rise);
    }
    if (fade > 0 && dur > fade + rise + 0.5) g.gain.setValueCurveAtTime(FALL, at + dur - fade, fade);
    src.connect(g);
    g.connect(p.gain);
    src.start(at);
    p.sources.push(src);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      const i = p.sources.indexOf(src);
      if (i >= 0) p.sources.splice(i, 1);
    };
  }

  private keepLooping(ctx: AudioContext, p: Playing, t: number) {
    if (p.nextAt === Infinity || t < p.nextAt - 1) return;
    const fade = LOOP_FADE[p.track];
    // A page that slept past the hand-over starts the next pass now.
    const at = Math.max(p.nextAt, t + 0.05);
    this.pass(ctx, p, at, at > p.endsAt ? 1.2 : fade);
    p.startedAt = at;
    p.endsAt = at + p.buffer.duration;
    p.nextAt = nextPassAt(at, p.buffer.duration, fade);
  }

  private stop(p: Playing, t: number, tau: number) {
    p.gain.gain.cancelScheduledValues(t);
    p.gain.gain.setTargetAtTime(0, t, tau);
    // Its passes stop once it is silent (each lets go of its own nodes as it ends).
    for (const src of p.sources) {
      try {
        src.stop(t + tau * 8);
      } catch {}
    }
    const g = p.gain;
    setTimeout(() => g.disconnect(), Math.ceil(tau * 8000) + 500);
  }

  private load(ctx: AudioContext, name: TrackName) {
    if (this.buffers.has(name)) return;
    this.buffers.set(name, "loading");
    fetch(url(name))
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.arrayBuffer();
      })
      .then((data) => ctx.decodeAudioData(data))
      .then(
        (buf) => this.buffers.set(name, buf),
        () => this.buffers.set(name, "failed"),
      );
  }
}
