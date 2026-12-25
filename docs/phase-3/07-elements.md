# 3.7 Elements

## Goal

A small chemistry that the whole field obeys: fire that runs through timber with the wind, smoke that drifts and hides, water that backs up behind a dam, mud, and hard ground a ball skips along. A few rules that multiply into stories nobody scripted.

## Why

The wind today only pushes shots. Timber, water and ground are scenery. Each element below gives an old part of the game a new job: the wind decides where a fire goes, the stream decides which road is open, the ground decides whether a ball goes through one man or ten, and smoke is the defender's first real tool.

## Rules

Numbers live in a new `ELEMENTS` in `packages/content`. Each element is a grid or a per-piece state of whole numbers, updated on fixed ticks in a fixed order, with its own Rng stream where it needs one. Build in this order; each part can ship on its own.

### Part A: fire

1. **What burns.** Every piece of timber: keep floors, gate leaves, bridges, the frames and roofs of buildings, the bell's frame, the crane, the mast, the spotter's tower, ladders. Plaster burns at half the rate. Stone and iron do not.
2. **What lights it.**
   - **Hot shot**: a long gun round heated in a working Foundry's furnace (2 charges more, 2 s more to load). It lights the timber it strikes and any within 1.5 m of where it stops.
   - **Fire shell**: a mortar round (10 charges) that bursts into flame: timber within 3 m is lit, and it does no harm to stone.
   - A powder burst (a shell, a keg, a magazine) lights timber within half its reach, one piece in two.
3. **How it burns.** A lit piece burns for 20 to 40 s by its size, then fails and leaves the world as ash; what it carried falls by the support check. So floors burn out from under a banner, a gate burns open, a bridge burns through.
4. **How it spreads.** Four times a second, each burning piece heats the timber it touches (the neighbour lists the layout already has) and timber within 2 m downwind. A piece lights when its heat passes its limit. A stronger wind carries it further.
5. **Men and fire.** A man who touches a burning piece goes down (a new cause, Fire). The nav grid treats burning pieces as blocked, so a burning gate stops both sides until it is ash.
6. **Fighting it.** While anything in their castle burns, masons leave their work and carry water: each douses the hottest piece in reach every 2 s. A new building, the **cistern** (140 gold), doubles their rate and gives water with the well's rope cut. Setting a fire is therefore also a way to stop repairs.
7. **Rain** (3.8) halves how fast fire spreads and how easily it lights.

### Part B: smoke

8. **A grid** of 4 m cells over the valley and both castles holds how thick the smoke is in each (0 to 255).
9. **What makes it.** Fires, all the time they burn. Every burst, once. Every gun that fires, a puff at its muzzle. A **smoke shell** (a mortar round, 6 charges) makes thick smoke where it lands for 30 s.
10. **How it moves.** Six times a second it is carried downwind by the wind's speed, spreads a little, and thins (half gone in about 10 s once its source stops).
11. **What it does to the rules.** A gun nobody mans cannot lay on a man it sees through 8 m or more of thick smoke; a musketeer cannot either. The AI's hand loses what it had learned about a target it can no longer see.
12. **What it does to you.** The page draws the same grid as a volume, so you see less through it; the landing marker, the last shot's trail, the mortar's ring and the mason's eye are hidden where the smoke is thick. Marks (3.2) still work: fire for effect goes where the mark is. Your own gun's smoke hangs before your sight in still air and clears with the wind.
13. **Every tier draws the same thickness** (rule 8 of `docs/phase-3.md`).

### Part C: hard ground and mud

14. **Skipping.** A round shot that meets the ground at under 12 degrees does not stop:
    - on hard ground (the roads, dry turf) it keeps 60% of its speed and leaves at the angle it came, up to three times;
    - on water it keeps half, once;
    - in mud it buries itself.
    A ball down the length of a road goes through a whole column; today it stops at its first bounce or rolls.
15. **Wet ground.** A grid of 2 m cells holds how wet the ground is. Rain wets everything; craters near the stream's level fill; feet churn wet ground to mud. In mud men walk at 0.6 of their pace and wheels (3.10) at 0.4.

### Part D: water

16. **The stream has a level** along its course. Rubble, wreckage and the fallen lying in its channel block a share of it (the nav grid already counts bodies above the waterline as a crossing).
17. **Behind a block the water rises** until it tops it. Ground below the new level floods: shallow water is waded at half pace, deep water is not crossed.
18. **Below a block the bed drains**, and where it is dry men cross anywhere.
19. The first map's low ground is given in its data so that a dam at the centre bridge floods the approach to one flank bridge and dries the bed beside the other. Both sides can read it and both can cause it.

