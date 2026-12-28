// The blow: what is seen when something strikes, bursts or is fired. One place
// that throws the right handful of stars, strokes, puffs, bits and sparks for
// each, in the voice of what was struck (voices.ts), so that from the other
// castle one look says that it hit, what it hit and how well. Everything that
// falls by chance is drawn from the event's own tick and place, so a battle
// watched again breaks the same. For the eye only.

import * as THREE from "three/webgpu";
import type { WeaponKind } from "@keepfall/content";
import type { Blink } from "./blink";
import { Dice, landing } from "./blood";
import type { BurstName } from "./burstKinds";
import type { Burst } from "./bursts";
import type { Debris } from "./debris";
import type { Shock } from "./shock";
import type { Sparks } from "./sparks";
import type { Stroke, Strokes } from "./strokes";
import { VOICES, blowSize, type Struck, type Voice } from "./voices";

export type Bursts = Record<BurstName, Burst>;

/** What a blow is made of (GameRenderer builds them), and what it asks of the world. */
interface Tools {
  bursts: Bursts;
  strokes: Strokes;
  debris: Debris;
  sparks: Sparks;
  blink: Blink;
  shock: Shock;
  ground: (x: number, z: number) => number;
  /** The flash's light on everything near: where, how strong, its colour, how fast it dies (1/s). */
  light: (x: number, y: number, z: number, level: number, hex: number, decay: number) => void;
}

/** A blow at a point: what it struck, how hard (0..1), the way it was going and the way the face looks. */
export interface Hit {
  x: number;
  y: number;
  z: number;
  of: Struck;
  strength: number;
  way: THREE.Vector3;
  face: THREE.Vector3;
  /** The castle's own tint of its stone. */
  tint?: THREE.Color;
  /** How much bigger than a round shot's the whole of it is (an engine's great stone: 1.6). */
  big?: number;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), WATER = new THREE.Color(0xc4d2d4), SMOKE = new THREE.Color(0xc8c4ba), _c = new THREE.Color(), _t = new THREE.Color();

export class Blows {
  /** The share of strokes and bits that are thrown (a phone draws fewer). */
  share = 1;

  constructor(private readonly t: Tools) {}

  /** A direction about an axis: `off` (0 along it, 1 square to it, more: behind), turned about it by `turn` (radians). Into _d. */
  private about(axis: THREE.Vector3, off: number, turn: number): THREE.Vector3 {
    _a.crossVectors(axis, Math.abs(axis.y) > 0.9 ? _b.set(1, 0, 0) : UP).normalize();
    _b.crossVectors(axis, _a);
    const a = (off * Math.PI) / 2, s = Math.sin(a);
    return _d.copy(axis).multiplyScalar(Math.cos(a)).addScaledVector(_a, Math.cos(turn) * s).addScaledVector(_b, Math.sin(turn) * s);
  }

  /** Bits of a voice's material thrown from a point about an axis: so many, so fast (m/s), so large (1: as the voice has them). */
  private bits(now: number, dice: Dice, v: Voice, x: number, y: number, z: number, axis: THREE.Vector3, many: number, speed: number, large: number, wide: number, tint?: THREE.Color) {
    const B = v.bits;
    for (let i = 0; i < many * this.share; i++) {
      // Many small ones, a few big; the big ones are slower.
      const q = dice.next(), big = q * q * q, s = (B.size[0] + (B.size[1] - B.size[0]) * big) * large;
      const d = this.about(axis, Math.abs(dice.bell()) * wide + dice.next() * 0.25, dice.next() * 6.283);
      const go = speed * (0.25 + dice.next() * 1.05) * (1 - 0.45 * big);
      _v.copy(d).multiplyScalar(go);
      _v.y += 1 + dice.next() * 2.4;
      const px = x + d.x * 0.2 * large, py = y + d.y * 0.2 * large, pz = z + d.z * 0.2 * large;
      const L = landing(px, py, pz, _v.x, _v.y, _v.z, this.t.ground);
      _c.setHex(B.shades[Math.floor(dice.next() * B.shades.length)]);
      if (tint) _c.multiply(tint);
      const f = 0.75 + dice.next() * 0.5;
      this.t.debris.lay(now, px, py, pz, {
        size: [B.shape[0] * s * f, B.shape[1] * s * (0.8 + dice.next() * 0.4), (B.shape[2] * s) / f],
        v: [_v.x, _v.y, _v.z],
        lands: L ? L.t : 9,
        floor: L ? L.y : -1000,
        spring: B.spring * (0.6 + dice.next() * 0.7),
        life: (big > 0.2 ? 9 : 5) + dice.next() * 5,
        colour: _c,
      }, dice.next());
    }
  }

