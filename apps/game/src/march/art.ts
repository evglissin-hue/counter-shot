// The small drawings of the page: guns, wax seals, a camp on the map. Drawn here
// for this game, most of them in one colour (currentColor), so they sit in the
// text like printer's ornaments.

import type { SiegeHonour, WeaponKind } from "@keepfall/content";

const svg = (box: string, body: string, cls = "") => `<svg class="art ${cls}" viewBox="${box}" aria-hidden="true" fill="currentColor">${body}</svg>`;

const ring = (x: number, y: number, r: number, hole: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0zM${x - hole} ${y}a${hole} ${hole} 0 1 1 ${hole * 2} 0a${hole} ${hole} 0 1 1 ${-hole * 2} 0z`;

export const GUN_ART: Record<WeaponKind, string> = {
  longGun: svg("0 0 48 32", `<g transform="rotate(-10 20 14)"><path d="M5.4 9.8h6.2V8.7h2.2v1.2l9.2.6v-1h2v1.1l12.2.9 1.7-1.9h2.7v9.6h-2.7l-1.7-1.9-12.2.9v1.1h-2v-1l-9.2.6v1.2h-2.2v-1.1H5.4z"/><circle cx="3.3" cy="14.3" r="2.1"/></g><path d="M7.4 21.2h12.8l2.4 2h7.6v3H7.4z" opacity=".9"/><path fill-rule="evenodd" d="${ring(12.6, 26.6, 4.2, 1.2)}${ring(26, 27.2, 3.6, 1)}"/>`),
  mortar: svg("0 0 48 32", '<g transform="rotate(28 24 16)"><path d="M16.6 1.6h14.8v3.6h-1.6v4.4h1v2.4h-1l-.6 9.4c-.2 3-2.3 4.8-5.2 4.8s-5-1.8-5.2-4.8l-.6-9.4h-1V9.6h1V5.2h-1.6z"/></g><path d="M7 23.4h7.4c1 3 3.6 4.6 7 4.6s6.4-2 7.4-5.2l9.8.6 2 5.8H5z" opacity=".9"/>'),
  chainShot: svg("0 0 48 32", '<circle cx="11.4" cy="20.6" r="6.9"/><circle cx="36.6" cy="11.4" r="6.9"/><g fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="20.2" cy="17.4" rx="2.9" ry="1.7" transform="rotate(-20 20.2 17.4)"/><ellipse cx="24.2" cy="16" rx="2.9" ry="1.7" transform="rotate(-20 24.2 16)"/><ellipse cx="28.2" cy="14.5" rx="2.9" ry="1.7" transform="rotate(-20 28.2 14.5)"/></g>'),
  swivel: svg("0 0 48 32", '<g transform="rotate(-9 18 12)"><path d="M7.4 9.2h4.8V8.4h1.8v.9l13 .7 2-1.8h1.8v8.4H29l-2-1.8-13 .7v.9h-1.8v-.8H7.4z"/><path d="M8 11.2 1.6 12v1.6L8 13.8z"/></g><path d="M17.6 16.4v9.8M11 27.6h13.2" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><circle cx="36" cy="6.4" r="2"/><circle cx="40.8" cy="10.2" r="2"/><circle cx="36.6" cy="13" r="2"/><circle cx="44" cy="4.8" r="1.6"/><circle cx="44.6" cy="14" r="1.6"/>'),
  trebuchet: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 27.4 25.4 11.6 33.8 27.4" stroke-width="2.5"/><path d="M12.4 28.4h26" stroke-width="2.5"/><path d="M34.6 16.4 7.6 3.2" stroke-width="2.7"/><path d="M7.6 3.2C4.8 6.8 4 10.4 5.4 13.6" stroke-width="1.3"/></g><path d="M30.4 17h8.6v8h-8.6z"/><circle cx="6" cy="16.4" r="3.4"/>'),
  catapult: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 27h34" stroke-width="2.7"/><path d="M27.6 26V9.4" stroke-width="2.7"/><path d="M29 11.6 38 26" stroke-width="2"/><path d="M29.4 23.8 15.6 9.8" stroke-width="2.4"/></g><path d="M9.8 9.6c1.2 3.6 4.6 5 7.8 3.4l2-1.8-5.4-5z"/><circle cx="13" cy="6.4" r="2.1"/><circle cx="9.2" cy="6.2" r="1.8"/><circle cx="16.2" cy="3.6" r="1.7"/>'),
  giant: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 14.2 10 15.8 8.8 10.8" stroke-width="3.9"/><path d="M30.4 14.2l6 3.8 5.4-3.4" stroke-width="3.9"/><path d="M19.6 21 17.4 28.8M27.2 21l2.8 7.8" stroke-width="5.2"/></g><path d="M14.6 12.4c1.8-2 4.6-2.8 8.8-2.8s7 .8 8.8 2.8l-2 9.8H16.6z"/><path d="M19.2 4 20.8 2.3 23.8 2 25.4 3.8 25.2 8.8 19.4 9z"/><path d="M4.4 3.6 8.2 1.2 12.2 2.6 13.6 6.4 11 10.2 6.6 10.3 3.8 7.4z"/><path d="M28.7 10.4l.3-3.9h2.6l.5 4.6z"/><circle cx="30.3" cy="4.7" r="1.5"/>'),
  // 5.5: a bow of two arms on a stock, a bolt laid in it; and the same on a frame, with a drum of rope.
  springald: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 21.500 41 10.500" stroke-width="3"/><path d="M29 4.500c-3.500 4.500-3.500 7 .5 10.500 3 3 3 7-.5 11.500" stroke-width="2.600"/><path d="M29 4.500 15 19l14 7.500" stroke-width="1.200"/><path d="M14 20 9 29M17 19.500 22 29" stroke-width="2.400"/></g><path d="M40 8.500l6.500.300-4 5z"/>'),
  harpoon: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10 20 40 9" stroke-width="3"/><path d="M28.500 3c-3.500 4.500-3.500 7.500.500 11 3 3 3 7-.5 11.500" stroke-width="2.600"/><path d="M6 28.500h32M12 28l5-9M31 28l-5-12" stroke-width="2.600"/><path d="M12 17c-6-1-9 3-6.500 6.500" stroke-width="1.500"/></g><circle cx="12" cy="21" r="5"/><path d="M39 6.500l8 .5-5 6.500-1-3.500z"/>'),
  // Hoops from end to end, on a sledge.
  bombard: svg("0 0 48 32", '<g transform="rotate(-12 22 15)"><path d="M3.4 9.4h7.8v11.2H3.4c-1.2-3.4-1.2-7.8 0-11.2z"/><path fill-rule="evenodd" d="M12.4 6.2h27.4V5h3.4v20h-3.4v-1.2H12.4zM17 6.2v17.6h1.3V6.2zM23.6 6.2v17.6h1.3V6.2zM30.2 6.2v17.6h1.3V6.2z"/></g><path d="M5.6 24.6h31.8l3.6 4.8H3.2z" opacity=".9"/>'),
};

/** The great gun on its hill, seen from the road below. */
export const HILL_GUN = svg("0 0 48 32", `<g transform="translate(6.5 -1.5) scale(.76)">${/^<svg[^>]*>(.*)<\/svg>$/.exec(GUN_ART.bombard)![1]}</g><path d="M1 31.4c6.4-5.6 11.6-8.4 15.8-8.9h14.8c5.2.4 10.2 3.2 15.4 8.9z" opacity=".62"/>`);
/** A hill with a flag on it: whose it is, and nobody's while the flag is only an outline. */
export const HILL = svg("0 0 28 22", '<path d="M.8 21.4C5 14.4 9.4 11.8 14 11.8s9 2.6 13.2 9.6z"/><path d="M13.6 12.6V1.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path class="flies" d="M14.6 1.6h9.6l-2.6 3.3 2.6 3.3h-9.6z"/>', "hill");

/** A tower: one for each a siege is after. */
export const TOWER = svg("0 0 16 20", '<path d="M2.6 19V8.4H1.2V2H4v2.2h2.6V2h2.8v2.2H12V2h2.8v6.4h-1.4V19z"/>');

/** 5.4: a giant as he stands, with his birch on his shoulder: one for each a siege is to fell. */
export const GIANT = svg("0 0 20 20", '<path d="M3 6.4L17 6.4L18.6 8L18.6 15.4L15.7 15.4L15.7 10.2L15 10.2L15 19.4L10.9 19.4L10.9 15.2L9.1 15.2L9.1 19.4L5 19.4L5 10.2L4.3 10.2L4.3 15.4L1.4 15.4L1.4 8zM7.4 2.9a2.6 2.6 0 1 1 5.2 0a2.6 2.6 0 1 1 -5.2 0z"/><path d="M4.4 6.6 3.2.8M3.9 4.2 1.7 3M3.5 2.3 5.5.9" stroke="currentColor" stroke-width="1" fill="none" stroke-linecap="round"/>');
/** A covered wagon: one for each a siege is to stop. */
export const WAGON = svg("0 0 26 20", '<path d="M3 11.4C2.4 5.6 4.6 2.6 7.6 2.6h8.8c3 0 5.2 3 4.6 8.8z"/><path d="M1.6 12.4h22.8v2.2H1.6z"/><path fill-rule="evenodd" d="M3.6 15.8a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0zM5.7 15.8a1.1 1.1 0 1 1 2.2 0a1.1 1.1 0 1 1-2.2 0zM15.2 15.8a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0zM17.3 15.8a1.1 1.1 0 1 1 2.2 0a1.1 1.1 0 1 1-2.2 0z"/>');

/** What each kind of honour is pressed into its wax with (a square of 24). */
const DEVICE = {
  shot: "M12 4.2a3.7 3.7 0 1 1 0 7.4a3.7 3.7 0 1 1 0-7.4zM7.8 11.6a3.7 3.7 0 1 1 0 7.4a3.7 3.7 0 1 1 0-7.4zM16.2 11.6a3.7 3.7 0 1 1 0 7.4a3.7 3.7 0 1 1 0-7.4z",
  glass: "M6.2 3.6h11.6v2.6c0 3-3.7 4.2-3.7 5.8s3.7 2.8 3.7 5.8v2.6H6.2v-2.6c0-3 3.7-4.2 3.7-5.8S6.2 9.2 6.2 6.2z",
  gate: "M4.6 20v-8.6a7.4 7.4 0 0 1 14.8 0V20h-2.7v-8.6a4.7 4.7 0 0 0-9.4 0V20zM8.6 11h1.7v8H8.6zM11.2 9h1.7v10h-1.7zM13.8 11h1.7v8h-1.7zM8 13.6h8v1.5H8z",
  pikes: "M4.2 19.8 16 6.6l-1.2-1.1L20 3l-1.9 5.4-1-.9L5.6 21zM19.8 19.8 8 6.6l1.2-1.1L4 3l1.9 5.4 1-.9L18.4 21z",
  helm: "M3.4 17.4c2.2-1 3.2-2.2 3.7-5 .7-4.4 2.7-7 4.9-8.2 2.2 1.2 4.2 3.8 4.9 8.2.5 2.8 1.5 4 3.7 5-2.6 1.8-5.4 2.3-8.6 2.3s-6-.5-8.6-2.3z",
  gun: "M3 11.2 15.8 7l4.6.2.7 3.3-4.2 1.8-3.2 1.1a3.8 3.8 0 1 1-6.7 2.3l-1.8.6C3.2 16.7 1.6 12 3 11.2z",
  bell: "M12 3.4a1.7 1.7 0 0 1 1.7 1.9c2.7.8 3.8 3.2 4 6.2.2 2.7.9 4 2.1 5.2H4.2c1.2-1.2 1.9-2.5 2.1-5.2.2-3 1.3-5.4 4-6.2A1.7 1.7 0 0 1 12 3.4zM9.9 18h4.2a2.1 2.1 0 0 1-4.2 0z",
  tower: "M7.2 20.4V10.2H6V5h2.4v2h2V5h3.2v2h2V5H18v5.2h-1.2v10.2h-3v-4a1.8 1.8 0 0 0-3.6 0v4z",
  keep: "M5.4 20.4v-9.8H4.2V6h2.3v1.9h2.1V6h2.7V2.4l4.3 1.4-3.4 1.5V6h3.2v1.9h2.1V6h2.3v4.6h-1.2v9.8h-4.4v-4.2a2.2 2.2 0 0 0-4.4 0v4.2z",
  star: "M12 2.6l2.3 5.4 5.8-.7-3.5 4.7 3.5 4.7-5.8-.7L12 21.4l-2.3-5.4-5.8.7L7.4 12 3.9 7.3l5.8.7z",
  flame: "M12.6 2.6c.7 3.4-1.2 5-2.9 7-1.8 2-3.7 3.8-3.7 7 0 3.6 2.7 5.8 6 5.8s6-2.3 6-5.8c0-2.5-1.1-4-2.2-5.5-.3 1.6-1 2.6-2.1 3.1.6-4-.3-8.7-1.1-11.6z",
  bucket: "M5.2 9.4h13.6l-1.9 11H7.1zM5.8 8.2a6.2 6.2 0 0 1 12.4 0h-1.8a4.4 4.4 0 0 0-8.8 0z",
  flag: "M6.4 2.8h1.8v18.4H6.4zM9 4h10.2l-3 4 3 4H9z",
  hand: "M7.5 13V6.4a.95.95 0 0 1 1.9 0V13zM9.9 13V4.1a.95.95 0 0 1 1.9 0V13zM12.3 13V4.4a.95.95 0 0 1 1.9 0V13zM14.7 13V6.7a.95.95 0 0 1 1.9 0V13zM7.5 12h9.1v5.4c0 2.1-1.5 3.6-3.6 3.6h-1.9c-1.2 0-2.3-.5-3-1.5L3.9 14.1a1.15 1.15 0 0 1 1.7-1.5l1.9 1.8z",
  head: "M7.2 7.6 8.9 4 12.2 2.8 15.6 3.9 17.1 7.5 16.8 12 14.9 14.8 12 16.2 9 14.8 7.5 11.8zM9.1 8.7a1 1 0 1 0 2 0a1 1 0 1 0-2 0zM13.1 8.7a1 1 0 1 0 2 0a1 1 0 1 0-2 0zM4.4 21.8c.7-2.3 2.3-3.5 4.6-3.5h6c2.3 0 3.9 1.2 4.6 3.5z",
  stands: "M5.1 8.4L16.3 8.4L17.6 9.7L17.6 15.7L15.2 15.7L15.2 11.6L14.6 11.6L14.6 21.6L11.5 21.6L11.5 16.9L9.9 16.9L9.9 21.6L6.8 21.6L6.8 11.6L6.2 11.6L6.2 15.7L3.8 15.7L3.8 9.7zM8.1 5a2.6 2.6 0 1 1 5.2 0a2.6 2.6 0 1 1 -5.2 0zM19 21.6V7.4l1-3.8 1 3.8v14.2z",
  felled: "M16.4 9.6L16.4 20.8L14.8 22.1L7.4 22.1L7.4 19.8L12.6 19.8L12.6 19.2L3.4 19.2L3.4 15.9L7.6 15.9L7.6 14.5L3.4 14.5L3.4 11.2L12.6 11.2L12.6 10.6L7.4 10.6L7.4 8.3L14.8 8.3zM17.3 15.2a2.7 2.7 0 1 1 5.4 0a2.7 2.7 0 1 1 -5.4 0z",
  wheel: "M12 2.6a9.4 9.4 0 1 1 0 18.8a9.4 9.4 0 1 1 0-18.8zM12 4.7a7.3 7.3 0 1 0 0 14.6a7.3 7.3 0 1 0 0-14.6zM11 4.4h2v5.8h-2zM11 13.8h2v5.8h-2zM4.4 11h5.8v2H4.4zM13.8 11h5.8v2h-5.8zM12 9.2a2.8 2.8 0 1 1 0 5.6a2.8 2.8 0 1 1 0-5.6z",
  // (A rope lying in a bend, the lay of its strands cut out of it; and a boot with a bolt through it: bare where the two cross.)
  rope: "M1 9.5L1.7 8.3L2.6 7L3.8 5.7L5.8 4.5L8.7 4.6L10.5 5.8L11.6 7.1L12.5 8.4L13.3 9.7L14 10.9L14.6 12L15.3 13.2L16 14.2L16.6 14.9L17 15.3L16.8 15.3L17.2 15L17.8 14.3L18.5 13.3L19.2 12.2L23 14.5L22.3 15.8L21.4 17L20.2 18.4L18.2 19.6L15.3 19.4L13.5 18.1L12.4 16.8L11.5 15.6L10.7 14.3L10 13.1L9.4 11.9L8.7 10.8L8 9.8L7.4 9.1L7 8.7L7.2 8.7L6.8 9L6.2 9.7L5.5 10.7L4.8 11.8zM5.2 10.3L5.6 9.8L3.8 6.3L3.2 7zM6.5 8.7L6.8 8.4L7.4 4.7L5.9 4.9zM7.1 8.3L7.2 8.4L10.6 6.6L10 5.9zM8.1 9.2L8.4 9.7L12.3 8.9L11.8 8.2zM9.3 11L9.7 11.6L13.6 11.1L13.2 10.4zM10.6 13.1L10.9 13.8L14.8 13.2L14.4 12.6zM11.9 15.3L12.3 16L16.1 15L15.7 14.5zM13.6 17.6L14.3 18.3L16.9 15.7L16.9 15.7zM17.1 19.3L18.5 19L17.7 15.2L17.3 15.5zM20.5 17.4L21 16.8L18.9 13.5L18.6 14z",
  nail: "M6.4 2.6h6.3v9.8l6.4 2.9c1.7.8 2.5 2.1 2.5 4.3v1.3H6.4zM20.2 1.6L17.9 5.6L18.4 7.7L9.8 22.4L11 23.2L19.7 8.5L21.9 7.9L24.2 3.9L21.3 4.3z",
} as const;
const HONOUR_DEVICE: Record<SiegeHonour["kind"], keyof typeof DEVICE> = {
  shots: "shot",
  time: "glass",
  losses: "helm",
  kills: "pikes",
  gate: "gate",
  gunsKept: "gun",
  organ: "bell",
  gateOpen: "gate",
  towers: "tower",
  tricks: "star",
  without: "gun",
  keepWhole: "keep",
  volleys: "shot",
  built: "tower",
  court: "flag",
  ball: "shot",
  unburnt: "flame",
  silenced: "gun",
  bucket: "bucket",
  wagons: "wheel",
  hill: "flag",
  untouched: "hand",
  headless: "head",
  felled: "felled",
  spared: "stands",
  ropes: "rope",
  nailed: "nail",
};

const n = (v: number) => String(Math.round(v * 10) / 10);
/** Wax as it comes from the stick: round, but only just, and run out a little where it was poured. */
const POURED = [0, 1, 2].map((k) => {
  const p = Array.from({ length: 30 }, (_, j) => {
    const a = (j / 30) * Math.PI * 2, run = Math.exp(-(Math.atan2(Math.sin(a - 0.7 - k * 2), Math.cos(a - 0.7 - k * 2)) ** 2) * 9) * 3.6;
    const r = 26 + 1.3 * Math.sin(a * 3 + k * 1.7) + 0.9 * Math.sin(a * 5 + k * 2.9) + 0.5 * Math.sin(a * 8 + k) + run;
    return [32 + Math.cos(a) * r, 32 + Math.sin(a) * r];
  });
  const mid = (j: number) => [(p[j % 30][0] + p[(j + 1) % 30][0]) / 2, (p[j % 30][1] + p[(j + 1) % 30][1]) / 2];
  return `M${mid(29).map(n).join(" ")}${p.map((q, j) => `Q${q.map(n).join(" ")} ${mid(j).map(n).join(" ")}`).join("")}z`;
});

const wax = (k: number, inside: string) =>
  svg(
    "0 0 64 64",
    `<path d="${POURED[k]}" transform="translate(1.6 2.4)" fill="#2a0a08" opacity=".22"/><path d="${POURED[k]}" fill="#a3202a"/>` +
      `<path d="M9.5 27.5C11.5 17.5 19 10.5 29.5 8.8" stroke="#e58a86" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7"/><path d="M54.8 36.5C53 46.5 45.5 53.5 35 55" stroke="#64101a" stroke-width="2.8" fill="none" stroke-linecap="round" opacity=".6"/>` +
      `<g transform="rotate(${[-9, 5, 13][k]} 32 32)"><circle cx="32" cy="32" r="19.4" fill="#8c1822"/><path d="M13.7 37.5A19.4 19.4 0 0 1 43.5 16.4" stroke="#5a0d15" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/><path d="M50.3 26.5A19.4 19.4 0 0 1 20.5 47.6" stroke="#d9686a" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>${inside}</g>`,
    "seal on",
  );
