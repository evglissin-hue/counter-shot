// The quality pass: short tips for the title screen and the loading screen,
// each true of the game as built (the Controls list and the phase 3 specs).
// The order is a stable shuffle from a seed; the page seeds it from the clock.

export type TipWhere = "menu" | "loading" | "both";

export interface Tip {
  text: string;
  where: TipWhere;
}

export const TIPS: Tip[] = [
  { text: "Bring down the three floors of the enemy keep and the match is yours.", where: "both" },
  { text: "Hold the enemy courtyard for 40 seconds with more men inside than its defenders to storm it.", where: "both" },
  { text: "A gun falls with its wall. In a battle it is back on timber after a minute, until the next ball that finds it.", where: "both" },
  { text: "Chain shot sweeps a gun's crew away. With no crew it no longer fires on its own.", where: "both" },
  { text: "Hold the hill and the great gun is yours: two tonnes of stone at their walls, once a minute.", where: "both" },
  { text: "Your men on the hill lay the great gun at the keep. Take it yourself (5) and you choose.", where: "both" },
  { text: "A mortar shell on the hilltop clears it better than twelve men with pikes.", where: "loading" },
  { text: "Press T when your shot lands to mark the spot. Guns nobody rides shoot true on marked ground.", where: "menu" },
  { text: "F then a mark's number: every gun of yours that bears fires there.", where: "menu" },
  { text: "The mortar: hold Space, let go to fire. The distances are on the arc; how far off a thing is, you judge.", where: "both" },
  { text: "The long gun's cross is a hundred metres. The marks below it are for shots of 125, 150 and 175.", where: "both" },
  { text: "Too low? Lift the gun until the next mark down lies on the thing you are after.", where: "loading" },
  { text: "Mind the wind dial: up is the way you aim, and a strong wind carries a ball wide.", where: "both" },
  { text: "A gun burns powder with every shot. Boys carry kegs to it from the magazine.", where: "both" },
  { text: "A magazine full of powder is the best target in the valley: a shell inside sets it all off.", where: "both" },
  { text: "A powder boy knocked down with a keg on his shoulder sets it off where he falls.", where: "loading" },
  { text: "Hold C to see how near a keep or tower is to falling, and which way it would go.", where: "menu" },
  { text: "Cut a tower's foot on one side and it topples towards the cut.", where: "both" },
  { text: "A stone pier against the keep widens its footing on that side. Put the walls first and the masons raise them.", where: "both" },
  { text: "Knock down their bell and their guns see your men late.", where: "both" },
  { text: "Without their crane, enemy masons can only rebuild the lowest courses.", where: "loading" },
  { text: "Bring down their signal mast and new orders reach only the waves that muster after it.", where: "both" },
  { text: "A spotter's tower makes your marks last longer and lets every gun of yours share them.", where: "both" },
  { text: "With a spotter's tower standing, the distance of what is under your cross is read out to you.", where: "both" },
  { text: "Press J to choose who the reserve replaces first: guns, walls or powder.", where: "menu" },
  { text: "A crew grows in skill with every shot its gun fires.", where: "loading" },
  { text: "The gun jumps when it fires. Lay it again before the next shot.", where: "both" },
  { text: "A seasoned crew holds the gun truer on its aim.", where: "both" },
  { text: "Aiming by eye is the rule. Settings can draw where a shot begins, or the whole of its flight.", where: "menu" },
  { text: "Settings has a brightness slider and a Gritty or Vivid look for the valley.", where: "menu" },
  { text: "Press L to send your waves down the left, centre or right road.", where: "menu" },
  { text: "Ctrl+2 holds your waves at midfield; Ctrl+3 pushes them through the nearest breach.", where: "menu" },
  { text: "A bridge down? Send a wave down that road and two of its men relay the deck.", where: "both" },
  { text: "Press X to replay the last big moment while the match waits.", where: "menu" },
  { text: "Press K for the impact cam: a small view of where your shot lands, a second before it does.", where: "menu" },
  { text: "Tab opens the overview of the valley. Click a mark there to fire for effect.", where: "menu" },
  { text: "Press Enter and give orders in plain words, such as mill, then waves left.", where: "menu" },
  { text: "A gun with one of its crew loads slower; with none it fires only by your own hand.", where: "loading" },
  { text: "Alt+1 to 5 turn your masons' repairs on or off: gate, walls, towers, keep, works.", where: "menu" },
  { text: "Hold Shift for fine aim when the shot has to be just so.", where: "menu" },
  { text: "Press H in a match for every control and the settings.", where: "menu" },
  { text: "The long gun's spin (Shift+R) bends a ball's flight: top, back, left or right.", where: "both" },
  { text: "Press R to load hot shot, with a foundry standing, or a fire shell, with a powder mill.", where: "both" },
  { text: "Fire runs with the wind. Light the end the wind comes from.", where: "both" },
  { text: "The trebuchet: the heavier the box, the farther it throws. Then press again to let the stone go.", where: "both" },
  { text: "Let a great stone go early and it comes down steep: over the wall, and in through the roof.", where: "both" },
  { text: "A bucket of stones is three seconds in the air. Throw at where the men will be.", where: "loading" },
  { text: "A ball laid low skips off hard ground and goes the length of a file.", where: "both" },
  { text: "Masons put down their mallets and carry water while anything of yours burns.", where: "both" },
  { text: "Hot shot lodges in timber and lights it. Against stone, cold iron is better.", where: "loading" },
  { text: "A keep's floors burn too. With the floors goes the banner.", where: "loading" },
  // Rope and spring (5.5).
  { text: "The harpoon: fire, and keep hold of the button. As soon as the dart bites, they wind.", where: "both" },
  { text: "Past the notch a rope parts strand by strand. Let go, let it breathe, and wind again.", where: "both" },
  { text: "A harpoon pulls a gun off its wall. It is three quarters of a minute before they have it up again.", where: "both" },
  { text: "Cut a keep on one side, then put a harpoon in the top of it and pull.", where: "both" },
  { text: "A bolt through a giant's foot holds him for five seconds. That is long enough for a rope.", where: "loading" },
  { text: "A harpoon's rope can be cut: send men to where it hangs low, or burst a shell beside it.", where: "both" },
  { text: "A castle of whole trees is a castle that burns. Load hot.", where: "loading" },
];

