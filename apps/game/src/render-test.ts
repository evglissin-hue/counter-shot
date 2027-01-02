// Test harness for GameRenderer (served at /render-test.html). Drives the
// renderer with fake FrameData: projectiles of every kind, a chain, walking
// minions, two ragdolls, explosions, muzzle flashes, blood, a crater, the aim
// arc, a ghost trail and a landing marker. Not part of the game.
//
// Keys: 1 overview, 2 sight (long gun), 3 follow a ball, 4 sight (mortar),
// q cycles quality, g toggles gore, r resets the world.
// URL: ?cam=overview|sight|follow|mortar &quality=low|medium|high|ultra
//      &shot=1 (hide text) &dt=0.05 (fixed step) ; #webgl forces WebGL2.
//      &hill=1 shows the hill and its great gun, whose holder and lay change by themselves.
//      &scene=rope stages the machines of rope and spring before the Timber Hold (render-rope.ts; __test.rope says what goes on)
//      &scene=anim stages the animation scenes of render-anim.ts instead
//      (&crowd=N adds N marching men for timing). __test.advance() steps
//      the page by hand and __test.sheet() tiles screenshots into a contact
//      sheet; __test.bench() times the minions' update and step without
//      drawing.

import * as THREE from "three/webgpu";
import { ASHWRIGHT_EMPLACEMENTS, GAME_LAYOUT, GIANT_PARTS, HILL_SLOT, LADDER, MATCH_EMPLACEMENTS, SLOTS_PER_CASTLE, hillYaw, Load, MID_Z, PLOTS, valleyHeight, WAGON, WagonBit, WEAPONS, buildLayout, ladderSpots, streamOffset } from "@keepfall/content";
import {
  BIT_CART,
  BIT_STRIDE,
  CartState,
  CHAIN_STRIDE,
  EVENT_STRIDE,
  GIANT_STRIDE,
  EventKind,
  KEG_STRIDE,
  LADDER_STRIDE,
  MINION_PARTS,
  MINION_STRIDE,
  OX_STRIDE,
  PART_STRIDE,
  PLOT_STRIDE,
  PROJECTILE_STRIDE,
  ProjectileKind,
  TERRAIN_GRID,
  WAGON_STRIDE,
  WORKS_STRIDE,
  type FrameData,
  type TerrainPatch,
} from "@keepfall/sim";
import { GameRenderer } from "./render/GameRenderer";
import { AnimScene } from "./render-anim";
import { RopeScene } from "./render-rope";
import type { CameraPose, QualityTier } from "./render/api";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("view") as HTMLCanvasElement;
const info = document.getElementById("info") as HTMLDivElement;
const errorEl = document.getElementById("error") as HTMLDivElement;
if (params.get("shot") === "1") document.body.classList.add("shot");
window.addEventListener("error", (e) => (errorEl.textContent += `${e.message}\n`));
window.addEventListener("unhandledrejection", (e) => (errorEl.textContent += `${String(e.reason)}\n`));

const rope = params.get("scene") === "rope" ? new RopeScene() : null;
const layout = rope ? rope.layout : buildLayout(1, GAME_LAYOUT);
// (?hill=1 needs both castles' places: the great gun is laid from either.)
const ems = rope ? rope.emplacements : params.get("hill") === "1" ? MATCH_EMPLACEMENTS : ASHWRIGHT_EMPLACEMENTS;
const r = new GameRenderer(canvas);
const state = { ready: false, frames: 0, backend: "", lost: "" };
(window as unknown as { __test: unknown }).__test = { state, r, rope };
r.onDeviceLost = (m) => (state.lost = m);

const tiers: QualityTier[] = ["low", "medium", "high", "ultra"];
let quality = (params.get("quality") as QualityTier) || "low";
let camMode = params.get("cam") || "overview";
let gore: 0 | 1 | 2 = 2;
const fixedDt = params.has("dt") ? Number(params.get("dt")) : 0;
const anim = params.get("scene") === "anim" ? new AnimScene(Number(params.get("crowd") ?? 0)) : null;
const G = 9.81;

// --- fake sim data -----------------------------------------------------------

const projectiles = new Float32Array(64 * PROJECTILE_STRIDE);
const chains = new Float32Array(8 * CHAIN_STRIDE);
const minions = new Float32Array(48 * MINION_STRIDE);
const parts = new Float32Array(2 * MINION_PARTS.length * PART_STRIDE);
const events = new Float32Array(32 * EVENT_STRIDE);
// M4: ladders and the masons' work, staged at the target castle's front wall.
const ladders = new Float32Array(4 * LADDER_STRIDE);
const works = new Float32Array(1 * WORKS_STRIDE);
const spots = ladderSpots().filter((sp) => sp.castle === 0);
/** A front wall stone left of the gate, about 4 m up: the masons put it back again and again (the renderer animates it each time). */
const laidStone = layout.stones.find((st) => st.castle === 0 && st.part === "wall" && st.course === 8 && Math.abs(st.z + 15) < 0.5 && st.x < -5 && st.x > -7.5)!;
let lastLaid = -10;

