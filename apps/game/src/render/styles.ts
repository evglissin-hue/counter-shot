// The painted look as data: what the world is made of (stone, brick, timber,
// cloth, grass, water) and how its blocks are cut. The light it stands in is
// not here: that is a mood (moods.ts), which can change while you watch.

import * as THREE from "three/webgpu";

export type StyleName = "painted";

export type TreeKind = "conifer";

export interface StylePreset {
  name: StyleName;
  /** Soft shadow radius in texels at 2048 (scaled with the map size). */
  shadowRadius: number;
  /** Distant mountains: base colour and how much they dissolve into haze. */
  mountain: number;
  mountainHaze: number;
  toneMapping: THREE.ToneMapping;
  /** Glow round what is brighter than white (its strength is the mood's). */
  bloom: { radius: number; threshold: number };
  ao: { radius: number; thickness: number; power: number; strength: number };
  geometry: {
  /** 0 = sharp boxes, 1 = single chamfer, 2 = rounded. */
  bevelSegments: number;
  bevelRadius: number;
  flat: boolean;
};
  stone: {
  colors: number[];
  mortar: number;
  mortarWidth: number;
  hueJitter: number;
  valueJitter: number;
  /** Brightness at the bottom of each block (1 = none). */
  bottomShade: number;
  /** Random inset per block (metres), for a hand-laid look. */
  sizeJitter: number;
  detail: number;
  grime: number;
  moss: number;
  mossColor: number;
  roughness: number;
  bump: number;
};
  /** Ashwright brick (castle 1): base colours, mortar and the soot near the top. */
  brick: {
  colors: number[];
  mortar: number;
  soot: number;
};
  wood: number;
  woodDark: number;
  plaster: number;
  timber: number;
  roof: number[];
  /** M3: roofs by building kind (barracks, Powder Mill, Foundry), so a courtyard reads from above. */
  buildingRoofs: number[][];
  pole: number;
  finial: number;
  emblem: number;
  tattered: boolean;
  ground: {
  grass: number;
  grass2: number;
  grassDark: number;
  hill: number;
  dirt: number;
  road: number;
  mud: number;
  /** Dry grass in drifts, heath on the valley sides. */
  straw: number;
  heath: number;
  /** Flowers in the grass: white, yellow, purple, and a few red. */
  flowerA: number;
  flowerB: number;
  flowerC: number;
  flowerD: number;
  /** Crags: the light strata, lichen on the tops, moss low down. */
  rockLight: number;
  lichen: number;
  moss: number;
  /** The stream's banks: gravel and pebbles at the water line, wet mud above. */
  gravel: number;
  wetMud: number;
  roughness: number;
};
  water: { shallow: number; deep: number; reflect: number };
  trees: {
  kind: TreeKind;
  leaf: number;
  leafLight: number;
  leafDark: number;
  trunk: number;
};
  /** Broadleaf stands late in the year, bushes and gorse, reeds at the water: leaf, light, dark, wood. */
  broadleaf: { leaf: number; leafLight: number; leafDark: number; trunk: number };
  birch: { leaf: number; leafLight: number; leafDark: number; trunk: number };
  bushes: { leaf: number; leafLight: number; leafDark: number; trunk: number; flower: number };
  reeds: { leaf: number; leafLight: number; leafDark: number; trunk: number };
  /** Fallen trunks and stumps: old grey-brown wood. */
  deadwood: number;
  rock: number;
  iron: number;
  dust: number;
  chip: number;
  aim: number;
  aimEdge: number;
  ghost: number;
}

export const PAINTED: StylePreset = {
  name: "painted",
  shadowRadius: 2.4,
  mountain: 0x53647e,
  mountainHaze: 0.62,
  toneMapping: THREE.AgXToneMapping,
  bloom: { radius: 0.5, threshold: 1.0 },
  ao: { radius: 1.3, thickness: 1.3, power: 1.35, strength: 0.72 },
  geometry: { bevelSegments: 0, bevelRadius: 0, flat: false },
  // The target castle: pale limestone that takes the light, so it stands off the woods behind it.
  stone: {
    colors: [0xa99f8a, 0x9c927e, 0xb4aa94, 0xa29884, 0xada38f],
    mortar: 0x57503f,
    mortarWidth: 0.03,
    hueJitter: 0.022,
    valueJitter: 0.13,
    bottomShade: 0.84,
    sizeJitter: 0.03,
    detail: 0.34,
    grime: 0.5,
    moss: 0.42,
    mossColor: 0x5f7040,
    roughness: 0.92,
    bump: 1.0,
  },
  // Yours: warm red brick with pale stone dressings.
  brick: {
    colors: [0x8b4a36, 0x7d4332, 0x97533d, 0x74402f, 0x88503c],
    mortar: 0x6a5a48,
    soot: 0x2a201b,
  },
  wood: 0x7a6750,
  woodDark: 0x43362a,
  plaster: 0xc6b797,
  timber: 0x4a3a2c,
  roof: [0x5a4a52, 0x4f424c, 0x64525a],
  // Weathered oak shingles on a barracks, a light boarded roof on a Powder Mill (built to lift off in a blast), blue slate on a Foundry.
  buildingRoofs: [
    [0x86573a, 0x7a4f34, 0x906043],
    [0xb09a68, 0xa38d5e, 0xbba574],
    [0x4a5666, 0x434e5d, 0x536070],
  ],
  pole: 0x5a4836,
  finial: 0xb08a4a,
  emblem: 0xf0dfae,
  tattered: true,
  ground: {
    grass: 0x5d7d33,
    grass2: 0x7b9140,
    grassDark: 0x37562a,
    hill: 0x76894a,
    dirt: 0x786850,
    road: 0x8c7c63,
    mud: 0x584a39,
    straw: 0xb29a55,
    heath: 0x86607a,
    flowerA: 0xf0ead0,
    flowerB: 0xe6c04a,
    flowerC: 0x9a68c4,
    flowerD: 0xd2492e,
    rockLight: 0xa8a294,
    lichen: 0xb0ac70,
    moss: 0x55702f,
    gravel: 0x8c8570,
    wetMud: 0x3a2f24,
    roughness: 0.92,
  },
  water: { shallow: 0x5a8f7c, deep: 0x1d5058, reflect: 0.95 },
  trees: { kind: "conifer", leaf: 0x2c5238, leafLight: 0x4c7a48, leafDark: 0x1a3830, trunk: 0x4f4236 },
  broadleaf: { leaf: 0x5c7230, leafLight: 0x8f9c40, leafDark: 0x35502a, trunk: 0x5a4d3e },
  birch: { leaf: 0x8e9a3c, leafLight: 0xc9c25c, leafDark: 0x4f6126, trunk: 0xc6bca8 },
  bushes: { leaf: 0x4c6a30, leafLight: 0x7c8e3e, leafDark: 0x28401e, trunk: 0x46382a, flower: 0xe8c040 },
  reeds: { leaf: 0x8c8c48, leafLight: 0xc4b06a, leafDark: 0x465026, trunk: 0x50502e },
  deadwood: 0x665c4e,
  rock: 0x7e7a70,
  iron: 0x34322f,
  dust: 0xb9ab92,
  chip: 0x9a8f7e,
  // Aim marks are cold white with a dark outline, whatever the light.
  aim: 0xf4f8ff,
  aimEdge: 0x0a0c0f,
  ghost: 0xe6eef6,
};
