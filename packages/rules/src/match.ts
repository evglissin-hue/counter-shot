// The match (phase 2): two castles and two teams in the valley, a match clock,
// the keeps' income, the barracks' waves, the teams' orders, the weapons
// nobody is manning, and who has won. It wraps the world simulation and adds
// what the world does not know about: whose castle is whose, gold, timers and
// the end of the match. Everything that changes a match enters as an input
// tagged with its tick and its team, so a match replays from its inputs, and
// an AI is just another player sending inputs.
//
// Teams are castle indices: team 0 holds the castle at the origin (the enemy
// in a match against the AI), team 1 the one at z = -DIST (the player's).

import {
  mirrorZ,
  BRIDGES,
  BUILDING_KINDS,
  BUTTRESS_FACES,
  type ButtressFace,
  CASTLE_SHAPE,
  BELL,
  ENEMY_ROUTES,
  GARRISON,
  GUNNERS_READ,
  GIANT_AIM,
  GIANT_SLOT,
  isGiant,
  isGreat,
  KEEP_STOREYS,
  GREAT_GUN,
  HILL_SLOT,
  HILL_WATCH,
  KEG,
  MATCH,
  MATCH_EMPLACEMENTS,
  MID_Z,
  MIX_NAMES,
  MUSTER,
  PLOTS,
  POWDER,
  REGISTER,
  REPAIR_KINDS,
  ROUTE_NAMES,
  START_BUILDINGS,
  SLOTS_PER_CASTLE,
  STORM,
  StationKind,
  Unit,
  UNMANNED,
  UPGRADE_KINDS,
  WAVES,
  WEAPON_KINDS,
  weaponOf,
  WEAPONS,
  ORGAN_KINDS,
  FIRST_KINDS,
  type FirstKind,
  HIRE,
  HIRE_KINDS,
  type HireKind,
  type OrganKind,
  type BuildingKind,
  type CastleLayout,
  type Emplacement,
  type FortName,
  NATIONS,
  type Nation,
  type NationName,
  type MixName,
  type RepairKind,
  type RouteName,
  type SiegeRules,
  type UnmannedDef,
  type UpgradeKind,
  type WeaponKind,
} from "@keepfall/content";
import { DPI, dcos, dsin, dsqrt, hashBytes, hashString, hex8, Rng } from "@keepfall/core";
import { clearOfCastle, GiantMode, isWorker, MinionState, Order, Role, SandboxSim, SapperTask, solveAim, Spin, stepAim, yawTowards, type Air, type Rapier, type SandboxInput } from "@keepfall/sim";
import { Economy } from "./economy";
import { Estate, firstSlot } from "./estate";
import { PayRoads } from "./pay";
import { Register } from "./register";
import { Siege } from "./siege";

export const enum Team {
  Enemy = 0,
  Player = 1,
}

/** Bump whenever the same match inputs would play out differently because of the match rules (the sim has its own RULES_VERSION). */
export const MATCH_RULES_VERSION = 21;

/** A shot from one of a team's emplacements. */
export type FireInput = Extract<SandboxInput, { kind: "fire" }>;
export type MatchInput =
  | FireInput
  /** Phase 5: the second press of a trebuchet: let go of the sling, at the way its stone was going when the gunner pressed (rad above the level). */
  | { kind: "loose"; emplacement: number; at: number }
  /** All of the team's waves, now and later (SPEC section 8). */
  | { kind: "order"; order: Order }
  /** The route every barracks of the team sends its next waves down; the team's waves out that have not crossed their bridge take it too. */
  | { kind: "route"; route: RouteName }
  /**
   * The emplacement the team is riding now (-1: none, in the overview); every
   * other one of its emplacements fires at minions on its own. `left` is the
   * aim of the one being left, so its barrel stays where the gunner put it.
   */
  | { kind: "man"; emplacement: number; left?: { emplacement: number; yaw: number; pitch: number } }
  /** Switch the team's masons on or off for one kind of section (SPEC section 4: auto-repair per section). */
  | { kind: "repair"; repair: RepairKind; on: boolean }
  /** The team gives up: the other team wins. */
  | { kind: "surrender" }
  // M3: building, buying, upgrading and each barracks' waves.
  /** Build on one of the team's plots (0 to 7; 3.5: only a kind that may stand there), or rebuild the ruin of the same kind there. */
  | { kind: "build"; plot: number; building: BuildingKind }
  /** 3.4 rule 11: a buttress for the team's keep, on one of its faces (in the owner's words; refused unless that face is bare and the gold is there). */
  | { kind: "buttress"; face: ButtressFace }
  /** A gun for one of the team's empty emplacements. */
  | { kind: "buy"; emplacement: number; weapon: WeaponKind }
  /** A Foundry upgrade for one of the team's guns (one each; needs a working Foundry). */
  | { kind: "upgrade"; emplacement: number; upgrade: UpgradeKind }
  /** How a barracks plot sends its waves: its mix, its route, or both. */
  | { kind: "barracks"; plot: number; mix?: MixName; route?: RouteName }
  /**
   * M5: where the gun a team rides points now, between shots (so the other
   * side sees it turn: the AI, and a player online). Only for drawing it; a
   * fire carries its own aim.
   */
  | { kind: "aim"; emplacement: number; yaw: number; pitch: number }
  /** 3.2: mark where the last shot by hand from this emplacement of the team came down (within REGISTER.markWindow ticks; Register). */
  | { kind: "mark"; emplacement: number }
  /** 3.2: fire for effect at the team's mark n (1 to 6): every gun that bears, the mortar only with `mortar` (Register). */
  | { kind: "salvo"; mark: number; mortar?: boolean }
  /** 3.3: buy POWDER.buy.charges of powder for POWDER.buy.gold at the team's working magazine, at once (refused without one, without room for all of it, or without the gold). */
  | { kind: "powder" }
  /** 3.6 rule 4: who the team's reserve replaces first: guns (the start), walls (masons) or powder (powder boys). */
  | { kind: "household"; first: FirstKind }
  /** 5.7: men for gold, when there is nothing left to build: a company at the gate at once, or, where the nation has them, one more giant (HIRE). */
  | { kind: "hire"; what: HireKind };

export interface MatchResult {
  /** The winning team, or -1 for a draw (both fell on the same tick). */
  winner: Team | -1;
  /**
   * How it ended: a keep's banner came down, a courtyard was stormed, a team
   * surrendered, or time was called (MATCH.timeLimitTick: the keep with more
   * floors under its banner wins, then the one that brought down more of the
   * other castle), or a siege's own goal was reached (the march: Siege).
   */
  reason: "keep" | "storm" | "surrender" | "time" | "goal";
  /** Tick the match ended. */
  tick: number;
}

