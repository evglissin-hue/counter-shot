# Phase 5: blood and the eye, engines, roads, castles, nations (the plan)

The owner, December 25: "let's scope adding a few things: 1) supply lines to the castle, that opponent can attack, maybe reducing gold income of my castle if attack is successful [...] 2) different castles 3) maybe different countries/races, which will have different weapons 4) to utilise physics a bit more, it would be cool to add weapons like catapults and trebuchets somehow [...] physics is the key aspect of the game. You have full creative freedom, please suggest improvements/changes".

This file is that scope: what each of the four becomes, in what order, what it costs, what was tried already, and what it changes in the plan before it (`docs/phase-3.md`). What is built is under "Status".

## What the owner answered (December 25)

He read the scope the same afternoon, tried the trebuchet as a sketch, and said:

- "Love the supply lines idea: that covers left lane nicely and makes it make sense. What could the other lane (right one) be interesting for?" The answer, agreed: **a hill with a gun on it** (5.2).
- "As for trebuchet, it is a great idea how you suggested it, just a little hard to aim in your example." So: a slower swing, a wider moment to let go in, and a line that shows how far the weight throws (5.1).
- "Otoh cannon and even mortar are too easy to aim, so there's not that much skill involved." So: **the drawn shot goes**, and with it the flat flight that made it needless (5.0).
- "1) one nation focused more on shooting 2) another nation focused more on units, maybe including some BIG ones." So: the Ashwright are the shooters and get the trebuchet; the Graniteborn are the army, **with giants** (5.4). This turns round what the scope had proposed (people with great engines rather than giants).
- "Btw game has to include gore/blood, we didn't have it until now" (5.0).
- "Nice, agreed on all your suggestions! Let's do it!" and "yeah merge everything as we go": each finished and checked version goes to `main` and to the game link without asking again.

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

### 5.0 Blood, and laying by eye (built, version 35)

**Goal.** A hit is felt, and a hit is earned.

1. **What a blow takes off is physics.** A round shot takes off what it goes through, a chain cuts every man at the height it passes, a shell close by takes him apart: the joints of the falling body break and the pieces roll where they roll (`packages/content/src/wounds.ts`, `Minion.torn`, `EventKind.Torn`). It is the same in every setting and on both screens.
2. **What is seen of it is paint.** Drops that fly the way the blow went and leave a stain where each lands, spurts from what is broken, pools under the still, splashes on walls that run, coats and faces that wear it, turf that soaks it up. Fresh it is red, in two minutes brown, and it stays for the battle. "Blood: all of it, a little, none" in the settings; with less than all of it bodies are drawn whole.
3. **A word about it, not a meter.** A sound, four dry lines from the sergeant once a battle each, and the butcher's bill on the end page.
4. **Round shot falls.** Twice as fast as it did (`gravity: 2`), and the wind has twice the hold on it. Before, everything from 30 to 150 m lay within a degree of the cross, so there was nothing to judge with the line or without it. Now taking the keep for the gate puts the ball two and a half metres high.
5. **The sight is real.** The cross is a hundred metres on the long gun, and each mark is where the ball has fallen to at 75, 125, 150 and 175, for that gun as it is armed. The mortar's distances are on its meter; the ring on the ground is gone. Where your last shot fell stays marked until the next: that is what you correct from.
6. **The spotter's tower reads the distance off** for whatever is under the cross. That is what it is for now (it used to lengthen the drawn line).
7. **Easier if you want it.** "Where the shot begins" and "the whole flight" are in the settings, as they were.

### 5.1 Engines that throw

**Goal.** Two engines where the machine is the toy: a trebuchet you let go of yourself and a catapult that throws a bucketful.

1. **The trebuchet, two presses.** Hold: the box fills, and a scale beside it says how far that weight throws. Let go of the button: the pin is pulled and the arm comes over. Press again: the sling is let go. Early is high and comes down on a roof; late is flat and goes in low; much too early comes down on your own.
2. **It always throws.** Do nothing and the sling slips by itself just after the best moment: flat, and about a fifth short. The second press is what makes a gunner.
3. **Aim help.** On the ground, a line where that weight throws if it is let go well: the owner found the sketch a little hard. The moment to let go is wide (a quarter of a second either way still hits the castle), and the arm's creak rises towards it. Easy: a mark on the arc as well.
4. **What it throws.** One great stone (2 t), which goes on through what it breaks and rolls; or a net of twelve. In sieges, whatever the siege has lying about.
5. **No powder.** It needs none, so it goes on when the mill is down, and there is nothing in it to blow up.
6. **Your own wall is its ammunition.** Rubble the masons carry off goes on its heap. What they knock off your castle goes back to theirs.
7. **It breaks by parts.** The arm is timber; the box hangs on ropes, and with those cut it drops through its own frame; it takes a crew of four to wind it up (22 s, half as fast with two). Hit while it swings it still throws, wherever that is.
8. **The catapult.** Hold to wind the rope, let go to loose. 8 s. A bucket of stones for men on the road and on ladders, one stone for timber, a fire pot. Past the red the rope frays: three shots overwound and it snaps (20 s for a new one). It kicks, so every shot moves it a hand's breadth off its lay and the crew shoves it back: fire again before they have, and you fire from where it stands.
9. **Where.** On the range, and in a third road of five sieges, on open ground before your own gate: Old Patience (the trebuchet), The Bucket (the catapult), Their Own Stones (a yard full of rubble and no other ammunition), then the sieges that open 5.2 and 5.3.
10. **Online.** The second press is an input like any other. It reaches the match some ticks late, so the match remembers where the stone was on each of the last thirty ticks and lets it go from where the gunner saw it.

