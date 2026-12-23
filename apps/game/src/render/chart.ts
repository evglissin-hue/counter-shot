// The war table's drawing: a surveyor's map of the valley. A plate rules every
// shade, which is right for a picture that is looked at and too much for one a
// battle is read on. Here the land is bare paper under a thin wash of its own
// colours, and only what a commander asks of a map is drawn on it: how the
// land rises (level lines a metre apart, every fifth heavier), the road and
// the two paths, the stream with its banks and the fine lines the old map
// engravers laid along a shore, the castles, the woods and the men. The roads
// your companies take are marked in red, the way they march. Past the edges
// of the field the drawing runs out into bare paper.

import * as THREE from "three/webgpu";
import { abs, clamp, float, fract, fwidth, length, max, mix, select, smoothstep, texture, uniform, vec2, vec3 } from "three/tsl";
import { MID_Z, ROUTE_HALF, STREAM, VALLEY_GRID, valleyGrid, type RouteName } from "@keepfall/content";
import type { N } from "./tslUtils";
import { routeDistanceNodes, streamEdgeNode } from "./valleyNodes";

const G = VALLEY_GRID;
/** The part of the field that is drawn in full (m from its middle), and over how many metres it runs out into bare paper. */
const REACH = { x: 74, z: 108, over: 24 };
/** Level lines begin this high: the valley's floor is a flat field, and its small bumps are nobody's business. */
const FIRST_LEVEL = 1.5;
/** The arrows on a road your companies take: how far apart (m), how much of that is arrow, how wide they are. */
const ARROW = { every: 6.2, share: 0.36, half: 1.5 };

/** What the engraver hands over for a pixel. */
export interface ChartInput {
  /** Where it is in the world. */
  at: N;
  /** The finished painting there, and how light it is. */
  painted: N;
  light: N;
  /** The engraver's own marks (0..1): silhouettes, seams, ruled shade. */
  outline: N;
  seam: N;
  shade: N;
  /** The paper with its grain, the coarse grain by itself, the ink, and how much colour is laid on. */
  paper: N;
  grain: N;
  ink: N;
  wash: N;
}

export class Chart {
  readonly u = {
    /** 0: a plate. 1: a map. */
    on: uniform(0),
    /** The roads your companies take (left, centre, right: 0 or 1) and the way they march (+1 or -1 along the valley). */
    roads: uniform(new THREE.Vector4(0, 0, 0, 1)),
    red: uniform(new THREE.Vector3(0.7, 0.13, 0.16)),
    brown: uniform(new THREE.Vector3(0.46, 0.31, 0.17)),
    blue: uniform(new THREE.Vector3(0.13, 0.27, 0.4)),
  };

  private readonly lie: THREE.DataTexture;
  private filled = false;

  constructor() {
    this.lie = new THREE.DataTexture(new Uint16Array(G.nx * G.nz), G.nx, G.nz, THREE.RedFormat, THREE.HalfFloatType);
    this.lie.name = "lie-of-the-land";
    this.lie.minFilter = this.lie.magFilter = THREE.LinearFilter;
    this.lie.generateMipmaps = false;
    this.lie.needsUpdate = true;
  }

  /** The roads marked on the map, and which way your companies go on them. */
  setRoads(roads: Iterable<RouteName>, way: 1 | -1) {
    const r = this.u.roads.value.set(0, 0, 0, way);
    for (const name of roads) {
      if (name === "left") r.x = 1;
      else if (name === "centre") r.y = 1;
      else r.z = 1;
    }
  }

  /** Read the lie of the land (once, before the first map is drawn). */
  fill() {
    if (this.filled) return;
    this.filled = true;
    const H = valleyGrid(), d = this.lie.image.data as Uint16Array;
    for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(H[i]);
    this.lie.needsUpdate = true;
  }

  dispose() {
    this.lie.dispose();
  }