function arc(x0: number, y0: number, z0: number, vx: number, vy: number, vz: number, t: number): [number, number, number, number, number, number] {
  return [x0 + vx * t, y0 + vy * t - 0.5 * G * t * t, z0 + vz * t, vx, vy - G * t, vz];
}

function arcPoints(x0: number, y0: number, z0: number, vx: number, vy: number, vz: number, seconds: number, n: number): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = arc(x0, y0, z0, vx, vy, vz, (seconds * i) / (n - 1));
    out[i * 3] = p[0];
    out[i * 3 + 1] = Math.max(0, p[1]);
    out[i * 3 + 2] = p[2];
  }
  return out;
}

// Two ragdolls lying on the ground near the target castle's gate.
function layRagdoll(at: number, id: number, x: number, z: number, heading: number) {
  // Standing heights of each part's centre, then laid flat along `heading`.
  const h = [0.97, 1.27, 1.62, 1.35, 1.1, 1.35, 1.1, 0.7, 0.28, 0.7, 0.28];
  const side = [0, 0, 0, 0.25, 0.3, -0.25, -0.3, 0.1, 0.1, -0.1, -0.1];
  const ch = Math.cos(heading), sh = Math.sin(heading);
  // Body axis along (sh, 0, ch); the part capsules lie along it (local Y -> heading).
  const ax = sh, az = ch;
  // Quaternion turning +Y onto (ax, 0, az): axis = Y x d = (az, 0, -ax), angle 90 degrees.
  const s = Math.SQRT1_2;
  for (let p = 0; p < MINION_PARTS.length; p++) {
    const o = (at * MINION_PARTS.length + p) * PART_STRIDE;
    const along = h[p] - 0.9;
    const across = side[p];
    parts[o] = id;
    parts[o + 1] = p;
    parts[o + 2] = x + ax * along + az * across;
    parts[o + 3] = MINION_PARTS[p].radius;
    parts[o + 4] = z + az * along - ax * across;
    parts[o + 5] = az * s;
    parts[o + 6] = 0;
    parts[o + 7] = -ax * s;
    parts[o + 8] = s;
  }
}
layRagdoll(0, 100, -4, -26, 0.4);
layRagdoll(1, 101, 3.5, -28.5, 2.2);

function craterPatch(cx: number, cz: number, radius: number, depth: number): TerrainPatch {
  const R = Math.ceil(radius * 1.6);
  const i0 = Math.round(cx - TERRAIN_GRID.x0) - R;
  const j0 = Math.round(cz - TERRAIN_GRID.z0) - R;
  const ni = R * 2 + 1, nj = R * 2 + 1;
  const h = new Float32Array(ni * nj);
  for (let j = 0; j < nj; j++) {
    for (let i = 0; i < ni; i++) {
      const x = TERRAIN_GRID.x0 + (i0 + i) * TERRAIN_GRID.cell;
      const z = TERRAIN_GRID.z0 + (j0 + j) * TERRAIN_GRID.cell;
      const d = Math.hypot(x - cx, z - cz) / radius;
      // (Heights are the ground's own, as the simulation sends them.)
      h[j * ni + i] = r.groundAt(x, z) + (d < 1 ? -depth * (1 - d * d) + 0.25 * d * d : d < 1.5 ? 0.25 * (1 - (d - 1) / 0.5) : 0);
    }
  }
  return { i0, j0, ni, nj, h };
}

const longGun = ems[0];
const mortar = ems[1];
const lgDir = { yaw: 0.05, pitch: 0.04 };

// A few loose merlons on the target's front wall wobble slowly (dust trickle test).
const loose = layout.stones.filter((s) => s.castle === 0 && s.part === "merlon" && s.z < -14 && s.x > 2 && s.x < 9);

// M3: buildings on the target castle's plots (plot, kind, share up): a barracks
// and a Foundry at the front, a Powder Mill half risen beside the keep, a mill
// standing at the back; the other two plots are empty. The animation scenes
// leave every plot empty (the rope inside the wall comes down by a front plot).
const built: Array<[number, number, number]> = anim ? [] : [
  [0, 0, 1],
  [1, 2, 1],
  [2, 1, 0.5],
  [5, 1, 1],
];
const shown: number[] = [];
for (const [plot, kind, share] of built) {
  const range = layout.plots.find((p) => p.castle === 0 && p.plot === plot && p.kind === kind);
  if (range) for (let k = 0; k < Math.round(range.count * share); k++) shown.push(range.first + k);
}
const plotBuf = new Float32Array(PLOTS.length * PLOT_STRIDE);
PLOTS.forEach((_, i) => {
  const b = built.find(([plot]) => plot === i);
  plotBuf.set([0, i, b ? b[1] : -1, b ? (b[2] < 1 ? 1 : 2) : 0, b ? b[2] : 0, b ? b[2] : 0], i * PLOT_STRIDE);
});
const kegBuf = new Float32Array(KEG_STRIDE);

const stoneBuf = new Float32Array(Math.max(1, loose.length + shown.length) * 8);
function wobble(): Float32Array {
  loose.forEach((s, i) => {
    const w = Math.sin(t * 2 + i) * 0.04;
    stoneBuf.set([s.id, s.x + w, s.y, s.z - Math.abs(w), s.q[0], s.q[1], s.q[2], s.q[3]], i * 8);
  });
  shown.forEach((id, i) => {
    const s = layout.stones[id];
    stoneBuf.set([s.id, s.x, s.y, s.z, s.q[0], s.q[1], s.q[2], s.q[3]], (loose.length + i) * 8);
  });
  return stoneBuf;
}

