// The field: all the page shows while you are at the guns. One line at the top
// (what to do, and how far it has come), your guns along the bottom, one voice
// between them, and the purse only where a siege has gold to spend. All of it is
// one family: chalk lines of one weight, and wherever something fills (a gun
// loading, the gold coming in, a count) the same line under it. What has not
// changed for a while goes quiet. The page
// hands it a FieldState a few times a second; it touches the DOM only where
// something changed. The old panels (orders, repairs, the build menu, the
// minimap) live on the war table; this file moves the ones it needs.

import { PURSE_LINES, type PurseLine, type Round, type WeaponKind } from "@keepfall/content";
import { BANNER, COIN, FLAME, GIANT, GUN_ART, HILL, HILL_GUN, PUFF, TOWER, WAGON, WAX } from "./art";
import type { Line } from "./voice";

export interface GunToken {
  /** The key it answers to (rack.ts). */
  n: number;
  weapon: WeaponKind | null;
  name: string;
  /** 0..1 loaded (one that is out: how far its crew is with bringing it back; the hill's gun while it is not yours: how far your men are with taking it). */
  load: number;
  state: "ready" | "loading" | "out" | "dry" | "nocrew" | "empty";
  /** Seconds until a gun that is out is back (0: it is not out, or its wait hangs on gold or masons). */
  wait: number;
  /** Shots left in its box, of how many (powder only). */
  pips: [number, number] | null;
  /** 3.7: the round it is loaded with: its own (0), one that burns (1) or one that smokes (2); null where it has no other to hand. */
  round: Round | null;
  /** 3.7: its crew would fire, but sees nobody for the smoke. */
  blind: boolean;
  /** 5.2: it stands on the hill. */
  hill: boolean;
  /** ... and it is not yours now, but can be: who has the hill (null: it is yours, or there is none to be had). It shows all the same, so that you know what there is to take. */
  take: "ours" | "theirs" | "nobody" | null;
  /** The enemy's men are on their way up to it (the hill). */
  fought: boolean;
  /** The next gun would be bought for this place. */
  buy: boolean;
}

/** The purse in the sergeant's hands (purse.ts): what the gold goes to first, and what it is being put by for. */
export interface PurseShown {
  lines: ReadonlyArray<PurseLine>;
  line: PurseLine;
  /** "a barracks" ("": the castle has everything). */
  next: string;
  cost: number;
  /** How far the gold has come towards it (0 to 1). */
  share: number;
  /** 5.5: ours is a nation without a gun to its name: its machines are engines. */
  engines?: boolean;
}

export interface FieldState {
  /** Playing, with no page over the field. */
  on: boolean;
  view: "sight" | "overview";
  order: string;
  /** A mark for each of a few (towers, guns, wagons), a share of time left with its clock, a hill to be kept until the bell (whose men have it, and how far others are with taking it), or a count of many (timbers burnt, men down). */
  goal: { kind: "pips"; of: keyof typeof ONE_OF; done: number; need: number } | { kind: "clock"; left: number; share: number } | { kind: "hill"; left: number; holder: "ours" | "theirs" | "nobody"; taking: number } | { kind: "share"; done: number; need: number; of: "fire" | "men"; /** Alight now: on its way to being done. */ going: number } | null;
  /** Floors under each banner and how sound the top one is (yours first), when a keep is at stake. */
  keeps: Array<{ floors: number; sound: number; name: string }> | null;
  clock: string;
  /** Phase 5: the bell is near (a duel's last half minute). */
  late: boolean;
  guns: GunToken[];
  current: number;
  rack: boolean;
  /** The war table has something to order. */
  table: boolean;
  gold: number | null;
  income: number;
  /** null: the captain buys by hand (a setting), and the purse opens the ledger. */
  purse: PurseShown | null;
  /** 5.2: the pay that comes by road, for the war table: seconds to your next wagon, and how many wait in the hills because the enemy is on the road (null: none comes, or you are at a gun). */
  pay: { next: number; waiting: number } | null;
  /** The volley: none to order, ready, or seconds until it is. */
  volley: "none" | "ready" | number;
  line: Line | null;
  hint: { keys: string[]; text: string } | null;
  seals: readonly number[] | null;
  sealText: readonly string[] | null;
  /** Which of them are yours until you lose them. */
  sealHeld: readonly boolean[] | null;
  /** The trigger's word (a phone): what a press does now, and whether it can. */
  trigger: { word: string; ready: boolean } | null;
  /** Looking through the glass (a phone), and whether this siege has the mason's eye. */
  glass: boolean;
  eye: boolean;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ""): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

