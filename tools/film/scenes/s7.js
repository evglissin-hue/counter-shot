// The Knock: he comes down the road; a ball in the leg, and he is on his knee; another, and he comes down in the stream.
await until(3400); const g0 = (await giants())[0]; await go(120, 4); const g1 = (await giants())[0], T = (await M()).t, v = { x: (g1.x - g0.x) / 120, z: (g1.z - g0.z) / 120 }; say(T, JSON.stringify(g1), JSON.stringify(v));
const feet = [];
await film("s7a", { frames: 80, ticks: 2, step: async () => { feet.push([await part(0, 11), await part(0, 14)]); }, pose: (t, k, n) => { const s = k / 89, x = g1.x + v.x * 2 * k, z = g1.z + v.z * 2 * k; return pose(x - 4.6 + s * 1.2, 1.5 + s * 0.3, z - 12.5 + s * 2.2, x + 0.3, 4.9, z, 50); } });
{ // When each foot comes down, for the sound of it.
  const down = []; for (const i of [0, 1]) for (let k = 2; k < feet.length; k++) { const y = (j) => feet[j]?.[i]?.[1] ?? 0; if (y(k) - y(k - 1) > -0.02 && y(k - 1) - y(k - 2) < -0.05) down.push(k / 30); }
  down.sort((a, b) => a - b); say("steps", JSON.stringify(down)); (await import("node:fs")).writeFileSync(join(D, "steps.json"), JSON.stringify(down.filter((t, i) => !i || t - down[i - 1] > 0.25)));
}
await until(67 * 60);
let g = (await giants())[0]; say("at the stream", JSON.stringify(g));
// (Shot by shot, both guns, for his legs.)
for (let k = 0; k < 14; k++) {
  const a = (await giants())[0]; await go(12, 3); const b = (await giants())[0]; if (!b || b.mode >= 2) break;
  const L = Math.hypot(b.x - 10, b.z + 150) / 95 + 0.05, vx = (b.x - a.x) / 0.2, vz = (b.z - a.z) / 0.2;
  await shoot(k % 2 ? 4 : 0, b.x + vx * L, 1.4, b.z + vz * L); const t = (await M()).t, all = t + Math.round(L * 60) + 24;
  const eye = (q) => pose(q.x + 14.5, 1.9, q.z - 4.5, q.x + 0.2, 3.1, q.z - 0.4, 46);
  if (k === 1) { await until(t + 34, 4); await film("s7b", { frames: 66, ticks: 1, pose: () => eye(b) }); }
  // (Which one brings him down is his own affair: from the third on each is filmed, and given up if he keeps his feet.)
  if (k >= 2) { await until(t + 34, 4); await film("s7c", { frames: 60, ticks: (x, i) => (i < 14 ? 1 : 2), quit: async (i) => i === 24 && ((await giants())[0]?.mode ?? 2) < 2, pose: (x, i, n) => between({ ...eye(b), fov: 41 }, { ...eye(b), ty: 2.3, fov: 39 }, i / (n - 1)) }); }
  if ((await M()).t < all) await until(all, 4);
  const c = (await giants())[0]; say(k, "fired at", t, "he is", JSON.stringify(c), (await M()).t);
  if (c.mode >= 2) break;
  await until(all + 100, 4);
}
