import { test } from "node:test";
import assert from "node:assert/strict";
import { BUILDING_KINDS, BUILDINGS, HIRE, HIRE_KINDS, MATCH_EMPLACEMENTS, NATIONS, PLOTS, PURSE, PURSE_LINES, UPGRADES, WEAPON_COST, type Emplacement, type PurseLine } from "@keepfall/content";
import type { MatchInput } from "@keepfall/rules";
import { hiredLine, nextErrand, Purse, type PurseView } from "../src/march/purse.ts";

const kind = (k: string) => BUILDING_KINDS.indexOf(k as never);

/** A castle as a skirmish begins: a barracks, a magazine and four guns. */
function castle(): { plots: Array<{ kind: number; state: number }>; guns: Emplacement[] } & PurseView {
  const plots = PLOTS.map(() => ({ kind: -1, state: 0 }));
  plots[0] = { kind: kind("barracks"), state: 2 };
  plots[5] = { kind: kind("magazine"), state: 2 };
  return { gold: 150, plots, guns: MATCH_EMPLACEMENTS.slice(0, 8).map((e) => ({ ...e })), foundry: false, powder: { stock: 100, cap: 160, magazine: 5 }, buttresses: [0, 0, 0, 0], men: true, repairs: { gate: true, walls: true, towers: true, keep: true, works: true } };
}

/** What the match would make of an input: paid for, and there. */
function apply(v: ReturnType<typeof castle>, i: MatchInput) {
  if (i.kind === "build") {
    const ruin = v.plots[i.plot].state === 3;
    v.gold -= BUILDINGS[i.building].cost * (ruin ? 0.5 : 1);
    v.plots[i.plot] = { kind: kind(i.building), state: 2 };
    if (i.building === "foundry") (v as { foundry: boolean }).foundry = true;
  } else if (i.kind === "buy") {
    v.gold -= WEAPON_COST[i.weapon];
    const e = v.guns.find((g) => g.id === i.emplacement)!;
    e.empty = false;
    e.weapon = i.weapon;
  } else if (i.kind === "upgrade") {
    v.gold -= UPGRADES[i.upgrade].cost;
    v.guns.find((g) => g.id === i.emplacement)!.upgrade = i.upgrade;
  } else if (i.kind === "buttress") (v.buttresses as number[])[["front", "back", "left", "right"].indexOf(i.face)] = 2;
}

/** Let it spend for a long while with gold to spare: what it bought, in order. */
function spree(line: PurseLine, v = castle()): string[] {
  const p = new Purse(), out: string[] = [];
  p.reset(line);
  for (let t = 0; t < 400_000; t += 500) {
    v.gold += 100;
    const { inputs } = p.tick(t, v);
    for (const i of inputs) {
      if (i.kind === "build") out.push(i.building);
      else if (i.kind === "buy") out.push(i.weapon);
      else if (i.kind === "upgrade") out.push(i.upgrade);
      else if (i.kind === "buttress") out.push(`pier ${i.face}`);
      apply(v, i);
    }
  }
  return out;
}

test("each word buys its own things first, and in the end a castle has everything there is room for", () => {
  assert.deepEqual(spree("men").slice(0, 3), ["barracks", "mill", "barracks"]);
  // (Guns: better ones. No line of the purse buys another: GUNS_MOST.)
  assert.deepEqual(spree("guns").slice(0, 5), ["mill", "foundry", "heavyShot", "quickLoader", "longChain"]);
  for (const line of PURSE_LINES) assert.ok(!spree(line).some((x) => x in WEAPON_COST), `${line}: ${spree(line).join()}`);
  assert.deepEqual(spree("walls").slice(0, 3), ["mill", "pier front", "barracks"]);
  const all = PURSE_LINES.map((l) => spree(l).slice().sort());
  assert.deepEqual(all[0], all[1]);
  assert.deepEqual(all[1], all[2]);
  assert.ok(all[0].includes("spotter") && all[0].filter((x) => x === "barracks").length === 2 && all[0].filter((x) => x.startsWith("pier")).length === 4, all[0].join());
});

test("he buys only what there is gold for, and one thing at a time", () => {
  const v = castle(), p = new Purse();
  p.reset("men");
  assert.deepEqual(p.tick(0, v).inputs, []);
  assert.equal(p.next?.what, "a barracks");
  assert.ok(Math.abs(p.share(110) - 0.5) < 1e-9);
  v.gold = 900;
  assert.deepEqual(p.tick(100, v).inputs, [{ kind: "build", plot: 4, building: "barracks" }]);
  // The match has not said yet that it is rising: he waits.
  assert.deepEqual(p.tick(600, v).inputs, []);
  v.plots[4] = { kind: kind("barracks"), state: 1 };
  assert.deepEqual(p.tick(2600, v).inputs, [{ kind: "build", plot: 2, building: "mill" }]);
});