  private sparks(now: number, dice: Dice, x: number, y: number, z: number, axis: THREE.Vector3, many: number, speed: number, heat = 0.92, wide = 0.011) {
    for (let i = 0; i < many; i++) {
      const d = this.about(axis, 0.2 + Math.abs(dice.bell()) * 0.95, dice.next() * 6.283), go = speed * (0.3 + dice.next());
      const vx = d.x * go, vy = d.y * go + 1.5 + dice.next() * 2, vz = d.z * go;
      const L = landing(x, y, z, vx, vy, vz, this.t.ground);
      this.t.sparks.lay(now + dice.next() * 0.03, x, y, z, vx, vy, vz, L ? L.t : 9, L ? L.y : -1000, 0.35 + dice.next() * 0.95, heat * (0.7 + dice.next() * 0.3), wide * (0.7 + dice.next() * 0.7));
    }
  }

  /** Strokes thrown out of a point about an axis: so many, so far (m). */
  private fan(now: number, dice: Dice, x: number, y: number, z: number, axis: THREE.Vector3, many: number, from: number, to: number, s: Omit<Stroke, "way" | "reach" | "wide" | "life">, reach: number, wide: number, life: number) {
    const turn = dice.next() * 6.283;
    many = Math.max(2, Math.round(many * (0.4 + 0.6 * this.share)));
    for (let i = 0; i < many; i++) {
      // Every other one goes near the axis and far, those between lower and shorter.
      const far = i % 2 === 0, off = far ? from + dice.next() * (to - from) * 0.5 : from + (0.45 + dice.next() * 0.55) * (to - from);
      const d = this.about(axis, off, turn + ((i + dice.next() * 0.6) / many) * 6.283), r = reach * (far ? 0.75 + dice.next() * 0.45 : 0.42 + dice.next() * 0.35);
      this.t.strokes.lay(now, x, y, z, { ...s, way: [d.x, d.y, d.z], reach: r, wide: wide * (0.7 + dice.next() * 0.6) * (0.6 + (0.4 * r) / reach), life: life * (0.75 + dice.next() * 0.5) }, dice.next());
    }
  }