Data and code: `packages/content/src/engines.ts` (both machines, their shots, their parts); `packages/sim/src/engines.ts` (the machines in a small physics world of their own, two steps a tick, made with the match and at rest until they throw; a stone let go is handed to the match's world with its place and speed, a hit on a machine is handed the other way; state hashed). So a box of forty tonnes never shares a solver with the masonry; `aim.ts` keeps working for turning them. AI: weight from a table by range, the moment with an error by level (a Squire 60 ms, a Knight 30, a Warlord 12). Tests: the table above within 2%; the same throw twice; a cut rope; a press 10 ticks late online lands where a press on time does.

### 5.2 The pay road and the hill

**Goal.** Gold comes by road, on wagons that can be hit, robbed and guarded; the hill across from it has a gun on it that looks down that road; and the three roads finally mean three things. **Left: what you protect. Right: what you attack from. Centre: his gate.**

1. **The road.** Each castle's pay road comes in from the valley's edge on its own left, along its own bank of the stream, past the end of its left bridge, to its gate: some 120 m in plain sight, 55 to 90 m from its own wall and 60 to 95 from the other. It is the mirror image for the enemy, so his is on your right.
2. **So a road is a plan.** Left: guard your own pay. Right: take the hill, or go for his pay from under it. Centre: his gate. No new order, no new button: the waves' roads have been there all along.
3. **The wagon.** A cart, two oxen, a driver and what is on it, every 45 s. The keep earns 2 gold a second instead of 5; a wagon brings 130 when it comes through the gate. Together it is what a castle earns today.
4. **It is a thing.** Hit, it breaks up and what it carried rolls away; a near miss tips it over; the oxen bolt. Every fourth carries powder.
5. **Robbed, not only lost.** Men who reach a wagon turn it round and take it home over the bridge: 130 for them. It is still a cart on a road, and your guns still bear on it. Rather nobody's than theirs.
6. **What is late is not lost.** A wagon does not set out while the enemy stands on its road or before the gate; up to three wait and come in together. (T8: the side that is behind needs a way back, and a starved castle has none.)
7. **What you do about it.** Send a wave left. Lay a smoke shell on the road. Range the stretch by their bridge and fire on the mark when the bell rings.
8. **The hill.** Each side has a rocky hill on its right, on its own bank, straight across from the other side's pay road and high enough to look down on it. Whoever's men stand on it alone for ten seconds have the gun that is dug in up there: yours to take over like any other, with a view of his wagons from the front and of his castle from the side, where the wall is thin and his guns cannot answer.
9. **It is a hill.** It can be shelled: the crest is boulders, and what is knocked loose rolls down, onto the road if it goes that way. A gun up there can be buried or blown off; it comes back when the men who hold the hill have dug it out (a minute).
10. **Not a second castle.** Nothing is built on it and nobody lives there. A company sent right with nothing else to do climbs it; the crew is two of them.
11. **On the page:** a small cart on the map, a bell when one sets out, a flag on the hill in the colour of whoever has it, and what the sergeant says. That is all.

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

### 5.4 The shooters and the army: Ashwright and Graniteborn

**Goal.** The first match between two different sides, and they are opposites: one wins with its guns, the other with its men.

1. **Ashwright, the shooters** (the side of today): five kinds of gun, the trebuchet among them (their one engine without powder), good crews, dear men. They want you at a distance.
2. **Graniteborn, the army.** Cheap crowds: companies half as big again, at two thirds the price. Few guns (the catapult, a mortar, no long gun). They want to be at your wall.
3. **Giants.** As tall as a curtain wall (8 m), one to a company at most, slow. A giant is a body in the physics engine like any man, only his joints have muscle (motors that hold a pose and walk it), so everything that happens to him happens: shoot his leg and he goes down on a knee; shoot it again and he falls, on whoever is under him; what he falls on breaks. What a round shot takes off a man it takes off a giant in lumps.
4. **What they do.** Walk to the wall and pull it apart with their hands, stone by stone from the top; throw what they pull off; carry a ladder's worth of men on their shoulders. No ladder, no sapper, no ram.
5. **Yours to ride.** Take one over like a gun: he picks up a boulder, and you throw it. That is the Graniteborn's long gun.
6. **The Mound** is their castle.
7. **The same three words**, with lists of their own (`PURSE`). The same orders, the same keys.
8. **Choosing:** one row of shields before a battle. The sergeant for that nation is somebody else.

So SPEC section 10's stone giants come back, as people of a sort: grey, mossy, patient, and easily hurt in the feelings.

To be tried first, outside the game, as the engines were: a ragdoll eight metres tall with motors in its joints that walks at 60 steps a second beside a castle, gives the same result twice, and costs under half a millisecond.

Measure: Ashwright against Graniteborn 45% to 55% at every level, 60 matches; both endings on both sides.

### 5.5 The nation of rope

Springs, sinew and timber: the Timber Hold; catapults, a bolt thrower that pins what it hits, and the harpoon (3.11's, with its rope that pulls pieces out of a wall); quick, light, and everything it has burns. A name to be found with Kat. Then water (the Tidebound of `docs/plan.md`), when the stream can flow.

### 5.6 The gunners' duel (small; can go anywhere, first if wanted)

Two castles, the guns, five minutes, nothing else: no gold, no waves, no building. First banner down wins; then turn about. Against the AI or a friend. It is the shortest way to the physics, it is where each new engine is worth the most, and it answers "overwhelming" by leaving everything out. The rules for it exist as data (a siege can already switch off barracks, gold and masons); it needs an AI that only shoots, and a line on the title page.

### 5.7 Men for hire (small; it came out of measuring 5.4)

**Goal.** Gold never lies about: when everything is built it buys men, again and again, until somebody wins.

1. The last thing in each of the three lists is a hiring: a company as large as a barracks sends, at the gate at once. For the army's nation another giant comes first, while there are fewer than three about.
2. Dearer than the same men from a barracks, and never faster than one every 20 s: a barracks is always the better buy.
3. They come to a barracks. A castle whose barracks are all in ruins hires nobody.
4. Nothing new to learn: the sergeant does it, and says so now and then. By hand it is a row in the ledger; typed, "hire a company".

### 5.8 Fewer guns, walls that give, and a wind to aim in (from the owner's play test of December 28)

**What he said.** "The number of guns right now is a little bit overwhelming. We can have maybe up to 4 or 5 max active guns per castle." "Aiming with the cannon is still sort of extremely easy. It flies exactly where you're aiming it." "I can literally have direct hits, multiple times direct hits with a cannon, and not a single block would fall." "Sometimes after a shot, when you're watching the animation and the flight of the shot or cannonball, you get stuck a bit." "The mechanics of the hill on the right could be made more interesting. So open to ideas there."

1. **Five guns at the most**, all of them different things, and none for sale between nations. Gold makes guns better, not more. The fifth is the hill's: it stands on your rail from the start, dimmed, for as long as it is not yours. And with so few of them, one that fell with its wall comes back.
2. **Every ball that strikes masonry brings some of it down**, wherever it strikes and however often that place has been struck, and a keep takes four tenths less than it did.
3. **A shot goes where the wind lets it.** The wind has a real hold on round shot, the sight says how much, and a gun fired by hand jumps, so that each shot is laid.
4. **The shot camera never stands still**, looks no longer than there is something to see, and gives the gun back to whoever asks.
5. **The hill is worth having for more than its gun**: whoever has it has the wind called for all his guns. What else it might be is for the owner (below).

### 5.9 One hill, one great gun, and battles of about eight minutes (the owner's choice of December 29)

**What he picked.** Of three ways to make more of the hill: "One hill, one huge gun". For the length of a battle: "About 8 minutes".

1. **One hill, half way between the castles** (`HILL` in `packages/content/src/map.ts`), across the valley from the gold. The stream runs under it through a culvert, and each castle has its own way up from its own bank: nobody needs a bridge to get there, and nobody's way lies under the other's guns more than his own does.
2. **The great gun on its top** (`"bombard"`, `GREAT_GUN` in `packages/content/src/road.ts`): two tonnes of stone once a minute at whichever castle does not have the hill. It is the fifth gun on the rail (key 5), dimmed until you have it. Your men up there lay it at the keep by themselves when nobody rides it; ride it, and you choose what it hits. When the hill changes hands it takes 20 s to turn it round, so what is lost with the hill is the shot that was coming. Each stone opens a wall like a gate; a keep's floor only cracks under the first and gives way under the next.
3. **It is taken by standing on it.** Eight seconds with nobody of the other side on the top. The first eight men to come up stay as its garrison; the rest of the company fights on. Whoever waits on top has a little the best of it (`HILL_MEN.uphill`), and baskets of earth keep the splinters off him unless a shell comes down among them (`HILL_MEN.cover`). So a company of twelve throws eight off nearly always, fewer than eight now and then, and one good shell on the top does it alone.
4. **The three roads mean the same to both castles**: one side of the valley is the gold (both pay roads, each on its own bank), the middle is their gate, the other side is the great gun. Seen from the far castle left and right are the other way round, and the page says them so (`ownSide`).
5. **Battles of about eight minutes**: keeps a little sturdier than in version 42 and still less so than before it, and a courtyard is stormed when it has been held for forty seconds (thirty before). Every direct hit still breaks something.
6. **A gun on timber lasts longer**: a ball lower down goes through between the posts. (In version 42 anything that passed within a metre of the frame at any height had it down, and the gate gun, which stands before its own keep, was up for some six seconds at a time.) The rail counts the seconds until a gun is back.

7. **Somebody has to think of it.** Until the captain gives a road himself the sergeant does (`march/lead.ts`): the first company goes up the hill, later ones at the enemy's gate as long as the hill is ours and there are men enough on it. He says so, and he understands "take the hill", "guard the wagons" and "man the great gun".

The wind called for whoever has the hill (5.8) stays.

## Order (agreed)

| | Milestone | Why there | Size (fire and smoke took a day each) |
| --- | --- | --- | --- |
| 5.0 | Blood, and laying by eye | He asked for both, and every gun after is laid this way | built |
| 5.1 | Engines that throw | The most physics for the least risk: it touches no match | built |
| 5.6 | The gunners' duel | With two new engines to play it with | built |
| 5.2 | The pay road and the hill | The biggest change to how a match thinks | built |
| 5.3 | Castles | Groundwork for nations; new castles on the roads at once | built |
| 5.4 | Ashwright and Graniteborn | Needs 5.3, and giants that walk | built |
| 5.7 | Men for hire | What 5.4's matches lacked in their second half | built |
| 5.8 | Fewer guns, walls that give, a wind to aim in | The owner's play test | built |
| 5.9 | One hill, one great gun, eight minutes | He picked them out of 5.8's open questions | built |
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

**Answered on December 29.** The hill: way 1 below, "One hill, one huge gun". The length of a battle: "About 8 minutes", with keeps a little sturdier again, and every direct hit still to break something. Both come with version 43. (He also said to merge version 42 once its tests pass.)

**What the hill is to become** (December 28; he asked for ideas). Measured first: Knight against Knight both sides have their own hill from the first minute on, and it hardly ever changes hands. There are two hills, each on its owner's own way, and the gun on each looks straight down the only road to it: of a company sent to take one, one to three men arrive. So there is little to fight about up there. Three ways out, the first recommended:

1. **One hill, between the castles, with a great bombard on it** that turns either way. Whoever's men stand up there alone for ten seconds has it, and it fires a two tonne stone once a minute at the other castle. Both armies have a reason to go right, and there is a front. The largest of the three: it moves the ground, the roads and the AI's mind.
2. **The trebuchet moves up there** (and the Graniteborn's second catapult): the gun that breaks walls works only while you hold your hill, so the other side has a reason to clear it. Small.
3. **Boulders on the brow** to roll down on the pay road and the bridge under it, three to a match. Small as well, and a toy more than a reason to fight.

(Asked before: people or giants, which first, and whether both sides always have a pay road. Answered: giants for one nation, the order above, and yes.)

## Status

- **5.0 built** (game version 35, December 25). What it was checked with and what was not is in `docs/handoff.md`.
- **5.1 built** (game version 36). What was built, against the spec above:
  - **The machines** are as sketched, only bigger: an arm of 10 m and 2.5 on an axle 7 m up, a sling of 8.5 m, a box of 37 to 70 tonnes, a stone of 2 tonnes. Each throw is a small physics world of its own (`packages/sim/src/engines.ts`, numbers in `packages/content/src/engines.ts`), so a machine at rest costs nothing and seventy tonnes never share a solver with the masonry. The table of what each weight and winding throws (`THROWS`) is measured on the machines, and a test holds them to it.
  - **"A little hard to aim"** (the owner on the sketch): once the stone comes up over the machine the machine's own time runs three times slower until it is let go, so the moment is half a second wide; a needle on a quarter circle shows the way the stone is going; and a white line stands across the field where that weight throws.
  - **What a great stone does.** It goes on through ordinary masonry and takes a ten metre hole with it; loose masonry is swept along; a keep's floor gives way whole under it, one floor to a stone. A tower goes with one good hit, a keep with four to nine decent ones.
  - **The catapult**: eighteen stones in a cup (12 lay too thin on the road), 8 s, 20 to 68 m from a tower's top. A bucket laid well, with the wind and their pace allowed for, knocks down six of a company of twelve.
  - **Their own stones**: where a siege counts them (`SiegeRules.stones`, `HEAP`), what comes to rest on a castle's own bank is rolled to its engine, whoever threw it; what the stream has, it keeps; a crew with none left digs one up in half a minute. What they knock off your castle does not count (a piece of wall is not a two tonne boulder).
  - **An enemy who throws**: `packages/ai/src/engineer.ts`, one for each engine a castle has, with the same eye and hand as the gunner's (`AiLevel`, and `slip`: how far off the moment it lets go).
  - **A third road, "The lean year"** (`packages/content/src/lean.ts`): Old Patience, The Bucket, Their Own Stones. Three sieges, not five: the two that were to open 5.2 and 5.3 come with those. Both engines are on the range as well (keys 5 and 6).
  - **Not built:** the net of twelve stones for the trebuchet, the fire pot and the single stone for the catapult, the rope that frays when overwound and the kick that moves it, parts that break one by one (an engine is knocked out whole, as a gun is, and its crew have it up again in 30 s). Engines are in no ordinary match yet: that comes with the nations (5.4), and the gunners' duel (5.6) can have them.
  - Every castle has nine places now, not eight (the ninth is the ground an engine stands on: `ENGINE_SLOT`), so the enemy's ids are 9 to 17.
- Found on the way: a banner whose floor went stood on the next one like a pencil, fell over, and could roll out through a breach (a keep lost with two floors standing): it stands up now, and leans only with a keep that goes over. The pennants on the towers streamed whichever way their merlon happened to be laid; they go with the wind now, which matters since the wind does.
- **5.6, the gunners' duel, built** (game version 37), out of its order as agreed. It is an ordinary match with everything but the guns switched off, as options (`duelOptions` in `packages/rules/src/duel.ts`, its numbers in `packages/content/src/duel.ts`), so replays, films, lockstep and the hash check came for nothing. Against the spec above:
  - Four guns a side: a long gun over the gate, the mortar, a second long gun on the front right tower and the trebuchet. The catapult is left out: there is nobody to throw a bucket at.
  - No gold is a rule of its own (`MatchOptions.gold`), so the AI cannot buy and nothing pays; the gun a crew puts back up is free, as ever. With no masons a gun whose tower goes is gone for good, on both sides: that is most of the tactics.
  - **"Then turn about" is not built**: both castles are the same, so changing sides would change nothing. It comes back with castles that differ (5.3).
  - The AI has one pair of hands: while its engineer is at the trebuchet its gunner waits (`Gunner.busy`).
  - Measured, AI against AI: two Squires go to the bell or near it (4:44, 5:00, 5:00), two Knights end between 2:27 and 5:00, two Warlords in 1:21 and 2:18.
  - On the page: a line on the title, a page to choose who is over there (the friend's is in the lobby, where the host says duel or full match), a clock that runs down with a bell, and records of their own. The guns are 1 to 4 wherever they stand (`march/rack.ts`): an empty place that nothing can be bought for hands its number to the next gun.
- Found on the way (rules 23): a replacement for a gun crew whose way to his tower was walled off by rubble walked against it for good. After 25 s without getting nearer he climbs over (`OVER` in `packages/sim/src/household.ts`).
- **5.2, the pay road and the hill, built.** Against the spec above:
  - **The pay road** runs as drawn: in from the hills on each castle's own left, along its own bank to the end of its left bridge, and up the flank path; but it ends **beside** the gate, where a hoist takes the load up the wall, and the empty cart goes home round the back. Through the gate it would have had to pass between the gate's leaves and the garrison, and every sally would have run into it. Numbers: `PAY`, `WAGON` in `packages/content/src/road.ts`, the line itself `payLines` in `map.ts`.
  - **What it carries**: 130 gold every 45 s, every fourth wagon 40 powder as well, and the keep earns 2 a second instead of 5. Robbed: 130 to whoever takes it home. Broken: 25 to the side that broke it. Up to three wait in the hills while the enemy stands on the road.
  - **Two crates to a wagon**: a ball through it takes the wagon, a near miss may tip it; what was on it lies on the road as pieces like any others. **The oxen are never hurt**: they bolt with the pole and run home. (This game has blood in it, and none of it is an ox's.)
  - **The hill** stands on each castle's right, across the stream from the other's pay road: a mound with a gun dug in, a flag, and room for four men. A company that goes right and passes its foot sends its first four up (two crew the gun, two guard it) and marches on. The enemy's company clears it, spikes the gun and leaves four of its own; the gun is anybody's, whoever stands up there. Place 10 of each castle (`HILL_SLOT`), so the enemy's ids are 10 to 19 now.
  - **No new order and no new button**, as planned: left is your own pay, right is the hill, centre is his gate. On the page: carts, roads, hills and flags on the map, a rider's word from the sergeant when a wagon sets out into trouble, the hill gun on its own key while you hold it, and three rows at the end (wagons home, taken, wrecked).
  - **The AI**: from a Knight up the gunner takes a wagon in the open when it looks worth it (each wagon is judged once, none in the first minute, its own stolen ones always), and the steward sends a company where a road matters: its own hill while nobody is on it, its own pay road after two losses in three minutes, now and then the enemy's. A Squire does none of it.
  - **Where**: on in every ordinary match. Off in the duel, on the first three roads and in the guided match, where gold is what it was. Two sieges teach it, at the end of the third road: **The Pay Wagon** (one long gun, a road by night, five wagons, stop three) and **The High Seat** (a hill, a gun, two minutes and fifty seconds, and everybody else who wants it).
  - **Measured**, Knight against Knight: about a quarter of the wagons do not come home (24% in each of two matches of eight minutes; the aim was 15 to 30%). With the crew on a hill left to fire as they liked it was 55 to 65%, which starved whoever was behind already: so a crew has one go at each wagon and leaves alone whoever walks beside it, and whoever wants a wagon stopped climbs up and lays the gun himself.
  - Rules 24, match rules 18, NET_VERSION 17. The ground changed (a road, two hills), so every pinned hash moved but the lab's.
- **5.3, castles, built in a first form.** Against the spec above:
  - **Three castles on one plan** (`packages/content/src/forts.ts`): the yard, four towers, the gate, the walls and the keep stand where they always did, so guns, ladders, posts, plots, roads and the household are the same for all of them. What each is built of is its own business, and with it how it falls. The Square is stone for stone what it was (a test compares them), so no hash moved for it.
  - **The Cairn** is what became of the Mound: great stones laid dry (up to fifteen tonnes, and one of thirty over the gate), a round keep, a third as many pieces as the Square. One blow cracks every stone it reaches (`tough`), and the page marks them pale with a black star; the next in the same place fetches them out, and what stood on them comes along whole. The hill eight metres high under it is not built: every gun, post, plot and road would have had to move with it.
  - **The Timber Hold**: a palisade, log towers, an oak keep. A ball goes in at one side and out at the other and costs him a log or two; fire does the rest, and his masons have it up again soon.
  - `layoutFor([the enemy's, yours])` builds a pair once and keeps it; `MatchOptions.forts`, `SiegeRules.forts`; the page and the worker read the same pair from the match's options.
  - **Not built:** the Star, the River Castle, and places read from the castle instead of from the plan.
- **5.4, the two nations and the giants, built.** Against the spec above:
  - **A nation is data** (`packages/content/src/nations.ts`): a castle, a gun in each place and what may be bought there, who is in a company, what a building costs, how often a giant comes, where the gold goes for men, guns and walls, and what its AI builds. `nationOptions` in `packages/rules/src/nations.ts` makes a match of two of them. The Ashwright have what the match had: five kinds of gun, companies of eight every 25 s, and a trebuchet that stands ready two minutes in (it is put together where it stands). The Graniteborn have swivel guns and two catapults and nothing else that shoots from their walls; companies of twelve every 32 s, barracks for a fifth less, and a giant with every third company, two on their feet at once.
  - **The giant** (`packages/sim/src/giant.ts`, his numbers in `packages/content/src/giants.ts`): fifteen bodies and fourteen joints in the match's own world, eight metres, twenty tonnes. Nothing holds him up but where he puts his feet and what his muscles can pull; a weight in his chest helps him by a turning moment, never a push. He costs 0.3 ms a tick. What stops him is what is done to him: a ball in the leg and he goes down on that knee, for nine seconds and then for six; the third time it breaks, and he comes down like a tower. Arms and head come off where they are struck; pikemen wear a leg out, and he stamps on them and sweeps them away.
  - **What he does** (`giants.ts`, `packages/content/src/giantDuty.ts`): round his own castle, down the road, through the stream beside the bridge, to the front wall between gate and tower; takes it apart from the top, a stone in each hand by turns; steps through; and from the yard he throws two tonne stones at the keep. Pulling the keep down by hand, as the spec has it, was tried and given up: it never fell, and in half the trials something of it fell on him. Five stones bring down the Square's keep, two the Hold's.
  - **Yours to ride**: a place like a gun's that goes where he goes (`GIANT_SLOT`, the eleventh). He walks with you on his shoulder; when you hold the trigger he stands, breaks a boulder out of the ground and heaves it up; where you look he throws, as hard as you say, 20 to 60 m.
  - **Guns and giants**: a long gun nobody rides lays on a giant before any man (`layTall`), and the AI's gunner goes for his legs first (`Aim.Giant`).
  - **A fourth road, "The tall year"** (`packages/content/src/tall.ts`): The Log Pile, The Cairn, The Knock (three giants to stop), The Shoulder (one to ride, and two more behind him; the gunners opposite are late for work, `SiegeRules.late`) and The High Cairn (all of it at once, as the Ashwright against the Graniteborn).
  - **On the page**: two cards before a skirmish, yours and theirs, each with its castle, its arms and what it is good at; one in the lobby. Nothing else is new to learn.
  - **He keeps clear of his own castle and of his brothers**: a hand that brushed his own front tower threw him, so did the foot of a gun hill across his way, so his roads go wide of both (60 walks over the real ground, one fall). Only one of them at a wall at a time; the next waits before the gate. In the yard he throws from the middle line: the keep falls before he does in half the trials there, from anywhere else hardly ever.
  - **Measured**, Knight against Knight, both ways round: of eleven matches the shooters won six (always by the keep, after eight to ten minutes), the army three (by storm, after four to five), and two were still going at fourteen minutes. The army has mustered every 32 s since then, not 35. Most giants are brought down on the way; those that are not take a wall down. The sieges, by a stand-in: The Log Pile in three to five minutes, The Cairn in a minute and a half, The Knock in one and a half to two and a half (lost after 3:39 by somebody who only watches), The Shoulder in two, The High Cairn in eight to twelve.
  - **Not built:** men carried on his shoulders, a sergeant of their own for the Graniteborn, an enemy who rides his giants, giants in the duel.
  - Every castle has eleven places now, so the enemy's ids are 11 to 21. Rules 25, match rules 19, NET_VERSION 18.
- **5.7, men for hire, built** (game version 41), with what the nations' second measuring turned up:
  - **Hiring** is as above (`HIRE` in `packages/content/src/purse.ts`: 120 for a company, 300 for a giant; an input of its own, `hire`, that a player, the sergeant and the AI all send). By the tenth minute both AIs used to have 1,000 to 3,500 gold on hand and nothing to spend it on; so would any player's sergeant. A Knight and a Warlord hire once they have 600 more than they keep back, or have nothing left on their plan; a Squire forgets he has gold.
  - **Why the army lost the long matches:** there is room for four giants in the world, and one who fell kept his place until every part of him lay still. A shin that rolled to and fro, a forearm in the stream, a hand that had gone over the edge of the valley and fell for ever: his place was gone for good, and after four of those no giant came again (in one match none after the seventh minute, of eleven). Now what is off him loses its spin like a stone, he is a heap fifteen seconds after he fell whatever still stirs, and what falls out of the world is let go of (`GIANT_HURT.rolls`, `heap`, `gone`). And one who could not come with the third company, because two were about, comes with the next there is room for him beside; he used to be forgotten.
  - **The Cairn's keep** is harder: 3.2 times an ordinary piece at its foot, 1.75 above (2 and 1.4 before).
  - **Measured again**, Knight against Knight, the same twelve matches both ways round: the army won five (four by storm, at 4:35 to 6:45, one by the keep at 9:03), the shooters six (by the keep, at 4:33 to 13:00), and one was still going at fourteen minutes. With only the harder keep it had been two of seven.
  - **A keep no longer comes apart by itself.** A piece knocked loose that still sits in its place is held too tight between its neighbours for the solver, which pushes back with meganewtons; that broke the next piece, and that one the next, all along the wall. A match between two Knights was over after 1:57 that way, by one ball at the keep's foot. A crack in a keep runs two pieces on now from what was struck, and no further (`crack` in `packages/sim/src/castleSim.ts`). Walls and towers still come apart like that: about a third of all that falls does, and their numbers are tuned to it.
  - **The dead-end hunt** plays nation against nation (`nations=graniteborn,ashwright`) and looks for giants who are down and no heap, stand about, or stop coming.
  - Rules 26, match rules 20, NET_VERSION 19.
- **5.8, the play test of December 28, built** (game version 42), but for the hill's next form. Against the list above:
  - **Guns.** `GUNS_MOST` (5) in `packages/content/src/arsenal.ts`. The Ashwright: long gun, mortar, chain shot, the trebuchet (ready two minutes in) and the hill. Their swivel stays, because no other gun points low enough to look after the gate, but it is the garrison's (`Nation.garrison`): it fires by itself, has no key and no place on the rail. The Graniteborn: a swivel, two catapults, the hill and a giant's shoulder. It used to come to ten. No nation's place is for sale; the AI's plans and the three lists of the purse spend what guns took on foundries and upgrades. The keys are 1 to 5 in the order the guns stand (`march/rack.ts`). Where a siege has places for sale nobody buys a sixth.
  - **Guns that come back.** A gun on a front wall is mostly gone after a minute or two of a Knight's fire, and its crew could put it back only on masonry that stood again. In the version before that took one to three minutes in the middle; with walls that give it took over four, and each gun is a fifth of what you have. Now its crew has it up on a timber frame 75 s after the wall went, where it stood and as high (`REMOUNT.timber` in `packages/content/src/arsenal.ts`, `propped` in `packages/sim/src/mounts.ts`), and the next ball within 1.1 m of it or of the frame under it brings it down again (`GUN_HITS.frame`). Once the masons have the wall back the timber is gone. A gun is out for some 80 s in the middle now. In battles only: in a siege silencing a gun may be the task, and in a duel nothing is mended. The page shows the frame coming up out of the rubble (`render/gunFrames.ts`), the note at a gun that is out counts the seconds, and the sergeant says both.
  - **Why nothing fell** (it was measured, `packages/sim/scripts/hit-map.ts`: a ball at every metre of a keep, three times each). 45% of the direct hits on the Square's keep brought nothing down and 62% of those on the Cairn's; eighty balls at one spot felled neither. Three causes. A piece knocked loose is held where it was by its neighbours, wedged like the stones of an arch round the Cairn's keep, and a ball that struck a loose piece was passed over by the damage rule altogether. A ball at an edge glanced off and did nothing. And the Cairn's great stones only cracked at the first blow, in a place no second ball ever quite struck again.
  - **What a ball does now** (`BREACH` in `packages/content/src/structure.ts`, off in the lab, whose hash holds): a loose piece still in its place is masonry like any other to a ball that comes in fast; the piece it strikes goes, cracked before or not, and if the weight on it holds it where it sits it goes to dust there half a second later; a glancing ball takes the stone it brushed along; and what comes loose round a hole in a keep is thrown back out of its face, the way there is room to go. Measured again over the same grid: of 115 balls that struck the Square's keep none brought nothing down, and of 116 at the Cairn's three, all of them at its foot behind the curtain wall. (Three at one mark: the third mostly flies through the hole.) A great stone from an engine or a giant does what it did.
  - **What it takes to fell a keep** (`packages/rules/scripts/keep-time.ts`: somebody with a long gun and a mortar who hits whatever he aims at, no masons, twelve seeds). On average, the Square: 73 s, nineteen balls and seven shells; it was 124 s, 32 and 11. The Cairn: 98 s, 25 balls and nine shells; it was 165 s, 43 and 14. So both take four tenths less than they did. (The Cairn's keep is harder above its lowest floor than it was, 1.9 for 1.75: at 1.6 it fell in 63 s and the shooters won nine battles of twelve.) The Timber Hold is as it was.
  - **A keep that falls is a battle won.** Three times in four a keep used to go over and the battle to go on: the banner dropped out of the falling roof onto a floor of the stump, behind the curtain wall, and flew there for another minute as a rule (nearly four, once). Now a banner goes with whatever it stands on; a keep that breaks below its middle floor takes the rest of its floors along; one of which less than a third is left over its lowest floor is a ruin and comes down; and whatever way it went, the banner is down two and a half seconds later. A keep whose banner had dropped a floor before only loses its head to a high break, and what is left is judged like any keep (`STRUCTURE.headless`, `ruin`, `over`).
  - **Masons who set one stone a hundred and forty times.** A stone with something heavy leaning on its place came loose the moment it was set, and the four of them set it again, for two and a half minutes, with the gate down. A stone that will not stay is let be for half a minute now (`REPAIR.leave`), and they go on with the others.
  - **The wind** has six times the hold on round shot that it has on a ball that size (it was twice), and twice on chain shot: 5 m/s across the line is 2.7 m at the keep and 2 m at the wall. Along the line it is still twice (`ProjectileDef.tail`): with six times, a ball with the wind in its face came in at 86 m/s and one with it behind at 113, and of thirty-one battles the winner had it at his back in twenty-one. What cannot be held off for should not decide a battle. The marks of the sight have arms, as wide as what 5 m/s across does at that distance, with a dot at twice that; a streamer over the sight flies the way the wind goes across it, with the number at its end. The sergeant says it when the wind has had a ball, until he has said it six times. A gun fired by hand jumps up to 1.1 degrees now (0.3), so the next ball is laid. The first two sieges are calm and their gun does not jump.
  - **The AI** reads the wind as well as its level does (`AiLevel.wind`: a Squire a quarter of it, a Knight 0.6, a Warlord 0.8) and learns the rest from its misses, as before; the men at a gun nobody rides hold off for 0.65 of it, which leaves them as good as they were. And it takes its time (`AiLevel.look`): a gun that jumps has to be laid again by them as well, so a Knight fires every six seconds where he fired every four. Without that most battles between two Knights were over in under five minutes.
  - **The lookout** (`HILL_MEN.lookout`): while a castle's men have its hill the marks of its captain's sight turn to brass and lean with the wind, so that what is under a mark is what will be hit. An AI captain reads all of it then. Six men of a company go up to clear the other side's hill, where four went (six take it seven times in eight from men nobody helps), and the sergeant says so when it is yours they are climbing.
  - **The shot camera** (`apps/game/src/shotCam.ts`): it had stopped dead 30 m short of the target for up to 0.9 s, and stood for 1.4 of the 2.9 s it looked at a burst. It runs on, slows and goes round what it looks at; it looks for 1.7 s at a shell, 2.6 at a great stone and 1.15 at a ball; and any key of the gun's, or the mouse once the shot is down, takes you back. Measured in the page before and after (the longest standstill: 1.4 s, now none). The physics was not the cause: no step round a hit takes over 12 ms.
  - **Measured**, Knight against Knight, twelve matches both ways round (`packages/ai/scripts/skirmishes.ts`): the shooters won seven (six by the keep, one by storm), the army five (four by storm, one by the keep), in 3:23 to 13:53, six and a quarter minutes in the middle, none undecided. The same twelve in the version before: the shooters eight, the army one, three undecided at fourteen minutes, nearly ten in the middle. From the near side, yours, five of the twelve were won. A nation against itself, measured before guns came back on timber, won as often from one side as from the other. A hill changed hands three times in all. Somebody who does nothing at all against a Knight's Graniteborn is stormed after 2:15 to 2:38, as before (2:16 to 3:06). **So a battle is about a third shorter**, and the target of phase 3 (T1, nine to thirteen minutes) is no longer met: softer castles were what he asked for, and how short is too short is for him to say. The number to turn is `hard` in `MATCH_KEEP` and in the Cairn's keep (`forts.ts`); keep-time.ts says what it does.
  - Rules 27, match rules 21, NET_VERSION 20.
- **5.9, one hill and one great gun, built** (game version 43). Against the list above:
  - **The ground.** The hill is a mound of 6.5 m with a level top 12 m across, on the side away from the gold; the bank of the stream goes on through it, and a stone culvert carries the water. It is the one crossing nothing brings down: with all three bridges gone men still go over it. Its top and the two ways up are beaten hard and only scar (`scarAt`). In the first version three shells made a pit of the top that nobody could step out of, and in one battle forty men stood at the foot of it for eighteen minutes, told off for a hill they could not climb. Men who find no way up march on after ten seconds now, whatever shut it.
  - **What the stone does** (`packages/rules/scripts/great-gun.ts`). A trebuchet's stone out of a barrel, which is what it was at first, ended a battle with two to five shots: it takes a keep's floor whole. In a battle a floor cracks under the first great stone now and gives way under the second, whoever throws it (`SimOptions.cracks`; not in a siege or a duel). It takes a good captain some seven of them to fell the Cairn with nothing else, and mostly more than eight for the Square.
  - **The army has a long gun of its own.** The hill's was the only gun the Graniteborn could lay at a keep; with the hill in dispute they had none, and lost five battles of five. Now they have a swivel, a catapult, a long gun, the hill's and a giant's shoulder: five things, all different, as the rule of 5.8 has it.
  - **The far castle's guns stand as in a mirror.** They were turned round the middle of the field. With the hill on one side for both, the gun that looks at it (chain shot, or a catapult) stood on the near side only for one of the two, and that side won seven battles of eight.
  - **The AI** (`AiLevel.hill`): two companies of three go for the hill while it is not theirs; now and then a shell for the men on it (a Knight every 50 s or so, a Squire hardly ever); and from a Knight up a shell on the top whenever a company of its own is on its way there. A Knight who has the great gun fires it himself.
  - **Every direct hit breaks something** (`hit-map.ts`). With the sturdier keeps 6 of 115 balls at the granite one brought nothing down. Each had struck a stone that an earlier ball had shoved out of its place and that lay wedged in the hole it had left: loose, so the ball spent itself on it. A stone like that is struck like the wall now (`BREACH.slid`), and rubble that has settled goes to dust when it is struck square. Of 127 and 123 direct hits none does nothing.
  - **Three old faults**, found by asking why so many battles ended in a storm in their fifth minute. A company called to a stormed courtyard formed up where it always does, whatever lay there: in a heap of rubble its own bodies sent the stones flying, and all eight were dead on the spot (`Army.room`: they form up beside it now, and so do masons, hands and boys, and never in a gap they could not walk out of). A foot could do the same to the man beside him with a stone that had not settled yet, so no soldier pushes stones about now (`yielding`, as the household has it since 3.6), and a gate leaf that has come loose and still stands in its frame goes over before the first man who walks into it (`Army.barge`: it used to be his body that threw it down). And since version 40 a giant in a match trod on nobody: he looked the men before his feet up by their number in the wrong list.
  - **Timber**: a gun on a frame lasts one to six minutes now, and the guns of a front wall are there for some 80% of a battle.
  - **Measured**, Knight against Knight, twenty-three battles both ways round: the shooters won thirteen, all by the keep; the army ten, seven by storm and three by the keep; in 4:09 to 13:49, eight minutes on average and seven and a half in the middle, none undecided. The hill changed hands three times a battle and the great gun fired seven times; whoever had the hill the longer won thirteen of the twenty-three, so it is worth fighting for and does not decide a battle by itself. Of twenty-five stormings eighteen were beaten off (five of twelve before the three faults above were mended). A good gunner with a long gun and a mortar has either keep down in some hundred seconds with twenty-five balls and nine shells (`keep-time.ts`; version 42: about eighty; version 41: 120 and more). A brick keep at 2.2 and 4.4 instead of 2.4 and 4.8 gave battles of seven minutes and the army fourteen of twenty-two. The numbers to turn for the length are the same as before: `hard` and `footHard` in `MATCH_KEEP` and in the Cairn's keep, and `MATCH.hold`.
  - **The dead-end hunt**, four battles between the nations: men put into a gap in the rubble and left standing there (mended). Left as it is: a castle under the great gun and a giant at once can run out of hands, and then a gun that was knocked out waits for somebody to serve it (in one battle of the four for nine minutes; in twenty-four battles the brick castle's long gun was there for 97% of the time, the granite one's for 73%). A hand a minute comes; faster is one number (`HOUSEHOLD.refill`).
  - **Not built:** a second thing to do up there, riders, a way to spike the gun when you lose the hill.
  - Rules 28, match rules 22, NET_VERSION 21.
