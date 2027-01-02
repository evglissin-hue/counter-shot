// The renderer: Three.js WebGPU (falls back to WebGL2), one painted look
// (styles.ts) in many lights (moods.ts), four quality tiers, and an engraver
// that can draw any of it as a plate (ink.ts). It draws what the page tells it
// (see api.ts) and makes no game or physics decisions.
//
// Call order: init(), setLayout(), setQuality(), resize(), then applyFrame()
// and render(dt) every frame. Every call is safe before init() resolves.

import * as THREE from "three/webgpu";
import { float, uniform } from "three/tsl";
import type { CastleLayout, Emplacement, NationName, RouteName, WeaponKind } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, GiantNews, LineNews, PART_STRIDE, PROJECTILE_STRIDE, TERRAIN_GRID, TORN_TEAM, type FrameData, type TerrainPatch } from "@keepfall/sim";
import { isBolt, isLine, CASTLE_SHAPE, HILL_SLOT, SLOTS_PER_CASTLE, WEAPONS, isEngine, STREAM } from "@keepfall/content";
import type { CameraPose, GameRendererApi, InsetPose, InsetRect, Listener, PathHit, Picture, QualityTier, RenderStats } from "./api";
import { Burst, lieOfGround, type FlashLight } from "./bursts";
import { BURSTS } from "./burstKinds";
import { Blows, type Bursts, type Hit } from "./blows";
import { Debris } from "./debris";
import { Sparks } from "./sparks";
import { Strokes } from "./strokes";
import { Touches, type Touch } from "./touches";
import { bigness, struckPiece, type Struck } from "./voices";
import { Haze } from "./haze";
import { SmokeField } from "./smokeField";
import { SmokePots } from "./smokeLogic";
import { MasonEye } from "./masonEye";
import { Collapse } from "./collapse";
import type { StructureInfo } from "../protocol";
import { GroundMarks } from "./groundMarks";
import { ClearView } from "./clearview";
import { Blood, Dice, type Gore } from "./blood";
import { Decals, type DecalState } from "./decals";
import { Effects } from "./effects";
import { EstateView, type EstateState } from "./estate";
import { PowderView } from "./powder";
import { BOX_STRIDE, type PowderInfo } from "../protocol";
import { Flags } from "./flags";
import { Guns, newCrewInfo, type CrewInfo, type GunState } from "./guns";
import { EngineModels, type EnginesState } from "./engines";
import { GunFrames } from "./gunFrames";
import { HillTops } from "./hillTops";
import { GreatGun } from "./greatGun";
import { Springs } from "./springs";
import { Culvert } from "./culvert";
import { rockMaterial } from "./engineModel";
import { WagonModels } from "./wagons";
import { GiantModels } from "./giants";
import { Crews } from "./crews";
import { JOLT_END, joltAt, type Jolt } from "./recoilCam";
import { Inset } from "./inset";
import { eventChance, frameBytes, roughBytes, type KeyframePart, type RenderKeyframe } from "./keyframe";
import { Ladders } from "./ladders";
import { Markers } from "./markers";
import { Chalk, type ChalkMark } from "./chalk";
import { Minions, type MinionsState } from "./minions";
import { MortarAim } from "./mortarAim";
import { NavOverlay } from "./navOverlay";
import { getNoiseTexture } from "./noiseTexture";
import { Post, TIERS } from "./post";
import { Projectiles } from "./projectiles";
import { Trails } from "./trails";
import { Blink } from "./blink";
import { cloudHeaps } from "./cloudHeaps";
import { Scatter } from "./scatter";
import { Shock } from "./shock";
import { Marks } from "./marks";
import { Splashes } from "./splashes";
import { fitShadowCamera, makeSoftShadowFilter } from "./shadows";
import { Sky } from "./sky";
import { SHADOW_LAYER, StoneSet } from "./stones";
import { StoneWear } from "./wear";
import { setWearChips } from "./wearShading";
import { Storm } from "./storm";
import { PAINTED } from "./styles";
import { blendMoods, dayAt, MOODS, moodState, sunVector, type MoodId, type MoodState } from "./moods";
import { setLamps, setWeatherNoise, WEATHER } from "./weather";
import { setTeamArms, setTeamColours, setTeamNations } from "./teams";
import { Pennants } from "./pennants";
import { Ivy } from "./ivy";
import { Hangings } from "./hangings";
import { Rigging } from "./rigging";
import { Rooms } from "./rooms";
import { Yard } from "./yard";
import { Fall } from "./fall";
import { Terrain } from "./terrain";
import { Views } from "./views";
import { CLOUDS, setCloudMood, setCloudNoise, updateClouds } from "./clouds";
import { WindField } from "./windField";
import { STREAKS } from "./windSheen";
import { GrassTufts } from "./grass";
import { Meadow } from "./meadow";
import { Landmarks } from "./landmarks";
import { Wildlife } from "./wildlife";
import { Braziers } from "./braziers";
import { FireView } from "./fire";
import { Works, type WorksState } from "./works";
import { OrganView, type OrganState } from "./organs";
import { giantPart } from "../march/tallWatch";

export type { CameraPose, GameRendererApi, InsetPose, InsetRect, Listener, PathHit, QualityTier, RenderStats } from "./api";
export type { KeyframePart, RenderKeyframe } from "./keyframe";

const STYLE = PAINTED;

const UPWARD = new THREE.Vector3(0, 1, 0);
/** Ticks for which turf struck is news. A replay rolls seconds of battle forward in one go before it shows any of it: what flew up in them is long down. */
const FRESH = 12;

