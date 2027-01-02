// Key hints that go away once learned (the quality pass): a strip of at most three "key, word" pairs on the weapon
// card. A hint is dropped for good once its action has been seen three times. Display only: nothing here reads
// the match or sends an input.

export interface Hint {
  keys: string[];
  text: string;
  id: string;
}

export interface HintState {
  view: "sight" | "overview";
  /** The gun's kind, or null for an empty slot. */
  weapon: "longGun" | "mortar" | "chainShot" | "swivel" | "trebuchet" | "catapult" | "giant" | "bombard" | "springald" | "harpoon" | null;
  /** The mouse is held by the game. */
  locked: boolean;
  usedPad: boolean;
  riding: boolean;
  following: boolean;
  /** A landing may be marked now. */
  canMark: boolean;
  buildOpen: boolean;
  hasEmptySlot: boolean;
  isMatch: boolean;
  hasMarks: boolean;
  paused: boolean;
  /** The "Key hints" setting (default on). */
  enabled?: boolean;
  /** A menu, the end screen, a replay, a film or a photo is up. */
  suppressed?: boolean;
  /** 3.7: the gun has another round to hand (hot shot, a fire shell). */
  hasRound?: boolean;
  /** 5.5: what a harpoon's rope is doing: fast in something, strained past its notch, or on its way home (absent: on its drum). */
  rope?: "fast" | "over" | "home" | null;
}

/** How many times an action must be seen before its hint goes for good. */
export const LEARNED_AT = 3;
export const MAX_HINTS = 3;

export type Uses = Readonly<Record<string, number>>;

const H = (id: string, keys: string[], text: string): Hint => ({ id, keys, text });

/** The hints for a state, most useful first, learned ones dropped, at most three. */
export function hintsFor(s: HintState, used: Uses = {}): Hint[] {
  if (s.enabled === false || s.suppressed || s.usedPad || s.riding || s.buildOpen || s.paused) return [];
  const all: Hint[] = [];
  if (s.view === "overview") {
    all.push(H("ov-orbit", ["Drag"], "Orbit"));
    all.push(H("ov-back", ["Tab"], "Back to the gun"));
    if (s.isMatch) all.push(H("ov-build", ["Click"], "A plot to build"));
    all.push(H("ov-zoom", ["Scroll"], "Zoom"));
  } else if (s.weapon === null) {
    if (s.isMatch) all.push(H("build", ["B"], "Build"));
  } else {
    // (While a harpoon's rope is out there is one thing to do with it, and nothing else to be told.)
    if (s.weapon === "harpoon" && s.rope) return [s.rope === "home" ? H("home", [], "Winding in") : s.rope === "over" ? H("breathe", ["Space"], "Let go to let it breathe") : H("haul", ["Space"], "Hold to wind")];
    all.push(s.weapon === "mortar" ? H("fire", ["Space"], "Hold, then let go") : s.weapon === "harpoon" ? H("cast", ["Space"], "Fire, and hold to wind") : H("fire", ["Space"], "Fire"));
    if (s.locked) all.push(H("zoom", ["Right mouse"], "Zoom"));
    if (s.canMark) all.push(H("mark", ["T"], "Mark the landing"));
    const build = s.isMatch ? [H("build", ["B"], "Build")] : [];
    if (s.hasEmptySlot) all.push(...build);
    if (s.hasMarks) all.push(H("salvo", ["F"], "Fire for effect"));
    if (s.hasRound) all.push(H("round", ["R"], "The other round"));
    if (s.weapon === "longGun") all.push(H("spin", ["Shift", "R"], "Spin"));
    if (s.weapon === "mortar") all.push(H("fuse", ["[", "]"], "Fuse"));
    all.push(H("shotcam", ["V"], "Shot camera"));
    all.push(H("overview", ["Tab"], "Overview"));
    if (!s.hasEmptySlot) all.push(...build);
    all.push(H("gun", ["Q", "E"], "Next gun"));
  }
  return all.filter((h) => (used[h.id] ?? 0) < LEARNED_AT).slice(0, MAX_HINTS);
}

/** Counts of how often each action was seen, kept in storage under `keepfall.hints` (in memory when storage fails). */
export class HintStore {
  private counts: Record<string, number> = {};

  constructor(private storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage(), private key = "keepfall.hints") {
    try {
      const raw = storage?.getItem(key);
      const v: unknown = raw ? JSON.parse(raw) : {};
      if (v && typeof v === "object") for (const [k, n] of Object.entries(v)) if (typeof n === "number" && n > 0) this.counts[k] = Math.min(n, LEARNED_AT);
    } catch {
      /* storage unreadable: start from nothing, held in memory */
    }
  }

  uses(): Uses {
    return this.counts;
  }

  /** Count one sight of an action (it stops counting once learned). Returns true when the count changed. */
  use(id: string): boolean {
    const n = this.counts[id] ?? 0;
    if (n >= LEARNED_AT) return false;
    this.counts[id] = n + 1;
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.counts));
    } catch {
      /* storage refused: the count lives in memory */
    }
    return true;
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** The "Key hints" setting: on unless the stored value is "0". */
export function loadEnabled(storage: Pick<Storage, "getItem"> | null = safeStorage()): boolean {
  try {
    return storage?.getItem("keepfall.keyhints") !== "0";
  } catch {
    return true;
  }
}

export function saveEnabled(on: boolean, storage: Pick<Storage, "setItem"> | null = safeStorage()) {
  try {
    storage?.setItem("keepfall.keyhints", on ? "1" : "0");
  } catch {
    /* kept for this visit only */
  }
}

/** The strip on the weapon card: draws only when the list or the width changed, and drops the last pair that does not fit. */
export class KeyHints {
  private sig = "";
  private width = -1;
  private enabled = loadEnabled();

  constructor(private el: HTMLElement, readonly store: HintStore = new HintStore()) {}

  get on(): boolean {
    return this.enabled;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    saveEnabled(on);
  }

  /** Count an action seen (the next update redraws). */
  use(id: string) {
    if (this.store.use(id)) this.sig = "";
  }

  update(state: Omit<HintState, "enabled">) {
    const list = hintsFor({ ...state, enabled: this.enabled }, this.store.uses());
    const sig = list.map((h) => h.id).join("|");
    const w = list.length ? this.el.clientWidth : 0;
    if (sig === this.sig && w === this.width) return;
    this.sig = sig;
    this.width = w;
    this.draw(list);
  }

  private draw(list: Hint[]) {
    const el = this.el;
    el.textContent = "";
    el.hidden = list.length === 0;
    if (!list.length) return;
    for (const h of list) {
      const item = document.createElement("span");
      item.className = "kh";
      for (const k of h.keys) {
        const kb = document.createElement("kbd");
        kb.textContent = k;
        item.appendChild(kb);
      }
      item.appendChild(document.createTextNode(h.text));
      el.appendChild(item);
    }
    // No wrap: drop the last pair while the row is wider than the card.
    while (el.children.length > 1 && el.scrollWidth > el.clientWidth + 1) el.removeChild(el.lastChild as Node);
  }
}
