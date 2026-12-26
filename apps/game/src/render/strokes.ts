// What a blow throws up, in painted strokes: fingers of earth, dust off a wall
// and the veil of it that hangs down the stones, water, ropes of blood, a
// gun's tongue of fire. Each is one quad laid along the way it goes, from its
// foot to its tip: it shoots out, slows, sinks, and is eaten away. One pool and
// one draw for all of them; the sheet is strokeSheet.ts. Cosmetic only.

import * as THREE from "three/webgpu";
import { Fn, attribute, cameraPosition, cameraViewMatrix, cameraWorldMatrix, clamp, cross, dot, exp, float, floor, max, mix, normalize, positionGeometry, select, smoothstep, varying, vec2, vec3, vec4 } from "three/tsl";
import { billowLight, daylight, fireColour, strokeBillow } from "./billow";
import { GORE } from "./blood";
import type { FlashLight } from "./bursts";
import type { ClearView } from "./clearview";
import { Pool } from "./pool";
import { STROKES, type StrokeName } from "./strokeSheet";
import { noAoNormal, type N } from "./tslUtils";

export const MAX_STROKES = 420;
/** Columns across the sheet, and the first of the cells that hold blood. */
const ACROSS = 8, ROPES = STROKES.rope.row * ACROSS + STROKES.rope.col;

export interface Stroke {
  kind: StrokeName;
  /** Which way it is thrown (a unit vector), and how far its tip gets (m). */
  way: readonly [number, number, number];
  reach: number;
  /** Its width once it has spread (m). */
  wide: number;
  /** Seconds until it is eaten away. */
  life: number;
  /** How fast it slows (1/s), and what pulls it down (m/s2; negative: it rises). */
  drag: number;
  fall: number;
  /** How far along its foot comes after it (0: it stays where it was thrown from). */
  foot: number;
  /** Its colour (linear), and how brightly it burns (0: it does not, the sun lights it). */
  colour: THREE.Color;
  heat?: number;
  /** How wet it is (blood, water): how much of the light it throws back. */
  wet?: number;
  /** How much of the wind takes it. */
  wind?: number;
  /** The ground under it: it does not go below. */
  floor?: number;
  /** Seconds before it starts. */
  after?: number;
}

export class Strokes {
  readonly mesh: THREE.Mesh;
  private pool: Pool;
  private primed = false;

