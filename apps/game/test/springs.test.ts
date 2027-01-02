// The machines of rope and spring (5.5): what they do by the numbers (springLogic.ts), what their crews do with them
// (crewLogic.ts), and what their gunner sees over them (the shapes are made for real, without a graphics card).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three/webgpu";
import { BARREL, LINE, LINE_GROUND, WEAPONS, type WeaponKind } from "@keepfall/content";
import { LINE_STRIDE, LineNews, LineState, flightCoef, predictPath } from "@keepfall/sim";
import { HIDE_NEAR, REACH, headOf, liftOf, newCrewGun, newFigures, poseCrew, type CrewGun, type Figure, type HaulView } from "../src/render/crewLogic";
import { getNoiseTexture } from "../src/render/noiseTexture";
import { kick, newStage, stageAgain, stageFeed, stageFire, stageStep } from "../src/render/recoilLogic";
import { CRANK, DRUM, HARPOON, RACK, SPRINGALD, armAngle, bowOf, carriedAt, crankAt, drumLead, drumRadius, drumTurn, halfString, laidAt, sagOf, slideAt, stringAt } from "../src/render/springLogic";
import { Springs } from "../src/render/springs";
import { eyeOf, sightOf } from "../src/ui/sightMarks";

const KINDS = ["springald", "harpoon"] as const;
const near = (a: number, b: number, e: number, say: string) => assert.ok(Math.abs(a - b) <= e, `${say}: ${a} and ${b}`);

test("a bow's string is as long drawn as it is let go, and its arms come back with it", () => {
  for (const B of [SPRINGALD, HARPOON]) {
    const H = halfString(B);
    for (let u = 0; u <= 1; u += 0.1) {
      const z = B.rest + (B.drawn - B.rest) * u, a = armAngle(B, z);
      near(Math.hypot(B.x + B.arm * Math.cos(a), B.z - B.arm * Math.sin(a) - z), H, 1e-6, `half the string at ${u.toFixed(1)}`);
    }
    assert.ok(armAngle(B, B.rest) > 0.1 && armAngle(B, B.rest) < 0.5, "let go they stand nearly straight out");
    assert.ok(armAngle(B, B.drawn) > armAngle(B, B.rest) + 0.45, "drawn they lie well back");
  }
});

test("the reload: the slide runs out to the string and brings it back, the bolt goes from the rack to the groove, and nothing jumps", () => {
  for (const k of KINDS) {
    const B = bowOf(k);
    near(slideAt(B, 0), B.drawn, 1e-9, "the claw is where it let go");
    near(slideAt(B, B.splits.wind[0]), B.rest, 1e-9, "then at the string");
    near(slideAt(B, 1), B.drawn, 1e-9, "and drawn");
    assert.ok(crankAt(B, B.splits.wind[0]) > 5, "some turns of the crank");
    let last = slideAt(B, 0), o = carriedAt(k, 0, 0.3, 0.1, [0, 0, 0, 0, 0]).slice();
    for (let s = 0; s <= 1; s += 0.002) {
      const z = slideAt(B, s);
      assert.ok(Math.abs(z - last) < 0.045, `${k} slide at ${s.toFixed(3)}`);
      last = z;
      const u = Math.max(0, laidAt(B, s)), p = carriedAt(k, u, 0.3, 0.1, [0, 0, 0, 0, 0]);
      assert.ok(Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) < 0.06, `${k}'s bolt at ${s.toFixed(3)}`);
      o = p;
    }
    const R = RACK[k], from = carriedAt(k, 0, 0, 0.1, [0, 0, 0, 0, 0]), to = carriedAt(k, 1, 0.3, 0.1, [0, 0, 0, 0, 0]);
    near(Math.hypot(from[0] - R[0], from[1] - R[1], from[2] - R[2]), 0, 1e-9, "from the rack");
    near(to[0], 0, 1e-9, "into the middle of the stock");
    near(to[3], -0.1, 1e-9, "its nose as high as the stock's");
    assert.ok(laidAt(B, 0.5) < 0 && laidAt(B, 0.99) === 1);
    // Let go, the string is there at once, and is soon still.
    near(stringAt(B, 0, 0), B.drawn, 1e-9, "the moment of the shot");
    near(stringAt(B, 0, 0.04), B.rest, 0.09, "a blink later");
    near(stringAt(B, 0.1, 1.2), B.rest, 2e-4, "a second later");
  }
});

