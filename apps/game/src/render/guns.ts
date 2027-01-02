// Procedural models of the Ashwright weapons, one per emplacement: a long gun
// and a chain-shot gun cast in bronze on worn carriages with breeching ropes, a
// squat iron mortar on its bed and a small iron swivel on a post, each with what
// stands beside it (a garland of shot, a powder box with its kegs, a linstock
// with a slow match glowing). Each turns about its pivot (yaw about Y, then
// pitch about the gun's local X) and rolls back on a shot (look round L1). The
// page sets the pose; nothing here makes a physics decision.
//
// A gun is: root (what it stands on, and the props beside it) > tip (the gun
// itself: it tips over on its own when knocked out) > yaw > slide (the carriage
// and barrel, rolling back along the gun's own -Z) > pitch (the barrel).

import * as THREE from "three/webgpu";
import type { CastleLayout, Emplacement, WeaponKind } from "@keepfall/content";
import { HILL_SLOT, LINE_GROUND, SLOTS_PER_CASTLE, WEAPONS, isEngine, isGiant, isBolt, isGreat, isLine, stoneBounds } from "@keepfall/content";
import { Breeching, barrelGeos, batteryGeos, carriageGeos, cyl, glowGeometry, glowMaterial, kegGeometry, makeFinely, merge, mortarBedGeos, platformGeos, propsFor, quoinGeo, towerDeck, yokeGeos, type BarrelSpec } from "./gunModel";
import { GUN_NAMES } from "./castSheet";
import { fineBarrel, fineCarriage, fineSwivel } from "./gunFine";
import { bronzeMaterial, ironMaterial, ropeMaterial, woodMaterial, type GunLook } from "./gunMaterials";
import type { Sky } from "./sky";
import { markInstances, sharedCapacity } from "./instancing";
import { CARRIAGE_DROP, crewSizeFor } from "./crewLogic";
import { BOX_KEGS, RECOIL_BACK, kegCount, kick, newStage, ropeHum, sootOf, stageAgain, stageFeed, stageFire, stageStep, type Kick, type StageState } from "./recoilLogic";

type Geo = THREE.BufferGeometry;

/** What a gun tells its crew (see `Guns.crewInfo`). */
export interface CrewInfo {
  kind: WeaponKind;
  x: number;
  y: number;
  z: number;
  floorY: number;
  yaw: number;
  baseYaw: number;
  pitch: number;
  barrel: number;
  ridden: boolean;
  stage: number;
  slide: number;
  age: number;
  /** Men at its posts (1 or 2). */
  men: number;
  /** 5.5: a springald's, on a wall: where the walk its men stand on ends before them (z in its rest frame; null: nowhere near). */
  edge: number | null;
}

export function newCrewInfo(): CrewInfo {
  return { kind: "longGun", x: 0, y: 0, z: 0, floorY: 0, yaw: 0, baseYaw: 0, pitch: 0, barrel: 1, ridden: false, stage: 1, slide: 0, age: 1e6, men: 2, edge: null };
}

interface Gun {
  em: Emplacement;
  root: THREE.Group;
  /** The gun itself (its carriage, bed or yoke and barrel) over what it stands on (a tower's deck, a platform, a post): it tips over on its own. */
  tip: THREE.Group;
  yaw: THREE.Group;
  /** The carriage and barrel together: they roll back along the gun's -Z on a shot (the mortar's bed thuds down instead). */
  slide: THREE.Group;
  pitch: THREE.Group;
  /** What its metal shows of it: ridden, sooty, hot (gunMaterials.ts). */
  look: GunLook;
  activeTarget: number;
  /** What is drawn of it while somebody else has it, and while it is yours (gunFine.ts; built when you first take it). */
  plain: THREE.Object3D[];
  fine: THREE.Object3D[] | null;
  curYaw: number;
  curPitch: number;
  /** M3: what its model shows ("" for an empty slot). */
  armed: string;
  /**
   * After M5: knocked out. It tips over on its bed, or (its masonry gave
   * way) falls with the stones to the ground below, turning over as it goes.
   */
  out: boolean;
  fell: boolean;
  /** Its fall: height above its pivot's, speed, how far it has turned, and the ground under it. */
  dropY: number;
  dropV: number;
  tumble: number;
  groundY: number;
  /** 5.5: hauled off its bed by a rope: how far from it it has got (m, along x and z) and how fast it goes that way (null: it was not). */
  flung: [number, number, number, number] | null;
  /** The way it tips (a turn about the vertical, picked from its id). */
  tipYaw: number;
  // --- look round L1 ---
  /** Its reload stage and the age of its last shot. */
  st: StageState;
  /** Kegs standing in its powder box (0 to 4). */
  kegs: number;
  /** The kick applied now (metres back, metres down, radians of barrel). */
  back: number;
  down: number;
  pitchKick: number;
  /** The world y the crew and the props stand on (null: an empty slot). */
  floorY: number | null;
  /** 5.5: where the walk ends before a springald's men (CrewInfo.edge), and how far before its middle the wall does. */
  edge: number | null;
  end: number | null;
  rope: Breeching | null;
  quoin: THREE.Mesh | null;
  quoinAt: { bedTop: number; s: number; r: number } | null;
  /** Where the kegs stand and the match burns, in the gun's root frame. */
  kegPos: THREE.Vector3[];
  matchPos: THREE.Vector3 | null;
  /** The same in the world (refreshed when the root moves). */
  matchWorld: THREE.Vector3;
  phase: number;
}

