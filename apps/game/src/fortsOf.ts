// What the two castles of a match are built as (phase 5, 5.3). The worker asks for the layout it simulates and the page for the
// one it draws, and both must say the same.

import { marchSiege, type FortName } from "@keepfall/content";
import type { ReplayFile } from "./matchLog";
import type { MatchSetup, Mode } from "./protocol";

/** 5.3: what the two castles of a match are built as. */
export function fortsOf(mode: Mode, setup: MatchSetup, replay?: ReplayFile): [FortName, FortName] | undefined {
  if (mode === "watch") return replay?.setup.opts.forts;
  if (mode === "siege") return marchSiege(setup.siege ?? "")?.rules.forts;
  return mode === "versus" || mode === "online" ? setup.forts : undefined;
}
