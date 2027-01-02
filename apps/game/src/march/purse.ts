// The purse: who spends the gold. The captain says one word, men, guns or
// walls, and the sergeant buys the next thing in that word's list (PURSE in
// packages/content) as soon as there is gold for it, so nobody has to leave
// his gun to read a price list. When there is nothing left to build he hires
// men, as many as there is gold for. He keeps the powder coming, sets the masons to
// what the purse can bear, and replaces first the people the word is about.
// It only sends the inputs a player could send. Pure, so it is tested in Node.
// (A captain who would rather buy by hand has a switch for it in the settings:
// then B opens the whole ledger, as before.)

import {
  allowedOn,
  BUILDING_KINDS,
  BUILDING_REBUILD,
  BUTTRESS,
  BUTTRESS_FACES,
  GUNS_MOST,
  HIRE,
  PLOT_ORDER,
  priceOf,
  POWDER,
  PURSE,
  PURSE_LINES,
  PURSE_MIX,
  UPGRADES,
  WEAPON_COST,
  WEAPONS,
  type BuildingKind,
  type Emplacement,
  type HireKind,
  type Nation,
  type PurseLine,
  type RepairKind,
  type UpgradeKind,
  type WeaponKind,
  type Wish,
} from "@keepfall/content";
import type { MatchInput } from "@keepfall/rules";

/** Plot states (sim structures.ts PlotState). */
const EMPTY = 0, RISING = 1, STANDING = 2, RUINED = 3;

/** What it reads of the match, a few times a second. */
export interface PurseView {
  gold: number;
  /** Your plots: kind index (-1: nothing) and state. */
  plots: ReadonlyArray<{ kind: number; state: number }>;
  /** Your gun places, in order, and which stand on masonry that is down. */
  guns: ReadonlyArray<Emplacement>;
  mountDown?: ReadonlyArray<boolean>;
  foundry: boolean;
  /** Your store of powder, or null in a match without. */
  powder: { stock: number; cap: number; magazine: number } | null;
  /** The four faces of your keep (0: bare), or null where nothing can be put against them. */
  buttresses: ReadonlyArray<number> | null;
  /** Your barracks send companies here. */
  men: boolean;
  repairs: Readonly<Record<RepairKind, boolean>>;
  /** 5.4: your nation, whose own list and prices these are (none: the ordinary ones). */
  nation?: Nation | null;
  /** 5.7: ticks until you may hire again, and whether there is another giant to be had (absent: nobody is for hire here). */
  hire?: { wait: number; giant: boolean } | null;
}

/** The next thing to buy. */
export interface Errand {
  /** As he would say it: "a barracks", "the powder mill again". */
  what: string;
  cost: number;
  input: MatchInput;
  /** What he says as he buys it ("": he says so when it is up). */
  said: string;
  /** 5.7: it can be had again and again (a hiring), but not before so many ticks. */
  again?: number;
}

const THING: Record<BuildingKind, [string, string]> = {
  barracks: ["a barracks", "the barracks again"],
  mill: ["a powder mill", "the powder mill again"],
  foundry: ["a foundry", "the foundry again"],
  magazine: ["a magazine", "the magazine again"],
  spotter: ["a spotter's tower", "the spotter's tower again"],
};
const GUN: Record<WeaponKind, string> = { longGun: "another long gun", mortar: "a second mortar", chainShot: "another chain shot", swivel: "another swivel", trebuchet: "a trebuchet", catapult: "a catapult", giant: "a giant", bombard: "the great gun", springald: "a springald", harpoon: "a harpoon" };
const BETTER: Record<UpgradeKind, string> = {
  heavyShot: "heavy shot",
  rifled: "a rifled barrel",
  heavyShell: "heavy shells",
  quickLoader: "a quick loader",
  longChain: "a longer chain",
  heavyBalls: "heavier balls",
  canister: "canister",
  longBarrel: "a longer barrel",
  steelArms: "steel arms",
  quickWinch: "a quicker winch",
  doubleRope: "a double rope",
  greasedDrum: "grease for the drum",
};
/** What he says of a better machine of rope and spring (5.5): nobody is told of iron for a rope. (Anything else comes "from the foundry".) */
const BETTER_SAID: Partial<Record<UpgradeKind, string>> = {
  steelArms: "Steel arms for the springald, from the foundry. Mind where you stand.",
  quickWinch: "A quicker winch for the springald, from the foundry.",
  doubleRope: "A double rope for the harpoon. That one will bear a third more.",
  greasedDrum: "Grease for the harpoon's drum. The next dart will be along sooner.",
};

