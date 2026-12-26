// A keep goes down: from the height of his wall, his left side. Slowly at first, then as fast as it falls.
await go(40); await light("harvest");
say("cut", await S(() => window.__sandbox.cut(0, "face")), (await M()).t);
await until(150, 4);
await film("s10", { frames: 231, ticks: (t, k) => (k < 50 ? 1 : k < 92 ? 2 : 1), pose: (t, k, n) => {
  // (Then the eye goes up, into the place where it stood: the name is written there.)
  const p = between(pose(-28.6, 9.5, -2.6, -1, 12.3, -5, 49), pose(-32.8, 12.2, -3.6, -1, 12.7, -5, 47), 0.5 * E(k / (n - 1)) + 0.5 * (k / (n - 1)));
  return { ...p, ty: p.ty + 3.7 * E((k - 84) / 96) };
} });
say(JSON.stringify(await M()));