test("the drum is thin when the rope is out and fat when it is home, and turns as the rope goes", () => {
  assert.ok(drumRadius(LINE.rope) < 0.201 && drumRadius(0) > 0.4 && drumRadius(0) < 0.5);
  for (let out = 0; out < LINE.rope - 1; out += 7) {
    const turn = drumTurn(out + 1) - drumTurn(out);
    near(turn, 1 / drumRadius(out + 0.5), 0.02, `a metre at ${out}`);
    assert.ok(Math.abs(drumLead(drumTurn(out))) <= DRUM.wide / 2);
  }
});

test("slack a rope hangs by what it has to spare; the harder it is pulled the straighter", () => {
  assert.ok(sagOf(90, 90.6, 0) > 4, "slack it lies on the grass");
  let last = Infinity;
  for (const pull of [0, 5000, 20000, 60000, 150000, 300000]) {
    const s = sagOf(90, 90, pull);
    assert.ok(s <= last + 1e-9 && s >= 0, `${pull} N: ${s}`);
    last = s;
  }
  assert.ok(last < 0.15, "near what it bears it is a line");
});

test("a harpoon's reload begins when its rope is home", () => {
  const s = newStage();
  stageFire(s, 360);
  for (let k = 360; k > 0; k -= 10) stageFeed(s, k);
  stageFeed(s, 0);
  assert.equal(s.stage, 1);
  stageAgain(s, 360);
  assert.equal(s.stage, 0);
  stageFeed(s, 612);
  assert.equal(s.stage, 0, "however long the next one takes");
  stageFeed(s, 306);
  near(s.stage, 0.5, 1e-9, "half of it");
  stageStep(s, 1 / 60);
  assert.ok(s.stage > 0.5);
});

test("a shot shakes both on their feet, and it is soon over", () => {
  for (const k of KINDS) {
    let most = 0, nod = 0;
    for (let t = 0; t < 1; t += 0.004) {
      const q = kick(k, t, 0);
      most = Math.max(most, Math.abs(q.back));
      nod = Math.max(nod, Math.abs(q.pitch));
      if (t > 0.62) assert.deepEqual([q.back, q.down, q.pitch], [0, 0, 0]);
    }
    assert.ok(most > 0.03 && most < 0.2 && nod > 0.008 && nod < 0.05, `${k}: ${most}, ${nod}`);
  }
});

// --- the crews ------------------------------------------------------------------------------------

const HAUL: HaulView = { state: LineState.Coiled, strain: 0, winds: false, bars: 0.5, rate: 0, since: 1e6, jolt: 0, wreck: 0, near: 1 };
function crew(kind: WeaponKind, s: number, over: Partial<CrewGun> = {}): { g: CrewGun; f: Figure[]; n: number } {
  const g = newCrewGun();
  Object.assign(g, { kind, stage: s, age: s * (kind === "harpoon" ? 6 : 3.3), pitch: 0.08, barrel: BARREL[kind], drop: kind === "harpoon" ? LINE_GROUND.up : 1.7, haul: kind === "harpoon" ? { ...HAUL, bars: CRANK.from + crankAt(HARPOON, s) } : null }, over);
  g.lift = liftOf(kind, g.drop);
  const f = newFigures();
  return { g, f, n: poseCrew(g, f) };
}
const copy = (f: Figure) => ({ p: [f.px, f.py, f.pz], l: [...f.hl], r: [...f.hr], hw: f.hw });

