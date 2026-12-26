// The giant's trial (phase 5, 5.4): how he walks, what brings him down, what he falls on, how long a wall holds him, whom he
// treads on and what he costs. Prints a table of each; name the ones you want (road hits gunner throw fall wall keep men pikes cost twice), or none for all; after keep, the keep of one castle (square cairn hold).
// npx rolldown packages/sim/scripts/giant-trial.ts --format esm --platform node -o node_modules/.scratch/giant-trial.mjs && node node_modules/.scratch/giant-trial.mjs road
import RD from "@dimforge/rapier3d-deterministic-compat";
import { BRIDGES, buildLayout, GAME_LAYOUT, GIANT_PARTS, layoutFor, Limb, MID_Z, routeAt, WEAPONS } from "@keepfall/content";
import { hashBytes, Rng } from "@keepfall/core";
import { Giant, GiantMode, Minions, MinionState, SandboxSim, Terrain, type Point, type Rapier } from "@keepfall/sim";

await RD.init();
const R = RD as unknown as Rapier;
const layout = buildLayout(1, GAME_LAYOUT);
const asked = process.argv.slice(2), wants = (name: string) => !asked.length || asked.includes(name);
const secs = (ticks: number) => (ticks < 0 ? "never" : `${(ticks / 60).toFixed(0)} s`);

/** A tick of a battle with giants in it: what the sandbox will do itself. Which men they got. */
function tick(sim: SandboxSim, giants: readonly Giant[]): number {
  let men = 0;
  for (const g of giants) g.before();
  sim.step();
  for (const g of giants) {
    for (const [slot, handle] of sim.castle.foreign) {
      const part = g.own.get(handle), ball = sim.castle.balls[slot];
      if (part === undefined || !ball.alive) continue;
      const on = g.struck(part, { x: ball.vx, y: ball.vy, z: ball.vz }, ball.body.linvel(), ball.body.mass(), ball.body.translation());
      ball.body.setLinvel(on, true);
    }
    g.after();
    men += g.sweep(sim.minions, sim.tick).length;
  }
  return men;
}
const stand = (sim: SandboxSim, x: number, z: number, yaw: number, bit = 0x0020) => new Giant(R, sim.castle.world, sim.terrain, x, z, yaw, sim.castle, bit);
/** How many pieces of the castles no longer stand. */
const gone = (sim: SandboxSim) => layout.stones.reduce((n, s) => n + (sim.castle.dynamic[s.id] ? 1 : 0), 0);

if (wants("road")) {
  console.log("\nHe walks: the road, down the bank, through the shallow beside the bridge, up again and on; some of them over craters");
  for (let seed = 0; seed < 8; seed++) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 }), ground = new Terrain(R, world), rng = new Rng(900 + seed), pits = seed < 4 ? 0 : 8;
    world.timestep = 1 / 60;
    world.numSolverIterations = 4;
    const name = seed % 4 < 2 ? "centre" : "left", bridge = BRIDGES.find((b) => b.name === name)!, x = bridge.x + (seed % 2 ? 1 : -1) * (bridge.width / 2 + 3.4);
    const on = (u: number): Point => ({ x: routeAt(name, u)[0], z: MID_Z + u });
    const way: Point[] = [on(30), on(20), on(13), { x, z: bridge.z + 8.5 }, { x, z: bridge.z - 8.5 }, on(-13), on(-20), on(-30), { ...on(-38), yaw: Math.PI }];
    for (let i = 0; i < pits; i++) {
      const u = rng.range(14, 34) * (i % 2 ? 1 : -1), at = on(u);
      ground.crater(at.x + rng.range(-3, 3), at.z, rng.range(1.6, 2.6), rng.range(0.4, 0.8));
    }
    ground.rebuild();
    const g = new Giant(R, world, ground, on(40).x, on(40).z, Math.PI);
    g.walk(way);
    let t = 0, far = 0, last = g.middle;
    for (; t < 9000 && g.mode === GiantMode.Up && !(t > 200 && !g.walking && !g.route.length); t++) {
      g.before();
      world.step();
      g.after();
      if (t % 30) continue;
      if (t) far += Math.hypot(g.middle.x - last.x, g.middle.z - last.z);
      last = g.middle;
    }
    const end = way[way.length - 1];
    console.log(`  ${name.padEnd(6)} ${pits} craters: ${g.mode !== GiantMode.Up ? `fell after ${secs(t)}` : t < 9000 ? `there after ${secs(t)}` : "still on his way"}, ${far.toFixed(0)} m at ${((far * 60) / t).toFixed(2)} m/s, ${Math.hypot(end.x - g.middle.x, end.z - g.middle.z).toFixed(1)} m from where he was sent`);
    world.free();
  }
}

