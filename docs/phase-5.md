# Phase 5: engines, roads, castles, nations (the plan)

The owner, December 25: "let's scope adding a few things: 1) supply lines to the castle, that opponent can attack, maybe reducing gold income of my castle if attack is successful [...] 2) different castles 3) maybe different countries/races, which will have different weapons 4) to utilise physics a bit more, it would be cool to add weapons like catapults and trebuchets somehow [...] physics is the key aspect of the game. You have full creative freedom, please suggest improvements/changes".

This file is that scope: what each of the four becomes, in what order, what it costs, what was tried already, and what it changes in the plan before it (`docs/phase-3.md`). Nothing here is built. The owner has the word on the order and on the choices under "For the owner".

## The idea in four lines

1. **Every nation is one law of physics.** Powder: things that burst. Weight: things that fall. Rope: things that snap back. Later, water: things that flow. Its castle, its engines and its men all follow from it.
2. **A machine is its parts.** The arm, the box of stones, the rope and the shot are bodies in the physics engine, and what is thrown is what the machine threw. Break a part and it fails the way it would.
3. **Nothing new to manage.** The same day the owner said that building is a bit overwhelming. So a new thing is a machine you aim, a road you already have, or a choice before the battle; never another list, meter or panel in it. Men, guns or walls stays the whole of running a castle, for every nation.
4. **One at a time, alone first.** Each thing arrives in a siege of its own that teaches it, then in a match.

## Tried already (December 25)

A trebuchet and a catapult made of bodies and joints in the game's own engine (Rapier, 60 steps a second, the solver as the game has it), outside the game. Both work, and both give the same result to the last bit when run again.

**The trebuchet**: an arm of 7 m and 1.75 m on an axle 5 m up, a box of stones hung from the short end, a sling of 6 m at the long one, a stone of one tonne. From pulling the pin to letting go takes 1.3 s. Its joints drift by less than a millimetre; it costs 0.1 ms a step.

| Weight in the box | Throws | | Let go of the sling | Lands | Highest |
| --- | --- | --- | --- | --- | --- |
| 28 t | 88 m | | 0.2 s early | on your own side, 33 m behind | 88 m |
| 36 t | 129 m | | 0.1 s early | 111 m out, nearly straight down | 97 m |
| 40 t | 150 m | | 0.05 s early | 171 m | 82 m |
| 44 t | 169 m | | on time | 191 m | 63 m |
| 48 t | 189 m | | 0.05 s late | 126 m, flat | 23 m |
| 56 t | 233 m | | 0.1 s late | 60 m, into the ground | 18 m |

(The right half is with 48 t.) The castles stand 150 m apart, so this is the range the game needs. A lighter stone goes further (700 kg: 278 m) and a heavier one hits harder but falls short (2 t: 74 m, unless the box is heavier too).

