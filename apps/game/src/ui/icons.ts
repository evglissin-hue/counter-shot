// One hand for every small sign on the page (the quality pass): line icons on a 20 by 20 grid, drawn with the
// current text colour, in the manner of the minimap's signs (crossed pikes for a barracks, a wheel for a mill,
// a flame for the Foundry, a keg for powder). Markup only: no state, nothing read from the match.

const wrap = (body: string, cls = ""): string =>
  `<svg class="ico${cls ? ` ${cls}` : ""}" viewBox="0 0 20 20" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const BODIES = {
  /** Gold: a coin with a struck edge. */
  coin: '<circle cx="10" cy="10" r="6.5"/><path d="M10 6.8v6.4M8 8.4c.4-.9 3.6-1 3.8.3.3 1.6-3.8.8-3.6 2.6.2 1.3 3.3 1.2 3.8.2"/>',
  /** Powder: a keg on its side, two hoops. */
  keg: '<path d="M5 4.5h10c1.4 3.6 1.4 7.4 0 11H5c-1.4-3.6-1.4-7.4 0-11z"/><path d="M4.3 8h11.4M4.3 12h11.4"/>',
  /** Barracks: crossed pikes. */
  pikes: '<path d="M4 16L15 4M16 16L5 4"/><path d="M13.5 3.5l2.5-.5-.5 2.5M6.5 3.5L4 3l.5 2.5"/>',
  /** Powder mill: a wheel with spokes. */
  wheel: '<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="1.4"/><path d="M10 3.5v5M10 11.5v5M3.5 10h5M11.5 10h5"/>',
  /** Foundry: a flame. */
  flame: '<path d="M10 2.5c.6 3 4.5 4.7 4.5 8.7a4.5 4.5 0 0 1-9 0c0-1.7.9-2.8 1.8-3.7.3 1.3.9 2 1.7 2.3C8.6 7.3 9 4.6 10 2.5z"/>',
  /** Magazine: a low vaulted store. */
  magazine: '<path d="M3.5 16V9.5a6.5 6.5 0 0 1 13 0V16z"/><path d="M8 16v-4.5h4V16M3.5 16h13"/>',
  /** Spotter's tower: a tall tower with a flag. */
  tower: '<path d="M7 17V7h6v10M5.5 17h9M7 7V5h1.5v1h3V5H13v2"/><path d="M10 5V2l3 1-3 1"/>',
  /** A gun on its carriage, seen from the side. */
  gun: '<path d="M3 9.5l11-2.5 1 3-11 2.5z"/><circle cx="7" cy="14.5" r="2.2"/><path d="M15 8.5l2-.5"/>',
  /** Mortar: a short barrel pointing up. */
  trebuchet: '<path d="M6.500 16.500l3.700-8.500 3.700 8.500M4 16.500h12"/><path d="M14.500 10L3.500 4.500M3.500 4.500c-1 1.700-1 3.200 0 4.800"/><path d="M12.800 10.300h3.600v3.400h-3.600z" fill="currentColor" stroke="none"/><circle cx="3.900" cy="10.600" r="1.300" fill="currentColor" stroke="none"/>',
  springald: '<path d="M3 13.500 16 8M11 3.500c-1.800 2.300-1.500 3.800.3 5.300 1.600 1.500 1.700 3.700.2 6.200M11 3.500 6.500 12l5 3M6 12.700 4 17M7.500 12.200 9.500 17"/><path d="M15.500 6.700l3.300.2-2 2.600z" fill="currentColor" stroke="none"/>',
  harpoon: '<path d="M5 12 16 7.500M11.500 2.500c-1.800 2.300-1.500 3.800.3 5.300 1.600 1.500 1.700 3.700.2 6.200M2.500 17h13M4.500 17l2-4.500M12.500 17l-2-7"/><circle cx="5" cy="12.500" r="2.300" fill="currentColor" stroke="none"/><path d="M15.500 6.200l3.400.2-2.200 2.800z" fill="currentColor" stroke="none"/>',
  catapult: '<path d="M3 16.500h14M11.500 16V6.500M12 8l4 8M12.300 14.500L6.500 7.500"/><path d="M4 7.200c.6 1.800 2.200 2.400 3.700 1.300l.7-.8-2.500-2.300z" fill="currentColor" stroke="none"/><circle cx="5.600" cy="4.300" r="1" fill="currentColor" stroke="none"/>',
  mortar: '<path d="M7 13l1.5-7h3L13 13z"/><path d="M4.5 16h11M6 13h8"/><circle cx="10" cy="3.5" r="1" fill="currentColor" stroke="none"/>',
  /** Chain shot: two balls on a chain. */
  chain: '<circle cx="5.5" cy="13.5" r="2.5"/><circle cx="14.5" cy="6.5" r="2.5"/><path d="M7.5 12l1.2-1M10 10l1-.8M11.6 8.6l1.1-.8"/>',
  /** Swivel gun: a light barrel on a fork. */
  swivel: '<path d="M4 8l10-2 .6 2.4L4.6 10.4z"/><path d="M9 9.5V13M7 13h4M9 13v4"/>',
  /** Masons: a trowel. */
  trowel: '<path d="M3.5 13.5l6-6 5 5-9 2.5z"/><path d="M12 5l3 3M13.5 6.5L17 3"/>',
  /** The keep: a tower with battlements. */
  keep: '<path d="M5 17V6h2V4h2v2h2V4h2v2h2v11z"/><path d="M8.5 17v-4h3v4"/>',
  /** A buttress against a wall. */
  buttress: '<path d="M11 3v14M11 6l5 11H11M5 17h12"/>',
  /** An upgrade: a chevron stack. */
  upgrade: '<path d="M5 11l5-5 5 5M5 15.5l5-5 5 5"/>',
  /** A wave of men: three heads. */
  men: '<circle cx="6" cy="7" r="2"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="5.5" r="2"/><path d="M3 15c0-2.5 1.4-4 3-4M17 15c0-2.5-1.4-4-3-4M6.5 16c0-3 1.5-4.8 3.5-4.8s3.5 1.8 3.5 4.8"/>',
  /** One man. */
  man: '<circle cx="10" cy="6" r="2.6"/><path d="M5 17c0-3.5 2.2-5.5 5-5.5s5 2 5 5.5"/>',
  /** The bell. */
  bell: '<path d="M5 14c1.2-1 1.5-2.5 1.5-5a3.5 3.5 0 0 1 7 0c0 2.5.3 4 1.5 5z"/><path d="M9 16.5h2M10 3.5v2"/>',
  /** The crane: a jib with a hook. */
  crane: '<path d="M6 17V4l9 3M6 7l5-2M15 7v5"/><path d="M15 12c1 0 1.4 1.8 0 2"/><path d="M4 17h5"/>',
  /** The signal mast: a mast with two flags. */
  mast: '<path d="M8 17V3M8 4h6l-1.5 2L14 8H8M8 10h4.5l-1 1.5 1 1.5H8M5.5 17h5"/>',
  /** A gate: an arch with a portcullis. */
  gate: '<path d="M4 17V9a6 6 0 0 1 12 0v8"/><path d="M7.5 17V9.5M10 17V8.5M12.5 17V9.5M4 13h12"/>',
  /** A wall: three courses of stone. */
  wall: '<path d="M3 5h14v10H3zM3 8.3h14M3 11.7h14M8 5v3.3M13 5v3.3M6 8.3v3.4M11 8.3v3.4M15 8.3v3.4M8 11.7V15M13 11.7V15"/>',
  /** A shot that told: a burst. */
  burst: '<path d="M10 2.5v3M10 14.5v3M2.5 10h3M14.5 10h3M4.7 4.7l2.1 2.1M13.2 13.2l2.1 2.1M15.3 4.7l-2.1 2.1M6.8 13.2l-2.1 2.1"/>',
  /** Good news: a tick. */
  check: '<path d="M4 10.5l4 4 8-9"/>',
  /** Bad news: a warning triangle. */
  warn: '<path d="M10 3l7.5 13h-15z"/><path d="M10 8v4M10 14.2v.3"/>',
  /** Plain news: a dot. */
  dot: '<circle cx="10" cy="10" r="2.5" fill="currentColor" stroke="none"/>',
  /** Locked (a feat not earned yet). */
  lock: '<path d="M5.5 9h9v7.5h-9z"/><path d="M7.5 9V6.5a2.5 2.5 0 0 1 5 0V9"/>',
  /** A clock (time, the fastest win). */
  clock: '<circle cx="10" cy="10" r="6.5"/><path d="M10 6v4l2.5 2"/>',
  /** Full screen: four corners. */
  expand: '<path d="M3.5 7.5v-4h4M12.5 3.5h4v4M16.5 12.5v4h-4M7.5 16.5h-4v-4"/>',
  /** Leave full screen. */
  shrink: '<path d="M7.5 3.5v4h-4M16.5 7.5h-4v-4M12.5 16.5v-4h4M3.5 12.5h4v4"/>',
  /** A crown (a record, a win). */
  crown: '<path d="M3.5 14.5l-1-8 4 3.5L10 4.5l3.5 5.5 4-3.5-1 8z"/><path d="M4 17h12"/>',
  /** Music: a note. */
  note: '<path d="M8 15V5l7-1.5V13"/><circle cx="6" cy="15" r="2"/><circle cx="13" cy="13" r="2"/>',
  /** Wind: three streams. */
  wind: '<path d="M3 7h8.5a2 2 0 1 0-2-2M3 10.5h12a2 2 0 1 1-2 2M3 14h6"/>',
  /** Save a file: an arrow down into a tray. */
  save: '<path d="M10 3v9M6.5 8.5L10 12l3.5-3.5M4 14v2.5h12V14"/>',
  /** A film: a strip with its holes. */
  film: '<path d="M4 4.5h12v11H4zM7 4.5v11M13 4.5v11M4 8h3M4 12h3M13 8h3M13 12h3"/>',
  /** Play: a triangle. */
  play: '<path d="M7 4.5l8 5.5-8 5.5z"/>',
  /** A target (marks, fire for effect). */
  target: '<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="2.5"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3"/>',
} as const;

export type IconName = keyof typeof BODIES;
export const ICON_NAMES = Object.keys(BODIES) as IconName[];

/** The icon's SVG markup (sized by the text around it: 1em; add a class to size or tint it). */
export function icon(name: IconName, cls = ""): string {
  return wrap(BODIES[name], cls);
}

/** The same icon as an element, for code that builds its DOM by hand. */
export function iconEl(name: IconName, cls = ""): SVGSVGElement {
  const t = document.createElement("template");
  t.innerHTML = icon(name, cls);
  return t.content.firstElementChild as SVGSVGElement;
}
