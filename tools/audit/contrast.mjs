// Audit C, item 10: how well things stand out from what is behind them, in each of the game's eight lights.
//
//   node tools/audit/contrast.mjs label=before              the eight lights (a browser, world drawn)
//   node tools/audit/contrast.mjs label=x lights=gold,night  some of them;  tier=medium  another quality than Low
//   node tools/audit/contrast.mjs label=before part=cloth   only the cloths of the lords against ours (no browser)
//
// One frozen world, a skirmish of the Ashwright (yours) against the Graniteborn, with the same things standing in the same
// places in every light, seen from the long gun's sight: at the field of view it opens with, and zoomed in all the way. Each
// view is drawn with the things and without them (their shadows stay), and what differs is the things' own pixels. Written
// down for each: the contrast ratio (WCAG, on mean relative luminance) and the colour distance (CIEDE2000, on mean colour)
// between its own pixels and a ring of what is behind it, as seen, and as seen with deuteranopia and protanopia (Machado
// and others 2009, severity 1); and how far your men's colours are from theirs.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { rolldown } from "rolldown";

process.env.CHROMIUM_LAVAPIPE_THREADS ??= "2";
const { OUT, ROOT, arg, open, sleep, start } = await import("./lib.mjs");
const label = arg("label", "before"), tier = arg("tier", "low"), port = Number(arg("port", "5430"));
const LIGHTS = arg("lights", "gold,dawn,noon,harvest,rain,dusk,night,winter").split(",");
const file = `${ROOT}tools/audit/results/contrast-${label}.json`;
mkdirSync(`${ROOT}tools/audit/results`, { recursive: true });
const out = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
Object.assign(out, { label });
const save = () => writeFileSync(file, JSON.stringify(out));

// ---- colours ------------------------------------------------------------------------------------
/** Everything about colour, as one function, so that the page can have it too. */
function colours() {
  const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const lab = (c) => {
    const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
    const x = f((0.4124564 * c[0] + 0.3575761 * c[1] + 0.1804375 * c[2]) / 0.95047), y = f(0.2126729 * c[0] + 0.7151522 * c[1] + 0.072175 * c[2]), z = f((0.0193339 * c[0] + 0.119192 * c[1] + 0.9503041 * c[2]) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  /** CIEDE2000 (Sharma, Wu and Dalal 2005). */
  const de = ([L1, a1, b1], [L2, a2, b2]) => {
    const R = Math.PI / 180, C = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 0.5 * (1 - Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)));
    const p1 = (1 + G) * a1, p2 = (1 + G) * a2, C1 = Math.hypot(p1, b1), C2 = Math.hypot(p2, b2);
    const hue = (b, a) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / R + 360) % 360), h1 = hue(b1, p1), h2 = hue(b2, p2);
    let dh = C1 * C2 === 0 ? 0 : h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
    const dL = L2 - L1, dC = C2 - C1, dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * R), L = (L1 + L2) / 2, Cm = (C1 + C2) / 2;
    const h = C1 * C2 === 0 ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
    const T = 1 - 0.17 * Math.cos((h - 30) * R) + 0.24 * Math.cos(2 * h * R) + 0.32 * Math.cos((3 * h + 6) * R) - 0.2 * Math.cos((4 * h - 63) * R);
    const SL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2), SC = 1 + 0.045 * Cm, SH = 1 + 0.015 * Cm * T;
    const RT = -Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * R) * 2 * Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7));
    return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
  };
  const SEEN = {
    all: null,
    deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
    protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  };
  const as = (c, k) => { const m = SEEN[k]; return m ? [0, 3, 6].map((r) => Math.min(1, Math.max(0, m[r] * c[0] + m[r + 1] * c[1] + m[r + 2] * c[2]))) : c; };
  /** Two colours (linear): contrast ratio, and the distance for each pair of eyes. */
  const between = (a, b) => ({ cr: Math.round(ratio(a, b) * 100) / 100, de: ["all", "deutan", "protan"].map((k) => Math.round(de(lab(as(a, k)), lab(as(b, k))) * 10) / 10) });
  return { lin, lum, ratio, lab, de, as, between };
}
const K = colours();
// The distance, against Sharma's own test data.
for (const [a, b, want] of [[[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425], [[50, 2.5, 0], [73, 25, -18], 27.1492], [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644], [[22.7233, 20.0904, -46.694], [23.0331, 14.973, -42.5619], 2.0373]])
  if (Math.abs(K.de(a, b) - want) > 0.0002) throw new Error(`CIEDE2000 is wrong: ${K.de(a, b)} for ${want}`);

// ---- the cloths by themselves ----------------------------------------------------------------------
const dir = `${ROOT}node_modules/.scratch/`;
mkdirSync(dir, { recursive: true });
const b = await rolldown({ input: `${ROOT}packages/content/src/index.ts`, platform: "node", logLevel: "silent" });
await b.write({ file: `${dir}audit-content.mjs`, format: "esm" });
await b.close();
const { EVERY_SIEGE, GIANT_PARTS, OUR_CLOTH, WEAPONS, WAGON } = await import(`${dir}audit-content.mjs`);
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255].map(K.lin);
const THEIRS = 0xc0c43a; // render/teams.ts, TEAM_DEFAULTS
out.cloth = [["a skirmish (the painted yellow)", THEIRS], ...EVERY_SIEGE.map((s) => [`${s.id}: ${s.lord.name}`, s.lord.cloth])].map(([who, c]) => { const k = K.between(hex(OUR_CLOTH), hex(c)); return { who, cloth: `#${c.toString(16).padStart(6, "0")}`, cr: k.cr, de: k.de }; });
{
  const worst = [...out.cloth].sort((x, y) => Math.min(...x.de) - Math.min(...y.de));
  console.log("their cloth against ours (as painted, no light): colour distance as seen, deuteranopia, protanopia; contrast");
  for (const c of worst.slice(0, 8)) console.log("  ", c.who.padEnd(40), c.cloth, c.de.join(" / "), " contrast", c.cr);
}
save();
if (arg("part", "") === "cloth") process.exit(0);

