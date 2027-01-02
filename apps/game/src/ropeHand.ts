// What the hand does with a harpoon (phase 5, 5.5), and what it does to the
// view. One button does all of it: press, and the dart flies with the rope
// behind it; keep it down, and as soon as the dart has hold of something the
// crew wind; let go, and the rope has its breath back. Whoever fires and never
// lets go has wound before he knew there was anything to learn.
//
// The match hears only of changes ("haul"). It hears that he has let go
// whenever he is not there to hold on: at another gun, behind a page, in
// another window, or with nothing on the end of the rope any more.
//
// Pure, on the page's clock: nothing here touches a match or the page, so Node
// can test it. How the strain is drawn is ui/strain.ts.

import { LINE } from "@keepfall/content";
import { LINE_STRIDE, LineOn, LineState } from "@keepfall/sim";

/** A harpoon's rope as the page has it: a row of the frame's or the timeline's `lines` (sim lines.ts, LINE_STRIDE). */
export interface Rope {
  state: LineState;
  on: LineOn;
  /** Where the dart is. */
  x: number;
  y: number;
  z: number;
  /** How hard it pulls (the share of what parts it at once), how far what it has hold of has come loose, and how much of the rope is gone (0 to 1). */
  strain: number;
  loose: number;
  gone: number;
  /** They are winding now, at his word or by themselves. */
  winds: boolean;
}

/** The strain at which its strands begin to part: the notch. */
export const NOTCH = LINE.safe / LINE.snap;

/** This harpoon's rope among those that are out (null: it lies on its drum). */
export function ropeOf(rows: ArrayLike<number>, count: number, emp: number): Rope | null {
  for (let i = 0; i < count; i++) {
    const o = i * LINE_STRIDE;
    if (rows[o] !== emp || rows[o + 1] === LineState.Coiled) continue;
    return { state: rows[o + 1], on: rows[o + 2], x: rows[o + 3], y: rows[o + 4], z: rows[o + 5], strain: rows[o + 9], loose: rows[o + 10], gone: rows[o + 11], winds: rows[o + 13] > 0 };
  }
  return null;
}

/** Has it hold of something there is any sense in pulling at? (The turf gives the dart back by itself.) */
export const hasHold = (r: Rope | null): boolean => !!r && r.state === LineState.Fast && r.on !== LineOn.Turf;
/** ... or of something that is on its way to us. */
export const brings = (r: Rope | null): boolean => !!r && r.state === LineState.Drag;

// ---- the button ----------------------------------------------------------------------------------

export interface Haul {
  emp: number;
  on: boolean;
}

export interface HandIn {
  /** The harpoon he stands at, with nothing between him and it (its match id), or -1: he is somewhere else. */
  emp: number;
  /** The fire button went down just now, and it is down. */
  pressed: boolean;
  held: boolean;
  /** Its rope (null: on the drum), and whether the next dart is laid. */
  rope: Rope | null;
  loaded: boolean;
}

/** Why a press does nothing now: the dart is in the air, it has hold of turf, what it fetched is on its way, the rope is, or the next dart is being laid. */
export type Wait = "flies" | "turf" | "brings" | "winds" | "lays";

export interface HandOut {
  fire: boolean;
  /** What to tell the match (nothing, mostly). */
  haul: Haul[];
  wait: Wait | null;
}

export class RopeHand {
  /** The harpoon whose crew wind at his word (-1: none). */
  private at = -1;

  /** Is he winding? */
  get winding(): boolean {
    return this.at >= 0;
  }

  /** Once a page frame. */
  step(i: HandIn): HandOut {
    const winds = i.emp >= 0 && i.held && hasHold(i.rope), haul: Haul[] = [];
    if (this.at >= 0 && (!winds || this.at !== i.emp)) haul.push(...this.leave());
    if (winds && this.at < 0) haul.push({ emp: (this.at = i.emp), on: true });
    if (i.emp < 0 || !i.pressed || winds) return { fire: false, haul, wait: null };
    const r = i.rope;
    if (!r) return { fire: i.loaded, haul, wait: i.loaded ? null : "lays" };
    return { fire: false, haul, wait: r.state === LineState.Out ? "flies" : r.state === LineState.Back ? "winds" : r.state === LineState.Drag ? "brings" : "turf" };
  }

