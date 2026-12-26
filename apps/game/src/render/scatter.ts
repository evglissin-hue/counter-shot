// Trees, bushes, reeds, rocks and logs over the valley: how what planting.ts
// has set out is drawn.
//
// Each plant type is one geometry, its wood and its leaves together, so a type
// is one instanced draw. Low quality draws half of each. Trees and bushes are
// the shapes in treeShapes, drawn by plantMaterial: trees inside the
// battlefield box as full models, beyond it as flat cards painted from the
// same models (treeCards), all kinds of them in one draw. Bushes, reeds,
// stones and logs near the battlefield cast shadows of their own; a tree's
// shadow is thrown by its card, turned to the sun. Every plant leans in the
// match's wind (plantWind, WindField.bend) and takes the clouds' shade.

import * as THREE from "three/webgpu";
import {
  Fn,
  attribute,
  color,
  float,
  mix,
  normalWorld,
  positionGeometry,
  positionLocal,
  positionWorld,
  smoothstep,
  texture,
  transformNormalToView,
  varying,
  vec2,
  vec3,
} from "three/tsl";
import { MID_Z } from "@keepfall/content";
import { Rng } from "@keepfall/core";
import { bladeEdge, turfAt } from "./groundPaint";
import { shadeUnder, vnoise } from "./landCover";
import { ownNumber, placeBushes, placeLogs, placeReeds, placeRocks, placeStumps, sowTrees, type Spot, type TreeSpot } from "./planting";
import { rockPile, rockShape, type RockShape } from "./rockShapes";
import { SHADOW_BOX } from "./shadows";
import { SHADOW_LAYER } from "./stones";
import type { StyleName, StylePreset } from "./styles";
import { boxUV, type N } from "./tslUtils";
import { applyCloudShadow } from "./clouds";
import { WEATHER } from "./weather";
import { plantLean } from "./plantWind";
import { TWIG, plantGeometry, plantMaterial, type PlantLook, type PlantSpot } from "./plantMaterial";
import { cardGeometry, cardMaterial, cardShadowMaterial, cardTexture, type CardSpot } from "./treeCards";
import { packCards, rasterCard, type CardCell, type CardImage } from "./treeRaster";
import { BARE, TREE_KINDS, fallenLog, gorse, inWinter, isModel, shrub, stump, type Soup, type TreeKind } from "./treeShapes";
import type { WindField } from "./windField";
import { sharedCapacity } from "./instancing";

// --- geometries -----------------------------------------------------------------

/**
 * A clump of reeds: thin blades that rise, bend over and end in a point, and among them bulrushes, each a straight stalk
 * with its brown head. aShade runs up a blade (0 to 1); aPart is 1 for green, 0 for a head.
 */
