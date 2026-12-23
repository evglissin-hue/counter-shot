// A lord's arms on paper: the shield his castle bears over its gate, printed
// small beside the number of his siege, from the same drawing the world's
// banners are painted with (render/armsSheet.ts).

import { armsAt, armsOf, chargeOn } from "../render/armsSheet";

const W = 100, H = 118;
const drawn = new Map<string, string>();

/** Half the shield's width at a height (both -1 to 1): straight sides, then drawn in to a point. */
const half = (y: number) => 0.94 * (y > 0.1 ? 1 : Math.sqrt(Math.max(0, 1 - Math.pow((0.1 - y) / 1.06, 2))));

/** An <img> of the arms of `name` on his cloth (sRGB hex). */
export function armsHtml(name: string, cloth: number): string {
  const k = armsOf(name), key = `${k} ${cloth}`;
  let url = drawn.get(key);
  if (url === undefined) {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d");
    if (!g) return "";
    const img = g.createImageData(W, H);
    const rgb = (h: number) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
    const field = rgb(cloth), charge = rgb(chargeOn(cloth)), ink = [28, 22, 16];
    const N = 3;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let r = 0, gr = 0, b = 0, a = 0;
      for (let q = 0; q < N * N; q++) {
        const x = ((i + ((q % N) + 0.5) / N) / W) * 2 - 1, y = 1 - ((j + (Math.floor(q / N) + 0.5) / N) / H) * 2;
        const in_ = Math.min(half(y) - Math.abs(x), 0.95 - y);
        if (in_ < 0) continue;
        a++;
        // The charge sits a little high, where the shield is widest.
        const [d, dark] = armsAt(k, x * 1.24, (y - 0.12) * 1.34);
        const p = in_ < 0.055 ? ink : d < 0 ? charge : field, m = in_ >= 0.055 && d >= 0 && dark < 0 ? 0.68 : 1;
        r += p[0] * m;
        gr += p[1] * m;
        b += p[2] * m;
      }
      if (!a) continue;
      const o = (j * W + i) * 4;
      img.data[o] = r / a;
      img.data[o + 1] = gr / a;
      img.data[o + 2] = b / a;
      img.data[o + 3] = (a / (N * N)) * 255;
    }
    g.putImageData(img, 0, 0);
    url = c.toDataURL("image/png");
    drawn.set(key, url);
  }
  return `<img class="arms" src="${url}" width="${W}" height="${H}" alt="">`;
}