/** The tips for one place ("menu" or "loading"), in their list order. */
export function tipsFor(where: "menu" | "loading", list: Tip[] = TIPS): Tip[] {
  return list.filter((t) => t.where === where || t.where === "both");
}

/** The n-th tip, cycling through the list (n may be any integer). */
export function tipAt<T>(list: T[], n: number): T {
  const k = list.length;
  return list[((Math.floor(n) % k) + k) % k];
}

/** A small integer hash (deterministic, 32 bit). */
function step(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
}

/** The list in a stable order from a seed (the same seed, the same order); the list itself is left alone. */
export function shuffled<T>(list: T[], seed: number): T[] {
  const out = list.slice();
  let h = step((seed | 0) ^ 0x9e3779b9);
  for (let i = out.length - 1; i > 0; i--) {
    h = step(h + i);
    const j = h % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The page: a tip line that changes every few seconds while its element is
 * shown, with a short fade. `show` is called each time its element opens.
 */
export class TipLine {
  private n = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  constructor(
    private el: HTMLElement,
    private list: string[],
    private everyMs: number,
    private visible: () => boolean,
  ) {}
  show() {
    this.put(tipAt(this.list, this.n++), false);
    clearInterval(this.timer);
    this.timer = setInterval(() => {
      if (!this.visible()) {
        clearInterval(this.timer);
        return;
      }
      this.put(tipAt(this.list, this.n++), true);
    }, this.everyMs);
  }
  /** The new text at once, faded in by a CSS animation (time based: a busy page that skips frames still ends on the text, never on a blank). */
  private put(text: string, fade: boolean) {
    this.el.textContent = text;
    this.el.classList.remove("tip-in");
    if (!fade) return;
    void this.el.offsetWidth; // restart the animation
    this.el.classList.add("tip-in");
  }
}
