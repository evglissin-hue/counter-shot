// What the guns and the engines are made of: cast bronze, wrought iron, oak, hemp. One material each for all of them, so a
// battery is a handful of draws. The things only one gun has (whether you ride it, how sooty and how hot it is) are read
// off the mesh as it is drawn (`GunLook`).

import * as THREE from "three/webgpu";
import { Fn, abs, atan, attribute, cameraPosition, clamp, color, float, floor, fract, fwidth, length, max, mix, normalWorld, positionLocal, positionWorld, pow, reflect, select, sin, smoothstep, step, texture, uniform, varying, vec2, vec3, vec4, vertexColor } from "three/tsl";
import { CAST, CAST_H, CAST_W, paintCast } from "./castSheet";
import { applyCloudShadow } from "./clouds";
import { armsRelief } from "./heraldry";
import type { Sky } from "./sky";
import { bumpNormal, type N } from "./tslUtils";
import { WEATHER } from "./weather";

/** What stands in `aDeco.y`, the ornament cast on a length of the barrel: nothing, a band of leaves, the arms, a vine, or (from NAME on) the ribbon with a gun's name. */
export const DECO = { none: 0, leaves: 1, arms: 2, vine: 3, name: 4 } as const;
/** What stands in `aGrain.w`: the side of a timber, its sawn end, wicker, earth in a basket, something green or dyed that is simply painted, a rope laid on the planks. */
export const STUFF = { side: 0, end: 1, wicker: 2, earth: 3, plain: 4, rope: 5 } as const;

/** A gun as its materials see it: ridden (0..1), sooty (0..1), hot (0..1). A mesh carries it in `userData.gunLook`; what has none is cold and clean. */
export type GunLook = THREE.Vector3;
const COLD = new THREE.Vector3(0, 0, 0);
const lookNode = (): N => uniform(new THREE.Vector3()).onObjectUpdate(({ object }) => (object?.userData.gunLook as GunLook | undefined) ?? COLD);

const vc = (): N => vertexColor();

/**
 * What metal shows of the world round it: the sky above, the bright band where it meets the hills, the dark field below, and
 * the glow about the sun, by the hour's own colours. `rough` (0..1) smears it, as worn metal does.
 */
function mirror(sky: Sky, rough: N): N {
  const u = sky.u;
  return Fn(() => {
    const r: N = reflect(positionWorld.sub(cameraPosition).normalize(), normalWorld).toVar();
    const soft: N = mix(float(0.05), float(0.6), rough);
    const above: N = mix(u.horizon, mix(u.mid, u.zenith, 0.4), smoothstep(0.02, 0.7, r.y));
    const below: N = (WEATHER.air as N).mul(vec3(0.075, 0.08, 0.04));
    const c: N = mix(below, above, smoothstep(soft.negate(), soft, r.y.add(0.03))).toVar();
    c.addAssign((u.glow as N).mul(pow(max(r.dot(sky.sunDir), 0.0), mix(float(24), float(5), rough))).mul(0.9));
    return c;
  })();
}

/** The cold rim of the gun you ride. */
function rimOf(active: N, k = 0.12, base = 0.01): N {
  const v: N = positionWorld.sub(cameraPosition).normalize();
  const rim: N = pow(float(1).sub(normalWorld.dot(v.negate()).abs()), 3.0);
  return color(0xb8c8d8).mul(rim.mul(k).add(base)).mul(active);
}

/** How strongly a metal of colour f0 gives the world back where it is seen like this: more and whiter at a graze, less where it is rough. */
function gives(f0: N, rough: N): N {
  const nv: N = clamp(normalWorld.dot(cameraPosition.sub(positionWorld).normalize()), 0.0, 1.0);
  const edge: N = pow(float(1).sub(nv), 5.0).mul(float(1).sub(rough));
  return mix(f0, vec3(1), edge.mul(0.5));
}

