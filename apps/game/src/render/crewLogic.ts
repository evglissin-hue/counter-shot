// A crew at every gun (look round L1, reworked for 3.6): what each man does and where he stands, by the gun's reload stage
// and by how many men the household has at it (two, one or none). Pure rules, no three, so Node can test them. The men
// are the sim's household figures; nothing here feeds the match, and a pose is a function of the gun's state alone (stage, carriage, age of the shot), so a keyframe
// applied or a fast forward lands on the right pose with nothing to swing.
//
// Frame: the gun's own (x to the gunner's left looking down the barrel, z along it, y up), y measured from the floor the
// crew's feet reach (the wall walk). A wall gun sits on a timber platform `lift` metres above that floor; two men may stand
// on the platform's strip each side of the carriage (level 1), the rest stand on the floor (level 0). The gun's props
// (powder box, garland, shell crate) stand in the gun's rest frame, so a gun that has turned moves the places men fetch from.

import { BOLT, CREW_POSTS, LINE, LINE_GROUND, isBolt, isEngine, isLine, type WeaponKind } from "@keepfall/content";
import { smooth01 } from "./recoilLogic";
import { CRANK, DRUM, HARPOON, SPRINGALD, carriedAt, crankAt, laidAt } from "./springLogic";

// --- the table: splits and places ---------------------------------------------------------------------------

/** The long gun's and the chain shot's reload by stage: [from, to]. */
export const SPLITS = {
  clear: [0, 0.08],
  swab: [0.08, 0.3],
  load: [0.3, 0.5],
  ram: [0.5, 0.72],
  runOut: [0.72, 0.92],
  ready: [0.92, 1],
} as const;
/** The mortar's: swab, the powder, the shell (two men carry it), stand clear. */
export const MORTAR_SPLITS = { clear: [0, 0.08], swab: [0.08, 0.3], powder: [0.3, 0.5], shell: [0.5, 0.8], ready: [0.8, 1] } as const;
/** The swivel's one man: works at the breech, then goes to the tiller. */
export const SWIVEL_SPLITS = { clear: [0, 0.08], breech: [0.08, 0.5], tiller: [0.5, 0.9], ready: [0.9, 1] } as const;

/** Men at every armed gun (the household's crew): the layer (seat 0) and the loader (seat 1). With one he does all of it; with none nobody is drawn. */
export const CREW_MEN = 2;
/** Figures by index: the layer (the match, the sponge and rammer, the shot) and the loader (the powder; both run the gun out). */
export const LAYER = 0, LOADER = 1;

/** A place in the gun's frame: x to the gunner's left, z along the barrel, and the level (0 the floor, 1 the platform's top). */
export type Place = readonly [x: number, z: number, level: number];

export interface Places {
  /** The props beside the gun (rest frame): powder box, and shot garland (a mortar's: its shell crate). */
  box: readonly [number, number];
  ammo: readonly [number, number];
  /** Where a man stands to take from them. */
  boxAt: readonly [number, number];
  ammoAt: readonly [number, number];
  /** The strips beside the cheeks at the front of the carriage, right and left. */
  frontR: Place;
  frontL: Place;
  /** Where the layer and the loader wait, clear of the work (the household's posts, content CREW_POSTS). */
  rest: readonly [Place, Place];
  /** The gunner by the breech at the ready. */
  gunnerReady: Place;
  /** Where the men lean on the cheeks (z, with the gun run out). */
  pushZ: number;
}

/** Where a gun's two men stand at their posts: the household's (content CREW_POSTS), the places a shot finds them. */
const post = (k: WeaponKind, seat: 0 | 1): Place => [CREW_POSTS[k][seat][0], CREW_POSTS[k][seat][1], 0];

export const PLACES: Record<WeaponKind, Places> = {
  longGun: {
    box: [1.95, -1.75],
    ammo: [-1.95, -1.75],
    // Behind the box's line, reaching forward into it: from the box's near side he stood large at the left of the sight.
    boxAt: [1.75, -2.2],
    ammoAt: [-1.35, -1.4],
    frontR: [-0.85, 0.6, 1],
    frontL: [0.85, 0.6, 1],
    rest: [post("longGun", 0), post("longGun", 1)],
    gunnerReady: post("longGun", 0),
    pushZ: 0.35,
  },
  chainShot: {
    box: [1.35, -0.85],
    ammo: [-1.5, -0.5],
    // Out by the deck's edge and behind the box (as the long gun's loader, kept out of the sight).
    boxAt: [1.75, -1.45],
    ammoAt: [-1.5, -1.35],
    frontR: [-0.85, 0.6, 1],
    frontL: [0.85, 0.6, 1],
    rest: [post("chainShot", 0), post("chainShot", 1)],
    gunnerReady: post("chainShot", 0),
    pushZ: 0.35,
  },
  mortar: {
    box: [1.9, -0.9],
    ammo: [-1.9, -0.5],
    boxAt: [1.6, -0.3],
    ammoAt: [-1.9, 0.15],
    frontR: [-1.05, 0.9, 0],
    frontL: [1.05, 0.9, 0],
    rest: [post("mortar", 0), post("mortar", 1)],
    gunnerReady: post("mortar", 0),
    pushZ: 0,
  },
  swivel: {
    box: [0, 0],
    ammo: [0, 0],
    boxAt: [0, 0],
    ammoAt: [0, 0],
    frontR: [-0.7, 0.1, 0],
    frontL: [0.7, 0.1, 0],
    rest: [post("swivel", 0), post("swivel", 1)],
    gunnerReady: post("swivel", 0),
    pushZ: 0,
  },
  // The engines (phase 5): `box` is where the winch is, `ammo` where the stones lie, `boxAt` behind the winch and `ammoAt` by the stones.
  trebuchet: {
    box: [2.34, -5.3],
    ammo: [4.3, -4.6],
    boxAt: [2.34, -6.8],
    ammoAt: [3.6, -5.6],
    frontR: [-4.2, -6.9, 0],
    frontL: [4.2, -6.9, 0],
    rest: [post("trebuchet", 0), post("trebuchet", 1)],
    gunnerReady: post("trebuchet", 0),
    pushZ: 0,
  },
  catapult: {
    box: [1.06, -2.65],
    ammo: [1.95, -1.1],
    boxAt: [1.62, -2.6],
    ammoAt: [1.5, -1.5],
    frontR: [-1.9, -1.6, 0],
    frontL: [1.9, -1.6, 0],
    rest: [post("catapult", 0), post("catapult", 1)],
    gunnerReady: post("catapult", 0),
    pushZ: 0,
  },
  // 5.5: a springald's men stand on the step behind it, each at his crank (`box`); its bolts lie at the gunner's right (`ammo`). `frontR` is where its right hand
  // man takes one up. At a harpoon: behind the bars of the drum (`boxAt`), by the darts (`ammoAt`), and up on the cheek of the carriage, where he lays one (`frontR`: level 1).
  springald: {
    box: [CRANK.x, CRANK.z],
    ammo: [-0.84, -1.0],
    boxAt: [0.98, -1.46],
    ammoAt: [-1.0, -1.5],
    frontR: [-0.72, -1.42, 1],
    frontL: [0.9, -1.6, 1],
    rest: [[CREW_POSTS.springald[0][0], CREW_POSTS.springald[0][1], 1], [CREW_POSTS.springald[1][0], CREW_POSTS.springald[1][1], 1]],
    gunnerReady: [-0.78, -1.58, 1],
    pushZ: 0,
  },
  harpoon: {
    box: [DRUM.x, DRUM.z],
    ammo: [-1.92, -0.5],
    boxAt: [DRUM.x + 0.02, -2.02],
    ammoAt: [-1.36, -0.42],
    frontR: [-0.74, 0.3, 1],
    frontL: [0.74, 0.3, 1],
    rest: [post("harpoon", 0), post("harpoon", 1)],
    gunnerReady: [-1.16, -2.42, 0],
    pushZ: 0,
  },
  // (Nobody serves a giant.)
  giant: {
    box: [1.06, -2.65],
    ammo: [1.95, -1.1],
    boxAt: [1.62, -2.6],
    ammoAt: [1.5, -1.5],
    frontR: [-1.9, -1.6, 0],
    frontL: [1.9, -1.6, 0],
    rest: [post("giant", 0), post("giant", 1)],
    gunnerReady: post("giant", 0),
    pushZ: 0,
  },
  // (Nor the great gun on the hill but the soldiers who hold it: they are drawn as what they are.)
  bombard: {
    box: [1.5, -2.8],
    ammo: [-1.5, -2.8],
    boxAt: [1.5, -2.8],
    ammoAt: [-1.5, -2.8],
    frontR: [-1.5, 0, 0],
    frontL: [1.5, 0, 0],
    rest: [post("bombard", 0), post("bombard", 1)],
    gunnerReady: post("bombard", 0),
    pushZ: 0,
  },
};

