// Which key to show under the voice, one at a time: the next thing a player has
// not yet done and could use now. Each goes for good once it has been used a
// few times (kept in the browser). Pure but for the store it is given.

import type { SiegeShows, WeaponKind } from "@keepfall/content";
import type { Store } from "./progress";

export interface HintCtx {
  t: number;
  view: "sight" | "overview";
  locked: boolean;
  touch: boolean;
  pad: boolean;
  /** Aiming with the keys: the mouse is not wanted. */
  keys: boolean;
  /** The browser will not give this page the mouse, even for a click. */
  noMouse: boolean;
  /** The gun you are at (null: an empty place, or a gun off its wheels). */
  gun: WeaponKind | null;
  loaded: boolean;
  shots: number;
  guns: number;
  shows: SiegeShows;
  /** 5.5: at a harpoon whose rope is out: it has hold of something, it is strained past its notch, or it has parted and is on its way home (absent: on its drum). */
  rope?: { fast: boolean; over: boolean; parted: boolean } | null;
  /** 3.7: the gun you are at has another round to hand, and is loaded with its own. */
  round: boolean;
  canVolley: boolean;
  gold: number;
  building: boolean;
  /** The sergeant spends the gold here, on what you say comes first (not: you buy by hand). */
  purse: boolean;
  /** There is something to do at the war table now. */
  tableDue: boolean;
}

interface Hint {
  id: string;
  keys: string[];
  touchKeys?: string[];
  touchText?: string;
  text: string;
  /** Used this often, it is known. */
  uses: number;
  /** Without this nothing goes on: it stays up until it is done. */
  must?: boolean;
  /** Said elsewhere, where the eye is at that moment, and never in the row of keys: here it is only counted (`fresh`). */
  elsewhere?: boolean;
  when: (c: HintCtx) => boolean;
}

const HINTS: Hint[] = [
  // (Never known: it shows only where the browser would not give the gun the mouse by itself.)
  { id: "take", keys: ["Click"], text: "take the gun", uses: Infinity, must: true, when: (c) => c.view === "sight" && !c.locked && !c.touch && !c.pad && !c.keys && !c.noMouse },
  { id: "nomouse", keys: ["W A S D", "Space"], text: "aim, and fire: the mouse is not to be had here", uses: 4, must: true, when: (c) => c.view === "sight" && !c.locked && !c.touch && !c.pad && c.noMouse && c.loaded },
  { id: "charge", keys: ["Hold", "let go"], touchKeys: ["Hold"], touchText: "the red button to charge, let go to fire", text: "charge, and fire", uses: 3, must: true, when: (c) => c.view === "sight" && c.gun === "mortar" && c.loaded && (c.locked || c.touch || c.keys) },
  { id: "fill", keys: ["Hold", "let go"], touchKeys: ["Hold"], touchText: "the red button to fill the box, let go to pull the pin", text: "fill the box, and pull the pin", uses: 2, must: true, when: (c) => c.view === "sight" && c.gun === "trebuchet" && c.loaded && (c.locked || c.touch || c.keys) },
  // (The trebuchet's second press: under its dial, main.ts updateDial.)
  { id: "sling", keys: [], text: "", uses: 3, elsewhere: true, when: () => false },
  // (The wind over the sight: the sergeant says it when the wind has had a ball, beats.ts.)
  { id: "streamer", keys: [], text: "", uses: 6, elsewhere: true, when: () => false },
  { id: "wind", keys: ["Hold", "let go"], touchKeys: ["Hold"], touchText: "the red button to wind it, let go to loose", text: "wind the rope, and loose", uses: 2, must: true, when: (c) => c.view === "sight" && c.gun === "catapult" && c.loaded && (c.locked || c.touch || c.keys) },
  { id: "heave", keys: ["Hold", "let go"], touchKeys: ["Hold"], touchText: "the red button: he stops and takes a stone; let go to throw it", text: "he stops and takes a stone; let go, and he throws", uses: 2, must: true, when: (c) => c.view === "sight" && c.gun === "giant" && c.loaded && (c.locked || c.touch || c.keys) },
  // (5.5: what there is to know about a harpoon, each thing once, at the moment it matters: when he first stands at it, when it first has hold of something, when its rope first begins to part, and when he has lost one.)
  { id: "parted", keys: [], text: "over the notch a rope lasts a few seconds: let go sooner, and wind again", uses: 1, must: true, when: (c) => c.view === "sight" && !!c.rope?.parted },
  { id: "breathe", keys: ["Let go"], text: "its strands are parting: let it breathe, and wind again", uses: 1, must: true, when: (c) => c.view === "sight" && !!c.rope?.over },
  { id: "haul", keys: ["Hold"], text: "they wind until something gives", uses: 1, must: true, when: (c) => c.view === "sight" && !!c.rope?.fast },
  { id: "cast", keys: ["Click", "hold on"], touchKeys: ["Hold"], touchText: "the red button: it flies, it sticks, and they wind", text: "it flies, it sticks, and they wind", uses: 1, must: true, when: (c) => c.view === "sight" && c.gun === "harpoon" && c.loaded && !c.rope && (c.locked || c.touch || c.keys) },
  { id: "fire", keys: ["Mouse", "Click"], touchKeys: ["Drag"], touchText: "to aim", text: "aim, and fire", uses: 3, must: true, when: (c) => c.view === "sight" && c.gun !== null && c.gun !== "mortar" && c.gun !== "trebuchet" && c.gun !== "catapult" && c.gun !== "giant" && c.gun !== "harpoon" && c.loaded && (c.locked || c.touch || c.keys) },
  { id: "guns", keys: ["1", "2", "3"], text: "change guns", uses: 2, when: (c) => c.view === "sight" && c.shows.rack && c.guns > 1 && c.t > 8 && !c.touch },
  { id: "round", keys: ["R"], touchKeys: ["Tap"], touchText: "the gun you are at for its other round", text: "the other round", uses: 2, when: (c) => c.view === "sight" && c.round && c.t > 6 },
  { id: "volley", keys: ["F"], text: "a volley where that fell", uses: 2, when: (c) => c.view === "sight" && c.shows.volley && c.canVolley && !c.touch },
  { id: "eye", keys: ["C"], text: "hold for the mason's eye", uses: 2, when: (c) => c.view === "sight" && c.shows.eye && c.t > 3 && !c.touch },
  { id: "build", keys: ["B"], text: "build", uses: 1, when: (c) => c.shows.build && !c.purse && c.gold >= 160 && !c.building && c.t > 5 && !c.touch },
  { id: "purse", keys: ["B"], touchKeys: ["Tap"], touchText: "men, guns or walls: what the gold goes to", text: "what the gold goes to first", uses: 2, when: (c) => c.shows.build && c.purse && c.t > 24 },
  { id: "table", keys: ["Tab"], text: "the war table", uses: 1, when: (c) => c.view === "sight" && c.shows.army && c.tableDue && c.t > 14 && !c.touch },
  { id: "zoom", keys: ["Right mouse"], text: "look closer", uses: 2, when: (c) => c.view === "sight" && c.shots >= 2 && c.gun !== "mortar" && c.gun !== "catapult" && c.locked },
];

