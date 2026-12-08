// Labels on the two keeps (quality pass): "Enemy keep, 236 m" and "Your keep", floating over each keep's top for the
// first 12 s of a match and for 4 s each time the overview opens. They never take the mouse, hide behind any menu, and
// do not show for a keep behind the camera or off the screen. Page code, not physics: nothing here feeds the match.

import { CASTLE_SHAPE, KEEP_STOREYS, mirrorZ } from "@keepfall/content";
import { TEAM_COLOURS, type ScreenBox } from "./intro";

export const WORLD_LABELS = {
  /** Seconds the labels show as a match comes up. */
  start: 12,
  /** Seconds they show each time the overview opens. */
  overview: 4,
} as const;

export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface LabelsInput {
  /** Seconds since the match came up (negative: not up yet). */
  t: number;
  /** The camera's view: "overview" or any other (the gun's). */
  view: string;
  /** Seconds since the overview last opened (Infinity: not this match). */
  sinceOverview: number;
  /** A menu, the end screen, the build menu, photo mode or a film or replay is up. */
  blocked: boolean;
  /** The keeps' tops (world). */
  enemy: Point3;
  own: Point3;
  /** The gun you ride (world x, z), for the range; null: no range. */
  gun: { x: number; z: number } | null;
}

export interface LabelOut {
  show: boolean;
  text: string;
}

export interface LabelsOut {
  enemy: LabelOut;
  own: LabelOut;
}

/** What shows: both labels or none, the enemy's with the straight ground range from the gun (none in the overview). */
export function labelsFor(i: LabelsInput): LabelsOut {
  const inStart = i.t >= 0 && i.t < WORLD_LABELS.start;
  const inOverview = i.view === "overview" && i.sinceOverview >= 0 && i.sinceOverview < WORLD_LABELS.overview;
  const show = !i.blocked && (inStart || inOverview);
  let enemy = "Enemy keep";
  if (i.view !== "overview" && i.gun) enemy += `, ${Math.round(Math.hypot(i.enemy.x - i.gun.x, i.enemy.z - i.gun.z))} m`;
  return { enemy: { show, text: enemy }, own: { show, text: "Your keep" } };
}

/** The top of a castle's keep (world), with `floors` of its three left (a floor gone takes its storey off). */
export function keepTop(castle: 0 | 1, floors = 3): Point3 {
  const n = Math.max(1, Math.min(KEEP_STOREYS.length, Math.round(floors)));
  return { x: 0, y: KEEP_STOREYS[n - 1] * CASTLE_SHAPE.course, z: mirrorZ(castle, CASTLE_SHAPE.keepZ) };
}

/** A point on screen inside the viewport (CSS px), or null. */
export function onScreen(p: { x: number; y: number } | null, w: number, h: number): { x: number; y: number } | null {
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if (p.x < 0 || p.y < 0 || p.x > w || p.y > h) return null;
  return p;
}

/** About where a label drawn at `p` (its stem's foot) sits: the pill over a 22 px stem (CSS px). */
export function labelBox(p: { x: number; y: number }, text: string): ScreenBox {
  const half = (text.length * 7 + 20) / 2;
  return { left: p.x - half, right: p.x + half, top: p.y - 46, bottom: p.y };
}

/** The whole label on screen (a label half off the edge hides rather than being cut or clamped). */
export function boxFits(b: ScreenBox, w: number, h: number): boolean {
  return b.left >= 0 && b.top >= 0 && b.right <= w && b.bottom <= h;
}

export function boxesMeet(a: ScreenBox, b: ScreenBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

/** What the page gives the labels each frame. */
export interface LabelsFrame {
  /** The match is up (loaded, drawing) in a mode with labels. */
  ready: boolean;
  view: string;
  blocked: boolean;
  me: 0 | 1;
  /** Floors left in each castle's keep (team 0, team 1). */
  floors: readonly number[];
  gun: { x: number; z: number } | null;
  project: (x: number, y: number, z: number) => { x: number; y: number } | null;
  w: number;
  h: number;
  /** Boxes the labels keep off (the opening card while it shows, the HUD's panels): a label that would meet one hides. */
  avoid?: readonly (ScreenBox | null | undefined)[];
}

/** The two labels on the page (`#world-labels`): per frame only a class, a transform and (when it changes) a text. */
export class WorldLabels {
  private readonly els: Array<{ root: HTMLElement; text: HTMLElement; shown: boolean; label: string; tx: string; edge: string }>;
  private t0 = -1;
  private on = false;
  private lastView = "";
  private overviewAt = -Infinity;

  constructor(host: HTMLElement) {
    host.innerHTML = "";
    this.els = ["foe", "own"].map((k) => {
      const root = document.createElement("div");
      root.className = `wlabel ${k}`;
      const text = document.createElement("span");
      text.className = "cap-label";
      root.appendChild(text);
      host.appendChild(root);
      return { root, text, shown: false, label: "", tx: "", edge: "" };
    });
  }

  /** A match starts: `on` for the modes that have labels (not the Practice range, not a replay). */
  start(on: boolean) {
    this.on = on;
    this.t0 = -1;
    this.lastView = "";
    this.overviewAt = -Infinity;
    for (const e of this.els) this.show(e, false);
  }

  frame(nowMs: number, f: LabelsFrame) {
    if (!this.on) return;
    if (f.ready && this.t0 < 0) this.t0 = nowMs;
    if (f.view === "overview" && this.lastView !== "overview" && this.t0 >= 0) this.overviewAt = nowMs;
    this.lastView = f.view;
    const foe = f.me === 1 ? 0 : 1;
    const enemy = keepTop(foe, f.floors[foe] ?? 3), own = keepTop(f.me, f.floors[f.me] ?? 3);
    const out = labelsFor({
      t: this.t0 < 0 ? -1 : (nowMs - this.t0) / 1000,
      view: f.view,
      sinceOverview: (nowMs - this.overviewAt) / 1000,
      blocked: f.blocked,
      enemy,
      own,
      gun: f.gun,
    });
    this.place(this.els[0], out.enemy, enemy, TEAM_COLOURS[foe], f);
    this.place(this.els[1], out.own, own, TEAM_COLOURS[f.me], f);
  }

  private place(e: WorldLabels["els"][number], l: LabelOut, at: Point3, colour: string, f: LabelsFrame) {
    let p = l.show ? onScreen(f.project(at.x, at.y, at.z), f.w, f.h) : null;
    if (p) {
      const box = labelBox(p, l.text);
      if (!boxFits(box, f.w, f.h) || f.avoid?.some((a) => !!a && boxesMeet(box, a))) p = null;
    }
    if (!p) {
      this.show(e, false);
      return;
    }
    if (e.label !== l.text) {
      e.label = l.text;
      e.text.textContent = l.text;
    }
    const tx = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
    if (e.tx !== tx) {
      e.tx = tx;
      e.root.style.transform = tx;
    }
    if (e.edge !== colour) {
      e.edge = colour;
      e.root.style.setProperty("--edge", colour);
    }
    this.show(e, true);
  }

  private show(e: WorldLabels["els"][number], on: boolean) {
    if (e.shown === on) return;
    e.shown = on;
    e.root.classList.toggle("on", on);
  }
}
