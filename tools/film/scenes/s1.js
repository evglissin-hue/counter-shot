// Two castles, one valley.
await go(20);
const W = way(pose(27, 36, -216, 2, 8, -92, 46), pose(17, 29, -194, 0, 7, -66, 46), pose(11.5, 24.5, -173, -2, 7, -44, 45));
await film("s1", { frames: 207, ticks: 2, pose: (t, k, n) => W(0.75 * (k / (n - 1)) + 0.25 * E(k / (n - 1))) });
