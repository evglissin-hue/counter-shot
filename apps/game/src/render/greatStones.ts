// The two castles that are not brick: the Cairn's great rough stones and the
// Timber Hold's logs (content's forts.ts says where each lies). A stone weighs
// as much as ten oxen and lies as it was found: its faces belly out, its edges
// and corners are gone, moss sits on it and lichen, and in the joints it is
// dark. A log is round, with its bark on or off, and pale where it was cut.
//
// One mesh for all the stones and one for all the logs, whatever their size:
// each piece's corners are cut its own way in the shader, by its own number,
// so no two are alike. They fall as they stand, in one piece.
//
// A great stone that has taken a blow is split from side to side: the next one
// fetches it out, so the split must be seen from the guns.

import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  cos,
  cross,
  diffuseColor,
  float,
  floor,
  fract,
  fwidth,
  length,
  max,
  min,
  mix,
  mod,
  normalGeometry,
  normalLocal,
  normalWorld,
  normalize,
  positionGeometry,
  positionWorld,
  select,
  sign,
  sin,
  smoothstep,
  sqrt,
  step,
  texture,
  transformDirection,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { wedgeOf, type CastleLayout, type Stone } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { boulderShape, logShape, type Shape } from "./greatShapes";
import { stoneTexture } from "./masonry";
import { STONE_SHEET_SPAN } from "./stoneSheet";
import type { StylePreset } from "./styles";
import { qrot, until, type N } from "./tslUtils";
import { emberGlow, dustOver, faceBits, sootOver, wearFinish } from "./wearShading";
import { WEATHER } from "./weather";

/** Is it a log to be drawn round? (A floor's are split and lie flat: those are boards.) */
export function isLog(s: Stone): boolean {
  const [a, b] = [s.hx, s.hy, s.hz].sort((p, q) => p - q);
  return s.look === "log" && a > b * 0.45;
}

/** What a great stone's instance says of its size: a box's half sizes, or a wedge of a round tower: [below 0: how fast it widens, half its height, half its depth, how far its middle is from the tower's]. */
export function boulderSize(layout: CastleLayout, s: Stone): [number, number, number, number] {
  if (s.shape !== "wedge") return [s.hx, s.hy, s.hz, 0];
  const w = wedgeOf(layout, s), c = Math.cos(w.halfAngle), a = w.rIn * c, b = w.rOut * c;
  return [-Math.tan(w.halfAngle), w.hy, (b - a) / 2, (a + b) / 2];
}

/** Set on end (a merlon, a post of the gate): narrower at its head. */
const STANDING = 2;
/** Which of its faces look out of the wall: those along its own z, those along its x, or all four. */
const LOOKS = { z: 0, x: 4, all: 8 } as const;
/** A log's head is hewn to a point; it is lashed on with rope. */
export const POINTED = 2, ROPED = 4;

/** What a great stone's instance says besides: its colour, and castle, stance and faces in one number. */
export function boulderPaint(s: Stone): [number, number, number, number] {
  // Grey with a warm or a cold cast, now and then one that is nearly brown.
  const k = (s.shade * 7.31) % 1, light = 0.72 + 0.5 * ((s.shade * 13.7) % 1), brown = (s.shade * 23.9) % 1 > 0.84 ? 1 : 0;
  const c = [0.29 + 0.05 * k + 0.01 * brown, 0.297 + 0.012 * k - 0.035 * brown, 0.297 - 0.045 * k - 0.085 * brown].map((v) => v * light);
  const stands = s.part === "merlon" || s.hy > 1.2, looks = s.part === "merlon" ? LOOKS.all : s.shape === "wedge" || s.hx > s.hz ? LOOKS.z : LOOKS.x;
  return [c[0], c[1], c[2], (s.castle === 1 ? 1 : 0) + (stands ? STANDING : 0) + looks];
}

const geometry = (S: Shape): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry(), n = S.pos.length / 3, all = new THREE.InterleavedBuffer(new Float32Array(n * 8), 8);
  for (let i = 0; i < n; i++) (all.array as Float32Array).set([...S.pos.slice(i * 3, i * 3 + 3), ...S.nor.slice(i * 3, i * 3 + 3), ...S.more.slice(i * 2, i * 2 + 2)], i * 8);
  g.setAttribute("position", new THREE.InterleavedBufferAttribute(all, 3, 0));
  g.setAttribute("normal", new THREE.InterleavedBufferAttribute(all, 3, 3));
  g.setAttribute("aLog", new THREE.InterleavedBufferAttribute(all, 2, 6));
  g.setIndex(S.idx);
  return g;
};
export const boulderGeometry = (): THREE.BufferGeometry => geometry(boulderShape());
export const logGeometry = (fine: boolean): THREE.BufferGeometry => geometry(logShape(fine ? 8 : 6));