test("at either machine, with two men or one: on their feet, out of each other's way and of the sight's, and no jumps", () => {
  for (const kind of KINDS) for (const men of [1, 2]) for (const turn of [0, 0.5, -0.5]) {
    let last: ReturnType<typeof copy>[] | null = null;
    for (let s = 0; s <= 1.0001; s += 0.005) {
      const { f, n, g } = crew(kind, Math.min(1, s), { men, ridden: true, propTurn: -turn, edge: kind === "springald" ? -1.36 : null });
      assert.equal(n, men);
      for (let i = 0; i < n; i++) {
        assert.ok(Math.abs(f[i].px) < REACH.x + 0.6 && f[i].pz > -3.2 && f[i].pz < REACH.zFront, `${kind} ${men} ${s.toFixed(3)}: man ${i} at ${f[i].px.toFixed(2)}, ${f[i].pz.toFixed(2)}`);
        // (From the seat behind it, laid level or a little up: hats and all well under the cross.)
        const h = headOf(f[i], [0, 0, 0]), E = eyeOf(kind), down = sightOf(WEAPONS[kind], BARREL[kind]).down, p = g.pitch, under = p - down - Math.atan2(h[1] + 0.2 - g.drop - E.up + Math.sin(p) * E.back, h[2] + Math.cos(p) * E.back);
        assert.ok(under > 0.16, `${kind} ${s.toFixed(3)}: man ${i}'s hat is ${under.toFixed(2)} under the cross`);
      }
      if (n === 2) assert.ok(Math.hypot(f[0].px - f[1].px, f[0].pz - f[1].pz) > 0.6, `${kind} ${s.toFixed(3)}: one in the other`);
      const now = f.slice(0, n).map(copy);
      if (last) now.forEach((m, i) => assert.ok(Math.hypot(...m.p.map((v, k) => v - last![i].p[k])) < 0.2, `${kind} ${men} ${s.toFixed(3)}: man ${i} jumps`));
      last = now;
    }
  }
});

test("a springald's men have their hands on the cranks while the string comes back, and on the bolt while it is carried", () => {
  for (let s = 0.2; s < 0.57; s += 0.01) {
    const { f, g } = crew("springald", s);
    const a = CRANK.from + crankAt(SPRINGALD, s);
    for (const [i, side] of [[0, -1], [1, 1]] as const) {
      const y = CRANK.y + side * CRANK.r * Math.cos(a), z = CRANK.z + side * CRANK.r * Math.sin(a), c = Math.cos(g.pitch), k = Math.sin(g.pitch), at = [side * CRANK.x, g.drop + y * c + z * k, z * c - y * k], mid = f[i].hl.map((v, q) => (v + f[i].hr[q]) / 2);
      assert.ok(Math.hypot(mid[0] - at[0], mid[1] - at[1], mid[2] - at[2]) < 0.03, `man ${i} at ${s.toFixed(2)}`);
      assert.ok(Math.hypot(f[i].px - at[0], f[i].pz - at[2]) < 0.75, "within his reach");
    }
  }
  for (let s = 0.67; s < 0.87; s += 0.01) {
    // (On the line of the bolt, and on its tail half.)
    const { f, g } = crew("springald", s), o = carriedAt("springald", laidAt(SPRINGALD, s), 0, g.pitch, [0, 0, 0, 0, 0]), c = Math.cos(o[3]), d = [0, -Math.sin(o[3]), c];
    for (const h of [f[0].hl, f[0].hr]) {
      const r = [h[0] - o[0], h[1] - g.drop - o[1], h[2] - o[2]], along = r[1] * d[1] + r[2] * d[2];
      assert.ok(Math.hypot(r[0], r[1] - along * d[1], r[2] - along * d[2]) < 1e-6 && along < 0 && along > -1.05, `a hand on it at ${s.toFixed(2)}: ${along.toFixed(2)}`);
    }
  }
});

test("nobody at either machine works with hands that are not on the work: what he holds is within his reach", () => {
  // His shoulders as crews.ts has them, near enough; an arm is 0.53 m from there to the wrist, and the hand.
  const far = (f: Figure) => Math.max(...[f.hl, f.hr].map((h) => Math.hypot(h[0] - f.px - f.ox, h[2] - f.pz - f.oz)));
  for (const kind of KINDS) for (const turn of [0, 0.25, -0.25]) for (let s = 0; s <= 1; s += 0.01) {
    const { f, n } = crew(kind, s, { propTurn: -turn, edge: kind === "springald" ? -1.36 : null });
    for (let i = 0; i < n; i++) {
      if (f[i].hw > 0.5) assert.ok(far(f[i]) < 0.9, `${kind} ${s.toFixed(2)} turned ${turn}: man ${i}'s hands are ${far(f[i]).toFixed(2)} m off`);
      assert.ok(Math.hypot(f[i].ox, f[i].oz) <= 0.4501, "and he does not fall over");
    }
  }
});

