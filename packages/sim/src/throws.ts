// Where an engine's throw comes down, worked out beforehand (phase 5): from the
// table of what each weight and winding gives (content THROWS) and the flight
// everything else flies. For the page's scale and its line on the ground, and
// for a gunner who is not a person. Deterministic arithmetic only.

import { foreOf, isEngine, THROWS, weaponOf, type Emplacement, type EngineKind } from "@keepfall/content";
import { dsqrt } from "@keepfall/core";
import { G } from "./ballistics";
import { DT, flightCoef, flightDv } from "./flight";
import { yawTowards } from "./gunnery";

/** How the stone leaves the machine for a charge of 0 to 1, let go at its best: its height and place along (m), its speed up and along (m/s), and the ticks from the pin. */
export function leaves(kind: EngineKind, charge: number): { y: number; z: number; vy: number; vz: number; ticks: number } {
  const T = THROWS[kind], c = (charge < 0 ? 0 : charge > 1 ? 1 : charge) * (T.length - 1);
  const i = c >= T.length - 1 ? T.length - 2 : Math.floor(c), f = c - i, a = T[i], b = T[i + 1];
  const mix = (k: number) => a[k] + (b[k] - a[k]) * f;
  return { y: mix(0), z: mix(1), vy: mix(2), vz: mix(3), ticks: mix(4) };
}

/** Longest flight considered (s). */
const MOST = 14;

/** Fly it in still air until it is `below` metres under the foot of the machine: how far out that is (m from the slot's middle) and the seconds it took; with `past`, its height as it passes that far out instead (null: it came down before). */
function fly(e: Emplacement, kind: EngineKind, charge: number, below: number, past?: number): { far: number; time: number; y: number } | null {
  const l = leaves(kind, charge), coef = flightCoef(weaponOf(e).projectile);
  const v: [number, number, number] = [0, l.vy, l.vz], dv: [number, number, number] = [0, 0, 0];
  let y = l.y, z = l.z + foreOf(kind);
  for (let i = 1; i <= MOST * 60; i++) {
    flightDv(v, null, 0, 0, coef, dv);
    v[1] += dv[1] - G * coef.gravity * DT;
    v[2] += dv[2];
    const y0 = y, z0 = z;
    y += v[1] * DT;
    z += v[2] * DT;
    if (past !== undefined) {
      if (z >= past) {
        const f = (past - z0) / (z - z0);
        return { far: past, time: (i - 1 + f) * DT, y: y0 + (y - y0) * f };
      }
      if (y < -30) return null;
    } else if (y <= below) {
      const f = (y0 - below) / (y0 - y + 1e-9);
      return { far: z0 + (z - z0) * f, time: (i - 1 + f) * DT, y: below };
    }
  }
  return null;
}

/** How far a charge throws in still air onto ground `under` metres below the machine's foot (m from the slot's middle), and how long it is in the air. */
export function throwRange(e: Emplacement, charge: number, under = 0): { far: number; time: number } {
  return (isEngine(e.weapon) ? fly(e, e.weapon, charge, -under) : null) ?? { far: 0, time: 0 };
}

/** The charge that throws `metres` out onto ground `under` metres below the machine's foot (held to what the machine can do). */
export function chargeOver(e: Emplacement, metres: number, under = 0): number {
  let lo = 0, hi = 1;
  if (throwRange(e, 0, under).far >= metres) return 0;
  if (throwRange(e, 1, under).far <= metres) return 1;
  for (let k = 0; k < 16; k++) {
    const mid = (lo + hi) / 2;
    if (throwRange(e, mid, under).far < metres) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The bearing and charge that bring what an engine throws down on (x, y, z) in still air, and how long after the pin is pulled that is (s); null out of its reach. `floor` is what it stands on. */
export function throwAt(e: Emplacement, floor: number, x: number, y: number, z: number): { yaw: number; charge: number; time: number } | null {
  if (!isEngine(e.weapon)) return null;
  const yaw = yawTowards(e, x, z);
  if (yaw === null) return null;
  const dx = x - e.x, dz = z - e.z, dist = dsqrt(dx * dx + dz * dz), up = y - floor;
  const over = (c: number) => {
    const f = fly(e, e.weapon as EngineKind, c, 0, dist);
    return f !== null && f.y >= up;
  };
  if (over(0) || !over(1)) return null;
  let lo = 0, hi = 1;
  for (let k = 0; k < 18; k++) {
    const mid = (lo + hi) / 2;
    if (over(mid)) hi = mid;
    else lo = mid;
  }
  const f = fly(e, e.weapon, hi, 0, dist);
  return { yaw, charge: hi, time: (f ? f.time : 0) + leaves(e.weapon, hi).ticks / 60 };
}
