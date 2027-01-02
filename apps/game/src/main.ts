// The game page: a start menu, the Practice range (ride the four Ashwright
// weapons against the target castle) and a match against the AI castle.
// Aiming runs here at a fixed 60 Hz through the same limiter the sim checks;
// a fire sends the exact aim to the worker, which owns everything else.

import {
  AI_LEVELS,
  ASHWRIGHT_EMPLACEMENTS,
  ASHWRIGHT_SLOTS,
  BARREL,
  castleOfEmp,
  CASTLE_SHAPE,
  DIFFICULTIES,
  DIST,
  DUEL,
  ENGINE_SLOT,
  GUNS_MOST,
  HILL_MEN,
  isGreat,
  isBolt,
  isLine,
  LINE_GROUND,
  HILL_ROAD,
  HILL_SLOT,
  GIANT_RIDE,
  GIANT_SLOT,
  Limb,
  type Difficulty,
  BUILDING_KINDS,
  layoutFor,
  type CastleLayout,
  type Nation,
  KEEP_STOREYS,
  MATCH_EMPLACEMENTS,
  MID_Z,
  PAY_ROAD,
  plotCentre,
  RANGE_EMPLACEMENTS,
  RANGE_GUNS,
  REGISTER,
  REMOUNT,
  ORGAN_KINDS,
  ORGANS,
  REPAIR_KINDS,
  roundDef,
  ROUNDS,
  SPOTTER,
  repairSections,
  ROUTE_NAMES,
  UPGRADE_KINDS,
  UPGRADES,
  WEAPON_KINDS,
  WEAPONS,
  weaponOf,
  type Emplacement,
  type PurseLine,
  type RepairKind,
  type Round,
  type RouteName,
  type Stone,
  type EngineKind,
  type WeaponKind,
  foreOf,
} from "@keepfall/content";
import { organWatch } from "./organWatch";
import { Estate } from "./estate-page";
import { Guide } from "./guide";
import { Coach } from "./coach";
import { TEAM_COLORS as CLOTH, TEAM_DEFAULTS } from "./render/teams";
import { GUN_STRIDE, Gun, Minimap, roadsAcross, setFoeColour, type MinimapState } from "./minimap";
import {
  aimDir,
  castleHeightAt,
  clampAim,
  clearOfCastle,
  ENGINE_HEAP,
  EVENT_STRIDE,
  EventKind,
  flightCoef,
  G,
  GiantNews,
  GIANT_STRIDE,
  LineNews,
  LineOn,
  LineState,
  leaves,
  throwAt,
  muzzle,
  Order,
  OutCause,
  predictPath,
  PROJECTILE_STRIDE,
  ProjectileKind,
  mountPieces,
  restAim,
  solveAim,
  Spin,
  spinVector,
  stepAim,
  MINION_STRIDE,
  type AimState,
  type FrameData,
} from "@keepfall/sim";
import { Input } from "./input";
import { Feats, bestText, type FeatDef } from "./feats";
import { Moments } from "./moments";
import { describeLog, readLog, replayFileName, type ReplayFile } from "./matchLog";
import { downloadBlob, downloadText, readReplayFile, Watch } from "./watch";
import { Recorder, type Clip, type FrameExtras } from "./recorder";
import { ReplayPlayer, domView } from "./replay";
import { FILM, Film, FilmRecorder, PAPER, PHOTO_LOOKS, PhotoCam, dayText, drawOverlay, drawPlate, filmFileName, filmNote, filmView, lookOf, photoFileName, plateSize, stepTick, titleCard, type OverlayState, type PhotoLook } from "./film";
import { keyframeDiff, type RenderKeyframe } from "./render/keyframe";
import {
  bindImpactFrame,
  closeImpactCam,
  impactEnabled,
  impactState,
  openImpactCam,
  placeImpactFrame,
  setImpactClock,
  setImpactDeps,
  setImpactEnabled,
  setImpactIgnorePacer,
  setImpactPaced,
  shotBurst,
  shotFired,
  shotHeld,
  shotLanded,
  shotSeen,
  shotsGone,
  updateImpactCam,
} from "./impactCam";
import { Glide, LOOKS, wantsGun, type Place } from "./shotCam";
import { brings, hasHold, NOTCH, readyIn, RopeEye, RopeHand, ropeOf, WAIT_WORDS, wayTo, type Haul, type Ready, type Rope, type Way } from "./ropeHand";
import { StrainMark } from "./ui/strain";
import { folkOf, fortsOf, nationsOf } from "./fortsOf";
import { BOY_STRIDE, EARN_STRIDE, type FromWorker, type MasonInfo, type MatchInfo, type MatchSetup, type Mode, type RegisterInfo, type StructureInfo, type ToWorker } from "./protocol";
import { bearWhy, MarkChips, newestMark, SalvoKeys, salvoLine } from "./marks";
import { Online, type OnlineStart } from "./online";
import type { CameraPose, Gore, PathHit, QualityTier } from "./render/api";
import { armsOf } from "./render/armsSheet";
import { GameRenderer } from "./render/GameRenderer";
import { LAY_SECONDS } from "./render/works";
import { glassFromFov } from "./render/glassLogic";
import { Sound } from "./sound";
import { Music, musicFor } from "./music";
import { Soundscape } from "./soundscape";
import { Pacer, SCALES } from "./pacing";
import { Timeline } from "./timeline";
import { ThreatStrip } from "./threat";
import { icon } from "./ui/icons";
import { initTooltips } from "./ui/tooltip";
import { tabState, type TabClass } from "./ui/gunTabs";
import { MapNames } from "./mapNames";
import { OverviewMarks } from "./overviewMarks";
import { buildView, createSteward } from "./steward";
import { FIRST_LABELS, HOUSEHOLD_KEY, HouseholdBook, HouseholdNotes, OUT_HANDS, OUT_HANDS_TEXT, crewOf, crewPosts, crewShortLine, crewTitle, keeperNote, panelModel, skillName, uncrewed, type CrewReport } from "./household";
import { boxOf, canPay, pips as boxPips, drawPips, DryNotes, dryNote, dryState, boyServing, KEG_BOY_NOTE, magazineBlewNote, millBlewNote, markTabs, PowderBar } from "./powder";
import type { MatchInput } from "@keepfall/rules";
import { Earn, StationKind, structureList, type FirstKind } from "@keepfall/content";
import { EyeHud } from "./eyeHud";
import { drawTrail, isUnderFireNote, noteTone, NoteTrail, pulseUnderFire, UnderFire, type NoteTone } from "./ui/alerts";
import { flashHit, HitGate, type HitKind } from "./ui/hitmark";
import { KeyHints } from "./ui/keyhints";
import { HelpPanel } from "./ui/helpPanel";
import { loadRecords, saveRecords, recordResult, recordLine, outcomeOf, OnceGuard, type Level, type News } from "./ui/records";
import { tipsFor, shuffled, TipLine } from "./ui/tips";
import { tiles, adviceFor, fillIcons, pulledText, renderTiles, renderTable, renderNews, type TableRow } from "./ui/endScreen";
import { ARC_SHARE, KNOCK_NOTE, KNOCK_SECONDS, KNOCK_TOLD_KEY, knockEase, knockFor, knockScale, marksHold, parseAimHelp, type AimHelp } from "./ui/aimKnock";
import { eyeOf, seenAt, SightMarks, sightOf, SIGHTS } from "./ui/sightMarks";
import { brightnessToSlider, loadPicture, pictureFor, savePicture, sliderToBrightness, parseColour } from "./ui/picture";
import { Intro, introLines } from "./ui/intro";
import { WorldLabels } from "./ui/worldLabels";
import { EYE_KEY, fallShake, holdsClass, landing as fallLanding, structureWords } from "./eye";
import { numberOf, placeOf } from "./march/rack";
import "./march/march.css";
import "./march/pages.css";
import "./ui/strain.css";
import { dailyDay, dailyId, dailySiege, dayNumber, EVERY_SIEGE, honourHeld, marchSiege, ROADS, SIEGES, type MarchSiege, type SiegeShows } from "@keepfall/content";
import { duelOptions, nationPlaces, siegeOptions } from "@keepfall/rules";
import { Field, type GunToken } from "./march/field";
import { Front, type FrontAct, type TodayPage } from "./march/front";
import { layPaper } from "./march/paper";
import { loadShields, saveShields, Shields, type Chosen } from "./march/shields";
import { bestLine, dateWords, dayLine, loadDays, recordDay, saveDays, shareLine, week } from "./march/today";
import { reword, talkOf, Voice, type Line } from "./march/voice";
import { Beats, muted, pressWords, type BeatCtx, type Fall } from "./march/beats";
import { Hints } from "./march/hints";
import { BloodWatch, billText } from "./march/bloodWatch";
import { FireWatch } from "./march/fireWatch";
import { SmokeWatch } from "./march/smokeWatch";
import { SallyWatch } from "./march/sallyWatch";
import { Lead } from "./march/lead";
import { RoadWatch } from "./march/roadWatch";
import { RopeWatch } from "./march/ropeWatch";
import { giantPart, TallWatch } from "./march/tallWatch";
import { Purse, type PurseView } from "./march/purse";
import { ChargeArc } from "./march/charge";
import { besideEngine, engineRow, FILL_SECONDS, isEngine, layOf, scaleOf, swingNow } from "./engineSeat";
import { askFor, isGiant, mountOf, overShoulder, partOf, THROWS, WIND_SECONDS } from "./giantSeat";
import { SwingDial } from "./ui/swingDial";
import { begun as foughtOn, inWords, browserStore, loadMarch, nextSiege, record as recordSiege, roadOf, saveMarch, sealsWon, siegeAfter, walked, type News as MarchNews } from "./march/progress";
import type { MoodId } from "./render/moods";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("scene");
const renderer = new GameRenderer(canvas);
const worker = new Worker(new URL("./sim.worker.ts", import.meta.url), { type: "module" });
/** S6: in a replay (mode "watch") the page sends nothing into the match: no shots, orders or builds. */
const send = (m: ToWorker) => {
  if (m.t === "input" && mode === "watch") return;
  if (m.t === "input" && m.input.kind === "barracks" && m.input.route !== undefined) holdBarracksRoad(m.input.plot, m.input.route);
  worker.postMessage(m);
};
const input = new Input(canvas);
const sound = new Sound();
/** The castles that stand there: a siege or a match between nations may have others (raise). */
let layout = layoutFor();
/** 5.4: the nations of this match (the enemy castle's, yours), or neither of any. */
let nations: readonly [Nation | null, Nation | null] = [null, null];
/** 3.4: the keeps and towers of both castles (castle c's keep is c * 5), where they stand and what the owner calls them. */
let STRUCTS = structureList(layout);
/** 3.4: the mason's eye on the page: the structures as last reported, what to show, the labels. */
const eyeHud = new EyeHud(renderer, document.getElementById("eye-labels") as HTMLElement, (t, ms) => showNote(t, ms));
// Quality pass: the picture settings (brightness, Gritty or Vivid), stored and given to the renderer before its first frame;
// the match's opening card and the labels on the two keeps.
const opening = (() => {
  let store: Storage | null = null;
  try {
    store = window.localStorage;
  } catch {}
  const pic = loadPicture(store);
  const bright = $<HTMLInputElement>("brightness"), colour = $<HTMLSelectElement>("colour");
  bright.value = String(brightnessToSlider(pic.brightness));
  colour.value = pic.colour;
  const apply = () => {
    renderer.setPicture(pictureFor(pic));
    savePicture(store, pic);
  };
  renderer.setPicture(pictureFor(pic));
  bright.addEventListener("input", () => {
    pic.brightness = sliderToBrightness(bright.value);
    apply();
  });
  colour.addEventListener("change", () => {
    pic.colour = parseColour(colour.value);
    apply();
  });
  const introEl = $("intro");
  introEl.classList.add("glass");
  // In the notes' column, above them: the card sits below the match bar and a note never lands on it.
  $("msgs").prepend(introEl);
  const intro = new Intro(introEl);
  const labels = new WorldLabels($("world-labels"));
  // The HUD's panels as boxes, so a keep's label never draws over one (read a few times a second, not every frame).
  let panels: { left: number; top: number; right: number; bottom: number }[] = [];
  let panelsAt = -1e9;
  const hudBoxes = (now: number) => {
    if (now - panelsAt < 300) return panels;
    panelsAt = now;
    panels = [];
    for (const el of document.querySelectorAll<HTMLElement>(".top .glass, #matchbar, #watch-bar, #bridges, .weapon, .side, #guide, #coach, #lock-hint, #ride-hint")) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) panels.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
    }
    return panels;
  };
  return {
    start(m: Mode) {
      intro.start(introLines({ mode: m, level: AI_LEVELS[difficulty].name, friend: friendName, team: ME }));
      labels.start(m === "versus" || m === "online" || m === "guided");
    },
    frame(now: number, blocked: boolean) {
      const up = ready && mode !== null && !player.playing && !film.active;
      const menu = blocked || !$("help").hidden || estate.wheelOpen || !!photo || userPause || !!matchInfo?.result;
      intro.frame(now, { ready: up, dismiss: menu || !!charging || now < firedAt.until });
      const e = EMP[current];
      labels.frame(now, { ready: up, view, blocked: menu || !up, me: ME, floors: keepsShown, gun: e ? { x: e.x, z: e.z } : null, project: (x, y, z) => renderer.project(x, y, z), w: canvas.clientWidth, h: canvas.clientHeight, avoid: [intro.box(), ...hudBoxes(now)] });
    },
  };
})();
/** The pointer on the page (CSS pixels), for the eye in the overview. */
let pointerAt: { x: number; y: number } | null = null;
window.addEventListener("pointermove", (e) => (pointerAt = { x: e.clientX, y: e.clientY }));
/** What the battle sounds like: impacts by material, footfalls, clashes, shouting, the stream, crows. */
const soundscape = new Soundscape(sound, layout);
/** M3: the build wheel, gold coming in, notes and sounds of the plots. */
const estate = new Estate(renderer, sound, send, (text, ms) => showNote(text, ms), $);
// Track V: the steward's order line, voice and standing orders (src/steward). Everything goes through the page's own functions.
const steward = createSteward({
  $,
  canvas,
  available: () => ready && isMatch() && (showsNow().army || showsNow().build || showsNow().works) && !player.playing && !film.active && !photo && !!matchInfo && !matchInfo.result && !ride && !!$("menu").hidden && !!$("end").hidden && !!$("gone").hidden,
  view: () => (matchInfo && isMatch() ? buildView({ team: ME, nation: nations[ME], gold: matchInfo.gold[ME], plots: estate.ownPlots(), guns: EMP, mountDown: EMP.map((_, i) => (gunOut[gid(i) * 2] ?? 0) === 2), numbers: numbersNow(), own: EMP.map((_, i) => garrisons(i)), foundry: matchInfo.foundry[ME], barracks: matchInfo.barracks, repairs: matchInfo.repairs, order: matchInfo.order, route: matchInfo.route, riding: view === "sight" ? current : -1, standing: steward.standing(), powder: storeOf(matchInfo, ME), buttresses: matchInfo.buttresses?.[ME], hire: hireNow(matchInfo), roads: { hill: hillHere(), pay: !!matchInfo.road?.pay } }) : null),
  standingCtx: () => (matchInfo && isMatch() && !matchInfo.result ? { gateOpen: matchInfo.gateOpen[ME], gold: matchInfo.gold[ME], repairs: matchInfo.repairs, plots: estate.ownPlots(), powder: storeOf(matchInfo, ME), nation: nations[ME] } : null),
  act: stewardAct,
  note: (text, ms) => showNote(text, ms),
  answer: (text, bad) => {
    if (mode === null || mode === "watch" || front.page) return false;
    voice.say(/[.!?]$/.test(text) ? text : `${text}.`, { prio: 2, tone: bad ? "bad" : "info", key: text, again: 0 });
    return true;
  },
  closeBuild: () => estate.wheel.close(),
});
function stewardAct(i: MatchInput) {
  if (i.kind === "order") giveOrder(i.order);
  else if (i.kind === "route") setRoute(ownSide(i.route));
  else if (i.kind === "repair") toggleRepair(i.repair, i.on);
  else if (i.kind === "man") i.emplacement < 0 ? view !== "overview" && toggleOverview() : select(Math.max(0, EMP.findIndex((e) => e.id === i.emplacement)));
  else send({ t: "input", input: i });
}
/** A side's store of powder (3.3), or null: this match has none, or that nation (5.5). */
const storeOf = (info: MatchInfo | null, team: 0 | 1) => (nations[team]?.powder === false ? null : info?.powder?.[team] ?? null);
/** The minimap: both castles and both armies at a glance (the owner's ask: less reading, more seeing). */
const minimap = new Minimap($<HTMLCanvasElement>("minimap"));
/** M6: the threat strip over the minimap, and the group marks in the overview. */
const threat = new ThreatStrip($("threat"), $("mapbox"), roadsAcross);
const groupMarks = new OverviewMarks($("ovmarks"));
const mapNames = new MapNames($("ovmarks"));
/**
 * 3.2: your team's marks (chips on the command card, chalk in the sight and the overview, crosses on the minimap) and fire for effect.
 * A match carries the register in its report; the Practice range's comes with the frame.
 */
const markChips = new MarkChips($("marks-row"), $("chips"), (n) => orderSalvo(n));
const salvoKeys = new SalvoKeys();
const mortarBox = $<HTMLInputElement>("mortar-salvo");
const markHint = $<HTMLButtonElement>("markhint");
let practiceReg: RegisterInfo | null = null;
/** The marks last seen (made ticks by number), to say when a new one is made. */
let marksSeen = new Map<number, number>();
/** Whether the Marks header last showed a half typed order (so a key press redraws it at once). */
let salvoLineArmed = false;
/** Until when (ms) the gun tabs flash as guns fire on their own: a salvo was ordered. */
let salvoWatch = 0;
const regInfo = (): RegisterInfo | null => (isMatch() ? matchInfo : practiceReg);
/** The castles' sections as the worker last counted them (twice a second). */
let sectionShares: Uint8Array | null = null;
let mapFrame = 0;
/** The first-match guide: a checklist beside the field that ticks itself off as you play. */
const guide = new Guide($("guide"), $("guide-goal"), $("guide-steps"), $<HTMLButtonElement>("guide-hide"), $("guide-title"));
/** M6: the guided match's coach (its card, highlights and world marks); it only reads what the page knows. */
const coach = new Coach(
  { project: (x, y, z) => renderer.project(x, y, z), size: () => ({ w: canvas.clientWidth, h: canvas.clientHeight }), note: (t, ms) => showNote(t, ms), showEye: (castle, ms) => eyeHud.force(castle * 5, ms, performance.now()) },
  $,
);
guide.onMark = (s) => coach.did(s);
estate.onBuilt = () => noteBuilt();
/**
 * The purse: the sergeant spends the gold, and the captain says what it goes to first (march/purse.ts), unless he would
 * rather buy by hand: a switch in the settings, which brings back the ledger, the masons' orders and the household's.
 */
const purse = new Purse();
const byHandBox = $<HTMLInputElement>("by-hand");
const BY_HAND_KEY = "keepfall.byHand";
try {
  byHandBox.checked = localStorage.getItem(BY_HAND_KEY) === "1";
} catch {
  // private browsing: the sergeant spends it
}
byHandBox.addEventListener("change", () => {
  try {
    localStorage.setItem(BY_HAND_KEY, byHandBox.checked ? "1" : "0");
  } catch {
    // kept for the visit
  }
  if (estate.wheelOpen) estate.wheel.close();
  if (purseOn()) purseInputs(purse.choose(purse.line));
  needsOf();
});
/** 5.9: where the companies go until the captain says so himself. */
const lead = new Lead();
/** Do they go where the sergeant sends them? (In a battle with a hill, and not for a captain who does everything by hand.) */
const sergeantLeads = (): boolean => (mode === "versus" || mode === "online") && !siege && !duel && lead.on && purseOn() && !!matchInfo?.road?.hill;
function leadStep(info: MatchInfo) {
  if (!sergeantLeads() || info.result || player.playing) return;
  const route = lead.road({ hill: info.road!.hill, me: ME, route: info.route, tick: info.tick });
  if (route) sendRoute(route);
}
/** Is the gold the sergeant's to spend here? */
const purseOn = (): boolean => (mode === "versus" || mode === "siege" || mode === "online") && !byHandBox.checked && showsNow().build;
estate.mayOpen = () => !purseOn();
/** Does our castle send companies here (some sieges have none)? */
const sendsMen = (): boolean => !duel && (!siege || siege.rules.barracks[ME]);
/** 5.7: when we may hire again, and whether there is another giant to be had; null where our castle sends nobody. */
const hireNow = (info: MatchInfo): { wait: number; giant: boolean } | null => (sendsMen() ? { wait: info.hire.wait[ME], giant: info.hire.giant[ME] } : null);
estate.hireNow = hireNow;
const purseInputs = (list: MatchInput[]) => {
  for (const i of list) send({ t: "input", input: i });
};
let purseTick = -1;
function purseStep(info: MatchInfo) {
  if (!purseOn() || info.result || player.playing || info.tick === purseTick || !estate.known) return;
  if (info.tick < purseTick) purseTick = -1;
  if (info.tick - purseTick < 15) return;
  purseTick = info.tick;
  const v: PurseView = {
    gold: info.gold[ME],
    plots: estate.ownPlots(),
    guns: EMP,
    mountDown: EMP.map((_, i) => (gunOut[gid(i) * 2] ?? 0) === 2),
    foundry: info.foundry[ME],
    powder: storeOf(info, ME),
    buttresses: info.buttresses?.[ME] ?? null,
    men: sendsMen(),
    repairs: info.repairs,
    nation: nations[ME],
    hire: hireNow(info),
  };
  const { inputs, say } = purse.tick((info.tick * 1000) / 60, v);
  purseInputs(inputs);
  if (say) voice.say(say, { prio: 1, key: "purse-buy", again: 0 });
}
/** The captain says what the gold goes to first. */
function choosePurse(line: PurseLine) {
  if (!purseOn()) return;
  const same = line === purse.line;
  purseInputs(purse.choose(line));
  hints.use("purse");
  if (same) return;
  sound.ui("order");
  voice.say({ men: "Men first, then.", guns: nations[ME]?.powder === false ? "The engines first, then." : "Guns first, then.", walls: "The walls first, then." }[line], { prio: 1, tone: "info", key: "purse-line", again: 0 });
}
/** Sim frames are applied on a render clock a little behind the sim, and shells and stones are drawn between them. */
const timeline = new Timeline(layout);
/** Track S1: what happened that was worth showing, and the player's book of feats (see moments.ts, feats.ts). */
const moments = new Moments({
  get layout() {
    return layout;
  },
  clock: () => clock(),
  me: () => ME,
  gun: (emp) => {
    const e = ALL_EMP[emp];
    if (!e) return null;
    const slot = emp - BASE;
    return { team: slot >= 0 && slot < SLOTS ? ME : FOE, name: WEAPONS[e.weapon].name.toLowerCase(), x: e.x, y: e.y, z: e.z };
  },
});
const feats = new Feats({ me: 1, onFirsts: (list) => showFeatToast(list) });
moments.onMoment((m) => {
  if (mode !== "watch" && mode !== "show") feats.observe(m); // a replay earns no feats, nor does the title's battle
});
/**
 * Track S3: the last 40 s of frames with a keyframe of the renderer's world every 10 s, and the best moments copied out as clips
 * into a reel (see recorder.ts). It records in every mode; what plays where is S4's.
 */
const recorder = new Recorder({ capture: () => renderer.capture() });
moments.onMoment((m) => recorder.moment(m));
recorder.onClip((c) => {
  if (endFlow && !endFlow.clip && c.moment.kind === "lastBlow" && c.moment.tick === endFlow.tick) endFlow.clip = c;
});
/**
 * Track S2: a big moment in your own castle (a tower down, a breach, the gate
 * broken, a floor caved in, a shell among many of your men) that you are not
 * looking at opens the impact cam on it, so
 * you see what the enemy did while your eye is on the sight. The moment closes
 * once its stones settle, so the inset shows the ruin and its dust (replays,
 * S3 and S4, will show the fall itself).
 */
const MOMENT_CAM = { score: 150, reach: 34 };
moments.onMoment((m) => {
  if (m.score < MOMENT_CAM.score && m.kind !== "gateDown") return; // your gate broken is always worth seeing
  const home = ME === 0 ? 0 : -DIST;
  if (Math.abs(m.x) > MOMENT_CAM.reach || Math.abs(m.z - home) > MOMENT_CAM.reach) return;
  const p = renderer.project(m.x, m.y, m.z);
  if (p && p.x >= 0 && p.y >= 0 && p.x <= canvas.clientWidth && p.y <= canvas.clientHeight) return; // in view already
  openImpactCam({ x: m.x, y: m.y, z: m.z }, 0, "moment");
});
/**
 * The guns you ride: the Practice range's four, or in a match your castle's
 * eight emplacements (M3: empty slots fill in as you buy guns). A match also
 * has the enemy's, which fire on their own: ALL_EMP holds every one as the
 * worker last reported it (the player's first, the same objects as EMP).
 */
const ALL_EMP: Emplacement[] = MATCH_EMPLACEMENTS.map((e) => ({ ...e }));
let EMP: Emplacement[] = ASHWRIGHT_EMPLACEMENTS;
/** Slots the page keeps aim, zoom, trails and reloads for (the most any mode has). */
const SLOTS = ASHWRIGHT_SLOTS.length;
/**
 * M5: the team this page plays and the other one (team 1 holds the castle at
 * z = -DIST, team 0 the one at the origin), and the first match id of its
 * guns: the page keeps its own guns as slots 0 to 7 and speaks to the worker
 * in the match's emplacement ids (the guest online plays team 0, ids 8 to 15).
 */
let ME: 0 | 1 = 1;
let FOE: 0 | 1 = 0;
let BASE = 0;
/** Versus AI's difficulty (remembered). */
let difficulty: Difficulty = "knight";
try {
  const d = localStorage.getItem("keepfall.difficulty") as Difficulty | null;
  if (d && DIFFICULTIES.includes(d)) difficulty = d;
} catch {}
/** Online: who the friend is, as the lobby found them. */
let friendName = "";

const SPIN_NAMES = ["None", "Top", "Back", "Left", "Right"];
const MOUSE_RAD_PER_PX = 0.0016;
/** The player's own mouse speed (Controls panel), a factor on MOUSE_RAD_PER_PX. */
let mouseSpeed = 1;
try {
  const v = Number(localStorage.getItem("keepfall.mouseSpeed"));
  if (v >= 0.4 && v <= 2.5) mouseSpeed = v;
} catch {}
const SEED = 7;
const MINIONS = 12;
if (location.hash.includes("fixed")) send({ t: "manual" });
const MORTAR = WEAPONS.mortar;
const SHELL_G = G * MORTAR.projectile.gravity;
/**
 * Test clock (#fixed in the address): every rendered frame is 1/30 s of game
 * time and the sim steps in lockstep with the page, so a slow headless browser
 * shows exactly what a player sees at full speed.
 */
const FIXED = location.hash.includes("fixed");
/** The mode being played (null while the start menu is up). #practice or #versus in the address skips the menu (tests use #fixed: the Practice range). */
let mode: Mode | null = null;
/** In a match (against the AI or a friend), not the Practice range. */
const isMatch = () => mode === "versus" || mode === "online" || mode === "guided" || mode === "watch" || mode === "siege";
/** In a match you play: a replay (S6) is looked at, never played. */
const playing = () => isMatch() && mode !== "watch";
/** A gun slot's match id, and its reload in ticks. */
const gid = (i: number) => EMP[i]?.id ?? i;
const rl = (i: number) => (harpoonAt(i) ? readyOf(i).left : reload[gid(i)] ?? 0);
/** 5.5: a harpoon is not ready while its rope is out, whatever its own reload says: the next dart is laid once the rope is home. (`newest`: the rows of the last report; and the ropes that want splicing: true where they were wound until they parted, false where somebody cut them.) */
const harpoonAt = (i: number): boolean => !!EMP[i] && !EMP[i].empty && isLine(EMP[i].weapon);
let newest: { lines: Float32Array; lineCount: number } = { lines: new Float32Array(0), lineCount: 0 };
const parted = new Map<number, boolean>();
const readyOf = (i: number): Ready => {
  const e = EMP[i], r = ropeOf(newest.lines, newest.lineCount, gid(i));
  return readyIn(r, r ? Math.hypot(r.x - e.x, r.y - e.y, r.z - e.z) : 0, reload[gid(i)] ?? 0, weaponOf(e).reload, parted.has(gid(i)), e.upgrade && UPGRADES[e.upgrade].runs);
};
const hashMode: Mode | null = location.hash.includes("siege=") ? "siege" : location.hash.includes("guided") ? "guided" : location.hash.includes("versus") || location.hash.includes("duel") ? "versus" : location.hash.includes("practice") || FIXED ? "practice" : null;
// #versus=squire (or knight, warlord) picks the difficulty too.
for (const d of ["squire", "knight", "warlord"] as const) if (location.hash.includes(`versus=${d}`)) difficulty = d;
/** The match as the worker last reported it (Versus AI only). */
let matchInfo: MatchInfo | null = null;
/** Test only: fields laid over every match report (a test sets the tutor's stage, a storm, a result). */
let matchPatch: Partial<MatchInfo> | null = null;
let endShownFor = -1;
/** The quality pass: the AI level this match was started at (the menu's level buttons can change `difficulty` mid match). */
let matchLevel: Difficulty = "knight";
let endTimer: ReturnType<typeof setTimeout> | undefined;
/**
 * S4: a match ended against the AI by a blow (the keep, the courtyard): the end screen waits while the world settles in front of
 * the player, then the last blow's clip plays, then the end screen opens. `clip` is the lastBlow clip once the recorder has closed it.
 */
let endFlow: { tick: number; at: number; clip: Clip | null } | null = null;
/** S4: the worker is held for a replay (X): the match waits, then goes on. */
let replayHold = false;
/** Test clock: freeze game time as a replay's clip tick reaches each of these (ascending). */
let replayFreezeAt: number[] = [];
/** Test only: after each replay, which renderer parts differ between the world as it stood before it and right after it (null: not checked). */
let replayDiff: string[] | null = null;
let replayCheck = false;
/** S5 test hooks: a busy wait at the start of every page frame (ms), and freeze the test clock once the film has run this many seconds. */
let slowMs = 0;
let filmFreezeAt: number | null = null;
/** S5 test hooks: skip the renderer's draw while a clip plays (the picture is junk, the timing of the fast path is real), and a trim for the film's sound (ms). */
let skipRender = false;
let audioTrim = 0;
/** Can each bridge still be crossed (layout order), and is the walk overlay on. */
let bridgesOpen: boolean[] = layout.bridges.map(() => true);
let navOn = false;
let vclock = 0;
let frames = 0;
/** Test clock only: hold game time still (for a screenshot). */
let frozen = false;
const clock = () => (FIXED ? vclock : performance.now());
// The impact cam (impactCam.ts) asks the renderer where masonry and ground are, on the page's own clock.
setImpactClock(clock);
setImpactDeps({
  groundAt: (x, z) => renderer.groundAt(x, z),
  sightBlocked: (ax, ay, az, bx, by, bz) => renderer.sightBlocked(ax, ay, az, bx, by, bz),
  castPath: (path) => renderer.castPath(path),
});

// ---- state ------------------------------------------------------------------
let current = 0;
// Per slot (eight, the most a mode has): the aim, where the player wants it, the zoom.
const aims: AimState[] = ASHWRIGHT_SLOTS.map((e) => restAim(e, WEAPONS[e.weapon]));
/** Where the player wants the weapon to point; the weapon turns towards it at its own rate. */
const wanted: AimState[] = aims.map((a) => ({ ...a }));
/** How wide a gun's view opens: closer on a phone held sideways, whose picture is a wide strip a few centimetres high. */
const openFov = (w: { fov: readonly [number, number] | readonly number[] }) => w.fov[1] * (innerHeight < 520 && innerWidth > innerHeight ? 0.6 : 0.8);
const fov: number[] = ASHWRIGHT_SLOTS.map((e) => openFov(WEAPONS[e.weapon]));
let fuseTicks = 0; // mortar: 0 means burst on impact
/**
 * Aim help: by eye (the standard: the marks on the sight, and where your last
 * shot fell), the first part of the flight with your last shot's trail for a
 * while, or the whole predicted flight with the landing ring (easy, and the gun
 * holds its aim).
 */
let aimHelp: AimHelp = "eye";
/** The help in force: the guided match teaches with the first part of the flight whatever is chosen, unless that is the whole of it. */
const helpNow = (): AimHelp => (mode === "guided" && aimHelp === "eye" ? "partial" : aimHelp);
/** Slow motion when a followed shot lands or a ridden shell bursts (off: the physics plays in real time). */
let slowMo = false;
/** Shot camera per emplacement: on for the mortar (ride the shell), off for the others. */
let shotCam: boolean[] = [...ASHWRIGHT_SLOTS.map((e) => e.weapon === "mortar" || e.weapon === "trebuchet"), false];
/** (5.5: a harpoon has one of its own, off: it stands where others have a trebuchet, and the rope is best seen going out from behind it.) */
const camOf = (slot: number): number => (harpoonAt(slot) ? SLOTS : slot);
try {
  aimHelp = parseAimHelp(localStorage.getItem("keepfall.aimHelp3"));
  slowMo = localStorage.getItem("keepfall.slowmo") === "1";
  const saved = localStorage.getItem("keepfall.shotCam");
  if (saved && saved.length >= 4) [...saved].slice(0, SLOTS + 1).forEach((c, i) => (shotCam[i] = c === "1"));
} catch {}
/** Seconds the current shot is predicted to fly before it lands or bursts. */
let flightSeconds = 0;
/** What the current shot is predicted to hit (full aim help). */
let aimHit: PathHit | null = null;
let spin: Spin = Spin.None;
let view: "sight" | "overview" = "sight";
let reload: number[] = ASHWRIGHT_SLOTS.map(() => 0);
/** After M5: every emplacement's gun as the worker last reported it: [state (0 up), ticks left] each (protocol's frame `out`). */
let gunOut: Int16Array = new Int16Array(0);
/** A gun the garrison serves by itself (your nation's: the swivel that looks after the gate): no number, no place on the rail, nothing for you to look after. */
const garrisons = (i: number): boolean => nations[ME]?.garrison.includes(i) === true;
/** Is there a hill with a gun on it to be had here (whoever has it now)? */
const hillHere = (): boolean => isMatch() && !!matchInfo?.road?.hill;
/** The place the next gun would be bought for (-1: none to be had: he spends the gold himself, or you have as many as there are). */
const nextPlace = (): number => (purseOn() || !showsNow().build || EMP.filter((e, i) => !e.empty && i !== HILL_SLOT && i !== GIANT_SLOT).length >= GUNS_MOST ? -1 : EMP.findIndex((e) => e.empty && (e.allowed?.length ?? 0) > 0));
/** Which of your places hold a gun, or are the next to be given one, and the hill's, which can be taken (for the numbers they answer to: march/rack.ts). */
const placesNow = (): boolean[] => EMP.map((e, i) => !garrisons(i) && (!e.empty || (i === HILL_SLOT && hillHere()) || i === nextPlace()));
/** The number each of them answers to (0: none). */
const numbersNow = (): number[] => {
  const open = placesNow();
  return EMP.map((_, i) => (open[i] ? numberOf(i, open) : 0));
};
const isOut = (i: number) => (gunOut[gid(i) * 2] ?? 0) > 0 && !EMP[i]?.empty;
let wind = { x: 0, z: 0 };
let ready = false;
let paused = false;
const trails: Array<Float32Array | null> = ASHWRIGHT_SLOTS.map(() => null);
const recording = new Map<number, { emp: number; pts: number[] }>(); // shot id -> trail
const landing: Array<{ x: number; y: number; z: number; tick: number } | null> = ASHWRIGHT_SLOTS.map(() => null);
/** When (page clock, ms) each slot's last shot came down: with the standard aim help its trail and mark go a while after. */
const marksAt: number[] = ASHWRIGHT_SLOTS.map(() => -1e9);
/** The shot camera behind a ball: where the ball is and how it goes; once it is down (`until`), the place it struck, and the camera left to itself. */
interface Follow {
  id: number;
  started: number;
  lastX: number;
  lastY: number;
  lastZ: number;
  vx: number;
  vy: number;
  vz: number;
  until: number;
  at: Place;
  look: Place;
  glide: Glide | null;
}
let follow: Follow | null = null;
/** How far the mouse has gone since the shot camera left the gun (px): enough of it, and he has his gun back (shotCam.ts). */
let watchMoved = 0;
let slowUntil = 0;
/** Sim and effects speed (slow motion around impacts). */
let timeScale = 1;
/** Camera shake after a burst: when, and how hard (0..1, by distance). Render only. */
let shake: { at: number; s: number; long?: boolean } = { at: -1e9, s: 0 };
let lastFrameTick = 0;
let stats = { stepMs: 0, stepPeak: 0, down: 0, standing: 0, awake: 0 };

/**
 * The mortar's spotter (after M5; the owner found the top-down observer weird):
 * a view from over the keep, looking along the mortar's bearing as far out as
 * you look (look close and the spotter steps onto the front wall). The charge
 * sets the range: a ring slides along the ground to where the shell would come
 * down in still air while it goes in.
 */
const spot = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, primed: false };
/** How far along the ground each slot's spotter looks (m): mouse up or W looks farther. */
const lookD: number[] = ASHWRIGHT_SLOTS.map(() => 110);
/** The range the ring shows now (m), while the charge goes in. */
let chargeRange = 0;

/** Riding a mortar shell: chase it up and over, stop short of the target, watch the burst in slow motion. */
interface Ride {
  id: number;
  emp: number;
  started: number;
  /** Latest shell state from the sim, and when it arrived. */
  sx: number;
  sy: number;
  sz: number;
  vx: number;
  vy: number;
  vz: number;
  seenAt: number;
  alive: boolean;
  lostAt: number;
  /** Predicted impact and seconds to it (sim time), refreshed in flight. */
  ix: number;
  iy: number;
  iz: number;
  tImpact: number;
  /** The camera's offset from the shell while it follows (eased), and the camera itself: eye and the point it looks at. */
  ox: number;
  oy: number;
  oz: number;
  eye: Glide;
  lx: number;
  ly: number;
  lz: number;
  hold: boolean;
  boomAt: number;
  bx: number;
  by: number;
  bz: number;
}
let ride: Ride | null = null;

/**
 * What your last shot did (after M5, for every shot you fire by hand; a
 * burst's only before): enemies knocked down from the moment a ball, chain or
 * grapeshot leaves the muzzle (a chain shot mows men before it first touches
 * anything) or a shell bursts, stones near where it came down that started
 * moving (or turned to dust), and enemy guns it knocked out; shown a moment
 * after it comes down. One shot's tally is open at a time: firing again shows
 * the open one, so nothing is counted twice.
 */
let everMoved = new Uint8Array(layout.stones.length);
interface Tally {
  /** The shot and the gun (its match id) that fired it. */
  shot: number;
  emp: number;
  until: number;
  stones: number;
  down0: number;
  guns: number;
  /** 3.6: the enemy's crew and keepers, masons and powder boys it knocked down (none of them are in the men down). */
  crew: number;
  masons: number;
  boys: number;
  /** Where it came down, once it has (stones within r of it count). */
  x: number;
  y: number;
  z: number;
  r: number;
  landed: boolean;
}
let tally: Tally | null = null;
/** Your shells in flight (by hand): shot id -> the gun and where it was last seen (its burst opens its tally). */
const myShells = new Map<number, { emp: number; x: number; y: number; z: number }>();
/** Enemies down as of the frame before the one being applied: the other side's fallen in a match, everyone down on the Practice range. */
const foesDown = () => (isMatch() ? lastFoes : lastDown);
/** The hit mark at the sight: your shot told (one flash per shot and kind, at most one each 120 ms). */
const hitGate = new HitGate(() => performance.now());
function hitMark(kind: HitKind, shot: number | null = tally ? tally.shot : null) {
  if (view !== "sight" || player.playing || film.active || photo || mode === null || mode === "watch") return;
  if (hitGate.take(kind, shot)) flashHit($("hitmark"), kind);
}
/** 5.4: what a giant does is felt where you stand: each step a little, a knee more, and all of him most. Your own shot at one of theirs is told at the sight. */
function giantFelt(f: FrameData, id: number, what: number, c: number, d: number, now: number, ear: { x: number; z: number }) {
  const news = what & 31;
  if (news === GiantNews.Struck) {
    const at = giantPart(f, id, what >> 5);
    if (at && at.team !== ME && tally && !tally.landed && c > 4) hitMark("keep");
    return;
  }
  const most = news === GiantNews.Step ? 0.34 : news === GiantNews.Knee ? 0.6 : news === GiantNews.Falls || news === GiantNews.Lies ? 1 : 0;
  if (!most) return;
  const s = most * (1 - Math.hypot(c - ear.x, d - ear.z) / (news === GiantNews.Step ? 75 : 170));
  // (A step never cuts short what shakes harder.)
  if (s > 0.02 && s > shake.s * Math.exp(-(now - shake.at) / (shake.long ? 800 : 220))) shake = { at: now, s, long: news === GiantNews.Lies };
}
/** Open a shot's tally (the open one, if any, is shown first). */
function openTally(shot: number, emp: number, x: number, y: number, z: number, landed: boolean, ms: number, r: number) {
  if (tally) showTally();
  tally = { shot, emp, until: clock() + ms, stones: 0, down0: foesDown(), guns: 0, crew: 0, masons: 0, boys: 0, x, y, z, r, landed };
}
/** Minions down as of the frame before the one being applied (a burst's own knockdowns count for it). */
let lastDown = 0;
/** Minions down as of each frame not yet applied, by tick. */
const downAt = new Map<number, number>();
/** The same for the other side's fallen in a match (the match's info runs ahead of the frame being shown). */
let lastFoes = 0;
const foesAt = new Map<number, number>();
let rendererReady = false;
/** Where in a mason's stroke the mallet strikes (ticks since the stroke began; the renderer's swing matches). */
const MALLET_HIT = 14;
const malletAct = new Map<number, number>();
let laidSounds = 0, clearSounds = 0, cracks = 0;
/** The match as it went, for the end screen: a line per moment that mattered, with the clock. */
let matchLog: Array<{ tick: number; text: string; bad: boolean }> = [];

// ---- worker -------------------------------------------------------------------
/** The number of the world the page wants (startMode bumps it): messages from any other are an old world's, and dropped. */
let gen = 0;
worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const m = e.data;
  if (m.t !== "error" && m.gen !== gen) return;
  if (m.t === "ready") {
    renderer.applyTerrain([m.terrain]);
    standHarpoons();
    ready = true;
    if (rendererReady) $("loading").hidden = true;
    if (navOn) send({ t: "nav", on: true });
    return;
  }
  if (m.t === "error") {
    showError(m.message);
    return;
  }
  if (m.t === "net") {
    online.fromWorker(m.state, m.waiting, m.desync);
    return;
  }
  if (m.t === "log") {
    logWaiters.shift()?.(m.text);
    return;
  }
  if (m.t === "watchEnd") {
    lastWatchEnd = { tick: m.tick, hash: m.hash, ok: m.ok };
    watch.end(m.ok);
    return;
  }
  if (m.t === "frame") {
    if (m.match) watch.frame(m.match.tick, m.stepMs);
    const was = rl(current);
    reload = m.reload;
    newest = m.frame;
    onGunsOut(m.out);
    // A shot sent but not fired in the match yet (online it waits out the input delay): the gun stays reloading, no "loaded" clack.
    if (firePending.size) {
      const now = performance.now();
      for (const [g, until] of firePending) {
        if (reload[g] > 0 || now > until) firePending.delete(g);
        else if (ALL_EMP[g]) reload[g] = weaponOf(ALL_EMP[g]).reload;
      }
    }
    renderer.setReloads(reload);
    soundscape.reload(EMP[current].weapon, rl(current), WEAPONS[EMP[current].weapon].reload, view === "sight" && mode !== null);
    if (was > 0 && rl(current) === 0) {
      soundscape.ready(EMP[current].weapon);
      flashLoaded();
    }
    stats = { stepMs: m.stepMs, stepPeak: m.stepPeak, down: m.down, standing: m.standing, awake: m.awake };
    downAt.set(m.frame.tick, m.down);
    if (m.match) foesAt.set(m.frame.tick, m.match.fallen[FOE]);
    recorder.note(m.frame, frameExtras(m));
    timeline.push(m.frame);
    const reported = m.match ? m.match.structures : m.structures;
    if (reported) eyeHud.structures(reported);
    if (m.match) {
      if (mode === "show") onShow(m.match);
      else onMatch(matchPatch ? { ...m.match, ...matchPatch } : m.match);
    }
    worldShown();
    practiceReg = m.reg;
    syncRegister();
    if (m.bridges) onBridges(m.bridges);
    if (m.sections) sectionShares = m.sections;
    if (m.nav) renderer.updateNav(m.nav.kind, m.nav.floor);
  }
};
worker.onerror = (e) => showError(e.message || "The simulation worker failed to start.");

/** 3.7: what a frame says of fire, in the sergeant's words. (A replay of the last moments is not news.) */
function fireNews(f: FrameData) {
  if (mode === null || mode === "show" || mode === "watch" || matchInfo?.result) return;
  const masons = isMatch() && (matchInfo?.masons[ME].up ?? 0) > 0;
  for (const n of fires.frame(f, ME, masons)) {
    // In a siege that is about burning them, their fire is no news after the first.
    if (siege?.rules.goal.kind === "burn" && n.tone === "good" && (matchInfo?.siege?.done ?? 0) > 0) continue;
    voice.say(n.text, { prio: n.prio, tone: n.tone, key: n.key });
    if (isMatch() && n.prio === 3) logMoment(n.text, n.tone === "bad", f.tick);
  }
  for (const n of bloods.frame(f, ME)) if (isMatch() && goreLevel() === 2) voice.say(n.text, { prio: n.prio, tone: n.tone, key: n.key, again: 1e9 });
  if (isMatch()) for (const n of smokes.frame(f, ME, (e) => (ALL_EMP[e]?.z < MID_Z ? 1 : 0), !!matchInfo?.blind)) voice.say(n.text, { prio: n.prio, tone: n.tone, key: n.key, again: n.again });
  if (isMatch()) {
    payWatch.frame(f, ME, sergeantLeads());
    tallWatch.frame(f, ME);
    ropeWatch.frame(f, ME);
  }
}

/** What the page knows with a frame that the frame does not carry (for the recorder): barrels, guns out, the storm rings, bridges, arms. */
function frameExtras(m: Extract<FromWorker, { t: "frame" }>): FrameExtras {
  const info = m.match;
  let storm: FrameExtras["storm"] = null;
  if (info) {
    const live = (c: number) => (info.attackers[c] > info.defenders[c] && info.attackers[c] >= 2 ? 1 : 0);
    storm = [info.storm[0] / info.stormHold, live(0), info.storm[1] / info.stormHold, live(1)];
  }
  return { guns: info ? info.guns : null, out: m.out, storm, bridges: m.bridges, arms: info ? info.arms : null, reload: Int16Array.from(m.reload) };
}

function onFrame(f: FrameData) {
  const now = clock();
  moments.frame(f);
  wind = { x: f.windX, z: f.windZ };
  lastFrameTick = f.tick;
  coach.onFrame(f);
  const ear = renderer.listener();
  let impacts = 0;
  for (let k = 0; k < f.eventCount; k++) {
    const o = k * EVENT_STRIDE;
    const kind = f.events[o];
    const a = f.events[o + 1], b = f.events[o + 2], c = f.events[o + 3], d = f.events[o + 4];
    if (kind === EventKind.Muzzle) {
      // c is 1 for a shot from a gun nobody mans: heard where it is, never your trail or your shot camera.
      const emp = a, id = b, auto = c === 1;
      const e = ALL_EMP[emp];
      // Your own gun slot (the match id less your first one), or out of range for the other side's.
      const slot = emp - BASE;
      const yours = slot >= 0 && slot < EMP.length;
      parted.delete(emp);
      if (e) sound.fire(e.weapon, e.x, e.y, e.z, yours && slot === current && !auto && !throws(e.weapon));
      // 5.9: the great gun shakes the valley, whoever fires it.
      if (e && isGreat(e.weapon)) shake = { at: now, s: Math.max(0.12, Math.min(0.85, 1 - Math.hypot(e.x - ear.x, e.y - ear.y, e.z - ear.z) / 130)) };
      // A salvo: each gun's tab flashes as its gun fires.
      if (auto && yours && now < salvoWatch) flashTab(slot);
      if (!auto && yours && e) {
        startKnock(slot, now);
        guide.mark(e.weapon === "longGun" ? "fire" : e.weapon === "mortar" ? "mortar" : "others");
        recording.set(id, { emp: slot, pts: [] });
        if (e.weapon === "mortar") myShells.set(id, { emp, x: e.x, y: e.y, z: e.z });
        else openTally(id, emp, e.x, e.y, e.z, false, throws(e.weapon) ? 9000 : 6000, 9);
        const camOnShot = shotCam[camOf(slot)] && slot === current && e.weapon !== "catapult" && e.weapon !== "giant";
        if (camOnShot) {
          if (e.weapon === "mortar" || e.weapon === "trebuchet") startRide(id, slot, now);
          else startFollow(id, now);
        } else if (e.weapon !== "swivel" && e.weapon !== "catapult" && e.weapon !== "giant") {
          // The impact cam: a shot you fired by hand, when the main view is not already on it (the ride, the shot camera).
          const w = weaponOf(e);
          shotFired(id, emp, { x: e.x, z: e.z }, flightCoef(w.projectile), e.weapon === "longGun" ? spinVector(aims[slot].yaw, spin, w.spinRate) : null);
        }
      }
    } else if (kind === EventKind.Pin) {
      // Phase 5: an engine's pin is out: what it throws comes a moment later, with a Muzzle event of its own.
      const e = ALL_EMP[a];
      if (e && isEngine(e.weapon)) sound.pin(e.weapon, e.x, engineFloor(a - BASE) + 3, e.z);
      if (c !== 1 && a - BASE === current) guide.mark("others");
    } else if (kind === EventKind.Heap) {
      // Phase 5: a great stone has been fetched: onto somebody's heap, or it lies in the stream (no engine), or was dug up (nowhere).
      const yours = a >= BASE && a < BASE + SLOTS, dug = !c && !d;
      if (!dug) sound.thud(c, renderer.groundAt(c, d), d, 0.5);
      if (yours && !dug) heap.gave++;
      heap.just = a < 0 ? "stream" : !yours ? (dug ? heap.just : "theirs") : dug ? "dug" : "ours";
    } else if (kind === EventKind.Explosion) {
      pacer.burst(now);
      if (ride && !ride.boomAt && Math.hypot(a - ride.sx, b - ride.sy, c - ride.sz) < 12) {
        ride.boomAt = now;
        ride.bx = a;
        ride.by = b;
        ride.bz = c;
        ride.hold = true;
        if (slowMo) setSlow(0.3);
      }
      const dist = Math.hypot(a - ear.x, b - ear.y, c - ear.z);
      shake = { at: now, s: Math.max(0.08, Math.min(1, 1.25 - dist / 110)) };
      // One of your shells bursting: what it does is tallied (others' bursts are not yours to count).
      for (const [id, p] of myShells) {
        if (Math.hypot(a - p.x, b - p.y, c - p.z) > 14) continue;
        myShells.delete(id);
        openTally(id, p.emp, a, b, c, true, 4200, d * 2.4);
        break;
      }
      shotBurst(a, b, c);
      sound.explosion(a, b, c, d, timeScale);
    } else if (kind === EventKind.Landed) {
      if (a >= 0) shotLanded(a, b, c, d);
      const landed = ALL_EMP[a >= 0 ? a : -a - 1]?.weapon;
      if (landed && heavyStone(landed)) {
        // Two tonnes coming down is felt wherever you stand; riding it, the camera stops here to see what it does.
        shake = { at: now, s: Math.max(0.1, Math.min(0.9, 1.1 - Math.hypot(b - ear.x, c - ear.y, d - ear.z) / 120)) };
        if (ride && !ride.boomAt && a >= 0 && a === gid(ride.emp)) Object.assign(ride, { boomAt: now, bx: b, by: c, bz: d, hold: true });
      }
      if (a >= 0 && a - BASE >= 0 && a - BASE < EMP.length) {
        landing[a - BASE] = { x: b, y: c, z: d, tick: f.tick }; // (an unmanned shot's is -(id + 1))
        noteFall(a - BASE, b, c, d);
        marksAt[a - BASE] = now;
        // Your ball, chain or grapeshot came down: its tally closes a moment later, counting the stones around here.
        if (tally && !tally.landed && tally.emp === a) Object.assign(tally, { x: b, y: c, z: d, landed: true, until: clock() + 2600 });
      }
      soundscape.landed(b, c, d, ALL_EMP[a >= 0 ? a : -a - 1]?.weapon ?? null);
    } else if (kind === EventKind.Impact) {
      soundscape.impact(a, b, c, d, impacts++ < 3);
    } else if (kind === EventKind.Blood) {
      // The cries, falls and thuds of men struck are the soundscape's (frame).
    } else if (kind === EventKind.Laid) {
      // Masons put a piece back: it rises on the hoist and settles (the renderer), then the sound of it bedding in.
      const s = layout.stones[a | 0];
      if (s) {
        everMoved[s.id] = 0;
        if (laidSounds++ < 3) sound.stoneSet(s.x, s.y, s.z, s.part === "gate" ? 2 : s.part === "storey" ? 1 : 0, LAY_SECONDS);
      }
    } else if (kind === EventKind.GangStart || kind === EventKind.Relaid) {
      // Bridge gangs: a is the layout's bridge, b the team. Yours start (and pay) and finish; the enemy's finishing is worth knowing too.
      if (a >= 0 && a < layout.bridges.length && mode !== null) {
        const mine = b === ME;
        if (kind === EventKind.GangStart) {
          if (mine) showNote(`Bridge gang sent to the ${roadName(a).toLowerCase()} bridge (${REGISTER.gangCost} gold)`, 3000);
        } else {
          showNote(mine ? `${roadName(a)} bridge relaid` : `They relaid the ${roadName(a).toLowerCase()} bridge`, 3500);
          logMoment(mine ? `Your gang relaid the ${roadName(a).toLowerCase()} bridge` : `The enemy relaid the ${roadName(a).toLowerCase()} bridge`, !mine);
        }
      }
    } else if (kind === EventKind.Cleared) {
      if (clearSounds++ < 2) sound.scrape(b, Math.max(0.3, c), d);
    } else if (kind === EventKind.Ladder) {
      soundscape.ladder(f, a, b, c, d);
    } else if (kind === EventKind.Raised && a >= 0 && a < everMoved.length) {
      everMoved[a] = 0; // M3: a building's piece back up: its next fall counts again
    } else if (kind === EventKind.GunOut) {
      gunKnockedOut(a, b, c);
    } else if (kind === EventKind.GunBack) {
      gunBack(a, c === 1);
    } else if (kind === EventKind.HouseholdDown || kind === EventKind.HouseholdUp || kind === EventKind.Reserve) {
      householdEvent(kind, a, b, c, d, f.tick);
    } else if (kind === EventKind.MagazineBlew || kind === EventKind.MillBlew || kind === EventKind.Hoist || kind === EventKind.Boxed || kind === EventKind.KegBurst) {
      powderEvent(kind, a, b, c, d, true);
    } else if (kind === EventKind.Cracked) {
      // M5: a shell cracked a keep floor board that held: timber splitting (the renderer throws splinters).
      if (cracks++ < 2) sound.woodHit(b, c, d, 0.8);
    } else if (kind >= EventKind.Strain && kind <= EventKind.Released) {
      structureEvent(kind, a, c, d, true);
      if (kind === EventKind.Topple) ropeTopples(a, now);
    } else if (kind === EventKind.Giant) giantFelt(f, a, b, c, d, now, ear);
    else if (kind === EventKind.Line) ropeNews(a, b & 7, b >> 3, c, d, now);
    else if (kind === EventKind.Skip) skips++;
  }
  laidSounds = clearSounds = cracks = 0;
  fireNews(f);
  // Masons at work: a mallet stroke whenever one comes down (act counts ticks since each stroke began).
  let strokes = 0;
  for (let i = 0; i < f.minionCount; i++) {
    const o = i * MINION_STRIDE;
    if (f.minions[o + 9] !== 1 || f.minions[o + 7] !== 4) continue;
    const id = f.minions[o] | 0, act = f.minions[o + 8];
    const was = malletAct.get(id) ?? 0;
    malletAct.set(id, act);
    if (was < MALLET_HIT && act >= MALLET_HIT && strokes++ < 3) sound.mallet(f.minions[o + 1], f.minions[o + 2] + 1, f.minions[o + 3], id);
  }
  // M3: the plots' notes and sounds, muskets and kegs heard.
  estate.onFrame(f, now);
  // Stones moving for the first time near your shot count towards its tally.
  for (let i = 0; i < f.stoneCount; i++) {
    const id = f.stones[i * 8] | 0;
    if (id >= 0 && id < everMoved.length && !everMoved[id]) {
      everMoved[id] = 1;
      const st = layout.stones[id];
      if (tally && tally.landed && Math.hypot(st.x - tally.x, st.y - tally.y, st.z - tally.z) < tally.r) {
        tally.stones++;
        hitMark("stone");
      }
    }
  }
  if (tally && foesDown() > tally.down0) hitMark("man");
  if (tally && now > tally.until) showTally();
  flushHouseholdNotes(f.tick);
  // Where loose masonry is moving, for the rumble and clatter.
  if (f.stoneCount > 0) {
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (let i = 0; i < f.stoneCount; i++) {
      const o = i * 8;
      if (f.stones[o + 2] < -100) continue; // shattered
      sx += f.stones[o + 1];
      sy += f.stones[o + 2];
      sz += f.stones[o + 3];
      n++;
    }
    if (n) {
      const r = sound.rubble, k = Math.min(1, n / 20);
      r.x += (sx / n - r.x) * k;
      r.y += (sy / n - r.y) * k;
      r.z += (sz / n - r.z) * k;
    }
  }
  // Record every live shot's first ball for its ghost trail; follow the chosen one; voices for shells and chains.
  const seen = new Set<number>();
  for (let i = 0; i < f.projectileCount; i++) {
    const o = i * PROJECTILE_STRIDE;
    const kind = f.projectiles[o];
    const id = f.projectiles[o + 1];
    if (seen.has(id)) continue;
    seen.add(id);
    const x = f.projectiles[o + 2], y = f.projectiles[o + 3], z = f.projectiles[o + 4];
    const vx = f.projectiles[o + 6], vy = f.projectiles[o + 7], vz = f.projectiles[o + 8];
    shotSeen(id, x, y, z, vx, vy, vz, wind, timeScale);
    const rec = recording.get(id);
    if (rec && rec.pts.length < 3 * 600) rec.pts.push(x, y, z);
    const shell = myShells.get(id);
    if (shell) {
      shell.x = x;
      shell.y = y;
      shell.z = z;
    }
    if (follow && follow.id === id) {
      follow.lastX = x;
      follow.lastY = y;
      follow.lastZ = z;
      follow.vx = vx;
      follow.vy = vy;
      follow.vz = vz;
    }
    if (ride && ride.id === id) {
      ride.sx = x;
      ride.sy = y;
      ride.sz = z;
      ride.vx = vx;
      ride.vy = vy;
      ride.vz = vz;
      ride.seenAt = now;
      ride.alive = true;
    }
    if (kind === ProjectileKind.Shell || kind === ProjectileKind.Fire || kind === ProjectileKind.Smoke) {
      // Seconds until it comes down: from the ride's prediction, else from its height and fall.
      const t = ride && ride.id === id && !ride.hold ? ride.tImpact : (vy + Math.sqrt(Math.max(0, vy * vy + 2 * SHELL_G * Math.max(0, y)))) / SHELL_G;
      sound.shell(id, x, y, z, vx, vy, vz, t);
    } else if (kind === ProjectileKind.Chain) {
      sound.chain(id, x, y, z);
    }
  }
  sound.endUnseen();
  shotsGone(seen);
  for (const [id, rec] of recording) {
    if (seen.has(id)) continue;
    if (rec.pts.length >= 6) {
      trails[rec.emp] = new Float32Array(rec.pts);
      marksAt[rec.emp] = Math.max(marksAt[rec.emp], now);
    }
    recording.delete(id);
  }
  for (const id of myShells.keys()) if (!seen.has(id)) myShells.delete(id);
  if (ride && ride.alive && !seen.has(ride.id)) {
    ride.alive = false;
    ride.lostAt = now;
  }
  // The shot camera (other weapons): slow down when the followed shot lands, then hand back.
  if (follow) {
    const at = landedNow(f);
    if (!follow.until && (!seen.has(follow.id) || at)) {
      follow.until = now + (slowMo ? LOOKS.ball + 700 : LOOKS.ball);
      follow.at = at ?? { x: follow.lastX, y: follow.lastY, z: follow.lastZ };
      if (slowMo) {
        slowUntil = now + 900;
        setSlow(0.25);
      }
    }
  }
  lastDown = downAt.get(f.tick) ?? stats.down;
  downAt.delete(f.tick);
  lastFoes = foesAt.get(f.tick) ?? lastFoes;
  foesAt.delete(f.tick);
  soundscape.frame(f, ear);
  lastApplied = f;
  for (let k = 0; k < f.eventCount; k++) if (f.events[k * EVENT_STRIDE] === EventKind.Keg) groupMarks.kegSet(f.events[k * EVENT_STRIDE + 1] | 0);
  groupMarks.update(f.minions, f.minionCount, f.tick, f.giants, f.giantCount);
  renderer.applyFrame(f);
  recorder.frame(f);
}
/** The last frame applied (the screenshot tools read figures and ladders from it). */
let lastApplied: FrameData | null = null;

function showTally() {
  if (!tally) return;
  const down = Math.max(0, foesDown() - tally.down0);
  const parts: string[] = [];
  // Men (whoever they were), then masonry worth the name. A gun silenced is the sergeant's to say.
  const men = down + tally.crew + tally.masons + tally.boys;
  if (men) parts.push(`${men} ${men === 1 ? "man" : "men"} down`);
  if (tally.stones >= (isLine(ALL_EMP[tally.emp]?.weapon ?? "longGun") ? 4 : 20)) parts.push(`${tally.stones} stones down`);
  tally = null;
  if (!parts.length) return;
  parts[0] = parts[0][0].toUpperCase() + parts[0].slice(1);
  // One result a shot: a trick shot's banner still up takes the count under it.
  const trick = $("trick");
  if (!trick.hidden) {
    trick.querySelector("small")?.remove();
    const s = document.createElement("small");
    s.textContent = parts.join(", ");
    trick.append(s);
    return;
  }
  const el = $("tally");
  el.textContent = parts.join(", ");
  el.hidden = false;
  el.classList.remove("show");
  void el.offsetWidth; // restart the fade
  el.classList.add("show");
  clearTimeout(tallyTimer);
  tallyTimer = setTimeout(() => (el.hidden = true), 3200);
}
let tallyTimer: ReturnType<typeof setTimeout> | undefined;

function landedNow(f: FrameData): Place | null {
  for (let k = 0; k < f.eventCount; k++) {
    const o = k * EVENT_STRIDE, e = f.events;
    if (e[o] === EventKind.Landed && e[o + 1] === gid(current)) return { x: e[o + 2], y: e[o + 3], z: e[o + 4] };
  }
  return null;
}

/** Slow motion for the sim (sandbox only), the effects and new sounds. */
function setSlow(factor: number) {
  // Online the sim's clock is both players': slowing it here would slow your friend's game too.
  if (mode === "online") factor = 1;
  if (Math.abs(factor - timeScale) < 0.01) return;
  timeScale = factor;
  send({ t: "speed", factor });
  renderer.setTimeScale(factor);
}

// ---- riding a mortar shell ---------------------------------------------------------
function startRide(id: number, emp: number, now: number) {
  const e = EMP[emp], a = aims[emp];
  const [fx, , fz] = aimDir(a.yaw, 0);
  follow = null;
  watchMoved = 0;
  // Cut to a camera just behind the mortar, looking up along the barrel. (From a trebuchet's side the eye goes after the stone from where it is.)
  const eye = e.weapon === "trebuchet" ? { x: spot.x, y: spot.y, z: spot.z } : { x: e.x - fx * 7, y: e.y + 2.5, z: e.z - fz * 7 };
  ride = {
    id, emp, started: now,
    sx: e.x, sy: e.y, sz: e.z, vx: 0, vy: 0, vz: 0, seenAt: now, alive: false, lostAt: 0,
    ix: predicted?.x ?? e.x + fx * 120, iy: predicted?.y ?? 0, iz: predicted?.z ?? e.z + fz * 120, tImpact: flightSeconds || 4,
    ox: eye.x - e.x, oy: e.weapon === "trebuchet" ? eye.y - 22 : 2.5, oz: eye.z - e.z,
    eye: new Glide(eye.x, eye.y, eye.z),
    lx: predicted?.x ?? e.x + fx * 120, ly: predicted?.y ?? 0, lz: predicted?.z ?? e.z + fz * 120,
    hold: false, boomAt: 0, bx: 0, by: 0, bz: 0,
  };
  rideHint(e.weapon === "trebuchet" ? ["Riding the stone", "back to the engine"] : ["Riding the shell", "back to the mortar"]);
}

/** The shot camera behind a ball (V at a flat gun). */
function startFollow(id: number, now: number) {
  const o = { x: 0, y: 0, z: 0 };
  follow = { id, started: now, lastX: 0, lastY: 0, lastZ: 0, vx: 0, vy: 0, vz: 0, until: 0, at: o, look: o, glide: null };
  watchMoved = 0;
  const kind = EMP[current].weapon;
  rideHint([isBolt(kind) ? "Behind the bolt" : isLine(kind) ? "Behind the dart" : "Behind the ball", "back to the gun"]);
}

/** What the view is doing, and the key that ends it. */
function rideHint(say: readonly [string, string] | null) {
  if (say) $("ride-hint").querySelectorAll("span").forEach((el, i) => (el.textContent = say[i]));
  $("ride-hint").hidden = !say;
}

/** Back to the gun, wherever the view had gone with a shot. */
function endRide() {
  if (!ride && !follow) return;
  ride = follow = null;
  slowUntil = 0;
  setSlow(1);
  rideHint(null);
}

/** Behind a ball in the air; once it is down, past it and round where it struck. */
function followPose(now: number, dt: number): CameraPose | null {
  const f = follow!;
  // (Nobody goes with one that has left the valley.)
  if (f.until ? now >= f.until : now > f.started + 7000) {
    endRide();
    return null;
  }
  // (It has not been seen yet.)
  if (!f.lastY) return null;
  const eye = renderer.listener();
  if (!f.until) {
    if (f.glide) f.glide.to(eye.x, eye.y, eye.z, dt);
    else f.glide = new Glide(eye.x, eye.y, eye.z);
    const s = Math.hypot(f.vx, f.vy, f.vz) || 1;
    f.look = { x: f.lastX + (f.vx / s) * 6, y: f.lastY + (f.vy / s) * 6, z: f.lastZ + (f.vz / s) * 6 };
    return { mode: "follow", x: f.lastX, y: f.lastY, z: f.lastZ, vx: f.vx, vy: f.vy, vz: f.vz };
  }
  const g = (f.glide ??= new Glide(eye.x, eye.y, eye.z)), k = 1 - Math.exp(-dt * 7);
  g.run(dt, f.at);
  g.y = Math.max(g.y, renderer.groundAt(g.x, g.z) + 1.2);
  f.look = { x: f.look.x + (f.at.x - f.look.x) * k, y: f.look.y + (f.at.y - f.look.y) * k, z: f.look.z + (f.at.z - f.look.z) * k };
  return { mode: "free", x: g.x, y: g.y, z: g.z, tx: f.look.x, ty: f.look.y, tz: f.look.z, fov: 55 };
}

/** Where the ridden shell will come down, from its current state (runs every frame, cheap). */
function refreshImpact(r: Ride) {
  if (!r.alive) return;
  const coef = flightCoef(weaponOf(EMP[r.emp]).projectile);
  const path = predictPath([r.sx, r.sy, r.sz], [r.vx, r.vy, r.vz], null, wind.x, wind.z, coef, 8, 2);
  const hit = renderer.castPath(path);
  if (!hit) return;
  r.ix = hit.x;
  r.iy = hit.y;
  r.iz = hit.z;
  r.tImpact = pathTime(path, hit);
}

function ridePose(now: number, dt: number): CameraPose | null {
  const r = ride!;
  // (What a great stone hits takes longer to come down than a shell takes to burst.)
  if ((r.boomAt && now > r.boomAt + (slowMo ? LOOKS.slow : EMP[r.emp].weapon === "trebuchet" ? LOOKS.stone : LOOKS.shell)) || (!r.boomAt && !r.alive && r.lostAt && now > r.lostAt + LOOKS.lost) || now > r.started + 16000) {
    endRide();
    return null;
  }
  if (r.boomAt && slowMo) {
    // Slow motion through the first second of the burst, then ease back to real time.
    const t = (now - r.boomAt) / 1000;
    setSlow(t < 1.3 ? 0.3 : t < 1.9 ? 0.3 + ((t - 1.3) / 0.6) * 0.7 : 1);
  }
  refreshImpact(r);
  // The shell as it is drawn now (between sim frames), so the camera and the shell move together.
  let sx = r.sx, sy = r.sy, sz = r.sz, vx = r.vx, vy = r.vy, vz = r.vz;
  const drawn = timeline.find(r.id);
  if (drawn >= 0) {
    const o = drawn * PROJECTILE_STRIDE, p = timeline.proj;
    sx = p[o + 2];
    sy = p[o + 3];
    sz = p[o + 4];
    vx = p[o + 6];
    vy = p[o + 7];
    vz = p[o + 8];
  }
  let tx: number, ty: number, tz: number;
  if (!r.hold) {
    // Fly with the shell: behind it, above it and a little to the side, always looking at where it will land,
    // so the target grows in the frame as the shell climbs, turns over and dives.
    let hx = r.ix - sx, hz = r.iz - sz;
    let hl = Math.hypot(hx, hz);
    if (hl < 2) {
      hx = vx;
      hz = vz;
      hl = Math.hypot(hx, hz) || 1;
    }
    hx /= hl;
    hz /= hl;
    const rx = -hz, rz = hx; // right
    const sp = Math.hypot(vx, vy, vz) || 1;
    const dive = Math.max(0, -vy / sp); // 0 climbing, 1 straight down
    const ko = 1 - Math.exp(-dt * 2.5);
    r.ox += (-hx * 12 + rx * 3 - r.ox) * ko;
    r.oy += (4.5 + 9 * dive - r.oy) * ko;
    r.oz += (-hz * 12 + rz * 3 - r.oz) * ko;
    r.eye.to(sx + r.ox, sy + r.oy, sz + r.oz, dt);
    // Look at where it will land, pulled a little towards the shell so both stay in frame.
    tx = r.ix + (sx - r.ix) * 0.25;
    ty = r.iy + (sy - r.iy) * 0.25;
    tz = r.iz + (sz - r.iz) * 0.25;
    // Fall behind short of the target and let the shell go in alone.
    if (r.alive && (r.tImpact < 0.6 || Math.hypot(sx - r.ix, sy - r.iy, sz - r.iz) < 30)) r.hold = true;
  } else {
    // Left behind: it runs on a little, slower and slower, and then round the place, looking at the shell, then the burst.
    const ax = r.boomAt ? r.bx : r.ix, ay = r.boomAt ? r.by : r.iy, az = r.boomAt ? r.bz : r.iz;
    r.eye.run(dt, { x: ax, y: ay, z: az });
    if (r.boomAt || !r.alive) {
      tx = ax;
      ty = ay + 2;
      tz = az;
    } else {
      tx = (sx + ax) / 2;
      ty = (sy + ay) / 2;
      tz = (sz + az) / 2;
    }
  }
  if (r.eye.y < 1.5) r.eye.y = 1.5;
  const kl = 1 - Math.exp(-dt * (r.hold ? 4 : 6));
  r.lx += (tx - r.lx) * kl;
  r.ly += (ty - r.ly) * kl;
  r.lz += (tz - r.lz) * kl;
  return { mode: "free", x: r.eye.x, y: r.eye.y, z: r.eye.z, tx: r.lx, ty: r.ly, tz: r.lz, fov: 55 };
}

// ---- aiming at a fixed 60 Hz ------------------------------------------------------
let aimAcc = 0;
/** Key aiming has weight: each axis's speed, as a share of the gun's top turning speed (signed). */
const keyVel = { yaw: 0, pitch: 0 };
/** When the keys last turned a gun: someone who aims with them is not asked for a mouse. */
let keyAimAt = -1e9;

/** Ease a key-driven speed towards its target: `up` a tick while gathering speed, `down` a tick while slowing or turning back. */
function easeSpeed(v: number, target: number, up: number, down: number): number {
  if (v === target) return v;
  const gathering = target !== 0 && (v === 0 || Math.sign(v) === Math.sign(target)) && Math.abs(target) > Math.abs(v);
  const step = gathering ? up : down;
  return target > v ? Math.min(target, v + step) : Math.max(target, v - step);
}

function aimTick() {
  if (ride || follow || !$("menu").hidden || !$("end").hidden) {
    // No blind aiming while the camera is away with a shot.
    keyVel.yaw = keyVel.pitch = 0;
    return;
  }
  const e = EMP[current];
  const w = weaponOf(e);
  const fine = input.down("ShiftLeft") || input.down("ShiftRight");
  const pad = input.gamepad();
  const one = (v: number) => Math.max(-1, Math.min(1, v));
  // Keys: the gun gathers speed while a key is held and coasts to a stop (heavier guns are slower to start and stop).
  // Positive yaw turns left on screen (towards +X while facing +Z), so "right" is negative.
  const keyYaw = one(input.axis("KeyD", "KeyA") + input.axis("ArrowRight", "ArrowLeft"));
  let keyPitch = one(input.axis("KeyS", "KeyW") + input.axis("ArrowDown", "ArrowUp"));
  const lob = e.weapon === "mortar" || throws(e.weapon);
  if (lob) keyPitch = -keyPitch; // forward means farther
  const K = w.keys;
  const top = K.rate * (fine ? w.fine : 1);
  const up = K.rate / (K.spinUp * 60), down = K.rate / (K.coast * 60);
  if (keyYaw || keyPitch) keyAimAt = performance.now();
  keyVel.yaw = easeSpeed(keyVel.yaw, keyYaw * top, up, down);
  keyVel.pitch = easeSpeed(keyVel.pitch, keyPitch * top, up, down);
  // A stick turns it directly: how far it is pushed sets the speed.
  let stickYaw = 0, stickPitch = 0;
  let padFine = false;
  if (pad) {
    const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : v);
    const lx = dz(pad.axes[0] ?? 0), ly = dz(pad.axes[1] ?? 0), rx = dz(pad.axes[2] ?? 0), ry = dz(pad.axes[3] ?? 0);
    if (lx || ly) {
      stickYaw = -lx;
      stickPitch = -ly;
    } else if (rx || ry) {
      stickYaw = -rx;
      stickPitch = -ry;
      padFine = true;
    }
    if (lob) stickPitch = -stickPitch;
  }
  const ks = fine || padFine ? w.fine : 1;
  const dYaw = ((keyVel.yaw + one(stickYaw) * ks) * w.yawRate) / 60;
  let dPitch = ((keyVel.pitch + one(stickPitch) * ks) * (throws(e.weapon) ? WEAPONS.mortar.pitchRate : w.pitchRate)) / 60;
  if (lob && !e.empty) {
    // After M5: up and down look farther or nearer along the bearing; the charge sets the elevation.
    lookD[current] = Math.min(LOOK_FAR, Math.max(LOOK_NEAR, lookD[current] * (1 - dPitch * 12)));
    dPitch = 0;
    if (e.weapon === "mortar" && charging && charging.slot === current && needle >= 0) wanted[current] = { yaw: wanted[current].yaw, pitch: mortarLay(e, needle, aims[current].yaw).pitch };
  }
  if (ropeEye.on) {
    // 5.5: the rope is fast: he looks about, and the gun stays as it was laid.
    ropeEye.turn(dYaw, dPitch);
    return;
  }
  if (dYaw || dPitch) {
    guide.mark("aim");
    if (!input.locked) playedFree = true;
    // Keys and sticks drive the weapon directly; the wanted aim follows.
    wanted[current] = clampAim({ yaw: aims[current].yaw + dYaw, pitch: aims[current].pitch + dPitch }, e, w);
  }
  const a = aims[current], t = wanted[current];
  // (Nobody levers a trebuchet round while its arm is coming over.)
  if (swingOf(current).on) return;
  aims[current] = stepAim(a, { dYaw: t.yaw - a.yaw, dPitch: t.pitch - a.pitch, fine: fine || padFine }, e, w);
}

function applyMouse() {
  if (!input.locked || view !== "sight" || ride || follow) {
    if (ride || follow) watchMoved += Math.hypot(input.mouseX, input.mouseY);
    input.mouseX = input.mouseY = 0;
    return;
  }
  if (input.mouseX || input.mouseY) guide.mark("aim");
  const e = EMP[current], w = weaponOf(e);
  const fine = input.down("ShiftLeft") || input.down("ShiftRight");
  const zoomK = fov[current] / w.fov[1]; // slower when zoomed in
  const k = MOUSE_RAD_PER_PX * mouseSpeed * zoomK * (fine ? 0.35 : 1);
  const t = wanted[current];
  // Mouse right turns the aim right (towards -X when facing +Z), i.e. lower yaw.
  if (ropeEye.on) ropeEye.turn(-input.mouseX * k, -input.mouseY * k);
  else if (e.weapon === "mortar" || throws(e.weapon)) {
    // After M5: the mortar's spotter looks farther (mouse up) or nearer along the bearing; the charge sets the range.
    lookD[current] = Math.min(LOOK_FAR, Math.max(LOOK_NEAR, lookD[current] * (1 - input.mouseY * k * 2.5)));
    wanted[current] = clampAim({ yaw: t.yaw - input.mouseX * k, pitch: t.pitch }, e, w);
  } else wanted[current] = clampAim({ yaw: t.yaw - input.mouseX * k, pitch: t.pitch - input.mouseY * k }, e, w);
  input.mouseX = input.mouseY = 0;
}

/**
 * 3.3: a gun whose box cannot pay a shot does not fire: nothing is sent, a dry click and (at most every 2 s) a note
 * that says why. The match refuses it as well; this is the page saying so.
 */
function powderRefused(): boolean {
  // Phase 5: where great stones are counted, an engine can run out of them.
  if (stonesLeft(current) === 0) {
    showNote("Nothing to throw. What comes down on our side is ours.", 2600);
    return true;
  }
  if (!isMatch()) return false;
  const b = boxOf(matchInfo, gid(current));
  // (A round that takes less powder than its ordinary one may still be paid for.)
  if (canPay(b) || roundNow(current)) return false;
  sound.dryClick();
  if (b && dryNotes.take(performance.now())) {
    const p = storeOf(matchInfo, ME);
    showNote(dryNote(WEAPONS[EMP[current].weapon].name, b, p?.stock ?? 0, boyServing(matchInfo, ME, gid(current)), !!p && p.magazine < 0), 3000, "bad");
  }
  return true;
}

/**
 * 3.7: the round each gun is loaded with: its own (0), or another it has (1: hot shot, a fire shell; 2: a smoke shell), from
 * a building of ours that has to be standing. R changes it (on a phone, a tap on the gun you are at).
 */
const rounds: Round[] = ASHWRIGHT_SLOTS.map(() => 0);
/** What a plot that stands says of itself (sim structures.ts PlotState). */
const PLOT_UP = 2;
/** Is this round of a gun's to hand: this battle has them, and the building it comes from works? */
function toHand(slot: number, round: number): boolean {
  const e = EMP[slot], def = e && !e.empty ? roundDef(e.weapon, round) : undefined;
  if (!def || !showsNow().rounds) return false;
  const kind = BUILDING_KINDS.indexOf(def.needs);
  return estate.ownPlots().some((p) => p.kind === kind && p.state === PLOT_UP);
}
/** Has this gun another round to hand? */
const hasRound = (slot: number): boolean => toHand(slot, 1) || toHand(slot, 2);
/** The round a gun fires now. A box that cannot pay for a dearer one fires the ordinary. */
function roundNow(slot: number): Round {
  const r = rounds[slot];
  if (!r || !toHand(slot, r)) return 0;
  const b = boxOf(matchInfo, gid(slot));
  return b && b.box < b.cost + roundDef(EMP[slot].weapon, r)!.powder ? 0 : r;
}
/** What he says when a gun is loaded with each of its rounds. */
const ROUND_WORDS: Partial<Record<WeaponKind, string[]>> = {
  longGun: ["Cold iron.", "Hot shot. Mind your fingers."],
  mortar: ["Plain shell.", "A fire shell. Keep it away from the others.", "Smoke. Lay it upwind of whoever wants hiding."],
};
/** R: the next round of the gun you are at. Where there are none yet, it spins a round shot, as it always did. */
function switchRound() {
  const e = EMP[current];
  if (!e || e.empty || mode === "watch") return;
  if (!showsNow().rounds) return turnSpin();
  const def = ROUNDS[e.weapon]?.[0];
  if (!def) return void voice.say(`The ${WEAPONS[e.weapon].name.toLowerCase()} takes what it is given.`, { prio: 1, key: "round-none", again: 20000 });
  if (!hasRound(current)) {
    sound.dryClick();
    voice.say(def.needs === "foundry" ? "Hot shot wants a furnace. That is a foundry, captain." : "Pitch for fire, wet straw for smoke: that is all powder mill work.", { prio: 1, key: `round-${def.needs}`, again: 6000 });
    return;
  }
  const n = ROUNDS[e.weapon]!.length + 1;
  let next = rounds[current];
  do next = ((next + 1) % n) as Round;
  while (next !== 0 && !toHand(current, next));
  rounds[current] = next;
  sound.ui("switch");
  hints.use("round");
  voice.say(ROUND_WORDS[e.weapon]![next], { prio: 0, key: `round-${e.weapon}-${next}`, again: 15000 });
  updateHud(true);
}
function turnSpin() {
  if (EMP[current].weapon === "longGun") spin = ((spin + 1) % 5) as Spin;
}

function fire(charge = 1, pitch?: number) {
  if (mode === "watch" || !ready || userPause || rl(current) > 0 || matchInfo?.result) return;
  if (!input.locked) playedFree = true;
  const e = EMP[current];
  if (e.empty) {
    estate.openFor(current);
    return;
  }
  if (isOut(current)) {
    showNote(`${outShort(current)}: Q or E for another gun`, 3200);
    return;
  }
  if (powderRefused()) return;
  const a = aims[current];
  if (pitch !== undefined) aims[current] = { yaw: a.yaw, pitch };
  const round = roundNow(current);
  send({ t: "input", input: { kind: "fire", emplacement: gid(current), yaw: a.yaw, pitch: pitch ?? a.pitch, charge, fuse: fuseTicks, spin: e.weapon === "longGun" ? spin : Spin.None, ...(round ? { round } : {}) } });
  reload[gid(current)] = weaponOf(e).reload + (roundDef(e.weapon, round)?.reload ?? 0); // until the worker confirms
  if (isMatch()) firePending.set(gid(current), performance.now() + 1500);
  // A phone that can gives the hand a kick.
  if (touch) navigator.vibrate?.(e.weapon === "mortar" ? 34 : 18);
}

/**
 * The knock (the quality pass): a gun fired by hand jumps off its lay as the shot leaves (ui/aimKnock.ts), the jump
 * easing in over a moment to the lay and to where the mouse or keys steer it, so the gun stays where it was thrown
 * until the gunner lays it again. The shot flies on the lay it was fired with; the mortar's needle is untouched.
 */
let knockSeed = SEED;
/** Each slot's shots fired by hand this match, and its jump coming in (`done`: the share of it in so far). */
const knockShots: number[] = ASHWRIGHT_SLOTS.map(() => 0);
const knocks: ({ at: number; yaw: number; pitch: number; done: number } | null)[] = ASHWRIGHT_SLOTS.map(() => null);
function startKnock(slot: number, now: number) {
  const e = EMP[slot];
  if (!e || e.empty || throws(e.weapon)) return;
  // A replay of a moment or the film shows your shot again: the gun itself is not fired, so it does not jump or count.
  if (player.playing || film.active) return;
  const shot = knockShots[slot]++;
  if (!knockScale({ mode, aimHelp, learning: !!siege && siege.n > 0 && siege.n <= 2 })) return;
  stepKnock(slot, Infinity); // a jump still coming in lands whole first
  const c = isMatch() ? crewOf(matchInfo?.crews, gid(slot)) : null;
  const k = knockFor({ weapon: e.weapon, level: c?.level ?? 0, crew: c ? c.men : null, seed: knockSeed, slot, shot });
  knocks[slot] = { at: now, yaw: k.yaw, pitch: k.pitch, done: 0 };
  try {
    if (!localStorage.getItem(KNOCK_TOLD_KEY)) {
      localStorage.setItem(KNOCK_TOLD_KEY, "1");
      showNote(KNOCK_NOTE, 5000);
    }
  } catch {}
}
function stepKnock(slot: number, now: number) {
  const k = knocks[slot];
  if (!k) return;
  const share = knockEase((now - k.at) / 1000 / KNOCK_SECONDS);
  const d = share - k.done;
  k.done = share;
  if (share >= 1) knocks[slot] = null;
  if (d <= 0) return;
  const e = EMP[slot], w = weaponOf(e);
  aims[slot] = clampAim({ yaw: aims[slot].yaw + k.yaw * d, pitch: aims[slot].pitch + k.pitch * d }, e, w);
  wanted[slot] = clampAim({ yaw: wanted[slot].yaw + k.yaw * d, pitch: wanted[slot].pitch + k.pitch * d }, e, w);
}

/**
 * The mortar's charge. The playtest pass (the owner's ask: aiming it should
 * take a knack) made it a needle that swings from empty to full and back while
 * fire is held, the shell flying when you let go; after M5 (the owner: no top
 * view, show where it lands on the ground as the meter fills, but not too
 * easily) the charge sets the range: the needle sweeps from the nearest range
 * to the farthest at an even pace and back, the elevation following it, and a
 * ring slides along the ground to where the shell would come down in still
 * air (the wind is yours to read; the shell still scatters).
 */
const CHARGE_SWEEP = 1.8;
let charging: { start: number; slot: number; ticks: number } | null = null;
/** The needle (0 to 1) now, while charging (else -1), and where it was let go last, per slot. */
let needle = -1;
const lastNeedle: number[] = ASHWRIGHT_SLOTS.map(() => -1);
let firedAt = { needle: -1, range: 0, until: 0 };
/** The guns the picture has to draw: a giant is no gun, he is drawn as himself. */
const armsDrawn = (): Emplacement[] => ALL_EMP.map((e) => (isGiant(e.weapon) ? { ...e, empty: true } : e));
/** An engine, or a giant: what throws, and is told how hard. */
const throws = (k: WeaponKind): boolean => isEngine(k) || isGiant(k);
/** What comes down as two tonnes of stone: a trebuchet's, and the great gun's. */
const heavyStone = (k: WeaponKind): boolean => k === "trebuchet" || isGreat(k);
function needleAt(now: number): number {
  if (!charging) return -1;
  if (testHold) return testLevel;
  const kind = EMP[charging.slot]?.weapon, u = (now - charging.start) / 1000 / (kind && isEngine(kind) ? FILL_SECONDS[kind] : kind === "giant" ? WIND_SECONDS : CHARGE_SWEEP);
  const k = u - 2 * Math.floor(u / 2);
  return k <= 1 ? k : 2 - k;
}
function cancelCharge() {
  charging = null;
  needle = -1;
}
/** Let go of the charge: the shell flies at the elevation and charge the needle gives now. */
function releaseCharge(now: number) {
  const n = needleAt(now);
  cancelCharge();
  const e = EMP[current];
  if (n >= 0 && canFire() && isEngine(e.weapon)) {
    // Phase 5: the weight is in (or the rope is wound): the pin comes out.
    const lay = layOf(e, engineFloor(current), n);
    lastNeedle[current] = n;
    firedAt = { needle: n, range: lay.range, until: now + 1400 };
    fire(lay.charge, 0);
    return;
  }
  if (n >= 0 && canFire() && isGiant(e.weapon)) {
    // 5.4: he has heard how far; he throws as soon as he has a stone in his hand and has turned that way.
    const ask = askFor(n);
    lastNeedle[current] = n;
    firedAt = { needle: n, range: ask.range, until: now + 1400 };
    fire(ask.charge, 0);
    return;
  }
  if (n < 0 || !canFire() || e.weapon !== "mortar") return;
  const lay = mortarLay(e, n, aims[current].yaw);
  lastNeedle[current] = n;
  firedAt = { needle: n, range: lay.range, until: now + 1400 };
  wanted[current] = { yaw: wanted[current].yaw, pitch: lay.pitch };
  fire(lay.charge, lay.pitch);
}
/** The mortar's barrel along the meter: steep and light at its start, the long lob (about its longest reach) at full charge. */
const LOB_LONG = 0.84;
/** The soft ring's radius with the standard aim help (m): about where it comes down, not a bullseye. */
const RING_SOFT = 3.2;
interface RangeTable {
  pitch: Float32Array;
  charge: Float32Array;
  range: Float32Array;
}
const rangeTables = new Map<string, RangeTable>();

/** A mortar as armed, along its meter: the elevation and charge, and the still-air range each gives on level ground. */
function rangeTable(e: Emplacement): RangeTable {
  const w = weaponOf(e);
  const key = `${w.speed}/${w.minSpeed}/${w.minPitch}/${w.maxPitch}/${w.projectile.gravity}`;
  const hit = rangeTables.get(key);
  if (hit) return hit;
  const N = 96;
  const t: RangeTable = { pitch: new Float32Array(N + 1), charge: new Float32Array(N + 1), range: new Float32Array(N + 1) };
  const coef = flightCoef(w.projectile);
  const lo = Math.max(w.minPitch, LOB_LONG);
  const at = { ...e, x: 0, z: 0 };
  for (let i = 0; i <= N; i++) {
    const p = i / N;
    const pitch = w.maxPitch + (lo - w.maxPitch) * p;
    const speed = w.minSpeed + (w.speed - w.minSpeed) * p;
    const d = aimDir(0, pitch);
    const path = predictPath(muzzle(at, 0, pitch), [d[0] * speed, d[1] * speed, d[2] * speed], null, 0, 0, coef, 12, 1);
    const n = path.length;
    t.pitch[i] = pitch;
    t.charge[i] = p;
    t.range[i] = Math.max(i ? t.range[i - 1] + 0.001 : 0, Math.hypot(path[n - 3], path[n - 1]));
  }
  rangeTables.set(key, t);
  return t;
}

/**
 * The nearest still-air range on this bearing (m) whose shell clears your own
 * castle on the way and comes down clear of it (outside its courtyard, and its
 * burst's reach from its masonry): where the meter starts. From the bottom of
 * the table a shell fired off to the side came down on your own front towers,
 * so a tap of fire shelled your own castle. The same flight and height model
 * the guns nobody mans use (sim gunnery.ts); cached per bearing.
 */
const nearCache = new Map<string, number>();
function nearestClear(e: Emplacement, yaw: number): number {
  const t = rangeTable(e), N = t.range.length - 1;
  const w = weaponOf(e);
  const key = `${e.x}/${e.z}/${w.speed}/${w.minSpeed}/${Math.round(yaw * 200)}`;
  const hit = nearCache.get(key);
  if (hit !== undefined) return hit;
  const castle = e.z < -DIST / 2 ? 1 : 0;
  const S = CASTLE_SHAPE, cz = castle === 0 ? 0 : -DIST;
  const [fx, , fz] = aimDir(yaw, 0);
  const reach = (w.burst ? w.burst.radius : 0) + 0.5, diag = reach * 0.7071;
  const ring = [reach, 0, -reach, 0, 0, reach, 0, -reach, diag, diag, diag, -diag, -diag, diag, -diag, -diag];
  let near = t.range[0];
  for (let i = 0; i < N; i++) {
    const R = t.range[i], x = e.x + fx * R, z = e.z + fz * R;
    if (Math.abs(x) < S.half && Math.abs(z - cz) < S.half) continue; // in its own courtyard
    let clear = castleHeightAt(castle, x, z) === 0;
    for (let k = 0; clear && k < ring.length; k += 2) clear = castleHeightAt(castle, x + ring[k], z + ring[k + 1]) === 0;
    if (!clear || !clearOfCastle(e, yaw, t.pitch[i], t.charge[i], castle, x, z)) continue;
    near = R;
    break;
  }
  nearCache.set(key, near);
  return near;
}

/** The elevation and charge that put a shell `m` (0..1) of the way from the nearest clear range on this bearing to the farthest (still air, level ground). */
function mortarLay(e: Emplacement, m: number, yaw: number): { pitch: number; charge: number; range: number } {
  const t = rangeTable(e), N = t.range.length - 1;
  const near = nearestClear(e, yaw);
  const R = near + (t.range[N] - near) * Math.min(1, Math.max(0, m));
  let i = 0;
  while (i < N - 1 && t.range[i + 1] < R) i++;
  const span = t.range[i + 1] - t.range[i];
  const f = span > 1e-6 ? Math.min(1, Math.max(0, (R - t.range[i]) / span)) : 0;
  return { pitch: t.pitch[i] + (t.pitch[i + 1] - t.pitch[i]) * f, charge: t.charge[i] + (t.charge[i + 1] - t.charge[i]) * f, range: R };
}

const charge = new ChargeArc($("app"));
/** The charge drawn round the sight while the mortar is yours to fire: the needle, where you let go last time, and the range. */
function updateCharge(now: number) {
  const e = EMP[current];
  const engine = !e.empty && isEngine(e.weapon), at = mode !== null && view === "sight" && !ride && !follow && !e.empty;
  const swing = engine ? swingOf(current) : null;
  if (engine || !dial.root.hidden) updateDial(now, at && !!swing && e.weapon === "trebuchet" && (swing.on || now < letGo.until), swing);
  const giant = !e.empty && isGiant(e.weapon), show = at && (e.weapon === "mortar" || giant || (engine && !swing!.on && !!dial.root.hidden));
  if (!show && charge.root.hidden) return;
  const fired = now < firedAt.until;
  charge.update({ show, n: needle >= 0 ? needle : fired ? firedAt.needle : -1, last: lastNeedle[current], text: needle >= 0 ? (helpNow() === "eye" ? "" : `${Math.round(chargeRange)} m`) : fired ? `${Math.round(firedAt.range)} m` : engine ? stonesText(stonesLeft(current)) : "", ready: !isOut(current) && rl(current) === 0 && !(engine && stonesLeft(current) === 0), ...(!show ? { near: 0, far: 1 } : giant ? THROWS : engine ? scaleOf(e, engineFloor(current)) : { near: nearestClear(e, aims[current].yaw), far: rangeTable(e).range[rangeTable(e).range.length - 1] }) });
}

/**
 * Phase 5: a trebuchet's second press. While the arm comes over, a needle on a quarter circle points the way the stone is
 * going; press and that is the way it flies. `letGo`: where the last one was let go (degrees), and till when it is shown.
 */
const dial = new SwingDial($("app"));
let letGo = { slot: -1, way: NaN, until: 0 };
const lastWay: number[] = ASHWRIGHT_SLOTS.map(() => NaN);
/** What a slot's engine stands on (m): a tower's top, or the field. */
const engineFloor = (slot: number): number => renderer.gunFloor(gid(slot));
const swingOf = (slot: number) => swingNow(timeline.engines, engineRow(timeline.engines, timeline.engineCount, gid(slot)));
function updateDial(now: number, show: boolean, swing: ReturnType<typeof swingOf> | null) {
  const mine = letGo.slot === current && now < letGo.until, way = swing && swing.on ? (swing.way * 180) / Math.PI : NaN;
  dial.update({ show, way, let: mine ? letGo.way : NaN, last: lastWay[current], text: !mine && swing?.on && hints.fresh("sling") ? `${touch ? "Tap" : "Press"} again as the stone comes over` : "" });
}
/** Which hint each gun's shot wears out. */
const HINT_OF: Partial<Record<WeaponKind, string>> = { mortar: "charge", trebuchet: "fill", catapult: "wind", giant: "heave", harpoon: "cast" };
/** The second press: let go of the sling now, the way the stone is seen to go. */
function letGoNow(now: number) {
  const s = swingOf(current);
  if (!s.on || !Number.isFinite(s.way) || (letGo.slot === current && now < letGo.until)) return;
  send({ t: "input", input: { kind: "loose", emplacement: gid(current), at: s.way } });
  letGo = { slot: current, way: (s.way * 180) / Math.PI, until: now + 1500 };
  lastWay[current] = letGo.way;
  hints.use("sling");
  sound.slip();
  if (touch) navigator.vibrate?.(24);
}

// ---- 5.5: the harpoon in the hand ------------------------------------------------------------------
/**
 * One button does it: it fires, and held on it has the crew wind as soon as the dart has hold of something (ropeHand.ts). Meanwhile
 * the view leans in to the dart, and the strain stands beside the sight (ui/strain.ts).
 */
const ropeHand = new RopeHand(), ropeEye = new RopeEye(), strain = new StrainMark($("app"));
/** Somebody who has asked his machine for less movement gets no shaking from a rope. */
const still = matchMedia("(prefers-reduced-motion: reduce)");
/** Test hook: the button is down without a key. */
let testWind = false;
/** What holds his eye when the rope has done its work (a giant going over, a gun on its way down), and until when. */
let heldBy: { at: () => Place | null; until: number } | null = null;
/** What the line of keys says for a moment, of a press that could do nothing. */
const ropeSays = { text: "", until: 0 };
/** Where the dart was last. */
const dartAt: Place = { x: 0, y: 0, z: 0 };
/** This rope has been strained past its notch. */
let overSeen = false;
/** Your harpoon's rope as it is drawn now (null: on its drum, or you are at another gun). */
const ropeHere = (): Rope | null => (harpoonAt(current) ? ropeOf(timeline.lines.data, timeline.lines.count, gid(current)) : null);
/** ... in a word, for the keys that go with it. */
function ropeKey(): "fast" | "over" | "home" | null {
  const r = ropeHere();
  return !r ? null : hasHold(r) ? (r.strain > NOTCH ? "over" : "fast") : r.state === LineState.Back ? "home" : null;
}
/** He stands at his harpoon and looks along it, or at what it has hold of. */
const atHarpoon = (): boolean => harpoonAt(current) && view === "sight" && !ride && !follow && !isOut(current);

function sendHauls(list: Haul[]) {
  for (const h of list) send({ t: "input", input: { kind: "haul", emplacement: h.emp, on: h.on } });
}
/** He is not there to hold on any more: another window, a page, a picture of something else. */
const letRopeGo = () => sendHauls(ropeHand.leave());

/** The button, once a page frame. */
function ropeStep(pressed: boolean, blocked: boolean, now: number) {
  const at = atHarpoon() && ready && !blocked && !estate.wheelOpen && !userPause && !matchInfo?.result && mode !== "watch";
  const o = ropeHand.step({ emp: at ? gid(current) : -1, pressed, held: testWind || input.fireHeld(), rope: ropeHere(), loaded: rl(current) === 0 });
  sendHauls(o.haul);
  if (o.fire) fire();
  else if (o.wait) Object.assign(ropeSays, { text: WAIT_WORDS[o.wait], until: now + 1600 });
}

/** Where the eye is at a harpoon, and the way it looks along it. */
function ropeSeat(): { x: number; y: number; z: number; lay: Way } {
  const e = EMP[current], a = aims[current], [dx, dy, dz] = aimDir(a.yaw, a.pitch), E = eyeOf(e.weapon);
  return { x: e.x - dx * E.back, y: e.y + E.up - dy * E.back, z: e.z - dz * E.back, lay: { yaw: a.yaw, pitch: a.pitch - sightOf(weaponOf(e), e.barrel).down } };
}
/** The sight's camera while the rope is out. */
function leanOver(pose: Extract<CameraPose, { mode: "sight" }>) {
  const v = ropeEye.view({ yaw: pose.yaw, pitch: pose.pitch }, pose.fov, still.matches), [dx, dy, dz] = aimDir(v.yaw, v.pitch);
  Object.assign(pose, { x: pose.x - dx * v.back, y: pose.y - dy * v.back, z: pose.z - dz * v.back, yaw: v.yaw, pitch: v.pitch, fov: pose.fov + v.fov });
}
/** What he looks at, once a page frame (the rope as it is drawn in this one). */
function ropeLook(now: number, dt: number) {
  const at = atHarpoon(), rope = at ? ropeHere() : null;
  if (rope) Object.assign(dartAt, { x: rope.x, y: rope.y, z: rope.z });
  if (heldBy && (!at || now > heldBy.until)) heldBy = null;
  const fast = hasHold(rope), to = heldBy?.at() ?? (fast || brings(rope) ? dartAt : null);
  if (!at) ropeEye.reset();
  else {
    const s = ropeSeat();
    ropeEye.step(dt, to ? wayTo(s.x, s.y, s.z, to.x, to.y, to.z) : null, s.lay, fast ? rope!.strain : 0);
  }
  // (What the rope does is this shot's doing, however long it takes: the count is still open, and so is the small view of it.)
  if (fast || brings(rope)) {
    if (tally && tally.emp === gid(current)) tally.until = Math.max(tally.until, now + 1800);
    shotHeld(gid(current), dartAt.x, dartAt.y, dartAt.z);
  }
  // (He has let it breathe: that is learnt.)
  if (fast && rope!.strain > NOTCH) overSeen = true;
  else if (overSeen && (!fast || rope!.strain < NOTCH * 0.96)) (overSeen = false), hints.use("breathe");
}
/** ... and how it stands with it, when the view is where it will be drawn from. */
function ropeMarks() {
  const r = atHarpoon() && playing() ? ropeHere() : null;
  strain.update(r && hasHold(r) ? { ...r, at: renderer.project(r.x, r.y, r.z) } : null);
}

/** What a harpoon has to tell (sim lines.ts LineNews): what it is in, and where. */
function ropeNews(emp: number, news: LineNews, on: LineOn, x: number, z: number, now: number) {
  if (news === LineNews.Snaps || news === LineNews.Cut) parted.set(emp, news === LineNews.Snaps);
  if (emp !== gid(current) || !harpoonAt(current)) return;
  // (Once he has seen how it ends he knows what to hold on for; and what a rope comes to over its notch.)
  if (news === LineNews.Gives || news === LineNews.Fells) hints.use("haul");
  if (news === LineNews.Home && parted.get(emp)) hints.use("parted");
  if (news === LineNews.Home) overSeen = false;
  // (Whoever flew along with it has his gun back: there is work to do.)
  if (news === LineNews.Fast && follow) endRide();
  if (!atHarpoon()) return;
  const stays = (ms: number, at: () => Place | null) => void ((heldBy?.until ?? 0) < now + ms && (heldBy = { at, until: now + ms }));
  const there = { ...dartAt };
  if (news === LineNews.Gives) {
    ropeEye.kick(1);
    // (A stone is on the rope, and brought in; a gun goes its own way down.)
    if (on !== LineOn.Stone) stays(1500, () => there);
  } else if (news === LineNews.Fells) {
    ropeEye.kick(0.7);
    const g = giantAt(x, z);
    if (g >= 0) stays(3600, () => giantChest(g));
  } else if (news === LineNews.Snaps || news === LineNews.Cut) {
    ropeEye.kick(0.8);
    stays(700, () => there);
  }
  if (touch && (news === LineNews.Gives || news === LineNews.Snaps || news === LineNews.Fast)) navigator.vibrate?.(news === LineNews.Fast ? 14 : 40);
}
/** A keep or a tower goes over with your rope in it: he looks at the whole of it, and not at his stone. */
function ropeTopples(structure: number, now: number) {
  const s = STRUCTS[structure | 0], r = atHarpoon() ? ropeHere() : null;
  if (!s || !r || !(hasHold(r) || brings(r)) || Math.hypot(r.x - s.cx, r.z - s.cz) > s.half * 1.5 + 2) return;
  ropeEye.kick(0.7);
  heldBy = { at: () => ({ x: s.cx, y: s.kind === "keep" ? 9 : 5, z: s.cz }), until: now + 4500 };
}
/** The giant who is nearest to a place (-1: there is none). */
function giantAt(x: number, z: number): number {
  let id = -1, near = Infinity;
  for (let i = 0; i < timeline.giants.count; i++) {
    const o = i * GIANT_STRIDE, d = Math.hypot(timeline.giants.data[o + 8] - x, timeline.giants.data[o + 10] - z);
    if (d < near) (near = d), (id = timeline.giants.data[o]);
  }
  return id;
}
const giantChest = (id: number): Place | null => giantPart({ giants: timeline.giants.data, giantCount: timeline.giants.count }, id, Limb.Chest);

/** Where the rope goes that has this gun off its wall: the other side's harpoon. */
const hauledTo = (emp: number): { x: number; z: number } | null => ALL_EMP.find((e) => isLine(e.weapon) && !e.empty && castleOfEmp(e) !== castleOfEmp(ALL_EMP[emp])) ?? null;
/** A harpoon stands on the grass and not at its place's height, as it does in the match (sim sandbox.ts). */
function standHarpoons() {
  for (const e of ALL_EMP) if (isLine(e.weapon) && !e.empty) e.y = renderer.groundAt(e.x, e.z) + LINE_GROUND.up;
  renderer.setArms(armsDrawn());
}

/** Every gun for the minimap: world x, z and its mark (armed, the one you ride, knocked out, an empty slot). */
const mapGuns = new Float32Array(ALL_EMP.length * GUN_STRIDE);
/** Test only: fields laid over what the minimap draws from (a still of a state the match is slow to reach). */
let mapPatch: Partial<MinimapState> | null = null;

/** The minimap from what the page last heard. */
function drawMap() {
  const f = lastApplied, pf = estate.plotFrame;
  const match = isMatch();
  let guns = 0;
  for (let i = 0; i < ALL_EMP.length; i++) {
    const e = ALL_EMP[i];
    // The Practice range has no empty slots to show; a match shows those a gun can be bought for.
    if (e.empty && (!match || !e.allowed?.length)) continue;
    // 5.2: the gun on a hill is part of the hill's sign, unless it is the one you ride.
    const slot = i - BASE;
    if (i % SLOTS === HILL_SLOT && slot !== current) continue;
    if (i % SLOTS === GIANT_SLOT) continue;
    const out = (gunOut[e.id * 2] ?? 0) > 0;
    // 3.6: a gun that is up with nobody at it (either castle's: crews are seen) is a hollow ring, apart from a dismounted gun's mark.
    const bare = uncrewed(crewOf(matchInfo?.crews, e.id)?.men ?? null, out, !e.empty);
    const kind = e.empty ? Gun.Empty : out ? Gun.Out : slot === current && slot >= 0 && slot < EMP.length ? Gun.Ride : bare ? Gun.Uncrewed : Gun.Armed;
    mapGuns[guns * GUN_STRIDE] = e.x;
    mapGuns[guns * GUN_STRIDE + 1] = e.z;
    mapGuns[guns * GUN_STRIDE + 2] = kind;
    guns++;
  }
  const info = matchInfo;
  const stormOf = (c: 0 | 1) => (info && info.stormHold ? info.storm[c] / info.stormHold : 0);
  minimap.draw({
    me: ME,
    sections: sectionShares,
    keeps: match ? keepsShown : [3, 3],
    gateOpen: info ? info.gateOpen : [false, false],
    bridges: bridgesOpen,
    minions: f ? f.minions : null,
    minionCount: f ? f.minionCount : 0,
    plots: pf.data,
    plotCount: pf.count,
    guns: mapGuns,
    gunCount: guns,
    storm: [stormOf(0), stormOf(1)],
    stormOn: info ? [info.attackers[0] > info.defenders[0] && info.attackers[0] >= 2, info.attackers[1] > info.defenders[1] && info.attackers[1] >= 2] : [false, false],
    match,
    stores: info?.powder ? [info.powder[0], info.powder[1]] : null,
    marks: regInfo()?.marks.map((m) => ({ n: m.n, x: m.x, z: m.z })),
    organs: info?.organs ?? null,
    fires: renderer.fireView.hearts,
    smoke: renderer.smoke.cells,
    wagons: timeline.wagons,
    giants: timeline.giants,
    ropes: timeline.lines,
    hill: info?.road?.hill ?? null,
    ...mapPatch,
  });
}

/** The minimap grows to twice its size over the scene while it is pointed at or G is held. */
const mapbox = $("mapbox");
let mapHover = false, mapBig = false;
function setMapBig(on: boolean) {
  if (on === mapBig) return;
  mapBig = on;
  if (on) {
    // Twice the size, as far as the screen allows (it grows up and to the left from its corner).
    const r = mapbox.getBoundingClientRect();
    const f = Math.max(1, Math.min(2, (r.right - 12) / r.width, (r.bottom - 12) / r.height));
    mapbox.style.setProperty("--mw", `${(r.width * f).toFixed(1)}px`);
    mapbox.style.setProperty("--mh", `${(r.height * f).toFixed(1)}px`);
  }
  mapbox.classList.toggle("big", on);
  if (mode !== null) drawMap();
}
mapbox.addEventListener("pointerenter", () => {
  mapHover = true;
  setMapBig(true);
});
mapbox.addEventListener("pointerleave", () => {
  mapHover = false;
  if (!input.down("KeyG")) setMapBig(false);
});

/** Can the gun you ride fire now? */
function canFire(): boolean {
  return ready && !userPause && rl(current) === 0 && !matchInfo?.result && !EMP[current].empty && !isOut(current);
}

/** Match ids of guns fired here and not yet seen reloading in the match, until when (ms) to wait for it. */
const firePending = new Map<number, number>();

/** Q and E: the next or the previous gun that is armed (M3: empty slots are passed over). */
function step(dir: number) {
  for (let k = 1; k <= EMP.length; k++) {
    const i = (((current + dir * k) % EMP.length) + EMP.length) % EMP.length;
    if (!EMP[i].empty && !garrisons(i)) return select(i);
  }
}
/** What he says to somebody who asks for the hill's gun while nobody of ours is up there. */
const NO_HILL = ["Nobody of ours is on the hill. Send a company {hill}, and the great gun is yours.", "The hill first, captain. The road on the {hill} is the way to it.", "That one comes with the hill."];
/** (While the sergeant sends them.) */
const NO_HILL_LED = ["Not ours yet, captain. A company goes up the hill, and the great gun comes with it.", "That one comes with the hill. They are on their way."];
let hillAsked = 0;

function select(i: number) {
  endRide();
  cancelCharge();
  const prev = current;
  const wasSight = view === "sight";
  if (i >= EMP.length || garrisons(i)) return;
  // The fifth gun is the hill's: whoever wants it has to have the hill.
  if (i === HILL_SLOT && EMP[i].empty && hillHere()) {
    sound.dryClick();
    const no = sergeantLeads() ? NO_HILL_LED : NO_HILL;
    voice.say(no[hillAsked++ % no.length].replace("{hill}", ownSide(HILL_ROAD)), { prio: 2, key: "no-hill", again: 5000 });
    return;
  }
  // (An empty place is for a captain who buys by hand.)
  if (purseOn() && EMP[((i % EMP.length) + EMP.length) % EMP.length]?.empty) return;
  current = ((i % EMP.length) + EMP.length) % EMP.length;
  if (current !== prev) sound.ui("switch");
  view = "sight";
  spot.primed = false;
  keyVel.yaw = keyVel.pitch = 0;
  if (isMatch() && (current !== prev || !wasSight)) man(current, wasSight ? prev : -1);
  else if (mode === "practice") rangeMan();
  updateHud(true);
}

/**
 * In a match: ride gun `e` (-1: none, in the overview), leaving gun `left`
 * where you put it. Every gun you do not ride fires at enemy minions near
 * your walls on its own, so you take a gun as it points: it swings back to
 * where you last wanted it at its own rate.
 */
function man(e: number, left: number) {
  const g = matchInfo?.guns;
  const id = e >= 0 ? gid(e) : -1;
  if (e >= 0 && g && g.length >= (id + 1) * 2) aims[e] = clampAim({ yaw: g[id * 2], pitch: g[id * 2 + 1] }, EMP[e], weaponOf(EMP[e]));
  send({ t: "input", input: { kind: "man", emplacement: id, left: left >= 0 ? { emplacement: gid(left), yaw: aims[left].yaw, pitch: aims[left].pitch } : undefined } });
}

/** The Practice range's register needs to know which gun you ride (its salvo leaves that one's aim alone). */
function rangeMan() {
  send({ t: "input", input: { kind: "man", emplacement: view === "sight" ? gid(current) : -1 } });
}

/**
 * Routes and bridges are named from castle 1's side (its left is +x). The
 * guest online holds castle 0 and faces the other way, so its left is the
 * match's right: the HUD speaks the player's own sides (the same swap both ways).
 */
const ownSide = (r: RouteName): RouteName => (ME === 0 && r !== "centre" ? (r === "left" ? "right" : "left") : r);

/**
 * What you just ordered, shown at once and kept over the reports until one carries it or PENDING_MS pass (then the report wins):
 * a report made before the input was applied would otherwise light the old state again. Roads are in match terms.
 */
const PENDING_MS = 1500;
const pending: { order: { v: number; at: number } | null; route: { v: RouteName; at: number } | null; barracks: Map<number, { v: number; at: number }> } = { order: null, route: null, barracks: new Map() };
function holdBarracksRoad(plot: number, route: RouteName) {
  const v = ROUTE_NAMES.indexOf(route);
  pending.barracks.set(plot, { v, at: performance.now() });
  if (matchInfo && matchInfo.barracks.length > plot * 2 + 1) {
    matchInfo.barracks = Int8Array.from(matchInfo.barracks);
    matchInfo.barracks[plot * 2 + 1] = v;
    updateWaves();
  }
}
/** Lay the orders still waiting to be seen over a fresh report. */
function applyPending(m: MatchInfo) {
  const now = performance.now();
  const o = pending.order;
  if (o) {
    if (m.order === o.v || now - o.at > PENDING_MS) pending.order = null;
    else m.order = o.v;
  }
  const r = pending.route;
  if (r) {
    if (m.route === r.v || now - r.at > PENDING_MS) pending.route = null;
    else m.route = r.v;
  }
  let copied = false;
  for (const [plot, b] of pending.barracks) {
    if (m.barracks[plot * 2 + 1] === b.v || now - b.at > PENDING_MS || m.barracks.length <= plot * 2 + 1) pending.barracks.delete(plot);
    else {
      if (!copied) m.barracks = Int8Array.from(m.barracks);
      copied = true;
      m.barracks[plot * 2 + 1] = b.v;
    }
  }
}

/** Orders for all your waves (Ctrl+1, 2, 3) and the route of your waves that have not crossed (L). */
function giveOrder(order: number) {
  if (!playing() || !matchInfo || matchInfo.result) return;
  send({ t: "input", input: { kind: "order", order: order as Order } });
  sound.ui("order");
  guide.mark("waves");
  const text = ["Waves advance on the gate", "Waves hold at midfield", "Waves push the breach"][order];
  showNote(text, 3200);
  matchInfo.order = order;
  pending.order = { v: order, at: performance.now() };
  updateWaves();
}
/** The road of your waves that have not crossed yet and of the ones to come, as you see it (your own left and right). */
function setRoute(view: RouteName) {
  if (!playing() || !matchInfo || matchInfo.result) return;
  const route = ownSide(view);
  sound.ui("click");
  guide.mark("waves");
  showNote(`Waves take the ${view === "centre" ? "centre road" : `${view} flank`}`, 2200);
  lead.taken();
  sendRoute(route);
}
/** A road for the companies (in the match's own words for left and right). */
function sendRoute(route: RouteName) {
  if (!matchInfo) return;
  send({ t: "input", input: { kind: "route", route } });
  matchInfo.route = route;
  pending.route = { v: route, at: performance.now() };
  // The match sets every barracks of the team to it.
  for (let plot = 0; plot < matchInfo.barracks.length / 2; plot++) holdBarracksRoad(plot, route);
  updateWaves();
}

/** Online (M5): where the gun you ride points, a few times a second while it turns, so your friend sees it move. */
const aimSent = { yaw: NaN, pitch: NaN, at: 0, slot: -1 };
function sendAim(now: number) {
  // (A giant turns to where his captain looks, whoever is watching.)
  if ((mode !== "online" && !isGiant(EMP[current].weapon)) || view !== "sight" || ride || EMP[current].empty || matchInfo?.result) return;
  const a = aims[current];
  const moved = aimSent.slot !== current || Math.abs(a.yaw - aimSent.yaw) > 0.003 || Math.abs(a.pitch - aimSent.pitch) > 0.003;
  if (!moved || now - aimSent.at < 250) return;
  aimSent.yaw = a.yaw;
  aimSent.pitch = a.pitch;
  aimSent.at = now;
  aimSent.slot = current;
  send({ t: "input", input: { kind: "aim", emplacement: gid(current), yaw: a.yaw, pitch: a.pitch } });
}

// ---- camera and aim help ---------------------------------------------------------
/** Test hook (the screenshot tools): a fixed camera, eye and target, instead of the player's view. */
let testCamera: { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov: number } | null = null;
/** Test hook: a mortar's charge held without a key (the screenshot tools). */
let testHold = false, testLevel = 0;

function cameraPose(now: number, dt: number): CameraPose {
  if (testCamera) return { mode: "free", ...testCamera };
  if (mode === null || mode === "show") return titlePose(now);
  if (front.page === "brief" || front.page === "end") return platePose();
  if (ride) {
    const p = ridePose(now, dt);
    if (p) return p;
  }
  if (follow) {
    const p = followPose(now, dt);
    if (p) return p;
  }
  if (view === "overview") return { mode: "overview" as const };
  const e = EMP[current], a = aims[current];
  if (e.weapon === "mortar") return mortarPose(dt);
  if (isEngine(e.weapon) && !e.empty) return enginePose(dt);
  if (isGiant(e.weapon) && !e.empty) return giantPose(dt);
  const [dx, dy, dz] = aimDir(a.yaw, a.pitch), E = eyeOf(e.weapon);
  return { mode: "sight" as const, x: e.x - dx * E.back, y: e.y + E.up - dy * E.back, z: e.z - dz * E.back, yaw: a.yaw, pitch: a.pitch - sightOf(weaponOf(e), e.barrel).down, fov: fov[current] };
}

/** Smooth 0..1 step. */
function smooth01(u: number): number {
  const c = u < 0 ? 0 : u > 1 ? 1 : u;
  return c * c * (3 - 2 * c);
}

/** How near and how far the mortar's spotter may look along the bearing (m). */
const LOOK_NEAR = 12, LOOK_FAR = 180;

/**
 * The mortar's spotter (after M5): over the keep, looking along the bearing at
 * the ground as far out as you look; look close and the spotter steps onto the
 * front wall (a few metres to the side of the gun over the gate) to see over
 * the battlements. The charge never moves the camera: only where you look does.
 */
function mortarPose(dt: number): CameraPose {
  const e = EMP[current], a = aims[current];
  const [fx, , fz] = aimDir(a.yaw, 0);
  const D = lookD[current];
  const gx = e.x + fx * D, gz = e.z + fz * D;
  const gy = renderer.groundAt(gx, gz);
  // Where the castle's front wall crosses the bearing (castle 1 faces +z, castle 0 -z).
  const dir = e.z < -DIST / 2 ? 1 : -1;
  const frontZ = (dir > 0 ? -DIST : 0) + dir * CASTLE_SHAPE.half;
  const along = fz * dir > 0.2 ? Math.min(40, Math.max(4, (frontZ - e.z) / fz)) : 12;
  // 0: on the wall, looking down at the ground before the gate; 1: over the keep, looking out over the field.
  const t = smooth01((D - 16) / 34);
  // Never as far out as where it looks (the mortar turned well to the side meets its front wall far along the bearing).
  const f = Math.min(along - 1.2 + (-4 - (along - 1.2)) * t, D - 6);
  const h = 13.5 + 13.5 * t;
  const side = 3.2 * (1 - t);
  const x = e.x + fx * f - fz * side, y = e.y + h, z = e.z + fz * f + fx * side;
  if (!spot.primed) Object.assign(spot, { x, y, z, tx: gx, ty: gy, tz: gz, primed: true });
  const k = 1 - Math.exp(-dt * 7);
  spot.x += (x - spot.x) * k;
  spot.y += (y - spot.y) * k;
  spot.z += (z - spot.z) * k;
  spot.tx += (gx - spot.tx) * k;
  spot.ty += (gy - spot.ty) * k;
  spot.tz += (gz - spot.tz) * k;
  return { mode: "free", x: spot.x, y: spot.y, z: spot.z, tx: spot.tx, ty: spot.ty + 0.5, tz: spot.tz, fov: fov[current] };
}

/** Phase 5: beside an engine: behind it and to one side, looking along its bearing as far out as you look; as the arm comes over, a step back and a look up. */
let lookUp = 0;
function enginePose(dt: number): CameraPose {
  const e = EMP[current], a = aims[current];
  const [fx, , fz] = aimDir(a.yaw, 0), D = lookD[current], s = swingOf(current);
  lookUp += ((s.on ? 1 : 0) - lookUp) * (1 - Math.exp(-dt * (s.on ? 3 : 1.6)));
  const p = besideEngine(e, a.yaw, engineFloor(current), D, renderer.groundAt(e.x + fx * D, e.z + fz * D), lookUp);
  if (!spot.primed) Object.assign(spot, p, { primed: true });
  const k = 1 - Math.exp(-dt * 7);
  for (const c of ["x", "y", "z", "tx", "ty", "tz"] as const) spot[c] += (p[c] - spot[c]) * k;
  return { mode: "free", x: spot.x, y: spot.y, z: spot.z, tx: spot.tx, ty: spot.ty, tz: spot.tz, fov: fov[current] + (62 - fov[current]) * lookUp, seat: true };
}

/** 5.4: over a giant's shoulder, going where he goes: his head, his hand and what he is to hit in one picture. */
function giantPose(dt: number): CameraPose {
  const e = EMP[current], a = aims[current], [fx, , fz] = aimDir(a.yaw, 0), D = lookD[current];
  const o = mountOf(timeline.giants.data, timeline.giants.count, ME), at = o < 0 ? ([e.x, e.y - 3, e.z] as [number, number, number]) : partOf(timeline.giants.data, o, Limb.Chest);
  const p = overShoulder(at, a.yaw, D, renderer.groundAt(at[0] + fx * D, at[2] + fz * D));
  // (Never in the ground: he stoops, and the field is not flat.)
  p.y = Math.max(p.y, renderer.groundAt(p.x, p.z) + 1.6);
  if (!spot.primed) Object.assign(spot, p, { primed: true });
  // He sways as he walks: enough of it comes through to feel it.
  const k = 1 - Math.exp(-dt * 5);
  for (const c of ["x", "y", "z", "tx", "ty", "tz"] as const) spot[c] += (p[c] - spot[c]) * k;
  return { mode: "free", x: spot.x, y: spot.y, z: spot.z, tx: spot.tx, ty: spot.ty, tz: spot.tz, fov: fov[current], seat: true };
}

/** 5.4: his shoulder goes where he goes: the place of it, for the marks on the ground and the plan. */
function seatGiant() {
  const o = mountOf(timeline.giants.data, timeline.giants.count, ME), e = EMP[GIANT_SLOT];
  if (o < 0 || !e) return;
  const [x, , z] = partOf(timeline.giants.data, o, Limb.Pelvis);
  e.x = x;
  e.z = z;
  e.y = renderer.groundAt(x, z) + GIANT_RIDE.up;
}

/** Seconds of flight to a hit on a path sampled every 2 ticks. */
function pathTime(path: Float32Array, hit: PathHit): number {
  const i = hit.index;
  const ax = path[i * 3], ay = path[i * 3 + 1], az = path[i * 3 + 2];
  const bx = path[i * 3 + 3] ?? ax, by = path[i * 3 + 4] ?? ay, bz = path[i * 3 + 5] ?? az;
  const seg = Math.hypot(bx - ax, by - ay, bz - az);
  const frac = seg > 0 ? Math.min(1, Math.hypot(hit.x - ax, hit.y - ay, hit.z - az) / seg) : 0;
  return ((i + frac) * 2) / 60;
}

/** The path up to its hit, ending exactly at the hit point. */
function cutPath(path: Float32Array, hit: PathHit): Float32Array {
  const out = new Float32Array((hit.index + 2) * 3);
  out.set(path.subarray(0, (hit.index + 1) * 3));
  out[(hit.index + 1) * 3] = hit.x;
  out[(hit.index + 1) * 3 + 1] = hit.y;
  out[(hit.index + 1) * 3 + 2] = hit.z;
  return out;
}

/**
 * 3.5: does your spotter's tower work (the long gun's aim help, the mortar's wind ring, the mason's eye on their
 * castle)? The Practice range has no match: it counts as standing there, and so does the guided match, whose coach tells
 * you to hold C on their keep (the lesson must not send you to a tower you have no way to build yet).
 */
function spotterWorks(): boolean {
  return !isMatch() || mode === "guided" || !matchInfo || matchInfo.spotter?.[ME] !== false;
}

let predicted: { x: number; y: number; z: number } | null = null;
/** 3.5: where the mortar's wind ring is drawn now (null: not drawn), for the checks. */
let windRingAt: { x: number; y: number; z: number } | null = null;
function updateAimHelp() {
  windRingAt = null;
  const e = EMP[current], w = weaponOf(e), a = aims[current];
  const showing = view === "sight" && !follow && !ride && !e.empty && !ropeEye.on && mode !== "show" && !front.page;
  aimHit = null;
  let marker: { x: number; y: number; z: number; nx?: number; ny?: number; nz?: number } | null = null;
  if (!showing) {
    renderer.setMortarAim(null, null, 0, true);
    renderer.setAimArc(null);
    renderer.setReach(null);
  } else if (isEngine(e.weapon)) {
    engineHelp(e, w, a);
  } else if (isGiant(e.weapon)) {
    giantHelp(e, a);
  } else if (e.weapon === "mortar") {
    renderer.setReach(null);
    // After M5: the mortar's own marks (the bearing, the charge ring); the last landing below as for any gun.
    mortarHelp(e, w, a);
  } else {
    renderer.setMortarAim(null, null, 0, true);
    renderer.setReach(null);
    const m = muzzle(e, a.yaw, a.pitch);
    const d = aimDir(a.yaw, a.pitch);
    const sv = e.weapon === "longGun" ? spinVector(a.yaw, spin, w.spinRate) : null;
    const v: [number, number, number] = [d[0] * w.speed, d[1] * w.speed, d[2] * w.speed];
    const coef = flightCoef(w.projectile);
    // The whole flight, stopped where it first hits masonry or the ground.
    let path = predictPath(m, v, sv, wind.x, wind.z, coef, 12, 2);
    const hit = renderer.castPath(path);
    if (hit) path = cutPath(path, hit);
    flightSeconds = hit ? pathTime(path, hit) : 0;
    if (helpNow() === "eye") {
      // By eye: nothing drawn. The marks on the sight say what the ball does; how far off a thing is, the gunner judges.
      renderer.setAimArc(null);
      predicted = null;
    } else if (aimHelp === "full") {
      renderer.setAimArc(path);
      aimHit = hit;
      predicted = hit ? { x: hit.x, y: hit.y, z: hit.z } : null;
      marker = hit ? { x: hit.x, y: hit.y, z: hit.z, nx: hit.nx, ny: hit.ny, nz: hit.nz } : predicted;
    } else {
      // Ranked style: only the first part of the flight (still stopped by walls).
      // 3.5: the long gun's partial arc lasts a full second with your spotter's tower working, half a second without; other guns keep their own.
      // The quality pass: each now ARC_SHARE of that (less help: the gunner reads more of the flight), the guided match as before.
      const secs = (e.weapon === "longGun" ? (spotterWorks() ? SPOTTER.arcSeconds : SPOTTER.arcSecondsAlone) : w.arcSeconds) * (mode === "guided" ? 1 : ARC_SHARE);
      const part = predictPath(m, v, sv, wind.x, wind.z, coef, secs, 2);
      const ph = renderer.castPath(part);
      renderer.setAimArc(ph ? cutPath(part, ph) : part);
      predicted = null;
    }
  }
  // By eye: where your last shot fell stays marked until the next one comes down, which is what you correct from (no trail: you
  // saw it go). With the first part of the flight: trail and landing for a while after it comes down. The easy one: always.
  const help = helpNow();
  const fresh = help === "full" || (help === "partial" && (mode === "guided" || clock() - marksAt[current] < marksHold(w.reload / 60) * 1000));
  renderer.setGhostTrail(showing && fresh ? trails[current] : null);
  // Full aim help marks where this shot will land; the others where the last one landed (the mortar's charge ring is its own).
  if (marker) renderer.setLandingMarker(marker, 0);
  else renderer.setLandingMarker(showing && (fresh || help === "eye") ? landing[current] : null);
  const guns = isMatch() ? matchInfo?.guns : undefined;
  for (let i = 0; i < ALL_EMP.length; i++) {
    // The renderer's guns go by match id; yours are your slots from BASE on.
    const slot = i - BASE;
    const yours = slot >= 0 && slot < EMP.length;
    const riding = yours && slot === current && view === "sight";
    if (guns && !riding && guns.length >= (i + 1) * 2) renderer.setWeaponPose(i, guns[i * 2], guns[i * 2 + 1], false);
    else if (yours) renderer.setWeaponPose(i, aims[slot].yaw, aims[slot].pitch, slot === current);
  }
}

/**
 * Phase 5: an engine's marks. The bearing along the ground, and across it a line where what is in the box throws, if it is let
 * go well: it runs out over the field, up the walls and over them as the box fills, and stays while the arm comes over. (The
 * owner found the sketch, which had neither, hard to aim. The wind and the moment are still the gunner's, and with a catapult
 * where the men will be by the time it comes down.)
 */
function engineHelp(e: Emplacement, w: ReturnType<typeof weaponOf>, a: AimState) {
  const [fx, , fz] = aimDir(a.yaw, 0), floor = engineFloor(current), S = scaleOf(e, floor);
  renderer.setMortarAim({ x: e.x, z: e.z, dx: fx, dz: fz, near: Math.max(8, S.near * 0.5), far: S.far }, null, 0, true);
  const live = !!charging && charging.slot === current && needle >= 0, swinging = swingOf(current).on;
  const n = live ? needle : lastNeedle[current] >= 0 ? lastNeedle[current] : 0.5, lay = layOf(e, floor, n);
  if (live) chargeRange = lay.range;
  const line = live || swinging;
  renderer.setReach(line ? { x: e.x, z: e.z, dx: fx, dz: fz, far: lay.range } : null);
  // The flight, for the camera that rides the stone and the easy aim help.
  const l = leaves(e.weapon as EngineKind, lay.charge), from: [number, number, number] = [e.x + fx * (l.z + foreOf(e.weapon as EngineKind)), floor + l.y, e.z + fz * (l.z + foreOf(e.weapon as EngineKind))];
  const easy = aimHelp === "full", coef = flightCoef(w.projectile);
  let path = predictPath(from, [fx * l.vz, l.vy, fz * l.vz], null, easy ? wind.x : 0, easy ? wind.z : 0, coef, 12, 2);
  const hit = renderer.castPath(path);
  if (hit) path = cutPath(path, hit);
  const c = path.length;
  predicted = hit ? { x: hit.x, y: hit.y, z: hit.z } : { x: path[c - 3], y: path[c - 2], z: path[c - 1] };
  flightSeconds = hit ? pathTime(path, hit) : 5;
  if (easy) aimHit = hit;
  renderer.setAimArc(easy && (live || swinging) ? path : null);
}

/** 5.4: a giant's marks: the bearing along the ground, and across it a line where he throws to, running out as you hold on. */
function giantHelp(e: Emplacement, a: AimState) {
  const [fx, , fz] = aimDir(a.yaw, 0), live = !!charging && charging.slot === current && needle >= 0;
  renderer.setMortarAim({ x: e.x, z: e.z, dx: fx, dz: fz, near: THROWS.near, far: THROWS.far }, null, 0, true);
  const range = askFor(live ? needle : lastNeedle[current] >= 0 ? lastNeedle[current] : 0.5).range;
  if (live) chargeRange = range;
  renderer.setReach(live ? { x: e.x, z: e.z, dx: fx, dz: fz, far: range } : null);
  predicted = { x: e.x + fx * range, y: renderer.groundAt(e.x + fx * range, e.z + fz * range), z: e.z + fz * range };
  renderer.setAimArc(null);
}

/**
 * The mortar's marks (after M5): the bearing along the ground from its nearest
 * range to its farthest. By eye (phase 5) that is all: the distances are on
 * the meter, and how far off the thing is you judge. With the middle aim help,
 * while the charge goes in, a soft patch shows where the shell would come down
 * in still air (the wind is the gunner's to read); with the easy one it is the
 * true landing, with the burst's reach and the whole flight.
 */
function mortarHelp(e: Emplacement, w: ReturnType<typeof weaponOf>, a: AimState) {
  const [fx, , fz] = aimDir(a.yaw, 0);
  const table = rangeTable(e);
  const bearing = { x: e.x, z: e.z, dx: fx, dz: fz, near: Math.max(6, nearestClear(e, a.yaw)), far: table.range[table.range.length - 1] };
  const live = !!charging && charging.slot === current && needle >= 0;
  // Not charging, the flight is still worked out (and not shown) for where you let go last, or the middle of the
  // meter before your first shell: the fuse keys start from its flight time, and the shell ride frames its landing.
  const m = live ? needle : lastNeedle[current] >= 0 ? lastNeedle[current] : 0.5;
  const lay = mortarLay(e, m, a.yaw);
  if (live) chargeRange = lay.range;
  const speed = w.minSpeed + (w.speed - w.minSpeed) * lay.charge;
  const d = aimDir(a.yaw, lay.pitch);
  const easy = aimHelp === "full";
  const burstAt = fuseTicks > 0 ? fuseTicks / 60 : Infinity;
  const coef = flightCoef(w.projectile);
  let path = toGround(predictPath(muzzle(e, a.yaw, lay.pitch), [d[0] * speed, d[1] * speed, d[2] * speed], null, easy ? wind.x : 0, easy ? wind.z : 0, coef, Math.min(12, burstAt), 2), coef.gravity);
  const hit = renderer.castPath(path);
  if (hit) path = cutPath(path, hit);
  const n = path.length;
  const p = hit ? { x: hit.x, y: hit.y, z: hit.z } : { x: path[n - 3], y: path[n - 2], z: path[n - 1] };
  flightSeconds = hit ? pathTime(path, hit) : burstAt < 12 ? burstAt : 0;
  predicted = p;
  if (easy) aimHit = hit;
  // 3.5: with your spotter's tower working, a second, fainter ring shows where the shell would come down in the wind now.
  let windAt: { x: number; y: number; z: number } | null = null;
  if (live && helpNow() === "partial" && spotterWorks()) {
    let wp = toGround(predictPath(muzzle(e, a.yaw, lay.pitch), [d[0] * speed, d[1] * speed, d[2] * speed], null, wind.x, wind.z, coef, Math.min(12, burstAt), 2), coef.gravity);
    const wh = renderer.castPath(wp);
    if (wh) wp = cutPath(wp, wh);
    const wn = wp.length;
    windAt = wh ? { x: wh.x, y: wh.y, z: wh.z } : { x: wp[wn - 3], y: wp[wn - 2], z: wp[wn - 1] };
  }
  windRingAt = windAt;
  renderer.setMortarAim(bearing, live && helpNow() !== "eye" ? p : null, easy && w.burst ? w.burst.radius : RING_SOFT, !easy, windAt);
  renderer.setAimArc(live && easy ? path : null);
}

/**
 * A predicted path (a point every 2 ticks) stops at height 0, level ground;
 * where the valley lies lower (most of the field is a little below 0, the
 * stream nearly 2 m) it is carried on down to the ground, so the cast finds
 * where it comes down: the ring lies on the ground, and the flight time the
 * fuse keys start from is known.
 */
function toGround(path: Float32Array, gravity: number): Float32Array {
  const n = path.length / 3;
  if (n < 2) return path;
  let x = path[n * 3 - 3], y = path[n * 3 - 2], z = path[n * 3 - 1];
  if (y > 0.01 || y <= renderer.groundAt(x, z)) return path; // still in the air (time ran out), or already in the ground
  const dt = 2 / 60;
  let vx = (x - path[n * 3 - 6]) / dt, vy = (y - path[n * 3 - 5]) / dt, vz = (z - path[n * 3 - 4]) / dt;
  const more: number[] = [];
  for (let i = 0; i < 60 && y > renderer.groundAt(x, z) - 0.3; i++) {
    vy -= G * gravity * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    more.push(x, y, z);
  }
  const out = new Float32Array(path.length + more.length);
  out.set(path);
  out.set(more, path.length);
  return out;
}

/** The keep's top storey is its roof. */
const KEEP_TOP_COURSE = KEEP_STOREYS[KEEP_STOREYS.length - 1] - 1;
const PART_NAMES: Record<Stone["part"], string> = {
  wall: "wall",
  tower: "tower",
  keep: "keep",
  merlon: "battlements",
  house: "house",
  roof: "roof",
  gate: "gate",
  floor: "keep roof",
  storey: "keep floor",
  banner: "banner",
  bridge: "bridge",
  buttress: "buttress",
  organ: "works",
  gallery: "gallery",
};

/** "the target keep, 151 m" for the HUD. */
function describeHit(h: PathHit | null): string {
  if (!h) return "";
  const e = EMP[current];
  const dist = Math.hypot(h.x - e.x, h.z - e.z);
  let what = "the ground";
  for (const c of [0, 1] as const) {
    if (h.stone < 0 && Math.abs(h.x) < 14 && Math.abs(h.z - layout.castleZ[c]) < 14) what = c === FOE ? "the target courtyard" : "your own courtyard";
  }
  const bridge = h.stone >= 0 ? layout.bridges.find((b) => h.stone >= b.first && h.stone < b.first + b.count) : undefined;
  if (bridge) {
    what = `the ${ownSide(bridge.site.name)} bridge`;
  } else if (h.stone >= 0) {
    const s = layout.stones[h.stone];
    // 3.5: a hit on an organ names it ("bell", "crane", "signal mast"), not "works".
    const organ = s && s.part === "organ" && s.organ !== undefined ? ORGAN_KINDS[s.organ] : undefined;
    const part = organ ? ORGANS[organ].name.replace(/^the /, "") : s && s.part === "storey" && s.course === KEEP_TOP_COURSE ? "keep roof" : s ? PART_NAMES[s.part] : "";
    what = s ? `${s.castle === FOE ? "the target" : "your own"} ${part}` : "rubble";
  }
  return `${what}, ${Math.round(dist)} m`;
}

/** Paper taken by the words of the page that is up (Front.room). */
let words: [number, number] = [0, 0];
/** A camera that has a point in the middle of what the page's words leave free: beside them on a wide screen, above them on one held upright. */
function beside(x: number, y: number, z: number, px: number, py: number, pz: number): CameraPose {
  const [left, foot] = words, w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), fov = foot > 0 ? 58 : h < 520 ? 35 : 45, t = Math.tan((fov * Math.PI) / 360);
  const r = Math.hypot(px - x, pz - z) || 1, dx = (px - x) / r, dz = (pz - z) / r, off = left * t * (w / h) * r;
  const down = foot > 0 ? r * Math.tan(Math.atan((y - py) / r) + Math.atan(foot * t)) : y - py;
  return { mode: "free", x, y, z, tx: px + dz * off, ty: y - down, tz: pz - dx * off, fov };
}
/** ... before a castle: from `a` radians off its front, r metres out and h up, looking at so many metres up it. */
function plate(castle: 0 | 1, a: number, r: number, h: number, look = 7.5): CameraPose {
  const cz = castle === 0 ? 0 : -DIST, dir = castle === 0 ? -1 : 1;
  // Over the words of a page held upright there is only a strip: a little further off, and so high up that the banner is in it. The walls grow out of the paper.
  if (words[1] > 0) (r *= 1.2), (look = Math.max(12, 30 - (1 - words[1]) * 0.55 * r));
  return beside(Math.sin(a) * r, h, cz + dir * Math.cos(a) * r, 0, look, cz);
}

/**
 * The title's pictures: a few slow plates of a living battle, turned like the pages of a book (turnPlates), each in a
 * light of its own: a castle from the ground against the night, from the air, or the bridge between them.
 */
const PLATES: Array<{ light: MoodId; at: (t: number) => CameraPose }> = [
  { light: "night", at: (t) => plate(0, 0.6 - t * 0.004, 66, 6, 10) },
  { light: "gold", at: (t) => plate(1, -0.72 + t * 0.004, 74, 28, 5) },
  // The middle bridge from the bank, where the two sides meet, and the brick castle beyond it.
  { light: "noon", at: (t) => beside(-14 - t * 0.08, 4.2, -48, -4, words[1] > 0 ? 4.5 : 2.5, -90) },
  { light: "winter", at: (t) => plate(0, -0.62 + t * 0.004, 68, 9, 9) },
];
/** The light of the picture behind a page: the plate's own, or on the page of choices the one that is being chosen. */
const plateLight = (): MoodId => (front.page !== "skirmish" ? PLATES[plateNo % PLATES.length].light : front.light === "day" ? "gold" : (front.light as MoodId));
function titlePose(now: number): CameraPose {
  if (!plateSince) plateSince = now;
  return PLATES[plateNo % PLATES.length].at((now - plateSince) / 1000);
}
/** Every so often the picture fades into the paper and the next comes up. */
function turnPlates(now: number) {
  if (mode !== "show" || document.body.classList.contains("unlit") || FIXED) return;
  if (!plateTurning && now - plateSince > PLATE_MS) {
    plateTurning = now;
    document.body.classList.add("turning");
  } else if (plateTurning && now - plateTurning > 1200) {
    plateTurning = 0;
    plateNo++;
    plateSince = now;
    renderer.setMood(plateLight());
    document.body.classList.remove("turning");
  }
}

/** The weapon panel's reload bar lights up for a moment when the gun is loaded. */
const weaponPanel = document.querySelector<HTMLElement>(".weapon")!;
let freshTimer: ReturnType<typeof setTimeout> | undefined;
function flashLoaded() {
  weaponPanel.classList.remove("fresh");
  void weaponPanel.offsetWidth; // restart the animation
  weaponPanel.classList.add("fresh");
  clearTimeout(freshTimer);
  freshTimer = setTimeout(() => weaponPanel.classList.remove("fresh"), 800);
}

// ---- guns knocked out (after M5) ---------------------------------------------------
/** What knocked a gun out (sim OutCause), in a word or two. */
const CAUSE_SHORT = ["", "its masonry fell", "a direct hit", "chain shot", "a shell", "a spike", "hauled off its bed"];

/** The repairs that put back the masonry under each emplacement (its sections' kinds), worked out once. */
const mountKinds = new Map<number, RepairKind[]>();
function mountRepairs(id: number): RepairKind[] {
  let k = mountKinds.get(id);
  if (k) return k;
  const e = ALL_EMP[id], sections = repairSections(layout), kinds = new Set<RepairKind>();
  if (e) for (const sec of sections) if (sec.castle === (e.z < -DIST / 2 ? 1 : 0)) for (const p of mountPieces(layout, e)) if (sec.stones.includes(p)) kinds.add(sec.kind);
  k = REPAIR_KINDS.filter((r) => kinds.has(r));
  mountKinds.set(id, k);
  return k;
}

/** How long until a gun of yours that is out is back, and the whole wait (ticks; 0: it hangs on gold or on masons). */
function backOf(i: number): { left: number; of: number } {
  const id = gid(i), st = gunOut[id * 2] ?? 0, left = Math.max(0, gunOut[id * 2 + 1] ?? 0);
  return left > 0 && (st === 1 || st === 2) ? { left, of: st === 2 ? REMOUNT.timber : REMOUNT.ticks } : { left: 0, of: 0 };
}

/** "Out: back in 24 s" (or what it waits for), for a slot of yours. */
function outShort(i: number): string {
  const id = gid(i), st = gunOut[id * 2] ?? 0, left = gunOut[id * 2 + 1] ?? 0;
  if (st === 2 && left > 0) return `Out: up on timber in ${Math.ceil(left / 60)} s`;
  if (st === 2) {
    // Masons put its masonry back, unless you turned those repairs off: then say which, and the key.
    const off = matchInfo ? mountRepairs(id).filter((r) => matchInfo!.repairs[r] === false) : [];
    return off.length ? `Out: ${off[0] === "towers" ? "tower" : off[0] === "walls" ? "wall" : off[0]} repairs off (Alt+${REPAIR_KINDS.indexOf(off[0]) + 1})` : "Out: masonry down";
  }
  if (st === 3) return "Out: needs gold";
  if (st === OUT_HANDS) return `Out: ${OUT_HANDS_TEXT[0].toLowerCase()}${OUT_HANDS_TEXT.slice(1)}`;
  return `Out: back in ${Math.max(1, Math.ceil(left / 60))} s`;
}

/**
 * The worker's report of which guns are out: the tabs and the weapon card
 * follow when it changes. (The gun models follow the GunOut and GunBack events
 * instead, which come with the frame they happen in: the report runs a couple
 * of frames ahead of what is drawn, and only the event says a gun fell.)
 */
let outSeen = "";
/** The last of the time their crew needs, in which the timber under a gun comes up out of the rubble (ticks). */
const FRAME_RISE = 12 * 60;
/** The timber under the guns whose wall is down (mounts.ts report: -1 where it stands). */
function gunTimber(out: ArrayLike<number>) {
  for (let i = 0; i < ALL_EMP.length && i * 2 + 1 < out.length; i++) {
    const left = out[i * 2 + 1];
    renderer.setGunFrame(ALL_EMP[i].id, ALL_EMP[i].empty ? 0 : left < 0 ? 1 : out[i * 2] === 2 && left > 0 && left < FRAME_RISE ? 1 - left / FRAME_RISE : 0, out[i * 2] !== 0);
  }
}
function onGunsOut(out: Int16Array) {
  gunOut = out;
  gunTimber(out);
  let key = "";
  for (let i = 0; i < out.length; i += 2) key += out[i];
  if (key === outSeen) return;
  outSeen = key;
  tabs.forEach((b, i) => {
    const o = isOut(i);
    b.classList.toggle("out", o);
  });
  updateHud(true);
}

/** A gun was knocked out (sim mounts.ts; `shot` is the shot that did it, -1 when its masonry fell): a short note, the log, a crash; the model tips over or falls with its masonry. */
function gunKnockedOut(emp: number, cause: number, shot: number) {
  const e = ALL_EMP[emp];
  if (!e) return;
  sound.woodHit(e.x, e.y, e.z, 1);
  sound.impact(e.x, e.y, e.z, cause === 1 ? 0.9 : 0.6);
  // (An engine goes over: the crash of it comes when it is on the ground.)
  if (isEngine(e.weapon)) setTimeout(() => (sound.woodHit(e.x, 1, e.z, 1), sound.thud(e.x, 1, e.z, 1)), 640 / timeScale);
  renderer.setGunOut(emp, true, cause === 1, cause === OutCause.Hauled ? hauledTo(emp) : null);
  if (cause === OutCause.Hauled) setTimeout(() => (sound.thud(e.x, 1, e.z, 0.9), sound.woodHit(e.x, 1, e.z, 1)), 1700 / timeScale);
  const slot = emp - BASE;
  const name = WEAPONS[e.weapon].name.toLowerCase();
  if (cause === OutCause.Hauled) {
    // 5.5: off its wall by a rope. (What is said of it is said where ropes are watched.)
    const mine = slot >= 0 && slot < EMP.length;
    if (!mine) hitMark("gun", null);
    if (isMatch()) logMoment(mine ? `Your ${name} was pulled off its wall` : `You pulled the enemy ${name} off its wall`, mine);
    return;
  }
  if (slot >= 0 && slot < EMP.length) {
    // (Where nothing is ever mended, or in a siege, nobody builds it a frame: REMOUNT.timber.)
    showNote(`Your ${name} is out: ${CAUSE_SHORT[cause]}${cause === 1 && isMatch() && !siege && !duel ? ", and goes up on timber" : ""}`, 4000, "bad");
    if (isMatch()) logMoment(`Your ${name} was knocked out (${CAUSE_SHORT[cause]})`, true);
  } else {
    // Your open tally's shot did it, or the masonry it brought down under the gun.
    if (tally && (shot === tally.shot || (shot < 0 && tally.landed && Math.hypot(e.x - tally.x, e.z - tally.z) < tally.r + 8))) {
      tally.guns++;
      hitMark("gun");
    }
    showNote(`Enemy ${name} ${cause === OutCause.Hauled ? CAUSE_SHORT[cause] : "silenced"}`, 3500, "good");
    if (isMatch()) logMoment(`You silenced the enemy ${name}`);
  }
}

/** The way each structure was last told to topple (Topple's direction), for where it lands when let go. */
const fallDir = new Map<number, [number, number]>();

/**
 * 3.4: what a keep or tower giving way does in the world: a low groan in the half second before (Strain), a deep creak
 * as it leans (Topple), then, as its stones are let go (Released), the rush and a ground shock and the camera shaking
 * with the distance; the great cloud is the renderer's. With `notes` the page also says so and logs it (a replay only
 * has the sounds). A crush is told when it comes and falls at once (its Released follows).
 */
function structureEvent(kind: number, structure: number, c: number, d: number, notes: boolean) {
  const s = STRUCTS[structure | 0];
  if (!s) return;
  const mine = s.castle === ME;
  const words = structureWords(s, mine);
  const y = s.kind === "keep" ? 8 : 5;
  const live = notes && !matchInfo?.result;
  if (kind === EventKind.Strain) {
    sound.structureGroan(s.cx, y, s.cz);
    if (live) {
      showNote(words.groan, 4000, mine ? "bad" : "good");
      logMoment(words.groan, mine);
    }
  } else if (kind === EventKind.Saved) {
    if (live && mine) {
      showNote(words.saved, 4000);
      logMoment(words.saved);
    }
  } else if (kind === EventKind.Topple) {
    fallDir.set(structure | 0, [c, d]);
    sound.structureCreak(s.cx, y, s.cz);
    if (live) {
      showNote(words.falling, 5000, mine ? "bad" : "good");
      logMoment(words.falling, mine);
    }
  } else if (kind === EventKind.Crush) {
    if (live) {
      showNote(words.falling, 5000, mine ? "bad" : "good");
      logMoment(words.falling, mine);
    }
  } else if (kind === EventKind.Released) {
    const dir = fallDir.get(structure | 0) ?? [0, 0];
    fallDir.delete(structure | 0);
    const at = fallLanding({ cx: s.cx, cz: s.cz, baseY: 0, topY: 20, footY: 0, weakest: -1 }, dir[0], dir[1]);
    sound.structureFall(at.x, 2, at.z, s.kind === "keep" ? 1 : 0.6);
    const ear = renderer.listener();
    shake = { at: clock(), s: fallShake(Math.hypot(at.x - ear.x, at.z - ear.z)), long: true };
  }
}

/**
 * 3.3: what powder does in the world. A rope creaks as your boy hoists a keg to your gun, a keg is set down in a box,
 * a magazine blows (the loudest sound in the game: heard from anywhere in the valley), a mill bursts. With `notes`
 * the page also says so and logs it (a replay only has the sounds).
 */
function powderEvent(kind: number, a: number, b: number, c: number, d: number, notes: boolean) {
  if (kind === EventKind.Hoist || kind === EventKind.Boxed) {
    const e = ALL_EMP[a];
    if (!e || castleOfEmp(e) !== ME) return;
    if (kind === EventKind.Hoist) sound.hoist(e.x, e.y, e.z);
    else sound.kegSet(e.x, e.y, e.z);
  } else if (kind === EventKind.MagazineBlew || kind === EventKind.MillBlew) {
    // [castle, plot, stock, shot]
    const at = plotCentre(a, b);
    const mine = a === ME;
    if (kind === EventKind.MagazineBlew) {
      sound.magazineBlow(at.x, 2, at.z, c / 120);
      if (notes) {
        const n = magazineBlewNote(mine, c);
        showNote(n.note, 5000, mine ? "bad" : "good");
        logMoment(n.log, mine);
      }
    } else {
      sound.millBlow(at.x, 2, at.z);
      if (notes) {
        const n = millBlewNote(mine);
        showNote(n.note, 4000, mine ? "bad" : "good");
        logMoment(n.log, mine);
      }
    }
  } else if (kind === EventKind.KegBurst) {
    // The burst itself is an Explosion event (heard and shaken there); a note when it is one of your boys.
    if (notes && matchInfo?.boys) {
      const bs = matchInfo.boys;
      for (let o = 0; o + BOY_STRIDE <= bs.length; o += BOY_STRIDE) {
        if (bs[o] === ME && bs[o + 1] === a) {
          showNote(KEG_BOY_NOTE, 3500, "bad");
          logMoment(KEG_BOY_NOTE, true);
          break;
        }
      }
    }
  }
}

/** A knocked-out gun's crew has it back (`timber`: on a frame, its wall still down). */
function gunBack(emp: number, timber = false) {
  const e = ALL_EMP[emp];
  if (!e) return;
  renderer.setGunOut(emp, false);
  const slot = emp - BASE;
  if (slot >= 0 && slot < EMP.length && !e.empty) {
    // Its crew has it on its mount again and loads it from empty: the loaded clack comes when it is ready.
    showNote(`Your ${WEAPONS[e.weapon].name.toLowerCase()} is back${timber ? " on timber" : ""}, reloading`, 2600);
  }
}

// ---- the household (3.6) -----------------------------------------------------------
/** Names by person id, and the notes about your own people lost and replaced (household.ts). */
const householdBook = new HouseholdBook();
const householdNotes = new HouseholdNotes(householdBook, (index) => ALL_EMP[index]?.weapon);
/** The kind of every station of both castles (StationKind, +8 for castle 1), from the first report. */
let stationKinds: Int8Array = new Int8Array(0);
/** What you chose to replace first, shown at once and kept over the reports until one carries it (as orders are). */
let pendingFirst: { v: FirstKind; at: number } | null = null;
const hhPanel = $("household");

/** A castle's household events from the frame: yours become notes, theirs count in your shot's report. */
function householdEvent(kind: number, a: number, b: number, _c: number, d: number, tick: number) {
  if (!playing()) return;
  if (kind === EventKind.HouseholdDown) {
    if (a === ME) householdNotes.down(d, tick);
    else if (a === FOE && tally) {
      // Their station kinds are fixed at the start (the worker sends them once): a trade's men by name, the rest as crew.
      const k = (stationKinds[b] ?? 0) & 7;
      if (k === StationKind.Mason) tally.masons++;
      else if (k === StationKind.Boy) tally.boys++;
      else tally.crew++;
      hitMark("man");
    }
  } else if (kind === EventKind.HouseholdUp) {
    if (a === ME) householdNotes.up(d, tick);
  } else if (kind === EventKind.Reserve) {
    // a: the team whose reserve ran dry, or (b 1) gained one back from none.
    if (a === ME && b !== 1) householdNotes.reserveDry();
  }
}
/** The notes due now (frame time: a loss waits a moment for others of the same blow); a replacement is named only while no other note is up. */
function flushHouseholdNotes(tick: number) {
  if (!playing() || !matchInfo) return;
  const quiet = performance.now() - lastNoteAt > 3000;
  for (const n of householdNotes.flush(tick, matchInfo.household?.reserve ?? 1, quiet)) {
    showNote(n.text, n.ms);
    logMoment(n.text, !/ takes /.test(n.text));
  }
}
/** What a new match report says about the household: the crews to the renderer, the roster to the book and the panel. */
function householdMatch(info: MatchInfo) {
  renderer.setCrews(info.crews);
  if (info.stationKinds) stationKinds = info.stationKinds;
  if (info.household) {
    householdBook.learn(info.household);
    if (!hhPanel.hidden) renderHousehold();
  }
}
/** A new world: forget the people and the crews. */
function householdReset() {
  householdBook.clear();
  householdNotes.clear();
  stationKinds = new Int8Array(0);
  pendingFirst = null;
  hhPanel.hidden = true;
  renderer.setCrews(null);
}
/** A gun's place for the panel: the number it answers to and what it is ("2 Mortar"). */
function hhGunName(index: number): string | null {
  const e = ALL_EMP[index];
  const slot = index - BASE;
  if (!e || slot < 0 || slot >= SLOTS) return null;
  const n = numbersNow()[slot];
  return `${n ? `${n} ` : ""}${WEAPONS[e.weapon].name}`;
}
let hhShown = "";
function renderHousehold() {
  const r = matchInfo?.household;
  if (!r) return;
  const model = panelModel(r, hhGunName);
  const first = pendingFirst && performance.now() - pendingFirst.at < PENDING_MS && r.first !== pendingFirst.v ? pendingFirst.v : r.first;
  if (pendingFirst && (r.first === pendingFirst.v || performance.now() - pendingFirst.at >= PENDING_MS)) pendingFirst = null;
  const key = JSON.stringify([model, first]);
  if (key === hhShown) return;
  hhShown = key;
  const list = $("hh-list");
  list.textContent = "";
  for (const line of model.lines) {
    const row = document.createElement("div");
    row.className = line.head ? "hh-row head" : "hh-row";
    const label = document.createElement("span");
    label.className = "hh-label";
    label.textContent = line.label;
    row.append(label);
    if (!line.head) {
      const people = document.createElement("span");
      people.className = "hh-people";
      for (const p of line.people) {
        const el = document.createElement("span");
        el.className = `hh-p ${p.state}`;
        el.append(p.text);
        // A gun's men show their skill (the first character of a gun's label is its slot's number).
        if (p.state === "post" && line.label[0] >= "0" && line.label[0] <= "9") {
          const pips = document.createElement("span");
          pips.className = "pips";
          pips.title = skillName(p.level);
          for (let i = 0; i < 3; i++) {
            const dot = document.createElement("i");
            if (i < p.level) dot.className = "on";
            pips.append(dot);
          }
          el.append(pips);
        }
        people.append(el);
      }
      row.append(people);
    }
    list.append(row);
  }
  const res = $("hh-reserve");
  res.textContent = model.reserve;
  res.classList.toggle("dry", r.reserve <= 0);
  for (const b of document.querySelectorAll<HTMLButtonElement>("#household [data-first]")) b.setAttribute("aria-pressed", String(b.dataset.first === first));
}
function openHousehold() {
  if (!playing() || !matchInfo?.household) return;
  hhPanel.hidden = false;
  document.exitPointerLock?.(); // its buttons are for the mouse
  hhShown = "";
  renderHousehold();
}
function closeHousehold() {
  hhPanel.hidden = true;
}
function toggleHousehold() {
  if (hhPanel.hidden) openHousehold();
  else closeHousehold();
}
$("household-btn").addEventListener("click", () => {
  $<HTMLButtonElement>("household-btn").blur();
  toggleHousehold();
});
$("household-close").addEventListener("click", closeHousehold);
for (const b of document.querySelectorAll<HTMLButtonElement>("#household [data-first]")) {
  b.addEventListener("click", () => {
    b.blur();
    if (!playing() || !matchInfo || matchInfo.result) return;
    const first = b.dataset.first as FirstKind;
    send({ t: "input", input: { kind: "household", first } });
    sound.ui("click");
    pendingFirst = { v: first, at: performance.now() };
    hhShown = "";
    renderHousehold();
  });
}

/** The weapon card's crew line: two figures (filled at his post, hollow for an empty post, a dot for a replacement on his way) and skill pips. */
let crewShown = "";
function setCrewCard(c: CrewReport | null) {
  const line = $("w-crew"), note = $("w-crew-note");
  const key = c ? `${c.men}|${c.level}|${c.way}` : "";
  if (key === crewShown) return;
  crewShown = key;
  line.hidden = !c;
  const text = c ? crewShortLine(c.men) : "";
  note.hidden = !text;
  note.textContent = text;
  if (!c) return;
  const SVG: Record<string, string> = {
    man: '<svg viewBox="0 0 14 18" aria-hidden="true"><g class="man"><circle cx="7" cy="4" r="3"/><path d="M2 17v-5a5 5 0 0 1 10 0v5z"/></g></svg>',
    empty: '<svg viewBox="0 0 14 18" aria-hidden="true"><g class="hollow" stroke-width="1.3"><circle cx="7" cy="4" r="2.7"/><path d="M2.4 16.4v-4.4a4.6 4.6 0 0 1 9.2 0v4.4z"/></g></svg>',
    way: '<svg viewBox="0 0 14 18" aria-hidden="true"><circle class="way" cx="7" cy="10" r="2.6"/></svg>',
  };
  const men = $("w-men");
  men.innerHTML = crewPosts(c).map((p) => SVG[p]).join("");
  men.title = crewTitle(c);
  men.setAttribute("aria-label", crewTitle(c));
  $("ws-men").title = `${crewTitle(c)}. ${CREW_TIP}`;
  const skill = $("w-skill");
  skill.hidden = c.men === 0;
  skill.textContent = "";
  for (let i = 0; i < 3; i++) {
    const dot = document.createElement("i");
    if (i < c.level) dot.className = "on";
    skill.append(dot);
  }
  skill.title = `${skillName(c.level)} crew`;
  skill.setAttribute("aria-label", `${skillName(c.level)} crew`);
  $("ws-skill").title = `${skillName(c.level)[0].toUpperCase()}${skillName(c.level).slice(1)} crew. ${SKILL_TIP}`;
}
const CREW_TIP = "Two men work a gun; with one it reloads slower, and with none it fires only by your own hand";
const SKILL_TIP = "Skill grows with the shots the gun fires: green, trained, seasoned, veteran. A seasoned crew reloads faster and lays truer";

// ---- HUD -------------------------------------------------------------------------
const hud = {
  name: $("w-name"),
  slot: $("w-slot"),
  reload: $("w-reload"),
  pips: $("w-pips"),
  reloadFill: $("w-reload-fill"),
  target: $("w-target"),
  extra: $("w-extra"),
  windArrow: $("wind-arrow"),
  windSpeed: $("wind-speed"),
  minions: $("minions"),
  perf: $("perf"),
  reticle: $("reticle"),
  want: $("want"),
  lock: $("lock-hint"),
  shotCam: $<HTMLInputElement>("shotcam"),
  sound: $<HTMLButtonElement>("sound-btn"),
};
/** 3.3: the powder store by the gold, and the limit on notes about a dry gun. */
const powderBar = new PowderBar($("powder"), $("powder-text"));
const dryNotes = new DryNotes();
/** M3: one tab per gun you can ride (eight in a match, the empty ones dimmed), rebuilt when a gun is bought. */
let tabs: HTMLButtonElement[] = [];
/** What each tab last showed (its state, bar and title), so the HUD touches the DOM only when something changed. */
let tabApplied: string[] = [];
const TAB_CLASSES: TabClass[] = ["emptyslot", "out", "nocrew", "dry", "loading", "loaded"];
/** Every tab says what its gun is doing: a bar along its foot, a class for the look and a title in plain words. */
function updateTabs() {
  tabs.forEach((b, i) => {
    const e = EMP[i];
    if (!e) return;
    const w = e.empty ? null : WEAPONS[e.weapon];
    const left = e.empty ? 0 : rl(i);
    const out = isOut(i);
    const dry = !e.empty && !out && left === 0 && !!dryState(boxOf(matchInfo, gid(i)));
    const crew = isMatch() && !e.empty ? crewOf(matchInfo?.crews, gid(i))?.men ?? null : null;
    const back = out ? backOf(i) : null;
    const line = harpoonAt(i) ? readyOf(i) : null;
    const st = tabState({ empty: !!e.empty, out, backIn: back?.left, backOf: back?.of, reloadLeft: left, reloadTotal: line ? line.of : w ? w.reload : 0, rope: line?.word, dry, crew });
    const fill = Math.round(st.fill * 50) / 50;
    const title = e.empty ? `Slot ${i + 1}: ${st.label}` : `${w!.name}: ${st.label}`;
    const key = `${st.cls}|${fill}|${title}`;
    if (tabApplied[i] === key) return;
    tabApplied[i] = key;
    // The dry class is markTabs' (it also dims a gun that is still reloading): this only adds it.
    for (const c of TAB_CLASSES) if (c !== "dry") b.classList.toggle(c, c === st.cls);
    if (st.cls === "dry") b.classList.add("dry");
    b.style.setProperty("--fill", String(fill));
    b.title = title;
  });
}
function buildTabs() {
  const group = $("weapons");
  group.innerHTML = "";
  outSeen = ""; // the next report marks the new tabs of guns that are out
  tabApplied = [];
  tabs = EMP.map((e, i) => {
    const b = document.createElement("button");
    b.dataset.weapon = String(i);
    const n = document.createElement("span");
    n.className = "n";
    n.textContent = String(i + 1);
    const bar = document.createElement("i");
    bar.className = "tabbar";
    b.append(n, e.empty ? "+" : WEAPONS[e.weapon].name, bar);
    if (e.empty) {
      // Empty slots stay short, so eight tabs and the buttons beside them fit one row on a laptop.
      b.className = "emptyslot";
      b.title = `Slot ${i + 1}: empty. Click to buy a gun for it`;
      b.setAttribute("aria-label", `Slot ${i + 1}, empty`);
    }
    b.addEventListener("click", () => {
      select(i);
      b.blur(); // keep keys like Space for the game, not the button
      if (e.empty && isMatch()) estate.openFor(i); // an empty slot: straight to the guns it can take
    });
    group.append(b);
    return b;
  });
}
buildTabs();
initTooltips($("app"));
{
  const coin = document.querySelector(".gold-ico");
  if (coin) coin.innerHTML = icon("coin");
}

// The match bar and the Controls panel sit below the top bar, however many rows it wraps into; gold coming in sits below the match bar.
{
  const topBar = document.querySelector<HTMLElement>(".top");
  const bar = $("matchbar");
  if (topBar) {
    const sync = () => {
      document.documentElement.style.setProperty("--top-h", `${topBar.offsetHeight}px`);
      const bottom = bar.hidden ? topBar.getBoundingClientRect().bottom : bar.getBoundingClientRect().bottom;
      document.documentElement.style.setProperty("--mb-bottom", `${Math.round(bottom)}px`);
    };
    sync();
    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(sync);
      ro.observe(topBar);
      ro.observe(bar);
    }
  }
}

const LOCK_HINT = "<kbd>Click</kbd> take the gun <kbd>Esc</kbd> free the mouse";
const LOCK_REFUSED = "Mouse not captured: click again, or aim with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> and fire with <kbd>Space</kbd>";
/** The sound button's two faces (a speaker, struck through when muted). */
const SOUND_ICON = (on: boolean) =>
  `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h3l4-3.5v11L6 12H3z" fill="currentColor" stroke="none"/>${on ? '<path d="M13 7.2a4 4 0 0 1 0 5.6M15.4 5a7 7 0 0 1 0 10"/>' : '<path d="M13.5 7.5l5 5M18.5 7.5l-5 5"/>'}</svg>`;
let soundShown: boolean | null = null;
/** The player aimed or fired with the keys since the mouse was last free (or since the start): the click hint has done its job. */
let playedFree = false;
let hudFrame = 0;
/** The weapon card's aim stat: its caption, its value, and what it means in one sentence. */
const AIM_TIPS: Record<string, string> = {
  Elevation: "The barrel's elevation in degrees: higher lobs the shot further",
  Range: "How far the charge throws the shell in still air",
  Hits: "Where the shot would hit with the aim you have now (the aim help is on)",
  "Lands on": "What the shell would land on with the aim and fuse you have now (the aim help is on)",
};
function setAimStat(caption: string, value: string) {
  const cap = $("w-target-cap"), box = $("ws-aim");
  if (cap.textContent !== caption) {
    cap.textContent = caption;
    box.title = AIM_TIPS[caption] ?? "";
  }
  box.classList.toggle("wide", value.length > 11);
  if (hud.target.textContent !== value) hud.target.textContent = value;
}
/** The weapon card's settings line: fixed words, numbers and keycaps only (it is set as HTML), redrawn when it changes. */
function setExtra(html: string) {
  if (hud.extra.dataset.html === html) return;
  hud.extra.dataset.html = html;
  hud.extra.innerHTML = html;
}

/** The sound button's face and the "click to take the gun" hint, whatever gun is up. */
function updateChrome() {
  if (soundShown !== !sound.muted) {
    soundShown = !sound.muted;
    hud.sound.innerHTML = SOUND_ICON(soundShown);
    hud.sound.title = soundShown ? "Sound on (M)" : "Sound off (M)";
    hud.sound.setAttribute("aria-label", soundShown ? "Sound on" : "Sound off");
  }
  hud.sound.setAttribute("aria-pressed", String(!sound.muted));
  // "Click to take the gun" until the player has the mouse, or plays on with the keys without it (then it has done
  // its job); it comes back when the mouse is let go (Esc), until the next click or key.
  if (input.locked) playedFree = false;
  // A click the browser turned down says so for a few seconds (the keys aim all the same).
  const refused = input.lockRefusedAt > 0 && performance.now() - input.lockRefusedAt < 5000;
  const lockText = refused ? LOCK_REFUSED : LOCK_HINT;
  if (hud.lock.dataset.text !== lockText) {
    hud.lock.dataset.text = lockText;
    hud.lock.innerHTML = lockText;
  }
  hud.lock.hidden = input.locked || (playedFree && !refused) || view !== "sight" || input.usedPad || !!ride;
}

/** The reticle's drawing per gun (the mortar has none): a class on the element, set only when it changes. */
let reticleClass = "";
function setReticleClass(weapon: string) {
  const c = weapon === "longGun" ? "r-long" : weapon === "chainShot" ? "r-chain" : weapon === "swivel" ? "r-swivel" : "";
  if (c === reticleClass) return;
  hud.reticle.classList.remove("r-long", "r-chain", "r-swivel");
  if (c) hud.reticle.classList.add(c);
  reticleClass = c;
}

function updateHud(force = false) {
  if (!force && (hudFrame++ & 3) !== 0) return;
  updateChrome();
  const e = EMP[current], w = weaponOf(e);
  hud.name.textContent = e.empty ? "Empty slot" : w.name;
  hud.slot.textContent = `${current + 1}`;
  tabs.forEach((b, i) => b.setAttribute("aria-pressed", String(i === current)));
  updateTabs();
  if (e.empty) {
    // M3: nothing to fire here yet.
    hud.reload.textContent = "No gun";
    hud.reloadFill.style.transform = "scaleX(0)";
    hud.target.textContent = "";
    drawPips(hud.pips, null);
    setCrewCard(null);
    setExtra("<kbd>Space</kbd> buys one");
    hud.reticle.hidden = true;
    return;
  }
  const r = rl(current);
  const out = isOut(current);
  const box = boxOf(matchInfo, gid(current));
  // 3.3: a loaded gun whose box cannot pay is not ready: it waits for powder.
  const dry = r === 0 && !out ? dryState(box) : "";
  hud.reload.textContent = out ? outShort(current) : harpoonAt(current) && readyOf(current).word ? readyOf(current).word : r > 0 ? `Reloading ${(r / 60).toFixed(1)} s` : dry || "Ready";
  hud.reloadFill.style.transform = `scaleX(${out ? 0 : 1 - r / w.reload})`;
  drawPips(hud.pips, box);
  // 3.6: the crew of the gun you ride (a match only: the Practice range's guns all have two).
  setCrewCard(isMatch() ? crewOf(matchInfo?.crews, gid(current)) : null);
  if (!hhPanel.hidden) renderHousehold();
  weaponPanel.classList.toggle("loaded", r === 0 && !out && !dry);
  weaponPanel.classList.toggle("out", out);
  const hitText = aimHelp === "full" && aimHit ? describeHit(aimHit) : "";
  // What a gunner reads off the quadrant: the barrel's elevation (and, for the mortar, its still-air range).
  const elevation = `${((aims[current].pitch * 180) / Math.PI).toFixed(1)}°`;
  // The settings line is fixed words and numbers only (it is set as HTML for its keycaps).
  let extra = "";
  if (e.weapon === "mortar") {
    // After M5: the range the charge gives now (in still air with the standard aim help), or what to do.
    const flight = aimHelp === "full" && flightSeconds ? `, ${flightSeconds.toFixed(1)} s` : "";
    setAimStat(hitText ? "Lands on" : "Range", needle >= 0 ? (hitText ? `${hitText}${flight}` : helpNow() === "eye" ? "" : `${Math.round(chargeRange)} m`) : "");
    const air = fuseTicks > 0 && flightSeconds && fuseTicks / 60 <= flightSeconds + 0.02 && !aimHit ? ", airburst" : "";
    extra = `Fuse <b>${fuseTicks === 0 ? "impact" : `${(fuseTicks / 60).toFixed(1)} s${air}`}</b> <kbd>[</kbd><kbd>]</kbd>`;
  } else {
    setAimStat(hitText ? "Hits" : "Elevation", hitText || elevation);
    if (e.weapon === "longGun") extra = `Spin <b>${SPIN_NAMES[spin].toLowerCase()}</b> <kbd>Shift</kbd><kbd>R</kbd>`;
  }
  if (hasRound(current)) extra = `Round <b>${(roundDef(e.weapon, roundNow(current))?.name ?? (e.weapon === "mortar" ? "Shell" : "Round shot")).toLowerCase()}</b> <kbd>R</kbd> ${extra}`;
  setExtra(extra);
  hud.shotCam.checked = shotCam[camOf(current)];
  // Wind relative to where you look: up on the gauge is straight ahead.
  const a = aims[current];
  const [fx, , fz] = aimDir(a.yaw, 0);
  const rx = -fz, rz = fx; // right
  const ahead = wind.x * fx + wind.z * fz, side = wind.x * rx + wind.z * rz;
  const ang = (Math.atan2(side, ahead) * 180) / Math.PI;
  hud.windArrow.style.transform = `rotate(${ang}deg)`;
  const ws = Math.hypot(wind.x, wind.z);
  hud.windSpeed.textContent = `${ws.toFixed(1)} m/s`;
  hud.minions.textContent = isMatch() ? "" : `${stats.down} down, ${stats.standing} standing`;
  hud.perf.textContent = `step ${stats.stepMs.toFixed(1)} ms (peak ${stats.stepPeak.toFixed(1)}), ${stats.awake} moving, tick ${lastFrameTick}, frame ${pacer.frameMs.toFixed(1)} ms, resolution ${Math.round(SCALES[pacer.scaleIdx] * 100)}%`;
  // (The mortar has no cross: its marks are the meter's and the bearing's. What the spotter reads off stands in the same place.)
  hud.reticle.hidden = view !== "sight" || !!ride || !!follow || ropeEye.on || ((e.weapon === "mortar" || throws(e.weapon)) && !spotterReads);
  setReticleClass(e.weapon);
}

/** Do our men on the hill call the wind (HILL_MEN.lookout)? */
const windCalled = (): boolean => isMatch() && HILL_MEN.lookout > 0 && hillNow(matchInfo).holder === "ours";

/** Phase 5: the marks on the sight, the wind over it, and how far off the thing under the cross is while your spotter's tower stands ("134 m"). */
const sightMarks = new SightMarks(hud.reticle);
let spotterReads = "";
let spotterAt = 0;
function updateSight(shownFov: number) {
  const e = EMP[current];
  const on = view === "sight" && !ride && !follow && !e.empty && !ropeEye.on && (mode === "practice" || playing());
  const now = clock();
  if (!on || !spotterWorks()) spotterReads = "";
  else if (now - spotterAt > 220) {
    spotterAt = now;
    let d = 0;
    if (e.weapon === "mortar" || throws(e.weapon)) d = lookD[current];
    else {
      const r = canvas.getBoundingClientRect(), p = renderer.pick(r.left + r.width / 2, r.top + r.height / 2);
      if (p) d = Math.hypot(p.x - e.x, p.z - e.z);
    }
    spotterReads = d > 5 && d < 400 ? `${Math.round(d)} m` : "";
  }
  // The wind across the line you are looking along, and along it. The men on your hill call it.
  const [fx, , fz] = aimDir(aims[current].yaw, 0);
  sightMarks.update(on ? weaponOf(e) : null, e.barrel, shownFov, canvas.clientHeight, spotterReads, { across: wind.z * fx - wind.x * fz, along: wind.x * fx + wind.z * fz, called: windCalled() });
}

/** Where the wanted aim is on screen, relative to the barrel, for the lead marker. */
function placeWanted() {
  const a = aims[current], t = wanted[current];
  if (view !== "sight" || follow || ride || ropeEye.on || EMP[current].weapon === "mortar" || throws(EMP[current].weapon) || (Math.abs(a.yaw - t.yaw) < 0.002 && Math.abs(a.pitch - t.pitch) < 0.002)) {
    hud.want.hidden = true;
    return;
  }
  const f = fov[current];
  const tanH = Math.tan(((f * Math.PI) / 180) / 2);
  const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
  const sx = -(t.yaw - a.yaw) / (tanH * aspect);
  const sy = -(t.pitch - a.pitch) / tanH;
  hud.want.hidden = false;
  hud.want.style.transform = `translate(${(sx * canvas.clientWidth) / 2}px, ${(sy * canvas.clientHeight) / 2}px)`;
}

// ---- panel controls -----------------------------------------------------------------
const quality = $<HTMLSelectElement>("quality");
quality.addEventListener("change", () => {
  renderer.setQuality(quality.value as QualityTier);
  renderer.resize();
  // Your own pick is kept: the frame guard never lowers it (dynamic resolution still helps in heavy moments).
  pacer.tierChosen = true;
  pacer.reset(performance.now());
  renderer.setRenderScale(SCALES[0]);
  try {
    localStorage.setItem("keepfall.quality", quality.value);
    localStorage.setItem("keepfall.qualityChosen", "1");
  } catch {}
});
const aimHelpSel = $<HTMLSelectElement>("aimhelp");
aimHelpSel.value = aimHelp;
aimHelpSel.addEventListener("change", () => {
  aimHelp = parseAimHelp(aimHelpSel.value);
  try {
    localStorage.setItem("keepfall.aimHelp3", aimHelp);
  } catch {}
});
const slowBox = $<HTMLInputElement>("slowmo");
slowBox.checked = slowMo;
slowBox.addEventListener("change", () => {
  slowMo = slowBox.checked;
  if (!slowMo) setSlow(1);
  try {
    localStorage.setItem("keepfall.slowmo", slowMo ? "1" : "0");
  } catch {}
});
// Blood: all of it unless the player has said otherwise. (The page's own affair: what comes off whom is the same in every setting.)
const gore = $<HTMLSelectElement>("gore");
const goreLevel = (): Gore => (gore.value === "0" ? 0 : gore.value === "1" ? 1 : 2);
try {
  gore.value = localStorage.getItem("keepfall.blood") ?? "2";
} catch {}
if (gore.selectedIndex < 0) gore.value = "2";
gore.addEventListener("change", () => {
  renderer.setGore(goreLevel());
  soundscape.gore = goreLevel();
  try {
    localStorage.setItem("keepfall.blood", gore.value);
  } catch {}
});
const mouseBox = $<HTMLInputElement>("mousespeed");
mouseBox.value = String(mouseSpeed);
mouseBox.addEventListener("input", () => {
  mouseSpeed = Math.max(0.4, Math.min(2.5, Number(mouseBox.value) || 1));
  try {
    localStorage.setItem("keepfall.mouseSpeed", String(mouseSpeed));
  } catch {}
});
const volume = $<HTMLInputElement>("volume");
volume.value = String(Math.round(sound.volume * 100));
volume.addEventListener("input", () => sound.setVolume(Number(volume.value) / 100));
hud.sound.addEventListener("click", () => {
  sound.unlock();
  sound.setMuted(!sound.muted);
  hud.sound.blur();
  updateHud(true);
});
/** What this world began with that no frame says: masonry already down, and which castles have their galleries up. */
let begun: { ruin: readonly number[]; galleries: readonly [boolean, boolean] } = { ruin: [], galleries: [false, false] };
/** (Again once the renderer has its castles: a page opened straight into a battle starts it before that.) */
function masonryAtStart() {
  renderer.setRuins(begun.ruin);
  renderer.setGalleries(begun.galleries);
}
/** 5.3: the castles of the match about to begin, in place of the last ones: everything on the page that knows a stone by its number is told. */
function raise(next: CastleLayout) {
  if (next === layout) return;
  layout = next;
  STRUCTS = structureList(layout);
  everMoved = new Uint8Array(layout.stones.length);
  timeline.setLayout(layout);
  player.setLayout();
  soundscape.setLayout(layout);
  fires.setLayout(layout);
  ropeWatch.setLayout(layout);
  moments.survey();
  if (rendererReady) renderer.setLayout(layout, ALL_EMP);
}
/** Start (or restart) a mode: the worker builds a fresh world for it. Online, `net` says which castle is yours and the host's seed. */
function startMode(m: Mode, net?: OnlineStart, replay?: ReplayFile, siegeId?: string, asDuel = false) {
  const first = mode === null;
  siege = m === "siege" ? marchSiege(siegeId ?? siege?.id ?? SIEGES[0].id) : null;
  duel = m === "watch" ? replay?.setup.duel === true : m === "online" ? net?.duel === true : m === "versus" && asDuel;
  unlit(true);
  if (mode === "online" && m !== "online") void online.leave();
  endFlow = null;
  filmAbandon();
  leavePhoto(false);
  replayHold = false;
  player.cancel();
  setPause(false);
  mode = m;
  ME = m === "online" && net ? net.team : m === "watch" && replay ? replay.setup.team : 1;
  FOE = ME === 1 ? 0 : 1;
  BASE = ME === 1 ? 0 : SLOTS;
  friendName = net?.friend ?? "";
  $("menu").hidden = true;
  $("choices").hidden = false;
  $("online").hidden = true;
  $("gone").hidden = true;
  document.body.classList.remove("title-screen");
  document.body.classList.toggle("watching", m === "watch");
  $("end").hidden = true;
  $("mode-name").textContent = m === "versus" ? `${duel ? "A duel" : "Versus AI"}: ${AI_LEVELS[difficulty].name}` : m === "guided" ? "Guided match" : m === "online" ? `Against ${friendName}` : m === "watch" && replay ? `Replay: ${describeLog(replay)}` : "Practice range";
  $("keep-theirs-name").textContent = m === "online" ? "Their keep" : "Enemy keep";
  const match = m === "versus" || m === "online" || m === "guided" || m === "watch" || m === "siege";
  $("matchbar").hidden = !match;
  $("command").hidden = !match || m === "watch";
  // The Practice range's command card holds only the marks row (it shows once there is a mark).
  $("command").classList.toggle("range", !match);
  resetRegister();
  $("build-btn").hidden = m === "watch";
  if (m === "watch" && replay) watch.begin(replay);
  else watch.stop();
  lastWatchEnd = null;
  threat.setVisible(match);
  threat.setSide(ME);
  groupMarks.reset();
  $("netline").hidden = m !== "online";
  $("more").hidden = m !== "practice";
  // Online, a restart would leave the friend's page behind: a new match goes through the lobby.
  $("reset").hidden = m !== "practice";
  $("reset").textContent = match ? "Restart the match" : "Rebuild the castles";
  $("menu-back").hidden = false;
  matchInfo = null;
  pending.order = pending.route = null;
  pending.barracks.clear();
  renderer.setPowder(null, null);
  powderBar.reset();
  dryNotes.reset();
  endShownFor = -1;
  matchLevel = difficulty;
  clearTimeout(endTimer);
  bridgesOpen = layout.bridges.map(() => true);
  moments.reset();
  recorder.reset();
  feats.me = ME;
  newFeats = [];
  updateBridges();
  view = m === "watch" ? "overview" : "sight";
  ready = false;
  if (rendererReady) $("loading").hidden = false;
  const setup: MatchSetup = m === "siege" && siege ? { siege: siege.id } : m === "versus" ? { difficulty, ...(duel ? { duel } : { nations: [chosen.theirs, chosen.mine] }) } : m === "online" && net ? { team: net.team, delay: net.delay, ...(duel ? { duel } : { nations: net.nations }) } : {};
  const seed = m === "online" && net ? net.seed : m === "watch" && replay ? replay.setup.opts.seed : m === "siege" && siege ? dailyDay(siege.id) ?? SEED + siege.n * 10 + ((march[siege.id]?.tries ?? 0) % 5) : m === "show" ? SEED + 100 + (shows++ % 9) : duel && !FIXED ? SEED + 1000 + Math.floor(Math.random() * 9000) : SEED;
  knockSeed = seed;
  knockShots.fill(0);
  knocks.fill(null);
  // A new world: what the old one still says (frames, the match, the lockstep) is dropped from here.
  gen++;
  if (first) send({ t: "init", gen, mode: m, seed, minions: MINIONS, setup, replay });
  else {
    resetLocal();
    send({ t: "reset", gen, mode: m, seed, minions: MINIONS, setup, replay });
  }
  // M3: a match starts with its emplacements as built (empty slots empty); your guns are your castle's eight.
  raise(layoutFor(fortsOf(m, setup, replay)));
  nations = nationsOf(m, setup, replay);
  estate.nation = nations[ME];
  const built = siege ? siegeOptions(siege.rules, seed, layout) : m === "watch" && replay ? replay.setup.opts : duel ? duelOptions(seed) : null;
  // (The range is as it is. A match says which of its places are empty as soon as it runs. Between nations, what may be bought for a place is the nation's to say.)
  const placed = built?.emplacements ?? (nations[0] && nations[1] ? nationPlaces([nations[0].name, nations[1].name]) : null);
  (m === "practice" ? RANGE_EMPLACEMENTS : MATCH_EMPLACEMENTS).forEach((e, i) => Object.assign(ALL_EMP[i], e, { upgrade: undefined, empty: m === "practice" ? e.empty : undefined }, placed?.[i] ?? {}));
  begun = { ruin: built?.ruin ?? [], galleries: built?.galleries ?? [false, false] };
  masonryAtStart();
  rounds.fill(0);
  if (siege?.loaded) rounds[siege.ride] = siege.loaded;
  fires.reset();
  smokes.reset();
  bloods.reset();
  sallies.reset();
  payWatch.reset();
  lead.reset();
  tallWatch.reset();
  ropeWatch.reset(FIXED ? 0 : Math.random() * 1000);
  purse.reset(!duel && (!siege || siege.rules.barracks[ME]) ? "men" : "guns");
  purseTick = -1;
  EMP = match ? ALL_EMP.slice(BASE, BASE + SLOTS) : ALL_EMP.slice(0, RANGE_GUNS);
  if (siege) current = siege.ride;
  if (current >= EMP.length || EMP[current].empty) current = 0;
  aims.forEach((_, i) => {
    if (i >= EMP.length) return;
    aims[i] = restAim(EMP[i], weaponOf(EMP[i]));
    wanted[i] = { ...aims[i] };
  });
  renderer.setArms(armsDrawn());
  renderer.setSide(ME);
  buildTabs();
  estate.reset(m, ME);
  steward.reset();
  // After M5 the Practice range shows the target castle's guns too: something to silence.
  renderer.showEmplacements(ALL_EMP.length);
  renderer.setMarkers(match);
  prevGate = null;
  matchLog = [];
  malletAct.clear();
  lastEnemyMasonNote = lastGoldNote = lastOrganNote = -1e9;
  organWaitSaid = [0, 0, 0];
  organWatch.reset();
  $("storm").hidden = true;
  $("sudden").hidden = true;
  $("clock").classList.remove("sudden");
  surrenderBtn.hidden = true;
  sound.setStorm(0, 0);
  // The first-match guide (the test clock's screenshots leave it out).
  // In the guided match the coach takes the checklist's place.
  guide.start(null);
  coach.start(m === "guided" && !FIXED, ME);
  keepsShown = [3, 3];
  floorShown = [1, 1];
  sectionShares = null;
  showKeeps([3, 3], [1, 1], false);
  advice = { lastBuild: 0, at: -1e9, count: 0, built: 0 };
  if (!match) rangeMan();
  if (m === "watch") slip("Watching a replay. Tab for the whole valley.", 5000);
  else if (match) {
    // Who you face, which castle is yours and how to win: the opening card says it (ui/intro.ts).
    send({ t: "input", input: { kind: "man", emplacement: gid(current) } });
  }
  opening.start(m);
  dress(m, replay);
  if (m === "online") {
    online.onGone = () => offerTakeover();
    online.onBack = () => friendBack();
  }
}

/** Online: the friend who had gone is back and the match runs again: the dialog goes. */
function friendBack() {
  if (mode !== "online" || $("gone").hidden) return;
  $("gone").hidden = true;
  showNote(`${friendName} is back`, 3000);
}

/** Online: the friend has gone (or gone quiet for long): keep playing against the AI, or leave. */
function offerTakeover() {
  if (mode !== "online" || matchInfo?.result) return;
  $("gone-line").textContent = `${friendName} has left the match, or their connection dropped.`;
  $("gone").hidden = false;
  document.exitPointerLock?.();
}
$("gone-ai").addEventListener("click", () => {
  $("gone").hidden = true;
  send({ t: "takeover", difficulty: "knight" });
  void online.leave(false); // the match goes on here, against the AI
  showNote(`The Knight takes over ${friendName}'s castle`, 5000);
  $("netline").hidden = true;
});
$("gone-menu").addEventListener("click", () => {
  $("gone").hidden = true;
  void online.leave();
  // That match is over for this page: there is no going back to it.
  leaveField();
});

/**
 * M3: what each emplacement holds, as the worker reported it: a gun bought
 * for an empty slot gets its aim and zoom, the tabs and the gun models follow.
 */
function syncArms(arms: Int8Array) {
  let changed = false;
  for (let i = 0; i < ALL_EMP.length && i * 2 + 1 < arms.length; i++) {
    const e = ALL_EMP[i];
    const w = arms[i * 2], u = arms[i * 2 + 1];
    const kind = w >= 0 ? WEAPON_KINDS[w] : e.weapon;
    const upgrade = u >= 0 ? UPGRADE_KINDS[u] : undefined;
    const empty = w < 0;
    if (e.empty === empty && e.weapon === kind && e.upgrade === upgrade) continue;
    const bought = !!e.empty && !empty;
    const upgraded = !!upgrade && e.upgrade !== upgrade;
    e.empty = empty;
    e.weapon = kind;
    e.upgrade = upgrade;
    e.barrel = BARREL[kind];
    changed = true;
    const slot = i - BASE;
    // 5.2: the gun on the hill comes and goes with the men up there: nobody has bought it, or lost it.
    // 5.4: and a giant's shoulder with the giant.
    if (slot === HILL_SLOT || slot === GIANT_SLOT) {
      if (bought) {
        const wd = weaponOf(e);
        aims[slot] = restAim(e, wd);
        wanted[slot] = { ...aims[slot] };
        fov[slot] = openFov(wd);
        // (A siege that is all about riding one: up you go, at the start and whenever the next one comes.)
        if (slot === GIANT_SLOT && siege?.ride === GIANT_SLOT && (current === slot || EMP[current].empty)) upYouGo = true;
      } else if (empty && current === slot) offHill = true;
      continue;
    }
    if (slot >= 0 && slot < SLOTS && bought) {
      const wd = weaponOf(e);
      aims[slot] = restAim(e, wd);
      wanted[slot] = { ...aims[slot] };
      fov[slot] = openFov(wd);
      shotCam[slot] = kind === "mortar";
      reload[i] = 0;
    }
    if (slot >= 0 && slot < SLOTS && (bought || upgraded)) {
      noteBuilt();
      if (bought) soundscape.purchase(e.x, e.y, e.z);
    }
  }
  if (!changed) return;
  renderer.setArms(armsDrawn());
  buildTabs();
  updateHud(true);
  // The hill was taken from under you: back to the wall.
  if (offHill) {
    offHill = false;
    const back = EMP.findIndex((e) => !e.empty);
    if (back >= 0) select(back);
  }
  if (upYouGo) {
    upYouGo = false;
    if (current !== GIANT_SLOT) select(GIANT_SLOT);
    else if (view === "sight") man(GIANT_SLOT, -1);
  }
}
let offHill = false, upYouGo = false;

/** Forget everything drawn from the old world. */
function resetLocal() {
  endRide();
  closeImpactCam();
  cancelCharge();
  myShells.clear();
  gunOut = new Int16Array(0);
  outSeen = "";
  ropeHand.forget();
  ropeEye.reset();
  parted.clear();
  heldBy = null;
  newest = { lines: new Float32Array(0), lineCount: 0 };
  spot.primed = false; // the next spotter view starts where it is wanted, not swooping over from the old castle
  for (let i = 0; i < ALL_EMP.length; i++) {
    renderer.setGunOut(i, false);
    renderer.setGunFrame(i, 0);
  }
  tabs.forEach((b) => b.classList.remove("out"));
  renderer.resetWorld();
  recorder.reset();
  eyeHud.reset();
  fallDir.clear();
  timeline.reset();
  downAt.clear();
  foesAt.clear();
  lastFoes = 0;
  everMoved.fill(0);
  tally = null;
  householdReset();
  trails.fill(null);
  landing.fill(null);
  recording.clear();
  follow = null;
}

$("reset").addEventListener("click", () => {
  if (mode) again();
});

// ---- the start menu, the match and the end screen ----------------------------------
document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((b) =>
  b.addEventListener("click", () => {
    b.blur();
    sound.ui("click");
    startMode(b.dataset.mode === "versus" ? "versus" : "practice");
  }),
);
// M6: the guided match, with its "Start here" tag until one has been won.
const guidedTag = $("guided-tag");
function showGuidedTag() {
  let won = false;
  try {
    won = localStorage.getItem("keepfall.guided") === "won";
  } catch {}
  guidedTag.hidden = won;
}
showGuidedTag();
$("guided-go").addEventListener("click", () => {
  $<HTMLButtonElement>("guided-go").blur();
  sound.ui("click");
  startMode("guided");
});
// M5: Versus AI's three difficulties (the card starts a match at the one picked).
const levelBtns = [...document.querySelectorAll<HTMLButtonElement>("[data-level]")];
function showLevels() {
  levelBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.level === difficulty)));
  $("level-blurb").textContent = AI_LEVELS[difficulty].blurb;
  showRecords();
}
/** The quality pass: the records on the menu (a crown on each level won, the chosen level's line, the friend line) and its lead choice. */
function showRecords() {
  const rec = loadRecords();
  for (const b of levelBtns) {
    if (!b.querySelector(".lvl-crown")) b.insertAdjacentHTML("beforeend", icon("crown", "lvl-crown"));
    const won = rec.levels[b.dataset.level as Level]?.wins > 0;
    b.querySelector(".lvl-crown")!.classList.toggle("on", won);
  }
  const line = recordLine(rec.levels[difficulty]);
  $("level-record").textContent = line ? `Your record: ${line}` : "";
  $("level-record").hidden = !line;
  const friend = recordLine(rec.friend);
  $("friend-record").textContent = friend;
  $("friend-record").hidden = !friend;
  let guidedWon = false;
  try {
    guidedWon = localStorage.getItem("keepfall.guided") === "won";
  } catch {}
  $("guided-go").classList.toggle("lead", !guidedWon);
  document.querySelector("#choices .choice.versus")?.classList.toggle("lead", guidedWon);
}
levelBtns.forEach((b) =>
  b.addEventListener("click", (ev) => {
    ev.stopPropagation();
    b.blur();
    difficulty = b.dataset.level as Difficulty;
    try {
      localStorage.setItem("keepfall.difficulty", difficulty);
    } catch {}
    sound.ui("click");
    showLevels();
  }),
);
showLevels();
$("versus-go").addEventListener("click", () => {
  sound.ui("click");
  startMode("versus");
});
// M5: Play a friend: the lobby.
const online = new Online(
  {
    panel: $("online"),
    status: $("online-status"),
    list: $("online-list"),
    duelBtn: $<HTMLButtonElement>("online-duel"),
    hostBtn: $<HTMLButtonElement>("online-host"),
    wait: $("online-wait"),
    code: $("online-code"),
    cancel: $<HTMLButtonElement>("online-cancel"),
    line: $("netline"),
    nation: () => friendShield.now[0],
    suggest: (n) => {
      if (!chosen.friend) friendShield.set(0, n);
    },
  },
  send,
  (st) => {
    sound.ui("click");
    startMode("online", st);
    takeField(true);
  },
  (text, ms) => showNote(text, ms),
);
$("online-go").addEventListener("click", () => {
  $<HTMLButtonElement>("online-go").blur();
  sound.ui("click");
  $("choices").hidden = true;
  void online.open();
});
$("online-back").addEventListener("click", () => {
  $<HTMLButtonElement>("online-back").blur();
  void online.leave();
  $("online").hidden = true;
  $("choices").hidden = false;
  openTitle();
});
$("menu-btn").addEventListener("click", () => {
  // The end screen has its own ways on: the menu never opens behind it.
  if (!$("end").hidden) return;
  setPause(true);
  $("paused").hidden = true;
  $("menu").hidden = false;
  $("choices").hidden = false;
  $("online").hidden = true;
  surrenderBtn.hidden = !playing() || !!matchInfo?.result || (mode === "online" && !online.active);
  $("menu-save").hidden = !playing();
  $<HTMLButtonElement>("menu-btn").blur();
  document.exitPointerLock?.();
  pausePage();
});
$("menu-back").addEventListener("click", () => {
  $("menu").hidden = true;
  if (front.page === "pause") front.hide();
  setPause(false);
  if (wantMouse && view === "sight" && !estate.wheelOpen && mode !== "watch" && mode !== "show") takeMouse();
});
// The quality pass: each time the menu opens, its records and its "Paused" line; a tip that changes every 9 s while it shows, and every 6 s on the loading screen.
fillIcons($("menu"));
fillIcons($("end"));
const tipSeed = Date.now() % 100000;
const menuTip = new TipLine($("menu-tip-text"), shuffled(tipsFor("menu"), tipSeed).map((t) => t.text), 9000, () => !$("menu").hidden);
const loadTip = new TipLine($("loading-tip"), shuffled(tipsFor("loading"), tipSeed + 1).map((t) => t.text), 6000, () => !$("loading").hidden);
function onMenuShown() {
  showRecords();
  const paused = $("menu-paused");
  paused.hidden = $("menu-back").hidden || !!matchInfo?.result;
  paused.textContent = mode === "online" ? "The match goes on" : "Paused";
  menuTip.show();
}
const onShown = (el: HTMLElement, fn: () => void) => {
  new MutationObserver(() => {
    if (!el.hidden) fn();
  }).observe(el, { attributes: true, attributeFilter: ["hidden"] });
  if (!el.hidden) fn();
};
onShown($("menu"), onMenuShown);
onShown($("loading"), () => loadTip.show());
$("end-again").addEventListener("click", () => {
  if (mode === "siege" || mode === "versus") {
    $("end").hidden = true;
    again();
    return;
  }
  if (mode === "guided") {
    // A win moves on to Versus AI at the Squire; a loss or a draw tries the guided match again.
    if (matchInfo?.result?.winner === ME) {
      difficulty = "squire";
      try {
        localStorage.setItem("keepfall.difficulty", difficulty);
      } catch {}
      showLevels();
      startMode("versus");
    } else startMode("guided");
    return;
  }
  if (mode !== "online") {
    startMode("versus");
    return;
  }
  // Online, another match goes through the lobby (both pages start it together).
  void online.leave();
  $("end").hidden = true;
  $("menu").hidden = false;
  $("choices").hidden = true;
  void online.open();
});
$("end-guided").addEventListener("click", () => startMode("guided"));
// S6: the replay file. The worker keeps the match's log; a save asks it for the file as it stands (the match goes on).
const logWaiters: Array<(text: string) => void> = [];
let lastWatchEnd: { tick: number; hash: { state: string; world: string }; ok: boolean } | null = null;
function saveLog(): Promise<string> {
  return new Promise((resolve) => {
    logWaiters.push(resolve);
    send({ t: "saveLog" });
  });
}
async function saveReplay() {
  if (!playing()) return;
  const text = await saveLog();
  slip((await downloadText(text, replayFileName())) ? "Replay saved" : "Replay not saved", 2500);
}
$("end-save").addEventListener("click", () => void saveReplay());
$("menu-save").addEventListener("click", () => void saveReplay());
/** "Watch a replay": the file's text, or the reason it is refused (shown in the menu). */
function watchText(text: string): boolean {
  const r = readLog(text);
  const why = $("replay-why");
  why.hidden = r.ok;
  if (!r.ok) {
    why.textContent = r.why;
    return false;
  }
  startMode("watch", undefined, r.log);
  takeField(true);
  return true;
}
$("replay-go").addEventListener("click", () => {
  sound.ui("click");
  $<HTMLInputElement>("replay-file").click();
});
$<HTMLInputElement>("replay-file").addEventListener("change", async (ev) => {
  const el = ev.target as HTMLInputElement;
  const file = el.files?.[0];
  el.value = "";
  if (!file) return;
  const r = await readReplayFile(file);
  const why = $("replay-why");
  why.hidden = r.ok;
  if (!r.ok) {
    why.textContent = r.why;
    slip(r.why, 6000, "bad");
  } else {
    startMode("watch", undefined, r.log);
    takeField(true);
  }
});
const watch = new Watch({
  send,
  pause: (on) => setPause(on),
  back: () => openTitle(),
  gate: !FIXED,
});
$("end-practice").textContent = "Leave the field";
$("end-practice").addEventListener("click", () => leaveField());
$("end-look").addEventListener("click", () => {
  $("end").hidden = true;
  view = "overview";
});

const routeChips = [...document.querySelectorAll<HTMLButtonElement>("[data-route]")];
const orderChips = [...document.querySelectorAll<HTMLButtonElement>("[data-order]")];
routeChips.forEach((b) =>
  b.addEventListener("click", () => {
    setRoute(b.dataset.route as RouteName);
    b.blur();
  }),
);
const repairChips = [...document.querySelectorAll<HTMLButtonElement>("[data-repair]")];
repairChips.forEach((b) =>
  b.addEventListener("click", () => {
    toggleRepair(b.dataset.repair as RepairKind);
    b.blur();
  }),
);

/** Switch your masons on or off for one kind of section (Alt+1 to 5). */
function toggleRepair(kind: RepairKind, on?: boolean) {
  if (!playing() || !matchInfo || matchInfo.result) return;
  const now = on ?? !matchInfo.repairs[kind];
  send({ t: "input", input: { kind: "repair", repair: kind, on: now } });
  matchInfo.repairs = { ...matchInfo.repairs, [kind]: now };
  updateRepairs();
  const names: Record<RepairKind, string> = { gate: "Gate", walls: "Wall", towers: "Tower", keep: "Keep", works: "Works" };
  showNote(`${names[kind]} repairs ${now ? "on" : "off"}`, 2400);
}

/** Give up the match (a second press within a few seconds confirms). */
let surrenderArmed = 0;
const surrenderBtn = $<HTMLButtonElement>("menu-surrender");
surrenderBtn.addEventListener("click", () => {
  if (!playing() || !matchInfo || matchInfo.result) return;
  const now = performance.now();
  if (now - surrenderArmed > 3500) {
    surrenderArmed = now;
    surrenderBtn.textContent = "Press again to surrender";
    surrenderBtn.classList.add("confirm");
    setTimeout(() => {
      if (performance.now() - surrenderArmed >= 3400) {
        surrenderBtn.textContent = "Surrender";
        surrenderBtn.classList.remove("confirm");
      }
    }, 3600);
    return;
  }
  surrenderArmed = 0;
  surrenderBtn.textContent = "Surrender";
  surrenderBtn.classList.remove("confirm");
  send({ t: "input", input: { kind: "surrender" } });
  $("menu").hidden = true;
  setPause(false); // the menu paused the match: the surrender must reach it
});
orderChips.forEach((b) =>
  b.addEventListener("click", () => {
    giveOrder(Number(b.dataset.order));
    b.blur();
  }),
);

/** The match bar's waves line: the next wave, your route and order, and both sides' pikemen. */
function updateWaves() {
  const info = matchInfo;
  if (!info) return;
  const s = Math.ceil(info.nextWave / 60);
  $("next-wave").textContent = info.result ? "" : info.waves[ME] === 0 ? `first in ${s} s` : `next in ${s} s`;
  // The road row shows the roads your working barracks send by (the team road when you have none); a split lights each road in use.
  const roads = new Set<RouteName>();
  estate.ownPlots().forEach((p, i) => {
    const r = ROUTE_NAMES[info.barracks[i * 2 + 1]];
    if (BUILDING_KINDS[p.kind] === "barracks" && p.state === 2 && r) roads.add(ownSide(r));
  });
  if (roads.size === 0) roads.add(ownSide(info.route));
  // 5.9: what each of them is for, where there is gold on one side of the valley and the great gun on the other.
  const lanes: Partial<Record<RouteName, string>> = info.road?.pay && info.road.hill ? { [ownSide(PAY_ROAD)]: "the gold", centre: "their gate", [ownSide(HILL_ROAD)]: "the great gun" } : {};
  routeChips.forEach((b) => {
    const r = b.dataset.route as RouteName;
    b.setAttribute("aria-pressed", String(roads.has(r)));
    if (b.dataset.to !== (lanes[r] ?? "")) b.dataset.to = lanes[r] ?? "";
  });
  // And they are marked on the war table's map (as the match names them).
  renderer.setRoads(showsNow().army ? [...roads].map(ownSide) : [], ME === 1 ? 1 : -1);
  const roadGroup = routeChips[0]?.parentElement;
  if (roadGroup) {
    const split = roads.size > 1 ? `Your barracks send waves by different roads: ${[...roads].join(" and ")}. ` : "";
    roadGroup.title = `${split}Pick the road your waves take (L)`;
  }
  orderChips.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.order) === info.order)));
  $("army-count").textContent = `Pikemen ${info.standing[ME]} (${info.fallen[ME]} down), enemy ${info.standing[FOE]} (${info.fallen[FOE]} down)`;
}

function clockText(ticks: number): string {
  const s = Math.floor(ticks / 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Gate state as last shown, for notes when it changes. */
let prevGate: { hits: [number, number]; open: [boolean, boolean] } | null = null;

/** Note a moment for the end screen's log (and maybe show it). */
function logMoment(text: string, bad = false, tick = matchInfo?.tick ?? 0) {
  matchLog.push({ tick, text, bad });
  if (matchLog.length > 60) matchLog.shift();
}

/** What your masons are doing, in a word or two for the command card, and in full for its tooltip (hold is the sim's WorksHold). */
function masonText(m: MasonInfo): { short: string; long: string } {
  if (!m.up) return { short: "all down", long: "Your masons are all down" };
  if (!m.job) return { short: `${m.up} idle`, long: `${m.up} masons, nothing to repair` };
  switch (m.hold) {
    case 1:
      return { short: "need gold", long: `Your masons need gold to repair ${m.job}` };
    case 2:
      return { short: "waiting", long: `Your masons wait to repair ${m.job}` };
    case 3:
      return { short: "driven off", long: `Your masons were driven off ${m.job}` };
    case 5:
      return { short: "fighting the fire", long: "Your masons are putting out a fire: nothing is mended until it is out" };
    default:
      return { short: `${m.left} to lay`, long: `Your masons are repairing ${m.job}: ${m.left} pieces to lay` };
  }
}

function updateRepairs() {
  const info = matchInfo;
  if (!info) return;
  repairChips.forEach((b) => {
    const on = info.repairs[b.dataset.repair as RepairKind] !== false;
    b.setAttribute("aria-pressed", String(on));
    b.classList.toggle("off", !on);
  });
  const el = $("masons");
  const t = masonText(info.masons[ME]);
  // 3.5: idle masons say why an organ of yours that is down is not being put back.
  if (info.masons[ME].up && !info.masons[ME].job && info.organs) {
    for (let k = 0; k < info.organs[ME].length; k++) {
      const w = info.organs[ME][k].up ? null : organWaitText(k, info.organs[ME][k].wait);
      if (w) {
        t.short = w.short;
        t.long = w.long;
        break;
      }
    }
  }
  if (el.textContent !== t.short) el.textContent = t.short;
  el.title = t.long;
  el.classList.toggle("wait", info.masons[ME].hold === 1 || info.masons[ME].hold === 3);
}

/** 5.9: whose men have the hill. */
function showHill(info: MatchInfo | null) {
  renderer.setHill(info?.road?.hill?.holder ?? null);
}

/** The storm meter: whoever is storming a courtyard now, how many against how many, how long they have held it. */
function updateStorm() {
  const info = matchInfo;
  const box = $("storm");
  if (!info || info.result) {
    box.hidden = true;
    sound.setStorm(0, 0);
    if (!info) for (const c of [0, 1]) renderer.setStorm(c, 0, false);
    return;
  }
  // storm[c] is how long the enemy of castle c has held its courtyard: ours is the storm of the enemy castle.
  const ours = info.storm[FOE] / info.stormHold, theirs = info.storm[ME] / info.stormHold;
  sound.setStorm(ours, theirs);
  for (const c of [0, 1]) renderer.setStorm(c, info.storm[c] / info.stormHold, info.attackers[c] > info.defenders[c] && info.attackers[c] >= 2);
  if (!info.storm[0] && !info.storm[1]) {
    box.hidden = true;
    return;
  }
  // The one nearer to winning shows.
  const mine = info.storm[FOE] >= info.storm[ME];
  const c = mine ? FOE : ME;
  const held = Math.floor(info.storm[c] / 60), of = Math.round(info.stormHold / 60);
  const a = info.attackers[c], d = info.defenders[c];
  const holding = a > d && a >= 2;
  box.hidden = false;
  box.classList.toggle("ours", mine);
  box.classList.toggle("theirs", !mine);
  $("storm-title").textContent = mine ? (holding ? "We hold their yard" : "Held up in their yard") : holding ? "They are in our yard" : "Held off in our yard";
  $("storm-count").textContent = `${a} men to ${d}, ${held} of ${of} seconds`;
  $("storm-fill").style.transform = `scaleX(${Math.min(1, info.storm[c] / info.stormHold)})`;
}

function onMatch(info: MatchInfo) {
  const prev = matchInfo;
  moments.match(info);
  matchInfo = { ...info, structures: info.structures ?? prev?.structures ?? null, masonry: info.masonry ?? prev?.masonry ?? null, stats: info.stats ?? prev?.stats ?? null, down: info.down ?? prev?.down ?? null, household: info.household ?? prev?.household ?? null };
  applyPending(matchInfo);
  threat.update(info.lanes, ME);
  updateWaves();
  updateGangs(info);
  soundscape.match(info, ME, FOE);
  householdMatch(info);
  updateRepairs();
  updateStorm();
  renderer.setPowder(info.powder, info.boxes);
  if (!info.result) {
    const was = prevGate;
    if (was) {
      if (!was.open[ME] && info.gateOpen[ME]) {
        showNote("Your gate is down", 4000);
        logMoment("Your gate was broken down", true);
      } else if (!was.open[FOE] && info.gateOpen[FOE]) {
        showNote("The enemy gate is down", 4000);
        logMoment("The enemy gate was broken down");
      } else if (was.hits[ME] === 0 && info.gateHits[ME] > 0) showNote("Your gate is under attack", 4000);
      else if (was.open[ME] && !info.gateOpen[ME]) {
        showNote("Your gate is repaired", 3000);
        logMoment("Your masons rehung your gate");
      } else if (was.open[FOE] && !info.gateOpen[FOE]) {
        showNote("The enemy gate is repaired", 3000);
        logMoment("The enemy rehung its gate", true);
      }
    }
    prevGate = { hits: [info.gateHits[0], info.gateHits[1]], open: [info.gateOpen[0], info.gateOpen[1]] };
    if (prev) {
      momentsOf(prev, info);
      organNotes(prev, info);
    }
    advise(info);
  }
  nudgeBuild(info);
  updateKeeps(info);
  if (info.structures) showHolds(info.structures);
  coach.onMatch(info);
  for (let o = 0; o + EARN_STRIDE <= info.earned.length; o += EARN_STRIDE) if ((info.earned[o] | 0) === ME && (info.earned[o + 2] | 0) === Earn.KeepHit) hitMark("keep", null);
  $("clock").textContent = clockText(info.result ? info.result.tick : info.tick);
  $("clock").classList.toggle("sudden", info.suddenDeath);
  $("sudden").hidden = !info.suddenDeath || !!info.result;
  $("gold").textContent = `${info.gold[ME]} gold`;
  // M3: the rate it comes in, what was earned since, the guns as built and bought.
  $("gold-rate").textContent = `+${info.income[ME].toFixed(1)}/s`;
  syncArms(info.arms);
  showHill(info);
  if (storeOf(info, ME)) powderBar.update(info, ME, (text) => showNote(text, 4500));
  markTabs(tabs, info, gid);
  // After M5: by slot, whether the masonry a gun would stand on is down (none can be bought for it until rebuilt).
  estate.onMatch(info, EMP[current] ?? null, current, EMP, EMP.map((_, i) => (gunOut[gid(i) * 2] ?? 0) === 2));
  const r = info.result;
  $("match-note").textContent = r ? endLine(r).short : "";
  // The end screen a moment after the end, so the collapse (or the storm) can be seen.
  if (r && endShownFor !== r.tick && mode !== "watch") {
    endShownFor = r.tick;
    clearTimeout(endTimer);
    if (r.winner !== -1) renderer.cheer(r.winner);
    if (r.reason === "keep" || r.reason === "storm") sound.matchEnd(r.winner === ME);
    // Against the AI a blow's last moment is shown before the end screen (S4); a surrender, the clock or a draw has no blow to show.
    // The bell of a duel: three strokes.
    if (duel && r.reason === "time") for (let k = 0; k < 3; k++) sound.bell(147, 0.55, k * 1.3);
    if (duel && r.winner !== -1 && r.reason !== "surrender") voice.say(r.winner === ME ? (r.reason === "time" ? "That is the bell, and ours is still the better castle." : "Down it comes! That is the match, captain.") : r.reason === "time" ? "The bell. Theirs by a nose." : "That was our banner, captain. Well. It was old.", { prio: 3, tone: r.winner === ME ? "good" : "bad", key: "won", ms: 5200 });
    if (r.winner === ME && siege) voice.say(siege.rules.goal.kind === "hold" || siege.rules.goal.kind === "hill" ? "That is the bell. They are going home." : r.reason === "storm" ? "The yard is ours!" : r.reason === "keep" ? "Down it comes!" : "That is that. Well shot, captain.", { prio: 3, tone: "good", key: "won", ms: 5200 });
    if ((mode === "versus" || mode === "guided" || mode === "siege") && r.winner !== -1 && (r.reason === "keep" || r.reason === "storm")) {
      endFlow = { tick: r.tick, at: clock(), clip: null };
      showNote("The last blow", 6000);
    } else endTimer = setTimeout(showEnd, FIXED ? 0 : r.reason === "surrender" ? 300 : r.reason === "goal" ? 4600 : 2600);
  }
}

/** Notes, the log and sounds for what changed since the last report. */
function momentsOf(prev: MatchInfo, info: MatchInfo) {
  // A duel's clock: a stroke of the bell with a minute to go, and the last ten seconds counted.
  if (duel && !info.result) {
    const was = bellIn(prev.tick), now = bellIn(info.tick);
    if (was > 60 && now <= 60) sound.bell(196, 0.4);
    else if (now <= 10 && Math.ceil(now) < Math.ceil(was)) sound.bell(523, 0.1);
  }
  // Ladders up against a wall.
  if (info.ladders[ME] > prev.ladders[ME]) {
    showNote("Enemy ladder on your wall", 4500, "bad");
    logMoment("The enemy raised a ladder against your wall", true);
  }
  if (info.ladders[FOE] > prev.ladders[FOE]) {
    showNote("Your ladder is up", 3500, "good");
    logMoment("Your crew raised a ladder against the enemy wall");
  }
  // Storms begun and beaten off.
  if (!prev.storm[FOE] && info.storm[FOE]) {
    showNote(`Storming their courtyard: hold it for ${Math.round(info.stormHold / 60)} s`, 5000);
    logMoment("Your men began to storm the enemy courtyard");
    sound.horn(true);
  } else if (prev.storm[FOE] && !info.storm[FOE]) {
    showNote("Your storm was beaten off", 3500, "bad");
    logMoment("The enemy beat your storm off", true);
  }
  if (!prev.storm[ME] && info.storm[ME]) {
    showNote("Your courtyard is being stormed", 5000);
    logMoment("The enemy began to storm your courtyard", true);
    sound.horn(false);
  } else if (prev.storm[ME] && !info.storm[ME]) {
    showNote("Storm beaten off", 3500, "good");
    logMoment("You beat the enemy's storm off");
  }
  purseStep(info);
  leadStep(info);
  // 3.7: men who form up behind a gate the enemy stands before, and go out together.
  for (const n of sallies.look(info.tick, ME, info.ranks, info.beset)) {
    voice.say(n.text, { prio: n.prio, tone: n.tone, key: n.key, again: n.again });
    if (n.out !== undefined) sound.horn(n.out);
  }
  // 5.5: rope and spring (before the giants: of one that a rope brought down, this is what there is to say).
  for (const n of ropeWatch.look({ tick: info.tick, guns: ALL_EMP, reload, structures: info.structures, timber: nations[FOE]?.name === "rope", powder: nations[ME]?.powder !== false }))
    if (voice.say(n.text, { prio: n.prio, tone: n.tone, key: n.key, again: n.again, ms: n.ms })) ropeWatch.said(n);
  // 5.2: the wagons, and the hills.
  for (const n of [...payWatch.look(info.road, ME, info.tick), ...tallWatch.look()]) {
    if (n.bell) sound.bell(659, 0.12);
    voice.say(n.text, { prio: n.prio, tone: n.tone, key: n.key, again: n.again });
    if (n.prio === 3 || n.key === "road-smashedTheirs" || n.key === "road-robbed") logMoment(n.text, n.tone === "bad", info.tick);
  }
  // The garrisons.
  if (prev.garrison[ME] > 0 && info.garrison[ME] === 0) logMoment("Your garrison fell", true);
  if (prev.garrison[FOE] > 0 && info.garrison[FOE] === 0) logMoment("The enemy garrison fell");
  // Masons starting on damage.
  const mine = info.masons[ME], theirs = info.masons[FOE];
  if (mine.job && !prev.masons[ME].job) logMoment(`Your masons began rebuilding ${mine.job}`);
  if (theirs.job && !prev.masons[FOE].job) {
    if (info.tick - lastEnemyMasonNote > 40 * 60) {
      lastEnemyMasonNote = info.tick;
      showNote(`Enemy masons repairing ${theirs.job}`, 4000);
    }
    logMoment(`Enemy masons began rebuilding ${theirs.job}`, true);
  }
  if (mine.up && mine.hold === 1 && prev.masons[ME].hold !== 1 && info.tick - lastGoldNote > 30 * 60) {
    lastGoldNote = info.tick;
    showNote("Your masons are waiting for gold", 3500);
  }
  if (info.suddenDeath && !prev.suddenDeath) {
    showNote("Sudden death: double income, faster reloads", 5000);
    logMoment("Sudden death");
    sound.suddenDeath();
  }
  // Time is called at 25:00: the keep with more floors under its banner wins, then the less battered castle.
  for (const [at, text] of [[20, "Five minutes left: then the taller keep wins"], [24, "One minute left"]] as const) {
    const t = at * 3600;
    if (prev.tick < t && info.tick >= t) showNote(text, 5000);
  }
}
/** 3.5: notes for the organs (the bell, the crane, the signal mast): yours down or back, theirs down as a toast, why one of yours waits. */
const ORGAN_DOWN = ["Your bell is down: your guns fire late", "Your crane is down: masons build only the lowest 4 m", "Your signal mast is down: orders reach only new waves"];
const ORGAN_UP = ["Your bell rings again", "Your crane is back", "Your signal mast is back up"];
const ORGAN_THEIRS = ["Their bell is down", "Their crane is down", "Their signal mast is down"];
/** Why one of yours waits (sim OrganWait 1 to 3): said once as it starts, and on the masons' line while it lasts. */
function organWaitText(organ: number, wait: number): { short: string; long: string } | null {
  if (wait === 1) return organ === 0 ? { short: "bell waits", long: "The bell waits for its tower" } : { short: "mast waits", long: "The signal mast waits for the keep's roof" };
  if (wait === 2) return { short: "crane down", long: "The crane is down: high work waits" };
  if (wait === 3) return { short: "works off", long: "Works repairs are off (Alt+5)" };
  return null;
}
let organWaitSaid = [0, 0, 0];
let lastOrganNote = -1e9;
function organNotes(prev: MatchInfo, info: MatchInfo) {
  if (!info.organs || !prev.organs) return;
  info.organs[ME].forEach((o, k) => {
    const was = prev.organs[ME][k];
    // 3.6: a bell or a mast without its keeper is silent: it says why (and when he is back, that it works again).
    if (was.keeper !== false && o.keeper === false && o.up) {
      const t = keeperNote(k, o.up, o.keeper);
      if (t) {
        showNote(t, 4500);
        logMoment(t, true);
        lastOrganNote = info.tick;
      }
    } else if (was.keeper === false && o.keeper !== false && o.up && k !== 1) {
      showNote(ORGAN_UP[k], 3500, "good");
      logMoment(ORGAN_UP[k]);
      lastOrganNote = info.tick;
    }
    if (was.up && !o.up) {
      showNote(ORGAN_DOWN[k], 4500);
      logMoment(ORGAN_DOWN[k], true);
      lastOrganNote = info.tick;
      organWaitSaid[k] = 0;
    } else if (!was.up && o.up) {
      showNote(ORGAN_UP[k], 3500, "good");
      logMoment(ORGAN_UP[k]);
      lastOrganNote = info.tick;
    }
    const w = !o.up ? organWaitText(k, o.wait) : null;
    if (!w) organWaitSaid[k] = 0;
    else if (organWaitSaid[k] !== o.wait && info.tick - lastOrganNote >= 180) {
      organWaitSaid[k] = o.wait;
      lastOrganNote = info.tick;
      showNote(w.long, 3500);
    }
  });
  info.organs[FOE].forEach((o, k) => {
    if (prev.organs[FOE][k].up && !o.up) {
      if (talks("works")) voice.say(`${ORGAN_THEIRS[k]}.`, { prio: 1, tone: "good", key: ORGAN_THEIRS[k] });
      logMoment(ORGAN_THEIRS[k]);
    }
  });
}
let lastEnemyMasonNote = -1e9;
let lastGoldNote = -1e9;

/** Each keep's floors left under its banner as last shown (they only ever go down), and how sound the floor under it is, for notes and the flash. */
let keepsShown: [number, number] = [3, 3];
let floorShown: [number, number] = [1, 1];
const keepMeters = [$("keep-mine"), $("keep-theirs")];
const FLOOR_NAMES = ["", "the lowest floor", "the upper floor", "the roof"];

/**
 * The keep tracker: a pip for each floor left under each banner (lowest
 * first, the roof last), yours first. The top one drains as shells crack and
 * break its boards, so every hit shows; masons laying boards back fill it.
 */
function showKeeps(levels: [number, number], soundness: [number, number], flash: [boolean, boolean] | false) {
  const teams = [ME, FOE];
  keepMeters.forEach((el, k) => {
    const team = teams[k], n = levels[team];
    el.classList.toggle("team0", team === 0);
    el.classList.toggle("low", n <= 1);
    el.querySelectorAll("i").forEach((pip, f) => {
      pip.classList.toggle("lost", f >= n);
      pip.style.setProperty("--fill", f === n - 1 ? String(Math.max(0.08, soundness[team])) : "1");
    });
    el.setAttribute("aria-label", n > 0 ? `${k === 0 ? "Your keep" : "The enemy keep"}: the banner stands on ${FLOOR_NAMES[n]}, ${Math.round(soundness[team] * 100)}% sound, ${n - 1} more ${n === 2 ? "floor" : "floors"} below` : `${k === 0 ? "Your keep" : "The enemy keep"} has fallen`);
    if (flash && flash[team]) {
      el.classList.remove("hit");
      void el.offsetWidth; // restart the flash
      el.classList.add("hit");
    }
  });
}

/**
 * 3.4: the thin bar under each keep's pips: how much the keep's weakest course still holds (the sim's report every
 * quarter second), green over 0.6, amber, red under 0.3.
 */
const holdsBars = [$("holds-mine"), $("holds-theirs")];
function showHolds(list: readonly StructureInfo[]) {
  [ME, FOE].forEach((team, k) => {
    const s = list[team * 5];
    const bar = holdsBars[k];
    if (!s || !bar) return;
    const h = s.state === 3 ? 0 : Math.max(0, Math.min(1, s.holds));
    const text = `Holds ${Math.floor(h * 100 + 1e-6)}%: how much its weakest course still holds`;
    if (bar.title !== text) {
      bar.title = text;
      bar.setAttribute("aria-label", text);
      bar.dataset.holds = holdsClass(h);
      (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${h})`;
    }
  });
}

/** A keep losing a floor under its banner, or a board of it: the tracker, a note and the log. */
function updateKeeps(info: MatchInfo) {
  const k = info.keeps, h = info.keepFloor;
  if (!k || !h) return;
  const was = keepsShown, wasH = floorShown;
  const now: [number, number] = [Math.min(was[0], k[0]), Math.min(was[1], k[1])];
  // Whole boards in twelfths (a crack is half a board of six), so the HUD redraws only when a board changes.
  const hq: [number, number] = [Math.round(h[0] * 12) / 12, Math.round(h[1] * 12) / 12];
  const floorGone = now[0] !== was[0] || now[1] !== was[1];
  if (!floorGone && hq[0] === wasH[0] && hq[1] === wasH[1]) return;
  keepsShown = now;
  floorShown = hq;
  const worse = (t: 0 | 1) => now[t] < was[t] || (now[t] === was[t] && hq[t] < wasH[t]);
  showKeeps(now, hq, [worse(0), worse(1)]);
  if (floorGone && !info.result && now[ME] < was[ME]) underFirePulse(true);
  if (!floorGone || info.result) return;
  const theirs = mode === "online" ? `${friendName}'s` : "The enemy";
  if (now[FOE] < was[FOE] && now[FOE] > 0) {
    showNote(now[FOE] === 2 ? `${theirs} roof is in: two floors to go` : `${theirs} banner is on its last floor`, 4500, "good");
    logMoment(now[FOE] === 2 ? `${theirs} keep's roof caved in` : `${theirs} banner came down to the lowest floor`);
    sound.horn(true);
  }
  if (now[ME] < was[ME] && now[ME] > 0) {
    showNote(now[ME] === 2 ? "Your roof is in: two floors left" : "Your banner is on its last floor", 4500, "bad");
    logMoment(now[ME] === 2 ? "Your keep's roof caved in" : "Your banner came down to the lowest floor", true);
    sound.horn(false);
  }
}

/**
 * Advice for a player whose gold piles up unspent: a few nudges a match,
 * well apart, and never while they are building anyway.
 */
let advice = { lastBuild: 0, at: -1e9, count: 0, built: 0 };
function noteBuilt() {
  guide.mark("build");
  advice.lastBuild = matchInfo?.tick ?? 0;
}
function advise(info: MatchInfo) {
  if (mode === "watch" || purseOn()) return;
  const t = info.tick, gold = info.gold[ME];
  if (gold < 320 || t < 50 * 60 || t - advice.lastBuild < 45 * 60 || t - advice.at < 80 * 60 || advice.count >= 4 || estate.wheelOpen) return;
  // Only when there is something left to build or buy.
  const plots = estate.emptyPlots(), slots = EMP.filter((e) => e.empty && e.allowed?.length).length;
  if (!plots && !slots) return;
  advice.at = t;
  advice.count++;
  showNote(`${gold} gold unspent: press B to build`, 5000);
}

/** The Build button by your gold: it opens the build menu, and glows while there is gold to spend and nothing built yet, or gold piling up. */
const buildBtn = $<HTMLButtonElement>("build-btn");
buildBtn.addEventListener("click", () => {
  buildBtn.blur();
  if (estate.wheelOpen) estate.wheel.close();
  else estate.openList();
});
function nudgeBuild(info: MatchInfo) {
  const gold = info.gold[ME];
  const room = estate.emptyPlots() > 0 || EMP.some((e) => e.empty && e.allowed?.length);
  buildBtn.classList.toggle("nudge", !purseOn() && !info.result && !estate.wheelOpen && room && gold >= 160 && (advice.lastBuild === 0 || gold >= 450));
}

/** Paused by the player (P, or the menu): Versus AI and the Practice range only (a friend's match never waits for a menu). */
let userPause = false;
function setPause(on: boolean) {
  if (on && mode !== "versus" && mode !== "practice" && mode !== "guided" && mode !== "watch" && mode !== "siege") return;
  if (userPause === on) return;
  userPause = on;
  watch.setPaused(on);
  send({ t: "pause", paused: on || document.hidden || replayHold });
  sound.setPaused(on || document.hidden);
  $("paused").hidden = !on || !$("menu").hidden;
  if (on) document.exitPointerLock?.();
}

/** M3: trick shots as the end screen says them (ricochet, collapse, multi-kill, keep hit counts). */
function trickText(t: number[]): string {
  const names = ["ricochet", "collapse", "multi-kill", "keep hit"];
  const parts = names.map((k, i) => [k, t[i] ?? 0] as const).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}${n > 1 ? "s" : ""}`);
  return parts.length ? parts.join(", ") : "none";
}

/** A siege lost by its own order: what went wrong, by what was asked for. */
const TOO_LATE: Partial<Record<MarchSiege["rules"]["goal"]["kind"], string>> = {
  wagons: "Too many of them got home. What is still on the road would not be enough.",
  hill: "The hill is theirs, and the gun with it.",
  giants: "He is through the wall, and everybody else is coming in after him.",
  towers: "They have brought down all of ours. There is nobody left who throws.",
};

/** How a match ended, in a few words and in a sentence. */
function endLine(r: NonNullable<MatchInfo["result"]>): { short: string; long: string } {
  if (r.winner === -1) {
    const why = r.reason === "storm" ? "Both courtyards fell together." : r.reason === "surrender" ? "Both sides gave up at once." : r.reason === "time" ? "Time was called with both keeps standing as high and as battered." : "Both banners came down together.";
    return { short: "A draw", long: why };
  }
  const won = r.winner === ME;
  if (r.reason === "time" && duel) {
    const [a, b] = [keepsShown[ME], keepsShown[FOE]], floors = (n: number) => `${inWords(n)} ${n === 1 ? "floor" : "floors"}`;
    const how = a !== b ? `your banner had ${floors(a)} under it, theirs ${inWords(b)}` : won ? "floor for floor, and theirs had lost more of its stone" : "floor for floor, and yours had lost more of its stone";
    return { short: won ? "The bell: your castle is the better one" : "The bell: theirs is the better castle", long: `The bell went at ${clockText(DUEL.seconds * 60)}: ${how}.` };
  }
  if (r.reason === "time") return won ? { short: "Time: you held out better", long: "Time was called at 25:00: your keep stood taller (or less battered) than theirs." } : { short: "Time: they held out better", long: "Time was called at 25:00: their keep stood taller (or less battered) than yours." };
  if (r.reason === "goal") return won ? { short: "The order is carried out", long: siege?.won ?? "The order is carried out." } : { short: "The order came to nothing", long: (siege && TOO_LATE[siege.rules.goal.kind]) ?? "There is no carrying out that order any more." };
  if (r.reason === "surrender") return won ? { short: "The enemy surrendered", long: mode === "online" ? `${friendName} surrendered.` : "The enemy surrendered." } : { short: "You surrendered", long: "You gave up the match." };
  if (r.reason === "storm") return won ? { short: "The enemy courtyard is yours", long: "Your men held the enemy courtyard." } : { short: "Your courtyard has fallen", long: "The enemy held your courtyard." };
  return won ? { short: "The enemy keep has fallen", long: "The enemy keep's banner is on the ground." } : { short: "Your keep has fallen", long: "Your keep's banner is on the ground." };
}

/** 3.6: people of a side's household lost (TeamStats.householdLost; "" until the match's stats carry it). */
const householdLost = (s: { householdLost: number }): number => s.householdLost;

/** The quality pass: a match goes into the records once (keyed on its world and its result's tick), and its news stays with its end screen. */
const endOnce = new OnceGuard();
let endNews: News[] = [];
function showEnd() {
  const info = matchInfo;
  if (!info || !info.result || !playing()) return;
  const r = info.result;
  $("end-title").textContent = r.winner === ME ? "Victory" : r.winner === FOE ? "Defeat" : "Draw";
  $("end-them").textContent = mode === "online" ? friendName : "Theirs";
  $("end-again").textContent = mode === "online" ? "Back to the lobby" : "Play again";
  $("end-line").textContent = `${endLine(r).long} ${clockText(r.tick)} on the clock.`;
  // M6: the guided match's own end screen (a win moves on to Versus AI at the Squire).
  const guided = mode === "guided";
  const gwon = guided && r.winner === ME;
  $("end-guided").hidden = !gwon;
  if (gwon) {
    try {
      localStorage.setItem("keepfall.guided", "won");
    } catch {}
    showGuidedTag();
  }
  if (guided) {
    $("end-line").textContent = gwon ? "You won your first match." : r.winner === FOE ? "The enemy won this time." : endLine(r).long;
    $("end-again").textContent = gwon ? "Versus AI: Squire" : "Try again";
  }
  const mas = info.masonry ?? info.down;
  const st = info.stats;
  const [a, b] = [ME, FOE];
  // The quality pass: the outcome's colour, the records (once a match), the tiles and one line of advice.
  const outcome = outcomeOf(r, ME);
  const endEl = $("end");
  endEl.classList.remove("won", "lost", "draw");
  endEl.classList.add(outcome);
  if (endOnce.take(`${gen}:${r.tick}`)) {
    const out = recordResult(loadRecords(), { mode: mode ?? "", level: matchLevel, duel, outcome, ticks: r.tick });
    saveRecords(out.records);
    endNews = out.news;
    for (const d of ["end-details", "end-log-box"]) $<HTMLDetailsElement>(d).open = false;
  }
  renderNews($("end-news"), endNews);
  const themName = mode === "online" ? friendName : "Enemy";
  renderTiles($("end-tiles"), tiles({ masonry: mas, fallen: info.fallen, shots: info.shots, stats: st }, ME, FOE), themName);
  $("end-tip").textContent = adviceFor({ outcome, reason: r.reason, mode: mode ?? "", level: matchLevel, ticks: r.tick, wavesMine: info.waves[ME], wavesTheirs: info.waves[FOE], goldLeft: info.gold[ME], purse: purseOn(), duel, gunsSilenced: st ? st[ME].gunsSilenced : null, gunsLost: st ? st[ME].gunsLost : null });
  const pulled = (t: number) => (info.rope?.fetched[t] ?? []).reduce((s, n) => s + n, 0);
  const trickCount = (t: number[]) => t.reduce((s, n) => s + (n ?? 0), 0);
  const rows: TableRow[] = [
    ["Masonry lost", mas ? mas[a] : "", mas ? mas[b] : ""],
    ["Stones rebuilt", st ? st[a].stonesRebuilt : "", st ? st[b].stonesRebuilt : ""],
    ["Gold earned", st ? st[a].goldEarned : "", st ? st[b].goldEarned : ""],
    ["Gold spent", st ? st[a].goldSpent : "", st ? st[b].goldSpent : ""],
    // M3: trick shots by kind.
    ["Trick shots", trickText(info.tricks[a]), trickText(info.tricks[b]), trickCount(info.tricks[a]), trickCount(info.tricks[b])],
    // After M5: guns knocked out.
    ["Guns silenced", st ? st[a].gunsSilenced : "", st ? st[b].gunsSilenced : ""],
    ["Men lost", info.fallen[a], info.fallen[b]],
    ["Household lost", st ? householdLost(st[a]) : "", st ? householdLost(st[b]) : ""],
    // Phase 5: the butcher's bill, where the page shows such things.
    ["Limbs lost", goreLevel() === 2 ? billText(bloods.bill[a]) || "none" : "", goreLevel() === 2 ? billText(bloods.bill[b]) || "none" : "", bloods.limbs(a), bloods.limbs(b)],
    ["Waves sent", info.waves[a], info.waves[b]],
    // 5.2: a castle's own wagons home, the other's taken, and the other's broken on the road.
    ["Pay wagons home", st ? st[a].wagonsHome : "", st ? st[b].wagonsHome : ""],
    ["Pay wagons taken", st ? st[b].wagonsRobbed : "", st ? st[a].wagonsRobbed : ""],
    ["Pay wagons wrecked", st ? st[b].wagonsLost : "", st ? st[a].wagonsLost : ""],
    // 5.9: how long each had the hill, and the great gun with it.
    ["Time on the hill", st && st[a].hillHeld ? clockText(st[a].hillHeld) : "none", st && st[b].hillHeld ? clockText(st[b].hillHeld) : "none", st?.[a].hillHeld ?? 0, st?.[b].hillHeld ?? 0],
    ["Giants brought down", st ? st[b].giantsLost : "", st ? st[a].giantsLost : ""],
    // 5.5: what the harpoons fetched, and whom the bolts nailed.
    ["Pulled down", pulledText(info.rope?.fetched[a]) || "none", pulledText(info.rope?.fetched[b]) || "none", pulled(a), pulled(b)],
    ["Men nailed", info.rope?.nailed[a] ?? 0, info.rope?.nailed[b] ?? 0],
    ["Ladders raised", st ? st[a].laddersRaised : "", st ? st[b].laddersRaised : ""],
    ["Storms begun", st ? st[a].stormsBegun : "", st ? st[b].stormsBegun : ""],
    ["Shots fired", info.shots[a], info.shots[b]],
  ];
  // Only what happened: a row nobody has anything in says nothing, nor does gold where there is none to spend.
  const gold = showsNow().build;
  renderTable($("end-table"), rows.filter(([label, a, b]) => (gold || !/^Gold/.test(label)) && ![a, b].every((v) => v === 0 || v === "" || v === "none")));
  const log = $("end-log");
  log.textContent = "";
  log.hidden = matchLog.length === 0;
  $("end-log-box").hidden = log.hidden;
  for (const m of matchLog) {
    const li = document.createElement("li");
    if (m.bad) li.className = "bad";
    const b = document.createElement("b");
    b.textContent = clockText(m.tick);
    li.append(b, m.text);
    log.appendChild(li);
  }
  // S5: the film, from the reel (never against a friend, and not with an empty reel).
  recorder.flush();
  const clips = recorder.reel.length;
  const filmOk = mode !== "online" && clips > 0;
  $("end-film").hidden = $("end-film-save").hidden = !filmOk;
  setFilmStatus(filmOk ? filmNote(clips) : "");
  $("end").hidden = false;
  document.exitPointerLock?.();
  endPage();
}

/** A bridge's road as the player sees it ("Left", "Centre", "Right"; k indexes the layout's bridges). */
const roadName = (k: number): string => {
  const n = ownSide(layout.bridges[k].site.name);
  return n === "left" ? "Left" : n === "right" ? "Right" : "Centre";
};

/** The command card's line for your bridge gangs: where each is, and what holds it. */
function updateGangs(info: MatchInfo) {
  const lines = info.gangs.map((g) => {
    const what = g.state === 0 ? "walking" : g.state === 1 ? (info.gold[ME] < REGISTER.gangCost ? `waiting (${REGISTER.gangCost} gold)` : "waiting (enemy near)") : `at work ${Math.round(g.progress * 100)}%`;
    return `${roadName(g.bridge)} bridge: gang ${what}`;
  });
  const el = $("gangs");
  const t = lines.join("\n");
  el.hidden = lines.length === 0;
  if (el.textContent !== t) el.textContent = t;
}

/** The bridges from the player's left to right, as the overlay's status line shows them. */
function updateBridges() {
  // Castle 1's left is +x, castle 0's is -x.
  const leftFirst = ME === 1 ? -1 : 1;
  const parts = layout.bridges
    .map((b, k) => ({ name: ownSide(b.site.name), open: bridgesOpen[k] ?? true, x: b.site.x }))
    .sort((a, b) => leftFirst * (a.x - b.x))
    .map((b) => `${b.name} <b class="${b.open ? "" : "down"}">${b.open ? "open" : "down"}</b>`);
  const anyDown = layout.bridges.some((_, k) => !(bridgesOpen[k] ?? true));
  $("bridges").innerHTML = `Bridges: ${parts.join(", ")}${anyDown ? '. <span class="hint-down">Down: send waves to relay</span>' : ""}`;
}

function onBridges(open: boolean[]) {
  const was = bridgesOpen;
  bridgesOpen = open;
  moments.bridges(was, open);
  updateBridges();
  for (let k = 0; k < open.length; k++) {
    if (was[k] && !open[k]) showNote(`${roadName(k)} bridge down: send a wave down that road to relay it`, 4500, "bad");
  }
}

function toggleNav(on = !navOn) {
  navOn = on;
  send({ t: "nav", on });
  renderer.setNavOverlay(on);
  $("bridges").hidden = !on;
  navBox.checked = on;
}
const navBox = $<HTMLInputElement>("navbox");
navBox.addEventListener("change", () => toggleNav(navBox.checked));

/** Feats earned for the first time in this match: they wait for its last page, so a battle is not interrupted for them. */
let newFeats: string[] = [];
/** On the range, which has no last page: one short line in the corner, never over the middle of the screen. */
let featTimer: ReturnType<typeof setTimeout> | undefined;
let featToastMs = 5200;
// The quality pass: the toast lives in the weapon card, just above it whatever the card's height (never on the guide panel).
document.querySelector(".weapon")?.appendChild($("feat-toast"));
function showFeatToast(list: Array<{ def: FeatDef; value: number }>) {
  if (mode !== "practice") {
    for (const x of list) if (!newFeats.includes(x.def.name)) newFeats.push(x.def.name);
    return;
  }
  const el = $("feat-toast");
  $("feat-toast-tag").textContent = "Feat";
  const { def, value } = list[0];
  const size = def.unit && value > 1 ? ` (${value} ${def.unit})` : "";
  $("feat-toast-name").textContent = def.name + size;
  $("feat-toast-hint").textContent = list.length > 1 ? `And ${list.slice(1).map((x) => x.def.name).join(", ")}` : def.hint;
  el.hidden = false;
  el.classList.remove("show");
  void el.offsetWidth; // restart the slide
  el.classList.add("show");
  clearTimeout(featTimer);
  featTimer = setTimeout(() => (el.hidden = true), featToastMs);
}

/** The book of feats: earned ones with their date and best, the rest dimmed with their hint. */
function showBook() {
  // The quality pass: earned feats first, a lock on the rest, a brass bar under the count.
  const rows = feats.list();
  rows.sort((x, y) => Number(!!y.record) - Number(!!x.record));
  const got = feats.earned();
  $("book-count").textContent = `${got} of ${rows.length} feats`;
  $("book-bar-fill").style.width = `${rows.length ? (100 * got) / rows.length : 0}%`;
  const list = $("book-list");
  list.textContent = "";
  for (const { def, record } of rows) {
    const li = document.createElement("li");
    li.className = record ? "got" : "not";
    if (!record) li.insertAdjacentHTML("afterbegin", icon("lock", "lock"));
    const name = document.createElement("b");
    name.textContent = def.name;
    const hint = document.createElement("span");
    hint.textContent = def.hint;
    const meta = document.createElement("i");
    // "Your best 8 men, first on 22 December"
    const day = record ? /^(\d+)-(\d+)-(\d+)$/.exec(record.first) : null;
    const best = record ? bestText(def, record) : "";
    meta.textContent = record ? `${best ? `Your best ${best}, first` : "First"}${day ? ` on ${dateWords(dayNumber(+day[1], +day[2], +day[3]))}` : " some time ago"}` : "";
    li.append(name, hint, meta);
    list.append(li);
  }
  $("menu").classList.add("behind");
  $("book").hidden = false;
  $<HTMLButtonElement>("book-close").focus({ preventScroll: true });
}
$("book-open").addEventListener("click", showBook);
function closeBook() {
  $("book").hidden = true;
  $("menu").classList.remove("behind");
}
$("book-close").addEventListener("click", closeBook);
$("book").addEventListener("keydown", (ev) => {
  if (ev.key !== "Escape") return;
  ev.stopPropagation();
  closeBook();
  $<HTMLButtonElement>("book-open").focus({ preventScroll: true });
});

let noteTimer: ReturnType<typeof setTimeout> | undefined;
let lastNoteAt = -1e9;
/** The quality pass: notes by tone, the trail of the ones just replaced, the red edge when your castle is hit. Display only. */
const noteTrail = new NoteTrail(() => performance.now());
const underFire = new UnderFire(() => performance.now());
let trailTimer: ReturnType<typeof setTimeout> | undefined;
function drawNoteTrail() {
  clearTimeout(trailTimer);
  const now = performance.now();
  drawTrail($("note-trail"), noteTrail.trail(), now);
  const next = noteTrail.nextExpiry();
  if (next >= 0) trailTimer = setTimeout(drawNoteTrail, Math.max(30, next - now + 20));
}
function underFirePulse(strong: boolean) {
  if (underFire.take(strong)) pulseUnderFire($("underfire"), strong);
}
function showNote(text: string, ms: number, tone: NoteTone = noteTone(text)) {
  // The battle talks through the sergeant, and only while you are in it: not behind a page, in the title's war, a clip or a replay.
  if (mode === null || mode === "show" || mode === "watch" || front.page || photo || player.playing) return;
  // (An empty purse is how the sergeant's purse looks between two errands.)
  if (purseOn() && text.startsWith("Your masons are waiting for gold")) return;
  const r = reword(text, tone);
  if (r && !muted(siege?.id ?? null, r.text) && (!r.about || talks(r.about))) voice.say(r.text, { prio: r.prio, tone, key: r.text });
  if (isUnderFireNote(text, tone) && !matchInfo?.result) underFirePulse(false);
  lastNoteAt = performance.now();
  void ms;
}
/** A slip of paper in the corner: what the page itself has to say (a saved file, a setting), never the battle. */
function slip(text: string, ms: number, tone: NoteTone = "info") {
  const note = $("note");
  note.textContent = text;
  note.classList.remove("tone-bad", "tone-good", "tone-info");
  note.classList.add("slip", `tone-${tone}`);
  note.hidden = false;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => (note.hidden = true), ms);
}
$("more").addEventListener("click", () => send({ t: "input", input: { kind: "minions", count: 6 } }));
const help = $("help");
// The quality pass: the Controls and Settings drawer (H, the Controls button), the pause card's buttons, full screen.
const helpPanel = new HelpPanel({ resume: () => setPause(false) });
$("guide-show").addEventListener("click", () => {
  $<HTMLButtonElement>("guide-show").blur();
  if (mode === "guided") coach.show();
  else guide.start(mode === null ? null : isMatch() ? "match" : "practice", true);
  help.hidden = true;
});
// A checkbox or a slider keeps no focus once changed: the game's keys stay the game's (Space never toggles it again).
for (const el of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input[type=checkbox], input[type=range], select")) el.addEventListener("change", () => el.blur());
hud.shotCam.addEventListener("change", () => toggleShotCam(hud.shotCam.checked));
// M3: in the overview, a click (not a drag) on one of your plots opens the build wheel on it.
let downAtPx: { x: number; y: number } | null = null;
canvas.addEventListener("pointerdown", (e) => {
  downAtPx = view === "overview" ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener("pointerup", (e) => {
  const d = downAtPx;
  downAtPx = null;
  if (!d || view !== "overview" || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
  // One of your plots under the pointer wins (a mark's small disc must not eat a click meant for a plot); else a click on one of your marks orders the salvo at it.
  const p = isMatch() ? renderer.pick(e.clientX, e.clientY) : null;
  const plot = p ? estate.plotAt(p.x, p.z) : -1;
  if (plot >= 0) {
    estate.openPlot(plot);
    return;
  }
  const n = markAt(e.clientX, e.clientY);
  if (n > 0) orderSalvo(n);
});
$("overview-btn").addEventListener("click", () => toggleOverview());

// ---- 3.2 range and register ---------------------------------------------------------
/** A tab flashes as its gun fires in a salvo. */
function flashTab(slot: number) {
  const b = tabs[slot];
  if (!b) return;
  b.classList.remove("firing");
  void b.offsetWidth; // restart the animation
  b.classList.add("firing");
  setTimeout(() => b.classList.remove("firing"), 600);
}

/** Forget every mark (a new world). */
function resetRegister() {
  practiceReg = null;
  marksSeen = new Map();
  salvoWatch = 0;
  salvoKeys.cancel();
  mortarBox.checked = false;
  markChips.update([], 0, false);
  renderer.setChalk([]);
  markHint.hidden = true;
}

/** The register as the worker last said it, onto the chips, the chalk and the notes (every frame message). */
function syncRegister() {
  const reg = regInfo();
  const marks = reg?.marks ?? [];
  markChips.update(marks, reg?.salvoReady ?? 0, mortarBox.checked);
  if (!isMatch()) $("command").hidden = marks.length === 0;
  renderer.setChalk(marks.map((m) => ({ n: m.n, x: m.x, y: m.y, z: m.z, life: m.left / m.life })));
  const line = salvoLine(salvoKeys.armed, marks, reg?.salvoReady ?? 0);
  if ($("salvo-line").textContent !== line) $("salvo-line").textContent = line;
  salvoLineArmed = salvoKeys.armed;
  // A new mark: a note (and the guide's tick). A refreshed one keeps its tick.
  const now = new Map<number, number>();
  for (const m of marks) {
    now.set(m.n, m.made);
    if (marksSeen.get(m.n) !== m.made && mode !== null) {
      if (volleyWait > performance.now()) volleyOn = m.n;
      else showNote(`Marked: ${m.place} (your guns watch it)`, 2200);
      guide.mark("mark");
    }
  }
  marksSeen = now;
  if (volleyOn > 0) {
    const n = volleyOn;
    volleyOn = 0;
    volleyWait = 0;
    orderSalvo(n);
  }
}

/** T: mark where the last shot of the gun you ride landed, while it may be marked (5 s). */
function markHere() {
  const reg = regInfo();
  if (!reg || !ready || userPause || matchInfo?.result || view !== "sight") return;
  let id = gid(current);
  if (!reg.canMark.includes(id)) {
    // The gun you ride has nothing to mark: the newest landing of any of your guns will do.
    let best = -1, bt = -2;
    for (const k of reg.canMark) {
      const t = landing[k - BASE]?.tick ?? -1;
      if (t > bt) (best = k), (bt = t);
    }
    if (best < 0) {
      showNote("Nothing to mark: fire a shot first", 2200);
      return;
    }
    id = best;
  }
  send({ t: "input", input: { kind: "mark", emplacement: id } });
  sound.ui("click");
  reg.canMark = reg.canMark.filter((k) => k !== id);
}

/** Fire for effect at a mark (0: the newest): every gun that bears fires, one after another. */
function orderSalvo(n: number) {
  const reg = regInfo();
  if (!reg || !ready || userPause || matchInfo?.result) return;
  const num = n === 0 ? newestMark(reg.marks) : n;
  const m = reg.marks.find((k) => k.n === num);
  if (!m) return;
  if (reg.salvoReady > 0) {
    showNote(`Salvo ready in ${Math.ceil(reg.salvoReady / 60)} s`, 2200);
    return;
  }
  const why = bearWhy(m, mortarBox.checked);
  if (why) {
    showNote(why, 2200);
    return;
  }
  send({ t: "input", input: mortarBox.checked ? { kind: "salvo", mark: num, mortar: true } : { kind: "salvo", mark: num } });
  reg.salvoReady = REGISTER.salvoEvery;
  salvoWatch = clock() + 4000;
  const e = EMP[current];
  sound.salvoRoll(e.x, e.y, e.z);
  const guns = mortarBox.checked ? m.bearM : m.bear;
  showNote(`Fire for effect at mark ${num}: ${guns} ${guns === 1 ? "gun" : "guns"}`, 2600);
}

/** How near (px) a click must be to a mark's centre to pick it in the overview. */
const MARK_PICK = 14;

/** The number of your mark under a click in the overview (the nearest within MARK_PICK pixels), or 0. */
function markAt(clientX: number, clientY: number): number {
  const reg = regInfo();
  if (!reg) return 0;
  const r = canvas.getBoundingClientRect();
  let best = 0, bd = MARK_PICK * MARK_PICK;
  for (const m of reg.marks) {
    const p = renderer.project(m.x, m.y + 0.5, m.z);
    if (!p) continue;
    const d = (p.x + r.left - clientX) ** 2 + (p.y + r.top - clientY) ** 2;
    if (d < bd) {
      bd = d;
      best = m.n;
    }
  }
  return best;
}

/** The "T mark" label sits on your last landing while it may be marked; a click on it marks it too (with the mouse free). */
function placeMarkHint() {
  const reg = regInfo();
  const l = landing[current];
  const show = !!reg && !!l && view === "sight" && !follow && !ride && !EMP[current].empty && reg.canMark.includes(gid(current)) && !blockedNow();
  const p = show && l ? renderer.project(l.x, l.y + 1.2, l.z) : null;
  if (!p) {
    if (!markHint.hidden) markHint.hidden = true;
    return;
  }
  if (markHint.hidden) markHint.hidden = false;
  markHint.style.transform = `translate(${(p.x + 10).toFixed(1)}px, ${(p.y - 26).toFixed(1)}px)`;
}
/** Key hints: the strip on the weapon card, and the actions the page sees (three sightings and a hint is gone). */
const keyHints = new KeyHints($("keyhints"));
const keyHintsBox = $<HTMLInputElement>("keyhints-box");
keyHintsBox.checked = keyHints.on;
keyHintsBox.addEventListener("change", () => {
  keyHints.setEnabled(keyHintsBox.checked);
  hints.on = keyHintsBox.checked;
  keyHints.update(keyHintState(false));
});
function keyHintState(blocked: boolean) {
  const e = EMP[current];
  const pad = input.usedPad;
  return {
    view,
    weapon: e && !e.empty ? e.weapon : null,
    locked: input.locked,
    usedPad: pad,
    riding: !!ride,
    following: !!follow,
    canMark: !markHint.hidden,
    buildOpen: estate.wheelOpen,
    hasEmptySlot: EMP.some((g) => g.empty && g.allowed?.length),
    isMatch: isMatch(),
    hasMarks: (regInfo()?.marks.length ?? 0) > 0,
    hasRound: hasRound(current),
    rope: ropeKey(),
    paused: userPause,
    suppressed: blocked || mode === null || mode === "watch" || player.playing || film.active || !!photo || !!endFlow,
  } as const;
}
let keyHintFrame = 0;
function updateKeyHints(blocked: boolean) {
  if ((keyHintFrame++ & 3) !== 0) return;
  keyHints.update(keyHintState(blocked));
}
let prevZoomHeld = false, prevWheelOpen = false;
/** Count what the player just did, for the hints that go away once learned. Reads the keys; sends nothing. */
function countKeyUses(p: ReturnType<typeof input.read>, blocked: boolean, salvo: boolean) {
  if (blocked || mode === null) return;
  const sight = view === "sight" && !ride;
  if (sight && p.fire && !estate.wheelOpen) keyHints.use(harpoonAt(current) ? "cast" : "fire");
  if (p.fire || p.weapon >= 0 || p.next || p.prev || p.overview || input.mouseX || input.mouseY) actedAt = clock();
  if (sight && p.fire && !estate.wheelOpen && rl(current) === 0) {
    hints.use(HINT_OF[EMP[current]?.weapon ?? "longGun"] ?? "fire");
    if (input.clickRefused) hints.use("nomouse");
  }
  if (p.weapon >= 0 || p.next || p.prev) hints.use("guns");
  if (p.overview) hints.use("table");
  if (input.zoomHeld) hints.use("zoom");
  if (sight && input.zoomHeld && !prevZoomHeld) keyHints.use("zoom");
  prevZoomHeld = input.zoomHeld;
  if (estate.wheelOpen && !prevWheelOpen) hints.use("build");
  if (estate.wheelOpen && !prevWheelOpen) keyHints.use(view === "overview" ? "ov-build" : "build");
  prevWheelOpen = estate.wheelOpen;
  if (salvo) keyHints.use("salvo");
  if (p.spin) keyHints.use("spin");
  if (p.round) keyHints.use("round");
  if (p.fuseUp || p.fuseDown) keyHints.use("fuse");
  if (p.shotCam) keyHints.use("shotcam");
  if (p.overview) keyHints.use(view === "overview" ? "ov-back" : "overview");
  if (p.weapon >= 0 || p.next || p.prev) keyHints.use("gun");
  if (view === "overview" && input.wheel) keyHints.use("ov-zoom");
}
canvas.addEventListener("pointermove", (e) => {
  if (view === "overview" && (e.buttons & 1) !== 0 && (Math.abs(e.movementX) + Math.abs(e.movementY)) > 2) keyHints.use("ov-orbit");
});
const blockedNow = () => !$("menu").hidden || !$("end").hidden || !$("gone").hidden;
markHint.addEventListener("click", () => {
  markHint.blur();
  markHere();
});
mortarBox.addEventListener("change", () => syncRegister());
/** K: the impact cam on or off (an inset on where your shot lands). */
function toggleImpactCam(on = !impactEnabled()) {
  setImpactEnabled(on);
  slip(on ? "Impact cam on: a small view of where your shot lands" : "Impact cam off", 2400);
}
bindImpactFrame($("impact"), (on) => document.body.classList.toggle("impact-swapped", on));

function toggleShotCam(on = !shotCam[camOf(current)]) {
  shotCam[camOf(current)] = on;
  if (!on) endRide();
  try {
    localStorage.setItem("keepfall.shotCam", shotCam.map((b) => (b ? "1" : "0")).join(""));
  } catch {}
  updateHud(true);
}

// First launch: a quick graphics test. Starting at Ultra, each tier renders
// the live scene for about 1.5 seconds; the first whose 95th-percentile frame
// fits 60 fps (with a little slack) is kept and saved.
let calib: { tier: number; frames: number[]; warm: number } | null = null;
function calibrate(dt: number) {
  if (!calib || !ready || paused) return;
  if (calib.warm > 0) {
    calib.warm--;
    return;
  }
  calib.frames.push(dt);
  if (calib.frames.length < 90) return;
  const sorted = calib.frames.slice().sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  if (p95 <= 1 / 60 * 1.12 || calib.tier === 0) {
    const tier = TIER_ORDER[calib.tier];
    calib = null;
    try {
      localStorage.setItem("keepfall.quality", tier);
    } catch {}
    if (front.page) slip(`Picture quality set to ${tier} for this machine.`, 4500);
    return;
  }
  calib.tier--;
  calib.frames = [];
  calib.warm = 30;
  quality.value = TIER_ORDER[calib.tier];
  renderer.setQuality(quality.value as QualityTier);
  renderer.resize();
}

// ---- frame pacing: dynamic resolution first, the quality tier last (see pacing.ts) ----------
const TIER_ORDER: QualityTier[] = ["low", "medium", "high", "ultra"];
const pacer = new Pacer();

function pace(dt: number, now: number) {
  if (!ready || paused || calib || FIXED) return;
  const r = pacer.frame(dt * 1000, renderer.gpuTime(), now);
  if (r.dropTier) {
    const i = TIER_ORDER.indexOf(quality.value as QualityTier);
    if (i > 0) {
      quality.value = TIER_ORDER[i - 1];
      renderer.setQuality(quality.value as QualityTier);
      renderer.resize();
      slip(`Frames stayed slow, so the picture is now ${quality.value}. Settings can put it back.`, 6000);
    }
  }
  if (r.scaleChanged) renderer.setRenderScale(SCALES[pacer.scaleIdx]);
  // The impact cam stays shut while the pacer holds the lowest resolution.
  setImpactPaced(pacer.scaleIdx >= SCALES.length - 1);
}

function toggleOverview() {
  endRide();
  cancelCharge();
  view = view === "sight" ? "overview" : "sight";
  if (view === "overview") {
    document.exitPointerLock?.();
    guide.mark("overview");
  }
  if (isMatch()) man(view === "sight" ? current : -1, view === "sight" ? -1 : current);
  else if (mode === "practice") rangeMan();
}

function showError(msg: string) {
  const el = $("error");
  el.hidden = false;
  el.textContent = msg;
}

/** Shake and a quick widening of the view after a burst, stronger when it is close. */
function applyShake(pose: CameraPose, now: number) {
  if (mode === "show" || front.page) return; // a plate stands still
  // Never before its burst: a burst that came late in a long frame is dated after the frame's own start, and the kick grows without end backwards.
  const age = Math.max(0, (now - shake.at) / 1000);
  if (age > (shake.long ? 3.2 : 1.1) || (pose.mode !== "sight" && pose.mode !== "free")) return;
  const fall = Math.exp(-age / (shake.long ? 0.8 : 0.22));
  const amp = 0.03 * shake.s * fall;
  const jx = amp * (Math.sin(now * 0.083) + 0.5 * Math.sin(now * 0.191));
  const jy = amp * (Math.sin(now * 0.109 + 1.7) + 0.5 * Math.sin(now * 0.157 + 0.4));
  const kick = 7 * shake.s * Math.exp(-age / 0.12) * Math.min(1, age / 0.03);
  if (pose.mode === "sight") {
    pose.yaw += jx;
    pose.pitch += jy;
    pose.fov += kick;
  } else {
    const dx = pose.tx - pose.x, dy = pose.ty - pose.y, dz = pose.tz - pose.z;
    const d = Math.hypot(dx, dy, dz) || 1;
    // Turn the look point sideways and up by the shake angle.
    const rx = -dz / d, rz = dx / d;
    pose.tx += rx * jx * d;
    pose.tz += rz * jx * d;
    pose.ty += jy * d;
    pose.fov += kick;
  }
}

// ---- replays (S4) --------------------------------------------------------------------
/** What the page tells the renderer with a frame that the frame does not carry, for a replay: barrels, the storm rings, and (`full`) which guns are out. */
function replayExtras(e: FrameExtras, full: boolean) {
  if (e.guns) for (let i = 0; i < ALL_EMP.length && e.guns.length >= (i + 1) * 2; i++) renderer.setWeaponPose(i, e.guns[i * 2], e.guns[i * 2 + 1], false);
  if (e.reload) renderer.setReloads(e.reload);
  if (full && e.out) for (let i = 0; i < ALL_EMP.length && i * 2 < e.out.length; i++) renderer.setGunOut(ALL_EMP[i].id, e.out[i * 2] > 0);
  if (e.out) gunTimber(e.out);
  if (e.storm) {
    renderer.setStorm(0, e.storm[0], e.storm[1] > 0);
    renderer.setStorm(1, e.storm[2], e.storm[3] > 0);
  }
}

/**
 * A frame of a replay is shown: what its events do to the renderer beyond applyFrame (a gun knocked out or back), and, when
 * heard, the sounds of the clip's events (an explosion lower and longer at a slow speed, as a burst already is). Nothing of
 * the match's own handling of a frame (moments, notes, tallies, feats, gold) happens here.
 */
function replaySounds(f: FrameData, speed: number, audible: boolean) {
  let impacts = 0, cracked = 0;
  for (let k = 0; k < f.eventCount; k++) {
    const o = k * EVENT_STRIDE;
    const kind = f.events[o];
    const a = f.events[o + 1], b = f.events[o + 2], c = f.events[o + 3], d = f.events[o + 4];
    if (kind === EventKind.GunOut) renderer.setGunOut(a, true, b === 1, b === OutCause.Hauled ? hauledTo(a) : null);
    else if (kind === EventKind.GunBack) renderer.setGunOut(a, false);
    if (!audible) continue;
    if (kind === EventKind.Muzzle) {
      const e = ALL_EMP[a];
      if (e) sound.fire(e.weapon, e.x, e.y, e.z, false);
    } else if (kind === EventKind.Explosion) sound.explosion(a, b, c, d, speed);
    else if (kind === EventKind.Impact) soundscape.impact(a, b, c, d, impacts++ < 3);
    else if (kind === EventKind.Landed) soundscape.landed(b, c, d, ALL_EMP[a >= 0 ? a : -a - 1]?.weapon ?? null);
    else if (kind === EventKind.Ladder) soundscape.ladder(f, a, b, c, d);
    else if (kind === EventKind.Cracked && cracked++ < 2) sound.woodHit(b, c, d, 0.8);
    else if (kind === EventKind.MagazineBlew || kind === EventKind.MillBlew) powderEvent(kind, a, b, c, d, false);
    else if (kind >= EventKind.Strain && kind <= EventKind.Released) structureEvent(kind, a, c, d, false);
    else if (kind === EventKind.Line || kind === EventKind.Bolt) soundscape.spring(f, k);
  }
}


// ---- the film and the photo (S5) ----------------------------------------------------------
const filmCanvas = $<HTMLCanvasElement>("film-view");
const filmG = filmCanvas.getContext("2d");
/** The recording's composite canvas (the game's canvas plus the overlay), and its recorder, while a film is being saved. */
let composite: { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } | null = null;
let filmRec: FilmRecorder | null = null;
/** The slot of the last film frame recorded, which the loop waits for before the next frame. */
let filmWait: Promise<void> | null = null;
let filmBefore: RenderKeyframe | null = null;
let filmQuiet = false;
let filmStarted = 0;
let lastFilmBlob: Blob | null = null;
interface FilmResult {
  ok: boolean;
  size: number;
  type: string;
  seconds: number;
  frames: number;
  wallMs: number;
  name: string;
  pauses?: number;
  late?: number;
  why?: string;
}
let filmResolve: ((r: FilmResult) => void) | null = null;

function setFilmStatus(text: string) {
  const el = $("film-status");
  el.textContent = text;
  el.hidden = !text;
}

/** One picture for the page and the recording: the overlay on the page's canvas, and the game canvas plus the overlay on the composite. */
function paintFilm(st: OverlayState, world: boolean) {
  if (filmG) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(filmCanvas.clientWidth * dpr)), h = Math.max(1, Math.round(filmCanvas.clientHeight * dpr));
    if (filmCanvas.width !== w || filmCanvas.height !== h) {
      filmCanvas.width = w;
      filmCanvas.height = h;
    }
    filmG.clearRect(0, 0, w, h);
    if (!world) {
      filmG.fillStyle = PAPER;
      filmG.fillRect(0, 0, w, h);
    }
    drawOverlay(filmG, w, h, st);
  }
  const c = composite;
  if (c && filmRec) {
    const { canvas: cv, g } = c;
    if (world) g.drawImage(renderer.surface, 0, 0, cv.width, cv.height);
    else {
      g.fillStyle = PAPER;
      g.fillRect(0, 0, cv.width, cv.height);
    }
    drawOverlay(g, cv.width, cv.height, st);
    filmWait = filmRec.frame();
  }
}

const film = new Film({
  playClip: (clip, budget, onEnd) => playReplay(clip, { hold: false, budget, onEnd }),
  cancelClip: () => player.cancel(),
  updateClip: (dt) => replayLoop(dt, false),
  show: (on) => {
    document.body.classList.toggle("replaying", on);
    document.body.classList.toggle("filming", on);
    $("replay").hidden = !on;
    filmCanvas.hidden = !on;
  },
  paint: paintFilm,
  done: (completed) => filmEnded(completed),
});

function filmEnded(completed: boolean) {
  const rec = filmRec, saving = film.saving, resolve = filmResolve;
  filmRec = null;
  composite = null;
  filmWait = null;
  filmResolve = null;
  filmFreezeAt = null;
  if (filmBefore) replayDiff = keyframeDiff(filmBefore, renderer.capture());
  filmBefore = null;
  replayHold = false;
  send({ t: "pause", paused: paused || userPause });
  const quiet = filmQuiet;
  filmQuiet = false;
  const base = { seconds: film.elapsed, frames: film.frames, wallMs: performance.now() - filmStarted, size: 0, type: "", name: "", pauses: rec?.pauses, late: rec?.lateMs };
  if (!quiet && $("menu").hidden && matchInfo?.result) {
    $("end").hidden = false;
    setFilmStatus(completed ? "The film is over." : "Film stopped.");
    // Back to where it was asked for: the last page, or its numbers.
    if (filmPage) endPage();
    else renderer.setInk(1, 0.6, { wash: 0, rule: 1, map: 0 });
  }
  if (!rec) {
    resolve?.({ ok: false, ...base, why: saving ? "no recorder" : "not saving" });
    return;
  }
  if (!completed) {
    rec.abort();
    setFilmStatus("The film was stopped: nothing saved.");
    resolve?.({ ok: false, ...base, why: "stopped" });
    return;
  }
  setFilmStatus("Saving the film...");
  void rec
    .finish()
    .then((blob) => {
      lastFilmBlob = blob;
      const name = filmFileName(rec.type.ext);
      void downloadBlob(blob, name).then((ok) => setFilmStatus(ok ? `Film saved: ${name} (${(blob.size / 1048576).toFixed(1)} MB, ${base.seconds.toFixed(0)} s).` : "Film not saved."));
      resolve?.({ ok: true, ...base, size: blob.size, type: blob.type, name });
    })
    .catch((err) => {
      setFilmStatus("The film could not be saved.");
      resolve?.({ ok: false, ...base, why: String(err) });
    });
}

/** The film is dropped without the end screen coming back (a new match starts). */
function filmAbandon() {
  if (!film.active) return;
  filmQuiet = true;
  film.cancel();
}

/** Whose castle stands over there. */
function foeName(): string {
  return mode === "online" ? friendName : siege ? siege.lord.name : nations[FOE]?.title ?? (mode === "versus" ? `The ${AI_LEVELS[matchLevel].name}` : "The other castle");
}

/** Watch (or save) the film of the reel. `scale` shrinks its times (tests). */
function startFilm(saving: boolean, scale = 1): boolean {
  if (film.active || player.playing || photo || mode === null) return false;
  recorder.flush();
  const reel = recorder.reel;
  if (!reel.length) return false;
  const r = matchInfo?.result ?? null;
  const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;
  const card = titleCard({
    place: siege ? siege.name : duel ? "A duel" : mode === "online" ? "Against a friend" : mode === "versus" ? "A skirmish" : "The range",
    siege: !!siege,
    me: { name: siege ? "Our guns" : "You", team: ME, cloth: hex(CLOTH[ME]) },
    foe: { name: foeName(), team: FOE, cloth: hex(CLOTH[FOE]) },
    winner: r ? r.winner : null,
    short: r ? endLine(r).short : "The match goes on",
    clock: clockText(r ? r.tick : (matchInfo?.tick ?? 0)),
    date: new Date(),
  });
  if (saving) {
    try {
      const cw = renderer.surface;
      const w = Math.min(cw.width || 1280, 1280) & ~1;
      const h = Math.round((w * (cw.height || 720)) / (cw.width || 1280)) & ~1;
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const g = cv.getContext("2d");
      if (!g) throw new Error("no 2D canvas");
      composite = { canvas: cv, g };
      filmRec = new FilmRecorder(cv, sound.recordFeed());
      filmRec.audioTrimMs = audioTrim;
    } catch (err) {
      composite = null;
      filmRec = null;
      setFilmStatus(`This browser cannot save a film (${err instanceof Error ? err.message : String(err)}).`);
      return false;
    }
  }
  endRide();
  cancelCharge();
  follow = null;
  replayHold = true;
  send({ t: "pause", paused: true });
  filmBefore = replayCheck ? renderer.capture() : null;
  filmStarted = performance.now();
  $("end").hidden = true;
  document.exitPointerLock?.();
  renderer.setInk(0, 0, { wash: 0 });
  if (!film.start(reel, card, { scale, saving })) {
    replayHold = false;
    send({ t: "pause", paused: paused || userPause });
    filmRec?.abort();
    filmRec = null;
    composite = null;
    $("end").hidden = false;
    return false;
  }
  return true;
}

/** One page frame of the film (the title card, or a clip through the replay player); the loop waits for the recorder's slot when saving. */
function filmLoop(dt: number, p: { skip: boolean; mute: boolean }) {
  if (p.skip) {
    film.cancel();
    requestAnimationFrame(frame);
    return;
  }
  input.mouseX = input.mouseY = 0;
  input.wheel = input.wheelAlt = 0;
  if (p.mute) {
    sound.setMuted(!sound.muted);
    updateHud(true);
  }
  film.update(film.saving ? FILM.frame : dt);
  if (film.phase === "title") {
    sound.update(renderer.listener(), dt, { wind: Math.hypot(wind.x, wind.z), awake: stats.awake, slow: 1 });
    soundscape.update(dt, renderer.listener());
  }
  if (filmFreezeAt !== null && film.elapsed >= filmFreezeAt) {
    frozen = true;
    filmFreezeAt = null;
  }
  const w = filmWait;
  filmWait = null;
  if (w) void w.then(() => requestAnimationFrame(frame));
  else requestAnimationFrame(frame);
}

/**
 * Photo mode: a free camera over a paused replay, a waiting match or the field after one. The page it was asked for from
 * comes back after it, and so does the way the picture was drawn.
 */
let photo: { cam: PhotoCam; kind: "replay" | "match"; tick: number; page: "pause" | "end" | null; ink: GameRenderer["inkSet"] } | null = null;
let photoSaved = 0;

function photoKind(): "replay" | "match" | null {
  if (film.active) return null;
  if (player.playing) return "replay";
  if (mode === null || mode === "online") return null;
  if (!$("menu").hidden || !$("end").hidden || !$("gone").hidden || endFlow !== null) return null;
  return userPause || replayHold ? "match" : null;
}

/** "Take a picture", from the pause page or a battle's last page: the page steps aside, and the world waits. */
function takePicture(): boolean {
  const page = front.page;
  if (photo || (page !== "pause" && page !== "end") || (mode === "online" && page === "pause")) return false;
  front.hide();
  $("menu").hidden = true;
  if (page === "end" && mode !== "online") send({ t: "pause", paused: true });
  return enterPhoto(page);
}

function enterPhoto(page: "pause" | "end" | null = null): boolean {
  const kind = page ? "match" : photoKind();
  if (!kind || photo) return false;
  endRide();
  cancelCharge();
  photo = { cam: PhotoCam.from(renderer.listener(), renderer.fov()), kind, tick: kind === "replay" ? player.at : -1, page, ink: renderer.inkSet };
  // The mouse is free for the panel, and a drag on the field looks round.
  input.dragLook = true;
  document.exitPointerLock?.();
  renderer.setInk(photo.ink.amount, 0, { margin: [0, 0] });
  showPhotoLook(lookOf(photo.ink));
  if (kind === "match") {
    closeImpactCam();
    renderer.setInset(null, { x: 0, y: 0, w: 0, h: 0 }, false);
    $("impact").hidden = true;
    renderer.setAimArc(null);
    renderer.setGhostTrail(null);
    renderer.setLandingMarker(null);
    renderer.setMortarAim(null, null, 0, true);
  }
  document.body.classList.add("photoing");
  $("photo").classList.remove("moved");
  $("photo").hidden = false;
  // There is no clip to step in a waiting match.
  for (const id of ["photo-back", "photo-fwd", "photo-step-hint"]) $(id).hidden = kind !== "replay";
  return true;
}

/** Leave photo mode: the replay goes back to the tick it was at, the live camera comes back on the next frame. */
function leavePhoto(restore = true) {
  const ph = photo;
  if (!ph) return;
  photo = null;
  photoWaits.splice(0).forEach((f) => f(null));
  input.dragLook = false;
  document.body.classList.remove("photoing");
  $("photo").hidden = true;
  if (!restore) return;
  renderer.setInk(ph.ink.amount, ph.page ? 0.4 : 0, { wash: ph.ink.wash, rule: ph.ink.rule, map: ph.ink.map, margin: ph.ink.margin });
  if (ph.kind === "replay" && player.playing) player.scrub(ph.tick);
  if (ph.page === "pause") {
    $("menu").hidden = false;
    pausePage();
  } else if (ph.page === "end") {
    if (mode !== "online") send({ t: "pause", paused: paused || userPause });
    endPage();
  }
}

/** Painted, engraved, or coloured by hand. */
function setPhotoLook(look: PhotoLook) {
  if (!photo) return;
  const k = PHOTO_LOOKS[look];
  renderer.setInk(k.amount, 0.7, { wash: k.wash, rule: k.rule, map: 0, from: [0.5, 0.5] });
  showPhotoLook(look);
}
function showPhotoLook(look: PhotoLook) {
  document.querySelectorAll<HTMLElement>("#photo [data-look]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.look === look)));
}

/** What is printed under a picture: where it was, and the day. */
function plateWords(): { name: string; line: string } {
  const s = siege ?? dressed, day = dayText(new Date());
  const foe = s ? (dailyDay(s.id) === null ? s.lord.name.replace(/^The /, "the ") : "") : mode === "versus" ? `the ${AI_LEVELS[matchLevel].name}` : "";
  const name = s ? s.name : mode === "practice" ? "The range" : duel ? "A duel" : mode === "online" ? "Against a friend" : "A skirmish";
  return { name, line: foe ? `Against ${foe}, ${day}` : day };
}

function photoStep(n: number) {
  const ph = photo, take = player.current;
  if (!ph || ph.kind !== "replay" || !take || !player.playing) return;
  player.scrub(stepTick(player.at, n, take.start, take.end));
}

/** Pictures asked for: the next frame is drawn for them. */
type Picture = { size: number; type: string; name: string };
let photoWaits: Array<(r: Picture | null) => void> = [];
/** Save the picture: the view as it stands, drawn finer than the screen and printed as a plate (a PNG: no bars, no HUD). */
function savePhoto(): Promise<Picture | null> {
  if (!photo) return Promise.resolve(null);
  return new Promise((resolve) => photoWaits.push(resolve));
}
function printPhoto() {
  const waits = photoWaits;
  photoWaits = [];
  const done = (r: Picture | null) => waits.forEach((f) => f(r));
  const sheet = document.createElement("canvas"), g = sheet.getContext("2d");
  if (!g) return done(null);
  // (As it was asked for, if its ink is still running.)
  const k = renderer.inkSet;
  renderer.setInk(k.amount, 0, { wash: k.wash, rule: k.rule, map: k.map });
  renderer.still(2400, (from) => {
    const size = plateSize(from.width, from.height);
    sheet.width = size.w;
    sheet.height = size.h;
    drawPlate(g, from, from.width, from.height, plateWords());
  });
  sound.ui("stamp");
  sheet.toBlob((blob) => {
    if (!blob) return done(null);
    const name = photoFileName();
    photoSaved++;
    void downloadBlob(blob, name).then((ok) => slip(ok ? `Picture saved (${name})` : "Picture not saved", 4000));
    done({ size: blob.size, type: blob.type, name });
  }, "image/png");
}

function photoLoop(dt: number, p: { photo: boolean; skip: boolean; photoShot: boolean; stepBack: boolean; stepFwd: boolean; mute: boolean }) {
  const ph = photo!;
  if (p.photo || p.skip) {
    leavePhoto();
    return;
  }
  if (p.mute) {
    sound.setMuted(!sound.muted);
    updateHud(true);
  }
  if (input.locked && !input.touch) ph.cam.look(input.mouseX, input.mouseY);
  else ph.cam.drag(input.mouseX, input.mouseY, window.innerHeight);
  input.mouseX = input.mouseY = 0;
  if (input.panX || input.panY || input.pinch !== 1) $("photo").classList.add("moved");
  ph.cam.walk(input.panX, input.panY, input.pinch);
  input.panX = input.panY = 0;
  input.pinch = 1;
  ph.cam.zoom(input.wheel);
  input.wheel = input.wheelAlt = 0;
  ph.cam.move(dt, { x: input.axis("KeyA", "KeyD"), z: input.axis("KeyS", "KeyW"), y: input.axis("KeyQ", "KeyE"), fast: input.down("ShiftLeft") || input.down("ShiftRight") });
  if (p.stepBack) photoStep(-1);
  if (p.stepFwd) photoStep(1);
  ph.cam.keepIn((x, z) => renderer.groundAt(x, z));
  if (p.photoShot) void savePhoto();
  renderer.setCamera(ph.cam.pose());
  // The world stands still; the ink may still be running.
  if (!paused && photoWaits.length) printPhoto();
  else if (!paused) renderer.render(0, dt);
  sound.update(renderer.listener(), dt, { wind: Math.hypot(wind.x, wind.z), awake: stats.awake, slow: 1 });
  soundscape.update(dt, renderer.listener());
}
// (A button gives its focus back: Space and Enter are the picture's own.)
for (const [id, act] of [["photo-back", () => photoStep(-1)], ["photo-fwd", () => photoStep(1)], ["photo-save", () => void savePhoto()], ["photo-leave", () => leavePhoto()]] as const)
  $(id).addEventListener("click", () => {
    $(id).blur();
    act();
  });
document.querySelectorAll<HTMLElement>("#photo [data-look]").forEach((b) =>
  b.addEventListener("click", () => {
    b.blur();
    setPhotoLook(b.dataset.look as PhotoLook);
  }),
);
/** The film was asked for on the last page (else on the page of numbers). */
let filmPage = false;
/** Watch the film from the last page: it steps aside, and comes back after. */
function filmFromPage(scale = 1): boolean {
  front.hide();
  $("menu").hidden = true;
  filmPage = true;
  const on = startFilm(false, scale);
  if (!on) endPage();
  return on;
}
for (const [id, saving] of [["end-film", false], ["end-film-save", true]] as const)
  $(id).addEventListener("click", () => {
    filmPage = false;
    startFilm(saving);
  });
$("end-back").addEventListener("click", () => endPage());

const player = new ReplayPlayer(
  {
    get layout() {
      return layout;
    },
    capture: () => renderer.capture(),
    apply: (k) => renderer.apply(k),
    clock: () => renderer.clock,
    setClock: (t) => renderer.setClock(t),
    applyFrame: (f) => renderer.applyFrame(f),
    setProjectiles: (p, n, c, nc) => renderer.setProjectiles(p, n, c, nc),
    setStones: (s, n) => renderer.setStones(s, n),
    setMoving: (tl) => {
      renderer.setWagons(tl.wagons.data, tl.wagons.count, tl.wagonBits.data, tl.wagonBits.count, tl.oxen.data, tl.oxen.count);
      renderer.setGiants(tl.giants.data, tl.giants.count);
      renderer.setLines(tl.lines.data, tl.lines.count);
      soundscape.lines(tl.lines.data, tl.lines.count, ALL_EMP);
      if (tl.engineCount) renderer.setEngines(tl.engines, tl.engineCount);
    },
    setCamera: (pose) => renderer.setCamera(pose),
    render: (dt) => {
      if (!skipRender) renderer.render(dt);
      film.afterRender();
    },
    // 1 means the page's own pace (slow motion at an impact may be on when a replay is asked for).
    setTimeScale: (s) => renderer.setTimeScale(s === 1 ? timeScale : s),
    sightBlocked: (ax, ay, az, bx, by, bz) => renderer.sightBlocked(ax, ay, az, bx, by, bz),
    groundAt: (x, z) => renderer.groundAt(x, z),
    closeInset: () => {
      closeImpactCam();
      renderer.setInset(null, { x: 0, y: 0, w: 0, h: 0 }, false);
      $("impact").hidden = true;
    },
    // The live loop lays them again each frame once the replay is over.
    hideAids: () => {
      renderer.setAimArc(null);
      renderer.setGhostTrail(null);
      renderer.setLandingMarker(null);
      renderer.setMortarAim(null, null, 0, true);
    },
    extras: replayExtras,
    frame: replaySounds,
  },
  filmView(film, domView(document)),
);
$("replay-skip").addEventListener("click", () => (film.active ? film.cancel() : player.skip()));

/** Play a clip over the field. `hold`: the worker waits for it (a match still going); the match goes on after. */
function playReplay(clip: Clip, opts: { hold: boolean; budget?: number; onEnd?: () => void }) {
  if (player.playing) return;
  endRide();
  cancelCharge();
  follow = null;
  if (opts.hold) {
    replayHold = true;
    send({ t: "pause", paused: true });
  }
  const before = replayCheck ? renderer.capture() : null;
  player.play(clip, {
    budget: opts.budget,
    onEnd: () => {
      if (before) replayDiff = keyframeDiff(before, renderer.capture());
      if (opts.hold) {
        replayHold = false;
        send({ t: "pause", paused: paused || userPause });
      }
      replayFreezeAt = [];
      opts.onEnd?.();
    },
  });
}

/** X: replay the last clip in the Practice range, Versus AI and the guided match, never against a friend. */
function replayKey(blocked: boolean) {
  if (mode !== "practice" && mode !== "versus" && mode !== "siege") return;
  if (blocked || player.playing || ride) return;
  const clip = recorder.lastClip();
  if (!clip) {
    slip("Nothing to replay yet", 2500);
    return;
  }
  playReplay(clip, { hold: true });
}

/** A match ended by a blow: when its last blow's clip has closed (6 s after the result), play it, then open the end screen; no clip after 8 s, no replay. */
function endFlowUpdate(now: number) {
  const f = endFlow;
  if (!f || player.playing || !$("menu").hidden) return;
  if (!f.clip && now - f.at >= 8000) recorder.flush();
  if (f.clip) {
    endFlow = null;
    playReplay(f.clip, { hold: false, budget: 12, onEnd: showEnd });
  } else if (now - f.at >= 8000) {
    endFlow = null;
    showEnd();
  }
}

/** One page frame of a replay: the player draws; sound goes on; nothing else of the match runs. */
function replayLoop(dt: number, mute: boolean) {
  input.mouseX = input.mouseY = 0;
  input.wheel = input.wheelAlt = 0;
  if (mute) {
    sound.setMuted(!sound.muted);
    updateHud(true);
  }
  if (!paused) player.update(dt);
  if (replayFreezeAt.length && player.at >= replayFreezeAt[0]) {
    frozen = true;
    replayFreezeAt.shift();
  }
  sound.update(renderer.listener(), dt, { wind: Math.hypot(wind.x, wind.z), awake: stats.awake, slow: player.speed });
  soundscape.update(dt, renderer.listener());
}

// ---- main loop ----------------------------------------------------------------------
let last = performance.now();
/** Is the build wheel open, as the page's layout last knew (notes move under it). */
let wheelShown = false;
function frame(wall: number) {
  if (slowMs) {
    const t0 = performance.now();
    while (performance.now() - t0 < slowMs) {
      // test only: a machine too slow to draw in time
    }
  }
  let dt = Math.min(0.1, (wall - last) / 1000);
  last = wall;
  if (FIXED) {
    dt = frozen ? 0 : 1 / 30;
    if (!frozen) {
      vclock += 1000 / 30;
      if (!replayHold) send({ t: "advance", seconds: dt });
      frames++;
    }
  } else frames++;
  const now = clock();
  const p = input.read();
  // Behind the menu, the end screen or the friend-gone dialog the field takes no keys (only M, H and Esc, which closes what is open).
  // (A picture being taken has them all: the page it was asked for from has stepped aside.)
  const blocked = !photo && (!$("menu").hidden || !$("end").hidden || !$("gone").hidden || endFlow !== null);
  if (blocked) {
    // (And P and O on the pause page, O on the last one: with nothing else open over them.)
    const bare = help.hidden && $("book").hidden, page = bare ? front.page : null;
    const keep = { mute: p.mute, help: p.help, esc: p.esc, pause: p.pause && page === "pause", photo: p.photo && (page === "pause" || page === "end") };
    for (const k of Object.keys(p) as Array<keyof typeof p>) (p as unknown as Record<string, unknown>)[k] = typeof p[k] === "number" ? -1 : false;
    Object.assign(p, keep);
    keyVel.yaw = keyVel.pitch = 0;
  }
  // (Nobody winds from behind a picture of something else.)
  if (photo || film.active || player.playing) letRopeGo(), strain.update(null);
  // S4: the end of a match shows its last blow before the end screen; X replays the last moment.
  endFlowUpdate(now);
  if (p.replay) replayKey(blocked);
  // S5: photo mode (O) over a replay or a waiting match; the film.
  if (p.photo && !photo && (front.page ? takePicture() : enterPhoto())) p.photo = false;
  if (photo) {
    photoLoop(dt, p);
    requestAnimationFrame(frame);
    return;
  }
  if (film.active) {
    filmLoop(dt, p);
    return;
  }
  if (player.playing) {
    if (p.skip) {
      player.skip();
      // The key was the replay's: it does not pause the battle as well.
      p.esc = p.back = false;
    } else {
      replayLoop(dt, p.mute);
      requestAnimationFrame(frame);
      return;
    }
  }
  // M3: while the build wheel is open, numbers, Backspace and Esc are its own; B opens and closes it.
  // 3.2: F then a mark's number orders fire for effect (F twice: the newest mark); T marks where your shot landed. The number is the salvo's, not a gun's.
  const reg = regInfo();
  // F is the volley: a mark where your last shot fell and every gun on it, in one press (orderVolley).
  if (p.salvo && !estate.wheelOpen && !blocked) orderVolley();
  const sk = salvoKeys.step(now, false, estate.wheelOpen || blocked ? -1 : p.weapon, p.other);
  if (sk.eat) p.weapon = -1;
  if (sk.order >= 0) orderSalvo(sk.order);
  if (p.mark && !estate.wheelOpen && !blocked && mode !== null) {
    if (!markHint.hidden) keyHints.use("mark");
    markHere();
  }
  void reg;
  countKeyUses(p, blocked, sk.order >= 0);
  if (!showsNow().build && !estate.wheelOpen) p.build = false;
  if (p.build && purseOn() && !estate.wheelOpen) {
    // B goes round what the gold goes to.
    p.build = false;
    if (!blocked) choosePurse(purse.after(sendsMen()));
  }
  const wheelKeys = estate.keys(p, isMatch());
  steward.tick(now);
  if (!wheelKeys && p.weapon >= 0) {
    const at = placeOf(p.weapon + 1, placesNow());
    if (at >= 0) select(at);
  }
  if (p.next) step(1);
  if (p.prev) step(-1);
  if (p.overview) toggleOverview();
  if (p.help) helpPanel.toggle();
  if (p.household && !estate.wheelOpen) toggleHousehold();
  // Esc on the menu of a running match goes back to the game, as its first button does (the Controls drawer, the book and the lobby take the key first).
  if (p.esc && performance.now() - unlockedAt > 350 && help.hidden && !$("menu").hidden && !$("menu-back").hidden && $("book").hidden && $("online").hidden && $("end").hidden && $("gone").hidden) $("menu-back").click();
  if (p.esc && !$("end").hidden && !front.page && !endFlow && help.hidden) endPage();
  if (p.esc && !help.hidden && hhPanel.hidden && !estate.wheelOpen) helpPanel.close();
  if (p.esc && !hhPanel.hidden && !estate.wheelOpen) closeHousehold();
  if (p.pause && front.page === "pause") $("menu-back").click();
  else if (p.pause && $("menu").hidden && $("end").hidden) $("menu-btn").click();
  else if (p.esc && !blocked && mode !== null && help.hidden && hhPanel.hidden && !estate.wheelOpen && !wheelKeys && !input.locked && performance.now() - unlockedAt > 350) $("menu-btn").click();
  if (p.shotCam) toggleShotCam();
  if (p.impact) toggleImpactCam();
  if (p.mute) {
    sound.setMuted(!sound.muted);
    updateHud(true);
  }
  if (p.nav) toggleNav();
  if (p.order >= 0) giveOrder(p.order);
  if (p.orderNext && matchInfo) giveOrder((matchInfo.order + 1) % 3);
  if (p.route && matchInfo) setRoute(ROUTE_NAMES[(ROUTE_NAMES.indexOf(ownSide(matchInfo.route)) + 1) % ROUTE_NAMES.length]);
  if (p.repair >= 0) toggleRepair(REPAIR_KINDS[p.repair]);
  if (p.round && !estate.wheelOpen && !blocked) switchRound();
  if (p.spin) turnSpin();
  const w = weaponOf(EMP[current]);
  const fuseStep = (dir: number) => {
    if (EMP[current].weapon !== "mortar") return;
    // Leaving impact starts the fuse at the predicted flight time, so one press gives a burst just as it lands.
    if (fuseTicks === 0 && dir > 0) fuseTicks = flightSeconds ? Math.max(w.fuseMin, Math.min(w.fuseMax, Math.round((flightSeconds * 60) / 15) * 15)) : w.fuseMin;
    else if (fuseTicks <= w.fuseMin && dir < 0) fuseTicks = 0;
    else if (fuseTicks !== 0) fuseTicks = Math.max(w.fuseMin, Math.min(w.fuseMax, fuseTicks + dir * 15));
  };
  if (p.fuseUp) fuseStep(1);
  if (p.fuseDown) fuseStep(-1);
  if (input.wheelAlt) {
    fuseStep(-input.wheelAlt);
    input.wheelAlt = 0;
  }
  const pad = input.gamepad();
  const zoomIn = input.zoomHeld || input.down("KeyZ") || (pad ? (pad.buttons[6]?.value ?? 0) > 0.5 : false);
  if (input.wheel) {
    if (!ride) fov[current] = Math.max(w.fov[0], Math.min(w.fov[1], fov[current] * (input.wheel > 0 ? 1.12 : 1 / 1.12)));
    input.wheel = 0;
  }
  if (input.pinch !== 1) {
    if (!ride && view === "sight") fov[current] = Math.max(w.fov[0], Math.min(w.fov[1], fov[current] / input.pinch));
    input.pinch = 1;
  }
  if (ride || follow) {
    // Any key of the gun's takes you back to it (it never fires), and so does the mouse once the shot is down.
    if (wantsGun(p, watchMoved, ride ? ride.boomAt > 0 : follow!.until > 0)) endRide();
    cancelCharge();
  } else if (view !== "sight" || estate.wheelOpen || blocked) {
    cancelCharge();
  } else if (p.fire && swingOf(current).on) {
    // Phase 5: the arm is coming over: this press is for the sling.
    letGoNow(now);
  } else if ((EMP[current].weapon === "mortar" || throws(EMP[current].weapon)) && !EMP[current].empty) {
    // The mortar: the press starts the charge, letting go fires it (a knocked-out one says when it is back). An engine's box fills the same way.
    if (p.fire && !charging) {
      if (canFire()) {
        if (!powderRefused()) charging = { start: now, slot: current, ticks: 0 };
        // 5.4: a giant stops for it, and picks up a stone.
        if (isGiant(EMP[current].weapon)) send({ t: "input", input: { kind: "loose", emplacement: gid(current), at: aims[current].yaw } });
      }
      else if (isOut(current)) fire();
    }
    if (charging) {
      needle = needleAt(now);
      const k = Math.floor(((now - charging.start) / 1000) * 9);
      if (k > charging.ticks) {
        charging.ticks = k;
        if (isGiant(EMP[current].weapon) && k % 18 === 0) send({ t: "input", input: { kind: "loose", emplacement: gid(current), at: aims[current].yaw } });
        if (isEngine(EMP[current].weapon)) sound.load(EMP[current].weapon as EngineKind, needle);
        else sound.chargeTick(needle);
      }
      if ((!input.fireHeld() && !testHold) || !canFire()) releaseCharge(now);
    }
  } else if (p.fire && !atHarpoon()) fire();
  ropeStep(p.fire, blocked, now);

  applyMouse();
  aimAcc += dt;
  while (aimAcc >= 1 / 60) {
    aimTick();
    aimAcc -= 1 / 60;
  }
  for (let i = 0; i < knocks.length; i++) stepKnock(i, now);
  sendAim(now);
  soundscape.gun(EMP[current].weapon, aims[current].yaw, aims[current].pitch, WEAPONS[EMP[current].weapon].yawRate, dt, view === "sight" && !ride && mode !== null);
  if (slowUntil && now > slowUntil) {
    slowUntil = 0;
    if (!ride) setSlow(1);
  }
  // Sim frames due on the render clock, then shells and stones between frames.
  for (const f of timeline.advance(dt, timeScale)) onFrame(f);
  timeline.interpolate();
  renderer.setProjectiles(timeline.proj, timeline.projCount, timeline.chains, timeline.chainCount);
  if (timeline.stoneCount) renderer.setStones(timeline.stones, timeline.stoneCount);
  renderer.setWagons(timeline.wagons.data, timeline.wagons.count, timeline.wagonBits.data, timeline.wagonBits.count, timeline.oxen.data, timeline.oxen.count);
  renderer.setGiants(timeline.giants.data, timeline.giants.count);
  renderer.setLines(timeline.lines.data, timeline.lines.count);
  soundscape.lines(timeline.lines.data, timeline.lines.count, ALL_EMP);
  seatGiant();
  if (timeline.engineCount) renderer.setEngines(timeline.engines, timeline.engineCount, gid(current), charging && isEngine(EMP[current].weapon) ? needle : -1);
  if (follow) {
    const i = timeline.find(follow.id);
    if (i >= 0) {
      const o = i * PROJECTILE_STRIDE, p = timeline.proj;
      follow.lastX = p[o + 2];
      follow.lastY = p[o + 3];
      follow.lastZ = p[o + 4];
      follow.vx = p[o + 6];
      follow.vy = p[o + 7];
      follow.vz = p[o + 8];
    }
  }
  ropeLook(now, dt);
  const shownFov = (zoomIn ? w.fov[0] : fov[current]) * ropeEye.zoom;
  const pose = cameraPose(now, dt);
  if (!testCamera && mode !== "show" && !front.page && (pose.mode === "sight" || (pose.mode === "free" && !ride))) pose.fov = shownFov;
  if (pose.mode === "sight" && !testCamera && atHarpoon()) leanOver(pose);
  applyShake(pose, now);
  renderer.setCamera(pose);
  // L1.6: the sight, and the mortar's spotter, are a telescope when zoomed well in (not in a test camera; replays and photo mode never reach here).
  renderer.setGlass(!testCamera && (pose.mode === "sight" || (pose.mode === "free" && !ride && (EMP[current].weapon === "mortar" || isGiant(EMP[current].weapon) || (isEngine(EMP[current].weapon) && lookUp < 0.2)))) ? glassFromFov(shownFov, w.fov[0], w.fov[1]) : 0);
  {
    // Nobody's shot is yours on a page: no inset over the plate.
    if (mode === "show" || front.page) closeImpactCam();
    const ic = updateImpactCam(now, dt);
    renderer.setInset(ic.pose, placeImpactFrame(ic, canvas), ic.swapped);
  }
  ropeMarks();
  updateAimHelp();
  updateSight(shownFov);
  updateHud();
  updateCharge(now);
  placeMarkHint();
  stageFrame(now, dt, blocked);
  if (salvoKeys.armed !== salvoLineArmed) syncRegister();
  coach.render(now, { marksOn: !ride && !follow && blocked === false, weapon: current, charging: !!charging });
  setMapBig(mapHover || input.down("KeyG"));
  if (mode !== null && (mapFrame++ % 3 === 0 || FIXED)) drawMap();
  placeWanted();
  {
    const cam = renderer.listener();
    groupMarks.place(mode !== null && view === "overview", (x, y, z) => renderer.project(x, y, z), cam, innerWidth, innerHeight, dt);
    if (tableShown) mapNames.place((x, y, z) => renderer.project(x, y, z));
  }
  eyeHud.update(now, { held: mode !== null && !blocked && !estate.wheelOpen && !film.active && !player.playing && input.down(EYE_KEY), overview: view === "overview", me: ME, mouse: pointerAt, centre: { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, spotter: spotterWorks() || !!siege?.shows.eye });
  opening.frame(now, blocked);
  // 3.5: the bells swing while they ring (the soundscape rings them; organWatch keeps the time).
  renderer.setBellRinging(0, organWatch.bellRinging(0));
  renderer.setBellRinging(1, organWatch.bellRinging(1));
  if (!paused) renderer.render(dt);
  estate.update(now);
  if (estate.wheelOpen !== wheelShown) {
    wheelShown = estate.wheelOpen;
    document.body.classList.toggle("wheel-open", wheelShown);
  }
  sound.update(renderer.listener(), dt, { wind: Math.hypot(wind.x, wind.z), awake: stats.awake, slow: timeScale });
  soundscape.update(dt, renderer.listener());
  calibrate(dt);
  pace(dt, now);
  requestAnimationFrame(frame);
}

// Leaving the page mid-charge (another tab or window) drops the charge: the keys let go on blur, and that is no release to fire on.
window.addEventListener("blur", () => (cancelCharge(), letRopeGo()));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) cancelCharge(), letRopeGo();
  paused = document.hidden;
  send({ t: "pause", paused: paused || userPause || replayHold });
  sound.setPaused(paused || userPause);
  // Online, the friend's match waits for this page while it is hidden: say so.
  if (mode === "online") online.setPaused(paused);
});
// Browsers start sound only after a click or a key press on the page.
const unlock = () => sound.unlock();
window.addEventListener("pointerdown", unlock, { capture: true });
window.addEventListener("keydown", unlock, { capture: true });

// The quality pass: music (the title theme on the menu, a low bed under a match, a piece for a win or a loss; none in a replay or a film).
const music = new Music(() => sound.musicBus());
const musicVolume = $<HTMLInputElement>("music-volume");
musicVolume.value = String(Math.round(music.volume * 100));
musicVolume.addEventListener("input", () => music.setVolume(Number(musicVolume.value) / 100));
helpPanel.syncReadouts();
setInterval(() => {
  const r = mode === "practice" ? null : (matchInfo?.result ?? null);
  music.update(musicFor({ mode: mode === "show" || front.page === "brief" ? null : mode, result: r ? (r.winner === ME ? "won" : r.winner === FOE ? "lost" : "draw") : null, film: film.active, loading: !ready }));
}, 250);

// ---- the march (src/march): the pages, the sieges, the field HUD and the sergeant --------------------
const marchStore = browserStore();
/** 5.4: the shields chosen for a skirmish, and your own against a friend: what they were last time, and the cards to change them. */
const chosen = loadShields(marchStore);
const YOURS = TEAM_DEFAULTS[1], THEIRS = TEAM_DEFAULTS[0];
const turnShield = (c: Partial<Chosen>) => {
  Object.assign(chosen, c);
  saveShields(marchStore, chosen);
  sound.ui("page");
};
const shields = new Shields([{ word: "Yours", cloth: YOURS, nation: chosen.mine }, { word: "Theirs", cloth: THEIRS, nation: chosen.theirs }], ([mine, theirs]) => turnShield({ mine, theirs }));
const friendShield = new Shields([{ word: "Yours, in a full match", cloth: YOURS, nation: chosen.friend ?? "ashwright" }], ([friend]) => {
  turnShield({ friend });
  online.offer();
});
document.querySelector("#online .actions")!.before(friendShield.root);
let march = loadMarch(marchStore);
/** The siege being fought (or looked at before it), null in any other match. */
let siege: MarchSiege | null = null;
/** Phase 5: this match is a gunners' duel (rules duelOptions), against the AI, a friend, or in a replay. */
let duel = false;
/** Worlds shown behind the title so far (each has its own seed). */
let shows = 0;
/** The light a skirmish is fought in: a mood, or "day" (it turns as the match runs). */
let light = "day";
const ALL_SHOWS: SiegeShows = { rack: true, army: true, build: true, powder: true, volley: true, eye: true, works: true, rounds: true };
const RANGE_SHOWS: SiegeShows = { rack: true, army: false, build: false, powder: false, volley: true, eye: true, works: false, rounds: true };
/** (No mason's eye: a duel is judged by eye.) */
const DUEL_SHOWS: SiegeShows = { rack: true, army: false, build: false, powder: false, volley: false, eye: false, works: false, rounds: false };
const showsNow = (): SiegeShows => (siege ? siege.shows : duel ? DUEL_SHOWS : mode === "practice" ? RANGE_SHOWS : ALL_SHOWS);
/** A duel's bell: seconds until it goes. */
const bellIn = (tick: number): number => Math.max(0, DUEL.seconds - tick / 60);
/** A phone or a tablet: aim by dragging, fire with the button. */
const touch = location.hash.includes("touch") || (matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches);
document.body.classList.toggle("touch", touch);
if (touch) {
  input.useTouch();
  $("help-tab-controls").textContent = "By touch";
  $("help-title").textContent = "Settings";
}
const voice = new Voice(clock);
const beats = new Beats();
/** 3.7: what the sergeant says about fire. */
const fires = new FireWatch(layout);
/** And about smoke. */
const smokes = new SmokeWatch();
/** Phase 5: what has come off whom, for the end page, and what he says of it. */
const bloods = new BloodWatch();
/** And about men who gather behind a gate, and come out of it. */
const sallies = new SallyWatch();
/** 5.2: and about the pay roads and the hill. */
const payWatch = new RoadWatch();
/** 5.4: and about giants. */
const tallWatch = new TallWatch();
/** 5.5: and about rope and spring. */
const ropeWatch = new RopeWatch(layout);
const hints = new Hints(marchStore);
hints.on = keyHintsBox.checked;
layPaper();
const front = new Front($("app"), (a) => {
  if (a.do !== "field" && a.do !== "fight" && a.do !== "practice" && a.do !== "light") sound.ui(["title", "road", "siege", "next", "skirmish", "duel", "today"].includes(a.do) ? "page" : "click");
  onFront(a);
});
$("charge").remove();
const field = new Field($("app"), {
  pick: (i) => {
    // A tap on the gun you are at changes its round, where it has another.
    if (touch && i === current && view === "sight" && !EMP[i]?.empty && showsNow().rounds && ROUNDS[EMP[i].weapon]) return switchRound();
    select(i);
    if (EMP[i]?.empty && isMatch() && showsNow().build) estate.openFor(i);
  },
  menu: () => $("menu-btn").click(),
  table: () => toggleOverview(),
  build: () => buildBtn.click(),
  line: (l) => choosePurse(l),
  volley: () => orderVolley(),
  trigger: (on) => input.trigger(on),
  glass: () => {
    input.zoomHeld = !input.zoomHeld;
  },
  eye: (on) => input.hold(EYE_KEY, on),
});
// The old panels the new places need: the plan and the wind by your right hand, the storm and the line's state at the top, the toast by itself.
{
  const wind = document.querySelector<HTMLElement>(".wind");
  field.right.append($("mapbox"), ...(wind ? [wind] : []));
  const top = field.root.querySelector(".f-top")!;
  top.append($("storm"), $("netline"));
  $("app").append($("feat-toast"), $("note"));
  // The orders of the war table, in three groups.
  const cmd = $("command");
  const seg = (sel: string) => cmd.querySelector<HTMLElement>(sel)!.closest<HTMLElement>(".seg")!;
  const group = (cls: string, title: string, ...nodes: Element[]) => {
    const g = document.createElement("div");
    g.className = `tb-group ${cls}`;
    if (title) {
      const h = document.createElement("div");
      h.className = "tb-head";
      h.textContent = title;
      g.append(h);
    }
    g.append(...nodes);
    return g;
  };
  const heads = [...cmd.querySelectorAll<HTMLElement>(":scope > .cmd-head")];
  const next = $("next-wave"), masons = $("masons");
  const roads = group("tb-army", "", seg("[data-route]"), $("gangs"));
  const roadHead = document.createElement("div");
  roadHead.className = "tb-head";
  roadHead.append("Your companies go by", next);
  roads.prepend(roadHead);
  const push = cmd.querySelector<HTMLElement>('[data-order="2"]');
  if (push) push.textContent = "Charge";
  const orders = group("tb-army", "Their orders", seg("[data-order]"));
  const works = group("tb-works", "", seg("[data-repair]"));
  const worksHead = document.createElement("div");
  worksHead.className = "tb-head";
  worksHead.append("Your masons mend", masons);
  works.prepend(worksHead);
  const people = group("tb-works", "Who mans what", $("household-btn"));
  $("marks-row").hidden = true; // F asks for nothing
  for (const h of heads) h.remove();
  cmd.prepend(orders, roads, works, people);
}

/** The title's plates (PLATES): which one is up, since when, and whether it is being turned. */
const PLATE_MS = 21000;
let plateNo = 0;
let plateSince = 0;
let plateTurning = 0;
/** Hide the picture under the paper until the next world has been drawn. */
let litWait = 0;
function unlit(on: boolean) {
  document.body.classList.toggle("unlit", on);
  // A page of the title half turned stays with the title.
  document.body.classList.remove("turning");
  plateTurning = plateSince = 0;
  litWait = on ? 3 : 0;
}
/** A frame of the world has come in: after a few, the picture may be seen (and a siege's order may be taken). */
function worldShown() {
  if (litWait === 0 || !rendererReady || !ready) return;
  if (--litWait > 0) return;
  document.body.classList.remove("unlit");
  if (front.page === "brief") {
    setPause(true);
    front.ready(true);
  }
}

/** The siege the world is dressed as: the one being fought, or the one a replay shows. */
let dressed: MarchSiege | null = null;
/** What the sergeant has to talk about here. */
let talks = talkOf(null);
/** Which parts of the page a battle needs. (The masons' orders and the household's are for a captain who buys by hand: the sergeant sees to them with the purse.) */
function needsOf() {
  const sh = showsNow();
  const set = (c: string, on: boolean) => document.body.classList.toggle(c, on);
  set("has-army", sh.army && isMatch());
  set("has-works", sh.works && isMatch() && (byHandBox.checked || !sh.build));
  set("has-build", sh.build && isMatch());
  set("by-hand", byHandBox.checked);
  // 5.5: and who has no powder is not asked about it, nor about the boys who would carry it.
  const dry = nations[ME]?.powder === false;
  set("no-powder", dry);
  $("household-btn").title = `Who mans your ${dry ? "machines and masons" : "guns, masons and powder boys"}, and who is replaced first (J)`;
  for (const [first, who] of [["guns", "Guns, then the bell, mast and spotter, then masons"], ["walls", "Masons first, then guns"]]) document.querySelector<HTMLElement>(`#household [data-first="${first}"]`)!.title = `${who}${dry ? "" : ", then powder boys"}`;
}
/** What a mode looks like: its light, its colours, and which parts of the page it needs. */
function dress(m: Mode, replay?: ReplayFile) {
  const s = (dressed = siege ?? (replay?.setup.siege ? marchSiege(replay.setup.siege) : null));
  talks = talkOf(s, nations[ME]?.powder !== false);
  // (Between nations each castle bears the arms on its shield.)
  const bears = (c: 0 | 1) => (nations[c] ? armsOf(nations[c].title) : undefined);
  renderer.setColours({ ...(s ? { stone: [s.lord.stone, undefined], cloth: [s.lord.cloth, undefined], arms: [armsOf(s.lord.name), undefined] } : { arms: [bears(0), bears(1)] }), folk: folkOf(nations, layout.forts) });
  document.documentElement.style.setProperty("--foe", setFoeColour(s?.lord.cloth));
  renderer.setMood((s ? s.mood : m === "show" ? plateLight() : m === "versus" && light !== "day" ? light : "gold") as MoodId, 0);
  moodTurned = false;
  dayAtTick = -1e9;
  needsOf();
  document.body.classList.remove("at-table");
  tableShown = false;
  mapNames.set([]);
  renderer.setCovered(0, 0);
  volleyWait = volleyOn = 0;
  falls = skips = 0;
  fall = heap.just = null;
  heap.gave = 0;
  voice.clear();
}

/** A page is over the field: to the code that reads the menu, the menu is open. */
function cover(back = false) {
  $("menu").hidden = false;
  $("choices").hidden = false;
  $("online").hidden = true;
  $("menu-back").hidden = !back;
  document.exitPointerLock?.();
}

/** The day on the player's own calendar, and how it stands with its siege. */
let days = loadDays(marchStore);
const today = () => {
  const d = new Date();
  return dayNumber(d.getFullYear(), d.getMonth() + 1, d.getDate());
};
function todayPage(day: number): TodayPage {
  return { date: dateWords(day), best: bestLine(days[day]), seals: days[day]?.seals ?? [], week: week(days, day) };
}
function titlePage() {
  const day = today(), s = dailySiege(day);
  front.title(march, { sound: !sound.muted, today: { line: dayLine(s), best: bestLine(days[day]), done: days[day]?.won === true } });
}

function openTitle() {
  if (mode !== "show") startMode("show");
  cover();
  titlePage();
  renderer.setMood(plateLight(), 0.8);
  engrave(0.7);
}

/** The picture behind a page, engraved: all of it, or with some of its colour left about a point; its paper is bare where the page has its words. */
function engrave(seconds: number, amount = 1, from?: [number, number]) {
  words = front.page ? front.room() : front.room(document.querySelector("#menu .card"));
  renderer.setInk(amount, seconds, { wash: 0, rule: 1, map: 0, from, margin: words });
}
/** The words have been set again: the screen was turned, or their type has come. */
const refit = () => {
  if (front.page ? front.page !== "pause" : mode === "show" && !$("menu").hidden) engrave(0, renderer.inkSet.amount);
};
window.addEventListener("resize", refit);
void document.fonts?.ready.then(refit);

function openRoad() {
  if (mode !== "show") startMode("show");
  cover();
  front.road(march);
  engrave(0.7);
}

/** A siege's order: its castle, in its own light, drawn as a plate; the world stands still until you take the field. */
function openBrief(id: string) {
  const s = marchSiege(id);
  if (!s) return;
  startMode("siege", undefined, undefined, id);
  cover();
  plateAt = performance.now();
  const day = dailyDay(id);
  front.brief(s, march, day === null ? null : todayPage(day));
  engrave(0);
}

/** Into the battle: the paint floods into the plate from where you pressed, and the sergeant says good morning. */
let tookAt = 0;
let actedAt = 0;
function takeField(at = false) {
  if (at) front.hide();
  else front.soak();
  $("menu").hidden = true;
  $("choices").hidden = false;
  setPause(false);
  view = mode === "watch" ? "overview" : "sight";
  tookAt = actedAt = clock();
  voice.clear();
  beats.start(siege?.id ?? (duel && mode !== "watch" ? "duel" : mode === "versus" ? difficulty : mode === "online" ? "friend" : null));
  if (mode === "practice") voice.say("Every gun we own, and nobody shooting back. Take your time.", { prio: 1 });
  sound.ui("field");
  renderer.setInk(0, at ? 0 : 1.9, { wash: 0, from: front.pressed });
  // While the click that took the field still counts as one: a browser gives the mouse to nothing less.
  if (mode !== "watch") takeMouse();
}

/** The same again, from the start and without its order read out. */
function again() {
  if (mode === null || mode === "show") return;
  if (mode === "online") {
    void online.leave();
    $("end").hidden = true;
    lobby();
    return;
  }
  startMode(mode, undefined, undefined, siege?.id, duel);
  takeField(true);
}

function lobby() {
  front.hide();
  if (mode !== "show") startMode("show");
  cover();
  $("choices").hidden = true;
  void online.open();
  engrave(0.5);
}

function leaveField() {
  const road = siege !== null && dailyDay(siege.id) === null;
  if (mode === "online") void online.leave();
  $("end").hidden = true;
  if (road) openRoad();
  else openTitle();
}

function pausePage() {
  front.pause({ siege, online: mode === "online", range: mode === "practice", watching: mode === "watch", canYield: !surrenderBtn.hidden && !siege });
}

let yieldArmed = 0;
function onFront(a: FrontAct) {
  switch (a.do) {
    case "title":
      return openTitle();
    case "road":
      $("end").hidden = true;
      return openRoad();
    case "siege":
      return openBrief(a.id);
    case "today":
      return openBrief(dailyId(today()));
    case "light":
      return renderer.setMood(plateLight(), 0.8);
    case "copy":
      return copyShare();
    case "field":
      return takeField();
    case "next":
      $("end").hidden = true;
      return openBrief(siege ? siegeAfter(siege.id) ?? siege.id : nextSiege(march));
    case "again":
      $("end").hidden = true;
      return again();
    case "leave":
      return leaveField();
    case "resume":
      return $("menu-back").click();
    case "skirmish":
    case "duel": {
      const asDuel = a.do === "duel", rec = loadRecords()[asDuel ? "duels" : "levels"];
      const lines: Record<string, string> = {};
      for (const d of DIFFICULTIES) lines[d] = recordLine(rec[d]);
      front.skirmish(rec.squire.wins > 0 ? difficulty : "squire", lines, asDuel ? null : shields.root);
      renderer.setMood(plateLight(), 0.8);
      return engrave(0);
    }
    case "fight":
      difficulty = a.level;
      light = a.light;
      try {
        localStorage.setItem("keepfall.difficulty", difficulty);
      } catch {}
      startMode("versus", undefined, undefined, undefined, a.duel);
      return takeField(true);
    case "practice":
      startMode("practice");
      return takeField(true);
    case "online":
      return lobby();
    case "replay":
      return $<HTMLInputElement>("replay-file").click();
    case "feats":
      return showBook();
    case "settings":
      return helpPanel.toggle();
    case "save":
      return void saveReplay();
    case "surrender": {
      const now = performance.now();
      const b = front.root.querySelector<HTMLElement>('[data-do="surrender"]');
      if (now - yieldArmed > 3500) {
        yieldArmed = now;
        if (b) b.textContent = "Press again to give up";
        return;
      }
      yieldArmed = 0;
      send({ t: "input", input: { kind: "surrender" } });
      front.hide();
      $("menu").hidden = true;
      return setPause(false);
    }
    case "sound":
      sound.setMuted(!sound.muted);
      updateHud(true);
      return titlePage();
    case "photo":
      return void takePicture();
    case "numbers":
      $("menu").hidden = true;
      $<HTMLDetailsElement>("end-details").open = true;
      front.hide();
      return $("end-back").focus({ preventScroll: true });
    case "film":
      return void filmFromPage();
    case "last": {
      const clip = recorder.lastClip();
      if (!clip) return;
      front.hide();
      $("menu").hidden = true;
      $("end").hidden = true;
      renderer.setInk(0, 0.4, { wash: 0 });
      return playReplay(clip, { hold: true, onEnd: showEnd });
    }
  }
}

/** How a siege or a match ended, as a page over the field it was fought on. */
const marchOnce = new OnceGuard(), stampOnce = new OnceGuard();
let marchNews: MarchNews | null = null;
const LOST_TIPS: Record<string, string> = {
  ford: "They have to cross a bridge to reach you. Shoot when they are on it.",
  gate: "Keep your companies at the bridge until the gate is down, then send them all at once.",
  brothers: "One good ball at the foot of a tower takes the gun on top of it as well.",
  winter: "A second barracks in the first minute is worth more than anything you can buy later.",
  quoin: "Open the gate, then put every shot through it, into the same side of the keep's foot.",
  keepfall: "He has to win with that mortar. Yours can reach it.",
  ninepins: "Aim at the road in front of them, not at them. The ball comes up off the ground and goes the length of the file.",
  meadow: "One shell hides one company for half a minute. Lay the next before the last has thinned, a little to windward.",
  ember: "Water first. A fire nobody fights takes the whole yard, and the magazine with it.",
  bucket: "Meet them on the bridges. Once they are under your wall a bucket cannot reach them.",
  stones: "Her engine is nearer than her keep, and one good stone puts it on its side for half a minute.",
  pay: "Lay on the road ahead of the oxen, not on the wagon. It will be along.",
  seat: "Break them up on the way across the valley. Once they are on the slope it is your men's work, and you have few.",
  logs: "Hot iron, low down, on the side the wind comes from. Then leave it alone.",
  cairn: "The first ball only cracks one. Do not touch the gun, and send another after it.",
  knock: "Both guns for the same leg. The first puts him on his knee, and the second has to be there before he is up.",
  boulder: "Their long gun is what brings him down. Let him throw at that first, and he can take his time over the towers.",
  tall: "Send your companies behind your own giant, not before him. What he opens, they can walk through.",
  boys: "A bolt through the foot first, and then the rope, round the same shin. Out of anything but his legs it only tears.",
};
/** What the sergeant has to say at the end of each road, once it is walked. */
const ROAD_ENDS = [
  "It has not rained since. There is another road, captain, and everything on it is dry.",
  "And that was the last of the powder. There is another road. They say you walk it with a rope and a barn door.",
  "I shall have to write to my grandmother. There is one more road, over the top, and I am told to bring a ladder to talk to them.",
  "That is as high as it goes. There is a side road as well, captain, for people with a good rope and no powder.",
  "There are longer roads than this one, captain, and they use powder on them.",
];
function endPage() {
  const info = matchInfo;
  if (!info?.result) return;
  const r = info.result;
  const won = r.winner === ME, draw = r.winner === -1;
  const day = siege ? dailyDay(siege.id) : null;
  if (siege && day !== null) {
    if (marchOnce.take(`${gen}:${r.tick}`)) {
      const o = recordDay(days, day, { won, honours: info.siege?.honours ?? [], ticks: r.tick, shots: info.shots[ME] });
      days = o.days;
      marchNews = { fresh: o.news.fresh, first: false, faster: o.news.best };
      saveDays(marchStore, days);
    }
    endCard(info, r, won, draw, day);
    return;
  }
  if (siege && marchOnce.take(`${gen}:${r.tick}`)) {
    const o = recordSiege(march, siege.id, { won, honours: info.siege?.honours ?? [], ticks: r.tick, shots: info.shots[ME] });
    march = o.march;
    marchNews = o.news;
    saveMarch(marchStore, march);
  }
  endCard(info, r, won, draw, null);
}

/** The line on today's page, to paste to a friend. */
let shareText = "";
function copyShare() {
  if (!shareText) return;
  const done = () => slip("Copied. Send it to somebody.", 2600);
  const byHand = () => {
    // No clipboard for this page: pick the line out, so a key or a long press copies it.
    const e = front.root.querySelector(".fp-share span");
    if (!e) return;
    const r = document.createRange();
    r.selectNodeContents(e);
    const s = getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      // not here either
    }
    if (ok) done();
  };
  const c = navigator.clipboard?.writeText(shareText);
  if (c) c.then(done, byHand);
  else byHand();
}

/** The last page of a road's last castle: what it came to, and what is left. */
function roadEnd(road: number): string {
  if (ROADS.every((_, k) => walked(march, k))) return `${sealsWon(march)} of ${EVERY_SIEGE.length * 3} seals, and ${inWords(EVERY_SIEGE.length)} castles down. ${sealsWon(march) === EVERY_SIEGE.length * 3 ? "There is nobody left to fight, captain. I will put the kettle on." : "The ones you missed are still back along the road."}`;
  const all = ROADS[road].length, so = `${sealsWon(march, road)} of ${all * 3} seals, and ${inWords(all)} castles down.`;
  // (Somebody who rode ahead has a road behind him still. A road anybody may begin on has none before it.)
  return !ROADS[road][0].free && ROADS.some((_, k) => k < road && !walked(march, k)) ? `${so} There is a road behind you still, captain, for when you have a year to spare.` : `${so} ${ROAD_ENDS[road] ?? ""}`.trim();
}

function endCard(info: MatchInfo, r: NonNullable<MatchInfo["result"]>, won: boolean, draw: boolean, day: number | null) {
  const rec = siege && day === null ? march[siege.id] : undefined;
  const best = rec?.best ?? 0;
  // The last castle of a road ends it.
  const road = siege && day === null ? roadOf(siege.id) : -1;
  const last = road >= 0 && siege!.id === ROADS[road][ROADS[road].length - 1].id;
  // The next road not walked yet, or one left behind.
  const left = ROADS.map((_, k) => k).filter((k) => !walked(march, k)), ahead = left.find((k) => k > road) ?? left[0] ?? -1;
  const now = day !== null && siege ? todayPage(day) : null;
  shareText = now && won && siege && day !== null ? shareLine(siege, day, { won, shots: info.shots[ME], ticks: r.tick, tries: 1, seals: [false, false, false] }) : "";
  cover();
  front.end({
    siege,
    won,
    draw,
    title: siege ? (won ? (last ? "The end of the road" : "Taken") : draw ? "Both down" : "Driven off") : won ? "Victory" : draw ? "A draw" : "Defeat",
    line: siege && won ? (now ? (marchNews?.faster ? `${siege.won} That is your best of the day.` : `${siege.won} ${now.best}.`) : siege.won) : endLine(r).long,
    honours: info.siege?.honours ?? [],
    news: siege ? marchNews : null,
    time: clockText(r.tick),
    best: siege && won && marchNews?.first ? "on the clock" : siege && won && marchNews?.faster && !now ? "on the clock, your best" : siege && best > 0 && won ? `on the clock (best ${clockText(best)})` : "on the clock",
    shots: info.shots[ME],
    fallen: [info.fallen[ME], info.fallen[FOE]],
    bill: goreLevel() === 2 ? billText(bloods.sum()) : "",
    pulled: pulledText(info.rope?.fetched[ME]),
    nailed: info.rope?.nailed[ME] ?? 0,
    feats: newFeats,
    // (Without the keys in brackets where there is no keyboard.)
    tip: siege ? (won ? "" : LOST_TIPS[siege.id] ?? "") : ($("end-tip").textContent ?? "").replace(touch ? / \([A-Z][^)]*\)/g : /$^/, ""),
    onward: !!siege && !now && won && !last,
    last: !last || !won ? "" : roadEnd(road),
    more: last && ahead >= 0 ? (ahead > road ? "The next road" : foughtOn(march, ahead) ? "The road you left" : "Another road") : "",
    today: now ? { ...now, share: shareText } : null,
    replay: recorder.lastClip() !== null && mode !== "online",
    film: recorder.reel.length > 1 && mode !== "online",
  });
  plateAt = performance.now();
  // The colour drains out of the picture. What you have taken keeps some of it; what you have lost keeps none.
  engrave(FIXED ? 0 : 1.7, won ? 0.8 : 1, front.room()[1] > 0 ? [0.5, 0.2] : [0.7, 0.45]);
  // Each seal earned is pressed home as it lands on the page (march.css, "stamp"): once, not each time the page comes back.
  const first = stampOnce.take(`${gen}:${r.tick}`);
  front.root.classList.toggle("back", !first);
  if (first && siege && won) info.siege?.honours.forEach((h, k) => h === 1 && setTimeout(() => front.page === "end" && sound.ui("stamp"), 620 + k * 340));
}

/** The title's battle: nothing of it reaches the page but the guns bought and its end, when another begins. */
let showDone = false;
function onShow(info: MatchInfo) {
  renderer.setPowder(info.powder, info.boxes);
  if (!info.result) {
    showDone = false;
    return;
  }
  if (showDone) return;
  showDone = true;
  setTimeout(() => {
    if (mode !== "show" || !showDone) return;
    const back = !$("menu-back").hidden;
    startMode("show");
    engrave(0);
    cover(back);
  }, 9000);
}

/** The camera for a siege's plate: a slow drift before the castle it is about (yours, once you have lost). */
let plateAt = 0;
function platePose(): CameraPose {
  const t = (performance.now() - plateAt) / 1000;
  const mine = front.page === "end" && matchInfo?.result && matchInfo.result.winner !== ME;
  const k = siege?.n ?? 1;
  const a = [0.62, 0.42, -0.5, 0.3, 0.78, -0.36, 0.55, -0.62, 0.48][k % 9] + 0.1 * Math.sin(t * 0.09);
  return plate(mine ? (ME as 0 | 1) : (FOE as 0 | 1), a, 74 + 3 * Math.sin(t * 0.07), 13 + (k % 3) * 5);
}

/** 3.7: balls of yours that have skipped off the ground in this battle. */
let skips = 0;
/** Where your last shot fell against what the siege is after, for the sergeant to call. */
let fall: Fall | null = null;
/** Phase 5: the great stones, where they are counted (BeatCtx.heap). */
const heap: { gave: number; just: NonNullable<BeatCtx["heap"]>["just"] } = { gave: 0, just: null };
const stonesText = (n: number): string => (n < 0 ? "" : n === 0 ? "No stones" : n === 1 ? "One stone" : `${n} stones`);
/** How many lie beside your engine (-1: nobody counts them, or you have none). */
const stonesLeft = (slot: number): number => {
  const o = engineRow(timeline.engines, timeline.engineCount, gid(slot));
  return o < 0 ? -1 : timeline.engines[o + ENGINE_HEAP];
};
let falls = 0;
function noteFall(slot: number, x: number, y: number, z: number) {
  const e = EMP[slot];
  if (!e || e.empty) return;
  falls++;
  // How far the wind carried it: only a flat gun's, with a sight to lay it off by, and not while the men on the hill do that for him.
  const far = Math.hypot(x - e.x, z - e.z) || 1, fx = (x - e.x) / far, fz = (z - e.z) / far, w = weaponOf(e);
  const blown = SIGHTS[e.weapon] && far > 20 && !windCalled() ? Math.tan(seenAt(w, e.barrel, [far], wind.x * fx + wind.z * fz, wind.z * fx - wind.x * fz)[0].right) * far : undefined;
  if (!siege) {
    fall = { weapon: e.weapon, over: NaN, right: NaN, y, n: falls, blown };
    return;
  }
  let tx = 0, tz = 0;
  const goal = siege.rules.goal.kind;
  if (goal === "towers") {
    // The nearest of the towers he still has.
    const ruined = siege.rules.ruins.flatMap((r) => ("tower" in r ? [r.tower as number] : []));
    const up = [1, 2, 3, 4].filter((i) => !ruined.includes(i)).map((i) => STRUCTS[i]).filter((t) => (matchInfo?.structures?.[t.index]?.state ?? 0) !== 3);
    if (!up.length) return;
    up.sort((p, q) => Math.abs(p.cx - x) - Math.abs(q.cx - x));
    tx = up[0].cx;
    tz = up[0].cz;
  } else if (goal === "magazine") {
    const p = plotCentre(0, siege.rules.buildings[0].find((b) => b.kind === "magazine")?.plot ?? 5);
    tx = p.x;
    tz = p.z;
  } else if (goal === "burn") {
    // What there is to burn nearest to where it fell: a bay of the gallery, or a building in the yard.
    const p = nearestTinder(x, z);
    if (!p) return;
    tx = p.x;
    tz = p.z;
  } else {
    if (blown !== undefined && (goal === "match" || goal === "keep" || goal === "guns")) fall = { weapon: e.weapon, over: NaN, right: NaN, y, n: falls, blown };
    return;
  }
  const dx = tx - e.x, dz = tz - e.z, d = Math.hypot(dx, dz) || 1;
  const ox = x - tx, oz = z - tz;
  fall = { weapon: e.weapon, over: (ox * dx + oz * dz) / d, right: (ox * -dz + oz * dx) / d, y, n: falls, blown, let: e.weapon === "trebuchet" ? (letGo.slot === slot ? letGo.way : NaN) : undefined };
  letGo.slot = -1;
}

/** 3.7: the middle of the nearest thing a siege of burning is after: a bay of their gallery, or one of the buildings in their yard. */
function nearestTinder(x: number, z: number): { x: number; z: number } | null {
  const spots: { x: number; z: number }[] = [];
  if (siege?.rules.galleries?.[FOE])
    for (const g of layout.galleries) {
      if (g.castle !== FOE) continue;
      const s = layout.stones.slice(g.first, g.first + g.count);
      spots.push({ x: s.reduce((a, b) => a + b.x, 0) / s.length, z: s.reduce((a, b) => a + b.z, 0) / s.length });
    }
  else for (const b of siege?.rules.buildings[FOE] ?? []) spots.push(plotCentre(FOE as 0 | 1, b.plot));
  let best: { x: number; z: number } | null = null, bd = Infinity;
  for (const p of spots) {
    const d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) (bd = d), (best = p);
  }
  return best;
}

/** F: every gun that can reach it fires where your last shot fell (a mark there, then fire for effect on it). */
let volleyWait = 0;
let volleyOn = 0;
function orderVolley() {
  const reg = regInfo();
  if (!showsNow().volley || !reg || !ready || userPause || matchInfo?.result) return;
  if (reg.salvoReady > 0) {
    voice.say(`Still loading. ${Math.ceil(reg.salvoReady / 60)} seconds.`, { prio: 1, key: "loading", again: 2500 });
    return;
  }
  let id = reg.canMark.includes(gid(current)) ? gid(current) : -1, at = -1;
  if (id < 0) {
    for (const k of reg.canMark) {
      const t = landing[k - BASE]?.tick ?? -1;
      if (t > at) (id = k), (at = t);
    }
  }
  mortarBox.checked = true;
  if (id >= 0) {
    volleyWait = performance.now() + 900;
    send({ t: "input", input: { kind: "mark", emplacement: id } });
    reg.canMark = reg.canMark.filter((k) => k !== id);
    hints.use("volley");
  } else if (reg.marks.length) {
    orderSalvo(0);
    hints.use("volley");
  } else voice.say("Fire a shot first. The others will follow it.", { prio: 1, key: "volley-none", again: 3000 });
}

/** Settings: the whole road again, from the first castle (asked twice). */
let overArmed = 0;
$("march-over").addEventListener("click", () => {
  const b = $<HTMLButtonElement>("march-over"), now = performance.now();
  b.blur();
  if (now - overArmed > 3500) {
    overArmed = now;
    b.textContent = "Press again: all of it";
    setTimeout(() => (b.textContent = "Start over"), 3500);
    return;
  }
  overArmed = 0;
  b.textContent = "Start over";
  march = loadMarch(null);
  saveMarch(marchStore, march);
  hints.forget();
  slip("The road is ahead of you again.", 3000);
  if (front.page === "title") titlePage();
  else if (front.page === "road") front.road(march);
});

// The mouse and the gun. The gun has the mouse while you are at it; the page frees it for a menu, a page or the war table,
// and takes it back when that closes, so nobody has to click to get the gun back. Esc (or another window) is the player
// letting go: a battle against the game pauses then, in one press.
let unlockedAt = -1e9;
/** The page has let the mouse go itself, and the browser has not said so yet (every part of the page frees it through the document). */
let freedByUs = false;
/** The gun was in hand when something took it, and gets the mouse back when that is done. */
let wantMouse = false;
/** The browser has been asked for the mouse and has not answered yet. */
let asking = false;
{
  const free = document.exitPointerLock?.bind(document);
  if (free)
    document.exitPointerLock = () => {
      // (Let go before it was given: a page opened while the browser made up its mind. The gun wants it back all the same.)
      if (document.pointerLockElement || asking) freedByUs = wantMouse = true;
      free();
    };
}
/** When the page last asked the browser for the mouse. */
let askedAt = -1e9;
function takeMouse() {
  wantMouse = false;
  askedAt = performance.now();
  if (touch || FIXED || document.pointerLockElement) return;
  const refused = () => {
    // Nothing was taken, so nothing is let go. (At the gun, the first click on the field takes it.)
    asking = freedByUs = false;
  };
  try {
    asking = true;
    const p: unknown = canvas.requestPointerLock?.();
    if (p instanceof Promise) p.then(() => (asking = false), refused);
    else asking = false;
  } catch {
    refused();
  }
}
/** You are at a gun with nothing over it: the mouse is its. */
const atTheGun = (): boolean => mode !== null && mode !== "show" && mode !== "watch" && !front.page && !userPause && view === "sight" && !estate.wheelOpen && hhPanel.hidden && help.hidden && !steward.isOpen && !photo && !player.playing && [$("menu"), $("end"), $("gone")].every((e) => !!e.hidden);
input.mayTake = atTheGun;
document.addEventListener("pointerlockchange", () => {
  asking = false;
  if (document.pointerLockElement) {
    wantMouse = false;
    // It came late: a menu or the war table has opened since it was asked for.
    if (!atTheGun()) document.exitPointerLock();
    return;
  }
  unlockedAt = performance.now();
  const byUs = freedByUs;
  freedByUs = false;
  // Esc over a replay goes to the browser, which lets the mouse go: that is the replay's Esc all the same.
  if (!byUs && (player.playing || film.active)) {
    wantMouse = true;
    input.press("Escape");
    return;
  }
  if (byUs || !atTheGun() || mode === "online" || endFlow || matchInfo?.result) return;
  wantMouse = true;
  $("menu-btn").click();
});

/** What the fire button of a phone says: the gun's trigger, a charge going in, or how long until it can. */
function triggerWord(): { word: string; ready: boolean } {
  const e = EMP[current];
  if (!e || e.empty) return { word: purseOn() ? "" : "Buy", ready: true };
  if (isOut(current)) return { word: "Out", ready: false };
  if (swingOf(current).on) return { word: letGo.slot === current && performance.now() < letGo.until ? "" : "Let go!", ready: true };
  const rope = ropeHere();
  if (rope) return hasHold(rope) ? { word: !ropeHand.winding ? "Hold" : rope.strain > NOTCH ? "Let go" : "Winding", ready: true } : { word: rope.state === LineState.Out ? "Hold" : "", ready: rope.state === LineState.Out };
  const left = rl(current);
  if (left > 0) return { word: String(Math.ceil(left / 60)), ready: false };
  return { word: e.weapon === "mortar" || throws(e.weapon) ? (charging ? "Let go" : "Hold") : "Fire", ready: true };
}

const TOKEN_STATE: Record<TabClass, GunToken["state"]> = { emptyslot: "empty", out: "out", nocrew: "nocrew", dry: "dry", loading: "loading", loaded: "ready" };
let stageTick = 0;
let lastLine: Line | null = null;
let tableShown = false;
let moodTurned = false;
let dayAtTick = -1e9;
let eyeUsed = false;
/** The valley is centred in what the page's panels leave of the war table: the bar at the top, the orders at the bottom, and on a phone held upright the purse under the bar. */
function frameTable() {
  if (!tableShown) return;
  const h = Math.max(1, innerHeight), box = (q: string) => document.querySelector(q)?.getBoundingClientRect() ?? null;
  const bar = box(".f-keeps"), purse = box(".f-purse"), orders = box("#command");
  const top = Math.max(bar?.bottom ?? 0, purse && purse.height > 0 && purse.bottom < h / 2 ? purse.bottom : 0);
  const foot = orders && orders.height > 0 ? Math.max(0, h - orders.top) : 0;
  // (His words and the purse stand on the orders, however many rows those take.)
  document.body.style.setProperty("--orders", `${Math.round(foot || 16)}px`);
  renderer.setCovered(Math.min(0.4, top / h), Math.min(0.5, foot / h));
}

/** The hill, for the line at the top: whose men have it, and how far the others are with taking it. */
function hillNow(info: MatchInfo | null): { holder: "ours" | "theirs" | "nobody"; taking: number } {
  const h = info?.road?.hill;
  return { holder: !h || h.holder < 0 ? "nobody" : h.holder === ME ? "ours" : "theirs", taking: h && h.alone === FOE && h.holder !== FOE ? h.share : 0 };
}

/** Once a page frame: the light turning, the war table's ink, and a few times a second the sergeant and the field HUD. */
function stageFrame(now: number, _dt: number, blocked: boolean) {
  turnPlates(now);
  const atGun = !blocked && atTheGun();
  if (atGun && wantMouse) takeMouse();
  const on = mode !== null && mode !== "show" && mode !== "watch" && !front.page && !blocked && !estate.wheelOpen;
  const info = isMatch() ? matchInfo : null;
  const tick = info?.tick ?? 0;
  if (dressed?.moodTo && !moodTurned && tick >= dressed.moodTo.from * 60 && !front.page) {
    moodTurned = true;
    renderer.setMood(dressed.moodTo.mood as MoodId, dressed.moodTo.over);
  } else if (!dressed && isMatch() && light === "day" && tick - dayAtTick >= 30) {
    dayAtTick = tick;
    renderer.setDay(tick / 3600);
  }
  // The war table is a hand-coloured map; the field is the painting.
  document.body.classList.toggle("end-up", !$("end").hidden);
  const table = view === "overview" && mode !== null && mode !== "show" && mode !== "watch" && !front.page;
  if (table !== tableShown && !front.page) {
    tableShown = table;
    document.body.classList.toggle("at-table", table);
    const at = (team: number) => ({ x: 0, z: team === 0 ? 0 : -DIST, half: CASTLE_SHAPE.half + 4 });
    mapNames.set(table ? [{ text: "Our castle", ...at(ME) }, { text: foeName(), ...at(FOE) }] : []);
    frameTable();
    renderer.setInk(table ? 1 : 0, table ? 0.55 : 0.4, { wash: table ? 0.95 : 0, rule: table ? 0.3 : 1, map: 1, from: [0.5, 0.5], margin: [0, 0] });
  }
  if (tableShown && (stageTick & 31) === 0) frameTable();
  // The plan of the valley shows while G is held (the war table is the better one).
  document.body.classList.toggle("plan", on && input.down("KeyG"));
  if ((stageTick++ & 3) !== 0 && !FIXED) return;
  const sh = showsNow();
  const e = EMP[current];
  if (on && ready) {
    if (input.down(EYE_KEY)) eyeUsed = true;
    else if (eyeUsed) {
      eyeUsed = false;
      hints.use("eye");
    }
    const t = (clock() - tookAt) / 1000;
    if (info && !info.result) {
      const due = beats.due({ t, idle: (clock() - actedAt) / 1000, shots: info.shots[ME], info, me: ME, foe: FOE, gun: e && !e.empty ? e.weapon : null, view, fall, keepHolds: info.structures?.[FOE * 5]?.holds ?? 1, skipped: skips, hand: !purseOn(), windKnown: !hints.fresh("streamer"), heap: siege?.rules.stones ? { mine: stonesLeft(ENGINE_SLOT), gave: heap.gave, just: heap.just } : undefined, bell: duel ? { left: bellIn(info.tick), mine: keepsShown[ME], theirs: keepsShown[FOE] } : undefined });
      for (const b of due) {
        voice.say(pressWords(b.text, touch), b.o);
        if (b.o.key?.startsWith("blown")) hints.use("streamer");
      }
    }
    fall = null;
    heap.just = null;
  }
  const line = voice.tick();
  if (line && line !== lastLine) steward.aloud(line.text);
  lastLine = line;
  const r = regInfo();
  // A replay shows the line at the top and nothing to press.
  const looking = mode === "watch";
  // Through the Gate: it is open, and your companies still wait for the word. The way to give it glows.
  const wordDue = siege?.id === "gate" && !!info && info.gateOpen[FOE] && info.order === 1 && !info.result;
  document.body.classList.toggle("word-due", wordDue);
  const goal = dressed?.rules.goal ?? null;
  const st = info?.siege ?? null;
  const keepsOn = !!info && (!dressed || goal?.kind === "match" || goal?.kind === "keep");
  const numbers = numbersNow(), next = nextPlace();
  const tokens: GunToken[] = EMP.map((g, i) => {
    const w = g.empty ? null : WEAPONS[g.weapon];
    const left = g.empty ? 0 : rl(i), out = isOut(i), box = boxOf(info, gid(i));
    const crew = isMatch() && !g.empty ? crewOf(info?.crews, gid(i))?.men ?? null : null;
    const back = out ? backOf(i) : null;
    const line = harpoonAt(i) ? readyOf(i) : null;
    const s = tabState({ empty: !!g.empty, out, backIn: back?.left, backOf: back?.of, reloadLeft: left, reloadTotal: line ? line.of : w ? Math.max(w.reload, left > w.reload ? w.reload + (ROUNDS[g.weapon]?.[0].reload ?? 0) : 0) : 0, dry: !g.empty && !out && left === 0 && !!dryState(box), crew });
    const p = boxPips(box);
    const other = hasRound(i) ? roundNow(i) : null;
    const hill = i === HILL_SLOT;
    // The garrison's own gun is not on the rail; the hill's is, dimmed, while somebody else has it or nobody.
    if (garrisons(i)) return { hill, buy: false, take: null, fought: false, n: 0, weapon: null, name: "", load: 0, wait: 0, state: "empty", pips: null, round: null, blind: false };
    const take = hill && g.empty && hillHere() ? hillNow(info).holder : null, h = info?.road?.hill;
    return { hill, take, fought: hill && !take && payWatch.climbers > 1, buy: i === next, n: numbers[i], weapon: g.empty ? null : g.weapon, name: hill ? (take ? "The hill" : "Great gun") : line?.word ?? roundDef(g.weapon, g.empty ? 0 : other ?? 0)?.name ?? (w ? w.name : ""), load: take ? (h && h.alone === ME && h.holder !== ME ? h.share : 0) : g.empty ? 0 : s.fill, wait: back ? Math.ceil(back.left / 60) : 0, state: TOKEN_STATE[s.cls], pips: sh.powder && p.total > 0 ? [p.lit, p.total] : null, round: other, blind: isMatch() && i !== current && !!((info?.blind ?? 0) & (1 << gid(i))) };
  });
  const canVolley = !!r && r.salvoReady === 0 && r.canMark.length > 0;
  const t = (clock() - tookAt) / 1000;
  field.update({
    on: on || (looking && !front.page && !blocked) || (mode !== null && mode !== "show" && mode !== "watch" && !front.page && (estate.wheelOpen || endFlow !== null || !!info?.result) && !!$("end").hidden && !!$("menu").hidden),
    view: looking ? "sight" : view,
    order: dressed ? dressed.order : duel ? "The first banner down has lost" : mode === "practice" ? "The range" : "",
    goal: !st || !goal ? null : goal.kind === "towers" || goal.kind === "guns" || goal.kind === "wagons" || goal.kind === "giants" ? { kind: "pips", of: goal.kind, done: st.done, need: st.need } : goal.kind === "hold" ? { kind: "clock", left: Math.max(0, st.need - tick / 60), share: Math.min(1, tick / 60 / st.need) } : goal.kind === "hill" ? { kind: "hill", left: Math.max(0, st.need - tick / 60), ...hillNow(info) } : goal.kind === "burn" || goal.kind === "kills" ? { kind: "share", done: Math.min(st.done, st.need), need: st.need, of: goal.kind === "burn" ? "fire" : "men", going: goal.kind === "burn" ? fires.burning[FOE] : 0 } : null,
    keeps: keepsOn ? [{ floors: keepsShown[ME], sound: floorShown[ME], name: "Ours" }, { floors: keepsShown[FOE], sound: floorShown[FOE], name: "Theirs" }] : null,
    // (A duel's runs down to the bell.)
    clock: duel ? clockText(Math.ceil(bellIn(info?.result ? info.result.tick : tick)) * 60) : clockText(info?.result ? info.result.tick : tick),
    late: duel && bellIn(tick) <= DUEL.last && !info?.result,
    guns: looking ? [] : tokens,
    current,
    rack: sh.rack,
    table: !looking && (view === "overview" || (isMatch() ? sh.army || sh.works : mode === "practice")),
    gold: info && sh.build && !looking ? info.gold[ME] : null,
    income: info ? info.income[ME] : 0,
    purse: info && purseOn() ? { lines: purse.lines(sendsMen()), line: purse.line, next: purse.next?.what ?? "", cost: purse.next?.cost ?? 0, share: purse.share(info.gold[ME]), engines: nations[ME]?.powder === false } : null,
    pay: view === "overview" && !looking && info?.road?.pay ? { next: info.road.next / 60, waiting: info.road.waiting[ME] } : null,
    volley: !sh.volley || !r || looking ? "none" : r.salvoReady > 0 ? r.salvoReady / 60 : canVolley || r.marks.length > 0 ? "ready" : "none",
    line,
    // (While you ride a shell or a stone the row says how to get back.)
    hint: on && ready && atHarpoon() && ropeSays.until > clock() ? { keys: [], text: ropeSays.text } : on && ready && !ride && (atGun || view === "overview") && line?.text.includes("Tab") !== true ? hints.next({ t, view, locked: input.locked || performance.now() - Math.max(unlockedAt, askedAt) < 900 || t < 0.9, keys: performance.now() - keyAimAt < 30000, noMouse: input.clickRefused, touch, pad: input.usedPad, gun: e && !e.empty && !isOut(current) ? e.weapon : null, loaded: rl(current) === 0, rope: harpoonAt(current) && ropeHere() ? { fast: ropeKey() === "fast", over: ropeKey() === "over", parted: ropeKey() === "home" && !!parted.get(gid(current)) } : null, shots: info?.shots[ME] ?? falls, guns: EMP.filter((g, i) => !g.empty && !garrisons(i)).length, shows: sh, round: hasRound(current) && rounds[current] === 0, canVolley, gold: info?.gold[ME] ?? 0, building: estate.wheelOpen, purse: purseOn(), tableDue: siege?.id !== "gate" || wordDue }) : null,
    seals: st ? st.honours : null,
    sealText: dressed?.honours ?? null,
    sealHeld: dressed?.rules.honours.map(honourHeld) ?? null,
    trigger: touch && !looking ? triggerWord() : null,
    glass: input.zoomHeld,
    eye: sh.eye,
  });
  void now;
}

// ---- start ------------------------------------------------------------------------------
async function start() {
  try {
    const info = await renderer.init({ forceWebGL: location.hash.includes("webgl") });
    $("backend").textContent = info.backend;
    renderer.onSplash = (x, y, z, size) => sound.splash(x, y, z, size);
    renderer.onDeviceLost = (message) => showError(`The graphics device was lost (${message}). Reload the page, or add #webgl to the address.`);
  } catch (err) {
    showError("This browser would not give the game its 3D graphics. Turn on hardware acceleration in the browser's settings, or open the game in another one.");
    console.error(err);
    return;
  }
  // A saved choice wins; otherwise the quick test starts at Ultra (High if storage is unavailable).
  let tier: QualityTier = "high";
  let saved: QualityTier | null = null;
  let storage = true;
  try {
    saved = localStorage.getItem("keepfall.quality") as QualityTier | null;
    pacer.tierChosen = !!saved && localStorage.getItem("keepfall.qualityChosen") === "1";
  } catch {
    storage = false;
  }
  if (saved && TIER_ORDER.includes(saved)) tier = saved;
  else if (storage && !location.hash.includes("low")) {
    tier = "ultra";
    // A phone starts lower down: its first seconds are the ones that count.
    if (touch) tier = "medium";
    calib = { tier: touch ? 1 : 3, frames: [], warm: 60 };
  }
  if (location.hash.includes("low")) tier = "low";
  quality.value = tier;
  renderer.setLayout(layout, ALL_EMP);
  masonryAtStart();
  renderer.showEmplacements(ALL_EMP.length);
  renderer.setMarkers(isMatch());
  renderer.setQuality(tier);
  renderer.setGore(goreLevel());
  soundscape.gore = goreLevel();
  renderer.resize();
  window.addEventListener("resize", () => renderer.resize());
  rendererReady = true;
  if (ready) $("loading").hidden = true;
  else if (mode) $("loading").hidden = false;
  updateHud(true);
  requestAnimationFrame(frame);
}
void start();
if (hashMode) {
  startMode(hashMode, undefined, undefined, /siege=(\w+)/.exec(location.hash)?.[1], location.hash.includes("duel"));
  takeField(true);
} else {
  view = "overview";
  document.body.classList.add("title-screen");
  startMode("show");
  openTitle();
}

// Test hook for the headless screenshot script: read-only views of the page state.
(window as unknown as { __sandbox: unknown }).__sandbox = {
  /** The quality pass's stills: a note by tone, a hit mark, the under fire pulse (display only). */
  note: (text: string, ms = 4000, tone?: NoteTone) => showNote(text, ms, tone),
  hitmark: (kind: HitKind) => flashHit($("hitmark"), kind),
  underfire: (strong = false) => pulseUnderFire($("underfire"), strong),
  get ride() {
    return ride ? { hold: ride.hold, boom: !!ride.boomAt, tImpact: ride.tImpact, alive: ride.alive } : null;
  },
  get aimHit() {
    return aimHit;
  },
  get flightSeconds() {
    return flightSeconds;
  },
  get timeScale() {
    return timeScale;
  },
  get stats() {
    return { ...stats };
  },
  get reload() {
    return reload.slice();
  },
  get mode() {
    return mode;
  },
  /** The quality pass: what the music is doing (the state wanted, the track sounding, which tracks are loaded). */
  get music() {
    return music.view;
  },
  get match() {
    return matchInfo;
  },
  /** 5.4: which nation each castle is of (team 0's and team 1's), or null. */
  get nations() {
    return nations.map((n) => n?.name ?? null);
  },
  /** 3.4: the mason's eye: the structures as last reported, the one under the sight or pointer, and the labels showing. */
  get eye() {
    return { list: eyeHud.list, under: eyeHud.under, labels: [...document.querySelectorAll<HTMLElement>(".eye-label:not([hidden])")].map((e) => e.textContent ?? "") };
  },
  /** Track V test hook: the player's plots (kind index, state). */
  get ownPlots() {
    return estate.ownPlots().map((p) => ({ ...p }));
  },
  /** L0 test hook: lay fields over what the minimap draws from (null: none), and read its draw times. */
  patchMap(p: Partial<MinimapState> | null) {
    mapPatch = p;
  },
  /** L0: draw the minimap now (a still wants the very frame), and time n draws of it (ms each). */
  redrawMap() {
    drawMap();
  },
  benchMinimap(n: number) {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) drawMap();
    return (performance.now() - t0) / n;
  },
  get minimapMs() {
    return { last: minimap.lastMs, avg: minimap.avgMs, draws: minimap.draws };
  },
  /** L0: the worker's last section shares for the minimap (SECTION_COUNT per castle, two bytes each), and where each gun stands. */
  get mapShares() {
    return sectionShares ? Array.from(sectionShares) : null;
  },
  get guns() {
    return ALL_EMP.map((e) => ({ x: e.x, z: e.z }));
  },
  get mapBig() {
    return mapBig;
  },
  /** 3.5 test hook: where the mortar's wind ring is drawn (null: not drawn, as without a spotter's tower), and the still-air landing it is drawn beside. */
  get windRing() {
    return windRingAt ? { ring: windRingAt, still: predicted } : null;
  },
  /** 3.5 test hook: how many times each castle's bell has begun to ring, and since when it rings now (-1: not). */
  bells() {
    return { rings: [...organWatch.rings], since: [organWatch.bellRinging(0), organWatch.bellRinging(1)] };
  },
  /** 3.6 test hook: a household event as the frame would carry it (33 down, 34 up, 35 reserve; team, station, seat, person), at the frame now. */
  householdEvent(kind: number, a: number, b = 0, c = 0, d = 0) {
    householdEvent(kind, a, b, c, d, lastFrameTick);
  },
  /** 3.6 test hooks: the match id of your first emplacement, the marks the minimap last drew for each gun (Gun.*), and how many emplacements there are. */
  get emplacementBase() {
    return BASE;
  },
  get mapGunKinds() {
    return ALL_EMP.map((_, i) => mapGuns[i * GUN_STRIDE + 2]);
  },
  /** 3.6 test hook: the household panel's state (open, the reserve line, the lines, which first is pressed). */
  get householdPanel() {
    return {
      open: !hhPanel.hidden,
      reserve: $("hh-reserve").textContent,
      lines: Array.from(document.querySelectorAll("#hh-list .hh-row")).map((r) => r.textContent ?? ""),
      first: Array.from(document.querySelectorAll<HTMLButtonElement>("#household [data-first]")).filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.first),
    };
  },
  /** M6 test hook: lay fields over every match report the page gets (null: none). */
  patchMatch(p: Partial<MatchInfo> | null) {
    matchPatch = p;
  },
  /** M6: the coach (tests set its stage, fake keep hits and read its card). */
  get coach() {
    return coach;
  },
  get bridges() {
    return bridgesOpen.slice();
  },
  startMode,
  /** Test tools only (look rounds L2 and L3): the renderer, to stage a haze or read the ground marks. */
  get renderer() {
    return renderer;
  },
  /** S6: the replay file of the match as it stands (the worker's log), start watching a file's text (false: refused, its reason is in the menu), and the last end the worker reported. */
  saveLog,
  watch: watchText,
  get watchEnd() {
    return lastWatchEnd;
  },
  get watchBar() {
    return { active: watch.active, speed: watch.speed, ended: watch.ended };
  },
  /** S1: every moment found this match, and the book (tests read them; fakeMoment feeds one in as if the match had made it). */
  get moments() {
    return moments.log.slice();
  },
  feats,
  /** S3: the recorder's numbers and the reel (kind, score, window, bytes, frames, the keyframe's tick). */
  get recorder() {
    return {
      stats: recorder.stats(),
      reel: recorder.reel.map((c) => ({ kind: c.moment.kind, score: c.moment.score, tick: c.moment.tick, from: c.from, to: c.to, bytes: c.bytes, entries: c.entries.length, keyTick: c.keyframe.tick })),
    };
  },
  /** S4: the replay player's state; play the reel's i-th clip (-1: the last one closed) with the worker held, as X does; skip; freeze the test clock once the clip tick reaches a value. */
  get replay() {
    const t = player.current;
    return { playing: player.playing, tick: player.at, recipe: t ? t.recipe : null, start: t ? t.start : -1, end: t ? t.end : -1, speed: player.speed };
  },
  playClip(i: number, budget?: number) {
    const c = i < 0 ? recorder.lastClip() : (recorder.reel[i] ?? null);
    if (!c || player.playing) return false;
    playReplay(c, { hold: true, budget });
    return true;
  },
  /** S5: the film's state; play it (a scale shrinks its times; false: nothing to show); save it (the file's size and type, and the game seconds and frames it ran); freeze the test clock once it has run so many game seconds; the last saved file's bytes (base64). */
  get film() {
    return { active: film.active, phase: film.phase, index: film.index, saving: film.saving, elapsed: film.elapsed, frames: film.frames, planned: film.planned.total, count: film.planned.clips, played: film.played.slice(), replay: player.playing, held: replayHold, endShown: !$("end").hidden, status: $("film-status").textContent, buttons: [!$("end-film").hidden, !$("end-film-save").hidden], overlay: { ...film.overlay, card: !!film.overlay.card } };
  },
  /** (From the last page as its button does, or in the middle of a match.) */
  playFilm(budgetScale = 1) {
    return front.page === "end" ? filmFromPage(budgetScale) : startFilm(false, budgetScale);
  },
  saveFilm(budgetScale = 1): Promise<FilmResult> {
    // (Its button is on the page of numbers.)
    if (front.page === "end") {
      front.hide();
      $("menu").hidden = true;
      filmPage = false;
    }
    return new Promise((resolve) => {
      filmResolve = resolve;
      if (!startFilm(true, budgetScale)) {
        filmResolve = null;
        resolve({ ok: false, size: 0, type: "", seconds: 0, frames: 0, wallMs: 0, name: "", why: "could not start" });
      }
    });
  },
  skipFilm() {
    film.cancel();
  },
  filmFreezeAt(t: number | null) {
    filmFreezeAt = t;
  },
  filmBlob() {
    const b = lastFilmBlob;
    if (!b) return Promise.resolve(null);
    return b.arrayBuffer().then((buf) => {
      let bin = "";
      const u = new Uint8Array(buf);
      for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return { type: b.type, base64: btoa(bin) };
    });
  },
  /** S5 tests: skip drawing while a clip plays; trim the film's sound by this many ms in a slow slot. */
  skipRender(on: boolean) {
    skipRender = on;
  },
  audioTrim(ms: number) {
    audioTrim = ms;
  },
  /** S5: slow every page frame by a busy wait of this many ms (0: off). */
  slowFrames(ms: number) {
    slowMs = ms;
  },
  /** S5: photo mode on or off (true: whether it is on now), where the free camera is, a step through the clip, a look, and the picture. */
  photo(on: boolean) {
    if (on) enterPhoto();
    else leavePhoto();
    return !!photo;
  },
  get photoState() {
    return photo ? { kind: photo.kind, fov: photo.cam.fov, x: photo.cam.x, y: photo.cam.y, z: photo.cam.z, yaw: photo.cam.yaw, pitch: photo.cam.pitch, tick: player.at, saved: photoSaved, stepHint: !$("photo-step-hint").hidden } : null;
  },
  photoStep(n: number) {
    photoStep(n);
  },
  photoLook(yaw: number, pitch: number) {
    if (!photo) return;
    photo.cam.yaw = yaw;
    photo.cam.pitch = pitch;
  },
  photoMove(x: number, y: number, z: number) {
    if (!photo) return;
    photo.cam.x = x;
    photo.cam.y = y;
    photo.cam.z = z;
  },
  savePhoto() {
    return savePhoto();
  },
  /** The camera as the renderer has it (photo mode puts it back). */
  get camera() {
    const l = renderer.listener();
    return { x: l.x, y: l.y, z: l.z, fx: l.fx, fy: l.fy, fz: l.fz, fov: renderer.fov() };
  },
  skipReplay() {
    player.skip();
  },
  replayFreezeAt(t: number | number[] | null) {
    replayFreezeAt = t === null ? [] : Array.isArray(t) ? t.slice() : [t];
  },
  /** S4: have every replay compare the world before it with the world right after it; the parts that differ (empty: none). */
  replayCheck(on: boolean) {
    replayCheck = on;
    replayDiff = null;
  },
  get replayDiff() {
    return replayDiff;
  },
  /** S4: the end of a match by a blow (waiting for its clip) as it stands. */
  get endFlow() {
    return endFlow ? { tick: endFlow.tick, waitedMs: clock() - endFlow.at, clip: !!endFlow.clip } : null;
  },
  get endShown() {
    return !$("end").hidden;
  },
  get worldHeld() {
    return replayHold;
  },
  /** S3: close the clips still waiting for their frames. */
  flushRecorder() {
    recorder.flush();
  },
  /** S3: the renderer's keyframe now; put one back; and capture, apply and capture again (which parts differ, if any). */
  capture() {
    return renderer.capture();
  },
  apply(k: RenderKeyframe) {
    renderer.apply(k);
  },
  /** S3: the parts whose state now differs from a keyframe (none: the renderer is exactly where it was taken). */
  diff(k: RenderKeyframe) {
    return keyframeDiff(k, renderer.capture());
  },
  roundTrip() {
    const a = renderer.capture();
    renderer.apply(a);
    const parts = keyframeDiff(a, renderer.capture());
    return { equal: parts.length === 0, parts, bytes: a.bytes, tick: a.tick };
  },
  /** Test hook: how long a feat's toast stays (ms), so a slow software-rendered screenshot can catch it. */
  setFeatToastMs(ms: number) {
    featToastMs = ms;
  },
  fakeMoment(m: Partial<import("./moments").Moment>) {
    const full = { atMs: 0, tick: lastFrameTick, x: 0, y: 0, z: 0, kind: "multiKill", team: ME, score: 100, text: "", size: 3, ...m } as import("./moments").Moment;
    feats.observe(full);
  },
  /** The impact cam: what is open, and (tests) a switch to draw it whatever the frame pacer says. */
  get impact() {
    return impactState();
  },
  impactIgnorePacer: setImpactIgnorePacer,
  /** M3: send a match input as the player (the screenshot tools build and buy with it). */
  input(i: unknown) {
    send({ t: "input", input: i as never });
  },
  /** M3: the build wheel. */
  wheel(open: boolean, target = -1) {
    if (open) estate.wheel.open(target);
    else estate.wheel.close();
  },
  toggleNav,
  giveOrder,
  setRoute,
  toggleRepair,
  get matchLog() {
    return matchLog.slice();
  },
  /** 3.2: the register as the page holds it (the marks, the salvo's wait, the guns that may mark now), the chips' words, and the keys' state. */
  get register() {
    return regInfo();
  },
  get chips() {
    return markChips.shown;
  },
  get salvoArmed() {
    return salvoKeys.armed;
  },
  get gangsLine() {
    const el = $("gangs");
    return el.hidden ? "" : el.textContent ?? "";
  },
  get markHintShown() {
    return !markHint.hidden;
  },
  markHere,
  orderSalvo,
  /** Where a mark of yours is on screen (client pixels), or null. */
  markPoint(n: number) {
    const m = regInfo()?.marks.find((k) => k.n === n);
    const p = m ? renderer.project(m.x, m.y + 0.5, m.z) : null;
    const r = canvas.getBoundingClientRect();
    return p ? { x: p.x + r.left, y: p.y + r.top } : null;
  },
  /** Upright figures [id, x, y, z, yaw, phase, team, action, act, unit] and ladders [id, team, state, foot xyz, top xyz, t] of the last frame drawn. */
  get frame() {
    const f = lastApplied;
    return f ? { tick: f.tick, minions: Array.from(f.minions), ladders: Array.from(f.ladders), works: Array.from(f.works) } : null;
  },
  surrender() {
    send({ t: "input", input: { kind: "surrender" } });
  },
  /** Test tools only: a wave of pikemen at a point. */
  spawn(team: 0 | 1, count: number, x: number, z: number, ladder = false) {
    send({ t: "spawn", team, count, x, z, ladder });
  },
  /**
   * 3.4 test tool: cut through a structure. "face" (a keep): its gate-side face and a third of each side, courses 2 to 4;
   * "partial": half of that cut; "outer" (a tower): 45% of course 2 on its outer side. Returns the stones cut.
   */
  cut(structure: number, how: "face" | "partial" | "outer") {
    const s = STRUCTS[structure];
    if (!s) return 0;
    const st = layout.stones;
    let ids: number[] = [];
    if (how === "outer") {
      const target = Math.atan2(-1, -1);
      const w = s.stones.filter((id) => st[id].part === "tower" && st[id].course === 2).map((id) => {
        const a = Math.atan2(st[id].z - s.cz, st[id].x - s.cx) - target;
        return { id, a: Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) };
      });
      w.sort((p, q) => p.a - q.a || p.id - q.id);
      ids = w.slice(0, Math.round(w.length * 0.45)).map((x) => x.id);
    } else {
      // The gate side of castle 0 is z < centre; castle 1 mirrors.
      const side = s.castle === 0 ? 1 : -1;
      ids = s.stones.filter((id) => {
        const x = st[id].x - s.cx, z = (st[id].z - s.cz) * side;
        const c = st[id].course;
        return st[id].part === "keep" && c >= 2 && c <= 4 && (z < -3 || (Math.abs(x) > 3 && z < -5 + 10 / 3));
      });
      if (how === "partial") ids = ids.filter((_, k) => k % 2 === 0);
    }
    send({ t: "dust", ids });
    return ids.length;
  },
  toggleOverview,
  /** Test clock: stop following wall time and step the match this many game seconds (the worker takes 0.2 s a message). */
  advance(seconds: number) {
    send({ t: "manual" });
    for (let t = 0; t < seconds - 1e-9; t += 0.2) send({ t: "advance", seconds: Math.min(0.2, seconds - t) });
  },
  /** M6: the group marks showing now. */
  get groupMarks() {
    return groupMarks.visible;
  },
  get view() {
    return view;
  },
  /** Rendered frames so far (with #fixed, 30 per game second). */
  get frames() {
    return frames;
  },
  /** With #fixed: stop or restart game time. */
  freeze(on: boolean) {
    frozen = on;
  },
  aimAt(emp: number, yaw: number, pitch: number) {
    knocks[emp] = null; // a lay set here is the lay: no jump still coming in on top of it
    aims[emp] = clampAim({ yaw, pitch }, EMP[emp], weaponOf(EMP[emp]));
    wanted[emp] = { ...aims[emp] };
  },
  /** The quality pass test hook (the knock): each slot's lay, shots fired by hand, and where its last shot landed. */
  get knock() {
    return { aims: aims.map((a) => ({ ...a })), shots: [...knockShots], landing: landing.map((l) => (l ? { ...l } : null)), aimHelp };
  },
  select,
  fire,
  /** Point a fixed camera (null: back to the game's own). */
  look(cam: typeof testCamera) {
    testCamera = cam;
  },
  setFov(emp: number, f: number) {
    fov[emp] = f;
  },
  /** After M5: lay a slot's gun on a point in still air (the aim solver the AI uses); false if it cannot reach. */
  /** 3.7 test hook: which guns have their other round to hand, and what each is loaded with. */
  get rounds() {
    return EMP.map((_, i) => ({ has: hasRound(i), now: roundNow(i) }));
  },
  aimAtPoint(emp: number, x: number, y: number, z: number) {
    if (isEngine(EMP[emp].weapon)) {
      // Phase 5: an engine is turned to it; the charge that throws that far is given back.
      const lay = throwAt(EMP[emp], engineFloor(emp), x, y, z);
      if (!lay) return false;
      aims[emp] = { yaw: lay.yaw, pitch: 0 };
      wanted[emp] = { ...aims[emp] };
      return { charge: lay.charge };
    }
    const sol = solveAim(EMP[emp], x, y, z);
    if (!sol) return false;
    knocks[emp] = null;
    aims[emp] = clampAim({ yaw: sol.yaw, pitch: sol.pitch }, EMP[emp], weaponOf(EMP[emp]));
    wanted[emp] = { ...aims[emp] };
    return { charge: sol.charge };
  },
  /** After M5: how far the mortar's spotter looks along the bearing (m). */
  lookAt(emp: number, d: number) {
    lookD[emp] = d;
  },
  /** After M5: hold the mortar's charge at a level (0..1) without a key, or (null) let it go: the shell leaves at that level. */
  holdCharge(level: number | null) {
    const now = clock();
    if (level === null) {
      testHold = false;
      releaseCharge(now);
      return;
    }
    testHold = true;
    testLevel = level;
    charging = { start: now - level * CHARGE_SWEEP * 1000, slot: current, ticks: 0 };
    needle = level;
  },
  /** Phase 5: the second press of a trebuchet, as its stone goes now or (degrees above the level) as given. */
  letGo(deg?: number) {
    if (deg === undefined) return letGoNow(clock());
    send({ t: "input", input: { kind: "loose", emplacement: gid(current), at: (deg * Math.PI) / 180 } });
  },
  /** 5.5: the harpoon's button held down without a key (false: let go), its rope as it is drawn, what you have them do, and where you look. */
  wind(on: boolean) {
    testWind = on;
  },
  get rope() {
    const r = ropeHere();
    return { ...(r ?? { state: LineState.Coiled }), ready: harpoonAt(current) ? readyOf(current) : null, winding: ropeHand.winding, leaning: ropeEye.on, says: clock() < ropeSays.until ? ropeSays.text : "" };
  },
  /** ... and how it swings now. */
  get swing() {
    return swingOf(current);
  },
  get chargeRange() {
    return chargeRange;
  },
  /** After M5: every emplacement's knocked-out state as last reported ([state, ticks left] each). */
  get gunOut() {
    return Array.from(gunOut);
  },
};
