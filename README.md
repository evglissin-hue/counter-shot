# Keepfall (working title)

A physics-heavy 3D castle game for the browser. You aim siege guns in first person at castles of real masonry: down four roads of short sieges, at a new castle every day, or in a full match against an AI or a friend with gold, buildings, repairs, three roads full of men and now and then a giant.

![The title page: the valley drawn as an engraving behind the words](docs/img/title.jpg)

![At the long gun: one line at the top, your guns along the bottom](docs/img/field.jpg)

![The Timber Yard: hot shot, an oak gallery and a dry wind](docs/img/fire.jpg)

![The war table: a surveyor's map of the valley, your companies' road marked in red](docs/img/table.jpg)

![A picture taken in the game: The Long Winter, saved as a hand coloured plate](docs/img/plate.jpg)

Keepfall is a working title; the repo keeps the name counter-shot until the final name is chosen.

## What is in it

- **The march:** twenty-three sieges down four roads, each with its own lord, light, order and three seals to earn. Each teaches one thing, so the first road is also the way in.
- **Fire:** hot shot and fire shells light timber, the wind carries it along a wall and across a yard, gates burn open, floors char and fall, masons run with buckets. And a cannonball laid low skips along the road through a file of men.
- **Smoke:** it hangs over the field, drifts with the wind and hides men from the guns, yours and theirs. The mortar has a shell that makes a wall of it, and the enemy covers his own waves with it.
- **Today's siege:** one a day, drawn from the date and the same for everybody; the fewest shots win.
- **A duel:** four guns each and five minutes, no gold, no companies and nobody to mend anything. The first banner down has lost. Against the AI or a friend.
- **Skirmish, a friend, the range:** a full match against an AI at three levels, in the light you choose or as the day turns; the same match (or a duel) against a friend online in lockstep; and every gun with nobody shooting back.
- **One thing at a time:** at the guns you see the valley, your guns and one line; everything about running a castle is at the war table (Tab). Sergeant Tallow tells you the rest, one line at a time.
- **A painted valley:** leaves, turf, clouds and smoke drawn as strokes, castles with ivy and their lords' arms on the walls, in eight lights from first light to deep winter; all of it made by code at load, without an image file.
- **Pictures and films:** stop a battle and take a picture from anywhere in the valley, painted, engraved or hand coloured, saved as a plate from the game's own book; a battle's best moments come as a film, and any battle saves as a replay.
- **Siege guns you lay by eye:** long gun, mortar, chain shot and swivel gun. No line in the air: round shot falls, the wind has a hold on it, and the gun jumps when it fires. The sight has a mark for each distance, with arms as wide as what the wind does by there, and a streamer that says how it blows; how far off the thing is you judge. Miss, look where it fell, correct. (The line is in the settings for whoever wants it.)
- **Engines that throw:** a trebuchet and a catapult made of an arm, a rope and a box of stones in the physics engine, not of numbers. Fill the box, pull the pin, and let go of the sling yourself as the stone comes over. What the other side throws at you lands in your yard, and you may throw it back.
- **Two nations:** the Ashwright have the guns, good crews and a great engine; the Graniteborn come in crowds, half as many men again for less gold, and they bring giants. Pick yours and theirs for a skirmish; against a friend each picks his own.
- **Giants:** eight metres of old mossy stone, fifteen bodies and fourteen joints with muscles in the physics engine, not an animation. A ball in the leg puts him on his knee, the third time that leg is gone, and he comes down like a tower on whoever is under him. Left alone he takes your wall apart by hand, walks in and throws your own yard at your keep. One of yours will carry you on his shoulder: he picks up a boulder, and you say where and how hard.
- **Three castles that fall three ways:** brick, where any ball makes a hole and holes add up; great rough stones, where one blow only cracks and the next in the same place brings down as much as a house; whole trees, which a ball goes straight through and which burn.
- **Pay wagons, and one hill with one great gun on it:** gold comes by road, on ox carts you can see, hit and rob: both castles' down the same side of the valley, each on its own bank of the stream. Across from it, half way between the castles, stands a hill with a gun on it that throws two tonnes of stone once a minute. It is whoever's men stand up there, turned to face the other side, and it changes hands. They call the wind from up there as well, and the marks on your sight lean with it. So one road is the gold, one is his gate and one is the great gun, and you have men for one of them at a time.
- **Blood:** a cannonball takes off what it goes through, by physics, and the painted valley keeps the stains for the rest of the battle. A setting turns it down or off.
- **A castle that runs on three words:** men, guns or walls. You say which, and Sergeant Tallow spends the gold on it: barracks, mills, a foundry and better guns, masons, repairs. You never have more than five guns to look after, and the fifth is the great one on the hill. Until you say where the men go he sees to that too. Orders for the waves (advance, hold or push, down the left, centre or right road) stay with you, and whoever would rather buy everything by hand can, in the settings.
- **A deterministic simulation:** the same match gives the same result in Node and in the browser, bit for bit. That is what makes lockstep play, replays and AI against AI test matches possible.
- **An observatory for balance:** batches of AI matches that search for dominant build orders and price every building, gun and upgrade by win rate.