test("a ruin is put back for half before anything new of its kind, and the magazine before everything", () => {
  const v = castle();
  v.plots[0].state = 3;
  v.plots[5].state = 3;
  assert.equal(nextErrand("guns", v)!.what, "the magazine again");
  assert.equal(nextErrand("guns", v)!.cost, BUILDINGS.magazine.cost / 2);
  v.plots[5].state = 2;
  const e = nextErrand("men", v)!;
  assert.deepEqual([e.what, e.input], ["the barracks again", { kind: "build", plot: 0, building: "barracks" }]);
});

test("powder comes first when the store runs low; without powder in the match nobody builds a mill", () => {
  const v = castle(), p = new Purse();
  p.reset("guns");
  v.gold = 70;
  (v.powder as { stock: number }).stock = 8;
  assert.deepEqual(p.tick(0, v).inputs.filter((i) => i.kind === "powder").length, 1);
  assert.deepEqual(p.tick(500, v).inputs.filter((i) => i.kind === "powder").length, 0);
  const dry = { ...castle(), powder: null };
  assert.equal(nextErrand("guns", dry)!.what, "a foundry");
  for (const line of PURSE_LINES) assert.ok(!spree(line, { ...castle(), powder: null }).some((x) => x === "mill" || x === "magazine"));
});

test("a castle that sends no companies here is not asked about men, and builds no barracks", () => {
  const v = { ...castle(), men: false }, p = new Purse();
  p.reset("men");
  assert.deepEqual(p.lines(false), ["guns", "walls"]);
  p.tick(0, v);
  assert.equal(p.line, "guns");
  assert.equal(p.after(false), "walls");
  assert.equal(p.after(true), "walls");
  for (const line of ["guns", "walls"] as const) assert.ok(!spree(line, { ...castle(), men: false }).includes("barracks"));
});

test("the second barracks sends sappers with its pikes and the third muskets, once each stands", () => {
  const v = castle(), p = new Purse();
  p.reset("men");
  const mixes = () => p.tick(0, v).inputs.filter((i) => i.kind === "barracks");
  assert.deepEqual(mixes(), []);
  v.plots[4] = { kind: kind("barracks"), state: 1 };
  assert.deepEqual(mixes(), []);
  v.plots[4].state = 2;
  assert.deepEqual(mixes(), [{ kind: "barracks", plot: 4, mix: "breach" }]);
  assert.deepEqual(mixes(), []);
  v.plots[2] = { kind: kind("barracks"), state: 2 };
  assert.deepEqual(mixes(), [{ kind: "barracks", plot: 2, mix: "volley" }]);
});

test("masons are kept off the walls while the purse is light, unless the walls come first", () => {
  const p = new Purse();
  p.reset("men");
  const off = (v: PurseView) => p.tick(0, v).inputs.filter((i) => i.kind === "repair");
  assert.deepEqual(off({ ...castle(), gold: 10 }), [{ kind: "repair", repair: "walls", on: false }, { kind: "repair", repair: "towers", on: false }]);
  assert.deepEqual(off({ ...castle(), gold: 60 }), []);
  p.choose("walls");
  assert.deepEqual(off({ ...castle(), gold: 0, repairs: { gate: true, walls: false, towers: false, keep: true, works: true } }), [{ kind: "repair", repair: "walls", on: true }, { kind: "repair", repair: "towers", on: true }]);
  assert.deepEqual(p.choose("walls"), [{ kind: "household", first: "walls" }]);
});

test("an errand the match will not have is left alone for a while, and the next one done", () => {
  const v = castle(), p = new Purse();
  p.reset("men");
  v.gold = 1000;
  const first = p.tick(0, v).inputs[0];
  assert.deepEqual(first, { kind: "build", plot: 4, building: "barracks" });
  // Nothing came of it.
  const second = p.tick(2300, v).inputs[0];
  assert.deepEqual(second, { kind: "build", plot: 4, building: "mill" });
  v.plots[4] = { kind: kind("mill"), state: 1 };
  // Later he tries again (the place is another one by now).
  assert.deepEqual(p.tick(24_000, v).inputs[0], { kind: "build", plot: 2, building: "barracks" });
});

test("a gun whose place is shot away is not bought, and what cannot be had now does not hold up the rest", () => {
  const v = { ...castle(), mountDown: [false, false, false, false, true, true, true, false] };
  v.plots[4] = { kind: kind("mill"), state: 2 };
  // No place for a swivel: the foundry then.
  assert.equal(nextErrand("guns", v)!.what, "a foundry");
  // Every list names only things that exist.
  for (const l of PURSE_LINES) for (const w of PURSE[l]) assert.ok("have" in w ? w.have in BUILDINGS : "gun" in w ? w.gun in WEAPON_COST : "better" in w ? w.better in UPGRADES : "hire" in w ? HIRE_KINDS.includes(w.hire) : ["front", "back", "left", "right"].includes(w.prop));
});

