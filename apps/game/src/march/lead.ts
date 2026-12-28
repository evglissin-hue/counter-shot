// Where our companies go until the captain says so himself (5.9). As with the purse, the sergeant sees to it: up the hill while
// the great gun there is not ours or few are left of the men with it, and at the enemy's gate otherwise. The first road the
// captain gives is his own, and it stays his for that battle. Pure, so it is tested in Node.

import { HILL_MEN, HILL_ROAD, type RouteName } from "@keepfall/content";

export interface LeadView {
  /** Whose men have the hill (-1: nobody's), and how many of each side are told off for it; null where there is none. */
  hill: { holder: number; men: readonly [number, number] } | null;
  me: 0 | 1;
  /** The road our next companies take now. */
  route: RouteName;
  tick: number;
}

/** With so few left up there the next company goes up; with so many it is seen to. */
const FEW = 3, ENOUGH = 6;
/** Not oftener than this (ticks): the match has to hear of the last word first. */
const REST = 90;

export class Lead {
  private his = false;
  private up = true;
  private at = -1e9;

  /** A new battle. */
  reset() {
    this.his = false;
    this.up = true;
    this.at = -1e9;
  }

  /** The captain has given a road himself: he leads from now on. */
  taken() {
    this.his = true;
  }

  /** Does the sergeant lead? */
  get on(): boolean {
    return !this.his;
  }

  /** The road to give now (null: it is right as it is, or not his to give). */
  road(v: LeadView): RouteName | null {
    if (this.his || !v.hill || v.tick - this.at < REST) return null;
    const men = v.hill.men[v.me];
    if (v.hill.holder !== v.me || men <= FEW) this.up = true;
    else if (men >= Math.min(ENOUGH, HILL_MEN.men)) this.up = false;
    const want: RouteName = this.up ? HILL_ROAD : "centre";
    if (want === v.route) return null;
    this.at = v.tick;
    return want;
  }
}
