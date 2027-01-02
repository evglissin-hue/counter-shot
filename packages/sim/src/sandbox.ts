// The phase 1 sandbox simulation: the masonry of both castles, the four
// Ashwright weapons with real flight (drag, wind, spin), mortar fuses, chain
// shot, grapeshot, craters and test minions. Everything that changes the
// world enters as an input tagged with its tick, so a session is just its
// inputs and replays the same on every machine.

import { BUDGET, BUILDING_KINDS, castleOfEmp, FIRE, HEAP, GREAT_GUN, HILL_MEN, HILL_SLOT, isBolt, isEngine, isGiant, isGreat, isLine, LINE_GROUND, MID_Z, PLOTS, roundDef, SLOTS_PER_CASTLE, sectionOf, GUN_HITS, HOUSEHOLD, isKeepPiece, MATCH_EMPLACEMENTS, PRACTICE_BUILDINGS, SKIP, SMOKE, STREAM, TURF, WAGON_HITS, WEAPONS, weaponOf, type BuildingKind, type BurstDef, type CastleLayout, type Emplacement, type Round, type WeaponDef } from "@keepfall/content";
import { dsqrt, hashBytes, hashString, hex8, Rng } from "@keepfall/core";
import { aimDir, clampAim, muzzle } from "./aim";
import { Army } from "./army";
import { CastleSim, DEFAULT_SIM, RUBBLE_GROUPS, type Rapier } from "./castleSim";
import { flightCoef, flightDv, type FlightCoef } from "./flight";
import {
  CHAIN_STRIDE,
  EVENT_STRIDE,
  EventKind,
  ENGINE_STRIDE,
  FIRE_STRIDE,
  KEG_STRIDE,
  LADDER_STRIDE,
  MINION_STRIDE,
  PART_STRIDE,
  PLOT_STRIDE,
  PROJECTILE_STRIDE,
  ProjectileKind,
  STONE_STRIDE,
  WORKS_STRIDE,
  type FrameData,
  type TerrainPatch,
  TORN_TEAM,
} from "./frame";
import { Carriers } from "./carriers";
import { Engines, type Thrown } from "./engines";
import { Ladders } from "./ladders";
import { Cause, isWorker, Minions, MinionState } from "./minions";
import { Mounts } from "./mounts";
import { NavGrid } from "./nav";
import { Specialists } from "./specialists";
import { Fire } from "./fire";
import { Smoke, smokeAloft } from "./smoke";
import { PlotState, Structures } from "./structures";
import { Statics } from "./statics";
import { Buttresses } from "./buttresses";
import { Organs } from "./organs";
import { SWEEP, sweptMen, type ChainMove } from "./sweep";
import { Household } from "./household";
import { Hills } from "./hills";
import { LINE_STRIDE, Lines } from "./lines";
import { BOLT_STRIDE, Bolts } from "./bolts";
import { GIANT_STRIDE, Giants } from "./giants";
import { BIT_STRIDE, OX_STRIDE, WAGON_STRIDE, Wagons } from "./wagons";
import { Terrain } from "./terrain";
import { Wind } from "./wind";
import { Gangs } from "./gangs";
import { Works } from "./works";

/** Bump whenever the same inputs would play out differently. */
export const RULES_VERSION = 28;

/** M3: what is known about a shot, for bounties and trick shots: whose gun, fired by hand or not, did it glance off stone first, did it strike a keep. */
export interface ShotInfo {
  emplacement: number;
  auto: boolean;
  glanced: boolean;
  /** 3.7: times it has skipped off the ground or the water. */
  skips: number;
  /** Tick it left the world (-1: still flying). */
  ended: number;
}

export const enum Spin {
  None = 0,
  Top = 1,
  Back = 2,
  Left = 3,
  Right = 4,
}

export type SandboxInput =
  | {
      kind: "fire";
      emplacement: number;
      yaw: number;
      pitch: number;
      /** 0..1 between the weapon's min and max muzzle speed. */
      charge: number;
      /** Mortar fuse in ticks (0 = burst on impact). */
      fuse: number;
      spin: Spin;
      /** Fired by a weapon nobody is manning (the page leaves its shots out of your trail and landing marker). */
      auto?: boolean;
      /** Reload after this shot as a multiple of the weapon's own (unmanned weapons are slower). */
      reload?: number;
      /** 3.7: 1 or 2 for another of the gun's rounds (ROUNDS: hot shot; a fire shell, a smoke shell). It fires its ordinary one if the castle cannot make the other now, or the box cannot pay for it. */
      round?: Round;
    }
  /** Phase 5: the second press of a trebuchet: let go of the sling, at the way its stone was going when the gunner pressed (rad above the level). */
  | { kind: "loose"; emplacement: number; at: number }
  /** 5.5: the harpoon's crew wind, or stop winding. */
  | { kind: "haul"; emplacement: number; on: boolean }
  | { kind: "minions"; count: number };

interface Shot {
  id: number;
  emplacement: number;
  kind: ProjectileKind;
  slots: number[];
  coef: FlightCoef;
  spin: boolean;
  /** Tick the fuse fires, or -1 (no fuse), or 0 for impact. */
  fuseAt: number;
  landed: boolean;
  joint: unknown;
  /** Fired by a weapon nobody mans. */
  auto: boolean;
  /** After M5: the men a chain shot's chain has swept so far (each only once). */
  swept?: Set<number>;
  /** 3.7: its round (1 a hot ball or a shell of pitch, 2 a shell of smoke), times it has skipped off the ground and off water, and has a hot ball come to rest. */
  round: Round;
  skips: number;
  dips: number;
  rested: boolean;
  /** Phase 5: ticks a great stone has lain still. */
  still: number;
}

/** 5.4: ticks from one throw of a giant's to the next at the soonest. */
const SHOULDER_RELOAD = WEAPONS.giant.reload;
/** Whose a giant's shoulder is: by its number, for it goes all over the field. */
const riderOf = (e: Emplacement): 0 | 1 => (e.id < SLOTS_PER_CASTLE ? 1 : 0);

export interface SandboxOptions {
  seed: number;
  minions: number;
  emplacements?: Emplacement[];
  /** Waves (a match): flow fields, marching, fighting. The Practice range goes without. */
  army?: boolean;
  /** M3: what stands on the plots at the start (with plots in the layout): the Practice range's set in both castles unless given. */
  buildings?: Array<{ castle: number; plot: number; kind: BuildingKind }>;
  /** 3.3: powder (a match's default): every shot burns charges from its gun's box, and powder boys keep the boxes filled. False: no Carriers, every fire is paid for. */
  powder?: boolean;
  /** 5.5: which castles have no powder at all: no boys to carry it (the enemy's, yours). */
  dry?: readonly [boolean, boolean];
  /** Masonry already down when the world begins (ids): it leaves the world as unbuilt plots do, with nothing falling and nothing to show for it. */
  ruin?: number[];
  /** 3.7: which castles have the timber gallery along their front wall (neither, unless given). */
  galleries?: [boolean, boolean];
  /** An ordinary battle, no siege and no duel. December 28: crews set a gun up on timber where its wall stays down (REMOUNT.timber); 5.9: a keep's floor takes two great stones (SimOptions.cracks). */
  battle?: boolean;
  /** 3.7: a steady wind of this speed (m/s) across the valley, from a side the seed picks, in place of one that turns. */
  breeze?: number;
  /** 3.7: nothing breaks the bridges. */
  sound?: boolean;
  /** 3.7: the tick it begins to rain (never, unless given). */
  rain?: number;
  /** Phase 5: the great stones beside each castle's trebuchet, where they are counted (HEAP; else it never wants for one). */
  stones?: [number, number];
  /** 5.2: pay comes by road (a match): there are wagons to send (Wagons). The gun hills are there wherever a gun stands on one (HILL_SLOT). */
  pay?: boolean;
  /** 5.4: giants may come (Giants.send). */
  giants?: boolean;
}

const MAX_STONES = 12000;
/** Ticks between nav grid refreshes (four a second). */
const NAV_EVERY = 15;
/** Grapeshot pellets do not collide with each other. */
const PELLET_GROUPS = (0x0004 << 16) | (0xffff & ~0x0004);
/** The mortar shell's burst: the default for explode(). */
const SHELL_BURST: BurstDef = WEAPONS.mortar.burst!;

