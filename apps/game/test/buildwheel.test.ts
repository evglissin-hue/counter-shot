import { test } from "node:test";
import assert from "node:assert/strict";
import { ASHWRIGHT_SLOTS, BUILDINGS, BUILDING_KINDS, NATIONS, PLOTS, allowedOn } from "@keepfall/content";
import { PLOT_STRIDE } from "@keepfall/sim";
import { BuildWheel, plotsText, type WheelState } from "../src/buildwheel";

test("plots are said as a player counts them, from 1", () => {
  assert.equal(plotsText([4, 5, 6, 7]), "Plots 5 to 8");
  assert.equal(plotsText([0, 1, 2, 3, 4, 5]), "Plots 1 to 6");
  assert.equal(plotsText([2, 3, 4, 5, 6, 7]), "Plots 3 to 8");
  assert.equal(plotsText([7]), "Plot 8");
  assert.equal(plotsText([0, 2, 5]), "Plots 1, 3 and 6");
});

test("every kind has a plot to stand on, and no plot is past the eighth", () => {
  assert.equal(PLOTS.length, 8);
  for (const k of BUILDING_KINDS) {
    assert.ok(BUILDINGS[k].plots.length > 0, k);
    for (const p of BUILDINGS[k].plots) assert.ok(allowedOn(k, p) && p < PLOTS.length, `${k} ${p}`);
  }
  assert.ok(allowedOn("spotter", 7) && !allowedOn("spotter", 0));
});

// ---- the menu itself, drawn into a stand-in element ---------------------------------------------

/** plot -> [kind index (BUILDING_KINDS order), state (0 empty, 1 rising, 2 standing, 3 ruined), share, health]. */
type Plots = Record<number, [number, number, number, number]>;
const K = Object.fromEntries(BUILDING_KINDS.map((k, i) => [k, i])) as Record<string, number>;
/** A match's start: the barracks on plot 1 and the magazine on plot 6. */
const START: Plots = { 0: [K.barracks, 2, 1, 1], 5: [K.magazine, 2, 1, 1] };

function make(gold: number, plots: Plots, extra: Partial<WheelState> = {}) {
  const el = { innerHTML: "", hidden: true, addEventListener() {} } as unknown as HTMLElement;
  const w = new BuildWheel(el, () => {}, () => {});
  const f = new Float32Array(8 * PLOT_STRIDE);
  const n = Object.keys(plots).length;
  Object.entries(plots).forEach(([p, [kind, state, share, health]], i) => f.set([1, Number(p), kind, state, share, health], i * PLOT_STRIDE));
  const state: WheelState = { gold, team: 1, barracks: null, foundry: false, gun: null, gunSlot: 0, guns: ASHWRIGHT_SLOTS, powder: { stock: 10, cap: 60, magazine: 5 }, buttresses: [0, 0, 0, 0], ...extra };
  w.update(f, n, state);
  w.open();
  return { w, el };
}

const plain = (h: string) => h.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").trim();