/** A wish the castle does not have yet and could have now, as an errand; "had" if it is there already, or null if nothing can be done about it. */
function errandFor(w: Wish, v: PurseView): Errand | "had" | null {
  if ("have" in w) {
    const k = w.have, kind = BUILDING_KINDS.indexOf(k);
    if ((k === "barracks" && !v.men) || ((k === "mill" || k === "magazine") && !v.powder)) return "had"; // no use for it here
    const mine = v.plots.map((p, i) => ({ ...p, i })).filter((p) => p.kind === kind);
    if (mine.filter((p) => p.state === RISING || p.state === STANDING).length >= w.n) return "had";
    const ruin = mine.find((p) => p.state === RUINED);
    if (ruin) return { what: THING[k][1], cost: Math.round(priceOf(v.nation, k) * BUILDING_REBUILD), input: { kind: "build", plot: ruin.i, building: k }, said: "" };
    const plot = PLOT_ORDER.find((i) => v.plots[i]?.state === EMPTY && allowedOn(k, i));
    return plot === undefined ? null : { what: THING[k][0], cost: priceOf(v.nation, k), input: { kind: "build", plot, building: k }, said: "" };
  }
  if ("gun" in w) {
    if (v.guns.filter((e) => !e.empty && e.weapon === w.gun).length >= w.n || v.guns.filter((e) => !e.empty).length >= GUNS_MOST) return "had";
    const free = v.guns.filter((e, i) => e.empty === true && (e.allowed ?? []).includes(w.gun) && !v.mountDown?.[i]);
    // (The last place on the walls looks out from the back tower: that is one for a long gun.)
    const e = w.gun === "longGun" ? free[free.length - 1] : free[0];
    if (!e) return null;
    return { what: GUN[w.gun], cost: WEAPON_COST[w.gun], input: { kind: "buy", emplacement: e.id, weapon: w.gun }, said: w.gun === "mortar" ? "A second mortar, dug in beside the first." : `${cap(GUN[w.gun])}, on ${e.place ?? "the wall"}.` };
  }
  if ("better" in w) {
    const u = UPGRADES[w.better];
    if (v.guns.some((e) => !e.empty && e.upgrade === w.better)) return "had";
    const e = v.guns.find((g) => !g.empty && g.weapon === u.weapon && !g.upgrade);
    if (!e || !v.foundry) return null;
    return { what: BETTER[w.better], cost: u.cost, input: { kind: "upgrade", emplacement: e.id, upgrade: w.better }, said: BETTER_SAID[w.better] ?? `${cap(BETTER[w.better])} for the ${WEAPONS[e.weapon].name.toLowerCase()}, from the foundry.` };
  }
  if ("hire" in w) {
    // (They come to a barracks: with none standing there is nobody to be had.)
    if (!v.men || !v.hire) return "had";
    if (!v.plots.some((p) => p.kind === BUILDING_KINDS.indexOf("barracks") && p.state === STANDING)) return null;
    if (w.hire === "giant" && !v.hire.giant) return null;
    return { what: w.hire === "giant" ? "another giant" : "another company", cost: HIRE.price[w.hire], input: { kind: "hire", what: w.hire }, said: "", again: v.hire.wait };
  }
  const f = BUTTRESS_FACES.indexOf(w.prop);
  if (!v.buttresses) return "had";
  if ((v.buttresses[f] ?? 1) !== 0) return "had";
  return { what: "a pier for the keep", cost: BUTTRESS.gold, input: { kind: "buttress", face: w.prop }, said: `Stone against the ${w.prop} of the keep.` };
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

/** What he says of a hiring: the first of a battle, and every fourth after it (nobody wants to hear it every half minute). */
const HIRED: Record<HireKind, readonly string[]> = {
  company: ["There is nothing left to build, so I am hiring. Another company, at the gate.", "Another company. They asked for it in advance.", "More men at the gate. I did not ask where they were before."],
  giant: ["There is nothing left to build, so I had a word with another of the tall ones. He is coming.", "Another giant. We settled on gold in the end.", "One more of the tall ones. He says his brother speaks well of us."],
};
export function hiredLine(what: HireKind, nth: number): string {
  const l = HIRED[what];
  return nth % 4 === 0 ? l[(nth / 4) % l.length] : "";
}

/** The next errand of a line, or null when the castle has everything (or can have no more of it now). `pass`: errands to leave alone for now. */
export function nextErrand(line: PurseLine, v: PurseView, pass: (e: Errand) => boolean = () => false): Errand | null {
  for (const w of (v.nation?.purse ?? PURSE)[line]) {
    const e = errandFor(w, v);
    if (e && e !== "had" && !pass(e)) return e;
  }
  return null;
}

/** Milliseconds he waits after buying, so that the match has said what came of it before he buys again; and between two loads of powder. */
const AFTER = 2200, AFTER_POWDER = 6000;
/** An errand the match would have nothing of (it is still to be done when he looks again) is left alone this long. */
const REFUSED = 20_000;
/** Powder is bought when the store falls under this many charges. */
const LOW = 20;
/** The masons are kept off what can wait while the purse is this light: walls (on from, off under), towers. */
const WALLS = [40, 15], TOWERS = [120, 50];

export class Purse {
  line: PurseLine = "men";
  /** What he is saving for. */
  next: Errand | null = null;
  private wait = -1e9;
  private powderAt = -1e9;
  /** The errand he was on last, and those that came to nothing: until when he leaves each alone. */
  private last = "";
  private refused = new Map<string, number>();
  /** Barracks he has told what to send. */
  private told = new Set<number>();
  /** 5.7: hirings so far. */
  private hired = 0;

  reset(line: PurseLine = "men") {
    this.line = line;
    this.next = null;
    this.wait = this.powderAt = -1e9;
    this.last = "";
    this.refused.clear();
    this.told.clear();
    this.hired = 0;
  }

  /** The lines there are to choose from here: no men where the castle sends none. */
  lines(men: boolean): readonly PurseLine[] {
    return men ? PURSE_LINES : PURSE_LINES.filter((l) => l !== "men");
  }

  /** The next line after this one (one key goes round them). */
  after(men: boolean): PurseLine {
    const l = this.lines(men);
    return l[(l.indexOf(this.line) + 1) % l.length];
  }

  /** Set the line. The inputs that go with it. */
  choose(line: PurseLine): MatchInput[] {
    this.line = line;
    return [{ kind: "household", first: line === "walls" ? "walls" : "guns" }];
  }

  /** How far the gold has come towards the next errand (0 to 1). */
  share(gold: number): number {
    return this.next ? Math.max(0, Math.min(1, gold / this.next.cost)) : 1;
  }

  /** `now` in milliseconds of the battle's clock. What to send, and what he says about it. */
  tick(now: number, v: PurseView): { inputs: MatchInput[]; say: string } {
    if (!v.men && this.line === "men") this.line = "guns";
    const inputs: MatchInput[] = [];
    let say = "";
    // What each new barracks sends, once it stands.
    const barracks = BUILDING_KINDS.indexOf("barracks");
    v.plots.forEach((p, i) => {
      if (p.kind !== barracks || p.state !== STANDING || this.told.has(i)) return;
      const mix = PURSE_MIX[Math.min(this.told.size, PURSE_MIX.length - 1)];
      this.told.add(i);
      if (mix !== "pikemen") inputs.push({ kind: "barracks", plot: i, mix });
    });
    // The masons: everything where the walls come first, else what the purse can bear.
    const want = (on: boolean, [from, under]: number[]) => (this.line === "walls" ? true : on ? v.gold >= under : v.gold >= from);
    for (const [k, on] of [["walls", want(v.repairs.walls, WALLS)], ["towers", want(v.repairs.towers, TOWERS)]] as Array<[RepairKind, boolean]>) if (v.repairs[k] !== on) inputs.push({ kind: "repair", repair: k, on });
    const key = (e: Errand) => JSON.stringify(e.input), look = () => nextErrand(this.line, v, (e) => now < (this.refused.get(key(e)) ?? -1));
    this.next = look();
    if (now < this.wait) return { inputs, say };
    if (this.last) {
      // Still to be done after he has been: it was refused. (A hiring is always still to be done: it was refused if the match would have another at once.)
      if (this.next && key(this.next) === this.last && !this.next.again) {
        this.refused.set(this.last, now + REFUSED);
        this.next = look();
      }
      this.last = "";
    }
    const p = v.powder;
    if (p && p.magazine >= 0 && p.stock < LOW && p.cap - p.stock >= POWDER.buy.charges && v.gold >= POWDER.buy.gold && now - this.powderAt >= AFTER_POWDER) {
      this.powderAt = now;
      this.wait = now + AFTER / 2;
      inputs.push({ kind: "powder" });
    } else if (this.next && v.gold >= this.next.cost && !this.next.again) {
      this.wait = now + AFTER;
      this.last = key(this.next);
      inputs.push(this.next.input);
      say = this.next.input.kind === "hire" ? hiredLine(this.next.input.what, this.hired++) : this.next.said;
    }
    return { inputs, say };
  }
}