test("a harpoon's men bear down on the bars as they come round, harder the more is on the rope, and go over when it lets go", () => {
  const at = (bars: number, strain: number) => crew("harpoon", 1, { haul: { ...HAUL, state: LineState.Fast, winds: true, strain, bars } });
  for (let bars = 0; bars > -6.3; bars -= 0.05) for (const strain of [0.1, 0.8]) {
    const { f, g } = at(bars, strain);
    for (const m of f) for (const h of [m.hl, m.hr]) {
      // On the circle a hand goes round the axle, above the grass.
      const r = Math.hypot(h[1] - g.drop - DRUM.y, h[2] - DRUM.z);
      assert.ok(r > 0.45 && r < 0.95, `${bars.toFixed(2)}: ${r.toFixed(2)} from the axle`);
      assert.ok(h[1] > 0.35, "over the grass");
    }
  }
  const low = (strain: number) => Math.max(...Array.from({ length: 32 }, (_, i) => at(-i * 0.05, strain).f[1].crouch));
  assert.ok(low(0.85) > low(0.1) + 0.1, "lower under a hard rope");
  const stood = at(-1, 0.9).f[1], falls = crew("harpoon", 1, { haul: { ...HAUL, state: LineState.Back, bars: -1, since: 0.3, jolt: 1 } }).f[1];
  assert.ok(falls.lean < -0.3 && falls.pz < stood.pz - 0.3, "over backwards");
  const up = crew("harpoon", 1, { haul: { ...HAUL, state: LineState.Back, bars: -1, since: 2.5, jolt: 1 } }).f[1];
  assert.ok(up.lean > -0.05, "and up again");
  assert.ok(HIDE_NEAR > 0);
});

// --- what is drawn -------------------------------------------------------------------------------------

const mat = () => new THREE.MeshStandardNodeMaterial();
const springs = new Springs({ wood: mat(), iron: mat(), rope: mat() }, getNoiseTexture(), () => 0);
springs.build([
  { id: 0, weapon: "springald", x: 0, y: 9.7, z: 0, baseYaw: 0, floor: 8, end: -0.4 },
  { id: 8, weapon: "harpoon", x: 40, y: LINE_GROUND.up, z: 0, baseYaw: 0, floor: 0 },
]);
const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 500);
const DEG = 180 / Math.PI;
/** The highest anything of one stands in its gunner's view within `side` degrees of the cross, and the string's middle: degrees from the cross. */
function seen(id: number, kind: "springald" | "harpoon", yaw: number, pitch: number, side: number) {
  const at = id === 0 ? new THREE.Vector3(0, 9.7, 0) : new THREE.Vector3(40, LINE_GROUND.up, 0), E = eyeOf(kind), w = WEAPONS[kind];
  springs.aim(id, { yaw, pitch, stage: 1, age: 1e6, back: 0, out: false, fell: false, root: null, tip: null });
  springs.update(0, 1, camera);
  springs.root.updateMatrixWorld(true);
  const way = (p: number) => new THREE.Vector3(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p));
  const eye = at.clone().setY(at.y + E.up).addScaledVector(way(pitch), -E.back), view = way(pitch - sightOf(w, BARREL[kind]).down), right = view.clone().cross(new THREE.Vector3(0, 1, 0)).normalize(), up = right.clone().cross(view), v = new THREE.Vector3();
  let best = -90;
  springs.root.children.find((o) => o.name.startsWith(`spring-${id}-`))!.traverseVisible((o) => {
    const p = (o as THREE.Mesh).geometry?.attributes.position;
    if (!p) return;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p as THREE.BufferAttribute, i).applyMatrix4(o.matrixWorld).sub(eye);
      const ahead = v.dot(view);
      if (ahead < 0.1 || Math.abs(Math.atan2(v.dot(right), ahead)) * DEG > side) continue;
      best = Math.max(best, Math.atan2(v.dot(up), ahead) * DEG);
    }
  });
  v.set(0, 0.03, bowOf(kind).drawn).applyEuler(new THREE.Euler(-pitch, yaw, 0, "YXZ")).add(at).sub(eye);
  return { top: best, string: Math.atan2(v.dot(up), v.dot(view)) * DEG };
}

