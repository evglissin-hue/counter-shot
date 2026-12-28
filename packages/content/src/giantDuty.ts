// How a giant serves (phase 5, 5.4): where he comes from, the way he goes and
// what he does at the end of it. His own body is in giants.ts; who gets one
// and how often is the nation's (nations.ts). Metres and ticks.

import { CASTLE_SHAPE } from "./castle";
import { BRIDGES, MID_Z, routeAt, type RouteName } from "./map";

/**
 * How a gun nobody rides shoots at a giant: at this height on him (m), so wide of it (m, and m a metre). And a gunner who is no
 * man but the AI lets him come this near his own gate before he shoots at him, with a mortar nearer still (m).
 */
export const GIANT_AIM = { shin: 1.4, errBase: 1.2, errPerM: 0.024, near: 105, mortar: 45 };

export const GIANT_DUTY = {
  /** The most of them on their feet at once, both sides together, and the most heaps of stone left of dead ones (the oldest sinks away). */
  most: 4,
  heaps: 5,
  /** How far beside a bridge he goes through the water: no bridge would bear him. */
  ford: 3.4,
  /** Where along the wall he sets to work, from the middle of it: between the gate and the tower. */
  at: 6.5,
  /** The wall's outer face, and where he stops behind it, from a castle's middle. */
  face: 16,
  inside: 12.5,
  /** Men of the other side this near him take to their heels or turn on him (m). */
  near: 9,
  /**
   * Where in the enemy's yard he stands to throw stones at the keep: so far aside of its middle, and so far from the castle's.
   * On the middle line his arms have the most room (a building either side, the wall behind him) and what falls off the keep
   * comes down at his feet: from there the keep falls before he does in half the trials, from anywhere else hardly ever.
   */
  keepAt: 0,
  yard: 9,
  /** So long he tries to get there from the hole (ticks); then he throws from where he has got to. */
  patience: 18 * 60,
  /** What he throws at there, one after the other and round again: how far aside of the middle of the keep's front, and how high (m); and how fast a stone goes on (m/s). */
  marks: [[-2.4, 5.2], [2.4, 5.2], [0, 4.6], [-3.8, 5.6], [3.8, 5.6], [0, 6]],
  pelts: 21,
} as const;

export interface GiantWay {
  /** Where he stands up from behind his own castle, and which way he looks. */
  from: { x: number; z: number; yaw: number };
  /** By way of these to the enemy's wall. */
  way: Array<{ x: number; z: number }>;
  /** The spot on the wall's face he takes apart, and the way through it. */
  wall: { x: number; z: number; yaw: number };
  /** Where he goes when he is through, and the middle of the keep's front, which he throws stones at from there. */
  yard: Array<{ x: number; z: number }>;
  keep: { x: number; z: number; yaw: number };
}

const PI = 3.141592653589793;

/**
 * A giant's way for a castle down a road. He comes round his own castle on the side the pay road does not use (the hill's side,
 * for both castles: 5.9), joins the road before the gate, wades the stream beside the bridge and goes for the front wall on the
 * side he came by (down the middle: on the hill's side).
 */
export function giantWay(castle: 0 | 1, route: RouteName): GiantWay {
  // x across the valley (the pay roads on +x, the hill on -x), u forward from the middle of it as his own side sees it.
  const s = castle === 1 ? 1 : -1, put = (x: number, u: number) => ({ x, z: s * u + MID_Z });
  const bridge = BRIDGES.find((b) => b.name === route)!;
  const side = route === "left" ? 1 : -1;
  // Along the road at u (forward), in the world. On the flanks he keeps to the grass on the inner side of it: the foot of a gun
  // hill comes down to the other side, and a slope across his way has him over as often as not.
  const beside = route === "centre" ? side : -side, x = bridge.x + beside * (bridge.width / 2 + GIANT_DUTY.ford);
  const on = (u: number) => ({ x: route === "centre" ? routeAt(route, s * u)[0] : x, z: s * u + MID_Z });
  // Well clear of his own front tower: a hand that brushes it can throw him.
  const way = [put(-28, -84), put(-28, -66), put(-26, -55), put(-18, -47)];
  if (route === "centre") way.push(put(-8, -43), on(-36), on(-26), on(-16));
  else {
    // The flank paths leave the road before the gate: the one on his own side at once, the other past the gate.
    if (x < 0) way.splice(2, 2, put(-30, -50));
    else way.push(put(0, -43), put(24, -42));
    way.push(on(-32), on(-24), on(-16));
  }
  way.push({ x, z: s * -8.5 + bridge.z }, { x, z: s * 8.5 + bridge.z }, on(16), on(26));
  const wx = side * GIANT_DUTY.at, goal = castle === 1 ? 0 : -150, wz = goal + (castle === 1 ? -GIANT_DUTY.face : GIANT_DUTY.face);
  if (route === "centre") way.push(on(38));
  else way.push(on(34), { x: side * 24, z: s * 45 + MID_Z });
  way.push({ x: wx + side * 1.5, z: s * 50 + MID_Z });
  const yaw = castle === 1 ? 0 : PI, inz = goal - s * GIANT_DUTY.inside, kx = side * GIANT_DUTY.keepAt;
  return {
    from: { ...put(-28, -100), yaw },
    way,
    wall: { x: wx, z: wz, yaw },
    yard: [{ x: wx, z: inz }, { x: kx, z: goal - s * GIANT_DUTY.yard }],
    keep: { x: 0, z: goal + s * (CASTLE_SHAPE.keepZ - CASTLE_SHAPE.keepHalf), yaw },
  };
}
