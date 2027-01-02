// Sound check (served at /sound-test.html, not part of the game): renders
// every sound into an offline buffer and reports, per sound, its peak, its
// loudness and whether it produced any invalid samples. Run headless by
// tools/sound-check.mjs, which fails on silence, clipping or NaN.

import { LINE } from "@keepfall/content";
import { Sound, type RopeNow, type Stuff } from "./sound";
import type { Listener } from "./render/api";

const RATE = 48000;
const ear: Listener = { x: 0, y: 12, z: -40, rx: -1, ry: 0, rz: 0, fx: 0, fy: 0, fz: 1 };

interface Case {
  name: string;
  seconds: number;
  /** Start the sound(s); `step` runs every 50 ms of render time until it returns false. */
  run(s: Sound, ctx: OfflineAudioContext): ((t: number) => boolean) | void;
  /** Nothing is to be heard here but the wind. */
  silent?: boolean;
}

/** 5.5: you are at the harpoon, and its dart is in their front wall, ninety metres off. */
type Spot = readonly [number, number, number];
const HARPOON: Spot = [0, 10.8, -36.8], DART: Spot = [6, 5, 52];
const roped = (o: Partial<RopeNow>): RopeNow => ({ ours: true, does: "fast", from: HARPOON, to: DART, into: "stone", strain: 0, gone: 0, loose: 0, length: 90, ...o });
const QUIET = { wind: 0, awake: 0, slow: 1 };

/** The rope held at this share of what snaps it, as a hand holds it: wound a little, let go a little. */
const atStrain = (strain: number, hand = true) => (s: Sound) => (t: number) => {
  const now = strain + (hand ? 0.02 * Math.sin(t * 5) : 0);
  s.rope(8, roped({ strain: now, length: 90 - (now * LINE.snap) / LINE.stiff }));
  s.update(ear, 0.05, QUIET);
  return true;
};

/** Somebody winds and does not let go, by the simulation's own arithmetic (lines.ts): until what it is in gives (`hold`, N), or the rope does. */
const wound = (into: Stuff, hold: number, ours = true) => (s: Sound) => {
  const from: Spot = ours ? HARPOON : [0, 2, 60], to: Spot = ours ? DART : [5, 9, -34];
  let pull = 0, gone = 0, loose = 0, length = 90.6, over = -1;
  return (t: number) => {
    for (let k = 0; k < 3 && over < 0; k++) {
      length = Math.min(length, 90) - (LINE.winch * (1 - pull / LINE.crew)) / 60;
      pull = (90 - length) * LINE.stiff;
      const past = (pull - LINE.safe) / (LINE.snap - LINE.safe), r = pull / hold;
      if (past > 0) gone += (past * past * 0.8 + 0.2) / LINE.lasts;
      loose += (r * r * (0.4 + 0.6 * r)) / 60;
      if (loose >= 1) s.ropeGives(into, ...to, from, pull / LINE.snap);
      else if (gone >= 1) s.ropeParts(from, ours, pull / LINE.snap);
      if (loose >= 1 || gone >= 1) over = t;
    }
    const u = (t - over) / 2.6;
    if (over < 0) s.rope(8, roped({ ours, from, to, into, strain: pull / LINE.snap, gone, loose, length }));
    else if (u < 1) s.rope(8, roped({ ours, does: "back", from, to: [to[0] + (from[0] - to[0]) * u, 1, to[2] + (from[2] - to[2]) * u] }));
    else if (u < 1.02) s.drumHome(...from);
    s.update(ear, 0.05, QUIET);
    return true;
  };
};

