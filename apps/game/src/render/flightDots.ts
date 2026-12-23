// The dots of the aim's flight: one every `spacing` metres, and never nearer to
// the last one in the gunner's eye than `gap` (an angle, for a dot's size on
// screen is an angle too). A flight seen end on is then a few clear dots, not a
// black cord hung over the very stones being aimed at. Pure, so Node can test it.

/** How finely the flight is walked (m): far under a dot's own size at any distance it is seen from. */
const STRIDE = 0.25;

export interface Eye {
  x: number;
  y: number;
  z: number;
}

/**
 * Lay the dots along a path (x, y, z each point) into `out` (x, y, z and the way flown so far, each dot).
 * The dots slide along with the aim and do not hop, since each stands exactly where the spacing or the gap is met.
 * Returns how many there are and the length of the whole flight.
 */
export function layDots(points: Float32Array, eye: Eye, spacing: number, gap: number, out: Float32Array, max: number): { n: number; length: number } {
  const np = Math.floor(points.length / 3);
  let n = 0, way = 0;
  if (np < 2) return { n, length: 0 };
  // The last dot: how far along the flight it stands, and where it is seen (a unit vector from the eye).
  let at = 0, lx = 0, ly = 0, lz = 0;
  const cosGap = Math.cos(gap);
  const put = (x: number, y: number, z: number, s: number) => {
    const o = n * 4;
    out[o] = x;
    out[o + 1] = y;
    out[o + 2] = z;
    out[o + 3] = s;
    n++;
    at = s;
    lx = x - eye.x;
    ly = y - eye.y;
    lz = z - eye.z;
    const l = Math.hypot(lx, ly, lz) || 1;
    lx /= l;
    ly /= l;
    lz /= l;
  };
  /** The cosine of the angle between the last dot and a point, seen from the eye. */
  const cosTo = (x: number, y: number, z: number) => {
    const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
    return (dx * lx + dy * ly + dz * lz) / (Math.hypot(dx, dy, dz) || 1);
  };
  put(points[0], points[1], points[2], 0);
  let before = 1;
  for (let i = 1; i < np; i++) {
    const ax = points[i * 3 - 3], ay = points[i * 3 - 2], az = points[i * 3 - 1];
    const bx = points[i * 3], by = points[i * 3 + 1], bz = points[i * 3 + 2];
    const seg = Math.hypot(bx - ax, by - ay, bz - az);
    if (seg > 0 && n < max) {
      const steps = Math.max(1, Math.ceil(seg / STRIDE));
      let f0 = 0;
      for (let k = 1; k <= steps && n < max; k++) {
        const f1 = k / steps;
        // More than one dot may stand within one stride of a flight that starts at the eye's side.
        for (let guard = 0; guard < 4 && n < max; guard++) {
          const now = cosTo(ax + (bx - ax) * f1, ay + (by - ay) * f1, az + (bz - az) * f1);
          const s1 = way + seg * f1;
          if (s1 - at < spacing || now > cosGap) {
            before = now;
            break;
          }
          // Where in the stride both came true.
          const byWay = (at + spacing - way) / seg;
          const byEye = before > cosGap && before !== now ? f0 + (f1 - f0) * ((before - cosGap) / (before - now)) : f0;
          const f = Math.min(f1, Math.max(f0, byWay, byEye));
          put(ax + (bx - ax) * f, ay + (by - ay) * f, az + (bz - az) * f, way + seg * f);
          before = 1;
        }
        f0 = f1;
      }
    }
    way += seg;
  }
  return { n, length: way };
}