## Run it

```bash
npm install
npm run game:dev   # then open the address it prints
```

The game is made for laptops (keyboard and mouse); it can be played on a phone too (drag to aim). Add `#siege=toll` (or `ford`, `powder`, `gate`, `brothers`, `winter`, `quoin`, `keepfall`, `timber`, `ninepins`, `chandler`, `meadow`, `ember`, `patience`, `bucket`, `stones`, `pay`, `seat`, `logs`, `cairn`, `knock`, `boulder`, `tall`), `#practice`, `#duel`, `#versus` or `#versus=warlord` to the address to skip the menu; `#net=local` plays a friend between two tabs, `#touch` shows a phone's controls, `#webgl` and `#low` force the renderer and the quality.

## How it is built

The code is written by AI coding agents working from the owner's spec and playtest notes, in a build and review loop: a master agent plans and reviews, executor agents build, then automated hunts and play rounds run before each pull request. See "Build and review loop" in `docs/handoff.md`.

## Where things are

- `SPEC.md`: the game spec (draft 0.19). `docs/phase-5.md`: engines that throw, pay by road, castles, nations and giants, the newest work. `docs/phase-3/07-elements.md`: fire and smoke. `docs/phase-4.md`: the march, the painted world and the dry year: what they are, why, what was measured and what to ask the owner. `docs/plan.md`: decisions and findings. `docs/phase-1.md`: the Sandbox plan and its status. `docs/phase-2.md`: the plan for a full match versus the AI, its decisions and status. `docs/handoff.md`: a brief for the next session.
- `docs/phase-3.md`: the plan for what is built next (the parts of a match made to depend on each other): the targets, the order, the rules for every milestone. `docs/phase-3/`: a spec for each milestone (`01-observatory.md` to `13-two-seats.md`) and each track on the page (`show.md`: the kill cam, replays and the film; `steward.md`: orders typed and spoken; `look.md`: the visual rounds, with `minimap-mock.svg` as the minimap's target). `docs/future.md`: ideas kept for later and what was dropped.
- `packages/`: DOM-free, deterministic code. `core` (maths, Rng, hashing), `content` (castles with the sturdy match keep, the valley map, weapons, the economy, buildings and guns, pikemen, sappers, musketeers and waves, repairs, the garrison, storming and ladders, the AI's levels and build plans, as data), `sim` (the Rapier simulation: masonry, bridges, buildings, projectiles, wind, terrain, minions, the nav grid, flow fields, the army, masons and repairs, ladders, gunnery, guns on their masonry, the chain shot's whirling chain), `rules` (the match: teams, gold, the clock, plots and buildings, guns and upgrades, barracks, orders, guns nobody rides, the garrison, repairs, storming, sudden death, surrender, who has won), `ai` (the AI castle: a player in the sim that sends the same inputs you do).
- `apps/game`: the game page. `src/march/`: the pages (title, road, a siege's order, how it ended), all that shows at the guns, the sergeant's words, the hints, today's siege. `src/render/`: the renderer (eight lights, weather, the painted sheets and what is made of them, the engraver, the minions' procedural rig). `src/sim.worker.ts` runs the match, the AI or the lockstep. The war table, the build menu, the household, replays, the film, sound and music are beside them. Parts of the old HUD and the guided match's coach still run unseen.
- `lab/`: the device test page (physics budget, graphics tiers, determinism hash).

## Commands

```bash
npm install
npm run check          # boundaries, types, Node determinism tests
npm run game:dev       # the game page (#siege=toll, #practice, #versus or #versus=warlord in the address skips the menu; #net=local plays a friend between two tabs)
npm run lab:dev        # the lab
npm run game:build     # writes apps/game/dist: index.html and assets/ (that is the page; publish both)
npm run check:browser  # headless Chromium replays the session and the four scripted matches (keep, waves, estate, AI against AI) and must match Node
node tools/game-shots.mjs  # screenshots of every camera view into tools/.shots/ (slow: software rendering)
node tools/wave-shots.mjs  # a match on the real clock: waves forming up, meeting, fighting, at the gates
node tools/estate-shots.mjs  # M3: buildings on the Practice range, then a match: a mill rising, the build wheel, sappers and musketeers
node tools/online-check.mjs  # M5: two headless pages play each other through the lobby (lockstep must hold), then Versus AI
node tools/march-check.mjs  # phase 4: the page walked the way a player does (title, road, a siege to its last page, the second road and a yard burnt down, a smoke shell on the meadow, the third road and a great stone thrown by hand, today's siege, a duel, a skirmish with the purse, the ledger and the war table, a siege watched again, a phone both ways up): ok or FAIL a step; only=march,dry,smoke,lean,today,duel,skirmish,replay,phone picks parts
node tools/anim-shots.mjs  # contact sheets of the minions' animation on the renderer test page (gait, turning, fights, musket reload, sapper, climbing, a fall); --bench=200 times them
node tools/guns-shots.mjs  # the mortar's spotter and charge ring, a chain shot silencing a gun, a tower gun falling with its masonry
npx rolldown packages/ai/scripts/dead-ends.ts --format esm --platform node -o node_modules/.scratch/dead-ends.mjs && node node_modules/.scratch/dead-ends.mjs enemy=knight player=knight seed=21  # the dead-end hunt: an AI match that flags guns stuck out, slots that cannot be bought, idle gunners, hoarded gold
npx rolldown packages/ai/scripts/army-hunt.ts --format esm --platform node -o node_modules/.scratch/army-hunt.mjs && node node_modules/.scratch/army-hunt.mjs [only=advance,hold,push,route,sealed,stuck,keg,musket,targets,ladder]  # the army hunts: scripted scenarios (orders obeyed, men not stuck, sealed courtyards, kegs, muskets, targets, ladders), thresholds in the table at its top; exits 1 if flagged (the dead-end hunt above also watches the army in its AI match)
npx rolldown packages/ai/scripts/guided.ts --format esm --platform node -o node_modules/.scratch/guided.mjs && node node_modules/.scratch/guided.mjs player=newcomer seed=31  # M6: a guided match with a stand-in player (idle, newcomer, waves, squire): the tutor's stages and the result
npx rolldown packages/ai/scripts/march.ts --format esm --platform node -o node_modules/.scratch/march.mjs && node node_modules/.scratch/march.mjs siege=toll who=hand seeds=1-3  # phase 4: a siege of the march fought by a stand-in hand (or who=knight, an AI in your place); days=20810-20813 plays today's siege for those days
npm run observe:quick  # 3.1: the observatory's quick run (24 AI matches in worker threads, one JSON line each into tools/.observatory/<run>/matches.jsonl; started again, a run skips the matches it has)
npm run observe:openings -- run=name seeds=1-4 gens=3 pop=6 keep=3 secs=N jobs=N seed=1  # 3.1: search for dominant build orders (mutate, score against the stock Knight plan from both castles, keep the best); writes openings.json and says whether T6 holds
npm run observe:prices -- run=name seeds=1-4 items=mill,heavyShot secs=N jobs=N  # 3.1: win rate per 100 gold for every building, gun and upgrade (the stock Knight plan with and without it); writes prices.json
node tools/observatory-plans.mjs --self-check  # plan validation checks (the lists come from the content source)
node tools/observatory.mjs pairs=warlord:knight seeds=1-12 swap=1 secs=300 jobs=4 run=mine variants=variants.json  # a custom matrix; presets: quick, review (the design review's 15), side (400 Knight mirrors)
node node_modules/.scratch/observe.mjs seed=11 sides=knight,knight secs=120 tuning='{"WEAPONS.mortar.reload":600}'  # one match to one JSON line (bundle packages/ai/scripts/observe.ts with rolldown first)
```

`tools/observatory-report.mjs <run dir>` turns an observatory run (`matches.jsonl` and friends) into `report.html`, `summary.json` and `summary.md` against the phase 3 targets; `tools/fixtures/observatory/` is a synthetic run to try it on (`node tools/observatory-report.mjs tools/fixtures/observatory`).
