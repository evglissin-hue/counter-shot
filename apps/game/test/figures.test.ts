// The men without three.js: their body as it is built from numbers, the bones that come of a pose, and who wears what.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BONE, BONES, FEATURE, MAN, SLOT, SLOTS, figureShape, restOf, type Build, type Detail } from "../src/render/figureShapes";
import { P_ANK_L, P_ANK_R, P_HAND_L, P_HAND_R, P_PEL, P_POLE_L, P_POLE_R, P_SCALE, POSE_N, Skeleton, XF_N, XF_SCALE, XF_STRIDE, OWN_N, follow, holdOwn } from "../src/render/figurePose";
import { GUNNER, MATE, dressMan, leads, newDress, wornBy } from "../src/render/figureDress";
import { CREW, HOUSEHOLD, MASON, MUSKETEER, PIKEMAN, POWDER_BOY, SAPPER, breadthOf, isWoman, sizeOf } from "../src/render/minionRig";
import { folkOf } from "../src/fortsOf";
import { NATION_NAMES, NATIONS, type NationName } from "@keepfall/content";

/** A people of stone, half as wide again as they should be and no taller than a man's chest: numbers alone. */
const STONEFOLK: Build = { ...MAN, ankle: 0.1, knee: 0.36, hip: 0.6, waist: 0.76, ribs: 0.98, shoulder: 1.16, neck: 1.22, head: 1.39, hipX: 0.15, shoulderX: 0.33, upperArm: 0.3, foreArm: 0.3, headSize: 1.35, handSize: 1.7, footSize: 1.35, girth: 1.5, arms: 1.5, legs: 1.5 };

test("a man is whole at every distance: painted, tied to his bones, and lighter the farther off he is", () => {
  let last = Infinity;
  for (const d of [2, 1, 0] as Detail[]) {
    const s = figureShape(MAN, d), n = s.pos.length / 3, tris = s.idx.length / 3;
    assert.ok(tris < [2050, 6000, 12900][d] && tris < last * 0.62, `detail ${d}: ${tris} triangles`);
    last = tris;
    assert.ok(s.pos.every(Number.isFinite) && s.nor.every(Number.isFinite));
    assert.ok(s.idx.every((i) => i >= 0 && i < n));
    assert.equal(s.paint.length, n * 4);
    assert.equal(s.bone.length, n * 4);
    assert.equal(s.more.length, n * 4);
    assert.ok(s.form.length === n && s.form.every((v) => Math.abs(v) < 0.05));
    for (let i = 0; i < n; i++) {
      const [a, b, w, j] = s.bone.slice(i * 4, i * 4 + 4), f = s.more[i * 4], slot = s.paint[i * 4 + 3];
      assert.ok(a >= 0 && a < BONES && b >= 0 && b < BONES && w >= 0 && w <= 1 && j >= -1 && j <= 9, `corner ${i} hangs from a bone`);
      assert.ok(f >= -49 && f < 48 && Number.isInteger(f), "a piece goes with one bit, or with its absence (24 of them to a word)");
      assert.ok(slot >= 0 && slot < SLOTS && Number.isInteger(slot));
    }
    // Every triangle belongs to one piece, so a piece that is not worn folds away whole.
    for (let t = 0; t < s.idx.length; t += 3) assert.equal(new Set([0, 1, 2].map((k) => s.more[s.idx[t + k] * 4])).size, 1);
    // Feet on the ground, and the size of a man (his hat and its feather on top).
    const ys = s.pos.filter((_v, i) => i % 3 === 1);
    assert.ok(Math.min(...ys) > -0.01 && Math.min(...ys) < 0.03 && Math.max(...ys) > 1.8 && Math.max(...ys) < 2.3, `from ${Math.min(...ys)} to ${Math.max(...ys)} m`);
  }
});

test("another people is another table of numbers", () => {
  const s = figureShape(STONEFOLK, 1), ys = s.pos.filter((_v, i) => i % 3 === 1), xs = s.pos.filter((_v, i) => i % 3 === 0);
  assert.ok(s.pos.every(Number.isFinite));
  assert.ok(Math.max(...ys) < 1.9 && Math.max(...xs) > 0.42, "short and broad");
  const sk = new Skeleton(STONEFOLK), P = stand(STONEFOLK), X = new Float32Array(XF_N);
  sk.solve(P, 0, 0, 0, 0, 0, X, 0);
  assert.ok(X.every(Number.isFinite));
});

