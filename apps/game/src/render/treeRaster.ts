// Paints a plant's soup into an RGBA image from the side (look round L3.5),
// once at load, for the flat cards that stand in for far trees. A small
// software rasteriser with a depth buffer and a 2 by 2 supersample: it turns
// each square of leaves to the viewer and cuts it from the leaf sheet as the
// plant material does, so a card is the tree it stands for. It lives apart
// from three.js so Node can test the silhouettes.

import { ATLAS_H, ATLAS_W, halve, keepCover, kept, leafLevels, sheetBytes, type Sheet } from "./leafAtlas";
import { spread, type Soup } from "./treeShapes";

export interface PlantColors {
  leaf: number;
  leafLight: number;
  leafDark: number;
  trunk: number;
  /** Its flowers, if it has any. */
  flower?: number;
}

export interface CardImage {
  width: number;
  height: number;
  /** RGBA, rows from the top (image order). */
  data: Uint8Array;
  /** Half the card's width in model metres. */
  halfWidth: number;
  /** The card's height in model metres (from the ground up). */
  tall: number;
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function rgb(hex: number): [number, number, number] {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function mix3(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** How the ramp from a plant's dark to its light colour is read: the baked shade and the stroke's own value (the material uses the same numbers). */
export const RAMP = { shade: 0.8, value: 1.2, warm: 0.16, dark: [-0.12, 0.52], light: [0.58, 1.3], wood: [0.5, 1.6], stroke: 0.7 } as const;

/** The plant material's colour for a part, a shade and a stroke of the sheet, on the CPU (the same mixes as the material). */
export function plantColor(P: PlantColors, part: number, shade: number, value = 0.5, warm = 0.5, bloom = 0): [number, number, number] {
  const k = shade * RAMP.shade + (value - 0.5) * RAMP.value + (warm - 0.5) * RAMP.warm;
  let leaf = mix3(rgb(P.leafDark), rgb(P.leaf), smooth(RAMP.dark[0], RAMP.dark[1], k));
  leaf = mix3(leaf, rgb(P.leafLight), smooth(RAMP.light[0], RAMP.light[1], k));
  const depth = 1 + (value - 0.5) * RAMP.stroke;
  leaf = [leaf[0] * depth, leaf[1] * depth, leaf[2] * depth];
  if (bloom > 0) {
    const f = rgb(P.flower ?? 0xe8c040), b = 0.55 + value * 0.8;
    leaf = mix3(leaf, [f[0] * b, f[1] * b, f[2] * b], bloom);
  }
  const w = (RAMP.wood[0] + value * RAMP.wood[1]) * (shade * 0.6 + 0.5);
  const t = rgb(P.trunk);
  return mix3([t[0] * w, t[1] * w, t[2] * w], leaf, part);
}

/** Paint the soup seen from +z (x to the right, y up), `pxHigh` pixels tall; its width is rounded up to a whole number of 16 pixels. */
export function rasterCard(soup: Soup, P: PlantColors, pxHigh: number): CardImage {
  const ss = 2;
  const pos = spread(soup);
  let maxX = 0.1, maxY = 0.1;
  for (let i = 0; i < pos.length; i += 3) {
    maxX = Math.max(maxX, Math.abs(pos[i]));
    maxY = Math.max(maxY, pos[i + 1]);
  }
  const tall = maxY * 1.02;
  const height = pxHigh;
  const width = Math.ceil((pxHigh * 2 * maxX * 1.03) / tall / 16) * 16;
  const halfWidth = (width * tall) / height / 2;
  const W = width * ss, Hh = height * ss;
  const kx = W / (halfWidth * 2), ky = Hh / tall;
  const depth = new Float32Array(W * Hh).fill(-1e9);
  const col = new Float32Array(W * Hh * 3);
  const sheet = leafLevels()[0].data;
  // plantColor in plain numbers: this loop runs a few million times at load.
  const dark = rgb(P.leafDark), mid = rgb(P.leaf), light = rgb(P.leafLight), bloom = rgb(P.flower ?? 0xe8c040), bark = rgb(P.trunk);
  const px = (i: number) => W / 2 + pos[i * 3] * kx;
  const py = (i: number) => Hh - pos[i * 3 + 1] * ky;
  for (let t = 0; t < soup.idx.length; t += 3) {
    const a = soup.idx[t], b = soup.idx[t + 1], c = soup.idx[t + 2];
    const ax = px(a), ay = py(a), bx = px(b), by = py(b), cx = px(c), cy = py(c);
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(Hh - 1, Math.ceil(Math.max(ay, by, cy)));
    const leafy = soup.part[a] > 0.5;
    const d1 = (by - cy) / den, d2 = (cy - ay) / den;
    const za = pos[a * 3 + 2], zb = pos[b * 3 + 2], zc = pos[c * 3 + 2];
    const ua = soup.uv[a * 2], ub = soup.uv[b * 2], uc = soup.uv[c * 2], va = soup.uv[a * 2 + 1], vb = soup.uv[b * 2 + 1], vc = soup.uv[c * 2 + 1];
    const sa = soup.shade[a], sb = soup.shade[b], sc = soup.shade[c], na = soup.nor[a * 3 + 1], nb = soup.nor[b * 3 + 1], nc = soup.nor[c * 3 + 1];
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5 - cy;
      let l1 = ((by - cy) * (x0 + 0.5 - cx) + (cx - bx) * sy) / den, l2 = ((cy - ay) * (x0 + 0.5 - cx) + (ax - cx) * sy) / den;
      for (let x = x0; x <= x1; x++, l1 += d1, l2 += d2) {
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
        const z = l1 * za + l2 * zb + l3 * zc;
        const o = y * W + x;
        if (z <= depth[o]) continue;
        const tx = Math.min(ATLAS_W - 1, Math.max(0, ((l1 * ua + l2 * ub + l3 * uc) * ATLAS_W) | 0)), ty = Math.min(ATLAS_H - 1, Math.max(0, ((l1 * va + l2 * vb + l3 * vc) * ATLAS_H) | 0));
        const q = (ty * ATLAS_W + tx) * 4;
        if (leafy && sheet[q + 3] <= 127) continue;
        depth[o] = z;
        const shade = l1 * sa + l2 * sb + l3 * sc, value = sheet[q] / 255;
        // Only the sky's share of the light is painted in; the sun is the card material's.
        const lit = 0.84 + 0.16 * (l1 * na + l2 * nb + l3 * nc);
        if (!leafy) {
          const w = (RAMP.wood[0] + value * RAMP.wood[1]) * (shade * 0.6 + 0.5) * lit;
          col[o * 3] = bark[0] * w;
          col[o * 3 + 1] = bark[1] * w;
          col[o * 3 + 2] = bark[2] * w;
          continue;
        }
        const k = shade * RAMP.shade + (value - 0.5) * RAMP.value + (sheet[q + 1] / 255 - 0.5) * RAMP.warm;
        const t1 = smooth(RAMP.dark[0], RAMP.dark[1], k), t2 = smooth(RAMP.light[0], RAMP.light[1], k), deep = 1 + (value - 0.5) * RAMP.stroke, f = sheet[q + 2] / 255, fv = 0.55 + value * 0.8;
        for (let i = 0; i < 3; i++) {
          let v = dark[i] + (mid[i] - dark[i]) * t1;
          v = (v + (light[i] - v) * t2) * deep;
          col[o * 3 + i] = (v + (bloom[i] * fv - v) * f) * lit;
        }
      }
    }
  }
  // Down to the card's size: alpha is the covered share, colour the mean of the covered samples.
  const data = new Uint8Array(width * height * 4);
  let mr = 0, mg = 0, mb = 0, mn = 0;
  const n2 = ss * ss;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = 0; j < ss; j++) {
        for (let i = 0; i < ss; i++) {
          const o = (y * ss + j) * W + x * ss + i;
          if (depth[o] > -1e8) {
            r += col[o * 3];
            g += col[o * 3 + 1];
            b += col[o * 3 + 2];
            n++;
          }
        }
      }
      const q = (y * width + x) * 4;
      if (n) {
        data[q] = Math.round(Math.min(1, r / n) * 255);
        data[q + 1] = Math.round(Math.min(1, g / n) * 255);
        data[q + 2] = Math.round(Math.min(1, b / n) * 255);
        mr += r / n;
        mg += g / n;
        mb += b / n;
        mn++;
      }
      data[q + 3] = Math.round((n / n2) * 255);
    }
  }
  // Empty pixels take the mean colour, so mipmaps and filtering never bleed black into the edge.
  if (mn) {
    const R = Math.round((mr / mn) * 255), G = Math.round((mg / mn) * 255), B = Math.round((mb / mn) * 255);
    for (let q = 0; q < data.length; q += 4) {
      if (data[q + 3] === 0) {
        data[q] = R;
        data[q + 1] = G;
        data[q + 2] = B;
      }
    }
  }
  return { width, height, data, halfWidth, tall };
}

