// The build menu (phase 2 M3; a plain list since the playtest pass): B, or
// the Build button by your gold, opens it on everything your gold can buy,
// each with its cost and what it does: a building (it goes up on your next
// free plot), a gun for an empty slot, an upgrade, the rebuilding of a ruin.
// A number picks from the list; the map of your courtyard beside it picks a
// plot to build on exactly there (or to set a barracks' mix and route).
// Backspace goes back, Esc goes back from a plot's page and closes the list, B
// closes it, and everything can be clicked. It
// only sends inputs: the match decides (and refuses what cannot be paid for).

import {
  BUILDING_KINDS,
  BUILDING_REBUILD,
  BUTTRESS,
  BUTTRESS_FACES,
  GUNS_MOST,
  HIRE,
  HIRE_KINDS,
  allowedOn,
  BUILDINGS,
  MIX_NAMES,
  PLOTS,
  plotName,
  POWDER,
  ROUTE_NAMES,
  UPGRADES,
  upgradesFor,
  priceOf,
  sayOf,
  WAVE_MIXES,
  type Nation,
  WEAPON_COST,
  WEAPONS,
  SLOTS_PER_CASTLE, type BuildingKind,
  type Emplacement,
  type MixName,
  type RouteName,
  type UpgradeKind,
  type WeaponKind,
} from "@keepfall/content";
import type { MatchInput } from "@keepfall/rules";
import { PLOT_STRIDE } from "@keepfall/sim";
import { powderBuyWhy } from "./powder";
import { icon, type IconName } from "./ui/icons";

/** Plot states (sim structures.ts PlotState). */
const EMPTY = 0, RISING = 1, STANDING = 2, RUINED = 3;
/** The short names on the courtyard map's plots, one line each (the list beside the map gives the full names). */
const SHORT_NAME: Record<BuildingKind, string> = { mill: "Mill", barracks: "Barracks", foundry: "Foundry", magazine: "Magazine", spotter: "Spotter" };
/** The sign of each kind of building (on its row and on its plot), and of each gun. */
const BUILD_ICON: Record<BuildingKind, IconName> = { mill: "wheel", barracks: "pikes", foundry: "flame", magazine: "magazine", spotter: "tower" };
const WEAPON_ICON: Record<WeaponKind, IconName> = { longGun: "gun", mortar: "mortar", chainShot: "chain", swivel: "swivel", trebuchet: "trebuchet", catapult: "catapult", giant: "tower", bombard: "gun", springald: "springald", harpoon: "harpoon" };
/** The headers of the menu's first page, in order. */
type Section = "Buildings" | "Supplies" | "Guns" | "Works";
/** What a building does for a nation, in a line. (5.5: a foundry has no gun to better where there is no powder: it makes the iron of their engines.) */
const tells = (nation: Nation | null | undefined, kind: BuildingKind): string => (nation?.powder === false && kind === "foundry" ? "Iron for what you have: harder arms, a stronger rope" : sayOf(nation, kind));
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ROUTE_LABEL: Record<RouteName, string> = { left: "Left flank", centre: "Centre road", right: "Right flank" };

interface PlotInfo {
  kind: number;
  state: number;
  share: number;
  health: number;
}

interface Choice {
  label: string;
  detail: string;
  /** Gold it costs (0: free), and whether it can be done now. */
  cost: number;
  ok: boolean;
  pressed?: boolean;
  input: MatchInput | null;
  /** Instead of an input: a page of the menu to open (a gun slot's guns, the upgrades). */
  sub?: number;
  /** Shown before the cost ("from" for a page of choices). */
  from?: boolean;
  /** Its sign. */
  icon: IconName;
  /** The header it sits under on the first page. */
  group?: Section;
  /** Allowed, but the gold is short: the row stays readable and says how much is missing. */
  short?: boolean;
  /** The row's full text for its tooltip, when the detail line is cut short. */
  title?: string;
  /** Chips at the end of the detail line: seconds to build, and the plots it may take (a chip only when it narrows them). */
  secs?: number;
  plotsChip?: string;
  /** A building row: the kind it puts up (the yard marks where it can go); a rebuild: its one plot. */
  kind?: BuildingKind;
  plot?: number;
}