/** A man standing straight with his arms hanging, as he is built. */
function stand(b: Build): Float32Array {
  const P = new Float32Array(POSE_N), wrist = b.shoulder - b.upperArm - b.foreArm;
  P[P_PEL + 1] = b.hip + 0.03;
  P.set([b.hipX, b.ankle, 0], P_ANK_L);
  P.set([-b.hipX, b.ankle, 0], P_ANK_R);
  P.set([b.shoulderX - 0.034 * b.handSize, wrist - 0.052 * b.handSize, 0], P_HAND_L);
  P.set([-b.shoulderX + 0.034 * b.handSize, wrist - 0.052 * b.handSize, 0], P_HAND_R);
  P.set([0, 0, -1], P_POLE_L);
  P.set([0, 0, -1], P_POLE_R);
  P[P_SCALE] = 1;
  return P;
}

test("a man who stands as he is built has every bone where the body was made for it", () => {
  const sk = new Skeleton(MAN), X = new Float32Array(XF_N), rest = restOf(MAN);
  sk.solve(stand(MAN), 0, 0, 0, 0, 0, X, 0);
  for (let b = 0; b < BONES; b++) for (let k = 0; k < 3; k++) assert.ok(Math.abs(X[b * XF_STRIDE + k] - rest[b * 3 + k]) < 0.03, `bone ${b} axis ${k}: ${X[b * XF_STRIDE + k].toFixed(3)} for ${rest[b * 3 + k].toFixed(3)}`);
  // Turned about and set down elsewhere, he is the same man.
  const Y = new Float32Array(XF_N);
  sk.solve(stand(MAN), 0, 5, 1, -3, Math.PI / 2, Y, 0);
  for (let b = 0; b < BONES; b++) {
    assert.ok(Math.abs(Y[b * XF_STRIDE] - (5 + X[b * XF_STRIDE + 2])) < 1e-4 && Math.abs(Y[b * XF_STRIDE + 2] - (-3 - X[b * XF_STRIDE])) < 1e-4);
    const q = Y.slice(b * XF_STRIDE + 3, b * XF_STRIDE + 7);
    assert.ok(Math.abs(Math.hypot(...q) - 1) < 1e-4, "a turn is a turn");
  }
});

test("on a body the sim moves, hands, feet, chest and hat start as he held them and go limp on their joints", () => {
  const sk = new Skeleton(MAN), X = new Float32Array(XF_N);
  sk.solve(stand(MAN), 0, 2, 0, 3, 0.7, X, 0);
  const own = new Float32Array(OWN_N), Y = X.slice();
  holdOwn(X, 0, own);
  follow(Y, 0, sk, own, 1);
  for (let i = 0; i < BONES * XF_STRIDE; i++) assert.ok(Math.abs(Y[i] - X[i]) < 0.03, `number ${i} as he was struck`);
  follow(Y, 0, sk, own, 0);
  assert.equal(Y[XF_SCALE], 1);
  const foot = BONE.footL * XF_STRIDE;
  assert.ok(Math.abs(Y[foot] - X[foot]) < 0.03 && Math.abs(Y[foot + 1] - X[foot + 1]) < 0.03, "the foot stays on its leg");
  assert.ok(Math.hypot(Y[foot + 3] - X[foot + 3], Y[foot + 4] - X[foot + 4], Y[foot + 5] - X[foot + 5]) > 0.1, "and drops");
});

test("a man looks the same each time, and no two look alike", () => {
  const red = [0.4, 0.01, 0.02] as const, seen = new Set<string>();
  for (let id = 0; id < 120; id++) {
    const a = dressMan(id, PIKEMAN, red, newDress()), b = dressMan(id, PIKEMAN, red, newDress());
    assert.deepEqual(a, b);
    seen.add(`${a.mask}|${[...a.colours].map((v) => v.toFixed(2)).join()}`);
  }
  assert.ok(seen.size > 116, `${seen.size} different men of 120`);
});

