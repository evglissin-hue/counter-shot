// The shot camera, once it has flown with a shot (December 28, the owner:
// "sometimes after a shot, when you are watching the flight, you get stuck a
// bit"). It used to stop dead thirty metres short of the target, stand there
// until the shell burst, look at the burst for close to three seconds without
// moving, and let go of the gun for none of the keys that turn it. So:
//
// - It never stops dead: it runs on along its way, slower and slower, and then
//   goes on round what it is looking at for as long as it looks.
// - It looks for as long as stones fall, and no longer (LOOKS).
// - Whoever wants his gun has it: any key of the gun's takes him back at once,
//   whatever the shot is doing, and so does the mouse once the shot is down.
//
// Pure, on the page's clock: nothing here touches a match.

export interface Place {
  x: number;
  y: number;
  z: number;
}

/** How long it goes on looking (ms): at a shell's burst, at what a great stone brings down, at where a ball struck, at any of them in slow motion, and after a shot that was lost sight of. */
export const LOOKS = { shell: 1700, stone: 2600, ball: 1150, slow: 2900, lost: 450 } as const;

/** The fastest it runs on (m/s), how quickly that wears off (share a second), and how near it comes to what it looks at (m). */
const TOP = 34, WEARS = 4.2, NEAR = 15;
/** Then it goes round it (rad/s), a little up and away (m/s). */
const ROUND = 0.075, BACK = 0.7, UP = 0.55;

/** A camera that was moved by something and is then left to itself. */
export class Glide {
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private left = 0;

  constructor(
    public x: number,
    public y: number,
    public z: number,
  ) {}

  /** It is moved with the shot: here it is, `dt` seconds after the last time. */
  to(x: number, y: number, z: number, dt: number) {
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 14);
      this.vx += ((x - this.x) / dt - this.vx) * k;
      this.vy += ((y - this.y) / dt - this.vy) * k;
      this.vz += ((z - this.z) / dt - this.vz) * k;
    }
    this.x = x;
    this.y = y;
    this.z = z;
    this.left = 0;
  }

  /** How fast it goes (m/s). */
  get speed(): number {
    return Math.hypot(this.vx, this.vy, this.vz);
  }

  /** It is left to itself for `dt` seconds more, looking at `at`. */
  run(dt: number, at: Place) {
    const s = this.speed;
    if (this.left === 0 && s > TOP) {
      this.vx *= TOP / s;
      this.vy *= TOP / s;
      this.vz *= TOP / s;
    }
    this.left += dt;
    let dx = this.x - at.x, dz = this.z - at.z;
    const dy = this.y - at.y, d = Math.hypot(dx, dy, dz) || 1;
    // What of its way leads towards the thing gives out as it comes near.
    const towards = -(this.vx * dx + this.vy * dy + this.vz * dz) / d, room = Math.max(0, Math.min(1, (d - NEAR) / 9));
    if (towards > 0 && room < 1) {
      const off = (towards * (1 - room)) / d;
      this.vx += dx * off;
      this.vy += dy * off;
      this.vz += dz * off;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.z += this.vz * dt;
    const k = Math.exp(-dt * WEARS);
    this.vx *= k;
    this.vy *= k;
    this.vz *= k;
    // ... and round it, more as the way it had wears off.
    const on = 1 - Math.exp(-this.left * 3), a = ROUND * on * dt, c = Math.cos(a), n = Math.sin(a);
    dx = this.x - at.x;
    dz = this.z - at.z;
    const flat = Math.hypot(dx, dz) || 1, out = 1 + (BACK * on * dt) / flat;
    this.x = at.x + (dx * c - dz * n) * out;
    this.z = at.z + (dx * n + dz * c) * out;
    this.y += UP * on * dt;
  }
}

/** Pixels of mouse (or finger) that ask for the gun: with the shot down, and while it is still in the air (a hand that has only just let go of the gun is not asking). */
const MOVED = { down: 45, flying: 320 } as const;

/** Does he want his gun back? `turn`: a key that turns a gun was pressed just now; `moved`: how far the mouse has gone since he fired; `down`: the shot has landed. */
export function wantsGun(p: { fire: boolean; skip: boolean; turn: boolean }, moved: number, down: boolean): boolean {
  return p.fire || p.skip || p.turn || moved > (down ? MOVED.down : MOVED.flying);
}