/** Each choice button of a drawing: key, label, classes, price, need line, detail, tooltip, chips, and the header above it. */
function rows(html: string) {
  const out: { i: number; key: string; label: string; cls: string[]; c: string; need: string; d: string; title: string; chips: string[]; section: string }[] = [];
  let section = "";
  const re = /<div class="cap-label sec">(.*?)<\/div>|<button class="choice2([^"]*)" data-choice="(\d+)" title="([^"]*)">([\s\S]*?)<\/button>/g;
  for (let m; (m = re.exec(html)); ) {
    if (m[1] !== undefined) {
      section = m[1];
      continue;
    }
    const b = m[5];
    const part = (cls: string) => plain((b.match(new RegExp(`<span class="${cls}">([\\s\\S]*?)</span>(?=<span class="|$)`)) ?? [, ""])[1]);
    out.push({
      i: Number(m[3]),
      key: plain((b.match(/<span class="k">(.*?)<\/span>/) ?? [, ""])[1]),
      label: (b.match(/<b>(.*?)<\/b>/) ?? [, ""])[1],
      cls: m[2].trim().split(/\s+/).filter(Boolean),
      c: part("c"),
      need: part("need"),
      d: plain((b.match(/<span class="d">([\s\S]*?)<\/span>/) ?? [, ""])[1]),
      title: m[4],
      chips: [...b.matchAll(/<span class="bchip">([\s\S]*?)<\/span>/g)].map((x) => plain(x[1])),
      section,
    });
  }
  return out;
}
const row = (html: string, label: string) => {
  const r = rows(html).find((x) => x.label === label);
  assert.ok(r, `row ${label}`);
  return r;
};
const plotsWith = (html: string, cls: string) => [...html.matchAll(/class="plot ([^"]*)" data-pick="(\d)"/g)].filter((m) => m[1].split(" ").includes(cls)).map((m) => Number(m[2]));

test("the list keeps its order and its keys, under four headers", () => {
  const { el } = make(230, START);
  const r = rows(el.innerHTML);
  // The labels and keys as they were before the headers (the same state); a header is only a label between rows.
  assert.deepEqual(r.map((x) => `${x.key}|${x.label}`), [
    "1|Powder Mill", "2|Barracks", "3|Foundry", "4|Magazine", "5|Spotter's Tower", "6|Powder, 20 for 60 gold",
    "7|A gun for the wall", "8|A second mortar", "|Buttress the keep",
  ]);
  assert.deepEqual(r.map((x) => x.section), ["Buildings", "Buildings", "Buildings", "Buildings", "Buildings", "Supplies", "Guns", "Guns", "Works"]);
  // Upgrades are offered once there is a foundry to make them.
  assert.ok(rows(make(230, START, { foundry: true }).el.innerHTML).some((x) => x.label === "Better a gun"));
  assert.deepEqual(r.map((x) => x.i), r.map((_, i) => i));
});

test("a ruin to rebuild leads the Buildings, and a section with no row is not shown", () => {
  const { el } = make(500, { ...START, 2: [K.mill, 3, 1, 0.4] }, { guns: ASHWRIGHT_SLOTS.map((g) => ({ ...g, empty: false })), powder: null, buttresses: undefined });
  const r = rows(el.innerHTML);
  assert.equal(r[0].label, "Rebuild the Powder Mill");
  assert.equal(r[0].section, "Buildings");
  assert.ok(!el.innerHTML.includes(">Supplies<") && !el.innerHTML.includes(">Guns<"));
});

test("a row short of gold says how much; it is not drawn like a row that is not allowed", () => {
  const { el } = make(230, START);
  const html = el.innerHTML;
  const barracks = row(html, "Barracks"); // 220: can buy
  assert.ok(!barracks.cls.includes("no") && !barracks.cls.includes("short"));
  assert.equal(barracks.need, "");
  const foundry = row(html, "Foundry");
  assert.ok(foundry.cls.includes("short") && foundry.cls.includes("no"), foundry.cls.join(" "));
  assert.equal(foundry.need, `need ${BUILDINGS.foundry.cost - 230} more`);
  // The magazine: we have one, so it is not allowed whatever the gold.
  const mag = row(html, "Magazine");
  assert.ok(mag.cls.includes("no") && !mag.cls.includes("short"));
  assert.equal(mag.need, "");
  assert.match(mag.d, /You have one/);
  // A place whose masonry is down is passed over for the next one; with every place down the row is not allowed.
  const down = make(10, START, { mountDown: ASHWRIGHT_SLOTS.map((_, i) => i === 4) });
  const g6 = row(down.el.innerHTML, "A gun for the wall");
  assert.ok(g6.cls.includes("short"));
  assert.match(g6.need, /^need \d+ more$/);
  down.w.digit(7);
  assert.ok(down.el.innerHTML.includes("<b>The front wall, right of the gate</b>: empty"));
  const all = row(make(10, START, { mountDown: ASHWRIGHT_SLOTS.map(() => true) }).el.innerHTML, "A gun for the wall");
  assert.ok(all.cls.includes("no") && !all.cls.includes("short") && all.need === "");
});

test("whoever has five guns, or a castle no gun is for sale in, is offered none", () => {
  const five = ASHWRIGHT_SLOTS.map((e, i) => (i === 4 ? { ...e, empty: false } : e)), none = ASHWRIGHT_SLOTS.map((e) => ({ ...e, allowed: [] }));
  for (const guns of [five, none]) for (const label of ["A gun for the wall", "A second mortar"]) assert.ok(!make(900, START, { guns }).el.innerHTML.includes(label), label);
  assert.ok(make(900, START).el.innerHTML.includes("A second mortar"));
});

test("the shortfall is whole gold, rounded up", () => {
  const { el } = make(99.4, START);
  assert.equal(row(el.innerHTML, "Powder Mill").need, `need ${Math.ceil(BUILDINGS.mill.cost - 99.4)} more`);
});

test("the chips carry the build time and the plot range from the content data", () => {
  const { el } = make(1000, START);
  const html = el.innerHTML;
  const secs = (k: "mill" | "barracks" | "spotter") => `${Math.round(BUILDINGS[k].buildTicks / 60)} s`;
  assert.deepEqual(row(html, "Powder Mill").chips, [secs("mill"), "Plots 1 to 6"]);
  assert.deepEqual(row(html, "Barracks").chips, [secs("barracks"), "Plots 1 to 6"]);
  assert.deepEqual(row(html, "Spotter's Tower").chips, [secs("spotter"), "Plots 5 to 8"]);
  // The sentence lost its build time and its plots; the tooltip keeps the whole of it.
  const mill = row(html, "Powder Mill");
  assert.equal(mill.d, BUILDINGS.mill.blurb);
  assert.ok(mill.title.includes(BUILDINGS.mill.blurb) && mill.title.includes("12 s to build") && mill.title.includes("Plots 1 to 6"), mill.title);
});

test("pointing at a building row marks where it can go, and leaving clears it", () => {
  const { w, el } = make(1000, START);
  w.hoverRow(row(el.innerHTML, "Spotter's Tower").i);
  // The spotter takes plots 5 to 8; plot 6 holds the magazine, so 5, 7 and 8 (indexes 4, 6, 7).
  assert.deepEqual(plotsWith(el.innerHTML, "can"), [4, 6, 7]);
  assert.deepEqual(plotsWith(el.innerHTML, "cannot"), [0, 1, 2, 3, 5]);
  w.hoverRow(-1);
  assert.deepEqual(plotsWith(el.innerHTML, "can"), []);
  assert.deepEqual(plotsWith(el.innerHTML, "cannot"), []);
  // The powder row is not a building: nothing is marked.
  w.hoverRow(row(el.innerHTML, "Powder, 20 for 60 gold").i);
  assert.deepEqual(plotsWith(el.innerHTML, "can"), []);
});

test("a ruin's row marks its own plot", () => {
  const { w, el } = make(500, { ...START, 2: [K.mill, 3, 1, 0.4] });
  w.hoverRow(0);
  assert.deepEqual(plotsWith(el.innerHTML, "can"), [2]);
  assert.equal(plotsWith(el.innerHTML, "cannot").length, 7);
});

test("a built plot shows its sign and short name, a rising one a bar, a ruin its dashed edge, an empty one Empty", () => {
  const { el } = make(500, { ...START, 1: [K.foundry, 1, 0.5, 1], 2: [K.mill, 3, 1, 0.3] });
  const html = el.innerHTML;
  const plot = (i: number) => (html.match(new RegExp(`<button class="plot[^"]*" data-pick="${i}"[\\s\\S]*?</button>`)) ?? [""])[0];
  assert.match(plot(0), /Barracks/);
  assert.match(plot(0), /<svg/);
  assert.match(plot(1), /class="bar" style="width:50%"/);
  assert.match(plot(2), /class="plot[^"]* ruin/);
  assert.match(plot(3), /Empty/);
  assert.ok(!html.includes("­"), "no soft hyphens");
});