/** Scratch: the way a blow went and the way the face it struck looks, the lie of the ground, two vectors, a stump. */
/** What flies off a giant when he is struck (linear). */
const GIANT_CHIPS = new THREE.Color(0.24, 0.23, 0.2);
const _way = new THREE.Vector3(), _face = new THREE.Vector3(), _lie = new THREE.Vector4(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
const _stump = new Float32Array(6);

export class GameRenderer implements GameRendererApi {
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGPURenderer;
  private backend: "WebGPU" | "WebGL2" = "WebGL2";
  private scene = new THREE.Scene();
  private views: Views;
  private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  private fill = new THREE.DirectionalLight(0xffffff, 0.5);
  private suns = new Map<QualityTier, THREE.DirectionalLight>();
  private sun: THREE.DirectionalLight | null = null;
  /** One pooled light for muzzle flashes and explosions. */
  private flash = new THREE.PointLight(0xffa860, 0, 60, 2);
  private flashLevel = 0;
  /** The flash as uniforms, so smoke and dust near it glow. */
  private flashPos = uniform(new THREE.Vector3(0, -100, 0));
  private flashGlow = uniform(0);
  /** How fast the flash light dies (1/s): fast for muzzles, slower for big bursts. */
  private flashDecay = 14;
  private sky: Sky;
  private terrain: Terrain;
  private scatter: Scatter;
  private effects: Effects;
  private projectiles: Projectiles;
  /** L1.4: the streak behind a ball and the thread behind a shell. L1.7: the blink of a hit. */
  private trails: Trails;
  private blink: Blink;
  /** L1.6: the gunner's glass, eased towards what the page last asked for (0..1). */
  private glass = 0;
  private glassTarget = 0;
  private minions: Minions;
  private guns: Guns;
  /** Phase 5: the trebuchets and catapults. */
  private engines: EngineModels;
  private wagons: WagonModels;
  private giants: GiantModels;
  private hillTops: HillTops;
  private greatGun: GreatGun;
  private springs: Springs;
  private boltsShown = 0;
  private culvert: Culvert;
  /** 5.9: is there a hill to hold in this battle, with the great gun on it, and whose men have it (-1: nobody's)? */
  private hill = { holder: -1, on: false };
  private gunFrames: GunFrames;
  private engineWind = { x: 0, z: 0 };
  private crews: Crews;
  /** 3.6: men at each emplacement's posts (the household's report); null in the Practice range (two at every gun). */
  private crewCounts: Int8Array | null = null;
  private crewInfo: CrewInfo = newCrewInfo();
  /** Where each team's waves stop on Hold. */
  private markers = new Markers();
  /** 3.2: your team's marks, as chalk crosses with their numbers. */
  private chalk = new Chalk();
  /** Ladders carried, raised and fallen (M4). */
  private ladders: Ladders;
  /** Masons' hoists and the stones they put back (M4; built with the layout). */
  private works: Works | null = null;
  /** 3.5: the bell, the crane and the signal mast (built with the layout). */
  private organs: OrganView | null = null;
  private bellRinging: [number, number] = [-1, -1];
  /** The ring on a courtyard being stormed (M4). */
  private storm = new Storm();
  private decals: Decals;
  /** Phase 5: drops, spurts and pools (what they leave is `decals`). */
  private blood: Blood;
  private bursts: Bursts;
  /** What a blow throws up, breaks off and strikes: painted strokes, bits, sparks; and the one that throws them (blows.ts). */
  private strokes: Strokes;
  private debris: Debris;
  private sparks: Sparks;
  private blows: Blows;
  /** Where shots meet the turf, and the blows on it since the last picture. */
  private touches = new Touches();
  private turf: Array<{ tick: number; hit: Hit }> = [];
  /** How big a blow the shot wayOf found gives. */
  private big = 1;
  /** M3: the plots' stakes, scaffolds and trades, set kegs; pieces rising into place (stone id -> when it started). */
  private estate = new EstateView();
  private powderView = new PowderView();
  /** L3: grass tufts near the camera (High and up), crows and sheep, and braziers on the castles. */
  private grass!: GrassTufts;
  /** Grass, flowers and fern over the whole field. */
  private meadow!: Meadow;
  private birds!: Wildlife;
  /** The farm, the mill and the church on the hills. */
  private landmarks!: Landmarks;
  private braziers!: Braziers;
  /** 3.7: whatever burns. */
  private fire!: FireView;
  /** 3.7: the smoke over the field, and the smoke shells that lie smoking. */
  smoke!: SmokeField;
  private pots = new SmokePots();
  private pennants = new Pennants();
  /** The camera is at a gunner's eye. */
  private seated = false;
  private ivy: Ivy | null = null;
  private hangings: Hangings | null = null;
  private rigging: Rigging | null = null;
  private rooms: Rooms | null = null;
  /** What stands about in the yards. */
  private yard!: Yard;
  private raising = new Map<number, number>();
  private raiseBuf = new Float32Array(8);
  private shock: Shock;
  /** 3.4: the mason's eye, the cracks, the dust and the great cloud of a fall; the structures as last reported. */
  private eye = new MasonEye();
  private collapse!: Collapse;
  private structures: readonly StructureInfo[] = [];
  /** Water thrown up where things fall into the stream. */
  private splashes: Splashes;
  /** Team marks over minions in the overview. */
  private marks = new Marks();
  /** Slow motion for everything cosmetic (the camera keeps real time). */
  private timeScale = 1;
  /** Dynamic resolution: the share of the full resolution the scene is drawn at (the page sets it). */
  private renderScale = 1;
  private blastRing: THREE.Group;
  /** After M5: the mortar's bearing and charge ring. */
  private mortarAim = new MortarAim();
  /** The emplacements the guns were built for (where a knocked-out one falls to). */
  private emplacementList: Emplacement[] = [];
  /** Where minions can walk (debug overlay, N). */
  private navOverlay = new NavOverlay();
  /**
   * The first frames also draw, out of sight, the meshes that otherwise only
   * appear in a burst or a hit, so their shaders compile while loading rather
   * than stalling the player's first burst.
   */
  private primeFrames = 3;
  private clear = new ClearView();
  /** Per stone: last reported position and tick, and when it last shed dust (rule 5). */
  private prevPos = new Float32Array(0);
  private prevTick = new Int32Array(0);
  private lastTrickle = new Float32Array(0);
  private normal = [0, 0, 0];
  private marker: THREE.Group;
  private markerOn = false;
  private stones: StoneSet | null = null;
  /** L2: per-stone wear (fresh breaks, new stone, soot, cracks, dust). */
  private wear: StoneWear | null = null;
  private flags: Flags | null = null;
  private layout: CastleLayout | null = null;
  private post: Post | null = null;
  /** The impact cam's second pass, and what the page last asked of it (null pose: closed). */
  private inset: Inset | null = null;
  private insetPose: InsetPose | null = null;
  private insetRect: InsetRect = { x: 0, y: 0, w: 0, h: 0 };
  private insetSwapped = false;
  private readonly savedPose = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 };
  /** Look round L1: the gun you ride fired at `at` (the renderer's clock); the camera's jolt is laid over the picture only (see applyJolt). */
  private jolt: { kind: WeaponKind; at: number } | null = null;
  private joltTmp: Jolt = { back: 0, up: 0, pitch: 0, fov: 0 };
  private readonly joltSaved = { on: false, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 };
  private readonly joltDir = new THREE.Vector3();
  private noise: THREE.Texture;
  private time = uniform(0);
  private wind = uniform(new THREE.Vector2(0, 0));
  /** L3: the game's wind over the land, with the coming gust's front (everything that sways reads it). */
  readonly windField: WindField;
  /** L2.5: dust that stays after a great collapse; L2.3 and L3.4: scorch, dust and trodden paths on the ground. */
  haze!: Haze;
  groundMarks!: GroundMarks;
  /** Called once per haze when it starts (x, y, z at the ground, radius, dust amount 0..1): the page wires it to the stone wear's dustAround. */
  onHazeSettle: ((x: number, y: number, z: number, radius: number, amount: number) => void) | null = null;
  private now = 0;
  private gore: Gore = 2;
  private tier: QualityTier = "high";
  private pixelRatio = 1;
  private gpuMs: number | null = null;
  private timingPending = false;
  private canTime = false;
  private framesSinceResolve = 0;
  private lastDraw = 0;
  private lastTris = 0;
  private initialized = false;
  private postDirty = true;
  /** The player's picture settings. */
  private picture: Picture = { brightness: 1, muted: false };
  /** The light: the mood it is coming from, going to and in now (moods.ts), and how long the change takes. */
  private moodFrom: MoodState = moodState(MOODS.gold);
  private moodTo: MoodState = moodState(MOODS.gold);
  private mood: MoodState = moodState(MOODS.gold);
  private moodId: MoodId = "gold";
  private moodAge = 1;
  private moodSpan = 1;
  private moodDirty = true;
  private readonly sunDirNow = new THREE.Vector3(0, 1, 0);
  /** Rain and snow in the air. */
  private fall!: Fall;
  /** The engraver: how far the picture is a plate now, where it is going, and how fast (a second, 0: at once). */
  private inkNow = 0;
  private inkTo = 0;
  private inkRate = 0;
  private washNow = 0;
  private washTo = 0;
  private ruleNow = 1;
  private ruleTo = 1;
  /** A plate (0) or a map to read (1: the war table). */
  private mapNow = 0;
  private mapTo = 0;
  /** Paper left bare for the page's words (ink.ts). */
  private margin: [number, number] = [0, 0];
  private readonly bufSize = new THREE.Vector2();
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private tmpA = new THREE.Vector3();
  private tmpB = new THREE.Vector3();
  /** S3: the parts a keyframe is made of (registration order), and the last frame applied (a keyframe re-applies it). */
  private keyParts = new Map<string, KeyframePart>();
  private lastFrame: FrameData | null = null;
  /** The tick of the frame being applied (what chance drawn from an event is keyed by). */
  private frameTick = 0;

  onDeviceLost: ((message: string) => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // Everything that does not need the GPU is built here, so every API call
    // is safe before init() resolves.
    this.noise = getNoiseTexture();
    this.windField = new WindField(this.time, this.noise);
    setCloudNoise(this.noise);
    setWeatherNoise(this.noise);
    this.sky = new Sky(this.noise);
    this.scene.add(this.sky.mesh, cloudHeaps(this.sky));
    this.scene.add(this.hemi);
    this.fill.castShadow = false;
    this.scene.add(this.fill, this.fill.target);
    this.flash.castShadow = false;
    this.scene.add(this.flash);
    this.scene.fogNode = this.sky.fogNode();
    this.terrain = new Terrain(this.noise, this.sky, this.time, this.windField);
    this.scene.add(this.terrain.ground, this.terrain.field, this.terrain.mountains, this.terrain.water);
    this.groundMarks = new GroundMarks(this.terrain);
    this.views = new Views(canvas, (x, z) => this.terrain.heightAt(x, z));
    this.scatter = new Scatter(this.noise, this.time, this.sky.sunDir, this.windField);
    this.scene.add(this.scatter.root);
    const glow: FlashLight = {
      at: (p) => {
        const d = (p as typeof this.flashPos).sub(this.flashPos).length();
        return this.flashGlow.div(float(1).add(d.mul(d).div(144)));
      },
    };
    this.effects = new Effects(this.time);
    const groundAt = (x: number, z: number) => this.terrain.heightAt(x, z);
    this.scene.add(this.effects.root);
    this.projectiles = new Projectiles(STYLE, this.time, this.noise);
    this.scene.add(this.projectiles.root);
    this.trails = new Trails();
    this.scene.add(this.trails.root);
    this.blink = new Blink(this.time);
    this.scene.add(this.blink.mesh);
    this.minions = new Minions(this.time);
    this.minions.onSettled = this.settledBody;
    this.scene.add(this.minions.root);
    this.guns = new Guns(this.noise, this.sky);
    this.guns.groundAt = groundAt;
    this.scene.add(this.guns.root);
    this.engines = new EngineModels(this.noise, this.guns.mats);
    this.scene.add(this.engines.root);
    this.springs = new Springs(this.guns.mats, this.noise, groundAt);
    this.scene.add(this.springs.root);
    this.wagons = new WagonModels(this.noise, this.time);
    this.hillTops = new HillTops(this.wagons.material, this.guns.mats, rockMaterial(this.noise), groundAt);
    this.greatGun = new GreatGun(this.guns.mats, groundAt);
    this.culvert = new Culvert(this.wagons.material, groundAt);
    this.scene.add(this.greatGun.root, this.culvert.root);
    this.gunFrames = new GunFrames(this.wagons.material, groundAt);
    this.giants = new GiantModels(this.noise);
    this.scene.add(this.wagons.root, this.hillTops.root, this.gunFrames.root, this.giants.root);
    this.crews = new Crews(this.minions.figures, this.minions.rig);
    this.crews.hauls = (id) => this.springs.haulOf(id);
    this.scene.add(this.crews.root);
    this.decals = new Decals(this.time, this.noise);
    this.scene.add(this.decals.mesh);
    this.strokes = new Strokes(this.time, this.wind, this.sky.sunDir, this.clear, glow);
    this.blood = new Blood(this.time, this.noise, this.decals, this.strokes);
    this.scene.add(this.blood.root);
    this.decals.ground = this.blood.ground = groundAt;
    this.blood.soak = (x, z, r, a) => this.groundMarks.blood(x, z, r, a);
    this.decals.faded = (x, z, size) => this.groundMarks.blood(x, z, 0.8 + size, 0.07 + size * 0.2);
    const mk = (cfg: ConstructorParameters<typeof Burst>[0]) => {
      const b = new Burst(cfg, this.time, this.wind, this.sky.sunDir, this.noise, this.clear, glow);
      b.ground = groundAt;
      this.scene.add(b.mesh);
      return b;
    };
    this.bursts = Object.fromEntries(Object.entries(BURSTS).map(([name, cfg]) => [name, mk(cfg as ConstructorParameters<typeof Burst>[0])])) as Bursts;
    this.debris = new Debris(this.time, this.noise);
    this.sparks = new Sparks(this.time);
    this.scene.add(this.debris.mesh, this.strokes.mesh, this.sparks.mesh);
    this.haze = new Haze(this.noise, this.sky.sunDir, this.clear);
    this.haze.onSettle = (x, y, z, r, a) => {
      this.groundMarks.dust(x, z, r, a * 0.6);
      this.wear?.dustAround(x, y, z, r, a);
      this.onHazeSettle?.(x, y, z, r, a);
    };
    this.scene.add(this.haze.mesh);
    this.yard = new Yard(this.time);
    this.scene.add(this.estate.root, this.powderView.root, this.yard.mesh);
    this.grass = new GrassTufts(this.windField, this.noise, this.sky.sunDir, { drawn: (x, z) => this.terrain.heightAt(x, z), left: (x, z) => this.terrain.grassLeft(x, z) });
    this.meadow = new Meadow(this.windField, this.noise, this.sky.sunDir, this.terrain);
    this.birds = new Wildlife(this.time, this.clear, this.noise);
    this.landmarks = new Landmarks(this.noise, this.time, this.windField);
    this.scene.add(this.landmarks.root);
    this.braziers = new Braziers(this.time);
    this.fire = new FireView(this.time, this.wind, this.noise, {
      smoke: (x, y, z, s) => this.bursts.pyre.spawn(this.now, x, y, z, s, 0, 1, 0),
      steam: (x, y, z, s) => this.bursts.steam.spawn(this.now, x, y, z, s, 0, 0.8, 0),
      ash: (x, y, z, s) => this.bursts.cinder.spawn(this.now, x, y, z, s, 0, 0.1, 0),
    });
    this.scene.add(this.fire.root);
    this.smoke = new SmokeField(this.sky, glow);
    this.scene.add(this.smoke.mesh);
    this.fall = new Fall(this.time);
    this.scene.add(this.grass.root, this.meadow.root, this.birds.root, this.braziers.root, this.fall.root, this.pennants.root);
    this.shock = new Shock(this.noise);
    this.scene.add(this.shock.root);
    this.blows = new Blows({ bursts: this.bursts, strokes: this.strokes, debris: this.debris, sparks: this.sparks, blink: this.blink, shock: this.shock, ground: groundAt, light: (...a) => this.pulseLight(...a) });
    this.collapse = new Collapse((kind, x, y, z, sc, dx, dy, dz) => this.bursts[kind === "bank" ? "cloud" : kind].spawn(this.now, x, y, z, sc, dx, dy, dz));
    this.scene.add(this.collapse.root, this.eye.root);
    this.splashes = new Splashes(this.time, this.wind, this.sky.sunDir, this.noise, this.clear, glow);
    this.splashes.column = (now, x, y, z, size) => this.blows.water(now, x, y, z, size);
    this.scene.add(this.splashes.root, this.marks.mesh);
    this.marker = this.buildMarker();
    this.scene.add(this.marker);
    this.blastRing = this.buildBlastRing();
    this.scene.add(this.blastRing);
    this.scene.add(this.mortarAim.root);
    this.scene.add(this.navOverlay.mesh);
    this.scene.add(this.markers.root);
    this.scene.add(this.chalk.root);
    this.ladders = new Ladders(this.guns.mats.wood);
    this.scene.add(this.ladders.root, this.storm.root);
    this.registerBuiltInParts();
  }

  // --- keyframes (S3) ----------------------------------------------------------

  /** Another module's share of a keyframe (registered once; the order of registration is the order of apply). */
  registerKeyframePart(name: string, part: KeyframePart): void {
    this.keyParts.set(name, part);
  }

  /** A picture of the renderer's world: every part's state, and the last frame applied. */
  capture(): RenderKeyframe {
    const parts = new Map<string, unknown>();
    let bytes = this.lastFrame ? frameBytes(this.lastFrame) : 0;
    for (const [name, part] of this.keyParts) {
      const state = part.capture(this.now);
      parts.set(name, state);
      bytes += part.bytes(state);
    }
    return { tick: this.lastFrame ? this.lastFrame.tick : -1, parts, last: this.lastFrame, bytes };
  }

  /** Put the renderer exactly where a keyframe was taken: every part, then the last frame again (no events, no ground patches). */
  apply(k: RenderKeyframe): void {
    for (const [name, part] of this.keyParts) {
      if (k.parts.has(name)) part.apply(k.parts.get(name), this.now);
    }
    this.lastFrame = null;
    if (k.last) this.applyFrame({ ...k.last, eventCount: 0, terrain: [] });
    this.lastFrame = k.last;
    // The frame lays its own stones (exact, where the page had drawn them between frames) and places the masons' hoists
    // afresh (their ropes are drawn in render): put both back as they were taken, so capture() gives the keyframe again.
    for (const name of ["stones", "works"]) {
      const part = this.keyParts.get(name);
      if (part && k.parts.has(name)) part.apply(k.parts.get(name), this.now);
    }
  }

  /** The renderer's clock in seconds (what sky, water, flags and every effect's age are measured against). */
  get clock(): number {
    return this.now;
  }

  /**
   * Set the clock (S4): a replay sets it before it applies its keyframe, so the same clip draws the same picture each
   * time (sky, water and flags depend on it), and puts it back before it gives the live keyframe back.
   */
  setClock(seconds: number): void {
    this.now = seconds;
    this.time.value = seconds;
  }

  private registerBuiltInParts() {
    const part = <S,>(p: KeyframePart<S>) => p as KeyframePart;
    this.registerKeyframePart(
      "stones",
      part<{ moved: Float32Array; raising: Float64Array }>({
        capture: (now) => {
          const raising = new Float64Array(this.raising.size * 2);
          let i = 0;
          for (const [id, t0] of this.raising) raising.set([id, now - t0], i++ * 2);
          return { moved: this.stones ? this.stones.captureMoved() : new Float32Array(0), raising };
        },
        apply: (st, now) => {
          this.stones?.restoreMoved(st.moved);
          // (The banners hang at once as those stones let them.)
          if (this.stones) this.hangings?.update(this.stones, 1);
          this.rigging?.settle(this.groundHeight);
          // The trickle memory starts again: the same frames from here shed the same dust.
          this.prevTick.fill(-1);
          this.prevPos.fill(0);
          this.lastTrickle.fill(-100);
          this.raising.clear();
          for (let i = 0; i < st.raising.length; i += 2) this.raising.set(st.raising[i], now - st.raising[i + 1]);
        },
        bytes: (st) => st.moved.byteLength + st.raising.byteLength + 32,
      }),
    );
    this.registerKeyframePart(
      "terrain",
      part<{ idx: Int32Array; h: Float32Array }>({
        capture: () => this.terrain.captureHeights(),
        apply: (st) => {
          this.terrain.restoreHeights(st.idx, st.h);
          this.regrow();
        },
        bytes: (st) => st.idx.byteLength + st.h.byteLength + 32,
      }),
    );
    this.registerKeyframePart(
      "minions",
      part<MinionsState>({
        capture: () => this.minions.captureState(),
        apply: (st) => this.minions.restoreState(st),
        bytes: (st) => roughBytes(st),
      }),
    );
    this.registerKeyframePart(
      "guns",
      part<GunState[]>({
        capture: () => this.guns.captureState(),
        apply: (st) => this.guns.restoreState(st),
        bytes: (st) => roughBytes(st),
      }),
    );
    this.registerKeyframePart(
      "engines",
      part<EnginesState>({
        capture: () => this.engines.captureState(),
        apply: (st) => this.engines.restoreState(st),
        bytes: (st) => roughBytes(st),
      }),
    );
    this.registerKeyframePart("yard", part<Float32Array>({ capture: () => this.yard.state.capture(), apply: (st) => this.yard.state.apply(st), bytes: (st) => st.byteLength }));
    this.registerKeyframePart(
      "estate",
      part<EstateState>({
        capture: (now) => this.estate.captureState(now),
        apply: (st, now) => this.estate.restoreState(st, now),
        bytes: (st) => st.views.byteLength + st.kegs.byteLength + 32,
      }),
    );
    this.registerKeyframePart(
      "organs",
      part<OrganState | null>({
        capture: () => (this.organs ? this.organs.captureState() : null),
        apply: (st) => {
          if (st && this.organs) this.organs.restoreState(st);
        },
        bytes: (st) => (st ? roughBytes(st) : 0),
      }),
    );
    this.registerKeyframePart(
      "works",
      part<WorksState | null>({
        capture: (now) => (this.works ? this.works.captureState(now) : null),
        apply: (st, now) => {
          if (st && this.works) this.works.restoreState(st, now);
        },
        bytes: (st) => (st ? roughBytes(st) : 0),
      }),
    );
    this.registerKeyframePart(
      "decals",
      part<DecalState>({
        capture: (now) => this.decals.captureState(now),
        apply: (st, now) => {
          this.blood.clear();
          this.decals.restoreState(st, now, this.gore > 0);
        },
        bytes: (st) => roughBytes(st),
      }),
    );
    this.registerKeyframePart(
      "storm",
      part<Float64Array>({
        capture: () => this.storm.captureState(),
        apply: (st) => this.storm.restoreState(st),
        bytes: (st) => st.byteLength + 16,
      }),
    );
    // L2 and L3: what the stone, the ground and the air remember (wear.ts, groundMarks.ts, haze.ts own their state), and which braziers still burn.
    this.registerKeyframePart(
      "wear",
      part<Float32Array | null>({
        capture: () => (this.wear ? this.wear.capture() : null),
        apply: (st) => {
          if (st && this.wear) this.wear.apply(st);
          else this.wear?.clear();
        },
        bytes: (st) => (st ? st.byteLength + 16 : 0),
      }),
    );
    this.registerKeyframePart(
      "groundMarks",
      part<Float32Array>({
        capture: () => this.groundMarks.capture(),
        apply: (st) => this.groundMarks.apply(st),
        bytes: (st) => st.byteLength + 16,
      }),
    );
    this.registerKeyframePart(
      "haze",
      part<{ hazes: Float32Array; recent: number[] }>({
        capture: (now) => this.haze.capture(now),
        apply: (st, now) => this.haze.apply(st, now),
        bytes: (st) => st.hazes.byteLength + st.recent.length * 8 + 32,
      }),
    );
    this.registerKeyframePart(
      "braziers",
      part<Float32Array>({
        capture: () => this.braziers.capture(),
        apply: (st) => this.braziers.apply(st),
        bytes: (st) => st.byteLength + 16,
      }),
    );
    // 3.7: what burns is in every frame and how it is charred in the wear; only what still glows has to be found again.
    this.registerKeyframePart("fire", part<null>({ capture: () => null, apply: () => this.fire.resume(), bytes: () => 0 }));
    this.registerKeyframePart(
      "smoke",
      part<{ cells: Uint8Array | null; pots: number[] }>({
        capture: (now) => ({ cells: this.smoke.cells.capture(), pots: this.pots.capture(now) }),
        apply: (st, now) => {
          this.smoke.cells.apply(st.cells);
          this.pots.apply(st.pots, now);
        },
        bytes: (st) => (st.cells?.byteLength ?? 0) + st.pots.length * 8 + 16,
      }),
    );
    this.registerKeyframePart(
      "birds",
      part<ReturnType<Wildlife["capture"]>>({
        capture: (now) => this.birds.capture(now),
        apply: (st, now) => this.birds.apply(st, now),
        bytes: (st) => roughBytes(st),
      }),
    );
    // The wind's fronts and drift and the clouds' place build up frame by frame: kept, so a clip draws the same sky and grass each play.
    this.registerKeyframePart(
      "wind",
      part<{ state: Record<string, number | boolean>; clouds: [number, number, number, number] }>({
        capture: () => {
          const c = CLOUDS.offset.value, d = this.sky.cloudDrift.value;
          return { state: this.windField.state.capture(), clouds: [c.x, c.y, d.x, d.y] };
        },
        apply: (st) => {
          this.windField.state.apply(st.state);
          this.windField.sync();
          CLOUDS.offset.value.set(st.clouds[0], st.clouds[1]);
          this.sky.cloudDrift.value.set(st.clouds[2], st.clouds[3]);
        },
        bytes: (st) => roughBytes(st),
      }),
    );
    // L1.4: the live trails behind shots (their points and ages), so a replay draws the same streaks and threads each play.
    this.registerKeyframePart(
      "trails",
      part<Float64Array>({
        capture: (now) => this.trails.set.capture(now),
        apply: (st, now) => {
          this.trails.set.apply(st, now);
          this.trails.draw(now, this.wind.value.x, this.wind.value.y);
        },
        bytes: (st) => st.byteLength + 16,
      }),
    );
    // What is in the air only: nothing is captured. Cleared, with every ring back at its first slot, so the frames that follow lay the same particles in the same slots.
    this.registerKeyframePart(
      "transient",
      part<null>({
        capture: () => null,
        apply: () => {
          for (const b of Object.values(this.bursts)) b.reset();
          for (const p of [this.strokes, this.debris, this.sparks]) p.reset();
          this.touches.clear();
          this.turf.length = 0;
          this.shock.reset();
          this.blink.reset();
          this.splashes.reset();
          this.marks.clear();
          this.flashLevel = 0;
          this.flash.intensity = 0;
          this.flashGlow.value = 0;
        },
        bytes: () => 0,
      }),
    );
  }

  /** How far a courtyard's storm has gone (0..1, castle 0 the enemy's) and whether its attackers outnumber its defenders now. */
  setStorm(castle: number, progress: number, holding: boolean): void {
    this.storm.set(castle, progress, holding);
  }

  cheer(team: number): void {
    this.minions.cheer(team);
  }

  /** Show the first n emplacements' guns (a match has the enemy's too). */
  showEmplacements(n: number): void {
    this.guns.showN = n;
    this.guns.setShown(n);
  }

  /** M3: what each emplacement holds now (guns bought for empty slots appear). */
  /** M5: the castle this page plays (team 1 at z = -150, team 0 at the origin): where the overview starts and debris is thrown towards. */
  private side: 0 | 1 = 1;
  setSide(team: 0 | 1) {
    this.side = team;
    this.views.setSide(team);
    this.moodDirty = true;
  }

  // --- the light --------------------------------------------------------------

  /** Fight in another light: at once, or turning over some seconds. */
  setMood(id: MoodId, seconds = 0): void {
    if (!(id in MOODS)) return;
    this.moodId = id;
    this.blendTo(moodState(MOODS[id]), seconds);
    if (seconds <= 0) this.sky.cloudDrift.value.set(...MOODS[id].sky);
  }

  /** The light a skirmish has reached after so many minutes (moods.ts, DAY). */
  setDay(minutes: number): void {
    const d = dayAt(minutes);
    if (d.t === 0) {
      if (this.moodId !== d.a) this.setMood(d.a, 6);
      return;
    }
    this.moodId = d.t < 0.5 ? d.a : d.b;
    blendMoods(moodState(MOODS[d.a]), moodState(MOODS[d.b]), d.t, this.mood);
    this.moodAge = this.moodSpan = 1;
    this.moodDirty = true;
  }

  get moodNow(): MoodId {
    return this.moodId;
  }

  private blendTo(to: MoodState, seconds: number) {
    blendMoods(this.mood, this.mood, 0, this.moodFrom);
    this.moodTo = to;
    this.moodSpan = Math.max(0, seconds);
    this.moodAge = 0;
    if (this.moodSpan === 0) blendMoods(to, to, 0, this.mood);
    this.moodDirty = true;
  }

  /** Each castle's masonry and each team's cloth, for this battle (hex; undefined: as painted), and whose men they are. */
  setColours(o: { stone?: [number | undefined, number | undefined]; cloth?: [number | undefined, number | undefined]; arms?: [number | undefined, number | undefined]; folk?: [NationName | null, NationName | null] } = {}): void {
    for (const c of [0, 1] as const) WEATHER.stone[c].value.setHex(o.stone?.[c] ?? 0xffffff);
    setTeamColours(o.cloth?.[0], o.cloth?.[1]);
    setTeamArms(o.arms?.[0], o.arms?.[1]);
    setTeamNations(o.folk?.[0], o.folk?.[1]);
  }

  /**
   * The engraver: turn the picture towards a plate (1) or back to the painting (0) over some seconds (0: at once), with
   * so much of its colour washed over the paper, the paint flooding in from (or draining to) a point on the screen, and
   * paper left bare for the page's words.
   */
  setInk(amount: number, seconds = 0, opts: { wash?: number; rule?: number; map?: number; from?: [number, number]; margin?: [number, number] } = {}): void {
    this.inkTo = Math.max(0, Math.min(1, amount));
    if (opts.wash !== undefined) this.washTo = opts.wash;
    if (opts.rule !== undefined) this.ruleTo = opts.rule;
    if (opts.map !== undefined) this.mapTo = opts.map;
    // (Out of the painting it is a map, or a plate, from the first stroke.)
    if (this.inkNow < 0.02) this.mapNow = this.mapTo;
    if (this.mapTo > 0) this.post?.ink.chart.fill();
    if (opts.from) this.post?.ink.u.from.value.set(opts.from[0], opts.from[1]);
    if (opts.margin) this.margin = opts.margin;
    if (seconds <= 0) {
      this.inkNow = this.inkTo;
      this.washNow = this.washTo;
      this.ruleNow = this.ruleTo;
      this.mapNow = this.mapTo;
      this.inkRate = 0;
    } else this.inkRate = 1 / seconds;
  }

  get ink(): number {
    return this.inkNow;
  }

  /** How the picture is drawn, or is turning to be drawn: what setInk was last told, so it can be put back. */
  get inkSet(): { amount: number; wash: number; rule: number; map: number; margin: [number, number] } {
    return { amount: this.inkTo, wash: this.washTo, rule: this.ruleTo, map: this.mapTo, margin: this.margin };
  }

  setCovered(top: number, bottom: number): void {
    this.views.setCovered(top, bottom);
  }

  setRoads(roads: Iterable<RouteName>, way: 1 | -1): void {
    this.post?.ink.chart.setRoads(roads, way);
  }

  /** Turn the light and the ink on by a frame. */
  private stepLook(real: number) {
    if (this.moodAge < this.moodSpan) {
      this.moodAge = Math.min(this.moodSpan, this.moodAge + real);
      const k = this.moodAge / this.moodSpan;
      blendMoods(this.moodFrom, this.moodTo, k * k * (3 - 2 * k), this.mood);
      this.moodDirty = true;
    }
    if (this.moodDirty) this.applyMood();
    if (this.inkRate > 0) {
      const d = this.inkTo - this.inkNow, step = this.inkRate * real;
      this.inkNow = Math.abs(d) <= step ? this.inkTo : this.inkNow + Math.sign(d) * step;
      this.washNow += (this.washTo - this.washNow) * (1 - Math.exp(-real * 3));
      this.ruleNow += (this.ruleTo - this.ruleNow) * (1 - Math.exp(-real * 3));
      this.mapNow += (this.mapTo - this.mapNow) * (1 - Math.exp(-real * 6));
      if (this.inkNow === this.inkTo && Math.abs(this.washNow - this.washTo) < 0.004 && Math.abs(this.ruleNow - this.ruleTo) < 0.004 && Math.abs(this.mapNow - this.mapTo) < 0.004) {
        this.washNow = this.washTo;
        this.ruleNow = this.ruleTo;
        this.mapNow = this.mapTo;
        this.inkRate = 0;
      }
    }
    const ink = this.post?.ink;
    if (ink) {
      ink.u.amount.value = this.inkNow;
      ink.u.margin.value.set(this.margin[0], this.margin[1]);
      ink.u.wash.value = this.washNow;
      ink.u.rule.value = this.ruleNow;
      ink.chart.u.on.value = this.mapNow;
    }
  }

  /** The mood into the lights, the sky, the haze, the weather and the grade: uniforms and lights only, nothing is rebuilt. */
  private applyMood() {
    const sun = this.sun;
    if (!this.initialized || !sun) return;
    this.moodDirty = false;
    const { c, n } = this.mood;
    const dir = sunVector(n, this.side === 0, this.sunDirNow);
    this.renderer.toneMappingExposure = n.exposure * this.picture.brightness;
    this.hemi.color.copy(c.hemiSky);
    this.hemi.groundColor.copy(c.hemiGround);
    this.hemi.intensity = n.hemiI;
    // Fill from the opposite side of the sun, a little from above.
    this.fill.color.copy(c.fill);
    this.fill.intensity = n.fillI;
    this.fill.position.set(-dir.x * 100, 60, -dir.z * 100);
    this.fill.target.position.set(0, 0, 0);
    this.fill.target.updateMatrixWorld();
    sun.color.copy(c.sun);
    sun.intensity = n.sunI;
    fitShadowCamera(sun, dir);
    (sun.shadow as unknown as { intensity: number }).intensity = n.shadow;
    this.sky.setMood(this.mood, this.side === 0);
    this.post?.setMood(n, this.picture);
    this.inset?.setMood(n, this.picture);
    setCloudMood(n, dir, this.side === 0);
    WEATHER.snow.value = n.snow;
    WEATHER.wet.value = n.wet;
    WEATHER.night.value = n.night;
    WEATHER.grass.value.copy(c.grass);
    WEATHER.leaf.value.copy(c.leaf);
    WEATHER.low.value.copy(c.horizon).lerp(c.away, 0.4);
    WEATHER.high.value.copy(c.mid);
    (WEATHER.sun.value as THREE.Color).copy(c.sun).multiplyScalar(n.sunI / Math.PI);
    // Smoke is as bright as the sky and the sun make it: about 1 on a clear afternoon, a blue fifth of that by moonlight.
    const air = WEATHER.air.value as THREE.Color;
    air.copy(c.hemiSky).multiplyScalar(n.hemiI * 0.72);
    // (Where the hills' own shade fills the valley, little of the sun reaches it.)
    const lit = n.sunI * 0.082 * (1 - 0.65 * Math.min(1, Math.max(0, (n.shade + 8) / 15)));
    air.r += c.sun.r * lit;
    air.g += c.sun.g * lit;
    air.b += c.sun.b * lit;
    air.multiplyScalar(1.2 - 0.5 * n.night);
    this.fall.set(n.rain, n.flakes, c.hemiSky);
  }

  setArms(emplacements: Emplacement[]): void {
    this.guns.arm(emplacements);
    this.engines.build(this.guns.slots());
    this.springs.build(this.guns.slots());
  }

  /** Phase 5: the engines at the page's clock (ENGINE_STRIDE each), and the weight going into the box of the one the player rides (-1: none). */
  setEngines(data: Float32Array, count: number, riding = -1, filling = -1): void {
    this.engines.set(data, count);
    this.engines.load(riding, filling);
  }

  /** 5.4: the giants, at the page's clock (sim giants.ts has the stride). */
  setGiants(rows: Float32Array, count: number): void {
    this.giants.set(rows, count, this.now);
  }

  /** 5.5: the harpoons' ropes that are out, at the page's clock (sim lines.ts has the stride). */
  setLines(rows: Float32Array, count: number): void {
    this.springs.setLines(rows, count);
  }

  /** 5.5: the machines of rope and spring are laid as their guns are, and wound as far as their reload has got. */
  private laySprings(dt: number) {
    if (!this.springs.any) return;
    for (let k = 0; k < this.guns.count(); k++) {
      const id = this.guns.idAt(k), kind = this.guns.kindOf(id);
      if (!kind || !(isBolt(kind) || isLine(kind))) continue;
      const pose = this.guns.poseOf(id);
      if (pose) this.springs.aim(id, { ...pose, stage: this.guns.stage(id), age: this.guns.shotAge(id) });
    }
    this.springs.update(dt, this.now, this.views.camera);
    const C = this.springs.crashes;
    for (let k = 0; k + 3 < C.length; k += 4) for (const [dx, dz] of [[1.2, 0.8], [1.6, -1.2], [0.2, 1.4]]) this.spawnImpact(C[k] + dx, C[k + 1] + 0.3, C[k + 2] + dz, C[k + 3]);
    C.length = 0;
  }

  /** Where a part of a giant is now (null: no such giant). */
  giantPart(id: number, part: number): [number, number, number] | null {
    return this.giants.partAt(id, part);
  }

  /** 5.2: the wagons on the pay roads, the pieces of broken ones and oxen on the run, at the page's clock (sim wagons.ts has the strides). */
  setWagons(wagons: Float32Array, count: number, bits: Float32Array, bitCount: number, oxen: Float32Array, oxCount: number): void {
    this.wagons.set(wagons, count, bits, bitCount, oxen, oxCount, this.now);
  }

  /** 5.9: whose men have the hill (-1: nobody's), and the great gun on it; null: it is only a hill here. */
  setHill(holder: number | null): void {
    this.hill.holder = holder ?? -1;
    this.hill.on = holder !== null;
    this.hillTops.show(this.hill.on);
    this.greatGun.show(this.hill.on);
    if (holder !== null) this.hillTops.set(holder);
  }

  /** 5.9: the great gun is laid as the gun of whoever has the hill is; nobody's, it stays as it was left. */
  private layGreatGun(dt: number) {
    const { holder, on } = this.hill;
    if (!on) return;
    if (holder >= 0) {
      const pose = this.guns.poseOf(holder === 1 ? HILL_SLOT : SLOTS_PER_CASTLE + HILL_SLOT);
      if (pose) this.greatGun.aim(pose.yaw, pose.pitch, pose.back, pose.ridden, pose.out);
    }
    this.greatGun.update(dt);
  }

  /** M3: a world point on screen (CSS pixels from the canvas's top left), or null behind the camera. */
  project(x: number, y: number, z: number): { x: number; y: number } | null {
    const cam = this.views.camera;
    this.tmpA.set(x, y, z).project(cam);
    if (this.tmpA.z > 1 || this.tmpA.z < -1) return null;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    return { x: ((this.tmpA.x + 1) / 2) * w, y: ((1 - this.tmpA.y) / 2) * h };
  }

  /** M3: where an upright sapper or musketeer stood in the last frame (for a musket's report), or null. */
  minionAt(id: number): [number, number, number, number] | null {
    return this.minions.positionOf(id);
  }

  /** 3.3: each castle's store and every gun's box (match order), for the kegs under the magazines and the hoists at the guns' feet. */
  setPowder(powder: [PowderInfo, PowderInfo] | null, boxes: Float32Array | null): void {
    this.powderView.set(powder, boxes);
    // L1: the powder box at each gun shows its ready box (box now of box size; no powder in the match: a full box).
    const list = this.emplacementList;
    for (let k = 0; k < list.length; k++) {
      const o = k * BOX_STRIDE;
      if (!boxes) this.guns.setReadyBox(list[k].id, 1, 0);
      else if (o + 2 < boxes.length && boxes[o + 2] > 0) this.guns.setReadyBox(list[k].id, boxes[o], boxes[o + 1]);
    }
  }

  /** 3.2: draw your team's marks (none: clear them). */
  setChalk(marks: ChalkMark[]): void {
    this.chalk.set(marks, (x, z) => this.terrain.heightAt(x, z));
  }

  /** Show the midfield markers (a match). */
  setMarkers(on: boolean): void {
    this.markers.root.visible = on;
  }

  setNavOverlay(on: boolean): void {
    this.navOverlay.mesh.visible = on;
  }

  updateNav(kind: Uint8Array, floor: Float32Array): void {
    this.navOverlay.update(kind, floor);
  }

  async init(opts: { forceWebGL?: boolean } = {}): Promise<{ backend: "WebGPU" | "WebGL2" }> {
    const renderer = new THREE.WebGPURenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      forceWebGL: opts.forceWebGL === true,
      trackTimestamp: true,
      powerPreference: "high-performance",
    } as ConstructorParameters<typeof THREE.WebGPURenderer>[0]);
    await renderer.init();
    // Tell the page when the graphics device is lost (driver reset, GPU switch) so it can offer WebGL2.
    renderer.onDeviceLost = (info: { message?: string }) => {
      this.onDeviceLost?.(info?.message || "unknown reason");
    };
    this.renderer = renderer;
    const backendAny = renderer.backend as unknown as { isWebGPUBackend?: boolean };
    this.backend = backendAny.isWebGPUBackend ? "WebGPU" : "WebGL2";
    this.canTime = renderer.hasFeature("timestamp-query");
    renderer.info.autoReset = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setClearColor(0x000000, 1);
    this.post = new Post(renderer, this.noise);
    this.inset = new Inset(renderer, this.scene);
    this.initialized = true;
    this.applyQuality();
    this.applyLook();
    this.resize();
    return { backend: this.backend };
  }

  setLayout(layout: CastleLayout, emplacements: Emplacement[]): void {
    if (this.stones) {
      this.scene.remove(this.stones.root);
      this.stones.dispose();
      this.ivy?.dispose();
      this.hangings?.dispose();
      this.rigging?.dispose();
      this.rooms?.dispose();
    }
    if (this.flags) {
      this.scene.remove(this.flags.mesh);
      this.flags.dispose();
    }
    this.layout = layout;
    this.wear?.dispose();
    this.stones = new StoneSet(layout, this.noise);
    this.stones.rubble.groundAt = this.groundHeight;
    this.ivy = new Ivy(layout, this.windField, this.time);
    this.stones.ride(this.ivy.riders);
    this.stones.root.add(this.ivy.mesh);
    this.hangings = new Hangings(layout, this.windField, this.time, this.noise);
    for (const r of this.hangings.riders) this.stones.ride(r);
    this.stones.root.add(this.hangings.root);
    this.rigging = new Rigging(layout, this.windField, this.time, this.noise);
    for (const r of this.rigging.riders) this.stones.ride(r);
    this.stones.root.add(this.rigging.root);
    this.rooms = new Rooms(layout);
    this.stones.ride(this.rooms.riders);
    this.stones.root.add(this.rooms.mesh);
    this.fineShadows();
    this.wear = new StoneWear(layout, this.stones);
    this.fire.build(layout, this.stones, this.wear);
    const n = layout.stones.length;
    this.prevPos = new Float32Array(n * 3);
    this.prevTick = new Int32Array(n).fill(-1);
    this.lastTrickle = new Float32Array(n).fill(-100);
    this.flags = new Flags(layout, this.time, this.noise);
    this.scene.add(this.stones.root, this.flags.mesh);
    this.stones.setStyle(STYLE);
    this.flags.setStyle(STYLE);
    this.braziers.build(layout);
    this.pennants.build(layout, this.braziers.stones);
    this.flags.setWindField(this.windField);
    this.guns.build(layout, emplacements);
    this.guns.setShown(this.guns.showN);
    this.engines.build(this.guns.slots());
    this.springs.build(this.guns.slots());
    this.emplacementList = emplacements;
    this.powderView.setEmplacements(emplacements);
    if (this.works) {
      this.scene.remove(this.works.root);
      this.works.dispose();
    }
    this.works = new Works(layout);
    this.scene.add(this.works.root);
    if (this.organs) {
      this.scene.remove(this.organs.root);
      this.organs.dispose();
    }
    this.organs = new OrganView(layout, this.stones);
    this.organs.setBellRinging(0, this.bellRinging[0]);
    this.organs.setBellRinging(1, this.bellRinging[1]);
    this.scene.add(this.organs.root);
  }

  /** 3.5: a castle's bell as the page's organ watch reports it: seconds since it began ringing, or -1 while it hangs still. */
  setBellRinging(castle: number, seconds: number): void {
    if (castle === 0 || castle === 1) this.bellRinging[castle] = seconds;
    this.organs?.setBellRinging(castle, seconds);
  }

  setQuality(tier: QualityTier): void {
    if (!(tier in TIERS)) return;
    this.tier = tier;
    if (this.initialized) {
      this.applyQuality();
      this.applyLook();
      this.resize();
    }
  }

  /** The player's brightness and colour settings, over whatever mood it is. */
  setPicture(p: Picture): void {
    this.picture = { ...p };
    this.moodDirty = true;
  }

  setGore(level: Gore): void {
    this.gore = level;
    this.minions.setGore(level);
    this.blood.setGore(level);
    this.decals.shown.value = level ? 1 : 0;
  }

  // --- per frame data ---------------------------------------------------------

  applyFrame(frame: FrameData): void {
    this.lastFrame = frame;
    this.frameTick = frame.tick;
    if (this.stones && frame.stoneCount > 0) {
      this.stones.updateBodies(frame.stones, frame.stoneCount);
      this.braziers.bodies(frame.stones, frame.stoneCount);
      this.yard.state.stones(frame.stones, frame.stoneCount, this.stones.layout.stones);
      this.trickleDust(frame.stones, frame.stoneCount, frame.tick);
    }
    this.minions.update(frame);
    this.marks.update(frame.minions, frame.minionCount);
    this.splashes.bodies(this.now, frame.parts, frame.partCount, (x, z) => this.terrain.heightAt(x, z));
    this.ladders.update(frame.ladders, frame.ladderCount);
    this.works?.update(frame.works, frame.worksCount);
    this.organs?.setWorks(frame.works, frame.worksCount);
    this.organs?.setWind(frame.windX || 0, frame.windZ || 0);
    // M3: the plots and the kegs at the walls.
    if (frame.plots && frame.plotCount) this.estate.setPlots(frame.plots, frame.plotCount);
    if (frame.kegs) this.estate.setKegs(frame.kegs, frame.kegCount);
    if (frame.terrain && frame.terrain.length > 0) {
      this.terrain.applyPatches(frame.terrain);
      this.regrow(frame.terrain);
    }
    this.wear?.setKegs(frame.kegs, frame.kegCount);
    this.wind.value.set(frame.windX || 0, frame.windZ || 0);
    this.flags?.setWind(frame.windX || 0, frame.windZ || 0);
    this.windField.setFrame(frame.windX, frame.windZ, frame.gustX, frame.gustZ, frame.gustIn, frame.tick);
    const ev = frame.events;
    for (let i = 0; i < frame.eventCount; i++) {
      const o = i * EVENT_STRIDE;
      const kind = ev[o];
      const x = ev[o + 1], y = ev[o + 2], z = ev[o + 3], v = ev[o + 4];
      this.wear?.event(kind, x, y, z, v);
      if (kind === EventKind.Explosion) this.yard.state.blast(x, y, z, v);
      // (A burst tells of itself as a blow too: it has its own picture.)
      if (kind === EventKind.Impact && this.burstsAt(frame, x, y, z)) continue;
      if (kind === EventKind.Impact) this.spawnImpact(x, y, z, v);
      else if (kind === EventKind.Explosion) this.spawnExplosion(x, y, z, v);
      else if (kind === EventKind.Muzzle) this.spawnMuzzle(x | 0);
      else if (kind === EventKind.Pin) this.guns.fire(x | 0);
      // Phase 5: a great stone rolled off to somebody's heap ([engine, how many, x, z]): the turf it lay in.
      else if (kind === EventKind.Heap && (z || v)) this.spawnImpact(z, this.groundAt(z, v) + 0.3, v, 0.4);
      else if (kind === EventKind.Blood) this.spawnBlood(frame, x, y, z, v);
      else if (kind === EventKind.Torn) this.spawnTorn(x | 0, y & (TORN_TEAM - 1), z, v);
      else if (kind === EventKind.Laid) this.works?.laid(x | 0, this.now, y, z, v);
      else if (kind === EventKind.Cleared) this.works?.cleared(y, z, v);
      // M3: building pieces rising, rubble carried off a plot, musket shots, kegs set, buildings finished.
      else if (kind === EventKind.Raised) this.spawnRaised(x | 0, y, z, v);
      else if (kind === EventKind.Musket) this.spawnMusket(x | 0, y, z, v);
      else if (kind === EventKind.Keg) this.minions.kegSet(x | 0);
      else if (kind === EventKind.Built) this.spawnBuilt(x | 0, y | 0);
      // M5: a keep floor board cracked but held ([stone id, x, y, z]): splinters and a little dust where it lies.
      else if (kind === EventKind.Cracked) this.spawnImpact(y, z, v, 0.45);
      // 3.7: a fire shell bursting, a mason's bucket, a ball skipping on.
      else if (kind === EventKind.Flare) this.spawnFlare(x, y, z, v);
      else if (kind === EventKind.Bucket) this.spawnBucket(x | 0, y, z, v);
      else if (kind === EventKind.Skip) this.spawnSkip(x, y, z, v);
      else if (kind === EventKind.Smoke) this.spawnSmoke(x, y, z);
      else if (kind === EventKind.Giant) this.spawnGiant(frame, x | 0, y | 0, z, v);
      else if (kind === EventKind.Line) {
        this.springs.news(x | 0, (y | 0) & 7);
        // (From the moment the rope is home the next dart is laid.)
        if (((y | 0) & 7) === LineNews.Home) this.guns.again(x | 0);
      }
      // 3.4: a structure toppling or crushing, and its stones let go: the great cloud (the page handles the sounds and notes).
      else if (kind === EventKind.Topple || kind === EventKind.Crush || kind === EventKind.Released) this.collapse.event(kind, x, y, z, v, this.structures, this.now);
      // EventKind.Landed: the page handles the landing marker.
    }
    if (frame.boltCount || this.boltsShown) this.springs.setBolts(frame.bolts, (this.boltsShown = frame.boltCount));
    this.touches.frame(frame.projectiles, frame.projectileCount, this.groundHeight, this.touched);
    // 3.7: what burns.
    this.fire.frame(frame, this.now);
    if (frame.smoke) this.smoke.cells.state(frame.smoke);
    // L2/L3: scorch, dust and trodden paths on the ground, and the haze of a great collapse.
    this.groundMarks.frame(frame, this.groundHeight);
    this.haze.frame(frame, this.layout, this.now, this.groundHeight);
  }

  /** 3.4: the structures as the sim last reported them (the cracks and the dust follow them). */
  setStructures(list: readonly StructureInfo[]): void {
    this.structures = list;
    this.collapse?.setStructures(list);
  }

  /** 3.4: draw the mason's eye on these structures (indices into the last report); [] hides it. */
  setEye(targets: readonly number[]): void {
    this.eye.set(this.structures, targets);
  }

  /** 3.7: a fire shell bursts: more flame than blast, and burning drops all round. */
  private spawnFlare(x: number, y: number, z: number, reach: number) {
    this.blows.flare(this.now, x, y, z, reach, eventChance(this.frameTick, x, y, z));
    this.fire.throwSparks(this.now, x, y + 0.5, z, 0.6, 40, 5);
    this.birds.noise(x, y, z, this.now);
  }

  /** 3.7: a smoke shell breaks open: a dull thump, a ring of it, and there it lies. */
  private spawnSmoke(x: number, y: number, z: number) {
    const g = Math.min(y, this.terrain.heightAt(x, z) + 0.4);
    this.bursts.flash.spawn(this.now, x, y + 0.2, z, 0.35, 0, 0.4, 0);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.4;
      this.bursts.pot.spawn(this.now, x + Math.cos(a) * 0.5, g + 0.3, z + Math.sin(a) * 0.5, 1.15, Math.cos(a), 0.3, Math.sin(a));
    }
    this.bursts.pot.spawn(this.now, x, g + 0.5, z, 1.3, 0, 1, 0);
    this.pots.burst(x, g, z, this.now);
    this.pulseLight(x, y + 0.8, z, 0.1, 0xffd9b0, 10);
    this.birds.noise(x, y, z, this.now);
  }

  /** 3.7: a mason threw his water at a burning piece at (x, y, z): an arc of it from his bucket, and steam where it lands. */
  private spawnBucket(mason: number, x: number, y: number, z: number) {
    const p = this.minions.positionOf(mason);
    if (p) {
      const mx = p[0], my = p[1] + 1.35, mz = p[2];
      const dx = x - mx, dy = y - my, dz = z - mz, d = Math.hypot(dx, dz);
      // (Water for a keep's floors goes up inside it: only the steam shows.)
      if (d < 9 && dy < 7) {
        const t = 0.42 + d * 0.045 + Math.max(0, dy) * 0.05;
        const vx = dx / t, vy = dy / t + 4.9 * t, vz = dz / t, v = Math.hypot(vx, vy, vz) || 1;
        this.bursts.water.spawn(this.now, mx + (dx / (d || 1)) * 0.5, my, mz + (dz / (d || 1)) * 0.5, v, vx / v, vy / v, vz / v);
      }
    }
    this.bursts.steam.spawn(this.now, x, y, z, 0.55, 0, 0.8, 0);
  }

  /** 3.7: a ball struck the ground (or the stream: a speed below 0) and skipped on. */
  private spawnSkip(x: number, y: number, z: number, speed: number) {
    const s = Math.min(1.2, Math.abs(speed) / 80);
    if (speed < 0) this.splashes.spawn(this.now, x, z, 0.5 + s * 0.8, false);
    else {
      // A low spurt of dry earth the way it went, and the ball is gone before it has risen.
      this.wayOf(this.lastFrame!, x, y, z);
      this.turf.push({ tick: this.frameTick, hit: { x, y, z, of: "earth", strength: 0.3 + s * 0.3, way: _way.clone(), face: UPWARD } });
      this.groundMarks.dig(x, z, 0.9, 0.55);
    }
  }

  /** M3: a building's piece rose into its place (it eases up the last half metre and settles in a puff); id -1: rubble carried off. */
  private spawnRaised(id: number, x: number, y: number, z: number) {
    if (id < 0) {
      this.bursts.dust.spawn(this.now, x, y, z, 0.9, 0, 0.6, 0);
      return;
    }
    this.raising.set(id, this.now);
    const s = this.layout?.stones[id];
    if (s) this.bursts.dust.spawn(this.now, x, y - s.hy, z, 0.5 + Math.min(1, s.hx * 0.3), 0, 0.4, 0);
  }

  /** M3: a musketeer fired at (x, y, z): a flash and a puff of white smoke at his muzzle, a little dust where a miss lands. */
  private spawnMusket(shooter: number, x: number, y: number, z: number) {
    const p = this.minions.positionOf(shooter);
    if (!p || this.minions.quiet(shooter)) return;
    const dx = x - p[0], dz = z - p[2];
    const d = Math.hypot(dx, dz) || 1;
    const ux = dx / d, uz = dz / d;
    const mx = p[0] + ux * 1.05 - uz * 0.1, my = p[1] + 1.45, mz = p[2] + uz * 1.05 + ux * 0.1;
    this.blows.musket(this.now, mx, my, mz, ux, uz, eventChance(this.frameTick, mx, my, mz));
    this.pulseLight(mx, my, mz, 0.09, 0xffb070, 18);
  }

  /** 5.4: what a giant does to the ground and what is done to him: footprints and dust, chips where he is struck, a cloud where he goes down. */
  private spawnGiant(frame: FrameData, id: number, what: number, c: number, d: number) {
    const news = what & 31, now = this.now;
    if (news === GiantNews.Struck) {
      const at = giantPart(frame, id, what >> 5);
      if (!at) return;
      _way.set(0, 0, at.team === 0 ? 1 : -1);
      _face.set(0, 0.2, at.team === 0 ? -1 : 1).normalize();
      this.blows.strike(now, { x: at.x, y: at.y, z: at.z, of: "stone", strength: Math.min(1, 0.35 + c / 40), way: _way, face: _face, tint: GIANT_CHIPS, big: 1.3 }, eventChance(this.frameTick, at.x, at.y, at.z));
      return;
    }
    const y = this.groundAt(c, d), wet = Splashes.overWater(c, d, this.terrain.heightAt(c, d)), chance = eventChance(this.frameTick, c, y, d);
    if (news === GiantNews.Step) {
      if (wet) {
        this.splashes.spawn(now, c, d, 1.3, false);
        return;
      }
      this.groundMarks.dig(c, d, 0.85, 0.32);
      const dice = new Dice(chance);
      for (let i = 0; i < 5; i++) {
        const a = dice.next() * 6.283, r = 0.5 + dice.next() * 0.5;
        this.bursts.dust.spawn(now, c + Math.cos(a) * r, y + 0.1, d + Math.sin(a) * r, 0.55 + dice.next() * 0.5, Math.cos(a) * 0.9, 0.35, Math.sin(a) * 0.9);
      }
    } else if (news === GiantNews.Knee || news === GiantNews.Falls || news === GiantNews.Lies) {
      const n = news === GiantNews.Lies ? 26 : 12, wide = news === GiantNews.Lies ? 4.2 : 1.8, dice = new Dice(chance);
      for (let i = 0; i < n; i++) {
        const a = dice.next() * 6.283, r = wide * Math.sqrt(dice.next());
        this.bursts.dust.spawn(now, c + Math.cos(a) * r, y + 0.2 + dice.next() * 0.8, d + Math.sin(a) * r, 1.2 + dice.next() * 1.5, Math.cos(a) * 1.5, 0.5 + dice.next() * 0.7, Math.sin(a) * 1.5);
      }
      if (!wet) this.groundMarks.dig(c, d, wide, 0.4);
    }
  }

  /** M3: a building finished: a settling puff of dust round its foot. */
  private spawnBuilt(castle: number, plot: number) {
    if (!this.layout) return;
    const r = this.layout.plots.find((p) => p.castle === castle && p.plot === plot);
    if (!r) return;
    const s = this.layout.stones[r.first];
    this.bursts.skirt.spawn(this.now, s.x, 0.3, s.z, 0.35, 0, 0.04, 0);
  }

  setProjectiles(proj: Float32Array, count: number, chains: Float32Array, chainCount: number): void {
    this.projectiles.update(proj, count, chains, chainCount);
    this.engines.flying(proj, count);
    this.springs.flying(proj, count);
    this.trails.update(proj, count, this.now, this.wind.value.x, this.wind.value.y);
    this.fire.shots(proj, count, this.now);
    this.pots.shots(proj, count, this.now, (x, y, z) => this.bursts.pot.spawn(this.now, x, y, z, 0.24, 0, 0.3, 0));
    this.splashes.begin();
    this.splashes.projectiles(this.now, proj, count, (x, z) => this.terrain.heightAt(x, z));
  }

  setStones(data: Float32Array, count: number): void {
    this.stones?.updateBodies(data, count);
    const L = this.layout;
    if (L) this.splashes.stones(this.now, data, count, (id) => L.stones[id]?.hy ?? 0.3, (x, z) => this.terrain.heightAt(x, z));
  }

  /** The page's sound for a splash (something fell into the stream): where, and how big (0..1.5). */
  set onSplash(fn: ((x: number, y: number, z: number, size: number) => void) | null) {
    this.splashes.onSplash = fn;
  }

  applyTerrain(patches: TerrainPatch[]): void {
    this.terrain.applyPatches(patches);
    this.regrow(patches);
  }

  /** The ground changed (in these patches, or everywhere): what grows on it stands on it as it is now, or is gone. */
  private regrow(patches?: TerrainPatch[]) {
    this.grass.invalidate();
    if (!patches) {
      this.meadow.disturb();
      return;
    }
    const T = TERRAIN_GRID;
    for (const p of patches) this.meadow.disturb(T.x0 + (p.i0 - 1) * T.cell, T.z0 + (p.j0 - 1) * T.cell, T.x0 + (p.i0 + p.ni) * T.cell, T.z0 + (p.j0 + p.nj) * T.cell);
  }

  resetWorld(): void {
    this.estate.clear();
    this.yard.state.clear();
    this.powderView.clear();
    this.braziers.reset();
    this.fire.reset();
    this.smoke.clear();
    this.pots.clear();
    this.birds.reset();
    this.raising.clear();
    this.stones?.resetStones();
    this.wear?.clear();
    this.prevTick.fill(-1);
    this.lastTrickle.fill(-100);
    this.terrain.resetHeights();
    this.groundMarks.clear();
    this.regrow();
    this.haze.clear();
    this.decals.clear();
    this.blood.clear();
    this.engines.sweep();
    this.guns.scour();
    // A new battle: the great gun points between the two castles.
    this.greatGun.set(Math.PI / 2, WEAPONS.bombard.restPitch);
    this.minions.clear();
    this.splashes.clear();
    this.marks.clear();
    this.ladders.clear();
    this.works?.clear();
    this.organs?.clear();
    this.storm.clear();
    for (const b of Object.values(this.bursts)) b.clear();
    for (const p of [this.strokes, this.debris, this.sparks]) p.reset();
    this.touches.clear();
    this.turf.length = 0;
    this.shock.clear();
    this.collapse.clear();
    this.eye.clear();
    this.blink.clear();
    this.trails.clear();
  }

  /** The march: masonry that is already down when the battle begins (ids, after resetWorld): not drawn, and whatever stood on it (a brazier, a pennant) gone with it. */
  setRuins(ids: readonly number[]): void {
    const layout = this.layout;
    if (!this.stones || !layout || !ids.length) return;
    const a = new Float32Array(ids.length * 8);
    ids.forEach((id, i) => {
      const s = layout.stones[id];
      a.set([id, s.x, -1000, s.z, s.q[0], s.q[1], s.q[2], s.q[3]], i * 8);
    });
    this.stones.updateBodies(a, ids.length);
    this.braziers.bodies(a, ids.length);
  }

  /** 3.7: which castles have their timber galleries up for this battle (after resetWorld: they start out of sight). */
  setGalleries(up: readonly [boolean, boolean]): void {
    const layout = this.layout;
    if (!this.stones || !layout) return;
    for (const g of layout.galleries) {
      if (!up[g.castle]) continue;
      const a = new Float32Array(g.count * 8);
      for (let i = 0; i < g.count; i++) {
        const s = layout.stones[g.first + i];
        a.set([s.id, s.x, s.y, s.z, s.q[0], s.q[1], s.q[2], s.q[3]], i * 8);
      }
      this.stones.updateBodies(a, g.count);
    }
  }

  /** 3.7: how much burns now: pieces at full blaze (for its voice). */
  get fireView(): FireView {
    return this.fire;
  }

  /** Readability rule 5: slow-moving masonry (settling, about to go) sheds a thin dust trickle. */
  private trickleDust(data: Float32Array, count: number, tick: number) {
    const layout = this.layout;
    if (!layout) return;
    const n = layout.stones.length;
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 8;
      const id = data[o] | 0;
      if (id < 0 || id >= n) continue;
      const x = data[o + 1], y = data[o + 2], z = data[o + 3];
      const pt = this.prevTick[id];
      const k = id * 3;
      if (pt >= 0 && tick > pt && y > 0.8) {
        const dt = (tick - pt) / 60;
        const dx = x - this.prevPos[k], dy = y - this.prevPos[k + 1], dz = z - this.prevPos[k + 2];
        const speed = Math.sqrt(dx * dx + dy * dy + dz * dz) / dt;
        if (speed > 0.03 && speed < 1.2 && this.now - this.lastTrickle[id] > 0.8 && spawned < 4) {
          this.lastTrickle[id] = this.now;
          spawned++;
          const s = layout.stones[id];
          this.bursts.trickle.spawn(this.now, x, y - s.hy * 0.9, z, 1, 0, -1, 0);
        }
      }
      this.prevPos[k] = x;
      this.prevPos[k + 1] = y;
      this.prevPos[k + 2] = z;
      this.prevTick[id] = tick;
    }
  }

  /** Does a burst of this frame stand at this very point? */
  private burstsAt(f: FrameData, x: number, y: number, z: number): boolean {
    for (let i = 0; i < f.eventCount; i++) {
      const o = i * EVENT_STRIDE, k = f.events[o];
      if ((k === EventKind.Explosion || k === EventKind.Flare) && f.events[o + 1] === x && f.events[o + 2] === y && f.events[o + 3] === z) return true;
    }
    return false;
  }

  private spawnImpact(x: number, y: number, z: number, strength: number) {
    // Into the stream: water, not dust and chips.
    if (y < STREAM.level + 0.9 && Splashes.overWater(x, z, this.terrain.heightAt(x, z))) {
      this.splashes.spawn(this.now, x, z, Math.min(1.4, 0.3 + strength * 1.1), false);
      return;
    }
    if (this.lastFrame) this.wayOf(this.lastFrame, x, y, z);
    // (Nothing flew there: something fell on it.)
    if (_way.lengthSq() < 0.1) _way.set(0, -1, 0);
    const of = this.struck(x, y, z);
    this.blows.strike(this.now, { x, y, z, of, strength, way: _way, face: _face, tint: this.tintOf(of), big: this.big }, eventChance(this.frameTick, x, y, z));
    if (of === "earth") this.groundMarks.dig(x, z, (0.8 + strength * 0.5) * this.big, 0.4 + strength * 0.5);
    else if (of === "stone" || of === "brick") this.scarStone(x, y, z, strength, of === "brick");
  }

  /** The marks a blow leaves on the masonry (its face in _face): a pellet its own pit, a round shot a few round the hole it knocks. */
  private scarStone(x: number, y: number, z: number, strength: number, brick: boolean) {
    const stones = this.stones;
    if (!stones || Math.abs(_face.y) > 0.6) return;
    const heavy = strength > 0.35, dice = new Dice(eventChance(this.frameTick, x, y, z) * 0.77 + 0.11), near = stones.near(x, y, z, 2.6 * this.big);
    const ux = _face.z, uz = -_face.x, [fx, fy, fz] = [_face.x, _face.y, _face.z];
    for (let i = 0; i < (heavy ? 6 : 1); i++) {
      const a = dice.next() * 6.283, r = heavy ? (0.9 + dice.next() * 1.4) * this.big : 0, side = Math.cos(a) * r, up = Math.sin(a) * r;
      const px = x + ux * side + fx * 0.7, py = y + up, pz = z + uz * side + fz * 0.7, t = stones.raycastAmong(near, px, py, pz, -fx, -fy, -fz, 1.6);
      if (t < 0.03) continue;
      const id = stones.lastHitId, hx = px - fx * t, hz = pz - fz * t;
      stones.faceNormal(id, hx, py, hz, -fx, -fy, -fz, this.normal);
      const [nx, ny, nz] = this.normal;
      let size = heavy ? 0.24 + dice.next() * 0.36 : 0.12 + strength * 0.7;
      for (let k = 0; k < 3 && !this.lies(near, hx, py, hz, nx, ny, nz, size * 0.75); k++) size *= 0.66;
      this.decals.scar(this.now, hx, py, hz, size, brick, dice.next(), nx, ny, nz, id, stones);
    }
  }

  /** A shot meets the turf: what it throws up goes by its weight and its speed, and it leaves a furrow. */
  private readonly touched = (t: Touch) => {
    if (t.y < STREAM.level + 0.1) return;
    // (A blow the simulation has told of has been drawn.)
    const f = this.lastFrame!;
    for (let i = 0; i < f.eventCount; i++) {
      const o = i * EVENT_STRIDE, k = f.events[o];
      if ((k === EventKind.Impact || k === EventKind.Skip || k === EventKind.Explosion || k === EventKind.Flare) && Math.hypot(f.events[o + 1] - t.x, f.events[o + 3] - t.z) < 3.5) return;
    }
    const v = Math.hypot(t.vx, t.vy, t.vz), strength = Math.min(1, (v / 95) * Math.min(1.6, t.r / 0.2));
    if (strength < 0.03) return;
    this.turf.push({ tick: this.frameTick, hit: { x: t.x, y: t.y + 0.05, z: t.z, of: "earth", strength, way: new THREE.Vector3(t.vx, t.vy, t.vz).multiplyScalar(1 / v), face: UPWARD, big: bigness(t.r) } });
    if (t.r > 0.1) this.groundMarks.dig(t.x, t.z, 0.7 + t.r * 1.6, 0.45 + strength * 0.4);
  };

  /** Once a rendered frame: the turf struck since the last one flies up. */
  private throwTurf() {
    for (const { tick, hit } of this.turf) if (this.frameTick - tick <= FRESH) this.blows.strike(this.now, hit, eventChance(tick, hit.x, hit.y, hit.z));
    this.turf.length = 0;
  }

  /** Each castle's stone has its lord's tint. */
  private tintOf(of: Struck): THREE.Color | undefined {
    return of === "stone" ? WEATHER.stone[0].value : of === "brick" ? WEATHER.stone[1].value : undefined;
  }

  /** What stands (or lies) at a point that something came to along _way, and which way its face looks (into _face). */
  private struck(x: number, y: number, z: number): Struck {
    const L = this.layout;
    _face.set(0, 1, 0);
    lieOfGround(this.groundHeight, x, z, _lie);
    if (!L || !this.stones) return y - _lie.x < 0.9 ? "earth" : "stone";
    // The piece it met, by a short ray along the way it came (what it knocked loose may be gone already: then what stood there).
    const near = this.stones.near(x, y, z, 1.4), t = this.stones.raycastAmong(near, x - _way.x * 1.5, y - _way.y * 1.5, z - _way.z * 1.5, _way.x, _way.y, _way.z, 3);
    if (t >= 0) {
      const id = this.stones.lastHitId;
      this.stones.faceNormal(id, x - _way.x * (1.5 - t), y - _way.y * (1.5 - t), z - _way.z * (1.5 - t), _way.x, _way.y, _way.z, this.normal);
      _face.fromArray(this.normal);
      return struckPiece(L.stones[id]);
    }
    let best = 0.7, of: Struck | null = null;
    for (const s of L.stones) {
      if (s.plot !== undefined || s.part === "buttress" || s.part === "gallery") continue;
      const wide = s.shape === "wedge" ? 0.55 : 0, d = Math.max(Math.abs(x - s.x) - (wide || s.hx), Math.abs(y - s.y) - s.hy, Math.abs(z - s.z) - (wide || s.hz));
      if (d < best) {
        best = d;
        of = struckPiece(s);
      }
    }
    if (of) {
      _face.set(-_way.x, 0, -_way.z);
      if (_face.lengthSq() < 0.05) _face.set(0, 1, 0);
      _face.normalize();
      return of;
    }
    return y - _lie.x < 1.6 ? "earth" : "stone";
  }

  /** A powder burst (blows.ts): what it tears up is what it stands on or against. */
  private spawnExplosion(x: number, y: number, z: number, radius: number) {
    const r = Math.max(0.5, radius || 3);
    this.birds.noise(x, y, z, this.now);
    _way.set(0, -1, 0);
    const of = this.struck(x, y, z), g = _lie.x;
    // A shell bursting in the stream throws up a column of water.
    const wet = y < STREAM.level + 2.5 && Splashes.overWater(x, z, this.terrain.heightAt(x, z));
    if (wet) this.splashes.spawn(this.now, x, z, 2.6, false);
    this.blows.burst(this.now, x, y, z, r, y - g < 4 ? g : null, wet, of, this.tintOf(of), eventChance(this.frameTick, x, y, z));
  }

  /** The blast of a shot (look round L1), by weapon: [light's level, its decay, ring's puffs and their size, how far the light stands back and up] (its fire and smoke: blows.ts, GUNS). */
  private static readonly BLAST: Record<WeaponKind, { light: number; decay: number; ring: number; ringScale: number; back: number; up: number }> = {
    longGun: { light: 0.24, decay: 14, ring: 6, ringScale: 1, back: 1.7, up: 1.7 },
    chainShot: { light: 0.24, decay: 14, ring: 6, ringScale: 1.15, back: 1.7, up: 1.7 },
    mortar: { light: 0.22, decay: 14, ring: 4, ringScale: 0.8, back: 0.4, up: 1.5 },
    swivel: { light: 0.12, decay: 18, ring: 2, ringScale: 0.35, back: 0.5, up: 0.7 },
    // (An engine has no blast: spawnMuzzle never asks.)
    trebuchet: { light: 0, decay: 14, ring: 0, ringScale: 0, back: 0, up: 0 },
    catapult: { light: 0, decay: 14, ring: 0, ringScale: 0, back: 0, up: 0 },
    giant: { light: 0, decay: 14, ring: 0, ringScale: 0, back: 0, up: 0 },
    // (Nor has anything of rope and spring.)
    springald: { light: 0, decay: 14, ring: 0, ringScale: 0, back: 0, up: 0 },
    harpoon: { light: 0, decay: 14, ring: 0, ringScale: 0, back: 0, up: 0 },
    // 5.9: a barrel of powder at once.
    bombard: { light: 0.4, decay: 8, ring: 12, ringScale: 1.9, back: 2.6, up: 2.4 },
  };

  /** 3.6: the household's report of the crews (CREW_STRIDE numbers per emplacement, men first); null: two men at every gun. */
  setCrews(counts: Int8Array | null) {
    this.crewCounts = counts;
    this.estate.household = counts !== null;
  }

  private spawnMuzzle(em: number) {
    // (An engine's reload began when its pin was pulled; what leaves it makes no flash.)
    const kind0 = this.guns.kindOf(em);
    if (kind0 && isEngine(kind0)) {
      this.jolt = { kind: kind0, at: this.now };
      return;
    }
    // Look round L1: the gun rolls back; if it is the one you ride, the camera jolts with it (replays pose every gun as not ridden).
    const fired = this.guns.fire(em);
    if (fired && fired.active) this.jolt = { kind: fired.kind, at: this.now };
    const p = this.tmpA, d = this.tmpB;
    if (!this.guns.muzzle(em, p, d)) return;
    const kind: WeaponKind = fired ? fired.kind : "longGun";
    // 5.5: a spring let go: no fire and no smoke, but the whole frame jumps, and the dust out of its ropes and off its timbers with it.
    if (isBolt(kind) || isLine(kind)) {
      this.birds.noise(p.x, p.y, p.z, this.now);
      const big = isLine(kind), n = big ? 7 : 3, f = this.guns.floor(em) ?? p.y - 1.7;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + em, r = big ? 1.7 : 0.7;
        this.bursts.ring.spawn(this.now, p.x - d.x * (big ? 2.2 : 1) + Math.cos(a) * r, big ? f + 0.05 : p.y - 0.75, p.z - d.z * (big ? 2.2 : 1) + Math.sin(a) * r, big ? 0.85 : 0.4, Math.cos(a), 0.25, Math.sin(a));
      }
      return;
    }
    // 5.9: the great gun is drawn by itself, turned and laid as it is seen: its fire comes out of that.
    if (kind === "bombard" && this.hill.on) this.greatGun.muzzle(p);
    const blast = GameRenderer.BLAST[kind];
    this.birds.noise(p.x, p.y, p.z, this.now);
    this.wear?.muzzle(p.x, p.y, p.z, d.x, d.y, d.z);
    this.blows.gun(this.now, kind, p, d, eventChance(this.frameTick, em, 1, 2));
    // The flash lights the wall and the crew: the light stands back from the muzzle and over the carriage. The gun you
    // ride is right under the sight's camera, where a light over the carriage bleaches the barrel white: its light stays a
    // metre ahead of the muzzle (as before L1) and lasts a little longer.
    const ridden = !!fired && fired.active;
    if (ridden) this.pulseLight(p.x + d.x, p.y + d.y, p.z + d.z, blast.light, 0xffb070, blast.decay * 0.78);
    else this.pulseLight(p.x - d.x * blast.back, p.y - d.y * blast.back + blast.up, p.z - d.z * blast.back, blast.light, 0xffb070, blast.decay);
    // The ring: dust jumps from the floor round the carriage.
    const info = this.crewInfo;
    if (this.guns.crewInfo(em, info)) {
      const n = blast.ring;
      const a0 = (em * 2.399 + this.frameTick * 0.37) % (Math.PI * 2);
      for (let k = 0; k < n; k++) {
        const a = a0 + (k * Math.PI * 2) / n;
        const ca = Math.cos(a), sa = Math.sin(a);
        const r = kind === "swivel" ? 0.5 : 0.95;
        this.bursts.ring.spawn(this.now, info.x + ca * r, info.floorY + 0.05, info.z + sa * r, blast.ringScale, ca, 0.28, sa);
      }
    }
  }

  /** Everything of a blow that is drawn only while there is some of it: shown once out of sight, so its shaders are made while loading. */
  private get blowParts() {
    return [...Object.values(this.bursts), this.strokes, this.debris, this.sparks, this.blink, this.splashes];
  }

  private readonly stumpOf = (id: number, joint: number, side: 0 | 1, out: Float32Array) => this.minions.stumpAt(id, joint, side, out);

  /** The way the shot went that passes nearest (x, y, z) this frame, into _way (zero: none within 3 m), and how big its blow is. */
  private wayOf(frame: FrameData, x: number, y: number, z: number) {
    let best = 9;
    _way.set(0, 0, 0);
    this.big = 1;
    for (let i = 0; i < frame.projectileCount; i++) {
      const o = i * PROJECTILE_STRIDE, P = frame.projectiles;
      // (It has gone on since: measured to the line it came along.)
      _v1.set(P[o + 6], P[o + 7], P[o + 8]);
      const v = _v1.length();
      if (v < 5) continue;
      _v1.multiplyScalar(1 / v);
      _v2.set(x - P[o + 2], y - P[o + 3], z - P[o + 4]);
      const along = Math.max(-v / 12, Math.min(1, _v2.dot(_v1)));
      const d = _v2.addScaledVector(_v1, -along).lengthSq();
      if (d < best) {
        best = d;
        _way.copy(_v1);
        this.big = bigness(P[o + 5]);
      }
    }
  }

  /** A man is struck: `strength` 0 to 1. */
  private spawnBlood(frame: FrameData, x: number, y: number, z: number, strength: number) {
    const s = Math.max(0.1, Math.min(1, strength || 0.5));
    if (!this.gore) {
      // No blood: a puff of dust.
      this.bursts.dust.spawn(this.now, x, y, z, 0.6 + s * 0.6, 0, 0.5, 0);
      return;
    }
    // Chance from the event's own tick and place, so a replay bleeds as the match did.
    const r = eventChance(this.frameTick, x, y, z);
    this.wayOf(frame, x, y, z);
    this.blood.spray(this.now, x, y, z, s, _way.x, _way.y, _way.z, r);
    this.minions.spatter(x + _way.x, z + _way.z, 2.2, 0.16 + 0.26 * s);
    // Masonry within reach takes a splash: the nearest stone face round the blow.
    if (this.stones) this.splashStone(x, y, z, s, r);
  }

  /** Phase 5: a blow broke joints of a man's body (bits): both ends of each bleed, and the blow carries it off. */
  private spawnTorn(id: number, joints: number, vx: number, vz: number) {
    this.minions.tear(id, joints);
    if (this.gore !== 2) return;
    const v = Math.hypot(vx, vz) || 1, o = _stump;
    for (let j = 0; j < 10; j++) {
      if (!(joints & (1 << j)) || !this.minions.stumpAt(id, j, 0, o)) continue;
      const r = eventChance(this.frameTick, id, j, 7);
      this.blood.spray(this.now, o[0], o[1], o[2], j < 2 ? 0.9 : 0.5, vx / v, 0.2, vz / v, r, true);
      // The great vessels are in the neck and the waist.
      this.blood.bleed(this.now, id, j, j < 2 ? 4.5 : 3 + r, r);
    }
  }
  /** A body has come to rest: a pool under it, the bigger the more of it is broken. */
  private readonly settledBody = (id: number, body: Float32Array, torn: number) => {
    const o = PART_STRIDE + 2; // the chest
    if (body[o] !== body[o]) return;
    const r = eventChance(id, 3, 5, 9);
    let n = 0;
    for (let j = 0; j < 10; j++) if (torn & (1 << j)) n++;
    this.blood.pool(this.now, body[o] + (r - 0.5) * 0.3, body[o + 2] + (((r * 7) % 1) - 0.5) * 0.3, 0.3 + r * 0.2 + Math.min(4, n) * 0.09, r);
  };

  /**
   * Blood on masonry: rays out from the blow, most of them on along the way it went, and a splash on the first stone each of
   * them meets, as wide as fits on the stones there. True if any was laid.
   */
  private splashStone(x: number, y: number, z: number, s: number, r: number): boolean {
    const stones = this.stones!;
    const reach = 1.5 + s * 3;
    // Few stones are ever near a man in the open: one pass finds them, and the rays are short work.
    const near = stones.near(x, y, z, reach);
    if (!near.length) return false;
    const dice = new Dice(r * 0.83 + 0.07), led = _way.lengthSq() > 0.1;
    const rays = this.gore === 2 ? 4 + Math.round(s * 8) : 3;
    let laid = false;
    for (let i = 0; i < rays; i++) {
      // Along the blow in a cone; one in four any way round him.
      const wide = !led || i % 4 === 3;
      const a = dice.next() * Math.PI * 2;
      _v1.set(wide ? Math.cos(a) : _way.x + dice.bell() * 0.5, wide ? dice.bell() * 0.5 : _way.y * 0.6 + dice.bell() * 0.35, wide ? Math.sin(a) : _way.z + dice.bell() * 0.5).normalize();
      const t = stones.raycastAmong(near, x, y, z, _v1.x, _v1.y, _v1.z, wide ? 1.6 : reach);
      if (t < 0.03) continue; // (nothing there, or he is under it)
      const bid = stones.lastHitId, hx = x + _v1.x * t, hy = y + _v1.y * t, hz = z + _v1.z * t;
      stones.faceNormal(bid, hx, hy, hz, _v1.x, _v1.y, _v1.z, this.normal);
      const [nx, ny, nz] = this.normal;
      // The nearer the wall and the harder the blow, the bigger; never wider than the stones it lies on.
      let size = (0.2 + dice.next() * dice.next() * 0.75 * s) * (1.15 - 0.6 * (t / reach));
      for (let k = 0; k < 3 && !this.lies(near, hx, hy, hz, nx, ny, nz, size * 0.75); k++) size *= 0.62;
      this.decals.wall(this.now, hx, hy, hz, size, s, dice.next(), nx, ny, nz, bid, stones);
      laid = true;
    }
    return laid;
  }

  /** Whether there is stone under all four corners of a square laid on a face at (x, y, z). */
  private lies(near: number[], x: number, y: number, z: number, nx: number, ny: number, nz: number, half: number): boolean {
    // Two directions in the face.
    if (Math.abs(ny) > 0.7) _v2.set(1, 0, 0);
    else _v2.set(nz, 0, -nx).normalize();
    const ux = _v2.x, uy = _v2.y, uz = _v2.z, wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux;
    for (let k = 0; k < 4; k++) {
      const a = k & 1 ? half : -half, b = k & 2 ? half : -half;
      if (this.stones!.raycastAmong(near, x + ux * a + wx * b + nx * 0.12, y + uy * a + wy * b + ny * 0.12, z + uz * a + wz * b + nz * 0.12, -nx, -ny, -nz, 0.3) < 0) return false;
    }
    return true;
  }

  private pulseLight(x: number, y: number, z: number, level: number, hex: number, decay: number) {
    if (level < this.flashLevel * 0.5) return; // a small flash does not steal the light from a big one
    this.flash.position.set(x, y, z);
    this.flash.color.setHex(hex);
    this.flashLevel = Math.max(this.flashLevel, level);
    this.flashDecay = decay;
  }

  // --- weapons, camera, aim help --------------------------------------------

  setWeaponPose(emplacement: number, yaw: number, pitch: number, active: boolean): void {
    this.guns.setPose(emplacement, yaw, pitch, active);
    const em = active ? this.emplacementList.find((x) => x.id === emplacement) : undefined;
    if (em) this.windField.setAnchor(em.x, em.z);
  }

  setReloads(left: ArrayLike<number>): void {
    this.guns.setReloads(left);
  }

  setReadyBox(emplacement: number, charges: number, capacity: number): void {
    this.guns.setReadyBox(emplacement, charges, capacity);
  }

  setCamera(pose: CameraPose): void {
    this.views.setPose(pose);
    // The glass belongs to the sight: any view the page does not ask it for has none (the page calls setGlass after this).
    this.glassTarget = 0;
    this.clear.crosshair.value = pose.mode === "sight" ? 1 : 0;
    this.seated = pose.mode === "sight" || (pose.mode === "free" && pose.seat === true);
    this.marks.mesh.visible = pose.mode === "overview";
  }

  setGlass(target: number): void {
    this.glassTarget = Math.max(0, Math.min(1, target || 0));
  }

  setAimArc(points: Float32Array | null): void {
    this.effects.setAimArc(points, this.views.camera.position, this.views.camera.fov);
    this.clear.setArc(points);
  }

  setGhostTrail(points: Float32Array | null): void {
    this.effects.setGhostTrail(points);
  }

  setLandingMarker(p: { x: number; y: number; z: number; nx?: number; ny?: number; nz?: number } | null, blastRadius = 0): void {
    this.markerOn = !!p;
    this.marker.visible = !!p;
    this.blastRing.visible = !!p && blastRadius > 0;
    if (!p) return;
    const nx = p.nx ?? 0, ny = p.ny ?? 1, nz = p.nz ?? 0;
    const onGround = p.nx === undefined || p.y <= this.terrain.heightAt(p.x, p.z) + 0.05;
    const y = onGround ? Math.max(p.y, this.terrain.heightAt(p.x, p.z)) : p.y;
    // Lie on the surface it hits (a wall face, a roof slope), lifted a little off it.
    this.marker.position.set(p.x + nx * 0.06, y + ny * 0.06, p.z + nz * 0.06);
    this.tmpA.set(nx, ny, nz).normalize();
    this.marker.quaternion.setFromUnitVectors(this.tmpB.set(0, 1, 0), this.tmpA);
    if (blastRadius > 0) {
      this.blastRing.position.set(p.x, y + 0.1, p.z);
      this.blastRing.scale.setScalar(blastRadius);
    }
  }

  setMortarAim(bearing: { x: number; z: number; dx: number; dz: number; near: number; far: number } | null, ring: { x: number; y: number; z: number } | null, radius: number, soft: boolean, wind: { x: number; y: number; z: number } | null = null): void {
    this.mortarAim.setBearing(bearing, this.groundHeight);
    this.mortarAim.setRing(ring, radius, soft);
    this.mortarAim.setWind(ring ? wind : null, ring);
  }

  /** Phase 5: where the weight in a trebuchet's box throws: a line across the field and over whatever stands there (null hides it). */
  setReach(r: { x: number; z: number; dx: number; dz: number; far: number } | null): void {
    this.mortarAim.setReach(r, this.topAt);
  }
  private topPath = new Float32Array(6);
  /** How high whatever stands at a point is now (the ground, where nothing does). */
  private readonly topAt = (x: number, z: number): number => {
    const g = this.terrain.heightAt(x, z), cz = this.layout ? this.layout.castleZ : [0, -150], h = CASTLE_SHAPE.half + 5;
    if (Math.abs(x) > h || (Math.abs(z - cz[0]) > h && Math.abs(z - cz[1]) > h)) return g;
    this.topPath.set([x, 34, z, x + 0.01, g - 0.2, z]);
    const hit = this.castPath(this.topPath);
    return hit ? Math.max(g, hit.y) : g;
  };

  groundAt(x: number, z: number): number {
    return this.terrain.heightAt(x, z);
  }
  /** The ground's height, as one function (the mortar's marks ask for it every frame). */
  private readonly groundHeight = (x: number, z: number): number => this.terrain.heightAt(x, z);

  /** What a slot's gun or engine stands on (m): a wall walk, a tower's top, the ground. */
  gunFloor(emplacement: number): number {
    return this.guns.floor(emplacement) ?? 0;
  }

  setGunOut(emplacement: number, out: boolean, fell = false, to: { x: number; z: number } | null = null): void {
    const e = this.emplacementList.find((x) => x.id === emplacement), was = this.guns.isOut(emplacement);
    this.guns.setOut(emplacement, out, fell, e ? this.terrain.heightAt(e.x, e.z) : 0, to);
    // Phase 5: an engine is struck: its timber flies.
    if (e && out && !was && isEngine(e.weapon)) {
      const y = this.gunFloor(emplacement), top = e.weapon === "trebuchet" ? 6.5 : 1.8;
      for (const [dx, h, s] of [[0, 1, 1], [1.2, 0.6, 0.8], [-1.1, 0.35, 0.7]]) this.blows.strike(this.now, { x: e.x + dx, y: y + top * h, z: e.z, of: "timber", strength: s, way: _way.set(0, 0, e.z < -75 ? -1 : 1), face: _face.set(0, 0.5, e.z < -75 ? 1 : -1).normalize() }, eventChance(this.frameTick, dx, h, s));
    } else if (e && out && !was) this.blows.strike(this.now, { x: e.x, y: e.y + 0.3, z: e.z, of: "iron", strength: 1, way: _way.set(0, 0, e.z < -75 ? -1 : 1), face: _face.set(0, 0.6, e.z < -75 ? 1 : -1).normalize() }, eventChance(this.frameTick, e.x, 5, e.z));
  }

  setGunFrame(emplacement: number, up: number, struck = false): void {
    const e = this.emplacementList.find((x) => x.id === emplacement);
    if (!e) return;
    const y = this.gunFloor(emplacement), high = this.gunFrames.set(emplacement, e, y, up);
    if (!high || !struck) return;
    for (const [dx, h, s] of [[0, 0.1, 1], [1.3, 0.35, 0.9], [-1.2, 0.6, 0.8], [0.8, 0.85, 0.6]]) this.blows.strike(this.now, { x: e.x + dx, y: y - high * h, z: e.z, of: "timber", strength: s, way: _way.set(0, 0, e.z < -75 ? -1 : 1), face: _face.set(0, 0.5, e.z < -75 ? 1 : -1).normalize() }, eventChance(this.frameTick, dx, h, e.x));
  }

  castPath(points: Float32Array): PathHit | null {
    const n = Math.floor(points.length / 3);
    const stones = this.stones;
    const cz = this.layout ? this.layout.castleZ : [0, -150];
    for (let i = 1; i < n; i++) {
      const ax = points[i * 3 - 3], ay = points[i * 3 - 2], az = points[i * 3 - 1];
      const bx = points[i * 3], by = points[i * 3 + 1], bz = points[i * 3 + 2];
      const dx = bx - ax, dy = by - ay, dz = bz - az;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 1e-6) continue;
      const ux = dx / len, uy = dy / len, uz = dz / len;
      let best = len;
      let stone = -1;
      let hit = false;
      if (stones) {
        for (const c of [0, 1] as const) {
          // Only near a castle (its stones and the rubble around it).
          const z0 = cz[c] - 26, z1 = cz[c] + 26;
          if (Math.max(az, bz) < z0 || Math.min(az, bz) > z1 || Math.min(ax, bx) > 26 || Math.max(ax, bx) < -26 || Math.min(ay, by) > 27) continue;
          const t = stones.raycast(ax, ay, az, ux, uy, uz, c, best);
          if (t >= 0 && t < best) {
            best = t;
            stone = stones.lastHitId;
            hit = true;
          }
        }
        // The bridges, and the timber fallen around them.
        if (Math.min(ay, by) < 6 && this.layout) {
          for (const b of this.layout.bridges) {
            const s = b.site, rx = s.width / 2 + 7, rz = s.length / 2 + 7;
            if (Math.max(ax, bx) < s.x - rx || Math.min(ax, bx) > s.x + rx || Math.max(az, bz) < s.z - rz || Math.min(az, bz) > s.z + rz) continue;
            const t = stones.raycast(ax, ay, az, ux, uy, uz, 2, best);
            if (t >= 0 && t < best) {
              best = t;
              stone = stones.lastHitId;
              hit = true;
            }
            break;
          }
        }
      }
      const h = (x: number, z: number) => this.terrain.heightAt(x, z);
      if (by <= h(bx, bz)) {
        let lo = 0, hi = len;
        for (let k = 0; k < 22; k++) {
          const m = (lo + hi) / 2;
          if (ay + uy * m > h(ax + ux * m, az + uz * m)) lo = m;
          else hi = m;
        }
        const tg = (lo + hi) / 2;
        if (!hit || tg < best) {
          best = tg;
          stone = -1;
          hit = true;
        }
      }
      if (!hit) continue;
      const x = ax + ux * best, y = ay + uy * best, z = az + uz * best;
      let nx = 0, ny = 1, nz = 0;
      if (stone >= 0 && stones) {
        stones.faceNormal(stone, x, y, z, ux, uy, uz, this.normal);
        [nx, ny, nz] = this.normal;
      } else {
        const e = 0.6;
        const gx = (h(x + e, z) - h(x - e, z)) / (2 * e), gz = (h(x, z + e) - h(x, z - e)) / (2 * e);
        const l = Math.sqrt(gx * gx + 1 + gz * gz);
        nx = -gx / l;
        ny = 1 / l;
        nz = -gz / l;
      }
      return { index: i - 1, x, y, z, stone, nx, ny, nz };
    }
    return null;
  }

  setInset(pose: InsetPose | null, rect: InsetRect, swapped: boolean): void {
    this.insetPose = pose;
    this.insetRect = rect;
    this.insetSwapped = swapped;
  }

  /** Is the straight line between two points cut by masonry (any stone, standing or fallen)? */
  sightBlocked(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    const stones = this.stones;
    if (!stones) return false;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-6) return false;
    for (const c of [0, 1, 2] as const) if (stones.raycast(ax, ay, az, dx / len, dy / len, dz / len, c, len) >= 0) return true;
    return false;
  }

  setRenderScale(scale: number): void {
    this.renderScale = Math.max(0.4, Math.min(1, scale));
    this.post?.setScale(this.renderScale);
  }

  gpuTime(): number | null {
    return this.canTime ? this.gpuMs : null;
  }

  setTimeScale(scale: number): void {
    this.timeScale = Math.max(0.02, Math.min(1, scale));
  }

  /** The camera's field of view now (degrees), for photo mode to start from. */
  fov(): number {
    return this.views.camera.fov;
  }

  /** The canvas the game draws on (the film's composite and the photo read it right after a render). */
  get surface(): HTMLCanvasElement {
    return this.canvas;
  }

  listener(): Listener {
    const cam = this.views.camera;
    const e = cam.matrixWorld.elements;
    return { x: cam.position.x, y: cam.position.y, z: cam.position.z, rx: e[0], ry: e[1], rz: e[2], fx: -e[8], fy: -e[9], fz: -e[10] };
  }

  /** The area a burst reaches: a thin cold ring over a faint disc (readability rule 4). */
  private buildBlastRing(): THREE.Group {
    const g = new THREE.Group();
    g.name = "blast-ring";
    const mk = (geo: THREE.BufferGeometry, hex: number, opacity: number, order: number) => {
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.MeshBasicNodeMaterial();
      m.color = new THREE.Color(hex);
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
      m.fog = false;
      m.side = THREE.DoubleSide;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -4;
      m.polygonOffsetUnits = -4;
      const mesh = new THREE.Mesh(geo, m);
      mesh.renderOrder = order;
      return mesh;
    };
    // (Drawn before the smoke, which hides where a shot came down as it hides the ground: smokeField.ts.)
    g.add(mk(new THREE.CircleGeometry(1, 64), 0xeef4ff, 0.07, 6), mk(new THREE.RingGeometry(0.965, 1.0, 96, 1), 0x07090b, 0.6, 7), mk(new THREE.RingGeometry(0.975, 0.99, 96, 1), 0xeef4ff, 0.75, 8));
    g.visible = false;
    return g;
  }

  /** Two flat rings: cold white over a dark outline (readability rule 4). */
  private buildMarker(): THREE.Group {
    const g = new THREE.Group();
    g.name = "landing-marker";
    const ring = (r0: number, r1: number, hex: number, order: number, opacity: number) => {
      const geo = new THREE.RingGeometry(r0, r1, 48, 1);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.MeshBasicNodeMaterial();
      m.color = new THREE.Color(hex);
      m.transparent = true;
      m.opacity = opacity;
      m.depthWrite = false;
      m.fog = false;
      m.polygonOffset = true;
      m.polygonOffsetFactor = -4;
      m.polygonOffsetUnits = -4;
      const mesh = new THREE.Mesh(geo, m);
      mesh.renderOrder = order;
      return mesh;
    };
    g.add(ring(0.72, 1.28, 0x07090b, 7, 0.75), ring(0.84, 1.16, 0xeef4ff, 8, 0.95));
    const dot = ring(0.0, 0.16, 0xeef4ff, 8, 0.95);
    g.add(dot);
    g.visible = false;
    return g;
  }

  /** 3.4: the ray through a point of the screen (CSS pixels), for the mason's eye. */
  pickRay(clientX: number, clientY: number): { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const cam = this.views.camera;
    cam.updateMatrixWorld();
    this.ray.setFromCamera(this.ndc, cam);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    return { ox: o.x, oy: o.y, oz: o.z, dx: d.x, dy: d.y, dz: d.z };
  }

  pick(clientX: number, clientY: number): { x: number; y: number; z: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const cam = this.views.camera;
    cam.updateMatrixWorld();
    this.ray.setFromCamera(this.ndc, cam);
    const o = this.ray.ray.origin;
    const d = this.ray.ray.direction;
    let best = Infinity;
    if (this.stones) {
      for (const c of [0, 1, 2] as const) {
        const t = this.stones.raycast(o.x, o.y, o.z, d.x, d.y, d.z, c);
        if (t >= 0 && t < best) best = t;
      }
    }
    const tg = this.pickGround(o, d, best);
    if (tg >= 0 && tg < best) best = tg;
    if (best === Infinity) return null;
    return { x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best };
  }

  private pickGround(o: THREE.Vector3, d: THREE.Vector3, maxT: number): number {
    const h = (x: number, z: number) => this.terrain.heightAt(x, z);
    const limit = Math.min(maxT, 2500);
    if (o.y - h(o.x, o.z) < 0) return 0;
    let t = 0;
    let prevT = 0;
    while (t < limit) {
      const step = Math.max(0.4, t * 0.015);
      t = Math.min(limit, t + step);
      const hy = o.y + d.y * t - h(o.x + d.x * t, o.z + d.z * t);
      if (hy < 0) {
        let a = prevT, b = t;
        for (let i = 0; i < 24; i++) {
          const m = (a + b) / 2;
          if (o.y + d.y * m - h(o.x + d.x * m, o.z + d.z * m) > 0) a = m;
          else b = m;
        }
        return (a + b) / 2;
      }
      prevT = t;
    }
    return -1;
  }

  // --- frame ---------------------------------------------------------------------

  resize(): void {
    if (!this.initialized) return;
    const w = Math.max(1, this.canvas.clientWidth || this.canvas.width || 1);
    const h = Math.max(1, this.canvas.clientHeight || this.canvas.height || 1);
    const t = TIERS[this.tier];
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    // A phone packs its picture into a third of the page pixels of a laptop: give it as many real ones as the laptop gets at this tier.
    const room = Math.sqrt(1_300_000 / Math.max(1, this.canvas.clientWidth * this.canvas.clientHeight));
    this.pixelRatio = Math.min(dpr, Math.max(t.pixelRatioCap, Math.min(2, room))) * t.pixelRatioScale;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.views.setAspect(w / h);
  }

  /**
   * This page frame drawn finer than the screen's, for a picture to keep: so many pixels on its longer side, at full
   * resolution whatever the pacer has done. `read` sees the canvas while it holds it; then the screen's size is back.
   * It takes the place of the frame's render(): the passes draw once a page frame, so a second one would only be handed
   * the first one's picture.
   */
  still(longSide: number, read: (canvas: HTMLCanvasElement) => void): void {
    if (!this.initialized) return;
    const css = Math.max(1, this.canvas.clientWidth, this.canvas.clientHeight), was = this.renderScale;
    const ratio = Math.max(this.pixelRatio, longSide / css);
    this.renderScale = 1;
    this.post?.setScale(1);
    if (ratio > this.pixelRatio * 1.02) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(Math.max(1, this.canvas.clientWidth), Math.max(1, this.canvas.clientHeight), false);
    }
    try {
      this.render(0);
      read(this.canvas);
    } finally {
      this.renderScale = was;
      this.post?.setScale(was);
      this.resize();
      // (A canvas is blank once it has been sized: lay the fine picture on it again, small.)
      this.render(0);
    }
  }

  /**
   * Look round L1: the camera's jolt when the gun you ride fires, laid over the gun's camera after Views has eased it
   * (a kick back and up, a tip and a punch of the field of view). It is the picture only: the pose is put back after the
   * frame and the inset are drawn, so Views' own easing and the page's aim never see it.
   */
  private applyJolt(cam: THREE.PerspectiveCamera) {
    const jl = this.jolt;
    if (!jl) return;
    const age = this.now - jl.at;
    if (age < 0 || age >= JOLT_END) {
      this.jolt = null;
      return;
    }
    const mode = this.views.mode;
    if (mode !== "sight" && mode !== "free") return;
    const j = joltAt(jl.kind, mode, age, this.joltTmp);
    if (j.back === 0 && j.up === 0 && j.pitch === 0 && j.fov === 0) return;
    const sv = this.joltSaved;
    sv.on = true;
    sv.pos.copy(cam.position);
    sv.quat.copy(cam.quaternion);
    sv.fov = cam.fov;
    cam.getWorldDirection(this.joltDir);
    cam.position.addScaledVector(this.joltDir, -j.back);
    cam.position.y += j.up;
    cam.rotateX(j.pitch);
    if (j.fov !== 0) {
      cam.fov = sv.fov + j.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  /** Take the jolt off again (a no-op when none is on). */
  private undoJolt(cam: THREE.PerspectiveCamera) {
    const sv = this.joltSaved;
    if (!sv.on) return;
    sv.on = false;
    cam.position.copy(sv.pos);
    cam.quaternion.copy(sv.quat);
    if (cam.fov !== sv.fov) {
      cam.fov = sv.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  render(dtSeconds: number, lookSeconds = dtSeconds): void {
    if (!this.initialized) return;
    const real = Math.max(0, Math.min(0.25, dtSeconds || 0));
    const dt = real * this.timeScale;
    this.throwTurf();
    this.now += dt;
    this.time.value = this.now;
    this.sky.time.value = this.now;
    for (const p of this.blowParts) p.update(this.now);
    this.windField.update(dt);
    updateClouds(this.windField.now.value.x, this.windField.now.value.y, dt);
    this.sky.driftClouds(this.windField.now.value.x, this.windField.now.value.y, dt);
    this.shock.update(this.now);
    // (Photo mode holds the world still while its ink floods or drains.)
    this.stepLook(Math.max(0, Math.min(0.25, lookSeconds || 0)));
    this.fall.update(this.windField.now.value.x, this.windField.now.value.y, dt);
    this.views.update(real);
    // The glass eases at the rate the field of view does.
    this.glass += (this.glassTarget - this.glass) * (1 - Math.exp(-real * 8));
    if (Math.abs(this.glass - this.glassTarget) < 0.002) this.glass = this.glassTarget;
    const cam = this.views.camera;
    cam.updateMatrixWorld();
    // Impact cam swapped in: the main pass draws from the inset's view and the inset from the gun's, then the gun's is restored.
    const swapped = this.insetSwapped && !!this.insetPose && !!this.inset;
    if (swapped) {
      const sp = this.savedPose;
      sp.pos.copy(cam.position);
      sp.quat.copy(cam.quaternion);
      sp.fov = cam.fov;
      this.aimCamera(cam, this.insetPose!);
    } else this.applyJolt(cam);
    this.clear.update(cam);
    this.mortarAim.update(cam);
    this.chalk.face(cam);
    this.minions.step(dt, (x, z) => this.terrain.heightAt(x, z), cam, this.insetPose);
    this.blood.step(this.now, this.stumpOf);
    this.decals.follow(this.stones, this.now);
    this.sky.follow(cam);
    // M3: plots' trades at work, and building pieces easing into place.
    this.grass.update(cam.position.x, cam.position.z, this.now);
    this.meadow.update();
    this.birds.update(this.now, (x, z, out) => this.windField.sampleAt(x, z, out));
    this.braziers.update(dt, this.now, (x, y, z) => this.bursts.brazier.spawn(this.now, x, y, z, 0.4, 0, 0.6, 0));
    this.fire.update(dt, this.now);
    setLamps(this.fire.lamps, this.wagons.lamps.length ? [...this.wagons.lamps, ...this.braziers.lamps] : this.braziers.lamps);
    this.smoke.setLamps(this.fire.lamps);
    this.smoke.setSun(this.sky.sunDir.value);
    this.smoke.update(dt, this.now, this.windField.now.value.x, this.windField.now.value.y, this.groundHeight);
    this.pots.update(this.now, (p, s) => this.bursts.pot.spawn(this.now, p.x, p.y + 0.3, p.z, 0.55 + 0.4 * s, 0, 0.9, 0));
    this.powderView.update(dt);
    this.yard.update(dt);
    this.collapse.update(this.now, dt, this.structures, this.groundHeight);
    this.estate.update(dt, this.now, (kind, x, y, z, s) => this.bursts[kind === "smoke" ? "chimney" : kind === "spark" ? "spark" : "dust"].spawn(this.now, x, y, z, s, 0, 0.6, 0));
    if (this.raising.size && this.stones && this.layout) {
      for (const [id, t0] of this.raising) {
        const s = this.layout.stones[id];
        const t = (this.now - t0) / 0.45;
        const k = t >= 1 ? 0 : (1 - t) * (1 - t);
        this.raiseBuf.set([id, s.x, s.y - 0.55 * k, s.z, s.q[0], s.q[1], s.q[2], s.q[3]]);
        this.stones.updateBodies(this.raiseBuf, 1);
        if (t >= 1) this.raising.delete(id);
      }
    }
    if (this.stones) {
      // Stones the masons are putting back: on their way up the hoist and into place.
      if (this.works) {
        this.works.animate(this.now, this.stones);
        const p = this.works.puffs;
        for (let k = 0; k + 3 < p.length; k += 4) this.bursts.dust.spawn(this.now, p[k], p[k + 1], p[k + 2], p[k + 3], 0, 0.6, 0);
        p.length = 0;
      }
      this.wear?.update(this.now, dt);
      this.stones.flush();
      this.organs?.update(dt, this.now);
      this.flags?.update(this.stones, dt);
      this.hangings?.update(this.stones, dt);
      this.rigging?.update(dt, this.groundHeight);
      this.rooms?.update(this.stones.keepsOpen > 0);
      this.pennants.update(this.stones, this.windField, dt, this.seated ? this.views.camera.position : null);
      this.hillTops.update(this.stones, this.windField, dt, this.seated ? this.views.camera.position : null);
    }
    this.storm.update(real, this.now);
    this.terrain.flush();
    this.groundMarks.update();
    this.haze.update(this.now, dt, (x, z, out) => this.windField.sampleAt(x, z, out));
    this.guns.update(dt, this.now, cam.quaternion);
    this.laySprings(dt);
    this.layGreatGun(dt);
    if (this.engines.any) {
      this.windField.sampleAt(0, -75, this.engineWind);
      this.engines.update(dt, this.now, this.guns, this.engineWind);
      // One that has come down on the ground: dust, and what it broke.
      const C = this.engines.crashes;
      for (let k = 0; k + 3 < C.length; k += 4) for (const [dx, dz] of [[1.5, 1.5], [2.8, -1], [0.4, -3]]) this.spawnImpact(C[k] + dx * C[k + 3], C[k + 1] + 0.3, C[k + 2] + dz * C[k + 3], 0.9 * C[k + 3]);
      C.length = 0;
      // One whose arm has been brought up short: the dust jumps off its timbers and from under its sills.
      const J = this.engines.jumps;
      for (let k = 0; k + 3 < J.length; k += 4) for (let q = 0; q < 6; q++) this.bursts.ring.spawn(this.now, J[k] + Math.cos(q * 1.05) * 2.3 * J[k + 3], J[k + 1] + 0.1, J[k + 2] + Math.sin(q * 1.05) * 3.4 * J[k + 3], 1.5 * J[k + 3], Math.cos(q * 1.05), 0.3, Math.sin(q * 1.05));
      J.length = 0;
    }
    // L1: the men at the guns, drawn from the guns' own state (nothing of their own to keep).
    this.crews.update(this.guns, this.now, cam, this.crewCounts);
    // Flash light decays fast.
    this.flashLevel *= Math.exp(-dt * this.flashDecay);
    if (this.flashLevel < 0.002) this.flashLevel = 0;
    // (By night it is most of the light there is, and reaches farther.)
    this.flash.intensity = this.flashLevel * 900 * (1 + 1.5 * (WEATHER.night.value as number));
    this.flashPos.value.copy(this.flash.position);
    this.flashGlow.value = Math.min(1.4, this.flashLevel * 2.4);
    if (this.markerOn) {
      // Keep the marker readable from far away.
      const dist = cam.position.distanceTo(this.marker.position);
      this.marker.scale.setScalar(Math.max(1, dist * 0.014));
    }
    const post = this.post!;
    if (this.postDirty) {
      post.build(this.scene, cam, TIERS[this.tier], STYLE);
      post.setMood(this.mood.n, this.picture);
      post.setScale(this.renderScale);
      this.postDirty = false;
    }
    this.renderer.info.reset();
    const priming = this.primeFrames > 0 && !!this.stones;
    if (priming) {
      this.primeFrames--;
      this.shock.prime(true);
      this.projectiles.prime(true);
      this.fire.prime(true);
      this.trails.prime(true);
      this.decals.prime(true);
      this.blood.prime(true);
      this.minions.prime(true);
      this.ladders.prime(true);
      this.works?.prime(true);
      this.storm.prime(true);
      this.fall.prime(true);
      for (const p of this.blowParts) p.prime(true);
    }
    // With the impact cam swapped in, the main pass is not the gun's sight: no glass.
    const glass = swapped ? 0 : this.glass;
    post.setGlass(glass);
    this.sky.glass.value = glass;
    if (this.inkNow > 0) post.ink.setCamera(cam, this.renderer.getDrawingBufferSize(this.bufSize).y);
    post.render(this.now);
    // The impact cam: a second pass (while priming, a tiny one, so its shaders compile at load).
    if (this.inset && (this.insetPose || priming)) this.drawInset(swapped, priming);
    if (swapped) {
      const sp = this.savedPose;
      cam.position.copy(sp.pos);
      cam.quaternion.copy(sp.quat);
      if (cam.fov !== sp.fov) {
        cam.fov = sp.fov;
        cam.updateProjectionMatrix();
      }
      cam.updateMatrixWorld();
    }
    this.undoJolt(cam);
    if (priming) {
      this.shock.prime(false);
      this.projectiles.prime(false);
      this.fire.prime(false);
      this.trails.prime(false);
      this.decals.prime(false);
      this.blood.prime(false);
      this.minions.prime(false);
      this.ladders.prime(false);
      this.works?.prime(false);
      this.storm.prime(false);
      this.fall.prime(false);
      for (const p of this.blowParts) p.prime(false);
    }
    this.lastDraw = this.renderer.info.render.drawCalls;
    this.lastTris = this.renderer.info.render.triangles;
    this.framesSinceResolve++;
    if (this.canTime && !this.timingPending) {
      this.timingPending = true;
      // The resolve covers every frame rendered since the last one: report the per-frame average.
      const frames = this.framesSinceResolve;
      this.framesSinceResolve = 0;
      this.renderer
        .resolveTimestampsAsync(THREE.TimestampQuery.RENDER)
        .then((ms) => {
          if (typeof ms === "number" && ms > 0) this.gpuMs = ms / Math.max(1, frames);
        })
        .catch(() => {})
        .finally(() => {
          this.timingPending = false;
        });
    }
  }

  /** Point a camera at a pose: eye, the point it looks at, field of view. */
  private aimCamera(cam: THREE.PerspectiveCamera, p: InsetPose) {
    cam.position.set(p.x, p.y, p.z);
    cam.up.set(0, 1, 0);
    cam.lookAt(p.tx, p.ty, p.tz);
    if (cam.fov !== p.fov) {
      cam.fov = p.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
  }

  /**
   * The inset's pass. Everything the main frame did for its own camera is put right for this one:
   * the sky is centred on it, the aim help (arc, ghost trail, landing ring, mortar marks) is hidden
   * (it is laid out for the main view), the readability fade near the aim line is off, and the sun's
   * shadow map is not drawn again (it does not depend on the camera).
   */
  private drawInset(swapped: boolean, priming: boolean) {
    const inset = this.inset!;
    const ic = inset.camera;
    if (swapped) {
      const sp = this.savedPose;
      ic.position.copy(sp.pos);
      ic.quaternion.copy(sp.quat);
      if (ic.fov !== sp.fov) {
        ic.fov = sp.fov;
        ic.updateProjectionMatrix();
      }
      ic.updateMatrixWorld();
    } else if (this.insetPose) this.aimCamera(ic, this.insetPose);
    else this.aimCamera(ic, { x: 0, y: 40, z: -40, tx: 0, ty: 0, tz: -75, fov: 45 });
    this.sky.follow(ic);
    this.clear.suspend();
    // The haze's cut inside the telescope is the main view's: the inset's pass is not through the glass.
    const glassWas = this.sky.glass.value;
    this.sky.glass.value = 0;
    const hide = [this.marker, this.blastRing, this.mortarAim.root, this.effects.root.getObjectByName("aim-arc"), this.effects.root.getObjectByName("ghost-trail")];
    const was = hide.map((o) => !!o && o.visible);
    for (const o of hide) if (o) o.visible = false;
    const shadow = this.sun?.shadow;
    const auto = shadow ? shadow.autoUpdate : true;
    if (shadow) shadow.autoUpdate = false;
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    inset.draw(priming && !this.insetPose ? { x: 0, y: 0, w: 16, h: 9 } : this.insetRect, w, h, this.now);
    if (shadow) shadow.autoUpdate = auto;
    this.sky.glass.value = glassWas;
    hide.forEach((o, i) => {
      if (o) o.visible = was[i];
    });
  }

  getStats(): RenderStats {
    const size = this.renderer ? this.renderer.getDrawingBufferSize(new THREE.Vector2()) : new THREE.Vector2();
    return {
      backend: this.backend,
      gpuMs: this.canTime ? this.gpuMs : null,
      drawCalls: this.lastDraw,
      triangles: Math.round(this.lastTris),
      pixelRatio: this.pixelRatio,
      width: size.x,
      height: size.y,
    };
  }

  dispose(): void {
    this.post?.dispose();
    this.inset?.dispose();
    this.wear?.dispose();
    this.stones?.dispose();
    this.ivy?.dispose();
    this.hangings?.dispose();
    this.rigging?.dispose();
    this.rooms?.dispose();
    this.yard.dispose();
    this.flags?.dispose();
    this.terrain.dispose();
    this.haze.dispose();
    this.smoke.dispose();
    this.scatter.dispose();
    this.effects.dispose();
    for (const p of [this.strokes, this.debris, this.sparks]) p.dispose();
    this.projectiles.dispose();
    this.trails.dispose();
    this.blink.dispose();
    this.minions.dispose();
    this.guns.dispose();
    this.engines.dispose();
    this.wagons.dispose();
    this.giants.dispose();
    this.hillTops.dispose();
    this.greatGun.dispose();
    this.springs.dispose();
    this.culvert.dispose();
    this.gunFrames.dispose();
    this.crews.dispose();
    this.markers.dispose();
    this.chalk.dispose();
    this.ladders.dispose();
    this.works?.dispose();
    this.organs?.dispose();
    this.storm.dispose();
    this.estate.dispose();
    this.powderView.dispose();
    this.grass.dispose();
    this.meadow.dispose();
    this.birds.dispose();
    this.landmarks.dispose();
    this.braziers.dispose();
    this.pennants.dispose();
    this.fall.dispose();
    this.decals.dispose();
    this.blood.dispose();
    for (const b of Object.values(this.bursts)) b.dispose();
    this.shock.dispose();
    this.splashes.dispose();
    this.marks.dispose();
    for (const group of [this.marker, this.blastRing])
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
    this.views.dispose();
    for (const l of this.suns.values()) l.shadow.dispose();
    this.renderer?.dispose();
    this.initialized = false;
  }

  // --- internals ----------------------------------------------------------------

  private sunFor(tier: QualityTier): THREE.DirectionalLight {
    let l = this.suns.get(tier);
    if (l) return l;
    const t = TIERS[tier];
    l = new THREE.DirectionalLight(0xffffff, 3);
    l.name = `sun-${tier}`;
    l.castShadow = true;
    l.shadow.mapSize.set(t.shadowMap, t.shadowMap);
    l.shadow.bias = -0.00004;
    l.shadow.normalBias = t.shadowMap >= 4096 ? 0.035 : t.shadowMap >= 2048 ? 0.05 : 0.09;
    (l.shadow as unknown as { filterNode: unknown }).filterNode = makeSoftShadowFilter(t.shadowTaps);
    // Layer 0 (normal casters) plus the stones' shadow proxies.
    l.shadow.camera.layers.enable(0);
    l.shadow.camera.layers.enable(SHADOW_LAYER);
    this.suns.set(tier, l);
    return l;
  }

  private applyQuality() {
    const t = TIERS[this.tier];
    this.guns.setDetail(this.tier !== "low");
    const l = this.sunFor(this.tier);
    if (this.sun !== l) {
      if (this.sun) {
        this.scene.remove(this.sun);
        this.scene.remove(this.sun.target);
      }
      this.sun = l;
      this.scene.add(l);
      this.scene.add(l.target);
    }
    this.minions.setTier(this.tier);
    this.scatter.setHalfDensity(t.halfTrees);
    this.grass.setEnabled(t.tufts);
    this.meadow.setShare(t.meadow);
    STREAKS.value = this.tier === "low" ? 0 : 1;
    setWearChips(t.chips);
    this.smoke.setTier(this.tier);
    this.blows.share = this.tier === "low" ? 0.55 : this.tier === "medium" ? 0.8 : 1;
    this.fineShadows();
    this.postDirty = true;
  }

  /** Whether mouldings, ivy, hangings and what breaks off throw shadows of their own. */
  private fineShadows() {
    const on = TIERS[this.tier].fineShadows;
    this.stones?.fineShadows(on);
    if (this.ivy) this.ivy.mesh.castShadow = on;
    this.yard.mesh.castShadow = on;
    this.debris.mesh.castShadow = on;
    for (const m of [...(this.hangings?.root.children ?? []), ...(this.rigging?.casts ?? [])]) m.castShadow = on;
  }

  /** The materials of the painted look and the shadow's softness; the light itself is the mood's (applyMood). */
  private applyLook() {
    const style = STYLE;
    const t = TIERS[this.tier];
    this.sun!.shadow.radius = t.softShadows ? Math.max(1, style.shadowRadius * (t.shadowMap / 2048)) : 1.0;
    this.terrain.setStyle(style);
    this.scatter.setStyle(style);
    this.grass.setStyle(style);
    this.meadow.setStyle(style);
    this.effects.setStyle(style);
    this.stones?.setStyle(style);
    this.flags?.setStyle(style);
    this.moodDirty = true;
    this.postDirty = true;
  }
}
