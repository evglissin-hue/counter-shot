// The page's side of a castle's estate (phase 2 M3): the build wheel, gold
// coming in (the feed under the gold, numbers rising from where it was
// earned, a toast and a brass ping for trick shots), notes when buildings go
// up or are wrecked, and the sounds of building, of the mills and the
// foundries at work, of muskets and burning fuses. It reads what the worker
// reports and sends the player's inputs; the match decides everything.

import { BUILDING_KINDS, BUILDINGS, Earn, KEG, PLOTS, plotCentre, type Emplacement, type BuildingKind, type Nation } from "@keepfall/content";
import type { MatchInput } from "@keepfall/rules";
import { EVENT_STRIDE, EventKind, PLOT_STRIDE, type FrameData } from "@keepfall/sim";
import { BuildWheel } from "./buildwheel";
import { EARN_STRIDE, type MatchInfo, type Mode, type ToWorker } from "./protocol";
import type { GameRenderer } from "./render/GameRenderer";
import type { Sound } from "./sound";

/** Plot states (sim structures.ts PlotState). */
const EMPTY = 0, RISING = 1, STANDING = 2, RUINED = 3;
/**
 * The trick shots that earn the banner and the brass ping. A hit on the enemy
 * keep pays a bonus too, but it is the everyday work of a siege, not a trick:
 * it floats its number where it hit (and still pings), with no banner.
 */
const TRICK_NAMES: Partial<Record<Earn, string>> = {
  [Earn.Ricochet]: "Trick shot: off the bounce",
  [Earn.Collapse]: "Trick shot: a wall on their heads",
  [Earn.MultiKill]: "Trick shot: several at a blow",
};
const FEED_NAMES: Partial<Record<Earn, string>> = { [Earn.Bounty]: "bounties", [Earn.Masonry]: "masonry", [Earn.KeepHit]: "keep hit", [Earn.Silenced]: "gun silenced", [Earn.Pay]: "pay wagon", [Earn.Wagon]: "wagon wrecked" };
/** Earnings that float with a label and ping, as a keep hit does (after M5: an enemy gun knocked out). */
const DEED_NAMES: Partial<Record<Earn, string>> = { [Earn.KeepHit]: "Keep hit", [Earn.Silenced]: "Gun silenced", [Earn.Pay]: "The pay is in", [Earn.Wagon]: "Wagon wrecked" };
/** Gold of one kind earned this close (metres) and this soon after (ms) adds to the number already rising there. */
const MERGE_M = 15, MERGE_MS = 1200;
/** A number rises this far (px) over its life (ms); two never start closer than the gap (px). */
const FLOAT_RISE = 46, FLOAT_MS = 1700, FLOAT_GAP = 22;

interface Float {
  el: HTMLSpanElement;
  x: number;
  y: number;
  z: number;
  born: number;
  /** What it counts ("" for plain gold, else its label) and how much so far. */
  label: string;
  amount: number;
  /** Pixels above its point, so numbers rising from one spot stack instead of printing over each other. */
  lift: number;
}

/** What a building of yours is good for, said as it goes up. */
const BUILT: Record<BuildingKind, string> = {
  mill: "more powder every second",
  barracks: "another company every half minute",
  foundry: "now we can better a gun",
  magazine: "somewhere to keep the powder",
  spotter: "we can see what we are doing",
};

/** ... and where there is no powder (5.5). */
const BUILT_DRY: Partial<Record<BuildingKind, string>> = { barracks: "another company before you have counted to twenty", foundry: "now there is iron for what we have" };

export class Estate {
  readonly wheel: BuildWheel;
  /** 5.4: your nation, whose prices the wheel shows. */
  nation: Nation | null = null;
  /** 5.7: when we may hire again, and whether there is another giant to be had; null where nobody is for hire (main.ts knows). */
  hireNow: (info: MatchInfo) => { wait: number; giant: boolean } | null = () => null;
  private mode: Mode | null = null;
  /** The team this page plays (M5: online, the guest plays team 0). */
  private team: 0 | 1 = 1;
  /** Each castle's plots as last seen: kind and state. */
  private plots: Array<Array<{ kind: number; state: number }>> = [0, 1].map(() => PLOTS.map(() => ({ kind: -1, state: EMPTY })));
  private plotsSeen = false;
  private floats: Float[] = [];
  private floatsEl: HTMLElement;
  private feedEl: HTMLElement;
  private trickEl: HTMLElement;
  private trickTimer: ReturnType<typeof setTimeout> | undefined;
  private feedSum = new Map<Earn, number>();
  private feedAt = 0;
  private lastKnock = 0;
  private lastCoin = 0;
  private nextWork: number[] = [];
  private lastPlots: Float32Array | null = null;
  private lastPlotCount = 0;
  private gold = 0;
  /** May the build menu open now? (Not while the sergeant spends the gold: purse.ts.) */
  mayOpen: () => boolean = () => true;
  /** The player started a building (or a rebuild) on one of their plots. */
  onBuilt: (() => void) | null = null;

