// Reasons to play tomorrow (audit item 14): what there is to see, earn or beat, counted from the content; what of it is left
// after 1, 5 and 20 battles; and what the title page says to somebody who comes back with such a store.
// The player of the model: battles alternate siege, skirmish, siege...; sieges go won, won, lost, over and over; a win takes
// the next siege with two seals; skirmishes are at the Squire, won and lost in turn.
//   node tools/audit/progress.mjs label=before      (port=5440)
import { writeFileSync, mkdirSync } from "node:fs";
import { start, open, text, controls, picture, arg, ROOT, words } from "./lib.mjs";

const label = arg("label", "before"), port = Number(arg("port", "5440"));
const s = await start({ port });
const load = (p) => s.server.ssrLoadModule(p);
const C = await load(`/@fs${ROOT}packages/content/src/index.ts`);
const { FEATS } = await load(`/@fs${ROOT}apps/game/src/feats.ts`);
const P = await load(`/@fs${ROOT}apps/game/src/march/progress.ts`);
const { emptyRecords, recordResult } = await load(`/@fs${ROOT}apps/game/src/ui/records.ts`);
const { MOOD_IDS } = await load(`/@fs${ROOT}apps/game/src/render/moods.ts`);

const sieges = C.EVERY_SIEGE.length;
const inventory = {
  roads: C.ROADS.map((r) => r.length), sieges, seals: sieges * 3, siegeBestTimes: sieges, siegeFewestShots: sieges,
  feats: FEATS.length, featsWithASize: FEATS.filter((f) => f.unit).length,
  levels: C.DIFFICULTIES.length, skirmishRecordSlots: C.DIFFICULTIES.length, duelRecordSlots: C.DIFFICULTIES.length,
  nations: Object.keys(C.NATIONS).length, lights: MOOD_IDS.length, castles: Object.keys(C.FORTS).length,
  dailyKinds: C.DAILY_KINDS.length,
};

/** The store of somebody who has done n battles by the model above. */
function after(n) {
  let march = P.loadMarch(null), records = emptyRecords(), attempts = 0, wins = 0, skirmishes = 0;
  for (let b = 1; b <= n; b++) {
    if (b % 2) {
      const id = C.EVERY_SIEGE[wins].id, won = attempts++ % 3 !== 2;
      march = P.record(march, id, { won, honours: [1, 1, 0], ticks: 60 * 180, shots: 12 }).march;
      if (won) wins++;
    } else records = recordResult(records, { mode: "versus", level: "squire", outcome: skirmishes++ % 2 ? "lost" : "won", ticks: 60 * 600 }).records;
  }
  return {
    store: { "keepfall.march": JSON.stringify(march), "keepfall.records": JSON.stringify(records) },
    left: {
      siegeAttempts: attempts, sieges: wins, skirmishes, siegesLeft: sieges - wins, sealsLeft: sieges * 3 - P.sealsWon(march),
      siegesWithAThirdSealMissing: wins, roadsWalked: C.ROADS.filter((_, k) => P.walked(march, k)).length,
      roadsOpen: C.ROADS.filter((_, k) => P.roadOpen(march, k)).length, next: P.nextSiege(march),
    },
  };
}

const page = await open(s, "", {});
const read = async () => {
  await page.waitForFunction(() => document.body.dataset.page === "title", null, { timeout: 120000 });
  await page.waitForTimeout(2500);
  const t = (await text(page)).list.map((w) => w.text);
  return { words: words(t.join(" ")), text: t.join(" | "), controls: (await controls(page)).length };
};
const results = { label, version: null, inventory, model: "odd battles are sieges (won, won, lost), even ones Squire skirmishes (won, lost)", after: {}, title: {} };
results.title[0] = await read();
for (const n of [1, 5, 20]) {
  const a = after(n);
  results.after[n] = a.left;
  await page.evaluate((st) => { for (const k in st) localStorage.setItem(k, st[k]); }, a.store);
  await page.reload({ waitUntil: "commit" });
  await page.waitForFunction(() => window.__sandbox?.frames > 2 && !document.body.classList.contains("unlit"), null, { timeout: 300000 });
  await page.evaluate(() => { window.__sandbox.renderer.post.render = () => {}; });
  results.title[n] = await read();
  if (n === 5) { await page.evaluate(() => { delete window.__draw; }); await picture(page, `D-title-after-5-${label}`); }
}
results.errors = page.errors.slice(0, 5);
mkdirSync(`${ROOT}tools/audit/results`, { recursive: true });
writeFileSync(`${ROOT}tools/audit/results/progress-${label}.json`, JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
await s.close();
