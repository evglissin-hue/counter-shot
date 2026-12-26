// Materials for the instanced castle pieces that are not masonry (that is
// masonry.ts): wood (gate leaves, keep platform), plaster (house walls), roofs
// and the banner poles. The instancing code (custom position + quaternion
// attributes) is shared with the shadow proxies.

import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
  atan,
  attribute,
  clamp,
  color,
  diffuseColor,
  float,
  floor,
  fract,
  hash,
  length,
  max,
  min,
  mix,
  normalGeometry,
  normalLocal,
  positionGeometry,
  positionWorld,
  select,
  sign,
  sin,
  smoothstep,
  step,
  texture,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import type { WedgeSpec } from "@keepfall/content";
import type { StylePreset } from "./styles";
import { N, aaLine, boxUV, qrot, until } from "./tslUtils";
import { applyCloudShadow } from "./clouds";
import { WEATHER } from "./weather";
import { log, rock } from "./greatStones";
import { masonry, stoneTexture } from "./masonry";
import { emberGlow, wearFinish, wearVarying } from "./wearShading";

export type GroupKind = "stone" | "wedge" | "rock" | "log" | "wood" | "plaster" | "roof" | "pole" | "iron";

export interface InstanceNodes {
  local: N;
  vLocal: N;
  vN: N;
  vSize: N;
  vCol: N;
  vShade: N;
}

/** Timber that has left its place was torn from it: how far each corner of a piece is drawn in along its length (m). */
function tornEnds(iSz: N, iPS: N): N {
  const s: N = iSz.xyz, at: N = positionGeometry, isX: N = s.x.greaterThan(max(s.y, s.z)), isY: N = s.y.greaterThan(max(s.x, s.z));
  const back: N = fract(iPS.w.mul(37.7).add(at.dot(vec3(0.37, 0.61, 0.23)))).mul(min(max(s.x, max(s.y, s.z)).mul(0.4), 0.42)).mul(step(127.5, attribute("iWear", "vec4").x));
  return select(isX, vec3(1, 0, 0), select(isY, vec3(0, 1, 0), vec3(0, 0, 1))).mul(sign(at)).mul(back);
}

/**
 * Hook the custom instancing into a node material: per-instance position and
 * quaternion (dynamic) plus half extents and colour (static). `torn`: a piece
 * of timber, whose ends are torn once it has come down.
 */
export function applyInstancing(mat: THREE.NodeMaterial, isWedge = false, torn = false): InstanceNodes {
  const iPS = attribute("iPosShade", "vec4");
  const iQ = attribute("iQuat", "vec4");
  const iSz = attribute("iSize", "vec4");
  const iCol = attribute("iColor", "vec4");
  const local: N = isWedge ? positionGeometry : positionGeometry.mul((iSz as N).xyz).sub(torn ? tornEnds(iSz, iPS) : 0);
  mat.positionNode = Fn(() => {
    normalLocal.assign(qrot(iQ, normalGeometry));
    return qrot(iQ, local).add((iPS as N).xyz);
  })();
  return {
    local,
    vLocal: varying(local, "vLocal"),
    vN: varying(normalGeometry, "vLocalN"),
    vSize: varying(iSz, "vSize"),
    vCol: varying(iCol, "vCol"),
    vShade: varying((iPS as N).w, "vShade"),
  };
}

interface Ctx {
  style: StylePreset;
  wedge: WedgeSpec;
  noise: THREE.Texture;
}

function newMaterial(style: StylePreset): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.metalness = 0;
  return m;
}

/** The light that comes back off the ground and the walls around, so timber or tile in the shade keeps its colour. */
function bounce(mat: THREE.MeshStandardNodeMaterial, k: number) {
  const m = mat as unknown as { emissiveNode: N | null };
  const back: N = vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(k);
  m.emissiveNode = m.emissiveNode ? m.emissiveNode.add(back) : back;
}

/** Where on the face, shifted from piece to piece: a row of like boards chars and glows each in its own way. */
const own = (I: { vShade: N }, at: N): N => at.add(vec2(I.vShade.mul(23.0), I.vShade.mul(11.0)));

/** 3.7: timber glows while it burns. `at`: metres on the face. */
function embers(mat: THREE.MeshStandardNodeMaterial, wear: N, noise: THREE.Texture, at: N) {
  const m = mat as unknown as { emissiveNode: N | null };
  const glow = emberGlow(wear, noise, at);
  m.emissiveNode = m.emissiveNode ? m.emissiveNode.add(glow) : glow;
}