  /** The map at a pixel (display colour). */
  draw(o: ChartInput): N {
    const u = this.u;
    const p: N = o.at;
    const h: N = texture(this.lie, vec2(p.x.sub(G.x0).div(G.cell).add(0.5).div(G.nx), p.z.sub(G.z0).div(G.cell).add(0.5).div(G.nz))).r.toVar();
    // How many metres of something a pixel spans, where that something runs smoothly; past a break in it, no more than a pixel can.
    const spans = (d: N): N => clamp(fwidth(d), 1e-4, 0.8);
    // A line `away` metres off, `px` pixels to either side of its middle, given how many metres a pixel spans there.
    const at = (away: N, span: N, px: number): N => float(1).sub(smoothstep(px - 0.5, px + 0.6, away.div(span)));

    // --- what is here: the stream, the land itself, or a thing that stands on it (what is lower than a man's chest is land)
    const st = streamEdgeNode(p.x, p.z);
    const edge: N = st.edge.toVar();
    const perEdge: N = spans(edge).toVar();
    const low: N = float(1).sub(smoothstep(0.3, 0.7, p.y.sub(STREAM.level)));
    const water: N = smoothstep(float(0), perEdge.mul(1.5), edge.negate()).mul(low).toVar();
    const land: N = max(float(1).sub(smoothstep(0.75, 1.25, p.y.sub(h))), water).toVar();
    const dry: N = land.mul(float(1).sub(water)).toVar();

    // --- how the land rises
    const perH: N = spans(h).toVar();
    const level = (every: number, px: number): N => at(abs(fract(h.div(every)).sub(0.5)).mul(every), perH, px).mul(smoothstep(3.5, 8.0, float(every).div(perH)));
    const levels: N = max(level(1, 0.5).mul(0.34), level(5, 0.85).mul(0.6)).mul(smoothstep(FIRST_LEVEL - 0.5, FIRST_LEVEL - 0.2, h)).mul(dry);

    // --- the road and the paths
    const d = routeDistanceNodes(p.x, p.z);
    const road: N = d.road.toVar(), left: N = d.left.toVar(), right: N = d.right.toVar();
    const perRoad: N = spans(road), perLeft: N = spans(left), perRight: N = spans(right);
    const clear: N = smoothstep(0.2, 1.0, edge).mul(dry).toVar();
    const onRoad: N = float(1).sub(smoothstep(ROUTE_HALF.centre - 0.15, ROUTE_HALF.centre + 0.15, road));
    // How far along the valley, and along the paths, which swing out to the sides.
    const along: N = p.z.sub(MID_Z).toVar();
    const swung: N = along.add(max(float(48).sub(abs(p.x)), 0).mul(select(along.lessThan(0), float(-1), float(1)))).toVar();
    const dash: N = smoothstep(0.17, 0.22, abs(fract(swung.div(3.1)).sub(0.5)));
    const sides: N = at(abs(road.sub(ROUTE_HALF.centre)), perRoad, 0.6).mul(0.62);
    const paths: N = max(at(left, perLeft, 0.8), at(right, perRight, 0.8)).mul(dash).mul(0.62);
    const ways: N = max(sides, paths).mul(clear);
    // Your companies' roads: a row of arrows.
    const arrows = (off: N, s: N, on: N): N => {
      const f: N = fract(s.mul(u.roads.w).add(off.mul(1.15)).div(ARROW.every));
      return smoothstep(0.0, 0.04, f).mul(float(1).sub(smoothstep(ARROW.share, ARROW.share + 0.04, f))).mul(float(1).sub(smoothstep(ARROW.half - 0.15, ARROW.half + 0.1, off))).mul(on);
    };
    const march: N = max(arrows(road, along, u.roads.y), max(arrows(left, swung, u.roads.x), arrows(right, swung, u.roads.z))).mul(land);

    // --- the shore: its banks, and finer and fainter lines out into the water
    const shore: N = max(at(abs(edge), perEdge, 0.7).mul(0.85), max(at(abs(edge.add(0.6)), perEdge, 0.3).mul(0.55), max(at(abs(edge.add(1.25)), perEdge, 0.3).mul(0.4), at(abs(edge.add(2.0)), perEdge, 0.3).mul(0.26)))).mul(low).mul(land);

    // --- the colours, thin: the painting's own hues, fainter on the land than on what stands on it; shade is a cool wash, not a ruled one
    const c: N = o.painted;
    const hue: N = mix(vec3(1, 1, 1), c.div(max(max(c.r, c.g), max(c.b, 0.05))), mix(float(0.58), float(0.4), land));
    const lit: N = smoothstep(0.05, 0.46, o.light);
    const cast: N = mix(vec3(0.69, 0.735, 0.82), vec3(1, 1, 1), lit);
    const laid: N = o.wash.mul(o.grain.mul(0.35).add(0.82));
    const sheet: N = mix(o.paper, o.paper.mul(hue).mul(cast), laid).toVar();
    sheet.assign(mix(sheet, o.paper.mul(mix(vec3(1, 1, 1), cast, 0.6)).mul(vec3(1.0, 0.965, 0.89)), onRoad.mul(clear).mul(0.6)));
    sheet.assign(mix(sheet, o.paper.mul(cast).mul(vec3(0.68, 0.82, 0.9)), water.mul(0.85)));

    // --- the pen: brown for the land, blue for the water, black for what is built and grown, red for your orders
    sheet.assign(mix(sheet, u.brown, levels));
    sheet.assign(mix(sheet, u.blue, shore.mul(0.8)));
    const built: N = max(o.outline.mul(mix(float(0.86), float(0.5), land)), max(o.seam.mul(0.4), o.shade.mul(0.8)).mul(float(1).sub(land)));
    sheet.assign(mix(sheet, u.red, march.mul(0.78)));
    sheet.assign(mix(sheet, o.ink, clamp(max(built, ways), 0.0, 1.0).mul(0.88)));

    // --- the edge of the survey
    const out: N = length(vec2(max(abs(p.x).sub(REACH.x), 0), max(abs(p.z.sub(MID_Z)).sub(REACH.z), 0))).add(o.grain.sub(0.5).mul(16.0));
    return mix(sheet, o.paper, smoothstep(0.0, REACH.over, out));
  }
}
