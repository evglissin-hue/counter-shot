// Audit A, item 4b: somebody who does nothing at all for 120 s, on the title page, in siege 1 and in a first
// skirmish (Squire and Knight). Empty store, 1280 by 800, page quiet, one page at a time. The clicks that lead to
// the field are made at once; nothing is pressed after. Every new string, sergeant's line, key hint, sound and
// change of state is listed with its time (s from arriving), and how the battle stood at 20, 40, 90 and 120 s.
//
// slot browser node tools/audit/idle.mjs label=before [cases=title,toll,squire,knight] [secs=120]
// Writes tools/audit/results/idle-<label>.json; raw samples in tools/.shots/audit/ (analyse=1 reads them again).
import * as L from "./lib.mjs";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { watch, VIEW } from "./first-ten.mjs";

const label = L.arg("label", "before"), cases = L.arg("cases", "title,toll,squire,knight").split(","), secs = Number(L.arg("secs", "120"));
const RESULTS = fileURLToPath(new URL("./results/", import.meta.url));
mkdirSync(RESULTS, { recursive: true });
const file = `${RESULTS}idle-${label}.json`;
const result = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const norm = (s) => s.replace(/\d+(?:[.:,]\d+)*/g, "#").trim();
const words = (a) => a.reduce((n, s) => n + (/\p{L}/u.test(s) ? L.words(s) : 0), 0);

function analyse(raw) {
  const S = raw.samples, seen = new Map(), lines = [], sounds = {}, changes = [];
  let voice = "", hint = "", state = "", floors = "", ctr = "";
  for (const s of S) {
    const t = +s.t.toFixed(0);
    for (const w of s.words) if (/\p{L}/u.test(w) && !seen.has(norm(w))) { seen.set(norm(w), t); lines.push([t, w]); }
    if (s.voice !== voice) { voice = s.voice; if (voice) changes.push([t, "sergeant", voice]); }
    if (s.hint !== hint) { hint = s.hint; changes.push([t, "hint", hint || "(gone)"]); }
    const st = `${s.pg || (s.battle ? "field" : s.over ? "over" : "other")} ${s.view}`;
    if (st !== state) { state = st; changes.push([t, "state", st]); }
    const f = JSON.stringify([s.floors, s.storm]);
    if (f !== floors) { floors = f; changes.push([t, "floors, storm", f]); }
    const c = s.ctr.map((x) => x.slice(0, 20)).join(" | ");
    if (c !== ctr) { ctr = c; changes.push([t, "controls", c]); }
    // (The first sample's sounds may have begun before the field: left out.)
    for (const [k, n] of Object.entries(s === S[0] ? {} : s.snd)) { const q = (sounds[k] ??= { first: t, n: 0 }); q.n += n; }
  }
  const at = (T) => {
    const q = S.filter((s) => s.t <= T), s = q.at(-1);
    const strings = lines.filter((l) => l[0] <= T);
    return { strings: strings.length, words: words(strings.map((l) => l[1])), sergeant: [...new Set(q.map((x) => x.voice).filter(Boolean))], hints: [...new Set(q.map((x) => x.hint).filter(Boolean))], controls: s.ctr.map((x) => x.slice(0, 40)), sounds: Object.entries(sounds).filter(([, v]) => v.first <= T).map(([k]) => k), floorsTheirsOurs: s.floors, storm: s.storm };
  };
  return { seconds: +S.at(-1).t.toFixed(0), fpsMedian: +[...S.map((s) => s.fps)].sort((a, b) => a - b)[S.length >> 1].toFixed(0), at20: at(20), at40: at(40), at90: at(90), at120: at(120), newStrings: lines, changes, sounds };
}

const again = L.arg("analyse", "") === "1", s = again ? null : await L.start({ port: 5410 });
for (const c of cases) {
  const rawFile = `${L.OUT}idle-${label}-${c}.json`;
  const log = [];
  let page = null;
  if (!again) try {
    page = await L.open(s, "", { viewport: VIEW });
    if (c !== "title") {
      if (c === "toll") {
        await page.click('.front [data-do="road"]');
        await page.click('.stop[data-v="toll"]');
        await page.waitForFunction(() => document.querySelector('.front [data-do="field"]')?.disabled === false, null, { timeout: 240000 });
      } else {
        await page.click('.front [data-do="skirmish"]');
        await page.click(`.front [data-do="level"][data-v="${c}"]`);
      }
      await L.sleep(500);
      await page.click(c === "toll" ? '.front [data-do="field"]' : '.front [data-do="fight"]');
      // The clock starts when the field is there (or the loading screen has gone).
      await page.waitForFunction(() => !document.body.dataset.page && window.__sandbox.match && document.getElementById("loading").hidden && window.__sandbox.mode !== "show", null, { timeout: 240000, polling: 50 });
    }
    await page.evaluate(watch);
    const kept = { samples: [] };
    for (let done = false; !done; ) {
      await L.sleep(10000);
      const more = await page.evaluate(() => window.__s.samples.splice(0));
      kept.samples.push(...more);
      writeFileSync(rawFile, JSON.stringify(kept));
      done = (kept.samples.at(-1)?.t ?? 0) >= secs;
    }
  } catch (e) {
    log.push(String(e).slice(0, 300));
    console.log(c, "stopped:", log[0]);
  }
  await page?.context().close().catch(() => {});
  if (!existsSync(rawFile)) continue;
  result[c] = { viewport: "1280x800", ...analyse(JSON.parse(readFileSync(rawFile, "utf8"))), errors: log };
  const json = JSON.stringify(result);
  writeFileSync(file, json);
  const r = result[c];
  console.log(`== ${c}: ${r.seconds} s, fps median ${r.fpsMedian}, file ${json.length} bytes`);
  for (const k of ["at20", "at40", "at90"]) console.log(k, JSON.stringify(r[k]));
}
await s?.close();
console.log("DONE");
