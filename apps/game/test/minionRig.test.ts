import { test } from "node:test";
import assert from "node:assert/strict";
import { A_HOIST, A_KEG, MASON, MAX_SLOTS, POWDER_BOY, Rig, SHOW_KEG, SHOW_KIT, SHOW_TOOL, THROW, leads, stepAt, type FigureSink } from "../src/render/minionRig";
import { XF_KEG, XF_KIT, XF_N, XF_SCALE, XF_STRIDE } from "../src/render/figurePose";
import { BONE, HOOK, MAN } from "../src/render/figureShapes";
import { FIRE, type NationName } from "@keepfall/content";

const flat = () => 0;
/** Where a foot turns over the ground: its heel's edge and its toes, from the ankle. */
const HEEL = -0.075 * MAN.footSize, TOES = 0.165 * MAN.footSize;

/** A sink that keeps each figure's transforms by id. */
class Keep implements FigureSink {
  seen = new Map<number, Float32Array>();
  shows = new Map<number, number>();
  figure(_s: number, id: number, _team: number, _unit: number, shows: number, xf: Float32Array, o: number) {
    this.seen.set(id, xf.slice(o, o + XF_N));
    this.shows.set(id, shows);
  }
}

/** A point of a bone (x, y, z from its middle, as he stands) in the world. */
function on(x: Float32Array, bone: number, px: number, py: number, pz: number): [number, number, number] {
  const o = bone * XF_STRIDE, qx = x[o + 3], qy = x[o + 4], qz = x[o + 5], qw = x[o + 6];
  const tx = 2 * (qy * pz - qz * py), ty = 2 * (qz * px - qx * pz), tz = 2 * (qx * py - qy * px);
  return [x[o] + px + qw * tx + qy * tz - qz * ty, x[o + 1] + py + qw * ty + qz * tx - qx * tz, x[o + 2] + pz + qw * tz + qx * ty - qy * tx];
}

test("a foot that is down stays where it is put: on its heel, flat, and over its toes, walking and running", () => {
  const st = { z: 0, y: 0, pitch: 0 };
  for (const [beta, L, run] of [[0.62, 1.42, 0], [0.62, 0.8, 0], [0.4, 1.5, 1]] as const) {
    let last = 0;
    for (let k = 0; k <= 200; k++) {
      const u = Math.min((k / 200) * beta, beta - 1e-6);
      stepAt(u, beta, L, run, st);
      const edge = st.pitch < 0 ? HEEL : TOES, c = Math.cos(st.pitch), n = Math.sin(st.pitch);
      // The point it stands on, over the ground (the body has gone L * u on).
      const y = st.y - MAN.ankle * c - edge * n, z = st.z + L * u - MAN.ankle * n + edge * c - edge;
      assert.ok(Math.abs(y) < 1e-6, `on the ground at ${u.toFixed(2)} (${y.toFixed(3)} m)`);
      if (k) assert.ok(Math.abs(z - last) < 1e-6, `it does not slide at ${u.toFixed(2)}`);
      last = z;
    }
    // No jump from the ground into the swing, nor back onto the heel; and clear of the ground between.
    const at = (u: number) => ({ ...stepAt(u, beta, L, run, st) });
    for (const [a, b] of [[beta - 1e-5, beta + 1e-5], [1 - 1e-5, 0]]) assert.ok(Math.hypot(at(a).z - at(b).z, at(a).y - at(b).y) < 0.01, `no jump at ${a.toFixed(2)}`);
    for (let u = beta + 0.02; u < 0.98; u += 0.01) {
      const s = at(u), low = Math.min(s.y - MAN.ankle * Math.cos(s.pitch) - HEEL * Math.sin(s.pitch), s.y - MAN.ankle * Math.cos(s.pitch) - TOES * Math.sin(s.pitch));
      assert.ok(low > -0.012, `clear of the ground at ${u.toFixed(2)} (${low.toFixed(3)} m)`);
    }
  }
});

