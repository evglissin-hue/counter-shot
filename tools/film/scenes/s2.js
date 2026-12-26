// You lay the gun yourself: the page as it is played, then the tower it was laid on. Then his other tower, which takes a few more.
await S(() => { const st = document.createElement("style"); st.textContent = ".f-hint, #lock-hint { display: none !important }"; document.head.append(st); window.__sandbox.setFov?.(0, 34); });
await until(150, 5);
const sol = await S(() => { const s = window.__sandbox; s.select(0); s.aimAtPoint(0, -15, 1.7, -18.4); return { ...s.knock.aims[0] }; }); say("lay", JSON.stringify(sol));
const at = (yaw, pitch) => S(([y, p]) => window.__sandbox.aimAt(0, y, p), [yaw, pitch]);
const Y0 = sol.yaw + 0.2, P0 = sol.pitch + 0.026;
await at(Y0, P0); await go(4);
await film("s2a", { frames: 100, ticks: 2, hud: true,
  step: async (t, k) => {
    // Across to the tower, a little past it, back, and up a hair: as a hand does it.
    const a = E((k - 5) / 42), b = E((k - 48) / 18), c = E((k - 33) / 30);
    if (k < 73) await at(mix(mix(Y0, sol.yaw - 0.012, a), sol.yaw, b), mix(P0, sol.pitch, c) + 0.0012 * Math.sin(k / 6) * (1 - b));
    if (k === 73) { await at(sol.yaw, sol.pitch); await S(() => window.__sandbox.fire()); say("fired", (await M()).t); }
  } });
say("cut at", (await M()).t);
await film("s2b", { frames: 106, ticks: (t, k) => (k < 19 ? 2 : k % 2 ? 1 : 2), pose: (t, k, n) => between(pose(-29, 5.6, -50, -14.2, 6.6, -15, 43), pose(-26.5, 4.6, -47, -14, 6, -15, 42), k / (n - 1)) });
say(JSON.stringify(await M()));
// His other tower, slower.
await until(900);
await S(() => { const s = window.__sandbox; s.select(0); s.aimAtPoint(0, 15, 1.5, -18.4); s.fire(); }); await until(900 + 40, 4);
await film("s3b", { frames: 109, ticks: (t, k) => (k < 18 ? 2 : k < 60 ? 1 : k % 2 ? 1 : 2), pose: (t, k, n) => between(pose(1, 2.4, -45, 13, 7, -15, 47), pose(5.5, 2.8, -43.5, 13.6, 5.6, -15, 45), k / (n - 1)) });
say(JSON.stringify(await M()));