  constructor(time: N, wind: N, sunDir: N, clear: ClearView | null = null, flash: FlashLight | null = null) {
    this.pool = new Pool(new THREE.PlaneGeometry(1, 1), MAX_STROKES, ["iSt0", "iSt1", "iSt2", "iSt3", "iSt4"]);
    const m = new THREE.MeshBasicNodeMaterial();
    m.name = "strokes";
    m.transparent = true;
    m.depthWrite = false;
    noAoNormal(m);
    m.side = THREE.DoubleSide;
    // 0: from, when. 1: how far each way, how long it lasts. 2: drag, fall, width, foot. 3: colour, heat. 4: cell and wetness, which way round, floor, wind.
    const A: N = attribute("iSt0", "vec4"), B: N = attribute("iSt1", "vec4"), C: N = attribute("iSt2", "vec4"), D: N = attribute("iSt3", "vec4"), E: N = attribute("iSt4", "vec4");
    const t: N = time.sub(A.w), life: N = B.w, age: N = clamp(t.div(max(life, 0.01)), 0, 1);
    const alive: N = t.greaterThanEqual(0).and(t.lessThan(life));
    const out: N = float(1).sub(exp(t.mul(C.x).negate())), late: N = float(1).sub(exp(t.mul(C.x).mul(-0.6)));
    // It gathers way as it falls, up to a few metres a second.
    const sink: N = vec3(0, 1, 0).mul(C.y.mul(t.mul(0.7).sub(float(1).sub(exp(t.mul(-0.7))))).mul(1 / 0.49));
    const blown: N = vec3((wind as N).x, 0, (wind as N).y).mul(E.w).mul(t.mul(t).div(t.add(0.5)));
    const tip0: N = A.xyz.add(B.xyz.mul(out)).sub(sink).add(blown), foot0: N = A.xyz.add(B.xyz.mul(late).mul(C.w)).sub(sink.mul(0.7)).add(blown.mul(0.7));
    const tip: N = vec3(tip0.x, max(tip0.y, E.z), tip0.z), foot: N = vec3(foot0.x, max(foot0.y, E.z), foot0.z);
    // The quad faces you, turned so that it runs the way the stroke does; one that comes straight at you is short, and slighter for it.
    const mid: N = mix(foot, tip, 0.5), see: N = normalize(cameraPosition.sub(mid));
    const along: N = tip.sub(foot), right: N = (cameraWorldMatrix as N).element(0).xyz;
    const side: N = normalize(cross(along, see).add(right.mul(0.0005))), up: N = cross(see, side), shown: N = dot(along, up);
    const wide: N = C.z.mul(out.mul(0.65).add(0.35)).mul(age.mul(0.35).add(1)).mul(mix(float(0.6), float(1), clamp(shown.div(max(along.length(), 0.01)).mul(1.25), 0, 1)));
    const long: N = max(shown, wide.mul(0.95));
    const q: N = positionGeometry.xy;
    const p: N = mid.add(up.mul(long.mul(q.y))).add(see.mul(dot(along, see).mul(q.y))).add(side.mul(wide.mul(q.x)));
    m.positionNode = select(alive, p, vec3(0, -500, 0));
    const kind: N = floor(E.x), wet: N = varying(E.x.sub(kind).mul(2), "vStWet");
    const cell: N = varying(vec3(kind.mod(ACROSS), floor(kind.div(ACROSS)), 1), "vStCell");
    const uv: N = varying(vec2(q.x.mul(2), q.y.add(0.5)), "vStUv"), vAge: N = varying(vec2(age, E.y), "vStAge");
    const seen: N = cameraViewMatrix.mul(vec4(side, 0)).xy, turn: N = varying(seen.div(max(seen.length(), 0.001)), "vStTurn");
    const colour: N = varying(D, "vStColour");
    // (Blood that is in the air when the player turns it off is gone at once, though the match stands still.)
    const blood: N = kind.greaterThan(ROPES - 0.5).and(kind.lessThan(ROPES + STROKES.rope.n - 0.5));
    const vA: N = varying(smoothstep(0, 0.03, t).mul(float(1).sub(smoothstep(0.5, 1, age))).mul(clear ? clear.fade(p) : 1).mul(select(blood, GORE, float(1))), "vStA");
    const near: N = flash ? varying(flash.at(mid), "vStFlash") : float(0);
    const sun: N = normalize(cameraViewMatrix.mul(vec4(sunDir, 0)).xyz);
    const b = strokeBillow(cell, uv.x, uv.y, turn, vAge.y, smoothstep(0.1, 1, vAge.x));
    m.colorNode = Fn(() => {
      const lit: N = billowLight(b, sun);
      // Thick and dark at its foot, paler where it thins out towards its end.
      const own: N = colour.xyz.mul(mix(float(0.72), float(1.42), uv.y.mul(0.6).add(float(1).sub(b.light).mul(0.25))));
      const day: N = daylight(own, lit, b.light, 1).add(colour.xyz.mul(vec3(1.0, 0.46, 0.16)).mul(near.mul(b.light.mul(2.2).add(0.5))));
      // Wet: it takes the light in hard small points, by the way it faces.
      const glint: N = smoothstep(0.955, 1.0, dot(b.normal, normalize(sun.add(vec3(0, 0.9, 1))))).mul(smoothstep(0.55, 0.9, b.light)).mul(wet).mul(0.5);
      // Burning: white hot at its root for a moment, red where it tears off.
      const heat: N = clamp(b.light.mul(1.12).sub(vAge.x.mul(0.62)), 0, 1);
      const fire: N = fireColour(heat).mul(heat.mul(heat).mul(colour.w).add(0.5));
      return vec4(mix(day.add(daylight(vec3(0.5), float(1), float(1), 0).mul(glint)), fire, smoothstep(0, 0.1, colour.w) as N) as N, 1);
    })();
    m.opacityNode = clamp(b.body.mul(vA), 0, 1).mul(clear ? clear.hole() : 1);
    this.mesh = new THREE.Mesh(this.pool.geometry, m);
    this.mesh.name = "strokes";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11.5;
    this.mesh.visible = false;
  }

  /** Throw one from a point. `chance` (0..1) picks its cell and which way round it is drawn. */
  lay(now: number, x: number, y: number, z: number, s: Stroke, chance: number) {
    const K = STROKES[s.kind], cell = K.row * ACROSS + K.col + Math.min(K.n - 1, Math.floor(chance * K.n)), from = now + (s.after ?? 0), r = s.reach, c = s.colour;
    this.pool.lay(
      from + s.life,
      x, y, z, from,
      s.way[0] * r, s.way[1] * r, s.way[2] * r, s.life,
      s.drag, s.fall, s.wide, s.foot,
      c.r, c.g, c.b, s.heat ?? 0,
      cell + Math.min(0.49, (s.wet ?? 0) * 0.49), (chance * 97) % 1 < 0.5 ? -1 : 1, s.floor ?? -1000, s.wind ?? 0,
    );
  }

  /** Once a rendered frame. */
  update(now: number) {
    const on = this.pool.flush(now);
    if (!this.primed) this.mesh.visible = on;
  }

  prime(on: boolean) {
    this.primed = on;
    this.pool.prime(on);
    this.mesh.visible = on;
  }

  /** Nothing in the air, and the ring back at its first place. */
  reset() {
    this.pool.reset();
  }

  dispose() {
    this.pool.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
