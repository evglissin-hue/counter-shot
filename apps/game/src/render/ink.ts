// The engraver: draws the finished picture again as a copperplate engraving
// on paper. Silhouettes come from the depth, joints and seams from the tone,
// and the shade from ruled lines that lie on the things themselves: level
// lines on walls and towers, lines that follow the lie of the land on the
// ground, straight ruling in the sky; a second set crosses them where it is
// dark. `wash` lays the picture's own colours back over the paper, thin, as a
// colourist did by hand. `amount` runs the change: colour floods in from a
// point through the grain of the paper, first as a wash over the print with a
// wet edge, and behind it the print goes under and the painting is there (or
// all of it drains back to that point, and may stop with some of it left).
// Where the page has its words (`margin`), and along the edges of the sheet,
// the burin lifts: the lines grow thin and run out into bare paper.
//
// The war table is drawn by the same hand from the same marks, but as a map to
// read and not as a plate (chart.ts).
//
// It costs nothing while it is off (one uniform branch).

import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  abs,
  clamp,
  dot,
  exp2,
  float,
  floor,
  fract,
  getViewPosition,
  length,
  log2,
  max,
  min,
  mix,
  normalize,
  screenCoordinate,
  screenSize,
  screenUV,
  select,
  smoothstep,
  texture,
  uniform,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { Chart } from "./chart";
import type { N } from "./tslUtils";

const LUMA = vec3(0.2126, 0.7152, 0.0722);

export class Ink {
  readonly u = {
    /** 0: the painting. 1: the engraving. */
    amount: uniform(0),
    /** How much of the painting's colour is washed over the paper (0..1). */
    wash: uniform(0),
    /** How heavily it is ruled (1: a full plate; less: a light drawing, for a map that is to be read). */
    rule: uniform(1),
    /** Where the paint floods in from (screen, 0..1 from the top left). */
    from: uniform(new THREE.Vector2(0.5, 0.52)),
    /** Bare paper for the page's words: a share of the width on the left, or of the height at the foot (0 and 0: the plate fills the screen). */
    margin: uniform(new THREE.Vector2(0, 0)),
    /** Display colours, straight (the picture is graded by now). */
    paper: uniform(new THREE.Vector3(0.945, 0.905, 0.815)),
    ink: uniform(new THREE.Vector3(0.105, 0.085, 0.07)),
    near: uniform(0.3),
    far: uniform(9000),
    invProj: uniform(new THREE.Matrix4()),
    camWorld: uniform(new THREE.Matrix4()),
    /** Radians a pixel spans at the middle of the view. */
    pixel: uniform(0.001),
    /** How much the mood's light is raised for the plate, so that lit ground is bare paper by day and by night (moods.ts). */
    light: uniform(1),
  };

  /** The map on the war table. */
  readonly chart = new Chart();

  constructor(private readonly noise: THREE.Texture) {}

