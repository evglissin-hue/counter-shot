// The shields one chooses before a match between nations: a card for each side
// with its castle cut small and in its colours, its arms and name, and what it
// is good at. A card is turned over to the next nation when it is pressed: its
// corner is bent up to say so, and beside the corner is a small mark for every
// nation there is, the one that lies up inked in. Two cards lie on the
// skirmish's page, yours and theirs; in the room where friends meet there is
// only your own. What was chosen last is kept in the browser.

import { NATION_NAMES, NATIONS, type NationName } from "@keepfall/content";
import { armsHtml } from "./arms";
import { fortCut } from "./castleCuts";
import type { Store } from "./progress";

export const SHIELDS_KEY = "keepfall.shields";

/** What was chosen last: in a skirmish yours and theirs, and your own against a friend (null: never chosen). */
export interface Chosen {
  mine: NationName;
  theirs: NationName;
  friend: NationName | null;
}

/** A nation's name if it is one (from the browser's store, or from a friend's page). */
export const asNation = (v: unknown): NationName | null => (NATION_NAMES.includes(v as NationName) ? (v as NationName) : null);
/** The next one round. */
export const nextNation = (n: NationName): NationName => NATION_NAMES[(NATION_NAMES.indexOf(n) + 1) % NATION_NAMES.length];
/** Somebody for this one to fight: the first there is that is not the same. */
export const otherNation = (n: NationName): NationName => NATION_NAMES.find((o) => o !== n)!;

export function loadShields(store: Store | null): Chosen {
  let o: Record<string, unknown> = {};
  try {
    o = (JSON.parse(store?.getItem(SHIELDS_KEY) ?? "{}") as Record<string, unknown> | null) ?? {};
  } catch {
    // storage blocked, or junk in it: as if nobody had chosen yet
  }
  return { mine: asNation(o.mine) ?? "ashwright", theirs: asNation(o.theirs) ?? "graniteborn", friend: asNation(o.friend) };
}

export function saveShields(store: Store | null, c: Chosen) {
  try {
    store?.setItem(SHIELDS_KEY, JSON.stringify(c));
  } catch {
    // storage blocked: the choice lasts for the visit
  }
}

/**
 * Which nations two friends play, the guest's and then the host's: what each has chosen, and for whoever has said nothing
 * one the other does not have.
 */
export function pairUp(guest: unknown, host: unknown): [NationName, NationName] {
  const g = asNation(guest), h = asNation(host) ?? (g ? otherNation(g) : NATION_NAMES[0]);
  return [g ?? otherNation(h), h];
}

/** A mark for every nation, small shields in a row; the one whose card lies up is inked in. */
const MARKS = (up: NationName): string =>
  `<svg class="marks" viewBox="0 0 ${NATION_NAMES.length * 13 - 1} 14" aria-hidden="true">${NATION_NAMES.map((n, k) => `<path${n === up ? ' class="up"' : ""} d="M${k * 13 + 1} 1h10v5.6q0 4.3-5 6.3q-5-2-5-6.3z"/>`).join("")}</svg>`;

export class Shields {
  readonly root = document.createElement("div");
  /** Which nation each card shows. */
  readonly now: NationName[];

  /** `sides`: a word for each card, its cloth (sRGB hex) and its nation. `turned`: which nation each has, once one of them has been turned over. */
  constructor(private sides: ReadonlyArray<{ word: string; cloth: number; nation: NationName }>, turned: (now: readonly NationName[]) => void) {
    this.root.className = `shields${sides.length === 1 ? " one" : ""}`;
    this.now = sides.map((s) => s.nation);
    sides.forEach((_, k) => {
      const b = document.createElement("button");
      b.type = "button";
      this.root.append(b);
      this.draw(k);
      b.addEventListener("click", () => {
        b.blur();
        this.set(k, nextNation(this.now[k]));
        b.classList.remove("turned");
        void b.offsetWidth; // it is turned over again
        b.classList.add("turned");
        turned(this.now);
      });
    });
  }

  /** Lay this nation's side of a card up. */
  set(k: number, nation: NationName) {
    if (this.now[k] === nation) return;
    this.now[k] = nation;
    this.draw(k);
  }

  private draw(k: number) {
    const { word, cloth } = this.sides[k], N = NATIONS[this.now[k]], b = this.root.children[k] as HTMLElement;
    b.dataset.nation = N.name;
    b.style.setProperty("--cloth", `#${cloth.toString(16).padStart(6, "0")}`);
    b.title = "Press for the next";
    b.setAttribute("aria-label", `${word}: ${N.title}, ${N.kind}, ${NATION_NAMES.indexOf(N.name) + 1} of ${NATION_NAMES.length}. Press for the next`);
    b.innerHTML = `<i>${word}</i>${fortCut(N.fort)}<b>${armsHtml(N.title, cloth)}${N.title}</b><span>${N.blurb}</span>${MARKS(N.name)}`;
  }
}