if (wants("hits")) {
  type Kind = "ball" | "chain" | "stone" | "burst" | "canister";
  const rows: Array<[Kind, string, Limb]> = [["ball", "shin", Limb.ShinL], ["ball", "foot", Limb.FootR], ["ball", "thigh", Limb.ThighR], ["ball", "hips", Limb.Pelvis], ["ball", "chest", Limb.Chest], ["ball", "upper arm", Limb.UpperArmL], ["ball", "forearm", Limb.LowerArmR], ["ball", "head", Limb.Head], ["chain", "shin", Limb.ShinL], ["stone", "chest", Limb.Chest], ["stone", "thigh", Limb.ThighL], ["burst", "at his feet", Limb.FootL], ["canister", "chest", Limb.Chest]];
  const arms = { ball: { w: WEAPONS.longGun, speed: 98, n: 1 }, chain: { w: WEAPONS.chainShot, speed: 72, n: 2 }, stone: { w: WEAPONS.trebuchet, speed: 40, n: 1 }, canister: { w: WEAPONS.swivel, speed: 62, n: 12 }, burst: { w: WEAPONS.mortar, speed: 0, n: 0 } };
  const NAMES = ["", "on his knee", "dead", "dead"];
  /** Walking on flat ground he is shot at that part every `every` ticks, `shots` times at most. After how many he falls (0: never), and what the first one did. */
  const shoot = (seed: number, kind: Kind, part: Limb, shots: number, every: number) => {
    const world = new R.World({ x: 0, y: -9.81, z: 0 }), events = new R.EventQueue(true), rng = new Rng(500 + seed), balls: Array<{ body: ReturnType<typeof world.createRigidBody>; handle: number; v: { x: number; y: number; z: number }; spent: boolean }> = [];
    world.timestep = 1 / 60;
    world.numSolverIterations = 4;
    world.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0).setFriction(0.85));
    const g = new Giant(R, world, { heightAt: () => 0 }, 0, 0, 0), first = 420 + Math.floor(rng.range(0, 90)), { w, speed, n } = arms[kind];
    g.walk([{ x: 0, z: 400 }]);
    let fired = 0, one = "";
    for (let t = 0; t < first + shots * every && g.mode < GiantMode.Dead; t++) {
      if (t === first + fired * every && fired < shots) {
        fired++;
        const p = g.bodies[part].translation(), v = g.bodies[part].linvel(), lead = 8 / (speed || 1), spread = kind === "canister" ? 0.6 : 0.1;
        if (kind === "burst") g.burst(p.x + rng.range(-1.5, 1.5), 0.3, p.z + rng.range(-1.5, 1.5));
        for (let k = 0; k < n; k++) {
          const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x + v.x * lead + rng.range(-spread, spread) + (kind === "chain" ? k * 2 - 1 : 0), p.y + rng.range(-spread, spread), p.z + v.z * lead + 8).setLinvel(0, 0, -speed).setCcdEnabled(true));
          balls.push({ body, handle: world.createCollider(R.ColliderDesc.ball(w.projectile.radius).setDensity(w.projectile.density).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body).handle, v: { x: 0, y: 0, z: -speed }, spent: false });
        }
      }
      for (const b of balls) if (!b.spent) b.v = b.body.linvel();
      g.before();
      world.step(events);
      events.drainCollisionEvents((a, b, began) => {
        for (const [ball, other] of [[a, b], [b, a]]) {
          const at = balls.find((k) => k.handle === ball && !k.spent), hit = g.own.get(other);
          if (!began || !at || hit === undefined) continue;
          at.spent = true;
          at.body.setLinvel(g.struck(hit, at.v, at.body.linvel(), at.body.mass(), at.body.translation()), true);
        }
      });
      g.after();
      if (t === first + 60) one = NAMES[g.mode] || (g.torn ? "a piece of him comes off, he walks on" : "walks on");
    }
    const dead = g.mode >= GiantMode.Dead ? fired : 0;
    world.free();
    return { dead, one: one || "dead" };
  };
  console.log("\nHe is shot at, walking: what one hit does, and how many it takes, one every four seconds (0: twelve were not enough)");
  for (const [kind, where, part] of rows) {
    const one = new Map<string, number>(), all: number[] = [];
    for (let seed = 0; seed < 5; seed++) {
      const r = shoot(seed, kind, part, 12, 240);
      one.set(r.one, (one.get(r.one) ?? 0) + 1);
      all.push(r.dead);
    }
    console.log(`  ${kind.padEnd(8)} ${where.padEnd(12)} ${[...one].map(([k, n]) => `${n}x ${k}`).join(", ").padEnd(58)} ${all.join(", ")}`);
  }
}