function wood(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-wood`;
  const I = applyInstancing(mat, false, true);
  const p: N = I.vLocal;
  const n: N = I.vN;
  const sz: N = I.vSize.xyz;
  // Boards and gate leaves show planks; beams (one long axis, a squarish section:
  // stringers, sills, posts, rails) show grain along their length and end grain on the cuts.
  const isX: N = sz.x.greaterThan(sz.y).and(sz.x.greaterThan(sz.z));
  const isY: N = sz.y.greaterThan(sz.x).and(sz.y.greaterThan(sz.z));
  const L: N = select(isX, sz.x, select(isY, sz.y, sz.z));
  const S: N = min(sz.x, min(sz.y, sz.z));
  const M: N = sz.x.add(sz.y).add(sz.z).sub(L).sub(S);
  const isBeam: N = L.greaterThan(M.mul(3.0)).and(M.lessThan(S.mul(2.3)));
  const beamAlong: N = select(isX, p.x, select(isY, p.y, p.z));
  const beamA: N = select(isX, p.y, p.x);
  const beamB: N = select(isX.or(isY), p.z, p.y);
  const endFace: N = abs(select(isX, n.x, select(isY, n.y, n.z))).greaterThan(0.5);
  const wear: N = wearVarying();
  const isGate: N = I.vSize.y.greaterThan(I.vSize.x);
  // Boards lie flat, or (3.7: a gallery's breastwork) stand on edge, their planks one over another.
  const isWall: N = sz.z.lessThan(sz.y.mul(0.6)).and(sz.x.greaterThan(sz.y));
  const across: N = select(isGate, p.x, select(isWall, p.y, p.z));
  const along: N = select(isGate, p.y, p.x);
  const plankW = 0.27;
  const pc: N = across.div(plankW).add(7.0);
  const plank: N = floor(pc);
  const seamDist: N = float(0.5).sub(abs(fract(pc).sub(0.5))).mul(plankW);
  mat.colorNode = Fn(() => {
    // Planks.
    const grain = texture(noise, vec2(across.mul(2.2).add(plank.mul(0.37)), along.mul(0.18))).g;
    const tint = hash(plank.add(I.vShade.mul(97.0)).add(13.0)).mul(0.3).add(0.85);
    const c: N = mix(color(style.woodDark), color(style.wood), grain.mul(0.9).add(0.25)).mul(tint).toVar();
    c.assign(mix(c, color(style.woodDark).mul(0.55), aaLine(seamDist, 0.014)));
    // Iron bands across the gate leaves.
    const band = max(aaLine(abs(p.y.sub(1.35)), 0.09), aaLine(abs(p.y.add(1.35)), 0.09)).mul(select(isGate, 1.0, 0.0));
    // A stud through every plank where a band crosses it.
    const stud: N = float(1).sub(smoothstep(0.026, 0.036, length(vec2(fract(pc).sub(0.5).mul(plankW), min(abs(p.y.sub(1.35)), abs(p.y.add(1.35))))))).mul(select(isGate, 1.0, 0.0));
    c.assign(mix(c, color(style.iron), band));
    c.assign(mix(c, color(style.iron).mul(2.4).add(0.03), stud));
    // Beams: long streaks of grain, checks (cracks) along the length, darker arrises; pale end grain with rings.
    const bg = texture(noise, vec2(beamAlong.mul(0.12).add(I.vShade.mul(17.0)), beamA.add(beamB).mul(2.6))).g;
    const check = aaLine(abs(fract(beamA.add(beamB).mul(3.1).add(bg.mul(0.6))).sub(0.5)), 0.03).mul(0.6);
    const edge = smoothstep(0.6, 1.0, max(abs(beamA).div(max(sz.x, 0.01)), abs(beamB).div(max(sz.z, 0.01))));
    const beam: N = mix(color(style.woodDark), color(style.wood), bg.mul(0.85).add(0.2)).mul(hash(I.vShade.mul(131.0)).mul(0.25).add(0.85)).toVar();
    beam.assign(mix(beam, color(style.woodDark).mul(0.6), check.add(edge.mul(0.25))));
    const rings = sin(length(vec2(beamA, beamB)).mul(70.0).add(bg.mul(4.0))).mul(0.5).add(0.5);
    const endGrain = mix(color(0x8a7a62), color(0x5f5141), rings.mul(0.55)).mul(0.9);
    beam.assign(mix(beam, endGrain, select(endFace, 1.0, 0.0)));
    const w: N = mix(c, beam, select(isBeam, 1.0, 0.0)).toVar();
    // Where it was torn off it is pale, in long splinters.
    const fibre: N = texture(noise, vec2(beamA.add(beamB).mul(2.9), beamAlong.mul(0.35)).add(I.vShade.mul(7.0)));
    const raw: N = until(0.02, 0.34, L.sub(abs(beamAlong)).add(fibre.r.sub(0.5).mul(0.9)).add(0.06)).mul(step(127.5, wear.x));
    w.assign(mix(w, vec3(0.5, 0.36, 0.19).mul(fibre.g.mul(0.9).add(0.5)), raw.mul(0.85)));
    // Weathered grey timber: silvered on top, darker and damp low down (and just above the water).
    w.mulAssign(mix(0.62, 1.0, smoothstep(-0.9, 1.2, positionWorld.y)));
    return wearFinish(w, wear, noise, own(I, boxUV(p, n)));
  })();
  mat.roughness = 0.88;
  applyCloudShadow(mat);
  bounce(mat, 0.09);
  embers(mat, wear, noise, own(I, boxUV(p, n)));
  return mat;
}

function plaster(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-plaster`;
  const I = applyInstancing(mat);
  const p: N = I.vLocal;
  const n: N = I.vN;
  const sz: N = I.vSize;
  const sideZ: N = abs(n.z).greaterThan(0.5);
  const sideX: N = abs(n.x).greaterThan(0.5);
  const u: N = select(sideZ, p.x, p.z);
  const L: N = select(sideZ, sz.x, sz.z).mul(2.0);
  const v: N = p.y;
  const H: N = sz.y;
  const big: N = sideZ.or(sideX);
  const wear: N = wearVarying();
  // Windows, spaced along the wall.
  const count: N = max(floor(L.div(2.3)), 1.0);
  const cell: N = L.div(count);
  const wx: N = fract(u.add(L.mul(0.5)).div(cell)).sub(0.5).mul(cell);
  const wy: N = v.sub(H.mul(0.12));
  const dx: N = abs(wx).sub(0.34), dy: N = abs(wy).sub(0.42);
  const wall: N = select(big, 1.0, 0.0);
  const win: N = float(1).sub(step(0.0, max(dx, dy))).mul(wall);
  // Lead between small panes, a post and a rail through the middle.
  const lead: N = max(aaLine(abs(fract(wx.add(wy).mul(5.2)).sub(0.5)).div(7.3), 0.007), aaLine(abs(fract(wx.sub(wy).mul(5.2)).sub(0.5)).div(7.3), 0.007));
  const bars: N = max(aaLine(abs(wx), 0.022), aaLine(abs(wy.sub(0.08)), 0.018));
  mat.colorNode = Fn(() => {
    const tex = texture(noise, boxUV(p, n).mul(0.6).add(I.vShade.mul(11.0)));
    const c: N = color(style.plaster).mul(tex.r.sub(0.5).mul(0.2).add(1.0)).toVar();
    // Damp at the bottom, and rain run down from the eaves.
    c.mulAssign(mix(0.78, 1.0, smoothstep(0.0, 0.9, positionWorld.y)));
    c.mulAssign(float(1).sub(smoothstep(0.5, 0.75, texture(noise, vec2(u.mul(0.9), v.mul(0.06)).add(I.vShade.mul(7.0))).r).mul(0.18)));
    // Here and there it has come off the wattle.
    const bared: N = texture(noise, boxUV(p, n).mul(0.23).add(I.vShade.mul(5.0)));
    const off: N = smoothstep(0.7, 0.72, bared.g.mul(0.75).add(tex.g.mul(0.25)));
    c.assign(mix(c, color(0x7a6244).mul(sin(v.mul(70.0)).mul(0.16).add(0.86)), off.mul(0.75)));
    {
      // Half timbering: corner posts, sill and head beams, a rail, and a brace in each corner.
      const edge: N = L.mul(0.5).sub(abs(u)), rise: N = v.add(H.mul(0.42));
      const post = aaLine(edge, 0.16);
      const beamTop = aaLine(H.sub(v), 0.14);
      const beamBot = aaLine(v.add(H), 0.16);
      const mid = aaLine(abs(rise), 0.07);
      const brace = aaLine(abs(edge.sub(0.16).sub(rise.mul(0.55))).mul(0.88), 0.055).mul(step(0.0, rise)).mul(step(edge, 0.95));
      const stud = aaLine(abs(fract(u.add(L.mul(0.5)).div(cell)).sub(0.5).abs().sub(0.5)).mul(cell), 0.055);
      const timber: N = max(max(max(post, beamTop), max(beamBot, mid)), max(brace, stud)).mul(wall);
      const grain: N = texture(noise, vec2(u.mul(1.7), v.mul(1.7)).add(I.vShade.mul(3.0))).g;
      c.assign(mix(c, color(style.timber).mul(grain.mul(0.5).add(0.75)), clamp(timber, 0, 1)));
    }
    // Shutters in the lord's colour, long weathered, and the frame between them.
    const near: N = step(-75.0, positionWorld.z);
    const paint: N = mix(WEATHER.cloth[1], WEATHER.cloth[0], near).mul(0.4).add(vec3(0.05, 0.045, 0.035)).mul(tex.g.mul(0.5).add(0.7));
    const leafOf: N = step(0.08, dx).mul(step(dx, 0.4)).mul(step(dy, 0.04)).mul(wall);
    const slat: N = aaLine(abs(fract(dx.mul(9.5)).sub(0.5)).div(9.5), 0.009);
    c.assign(mix(c, paint.mul(float(1).sub(slat.mul(0.45))), leafOf));
    const frame: N = float(1).sub(step(0.0, max(dx.sub(0.08), dy.sub(0.08)))).mul(wall).sub(win);
    c.assign(mix(c, color(style.timber).mul(1.15), clamp(frame, 0, 1)));
    // Glass: dark, a little of the sky at its top.
    const glass: N = mix(vec3(0.045, 0.045, 0.05), vec3(0.17, 0.18, 0.19), smoothstep(-0.4, 0.4, wy));
    c.assign(mix(c, mix(mix(glass, vec3(0.03, 0.03, 0.035), lead), color(style.timber), bars), win));
    return wearFinish(c, wear, noise, own(I, boxUV(p, n)));
  })();
  // Which panes are lit after dark: every other window or so.
  const vLit: N = win.mul(float(1).sub(max(lead.mul(0.7), bars))).mul(step(0.35, hash(floor(u.add(L.mul(0.5)).div(cell)).add(I.vShade.mul(317.0)))));
  mat.roughness = 0.92;
  applyCloudShadow(mat);
  bounce(mat, 0.05);
  // Somebody is at home after dark.
  const m = mat as unknown as { emissiveNode: N };
  m.emissiveNode = m.emissiveNode.add(vec3(1.0, 0.52, 0.2).mul(vLit).mul(WEATHER.night).mul(0.85));
  // The fire is inside before it is through: its windows light first.
  embers(mat, wear, noise, own(I, boxUV(p, n)));
  m.emissiveNode = m.emissiveNode.add(vec3(1.0, 0.36, 0.08).mul(win).mul(float(1).sub(bars)).mul(clamp(wear.z.sub(1), 0, 1)).mul(2.4));
  return mat;
}

