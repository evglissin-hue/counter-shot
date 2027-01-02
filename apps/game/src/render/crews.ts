// A crew at every gun (look round L1): men at their work, drawn so a reload can be read without the bar. They are the
// household's men (milestone 3.6): the gunner in his side's coat and a hat, with the match, and his mate in shirt
// sleeves, leather and a cap; the staff (sponge one end, rammer the other) and the linstock are thin poles, the match a
// small glow. What each man does is `crewLogic`'s (a pure function of the gun's stage, carriage and shot age); this file
// stands him up in it (figurePose.ts: his steps from place to place, his back, where he looks, what his hands close on)
// and adds him to the page's men (figureModel.ts), who are all drawn together. It keeps no state of its own, so a
// keyframe needs no part for it.

import * as THREE from "three/webgpu";
import { vertexColor } from "three/tsl";
import { isBolt, isEngine, isLine } from "@keepfall/content";
import { CREW_STRIDE } from "@keepfall/sim";
import { GUNNER, MATE, dressMan, newDress, type Dress } from "./figureDress";
import type { Figures } from "./figureModel";
import {
  POSE_N,
  P_ANK_L,
  P_ANK_R,
  P_CHE_A,
  P_CURL_L,
  P_CURL_R,
  P_FOOT_L,
  P_FOOT_R,
  P_GRIP_L,
  P_GRIP_R,
  P_HAND_L,
  P_HAND_R,
  P_HEAD_A,
  P_PEL,
  P_PEL_A,
  P_POLE_L,
  P_POLE_R,
  P_SCALE,
  P_SHRUG_L,
  P_SHRUG_R,
  P_SKIRT,
  P_TOR_A,
  Skeleton,
  XF_N,
} from "./figurePose";
import { MAN } from "./figureShapes";
import { applyCloudShadow } from "./clouds";
import { mergeGeometries } from "./geometry";
import { glowGeometry, glowMaterial } from "./gunModel";
import { markInstances, sharedCapacity } from "./instancing";
import { newCrewInfo, type CrewInfo, type Guns } from "./guns";
import { CREW_MEN, HIDE_NEAR, LINSTOCK, LINSTOCK_TOOL, NO_CARRY, NO_TOOL, POLE, SHELL, STAFF, CARTRIDGE, headOf, liftOf, newCrewGun, newFigures, poseCrew, type CrewGun, type Figure, type HaulView } from "./crewLogic";
import { breadthOf, cheering, hash01, sizeOf, stepAt, type Rig, type Step } from "./minionRig";
import { TEAM_NATION, TEAM_RGB, livery } from "./teams";

/** Figures drawn at most: nine guns a castle, of two men. */
export const MAX_GUNS = 18;
export const MAX_MEN = MAX_GUNS * CREW_MEN;
/** Share of the gun's turn the crew's frame follows (the platform does not turn, so they turn only a little with the gun). */
export const FRAME_FOLLOW = 0.3;

const POLE_COLOR = 0x8a6e4a;
const SPONGE_COLOR = 0x8a8068;
const IRON = 0x2f2f2d;
const BAG = 0xb7a98a;
/** The crews' men have looks of their own, apart from the ids of the men on the field. */
const LOOKS = 40000;

const _c = new THREE.Color();
const lin = (hex: number): [number, number, number] => {
  _c.setHex(hex);
  return [_c.r, _c.g, _c.b];
};

type V3 = [number, number, number];
const v3 = (): V3 => [0, 0, 0];

/** Which team's castle a gun stands in: the castle at z = 0 is team 0, the one at z = -150 team 1. */
export function teamOfGun(z: number): number {
  return z < -75 ? 1 : 0;
}

/** The crew's frame yaw: the rest aim, followed a little by the gun's turn. */
export function crewYaw(baseYaw: number, yaw: number): number {
  return baseYaw + (yaw - baseYaw) * FRAME_FOLLOW;
}

