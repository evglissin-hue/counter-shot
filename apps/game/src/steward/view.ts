// The adapter from what the page knows each frame to the orders package's view.
// A pure function over plain data, so it can be tested without the page.

import { BUILDING_KINDS, MIX_NAMES, ROUTE_NAMES, type Emplacement, type Nation, type RepairKind, type RouteName } from "@keepfall/content";
import type { GunView, OrdersView, PlotView, StandingId } from "@keepfall/orders";

const STATES: PlotView["state"][] = ["empty", "rising", "standing", "ruined"];
const STATES_BUTTRESS: Array<"empty" | "rising" | "standing"> = ["empty", "rising", "standing"];

export interface ViewData {
  team: 0 | 1;
  gold: number;
  /** The player's plots as the estate saw them: kind index (-1 none) and state (sim PlotState). */
  plots: Array<{ kind: number; state: number }>;
  /** The player's gun slots, in slot order, and by slot whether the masonry under each is down. */
  guns: Emplacement[];
  mountDown: boolean[];
  /** By slot: the number each answers to on the rail (0: none), and whether its crew serves it by itself. */
  numbers?: number[];
  own?: boolean[];
  foundry: boolean;
  /** MatchInfo.barracks: [mix index, route index] per plot, or null. */
  barracks: Int8Array | null;
  repairs: Record<RepairKind, boolean>;
  order: number;
  route: RouteName;
  /** The slot ridden now, or -1 in the overview. */
  riding: number;
  standing: StandingId[];
  /** 3.3: your store, or null (a match without powder). */
  powder?: { stock: number; cap: number; magazine: number } | null;
  /** 3.4: your keep's four faces (BUTTRESS_FACES order): 0 bare, 1 rising, 2 up. */
  buttresses?: number[];
  /** 5.4: your nation, whose prices these are. */
  nation?: Nation | null;
  /** 5.9: is there a hill to hold, and does pay come by road? */
  roads?: { hill: boolean; pay: boolean } | null;
  /** 5.7: ticks until you may hire again, and whether there is another giant to be had; null where nobody is for hire. */
  hire?: { wait: number; giant: boolean } | null;
}

export function buildView(d: ViewData): OrdersView {
  const plots: PlotView[] = d.plots.map((p) => ({ kind: p.kind >= 0 ? BUILDING_KINDS[p.kind] : null, state: STATES[p.state] ?? "empty" }));
  const guns: GunView[] = d.guns.map((e, slot) => ({
    slot,
    id: e.id,
    ...(d.numbers ? { n: d.numbers[slot] } : {}),
    ...(d.own?.[slot] ? { own: true } : {}),
    place: e.place ?? `slot ${slot + 1}`,
    empty: !!e.empty,
    weapon: e.weapon,
    allowed: e.allowed ?? [e.weapon],
    upgrade: e.upgrade ?? null,
    mountDown: !!d.mountDown[slot],
  }));
  const barracks = plots.map((p, i) => {
    if (p.kind !== "barracks" || p.state !== "standing" || !d.barracks) return null;
    const mix = MIX_NAMES[d.barracks[i * 2]], route = ROUTE_NAMES[d.barracks[i * 2 + 1]];
    return mix && route ? { mix, route } : null;
  });
  return { team: d.team, nation: d.nation ?? null, gold: d.gold, plots, guns, foundry: d.foundry, barracks, repairs: { ...d.repairs }, order: d.order, route: d.route, riding: d.riding, standing: d.standing, powder: d.powder ?? null, buttresses: d.buttresses?.map((b) => STATES_BUTTRESS[b] ?? "empty"), hire: d.hire ?? null, roads: d.roads ?? null };
}