/** The engines' reload: they watch it swing, wind it down again, load it, stand clear. The page turns the winch and lays the arm by the same table (engines.ts). */
export const ENGINE_SPLITS = {
  trebuchet: { swing: [0, 0.25], wind: [0.25, 0.84], load: [0.84, 0.95], ready: [0.95, 1] },
  catapult: { swing: [0, 0.14], wind: [0.14, 0.62], load: [0.62, 0.94], ready: [0.94, 1] },
} as const;
/** Turns of the winch from an arm at rest to one drawn down. */
export const WINCH_TURNS = { trebuchet: 7, catapult: 6 } as const;
/** How far down the arm has been wound at a stage of the reload, 0 (as it came to rest) to 1 (drawn down and held). */
export function wound(kind: "trebuchet" | "catapult", stage: number): number {
  const [a, b] = ENGINE_SPLITS[kind].wind;
  return smooth01((stage - a) / (b - a)) * 0.35 + clamp01((stage - a) / (b - a)) * 0.65;
}

/** The sight camera: behind the pivot and above it (metres), and the cone round its view's centre, with the band below the crosshair, that nobody may stand in (radians). (5.5: behind a springald and a harpoon one stands higher, and looks over one's men: ui/sightMarks.ts.) */
export const SIGHT = { back: 3.2, up: 1.1, azimuth: 0.11, below: 0.3, above: 0.08 };
/** A figure whose head comes this near the camera is hidden (metres). */
export const HIDE_NEAR = 0.8;
/** The staff (a sponge one end, a rammer the other) and the linstock (metres). */
export const POLE = 3.0;
export const LINSTOCK = 1.55;
/** How far a man's feet may stand from the pivot, along and across the gun (metres): the floor's reach. */
export const REACH = { x: 2.2, zBack: 2.5, zFront: 1.6 };
/** Platform: a wall gun's carriage stands on courses of beams this far at most below the trunnions (see gunModel): just over the cap of the merlon the platform is built across. */
export const CARRIAGE_DROP = 0.755;

// --- what the page tells it, and what it gives back ----------------------------------------------------------

/**
 * One gun as the crew need it. `drop`: the pivot's height above the floor; `lift`: the platform's height. The crew's frame
 * follows the gun's turn only in part (the platform does not turn): `turn` is the gun's yaw from the crew's frame and
 * `propTurn` the props' (the rest aim's).
 */
export interface CrewGun {
  kind: WeaponKind;
  stage: number;
  slide: number;
  age: number;
  pitch: number;
  barrel: number;
  drop: number;
  lift: number;
  turn: number;
  propTurn: number;
  ridden: boolean;
  /** Men at the gun's posts: 0, 1 or 2. */
  men: number;
  /** 5.5: it stands on a wall, whose walk ends before it: nobody steps out past this (z in the frame that stays; null: room all round). */
  edge: number | null;
  /** 5.5: what a harpoon's crew have on their hands (springs.ts; null: no rope of theirs is out, or it is another gun). */
  haul: HaulView | null;
}

/** A harpoon's rope and drum as its crew feel them (springs.ts, Haul). */
export interface HaulView {
  state: number;
  strain: number;
  winds: boolean;
  bars: number;
  rate: number;
  since: number;
  jolt: number;
  wreck: number;
  /** How far they have come to the bars since the dart struck (0 clear of them, 1 at them). */
  near: number;
}

export function newCrewGun(): CrewGun {
  return { kind: "longGun", stage: 1, slide: 0, age: 1e6, pitch: 0.05, barrel: 1.8, drop: 1.7, lift: 0.85, turn: 0, propTurn: 0, ridden: false, men: 2, edge: null, haul: null };
}

/** The platform's height under a gun the pivot of which stands `drop` above the floor. */
export function liftOf(kind: WeaponKind, drop: number): number {
  // (5.5: the step behind a springald; the cheek of a harpoon's carriage, for whoever jumps up to lay the dart.)
  if (isBolt(kind)) return STEP;
  if (isLine(kind)) return CHEEK;
  return kind === "longGun" || kind === "chainShot" ? Math.max(0, drop - CARRIAGE_DROP) : 0;
}

/** 5.5: how high the step behind a springald is, and the cheek of a harpoon's carriage over the ground (m: springModel.ts). */
export const STEP = 0.36, CHEEK = 0.785;

export const NO_TOOL = 0, STAFF = 1, LINSTOCK_TOOL = 2;
/** 5.5: a bar, a crank or a shaft his hands are closed on, which somebody else draws (`ta` to `tb` is the way it runs). */
export const BAR = 3;
export const NO_CARRY = 0, CARTRIDGE = 1, BALL = 2, SHELL = 3;

type V3 = [number, number, number];
const _p: [number, number] = [0, 0];

/** One man: where his feet are, how he stands, what his hands work at (hw 0: they hang), and what he holds. */
export interface Figure {
  role: number;
  px: number;
  pz: number;
  /** The height of the floor under his feet (the platform's top, or 0). */
  py: number;
  face: number;
  lean: number;
  crouch: number;
  stride: number;
  hw: number;
  hl: V3;
  hr: V3;
  tool: number;
  /** The tool's head (a staff's sponge end, the linstock's burning tip) and butt. */
  ta: V3;
  tb: V3;
  carry: number;
  cp: V3;
  glow: number;
  /** His walk between two places: which way he goes (the gun's frame), how much he is walking (0 stands, 1 in his stride), how many strides he has made, and how long they are (m). */
  way: number;
  pace: number;
  strides: number;
  long: number;
  /** His hands over his ears (0 to 1): he waits for the shot like that, and keeps them there till it has gone. */
  ears: number;
  /** 5.5: how far his hips are out from over his feet (the gun's frame, m): he reaches for something. */
  ox: number;
  oz: number;
}

export function newFigure(): Figure {
  return { role: 0, px: 0, pz: 0, py: 0, face: 0, lean: 0, crouch: 0, stride: 0, hw: 0, hl: [0, 0, 0], hr: [0, 0, 0], tool: 0, ta: [0, 0, 0], tb: [0, 0, 0], carry: 0, cp: [0, 0, 0], glow: 0, way: 0, pace: 0, strides: 0, long: 1, ears: 0, ox: 0, oz: 0 };
}

export function newFigures(n = CREW_MEN): Figure[] {
  return Array.from({ length: n }, newFigure);
}

function reset(f: Figure, role: number) {
  f.role = role;
  f.hw = 0;
  f.tool = NO_TOOL;
  f.carry = NO_CARRY;
  f.glow = 0;
  f.crouch = 0;
  f.stride = 0;
  f.lean = 0;
  f.way = f.pace = f.strides = f.ears = f.ox = f.oz = 0;
  f.long = 1;
  for (const v of [f.hl, f.hr, f.ta, f.tb, f.cp]) set3(v, 0, 0, 0);
}

// --- helpers -------------------------------------------------------------------------------------------------

const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const clamp01 = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);
const sm = smooth01;
/** Progress through a window of the stage, 0 to 1. */
const win = (s: number, w: readonly [number, number]) => clamp01((s - w[0]) / (w[1] - w[0]));
const inWin = (s: number, a: number, b: number) => s >= a && s < b;
/** n strokes over u in 0..1: 0 at both ends and between, 1 at the middle of each. */
const strokes = (u: number, n: number) => 0.5 * (1 - Math.cos(2 * Math.PI * n * u));

/** How far out of the straight way from a to b he goes round something: 0 at both, 1 in the middle. */
const bulge = (s: number, a: number, b: number) => Math.sin(Math.PI * clamp01((s - a) / (b - a))) ** 2;

/** A point turned about the vertical by `a` (the same turn the gun's yaw makes): a point in a frame turned by `a` into the frame it stands in. */
export function turned(x: number, z: number, a: number, out: [number, number]) {
  const c = Math.cos(a), s = Math.sin(a);
  out[0] = x * c + z * s;
  out[1] = -x * s + z * c;
}

/** key: [stage, x, z, level, face, lean]. A man's way through the reload: smooth between the keys. */
type Key = readonly [number, number, number, number, number, number];
const key = (s: number, p: readonly [number, number, number], face: number, lean = 0): Key => [s, p[0], p[1], p[2], face, lean];
const at = (x: number, z: number, level = 0): Place => [x, z, level];

