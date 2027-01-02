// The AI player (phase 2 M5): a castle commanded by the same inputs a player
// sends, judged by the same rules. It reads the match (as you read the field
// from your walls and the overview), and every tick its gunner turns the gun
// it rides, fires and learns from where its shots land, while every few
// seconds its steward builds and buys by its plan, sets its barracks, gives
// orders and works the repair switches. It draws from its own seeded stream,
// so a match against it replays from its seed and your inputs.

import { AI_LEVELS, type AiLevel, type AiName, type AiStep } from "@keepfall/content";
import { hashString, Rng } from "@keepfall/core";
import type { Match, MatchInput } from "@keepfall/rules";
import { Engineer } from "./engineer";
import { Gunner } from "./gunner";
import { LineHand, Prey } from "./linehand";
import { Steward } from "./steward";
import { Tutor } from "./tutor";

export class AiPlayer {
  readonly level: AiLevel;
  readonly gunner: Gunner;
  /** Phase 5: whoever serves its trebuchet and its catapults, if it has any. */
  readonly engineer: Engineer;
  /** 5.5: whoever serves its harpoon (null: it has none). */
  readonly line: LineHand | null;
  readonly steward: Steward;
  private nextLook: number;
  private tutor: Tutor | null;

  constructor(
    private m: Match,
    readonly team: number,
    readonly difficulty: AiName,
    seed: number,
    /** For tools: a build plan to follow instead of the level's own. */
    opts?: { plan?: AiStep[]; /** For tools: fields merged over the level (a Knight that does not mark: { marks: 0 }). */ level?: Partial<AiLevel> },
  ) {
    this.level = opts?.level ? { ...AI_LEVELS[difficulty], ...opts.level } : AI_LEVELS[difficulty];
    const rng = new Rng((hashString(`ai:${team}`) ^ seed) >>> 0);
    const send = (tick: number, input: MatchInput) => this.m.queue(tick, team, input);
    this.tutor = difficulty === "tutor" ? new Tutor(m, team) : null;
    const stage = this.tutor ? () => this.tutor!.stage : null;
    const stream = (name: string) => new Rng((hashString(`${name}:${team}`) ^ seed) >>> 0);
    this.gunner = new Gunner(m, team, this.level, rng, send, stage, stream("cut"), stream("organ"), stream("fire"), stream("veil"), stream("cart"), stream("hill"), stream("rope"));
    this.engineer = new Engineer(m, team, this.level, stream("engine"), send, () => this.gunner.riding >= 0);
    const harpoon = LineHand.engineOf(m, team);
    this.line = harpoon ? new LineHand(m, team, harpoon, this.level, stream("line"), send, () => this.engineer.at, (emp) => this.gunner.hurtBy.get(emp)) : null;
    // One pair of hands: while they are at a machine the guns wait, and while they are at the harpoon everything does.
    const hauls = this.line ? () => this.line!.at : null;
    this.gunner.busy = () => this.engineer.at || hauls?.() === true;
    this.gunner.hauls = this.engineer.waits = hauls;
    if (this.line) {
      const line = this.line;
      this.gunner.slot = (e) => line.slot(e);
      this.gunner.atGate = () => line.mark?.prey === Prey.Gate;
      this.gunner.roped = (giant) => line.has(giant);
      this.gunner.rope = () => m.world.mounts.up(line.e.id);
      line.nails = (giant) => this.gunner.nails(giant);
    }
    this.steward = new Steward(m, team, difficulty, this.level, rng, send, stage, opts?.plan);
    // Its first look comes a moment into the match, staggered by team.
    this.nextLook = 30 + team * 7;
  }

  /**
   * M6: the tutor's stage (the guided first match), for the page: 0 asleep, then
   * higher as it wakes (TUTOR in @keepfall/content); -1 for any other AI.
   */
  get stage(): number {
    return this.tutor ? this.tutor.stage : -1;
  }

  /** Once a tick, before the match steps: read the field and send inputs for this tick. */
  step() {
    const m = this.m;
    if (m.result) return;
    const tick = m.tick;
    this.tutor?.update(tick);
    this.gunner.step(tick);
    this.engineer.step(tick);
    if (!this.tutor || this.tutor.stage >= 2) this.line?.step(tick);
    if (tick >= this.nextLook) {
      this.steward.look(tick);
      this.nextLook = tick + this.level.plan;
    }
  }
}