/** One picture's place on the sheet of cards: its corner and size as texture coordinates (v up), and its size in model metres. */
export interface CardCell {
  u: number;
  v: number;
  w: number;
  h: number;
  /** The picture's whole width and its height from the ground up (m). */
  wide: number;
  tall: number;
}

/** Every far tree's picture on one sheet, so all of them are one draw. */
export interface CardSheet {
  width: number;
  height: number;
  /** The levels in texture order, the full size first: each picture keeps the covered share of its first, so a far wood neither thins out nor fills in. */
  levels: Array<{ width: number; height: number; data: Uint8Array }>;
  cells: Map<string, CardCell>;
}

/** Lay the pictures side by side in rows, the widest first, each in the first row with room for it (all are of one height, a power of two). */
export function packCards(pictures: ReadonlyArray<readonly [string, CardImage]>, width = 1024): CardSheet {
  const tall = pictures[0][1].height;
  const at: Array<{ id: string; img: CardImage; x: number; y: number }> = [], rows: number[] = [];
  for (const [id, img] of [...pictures].sort((a, b) => b[1].width - a[1].width)) {
    let r = rows.findIndex((used) => used + img.width <= width);
    if (r < 0) r = rows.push(0) - 1;
    at.push({ id, img, x: rows[r], y: r * tall });
    rows[r] += img.width;
  }
  const height = Math.pow(2, Math.ceil(Math.log2(rows.length * tall)));
  const rgba = new Float32Array(width * height * 4);
  const cells = new Map<string, CardCell>();
  for (const { id, img, x, y } of at) {
    for (let j = 0; j < img.height; j++) for (let i = 0; i < img.width * 4; i++) rgba[((y + j) * width + x) * 4 + i] = img.data[j * img.width * 4 + i] / 255;
    // A pixel in from the picture's sides, so that no tree wears the rim of its neighbour.
    cells.set(id, { u: (x + 1) / width, v: 1 - (y + img.height) / height, w: (img.width - 2) / width, h: (img.height - 1) / height, wide: img.halfWidth * 2 * (1 - 2 / img.width), tall: img.tall * (1 - 1 / img.height) });
  }
  let s: Sheet = { w: width, h: height, rgba };
  const want = at.map((c) => kept(s, c.x, c.y, c.img.width, c.img.height, 0.5)), all = kept(s, 0, 0, s.w, s.h, 0.5);
  const levels = [{ width: s.w, height: s.h, data: sheetBytes(s) }];
  while (s.w > 1 || s.h > 1) {
    s = halve(s);
    const k = s.w / width, level: Sheet = { w: s.w, h: s.h, rgba: s.rgba.slice() };
    // Further down than this a tree is a few pixels: the whole sheet keeps its cover, and no one of them.
    if (k < 1 / 16) keepCover(level, 0, 0, s.w, s.h, all);
    else at.forEach((c, i) => {
      keepCover(level, c.x * k, c.y * k, c.img.width * k, c.img.height * k, want[i]);
    });
    levels.push({ width: s.w, height: s.h, data: sheetBytes(level) });
  }
  return { width, height, levels, cells };
}

/** The share of a card's pixels that are mostly covered (alpha over half), and the share of its columns' rows that are open between covered pixels. */
export function cardStats(img: CardImage): { covered: number; gaps: number } {
  let covered = 0, gaps = 0, total = 0;
  for (let y = 0; y < img.height; y++) {
    let first = -1, last = -1;
    for (let x = 0; x < img.width; x++) {
      if (img.data[(y * img.width + x) * 4 + 3] > 127) {
        covered++;
        if (first < 0) first = x;
        last = x;
      }
    }
    if (first >= 0) {
      for (let x = first; x <= last; x++) if (img.data[(y * img.width + x) * 4 + 3] <= 127) gaps++;
      total += last - first + 1;
    }
  }
  return { covered: covered / (img.width * img.height), gaps: total ? gaps / total : 0 };
}