export interface MatchOptions {
  seed: number;
  emplacements?: Emplacement[];
  /** The barracks send waves (default); tests and tools may turn them off. */
  barracks?: boolean;
  /** Each courtyard holds a garrison (default). */
  garrison?: boolean;
  /** Each castle has its masons (default). */
  masons?: boolean;
  /**
   * Weapons nobody mans fire on their own (default); tests and tools may turn
   * it off. M6: or per team (the guided match's tutor, a passive castle: its
   * crews are not at its guns, so your waves can reach its gate).
   */
  gunnery?: boolean | [boolean, boolean];
  /** 3.7: how much truer and faster each team's guns nobody rides are served (MATCH.keen, unless given): a lady who misses nothing. */
  keen?: [number, number];
  /** When sudden death starts (default MATCH.suddenDeathTick); tests and tools may bring it forward. */
  suddenDeathTick?: number;
  /** When time is called (default MATCH.timeLimitTick); tests and tools may bring it forward. */
  timeLimitTick?: number;
  /** M3: the enemy castle follows its build order (default); tests may turn it off. */
  plan?: boolean;
  /**
   * The enemy's first barracks takes the routes in turn (default). Off when
   * someone commands the enemy castle (M5: the AI, or a second player).
   */
  rotate?: boolean;
  /**
   * M6: each castle's buildings at the start, by team (default
   * START_BUILDINGS for both). The guided match's tutor starts with none and
   * raises its barracks when it stirs (GUIDED_OPTIONS).
   */
  startBuildings?: [Array<{ plot: number; kind: BuildingKind }>, Array<{ plot: number; kind: BuildingKind }>];
  /** M6: each team's standing order at the start, by team (default Advance for both): in the guided match your waves hold until you send them in. */
  orders?: [Order, Order];
  /** M6: each team's route at the start, by team (default the centre road): in the guided match your waves wait on a flank, off the mortar's line to the enemy keep. */
  routes?: [RouteName, RouteName];
  /** 3.3: shots burn powder and powder boys carry it (default); the keep match is about the keep alone and turns it off (every gun fires at its full rate). */
  powder?: boolean;
  /** 5.2: pay comes by road, and the gun hills are armed (default, but in a siege of the march, which has its own script, and where there is no gold). Without it the keep earns all of it. */
  pay?: boolean;
  /** 5.3: what each castle is built as (the enemy's, yours): the layout the match is made with must be of these (content layoutFor). Absent: two Squares. */
  forts?: [FortName, FortName];
  /** 5.4: which nation each side is (the enemy, you): its companies, its prices, its giants (nationOptions arms its castle too). Absent: neither is of any. */
  nations?: [NationName, NationName];
  /** 5.4: giants may walk here (a match whose nations have any has them anyway; a siege's script may send some). */
  giants?: boolean;
  /** Phase 5: gold is earned and spent (default). Without it nobody has any and nothing pays: the gunners' duel. What costs nothing (a gun put back on its mount) goes on. */
  gold?: boolean;
  /** The march: masonry already down when the match begins (ids, from ruinPieces). */
  ruin?: number[];
  /** 3.7: which castles have the timber gallery along their front wall, and a steady wind (m/s) in place of one that turns (SiegeRules). */
  galleries?: [boolean, boolean];
  breeze?: number;
  /** 3.7: the tick it begins to rain, and whether nothing breaks the bridges. */
  rain?: number;
  sound?: boolean;
  /** Phase 5: the great stones beside each team's trebuchet, where they are counted (SiegeRules). */
  stones?: [number, number];
  /** The march: this match is a siege with a script, a goal and honours of its own (Siege). */
  siege?: SiegeRules;
}

/** What a team did in a match, for the end screen. */
export interface TeamStats {
  goldEarned: number;
  goldSpent: number;
  stonesRebuilt: number;
  rubbleCleared: number;
  laddersRaised: number;
  laddersLost: number;
  /** Times its men began storming the enemy courtyard, and times it beat a storm of its own courtyard off. */
  stormsBegun: number;
  stormsHeld: number;
  /** After M5: enemy guns it knocked out, and its own guns knocked out. */
  gunsSilenced: number;
  gunsLost: number;
  /** 3.6: people of its household it has lost (men at their posts, walking out or at work who were knocked down). */
  householdLost: number;
  /** 5.2: wagons of its pay that came home, that the other side brought home instead, and that were lost on the road. */
  wagonsHome: number;
  wagonsRobbed: number;
  wagonsLost: number;
  /** 5.4: giants of its own that fell. */
  giantsLost: number;
  /** 5.9: ticks its men had the hill. */
  hillHeld: number;
}

/** An emplacement's barrel and, when nobody mans it, what it is laying on. */
export interface Gun {
  yaw: number;
  pitch: number;
  /** The minion it is laying on (-1: none), the aim it turns to, the charge, and its error offset (m) for that target. */
  target: number;
  aimYaw: number;
  aimPitch: number;
  charge: number;
  errX: number;
  errZ: number;
  /** A minion it found it cannot fire at without hitting its own castle (it looks past him next time). */
  skip: number;
  /** 3.2: its target stands on one of its team's marks (smaller error, shorter reload). */
  marked: boolean;
  /** 3.7: there is somebody it would lay on, but it cannot see him through the smoke (for the page: not hashed). */
  blind: boolean;
  /** What it is laying on that is not a man (-1: nothing): 5.4, a giant (TALL_KEY and his id). */
  tall: number;
}

/** Which team an emplacement belongs to: the castle on its side of the field. */
export function teamOf(e: Emplacement): Team {
  return e.z < MID_Z ? Team.Player : Team.Enemy;
}

/** Is a point within r of a bridge (its deck, end to end)? */
function nearBridge(x: number, z: number, r: number): boolean {
  for (const b of BRIDGES) {
    const dx = Math.abs(x - b.x) - b.width / 2, dz = Math.abs(z - b.z) - b.length / 2;
    const ox = dx > 0 ? dx : 0, oz = dz > 0 ? dz : 0;
    if (ox * ox + oz * oz < r * r) return true;
  }
  return false;
}

/**
 * Would a shot from e at (x, z), `range` metres away, put a bridge at risk?
 * It may come down anywhere within the gun's error of its mark, and a flat
 * gun's miss flies on along its line. A man carrying a powder keg is a burst
 * waiting to happen (M5 audit: a swivel's shot set off a chain of kegs on a
 * deck and the valley was cut for good), so he is left alone near a bridge.
 */
function bridgeAtRisk(e: Emplacement, x: number, z: number, U: UnmannedDef, range: number, keg: boolean, errScale = 1): boolean {
  const pad = U.clearBridge + (keg ? KEG.burst.radius + 1.5 : 0);
  if (nearBridge(x, z, (U.errBase + U.errPerM * range) * errScale + pad)) return true;
  if (U.overshoot <= 0) return false;
  const dx = x - e.x, dz = z - e.z;
  const d = dsqrt(dx * dx + dz * dz) + 1e-9;
  for (let s = 0; s <= U.overshoot; s += 2) if (nearBridge(x + (dx / d) * s, z + (dz / d) * s, U.clearBridge)) return true;
  return false;
}

/** Is a match input well formed (online, inputs come from another page: anything else is refused)? */
function wellFormed(input: MatchInput): boolean {
  if (!input || typeof input !== "object") return false;
  const int = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  const one = <T>(list: readonly T[], v: unknown) => typeof v === "string" && list.includes(v as T);
  const slots = MATCH_EMPLACEMENTS.length - 1, plots = PLOTS.length - 1;
  switch (input.kind) {
    case "fire":
      return int(input.emplacement, 0, slots) && num(input.yaw) && num(input.pitch) && num(input.charge) && num(input.fuse) && int(input.spin, 0, 4) && (input.round === undefined || int(input.round, 0, 2));
    case "loose":
      return int(input.emplacement, 0, slots) && num(input.at);
    case "aim":
      return int(input.emplacement, 0, slots) && num(input.yaw) && num(input.pitch);
    case "order":
      return int(input.order, 0, 2);
    case "route":
      return one(ROUTE_NAMES, input.route);
    case "man": {
      const l = input.left;
      return int(input.emplacement, -1, slots) && (l === undefined || (!!l && typeof l === "object" && int(l.emplacement, 0, slots) && num(l.yaw) && num(l.pitch)));
    }
    case "repair":
      return one(REPAIR_KINDS, input.repair) && typeof input.on === "boolean";
    case "surrender":
      return true;
    case "build":
      return int(input.plot, 0, plots) && one(BUILDING_KINDS, input.building);
    case "buttress":
      return one(BUTTRESS_FACES, input.face);
    case "buy":
      return int(input.emplacement, 0, slots) && one(WEAPON_KINDS, input.weapon);
    case "upgrade":
      return int(input.emplacement, 0, slots) && one(UPGRADE_KINDS, input.upgrade);
    case "barracks":
      return int(input.plot, 0, plots) && (input.mix === undefined || one(MIX_NAMES, input.mix)) && (input.route === undefined || one(ROUTE_NAMES, input.route));
    case "mark":
      return int(input.emplacement, 0, slots);
    case "salvo":
      return int(input.mark, 1, REGISTER.max) && (input.mortar === undefined || typeof input.mortar === "boolean");
    case "powder":
      return true;
    case "household":
      return one(FIRST_KINDS, input.first);
    case "hire":
      return one(HIRE_KINDS, input.what);
    default:
      return false;
  }
}

