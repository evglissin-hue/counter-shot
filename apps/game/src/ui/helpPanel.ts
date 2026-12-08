/**
 * The quality pass: the Controls and Settings drawer (two tabs, slider read-outs), the pause card's buttons and the
 * full screen button. Page only: nothing here feeds the match.
 */
import { icon } from "./icons";

export type HelpTab = "controls" | "settings";
export const HELP_TABS: readonly HelpTab[] = ["controls", "settings"];

/** The tab an arrow key moves to from `current` (Left and Right wrap; Home and End jump), or null for any other key. */
export function nextTab(current: HelpTab, key: string): HelpTab | null {
  const i = HELP_TABS.indexOf(current);
  const n = HELP_TABS.length;
  if (key === "ArrowRight") return HELP_TABS[(i + 1) % n];
  if (key === "ArrowLeft") return HELP_TABS[(i + n - 1) % n];
  if (key === "Home") return HELP_TABS[0];
  if (key === "End") return HELP_TABS[n - 1];
  return null;
}

/** A slider's read-out: "percent" shows a whole number with a % ("80%"), "speed" a factor to one place ("1.0x"). */
export function readoutText(kind: string, value: string | number): string {
  const v = typeof value === "string" && value.trim() === "" ? NaN : Number(value);
  if (!Number.isFinite(v)) return "";
  if (kind === "speed") return `${(Math.round(v * 10) / 10).toFixed(1)}x`;
  return `${Math.round(v)}%`;
}

export interface HelpPanelHooks {
  /** Resume the match (the pause card's Resume). */
  resume: () => void;
}

/** Wires the drawer, the pause card and the full screen button. The tab last open is kept for the visit only. */
export class HelpPanel {
  private tab: HelpTab = "controls";
  private readonly el: HTMLElement;

  constructor(hooks: HelpPanelHooks) {
    this.el = byId("help");
    for (const t of HELP_TABS) {
      const b = tabBtn(t);
      b.addEventListener("click", () => {
        this.show(t);
        b.blur();
      });
      b.addEventListener("keydown", (e) => {
        const to = nextTab(t, e.key);
        if (!to) return;
        // The game reads arrows too: this one is the tab list's.
        e.preventDefault();
        e.stopPropagation();
        this.show(to);
        tabBtn(to).focus();
      });
    }
    byId("help-btn").addEventListener("click", () => {
      this.toggle();
      byId("help-btn").blur();
    });
    byId("help-close").addEventListener("click", () => this.close());
    this.el.addEventListener("input", () => this.syncReadouts());
    this.el.addEventListener("change", () => this.syncReadouts());

    byId("pause-resume").addEventListener("click", () => {
      byId("pause-resume").blur();
      hooks.resume();
    });
    byId("pause-controls").addEventListener("click", () => {
      byId("pause-controls").blur();
      this.open("controls");
    });
    byId("pause-menu").addEventListener("click", () => {
      byId("pause-menu").blur();
      byId("menu-btn").click();
    });

    this.initFullscreen();
    this.show(this.tab);
    this.syncReadouts();
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }

  /** Open the drawer, on `tab` if given, else on the tab last open. */
  open(tab?: HelpTab): void {
    this.show(tab ?? this.tab);
    this.syncReadouts();
    this.el.hidden = false;
  }

  close(): void {
    this.el.hidden = true;
    const f = document.activeElement;
    if (f instanceof HTMLElement && this.el.contains(f)) f.blur();
  }

  toggle(): void {
    if (this.el.hidden) this.open();
    else this.close();
  }

  /** Bring every slider's read-out in step with its value (main.ts sets the values at load). */
  syncReadouts(): void {
    for (const out of this.el.querySelectorAll<HTMLOutputElement>("output.readout")) {
      const id = out.htmlFor.value;
      const input = id ? document.getElementById(id) : null;
      if (input instanceof HTMLInputElement) out.textContent = readoutText(out.dataset.readout ?? "percent", input.value);
    }
  }

  private show(t: HelpTab): void {
    const moved = t !== this.tab;
    this.tab = t;
    for (const k of HELP_TABS) {
      const on = k === t;
      const b = tabBtn(k);
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
      byId(`help-${k}`).hidden = !on;
    }
    const body = this.el.querySelector<HTMLElement>(".dbody");
    if (body && moved) body.scrollTop = 0;
  }

  private initFullscreen(): void {
    const btn = byId("fs-btn");
    if (!document.fullscreenEnabled) return;
    btn.hidden = false;
    const sync = () => {
      const on = !!document.fullscreenElement;
      const label = on ? "Leave full screen" : "Full screen";
      btn.innerHTML = icon(on ? "shrink" : "expand");
      btn.title = label;
      btn.setAttribute("aria-label", label);
    };
    btn.addEventListener("click", () => {
      btn.blur();
      // An embedded page may refuse: then nothing happens.
      const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      p?.catch(() => {});
    });
    document.addEventListener("fullscreenchange", sync);
    sync();
  }
}

function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} is missing`);
  return el;
}

function tabBtn(t: HelpTab): HTMLElement {
  return byId(`help-tab-${t}`);
}
