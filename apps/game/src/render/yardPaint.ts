// The ground inside a castle's walls: where people walk it is bare and hard,
// with cobbles from the gate to the keep, a gutter down the middle of them,
// straw trodden in by the stables' side and mud in the lee of the walls; grass
// is left only where nobody goes. Part of the terrain's own painting
// (terrain.ts), so shell holes, dust and blood lie over it as over any ground.

import * as THREE from "three/webgpu";
import { abs, clamp, color, float, length, max, min, mix, select, smoothstep, step, texture, vec2, vec3 } from "three/tsl";
import { DIST } from "@keepfall/content";
import { bladeEdge, type Turf } from "./groundPaint";
import type { StylePreset } from "./styles";
import { until, type N } from "./tslUtils";

/** How far a point is from a stretch of a way (m). */
function along(p: N, ax: number, az: number, bx: number, bz: number): N {
  const dx = bx - ax, dz = bz - az;
  const t: N = clamp(p.x.sub(ax).mul(dx).add(p.y.sub(az).mul(dz)).div(dx * dx + dz * dz), 0, 1);
  return length(vec2(p.x.sub(ax).sub(t.mul(dx)), p.y.sub(az).sub(t.mul(dz))));
}

/**
 * The yard over the ground's colour `c` at world (x, z): the colour, and how high the cobbles stand (for the light). `soil`
 * paints earth of a colour with its crumbs, `mid` and `fine` are the ground's own noises.
 */
export function yardGround(style: StylePreset, noise: THREE.Texture, x: N, z: N, turf: Turf, mid: N, fine: N, soil: (c: N) => N): { over: (c: N) => N; high: N } {
  const G = style.ground;
  // Castle 1 is castle 0 turned about the middle of the field: the gate at -15, the keep behind it. Left and right are alike.
  const p: N = vec2(abs(x), select(z.greaterThan(-DIST / 2), z, z.negate().sub(DIST)));
  const walls: N = max(p.x, abs(p.y));
  const within: N = until(13.9, 14.35, walls);
  const ragged: N = mid.g.sub(0.5).mul(1.5).add(fine.r.sub(0.5).mul(1.1));
  // The ways: gate to keep, across to the houses either side, round the keep to its door at the back.
  const main: N = along(p, 0, -16, 0, -1.4).sub(1.25), side: N = min(along(p, 0.5, -11.5, 11.2, -11.3), along(p, 1.8, -4.2, 6.3, -3.4)).sub(0.45);
  const round: N = min(along(p, 6.3, -3.4, 6.4, 9.6), along(p, 6.4, 9.6, 0, 11.4)).sub(0.4);
  const ways: N = min(main, min(side, round)).add(ragged.mul(0.8));
  const trodden: N = bladeEdge(until(0.1, 1.7, ways), turf.blade, 0.12);
  // Cobbles: from under the gate to the foot of the keep, their edge broken away.
  const laid: N = max(abs(p.x).sub(2.5), max(p.y.add(5.2), p.y.add(16.4).negate())).add(ragged.mul(1.05));
  const cobbled: N = until(-0.25, 0.35, laid);
  const stones: N = texture(noise, vec2(x, z).div(2.0)), wide: N = stones.b;
  const gutter: N = until(0.1, 0.34, abs(p.x.add(fine.g.sub(0.5).mul(0.3))));
  const round2: N = smoothstep(0.02, 0.5, wide).sqrt();
  // Straw: about the hay, before the houses, and blown along the walls.
  const straw: N = smoothstep(0.52, 0.72, turf.dry.mul(0.5).add(fine.g.mul(0.35)).add(mid.b.mul(0.3)))
    .mul(max(until(0.6, 4.2, length(p.sub(vec2(12.6, 2.0)))), max(until(0.8, 3.4, length(p.sub(vec2(8.4, -12.2)))).mul(0.8), until(0.2, 1.5, float(14).sub(walls)).mul(0.55))));
  const over = (c: N): N => {
    let y: N = mix(c, soil(color(G.dirt).mul(0.9)), smoothstep(0.42, 0.62, mid.g.mul(0.55).add(fine.r.mul(0.45))).mul(0.65));
    // Mud in the lee of the walls and the keep.
    const foot: N = until(0.2, 1.5, min(float(14).sub(walls), max(p.x.sub(5), abs(p.y.sub(4)).sub(5)).abs()).add(ragged.mul(0.5)));
    y = mix(y, soil(color(G.mud)), foot.mul(0.75));
    y = mix(y, soil(mix(color(G.road), color(G.dirt), 0.45)), trodden);
    // Stones of the stream, set in earth: each its own grey or brown, worn pale on top.
    const tint: N = mix(vec3(0.24, 0.215, 0.18), vec3(0.4, 0.365, 0.3), smoothstep(0.34, 0.66, fine.g.mul(0.5).add(stones.r.mul(0.5)))).mul(turf.earth.mul(0.6).add(0.7));
    const paved: N = mix(color(G.mud).mul(0.8), tint, round2).mul(mix(float(1), float(0.66), gutter));
    y = mix(y, paved, cobbled.mul(0.95));
    y = mix(y, mix(color(G.straw), vec3(0.62, 0.5, 0.25), turf.light).mul(turf.light.mul(0.9).add(0.55)), straw.mul(step(0.3, turf.blade).mul(0.55).add(0.3)));
    return mix(c, y, within);
  };
  return { over, high: round2.mul(cobbled).mul(within) };
}