test("a marching man's feet carry him without skating, and touch the ground", () => {
  const rig = new Rig();
  const sink = new Keep();
  const v = 1.6;
  let planted = 0, slide = 0, minY = Infinity;
  const prev: Array<Array<[number, number, number]> | null> = [null, null];
  for (let k = 0; k < 360; k++) {
    const t = k / 60;
    rig.begin(k);
    rig.take(7, 0, 0, v * t, 0, ((v * t) / 1.4) % 1, 0, 0, 600, 0);
    rig.end();
    rig.sweep();
    rig.animate(1 / 60, flat, 0, 1e4, 0, 0.577, sink);
    const x = sink.seen.get(7)!;
    if (k < 60) continue;
    [BONE.footL, BONE.footR].forEach((foot, i) => {
      const sc = x[XF_SCALE], now = [on(x, foot, 0, -MAN.ankle * sc, HEEL * sc), on(x, foot, 0, -MAN.ankle * sc, TOES * sc)];
      now.forEach((p, e) => {
        minY = Math.min(minY, p[1]);
        const was = prev[i]?.[e];
        if (was && p[1] < 0.0015 && was[1] < 0.0015) {
          planted++;
          slide += Math.hypot(p[0] - was[0], p[2] - was[2]);
        }
      });
      prev[i] = now;
    });
  }
  assert.ok(planted > 200, `feet on the ground in ${planted} frames`);
  const perFrame = slide / planted;
  assert.ok(perFrame < (v / 60) * 0.08, `a planted foot moves ${(perFrame * 60).toFixed(2)} m/s over the ground (body ${v} m/s)`);
  assert.ok(minY > -0.02 && minY < 0.03, `soles reach the ground (lowest ${minY.toFixed(3)} m)`);
});

test("men on the march fall loosely into step", () => {
  const rig = new Rig();
  const sink = new Keep();
  /** The fewest of twelve men abreast whose feet are near where the middle man's are, over these ticks; and how far apart those are. */
  const together = (from: number, to: number) => {
    let least = 12, apart = 0;
    for (let k = from; k < to; k++) {
      rig.begin(k);
      for (let i = 0; i < 12; i++) rig.take(20 + i, i, 0, (1.6 * k) / 60, 0, i / 12, 0, 0, 600, 0);
      rig.end();
      rig.sweep();
      rig.animate(1 / 60, flat, 0, 1e4, 0, 0.577, sink);
      const lead = [...Array(12).keys()].map((i) => sink.seen.get(20 + i)!).map((x) => x[BONE.footL * XF_STRIDE + 2] - x[BONE.footR * XF_STRIDE + 2]).sort((a, b) => a - b);
      const near = lead.filter((v) => Math.abs(v - lead[6]) < 0.5);
      if (k > from + 20) {
        least = Math.min(least, near.length);
        apart = Math.max(apart, near[near.length - 1] - near[0]);
      }
    }
    return { least, apart };
  };
  assert.ok(together(0, 90).least < 9, "they set out anyhow");
  together(90, 1500);
  const then = together(1500, 1640);
  assert.ok(then.least >= 10, `${then.least} of 12 march together (one man in sixteen never learns)`);
  assert.ok(then.apart > 0.08, "but not like clockwork");
});

test("a burst near a man makes him duck, more than one farther off; then he is up again", () => {
  const rig = new Rig();
  const sink = new Keep();
  const head = (id: number) => sink.seen.get(id)![BONE.head * XF_STRIDE + 1];
  const low = [9, 9, 9], before = [0, 0, 0];
  for (let k = 0; k < 260; k++) {
    rig.begin(k);
    for (let i = 0; i < 3; i++) rig.take(i + 1, i * 6, 0, 0, 0, 0, 0, 1, 600, MASON);
    rig.end();
    if (k === 60) rig.burst(-1, 0, 8);
    rig.sweep();
    rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
    for (let i = 0; i < 3; i++) {
      if (k === 59) before[i] = head(i + 1);
      if (k > 60) low[i] = Math.min(low[i], head(i + 1));
    }
  }
  assert.ok(before[0] - low[0] > 0.2, `down by ${(before[0] - low[0]).toFixed(2)} m beside it`);
  assert.ok(before[1] - low[1] < before[0] - low[0], "less at the end of its reach");
  assert.ok(before[2] - low[2] < 0.06, "not at all beyond it");
  assert.ok(Math.abs(head(1) - before[0]) < 0.07, "and up again");
});