function track(keys: readonly Key[], s: number, f: Figure, lift: number) {
  let i = 0;
  while (i < keys.length - 2 && s > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1];
  const u = b[0] > a[0] ? sm((s - a[0]) / (b[0] - a[0])) : 1;
  f.px = lerp(a[1], b[1], u);
  f.pz = lerp(a[2], b[2], u);
  f.py = lift * lerp(a[3], b[3], u);
  f.face = lerp(a[4], b[4], u);
  f.lean = lerp(a[5], b[5], u);
  const dx = b[1] - a[1], dz = b[2] - a[2], far = Math.hypot(dx, dz);
  if (far > 0.1) {
    // He sets off and comes to a stand with both feet under him: a whole number of strides from place to place.
    const t = b[0] > a[0] ? clamp01((s - a[0]) / (b[0] - a[0])) : 1, n = Math.max(1, Math.round(far / 1.15));
    f.way = Math.atan2(dx, dz);
    f.pace = Math.min(1, 6 * t * (1 - t)) * Math.min(1, far / 0.4);
    f.strides = n * u;
    f.long = far / n;
  }
  if (posing) clearOfSight(posing, f);
}

/** The gun being posed (set by `poseCrew`): `track` keeps its men out of the sight's line. */
let posing: CrewGun | null = null;

/**
 * Nobody stands in the sight camera's central cone for the gun the player rides: a man who would (the gun turned on him)
 * steps aside, out to the cone's edge and the width of his shoulders. (The camera sits behind the gun and turns with it.)
 */
function clearOfSight(g: CrewGun, f: Figure) {
  if (!g.ridden || isBolt(g.kind) || isLine(g.kind)) return;
  const c = Math.cos(g.turn), s = Math.sin(g.turn);
  // Into the gun's frame (the way `inSightLine` does).
  let x = f.px * c - f.pz * s;
  const z = f.px * s + f.pz * c;
  const dz = z + SIGHT.back;
  if (dz < 0.5) return;
  const need = dz * Math.tan(SIGHT.azimuth * 1.2) + 0.25;
  if (Math.abs(x) >= need) return;
  x = x < 0 || (x === 0 && f.role % 2 === 1) ? -need : need;
  f.px = x * c + z * s;
  f.pz = -x * s + z * c;
}

/** Where a gun's muzzle is, in its frame (y from the floor). */
export function muzzleOf(g: CrewGun, o: V3): V3 {
  const mortar = g.kind === "mortar";
  turned(0, g.barrel * Math.cos(g.pitch) - (mortar ? 0 : g.slide), g.turn, _p);
  o[0] = _p[0];
  o[1] = g.drop + g.barrel * Math.sin(g.pitch) - (mortar ? g.slide : 0);
  o[2] = _p[1];
  return o;
}

/** The vent (touch hole) at the top of the breech, in the gun's frame. */
function ventOf(g: CrewGun, o: V3): V3 {
  const mortar = g.kind === "mortar";
  turned(0, (g.kind === "swivel" ? -0.3 : mortar ? -0.2 : -0.72) - (mortar ? 0 : g.slide), g.turn, _p);
  o[0] = _p[0];
  o[1] = g.drop + (g.kind === "swivel" ? 0.08 : mortar ? 0.4 : 0.25) - (mortar ? g.slide : 0);
  o[2] = _p[1];
  return o;
}

const _m: V3 = [0, 0, 0];
const _v: V3 = [0, 0, 0];
const _w: V3 = [0, 0, 0];

const set3 = (o: V3, x: number, y: number, z: number) => {
  o[0] = x;
  o[1] = y;
  o[2] = z;
};

/** The point in front of a man's chest. */
function chest(f: Figure, ahead: number, up: number, o: V3): V3 {
  o[0] = f.px + Math.sin(f.face) * ahead;
  o[1] = f.py + up;
  o[2] = f.pz + Math.cos(f.face) * ahead;
  return o;
}

/** Both hands about one point, `apart` either side of it across his body. */
function bothHands(f: Figure, x: number, y: number, z: number, apart = 0.1) {
  const lx = Math.cos(f.face), lz = -Math.sin(f.face);
  set3(f.hl, x + lx * apart, y, z + lz * apart);
  set3(f.hr, x - lx * apart, y, z - lz * apart);
  f.hw = 1;
}

/** The way a man looks, from where he stands to a point. */
const faceTo = (px: number, pz: number, x: number, z: number) => Math.atan2(x - px, z - pz);

/**
 * The staff (a sponge one end, a rammer the other), worked from where he stands: a pole through the muzzle's lip and
 * the point in front of his chest, its head `ins` metres into the bore (it slides through his hands; the barrel hides
 * the part inside).
 */
function pole(f: Figure, g: CrewGun, ins: number) {
  muzzleOf(g, _m);
  chest(f, 0.45, f.py ? 1.2 : 1.2, _v);
  let dx = _v[0] - _m[0], dy = _v[1] - _m[1], dz = _v[2] - _m[2];
  const d = Math.hypot(dx, dy, dz) || 1;
  dx /= d;
  dy /= d;
  dz /= d;
  const h = 0.15 - ins;
  set3(f.ta, _m[0] + dx * h, _m[1] + dy * h, _m[2] + dz * h);
  set3(f.tb, f.ta[0] + dx * POLE, f.ta[1] + dy * POLE, f.ta[2] + dz * POLE);
  const gap = Math.min(0.55, Math.max(0.3, d - 0.3));
  set3(f.hr, _v[0], _v[1], _v[2]);
  set3(f.hl, _v[0] + dx * gap, _v[1] + dy * gap, _v[2] + dz * gap);
  f.tool = STAFF;
  f.hw = 1;
}

/** The staff stood upright at his side, a hand on it. */
function poleRest(f: Figure) {
  const x = f.px - Math.cos(f.face) * 0.3 + Math.sin(f.face) * 0.15, z = f.pz + Math.sin(f.face) * 0.3 + Math.cos(f.face) * 0.15;
  // Head down on the floor, the butt up.
  set3(f.ta, x, f.py, z);
  set3(f.tb, x, f.py + POLE, z);
  set3(f.hr, x, f.py + 1.05, z);
  set3(f.hl, x, f.py + 1.4, z);
  f.tool = STAFF;
  f.hw = 1;
}

/** The linstock in the gunner's hands: upright at his side (w 0), or its tip held to the vent (w 1). */
function linstock(f: Figure, g: CrewGun, w: number) {
  ventOf(g, _m);
  chest(f, 0.35, 1.15, _v);
  const ux = _v[0] + Math.sin(f.face) * 0.2, uy = _v[1] + 0.95, uz = _v[2] + Math.cos(f.face) * 0.2;
  const tx = lerp(ux, _m[0], w), ty = lerp(uy, _m[1] + 0.06, w), tz = lerp(uz, _m[2], w);
  set3(f.ta, tx, ty, tz);
  let dx = _v[0] - tx, dy = _v[1] - ty, dz = _v[2] - tz;
  const d = Math.hypot(dx, dy, dz) || 1;
  dx /= d;
  dy /= d;
  dz /= d;
  set3(f.tb, tx + dx * LINSTOCK, ty + dy * LINSTOCK, tz + dz * LINSTOCK);
  set3(f.hl, tx + dx * 0.75, ty + dy * 0.75, tz + dz * 0.75);
  set3(f.hr, tx + dx * 1.2, ty + dy * 1.2, tz + dz * 1.2);
  f.tool = LINSTOCK_TOOL;
  f.glow = 1;
  f.hw = 1;
}

/** The gunner's match: held to the vent for the moment of the shot and just after, hovering near it at the ready (at the gun you ride he keeps it upright at his side: held out, it lay across the view). */
function gunnerMatch(f: Figure, g: CrewGun) {
  const touch = g.age < 0.5 ? 1 - sm((g.age - 0.08) / 0.4) : 0;
  const ready = g.ridden ? 0 : 0.55 * sm((g.stage - 0.9) / 0.1);
  linstock(f, g, Math.max(touch, ready));
}

/** The gunner's mate has his fingers in his ears from when the gun is ready until its thunder has gone by. */
function deaf(f: Figure, g: CrewGun) {
  f.ears = Math.max(sm((g.stage - 0.97) / 0.03), g.age < 0 ? 0 : 1 - sm((g.age - 0.7) / 0.5)) * (1 - f.pace);
}

/** The flinch of the shot: the men lean away and crouch a little as it fires. */
function flinch(f: Figure, g: CrewGun, amount: number) {
  const a = g.age;
  const k = a < 0 ? 0 : a < 0.08 ? a / 0.08 : Math.max(0, 1 - (a - 0.08) / 0.8);
  f.lean -= amount * k;
  f.crouch += 0.1 * k;
}

