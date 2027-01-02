// What a gun tab says about its gun (the quality pass): one state per tab, worked out from what the HUD already
// knows. Pure (no DOM), so Node tests it; main.ts draws it for every tab, not only the one you ride.

export type TabClass = "emptyslot" | "out" | "nocrew" | "dry" | "loading" | "loaded";

export interface TabInput {
  /** No gun in the slot. */
  empty: boolean;
  /** Knocked out. */
  out: boolean;
  /** Ticks until a gun that is out is back, and the whole wait (0 or nothing: that hangs on something else, gold or masons). */
  backIn?: number;
  backOf?: number;
  /** Ticks of reload left (0: loaded) and the whole reload. */
  reloadLeft: number;
  reloadTotal: number;
  /** 5.5: what a harpoon's rope is doing, while it is not on its drum (ropeHand.ts readyIn). */
  rope?: "Rope out" | "Winding in" | null;
  /** Loaded, but the powder box cannot pay a shot. */
  dry: boolean;
  /** Men at the gun (0 to 2); null when the game has no household (the Practice range). */
  crew: number | null;
}

export interface TabState {
  cls: TabClass;
  /** How much of the tab's bottom bar is filled, 0 to 1. */
  fill: number;
  /** The state in plain words, for the tab's title. */
  label: string;
}

/** The first that holds wins: empty, out, no crew, dry, loading, loaded. */
export function tabState(t: TabInput): TabState {
  const progress = t.reloadTotal > 0 ? Math.max(0, Math.min(1, 1 - t.reloadLeft / t.reloadTotal)) : 1;
  const loading = t.reloadLeft > 0;
  const secs = Math.max(1, Math.ceil(t.reloadLeft / 60));
  if (t.empty) return { cls: "emptyslot", fill: 0, label: "empty. Click to buy a gun for it" };
  if (t.out) {
    const left = t.backIn ?? 0, of = t.backOf ?? 0;
    if (left <= 0 || of <= 0) return { cls: "out", fill: 0, label: "knocked out" };
    return { cls: "out", fill: Math.max(0, Math.min(1, 1 - left / of)), label: `knocked out, back in ${Math.ceil(left / 60)} s` };
  }
  if (t.rope) return { cls: "loading", fill: progress, label: t.rope === "Rope out" ? "its rope is out" : "winding its rope in" };
  if (t.crew !== null && t.crew <= 0) return { cls: "nocrew", fill: loading ? progress : 1, label: "no crew, fires only by your own hand" };
  if (t.dry && !loading) return { cls: "dry", fill: 1, label: "loaded, waiting for powder" };
  if (loading) return { cls: "loading", fill: progress, label: `reloading, ${secs} s` };
  return { cls: "loaded", fill: 1, label: "loaded" };
}