test("their keep comes down: whoever stands about throws up his arms", () => {
  const rig = new Rig();
  const sink = new Keep();
  let up = 0;
  for (let k = 0; k < 200; k++) {
    rig.begin(k);
    rig.take(1, 0, 0, 0, 0, 0, 1, 1, 600, 0);
    rig.take(2, 3, 0, 0, 0, 0, 0, 1, 600, 0);
    rig.end();
    if (k === 60) rig.cheerAt[1] = rig.time;
    rig.sweep();
    rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
    const hand = (id: number) => sink.seen.get(id)![BONE.handR * XF_STRIDE + 1];
    if (k > 60) up = Math.max(up, hand(1));
    if (k > 60) assert.ok(hand(2) < 1.45, "the other side does not");
  }
  assert.ok(up > 1.6, `his hand goes up to ${up.toFixed(2)} m`);
});

test("a jump in a replay finds men ducking and cheering just as they were, whoever's men they are", () => {
  for (const people of [[null, null], ["graniteborn", "ashwright"]] as const) {
    const frame = (rig: Rig, k: number) => {
      rig.begin(k);
      rig.take(1, 0, 0, 0, 0, 0, 1, 1, 600, 0);
      rig.take(2, 4, 0, 0, 0.3, 0, 0, 1, 600, 0);
      rig.end();
      rig.sweep();
    };
    const a = new Rig(), b = new Rig(), A = new Keep(), B = new Keep();
    a.people = b.people = people;
    for (let k = 0; k < 90; k++) {
      frame(a, k);
      if (k === 50) a.cheerAt[1] = a.time;
      if (k === 66) a.burst(5, 0, 4);
      a.animate(1 / 60, flat, 0, 2, -5, 0.577, A);
    }
    // What a keyframe holds of them (minions.ts), put back into a world that knows nothing of them.
    const at = a.time, ducks = a.ducking(), cheers = [...a.cheerAt] as [number, number];
    assert.equal(ducks.size, 1);
    b.time = at;
    b.recall(ducks, cheers);
    for (let k = 90; k < 130; k++) {
      for (const [rig, sink] of [[a, A], [b, B]] as const) {
        frame(rig, k);
        rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
      }
      for (const id of [1, 2]) assert.ok(A.seen.get(id)!.every((v, i) => Math.abs(v - B.seen.get(id)![i]) < 1e-5), `man ${id} at tick ${k}`);
    }
  }
});

for (const people of [null, "rope"] as const) test(`every action and unit poses without NaN, kit where it belongs, blends and a sweep (${people ?? "nobody's people"})`, () => {
  const rig = new Rig();
  rig.people = [people, people];
  const sink = new Keep();
  let id = 0;
  for (let unit = 0; unit <= 4; unit++) {
    for (let action = 0; action <= 9; action++) {
      const me = id++;
      for (let k = 0; k < 400; k++) {
        // Each figure walks for a second, then takes its action (a blend), then act cycles as the sim's does.
        const a = k < 60 ? 0 : action;
        const act = a === 4 ? k % 45 : a === 8 ? Math.min(75, k - 60) : (k * 7) % 330;
        const moving = a === 0 || a === 5;
        const z = moving ? k * 0.027 : 60 * 0.027;
        const y = a === 6 ? (k - 60) * 0.016 : 0;
        rig.begin(k);
        rig.take(me, 0, y, z, a === 6 ? 0 : k * 0.01, (z / 1.4) % 1, 1, a, act, unit);
        rig.end();
        rig.sweep();
        rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
        const x = sink.seen.get(me)!;
        for (let i = 0; i < x.length; i++) assert.ok(Number.isFinite(x[i]), `unit ${unit} action ${action} tick ${k}: transform ${i} is ${x[i]}`);
      }
      // Kit: a pikeman always has his pike; a musketeer his musket; a sapper has his keg until he sets it.
      const shows = sink.shows.get(me)!;
      if (unit === 0 || unit === 4) assert.ok(shows & SHOW_KIT, `unit ${unit} action ${action} shows its kit`);
      if (action === 3 && unit !== MASON) assert.ok(shows & SHOW_TOOL, `unit ${unit} takes an axe to a gate`);
    }
  }
  // Figures not in a frame are let go.
  rig.begin(10000);
  rig.end();
  rig.sweep();
  assert.equal(rig.slotOf.size, 0);
  assert.ok(MAX_SLOTS >= 640);
});