/** Ticks between an unmanned gun's looks for a target (staggered by emplacement). */
const LOOK_EVERY = 30;
/** An unmanned gun fires when it is this close to its aim (rad). */
const ON_MARK = 0.0015;
/** 5.4: Gun.tall from here up is a giant (and his id). */
const TALL_KEY = 100000;

export class Match {
  readonly world: SandboxSim;
  readonly emplacements: Emplacement[];
  readonly gold: [number, number] = [MATCH.startGold, MATCH.startGold];
  /** Shots each team fired itself, and shots its unmanned weapons fired. */
  readonly shots: [number, number] = [0, 0];
  readonly autoShots: [number, number] = [0, 0];
  /** Of those, shots at men on a mark of the team (a read-only count for tools: not in the hash). */
  readonly autoOnMark: [number, number] = [0, 0];
  /** For tools (not in the hash): every build, buy and upgrade the estate accepted from an input, as [tick, castle, "build mill 1" | "buy mortar 7" | "upgrade heavyShot 0"]; plots and slots are the castle's own (slot 0 to 7). */
  readonly applied: Array<[number, 0 | 1, string]> = [];
  /** Each team's barracks route for its next waves, and waves sent so far. */
  readonly route: [RouteName, RouteName] = ["centre", "centre"];
  /** 3.5: whether each team's signal mast worked at the last step (a mast that works again re-sends the standing order). */
  private mastUp: [boolean, boolean] = [true, true];
  readonly waves: [number, number] = [0, 0];
  /** The emplacement each team rides (-1: none). */
  readonly manned: [number, number] = [-1, -1];
  /** Every emplacement's barrel (in emplacement order). */
  readonly guns: Gun[];
  result: MatchResult | null = null;
  /** Each team's repair switches, by kind of section. All on to start. */
  readonly repairs: [Record<RepairKind, boolean>, Record<RepairKind, boolean>] = [allOn(), allOn()];
  /**
   * Per castle: ticks its enemy has held its courtyard, outnumbering its
   * defenders (`stormHold` storms it). It counts up while they outnumber,
   * goes back while the defenders do (3.7), and drains when none are inside.
   */
  readonly storm: [number, number] = [0, 0];
  /** Ticks that take a courtyard: STORM.hold in a siege of the march, MATCH.hold in any other match. */
  readonly stormHold: number;
  readonly stormsBegun: [number, number] = [0, 0];
  readonly stormsHeld: [number, number] = [0, 0];
  /** M3: gold coming in (income, bounties, masonry, trick shots) and going out, and what is built and bought. */
  readonly economy: Economy;
  readonly estate: Estate;
  /** 5.4: what nation each side is (null: none). */
  readonly nations: readonly [Nation | null, Nation | null];
  /** 5.2: when wagons set out and what they bring (null: pay does not come by road). */
  readonly pay: PayRoads | null;
  private inputs = new Map<number, Array<{ team: Team; input: MatchInput }>>();
  /**
   * An observer (the page's replay log): told of every input that reaches `apply`, on the tick it is applied, in the order applied.
   * It changes no state; the match plays out the same with or without it.
   */
  onInput: ((tick: number, team: Team, input: MatchInput) => void) | null = null;
  private garrison: boolean;
  private autoFire: [boolean, boolean];
  private keen: [number, number];
  private suddenAt: number;
  private owner: Team[];
  /** When time is called (MATCH.timeLimitTick unless a test brings it forward). */
  private timeAt: number;
  /** The unmanned weapons' aim errors, drawn in the order they lay on targets. */
  private rng: Rng;
  private barracks: boolean;
  /** 3.7: which castles began with an oak gallery along their front. */
  private galleries: readonly [boolean, boolean];
  private plan: boolean;
  private rotate: boolean;
  /** Waves the enemy's first barracks has sent (its route turns with them). */
  private enemyWaves = 0;
  /** 3.2: each team's marks and fire for effect (marks are the team's alone: show a page only its own). */
  readonly register: Register;
  /** The march: the siege this match is, or null. */
  readonly siege: Siege | null = null;
  /** Waves each barracks plot has sent (every other one from the second carries a ladder). */
  private plotWaves: [number[], number[]] = [PLOTS.map(() => 0), PLOTS.map(() => 0)];
  /** 5.7: hirings each side has paid for, and the tick of its last. */
  readonly hired: [number, number] = [0, 0];
  private hiredAt: [number, number] = [-HIRE.every, -HIRE.every];
  /** 5.4: a giant is to come with the next company there is room for him beside (0 or 1 to a side). */
  private tallDue: [number, number] = [0, 0];

  constructor(R: Rapier, layout: CastleLayout, opts: MatchOptions) {
    // The match's own copies: empty slots fill in as guns are bought, upgrades are worked in.
    this.emplacements = (opts.emplacements ?? MATCH_EMPLACEMENTS).map((e) => ({ ...e }));
    // 5.2: pay by road, and the gun on each hill. (A siege arms a hill as it does any place, and its script sends the wagons.)
    const pay = opts.siege ? opts.siege.wagons !== undefined : opts.pay !== false && opts.gold !== false;
    if (pay && !opts.siege) for (const e of this.emplacements) if (e.id % SLOTS_PER_CASTLE === HILL_SLOT) delete e.empty;
    const buildings = [0, 1].flatMap((castle) => (opts.startBuildings?.[castle] ?? START_BUILDINGS).map((b) => ({ castle, ...b })));
    const giants = opts.giants === true || (opts.siege?.giants?.length ?? 0) > 0 || (opts.nations ?? []).some((n) => NATIONS[n].giants !== null);
    this.world = new SandboxSim(R, layout, { seed: opts.seed, minions: 0, emplacements: this.emplacements, army: true, buildings, powder: opts.powder, ruin: opts.ruin, galleries: opts.galleries, timber: !opts.siege && opts.masons !== false, breeze: opts.breeze, rain: opts.rain, sound: opts.sound, stones: opts.stones, pay, giants });
    this.galleries = opts.galleries ?? [false, false];
    this.owner = this.emplacements.map(teamOf);
    this.economy = new Economy(this.world, this.gold, (emp) => this.owner[emp] ?? -1, opts.gold === false, pay && !opts.siege);
    this.pay = pay ? new PayRoads(this.world, this.economy, !opts.siege, opts.powder !== false) : null;
    if (opts.gold === false) this.gold[0] = this.gold[1] = 0;
    this.nations = opts.nations ? [NATIONS[opts.nations[0]], NATIONS[opts.nations[1]]] : [null, null];
    // 5.4: some of what a nation begins with takes its time: a great engine is put together where it stands. And a siege may find a castle's gunners still at breakfast.
    for (const e of this.emplacements) if (!e.empty) this.world.reload[e.id] = Math.max(this.nations[this.owner[e.id]]?.rigs[e.weapon] ?? 0, (opts.siege?.late?.[this.owner[e.id]] ?? 0) * 60);
    this.estate = new Estate(this.world, this.economy, this.emplacements, (emp) => this.owner[emp] ?? -1, this.nations);
    this.plan = opts.plan !== false;
    this.rotate = opts.rotate !== false;
    this.guns = this.emplacements.map((e) => {
      const w = WEAPONS[e.weapon];
      const pitch = w.restPitch < w.minPitch ? w.minPitch : w.restPitch > w.maxPitch ? w.maxPitch : w.restPitch;
      return { yaw: e.baseYaw, pitch, target: -1, aimYaw: e.baseYaw, aimPitch: pitch, charge: 1, errX: 0, errZ: 0, skip: -1, marked: false, blind: false, tall: -1 };
    });
    this.rng = new Rng((hashString("unmanned") ^ opts.seed) >>> 0);
    this.barracks = opts.barracks !== false;
    this.garrison = opts.garrison !== false;
    this.keen = opts.keen ? [opts.keen[0], opts.keen[1]] : [MATCH.keen, MATCH.keen];
    this.autoFire = Array.isArray(opts.gunnery) ? [opts.gunnery[0], opts.gunnery[1]] : [opts.gunnery !== false, opts.gunnery !== false];
    this.suddenAt = opts.suddenDeathTick ?? MATCH.suddenDeathTick;
    this.timeAt = opts.timeLimitTick ?? MATCH.timeLimitTick;
    this.stormHold = opts.siege ? STORM.hold : MATCH.hold;
    if (this.garrison) for (const team of [Team.Enemy, Team.Player]) this.army.spawnGarrison(team, opts.siege?.garrison[team] ?? GARRISON.size, true);
    if (opts.orders) for (const team of [Team.Enemy, Team.Player]) this.army.setOrder(team, opts.orders[team]);
    if (opts.routes) {
      for (const team of [Team.Enemy, Team.Player]) {
        this.route[team] = opts.routes[team];
        this.estate.setRoutes(team, opts.routes[team]);
      }
    }
    const works = this.world.works!;
    works.policy = {
      allowed: (team, kind) => this.repairs[team][kind],
      // Repairs are paid like anything else (M3's economy keeps the books).
      pay: (team, cost) => !this.result && this.economy.pay(team, cost),
    };
    if (opts.masons !== false) for (const team of [Team.Enemy, Team.Player]) if (opts.siege?.masons[team] !== false) works.spawnCrew(team);
    // 3.3: the powder boys serve the gun the team rides first.
    if (this.world.carriers) this.world.carriers.policy = { riding: (team) => this.manned[team] };
    // After M5: a knocked-out gun's crew puts it back for gold, through the same books as everything else.
    this.world.mounts.policy = { pay: (team, cost) => !this.result && this.economy.pay(team, cost) };
    this.world.gangs!.policy = { pay: (team, cost) => !this.result && this.economy.pay(team, cost) };
    this.register = new Register(
      { world: this.world, emplacements: this.emplacements, owner: (emp) => this.owner[emp] ?? -1, manned: (team) => this.manned[team] ?? -1, reloadScale: () => this.reloadScale(),
        ownNear: (team, x, z, r) => this.ownNear(team as Team, x, z, r),
        bridgeAtRisk: (e, x, z, errScale) => {
          const dx = x - e.x, dz = z - e.z;
          return bridgeAtRisk(e, x, z, UNMANNED[e.weapon] ?? UNMANNED.longGun!, dsqrt(dx * dx + dz * dz), false, errScale);
        },
        aimed: (emp, yaw, pitch) => this.aimed(emp, yaw, pitch),
        spotter: (team) => this.spotter(team),
        crew: (emp) => this.world.household?.crew(emp) ?? 2 },
      opts.seed,
    );
    // 3.6: the household: its crews at the guns and the keepers at their posts, the masons' and boys' seats, the reserve; the team's ridden gun is served first.
    const household = this.world.household;
    if (household) {
      household.policy = { riding: (team) => this.manned[team] };
      household.start();
    }
    if (opts.siege) {
      this.siege = new Siege(this, opts.siege);
      // 5.2: men who are on their hill already, their gun dug in.
      for (const team of [Team.Enemy, Team.Player]) if (opts.siege.hills?.[team]) this.world.hills?.garrison(team, this.army);
      this.gold[0] = opts.siege.gold[0];
      this.gold[1] = opts.siege.gold[1];
    }
  }