/** Where metal is seen at a graze it spreads its light wide: the line a flash or a low sun draws along a thin band is finer than a pixel there, and would break into beads as the gun moves. */
function broad(rough: N): N {
  const nv: N = clamp(normalWorld.dot(cameraPosition.sub(positionWorld).normalize()), 0.0, 1.0);
  return max(rough, smoothstep(0.42, 0.06, nv).mul(0.9));
}

/** Wrought iron: dark, a little brown, hammered; rubbed bright on edges, rusty where the wet stands. */
export function ironMaterial(noise: THREE.Texture, sky: Sky): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "gun-iron";
  const look: N = lookNode();
  const P: N = positionLocal, at: N = vec2(P.z.mul(1.7).add(P.x.mul(0.6)), P.y.mul(1.3).add(P.x.mul(0.45)));
  const n: N = texture(noise, at.mul(0.9)).r, dents: N = texture(noise, at.mul(2.6)).g;
  const tone: N = vc().r;
  const rust: N = smoothstep(0.52, 0.8, n.add(dents.sub(0.5).mul(0.4))), worn: N = smoothstep(1.04, 1.4, tone.add(dents.sub(0.5).mul(0.3)));
  const col: N = mix(mix(color(0x35322f), color(0x5a3a26), rust.mul(0.7)), color(0x8d8a86), worn.mul(0.6)).mul(vc().rgb.min(1.0));
  m.colorNode = col;
  m.normalNode = bumpNormal(dents.mul(0.012).add(n.mul(0.02)), float(1.0));
  m.metalness = 0.7;
  const rough: N = clamp(float(0.5).add(rust.mul(0.35)).sub(worn.mul(0.16)), 0, 1);
  m.roughnessNode = broad(rough);
  m.emissiveNode = rimOf(look.x).add(mirror(sky, rough).mul(gives(col.mul(1.5), rough)).mul(tone.min(1.0)).mul(0.6)).add(col.mul(WEATHER.air).mul(0.14));
  applyCloudShadow(m, { snow: false, fire: 0.1 });
  return m;
}

let castTex: THREE.DataTexture | null = null;
function castTexture(): THREE.DataTexture {
  if (castTex) return castTex;
  const t = new THREE.DataTexture(paintCast(), CAST_W, CAST_H, THREE.RedFormat, THREE.UnsignedByteType);
  t.name = "founders-patterns";
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return (castTex = t);
}

/**
 * Cast bronze: gold where hands, ropes and rammers have rubbed it and on whatever stands up, dark brown between, green in
 * the grooves and underneath. Leaves, a vine, the lord's arms and the gun's own name are cast in it, high enough to catch
 * the light. Powder blackens its mouth and vent the more it is fired, and fast fire makes it hot.
 */
