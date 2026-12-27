// The film's words, as pictures to lay over it: the game's own letters.
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, "../.."), D = join(HERE, ".film");
mkdirSync(join(D, "caps"), { recursive: true });
const require = createRequire(import.meta.url), { chromium } = require("playwright");
const F = `${ROOT}/node_modules/@fontsource`, font = (n, f, style = "normal") => `@font-face{font-family:"${n}";font-style:${style};src:url(data:font/woff2;base64,${readFileSync(f).toString("base64")})}`;
const CAPS = {
  "02": ["Lay the gun by eye", "The ranges are on the sight. The wind is not."],
  "03": ["Every stone is real", "Knock out the ones that carry the rest"],
  "04a": ["Press once", "The weight drops"],
  "04b": ["Press again", "The stone lets go"],
  "05": ["Fire and smoke", "Both go where the wind goes"],
  "06a": ["Left road", "Your gold, by ox cart"],
  "06b": ["Right road", "A hill, and the gun on it"],
  "06c": ["Down the middle", "His gate"],
  "07": ["Giants", "Two balls in the same leg"],
  "08": ["Or ride one", "He throws where you look"],
  "09a": ["Twenty-three sieges", ""],
  "09b": ["A new one every morning", ""],
  "09c": ["Or play a friend online", ""],
};
const css = `${font("SC", `${F}/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff2`)}${font("Fell", `${F}/im-fell-english/files/im-fell-english-latin-400-italic.woff2`, "italic")}
*{margin:0;box-sizing:border-box}html,body{width:1920px;height:1080px;background:transparent;overflow:hidden}
.c{position:absolute;left:104px;bottom:84px;color:#fff6e2;text-shadow:0 2px 3px rgba(20,10,0,.75),0 0 30px rgba(20,10,0,.6),0 0 70px rgba(20,10,0,.35)}
.c i{display:block;width:118px;height:4px;background:#ffdf96;border-radius:2px;margin-bottom:20px;box-shadow:0 1px 4px rgba(20,10,0,.7)}
.c b{display:block;font:400 104px/0.95 SC;letter-spacing:.5px}.c em{display:block;font:italic 400 54px/1.15 Fell;color:#ffeec4;margin-top:14px}
.k{position:absolute;left:96px;bottom:44px;background:#f5ecd3;border:3px solid #2b2013;outline:1.5px solid #2b2013;outline-offset:7px;padding:8px 38px 17px;color:#2b2013;box-shadow:0 0 0 11px #f5ecd3,0 8px 34px 8px rgba(60,38,8,.28)}.k b{display:block;font:400 82px/0.95 SC;letter-spacing:.5px}
.t{position:absolute;inset:0 0 270px 0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff6e2;text-shadow:0 4px 8px rgba(20,10,0,.7),0 0 60px rgba(20,10,0,.65),0 0 140px rgba(20,10,0,.5)}
.t b{font:400 270px/0.9 SC;letter-spacing:2px}.t em{font:italic 400 84px/1 Fell;color:#ffeec4;margin-top:26px}`;
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const shot = async (id, body) => { await p.setContent(`<style>${css}</style>${body}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(80); await p.screenshot({ path: `${D}/caps/${id}.png`, omitBackground: true }); };
for (const [id, [a, s]] of Object.entries(CAPS)) await shot(id, `<div class="c"><i></i><b>${a}</b>${s ? `<em>${s}</em>` : ""}</div>`);
await shot("09k", `<div class="k"><b>Twenty-three sieges</b></div>`);
await shot("10a", `<div class="t"><b>Keepfall</b><em style="opacity:0">Mind your toes.</em></div>`);
await shot("10b", `<div class="t"><b>Keepfall</b><em>Mind your toes.</em></div>`);
await b.close(); console.log("written");
