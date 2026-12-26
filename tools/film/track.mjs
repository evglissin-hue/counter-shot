// node track.mjs cues.json out.wav : renders the cue list
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "rolldown";
const require = createRequire(import.meta.url), { chromium } = require("playwright");
const spec = JSON.parse(readFileSync(process.argv[2], "utf8")), js = (await build({ input: join(dirname(fileURLToPath(import.meta.url)), "track.ts"), write: false, logLevel: "silent" })).output[0].code;
const server = createServer((q, s) => { s.writeHead(200, { "content-type": q.url.endsWith(".js") ? "text/javascript" : "text/html" }); s.end(q.url.endsWith(".js") ? js : '<script type="module" src="/track.js"></script>'); });
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const b = await chromium.launch({ args: ["--mute-audio"] }), p = await b.newPage();
p.on("pageerror", (e) => console.log("PAGE ERROR", String(e).slice(0, 400)));
await p.goto(`http://127.0.0.1:${server.address().port}/`); await p.waitForFunction(() => window.ready);
const r = await p.evaluate(([n, c, s, v]) => window.renderTrack(n, c, s, v), [spec.seconds, spec.cues, spec.states ?? [], spec.volume ?? 0.8]);
const pcm = Buffer.from(r.pcm, "base64"), h = Buffer.alloc(44);
h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(48000, 24); h.writeUInt32LE(192000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
writeFileSync(process.argv[3], Buffer.concat([h, pcm])); console.log(process.argv[3], (pcm.length / 192000).toFixed(1), "s, peak", r.peak.toFixed(2));
await b.close(); server.close();
