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
};

/** A castle on the road, its flag in its lord's colour. */
export function castleArt(cloth: string, fallen: boolean): string {
  return fallen
    ? svg("0 0 64 56", `<path d="M6 50V34l3-2 2 3 3-1v-7l4 2v5l5 1 2-6 5-4 3 3-1 6 6 2v-8l4-1 1 4 4 1v12l5-2v9z"/><path d="M2 51.6h60" stroke="currentColor" stroke-width="1.6"/>`, "castle down")
    : svg("0 0 64 56", `<path d="M6 50V25h2.6v-3h3v3h2.8v-3h3v3H20v8h4V14h3v-3.4h3.4V14h3.2v-3.4H37V14h3v19h4v-8h2.6v-3h3v3h2.8v-3h3v3H58v25H37v-7a5 5 0 0 0-10 0v7z"/><path d="M2 51.6h60" stroke="currentColor" stroke-width="1.6"/><path d="M32 10V1.6" stroke="currentColor" stroke-width="1.4"/><path d="M32.6 1.6 45 4.4l-4.4 1.8L44 9 32.6 7.4z" fill="${cloth}"/>`, "castle");
}

/** A wax seal: earned (red wax with a mark pressed in) or a ring where one could be. */
export function sealArt(on: boolean): string {
  return on
    ? svg("0 0 40 40", '<path d="M20 2.6c3 0 4 2.4 6.6 3 2.7.6 5 .1 6.6 2.4 1.5 2.2.3 4.5 1.4 6.9 1.1 2.4 3.2 3.4 3 6.2-.2 2.7-2.6 3.6-3.6 6.1-1 2.5-.2 5-2.3 6.7-2.2 1.8-4.6.7-7.1 1.6-2.5.9-3.7 3-6.5 2.6-2.7-.4-3.5-2.8-5.9-4-2.4-1.200-4.900-.5-6.500-2.700-1.600-2.200-.300-4.500-1.100-7-.800-2.600-2.900-3.800-2.500-6.500.4-2.700 2.900-3.400 4.100-5.700 1.200-2.400.8-4.900 3.100-6.300 2.300-1.500 4.500-.3 6.900-.9C16.700 4.300 17.500 2.600 20 2.600z" fill="#a3202a"/><circle cx="20" cy="20" r="10.4" fill="none" stroke="#6f1219" stroke-width="1.4"/><path d="M14.400 26v-9.600h1.900v1.600h1.800v-1.600h3.800v1.600h1.800v-1.600h1.900V26z" fill="#6f1219"/><path d="M12.200 11.600c2-2 4.400-3 7-3.100" stroke="#e58a86" stroke-width="1.300" fill="none" stroke-linecap="round" opacity=".7"/>', "seal on")
    : svg("0 0 40 40", '<circle cx="20" cy="20" r="14.500" fill="none" stroke="currentColor" stroke-width="1.300" stroke-dasharray="2.400 2.600"/>', "seal");
}

export const COIN = svg("0 0 24 24", '<circle cx="12" cy="12" r="9.200"/><circle cx="12" cy="12" r="6.400" fill="none" stroke="#5c4310" stroke-width="1.100" opacity=".7"/><path d="M9 15.200V10h1.200v1h1.100v-1h1.400v1h1.100v-1H15v5.200z" fill="#5c4310" opacity=".8"/>', "coin");
export const BANNER = svg("0 0 20 24", '<path d="M3 1.600v21" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M4.400 2.600h13l-3.600 4.700 3.600 4.700h-13z"/>', "banner");
