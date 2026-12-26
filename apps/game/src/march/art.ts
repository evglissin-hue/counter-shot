// The small drawings of the page: guns, wax seals, a camp on the map. Drawn here
// for this game, most of them in one colour (currentColor), so they sit in the
// text like printer's ornaments.

import type { SiegeHonour, WeaponKind } from "@keepfall/content";

const svg = (box: string, body: string, cls = "") => `<svg class="art ${cls}" viewBox="${box}" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const GUN_ART: Record<WeaponKind, string> = {
  longGun: svg("0 0 48 32", '<path d="M3.6 16.2 8 14.4l24.6-5 9.8-1.4.9 4.2-9.6 2.6L9 21.4c-3.4.6-6.4-2.4-5.4-5.2z"/><path d="M9 22.4h19.6l3 4.2H6.6z" opacity=".85"/><circle cx="13.4" cy="26" r="3.6"/><circle cx="25.6" cy="26" r="3.6"/>'),
  mortar: svg("0 0 48 32", '<path d="M15.4 23.4 20 7.4c.3-1 1.3-1.6 2.3-1.3l9.8 2.8c1 .3 1.6 1.3 1.3 2.3l-4.7 14.4z"/><path d="M19 7.2 33.8 11.4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M8.6 24.2h27.6l2.4 4.4H6.2z" opacity=".85"/>'),
  chainShot: svg("0 0 48 32", '<circle cx="11.4" cy="20.6" r="6.6"/><circle cx="36.6" cy="11.4" r="6.6"/><g fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="20.2" cy="17.4" rx="2.9" ry="1.7" transform="rotate(-20 20.2 17.4)"/><ellipse cx="24.2" cy="16" rx="2.9" ry="1.7" transform="rotate(-20 24.2 16)"/><ellipse cx="28.2" cy="14.5" rx="2.9" ry="1.7" transform="rotate(-20 28.2 14.5)"/></g>'),
  swivel: svg("0 0 48 32", '<path d="M5 13.6 8 12l20.4-3.2 1.5 4.6L10 18.2c-2.6.4-5-2-5-4.6z"/><path d="M17.6 16.6v9.6M11.6 27.4h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="35" cy="7.4" r="1.9"/><circle cx="39.6" cy="11" r="1.9"/><circle cx="35.4" cy="13.4" r="1.9"/><circle cx="42.6" cy="6" r="1.5"/><circle cx="43.4" cy="14.6" r="1.5"/>'),
  trebuchet: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 27.4 25.4 11.6 33.8 27.4" stroke-width="2.4"/><path d="M12.4 28.4h26" stroke-width="2.2"/><path d="M34.6 16.4 7.6 3.2" stroke-width="2.4"/><path d="M7.6 3.200C4.800 6.800 4 10.400 5.400 13.600" stroke-width="1.200"/></g><path d="M30.600 17.400h8v7.200h-8z"/><circle cx="6" cy="16.200" r="3.200"/>'),
  catapult: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 27h34" stroke-width="2.600"/><path d="M27.600 26V9.400" stroke-width="2.600"/><path d="M29 11.600 38 26" stroke-width="1.900"/><path d="M29.400 23.800 15.600 9.800" stroke-width="2.200"/></g><path d="M9.800 9.600c1.200 3.600 4.600 5 7.800 3.400l2-1.800-5.400-5z"/><circle cx="13" cy="6.400" r="2"/><circle cx="9.200" cy="6.200" r="1.700"/><circle cx="16.200" cy="3.600" r="1.600"/>'),
};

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

/**
 * The seal for an honour, the k-th of a siege's three: earned, red wax with what it was earned for pressed in; else the
 * ring where it would go, and the same device in faint print.
 */
export function sealArt(on: boolean, kind: SiegeHonour["kind"], k: number): string {
  const d = DEVICE[HONOUR_DEVICE[kind]], turn = [-9, 5, 13][k % 3];
  if (!on) return svg("0 0 64 64", `<circle cx="32" cy="32" r="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-dasharray="3.2 3.6"/><path transform="translate(17.6 17.6) scale(1.2)" d="${d}" opacity=".4"/>`, "seal");
  const press = (dx: number, dy: number, fill: string, o = 1) => `<path transform="translate(${15.8 + dx} ${15.8 + dy}) scale(1.35)" d="${d}" fill="${fill}"${o < 1 ? ` opacity="${o}"` : ""}/>`;
  return svg(
    "0 0 64 64",
    `<path d="${POURED[k % 3]}" transform="translate(1.6 2.4)" fill="#2a0a08" opacity=".22"/><path d="${POURED[k % 3]}" fill="#a3202a"/>` +
      `<path d="M9.5 27.5C11.5 17.5 19 10.5 29.5 8.8" stroke="#e58a86" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7"/><path d="M54.8 36.5C53 46.5 45.5 53.5 35 55" stroke="#64101a" stroke-width="2.8" fill="none" stroke-linecap="round" opacity=".6"/>` +
      `<g transform="rotate(${turn} 32 32)"><circle cx="32" cy="32" r="19.4" fill="#8c1822"/><path d="M13.7 37.5A19.4 19.4 0 0 1 43.5 16.4" stroke="#5a0d15" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/><path d="M50.3 26.5A19.4 19.4 0 0 1 20.5 47.6" stroke="#d9686a" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>${press(1.1, 1.1, "#5a0d15", 0.8)}${press(-0.8, -0.8, "#e58a86", 0.75)}${press(0, 0, "#b52f38")}</g>`,
    "seal on",
  );
}