/** A man reaching down into a box (or garland), coming up with the cargo (`kind`) once `u` passes the half. */
function fetch(f: Figure, at: readonly [number, number], turn: number, u: number, kind: number) {
  turned(at[0], at[1], turn, _p);
  const bend = Math.sin(clamp01(u) * Math.PI);
  f.lean = lerp(f.lean, 0.7, bend);
  f.crouch = 0.25 * bend;
  const got = u > 0.5;
  chest(f, 0.3, lerp(0.35, 1.0, sm((u - 0.5) / 0.5)), _v);
  const x = got ? _v[0] : _p[0], y = got ? _v[1] : f.py + 0.4, z = got ? _v[2] : _p[1];
  bothHands(f, x, y, z, 0.12);
  if (got) {
    f.carry = kind;
    set3(f.cp, x, y, z);
  }
}

/** Cargo held at the chest. */
function hold(f: Figure, kind: number) {
  chest(f, 0.38, 1.1, _v);
  bothHands(f, _v[0], _v[1], _v[2], 0.13);
  f.carry = kind;
  set3(f.cp, _v[0], _v[1], _v[2]);
}

/** Cargo put into the muzzle: from the chest to the lip, then in (gone by the end). */
function putIn(f: Figure, g: CrewGun, u: number, kind: number) {
  muzzleOf(g, _m);
  chest(f, 0.38, 1.1, _v);
  const a = sm(u / 0.7);
  const x = lerp(_v[0], _m[0], a), y = lerp(_v[1], _m[1], a), z = lerp(_v[2], _m[2], a);
  f.lean = lerp(f.lean, 0.3, a);
  bothHands(f, x, y, z, 0.12);
  if (u < 0.85) {
    f.carry = kind;
    set3(f.cp, x, y, z);
  }
}

/** Both hands on a cheek's top at z (side +1 the left cheek), stepping into it. */
function pushCheek(f: Figure, g: CrewGun, side: number, z: number) {
  turned(0.42 * side, z, g.turn, _p);
  bothHands(f, _p[0], g.drop - 0.25, _p[1], 0.2);
  f.crouch += 0.1;
  f.stride = 0.4;
}

// --- the long gun and the chain shot -------------------------------------------------------------------------

/** Both men of a long gun or a chain shot: the layer (the match, the sponge, the shot, the rammer) and the loader (the powder). Both run the gun out. */
function longTwo(g: CrewGun, out: Figure[]) {
  const P = PLACES[g.kind];
  const s = g.stage;
  const lift = g.lift;
  const { frontR: fr, frontL: fl, rest, gunnerReady: gr } = P;
  const muz = muzzleOf(g, _w);
  const aimR = faceTo(fr[0], fr[1], muz[0], muz[2]);
  const aimL = faceTo(fl[0], fl[1], muz[0], muz[2]);
  const pushZ = P.pushZ - g.slide;
  const pushR = at(fr[0], pushZ - 0.4, 1);
  const pushL = at(fl[0], pushZ - 0.4, 1);
  const boxAt = at(P.boxAt[0], P.boxAt[1]);
  const ammoAt = at(P.ammoAt[0], P.ammoAt[1]);
  turned(P.box[0], P.box[1], g.propTurn, _p);
  const faceBox = faceTo(boxAt[0], boxAt[1], _p[0], _p[1]);
  turned(P.ammo[0], P.ammo[1], g.propTurn, _p);
  const faceAmmo = faceTo(ammoAt[0], ammoAt[1], _p[0], _p[1]);
  const pushing = s >= 0.78 && s <= 0.9;

  // The layer: the match at the breech; the sponge; the shot from the garland; the rammer; leans on the right cheek to run out
  {
    const f = out[LAYER];
    reset(f, LAYER);
    track(
      [
        key(0, gr, 0.3),
        key(0.02, rest[0], 0.2),
        key(0.13, fr, aimR, 0.1),
        key(0.24, fr, aimR, 0.1),
        key(0.33, ammoAt, faceAmmo),
        key(0.39, ammoAt, faceAmmo),
        key(0.48, fr, aimR, 0.1),
        key(0.72, fr, aimR, 0.1),
        key(0.78, pushR, 0.1, 0.35),
        key(0.9, pushR, 0.1, 0.35),
        key(0.99, gr, 0.3),
        key(1, gr, 0.3),
      ],
      s,
      f,
      lift,
    );
    if (inWin(s, 0.13, 0.24)) {
      const ins = 0.5 * strokes((s - 0.13) / 0.11, 2);
      f.lean += 0.25 * ins;
      pole(f, g, ins);
    } else if (inWin(s, 0.33, 0.39)) fetch(f, P.ammo, g.propTurn, (s - 0.33) / 0.06, BALL);
    else if (inWin(s, 0.39, 0.48)) hold(f, BALL);
    else if (inWin(s, 0.48, 0.51)) putIn(f, g, (s - 0.48) / 0.03, BALL);
    else if (inWin(s, 0.55, 0.72)) {
      const ins = 0.55 * strokes((s - 0.55) / 0.17, 2);
      f.lean += 0.3 * ins;
      f.crouch = 0.08 * ins;
      pole(f, g, ins);
    } else if (pushing) {
      poleRest(f);
      pushCheek(f, g, -1, pushZ);
    } else if (s < 0.06 || s > 0.94) gunnerMatch(f, g);
    else poleRest(f);
    flinch(f, g, 0.4);
  }
  // The loader: the cartridge from the box to the muzzle, then leans on the left cheek to run out
  {
    const f = out[LOADER];
    reset(f, LOADER);
    track(
      [
        key(0, rest[1], 2.5),
        key(0.02, rest[1], 2.5),
        key(0.1, boxAt, faceBox),
        key(0.14, boxAt, faceBox),
        key(0.27, fl, aimL, 0.1),
        key(0.36, fl, aimL, 0.1),
        key(0.53, rest[1], 2.5),
        key(0.72, rest[1], 2.5),
        key(0.78, pushL, -0.1, 0.35),
        key(0.9, pushL, -0.1, 0.35),
        key(0.99, rest[1], 2.5),
        key(1, rest[1], 2.5),
      ],
      s,
      f,
      lift,
    );
    if (inWin(s, 0.1, 0.14)) fetch(f, P.box, g.propTurn, (s - 0.1) / 0.04, CARTRIDGE);
    else if (inWin(s, 0.14, 0.3)) hold(f, CARTRIDGE);
    else if (inWin(s, 0.3, 0.34)) putIn(f, g, (s - 0.3) / 0.04, CARTRIDGE);
    else if (pushing) pushCheek(f, g, 1, pushZ);
    else deaf(f, g);
    flinch(f, g, 0.25);
  }
}

/** One man at a long gun or a chain shot does all of it in turn: the sponge, the powder from the box, the shot from the garland, the rammer, the run out. */
function longOne(g: CrewGun, out: Figure[]) {
  const P = PLACES[g.kind];
  const s = g.stage;
  const lift = g.lift;
  const { frontR: fr, frontL: fl, rest, gunnerReady: gr } = P;
  const muz = muzzleOf(g, _w);
  const aimR = faceTo(fr[0], fr[1], muz[0], muz[2]);
  const aimL = faceTo(fl[0], fl[1], muz[0], muz[2]);
  const pushZ = P.pushZ - g.slide;
  const pushR = at(fr[0], pushZ - 0.4, 1);
  const boxAt = at(P.boxAt[0], P.boxAt[1]);
  const ammoAt = at(P.ammoAt[0], P.ammoAt[1]);
  turned(P.box[0], P.box[1], g.propTurn, _p);
  const faceBox = faceTo(boxAt[0], boxAt[1], _p[0], _p[1]);
  turned(P.ammo[0], P.ammo[1], g.propTurn, _p);
  const faceAmmo = faceTo(ammoAt[0], ammoAt[1], _p[0], _p[1]);
  const f = out[LAYER];
  reset(f, LAYER);
  track(
    [
      key(0, gr, 0.3),
      key(0.02, rest[0], 0.2),
      key(0.09, fr, aimR, 0.1),
      key(0.16, fr, aimR, 0.1),
      key(0.27, boxAt, faceBox),
      key(0.3, boxAt, faceBox),
      key(0.39, fl, aimL, 0.1),
      key(0.43, fl, aimL, 0.1),
      key(0.52, ammoAt, faceAmmo),
      key(0.56, ammoAt, faceAmmo),
      key(0.63, fr, aimR, 0.1),
      key(0.75, fr, aimR, 0.1),
      key(0.82, pushR, 0.1, 0.35),
      key(0.93, pushR, 0.1, 0.35),
      key(0.99, gr, 0.3),
      key(1, gr, 0.3),
    ],
    s,
    f,
    lift,
  );
  if (inWin(s, 0.09, 0.16)) {
    const ins = 0.5 * strokes((s - 0.09) / 0.07, 2);
    f.lean += 0.25 * ins;
    pole(f, g, ins);
  } else if (inWin(s, 0.27, 0.3)) fetch(f, P.box, g.propTurn, (s - 0.27) / 0.03, CARTRIDGE);
  else if (inWin(s, 0.3, 0.39)) hold(f, CARTRIDGE);
  else if (inWin(s, 0.39, 0.43)) putIn(f, g, (s - 0.39) / 0.04, CARTRIDGE);
  else if (inWin(s, 0.52, 0.56)) fetch(f, P.ammo, g.propTurn, (s - 0.52) / 0.04, BALL);
  else if (inWin(s, 0.56, 0.63)) hold(f, BALL);
  else if (inWin(s, 0.63, 0.67)) putIn(f, g, (s - 0.63) / 0.04, BALL);
  else if (inWin(s, 0.67, 0.76)) {
    const ins = 0.55 * strokes((s - 0.67) / 0.09, 2);
    f.lean += 0.3 * ins;
    f.crouch = 0.08 * ins;
    pole(f, g, ins);
  } else if (s >= 0.82 && s <= 0.93) {
    poleRest(f);
    pushCheek(f, g, -1, pushZ);
  } else if (s < 0.06 || s > 0.96) gunnerMatch(f, g);
  else poleRest(f);
  flinch(f, g, 0.4);
}

