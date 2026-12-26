// The room where friends meet, without a browser: two pages in one process, over the stand-in for the room (net.ts, #net=local).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { NationName } from "@keepfall/content";
import { Online, type OnlineStart, type OnlineUi } from "../src/online";

/** As much of an element as the lobby touches. */
class Part {
  hidden = false;
  disabled = false;
  textContent = "";
  className = "";
  classList = { toggle: () => {} };
  children: Part[] = [];
  private fns: Array<() => void> = [];
  addEventListener(_: string, fn: () => void) {
    this.fns.push(fn);
  }
  append(...c: Part[]) {
    this.children.push(...c);
  }
  appendChild(c: Part) {
    this.children.push(c);
  }
  blur() {}
  click() {
    for (const f of this.fns) f();
  }
}
const G = globalThis as unknown as Record<string, unknown>;
G.document = { createElement: () => new Part() };
G.location = { hash: "#net=local" };
// (The stand-in listens, and says that it is there once a second, for ever: neither must keep the test waiting.)
const every = setInterval, Channel = BroadcastChannel;
G.setInterval = (fn: () => void, ms: number) => {
  const t = every(fn, ms);
  t.unref();
  return t;
};
G.BroadcastChannel = class extends Channel {
  constructor(name: string) {
    super(name);
    (this as unknown as { unref(): void }).unref();
  }
};
const until = async (f: () => unknown) => {
  for (let k = 0; k < 200 && !f(); k++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(f(), String(f));
};

/** A page in the lobby, with a card that shows `nation`; `chose`: he has turned it over himself once, so nobody else may. */
function page(nation: NationName, chose: boolean) {
  const ui = Object.fromEntries(["panel", "status", "list", "duelBtn", "hostBtn", "wait", "code", "cancel", "line"].map((k) => [k, new Part()])) as Record<string, Part>;
  const p = {
    ui,
    nation,
    began: null as OnlineStart | null,
    waits: () => ui.list.children.map((li) => li.children[0].textContent),
    join: () => ui.list.children[0].children[1].click(),
    online: null as unknown as Online,
  };
  p.online = new Online({ ...ui, nation: () => p.nation, suggest: (n: NationName) => void (chose || (p.nation = n)) } as unknown as OnlineUi, () => {}, (s) => (p.began = s), () => {});
  // (A list that is emptied by its text.)
  Object.defineProperty(ui.list, "textContent", { set: () => (ui.list.children = []), get: () => "" });
  return p;
}
async function meet(host: ReturnType<typeof page>, guest: ReturnType<typeof page>, duel = false) {
  await Promise.all([host.online.open(), guest.online.open()]);
  (duel ? host.ui.duelBtn : host.ui.hostBtn).click();
  await until(() => guest.waits().length === 1);
  const said = guest.waits()[0];
  guest.join();
  await until(() => host.began && guest.began);
  await Promise.all([host.online.leave(), guest.online.leave()]);
  assert.deepEqual([host.began!.team, guest.began!.team, host.began!.seed], [1, 0, guest.began!.seed]);
  assert.deepEqual(host.began!.nations, guest.began!.nations, "both pages begin the same match");
  return { said, nations: host.began!.nations };
}

test("two friends play the nations they chose, the guest's first", async () => {
  const { said, nations } = await meet(page("graniteborn", true), page("graniteborn", true));
  assert.deepEqual(nations, ["graniteborn", "graniteborn"]);
  assert.match(said, /is waiting for a full match as the Graniteborn \([A-Z]{4}\)$/);
});

test("a guest who has never chosen has the nation the host does not", async () => {
  const guest = page("ashwright", false);
  assert.deepEqual((await meet(page("ashwright", false), guest)).nations, ["graniteborn", "ashwright"]);
  assert.equal(guest.nation, "graniteborn", "and his card had said so before he joined");
});

test("a duel is between nobody in particular", async () => {
  const { said, nations } = await meet(page("graniteborn", true), page("ashwright", true), true);
  assert.equal(nations, undefined);
  assert.match(said, /is waiting for a duel \(/);
});
