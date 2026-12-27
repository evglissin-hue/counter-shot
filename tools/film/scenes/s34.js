// The Cairn: one ball cracks every stone it reaches. Then the trebuchet, and what it throws.
await go(30);
await film("s3a", { frames: 96, ticks: (t, k) => (k < 57 ? 2 : 1), at: { 12: () => shoot(0, -15, 2, -18.4) }, pose: (t, k, n) => between(pose(-24, 2.3, -29.2, -15.2, 2.9, -17.5, 45), pose(-22, 2.15, -26.6, -15.2, 2.9, -17.5, 42), 0.5 * E(k / (n - 1)) + 0.5 * (k / (n - 1))) });
await until(300); await shoot(4, 15, 3.4, -18.4); await until(480); await light("gold");
const g = await S(() => window.__sandbox.guns[8]);
const lay = await S(() => { const s = window.__sandbox; s.select(8); return s.aimAtPoint(8, 15, 5.5, -17.5); }); say("lay", JSON.stringify(lay)); await until(560);
await film("s4a", { frames: 194, ticks: 2, at: { 98: async () => { await S((c) => { const s = window.__sandbox; s.select(8); s.aimAtPoint(8, 15, 5.5, -17.5); s.fire(c); }, lay.charge); await loose(8, Math.PI / 4); say("let go", (await M()).t); } },
  pose: (t, k, n) => { const z = k / 110, a = E((k - 106) / 60), b = E((k - 172) / 26); const p = between(between(pose(g.x + 9.5, 2.1, g.z - 5.2, g.x - 0.6, 6.2, g.z + 0.6, 54), pose(g.x + 12.5, 2.3, g.z - 8.5, g.x - 0.4, 6.4, g.z + 1, 54), E(z)), pose(g.x + 12, 2.6, g.z - 11.5, g.x + 0.4, 10, g.z + 4, 60), a); return between(p, pose(g.x + 11.5, 2.8, g.z - 13, g.x + 3, 13, g.z + 12, 60), b); } });
const t1 = (await M()).t; say("the sling is empty by", t1);
await until(560 + 98 * 2 + 456);
await film("s4c", { frames: 44, ticks: (t, k) => (k < 6 ? 2 : 1), pose: (t, k, n) => between(pose(32, 5.4, -45, 14, 6.4, -15, 46), pose(29.5, 4.6, -42, 14, 5.8, -15, 45), k / (n - 1)) });
say(JSON.stringify(await S(() => window.__sandbox.knock.landing[8])), JSON.stringify(await M()));
