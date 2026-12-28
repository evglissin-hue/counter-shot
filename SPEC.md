# Keepfall: Game Spec (draft 0.17)

Keepfall is a working title. Draft 0.1 was agreed by the owner and Kat, including the build order. Draft 0.2 adds the decisions since: the Gritty art direction (section 13), co-op as physics-driven wave defence (section 11), the second laptop's lab result with the quality tier defaults (section 6), and laptops only: no iPad or touch. Draft 0.3 adds the owner's phase 2 answers: the first map (section 3), the keep's timber floors (section 4) and fallen minions that stay (section 8). Draft 0.4 adds the owner's notes after phase 2 M5: guns that stand on the masonry and can be knocked out (section 4), the mortar's charge with a ring on the ground (section 5), and the chain shot's whirling chain (section 10). Draft 0.5 adds the direction the owner approved after phase 2 (November 10): a sixth pillar (section 1) and phase 3 in the build phases (section 15). Draft 0.6 records phase 3's first measurements (3.1, the observatory: sections 15 and 16); no rule changed. Draft 0.7 folds in 3.2, range and register: marks and fire for effect (section 5), bridge gangs (section 8), T and F (section 12). Draft 0.8 folds in 3.3, powder: every shot burns powder from a ready box that powder boys fill (section 5), powder made, stored in the magazine, bought and blown up (section 7), and the Powder Mill and the magazine (section 10). Draft 0.9 folds in 3.4, the keep that falls by engineering: keeps and towers crush and topple by load, buttresses (section 4), the statics pass and its budget (section 6), felling the keep (section 9), the mason's eye on C (section 12). Draft 0.10 folds in 3.5, machines: the bell, the crane and the signal mast every castle has, and the Works repairs (section 4), marks and aim help with the spotter's tower (sections 5 and 10), eight plots, each kind of building on its own (section 7), orders through the mast (section 8), Alt+5 and the eye earned (section 12). Draft 0.11 folds in 3.6, the household: named crews at every station, the reserve, crew skill in place of part of the dice, a gun uncrewed or dismounted (section 4), scatter and reloads by crew (section 5), the household's bounty (section 7), outside the counts (section 8), J (section 12). Draft 0.12 folds in phase 4, the march (`docs/phase-4.md`; built on the owner's word of December 22, full artistic freedom): the campaign, today's siege and the modes as they now stand (section 2), sieges with other goals (section 9), what the page shows at the guns and at the war table (section 12), and the eight lights and the engraved pages (section 13). Draft 0.13 adds fire (`docs/phase-3/07-elements.md`, part A): the second road (section 2), a gun's other round and the ball that skips (section 5), what burns and how (section 6), sieges of burning and of men (section 9) and R (section 12). Draft 0.14 adds smoke (the same spec, part B): a fifth siege on the second road (section 2), the smoke shell (section 5), what makes smoke, how it moves and whom it hides (section 6), and gangs that find their way and men who take up a broken bridge themselves (section 8). Draft 0.15 adds blood and laying by eye (`docs/phase-5.md`, 5.0; the owner, December 25): round shot that falls, the marks on the sight, no drawn flight unless it is asked for, and the spotter who reads distances (sections 5 and 10); what a blow takes off a man, and how much of it is shown (sections 6 and 13). Draft 0.16 adds the engines that throw (`docs/phase-5.md`, 5.1): the trebuchet and the catapult (section 5), what a great stone does (section 6), a third road and both engines on the range (section 2). Draft 0.17 adds the gunners' duel (5.6): guns and five minutes, alone or with a friend (section 2). Draft 0.18 adds the pay road and the hill (5.2): gold that comes on wagons down your left, robbed or broken or home, and a hill on your right with a gun for whoever's men stand on it (sections 3, 7 and 8). Draft 0.19 adds castles that differ, two nations and the giants (5.3 and 5.4): a fourth road (section 2), three castles that fall three ways (section 4), the Ashwright and the Graniteborn (section 10), and people of stone who are bodies in the physics like everybody else, to be shot at and to be ridden (sections 5, 8 and 10). Draft 0.20 answers the play test of December 28 (5.8): five guns at the most (sections 4 and 7), masonry that gives to every ball (section 6), a wind to be read and held off for (section 5), and a hill whose men call it (section 3). Sections 2 to 14 still describe the game as phase 2 left it; each phase 3 milestone folds its rules into them as it ships (`docs/phase-3.md` and the specs under `docs/phase-3/` say what is coming). Still **Pending**: how online play feels over the internet (needs the Cloudflare hookup). Decisions and findings so far are in `docs/plan.md`; the phase 1 plan is in `docs/phase-1.md`.

## 1. Concept

Two castles face each other across a valley. You defend yours and attack theirs at the same time. You fire siege weapons yourself, in first person, at the enemy castle and at the minions marching on yours. Meanwhile your castle earns gold, trains minions who march on the enemy, and unlocks abilities. Physics drives everything: castles are real masonry that breaches and collapses, minions get knocked flying, rubble blocks routes. The main way to win is to topple the enemy keep until its banner hits the ground.

Real time, 10 to 15 minute matches, fun from the first game, with a high skill ceiling.

**Pillars**

1. **Physics is the game.** Damage is destruction, defence is masonry and positioning, and winning is a collapse. Nothing important is a hit-point bar.
2. **Your aim matters most.** A shot you fire yourself is far better than automatic fire, and trick shots pay.
3. **Light RTS, no grind.** Few decisions with big consequences. Repetitive work is automated, and everything is on hotkeys.
4. **Readable chaos.** You can always tell where shots are going, what is about to fall and what threatens you.
5. **Same match on both screens.** The simulation is deterministic, so online play sends only inputs.
6. **Strategy you can shoot** (phase 3). Every capability of a castle is a thing that stands somewhere and breaks in its own way; shooting costs powder the castle must make; a keep falls because what held it up was cut. When a design call is unclear: you can shoot the tech tree.

## 2. Platforms, players and modes

- Laptops: desktop browsers (Chrome, Edge, Firefox, Safari) on Windows and Mac. Everything is tuned and measured there. A phone or a tablet can play it too since phase 4 (drag to aim, a red button to fire, a glass to look closer), as a convenience: nothing has been measured on one.
- Input: keyboard and mouse, gamepad, and keyboard only. Mouse is never required.
- Modes, as the title page has them (phase 4):
  1. **The march** (solo): a campaign of twenty-three short sieges down four roads, each with its own lord, light, order and three seals to earn. Each teaches one thing; the first road (eight) is the way in, and it replaces the guided first match. The second, the dry year (five), teaches fire and smoke; it opens once the first is walked, or to anybody who rides ahead. The third, the lean year (five), has no powder in it at first and teaches the engines that throw, then the pay road and the hill; it opens after the second in the same way. The fourth, the tall year (five), has other castles and other people in it: a castle of whole trees, one of great rough stones, giants to stop, a giant to ride, and an army of the one with the other.
  2. **Today's siege** (solo): one a day, drawn from the date, the same for everybody. The fewest shots win.
  3. **A duel** (solo or with a friend): two castles, four guns each (two long guns, the mortar, a trebuchet) and five minutes. No gold, no companies, no masons, no powder to run out of. The first banner down has lost; at the bell the keep with more floors under its banner wins, then the castle that has lost less stone.
  4. **Skirmish** (solo): a full match against an AI castle that plays by the same rules, at three levels, in the light you choose or as the day turns.
  5. **Against a friend**: online 1v1, the MVP: the full match, or a duel. The host says which.
  6. **The range** (solo): your castle and a target castle, no enemy.
- Modes still to come, in build order:
  7. **Online co-op**: two players defend one castle against waves of attackers (section 11).
  8. **2v2**: two players per castle, one day.
- Online rooms open by invite link. No accounts or matchmaking at first.

## 3. The battlefield

- Two castles about 150 m apart (to be tuned in playtests), on terrain generated from a seed and mirrored for fairness.
- **2 to 3 routes** between the castles (a central road and flank paths), shaped by hills, a river or ravine, and bridges. Physics can open or close a route: blow a bridge, drop a tower across a pass, start a landslide.
- **The first map** is a valley with a stream: a central road and two flank paths between low ridges, a stream across the middle with three timber bridges (one per route), crags and knolls on the valley sides. Point symmetric about the middle of the field, so each player sees the same valley from their own walls, but for the pay roads and the hill (below): those lie on the same side for both.
- **The pay roads and the hill** (5.2, and 5.9 since December 29; `docs/phase-5.md`). Each castle's pay comes in from the valley's edge along its own bank of the stream to a hoist beside its gate, both down the same side of the valley (the player's left). On the other side, half way between the castles, stands **one hill**; the stream runs under it through a culvert, and each castle has its own way up from its own bank, so nobody needs a bridge to get there. On its top is **the great gun**: it is whoever's men stand up there alone for eight seconds, turned to face the other side, and it throws two tonnes of stone once a minute, at the keep by itself or where its captain lays it from the seat. Eight men stay with it; those who come up at them strike less often than those who wait for them on top. While a castle's men have the hill they call the wind from it (5.8): the marks of its captain's sight lean with the wind, and what is under a mark is what will be hit. So the three roads mean three things, and the same three to both sides: the gold, the gate and the great gun. (Seen from the far castle left and right change places, and the page says them so.) Until the captain gives a road himself the sergeant does: up the hill while it is not ours, at their gate once it is.
- **Deformable terrain**: big impacts leave craters. Steep slopes slide when disturbed (a deterministic landslide simulation on a terrain grid). Loose boulders can be knocked rolling.
- **Wind** changes every 30 to 60 seconds, and gusts on top of that: every few seconds it swells or slackens by up to a quarter and veers by up to 10 degrees. Flags, smoke and a wind gauge show it, and it pushes every shot in flight, so a gunner can wait for a lull. Across the line of fire it has six times the hold on round shot that it would have on a ball that size (5.8; along the line, where nobody can hold off for it, twice), and twice on chain shot: 5 m/s across is 2.7 m at the enemy's keep.

## 4. Your castle

- One fixed layout per race in the MVP: curtain walls, towers, a gatehouse, the keep, and a courtyard with build plots. A castle designer comes after the MVP.
- **Real masonry.** Every stone is a physics piece (about 4,400 per castle in the lab). Each race builds with its own material and stone size.
- **Three castles on one plan** (phase 5, 5.3). The yard, the four towers, the gate, the walls and the keep stand where they always did, so guns, ladders, posts, plots and roads are the same for all of them; what a castle is built of is its own business, and with it how it falls. **The Square**, the Ashwright's: brick on timber, any ball makes a hole and holes add up. **The Cairn**, the Graniteborn's: rough stones of up to fifteen tonnes laid dry (the one over the gate weighs thirty), and a round keep; one blow cracks every stone it reaches, the next in the same place fetches them out, and what stood on them comes along whole. **The Timber Hold**: a palisade, log towers and an oak keep; a ball goes in at one side and out at the other, and it burns.
- **Weapon emplacements** sit on towers and walls, in a pit, on the meadow before the gate and on the hill. **A castle has five guns at the most** (5.8; the owner: "the number of guns is a little bit overwhelming"), each of them another thing: between nations none is for sale, gold makes them better, and the fifth is the great gun on the hill, for as long as its men have it. A gun may be the garrison's own (the Ashwright's swivel): it looks after the gate by itself and has no key. A gun stands on the masonry under it: bring that down, strike the gun square with a ball or burst a shell beside it, and it is dismounted until its crew puts it back: 30 seconds where its masonry stands (or stands again) and one of its crew is at it. Where the masonry stays down they have it up on a timber frame after 75 seconds, at the same height, and the next ball that finds it brings it down again; lower down a ball goes through between the posts (5.8 and 5.9; in a battle, not in a siege, where silencing a gun may be the task, nor in a duel, where nothing is mended). Since 3.6 its crew are men at its posts: sweep them off with chain shot or shoot them down and the gun is not out but uncrewed (below). Silencing an enemy gun pays gold, and it is the other reason to shoot at something besides the keep: the guns that shell your keep and shoot your waves.
- **The household** (3.6). A castle is run by named people at stations, and there are only so many of them. Every armed gun has a crew of two, a layer and a loader, standing at their posts on its wall walk, tower top or pit; the four masons, the three powder boys, a bell ringer by the bell, a signaller by the mast on the keep's roof and a spotter on the spotter's tower (while it stands) are stations too (the garrison is not). They are real figures, knocked down by anything that knocks a man down, and a man on masonry that falls goes with it. Six more wait in the keep: when a station loses someone, the next of the reserve walks out of the keep's door 20 s later, crosses the courtyard to the foot of the post and is hoisted up in 3 s (a replacement for a post whose masonry is down waits at its foot until it stands). The reserve gains one a minute up to six; with none left, the place stays empty. Who is replaced first is one choice, in the household panel (J): guns first (the start; the keepers go with the guns), walls first (masons) or powder first (powder boys). A gun with two at it loads at its own rate and fires on its own when nobody rides it; with one, it loads in half again the time; with none it does not fire on its own and takes no part in fire for effect, and ridden it loads in twice the time, by your own hands. The bell and the mast work only while their keeper is at his post, and the spotter's tower only with its spotter. A bought gun comes with its crew, green; a newly built spotter's tower with its spotter. Every person has a name from a seeded list ("Tam Greaves, layer of the long gun, is down. A green hand takes his place."). From the Knight up the AI sets who is replaced first by what it is short of, sweeps the most skilled enemy crew it can reach (an uncrewed gun is left alone unless it is ridden) and rides its best crew's gun when two would do.
- **Courtyard plots** (eight since 3.5, two of them behind the keep) hold buildings. Each kind may stand only on its own plots: barracks, Powder Mill and Foundry on plots 1 to 6, the magazine on plots 3 to 8, the spotter's tower on plots 5 to 8.
- **Machines** (3.5): every castle has three from the start, laid out with it as masonry. Each works while 60% of its pieces stand, its key piece among them (the bell, the jib, the yard), and its masons put it back under the **Works** repairs (after the gate, before the walls). **The bell**, a timber frame with an iron bell on the back right tower: while it rings, guns nobody mans engage enemy men out to 45 m from their gate and on marked ground; without it only within 20 m, and marks do nothing for them. It waits for its tower top. **The crane**, a treadwheel crane in the yard with its jib 10 m up: without it masons lay only pieces whose foot is under 4 m and carry rubble, so a high breach stays open; they rebuild the crane first, even before a keep or tower near falling (its own pieces are always low work). **The signal mast**, on the keep's roof beside the banner: without it a change of order or road reaches only waves that muster after it (section 8); it goes back up once the roof under it stands. From the Knight up the AI goes after them: the bell once two of its waves are past the stream, the crane while a way into your courtyard is open, the roof and mast when your men in the field outnumber its own by half again; and after one falls it leaves them alone for a while. Like you, it reads your keep with the mason's eye only while its own spotter's tower stands: without one it guesses where to cut.
- **Repairs**: masons rebuild destroyed sections over time, for gold, wherever the space is clear. Auto-repair can be switched on per kind of section: the gate, walls, towers, the keep and (3.5) the works.
- **The keep** is the tallest structure, with the banner on top. It has timber floors inside: a shell caves in one level and the banner drops a floor at a time, so toppling it takes a siege. Since 3.4 it also comes down because what held it up was cut (section 6): its foot (the walls below its lowest floor, laid harder than the rest) is seen from the far castle only through the gateway once the gate's leaves are off, or through a breach low in the front wall, so the match has its phases: open the curtain, keep it open, cut the foot, fell the keep.
- **Buttresses** (3.4): the build menu offers "Buttress the keep" on each of its four faces (120 gold, rises in 15 s): two stone piers against that face, laid out from the start and out of the world until bought. Once up they are masonry of the keep: they widen its footing on that side and add to what its lower courses carry, so a cut that would topple the keep there holds; they can be shot away like any stone, and the keep's masons put them back. In a keep or a tower, masons put back first the course carrying the most for what is left of it, and drop other work (the gate included) for a keep or tower holding under half.
- **Physics picks no sides.** Your own falling tower crushes your own buildings and minions.

## 5. Shooting

- **You ride the weapons.** Number keys 1 to 8 (or the bumpers) jump between emplacements, and the camera sits behind the weapon's sight. Tab opens the overview: both castles, routes and minions from above.
- **Aiming.** The mouse turns and tilts the weapon, but each weapon has a top turning speed (heavy guns swing slowly, so you lead your targets). Keys turn it with weight: the gun gathers speed while a key is held and coasts to a stop when let go (heavier guns are slower to start and stop), so a tap is a fine correction. A gamepad stick turns it at the speed it is pushed. Both have a fine-aim modifier; there is no fast FPS-style aiming on a stick. Scroll or the zoom key zooms the sight.
- **Power.** Some weapons fire at a fixed speed (cannon). Others charge: hold to draw a ballista or load a counterweight. The mortar charges: hold fire and its meter fills from the nearest range to the farthest (and falls back if held too long); let go to fire. The nearest range is the shortest lob on that bearing that clears your own castle, so a tap never shells your own walls. Its elevation follows the charge, and it is aimed from a spotter's view over the keep (on the front wall when you look close), not from above.
- **Real ballistics**: gravity, air drag (heavier and smaller shots carry further), wind, spin for some projectiles (they curve), ricochets off stone at shallow angles, skipping across water, rolling down slopes.
- **By eye** (phase 5; the owner: "cannon and even mortar are too easy to aim"). Nothing is drawn. Round shot falls twice as fast as a stone does and the wind has six times the hold on it, so distance has to be judged and the wind held off for; the sight says what the ball does at each distance (on the long gun the cross is where it is at 100 m, with a mark for 75, 125, 150 and 175 m; on the chain shot 50, 75 and 100 m; they are worked out for the gun as it is armed), and where your last shot fell stays marked until the next one comes down. Each mark has arms (5.8): from its middle to its end is what 5 m/s across the line does by that distance, with a dot at twice that, and a streamer over the sight says how much of the wind is across it now and which way. A gun fired by hand jumps as much as a degree, less with a better crew, so every shot is laid. The mortar has its distances on the meter and its bearing on the ground, and a red notch where you let go last. How far off a thing is, you judge; **with your spotter's tower standing he reads it out**, for whatever is under your cross. In the first sieges the sergeant calls your shots: short, over, left, right.
- **Aim help** for whoever wants it, in the settings: the first part of the flight (its length set by the weapon; the long gun's twice as long with the spotter's tower) with a ghost trail of your last shot, and for the mortar a soft ring on the ground while you charge; or the whole predicted flight, which is the easy way. The guided match shows the first part whatever is chosen.
- **Scatter**: no two shots fly quite alike. Each weapon throws a little off the aim and its charge varies a little (seeded, so a match still replays from its inputs): about half a metre for the long gun at the enemy keep, two metres for the mortar. Rifled barrels tighten it. Since 3.6 the crew's skill is part of it: a crew is green under 10 shots fired with it at its gun (by hand, on its own or in a salvo), trained from 10, seasoned from 30, veteran from 60, and scatters 1.3, 1.0, 0.8 or 0.6 times the weapon's own and reloads in 1.1, 1.0, 0.95 or 0.9 times. A crew is as skilled as its less skilled man; the four guns a castle starts with have trained crews, and a bought gun's crew and every replacement start green. A gun with no crew scatters as green.
- **Reloads** are per weapon (2 to 12 seconds: the swivel quickest, the mortar slowest). Weapons nobody is manning fire on their own at enemy minions coming at your walls (within 45 m of your gate while your bell stands, 20 m without it: 3.5), slower and much less accurately, while their crew stands (3.6); the mortar fires only when you fire it (one shell knocks down a whole wave).
- **Range and register** (3.2). Press T within 5 s of your own shot landing to mark that ground (up to six marks a side; the enemy does not see them). While your spotter's tower stands (3.5) a mark lasts 240 s and every gun of yours shares it; without one it lasts 90 s and serves only the gun that made it, and losing the tower cuts every mark to that. A shot landing in a mark renews it. Your guns nobody mans shoot four times truer on men on marked ground, notice them from twice as far and reload faster, while your bell stands. **Fire for effect**: F then a mark's number (F twice: the newest, or a click on its chip or on the mark in the overview) fires every gun of yours that is loaded, standing, bears on it and shares the mark, one after another over 1.5 s from the nearest; the mortar joins only if "Mortar in the salvo" is ticked; once every 20 s; never a gun whose shot would land by your own men or put a bridge at risk. The AI from the Knight up marks the enemy gate and fires for effect there as its waves arrive.
- **Powder** (3.3). Every shot burns charges of powder from the ready box beside its gun: swivel 1, chain shot 3, long gun 4, mortar 10 (heavy shot 1 more, a heavy shell 2 more), by hand, by its crew or in a salvo alike. A box holds 6 (swivel), 9 (chain shot), 12 (long gun) or 20 (mortar); a gun whose box cannot pay does not fire (a dry click and a note saying how far off its keg is). Three powder boys per castle carry kegs of 12 from the store (the magazine, or the keep's cellar without one) to the foot of the wall or tower under the gun and hoist them up in 3 s: the gun you ride first, then a gun that cannot fire, then the emptiest; what a box has no room for goes on to the next gun in need. They wait in the lee of the magazine, away from the keep, and run from enemy men as masons do; one who falls is replaced from the reserve (3.6: section 4). A boy knocked down while he carries a keg, by a ball, by falling masonry or inside a burst, sets it off where he lies. The weapon card shows the box as pips; a gun's tab dims when its box is dry and shows a keg while one is on its way. The Practice range's boxes never empty. The AI never fires a gun that cannot pay, buys powder when it runs low, rebuilds a lost magazine first, and from the Knight up shells the enemy magazine when its kegs are stacked high.
- **The other round** (3.7). Two guns have something else to fire, chosen gun by gun with R (on a phone, a tap on the gun you are at). The long gun fires **hot shot** while its castle has a working foundry: iron heated red, which lights the timber it strikes and whatever is near where it stops, for two charges and two seconds more. The mortar fires a **fire shell** while its castle has a working powder mill: no blast to speak of, but every timber near it catches and burning pitch lies about for twelve seconds; or, from the same mill, a **smoke shell**, which harms nobody and smokes for half a minute where it lies, for four charges less than a shell. A flame or a puff on the gun's badge says which is loaded.
- **A ball that skips** (3.7). A round shot that meets hard ground flatter than 12 degrees skips on at about half that angle, up to three times, and goes through men as it goes: a file of them, if it is laid along the road.
- **Engines that throw** (phase 5). No powder, and no muzzle: a trebuchet and a catapult are bodies and joints in the physics engine, and what flies is what the machine threw. **The trebuchet** takes two presses. Hold, and its box fills (37 to 70 tonnes: a scale says how far that throws, and a white line stands across the field there); let go, and the arm comes over; press again as the stone comes up, and the sling lets it go the way it is going then, which a needle on a quarter circle shows. Early it goes up and comes down steep, late it goes in flat, and if nobody lets go it slips off flat and about a fifth short. A stone of two tonnes every 22 s, 52 to 152 m. **The catapult** throws a bucket of eighteen stones 20 to 68 m from the top of a tower: hold to wind the rope, let go to loose, 8 s. They are three to four seconds in the air, and spread as they lay in the cup. An engine is served by a crew of four or two, turns slowly, and is knocked out like a gun. So far they stand in the sieges of the third road and on the range; in one of those the great stones are counted, and whatever comes to rest on a castle's own bank is that castle's to throw back.
- **Shot camera**: optionally follow your shot (on by default for lobbed shells: you ride the shell down), with optional slow motion on impact. It never stands still, looks for a second or two at what was struck, and any key of the gun's takes you back (5.8). It only changes your own camera; the match runs on. Replays come free, because a match is just its inputs.
- **Kill cams and replays** (after the MVP; the owner's request): the best physics moments come back as short replays from a cinematic angle, with a tally of the damage: a minion thrown across the valley, a limb taken off, a wall dropped on a wave, a tower brought down. In the spirit of Porrasturvat, where the fun is watching a body take every step of the fall. A replay re-runs the sim from a recent snapshot with the recorded inputs, so it shows exactly what happened, and it can slow down and circle the moment freely.
- **Trick shots** are recognised and pay gold: ricochet kills, collapse kills (masonry you dropped landing on minions), multi-kills, skip shots, long-range keep hits.

## 6. Physics and destruction

Proven in the lab:

- **Masonry** stays put until hit, so an intact castle costs almost nothing to simulate.
- **A hit** shatters the stones at its core, which turn to dust and chips and leave the simulation. It knocks the ring around them loose and scatters it.
- **Heavy falling debris** knocks more pieces loose.
- **Support check**: masonry can bridge a gap of at most two stones sideways. Anything left unsupported falls.
- **Settled rubble** freezes back into static stone, and thaws when hit again.

To build:

- **Materials** with different mass, strength and how they break: granite, brick, timber, iron (gates and bands).
- **Minions** are animated characters while unhurt (cheap). They turn into ragdolls when hit hard, killed or knocked off their feet, and freeze once settled.
- **Gore** (phase 5): what a blow does to a body is physics. A round shot (over 20 m/s and 30 kg) takes off what it goes through and what hung by it, and leaves the rest of him where he stood; through the middle it takes him in two; a chain cuts every man at the height it passes; a shell takes joints from whoever is inside half its reach, five of them right beside it. The joints of the falling body break, the pieces are bodies of their own, and a piece lying apart is no longer him: he lies where his chest is. How much of it is shown is a setting (section 13).
- **A ball always tells** (5.8). Whatever a cannonball strikes square goes, cracked before or not, and if the weight on it holds it where it sits it goes to dust there; what an earlier one knocked loose and left standing in its place is broken up or goes; one that glances off takes the stone it brushed along; and round a hole in a keep the loose pieces are thrown back out of its face. The only ball that brings nothing down is one that flies through a hole that is there already.
- **A great stone** (phase 5: two tonnes, from a trebuchet) goes on through ordinary masonry with most of its speed and takes everything within some five metres of where it strikes with it, less in a keep's dressed stone; it sweeps along what already lies loose; and a keep's floor gives way under it whole, one floor to a stone, though it lands on a heap that lies on that floor.
- **The banner** comes down only with the floor under it, and stands up on the next: it leans only with a keep that goes over.
- **Terrain**: craters (the physics ground is an editable height field) and landslides.
- **Chain reactions**: powder kegs, boulder piles, towers falling onto other structures.
- **Cosmetic layer**: chips, dust and small fragments run on the graphics card. They differ per device and never touch gameplay.

**Determinism rules** (online play depends on these):

- Fixed 60 Hz steps.
- Deterministic maths only (`detmath`, no `Math.sin` or `Math.random`).
- Ordered iteration, and no wall-clock time in gameplay.
- Every gameplay action enters the match as an input tagged with its tick.
- Rooms remember a rules version, bumped whenever the same inputs would play out differently.

**Structures** (3.4). Each keep and each tower is judged as a whole, after the support check, whenever one of its stones changes. A course **crushes** when the load on it (the mass standing above it, as a share of the whole structure above its lowest course as built) is more than 2.6 times what it carries (its standing masonry's area, as a share of the course as built): at the foot a course holds until less than 38% of it stands, halfway up until about a fifth does. It **topples** when the centre of mass of everything above it lies outside its footing (the convex hull of its standing masonry seen from above, drawn in by 0.3 m plus a toe that grows with the load on what is left), and then it goes towards the cut, about the footing's edge. The lowest course that crushes or topples decides, after half a second of groaning in which masons might still save it. A toppling part tips as one piece (it passes through loose rubble and men) until 25 degrees, until it meets standing masonry or the ground, or for 3.5 s, then falls free; a crushed course turns to dust and the part above comes straight down. Of a falling keep at most 450 stones stay bodies (200 of a tower); the rest turn to dust at their first touch, so the mass arrives as stone and leaves a heap and a great cloud. What it lands on breaks as masonry always does, men under it fall, a gun on it falls with it. A keep that goes over takes its banner along if it stands on what goes, and if it breaks below its middle floor, or is crushed there, every floor of what is left as well (5.8); the banner is down 2.5 s later wherever it has been left. A keep of which less than a third is left over its lowest floor is a ruin, and is crushed at that floor. One whose banner had dropped a floor before only loses its head to a break above its middle floor: what is left is judged like any keep. (All of that is for masonry; a keep of logs goes over as it always did.)

**Fire** (3.7). Timber, thatch and plastered frames burn: buildings, gates, a keep's floors, a bridge's deck, a gallery hung along a wall. A piece that is hot enough lights, burns harder for a while, warms what is near it (more of it downwind and above), and after 20 to 40 seconds is ash; what it held up falls, and what has fallen burns where it lies. A gate burns open. A keep's floor board chars before it goes. A magazine whose timber burns hard for a while goes up. Nobody walks through a fire, and whoever is caught in one goes down. Masons leave their work and carry water while anything of theirs burns: they hold a small fire and lose to a large one. In rain timber catches half as fast.

**Smoke** (3.7). It lies over the field in cells of four metres. Every gun that fires and every burst leaves some, whatever burns near the ground feeds it, a tower that comes down raises a bank of dust, and a smoke shell makes a wall of it. The wind carries it, it spreads, and half of it is gone in about eleven seconds. Thin smoke hides next to nothing; enough of it along a line of sight hides everything: guns nobody mans and musketeers do not shoot at men they cannot see, and the AI learns nothing from a shot that comes down in it. You see the same smoke and see as little through it: the marker where your shot landed and the trail of the last one are behind it too, the mortar's own aiming line is not. Marks still work (section 5): fire for effect goes where the mark is.

**Budget.** Both machines in a match simulate everything, so the weaker one sets the limit. Target: at most about 600 stones moving at once at 60 Hz on the weakest supported laptop. Measured in the lab (deterministic build, moving stones that fit in 6 ms per step):

| Device | Physics budget | Scripted siege, average step | Graphics |
|---|---|---|---|
| Owner's Apple M4 Mac (Chrome, WebGPU, 120 Hz) | about 1,460 | 1.7 ms | Every tier under 9.3 ms for 95% of frames |
| Kat's laptop (Apple M3, Chrome, WebGPU, 60 Hz) | about 550 | 9.3 ms | 60 fps on Low to High; Ultra about 30 fps |

Both matched the reference hash bit for bit. Kat's laptop is the floor among supported devices, so the 600 target holds, and the support check, freezing and the shatter core must keep peaks there. A match keeps a moving budget of 440 loose bodies (the budget pass, `docs/phase-3/budget.md`): beyond it loose masonry turns to dust, struck rubble stays settled and a fall keeps fewer bodies. The room counts what moves, a tipping part, pieces woken since the last step and (3.6) loose rubble asleep but not yet frozen, since anything touching a sleeping heap wakes it whole; rubble lying on a keep's floor that gives way with no room left turns to dust. A siege on her laptop averages 9.3 ms against a 16.7 ms frame, so the step must stay in the worker.

**Quality tiers.** Low, Medium, High and Ultra change only the look (shadows, post effects, scatter density, chip and dust counts, resolution scale), never the simulation. Defaults:

- First launch runs the lab's quick graphics test and picks the highest tier whose 95th-percentile frame fits the screen's refresh (with a 60 fps floor).
- Without a test result: High. Ultra is never picked automatically on a 60 Hz screen if High already fills it.
- A frame-time guard drops one tier after 5 seconds of missed frames, and says so.

## 7. Economy and buildings

**Gold** comes from:

- Steady income from the keep (since 3.3 the only steady income: the Powder Mill makes powder instead). Since 5.2 the keep earns 2 a second where it earned 5, and the rest comes by road: a wagon every 45 s with 130 on it (every fourth carries powder as well), paid when it is home. Broken it pays 25 to whoever broke it; taken and driven home it pays 130 to whoever took it; while the enemy stands on the road up to three wait in the hills.
- Bounties for kills (3.6: one of the household, a gun's crew, a keeper, a mason or a powder boy, pays 8, twice a soldier).
- Gold for enemy masonry you bring down.
- Trick-shot bonuses.

You spend it on buildings, weapons, upgrades, repairs, powder and abilities. There are no workers to manage.

**Powder** (3.3) is made by the keep's cellar (0.4 charges a second, always, so no castle is ever without some coming in) and by each working Powder Mill (0.5 a second), doubled in sudden death, and stored in the **magazine** (up to 120; every castle starts with one on a back plot and 40 charges in it; 140 gold and 12 s to build another) or, with no working magazine, in the keep's cellar (up to 30). Powder made with nowhere to go is lost ("Magazine full"). It can be bought at a working magazine, 20 charges for 60 gold, when there is room for all of it. The stock and its rate sit beside the gold ("86 +1.4/s"), and kegs stack under the magazine's lean-to, one for every 10 charges, where the enemy can see them. **The magazine blows** when a shell or a keg bursts inside it, or when it is wrecked with powder in it: everything in it goes up as one burst at its middle, reaching 3 m plus a metre for every 20 charges (9 m at 120), thrown half again as hard as a shell. Its stone vault is hard masonry, so it takes a shell on it, not one that falls near it. A Powder Mill wrecked while it works bursts like a keg.

**The purse** (December 25, the owner: "building aspects are a bit overwhelming"): the sergeant spends the gold, and the player says one word, men, guns or walls, for what it goes to first (B goes round them; see "Three words for the gold" in `docs/phase-4.md`). When there is nothing left to build he **hires** (phase 5, 5.7): a company for 120 gold, as large as a barracks sends and at the gate at once, or, for the Graniteborn, another giant for 300 while fewer than three of theirs are about; one hiring every 20 seconds at the most, and only while a barracks stands for them to come to. So gold never lies about. What follows is for a player who has "Buy by hand" switched on.

**Building**: press B for the build wheel, pick a plot, pick a building. Build times are short (10 to 20 seconds), so you are never stuck waiting. Most buildings have two or three upgrade levels, and upgrades are trade-offs rather than pure power.

**Kinds of building**:

- **Economy**: more income, cheaper repairs.
- **Defence**: weapon emplacements, auto-firing watchtowers, wall reinforcement.
- **Offence**: barracks (minions), siege workshops (rams, ladders, siege towers).
- **Unlocks**: race buildings that unlock abilities and advanced weapons.

## 8. Minions

- **Barracks** spawn a wave on a timer (about every 25 seconds). Per barracks, you set the mix of units and which route the wave takes.
- **Orders** go to all your waves, by hotkey: **Advance** (default), **Hold** (stop at the midfield marker), **Push the breach** (head for the nearest gap in the enemy walls). Since 3.5 they go out by the signal mast on your keep: while it is down a change of order or road reaches only waves that muster after it, the men in the field keep the last order they had, and when it is back up every wave takes your standing order again (roads are not sent again). The garrison and the masons are inside the walls and always hear it.
- **Pathfinding** uses a flow field over the terrain that updates as rubble and craters change it. Minions scramble over rubble heaps and the fallen and go around what is too steep; standing masonry is a wall. Intact walls stop them, so they ram the gate, climb ladders, blow walls with sappers, or pour through breaches. A wave whose bridge is down takes the nearest one still standing.
- **Bridge gangs** (3.2). A blown bridge stays down until a wave is sent down its road: then two of its men relay the deck in about 40 s for 60 gold (the pieces go back lowest first, rubble carried off), waiting while an enemy is within 20 m on their side of the gap. One gang a bridge at a time; the bridge then stands for both sides. They go round what is in their way and over heaps on their planks, and one that has not got there in 90 s gives the bridge up for others (3.7). With every bridge down, two of the men who stand and wait take one up themselves, unless they are on Hold: at the cap of men there is no new wave to send.
- **Fighting** is simple contact combat. Minions inside the enemy courtyard count towards storming it. The household (3.6) never fights, and like the masons it is outside the cap on men standing and the storm's counts.
- **Bodies stay** all match as frozen physics debris (cover, ramps, blockages on the routes); past a few hundred the oldest sink into the ground to keep the physics budget.
- **Numbers**: up to about 60 to 100 alive per side at the peak. Dozens, not hundreds, so each one is a proper physics body when it matters.

## 9. Winning

- **Topple the keep**: the banner on the enemy keep hits the ground: bring its floors down two shells a floor, or (3.4) cut its foot until it crushes or topples, which takes every floor with it.
- **Storm the courtyard**: your minions hold the enemy courtyard for 40 seconds (30 until 5.9; 20 in a siege of the march), outnumbering the defenders inside. While the defenders are the more the count goes back; it is over once nobody of yours is left inside.
- **The sally** (3.7): with eight or more of the enemy standing where a castle's waves form up, and a way out open, its waves form up inside, in ranks behind the gate, and wait there until they are the more; then all of them go out together. On Push they do not wait.
- **Sudden death** at 15 minutes, so matches end: income doubles and reloads speed up.
- You can also surrender.

**A siege of the march** (phase 4) adds an order of its own to these: bring down so many towers, silence so many guns, blow up the magazine, storm the courtyard, hold until the bell, burn so many timbers, or knock down so many men. Carrying it out wins. Felling the keep or storming the courtyard wins there too, and losing yours loses. Each siege also has three seals (few shots, a short time, no gun lost, and so on), earned once and kept.

## 10. Races (first two)

Each race rests on a different branch of physics, plays at a different skill curve, and leans towards a different way to win. Numbers are starting points for balancing; the content lives in data files.

### Ashwright Guild (the MVP race)

Human gunsmiths: gunpowder, brass and clockwork. Their castle is brick and timber with iron-banded gates: quick to build and repair, but thinner walls. Medium difficulty, balanced between both ways to win.

| Weapon | How it plays |
|---|---|
| Long gun | A cannon. Fast and flat; the wall breaker. |
| Mortar | A high arc with a fuse you set: burst over minions, or bounce a shell behind a wall and let it blow there. |
| Chain shot | Two balls on a whirling chain, and the chain itself sweeps a path as wide as it is: it mows down ranks, knocks ladders off walls and sweeps gun crews away (the gun that silences guns); weak against stone. |
| Swivel gun | Grapeshot at short range: the last line against minions at your walls. |

| Minion | Role |
|---|---|
| Pikemen | Cheap line infantry. |
| Sappers | Carry powder kegs to the enemy walls to blow a breach. Shoot one on the way and the keg blows up among their own side. |
| Ladder crews | Scale intact walls. |
| Musketeers | Shoot enemy minions from range. |

| Building | What it does |
|---|---|
| Powder Mill | Makes powder (0.5 charges a second; since 3.3 no gold); unlocks fused shells. |
| Magazine | Stores powder (up to 120) and sells it, 20 charges for 60 gold; blows up when shelled with powder in it. Every castle starts with one. |
| Foundry | Weapon upgrades: heavier balls, rifled barrels for tighter shots. |
| Spotter's Tower | 180 gold, plots 5 to 8 (3.5): a timber watch platform 12 m high with a spotter and his glass. While it stands marks last 240 s and every gun shares them, he reads out how far off the thing under your cross is, and the mason's eye reads the enemy's castle. |
| Signal Tower | Unlocks the abilities below. |

| Ability | What it does |
|---|---|
| Barrage | Every manned and unmanned cannon fires at the point you mark. |
| Smoke screen | Hides your castle from the enemy's aim help for 20 seconds. |
| Powder trail | Lays kegs along a route and lights them as a wave passes. |

As built (phase 5, 5.4): the long gun, the mortar, the chain shot, the swivel gun and, their one engine without powder, the trebuchet, which takes them two minutes to put together; companies of eight, every 25 seconds. The abilities are not built.

### Graniteborn

Stone giants and the people who live alongside them. Enormous strength, slow tempo. Their castle is granite in huge blocks: very sturdy, slow to build and repair, and (because the blocks are big) cheap to simulate. Easy to pick up, because the shots are big and forgiving; mastery is in the terrain, with rolling lines, landslides and quake timing. Leans towards toppling the keep.

| Weapon | How it plays |
|---|---|
| Boulder catapult | A huge stone that keeps rolling after it lands, crushing a lane of minions; devastating when it hits a wall. |
| Giant's sling | A giant whirls a boulder on a chain and you choose the moment to let go: timing sets the angle and power. The skill weapon. |
| Quake drum | Sends a ground wave down a route: knocks minions over, shakes already-cracked masonry down, sets off landslides on slopes. Medium range. |
| Shard thrower | Sprays stone splinters at short range against minions at your walls. |

| Minion | Role |
|---|---|
| Handlers | Cheap infantry. |
| Stone giant | Slow and huge. Smashes walls with its fists; falls apart into rocks when killed. |
| Rock rollers | Push boulders down a route ahead of a wave. |

| Building | What it does |
|---|---|
| Quarry | Income; faster repairs. |
| Giant's Hall | Trains giants. |
| Rune Stone | Unlocks the abilities below. |

| Ability | What it does |
|---|---|
| Landslide | Brings down a marked slope. Needs the right terrain. |
| Raise rock | Lifts a ridge of rock across a route for 30 seconds, blocking minions and shots. |
| Petrify | Your cracked walls set hard for 20 seconds: much harder to knock loose. |

As built (phase 5, 5.4): the castle of great stones; pikemen in companies of twelve, every 32 seconds, and barracks for a fifth less; swivel guns and two catapults, no long gun and no mortar. **Giants** walk with every third company, two of them at most (one there is no room for comes with the next company there is; a third can be hired): eight metres and twenty tonnes of old mossy stone, fifteen bodies and fourteen joints with muscles in the physics engine, so whatever happens to him happens. A ball in the leg puts him on that knee; he gets up again, limping; the third time the leg is gone and he comes down like a tower on whoever is there. A trebuchet's stone in the leg does it at once. Pikemen at his ankles wear a leg out, and he stamps on them and sweeps them away. An arm or a head may come off, and he goes on. He wades the stream beside the bridge (no bridge would bear him), takes the wall apart from the top by hand, a stone at a time, steps through, and from the yard he throws two tonne stones at the keep until it falls. **One of your own you may ride** on his way there: he stands when you want to throw, breaks a boulder out of the ground, and you say where and how hard; that is their long gun. The quake drum, the shard thrower, the rock rollers, their own buildings and the abilities are not built.

Later races: Tidebound (water and ice) and Lodestar Order (magnetism and gravity), as proposed in `docs/plan.md`.

## 11. Co-op: hold the keep (after the MVP)

Two players defend one castle against waves of attackers: a tower defence where every attacker is a physics problem, not a hit-point bar. Each enemy is defined by its mass, shape, armour and the way it moves, so the right answer changes from wave to wave: a shot that scythes through pikemen bounces off a shield wall, and a wall that stops infantry is exactly what a ram wants. Solo versus an AI castle stays as its own mode.

**The map.** Your castle on high ground, attackers entering from one to three approaches (the same terrain generator as the duel, not mirrored). Waves come in rounds of about 60 to 90 seconds with a short lull between them for building and repairs. A run is 12 to 20 waves, about 20 to 30 minutes.

**What attackers do to your castle.** Attackers win by physics too: rams and sappers breach walls, giants and trebuchets bring down towers, climbers get over intact walls, and the run is lost when the keep's banner falls or the attackers hold the courtyard for 20 seconds. Your own shots can drop your own towers on them (and on your own buildings).

### The roster

Every enemy below is a different physics problem. Numbers are starting points; the roster lives in data files.

| Enemy | Its physics | How you counter it | What it does to your castle |
|---|---|---|---|
| Levy | Light (70 kg) single body, ragdolls easily | Anything: grapeshot, chain shot, falling rubble | Little on its own; fills breaches and storms the courtyard |
| Shield wall | A rank of 8 to 12 locked together by joints; big tower shields are heavy plates that deflect shots and make shallow hits ricochet | Hit the flank or drop shells behind it (mortar fuse); a steep plunging shot breaks the lock; a heavy ball at the right angle tears a gap | Escorts rams and sappers to the wall untouched |
| Armoured knight | Heavy (140 kg) with plate armour: glancing hits ricochet off, only near-square hits knock him down | Square, heavy, close hits; or knock him off a bridge or ledge | Holds breaches, kills your repair crews |
| Cavalry | Rider and horse as two linked bodies, fast (12 m/s), big momentum; the rider is thrown when the horse falls | Lead the shot; caltrops and craters trip horses; a fallen horse blocks the road for the next riders | Reaches the walls first and rides down gate crews |
| Swarm | 30 to 60 tiny, light bodies (goblin-sized) spread wide | Splash, not precision: mortar air bursts, swivel guns, landslides | Climbs rubble anywhere; floods the courtyard if ignored |
| Climber | Grapnel on a rope (a jointed chain) hooked to a merlon | Cut the rope with chain shot or shoot the merlon off; a falling climber knocks the ones below off | Gets over intact walls; opens the gate from inside |
| Ram | A heavy log on a wheeled frame under a roof that sheds glancing shots; rams the gate with real impulses | Break a wheel to stall it, set the roof alight later, or drop masonry on it | Breaks gates and walls with repeated hits |
| Sapper | Carries a powder keg; the keg explodes when hit | Shoot the keg on the way and it blows up among its own side | Blows a breach where it reaches the wall |
| Siege tower | A tall timber tower of jointed sections pushed on wheels; it collapses section by section | Hit the lower sections to topple it, ideally onto the wave behind it | If it reaches the wall, a ramp drops and a wave crosses onto your walls |
| Trebuchet | A counterweight engine set up out of your easy range, with real arm and sling physics; it throws boulders that knock your masonry loose like your own shots | Long-range trick shots, a mortar at full charge, or a sortie of your minions | Takes towers apart from a distance; forces you to repair |
| Giant | Huge (2 to 3 t) jointed body, slow; only big impacts stagger it | Make it fall: hit a knee, drop a tower on it, start a landslide under it; its body becomes cover for the next wave | Tears stones out of walls with its hands, throws them |
| Digger | Tunnels under the terrain and changes the height field: trenches for cover, mines under walls | Spot the spoil heaps; shell the tunnel line to collapse it; a flooded or blocked tunnel stops them | Undermines a wall section, which slumps and falls |
| Bridge crew | Carries planks and lays a bridge across a ditch or river | Shoot the bridge, ideally with a crew on it | Opens a new approach the wave director can use |
| Shaman (late) | Raises a ward that bends shots near it, or makes the ground slide | Shoot it first: it is light and exposed | Turns the terrain against your defences |

Rules that keep the roster honest:

- **Armour is geometry, not a multiplier.** Shields and plate are real colliders with their own restitution. The angle of the hit decides whether a ball ricochets, glances or knocks the target down, so a trick shot can bounce off a shield into the next rank.
- **Formations are joints.** A shield wall is bodies held by breakable joints; enough force at one point breaks a gap and the rest fall into disorder.
- **Bodies stay.** Dead attackers, wrecked engines and fallen giants stay as physics debris (frozen once settled), so the battlefield fills with cover, ramps and blockages that the next waves must deal with.
- **Engines collapse for real.** Siege towers, rams and trebuchets are jointed timber that breaks into pieces, using the same freeze and thaw as masonry.
- **Budget aware.** A wave carries a physics cost (bodies, joints, ragdolls), and the director keeps the peak under the weakest device's budget.

### The wave director

Waves are built from the roster by a deterministic director (seeded Rng, so both players see the same run):

- Each wave has a **budget** that grows with the wave number, and each enemy has a cost.
- The director picks a **theme** per wave and **combines** units into packages that need two answers at once: a shield wall escorting sappers (break the shields or hit the kegs), cavalry with climbers behind them, a giant pushing a siege tower, a swarm screening a trebuchet, diggers under covering fire.
- It **reads the castle**: it targets breaches and weak sections, sends climbers to intact walls, and picks approaches your weapons cover least.
- It **reads the battlefield**: blown bridges, craters and rubble change which approaches are open and what can cross them.
- **Boss waves** every fifth wave: a pair of giants, three siege towers at once, a trebuchet battery.
- **Pressure** adapts slowly to how the defence is doing, within limits, so a strong team is pushed and a struggling one gets a lull.

### Roles

- **Gunner** rides the weapons, as in the duel, with full aim help. The fast reactions: picking off sappers, breaking shield walls, leading cavalry.
- **Steward** runs the castle: builds and upgrades in the lulls, sends repair crews to breaches, sets traps (powder trails, caltrops, oil), places barricades, calls abilities, and orders the castle's own minions to sortie or hold a breach, mostly from the overview with mouse, keyboard or gamepad. The Steward can also man a weapon, and the roles swap at any time.
- Both see a shared **threat strip** at the top: the next wave's packages and the approaches they will use, so the team can plan in the lull.

### Scoring

- The run's score is the waves held, plus points for kills (more for trick shots, collapse kills and engines destroyed), minus castle damage at the end.
- Medals per wave for clean defence (no breach), and per run for the best trick shot (saved as a replay, since a run is just its inputs).
- A shared high-score board per map and difficulty, kept by the room later; in the first version, on the device.
- Difficulty: Squire, Knight and Warlord change the wave budget growth and the aim help, never the physics.

## 12. Controls (default bindings)

| Action | Keyboard and mouse | Keyboard only | Gamepad |
|---|---|---|---|
| Aim | Mouse | W A S D (Shift: fine) | Left stick (right stick: fine) |
| Fire, or hold to charge | Left click | Space | Right trigger |
| Zoom the sight | Right click or scroll | Z | Left trigger |
| Switch weapon | 1 to 5, Q and E | 1 to 5, Q and E | Bumpers |
| The gun's other rounds, one after another (3.7: hot shot; the fire shell, the smoke shell); Shift with it, the spin on a ball | R, Shift+R | R, Shift+R | X |
| Overview | Tab | Tab | View button |
| What the gold goes to first: men, guns, walls (bought by hand: the build wheel) | B | B | Y |
| Mark where your shot landed; fire for effect at a mark | T; F then the mark's number | T; F then the number | (not bound yet) |
| The mason's eye (3.4): how near the keep or tower under your sight is to falling, and which way (in the overview: every structure of yours, and the enemy's under the mouse; the enemy's only while your spotter's tower stands, 3.5) | Hold C | Hold C | (not bound yet) |
| Masons on or off by kind: gate, walls, towers, keep, works | Alt+1 to 5 | Alt+1 to 5 | (not bound yet) |
| The household (3.6): who stands at each station, the reserve, who is replaced first | J | J | (not bound yet) |
| Abilities (later) | to be bound (T and F now mark and fire for effect, G grows the minimap, H is Controls) | | X, then pick |
| Orders: advance, hold, push | Ctrl+1, Ctrl+2, Ctrl+3 | Ctrl+1, Ctrl+2, Ctrl+3 | D-pad left (in turn) |
| Route of your next waves | L | L | D-pad right |

**What is on the screen** (phase 4). Two rooms:

- **At the guns**: the valley, one line at the top (the order, or the two keeps and the clock), your guns along the bottom with a ring that fills as each loads, the wind, the purse where there is gold to spend, and one line at a time from Sergeant Tallow, who tells you what matters. The key for the next thing you have not done yet shows under him until you have used it.
- **At the war table** (Tab): the valley as a hand-coloured map, with everything about running a castle on it: orders, roads, repairs, the household, building.
- A siege shows only the parts it needs. F fires the volley in one press: every gun that can reach it fires where your last shot fell (it sets the mark by itself; T still only marks).

## 13. Look and sound

### The march's look (phase 4)

The world stays Gritty in its bones (real stone, low light, smoke), under eight lights: first light, high summer, harvest, rain on the wind, golden evening, red dusk, moonlight and deep winter. Snow lies on what faces up, rain darkens stone, lamps and braziers burn at night, and smoke takes the light of the hour. A lord's cloth and stone colour his castle, his men and his flags.

The pages are printed matter: paper, black ink and one red. Behind every page stands the live valley drawn as a copperplate engraving, and when you take the field the paint floods into it. Type is IM Fell English, with Barlow for keys and figures. No glass panels, no glow.

### Art direction: Gritty

The owner and Kat chose Gritty from the three lab styles. The game ships Gritty only; Warm and Low-poly stay in the lab as references and are not maintained.

**Mood.** A grim, cold siege late in a hard campaign: wet stone, mud, smoke drifting across the valley, the light of a low sun through haze. Heavy and believable rather than cartoonish, but never murky: the player must always read the battle (pillar 4).

**Palette.**

- Ground: muddy olive and grey-brown grass, darker trodden earth on the routes, wet black mud in craters.
- Stone: cool grey granite and limestone with green-grey lichen low down; Ashwright brick in dull red-brown with soot above every gun port; Graniteborn granite in heavy blue-grey.
- Wood: weathered grey timber, darker where wet; iron bands near black with rust.
- Sky: overcast blue-grey, a warm band near the horizon at dawn or dusk.
- Accents, used sparingly so they read: team colours on banners and minion tabards (Ashwright oxblood and brass, Graniteborn slate and ochre, attackers in co-op in sickly yellow-green), muzzle flashes, fire and fuse sparks in hot orange.

**Lighting.**

- One low key light (the sun at 10 to 25 degrees) with long shadows, and a cool sky fill. Shadows are what make masonry and craters read, so they are kept on every tier (cheaper on Low).
- Aerial perspective: distance fades to the haze colour, which separates the near castle from the far one.
- Time of day and weather are per map (overcast morning, stormy dusk, light rain); fog density is capped so the enemy castle stays readable.
- Tone mapping is filmic with gentle contrast; bloom only on fire, flashes and sparks.

**Materials.**

- Everything is generated in code from noise: stone faces with chipped edges and colour variation per block, mortar lines, grime that collects low and under ledges, wetness darkening at the base of walls.
- Damage shows on the surface: fresh breaks are lighter and sharper than weathered faces, and impacts leave soot and scorch.
- Realism without an artist means believable surface detail on simple shapes. CC0 photo textures (for example from Poly Haven or ambientCG) are allowed for detail maps such as stone, mud, bark and plaster, committed under `assets/textures/` with a `LICENCE` note per file (source, author, CC0). Procedural colour and wear still go on top, so no two blocks look stamped.
- Characters: low-detail bodies with strong silhouettes and painted cloth and metal; the physics shapes are simple capsules, so the look carries the detail.

**Readability rules.**

1. Silhouettes first: every unit type is recognisable as a black shape at 100 m (shields, lances, kegs, ladders, engine frames).
2. Team colour lives on large surfaces (banners, tabards, shields) and stays saturated against the muted world.
3. Threats glow: lit fuses, burning kegs and incoming boulders carry a small warm light so they read through smoke.
4. Aim help and interface marks use a cold white with a dark outline, never the warm effect colours.
5. Loose, about-to-fall masonry gets a subtle dust trickle, so you can see what is about to come down.
6. Smoke and dust thin out near the aim line and the crosshair, so effects never hide a shot.

**Gore.** Three settings (phase 5): all of it (the rule), a little (spray and stains, bodies drawn whole), none (dust, bodies drawn whole).

- It is paint, not anatomy. Drops are strokes that fly the way the blow went and leave a stain where each of them lands; a stain is a blot with a few fingers, near black in the middle and red where it is thin; on a wall it runs. What is broken spurts in beats for a few seconds; whoever lies still has a pool under him.
- Fresh blood is a deep crimson, in two minutes it is brown. It stays for the battle: the turf soaks up what the stains no longer hold, so the ground before a gate tells what happened there. Coats and faces wear it in splashes, never so much that a man's side cannot be told.
- A stump gets a cap of flesh and a knob of bone. No organs, no slow lingering, nobody crawling.
- Showing it is cosmetic: the setting never changes the simulation, so it is safe in online matches. (The tearing itself is part of the match and is the same for both.)
- Four dry lines from the sergeant, once a battle each, and the butcher's bill on the end page.
- Kill cams (section 5) favour the gruesome moments: severed limbs, bodies thrown far, collapse kills. With less gore they show the same falls whole.

### Assets and sound

- **Assets**: no artist. Castles, terrain and foliage are generated in code; detail textures from CC0 libraries; characters from free asset packs or AI-generated models, with their licences committed alongside.
- **Sound**: free libraries plus procedural impacts that vary with material and mass. Gritty mood: low drums, wind, distant shouting; no heroic fanfare.

## 14. Technical architecture

- **Monorepo** (TypeScript, npm workspaces), with packages that may depend on each other only through declared imports, as in Castle Artillery:
  - `core`: deterministic maths, the random generator, shared types.
  - `sim`: physics world, masonry, projectiles, minions, terrain.
  - `rules`: economy, buildings, waves, winning.
  - `content`: races, weapons, castles as JSON.
  - `ai`, `net`, the client app (rendering, input, interface), and the server.
- **Simulation**: the Rapier deterministic build runs in a worker at a fixed 60 Hz and owns all gameplay state. The main thread renders interpolated transforms and the cosmetic layer.
- **Netcode**: deterministic lockstep.
  - Each player sends inputs every tick, batched.
  - An adaptive input delay of 3 to 8 ticks (50 to 130 ms) hides latency. Aiming and the camera respond instantly; a fire command carries the exact aim and enters a few ticks later, covered by the fuse and recoil animation.
  - Both machines exchange a state hash every second to catch desyncs. On a desync the host sends a world snapshot.
- **Rooms**: a Cloudflare Durable Object relays inputs over WebSocket. Peer-to-peer comes later, if latency calls for it.
- **Rendering**: Three.js WebGPU renderer with a WebGL2 fallback, instanced masonry and procedural materials, in the Gritty style only. On first launch, a quality tier is chosen automatically by the same benchmark the lab runs.
- **Content is data**: weapons, minions, buildings, races and castles are JSON files, with behaviour in small modules.
- **Testing**:
  - A determinism check runs scripted matches in Node and compares state hashes with references (`lab/scripts/bench-node.ts` is the seed of this).
  - Headless browser runs check the pages.
  - The lab page checks real devices.
- **Hosting**: Cloudflare, with a preview link per branch, as in Castle Artillery (to connect later).

## 15. Build phases

Each phase ends with a playable, deployed version.

0. **Lab** (done): device test, three art styles, masonry destruction, determinism across browsers and chips.
1. **Sandbox** (planned in `docs/phase-1.md`):
   - The production monorepo with enforced package boundaries.
   - An Ashwright castle facing a target castle in the Gritty style, with all four weapons and real ballistics (drag, wind, spin, the chain shot as two linked balls).
   - Aim help, sight zoom, the shot camera, craters, a wind gauge, and test minions that ragdoll.
2. **A full match versus the AI** (done, `docs/phase-2.md`):
   - Build plots, buildings, gold and upgrades, repairs.
   - Barracks and waves with flow-field paths, orders, routes that physics can close.
   - Both win conditions, the AI castle, and the guided first match.
   - Online 1v1 in lockstep, brought forward: it runs over the claude.ai artifact's room. Cloudflare rooms and invite links are still to come.
3. **One game** (`docs/phase-3.md`; each milestone has its spec under `docs/phase-3/`): the parts of a match made to depend on each other, in this order:
   - the observatory (AI matches by the thousand, measured against targets; done in 3.1: `npm run observe`, `observe:quick`, `observe:openings`, `observe:prices`);
   - range and register; powder; the keep that falls by engineering (done in 3.2 to 3.4);
   - machines; the household;
   - elements (fire and smoke: done in 3.7; water and mud still to come); the day (weather as the match's clock);
   - the valley as a board; armies with nerve and engines; the arsenal;
   - sieges for one (the Master Gunner's exam, the Daily Siege);
   - two seats (co-op in one castle, then the wave defence of section 11).
   Alongside, on the page only: the shot as a show (the impact cam, replays, a film of each match), the steward's ear (orders typed and spoken), and the look.
4. **The march** (`docs/phase-4.md`; built out of turn on the owner's word, December 22): eight sieges as a campaign (and five more on a second road, with 3.7), today's siege, the page rebuilt around one thing at a time, and the look. It takes the first form of the sieges for one (3.12); the exam and forts as data are still to come.
5. **Graniteborn**: the second race, with landslides and quakes.
6. **Later** (`docs/future.md`): the Castle Architect and sieges by post, the March's longer form (a run with a train that carries on), more maps, 2v2.

## 16. Open questions

- How lockstep feels over a real connection (needs Cloudflare).
- Castle distance and match pacing: phase 3's targets (`docs/phase-3.md`) now say what pacing to aim for, and its observatory measures it. The first measures (3.1): Knight mirrors last a median 5.2 minutes and all end by keep; castle 0 wins 47.3% of 400 mirrors (no side bias); one opening (an early economy and Foundry) beats the stock Knight 8 of 8.
- The final name: Keepfall is the working title, and the repo's name counter-shot is to go. Candidates are under Name in `docs/plan.md`.
- Each phase 3 spec ends with a short "For the owner" list of choices that are the owner's.