test("one looks over both: however they are laid, nothing of them comes near the cross, and the string is in the lower third", () => {
  for (const [id, kind] of [[0, "springald"], [8, "harpoon"]] as const) {
    const w = WEAPONS[kind];
    for (const y of [-0.5, 0, 0.5]) for (const p of [w.minPitch, 0, w.restPitch, w.maxPitch]) {
      const s = seen(id, kind, y, p, 25);
      assert.ok(s.top < -8, `${kind} at ${y}, ${p}: ${s.top.toFixed(1)} degrees from the cross`);
      // (The view is 55 degrees high: a third of it from the foot is ten degrees under the middle.)
      // (Laid as high as it goes the springald's string is just under the edge.)
      assert.ok(s.string < -10 && s.string > (p > 0.3 ? -29 : -27.4), `${kind} at ${y}, ${p}: its string at ${s.string.toFixed(1)}`);
    }
  }
});

test("their marks are where the bolt and the dart pass, seen from there", () => {
  for (const kind of KINDS) {
    const w = WEAPONS[kind], S = sightOf(w, BARREL[kind]), E = eyeOf(kind), pitch = 0.1, b = BARREL[kind], H = 1000;
    const path = predictPath([0, H + Math.sin(pitch) * b, Math.cos(pitch) * b], [0, Math.sin(pitch) * w.speed, Math.cos(pitch) * w.speed], null, 0, 0, flightCoef(w.projectile), 6, 1), eye = { y: H + E.up - Math.sin(pitch) * E.back, z: -Math.cos(pitch) * E.back };
    for (const m of [{ at: S.cross, below: 0 }, ...S.marks]) {
      let i = 0;
      while ((i + 1) * 3 < path.length && Math.hypot(path[i * 3 + 2], path[i * 3 + 1] - H) < m.at) i++;
      const below = pitch - S.down - Math.atan2(path[i * 3 + 1] - eye.y, path[i * 3 + 2] - eye.z);
      near(below, m.below, 0.006, `${kind} at ${m.at} m`);
    }
  }
});

test("a rope is laid from the drum to the dart, never under the ground, and in two when it has parted", () => {
  const row = (state: number, x: number, y: number, z: number, strain: number, gone = 0) => Float32Array.from({ length: LINE_STRIDE }, (_, i) => [8, state, 1, x, y, z, 0, -0.1, 0.99, strain, 0, gone, Math.hypot(x - 40, y - 1.75, z) + (strain ? -0.5 : 0.8), 1][i]);
  const mesh = springs.root.getObjectByName("harpoon-rope") as THREE.Mesh, lowest = () => {
    const p = mesh.geometry.attributes.position as THREE.BufferAttribute, t = mesh.geometry.attributes.aThick as THREE.BufferAttribute;
    let low = Infinity, far = 0;
    for (let i = 0; i < p.count; i++) if (t.getX(i) > 0.02) (low = Math.min(low, p.getY(i))), (far = Math.max(far, p.getZ(i)));
    return { low, far };
  };
  const play = (r: Float32Array | null, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      springs.setLines(r ?? new Float32Array(LINE_STRIDE), r ? 1 : 0);
      springs.aim(8, { yaw: 0, pitch: 0.1, stage: 1, age: 9, back: 0, out: false, fell: false, root: null, tip: null });
      springs.update(1 / 60, 2 + t, camera);
    }
  };
  play(row(LineState.Fast, 42, 6, 90, 0), 1.5);
  const slack = lowest();
  assert.ok(slack.low >= 0.02 && slack.low < 0.06, `slack it lies on the ground: ${slack.low}`);
  assert.ok(slack.far > 85);
  play(row(LineState.Fast, 42, 6, 90, 0.7), 1.5);
  assert.ok(lowest().low > 0.7, `taut it hangs over it: ${lowest().low}`);
  assert.ok(springs.haulOf(8)!.winds && springs.haulOf(8)!.strain > 0.69);
  springs.news(8, LineNews.Snaps);
  assert.ok(springs.haulOf(8)!.jolt === 1 && springs.haulOf(8)!.since === 0);
  play(row(LineState.Back, 41.6, 3, 70, 0), 0.5);
  const two = lowest();
  assert.ok(two.low >= 0.02, "neither half goes under");
  play(row(LineState.Back, 40.1, 1, 8, 0), 1);
  play(null, 0.2);
  assert.equal(springs.haulOf(8)!.state, LineState.Coiled);
  assert.equal(springs.haulOf(0), null, "a springald has none");
});