export function bronzeMaterial(noise: THREE.Texture, sky: Sky): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "gun-bronze";
  const look: N = lookNode();
  const P: N = positionLocal, tone: N = vc().r;
  const at: N = vec2(P.z.mul(1.7).add(P.x.mul(0.6)), P.y.mul(1.3).add(P.x.mul(0.45)));
  const n: N = texture(noise, at.mul(1.5)).r, fine: N = texture(noise, at.mul(5.5)).g;
  // What is cast here, as a height over the plain metal, 0..1. x: how far along the band, y: which ornament, z: how much of the powder's black it takes.
  const deco: N = varying(attribute("aDeco", "vec3"), "vGunDeco");
  const kind: N = floor(deco.y.add(0.5)), v: N = clamp(deco.x, 0.0, 1.0);
  // Turns round the barrel from its top, going to the gunner's right: he reads what is cast there from behind the breech.
  const round: N = atan(P.x.negate(), P.y).div(6.2831853);
  const isLeaf: N = step(0.5, kind).mul(step(kind, 1.5)), isArms: N = step(1.5, kind).mul(step(kind, 2.5)), isVine: N = step(2.5, kind).mul(step(kind, 3.5)), isName: N = step(3.5, kind);
  // One read of the sheet: the pattern's own square, how often it goes round the barrel, and the row of a name.
  const L = CAST.leaves, V = CAST.vine, R = CAST.names;
  const repeats: N = select(isVine.greaterThan(0.5), vec4(V.x, V.y, V.w, V.h), vec4(L.x, L.y, L.w, L.h)), ribbon: N = vec4(R.x, kind.sub(DECO.name).mul(R.h).add(R.y), R.w, R.h);
  const square: N = select(isName.greaterThan(0.5), ribbon, repeats);
  const turns: N = select(isName.greaterThan(0.5), clamp(round.mul(2.7).add(0.5), 0.0, 1.0), round.mul(select(isVine.greaterThan(0.5), 3.0, 9.0)));
  const size: N = vec2(CAST_W, CAST_H);
  // (The levels are picked from coordinates that run on where the pattern begins again.)
  const on: N = vec2(turns.mul(square.z), v.mul(square.w)).div(size);
  const again: N = fract(turns.mul(0.9999));
  const within: N = square.xy.add(vec2(again.mul(square.z.sub(2)).add(1), v.mul(square.w.sub(2)).add(1))).div(size);
  const banded: N = clamp(isLeaf.add(isVine).add(isName), 0, 1);
  const relief: N = texture(castTexture(), within).grad(on.dFdx(), on.dFdy()).r.mul(banded);
  const team: N = step(positionWorld.z, -75.0);
  const arms: N = armsRelief(team, vec2(P.x.div(-0.23).add(0.5), v)).mul(step(0.0, P.y));
  const cast: N = relief.add(arms.mul(isArms));
  // Soot: thick at the mouth and round the vent, ragged at its edge.
  const soot: N = smoothstep(0.2, 0.62, deco.z.mul(look.y.mul(0.8).add(0.3)).add(n.sub(0.5).mul(0.4))).mul(clamp(look.y.mul(1.5).add(0.3), 0, 1));
  // Rubbed bright: the crests of the rings, what stands up in relief, and in broad patches wherever hands go.
  const worn: N = clamp(smoothstep(1.0, 1.34, tone).add(smoothstep(0.35, 0.95, cast).mul(0.95)).add(smoothstep(0.42, 0.22, n).mul(0.3)), 0, 1).mul(fine.mul(0.5).add(0.66));
  const low: N = smoothstep(0.1, -0.8, normalWorld.y);
  const deep: N = clamp(smoothstep(0.85, 0.45, tone).add(banded.mul(smoothstep(0.3, 0.02, cast)).mul(0.75)), 0, 1);
  const green: N = clamp(low.mul(0.45).add(smoothstep(0.55, 0.85, n).mul(0.4)).add(deep.mul(smoothstep(0.35, 0.7, fine)).mul(0.85)), 0, 1);
  const brown: N = mix(color(0x66512f), color(0x33281d), smoothstep(0.3, 0.75, n).mul(0.65).add(deep.mul(0.5)).min(1.0));
  const aged: N = mix(brown, color(0x47644f), green.mul(0.75)), bright: N = mix(aged, color(0xc49b57), worn.mul(0.85));
  const col: N = mix(bright, color(0x0f0d0b), soot.mul(0.92)).mul(clamp(tone, 0.0, 1.0));
  m.colorNode = col;
  m.normalNode = bumpNormal(cast.mul(0.016).add(fine.mul(0.0022)).add(n.mul(0.004)), float(1.0));
  m.metalness = 0.72;
  const rough: N = clamp(mix(float(0.62), float(0.36), worn).add(green.mul(0.2)).add(soot.mul(0.4)), 0, 1);
  m.roughnessNode = broad(rough);
  // A gun fired as fast as it can be loaded: too hot to lay a hand on, and by night one just sees it, dull at the lip and round the vent.
  const heat: N = color(0xff4a12).mul(look.z.mul(look.z)).mul(smoothstep(0.55, 1.0, deco.z.add(n.sub(0.5).mul(0.3)))).mul((WEATHER.night as N).mul(0.011).add(0.003));
  const shade: N = float(1).sub(deep.mul(0.7));
  m.emissiveNode = rimOf(look.x, 0.03, 0).add(mirror(sky, rough).mul(gives(col.mul(1.25), rough)).mul(shade).mul(worn.mul(0.5).add(0.6))).add(col.mul(WEATHER.air).mul(0.05)).add(heat);
  applyCloudShadow(m, { snow: false, fire: 0.1 });
  return m;
}