let t = 0;
let lastExplosion = -10;
let lastMuzzle = -10;
let muzzleIdx = 0;
let lastBlood = -10;
let craterDone = false;

/**
 * The fake match's wind with gusts (what the sim's Wind sends): a base wind of (4, 1.5) m/s that eases into a
 * new gust every 3 s, strong and slack by turns, with the gust it is easing into as gustX, gustZ and gustIn,
 * so the renderer draws a front crossing the land. Time zero is 0.3 s into a strong gust.
 */
const GUST_LEN = 3;
const GUST_SCALE = [1.5, 0.6, 1.4, 0.7];
function gustWind(time: number): { windX: number; windZ: number; gustX: number; gustZ: number; gustIn: number } {
  const tt = time + 0.3;
  const k = Math.floor(tt / GUST_LEN);
  const q = (tt - k * GUST_LEN) / GUST_LEN;
  const e = q * q * (3 - 2 * q);
  const to = GUST_SCALE[((k % 4) + 4) % 4];
  const from = GUST_SCALE[(((k - 1) % 4) + 4) % 4];
  const s = from + (to - from) * e;
  return { windX: 4 * s, windZ: 1.5 * s, gustX: 4 * to, gustZ: 1.5 * to, gustIn: Math.max(0, Math.round((GUST_LEN - (tt - k * GUST_LEN)) * 60)) };
}