function roof(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-roof`;
  const I = applyInstancing(mat);
  const p: N = I.vLocal;
  const n: N = I.vN;
  const top: N = n.y.greaterThan(0.5);
  const up: N = p.z.mul(I.vCol.w);
  // Shingles in rows, half a one on from row to row, each hanging a little lower or higher over the one below than its neighbour.
  const ROW = 0.3, WIDE = 0.32;
  const rows: N = up.div(ROW).add(40.0), low: N = floor(rows);
  const columns = (row: N): N => p.x.div(WIDE).add(row.mul(0.5)).add(40.0);
  const chance = (row: N, k: number): N => hash(row.mul(31.0).add(floor(columns(row))).add(I.vShade.mul(1000.0)).add(k));
  const edge: N = chance(low.add(1), 0).mul(0.26).oneMinus(), over: N = step(edge, fract(rows));
  const row: N = low.add(over), along: N = fract(columns(row));
  const wear: N = wearVarying();
  mat.colorNode = Fn(() => {
    const c: N = I.vCol.rgb.toVar();
    const dab: N = texture(stoneTexture(), vec2(p.x.mul(0.62), up.mul(0.42)).add(chance(row, 5).mul(3.7))).r.sub(0.5);
    // Each its own tone, a few of them dark; its foot catches the light, and it lies in the shade of the one above it.
    const tone: N = chance(row, 11), shaded: N = smoothstep(0.0, 0.42, edge.sub(fract(rows))).mul(0.5).add(0.5);
    const lit: N = float(1).add(tone.sub(0.5).mul(0.34)).sub(step(0.9, tone).mul(0.22)).add(dab.mul(0.6)).add(until(0.02, 0.16, fract(rows).sub(edge)).mul(over).mul(0.14));
    const seam: N = aaLine(float(0.5).sub(abs(along.sub(0.5))).mul(WIDE), 0.011);
    c.mulAssign(lit.mul(mix(shaded, 1.0, over)).mul(float(1).sub(seam.mul(0.5))));
    // Moss where the wet stays, thickest down by the eaves and in the joints.
    const wet: N = texture(noise, vec2(p.x.mul(0.31), up.mul(0.23)).add(I.vShade.mul(5.0))).g;
    const moss: N = smoothstep(0.52, 0.72, wet.add(dab.mul(0.22)).add(seam.mul(0.06)).sub(up.mul(0.035)));
    c.assign(mix(c, color(style.stone.mossColor).mul(dab.mul(0.8).add(0.8)), moss.mul(0.45)));
    c.assign(select(top, c, I.vCol.rgb.mul(0.6)));
    return wearFinish(c, wear, noise, own(I, vec2(p.x, up)));
  })();
  mat.roughness = 0.7;
  applyCloudShadow(mat);
  // (More than timber takes: a slope that sees only the sky would be blue, whatever it is made of.)
  bounce(mat, 0.17);
  embers(mat, wear, noise, own(I, vec2(p.x, up)));
  return mat;
}

function pole(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-pole`;
  const I = applyInstancing(mat);
  const p: N = I.vLocal;
  const wear: N = wearVarying();
  // (Round the pole, so that its faces do not mirror one another.)
  const at: N = own(I, vec2(atan(p.z, p.x).mul(0.32), p.y));
  mat.colorNode = wearFinish(color(style.pole).mul(texture(noise, vec2(p.x.add(p.z).mul(3.0), p.y.mul(0.3))).g.mul(0.4).add(0.8)), wear, noise, at);
  mat.roughness = 0.7;
  applyCloudShadow(mat);
  bounce(mat, 0.08);
  embers(mat, wear, noise, at);
  return mat;
}

