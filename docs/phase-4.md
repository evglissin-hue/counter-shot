# Phase 4: the march (one thing at a time)

The owner's word (December 22): full artistic freedom to change, remove, add or redesign, with one complaint to answer: the game "could be a little bit overwhelming at times". This file says what was made of that, why, and what to look at next.

## The idea

Phase 3 made the parts of a match depend on each other. It also put all of them on the table in the first minute: eight guns, powder, gold, eight plots, three roads, five kinds of repair, crews, organs. The rules are good; the way in was not. So:

1. **One thing at a time.** A campaign of eight short sieges. Each teaches one thing, and nothing is on the screen before the siege that teaches it.
2. **Two rooms.** At the guns you see the valley, your guns and one line. Everything about running a castle is at the war table (Tab), which is a map.
3. **One voice.** Sergeant Tallow says what matters, one line at a time. The old notes, trails, strips and cards are gone from the picture.
4. **A place with weather.** Eight lights, from first light to deep winter, and the same castle never looks the same twice.
5. **The living engraving.** Every page (the title, a siege's order, how it ended) is the live valley drawn as a copperplate. Take the field, and the paint floods in.

## What was built

### The march (`packages/content/src/march.ts`, `packages/rules/src/siege.ts`)

Eight sieges as data: a lord, a light, a brief of three lines, an order, one new thing, three honours (seals), the guns and buildings each side has, what already lies in ruins, the script's companies, and who commands the other castle.

| | Siege | Light | New | Order |
|---|---|---|---|---|
| I | The Toll Tower | first light | the long gun | Bring down both his towers |
| II | The Ford | high summer | the swivel gun and the chain shot | Hold the castle until the bell |
| III | The Powder House | rain | the mortar | Blow up the powder magazine |
| IV | Through the Gate | harvest | the war table and your companies | Break the gate, then send your companies in |
| V | Four Brothers | moonlight | the volley | Silence all four of their guns |
| VI | The Long Winter | deep winter | gold and building | Topple his keep or storm his courtyard |
| VII | The Mason Lord | red dusk to night | the mason's eye, and powder that runs out | Fell the keep |
| VIII | Keepfall | night to dawn | everything | Bring him down |

`SiegeRules` travels inside `MatchOptions`, so a siege replays from its log like any match. A match without siege rules is unchanged: no pinned hash moved, no rules version was raised. `SiegeShows` says which parts of the page a siege needs.

Whatever the goal, felling their keep or storming their courtyard also wins, and losing yours loses. A siege has no time limit but the match's own.

### Today's siege (`packages/content/src/daily.ts`)

One a day, drawn from the date: a magazine in a new place, three towers, three or four guns, or a keep and two mortars, in the day's wind and light, against one of fourteen lords. The fewest shots win, then the quickest. The page keeps your week and gives you a line to send a friend.

Its seals (first, second, and the time for the third): magazine 6 and 3 shells, 2:00; towers 10 and 6 shots, 2:30; guns 8 and 5, 2:30; keep 18 and 12, 3:00. They were set from the stand-in hand below, which is steadier than a person and slower to learn.

### The page (`apps/game/src/march/`)

- `front.ts`: the pages (title, road, brief, end, skirmish, pause). `field.ts`: all the page shows at the guns. `voice.ts` and `beats.ts`: what the sergeant says, and when; `reword()` turns the match's old notes into his words or drops them. `hints.ts`: one key at a time, gone once used. `charge.ts`: the mortar's charge as an arc round the sight. `progress.ts` and `today.ts`: what is kept in the browser. `march.css` (the field, the table, the slips) and `pages.css` (the pages): paper, ink and one red. The faces are IM Fell English and Barlow Semi Condensed, served from the build (no outside font host).
- F is the volley in one press: a mark where your last shot fell and every gun that bears on it. T still only marks.
- The sergeant spends the gold (version 34; "Three words for the gold" below). Bought by hand (a switch in the settings), the build menu is a page of the ledger by your purse, with the battle in view. It lists only what can be had: one row for the next empty place on the wall, one for the second mortar, upgrades once there is a foundry.
- The war table is the overview drawn as a hand coloured map; orders, roads and repairs lie on it, and the household is a muster roll at its side.
- The three seals lie under the order while you fight: wax while it is still yours to keep, a ring for one still to be done, struck once lost. On the pages each has what it is for pressed into it (`art.ts`).
- A page is set in one unit (a nine hundredth of the screen's height), so it is whole on any screen without scrolling. It has one red block, the way on; a title page has its contents under that.
- Each siege has an engraving of its own (`vignettes.ts`, cut by `engrave.ts`), on its order and on the map of its road (`roadMap.ts`). All of it is bare print until the castle is taken; then the colourist has been there. The map is a leaf turned over the picture, and lays itself out by how many castles its road has (`lay`).
- What stands in more than one engraving (rough stones, tree trunks, giants, a cow) is in `props.ts`.
- A skirmish is between two nations, chosen by two shields (`shields.ts`): a card for each side with its castle (`castleCuts.ts`), its arms and what it is good at, turned over by a press; the corner bent up says that it can be. They are kept in the browser. In the room where friends meet there is one card, your own; the host's page settles the pair and both pages begin with that (`pairUp`), so a guest who has said nothing plays the nation the host does not have. The duel and the day's siege have no shields. In the world each castle bears the arms on its shield.
- At the guns everything is chalk of one weight and three sizes of type, with a line under whatever fills (a gun loading, the gold, a count), and what has not changed for six seconds goes quiet. A hill to be kept is drawn, with a flag on it in the colour of whoever has it, and a line under it while others are taking it. The gun up there has a hill under it in the row, and the last key (9, or 0 where a trebuchet may be bought as well).
- When the next pay wagon comes is said by the purse at the war table and nowhere else. On the plan of the valley (G) a giant is a dot with shoulders; at the war table he is a sign on the pennant of the company he walks with (`withGiants` in `overviewMarks.ts`).
- The title turns slow plates of two AI castles at war.
- A replay of a siege is shown in its own light and colours, with its order and seals at the top.
- The mouse is the gun's while you are at it. A menu, a page or the war table frees it, and the gun has it back when they close, without a click. Esc pauses a battle against the game in one press. Where a browser will not give the page a mouse at all, the hint names the keys.
- The film of a battle (its best moments) is offered on the last page, and is a book of plates: a title page with the place, the lord and how it ended, then each moment between two bands of paper with its caption. A saved film looks the same.
- "Take a picture" is on the pause page and on a battle's last page (O does it too, and in a replay). The world stands still, the camera is free (drag, W A S D, Q and E, the wheel; on a phone one finger looks and two walk), and the picture can be painted, engraved or hand coloured. It is saved 2,400 pixels wide as a plate from the game's own book, with the place, the foe and the day printed under it (`drawPlate` in `film.ts`, `still` in `GameRenderer.ts`).
- "All the numbers" is a page of the ledger with only the rows in which something happened.
- It can be played on a phone, either way up: drag to aim, hold the red button for the mortar, pinch or the glass to look closer. Laptops stay the platform it is tuned for.
- The guided match, the coach, the threat strip and the old HUD are no longer reached from the page. Their code still runs in part and can go once the owner is happy with this.

### How much he says

The complaint was too much at once, so what may be on the screen is rationed, and the rations are tested (`apps/game/test/march.test.ts`):

- The sergeant says nothing about what a siege does not have (no gold, no masons to pay; no companies, no signal mast): `talkOf` in `voice.ts`.
- He breathes: a line that can wait waits three and a half seconds after the last one. A line said before waits longer each time (9 s, 18, 36, up to 75). A reminder to act comes three times and then he lets it be.
- A key is hinted at for nine seconds, twice in a battle at most, with twelve seconds before the next; only what nothing goes on without (take the gun, aim and fire) stays up.
- A shot has one result: a trick shot's name with the count under it. Fewer than twenty stones are not counted out loud.
- New feats wait for the last page. So do the seals' names; in battle they are three dots of wax.

### The look (`apps/game/src/render/`)

- (How the world itself is drawn has changed since: see "The painted world" below.)
- `moods.ts`: eight lights as data (sun, sky, fog, stone, leaf, cloth, lamps, snow, rain). A skirmish is fought in one of them or as the day turns.
- `weather.ts`: snow that lies on what faces up, wet stone, firelight, and smoke that takes the light of the hour. `fall.ts`: rain and snow. `dressing.ts`, `pennants.ts`, `braziers.ts`: castles somebody lives in.
- `ink.ts`: the engraver, a post pass. It costs one branch while it is off. Near things are cut with a broad burin and far ones with a fine one; no shade is so heavy that no paper shows, what is darker is crossed. Where a page has its words, and along the edges of the sheet, the lines run out into bare paper (`margin`). Taking the field, colour runs over the print from where you pressed, and the print goes under behind it; a castle you have taken keeps some of its colour on the last page.
- `teams.ts`: a lord's cloth and stone colour his castle, his men and his flags.

## The painted world (version 32)

The owner's word (December 23): "let's continue with further quality & visual developments, make it even nicer". So this round is the picture only: no rule, no pinned hash and no online version changed, and the worker's built file is the same byte for byte.

What it follows:

- **Everything is painted.** Leaves, turf, clouds, smoke and arms are strokes on a handful of sheets drawn at load by plain code (no image files). A shape reads from across the valley first and gains detail as you come near; nothing is a ball, a cone or a flat blot.
- **What is fixed to a castle belongs to one stone.** Mouldings, ivy, banners and shields go where their stone goes, so a breach tears them off with the wall (`riders.ts`).
- **Light in the shade.** Leaves, brick, timber, cloth and guns take back a little of the light around them, so nothing turned from the sun is black.
- **The shot comes first.** Smoke opens a clearing at the crosshair, measured at the pixel, and nothing new stands between you and what you aim at. The dots of the aim's flight keep clear of one another in your eye, where they used to run together into a black cord over the very stones you aimed at (`flightDots.ts`).
- **A page is mostly paper.** The one complaint about the game has been that it can be too much, and its busiest screens were drawn ones: every shade was ruled in black. A plate now raises its light until lit ground is bare paper, by moonlight as by day (`plate` in `moods.ts`), and cuts far things lighter, so a castle stands clear of the woods behind it.

| What | Where (`apps/game/src/render/`) |
|---|---|
| Trees, birches, bushes, gorse, fallen trunks and stumps of painted leaves, full from every side, their far cards painted from the same strokes; in winter the leafy ones are bare twigs | `leafAtlas.ts`, `treeShapes.ts`, `plantMaterial.ts`, `treeRaster.ts`, `treeCards.ts`, `scatter.ts` |
| Ground in strokes at three sizes, roads and mud with an edge of grass blades, crags read along their face; grass near you, a meadow with flowers over the field; turf with a body, so that every tussock has a lit side and a shaded one | `turfSheet.ts`, `swardSheet.ts`, `groundPaint.ts`, `terrain.ts`, `grassCards.ts`, `grass.ts`, `meadow.ts` |
| The lie of the land, laid out once as either gunner sees it (`a` metres to his left, `v` metres ahead of the middle of the field) and painted into two small maps that the ground, the grass and the planting all read: woods with edges and clearings, walled fields, hay, flowers, hollows, the ways of carts and sheep. What is to be kept off a new road or hill: `routeEdge` in `valleyWays.ts` | `landCover.ts`, `planting.ts`, `valleyWays.ts` |
| Far things that tell where we are: a farm with its smoke, a mill that turns, a church, a gallows, dry stone walls, haycocks, all one mesh | `farShapes.ts`, `landmarks.ts` |
| Crows on the grass and sheep in the meadow until the first shot; the sheep are a pure function of the clock and of when they took fright | `wildlife.ts`, `flocks.ts`, `birds.ts`, `herd.ts`, `sheep.ts` |
| Rocks cut from planes, with worn edges and moss | `rockShapes.ts` |
| Heaped clouds lit from the sun's side; a clear stream over pebbles, with bulrushes, a wake behind every post and stone, and ice along its banks in deep winter | `heapPaint.ts`, `cloudSheet.ts`, `cloudHeaps.ts`, `stream.ts` |
| Smoke and dust as billows that roll, are eaten away and rest on the ground; fire with heat in it; real flames on the braziers | `puffSheet.ts`, `billow.ts`, `bursts.ts`, `burstKinds.ts` (every kind of burst as data), `braziers.ts` |
| What is seen when something strikes, bursts or is fired: one place throws the right star, strokes, puffs, bits and sparks for each, in the voice of what was struck; shards tumble, hop, slide and lie; a shot marks the turf where it touches | `blows.ts`, `voices.ts`, `strokes.ts`, `strokeSheet.ts`, `debris.ts`, `sparks.ts`, `flight.ts`, `touches.ts`, `blink.ts`, `pool.ts` |
| Soldiers, masons and gun crews modelled as men of the pike and shot years, with kit and hats, each dressed and standing his own way; a company's colours on the pike of the man who leads it | `figureShapes.ts`, `figureModel.ts`, `figureDress.ts`, `figurePose.ts`, `colours.ts`, `minions.ts`, `crews.ts` |
| Castles with a sloping foot, piers, corbelled parapets, capped merlons, sills, jambs; ivy; half-timbered houses with leaded windows, lit at night | `trims.ts`, `trimMesh.ts`, `ivyGrowth.ts`, `ivy.ts`, `stoneMaterials.ts` |
| Walls of stones a man could lift: every lump of the simulation is two courses of cut stone in mortar, weathered over the whole wall; the keep's two rooms and what stands in them; a yard with cobbles, hay, barrels and washing | `masonry.ts`, `stoneSheet.ts`, `rooms.ts`, `furnishings.ts`, `yard.ts`, `yardPaint.ts`, `yardThings.ts` |
| What a wall breaks into: a block that leaves its place is half a dozen raw lumps that part as they fall, a breach ends ragged, splinters lie about where it stood | `rubble.ts`, `rubbleShapes.ts` |
| Each lord's arms (three coins, the ford's waves, a grenade, a portcullis, four balls, a sheaf, a chevron of cut stones, a tower; yours a ring and ball) on his flags, his walls, over his gate, cast in his guns and printed beside his siege's number | `armsSheet.ts`, `heraldry.ts`, `hangings.ts`, `march/arms.ts` |
| Bronze guns with crisp rings, bands of leaves and lifting handles, on planked platforms carried on struts, between baskets of earth; the one you sit behind made finer than the rest, with its own name cast in it; one bronze, iron, oak and rope for all of them and for the engines | `gunModel.ts`, `gunFine.ts`, `gunMaterials.ts`, `castSheet.ts`, `guns.ts` |

The war table is no longer a plate with colour on it but a surveyor's map (`chart.ts`): pale paper under a thin wash of the land's own colours, contour lines a metre apart with every fifth heavier, the road with two edges, the two paths dashed, the stream with its banks and the fine lines old engravers laid along a shore, the castles with their names written along their feet (`mapNames.ts`), and bare paper past the edges of the field. The roads your companies take are marked with red arrows, the way they march, so Left, Centre and Right show what they mean. The valley is centred in what the page's panels leave free (`setCovered` in `views.ts`), and on a phone held either way both castles and all three roads are in view, where the orders used to cover your own castle.

Tested in Node without three.js (`apps/game/test/paintedWorld.test.ts`, `treeShapes.test.ts`, `flightDots.test.ts`, `mapNames.test.ts`): the leaf sheet keeps its cover at every level, sheets close and stay inside their squares, rocks are closed bodies, men are whole and in size, trimmings, ivy and hangings sit on their stones clear of the gate and the ladders, and no two lords bear the same arms.

Measured against version 31 in software rendering, the same six places: at Low 1.19 to 1.33 million triangles a frame (it was 1.12 to 1.21) and about 9% more time in all (from 10% less to 39% more by place); at High 1.83 to 2.04 million (1.67 to 1.83) and 17 to 47% more time, most of it leaves drawn over leaves, which a real card does far better than this. Draw calls 0 to 5% more; fewer shader programs (141, it was 159). Painting the sheets takes a little over a second at load on a slow machine, and in software the first lit picture at Low came after 22 to 26 s where it was 16 to 19.5. The map and the plates were also drawn through WebGPU with a software adapter and read back. Not checked: a real graphics card, a real phone.

To hear from the owner: is it nicer, and is anything too much? Is the war table calm enough now, and are the red arrows clear? Does the first load feel longer? Does it still run smoothly on the M3 at High, and on the phone?

## The eight lights (December 26)

Each light is a picture of its own, after the painters of the game's own century, and one thing to remember it by. All of it is data in `moods.ts`, pushed into uniforms; nothing is rebuilt when the light turns.

| Light | Where it comes from | What it is remembered by |
|---|---|---|
| Golden evening | low, from the left | honey on every left side, blue in every shade, heaped clouds |
| First light | low, from the right | mist on the stream and in the hollows, the treetops out of it |
| High summer | high, from behind | deep blue, white towers of cloud, their shadows sailing over the hills |
| Harvest | from behind your right shoulder | copper woods and stubble under mares' tails |
| Rain | from behind, through a gash in the clouds | the far castle in the light and everything else in slate, shafts of light, a road that shines |
| Red dusk | the last of it, from the left | the castle and the hilltops red, the field in blue shade, the ridge on fire |
| Moonlight | from the left | the moon in its ring over the ridge, silver sides, fires on the walls |
| Deep winter | low, from the right | long blue shadows on the snow, dark woods, snow blowing off the ridges |

- **The target stands in the light.** The clouds' shade keeps off the castle that is aimed at (`spare`), the light always falls a little on its front (a test says so), and the air is clear as far as it and thickens after (`fogFrom`), so the woods behind it are paler than it is.
- **The sky goes from one side to the other** (`horizon` towards the sun, `away` across from it), and the far hills take its colour where they stand. A moon or a sunset may hang elsewhere in the sky than its light comes from (`discAz`, `discEl`): a painter's licence, so that it is in the picture and still shows the form of things.
- **Two suns never cross.** Where one light turns into another on the other side of the sky, the one goes down before the other comes up (`blendMoods`).
- **Mist lies where cold air would** (`mistLogic.ts`): over the stream and along the foot of the hills, hardly at all on the field where men are watched.
- **Nothing burns out.** What is brighter than white is held back with its hue (`held` in `post.ts`), and one curve of our own takes light to paint (`film`), at every tier.
- **Each light opens under a sky of its own** (`sky` in `moods.ts`: where the clouds stand), composed for the view from the guns; from there the wind takes it.
- Clouds are laid in with a brush: each dab keeps which way the cloud faces where it was put, so any sun can light it (`cloudSheet.ts`).

## Another coat (version 38, December 26)

The owner's word (December 26): "another round, visual improvements focused, spawn several opus max agents". Seven of them took a part each: light and colour, the valley, castles whole and broken, what a blow looks like, men, guns and engines, and the pages. The picture only: no rule, no pinned hash and no online version moved, and nothing under `packages/` was touched.

- **Light and colour:** the eight lights above, made again as pictures; mist, a moon in its ring, one curve of our own from light to paint.
- **The valley:** woods with edges and clearings, walled fields, a farm that smokes, a mill, a church in the next valley, sheep and crows until the first shot.
- **Castles:** cut stone and mortar in place of big blocks; a wall that breaks into rubble and not into boxes; rooms in the keep, a yard people work in.
- **Blows:** each says at a glance that it hit, what it hit and how well: earth in fingers, stone in shards, timber in splinters, iron in sparks. A burst lights the ground round it.
- **Men:** each with his own dress and stance, better walks and fights, and company colours that stream.
- **Guns:** bronze with rings, leaves and names cast in it, the one you ride finer than the rest; engines of worn oak and iron.
- **Pages:** engraved headpieces for every siege, a road drawn as a map, wax seals that look poured.
- The files are in the tables above; the pages' are `engrave.ts`, `paper.ts`, `roadMap.ts`, `vignettes.ts` and `pages.css` in `apps/game/src/march/`.

To hear from the owner: does it still run smoothly (the M3 at High, the phone at Low), and does any light make men or the target hard to see?

## The dry year (versions 33 and 34)

The owner's word (December 24): "continue with the further game development". That is the next milestone of phase 3, fire (`docs/phase-3/07-elements.md` has the rules and what differs from the spec), and a way to teach it: a second road.

**Why a second road.** The first eight sieges end where they should, and fire in the middle of them would have meant a ninth thing to learn in a row of eight. So the dry year is a sheet of its own behind the first: five castles, four new things (smoke came with version 34), and a last siege where all of it comes the other way. It opens when the first road is walked. Somebody who knows his guns may ride ahead ("Ride ahead all the same" at its foot); the first road keeps his place.

| | Siege | Light | New | Order |
|---|---|---|---|---|
| IX | The Timber Yard | harvest | hot shot | Burn forty-five of his timbers |
| X | Ninepins | high summer | the ball that skips | Knock down seventy of his men |
| XI | The Chandlery | moonlight | the fire shell | Burn seventy timbers in her yard |
| XII | The Open Meadow (version 34) | dawn | the smoke shell | Get your men into her courtyard |
| XIII | Rook's Hearth (in version 33: The Red Dame) | red dusk, then rain | fire, coming the other way | Topple her keep or storm her courtyard |

**How it is kept simple.**

- A siege of burning gives you the round already loaded: there is one gun, and one thing to do with it. The key for the other round (R) is hinted at only if you have put it back to cold iron.
- What a round is shows as a flame at the gun's shoulder, and nothing else is added to the picture. On a phone a tap on the gun you are at changes it.
- A count (timbers, men) is a bar under the order that also shows, paler, what is alight now and will count by itself: so you see when to stop shooting and watch.
- The sergeant points at what is left to burn when the count stands still.
- Fire is in every other battle too (a shell may set a roof alight; a Knight throws fire at yours), but nothing is said about it until something of yours burns.
- The Open Meadow gives you one gun, a mortar, and it is loaded with smoke: nothing in that siege is won by hitting anybody. A company walks up the road every 24 s and the only question is whether their three swivels can see it.
- Smoke is in every other battle too, from every gun and burst. A crew of ours that cannot see for it has a puff across it, and the sergeant says once what that means.

**How it looks** (`apps/game/src/render/fire.ts`, `fireLogic.ts`): each burning timber has flames along it by its size and how hard it burns, leaning with the wind; sparks and smoke by the heat of the whole fire, not by the piece; the big fires light the walls round them. Timber blackens from the first minute, glows in its cracks and stays black where it was saved. All of it from the simulation's own state, so a replay burns the same way.

Stand-ins, as above (three to eight seeds each):

| Siege | Hand | AI in your place |
|---|---|---|
| The Timber Yard | 3 to 5 shots, 0:49 to 1:14 | |
| Ninepins | 18 to 29 shots, 1:20 to 2:29 | |
| The Chandlery | 11 to 14 shells, 2:06 to 2:50 | |
| The Open Meadow | ten smoke shells and 44 men lost, 2:29 (one seed on the final rules); with nobody at the mortar no company got in by 4:00, 96 men lost | |
| Rook's Hearth | | in three fights as she is now or nearly: a Knight won one (6:57), lost one (4:44) and had not finished one at 12:00; between nothing and 85 of our timbers burnt. Too few to call it balanced |

To hear from the owner: is a yard on fire worth watching, and is it clear what to shoot at next? Do the two rounds need more than a flame on the badge? Is Rook's Hearth a fair end? Is it clear that the meadow is about hiding your men, and is it satisfying with nothing to hit?

## Three words for the gold (version 34)

The owner, December 25: "i think building aspects are a bit overwhelming right now". What was asked of a player with a purse, all of it while somebody shot at him: five kinds of building on eight places, each with its own places it may stand on, three kinds of gun for three places and a second mortar, eight upgrades, four sides of a keep, powder by the keg, five kinds of repairs to switch on and off, and who is replaced first in a household of twenty.

What is asked of him now is one word: **men, guns or walls**. It stands by the purse, at the guns and at the war table alike; B goes round the three, or a click or a tap says it. The sergeant spends the gold as it comes on the next thing that word stands for, and says what he is saving for ("next, a powder mill at 160"), with a line under the word that fills as the gold comes in. He puts a ruin back before he builds a new one of its kind, keeps the powder coming, tells each new barracks what to send (sappers from the second, muskets from the third), keeps the masons off what can wait while the purse is light (never, if the walls come first), and replaces first the people the word is about. Every list ends with everything, so the gold never lies about and nobody can choose wrongly, only differently.

- The lists: `packages/content/src/purse.ts` (`PURSE`, data). Who carries them out: `apps/game/src/march/purse.ts` (pure, `purse.test.ts`). He sends nothing a player could not send, so a replay and a match against a friend know nothing of him.
- The war table is down to two questions, what they do and which way they go. The masons' five switches, the muster roll and the empty places in the rack are gone from it.
- Men come first unless he is told otherwise: a second barracks is worth more than anything later. A siege in which our castle sends nobody (The Mason Lord) asks only guns or walls.
- The Long Winter, where gold comes in, teaches the word and not the price list; its seal for building five things (which now happens by itself) is one for a hundred of his men knocked down.
- A captain who would rather do it all himself has "Buy by hand" in the settings: the ledger on B, the masons, the household and the empty places are back as they were.

To hear from the owner: is one word enough to feel that the castle is yours? Is it clear what each word brings? Should the sergeant also change the word by himself when the castle is in trouble?

## Found and fixed on the way

- At Low and Medium the WebGPU renderer drew nothing valid in passes without a normal target (an empty output struct; it was so before this work too): every pass now names its colour output (`tslUtils.ts`).
- A burst dated after the frame that drew it could kick the camera right round (a negative age in the shake): clamped.
- Pages use their own lens and camera; they no longer borrow the gun's zoom, its aim arc or the impact cam.

## Checked

- `npm run check` passes with every pinned hash as it was, and `npm run check:browser` gives the same hashes in Chromium.
- Every page of the march, today's siege, the end pages, the skirmish through a whole day, the war table, the replay of a siege, and all of it on a phone held both ways, looked at in headless Chromium (software rendering, Low).
- The WebGPU path compiled and read back at Low, Medium and High with a software adapter.
- Every siege fought through in the browser by a stand-in with a person's aim, on the game's own clock, with everything the page said written down and read (that is where the rations above come from).
- `node tools/march-check.mjs` walks all of it as a player does and says ok or FAIL; it took the place of the tools for the old screen (hud-check, orders-check, guided-check, first-match-shots, overview-shots).
- The checks of the replay file, the clips, the film, the picture and the feats (`replay-file-check`, `replay-check`, `film-check`, `moments-check`) walk the new pages and pass.
- The new picture against version 30 at High, same place, software rendering: 533 draw calls against 531, 1.67 million triangles against 1.62, the same time a frame. Rain, snow, night and the engraving add a tenth at most.
- Not checked: frame rates on a real graphics card, and anything on a real phone.

## Measured

Stand-ins (`packages/ai/scripts/march.ts`: a hand that aims where the siege asks and corrects by its last miss, or an AI in your place). They show a siege can be won and about how long it takes, not that it is fun.

| Siege | Hand | AI in your place |
|---|---|---|
| Toll | 2 shots, 0:09 | |
| Ford | held to the bell in 2:00 to 2:05 with all three honours; with nobody at the guns it is lost by storm at about 2:00 | |
| Powder | 0:47 (4 shells) to 3:08 (16) | |
| Gate | storm at 1:34, 5 or 6 men lost | |
| Brothers | 1:42 to past 5:00 | |
| Winter | | Knight wins at 4:59 |
| Quoin | | Knight fells the keep at 4:55 |
| Keepfall | | as first set, a Knight lost it twice (3:52, 9:29) and a Warlord won (10:35); eased since: a Knight wins two of four (4:21, 7:38), loses one (9:39), and one is even at 15:00 |
| Today's | magazine 2 to 15 shells, towers 10 or 11 shots, guns 6 or 7, keep 10 to 18 shells | |

## To hear from the owner

- Is it still too much anywhere? Which siege, and what was on the screen?
- Are the first three sieges too easy for someone who has played for two months? The seals are meant to carry that.
- The sergeant: does he talk too much, or is he ever wrong about what you can see?
- Does the engraving suit the game, and the flood of colour when you take the field?
- Keepfall itself (VIII): hard enough, or unfair?
- Frame rates on the M3 at High in rain, snow and at night. Nothing here has been timed on real hardware; the quality test on first launch and the frame pacer should catch what is too slow.