/** Wax with nothing pressed in it yet: a phone's trigger. */
export const WAX = wax(1, "");

/**
 * The seal for an honour, the k-th of a siege's three: earned, red wax with what it was earned for pressed in; else the
 * ring where it would go, and the same device in faint print.
 */
export function sealArt(on: boolean, kind: SiegeHonour["kind"], k: number): string {
  const d = DEVICE[HONOUR_DEVICE[kind]];
  if (!on) return svg("0 0 64 64", `<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="3.2 3.6"/><path transform="translate(17.6 17.6) scale(1.2)" d="${d}" opacity=".4"/>`, "seal");
  const press = (dx: number, dy: number, fill: string, o = 1) => `<path transform="translate(${15.8 + dx} ${15.8 + dy}) scale(1.35)" d="${d}" fill="${fill}"${o < 1 ? ` opacity="${o}"` : ""}/>`;
  return wax(k % 3, press(1.1, 1.1, "#5a0d15", 0.8) + press(-0.8, -0.8, "#e58a86", 0.75) + press(0, 0, "#b52f38"));
}

/** Our camp before a castle: two tents, and the red over the nearer. */
export const CAMP = svg("0 0 44 28", '<g fill="var(--paper, #f2e8d0)" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"><path d="M24.5 24.5 32 10.5l8.5 14z"/><path d="M32 10.5 35 24.5M36 17.5l1.7 7" fill="none" stroke-width=".9"/><path d="M3 25.5 14.5 8l11 17.5z"/><path d="M14.5 8 18.5 25.5M18.3 14.5l3.2 11M20.2 18.5l3.3 7" fill="none" stroke-width=".9"/><path d="M14.5 8V1.5" fill="none"/><path d="M14.5 1.8c3-1.3 4.7.7 8.3-.4l-2.2 2.3 2.3 2.2c-3.6 1-5.4-1-8.4.2z" fill="#b3202a" stroke-width="1"/><path d="M1 26.8h9M14 27h12M30 26.4h12" fill="none" stroke-width="1"/></g><path d="M12.2 25.5 14.5 14l2.2 11.5z"/>', "camp");