// ---- what stands where -------------------------------------------------------------------------------
// The gun is at (0, 10, -136); +x is the player's left; his wall is at z = -15. Metres from the gun are in the name.
const MEN = [["ours 40", 1, 7, -96], ["theirs 40", 0, -7, -96], ["ours 80", 1, 7, -56], ["theirs 80", 0, -7, -56], ["ours 130", 1, 46, -14], ["theirs 130", 0, -46, -14]];
const GIANTS = [["giant 40", -19, -100.8], ["giant 80", -22, -59], ["giant 130", -27, -9]];
const WAGONS = [["wagon 40", 19, -100.8], ["wagon 80", 21, -59], ["wagon 130", 62, -22]];
const BALLS = [["ball 40", 0, 1.5, 7.5, -96], ["ball 80", 0, 1.5, 9, -56], ["ball 115", 0, 4, 8, -21], ["shell 40", 1, -4, 21, -96], ["shell 80", 1, -6, 29, -56], ["shell 130", 1, -6, 33, -6]];
const RUBBLE = [["rubble 40", 13.5, -98], ["rubble 80", 13.5, -57], ["rubble 115", 9, -21]];
const LADDERS = [["ladder 40, carried", 0, [-2.5, 1.5, -94], [3, 1.5, -101]], ["ladder 80, carried", 0, [-2.5, 1.5, -54], [3, 1.5, -61]], ["ladder 118, on his wall", 2, [-9.5, 0, -20.5], [-9.5, 8.6, -17.2]]];
/** The views: where the sight looks (degrees left and up of straight ahead and level), how wide (degrees), and what is looked for in it. */
const WIDE = WEAPONS.longGun.fov[1] * 0.8, CLOSE = WEAPONS.longGun.fov[0];
const VIEWS = [
  { name: "open", yaw: 0, pitch: -1.5, fov: WIDE, of: /./ },
  { name: "close, 80 m", yaw: 0, pitch: -6.5, fov: CLOSE, of: /^(ours|theirs|ladder|rubble|ball) 80/ },
  { name: "close, left", yaw: 21.5, pitch: -5, fov: CLOSE, of: /^(ours 130|wagon 80|wagon 130)/ },
  { name: "close, right", yaw: -17, pitch: -4.5, fov: CLOSE, of: /^(theirs 130|giant 80|giant 130)/ },
  { name: "close, his wall", yaw: 0, pitch: -2.5, fov: CLOSE, of: /115|118|his gun/ },
];