  /** He is gone, or cannot be asked (another window, a page over the field): whatever he had them wind, they stop. */
  leave(): Haul[] {
    if (this.at < 0) return [];
    const emp = this.at;
    this.at = -1;
    return [{ emp, on: false }];
  }

  /** Another battle: there is nobody to tell. */
  forget() {
    this.at = -1;
  }
}

/** What the key's line says while a press does nothing (the rest is seen: the dart in the air, the drum going round). */
export const WAIT_WORDS: Record<Wait, string> = {
  flies: "keep hold: they wind as soon as it bites",
  turf: "only turf: it comes home",
  brings: "it is on its way",
  winds: "winding in",
  lays: "laying the next dart",
};

// ---- how far it is with being ready again -----------------------------------------------------------

export interface Ready {
  /** What the rope is doing, for the rail (null: it is on its drum). */
  word: "Rope out" | "Winding in" | null;
  /** Ticks until the next dart is laid, as near as can be told, and of how many: one line that fills over the rope's way home and the laying of the dart. */
  left: number;
  of: number;
}

/**
 * A harpoon's rope (`far`: metres from its drum to the dart), what its own reload has left, and how long that is (ticks).
 * `broken`: the rope has parted this time, and wants splicing first; `runs`: how many times as fast as another it runs home (a
 * greased drum). While the dart is in something nobody knows how long it will be: all of it is still to come.
 */
export function readyIn(r: Rope | null, far: number, left: number, reload: number, broken = false, runs = 1): Ready {
  const back = LINE.back * runs, lay = reload * (broken ? LINE.spliced : 1), of = (LINE.rope / back) * 60 + lay;
  if (!r) return { word: null, left, of };
  if (r.state !== LineState.Back) return { word: "Rope out", left: of, of };
  return { word: "Winding in", left: Math.min(of, Math.max(1, (far / back) * 60) + lay), of };
}

// ---- the view ---------------------------------------------------------------------------------------

export interface Way {
  yaw: number;
  pitch: number;
}

const wrap = (a: number): number => (a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
const smooth = (u: number): number => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

/** The way from an eye to a place. */
export function wayTo(x: number, y: number, z: number, tx: number, ty: number, tz: number): Way {
  const dx = tx - x, dz = tz - z;
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(ty - y, Math.hypot(dx, dz)) };
}

/** While the rope is fast the field of view is so much narrower, over so many seconds in, and out again. */
export const LEAN = { closer: 0.25, in: 0.5, out: 0.4 } as const;
/**
 * How quickly the view goes to what it is drawn to (share a second), and back to the gun. What he has looked about himself
 * stays for so long after his hand has stopped (s), and then goes at its leisure.
 */
const DRAWN = { to: 5.5, back: 9, rest: 1.1, own: 1 } as const;
/** The view kicks back once when something gives: it rises and falls within a tenth of a second (s), so much wider (degrees), up (rad), and a hand's breadth back (m). */
const KICK = { rise: 0.018, fall: 0.045, ends: 0.3, fov: 4.2, up: 0.011, back: 0.34 } as const;
/** How far the strain shakes the picture, as a share of its height: from this strain on, at the notch, and at the end of the rope. */
const SHIVER = { from: 0.18, notch: 0.0011, most: 0.0042 } as const;

/**
 * Where a gunner looks while his rope is out. Until the dart has hold he looks along his gun, as ever. Then the view leans in and
 * goes to the dart, and he may look about all the same: his hand turns the view and not the gun, which stays as it was laid.
 * When the rope is on its way home he is behind the gun again. Nothing jumps, either way.
 */
export class RopeEye {
  /** What the view is drawn to (null: his gun's own way), how far behind that it is, and what he has looked about himself. */
  private anchor: Way | null = null;
  private lag: Way = { yaw: 0, pitch: 0 };
  private own: Way = { yaw: 0, pitch: 0 };
  /** Seconds since his hand last moved it. */
  private hand = 0;
  private lean = 0;
  private kicked = Infinity;
  private hard = 0;
  private strain = 0;
  private t = 0;

  /** He looks at the rope's end, and his hand turns the view, not the gun. */
  get on(): boolean {
    return this.anchor !== null;
  }

  /** What to multiply the field of view with. */
  get zoom(): number {
    return 1 - LEAN.closer * smooth(this.lean);
  }

