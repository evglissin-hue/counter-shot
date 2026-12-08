// One styled tooltip for the whole page. `title` attributes stay the source of truth (the checks and screen readers
// read them); while the pointer is on an element its title is stashed in `data-tip-title` so the browser's own slow,
// unstyled tooltip never shows, and it goes back the moment the pointer leaves. A trailing key in brackets, such as
// "(B)" or "(J, Esc)", is shown as keycaps on the right of the tip. The pure parts are exported and tested.

/** A title cut into its words and the keys named in a trailing bracket. */
export interface TipText {
  text: string;
  keys: string[];
}

const KEY_WORDS = new Set(["Esc", "Tab", "Space", "Enter", "Shift", "Ctrl", "Alt", "Backspace", "Click", "Wheel", "Up", "Down", "Left", "Right", "Home", "End", "Del"]);

/** Does this look like one key (B, 5, [, F1, Esc, Ctrl+1, Alt+1 to 5) rather than a word in a sentence? */
function isKey(part: string): boolean {
  if (part.length === 0 || part.length > 14) return false;
  if (KEY_WORDS.has(part)) return true;
  if (/^[A-Za-z0-9]$/.test(part) || /^[^A-Za-z0-9\s]{1,2}$/.test(part)) return true;
  if (/^F\d{1,2}$/.test(part)) return true;
  return /^(Ctrl|Alt|Shift)\+[^\s]{1,6}( to \d)?$/.test(part) || /^\d( to \d)?$/.test(part);
}

/** "Build (B)" gives { text: "Build", keys: ["B"] }; a bracket that is not the end of the title, or does not hold keys, is left alone. */
export function splitKeys(title: string): TipText {
  const m = /^(.*\S)\s*\(([^()]+)\)\s*$/s.exec(title);
  if (!m) return { text: title, keys: [] };
  const keys = m[2].split(",").map((k) => k.trim());
  if (!keys.every(isKey)) return { text: title, keys: [] };
  return { text: m[1], keys };
}

export interface Box {
  w: number;
  h: number;
}
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Where the tip goes: above the element, centred on it, or below when there is no room above; always `margin` inside the viewport. */
export function placeTip(tip: Box, target: Rect, view: Box, gap = 8, margin = 8): { left: number; top: number; below: boolean } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const above = target.top - gap - tip.h;
  const below = above < margin;
  const top = below ? target.top + target.height + gap : above;
  const left = target.left + target.width / 2 - tip.w / 2;
  return {
    left: clamp(left, margin, Math.max(margin, view.w - margin - tip.w)),
    top: clamp(top, margin, Math.max(margin, view.h - margin - tip.h)),
    below,
  };
}

/** The wait before a tip shows (ms). */
export const TIP_DELAY = 350;

/** Wire the tooltip to the page: `root` is the game's #app (the photo bar is covered too). Call once. */
export function initTooltips(root: HTMLElement): void {
  const tip = document.getElementById("tip");
  if (!tip) return;
  const photo = document.getElementById("photo");
  const inScope = (el: Element) => root.contains(el) || !!photo?.contains(el);
  let active: HTMLElement | null = null;
  let shown = false;
  let timer = 0;
  let lastHide = -1e9;
  let observer: MutationObserver | null = null;

  const titleOf = (el: HTMLElement) => el.getAttribute("title") ?? el.dataset.tipTitle ?? "";
  const findTarget = (from: EventTarget | null): HTMLElement | null => {
    let el = from instanceof Element ? from : null;
    while (el && el !== document.body) {
      if (el === tip) return null;
      if (el instanceof HTMLElement && inScope(el) && titleOf(el).trim() !== "") return el;
      el = el.parentElement;
    }
    return null;
  };

  const stash = (el: HTMLElement) => {
    const t = el.getAttribute("title");
    if (t !== null && t.trim() !== "") {
      el.dataset.tipTitle = t;
      el.removeAttribute("title");
    }
  };
  const unstash = (el: HTMLElement) => {
    const t = el.dataset.tipTitle;
    if (t === undefined) return;
    delete el.dataset.tipTitle;
    // A title the page set while it was stashed wins.
    if (!el.hasAttribute("title")) el.setAttribute("title", t);
  };

  const draw = () => {
    if (!active) return;
    const { text, keys } = splitKeys(active.dataset.tipTitle ?? "");
    tip.textContent = "";
    const span = document.createElement("span");
    span.className = "tip-text";
    span.textContent = text;
    tip.append(span);
    if (keys.length) {
      const k = document.createElement("span");
      k.className = "tip-keys";
      for (const key of keys) {
        const kbd = document.createElement("kbd");
        kbd.textContent = key;
        k.append(kbd);
      }
      tip.append(k);
    }
    tip.hidden = false;
    tip.classList.remove("on");
    const r = active.getBoundingClientRect();
    const b = tip.getBoundingClientRect();
    const p = placeTip({ w: b.width, h: b.height }, { left: r.left, top: r.top, width: r.width, height: r.height }, { w: window.innerWidth, h: window.innerHeight });
    tip.style.left = `${Math.round(p.left)}px`;
    tip.style.top = `${Math.round(p.top)}px`;
    tip.classList.toggle("below", p.below);
    void tip.offsetWidth;
    tip.classList.add("on");
    shown = true;
  };

  const hide = () => {
    clearTimeout(timer);
    observer?.disconnect();
    observer = null;
    if (shown) lastHide = performance.now();
    shown = false;
    tip.hidden = true;
    tip.classList.remove("on");
    const el = active;
    active = null;
    if (el) unstash(el);
  };

  const activate = (el: HTMLElement) => {
    const quick = shown || performance.now() - lastHide < 250;
    hide();
    active = el;
    stash(el);
    // The page rewrites titles as it goes (the HUD does, every few frames): the new one wins.
    observer = new MutationObserver(() => {
      if (!active) return;
      if (active.getAttribute("title") === null) return;
      stash(active);
      if (shown) draw();
    });
    observer.observe(el, { attributes: true, attributeFilter: ["title"] });
    timer = window.setTimeout(draw, quick ? 0 : TIP_DELAY);
  };

  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch" || document.pointerLockElement) return;
    const el = findTarget(e.target);
    if (el === active) return;
    if (!el) hide();
    else activate(el);
  });
  document.addEventListener("pointerout", (e) => {
    if (!active) return;
    const to = e.relatedTarget instanceof Node ? e.relatedTarget : null;
    if (to && active.contains(to)) return;
    hide();
  });
  document.addEventListener("pointerdown", hide, true);
  document.addEventListener("keydown", hide, true);
  document.addEventListener("pointerlockchange", hide);
  window.addEventListener("blur", hide);
  window.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
}