## Ammunition

A gun's rounds are chosen with one key (X, if free) and shown on its card: long gun: round shot, hot shot (with a Foundry); mortar: shell, fire shell, smoke shell (with a working Powder Mill). The fire input carries the round.

## Data and code

- `packages/sim`: `fire.ts` (per piece: heat, burning, fuel; reads the layout's neighbours and the stone grid), `smoke.ts`, `ground.ts` (wetness, mud, the skip in the ball's ground contact, written as the glance off stone is), `water.ts` (the stream as a row of sections). All hashed. New events for the page: a piece lit, a piece burnt out. Bump `RULES_VERSION`.
- `packages/rules`: rounds in the fire input and its powder; smoke in `gunnery` and musketeers' sight; the cistern; masons' water duty in `works.ts`. Bump `MATCH_RULES_VERSION`.
- The frame gains the smoke grid (about 3 KiB, six times a second), the wetness grid when it changes, the water level by section.
- Cost: a few hundred timber pieces, a grid of about 3,200 cells and one of about 12,800, a row of sections. Small beside the physics.

## The AI

- It fights fire by the same automatic rule as a player's masons.
- From a Knight up: hot shot at a standing gate and at the keep's upper floors once it has a Foundry; fire shells in its raids on buildings. Never at a bridge its own waves need.
- The Warlord lays smoke on its own gate while its masons rehang it, and fires for effect into its own smoke.
- It reads the water: a wave takes a dry bed when there is one.

## The page

- Fire: flames, embers that drift with the wind, light on stone and men, char where it has been (track L, round L4).
- Smoke as a volume from the grid; water that spreads; mud in the ground's material.
- The weapon card shows the round; the Controls panel gains a line for each element.
- Sound: fire's roar by its size, hiss under rain, a ball's skip.

## Tests and measures

- A hot shot lights a floor board; the fire spreads downwind faster than up; the board fails and the banner drops a floor.
- Masons douse a small fire; a large one outruns them without a cistern.
- Smoke moves with the wind; a gun nobody mans holds fire through it; every tier hides the same.
- A ball skips three times down a dry road and fells a column; the same shot in mud stops.
- Rubble in the channel raises the level upstream and dries the bed below.
- Observatory: banners down by fire, by shells, by toppling (T2 across the ways a keep falls); fires in a match; roads closed by water and for how long.

## Dead ends to hunt