// Scratch.
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();
const _y = new THREE.Vector3(0, 1, 0);
const _one = new THREE.Vector3(1, 1, 1);
const _id = new THREE.Quaternion();
const _step: Step = { z: 0, y: 0, pitch: 0 };

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class Crews {
  readonly root = new THREE.Group();
  /** Time spent posing and drawing (ms, smoothed), for the report and the HUD. */
  cost = 0;
  /** Men drawn this frame. */
  men = 0;
  /** 5.5: what a harpoon's crew have on their hands (springs.ts; set by the renderer). */
  hauls: (id: number) => HaulView | null = () => null;
  private staff: THREE.InstancedMesh;
  private linstock: THREE.InstancedMesh;
  private glow: THREE.InstancedMesh;
  private bag: THREE.InstancedMesh;
  private shot: THREE.InstancedMesh;
  private mats: THREE.Material[] = [];
  private info: CrewInfo = newCrewInfo();
  private gun: CrewGun = newCrewGun();
  private figs: Figure[] = newFigures(CREW_MEN);
  private nStaff = 0;
  private nLin = 0;
  private nBag = 0;
  private nShot = 0;
  private now = 0;
  private camQ = new THREE.Quaternion();
  private readonly skeleton = new Skeleton(MAN);
  private readonly P = new Float32Array(POSE_N);
  private readonly X = new Float32Array(XF_N);
  private dresses = new Map<number, Dress>();
  private dressedIn = "";
  private ph = v3();
  private pb = v3();
  private readonly head = v3();

  /** `figures`: the men of the page, which the crews join each frame; `rig`: the men on the field, whose cheers they take up. */
  constructor(private readonly figures: Figures, private readonly rig: Rig) {
    this.root.name = "crews";
    const tool = new THREE.MeshStandardNodeMaterial();
    applyCloudShadow(tool);
    tool.name = "crew-tool";
    tool.roughness = 0.85;
    tool.colorNode = vertexColor();
    const iron = new THREE.MeshStandardNodeMaterial();
    applyCloudShadow(iron);
    iron.name = "crew-iron";
    iron.color = new THREE.Color(IRON);
    iron.metalness = 0.55;
    iron.roughness = 0.5;
    this.mats.push(tool, iron);
    const mk = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, n: number) => {
      // Room past one uniform block, so the things on one material share its programs (see instancing.ts).
      const m = new THREE.InstancedMesh(geo, mat, sharedCapacity(n));
      m.name = name;
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      this.root.add(m);
      return m;
    };
    // The staff: from its head (local y 0) to its butt (y = POLE): a drum of sponge or rammer at the head end.
    const shaft = new THREE.CylinderGeometry(0.026, 0.03, POLE, 6, 1);
    shaft.deleteAttribute("uv");
    shaft.translate(0, POLE / 2, 0);
    const drum = new THREE.CylinderGeometry(0.085, 0.085, 0.2, 10, 1);
    drum.deleteAttribute("uv");
    drum.translate(0, 0.1, 0);
    paintGeo(shaft, lin(POLE_COLOR));
    paintGeo(drum, lin(SPONGE_COLOR));
    this.staff = mk("crew-staff", mergeGeometries([shaft, drum]), tool, MAX_MEN);
    // The linstock: a pole from its burning tip (y 0) to its butt, a forked head.
    const lp = new THREE.CylinderGeometry(0.017, 0.02, LINSTOCK, 5, 1);
    lp.deleteAttribute("uv");
    lp.translate(0, LINSTOCK / 2, 0);
    const prong = (sx: number) => {
      const g = new THREE.CylinderGeometry(0.008, 0.01, 0.16, 4, 1);
      g.deleteAttribute("uv");
      g.rotateZ(sx * 0.35);
      g.translate(sx * 0.03, 0.06, 0);
      return g;
    };
    const lg = mergeGeometries([lp, prong(1), prong(-1)]);
    paintGeo(lg, lin(POLE_COLOR));
    this.linstock = mk("crew-linstock", lg, tool, MAX_GUNS);
    // The match's glow (the guns' own look: a bead and a camera facing glow).
    const glowMat = glowMaterial();
    this.mats.push(glowMat);
    this.glow = new THREE.InstancedMesh(glowGeometry(), glowMat, MAX_GUNS);
    this.glow.name = "crew-match-glow";
    this.glow.count = 0;
    this.glow.frustumCulled = false;
    this.glow.renderOrder = 3;
    this.root.add(this.glow);
    // A cartridge (a cloth bag), a ball and a shell (iron: one sphere, the shell scaled up).
    const bagGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.3, 8, 1);
    bagGeo.deleteAttribute("uv");
    bagGeo.rotateX(Math.PI / 2);
    paintGeo(bagGeo, lin(BAG));
    this.bag = mk("crew-cartridge", bagGeo, tool, MAX_GUNS);
    const ball = new THREE.SphereGeometry(0.085, 10, 8);
    ball.deleteAttribute("uv");
    this.shot = mk("crew-shot", ball, iron, MAX_GUNS * 2);
    this.root.visible = true;
  }

  /**
   * A frame: pose and draw every crew from its gun and from the household's report of how many men stand at it (`counts`,
   * CREW_STRIDE numbers per emplacement, men first; null in the Practice range, where every gun has two). `camera` is the
   * view's (a man whose head comes within HIDE_NEAR of it is not drawn); `now` is the renderer's own clock.
   */
  update(guns: Guns, now: number, camera: THREE.Camera, counts: Int8Array | null = null) {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const cam = camera.position;
    this.camQ.copy(camera.quaternion);
    this.now = now;
    this.men = 0;
    this.nStaff = 0;
    this.nLin = 0;
    this.nBag = 0;
    this.nShot = 0;
    const wear = livery();
    if (wear !== this.dressedIn) this.dresses.clear();
    this.dressedIn = wear;
    const n = Math.min(MAX_GUNS, guns.count());
    for (let k = 0; k < n; k++) {
      const id = guns.idAt(k);
      const info = this.info;
      const reported = counts ? (counts[id * CREW_STRIDE] ?? 0) : -1;
      if (!guns.crewInfo(id, info, reported)) continue;
      const g = this.gun;
      // (An engine turns with everything its crew work at; so do the machines of rope and spring.)
      const yawC = isEngine(info.kind) || isBolt(info.kind) || isLine(info.kind) ? info.yaw : crewYaw(info.baseYaw, info.yaw);
      g.kind = info.kind;
      g.stage = info.stage;
      g.slide = info.slide;
      g.age = info.age;
      g.pitch = info.pitch;
      g.barrel = info.barrel;
      g.drop = info.y - info.floorY;
      g.lift = liftOf(info.kind, g.drop);
      g.turn = info.yaw - yawC;
      g.propTurn = info.baseYaw - yawC;
      g.ridden = info.ridden;
      g.men = info.men;
      g.edge = info.edge;
      g.haul = this.hauls(id);
      const men = poseCrew(g, this.figs);
      const team = teamOfGun(info.z);
      const cy = Math.cos(yawC), sy = Math.sin(yawC);
      for (let i = 0; i < men && this.men < MAX_MEN; i++) this.drawMan(this.figs[i], id * CREW_MEN + i, i, team, info, cy, sy, yawC, cam);
    }
    if (this.men) this.figures.flush();
    this.staff.count = this.nStaff;
    this.linstock.count = this.nLin;
    this.glow.count = this.nLin;
    this.bag.count = this.nBag;
    this.shot.count = this.nShot;
    for (const m of [this.staff, this.linstock, this.glow, this.bag, this.shot]) markInstances(m);
    if (typeof performance !== "undefined") this.cost += (performance.now() - t0 - this.cost) * 0.1;
  }

  /** A gun-frame point (x, y from the floor, z) into the world, with the crew's frame turned `yaw`. */
  private world(o: V3, p: V3, g: CrewInfo, cy: number, sy: number) {
    o[0] = g.x + p[0] * cy + p[2] * sy;
    o[1] = g.floorY + p[1];
    o[2] = g.z - p[0] * sy + p[2] * cy;
  }

  private drawMan(f: Figure, id: number, seat: number, team: number, g: CrewInfo, cy: number, sy: number, yawC: number, cam: THREE.Vector3) {
    // Hide a man whose head comes near the camera.
    headOf(f, this.head);
    this.world(this.ph, this.head, g, cy, sy);
    const dx = this.ph[0] - cam.x, dy = this.ph[1] - cam.y, dz = this.ph[2] - cam.z;
    if (dx * dx + dy * dy + dz * dz < HIDE_NEAR * HIDE_NEAR) return;
    this.men++;
    const look = LOOKS + id;
    // (Nobody at a gun is so tall, or so short, that he cannot reach what he works at.)
    const people = TEAM_NATION[team & 1], trade = seat ? MATE : GUNNER, size = 0.4 + 0.6 * sizeOf(look, trade, people);
    this.skeleton.broad = breadthOf(look, trade, people);
    this.pose(f, look, size, cheering(this.rig.time - this.rig.cheerAt[team ? 1 : 0], look) * (1 - f.pace));
    this.P[P_SCALE] = size;
    this.skeleton.solve(this.P, 0, g.x + f.px * cy + f.pz * sy, g.floorY + f.py, g.z - f.px * sy + f.pz * cy, yawC + f.face, this.X, 0);
    let d = this.dresses.get(look + team * 1e6);
    if (!d) this.dresses.set(look + team * 1e6, (d = dressMan(look, trade, TEAM_RGB[team & 1], newDress(), people)));
    this.figures.add(this.X, 0, d, 0, null);
    this.tools(f, g, cy, sy);
  }

  /** A man's pose from what the drill says of him: his steps, his back, where he looks, and what his hands are at; `cheer`: how far he is carried away by good news. */
  private pose(f: Figure, id: number, size: number, cheer: number) {
    const P = this.P, t = this.now, h = hash01(id, 3), h2 = hash01(id, 5);
    P.fill(0);
    const c = Math.cos(f.face), s = Math.sin(f.face);
    // Which way he goes, in his own frame; he may well walk backwards or crabwise with his eyes on his work.
    const wx = Math.sin(f.way) * c - Math.cos(f.way) * s, wz = Math.sin(f.way) * s + Math.cos(f.way) * c, pace = f.pace, L = Math.max(0.5, f.long) / size;
    const ph = f.strides - Math.floor(f.strides), swing = Math.cos(Math.PI * 2 * ph), list = Math.sin(Math.PI * 2 * ph);
    // Standing he eases from one leg to the other.
    const ease = f.hw || f.stride ? 0 : clamp(Math.sin(t * 0.36 + id) * 3, -1, 1) * (1 - pace) * (1 - f.ears * 0.7);
    const breath = Math.sin(t * 1.6 + id * 1.9), sway = 0.018 * Math.sin(t * 1.3 + id * 1.9) + 0.01 * Math.sin(t * 2.7 + id * 0.7);
    const lean = f.lean + sway + 0.05 * pace + 0.04, half = f.stride / 2;
    let y = MAN.hip + 0.014 - f.crouch - 0.02 * pace - 0.02 * Math.abs(half) - 0.05 * Math.max(0, f.lean) - 0.05 * f.ears;
    // (Hips out over his feet: he reaches.)
    const ox = (f.ox * c - f.oz * s) / size, oz = (f.ox * s + f.oz * c) / size;
    P[P_PEL] = 0.04 * ease + 0.02 * list * pace + ox;
    const pz = -0.16 * Math.sin(Math.max(0, f.lean)) - 0.1 * f.crouch + oz;
    for (const side of [1, -1]) {
      const a = side > 0 ? P_ANK_L : P_ANK_R, k = side > 0 ? P_FOOT_L : P_FOOT_R, slack = Math.max(0, -side * ease);
      const uu = (((ph + (side > 0 ? 0 : 0.5)) % 1) + 1) % 1;
      const back = wz < -0.2;
      stepAt(back ? (((0.62 - uu) % 1) + 1) % 1 : uu, 0.62, L, 0, _step);
      const along = _step.z;
      const x = side * (0.13 + 0.04 * slack), z = side * half + 0.08 * slack + (f.hw ? side * 0.05 : 0);
      P[a] = mix(x, side * 0.09 + wx * (back ? -along : along) * (back ? -1 : 1), pace);
      P[a + 1] = mix(MAN.ankle, _step.y, pace);
      P[a + 2] = mix(z, wz * (back ? -along : along) * (back ? -1 : 1), pace);
      P[k] = mix(0, _step.pitch, pace);
      P[k + 1] = side * (0.18 + 0.25 * slack) * (1 - pace * 0.5) + (f.stride && side < 0 ? -0.35 : 0);
      // No higher than the leg that carries him can reach.
      const lx = P[P_PEL] + side * MAN.hipX - P[a], lz = pz - P[a + 2], r = (MAN.hip - MAN.ankle) * 0.992;
      if (uu < 0.62 || pace < 0.05) y = Math.min(y, P[a + 1] + Math.sqrt(Math.max(0.01, r * r - lx * lx - lz * lz)) + 0.03);
    }
    // His work, in his own frame.
    const mine = (p: V3, o: V3) => {
      const dx = p[0] - f.px, dz = p[2] - f.pz;
      o[0] = (dx * c - dz * s) / size;
      o[1] = (p[1] - f.py) / size;
      o[2] = (dx * s + dz * c) / size;
    };
    const l = this.ph, r = this.pb;
    mine(f.hl, l);
    mine(f.hr, r);
    const to = f.hw ? clamp(Math.atan2((l[0] + r[0]) / 2, Math.max(0.15, (l[2] + r[2]) / 2)), -0.8, 0.8) : 0;
    const hips = (-0.1 * swing * pace + 0.08 * ease) + to * 0.2 + Math.atan2(wx, Math.abs(wz) + 0.4) * 0.35 * pace, chest = 0.12 * swing * pace * (1 - f.hw) - 0.06 * ease + to * 0.55;
    P[P_PEL + 1] = y;
    P[P_PEL + 2] = pz;
    P[P_PEL_A] = hips;
    P[P_PEL_A + 1] = 0.05 * list * pace + 0.07 * ease;
    P[P_PEL_A + 2] = lean * 0.45;
    P[P_TOR_A] = mix(hips, chest, 0.45);
    P[P_TOR_A + 1] = 0.0;
    P[P_TOR_A + 2] = lean * 0.75;
    P[P_CHE_A] = chest;
    P[P_CHE_A + 1] = -0.03 * list * pace - 0.06 * ease;
    P[P_CHE_A + 2] = lean + 0.05 * h + 0.1 * f.ears;
    // Eyes on his work; with nothing in hand, on the gun or the far castle.
    const gaze = 0.35 * Math.sin(t * 0.31 + id * 2.3) * (1 - pace);
    P[P_HEAD_A] = f.hw ? to * 0.9 : gaze + chest * 0.5;
    P[P_HEAD_A + 1] = 0.04 * ease;
    P[P_HEAD_A + 2] = (f.hw ? 0.16 : 0.03) + lean * 0.1 + 0.22 * f.ears + 0.02 * breath;
    P[P_SKIRT] = -0.06 * pace;
    P[P_SHRUG_L] = P[P_SHRUG_R] = 0.004 * breath + 0.045 * f.ears + 0.03 * cheer;
    if (cheer > 0) {
      const hop = Math.max(0, Math.sin(t * 5.4 + id)) * 0.06 * cheer;
      P[P_PEL + 1] += hop;
      P[P_ANK_L + 1] += hop;
      P[P_ANK_R + 1] += hop;
      P[P_HEAD_A + 2] -= 0.28 * cheer;
    }
    // Arms: hanging and swinging, or at the work.
    const w = f.hw, along: V3 = [f.tb[0] - f.ta[0], f.tb[1] - f.ta[1], f.tb[2] - f.ta[2]], shaft = f.tool !== NO_TOOL;
    const ax = along[0] * c - along[2] * s, az = along[0] * s + along[2] * c, al = Math.hypot(ax, along[1], az) || 1;
    for (const side of [1, -1]) {
      const S = this.skeleton;
      S.shoulder(P, side);
      const hi = side > 0 ? P_HAND_L : P_HAND_R, pi = side > 0 ? P_POLE_L : P_POLE_R, gi = side > 0 ? P_GRIP_L : P_GRIP_R, ci = side > 0 ? P_CURL_L : P_CURL_R, p = side > 0 ? l : r;
      const a = -side * swing * 0.38 * pace + 0.08, b = 0.3 + 0.2 * h2, up = MAN.upperArm, fore = MAN.foreArm + 0.055;
      let x = S.rx + side * 0.06, yh = S.ry - Math.cos(a) * up - Math.cos(a + b) * fore, z = S.rz + Math.sin(a) * up + Math.sin(a + b) * fore;
      let px = side * 0.3, py = -Math.sin(a) - 0.1, pzz = -1;
      if (w > 0) {
        x = mix(x, p[0], w);
        yh = mix(yh, p[1], w);
        z = mix(z, p[2], w);
        px = side * 0.8;
        py = -1;
        pzz = -0.3;
      }
      if (f.ears > 0) {
        // Flat hands over his ears, elbows out.
        const e = f.ears, hx = 0.115 * MAN.headSize, hy = MAN.head - MAN.neck;
        x = mix(x, side * (hx + 0.01) + P[P_PEL] * 0.5, e);
        yh = mix(yh, S.ry + (MAN.neck - MAN.shoulder) + hy - 0.02, e);
        z = mix(z, S.rz + 0.05 + 0.1 * e, e);
        px = mix(px, side, e);
        py = mix(py, -0.25, e);
        pzz = mix(pzz, 0.25, e);
      }
      if (cheer > 0 && w < 0.5) {
        // Both fists in the air, up and down.
        const pump = 0.5 + 0.5 * Math.sin(t * 5.4 + id + side * 0.6);
        x = mix(x, S.rx + side * 0.09, cheer);
        yh = mix(yh, S.ry + 0.3 + 0.16 * pump, cheer);
        z = mix(z, S.rz + 0.1, cheer);
        px = mix(px, side, cheer);
        py = mix(py, -0.4, cheer);
        pzz = mix(pzz, 0.1, cheer);
      }
      P[hi] = x;
      P[hi + 1] = yh;
      P[hi + 2] = z;
      P[pi] = px;
      P[pi + 1] = py;
      P[pi + 2] = pzz;
      P[ci] = mix(mix(0.3, shaft ? 0.95 : 0.28, w) * (1 - 0.8 * f.ears), 0.95, w < 0.5 ? cheer : 0);
      if (shaft && w > 0) {
        // Closed on the pole, thumbs towards its butt or its head as his arm comes to it.
        const k = (ax * 0.2 + along[1] + az * 0.4) / al < 0 ? -1 : 1;
        P[gi] = (ax / al) * k;
        P[gi + 1] = (along[1] / al) * k;
        P[gi + 2] = (az / al) * k;
        P[gi + 3] = w;
      } else if (w > 0 && f.carry !== NO_CARRY) {
        // Two hands about a bag, a ball or a shell: the palms to it.
        P[gi] = 0;
        P[gi + 1] = 0.55;
        P[gi + 2] = 0.83;
        P[gi + 3] = w * 0.8;
      }
    }
  }

  private tools(f: Figure, g: CrewInfo, cy: number, sy: number) {
    const a = this.ph, b = this.pb;
    if (f.tool === STAFF || f.tool === LINSTOCK_TOOL) {
      this.world(a, f.ta, g, cy, sy);
      this.world(b, f.tb, g, cy, sy);
      _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      _q.setFromUnitVectors(_y, _a);
      _p.set(a[0], a[1], a[2]);
      if (f.tool === STAFF) {
        if (this.nStaff < MAX_MEN) this.staff.setMatrixAt(this.nStaff++, _m4.compose(_p, _q, _one));
      } else if (this.nLin < MAX_GUNS) {
        this.linstock.setMatrixAt(this.nLin, _m4.compose(_p, _q, _one));
        // The glow sits at the tip (its quad turned to the camera by `faceCamera`).
        const t = this.now, i = this.nLin;
        const fl = 0.9 + 0.12 * Math.sin(t * 7.3 + i * 1.7) + 0.08 * Math.sin(t * 19.1 + i * 2.1) + 0.05 * Math.sin(t * 41 + i * 3.7);
        this.glow.setMatrixAt(i, _m4.compose(_p, this.camQ, _s.setScalar(fl)));
        this.nLin++;
      }
    }
    if (f.carry !== NO_CARRY) {
      this.world(a, f.cp, g, cy, sy);
      _p.set(a[0], a[1], a[2]);
      if (f.carry === CARTRIDGE) {
        if (this.nBag < MAX_GUNS) {
          _q.setFromAxisAngle(_y, Math.atan2(a[0] - g.x, a[2] - g.z));
          this.bag.setMatrixAt(this.nBag++, _m4.compose(_p, _q, _one));
        }
      } else if (this.nShot < MAX_GUNS * 2) {
        this.shot.setMatrixAt(this.nShot++, _m4.compose(_p, _id, _s.setScalar(f.carry === SHELL ? 2 : 1)));
      }
    }
  }

  dispose() {
    for (const m of [this.staff, this.linstock, this.glow, this.bag, this.shot]) {
      m.geometry.dispose();
      m.dispose();
    }
    for (const m of this.mats) m.dispose();
  }
}

/** Vertex colours for a merged geometry. */
function paintGeo(g: THREE.BufferGeometry, c: [number, number, number]) {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set(c, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
}