function buildFrame(dt: number): FrameData {
  t += dt;
  let np = 0;
  const put = (kind: number, id: number, p: number[], radius: number) => {
    const o = np * PROJECTILE_STRIDE;
    projectiles.set([kind, id, p[0], p[1], p[2], radius, p[3], p[4], p[5]], o);
    np++;
  };
  // A round shot towards the target castle, looping every 1.6 s.
  const tb = t % 1.6;
  put(ProjectileKind.Ball, 1, arc(0, 11.5, -131, 0, 3, 112, tb), WEAPONS.longGun.projectile.radius);
  // A mortar shell high over the field (long, lobbed), looping every 7 s.
  const ts = t % 7;
  put(ProjectileKind.Shell, 2, arc(0, 2, -146, 0.4, 34, 21, ts), WEAPONS.mortar.projectile.radius);
  // A chain-shot pair spinning, flying low.
  const tc = t % 2;
  const c = arc(-15, 15, -133, 1, 2, 78, tc);
  const ang = tc * WEAPONS.chainShot.chainSpin;
  const half = WEAPONS.chainShot.chainLength / 2;
  const ox = Math.cos(ang) * half, oy = Math.sin(ang) * half;
  put(ProjectileKind.Chain, 3, [c[0] + ox, c[1] + oy, c[2], c[3], c[4], c[5]], WEAPONS.chainShot.projectile.radius);
  put(ProjectileKind.Chain, 4, [c[0] - ox, c[1] - oy, c[2], c[3], c[4], c[5]], WEAPONS.chainShot.projectile.radius);
  chains.set([c[0] + ox, c[1] + oy, c[2], c[0] - ox, c[1] - oy, c[2]], 0);
  // A cone of grapeshot from the swivel gun.
  const tg = t % 1.2;
  for (let k = 0; k < 12; k++) {
    const a = k * 2.399, s = 0.05 * Math.sqrt(k / 12);
    put(ProjectileKind.Grape, 10 + k, arc(15, 14.5, -133.5, -4 + Math.cos(a) * s * 70, Math.sin(a) * s * 70, 69, tg), WEAPONS.swivel.projectile.radius);
  }

  if (anim) return animFrame(dt);
  if (rope) return ropeFrame();
  // Eight pikemen (team 0) marching from the target castle, two Ashwright men (team 1).
  let nm = 0;
  for (let k = 0; k < 10; k++) {
    const team = k < 8 ? 0 : 1;
    const row = k % 4, col = Math.floor(k / 4);
    const speed = 1.3;
    const z = team === 0 ? -22 - ((t * speed) % 10) - col * 1.6 : -40 + Math.sin(t * 0.3 + k) * 2;
    const x = team === 0 ? -3 + row * 1.6 : 6 + k;
    const yaw = team === 0 ? Math.PI : Math.PI / 2;
    minions.set([k, x, 0, z, yaw, (t * 0.9 + k * 0.13) % 1, team, 0, 0], nm * MINION_STRIDE);
    nm++;
  }
  // Two pairs fighting with levelled pikes (a thrust every 1.5 s), three battering the target castle's gate, one standing.
  const staged: Array<[number, number, number, number, number]> = [
    // x, z, yaw, team, action (1 stand, 2 fight, 3 batter)
    [-6, -30, Math.PI, 0, 2],
    [-6, -32.2, 0, 1, 2],
    [-3.5, -30.4, Math.PI, 0, 2],
    [-3.6, -32.6, 0, 1, 2],
    [-1, -16.6, 0, 1, 3],
    [0.2, -16.6, 0, 1, 3],
    [1.3, -16.7, 0, 1, 3],
    [4, -31, Math.PI, 0, 1],
  ];
  staged.forEach(([x, z, yaw, team, action], j) => {
    minions.set([20 + j, x, 0, z, yaw, 0, team, action, (t * 60 + j * 23) % 90, 0], nm * MINION_STRIDE);
    nm++;
  });
  // M3: Ashwright musketeers (two aiming, a shot every 4 s each, one marching,
  // one jabbing at a pikeman) and sappers (one with his keg on his shoulder,
  // one setting his keg at the target castle's wall beside a burning one).
  const kit: Array<[number, number, number, number, number, number, number]> = [
    // x, z, yaw, team, action (0 walk, 2 fight, 8 plant, 9 aim), act, unit (3 sapper, 4 musketeer)
    [-9, -38, 0.25, 1, 9, (t * 60) % 240, 4],
    [-10.6, -38.6, 0.3, 1, 9, (t * 60 + 120) % 240, 4],
    [-11.4, -41, 0, 1, 0, 0, 4],
    [-1.2, -30.2, Math.PI, 0, 2, (t * 60 + 50) % 90, 0],
    [-1.3, -31.8, 0, 1, 2, (t * 60 + 10) % 90, 4],
    [-8.2, -42, 0, 1, 0, 0, 3],
    [6.8, -17.3, 0, 1, 8, 0, 3],
  ];
  kit.forEach(([x, z, yaw, team, action, act, unit], j) => {
    minions.set([60 + j, x, 0, z, yaw, (t * 0.9 + j * 0.31) % 1, team, action, act, unit], nm * MINION_STRIDE);
    nm++;
  });
  kegBuf.set([5.6, 0.35, -16.45, 240 - ((t * 60) % 240)], 0); // the sim reports a keg 0.35 m over the ground

  // M4: a ladder planted in the crenel at x = 8.1 with two men climbing it, a crew raising another at 4.5,
  // a crew carrying a third towards the wall, and two masons at work inside behind a hoist.
  let nl = 0;
  const putLadder = (id: number, team: number, state: number, f: number[], top: number[], k: number) => {
    ladders.set([id, team, state, f[0], f[1], f[2], top[0], top[1], top[2], k], nl * LADDER_STRIDE);
    nl++;
  };
  const sp = spots[3], sp2 = spots[2];
  putLadder(0, 1, 2, [sp.x, 0, sp.footZ], [sp.x, sp.topY, sp.topZ], 1);
  for (const [k, d] of [[0, 2.6], [1, 5.4]] as const) {
    const u = d / LADDER.length;
    minions.set([40 + k, sp.x, sp.topY * u, sp.footZ + (sp.topZ - sp.footZ) * u - 0.22, 0, (t * 0.7 + k * 0.5) % 1, 1, 6, 0, 0], nm * MINION_STRIDE);
    nm++;
  }
  // Raising: the top swings up from behind the foot.
  const rk = (t % 4) / 4;
  const lean = Math.atan2(sp2.topY, sp2.topZ - sp2.footZ);
  const th = (Math.PI - lean) * (rk * rk * (3 - 2 * rk));
  putLadder(1, 1, 1, [sp2.x, 0, sp2.footZ], [sp2.x, LADDER.length * Math.sin(th), sp2.footZ - LADDER.length * Math.cos(th)], rk);
  minions.set([42, sp2.x, 0, sp2.footZ - 0.5, 0, 0, 1, 7, 0, 2], nm * MINION_STRIDE);
  nm++;
  minions.set([43, sp2.x + 0.9, 0, sp2.footZ - 0.9, 0, 0, 1, 7, 0, 2], nm * MINION_STRIDE);
  nm++;
  // Carrying: two men 3.6 m apart walking at the wall.
  const cz = -27 + ((t * 1.3) % 5);
  minions.set([44, 12, 0, cz, 0, (t * 0.95) % 1, 1, 5, 0, 2], nm * MINION_STRIDE);
  nm++;
  minions.set([45, 12, 0, cz - 3.6, 0, (t * 0.95 + 0.5) % 1, 1, 5, 0, 2], nm * MINION_STRIDE);
  nm++;
  putLadder(2, 1, 0, [12, 1.52, cz - 1.8 - 4.5], [12, 1.52, cz - 1.8 + 4.5], 0);
  // Masons inside the gate's west side, under a hoist, mallets going.
  for (const [k, x] of [[0, -6.6], [1, -5.5]] as const) {
    minions.set([46 + k, x, 0, -12.6, Math.PI, 0, 0, 4, (t * 60 + k * 17) % 45, 1], nm * MINION_STRIDE);
    nm++;
  }
  works.set([0, laidStone.x, laidStone.y, laidStone.z, -6, -12.6, laidStone.id, 2], 0);

  // Events.
  let ne = 0;
  const ev = (k: number, a: number, b: number, c2: number, d: number) => {
    events.set([k, a, b, c2, d], ne * EVENT_STRIDE);
    ne++;
  };
  let terrain: TerrainPatch[] = [];
  if (t - lastExplosion > 3.5) {
    lastExplosion = t;
    ev(EventKind.Explosion, 8, 0.3, -45, 4);
    if (!craterDone) {
      craterDone = true;
      terrain = [craterPatch(8, -45, 3, 1.2)];
    }
  }
  if (t - lastMuzzle > 1.3) {
    lastMuzzle = t;
    ev(EventKind.Muzzle, muzzleIdx % 4, 0, 0, 0);
    muzzleIdx++;
  }
  if (tb < dt) ev(EventKind.Impact, 0, 6, -15.2, 0.8);
  // A shot into the stream by the centre bridge every 1.4 s, and a stone every 2.6 s (splashes).
  if (t % 1.4 < dt) ev(EventKind.Impact, 12, -0.8, MID_Z + streamOffset(12), 0.8);
  if (t % 2.6 < dt) ev(EventKind.Impact, 16.5, -0.8, MID_Z + streamOffset(16.5) - 1, 1.2);
  // M3: the aiming musketeers fire as their kick starts (a flash and a puff at the muzzle).
  if ((t * 60) % 240 < dt * 60) ev(EventKind.Musket, 60, -6, 1.3, -30);
  if ((t * 60 + 120) % 240 < dt * 60) ev(EventKind.Musket, 61, -3.5, 1.3, -30.4);
  if (t - lastBlood > 2.2) {
    lastBlood = t;
    ev(EventKind.Blood, -4, 0.9, -26, 0.9);
    ev(EventKind.Blood, 3.5, 0.6, -28.5, 0.5);
    // Against the target castle's front wall (blood on stone).
    ev(EventKind.Blood, -6, 1.3, -16.6, 0.7);
  }
  if (t - lastLaid > 2.5) {
    lastLaid = t;
    ev(EventKind.Laid, laidStone.id, 0, -1000, 0);
  }
  return {
    tick: Math.round(t * 60),
    stones: wobble(),
    stoneCount: loose.length + shown.length,
    projectiles,
    projectileCount: np,
    chains,
    chainCount: 1,
    minions,
    minionCount: nm,
    parts,
    partCount: 2 * MINION_PARTS.length,
    settled: new Float32Array(0),
    settledCount: 0,
    gone: new Int32Array(0),
    ladders: ladders.slice(0, nl * LADDER_STRIDE),
    ladderCount: nl,
    works: works.slice(),
    worksCount: 1,
    events,
    eventCount: ne,
    terrain,
    ...gustWind(t),
    plots: plotBuf,
    plotCount: PLOTS.length,
    kegs: kegBuf,
    kegCount: 1,
    fires: new Float32Array(0),
    engines: new Float32Array(0),
    engineCount: 0,
    ...roadFrame(),
    ...tallFrame(),
    lines: new Float32Array(0),
    lineCount: 0,
    bolts: new Float32Array(0),
    boltCount: 0,
    fireCount: 0,
    smoke: null,
  };
}