export class SandboxSim {
  readonly R: Rapier;
  readonly castle: CastleSim;
  readonly terrain: Terrain;
  readonly minions: Minions;
  readonly wind: Wind;
  /** Where minions can walk; refreshed every NAV_EVERY ticks for whatever changed. */
  readonly nav: NavGrid;
  /** Waves of pikemen with their flow fields (matches only). */
  readonly army: Army | null;
  /** Ladders carried, raised and climbed (matches only). */
  readonly ladders: Ladders | null;
  /** Each castle's masons and what they rebuild (matches only). */
  readonly works: Works | null;
  /** Bridge gangs (matches only): read `gangs.status()`. */
  readonly gangs: Gangs | null;
  /** 3.3: each castle's powder store, the ready box beside every gun and the powder boys (matches with powder; null: shots are free). */
  readonly carriers: Carriers | null;
  /** 3.3: every burst of the step being run (cleared when a step begins), for the carriers to see what burst inside a magazine. */
  readonly bursts: Array<{ x: number; y: number; z: number; radius: number; shot: number }> = [];
  /** M3: the plots' buildings (with plots in the layout), and sappers' kegs and musketeers' shots (matches). */
  readonly structures: Structures | null;
  /** 3.4: the keep's buttresses (with buttresses in the layout), and the statics pass over every keep and tower (the game's layout). */
  readonly buttresses: Buttresses | null;
  readonly statics: Statics | null;
  /** 3.5: each castle's organs (the bell, the crane, the signal mast) and whether each works (the game's layout; null without organs). */
  readonly organs: Organs | null;
  readonly specialists: Specialists | null;
  /** 3.7: what burns (the game's layout: the one with plots; null in the lab's), and the smoke over the field. */
  readonly fire: Fire | null;
  readonly smoke: Smoke | null;
  /** The version of the smoke the last frame carried. */
  private smokeSent = 0;
  /** 3.6: each castle's household: named crews at every station, the reserve, crews' skill (matches only; null: every gun fires as a trained crew of two). */
  readonly household: Household | null;
  /** After M5: the masonry each gun stands on, and which guns are knocked out. */
  readonly mounts: Mounts;
  /** Phase 5: the trebuchets and catapults of a battle that has any; and are its great stones counted? */
  readonly engines: Engines | null;
  private counted: boolean;
  /** 5.2: the wagons on the pay roads, and the gun hills (matches that have them). */
  readonly wagons: Wagons | null;
  readonly hills: Hills | null;
  /** 5.4: the giants (matches whose nations have any: SandboxOptions.giants). */
  readonly giants: Giants | null;
  /** 5.5: the harpoons' ropes, and the springalds' bolts (where anybody has one). */
  readonly lines: Lines | null;
  readonly bolts: Bolts | null;
  /** Where each ball slot was before the last step (a shot's path through a gun, a chain's sweep). */
  private prevPos = new Float64Array(64 * 3);
  /** M3: which shot each ball slot carries now, what is known about each shot, and keep hits ([shot, castle] pairs) for the match to read. */
  private slotShot = new Int32Array(64).fill(-1);
  readonly shotInfo = new Map<number, ShotInfo>();
  keepHits: number[] = [];
  /**
   * M5: shots that first touched something during the last step (the
   * landing marker's events, kept per step so a player in the sim, the AI,
   * can read where its shots came down).
   */
  readonly landings: Array<{ shot: number; emplacement: number; auto: boolean; x: number; y: number; z: number }> = [];
  readonly emplacements: Emplacement[];
  tick = 0;
  /** Ticks until each emplacement can fire again. */
  reload: number[];
  private inputs = new Map<number, SandboxInput[]>();
  private shots: Shot[] = [];
  private nextShot = 1;
  private events: number[] = [];
  private rng: Rng;
  private pelletRng: Rng;
  /** Each shot's scatter, drawn in the order shots are fired. */
  private scatterRng: Rng;
  private bufs = {
    stones: new Float32Array(MAX_STONES * STONE_STRIDE),
    projectiles: new Float32Array(64 * PROJECTILE_STRIDE),
    chains: new Float32Array(16 * CHAIN_STRIDE),
    minions: new Float32Array(384 * MINION_STRIDE),
    parts: new Float32Array(256 * 11 * PART_STRIDE),
    settled: new Float32Array(64 * 11 * PART_STRIDE),
    ladders: new Float32Array(32 * LADDER_STRIDE),
    works: new Float32Array(4 * WORKS_STRIDE),
    plots: new Float32Array(16 * PLOT_STRIDE),
    kegs: new Float32Array(32 * KEG_STRIDE),
    fires: new Float32Array(640 * FIRE_STRIDE),
    engines: new Float32Array(4 * ENGINE_STRIDE),
    wagons: new Float32Array(12 * WAGON_STRIDE),
    giants: new Float32Array(10 * GIANT_STRIDE),
    bits: new Float32Array(96 * BIT_STRIDE),
    oxen: new Float32Array(24 * OX_STRIDE),
    lines: new Float32Array(2 * LINE_STRIDE),
    bolts: new Float32Array(40 * BOLT_STRIDE),
  };
  /** Whether the shot being fired now is an unmanned one, and its round (its Shot records them). */
  private firingAuto = false;
  private firingRound: Round = 0;
  private tmpV: [number, number, number] = [0, 0, 0];
  private tmpS: [number, number, number] = [0, 0, 0];
  private tmpDv: [number, number, number] = [0, 0, 0];

  constructor(R: Rapier, layout: CastleLayout, opts: SandboxOptions) {
    this.R = R;
    this.castle = new CastleSim(R, layout, { ...DEFAULT_SIM, ground: false, settle: true, budget: BUDGET.moving, breach: true, cracks: opts.battle === true });
    this.terrain = new Terrain(R, this.castle.world);
    this.minions = new Minions(R, this.castle.world, this.terrain);
    this.rng = new Rng(opts.seed);
    this.wind = new Wind(this.rng.fork("wind"), undefined, opts.breeze);
    this.pelletRng = this.rng.fork("pellets");
    // After M5 the Practice range has the match's emplacements too: the target castle's guns stand as targets (nobody fires them).
    this.emplacements = opts.emplacements ?? MATCH_EMPLACEMENTS;
    this.reload = this.emplacements.map(() => 0);
    this.minions.spawnPatrol(this.rng.fork("patrol"), opts.minions);
    this.scatterRng = this.rng.fork("scatter");
    // M3: every plot's ready buildings leave the world, and what stands at the start goes up, before the nav grid sees the castles.
    this.structures = layout.plots.length ? new Structures(this.castle, this.minions, this.terrain.handles, (k, a, b, c, d) => this.event(k, a, b, c, d)) : null;
    if (this.structures) {
      this.structures.clearAll();
      const start = opts.buildings ?? [0, 1].flatMap((castle) => PRACTICE_BUILDINGS.map((b) => ({ castle, ...b })));
      for (const b of start) this.structures.place(b.castle, b.plot, BUILDING_KINDS.indexOf(b.kind));
    }
    // 3.4: buttresses leave the world until bought, before the nav grid sees the castles.
    this.buttresses = layout.buttresses.length ? new Buttresses(this.castle, this.minions, this.terrain.handles, (k, a, b, c, d) => this.event(k, a, b, c, d)) : null;
    this.buttresses?.clearAll();
    // 3.7: the timber galleries leave the world, but where a siege has them.
    for (const g of layout.galleries) if (!opts.galleries?.[g.castle]) for (let id = g.first; id < g.first + g.count; id++) this.castle.withdraw(id);
    if (opts.sound) {
      const spared = (this.castle.spared = new Uint8Array(layout.stones.length));
      for (const b of layout.bridges) spared.fill(1, b.first, b.first + b.count);
    }
    // The march: what is in ruins already.
    for (const id of opts.ruin ?? []) this.castle.withdraw(id);
    this.nav = new NavGrid(this.castle, this.terrain);
    this.minions.nav = this.nav;
    const emit = (k: EventKind, a: number, b: number, c: number, d: number) => this.event(k, a, b, c, d);
    this.mounts = new Mounts(this.castle, this.emplacements, emit);
    this.mounts.timber = opts.battle === true;
    this.counted = opts.stones !== undefined;
    // (Or where one may be bought later.)
    this.engines = this.emplacements.some((e) => (isEngine(e.weapon) && !e.empty) || e.allowed?.some(isEngine)) ? new Engines(R, layout, this.emplacements, this.terrain, emit, opts.stones) : null;
    if (this.engines) {
      const en = this.engines;
      this.mounts.floor = (emp) => en.floor(emp);
      for (const f of en.footprints()) this.nav.close(f.x, f.z, f.yaw, f.half, f.front, f.back);
      this.nav.update();
    }
    // 5.5: a harpoon stands on the ground as well, and men go round it.
    const lines = this.emplacements.filter((e) => isLine(e.weapon) && !e.empty);
    for (const e of lines) {
      e.y = this.terrain.heightAt(e.x, e.z) + LINE_GROUND.up;
      this.nav.close(e.x, e.z, e.baseYaw, LINE_GROUND.half, LINE_GROUND.front, LINE_GROUND.back);
    }
    if (lines.length) this.nav.update();
    this.army = opts.army ? new Army(this.minions, this.nav, this.castle, this.terrain, (hashString("army") ^ opts.seed) >>> 0, emit) : null;
    this.ladders = this.army ? new Ladders(R, this.castle.world, this.castle, this.terrain, this.minions, emit) : null;
    this.works = this.army ? new Works(this.minions, this.castle, this.terrain, this.army, this.nav, emit) : null;
    this.gangs = this.army ? new Gangs(this.minions, this.castle, this.terrain, this.nav, this.army, emit) : null;
    if (this.works && this.buttresses) {
      const b = this.buttresses;
      this.works.mendable = (id) => b.mendable(id);
    }
    if (this.army) this.army.gangs = this.gangs;
    if (this.army && this.ladders) {
      this.army.ladders = this.ladders;
      this.ladders.army = this.army;
    }
    // M3: sappers' kegs and musketeers' shots, on a stream of their own.
    this.specialists = this.army
      ? new Specialists(this.minions, this.nav, this.terrain, (hashString("specialists") ^ opts.seed) >>> 0, emit, (x, y, z, burst, shot) => this.explode(x, y, z, burst, shot))
      : null;
    if (this.army && this.specialists) { this.army.specialists = this.specialists; const army = this.army; this.specialists.orderOf = (m) => army.orderOf(m); this.specialists.local = this.army.local; }
    // 3.3: powder boys and the boxes by the guns.
    this.carriers = this.army && opts.powder !== false ? new Carriers(this.minions, this.army, this.structures, this.emplacements, emit, (x, y, z, burst, shot) => this.explode(x, y, z, burst, shot), this.bursts) : null;
    if (this.carriers) for (const c of [0, 1] as const) if (opts.dry?.[c]) this.carriers.without(c);
    this.carriers?.spawnAll();
    // 3.4: keeps and towers crush and topple by load (the game's layout: the one with buttresses; the lab's has none).
    this.statics = layout.buttresses.length ? new Statics(this.castle, this.terrain, emit) : null;
    if (this.works && this.statics) {
      const st = this.statics;
      this.works.statics = { ratio: (i, c) => st.ratio(i, c), structureOf: (id) => st.structureOf(id), status: (i) => st.status(i) };
    }
    // 3.5: the organs stand from the start (the game's layout).
    this.organs = layout.organs.length ? new Organs(this.castle, emit) : null;
    if (this.works) this.works.organs = this.organs;
    // 3.6: the household (matches): its stations, the reserve and the crews at the guns (the executor wires it to the
    // minions, works, carriers, mounts, structures and organs it needs).
    this.household = this.army
      ? new Household(this.emplacements, opts.seed, emit, {
          minions: this.minions,
          army: this.army,
          nav: this.nav,
          castle: this.castle,
          terrain: this.terrain,
          mounts: this.mounts,
          works: this.works,
          carriers: this.carriers,
          structures: this.structures,
          organs: this.organs,
        })
      : null;
    if (this.household) {
      const h = this.household;
      this.mounts.crewAt = (emp) => h.crew(emp);
      if (this.works) this.works.household = h;
      if (this.carriers) this.carriers.household = h;
    }
    // 5.2: the pay roads and the gun hills.
    this.wagons = this.army && opts.pay ? new Wagons(R, this.castle.world, this.minions, this.nav, this.army, emit, (x, y, z, burst, shot) => this.explode(x, y, z, burst, shot)) : null;
    this.hills = this.army && this.emplacements.some((e) => !e.empty && e.id % SLOTS_PER_CASTLE === HILL_SLOT) ? new Hills(this.minions, this.army, this.nav, this.emplacements, emit) : null;
    if (this.hills) {
      const h = this.hills;
      this.mounts.live = (emp) => !h.is(emp) || emp === h.guns[h.holder];
      // 5.9: they have to turn the great gun round and load it before it is any use to them.
      h.taken = (emp) => {
        if (isGreat(this.emplacements[emp].weapon)) this.reload[emp] = GREAT_GUN.turn;
      };
    }
    this.giants = this.army && opts.giants ? new Giants(R, this.castle, this.minions, this.terrain, emit) : null;
    this.lines = lines.length ? new Lines(this.castle, this.terrain, this.minions, this.mounts, this.statics, this.emplacements, emit) : null;
    if (this.lines) {
      this.lines.giants = this.giants;
      // (The next dart is laid once the rope is on its drum again.)
      this.lines.taken = (id, until) => this.works?.taken(id, until);
      this.lines.home = (emp, scale) => {
        const hh = this.household;
        this.reload[emp] = Math.round(weaponOf(this.emplacements[emp]).reload * scale * (hh ? hh.reloadScale(emp) : 1));
      };
    }
    this.bolts = this.emplacements.some((e) => isBolt(e.weapon) && !e.empty) ? new Bolts(R, this.castle.world, this.castle, this.terrain, this.minions, emit) : null;
    if (this.bolts) this.bolts.giants = this.giants;
    if (this.army) {
      this.army.wagons = this.wagons;
      this.army.hills = this.hills;
    }
    if (this.household) this.household.hills = this.hills;
    // 3.7: fire, on a stream of its own.
    this.fire = layout.plots.length ? new Fire(R, this.castle, this.minions, this.nav, this.wind, new Rng((hashString("fire") ^ opts.seed) >>> 0), emit) : null;
    if (this.fire && opts.rain !== undefined) this.fire.rainFrom = opts.rain;
    if (this.fire) this.fire.ignite = (castle, plot, shot) => this.carriers?.ignite(castle, plot, shot);
    if (this.works) this.works.fire = this.fire;
    if (this.army) this.army.fire = this.fire;
    if (this.household) this.household.fire = this.fire;
    this.smoke = this.fire ? new Smoke(this.terrain, this.wind, this.fire) : null;
    if (this.specialists) this.specialists.smoke = this.smoke;
    if (this.statics && this.smoke) {
      const s = this.smoke;
      this.statics.dust = (x, _y, z, v) => s.puff(x, z, SMOKE.dust * v, SMOKE.dusk);
    }
    this.castle.world.step(); // build the broad phase now: a loading cost, not a frame cost
    this.castle.warmUp(); // and compile the support check, so the first hit does not stall
  }