  constructor(
    private renderer: GameRenderer,
    private sound: Sound,
    private post: (m: ToWorker) => void,
    private note: (text: string, ms: number) => void,
    private $: (id: string) => HTMLElement,
  ) {
    this.wheel = new BuildWheel($("build"), (input: MatchInput) => this.post({ t: "input", input }), (text) => this.note(text, 2600));
    this.floatsEl = $("floats");
    this.feedEl = $("feed");
    this.trickEl = $("trick");
    this.nextWork = PLOTS.map((_, i) => 1.5 + i * 0.7).concat(PLOTS.map((_, i) => 2 + i * 0.6));
  }

  get wheelOpen(): boolean {
    return this.wheel.isOpen;
  }

  /** In a match (against the AI or a friend)? */
  private get inMatch(): boolean {
    return this.mode === "versus" || this.mode === "online" || this.mode === "guided" || this.mode === "watch" || this.mode === "siege";
  }

  /** A new world: nothing built yet, the wheel shut, no numbers in the air. */
  reset(mode: Mode, team: 0 | 1 = 1) {
    this.mode = mode;
    this.team = team;
    this.wheel.close();
    this.plots = [0, 1].map(() => PLOTS.map(() => ({ kind: -1, state: EMPTY })));
    this.plotsSeen = false;
    for (const f of this.floats) f.el.remove();
    this.floats = [];
    this.feedEl.innerHTML = "";
    this.feedSum.clear();
  }

  /** Has a frame said what stands on the plots of this match yet? */
  get known(): boolean {
    return this.plotsSeen;
  }

  /** Every plot as the last frame with plots had it (PLOT_STRIDE each), for the minimap. */
  get plotFrame(): { data: Float32Array | null; count: number } {
    return { data: this.lastPlots, count: this.lastPlotCount };
  }

  /** The player's plots as last seen (kind index, -1 none; state), for the steward. */
  ownPlots(): Array<{ kind: number; state: number }> {
    return this.plots[this.team];
  }

  /** The player's plots with nothing on them (a ruin counts as taken: it is rebuilt from the wheel too). */
  emptyPlots(): number {
    return this.plots[this.team].filter((p) => p.state === EMPTY).length;
  }

  /** Open the build menu on one of your gun slots (an empty slot's tab or its fire button). */
  openFor(slot: number) {
    if (!this.inMatch || this.mode === "watch" || !this.mayOpen()) return; // a replay is looked at, never played
    document.exitPointerLock?.();
    this.wheel.open(10 + slot);
  }

  /** Open the build menu on its list (the Build button). */
  openList() {
    if (!this.inMatch || this.mode === "watch" || !this.mayOpen()) return; // a replay is looked at, never played
    document.exitPointerLock?.();
    this.wheel.open();
  }

  /** Open the wheel on one of the player's plots (a click in the overview). */
  openPlot(plot: number) {
    if (!this.inMatch || this.mode === "watch" || !this.mayOpen()) return; // a replay is looked at, never played
    document.exitPointerLock?.();
    this.wheel.open(plot);
  }

  /** The player's plot under a world point, or -1. */
  plotAt(x: number, z: number): number {
    for (const p of PLOTS) {
      const c = plotCentre(this.team, p.index);
      if (Math.abs(x - c.x) <= p.w / 2 + 0.5 && Math.abs(z - c.z) <= p.d / 2 + 0.5) return p.index;
    }
    return -1;
  }

  /**
   * This frame's keys: B opens and closes the wheel (in a match); while it is
   * open, a number, Backspace and Esc are its own. True if it took the number.
   */
  keys(p: { build: boolean; weapon: number; back: boolean; esc: boolean }, versus: boolean): boolean {
    if (p.build && versus) {
      if (this.wheel.isOpen) this.wheel.close();
      else {
        document.exitPointerLock?.();
        this.wheel.open();
      }
    }
    if (!this.wheel.isOpen) return false;
    if (p.esc) this.wheel.escape();
    else if (p.back) this.wheel.back();
    if (p.weapon >= 0) {
      this.wheel.digit(p.weapon + 1);
      return true;
    }
    return false;
  }