  /** He looks about (rad). */
  turn(yaw: number, pitch: number) {
    if (!yaw && !pitch) return;
    this.own.yaw = wrap(this.own.yaw + yaw);
    this.own.pitch = Math.max(-1.2, Math.min(1.2, this.own.pitch + pitch));
    this.hand = 0;
  }

  /** Something has given (`hard`: 0 to 1). */
  kick(hard = 1) {
    this.kicked = 0;
    this.hard = hard;
  }

  /** Once a frame. `to`: the way to what holds his eye (null: nothing does); `lay`: the way he looks along his gun; `strain`: what is on the rope, of what snaps it. */
  step(dt: number, to: Way | null, lay: Way, strain: number) {
    const was = this.anchor ?? lay, now = to ?? lay, own = this.own, lag = this.lag;
    if ((to !== null) !== (this.anchor !== null)) {
      // From the gun to the dart, or back: the view is where it was, and only what draws it has changed.
      lag.yaw = wrap(was.yaw + lag.yaw + own.yaw - now.yaw);
      lag.pitch = was.pitch + lag.pitch + own.pitch - now.pitch;
      own.yaw = own.pitch = 0;
    } else if (to) {
      // What it looks at moves, and the view goes after it.
      lag.yaw = wrap(lag.yaw + wrap(was.yaw - now.yaw));
      lag.pitch += was.pitch - now.pitch;
    }
    this.anchor = to ? { yaw: to.yaw, pitch: to.pitch } : null;
    // (It sets off gently, either way, and is there by the time it has leant in or out.)
    const k = Math.exp(-dt * (to ? DRAWN.to * (0.3 + 0.7 * this.lean) : DRAWN.back * (1 - 0.7 * this.lean)));
    lag.yaw *= k;
    lag.pitch *= k;
    if (!to && Math.abs(lag.yaw) + Math.abs(lag.pitch) < 4e-4) lag.yaw = lag.pitch = 0;
    this.hand += dt;
    if (this.hand > DRAWN.rest) {
      const o = Math.exp(-dt * DRAWN.own);
      own.yaw *= o;
      own.pitch *= o;
    }
    this.lean = Math.max(0, Math.min(1, this.lean + dt / (to ? LEAN.in : -LEAN.out)));
    this.kicked += dt;
    this.t += dt;
    // (The strain is off at once, and comes on as a hand can feel it.)
    this.strain = strain < this.strain ? strain : this.strain + (strain - this.strain) * (1 - Math.exp(-dt * 8));
  }

  /** The view now: which way, and what the kick adds to it: degrees of view, and metres back. `fov`: the height of the view (degrees); `still`: nothing shakes for this player. */
  view(lay: Way, fov: number, still = false): Way & { fov: number; back: number } {
    const at = this.anchor ?? lay, out = { yaw: at.yaw + this.lag.yaw + this.own.yaw, pitch: at.pitch + this.lag.pitch + this.own.pitch, fov: 0, back: 0 };
    if (still) return out;
    const a = this.kicked, kick = a >= KICK.ends ? 0 : this.hard * (a < KICK.rise ? a / KICK.rise : Math.exp(-(a - KICK.rise) / KICK.fall));
    out.fov = KICK.fov * kick;
    out.back = KICK.back * kick;
    out.pitch += KICK.up * kick;
    const s = this.strain, m = !this.on || s <= SHIVER.from ? 0 : s <= NOTCH ? SHIVER.notch * ((s - SHIVER.from) / (NOTCH - SHIVER.from)) ** 1.6 : SHIVER.notch + (SHIVER.most - SHIVER.notch) * Math.min(1, (s - NOTCH) / (1 - NOTCH)) ** 1.3;
    if (m > 0) {
      // (Two fast tremors that never fall into step, most of it up and down: it comes through the ground.)
      const q = ((fov * Math.PI) / 180) * m, t = this.t * 2 * Math.PI;
      out.pitch += q * (Math.sin(t * 11.3) + 0.6 * Math.sin(t * 17.9 + 1.1));
      out.yaw += q * 0.6 * (Math.sin(t * 13.7 + 0.7) + 0.6 * Math.sin(t * 19.3 + 2.3));
    }
    return out;
  }

  /** Another battle, or another gun: along the gun at once. */
  reset() {
    this.anchor = null;
    this.lag.yaw = this.lag.pitch = this.own.yaw = this.own.pitch = this.lean = this.strain = 0;
    this.kicked = Infinity;
  }
}
