// The Shoulder: from up there, as he bends for a stone; the throw, from beside him; the tower.
await S(() => { const st = document.createElement("style"); st.textContent = ".f-hint, #lock-hint { display: none !important }"; document.head.append(st); });
await until(1000, 5); await light("harvest"); await until(1080, 5); let g = (await giants())[0]; say((await M()).t, JSON.stringify(g));
const TX = -15, TZ = -15;
await order({ kind: "loose", emplacement: base + 10, at: bearing(TX, TZ, g) });
await S((y) => window.__sandbox.aimAt(10, y, 0), bearing(TX, TZ, g));
await film("s8a", { frames: 42, ticks: 3, hud: true });
await until(1310, 5); g = (await giants())[0]; say("bends", (await M()).t, JSON.stringify(g));
const d = Math.hypot(TX - g.x, TZ - g.z) - 1.2; say("far", d.toFixed(1), "ask", ask(d).toFixed(3));
await order({ kind: "fire", emplacement: base + 10, yaw: bearing(TX, TZ, g), pitch: 0, charge: ask(d), fuse: 0, spin: 0 });
await film("s8b", { frames: 90, ticks: 2, pose: (t, k, n) => { const s = k / (n - 1); return pose(g.x + mix(-10.5, -9.5, s), mix(2.2, 2.6, s), g.z + mix(8.5, 7, s), g.x + mix(0.3, 0.6, s), mix(5.2, 7, s), g.z + mix(0.4, 1, s), 58); } });
let t0 = (await M()).t; say("let go about", t0);
let hit = 0, was = (await M()).down[0]; const from = await S(() => 0);
await until(1634, 4);
await film("s8c", { frames: 60, ticks: (t, k) => (k > 12 && k < 31 ? 3 : 2), pose: (t, k, n) => between(pose(-29, 4.6, -45, -14, 6.6, -15, 46), pose(-26.5, 4, -42, -14, 5.8, -15, 45), k / (n - 1)) });
say(JSON.stringify(await M()), JSON.stringify(await S(() => window.__sandbox.knock.landing[10])));