// --- the mortar ----------------------------------------------------------------------------------------------

function mortarCrew(g: CrewGun, out: Figure[], men: number) {
  const P = PLACES.mortar;
  const s = g.stage;
  const { frontR: fr, frontL: fl, rest, gunnerReady: gr } = P;
  const muz = muzzleOf(g, _w);
  const aimR = faceTo(fr[0], fr[1], muz[0], muz[2]);
  const aimL = faceTo(fl[0], fl[1], muz[0], muz[2]);
  const boxAt = at(P.boxAt[0], P.boxAt[1]);
  const ammoAt = at(P.ammoAt[0], P.ammoAt[1]);
  const faceBox = Math.PI * 0.6;
  turned(P.ammo[0], P.ammo[1], g.propTurn, _p);
  const faceAmmo = faceTo(ammoAt[0], ammoAt[1], _p[0], _p[1]);
  if (men === 1) {
    // One man: the swab, the powder, then the shell, lifted from its crate and put into the muzzle alone.
    const f = out[LAYER];
    reset(f, LAYER);
    track(
      [
        key(0, gr, 0.3),
        key(0.05, rest[0], 0.2),
        key(0.1, fr, aimR, 0.1),
        key(0.26, fr, aimR, 0.1),
        key(0.32, boxAt, faceBox),
        key(0.36, boxAt, faceBox),
        key(0.42, fl, aimL, 0.1),
        key(0.48, fl, aimL, 0.1),
        key(0.54, ammoAt, faceAmmo),
        key(0.6, ammoAt, faceAmmo),
        key(0.7, fr, aimR, 0.1),
        key(0.79, fr, aimR, 0.1),
        key(0.86, rest[0], 0.2),
        key(0.92, gr, 0.3),
        key(1, gr, 0.3),
      ],
      s,
      f,
      0,
    );
    if (inWin(s, 0.1, 0.26)) {
      const ins = 0.5 * strokes((s - 0.1) / 0.16, 2);
      f.lean += 0.25 * ins;
      pole(f, g, ins);
    } else if (inWin(s, 0.32, 0.36)) fetch(f, P.box, g.propTurn, (s - 0.32) / 0.04, CARTRIDGE);
    else if (inWin(s, 0.36, 0.42)) hold(f, CARTRIDGE);
    else if (inWin(s, 0.42, 0.48)) putIn(f, g, (s - 0.42) / 0.06, CARTRIDGE);
    else if (inWin(s, 0.54, 0.6)) fetch(f, P.ammo, g.propTurn, (s - 0.54) / 0.06, SHELL);
    else if (inWin(s, 0.6, 0.7)) hold(f, SHELL);
    else if (inWin(s, 0.7, 0.79)) putIn(f, g, (s - 0.7) / 0.09, SHELL);
    else if (s < 0.08 || s > 0.9) gunnerMatch(f, g);
    else poleRest(f);
    flinch(f, g, 0.4);
    return;
  }
  // The shell: the two men take it from the crate (ends of it), carry it in front of the bed, and lift it into the muzzle.
  const shellFrom = [at(P.ammo[0], P.ammo[1] + 0.8), at(P.ammo[0], P.ammo[1] - 0.8)];
  const shellTo = [at(-0.6, 1.3), at(0.6, 1.3)];
  const faceFrom = (i: number) => faceTo(shellFrom[i][0], shellFrom[i][1], P.ammo[0], P.ammo[1]);
  const faceInto = (i: number) => faceTo(shellTo[i][0], shellTo[i][1], 0, 1.3);
  // The layer: the match, the sponge, then one end of the shell
  {
    const f = out[LAYER];
    reset(f, LAYER);
    track(
      [
        key(0, gr, 0.3),
        key(0.06, rest[0], 0.2),
        key(0.14, fr, aimR, 0.1),
        key(0.3, fr, aimR, 0.1),
        key(0.38, rest[0], 0.2),
        key(0.5, rest[0], 0.2),
        key(0.55, shellFrom[0], faceFrom(0)),
        key(0.6, shellFrom[0], faceFrom(0)),
        key(0.7, shellTo[0], faceInto(0)),
        key(0.76, shellTo[0], faceInto(0)),
        key(0.84, rest[0], 0.2),
        key(0.9, gr, 0.3),
        key(1, gr, 0.3),
      ],
      s,
      f,
      0,
    );
    if (inWin(s, 0.14, 0.3)) {
      const ins = 0.5 * strokes((s - 0.14) / 0.16, 3);
      f.lean += 0.25 * ins;
      pole(f, g, ins);
    } else if (s < 0.08 || s > 0.9) gunnerMatch(f, g);
    else if (!inWin(s, MORTAR_SPLITS.shell[0] + 0.05, MORTAR_SPLITS.shell[1])) poleRest(f);
    flinch(f, g, 0.4);
  }
  // The loader: the powder, then the other end of the shell
  {
    const f = out[LOADER];
    reset(f, LOADER);
    track(
      [
        key(0, rest[1], 2.5),
        key(0.3, rest[1], 2.5),
        key(0.33, boxAt, faceBox),
        key(0.36, boxAt, faceBox),
        key(0.41, fl, aimL, 0.1),
        key(0.45, fl, aimL, 0.1),
        key(0.5, rest[1], 2.5),
        key(0.55, shellFrom[1], faceFrom(1)),
        key(0.6, shellFrom[1], faceFrom(1)),
        key(0.7, shellTo[1], faceInto(1)),
        key(0.76, shellTo[1], faceInto(1)),
        key(0.82, rest[1], 2.5),
        key(1, rest[1], 2.5),
      ],
      s,
      f,
      0,
    );
    if (inWin(s, 0.3, 0.36)) fetch(f, P.box, g.propTurn, (s - 0.3) / 0.06, CARTRIDGE);
    else if (inWin(s, 0.36, 0.41)) hold(f, CARTRIDGE);
    else if (inWin(s, 0.41, 0.48)) putIn(f, g, (s - 0.41) / 0.07, CARTRIDGE);
    else deaf(f, g);
    flinch(f, g, 0.25);
  }
  // The shell between the two: lifted from the crate (0.55 to 0.62), carried (to 0.7), raised into the muzzle (to 0.78).
  if (s >= 0.55 && s < 0.78) {
    const a = out[LAYER], b = out[LOADER];
    const mx = (a.px + b.px) / 2, mz = (a.pz + b.pz) / 2;
    const lift1 = sm((s - 0.55) / 0.07);
    const into = sm((s - 0.7) / 0.08);
    const x = lerp(mx, muz[0], into), z = lerp(mz, muz[2], into);
    const y = lerp(0.15 + 0.75 * lift1, muz[1], into);
    for (const f of [a, b]) {
      const sideX = f === a ? -0.2 : 0.2;
      bothHands(f, x, y, z, 0.0);
      set3(f.hl, x + sideX, y, z);
      set3(f.hr, x + sideX, y, z);
      f.tool = NO_TOOL;
      f.lean = 0.15 + 0.2 * into;
    }
    a.carry = SHELL;
    set3(a.cp, x, y, z);
    if (s >= 0.76) a.carry = NO_CARRY;
  }
}

// --- the swivel ----------------------------------------------------------------------------------------------

