// Procedural sound for the sandbox (Web Audio). Every sound is made here from
// noise and oscillators, then placed: it arrives late with distance (the speed
// of sound), loses its highs (air), gets quieter and sits left or right of the
// camera, with a valley reverb behind it. Cosmetic only: it reads what the sim
// reports and never feeds the simulation.
//
// Browsers start audio only after a click or key press, so nothing plays (and
// every call is a cheap no-op) until unlock() runs inside one.

import { LINE, WEAPONS, type WeaponKind } from "@keepfall/content";
import type { Listener } from "./render/api";

const SPEED_OF_SOUND = 343;

interface Placed {
  delay: number;
  gain: number;
  pan: number;
  cutoff: number;
  dist: number;
}

/** A sound that lasts while its projectile flies: a falling shell's whistle, a chain shot's whirr; and a harpoon's rope for as long as it is out (5.5). */
interface Voice {
  kind: "whistle" | "whirr" | "rope";
  seen: boolean;
  level: GainNode;
  pan: StereoPannerNode;
  air: BiquadFilterNode;
  shape: GainNode;
  sources: AudioScheduledSourceNode[];
  tone: OscillatorNode[];
  /** Level of the whistle's tone against its air noise. */
  toneGain: GainNode | null;
  band: BiquadFilterNode | null;
}

export interface SoundState {
  /** Wind speed, m/s. */
  wind: number;
  /** Loose masonry moving right now. */
  awake: number;
  /** Slow motion (1 = real time). */
  slow: number;
}

type V3 = readonly [number, number, number];

/** 5.5: what a bolt or a harpoon's dart is in, as one hears it ("iron" is a gun on its bed). */
export type Stuff = "turf" | "stone" | "wood" | "gate" | "iron" | "man" | "giant";

/** 5.5: a harpoon's rope as it is at this moment. */
export interface RopeNow {
  /** Ours is plain, theirs is faint. */
  ours: boolean;
  /** It runs out behind the dart, it has hold of something, it brings that in, or it comes home empty. */
  does: "out" | "fast" | "drag" | "back";
  /** From the engine to what the dart is in. */
  from: V3;
  to: V3;
  into: Stuff;
  /** How hard it is pulled (a share of what snaps it), how much of it is gone, and how far what it has hold of has worked loose (0 to 1). */
  strain: number;
  gone: number;
  loose: number;
  /** How much of it is out (m). */
  length: number;
}

/** 5.5: under this share of what snaps it a rope says nothing. Over the other its strands part. */
const ROPE_SPEAKS = 0.1, ROPE_EDGE = LINE.safe / LINE.snap;
/** It goes in so many strands; the winch's pawl falls once for so many metres of it, and never twice within so many seconds. */
const STRANDS = 8, TOOTH = 0.27, PAWL = 0.085;
/** How fast a dart takes it off the drum (m/s). */
const CAST = WEAPONS.harpoon.speed;
/** The note it gives at this strain (Hz): like any string's, higher the harder it is pulled, and higher still the thinner it gets. */
export const ropeNote = (strain: number, gone = 0): number => 104 * Math.pow(Math.max(0.02, strain) / 0.5, 0.6) * (1 + 0.3 * gone);

/** 5.5: a rope that is out: its voice, and what it was when it was last heard. */
interface Rope {
  v: Voice;
  now: RopeNow;
  was: RopeNow;
  /** It was spoken of since the last frame (else it is on its drum again, or nobody is looking at that battle). */
  fed: boolean;
  /** The hum: bands of noise and two plain notes under them. Then what sings over it when it is nearly too much, and how that trembles. */
  hum: GainNode;
  bands: Array<{ node: BiquadFilterNode; k: number }>;
  notes: Array<{ node: OscillatorNode; k: number }>;
  sing: GainNode;
  tremble: GainNode;
  /** The rope running over its guide: how loud, how bright, and how fast the drum turns. */
  run: GainNode;
  runBand: BiquadFilterNode;
  turn: OscillatorNode;
  sources: AudioScheduledSourceNode[];
  /** How fast the strain changes (1: as fast as they can wind), seconds it has been running out, to the next creak, since the pawl fell, metres wound since; to the next bump of what it drags. */
  moves: number;
  running: number;
  creakIn: number;
  pawl: number;
  wound: number;
  bumpIn: number;
}

/** 3.5: a bell's ring is this many strokes, this many seconds apart. */
export const BELL_STROKES = 4;
export const BELL_GAP = 1.7;

export class Sound {
  volume = 0.8;
  muted = false;
  private ctx: BaseAudioContext | null = null;
  private master!: GainNode;
  private limiter: DynamicsCompressorNode | null = null;
  private tap: MediaStreamAudioDestinationNode | null = null;
  private music: GainNode | null = null;
  private dry!: GainNode;
  private reverbIn!: GainNode;
  private white!: AudioBuffer;
  private brown!: AudioBuffer;
  private voices = new Map<number, Voice>();
  private ear: Listener = { x: 0, y: 10, z: -150, rx: -1, ry: 0, rz: 0, fx: 0, fy: 0, fz: 1 };
  private windGain: GainNode | null = null;
  private windBand: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private gust = 0;
  private gustTarget = 0;
  private clatterDebt = 0;
  /** Where loose masonry is moving (the centre of it), for the rumble and the clatter; and is it logs (5.3: the Timber Hold)? */
  rubble: { x: number; y: number; z: number; timber?: boolean } = { x: 0, y: 4, z: 0 };
  private paused = false;

  constructor() {
    try {
      const v = localStorage.getItem("keepfall.volume");
      if (v !== null && !Number.isNaN(Number(v))) this.volume = Math.max(0, Math.min(1, Number(v)));
      this.muted = localStorage.getItem("keepfall.muted") === "1";
    } catch {}
  }