// ---- in the page ----------------------------------------------------------------------------------------
async function setUp({ MEN, GIANTS, WAGONS, BALLS, RUBBLE, LADDERS, parts, radii, oxen, coloursSrc }) {
  const S = window.__sandbox, R = S.renderer, P = R.post, K = new Function(`return (${coloursSrc})()`)();
  // (A nation's men bear the arms on its shield, as main.ts has it.)
  const { armsOf } = await import("/src/render/armsSheet.ts"), TITLE = { ashwright: "The Ashwright", graniteborn: "The Graniteborn" };
  const keep = {};
  for (const k of ["setProjectiles", "setWagons", "setGiants", "setStones", "applyFrame", "setCamera", "setGlass", "render", "setDay", "setMood", "setColours"]) keep[k] = R[k].bind(R);
  // From here on the page moves nothing and draws nothing by itself.
  let pose = null;
  for (const k of ["setProjectiles", "setWagons", "setGiants", "setStones", "applyFrame", "setGlass", "setDay", "render"]) R[k] = () => {};
  R.setCamera = (p) => void (pose = p);
  const real = window.__draw, G = (x, z) => R.groundHeight(x, z);
  const things = [];
  const add = (name, x, y0, y1, z, half) => things.push({ name, x, y0, y1, z, half });
  // Men, five to a group, walking the way they would: ours from us, theirs towards us; one of each five has the colours.
  const M = [];
  MEN.forEach(([name, team, x, z], g) => {
    for (let k = 0; k < 5; k++) {
      const mx = x + (k - 2) * 1.6, mz = z + (k % 2) * 0.9;
      M.push(90000 + g * 9 + k + 2, mx, G(mx, mz), mz, team ? 0 : Math.PI, 0.15 + k * 0.17, team, 0, 0, 0);
    }
    add(name, x, G(x, z) + 0.05, G(x, z) + 2.05, z, 4.1);
  });
  const frame = { ...R.lastFrame, minions: new Float32Array(M), minionCount: M.length / 10, parts: new Float32Array(0), partCount: 0, settled: new Float32Array(0), settledCount: 0, gone: new Int32Array(0), events: new Float32Array(0), eventCount: 0 };
  const men = () => { frame.tick++; R.minions.update(frame); };
  // Giants, upright, facing us.
  const stride = 8 + parts.length * 8 + 4, T = new Float32Array(GIANTS.length * stride);
  GIANTS.forEach(([name, x, z], g) => {
    const o = g * stride, y = G(x, z), c = Math.cos(Math.PI - 0.25), s = Math.sin(Math.PI - 0.25);
    T.set([800 + g, 0, 0, 0, 0.2, 0, 0, 1], o);
    parts.forEach((p, i) => T.set([x + p[0] * c + p[2] * s, y + p[1], z - p[0] * s + p[2] * c, 0, Math.sin((Math.PI - 0.25) / 2), 0, Math.cos((Math.PI - 0.25) / 2)], o + 8 + i * 7));
    add(name, x, y + 0.1, y + 8, z, 2.9);
  });
  const W = [];
  WAGONS.forEach(([name, x, z], g) => {
    const yaw = 0.9, y = G(x, z), ox = x + Math.sin(yaw) * oxen, oz = z + Math.cos(yaw) * oxen;
    W.push(700 + g, 1, 1, 0, 0, x, y, z, 0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2), 3 + g, 1, 0, 1, ox, G(ox, oz), oz, yaw);
    add(name, x + Math.sin(yaw) * oxen * 0.5, y + 0.1, y + 2.3, z + Math.cos(yaw) * oxen * 0.5, 3.6);
  });
  const B = [];
  BALLS.forEach(([name, kind, x, y, z], k) => {
    B.push(kind, 600 + k, x, y, z, radii[kind], 0, kind ? -14 : -3, kind ? 24 : 70);
    add(name, x, y - 0.9, y + 0.9, z, 0.9);
  });
  const L = [];
  LADDERS.forEach(([name, state, f, t], k) => {
    L.push(500 + k, state ? 1 : 0, state, f[0], G(f[0], f[2]) + f[1], f[2], t[0], (state ? 0 : G(t[0], t[2])) + t[1], t[2], state ? 0.5 : 0);
    const y0 = Math.min(G(f[0], f[2]) + f[1], G(t[0], t[2]) + t[1]);
    add(name, (f[0] + t[0]) / 2, state ? G(f[0], f[2]) + 0.1 : y0 - 0.2, state ? t[1] : y0 + 0.9, (f[2] + t[2]) / 2, state ? 1 : 3.2);
  });
  // Loose stones: out of the back of his own castle, where nobody looks, lying in heaps of fourteen.
  const own = R.layout.stones.filter((s) => s.castle === 0 && s.part === "wall" && s.z > 12 && s.course > 1).sort((a, b) => a.hx * a.hy * a.hz - b.hx * b.hy * b.hz || a.id - b.id).slice(0, RUBBLE.length * 14), heaps = [], gone = [];
  RUBBLE.forEach(([name, x, z], g) => {
    own.slice(g * 14, g * 14 + 14).forEach((s, k) => {
      const a = k * 2.4, r = 0.42 * Math.sqrt(k) * 1.15, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, y = G(px, pz) + s.hy * 0.9 + (k < 4 ? 0.5 : 0), h = k * 0.7, t = 0.12 * ((k % 3) - 1), n = Math.hypot(Math.sin(h), Math.cos(h), t, t);
      heaps.push(s.id, px, y, pz, t / n, Math.sin(h) / n, t / n, Math.cos(h) / n);
      gone.push(s.id, px, -1000, pz, 0, 0, 0, 1);
    });
    add(name, x, G(x, z) + 0.02, G(x, z) + 1.5, z, 2.3);
  });
  const far = R.emplacementList.filter((e) => e.z > -40 && e.y > 5 && !e.empty && /longGun|swivel/.test(e.weapon)).sort((a, b) => (a.weapon === "longGun" ? 0 : 1) - (b.weapon === "longGun" ? 0 : 1))[0];
  if (far) add(`his gun ${Math.round(Math.hypot(far.x, far.z + 136))} (${far.weapon})`, far.x, far.y - 0.7, far.y + 0.9, far.z - 0.6, 1.7);
  const hide = ["minions", "giants", "wagons", "ladders", "projectiles", "guns", "gun-frames"].map((n) => R.scene.getObjectByName(n)).filter(Boolean);
  const place = () => {
    men();
    keep.setGiants(T, GIANTS.length);
    keep.setWagons(new Float32Array(W), WAGONS.length, new Float32Array(0), 0, new Float32Array(0), 0);
    keep.setProjectiles(new Float32Array(B), BALLS.length, new Float32Array(0), 0);
    R.ladders.update(new Float32Array(L), LADDERS.length);
    R.stones.updateBodies(new Float32Array(heaps), heaps.length / 8);
  };
  place();
  P.render = () => {};
  for (let k = 0; k < 14; k++) { men(); keep.render(1 / 30); }
  P.render = real;
  const cv = document.getElementById("scene"), two = document.createElement("canvas"), g2 = two.getContext("2d", { willReadFrequently: true });
  const ms = [];
  const shoot = () => {
    const t = performance.now();
    place();
    keep.render(0);
    two.width = cv.width;
    two.height = cv.height;
    g2.drawImage(cv, 0, 0);
    const d = g2.getImageData(0, 0, two.width, two.height);
    ms.push(Math.round(performance.now() - t));
    return d;
  };
  /** The same again without the things, their shadows left where they fell. */
  const bare = () => {
    const sh = R.sun.shadow, was = sh.autoUpdate;
    sh.autoUpdate = false;
    sh.needsUpdate = false;
    for (const o of hide) o.visible = false;
    R.stones.updateBodies(new Float32Array(gone), gone.length / 8);
    const p2 = place;
    void p2;
    const t = performance.now();
    keep.render(0);
    g2.drawImage(cv, 0, 0);
    const d = g2.getImageData(0, 0, two.width, two.height);
    for (const o of hide) o.visible = true;
    sh.autoUpdate = was;
    ms.push(Math.round(performance.now() - t));
    return d;
  };
  const look = async (v) => {
    const r = Math.PI / 180, yaw = v.yaw * r, pitch = v.pitch * r;
    S.select(0);
    S.aimAt(0, yaw, 0);
    await new Promise((d) => requestAnimationFrame(() => requestAnimationFrame(d)));
    keep.setCamera({ ...pose, mode: "sight", yaw, pitch, fov: v.fov });
    R.views.setFov(v.fov);
    R.glass = R.glassTarget = 0;
  };
  /** The box of a thing on the picture (pixels), or null. */
  const box = (t) => {
    const cam = R.views.camera, w = two.width, h = two.height, V = cam.position.clone();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const sx of [-1, 1]) for (const y of [t.y0, t.y1]) {
      // (Across the line of sight, whatever way that is.)
      const dx = t.x - cam.position.x, dz = t.z - cam.position.z, d = Math.hypot(dx, dz);
      V.set(t.x + (sx * t.half * dz) / d, y, t.z - (sx * t.half * dx) / d).project(cam);
      if (V.z > 1) return null;
      const px = ((V.x + 1) / 2) * w, py = ((1 - V.y) / 2) * h;
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    const q = [Math.floor(x0), Math.floor(y0), Math.ceil(x1), Math.ceil(y1)];
    return q[2] < 4 || q[3] < 4 || q[0] > w - 4 || q[1] > h - 4 ? null : [Math.max(0, q[0]), Math.max(0, q[1]), Math.min(w, q[2]), Math.min(h, q[3])];
  };
  const cut = (d, [x0, y0, x1, y1]) => {
    const w = x1 - x0, h = y1 - y0, o = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) o.set(d.data.subarray(((y0 + y) * d.width + x0) * 4, ((y0 + y) * d.width + x1) * 4), y * w * 4);
    return { w, h, data: o };
  };
  const wear = (n) => keep.setColours({ arms: n.map((x) => armsOf(TITLE[x])), folk: n });
  window.__C = { S, R, K, keep, wear, things, shoot, bare, look, box, cut, ms, kept: {}, whole: {}, size: () => [cv.width, cv.height] };
  return { things: things.map((t) => t.name), far: far ? { weapon: far.weapon, x: far.x, y: far.y, z: far.z } : null, hidden: hide.map((o) => o.name), nations: S.nations, rubble: own.length };
}