test("his side's colour is on every man, and the trades are told apart by what they wear", () => {
  const red = [0.4, 0.01, 0.02] as const, has = (m: number, f: keyof typeof FEATURE) => (m & (1 << FEATURE[f])) !== 0;
  const trades = [PIKEMAN, MASON, CREW, SAPPER, MUSKETEER, POWDER_BOY, HOUSEHOLD, GUNNER, MATE];
  for (const t of trades) {
    for (let id = 0; id < 60; id++) {
      const d = dressMan(id, t, red, newDress()), at = (slot: number) => [...d.colours.slice(slot * 3, slot * 3 + 3)];
      const coat = at(SLOT.coat), team = at(SLOT.team);
      assert.deepEqual(team, [...Float32Array.from(red)]);
      const inCloth = coat[0] > 0.15 && coat[0] > coat[1] * 8 && (has(d.mask, "coat") || has(d.mask, "doublet"));
      assert.ok(inCloth || has(d.mask, "cap") || has(d.mask, "sash") || has(d.mask, "hat") || t === HOUSEHOLD || t === MATE, `trade ${t} man ${id} shows his side`);
      assert.ok(has(d.mask, "sleeved") !== has(d.mask, "rolled"), "one pair of sleeves");
      assert.ok(["morion", "hat", "cap", "pot", "bandage"].filter((h) => has(d.mask, h as keyof typeof FEATURE)).length <= 1, "one thing on his head");
      assert.ok(!(has(d.mask, "coat") && has(d.mask, "doublet")), "one coat");
      assert.ok(d.girth >= 0 && d.girth < 1.3);
      if (t === SAPPER) assert.ok(has(d.mask, "pot") && has(d.mask, "breast"));
      if (t === MUSKETEER) assert.ok(has(d.mask, "hat") && has(d.mask, "flasks"));
      if (t === CREW) assert.ok(has(d.mask, "rolled"));
      if (t === MASON) assert.ok(has(d.mask, "apron"));
      if (t === POWDER_BOY) assert.ok(!has(d.mask, "beard") && !has(d.mask, "moustache"));
    }
  }
  // About one man in nine carries the colours, and dresses for it.
  const first = [...Array(90).keys()].filter((id) => leads(id, PIKEMAN));
  assert.equal(first.length, 10);
  for (const id of first) assert.ok(["plume", "sash", "breast"].every((f) => has(dressMan(id, PIKEMAN, red, newDress()).mask, f as keyof typeof FEATURE)));
  assert.ok(!leads(first[0], MUSKETEER));
});

const wears = (d: { mask: number; more: number }, f: keyof typeof FEATURE) => ((FEATURE[f] < 24 ? d.mask >> FEATURE[f] : d.more >> (FEATURE[f] - 24)) & 1) !== 0;

test("each nation's people are dressed once from head to foot, in their lord's cloth", () => {
  const red = [0.4, 0.01, 0.02] as const;
  for (const people of NATION_NAMES) {
    let women = 0;
    for (const t of [PIKEMAN, MASON, CREW, SAPPER, MUSKETEER, POWDER_BOY, HOUSEHOLD, GUNNER, MATE]) {
      for (let id = 0; id < 80; id++) {
        const d = dressMan(id, t, red, newDress(), people), on = (...f: Array<keyof typeof FEATURE>) => f.filter((x) => wears(d, x)).length, who = `${people} ${t} ${id}`;
        assert.deepEqual(d, dressMan(id, t, red, newDress(), people));
        assert.equal(on("sleeved", "rolled", "bare"), 1, `${who}: one pair of sleeves, or none`);
        assert.equal(on("coat", "long", "doublet", "tunic", "jerkin"), 1, `${who}: one coat`);
        assert.equal(on("boots", "garter", "bound"), 1, `${who}: one pair of legs`);
        assert.ok(on("morion", "hat", "cap", "pot", "bandage", "iron", "coif", "hood", "knit", "kerchief") <= 1, `${who}: one thing on the head`);
        assert.ok(on("iron", "hat", "cap", "coif", "bandage", "hair", "hood", "knit", "kerchief") > 0, `${who}: nobody is bald`);
        assert.ok(on("roll", "shield", "hank") <= 1, `${who}: one thing on his back`);
        assert.ok(!(on("hood") && on("hair", "tail", "plaits", "scarf", "ruff", "collar")), `${who}: nothing comes through a hood`);
        if (t !== POWDER_BOY) assert.ok(d.colours[SLOT.coat * 3] > 0.15 && d.colours[SLOT.coat * 3] > d.colours[SLOT.coat * 3 + 1] * 6, `${who} shows his side`);
        assert.ok(d.mask < 2 ** 24 && d.more < 2 ** 24 && d.mask >= 0 && d.more >= 0);
        if (d.woman) {
          women++;
          assert.ok(!on("beard", "moustache") && t !== POWDER_BOY, `${who}: women have no beards`);
        }
      }
    }
    assert.ok(women > 120 && women < (people === "rope" ? 290 : 260), `${women} women of 720`);
  }
  for (let id = 0; id < 60; id++) assert.ok(!isWoman(id, PIKEMAN, null) && breadthOf(id, PIKEMAN, null) === 1, "without nations everybody is as he was");
});

