// Paints a plant's soup into an RGBA image from the side (look round L3.5),
// once at load, for the flat cards that stand in for far trees. A small
// software rasteriser with a depth buffer and a 2 by 2 supersample: it turns
// each square of leaves to the viewer and cuts it from the leaf sheet as the
// plant material does, so a card is the tree it stands for. It lives apart
// from three.js so Node can test the silhouettes.

import { halve, keepCover, kept, readLeaf, sheetBytes, type Sheet } from "./leafAtlas";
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

function powerOfTwo(x: number): number {
  return Math.pow(2, Math.max(4, Math.round(Math.log2(x))));
}

/** Paint the soup seen from +z (x to the right, y up), `pxHigh` pixels tall (a power of two; the width is the nearest one). */
export function rasterCard(soup: Soup, P: PlantColors, pxHigh: number): CardImage {
  const ss = 2;
  const pos = spread(soup);
  let maxX = 0.1, maxY = 0.1;
  for (let i = 0; i < pos.length; i += 3) {
    maxX = Math.max(maxX, Math.abs(pos[i]));
    maxY = Math.max(maxY, pos[i + 1]);
  }
  const halfWidth = maxX * 1.02;
  const tall = maxY * 1.01;
  const height = pxHigh;
  const width = powerOfTwo((pxHigh * 2 * halfWidth) / tall);
  const W = width * ss, Hh = height * ss;
  const kx = W / (halfWidth * 2), ky = Hh / tall;
  const depth = new Float32Array(W * Hh).fill(-1e9);
  const col = new Float32Array(W * Hh * 3);
  const leaf = new Float32Array(4);
  const px = (i: number) => W / 2 + pos[i * 3] * kx;
  const py = (i: number) => Hh - pos[i * 3 + 1] * ky;
  for (let t = 0; t < soup.idx.length; t += 3) {
    const a = soup.idx[t], b = soup.idx[t + 1], c = soup.idx[t + 2];
    const ax = px(a), ay = py(a), bx = px(b), by = py(b), cx = px(c), cy = py(c);
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(Hh - 1, Math.ceil(Math.max(ay, by, cy)));
    const part = soup.part[a];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const sx = x + 0.5, sy = y + 0.5;
        const l1 = ((by - cy) * (sx - cx) + (cx - bx) * (sy - cy)) / den;
        const l2 = ((cy - ay) * (sx - cx) + (ax - cx) * (sy - cy)) / den;
        const l3 = 1 - l1 - l2;
        if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
        const z = l1 * pos[a * 3 + 2] + l2 * pos[b * 3 + 2] + l3 * pos[c * 3 + 2];
        const o = y * W + x;
        if (z <= depth[o]) continue;
        readLeaf(l1 * soup.uv[a * 2] + l2 * soup.uv[b * 2] + l3 * soup.uv[c * 2], l1 * soup.uv[a * 2 + 1] + l2 * soup.uv[b * 2 + 1] + l3 * soup.uv[c * 2 + 1], leaf);
        if (part > 0.5 && leaf[3] <= 0.5) continue;
        depth[o] = z;
        const shade = l1 * soup.shade[a] + l2 * soup.shade[b] + l3 * soup.shade[c];
        const ny = l1 * soup.nor[a * 3 + 1] + l2 * soup.nor[b * 3 + 1] + l3 * soup.nor[c * 3 + 1];
        // Only the sky's share of the light is painted in; the sun is the card material's.
        const lit = 0.84 + 0.16 * ny;
        const base = plantColor(P, part, shade, leaf[0], leaf[1], leaf[2]);
        col[o * 3] = base[0] * lit;
        col[o * 3 + 1] = base[1] * lit;
        col[o * 3 + 2] = base[2] * lit;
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

/** A card's levels in texture order, the full size first: each keeps the covered share of the first, so a far wood neither thins out nor fills in. */
export function cardLevels(img: CardImage): Array<{ width: number; height: number; data: Uint8Array }> {
  const rgba = new Float32Array(img.data.length);
  for (let i = 0; i < rgba.length; i++) rgba[i] = img.data[i] / 255;
  let s: Sheet = { w: img.width, h: img.height, rgba };
  const want = kept(s, 0, 0, s.w, s.h, 0.5);
  const out = [{ width: s.w, height: s.h, data: sheetBytes(s) }];
  while (s.w > 1 || s.h > 1) {
    s = halve(s);
    const level: Sheet = { w: s.w, h: s.h, rgba: s.rgba.slice() };
    if (s.w >= 4 && s.h >= 4) keepCover(level, 0, 0, s.w, s.h, want);
    out.push({ width: s.w, height: s.h, data: sheetBytes(level) });
  }
  return out;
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
