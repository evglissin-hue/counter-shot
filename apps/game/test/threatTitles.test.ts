import { test } from "node:test";
import assert from "node:assert/strict";
import { ROUTE_NAMES } from "@keepfall/content";
import { kitTitles, laneSummary, readLanes, roadTitle, type LaneMinion } from "../src/threat";

const R = (name: string) => ROUTE_NAMES.indexOf(name as (typeof ROUTE_NAMES)[number]);
const man = (o: Partial<LaneMinion> = {}): LaneMinion => ({ team: 1, state: 0, role: 0, unit: 0, task: 1, route: R("centre"), action: 0, x: 0, z: -60, ...o });

test("a road's cell says in plain words what is on it", () => {
  const lanes = laneSummary([man({ route: R("right"), z: -55 }), man({ route: R("right"), z: -80 }), man({ team: 0, route: R("right"), z: -60 })], []);
  const r = readLanes(lanes, 0);
  assert.equal(r[0].dist, 40);
  assert.equal(roadTitle(r[0]), "Left road: 2 of theirs, the nearest 40 m from your gate. 1 man of yours on it");
  assert.equal(roadTitle(r[1]), "Centre road: nobody of theirs");
  assert.equal(r[1].dist, -1);
  const gate = readLanes(laneSummary([man({ route: R("centre"), z: -17 })], []), 0);
  assert.equal(roadTitle(gate[1]), "Centre road: 1 of theirs, at your gate");
});

test("each kind of kit is named with its count", () => {
  assert.equal(kitTitles.ladder(2), "2 ladder crews");
  assert.equal(kitTitles.keg(1), "1 keg carrier");
  assert.equal(kitTitles.musket(7), "7 musketeers");
});
