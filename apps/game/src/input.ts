// Keyboard, mouse (pointer lock), wheel and gamepad, folded into one per-frame
// snapshot. The page turns it into aim changes and actions.

export interface Pressed {
  fire: boolean;
  next: boolean;
  prev: boolean;
  weapon: number; // 0..7 (M3: eight emplacements), or -1
  overview: boolean;
  shotCam: boolean;
  /** The impact cam (K): an inset on where your shot lands, on or off. */
  impact: boolean;
  /** Replay the last big moment while the match waits (X). */
  replay: boolean;
  /** Photo mode (O): in a replay or a waiting match, on or off. */
  photo: boolean;
  /** Photo mode: save a picture (C or Space), and step the clip back or forwards (comma or left, period or right). */
  photoShot: boolean;
  stepBack: boolean;
  stepFwd: boolean;
  /** 3.7: the gun's other round (R), and a round shot's spin (Shift and R). */
  round: boolean;
  spin: boolean;
  fuseUp: boolean;
  fuseDown: boolean;
  help: boolean;
  /** 3.6: the household panel (J). */
  household: boolean;
  mute: boolean;
  /** Show or hide where minions can walk. */
  nav: boolean;
  /** Leave the shot camera and go back to the gun. */
  skip: boolean;
  /** A key that turns the gun went down just now (W, A, S, D or an arrow): that asks for the gun as well. */
  turn: boolean;
  /** Orders for all your waves: Ctrl+1 advance, Ctrl+2 hold, Ctrl+3 push the breach (-1: none); the gamepad cycles them. */
  order: number;
  orderNext: boolean;
  /** Next route for your barracks' waves (L). */
  route: boolean;
  /** Switch a kind of repair on or off: Alt+1 gate, Alt+2 walls, Alt+3 towers, Alt+4 keep, Alt+5 works (-1: none). */
  repair: number;
  /** M3: the build wheel (B), and Backspace and Esc on their own (the wheel goes back or closes). */
  build: boolean;
  /** Pause or resume (P): Versus AI and the Practice range. */
  pause: boolean;
  back: boolean;
  esc: boolean;
  /** 3.2: T marks where your shot landed; F starts fire for effect (a mark's number follows); `other` is any key but F and the gun numbers (it cancels a half-typed salvo). */
  mark: boolean;
  salvo: boolean;
  other: boolean;
}