test("the nation of rope is one light trade: a rope across every chest, no iron on anybody, and no two alike", () => {
  const red = [0.4, 0.01, 0.02] as const, companies = [PIKEMAN, CREW, SAPPER, MUSKETEER];
  for (const t of [...companies, MASON, HOUSEHOLD, GUNNER, MATE]) for (let id = 0; id < 80; id++) {
    const d = dressMan(id, t, red, newDress(), "rope"), on = (...f: Array<keyof typeof FEATURE>) => f.filter((x) => wears(d, x)).length, who = `${t} ${id}`;
    assert.equal(on("morion", "pot", "iron", "breast", "shield", "sword", "flasks"), 0, `${who} wears no iron and carries no powder`);
    assert.ok(on("bare", "rolled") === 1, `${who}: bare forearms`);
    assert.ok(on("slim") === 1 && on("coil", "hank", "gear") > 0, `${who} has rope about him somewhere`);
    if (companies.includes(t)) assert.equal(on("coil"), 1, `${who}: a hank across his chest`);
  }
  // Six who walk together are six different people.
  for (let first = 0; first < 120; first += 6) {
    const looks = new Set([0, 1, 2, 3, 4, 5].map((k) => { const d = dressMan(first + k, PIKEMAN, red, newDress(), "rope"); return `${d.mask} ${d.more} ${[...d.colours].map((v) => v.toFixed(2)).join()}`; }));
    assert.equal(looks.size, 6);
  }
});