  /** A sim frame: building, muskets and kegs heard; the plots for the wheel and for notes. */
  onFrame(f: FrameData, now: number) {
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE;
      const kind = f.events[o];
      const a = f.events[o + 1], b = f.events[o + 2], c = f.events[o + 3], d = f.events[o + 4];
      if (kind === EventKind.Raised) {
        if (a >= 0 && now - this.lastKnock > 140) {
          this.lastKnock = now;
          this.sound.knock(b, c, d);
        }
      } else if (kind === EventKind.Built) {
        const pc = plotCentre(a, b);
        this.sound.built(pc.x, 1, pc.z);
      } else if (kind === EventKind.Musket) {
        const p = this.renderer.minionAt(a);
        if (p) this.sound.musket(p[0], p[1] + 1.4, p[2]);
      } else if (kind === EventKind.Keg) {
        this.sound.fuse(b, c, d, KEG.fuse / 60);
      }
    }
    if (f.plotCount) {
      this.lastPlots = f.plots;
      this.lastPlotCount = f.plotCount;
      this.plotNotes(f.plots, f.plotCount);
    }
  }

  /** Notes when the player's buildings go up or are wrecked, and when the enemy builds or loses one. */
  private plotNotes(data: Float32Array, count: number) {
    for (let i = 0; i < count; i++) {
      const o = i * PLOT_STRIDE;
      const castle = data[o] | 0, plot = data[o + 1] | 0, kind = data[o + 2] | 0, state = data[o + 3] | 0;
      const was = this.plots[castle]?.[plot];
      if (!was) continue;
      if (this.plotsSeen && this.inMatch && (was.state !== state || was.kind !== kind) && kind >= 0) {
        const name = BUILDINGS[BUILDING_KINDS[kind]].name;
        if (castle === this.team) {
          if (state === RISING && (was.state === EMPTY || was.state === RUINED)) this.onBuilt?.();
          if (state === STANDING && was.state === RISING) {
            this.note(`${name} built: ${(this.nation?.powder === false ? BUILT_DRY[BUILDING_KINDS[kind]] : undefined) ?? BUILT[BUILDING_KINDS[kind]]}`, 4000);
          } else if (state === RUINED) this.note(`Your ${name} is wrecked: rebuild it for half (B)`, 5000);
        } else {
          if (state === RISING && was.state === EMPTY) this.note(`The enemy is building a ${name}`, 3500);
          else if (state === RUINED) this.note(`Enemy ${name} wrecked${BUILDING_KINDS[kind] === "barracks" ? ": its waves stop" : ""}`, 4500);
        }
      }
      this.plots[castle][plot] = { kind, state };
    }
    this.plotsSeen = true;
  }

  /** The match: gold coming in, and what the wheel shows. */
  onMatch(info: MatchInfo, gun: Emplacement | null, slot: number, guns: Emplacement[], mountDown: boolean[] = []) {
    this.gold = info.gold[this.team];
    const e = info.earned;
    for (let k = 0; k + EARN_STRIDE - 1 < e.length; k += EARN_STRIDE) {
      const team = e[k], amount = e[k + 1], kind = e[k + 2] as Earn;
      if (team !== this.team || kind === Earn.Income) continue;
      const trick = TRICK_NAMES[kind];
      if (trick) {
        // The banner says it (a number at the spot as well would print the same thing twice).
        this.toast(trick, amount);
        continue;
      }
      const deed = DEED_NAMES[kind];
      if (deed) this.sound.trick();
      else {
        const now = performance.now();
        if (now - this.lastCoin > 120) {
          this.lastCoin = now;
          this.sound.coin(amount);
        }
      }
      // A number where it was earned when that is in view, else a line in the feed under the match bar: never both.
      if (!this.float(e[k + 3], e[k + 4], e[k + 5], amount, deed ?? "")) this.feedSum.set(kind, (this.feedSum.get(kind) ?? 0) + amount);
    }
    this.wheel.update(this.lastPlots, this.lastPlotCount, { gold: this.gold, team: this.team, barracks: info.barracks, foundry: info.foundry[this.team], gun, gunSlot: slot, guns, mountDown, powder: info.powder && this.nation?.powder !== false ? info.powder[this.team] : null, buttresses: info.buttresses?.[this.team], nation: this.nation, hire: this.hireNow(info) });
  }

  private toast(name: string, amount: number) {
    const el = this.trickEl;
    // The gold only where there is a purse to put it in. (Fixed names and a number.)
    el.innerHTML = document.body.classList.contains("has-build") ? `${name}<b>+${amount}</b>` : name;
    // One result at a time under the match bar: the banner takes the place of a tally still showing.
    this.$("tally").hidden = true;
    el.hidden = false;
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
    clearTimeout(this.trickTimer);
    this.trickTimer = setTimeout(() => (el.hidden = true), 2800);
    this.sound.trick();
  }

  /**
   * A number rising from where gold was earned; false when that spot is out of
   * view (the feed reports it instead). Gold of one kind earned close by and
   * moments apart adds to one number, so a shot that brings down a dozen
   * stones shows one sum rather than a dozen figures on top of each other.
   */
  private float(x: number, y: number, z: number, amount: number, label: string): boolean {
    if (y < -100) return false;
    const s = this.renderer.project(x, y, z);
    if (!s || s.x < 0 || s.y < 0 || s.x > this.floatsEl.clientWidth || s.y > this.floatsEl.clientHeight) return false;
    const now = performance.now();
    for (const f of this.floats) {
      if (f.label === label && now - f.born < MERGE_MS && Math.hypot(f.x - x, f.y - y, f.z - z) < MERGE_M) {
        f.amount += amount;
        (f.el.firstChild as Text).data = `+${f.amount}`;
        return true;
      }
    }
    // Clear of every number still rising nearby, where it is now: they all rise at one pace, so one placed clear
    // stays clear. From the lowest up, a number in the way moves this one above it.
    const near: number[] = [];
    for (const f of this.floats) {
      const p = this.renderer.project(f.x, f.y, f.z);
      if (p && Math.abs(p.x - s.x) < 90) near.push(p.y - FLOAT_RISE * ((now - f.born) / FLOAT_MS) - f.lift);
    }
    near.sort((a, b) => b - a);
    let at = s.y;
    for (const fy of near) if (Math.abs(at - fy) < FLOAT_GAP) at = fy - FLOAT_GAP;
    const lift = s.y - at;
    if (this.floats.length > 28) {
      const old = this.floats.shift()!;
      old.el.remove();
    }
    const el = document.createElement("span");
    el.append(`+${amount}`);
    if (label) {
      el.className = "big";
      const small = document.createElement("small");
      small.textContent = label;
      el.append(small);
    }
    this.floatsEl.append(el);
    this.floats.push({ el, x, y, z, born: now, label, amount, lift });
    return true;
  }

  /** Every rendered frame: numbers rise and fade, the feed sums up, the trades are heard at work. */
  update(now: number) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      const t = (now - f.born) / FLOAT_MS;
      const s = t < 1 ? this.renderer.project(f.x, f.y, f.z) : null;
      if (!s || t >= 1) {
        f.el.remove();
        this.floats.splice(i, 1);
        continue;
      }
      f.el.style.opacity = String(t < 0.12 ? t / 0.12 : t > 0.7 ? (1 - t) / 0.3 : 1);
      f.el.style.transform = `translate(${s.x}px, ${s.y - FLOAT_RISE * t - f.lift}px) translate(-50%, -50%)`;
    }
    if (this.feedSum.size && now - this.feedAt > 900) {
      // Gold earned out of view: one line under the match bar (it never grows into the notes below it).
      this.feedAt = now;
      const line = document.createElement("span");
      line.textContent = [...this.feedSum].map(([kind, sum]) => `+${sum} ${FEED_NAMES[kind] ?? ""}`.trim()).join(", ");
      this.feedEl.replaceChildren(line);
      setTimeout(() => line.remove(), 2400);
      this.feedSum.clear();
    }
    // The mills grind and the foundries ring, near enough to hear.
    if (!this.inMatch) return;
    const ear = this.renderer.listener();
    const sec = now / 1000;
    for (const castle of [0, 1]) {
      for (let p = 0; p < PLOTS.length; p++) {
        const v = this.plots[castle][p];
        if (v.state !== STANDING || (v.kind !== 1 && v.kind !== 2)) continue;
        const k = castle * PLOTS.length + p;
        if (sec < this.nextWork[k]) continue;
        const c = plotCentre(castle, p);
        const dist = Math.hypot(c.x - ear.x, c.z - ear.z);
        if (v.kind === 2) {
          this.nextWork[k] = sec + 2.6 + (k % 3) * 0.4;
          if (dist < 90) this.sound.anvil(c.x, 1, c.z);
        } else {
          this.nextWork[k] = sec + 4.2 + (k % 2) * 0.7;
          if (dist < 70) this.sound.millGrind(c.x, 1, c.z);
        }
      }
    }
  }
}
