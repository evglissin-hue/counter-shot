// The small drawings of the page: guns, a castle on the map, a wax seal. Drawn
// here for this game, one colour each (currentColor), so they sit in the text
// like printer's ornaments.

import type { WeaponKind } from "@keepfall/content";

const svg = (box: string, body: string, cls = "") => `<svg class="art ${cls}" viewBox="${box}" aria-hidden="true" fill="currentColor">${body}</svg>`;

export const GUN_ART: Record<WeaponKind, string> = {
  longGun: svg("0 0 48 32", '<path d="M3.6 16.2 8 14.4l24.6-5 9.8-1.4.9 4.2-9.6 2.6L9 21.4c-3.4.6-6.4-2.4-5.4-5.2z"/><path d="M9 22.4h19.6l3 4.2H6.6z" opacity=".85"/><circle cx="13.4" cy="26" r="3.6"/><circle cx="25.6" cy="26" r="3.6"/>'),
  mortar: svg("0 0 48 32", '<path d="M15.4 23.4 20 7.4c.3-1 1.3-1.6 2.3-1.3l9.8 2.8c1 .3 1.6 1.3 1.3 2.3l-4.7 14.4z"/><path d="M19 7.2 33.8 11.4" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M8.6 24.2h27.6l2.4 4.4H6.2z" opacity=".85"/>'),
  chainShot: svg("0 0 48 32", '<circle cx="11.4" cy="20.6" r="6.6"/><circle cx="36.6" cy="11.4" r="6.6"/><g fill="none" stroke="currentColor" stroke-width="1.9"><ellipse cx="20.2" cy="17.4" rx="2.9" ry="1.7" transform="rotate(-20 20.2 17.4)"/><ellipse cx="24.2" cy="16" rx="2.9" ry="1.7" transform="rotate(-20 24.2 16)"/><ellipse cx="28.2" cy="14.5" rx="2.9" ry="1.7" transform="rotate(-20 28.2 14.5)"/></g>'),
  swivel: svg("0 0 48 32", '<path d="M5 13.6 8 12l20.4-3.2 1.5 4.6L10 18.2c-2.6.4-5-2-5-4.6z"/><path d="M17.6 16.6v9.6M11.6 27.4h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="35" cy="7.4" r="1.9"/><circle cx="39.6" cy="11" r="1.9"/><circle cx="35.4" cy="13.4" r="1.9"/><circle cx="42.6" cy="6" r="1.5"/><circle cx="43.4" cy="14.6" r="1.5"/>'),
  trebuchet: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M17 27.4 25.4 11.6 33.8 27.4" stroke-width="2.4"/><path d="M12.4 28.4h26" stroke-width="2.2"/><path d="M34.6 16.4 7.6 3.2" stroke-width="2.4"/><path d="M7.6 3.200C4.800 6.800 4 10.400 5.400 13.600" stroke-width="1.200"/></g><path d="M30.600 17.400h8v7.200h-8z"/><circle cx="6" cy="16.200" r="3.200"/>'),
  catapult: svg("0 0 48 32", '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 27h34" stroke-width="2.600"/><path d="M27.600 26V9.400" stroke-width="2.600"/><path d="M29 11.600 38 26" stroke-width="1.900"/><path d="M29.400 23.800 15.600 9.800" stroke-width="2.200"/></g><path d="M9.800 9.600c1.200 3.600 4.600 5 7.800 3.400l2-1.800-5.400-5z"/><circle cx="13" cy="6.400" r="2"/><circle cx="9.200" cy="6.200" r="1.700"/><circle cx="16.200" cy="3.600" r="1.600"/>'),
};

/** A castle on the road, its flag in its lord's colour. */
export function castleArt(cloth: string, fallen: boolean): string {
  return fallen
    ? svg("0 0 64 56", `<path d="M6 50V34l3-2 2 3 3-1v-7l4 2v5l5 1 2-6 5-4 3 3-1 6 6 2v-8l4-1 1 4 4 1v12l5-2v9z"/><path d="M2 51.6h60" stroke="currentColor" stroke-width="1.6"/>`, "castle down")
    : svg("0 0 64 56", `<path d="M6 50V25h2.6v-3h3v3h2.8v-3h3v3H20v8h4V14h3v-3.4h3.4V14h3.2v-3.4H37V14h3v19h4v-8h2.6v-3h3v3h2.8v-3h3v3H58v25H37v-7a5 5 0 0 0-10 0v7z"/><path d="M2 51.6h60" stroke="currentColor" stroke-width="1.6"/><path d="M32 10V1.6" stroke="currentColor" stroke-width="1.4"/><path d="M32.6 1.6 45 4.4l-4.4 1.8L44 9 32.6 7.4z" fill="${cloth}"/>`, "castle");
}

