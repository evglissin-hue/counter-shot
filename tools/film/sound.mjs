// node sound.mjs: the cue list (each scene's sounds at their frames), rendered by the game's own engine, then the music, the voice and the mix.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, "../.."), D = join(HERE, ".film");
mkdirSync(join(D, "snd"), { recursive: true });
const T = JSON.parse(readFileSync(`${D}/starts.json`, "utf8")), cues = [], states = [];
const fall = (t, x, y, z, size = 1, awake = 260, slow = 0.6, secs = 3) => { cues.push([t, "structureGroan", x, y + 6, z], [t + 0.25, "structureCreak", x, y + 6, z], [t + 0.9, "structureFall", x, y, z, size]); states.push([t + 0.3, { awake: awake * 0.35, rubble: [x, y + 2, z], slow }], [t + 0.9, { awake }], [t + secs * 0.7, { awake: awake * 0.45 }], [t + secs, { awake: 0 }]); };
const at = (id, f) => T[id] + f / 30;
// 1: morning.
states.push([0, { beds: [0.55, 0, 0, 0, -10], wind: 3 }]);
cues.push([0.9, "crow", -30, 14, 5], [2.6, "crow", 24, 18, 20], [4.9, "bell", 262, 0.12]);
// 2: the gun, and what it hits.
{ const g = at("2", 73); states.push([at("2", 0), { beds: [0.25, 0, 0, 0, 0] }]); cues.push([at("2", 6), "creak", 1, 9, -36, 1.4], [at("2", 50), "creak", -1, 9, -36, 0.6], [g - 0.1, "fuse", 0, 10, -37, 0.12], [g, "fire", "longGun", 0, 9.7, -37, true], [at("2", 106), "impact", 2, 3, -18, 1], [at("2", 107), "impact", -2, 4, -16, 0.9]); fall(at("2", 109), 3, 2, -14, 0.8, 240, 0.8, 2.6); }
// 3: great stones; a tower.
cues.push([at("3", 12), "swish", -2, 6, -30], [at("3", 48.5), "impact", -4, 3, -24, 1], [at("3", 49), "giantHit", -4, 3, -24, 1], [at("3", 66), "scrape", -3, 4, -24]);
cues.push([at("3", 96 + 9.5), "impact", 4, 3, -20, 1]); fall(at("3", 96 + 14), 5, 2, -12, 1, 300, 0.45, 3);
// 4: the engine.
{ const f = at("4", 92), r = at("4", 178); states.push([at("4", 0), { beds: [0.3, 0, 0, 0, 0] }]); cues.push([at("4", 12), "creak", -4, 4, -30, 1.2], [at("4", 40), "crow", -20, 14, 0], [f, "pin", "trebuchet", -3, 4, -30], [f + 0.05, "creak", -3, 7, -30, 2.4], [f + 0.9, "swish", -3, 10, -30], [f + 1.9, "swish", -2, 14, -28], [r, "slip"], [r + 0.05, "swish", 2, 16, -24], [at("4", 188 + 5), "impact", 3, 7, -14, 1], [at("4", 188 + 5.5), "giantHit", 3, 7, -14, 1]); fall(at("4", 188 + 7), 4, 3, -12, 0.8, 240, 0.7, 2.2); }
// 5: fire.
states.push([at("5", 0), { fire: [0.9, -2, 8, -22], beds: [0.1, 0, 0, 0, 0], wind: 6 }], [at("5", 154), { fire: [0, 0, 8, -20], wind: 2 }]);
cues.push([at("5", 2), "whoomp", -2, 8, -22, 1], [at("5", 48), "creak", 2, 8, -20, 1.3], [at("5", 80), "whoomp", 3, 9, -20, 0.7], [at("5", 118), "crash", 1, 4, -18]);
// 6: three roads.
{ const b = at("6", 62), c = at("6", 153); states.push([at("6", 0), { wheels: [1, -3, 1, -30] }], [b, { wheels: [0, 0, 0, 0], beds: [0.3, 0.15, 0, 0, 20] }], [c, { tramp: [1, 2, 0, -30], beds: [0.1, 0.8, 0, 2, -18] }], [at("6", 231), { tramp: [0, 0, 0, 0], beds: [0.4, 0, 0, 0, 0] }]);
  cues.push([at("6", 10), "low", -5, 2, -29], [at("6", 32), "coin", 14], [b + 54 / 30, "fire", "longGun", 2, 9, -34, true], [c + 0.1, "warCry", 3, 2, -30], [c + 0.3, "musket", 6, 9, -16], [c + 0.62, "musket", -4, 9, -15], [c + 0.88, "impact", -3, 1, -24, 0.8], [c + 0.9, "earthHit", -3, 0, -24, 1], [c + 1.15, "cry", -3, 2, -24], [c + 1.35, "musket", 2, 9, -16], [c + 1.5, "clash", 2, 1, -26], [c + 1.9, "gateBoom", 0, 3, -17]); }