  /** Gold each team earned (income included) and spent: the economy's books. */
  get earned(): [number, number] {
    return this.economy.earned;
  }
  get spent(): [number, number] {
    return this.economy.spent;
  }

  /** Sudden death (15:00 on): income doubles and every gun reloads faster. */
  get suddenDeath(): boolean {
    return this.tick >= this.suddenAt;
  }

  /** Reloads as a share of each weapon's own, now. */
  private reloadScale(): number {
    return this.suddenDeath ? MATCH.suddenReload : 1;
  }

  /**
   * Gold a second a team earns as income now: its keep and each working
   * Powder Mill (Economy.incomeRate), doubled in sudden death. All income
   * goes through here.
   */
  income(team: Team): number {
    return this.economy.incomeRate() * (this.siege?.rules.income[team] ?? 1) * (this.suddenDeath ? MATCH.suddenIncome : 1);
  }

  /** 3.4: the state of a team's buttress on a face: 0 empty, 1 rising, 2 standing. */
  buttress(team: number, face: ButtressFace): 0 | 1 | 2 {
    return this.estate.buttressState(team, face);
  }

  /** 3.5: does a team's organ work (true in a world without organs)? */
  organUp(team: number, organ: OrganKind): boolean {
    const o = this.world.organs;
    if (o && !o.working(team, ORGAN_KINDS.indexOf(organ))) return false;
    // 3.6: the bell and the mast work only while their keeper is at his post (the crane has none).
    const h = this.world.household;
    if (!h) return true;
    return organ === "bell" ? h.keeper(team, StationKind.Bell) : organ === "mast" ? h.keeper(team, StationKind.Mast) : true;
  }

  /** 3.5: does a team have a working spotter's tower (its marks last SPOTTER.life and every gun shares them)? */
  spotter(team: number): boolean {
    // 3.6: with his spotter at his post.
    return this.estate.spotter(team) && (this.world.household?.keeper(team, StationKind.Spotter) ?? true);
  }

  /**
   * Charges of powder a second a team makes now: its keep's cellar and each
   * working Powder Mill (Economy.powderRate), doubled in sudden death. All
   * powder made goes through here.
   */
  powderRate(team: Team): number {
    return this.economy.powderRate(this.estate.mills(team)) * (this.suddenDeath ? POWDER.sudden : 1);
  }

  get tick(): number {
    return this.world.tick;
  }

  /** The world's army (a match always has one). */
  get army() {
    return this.world.army!;
  }

  free() {
    this.world.free();
  }

  /** Queue a team's input for a tick (now or later). Whether it is allowed is decided on that tick. */
  queue(tick: number, team: Team, input: MatchInput) {
    const t = tick < this.tick ? this.tick : tick;
    let list = this.inputs.get(t);
    if (!list) this.inputs.set(t, (list = []));
    list.push({ team, input });
  }

  /** 5.4: how long a side's barracks take over their next companies (ticks): some nations are in less of a hurry. */
  private beat(team: Team): number {
    return this.nations[team]?.muster ?? WAVES.every;
  }

  /** Ticks until a side's barracks send their next waves. */
  nextWaveIn(team: Team = Team.Player): number {
    const t = this.tick, every = this.beat(team);
    if (t <= WAVES.first) return WAVES.first - t;
    const k = (t - WAVES.first) % every;
    return k === 0 ? 0 : every - k;
  }