/** 5.4: two giants by the road, one as he stands and one who has been hit about (?giants=1). */
function tallFrame(): Pick<FrameData, "giants" | "giantCount"> {
  if (!params.has("giants")) return { giants: new Float32Array(0), giantCount: 0 };
  const g = new Float32Array(2 * GIANT_STRIDE);
  for (const [i, [x, z, yaw, team, crack]] of ([[4.5, -34, 0.35, 1, 0], [-7.5, -40, -0.3, 0, 0.75]] as const).entries()) {
    const o = i * GIANT_STRIDE, s = Math.sin(yaw), c = Math.cos(yaw), y = valleyHeight(x, z);
    g.set([i, team, 0, 0, 0], o);
    GIANT_PARTS.forEach((p, b) => {
      const [px, py, pz] = p.at;
      g.set([x + c * px + s * pz, y + py, z - s * px + c * pz, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], o + 8 + b * 7);
      g[o + 8 + GIANT_PARTS.length * 7 + b] = crack * ((b * 7) % 5) * 0.25;
    });
    // (A stone at the first one's feet.)
    if (!i) g.set([x + 2, y + 0.4, z + 2.4, 1], o + 8 + GIANT_PARTS.length * 8);
  }
  return { giants: g, giantCount: 2 };
}

/** 5.2: a wagon of coin on its way across the meadow, one of powder behind it, one being unloaded at the gate, one broken up and one on its side, and oxen on the run. */
function roadFrame(): Pick<FrameData, "wagons" | "wagonCount" | "wagonBits" | "wagonBitCount" | "oxen" | "oxCount"> {
  const wagons = new Float32Array(3 * WAGON_STRIDE), bits = new Float32Array(20 * BIT_STRIDE), oxen = new Float32Array(2 * OX_STRIDE);
  const cart = (i: number, castle: number, team: number, load: Load, state: CartState, x: number, z: number, yaw: number, roll: number, v: number, share: number) => {
    const s = Math.sin(yaw), c = Math.cos(yaw), y = valleyHeight(x, z), ox = x + s * WAGON.oxen, oz = z + c * WAGON.oxen;
    wagons.set([i, castle, team, load, state, x, y, z, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2), roll + 20, v, share, 1, ox, valleyHeight(ox, oz), oz, yaw], i * WAGON_STRIDE);
  };
  const go = (t * 1.4) % 16;
  cart(0, 1, 1, Load.Gold, CartState.Roll, -20 + go, -31, Math.PI / 2, go, 1.4, 0);
  cart(1, 0, 0, Load.Powder, CartState.Roll, -28 + go, -31, Math.PI / 2, go, 1.4, 0);
  cart(2, 0, 0, Load.Gold, CartState.Unload, -7, -19.6, 0.4, 0, 0, (t / 3) % 1);
  let n = 0;
  const lie = (kind: number, x: number, y: number, z: number, ax: number, ay: number, az: number) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, ay, az));
    bits.set([9, kind, x, valleyHeight(x, z) + y, z, q.x, q.y, q.z, q.w], n++ * BIT_STRIDE);
  };
  lie(WagonBit.Plank, 6, 0.05, -30, 0, 0.6, 0.05);
  lie(WagonBit.Plank, 7.2, 0.3, -31.1, 0.3, 2.1, 0);
  lie(WagonBit.Side, 5.2, 0.1, -31.6, 0, 1.2, Math.PI / 2);
  lie(WagonBit.Wheel, 8.3, 0.08, -29.6, 0, 0, Math.PI / 2);
  lie(WagonBit.Wheel, 4.4, 0.5, -30.4, 0, 0.8, 0.3);
  lie(WagonBit.Pole, 7.4, 0.08, -33, 0, 1.9, 0);
  lie(WagonBit.Chest, 6.6, 0.24, -32.3, 0, 0.5, 0);
  lie(WagonBit.Keg, 8.9, 0.22, -32.4, 0, 0.9, 0);
  lie(WagonBit.Keg, 5.4, 0.22, -33.6, 0.6, 2, 0);
  lie(BIT_CART, 12.5, 0.75, -31, 0, 0.4, Math.PI / 2 - 0.1);
  const run = (t * 5.2) % 24;
  for (const k of [0, 1]) oxen.set([20 + k, 14 - run - k * 1.6, valleyHeight(14 - run - k * 1.6, -36 - k), -36 - k, -Math.PI / 2, run], k * OX_STRIDE);
  return { wagons, wagonCount: 3, wagonBits: bits, wagonBitCount: n, oxen, oxCount: 2 };
}

