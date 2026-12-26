// Sheep, the logic without three: two small flocks graze in the meadow until
// the guns start, then run for the farm's pasture up the hill and stay there.
// A third flock never leaves that pasture. What each sheep does is worked out
// from the clock and from when its flock took fright, and nothing else is
// remembered, so a replay that jumps finds every one of them where it was.
// Purely cosmetic: they never touch the match.

import { MID_Z } from "@keepfall/content";
import { FIELDS, WAYS, bothSides, hash2, wayLine } from "./landCover";
import { landHeight } from "./valleyWays";

/** A shot or a burst this near (m) sends a flock off. */
export const FRIGHT = 170;

/** Where a sheep stands and what it is doing. */
export interface SheepPose {
  x: number;
  y: number;
  z: number;
  /** The way it faces (radians about y; 0 looks along +z). */
  yaw: number;
  /** Its head: 0 up, 1 down in the grass. */
  graze: number;
  /** How hard it runs (0..1), and where its legs are (radians). */
  run: number;
  gait: number;
}

interface Sheep {
  /** Where it grazes first, and its numbers. */
  x: number;
  z: number;
  own: number;
  /** Seconds after the fright that it sets off, and how fast it runs (m/s). */
  delay: number;
  speed: number;
  /** Its way to the pasture: points and the metres run at each. */
  px: Float32Array;
  pz: Float32Array;
  at: Float32Array;
}

/** Where the flocks graze (middle x, z, spread, how many): clear of the roads, in sight of the guns, off the line of fire. Which of the ways each runs up, and how far (v). */
const MEADOW: ReadonlyArray<{ x: number; z: number; spread: number; n: number; way: number; until: number }> = [
  { x: 21, z: -51, spread: 6, n: 9, way: 0, until: 120 },
  { x: -21, z: -59, spread: 5.5, n: 7, way: 1, until: 112 },
];
/** Where the second flock comes to rest: the bare shoulder under the mill (a, v), and how far about it. */
const SHOULDER = { a: -114, v: 130, spread: 9 };
const KEEPERS = 5;

/** Seconds a grazing sheep spends about one place before it wanders to the next. */
const STAY = 17;

function own(i: number, k: number): number {
  return hash2(i * 131 + 7, k * 57 + 3);
}

function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

export class Herd {
  /** One flock's sheep stand together in this list. */
  readonly sheep: Sheep[] = [];
  /** The flock of each. */
  private readonly flock: number[] = [];
  /** When each flock took fright (the game's clock); NaN while it grazes. */
  readonly fled: number[] = MEADOW.map(() => NaN);