export const COIN = svg("0 0 24 24", '<circle cx="12" cy="12" r="9.2"/><circle cx="12" cy="12" r="6.4" fill="none" stroke="#5c4310" stroke-width="1.1" opacity=".7"/><path d="M9 15.2V10h1.2v1h1.1v-1h1.4v1h1.1v-1H15v5.2z" fill="#5c4310" opacity=".8"/>', "coin");
/** 3.7: a flame: a gun loaded with hot shot or a fire shell, and what a siege of burning is counted in. */
export const FLAME = svg("0 0 20 24", '<path d="M10.6 1.2c.7 3.5-1.2 5.2-3 7.2C5.7 10.5 3.6 12.6 3.6 16c0 4 2.9 6.8 6.5 6.8s6.4-2.8 6.4-6.6c0-2.6-1.2-4.3-2.3-5.9-.3 1.7-1 2.7-2.2 3.3.6-4.3-.5-9.3-1.4-12.4z"/><path d="M10 21.2c-1.9 0-3.2-1.4-3.2-3.2 0-1.9 1.5-2.9 2.6-4.5 1.7 1.3 3.8 2.7 3.8 4.7 0 1.7-1.4 3-3.2 3z" fill="#fff2c4" opacity=".85"/>', "flame");
/** A puff of smoke. */
export const PUFF = svg("0 0 26 20", '<path d="M6.6 18.2a5 5 0 0 1-.7-9.9A6.2 6.2 0 0 1 12 2.2a6.3 6.3 0 0 1 6 4.4 5.9 5.9 0 0 1 2.3 11.3c-.5.2-1.1.3-1.7.3z"/>', "puff");
export const BANNER = svg("0 0 20 24", '<path d="M3 1.6v21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.4 2.6h13l-3.6 4.7 3.6 4.7h-13z"/>', "banner");