function swivelCrew(g: CrewGun, out: Figure[], men: number) {
  const P = PLACES.swivel;
  const s = g.stage;
  const f = out[LAYER];
  reset(f, LAYER);
  const breech = at(-0.6, -0.2);
  const tiller = P.gunnerReady;
  const faceX = Math.PI / 2;
  track([key(0, tiller, faceX), key(0.08, at(-0.9, -0.7), faceX - 0.2), key(0.16, breech, faceX), key(0.5, breech, faceX), key(0.62, tiller, faceX), key(1, tiller, faceX)], s, f, 0);
  ventOf(g, _m);
  if (inWin(s, 0.16, 0.5)) {
    // A short stroke at the breech: the hands work along it.
    const u = (s - 0.16) / 0.34;
    const k = strokes(u, 4);
    f.lean = 0.45;
    turned(0, -0.3 - g.slide + 0.12 * (k - 0.5), g.turn, _p);
    bothHands(f, _p[0], g.drop + 0.02, _p[1], 0.1);
  } else {
    gunnerMatch(f, g);
    // One hand on the tiller.
    turned(0, -0.9 - g.slide, g.turn, _p);
    set3(f.hr, _p[0], g.drop - 0.02, _p[1]);
    f.lean = 0.3;
  }
  flinch(f, g, 0.5);
  if (men < 2) return;
  // The loader stands on the other side and hands the charge across while the layer works at the breech.
  const l = out[LOADER];
  reset(l, LOADER);
  const post = P.rest[1];
  track([key(0, post, -faceX), key(1, post, -faceX)], s, l, 0);
  if (inWin(s, 0.16, 0.5)) {
    const k = strokes((s - 0.16) / 0.34, 2);
    l.lean = 0.3;
    turned(0.3, -0.3 - g.slide - 0.08 * k, g.turn, _p);
    bothHands(l, _p[0], g.drop + 0.02, _p[1], 0.08);
  } else deaf(l, g);
  flinch(l, g, 0.25);
}

/**
 * An engine's two men: while it swings they stand back and look up; they wind it down again, each at his end of the winch
 * (a trebuchet's stand behind its wheels and haul the handles down, hand over hand; a catapult's turn a crank); the loader
 * brings the stones; then both go back to their posts. With one man he winds, and then loads.
 */
function engineCrew(g: CrewGun, out: Figure[], men: number) {
  const kind = g.kind === "trebuchet" ? "trebuchet" : "catapult", big = kind === "trebuchet";
  const P = PLACES[kind], S = ENGINE_SPLITS[kind], s = g.stage;
  for (let i = 0; i < men; i++) {
    const f = out[i], side = i === 0 ? -1 : 1, mine = (p: readonly [number, number]): Place => [p[0] * side, p[1], 0];
    reset(f, i);
    const rest = P.rest[i], back = i === 0 ? P.frontR : P.frontL, work = mine(P.boxAt), loads = i === men - 1;
    const facing = big ? 0 : faceTo(work[0], work[1], 0, work[1]), up = faceTo(back[0], back[1], 0, 0);
    track([key(0, rest, up), key(S.swing[1] * 0.35, back, up, -0.16), key(S.swing[1], back, up, -0.16), key(S.wind[0] + 0.03, work, facing, 0.12), key(S.wind[1], work, facing, 0.12), ...(loads ? [key(S.load[0] + (S.load[1] - S.load[0]) * 0.45, mine(P.ammoAt), faceTo(P.ammoAt[0] * side, P.ammoAt[1], P.ammo[0] * side, P.ammo[1]), 0.5)] : []), key(S.load[1], rest, 0), key(1, rest, 0)], s, f, 0);
    if (inWin(s, S.wind[0] + 0.03, S.wind[1])) {
      const a = wound(kind, s) * WINCH_TURNS[kind] * Math.PI * 2, x = P.box[0] * side;
      if (big) {
        // Eight handles to a wheel: one hand hauls its own down while the other reaches up for the next.
        const grip = (u: number, o: V3) => {
          const k = u - Math.floor(u), down = k < 0.7 ? k / 0.7 : 1 - (k - 0.7) / 0.3, t = lerp(2.05, 3.35, sm(down));
          set3(o, x, 1.9 + Math.sin(t) * 1.22, P.box[1] + Math.cos(t) * 1.22);
        };
        const u = (a * 8) / (Math.PI * 2) / 2;
        grip(u, f.hl);
        grip(u + 0.5, f.hr);
        f.hl[0] += 0.1;
        f.hr[0] -= 0.1;
        f.lean = 0.14 + 0.14 * strokes(u * 2 - Math.floor(u * 2), 1);
        f.crouch = 0.05 + 0.1 * strokes(u * 2 - Math.floor(u * 2), 1);
      } else {
        const t = a * side + (side > 0 ? 0.6 : 0);
        set3(f.hl, x, 0.95 + Math.sin(t) * 0.5, P.box[1] + Math.cos(t) * 0.5);
        set3(f.hr, x, 0.95 + Math.sin(t) * 0.42, P.box[1] + Math.cos(t) * 0.42);
        f.lean = 0.24 + Math.cos(t) * 0.12;
        f.crouch = 0.08 - Math.sin(t) * 0.06;
      }
      f.hw = 1;
    } else if (loads && inWin(s, S.load[0], S.load[1])) {
      const u = win(s, S.load);
      if (u > 0.3 && u < 0.92) {
        chest(f, 0.42, lerp(0.75, 1.05, sm((u - 0.3) / 0.3)), _v);
        bothHands(f, _v[0], _v[1], _v[2], 0.14);
        if (!big) {
          f.carry = BALL;
          set3(f.cp, _v[0], _v[1] + 0.06, _v[2]);
        }
      }
    }
  }
}

// --- rope and spring -----------------------------------------------------------------------------------------

/** Both hands closed on something that runs from a towards b, the one at `p`, the other at `q` along it (m from a). */
function gripOn(f: Figure, a: V3, dx: number, dy: number, dz: number, l: number, r: number, w = 1) {
  set3(f.hl, a[0] + dx * l, a[1] + dy * l, a[2] + dz * l);
  set3(f.hr, a[0] + dx * r, a[1] + dy * r, a[2] + dz * r);
  set3(f.ta, a[0], a[1], a[2]);
  set3(f.tb, a[0] + dx, a[1] + dy, a[2] + dz);
  f.tool = BAR;
  f.hw = w;
}

/** On a wall nobody steps off the walk as the gun turns: he stays at its edge, and reaches. */
function onWalk(g: CrewGun, f: Figure) {
  if (g.edge === null) return;
  turned(f.px, f.pz, -g.propTurn, _p);
  if (_p[1] <= g.edge) return;
  turned(_p[0], g.edge, g.propTurn, _p);
  f.px = _p[0];
  f.pz = _p[1];
}

const _o: number[] = [0, 0, 0, 0, 0];
/** How far from over his feet a man gets hold of something without letting himself fall on it (m). */
const NEAR = 0.86;
/** His hands under the bolt, or the dart, he is laying: `from` and `to` along it from its middle (m, towards its point), or as near to that as he can get hold of it; at the last he pushes at its tail. `swap`: which of them has his left hand (0 the one before, 1 the one behind). */
function handsUnder(f: Figure, g: CrewGun, kind: "springald" | "harpoon", u: number, from: number, to: number, swap: number) {
  const o = carriedAt(kind, u, g.propTurn, g.pitch, _o), cn = Math.cos(o[3]), dx = Math.sin(o[4]) * cn, dy = -Math.sin(o[3]), dz = Math.cos(o[4]) * cn;
  set3(_v, o[0], g.drop + o[1], o[2]);
  const x = f.px - o[0], z = f.pz - o[2], by = x * dx + z * dz, off = x * x + z * z - by * by, far = Math.sqrt(Math.max(0.01, NEAR * NEAR - off)), tail = -(kind === "harpoon" ? LINE.length : BOLT.length) / 2 + 0.06;
  const head = Math.max(tail + 0.05, Math.min(to, by + far)), rear = Math.max(tail, Math.min(head - Math.min(to - from, 0.3), Math.max(from, by - far)));
  gripOn(f, _v, dx, dy, dz, lerp(head, rear, swap), lerp(rear, head, swap));
}

/** From the joint of a man's shoulder to the hollow of his hand, his arm straight; and how far he can put his hips out from over his feet and still stand (m). */
const ARM = 0.56, OUT = 0.45;
/**
 * A man goes after what his hands are at: he turns to it, goes down to it when it lies low, and when it is further off than his arms are long he puts
 * his hips out over his feet. (His shoulders are where crews.ts has them, near enough.)
 */