export class Input {
  /** Accumulated mouse movement in pixels since the last read (pointer locked only). */
  mouseX = 0;
  mouseY = 0;
  /** Wheel steps since the last read (positive = towards the user). */
  wheel = 0;
  wheelAlt = 0;
  zoomHeld = false;
  private keys = new Set<string>();
  private edges = new Set<string>();
  private padPrev: boolean[] = [];
  locked = false;
  /**
   * When the browser last refused to give the game the mouse (performance.now(), 0 for never): a click too
   * soon after Esc, or a page framed without pointer lock. The keys still aim; the page says so.
   */
  lockRefusedAt = 0;
  /** A click on the field was refused the mouse: this page may not have it, and the keys do the aiming. */
  clickRefused = false;
  private clickAt = -1e9;
  /** May a click on the field take the mouse for the gun now? (Not at the war table, where it picks and turns.) */
  mayTake: () => boolean = () => true;
  usedPad = false;
  /** The left mouse button is down with the gun taken (the mortar's charge goes in while it is held). */
  private mouse0 = false;
  /** A phone or a tablet: one finger aims, two look closer, and the page's fire button is the trigger. */
  touch = false;
  /** How far two fingers have spread since the last read (1: not at all), and how far they have gone together (px). */
  pinch = 1;
  panX = 0;
  panY = 0;
  /** Photo mode: the mouse stays free, and a drag on the field looks round (it never takes the mouse nor fires). */
  dragLook = false;
  private dragging = false;

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener("keydown", (e) => {
      // Ctrl+1, 2, 3 give orders, also with the order line or another field open (and must not switch the browser's tab or the weapon).
      if (e.ctrlKey && !e.altKey && !e.metaKey && (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3")) {
        e.preventDefault();
        if (!e.repeat) this.edges.add(`Order${e.code.slice(5)}`);
        return;
      }
      if (isTyping(e)) return;
      // Tab and Space are game keys: never let them move focus or press a focused button.
      if (e.code === "Tab" || e.code === "Space") e.preventDefault();
      // Alt+1 to 5 switch your masons' repairs (and must not type a character or switch the weapon).
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-5]$/.test(e.code)) {
        e.preventDefault();
        if (!e.repeat) this.edges.add(`Repair${e.code.slice(5)}`);
        return;
      }
      if (!e.repeat) this.edges.add(e.code);
      this.keys.add(e.code);
      this.usedPad = false;
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => {
      this.keys.clear();
      this.mouse0 = false;
    });
    canvas.addEventListener("mousedown", (e) => {
      if (this.touch) return; // the finger's own shadow
      if (this.dragLook) {
        this.dragging = true;
        return;
      }
      if (e.button === 0) {
        if (!this.locked) {
          if (!this.mayTake()) return;
          this.clickAt = performance.now();
          const refused = () => {
            this.lockRefusedAt = performance.now();
            this.clickRefused = true;
          };
          try {
            const p: unknown = canvas.requestPointerLock?.();
            if (p instanceof Promise) p.catch(refused);
          } catch {
            refused();
          }
        } else {
          this.edges.add("Mouse0");
          this.mouse0 = true;
        }
      }
      if (e.button === 2) this.zoomHeld = true;
    });
    window.addEventListener("mouseup", (e) => {
      this.dragging = false;
      if (e.button === 2) this.zoomHeld = false;
      if (e.button === 0) this.mouse0 = false;
    });
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) this.mouse0 = false;
      else {
        this.lockRefusedAt = 0;
        this.clickRefused = false;
      }
    });
    document.addEventListener("pointerlockerror", () => {
      this.lockRefusedAt = performance.now();
      if (this.lockRefusedAt - this.clickAt < 1000) this.clickRefused = true;
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.locked && !(this.dragLook && this.dragging)) return;
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
    });
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const s = Math.sign(e.deltaY);
        if (e.altKey) this.wheelAlt += s;
        else this.wheel += s;
      },
      { passive: false },
    );
  }

  down(code: string): boolean {
    return this.keys.has(code);
  }

  /** Take fingers instead of a mouse: the gun is always taken, and a drag on the field turns it. */
  useTouch() {
    this.touch = this.locked = true;
    const at = new Map<number, { x: number; y: number }>();
    const spread = () => {
      const [a, b] = [...at.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    this.canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse") return;
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    const up = (e: PointerEvent) => at.delete(e.pointerId);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("pointermove", (e) => {
      const was = at.get(e.pointerId);
      if (!was) return;
      if (at.size === 1) {
        this.mouseX += e.clientX - was.x;
        this.mouseY += e.clientY - was.y;
      }
      if (at.size === 2) {
        this.panX += (e.clientX - was.x) / 2;
        this.panY += (e.clientY - was.y) / 2;
      }
      const before = at.size === 2 ? spread() : 0;
      at.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (before > 12) this.pinch *= spread() / before;
    });
  }

  /** As if this key had been pressed. */
  press(code: string) {
    this.edges.add(code);
  }

  /** The page's fire button went down or came up. */
  trigger(on: boolean) {
    if (on) this.edges.add("Mouse0");
    this.mouse0 = on;
  }

  /** A button on the page stands in for a key held down (the mason's eye on a phone). */
  hold(code: string, on: boolean) {
    if (on) this.keys.add(code);
    else this.keys.delete(code);
  }

  /** Is a fire control held down now: Space, the mouse button with the gun taken, or the gamepad's right trigger? */
  fireHeld(): boolean {
    if (this.keys.has("Space") || this.mouse0) return true;
    const pad = this.gamepad();
    return !!pad && !!pad.buttons[7]?.pressed;
  }

  /** Axis from two keys: -1, 0 or 1. */
  axis(neg: string, pos: string): number {
    return (this.keys.has(pos) ? 1 : 0) - (this.keys.has(neg) ? 1 : 0);
  }

  gamepad(): Gamepad | null {
    const pads = navigator.getGamepads?.() ?? [];
    for (const p of pads) if (p && p.connected) return p;
    return null;
  }

  /** Edge-triggered actions since the last call. */
  read(): Pressed {
    const e = this.edges;
    const pad = this.gamepad();
    const b = pad ? pad.buttons.map((x) => x.pressed) : [];
    const edge = (i: number) => !!b[i] && !this.padPrev[i];
    if (pad && b.some(Boolean)) this.usedPad = true;
    let weapon = -1;
    for (let i = 0; i < 10; i++) if (e.has(`Digit${(i + 1) % 10}`)) weapon = i;
    const out: Pressed = {
      fire: e.has("Space") || e.has("Mouse0") || edge(7),
      next: e.has("KeyE") || edge(5),
      prev: e.has("KeyQ") || edge(4),
      weapon,
      overview: e.has("Tab") || edge(8),
      shotCam: e.has("KeyV") || edge(3),
      impact: e.has("KeyK"),
      replay: e.has("KeyX"),
      photo: e.has("KeyO"),
      photoShot: e.has("KeyC") || e.has("Space"),
      stepBack: e.has("Comma") || e.has("ArrowLeft"),
      stepFwd: e.has("Period") || e.has("ArrowRight"),
      round: (e.has("KeyR") && !this.keys.has("ShiftLeft") && !this.keys.has("ShiftRight")) || edge(2),
      spin: e.has("KeyR") && (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")),
      fuseUp: e.has("BracketRight") || edge(12),
      fuseDown: e.has("BracketLeft") || edge(13),
      help: e.has("KeyH") || edge(9),
      household: e.has("KeyJ"),
      mute: e.has("KeyM"),
      nav: e.has("KeyN"),
      skip: e.has("Escape") || e.has("Enter") || e.has("Backspace") || edge(1),
      turn: ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].some((k) => e.has(k)),
      order: e.has("Order1") ? 0 : e.has("Order2") ? 1 : e.has("Order3") ? 2 : -1,
      orderNext: edge(14),
      route: e.has("KeyL") || edge(15),
      repair: e.has("Repair1") ? 0 : e.has("Repair2") ? 1 : e.has("Repair3") ? 2 : e.has("Repair4") ? 3 : e.has("Repair5") ? 4 : -1,
      build: e.has("KeyB"),
      pause: e.has("KeyP"),
      back: e.has("Backspace"),
      esc: e.has("Escape"),
      mark: e.has("KeyT"),
      salvo: e.has("KeyF"),
      other: [...e].some((k) => k !== "KeyF" && !/^Digit\d$/.test(k)),
    };
    this.padPrev = b;
    e.clear();
    return out;
  }
}

/** Keys meant for a text field or a list on the page (a focused checkbox, slider or button is not typing: the game keeps its keys). */
function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  if (t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable) return true;
  if (t.tagName !== "INPUT") return false;
  const type = (t as HTMLInputElement).type;
  return type !== "checkbox" && type !== "radio" && type !== "range" && type !== "button";
}