/** Menu pages besides the list (-1) and the plots (0 to 7): the gun you ride, a gun slot (+ slot: there are eleven of those), the guns to upgrade. */
const RIDDEN = 9, SLOT = 10, UPGRADE_LIST = 40, BUTTRESS_LIST = 30;
/** Plots a new building takes first: the back ones, out of the enemy's easy reach, then the sides, then the front. */
const PLOT_ORDER = [6, 7, 4, 5, 2, 3, 1, 0];

/** 3.5: the plots a kind may take, as a player counts them (from 1): "Plots 5 to 8", "Plots 1, 3 and 6". */
export function plotsText(plots: number[]): string {
  const p = [...plots].sort((a, b) => a - b).map((n) => n + 1);
  if (p.length === 1) return `Plot ${p[0]}`;
  if (p[p.length - 1] - p[0] === p.length - 1) return `Plots ${p[0]} to ${p[p.length - 1]}`;
  return `Plots ${p.slice(0, -1).join(", ")} and ${p[p.length - 1]}`;
}

/** Nobody who has no powder wants a mill or a magazine: a match without it, or a nation (5.5). */
const noUse = (k: BuildingKind, s: Pick<WheelState, "powder">): boolean => (k === "magazine" || k === "mill") && s.powder === null;

export interface WheelState {
  gold: number;
  team: number;
  /** The player's barracks settings per plot: [mix index, route index]. */
  barracks: Int8Array | null;
  foundry: boolean;
  /** The gun you ride, and its slot number (0 to 7). */
  gun: Emplacement | null;
  gunSlot: number;
  /** Your castle's eight gun slots, in slot order. */
  guns: Emplacement[];
  /** After M5: by slot, the masonry it stands on is down (no gun can be bought for it until masons rebuild it). */
  mountDown?: boolean[];
  /** 3.3: your store (charges, what it holds, the plot of the working magazine or -1), or null in a match without powder, or where your nation has none. */
  powder?: { stock: number; cap: number; magazine: number } | null;
  /** 3.4: your keep's four faces (BUTTRESS_FACES order): 0 bare, 1 rising, 2 up. */
  buttresses?: number[];
  /** 5.4: your nation: its prices and who walks in its companies. */
  nation?: Nation | null;
  /** 5.7: ticks until you may hire again, and whether there is another giant to be had; null where nobody is for hire. */
  hire?: { wait: number; giant: boolean } | null;
}

export class BuildWheel {
  isOpen = false;
  /** -1 nothing chosen; 0..7 a plot; 9 the gun. */
  private target = -1;
  private plots: PlotInfo[] = PLOTS.map(() => ({ kind: -1, state: EMPTY, share: 0, health: 0 }));
  private state: WheelState = { gold: 0, team: 1, barracks: null, foundry: false, gun: null, gunSlot: 0, guns: [] };
  private choices: Choice[] = [];
  /** What the wheel last drew (it is drawn again only when that changes). */
  private html = "";
  /** The row the pointer or focus is on (-1: none): the yard marks where that row can go. */
  private hover = -1;
  /** The class of each plot button as last drawn (a hover changes these in place, so the rows stay put). */
  private plotCls: string[] = [];