- Every bridge burnt and no gang able to relay one (3.2's gangs must work on burnt decks too).
- A fire that never goes out (it must run out of fuel).
- A castle wholly hidden in its own smoke for minutes.
- A flood that shuts every road at once: the first map's data must leave one way.

## Try

Heat shot and burn the enemy's gate open. Lay smoke on your own breach and watch their guns fall silent. Send a ball skipping down the centre road through a wave. Bring a bridge down into the stream and watch the far road flood.

## For the owner

- Should the valley's brush and woods burn too (a fire across the field)? The spec leaves the field out: only built timber burns.

## Status

Part A (fire) and rule 14 (a ball that skips) are built (December 24; version 33, on `main`), with a second road of sieges that teach them. Part B (smoke) is built (December 25) on `claude/keepfall-smoke`, from `main` at version 33, with a siege of its own on that road. Rule 15 (mud) and part D (water) are not started: each can ship on its own, as the spec says.

### Part A, fire

**What was built.**

- Content: `elements.ts` (what burns, how fast, how the wind carries it, water, the two other rounds, the skip), `gallery.ts` (an oak hoarding along a castle's front wall, 80 pieces, there only when a siege asks for it), `dry.ts` (the second road).
- Sim: `fire.ts` (class `Fire`: heat, blaze and fuel for every piece of timber, whole numbers stepped four times a second in id order, neighbours worked out once from the layout; burning pitch and hot balls as "spots" on the ground). A lit piece burns for 20 to 40 s by its size and leaves the world as ash; what it held up falls by the support check. Hashed, in the frame (a row for each burning piece) and in new events (lit, a rush of fire, ash, a bucket, doused, a skip). `sandbox.ts`: hot shot lodges in timber and lights it, a fire shell bursts into flame and leaves pitch lying about for 12 s, and a round shot that meets hard ground at under 12 degrees skips.
- Rules: the fire input carries the round (0 its own, 1 the other), and anything else is refused. Hot shot needs a working foundry and takes two charges and two seconds more; a box that cannot pay for the heat fires cold iron. A fire shell needs a working powder mill and costs what a shell costs. Goals "burn" and "kills", honours "unburnt" and "ball".
- Masons leave their work and carry water while anything of theirs burns, each to the hottest piece it can reach; the magazine before anything else; to a keep's floors the buckets go up by hand from its door.
- A burning piece that falls goes on burning, and fallen timber catches from what burns beside it: a heap goes the way of the house. (So a siege of burning cannot be shot into a dead end: what is knocked down still counts once it is lit.)
- The AI: from a Knight up it loads hot shot for a keep's upper floors once the wall before them is open and it has a foundry, and fire shells for its raids on buildings and masons (the spec also has hot shot at a standing gate: left out, see the observatory below), and holds its own waves back from a burning gate. A level may also have a habit of `arson` (0 for all of them; Dame Ember's is 0.8): a fire shell on a house of yours before anything else, the same house until it is burnt.
- The page: flames, embers, smoke and light by how hard each piece burns, char that stays and glows (`render/fire.ts`, `fireLogic.ts`); a flame on a gun's badge that has another round to hand, R to change it (on a phone a tap on the gun you are at); a gauge for what has burnt and what is alight; fire on the map; fire's roar, a hiss, a ball's skip; feats Bonfire and Beacon.

**The second road, the dry year** (`packages/content/src/dry.ts`; it opens once the first is walked, on a sheet of its own):

| | Siege | Light | New | Order |
|---|---|---|---|---|
| IX | The Timber Yard | harvest | hot shot | Burn forty-five of his timbers |
| X | Ninepins | high summer | the ball that skips | Knock down seventy of his men |
| XI | The Chandlery | moonlight | the fire shell | Burn seventy timbers in her yard |
| XII | The Open Meadow | dawn | the smoke shell (part B) | Get your men into her courtyard |
| XIII | Rook's Hearth (in version 33: The Red Dame) | red dusk, then rain | fire, coming the other way | Topple her keep or storm her courtyard |

**Where it differs from the spec.**

- Rule 2: an ordinary burst lights timber within half its reach one piece in three (a shell) or two in three (a keg, a magazine), and never a keep's floors, the mast on its roof, or a bridge. So a plain shell never burns a keep down by accident, and a bridge that a shell has cut is still there for a gang to mend (3.2's gang tests found that). Hot shot and fire shells light all of these.
- Rule 4: fire also climbs (1.6 times the heat to timber above, 0.35 to timber below).
- Rule 6: no cistern yet. Masons with buckets hold a small fire and lose to a large one without it; it is worth building when smoke and water come.
- Rule 14: a ball leaves at about half the angle it came in at and keeps 70% of its speed (the spec has the same angle and 60%), up to three times, so that it stays at the height of a man; once on water at half its speed. It keeps 74% of its speed through a man, so a low ball goes through a file.
- A gun's round is changed with R, not X (X watches the last blow again). Shift+R is the spin; where a battle has no other rounds R still spins.
- Rule 7: rain halves the heat timber gathers. When it rains is a siege's data (`rain`, the second it begins; Dame Ember's comes at 7:40); an ordinary match has none until 3.8.

**The observatory** (`elements3`, the quick run on version 33, played after it was shipped; the 3.6 column is `household-final`):

| Target | 3.6 | Fire | Pass |
| --- | --- | --- | --- |
| T1 Length | median 10.2 min; 75% between 6 and 16 | median 8.9 min; 67%; none by time | FAIL |
| T2 Endings | felled 67%, floors 8%, storm 25% | felled 17%, floors 25%, storm 58% | FAIL (storms are to be 25% to 50%) |
| T4 Skill | Warlord beats Knight 83% | 67% | FAIL |
| T5 Spending | 218.5 s | 145.0 s | FAIL |
| T7 Targets | keep 41% of 1741 | keep 36% of 1403 (floors 23%, cut 13%) | PASS |
| T8 Comebacks | 2 of 12 | 2 of 12 | FAIL |
| T9 Stones moving | p99 498 | p99 495 | PASS |

Of fire itself: pieces that caught a castle, 9 at the median (most 58), one of them burnt away (most 46); 3.1 fire shells and 0.5 hot shots a castle; a magazine blew in 46% of matches (75% in 3.6); a tower or a keep fell in 88%. No keep came down by fire alone, and no gate burnt: in every match one was shot open first (0:17 at the median). Twelve more Knight mirrors (`ab33`, seeds 13 to 24) ended six and six, so 13 of 24 by storm. What part B's hunt for the reason found: below.