/** One light: every view with the things and without, and the cuttings of both kept for later. */
async function shootLight({ light, views }) {
  const C = window.__C, folk = C.S.nations;
  C.keep.setMood(light, 0);
  const MARGIN = 14;
  for (const v of views) {
    await C.look(v);
    const a = C.shoot(), b = C.bare();
    // The other way about: your men Graniteborn, theirs Ashwright.
    let c = null;
    if (/open|80 m/.test(v.name)) {
      C.wear([folk[1], folk[0]]);
      c = C.shoot();
      C.wear(folk);
    }
    if (v.name === "open") C.whole[light] = new ImageData(new Uint8ClampedArray(a.data), a.width, a.height);
    for (const t of C.things) {
      if (!new RegExp(v.of).test(t.name)) continue;
      const q = C.box(t);
      if (!q) continue;
      const wide = [Math.max(0, q[0] - MARGIN), Math.max(0, q[1] - MARGIN), Math.min(a.width, q[2] + MARGIN), Math.min(a.height, q[3] + MARGIN)];
      const k = `${v.name}|${t.name}`;
      const men = /^(ours|theirs)/.test(t.name);
      ((C.kept[k] ??= { in: [q[0] - wide[0], q[1] - wide[1], q[2] - wide[0], q[3] - wide[1]], of: {} }).of[light] = { a: C.cut(a, wide), b: C.cut(b, wide), c: c && men ? C.cut(c, wide) : null });
    }
  }
  return C.ms.splice(0);
}