/** 5.5: a gun that a rope has off its bed leaves it so fast, out and up (m/s). */
const HAULED = { out: 6.4, up: 3.1 } as const;

/** One gun's share of a keyframe. */
export interface GunState {
  armed: string;
  out: boolean;
  fell: boolean;
  dropY: number;
  dropV: number;
  tumble: number;
  groundY: number;
  flung?: [number, number, number, number] | null;
  yaw: number;
  pitch: number;
  /** Reload stage, the reload's length in ticks, the stage the last feed gave, the seconds since the last shot (L1). */
  stage: number;
  full: number;
  fed: number;
  age: number;
  /** Kegs in its powder box. */
  kegs: number;
  /** The shots it has fired, and how hot they have made it. */
  shots: number;
  heat: number;
}

/**
 * Height of the masonry top under a point (wall walk or ground), and of the
 * masonry ring around it (a tower top, which is hollow inside).
 */
function supportHeight(layout: CastleLayout, x: number, y: number, z: number): { under: number; ring: number } {
  let under = 0;
  let ring = 0;
  const R = layout.wedge.rOut + 0.6;
  // The castle on the gun's own side of the field (the enemy's guns stand on the enemy's walls).
  const castle = z < (layout.castleZ[0] + layout.castleZ[1]) / 2 ? 1 : 0;
  for (const s of layout.stones) {
    // M3: the plots' buildings are not what a gun stands on.
    if (s.castle !== castle || s.material !== "stone" || s.part === "merlon" || s.plot !== undefined) continue;
    const b = stoneBounds(s, layout.wedge);
    const top = b[4];
    if (top > y + 0.05) continue;
    // Generous margin: a gun may overhang the wall face a little.
    if (x >= b[0] - 0.6 && x <= b[3] + 0.6 && z >= b[2] - 0.6 && z <= b[5] + 0.6) under = Math.max(under, top);
    if (s.shape === "wedge" && Math.hypot(s.x - x, s.z - z) < R) ring = Math.max(ring, top);
  }
  return { under, ring };
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _zero = new THREE.Vector3(0, 0, 0);
const _id = new THREE.Quaternion();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

export class Guns {
  readonly root = new THREE.Group();
  /** How many guns are shown (the rest are another mode's). */
  showN = Infinity;
  private guns: Gun[] = [];
  private wood: THREE.MeshStandardNodeMaterial;
  private rope: THREE.MeshStandardNodeMaterial;
  private glowMat: THREE.MeshBasicNodeMaterial;
  /**
   * One iron and one bronze for every gun (a material per gun compiled its own
   * programs at load: about 60 of them). What only one gun has is read off each
   * mesh (`userData.gunLook`) as it is drawn.
   */
  private iron: THREE.MeshStandardNodeMaterial;
  private bronze: THREE.MeshStandardNodeMaterial;
  /** Every gun's four kegs in one instanced mesh (a hidden keg is scaled to nothing), and every match's glow in another. */
  private kegMesh: THREE.InstancedMesh | null = null;
  private glowMesh: THREE.InstancedMesh | null = null;
  private k: Kick = { back: 0, down: 0, pitch: 0 };
  /** How many sides the barrel you sit behind is turned with, and every other; and whether what is small (straps, bolts, a pile of shot) throws a shadow. */
  private sides = { yours: 36, others: 18 };
  private smallShadows = true;

  constructor(noise: THREE.Texture, sky: Sky) {
    this.root.name = "guns";
    this.wood = woodMaterial(noise);
    this.rope = ropeMaterial(noise);
    this.glowMat = glowMaterial();
    this.iron = ironMaterial(noise, sky);
    this.bronze = bronzeMaterial(noise, sky);
  }

  /** How finely guns are made, by the renderer's tier: `fine` on every tier but the lowest. (Those that stand keep their shape till they are built again.) */
  setDetail(fine: boolean) {
    this.sides = fine ? { yours: 36, others: 18 } : { yours: 20, others: 12 };
    makeFinely(fine);
    this.smallShadows = fine;
    this.root.traverse((o) => {
      if (o.userData.small) o.castShadow = fine;
    });
  }

  build(layout: CastleLayout, emplacements: Emplacement[]) {
    for (const g of this.guns) {
      this.root.remove(g.root);
      g.rope?.dispose();
      g.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    for (const im of [this.kegMesh, this.glowMesh]) {
      if (!im) continue;
      this.root.remove(im);
      im.geometry.dispose();
      im.dispose();
    }
    this.guns = [];
    this.layout = layout;
    for (const em of emplacements) {
      const root = new THREE.Group();
      root.name = `gun-${em.id}-${em.weapon}`;
      root.position.set(em.x, em.y, em.z);
      const tip = new THREE.Group();
      const yaw = new THREE.Group();
      const slide = new THREE.Group();
      const pitch = new THREE.Group();
      root.add(tip);
      tip.add(yaw);
      yaw.add(slide);
      slide.add(pitch);
      const gun: Gun = {
        em: { ...em },
        root,
        tip,
        yaw,
        slide,
        pitch,
        look: new THREE.Vector3(),
        activeTarget: 0,
        plain: [],
        fine: null,
        curYaw: em.baseYaw,
        curPitch: 0,
        armed: "",
        out: false,
        fell: false,
        dropY: 0,
        dropV: 0,
        tumble: 0,
        groundY: 0,
        flung: null,
        tipYaw: (em.id * 2.399) % (Math.PI * 2),
        st: newStage(),
        kegs: BOX_KEGS,
        back: 0,
        down: 0,
        pitchKick: 0,
        floorY: null,
        edge: null,
        end: null,
        rope: null,
        quoin: null,
        quoinAt: null,
        kegPos: [],
        matchPos: null,
        matchWorld: new THREE.Vector3(),
        phase: (em.id * 1.7) % 6.28,
      };
      this.guns.push(gun);
      this.root.add(root);
    }
    const n = Math.max(1, this.guns.length);
    this.kegMesh = new THREE.InstancedMesh(kegGeometry(), this.wood, n * BOX_KEGS);
    this.kegMesh.name = "gun-kegs";
    this.kegMesh.frustumCulled = false;
    // Thumb-high kegs packed in a box: their shadows would never be seen.
    this.kegMesh.castShadow = false;
    this.kegMesh.receiveShadow = true;
    // Room past one uniform block, so it shares the crews' match glow program (see instancing.ts).
    this.glowMesh = new THREE.InstancedMesh(glowGeometry(), this.glowMat, sharedCapacity(n));
    this.glowMesh.count = n;
    this.glowMesh.name = "gun-match-glow";
    this.glowMesh.frustumCulled = false;
    this.glowMesh.renderOrder = 3;
    for (let i = 0; i < n * BOX_KEGS; i++) this.kegMesh.setMatrixAt(i, _m.compose(_zero, _id, _zero));
    for (let i = 0; i < n; i++) this.glowMesh.setMatrixAt(i, _m.compose(_zero, _id, _zero));
    this.root.add(this.kegMesh, this.glowMesh);
    for (const g of this.guns) {
      this.mount(g, g.em);
      this.setPose(g.em.id, g.em.baseYaw, kindRestPitch(g.em.weapon), false);
    }
    this.placeInstances();
  }

  private layout: CastleLayout | null = null;
  /** The ground's height, for an engine that stands on it (the renderer sets it). */
  groundAt: ((x: number, z: number) => number) | null = null;
  /** What the guns are made of, for the engines (engines.ts). */
  get mats(): { wood: THREE.Material; iron: THREE.Material; rope: THREE.Material } {
    return { wood: this.wood, iron: this.iron, rope: this.rope };
  }
  /** Every slot as it is armed now, with the floor it stands on: for the engines among them. */
  slots(): Array<{ id: number; weapon: WeaponKind; empty?: boolean; x: number; y: number; z: number; baseYaw: number; floor: number; end: number | null }> {
    return this.guns.map((g) => ({ id: g.em.id, weapon: g.em.weapon, empty: g.em.empty, x: g.em.x, y: g.em.y, z: g.em.z, baseYaw: g.em.baseYaw, floor: g.floorY ?? 0, end: g.end }));
  }
  /** What a slot is armed with (null: nothing). */
  kindOf(i: number): WeaponKind | null {
    const g = this.find(i);
    return g && g.armed !== "" ? g.em.weapon : null;
  }
  isOut(i: number): boolean {
    return this.find(i)?.out === true;
  }

  private mesh(parent: THREE.Object3D, geos: Geo[], mat: THREE.Material, gun?: Gun, small = false): THREE.Mesh | null {
    const g = merge(geos);
    if (!g) return null;
    const m = new THREE.Mesh(g, mat);
    if (gun) m.userData.gunLook = gun.look;
    m.userData.small = small;
    m.castShadow = !small || this.smallShadows;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  /** Build (or take down) a gun's model for what its slot holds now: nothing in an empty slot (M3). */
  private mount(g: Gun, em: Emplacement) {
    const keep = new Set<THREE.Object3D>([g.tip, g.yaw, g.slide, g.pitch]);
    for (const group of [g.root, g.tip, g.yaw, g.slide, g.pitch]) {
      for (const child of [...group.children]) {
        if (keep.has(child)) continue;
        group.remove(child);
        child.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      }
    }
    g.rope?.dispose();
    g.rope = null;
    g.plain = [];
    g.fine = null;
    g.quoin = null;
    g.quoinAt = null;
    g.kegPos = [];
    g.matchPos = null;
    g.floorY = g.edge = g.end = null;
    g.em = { ...em };
    g.armed = em.empty ? "" : `${em.weapon}`;
    g.root.name = `gun-${em.id}-${em.empty ? "empty" : em.weapon}`;
    // A new gun in the slot: loaded, run out, at rest.
    g.st = newStage();
    g.back = 0;
    g.down = 0;
    g.pitchKick = 0;
    g.slide.position.set(0, 0, 0);
    g.pitch.position.set(0, 0, 0);
    if (em.empty || !this.layout) return;
    const layout = this.layout;
    const sup = supportHeight(layout, em.x, em.y, em.z);
    // (5.4: a giant is no gun; the page does not even ask.)
    if (isGiant(em.weapon)) return;
    if (isEngine(em.weapon)) {
      // Phase 5: engines.ts draws it; its crew and its reload are kept here with the guns'. (On a tower: the deck it stands on.)
      if (sup.ring - sup.under > 1.5) {
        this.mesh(g.root, towerDeck(layout.wedge.rIn + 0.05).map((p) => p.rotateY(em.baseYaw).translate(0, sup.ring - em.y, 0)), this.wood);
        g.floorY = sup.ring;
      } else g.floorY = this.groundAt ? this.groundAt(em.x, em.z) : 0;
      g.root.updateWorldMatrix(true, false);
      return;
    }
    if (isBolt(em.weapon) || isLine(em.weapon)) {
      // 5.5: springs.ts draws them; how they are laid and wound is kept here with the guns'. (On a tower: the deck it stands on.)
      if (sup.ring - sup.under > 1.5) {
        this.mesh(g.root, towerDeck(layout.wedge.rIn + 0.05).map((p) => p.rotateY(em.baseYaw).translate(0, sup.ring - em.y, 0)), this.wood);
        g.floorY = sup.ring;
      } else g.floorY = isLine(em.weapon) && this.groundAt ? this.groundAt(em.x, em.z) : sup.under;
      // (A harpoon is as high as it is over the ground it stands on, whatever that is.)
      if (isLine(em.weapon)) g.root.position.y = g.em.y = g.floorY + LINE_GROUND.up;
      else {
        g.end = this.wallEnd(em);
        g.edge = g.end === null ? null : -1.36;
      }
      g.root.updateWorldMatrix(true, false);
      return;
    }
    if (isGreat(em.weapon)) {
      // 5.9: greatGun.ts draws it, whoever's it is; how it is laid and when it last fired are kept here with the guns'.
      g.floorY = this.groundAt ? this.groundAt(em.x, em.z) : 0;
      g.root.updateWorldMatrix(true, false);
      return;
    }
    let floor = sup.under;
    // 5.2: a gun out on open ground (the hill's): the ground is its floor.
    if (floor <= 0 && em.y > 3 && this.groundAt) floor = this.groundAt(em.x, em.z);
    const rootWood: Geo[] = [];
    const rootIron: Geo[] = [];
    if (sup.ring - sup.under > 1.5) {
      // Inside a tower: a timber deck across the top of the ring.
      floor = sup.ring;
      for (const p of towerDeck(layout.wedge.rIn + 0.05)) {
        p.rotateY(em.baseYaw);
        p.translate(0, floor - em.y, 0);
        rootWood.push(p);
      }
    }
    const drop = Math.max(0.3, em.y - floor);
    g.floorY = em.y - drop;
    this.model(g, em.weapon, em.barrel, drop, rootWood, rootIron);
    // What stands beside it, on the floor, turned with the gun's rest aim (it does not turn when the gun does).
    const props = propsFor(em.weapon);
    const place = (geos: Geo[], into: Geo[]) => {
      for (const p of geos) {
        p.rotateY(em.baseYaw);
        p.translate(0, -drop, 0);
        into.push(p);
      }
    };
    place(props.wood, rootWood);
    place(props.iron, rootIron);
    g.kegPos = props.kegs.map((v) => v.clone().applyAxisAngle(Y_AXIS, em.baseYaw).setY(-drop + v.y));
    if (props.match) g.matchPos = props.match.clone().applyAxisAngle(Y_AXIS, em.baseYaw).setY(-drop + props.match.y);
    this.mesh(g.root, rootWood, this.wood);
    this.mesh(g.root, rootIron, this.iron, g, true);
    g.root.updateWorldMatrix(true, false);
    if (g.matchPos) g.matchWorld.copy(g.matchPos).applyMatrix4(g.root.matrixWorld);
    this.applyKick(g, true);
    this.dress(g);
  }

  /** How far in front of a gun's middle the masonry under it ends (m), or null if it goes on past the gun's platform (a tower's top). */
  private wallEnd(em: Emplacement): number | null {
    const layout = this.layout!;
    const dx = Math.sin(em.baseYaw), dz = Math.cos(em.baseYaw);
    let end = -Infinity;
    for (const s of layout.stones) {
      if (s.castle !== (em.z < (layout.castleZ[0] + layout.castleZ[1]) / 2 ? 1 : 0) || s.part !== "wall" || Math.abs(s.x - em.x) > 3 || Math.abs(s.z - em.z) > 3) continue;
      const b = stoneBounds(s, layout.wedge);
      if (b[4] > em.y || b[4] < em.y - 4) continue;
      const mx = (b[0] + b[3]) / 2 - em.x, mz = (b[2] + b[5]) / 2 - em.z;
      if (Math.abs(mx * dz - mz * dx) > 1.2) continue;
      end = Math.max(end, mx * dx + mz * dz + (Math.abs(dx) * (b[3] - b[0]) + Math.abs(dz) * (b[5] - b[2])) / 2);
    }
    return Number.isFinite(end) ? end : null;
  }

  /** The gun's model: carriage or bed or post, and the barrel. */
  private model(g: Gun, kind: WeaponKind, len: number, drop: number, rootWood: Geo[], rootIron: Geo[]) {
    const { yaw, slide, pitch } = g;
    if (kind === "longGun" || kind === "chainShot") {
      const chain = kind === "chainShot", spec = barrelSpec(chain, len);
      // Carriage: cheeks, transoms, axletrees and four trucks, below the trunnions.
      const ch = Math.min(drop, CARRIAGE_DROP);
      const car = carriageGeos(ch, chain, spec.z0);
      g.plain = [this.mesh(pitch, barrelGeos(spec, "gun", this.sides.others), this.bronze, g)!, this.mesh(slide, car.wood, this.wood)!, this.mesh(slide, car.iron, this.iron, g, true)!];
      const q = new THREE.Mesh(quoinGeo(), this.wood);
      q.castShadow = true;
      q.receiveShadow = true;
      slide.add(q);
      g.quoin = q;
      g.quoinAt = { bedTop: car.bedTop, s: car.quoinS, r: spec.r0 * 0.9 };
      g.rope = new Breeching(car.bolts, RECOIL_BACK[kind], -ch, this.rope);
      g.rope.mesh.castShadow = false;
      yaw.add(g.rope.mesh);
      if (drop > ch + 0.05) {
        // A timber platform makes up the rest of the height to the wall walk, carried on struts where it stands out past the wall.
        // (5.2: on a hill the platform lies on the turf, and the baskets stand round it: hillTops.ts.)
        const hill = g.em.id % SLOTS_PER_CASTLE === HILL_SLOT, end = this.wallEnd(g.em), deck = platformGeos(drop - ch, end), front = hill ? { wood: [], iron: [] } : batteryGeos(drop - ch, end);
        for (const [geos, into] of [[deck.wood, rootWood], [deck.iron, rootIron], [front.wood, rootWood], [front.iron, rootIron]] as const) {
          for (const p of geos) {
            p.rotateY(g.em.baseYaw);
            p.translate(0, -ch, 0);
            into.push(p);
          }
        }
      }
    } else if (kind === "mortar") {
      // Squat, wide bore; the bed sits under the trunnions.
      const spec: BarrelSpec = { r0: 0.42, r1: 0.4, z0: -0.35, z1: len, flare: 1.12 };
      this.mesh(pitch, barrelGeos(spec, "mortar", this.sides.others), this.iron, g);
      const bed = mortarBedGeos(drop);
      this.mesh(slide, bed.wood, this.wood);
      this.mesh(slide, bed.iron, this.iron, g, true);
    } else {
      // Swivel gun: a short cast barrel in an iron yoke on a wooden post, tiller at the back.
      const tiller = new THREE.BoxGeometry(0.035, 0.035, 0.6);
      tiller.translate(0, 0, -0.72);
      g.plain = [this.mesh(pitch, [...barrelGeos(swivelSpec(len), "swivel", this.sides.others), tiller], this.iron, g)!, this.mesh(yaw, yokeGeos(), this.iron, g, true)!];
      rootWood.push(cyl(0.13, 0.1, drop - 0.22, 8, 0, -0.22 - (drop - 0.22) / 2, 0));
    }
  }

  /** M3: what each slot holds now (a gun bought for an empty slot appears; nothing else changes). */
  arm(emplacements: Emplacement[]) {
    let changed = false;
    for (const em of emplacements) {
      const g = this.guns.find((x) => x.em.id === em.id);
      if (!g) continue;
      const want = em.empty ? "" : `${em.weapon}`;
      if (want !== g.armed) {
        this.mount(g, em);
        this.setPose(g.em.id, g.curYaw, g.curPitch, g.activeTarget > 0);
        changed = true;
      }
    }
    if (changed) this.placeInstances();
  }

  private find(i: number): Gun | undefined {
    return this.guns.find((x) => x.em.id === i) ?? this.guns[i];
  }

  setPose(i: number, yaw: number, pitch: number, active: boolean) {
    const g = this.find(i);
    if (!g) return;
    g.curYaw = yaw;
    g.curPitch = pitch;
    g.yaw.rotation.set(0, yaw, 0);
    this.applyPitch(g);
    if ((g.activeTarget > 0) === active) return;
    g.activeTarget = active ? 1 : 0;
    this.dress(g);
  }

  /** The gun you take is drawn finely while it is yours, and as the others are when you leave it (a mortar's gunner never sees it: it has the one model). */
  private dress(g: Gun) {
    const yours = g.activeTarget > 0 && g.armed !== "" && g.plain.length > 0;
    if (yours) g.fine ??= this.finest(g);
    for (const o of g.plain) o.visible = !yours;
    for (const o of g.fine ?? []) o.visible = yours;
  }

  private finest(g: Gun): THREE.Object3D[] {
    const { weapon: kind, barrel, id } = g.em, { pitch, slide, yaw } = g;
    if (kind === "swivel") {
      const F = fineSwivel(swivelSpec(barrel));
      return [this.mesh(pitch, F.iron, this.iron, g)!, this.mesh(pitch, F.wood, this.wood)!, this.mesh(yaw, F.yoke, this.iron, g, true)!];
    }
    const chain = kind === "chainShot", spec = barrelSpec(chain, barrel), car = fineCarriage(Math.min(g.em.y - g.floorY!, CARRIAGE_DROP), chain, spec.r0, spec.z0);
    return [this.mesh(pitch, fineBarrel(spec, chain, id % GUN_NAMES.length, this.sides.yours), this.bronze, g)!, this.mesh(slide, car.wood, this.wood)!, this.mesh(slide, car.iron, this.iron, g, true)!];
  }

  /** Rotating about local X by -pitch lifts the barrel (+Z) towards +Y; a shot's kick adds to it; the quoin follows the breech. */
  private applyPitch(g: Gun) {
    g.pitch.rotation.set(-(g.curPitch + g.pitchKick), 0, 0);
    const q = g.quoin, at = g.quoinAt;
    if (q && at) {
      const p = g.curPitch;
      const under = at.s * Math.sin(p) - at.r * Math.cos(p);
      q.position.set(0, at.bedTop, at.s * Math.cos(p));
      q.scale.y = Math.max(0.01, under - at.bedTop);
    }
  }

  /** Lay the kick of the gun's last shot on its parts: the carriage back (the ropes follow) and its barrel jumping in it, the mortar's bed down, the swivel's barrel along its axis. */
  private applyKick(g: Gun, force = false) {
    if (g.armed === "") return;
    const k = kick(g.em.weapon, g.st.age, g.st.stage, this.k);
    if (g.em.weapon === "longGun" || g.em.weapon === "chainShot") {
      if (force || Math.abs(k.back - g.back) > 1e-5 || Math.abs(k.pitch - g.pitchKick) > 1e-5) {
        g.back = k.back;
        g.slide.position.z = -k.back;
        g.pitchKick = k.pitch;
        this.applyPitch(g);
      }
      g.rope?.update(k.back, ropeHum(g.em.weapon, g.st.age));
    } else if (g.em.weapon === "bombard" || isBolt(g.em.weapon) || isLine(g.em.weapon)) {
      // (Drawn by themselves: greatGun.ts, springs.ts.)
      g.back = k.back;
      g.pitchKick = k.pitch;
    } else if (g.em.weapon === "mortar") {
      if (force || Math.abs(k.down - g.down) > 1e-5 || Math.abs(k.pitch - g.pitchKick) > 1e-5) {
        g.down = k.down;
        g.pitchKick = k.pitch;
        g.slide.position.y = -k.down;
        this.applyPitch(g);
      }
    } else if (force || Math.abs(k.back - g.back) > 1e-5) {
      g.back = k.back;
      g.pitch.position.z = -k.back;
    }
  }

  // --- the shot, the reload and the box ---------------------------------------------------------

  /** A Muzzle event: the gun fires (its kick begins, its reload stage starts over). Says what fired and whether it is the one you ride. */
  fire(i: number): { kind: WeaponKind; active: boolean } | null {
    const g = this.find(i);
    if (!g || g.armed === "") return null;
    stageFire(g.st, WEAPONS[g.em.weapon].reload);
    this.applyKick(g);
    return { kind: g.em.weapon, active: g.activeTarget > 0 };
  }

  /** Another battle: every gun is cold, and scoured. */
  scour() {
    for (const g of this.guns) g.st.shots = g.st.heat = 0;
  }

  /** The page's reload array: ticks left per match emplacement id. A gun with ticks left has begun its reload. */
  setReloads(left: ArrayLike<number>) {
    for (const g of this.guns) {
      if (g.armed === "") continue;
      const v = left[g.em.id];
      if (v === undefined) continue;
      stageFeed(g.st, v);
    }
  }

  /** The ready box beside a gun holds this many charges of this capacity: kegs show 0 for none, else the share rounded up (at most four). */
  setReadyBox(i: number, charges: number, capacity: number) {
    const g = this.find(i);
    if (!g) return;
    const n = kegCount(charges, capacity);
    if (n === g.kegs) return;
    g.kegs = n;
    this.placeInstances();
  }

  /** Reload stage of a gun, 0 just fired to 1 loaded (1 for a gun that never fired or an empty slot). */
  stage(i: number): number {
    const g = this.find(i);
    return g && g.armed !== "" ? g.st.stage : 1;
  }

  /** How far the gun has rolled back now, in metres (the mortar: how far its bed has dropped; the swivel: its barrel along its axis). */
  slide(i: number): number {
    const g = this.find(i);
    if (!g || g.armed === "") return 0;
    return g.em.weapon === "mortar" ? g.down : g.back;
  }

  /** Seconds since the gun's last shot on the renderer clock (1e6 for a gun that never fired, or an empty slot). */
  shotAge(i: number): number {
    const g = this.find(i);
    return g && g.armed !== "" ? g.st.age : 1e6;
  }

  /**
   * What its crew needs (look round L1): false when no crew stands there (an empty slot, a gun not shown now, no man at
   * its posts: `reported` is the household's count, below 0 for the Practice range's two). Else fills the gun's weapon, where its pivot is, the world y of its floor, which way it
   * points and its rest aim, the barrel's length from the pivot, whether it is the one you ride, and its stage, slide
   * and shot age.
   */
  crewInfo(i: number, o: CrewInfo, reported = -1): boolean {
    const g = this.find(i);
    const men = g ? crewSizeFor(g.armed, reported, g.root.visible) : 0;
    if (!g || men === 0 || g.floorY === null || g.armed === "bombard") return false;
    o.men = men;
    o.kind = g.em.weapon;
    o.x = g.em.x;
    o.y = g.em.y;
    o.z = g.em.z;
    o.floorY = g.floorY;
    o.yaw = g.curYaw;
    o.baseYaw = g.em.baseYaw;
    o.pitch = g.curPitch;
    o.barrel = g.em.barrel;
    o.ridden = g.activeTarget > 0;
    o.stage = g.st.stage;
    o.slide = g.em.weapon === "mortar" ? g.down : g.back;
    o.age = g.st.age;
    o.edge = g.edge;
    return true;
  }

  /** Which way a gun points now (rad), how far it has rolled back (m), whether it is the one you ride and whether it is knocked out: for the great gun (greatGun.ts). */
  poseOf(i: number): { yaw: number; pitch: number; back: number; ridden: boolean; out: boolean; fell: boolean; root: THREE.Object3D; tip: THREE.Object3D } | null {
    const g = this.find(i);
    return g ? { yaw: g.curYaw, pitch: g.curPitch + g.pitchKick, back: g.back, ridden: g.activeTarget > 0, out: g.out, fell: g.fell, root: g.root, tip: g.tip } : null;
  }

  /** 5.5: a harpoon's rope is home: its reload begins now, and not when it was shot. */
  again(i: number) {
    const g = this.find(i);
    if (g && g.armed !== "") stageAgain(g.st, WEAPONS[g.em.weapon].reload);
  }

  /** How many guns (slots) there are. */
  count(): number {
    return this.guns.length;
  }

  /** The match id of the gun in slot k. */
  idAt(k: number): number {
    return this.guns[k].em.id;
  }

  /** The world y the crew and the props stand on; null for an empty slot. */
  floor(i: number): number | null {
    const g = this.find(i);
    return g ? g.floorY : null;
  }

  /** Write every gun's kegs into the instanced mesh (and the world places of the matches): after a gun moves, appears, or is shown or hidden. */
  private placeInstances() {
    const km = this.kegMesh;
    if (!km) return;
    this.guns.forEach((g, gi) => {
      const show = g.root.visible && g.armed !== "";
      if (show) g.root.updateWorldMatrix(true, false);
      if (show) g.root.getWorldQuaternion(_q);
      for (let k = 0; k < BOX_KEGS; k++) {
        if (show && k < g.kegs && k < g.kegPos.length) km.setMatrixAt(gi * BOX_KEGS + k, _m.compose(_p.copy(g.kegPos[k]).applyMatrix4(g.root.matrixWorld), _q, _one));
        else km.setMatrixAt(gi * BOX_KEGS + k, _m.compose(_zero, _id, _zero));
      }
      if (show && g.matchPos) g.matchWorld.copy(g.matchPos).applyMatrix4(g.root.matrixWorld);
    });
    km.instanceMatrix.needsUpdate = true;
  }

  /**
   * After M5: a gun knocked out (or back). `fell`: its masonry gave
   * way, so it falls to `groundY`; otherwise it tips over on its bed. `to` (5.5): a rope has it off its bed, and it
   * goes over the parapet towards there, and down into the field. Back: it stands as
   * it was at once (its crew has put it back).
   */
  setOut(i: number, out: boolean, fell: boolean, groundY: number, to: { x: number; z: number } | null = null) {
    const g = this.guns.find((x) => x.em.id === i);
    if (!g || g.out === out) return;
    g.out = out;
    g.fell = out && (fell || !!to);
    g.dropY = 0;
    g.dropV = 0;
    g.flung = null;
    if (out && to) {
      const x = to.x - g.em.x, z = to.z - g.em.z, d = Math.hypot(x, z) || 1;
      g.flung = [0, 0, (x / d) * HAULED.out, (z / d) * HAULED.out];
      g.dropV = HAULED.up;
      // (Over its own wheels, the way it is pulled.)
      g.tipYaw = Math.atan2(-x, z);
    }
    g.tumble = 0;
    g.groundY = groundY;
    if (g.rope) g.rope.mesh.visible = !out;
    if (!out) {
      g.root.position.set(g.em.x, g.em.y, g.em.z);
      g.root.rotation.set(0, 0, 0);
      g.tip.position.set(0, 0, 0);
      g.tip.rotation.set(0, 0, 0);
      this.placeInstances();
    }
  }

  /** Keyframe (S3): per gun, what it holds, whether it is out or fell, how far its fall has gone, where it points, its reload and its box. */
  captureState(): GunState[] {
    return this.guns.map((g) => ({
      armed: g.armed,
      out: g.out,
      fell: g.fell,
      dropY: g.dropY,
      dropV: g.dropV,
      tumble: g.tumble,
      groundY: g.groundY,
      flung: g.flung ? [...g.flung] : null,
      yaw: g.curYaw,
      pitch: g.curPitch,
      stage: g.st.stage,
      full: g.st.full,
      fed: g.st.fed,
      age: g.st.age,
      kegs: g.kegs,
      shots: g.st.shots,
      heat: g.st.heat,
    }));
  }

  /** Keyframe (S3): put every gun as captured, a fall standing where it had got to (not replayed). */
  restoreState(states: GunState[]) {
    states.forEach((st, i) => {
      const g = this.guns[i];
      if (!g) return;
      if (st.armed !== g.armed) this.mount(g, st.armed === "" ? { ...g.em, empty: true } : { ...g.em, empty: false, weapon: st.armed as WeaponKind });
      g.out = st.out;
      g.fell = st.fell;
      g.dropY = st.dropY;
      g.dropV = st.dropV;
      g.tumble = st.tumble;
      g.groundY = st.groundY;
      g.flung = st.flung ? [...st.flung] : null;
      g.kegs = st.kegs ?? BOX_KEGS;
      g.st.stage = st.stage ?? 1;
      g.st.full = st.full ?? 1;
      g.st.fed = st.fed ?? -1;
      g.st.age = st.age ?? 1e6;
      g.st.shots = st.shots ?? 0;
      g.st.heat = st.heat ?? 0;
      if (g.rope) g.rope.mesh.visible = !g.out;
      // Upright again, then (if out) where its fall had got to.
      g.root.position.set(g.em.x, g.em.y, g.em.z);
      g.root.rotation.set(0, 0, 0);
      g.tip.position.set(0, 0, 0);
      g.tip.rotation.set(0, 0, 0);
      if (g.out) this.animateOut(g, 0);
      this.setPose(g.em.id, st.yaw, st.pitch, g.activeTarget > 0);
      this.applyKick(g, true);
    });
    this.placeInstances();
  }

  /** Show the first n guns (the rest belong to a castle that has none in this mode). */
  setShown(n: number) {
    this.guns.forEach((g, i) => (g.root.visible = i < n));
    this.placeInstances();
  }

  /** World position of an emplacement's muzzle at its current pose, and the barrel direction. */
  muzzle(i: number, out: THREE.Vector3, dir: THREE.Vector3): boolean {
    const g = this.find(i);
    if (!g) return false;
    const cp = Math.cos(g.curPitch);
    dir.set(Math.sin(g.curYaw) * cp, Math.sin(g.curPitch), Math.cos(g.curYaw) * cp);
    out.set(g.em.x, g.em.y, g.em.z).addScaledVector(dir, g.em.barrel);
    return true;
  }

  /** A frame: `dt` seconds of the renderer's own clock (slow motion slows it), `now` that clock, and the camera's turn (the matches' glows face it). */
  update(dt: number, now = 0, camQuat?: THREE.Quaternion) {
    const k = 1 - Math.exp(-dt * 6);
    let moved = false;
    for (const g of this.guns) {
      stageStep(g.st, dt);
      g.look.set(g.look.x + (g.activeTarget - g.look.x) * k, sootOf(g.st.shots), g.st.heat);
      this.applyKick(g);
      if (g.out) {
        this.animateOut(g, dt);
        if (g.fell) moved = true;
      }
    }
    if (moved) this.placeInstances();
    const gm = this.glowMesh;
    if (gm) {
      this.guns.forEach((g, gi) => {
        const on = g.matchPos !== null && g.armed !== "" && g.root.visible && !g.out;
        if (!on) {
          gm.setMatrixAt(gi, _m.compose(_zero, _id, _zero));
          return;
        }
        // A slow match flickers: a few slow waves and a quick one, by the renderer's clock.
        const f = 0.9 + 0.12 * Math.sin(now * 7.3 + g.phase) + 0.08 * Math.sin(now * 19.1 + g.phase * 2.1) + 0.05 * Math.sin(now * 41 + g.phase * 3.7);
        gm.setMatrixAt(gi, _m.compose(g.matchWorld, camQuat ?? _id, _s.setScalar(f)));
      });
      markInstances(gm);
    }
  }

  /**
   * A knocked-out gun: tipping over on its bed (what it stands on stays put:
   * a tower's deck, a wall gun's platform, a swivel's post, and the props beside it), or falling with
   * its masonry, all of it, and coming to rest on the ground.
   */
  private animateOut(g: Gun, dt: number) {
    const em = g.em;
    // Tip about a horizontal axis turned by tipYaw.
    const ax = Math.cos(g.tipYaw), az = Math.sin(g.tipYaw);
    if (g.flung) {
      const F = g.flung, x = em.x + F[0], z = em.z + F[1], floor = (this.groundAt ? this.groundAt(x, z) : g.groundY) + 0.3 - em.y;
      if (g.dropY > floor || g.dropV > 0) {
        g.dropV -= 9.81 * dt;
        g.dropY = Math.max(floor, g.dropY + g.dropV * dt);
        F[0] += F[2] * dt;
        F[1] += F[3] * dt;
        g.tumble = Math.min(Math.PI * 1.08, g.tumble + dt * 2.1);
      }
      g.root.position.set(em.x + F[0], em.y + g.dropY, em.z + F[1]);
      g.root.rotation.set(ax * g.tumble, 0, az * g.tumble);
    } else if (g.fell) {
      const floor = g.groundY + 0.35 - em.y;
      if (g.dropY > floor) {
        g.dropV -= 9.81 * dt;
        g.dropY = Math.max(floor, g.dropY + g.dropV * dt);
        g.tumble = Math.min(Math.PI * 0.62, g.tumble + dt * 2.2);
      }
      g.root.position.set(em.x, em.y + g.dropY, em.z);
      g.root.rotation.set(ax * g.tumble, 0, az * g.tumble);
    } else {
      // Over on its side, a little lower: smashed, its crew gone.
      g.dropY += (-0.3 - g.dropY) * Math.min(1, dt * 5);
      g.tumble += (Math.PI * 0.42 - g.tumble) * Math.min(1, dt * 6);
      g.tip.position.set(0, g.dropY, 0);
      g.tip.rotation.set(ax * g.tumble, 0, az * g.tumble);
    }
  }

  dispose() {
    for (const g of this.guns) {
      g.rope?.dispose();
      g.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    for (const im of [this.kegMesh, this.glowMesh]) {
      im?.geometry.dispose();
      im?.dispose();
    }
    for (const m of [this.wood, this.rope, this.glowMat, this.iron, this.bronze]) m.dispose();
  }
}

/** The barrels' measures: a swivel's, a chain shot's gun and a long gun. */
function swivelSpec(len: number): BarrelSpec {
  return { r0: 0.075, r1: 0.055, z0: -0.45, z1: len, flare: 1.3 };
}
function barrelSpec(chain: boolean, len: number): BarrelSpec {
  return chain ? { r0: 0.24, r1: 0.17, z0: -0.7, z1: len, flare: 1.45 } : { r0: 0.22, r1: 0.13, z0: -1.2, z1: len, flare: 1.25 };
}

function kindRestPitch(kind: WeaponKind): number {
  return kind === "mortar" ? 0.9 : 0.05;
}