  /** Something struck something: a ball a wall, a ball the turf, a stone the ground. */
  strike(now: number, h: Hit, chance: number) {
    const v = VOICES[h.of], T = this.t, s = blowSize(h.strength), k = h.big ?? 1, dice = new Dice(chance), { x, y, z } = h;
    // It sprays back out of the face, leaning a little to the side the shot came to it from.
    const axis = _v.copy(h.face).multiplyScalar(1.25).addScaledVector(h.way, -0.45);
    if (h.of === "earth") axis.set(-h.way.x * 0.1, 1, -h.way.z * 0.1).addScaledVector(h.way, 0.38);
    const ax = axis.normalize().clone();
    const g = T.ground(x, z), px = x + h.face.x * 0.12, py = y + h.face.y * 0.12, pz = z + h.face.z * 0.12;
    // (Turf gives no more than a fleck of light.)
    T.blink.spawn(now, px, py, pz, (s < 0.4 ? s * 0.8 : 0.4 + 0.52 * s) * (h.of === "earth" ? 0.6 : 1) * k, _c.setHex(v.star), 0, dice.next());
    _t.setHex(v.dust);
    if (h.tint) _t.multiply(h.tint);
    T.bursts.puff.spawn(now, px, py, pz, (0.25 + 1.05 * s) * v.puff * k, ax.x * 0.9, ax.y * 0.9, ax.z * 0.9, _t);
    _t.setHex(v.stroke);
    if (h.tint) _t.multiply(h.tint);
    const stroke = { kind: v.as, drag: 9 - 1.5 * s, fall: v.fall, foot: 0.3, colour: _t, wind: 0.2, floor: g - 0.05 };
    this.fan(now, dice, px, py, pz, ax, Math.max(2, Math.round(v.strokes * (0.25 + 0.75 * s))), h.of === "earth" ? 0.1 : 0.3, h.of === "earth" ? 0.62 : 0.95, stroke, v.reach * (0.2 + 0.9 * s) * k, (0.35 + 1.35 * s) * (v.as === "jet" ? 1 : 0.8) * k, v.as === "jet" ? 0.5 + 0.75 * s : 0.4 + 0.45 * s);
    this.bits(now, dice, v, px, py, pz, ax, Math.round(v.many * (s < 0.4 ? s * 0.35 : s) * k), 4 + 8.5 * s, (0.55 + 0.5 * s) * k, 0.85, h.tint);
    if (v.sparks) this.sparks(now, dice, px, py, pz, ax, Math.round(v.sparks * (0.3 + 0.7 * s)), 6 + 9 * s);
    if (!v.veil || s < 0.45 || Math.abs(h.face.y) > 0.6 || y - g < 1.6) return;
    // Dust shaken loose hangs down the face under it, in a few veils one after another.
    _t.setHex(v.dust);
    if (h.tint) _t.multiply(h.tint);
    const sx = h.face.z, sz = -h.face.x, deep = Math.min(y - g, (2.6 + 3.4 * s) * k), n = 3 + Math.round(2 * s * k);
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n - 0.5) * (1.6 + 1.5 * s) * k + dice.bell() * 0.25, out = 0.16 + dice.next() * 0.3;
      T.strokes.lay(now, x + sx * at + h.face.x * out, y + 0.2 - Math.abs(at) * 0.3, z + sz * at + h.face.z * out, {
        kind: "veil", way: [h.face.x * 0.05, -1, h.face.z * 0.05], reach: deep * (0.55 + dice.next() * 0.5), wide: 0.9 + dice.next() * 0.7 + 0.4 * s, life: 1.5 + dice.next() * 1.1, drag: 1.5, fall: 0.7, foot: 0.24, colour: _t, wind: 0.12, floor: g, after: 0.05 + i * 0.05 + dice.next() * 0.12,
      }, dice.next());
    }
  }

  /**
   * Powder goes off: a shell, a keg. A white star, a heart of fire that rolls up into brown smoke, earth thrown in fingers with
   * clods at their ends, a ring of dust along the ground, sparks that skip, and a column that leans off with the wind.
   * `ground`: the height of the ground as it lay before (null: it burst high above it, or against a wall); `of`: what it tore up.
   */
  burst(now: number, x: number, y: number, z: number, r: number, ground: number | null, wet: boolean, of: Struck, tint: THREE.Color | undefined, chance: number) {
    const T = this.t, B = T.bursts, dice = new Dice(chance), v = VOICES[of], k = r / 4.6, g = ground ?? T.ground(x, z);
    T.blink.spawn(now, x, y + 0.4, z, 0.9 + 0.75 * k, _c.setRGB(1, 0.8, 0.5), 3.4, dice.next(), 0.12);
    B.flash.spawn(now, x, y + 0.5, z, r * 0.62, 0, 0.4, 0);
    B.fireball.spawn(now, x, y + 0.9, z, r * 0.33, 0, 1, 0);
    B.fire.spawn(now, x, y + 0.3, z, r * 0.36, 0, 0.55, 0);
    B.smoke.spawn(now, x, y + 0.6, z, r * 0.36, 0, 0.7, 0);
    B.column.spawn(now, x, y + 0.8, z, r * 0.31, 0, 1, 0);
    T.shock.spawn(now, x, y, z, r, wet ? null : ground);
    T.light(x, y + 2.4 + r * 0.4, z, 0.45 + 0.12 * r, 0xffa050, 5);
    const axis = UP.clone();
    this.sparks(now, dice, x, y + 0.4, z, axis, Math.round(22 + 16 * k), 9 + 7 * k, 1, 0.016);
    if (wet) return;
    // (What powder throws is blackened by it.)
    _t.setHex(v.stroke).multiplyScalar(of === "earth" ? 1 : 0.6);
    if (tint) _t.multiply(tint);
    const stroke = { kind: v.as, drag: 6.5, fall: v.fall * 0.8, foot: 0.22, colour: _t, wind: 0.25, floor: g - 0.05 };
    this.fan(now + 0.025, dice, x, y + 0.2, z, axis, 13, 0.08, 0.86, stroke, r * 1.8, r * 0.46, 1.25);
    // A few heavy lumps go up on their own and come down in an arc, shedding earth behind them.
    for (let i = 0; i < 8; i++) {
      const w = this.about(axis, 0.2 + dice.next() * 0.5, ((i + dice.next() * 0.7) / 8) * 6.283), go = (9 + dice.next() * 7) * (0.7 + 0.3 * k);
      T.strokes.lay(now, x, y + 0.3, z, { ...stroke, way: [w.x, w.y, w.z], reach: go / 0.4, wide: 0.5 + dice.next() * 0.6 * k, life: 1.1 + dice.next() * 0.6, drag: 0.4, fall: 12, foot: 0.93 }, dice.next());
    }
    this.bits(now, dice, v, x, y + 0.4, z, axis, Math.round(96 * Math.min(1.1, k)), 6 + 6.5 * k, 1.05 + 0.3 * k, 0.8, tint);
    if (ground === null) return;
    _t.setHex(v.dust).multiplyScalar(1.5);
    B.skirt.spawn(now, x, g + 0.25, z, r * 0.27, 0, 0.04, 0);
  }

  /** Something falls into the stream, `size` as splashes.ts has it (0.1 a pellet, 1 a ball, 2.6 a shell going off in it): a column that stands and falls back, a crown round its foot, a second thin spout where the water closes, and rings. */
  water(now: number, x: number, y: number, z: number, size: number) {
    const T = this.t, dice = new Dice((((x * 13.7 + z * 7.3) % 1) + 1) % 1), s = Math.min(2.6, size);
    const part = (off: number, reach: number, wide: number, life: number, after = 0) => {
      const w = this.about(UP, off, dice.next() * 6.283);
      T.strokes.lay(now, x + w.x * 0.2, y, z + w.z * 0.2, { kind: "jet", way: [w.x, w.y, w.z], reach, wide, life, drag: 5, fall: 9.8, foot: 0.05, colour: WATER, wet: 0.8, wind: 0.15, floor: y - 0.05, after }, dice.next());
    };
    const high = 0.7 + 4.4 * s;
    for (let i = 0; i < (s < 0.3 ? 1 : 4); i++) part(dice.next() * 0.09, high * (0.7 + dice.next() * 0.5), 0.3 + 0.75 * s, 0.55 + 0.32 * s);
    if (s < 0.3) return;
    for (let i = 0; i < 7; i++) part(0.34 + dice.next() * 0.26, high * (0.34 + dice.next() * 0.2), 0.3 + 0.6 * s, 0.5 + 0.25 * s);
    part(0.03, high * 0.55, 0.24 + 0.3 * s, 0.8, 0.28 + 0.08 * s);
    T.shock.ripple(now, x, y + 0.02, z, 0.7 + 0.75 * s);
  }

  /** A fire shell breaks: more flame than blast, and burning pitch flung all round. */
  flare(now: number, x: number, y: number, z: number, reach: number, chance: number) {
    const T = this.t, B = T.bursts, dice = new Dice(chance);
    T.blink.spawn(now, x, y + 0.3, z, 0.8, _c.setRGB(1, 0.75, 0.4), 2.8, dice.next(), 0.11);
    B.flash.spawn(now, x, y + 0.3, z, reach * 0.4, 0, 0.4, 0);
    B.fireball.spawn(now, x, y + 0.4, z, reach * 0.26, 0, 0.8, 0);
    B.fire.spawn(now, x, y + 0.2, z, reach * 0.36, 0, 0.7, 0);
    B.pitch.spawn(now, x, y + 0.4, z, 1, 0, 0.75, 0);
    B.pyre.spawn(now, x, y + 0.8, z, 1.1, 0, 1, 0);
    // Tongues of it lick out low over what it broke on.
    for (let i = 0; i < 7; i++) {
      const w = this.about(UP, 0.35 + dice.next() * 0.5, ((i + dice.next() * 0.7) / 7) * 6.283);
      T.strokes.lay(now, x, y + 0.2, z, { kind: "tongue", way: [w.x, w.y, w.z], reach: reach * (0.55 + dice.next() * 0.4), wide: 0.8 + dice.next() * 0.6, life: 0.3 + dice.next() * 0.25, drag: 9, fall: -2, foot: 0.3, colour: _c, heat: 1.8 }, dice.next());
    }
    T.light(x, y + 1.8, z, 0.8, 0xff8a3a, 4);
  }

  /** A musket: a lick of fire and a rag of white smoke, gone with the next breath of wind. */
  musket(now: number, x: number, y: number, z: number, dx: number, dz: number, chance: number) {
    const T = this.t, dice = new Dice(chance), way = [dx, 0.05, dz] as const;
    T.strokes.lay(now, x, y, z, { kind: "tongue", way, reach: 0.75, wide: 0.3, life: 0.07, drag: 26, fall: -1, foot: 0.1, colour: SMOKE, heat: 2.4 }, dice.next());
    for (let i = 0; i < 2; i++) T.strokes.lay(now, x, y, z, { kind: "brush", way: [dx + dice.bell() * 0.2, 0.08 + dice.next() * 0.12, dz + dice.bell() * 0.2], reach: 0.9 + i * 0.6, wide: 0.42 + i * 0.2, life: 0.7 + dice.next() * 0.5, drag: 7, fall: -0.7, foot: 0.4, colour: SMOKE, wind: 0.6 }, dice.next());
  }

  /** A gun goes off at its muzzle `p` along `d`: its tongue of fire, its ring, its smoke and the dust it shakes from the floor. */
  gun(now: number, kind: WeaponKind, p: THREE.Vector3, d: THREE.Vector3, chance: number) {
    const G = GUNS[kind];
    if (!G) return;
    const T = this.t, B = T.bursts, dice = new Dice(chance);
    const at = (m: number) => _v.copy(p).addScaledVector(d, m);
    let q = at(0.25);
    T.blink.spawn(now, q.x, q.y, q.z, G.star, _c.setRGB(1, 0.8, 0.5), 2.2, dice.next(), 0.06);
    B.flash.spawn(now, q.x, q.y, q.z, 0.55 * G.fire, d.x, d.y, d.z);
    for (let i = 0; i < G.tongues; i++) {
      const w = this.about(d, i === 0 ? 0.03 : 0.12 + dice.next() * G.splay, dice.next() * 6.283), far = i === 0 ? 1 : 0.45 + dice.next() * 0.35;
      T.strokes.lay(now, p.x, p.y, p.z, { kind: "tongue", way: [w.x, w.y, w.z], reach: G.fire * 2.9 * far, wide: G.fire * 1.25 * (0.6 + 0.4 * far), life: 0.1 + 0.05 * dice.next(), drag: 24, fall: -1, foot: 0.12, colour: _c, heat: 2.7 }, dice.next());
    }
    q = at(0.4);
    B.muzzleSmoke.spawn(now, q.x, q.y, q.z, G.smoke, d.x, d.y + 0.03, d.z);
    q = at(1.3);
    B.bank.spawn(now, q.x, q.y + 0.1, q.z, G.bank, d.x, d.y * 0.6 + 0.12, d.z);
    if (G.wreath) {
      q = at(0.5);
      B.wreath.spawn(now, q.x, q.y, q.z, G.wreath, d.x, d.y, d.z);
    }
    q = at(0.3);
    this.sparks(now, dice, q.x, q.y, q.z, d, G.sparks, 13, 0.95, 0.009);
    if (!G.dust) return;
    // The great gun beats the ground under its mouth: a ring of dust runs out along it.
    const floor = T.ground(p.x, p.z);
    T.shock.spawn(now, p.x, floor + 0.3, p.z, G.dust, floor);
    B.skirt.spawn(now, p.x, floor + 0.25, p.z, G.dust * 0.3, 0, 0.04, 0);
    for (let k = 0; k < 14; k++) {
      const a = ((k + dice.next() * 0.6) / 14) * Math.PI * 2;
      B.ring.spawn(now, p.x + Math.cos(a) * 1.4, floor + 0.1, p.z + Math.sin(a) * 1.4, 2.1, Math.cos(a), 0.22, Math.sin(a));
    }
  }
}

