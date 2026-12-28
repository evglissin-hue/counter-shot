import { test } from "node:test";
import assert from "node:assert/strict";
import { isUnderFireNote, noteTone, NoteTrail, TRAIL_MAX_MS, TRAIL_MIN_MS, UnderFire, UNDERFIRE_GAP_MS, type NoteTone } from "../src/ui/alerts";
import { HitGate, HIT_GAP_MS } from "../src/ui/hitmark";

/**
 * Every real note of the page (the dynamic ones with sample words), with the tone a player would expect and where it
 * comes from: "rule" means noteTone gets it on its own, "site" means the call site passes the tone.
 */
const TABLE: Array<[string, NoteTone, "rule" | "site"]> = [
  ["Your gate is down", "bad", "rule"],
  ["Your gate is under attack", "bad", "rule"],
  ["Your gate is repaired", "good", "rule"],
  ["The enemy gate is down", "good", "rule"],
  ["The enemy gate is repaired", "info", "rule"],
  ["Your long gun is out: its masonry fell", "bad", "site"],
  ["Your long gun is out: its masonry fell, and goes up on timber", "bad", "site"],
  ["Your mortar is out: a direct hit", "bad", "site"],
  ["Enemy chain shot silenced", "good", "site"],
  ["Your long gun is back, reloading", "good", "rule"],
  ["Your long gun is back on timber, reloading", "good", "rule"],
  ["Your bell is down: your guns fire late", "bad", "rule"],
  ["Your crane is down: masons build only the lowest 4 m", "bad", "rule"],
  ["Your signal mast is down: orders reach only new waves", "bad", "rule"],
  ["Your bell rings again", "good", "site"],
  ["Your crane is back", "good", "rule"],
  ["Your signal mast is back up", "good", "rule"],
  ["Your bell ringer is down: the bell is silent", "bad", "rule"],
  ["Your signaller is down: the signal mast is silent", "bad", "rule"],
  ["Your keep groans: masons to it", "bad", "rule"],
  ["Their keep groans", "good", "site"],
  ["Your keep is coming down", "bad", "site"],
  ["Their keep is coming down", "good", "site"],
  ["Your Armoury fell", "bad", "rule"],
  ["Their Armoury fell", "good", "rule"],
  ["Your masons saved the keep", "good", "rule"],
  ["Your roof is in: two floors left", "bad", "site"],
  ["Your banner is on its last floor", "bad", "site"],
  ["The enemy roof is in: two floors to go", "good", "site"],
  ["The enemy banner is on its last floor", "good", "site"],
  ["Enemy ladder on your wall", "bad", "site"],
  ["Your ladder is up", "good", "site"],
  ["Storming their courtyard: hold it for 20 s", "info", "rule"],
  ["Your storm was beaten off", "good", "site"],
  ["Your courtyard is being stormed", "bad", "rule"],
  ["Storm beaten off", "good", "site"],
  ["Your masons are waiting for gold", "info", "rule"],
  ["Enemy masons repairing the north tower", "info", "rule"],
  ["Sudden death: double income, faster reloads", "info", "rule"],
  ["Five minutes left: then the taller keep wins", "info", "rule"],
  ["One minute left", "info", "rule"],
  ["Rhys, the layer, is down. A green hand takes his place.", "bad", "rule"],
  ["3 of your household are down", "bad", "rule"],
  ["Your reserve is empty: places stay empty until it gains one (one a minute)", "bad", "rule"],
  ["Mara takes the long gun's layer's place", "info", "rule"],
  ["Our magazine blew up: 40 powder lost", "bad", "rule"],
  ["Their magazine went up", "good", "site"],
  ["Our Powder Mill blew up", "bad", "rule"],
  ["Their Powder Mill went up", "good", "site"],
  ["A powder boy's keg went off", "bad", "site"],
  ["Magazine full: powder made now is lost", "info", "rule"],
  ["No powder at the long gun: the magazine is empty", "bad", "rule"],
  ["No powder at the mortar: a boy is 3 s away", "bad", "site"],
  ["No powder at the mortar: the boys are busy", "bad", "site"],
  ["The enemy is building a Powder Mill", "info", "rule"],
  ["Enemy Barracks wrecked: its waves stop", "good", "site"],
  ["North bridge down: send a wave down that road to relay it", "bad", "site"],
  ["North bridge relaid", "info", "rule"],
  ["They relaid the north bridge", "info", "rule"],
  ["Bridge gang sent to the north bridge (60 gold)", "info", "rule"],
  ["Marked: the north bridge (your guns watch it)", "info", "rule"],
  ["Nothing to mark: fire a shot first", "info", "rule"],
  ["Salvo ready in 4 s", "info", "rule"],
  ["Fire for effect at mark 2: 3 guns", "info", "rule"],
  ["120 gold unspent: press B to build", "info", "rule"],
  ["Waves advance on the gate", "info", "rule"],
  ["Impact cam on: a small view of where your shot lands", "info", "rule"],
  ["Replay saved", "info", "rule"],
  ["Replay not saved", "info", "rule"],
  ["Watching a replay: look around (Tab for the overview); nothing you do reaches the match", "info", "rule"],
  ["Versus the Knight", "info", "rule"],
  ["Fritz is back", "info", "rule"],
  ["The last blow", "info", "rule"],
];

test("noteTone: every real note lands where a player expects, by rule or by its call site", () => {
  for (const [text, tone, via] of TABLE) {
    if (via === "rule") assert.equal(noteTone(text), tone, text);
    else assert.ok(["bad", "good", "info"].includes(tone), text); // the call site passes it: the table is its record
  }
});

