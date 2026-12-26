// Timber burns: hot shot in the oak gallery along his front wall, and the wind takes the smoke.
await light("dusk");
/** How many of the gallery's timbers burn, up on the wall. */
const up = () => S(() => { const v = window.__R.fireView, f = v.fires; let n = 0; for (let i = 0; i < v.count; i++) { const o = i * 6; if (f[o + 2] > 6.8 && f[o + 2] < 11.5 && f[o + 3] > -19.5 && f[o + 3] < -15.4) n++; } return n; });
let n = 0;
for (const [at, x, y, z] of [[25, -6, 8.3, -17.9], [525, 2.5, 8.3, -17.9], [1025, 9, 8.4, -17.9], [1525, 0.5, 7.8, -17.9], [2025, 5.5, 7.8, -17.9]]) {
  await until(at, 1); await shoot(0, x, y, z); await until(at + 499, 6); n = await up(); const m = await M(); say(m.t, "burning on the wall", n, "of", await S(() => window.__R.fireView.burning), "down", m.down[0], "done", m.done);
  if (n >= 13) break;
}
if (n < 13) { say("no good fire this time"); await bye(3); }
await film("s5", { frames: 154, ticks: 3, pose: (t, k, n) => between(pose(19.4, 4.5, -43, 1.4, 9.4, -17, 46), pose(15.4, 4, -38.4, 0.2, 9.2, -17, 46), k / (n - 1)) });
say(JSON.stringify(await M()), "burning on the wall", await up());