/** All the lights done: whose pixels are whose (wherever a thing differs from what is behind it in any of them), and the numbers. */
function measure({ LIGHTS, LEAST }) {
  const C = window.__C, K = C.K, res = {}, masks = {};
  const grow = (m, w, h, r) => {
    let o = m;
    for (let k = 0; k < r; k++) {
      const n = new Uint8Array(o);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!o[y * w + x] && ((x && o[y * w + x - 1]) || (x < w - 1 && o[y * w + x + 1]) || (y && o[(y - 1) * w + x]) || (y < h - 1 && o[(y + 1) * w + x]))) n[y * w + x] = 1;
      o = n;
    }
    return o;
  };
  const mean = (d, m) => {
    const s = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < m.length; i++) if (m[i]) { n++; for (const k of [0, 1, 2]) s[k] += K.lin(d[i * 4 + k]); }
    return n ? s.map((x) => x / n) : null;
  };
  /** The part of it with the most colour (three pixels in ten): for a man, his coat. */
  const coat = (d, m) => {
    const px = [];
    for (let i = 0; i < m.length; i++) if (m[i]) { const c = [0, 1, 2].map((k) => K.lin(d[i * 4 + k])), l = K.lab(c); px.push([Math.hypot(l[1], l[2]), c]); }
    px.sort((a, b) => b[0] - a[0]);
    const top = px.slice(0, Math.max(3, Math.round(px.length * 0.3)));
    return [0, 1, 2].map((k) => top.reduce((s, p) => s + p[1][k], 0) / Math.max(1, top.length));
  };
  for (const [k, t] of Object.entries(C.kept)) {
    const any = Object.values(t.of)[0].a, w = any.w, h = any.h, own = new Uint8Array(w * h);
    for (const { a, b } of Object.values(t.of)) for (let y = Math.max(0, t.in[1]); y < Math.min(h, t.in[3]); y++) for (let x = Math.max(0, t.in[0]); x < Math.min(w, t.in[2]); x++) {
      const i = y * w + x, j = i * 4;
      if (Math.abs(a.data[j] - b.data[j]) + Math.abs(a.data[j + 1] - b.data[j + 1]) + Math.abs(a.data[j + 2] - b.data[j + 2]) >= LEAST) own[i] = 1;
    }
    const near = grow(own, w, h, 2), wide = grow(near, w, h, 7), ring = wide.map((v, i) => (v && !near[i] ? 1 : 0)), n = own.reduce((s, v) => s + v, 0);
    masks[k] = { own, ring, n };
    for (const L of LIGHTS) {
      const o = t.of[L];
      if (!o) continue;
      const me = mean(o.a.data, own), back = mean(o.b.data, ring);
      ((res[L] ??= {})[k] = me && back && n >= 4 ? { px: n, ...K.between(me, back) } : { px: n });
    }
  }
  // The two armies against each other: all of a man, and his coat; each nation in each colour.
  const armies = {};
  for (const L of LIGHTS) for (const [view, d] of [["open", 40], ["open", 80], ["open", 130], ["close, 80 m", 80]]) {
    const o = C.kept[`${view}|ours ${d}`], t = C.kept[`${view}|theirs ${d}`];
    if (!o?.of[L] || !t?.of[L]) continue;
    const mo = masks[`${view}|ours ${d}`].own, mt = masks[`${view}|theirs ${d}`].own, row = (armies[L] ??= {});
    const put = (name, x, y) => (row[`${view.startsWith("close") ? "close" : "open"} ${d}, ${name}`] = { men: K.between(mean(x, mo), mean(y, mt)).de, coats: K.between(coat(x, mo), coat(y, mt)).de, cr: K.between(mean(x, mo), mean(y, mt)).cr });
    put("ours Ashwright, theirs Graniteborn", o.of[L].a.data, t.of[L].a.data);
    if (o.of[L].c) {
      put("ours Graniteborn, theirs Ashwright", o.of[L].c.data, t.of[L].c.data);
      put("both Ashwright", o.of[L].a.data, t.of[L].c.data);
      put("both Graniteborn", o.of[L].c.data, t.of[L].a.data);
    }
  }
  C.masks = masks;
  return { res, armies };
}

