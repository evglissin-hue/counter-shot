// calm(ctx, page): makes a Playwright page cheap to ask. Playwright's own evaluate, waitForFunction and screenshot tell the page that a
// person has just touched it, and this browser then piles up over 3 GB (measured on December 26: 2.2 GB in the page and 1.2 GB in the
// browser against 0.4 and 0.02). The same questions asked over the plain protocol cost nothing. Call it right after newPage().
// gestures: a question that clicks something in the page is preceded by a real key press (F13, which means nothing to anybody), so that
// what needs a person's touch (the mouse, sound) is still given.
export async function calm(ctx, page, { gestures = false } = {}) {
  const cdp = await ctx.newCDPSession(page);
  const touch = async (text) => { if (gestures && /\.click\(\)|requestPointerLock/.test(text)) for (const type of ["rawKeyDown", "keyUp"]) await cdp.send("Input.dispatchKeyEvent", { type, key: "F13", code: "F13", windowsVirtualKeyCode: 124, nativeVirtualKeyCode: 124 }).catch(() => {}); };
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const src = (f) => (typeof f === "function" ? `(${f})` : null);
  const ask = async (f, a) => {
    const expression = typeof f === "function" ? `${src(f)}(${a === undefined ? "" : JSON.stringify(a)})` : String(f);
    await touch(expression);
    for (let i = 0; ; i++) {
      try {
        const r = await cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: false });
        if (r.exceptionDetails) throw Object.assign(new Error(`${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`.slice(0, 1500)), { inPage: true });
        return r.result?.value;
      } catch (e) {
        // (The page has just been opened or left: ask again.)
        if (e.inPage || i > 40 || !/context|navigat|Inspected target|Cannot find/i.test(String(e))) throw e;
        await nap(250);
      }
    }
  };
  page.evaluate = ask;
  page.waitForFunction = async (f, a, o = {}) => {
    const every = typeof o.polling === "number" ? Math.max(100, o.polling) : 200, end = Date.now() + (o.timeout ?? 400000);
    for (;;) {
      const v = await ask(f, a ?? undefined);
      if (v) return v;
      if (Date.now() > end) throw new Error(`waited ${((o.timeout ?? 400000) / 1000).toFixed(0)} s for ${String(f).slice(0, 160)}`);
      await nap(every);
    }
  };
  page.waitForTimeout = nap;
  page.waitForSelector = (q, o = {}) => page.waitForFunction((q) => !!document.querySelector(q), q, { timeout: o.timeout });
  page.textContent = (q) => ask((q) => document.querySelector(q)?.textContent ?? null, q);
  page.screenshot = async (o = {}) => {
    const type = o.type ?? (/\.jpe?g$/.test(o.path ?? "") ? "jpeg" : "png");
    const clip = o.clip ? { ...o.clip, scale: 1 } : undefined;
    for (let i = 0; ; i++) {
      try {
        const r = await cdp.send("Page.captureScreenshot", { format: type, ...(type === "jpeg" ? { quality: o.quality ?? 90 } : {}), ...(clip ? { clip } : {}) });
        const b = Buffer.from(r.data, "base64");
        if (o.path) (await import("node:fs")).writeFileSync(o.path, b);
        return b;
      } catch (e) { if (i > 4) throw e; await nap(400); }
    }
  };
  return cdp;
}
