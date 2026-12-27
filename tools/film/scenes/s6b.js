// The hill on the right, and the gun on it.
await go(60); const s = await S(() => window.__sandbox.guns[9]);
await S(() => { const q = window.__sandbox; q.select(9); q.aimAtPoint(9, -30, 1, -20); }); await go(20);
await light("harvest");
await film("s6b", { frames: 91, ticks: 2, at: { 54: () => S(() => { const q = window.__sandbox; q.select(9); q.aimAtPoint(9, -30, 1, -20); q.fire(); }) },
  pose: (t, k, n) => between(pose(s.x - 9.4, 11, s.z - 11, s.x + 7, 4.6, s.z + 10, 46), pose(s.x - 4.8, 9.5, s.z - 7.8, s.x + 7, 5.8, s.z + 13.5, 49), 0.6 * E(k / (n - 1)) + 0.4 * (k / (n - 1))) });