**The dead-end hunt** (seeds 21 and 22, Knight against Knight and Warlord against Knight, twelve minutes each, with fire's own hunts: a fire that never goes out, nothing left to burn with an order to burn, every bridge burnt with nobody to relay one): none of fire's hunts fired; the kinds that did are older (gold that piles up late, masons with nothing to do, soldiers standing). The last two were taken up with part B.

### Part B, smoke

**What was built.**

- Content: `SMOKE_GRID` and `SMOKE` in `elements.ts` (what makes it, how it drifts, spreads and thins, what it takes to hide a man, the shell); a mortar's third round (`ROUNDS`); the siege "The Open Meadow" (`dry.ts`), the dry year's fourth of five.
- Sim: `smoke.ts` (class `Smoke`: 48 by 67 cells of 4 m, whole numbers, stepped six times a second in a fixed order; the wind carries a share of each cell to its lee neighbours, so none is made or lost on the way; half of it is gone in 11 s). It comes from every muzzle and burst, from what burns lower than 14 m, from a smoke shell's pot for 28 s, and from the stones of a tower or a keep that go to dust as it comes down. Along with how thick a cell is goes how much of that is soot. Hashed; in the frame, two bytes a cell.
- Rules: a gun nobody rides does not lay on a man it cannot see (`Smoke.hides`), and neither does a musketeer; the fire input's round goes to 2, and anything else is refused. A smoke shell costs four charges less than a shell and five seconds less to load, and needs a working powder mill.
- The AI: from a Knight up (a Knight one wave in three, a Warlord two in three) it makes up its mind when its wave is 60 m from your gate, keeps its mortar loaded for it for 8 s at most (a mortar that waited longer cost it more shells than the smoke was worth), and lays the shell a little up the wind of its men once they come under your guns. A Warlord also covers his gate while it is hung again with you before it. A shot that comes down in smoke teaches its hand nothing, and it does not shell a crowd it cannot see unless the ground is marked.
- The page: the same cells drawn as one volume (`render/smokeField.ts`: a ray walked through them in 14 to 40 steps by tier, the same thickness at every one), with billows, the light of the hour, its own shade, a shadow on the ground and firelight from below; the fall of a tower raises a bank of dust the colour of its stone. A puff on the mortar's badge; a puff across the badge of a gun of ours whose crew cannot see; smoke on the map; the sergeant says when it hides our men, theirs, or the field from our crews; a pot's hiss.
- The Open Meadow (XII): Lady Pryce's gate has been off its hinges for years and nobody has got near enough to mention it. Three swivels that miss little (`keen` 2) look over open grass, a company goes in every 24 s, and there is one gun of ours: a mortar loaded with smoke.

**Where it differs from the spec.**

- Rule 11: not "8 m of thick smoke" but what lies along the whole line of sight, thin smoke counting next to nothing (`smokeVeil`): a wisp hides nobody, and a bank seen end on hides sooner than across.
- Rule 12: the landing marker and the last shot's trail go behind it. The mortar's own aiming line stays: with it hidden there was nothing left to aim by after the first shell.
- R goes round a gun's rounds (the mortar has three).
- Two sources the spec does not have: dust, and fires only as high as their smoke comes down to the field.

**How the battles ended, and three rules that came of it.** With smoke in the world the first quick runs ended nearly every Knight mirror in the courtyard, and most of the keeps that used to topple stood. The hunt for the reason, in the order it went:

- Not the smoke. With both castles' smoke and fire shells switched off, four mirrors of five still ended by storm; and without smoke shells the smoke of guns and bursts never once hid a man from a gun in half an hour of play (the same matches, stone for stone, with `SMOKE.blind` out of reach).
- Not the stones. A perfect gunner fells the same keep in the same time as before smoke (`siege.ts cut`, seeds 1 to 3), and as many shots a minute land on a keep's foot and its top as on version 32.
- The armies. Until now a good part of every winning army stood about: on stones that had settled under it, before a heap it could not get over, behind bridges nobody relaid. Mending that (below) sent it all to the enemy's gate, and it got through before the keep could fall.

So an ordinary match asks for **30 s in the courtyard** (`MATCH.hold`; a siege of the march still asks for 20): a castle with no men left still shells its own yard every 12 s, which is one good shell in 20 s and two or three in 30. The count **goes back while the defenders are the more** (`STORM.back`), where it used to stand still. And there is **the sally** (`SALLY`): with eight of the enemy or more standing where a castle's waves form up, and its gate open, its waves form up inside, in ranks behind the gate, and go out together once there are more of them than of those before it (at once on Push). Eight men at a time walking out of a gate into sixty was no fight. The sergeant says when ours form up and when they go out, and tells you when theirs are standing in their yard, where a shell would find them all at home (`apps/game/src/march/sallyWatch.ts`).

**The observatory** (`smoke5`: twelve Knight mirrors and eight of the twelve uneven pairs on the final rules; put together from three part runs, on two cores):

| Target | Fire (version 33) | Smoke, before the three rules | Smoke, final | Pass |
| --- | --- | --- | --- | --- |
| T1 Length | median 8.9 min; 67% between 6 and 16 | 8.0 min; 58% | 9.6 min; 58%; none by time | FAIL |
| T2 Endings | felled 17%, floors 25%, storm 58% | felled 0%, floors 17%, storm 83% | **felled 42%, floors 17%, storm 42%** | PASS, for the first time |
| T4 Skill | Warlord beats Knight 67% | 58% | 75% (of 8) | PASS |
| T5 Spending | 145.0 s | 223.0 s | 260.0 s | FAIL |
| T7 Targets | keep 36% of 1403 | keep 39% of 1617 | keep 46% of 1541 (floors 29%, cut 17%) | PASS |
| T8 Comebacks | 2 of 12 | 4 of 12 | 2 of 12 | FAIL |
| T9 Stones moving | p99 495 | p99 443 | p99 486 | PASS |

For scale: version 32's rules on seeds 1 to 18 ended 6 of 18 mirrors by storm, version 33's on seeds 1 to 24 13 of 24. Of smoke itself: about one shell in a hundred is laid to cover a wave; pieces that caught a castle, 11 at the median; no fire at a gate that was not open already. A step costs what it did (5.94 ms at the mean against 6.02 on version 33, the same match in both).

**The dead-end hunt** (seed 21, Knight against Knight, and seed 22, Warlord against Knight, twelve minutes each, before the last three rules): none of smoke's hunts fired (a road hidden for two minutes on end, a crew blind for one); roads were hidden 0 to 1% of the time; no man stood stuck. What did fire is older: gold that piles up late, towers near falling, guns waiting for their masonry. A third on the final rules (seed 23, Knight against Knight, to 12:00) flagged a signal mast nobody had put back in two minutes, and behind that stood a mason who walked on the spot: see below. The hunt watches for that now.

**Found on the way, all of it older than smoke, and mended:**

- Masons spent 11 to 22% of their time standing: walled into a tower they had built up round themselves, on the roof of a house put up under them, or sent to a place inside a wall. They keep a ladder now (14 m, in their own castle), work from beside a ruin, and take another job where nobody can get near one: 0%.
- And some of them walked without getting anywhere, which no count of idle men had shown: on the edge of a heap the cells beside a man, a step he cannot take away, pulled his way back over the edge, his own cell's way took him off it again, and he rocked there for as long as the heap stood (one of a Knight's four masons from 2:40 to the end of the look, 15% of that castle's mason time). A way in a castle never points against a man's own cell's any more (`LocalFields.steer`): 0% in the same two matches. The boys had a rule of their own against it since 3.3; now it holds for masons, defenders and ranks as well.
- With every mason at work a keep cut at its foot was whole again before it fell: one of its stones takes a mason twice as long as any other (`REPAIR.layKeep`).
- A man on a stone that settled deeper than a step stood there for good. He lets himself down (2.2 m).
- A bridge gang walked straight, stuck at the first heap, and waited for an enemy marooned on a stump of the bridge; at the cap on men no new wave made another. Two armies of 96 looked at each other for fourteen minutes in one match. Gangs find their way and carry planks, give a bridge up after 90 s, and are called from the men who stand waiting.
- The AI drew its fire and smoke from the same numbers in every match; it draws them from the match's seed now.

**Versions and pins.** Sim `RULES_VERSION` 20, `MATCH_RULES_VERSION` 16, `NET_VERSION` 13, game version 34. Every pinned hash was taken again but the lab's.

**Checks.** The suites (sim 167, rules 104, AI 52, the page 467, the rest unchanged and green), Chromium equal to Node on every pin, two pages playing each other in step with both sergeants spending gold, and the page walked from the title to a phone's screen (`march-check.mjs`, its new smoke and purse parts with it). By software only: smoke through WebGPU at Medium. Not checked: a real graphics card, a real phone, WebGPU at High.

**To hear from the owner:** can you follow your men into the smoke and still know what happens to them? Is a smoke shell worth a shell? Is 30 s in the courtyard long enough to be saved, and not too long to win?