/** The scene of rope and spring: nothing moves on the field but what it says. */
function ropeFrame(): FrameData {
  const none = new Float32Array(0), R = rope!.frame(t);
  return {
    tick: Math.round(t * 60), stones: none, stoneCount: 0, chains, chainCount: 0, settled: none, settledCount: 0, gone: new Int32Array(0), works: none, worksCount: 0, events: none, eventCount: 0, terrain: [], ...gustWind(t),
    plots: plotBuf, plotCount: 0, kegs: none, kegCount: 0, fires: none, fireCount: 0, engines: none, engineCount: 0, wagons: none, wagonCount: 0, wagonBits: none, wagonBitCount: 0, oxen: none, oxCount: 0, giants: none, giantCount: 0, smoke: null,
    ...R,
  };
}

/** The animation scenes' frame (render-anim.ts): figures, a falling body, ladders, a keg; no shots flying. */
function animFrame(dt: number): FrameData {
  const A = anim!;
  A.build(t, dt);
  return {
    tick: Math.round(t * 60),
    stones: wobble(),
    stoneCount: loose.length + shown.length,
    projectiles,
    projectileCount: 0,
    chains,
    chainCount: 0,
    minions: A.minions,
    minionCount: A.minionCount,
    parts: A.parts,
    partCount: A.partCount,
    settled: new Float32Array(0),
    settledCount: 0,
    gone: A.gone,
    ladders: A.ladders.slice(0, A.ladderCount * LADDER_STRIDE),
    ladderCount: A.ladderCount,
    works: works.slice(),
    worksCount: 1,
    events: A.events,
    eventCount: A.eventCount,
    terrain: [],
    ...gustWind(t),
    plots: plotBuf,
    plotCount: PLOTS.length,
    kegs: A.kegs,
    kegCount: A.kegCount,
    fires: new Float32Array(0),
    engines: new Float32Array(0),
    engineCount: 0,
    wagons: new Float32Array(0),
    wagonCount: 0,
    wagonBits: new Float32Array(0),
    wagonBitCount: 0,
    oxen: new Float32Array(0),
    oxCount: 0,
    giants: new Float32Array(0),
    giantCount: 0,
    lines: new Float32Array(0),
    lineCount: 0,
    bolts: new Float32Array(0),
    boltCount: 0,
    fireCount: 0,
    smoke: null,
  };
}

// --- camera ---------------------------------------------------------------------

/** A fixed camera set by a test tool (__test.look): eye, target, field of view; with a minion id, both are offsets from where he stands. */
let fixedCam: [number, number, number, number, number, number, number] | null = null;
let trackId = -1;