/** A wax seal: earned (red wax with a keep pressed in) or a ring where one could be. */
export function sealArt(on: boolean): string {
  return on
    ? svg("0 0 40 40", '<path d="M37.4 22.5Q36.8 24.9 34.9 26.7Q33.1 28.4 31.6 30.1Q30.1 31.7 28.4 33.1Q26.7 34.6 24.6 36.0Q22.5 37.4 20.0 37.4Q17.5 37.4 15.4 35.9Q13.4 34.5 11.3 33.5Q9.1 32.6 7.3 31.0Q5.4 29.4 4.9 27.0Q4.3 24.6 4.3 22.3Q4.2 20.0 4.6 17.8Q5.0 15.6 5.3 13.2Q5.6 10.7 6.8 8.4Q7.9 6.0 10.5 5.4Q13.1 4.8 15.4 4.7Q17.8 4.6 20.1 4.3Q22.3 3.9 24.6 4.4Q26.9 4.9 29.0 6.1Q31.1 7.2 32.3 9.2Q33.6 11.3 34.6 13.3Q35.5 15.4 36.8 17.7Q38.0 20.0 37.4 22.5z" fill="#a3202a"/><path d="M8.600 13.200c2.600-4 6.800-6 11.600-5.700" stroke="#d9767a" stroke-width="1.700" fill="none" stroke-linecap="round" opacity=".75"/><circle cx="20" cy="20.400" r="10.600" fill="#8e1a24" stroke="#6f1219" stroke-width="1.100"/><path d="M13.600 26.400v-9.800h2.300v2h2.200v-5.200h1.300v1.500h1.200v-1.500h1.300v5.200h2.200v-2h2.300v9.800h-4.700v-3a1.700 1.700 0 0 0-3.400 0v3z" fill="#d9767a" opacity=".92"/>', "seal on")
    : svg("0 0 40 40", '<circle cx="20" cy="20" r="14.500" fill="none" stroke="currentColor" stroke-width="1.300" stroke-dasharray="2.400 2.600"/>', "seal");
}

export const COIN = svg("0 0 24 24", '<circle cx="12" cy="12" r="9.200"/><circle cx="12" cy="12" r="6.400" fill="none" stroke="#5c4310" stroke-width="1.100" opacity=".7"/><path d="M9 15.200V10h1.200v1h1.100v-1h1.400v1h1.100v-1H15v5.200z" fill="#5c4310" opacity=".8"/>', "coin");
/** 3.7: a flame: a gun loaded with hot shot or a fire shell, and what a siege of burning is counted in. */
export const FLAME = svg("0 0 20 24", '<path d="M10.600 1.200c.7 3.500-1.200 5.200-3 7.200C5.700 10.500 3.600 12.600 3.600 16c0 4 2.900 6.800 6.500 6.800s6.400-2.800 6.400-6.600c0-2.600-1.200-4.300-2.300-5.900-.3 1.700-1 2.700-2.200 3.300.6-4.300-.5-9.300-1.400-12.400z"/><path d="M10 21.200c-1.900 0-3.200-1.400-3.200-3.200 0-1.900 1.500-2.900 2.600-4.500 1.700 1.300 3.800 2.700 3.800 4.700 0 1.700-1.400 3-3.200 3z" fill="#fff2c4" opacity=".85"/>', "flame");
/** A puff of smoke. */
export const PUFF = svg("0 0 26 20", '<path d="M6.600 18.200a5 5 0 0 1-.7-9.900A6.200 6.200 0 0 1 12 2.200a6.300 6.300 0 0 1 6 4.400 5.900 5.900 0 0 1 2.300 11.300c-.5.200-1.100.3-1.700.3z"/>', "puff");
export const BANNER = svg("0 0 20 24", '<path d="M3 1.600v21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.400 2.600h13l-3.600 4.700 3.600 4.700h-13z"/>', "banner");