  step() {
    const tick = this.tick;
    const list = this.inputs.get(tick);
    if (list) {
      this.inputs.delete(tick);
      // Team by team, each in the order it sent them (M5: online, each page queues its own inputs before the
      // friend's arrive, so the order of arrival is not the same on both machines; this order is).
      list.sort((a, b) => a.team - b.team);
      // Only while the match is on (a surrender ends it there: of what follows in the tick, only the other side's surrender counts).
      for (const { team, input } of list) {
        if (!wellFormed(input)) continue;
        if (this.result && input.kind !== "surrender") continue;
        this.onInput?.(tick, team, input);
        this.apply(team, input, tick);
      }
    }
    if (!this.result) {
      // M3: the enemy castle follows its build order (until the AI).
      if (this.plan && tick % 30 === 0) this.estate.followPlan(Team.Enemy, tick);
      if (this.barracks && tick >= WAVES.first) for (const team of [Team.Player, Team.Enemy]) {
        if ((tick - WAVES.first) % this.beat(team) === 0 && this.siege?.rules.barracks[team] !== false) this.sendWaves(team);
      }
      this.siege?.before(tick);
      this.pay?.before(tick);
      if (this.autoFire[0] || this.autoFire[1]) this.gunnery(tick);
      if (this.world.hills) this.greatGun(tick);
      this.register.beforeStep(tick);
    }
    const G = this.world.giants;
    if (G) for (const t of [0, 1] as const) {
      // 5.4: who sits on a giant's shoulder, and where he looks; nobody once he has gone to work, or down.
      const e = this.emplacements[firstSlot(t) + GIANT_SLOT];
      G.ride(t, !this.result && this.manned[t] === e.id, this.guns[e.id].yaw, e);
      if (this.manned[t] === e.id && !G.ready(t)) this.manned[t] = -1;
    }
    this.world.step();
    this.register.afterStep(tick);
    // 3.5: a mast that works again reaches the waves in the field with the team's standing order (roads are not replayed).
    for (const t of [0, 1] as const) {
      const up = this.organUp(t, "mast");
      if (up && !this.mastUp[t]) this.army.setOrder(t, this.army.order[t], true);
      this.mastUp[t] = up;
    }
    if (this.result) return;
    // M3: bounties, masonry and trick shots from this step; then income, through the one income function.
    this.economy.step(tick);
    this.pay?.step(this.suddenDeath ? MATCH.suddenIncome : 1);
    if (tick % MATCH.incomeEvery === MATCH.incomeEvery - 1) {
      for (const team of [Team.Enemy, Team.Player]) {
        this.economy.payIncome(team, this.income(team));
        this.economy.payPowder(team, this.powderRate(team));
      }
    }
    // Storming: attackers inside a courtyard who outnumber its defenders, for stormHold ticks.
    const army = this.army;
    for (const c of [0, 1] as const) {
      const a = army.attackers[c], d = army.defenders[c];
      if (a >= STORM.min && a > d) {
        if (this.storm[c] === 0) this.stormsBegun[1 - c]++;
        this.storm[c]++;
      } else if (a === 0 && this.storm[c] > 0) {
        this.storm[c] = this.storm[c] > STORM.drain ? this.storm[c] - STORM.drain : 0;
        if (this.storm[c] === 0) this.stormsHeld[c]++;
      } else if (d > a && this.storm[c] > 1) this.storm[c] = this.storm[c] > STORM.back + 1 ? this.storm[c] - STORM.back : 1;
    }
    // A keep is toppled when its banner comes down, a courtyard is stormed when it has been held long enough: the other team wins.
    const [down0, down1] = this.world.castle.toppled;
    const taken0 = this.storm[0] >= this.stormHold, taken1 = this.storm[1] >= this.stormHold;
    const lost0 = down0 || taken0, lost1 = down1 || taken1;
    if (this.siege) {
      const end = this.siege.after(tick, { keep: [down0, down1], court: [taken0, taken1] });
      if (end) {
        this.result = end;
        return;
      }
    }
    if (lost0 || lost1) {
      const winner: Team | -1 = lost0 && lost1 ? -1 : lost0 ? Team.Player : Team.Enemy;
      this.result = { winner, reason: down0 || down1 ? "keep" : "storm", tick };
    } else if (tick + 1 >= this.timeAt) {
      // Time (M5 audit: with every bridge blown and both sides out of shells' reach a match could go on for ever):
      // the keep with more floors still under its banner, then the side that brought down more of the other castle.
      const f0 = this.floorsUnder(0), f1 = this.floorsUnder(1);
      const m0 = this.masonryDown(0), m1 = this.masonryDown(1);
      const winner: Team | -1 = f0 !== f1 ? (f0 > f1 ? Team.Enemy : Team.Player) : m0 !== m1 ? (m0 < m1 ? Team.Enemy : Team.Player) : -1;
      this.result = { winner, reason: "time", tick };
    }
  }

  /** How many of a castle's keep storeys still stand under its banner (3: it flies from the roof; 0: it is down). */
  floorsUnder(castle: 0 | 1): number {
    const c = this.world.castle;
    if (c.toppled[castle]) return 0;
    const y = c.bodies[c.layout.bannerIds[castle]].translation().y;
    let n = 0;
    for (const course of KEEP_STOREYS) if (course * CASTLE_SHAPE.course <= y + 0.25) n++;
    return n;
  }

  private apply(team: Team, input: MatchInput, tick: number) {
    switch (input.kind) {
      case "fire": {
        // Only from the team's own emplacements, armed, and only when loaded (and with a real aim: online it is another page's).
        const e = this.emplacements[input.emplacement];
        if (e && isGiant(e.weapon) && this.owner[e.id] === team) {
          // 5.4: whoever rides a giant says throw.
          if (this.manned[team] !== e.id || this.world.reload[e.id] > 0 || !this.world.giants?.ready(team) || !Number.isFinite(input.yaw) || !Number.isFinite(input.charge)) return;
          this.shots[team]++;
          if (team === Team.Player) this.siege?.shot(e.weapon);
          this.world.queue(tick, { ...input, auto: false });
          this.setGun(e.id, input.yaw, 0);
          return;
        }
        if (!e || e.empty || this.owner[e.id] !== team || this.world.reload[e.id] > 0) return;
        // After M5: a knocked-out gun does not fire until its crew has it back.
        if (!this.world.mounts.up(e.id)) return;
        if (!Number.isFinite(input.yaw) || !Number.isFinite(input.pitch) || !Number.isFinite(input.charge) || !Number.isFinite(input.fuse)) return;
        // Phase 5: an engine with nothing left to throw does not, nor the gun on a hill that is not theirs now.
        if (this.world.engines?.stones(e.id) === 0) return;
        if (this.world.hills && !this.world.hills.ready(e.id)) return;
        // 3.3: a box that cannot pay for the shot refuses the fire.
        if (!this.world.paysFor(e, input.round)) return;
        this.shots[team]++;
        if (team === Team.Player) this.siege?.shot(e.weapon);
        this.world.queue(tick, { ...input, auto: false, reload: this.reloadScale() });
        this.setGun(e.id, input.yaw, input.pitch);
        return;
      }
      case "loose":
        if (this.emplacements[input.emplacement] && this.owner[input.emplacement] === team) this.world.queue(tick, { kind: "loose", emplacement: input.emplacement, at: input.at });
        return;
      case "order":
        if (input.order === Order.Advance || input.order === Order.Hold || input.order === Order.Push) this.army.setOrder(team, input.order, this.organUp(team, "mast"));
        return;
      case "route":
        if (!ROUTE_NAMES.includes(input.route)) return;
        this.route[team] = input.route;
        this.estate.setRoutes(team, input.route);
        // The army pass: the waves already out that have not crossed take the new road too (holding ones walk to its marker),
        // while the mast works; without it only waves that muster later take the road.
        if (this.organUp(team, "mast")) this.army.setRoute(team, ROUTE_NAMES.indexOf(input.route));
        return;
      case "man": {
        const e = input.emplacement;
        if (e !== -1 && (!this.emplacements[e] || this.owner[e] !== team)) return;
        const left = input.left;
        if (left && this.emplacements[left.emplacement] && this.owner[left.emplacement] === team) this.setGun(left.emplacement, left.yaw, left.pitch);
        this.manned[team] = e;
        if (e >= 0) this.guns[e].target = -1;
        return;
      }
      case "repair":
        if (REPAIR_KINDS.includes(input.repair)) this.repairs[team][input.repair] = input.on === true;
        return;
      case "surrender":
        // Both sides giving up on the same tick is a draw; otherwise the other side wins.
        if (this.result) {
          if (this.result.reason === "surrender" && this.result.tick === tick && this.result.winner === team) this.result = { winner: -1, reason: "surrender", tick };
          return;
        }
        this.result = { winner: team === Team.Player ? Team.Enemy : Team.Player, reason: "surrender", tick };
        return;
      // M3: building, buying, upgrading and each barracks' waves (each refused if it cannot be done or paid for).
      case "build":
        if (this.estate.build(team, input.plot, input.building, tick)) this.applied.push([tick, team, `build ${input.building} ${input.plot}`]);
        return;
      case "buttress":
        if (this.estate.buttress(team, input.face, tick)) this.applied.push([tick, team, `buttress ${input.face}`]);
        return;
      case "buy":
        if (this.estate.buy(team, input.emplacement, input.weapon)) this.applied.push([tick, team, `buy ${input.weapon} ${input.emplacement - firstSlot(team)}`]);
        return;
      case "upgrade":
        if (this.estate.upgrade(team, input.emplacement, input.upgrade)) this.applied.push([tick, team, `upgrade ${input.upgrade} ${input.emplacement - firstSlot(team)}`]);
        return;
      case "barracks":
        this.estate.setBarracks(team, input.plot, input.mix, input.route);
        return;
      case "aim": {
        // Only the gun the team rides: the others are laid by their crews.
        const e = this.emplacements[input.emplacement];
        if (!e || (e.empty && !isGiant(e.weapon)) || this.owner[e.id] !== team || this.manned[team] !== e.id) return;
        if (!Number.isFinite(input.yaw) || !Number.isFinite(input.pitch)) return;
        this.setGun(e.id, input.yaw, input.pitch);
        return;
      }
      case "mark":
        this.register.makeMark(team, input.emplacement, tick);
        return;
      case "salvo":
        if (this.register.salvo(team, input.mark, input.mortar === true, tick) && team === Team.Player && this.siege) this.siege.volleys++;
        return;
      case "powder":
        if (this.estate.buyPowder(team)) this.applied.push([tick, team, "powder"]);
        return;
      case "household":
        this.world.household?.setFirst(team, input.first);
        return;
      case "hire":
        if (this.hire(team, input.what, tick)) this.applied.push([tick, team, `hire ${input.what}`]);
        return;
    }
  }