  free() {
    this.engines?.free();
    this.castle.free();
  }

  /** Queue an input for a tick (now or later). Inputs for one tick apply in the order queued. */
  queue(tick: number, input: SandboxInput) {
    const t = tick < this.tick ? this.tick : tick;
    let list = this.inputs.get(t);
    if (!list) this.inputs.set(t, (list = []));
    list.push(input);
  }

  step() {
    const tick = this.tick;
    this.landings.length = 0;
    this.bursts.length = 0;
    // After M5: guns knocked out and put back during this step, for the match to read after it.
    this.mounts.outs.length = 0;
    this.mounts.backs.length = 0;
    const list = this.inputs.get(tick);
    if (list) {
      this.inputs.delete(tick);
      for (const input of list) this.apply(input);
    }
    this.wind.step(tick);
    this.applyFlight();
    this.minions.walk(tick);
    this.specialists?.beforeStep();
    this.hills?.step(tick);
    this.army?.step(tick);
    this.wagons?.step(tick);
    this.ladders?.step(tick);
    this.works?.step(tick);
    this.gangs?.step(tick);
    this.carriers?.step(tick);
    this.household?.step(tick);
    this.structures?.step(tick);
    this.buttresses?.step(tick);
    // Phase 5: the engines' own small worlds, and what leaves them this tick.
    if (this.engines) {
      for (const t of this.engines.step()) this.thrown(t);
      if (this.counted) this.gather();
    }
    this.terrain.rebuild();
    this.notePositions();
    if (this.giants) {
      this.giants.before();
      for (const t of this.giants.flung()) this.thrown(t);
    }
    this.lines?.before(tick);
    this.castle.step();
    this.afterStep();
    this.lines?.after(tick);
    this.bolts?.after(tick);
    this.giants?.after(tick);
    this.specialists?.afterStep(tick);
    this.fire?.step(tick);
    this.smoke?.step(tick);
    this.carriers?.afterStep(tick);
    this.statics?.step(tick);
    this.organs?.step(tick);
    this.household?.afterStep(tick);
    this.wagons?.afterStep(tick);
    // 5.2: its men carry powder up to the hill's gun, a bag at a time.
    if (this.hills && this.carriers && tick % 90 === 0) for (const emp of this.hills.guns) if (this.hills.ready(emp)) this.carriers.top(emp);
    if (tick % 60 === 0) this.pruneShots(tick);
    if (tick % NAV_EVERY === NAV_EVERY - 1) this.nav.update();
    for (let i = 0; i < this.reload.length; i++) if (this.reload[i] > 0) this.reload[i]--;
    this.tick++;
  }

  /** For each bridge in the layout (in order): can minions still cross it? */
  bridgesOpen(): boolean[] {
    return this.castle.layout.bridges.map((b) => this.nav.bridgeOpen(b.site));
  }

