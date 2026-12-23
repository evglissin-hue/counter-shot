// Materials for the instanced castle pieces: masonry (boxes and tower
// wedges), wood (gate leaves, keep platform), plaster (house walls), roofs and
// the banner poles, in the Gritty look. Castle 1 (Ashwright) masonry is brick,
// castle 0 granite. The instancing code (custom position + quaternion
// attributes) is shared with the shadow proxies.

import * as THREE from "three/webgpu";
import {
  Fn,
  abs,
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
  normalWorld,
  positionGeometry,
  positionWorld,
  cameraPosition,
  select,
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
import { N, aaLine, boxUV, bumpNormal, median3, qrot } from "./tslUtils";
import { applyCloudShadow } from "./clouds";
import { WEATHER } from "./weather";
import { WEAR_CHIPS, crackLines, dustOver, faceBits, sootOver, wearFinish, wearVarying } from "./wearShading";

export type GroupKind = "stone" | "wedge" | "wood" | "plaster" | "roof" | "pole" | "iron";

export interface InstanceNodes {
  local: N;
  vLocal: N;
  vN: N;
  vSize: N;
  vCol: N;
  vShade: N;
}

/**
 * Hook the custom instancing into a node material: per-instance position and
 * quaternion (dynamic) plus half extents, bevel radius and colour (static).
 */
export function applyInstancing(mat: THREE.NodeMaterial, isWedge: boolean, sharp = false): InstanceNodes {
  const iPS = attribute("iPosShade", "vec4");
  const iQ = attribute("iQuat", "vec4");
  const iSz = attribute("iSize", "vec4");
  const iCol = attribute("iColor", "vec4");
  const local: N = isWedge
    ? positionGeometry
    : sharp
      ? positionGeometry.mul((iSz as N).xyz)
      : positionGeometry.mul(max((iSz as N).xyz.sub((iSz as N).w), 0.0)).add(normalGeometry.mul((iSz as N).w));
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

function fadeByDistance(near: number, far: number): N {
  const d = positionWorld.sub(cameraPosition).length();
  return float(1).sub(smoothstep(near, far, d));
}

interface Ctx {
  style: StylePreset;
  wedge: WedgeSpec;
  noise: THREE.Texture;
}

function newMaterial(style: StylePreset): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.flatShading = style.geometry.flat;
  m.metalness = 0;
  return m;
}

function masonry(ctx: Ctx, isWedge: boolean): THREE.MeshStandardNodeMaterial {
  const { style, wedge, noise } = ctx;
  const S = style.stone;
  const mat = newMaterial(style);
  mat.name = isWedge ? `${style.name}-wedge` : `${style.name}-stone`;
  const I = applyInstancing(mat, isWedge);
  const p: N = I.vLocal;
  const n: N = I.vN;
  const shade: N = I.vShade;
  // Per-stone wear (wear.ts): fresh faces bared by a neighbour's going, new stone, scorch, cracks, dust.
  const wear: N = wearVarying();
  const { fresh, isNew } = faceBits(wear, n);
  // How much weathering a face carries: none on bared stone, a little less on new stone.
  const wk: N = float(1).sub(fresh);
  const grimeK: N = wk.mul(float(1).sub(isNew.mul(0.5)));
  const ageK: N = wk.mul(float(1).sub(isNew));

  // Distance to the nearest edge of the current face, in metres.
  let edge: N;
  let relY: N;
  if (isWedge) {
    const sa = Math.sin(wedge.halfAngle);
    const ca = Math.cos(wedge.halfAngle);
    const zIn = wedge.rIn * ca - wedge.rc;
    const zOut = wedge.rOut * ca - wedge.rc;
    const ex = p.z.add(wedge.rc).mul(sa).sub(abs(p.x).mul(ca));
    const ey = float(wedge.hy).sub(abs(p.y));
    const ez = min(p.z.sub(zIn), float(zOut).sub(p.z));
    edge = median3(ex, ey, ez);
    relY = p.y.div(wedge.hy);
  } else {
    const e = I.vSize.xyz.sub(abs(p));
    edge = median3(e.x, e.y, e.z);
    relY = p.y.div(max(I.vSize.y, 0.05));
  }

  const uv: N = boxUV(p, n).add(vec2(shade.mul(37.13), fract(shade.mul(91.7)).mul(17.0)));
  const big: N = texture(noise, uv.mul(0.31));
  const fine: N = texture(noise, uv.mul(1.17).add(0.5));
  const detailFade = fadeByDistance(40, 160);
  // Chipped edges (High and Ultra): small notches of paler stone within 6 cm of an edge, broken by noise.
  const chipNoise: N = texture(noise, uv.mul(3.9).add(0.31)).g;
  const chipW: N = WEAR_CHIPS.mul(0.065).mul(smoothstep(0.52, 0.78, chipNoise)).mul(detailFade);
  const chipOn: N = smoothstep(0.01, 0.02, chipW);
  const chip: N = float(1).sub(smoothstep(chipW.sub(0.004), chipW, edge)).mul(chipOn);
  const chipLip: N = float(1).sub(smoothstep(0.0, 0.009, edge.sub(chipW))).mul(chipOn).mul(float(1).sub(chip));

  // iColor.w: 1 for brick, plus 2 for castle 1's (its dressed stone is 2, its brick 3).
  const brick: N = fract(I.vCol.w.add(0.1).mul(0.5)).greaterThan(0.5);
  const second: N = I.vCol.w.greaterThan(1.5);
  const B = style.brick;
  // An opening in this stone's face (dressing.ts): a slit or a window, square below and round above, with a pale frame.
  const gap: N = varying(attribute("iOpen", "vec4"), "vOpen");
  const upright: N = float(1).sub(smoothstep(0.4, 0.6, abs(n.y)));
  const gu: N = select(abs(n.x).greaterThan(0.6), p.z, p.x).sub(gap.x);
  const gv: N = p.y.sub(gap.y);
  const spring: N = gap.w.sub(gap.z);
  const reach: N = select(gv.greaterThan(spring), length(vec2(gu, gv.sub(spring))), max(abs(gu), gv.negate().sub(gap.w.sub(gap.z))));
  const has: N = step(0.01, gap.z).mul(upright);
  const px: N = positionWorld.sub(cameraPosition).length().mul(0.0009);
  // The wide ones have a stone cross in them.
  const cross: N = min(abs(gu), abs(gv.sub(0.16)));
  const bars: N = smoothstep(float(0.035).sub(px), float(0.035).add(px), cross).add(step(gap.z, 0.2)).min(1);
  const hole: N = float(1).sub(smoothstep(gap.z.sub(px), gap.z.add(px), reach)).mul(has).mul(bars);
  const frame: N = float(1).sub(smoothstep(gap.z.add(0.1), gap.z.add(0.1).add(px), reach)).mul(has);

  const colorFn = Fn(() => {
    const c: N = I.vCol.rgb.toVar();
    const d = big.r.sub(0.5).mul(S.detail * 1.2).add(fine.g.sub(0.5).mul(S.detail * 0.8)).mul(mix(0.4, 1.0, detailFade));
    c.mulAssign(float(1).add(d.mul(select(brick, 0.6, 1.0))));
    // Cracks and pits from the cellular channel.
    const crack = float(1).sub(smoothstep(0.0, 0.05, big.b)).mul(detailFade);
    c.mulAssign(float(1).sub(crack.mul(0.22)));
    // Vertical weathering streaks running down the wall (world height).
    const streak = texture(noise, vec2(uv.x.mul(0.45), positionWorld.y.mul(0.035).add(shade.mul(0.2)))).r;
    c.mulAssign(float(1).sub(smoothstep(0.45, 0.75, streak).mul(0.3).mul(ageK)));
    // Brown-green staining blotches.
    const stain = smoothstep(0.55, 0.8, texture(noise, uv.mul(0.11).add(0.7)).r);
    c.assign(mix(c, c.mul(vec3(0.82, 0.78, 0.62)), stain.mul(0.6).mul(grimeK)));

    // Brick: each block is laid from small bricks in running bond, each brick its own tint.
    const buv: N = boxUV(p, n);
    const rowF: N = buv.y.div(0.125).add(40.0);
    const row: N = floor(rowF);
    const colF: N = buv.x.div(0.29).add(row.mul(0.5)).add(40.0);
    const colId: N = floor(colF);
    const dRow: N = float(0.5).sub(abs(fract(rowF).sub(0.5))).mul(0.125);
    const dCol: N = float(0.5).sub(abs(fract(colF).sub(0.5))).mul(0.29);
    const bh: N = hash(row.mul(31.0).add(colId).add(shade.mul(1000.0)));
    const brickTint: N = mix(vec3(0.82, 0.86, 0.9), vec3(1.12, 1.0, 0.94), bh);
    const brickLine: N = aaLine(min(dRow, dCol), 0.011).mul(detailFade);
    const bc: N = mix(c.mul(brickTint), color(B.mortar), brickLine.mul(0.75));
    // Soot rising up the brickwork: darker towards the wall tops, in streaks.
    const sootN = texture(noise, vec2(uv.x.mul(0.3), positionWorld.y.mul(0.02))).g;
    const soot: N = smoothstep(4.5, 12.0, positionWorld.y.add(sootN.sub(0.5).mul(5.0))).mul(0.7).mul(wk);
    bc.assign(mix(bc, color(B.soot), soot));
    c.assign(select(brick, bc, c));

    // Each block a touch darker towards its bottom: reads as stacked masonry.
    c.mulAssign(mix(float(S.bottomShade), float(1.0), smoothstep(-1.0, 0.25, relY)));
    // Grime and damp near the ground.
    const g = float(1).sub(smoothstep(0.0, 2.6, positionWorld.y)).mul(S.grime).mul(grimeK);
    c.assign(mix(c, c.mul(vec3(0.62, 0.6, 0.52)), g));
    // Green-grey lichen low down on the granite (and a little on ledges).
    const mossMask = smoothstep(0.42, 0.72, texture(noise, uv.mul(0.17)).r);
    const up = smoothstep(0.55, 0.95, normalWorld.y);
    const low = float(1).sub(smoothstep(0.0, 3.5, positionWorld.y));
    const amount = clamp(up.mul(0.6).add(low.mul(0.9)), 0, 1).mul(mossMask).mul(select(brick, S.moss * 0.25, S.moss * 1.2)).mul(ageK);
    c.assign(mix(c, color(S.mossColor).mul(fine.g.mul(0.5).add(0.75)), amount));
    // A bared face is paler and a touch warmer; stone the masons laid stays a shade paler.
    c.mulAssign(mix(vec3(1, 1, 1), vec3(1.32, 1.28, 1.2), fresh));
    c.mulAssign(float(1).add(isNew.mul(0.12)));
    // Scorch (patchy char, heaviest on faces turned up) and the dust that has settled.
    c.assign(sootOver(c, wear.y, big.g.mul(0.6).add(fine.r.mul(0.4)), fine.g));
    c.assign(dustOver(c, wear.w, fine.g));
    // Chipped edges: pale notches with a darker lip.
    c.assign(mix(c, c.mul(vec3(1.3, 1.27, 1.2)), chip));
    c.mulAssign(float(1).sub(chipLip.mul(0.4)));
    // Hairline cracks, readable at a distance.
    const cl: N = crackLines(noise, uv, wear.z, shade);
    c.mulAssign(float(1).sub(cl.mul(wear.z.mul(0.4).add(0.55)).mul(0.8)));
    // Mortar between the physics blocks.
    const m = aaLine(edge, S.mortarWidth);
    c.assign(mix(c, select(brick, color(B.mortar), color(S.mortar)), m.mul(0.8)));
    // Each castle's own stone (its tint for this battle), then what is cut into it.
    c.mulAssign(select(second, WEATHER.stone[1], WEATHER.stone[0]));
    c.assign(mix(c, c.mul(0.25).add(vec3(0.36, 0.33, 0.27)), frame.mul(0.6)));
    c.assign(mix(c, vec3(0.018, 0.016, 0.02), hole));
    return c;
  });
  mat.colorNode = colorFn();
  mat.roughnessNode = clamp(float(S.roughness).add(fine.g.sub(0.5).mul(0.25)).add(big.b.mul(-0.05)).add(fresh.mul(0.15)).add(chip.mul(0.2)), 0.35, 1.0);
  const hWeathered = fine.g.mul(0.6).add(big.r.mul(0.3)).sub(float(1).sub(smoothstep(0.0, 0.05, big.b)).mul(0.15));
  // A bared face is broken: the cellular channel gives it facets.
  const hBroken = big.b.mul(0.9).add(fine.g.mul(0.35));
  const h = mix(hWeathered, hBroken, fresh.mul(0.85)).sub(chip.mul(0.2));
  mat.normalNode = bumpNormal(h, float(S.bump * 0.9).mul(fadeByDistance(12, 60)).mul(float(1).add(fresh.mul(1.3))));
  applyCloudShadow(mat);
  // Lit windows at night (the wide ones: a slit shows only a thread).
  const lit: N = (mat as unknown as { emissiveNode: N }).emissiveNode;
  const warm: N = hole.mul(WEATHER.night).mul(smoothstep(0.06, 0.3, gap.z));
  // And the light that comes back off the ground and the other walls, so red brick in the shade stays brick and does not go black.
  const bounce: N = vec3((diffuseColor as N).rgb).mul(WEATHER.air).mul(0.075);
  mat.emissiveNode = lit.add(bounce).add(vec3(1.0, 0.52, 0.2).mul(warm).mul(1.5));
  return mat;
}

function wood(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-wood`;
  const I = applyInstancing(mat, false);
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
  const across: N = select(isGate, p.x, p.z);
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
    // Weathered grey timber: silvered on top, darker and damp low down (and just above the water).
    w.mulAssign(mix(0.62, 1.0, smoothstep(-0.9, 1.2, positionWorld.y)));
    return wearFinish(w, wear, noise);
  })();
  mat.roughness = 0.88;
  applyCloudShadow(mat);
  return mat;
}

function plaster(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-plaster`;
  const I = applyInstancing(mat, false);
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
  mat.colorNode = Fn(() => {
    const tex = texture(noise, boxUV(p, n).mul(0.6).add(I.vShade.mul(11.0)));
    const c: N = color(style.plaster).mul(tex.r.sub(0.5).mul(0.12).add(1.0)).toVar();
    // Damp at the bottom.
    c.mulAssign(mix(0.82, 1.0, smoothstep(0.0, 0.9, positionWorld.y)));
    // Windows, spaced along the wall.
    const count = max(floor(L.div(2.3)), 1.0);
    const cell = L.div(count);
    const local = fract(u.add(L.mul(0.5)).div(cell)).sub(0.5).mul(cell);
    const wy = v.sub(H.mul(0.12));
    const winHalf = vec2(0.34, 0.42);
    const dx = abs(local).sub(winHalf.x);
    const dy = abs(wy).sub(winHalf.y);
    const inside = float(1).sub(step(0.0, max(dx, dy)));
    const frame = float(1).sub(step(0.0, max(dx.sub(0.08), dy.sub(0.08)))).sub(inside);
    const win: N = select(big, inside, float(0.0));
    const frm: N = select(big, frame, float(0.0));
    // Glass: dark with a faint sky tint at the top.
    const glass = mix(vec3(0.05, 0.05, 0.06), vec3(0.18, 0.22, 0.28), smoothstep(-0.4, 0.4, wy));
    {
      // Half timbering: corner posts, sill and head beams.
      const post = aaLine(L.mul(0.5).sub(abs(u)), 0.16);
      const beamTop = aaLine(H.sub(v), 0.14);
      const beamBot = aaLine(v.add(H), 0.16);
      const mid = aaLine(abs(v.add(H.mul(0.42))), 0.07);
      const timber: N = select(big, max(max(post, beamTop), max(beamBot, mid)), float(0.0));
      c.assign(mix(c, color(style.timber), clamp(timber, 0, 1)));
      c.assign(mix(c, color(style.timber).mul(1.1), frm));
    }
    c.assign(mix(c, glass, win));
    return wearFinish(c, wear, noise);
  })();
  mat.roughness = 0.92;
  applyCloudShadow(mat);
  return mat;
}

function roof(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-roof`;
  const I = applyInstancing(mat, false);
  const p: N = I.vLocal;
  const n: N = I.vN;
  const slopeSign: N = I.vCol.w;
  const top: N = n.y.greaterThan(0.5);
  const up: N = p.z.mul(slopeSign);
  const rowH = style.geometry.flat ? 0.5 : 0.3;
  const rc: N = up.div(rowH).add(40.0);
  const row: N = floor(rc);
  const fr: N = fract(rc);
  const colW = 0.32;
  const cc: N = p.x.div(colW).add(row.mul(0.5)).add(40.0);
  const colId: N = floor(cc);
  const fc: N = fract(cc);
  const wear: N = wearVarying();
  mat.colorNode = Fn(() => {
    const c: N = I.vCol.rgb.toVar();
    const tileVar = hash(row.mul(31.0).add(colId).add(I.vShade.mul(1000.0))).sub(0.5);
    {
      const g = texture(noise, vec2(p.x, up).mul(0.9)).g;
      // Lighter at each tile's lower lip, shadowed under the next row.
      const lip = mix(1.08, 0.66, smoothstep(0.0, 1.0, fr));
      const seamV = aaLine(float(0.5).sub(abs(fc.sub(0.5))).mul(colW), 0.012);
      const t = float(1).add(tileVar.mul(0.22)).add(g.sub(0.5).mul(0.18));
      const tiled = c.mul(lip).mul(t).mul(float(1).sub(seamV.mul(0.45)));
      c.assign(select(top, tiled, c.mul(0.6)));
    }
    return wearFinish(c, wear, noise);
  })();
  mat.roughness = 0.7;
  applyCloudShadow(mat);
  return mat;
}

function pole(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-pole`;
  const I = applyInstancing(mat, false);
  const p: N = I.vLocal;
  mat.colorNode = wearFinish(color(style.pole).mul(texture(noise, vec2(p.x.add(p.z).mul(3.0), p.y.mul(0.3))).g.mul(0.4).add(0.8)), wearVarying(), noise);
  mat.roughness = 0.7;
  applyCloudShadow(mat);
  return mat;
}

/** 3.5: cast iron (the bell's box): dark, a little glossy, with the grain of the noise so it is not flat. */
function iron(ctx: Ctx): THREE.MeshStandardNodeMaterial {
  const { style, noise } = ctx;
  const mat = newMaterial(style);
  mat.name = `${style.name}-iron`;
  const I = applyInstancing(mat, false);
  const p: N = I.vLocal;
  mat.colorNode = wearFinish(color(0x2a2927).mul(texture(noise, vec2(p.x.add(p.z).mul(4.0), p.y.mul(0.5))).g.mul(0.5).add(0.75)), wearVarying(), noise);
  mat.roughness = 0.38;
  mat.metalness = 0.55;
  applyCloudShadow(mat);
  return mat;
}

/** Cheap material for the shadow-only proxies (plain boxes, no bevel). */
export function makeProxyMaterial(isWedge: boolean): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial();
  mat.name = isWedge ? "proxy-wedge" : "proxy-box";
  applyInstancing(mat, isWedge, true);
  return mat;
}

export function makeGroupMaterial(kind: GroupKind, ctx: Ctx): THREE.MeshStandardNodeMaterial {
  switch (kind) {
    case "stone":
      return masonry(ctx, false);
    case "wedge":
      return masonry(ctx, true);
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