/** A great stone's half sizes (m), and how a place measured from its middle comes to lie in its own axes (a wedge widens outwards). */
function stoneBody(iSz: N): { half: N; fit: (v: N) => N } {
  const wedge: N = iSz.x.lessThan(0), t: N = iSz.x.negate(), R: N = max(iSz.w, 0.01);
  // (A wedge's own origin lies on the middle of its ring, its middle a little nearer.)
  const off: N = R.sub(R.mul(sqrt(t.mul(t).add(1))));
  return {
    half: select(wedge, vec3(t.mul(R), iSz.y, iSz.z), iSz.xyz),
    fit: (v: N): N => select(wedge, vec3(v.x.mul(v.z.div(R).add(1)), v.y, v.z.add(off)), v),
  };
}

/** The plain body of a great stone, for the shadow it throws. */
export function boulderProxy(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = "proxy-boulder";
  const B = stoneBody(attribute("iSize", "vec4"));
  mat.positionNode = qrot(attribute("iQuat", "vec4"), B.fit(positionGeometry.mul(B.half).mul(0.97))).add((attribute("iPosShade", "vec4") as N).xyz);
  return mat;
}

const bit = (flags: N, b: number): N => mod(floor(flags.div(b)), 2);
const yes = (b: N): N => select(b, float(1), float(0));