export interface FieldActions {
  pick(slot: number): void;
  menu(): void;
  table(): void;
  build(): void;
  /** What the gold goes to first. */
  line(line: PurseLine): void;
  volley(): void;
  /** A phone's trigger went down or came up; its glass was tapped; its eye was pressed or let go. */
  trigger(on: boolean): void;
  glass(): void;
  eye(on: boolean): void;
}

const LINE_NAME: Record<PurseLine, [string, string]> = {
  men: ["Men", "Barracks first: more companies"],
  guns: ["Guns", "Guns first: better ones, not more of them"],
  walls: ["Walls", "Walls first: masons on everything, and piers for the keep"],
};

/** What a siege is after, one by one. */
const ONE_OF = { towers: TOWER, guns: GUN_ART.longGun, wagons: WAGON, giants: GIANT };

const GLASS = '<svg class="art" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="10" cy="10" r="6.2"/><path d="m14.8 14.8 6 6"/></svg>';
const EYE = '<svg class="art" viewBox="0 0 28 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><path d="M2 10C6 4 10 2.4 14 2.4S22 4 26 10c-4 6-8 7.600-12 7.600S6 16 2 10z"/><circle cx="14" cy="10" r="3.600" fill="currentColor" stroke="none"/></svg>';

export class Field {
  readonly root = el("div", "field");
  private top = el("div", "f-top");
  private order = el("div", "f-order");
  private orderText = el("span", "f-order-text");
  private goal = el("span", "f-goal");
  private keeps = el("div", "f-keeps");
  private clock = el("span", "f-clock");
  private mine = el("span", "f-keep mine");
  private theirs = el("span", "f-keep theirs");
  private seals = el("div", "f-seals");
  private foot = el("div", "f-foot");
  private voice = el("p", "f-voice");
  private hint = el("div", "f-hint");
  private rack = el("div", "f-rack");
  private purse = el("div", "f-purse");
  private gold = el("b", "");
  private rate = el("small", "");
  private pay = el("small", "f-pay");
  private build = el("button", "f-build", "Build <kbd>B</kbd>");
  private lines = el("div", "f-lines");
  private lineBtns = new Map<PurseLine, HTMLButtonElement>();
  private hadGold = 0;
  private holder = "";
  private volley = el("button", "f-volley");
  private menu = el("button", "f-menu", '<i></i><i></i><i></i>');
  private table = el("button", "f-table");
  private trig = el("button", "f-trigger", `${WAX}<span></span>`);
  private glass = el("button", "f-glass", GLASS);
  private eye = el("button", "f-glass f-eye", EYE);
  readonly right = el("div", "f-right");
  private tokens: HTMLButtonElement[] = [];
  private seen = new Map<HTMLElement, string>();
  private lineKey = "";
  /** Parts of the page in which something has just changed, and when they go quiet again. */
  private stirred = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  constructor(host: HTMLElement, private act: FieldActions) {
    this.order.append(this.orderText, this.goal);
    this.keeps.append(this.mine, this.clock, this.theirs);
    this.top.append(this.keeps, this.order, this.seals);
    this.foot.append(this.voice, this.hint, this.rack);
    this.purse.innerHTML = COIN;
    this.lines.setAttribute("role", "group");
    this.lines.setAttribute("aria-label", "What the gold goes to first (B)");
    for (const l of PURSE_LINES) {
      const b = el("button", "f-line", `<span>${LINE_NAME[l][0]}</span><i></i>`);
      b.title = `${LINE_NAME[l][1]} (B goes round the three)`;
      this.lineBtns.set(l, b);
      this.lines.append(b);
    }
    this.lines.append(el("kbd", "", "B"));
    this.build.title = "Build, buy guns and upgrades (B)";
    this.purse.append(this.gold, this.rate, this.lines, this.build, this.pay);
    this.volley.innerHTML = "<b>Volley</b><kbd>F</kbd>";
    this.volley.title = "Every gun that can reach it fires where your last shot fell (F)";
    this.menu.title = "Pause (Esc or P)";
    this.menu.setAttribute("aria-label", "Pause");
    this.table.title = "The war table (Tab)";
    this.voice.setAttribute("role", "status");
    this.voice.setAttribute("aria-live", "polite");
    this.glass.setAttribute("aria-label", "Look closer");
    this.eye.setAttribute("aria-label", "Hold for the mason's eye");
    this.root.append(this.top, this.foot, this.purse, this.volley, this.right, this.menu, this.table, this.trig, this.glass, this.eye);
    host.append(this.root);
    const press = (b: HTMLElement, fn: () => void) =>
      b.addEventListener("click", () => {
        b.blur();
        fn();
      });
    press(this.menu, () => this.act.menu());
    press(this.table, () => this.act.table());
    press(this.build, () => this.act.build());
    for (const [l, b] of this.lineBtns) press(b, () => this.act.line(l));
    press(this.volley, () => this.act.volley());
    press(this.glass, () => this.act.glass());
    // Held buttons: the trigger (a mortar charges while it is down) and the eye.
    const held = (b: HTMLElement, fn: (on: boolean) => void) => {
      let on = false;
      b.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        try {
          b.setPointerCapture?.(e.pointerId);
        } catch {
          // the finger is already gone
        }
        on = true;
        fn(true);
      });
      const up = () => {
        if (on) fn(false);
        on = false;
      };
      b.addEventListener("pointerup", up);
      b.addEventListener("pointercancel", up);
      b.addEventListener("contextmenu", (e) => e.preventDefault());
    };
    held(this.trig, (on) => this.act.trigger(on));
    held(this.eye, (on) => this.act.eye(on));
  }

  /** Set a node's HTML when it changed; the part of the page it is in stands out for a while (not for what only ticks on: a clock, the gold). */
  private set(e: HTMLElement, html: string, ticks = false) {
    if (this.seen.get(e) === html) return;
    this.seen.set(e, html);
    e.innerHTML = html;
    if (!ticks) this.stir(e);
  }

  private stir(e: HTMLElement) {
    const part = [this.top, this.purse, this.table].find((p) => p.contains(e));
    if (!part) return;
    clearTimeout(this.stirred.get(part));
    part.classList.add("stirred");
    this.stirred.set(part, setTimeout(() => part.classList.remove("stirred"), 6000));
  }

  private show(e: HTMLElement, on: boolean) {
    if (e.hidden === on) e.hidden = !on;
  }

  /** A keep: its three storeys, the top one as full as it is sound, and only a dotted line where one has come down. */
  private keepHtml(k: { floors: number; sound: number; name: string }): string {
    let s = "";
    for (let f = 2; f >= 0; f--) s += `<i class="${f >= k.floors ? "gone" : f === k.floors - 1 ? "crown" : ""}" style="--s:${f === k.floors - 1 ? Math.max(0.12, Math.round(k.sound * 12) / 12) : 1}"></i>`;
    return `<small>${k.name}</small><span class="f-tower">${s}</span>`;
  }

  update(s: FieldState) {
    this.show(this.root, s.on);
    if (!s.on) return;
    const sight = s.view === "sight";
    this.root.classList.toggle("at-table", !sight);
    this.set(this.orderText, s.order);
    this.show(this.order, s.order !== "");
    // The goal.
    const g = s.goal;
    this.show(this.goal, !!g && !(g.kind === "pips" && g.need <= 1));
    if (g?.kind === "pips") {
      // One of each for every one of them, struck out as it comes down.
      let h = "";
      for (let k = 0; k < g.need; k++) h += `<i class="${k < g.done ? (k === g.done - 1 ? "on new" : "on") : ""}">${ONE_OF[g.of]}</i>`;
      this.set(this.goal, h);
      this.goal.className = "f-goal pips";
    } else if (g?.kind === "clock") {
      const m = Math.floor(g.left / 60);
      this.set(this.goal, `${m}:${String(Math.floor(g.left % 60)).padStart(2, "0")}`, true);
      this.goal.className = `f-goal clock${g.left <= 30 ? " late" : ""}`;
    } else if (g?.kind === "hill") {
      // Whose flag is on it, the time it has to stay there, and a line under them while others are taking it down.
      if (this.holder !== g.holder) {
        this.holder = g.holder;
        this.stir(this.goal);
      }
      this.set(this.goal, `${HILL}<span>${Math.floor(g.left / 60)}:${String(Math.floor(g.left % 60)).padStart(2, "0")}</span><i></i>`, true);
      this.goal.className = `f-goal hill ${g.holder}${g.taking > 0 ? " taking" : ""}${g.left <= 30 ? " late" : ""}`;
      this.goal.style.setProperty("--s", String(Math.round(g.taking * 50) / 50));
    } else if (g?.kind === "share") {
      this.set(this.goal, `${g.of === "fire" ? FLAME : ""}<b>${g.done}</b><small>of ${g.need}</small><i></i>`);
      this.goal.className = `f-goal share ${g.of}`;
      this.goal.style.setProperty("--s", String(Math.round((g.done / g.need) * 100) / 100));
      this.goal.style.setProperty("--g", String(Math.round(Math.min(1, (g.done + g.going) / g.need) * 100) / 100));
    }
    this.show(this.keeps, !!s.keeps);
    if (s.keeps) {
      this.set(this.mine, this.keepHtml(s.keeps[0]));
      this.set(this.theirs, this.keepHtml(s.keeps[1]));
      this.set(this.clock, s.clock, true);
      this.clock.classList.toggle("late", s.late);
    }
    // The three honours: wax while it is yours to keep (and once it is earned), a ring for one still to be done, struck out once lost.
    this.show(this.seals, !!s.seals);
    if (s.seals) this.set(this.seals, s.seals.map((k, i) => `<i class="${k > 0 ? "won" : k < 0 ? "lost" : s.sealHeld?.[i] ? "held" : ""}" title="${s.sealText?.[i] ?? ""}"></i>`).join(""));
    // The guns.
    this.show(this.rack, sight && s.guns.some((t) => t.weapon));
    this.rack.classList.toggle("solo", !s.rack);
    if (sight) this.guns(s);
    this.show(this.purse, s.gold !== null);
    if (s.gold !== null) {
      const p = s.purse;
      this.set(this.gold, String(s.gold), true);
      this.set(this.rate, p ? (p.next ? `<span class="nx">next, </span>${p.next} at ${p.cost}` : "the castle has everything") : s.income > 0 ? `+${s.income.toFixed(1)} a second` : "");
      this.show(this.build, !p);
      this.show(this.lines, !!p);
      if (p)
        for (const [l, b] of this.lineBtns) {
          this.show(b, p.lines.includes(l));
          if (l === "guns") this.set(b.firstElementChild as HTMLElement, p.engines ? "Engines" : LINE_NAME.guns[0], true);
          const on = l === p.line;
          if (b.getAttribute("aria-pressed") !== String(on)) {
            b.setAttribute("aria-pressed", String(on));
            this.stir(b);
          }
          const share = on ? String(Math.round(p.share * 100) / 100) : "0";
          if (b.style.getPropertyValue("--s") !== share) b.style.setProperty("--s", share);
        }
      this.show(this.pay, !!s.pay);
      if (s.pay) this.set(this.pay, `${WAGON}${s.pay.waiting > 0 ? `${s.pay.waiting === 1 ? "One wagon waits" : `${s.pay.waiting} wagons wait`} for a clear road` : `the next wagon in 0:${String(Math.min(59, Math.ceil(s.pay.next))).padStart(2, "0")}`}`, true);
      // Gold laid out: the coin turns over.
      if (p && this.hadGold - s.gold >= 50) {
        this.purse.classList.remove("spent");
        void this.purse.offsetWidth;
        this.purse.classList.add("spent");
      }
      this.hadGold = s.gold;
    }
    this.show(this.volley, s.volley !== "none" && sight);
    if (s.volley !== "none") {
      const wait = typeof s.volley === "number";
      this.volley.classList.toggle("wait", wait);
      this.set(this.volley, wait ? `<b>Volley</b><small>${Math.ceil(s.volley as number)} s</small>` : "<b>Volley</b><kbd>F</kbd>");
    }
    this.show(this.table, s.table);
    this.show(this.trig, sight && !!s.trigger);
    if (s.trigger) {
      this.set(this.trig.lastElementChild as HTMLElement, s.trigger.word);
      this.trig.classList.toggle("wait", !s.trigger.ready);
    }
    this.show(this.glass, sight && !!s.trigger);
    this.glass.classList.toggle("on", s.glass);
    this.show(this.eye, sight && !!s.trigger && s.eye);
    this.set(this.table, sight ? `${BANNER}<span>War table</span><kbd>Tab</kbd>` : `${GUN_ART.longGun}<span>To the guns</span><kbd>Tab</kbd>`);
    // The voice.
    const L = s.line;
    const key = L ? `${L.until}|${L.text}` : "";
    if (key !== this.lineKey) {
      this.lineKey = key;
      this.voice.classList.remove("in", "good", "bad", "now");
      if (L) {
        this.voice.textContent = L.text;
        if (L.tone !== "info") this.voice.classList.add(L.tone);
        if (L.prio === 3) this.voice.classList.add("now");
        void this.voice.offsetWidth; // restart the fade
        this.voice.classList.add("in");
      }
    }
    this.show(this.hint, !!s.hint);
    if (s.hint) this.set(this.hint, `${s.hint.keys.map((k) => `<kbd>${k}</kbd>`).join("")}<span>${s.hint.text}</span>`);
  }

  private guns(s: FieldState) {
    if (this.tokens.length !== s.guns.length) {
      this.rack.textContent = "";
      this.tokens = s.guns.map((_, i) => {
        const b = el("button", "gt");
        b.addEventListener("click", () => {
          b.blur();
          this.act.pick(i);
        });
        this.rack.append(b);
        return b;
      });
      this.seen.clear();
    }
    // Where guns can be bought, one empty place shows: the next.
    const next = s.gold !== null ? s.guns.findIndex((t) => t.weapon === null && t.buy) : -1;
    s.guns.forEach((t, i) => {
      const b = this.tokens[i];
      this.show(b, t.weapon !== null || t.take !== null || i === next || i === s.current);
      const cls = `gt ${t.state}${t.take ? ` take ${t.take}${t.load > 0 ? " digging" : ""}` : ""}${t.fought ? " fought" : ""}${i === s.current ? " on" : ""}`;
      if (b.className !== cls) b.className = cls;
      const load = String(Math.round(t.load * 60) / 60);
      if (b.style.getPropertyValue("--load") !== load) b.style.setProperty("--load", load);
      let pips = "";
      // (A shot in its box is a stroke of a second line, under the one that says it is loaded.)
      if (t.pips && t.pips[1] > 0) for (let k = 0; k < t.pips[1]; k++) pips += `<i class="${k < t.pips[0] ? "on" : ""}"></i>`;
      // 3.7: a flame by a gun that has another round to hand, burning when that is what it is loaded with (a puff of smoke for a smoke shell).
      const flame = t.round !== null && t.weapon ? `<span class="gt-round${t.round === 2 ? " puff" : t.round ? " lit" : ""}">${t.round === 2 ? PUFF : FLAME}</span>` : "";
      const blind = t.blind && t.weapon ? `<span class="gt-blind">${PUFF}</span>` : "";
      this.set(b, `${t.weapon || t.take ? (t.hill ? HILL_GUN : GUN_ART[t.weapon!]) : '<span class="gt-plus">+</span>'}<span class="gt-load"></span><span class="gt-n">${t.n % 10}</span>${pips ? `<span class="gt-pips">${pips}</span>` : ""}${flame}${blind}<span class="gt-name">${i === s.current && t.wait > 0 ? `Back in ${t.wait} s` : t.name}</span>`);
      const title = t.weapon ? (t.state === "out" ? `${t.name}: out${t.wait > 0 ? ", its crew is bringing it back" : ""}` : t.blind ? `${t.name}: its crew cannot see for smoke` : t.name) : t.take ? "The hill: whoever has his men up there has the great gun" : "Empty: buy a gun for this place";
      if (b.title !== title) {
        b.title = title;
        b.setAttribute("aria-label", title);
      }
    });
  }
}