function reachOut(f: Figure) {
  if (f.hw < 0.01) return;
  const mx = (f.hl[0] + f.hr[0]) / 2 - f.px, mz = (f.hl[2] + f.hr[2]) / 2 - f.pz;
  let b = Math.atan2(mx, mz) - f.face;
  b -= 2 * Math.PI * Math.round(b / (2 * Math.PI));
  // (Not to what is right over his head.)
  b *= sm((Math.hypot(mx, mz) - 0.14) / 0.3);
  const more = Math.abs(b) > 0.7 ? b - 0.7 * Math.sign(b) : 0;
  f.face += more * f.hw;
  b -= more;
  const L = f.lean + 0.04, way = f.face + 0.4 * b, wide = f.face + 0.55 * b, sx = Math.cos(wide) * MAN_WIDE, sz = -Math.sin(wide) * MAN_WIDE;
  for (let n = 0; n < 4; n++) {
    const ahead = -0.16 * Math.sin(Math.max(0, f.lean)) - 0.1 * f.crouch + 0.13 * Math.sin(0.45 * L) + 0.195 * Math.sin(0.75 * L) + 0.165 * Math.sin(L), high = f.py + 0.929 - f.crouch - 0.05 * Math.max(0, f.lean) + 0.13 * Math.cos(0.45 * L) + 0.195 * Math.cos(0.75 * L) + 0.165 * Math.cos(L);
    for (const h of [f.hl, f.hr]) {
      const side = h === f.hl ? 1 : -1, dx = h[0] - (f.px + f.ox + ahead * Math.sin(way) + side * sx), dz = h[2] - (f.pz + f.oz + ahead * Math.cos(way) + side * sz), dy = h[1] - high, d = Math.hypot(dx, dz);
      if (d * d + dy * dy <= ARM * ARM) continue;
      if (dy < -0.44 && n < 3) f.crouch += Math.min(0.3, (-0.44 - dy) * 0.5) * f.hw;
      const e = (d - Math.sqrt(Math.max(0.03, ARM * ARM - dy * dy))) * f.hw;
      if (e <= 0 || d < 1e-4) continue;
      f.ox += (dx / d) * e;
      f.oz += (dz / d) * e;
    }
    const out = Math.hypot(f.ox, f.oz);
    if (out > OUT) {
      f.ox *= OUT / out;
      f.oz *= OUT / out;
    }
  }
}
/** Half the breadth of his shoulders (m). */
const MAN_WIDE = 0.222;

/** Where a crank's handle is (`side`: -1 the gunner's right), at a stage of the reload. */
function handleAt(g: CrewGun, side: number, o: V3): V3 {
  const a = CRANK.from + crankAt(SPRINGALD, g.stage), y = CRANK.y + side * CRANK.r * Math.cos(a), z = CRANK.z + side * CRANK.r * Math.sin(a), c = Math.cos(g.pitch), s = Math.sin(g.pitch);
  set3(o, side * CRANK.x, g.drop + y * c + z * s, z * c - y * s);
  return o;
}

/**
 * A springald's two men: both wind, each at his own crank; the one at the right has the next bolt off the rack before the last
 * turn is done, and lays it over the winch into its groove; then he has his hand on the release. Alone, he does all of it.
 */
function springCrew(g: CrewGun, out: Figure[], men: number) {
  const P = PLACES.springald, s = g.stage, { wind, out: runs } = SPRINGALD.splits;
  // (The rack stays where it is when the bow turns.)
  turned(P.frontR[0], P.frontR[1], g.propTurn, _p);
  const rack: Place = [Math.min(_p[0], -0.66), _p[1], 1];
  for (let i = 0; i < men; i++) {
    const f = out[i], side = i === 0 ? -1 : 1, lays = i === 0, work: Place = [P.boxAt[0] * side, P.boxAt[1], 1], inward = faceTo(work[0], work[1], side * 0.3, CRANK.z), rest = P.rest[i], ready = lays ? P.gunnerReady : rest;
    reset(f, i);
    const off = lays ? 0.585 : wind[1], ahead = -side * 0.12;
    track([
      key(0, ready, ahead), key(0.03, ready, ahead), key(runs[1], work, inward, 0.1), key(off, work, inward, 0.1),
      ...(lays ? [key(0.65, rack, g.propTurn, 0.5), key(0.69, rack, g.propTurn + 0.1, 0.3), key(0.78, P.frontR, 0.4, 0.14), key(0.9, P.frontR, 0.5, 0.4), key(0.97, ready, 0.45)] : [key(0.8, rest, ahead)]),
      key(1, ready, lays ? 0.45 : ahead),
    ], s, f, g.lift);
    onWalk(g, f);
    const u = laidAt(SPRINGALD, s);
    if (inWin(s, wind[0], off)) {
      // Round and round: his back goes with it.
      const h = handleAt(g, side, _w), up = (h[1] - g.drop) / CRANK.r, along = (h[2] - CRANK.z) / CRANK.r;
      gripOn(f, h, 1, 0, 0, side > 0 ? 0.07 : -0.05, side > 0 ? -0.05 : 0.07);
      f.lean = 0.24 - 0.16 * up;
      f.crouch = 0.08 - 0.07 * up;
      f.stride = 0.3;
      f.face = inward + 0.18 * along * side;
      f.hw = Math.min(1, (s - wind[0]) / 0.015, (off - s) / 0.01 + 0.2);
    } else if (lays && s >= 0.635 && u < 0.93) {
      // (He has hold of it before it moves, and its last hand's breadth it goes by itself.)
      handsUnder(f, g, "springald", Math.max(0, u), -BOLT.length * 0.43, -BOLT.length * 0.2, 1);
      f.hw = Math.min(1, (s - 0.635) / 0.022, (0.93 - u) / 0.1);
      f.stride = 0.34;
    } else if (lays && (s > 0.95 || (g.age >= 0 && g.age < 0.36))) {
      // His hand on the release, and the cord in it; at the shot it is down.
      const pull = g.age < 0.35 ? 1 - sm((g.age - 0.12) / 0.2) : 0;
      set3(f.hl, -0.24, g.drop + 0.1 - 0.24 * pull, -1.13 - 0.1 * pull);
      chest(f, 0.16, 0.92, f.hr);
      f.hw = s > 0.95 ? sm((s - 0.95) / 0.03) : 1 - sm((g.age - 0.2) / 0.16);
      f.lean += 0.12;
    }
    flinch(f, g, 0.14);
    reachOut(f);
  }
}

/** How hard the last jolt has hold of them: up at once, and it takes a while to find one's feet. */
const reels = (h: HaulView | null): number => {
  if (!h || h.since > 1.9 || h.jolt <= 0) return 0;
  const t = h.since, long = 0.55 + 0.5 * h.jolt;
  return h.jolt * (t < 0.14 ? sm(t / 0.14) : 1 - sm((t - long) / 0.75));
};

/**
 * A harpoon's two men. The drum is hauled round by its bars: they reach up for the next one, hang their weight on it and bear
 * it down behind, quick while there is only slack to take in, slow and low when the rope is as hard as iron. When something
 * gives at the far end, or the rope does, there is nothing under their weight any more. By the same bars they draw the
 * bow; and the one at the right shoulders the next dart, jumps up on the carriage with it and lays it between the posts.
 */
