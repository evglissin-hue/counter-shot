// What the machines of rope and spring do (5.5), as numbers: where the string,
// the slide and the crank of a bow are at every moment of its reload, where the
// bolt is on its way from the rack to the groove, how fat the drum is and how
// far it has turned for so much rope out, how a rope hangs that is so long and
// pulled so hard. Pure rules, no three, so Node can test them; the machine
// (springs.ts) and its crew (crewLogic.ts) go by the same ones, so a hand is
// where its crank is. Nothing here feeds the match.
//
// A bow's own frame: its pivot at 0, z the way it shoots, x to the gunner's left, y up.

import { LINE, LINE_GROUND } from "@keepfall/content";
import { smooth01 } from "./recoilLogic";

const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const through = (s: number, w: readonly [number, number]) => clamp01((s - w[0]) / (w[1] - w[0]));

/** The measures of a bow that is two arms in two skeins. */
export interface Bow {
  /** Where its skeins stand (x to either side, z), how long an arm is from there, and how high and thick a skein is (half its height, its radius). */
  x: number;
  z: number;
  arm: number;
  half: number;
  r: number;
  /** Where the middle of its string is when nothing holds it, and when it is drawn (z). */
  rest: number;
  drawn: number;
  /** The reload: the slide runs out to the string, they wind it back, the bolt is laid, they stand clear. */
  splits: { out: readonly [number, number]; wind: readonly [number, number]; lay: readonly [number, number] };
  /** How thick the barrel is the string is wound back on (m): so many turns of the crank. */
  barrel: number;
}

export const SPRINGALD: Bow = { x: 0.43, z: 0.5, arm: 0.74, half: 0.3, r: 0.125, rest: 0.29, drawn: -0.95, splits: { out: [0.05, 0.17], wind: [0.19, 0.64], lay: [0.52, 0.93] }, barrel: 0.075 };
export const HARPOON: Bow = { x: 0.76, z: 1.05, arm: 0.94, half: 0.42, r: 0.18, rest: 0.76, drawn: -0.5, splits: { out: [0.03, 0.13], wind: [0.15, 0.6], lay: [0.53, 0.88] }, barrel: 0.17 };
export const bowOf = (kind: string): Bow => (kind === "harpoon" ? HARPOON : SPRINGALD);

/** Half the string, from an arm's end to its middle: it is straight when nothing holds it. */
export const halfString = (b: Bow): number => b.x + Math.sqrt(Math.max(0, b.arm * b.arm - (b.z - b.rest) * (b.z - b.rest)));

/** How an arm stands when the string's middle is at z: how far it is swept back from straight out to its side (rad). */
export function armAngle(b: Bow, z: number): number {
  const D = Math.hypot(b.x, b.z - z), H = halfString(b), L = b.arm, c = (L * L + D * D - H * H) / (2 * L * D);
  // (Two lengths and the two ends they start from: the skein, and the string's middle.)
  return -(Math.atan2(z - b.z, -b.x) + Math.acos(c < -1 ? -1 : c > 1 ? 1 : c));
}

/** Where the slide with its claw is (the middle of the string, when it has hold of it), at a stage of the reload. */
export function slideAt(b: Bow, stage: number): number {
  const { out, wind } = b.splits;
  if (stage < wind[0]) return lerp(b.drawn, b.rest, smooth01(through(stage, out)));
  const u = through(stage, wind);
  return lerp(b.rest, b.drawn, 0.3 * smooth01(u) + 0.7 * u);
}

/** The string, so many seconds after it was let go: there at once, and then it shivers. */
export function loosed(b: Bow, age: number): number {
  const t = age / 0.03;
  if (t < 1) return lerp(b.drawn, b.rest, t * t);
  const s = age - 0.03;
  return b.rest - 0.055 * (b.arm / 0.74) * Math.exp(-s * 6.5) * Math.cos(2 * Math.PI * 11 * s);
}

/** The middle of the string, by the reload's stage and the age of the last shot. */
export const stringAt = (b: Bow, stage: number, age: number): number => (stage >= b.splits.wind[0] ? slideAt(b, stage) : loosed(b, age));

/** How far the crank has turned since the slide was at its drawn place (rad): it runs off as the slide goes out, and is wound on again. */
export const crankAt = (b: Bow, stage: number): number => (slideAt(b, stage) - b.drawn) / b.barrel;

/** How far a bolt is on its way from where it lay to its groove (0 it lies there, 1 it is in); below 0: nobody has touched it yet. */
export function laidAt(b: Bow, stage: number): number {
  const [a, e] = b.splits.lay, from = a + (e - a) * 0.34, to = a + (e - a) * 0.94;
  return stage < from ? -1 : clamp01((stage - from) / (to - from));
}