/** Our camp before a castle: two tents, and the red over the nearer. */
export const CAMP = svg("0 0 44 28", '<g fill="var(--paper, #f2e8d0)" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round"><path d="M24.5 24.5 32 10.5l8.5 14z"/><path d="M32 10.5 35 24.5M36 17.5l1.7 7" fill="none" stroke-width=".9"/><path d="M3 25.5 14.5 8l11 17.5z"/><path d="M14.5 8 18.5 25.5M18.3 14.5l3.2 11M20.2 18.5l3.3 7" fill="none" stroke-width=".9"/><path d="M14.5 8V1.5" fill="none"/><path d="M14.5 1.8c3-1.3 4.7.7 8.3-.4l-2.2 2.3 2.3 2.2c-3.6 1-5.4-1-8.4.2z" fill="#b3202a" stroke-width="1"/><path d="M1 26.8h9M14 27h12M30 26.4h12" fill="none" stroke-width="1"/></g><path d="M12.2 25.5 14.5 14l2.2 11.5z"/>', "camp");

export const COIN = svg("0 0 24 24", '<circle cx="12" cy="12" r="9.200"/><circle cx="12" cy="12" r="6.400" fill="none" stroke="#5c4310" stroke-width="1.100" opacity=".7"/><path d="M9 15.200V10h1.200v1h1.100v-1h1.400v1h1.100v-1H15v5.200z" fill="#5c4310" opacity=".8"/>', "coin");
/** 3.7: a flame: a gun loaded with hot shot or a fire shell, and what a siege of burning is counted in. */
export const FLAME = svg("0 0 20 24", '<path d="M10.600 1.200c.7 3.500-1.200 5.200-3 7.200C5.700 10.500 3.600 12.600 3.600 16c0 4 2.900 6.800 6.500 6.800s6.400-2.800 6.400-6.600c0-2.600-1.200-4.300-2.300-5.900-.3 1.700-1 2.700-2.200 3.300.6-4.300-.5-9.300-1.400-12.400z"/><path d="M10 21.200c-1.900 0-3.200-1.400-3.200-3.200 0-1.900 1.500-2.900 2.600-4.500 1.700 1.300 3.800 2.700 3.800 4.700 0 1.700-1.400 3-3.200 3z" fill="#fff2c4" opacity=".85"/>', "flame");
/** A puff of smoke. */
export const PUFF = svg("0 0 26 20", '<path d="M6.600 18.200a5 5 0 0 1-.7-9.900A6.200 6.200 0 0 1 12 2.200a6.300 6.300 0 0 1 6 4.400 5.900 5.900 0 0 1 2.300 11.300c-.5.200-1.100.3-1.700.3z"/>', "puff");
export const BANNER = svg("0 0 20 24", '<path d="M3 1.600v21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.400 2.600h13l-3.600 4.700 3.600 4.700h-13z"/>', "banner");
