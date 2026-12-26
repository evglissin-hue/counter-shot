// How a thing that is thrown flies, for the vertex stage: out along its way,
// down on the ground, up once more in a lower hop, a short slide, and still.
// Where it comes down is worked out once, when it is thrown (blood.ts,
// landing), so it lies on the ground as that is and not in it.

import { exp, float, max, min, select, vec3 } from "three/tsl";
import type { N } from "./tslUtils";

export const GRAVITY = 9.81;

export interface Flight {
  at: N;
  /** Which way it goes now, m/s. */
  going: N;
  /** Seconds it has been in the air, both hops together: what it turns by. */
  aloft: N;
  /** 0 in the air, rising to 1 as it comes to rest. */
  rest: N;
}

/** `from` and `v`: where it was thrown from and how (m/s); `lands`: seconds until it touches the ground; `floor`: the height it lies at; `spring`: how much of its fall it gives back. */
export function flight(from: N, v: N, lands: N, floor: N, spring: N, t: N): Flight {
  const t1: N = min(t, lands);
  const p: N = from.add(v.mul(t1)).sub(vec3(0, 1, 0).mul(t1.mul(t1).mul(GRAVITY / 2)));
  // Down: some of the way it was going is left to it, and some of its fall comes back.
  const up: N = max(lands.mul(GRAVITY).sub(v.y), 0).mul(spring), hop: N = up.mul(2 / GRAVITY), t2: N = min(max(t.sub(lands), 0), hop);
  const on: N = vec3(v.x, 0, v.z).mul(0.42);
  const still: N = max(t.sub(lands).sub(hop), 0), slide: N = float(1).sub(exp(still.mul(-6)));
  const y: N = select(t.lessThan(lands), max(p.y, floor), floor.add(up.mul(t2)).sub(t2.mul(t2).mul(GRAVITY / 2)));
  const at: N = vec3(p.x, y, p.z).add(on.mul(t2.add(slide.mul(0.12))));
  const going: N = select(t.lessThan(lands), v.sub(vec3(0, GRAVITY, 0).mul(t)), on.add(vec3(0, 1, 0).mul(up.sub(t2.mul(GRAVITY)))).mul(float(1).sub(slide)));
  return { at, going, aloft: t1.add(t2.mul(0.7)).add(slide.mul(0.05)), rest: min(max(t.sub(lands), 0).div(max(hop, 0.12)), 1) };
}