function pose(): CameraPose {
  if (fixedCam) {
    const at = trackId >= 0 ? r.minionAt(trackId) : null;
    const ox = at ? at[0] : 0, oy = at ? at[1] : 0, oz = at ? at[2] : 0;
    return { mode: "free", x: ox + fixedCam[0], y: oy + fixedCam[1], z: oz + fixedCam[2], tx: ox + fixedCam[3], ty: oy + fixedCam[4], tz: oz + fixedCam[5], fov: fixedCam[6] };
  }
  if (camMode === "sight" || camMode === "mortar") {
    const em = camMode === "sight" ? longGun : mortar;
    const yaw = camMode === "sight" ? lgDir.yaw : 0;
    const pitch = camMode === "sight" ? lgDir.pitch : 0.25;
    const back = camMode === "sight" ? 4.5 : -3;
    const up = camMode === "sight" ? 1.4 : 9;
    return { mode: "sight", x: em.x - Math.sin(yaw) * back, y: em.y + up, z: em.z - Math.cos(yaw) * back, yaw, pitch, fov: camMode === "sight" ? 34 : 55 };
  }
  if (camMode === "follow") {
    const o = 0;
    return { mode: "follow", x: projectiles[o + 2], y: projectiles[o + 3], z: projectiles[o + 4], vx: projectiles[o + 6], vy: projectiles[o + 7], vz: projectiles[o + 8] };
  }
  return { mode: "overview" };
}

window.addEventListener("keydown", (e) => {
  if (e.key === "1") camMode = "overview";
  else if (e.key === "2") camMode = "sight";
  else if (e.key === "3") camMode = "follow";
  else if (e.key === "4") camMode = "mortar";
  else if (e.key === "q") {
    quality = tiers[(tiers.indexOf(quality) + 1) % tiers.length];
    r.setQuality(quality);
  } else if (e.key === "g") {
    gore = gore === 2 ? 1 : gore === 1 ? 0 : 2;
    r.setGore(gore);
  } else if (e.key === "r") r.resetWorld();
});
window.addEventListener("resize", () => r.resize());