  /** 5.7: is there another giant to be had for gold (the gold itself, and whether a barracks stands, apart)? */
  giantToHire(team: Team = Team.Player): boolean {
    const G = this.world.giants;
    return (this.nations[team]?.giants.every ?? 0) > 0 && !!G && G.room && G.alive(team) < HIRE.tall;
  }

  /** 5.7: ticks until a side may hire again (0: now). */
  nextHireIn(team: Team = Team.Player): number {
    const left = this.hiredAt[team] + HIRE.every - this.tick;
    return left > 0 ? left : 0;
  }

  /**
   * 5.7: men for gold: what is left to buy when everything is built. They come to a barracks that works, as a wave does,
   * and take the first one's road: a company (what the barracks itself would send, if there is room for all of it under the
   * cap on men standing), or, where the nation has them, a giant, while fewer than HIRE.tall of its own are about.
   */
  private hire(team: Team, what: HireKind, tick: number): boolean {
    if (!this.barracks || this.siege?.rules.barracks[team] === false || this.nextHireIn(team) > 0) return false;
    const plots = this.estate.workingBarracks(team), plot = plots[0], cost = HIRE.price[what];
    if (plot === undefined || this.gold[team] < cost) return false;
    const road = ROUTE_NAMES.indexOf(this.estate.barracks[team][plot].route);
    if (what === "giant") {
      if (!this.giantToHire(team) || !this.world.giants!.send(team, road, tick)) return false;
    } else {
      const units = this.estate.waveUnits(team, plot);
      if (this.army.standing(team) + units.length > WAVES.maxStanding) return false;
      // Beside where the barracks' own companies form up; within the walls when the enemy is at the gate.
      const k = plots.length, inside = this.army.attackers[team] > 0 || this.army.pressed(team);
      this.army.spawnMix(team, road, units, (k & 1 ? -1 : 1) * 5.5 * ((k + 1) >> 1), undefined, { ladder: false, inside, nth: k });
    }
    this.economy.pay(team, cost);
    this.hired[team]++;
    this.hiredAt[team] = tick;
    return true;
  }

  /** A salvo shot is leaving this emplacement: turn the barrel of a gun nobody rides to it (the one a team rides is left alone: the page swings it back). */
  private aimed(id: number, yaw: number, pitch: number) {
    const e = this.emplacements[id];
    if (e && this.manned[this.owner[id]] !== id) this.setGun(id, yaw, pitch);
  }

  /** A gunner put this barrel here (clamped to its limits). */
  private setGun(id: number, yaw: number, pitch: number) {
    const e = this.emplacements[id], w = weaponOf(e);
    const g = this.guns[id];
    g.yaw = yaw < e.baseYaw - e.yawLimit ? e.baseYaw - e.yawLimit : yaw > e.baseYaw + e.yawLimit ? e.baseYaw + e.yawLimit : yaw;
    g.pitch = pitch < w.minPitch ? w.minPitch : pitch > w.maxPitch ? w.maxPitch : pitch;
    g.target = -1;
  }

  /**
   * Every working barracks of a team sends its wave (M3: its own mix down its
   * own route, formed up side by side outside the gate; the enemy's first
   * barracks takes the routes in turn until the AI arrives), as many as the
   * team's cap allows. The first tops the garrison up (M4); with the enemy in
   * its courtyard a wave musters inside and defends; and every other wave a
   * barracks sends from its second carries a ladder. M6 (match rules version
   * 8): the garrison's top-up and a wave mustering inside to defend are sent
   * whatever the cap on men standing: a castle whose men all waited out in the
   * field kept an empty courtyard (the cap is unseen, so nothing told the
   * player), and two waves stormed it.
   */
  private sendWaves(team: Team) {
    const plots = this.estate.workingBarracks(team);
    const attacked = this.army.attackers[team] > 0;
    // 3.7: or with the enemy in numbers before its gate, where they would form up.
    const inside = attacked || this.army.pressed(team);
    let k = 0;
    for (const plot of plots) {
      const route = this.rotate && team === Team.Enemy && plot === 0 ? ENEMY_ROUTES[this.enemyWaves++ % ENEMY_ROUTES.length] : this.estate.barracks[team][plot].route;
      const units = this.estate.waveUnits(team, plot);
      const room = WAVES.maxStanding - this.army.standing(team);
      let count = attacked ? units.length : room < units.length ? room : units.length;
      this.waves[team]++;
      const n = ++this.plotWaves[team][plot];
      // 5.4: every so many companies one of the tall ones goes with them.
      // (One who cannot come because there are enough of them about already comes with the next company there is room for him beside.)
      const G = this.nations[team]?.giants, nth = this.waves[team], tall = this.world.giants;
      if (G?.every && tall) {
        if (nth >= G.from && (nth - G.from) % G.every === 0) this.tallDue[team] = 1;
        if (this.tallDue[team] && tall.alive(team) < G.most && tall.send(team, ROUTE_NAMES.indexOf(route), this.world.tick)) this.tallDue[team] = 0;
      }
      // Side by side: the first in front of the gate, the next to its left and right, then further out.
      const offset = k === 0 ? 0 : (k & 1 ? -1 : 1) * 5.5 * ((k + 1) >> 1);
      k++;
      if (this.garrison && k === 1) {
        const short = (this.siege?.rules.garrison[team] ?? GARRISON.size) - this.army.garrisonCount(team);
        if (short > 0) count -= this.army.spawnGarrison(team, count <= 0 ? short : short < count ? short : count, false);
      }
      if (count <= 0) continue;
      const ladder = !inside && n >= WAVES.ladderFrom && (n - WAVES.ladderFrom) % WAVES.ladderEvery === 0;
      this.army.spawnMix(team, ROUTE_NAMES.indexOf(route), units.slice(0, count), offset, undefined, { ladder, inside, nth: k - 1 });
    }
  }

  /**
   * Weapons nobody mans lay on the enemy minion nearest their own gate within
   * reach, turn towards it at the weapon's own rates and fire when on their
   * mark: a slower reload, an aim that reads most of the wind, and an error that
   * grows with the range.
   */
  private gunnery(tick: number) {
    const mounts = this.world.mounts;
    const household = this.world.household;
    for (const e of this.emplacements) {
      const team = this.owner[e.id];
      const U = UNMANNED[e.weapon];
      // After M5: a knocked-out gun's crew is busy getting it back on its mount. M6: a team whose crews are not at its guns.
      if (!U || e.empty || !this.autoFire[team] || this.manned[team] === e.id || !mounts.up(e.id)) continue;
      // 3.6: a gun with no crew at it lays on nothing and fires nothing (you can still ride it).
      if (household && household.crew(e.id) === 0) {
        this.guns[e.id].target = -1;
        continue;
      }
      // 3.3: a gun whose box cannot pay for a shot lays on nothing and fires nothing.
      if (this.world.carriers && !this.world.carriers.canPay(e.id)) {
        this.guns[e.id].target = -1;
        continue;
      }
      const g = this.guns[e.id];
      const w = weaponOf(e);
      const hill = this.world.hills?.is(e.id) === true;
      if ((tick + e.id * 7) % LOOK_EVERY === 0 && this.world.reload[e.id] <= 60) {
        if (hill) this.layHill(e, g, team);
        else if (!this.layTall(e, g, team, U)) this.lay(e, g, team, U);
      }
      if (g.target < 0 && g.tall < 0) continue;
      const a = stepAim({ yaw: g.yaw, pitch: g.pitch }, { dYaw: g.aimYaw - g.yaw, dPitch: g.aimPitch - g.pitch, fine: false }, e, w);
      g.yaw = a.yaw;
      g.pitch = a.pitch;
      if (this.world.reload[e.id] > 0) continue;
      const dy = g.yaw - g.aimYaw, dp = g.pitch - g.aimPitch;
      if (dy > ON_MARK || dy < -ON_MARK || dp > ON_MARK || dp < -ON_MARK) continue;
      const m = this.world.minions.list[g.target];
      const tall = g.tall;
      g.target = g.tall = -1;
      if (tall < 0 && (!m || m.state !== MinionState.Upright)) continue;
      this.autoShots[team]++;
      if (g.marked) this.autoOnMark[team]++;
      this.world.queue(tick, { kind: "fire", emplacement: e.id, yaw: g.yaw, pitch: g.pitch, charge: g.charge, fuse: 0, spin: Spin.None, auto: true, reload: ((g.marked ? REGISTER.reload : hill ? HILL_WATCH.reload : U.reload) * this.reloadScale()) / this.keen[team] });
    }
  }