test("a blow that misses makes the man it was aimed at parry", () => {
  const rig = new Rig();
  const sink = new Keep();
  let parried = false, base = 0;
  for (let k = 0; k < 200; k++) {
    rig.begin(k);
    // Two pikemen 2 m apart facing each other; the first strikes at tick 100 (act back to zero).
    rig.take(1, 0, 0, 0, 0, 0, 0, 2, k < 100 ? 80 + k : k - 100, 0);
    rig.take(2, 0, 0, 2, Math.PI, 0, 1, 2, 300, 0);
    rig.end();
    rig.sweep();
    rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
    const head = sink.seen.get(2)!;
    // The parry pulls his head back (towards +z, away from the blow).
    if (k === 99) base = head[2 * XF_STRIDE + 2];
    if (k > 100 && k < 125 && head[2 * XF_STRIDE + 2] > base + 0.03) parried = true;
  }
  assert.ok(parried, "the defender's head went back after the blow");
});

test("the nation of rope runs bent forward, with a boat hook that is always in somebody's hands and never in the ground", () => {
  /** A man of a people after two seconds of this, and everything he looked like in the last one. */
  const run = (people: NationName, id: number, v: number, action: number) => {
    const rig = new Rig(), sink = new Keep(), out: Float32Array[] = [];
    rig.people = [people, people];
    for (let k = 0; k < 150; k++) {
      rig.begin(k);
      rig.take(id, 0, 0, (k / 60) * v, 0, 0, 1, action, (k * 1) % 84, 0);
      rig.end();
      rig.sweep();
      rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
      if (k > 90) out.push(sink.seen.get(id)!);
    }
    return out;
  };
  /** How far his chest is tipped forward (rad). */
  const lean = (x: Float32Array) => {
    const a = on(x, BONE.chest, 0, 0, 0), b = on(x, BONE.chest, 0, 1, 0);
    return Math.atan2(b[2] - a[2], b[1] - a[1]);
  };
  const mean = (list: number[]) => list.reduce((s, v) => s + v, 0) / list.length;
  for (let id = 0; id < 30; id++) {
    const ropes = run("rope", id, 2.05, 0), others = run("graniteborn", id, 2.0, 0);
    assert.ok(mean(ropes.map(lean)) > mean(others.map(lean)) + 0.05, `man ${id} leans ${mean(ropes.map(lean)).toFixed(2)} against ${mean(others.map(lean)).toFixed(2)}`);
    for (const action of [0, 1, 2]) for (const x of action ? run("rope", id, 0, action) : ropes) {
      const size = x[XF_SCALE], k = XF_KIT, butt = [x[k], x[k + 1], x[k + 2]], up = [2 * (x[k + 3] * x[k + 4] - x[k + 6] * x[k + 5]), 1 - 2 * (x[k + 3] ** 2 + x[k + 5] ** 2), 2 * (x[k + 4] * x[k + 5] + x[k + 6] * x[k + 3])];
      for (const t of [0, HOOK]) assert.ok(butt[1] + up[1] * t > -0.06, `man ${id}, action ${action}: his hook is ${(butt[1] + up[1] * t).toFixed(2)} m up`);
      // His right hand is on it, and in a fight or with the company's colours his left as well.
      const off = (hand: number, side: number) => {
        const p = on(x, hand, side * -0.034 * MAN.handSize, -0.052 * MAN.handSize, 0), d = p.map((v, i) => v - butt[i]), t = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
        return Math.hypot(...d.map((v, i) => v - up[i] * t)) / size;
      };
      assert.ok(off(BONE.handR, -1) < 0.09, `man ${id}, action ${action}: his hand is ${off(BONE.handR, -1).toFixed(2)} m from it`);
      if (action === 2 || (action === 0 && leads(id, 0))) assert.ok(off(BONE.handL, 1) < 0.16, `man ${id}, action ${action}: his left hand is ${off(BONE.handL, 1).toFixed(2)} m from it`);
    }
  }
});

