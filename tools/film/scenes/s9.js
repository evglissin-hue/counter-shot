// Three lights: a shot in the snow, a shot by night, and a red tower going down.
await until(1500, 6); await light("winter"); say(JSON.stringify(await M()));
const G = await S(() => window.__sandbox.guns.slice(0, 11)); say(JSON.stringify(G));
await film("s9c", { frames: 29, ticks: 2, at: { 1: () => shoot(0, 2, 7, -17) }, pose: (t, k, n) => between(pose(7.6, 12.2, -143.5, -1.4, 8.8, -112, 50), pose(6.6, 12, -141.5, -1.4, 8.8, -112, 49), k / (n - 1)) });
await until(2050, 6); await light("night");
await film("s9d", { frames: 26, ticks: 2, at: { 7: () => shoot(0, -3, 7, -17) }, pose: (t, k, n) => between(pose(-5.2, 11.4, -139.5, 1.6, 9.2, -120, 52), pose(-4.6, 11.2, -138.4, 1.6, 9.2, -120, 51), k / (n - 1)) });
await light("dawn"); await go(10);
const cutTo = (i, angle) => S(([i, angle]) => { const a = Math.atan2; let first = true; Math.atan2 = (y, x) => (first ? ((first = false), angle) : a(y, x)); try { return window.__sandbox.cut(i, "outer"); } finally { Math.atan2 = a; } }, [i, angle]);
say("cut", await cutTo(7, 1.05), JSON.stringify(await M())); await go(18, 3);
await film("s9e", { frames: 65, ticks: 2, pose: (t, k, n) => between(pose(-34, 5.4, -107, -11.8, 6.7, -135, 43), pose(-31.4, 4.8, -108.6, -11.2, 5.8, -134, 43), k / (n - 1)) });
say(JSON.stringify(await M()));