  /** The wind as the men at a gun nobody rides read it. */
  private air(): Air {
    return { x: this.world.wind.x, z: this.world.wind.z, read: GUNNERS_READ };
  }

  /**
   * 5.4: a long gun nobody rides lays on a giant of the other side's before it looks at any man: at his shins, where he will be
   * when the ball gets there, and not very well (he is big, his legs are not). True if it has one to lay on.
   */
  private layTall(e: Emplacement, g: Gun, team: Team, U: UnmannedDef): boolean {
    const G = this.world.giants;
    g.tall = -1;
    if (!G || e.weapon !== "longGun") return false;
    let best: (typeof G.list)[number] | null = null, near = Infinity;
    for (const t of G.list) {
      if (t.team === team || t.g.mode >= GiantMode.Dead) continue;
      const p = t.g.middle, dx = p.x - e.x, dz = p.z - e.z, d = dsqrt(dx * dx + dz * dz);
      if (d < U.minRange || d > U.maxRange || d >= near || yawTowards(e, p.x, p.z) === null || this.ownNear(team, p.x, p.z, 2)) continue;
      best = t;
      near = d;
    }
    if (!best) return false;
    const p = best.g.middle, v = best.g.way, y = this.world.terrain.heightAt(p.x, p.z) + GIANT_AIM.shin, first = solveAim(e, p.x, y, p.z);
    if (!first) return false;
    const r = (GIANT_AIM.errBase + GIANT_AIM.errPerM * near) / this.keen[team], rr = r * dsqrt(this.rng.next()), th = this.rng.range(0, 2 * DPI);
    const s = solveAim(e, p.x + v.x * first.time + rr * dcos(th), y + rr * 0.5 * dsin(th), p.z + v.z * first.time, this.air());
    if (!s || !clearOfCastle(e, s.yaw, s.pitch, s.charge, team, p.x, p.z)) return false;
    g.target = -1;
    g.marked = g.blind = false;
    g.tall = TALL_KEY + best.id;
    g.aimYaw = s.yaw;
    g.aimPitch = s.pitch;
    g.charge = s.charge;
    return true;
  }

  /** Choose a target for an unmanned gun and work out its aim (leading it, plus the gun's error). */
  private lay(e: Emplacement, g: Gun, team: Team, U: UnmannedDef) {
    const gate = MUSTER[team];
    let best = -1, bestD = Infinity, bestMarked = false;
    // 3.5: with the bell down a gun nobody mans sees the enemy late (BELL.late m from its gate) and marks do nothing for it.
    const belled = this.organUp(team, "bell");
    const reach = belled ? BELL.defend : BELL.late;
    const smoke = this.world.smoke;
    g.blind = false;
    for (const m of this.world.minions.list) {
      if (m.state !== MinionState.Upright || m.wave < 0 || m.team === team) continue;
      const dx = m.x - e.x, dz = m.z - e.z;
      const r2 = dx * dx + dz * dz;
      if (r2 < U.minRange * U.minRange || r2 > U.maxRange * U.maxRange) continue;
      if (yawTowards(e, m.x, m.z) === null) continue;
      const gx = m.x - gate.x, gz = m.z - gate.z;
      // 3.2: a man on one of the team's marks may be engaged anywhere in range, and counts as nearer the gate.
      const onMark = belled && this.register.onMark(team, m.x, m.z, e.id);
      const threat = onMark ? (gx * gx + gz * gz) * (REGISTER.nearScale * REGISTER.nearScale) : gx * gx + gz * gz;
      if ((!onMark && threat > reach * reach) || threat >= bestD) continue;
      if (m.id === g.skip) continue;
      const keg = m.unit === Unit.Sapper && (m.task === SapperTask.Carry || m.task === SapperTask.Plant);
      if (bridgeAtRisk(e, m.x, m.z, U, dsqrt(r2), keg, onMark ? REGISTER.errScale : 1)) continue;
      if (this.ownNear(team, m.x, m.z, U.clearOwn)) continue;
      // 3.7: nobody lays on a man he cannot see.
      if (smoke?.hides(e.x, e.y, e.z, m.x, m.y + 1.2, m.z)) {
        g.blind = true;
        continue;
      }
      bestD = threat;
      best = m.id;
      bestMarked = onMark;
    }
    if (best < 0) {
      g.target = -1;
      return;
    }
    const m = this.world.minions.list[best];
    const first = solveAim(e, m.x, m.y + 1, m.z);
    if (!first) {
      g.target = -1;
      return;
    }
    if (g.target !== best) {
      // A new target: the gun's error for it, drawn once.
      const dx = m.x - e.x, dz = m.z - e.z;
      const r = ((U.errBase + U.errPerM * dsqrt(dx * dx + dz * dz)) * (bestMarked ? REGISTER.errScale : 1)) / this.keen[team];
      const rr = r * dsqrt(this.rng.next());
      const th = this.rng.range(0, 2 * DPI);
      g.errX = rr * dcos(th);
      g.errZ = rr * dsin(th);
    }
    // Lead it: where it will be when the shot arrives, give or take the error.
    const x = m.x + m.vx * first.time + g.errX, z = m.z + m.vz * first.time + g.errZ;
    const s = solveAim(e, x, this.world.terrain.heightAt(x, z) + 1, z, this.air());
    if (!s || !clearOfCastle(e, s.yaw, s.pitch, s.charge, team, x, z)) {
      // Out of reach, or the shot would hit its own walls (a gun on the back tower firing short): look past him.
      if (s) g.skip = best;
      g.target = -1;
      return;
    }
    g.target = best;
    g.marked = bestMarked;
    g.aimYaw = s.yaw;
    g.aimPitch = s.pitch;
    g.charge = s.charge;
  }

  /** A long gun on the hill (one siege has it: HILL_WATCH), when nobody rides it: its crew lay it on the nearest of the other side's men below. */
  private layHill(e: Emplacement, g: Gun, team: Team) {
    const w = this.world, H = HILL_WATCH;
    const ground = (x: number, z: number) => w.terrain.heightAt(x, z);
    let x = 0, z = 0, man = -1, best = Infinity;
    for (const m of w.minions.list) {
      if (m.state !== MinionState.Upright || m.wave < 0 || m.team === team || isWorker(m)) continue;
      const dx = m.x - e.x, dz = m.z - e.z, d = dsqrt(dx * dx + dz * dz);
      if (d < H.from || d > H.range || d >= best || yawTowards(e, m.x, m.z) === null) continue;
      if (nearBridge(m.x, m.z, 4) || this.ownNear(team, m.x, m.z, 4)) continue;
      const first = solveAim(e, m.x, m.y + 1, m.z);
      if (!first) continue;
      best = d;
      man = m.id;
      x = m.x + m.vx * first.time;
      z = m.z + m.vz * first.time;
    }
    g.target = man;
    g.tall = -1;
    g.marked = false;
    if (man < 0) return;
    // Their error, drawn anew for every shot they lay.
    const r = ((H.errBase + H.errPerM * best) * dsqrt(this.rng.next())) / this.keen[team], th = this.rng.range(0, 2 * DPI);
    x += r * dcos(th);
    z += r * dsin(th);
    const s = solveAim(e, x, ground(x, z) + 1, z, this.air());
    if (!s) {
      g.target = -1;
      return;
    }
    g.aimYaw = s.yaw;
    g.aimPitch = s.pitch;
    g.charge = s.charge;
  }