test("a gun slot's page has signs, no headers, and a way back that Esc takes", () => {
  const { w, el } = make(500, START);
  w.digit(7); // the first empty place, slot 5
  assert.ok(el.innerHTML.includes('data-act="back"') && el.innerHTML.includes("A gun for this place"));
  assert.ok(el.innerHTML.includes("<b>The front wall, left of the gate</b>: empty"));
  assert.ok(!el.innerHTML.includes("cap-label sec"));
  assert.deepEqual(rows(el.innerHTML).map((r) => r.label), ["Long gun", "Chain shot", "Swivel gun"]);
  w.escape();
  assert.ok(w.isOpen && el.innerHTML.includes("A gun for the wall"));
  w.escape();
  assert.ok(!w.isOpen);
});

test("a nation without powder is offered nothing to do with it, neither in the list nor on a plot of its own", () => {
  const rope = { nation: NATIONS.rope, powder: null, guns: ASHWRIGHT_SLOTS.map((e, i) => ({ ...e, weapon: NATIONS.rope.guns[i] ?? e.weapon, empty: !NATIONS.rope.guns[i], allowed: [] })) };
  const { w, el } = make(900, { 0: [K.barracks, 2, 1, 1] }, { ...rope, foundry: true });
  const labels = rows(el.innerHTML).map((r) => r.label);
  assert.ok(!labels.some((l) => /powder|magazine|mill/i.test(l)), labels.join());
  assert.match(row(el.innerHTML, "Barracks").d, /^Six men every 18 seconds/);
  assert.ok(!/\bgun/i.test(row(el.innerHTML, "Foundry").d), row(el.innerHTML, "Foundry").d);
  w.open(3);
  const plot = rows(el.innerHTML).map((r) => r.label);
  assert.ok(plot.includes("Foundry") && !plot.some((l) => /magazine|mill/i.test(l)), plot.join());
  // What its two machines can be given, each in a line: the page behind "Better a gun".
  w.open();
  (w as unknown as { choose(i: number): void }).choose(rows(el.innerHTML).findIndex((r) => r.label === "Better an engine"));
  assert.deepEqual(rows(el.innerHTML).map((r) => r.label.split(",")[0]), ["Springald", "Springald", "Harpoon"]);
  w.open(18);
  assert.deepEqual(rows(el.innerHTML).map((r) => r.label), ["Double rope", "Greased drum"]);
});