const CASES: Case[] = [
  { name: "mortar launch (own gun)", seconds: 2, run: (s) => s.fire("mortar", 0, 0.9, -146.5, true) },
  { name: "long gun far away", seconds: 3, run: (s) => s.fire("longGun", 0, 9.7, -133.6) },
  { name: "great gun, laying it yourself", seconds: 6, run: (s) => s.fire("bombard", -66, 8, -75, true) },
  { name: "great gun from the keep", seconds: 7, run: (s) => s.fire("bombard", -66, 8, -75) },
  { name: "loading the great gun", seconds: 3.5, run: (s) => s.reloadWork("bombard") },
  { name: "chain shot", seconds: 3, run: (s) => s.fire("chainShot", -15, 13.8, -135, true) },
  { name: "swivel gun", seconds: 2, run: (s) => s.fire("swivel", 15, 13.8, -135, true) },
  { name: "burst at 40 m", seconds: 8, run: (s) => s.explosion(0, 4, -5, 4.6, 1) },
  { name: "burst at 150 m", seconds: 8, run: (s) => s.explosion(0, 4, 110, 4.6, 1) },
  { name: "burst in slow motion", seconds: 9, run: (s) => s.explosion(0, 4, -5, 4.6, 0.3) },
  { name: "stone hit", seconds: 2, run: (s) => s.impact(3, 5, -20, 0.8) },
  { name: "body hit", seconds: 1, run: (s) => s.thud(2, 1, -30, 0.7) },
  { name: "loaded clack", seconds: 1, run: (s) => s.ready("mortar") },
  // M3: gold, building, the trades at work, muskets and kegs.
  { name: "coins", seconds: 1.2, run: (s) => s.coin(12) },
  { name: "trick shot", seconds: 2.5, run: (s) => s.trick() },
  { name: "mallet on timber", seconds: 1, run: (s) => s.knock(-3, 1, -32) },
  { name: "building finished", seconds: 3.5, run: (s) => s.built(-3, 1, -32) },
  { name: "musket shot", seconds: 3, run: (s) => s.musket(5, 1.4, -30) },
  { name: "keg fuse", seconds: 5, run: (s) => s.fuse(2, 0.4, -34, 4) },
  { name: "anvil", seconds: 2.5, run: (s) => s.anvil(-6, 1, -30) },
  { name: "mill grinding", seconds: 3, run: (s) => s.millGrind(-6, 1, -30) },
  {
    name: "falling shell whistle",
    seconds: 4,
    run: (s) => {
      // A shell 2.4 s from the ground, falling past the camera.
      return (t: number) => {
        const left = 2.4 - t;
        if (left <= 0) {
          s.endUnseen();
          return false;
        }
        s.shell(1, 0, 20 + left * 30, -20 + t * 10, 0, -60, 10, left);
        s.endUnseen();
        return true;
      };
    },
  },
  {
    name: "chain whirr",
    seconds: 2,
    run: (s) => (t: number) => {
      if (t > 1.5) {
        s.endUnseen();
        return false;
      }
      s.chain(2, -15 + t * 2, 14, -60 + t * 80);
      s.endUnseen();
      return true;
    },
  },
  { name: "splash, grapeshot", seconds: 2, run: (s) => s.splash(0, -0.8, -60, 0.12) },
  { name: "splash, a stone", seconds: 3, run: (s) => s.splash(4, -0.8, -50, 1.0) },
  { name: "splash, shell burst", seconds: 3, run: (s) => s.splash(-3, -0.8, -45, 1.5) },
  { name: "timber hit", seconds: 2, run: (s) => s.woodHit(2, 0.5, -30, 0.8) },
  { name: "earth hit", seconds: 2, run: (s) => s.earthHit(-5, 0, -35, 0.85) },
  { name: "pike clash", seconds: 1, run: (s) => s.clash(1, 1.3, -32) },
  {
    name: "a rank marching",
    seconds: 3,
    run: (s) => {
      let n = 0;
      return () => {
        s.footstep(-2 + (n % 4), 0, -36 - (n % 3), 0.8);
        n++;
        return n < 40;
      };
    },
  },
  { name: "a shout", seconds: 2, run: (s) => s.shout(6, 1.4, -70, 1) },
  { name: "a crow", seconds: 3, run: (s) => s.crow(-60, 22, 20) },
  { name: "taking a gun", seconds: 1, run: (s) => s.ui("switch") },
  { name: "a button", seconds: 1, run: (s) => s.ui("click") },
  { name: "an order", seconds: 1, run: (s) => s.ui("order") },
  {
    name: "the stream and a fight",
    seconds: 4,
    run: (s) => {
      s.setBeds(1, 1, 0, 1, -70);
      return () => {
        s.update(ear, 0.05, { wind: 4, awake: 0, slow: 1 });
        return true;
      };
    },
  },
  {
    name: "the gun turning",
    seconds: 3,
    run: (s) => {
      return (t: number) => {
        s.traverse(t < 2 ? 1 : 0, 1, 0.05);
        return true;
      };
    },
  },
  { name: "reloading the long gun", seconds: 2, run: (s) => s.reloadWork("longGun") },
  { name: "reloading the mortar", seconds: 2, run: (s) => s.reloadWork("mortar") },
  { name: "reloading the chain shot", seconds: 2, run: (s) => s.reloadWork("chainShot") },
  {
    name: "collapse rumble and wind",
    seconds: 4,
    run: (s) => {
      s.rubble = { x: 0, y: 6, z: -10 };
      return (t: number) => {
        s.update(ear, 0.05, { wind: 8, awake: t < 3 ? 300 : 0, slow: 1 });
        return t < 3.9;
      };
    },
  },
  // M4: masons, ladders, storms and the end of a match.
  { name: "mason's mallet, close", seconds: 1, run: (s) => s.mallet(1, 11, -36, 3) },
  { name: "stone set (after the hoist)", seconds: 3, run: (s) => s.stoneSet(2, 9, -35, 0, 1.15) },
  { name: "keep floor board set", seconds: 2, run: (s) => s.stoneSet(2, 12, -35, 1, 0.2) },
  { name: "gate leaf hung", seconds: 3, run: (s) => s.stoneSet(0, 10, -34, 2, 0.2) },
  { name: "rubble carried off", seconds: 2, run: (s) => s.scrape(-3, 10, -36) },
  { name: "ladder against the wall", seconds: 2, run: (s) => s.ladderUp(4, 14, -32) },
  { name: "ladder knocked down", seconds: 3, run: (s) => s.ladderDown(4, 10, -32) },
  { name: "war horn (yours)", seconds: 4, run: (s) => s.horn(true) },
  { name: "war horn (the enemy's)", seconds: 5, run: (s) => s.horn(false) },
  { name: "alarm bell", seconds: 5, run: (s) => s.bell(330, 0.6) },
  {
    name: "storm drums and bell, building",
    seconds: 6,
    run: (s) => (t: number) => {
      s.setStorm(0, Math.min(1, t / 5));
      s.update(ear, 0.05, { wind: 3, awake: 0, slow: 1 });
      return t < 5.9;
    },
  },
  {
    name: "storm bell (the enemy's keep)",
    seconds: 6,
    run: (s) => {
      s.setKeeps({ x: 0, z: 4 }, { x: 0, z: -60 });
      return (t: number) => {
        s.setStorm(Math.min(1, t / 5), 0);
        s.update(ear, 0.05, { wind: 3, awake: 0, slow: 1 });
        return t < 5.9;
      };
    },
  },
  // M6: waves, marching, fighting, building, repairs and alarms.
  { name: "long gun at its own gun", seconds: 3, run: (s) => s.fire("longGun", 0, 9.7, -133.6, true) },
  { name: "wave sets out: drums", seconds: 3, run: (s) => s.drumFlourish(0, 3, -25) },
  { name: "fire for effect: drum roll", seconds: 3, run: (s) => s.salvoRoll(0, 3, -25) },
  { name: "wave sets out: enemy horn", seconds: 5, run: (s) => s.hornCall(0, 8, -150, 0.3) },
  {
    name: "marching drum",
    seconds: 3,
    run: (s) => {
      let n = 0;
      return () => {
        if (n % 10 === 0) s.marchDrum(6, 2, -15, (n / 10) % 2 === 0);
        n++;
        return true;
      };
    },
  },
  {
    name: "tramp of a column",
    seconds: 4,
    run: (s) => {
      s.setTramp(1, 0, 1, -25);
      return () => {
        s.update(ear, 0.05, { wind: 0, awake: 0, slow: 1 });
        return true;
      };
    },
  },
  { name: "a man's cry", seconds: 1.5, run: (s) => s.cry(3, 1.5, -20) },
  { name: "a body falls", seconds: 1.5, run: (s) => s.bodyFall(3, 0.3, -20) },
  { name: "chain swish", seconds: 1.5, run: (s) => s.swish(2, 1.5, -20) },
  { name: "gate blow", seconds: 3, run: (s) => s.gateBoom(0, 3, -10) },
  { name: "war cry of two lines", seconds: 3, run: (s) => s.warCry(0, 1.5, -10) },
  { name: "purchase", seconds: 2, run: (s) => s.purchase(7, 1.5, -22) },
  { name: "saw at a rising building", seconds: 2, run: (s) => s.saw(-7, 2, -20) },
  { name: "building wrecked", seconds: 3, run: (s) => s.crash(-7, 2, -25) },
  { name: "rope and pulley lift", seconds: 2, run: (s) => s.creak(2, 9, -25, 1.15) },
  { name: "machines: the bell rings four strokes", seconds: 8, run: (s) => s.bellRing(1, 15, 14, -135) },
  {
    name: "machines: the bell is cut short and clangs",
    seconds: 3,
    run: (s) => {
      s.bellRing(1, 15, 14, -135);
      let n = 0;
      return () => {
        if (n++ === 10) s.bellFall(1, 15, 14, -135);
        return true;
      };
    },
  },
  {
    name: "machines: the crane's wheel creaks",
    seconds: 4,
    run: (s) => {
      return (t: number) => {
        s.craneCreak(1, 10.6, 3, -140, t < 3);
        return true;
      };
    },
  },
  { name: "dry click (no powder)", seconds: 1, run: (s) => s.dryClick() },
  { name: "powder: a keg hoisted", seconds: 2.5, run: (s) => s.hoist(2, 9, -25) },
  { name: "powder: a keg set down", seconds: 1.5, run: (s) => s.kegSet(2, 9, -25) },
  { name: "powder: a mill blows", seconds: 6, run: (s) => s.millBlow(-7, 2, -25) },
  { name: "powder: a magazine blows (near)", seconds: 14, run: (s) => s.magazineBlow(7, 2, -20, 1) },
  { name: "powder: a magazine blows (far)", seconds: 14, run: (s) => s.magazineBlow(7, 2, 110, 1) },
  { name: "keep: it groans", seconds: 2, run: (s) => s.structureGroan(0, 8, -80) },
  { name: "keep: it begins to lean", seconds: 4, run: (s) => s.structureCreak(0, 8, -80) },
  { name: "keep: it falls (near)", seconds: 10, run: (s) => s.structureFall(0, 2, -40, 1) },
  { name: "tower: it falls (far)", seconds: 10, run: (s) => s.structureFall(15, 2, -120, 0.6) },
  { name: "alarm: gate battered", seconds: 3, run: (s) => s.alarm("gate") },
  { name: "alarm: ladder on the wall", seconds: 3, run: (s) => s.alarm("ladder") },
  { name: "alarm: keg at the wall", seconds: 2, run: (s) => s.alarm("keg") },
  // 5.5: rope and spring.
  { name: "rope: a springald looses", seconds: 2, run: (s) => s.fire("springald", 0, 9.7, -38, true) },
  { name: "rope: a springald of theirs", seconds: 2, run: (s) => s.fire("springald", 0, 9.7, 80) },
  { name: "rope: a harpoon looses", seconds: 3, run: (s) => s.fire("harpoon", ...HARPOON, true) },
  { name: "rope: the springald wound", seconds: 3, run: (s) => s.reloadWork("springald") },
  { name: "rope: the harpoon wound", seconds: 3.5, run: (s) => s.reloadWork("harpoon") },
  { name: "rope: a bolt laid", seconds: 1, run: (s) => s.ready("springald") },
  { name: "rope: a bolt past the ear", seconds: 1, run: (s) => s.boltPast(3, 12, -41, 0.7) },
  { name: "rope: a bolt in the turf", seconds: 2, run: (s) => s.boltHome("turf", -5, 0, -25) },
  { name: "rope: a bolt in timber", seconds: 2, run: (s) => s.boltHome("wood", -5, 4, -25) },
  { name: "rope: a bolt in stone", seconds: 2, run: (s) => s.boltHome("stone", -5, 4, -25) },
  { name: "rope: a bolt through a man", seconds: 1.5, run: (s) => s.boltMan(-5, 1, -25) },
  { name: "rope: a giant gets his foot off", seconds: 2, run: (s) => s.boltOut(-5, 1, -15) },
  { name: "rope: a dart in a gun, far off", seconds: 2, run: (s) => s.boltHome("iron", ...DART, true) },
  {
    name: "rope: it runs out, and bites",
    seconds: 3,
    run: (s) => (t: number) => {
      const u = t / 1.6;
      if (u < 1) s.rope(8, roped({ does: "out", to: [6 * u, 6, -36.8 + 88.8 * u] }));
      else s.rope(8, roped({ length: 90.6 }));
      s.update(ear, 0.05, QUIET);
      return true;
    },
  },
  { name: "rope: a tenth of its strength", seconds: 3, silent: true, run: atStrain(0.095, false) },
  { name: "rope: a fifth of its strength", seconds: 3, run: atStrain(0.2) },
  { name: "rope: half its strength", seconds: 3, run: atStrain(0.5) },
  { name: "rope: seven tenths", seconds: 3, run: atStrain(0.7) },
  { name: "rope: nine tenths", seconds: 3, run: atStrain(0.9) },
  { name: "rope: wound until it parts", seconds: 14, run: wound("stone", 1e9) },
  { name: "rope: wound, and a stone comes", seconds: 7, run: wound("stone", LINE.hold.brick) },
  { name: "rope: wound, and the gate comes", seconds: 6, run: wound("gate", LINE.hold.gate) },
  { name: "rope: wound, and a gun comes", seconds: 6, run: wound("iron", LINE.gun) },
  { name: "rope: wound, and logs come", seconds: 6, run: wound("wood", LINE.hold.log) },
  { name: "rope: theirs, in our wall", seconds: 7, run: wound("stone", LINE.hold.boulder, false) },
  { name: "rope: somebody cuts it", seconds: 2, run: (s) => s.ropeCut(HARPOON, DART, 0.5) },
  { name: "rope: a giant goes over on it", seconds: 3.5, run: (s) => s.ropeSings(HARPOON, 0.7) },
  { name: "rope: a hook over the wall", seconds: 1.5, run: (s) => s.hook(4, 14, -30, true) },
  { name: "rope: a hook thrown off", seconds: 1.5, run: (s) => s.hook(4, 10, -30, false) },
  { name: "rope: logs coming down", seconds: 3, run: (s) => ((s.rubble = { x: 0, y: 6, z: -10, timber: true }), () => (s.update(ear, 0.05, { wind: 0, awake: 300, slow: 1 }), true)) },
  { name: "sudden death tolls", seconds: 8, run: (s) => s.suddenDeath() },
  { name: "the end: a win", seconds: 7, run: (s) => s.matchEnd(true) },
  { name: "the end: a loss", seconds: 7, run: (s) => s.matchEnd(false) },
];

