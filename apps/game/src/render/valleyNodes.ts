// The valley's routes and stream for the renderer: shader (TSL) versions of
// content's map functions, so a material can tell per pixel how far it is
// from the road, a flank path or the stream (the same in plain numbers:
// valleyWays.ts). Render only: these follow @keepfall/content's map.ts
// formulas but never feed the physics.

import { abs, clamp, cos, float, max, min, select, sin, smoothstep, sqrt } from "three/tsl";
import { HILL, MID_Z, STREAM_BEND } from "@keepfall/content";
import { UNDER_FAR } from "./valleyWays";
import type { N } from "./tslUtils";

const SK = (2 * Math.PI) / 144;

/** Offset of the stream's centreline from MID_Z at x (as content's streamOffset, with its bend beyond the valley). */
export function streamOffsetNode(x: N): N {
  const a: N = x.mul(SK);
  const s1 = sin(a), s2 = sin(a.mul(2)), s4 = sin(a.mul(4)), s8 = sin(a.mul(8));
  const e: N = max(abs(x).sub(STREAM_BEND.x), 0);
  const bend: N = e.mul(e).mul(STREAM_BEND.slope).div(e.add(STREAM_BEND.ease)).mul(select(x.lessThan(0), float(-1), float(1)));
  return s1.sub(s2.mul(0.5)).mul(4).add(s2.sub(s4.mul(0.5)).mul(1.5)).add(s4.sub(s8.mul(0.5)).mul(0.6)).add(bend);
}

/** Slope dz/dx of the centreline. */
export function streamSlopeNode(x: N): N {
  const a: N = x.mul(SK);
  const c1 = cos(a), c2 = cos(a.mul(2)), c4 = cos(a.mul(4)), c8 = cos(a.mul(8));
  const e: N = max(abs(x).sub(STREAM_BEND.x), 0);
  const q: N = e.add(STREAM_BEND.ease);
  const bend: N = e.mul(e.add(2 * STREAM_BEND.ease)).mul(STREAM_BEND.slope).div(q.mul(q));
  return c1.sub(c2).mul(4).add(c2.sub(c4).mul(3)).add(c4.sub(c8).mul(2.4)).mul(SK).add(bend);
}

export function streamWidthNode(x: N): N {
  return float(6.6).add(cos(x.mul(0.07)).mul(1.4)).add(cos(x.mul(0.19)).mul(0.6));
}

/** How much of the stream runs under the hill at x (as content's streamUnder). */
export function streamUnderNode(x: N): N {
  const C = HILL.culvert;
  return min(smoothstep(0, C.face, float(C.from).sub(x)), smoothstep(0, C.face, x.sub(C.to)));
}

/** Signed distance from the water's edge (negative in the water; far where the stream is under the hill), and the stream half width. */
export function streamEdgeNode(x: N, z: N): { edge: N; half: N } {
  const s: N = streamSlopeNode(x);
  const d: N = abs(z.sub(MID_Z).sub(streamOffsetNode(x))).div(sqrt(s.mul(s).add(1)));
  const half: N = streamWidthNode(x).mul(0.5);
  return { edge: d.sub(half).add(streamUnderNode(x).mul(UNDER_FAR)), half };
}

/**
 * Distances (m) from the centrelines of the three routes, and how far along
 * the valley they run: { road, left, right }. Large away from the routes.
 * `beside`: the same from the road's middle with its sign (above nought on
 * the +x side).
 */
export function routeDistanceNodes(x: N, z: N): { road: N; left: N; right: N; beside: N } {
  const u: N = z.sub(MID_Z);
  const a: N = abs(u);
  const inRange: N = float(1).sub(smoothstep(59.5, 62, a));
  const far = float(1e4);
  // Road: +-3.2 sin^2(pi t), t = (|u| - 6) / 50, straight beyond.
  const t: N = clamp(a.sub(6).div(50), 0, 1);
  const s: N = sin(t.mul(Math.PI));
  const rx: N = s.mul(s).mul(3.2).mul(select(u.lessThan(0), float(-1), float(1)));
  const rs: N = sin(t.mul(2 * Math.PI)).mul((3.2 * Math.PI) / 50);
  const road: N = abs(x.sub(rx)).div(sqrt(rs.mul(rs).add(1)));
  // Flank paths: 48 (1 - smoothstep(30, 57, |u|)).
  const f: N = clamp(a.sub(30).div(27), 0, 1);
  const fx: N = float(48).mul(float(1).sub(f.mul(f).mul(float(3).sub(f.mul(2)))));
  const fs: N = f.mul(float(1).sub(f)).mul((48 * 6) / 27);
  const k: N = sqrt(fs.mul(fs).add(1));
  const left: N = abs(x.sub(fx)).div(k);
  const right: N = abs(x.add(fx)).div(k);
  const off: N = far.mul(float(1).sub(inRange));
  return { road: road.add(off), left: left.add(off), right: right.add(off), beside: x.sub(rx) };
}

/** Distance to the nearest castle's outer wall square (negative inside). */
export function wallDistanceNode(x: N, z: N): N {
  const ax: N = abs(x);
  const d0: N = max(ax.sub(15), abs(z).sub(15));
  const d1: N = max(ax.sub(15), abs(z.add(150)).sub(15));
  return min(d0, d1);
}