function lineCrew(g: CrewGun, out: Figure[], men: number) {
  const P = PLACES.harpoon, H = g.haul, s = g.stage, runs = HARPOON.splits.out[1], G = LINE_GROUND.up, away = H !== null && H.state > 0, flies = away && H.state === 1, home = away && H.state === 4, fall = reels(H);
  // (The darts lie where they lie when the carriage turns.)
  turned(P.ammoAt[0], P.ammoAt[1], g.propTurn, _p);
  const darts: Place = [_p[0], _p[1], 0], there = g.propTurn - Math.PI / 2;
  for (let i = 0; i < men; i++) {
    const f = out[i], side = i === 0 ? -1 : 1, lays = i === 0, at: Place = [P.boxAt[0] * side, P.boxAt[1], 0], back: Place = [side * 1.16, -2.42, 0], off = lays ? 0.535 : 0.94;
    reset(f, i);
    /** How well they have hold of the bars (0 to 1): for the rope, or for the bow. */
    let hold = 0;
    if (away) {
      // (Clear of them while the rope runs out.)
      track([key(0, back, 0), key(1, at, 0)], flies ? 0 : H!.near, f, 0);
      if (flies) f.lean = -0.1;
      else hold = clamp01((H!.near - 0.75) / 0.25);
    } else {
      track([
        key(0, at, 0), key(off, at, 0),
        ...(lays ? [key(0.63, darts, there, 0.4), key(0.67, darts, there, 0.28), key(0.77, P.frontR, Math.PI / 2 - 0.5, 0.08), key(0.865, P.frontR, Math.PI / 2 - 0.25, 0.42)] : []),
        key(1, back, side * -0.08),
      ], s, f, g.lift);
      // (The slide runs out by itself, and the bars fly round: hands off till it has the string.)
      hold = clamp01(Math.min((s - runs) / 0.02, (off - 0.005 - s) / 0.02));
      // (Round the bars, not through them: out to the darts, and back from the carriage.)
      if (lays) f.px -= 0.28 * bulge(s, off, 0.63) + 0.5 * bulge(s, 0.865, 1);
    }
    if (H && H.wreck > 0.02) {
      // It lies there. They stand back and look at it; and then they put their shoulders under it.
      const up = H.wreck < 1 ? 1 : 0;
      f.px = lerp(f.px, P.rest[i][0] * 1.06, clamp01(H.wreck * 3));
      f.pz = lerp(f.pz, P.rest[i][1] - 0.15, clamp01(H.wreck * 3));
      f.py = 0;
      f.face = faceTo(f.px, f.pz, 0.5, -0.4);
      f.lean = 0.1 + 0.4 * up;
      f.crouch = 0.16 * up;
      if (up) {
        chest(f, 0.5, 0.85 + 0.35 * (1 - H.wreck), _v);
        bothHands(f, _v[0], _v[1], _v[2], 0.24);
        f.stride = 0.45;
      }
      continue;
    }
    // (What they felt the moment before it let go of them they lean against for a moment yet.)
    const k = away ? Math.max(H!.strain, H!.jolt * clamp01(1 - H!.since / 0.16)) : 0.25;
    if (hold > 0) {
      // The bar he has now, by how far they have turned: taken high before him, let go low behind.
      const quarter = Math.PI / 2, own = side < 0 ? Math.PI / 4 : 0, turn = (H ? H.bars : 0) + own, q = home ? -turn / quarter / 3.4 : -(turn + 0.35) / quarter, n = Math.floor(q), p = q - n, x = side * DRUM.x + ((((home ? 0 : n) % 2) + 2) % 2 ? 0.065 : -0.065);
      const grip = (a: number, o: V3) => set3(o, x, G + DRUM.y + Math.cos(a), DRUM.z + Math.sin(a));
      const held = -0.35 - (p < 0.8 ? p : 0.8) * quarter, r = p < 0.8 ? 0 : sm((p - 0.8) / 0.2), a = held + r * (0.8 * quarter), out2 = 0.16 * Math.sin(Math.PI * r);
      grip(a, _v);
      const dy = _v[1] - (G + DRUM.y), dz = _v[2] - DRUM.z;
      set3(_w, x, G + DRUM.y, DRUM.z - out2);
      gripOn(f, _w, 0, dy, dz, side > 0 ? 0.56 : 0.79, side > 0 ? 0.79 : 0.56);
      f.hl[0] += 0.02;
      f.hr[0] -= 0.02;
      f.hw = hold;
      // Down with it: his weight behind it, the more the harder it goes; at the last he hangs from it.
      const down = p < 0.8 ? sm(p / 0.8) : 1 - r, hard = clamp01((k - 0.2) / 0.6);
      f.lean = lerp(f.lean, lerp(0.4, lerp(0.16, -0.3, hard), down), hold);
      f.crouch = lerp(0.0, 0.14 + 0.2 * hard, down) * hold;
      f.stride = (0.35 + 0.15 * hard) * hold;
      f.pz += (0.2 * (1 - down) - 0.1 * hard * down) * hold;
      if (hard > 0.5) {
        // (He shakes with it.)
        const w = (hard - 0.5) * 0.012;
        f.hl[1] += w * Math.sin((H ? H.bars : 0) * 190);
        f.lean += w * Math.sin((H ? H.bars : 0) * 160 + i);
      }
    } else if (!away && lays) {
      const u = laidAt(HARPOON, s);
      if (s >= 0.622 && s < 0.885) {
        // (By its middle while he walks, and over his head as he turns under it: there his hands change places. He lets it down by the tail half.)
        const t = sm((u - 0.5) / 0.3);
        handsUnder(f, g, "harpoon", Math.max(0, u), lerp(-0.28, -LINE.length * 0.27, t), lerp(0.28, 0.02 - LINE.length * 0.06, t), sm((u - 0.34) / 0.2));
        f.hw = Math.min(1, (s - 0.622) / 0.025, (0.885 - s) / 0.02);
      }
    } else if (!away && !lays && s < 0.97 && s >= off - 0.01) f.lean += 0.05;
    if (fall > 0) {
      // Over backwards: arms up, and down he sits.
      f.pz -= 0.62 * fall;
      f.lean = f.lean * (1 - fall) - 0.66 * fall;
      f.crouch += 0.36 * fall * clamp01((H!.jolt - 0.35) / 0.4);
      f.stride = Math.max(f.stride, 0.5 * fall);
      const w = clamp01(fall * 1.6), lx = Math.cos(f.face), lz = -Math.sin(f.face);
      chest(f, 0.42, 1.25 - f.crouch + 0.25 * fall, _v);
      if (!f.hw) {
        set3(f.hl, _v[0], _v[1], _v[2]);
        set3(f.hr, _v[0], _v[1], _v[2]);
      }
      f.hl[0] = lerp(f.hl[0], _v[0] + lx * 0.42, w);
      f.hl[1] = lerp(f.hl[1], _v[1] + 0.12, w);
      f.hl[2] = lerp(f.hl[2], _v[2] + lz * 0.42, w);
      f.hr[0] = lerp(f.hr[0], _v[0] - lx * 0.36, w);
      f.hr[1] = lerp(f.hr[1], _v[1] - 0.08, w);
      f.hr[2] = lerp(f.hr[2], _v[2] - lz * 0.36, w);
      if (w > 0.4) f.tool = NO_TOOL;
      f.hw = Math.max(f.hw, w);
    }
    flinch(f, g, 0.3);
    reachOut(f);
  }
}

/**
 * Pose a gun's crew: fills `out` (at least two figures) with `g.men` men (0 to 2) and returns how many there are. With two,
 * the layer is the figure 0 and the loader the figure 1; with one he does the work of both. `out` positions are in the
 * gun's frame, y from its floor.
 */
export function poseCrew(g: CrewGun, out: Figure[]): number {
  const men = g.men <= 0 ? 0 : g.men >= 2 ? 2 : 1;
  if (men === 0) return 0;
  posing = g;
  if (g.kind === "longGun" || g.kind === "chainShot") (men === 2 ? longTwo : longOne)(g, out);
  else if (isEngine(g.kind)) engineCrew(g, out, men);
  else if (g.kind === "mortar") mortarCrew(g, out, men);
  else if (isBolt(g.kind)) springCrew(g, out, men);
  else if (isLine(g.kind)) lineCrew(g, out, men);
  else swivelCrew(g, out, men);
  posing = null;
  return men;
}

/** How many men stand at a gun's posts: what the household reports (0 to 2); both with no report (the Practice range, `reported` below 0); none for an empty slot or a gun not shown now. */
export function crewSizeFor(armed: string, reported: number, shown: boolean): number {
  if (armed === "" || !shown) return 0;
  return reported < 0 ? CREW_MEN : Math.min(CREW_MEN, reported);
}

/** The household's figures (content's Unit.Crew, sim's CrewAction numbers): at a gun's post the crews draw him, so the minion renderer leaves him out. */
export const UNIT_CREW = 6, ACTION_AT_GUN = 12, ACTION_AT_POST = 13, ACTION_HOIST = 14;
export function drawnByCrews(unit: number, action: number): boolean {
  return unit === UNIT_CREW && action === ACTION_AT_GUN;
}

/** Whether a point in the gun's frame (y from its floor) lies in the sight camera's central cone and the band below the crosshair. */
export function inSightLine(cx: number, y: number, cz: number, drop: number, turn = 0, scale = 1): boolean {
  // Into the gun's own frame (the sight turns with the gun).
  const c = Math.cos(turn), s = Math.sin(turn);
  const x = cx * c - cz * s, z = cx * s + cz * c;
  const dz = z + SIGHT.back;
  if (dz <= 0.05) return false;
  const az = Math.atan2(Math.abs(x), dz);
  const el = Math.atan2(y - (drop + SIGHT.up), dz);
  return az < SIGHT.azimuth * scale && el < SIGHT.above && el > -SIGHT.below;
}

/** Where a man's head stands (gun frame, y from the floor), for the sight's clear cone and for hiding. */
export function headOf(f: Figure, o: V3): V3 {
  const h = 1.62 - f.crouch;
  const lean = f.lean;
  o[0] = f.px + f.ox + Math.sin(f.face) * Math.sin(lean) * 0.6;
  o[1] = f.py + h * Math.cos(Math.min(1.2, Math.abs(lean)) * 0.8) + 0.05;
  o[2] = f.pz + f.oz + Math.cos(f.face) * Math.sin(lean) * 0.6;
  return o;
}
