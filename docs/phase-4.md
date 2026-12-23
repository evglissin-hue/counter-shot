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

- `front.ts`: the pages (title, road, brief, end, skirmish, pause). `field.ts`: all the page shows at the guns. `voice.ts` and `beats.ts`: what the sergeant says, and when; `reword()` turns the match's old notes into his words or drops them. `hints.ts`: one key at a time, gone once used. `charge.ts`: the mortar's charge as an arc round the sight. `progress.ts` and `today.ts`: what is kept in the browser. `march.css`: paper, ink and one red. The faces are IM Fell English and Barlow Semi Condensed, served from the build (no outside font host).
- F is the volley in one press: a mark where your last shot fell and every gun that bears on it. T still only marks.
- The build menu is a page of the ledger by your purse, with the battle in view. It lists only what can be had: one row for the next empty place on the wall, one for the second mortar, upgrades once there is a foundry.
- The war table is the overview drawn as a hand coloured map; orders, roads and repairs lie on it, and the household is a muster roll at its side.
- The three seals lie under the order while you fight: wax while it is still yours to keep, a dotted ring for one still to be done, faint once lost.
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

- `moods.ts`: eight lights as data (sun, sky, fog, stone, leaf, cloth, lamps, snow, rain). A skirmish is fought in one of them or as the day turns.
- `weather.ts`: snow that lies on what faces up, wet stone, firelight, and smoke that takes the light of the hour. `fall.ts`: rain and snow. `dressing.ts`, `pennants.ts`, `braziers.ts`: castles somebody lives in.
- `ink.ts`: the engraver, a post pass. It costs one branch while it is off.
- `teams.ts`: a lord's cloth and stone colour his castle, his men and his flags.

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
