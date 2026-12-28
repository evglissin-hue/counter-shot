import { test } from "node:test";
import assert from "node:assert/strict";
import { isEngine, WEAPONS } from "@keepfall/content";
import {
  ALONE_SCALE,
  CREW_SCALE,
  KNOCK_DEG,
  KNOCK_LEAST,
  crewScale,
  knockEase,
  knockFor,
  knockMost,
  knockScale,
  marksHold,
  parseAimHelp,
} from "../src/ui/aimKnock";

const DEG = Math.PI / 180;
const base = { weapon: "longGun", level: 0, crew: 2 as number | null, seed: 7, slot: 0, shot: 0 };

test("every weapon kind has a row, as the brief gives them", () => {
  for (const kind of Object.keys(WEAPONS)) assert.ok(KNOCK_DEG[kind as keyof typeof KNOCK_DEG], kind);
  assert.deepEqual(KNOCK_DEG.longGun, { yaw: 1.1, pitch: 0.8 });
  assert.deepEqual(KNOCK_DEG.chainShot, { yaw: 1.1, pitch: 0.8 });
  assert.deepEqual(KNOCK_DEG.swivel, { yaw: 0.4, pitch: 0.4 });
  assert.deepEqual(KNOCK_DEG.mortar, { yaw: 1, pitch: 0 });
  assert.deepEqual(knockMost("culverin"), KNOCK_DEG.longGun, "a kind not known jumps as the long gun");
});

test("the jump stays between 35% and 100% of the most, times the crew's scale, and both signs occur", () => {
  // (An engine does not jump, nor does a giant's shoulder: there is nothing in it to go off.)
  assert.deepEqual(knockMost("giant"), { yaw: 0, pitch: 0 });
  for (const weapon of Object.keys(WEAPONS).filter((w) => !isEngine(w) && w !== "giant")) {
    for (const [level, crew] of [[0, 2], [1, 2], [2, 1], [3, 2], [0, 0], [0, null]] as [number, number | null][]) {
      const most = knockMost(weapon), s = crewScale(level, crew);
      const signs = { yaw: new Set<number>(), pitch: new Set<number>() };
      for (let shot = 0; shot < 200; shot++) {
        const k = knockFor({ ...base, weapon, level, crew, shot, slot: shot % 8 });
        for (const ax of ["yaw", "pitch"] as const) {
          const top = most[ax] * DEG * s;
          const v = Math.abs(k[ax]);
          if (top === 0) {
            assert.equal(v, 0);
            continue;
          }
          assert.ok(v >= KNOCK_LEAST * top - 1e-12, `${weapon} ${ax} ${v} under ${KNOCK_LEAST * top}`);
          assert.ok(v <= top + 1e-12, `${weapon} ${ax} ${v} over ${top}`);
          signs[ax].add(Math.sign(k[ax]));
        }
      }
      assert.equal(signs.yaw.size, 2, `${weapon} both signs in bearing`);
      if (most.pitch > 0) assert.equal(signs.pitch.size, 2, `${weapon} both signs in elevation`);
    }
  }
});

test("the second of two shots nobody lays again goes by the first: even a veteran crew's gun is a metre and more off at the keep now and then", () => {
  let off = 0;
  for (let shot = 0; shot < 100; shot++) {
    const k = knockFor({ ...base, level: 3, shot });
    if (Math.hypot(k.yaw, k.pitch) * 137 > 1) off++;
  }
  assert.ok(off > 60, `${off} in 100`);
});

test("the draws spread over the range (not bunched at one end)", () => {
  let lo = 0, hi = 0;
  for (let shot = 0; shot < 400; shot++) {
    const u = (Math.abs(knockFor({ ...base, shot }).yaw) / (KNOCK_DEG.longGun.yaw * DEG) - KNOCK_LEAST) / (1 - KNOCK_LEAST);
    if (u < 0.5) lo++;
    else hi++;
  }
  assert.ok(lo > 140 && hi > 140, `${lo} ${hi}`);
});

test("the same inputs give the same jump; another shot, slot or seed another", () => {
  assert.deepEqual(knockFor(base), knockFor({ ...base }));
  assert.notDeepEqual(knockFor(base), knockFor({ ...base, shot: 1 }));
  assert.notDeepEqual(knockFor(base), knockFor({ ...base, slot: 1 }));
  assert.notDeepEqual(knockFor(base), knockFor({ ...base, seed: 8 }));
});

test("the crew's scale by level; alone is the worst", () => {
  assert.deepEqual([0, 1, 2, 3].map((l) => crewScale(l, 2)), [1, 0.85, 0.7, 0.5]);
  assert.deepEqual([...CREW_SCALE], [1, 0.85, 0.7, 0.5]);
  assert.equal(crewScale(3, 0), ALONE_SCALE);
  assert.equal(crewScale(0, null), 1, "no household (the Practice range) counts as a green crew");
  assert.equal(crewScale(9, 1), 0.5, "levels past veteran are veteran");
  // The same draw, scaled: a veteran crew's jump is half a green one's.
  const green = knockFor({ ...base, level: 0 }), vet = knockFor({ ...base, level: 3 });
  assert.ok(Math.abs(vet.yaw - green.yaw * 0.5) < 1e-12);
  const alone = knockFor({ ...base, crew: 0 });
  assert.ok(Math.abs(alone.pitch - green.pitch * 1.15) < 1e-12);
});

test("the mortar never jumps in elevation", () => {
  for (let shot = 0; shot < 200; shot++) {
    const k = knockFor({ ...base, weapon: "mortar", shot });
    assert.equal(k.pitch, 0);
    assert.notEqual(k.yaw, 0);
  }
});

test("no jump in the guided match, a replay, the title, or with the easy aim help", () => {
  for (const mode of ["versus", "online", "practice"]) {
    assert.equal(knockScale({ mode, aimHelp: "partial" }), 1, mode);
    assert.equal(knockScale({ mode, aimHelp: "eye" }), 1, mode);
    assert.equal(knockScale({ mode, aimHelp: "full" }), 0, mode);
  }
  // A siege's guns jump as a match's do, but for the first two, which teach the gun.
  assert.equal(knockScale({ mode: "siege", aimHelp: "eye" }), 1);
  assert.equal(knockScale({ mode: "siege", aimHelp: "eye", learning: true }), 0);
  for (const mode of ["guided", "watch", null]) for (const aimHelp of ["full", "partial", "eye"] as const) assert.equal(knockScale({ mode, aimHelp }), 0, `${mode} ${aimHelp}`);
});

test("the aim help read from storage or the select", () => {
  assert.equal(parseAimHelp("full"), "full");
  assert.equal(parseAimHelp("partial"), "partial");
  assert.equal(parseAimHelp("eye"), "eye");
  // By eye is the standard (phase 5), and what the old "none" comes to.
  assert.equal(parseAimHelp("none"), "eye");
  assert.equal(parseAimHelp(null), "eye");
  assert.equal(parseAimHelp("rubbish"), "eye");
});

test("the jump eases out over its time; the marks hold 6 s or the reload and 2 s", () => {
  assert.equal(knockEase(0), 0);
  assert.equal(knockEase(1), 1);
  assert.equal(knockEase(2), 1);
  assert.equal(knockEase(-1), 0);
  assert.ok(knockEase(0.5) > 0.5, "most of it early");
  assert.equal(marksHold(2), 6);
  assert.equal(marksHold(4), 6);
  assert.equal(marksHold(12), 14);
});