/** A flat field. */
function flat() {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 60;
  world.numSolverIterations = 4;
  world.createCollider(R.ColliderDesc.cuboid(300, 1, 300).setTranslation(0, -1, 0).setFriction(0.85));
  return world;
}

if (wants("gunner")) {
  console.log("\nHe comes on, and long guns are aimed at his shins, at the one or the other: how long he lasts from the first shot, and how many balls it took in his legs");
  for (const [who, every, error] of [["a good gunner", 5, 0.5], ["an ordinary one", 9, 0.9]] as const) {
    const lasts: number[] = [], legs: number[] = [];
    let stumbled = 0;
    for (let seed = 0; seed < 16; seed++) {
      const world = flat(), events = new R.EventQueue(true), rng = new Rng(3000 + seed), g = new Giant(R, world, { heightAt: () => 0 }, 0, 0, 0), first = 300 + Math.floor(rng.range(0, 80)), P = WEAPONS.longGun.projectile;
      const off = () => [0, 0, 0, 0, 0, 0].reduce((n) => n + rng.range(-1, 1), 0) * error * Math.SQRT1_2, balls: Array<{ body: ReturnType<typeof world.createRigidBody>; handle: number; v: { x: number; y: number; z: number }; spent: boolean }> = [];
      g.walk([{ x: 0, z: 600 }]);
      let hits = 0, t = 0, struck = 0;
      for (; t < 60 * 240 && g.mode < GiantMode.Dead; t++) {
        if (t >= first && (t - first) % (every * 60) === 0) {
          const p = g.bodies[rng.next() < 0.5 ? Limb.ShinL : Limb.ShinR].translation();
          const body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x + off(), Math.max(0.25, Math.max(p.y, 1) + off()), p.z + (g.way.z * 12) / 98 + 12).setLinvel(0, 0, -98).setCcdEnabled(true));
          balls.push({ body, handle: world.createCollider(R.ColliderDesc.ball(P.radius).setDensity(P.density).setActiveEvents(R.ActiveEvents.COLLISION_EVENTS), body).handle, v: { x: 0, y: 0, z: -98 }, spent: false });
        }
        for (const b of balls) if (!b.spent) b.v = b.body.linvel();
        g.before();
        world.step(events);
        events.drainCollisionEvents((a, b, began) => {
          for (const [ball, other] of [[a, b], [b, a]]) {
            const at = balls.find((k) => k.handle === ball && !k.spent), hit = g.own.get(other);
            if (!began || !at || hit === undefined) continue;
            at.spent = true;
            struck = t;
            if (hit >= Limb.ThighL) hits++;
            at.body.setLinvel(g.struck(hit, at.v, at.body.linvel(), at.body.mass(), at.body.translation()), true);
          }
        });
        g.after();
      }
      if (struck < t - 2) stumbled++;
      lasts.push(Math.round((t - first) / 60));
      legs.push(hits);
      world.free();
    }
    console.log(`  ${who}, a ball every ${every} s, ${error} m of error: ${[...lasts].sort((a, b) => a - b).join(" ")} s, ${(lasts.reduce((a, b) => a + b) / 16).toFixed(0)} on the mean; balls in his legs ${legs.join(" ")}; ${stumbled} of 16 fell by losing their balance`);
  }
}