  constructor(
    private el: HTMLElement,
    private send: (input: MatchInput) => void,
    private note: (text: string) => void,
  ) {
    // A press acts at once: the wheel is redrawn as gold comes in, and a click
    // whose press and release fell on two different drawings would be lost. A
    // click from the keyboard (Enter or Space on a focused button) acts too.
    const act = (e: Event) => {
      const t = (e.target as HTMLElement).closest<HTMLElement>("[data-pick],[data-choice],[data-act]");
      if (!t) return;
      e.stopPropagation();
      e.preventDefault();
      if (t.dataset.pick !== undefined) this.pick(Number(t.dataset.pick));
      else if (t.dataset.choice !== undefined) this.choose(Number(t.dataset.choice));
      else if (t.dataset.act === "close") this.close();
      else if (t.dataset.act === "back") this.back();
      (t as HTMLButtonElement).blur?.();
    };
    el.addEventListener("pointerdown", (e) => {
      if (e.button === 0) act(e);
    });
    el.addEventListener("click", (e) => {
      if (e.detail === 0) act(e);
      else e.stopPropagation();
    });
    // Pointing at or focusing a row marks, on the yard, where it can go.
    const rowOf = (e: Event) => {
      const r = (e.target as HTMLElement | null)?.closest?.("[data-choice]") as HTMLElement | null | undefined;
      return r ? Number(r.dataset.choice) : -1;
    };
    el.addEventListener("pointerover", (e) => this.hoverRow(rowOf(e)));
    el.addEventListener("pointerleave", () => this.hoverRow(-1));
    el.addEventListener("focusin", (e) => this.hoverRow(rowOf(e)));
    el.addEventListener("focusout", () => this.hoverRow(-1));
    // The list fades at its foot while there is more below.
    el.addEventListener("scroll", () => this.fade(), true);
  }

  open(target = -1) {
    this.isOpen = true;
    this.target = target;
    this.hover = -1;
    this.el.hidden = false;
    this.render();
  }

  close() {
    this.isOpen = false;
    this.hover = -1;
    this.el.hidden = true;
  }

  /** Esc: a step back from a page, or shut from the list. */
  escape() {
    this.back();
  }

  /** Point at a row (-1: none): the yard marks the plots it can go on, and dims the rest. */
  hoverRow(i: number) {
    if (i === this.hover) return;
    this.hover = i;
    if (!this.isOpen) return;
    const html = this.compose();
    if (html === this.html) return;
    const nodes = this.el.querySelectorAll?.<HTMLElement>(".yard .plot");
    if (nodes && nodes.length === this.plotCls.length) {
      nodes.forEach((n, k) => (n.className = this.plotCls[k]));
      this.html = html;
    } else {
      this.html = html;
      this.el.innerHTML = html;
    }
  }

  /** The rows as drawn (for tests and checks). */
  rows(): readonly Choice[] {
    return this.choices;
  }