  /** Call from inside a click or key press: starts (or resumes) audio. Tests pass an offline context. */
  unlock(given?: BaseAudioContext) {
    if (this.ctx) {
      if (this.ctx.state === "suspended" && !this.paused && this.ctx instanceof AudioContext) void this.ctx.resume();
      return;
    }
    let ctx: BaseAudioContext;
    if (given) ctx = given;
    else {
      const AC: typeof AudioContext | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try {
        ctx = new AC({ latencyHint: "interactive" });
      } catch {
        return;
      }
    }
    this.ctx = ctx;
    this.white = this.noiseBuffer(false);
    this.brown = this.noiseBuffer(true);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 5;
    comp.attack.value = 0.004;
    comp.release.value = 0.28;
    this.master = ctx.createGain();
    this.master.gain.value = this.level();
    this.dry = ctx.createGain();
    this.reverbIn = ctx.createGain();
    const reverb = ctx.createConvolver();
    reverb.buffer = this.valleyReverb();
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    // A last, hard limiter so a pile of bursts never clips.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -3;
    limit.knee.value = 0;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.12;
    this.dry.connect(comp);
    this.reverbIn.connect(reverb);
    reverb.connect(wet);
    wet.connect(comp);
    comp.connect(this.master);
    this.master.connect(limit);
    limit.connect(ctx.destination);
    this.limiter = limit;
    this.startAmbience();
    if (ctx.state === "suspended" && ctx instanceof AudioContext) void ctx.resume();
  }

  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    this.applyLevel();
    try {
      localStorage.setItem("keepfall.volume", String(this.volume));
    } catch {}
  }

  setMuted(m: boolean) {
    this.muted = m;
    this.applyLevel();
    try {
      localStorage.setItem("keepfall.muted", m ? "1" : "0");
    } catch {}
  }

  /**
   * S5: the game's sound as a stream for the film's recording (the master chain's last node also feeds a stream destination), with
   * the context to suspend and resume around each film frame; null when sound has not started or cannot be streamed.
   */
  recordFeed(): { stream: MediaStream; ctx: AudioContext } | null {
    const ctx = this.ctx;
    if (!(ctx instanceof AudioContext) || !this.limiter) return null;
    if (!this.tap) {
      this.tap = ctx.createMediaStreamDestination();
      this.limiter.connect(this.tap);
    }
    return { stream: this.tap.stream, ctx };
  }

  /**
   * The quality pass: a bus for the music player, under the master level and through the last limiter (so volume, mute, pause
   * and the limiter cover it). Only on a live context: a test's offline render has no music.
   */
  musicBus(): { ctx: AudioContext; bus: GainNode } | null {
    const ctx = this.ctx;
    if (!(ctx instanceof AudioContext)) return null;
    if (!this.music) {
      this.music = ctx.createGain();
      this.music.gain.value = 0;
      this.music.connect(this.master);
    }
    return { ctx, bus: this.music };
  }

  /** The tab was hidden or shown. */
  setPaused(p: boolean) {
    this.paused = p;
    const ctx = this.ctx;
    if (!(ctx instanceof AudioContext)) return;
    if (p) void ctx.suspend();
    else void ctx.resume();
  }

  private level(): number {
    return this.muted ? 0 : this.volume * this.volume;
  }

  private applyLevel() {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.05);
  }

  // --- one-shot sounds ------------------------------------------------------------

  /** A weapon fires from its emplacement. The one you ride (`own`) is heard at the gun, wherever the camera is. */
  fire(kind: WeaponKind, x: number, y: number, z: number, own = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const at = (ref: number): Placed => (own ? { delay: 0, gain: 1 / (1 + 4 / ref), pan: 0, cutoff: 19000, dist: 4 } : this.place(x, y, z, ref));
    if (kind === "trebuchet") {
      // The sling opens: a crack like a carter's whip, and two tonnes of stone going away through the air.
      const c = this.out(at(40), 0.5, 5);
      this.burstNoise(c.input, c.t0, this.white, "highpass", 1900, 0.8, 0.001, 0.07, 1.0);
      this.burstNoise(c.input, c.t0 + 0.012, this.white, "bandpass", 900, 1.2, 0.002, 0.14, 0.7);
      this.sweptNoise(c.input, c.t0 + 0.02, this.brown, 1400, 130, 1.8, 0.08, 1.9, 0.95);
      this.tone(c.input, c.t0, 72, 40, 0.5, 0.01, 0.6, 0.4, 1.5);
      // The box fetches up under the arm.
      this.tone(c.input, c.t0 + 0.5, 58, 36, 0.3, 0.01, 0.7, 0.6, 2.2);
      for (let i = 0; i < 5; i++) this.burstNoise(c.input, c.t0 + 0.45 + i * 0.09 + Math.random() * 0.05, this.brown, "bandpass", 320 + Math.random() * 260, 2.5, 0.004, 0.14, 0.4);
    } else if (kind === "catapult") {
      // The arm meets its beam: a great wooden slap, the frame jumping, the stones rattling off.
      const c = this.out(at(32), 0.4, 3);
      this.tone(c.input, c.t0, 135, 58, 0.12, 0.002, 0.26, 0.95, 2.4);
      this.burstNoise(c.input, c.t0, this.brown, "lowpass", 1100, 0.8, 0.002, 0.2, 0.9);
      this.burstNoise(c.input, c.t0, this.white, "bandpass", 1500, 1.4, 0.001, 0.05, 0.5);
      this.tone(c.input, c.t0 + 0.09, 90, 52, 0.12, 0.003, 0.2, 0.4, 1.5);
      for (let i = 0; i < 6; i++) this.burstNoise(c.input, c.t0 + 0.02 + Math.random() * 0.12, this.white, "bandpass", 1800 + Math.random() * 1500, 6, 0.001, 0.03, 0.22);
    } else if (kind === "bombard") {
      // The great gun: the whole valley has it. The crack of it, half a barrel of powder behind two tonnes, the push one feels in
      // the floor, and the roll of it along the hills; and the hoops ring after it.
      const c = this.out(at(95), 0.85, 8);
      this.burstNoise(c.input, c.t0, this.white, "highpass", 600, 0.7, 0.001, 0.16, 0.85);
      this.sweptNoise(c.input, c.t0, this.brown, 1300, 110, 1.3, 0.004, 2.6, 1.05);
      this.tone(c.input, c.t0, 64, 24, 0.9, 0.004, 1.5, 1.0, 3);
      this.tone(c.input, c.t0, 130, 52, 0.3, 0.002, 0.5, 0.75, 1.6);
      this.burstNoise(c.input, c.t0 + 0.03, this.brown, "lowpass", 150, 0.7, 0.1, 3.4, 0.5);
      for (const p of [212, 331, 468]) this.tone(c.input, c.t0 + 0.02, p, p * 0.985, 0.8, 0.003, 0.9, 0.045);
    } else if (kind === "springald") {
      // 5.5: two arms fetch up against the frame together, and the string between them has the last word. No powder, and no echo to speak of.
      const c = this.out(at(30), 0.3, 2.5);
      this.burstNoise(c.input, c.t0, this.white, "bandpass", 1450, 1.1, 0.001, 0.04, 0.46);
      this.burstNoise(c.input, c.t0 + 0.008, this.white, "bandpass", 2800, 2, 0.001, 0.022, 0.22);
      this.tone(c.input, c.t0, 310, 175, 0.03, 0.001, 0.07, 0.33, 1.6);
      this.tone(c.input, c.t0, 142, 74, 0.08, 0.002, 0.18, 0.48, 2.2);
      this.twang(c.input, c.t0 + 0.005, 87, 1700, 0.38, 0.42);
      this.sweptNoise(c.input, c.t0 + 0.012, this.white, 4200, 900, 0.13, 0.01, 0.14, 0.14);
      for (let i = 0; i < 3; i++) this.burstNoise(c.input, c.t0 + 0.055 + i * 0.045 + Math.random() * 0.02, this.white, "bandpass", 1000 + Math.random() * 900, 5, 0.001, 0.025, 0.24 - 0.06 * i);
    } else if (kind === "harpoon") {
      // 5.5: the same, three times the size: a beam's worth of knock, a string as thick as a wrist, and the sledge jumps in its stakes.
      const c = this.out(at(40), 0.45, 4);
      this.burstNoise(c.input, c.t0, this.white, "bandpass", 1020, 0.9, 0.001, 0.07, 1.7);
      this.burstNoise(c.input, c.t0 + 0.012, this.white, "bandpass", 2200, 1.5, 0.001, 0.034, 0.7);
      this.burstNoise(c.input, c.t0, this.brown, "lowpass", 760, 0.8, 0.002, 0.24, 0.9);
      this.tone(c.input, c.t0, 205, 104, 0.05, 0.001, 0.15, 0.85, 2);
      this.tone(c.input, c.t0, 104, 46, 0.12, 0.002, 0.34, 1.0, 2.6);
      this.twang(c.input, c.t0 + 0.008, 52, 1500, 0.8, 0.78);
      this.sweptNoise(c.input, c.t0 + 0.02, this.white, 3000, 500, 0.22, 0.015, 0.26, 0.3);
      this.tone(c.input, c.t0 + 0.13, 78, 44, 0.12, 0.003, 0.24, 0.5, 1.6);
      for (let i = 0; i < 5; i++) this.burstNoise(c.input, c.t0 + 0.09 + i * 0.06 + Math.random() * 0.03, this.white, "bandpass", 700 + Math.random() * 900, 5, 0.001, 0.035, 0.3 - 0.045 * i);
    } else if (kind === "mortar") {
      // A deep, hollow thoomp: the charge in a short fat barrel.
      const c = this.out(at(40), 0.55, 4);
      this.tone(c.input, c.t0, 120, 42, 0.22, 0.003, 0.55, 1.1, 2.5);
      this.tone(c.input, c.t0, 190, 85, 0.16, 0.002, 0.3, 0.8);
      this.burstNoise(c.input, c.t0, this.brown, "lowpass", 800, 0.7, 0.002, 0.45, 1.1);
      this.burstNoise(c.input, c.t0, this.white, "bandpass", 260, 6, 0.004, 0.3, 0.7);
      this.burstNoise(c.input, c.t0, this.white, "highpass", 1500, 0.7, 0.001, 0.06, 0.3);
    } else if (kind === "swivel") {
      const c = this.out(at(30), 0.35, 3);
      this.burstNoise(c.input, c.t0, this.white, "highpass", 1200, 0.7, 0.001, 0.08, 0.7);
      this.burstNoise(c.input, c.t0, this.brown, "lowpass", 1800, 0.7, 0.002, 0.3, 0.5);
      this.tone(c.input, c.t0, 110, 60, 0.15, 0.002, 0.2, 0.4);
    } else {
      // Long gun and chain shot: a hard crack, a boom, a low push.
      const k = kind === "chainShot" ? 0.75 : 1;
      const c = this.out(at(45), 0.5, 4);
      this.burstNoise(c.input, c.t0, this.white, "highpass", 800, 0.7, 0.001, 0.1, 0.9 * k);
      this.sweptNoise(c.input, c.t0, this.brown, 900, 200, 0.6, 0.002, 0.9, 1.0 * k);
      this.tone(c.input, c.t0, 80, 35, 0.5, 0.002, 0.6, 0.8 * k, 2);
      this.tone(c.input, c.t0, 170, 90, 0.15, 0.002, 0.25, 0.5 * k);
    }
  }

  /** A powder burst of `radius` metres. In slow motion it is deeper and longer. */
  explosion(x: number, y: number, z: number, radius: number, slow: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const p = this.place(x, y, z, 60);
    const size = Math.max(0.5, Math.min(1.6, radius / 4.6));
    const st = slow < 0.95 ? 1 / Math.sqrt(Math.max(0.3, slow)) : 1; // stretch in time
    const f = 1 / st; // and down in pitch
    const c = this.out(p, 0.35 + 0.4 * Math.min(1, p.dist / 120));
    // The crack of the burst, the body of the blast, the push in the chest, the long roll.
    this.burstNoise(c.input, c.t0, this.white, "highpass", 450 * f, 0.7, 0.001, 0.14 * st, 0.9 * size);
    this.sweptNoise(c.input, c.t0, this.brown, 1500 * f, 150 * f, 0.9 * st, 0.004, 1.9 * st, 1.0 * size, f);
    this.tone(c.input, c.t0, 62 * f, 27 * f, 1.0 * st, 0.004, 1.5 * st, 1.0 * size, 3);
    this.tone(c.input, c.t0 + 0.012, 44 * f, 24 * f, 1.2 * st, 0.01, 1.7 * st, 0.6 * size, 3);
    this.tone(c.input, c.t0, 150 * f, 70 * f, 0.25 * st, 0.002, 0.45 * st, 0.9 * size);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 120 * f, 0.7, 0.08, 3.6 * st, 0.55 * size, f);
    // Stones and chips coming down after it.
    const grains = Math.round(34 * size);
    for (let i = 0; i < grains; i++) {
      const u = Math.random();
      const at = c.t0 + (0.25 + 3.0 * u * u) * st;
      const peak = (0.05 + 0.16 * Math.random()) * (1 - 0.6 * u) * size;
      this.burstNoise(c.input, at, this.white, "bandpass", (700 + 2400 * Math.random()) * f, 1.6, 0.001, (0.006 + 0.03 * Math.random()) * st, peak);
    }
  }

  /** A ball strikes stone (strength 0..1). */
  impact(x: number, y: number, z: number, strength: number) {
    if (!this.ctx) return;
    const s = Math.max(0.15, Math.min(1, strength));
    const c = this.out(this.place(x, y, z, 25), 0.3, 1.5);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 900, 0.9, 0.001, 0.18, 0.6 * s);
    this.tone(c.input, c.t0, 140, 70, 0.1, 0.001, 0.14, 0.5 * s);
    const n = 3 + Math.round(5 * s);
    for (let i = 0; i < n; i++) {
      const at = c.t0 + 0.05 + 0.6 * Math.random() * Math.random();
      this.burstNoise(c.input, at, this.white, "bandpass", 1200 + 2000 * Math.random(), 1.8, 0.001, 0.008 + 0.015 * Math.random(), (0.04 + 0.1 * Math.random()) * s);
    }
  }

  /** A body is hit (strength 0..1). */
  thud(x: number, y: number, z: number, strength: number) {
    if (!this.ctx) return;
    const s = Math.max(0.2, Math.min(1, strength));
    const c = this.out(this.place(x, y, z, 15), 0.15, 1);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 500, 0.7, 0.002, 0.14, 0.5 * s);
    this.tone(c.input, c.t0, 95, 60, 0.1, 0.002, 0.12, 0.35 * s);
  }

  /** Phase 5: a blow takes something off a man: bone, then the wet of it, and a patter where it comes down. */
  rend(x: number, y: number, z: number, strength: number) {
    if (!this.ctx) return;
    const s = Math.max(0.3, Math.min(1, strength));
    const c = this.out(this.place(x, y, z, 18), 0.22, 1.4);
    // Two cracks, close together, not quite the same.
    const at = c.t0 + 0.004, f = 1500 + Math.random() * 900;
    this.burstNoise(c.input, at, this.white, "bandpass", f, 5, 0.001, 0.016, 0.5 * s);
    this.tone(c.input, at, f * 0.32, f * 0.17, 0.02, 0.001, 0.03, 0.16 * s);
    this.burstNoise(c.input, at + 0.016 + Math.random() * 0.02, this.white, "bandpass", f * 1.35, 6, 0.001, 0.012, 0.3 * s);
    // The wet of it: a band of noise that falls through the middle and closes.
    this.sweptNoise(c.input, at + 0.008, this.white, 1350, 240, 0.13, 0.006, 0.15, 0.36 * s);
    this.burstNoise(c.input, at + 0.01, this.brown, "lowpass", 380, 0.8, 0.003, 0.13, 0.5 * s);
    const n = 4 + Math.round(5 * s);
    for (let i = 0; i < n; i++) {
      const t = at + 0.16 + 0.7 * Math.random() * (0.4 + 0.6 * Math.random());
      this.sweptNoise(c.input, t, this.white, 900 + Math.random() * 700, 300, 0.03, 0.002, 0.03, (0.03 + 0.05 * Math.random()) * s);
    }
  }

  /** The current weapon is loaded again: a dry mechanical clack, not placed. */
  ready(kind: WeaponKind) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    const g = ctx.createGain();
    g.gain.value = kind === "mortar" || kind === "bombard" ? 0.22 : 0.15;
    g.connect(this.dry);
    if (kind === "springald" || kind === "harpoon") {
      // 5.5: the nut takes the string, and the bolt is laid in its groove.
      const k = kind === "harpoon" ? 0.7 : 1;
      g.gain.value = 0.22;
      this.burstNoise(g, t0, this.white, "bandpass", 1500 * k, 2.4, 0.001, 0.04, 0.8);
      this.tone(g, t0, 230 * k, 150 * k, 0.04, 0.001, 0.07, 0.6, 1.3);
      this.burstNoise(g, t0 + 0.1, this.white, "bandpass", 820 * k, 1.6, 0.012, 0.07, 0.35);
      this.tone(g, t0 + 0.17, 300 * k, 235 * k, 0.03, 0.001, 0.06, 0.4);
      this.later(g, t0 + 0.5);
      return;
    }
    this.burstNoise(g, t0, this.white, "bandpass", 2600, 3, 0.001, 0.04, 0.8);
    this.burstNoise(g, t0 + 0.07, this.white, "bandpass", 1800, 3, 0.001, 0.05, 0.6);
    this.tone(g, t0 + 0.07, 220, 160, 0.05, 0.001, 0.06, 0.4);
    this.later(g, t0 + 0.3);
  }

  // --- M3: gold, building, sappers and musketeers --------------------------------------

  /** Gold coming in: a clink of coins, not placed (a few more for a bigger sum). */
  coin(amount: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    const g = ctx.createGain();
    g.gain.value = 0.11;
    g.connect(this.dry);
    const n = amount >= 10 ? 3 : amount >= 5 ? 2 : 1;
    for (let i = 0; i < n; i++) this.clink(g, t0 + i * 0.055 + Math.random() * 0.02, 0.7 + 0.3 * Math.random());
    this.later(g, t0 + 0.8);
  }

  /** A trick shot: a bright brass ping over a jingle of coins, not placed. */
  trick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.02;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    g.connect(this.dry);
    const send = ctx.createGain();
    send.gain.value = 0.35;
    g.connect(send);
    send.connect(this.reverbIn);
    for (const [f, a, d] of [[880, 0.5, 1.4], [1318, 0.35, 1.1], [2093, 0.22, 0.8], [3150, 0.12, 0.5]] as const) this.tone(g, t0, f, f * 0.995, 1.2, 0.002, d, a);
    for (let i = 0; i < 6; i++) this.clink(g, t0 + 0.08 + i * 0.045 + Math.random() * 0.03, 0.5 + 0.5 * Math.random());
    this.later(g, t0 + 2);
    this.later(send, t0 + 2);
  }

  /** One coin: two inharmonic partials and a tick. */
  private clink(to: AudioNode, t0: number, level: number) {
    const f = 2600 + Math.random() * 900;
    this.tone(to, t0, f, f, 0.1, 0.001, 0.12, 0.5 * level);
    this.tone(to, t0, f * 1.53, f * 1.52, 0.1, 0.001, 0.08, 0.3 * level);
    this.burstNoise(to, t0, this.white, "highpass", 5000, 0.7, 0.001, 0.01, 0.25 * level);
  }

  /** A mallet on timber as a building's piece goes up. */
  knock(x: number, y: number, z: number, at = 0) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 30);
    p.delay += at;
    const c = this.out(p, 0.25, 1);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 650 + Math.random() * 250, 2.2, 0.001, 0.07, 0.4);
    this.tone(c.input, c.t0, 210, 140, 0.06, 0.001, 0.09, 0.35);
    if (Math.random() < 0.5) this.burstNoise(c.input, c.t0 + 0.16 + Math.random() * 0.05, this.white, "bandpass", 800, 2.5, 0.001, 0.05, 0.22);
  }

  /** A building finished: a heavy settling thud and a long timber creak. */
  built(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 30), 0.4, 3);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 500, 0.8, 0.003, 0.4, 0.7);
    this.tone(c.input, c.t0, 95, 55, 0.3, 0.003, 0.45, 0.5, 2);
    this.sweptNoise(c.input, c.t0 + 0.25, this.white, 1400, 600, 0.9, 0.08, 0.9, 0.12);
  }

  /** A musket shot: a sharp crack and a short boom. */
  musket(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 22), 0.35, 2.5);
    this.burstNoise(c.input, c.t0, this.white, "highpass", 1800, 0.7, 0.0008, 0.05, 0.75);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 1400, 0.7, 0.002, 0.25, 0.5);
    this.tone(c.input, c.t0, 140, 60, 0.12, 0.001, 0.2, 0.35, 1.5);
  }

  /** A keg set and lit: its fuse sizzles and crackles for `seconds`. */
  fuse(x: number, y: number, z: number, seconds: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = this.out(this.place(x, y, z, 12), 0.15, seconds + 1);
    const src = ctx.createBufferSource();
    src.buffer = this.white;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "highpass";
    band.frequency.value = 3500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, c.t0);
    g.gain.linearRampToValueAtTime(0.16, c.t0 + 0.05);
    g.gain.setValueAtTime(0.16, c.t0 + seconds - 0.1);
    g.gain.linearRampToValueAtTime(0, c.t0 + seconds);
    src.connect(band);
    band.connect(g);
    g.connect(c.input);
    src.start(c.t0, Math.random() * 2);
    src.stop(c.t0 + seconds + 0.05);
    // Crackles in the hiss, quickening as it burns down.
    for (let t = 0.05; t < seconds; t += 0.05 + 0.18 * (1 - t / seconds) * Math.random()) {
      this.burstNoise(c.input, c.t0 + t, this.white, "bandpass", 2000 + Math.random() * 3000, 3, 0.0005, 0.008, 0.25 * Math.random());
    }
  }

  /** A Foundry at work: a hammer on the anvil, ringing. */
  anvil(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 20), 0.3, 2);
    this.burstNoise(c.input, c.t0, this.white, "highpass", 3000, 0.7, 0.0005, 0.012, 0.4);
    for (const [f, a, d] of [[1046, 0.3, 0.9], [2420, 0.18, 0.6], [3910, 0.1, 0.35]] as const) this.tone(c.input, c.t0, f, f, 0.5, 0.001, d, a);
  }

  /** A Powder Mill at work: the low grind of its stones and a creak of the wheel. */
  millGrind(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 16), 0.2, 2.5);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 220, 0.8, 0.4, 1.4, 0.3);
    this.sweptNoise(c.input, c.t0 + 0.3, this.white, 900, 500, 0.5, 0.05, 0.5, 0.05);
  }

  // --- the siege (M4): masons, ladders, horns, bells and drums ------------------------

  /** A mason's mallet on a chisel against stone: a wooden knock and a short ring of iron. `id` varies the pitch a little. */
  mallet(x: number, y: number, z: number, id: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 12), 0.25, 1);
    const k = 1 + (((id * 7919) % 13) - 6) * 0.018;
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 950 * k, 2.2, 0.001, 0.05, 0.6);
    this.tone(c.input, c.t0, 430 * k, 360 * k, 0.04, 0.001, 0.06, 0.4);
    this.tone(c.input, c.t0 + 0.004, 2960 * k, 2940 * k, 0.1, 0.001, 0.13, 0.13);
    this.tone(c.input, c.t0 + 0.004, 4410 * k, 4390 * k, 0.1, 0.001, 0.08, 0.07);
  }

  /** A piece put back beds into its place `after` seconds from now: 0 a stone, 1 a timber floor board, 2 a gate leaf on its hinges. */
  stoneSet(x: number, y: number, z: number, kind: number, after = 0) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 22);
    p.delay += after;
    const c = this.out(p, 0.3, 2.5);
    if (kind === 2) {
      // A heavy leaf swung home: a deep wooden boom, then the iron of its hinges and bands settling.
      this.tone(c.input, c.t0, 74, 41, 0.35, 0.004, 0.7, 0.75, 2);
      this.burstNoise(c.input, c.t0, this.brown, "lowpass", 380, 0.7, 0.003, 0.45, 0.6);
      this.burstNoise(c.input, c.t0, this.white, "bandpass", 640, 1.4, 0.001, 0.09, 0.3);
      for (let i = 0; i < 6; i++) {
        const at = c.t0 + 0.08 + 0.5 * Math.random();
        this.tone(c.input, at, 2100 + 1700 * Math.random(), 1900, 0.05, 0.001, 0.07, 0.04 + 0.04 * Math.random());
      }
      return;
    }
    if (kind === 1) {
      this.tone(c.input, c.t0, 150, 96, 0.12, 0.002, 0.2, 0.26, 1.5);
      this.burstNoise(c.input, c.t0, this.white, "bandpass", 520, 1.3, 0.001, 0.1, 0.2);
      return;
    }
    // Stone on its bed of mortar: a dull thump, the grit of it, a small clack of the edges (quiet: masons set a few a second).
    this.tone(c.input, c.t0, 96, 58, 0.16, 0.002, 0.24, 0.2, 1.5);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 900, 0.7, 0.002, 0.16, 0.16);
    this.burstNoise(c.input, c.t0 + 0.01, this.white, "bandpass", 1900, 2, 0.001, 0.025, 0.08);
    this.sweptNoise(c.input, c.t0 + 0.03, this.white, 2400, 700, 0.25, 0.01, 0.22, 0.03);
  }

  /** Rubble dragged out of a gap: a short scrape. */
  scrape(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 14), 0.2, 1.5);
    this.sweptNoise(c.input, c.t0, this.white, 1400, 320, 0.45, 0.04, 0.5, 0.26);
    this.burstNoise(c.input, c.t0 + 0.32, this.brown, "lowpass", 500, 0.7, 0.002, 0.12, 0.34);
  }

  /** A ladder's top swings against the wall: a wooden clack and rattle. */
  ladderUp(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 22), 0.35, 2);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 720, 1.6, 0.001, 0.12, 0.5);
    this.tone(c.input, c.t0, 170, 112, 0.08, 0.001, 0.12, 0.34);
    for (let i = 0; i < 3; i++) this.burstNoise(c.input, c.t0 + 0.05 + i * (0.035 + 0.02 * Math.random()), this.white, "bandpass", 1300 + 600 * Math.random(), 2.4, 0.001, 0.02, 0.14);
  }

  /** A ladder knocked off a wall: it goes over, then clatters down on the ground. */
  ladderDown(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 24), 0.35, 3);
    // The creak as it goes, then the crash about a second later.
    this.sweptNoise(c.input, c.t0, this.white, 900, 500, 0.6, 0.15, 0.55, 0.05);
    const hit = c.t0 + 0.9;
    this.tone(c.input, hit, 120, 70, 0.12, 0.002, 0.2, 0.5, 1.5);
    for (let i = 0; i < 7; i++) {
      const at = hit + 0.02 + 0.35 * Math.random() * Math.random();
      this.burstNoise(c.input, at, this.white, "bandpass", 380 + 700 * Math.random(), 1.4, 0.001, 0.05 + 0.05 * Math.random(), 0.22 + 0.18 * Math.random());
    }
  }

  /**
   * A war horn when a storm begins: your men's, one long low note that
   * swells and falls away; the enemy's at your walls, two horns a little
   * apart, beating against each other. Not placed (it carries over the whole
   * valley), with a long tail in the valley's echo.
   */
  horn(ours: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.05;
    const notes = ours ? [110] : [98, 103.6];
    for (const f of notes) this.hornNote(t0, f, ours ? 2.6 : 3.0, ours ? 0.16 : 0.13);
    if (!ours) this.hornNote(t0 + 0.6, 73.4, 2.4, 0.08);
  }

  private hornNote(t0: number, f: number, length: number, peak: number, to?: AudioNode) {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.35);
    g.gain.setValueAtTime(peak, t0 + length * 0.55);
    g.gain.linearRampToValueAtTime(peak * 0.7, t0 + length * 0.8);
    g.gain.linearRampToValueAtTime(0, t0 + length);
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 1.2;
    lp.frequency.setValueAtTime(380, t0);
    lp.frequency.linearRampToValueAtTime(1150, t0 + 0.4);
    lp.frequency.linearRampToValueAtTime(700, t0 + length);
    const send = ctx.createGain();
    send.gain.value = 0.8;
    lp.connect(g);
    if (to) g.connect(to);
    else {
      g.connect(this.dry);
      g.connect(send);
      send.connect(this.reverbIn);
    }
    // The note leans up into pitch as the player's lips set, and sags at the end.
    for (const [mult, level] of [[1, 1], [0.5, 0.45], [2.005, 0.18]] as const) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f * mult * 0.94, t0);
      o.frequency.exponentialRampToValueAtTime(f * mult, t0 + 0.25);
      o.frequency.setValueAtTime(f * mult, t0 + length * 0.75);
      o.frequency.exponentialRampToValueAtTime(f * mult * 0.97, t0 + length);
      const vib = ctx.createOscillator();
      vib.frequency.value = 4.6 + Math.random() * 0.8;
      const depth = ctx.createGain();
      depth.gain.value = f * mult * 0.004;
      vib.connect(depth);
      depth.connect(o.frequency);
      const lg = ctx.createGain();
      lg.gain.value = level;
      o.connect(lg);
      lg.connect(lp);
      o.start(t0);
      vib.start(t0);
      o.stop(t0 + length + 0.05);
      vib.stop(t0 + length + 0.05);
    }
    this.later(g, t0 + length + 3);
  }

  /** One stroke of a bell: the partials of a struck bell, the hum longest. Placed if a position is given, else heard close. */
  bell(f: number, level: number, at = 0, x?: number, y?: number, z?: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const p: Placed = x === undefined ? { delay: 0, gain: 1, pan: 0, cutoff: 14000, dist: 10 } : this.place(x, y!, z!, 60);
    p.delay += at;
    const c = this.out(p, 0.7, 7);
    this.bellStroke(c.input, c.t0, f, level);
  }

  /** The partials of one struck bell into a node (the hum longest). */
  private bellStroke(to: AudioNode, t0: number, f: number, level: number) {
    for (const [r, l, d] of [[0.5, 0.5, 4.2], [1, 0.55, 3.2], [1.19, 0.32, 2.2], [1.5, 0.22, 1.8], [2, 0.3, 1.5], [2.52, 0.12, 1.0], [2.66, 0.1, 0.8]] as const) {
      this.tone(to, t0, f * r, f * r * 0.999, d, 0.002, d, l * level);
    }
    this.burstNoise(to, t0, this.white, "bandpass", f * 4, 2, 0.001, 0.04, 0.25 * level);
  }

  /** Each castle's bell as it rings now: the gate its strokes pass through, so a fallen bell can be cut off at once (3.5). */
  private bellVoices: Array<GainNode | null> = [null, null];

  /**
   * 3.5: a castle's bell rings from its tower as the enemy crosses the stream: `strokes` strokes, `BELL_GAP` s apart,
   * placed at (x, y, z). A ring already sounding is cut first.
   */
  bellRing(castle: number, x: number, y: number, z: number, strokes = BELL_STROKES) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.bellVoices[castle]?.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    const c = this.out(this.place(x, y, z, 70), 0.7, strokes * BELL_GAP + 7);
    const gate = ctx.createGain();
    gate.connect(c.input);
    for (let i = 0; i < strokes; i++) this.bellStroke(gate, c.t0 + i * BELL_GAP, 392, 0.5 - 0.06 * i);
    this.later(gate, c.t0 + strokes * BELL_GAP + 7);
    this.bellVoices[castle] = gate;
  }

  /** 3.5: a castle's bell falls: whatever rings is cut at once, and an iron clang goes up where it was. */
  bellFall(castle: number, x: number, y: number, z: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const gate = this.bellVoices[castle];
    if (gate) {
      gate.gain.cancelScheduledValues(ctx.currentTime);
      gate.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      this.bellVoices[castle] = null;
    }
    const c = this.out(this.place(x, y, z, 60), 0.5, 3);
    // Iron on stone: a flat, inharmonic clash, no hum.
    for (const [f, a, d] of [[310, 0.5, 0.5], [447, 0.4, 0.35], [803, 0.3, 0.25], [1291, 0.18, 0.18]] as const) this.tone(c.input, c.t0, f, f * 0.96, 0.2, 0.001, d, a);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1900, 1.2, 0.001, 0.09, 0.5);
  }

  private craneVoices: Array<{ gain: GainNode; pan: StereoPannerNode; stop: () => void } | null> = [null, null];

  /**
   * 3.5: the crane's treadwheel creaks while masons lay high work: a slow wooden creak (a low saw through a narrow band,
   * swelling and fading with each turn of the wheel). Call it every frame with where the wheel is and whether to creak;
   * it fades out when `on` is false.
   */
  craneCreak(castle: number, x: number, y: number, z: number, on: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    let v = this.craneVoices[castle];
    if (!on) {
      if (v) {
        v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
        v.stop();
        this.craneVoices[castle] = null;
      }
      return;
    }
    const p = this.place(x, y, z, 18);
    if (!v) {
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = 58;
      const turn = ctx.createOscillator();
      turn.frequency.value = 0.8;
      const sway = ctx.createGain();
      sway.gain.value = 9;
      turn.connect(sway);
      sway.connect(osc.frequency);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 340;
      bp.Q.value = 5;
      const swell = ctx.createGain();
      swell.gain.value = 0.55;
      const swellDepth = ctx.createGain();
      swellDepth.gain.value = 0.45;
      turn.connect(swellDepth);
      swellDepth.connect(swell.gain);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t0);
      const pan = ctx.createStereoPanner();
      osc.connect(bp);
      bp.connect(swell);
      swell.connect(gain);
      gain.connect(pan);
      pan.connect(this.dry);
      const send = ctx.createGain();
      send.gain.value = 0.15;
      pan.connect(send);
      send.connect(this.reverbIn);
      osc.start(t0);
      turn.start(t0);
      v = {
        gain,
        pan,
        stop: () => {
          const end = ctx.currentTime + 1.5;
          osc.stop(end);
          turn.stop(end);
          this.later(gain, end);
        },
      };
      this.craneVoices[castle] = v;
    }
    v.pan.pan.setTargetAtTime(p.pan, ctx.currentTime, 0.1);
    v.gain.gain.setTargetAtTime(1.4 * p.gain, ctx.currentTime, 0.3);
  }

  /** A war drum: a deep skin struck hard. */
  private drum(at: number, level: number, low = false) {
    if (!this.ctx) return;
    const c = this.out({ delay: at, gain: 1, pan: (Math.random() - 0.5) * 0.3, cutoff: 9000, dist: 20 }, 0.45, 2);
    const f = low ? 58 : 82;
    this.tone(c.input, c.t0, f * 1.5, f, 0.12, 0.002, 0.42, 0.7 * level, 2.5);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 340, 0.7, 0.002, 0.12, 0.55 * level);
  }

  /** How far each storm has gone (0..1): yours on the enemy courtyard, the enemy's on yours. Drums build under both; your bell rings while yours is stormed. */
  setStorm(ours: number, theirs: number) {
    this.storming = [ours, theirs];
  }
  private storming: [number, number] = [0, 0];
  /** Where each castle's keep (its bell) is: yours, then the enemy's. */
  private keeps = [{ x: 0, z: 4 }, { x: 0, z: -4 }];
  setKeeps(ours: { x: number; z: number }, theirs: { x: number; z: number }) {
    this.keeps = [ours, theirs];
  }
  private nextDrum = 0;
  private drumBeat = 0;
  private nextBell = 0;

  /** Sudden death: three slow tolls of a deep bell over a drum roll. */
  suddenDeath() {
    const ctx = this.ctx;
    if (!ctx) return;
    for (let i = 0; i < 3; i++) this.bell(147, 0.5, 0.2 + i * 2.3);
    for (let i = 0; i < 26; i++) {
      const u = i / 25;
      this.drum(0.1 + 3.2 * u - 0.9 * u * u, 0.25 + 0.4 * u, i % 4 === 0);
    }
  }

  /** The end of a match by the keep or a storm: drums and a low horn for a win, a single deep bell for a loss. */
  matchEnd(won: boolean) {
    if (!this.ctx) return;
    if (won) {
      for (let i = 0; i < 3; i++) this.drum(0.2 + i * 0.55, 0.8, i === 2);
      this.hornNote(this.ctx.currentTime + 1.7, 82.4, 3.4, 0.14);
      this.hornNote(this.ctx.currentTime + 1.75, 123.5, 3.2, 0.08);
    } else {
      this.bell(98, 0.75, 0.3);
      this.hornNote(this.ctx.currentTime + 1.2, 73.4, 3.6, 0.1);
    }
  }

  /** The storm's drums and the stormed castle's bell (called every frame from update). */
  private stormBeat(now: number) {
    const [ours, theirs] = this.storming;
    const k = Math.max(ours, theirs);
    if (k <= 0) {
      this.drumBeat = 0;
      return;
    }
    // Drums: faster and louder as the storm nears its end.
    if (now >= this.nextDrum - 0.05) {
      const beat = 0.62 - 0.3 * k;
      const at = Math.max(0, this.nextDrum - now);
      this.drum(at, 0.3 + 0.5 * k, this.drumBeat % 4 === 0);
      if (k > 0.5 && this.drumBeat % 2 === 1) this.drum(at + beat / 2, 0.18 + 0.3 * k);
      this.drumBeat++;
      this.nextDrum = Math.max(now, this.nextDrum) + beat;
    }
    // Your courtyard stormed: its alarm bell, ever quicker.
    if (theirs > 0 && now >= this.nextBell) {
      this.bell(330, 0.32 + 0.25 * theirs, 0, this.keeps[0].x, 22, this.keeps[0].z);
      this.nextBell = now + 2.2 - 1.4 * theirs;
    } else if (ours > 0 && theirs <= 0 && now >= this.nextBell) {
      // The enemy's bell, across the valley.
      this.bell(311, 0.45 + 0.3 * ours, 0, this.keeps[1].x, 22, this.keeps[1].z);
      this.nextBell = now + 2.4 - 1.4 * ours;
    }
  }

  // --- projectile voices ------------------------------------------------------------

  /**
   * A mortar shell in flight; `tImpact` is seconds until it comes down. Air
   * rushes past it all the way; coming down it whistles, falling in pitch and
   * growing louder as it nears the ground.
   */
  shell(id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, tImpact: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const WINDOW = 2.4;
    let v = this.voices.get(id);
    if (!v) {
      v = this.makeWhistle();
      this.voices.set(id, v);
    }
    v.seen = true;
    const now = ctx.currentTime;
    const p = this.place(x, y, z, 35);
    const falling = vy < 0 && tImpact <= WINDOW;
    const u = falling ? Math.max(0, Math.min(1, tImpact / WINDOW)) : 1; // 1 until the fall, 0 at impact
    const freq = 560 + 1150 * u;
    for (const o of v.tone) o.frequency.setTargetAtTime(freq * (o === v.tone[1] ? 1.006 : 1), now, 0.04);
    const speed = Math.hypot(vx, vy, vz);
    v.band?.frequency.setTargetAtTime(falling ? freq * 1.4 : 500 + speed * 6, now, 0.06);
    v.toneGain?.gain.setTargetAtTime(falling ? 0.5 * Math.pow(1 - u, 0.6) + 0.04 : 0, now, 0.05);
    v.shape.gain.setTargetAtTime(falling ? 0.34 * Math.pow(1 - u, 0.6) + 0.06 : 0.05 + Math.min(0.08, speed / 1000), now, 0.06);
    this.moveVoice(v, p, now);
  }

  /** A chain-shot pair in flight: a whirring whoosh. */
  chain(id: number, x: number, y: number, z: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    let v = this.voices.get(id);
    if (!v) {
      v = this.makeWhirr();
      this.voices.set(id, v);
    }
    v.seen = true;
    this.moveVoice(v, this.place(x, y, z, 20), ctx.currentTime);
  }

  /** Call after the voices of a frame: projectiles that were not seen have landed or burst. */
  endUnseen() {
    const ctx = this.ctx;
    if (!ctx) return;
    for (const [id, v] of this.voices) {
      if (v.seen) {
        v.seen = false;
        continue;
      }
      const now = ctx.currentTime;
      v.level.gain.cancelScheduledValues(now);
      v.level.gain.setTargetAtTime(0, now, 0.03);
      for (const s of v.sources) s.stop(now + 0.25);
      this.later(v.level, now + 0.3);
      this.voices.delete(id);
    }
  }

  // --- per frame ----------------------------------------------------------------------

  update(ear: Listener, dt: number, s: SoundState) {
    this.ear = ear;
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    const now = ctx.currentTime;
    // Wind: a soft bandpassed rush that gusts.
    if (Math.random() < dt * 0.6) this.gustTarget = Math.random();
    this.gust += (this.gustTarget - this.gust) * Math.min(1, dt * 0.8);
    if (this.windGain && this.windBand) {
      const g = (0.025 + 0.006 * s.wind) * (0.6 + 0.8 * this.gust);
      this.windGain.gain.setTargetAtTime(g, now, 0.3);
      this.windBand.frequency.setTargetAtTime(380 + 260 * this.gust + 20 * s.wind, now, 0.4);
    }
    // Loose masonry: a low rumble while it moves, and the clatter of stones landing.
    const r = this.rubble;
    const p = this.place(r.x, r.y, r.z, 40);
    if (this.rumbleGain) {
      const g = Math.min(0.55, Math.sqrt(s.awake) / 38) * p.gain;
      this.rumbleGain.gain.setTargetAtTime(g, now, 0.25);
    }
    this.clatterDebt += Math.min(28, s.awake / 18) * dt * Math.min(1, s.slow + 0.2);
    let n = 0;
    while (this.clatterDebt >= 1 && n < 4) {
      this.clatterDebt -= 1;
      n++;
      const jx = (Math.random() - 0.5) * 14, jz = (Math.random() - 0.5) * 14;
      const c = this.out(this.place(r.x + jx, Math.max(0.5, r.y - 2), r.z + jz, 28), 0.25, 0.6);
      const big = Math.random() < 0.25;
      if (r.timber) {
        // Logs knock against one another, each with a note of its own.
        const f = 105 + 130 * Math.random();
        this.tone(c.input, c.t0, f * 1.18, f, 0.03, 0.001, big ? 0.16 : 0.08, big ? 0.34 : 0.13, 1.3);
        this.burstNoise(c.input, c.t0, this.white, "bandpass", 380 + 520 * Math.random(), 2, 0.001, big ? 0.06 : 0.025, big ? 0.3 : 0.13);
        continue;
      }
      this.burstNoise(c.input, c.t0, this.white, "bandpass", big ? 500 + 500 * Math.random() : 1200 + 2200 * Math.random(), big ? 1.1 : 1.8, 0.001, big ? 0.06 : 0.012 + 0.02 * Math.random(), big ? 0.32 : 0.06 + 0.12 * Math.random());
      if (big) this.tone(c.input, c.t0, 120 + 60 * Math.random(), 70, 0.08, 0.001, 0.1, 0.25);
    }
    if (this.clatterDebt > 4) this.clatterDebt = 4;
    this.updateBeds();
    this.updateFire(dt);
    this.updateTramp();
    this.updateWheels(dt);
    this.updateRopes(dt);
    this.stormBeat(now);
  }

  // --- building blocks ---------------------------------------------------------------

  /** Distance, side and air for a point, relative to the camera. `ref` is the distance at which it is half as loud. */
  private place(x: number, y: number, z: number, ref: number): Placed {
    const l = this.ear;
    const dx = x - l.x, dy = y - l.y, dz = z - l.z;
    const dist = Math.hypot(dx, dy, dz);
    const side = dist > 0.01 ? (dx * l.rx + dy * l.ry + dz * l.rz) / dist : 0;
    return {
      delay: dist / SPEED_OF_SOUND,
      gain: 1 / (1 + dist / ref),
      pan: Math.max(-1, Math.min(1, side)) * 0.8,
      cutoff: 320 + 19000 * Math.exp(-dist / 70),
      dist,
    };
  }

  /** The path every placed sound takes: air, level, side, then dry and into the reverb. */
  private out(p: Placed, wet: number, length = 9): { input: AudioNode; t0: number } {
    const ctx = this.ctx!;
    const air = ctx.createBiquadFilter();
    air.type = "lowpass";
    air.frequency.value = p.cutoff;
    air.Q.value = 0.5;
    const level = ctx.createGain();
    level.gain.value = p.gain;
    const pan = ctx.createStereoPanner();
    pan.pan.value = p.pan;
    const send = ctx.createGain();
    send.gain.value = wet;
    air.connect(level);
    level.connect(pan);
    pan.connect(this.dry);
    pan.connect(send);
    send.connect(this.reverbIn);
    const t0 = ctx.currentTime + 0.01 + p.delay;
    this.later(air, t0 + length);
    return { input: air, t0 };
  }

  /** Noise through one filter with an attack and an exponential decay. */
  private burstNoise(to: AudioNode, t0: number, buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number, attack: number, decay: number, peak: number, rate = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.frequency.value = Math.max(20, Math.min(18000, freq));
    filt.Q.value = q;
    const g = ctx.createGain();
    this.envelope(g, t0, attack, decay, peak);
    src.connect(filt);
    filt.connect(g);
    g.connect(to);
    src.start(t0, Math.random() * (buf.duration - 0.5));
    src.stop(t0 + attack + decay + 0.05);
  }

  /** Noise through a lowpass that sweeps down from f0 to f1 over `sweep` seconds. */
  private sweptNoise(to: AudioNode, t0: number, buf: AudioBuffer, f0: number, f1: number, sweep: number, attack: number, decay: number, peak: number, rate = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = rate;
    const filt = ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.Q.value = 0.8;
    filt.frequency.setValueAtTime(f0, t0);
    filt.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + sweep);
    const g = ctx.createGain();
    this.envelope(g, t0, attack, decay, peak);
    src.connect(filt);
    filt.connect(g);
    g.connect(to);
    src.start(t0, Math.random() * (buf.duration - 0.5));
    src.stop(t0 + attack + decay + 0.05);
  }

  /**
   * A sine whose pitch falls from f0 to f1 over `sweep` seconds. `drive`
   * saturates it: the added harmonics let a laptop speaker suggest a bass
   * note it cannot play.
   */
  private tone(to: AudioNode, t0: number, f0: number, f1: number, sweep: number, attack: number, decay: number, peak: number, drive = 0) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t0 + sweep);
    const g = ctx.createGain();
    this.envelope(g, t0, attack, decay, peak);
    if (drive > 0) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = this.saturation(drive);
      osc.connect(shaper);
      shaper.connect(g);
    } else osc.connect(g);
    g.connect(to);
    osc.start(t0);
    osc.stop(t0 + attack + decay + 0.05);
  }

  private curves = new Map<number, Float32Array<ArrayBuffer>>();
  private saturation(drive: number): Float32Array<ArrayBuffer> {
    let c = this.curves.get(drive);
    if (!c) {
      c = new Float32Array(1024);
      const k = Math.tanh(drive);
      for (let i = 0; i < c.length; i++) {
        const x = (i / (c.length - 1)) * 2 - 1;
        c[i] = Math.tanh(drive * x) / k;
      }
      this.curves.set(drive, c);
    }
    return c;
  }

  private envelope(g: GainNode, t0: number, attack: number, decay: number, peak: number) {
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.setTargetAtTime(0, t0 + attack, decay / 4.5);
  }

  /** Disconnect a node once its sound is over, so finished graphs can be collected. */
  private later(node: AudioNode, at: number) {
    const ctx = this.ctx!;
    const ms = Math.max(0, (at - ctx.currentTime) * 1000) + 100;
    setTimeout(() => {
      try {
        node.disconnect();
      } catch {}
    }, ms);
  }

  private makeVoice(kind: Voice["kind"], wet: number): Voice {
    const ctx = this.ctx!;
    const air = ctx.createBiquadFilter();
    air.type = "lowpass";
    air.Q.value = 0.5;
    air.frequency.value = 8000;
    const shape = ctx.createGain();
    shape.gain.value = 0;
    const level = ctx.createGain();
    level.gain.value = 0;
    const pan = ctx.createStereoPanner();
    const send = ctx.createGain();
    send.gain.value = wet;
    shape.connect(air);
    air.connect(level);
    level.connect(pan);
    pan.connect(this.dry);
    pan.connect(send);
    send.connect(this.reverbIn);
    return { kind, seen: true, level, pan, air, shape, sources: [], tone: [], toneGain: null, band: null };
  }

  private makeWhistle(): Voice {
    const ctx = this.ctx!;
    const v = this.makeVoice("whistle", 0.3);
    const t0 = ctx.currentTime;
    const toneGain = ctx.createGain();
    toneGain.gain.value = 0;
    toneGain.connect(v.shape);
    v.toneGain = toneGain;
    for (const detune of [1, 1.006]) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = 1700 * detune;
      o.connect(toneGain);
      o.start(t0);
      v.tone.push(o);
      v.sources.push(o);
    }
    // Air tearing past the shell.
    const n = ctx.createBufferSource();
    n.buffer = this.white;
    n.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 2400;
    band.Q.value = 3;
    const ng = ctx.createGain();
    ng.gain.value = 0.5;
    n.connect(band);
    band.connect(ng);
    ng.connect(v.shape);
    n.start(t0, Math.random());
    v.band = band;
    v.sources.push(n);
    return v;
  }

  private makeWhirr(): Voice {
    const ctx = this.ctx!;
    const v = this.makeVoice("whirr", 0.2);
    const t0 = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.brown;
    n.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 340;
    band.Q.value = 1.4;
    // The pair turns about four and a half times a second: the whoosh pulses with it.
    const am = ctx.createGain();
    am.gain.value = 0.5;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 4.5;
    const depth = ctx.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth);
    depth.connect(am.gain);
    n.connect(band);
    band.connect(am);
    am.connect(v.shape);
    v.shape.gain.value = 0.9;
    n.start(t0, Math.random());
    lfo.start(t0);
    v.sources.push(n, lfo);
    return v;
  }

  private moveVoice(v: Voice, p: Placed, now: number) {
    v.level.gain.setTargetAtTime(p.gain, now, 0.05);
    v.pan.pan.setTargetAtTime(p.pan, now, 0.05);
    v.air.frequency.setTargetAtTime(p.cutoff, now, 0.08);
  }

  private startAmbience() {
    const ctx = this.ctx!;
    // Wind over the valley.
    const w = ctx.createBufferSource();
    w.buffer = this.brown;
    w.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 450;
    band.Q.value = 0.45;
    const wg = ctx.createGain();
    wg.gain.value = 0;
    w.connect(band);
    band.connect(wg);
    wg.connect(this.dry);
    w.start();
    this.windGain = wg;
    this.windBand = band;
    // The rumble of moving masonry.
    const r = ctx.createBufferSource();
    r.buffer = this.brown;
    r.loop = true;
    r.playbackRate.value = 0.7;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 170;
    const rg = ctx.createGain();
    rg.gain.value = 0;
    r.connect(lp);
    lp.connect(rg);
    rg.connect(this.dry);
    const rs = ctx.createGain();
    rs.gain.value = 0.3;
    rg.connect(rs);
    rs.connect(this.reverbIn);
    r.start(0, 0.7);
    this.rumbleGain = rg;
  }

  private noiseBuffer(brown: boolean): AudioBuffer {
    const ctx = this.ctx!;
    const len = Math.floor(ctx.sampleRate * 3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0, peak = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last;
      } else d[i] = w;
      peak = Math.max(peak, Math.abs(d[i]));
    }
    const k = 0.95 / (peak || 1);
    for (let i = 0; i < len; i++) d[i] *= k;
    return buf;
  }

  /** A valley's echo: a few early reflections off the castles, then a dark tail that dies over three seconds. */
  private valleyReverb(): AudioBuffer {
    const ctx = this.ctx!;
    const rate = ctx.sampleRate;
    const len = Math.floor(rate * 3.2);
    const buf = ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / rate;
        // The tail darkens as it ages: a one-pole lowpass that closes over time.
        const a = Math.min(0.97, 0.25 + t * 0.4);
        lp = lp * a + (Math.random() * 2 - 1) * (1 - a);
        d[i] = lp * Math.exp(-t / 0.75) * (1 - Math.exp(-t / 0.02)) * 2.2;
      }
      for (const [at, g] of [[0.11, 0.5], [0.23, 0.35], [0.41, 0.28], [0.62, 0.18]] as const) {
        const i0 = Math.floor((at + (ch ? 0.013 : 0)) * rate);
        for (let k = 0; k < 400 && i0 + k < len; k++) d[i0 + k] += (Math.random() * 2 - 1) * g * Math.exp(-k / 90);
      }
    }
    return buf;
  }

  // --- polish: what things strike, water, the battle, the valley's mood --------------
  // Impacts by material (stone stays with impact()), splashes, footsteps,
  // pike clashes, distant shouting, the stream and the crows, and a few quiet
  // interface sounds. soundscape.ts drives them from what the sim reports.

  /** Water thrown up by something falling into the stream (size 0..1.5: a grapeshot ball to a shell or a stone). */
  splash(x: number, y: number, z: number, size: number) {
    if (!this.ctx) return;
    const s = Math.max(0.08, Math.min(1.5, size));
    const c = this.out(this.place(x, y, z, 28), 0.4, 2.5);
    // The slap on the surface, the water thrown up, and a plunge for big ones.
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1500, 0.9, 0.001, 0.05, 0.45 * s);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 900, 0.7, 0.003, 0.22 + 0.25 * s, 0.55 * s);
    if (s > 0.45) this.tone(c.input, c.t0, 95, 42, 0.22, 0.004, 0.3, 0.45 * s, 1.5);
    // The column falling back: a hiss that swells and dies.
    this.burstNoise(c.input, c.t0 + 0.04, this.white, "highpass", 2600, 0.6, 0.02 + 0.12 * s, 0.1 + 0.5 * s, 0.16 * s);
    // Bubbles: short rising chirps.
    const bubbles = 2 + Math.round(6 * s);
    for (let i = 0; i < bubbles; i++) {
      const at = c.t0 + 0.03 + Math.random() * (0.15 + 0.45 * s);
      const f = 380 + Math.random() * 760;
      this.tone(c.input, at, f, f * 1.7, 0.035, 0.001, 0.05, (0.04 + 0.05 * Math.random()) * s);
    }
    // Drops pattering back on the water.
    const drops = 4 + Math.round(14 * s);
    for (let i = 0; i < drops; i++) {
      const u = Math.random();
      const at = c.t0 + 0.12 + (0.3 + 0.9 * s) * u * u;
      this.burstNoise(c.input, at, this.white, "bandpass", 2400 + 2600 * Math.random(), 1.4, 0.001, 0.012, (0.03 + 0.05 * Math.random()) * s);
    }
  }

  // --- fire (3.7) ---------------------------------------------------------------------

  private fireTarget = { level: 0, x: 0, y: 0, z: 0 };
  private fireBed: { gain: GainNode; pan: StereoPannerNode; air: BiquadFilterNode; band: BiquadFilterNode } | null = null;
  private crackleDebt = 0;

  /** How much burns near enough to be heard (0..1), and where the heart of it is. */
  setFire(level: number, x: number, y: number, z: number) {
    const t = this.fireTarget;
    t.level = Math.max(0, Math.min(1, level));
    if (level > 0) Object.assign(t, { x, y, z });
  }

  /** The fire's own voice: a low roar that breathes with the wind, and timber cracking in it. */
  private updateFire(dt: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.fireTarget;
    if (!this.fireBed) {
      if (t.level <= 0) return;
      const src = ctx.createBufferSource();
      src.buffer = this.brown;
      src.loop = true;
      src.playbackRate.value = 0.9;
      const band = ctx.createBiquadFilter();
      band.type = "lowpass";
      band.frequency.value = 420;
      band.Q.value = 0.9;
      // Two slow flutters over one another, so it never beats in time.
      const flutter = ctx.createGain();
      flutter.gain.value = 1;
      for (const [f, d] of [[6.3, 0.16], [2.1, 0.22]]) {
        const o = ctx.createOscillator();
        o.frequency.value = f;
        const depth = ctx.createGain();
        depth.gain.value = d;
        o.connect(depth);
        depth.connect(flutter.gain);
        o.start();
      }
      const air = ctx.createBiquadFilter();
      air.type = "lowpass";
      air.frequency.value = 3000;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(band);
      band.connect(flutter);
      flutter.connect(air);
      air.connect(gain);
      gain.connect(pan);
      pan.connect(this.dry);
      const send = ctx.createGain();
      send.gain.value = 0.35;
      pan.connect(send);
      send.connect(this.reverbIn);
      src.start(0, 0.7);
      this.fireBed = { gain, pan, air, band };
    }
    const now = ctx.currentTime, p = this.place(t.x, t.y, t.z, 46), b = this.fireBed;
    b.gain.gain.setTargetAtTime(0.62 * t.level * p.gain * (0.7 + 0.5 * this.gust), now, 0.5);
    b.pan.pan.setTargetAtTime(p.pan, now, 0.3);
    b.air.frequency.setTargetAtTime(Math.min(4200, p.cutoff), now, 0.3);
    b.band.frequency.setTargetAtTime(300 + 260 * t.level + 160 * this.gust, now, 0.4);
    this.crackleDebt += t.level > 0 ? (3 + 24 * t.level) * dt * Math.min(1, p.gain * 1.6) : 0;
    for (let n = 0; this.crackleDebt >= 1 && n < 5; n++) {
      this.crackleDebt -= 1;
      const c = this.out(this.place(t.x + (Math.random() - 0.5) * 9, t.y + Math.random() * 3, t.z + (Math.random() - 0.5) * 9, 34), 0.2, 0.5);
      const at = c.t0 + Math.random() * 0.12;
      if (Math.random() < 0.14) {
        // A beam splitting.
        this.burstNoise(c.input, at, this.white, "bandpass", 700 + 700 * Math.random(), 1.6, 0.001, 0.05, 0.3 * (0.5 + t.level));
        this.tone(c.input, at, 240 + 120 * Math.random(), 150, 0.05, 0.001, 0.07, 0.14);
      } else this.burstNoise(c.input, at, this.white, "highpass", 1800 + 3600 * Math.random(), 0.8, 0.001, 0.004 + 0.012 * Math.random(), 0.09 + 0.16 * Math.random());
    }
    if (this.crackleDebt > 4) this.crackleDebt = 4;
  }

  /** Timber catches: a breath of air drawn in, and it goes up (size 0..1: a thatched roof, a fire shell's pitch). */
  whoomp(x: number, y: number, z: number, size: number) {
    if (!this.ctx) return;
    const s = Math.max(0.15, Math.min(1, size));
    const c = this.out(this.place(x, y, z, 34), 0.35, 2.4);
    this.sweptNoise(c.input, c.t0, this.brown, 260 + 900 * s, 130, 0.5 + 0.4 * s, 0.05 + 0.07 * (1 - s), 0.45 + 0.7 * s, 0.75 * s);
    this.burstNoise(c.input, c.t0 + 0.03, this.white, "bandpass", 900, 0.6, 0.08, 0.35, 0.16 * s);
    if (s > 0.6) this.tone(c.input, c.t0, 84, 40, 0.4, 0.01, 0.5, 0.5 * s, 1.5);
  }

  /** Water on burning timber: a slap, then steam. */
  hiss(x: number, y: number, z: number, out: boolean) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 26), 0.25, 2.2);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1300, 0.9, 0.001, 0.06, 0.26);
    this.burstNoise(c.input, c.t0 + 0.02, this.white, "highpass", 3000, 0.5, 0.03, out ? 1.3 : 0.55, out ? 0.32 : 0.2);
    if (out) this.burstNoise(c.input, c.t0 + 0.1, this.white, "bandpass", 5200, 0.8, 0.2, 1.0, 0.12);
  }

  /** A smoke shell breaks open: a dull thump, and it lies there hissing until it has made up its mind. */
  smokeShell(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 32), 0.35, 7);
    this.tone(c.input, c.t0, 92, 44, 0.16, 0.002, 0.24, 0.7);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 380, 0.7, 0.002, 0.3, 0.75);
    this.burstNoise(c.input, c.t0 + 0.02, this.white, "bandpass", 900, 0.8, 0.002, 0.12, 0.3);
    this.burstNoise(c.input, c.t0 + 0.12, this.white, "bandpass", 3400, 0.7, 0.35, 5.6, 0.16);
    this.burstNoise(c.input, c.t0 + 0.3, this.brown, "bandpass", 620, 0.9, 0.5, 4.6, 0.2);
  }

  /** A round shot skips off hard ground: a crack at the turf, and the ball away again, humming. */
  skip(x: number, y: number, z: number, strength: number) {
    if (!this.ctx) return;
    const s = Math.max(0.25, Math.min(1, strength));
    const c = this.out(this.place(x, y, z, 36), 0.35, 2);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 420, 0.8, 0.002, 0.13, 0.7 * s);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1500, 1.1, 0.001, 0.035, 0.4 * s);
    this.tone(c.input, c.t0, 128, 58, 0.09, 0.002, 0.13, 0.5 * s, 1.5);
    const f = 300 + 90 * s;
    this.tone(c.input, c.t0 + 0.02, f, f * 0.62, 0.7, 0.04, 0.55, 0.07 * s, 2);
    this.tone(c.input, c.t0 + 0.02, f * 1.52, f * 0.93, 0.7, 0.04, 0.4, 0.035 * s);
  }

  /** A blow on timber (a bridge, a gate leaf, a ladder): a hollow knock, splinters when it is hard. */
  woodHit(x: number, y: number, z: number, strength: number) {
    if (!this.ctx) return;
    const s = Math.max(0.12, Math.min(1, strength));
    const c = this.out(this.place(x, y, z, 24), 0.3, 1.6);
    const f = 190 + Math.random() * 50;
    this.tone(c.input, c.t0, f, f * 0.78, 0.06, 0.001, 0.14, 0.42 * s);
    this.tone(c.input, c.t0, f * 2.6, f * 2.3, 0.04, 0.001, 0.06, 0.2 * s);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 760 + Math.random() * 200, 2.2, 0.001, 0.08, 0.45 * s);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 420, 0.8, 0.002, 0.1, 0.35 * s);
    if (s > 0.45) {
      const n = 2 + Math.round(4 * s);
      for (let i = 0; i < n; i++) {
        const at = c.t0 + 0.015 + Math.random() * 0.18;
        this.burstNoise(c.input, at, this.white, "highpass", 2200 + Math.random() * 2000, 0.8, 0.001, 0.012 + Math.random() * 0.02, (0.06 + 0.08 * Math.random()) * s);
      }
    }
  }

  /** A shot into the ground: a dull thump and earth raining back. */
  earthHit(x: number, y: number, z: number, strength: number) {
    if (!this.ctx) return;
    const s = Math.max(0.12, Math.min(1, strength));
    const c = this.out(this.place(x, y, z, 30), 0.3, 2.2);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 260, 0.7, 0.004, 0.28, 0.75 * s);
    this.tone(c.input, c.t0, 72, 38, 0.16, 0.003, 0.22, 0.42 * s, 1.5);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1100, 0.9, 0.001, 0.04, 0.18 * s);
    const n = 5 + Math.round(10 * s);
    for (let i = 0; i < n; i++) {
      const u = Math.random();
      const at = c.t0 + 0.12 + 0.9 * u * u;
      this.burstNoise(c.input, at, this.white, "bandpass", 700 + 1600 * Math.random(), 1.2, 0.001, 0.018 + 0.02 * Math.random(), (0.03 + 0.05 * Math.random()) * s);
    }
  }

  /** Pikes meeting in a fight: shafts clacking, now and then iron on iron. */
  clash(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 16), 0.25, 1.2);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1050 + Math.random() * 450, 3, 0.001, 0.035, 0.28);
    const f = 360 + Math.random() * 140;
    this.tone(c.input, c.t0, f, f * 0.8, 0.03, 0.001, 0.05, 0.16);
    if (Math.random() < 0.4) {
      // A pike head on a helmet: a few inharmonic partials ringing briefly.
      const k = 1 + (Math.random() - 0.5) * 0.06;
      for (const p of [2150, 3420, 5170]) this.tone(c.input, c.t0 + 0.004, p * k, p * k * 0.995, 0.3, 0.001, 0.22, 0.035);
    }
  }

  /** One footfall on earth and gravel (marching ranks are many of these). */
  footstep(x: number, y: number, z: number, gain: number) {
    if (!this.ctx) return;
    const g = Math.max(0.05, Math.min(1, gain));
    const c = this.out(this.place(x, y, z, 12), 0.12, 0.5);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 340 + Math.random() * 120, 0.7, 0.003, 0.06, 0.32 * g);
    this.burstNoise(c.input, c.t0 + 0.004, this.white, "bandpass", 2300 + Math.random() * 1200, 1.4, 0.001, 0.022, 0.06 * g);
    // Now and then the kit: a helmet or a pike's iron knocking as he walks.
    if (Math.random() < 0.3) {
      const f = 2900 + Math.random() * 1400;
      this.tone(c.input, c.t0 + 0.02 + Math.random() * 0.05, f, f * 0.99, 0.08, 0.001, 0.07, 0.03 * g);
    }
  }

  /** A man shouting somewhere in the fighting: a rough vowel, heard far off. */
  shout(x: number, y: number, z: number, gain: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = this.out(this.place(x, y, z, 22), 0.6, 2);
    const vowels: Array<[number, number]> = [[730, 1090], [570, 840], [530, 1840], [640, 1190]];
    const [f1, f2] = vowels[Math.floor(Math.random() * vowels.length)];
    const f0 = 140 + Math.random() * 100;
    const len = 0.22 + Math.random() * 0.3;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(f0 * 1.08, c.t0);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.82, c.t0 + len);
    const g = ctx.createGain();
    this.envelope(g, c.t0, 0.035, len, 0.15 * Math.max(0, Math.min(1, gain)));
    for (const [f, q, w] of [[f1, 6, 1], [f2, 9, 0.6]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = q;
      const fg = ctx.createGain();
      fg.gain.value = w;
      osc.connect(bp);
      bp.connect(fg);
      fg.connect(g);
    }
    g.connect(c.input);
    osc.start(c.t0);
    osc.stop(c.t0 + len + 0.4);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1600, 1.5, 0.02, len * 0.6, 0.025 * gain);
  }

  /** A crow somewhere over the woods: two or three harsh caws. */
  crow(x: number, y: number, z: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = this.out(this.place(x, y, z, 45), 0.7, 3);
    const caws = 2 + Math.floor(Math.random() * 2);
    const base = 480 + Math.random() * 110;
    for (let k = 0; k < caws; k++) {
      const at = c.t0 + k * (0.32 + Math.random() * 0.14);
      const len = 0.14 + Math.random() * 0.06;
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(base * 1.12, at);
      osc.frequency.exponentialRampToValueAtTime(base * 0.86, at + len);
      const g = ctx.createGain();
      this.envelope(g, at, 0.012, len, 0.1);
      for (const [f, q] of [[1250, 3], [2500, 4]] as const) {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = f;
        bp.Q.value = q;
        osc.connect(bp);
        bp.connect(g);
      }
      g.connect(c.input);
      osc.start(at);
      osc.stop(at + len + 0.3);
      this.burstNoise(c.input, at, this.white, "bandpass", 1800, 2, 0.01, len, 0.05);
    }
  }

  /** Quiet interface sounds, not placed: taking another gun, a button, an order to the waves. */
  /** The mortar's charge going in while fire is held: a ratchet tick, higher as it fills (0 to 1). */
  /** Phase 5: an engine being made ready for the throw: stones tipped into the box, one on another; a rope wound tighter, groaning higher. */
  load(kind: "trebuchet" | "catapult", level: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.02, g = ctx.createGain();
    g.connect(this.dry);
    if (kind === "trebuchet") {
      g.gain.value = 0.3;
      const p = 210 + Math.random() * 120 + 60 * level;
      this.burstNoise(g, t0, this.white, "bandpass", 1300 + Math.random() * 900, 3, 0.001, 0.035, 0.5);
      this.tone(g, t0, p, p * 0.7, 0.05, 0.001, 0.07, 0.5, 1.2);
      this.burstNoise(g, t0 + 0.05 + Math.random() * 0.04, this.brown, "lowpass", 700, 0.8, 0.002, 0.08, 0.4);
    } else {
      g.gain.value = 0.2 + 0.16 * level;
      const p = 92 + 120 * level + Math.random() * 14;
      for (let k = 0; k < 4; k++) this.tone(g, t0 + k * 0.021, p * (1 + k * 0.03), p * 0.94, 0.02, 0.002, 0.026, 0.42, 3);
      this.burstNoise(g, t0, this.white, "bandpass", 700 + 900 * level, 5, 0.002, 0.07, 0.3);
    }
    this.later(g, t0 + 0.5);
  }

  /** Phase 5: an engine's pin is knocked out: the clink of it, and all that timber beginning to move. */
  pin(kind: "trebuchet" | "catapult", x: number, y: number, z: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = this.out(this.place(x, y, z, 34), 0.35, 5);
    this.tone(c.input, c.t0, 1750, 1690, 0.05, 0.001, 0.14, 0.24);
    this.tone(c.input, c.t0, 240, 150, 0.05, 0.001, 0.08, 0.6, 1.4);
    if (kind === "catapult") return;
    // Seventy tonnes going down, the axle taking it, the long arm coming up through the air.
    this.tone(c.input, c.t0 + 0.08, 62, 41, 1.6, 0.25, 1.9, 0.55, 2.6);
    for (let i = 0; i < 9; i++) {
      const at = c.t0 + 0.12 + i * 0.2 + Math.random() * 0.09, p = 120 + i * 9 + Math.random() * 30;
      for (let k = 0; k < 3; k++) this.tone(c.input, at + k * 0.024, p, p * 0.9, 0.025, 0.002, 0.034, 0.24, 3);
      this.burstNoise(c.input, at, this.brown, "bandpass", 420 + Math.random() * 300, 4, 0.01, 0.12, 0.26);
    }
    this.sweptNoise(c.input, c.t0 + 0.9, this.brown, 260, 900, 1.5, 1.2, 0.9, 0.5);
  }

  /** Phase 5: the gunner lets go of the sling: the cord runs through his hand. */
  slip() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01, g = ctx.createGain();
    g.gain.value = 0.35;
    g.connect(this.dry);
    this.burstNoise(g, t0, this.white, "bandpass", 3200, 1.6, 0.002, 0.06, 0.6);
    this.later(g, t0 + 0.3);
  }

  chargeTick(level: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.02;
    const g = ctx.createGain();
    g.gain.value = 0.22 + 0.18 * level;
    g.connect(this.dry);
    const f = 420 + 520 * level;
    this.tone(g, t0, f, f * 0.86, 0.018, 0.001, 0.028, 0.3);
    this.burstNoise(g, t0, this.white, "bandpass", 1800 + 1400 * level, 3, 0.001, 0.014, 0.35);
    this.later(g, t0 + 0.3);
  }

  ui(kind: "switch" | "click" | "order" | "page" | "stamp" | "field") {
    const ctx = this.ctx;
    if (!ctx) return;
    // A little ahead of the audio clock: very short envelopes scheduled too close to it can be lost.
    const t0 = ctx.currentTime + 0.02;
    const g = ctx.createGain();
    g.gain.value = { switch: 0.6, click: 0.4, order: 0.14, page: 0.5, stamp: 0.42, field: 0.2 }[kind];
    g.connect(this.dry);
    if (kind === "click") {
      this.burstNoise(g, t0, this.white, "bandpass", 2300, 3, 0.001, 0.022, 0.7);
      this.tone(g, t0, 880, 760, 0.02, 0.001, 0.035, 0.3);
    } else if (kind === "switch") {
      // Iron and timber: the gun's carriage taking the gunner's weight, a ratchet.
      this.tone(g, t0, 150, 92, 0.08, 0.002, 0.12, 0.5, 1.2);
      this.burstNoise(g, t0, this.white, "bandpass", 900, 2, 0.001, 0.06, 0.45);
      for (let k = 0; k < 3; k++) this.burstNoise(g, t0 + 0.07 + k * 0.03, this.white, "bandpass", 2600, 4, 0.001, 0.012, 0.3);
    } else if (kind === "page") {
      // A stiff sheet turned over: two brushes of air.
      this.burstNoise(g, t0, this.white, "bandpass", 3600, 0.7, 0.03, 0.1, 0.2);
      this.burstNoise(g, t0 + 0.07, this.white, "bandpass", 1900, 0.8, 0.02, 0.15, 0.16);
    } else if (kind === "stamp") {
      // A seal pressed home: a knock on the table, and the soft give of the wax.
      this.tone(g, t0, 132, 58, 0.06, 0.001, 0.17, 0.9, 1.4);
      this.burstNoise(g, t0, this.brown, "lowpass", 420, 0.7, 0.001, 0.1, 0.8);
      this.burstNoise(g, t0, this.white, "bandpass", 1250, 1.5, 0.001, 0.02, 0.22);
    } else if (kind === "field") {
      // The drums of the company: a short roll that lands on two heavy strokes.
      for (let k = 0; k < 9; k++) {
        const at = t0 + k * 0.062, l = 0.16 + k * 0.05;
        this.tone(g, at, 150, 96, 0.05, 0.001, 0.07, l, 1.2);
        this.burstNoise(g, at, this.white, "bandpass", 1700, 1.1, 0.001, 0.03, l * 0.4);
      }
      for (let k = 0; k < 2; k++) {
        const at = t0 + 0.6 + k * 0.34;
        this.tone(g, at, 88, 50, 0.14, 0.002, 0.42, 1, 1.7);
        this.burstNoise(g, at, this.brown, "lowpass", 300, 0.7, 0.002, 0.26, 0.8);
        this.burstNoise(g, at, this.white, "bandpass", 1500, 1, 0.001, 0.05, 0.2);
      }
    } else {
      // Two beats of a field drum: the order goes out.
      for (let k = 0; k < 2; k++) {
        const at = t0 + k * 0.17;
        this.tone(g, at, 96, 62, 0.12, 0.002, 0.2, 0.7, 1.6);
        this.burstNoise(g, at, this.brown, "lowpass", 320, 0.7, 0.002, 0.12, 0.5);
        this.burstNoise(g, at, this.white, "bandpass", 1900, 1.2, 0.001, 0.03, 0.12);
      }
    }
    this.later(g, t0 + (kind === "field" ? 2 : 1));
  }

  private beds: { stream: GainNode; streamBand: BiquadFilterNode; battle: GainNode; battlePan: StereoPannerNode; battleAir: BiquadFilterNode } | null = null;
  private bedTarget = { stream: 0, battle: 0, bx: 0, by: 2, bz: -75 };

  /**
   * Levels for the valley's continuous beds, from soundscape.ts: how close
   * the camera is to the stream (0..1), and how much fighting there is
   * (0..1) and where its middle is.
   */
  setBeds(stream: number, battle: number, bx: number, by: number, bz: number) {
    const b = this.bedTarget;
    b.stream = Math.max(0, Math.min(1, stream));
    b.battle = Math.max(0, Math.min(1, battle));
    b.bx = bx;
    b.by = by;
    b.bz = bz;
  }

  /** The stream's murmur and the low roar of a fight, eased towards their levels (from update()). */
  private updateBeds() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.beds) {
      // The stream: bright noise in a moving band, with a slow gurgle.
      const w = ctx.createBufferSource();
      w.buffer = this.white;
      w.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 1900;
      band.Q.value = 0.55;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 5200;
      const sg = ctx.createGain();
      sg.gain.value = 0;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.37;
      const depth = ctx.createGain();
      depth.gain.value = 420;
      lfo.connect(depth);
      depth.connect(band.frequency);
      w.connect(band);
      band.connect(lp);
      lp.connect(sg);
      sg.connect(this.dry);
      w.start(0, 1.3);
      lfo.start();
      // The fight: a low murmur of many men and much timber, placed where the fighting is.
      const b = ctx.createBufferSource();
      b.buffer = this.brown;
      b.loop = true;
      b.playbackRate.value = 1.6;
      const bb = ctx.createBiquadFilter();
      bb.type = "bandpass";
      bb.frequency.value = 520;
      bb.Q.value = 0.7;
      const air = ctx.createBiquadFilter();
      air.type = "lowpass";
      air.frequency.value = 3000;
      const bg = ctx.createGain();
      bg.gain.value = 0;
      const pan = ctx.createStereoPanner();
      b.connect(bb);
      bb.connect(air);
      air.connect(bg);
      bg.connect(pan);
      pan.connect(this.dry);
      const send = ctx.createGain();
      send.gain.value = 0.5;
      pan.connect(send);
      send.connect(this.reverbIn);
      b.start(0, 0.4);
      this.beds = { stream: sg, streamBand: band, battle: bg, battlePan: pan, battleAir: air };
    }
    const now = ctx.currentTime;
    const t = this.bedTarget;
    this.beds.stream.gain.setTargetAtTime(0.05 * t.stream * t.stream, now, 0.4);
    const p = this.place(t.bx, t.by, t.bz, 40);
    this.beds.battle.gain.setTargetAtTime(0.16 * t.battle * p.gain, now, 0.6);
    this.beds.battlePan.pan.setTargetAtTime(p.pan, now, 0.3);
    this.beds.battleAir.frequency.setTargetAtTime(Math.min(3000, p.cutoff), now, 0.3);
  }

  private grind: { gain: GainNode; band: BiquadFilterNode } | null = null;
  private creakDebt = 0;

  /**
   * The gun you ride turning on its carriage (not placed: it is under you):
   * a low grind that follows how fast it turns (`speed` 0..1 of its top
   * rate), heavier for heavier guns, with a timber creak now and then.
   */
  traverse(speed: number, heavy: number, dt: number) {
    const ctx = this.ctx;
    if (!ctx || this.paused) return;
    if (!this.grind) {
      const src = ctx.createBufferSource();
      src.buffer = this.brown;
      src.loop = true;
      src.playbackRate.value = 0.8;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 160;
      band.Q.value = 1.1;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(band);
      band.connect(gain);
      gain.connect(this.dry);
      src.start(0, 2.1);
      this.grind = { gain, band };
    }
    const k = Math.max(0, Math.min(1, speed));
    const now = ctx.currentTime;
    this.grind.gain.gain.setTargetAtTime(0.11 * k * (0.5 + 0.5 * heavy), now, k > 0.02 ? 0.05 : 0.12);
    this.grind.band.frequency.setTargetAtTime(110 + 170 * k + 60 * (1 - heavy), now, 0.08);
    this.creakDebt += k * dt * (0.8 + 1.6 * heavy);
    if (this.creakDebt >= 1) {
      this.creakDebt -= 1 + Math.random() * 0.8;
      const t0 = now + 0.01;
      const g = ctx.createGain();
      g.gain.value = 0.1 * (0.4 + 0.6 * k);
      g.connect(this.dry);
      const f = 380 + Math.random() * 260;
      this.burstNoise(g, t0, this.white, "bandpass", f * 1.8, 7, 0.02, 0.16, 0.5);
      this.tone(g, t0, f, f * 0.9, 0.18, 0.02, 0.16, 0.25);
      this.later(g, t0 + 0.6);
    }
  }

  /** The crew at work partway through a reload, at the gun you ride: swab and rammer, a shell let down, the chain laid in. */
  reloadWork(kind: WeaponKind) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    g.connect(this.dry);
    if (kind === "trebuchet" || kind === "catapult") {
      // The winch: a pawl falling into its wheel, tooth after tooth, and the rope taking the strain.
      const n = kind === "trebuchet" ? 14 : 8;
      for (let i = 0; i < n; i++) {
        const at = t0 + i * 0.13 + Math.random() * 0.02;
        this.burstNoise(g, at, this.white, "bandpass", 1500 + (i % 3) * 200, 4, 0.001, 0.02, 0.45);
        this.tone(g, at, 210 - i * 3, 150, 0.02, 0.001, 0.04, 0.4, 1.4);
        if (i % 4 === 0) for (let k = 0; k < 3; k++) this.tone(g, at + 0.04 + k * 0.026, 104 + i * 4, 96, 0.02, 0.002, 0.03, 0.35, 3);
      }
      this.later(g, t0 + n * 0.13 + 0.5);
      return;
    }
    if (kind === "springald" || kind === "harpoon") {
      // 5.5: the crank, and its pawl tooth after tooth: quick while the sinew is slack, and slower as it takes the strain.
      const big = kind === "harpoon", n = big ? 15 : 13, k = big ? 0.72 : 1;
      let at = t0;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        this.burstNoise(g, at, this.white, "bandpass", (1900 - 420 * u) * k, 5, 0.001, 0.016, 0.36 + 0.14 * u);
        this.tone(g, at, (300 - 70 * u) * k, 205 * k, 0.02, 0.001, 0.035, 0.24 + 0.16 * u, 1.3);
        if (i % 4 === 2) this.hemp(g, at + 0.03, (40 + 34 * u) * k, (52 + 40 * u) * k, 560 + 420 * u, 0.1 + 0.05 * u, 0.5);
        at += (big ? 0.14 + 0.1 * u : 0.115 + 0.075 * u) * (0.94 + 0.12 * Math.random());
      }
      this.later(g, at + 0.6);
      return;
    }
    if (kind === "bombard") {
      // The stone comes up on its tackle, is swung in, grates along the iron and goes home.
      for (let i = 0; i < 8; i++) {
        const at = t0 + i * 0.12 + Math.random() * 0.02;
        this.burstNoise(g, at, this.white, "bandpass", 1300 + (i % 2) * 260, 4, 0.001, 0.02, 0.4);
        if (i % 3 === 0) for (let k = 0; k < 3; k++) this.tone(g, at + 0.04 + k * 0.026, 96 + i * 3, 88, 0.02, 0.002, 0.03, 0.35, 3);
      }
      this.burstNoise(g, t0 + 1.05, this.brown, "bandpass", 260, 1.1, 0.2, 0.8, 0.75);
      this.tone(g, t0 + 2.0, 78, 46, 0.12, 0.004, 0.34, 0.9, 1.8);
      this.burstNoise(g, t0 + 2.0, this.white, "bandpass", 700, 1.5, 0.002, 0.09, 0.3);
      this.later(g, t0 + 2.9);
      return;
    }
    if (kind === "mortar") {
      // A heavy shell lowered into the barrel: iron on iron, then a dull seat.
      for (const p of [1180, 1730, 2650]) this.tone(g, t0, p, p * 0.99, 0.4, 0.002, 0.35, 0.12);
      this.burstNoise(g, t0, this.white, "bandpass", 1500, 2, 0.002, 0.08, 0.35);
      this.tone(g, t0 + 0.42, 110, 70, 0.1, 0.004, 0.18, 0.6, 1.4);
      this.burstNoise(g, t0 + 0.42, this.brown, "lowpass", 380, 0.7, 0.004, 0.14, 0.5);
    } else if (kind === "chainShot") {
      // The chain laid in: a rattle of links.
      for (let i = 0; i < 9; i++) {
        const at = t0 + i * 0.045 + Math.random() * 0.02;
        this.burstNoise(g, at, this.white, "bandpass", 2600 + Math.random() * 1600, 5, 0.001, 0.02, 0.22);
      }
      this.tone(g, t0 + 0.5, 130, 90, 0.08, 0.003, 0.14, 0.45, 1.2);
    } else {
      // The swab and the rammer: a bristly scrape, then two firm pushes home.
      const scrape = kind === "swivel" ? 0.22 : 0.42;
      this.burstNoise(g, t0, this.white, "bandpass", 2100, 1.2, 0.08, scrape, 0.22);
      this.burstNoise(g, t0, this.brown, "lowpass", 700, 0.8, 0.06, scrape, 0.2);
      for (let i = 0; i < 2; i++) {
        const at = t0 + scrape + 0.12 + i * 0.28;
        this.tone(g, at, 150, 100, 0.06, 0.003, 0.1, 0.5, 1.2);
        this.burstNoise(g, at, this.white, "bandpass", 900, 2, 0.002, 0.05, 0.25);
      }
    }
    this.later(g, t0 + 1.5);
  }

  // --- M6: the battle's shape (marching, fighting, building, repairs, alarms) -----------

  /** One struck skin of a drum into `to` (a tabor when small, a war drum when `low`). */
  private skin(to: AudioNode, t0: number, level: number, low = false) {
    const f = low ? 62 : 118;
    this.tone(to, t0, f * 1.6, f, 0.07, 0.002, low ? 0.4 : 0.16, 0.6 * level, 2);
    this.burstNoise(to, t0, this.brown, "lowpass", low ? 320 : 600, 0.7, 0.002, 0.1, 0.4 * level);
    if (!low) this.burstNoise(to, t0, this.white, "bandpass", 1900, 1.6, 0.001, 0.04, 0.18 * level);
  }

  /** A wave sets out: a short drum flourish at its gate (a rolling run into two heavy strokes). */
  drumFlourish(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 45), 0.5, 3);
    for (let i = 0; i < 5; i++) this.skin(c.input, c.t0 + i * 0.085, 0.22 + 0.06 * i);
    this.skin(c.input, c.t0 + 0.55, 0.5, true);
    this.skin(c.input, c.t0 + 0.9, 0.55, true);
  }

  /** 3.2: fire for effect is ordered: a drum roll that swells over the salvo's 1.5 s, ending on one heavy stroke, at your own castle. */
  salvoRoll(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 45), 0.6, 3);
    for (let i = 0; i < 14; i++) this.skin(c.input, c.t0 + i * 0.07, 0.16 + 0.025 * i);
    this.skin(c.input, c.t0 + 1.05, 0.5, true);
  }

  /** The enemy's horn call from their gate: it keeps a floor of loudness so it carries to your walls. */
  hornCall(x: number, y: number, z: number, floor: number) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 50);
    p.gain = Math.max(floor, p.gain);
    p.cutoff = Math.max(2500, p.cutoff);
    const c = this.out(p, 0.6, 5);
    this.hornNote(c.t0, 98, 2.2, 0.12, c.input);
    this.hornNote(c.t0, 103.6, 2.2, 0.1, c.input);
    this.hornNote(c.t0 + 0.5, 73.4, 1.8, 0.07, c.input);
  }

  /** A tabor beat at the pace of a marching group (heard to about 60 m); `accent` marks the first of each pair. */
  marchDrum(x: number, y: number, z: number, accent: boolean) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 30);
    if (p.dist > 75) return;
    p.gain *= Math.min(1, (75 - p.dist) / 30);
    const c = this.out(p, 0.2, 1);
    this.skin(c.input, c.t0, accent ? 0.42 : 0.26);
  }

  /** A man knocked down cries out: short, a different voice and pitch each time. */
  cry(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 25), 0.5, 1.5);
    const f0 = 230 + Math.random() * 230;
    const len = 0.2 + Math.random() * 0.22;
    this.vowel(c.input, c.t0, f0 * 1.1, f0 * 0.65, len, Math.random(), 0.3);
  }

  /** A voice: a sawtooth through two formants; `v` (0..1) picks the vowel. */
  private vowel(to: AudioNode, t0: number, f0: number, f1: number, len: number, v: number, peak: number) {
    const ctx = this.ctx!;
    const vowels: Array<[number, number]> = [[730, 1090], [570, 840], [530, 1840], [640, 1190], [850, 1220]];
    const [a, b] = vowels[Math.min(vowels.length - 1, Math.floor(v * vowels.length))];
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + len);
    const g = ctx.createGain();
    this.envelope(g, t0, 0.025, len, peak);
    for (const [f, q, w] of [[a, 6, 1], [b, 9, 0.6]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = q;
      const fg = ctx.createGain();
      fg.gain.value = w;
      osc.connect(bp);
      bp.connect(fg);
      fg.connect(g);
    }
    g.connect(to);
    osc.start(t0);
    osc.stop(t0 + len + 0.3);
  }

  /** A body hitting the ground a moment after it is struck: a dull fall, cloth and a rattle of kit (not the ball's thud). */
  bodyFall(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 14);
    p.delay += 0.2 + Math.random() * 0.15;
    const c = this.out(p, 0.15, 1.2);
    this.tone(c.input, c.t0, 70, 44, 0.12, 0.004, 0.2, 0.3, 1.2);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 300, 0.7, 0.004, 0.2, 0.4);
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.burstNoise(c.input, c.t0 + 0.02 + i * 0.035 + Math.random() * 0.02, this.white, "bandpass", 2200 + Math.random() * 1800, 3, 0.001, 0.04, 0.07);
  }

  /** The chain shot's chain going through a rank: a swish. */
  swish(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 25), 0.3, 1);
    this.sweptNoise(c.input, c.t0, this.white, 500, 3800, 0.14, 0.03, 0.22, 0.3);
    this.tone(c.input, c.t0, 420, 900, 0.14, 0.02, 0.18, 0.06);
  }

  /** A blow of a ram or axe on a gate leaf: a heavy timber boom with the creak of the bands. */
  gateBoom(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 35), 0.4, 2.5);
    this.tone(c.input, c.t0, 92, 38, 0.3, 0.003, 0.55, 0.55, 2);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 300, 0.7, 0.003, 0.5, 0.5);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 700, 1.3, 0.001, 0.08, 0.3);
    this.sweptNoise(c.input, c.t0 + 0.05, this.white, 1100, 400, 0.5, 0.1, 0.5, 0.05);
    for (let i = 0; i < 3; i++) this.burstNoise(c.input, c.t0 + 0.03 + Math.random() * 0.15, this.white, "highpass", 2400, 0.8, 0.001, 0.02, 0.06);
  }

  /** Two lines meeting: a ragged war cry of several men and a swell of noise under it. */
  warCry(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 40), 0.6, 3);
    for (let i = 0; i < 5; i++) {
      const f0 = 150 + Math.random() * 130;
      this.vowel(c.input, c.t0 + i * 0.05 + Math.random() * 0.06, f0 * 1.15, f0 * 0.9, 0.7 + Math.random() * 0.5, Math.random(), 0.17);
    }
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 700, 0.7, 0.3, 0.9, 0.22);
  }

  /** Coins and a first mallet: a build or a buy has gone through (the mallet where it will stand). */
  purchase(x: number, y: number, z: number) {
    if (!this.ctx) return;
    this.coin(8);
    this.knock(x, y, z, 0.22);
  }

  /** A saw and a rasp at a rising building's plot: two strokes, quiet. */
  saw(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 20), 0.2, 1);
    const f = 1500 + Math.random() * 500;
    this.burstNoise(c.input, c.t0, this.white, "bandpass", f, 1.4, 0.07, 0.17, 0.2);
    this.burstNoise(c.input, c.t0 + 0.24, this.white, "bandpass", f * 0.85, 1.4, 0.05, 0.15, 0.16);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 500, 0.8, 0.05, 0.2, 0.08);
  }

  /** A building knocked out of working: a timber crash and splinters. */
  crash(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 40), 0.4, 3);
    this.tone(c.input, c.t0, 84, 40, 0.3, 0.004, 0.6, 0.45, 2);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 420, 0.7, 0.004, 0.9, 0.45);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 600, 1.1, 0.001, 0.14, 0.3);
    for (let i = 0; i < 5; i++) {
      const at = c.t0 + 0.05 + Math.random() * 0.7;
      this.burstNoise(c.input, at, this.white, "bandpass", 300 + Math.random() * 500, 1.6, 0.001, 0.05, 0.14 + 0.12 * Math.random());
    }
    for (let i = 0; i < 12; i++) {
      const u = Math.random();
      this.burstNoise(c.input, c.t0 + 0.04 + 1.1 * u * u, this.white, "highpass", 2400 + Math.random() * 2400, 0.8, 0.001, 0.012 + Math.random() * 0.02, 0.05 + 0.07 * Math.random());
    }
  }

  /** The rope and pulley of the gin pole as a stone is lifted, for `seconds`. */
  creak(x: number, y: number, z: number, seconds: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = this.out(this.place(x, y, z, 16), 0.15, seconds + 0.5);
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(110, c.t0);
    osc.frequency.linearRampToValueAtTime(150, c.t0 + seconds);
    const wob = ctx.createOscillator();
    wob.frequency.value = 6 + Math.random() * 3;
    const depth = ctx.createGain();
    depth.gain.value = 22;
    wob.connect(depth);
    depth.connect(osc.frequency);
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 650;
    bp.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, c.t0);
    g.gain.linearRampToValueAtTime(0.1, c.t0 + 0.2);
    g.gain.setValueAtTime(0.1, c.t0 + seconds - 0.25);
    g.gain.linearRampToValueAtTime(0, c.t0 + seconds);
    osc.connect(bp);
    bp.connect(g);
    g.connect(c.input);
    osc.start(c.t0);
    wob.start(c.t0);
    osc.stop(c.t0 + seconds + 0.05);
    wob.stop(c.t0 + seconds + 0.05);
    // The pulley's squeak and the rope drawing over wood.
    this.tone(c.input, c.t0 + 0.1, 1350, 1750, seconds * 0.8, 0.2, seconds * 0.6, 0.012);
    this.sweptNoise(c.input, c.t0, this.white, 1800, 700, seconds, 0.2, seconds * 0.7, 0.03);
  }

  // --- powder (3.3) ------------------------------------------------------------------

  /** You pulled the trigger of a gun with no powder in its box: a flint snapping on an empty pan, a dry tock under it (not placed). */
  dryClick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.02;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    g.connect(this.dry);
    this.burstNoise(g, t0, this.white, "bandpass", 3200, 4, 0.0008, 0.012, 0.6);
    this.tone(g, t0, 1900, 1500, 0.01, 0.0008, 0.02, 0.2);
    this.tone(g, t0 + 0.018, 190, 120, 0.04, 0.001, 0.07, 0.35);
    this.later(g, t0 + 0.5);
  }

  /** A keg drawn up to a gun on its rope: a short quiet creak and the rope over wood. */
  hoist(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 12), 0.12, 1.8);
    this.sweptNoise(c.input, c.t0, this.white, 1500, 650, 1.1, 0.15, 0.9, 0.025);
    this.tone(c.input, c.t0 + 0.05, 1250, 1600, 0.9, 0.15, 0.7, 0.008);
    this.tone(c.input, c.t0 + 0.2, 240, 190, 0.8, 0.1, 0.6, 0.05);
  }

  /** A keg set down in a gun's box: a soft wooden thud. */
  kegSet(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 14), 0.2, 1.2);
    this.tone(c.input, c.t0, 150, 88, 0.07, 0.002, 0.16, 0.4);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 380, 0.8, 0.002, 0.12, 0.45);
    this.burstNoise(c.input, c.t0 + 0.02, this.white, "bandpass", 650, 2, 0.001, 0.04, 0.12);
  }

  /** A Powder Mill goes up: a keg's burst, but heavier and with the mill's timbers in it. */
  millBlow(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 70);
    const c = this.out(p, 0.4 + 0.3 * Math.min(1, p.dist / 150), 4);
    this.burstNoise(c.input, c.t0, this.white, "highpass", 500, 0.7, 0.001, 0.12, 0.8);
    this.sweptNoise(c.input, c.t0, this.brown, 1400, 140, 0.8, 0.004, 1.5, 0.9);
    this.tone(c.input, c.t0, 70, 30, 0.8, 0.004, 1.2, 0.9, 3);
    this.burstNoise(c.input, c.t0 + 0.05, this.brown, "lowpass", 110, 0.7, 0.05, 2.4, 0.5);
    for (let i = 0; i < 10; i++) this.burstNoise(c.input, c.t0 + 0.15 + Math.random() * 1.2, this.white, "bandpass", 500 + Math.random() * 1500, 1.5, 0.001, 0.02 + Math.random() * 0.04, 0.08 + Math.random() * 0.08);
  }

  /**
   * A magazine blows with its whole stock: the loudest sound in the game, heard across the valley (it falls off
   * little with distance, and the air takes less of its low end): a crack, a long low boom and a rumble that rolls on.
   * `size` is 0 to 1, the share of a full magazine that went up.
   */
  magazineBlow(x: number, y: number, z: number, size = 1) {
    if (!this.ctx) return;
    const l = this.ear;
    const dx = x - l.x, dy = y - l.y, dz = z - l.z;
    const dist = Math.hypot(dx, dy, dz);
    const side = dist > 0.01 ? (dx * l.rx + dy * l.ry + dz * l.rz) / dist : 0;
    const k = 0.55 + 0.45 * Math.max(0, Math.min(1, size));
    const p: Placed = { delay: dist / SPEED_OF_SOUND, gain: 1 / (1 + dist / 700), pan: Math.max(-1, Math.min(1, side)) * 0.5, cutoff: 600 + 19000 * Math.exp(-dist / 260), dist };
    const c = this.out(p, 0.55, 12);
    this.burstNoise(c.input, c.t0, this.white, "highpass", 350, 0.7, 0.001, 0.22, 0.9 * k);
    this.sweptNoise(c.input, c.t0, this.brown, 1200, 90, 1.6, 0.004, 3.2, 1.0 * k);
    this.tone(c.input, c.t0, 52, 20, 2.2, 0.004, 3.4, 1.0 * k, 3);
    this.tone(c.input, c.t0 + 0.015, 38, 18, 2.6, 0.012, 3.8, 0.7 * k, 3);
    this.tone(c.input, c.t0, 120, 55, 0.4, 0.002, 0.7, 0.8 * k);
    // The rumble: brown noise under a lowpass that rolls on for seconds, and the valley answering.
    this.burstNoise(c.input, c.t0 + 0.1, this.brown, "lowpass", 90, 0.7, 0.2, 7.5, 0.7 * k, 0.8);
    this.sweptNoise(c.input, c.t0 + 0.8, this.brown, 400, 80, 3.5, 0.6, 5, 0.3 * k, 0.8);
    for (let i = 0; i < 40; i++) {
      const u = Math.random();
      this.burstNoise(c.input, c.t0 + 0.4 + 4.5 * u * u, this.white, "bandpass", 500 + 2200 * Math.random(), 1.5, 0.001, 0.01 + 0.04 * Math.random(), (0.04 + 0.12 * Math.random()) * (1 - 0.6 * u) * k);
    }
  }

  /**
   * 3.4: a keep or a tower giving way, in the half second before it falls: a low groan of stone under load, and grit
   * trickling (placed where the structure is, carrying far: the low end hardly fades).
   */
  structureGroan(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 60);
    const c = this.out(p, 0.3 + 0.3 * Math.min(1, p.dist / 150), 1.6);
    this.sweptNoise(c.input, c.t0, this.brown, 260, 90, 0.9, 0.05, 0.9, 0.7);
    this.tone(c.input, c.t0, 64, 52, 0.6, 0.12, 0.9, 0.55, 2);
    this.tone(c.input, c.t0 + 0.1, 92, 70, 0.35, 0.1, 0.7, 0.25);
    for (let i = 0; i < 6; i++) this.burstNoise(c.input, c.t0 + 0.1 + Math.random() * 0.8, this.white, "bandpass", 1500 + Math.random() * 2000, 2, 0.001, 0.015, 0.05);
  }

  /** 3.4: the part above the cut begins to lean: a deep creak of masonry shearing, long and slow. */
  structureCreak(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const p = this.place(x, y, z, 80);
    const c = this.out(p, 0.35 + 0.3 * Math.min(1, p.dist / 160), 3.2);
    this.sweptNoise(c.input, c.t0, this.brown, 420, 70, 1.0, 0.1, 2.4, 0.8);
    this.tone(c.input, c.t0, 55, 38, 1.6, 0.2, 2.4, 0.7, 2);
    this.tone(c.input, c.t0 + 0.2, 130, 96, 0.5, 0.15, 1.6, 0.18);
    for (let i = 0; i < 8; i++) this.burstNoise(c.input, c.t0 + 0.2 + Math.random() * 1.6, this.white, "bandpass", 700 + Math.random() * 1800, 3, 0.001, 0.02, 0.07);
  }

  /**
   * 3.4: a structure's stones let go: the rush of stone and a ground shock, a deep boom heard across the valley and a
   * rumble that rolls on (a keep: size 1; a tower less). Not as loud as a magazine, but longer in the stone.
   */
  structureFall(x: number, y: number, z: number, size = 1) {
    if (!this.ctx) return;
    const l = this.ear;
    const dx = x - l.x, dy = y - l.y, dz = z - l.z;
    const dist = Math.hypot(dx, dy, dz);
    const side = dist > 0.01 ? (dx * l.rx + dy * l.ry + dz * l.rz) / dist : 0;
    const k = 0.5 + 0.5 * Math.max(0, Math.min(1, size));
    const p: Placed = { delay: dist / SPEED_OF_SOUND, gain: 1 / (1 + dist / 500), pan: Math.max(-1, Math.min(1, side)) * 0.5, cutoff: 700 + 19000 * Math.exp(-dist / 300), dist };
    const c = this.out(p, 0.5, 9);
    // The rush: tumbling stone, a long falling noise with a hundred knocks in it.
    this.sweptNoise(c.input, c.t0, this.white, 3000, 300, 0.8, 0.02, 2.2, 0.45 * k);
    this.sweptNoise(c.input, c.t0, this.brown, 900, 120, 1.0, 0.03, 2.8, 0.8 * k);
    // The ground shock: a low boom.
    this.tone(c.input, c.t0 + 0.05, 58, 22, 1.6, 0.005, 2.6, 1.0 * k, 3);
    this.tone(c.input, c.t0 + 0.1, 90, 40, 0.5, 0.004, 1.0, 0.7 * k);
    this.burstNoise(c.input, c.t0 + 0.08, this.brown, "lowpass", 100, 0.7, 0.05, 3.5, 0.7 * k, 0.8);
    for (let i = 0; i < 30; i++) {
      const u = Math.random();
      this.burstNoise(c.input, c.t0 + 0.1 + 2.6 * u * u, this.white, "bandpass", 300 + 2400 * Math.random(), 1.6, 0.001, 0.01 + 0.04 * Math.random(), (0.05 + 0.12 * Math.random()) * (1 - 0.5 * u) * k);
    }
  }

  // --- giants (5.4) -------------------------------------------------------------------

  /** A foot of his comes down: felt before it is heard, and all the stone above it settles. */
  giantStep(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 58), 0.28, 2.2);
    this.tone(c.input, c.t0, 60, 25, 0.24, 0.004, 0.5, 0.8, 2.2);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 190, 0.7, 0.004, 0.4, 0.7);
    this.burstNoise(c.input, c.t0 + 0.015, this.white, "bandpass", 640, 0.9, 0.002, 0.08, 0.12);
    for (let i = 0; i < 6; i++) {
      const u = Math.random();
      this.burstNoise(c.input, c.t0 + 0.05 + 0.5 * u, this.white, "bandpass", 500 + 1700 * Math.random(), 1.6, 0.001, 0.012 + 0.025 * Math.random(), 0.03 + 0.05 * Math.random());
    }
  }

  /** A ball meets him: stone on stone, a crack and bits falling a long way. */
  giantHit(x: number, y: number, z: number, strength: number) {
    if (!this.ctx) return;
    const s = Math.max(0.25, Math.min(1, strength)), c = this.out(this.place(x, y, z, 60), 0.35, 2.6);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1900, 0.8, 0.001, 0.05, 0.5 * s);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 620, 0.8, 0.002, 0.3, 0.7 * s);
    this.tone(c.input, c.t0, 130, 58, 0.12, 0.002, 0.3, 0.5 * s, 2);
    for (let i = 0; i < 12; i++) {
      const u = Math.random();
      this.burstNoise(c.input, c.t0 + 0.12 + 1.5 * u * u, this.white, "bandpass", 700 + 2200 * Math.random(), 2, 0.001, 0.012 + 0.02 * Math.random(), (0.05 + 0.08 * Math.random()) * s);
    }
  }

  /** What he has to say: as he gets up, when he is hurt, when a leg gives, as he goes down. A quarry clearing its throat. */
  giantVoice(x: number, y: number, z: number, mood: "wake" | "hurt" | "kneel" | "fall") {
    const ctx = this.ctx;
    if (!ctx) return;
    const [f0, f1, f2, len, level] = { wake: [44, 63, 47, 3, 0.42], hurt: [76, 88, 58, 1.2, 0.4], kneel: [70, 78, 43, 2.1, 0.46], fall: [80, 66, 27, 3.4, 0.6] }[mood];
    const p = this.place(x, y, z, 85), c = this.out(p, 0.35 + 0.25 * Math.min(1, p.dist / 150), len + 1.6);
    const g = ctx.createGain();
    this.envelope(g, c.t0, len * 0.18, len * 0.85, level);
    // Two throats a little apart, one mouth that opens and shuts again.
    for (const [k, w] of [[1, 1], [1.013, 0.8], [0.5, 0.7]] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f0 * k, c.t0);
      osc.frequency.linearRampToValueAtTime(f1 * k, c.t0 + len * 0.35);
      osc.frequency.linearRampToValueAtTime(f2 * k, c.t0 + len);
      for (const [a, b, q, v] of [[150, 330, 3, 1], [420, 760, 5, 0.34]] as const) {
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.Q.value = q;
        bp.frequency.setValueAtTime(a, c.t0);
        bp.frequency.linearRampToValueAtTime(b, c.t0 + len * 0.4);
        bp.frequency.linearRampToValueAtTime(a, c.t0 + len);
        const fg = ctx.createGain();
        fg.gain.value = v * w;
        osc.connect(bp);
        bp.connect(fg);
        fg.connect(g);
      }
      osc.start(c.t0);
      osc.stop(c.t0 + len + 0.6);
    }
    g.connect(c.input);
    this.sweptNoise(c.input, c.t0, this.brown, 300, 90, len * 0.8, len * 0.2, len * 0.8, 0.35 * level);
    for (let i = 0; i < 9; i++) this.burstNoise(c.input, c.t0 + Math.random() * len, this.white, "bandpass", 400 + 1400 * Math.random(), 3, 0.001, 0.02, 0.05 * level);
  }

  // --- rope and spring (5.5) ---------------------------------------------------------------
  // Two engines that make no noise but their own: timber, sinew and hemp. And one voice that lasts: a rope with something on
  // the end of it. Under a tenth of what it bears it says nothing. From there on it hums, higher the harder it is pulled, as
  // anything does that one tunes; the hemp creaks, now and then and then close together; every tooth of the winch plucks it,
  // and the teeth come slower the heavier it goes. Past what it bears it sings over the hum and its strands go, one dry crack
  // each. At the far end something else works loose meanwhile, and that is heard from there.

  /** A heavy string struck: bright at first, then only what is deep in it, and a little sharp until it settles. */
  private twang(to: AudioNode, t0: number, f: number, bright: number, decay: number, peak: number) {
    const ctx = this.ctx!, g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 2;
    lp.frequency.setValueAtTime(Math.max(bright, f * 2), t0);
    // (Not down to its deepest note: a laptop has none so deep, and would hear nothing of it.)
    lp.frequency.exponentialRampToValueAtTime(Math.max(230, f * 3), t0 + decay * 0.6);
    this.envelope(g, t0, 0.002, decay, peak);
    lp.connect(g);
    g.connect(to);
    for (const [k, w] of [[1, 0.62], [1.008, 0.38]] as const) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(f * k * 1.06, t0);
      o.frequency.exponentialRampToValueAtTime(f * k, t0 + decay * 0.25);
      a.gain.value = w;
      o.connect(a);
      a.connect(lp);
      o.start(t0);
      o.stop(t0 + decay + 0.06);
    }
  }

  /** Something that gives a hair's breadth and catches again, so many times a second: a creak of hemp or oak, a nail drawn. `body` is what it sounds in. */
  private hemp(to: AudioNode, t0: number, from: number, till: number, body: number, len: number, peak: number) {
    const ctx = this.ctx!, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "sawtooth";
    // (It never catches twice at the same pace.)
    const pace = new Float32Array(10);
    for (let i = 0; i < pace.length; i++) pace[i] = (from + ((till - from) * i) / (pace.length - 1)) * (0.86 + 0.28 * Math.random());
    osc.frequency.setValueCurveAtTime(pace, t0, len);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + len * 0.25);
    g.gain.linearRampToValueAtTime(peak * 0.7, t0 + len * 0.7);
    g.gain.linearRampToValueAtTime(0, t0 + len);
    for (const [k, q, w] of [[1, 5, 1], [2.3, 7, 0.75], [4.2, 6, 0.4]] as const) {
      const bp = ctx.createBiquadFilter(), a = ctx.createGain();
      bp.type = "bandpass";
      bp.frequency.value = Math.min(9000, body * k);
      bp.Q.value = q;
      a.gain.value = w;
      osc.connect(bp);
      bp.connect(a);
      a.connect(g);
    }
    g.connect(to);
    osc.start(t0);
    osc.stop(t0 + len + 0.02);
  }

  /** A shaft of ash with its point in something: it swings to and fro, so many times a second, until it has had enough. */
  private shiver(to: AudioNode, t0: number, rate: number, body: number, decay: number, peak: number) {
    const ctx = this.ctx!, osc = ctx.createOscillator(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(rate * 1.12, t0);
    osc.frequency.linearRampToValueAtTime(rate, t0 + decay);
    bp.type = "bandpass";
    bp.Q.value = 3.5;
    bp.frequency.setValueAtTime(body * 1.5, t0);
    bp.frequency.exponentialRampToValueAtTime(body, t0 + decay * 0.5);
    this.envelope(g, t0, 0.006, decay, peak);
    osc.connect(bp);
    bp.connect(g);
    g.connect(to);
    osc.start(t0);
    osc.stop(t0 + decay + 0.06);
  }

  /** A bolt past the ear: a short hiss that drops as it goes (`near` 0 to 1: a hand's breadth). */
  boltPast(x: number, y: number, z: number, near: number) {
    if (!this.ctx) return;
    const n = Math.max(0, Math.min(1, near)), p = this.place(x, y, z, 14);
    p.delay = 0;
    const c = this.out(p, 0.08, 0.7);
    this.sweptNoise(c.input, c.t0, this.white, 8500, 1500, 0.17, 0.03, 0.16, 0.07 + 0.14 * n);
    this.burstNoise(c.input, c.t0 + 0.01, this.white, "bandpass", 4200, 1.4, 0.03, 0.08, 0.08 + 0.17 * n);
  }

  /** A bolt goes home; or a harpoon's dart (`big`), which weighs four times as much. */
  boltHome(into: Stuff, x: number, y: number, z: number, big = false) {
    if (!this.ctx) return;
    const l = big ? 0.78 : 0.5, f = big ? 0.7 : 1, d = big ? 1.5 : 1;
    const c = this.out(this.place(x, y, z, big ? 38 : 28), 0.3, 2.6), to = c.input, t0 = c.t0;
    if (into === "turf") {
      // A thud, and it stands there shivering.
      this.burstNoise(to, t0, this.brown, "lowpass", 360 * f, 0.8, 0.002, 0.14 * d, 0.85 * l);
      this.tone(to, t0, 124 * f, 60 * f, 0.08, 0.002, 0.16 * d, 0.55 * l, 1.5);
      this.burstNoise(to, t0, this.white, "bandpass", 1300, 0.9, 0.001, 0.03, 0.18 * l);
      this.shiver(to, t0 + 0.012, 31 * f, 290 * f, 0.6 * d, 1.1 * l);
    } else if (into === "wood" || into === "gate") {
      // A knock that rings: the log it is in has a note, and the shaft another.
      this.burstNoise(to, t0, this.white, "bandpass", 900 * f, 2, 0.001, 0.055, 0.7 * l);
      this.burstNoise(to, t0, this.brown, "lowpass", 480, 0.8, 0.002, 0.11 * d, 0.5 * l);
      this.tone(to, t0, 268 * f, 210 * f, 0.05, 0.001, 0.13 * d, 0.6 * l, 1.3);
      this.tone(to, t0 + 0.002, 642 * f, 630 * f, 0.1, 0.001, 0.34 * d, 0.15 * l);
      this.tone(to, t0 + 0.002, 1015 * f, 1004 * f, 0.1, 0.001, 0.2 * d, 0.07 * l);
      if (into === "gate") this.tone(to, t0, 92, 46, 0.2, 0.003, 0.45, 0.5 * l, 2);
      this.shiver(to, t0 + 0.01, 45 * f, 520 * f, 0.7 * d, 0.95 * l);
      for (let i = 0; i < 4; i++) this.burstNoise(to, t0 + 0.02 + Math.random() * 0.16, this.white, "highpass", 2300 + Math.random() * 2000, 0.8, 0.001, 0.014, 0.1 * l);
    } else if (into === "iron") {
      // Iron on iron, and not a clean note in it.
      for (const [p, a, t] of [[512, 0.23, 0.42], [797, 0.16, 0.34], [1283, 0.1, 0.26], [2310, 0.05, 0.18]] as const) this.tone(to, t0, p * f, p * f * 0.985, 0.2, 0.001, t * d, a * l);
      this.burstNoise(to, t0, this.white, "bandpass", 1900, 1.2, 0.001, 0.06, 0.6 * l);
      this.burstNoise(to, t0, this.brown, "lowpass", 620, 0.8, 0.002, 0.14, 0.5 * l);
    } else {
      // Stone: a crack, a chip or two, the point's own short ring. (A giant is stone with more behind it.)
      this.burstNoise(to, t0, this.white, "highpass", 1700, 0.7, 0.0008, 0.026, 0.7 * l);
      this.burstNoise(to, t0, this.white, "bandpass", 2500 * f, 1.5, 0.001, 0.05, 0.6 * l);
      this.burstNoise(to, t0, this.brown, "lowpass", 560, 0.8, 0.002, 0.1 * d, 0.55 * l);
      this.tone(to, t0, 1300 * f, 800 * f, 0.03, 0.001, 0.045, 0.32 * l);
      this.tone(to, t0 + 0.002, 3080, 3060, 0.1, 0.001, 0.16, 0.06 * l);
      this.tone(to, t0 + 0.002, 4520, 4490, 0.1, 0.001, 0.1, 0.035 * l);
      if (into === "giant") this.tone(to, t0, 132, 56, 0.14, 0.002, 0.34, 0.6 * l, 2);
      else this.shiver(to, t0 + 0.01, 54 * f, 760 * f, 0.26 * d, 0.5 * l);
      for (let i = 0; i < 6; i++) {
        const u = Math.random();
        this.burstNoise(to, t0 + 0.05 + 0.6 * u * u, this.white, "bandpass", 1300 + 2200 * Math.random(), 2, 0.001, 0.008 + 0.014 * Math.random(), (0.07 + 0.1 * Math.random()) * l);
      }
    }
  }

  /** Through a man: dull, and then he is not there any more. */
  boltMan(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 22), 0.18, 1.2);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 430, 0.8, 0.002, 0.12, 0.8);
    this.tone(c.input, c.t0, 112, 60, 0.08, 0.002, 0.13, 0.5, 1.3);
    this.burstNoise(c.input, c.t0 + 0.004, this.white, "bandpass", 1050, 0.9, 0.002, 0.045, 0.2);
    // Cloth and a pair of boots, going away.
    this.sweptNoise(c.input, c.t0 + 0.05, this.brown, 1300, 260, 0.26, 0.06, 0.26, 0.42);
  }

  /** A giant pulls his foot off the nail: ash goes, and what was stuck to it. */
  boltOut(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 44), 0.35, 2);
    this.hemp(c.input, c.t0, 60, 120, 480, 0.26, 0.9);
    this.burstNoise(c.input, c.t0 + 0.24, this.white, "bandpass", 1250, 1.2, 0.001, 0.045, 0.8);
    this.tone(c.input, c.t0 + 0.24, 230, 120, 0.05, 0.001, 0.12, 0.6, 1.5);
    this.burstNoise(c.input, c.t0 + 0.25, this.brown, "lowpass", 420, 0.8, 0.004, 0.3, 0.6);
    for (let i = 0; i < 6; i++) this.burstNoise(c.input, c.t0 + 0.26 + Math.random() * 0.4, this.white, "highpass", 2200 + Math.random() * 2200, 0.8, 0.001, 0.016, 0.12);
  }

  /** A hook with a rope to it, thrown over a parapet: iron on the edge, and somebody's weight on the hemp. Or it is thrown off again. */
  hook(x: number, y: number, z: number, up: boolean) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 24), 0.35, 1.6), iron = up ? 1 : 0.5;
    for (const [p, a, d] of [[1460, 0.07, 0.2], [2270, 0.05, 0.15], [3390, 0.025, 0.1]] as const) this.tone(c.input, c.t0, p, p * 0.99, 0.1, 0.001, d, a * iron);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 2100, 1.6, 0.001, 0.03, 0.2 * iron);
    if (up) {
      // It drags along the edge until it has hold.
      this.sweptNoise(c.input, c.t0 + 0.05, this.white, 3200, 900, 0.16, 0.02, 0.15, 0.1);
      this.burstNoise(c.input, c.t0 + 0.21, this.white, "bandpass", 1500, 2.5, 0.001, 0.03, 0.2);
      this.hemp(c.input, c.t0 + 0.34, 46, 72, 600, 0.2, 0.26);
    }
    this.burstNoise(c.input, c.t0 + (up ? 0.26 : 0.3), this.brown, "lowpass", 560, 0.8, 0.004, 0.13, 0.42);
  }

  /** Where a rope passes nearest to the ear: it is heard from there. */
  private beside(a: V3, b: V3): V3 {
    const e = this.ear, x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2];
    const u = Math.max(0, Math.min(1, ((e.x - a[0]) * x + (e.y - a[1]) * y + (e.z - a[2]) * z) / (x * x + y * y + z * z + 1e-6)));
    return [a[0] + x * u, a[1] + y * u, a[2] + z * u];
  }

  private ropes = new Map<number, Rope>();

  /** A harpoon's rope as it is now (`id`: the engine's place). Said every frame for as long as it is out; what is not said again falls silent. */
  rope(id: number, now: RopeNow) {
    if (!this.ctx) return;
    let r = this.ropes.get(id);
    if (!r) this.ropes.set(id, (r = this.makeRope(now)));
    r.now = now;
    r.fed = true;
  }

  private makeRope(now: RopeNow): Rope {
    const ctx = this.ctx!, t0 = ctx.currentTime, v = this.makeVoice("rope", 0.16);
    v.shape.gain.value = 1;
    const sources: AudioScheduledSourceNode[] = [];
    const gain = (x: number, to: AudioNode | AudioParam): GainNode => {
      const g = ctx.createGain();
      g.gain.value = x;
      if (to instanceof AudioParam) g.connect(to);
      else g.connect(to);
      return g;
    };
    const band = (q: number, to: AudioNode): BiquadFilterNode => {
      const b = ctx.createBiquadFilter();
      b.type = "bandpass";
      b.Q.value = q;
      b.frequency.value = 120;
      noise.connect(b);
      b.connect(to);
      return b;
    };
    const note = (type: OscillatorType, f: number, to: AudioNode): OscillatorNode => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.connect(to);
      o.start(t0);
      sources.push(o);
      return o;
    };
    const noise = ctx.createBufferSource();
    noise.buffer = this.white;
    noise.loop = true;
    noise.start(t0, Math.random() * 2);
    sources.push(noise);
    const f = ropeNote(now.strain);
    // The hum is wind in the rigging: noise that only the rope's own notes get through, and under it the plain notes, so that it has a pitch.
    const hum = gain(0, v.shape);
    const bands = ([[1, 11], [2, 8], [3, 4.6], [4, 2.6], [6, 1.6]] as const).map(([k, w]) => ({ k, node: band(24, gain(w, hum)) }));
    const sing = gain(0, v.shape), tremble = gain(1, sing);
    const notes = ([[1, 0.26, hum], [2.006, 0.17, hum], [3.01, 0.06, hum], [5, 0.5, tremble], [5.035, 0.5, tremble], [7.52, 0.16, tremble]] as const).map(([k, w, to]) => ({ k, node: note("sine", f * k, gain(w, to)) }));
    // Over the guide: a hiss of hemp, and a beat in it for every turn of the drum.
    const run = gain(0, v.shape), beat = gain(0.55, run), runBand = band(1.1, beat);
    const turn = note("triangle", 17, gain(0.45, beat.gain));
    return { v, now, was: now, fed: true, hum, bands, notes, sing, tremble, run, runBand, turn, sources, moves: 0, running: 0, creakIn: 0.3, pawl: 1, wound: 0, bumpIn: 0.2 };
  }

  /** Every rope there is, once a frame (from update()). */
  private updateRopes(dt: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [id, r] of this.ropes) {
      const { v } = r;
      if (!r.fed) {
        v.level.gain.cancelScheduledValues(now);
        v.level.gain.setTargetAtTime(0, now, 0.03);
        for (const s of r.sources) s.stop(now + 0.25);
        this.later(v.level, now + 0.3);
        this.ropes.delete(id);
        continue;
      }
      r.fed = false;
      const n = r.now, was = r.was, p = this.place(...this.beside(n.from, n.to), n.ours ? 30 : 20);
      if (!n.ours) p.gain *= 0.4;
      this.moveVoice(v, p, now);

      const pulls = n.does === "fast" || n.does === "drag", s = pulls ? n.strain : 0, heard = Math.max(0, (s - ROPE_SPEAKS) / (1 - ROPE_SPEAKS)), f = ropeNote(s, n.gone);
      // How fast it changes: a rope that is held speaks low, one that is wound or let go speaks up.
      if (dt > 0) r.moves += (Math.min(1, Math.abs(s - (was.does === n.does ? was.strain : s)) / dt / 0.12) - r.moves) * Math.min(1, dt * 5);
      const lively = 0.35 + 0.65 * r.moves;
      r.hum.gain.setTargetAtTime(0.45 * Math.pow(heard, 0.9) * lively, now, s > 0 ? 0.09 : 0.05);
      if (heard > 0) {
        // (With strands gone it is not quite in tune with itself.)
        for (const b of r.bands) {
          b.node.frequency.setTargetAtTime(f * b.k * (1 + 0.02 * n.gone * (b.k - 1)), now, 0.05);
          b.node.Q.setTargetAtTime(16 + 26 * heard, now, 0.2);
        }
        for (const o of r.notes) o.node.frequency.setTargetAtTime(f * o.k * (1 - 0.014 * n.gone * (o.k - 1)), now, 0.05);
      }
      // Near what it bears, and over it: the thin note on top, which shakes the more the less of it is left.
      const edge = Math.max(0, Math.min(1, (s - (ROPE_EDGE - 0.05)) / 0.22));
      r.sing.gain.setTargetAtTime(0.045 * edge * (0.5 + 0.5 * lively), now, 0.1);
      r.tremble.gain.setTargetAtTime(1 - (0.25 + 0.5 * n.gone) * edge * Math.random(), now, 0.025);

      // Running out, or coming home. The more rope there is off the drum the thinner it is, and the faster it turns: out, the whirr rises, and back again it slows.
      const out = n.does === "out", back = n.does === "back", turns = (out ? CAST : LINE.back) / (2 * Math.PI * (0.5 - 0.2 * Math.min(1, n.length / LINE.rope)));
      r.running = out ? r.running + dt : 0;
      const grown = 1 - Math.exp(-r.running / 0.8);
      r.run.gain.setTargetAtTime(out ? 0.3 + 0.3 * grown : back ? 0.24 : 0, now, out || back ? 0.05 : 0.008);
      if (out || back) {
        r.runBand.frequency.setTargetAtTime(out ? 620 + 1900 * grown : 900, now, 0.05);
        r.turn.frequency.setTargetAtTime(turns, now, 0.05);
      }
      // (Coming home, the pawl skips over its teeth.)
      r.pawl += dt;
      if (back && r.pawl > 1 / turns) {
        r.pawl = 0;
        this.burstNoise(v.shape, now + 0.008, this.white, "bandpass", 1350 + 260 * Math.random(), 4, 0.001, 0.014, 0.34);
        this.tone(v.shape, now + 0.008, 215, 150, 0.015, 0.001, 0.03, 0.16);
      }
      // It bites, and the rope is stopped: the guide takes the jerk.
      if (was.does === "out" && pulls) {
        this.tone(v.shape, now + 0.008, 138, 78, 0.06, 0.002, 0.13, 0.42, 1.8);
        this.twang(v.shape, now + 0.01, 64, 900, 0.36, 0.26);
      }

      if (pulls) this.ropeWorks(r, dt, now, s, heard, f);
      r.was = n;
    }
  }

  /** What is heard of a rope one piece at a time: the winch's teeth, the hemp, its strands, and what works loose at the far end. */
  private ropeWorks(r: Rope, dt: number, now: number, s: number, heard: number, f: number) {
    const n = r.now, was = r.was, to = r.v.shape, [ax, ay, az] = n.from, [bx, by, bz] = n.to;
    // The winch. Every tooth plucks the rope as well: that is the note one winds by.
    r.wound += Math.max(0, was.length - n.length);
    if (r.wound >= TOOTH && r.pawl >= PAWL) {
      r.wound = Math.min(TOOTH * 0.5, r.wound - TOOTH);
      r.pawl = 0;
      const p = this.place(ax, ay, az, 18);
      if (p.dist < 120) {
        const c = this.out(p, 0.14, 0.9), at = c.t0 + Math.random() * 0.006;
        this.burstNoise(c.input, at, this.white, "bandpass", 1750 - 520 * s, 4, 0.001, 0.02, 0.17 + 0.12 * s);
        this.tone(c.input, at, 236 - 70 * s, 142, 0.02, 0.001, 0.045, 0.13 + 0.15 * s, 1.4);
        if (heard > 0) this.twang(c.input, at + 0.006, f, 620 + 1500 * s, 0.46 - 0.14 * s, 0.09 + 0.22 * heard);
      }
    }
    // The hemp: the harder it is pulled the closer together, and livelier while it is stretched than while it is held. Now and then the engine's own timber.
    if (heard > 0) {
      r.creakIn -= dt * (0.9 + 13 * Math.pow(heard, 1.7)) * (0.35 + 0.65 * r.moves);
      for (let k = 0; r.creakIn <= 0 && k < 3; k++) {
        r.creakIn += 0.6 + 0.8 * Math.random();
        const eases = s < was.strain, a = (34 + 46 * heard) * (0.9 + 0.25 * Math.random()), b = a * (eases ? 0.66 : 1.3), at = now + 0.008 + 0.03 * k + Math.random() * 0.02, loud = (0.22 + 0.24 * heard) * (0.6 + 0.5 * Math.random());
        if (s > 0.45 && Math.random() < 0.2) this.hemp(to, at, 20, eases ? 15 : 27, 240 + 60 * Math.random(), 0.3, 1.1 * loud);
        else this.hemp(to, at, a, b, 430 + 640 * heard + 130 * Math.random(), (0.2 - 0.11 * heard) * (0.75 + 0.5 * Math.random()), loud);
      }
    } else r.creakIn = Math.min(r.creakIn, 0.25);
    // Its strands.
    if (Math.floor(n.gone * STRANDS) > Math.floor(was.gone * STRANDS) && n.gone < 1) {
      const p = this.place(ax, ay, az, n.ours ? 34 : 24), c = this.out(p, 0.4, 1.4);
      this.burstNoise(c.input, c.t0, this.white, "highpass", 2100, 0.8, 0.0005, 0.013, 0.68);
      this.burstNoise(c.input, c.t0, this.white, "bandpass", 1250, 1.8, 0.0008, 0.034, 0.47);
      this.tone(c.input, c.t0, 1900, 640, 0.014, 0.0006, 0.03, 0.28);
      this.twang(c.input, c.t0 + 0.003, f * 3.1, 2600, 0.26, 0.2);
    }
    // At the far end.
    if (n.does === "fast" && Math.floor(n.loose * 7) > Math.floor(was.loose * 7)) this.worksLoose(n.into, bx, by, bz, n.loose);
    if (n.does === "drag" && n.into !== "man") {
      r.bumpIn -= dt;
      if (r.bumpIn <= 0) {
        r.bumpIn = 0.16 + 0.2 * Math.random();
        const wood = n.into === "wood" || n.into === "gate", c = this.out(this.place(bx, by, bz, 24), 0.2, 0.8);
        this.burstNoise(c.input, c.t0, this.brown, "lowpass", wood ? 700 : 480, 0.8, 0.02, 0.16, 0.55);
        this.burstNoise(c.input, c.t0 + Math.random() * 0.06, this.white, "bandpass", (wood ? 420 : 1100) + 600 * Math.random(), 2, 0.001, 0.03, 0.22);
      }
    }
  }

  /** What a dart has hold of gives a little more: grit out of a joint, a nail in oak, a bed bolt. */
  private worksLoose(into: Stuff, x: number, y: number, z: number, loose: number) {
    if (into === "giant" || into === "turf" || into === "man") return;
    const c = this.out(this.place(x, y, z, 40), 0.3, 1.4), l = 0.5 + 0.5 * loose;
    if (into === "stone") {
      this.sweptNoise(c.input, c.t0, this.white, 2100, 420, 0.16, 0.012, 0.17, 0.42 * l);
      this.tone(c.input, c.t0, 92, 64, 0.1, 0.006, 0.15, 0.4 * l, 1.5);
      for (let i = 0; i < 4; i++) this.burstNoise(c.input, c.t0 + 0.03 + 0.4 * Math.random(), this.white, "bandpass", 1500 + 1900 * Math.random(), 2, 0.001, 0.012, 0.16 * l);
      return;
    }
    // (Nails and bolts come out of oak with a squeal, and the oak has something to say as well.)
    const iron = into === "iron";
    this.hemp(c.input, c.t0, iron ? 96 : 70, iron ? 150 : 128, iron ? 980 : 720, 0.2 + 0.08 * Math.random(), 1.5 * l);
    this.burstNoise(c.input, c.t0 + 0.15, this.white, "bandpass", 820, 1.8, 0.001, 0.045, 0.5 * l);
    this.tone(c.input, c.t0 + 0.15, 190, 126, 0.04, 0.001, 0.09, 0.45 * l, 1.4);
  }

  /** Nothing pulls at a rope any more: its note falls away, and it comes down on the grass. */
  private slack(from: V3, hard: number) {
    const c = this.out(this.place(from[0], from[1], from[2], 30), 0.28, 2), f = ropeNote(hard), k = 0.5 + 0.5 * hard;
    this.tone(c.input, c.t0, f * 2.2, f * 0.7, 0.2, 0.002, 0.3, 0.6 * k, 2);
    this.twang(c.input, c.t0, f, 1900, 0.42, 0.6 * k);
    // The frame sits back in its stakes.
    this.tone(c.input, c.t0 + 0.05, 92, 50, 0.1, 0.002, 0.2, 0.5 * k, 1.8);
    const at = c.t0 + 0.2 + 0.06 * Math.random();
    this.burstNoise(c.input, at, this.brown, "lowpass", 640, 0.8, 0.004, 0.17, 0.75 * k);
    this.burstNoise(c.input, at, this.white, "bandpass", 1350, 0.8, 0.002, 0.05, 0.3 * k);
  }

  /**
   * What a rope had hold of has given: a stone and its neighbours out of a wall, a gate's leaf off its hinges, a gun off its bed, a
   * piece out of a giant. Heard at (x, y, z); and at the engine, `from`, the rope goes slack (`hard`: how hard it was pulled).
   */
  ropeGives(into: Stuff, x: number, y: number, z: number, from: V3 | null, hard: number) {
    if (!this.ctx) return;
    if (from) this.slack(from, hard);
    // (It carries: it is what one was winding for.)
    const c = this.out(this.place(x, y, z, 84), 0.42, 4), to = c.input, t0 = c.t0;
    if (into === "gate" || into === "iron") {
      // Iron and oak: the nails squeal, the straps go, the timber splits along them, and something heavy is on its way down.
      const gun = into === "iron";
      this.hemp(to, t0, 150, 330, 1250, 0.3, 0.84);
      this.hemp(to, t0 + 0.13, 120, 260, 1700, 0.32, 0.62);
      for (const [p, a, d] of [[743, 0.21, 0.2], [1187, 0.15, 0.16], [1930, 0.09, 0.12]] as const) this.tone(to, t0 + 0.26, p, p * 0.72, 0.12, 0.001, d, a);
      for (let i = 0; i < 9; i++) this.burstNoise(to, t0 + 0.05 + 0.42 * Math.random(), this.white, "bandpass", 600 + 1500 * Math.random(), 1.6, 0.001, 0.02 + 0.03 * Math.random(), 0.24 + 0.24 * Math.random());
      this.tone(to, t0 + 0.3, 168, 84, 0.1, 0.002, 0.2, 0.7, 2);
      // The leaf goes over in its gateway; a gun has further to fall, and is not made of oak.
      const down = t0 + (gun ? 1.05 : 0.72);
      this.tone(to, down, gun ? 84 : 76, 38, 0.3, 0.003, 0.5, 0.95, 2.2);
      this.burstNoise(to, down, this.brown, "lowpass", 400, 0.7, 0.003, 0.5, 0.9);
      if (gun) for (const [p, a, d] of [[262, 0.4, 0.7], [397, 0.32, 0.55], [661, 0.22, 0.4], [1043, 0.13, 0.3]] as const) this.tone(to, down, p, p * 0.985, 0.3, 0.001, d, a);
      else for (let i = 0; i < 5; i++) this.burstNoise(to, down + 0.02 + 0.3 * Math.random(), this.white, "bandpass", 380 + 700 * Math.random(), 1.5, 0.001, 0.06, 0.34);
      return;
    }
    if (into === "wood") {
      // A log and its neighbours: a crack along the grain, and then they knock against each other all the way.
      this.burstNoise(to, t0, this.white, "bandpass", 1150, 1.2, 0.001, 0.04, 0.95);
      this.burstNoise(to, t0 + 0.02, this.white, "bandpass", 620, 1.4, 0.001, 0.09, 0.75);
      this.tone(to, t0, 212, 112, 0.06, 0.001, 0.16, 0.7, 1.8);
      for (let i = 0; i < 8; i++) this.burstNoise(to, t0 + 0.02 + 0.3 * Math.random(), this.white, "highpass", 2200 + 2200 * Math.random(), 0.8, 0.001, 0.018, 0.16);
      for (let i = 0; i < 7; i++) {
        const at = t0 + 0.28 + 1.3 * Math.pow(Math.random(), 1.4), p = 118 + 90 * Math.random();
        this.tone(to, at, p * 1.2, p, 0.03, 0.001, 0.13, 0.42, 1.4);
        this.burstNoise(to, at, this.white, "bandpass", 420 + 380 * Math.random(), 2, 0.001, 0.05, 0.34);
      }
      return;
    }
    if (into === "turf" || into === "man") return;
    // Stone: a crack, the rush of what stood on it, and the last of them a good while after.
    this.burstNoise(to, t0, this.white, "bandpass", 1650, 0.9, 0.001, 0.055, 1.0);
    this.burstNoise(to, t0, this.brown, "lowpass", 720, 0.8, 0.002, 0.2, 0.8);
    this.tone(to, t0, 152, 60, 0.14, 0.001, 0.3, 0.8, 2.2);
    this.sweptNoise(to, t0 + 0.06, this.white, 2500, 360, 0.5, 0.04, 0.75, 0.42);
    this.sweptNoise(to, t0 + 0.06, this.brown, 900, 150, 0.8, 0.05, 1.1, 0.85);
    for (let i = 0; i < 16; i++) {
      const u = Math.random(), big = i < 5;
      this.burstNoise(to, t0 + 0.1 + 1.5 * u * u, this.white, "bandpass", big ? 420 + 420 * Math.random() : 1100 + 2100 * Math.random(), 1.5, 0.001, big ? 0.06 : 0.02, (big ? 0.42 : 0.2) * (1 - 0.5 * u));
    }
  }

  /** The rope has parted: a whip past the ear, what was in it into the frame, and a groan of everybody who had his shoulder to the bar. */
  ropeParts(from: V3, ours: boolean, hard: number) {
    if (!this.ctx) return;
    const home = this.place(from[0], from[1], from[2], 34);
    // (Ours comes back over whoever stands at the engine. Anywhere else it is a crack where it happens.)
    const near = ours && home.dist < 14, side = Math.random() < 0.5 ? -1 : 1;
    const a = this.out(near ? { delay: 0, gain: 1, pan: 0.72 * side, cutoff: 19000, dist: 2 } : home, 0.45, 2.5);
    this.burstNoise(a.input, a.t0, this.white, "highpass", 2300, 0.7, 0.0004, 0.018, 1.1);
    this.burstNoise(a.input, a.t0, this.white, "bandpass", 1400, 1.1, 0.0008, 0.055, 0.8);
    this.tone(a.input, a.t0, 700, 140, 0.05, 0.0006, 0.08, 0.55);
    this.sweptNoise(a.input, a.t0 + 0.004, this.white, 9000, 900, 0.13, 0.002, 0.16, 0.5);
    const b = this.out(near ? { delay: 0.05, gain: 0.9, pan: -0.72 * side, cutoff: 15000, dist: 3 } : home, 0.25, 1.5);
    this.sweptNoise(b.input, b.t0, this.white, 6500, 420, 0.26, 0.03, 0.26, 0.4);
    // The frame has it all at once.
    const c = this.out(home, 0.38, 4), k = 0.6 + 0.4 * hard;
    this.tone(c.input, c.t0, 98, 36, 0.22, 0.002, 0.42, 1.0 * k, 2.4);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 440, 0.8, 0.002, 0.34, 0.85 * k);
    this.burstNoise(c.input, c.t0 + 0.01, this.white, "bandpass", 720, 1.4, 0.001, 0.08, 0.5 * k);
    this.twang(c.input, c.t0 + 0.004, 47, 1000, 0.8, 0.45 * k);
    // The rest of it comes down on the grass.
    this.burstNoise(c.input, c.t0 + 0.4, this.brown, "lowpass", 720, 0.8, 0.01, 0.24, 0.6);
    this.burstNoise(c.input, c.t0 + 0.4, this.white, "bandpass", 1450, 0.7, 0.02, 0.13, 0.2);
    // Four men who had been leaning on something.
    for (let i = 0; i < 4; i++) {
      const f0 = 104 + 46 * Math.random();
      this.vowel(c.input, c.t0 + 0.34 + 0.34 * Math.random(), f0 * 1.12, f0 * 0.72, 0.7 + 0.5 * Math.random(), i % 2 ? 0.25 : 0.05, 0.13);
    }
  }

  /** Somebody has cut it, or a burst has: a chop, and it is only a rope in the grass. */
  ropeCut(from: V3, to: V3, hard: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(...this.beside(from, to), 34), 0.3, 1.5);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 1850, 1.3, 0.0008, 0.03, 0.7);
    this.burstNoise(c.input, c.t0, this.white, "highpass", 2800, 0.8, 0.0006, 0.012, 0.45);
    this.tone(c.input, c.t0, 360, 150, 0.04, 0.001, 0.08, 0.45);
    this.slack(from, Math.max(0.25, hard));
  }

  /** He goes over with the rope in him: it sings, higher than it ever did, and then there is nothing to sing about. */
  ropeSings(from: V3, hard: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = this.out(this.place(from[0], from[1], from[2], 36), 0.5, 4), f = ropeNote(Math.max(0.5, hard)), g = ctx.createGain();
    g.gain.setValueAtTime(0, c.t0);
    g.gain.linearRampToValueAtTime(0.07, c.t0 + 0.12);
    g.gain.setValueAtTime(0.07, c.t0 + 0.5);
    g.gain.setTargetAtTime(0, c.t0 + 0.5, 0.42);
    g.connect(c.input);
    for (const [k, w] of [[2, 1], [2.02, 0.7], [5, 0.34], [5.04, 0.3]] as const) {
      const o = ctx.createOscillator(), a = ctx.createGain();
      o.type = k < 3 ? "triangle" : "sine";
      o.frequency.setValueAtTime(f * k, c.t0);
      o.frequency.exponentialRampToValueAtTime(f * k * 2.1, c.t0 + 0.45);
      o.frequency.exponentialRampToValueAtTime(f * k * 0.34, c.t0 + 2.2);
      a.gain.value = w;
      o.connect(a);
      a.connect(g);
      o.start(c.t0);
      o.stop(c.t0 + 2.6);
    }
    this.sweptNoise(c.input, c.t0 + 0.1, this.white, 1400, 300, 1.4, 0.3, 1.2, 0.12);
  }

  /** The end of the rope comes up over the guide: the drum is pegged, and the iron laid down. */
  drumHome(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 26), 0.25, 1.8);
    this.tone(c.input, c.t0, 130, 74, 0.08, 0.002, 0.2, 0.44, 1.6);
    this.burstNoise(c.input, c.t0, this.brown, "lowpass", 540, 0.8, 0.002, 0.15, 0.44);
    this.burstNoise(c.input, c.t0, this.white, "bandpass", 900, 2, 0.001, 0.05, 0.36);
    this.burstNoise(c.input, c.t0 + 0.13, this.white, "bandpass", 1650, 4, 0.001, 0.022, 0.5);
    this.tone(c.input, c.t0 + 0.13, 220, 148, 0.02, 0.001, 0.05, 0.4, 1.4);
    for (const [p, a] of [[642, 0.1], [1013, 0.08], [1735, 0.05]] as const) this.tone(c.input, c.t0 + 0.25, p, p * 0.99, 0.1, 0.001, 0.2, a);
  }

  /** One short stroke of a bell for an alarm (not placed). */
  private alarmStrike(f: number, level: number, at: number) {
    if (!this.ctx) return;
    const c = this.out({ delay: at, gain: 1, pan: 0, cutoff: 12000, dist: 8 }, 0.35, 2);
    for (const [r, l, d] of [[1, 0.6, 1.1], [1.19, 0.3, 0.8], [1.5, 0.2, 0.6], [2, 0.25, 0.5], [2.66, 0.1, 0.3]] as const) {
      this.tone(c.input, c.t0, f * r, f * r * 0.999, d, 0.002, d, l * level);
    }
    this.burstNoise(c.input, c.t0, this.white, "bandpass", f * 4, 2, 0.001, 0.03, 0.2 * level);
  }

  /** Short alarms for your own castle, quiet but distinct (not placed). */
  alarm(kind: "gate" | "ladder" | "keg") {
    if (!this.ctx) return;
    if (kind === "gate") {
      this.alarmStrike(150, 0.26, 0);
      this.alarmStrike(150, 0.26, 0.5);
    } else if (kind === "ladder") {
      this.alarmStrike(640, 0.32, 0);
      const e = this.ear;
      this.shout(e.x + e.fx * 3, e.y, e.z + e.fz * 3, 1);
    } else {
      const c = this.out({ delay: 0, gain: 1, pan: 0, cutoff: 12000, dist: 8 }, 0.2, 1);
      this.tone(c.input, c.t0, 2700, 3500, 0.16, 0.004, 0.2, 0.1);
      this.tone(c.input, c.t0 + 0.22, 2700, 3500, 0.16, 0.004, 0.2, 0.1);
    }
  }

  private tramp: { gain: GainNode; pan: StereoPannerNode; air: BiquadFilterNode } | null = null;
  private trampTarget = { level: 0, x: 0, y: 0, z: 0 };

  /** The bed of marching men's tramp: `level` 0..1 from how many march near you, placed where they are. */
  setTramp(level: number, x: number, y: number, z: number) {
    const t = this.trampTarget;
    t.level = Math.max(0, Math.min(1, level));
    t.x = x;
    t.y = y;
    t.z = z;
  }

  // ---- 5.2: the pay road ----

  private wheels: { gain: GainNode; pan: StereoPannerNode; air: BiquadFilterNode } | null = null;
  private wheelTarget = { level: 0, x: 0, y: 0, z: 0 };
  private axleIn = 0;

  /** The nearest wagon on the move, 0 to 1 by its pace (0: none near). */
  setWheels(level: number, x: number, y: number, z: number) {
    const t = this.wheelTarget;
    t.level = Math.max(0, Math.min(1, level));
    if (level > 0) Object.assign(t, { x, y, z });
  }

  /** Iron tyres on a stony road, and a dry axle that complains once a turn. */
  private updateWheels(dt: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = this.wheelTarget;
    if (!this.wheels) {
      if (t.level <= 0) return;
      const src = ctx.createBufferSource();
      src.buffer = this.brown;
      src.loop = true;
      src.playbackRate.value = 1.5;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 260;
      band.Q.value = 0.7;
      // The road's stones, never in time with one another.
      const jolt = ctx.createGain();
      jolt.gain.value = 0.7;
      for (const [f, d] of [[7.7, 0.22], [4.3, 0.2]]) {
        const o = ctx.createOscillator();
        o.type = "triangle";
        o.frequency.value = f;
        const depth = ctx.createGain();
        depth.gain.value = d;
        o.connect(depth);
        depth.connect(jolt.gain);
        o.start();
      }
      const air = ctx.createBiquadFilter();
      air.type = "lowpass";
      air.frequency.value = 2000;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(band);
      band.connect(jolt);
      jolt.connect(air);
      air.connect(gain);
      gain.connect(pan);
      pan.connect(this.dry);
      src.start(0, 1.3);
      this.wheels = { gain, pan, air };
    }
    const p = this.place(t.x, t.y, t.z, 16), now = ctx.currentTime;
    this.wheels.gain.gain.setTargetAtTime(0.5 * t.level * p.gain * p.gain, now, 0.4);
    this.wheels.pan.pan.setTargetAtTime(p.pan, now, 0.3);
    this.wheels.air.frequency.setTargetAtTime(Math.min(2600, p.cutoff), now, 0.3);
    this.axleIn -= dt * t.level;
    if (t.level > 0.2 && this.axleIn <= 0) {
      this.axleIn = 1.5 + 0.7 * Math.random();
      if (p.dist < 70) {
        const c = this.out(this.place(t.x, t.y, t.z, 14), 0.2, 1), f = 520 + 90 * Math.random();
        this.tone(c.input, c.t0, f, f * 1.22, 0.24, 0.08, 0.3, 0.035);
        this.tone(c.input, c.t0 + 0.02, f * 2.01, f * 2.4, 0.22, 0.08, 0.26, 0.018);
      }
    }
  }

  /** An ox that has had enough. */
  low(x: number, y: number, z: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const c = this.out(this.place(x, y, z, 34), 0.5, 3), len = 0.9 + 0.5 * Math.random(), f0 = 92 + 24 * Math.random();
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(f0 * 0.86, c.t0);
    osc.frequency.linearRampToValueAtTime(f0 * 1.16, c.t0 + len * 0.45);
    osc.frequency.linearRampToValueAtTime(f0 * 0.78, c.t0 + len);
    const g = ctx.createGain();
    this.envelope(g, c.t0, 0.14, len, 0.2);
    // A closed mouth that opens.
    for (const [a, b, q, w] of [[240, 420, 5, 1], [620, 880, 8, 0.4]] as const) {
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = q;
      bp.frequency.setValueAtTime(a, c.t0);
      bp.frequency.linearRampToValueAtTime(b, c.t0 + len * 0.5);
      bp.frequency.linearRampToValueAtTime(a, c.t0 + len);
      const fg = ctx.createGain();
      fg.gain.value = w;
      osc.connect(bp);
      bp.connect(fg);
      fg.connect(g);
    }
    g.connect(c.input);
    osc.start(c.t0);
    osc.stop(c.t0 + len + 0.5);
  }

  /** A chest burst open on the road. */
  spill(x: number, y: number, z: number) {
    if (!this.ctx) return;
    const c = this.out(this.place(x, y, z, 38), 0.35, 3);
    for (let i = 0; i < 22; i++) {
      const u = Math.random();
      this.clink(c.input, c.t0 + 0.05 + 1.3 * u * u, 0.12 + 0.2 * (1 - u) * Math.random());
    }
  }

  private updateTramp() {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!this.tramp) {
      if (this.trampTarget.level <= 0) return;
      const src = ctx.createBufferSource();
      src.buffer = this.brown;
      src.loop = true;
      src.playbackRate.value = 1.1;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = 150;
      band.Q.value = 0.9;
      // The pace of the stride swells it twice a second or so.
      const pulse = ctx.createGain();
      pulse.gain.value = 0.55;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 2.1;
      const depth = ctx.createGain();
      depth.gain.value = 0.45;
      lfo.connect(depth);
      depth.connect(pulse.gain);
      const air = ctx.createBiquadFilter();
      air.type = "lowpass";
      air.frequency.value = 2000;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      src.connect(band);
      band.connect(pulse);
      pulse.connect(air);
      air.connect(gain);
      gain.connect(pan);
      pan.connect(this.dry);
      src.start(0, 2.1);
      lfo.start();
      this.tramp = { gain, pan, air };
    }
    const t = this.trampTarget;
    const p = this.place(t.x, t.y, t.z, 40);
    const now = ctx.currentTime;
    // Never louder than the stream's murmur (0.05).
    this.tramp.gain.gain.setTargetAtTime(0.045 * t.level, now, 0.7);
    this.tramp.pan.pan.setTargetAtTime(p.pan, now, 0.3);
    this.tramp.air.frequency.setTargetAtTime(Math.min(2000, p.cutoff), now, 0.3);
  }
}