test("a powder boy: a keg on his shoulder walking or standing, none while he hoists; no tool at his belt; poses stay finite", () => {
  const rig = new Rig();
  const sink = new Keep();
  const run = (id: number, action: number, walk: boolean) => {
    for (let k = 0; k < 200; k++) {
      rig.begin(k);
      rig.take(id, 0, 0, walk ? k * 0.04 : 0, 0, ((k * 0.04) / 1.4) % 1, 1, action, (k * 3) % 600, POWDER_BOY);
      rig.end();
      rig.sweep();
      rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
    }
    const x = sink.seen.get(id)!;
    for (const v of x) assert.ok(Number.isFinite(v), `finite pose for action ${action}`);
    return sink.shows.get(id)!;
  };
  assert.ok(run(1, A_KEG, true) & SHOW_KEG, "walking with a keg");
  assert.ok(run(2, A_KEG, false) & SHOW_KEG, "standing with a keg");
  assert.equal(run(3, A_HOIST, false) & SHOW_KEG, 0, "hauling the rope: no keg on his shoulder");
  assert.equal(run(4, 0, true) & (SHOW_KEG | SHOW_KIT), 0, "empty handed: no keg and no tool");
  assert.equal(run(5, 1, false) & (SHOW_KEG | SHOW_KIT), 0);
  // The hoist moves the hands: the arms' transforms change over a pull.
  const before = Array.from(sink.seen.get(3)!);
  rig.begin(300);
  rig.take(3, 0, 0, 0, 0, 0, 1, A_HOIST, 30, POWDER_BOY);
  rig.end();
  rig.sweep();
  rig.animate(1 / 60, flat, 0, 2, -5, 0.577, sink);
  const after = Array.from(sink.seen.get(3)!);
  assert.ok(after.some((v, i) => Math.abs(v - before[i]) > 0.02), "hand over hand: the pose changes through the pull");
});

test("3.7, a mason throwing water has his bucket in his hands all the way round, and flings it out as the sim throws", () => {
  const rig = new Rig();
  const sink = new Keep();
  const every = FIRE.bucket.every, reach: number[] = [];
  for (let k = 0; k < every * 3; k++) {
    rig.begin(k);
    // (He faces +z; his count begins again at every throw.)
    rig.take(9, 0, 0, 0, 0, 0, 1, THROW, k % every, MASON);
    rig.end();
    rig.sweep();
    rig.animate(1 / 60, flat, 0, 1e4, 0, 0.577, sink);
    if (k < every) continue;
    assert.ok(sink.shows.get(9)! & SHOW_KEG, `the bucket shows at ${k % every}`);
    reach[k % every] = sink.seen.get(9)![XF_KEG + 2];
  }
  assert.ok(reach.every(Number.isFinite));
  const far = reach.indexOf(Math.max(...reach));
  assert.ok(far <= 12 || far >= every - 4, `farthest out at ${far}`);
  // No jump from one count to the next, the last to the first among them (the fling itself is quick).
  for (let t = 0; t < every; t++) assert.ok(Math.abs(reach[t] - reach[(t + 1) % every]) < (t > every - 12 ? 0.2 : 0.08), `a jump of ${Math.abs(reach[t] - reach[(t + 1) % every]).toFixed(2)} m at ${t}`);
});