  private fade() {
    const l = this.el.querySelector?.<HTMLElement>(".choices2");
    if (l) l.classList.toggle("fade", l.scrollHeight - l.scrollTop - l.clientHeight > 4);
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  /** A number key while the menu is open: a choice on the page shown. */
  digit(n: number) {
    this.choose(n - 1);
  }

  back() {
    if (this.target < 0) this.close();
    else {
      this.target = -1;
      this.hover = -1;
      this.render();
    }
  }

  private pick(t: number) {
    this.target = t;
    this.hover = -1;
    this.render();
  }

  private choose(i: number) {
    const c = this.choices[i];
    if (c && c.sub !== undefined) {
      this.pick(c.sub);
      return;
    }
    if (!c || !c.input) return;
    if (!c.ok) {
      this.note(c.input.kind === "powder" ? c.detail : c.cost > this.state.gold ? `Not enough gold: ${c.cost} needed` : `${c.label}: not now`);
      return;
    }
    this.send(c.input);
    if (c.input.kind === "build") this.note(`Building on plot ${c.input.plot + 1}, ${plotName(this.state.team, c.input.plot)}`);
    if (c.input.kind === "buttress") this.note(`Buttress rising on the ${c.input.face} of your keep`);
    // Building and buying close the wheel; settings stay open to adjust.
    if (c.input.kind === "build" || c.input.kind === "buy" || c.input.kind === "upgrade") this.close();
    else this.render();
  }

  /** The player's plots from a frame, and the rest of what the wheel shows. */
  update(plots: Float32Array | null, count: number, state: WheelState) {
    if (plots) {
      for (let i = 0; i < count; i++) {
        const o = i * PLOT_STRIDE;
        if (plots[o] !== state.team) continue;
        const p = this.plots[plots[o + 1] | 0];
        if (!p) continue;
        p.kind = plots[o + 2] | 0;
        p.state = plots[o + 3] | 0;
        p.share = plots[o + 4];
        p.health = plots[o + 5];
      }
    }
    this.state = state;
    if (this.isOpen) this.render();
  }

  /** What stands on one of the player's plots (for notes). */
  plot(i: number): PlotInfo {
    return this.plots[i];
  }

  /** The plots the row pointed at may go on (a rebuild: its own), or null if it marks none. */
  private canPlots(): Set<number> | null {
    const c = this.target < 0 ? this.choices[this.hover] : undefined;
    if (!c) return null;
    if (c.plot !== undefined) return new Set([c.plot]);
    if (c.kind === undefined) return null;
    const out = new Set<number>();
    this.plots.forEach((v, i) => {
      if (v.state === EMPTY && allowedOn(c.kind as BuildingKind, i)) out.add(i);
    });
    return out;
  }

  /** The menu as markup (the choices and the plot classes are set as it goes). */
  private compose(): string {
    const s = this.state;
    const t = this.target;
    this.choices = t < 0 ? this.listChoices() : t === RIDDEN ? this.gunChoices(s.gun) : t >= SLOT && t < SLOT + SLOTS_PER_CASTLE ? this.gunChoices(s.guns[t - SLOT] ?? null) : t === UPGRADE_LIST ? this.upgradeList() : t === BUTTRESS_LIST ? this.buttressChoices() : this.plotChoices(t);
    const can = this.canPlots();
    this.plotCls = [];
    const plotBox = (i: number) => {
      const p = PLOTS[i], v = this.plots[i];
      // The map is drawn as the player faces from the gate wall, the field ahead (up): their left on the left, the gate at the top.
      const x = s.team === 1 ? -p.x : p.x;
      const z = p.z;
      const kind = v.kind >= 0 ? (BUILDING_KINDS[v.kind] as BuildingKind) : null;
      const name = kind ? BUILDINGS[kind].name : "";
      const what = !kind ? "Empty" : `${name}${v.state === RISING ? ` ${Math.round(v.share * 100)}%` : v.state === RUINED ? " (ruined)" : ""}`;
      const thin = p.d < 3, narrow = p.w < 4;
      const cls = `plot${thin ? " thin" : narrow ? " narrow" : ""}${this.target === i ? " sel" : ""}${v.state === RUINED ? " ruin" : ""}${v.state === RISING ? " rising" : ""}${!kind ? " empty" : ""}${can ? (can.has(i) ? " can" : " cannot") : ""}`;
      this.plotCls.push(cls);
      // A wide plot has room for the short name; a narrow one (by the keep, at the back) shows the sign and its number, the name in its tooltip.
      const body = !kind
        ? `<b>${i + 1}</b>${thin ? "" : "<span class=\"pname\">Empty</span>"}`
        : `<b>${i + 1}</b><i class="pi">${icon(BUILD_ICON[kind])}</i>${narrow || thin ? "" : `<span class="pname">${SHORT_NAME[kind]}</span>`}${v.state === RISING ? `<span class="bar" style="width:${Math.round(Math.max(0, Math.min(1, v.share)) * 100)}%"></span>` : ""}`;
      return `<button class="${cls}" data-pick="${i}" title="Plot ${i + 1}: ${what}" style="left:${50 + x * 2.9 - p.w * 1.45}%;top:${50 + z * 2.9 - p.d * 1.45}%;width:${p.w * 2.9}%;height:${p.d * 2.9}%">${body}</button>`;
    };
    const gold = `<b class="goldtxt">${icon("coin")}${s.gold} gold</b>`;
    const slotGun = t >= SLOT && t < SLOT + SLOTS_PER_CASTLE ? s.guns[t - SLOT] : t === RIDDEN ? s.gun : null;
    const place = (e: Emplacement) => (e.place ? `${e.place[0].toUpperCase()}${e.place.slice(1)}` : `Slot ${(t === RIDDEN ? s.gunSlot : t - SLOT) + 1}`);
    const sub =
      t < 0
        ? { name: "", small: "" }
        : slotGun
        ? { name: slotGun.empty ? "A gun for this place" : `Better: ${WEAPONS[slotGun.weapon].name.toLowerCase()}`, small: `<b>${place(slotGun)}</b>: ${slotGun.empty ? "empty" : WEAPONS[slotGun.weapon].name.toLowerCase()}` }
        : t === UPGRADE_LIST
          ? { name: "Upgrades", small: `<b>Upgrades</b>: one per gun, from a working Foundry` }
          : t === BUTTRESS_LIST
            ? { name: "Buttress the keep", small: `<b>Buttress the keep</b>: stone piers that widen its footing` }
            : { name: `Plot ${t + 1}`, small: `<b>Plot ${t + 1}</b>, ${plotName(s.team, t)}` };
    const head =
      `<div class="wheel-head"><h2>Build</h2>${gold}<span class="esc-hint">${t < 0 ? "<kbd>Esc</kbd> close" : ""}</span><button data-act="close" title="Close (B or Esc)">Close</button></div>` +
      (t >= 0 ? `<div class="backrow"><button data-act="back" title="Back (Backspace or Esc)"><kbd>Esc</kbd> back</button><span class="subname">${sub.name}</span><p class="small">${sub.small}</p></div>` : "");
    let section = "";
    const list = this.choices
      .map((c, i) => {
        const header = c.group && c.group !== section ? `<div class="cap-label sec">${(section = c.group)}</div>` : "";
        const chips = (c.secs !== undefined ? `<span class="bchip">${icon("clock")}${c.secs} s</span>` : "") + (c.plotsChip ? `<span class="bchip">${icon("keep")}${c.plotsChip}</span>` : "");
        const need = c.short ? Math.ceil(c.cost - s.gold) : 0;
        const cls = `choice2${c.ok ? "" : " no"}${c.short ? " short" : ""}${c.pressed ? " on" : ""}${c.sub !== undefined ? " more" : ""}`;
        return (
          header +
          `<button class="${cls}" data-choice="${i}" title="${esc(c.title ?? c.detail)}"><span class="k">${i < 8 ? i + 1 : ""}</span><span class="i">${icon(c.icon)}</span><b>${c.label}</b>` +
          (c.detail || chips ? `<span class="dl">${c.detail ? `<span class="d">${c.detail}</span>` : ""}${chips ? `<span class="chips">${chips}</span>` : ""}</span>` : "") +
          (c.cost ? `<span class="c">${icon("coin")}${c.from ? "from " : ""}${c.cost}</span>` : "") +
          (need > 0 ? `<span class="need">need ${need} more</span>` : "") +
          `</button>`
        );
      })
      .join("");
    const legend =
      `<div class="legend"><div><i class="lg ring"></i>Brass ring: where the row you point at can go</div><div><i class="lg ruin"></i>Dashed red: a ruin, rebuilt for half</div><div><i class="lg key"><kbd>1</kbd></i>Number keys buy; click a plot to build there</div></div>`;
    return (
      head +
      `<div class="yardcol"><div class="yard" aria-label="Your courtyard, the gate at the top: click a plot"><div class="keep" style="left:35.5%;top:47.1%;width:29%;height:29%">Keep</div><div class="gatemark">Gate</div>${PLOTS.map((_, i) => plotBox(i)).join("")}</div>${legend}</div>` +
      `<div class="choices2">${list || `<p class="small">Nothing to do here now.</p>`}</div>`
    );
  }

  private render() {
    const html = this.compose();
    // The match reports every frame: redraw only what changed, so the buttons under the pointer stay put.
    if (html === this.html) return;
    this.html = html;
    const list = this.el.querySelector?.<HTMLElement>(".choices2");
    const top = list ? list.scrollTop : 0;
    this.el.innerHTML = html;
    const now = this.el.querySelector?.<HTMLElement>(".choices2");
    if (now) {
      now.scrollTop = top;
      this.fade();
    }
  }

  private plotChoices(i: number): Choice[] {
    const v = this.plots[i], s = this.state;
    const out: Choice[] = [];
    if (v.state === EMPTY) {
      for (const k of BUILDING_KINDS as BuildingKind[]) {
        if (!allowedOn(k, i)) continue; // 3.5: a plot's page offers only the kinds that may stand there
        if (noUse(k, s)) continue;
        const b = BUILDINGS[k];
        const secs = Math.round(b.buildTicks / 60), price = priceOf(s.nation, k);
        out.push({ label: b.name, icon: BUILD_ICON[k], detail: tells(s.nation, k), title: `${tells(s.nation, k)}; ${secs} s to build`, secs, cost: price, ok: s.gold >= price, short: s.gold < price, input: { kind: "build", plot: i, building: k } });
      }
      return out;
    }
    if (v.state === RUINED) {
      const k = BUILDING_KINDS[v.kind];
      const cost = Math.round(priceOf(s.nation, k) * BUILDING_REBUILD);
      out.push({ label: `Rebuild the ${BUILDINGS[k].name}`, icon: BUILD_ICON[k], detail: `${Math.round(v.health * 100)}% stands; half price`, cost, ok: s.gold >= cost, short: s.gold < cost, input: { kind: "build", plot: i, building: k } });
      return out;
    }
    if (BUILDING_KINDS[v.kind] === "barracks") {
      const b = s.barracks;
      const mix = b ? MIX_NAMES[b[i * 2]] : "pikemen";
      const route = b ? ROUTE_NAMES[b[i * 2 + 1]] : "centre";
      for (const m of MIX_NAMES as MixName[]) {
        const units = s.nation?.companies[m] ?? WAVE_MIXES[m].units;
        const count = (u: string) => units.filter((x) => x === u).length;
        const parts = [`${count("pikeman")} pikemen`];
        if (count("sapper")) parts.push(`${count("sapper")} sappers`);
        if (count("musketeer")) parts.push(`${count("musketeer")} musketeers`);
        out.push({ label: `Mix: ${WAVE_MIXES[m].name}`, icon: "men", detail: parts.join(", "), cost: 0, ok: true, pressed: m === mix, input: { kind: "barracks", plot: i, mix: m } });
      }
      // Routes are named from castle 1's side (its left is +x); castle 0 (the guest online) faces the other way.
      const own = (r: RouteName): RouteName => (s.team === 0 && r !== "centre" ? (r === "left" ? "right" : "left") : r);
      for (const v of ROUTE_NAMES as RouteName[]) {
        const r = own(v);
        out.push({ label: `Route: ${ROUTE_LABEL[v]}`, icon: "target", detail: "", cost: 0, ok: true, pressed: r === route, input: { kind: "barracks", plot: i, route: r } });
      }
      return out;
    }
    return out;
  }

  /** The menu's first page: everything the gold can buy, the cheapest way to each. */
  private listChoices(): Choice[] {
    const s = this.state, out: Choice[] = [];
    // A ruin first: it costs half.
    this.plots.forEach((v, i) => {
      if (v.state !== RUINED || v.kind < 0) return;
      const k = BUILDING_KINDS[v.kind];
      const cost = Math.round(priceOf(s.nation, k) * BUILDING_REBUILD);
      out.push({ label: `Rebuild the ${BUILDINGS[k].name}`, icon: BUILD_ICON[k], group: "Buildings", detail: `Plot ${i + 1}, ${plotName(s.team, i)}; half price`, cost, ok: s.gold >= cost, short: s.gold < cost, plot: i, input: { kind: "build", plot: i, building: k } });
    });
    const freeFor = (k: BuildingKind) => PLOT_ORDER.find((p) => this.plots[p].state === EMPTY && allowedOn(k, p));
    // The magazine: one a castle, standing or rising (a ruin is rebuilt from the list above).
    const hasMagazine = this.plots.some((v) => v.kind >= 0 && BUILDING_KINDS[v.kind] === "magazine" && (v.state === STANDING || v.state === RISING));
    // Gold first (the cheapest and the one a new castle wants), then waves, then upgrades.
    for (const k of ["mill", "barracks", "foundry", "magazine", "spotter"] as BuildingKind[]) {
      const b = BUILDINGS[k];
      if (noUse(k, s)) continue;
      const one = k === "magazine" && hasMagazine;
      const free = freeFor(k), price = priceOf(s.nation, k);
      const ok = free !== undefined && s.gold >= price && !one;
      const secs = Math.round(b.buildTicks / 60);
      const plotsChip = b.plots.length < PLOTS.length ? plotsText(b.plots) : undefined;
      const detail = one ? "You have one" : free === undefined ? `No free plot: it takes ${plotsText(b.plots).toLowerCase()}` : tells(s.nation, k);
      const title = one || free === undefined ? detail : `${tells(s.nation, k)}; ${secs} s to build${plotsChip ? `. ${plotsChip}` : ""}`;
      const can = free !== undefined && !one;
      out.push({ label: b.name, icon: BUILD_ICON[k], group: "Buildings", detail, title, secs, plotsChip, cost: price, ok, short: can && s.gold < price, kind: can ? k : undefined, input: can ? { kind: "build", plot: free, building: k } : null });
    }
    // Powder: bought at once at the working magazine.
    if (s.powder !== null) {
      const why = powderBuyWhy(s.powder ?? null, s.gold);
      out.push({ label: `Powder, ${POWDER.buy.charges} for ${POWDER.buy.gold} gold`, icon: "keg", group: "Supplies", detail: why || "Into the magazine at once", cost: POWDER.buy.gold, ok: !why, short: why.startsWith("Not enough gold"), input: { kind: "powder" } });
    }
    // 5.7: men for gold, over and above what the barracks send: a company, or a giant where the nation has them.
    if (s.hire) for (const what of HIRE_KINDS) {
      if (what === "giant" && !s.nation?.giants.every) continue;
      const cost = HIRE.price[what], home = this.plots.some((v) => v.kind >= 0 && BUILDING_KINDS[v.kind] === "barracks" && v.state === STANDING);
      const why = !home ? "No barracks stands for them to come to" : what === "giant" && !s.hire.giant ? "No more of them for now" : s.hire.wait > 0 ? "The last ones have only just come" : "";
      out.push({ label: what === "giant" ? "Hire a giant" : "Hire a company", icon: "men", group: "Supplies", detail: why || "At the gate at once", cost, ok: !why && s.gold >= cost, short: !why && s.gold < cost, input: { kind: "hire", what } });
    }
    // Guns: one row for the next empty place on the wall and one for the second mortar's (a place pressed in the rack opens its own page).
    const down = (slot: number) => s.mountDown?.[slot] === true;
    const mortarOnly = (e: Emplacement) => e.allowed?.length === 1 && e.allowed[0] === "mortar";
    const full = s.guns.filter((e) => !e.empty).length >= GUNS_MOST;
    const free = full ? [] : s.guns.map((e, slot) => ({ e, slot })).filter((x) => x.e.empty && x.e.allowed?.length);
    const wall = free.filter((x) => !mortarOnly(x.e)), pit = free.filter((x) => mortarOnly(x.e));
    const next = wall.find((x) => !down(x.slot)) ?? wall[0];
    if (next) {
      const cheapest = Math.min(...(next.e.allowed ?? []).map((k) => WEAPON_COST[k])), out1 = down(next.slot);
      out.push({ label: "A gun for the wall", icon: "gun", group: "Guns", short: !out1 && s.gold < cheapest, detail: out1 ? "Its masonry is down: masons first" : "Long gun, chain shot or swivel", cost: cheapest, from: true, ok: !out1 && s.gold >= cheapest, input: null, sub: SLOT + next.slot });
    }
    const second = pit.find((x) => !down(x.slot)) ?? pit[0];
    if (second) {
      const cost = WEAPON_COST.mortar, out1 = down(second.slot);
      out.push({ label: "A second mortar", icon: "mortar", group: "Guns", short: !out1 && s.gold < cost, detail: out1 ? "Its masonry is down: masons first" : gunBlurb("mortar"), cost, ok: !out1 && s.gold >= cost, input: { kind: "buy", emplacement: second.e.id, weapon: "mortar" } });
    }
    // Upgrades need a foundry: no row for what cannot be had yet.
    if (s.foundry && s.guns.some((e) => !e.empty && !e.upgrade && upgradesFor(e.weapon).length)) {
      out.push({ label: s.nation?.powder === false ? "Better an engine" : "Better a gun", icon: "upgrade", group: "Works", detail: "One upgrade for each", cost: 0, ok: true, input: null, sub: UPGRADE_LIST });
    }
    // 3.4: the keep's buttresses, a page of four faces (front, back, left, right).
    if (s.buttresses) out.push({ label: "Buttress the keep", icon: "buttress", group: "Works", detail: "Stone against the side you choose", cost: BUTTRESS.gold, ok: s.buttresses.some((b) => b === 0) && s.gold >= BUTTRESS.gold, short: s.buttresses.some((b) => b === 0) && s.gold < BUTTRESS.gold, input: null, sub: BUTTRESS_LIST });
    return out;
  }

  /** 3.4: the four faces of the keep, each bought once: Rising, then Up. */
  private buttressChoices(): Choice[] {
    const s = this.state;
    return BUTTRESS_FACES.map((face, i) => {
      const st = s.buttresses?.[i] ?? 0;
      const detail = st === 1 ? "Rising" : st === 2 ? "Up" : `Rises in ${Math.round(BUTTRESS.buildTicks / 60)} s; holds that face if its foot is cut`;
      return { label: `${face[0].toUpperCase()}${face.slice(1)} face`, icon: "buttress" as const, short: st === 0 && s.gold < BUTTRESS.gold, detail, cost: st === 0 ? BUTTRESS.gold : 0, ok: st === 0 && s.gold >= BUTTRESS.gold, pressed: st !== 0, input: st === 0 ? { kind: "buttress" as const, face } : null };
    });
  }

  /** The guns that can still take an upgrade. */
  private upgradeList(): Choice[] {
    const s = this.state;
    const out: Choice[] = [];
    s.guns.forEach((e, slot) => {
      if (e.empty || e.upgrade || !upgradesFor(e.weapon).length) return;
      const ups = upgradesFor(e.weapon);
      // (Where there are two of a kind, which.)
      const twin = s.guns.some((q) => q !== e && !q.empty && q.weapon === e.weapon);
      out.push({ label: `${WEAPONS[e.weapon].name}${twin && e.place ? `, ${e.place}` : ""}`, icon: "upgrade", detail: ups.map((u) => u.name).join(" or "), cost: Math.min(...ups.map((u) => u.cost)), from: true, ok: s.foundry, input: null, sub: SLOT + slot });
    });
    return out;
  }

  private gunChoices(e: Emplacement | null): Choice[] {
    const s = this.state;
    if (!e) return [];
    const id = e.id;
    if (e.empty) {
      // After M5: a gun stands on its masonry, so none can be bought for a slot whose masonry is down.
      const down = s.mountDown?.[s.guns.findIndex((g) => g.id === id)] === true;
      return (e.allowed ?? []).map((k: WeaponKind) => ({ label: WEAPONS[k].name, icon: WEAPON_ICON[k], short: !down && s.gold < WEAPON_COST[k], detail: down ? "Its masonry is down: masons first" : gunBlurb(k), cost: WEAPON_COST[k], ok: !down && s.gold >= WEAPON_COST[k], input: { kind: "buy" as const, emplacement: id, weapon: k } }));
    }
    return upgradesFor(e.weapon).map((u) => {
      const has = e.upgrade === u.kind;
      const ok = !e.upgrade && s.foundry && s.gold >= u.cost;
      const detail = has ? "Fitted" : e.upgrade ? `It has ${UPGRADES[e.upgrade as UpgradeKind].name}: one upgrade per gun` : !s.foundry ? `${u.blurb}. Needs a working Foundry` : u.blurb;
      return { label: u.name, icon: "upgrade" as const, short: !e.upgrade && s.foundry && s.gold < u.cost, detail, cost: has ? 0 : u.cost, ok, pressed: has, input: has ? null : { kind: "upgrade" as const, emplacement: id, upgrade: u.kind } };
    });
  }
}

function gunBlurb(k: WeaponKind): string {
  switch (k) {
    case "longGun":
      return "Flat and fast: breaks walls";
    case "mortar":
      return "High arc: roofs, keeps and waves";
    case "chainShot":
      return "Mows down ranks, sweeps gun crews";
    // (Their machines: a springald for men, a harpoon for everything that stands.)
    case "springald":
      return "Nails men to what is behind them";
    case "harpoon":
      return "Takes a rope along: what it sticks in comes down";
    case "catapult":
      return "A bucket of stones on a crowd";
    default:
      return "Grapeshot at close range";
  }
}
