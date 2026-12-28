// Where the companies go until the captain says so (march/lead.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { HILL_ROAD } from "@keepfall/content";
import { Lead, type LeadView } from "../src/march/lead";

const view = (o: Partial<LeadView> & { holder?: number; men?: [number, number] }): LeadView => ({ hill: { holder: o.holder ?? -1, men: o.men ?? [0, 0] }, me: 1, route: "centre", tick: 1000, ...o });

test("up the hill while it is not ours, at their gate once enough of ours are on it, up again when few are left", () => {
  const l = new Lead();
  assert.equal(l.road(view({})), HILL_ROAD);
  assert.equal(l.road(view({ tick: 1010 })), null, "the word is on its way");
  assert.equal(l.road(view({ tick: 1100, route: HILL_ROAD })), null, "they are going");
  // Taken, with four left of those who took it: the next company fills it up first.
  assert.equal(l.road(view({ tick: 2000, route: HILL_ROAD, holder: 1, men: [0, 4] })), null);
  assert.equal(l.road(view({ tick: 2200, route: HILL_ROAD, holder: 1, men: [0, 8] })), "centre");
  // One or two fall: no reason to turn everybody round.
  assert.equal(l.road(view({ tick: 3000, holder: 1, men: [0, 5] })), null);
  assert.equal(l.road(view({ tick: 3100, holder: 1, men: [0, 3] })), HILL_ROAD);
  assert.equal(l.road(view({ tick: 3300, holder: 1, men: [0, 6], route: HILL_ROAD })), "centre");
  assert.equal(l.road(view({ tick: 4000, holder: 0, men: [8, 0] })), HILL_ROAD, "lost");
});

test("the far side counts its own men", () => {
  const l = new Lead();
  assert.equal(l.road({ hill: { holder: 0, men: [8, 0] }, me: 0, route: HILL_ROAD, tick: 500 }), "centre");
  assert.equal(l.road({ hill: { holder: 1, men: [0, 8] }, me: 0, route: "centre", tick: 900 }), HILL_ROAD);
});

test("the first road the captain gives is the last word, for that battle; and with no hill there is nothing to lead them to", () => {
  const l = new Lead();
  l.taken();
  assert.equal(l.on, false);
  assert.equal(l.road(view({})), null);
  l.reset();
  assert.equal(l.on, true);
  assert.equal(l.road({ hill: null, me: 1, route: "centre", tick: 5 }), null);
  assert.equal(l.road(view({})), HILL_ROAD);
});
