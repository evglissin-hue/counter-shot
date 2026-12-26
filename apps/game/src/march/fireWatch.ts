// What the sergeant has to say about fire (3.7): what of ours has caught, what
// of theirs, and when it is out. It reads the frames' own events and says each
// thing once in a while, not once a timber. Pure, so it is tested in Node.

import type { CastleLayout, Stone } from "@keepfall/content";
import { BUILDING_KINDS } from "@keepfall/content";
import { EVENT_STRIDE, EventKind, FIRE_STRIDE, type FrameData } from "@keepfall/sim";

export interface FireNews {
  text: string;
  prio: 1 | 2 | 3;
  tone: "good" | "bad";
  key: string;
}

/** What a piece of timber belongs to, in the sergeant's words, and a key for it. */
export function partOf(s: Stone): { key: string; what: string } {
  if (s.building !== undefined) {
    const kind = BUILDING_KINDS[s.building];
    return { key: `b${s.plot}`, what: kind === "mill" ? "powder mill" : kind === "spotter" ? "spotter's tower" : kind };
  }
  if (s.part === "storey") return { key: "keep", what: "keep" };
  if (s.part === "gate") return { key: "gate", what: "gate" };
  if (s.part === "organ") return { key: "works", what: "works" };
  if (s.part === "gallery") return { key: "gallery", what: "gallery" };
  return { key: "house", what: "houses" };
}

/** Ticks a thing must have been out before it is news again when it catches. */
const AGAIN = 60 * 25;
/** Pieces of ours that make it a fire worth a word when it is out. */
const FIRE_OF = 4;

export class FireWatch {
  private last = new Map<string, number>();
  private ours = 0;
  private most = 0;
  private doused = 0;
  /** Timbers of each castle that have caught since the start, and that are ash. */
  readonly caught: [number, number] = [0, 0];
  readonly ash: [number, number] = [0, 0];
  /** Pieces of each castle alight as of the last frame. */
  readonly burning: [number, number] = [0, 0];

  constructor(private layout: CastleLayout) {}

  /** 5.3: other castles stand there now. */
  setLayout(layout: CastleLayout) {
    this.layout = layout;
    this.reset();
  }

  reset() {
    this.last.clear();
    this.ours = this.most = this.doused = 0;
    this.caught.fill(0);
    this.ash.fill(0);
    this.burning.fill(0);
  }

  private count(f: FrameData) {
    this.burning.fill(0);
    for (let i = 0; i < f.fireCount; i++) {
      const id = f.fires[i * FIRE_STRIDE] | 0, c = id >= 0 ? this.layout.stones[id]?.castle : 2;
      if (c === 0 || c === 1) this.burning[c]++;
    }
  }

  /** What there is to say about this frame. `masons`: ours are up and about, to carry water. */
  frame(f: FrameData, me: 0 | 1, masons: boolean): FireNews[] {
    const out: FireNews[] = [];
    for (let k = 0; k < f.eventCount; k++) {
      const o = k * EVENT_STRIDE, kind = f.events[o];
      if (kind !== EventKind.Lit && kind !== EventKind.Ash && kind !== EventKind.Doused) continue;
      const s = this.layout.stones[f.events[o + 1] | 0];
      if (!s || s.castle > 1) continue;
      const mine = s.castle === me;
      if (kind === EventKind.Ash) {
        this.ash[s.castle as 0 | 1]++;
        continue;
      }
      if (kind === EventKind.Doused) {
        if (mine) this.doused++;
        continue;
      }
      this.caught[s.castle as 0 | 1]++;
      const p = partOf(s), key = `${s.castle}:${p.key[0] === "b" ? p.what : p.key}`;
      const was = this.last.get(key);
      this.last.set(key, f.tick);
      if (was !== undefined && f.tick - was < AGAIN) continue;
      out.push(mine ? ourFire(p, key, masons) : theirFire(p, key));
    }
    this.count(f);
    const now = this.burning[me];
    this.most = Math.max(this.most, now);
    if (this.ours > 0 && now === 0) {
      if (this.most >= FIRE_OF)
        out.push(this.doused * 2 > this.most ? { text: "That is the fire out. Somebody find the masons a drink that is not water.", prio: 2, tone: "good", key: "fire-out" } : { text: "It has burnt itself out. There was nothing left to argue with.", prio: 1, tone: "bad", key: "fire-out" });
      this.most = this.doused = 0;
    }
    this.ours = now;
    // The worst first: one line a frame is enough.
    out.sort((a, b) => b.prio - a.prio);
    return out.slice(0, 1);
  }
}

function ourFire(p: { key: string; what: string }, key: string, masons: boolean): FireNews {
  const help = masons ? " Masons, buckets!" : "";
  if (p.key === "gate") return { text: `The gate is alight!${help}`, prio: 3, tone: "bad", key };
  if (p.key === "keep") return { text: "Fire under our own banner! It will have the floors out.", prio: 3, tone: "bad", key };
  if (p.what === "magazine") return { text: `The magazine is burning! Water on it, or stand well back.`, prio: 3, tone: "bad", key };
  if (p.key === "works") return { text: `Fire up at the works.${help}`, prio: 2, tone: "bad", key };
  if (p.key === "house" || p.key === "gallery") return { text: `Fire in the yard.${help}`, prio: 2, tone: "bad", key };
  return { text: `The ${p.what} is on fire.${help}`, prio: 2, tone: "bad", key };
}

function theirFire(p: { key: string; what: string }, key: string): FireNews {
  if (p.key === "gate") return { text: "Their gate is burning. That will save us knocking.", prio: 2, tone: "good", key };
  if (p.key === "keep") return { text: "Their keep is alight. Watch the banner.", prio: 2, tone: "good", key };
  if (p.what === "magazine") return { text: "That is their powder store alight. This will be loud.", prio: 3, tone: "good", key };
  if (p.key === "works") return { text: "Their works are smoking.", prio: 1, tone: "good", key };
  if (p.key === "house") return { text: "Their houses have caught.", prio: 1, tone: "good", key };
  if (p.key === "gallery") return { text: "She has caught. Give the wind a moment.", prio: 2, tone: "good", key };
  return { text: `Their ${p.what} is burning.`, prio: 1, tone: "good", key };
}