async function main() {
  const { backend } = await r.init({ forceWebGL: location.hash === "#webgl" });
  state.backend = backend;
  r.setLayout(layout, ems);
  // Test only: hide scene objects by name (?hide=stream,ground) to see what draws what.
  for (const name of (params.get("hide") ?? "").split(",").filter(Boolean)) {
    const o = (r as unknown as { scene: { getObjectByName(n: string): { visible: boolean } | undefined } }).scene.getObjectByName(name);
    if (o) o.visible = false;
  }
  // A storm two thirds of the way through on the target castle's courtyard.
  if (!rope) r.setStorm(0, 0.65, true);
  r.setQuality(quality);
  r.setGore(gore);
  r.resize();
  // Aim help for the long gun: the predicted arc, last shot's trail and where it landed.
  const sp = WEAPONS.longGun.speed;
  const dx = Math.sin(lgDir.yaw) * Math.cos(lgDir.pitch), dy = Math.sin(lgDir.pitch), dz = Math.cos(lgDir.yaw) * Math.cos(lgDir.pitch);
  const mx = longGun.x + dx * longGun.barrel, my = longGun.y + dy * longGun.barrel, mz = longGun.z + dz * longGun.barrel;
  r.setAimArc(arcPoints(mx, my, mz, dx * sp, dy * sp, dz * sp, 1.2, 40));
  const trail = arcPoints(mx, my, mz, dx * sp - 3, dy * sp - 2, dz * sp, 1.18, 60);
  r.setGhostTrail(trail);
  const n = trail.length / 3 - 1;
  r.setLandingMarker({ x: trail[n * 3], y: 0, z: trail[n * 3 + 2] });
  if (rope) {
    r.setAimArc(null);
    r.setGhostTrail(null);
    r.setLandingMarker(null);
  }
  if (params.has("eye")) {
    // Test only: place the overview orbit (reaches into the renderer's camera).
    const [ex, ey, ez, tx, ty, tz] = params.get("eye")!.split(",").map(Number);
    r.setCamera({ mode: "overview" });
    const views = (r as unknown as { views: { camera: { position: { set(x: number, y: number, z: number): void } }; controls: { target: { set(x: number, y: number, z: number): void }; update(): void } } }).views;
    views.camera.position.set(ex, ey, ez);
    views.controls.target.set(tx, ty, tz);
    (views.controls as unknown as { minDistance: number }).minDistance = 1;
    views.controls.update();
  }
  if (anim) works.set([0, laidStone.x, laidStone.y, laidStone.z, -6, -12.6, laidStone.id, 2], 0);
  let last = performance.now();
  // ?hill=1: the hill with the great gun, whose holder and lay change by themselves every few seconds.
  const hillStage = params.get("hill") === "1";
  const hillShow = () => {
    const k = Math.floor(t / 4), holder = [1, 0, -1][k % 3];
    r.setHill(holder);
    if (holder < 0) return;
    const em = holder === 1 ? HILL_SLOT : SLOTS_PER_CASTLE + HILL_SLOT;
    r.setWeaponPose(em, hillYaw(holder) + Math.sin(k * 2.3) * 0.45, 0.1 + Math.abs(Math.sin(k * 1.7)) * 0.4, false);
  };
  if (hillStage) fixedCam = [-48, 16, -92, -66, 7.5, -75, 45];
  /** One frame: a sim frame every `every` rendered frames (2 draws a 120 Hz screen). */
  const tickOnce = (dt: number, sim = true) => {
    if (!rope) r.setWeaponPose(0, lgDir.yaw, lgDir.pitch, camMode === "sight");
    if (!rope) r.setWeaponPose(1, 0, 0.9 + Math.sin(t * 0.4) * 0.2, camMode === "mortar");
    if (!rope) r.setWeaponPose(2, 0.08 + Math.sin(t * 0.5) * 0.3, 0.05, false);
    if (!rope) r.setWeaponPose(3, -0.08 + Math.sin(t * 0.7) * 0.5, -0.1, false);
    if (sim) {
      const f = buildFrame(dt);
      r.applyFrame(f);
      r.setWagons(f.wagons, f.wagonCount, f.wagonBits, f.wagonBitCount, f.oxen, f.oxCount);
      r.setGiants(f.giants, f.giantCount);
      r.setLines(f.lines, f.lineCount);
      if (rope) r.setProjectiles(f.projectiles, f.projectileCount, f.chains, f.chainCount);
      if (hillStage) hillShow();
      else r.setHill(1);
    } else t += dt;
    r.setCamera(pose());
    r.render(dt);
    state.frames++;
    state.ready = true;
  };
  const loop = () => {
    const now = performance.now();
    const dt = fixedDt > 0 ? fixedDt : Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!test.manual) tickOnce(dt);
    if (state.frames % 10 === 0) {
      const s = r.getStats();
      info.textContent = `${s.backend} ${quality} ${camMode}\n${s.drawCalls} draws ${s.triangles} tris\n${s.width}x${s.height}${state.lost ? `\nlost: ${state.lost}` : ""}`;
    }
    requestAnimationFrame(loop);
  };
  const test = (window as unknown as { __test: Record<string, unknown> }).__test as { manual: boolean } & Record<string, unknown>;
  test.manual = false;
  /** Hold the camera at an eye point looking at a target (null: back to the keys' cameras). */
  test.look = (eye: [number, number, number] | null, at?: [number, number, number], fov = 40, track = -1) => {
    fixedCam = eye && at ? [eye[0], eye[1], eye[2], at[0], at[1], at[2], fov] : null;
    trackId = track;
  };
  /** Jump the scene clock (figures teleport; a few frames settle them). */
  test.setTime = (to: number) => {
    t = to;
  };
  test.time = () => t;
  /** Step the page by hand: `n` sim frames of `dt`, each drawn `sub` times (2: a 120 Hz screen, 4: quarter-speed slow motion). */
  test.advance = (n: number, dt: number, sub = 1) => {
    test.manual = true;
    const k = Math.max(1, sub);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) tickOnce(dt / k, j === 0);
    return t;
  };
  /** Tile screenshots (PNG data URLs, with their labels) into one contact sheet `cols` wide, `tile` pixels per tile. */
  test.sheet = async (shots: string[], labels: string[], cols: number, tile: number, title: string) => {
    const imgs = await Promise.all(
      shots.map(
        (src) =>
          new Promise<HTMLImageElement>((res) => {
            const im = new Image();
            im.onload = () => res(im);
            im.src = src;
          }),
      ),
    );
    const tw = tile, th = Math.round((tile * imgs[0].height) / imgs[0].width);
    const rows = Math.ceil(imgs.length / cols);
    const sheet = document.createElement("canvas");
    sheet.width = tw * cols;
    sheet.height = th * rows + 18;
    const g = sheet.getContext("2d")!;
    g.fillStyle = "#101215";
    g.fillRect(0, 0, sheet.width, sheet.height);
    g.font = "12px monospace";
    imgs.forEach((im, i) => {
      const x = (i % cols) * tw, y = 18 + Math.floor(i / cols) * th;
      g.drawImage(im, x, y, tw, th);
      g.fillStyle = "#eef0f2";
      g.fillText(labels[i] ?? "", x + 4, y + 13);
    });
    g.fillStyle = "#eef0f2";
    g.fillText(title, 4, 13);
    return sheet.toDataURL("image/png");
  };
  /** Time the minions' update (per sim frame) and step (per rendered frame, `sub` of them per sim frame) without drawing: ms per sim frame. */
  test.bench = (frames: number, sub = 1) => {
    test.manual = true;
    const M = (r as unknown as { minions: { update(f: FrameData): void; step(dt: number, h: (x: number, z: number) => number, cam?: unknown): void } }).minions;
    const cam = (r as unknown as { views: { camera: unknown } }).views.camera;
    const h = (x: number, z: number) => x * 0 + z * 0;
    let up = 0, st = 0;
    const dt = 1 / 60;
    for (let i = 0; i < frames + 30; i++) {
      const f = buildFrame(dt);
      const a = performance.now();
      M.update(f);
      const b = performance.now();
      for (let j = 0; j < sub; j++) M.step(dt / sub, h, cam);
      const c = performance.now();
      if (i >= 30) {
        up += b - a;
        st += c - b;
      }
    }
    test.manual = false;
    return { update: up / frames, step: st / frames, figures: (buildFrame(0), anim ? anim.minionCount : 0) };
  };
  requestAnimationFrame(loop);
}
main().catch((e) => (errorEl.textContent += `${e?.stack || e}\n`));
