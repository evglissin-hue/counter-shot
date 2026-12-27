const E = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }, mix = (a, b, k) => a + (b - a) * k;
const pose = (x, y, z, tx, ty, tz, fov = 50) => ({ x, y, z, tx, ty, tz, fov });
const between = (A, B, k) => Object.fromEntries(Object.keys(A).map((q) => [q, mix(A[q], B[q], k)]));
/** A camera's way through poses, k from 0 to 1 (Catmull-Rom). */
const way = (...P) => (k) => {
  const n = P.length - 1, f = Math.min(n - 1e-6, Math.max(0, k * n)), i = Math.floor(f), t = f - i, p = (j) => P[Math.max(0, Math.min(n, j))];
  const c = (a, b, c2, d) => 0.5 * (2 * b + (c2 - a) * t + (2 * a - 5 * b + 4 * c2 - d) * t * t + (3 * b - a - 3 * c2 + d) * t * t * t);
  return Object.fromEntries(Object.keys(P[0]).map((q) => [q, c(p(i - 1)[q], p(i)[q], p(i + 1)[q], p(i + 2)[q])]));
};
const M = () => S(() => { const m = window.__sandbox.match; return { t: m.tick, down: m.down, done: m.siege?.done, shots: m.shots?.[1], won: m.result?.reason, floors: m.keeps ?? m.floors }; });
/** On to this tick of the match (nothing drawn). */
const until = async (tick, each = 6) => { for (;;) { const t = (await M()).t; if (t >= tick) return t; await go(Math.min(each, tick - t), Math.min(each, tick - t)); } };
const part = (id, p) => S(([id, p]) => { const v = window.__R.giants.partAt(id, p); return v ? (Array.isArray(v) ? v.slice(0, 3) : [v.x, v.y, v.z]) : null; }, [id, p]);
const giants = () => S(() => { const g = window.__G; const out = []; for (let i = 0; i < (g?.n ?? 0); i++) { const o = i * g.w, d = g.d; out.push({ id: d[o], team: d[o + 1], mode: d[o + 2], phase: d[o + 4], x: +d[o + 8].toFixed(2), y: +d[o + 9].toFixed(2), z: +d[o + 10].toFixed(2) }); } return out; });
await S(() => { const R = window.__R, o = R.setGiants.bind(R); R.setGiants = (d, n, ...r) => { window.__G = { d: Array.from(d.slice(0, n * 132)), n, w: 132 }; return o(d, n, ...r); }; const w = R.setWagons.bind(R); R.setWagons = (d, n, ...r) => { window.__W = { d: Array.from(d.slice(0, n * 20)), n }; return w(d, n, ...r); }; });
const wagons = () => S(() => { const w = window.__W, out = []; for (let i = 0; i < (w?.n ?? 0); i++) { const o = i * 20, d = w.d; out.push({ id: d[o], c: d[o + 1], load: d[o + 3], st: d[o + 4], x: d[o + 5], y: d[o + 6], z: d[o + 7], v: d[o + 13] }); } return out; });
const base = await S(() => window.__sandbox.emplacementBase);
/** Lay a gun on a point and fire it, now. */
const shoot = (slot, x, y, z, how) => S(([slot, x, y, z, how, b]) => { const s = window.__sandbox; s.select(slot); const l = s.aimAtPoint(slot, x, y, z); if (!l) return null; s.fire(how ?? l.charge); return l; }, [slot, x, y, z, how, base]);
const loose = (slot, at) => S(([s, a]) => window.__sandbox.input({ kind: "loose", emplacement: s, at: a }), [base + slot, at]);
await page.addStyleTag({ content: ".take,.click-hint,[data-take]{display:none!important}" });
/** How hard a giant has to be asked for so many metres. */
const ASK = [[30, 0.4966], [35, 0.5863], [40, 0.67], [42, 0.7021], [44, 0.7334], [46, 0.764], [48, 0.7939], [50, 0.8232], [52, 0.852], [54, 0.8802], [56, 0.9078], [58, 0.935], [60, 0.9617], [62, 0.988]];
const ask = (d) => { let i = 0; while (i < ASK.length - 2 && ASK[i + 1][0] < d) i++; const [a, p] = ASK[i], [b, q] = ASK[i + 1]; return Math.max(0, Math.min(1, mix(p, q, (d - a) / (b - a)))); };
const bearing = (x, z, p) => Math.atan2(x - p.x, z - p.z);
const order = (i) => S((i) => window.__sandbox.input(i), i);
/** This light, and no other from now on. */
const light = async (m) => { await S((m) => { const R = window.__R; R.__mood ??= R.setMood.bind(R); R.setMood = () => {}; R.setDay = () => {}; R.__mood(m, 0); }, m); };
// (Nobody wins while we film: no ending comes in between.)
await S(() => window.__sandbox?.patchMatch?.({ result: null }));
