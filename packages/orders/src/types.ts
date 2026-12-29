import type { BuildingKind, MixName, Nation, RepairKind, RouteName, UpgradeKind, WeaponKind } from "@keepfall/content";
import type { MatchInput } from "@keepfall/rules";

/** One of the player's plots (index 0 to 7, PLOTS order), as the page last saw it. */
export interface PlotView {
  kind: BuildingKind | null;
  state: "empty" | "rising" | "standing" | "ruined";
}

/** One of the player's gun places, in order. */
export interface GunView {
  /** The place (0 and up) and the match emplacement id the inputs carry. */
  slot: number;
  id: number;
  /** The number it answers to on the page (its key; 0: none). Left out: its place's own, from 1. */
  n?: number;
  /** Its crew serves it by itself, and nobody rides it. */
  own?: boolean;
  /** Where it stands, in the player's words ("the gate wall", "the front wall, left of the gate"). */
  place: string;
  empty: boolean;
  /** The gun it holds (meaningless when empty) and the kinds the slot can take. */
  weapon: WeaponKind;
  allowed: WeaponKind[];
  upgrade: UpgradeKind | null;
  /** The masonry under it is down: no gun can be bought for it until masons rebuild it. */
  mountDown: boolean;
}

/** What the page knows of its own castle: everything parse() needs. Routes are in match terms. */
export interface OrdersView {
  /** The page's team: plot names and left and right follow it (team 0 faces the other way). */
  team: 0 | 1;
  gold: number;
  plots: PlotView[];
  guns: GunView[];
  foundry: boolean;
  /** Per plot: a standing barracks' mix and route (match terms), or null. */
  barracks: Array<{ mix: MixName; route: RouteName } | null>;
  repairs: Record<RepairKind, boolean>;
  /** The standing order for all waves (sim Order: 0 advance, 1 hold, 2 push) and the route of the next waves (match terms). */
  order: number;
  route: RouteName;
  /** The slot the player rides now, or -1 in the overview. */
  riding: number;
  /** Standing orders on now. */
  standing: StandingId[];
  /** 3.4: the state of each face of the team's keep (BUTTRESS_FACES order: front, back, left, right); absent means all empty. */
  buttresses?: Array<"empty" | "rising" | "standing">;
  /** 3.3: the team's powder store (charges, what it holds now, the plot of the working magazine or -1); absent or null in a match without powder. */
  powder?: { stock: number; cap: number; magazine: number } | null;
  /** 5.4: the team's nation, whose prices these are; absent or null where there are none. */
  nation?: Nation | null;
  /** 5.9: is there a hill to hold here, with the great gun on it, and does pay come by road? Absent or null where neither is. */
  roads?: { hill: boolean; pay: boolean } | null;
  /** 5.7: ticks until the team may hire again, and whether there is another giant to be had; absent or null where nobody is for hire. */
  hire?: { wait: number; giant: boolean } | null;
}

/** Standing orders (V3): rules the page keeps until told otherwise. */
export type StandingId = "gateFirst" | "rebuild" | "powder";

export type Step =
  /** An input for the match, what the steward says of it, and the gold it costs (0: free). */
  | { kind: "input"; input: MatchInput; say: string; cost: number }
  /** A standing order switched on or off. */
  | { kind: "standing"; id: StandingId; on: boolean; say: string };

/** Every step of a line, or why the line is refused (then nothing is sent). */
export type ParseResult = { ok: true; steps: Step[]; say: string } | { ok: false; reason: string };