const KEY = "keepfall.known";
/** Any other hint is up this long (s), rests this long, comes twice in a battle at most, and nothing takes its place for a while. One whose moment passes stays a little, so it can be read. */
const UP = 9, REST = 60, TIMES = 2, GAP = 12, LINGER = 3;

export class Hints {
  private used: Record<string, number> = {};
  private up: { h: Hint; since: number; seen: number } | null = null;
  private rest = new Map<string, number>();
  private shown = new Map<string, number>();
  private quiet = -1;
  private lastT = -1;
  /** The player wants to be told keys at all. */
  on = true;

  constructor(private store: Store | null) {
    try {
      const o = JSON.parse(store?.getItem(KEY) ?? "{}") as Record<string, unknown>;
      for (const h of HINTS) if (typeof o[h.id] === "number") this.used[h.id] = o[h.id] as number;
    } catch {
      // junk or a blocked store: every hint is new
    }
  }

  /** Every key is new again. */
  forget() {
    this.used = {};
    try {
      this.store?.setItem(KEY, "{}");
    } catch {
      // kept for the visit
    }
  }

  /** The player did this. */
  use(id: string) {
    const h = HINTS.find((x) => x.id === id);
    if (!h || (this.used[id] ?? 0) >= h.uses) return;
    this.used[id] = (this.used[id] ?? 0) + 1;
    try {
      this.store?.setItem(KEY, JSON.stringify(this.used));
    } catch {
      // kept for the visit
    }
  }

  /** Still to be learned, and told at all. */
  fresh(id: string): boolean {
    const h = HINTS.find((x) => x.id === id);
    return this.on && !!h && !this.known(h);
  }

  private known(h: Hint) {
    return (this.used[h.id] ?? 0) >= h.uses;
  }

  next(c: HintCtx): { keys: string[]; text: string } | null {
    if (!this.on) return null;
    if (c.t < this.lastT) {
      // Another battle: nothing is resting.
      this.up = null;
      this.rest.clear();
      this.shown.clear();
      this.quiet = -1;
    }
    this.lastT = c.t;
    const show = (h: Hint) => ({ keys: c.touch && h.touchKeys ? h.touchKeys : h.keys, text: c.touch && h.touchText ? h.touchText : h.text });
    // What cannot wait goes first, whatever is up.
    const must = HINTS.find((h) => h.must && !this.known(h) && h.when(c));
    if (must) {
      this.up = null;
      return show(must);
    }
    const u = this.up;
    if (u) {
      const now = u.h.when(c);
      if (now) u.seen = c.t;
      if (!this.known(u.h) && c.t - u.since < UP && c.t - u.seen < LINGER) return show(u.h);
      this.up = null;
      this.rest.set(u.h.id, c.t + REST);
      this.quiet = c.t + GAP;
    }
    if (c.t < this.quiet) return null;
    const h = HINTS.find((x) => !x.must && !this.known(x) && (this.shown.get(x.id) ?? 0) < TIMES && c.t >= (this.rest.get(x.id) ?? -1) && x.when(c));
    if (!h) return null;
    this.up = { h, since: c.t, seen: c.t };
    this.shown.set(h.id, (this.shown.get(h.id) ?? 0) + 1);
    return show(h);
  }
}