/** The strands of a rope, 0 in the lay between two of them to 1 on their backs, `along` metres and `about` turns round it; from far off, where they would only flicker, their mean. */
function strands(along: N, about: N): N {
  const phase: N = along.mul(52.0).add(about.mul(9.42478));
  return mix(abs(sin(phase)), float(0.64), smoothstep(0.5, 1.6, fwidth(along).mul(52.0)));
}

/**
 * Whatever is neither metal nor rope: oak that has stood in the weather, its grain along each timber and its rings on the
 * sawn ends, raw where it is worn; baskets of woven withies and the earth in them. `aGrain` says which, and how it lies.
 */
export function woodMaterial(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "gun-wood";
  const G: N = varying(attribute("aGrain", "vec4"), "vGrain");
  const along: N = G.x, across: N = G.y, piece: N = G.z, kind: N = floor(G.w.add(0.5));
  const isEnd: N = step(0.5, kind).mul(step(kind, 1.5)), isWicker: N = step(1.5, kind).mul(step(kind, 2.5)), isEarth: N = step(2.5, kind).mul(step(kind, 3.5)), isPlain: N = step(3.5, kind).mul(step(kind, 4.5)), isRope: N = step(4.5, kind);
  const tint: N = vc().rgb, lift: N = max(tint.r, max(tint.g, tint.b));
  // Long fibres and the fine pores between them; a slow wander in their course; here and there a split.
  const wander: N = texture(noise, vec2(along.mul(0.21).add(piece.mul(5.3)), across.mul(0.9).add(piece.mul(3.1)))).r;
  const lane: N = across.add(wander.mul(0.05));
  const fibre: N = texture(noise, vec2(along.mul(0.33).add(piece.mul(37.0)), lane.mul(5.2).add(piece.mul(11.0)))).g;
  const pore: N = texture(noise, vec2(along.mul(1.3).add(piece.mul(7.0)), lane.mul(17.0))).g;
  const split: N = smoothstep(0.64, 0.7, texture(noise, vec2(along.mul(0.17).add(piece.mul(23.0)), lane.mul(7.5).add(piece.mul(2.0)))).r);
  // The sawn end: rings about the heart of the tree, and cracks running out from it.
  const from: N = vec2(along.add(piece.sub(0.5).mul(0.16)), across.add(fract(piece.mul(7.0)).sub(0.5).mul(0.16))), far: N = length(from);
  const ring: N = sin(far.add(wander.mul(0.03)).mul(330.0)).mul(0.5).add(0.5);
  const crack: N = smoothstep(0.62, 0.72, texture(noise, vec2(atan(from.y, from.x).mul(0.85).add(piece), far.mul(0.5))).g).mul(smoothstep(0.005, 0.03, far));
  // Withies woven in and out of the stakes: each course goes over where the last went under.
  const course: N = across.div(0.034), odd: N = fract(floor(course).mul(0.5)).mul(2.0);
  const weave: N = sin(along.mul(26.0).add(odd.mul(3.14159))).mul(0.5).add(0.5), bulge: N = sin(fract(course).mul(3.14159));
  const withy: N = bulge.mul(weave.mul(0.7).add(0.3));
  const clod: N = texture(noise, vec2(along.mul(2.1), across.mul(2.1))).g;

  const oak: N = mix(mix(color(0x43382d), color(0x80705c), fibre.mul(0.95).add(pore.mul(0.35)).sub(0.12)), color(0x1c1510), split.mul(0.8));
  // Worn to the pale wood where the vertex colour says so (edges, the tops of steps), silvered by the weather where it looks up.
  const raw: N = smoothstep(1.06, 1.42, lift.add(fibre.sub(0.5).mul(0.35)));
  const aged: N = mix(mix(oak, color(0x918674).mul(pore.mul(0.5).add(0.72)), smoothstep(0.6, 0.98, normalWorld.y).mul(0.42)), color(0xb2946a).mul(pore.mul(0.4).add(0.75)), raw.mul(0.75));
  const sawn: N = mix(mix(color(0x5a4732), color(0x8f775a), ring.mul(0.42).add(pore.mul(0.4))), color(0x1b140f), crack.mul(0.85));
  const basket: N = mix(color(0x3f3121), color(0xb59c70), withy.mul(pore.mul(0.4).add(0.72)));
  // (It lies out in the open: the one thing here that snow is let lie on.)
  const soil: N = mix(mix(color(0x35281c), color(0x6b5438), clod), vec3(0.84, 0.88, 0.95), (WEATHER.snow as N).mul(smoothstep(0.2, 0.55, normalWorld.y.mul(0.6).add(clod.mul(0.3)))));
  const lay: N = strands(along, across), hemp: N = mix(color(0x75654a), color(0xa8946c), pore).mul(lay.mul(0.55).add(0.5));
  const bare: N = tint.div(max(lift, 1.0));
  const col: N = mix(mix(mix(mix(aged, sawn, isEnd), basket, isWicker), soil, isEarth).mul(bare), mix(tint, hemp.mul(bare), isRope), clamp(isPlain.add(isRope), 0, 1));
  m.colorNode = col;
  const high: N = mix(mix(mix(fibre.mul(0.007).add(pore.mul(0.0025)).sub(split.mul(0.006)), ring.mul(0.0012).sub(crack.mul(0.005)), isEnd), withy.mul(0.016), isWicker), clod.mul(0.03), isEarth);
  m.normalNode = bumpNormal(mix(high.mul(float(1).sub(isPlain)), lay.mul(0.004), isRope), float(1.0));
  // A little of the sky's bounce, so a face turned from the sun is still timber and not a black shape.
  m.emissiveNode = col.mul(WEATHER.air).mul(0.11);
  m.roughnessNode = mix(float(0.92), float(0.72), raw.mul(float(1).sub(isPlain)));
  m.metalness = 0;
  applyCloudShadow(m, { snow: false, fire: 0.1 });
  return m;
}

/** Hemp: three strands laid round one another (`aGrain`: metres along the rope, turns about it), grey where it is old; and the iron of the ring bolts, by the vertex colour. */
export function ropeMaterial(noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = "gun-rope";
  const G: N = varying(attribute("aGrain", "vec4"), "vGrain");
  const strand: N = strands(G.x, G.y), hair: N = texture(noise, vec2(G.x.mul(3.0), G.y.mul(2.0).add(G.x.mul(1.4)))).g;
  const laid: N = step(0.0005, G.x.add(G.y));
  const deep: N = mix(float(1), strand.mul(0.55).add(0.5), laid);
  m.colorNode = mix(color(0x75654a), color(0xa8946c), hair).mul(deep).mul(vc().rgb);
  m.normalNode = bumpNormal(strand.mul(0.004).mul(laid), float(1.0));
  m.emissiveNode = (m.colorNode as N).mul(WEATHER.air).mul(0.09);
  m.roughness = 1;
  m.metalness = 0;
  applyCloudShadow(m, { snow: false, fire: 0.1 });
  return m;
}