/** A light's contact sheet, as a PNG (data URL): the whole picture, then every thing cut out of it, with its numbers. */
function sheet({ light, res }) {
  const C = window.__C, keys = Object.keys(C.kept), CW = 196, CH = 150, N = 6, cv = document.createElement("canvas");
  cv.width = N * CW;
  cv.height = 560 + Math.ceil(keys.length / N) * CH;
  const g = cv.getContext("2d");
  g.fillStyle = "#1b1b1b";
  g.fillRect(0, 0, cv.width, cv.height);
  const put = (d, x, y, w, h) => { const q = document.createElement("canvas"); q.width = d.w ?? d.width; q.height = d.h ?? d.height; q.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(d.data), q.width, q.height), 0, 0); g.imageSmoothingEnabled = false; g.drawImage(q, x, y, w, h); };
  g.fillStyle = "#fff";
  g.font = "bold 18px sans-serif";
  g.fillText(`${light}: contrast ratio, then colour distance as seen / deuteranopia / protanopia`, 10, 22);
  const W = C.whole[light];
  put(W, 10, 30, 940, Math.round((940 * W.height) / W.width));
  keys.forEach((k, i) => {
    const t = C.kept[k].of[light], r = res[k], x = (i % N) * CW + 4, y = 568 + Math.floor(i / N) * CH;
    if (!t) return;
    const s = Math.min((CW - 8) / t.a.w, (CH - 40) / t.a.h);
    put(t.a, x, y, Math.round(t.a.w * s), Math.round(t.a.h * s));
    const bad = r.cr !== undefined && (r.cr < 1.5 || r.de[0] < 10);
    g.fillStyle = bad ? "#ff9a7a" : "#dddddd";
    g.font = "11px sans-serif";
    g.fillText(k.replace("|", ": ").replace("close, ", "close "), x, y + CH - 27);
    g.fillText(r.cr === undefined ? `${r.px} px: too few` : `${r.cr}   ${r.de.join(" / ")}   (${r.px} px)`, x, y + CH - 13);
  });
  return cv.toDataURL("image/png");
}