async function render(c: Case): Promise<{ peak: number; rms: number; bad: number; loudest: number }> {
  const ctx = new OfflineAudioContext(2, Math.ceil(RATE * c.seconds), RATE);
  const s = new Sound();
  s.setMuted(false);
  s.setVolume(0.8);
  s.unlock(ctx);
  s.update(ear, 0, { wind: 0, awake: 0, slow: 1 });
  const step = c.run(s, ctx);
  if (step) {
    let t = 0;
    const tick = (): void => {
      void ctx.suspend(t).then(() => {
        const more = step(t);
        t += 0.05;
        if (more && t < c.seconds - 0.05) tick();
        void ctx.resume();
      });
    };
    tick();
  }
  const buf = await ctx.startRendering();
  let peak = 0, sum = 0, bad = 0, loudest = 0;
  const win = Math.floor(RATE * 0.05);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    let w = 0;
    for (let i = 0; i < d.length; i++) {
      const v = d[i];
      if (!Number.isFinite(v)) {
        bad++;
        continue;
      }
      const a = Math.abs(v);
      if (a > peak) peak = a;
      sum += v * v;
      w += v * v;
      if ((i + 1) % win === 0) {
        loudest = Math.max(loudest, Math.sqrt(w / win));
        w = 0;
      }
    }
  }
  return { peak, rms: Math.sqrt(sum / (buf.length * buf.numberOfChannels)), bad, loudest };
}

const out = document.getElementById("out")!;
const results: Array<{ name: string; peak: number; rms: number; bad: number; loudest: number; silent?: boolean }> = [];
(async () => {
  const lines: string[] = [];
  for (const c of CASES) {
    try {
      const r = await render(c);
      results.push({ name: c.name, ...r, silent: c.silent });
      lines.push(`${c.name.padEnd(26)} peak ${r.peak.toFixed(3)}  loudest 50 ms ${r.loudest.toFixed(3)}  rms ${r.rms.toFixed(4)}  invalid ${r.bad}`);
    } catch (e) {
      results.push({ name: c.name, peak: -1, rms: -1, bad: -1, loudest: -1 });
      lines.push(`${c.name.padEnd(26)} FAILED: ${e instanceof Error ? e.message : String(e)}`);
    }
    out.textContent = lines.join("\n");
  }
  out.dataset.done = "1";
  (window as unknown as { __sound: unknown }).__sound = results;
})();