if (wants("throw")) {
  console.log("\nHe throws, ten stones at each aim: where they come down on flat ground, how far apart (standard deviation), and does he stand");
  for (const [v, up] of [[22, 42], [20, 50], [17, 35], [24, 45]]) {
    const world = flat(), g = new Giant(R, world, { heightAt: () => 0 }, 0, 0, 0), falls: Array<[number, number]> = [], a = (up * Math.PI) / 180;
    let last = 0, gap = 0;
    for (let t = 0; t < 12000 && falls.length < 10 && g.mode === GiantMode.Up; t++) {
      if (t > 60) g.load();
      if (g.ready) g.hurl(0, v * Math.sin(a), v * Math.cos(a));
      g.before();
      if (g.thrown) {
        const { x, y, z, vx, vy, vz } = g.thrown, fly = (vy + Math.sqrt(vy * vy + 2 * 9.81 * y)) / 9.81;
        falls.push([x + vx * fly, z + vz * fly]);
        gap = Math.max(gap, last ? t - last : 0);
        last = t;
      }
      world.step();
      g.after();
    }
    const mean = [0, 1].map((k) => falls.reduce((n, f) => n + f[k], 0) / falls.length), apart = [0, 1].map((k) => Math.sqrt(falls.reduce((n, f) => n + (f[k] - mean[k]) ** 2, 0) / falls.length));
    console.log(`  ${v} m/s at ${up} degrees: ${falls.length} thrown, ${mean[1].toFixed(1)} m on the mean, ${apart[0].toFixed(1)} m across and ${apart[1].toFixed(1)} m along; at most ${(gap / 60).toFixed(1)} s between two; he is ${["up", "on his knee", "dead", "dead"][g.mode]}`);
    world.free();
  }
}

if (wants("fall")) {
  console.log("\nHe falls against the front wall, from so far off, shoved over: how many pieces it costs (a long gun's ball through it: some 168)");
  for (const off of [3, 4, 5, 6, 7]) {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), g = stand(sim, 6.5, -16 - off, 0);
    for (let t = 0; t < 60; t++) tick(sim, [g]);
    const before = gone(sim);
    g.die();
    g.bodies[Limb.Chest].applyImpulse({ x: 0, y: 0, z: 26000 }, true);
    for (let t = 0; t < 300; t++) tick(sim, [g]);
    console.log(`  ${off} m: ${gone(sim) - before} pieces`);
  }
}

if (wants("wall")) {
  console.log("\nHe takes the front wall apart and goes through");
  for (const x of [6.5, -6.5, 5.5]) {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), g = stand(sim, x, -24, 0), half = 0.9;
    g.breach(x, -16, 0, [{ x, z: -12.5 }]);
    const open = () => layout.stones.every((s) => {
      if (s.castle !== 0 || sim.castle.shattered[s.id]) return true;
      const p = sim.castle.dynamic[s.id] ? sim.castle.bodies[s.id].translation() : s;
      return Math.abs(p.x - x) > half + s.hx - 0.1 || p.z > -13.9 || p.z < -16.1 || p.y + s.hy < 1.6;
    });
    let began = -1, man = -1, his = -1, t = 0;
    for (; t < 9000 && g.mode < GiantMode.Dead && (t < 60 || g.middle.z < -13); t++) {
      tick(sim, [g]);
      if (began < 0 && g.pulled) began = t;
      if (man < 0 && began >= 0 && t % 30 === 0 && open()) man = t;
      if (his < 0 && began >= 0 && !g.job) his = t;
    }
    const since = (a: number) => (a < 0 ? "never" : secs(a - began));
    console.log(`  at x ${x}: ${g.pulled} pieces by hand; a way for a man after ${since(man)}, for himself after ${since(his)}; ${g.mode >= GiantMode.Dead ? `fell after ${since(t)}` : g.middle.z >= -13 ? `through after ${since(t)}` : "not through"}`);
  }
}