  private apply(input: SandboxInput) {
    if (input.kind === "minions") {
      this.minions.spawnPatrol(this.rng.fork(`patrol${this.tick}`), input.count);
      return;
    }
    if (input.kind === "loose") {
      // (5.4: said to a giant, it means: stand, we want something thrown that way.)
      const g = this.emplacements[input.emplacement];
      if (g && isGiant(g.weapon)) this.giants?.halt(riderOf(g), input.at);
      else this.engines?.loose(input.emplacement, input.at);
      return;
    }
    if (input.kind === "haul") {
      this.lines?.haul(input.emplacement, input.on);
      return;
    }
    const e = this.emplacements[input.emplacement];
    if (e && isGiant(e.weapon)) {
      // 5.4: he throws when he can: he turns first, and has his own way of doing it.
      if (this.reload[e.id] > 0 || !this.giants?.ask(riderOf(e), input.yaw, input.charge < 0 ? 0 : input.charge > 1 ? 1 : input.charge)) return;
      this.reload[e.id] = SHOULDER_RELOAD;
      return;
    }
    if (!e || e.empty || this.reload[e.id] > 0) return;
    // After M5: a knocked-out gun cannot fire until its crew has it back on its mount.
    if (!this.mounts.up(e.id)) return;
    // Phase 5: nor an engine with nothing to throw, nor the gun on a hill its castle's men do not hold.
    if (this.engines?.stones(e.id) === 0) return;
    if (this.hills && !this.hills.ready(e.id)) return;
    // 5.5: nor a harpoon whose rope is out.
    if (this.lines && isLine(e.weapon) && !this.lines.coiled(e.id)) return;
    // 3.3: every shot burns powder from its gun's box: a box that cannot pay refuses the fire (no shot, no reload, no event).
    // 3.7: another round costs more, or less; a box that cannot pay for it fires the ordinary one.
    let round = this.roundFor(e, input.round);
    let other = roundDef(e.weapon, round);
    if (other && this.carriers && !this.carriers.canPay(e.id, other.powder)) {
      round = 0;
      other = undefined;
    }
    if (this.carriers && !this.carriers.pay(e.id, other ? other.powder : 0)) return;
    // The gun's own weapon, its Foundry upgrade worked in (the same object as WEAPONS[kind] without one).
    const w = weaponOf(e);
    const aim = clampAim({ yaw: input.yaw, pitch: input.pitch }, e, w);
    const charge = input.charge < 0 ? 0 : input.charge > 1 ? 1 : input.charge;
    // The shot leaves a little off the aim, and the charge is never quite the same twice.
    // 3.6: a crew's skill is part of it (a trained crew of two is 1.0: the Practice range has no household and fires as one).
    const hh = this.household;
    const sk = hh ? hh.scatterScale(e.id) : 1;
    const rs = hh ? hh.reloadScale(e.id) : 1;
    const sc = w.scatter;
    const r = sc.angle * sk * dsqrt(this.scatterRng.next());
    const turn = this.scatterRng.range(0, 6.283185307179586);
    const kick = 1 + sc.speed * sk * (this.scatterRng.next() * 2 - 1);
    const a = { yaw: aim.yaw + r * cosT(turn), pitch: aim.pitch + r * sinT(turn) };
    const speed = (w.minSpeed + (w.speed - w.minSpeed) * charge) * kick;
    const own = input.reload !== undefined && input.reload > 0 ? input.reload : 1;
    this.reload[e.id] = (own !== 1 || rs !== 1 ? Math.round(w.reload * own * rs) : w.reload) + (other ? other.reload : 0);
    hh?.fired(e.id);
    if (this.engines && isEngine(e.weapon)) {
      // Phase 5: the pin is out; what it throws comes when the machine lets go of it (thrown).
      this.engines.pull(e.id, a.yaw, charge * kick, input.auto === true);
      return;
    }
    const id = this.nextShot++;
    this.firingAuto = input.auto === true;
    this.firingRound = round;
    this.shotInfo.set(id, { emplacement: e.id, auto: this.firingAuto, glanced: false, skips: 0, ended: -1 });
    this.event(EventKind.Muzzle, e.id, id, input.auto ? 1 : 0, 0);
    if (this.smoke) {
      // 3.7: its smoke hangs before it.
      const [mx, my, mz] = muzzle(e, a.yaw, a.pitch), [ux, , uz] = aimDir(a.yaw, 0);
      const x = mx + ux * 3, z = mz + uz * 3;
      this.smoke.puff(x, z, SMOKE.muzzle[e.weapon] * smokeAloft(my - this.terrain.heightAt(x, z)));
    }
    switch (e.weapon) {
      case "longGun":
        this.fireBall(id, e, w, a.yaw, a.pitch, speed, input.spin);
        break;
      case "mortar":
        this.fireShell(id, e, w, a.yaw, a.pitch, speed, input.fuse);
        break;
      case "chainShot":
        this.fireChain(id, e, w, a.yaw, a.pitch, speed);
        break;
      case "swivel":
        this.fireGrape(id, e, w, a.yaw, a.pitch, speed);
        break;
      case "bombard":
        this.fireGreat(id, e, w, a.yaw, a.pitch, speed);
        break;
      case "springald":
      case "harpoon":
        this.fireBolt(id, e, w, a.yaw, a.pitch, speed);
        break;
    }
  }

  /** 5.5: a bolt, or a harpoon with its rope: a ball to the engine, until it sticks in something (Bolts, Lines). */
  private fireBolt(id: number, e: Emplacement, w: WeaponDef, yaw: number, pitch: number, speed: number) {
    const [mx, my, mz] = muzzle(e, yaw, pitch), [dx, dy, dz] = aimDir(yaw, pitch), p = w.projectile, dart = isLine(e.weapon);
    const slot = this.castle.fire(mx, my, mz, dx * speed, dy * speed, dz * speed, { radius: p.radius, density: p.density, restitution: p.restitution, blast: 0, ricochet: false, gravity: p.gravity, life: 60 * 20 });
    if (slot < 0) return;
    this.addShot({ id, emplacement: e.id, kind: dart ? ProjectileKind.Dart : ProjectileKind.Bolt, slots: [slot], coef: flightCoef(p), spin: false, fuseAt: -1, landed: false, joint: null, auto: this.firingAuto, ...this.fresh() });
    if (dart) this.lines!.cast(e.id, slot, id);
    else this.bolts!.shoot(slot, id, castleOfEmp(e));
  }

  /** 5.9: the great gun: a trebuchet's stone, out of a barrel (Ball.flat). */
  private fireGreat(id: number, e: Emplacement, w: WeaponDef, yaw: number, pitch: number, speed: number) {
    const [mx, my, mz] = muzzle(e, yaw, pitch), [dx, dy, dz] = aimDir(yaw, pitch), p = w.projectile;
    const slot = this.castle.fire(mx, my, mz, dx * speed, dy * speed, dz * speed, { radius: p.radius, density: p.density, restitution: p.restitution, blast: p.blast, ricochet: true, gravity: p.gravity, power: p.power, life: 60 * 40, heavy: true, flat: true });
    if (slot >= 0) this.addShot({ id, emplacement: e.id, kind: ProjectileKind.Boulder, slots: [slot], coef: flightCoef(p), spin: false, fuseAt: -1, landed: false, joint: null, auto: this.firingAuto, ...this.fresh() });
  }

  /** Phase 5: what an engine let go of this tick comes into the match's world, where it was and as it went. */
  private thrown(t: Thrown) {
    const e = this.emplacements[t.emplacement], w = weaponOf(e), p = w.projectile;
    const id = this.nextShot++;
    this.firingAuto = t.auto;
    this.firingRound = 0;
    this.shotInfo.set(id, { emplacement: e.id, auto: t.auto, glanced: false, skips: 0, ended: -1 });
    this.event(EventKind.Muzzle, e.id, id, t.auto ? 1 : 0, 0);
    const one = e.weapon !== "catapult";
    const slots: number[] = [];
    for (const b of t.bits) {
      // (A catapult's stones do not leave the cup in step.)
      const side = one ? 0 : w.spread * (this.pelletRng.next() * 2 - 1);
      const slot = this.castle.fire(b.x, b.y, b.z, b.vx + b.vz * side, b.vy, b.vz - b.vx * side, { radius: p.radius, density: p.density, restitution: p.restitution, blast: p.blast, ricochet: true, gravity: p.gravity, power: p.power, life: one ? 60 * 40 : 60 * 8, groups: !one ? PELLET_GROUPS : t.past ? ((this.castle.layout.keepFloors ? RUBBLE_GROUPS : 0xffffffff) & ~t.past) >>> 0 : undefined, heavy: one });
      if (slot >= 0) slots.push(slot);
    }
    if (slots.length) this.addShot({ id, emplacement: e.id, kind: one ? ProjectileKind.Boulder : ProjectileKind.Stones, slots, coef: flightCoef(p), spin: false, fuseAt: -1, landed: false, joint: null, auto: t.auto, ...this.fresh() });
  }

  /** Phase 5: where great stones are counted, one that lies still belongs to whoever's bank it lies on: they come and roll it to their engine. */
  private gather() {
    const E = this.engines!;
    let flying = false;
    for (const shot of this.shots) {
      if (shot.kind !== ProjectileKind.Boulder) continue;
      flying = true;
      const ball = this.castle.balls[shot.slots[0]];
      if (!ball.alive) continue;
      const v = ball.body.linvel();
      if (v.x * v.x + v.y * v.y + v.z * v.z > 0.09) shot.still = 0;
      else if (++shot.still >= HEAP.roll) {
        const p = ball.body.translation();
        if (this.terrain.heightAt(p.x, p.z) < STREAM.level - 0.2 && p.z > MID_Z - 16 && p.z < MID_Z + 16) this.event(EventKind.Heap, -1, 0, p.x, p.z);
        else E.give(p.z < MID_Z ? 1 : 0, p.x, p.z);
        this.castle.removeBall(shot.slots[0]);
      }
    }
    for (const e of this.emplacements) if (E.swinging(e.id)) flying = true;
    E.dig(flying);
  }

  /** 3.7: the round a gun fires if asked for this one: another than its ordinary one only if it has it and its castle's furnace (or powder mill) works. */
  roundFor(e: Emplacement, round: number | undefined): Round {
    const def = roundDef(e.weapon, round ?? 0);
    if (!def || e.empty || !this.structures) return 0;
    const castle = castleOfEmp(e), kind = BUILDING_KINDS.indexOf(def.needs);
    for (let p = 0; p < PLOTS.length; p++) {
      const s = this.structures.slot(castle, p);
      if (s.kind === kind && s.state === PlotState.Standing) return round as Round;
    }
    return 0;
  }

  /** 3.3: does a gun's box hold what this shot costs? 3.7: of the round asked for, or of its ordinary one (which it fires instead). */
  paysFor(e: Emplacement, round?: number): boolean {
    const c = this.carriers;
    if (!c || c.canPay(e.id)) return true;
    const def = roundDef(e.weapon, this.roundFor(e, round));
    return !!def && c.canPay(e.id, def.powder);
  }

  private fireBall(id: number, e: Emplacement, w: WeaponDef, yaw: number, pitch: number, speed: number, spin: Spin) {
    const [mx, my, mz] = muzzle(e, yaw, pitch);
    const [dx, dy, dz] = aimDir(yaw, pitch);
    const sv = spinVector(yaw, spin, w.spinRate);
    const p = w.projectile;
    const slot = this.castle.fire(mx, my, mz, dx * speed, dy * speed, dz * speed, {
      radius: p.radius, density: p.density, restitution: p.restitution, blast: p.blast, ricochet: true, gravity: p.gravity,
      angvel: sv ? { x: sv[0], y: sv[1], z: sv[2] } : undefined,
      power: p.power,
      hot: this.firingRound ? FIRE.shot.blast : 0,
    });
    if (slot >= 0) this.addShot({ id, emplacement: e.id, kind: ProjectileKind.Ball, slots: [slot], coef: flightCoef(p), spin: sv !== null, fuseAt: -1, landed: false, joint: null, auto: this.firingAuto, ...this.fresh() });
  }