  constructor() {
    const pasture = FIELDS.find((f) => f.crop === 0)!;
    /** A place in the pasture on one side of the field. */
    const inPasture = (i: number, side: number): [number, number] => {
      const u = 0.18 + own(i, 1) * 0.64, w = 0.2 + own(i, 2) * 0.6, [p, q, r, t] = pasture.corners;
      const at = (k: 0 | 1) => (p[k] * (1 - u) + q[k] * u) * (1 - w) + (t[k] * (1 - u) + r[k] * u) * w;
      return bothSides(at(0), at(1))[side];
    };
    let i = 0;
    const add = (flock: number, x: number, z: number, way: Array<[number, number]>) => {
      const px = Float32Array.from(way, (p) => p[0]), pz = Float32Array.from(way, (p) => p[1]), at = new Float32Array(way.length);
      for (let k = 1; k < way.length; k++) at[k] = at[k - 1] + Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]);
      this.sheep.push({ x, z, own: own(i, 3), delay: 0.25 + own(i, 4) * 1.5, speed: 5.2 + own(i, 5) * 1.6, px, pz, at });
      this.flock.push(flock);
      i++;
    };
    MEADOW.forEach((m, f) => {
      const track = wayLine(WAYS[m.way]).filter(([, v], q) => q % 2 === 0 && v < m.until);
      for (let k = 0; k < m.n; k++) {
        const r = Math.sqrt((k + 0.4) / m.n) * m.spread, turn = k * 2.399963 + own(i, 6);
        const x = m.x + Math.cos(turn) * r, z = m.z + Math.sin(turn) * r * 0.75, wide = (own(i, 7) - 0.5) * 3.2;
        const rest: [number, number] = m.way === 0 ? inPasture(i, 0) : [SHOULDER.a + (own(i, 1) - 0.5) * 2 * SHOULDER.spread, MID_Z + SHOULDER.v + (own(i, 2) - 0.5) * 2 * SHOULDER.spread];
        add(f, x, z, [[x, z], ...track.map(([a, v]): [number, number] => [a + wide, MID_Z + v + wide * 0.4]), rest]);
      }
    });
    for (const side of [0, 1]) for (let k = 0; k < KEEPERS; k++) {
      const [x, z] = inPasture(i, side);
      add(-1, x, z, [[x, z]]);
    }
  }

  /** A shot or a burst at (x, z) at game time `now`: the flocks near it run. */
  noise(x: number, z: number, now: number) {
    MEADOW.forEach((m, f) => {
      if (Number.isNaN(this.fled[f]) && Math.hypot(m.x - x, m.z - z) < FRIGHT) this.fled[f] = now;
    });
  }

  /** Back in the meadow (a new match). */
  reset() {
    this.fled.fill(NaN);
  }

  /** For a replay's keyframe: how long ago each flock ran (-1: it still grazes). */
  capture(now: number): number[] {
    return this.fled.map((t) => (Number.isNaN(t) ? -1 : now - t));
  }

  apply(ages: number[], now: number) {
    ages.forEach((a, f) => (this.fled[f] = a < 0 ? NaN : now - a));
  }

  /** A sheep that grazes about (x, z): it stands with its head down, looks up, and every so often walks a few steps on. */
  private grazeAt(s: Sheep, x: number, z: number, now: number, out: SheepPose) {
    const t = now / STAY + s.own * 9, k = Math.floor(t), f = t - k, i = Math.floor(s.own * 9973);
    const spot = (n: number): [number, number] => [x + (own(i + n, 8) - 0.5) * 3.4, z + (own(i + n, 9) - 0.5) * 3.4];
    const [ax, az] = spot(k), [bx, bz] = spot(k + 1);
    const walk = ease((f - 0.72) / 0.26);
    out.x = ax + (bx - ax) * walk;
    out.z = az + (bz - az) * walk;
    const step = f > 0.72 && f < 0.98 ? Math.sin(((f - 0.72) / 0.26) * Math.PI) : 0;
    // It turns to where it goes, and stands the way it came.
    const from = Math.atan2(ax - spot(k - 1)[0], az - spot(k - 1)[1]), to = Math.atan2(bx - ax, bz - az);
    let d = to - from;
    d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
    out.yaw = from + d * ease((f - 0.62) / 0.14);
    out.run = step * 0.22;
    out.gait = walk * 7;
    // Now and then a look round.
    const look = own(i + k, 10);
    out.graze = f > 0.7 ? 1 - ease((f - 0.7) / 0.05) : f > look * 0.5 && f < look * 0.5 + 0.09 ? 0.15 : Math.min(1, f / 0.05 + 0.1);
  }

  /** What sheep `i` does at game time `now`. */
  pose(i: number, now: number, out: SheepPose): SheepPose {
    const s = this.sheep[i], f = this.flock[i], since = f < 0 ? NaN : now - this.fled[f];
    const n = s.at.length, total = s.at[n - 1];
    if (!(since > 0)) {
      this.grazeAt(s, s.x, s.z, now, out);
    } else {
      // Where it stood when it was frightened is where it starts from.
      const t0 = this.fled[f];
      this.grazeAt(s, s.x, s.z, t0, out);
      const hx = out.x - s.x, hz = out.z - s.z;
      const t = since - s.delay;
      if (t > 0) {
        // Off with a start, blown before the top of the hill.
        const went = s.speed * (t - (1 - Math.exp(-t * 1.6)) / 1.6), tired = total * 0.62, d = went < tired ? went : tired + (total - tired) * (1 - Math.exp(-(went - tired) / (total - tired)));
        const left = total - d;
        // Over the last few metres it falls into grazing where it has come to.
        this.grazeAt(s, s.px[n - 1], s.pz[n - 1], now, out);
        const settled = ease(1 - (left - 0.6) / 7);
        if (settled === 1) {
          out.y = landHeight(out.x, out.z);
          return out;
        }
        const gx = out.x, gz = out.z, turned = out.yaw;
        let k = 1;
        while (k < n - 1 && s.at[k] < d) k++;
        const u = (d - s.at[k - 1]) / Math.max(0.01, s.at[k] - s.at[k - 1]), away = Math.exp(-d / 6);
        const jostle = 0.4 * (1 - away);
        const dx = s.px[k] - s.px[k - 1], dz = s.pz[k] - s.pz[k - 1];
        out.x = s.px[k - 1] + dx * u + hx * away + Math.sin(d * 0.45 + s.own * 20) * jostle;
        out.z = s.pz[k - 1] + dz * u + hz * away + Math.cos(d * 0.37 + s.own * 31) * jostle;
        out.x += (gx - out.x) * settled;
        out.z += (gz - out.z) * settled;
        out.yaw = Math.atan2(dx, dz) + Math.cos(d * 0.45 + s.own * 20) * 0.2 * (1 - away);
        const turn = turned - out.yaw;
        out.yaw += (turn - Math.round(turn / (Math.PI * 2)) * Math.PI * 2) * settled;
        out.run = Math.min(1, t * 1.2) * (went < tired ? 1 : 0.35 + 0.65 * (left / (total - tired)));
        out.gait = d * 2.6 + s.own * 6;
        out.graze = 0;
      } else {
        // Heads up: something is wrong.
        out.graze = 0;
        out.run = 0;
      }
    }
    out.y = landHeight(out.x, out.z);
    return out;
  }
}