if (wants("keep")) {
  console.log("\nHe takes the foot of a keep away from the yard, in three bites side by side");
  const forts = [["square", -1, 3.3], ["cairn", -0.6, 3], ["hold", -1, 3.3]] as const, one = forts.filter(([name]) => asked.includes(name));
  for (const [fort, face, aside] of one.length ? one : forts) {
    const castle = layoutFor([fort, "square"]), sim = new SandboxSim(R, castle, { seed: 3, minions: 0 }), g = stand(sim, 0, -9, 0), keep = castle.stones.filter((s) => s.castle === 0 && (s.part === "keep" || s.part === "storey")), bites = [0, -aside, aside], said: string[] = [];
    const stands = () => keep.reduce((n, s) => n + (sim.castle.dynamic[s.id] ? 0 : 1), 0), banner = () => sim.castle.bodies[castle.bannerIds[0]].translation().y;
    let t = 0, down = -1;
    for (; t < 24000 && g.mode < GiantMode.Dead && (down < 0 || t < down + 300); t++) {
      if (!g.job && !g.walking && bites.length) {
        if (g.pulled) said.push(`${secs(t)}: ${g.pulled} pulled, ${stands()} of ${keep.length} stand`);
        g.breach(bites.shift()!, face, 0);
      }
      tick(sim, [g]);
      if (down < 0 && t % 30 === 0 && banner() < 15) down = t;
      if (!g.job && !bites.length && !g.walking && t > 600) break;
    }
    console.log(`  ${fort}: ${said.join("; ")}; at the end ${secs(t)}, ${g.pulled} pulled, ${stands()} of ${keep.length} stand, its banner ${down < 0 ? "still flies" : `is down after ${secs(down)}`}; he is ${["up", "on his knee", "dead", "dead"][g.mode]}`);
  }
}

if (wants("pikes")) {
  console.log("\nEight men with pikes round his feet; those he has not got close in again every two seconds");
  for (let seed = 0; seed < 6; seed++) {
    const world = new R.World({ x: 0, y: -9.81, z: 0 }), ground = new Terrain(R, world), men = new Minions(R, world, ground), rng = new Rng(70 + seed), g = new Giant(R, world, ground, 0, -36, rng.range(-3, 3));
    world.timestep = 1 / 60;
    world.numSolverIterations = 4;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * 2 * Math.PI + rng.range(-0.2, 0.2), r = rng.range(1.9, 2.5), x = Math.cos(a) * r, z = -36 + Math.sin(a) * r;
      men.spawn(1, x, z, x, z, x, z, true);
    }
    const upright = () => men.list.filter((m) => m.state === MinionState.Upright), knees: string[] = [];
    let t = 0, mode: GiantMode = GiantMode.Up;
    for (; t < 3600 && g.mode < GiantMode.Dead && upright().length; t++) {
      g.before();
      world.step();
      g.after();
      g.sweep(men, t, 0);
      if (g.mode !== mode && g.mode === GiantMode.Kneel) knees.push(secs(t));
      mode = g.mode;
      if (t % 120 !== 119) continue;
      for (const m of upright()) {
        const feet = [Limb.FootL, Limb.FootR].map((k) => g.bodies[k].translation()).map((f) => ({ f, d: Math.hypot(f.x - m.x, f.z - m.z) })).sort((a, b) => a.d - b.d), { f, d } = feet[0];
        if (d < 1.7) continue;
        m.x += ((f.x - m.x) / d) * (d - 1.5);
        m.z += ((f.z - m.z) / d) * (d - 1.5);
      }
    }
    console.log(`  ${knees.length ? `on his knee after ${knees.join(", ")}` : "never on his knee"}; after ${secs(t)} he is ${["up", "on his knee", "dead", "dead"][g.mode]}, ${8 - upright().length} of them are down`);
    world.free();
  }
}

if (wants("men")) {
  console.log("\nHe walks through a company of 48, and falls on one");
  for (const falls of [false, true]) {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), z0 = -40;
    for (let i = 0; i < 48; i++) {
      const x = -4 + (i % 8) * 1.1, z = z0 + Math.floor(i / 8) * 1.2;
      sim.minions.spawn(1, x, z, x, z, x, z, true);
    }
    const g = stand(sim, 0, z0 - (falls ? 2 : 8), 0);
    if (!falls) g.walk([{ x: 0, z: z0 + 16 }]);
    let got = 0;
    for (let t = 0; t < (falls ? 300 : 1200); t++) {
      if (falls && t === 60) {
        g.die();
        g.bodies[Limb.Chest].applyImpulse({ x: 0, y: 0, z: 26000 }, true);
      }
      got += tick(sim, [g]);
    }
    console.log(`  ${falls ? "falling" : "walking"}: ${got} of 48 (${sim.minions.list.filter((m) => m.state === MinionState.Upright).length} still on their feet); he is ${["up", "on his knee", "dead", "dead"][g.mode]}`);
  }
}