// 7: he walks, he kneels, he falls.
{ const a = at("7", 0), b = at("7", 80), c = at("7", 146); states.push([a, { beds: [0.25, 0, 0, 0, 0], wind: 7 }], [b, { beds: [0.7, 0, 0, 0, -24] }]);
  for (const s of JSON.parse(readFileSync(`${D}/steps.json`, "utf8"))) cues.push([a + s, "giantStep", 0, 0, -26]);
  cues.push([a + 0.5, "giantVoice", 2, 6, -26, "wake"], [b + 7 / 30, "giantHit", 0, 2, -26, 1], [b + 9 / 30, "giantVoice", 0, 6, -26, "kneel"], [b + 0.9, "splash", 1, 0, -26, 1.4], [c + 3 / 30, "giantHit", 0, 3, -26, 1], [c + 8 / 30, "giantVoice", 0, 6, -26, "fall"], [c + 1.0, "splash", 0, 0, -26, 1.5], [c + 1.35, "giantStep", 0, 0, -26], [c + 1.4, "structureFall", 0, 1, -22, 0.5]); }
// 8: a stone from his shoulder.
{ const b = at("8", 38), c = at("8", 94); states.push([at("8", 0), { beds: [0.3, 0, 0, 0, 0], wind: 3 }]); cues.push([at("8", 4), "giantVoice", 0, 8, -36, "wake"], [b + 0.05, "scrape", 0, 1, -29], [b + 1.42, "swish", 0, 8, -29], [b + 1.53, "swish", 2, 9, -27], [c + 5 / 30, "impact", 3, 5, -16, 1], [c + 5.5 / 30, "giantHit", 3, 5, -16, 1]); fall(c + 22 / 30, 3, 2, -13, 0.9, 280, 0.8, 1.6); }
// 9: pages, snow, night, a friend's castle.
cues.push([at("9", 0), "ui", "page"], [at("9", 15), "ui", "page"], [at("9", 26), "ui", "page"], [at("9", 36), "ui", "page"], [at("9", 46 + 1), "fire", "longGun", 2, 9.7, -36, true], [at("9", 75 + 7), "fire", "longGun", -6, 8, -70, false], [at("9", 101), "ui", "page"], [at("9", 114), "ui", "stamp"]);
fall(at("9", 146), -2, 2, -18, 0.9, 260, 0.6, 2.4);
// 10: the keep.
{ const a = at("10", 0); cues.push([a, "structureGroan", -4, 9, -16], [a + 0.7, "structureCreak", 0, 9, -16], [a + 1.4, "structureGroan", 0, 9, -14], [a + 1.9, "scrape", 0, 8, -14], [a + 2.62, "structureFall", 0, 3, -12, 1], [a + 2.95, "structureFall", 1, 2, -14, 0.9], [a + 3.0, "crash", 0, 2, -18]); states.push([a, { awake: 60, rubble: [0, 6, -14], slow: 0.5 }], [a + 1.4, { awake: 160 }], [a + 2.62, { awake: 420, slow: 1 }], [a + 4.0, { awake: 200 }], [a + 5.4, { awake: 40 }], [a + 6.4, { awake: 0 }]); }
writeFileSync(`${D}/snd/cues.json`, JSON.stringify({ seconds: T.all + 1.5, cues: cues.filter((c) => c[0] < T.all), states: states.sort((p, q) => p[0] - q[0]) }));
execFileSync("node", [join(HERE, "track.mjs"), `${D}/snd/cues.json`, `${D}/snd/fx.wav`], { stdio: "inherit" });
