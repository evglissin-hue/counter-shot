import { test } from "node:test";
import assert from "node:assert/strict";
import { A_HOIST, A_KEG, MASON, MAX_SLOTS, POWDER_BOY, Rig, SHOW_KEG, SHOW_KIT, SHIN_L, SHIN_R, THROW, XF_KEG, XF_N, XF_STRIDE, type FigureSink } from "../src/render/minionRig";
import { FIRE } from "@keepfall/content";

const SHIN = 0.47;
const flat = () => 0;

/** A sink that keeps each figure's transforms by id. */
class Keep implements FigureSink {
  seen = new Map<number, Float32Array>();
  shows = new Map<number, number>();
  figure(_s: number, id: number, _team: number, _unit: number, shows: number, xf: Float32Array, o: number) {
    this.seen.set(id, xf.slice(o, o + XF_N));
    this.shows.set(id, shows);
  }
}

/** World position of an ankle from a shin transform (its +Y points from the ankle up to the knee). */
function ankle(x: Float32Array, part: number): [number, number, number] {
  const o = part * XF_STRIDE;
  const qx = x[o + 3], qy = x[o + 4], qz = x[o + 5], qw = x[o + 6];
  // q * (0, 1, 0)
  const ax = 2 * (qx * qy - qw * qz), ay = 1 - 2 * (qx * qx + qz * qz), az = 2 * (qy * qz + qw * qx);
  const half = (SHIN * x[o + 7]) / 2;
  return [x[o] - ax * half, x[o + 1] - ay * half, x[o + 2] - az * half];
}

test("a marching man's feet stay planted while they carry him (no skating) and touch the ground", () => {
  const rig = new Rig();
  const sink = new Keep();
  const v = 1.6;
  let planted = 0, slide = 0, minY = Infinity;
  const prev: Array<[number, number, number] | null> = [null, null];
  for (let k = 0; k < 360; k++) {
    const t = k / 60;
    rig.begin(k);
    rig.take(7, 0, 0, v * t, 0, ((v * t) / 1.4) % 1, 0, 0, 600, 0);
    rig.end();
    rig.sweep();
    rig.animate(1 / 60, flat, 0, 1e4, 0, 0.577, sink);
    const x = sink.seen.get(7)!;
    if (k < 60) continue;
    [SHIN_L, SHIN_R].forEach((part, i) => {
      const a = ankle(x, part);
      minY = Math.min(minY, a[1]);
      const p = prev[i];
      if (p && a[1] < 0.03 && p[1] < 0.03) {
        // A foot flat on the ground: how far it moved over the ground this frame, against how far the body went.
        planted++;
        slide += Math.hypot(a[0] - p[0], a[2] - p[2]);
      }
      prev[i] = a;
    });
  }
  assert.ok(planted > 100, `feet on the ground in ${planted} frames`);
  // The body moves v/60 a frame; a planted foot rolls forward a little (heel to toe) but must not skate along with it.
  const perFrame = slide / planted;
  assert.ok(perFrame < (v / 60) * 0.25, `a planted foot moves ${(perFrame * 60).toFixed(2)} m/s over the ground (body ${v} m/s)`);
  assert.ok(minY > -0.02 && minY < 0.03, `soles reach the ground (lowest ${minY.toFixed(3)} m)`);
});

test("every action and unit poses without NaN, kit where it belongs, blends and a sweep", () => {
  const rig = new Rig();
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
      if (unit === 0 || unit === 4) assert.ok(shows & 1, `unit ${unit} action ${action} shows its kit`);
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