  /** 3.7: what every shot starts with. */
  private fresh(): Pick<Shot, "round" | "skips" | "dips" | "rested" | "still"> {
    return { round: this.firingRound, skips: 0, dips: 0, rested: false, still: 0 };
  }

  /** M3: a new shot, with the ball slots it carries noted for whatever they hit. */
  private addShot(shot: Shot) {
    this.shots.push(shot);
    for (const s of shot.slots) if (s < this.slotShot.length) this.slotShot[s] = shot.id;
  }

  /** M3: the shot a ball slot carries (-1: none known). */
  private shotOf(slot: number): number {
    return slot >= 0 && slot < this.slotShot.length ? this.slotShot[slot] : -1;
  }

  /** M3: forget shots that left the world more than ten seconds ago. */
  private pruneShots(tick: number) {
    for (const [id, s] of this.shotInfo) if (s.ended >= 0 && tick - s.ended > 600) this.shotInfo.delete(id);
  }

  private fireShell(id: number, e: Emplacement, w: WeaponDef, yaw: number, pitch: number, speed: number, fuse: number) {
    const [mx, my, mz] = muzzle(e, yaw, pitch);
    const [dx, dy, dz] = aimDir(yaw, pitch);
    const p = w.projectile;
    const slot = this.castle.fire(mx, my, mz, dx * speed, dy * speed, dz * speed, {
      radius: p.radius, density: p.density, restitution: p.restitution, blast: 0, ricochet: false, life: 60 * 20, gravity: p.gravity,
    });
    const f = fuse <= 0 ? 0 : this.tick + clampInt(fuse, w.fuseMin, w.fuseMax);
    if (slot >= 0) this.addShot({ id, emplacement: e.id, kind: ProjectileKind.Shell, slots: [slot], coef: flightCoef(p), spin: false, fuseAt: f, landed: false, joint: null, auto: this.firingAuto, ...this.fresh() });
  }

