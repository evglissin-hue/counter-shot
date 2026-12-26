// Masonry: what every wall, tower, keep and stone house is drawn with.
//
// A piece of the simulation is a lump of wall more than a metre long. Here it
// is built of stones a man can lift: most lumps are two courses high and two
// or three stones long, no two cut alike, bedded in pale mortar. Each stone
// comes from a bed of its own, leans a hair its own way so the low sun picks
// it out, and has its edges worn round. Over the whole wall, unrolled (Dressing.home),
// goes the weather: a dark brow under the parapet, runs where the rain leaves
// the wall walk, soot over the loops, damp and green at the foot. From across
// the valley the joints have gone and the tones are left, which is how a real
// wall is read. A weathered stone is grey; where it has broken it is raw and
// pale, with the rubble that fills a wall between its two skins, so a breach
// shows from the gun. The keep's rooms are limewashed inside.
//
// The brick castle's lumps are courses of long bricks and short ones by turns,
// with dark ones laid in diamonds over the towers and the keep.
//
// Everything here is read from the stone's own numbers and its place (stones.ts).

import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  clamp,
  color,
  cos,
  cross,
  diffuseColor,
  float,
  floor,
  fract,
  fwidth,
  hash,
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
  step,
  texture,
  transformDirection,
  varying,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import type { WedgeSpec } from "@keepfall/content";
import { applyCloudShadow } from "./clouds";
import { CRENEL } from "./dressing";
import { STONE_SHEET_SIZE, STONE_SHEET_SPAN, stoneSheet } from "./stoneSheet";
import type { StylePreset } from "./styles";
import { qrot, until, type N } from "./tslUtils";
import { WEAR_CHIPS, dustOver, faceBits, sootOver } from "./wearShading";
import { WEATHER } from "./weather";

let sheetTex: THREE.DataTexture | null = null;