if (wants("cost")) {
  console.log("\nWhat he costs a tick (ms: the fastest tenth and the middle of 400)");
  const set = (n: number, what: "walks" | "wall" | "dead") => {
    const sim = new SandboxSim(R, layout, { seed: 3, minions: 0 }), giants: Giant[] = [];
    for (let i = 0; i < n; i++) {
      const g = stand(sim, i ? -6.5 : 6.5, what === "walks" ? -60 : -22, 0, 0x0020 << i);
      if (what === "walks") g.walk([{ x: g.middle.x, z: -20 }]);
      if (what === "wall") g.breach(i ? -6.5 : 6.5, -16, 0);
      giants.push(g);
    }
    for (let t = 0; t < (what === "wall" ? 900 : what === "dead" ? 400 : 120); t++) {
      if (what === "dead" && t === 60) for (const g of giants) g.die();
      tick(sim, giants);
    }
    return { sim, giants };
  };
  const alone = (n: number, dead: boolean) => {
    const world = new R.World({ x: 0, y: -9.81, z: 0 }), ground = new Terrain(R, world), giants: Giant[] = [], ms: number[] = [];
    world.timestep = 1 / 60;
    world.numSolverIterations = 4;
    for (let i = 0; i < n; i++) giants.push(new Giant(R, world, ground, i * 12, -30, Math.PI, null, 0x0020 << i));
    for (const g of giants) g.walk([{ x: g.middle.x, z: -100 }]);
    for (let t = 0; t < 900; t++) {
      if (dead && t === 60) for (const g of giants) g.die();
      const t0 = performance.now();
      for (const g of giants) g.before();
      world.step();
      for (const g of giants) g.after();
      if (t >= 400) ms.push(performance.now() - t0);
    }
    ms.sort((a, b) => a - b);
    return `${ms[50].toFixed(2)} / ${ms[250].toFixed(2)}`;
  };
  console.log(`  alone on the bare field: nobody ${alone(0, false)}, one walks ${alone(1, false)}, two ${alone(2, false)}, four ${alone(4, false)}; one lies dead ${alone(1, true)}`);
  // The same battle with him and without, a tick of the one and a tick of the other: the machine's other work weighs on both.
  for (const what of ["walks", "wall", "dead"] as const)
    for (const n of [1, 2]) {
      const without = set(0, what), him = set(n, what), a: number[] = [], b: number[] = [];
      for (let t = 0; t < 400; t++) {
        const t0 = performance.now();
        tick(without.sim, without.giants);
        const t1 = performance.now();
        tick(him.sim, him.giants);
        a.push(t1 - t0);
        b.push(performance.now() - t1);
      }
      for (const l of [a, b]) l.sort((x, y) => x - y);
      console.log(`  beside the castle, ${n} ${{ walks: "walking", wall: "at the wall", dead: "lying dead" }[what]}: ${(b[40] - a[40]).toFixed(2)} / ${(b[200] - a[200]).toFixed(2)} more, on ${a[40].toFixed(2)} / ${a[200].toFixed(2)}`);
    }
}

if (wants("twice")) {
  const run = () => {
    const sim = new SandboxSim(R, layout, { seed: 5, minions: 20 }), g = stand(sim, 6.5, -22, 0), out: number[] = [];
    g.breach(6.5, -16, 0);
    for (let t = 0; t < 900; t++) {
      if (t === 700) sim.castle.fire(6.5, 2.2, -40, 0, 0, 98, { radius: 0.22, density: 7200, gravity: 1, blast: 1 });
      tick(sim, [g]);
    }
    g.hashInto(out);
    return `${hashBytes(new Uint8Array(new Float64Array(out).buffer))} ${JSON.stringify(sim.hash())} (${GIANT_PARTS.length} parts, ${g.pulled} pulled, mode ${g.mode})`;
  };
  console.log(`\nThe same battle twice, to the last bit:\n  ${run()}\n  ${run()}`);
}
