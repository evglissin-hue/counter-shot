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
  /** The gun you are at (null: an empty place, or a gun off its wheels). */
  gun: WeaponKind | null;
  loaded: boolean;
  shots: number;
  guns: number;
  shows: SiegeShows;
  canVolley: boolean;
  gold: number;
  building: boolean;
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
  when: (c: HintCtx) => boolean;
}

const HINTS: Hint[] = [
  { id: "take", keys: ["Click"], text: "take the gun", uses: 3, when: (c) => c.view === "sight" && !c.locked && !c.touch && !c.pad },
  { id: "charge", keys: ["Hold", "let go"], touchKeys: ["Hold"], touchText: "the red button to charge, let go to fire", text: "charge, and fire", uses: 3, when: (c) => c.view === "sight" && c.gun === "mortar" && c.loaded && (c.locked || c.touch) },
  { id: "fire", keys: ["Mouse", "Click"], touchKeys: ["Drag"], touchText: "to aim", text: "aim, and fire", uses: 3, when: (c) => c.view === "sight" && c.gun !== null && c.gun !== "mortar" && c.loaded && (c.locked || c.touch) },
  { id: "guns", keys: ["1", "2", "3"], text: "change guns", uses: 2, when: (c) => c.view === "sight" && c.shows.rack && c.guns > 1 && c.t > 8 && !c.touch },
  { id: "volley", keys: ["F"], text: "a volley where that fell", uses: 2, when: (c) => c.view === "sight" && c.shows.volley && c.canVolley && !c.touch },
  { id: "eye", keys: ["C"], text: "hold for the mason's eye", uses: 2, when: (c) => c.view === "sight" && c.shows.eye && c.t > 3 && !c.touch },
  { id: "build", keys: ["B"], text: "build", uses: 1, when: (c) => c.shows.build && c.gold >= 160 && !c.building && c.t > 5 && !c.touch },
  { id: "table", keys: ["Tab"], text: "the war table", uses: 1, when: (c) => c.view === "sight" && c.shows.army && c.tableDue && c.t > 14 && !c.touch },
  { id: "zoom", keys: ["Right mouse"], text: "look closer", uses: 2, when: (c) => c.view === "sight" && c.shots >= 2 && c.gun !== "mortar" && c.locked },
];

const KEY = "keepfall.known";

export class Hints {
  private used: Record<string, number> = {};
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

  next(c: HintCtx): { keys: string[]; text: string } | null {
    if (!this.on) return null;
    for (const h of HINTS) {
      if ((this.used[h.id] ?? 0) >= h.uses || !h.when(c)) continue;
      return { keys: c.touch && h.touchKeys ? h.touchKeys : h.keys, text: c.touch && h.touchText ? h.touchText : h.text };
    }
    return null;
  }
}
