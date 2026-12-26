// The paper the pages are printed on: a tile of its grain, a little darker here
// and lighter there with a few fibres in it, and a tile of flecks where a
// printed block has not taken its ink. Made once at load and handed to the
// style sheet (pages.css: --grain, --fleck), so every page, slip and card is
// the same sheet as the plate behind it (render/ink.ts has the same paper).

const SIZE = 256;

/** Soft noise that repeats over the tile: `cells` lumps across it. */
function lumps(cells: number, rnd: () => number): (x: number, y: number) => number {
  const v = Float32Array.from({ length: cells * cells }, rnd), at = (i: number, j: number) => v[(j % cells) * cells + (i % cells)];
  return (x, y) => {
    const u = (x / SIZE) * cells, w = (y / SIZE) * cells, i = Math.floor(u), j = Math.floor(w), a = u - i, b = w - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b);
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
}

/** Make both tiles and give them to the page. Without a canvas the paper is plain. */
export function layPaper() {
  let seed = 7;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  const broad = lumps(5, rnd), fine = lumps(64, rnd), speck = lumps(110, rnd), wear = lumps(22, rnd);
  const tile = (name: string, paint: (x: number, y: number) => [number, number, number, number], after?: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    const g = c.getContext("2d");
    if (!g) return;
    const img = g.createImageData(SIZE, SIZE);
    for (let y = 0, o = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++, o += 4) {
        const p = paint(x, y);
        for (let k = 0; k < 4; k++) img.data[o + k] = p[k];
      }
    g.putImageData(img, 0, 0);
    after?.(g);
    document.documentElement.style.setProperty(name, `url(${c.toDataURL("image/png")})`);
  };
  tile(
    "--grain",
    (x, y) => {
      const v = (broad(x, y) - 0.5) * 0.9 + (fine(x, y) - 0.5) * 0.75 + (speck(x, y) - 0.5) * 0.5;
      return v < 0 ? [92, 68, 30, -v * 74] : [255, 252, 240, v * 120];
    },
    (g) => {
      // Fibres: short, bent, hardly there.
      g.strokeStyle = "rgba(92, 68, 30, 0.1)";
      g.lineWidth = 0.7;
      for (let k = 0; k < 46; k++) {
        const x = rnd() * SIZE, y = rnd() * SIZE, a = rnd() * Math.PI * 2, l = 5 + rnd() * 12;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rnd() * 5 - 2.5, y + Math.sin(a) * l * 0.5 + rnd() * 5 - 2.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
    },
  );
  tile("--fleck", (x, y) => [247, 238, 216, Math.max(0, speck(x, y) - 0.66) * 330 * Math.max(0, wear(x, y) - 0.22) + Math.max(0, broad(x, y) - 0.55) * 26]);
}