  /** Follow the camera the picture was drawn from. */
  setCamera(cam: THREE.PerspectiveCamera, heightPx: number) {
    const u = this.u;
    u.near.value = cam.near;
    u.far.value = cam.far;
    u.invProj.value.copy(cam.projectionMatrixInverse);
    u.camWorld.value.copy(cam.matrixWorld);
    u.pixel.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, heightPx);
  }

  /** `painted`: the graded picture. `scene`: the scene's own colour (before tone mapping), `depth`: its depth; both as texture nodes. */
  node(painted: N, scene: N, depth: N): N {
    const u = this.u;
    const noise = this.noise;
    // Ruled lines across `coord` (metres), `unit` metres to a pixel of the page (a nine hundredth of its height: a fine screen
    // shows the same plate, only sharper), about `gap` of them apart, as heavy as `dark` (0..1), their edges `soft` wide.
    // The pitch steps by halves with distance; every other line thins away before a step, so nothing jumps.
    const ruled = (coord: N, unit: N, dark: N, gap: number, soft: N): N => {
      const lev: N = log2(max(unit.mul(gap), 1e-5));
      const f: N = fract(lev);
      const p: N = exp2(floor(lev));
      const phase: N = coord.div(p);
      const k: N = floor(phase.add(0.5));
      const odd: N = fract(k.mul(0.5)).greaterThan(0.25);
      const away: N = abs(phase.sub(k)).mul(p).div(unit);
      const half: N = dark.mul(gap * 0.47).mul(select(odd, float(1).sub(f), float(1)));
      return float(1).sub(smoothstep(half.sub(soft), half.add(soft), away)).mul(smoothstep(0.02, 0.1, dark));
    };
    return Fn(() => {
      const out: N = vec3(painted.rgb).toVar();
      // Read outside the branch: a node first met inside an If is only worked out there.
      const uv: N = vec2(screenUV).toVar();
      const at: N = vec2(screenCoordinate).toVar();
      const size: N = vec2(screenSize).toVar();
      If(u.amount.greaterThan(0.001), () => {
        const scale: N = max(size.y.div(900.0), 0.7).toVar();
        const soft: N = float(0.7).div(max(scale, 0.85));
        const d0: N = depth.sample(uv).r.toVar();
        const b: N = u.far.sub(u.near).div(u.far.mul(u.near));
        const inv: N = max(float(1).div(u.near).sub(b.mul(d0)), 1e-6).toVar();
        // Near things are cut with a broad burin and far ones with a fine one: how far off this pixel looks for an edge.
        const burin: N = scale.mul(mix(float(1.7), float(0.8), smoothstep(40.0, 190.0, float(1).div(inv)))).toVar();
        const o: N = vec2(burin.div(size.x), burin.div(size.y));
        const dl: N = depth.sample(uv.sub(vec2(o.x, 0))).r;
        const dr: N = depth.sample(uv.add(vec2(o.x, 0))).r;
        const du: N = depth.sample(uv.sub(vec2(0, o.y))).r;
        const dd: N = depth.sample(uv.add(vec2(0, o.y))).r;
        // The depth buffer is straight in 1 / distance, so its second difference is nought on any flat face, near or far.
        const lap: N = max(abs(dl.add(dr).sub(d0.mul(2.0))), abs(du.add(dd).sub(d0.mul(2.0)))).mul(b).div(inv);
        const sky: N = step01(d0);
        const outline: N = smoothstep(0.012, 0.05, lap);
        // How surely the plate is cut here: towards the words and the edges of the sheet it thins away, unevenly, to nothing.
        const stain: N = texture(noise, uv.mul(vec2(1.7, 1.1)).add(0.2)).r.sub(0.5).toVar();
        const paged: N = max(u.margin.x, u.margin.y).greaterThan(0.001);
        const clearOf = (at: N, bare: N, soft: number): N => smoothstep(bare.sub(soft * 0.3), bare.add(soft), at.add(stain.mul(soft * 1.5)));
        const rim: N = min(min(uv.y, float(1).sub(uv.y)), float(1).sub(uv.x));
        const cut: N = select(
          paged,
          select(u.margin.x.greaterThan(0.001), clearOf(uv.x, u.margin.x, 0.2), smoothstep(-0.03, 0.05, uv.x.add(stain.mul(0.1))))
            .mul(select(u.margin.y.greaterThan(0.001), clearOf(float(1).sub(uv.y), u.margin.y, 0.11), float(1)))
            .mul(smoothstep(-0.035, 0.075, rim.add(stain.mul(0.16)))),
          float(1),
        ).toVar();
        // Seams and joints: where the tone steps.
        const tone = (c: N): N => {
          const l: N = dot(c, LUMA);
          return l.div(l.add(0.35));
        };
        const gx: N = abs(tone(scene.sample(uv.add(vec2(o.x, 0))).rgb).sub(tone(scene.sample(uv.sub(vec2(o.x, 0))).rgb)));
        const gy: N = abs(tone(scene.sample(uv.add(vec2(0, o.y))).rgb).sub(tone(scene.sample(uv.sub(vec2(0, o.y))).rgb)));
        const seam: N = smoothstep(0.07, 0.2, max(gx, gy)).mul(float(1).sub(sky.mul(0.9)));
        // The shade, from the finished picture, its light raised to a page's.
        const l: N = dot(out, LUMA).mul(u.light);
        const dark: N = clamp(float(1).sub(smoothstep(0.07, 0.64, l)), 0.0, 1.0).mul(u.rule).mul(smoothstep(0.0, 0.8, cut)).toVar();
        // Where this pixel is in the world, and which way its surface faces.
        const vp: N = getViewPosition(uv, d0, u.invProj);
        const wp: N = u.camWorld.mul(vec4(vp, 1.0)).xyz.toVar();
        const eye: N = u.camWorld.mul(vec4(0, 0, 0, 1)).xyz;
        const ray: N = normalize(wp.sub(eye));
        const dist: N = length(wp.sub(eye));
        const px = getViewPosition(uv.add(vec2(o.x, 0)), dr, u.invProj).sub(vp);
        const py = getViewPosition(uv.add(vec2(0, o.y)), dd, u.invProj).sub(vp);
        const nv: N = normalize(px.cross(py).add(vec3(0, 0, 1e-6)));
        const nw: N = u.camWorld.mul(vec4(nv, 0.0)).xyz;
        const flat: N = smoothstep(0.55, 0.8, abs(nw.y));
        // Walls: level lines. Ground: lines square to the way you look, bent by the rise and fall of the land.
        const fwd: N = normalize(u.camWorld.mul(vec4(0, 0, -1, 0)).xyz.mul(vec3(1, 0, 1)).add(vec3(1e-4, 0, 0)));
        const side: N = vec3(fwd.z, 0, fwd.x.negate());
        const gA: N = normalize(mix(vec3(0, 1, 0), fwd.add(vec3(0, -1.1, 0)), flat));
        const gB: N = normalize(mix(vec3(0.62, 0.78, 0.0).add(vec3(0, 0, 0.55)), side.add(fwd.mul(0.8)).add(vec3(0, 0.7, 0)), flat));
        const unit = (g: N): N => dist.mul(u.pixel).mul(scale).div(max(length(g.sub(ray.mul(dot(g, ray)))), 0.05));
        const wob: N = texture(noise, wp.xz.div(23.0).add(wp.y.mul(0.03))).g.sub(0.5);
        // A line swells and thins along its length, as the hand leans on the burin. No set of lines is ever so heavy that no paper
        // shows between them: what is darker is crossed, and what is darkest crossed again.
        const lean: N = wob.mul(0.9).add(1.0);
        const a1: N = ruled(dot(wp, gA).add(wob.mul(dist.mul(0.006))), unit(gA), dark.mul(0.66).mul(lean), 5.0, soft);
        const a2: N = ruled(dot(wp, gB), unit(gB), clamp(dark.sub(0.4).mul(1.05), 0.0, 0.62), 5.4, soft);
        const near: N = max(a1, a2);
        // The sky: level ruling, a little unsteady, heavier under the clouds.
        const sy: N = at.y.div(scale).add(texture(noise, uv.mul(vec2(1.3, 0.7))).r.sub(0.5).mul(3.0));
        const sk: N = clamp(float(1).sub(smoothstep(0.34, 0.86, l)), 0.0, 1.0).mul(0.56).mul(u.rule).mul(cut);
        const skyLine: N = ruled(sy, float(1), sk, 5.0, soft);
        const drawn: N = max(outline.mul(0.95).mul(smoothstep(0.08, 0.45, cut)), seam.mul(0.72).mul(smoothstep(0.25, 0.75, cut)));
        const line: N = clamp(max(drawn, mix(near, skyLine, sky)), 0.0, 1.0).toVar();
        const shade: N = near.toVar();
        // Far things are cut lighter, so a castle stands clear of the woods behind it.
        line.mulAssign(mix(float(1), float(0.42), smoothstep(60.0, 300.0, dist).mul(float(1).sub(sky))));
        // The paper: its grain, a darker edge.
        const g1: N = texture(noise, at.div(scale).div(310.0)).r;
        const g2: N = texture(noise, at.div(scale).div(250.0)).a;
        const edge: N = length(uv.sub(0.5).mul(vec2(1.15, 1.0)));
        const paper: N = u.paper.mul(g1.sub(0.5).mul(0.085).add(g2.sub(0.5).mul(0.075)).add(1.0)).mul(float(1).sub(smoothstep(0.42, 0.86, edge).mul(0.2)));
        // The colourist: the picture's hue, thin and light, a little uneven.
        const peak: N = max(max(out.r, out.g), max(out.b, 0.05));
        const hue: N = mix(vec3(1, 1, 1), out.div(peak), 0.85).mul(mix(mix(float(0.3), float(0.62), u.rule), float(1.0), smoothstep(0.02, 0.6, l)));
        // The flood: how far the change has come at this pixel. The colour runs ahead over the print, with more of it left along
        // its wet edge; where it has stood a while the print is gone and the painting is there.
        const r: N = length(uv.sub(u.from).mul(vec2(size.x.div(size.y), 1.0)));
        const thr: N = clamp(r.mul(0.72).add(stain.mul(0.9)).add(0.14), 0.08, 1.3);
        const q: N = float(1).sub(u.amount).mul(1.8);
        const wet: N = smoothstep(thr.sub(0.05), thr.add(0.04), q);
        const pool: N = wet.mul(float(1).sub(smoothstep(thr.add(0.0), thr.add(0.13), q)));
        const gone: N = smoothstep(thr.add(0.14), thr.add(0.46), q);
        const sheet: N = mix(paper, paper.mul(hue), max(u.wash.mul(g1.mul(0.35).add(0.82)), wet.mul(0.94))).mul(float(1).sub(pool.mul(0.2)));
        const plate: N = mix(sheet, u.ink, line.mul(g2.mul(0.3).add(0.74))).toVar();
        const painted: N = vec3(out).toVar();
        If(this.chart.u.on.greaterThan(0.001), () => {
          plate.assign(mix(plate, this.chart.draw({ at: wp, painted, light: l, outline, seam, shade, paper, grain: g1, ink: u.ink, wash: u.wash }), this.chart.u.on));
        });
        out.assign(mix(plate, painted, gone));
      });
      return vec4(out, 1.0);
    })();
  }
}

/** 1 where nothing was drawn (the sky). */
function step01(d: N): N {
  return smoothstep(0.99994, 0.99998, d);
}
