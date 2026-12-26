// The three roads (an ordinary match): the cart on the left, on its way home; men at his door down the middle.
await until(1150, 6); await light("noon");
const a = (await wagons()).filter((q) => q.c === 1).sort((p, q) => p.id - q.id)[0]; say((await M()).t, JSON.stringify(a));
const own = async () => (await wagons()).find((q) => q.id === a.id);
await film("s6a", { frames: 64, ticks: 2, pose: async (t, k, n) => { const q = await own(), s = k / (n - 1); return { x: q.x + mix(5.4, 4.2, s), y: q.y + mix(2.7, 2.2, s), z: q.z + mix(5.8, 4.7, s), tx: q.x - 1.5, ty: q.y + 1.45, tz: q.z - 1.0, fov: 50 }; } });
await light("gold");
await S(() => window.__sandbox.spawn(1, 14, -0.5, -41, true)); await S(() => window.__sandbox.spawn(1, 16, 0.5, -45, false)); await go(24, 3);
await film("s6c", { frames: 80, ticks: 2, pose: (t, k, n) => between(pose(3.4, 2.7, -53, -0.4, 3.6, -20, 48), pose(2.2, 2.3, -43, -0.4, 3.9, -17, 50), k / (n - 1)) });
