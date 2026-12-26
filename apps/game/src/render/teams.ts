// The two sides' colours: soldiers' tabards, crews' caps, banners, pennants,
// markers and the ring of a storm. Each battle may have its own (every lord of
// the march flies his own cloth), so they are read when drawn, never baked.

import * as THREE from "three/webgpu";
import { OUR_CLOTH, type NationName } from "@keepfall/content";
import { ARMS, chargeOn } from "./armsSheet";
import { WEATHER } from "./weather";

/** The painted defaults: team 0 (the far castle) sour yellow, team 1 (the near one) madder red. */
export const TEAM_DEFAULTS: readonly [number, number] = [0xc0c43a, OUR_CLOTH];
/** sRGB hex of each team's colour now. */
export const TEAM_COLORS: [number, number] = [...TEAM_DEFAULTS];
/** The same as linear RGB (what an instance colour holds). The arrays keep their identity. */
export const TEAM_RGB: [number, number, number][] = TEAM_COLORS.map((h) => {
  const c = new THREE.Color(h);
  return [c.r, c.g, c.b];
});

/** Which nation each side's men are of (null: of none, as everybody was before there were nations): they are built and dressed by it. The array keeps its identity. */
export const TEAM_NATION: [NationName | null, NationName | null] = [null, null];

export function setTeamNations(enemy?: NationName | null, player?: NationName | null) {
  TEAM_NATION[0] = enemy ?? null;
  TEAM_NATION[1] = player ?? null;
}

/** All that the dress of both sides goes by, as a word: when it is another, everybody is dressed again. */
export function livery(): string {
  return [...TEAM_RGB, ...TEAM_NATION].join();
}

const _c = new THREE.Color();

export function setTeamColours(enemy?: number, player?: number) {
  [enemy, player].forEach((hex, t) => {
    const h = hex ?? TEAM_DEFAULTS[t];
    TEAM_COLORS[t] = h;
    _c.setHex(h);
    TEAM_RGB[t][0] = _c.r;
    TEAM_RGB[t][1] = _c.g;
    TEAM_RGB[t][2] = _c.b;
    WEATHER.cloth[t].value.copy(_c);
    WEATHER.charge[t].value.setHex(chargeOn(h));
  });
}
setTeamColours();

/** Which arms each side bears (armsSheet.ts); a side left out keeps the plain ones: a saltire, and your ring and ball. */
export function setTeamArms(enemy?: number, player?: number) {
  WEATHER.arms[0].value = enemy ?? ARMS.saltire;
  WEATHER.arms[1].value = player ?? ARMS.ring;
}
setTeamArms();