// ---- the run ------------------------------------------------------------------------------------------------
const s = await start({ port });
const page = await open(s, `versus=squire-fixed${tier === "low" ? "" : `-${tier}`}`, { viewport: { width: 1280, height: 720 }, low: tier === "low", store: tier === "low" ? {} : { "keepfall.quality": tier, "keepfall.qualityChosen": "1" } });
await page.waitForFunction(() => window.__sandbox.match?.tick > 40, null, { timeout: 240000, polling: 200 });
await page.evaluate(() => window.__sandbox.freeze(true));
await sleep(800);
const staged = await page.evaluate(setUp, { MEN, GIANTS, WAGONS, BALLS, RUBBLE, LADDERS, parts: GIANT_PARTS.map((p) => p.at), radii: [WEAPONS.longGun.projectile.radius, WEAPONS.mortar.projectile.radius], oxen: WAGON.oxen, coloursSrc: colours.toString() });
console.log("staged", JSON.stringify(staged));
const views = VIEWS.map((v) => ({ ...v, of: v.of.source }));
const t0 = Date.now();
for (const light of LIGHTS) {
  const ms = await page.evaluate(shootLight, { light, views });
  console.log(light.padEnd(8), `${ms.length} pictures, ${Math.round(ms.reduce((a, b) => a + b, 0) / ms.length)} ms each`);
}
out.took = Math.round((Date.now() - t0) / 1000);
out.picture = await page.evaluate(() => window.__C.size());
const { res, armies } = await page.evaluate(measure, { LIGHTS, LEAST: 15 });
for (const light of LIGHTS) {
  const url = await page.evaluate(sheet, { light, res: res[light] });
  writeFileSync(`${OUT}C-light-${light}-${label}.png`, Buffer.from(url.split(",")[1], "base64"));
}
Object.assign(out, { tier, lights: LIGHTS, fov: [WIDE, CLOSE], staged, res, armies, errors: page.errors.slice(0, 5) });
save();
await s.close();

// ---- what it comes to ---------------------------------------------------------------------------------------------
const rows = Object.entries(res).flatMap(([L, r]) => Object.entries(r).map(([k, v]) => ({ L, k, ...v })));
console.log(`\n${rows.filter((r) => r.cr !== undefined).length} measured; under 1.5 to 1: ${rows.filter((r) => r.cr < 1.5).length}; under a distance of 10: ${rows.filter((r) => r.de?.[0] < 10).length}; both: ${rows.filter((r) => r.cr < 1.5 && r.de[0] < 10).length}`);
const names = [...new Set(rows.map((r) => r.k))];
console.log("contrast ratio".padEnd(40), LIGHTS.map((l) => l.padStart(8)).join(""));
for (const n of names) console.log(n.padEnd(40), LIGHTS.map((l) => String(res[l][n]?.cr ?? "-").padStart(8)).join(""));
console.log("colour distance".padEnd(40), LIGHTS.map((l) => l.padStart(8)).join(""));
for (const n of names) console.log(n.padEnd(40), LIGHTS.map((l) => String(res[l][n]?.de?.[0] ?? "-").padStart(8)).join(""));
console.log("the two armies, coats: as seen / deuteranopia / protanopia");
for (const n of Object.keys(armies[LIGHTS[0]] ?? {})) console.log(n.padEnd(52), LIGHTS.map((l) => (armies[l][n]?.coats ?? []).map(Math.round).join("/").padStart(10)).join(""));
process.exit(0);