/** A castle with everything built, bought and bettered there is room for. */
function full(line: PurseLine = "men", nation = null as PurseView["nation"]) {
  const v = { ...castle(), nation };
  spree(line, v);
  return v;
}

test("with nothing left to build he hires, again and again, and never before the match would have it; where nobody is for hire the castle has everything", () => {
  const v = full() as ReturnType<typeof castle>, p = new Purse();
  assert.equal(nextErrand("men", v), null, "nobody is for hire here");
  v.hire = { wait: 0, giant: false };
  for (const line of PURSE_LINES) assert.deepEqual(nextErrand(line, v)!.input, { kind: "hire", what: "company" });
  p.reset("walls");
  v.gold = HIRE.price.company - 1;
  assert.deepEqual(p.tick(0, v).inputs.filter((i) => i.kind === "hire"), []);
  assert.equal(p.next!.what, "another company");
  v.gold = 5000;
  const first = p.tick(1000, v);
  assert.deepEqual(first.inputs, [{ kind: "hire", what: "company" }]);
  assert.match(first.say, /nothing left to build/);
  // The match has them come: the next may follow in a while. He is saving for it, and says nothing.
  v.hire = { wait: 900, giant: false };
  assert.deepEqual(p.tick(4000, v).inputs, []);
  assert.equal(p.next!.what, "another company");
  v.hire = { wait: 0, giant: false };
  assert.deepEqual(p.tick(21_000, v), { inputs: [{ kind: "hire", what: "company" }], say: "" });
  // Refused (there are as many men about as there may be): he leaves it for a while.
  assert.deepEqual(p.tick(24_000, v).inputs, []);
  assert.equal(p.next, null);
  assert.deepEqual(p.tick(45_000, v).inputs, [{ kind: "hire", what: "company" }]);
  // A barracks first: with none standing nobody comes.
  v.plots.forEach((q) => q.kind === kind("barracks") && (q.state = 3));
  assert.equal(nextErrand("men", v)!.what, "the barracks again");
  assert.equal([0, 1, 2, 3, 4, 8].map((n) => (hiredLine("company", n) ? "x" : "-")).join(""), "x---xx");
});

test("the army's people hire giants, and companies when three of those are about", () => {
  const v = full("men", NATIONS.graniteborn) as ReturnType<typeof castle>;
  v.hire = { wait: 0, giant: true };
  assert.deepEqual(nextErrand("men", v)!.input, { kind: "hire", what: "giant" });
  v.hire = { wait: 0, giant: false };
  assert.deepEqual(nextErrand("men", v)!.input, { kind: "hire", what: "company" });
});

test("the nation of rope: no mill, no magazine and no powder, whatever it is told comes first; its iron is said without a word of guns", () => {
  const N = NATIONS.rope, guns = MATCH_EMPLACEMENTS.slice(0, 9).map((e, i) => ({ ...e, weapon: N.guns[i] ?? e.weapon, empty: !N.guns[i] }));
  for (const line of PURSE_LINES) {
    // (The store as its page has it: none. main.ts, storeOf.)
    const v = Object.assign(castle(), { nation: N, guns, powder: null });
    v.guns = guns.map((e) => ({ ...e, upgrade: undefined }));
    v.plots[5] = { kind: -1, state: 0 };
    const bought = spree(line, v);
    assert.ok(!bought.some((x) => x === "mill" || x === "magazine"), bought.join());
    for (const x of ["barracks", "foundry", "steelArms", "doubleRope", "spotter"]) assert.ok(bought.includes(x), `${line}: ${x} (${bought.join()})`);
  }
  const v = Object.assign(castle(), { nation: N, guns, powder: null, foundry: true, gold: 1000 });
  v.plots[3] = { kind: kind("foundry"), state: 2 };
  const e = nextErrand("guns", v)!;
  assert.deepEqual([e.what, e.input], ["a double rope", { kind: "upgrade", emplacement: 8, upgrade: "doubleRope" }]);
  for (const u of ["steelArms", "quickWinch", "doubleRope", "greasedDrum"] as const) {
    const said = nextErrand("guns", { ...v, nation: { ...N, purse: { ...N.purse, guns: [{ better: u }] } } })!.said;
    assert.ok(/springald|harpoon/.test(said) && !/(springald|harpoon).*for the (springald|harpoon)/.test(said), said);
  }
});