function reeds(seed: number, blades = 18, rushes = 4, segs = 4): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const pos: number[] = [], nrm: number[] = [], shade: number[] = [], part: number[] = [], idx: number[] = [];
  const blade = (x: number, z: number, h: number, a: number, lean: number, w: number, n: number) => {
    const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
    const base = pos.length / 3;
    for (let s = 0; s <= n; s++) {
      const t = s / n;
      // It stands up from the water and only then bends.
      const off = lean * h * t * t * t, ww = w * Math.pow(1 - t, 0.6) * (0.55 + 0.45 * Math.min(1, t * 4));
      const cx = x + dx * off, cy = h * (t - lean * lean * 0.5 * t * t * t), cz = z + dz * off;
      pos.push(cx - sx * ww, cy, cz - sz * ww, cx + sx * ww, cy, cz + sz * ww);
      nrm.push(dx * 0.8, 0.6, dz * 0.8, dx * 0.8, 0.6, dz * 0.8);
      shade.push(t, t);
      part.push(1, 1);
    }
    for (let s = 0; s < n; s++) {
      const i0 = base + s * 2;
      idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
  };
  for (let b = 0; b < blades; b++) {
    const r = Math.sqrt(rng.next()) * 0.42, at = rng.next() * Math.PI * 2;
    blade(Math.cos(at) * r, Math.sin(at) * r, 0.8 + rng.next() * 0.95, at + (rng.next() - 0.5) * 2.2, 0.1 + rng.next() * 0.55, 0.016 + rng.next() * 0.014, segs);
  }
  for (let b = 0; b < rushes; b++) {
    const r = Math.sqrt(rng.next()) * 0.3, at = rng.next() * Math.PI * 2, x = Math.cos(at) * r, z = Math.sin(at) * r;
    const h = 1.35 + rng.next() * 0.6, a = rng.next() * Math.PI * 2, tip = 0.05 + rng.next() * 0.08;
    blade(x, z, h, a, tip, 0.012, 2);
    // Its head, near the top of the stalk: five sides, blunt at both ends.
    const y0 = h * 0.76, y1 = h * 0.93, cx = x + Math.cos(a) * tip * h * 0.6, cz = z + Math.sin(a) * tip * h * 0.6, base = pos.length / 3;
    for (const [y, k] of [[y0, 0.4], [y0 + 0.03, 1], [y1 - 0.03, 1], [y1, 0.4]] as const) for (let q = 0; q < 5; q++) {
      const c = Math.cos((q / 5) * Math.PI * 2), n = Math.sin((q / 5) * Math.PI * 2);
      pos.push(cx + c * 0.034 * k, y, cz + n * 0.034 * k);
      nrm.push(c, 0.2, n);
      shade.push(0.4 + 0.6 * (y - y0) / (y1 - y0));
      part.push(0);
    }
    for (let k = 0; k < 3; k++) for (let q = 0; q < 5; q++) {
      const i0 = base + k * 5 + q, i1 = base + k * 5 + ((q + 1) % 5);
      idx.push(i0, i0 + 5, i1, i1, i0 + 5, i1 + 5);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute("aShade", new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

// --- materials -----------------------------------------------------------------

interface Palette {
  leaf: number;
  leafLight: number;
  leafDark: number;
  trunk: number;
}

/** Reeds: thin blades in one geometry (aShade runs up a blade), leaning in the match's wind. */
function reedMaterial(name: string, P: Palette, time: N, wind: WindField): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = name;
  mat.metalness = 0;
  mat.roughness = 0.95;
  mat.side = THREE.DoubleSide;
  const vShade: N = varying(attribute("aShade", "float"), "vReedShade");
  const lp: N = positionLocal;
  mat.positionNode = lp.add(plantLean(wind, time, vec2(lp.x, lp.z), positionGeometry.y.div(1.8), 0.7, float(1)));
  const vPart: N = varying(attribute("aPart", "float"), "vReedPart");
  mat.colorNode = Fn(() => {
    const leaf = mix(color(P.leafDark), color(P.leaf), smoothstep(0.1, 0.55, vShade)).toVar();
    leaf.assign(mix(leaf, color(P.leafLight), smoothstep(0.6, 1.1, vShade)));
    return mix(color(0x5a3a22).mul(vShade.mul(0.5).add(0.7)), leaf.mul(WEATHER.leaf), vPart);
  })();
  // Thin blades take the light of the open sky on both faces (a face turned away would be black).
  mat.normalNode = transformNormalToView(vec3(0, 1, 0));
  applyCloudShadow(mat);
  return mat;
}

function rockGeometry(r: RockShape): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(r.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(r.nor, 3));
  g.setIndex(r.idx);
  return g;
}

/** Weathered stone, read along its faces in the world, so no two rocks wear the same marks: darker where it meets the ground, moss and grass creeping over its top. */
function rockMaterial(style: StylePreset, noise: THREE.Texture): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial();
  mat.name = `${style.name}-rocks`;
  mat.metalness = 0;
  mat.roughness = 0.92;
  const p: N = positionWorld, n: N = normalWorld;
  const uv: N = boxUV(p, n);
  const broad: N = texture(noise, uv.div(3.1)), fine: N = texture(noise, uv.div(0.9).add(0.37));
  const crack: N = float(1).sub(smoothstep(0.0, 0.07, texture(noise, uv.div(3.4).add(0.6)).b));
  const base: N = positionGeometry.y;
  const stone: N = mix(color(style.rock), color(style.ground.rockLight), broad.r.mul(0.7).add(0.1))
    .mul(fine.g.mul(0.42).add(broad.g.mul(0.22)).add(0.66))
    .mul(float(1).sub(crack.mul(0.45)))
    .mul(smoothstep(-0.3, 0.35, base).mul(0.38).add(0.62));
  const lichen: N = smoothstep(0.6, 0.72, fine.r.mul(0.5).add(broad.b.mul(0.5))).mul(smoothstep(-0.1, 0.5, n.y)).mul(0.5);
  const turf = turfAt(vec2(p.x, p.z), float(8));
  const top: N = bladeEdge(smoothstep(0.42, 1.05, n.y.add(broad.g.sub(0.5).mul(0.9)).add(fine.g.sub(0.5).mul(0.3))), turf.blade, 0.12);
  const moss: N = mix(color(style.ground.moss), color(style.ground.grass2), turf.dry).mul(turf.light.mul(1.2).add(0.34)).mul(WEATHER.grass);
  // Snow is blown up against its foot, on the side away from the wind most (applyCloudShadow lays it on its top).
  const drift: N = float(1).sub(smoothstep(-0.02, 0.2, base.add(broad.g.sub(0.5).mul(0.34)))).mul(WEATHER.snow);
  mat.colorNode = mix(mix(mix(stone, color(style.ground.lichen).mul(0.9), lichen), moss, top.mul(0.9)), vec3(0.8, 0.86, 0.95), drift.mul(0.92));
  // Light bounced from the ground: a backlit boulder reads as dark stone, not a hole.
  mat.emissiveNode = stone.mul(0.05);
  applyCloudShadow(mat);
  return mat;
}

interface StyleScatter {
  meshes: THREE.InstancedMesh[];
  fullCounts: number[];
  materials: THREE.Material[];
  /** Trees, bushes and the far trees' cards: one mesh per kind, drawn from an instanced geometry; how many it has, and how many of them Low draws. */
  cards: THREE.Mesh[];
  cardCounts: Array<{ all: number; half: number }>;
  textures: THREE.Texture[];
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _e = new THREE.Euler();

type Placer = (s: Spot, m: THREE.Matrix4, c: THREE.Color) => void;

/** Trees whose shadow can reach the ground the shadow map covers (shadows.ts), from whichever side the sun stands. */
function throwsShadow(s: Spot): boolean {
  return Math.abs(s.x) < SHADOW_BOX.x1 + 42 && s.z > SHADOW_BOX.z0 - 30 && s.z < SHADOW_BOX.z1 + 30;
}

/** The pine's needles, bluer than a spruce's, and its red stem. */
const PINE = { leaf: 0x3f6349, leafLight: 0x7c965e, leafDark: 0x213c32, trunk: 0x74503d };
/** What a tree that died standing has weathered to. */
const SNAG = 0x70685d;

/** The tint of one tree's leaves: each stand has its own, no two trees in it are quite alike, and here and there an oak is already turning. */
function leafTint(species: TreeKind["species"], s: Spot): { r: number; g: number; b: number } {
  const a = ownNumber(s.x, s.z), b = ownNumber(s.z, s.x, 1);
  const stand = vnoise(s.x / 41 + 17.3, s.z / 41 - 3.9) - 0.5;
  const k = 0.84 + s.tint * 0.28 + stand * 0.22;
  if (species === "conifer" || species === "pine") return { r: k * (0.86 + a * 0.3 + stand * 0.3), g: k * (0.94 + a * 0.1), b: k * (0.84 + b * 0.28 - stand * 0.3) };
  if (species === "birch") return { r: k * (0.94 + a * 0.24), g: k * (0.96 + b * 0.06), b: k * (0.72 + b * 0.36) };
  if (species === "broadleaf") {
    if (a > 0.86) return { r: k * 1.62, g: k * (0.98 + b * 0.16), b: k * 0.62 };
    if (a > 0.79) return { r: k * 1.72, g: k * (0.72 + b * 0.1), b: k * 0.56 };
    return { r: k * (0.86 + a * 0.32), g: k * (0.92 + b * 0.14), b: k * (0.76 + b * 0.36) };
  }
  return { r: k, g: k, b: k };
}

export class Scatter {
  readonly root = new THREE.Group();
  private trees: TreeSpot[];
  private bushes: Spot[];
  private reeds: Spot[];
  private rocks: Spot[];
  private logs: Spot[];
  private stumps: Spot[];
  private styles = new Map<StyleName, StyleScatter>();
  private current: StyleScatter | null = null;
  private half = false;
  private noise: THREE.Texture;
  private time: N;
  private sunDir: N;
  private wind: WindField;

  constructor(noise: THREE.Texture, time: N, sunDir: N, wind: WindField) {
    this.noise = noise;
    this.time = time;
    this.sunDir = sunDir;
    this.wind = wind;
    this.trees = sowTrees();
    this.bushes = placeBushes(880);
    this.reeds = placeReeds();
    this.rocks = placeRocks(1500);
    this.logs = placeLogs(34);
    this.stumps = placeStumps(this.logs);
    // Before the ground's cover is made into a texture (setStyle).
    shadeUnder(this.trees);
    this.root.name = "scatter";
  }

  /** One instanced mesh per (geometry, near or far), casting shadows when near; far ones may use a simpler geometry. */
  private instance(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], place: Placer, out: StyleScatter, farGeo = geo) {
    for (const near of [true, false]) {
      const list = spots.filter((s) => s.near === near);
      if (!list.length) continue;
      // Room past one uniform block, so the meshes on one material share its programs (see instancing.ts).
      const mesh = new THREE.InstancedMesh(near ? geo : farGeo, mat, sharedCapacity(list.length));
      mesh.count = list.length;
      mesh.name = `${name}-${near ? "near" : "far"}`;
      list.forEach((s, i) => {
        _c.setRGB(1, 1, 1);
        place(s, _m, _c);
        mesh.setMatrixAt(i, _m);
        mesh.setColorAt(i, _c);
      });
      mesh.castShadow = near;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      out.meshes.push(mesh);
      out.fullCounts.push(list.length);
    }
  }

  /** One mesh of a plant over its spots. */
  private plant(name: string, soup: Soup, mat: THREE.Material, spots: PlantSpot[], shadow: boolean, out: StyleScatter) {
    if (!spots.length) return;
    const mesh = new THREE.Mesh(plantGeometry(soup, spots), mat);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    out.cards.push(mesh);
    out.cardCounts.push({ all: spots.length, half: Math.ceil(spots.length / 2) });
  }

  private build(style: StylePreset): StyleScatter {
    const out: StyleScatter = { meshes: [], fullCounts: [], materials: [], cards: [], cardCounts: [], textures: [] };
    const looks: Record<TreeKind["species"], PlantLook> = {
      conifer: { name: `${style.name}-conifers`, colors: style.trees, height: 9.6, lean: 0.6, sprays: true, glow: 0.13 },
      pine: { name: `${style.name}-pines`, colors: PINE, height: 10.4, lean: 0.7, glow: 0.3 },
      broadleaf: { name: `${style.name}-broadleaf`, colors: style.broadleaf, height: 8.5, lean: 0.55, glow: 0.4, bare: BARE.broadleaf },
      birch: { name: `${style.name}-birch`, colors: style.birch, height: 8.4, lean: 0.85, glow: 0.45, tremble: 0.16, bare: BARE.birch },
      dead: { name: `${style.name}-dead`, colors: { ...style.trees, trunk: SNAG }, height: 6.4, lean: 0.3 },
    };
    this.stand(style, looks, out);

    const bushMat = plantMaterial({ name: `${style.name}-bushes`, colors: style.bushes, height: 1.4, lean: 0.2, glow: 0.3, tremble: 0.12 }, this.wind, this.time, this.sunDir);
    out.materials.push(bushMat);
    const bush = (s: Spot): PlantSpot => {
      const k = 0.8 + ownNumber(s.x, s.z) * 0.4, warm = (s.tint - 0.4) * 0.5;
      return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, w: s.s * (1.05 + s.tint * 0.35), h: s.s * (0.95 + s.variant * 0.4), r: k * (1 + Math.max(0, warm)), g: k, b: k * (1 - Math.max(0, warm) * 0.6) };
    };
    for (const near of [true, false]) {
      const tag = near ? "near" : "far", list = this.bushes.filter((s) => s.near === near);
      this.plant(`bushes-${style.name}-shrub-${tag}`, shrub(51), bushMat, list.filter((s) => s.variant < 0.62).map(bush), near, out);
      this.plant(`bushes-${style.name}-gorse-${tag}`, gorse(52), bushMat, list.filter((s) => s.variant >= 0.62).map(bush), near, out);
    }

    const reedMat = reedMaterial(`${style.name}-reeds`, style.reeds, this.time, this.wind);
    const rmat = rockMaterial(style, this.noise);
    out.materials.push(reedMat, rmat);
    const reed: Placer = (s, m, c) => {
      _p.set(s.x, s.y, s.z);
      _q.setFromEuler(_e.set(0, s.yaw, 0));
      _s.set(s.s, s.s * (0.85 + s.variant * 0.35), s.s);
      m.compose(_p, _q, _s);
      c.offsetHSL((s.tint - 0.5) * 0.05, 0, 0);
      c.multiplyScalar(0.8 + s.tint * 0.3);
    };
    this.instance(`reeds-${style.name}`, reeds(61), reedMat, this.reeds, reed, out, reeds(61, 7, 1, 2));

    const rock: Placer = (s, m, c) => {
      _p.set(s.x, s.y, s.z);
      _q.setFromEuler(_e.set(s.tilt ?? 0, s.yaw, (s.tint - 0.5) * 0.5));
      _s.set(s.s * (0.8 + s.variant * 0.5), s.s * (0.6 + s.tint * 0.5), s.s);
      m.compose(_p, _q, _s);
      c.multiplyScalar(0.8 + s.tint * 0.35);
    };
    // Boulders are two rocks grown together, with worn edges; stones in the grass are one, rounder or blockier; far ones keep their sharp edges.
    const boulders = this.rocks.filter((s) => s.s > 1.2);
    const rocksA = this.rocks.filter((s) => s.s <= 1.2 && s.variant < 0.5), rocksB = this.rocks.filter((s) => s.s <= 1.2 && s.variant >= 0.5);
    const boulder = (wear: number) =>
      rockGeometry(
        rockPile([
          { shape: rockShape({ seed: 71, cuts: 17, wear, tall: 0.86 }), at: [0, 0, 0], size: 1, yaw: 0 },
          { shape: rockShape({ seed: 72, cuts: 13, wear: wear * 1.4, tall: 0.8 }), at: [0.62, -0.06, 0.34], size: 0.58, yaw: 0.9 },
        ]),
      );
    this.instance(`rocks-${style.name}-boulders`, boulder(0.055), rmat, boulders, rock, out, boulder(0));
    this.instance(`rocks-${style.name}-a`, rockGeometry(rockShape({ seed: 73, cuts: 14, wear: 0.09, tall: 0.72 })), rmat, rocksA, rock, out, rockGeometry(rockShape({ seed: 73, cuts: 9, wear: 0 })));
    this.instance(`rocks-${style.name}-b`, rockGeometry(rockShape({ seed: 74, cuts: 10, wear: 0.06, tall: 0.66 })), rmat, rocksB, rock, out, rockGeometry(rockShape({ seed: 74, cuts: 8, wear: 0 })));

    // Fallen trunks and the stumps they left: old wood, moss and fern.
    const old = plantMaterial({ name: `${style.name}-deadwood`, colors: { ...style.bushes, trunk: style.deadwood, flower: undefined }, height: 4, lean: 0.02, glow: 0.15, tremble: 0.05 }, this.wind, this.time, this.sunDir);
    out.materials.push(old);
    const lying = (s: Spot): PlantSpot => ({ x: s.x, y: s.y, z: s.z, yaw: s.yaw, w: s.s * (0.85 + s.tint * 0.4), h: s.s, r: 0.9 + s.tint * 0.2, g: 0.95, b: 0.8 });
    for (const [k, seed] of [81, 82].entries()) this.plant(`logs-${style.name}-${k}`, fallenLog(seed), old, this.logs.filter((_, i) => i % 2 === k).map(lying), true, out);
    this.plant(`stumps-${style.name}`, stump(83), old, this.stumps.map(lying), true, out);
    return out;
  }

  /**
   * The trees: a model mesh for each kind over those inside the fade, one mesh of cards for all those beyond the battlefield's
   * edge, painted from the same shapes, and one for the shadows that reach the field.
   */
  private stand(style: StylePreset, looks: Record<TreeKind["species"], PlantLook>, out: StyleScatter) {
    const mats = new Map<TreeKind["species"], THREE.Material>();
    const pictures: Array<readonly [string, CardImage]> = [];
    const soups = new Map(TREE_KINDS.map((k) => [k.id, k.build()] as const));
    const winter = (species: TreeKind["species"]) => `${species}-bare`;
    for (const kind of TREE_KINDS) {
      const colors = looks[kind.species].colors, soup = soups.get(kind.id)!, bare = BARE[kind.species];
      pictures.push([kind.id, rasterCard(soup, colors, 256)]);
      // One picture of a bare tree does for all of its species.
      if (bare && !pictures.some(([id]) => id === winter(kind.species))) pictures.push([winter(kind.species), rasterCard(inWinter(soup, bare), { leaf: TWIG, leafLight: 0x8a7c6c, leafDark: 0x322a24, trunk: colors.trunk }, 256)]);
    }
    const sheet = packCards(pictures), tex = cardTexture(sheet);
    out.textures.push(tex);
    const cards: CardSpot[] = [], thrown: CardSpot[] = [], later: CardSpot[] = [];
    for (const kind of TREE_KINDS) {
      const look = looks[kind.species];
      const mat = mats.get(kind.species) ?? plantMaterial(look, this.wind, this.time, this.sunDir);
      if (!mats.has(kind.species)) out.materials.push(mat);
      mats.set(kind.species, mat);
      const cell = sheet.cells.get(kind.id)!, bare: CardCell = sheet.cells.get(winter(kind.species)) ?? cell;
      const tree = (s: Spot): PlantSpot => {
        const w = s.s * 1.1;
        return { x: s.x, y: s.y, z: s.z, yaw: s.yaw, w, h: w * (0.9 + s.tint * 0.25), ...leafTint(kind.species, s) };
      };
      const card = (s: Spot): CardSpot => {
        const t = tree(s);
        return { x: t.x, y: t.y, z: t.z, sx: s.yaw > Math.PI ? -t.w : t.w, sy: t.h, r: t.r, g: t.g, b: t.b, cell, bare, lean: look.lean, snowAt: kind.species === "conifer" || kind.species === "pine" ? 0.07 : 0.16 };
      };
      const spots = this.trees.filter((s) => s.kind === kind.id);
      const models = spots.filter((s) => isModel(s.x, s.z));
      this.plant(`trees-${style.name}-${kind.id}`, soups.get(kind.id)!, mat, models.map(tree), false, out);
      for (const s of spots) if (!isModel(s.x, s.z)) cards.push(card(s));
      // Low draws the first half of each kind: their shadows come first.
      models.forEach((s, i) => {
        if (throwsShadow(s)) (i < Math.ceil(models.length / 2) ? thrown : later).push(card(s));
      });
    }
    const add = (name: string, mat: THREE.Material, spots: CardSpot[], half: number) => {
      const mesh = new THREE.Mesh(cardGeometry(spots), mat);
      mesh.name = `${name}-${style.name}`;
      mesh.frustumCulled = false;
      out.cards.push(mesh);
      out.cardCounts.push({ all: spots.length, half });
      out.materials.push(mat);
      return mesh;
    };
    // Dealt out again, so the first half of them (all that Low draws) is an even thinning of the woods. In each half those
    // nearest the field come first: a wood is many deep, and what they hide is then not painted for nothing.
    cards.sort((a, b) => ownNumber(a.x, a.z, 2) - ownNumber(b.x, b.z, 2));
    const half = Math.ceil(cards.length / 2), off = (c: CardSpot) => Math.hypot(c.x, c.z - MID_Z);
    const dealt = [cards.slice(0, half), cards.slice(half)].flatMap((l) => l.sort((a, b) => off(a) - off(b)));
    add("tree-cards", cardMaterial(`${style.name}-tree-cards`, tex, this.wind, this.time), dealt, half).receiveShadow = true;
    const shadows = add("tree-shadows", cardShadowMaterial(tex, this.sunDir), [...thrown, ...later], thrown.length);
    shadows.castShadow = true;
    shadows.layers.set(SHADOW_LAYER);
  }

  setStyle(style: StylePreset) {
    let s = this.styles.get(style.name);
    if (!s) {
      s = this.build(style);
      this.styles.set(style.name, s);
    }
    if (this.current) for (const m of [...this.current.meshes, ...this.current.cards]) this.root.remove(m);
    this.current = s;
    for (const m of [...s.meshes, ...s.cards]) this.root.add(m);
    this.applyDensity();
  }

  /** Half density (low tier): instances are in random order, so the first half is an even subset. */
  setHalfDensity(half: boolean) {
    this.half = half;
    this.applyDensity();
  }

  private applyDensity() {
    if (!this.current) return;
    const s = this.current;
    s.meshes.forEach((m, i) => {
      m.count = this.half ? Math.ceil(s.fullCounts[i] / 2) : s.fullCounts[i];
      // On Low only the trees cast shadows; bushes, reeds, stones and logs do not.
      if (m.name.endsWith("-near")) m.castShadow = !this.half;
    });
    s.cards.forEach((c, i) => {
      (c.geometry as THREE.InstancedBufferGeometry).instanceCount = this.half ? s.cardCounts[i].half : s.cardCounts[i].all;
      if (/^(bushes-.*-near|logs-.*|stumps-.*)$/.test(c.name)) c.castShadow = !this.half;
    });
  }

  dispose() {
    for (const s of this.styles.values()) {
      for (const m of [...s.meshes, ...s.cards]) m.geometry.dispose();
      for (const m of s.materials) m.dispose();
      for (const t of s.textures) t.dispose();
    }
  }
}