  private fireChain(id: number, e: Emplacement, w: WeaponDef, yaw: number, pitch: number, speed: number) {
    const [mx, my, mz] = muzzle(e, yaw, pitch);
    const [dx, dy, dz] = aimDir(yaw, pitch);
    // The chain lies across the shot (along "right") and the pair spins about the vertical.
    const rx = -dz, rz = dx; // right = forward x up, flattened
    const rl = dsqrt(rx * rx + rz * rz) + 1e-9;
    const h = w.chainLength / 2;
    const ux = rx / rl, uz = rz / rl;
    const tang = w.chainSpin * h; // tangential speed of each ball
    // up x right = forward (flattened): one ball runs ahead, the other lags, so the pair turns.
    const fx = dx, fz = dz;
    const fl = dsqrt(fx * fx + fz * fz) + 1e-9;
    const p = w.projectile;
    const opts = { radius: p.radius, density: p.density, restitution: p.restitution, blast: p.blast, ricochet: true };
    const s1 = this.castle.fire(mx + ux * h, my, mz + uz * h, dx * speed + (fx / fl) * tang, dy * speed, dz * speed + (fz / fl) * tang, opts);
    const s2 = this.castle.fire(mx - ux * h, my, mz - uz * h, dx * speed - (fx / fl) * tang, dy * speed, dz * speed - (fz / fl) * tang, opts);
    if (s1 < 0 || s2 < 0) return;
    const b1 = this.castle.balls[s1].body, b2 = this.castle.balls[s2].body;
    const joint = this.castle.world.createImpulseJoint(this.R.JointData.rope(w.chainLength, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }), b1, b2, true);
    this.addShot({ id, emplacement: e.id, kind: ProjectileKind.Chain, slots: [s1, s2], coef: flightCoef(p), spin: false, fuseAt: -1, landed: false, joint, auto: this.firingAuto, ...this.fresh() });
  }

  private fireGrape(id: number, e: Emplacement, w: WeaponDef, yaw: number, pitch: number, speed: number) {
    const [mx, my, mz] = muzzle(e, yaw, pitch);
    const p = w.projectile;
    const slots: number[] = [];
    for (let i = 0; i < w.pellets; i++) {
      // Uniform over a disc of directions: radius from sqrt of a uniform.
      const r = w.spread * dsqrt(this.pelletRng.next());
      const t = this.pelletRng.range(0, 6.283185307179586);
      const [dx, dy, dz] = aimDir(yaw + r * cosT(t), pitch + r * sinT(t));
      const sp = speed * this.pelletRng.range(0.92, 1.05);
      const s = this.castle.fire(mx, my, mz, dx * sp, dy * sp, dz * sp, { radius: p.radius, density: p.density, restitution: p.restitution, blast: 0, ricochet: true, life: 60 * 4, groups: PELLET_GROUPS });
      if (s >= 0) slots.push(s);
    }
    if (slots.length) this.addShot({ id, emplacement: e.id, kind: ProjectileKind.Grape, slots, coef: flightCoef(p), spin: false, fuseAt: -1, landed: false, joint: null, auto: this.firingAuto, ...this.fresh() });
  }

  /** Drag against the wind for everything in the air, Magnus lift for spinning shot that has not touched anything. */
  private applyFlight() {
    const v = this.tmpV, sp = this.tmpS, dv = this.tmpDv;
    for (const shot of this.shots) {
      for (const slot of shot.slots) {
        const ball = this.castle.balls[slot];
        if (!ball || !ball.alive) continue;
        const lv = ball.body.linvel();
        v[0] = lv.x;
        v[1] = lv.y;
        v[2] = lv.z;
        let spin: [number, number, number] | null = null;
        if (shot.spin && !ball.touched) {
          const av = ball.body.angvel();
          sp[0] = av.x;
          sp[1] = av.y;
          sp[2] = av.z;
          spin = sp;
        }
        flightDv(v, spin, this.wind.x, this.wind.z, shot.coef, dv);
        let k = 1;
        if ((shot.kind === ProjectileKind.Boulder || shot.kind === ProjectileKind.Stones) && ball.touched) {
          // Phase 5: an engine's stone on the ground: the turf has hold of it.
          const p = ball.body.translation();
          if (p.y - this.terrain.heightAt(p.x, p.z) < ball.radius + 0.12) {
            const speed = dsqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]), take = TURF / 60, av = ball.body.angvel();
            k = speed > take ? 1 - take / speed : 0;
            ball.body.setAngvel({ x: av.x * k, y: av.y * k, z: av.z * k }, true);
          }
        }
        ball.body.setLinvel({ x: (v[0] + dv[0]) * k, y: (v[1] + dv[1]) * k, z: (v[2] + dv[2]) * k }, true);
      }
    }
  }

  /** Turn what the minions and the masonry logged into page events (Down, Fell). State is untouched. */
  private drainLogs() {
    const dl = this.minions.downLog;
    for (let k = 0; k + 3 < dl.length; k += 4) this.event(EventKind.Down, dl[k], dl[k + 1], dl[k + 2], dl[k + 3]);
    dl.length = 0;
    const tl = this.minions.tornLog;
    for (let k = 0; k + 3 < tl.length; k += 4) this.event(EventKind.Torn, tl[k], tl[k + 1] | (this.minions.list[tl[k]].team ? TORN_TEAM : 0), tl[k + 2], tl[k + 3]);
    tl.length = 0;
    const ll = this.castle.looseLog;
    if (ll.length) {
      const secs = sectionOf(this.castle.layout);
      const stones = this.castle.layout.stones;
      const counts = new Map<number, number>();
      for (const id of ll) {
        const key = stones[id].castle * 1000 + (secs[id] + 1);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      for (const key of [...counts.keys()].sort((a, b) => a - b)) this.event(EventKind.Fell, Math.floor(key / 1000), (key % 1000) - 1, counts.get(key)!, 0);
      ll.length = 0;
    }
  }

  private afterStep() {
    const castle = this.castle;
    this.drainLogs();
    for (const im of castle.impacts) this.event(EventKind.Impact, im.x, im.y, im.z, im.strength);
    // M5: tough pieces (keep floor boards) cracked by a blast but still standing.
    for (const id of castle.cracked) {
      const s = this.castle.layout.stones[id];
      this.event(EventKind.Cracked, id, s.x, s.y, s.z);
    }
    castle.cracked.length = 0;
    // M3: a ball that glances off stone keeps that on its shot's record (a ricochet kill, if it fells a man after).
    for (const [bi] of castle.glances) {
      const info = this.shotInfo.get(this.shotOf(bi));
      if (info) info.glanced = true;
    }

    // 3.7: round shot that meets the ground lying low skips off it.
    const skipped = this.skips();

    // Balls that touched minions: knock them down and keep most of the momentum.
    for (const [bi, handle] of castle.foreign) {
      const mid = this.minions.of(handle);
      const ball = castle.balls[bi];
      // 5.5: a bolt, or a harpoon's dart: it does not go through what it meets, it stays in it.
      const bolt = this.bolts?.of(bi) ?? null, line = bolt ? null : (this.lines?.dart(bi) ?? null);
      if (mid === undefined) {
        // 5.4: a giant takes it as it comes.
        const tall = this.giants && ball?.alive && (bolt || line) ? this.giants.of(handle) : null;
        if (tall) {
          const p = ball.body.translation(), at = { x: p.x, y: p.y, z: p.z };
          this.giants!.ball(bi, handle);
          if (bolt) this.bolts!.giant(bolt, tall.t.id, tall.part, this.tick);
          else this.lines!.giant(line!, tall.t.id, tall.part);
          void at;
          continue;
        }
        if (this.giants?.ball(bi, handle)) continue;
        // A ladder against a wall: a shot knocks it off (a ball that left the world this step is gone).
        if (ball && ball.alive && this.ladders && this.ladders.isLadder(handle)) this.ladders.hitByBall(handle, ball.vx, ball.vy, ball.vz, ball.body.mass(), this.tick);
        else if (ball && ball.alive && this.wagons) {
          // 5.2: a wagon: a shot goes through it.
          const at = ball.body.translation(), on = WAGON_HITS.through;
          if (this.wagons.hitByBall(handle, ball.vx, ball.vy, ball.vz, ball.body.mass(), at.x, at.y, at.z, this.shotOf(bi), this.tick)) ball.body.setLinvel({ x: ball.vx * on, y: ball.vy * on, z: ball.vz * on }, true);
        }
        continue;
      }
      if (!ball || !ball.alive) continue;
      const speed2 = ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz;
      if (speed2 < 16) continue;
      const mass = ball.body.mass();
      const share = mass / (mass + 70); // momentum shared with a 70 kg body
      const p = ball.body.translation();
      if (bolt || line) {
        const man = this.minions.list[mid], at = { x: p.x, y: p.y, z: p.z };
        if (bolt) this.bolts!.man(bolt, mid, this.tick);
        else {
          this.minions.knock({ minion: mid, vx: ball.vx * share * 0.4, vy: 1.5, vz: ball.vz * share * 0.4, px: p.x, py: p.y, pz: p.z, extra: 0.3, cause: Cause.Ball, shot: this.shotOf(bi) }, this.tick);
          this.lines!.man(line!, mid);
        }
        this.event(EventKind.Blood, at.x, at.y, at.z, man.team >= 0 ? 0.8 : 0);
        continue;
      }
      this.minions.knock({ minion: mid, vx: ball.vx * share, vy: ball.vy * share + 1.5, vz: ball.vz * share, px: p.x, py: p.y, pz: p.z, extra: 1.5, cause: Cause.Ball, shot: this.shotOf(bi), wound: { by: "ball", vx: ball.vx, vy: ball.vy, vz: ball.vz, mass, radius: ball.radius } }, this.tick);
      // 3.7: a round shot goes through a column.
      const on = mass > 100 ? SKIP.throughMan : 1 - share * 0.5;
      ball.body.setLinvel({ x: ball.vx * on, y: ball.vy * on, z: ball.vz * on }, true);
      // (Where it went through him: it is up to a metre further on by the end of the step.)
      const man = this.minions.list[mid], flat2 = ball.vx * ball.vx + ball.vz * ball.vz;
      const past = flat2 > 1 ? Math.max(0, Math.min(1 / 40, ((p.x - man.x) * ball.vx + (p.z - man.z) * ball.vz) / flat2)) : 0;
      this.event(EventKind.Blood, p.x - ball.vx * past, p.y - ball.vy * past, p.z - ball.vz * past, Math.min(1, dsqrt(speed2) / 60));
    }
    // Falling stones on minions.
    for (const [stoneId, handle] of castle.foreignStones) {
      const mid = this.minions.of(handle);
      if (mid === undefined) {
        if (this.ladders && this.ladders.isLadder(handle)) {
          const lv = castle.bodies[stoneId].linvel();
          this.ladders.hitByStone(handle, lv.x, lv.y, lv.z, this.tick);
        } else if (this.wagons) {
          const lv = castle.bodies[stoneId].linvel();
          this.wagons.hitByStone(handle, lv.x, lv.y, lv.z, this.tick);
        }
        continue;
      }
      const v = castle.bodies[stoneId].linvel();
      const s2 = v.x * v.x + v.y * v.y + v.z * v.z;
      if (s2 < 6) continue;
      // 3.6 (the owner's choice, taking cover): the household keeps clear of loose stone: only a stone falling at
      // HOUSEHOLD.stone m/s or faster knocks one of them down (rubble settling and rolling on them does not).
      if (this.household?.started && s2 < HOUSEHOLD.stone * HOUSEHOLD.stone) {
        const mm = this.minions.list[mid];
        if (mm && mm.wave >= 0 && isWorker(mm)) continue;
      }
      const p = castle.bodies[stoneId].translation();
      this.minions.knock({ minion: mid, vx: v.x * 0.4, vy: v.y * 0.2, vz: v.z * 0.4, px: p.x, py: p.y, pz: p.z, extra: 0.5, cause: Cause.Masonry, stone: stoneId }, this.tick);
      // (From him, not from the middle of the stone.)
      const man = this.minions.list[mid];
      this.event(EventKind.Blood, man.x, (man.wave >= 0 ? man.y : this.terrain.heightAt(man.x, man.z)) + 1.1, man.z, 0.5);
    }

    // After M5: shots through guns, and the chain shot's chain sweeping men, ladders and gun crews.
    this.sweepShots();

    for (let k = this.shots.length - 1; k >= 0; k--) {
      const shot = this.shots[k];
      let alive = 0;
      for (const slot of shot.slots) {
        const ball = castle.balls[slot];
        if (!ball || !ball.alive) continue;
        alive++;
        // 3.7: a hot ball lights the timber it strikes, and goes on burning where it stops.
        if (shot.round && shot.kind === ProjectileKind.Ball && this.fire && !shot.rested) {
          const p = ball.body.translation();
          if (ball.struck >= 0) this.fire.hotBall(p.x, p.y, p.z, ball.struck, shot.id);
          const v = ball.body.linvel();
          if (ball.touched && v.x * v.x + v.y * v.y + v.z * v.z < 36) {
            shot.rested = true;
            this.fire.hotBall(p.x, p.y, p.z, -1, shot.id);
            this.fire.rest(p.x, p.y, p.z, shot.id);
          }
        }
        if (ball.touchedNow && !shot.landed) {
          shot.landed = true;
          const p = ball.body.translation();
          this.event(EventKind.Landed, shot.auto ? -(shot.emplacement + 1) : shot.emplacement, p.x, p.y, p.z);
          this.landings.push({ shot: shot.id, emplacement: shot.emplacement, auto: shot.auto, x: p.x, y: p.y, z: p.z });
          // M3: its first touch is a keep (a keep hit, for the match to pay for).
          if (ball.struck >= 0 && this.army) {
            const s = castle.layout.stones[ball.struck];
            if (s && isKeepPiece(s)) this.keepHits.push(shot.id, s.castle);
          }
          // A heavy, fast ball into the ground digs a small crater (two tonnes of stone: a hole).
          const great = shot.kind === ProjectileKind.Boulder;
          if ((shot.kind === ProjectileKind.Ball || great) && !skipped.has(slot)) {
            const speed2 = ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz;
            if (speed2 > (great ? 400 : 900) && p.y - this.terrain.heightAt(p.x, p.z) < ball.radius + 0.4) {
              if (this.terrain.crater(p.x, p.z, great ? 2.3 : 1.3, great ? 0.75 : 0.45)) castle.thawAt(p.x, p.y, p.z, great ? 3.5 : 2.5);
            }
          }
        }
      }
      // Fuses.
      if (shot.kind === ProjectileKind.Shell && alive) {
        const ball = castle.balls[shot.slots[0]];
        const due = shot.fuseAt === 0 ? ball.touchedNow : shot.fuseAt > 0 && this.tick + 1 >= shot.fuseAt;
        if (due) {
          const p = ball.body.translation();
          let x = p.x, y = p.y, z = p.z;
          const burst = weaponOf(this.emplacements[shot.emplacement]).burst ?? SHELL_BURST;
          if (shot.fuseAt === 0 && ball.struck >= 0 && !shot.round) {
            // A shell that strikes masonry bursts inside it, along its flight: roofs and wall tops cave in.
            const sp = dsqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz) + 1e-9;
            x += (ball.vx / sp) * burst.bite;
            y += (ball.vy / sp) * burst.bite;
            z += (ball.vz / sp) * burst.bite;
          }
          castle.removeBall(shot.slots[0]);
          if (shot.round === 2 && this.smoke) {
            // It breaks open and lies there smoking: no harm to anybody.
            this.smoke.shell(x, z);
            this.event(EventKind.Smoke, x, y, z, SMOKE.shell.reach);
          } else if (shot.round && this.fire) this.fire.shell(x, y, z, shot.id, this.tick);
          else this.explode(x, y, z, burst, shot.id, FIRE.burstChance);
          alive = 0;
        }
      }
      if (!alive) {
        if (shot.joint) shot.joint = null; // removed with its bodies
        this.shots.splice(k, 1);
        const info = this.shotInfo.get(shot.id);
        if (info) info.ended = this.tick;
      }
    }
    this.minions.settle(this.tick);
    // After M5: guns whose masonry gave way fall with it; guns whose crews have them back are loaded afresh.
    const M = this.mounts;
    M.step(this.tick);
    if (this.engines) for (let k = 0; k + 2 < M.outs.length; k += 3) this.engines.knocked(M.outs[k]);
    for (let k = 0; k + 1 < M.backs.length; k += 2) {
      const e = this.emplacements[M.backs[k]];
      if (e && !e.empty) this.reload[e.id] = weaponOf(e).reload;
    }
  }

  /** Where every ball in flight is before the step (after M5: a shot's path, a chain's sweep). */
  private notePositions() {
    const prev = this.prevPos;
    for (const shot of this.shots) {
      if (shot.kind !== ProjectileKind.Ball && shot.kind !== ProjectileKind.Chain && shot.kind !== ProjectileKind.Boulder && shot.kind !== ProjectileKind.Bolt) continue;
      for (const slot of shot.slots) {
        const ball = this.castle.balls[slot];
        if (!ball || !ball.alive || slot * 3 + 2 >= prev.length) continue;
        const t = ball.body.translation();
        prev[slot * 3] = t.x;
        prev[slot * 3 + 1] = t.y;
        prev[slot * 3 + 2] = t.z;
      }
    }
  }

  /**
   * After M5, after the world's step: a ball that passed through a gun this
   * step knocks it out (a shot must strike the gun itself, a chain shot's
   * balls too), and a chain shot's chain, swept from where it was to where it
   * is, knocks down every man standing in its way (3.6: a gun's crew are
   * men) and knocks planted ladders off the walls. Each man it takes slows it.
   */
  private sweepShots() {
    const castle = this.castle, prev = this.prevPos, tick = this.tick;
    const min2 = GUN_HITS.minSpeed * GUN_HITS.minSpeed;
    for (const shot of this.shots) {
      if (shot.kind !== ProjectileKind.Ball && shot.kind !== ProjectileKind.Chain && shot.kind !== ProjectileKind.Boulder) continue;
      const chain = shot.kind === ProjectileKind.Chain;
      for (const slot of shot.slots) {
        const ball = castle.balls[slot];
        if (!ball || !ball.alive || slot * 3 + 2 >= prev.length) continue;
        const v = ball.body.linvel();
        if (v.x * v.x + v.y * v.y + v.z * v.z < min2) continue;
        const t = ball.body.translation();
        this.mounts.sweep(prev[slot * 3], prev[slot * 3 + 1], prev[slot * 3 + 2], t.x, t.y, t.z, ball.radius, shot.id, shot.emplacement, tick);
        // 5.5: and through a rope.
        this.lines?.crossed(shot.id, [prev[slot * 3], prev[slot * 3 + 1], prev[slot * 3 + 2]], [t.x, t.y, t.z], ball.radius);
      }
      if (!chain || shot.slots.length < 2) continue;
      const A = castle.balls[shot.slots[0]], B = castle.balls[shot.slots[1]];
      if (!A || !B || !A.alive || !B.alive) continue;
      const va = A.body.linvel(), vb = B.body.linvel();
      const vx = (va.x + vb.x) / 2, vy = (va.y + vb.y) / 2, vz = (va.z + vb.z) / 2;
      if (vx * vx + vy * vy + vz * vz < SWEEP.minSpeed * SWEEP.minSpeed) continue;
      const ta = A.body.translation(), tb = B.body.translation();
      const oa = shot.slots[0] * 3, ob = shot.slots[1] * 3;
      const mv: ChainMove = {
        a0: [prev[oa], prev[oa + 1], prev[oa + 2]],
        b0: [prev[ob], prev[ob + 1], prev[ob + 2]],
        a1: [ta.x, ta.y, ta.z],
        b1: [tb.x, tb.y, tb.z],
      };
      // The whirl is as wide as the chain (its weapon's, with any upgrade).
      const half = weaponOf(this.emplacements[shot.emplacement]).chainLength / 2;
      // Men in its way.
      const swept = (shot.swept ??= new Set<number>());
      let keep = 1;
      for (const hit of sweptMen(this.minions, mv, half, swept)) {
        swept.add(hit.id);
        const k = SWEEP.share * keep;
        this.minions.knock({ minion: hit.id, vx: vx * k, vy: vy * k + SWEEP.lift, vz: vz * k, px: hit.x, py: hit.y, pz: hit.z, extra: 1.2, cause: Cause.Ball, shot: shot.id, wound: { by: "chain", y: hit.y } }, tick);
        this.event(EventKind.Blood, hit.x, hit.y, hit.z, 0.7);
        this.event(EventKind.Swept, hit.id, hit.x, hit.y, hit.z);
        keep *= SWEEP.keep;
      }
      if (keep < 1) {
        A.body.setLinvel({ x: va.x * keep, y: va.y * keep, z: va.z * keep }, true);
        B.body.setLinvel({ x: vb.x * keep, y: vb.y * keep, z: vb.z * keep }, true);
      }
      // Ladders it passes come off the wall (3.6: the crews of guns it passes are men, taken above like any).
      this.ladders?.sweptBy(mv, half, vx, vy, vz, tick);
    }
  }

  /**
   * 3.7: a round shot that came down on hard ground, or on the stream, lying lower than SKIP.angle: it leaves at a share of
   * the angle it came in at with most of its speed, three times at most (water once). The slots of those that did this step.
   */
  private skips(): Set<number> {
    const castle = this.castle, prev = this.prevPos, out = new Set<number>();
    for (const shot of this.shots) {
      if (shot.kind !== ProjectileKind.Ball) continue;
      const slot = shot.slots[0], ball = castle.balls[slot];
      if (!ball || !ball.alive) continue;
      const p = ball.body.translation();
      const ground = this.terrain.heightAt(p.x, p.z);
      let nx = 0, ny = 1, nz = 0, wet = false;
      if (ground < STREAM.level - 0.2 && p.z > MID_Z - 16 && p.z < MID_Z + 16) {
        // Over the stream: does it cross the surface now?
        const top = STREAM.level + ball.radius;
        if (shot.dips >= SKIP.waterTimes || prev[slot * 3 + 1] <= top || p.y > top) continue;
        wet = true;
      } else {
        if (shot.skips >= SKIP.times || !castle.foreign.some((f) => f[0] === slot && this.terrain.handles.has(f[1]))) continue;
        const hx = this.terrain.heightAt(p.x + 0.5, p.z) - this.terrain.heightAt(p.x - 0.5, p.z), hz = this.terrain.heightAt(p.x, p.z + 0.5) - this.terrain.heightAt(p.x, p.z - 0.5);
        const l = dsqrt(hx * hx + 1 + hz * hz);
        nx = -hx / l;
        ny = 1 / l;
        nz = -hz / l;
      }
      const speed = dsqrt(ball.vx * ball.vx + ball.vy * ball.vy + ball.vz * ball.vz);
      const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
      // (The sine of so small an angle is the angle, to within a hundredth.)
      if (speed < SKIP.minSpeed || vn >= 0 || -vn > speed * SKIP.angle) continue;
      const tx = ball.vx - vn * nx, ty = ball.vy - vn * ny, tz = ball.vz - vn * nz;
      const tl = dsqrt(tx * tx + ty * ty + tz * tz) + 1e-9;
      const now = speed * (wet ? SKIP.waterKeep : SKIP.keep);
      const rise = (-vn / speed) * SKIP.lift, along = dsqrt(1 - rise * rise);
      ball.body.setLinvel({ x: ((tx / tl) * along + nx * rise) * now, y: ((ty / tl) * along + ny * rise) * now, z: ((tz / tl) * along + nz * rise) * now }, true);
      if (wet) {
        shot.dips++;
        ball.body.setTranslation({ x: p.x, y: STREAM.level + ball.radius + 0.02, z: p.z }, true);
      } else shot.skips++;
      out.add(slot);
      const info = this.shotInfo.get(shot.id);
      if (info) info.skips++;
      this.event(EventKind.Skip, p.x, wet ? STREAM.level : p.y - ball.radius, p.z, wet ? -speed : speed);
    }
    return out;
  }

  /** A powder burst: masonry, minions, a crater if it is near the ground. `shot` is the shell's (-1: none, a keg left to burn); `sparks`: the chance in 100 that timber near it catches. */
  explode(x: number, y: number, z: number, burst: BurstDef = SHELL_BURST, shot = -1, sparks: number = FIRE.kegChance) {
    const E = burst;
    this.bursts.push({ x, y, z, radius: E.radius, shot });
    this.castle.burst(x, y, z, E.radius, E.shatter, E.power, E.lift);
    this.event(EventKind.Explosion, x, y, z, E.radius);
    this.fire?.burst(x, y, z, E.radius, sparks, shot);
    this.smoke?.puff(x, z, Math.min(SMOKE.most, (SMOKE.burst * E.radius) / SHELL_BURST.radius) * smokeAloft(y - this.terrain.heightAt(x, z)));
    // After M5: a gun beside the burst is blown off its bed.
    this.mounts.burst(x, y, z, E.radius, shot, this.tick);
    this.ladders?.blast(x, y, z, E.knock * 0.5, this.tick);
    this.wagons?.blast(x, y, z, E, shot, this.tick);
    this.lines?.burst(x, y, z, E.radius);
    this.giants?.burst(x, y, z, E.radius / SHELL_BURST.radius);
    // M3: kegs set within its reach go off with it.
    this.specialists?.burstNear(x, y, z, E.radius * 1.3, shot, this.tick);
    // 3.3: a powder boy's keg within its radius is lit (it goes off if the burst throws him down).
    this.carriers?.burstNear(x, y, z, E.radius);
    // 3.6 (the owner's choice): the household drops flat when a shell bursts, so a burst knocks one of them down only
    // within HOUSEHOLD.cover of its reach (shells aimed at the keep emptied the reserve in the first minute or two).
    const cover = this.household?.started ? E.knock * HOUSEHOLD.cover : Infinity;
    for (const n of this.minions.near(x, y, z, E.knock)) {
      if (n.d > cover) {
        const mm = this.minions.list[n.id];
        if (mm && mm.wave >= 0 && isWorker(mm)) continue;
      }
      // 5.9: so do the baskets of earth round the hill's top for the men behind them.
      if (this.hills && n.d > E.knock * HILL_MEN.cover && this.hills.covers(this.minions.list[n.id])) continue;
      const d = n.d + 0.3;
      const f = E.knockSpeed * (1 - n.d / E.knock);
      const ex = (n.cx - x) / d, ey = (n.cy - y) / d, ez = (n.cz - z) / d;
      this.minions.knock({ minion: n.id, vx: ex * f, vy: ey * f + f * 0.6, vz: ez * f, px: x, py: y, pz: z, extra: 0.6, cause: Cause.Burst, shot, wound: { by: "burst", near: 1 - n.d / E.knock } }, this.tick);
      this.event(EventKind.Blood, n.cx, n.cy, n.cz, 1 - n.d / E.knock);
    }
    const g = this.terrain.heightAt(x, z);
    if (y - g < 1.6) {
      const up = y - g > 0 ? y - g : 0;
      const depth = E.depth * (1 - (up / 1.6) * 0.6);
      if (this.terrain.crater(x, z, E.crater, depth)) this.castle.thawAt(x, y, z, E.crater + 1.5);
    }
  }

  private event(kind: EventKind, a: number, b: number, c: number, d: number) {
    this.events.push(kind, a, b, c, d);
  }

  /** Everything since the last call, for the renderer. Arrays are fresh copies (transferable). */
  collect(): FrameData {
    const b = this.bufs;
    const lead = this.wind.lead(this.tick);
    const stoneCount = this.castle.collectMoving(b.stones);
    let pc = 0, cc = 0;
    for (const shot of this.shots) {
      let first: { x: number; y: number; z: number } | null = null;
      for (const slot of shot.slots) {
        const ball = this.castle.balls[slot];
        if (!ball || !ball.alive || (pc + 1) * PROJECTILE_STRIDE > b.projectiles.length) continue;
        const t = ball.body.translation();
        const v = ball.body.linvel();
        const o = pc * PROJECTILE_STRIDE;
        const kind = !shot.round ? shot.kind : shot.kind === ProjectileKind.Shell ? (shot.round === 2 ? ProjectileKind.Smoke : ProjectileKind.Fire) : shot.rested ? ProjectileKind.Ball : ProjectileKind.Hot;
        b.projectiles.set([kind, shot.id, t.x, t.y, t.z, ball.radius, v.x, v.y, v.z], o);
        pc++;
        if (shot.kind === ProjectileKind.Chain) {
          if (!first) first = t;
          else if ((cc + 1) * CHAIN_STRIDE <= b.chains.length) {
            b.chains.set([first.x, first.y, first.z, t.x, t.y, t.z], cc * CHAIN_STRIDE);
            cc++;
          }
        }
      }
    }
    const mc = this.minions.collectUpright(b.minions);
    const partCount = this.minions.collectParts(b.parts);
    const settledCount = this.minions.collectSettled(b.settled);
    const gone = Int32Array.from(this.minions.collectGone());
    const ladderCount = this.ladders ? this.ladders.collect(b.ladders) : 0;
    const worksCount = this.works ? this.works.collect(b.works) : 0;
    const terrain: TerrainPatch[] = this.terrain.patches;
    this.terrain.patches = [];
    this.drainLogs();
    const events = new Float32Array(this.events);
    this.events.length = 0;
    const plotCount = this.structures ? this.structures.collect(b.plots) : 0;
    const kegCount = this.specialists ? this.specialists.collect(b.kegs, this.tick) : 0;
    const fireCount = this.fire ? this.fire.collect(b.fires) : 0;
    const engineCount = this.engines ? this.engines.collect(b.engines) : 0;
    const wagonCount = this.wagons ? this.wagons.collect(b.wagons) : 0;
    const bitCount = this.wagons ? this.wagons.collectBits(b.bits) : 0;
    const oxCount = this.wagons ? this.wagons.collectOxen(b.oxen) : 0;
    const giantCount = this.giants ? this.giants.collect(b.giants) : 0;
    const lineCount = this.lines ? this.lines.collect(b.lines) : 0;
    const boltCount = this.bolts ? this.bolts.collect(b.bolts) : 0;
    const smoke = this.smoke && this.smoke.version !== this.smokeSent ? this.smoke.collect() : null;
    if (smoke) this.smokeSent = this.smoke!.version;
    return {
      plots: b.plots.slice(0, plotCount * PLOT_STRIDE),
      plotCount,
      kegs: b.kegs.slice(0, kegCount * KEG_STRIDE),
      kegCount,
      fires: b.fires.slice(0, fireCount * FIRE_STRIDE),
      fireCount,
      engines: b.engines.slice(0, engineCount * ENGINE_STRIDE),
      engineCount,
      wagons: b.wagons.slice(0, wagonCount * WAGON_STRIDE),
      wagonCount,
      wagonBits: b.bits.slice(0, bitCount * BIT_STRIDE),
      wagonBitCount: bitCount,
      oxen: b.oxen.slice(0, oxCount * OX_STRIDE),
      oxCount,
      giants: b.giants.slice(0, giantCount * GIANT_STRIDE),
      giantCount,
      lines: b.lines.slice(0, lineCount * LINE_STRIDE),
      lineCount,
      bolts: b.bolts.slice(0, boltCount * BOLT_STRIDE),
      boltCount,
      smoke,
      tick: this.tick,
      stones: b.stones.slice(0, stoneCount * STONE_STRIDE),
      stoneCount,
      projectiles: b.projectiles.slice(0, pc * PROJECTILE_STRIDE),
      projectileCount: pc,
      chains: b.chains.slice(0, cc * CHAIN_STRIDE),
      chainCount: cc,
      minions: b.minions.slice(0, mc * MINION_STRIDE),
      minionCount: mc,
      parts: b.parts.slice(0, partCount * PART_STRIDE),
      partCount,
      settled: b.settled.slice(0, settledCount * PART_STRIDE),
      settledCount,
      gone,
      ladders: b.ladders.slice(0, ladderCount * LADDER_STRIDE),
      ladderCount,
      works: b.works.slice(0, worksCount * WORKS_STRIDE),
      worksCount,
      events,
      eventCount: events.length / EVENT_STRIDE,
      terrain,
      windX: this.wind.x,
      windZ: this.wind.z,
      gustX: lead.x,
      gustZ: lead.z,
      gustIn: lead.ticks,
    };
  }

  /** Minions down (ragdoll or frozen) and standing. */
  minionCounts(): { down: number; standing: number } {
    let down = 0;
    for (const m of this.minions.list) if (m.state !== MinionState.Upright) down++;
    return { down, standing: this.minions.list.length - down };
  }

  /** Hash of the whole gameplay state: masonry, Rapier's snapshot, terrain, minions, shots, wind. */
  hash(): { state: string; world: string } {
    const c = this.castle.hash();
    const extra: number[] = [this.tick, this.wind.x, this.wind.z, ...this.reload];
    this.minions.hashInto(extra);
    this.army?.hashInto(extra);
    this.ladders?.hashInto(extra);
    this.works?.hashInto(extra);
    this.gangs?.hashInto(extra);
    this.structures?.hashInto(extra);
    this.specialists?.hashInto(extra);
    this.carriers?.hashInto(extra);
    this.buttresses?.hashInto(extra);
    this.statics?.hashInto(extra);
    this.organs?.hashInto(extra);
    this.mounts.hashInto(extra);
    this.engines?.hashInto(extra);
    this.wagons?.hashInto(extra);
    this.hills?.hashInto(extra);
    this.giants?.hashInto(extra);
    this.lines?.hashInto(extra);
    this.bolts?.hashInto(extra);
    this.household?.hashInto(extra);
    this.fire?.hashInto(extra);
    this.smoke?.hashInto(extra);
    for (const s of this.shots) {
      extra.push(s.id, s.kind, s.fuseAt, s.landed ? 1 : 0, s.round, s.skips, s.dips, s.rested ? 1 : 0, s.still);
      for (const slot of s.slots) {
        const ball = this.castle.balls[slot];
        if (!ball.alive) continue;
        const t = ball.body.translation();
        extra.push(t.x, t.y, t.z);
      }
    }
    const f = new Float64Array(extra);
    let h = hashBytes(new Uint8Array(f.buffer));
    h = hashBytes(new Uint8Array(this.terrain.h.buffer), h);
    h = hashBytes(new Uint8Array(new Uint32Array([parseInt(c.state, 16)]).buffer), h);
    return { state: hex8(h), world: c.snapshot };
  }
}

export function spinVector(yaw: number, spin: Spin, rate: number): [number, number, number] | null {
  if (spin === Spin.None || rate <= 0) return null;
  const [fx, , fz] = aimDir(yaw, 0);
  const rx = -fz, rz = fx; // right
  switch (spin) {
    case Spin.Back:
      return [rx * rate, 0, rz * rate];
    case Spin.Top:
      return [-rx * rate, 0, -rz * rate];
    case Spin.Left:
      return [0, rate, 0];
    case Spin.Right:
      return [0, -rate, 0];
  }
  return null;
}

function clampInt(v: number, lo: number, hi: number): number {
  const r = Math.round(v);
  return r < lo ? lo : r > hi ? hi : r;
}

function cosT(t: number): number {
  return aimDir(t, 0)[2];
}
function sinT(t: number): number {
  return aimDir(t, 0)[0];
}