**What it does to a wall**, with the rules balls have today: two tonnes at 44 m/s knocks down 120 pieces of the front wall, goes through and stops 27 m further on, in the yard (the long gun's ball: 168 pieces). At most 75 pieces move at once, well inside the budget of 440. Against the keep's dressed stone it does little with today's numbers (12 pieces against 43): a number to set, since bringing a keep down is what it should be for.

**The catapult**: an arm of 3.4 m driven by a twisted rope (a spring on its hinge), stopped by a beam, with stones lying loose in its cup. Six stones land in a strip 5 to 17 m long and twelve in one of 3 to 8 m, up to 60 m out, by themselves: the scatter is the physics and needs no dice. (That is with two steps of the solver a tick. With one, a cup at full twist is too coarse and the strip grows to 34 m.)

**The castle as data**: 63 files of the game read the one castle's measures (some 260 lines). That is the big job in this plan, and why nations come after castles.

## The milestones

Each ends with a playable build at the game link, and closes as phase 3's do (`docs/phase-3.md`, "Rules for every milestone", which all hold here).

### 5.1 Engines that throw

**Goal.** Two engines where the machine is the toy: a trebuchet you let go of yourself and a catapult that throws a bucketful.

1. **The trebuchet, two presses.** Hold: the box fills, and a scale beside it says how far that weight throws. Let go of the button: the pin is pulled and the arm comes over. Press again: the sling is let go. Early is high and comes down on a roof; late is flat and goes in low; much too early comes down on your own.
2. **It always throws.** Do nothing and the sling slips by itself just after the best moment: flat, and about a fifth short. The second press is what makes a gunner.
3. **Aim help.** Easy: a mark on the arc where letting go gives what the box was loaded for. Hard: none; the arm's creak rises towards it.
4. **What it throws.** One great stone (2 t), which goes on through what it breaks and rolls; or a net of twelve. In sieges, whatever the siege has lying about.
5. **No powder.** It needs none, so it goes on when the mill is down, and there is nothing in it to blow up.
6. **Your own wall is its ammunition.** Rubble the masons carry off goes on its heap. What they knock off your castle goes back to theirs.
7. **It breaks by parts.** The arm is timber; the box hangs on ropes, and with those cut it drops through its own frame; it takes a crew of four to wind it up (22 s, half as fast with two). Hit while it swings it still throws, wherever that is.
8. **The catapult.** Hold to wind the rope, let go to loose. 8 s. A bucket of stones for men on the road and on ladders, one stone for timber, a fire pot. Past the red the rope frays: three shots overwound and it snaps (20 s for a new one). It kicks, so every shot moves it a hand's breadth off its lay and the crew shoves it back: fire again before they have, and you fire from where it stands.
9. **Where.** On the range, and in a third road of five sieges, on open ground before your own gate: Old Patience (the trebuchet), The Bucket (the catapult), Their Own Stones (a yard full of rubble and no other ammunition), then the sieges that open 5.2 and 5.3.
10. **Online.** The second press is an input like any other. It reaches the match some ticks late, so the match remembers where the stone was on each of the last thirty ticks and lets it go from where the gunner saw it.

Data and code: `packages/content/src/engines.ts` (both machines, their shots, their parts); `packages/sim/src/engines.ts` (the machines in a small physics world of their own, two steps a tick, made with the match and at rest until they throw; a stone let go is handed to the match's world with its place and speed, a hit on a machine is handed the other way; state hashed). So a box of forty tonnes never shares a solver with the masonry; `aim.ts` keeps working for turning them. AI: weight from a table by range, the moment with an error by level (a Squire 60 ms, a Knight 30, a Warlord 12). Tests: the table above within 2%; the same throw twice; a cut rope; a press 10 ticks late online lands where a press on time does.

### 5.2 The pay road

**Goal.** Gold comes by road, on wagons that can be hit, robbed and guarded, and the three roads finally mean three things.

1. **The road.** Each castle's pay road comes in from the valley's edge on its own left, along its own bank of the stream, past the end of its left bridge, to its gate: some 120 m in plain sight, 55 to 90 m from its own wall and 60 to 95 from the other. It is the mirror image for the enemy, so his is on your right.
2. **So a road is a plan.** Left: guard your own pay. Right: go for his. Centre: his gate. No new order, no new button: the waves' roads have been there all along.
3. **The wagon.** A cart, two oxen, a driver and what is on it, every 45 s. The keep earns 2 gold a second instead of 5; a wagon brings 130 when it comes through the gate. Together it is what a castle earns today.
4. **It is a thing.** Hit, it breaks up and what it carried rolls away; a near miss tips it over; the oxen bolt. Every fourth carries powder.
5. **Robbed, not only lost.** Men who reach a wagon turn it round and take it home over the bridge: 130 for them. It is still a cart on a road, and your guns still bear on it. Rather nobody's than theirs.
6. **What is late is not lost.** A wagon does not set out while the enemy stands on its road or before the gate; up to three wait and come in together. (T8: the side that is behind needs a way back, and a starved castle has none.)
7. **What you do about it.** Send a wave left. Lay a smoke shell on the road. Range the stretch by their bridge and fire on the mark when the bell rings.
8. **On the page:** a small cart on the map, a bell when one sets out, and what the sergeant says. That is all.

Data and code: `packages/content/src/road.ts` (the road's line, times, loads); `packages/sim/src/wagons.ts` (a cart is a kit in the layout, moved along its line, let go when hit, as 3.10 meant engines to go); income in `packages/rules/src/economy.ts`; a dip and a bank along the road in `map.ts`. AI: from a Knight up the gunner leads a wagon in the open; the steward sends a wave right when it is behind, and left when it has lost two running. Measure: gold lost by road 15% to 30% of what was sent; T8 up from 2 in 12; matches decided before 6:00 not up. First as a siege: The Pay Wagon (stop three of five before they are home).

### 5.3 Castles

**Goal.** A castle is data, and there is more than one.

1. **`buildFort(spec)`**: runs of wall, square and round towers, a keep, a gatehouse, yards and places. The castle of today becomes "the Square" and must come out stone for stone (a test compares them, so no hash moves). This is rule 1 to 3 of 3.12, brought forward.
2. **The enemy's first.** A siege needs only a castle that stands and falls: no plots, no purse. So the marches and today's siege get new castles before any match does, and the day's siege can be a different one each day.
3. **What each one asks of you:**

| Castle | Its physics | How it falls |
| --- | --- | --- |
| The Square (now) | Flat walls, brick on timber | A breach low down, then the keep's foot |
| The Mound | Round towers and a round keep on a hill 8 m high: flat shot glances off, the foot is out of sight | From above, or dig the hill out from under it: shells already cut ground |
| The Timber Hold | Palisade on an earth bank, a great oak tower | Fire, and it is back up in a minute |
| The Star | Low and thick, faced with earth that swallows a ball | Plunging shot and men; there is hardly a keep to fell |
| The River Castle | Stands on piers in the stream | Knock out the piers (needs 3.7's water to do more) |

4. **Then for players**: gun places, plots, the household's posts, the masons' yard and the roads' ends read from the castle, not from constants. After this a match may have two different castles.

Data and code: `packages/content/src/forts/`; the 63 files. The Mound's hill goes into the ground's height by castle. Budget: 5,000 pieces a castle, as now. AI: aims by the castle's own list of what holds it up. Measure: each castle against the Square, 50% within 7 points.

### 5.4 Graniteborn, the nation of weight

**Goal.** The first match between two different sides.

1. **The Mound** is their castle, laid out round two trebuchets.
2. **Their guns:** the trebuchet (two), the catapult, a boulder run (a great stone let roll down the hill along a road, steered by where you tip it), and a drop from the wall (stones and beams on whoever stands under it).
3. **No powder at all:** no mill, no magazine, nothing to blow up. Slow, heavy, hard to stop.
4. **Their men:** haulers (more in a company, weaker), a ram crew in place of sappers.
5. **The same three words**, with lists of their own (`PURSE`). The same orders, the same keys.
6. **Choosing:** one row of shields before a battle. The sergeant for that nation is somebody else.

A change to the spec (SPEC section 10): there the Graniteborn are stone giants. The game has become a painted, human, slightly dry sort of place since, and its giants should be the engines: a trebuchet with a name is a better giant than a giant. For the owner and Kat to say.

Measure: Ashwright against Graniteborn 45% to 55% at every level, 60 matches; both endings on both sides.

### 5.5 The nation of rope

Springs, sinew and timber: the Timber Hold; catapults, a bolt thrower that pins what it hits, and the harpoon (3.11's, with its rope that pulls pieces out of a wall); quick, light, and everything it has burns. A name to be found with Kat. Then water (the Tidebound of `docs/plan.md`), when the stream can flow.

### 5.6 The gunners' duel (small; can go anywhere, first if wanted)

Two castles, the guns, five minutes, nothing else: no gold, no waves, no building. First banner down wins; then turn about. Against the AI or a friend. It is the shortest way to the physics, it is where each new engine is worth the most, and it answers "overwhelming" by leaving everything out. The rules for it exist as data (a siege can already switch off barracks, gold and masons); it needs an AI that only shoots, and a line on the title page.

## Order

| | Milestone | Why there | Size (fire and smoke took a day each) |
| --- | --- | --- | --- |
| 5.1 | Engines that throw | The most physics for the least risk: it touches no match | about a day |
| 5.6 | The gunners' duel | With two new engines to play it with | half a day |
| 5.2 | The pay road | The biggest change to how a match thinks | about a day |
| 5.3 | Castles | Groundwork for nations; new castles on the roads at once | two days |
| 5.4 | Graniteborn | Needs 5.1 and 5.3 | a day and a half |
| 5.5 | The nation of rope | Needs 5.4 to have shown the way | a day and a half |

## What this changes in the plan before it

| In `docs/phase-3.md` | Now |
| --- | --- |
| 3.7's mud and water | Wait. Water comes back with the River Castle. |
| 3.8 The day | Kept, after 5.2: night and fog are worth more with a pay road to raid. |
| 3.9 Quarries, villages, a sluice, stances | Dropped for the pay road, which does the same work (a reason to hold ground) with nothing to look after. Banks and mines stay as ideas. |
| 3.10 Nerve and engines | Nerve kept (matches still snowball). The ram goes to the Graniteborn; riders are the obvious wagon raiders, and come if 5.2 wants them. |
| 3.11 The harpoon, the rocket rack | The harpoon goes to the nation of rope. Rockets wait. |
| 3.12 Forts as data | Brought forward as 5.3. |
| 3.13 Two seats | As it was, after this. |

## For the owner

- **Nations: people with great engines, or giants and magic?** The plan says people. SPEC section 10 said giants.
- **The order**: engines first, as above, or the pay road first?
- **Do both sides always have a pay road**, or is it a switch for longer matches? The plan says always.

## Status

Not started. The two trial machines are described above; they were scripts, not game code.
