// What the two castles of a match are built as, and which nations fight it (phase 5, 5.3 and 5.4). The worker asks for the layout it
// simulates and the page for the one it draws, and both must say the same.

import { marchSiege, NATIONS, type FortName, type Nation, type NationName } from "@keepfall/content";
import type { ReplayFile } from "./matchLog";
import type { MatchSetup, Mode } from "./protocol";

/** 5.3: what the two castles of a match are built as. */
export function fortsOf(mode: Mode, setup: MatchSetup, replay?: ReplayFile): [FortName, FortName] | undefined {
  if (mode === "watch") return replay?.setup.opts.forts;
  if (mode === "siege") return marchSiege(setup.siege ?? "")?.rules.forts;
  if (mode !== "versus" && mode !== "online") return undefined;
  return setup.forts ?? (setup.nations ? [NATIONS[setup.nations[0]].fort, NATIONS[setup.nations[1]].fort] : undefined);
}

/** 5.4: which nation each side of a match is (null: neither is of any). */
export function nationsOf(mode: Mode, setup: MatchSetup, replay?: ReplayFile): readonly [Nation | null, Nation | null] {
  const n: [NationName, NationName] | undefined = mode === "watch" ? replay?.setup.opts.nations : mode === "versus" || mode === "online" ? setup.nations : mode === "siege" ? marchSiege(setup.siege ?? "")?.rules.nations : undefined;
  return n ? [NATIONS[n[0]], NATIONS[n[1]]] : [null, null];
}

/** Who lives in a castle of a kind, where nobody says: the Graniteborn in a Cairn, the nation of rope in a hold that is rigged. (Anybody may have a brick one, or a palisade.) */
const AT_HOME: Partial<Record<FortName, NationName>> = { cairn: "graniteborn", rigged: "rope" };

/** Whose men each side's are drawn as: its nation's; where nobody says (a siege), whoever is at home in such a castle. */
export function folkOf(nations: readonly [Nation | null, Nation | null], forts: readonly [FortName, FortName]): [NationName | null, NationName | null] {
  const of = (t: 0 | 1): NationName | null => nations[t]?.name ?? AT_HOME[forts[t]] ?? null;
  return [of(0), of(1)];
}