/** Each gun's own voice: its star, how long its fire is, how many tongues and how far apart they stand, its smoke, bank and ring, and the sparks of its wad. */
const GUNS: Partial<Record<WeaponKind, { star: number; fire: number; tongues: number; splay: number; smoke: number; bank: number; wreath: number; sparks: number; dust?: number }>> = {
  // One long tongue and a clean ring.
  longGun: { star: 0.5, fire: 1.15, tongues: 3, splay: 0.16, smoke: 1.05, bank: 1, wreath: 1, sparks: 12 },
  // Wider and dirtier: two balls and a chain come out of it.
  chainShot: { star: 0.52, fire: 1, tongues: 5, splay: 0.42, smoke: 1.1, bank: 1.1, wreath: 0, sparks: 18 },
  // A fat short blast that stands straight up out of its pit.
  mortar: { star: 0.6, fire: 0.95, tongues: 4, splay: 0.3, smoke: 1.15, bank: 0.95, wreath: 1.25, sparks: 16 },
  // The great gun: two and a half long guns at once, and the dust goes out along the ground.
  bombard: { star: 1.25, fire: 2.85, tongues: 7, splay: 0.22, smoke: 2.6, bank: 2.5, wreath: 2.4, sparks: 30, dust: 6.5 },
  // A spit of fire and a scatter of sparks, gone at once.
  swivel: { star: 0.3, fire: 0.5, tongues: 4, splay: 0.5, smoke: 0.55, bank: 0.35, wreath: 0, sparks: 14 },
};