export function rock(style: StylePreset, noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-rock`;
  mat.metalness = 0;

  // --- the stone, corner by corner ---------------------------------------------------
  const iPS: N = attribute("iPosShade", "vec4"), iQ: N = attribute("iQuat", "vec4"), iSz: N = attribute("iSize", "vec4"), iCol: N = attribute("iColor", "vec4");
  const B = stoneBody(iSz), half: N = B.half;
  const at: N = sign(positionGeometry), axis: N = normalGeometry, side: N = abs(axis), across: N = side.oneMinus();
  const isCorner: N = step(2.5, abs(at.x).add(abs(at.y)).add(abs(at.z)));
  const mine: N = fract(iPS.w.mul(127.1));
  const chance = (k: number): N => fract(mine.mul(k).add(at.dot(vec3(0.37, 0.61, 0.23))).add(axis.dot(vec3(0.17, 0.29, 0.41))));
  const flags: N = floor(iCol.w.add(0.5)), stands: N = bit(flags, 2), looks: N = floor(flags.div(4));
  /** 1 on a face that looks out of the wall. */
  const free: N = select(looks.lessThan(0.5), side.z, select(looks.lessThan(1.5), side.x, max(side.x, side.z)));
  // The corners of a face lie well in from the edges, each its own way; the face bellies out between them, and some stones stand proud of the wall and some back.
  const gone: N = min(vec3(chance(31.7), chance(57.3), chance(83.1)).mul(0.15).add(0.05), half.mul(0.42)).add(half.mul(vec3(1, 0, 1)).mul(stands).mul(step(0.5, at.y)).mul(0.2));
  const proud: N = fract(mine.mul(61.7).add(axis.dot(vec3(0.31, 0.57, 0.83)))).sub(0.55).mul(0.23).mul(free);
  const back: N = chance(11.9).mul(0.085).add(0.015).mul(isCorner);
  const wander: N = vec3(chance(23.3), chance(47.9), chance(71.3)).sub(0.5).mul(isCorner.oneMinus()).mul(half).mul(0.9);
  // It is bigger or smaller than its place by a hand, side by side, and lies a little askew: so the joints between stones wander,
  // and the prouder of two lies over the other.
  const reach: N = fract(mine.mul(43.1).add(axis.dot(vec3(0.71, 0.37, 0.53)))).sub(0.28).mul(0.24).mul(free.oneMinus());
  const upright: N = at.mul(half).sub(at.mul(across).mul(gone)).add(wander.mul(across)).add(axis.mul(proud.add(reach).sub(back)));
  const askew: N = fract(mine.mul(29.3)).sub(0.5).mul(stands.mul(-0.6).add(1)).mul(0.13), xy: N = vec2(upright.x.sub(upright.y.mul(askew)), upright.y.add(upright.x.mul(askew))), zy: N = vec2(upright.z.sub(upright.y.mul(askew)), upright.y.add(upright.z.mul(askew)));
  const v: N = select(looks.greaterThan(0.5).and(looks.lessThan(1.5)), vec3(upright.x, zy.y, zy.x), vec3(xy.x, xy.y, upright.z));
  const local: N = B.fit(v);
  // (A wedge's sides lean in.)
  const n0: N = vec3(axis.xy, axis.z.sub(max(iSz.x.negate(), 0).mul(side.x)));
  mat.positionNode = Fn(() => {
    normalLocal.assign(qrot(iQ, normalize(n0)));
    return qrot(iQ, local).add(iPS.xyz);
  })();
  const p: N = varying(local, "vRockP"), n: N = varying(n0, "vRockN"), q: N = varying(iQ, "vRockQ"), size: N = varying(vec4(half, mine), "vRockS");
  const base: N = varying(iCol, "vRockC"), home: N = varying(attribute("iHome", "vec4"), "vRockH"), gap: N = varying(attribute("iOpen", "vec4"), "vRockO"), wear: N = varying(attribute("iWear", "vec4"), "vRockW");

  // --- the light on it ------------------------------------------------------------------
  const an: N = abs(n), most: N = max(an.x, max(an.y, an.z)), onX: N = an.x.greaterThan(max(an.y, an.z)), onY: N = an.y.greaterThan(max(an.x, an.z));
  const face: N = select(onX, p.zy, select(onY, p.xz, p.xy)), seed: N = size.w;
  const dabs: N = texture(stoneTexture(), face.div(STONE_SHEET_SPAN * 1.7).add(vec2(seed.mul(7.3), seed.mul(5.1))));
  const wide: N = texture(noise, face.mul(0.19).add(vec2(seed.mul(3.7), seed.mul(9.1)))), fine: N = texture(noise, face.mul(0.83).add(vec2(seed.mul(8.3), seed.mul(2.9))));
  const drawn: N = normalize(cross(p.dFdx(), p.dFdy()).add(vec3(0, 1e-9, 0)));
  const flat: N = drawn.mul(sign(drawn.dot(n)).add(0.001));
  const alongU: N = select(onX, vec3(0, 0, 1), vec3(1, 0, 0)), alongV: N = select(onY, vec3(0, 0, 1), vec3(0, 1, 0));
  const lean: N = vec2(dabs.g, dabs.b).sub(0.5).mul(0.95).add(vec2(wide.r, wide.g).sub(0.5).mul(1.1)).add(vec2(fine.r, fine.g).sub(0.5).mul(0.55));
  const lit: N = normalize(normalize(n).add(flat.mul(1.1)).add(alongU.mul(lean.x)).add(alongV.mul(lean.y)));
  mat.normalNode = normalize(transformDirection(qrot(q, lit), cameraViewMatrix));

  // --- the split ------------------------------------------------------------------------
  // It runs right through the stone, across its length, the same on every face of it.
  const split: N = smoothstep(0.66, 0.74, wear.z), worse: N = smoothstep(0.9, 0.97, wear.z);
  const long: N = select(size.x.greaterThan(size.z), vec3(1, 0, 0), vec3(0, 0, 1)), lengthways: N = p.dot(long), over: N = p.y.add(p.dot(vec3(1, 0, 1).sub(long)).mul(0.25));
  const tilt: N = seed.sub(0.5).mul(0.9), jag: N = texture(noise, vec2(over.mul(0.62).add(seed.mul(5.7)), seed.mul(3.3))).r.sub(0.5).mul(0.75).add(fine.g.sub(0.5).mul(0.13));
  const s1: N = lengthways.sub(over.mul(tilt)).add(jag), px: N = max(fwidth(s1), 1e-4);
  const s2: N = over.add(lengthways.mul(0.55)).add(seed.sub(0.5).mul(0.5)).add(texture(noise, vec2(lengthways.mul(0.7).add(seed.mul(9.3)), 0.37)).g.sub(0.5).mul(0.6)), px2: N = max(fwidth(s2), 1e-4);
  // (Never thinner than the eye can follow from the guns.)
  const line = (d: N, w: N, width: number): N => until(max(w.mul(0.8), width * 0.6), max(w.mul(1.6), width), abs(d.add(dabs.a.sub(0.5).mul(width * 0.9))));
  const s3: N = over.sub(lengthways.mul(0.7)).add(seed.sub(0.5).mul(0.4)).add(texture(noise, vec2(lengthways.mul(0.8).add(seed.mul(4.9)), 0.81)).r.sub(0.5).mul(0.6)), px3: N = max(fwidth(s3), 1e-4);
  // (The second runs off to one side of the first, and when the next blow will fetch it out a third to the other.)
  const off: N = smoothstep(0.0, 0.08, s1.mul(sign(seed.sub(0.5))));
  const crack: N = max(line(s1, px, 0.12), max(line(s2, px2, 0.085).mul(off), line(s3, px3, 0.085).mul(off.oneMinus()).mul(worse))).mul(split);
  const lips: N = max(max(until(0.08, 0.42, abs(s1).add(dabs.a.sub(0.5).mul(0.34))), until(0.05, 0.26, abs(s2).add(dabs.a.sub(0.5).mul(0.26))).mul(off)), 0.62).mul(split);
  // Where it was struck and held: a pale dish.
  const hurt: N = min(wear.z, 0.6).mul(yes(onY).oneMinus());
  const hit: N = face.sub(vec2(fract(seed.mul(17.3)), fract(seed.mul(29.9))).sub(0.5).mul(select(onX, size.zy, size.xy)).mul(0.9));
  const scar: N = until(0, 0.13, length(hit).sub(hurt.mul(0.6).add(0.04)).add(dabs.a.sub(0.5).mul(0.35))).mul(smoothstep(0.06, 0.2, hurt));

  // --- a loop between the stones: a slot, narrow at the wall's face -----------------------
  const has: N = step(0.01, gap.z).mul(yes(select(gap.w.lessThan(0), onX, onX.not().and(onY.not()))));
  const gu: N = face.x.sub(gap.x).add(dabs.a.sub(0.5).mul(0.05)), gv: N = face.y.sub(gap.y), gh: N = abs(gap.w);
  const far: N = positionWorld.sub(cameraPosition).length(), soft: N = far.mul(0.0009).add(0.008);
  const hole: N = until(soft.negate(), soft, max(abs(gu).sub(gap.z), abs(gv).sub(gh))).mul(has);
  // (Its side first, and the dark behind.)
  const see: N = qrot(vec4(q.xyz.negate(), q.w), positionWorld.sub(cameraPosition)), into: N = max(abs(select(onX, see.x, see.z)), 0.02);
  const dark: N = until(-0.03, 0.03, max(abs(gu.add(select(onX, see.z, see.x).div(into).mul(0.3))).sub(gap.z), abs(gv.add(see.y.div(into).mul(0.3))).sub(gh)));

  mat.colorNode = Fn(() => {
    const U: N = select(onX, home.y, home.x).add(face.x), V: N = home.z.add(select(onY, float(0), p.y));
    const field: N = texture(noise, vec2(U, V).mul(0.083)), runs: N = texture(noise, vec2(U.mul(0.57), V.mul(0.043)));
    const n1: N = field.r.sub(0.5), n2: N = field.g.sub(0.5), thread: N = runs.g.sub(0.5), dab: N = dabs.r.sub(0.5);
    const c: N = vec3(base.rgb).toVar();
    // Big soft patches, and the beds of it, tilted as it happened to be set down.
    c.mulAssign(wide.b.sub(0.5).mul(0.7).add(dab.mul(0.62)).add(1));
    const bed: N = texture(noise, vec2(p.y.add(face.x.mul(seed.sub(0.5))).mul(0.9).add(seed.mul(4.1)), seed.mul(6.7))).g;
    c.mulAssign(bed.sub(0.5).mul(0.42).add(1));
    c.mulAssign(n1.mul(0.45).add(1));
    // Dark where the rain comes down it, darkest under the parapet.
    const below: N = home.w.sub(V), wet: N = smoothstep(0.02, 0.22, runs.r.sub(0.5)).mul(until(1.0, 8.0, below)).mul(step(0.0, below)).mul(yes(onY).oneMinus());
    c.assign(mix(c, c.mul(vec3(0.5, 0.51, 0.52)), max(wet.mul(0.7), until(0.3, 1.9, below.add(n2.mul(2.5))).mul(step(0.0, below)).mul(0.5)).mul(step(0.5, home.w))));
    // Nothing has grown yet on a side its neighbour covered till now, nor on a stone that was just laid.
    const bits = faceBits(wear, n), grown: N = max(bits.fresh, bits.isNew).oneMinus();
    c.mulAssign(grown.oneMinus().mul(0.18).add(1));
    // Lichen in rounds, pale and here and there orange.
    const rounds: N = smoothstep(0.1, 0.15, fine.b.sub(0.5).add(dabs.a.sub(0.5).mul(0.18)));
    c.assign(mix(c, mix(vec3(0.36, 0.37, 0.31), vec3(0.42, 0.26, 0.07), step(0.63, wide.g)).mul(dab.mul(0.9).add(1)), rounds.mul(0.62).mul(grown)));
    // In the joints earth and shade.
    const joint: N = until(0.74, 0.97, most);
    c.assign(mix(c, vec3(0.06, 0.055, 0.045), joint.mul(0.72)));
    // Moss: thick on what faces up, up from the foot, and on the side the sun never sees.
    const north: N = clamp(normalWorld.z.negate().mul(0.35).add(normalWorld.x.mul(0.25)), 0, 1);
    const damp: N = max(smoothstep(0.42, 0.9, normalWorld.y).mul(0.95), max(until(0.0, 4.2, V.add(n1.mul(7.0)).add(thread.mul(3.0))).mul(0.85), north.mul(0.5).add(joint.mul(0.25))));
    const moss: N = smoothstep(0.42, 0.62, damp.mul(0.72).add(fine.r.sub(0.5).mul(0.75)).add(n2.mul(0.5)).add(0.02));
    c.assign(mix(c, mix(vec3(0.075, 0.098, 0.03), vec3(0.2, 0.225, 0.07), dabs.r.mul(0.6).add(fine.g.mul(0.4))), moss.mul(0.9).mul(grown)));
    // Struck, and split: raw stone about it, black in it.
    const raw: N = vec3(0.5, 0.475, 0.43).mul(dab.mul(1.1).add(1));
    c.assign(mix(c, raw, max(scar.mul(0.85), lips.mul(0.85))));
    c.assign(mix(c, vec3(0.012, 0.011, 0.01), crack.mul(0.95)));
    c.assign(sootOver(c, wear.y, fine.g.mul(0.6).add(fine.r.mul(0.4)), dabs.r));
    c.assign(dustOver(c, wear.w, dabs.r));
    c.mulAssign(mix(WEATHER.stone[0], WEATHER.stone[1], bit(floor(base.w.add(0.5)), 1)));
    c.assign(mix(c, mix(c.mul(0.35), vec3(0.008, 0.008, 0.01), dark), hole));
    return c;
  })();
  mat.roughnessNode = clamp(float(0.93).add(dabs.r.sub(0.5).mul(-0.3)), 0.5, 1.0);
  applyCloudShadow(mat);
  const m = mat as unknown as { emissiveNode: N };
  m.emissiveNode = m.emissiveNode.add(vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(0.075)).add(vec3(1.0, 0.52, 0.2).mul(hole).mul(WEATHER.night).mul(0.35));
  return mat;
}

/** What a log's instance says besides its size: [how light, its own number, which way its neighbours lie (0 x, 1 y, 2 z, 3 nowhere), castle and flags]. */
export function logPaint(layout: CastleLayout, s: Stone): { ends: number; paint: [number, number, number, number] } {
  const upright = s.hy >= Math.max(s.hx, s.hz);
  // The pieces of one pole are one tree; a log that lies is a tree to itself.
  const own = upright ? (Math.abs(s.x * 12.9898 + s.z * 78.233) * 43.7585) % 1 : (s.shade * 91.7) % 1;
  const stake = s.part === "merlon";
  const flags = (s.castle === 1 ? 1 : 0) + (stake ? POINTED : 0);
  // Where the sides of a tower cross, every other course runs on past the corner.
  let ends = 0;
  if (!upright && (s.part === "tower" || s.part === "keep")) {
    const c = s.castle as 0 | 1, S = { tower: 3.46, keep: 5 }[s.part], alongX = s.hx > s.hz;
    const cx = s.part === "keep" ? 0 : Math.sign(s.x) * 15, cz = layout.castleZ[c] + (s.part === "keep" ? (c === 0 ? 4 : -4) : Math.sign(s.z - layout.castleZ[c]) * 15);
    const mid = alongX ? s.x - cx : s.z - cz, L = Math.max(s.hx, s.hz), past = Math.round(24 + 16 * ((s.shade * 5.7) % 1));
    if (mid + L > S - 0.05) ends += past * 100;
    if (mid - L < -S + 0.05) ends += past;
  }
  const beside = stake ? 3 : !upright ? 1 : Math.abs(Math.abs(s.x) - 15) < 1.2 && Math.abs(s.z - layout.castleZ[s.castle as 0 | 1]) < 13 ? 2 : 0;
  return { ends, paint: [0.72 + 0.5 * ((own * 7.3) % 1), own, beside, flags] };
}

export function log(style: StylePreset, noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-log`;
  mat.metalness = 0;

  // --- the log, corner by corner: made along y, then laid along its piece's longest side ----
  const iPS: N = attribute("iPosShade", "vec4"), iQ: N = attribute("iQuat", "vec4"), iSz: N = attribute("iSize", "vec4"), iCol: N = attribute("iColor", "vec4"), iWear: N = attribute("iWear", "vec4"), more: N = attribute("aLog", "vec2");
  const lieX: N = iSz.x.greaterThan(max(iSz.y, iSz.z)), lieY: N = iSz.y.greaterThan(max(iSz.x, iSz.z));
  const lay = (b: N): N => select(lieX, vec3(b.y, b.z, b.x), select(lieY, b, vec3(b.z, b.x, b.y)));
  const L: N = max(iSz.x, max(iSz.y, iSz.z)), R: N = select(lieX, vec2(iSz.z, iSz.y), select(lieY, vec2(iSz.x, iSz.z), vec2(iSz.y, iSz.x)));
  const flags: N = floor(iCol.w.add(0.5)), pointed: N = bit(flags, POINTED), own: N = iCol.y;
  const code: N = more.y, foot: N = step(code, 1.5), head: N = step(2.5, code), waist: N = foot.add(head).oneMinus();
  // (The same at both ends, so that the pieces of one pole meet without a step.)
  const chance = (k: number): N => fract(own.mul(k).add(fract(more.x).mul(7.7)).add(waist.mul(0.31)));
  // Past the corner where it crosses another; short and splintered where it was torn off.
  const ends: N = floor(iSz.w.add(0.5)), past: N = head.mul(floor(ends.div(100))).sub(foot.mul(mod(ends, 100))).mul(0.01);
  const torn: N = step(127.5, iWear.x).mul(chance(37.7)).mul(min(L.mul(0.4), 0.42)).mul(head.sub(foot));
  const along: N = head.sub(foot).mul(L).add(past).sub(torn).add(waist.mul(pointed).mul(max(L.sub(0.52), L.mul(-0.5))));
  const thick: N = chance(17.9).mul(-0.07).add(1).mul(mix(float(1), float(0.16), head.mul(pointed)));
  const bend: N = vec2(fract(own.mul(53.1)), fract(own.mul(97.7))).sub(0.5).mul(waist).mul(pointed.oneMinus()).mul(0.07);
  const made: N = positionGeometry, b: N = vec3(made.x.mul(R.x).mul(thick).add(bend.x), along, made.z.mul(R.y).mul(thick).add(bend.y));
  const way: N = normalGeometry, cap: N = abs(way.y), n0: N = lay(way.add(vec3(0, waist.add(head).mul(pointed).mul(step(cap, 0.5)).mul(0.4), 0)));
  mat.positionNode = Fn(() => {
    normalLocal.assign(qrot(iQ, normalize(n0)));
    return qrot(iQ, lay(b)).add(iPS.xyz);
  })();
  const n: N = varying(n0, "vLogN"), q: N = varying(iQ, "vLogQ"), run: N = varying(vec4(more.x, b.y, L, R.x.add(R.y).div(2)), "vLogR"), axis: N = varying(lay(vec3(0, 1, 0)), "vLogA");
  const gap: N = varying(attribute("iOpen", "vec4"), "vLogO"), spot: N = varying(lay(b), "vLogP");
  // (An end that butts on the next log is in the dark: only one that sticks out, or was torn off, shows its cut.)
  const shows: N = max(max(step(0.001, abs(past)), step(127.5, iWear.x)), pointed);
  const cut: N = varying(vec4(b.x, b.z, cap.mul(shows.mul(0.3).add(0.7)), (attribute("iHome", "vec4") as N).z.add(lay(b).y)), "vLogE"), base: N = varying(iCol, "vLogC"), wear: N = varying(iWear, "vLogW");

  // --- bark and wood -------------------------------------------------------------------------
  const seed: N = base.y, turn: N = run.x, at: N = run.y, V: N = cut.w, isEnd: N = step(0.5, cut.z), hewn: N = bit(floor(base.w.add(0.5)), POINTED).mul(smoothstep(0.5, 0.56, at.sub(run.z).add(1.02))).mul(isEnd.oneMinus());
  const strips: N = texture(noise, vec2(turn.mul(3), at.mul(0.12).add(seed.mul(7.3)))), ridges: N = texture(noise, vec2(turn.mul(9), at.mul(0.42).add(seed.mul(5.9)))), where: N = texture(noise, vec2(turn, at.mul(0.07).add(seed.mul(3.1))));
  const barked: N = smoothstep(0.47, 0.53, where.r.mul(0.55).add(strips.b.mul(0.2)).add(fract(seed.mul(41.3)).mul(0.42))).mul(isEnd.oneMinus()).mul(hewn.oneMinus());
  const smooth: N = normalize(n), round: N = cross(axis, smooth);
  const lit: N = normalize(smooth.add(round.mul(ridges.g.sub(0.5).mul(mix(float(0.55), float(1.5), barked)))).add(axis.mul(strips.g.sub(0.5).mul(0.35))));
  mat.normalNode = normalize(transformDirection(qrot(q, lit), cameraViewMatrix));
  // Which way its wall looks: a window is cut in the faces that look out along its own z (or x).
  const alongZ: N = gap.w.lessThan(0), gu: N = select(alongZ, spot.z, spot.x).sub(gap.x), gv: N = spot.y.sub(gap.y), gh: N = abs(gap.w), facing: N = step(0.02, gap.z).mul(step(0.3, abs(select(alongZ, n.x, n.z))));
  const reach: N = max(abs(gu).sub(gap.z), abs(gv).sub(gh)), hole: N = until(-0.01, 0.01, reach).mul(facing), sill: N = until(0.05, 0.06, reach).mul(facing);
  const see: N = qrot(vec4(q.xyz.negate(), q.w), positionWorld.sub(cameraPosition)), into: N = max(abs(select(alongZ, see.x, see.z)), 0.02);
  const dark: N = until(-0.02, 0.02, max(abs(gu.add(select(alongZ, see.z, see.x).div(into).mul(0.25))).sub(gap.z), abs(gv.add(see.y.div(into).mul(0.25))).sub(gh)));
  const onIt: N = vec2(turn.mul(6.2832).mul(run.w), at).add(seed.mul(23));

  mat.colorNode = Fn(() => {
    const dabs: N = texture(stoneTexture(), vec2(turn.mul(0.75), at.mul(0.22).add(seed.mul(3.7)))), dab: N = dabs.r.sub(0.5);
    const bark: N = mix(vec3(0.05, 0.037, 0.027), vec3(0.17, 0.132, 0.1), smoothstep(0.32, 0.68, ridges.g));
    // Peeled wood goes silver where the weather gets at it.
    const wood: N = mix(vec3(0.25, 0.165, 0.09), vec3(0.43, 0.31, 0.185), strips.g).mul(ridges.r.sub(0.5).mul(0.5).add(1)).toVar();
    wood.assign(mix(wood, vec3(0.31, 0.29, 0.26).mul(strips.r.mul(0.6).add(0.7)), smoothstep(0.4, 0.7, where.g).mul(0.6)));
    // Checks along it, and knots.
    wood.mulAssign(until(0.012, 0.03, abs(strips.r.sub(0.5))).mul(until(0.45, 0.6, ridges.b)).mul(0.6).oneMinus());
    const c: N = mix(wood, bark, barked).mul(dab.mul(0.55).add(1)).mul(base.x).toVar();
    // One that was put up just now is still yellow.
    const bits = faceBits(wear, n), isNew: N = bits.isNew;
    c.assign(mix(c, vec3(0.5, 0.36, 0.17).mul(strips.g.mul(0.6).add(0.7)).mul(dab.mul(0.5).add(1)), isNew.mul(0.6)));
    // Its cut end: rings, and the checks that run out from the heart.
    const r: N = length(cut.xy), a: N = seed.mul(6.28), check: N = until(0.004, 0.014, abs(cut.x.mul(sin(a)).add(cut.y.mul(cos(a))).add(ridges.r.sub(0.5).mul(0.03)))).mul(until(0.6, 1.0, r.div(run.w)));
    const grain: N = texture(noise, cut.xy.mul(0.9).add(seed.mul(9))).g, rings: N = sin(r.mul(105).add(grain.mul(9))).mul(0.5).add(0.5);
    const end: N = mix(vec3(0.6, 0.45, 0.26), vec3(0.4, 0.27, 0.14), rings.mul(0.55).add(grain.mul(0.3))).mul(check.mul(0.75).oneMinus()).mul(smoothstep(0.8, 1.02, r.div(run.w)).mul(0.5).oneMinus());
    c.assign(mix(c, mix(vec3(0.03, 0.024, 0.018), end.mul(0.92), max(step(0.85, cut.z), bits.fresh)), isEnd));
    // A stake's head, hewn with an axe: pale flats.
    c.assign(mix(c, vec3(0.42, 0.3, 0.165).mul(dab.mul(1.1).add(1)).mul(fract(floor(turn.mul(8)).mul(0.618)).mul(0.3).add(0.8)), hewn.mul(0.92)));
    // Torn: long pale splinters.
    const torn2: N = until(0.02, 0.4, run.z.sub(abs(at)).add(ridges.r.sub(0.5).mul(0.9))).mul(step(127.5, wear.x)).mul(isEnd.oneMinus());
    c.assign(mix(c, vec3(0.5, 0.37, 0.2).mul(ridges.g.mul(0.9).add(0.55)), torn2.mul(0.85)));
    // Dark where it lies against the next one, and damp and green at the foot of the wall.
    const beside: N = select(base.z.lessThan(0.5), abs(n.x), select(base.z.lessThan(1.5), abs(n.y), select(base.z.lessThan(2.5), abs(n.z), float(0))));
    c.mulAssign(smoothstep(0.55, 1.0, beside).mul(0.62).oneMinus());
    const foot2: N = until(0.1, 1.5, V.add(strips.r.sub(0.5).mul(1.8)));
    c.assign(mix(c, c.mul(vec3(0.55, 0.6, 0.45)), foot2.mul(0.8).mul(isNew.oneMinus())));
    const moss: N = smoothstep(0.55, 0.7, strips.b.mul(0.6).add(where.b.mul(0.4)).add(max(foot2.mul(0.16), smoothstep(0.5, 1.0, normalWorld.y).mul(0.1)))).mul(isEnd.oneMinus());
    c.assign(mix(c, vec3(0.1, 0.125, 0.04).mul(dab.mul(0.8).add(1)), moss.mul(0.7)));
    // Rope round it, turn by turn.
    const rope: N = bit(floor(base.w.add(0.5)), ROPED).mul(until(0.13, 0.15, abs(at))), strand: N = sin(at.mul(150).add(turn.mul(6.2832))).mul(0.5).add(0.5);
    c.assign(mix(c, mix(vec3(0.13, 0.09, 0.05), vec3(0.42, 0.32, 0.18), strand), rope.mul(isEnd.oneMinus())));
    // A window sawn through: its pale edge, its side, and the dark.
    c.assign(mix(c, vec3(0.42, 0.3, 0.17).mul(dab.mul(0.8).add(1)), sill.mul(isEnd.oneMinus())));
    c.assign(mix(c, mix(vec3(0.1, 0.07, 0.04), vec3(0.008, 0.007, 0.008), dark), hole.mul(isEnd.oneMinus())));
    return wearFinish(c, wear, noise, onIt);
  })();
  mat.roughness = 0.9;
  applyCloudShadow(mat);
  const m = mat as unknown as { emissiveNode: N };
  m.emissiveNode = m.emissiveNode.add(vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(0.085)).add(emberGlow(wear, noise, onIt)).add(vec3(1.0, 0.52, 0.2).mul(hole).mul(isEnd.oneMinus()).mul(WEATHER.night).mul(dark.mul(0.75).add(0.25)));
  return mat;
}