/** Where the bolts and the darts that wait lie (the middle of the top one, in the frame that stays), and how long they are. */
export const RACK = { springald: [-0.84, -0.44, -0.16], harpoon: [-1.92, 0.98 - LINE_GROUND.up, -0.2] } as const;
/** His way with it, in the frame that turns with the aim: how far he is, its middle, and how far its nose is down (rad). The last two are on the stock, and tilt with it. */
const WAYS: Record<"springald" | "harpoon", ReadonlyArray<readonly [u: number, x: number, y: number, z: number, nose: number]>> = {
  // Lifted off the rack and drawn back, over the winch, let down and slid home.
  springald: [[0.3, -0.72, -0.02, -0.66, 0.05], [0.6, -0.05, 0.13, -0.6, 0.12], [0.76, 0, 0.05, -0.48, 0.07], [1, 0, 0, 0.13, 0]],
  // Shouldered, and over his head as he jumps up on to the cheek; laid down between the posts from the side.
  harpoon: [[0.2, -1.52, -0.12, -0.1, 0.04], [0.4, -1.06, 0.5, 0.16, 0.06], [0.54, -0.66, 0.84, 0.4, 0.06], [0.7, -0.24, 0.56, 0.64, 0.05], [0.86, 0, 0.13, 0.74, 0.02], [1, 0, 0, 0.74, 0]],
};
/** Where a bolt's middle is when he is `u` of his way with it (out: x, y, z, nose down, turned from the aim). `back`: how far the frame that stays is turned from the aim (rad), `pitch`: the stock's. */
export function carriedAt(kind: "springald" | "harpoon", u: number, back: number, pitch: number, out: number[]): number[] {
  const R = RACK[kind], W = WAYS[kind], c = Math.cos(back), s = Math.sin(back), cp = Math.cos(pitch), sp = Math.sin(pitch), n = W.length;
  const key = (i: number, k: number): number => {
    if (i < 0) return k === 0 ? 0 : k === 1 ? R[0] * c + R[2] * s : k === 2 ? R[1] : k === 3 ? -R[0] * s + R[2] * c : 0;
    const w = W[Math.min(n - 1, i)];
    if (i < n - 2) return w[k];
    // (On the stock: it tilts.)
    return k === 2 ? w[2] * cp + w[3] * sp : k === 3 ? w[3] * cp - w[2] * sp : k === 4 ? w[4] - pitch : w[k];
  };
  let i = -1;
  while (i < n - 2 && u > key(i + 1, 0)) i++;
  const a = key(i, 0), b = key(i + 1, 0), t = b > a ? clamp01((u - a) / (b - a)) : 1, t2 = t * t, t3 = t2 * t;
  for (let k = 1; k <= 4; k++) {
    // A smooth way through all of them, standing still at either end.
    const p0 = key(i, k), p1 = key(i + 1, k), m0 = i < 0 ? 0 : ((p1 - key(i - 1, k)) / (b - key(i - 1, 0))) * (b - a), m1 = i + 1 >= n - 1 ? 0 : ((key(i + 2, k) - p0) / (key(i + 2, 0) - a)) * (b - a);
    out[k - 1] = (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * p1 + (t3 - t2) * m1;
  }
  out[4] = back * (1 - smooth01(u / 0.3));
  return out;
}

// --- the drum --------------------------------------------------------------------------------------

/** The harpoon's drum: the bare barrel's radius, how long it is between its cheeks, how thick the rope lies, where its axle is (in the frame of the carriage: y from the pivot, z), and how long its bars are. */
export const DRUM = { core: 0.2, wide: 0.92, rope: 0.056, y: -0.88, z: -0.95, bar: 0.86, x: 0.98 } as const;
/** The springald's crank: where its axle is (in the stock's frame), how far its handles are from that, and how far out to the side a hand takes hold (m). One points up when the other points down; drawn, they lie level, the one at the right forward, out of the way of who lays the bolt. */
export const CRANK = { y: 0.055, z: -1.3, r: 0.25, x: 0.57, from: -1.45 } as const;
/** So much is added to the square of its radius by a metre of rope. */
const LAYS = (DRUM.rope * DRUM.rope * 1.02) / (Math.PI * DRUM.wide);

/** How fat the drum is with so much of the rope out (m). */
export const drumRadius = (out: number): number => Math.sqrt(DRUM.core * DRUM.core + LAYS * Math.max(0, LINE.rope - out));
/** How far it has turned when so much is out (rad), from when all was home: the nearer the barrel, the more turns to the metre. */
export const drumTurn = (out: number): number => (2 / LAYS) * (drumRadius(0) - drumRadius(out));
/** Where along the drum the rope comes off it (x): to and fro, a rope's width a turn. */
export function drumLead(turn: number): number {
  const n = DRUM.wide / DRUM.rope, k = turn / (2 * Math.PI) / n, u = k - 2 * Math.floor(k / 2);
  return (u < 1 ? 0.5 - u : u - 1.5) * (DRUM.wide - DRUM.rope);
}

// --- the rope between the machine and what it has hold of -------------------------------------------

/** What a metre of it weighs (N), wet. */
export const ROPE_WEIGHT = 34;

/**
 * How deep a rope hangs in its middle under the straight line (m), between two ends `far` apart: `len` metres of it, pulled with `pull` N.
 * Slack it hangs by what it has to spare; taut by its weight alone.
 */
export function sagOf(far: number, len: number, pull: number): number {
  const d = Math.max(0.5, far), spare = Math.max(0, len - d), loose = Math.sqrt((3 * d * spare) / 8), taut = pull > 1 ? (ROPE_WEIGHT * d * d) / (8 * pull) : Infinity;
  return Math.min(loose + Math.min(taut, 0.02 * d), taut);
}

/** How wide it shivers under so much of what it bears (m), and how much dust that throws off (0 to 1). */
export const shiver = (strain: number): number => 0.045 * Math.pow(clamp01((strain - 0.34) / 0.6), 1.6);
export const sheds = (strain: number): number => clamp01((strain - 0.42) / 0.5);