/** 3.5: cast iron (the bell's box): dark, a little glossy, with the grain of the noise so it is not flat. */
function iron(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-iron`;
  const I = applyInstancing(mat);
  const p: N = I.vLocal;
  mat.colorNode = wearFinish(color(0x2a2927).mul(texture(noise, vec2(p.x.add(p.z).mul(4.0), p.y.mul(0.5))).g.mul(0.5).add(0.75)), wearVarying(), noise);
  mat.roughness = 0.38;
  mat.metalness = 0.55;
  applyCloudShadow(mat);
  bounce(mat, 0.08);
  return mat;
}

/** Cheap material for the shadow-only proxies (plain boxes). */
export function makeProxyMaterial(isWedge: boolean): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = isWedge ? "proxy-wedge" : "proxy-box";
  applyInstancing(mat, isWedge);
  return mat;
}

export function makeGroupMaterial(kind: GroupKind, ctx: Ctx): THREE.MeshStandardNodeMaterial {
  switch (kind) {
    case "stone":
      return masonry(ctx.style, ctx.wedge, ctx.noise, "stone");
    case "wedge":
      return masonry(ctx.style, ctx.wedge, ctx.noise, "wedge");
    case "rock":
      return rock(ctx.style, ctx.noise);
    case "log":
      return log(ctx.style, ctx.noise);
    case "wood":
      return wood(ctx);
    case "plaster":
      return plaster(ctx);
    case "roof":
      return roof(ctx);
    case "pole":
      return pole(ctx);
    case "iron":
      return iron(ctx);
  }
}