  /** 5.9: ticks the great gun has stood loaded with nobody to lay it. */
  private greatIdle = 0;

  /**
   * 5.9: the great gun, loaded, and nobody rides it: after a while its crew fire it themselves, at the other side's keep and
   * not very well (GREAT_GUN). So whoever has the hill has something of it, whatever else he is busy with.
   */
  private greatGun(tick: number) {
    const H = this.world.hills, team = H ? H.holder : -1, e = H && team >= 0 ? this.emplacements[H.guns[team]] : null;
    if (!H || !e || e.empty || !isGreat(e.weapon) || !this.autoFire[team] || this.manned[team] === e.id || this.world.reload[e.id] > 0 || !this.world.mounts.up(e.id) || !H.ready(e.id)) {
      this.greatIdle = 0;
      return;
    }
    const g = this.guns[e.id], G = GREAT_GUN;
    if (this.greatIdle === 0) {
      const r = (G.err * dsqrt(this.rng.next())) / this.keen[team], th = this.rng.range(0, 2 * DPI);
      const s = solveAim(e, r * dcos(th), G.at + r * 0.7 * dsin(th), mirrorZ((1 - team) as 0 | 1, CASTLE_SHAPE.keepZ), this.air());
      if (!s) return;
      g.aimYaw = s.yaw;
      g.aimPitch = s.pitch;
      g.charge = s.charge;
    }
    this.greatIdle++;
    const a = stepAim({ yaw: g.yaw, pitch: g.pitch }, { dYaw: g.aimYaw - g.yaw, dPitch: g.aimPitch - g.pitch, fine: false }, e, weaponOf(e));
    g.yaw = a.yaw;
    g.pitch = a.pitch;
    const dy = g.yaw - g.aimYaw, dp = g.pitch - g.aimPitch;
    if (this.greatIdle < G.own || dy > ON_MARK || dy < -ON_MARK || dp > ON_MARK || dp < -ON_MARK) return;
    this.greatIdle = 0;
    this.autoShots[team]++;
    this.world.queue(tick, { kind: "fire", emplacement: e.id, yaw: g.yaw, pitch: g.pitch, charge: g.charge, fuse: 0, spin: Spin.None, auto: true, reload: this.reloadScale() });
  }

  /** Is one of the team's own upright minions within r of a point? */
  private ownNear(team: Team, x: number, z: number, r: number): boolean {
    const r2 = r * r;
    for (const m of this.world.minions.list) {
      if (m.team !== team || m.state !== MinionState.Upright || m.wave < 0) continue;
      // 3.6: the household up on a wall or a tower is not where shots at the ground land.
      if (m.role === Role.Crew && m.y > 2) continue;
      const dx = m.x - x, dz = m.z - z;
      if (dx * dx + dz * dz < r2) return true;
    }
    return false;
  }

  /** Pieces of a castle that have come loose or turned to dust (of its buildings, only what was built). */
  masonryDown(castle: 0 | 1): number {
    const c = this.world.castle;
    const st = this.world.structures;
    const bt = this.world.buttresses;
    let n = 0;
    for (const s of c.layout.stones) {
      if (s.castle !== castle || !c.dynamic[s.id]) continue;
      if (s.plot !== undefined && (!st || st.slot(castle, s.plot).kind !== s.building)) continue;
      // 3.7: a gallery this battle never had is not masonry down.
      if (s.part === "gallery" && !this.galleries[castle]) continue;
      // 3.4: a buttress counts only once it is up (one not bought, or still rising, is not masonry down).
      if (s.part === "buttress" && (!bt || !bt.mendable(s.id))) continue;
      n++;
    }
    return n;
  }

  /** Each team's fighting men standing and fallen, and its masons fallen. */
  armyCounts(): { standing: [number, number]; fallen: [number, number]; masonsFallen: [number, number] } {
    const standing: [number, number] = [0, 0], fallen: [number, number] = [0, 0], masonsFallen: [number, number] = [0, 0];
    for (const m of this.world.minions.list) {
      if (m.wave < 0) continue;
      if (isWorker(m)) {
        if (m.role === Role.Mason && m.state !== MinionState.Upright) masonsFallen[m.team]++;
        continue;
      }
      if (m.state === MinionState.Upright) standing[m.team]++;
      else fallen[m.team]++;
    }
    return { standing, fallen, masonsFallen };
  }

  /** What each team did, for the end screen. */
  stats(team: Team): TeamStats {
    const w = this.world.works!.status(team);
    const L = this.world.ladders!;
    return {
      goldEarned: this.earned[team],
      goldSpent: this.spent[team],
      stonesRebuilt: w.laid,
      rubbleCleared: w.cleared,
      laddersRaised: L.planted[team],
      laddersLost: L.lost[team],
      stormsBegun: this.stormsBegun[team],
      stormsHeld: this.stormsHeld[team],
      gunsSilenced: this.economy.silenced[team],
      gunsLost: this.economy.silenced[1 - team],
      householdLost: this.world.household?.lost[team] ?? 0,
      wagonsHome: this.world.wagons?.count.home[team] ?? 0,
      wagonsRobbed: this.world.wagons?.count.robbed[team] ?? 0,
      wagonsLost: this.world.wagons?.count.lost[team] ?? 0,
      giantsLost: this.world.giants?.fallen[team] ?? 0,
      hillHeld: this.world.hills?.held[team] ?? 0,
    };
  }

  /** Hash of the whole match: the world's state plus gold, shots, the result, waves, orders and guns. */
  hash(): { state: string; world: string } {
    const w = this.world.hash();
    const r = this.result;
    const nums = [this.tick, this.gold[0], this.gold[1], this.shots[0], this.shots[1], this.autoShots[0], this.autoShots[1], r ? r.winner : -2, r ? r.tick : -1, parseInt(w.state, 16)];
    nums.push(ROUTE_NAMES.indexOf(this.route[0]), ROUTE_NAMES.indexOf(this.route[1]), this.waves[0], this.waves[1], this.manned[0], this.manned[1]);
    nums.push(this.storm[0], this.storm[1], this.stormsBegun[0], this.stormsBegun[1], this.stormsHeld[0], this.stormsHeld[1]);
    for (const r of this.repairs) for (const k of REPAIR_KINDS) nums.push(r[k] ? 1 : 0);
    if (r) nums.push(r.reason === "keep" ? 0 : r.reason === "storm" ? 1 : r.reason === "goal" ? 3 : 2);
    for (const g of this.guns) nums.push(g.yaw, g.pitch, g.target, g.aimYaw, g.aimPitch, g.charge, g.errX, g.errZ, g.marked ? 1 : 0, g.tall);
    nums.push(this.greatIdle);
    // M3: gold earned and spent, open trick-shot tallies, what is built and bought, the enemy's build order, each barracks' waves.
    this.economy.hashInto(nums);
    this.estate.hashInto(nums);
    nums.push(this.enemyWaves);
    nums.push(this.mastUp[0] ? 1 : 0, this.mastUp[1] ? 1 : 0);
    for (const p of this.plotWaves) nums.push(...p);
    if (this.hired[0] + this.hired[1] > 0) nums.push(this.hired[0], this.hired[1], this.hiredAt[0], this.hiredAt[1]);
    if (this.world.giants) nums.push(this.tallDue[0], this.tallDue[1]);
    this.register.hashInto(nums);
    this.pay?.hashInto(nums);
    this.siege?.hashInto(nums);
    const f = new Float64Array(nums);
    return { state: hex8(hashBytes(new Uint8Array(f.buffer))), world: w.world };
  }
}

function allOn(): Record<RepairKind, boolean> {
  return { gate: true, walls: true, towers: true, keep: true, works: true };
}