/** The dabs stone is painted in (stoneSheet.ts), as a texture. */
export function stoneTexture(): THREE.DataTexture {
  if (sheetTex) return sheetTex;
  const t = new THREE.DataTexture(stoneSheet(), STONE_SHEET_SIZE, STONE_SHEET_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = "stone-sheet";
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  sheetTex = t;
  return t;
}

/** Drawn this much larger than its body (m), so stones that touch show no gap; a gap that shows is one that has opened. */
const CLOSE = 0.0055;
/** Half a joint between two rough stones, and between two dressed ones (m). */
const JOINT = 0.0115, FINE_JOINT = 0.006;
/** A wall's dressed skin, either side of the rubble it is filled with (m). */
const SKIN = 0.3;
/** Courses of bricks (four to a course of the wall), a long one and a short one (m). */
const BRICK_HIGH = 0.125, BRICK_LONG = 0.26;

/** What is drawn: blocks where they were laid, the wedges of a round tower, or either of them broken up (rubble.ts). */
type MasonryKind = "stone" | "wedge" | "rubble";

const yes = (b: N): N => select(b, float(1), float(0));

/** The pieces as they are drawn, worked out corner by corner. */
interface Drawn {
  /** Where this corner is, in the piece's own axes. */
  local: N;
  /** Along the face and up it (m from its middle), and half its size each way. */
  face: N;
  /** Where it lies through the wall (m from the middle), and half the wall's thickness. */
  deep: N;
  /** 1 on a face that was inside the stone until it broke, and up to 0.4 more by chance, lump by lump. */
  torn: N;
}

/** Halves of a tower's wedge: its middle and half its depth out from its own origin, and how fast it widens. */
function wedgeShape(w: WedgeSpec) {
  const zIn = w.rIn * Math.cos(w.halfAngle) - w.rc, zOut = w.rOut * Math.cos(w.halfAngle) - w.rc;
  return { mid: (zIn + zOut) / 2, half: (zOut - zIn) / 2, tan: Math.tan(w.halfAngle), rc: w.rc, hy: w.hy };
}

/** The faces of a piece for the painter: `at` a corner of it (whole), `n` its face's normal, `sz` a block's half sizes. */
function faceOf(at: N, n: N, sz: N, wedge: ReturnType<typeof wedgeShape>, isWedge: N | boolean): { face: N; deep: N } {
  const an: N = abs(n), onX: N = an.x.greaterThan(max(an.y, an.z)), onY: N = an.y.greaterThan(max(an.x, an.z));
  const W = wedge;
  const ofWedge = (): [N, N] => [
    vec4(select(onX, at.z.sub(W.mid), at.x), select(onY, at.z.sub(W.mid), at.y), select(onX, float(W.half), at.z.add(W.rc).mul(W.tan)), select(onY, float(W.half), float(W.hy))),
    vec2(at.z.sub(W.mid), W.half),
  ];
  const ofBlock = (): [N, N] => [
    vec4(select(onX, at.z, at.x), select(onY, at.z, at.y), select(onX, sz.z, sz.x), select(onY, sz.z, sz.y)),
    select(sz.z.greaterThan(sz.x), vec2(at.z, sz.z), vec2(at.x, sz.x)),
  ];
  if (typeof isWedge === "boolean") {
    const [face, deep] = isWedge ? ofWedge() : ofBlock();
    return { face, deep };
  }
  const [f1, d1] = ofWedge(), [f0, d0] = ofBlock();
  return { face: select(isWedge, f1, f0), deep: select(isWedge, d1, d0) };
}

/** A block or a wedge where it stands, or as far as it has shifted in one piece. */
function standing(isWedge: boolean, wedge: WedgeSpec): Drawn {
  const iPS: N = attribute("iPosShade", "vec4"), iSz: N = attribute("iSize", "vec4"), iWear: N = attribute("iWear", "vec4");
  const corner: N = positionGeometry, at: N = vec3(sign(corner.x), sign(corner.y), sign(corner.z));
  const half: N = (iSz.xyz as N).add(CLOSE);
  const whole: N = isWedge ? corner.add(at.mul(vec3(CLOSE * 0.6, CLOSE, 0))) : corner.mul(half);
  // Where a neighbour has gone the corners of the bared face are broken back, each its own way: a breach has a ragged edge.
  const bared = (bit: number): N => mod(floor(iWear.x.add(0.5).div(2 ** bit)), 2);
  const lost: N = vec3(select(at.x.greaterThan(0), bared(0), bared(1)), select(at.y.greaterThan(0), bared(2), bared(3)), select(at.z.greaterThan(0), bared(4), bared(5)));
  const chance = (k: number): N => fract(iPS.w.mul(k).add(at.dot(vec3(0.37, 0.61, 0.23))));
  const back: N = vec3(chance(31.7).mul(0.34), chance(57.3).mul(0.17), chance(83.1).mul(0.2)).mul(lost);
  // (256 more: it is drawn as rubble instead, rubble.ts.)
  const gone: N = step(255.5, iWear.x);
  return { local: whole.sub(at.mul(back)).mul(gone.oneMinus()), ...faceOf(whole, normalGeometry, half, wedgeShape(wedge), isWedge), torn: float(0) };
}

/** A broken one: its lumps still fit together where it has only just left its place, and lie anyhow once it has come down. */
function broken(wedge: WedgeSpec): { drawn: Drawn; n: N } {
  const iPS: N = attribute("iPosShade", "vec4"), iSz: N = attribute("iSize", "vec4"), lump: N = attribute("aLump", "vec4");
  const W = wedgeShape(wedge), isWedge: N = iSz.x.lessThan(0.001);
  // Turned over two ways or none, so there are four ways for a block to break.
  const k: N = floor(fract(iPS.w.mul(77.7)).mul(4)), sx: N = select(k.lessThan(1.5), float(1), float(-1)), sy: N = select(mod(k, 2).lessThan(0.5), float(1), float(-1));
  const turn: N = vec3(sx, sy, sx.mul(sy));
  const fit = (v: N): N => select(isWedge, vec3(v.x.mul(v.z.mul(W.half).add(W.mid).add(W.rc)).mul(W.tan), v.y.mul(W.hy), v.z.mul(W.half).add(W.mid)), v.mul(iSz.xyz));
  const at: N = fit(positionGeometry.mul(turn)), mid: N = fit(lump.xyz.mul(turn)), n: N = normalGeometry.mul(turn);
  const chance = (q: number): N => fract(iPS.w.mul(q).add(lump.w.mul(0.618034)).add(q * 0.37)).sub(0.5);
  // At the edge of a breach it still stands: its lumps are shaken on the side that is bare, and some of them have gone with its neighbour.
  const wear: N = attribute("iWear", "vec4").x, bare = (bit: number): N => mod(floor(wear.add(0.5).div(2 ** bit)), 2);
  const way: N = lump.xyz.mul(turn);
  const toBare: N = max(max(bare(0).mul(way.x), bare(1).mul(way.x.negate())), max(bare(2).mul(way.y), max(bare(4).mul(way.z), bare(5).mul(way.z.negate())))).mul(step(wear, 127.5));
  const gone: N = step(0.14, toBare).mul(step(chance(53.9), 0.02));
  const loose: N = max(iSz.w, smoothstep(-0.2, 0.6, toBare).mul(0.4));
  const spin: N = normalize(vec4(vec3(chance(41.3), chance(67.9), chance(29.1)).mul(loose).mul(0.75), 1));
  const local: N = mid.mul(loose.mul(0.05).add(1)).add(qrot(spin, at.sub(mid).mul(loose.mul(-0.07).add(1)).mul(gone.oneMinus()))).add(vec3(chance(13.7), chance(19.3), chance(23.9)).mul(loose).mul(0.24));
  return { drawn: { local, ...faceOf(at, n, iSz.xyz, W, isWedge), torn: attribute("aTorn", "float").add(chance(61.7).add(0.5).mul(0.4)) }, n };
}

export function masonry(style: StylePreset, wedge: WedgeSpec, noise: THREE.Texture, kind: MasonryKind): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-${kind}`;
  mat.metalness = 0;
  const S = style.stone, B = style.brick;

  // --- the piece in the world ---------------------------------------------------
  const iPS: N = attribute("iPosShade", "vec4"), iQ: N = attribute("iQuat", "vec4"), iSz: N = attribute("iSize", "vec4");
  const made = kind === "rubble" ? broken(wedge) : { drawn: standing(kind === "wedge", wedge), n: normalGeometry as N };
  const { local, face: onFace, deep: through, torn: tornAt } = made.drawn;
  mat.positionNode = Fn(() => {
    normalLocal.assign(qrot(iQ, made.n));
    return qrot(iQ, local).add(iPS.xyz);
  })();
  const p: N = varying(local, "vLocal"), n: N = varying(made.n, "vLocalN"), q: N = varying(iQ, "vTurn");
  const base: N = varying(attribute("iColor", "vec4"), "vCol");
  const home: N = varying(attribute("iHome", "vec4"), "vHome"), gap: N = varying(attribute("iOpen", "vec4"), "vOpen");
  const wear: N = varying(attribute("iWear", "vec4"), "vWear");
  const spot: N = varying(onFace, "vFace"), wall: N = varying(through, "vThrough");
  // Its own chance number, which of its faces looks indoors, and whether this face was inside it once.
  const own: N = varying(vec3(iPS.w, kind === "stone" ? iSz.w : float(0), tornAt), "vOwn"), shade: N = own.x, inside: N = own.y, torn: N = step(0.5, own.z);

  // --- the face this pixel is on ------------------------------------------------
  const an: N = abs(n);
  const onX: N = an.x.greaterThan(max(an.y, an.z)), onY: N = an.y.greaterThan(max(an.x, an.z)), upright: N = yes(onY).oneMinus();
  const fu: N = spot.x, fv: N = spot.y, hu: N = spot.z, hv: N = spot.w;
  /** How far in from the wall's own two faces (m). */
  const deep: N = wall.y.sub(abs(wall.x));
  // iColor.w: 1 for brick, 2 more for castle 1's, 4 more for a stone that is dressed (cut square, laid whole).
  const flags: N = floor(base.w.add(0.5));
  const brick: N = mod(flags, 2), second: N = mod(floor(flags.div(2)), 2), dressed: N = step(3.5, flags), rough: N = dressed.oneMinus();
  const bits = faceBits(wear, n), isNew: N = bits.isNew, fresh: N = max(bits.fresh, torn);
  const old: N = fresh.oneMinus(), aged: N = old.mul(isNew.oneMinus());

  // --- the stones it is built of --------------------------------------------------
  const r = (k: number, more: N = float(0)): N => fract(shade.mul(k).add(more));
  const high: N = hv.mul(2), wide: N = hu.mul(2);
  const y: N = fv.add(hv).div(high);
  // (What men walk on is paved with slabs, on the dressed courses too; and a merlon is two courses of dressed stones.)
  const tall: N = step(0.7, high).mul(upright);
  const laid: N = max(rough, max(yes(onY).mul(step(1.5, max(high, wide))), tall));
  const two: N = max(step(0.36, r(17.31)), tall).mul(step(0.34, high)).mul(laid);
  const split: N = mix(float(0.36), float(0.64), r(43.7));
  const row: N = two.mul(step(split, y));
  const y0: N = row.mul(split), y1: N = mix(float(1), split, two.mul(row.oneMinus()));
  const many: N = mix(float(1), clamp(floor(wide.div(mix(float(0.66), float(0.44), two)).mul(r(71.3, row.mul(0.37)).mul(0.6).add(0.72)).add(0.5)), 1, 5), laid);
  const x: N = clamp(fu.add(hu).div(wide), 0, 0.9999).mul(many);
  /** How far the joint before stone k is off its even place. */
  const off = (k: N): N => r(37.7, k.mul(0.618).add(row.mul(0.29))).sub(0.5).mul(0.46).mul(step(0.5, k)).mul(step(k, many.sub(0.5)));
  const c0: N = floor(x), part: N = x.sub(c0);
  const col: N = c0.add(step(off(c0.add(1)).add(1), part)).sub(yes(part.lessThan(off(c0))));
  const each: N = wide.div(many);
  const left: N = x.sub(col.add(off(col))).mul(each), right: N = col.add(1).add(off(col.add(1))).sub(x).mul(each);
  const under: N = y.sub(y0).mul(high), over: N = y1.sub(y).mul(high);
  const which: N = col.add(row.mul(5));
  const r1: N = r(97.3, which.mul(0.618034)), r2: N = r(53.1, which.mul(0.7548777)), r3: N = r(131.7, which.mul(0.5698403));

  // The dabs it is painted in: read from its own corner of the sheet.
  const face: N = vec2(fu, fv).div(STONE_SHEET_SPAN);
  const dabs: N = texture(stoneTexture(), face.add(vec2(r1.mul(7.3), r2.mul(5.1)))).grad(face.dFdx(), face.dFdy());
  const crumble: N = dabs.a.sub(0.5);
  // Across the valley a stone is no bigger than a pixel or two: what sets one off from the next fades, or the wall would swarm as you look about.
  const coarse: N = max(length(face.dFdx()), length(face.dFdy())).mul(STONE_SHEET_SPAN), clear: N = until(0.07, 0.3, coarse);

  // How far from its nearest edge: corners round, the line crumbled.
  const du: N = min(left, right), dv: N = min(under, over);
  const round: N = mix(float(0.012), mix(float(0.022), float(0.06), r3), rough);
  const straight: N = min(du, dv);
  const edge: N = select(max(du, dv).lessThan(round), round.sub(length(vec2(round.sub(du), round.sub(dv)))), straight);
  const px: N = max(fwidth(straight), 1e-5);
  const d: N = edge.add(crumble.mul(mix(float(0.006), float(0.022), rough)).mul(clamp(float(0.02).div(px), 0, 1)));
  const half: N = mix(float(FINE_JOINT), float(JOINT), rough);
  // (Far off a joint is thinner than a pixel: it takes only its share of one, and the net of lines is gone.)
  const share: N = clamp(half.div(px.mul(1.5)), 0, 1);
  const joint: N = smoothstep(half.sub(px), half.add(px), d).oneMinus().mul(share).mul(torn.oneMinus());
  // Which way the worn shoulder leans: to the nearest edge.
  const toU: N = select(left.lessThan(right), float(-1), float(1)), toV: N = select(under.lessThan(over), float(-1), float(1));
  const nearU: N = max(round.sub(du), 0), nearV: N = max(round.sub(dv), 0), both: N = nearU.mul(nearV).greaterThan(0);
  const lean: N = select(both, normalize(vec2(nearU, nearV).add(1e-4)), select(du.lessThan(dv), vec2(1, 0), vec2(0, 1))).mul(vec2(toU, toV));
  const shoulder: N = mix(float(0.014), mix(float(0.018), float(0.038), r2), rough);
  const slope: N = clamp(d.sub(half).div(shoulder), 0, 1).oneMinus().mul(joint.oneMinus()).mul(clamp(shoulder.div(px.mul(1.4)), 0, 1)).mul(0.85).mul(torn.oneMinus());

  // --- the bricks -------------------------------------------------------------------
  const U: N = select(onX, home.y, home.x).add(fu), V: N = home.z.add(select(onY, float(0), fv));
  const bv: N = select(onY, fv, V).div(BRICK_HIGH).add(400), br: N = floor(bv), short: N = mod(br, 2);
  const bl: N = mix(float(BRICK_LONG), float(BRICK_LONG / 2), short);
  const bu: N = U.div(bl).add(short.mul(0.5)).add(4000), bc: N = floor(bu);
  const bEdge: N = min(abs(fract(bu).sub(0.5)).oneMinus().sub(0.5).mul(bl), abs(fract(bv).sub(0.5)).oneMinus().sub(0.5).mul(BRICK_HIGH));
  const bpx: N = max(fwidth(bEdge), 1e-5);
  const bJoint: N = smoothstep(float(0.0065).sub(bpx), float(0.0065).add(bpx), bEdge.add(crumble.mul(0.006))).oneMinus().mul(clamp(float(0.0065).div(bpx.mul(1.5)), 0, 1));
  const chanceB: N = hash(br.mul(57).add(bc)), chanceC: N = hash(br.mul(31).add(bc.mul(17)).add(7));

  // --- openings ----------------------------------------------------------------------
  // A slit or a window: square below and round above, with a dressed frame. Behind the wall's face you see into it: its splayed
  // sides first, then the dark (or, by night, whoever is in).
  const has: N = step(0.01, gap.z).mul(select(gap.w.lessThan(0), yes(onX), yes(onX).add(yes(onY)).oneMinus()));
  const gh: N = abs(gap.w), gz: N = gap.z;
  const gu: N = fu.sub(gap.x), gv: N = fv.sub(gap.y), spring: N = gh.sub(gz);
  const reachOf = (u: N, v: N): N => select(v.greaterThan(spring), length(vec2(u, v.sub(spring))), max(abs(u), v.negate().sub(spring)));
  const far: N = positionWorld.sub(cameraPosition).length(), soft: N = far.mul(0.0009);
  const reach: N = reachOf(gu, gv);
  const hole: N = smoothstep(gz.sub(soft), gz.add(soft), reach).oneMinus().mul(has);
  const see: N = qrot(vec4(q.xyz.negate(), q.w), positionWorld.sub(cameraPosition));
  const into: N = max(abs(select(onX, see.x, see.z)), 0.02);
  // (A slit is seen from wider aside than a window before its sides hide the dark.)
  const reveal: N = mix(float(0.12), float(0.3), step(0.2, gz));
  const gu2: N = gu.add(select(onX, see.z, see.x).div(into).mul(reveal)), gv2: N = gv.add(see.y.div(into).mul(reveal));
  const dark: N = smoothstep(gz.sub(0.03), gz.add(0.03), reachOf(gu2.mul(0.8), gv2)).oneMinus();
  // The wide ones have a stone cross in them.
  const cross2: N = min(abs(gu), abs(gv.sub(0.16)));
  const bars: N = smoothstep(float(0.035).sub(soft), float(0.035).add(soft), cross2).oneMinus().mul(step(0.2, gz)).mul(hole);
  const frame: N = smoothstep(gz.add(0.1), gz.add(0.1).add(soft), reach).oneMinus().mul(has);

  const outside: N = clamp(upright, 0, 1);
  // Which face looks into the keep's rooms.
  const room: N = max(yes(onX).mul(yes(n.x.mul(inside).greaterThan(0.5))).mul(yes(abs(inside).lessThan(1.5))), yes(onX.not()).mul(outside).mul(yes(n.z.mul(inside).greaterThan(1.5)))).mul(old);

  // Where a ball has struck and the stone held (its cracks say how hard): a scar of raw stone, dished and star-edged.
  const hurt: N = clamp(wear.z, 0, 1).mul(old).mul(upright);
  const hit: N = vec2(fu.sub(r(11.3).sub(0.5).mul(hu)), fv.sub(r(23.9).sub(0.5).mul(hv)));
  const scar: N = until(0, 0.1, length(hit.mul(vec2(1, 1.35))).sub(hurt.mul(0.4).add(0.04)).add(crumble.mul(0.3))).mul(smoothstep(0.06, 0.2, hurt));

  // --- the light on it ------------------------------------------------------------------
  // A corner that has gone turns its face, and so does a lump that has rolled over: the slope is that of the piece as it is drawn.
  const drawn: N = normalize(cross(p.dFdx(), p.dFdy()).add(vec3(0, 1e-9, 0)));
  const turned: N = drawn.mul(sign(drawn.dot(n)).add(0.001));
  const flat: N = normalize(kind === "rubble" ? turned : mix(n, turned, step(0.5, wear.x)));
  const alongU: N = select(onX, vec3(0, 0, 1), vec3(1, 0, 0)), alongV: N = select(onY, vec3(0, 0, 1), vec3(0, 1, 0));
  const isCut: N = brick.oneMinus().mul(old);
  const grain: N = vec2(dabs.g, dabs.b).sub(0.5).mul(mix(mix(float(0.55), float(1.05), rough), float(0.95), max(fresh, scar)));
  const ofStone: N = vec2(r1.sub(0.5), r3.sub(0.5)).mul(rough), ofBrick: N = vec2(chanceB.sub(0.5), chanceC.sub(0.5)).mul(0.8);
  const cant: N = mix(ofStone, ofBrick, brick).mul(old).mul(clear).mul(0.15);
  const bent: N = grain.mul(brick.mul(old).mul(0.6).oneMinus()).add(cant).add(lean.mul(slope).mul(isCut)).sub(hit.mul(scar).mul(0.8)).mul(hole.oneMinus()).mul(room.mul(-0.7).add(1));
  const lit: N = normalize(flat.add(alongU.mul(bent.x)).add(alongV.mul(bent.y)));
  mat.normalNode = normalize(transformDirection(qrot(q, lit), cameraViewMatrix));

  // --- its colours -------------------------------------------------------------------------
  const field: N = texture(noise, vec2(U, V).mul(0.083).add(second.mul(0.4)));
  const runs: N = texture(noise, vec2(U.mul(0.57), V.mul(0.043)));
  const lump: N = texture(noise, vec2(fu, fv).mul(0.56).add(vec2(shade.mul(7.1), shade.mul(3.7))));

  mat.colorNode = Fn(() => {
    const c: N = vec3(base.rgb).toVar();
    // Every stone from its own bed: greyer or more golden, lighter or darker, now and then an iron-brown one.
    const bed: N = mix(vec3(0.92, 0.97, 1.05), vec3(1.08, 1.0, 0.87), r2).mul(mix(float(0.8), float(1.14), r1));
    c.mulAssign(mix(vec3(1, 1, 1), bed, mix(float(0.45), float(1), rough).mul(brick.oneMinus()).mul(clear.mul(0.65).add(0.35))));
    c.assign(mix(c, c.mul(vec3(0.78, 0.68, 0.6)), step(0.95, r3).mul(rough).mul(clear)));
    const dab: N = dabs.r.sub(0.5);
    c.mulAssign(dab.mul(mix(float(0.26), float(0.62), rough)).add(1));
    // Light catches the upper edge of a stone, and its foot is in its own shade.
    const rim: N = until(0.012, 0.05, over).mul(0.13).sub(until(0.01, 0.075, under).mul(0.17)).mul(clamp(float(0.05).div(px), 0, 1)).mul(outside);
    c.mulAssign(rim.add(1));
    // The mortar: pale, dark only where the stone above hangs over it.
    const inJoint: N = select(under.lessThan(over), half.sub(under), half.add(over)).div(half.mul(2));
    const bedding: N = mix(color(S.mortar).mul(0.62), color(S.mortar), clamp(inJoint, 0, 1)).mul(dab.mul(0.5).add(1));
    c.assign(mix(c, mix(bedding, c.mul(0.8), 0.25), joint));

    // Brick: long courses and short ones, each brick its own tint, some burnt dark in the clamp, and diamonds of those on towers and keep.
    const cu: N = bc.add(0.5).sub(short.mul(0.5)).mul(bl), cv: N = br.add(0.5).mul(BRICK_HIGH);
    const diamond: N = min(abs(fract(cu.add(cv).div(2.6)).sub(0.5)), abs(fract(cu.sub(cv).div(2.6)).sub(0.5))).mul(2.6);
    const burnt: N = max(step(diamond, 0.085).mul(step(9.0, home.w)).mul(0.8), step(0.93, chanceB).mul(0.8));
    const bricks: N = until(0.03, 0.13, coarse);
    const b: N = base.rgb.mul(mix(vec3(0.8, 0.84, 0.86), vec3(1.2, 1.05, 0.96), mix(float(0.5), chanceB, bricks))).mul(chanceC.sub(0.5).mul(0.22).mul(bricks).add(1)).mul(dab.mul(0.5).add(1)).toVar();
    b.assign(mix(b, base.rgb.mul(vec3(0.42, 0.52, 0.72)), burnt.mul(bricks.mul(0.6).add(0.4))));
    b.assign(mix(b, color(B.mortar).mul(dab.mul(0.4).add(1)), bJoint.mul(0.85)));
    c.assign(mix(c, b, brick));

    // --- the weather
    const below: N = home.w.sub(V), topped: N = step(0.5, home.w).mul(outside);
    const n1: N = field.r.sub(0.5), n2: N = field.g.sub(0.5), thread: N = runs.g.sub(0.5);
    // Broad tones first: these are what is left of a wall from across the valley.
    c.mulAssign(n1.mul(0.5).mul(old).add(1));
    c.assign(mix(c, c.mul(vec3(0.8, 0.84, 0.76)), smoothstep(0.02, 0.24, n2).mul(0.6).mul(aged)));
    // Where the rain leaves the wall walk, gap by gap, some of the runs long and some short.
    const k: N = U.div(CRENEL), gate: N = floor(k.add(0.5)), aside: N = abs(k.sub(gate)).mul(CRENEL);
    const long: N = mix(float(1.4), float(7.0), fract(gate.mul(0.618).add(home.w.mul(0.13)).add(0.31)));
    const run: N = until(0.05, 0.62, aside.add(thread.mul(0.9))).mul(until(long.mul(0.15), long, below));
    const drip: N = smoothstep(0.06, 0.24, runs.r.sub(0.5)).mul(until(0.5, 6.5, below));
    const brow: N = until(0.35, 2.3, below.add(n2.mul(3.0)));
    const grey: N = clamp(max(run, brow.mul(0.8)).add(drip.mul(0.62)), 0, 1).mul(step(0.0, below)).mul(topped).mul(aged).mul(room.oneMinus());
    c.assign(mix(c, c.mul(mix(vec3(0.42, 0.42, 0.41), vec3(0.42, 0.4, 0.42), brick)), grey));
    // The battlements stand out in the weather: streaked grey under their caps, with lichen in pale rounds.
    const crown: N = step(below, -0.02).mul(step(0.5, home.w)).mul(aged);
    c.assign(mix(c, c.mul(vec3(0.58, 0.59, 0.58)), crown.mul(outside).mul(smoothstep(-0.04, 0.16, thread.add(n1.mul(0.5)))).mul(0.75)));
    c.assign(mix(c, mix(vec3(0.44, 0.43, 0.3), vec3(0.5, 0.36, 0.13), step(0.62, lump.g)).mul(dab.mul(0.9).add(1)), crown.mul(smoothstep(0.1, 0.15, lump.b.sub(0.5).add(crumble.mul(0.2)))).mul(0.6)));
    // Damp and green at the foot.
    const foot: N = until(0.1, 2.1, V.add(n1.mul(3.4)).add(thread.mul(1.2))).mul(aged);
    c.assign(mix(c, c.mul(vec3(0.6, 0.62, 0.47)), foot.mul(0.85)));
    const moss: N = smoothstep(0.02, 0.2, n2.add(crumble.mul(0.35)).add(joint.mul(0.12))).mul(max(foot, smoothstep(0.55, 0.95, normalWorld.y).mul(0.6).mul(aged)));
    c.assign(mix(c, color(S.mossColor).mul(dab.mul(0.9).add(0.95)), moss.mul(mix(S.moss, S.moss * 0.4, brick))));
    // Soot out of the loops and windows, and what the rain washes off their sills.
    const above: N = gv.sub(gh), soot: N = until(0.1, 1.4, above.add(thread.mul(1.1))).mul(until(gz.mul(0.4), gz.add(0.42), abs(gu).sub(above.mul(0.12)).add(thread.mul(0.4)))).mul(step(0.0, above));
    const down: N = gv.negate().sub(gh), wash: N = until(0.0, 1.9, down).mul(until(gz.mul(0.3), gz.add(0.2), abs(gu).add(thread.mul(0.5)))).mul(step(0.0, down));
    c.assign(mix(c, c.mul(vec3(0.25, 0.235, 0.23)), max(soot.mul(0.95), wash.mul(0.5)).mul(has).mul(aged)));
    // Stone the masons laid stays a shade paler.
    c.mulAssign(isNew.mul(0.16).add(1));

    // The keep's rooms: limewash, smoked above, come off in places, with a painted band at the height of a man's hand.
    const inRoom: N = mod(V, 6.5), lime: N = vec3(0.66, 0.6, 0.49).mul(dab.mul(0.35).add(1)).mul(n1.mul(0.4).add(1)).toVar();
    const band: N = until(0.0, 0.02, abs(inRoom.sub(1.72)).sub(0.13)).add(until(0.0, 0.012, abs(inRoom.sub(2.02)).sub(0.022)));
    lime.assign(mix(lime, mix(vec3(0.3, 0.09, 0.055), vec3(0.09, 0.12, 0.17), second), band.mul(0.8).mul(until(0.25, 0.35, lump.g.sub(0.35)))));
    lime.mulAssign(mix(float(1), float(0.6), smoothstep(3.6, 6.4, inRoom)));
    c.assign(mix(c, lime, room.mul(until(0.62, 0.66, lump.g.mul(0.6).add(field.g.mul(0.4))))));

    // Broken: raw stone, and between the wall's two skins the rubble and mortar it is filled with.
    const raw: N = mix(vec3(0.54, 0.485, 0.39), vec3(0.43, 0.17, 0.095), max(brick, second.mul(0.6)).mul(second)).mul(dab.mul(1.5).add(1)).mul(mix(float(0.74), float(1.12), r1));
    const lumps: N = smoothstep(0.03, 0.13, lump.b);
    const fill: N = mix(vec3(0.27, 0.235, 0.185), raw.mul(lump.g.sub(0.5).mul(2.2).add(0.92)), lumps);
    const core: N = smoothstep(SKIN - 0.03, SKIN + 0.03, deep.add(crumble.mul(0.12))).mul(yes(max(hu, hv).greaterThan(0.55)));
    c.assign(mix(c, mix(raw, fill, core), fresh));
    if (kind === "rubble") c.mulAssign(mix(vec3(0.7, 0.73, 0.76), vec3(1.14, 1.08, 0.97), own.z.sub(torn).mul(2.5)));
    c.assign(mix(c, raw.mul(clamp(length(hit).mul(1.6).add(0.75), 0, 1.2)), scar.mul(0.9)));

    // Chipped arrises (High and Ultra): raw stone in the light.
    const chip: N = smoothstep(0.17, 0.27, crumble).mul(until(0.03, 0.085, edge)).mul(joint.oneMinus()).mul(WEAR_CHIPS).mul(isCut).mul(clamp(float(0.03).div(px), 0, 1));
    c.assign(mix(c, c.mul(vec3(1.34, 1.3, 1.2)), chip));
    // Cracks run out from there, crooked, never thinner than the eye can follow from the guns; and the joints about it have opened.
    const crack = (k: number, bend: N): N => {
      const a: N = r(k * 23.7 + 5.3).add(k).mul(3.1416 / 3), off: N = abs(hit.x.mul(sin(a)).add(hit.y.mul(cos(a))).add(bend.sub(0.5).mul(0.3)).add(crumble.mul(0.035)));
      return until(px.mul(0.5), px.mul(1.3).add(0.011), off).mul(until(hurt.mul(0.45), hurt.mul(1.5), length(hit)));
    };
    const cracks: N = max(max(crack(0, lump.r), crack(1, lump.g)), crack(2, lump.b)).mul(smoothstep(0.1, 0.3, hurt));
    c.mulAssign(max(cracks, max(joint, bJoint.mul(brick)).mul(smoothstep(0.05, 0.4, hurt))).mul(0.78).oneMinus());
    // Scorch (patchy char, heaviest on faces turned up) and the dust that has settled.
    c.assign(sootOver(c, wear.y, lump.g.mul(0.6).add(lump.r.mul(0.4)), dabs.r));
    c.assign(dustOver(c, wear.w, dabs.r));
    // Each castle's own stone (its tint for this battle), then what is cut into it.
    c.mulAssign(mix(WEATHER.stone[0], WEATHER.stone[1], second));
    c.assign(mix(c, c.mul(0.25).add(vec3(0.36, 0.33, 0.27)), frame.mul(0.6)));
    c.assign(mix(c, mix(c.mul(0.3), vec3(0.018, 0.016, 0.02), dark), hole.mul(bars.oneMinus())));
    return c;
  })();
  mat.roughnessNode = clamp(float(S.roughness).add(dabs.r.sub(0.5).mul(-0.3)).add(fresh.mul(0.1)), 0.5, 1.0);
  applyCloudShadow(mat);
  const m = mat as unknown as { emissiveNode: N };
  // Lit windows at night (the wide ones: a slit shows only a thread).
  const warm: N = hole.mul(bars.oneMinus()).mul(WEATHER.night).mul(smoothstep(0.06, 0.3, gz)).mul(dark.mul(0.75).add(0.25));
  // And the light that comes back off the ground and the other walls, so a wall in the shade keeps its colour and does not go black.
  const air: N = vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(0.075);
  m.emissiveNode = m.emissiveNode.add(air).add(vec3(1.0, 0.52, 0.2).mul(warm).mul(1.5));
  return mat;
}