test("the nations are told apart by their outlines alone", () => {
  const s = figureShape(MAN, 0), red = [0.4, 0.01, 0.02] as const;
  /** How wide a man is at the shoulders for his height, and how wide what he wears over his ears is for his head. */
  const outline = (id: number, people: NationName) => {
    const d = dressMan(id, PIKEMAN, red, newDress(), people), size = sizeOf(id, PIKEMAN, people);
    let shoulders = 0, brim = 0, hem = 0, rope = 0, thigh = 0;
    for (let i = 0; i < s.pos.length / 3; i++) {
      const f = s.more[i * 4], piece = f < -1 ? -2 - f : f, has = piece < 0 ? 1 : (piece < 24 ? d.mask >> piece : d.more >> (piece - 24)) & 1;
      // (Some pieces show only where he has none of another.)
      if (has === (f < -1 ? 1 : 0)) continue;
      const x = Math.abs(s.pos[i * 3]) * d.breadth, y = s.pos[i * 3 + 1];
      if (y > MAN.shoulder - 0.16 && y < MAN.neck) shoulders = Math.max(shoulders, x);
      if (y > MAN.head && s.bone[i * 4] === BONE.hat && f !== FEATURE.plume) brim = Math.max(brim, x);
      if (y < MAN.knee + 0.06 && s.bone[i * 4] === BONE.skirt) hem = Math.max(hem, x);
      // (How far it stands out from his chest; and how stout his legs are, half way up.)
      if (f === FEATURE.coil && y > MAN.waist && y < MAN.ribs) rope = Math.max(rope, s.pos[i * 3 + 2] - 0.15);
      if (y > 0.6 && y < 0.72 && s.bone[i * 4] === BONE.thighL) thigh = Math.max(thigh, x - MAN.hipX * d.breadth);
    }
    return { broad: (2 * shoulders) / (MAN.head + 0.15), brim: brim / (0.088 * MAN.headSize * d.breadth), hem, tall: size * (MAN.head + 0.15), rope, thigh };
  };
  for (let id = 0; id < 120; id++) {
    const a = outline(id, "ashwright"), g = outline(id, "graniteborn");
    assert.ok(a.broad < 0.36 && g.broad > 0.42, `broad for his height: ${a.broad.toFixed(2)} against ${g.broad.toFixed(2)}`);
    assert.ok(a.brim > 1.8 && g.brim < 1.6, `a brim: ${a.brim.toFixed(2)} against ${g.brim.toFixed(2)}`);
    assert.ok(a.hem > 0.2 && g.hem === 0, "a coat to the knee, or none");
    assert.ok(a.tall > 1.66 && g.tall < 1.76, `tall: ${a.tall.toFixed(2)} against ${g.tall.toFixed(2)} m`);
    const r = outline(id, "rope");
    assert.ok(r.broad < 0.36 && r.brim < 1.6 && r.hem === 0, `lean, no brim and no skirts: ${r.broad.toFixed(2)} ${r.brim.toFixed(2)}`);
    assert.ok(r.rope > 0.05 && a.rope === 0 && g.rope === 0, `a rope as thick as an arm: ${r.rope.toFixed(2)} m`);
    assert.ok(r.thigh < a.thigh * 0.75 && r.thigh < g.thigh * 0.6, `nothing flaps about his legs: ${r.thigh.toFixed(3)} against ${a.thigh.toFixed(3)} and ${g.thigh.toFixed(3)} m`);
  }
});

test("what nobody on a field has on is not drawn there, and nobody has on what is not", () => {
  const red = [0.4, 0.01, 0.02] as const, all = figureShape(MAN, 0);
  const drawn = (worn: readonly [number, number]) => {
    let n = 0;
    for (let t = 0; t < all.idx.length; t += 3) {
      const f = all.more[all.idx[t] * 4];
      if (f < 0 || (f < 24 ? worn[0] >> f : worn[1] >> (f - 24)) & 1) n++;
    }
    return n;
  };
  for (const people of [null, ...NATION_NAMES]) {
    const [mask, more] = wornBy([people, people]);
    for (const t of [PIKEMAN, MASON, CREW, SAPPER, MUSKETEER, POWDER_BOY, HOUSEHOLD, GUNNER, MATE]) for (let id = 0; id < 400; id++) {
      const d = dressMan(id, t, red, newDress(), people);
      assert.equal(d.mask & ~mask, 0, `${people} ${t} ${id}: ${d.mask & ~mask}`);
      assert.equal(d.more & ~more, 0, `${people} ${t} ${id}: ${d.more & ~more}`);
    }
  }
  // Two peoples at once cost about what everybody did when the whole chest of clothes was drawn for each, before there were three.
  for (const a of NATION_NAMES) for (const b of NATION_NAMES) assert.ok(drawn(wornBy([a, b])) < 1640, `${a} and ${b}: ${drawn(wornBy([a, b]))} triangles`);
});

test("whose men they are: the match says it, or else what their castle is", () => {
  assert.deepEqual(folkOf([null, null], ["square", "square"]), [null, null]);
  assert.deepEqual(folkOf([null, null], ["cairn", "square"]), ["graniteborn", null]);
  assert.deepEqual(folkOf([null, null], ["hold", "square"]), [null, null]);
  assert.deepEqual(folkOf([null, null], ["square", "rigged"]), [null, "rope"]);
  assert.deepEqual(folkOf([NATIONS.graniteborn, NATIONS.ashwright], ["cairn", "square"]), ["graniteborn", "ashwright"]);
  assert.deepEqual(folkOf([NATIONS.ashwright, NATIONS.graniteborn], ["square", "square"]), ["ashwright", "graniteborn"]);
  assert.deepEqual(folkOf([NATIONS.rope, NATIONS.rope], ["rigged", "rigged"]), ["rope", "rope"]);
});