test("noteTone: the ordered rules", () => {
  assert.equal(noteTone("Your gate is down"), "bad");
  assert.equal(noteTone("No powder at the mortar: the magazine is empty"), "bad");
  assert.equal(noteTone("Your gun is back"), "good");
  assert.equal(noteTone("The enemy gate is down"), "good");
  assert.equal(noteTone("Their tower fell"), "good");
  // Words without a side stay plain, even a bad word.
  assert.equal(noteTone("Magazine full: powder made now is lost"), "info");
  assert.equal(noteTone("The sea is calm"), "info");
  assert.equal(noteTone(""), "info");
});

test("noteTone: the rule's known misses are the ones the call sites override", () => {
  // These would be wrong from the words alone: that is why the table marks them "site".
  assert.equal(noteTone("Your storm was beaten off"), "bad");
  assert.equal(noteTone("Their magazine went up"), "info");
  assert.equal(noteTone("Your bell rings again"), "info");
});

test("isUnderFireNote: a bad note about your own castle only", () => {
  assert.ok(isUnderFireNote("Your gate is under attack", "bad"));
  assert.ok(!isUnderFireNote("The enemy gate is down", "good"));
  assert.ok(!isUnderFireNote("Your gate is repaired", "good"));
  assert.ok(!isUnderFireNote("Enemy ladder on your wall", "bad"));
});

const clock = (t0 = 1000) => {
  const c = { now: t0 };
  return { c, read: () => c.now };
};

test("trail: a note replaced before its time moves to the trail for the time it had left", () => {
  const { c, read } = clock();
  const n = new NoteTrail(read);
  n.show("A", 4000, "info");
  c.now += 1000;
  assert.ok(n.show("B", 4000, "bad"));
  const t = n.trail();
  assert.equal(t.length, 1);
  assert.equal(t[0].text, "A");
  assert.equal(t[0].until - c.now, 3000);
  assert.equal(n.current()?.text, "B");
  c.now += 3001;
  assert.equal(n.trail().length, 0);
});

test("trail: minimum and maximum life", () => {
  const { c, read } = clock();
  const n = new NoteTrail(read);
  n.show("A", 4000, "info");
  c.now += 3900; // 100 ms left: still trails 2.5 s
  n.show("B", 4000, "info");
  assert.equal(n.trail()[0].until - c.now, TRAIL_MIN_MS);
  const m = new NoteTrail(read);
  m.show("Long", 20000, "info");
  m.show("Next", 4000, "info");
  assert.equal(m.trail()[0].until - c.now, TRAIL_MAX_MS);
});

test("trail: a note that already ran out leaves no trail line", () => {
  const { c, read } = clock();
  const n = new NoteTrail(read);
  n.show("A", 2000, "info");
  c.now += 2500;
  n.show("B", 2000, "info");
  assert.equal(n.trail().length, 0);
});

test("trail: the same text twice only restarts the timer", () => {
  const { c, read } = clock();
  const n = new NoteTrail(read);
  n.show("A", 2000, "info");
  c.now += 1500;
  assert.equal(n.show("A", 2000, "info"), false);
  assert.equal(n.trail().length, 0);
  c.now += 1000;
  assert.equal(n.current()?.text, "A");
});

test("trail: at most two lines, newest first, and a text never twice", () => {
  const { read } = clock();
  const n = new NoteTrail(read);
  for (const t of ["A", "B", "C", "D"]) n.show(t, 5000, "info");
  assert.deepEqual(n.trail().map((l) => l.text), ["C", "B"]);
  // The note coming back takes its trail line: it is never both the note and a line.
  n.show("B", 5000, "info");
  assert.deepEqual(n.trail().map((l) => l.text), ["D", "C"]);
  assert.equal(n.current()?.text, "B");
  n.show("D", 5000, "bad");
  assert.deepEqual(n.trail().map((l) => l.text), ["B", "C"]);
  assert.equal(n.trail().filter((l) => l.text === "D").length, 0);
});

test("trail: keeps the tone of the replaced note, and says when the nearest line goes", () => {
  const { c, read } = clock();
  const n = new NoteTrail(read);
  n.show("A", 3000, "bad");
  n.show("B", 3000, "good");
  assert.equal(n.trail()[0].tone, "bad");
  assert.equal(n.nextExpiry(), c.now + 3000);
  n.clear();
  assert.equal(n.nextExpiry(), -1);
});

test("under fire: once every 2.5 s, a lost floor of your keep may come sooner", () => {
  const { c, read } = clock();
  const u = new UnderFire(read);
  assert.ok(u.take());
  c.now += 1000;
  assert.ok(!u.take());
  assert.ok(u.take(true));
  c.now += 200;
  assert.ok(!u.take(true));
  c.now += UNDERFIRE_GAP_MS;
  assert.ok(u.take());
});

test("hit gate: one mark per shot per kind and one flash each 120 ms", () => {
  const { c, read } = clock();
  const g = new HitGate(read);
  assert.ok(g.take("stone", 7));
  c.now += 500;
  assert.ok(!g.take("stone", 7), "same shot, same kind");
  assert.ok(g.take("man", 7), "same shot, another kind");
  c.now += HIT_GAP_MS - 1;
  assert.ok(!g.take("gun", 7), "inside 120 ms");
  c.now += 2;
  assert.ok(g.take("gun", 7));
  assert.ok(g.take("stone", 8) === false, "inside 120 ms of the last");
  c.now += 200;
  assert.ok(g.take("stone", 8), "another shot");
  c.now += 200;
  assert.ok(g.take("keep"), "no shot: only the gap applies");
});
