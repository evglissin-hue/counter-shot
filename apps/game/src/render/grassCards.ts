// Everything that stands in the grass is one kind of thing: an upright square
// with a painted tuft on it (leafAtlas: grass, tall grass in seed, fern,
// flowers), turned to the camera about its foot, two triangles each. It takes
// the colour of the ground it stands in (groundPaint), sways in the match's
// wind and is lit as the ground is, so a field of them is the field with a
// nap to it. The meadow (meadow.ts) and the tufts at your feet (grass.ts)
// both draw with this.

import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  cameraPosition,
  clamp,
  color,
  dot,
  float,
  int,
  length,
  max,
  mix,
  normalize,
  pow,
  smoothstep,
  step,
  texture,
  transformNormalToView,
  uniformArray,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { applyCloudShadow } from "./clouds";
import { coverNodes, groundNoise, meadowColor, petalColor } from "./groundPaint";
import { cellUv, type CellName } from "./leafAtlas";
import { leafTexture } from "./plantMaterial";
import type { StylePreset } from "./styles";
import type { N } from "./tslUtils";
import { WEATHER } from "./weather";
import type { WindField } from "./windField";

/** What each kind number of grassLogic shows. */
const KINDS: CellName[] = ["tuftA", "tuftB", "tall", "fern", "meadow", "umbel", "thistle"];

export interface GrassCards {
  geometry: THREE.InstancedBufferGeometry;
  /** x, y, z and height of each. */
  pos: THREE.InstancedBufferAttribute;
  /** Width (negative: mirrored), its own number (0..1: a shade, or a flower's colour), wind phase, kind. */
  look: THREE.InstancedBufferAttribute;
  /** How the ground climbs under each, along x and z. */
  rise: THREE.InstancedBufferAttribute;
}

export function grassCards(pos: Float32Array, look: Float32Array, rise: Float32Array): GrassCards {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const p = new THREE.InstancedBufferAttribute(pos, 4), l = new THREE.InstancedBufferAttribute(look, 4), r = new THREE.InstancedBufferAttribute(rise, 2);
  g.setAttribute("aPos", p);
  g.setAttribute("aLook", l);
  g.setAttribute("aRise", r);
  g.instanceCount = 0;
  return { geometry: g, pos: p, look: l, rise: r };
}

/** `grow`: how much of its size a tuft has at a distance from the camera (a node of metres). `sun`: the direction to the sun. */
export function grassCardMaterial(name: string, style: StylePreset, noise: THREE.Texture, wind: WindField, sun: N, grow: (d: N) => N): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = name;
  m.side = THREE.DoubleSide;
  m.roughness = 1;
  m.metalness = 0;
  const G = style.ground;
  const P: N = attribute("aPos", "vec4"), L: N = attribute("aLook", "vec4");
  const lp: N = attribute("position", "vec3");
  const rects: N = uniformArray(
    KINDS.map((k) => {
      const a = cellUv(k, 0, 0), b = cellUv(k, 1, 1);
      return new THREE.Vector4(a[0], a[1], b[0] - a[0], b[1] - a[1]);
    }),
    "vec4",
  );
  const rect: N = rects.element(int(L.w.add(0.5)));
  const root: N = P.xyz;
  const away: N = vec2(cameraPosition.x.sub(root.x), cameraPosition.z.sub(root.z));
  const d: N = max(length(away), 0.05);
  const face: N = away.div(d);
  // Seen from above it leans back, so it never thins to a line.
  const lean: N = clamp(cameraPosition.y.sub(root.y).div(max(d, 0.5)), 0, 1.5).mul(0.6);
  const up: N = normalize(vec3(face.x.mul(lean).negate(), 1, face.y.mul(lean).negate()));
  // Half of it lies under the snow.
  const size: N = grow(d).mul(float(1).sub(WEATHER.snow.mul(0.4)));
  const h: N = P.w.mul(size);
  const b: N = wind.bend(root.xz, L.z);
  const sway: N = lp.y.mul(lp.y).mul(h).mul(0.42);
  m.positionNode = root
    .add(vec3(face.y, 0, face.x.negate()).mul(lp.x.mul(L.x.abs()).mul(size)))
    .add(up.mul(lp.y.mul(h)))
    .add(vec3(b.x.mul(sway), 0, b.y.mul(sway)));
  // Lit, and shaded, as the ground at its foot.
  const rise: N = attribute("aRise", "vec2");
  m.normalNode = varying(transformNormalToView(normalize(vec3(rise.x.negate(), 1, rise.y.negate()))), "vGrassN");
  m.receivedShadowPositionNode = varying(root.add(vec3(0, 0.12, 0)), "vGrassFoot");

  // The colour of the field where it stands, a gust paling it as it bends; tall grass is straw, fern a darker green.
  const kind: N = L.w;
  const isTall: N = step(1.5, kind).mul(step(kind, 2.5)), isFern: N = step(2.5, kind).mul(step(kind, 3.5));
  const field: N = meadowColor(style, groundNoise(noise, root.x, root.z, 0), coverNodes(root.xz), root.y);
  const own: N = mix(field, color(G.straw).mul(WEATHER.grass), isTall.mul(0.5));
  const vField: N = varying(own.mul(float(1).sub(isFern.mul(0.22))).mul(L.y.mul(0.28).add(0.9)).mul(wind.band(root.xz).max(0).mul(0.45).add(1)), "vGrassField");
  // A flower's own number picks its colour; umbels are white, thistles purple.
  const vPetal: N = varying(mix(mix(petalColor(style, L.y), color(G.flowerA), step(4.5, kind)), color(G.flowerC), step(5.5, kind)), "vGrassPetal");
  // Against a low sun a blade is lit through, most towards its tip: what makes a meadow shine.
  const through: N = varying(pow(max(dot(normalize(root.sub(cameraPosition)), sun), 0), 3).mul(float(1).sub(WEATHER.snow)), "vGrassThrough");
  const flip: N = L.x.lessThan(0).select(lp.x.negate(), lp.x).add(0.5);
  const vUv: N = varying(rect.xy.add(vec2(flip, lp.y).mul(rect.zw)), "vGrassUv");
  const vUp: N = varying(lp.y, "vGrassUp");
  const stroke: N = texture(leafTexture(), vUv);
  m.maskNode = stroke.a.greaterThan(0.5);
  m.colorNode = Fn(() => {
    // Dark at the foot, light and a little dry at the tips.
    const c: N = vField.mul(stroke.r.mul(1.85).add(0.16)).mul(mix(vec3(0.94, 1.02, 0.94), vec3(1.12, 1.03, 0.82), stroke.g.mul(vUp))).toVar();
    c.assign(mix(c, vPetal.mul(stroke.r.mul(0.8).add(0.5)), stroke.b.mul(float(1).sub(WEATHER.snow))));
    c.mulAssign(mix(vec3(1), vec3(2.5, 2.1, 1.1), through.mul(vUp).mul(float(1).sub(stroke.b.mul(0.6)))));
    // In winter what stands is bleached straw.
    c.assign(mix(c, vec3(0.42, 0.36, 0.25).mul(stroke.r.add(0.5)), WEATHER.snow.mul(0.7)));
    // Snow lies round its foot; its tips stand out of it.
    c.assign(mix(c, vec3(0.86, 0.9, 0.97), WEATHER.snow.mul(float(1).sub(smoothstep(0.1, 0.75, vUp))).mul(0.95)));
    return c;
  })();
  applyCloudShadow(m, { snow: false });
  return m;
}
