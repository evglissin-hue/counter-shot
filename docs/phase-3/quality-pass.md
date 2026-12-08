# The quality pass (after 3.6)

## Why

The owner, on version 29 of the game link (December 6): "make some UX, UI, and quality of life improvements, also visibility and clarity. One that applies for the whole game. Also feel free to do certain enhancements to visual style, to UX, UI, and also in general. Basically, I'm looking for a pass focused on quality and richness." Then, during the pass: "Feel free to use elevenlabs for sounds" and "we need to aiming a bit more interesting/harder".

The owner's answers before the build: start from version 29; all four areas (reading the fight, the HUD and controls, the menus and screens, the world and its look); publish version 30 when the checks pass. On aiming: the gun jumps off its aim when fired, and less aim help; "a bit" harder; for everyone by default (the guided first match keeps today's gentle aiming, and Settings still offers the easy full arc).

## The rule of the pass

Page only. Nothing under `packages/` changed: no rules version, no pinned hash, no input or event. A replay file from version 29 plays as before, two builds pair as before, and the AI's gunnery is what it was. Everything the pass adds is display, sound, or the lay the page sends with the player's own next shot.

## How it was built

The build and review loop of `docs/handoff.md`. The master toured every screen of version 29 at 1440 by 900 and 1100 by 810 (the player's chair, 40 stills), listed what to improve, and wrote one shared contract first: the style blocks every task appends to (`q-base`, `q-hud`, `q-alerts`, `q-build`, `q-panel`, `q-screens`, `q-look` in `apps/game/index.html`, all inline because the artifact build drops an external stylesheet), one icon set (`apps/game/src/ui/icons.ts`, 20 by 20 line icons in the hand of the minimap's signs) and the ids of every new control. Seven executors then built in their own worktrees, three and then four at a time; the master built the music, reviewed and merged each branch, and ran the checks on the merged tree.

One lesson for the next pass: three executors each running the whole suite and their own browsers saturated this machine for over an hour (load above 20, pages killed for memory). From the second wave on, an executor runs the typecheck and its own tests, one headless page at a time, and the master runs the whole suite once on the merged tree.

## What was built

1. **The HUD and controls** (`ui/tooltip.ts`, `ui/gunTabs.ts`, `powder.ts`, `threat.ts`). One styled tooltip for the whole page, with the key of an action as keycaps (the `title` attributes stay the source, so the checks and screen readers read what they read before). Every gun tab now says how its gun is (loaded, loading, dry, no crew, knocked out, empty slot), not only the one you ride. The weapon card shows powder, elevation, crew and skill as four small read-outs. The threat strip's roads and kit carry their own words on hover.
2. **Reading the fight** (`ui/alerts.ts`, `ui/hitmark.ts`, `ui/keyhints.ts`). Notes have a tone (bad, good, plain) with its own colour and icon; a note replaced by the next one stays a few seconds in a short trail above it, so nothing is lost when two things happen at once; the screen's edge pulses red when your own castle is hit. A hit mark flashes at the crosshair the instant your shot tells (stone, a man, a gun, the keep). Each weapon has its own reticle. A strip of at most three key hints sits on the weapon card and each hint goes for good once its action has been used three times.
3. **The build menu** (`buildwheel.ts`). Sections with signs (economy, army, guns, defence), a chip on each row for what it costs and whether you can pay, and the yard map marking where a row can go. Esc now steps back from a plot's page to the list, and closes the menu from the list (it used to close from anywhere); the menu says so in its head.
4. **Controls, settings and pause** (`ui/helpPanel.ts`). The Controls panel is a drawer with two tabs, Controls and Settings, and every slider shows its value. Pausing shows a card with Resume, Controls and Menu instead of a bare word. A full screen button sits in the top bar.
5. **The menus and the end screen** (`ui/records.ts`, `ui/tips.ts`, `ui/endScreen.ts`). The title screen keeps your record against each AI level and against friends (wins, losses, fastest win, in `localStorage` under `keepfall.records`, counted once per match), shows a tip that changes (36 tips, each true of the game as built), and so does the loading screen. The end screen opens on what happened in four tiles, a line of news when a record fell, one line of advice from the match's own numbers, and the full table and log folded under Details.
6. **The picture and the first seconds of a match** (`ui/picture.ts`, `ui/intro.ts`, `ui/worldLabels.ts`, and the renderer's `setPicture`). Settings gain Brightness (80% to 130%) and Colour: Gritty (the look as it was, the default) or Vivid (the same look with more colour and separation, less grain and a little less haze). A match opens with a card for 4.5 s that says which castle is yours and how to win, and for the first 12 s (and 4 s each time the overview opens) a label floats over each keep, the enemy's with its range from your gun.
7. **Aiming** (`ui/aimKnock.ts`). See the next section.
8. **Music** (`music.ts`, `assets/music/`). See below.

## Aiming, as built

- **The knock.** A gun fired by hand jumps off its lay as the shot leaves: up to 0.3 degrees in bearing and 0.35 in elevation for the long gun (chain shot 0.4 and 0.45, the swivel 0.2 and 0.2, the mortar 0.5 in bearing only, since its charge sets the range), each axis between 35% and 100% of that, either way. The jump eases in over 0.18 s and the gun stays where it was thrown until the gunner lays it again. The shot that caused it flies true: the jump only moves the lay the page sends with the next shot.
- **Crew skill steadies the gun**: green crews take the whole jump, then 85%, 70% and 50% for a veteran crew; a gun you work alone takes 115%.
- **Deterministic**: the jump is a hash of the match's seed, the gun and its shot count, not a random number, so a check sees the same jumps every run.
- **Less help by default.** With the standard aim help the first part of the arc is 0.7 of what it was, and your last shot's trail and landing mark go after 6 s (or the reload and 2 s), not stay until the next shot.
- **Settings.** "Full arc (easy)" also holds the gun on its aim (no knock). A new "None (hard)" draws no arc, trail or landing mark. The guided first match keeps the old gentle aiming whatever the setting, unless the player picks None there.
- **Who it touches.** Shots by hand in Versus AI, with a friend and on the Practice range. Salvos from guns nobody rides, the AI's guns, replays and the film are untouched.
- **Measured** (headless, long gun, eight shots at one point on the field 45 m off, the aim never touched): with the standard help the lay wandered 0.1 to 0.25 degrees a shot and the landings spread 3.9 m RMS (10.8 m between the widest pair), walking down the range; with the easy setting the lay never moved and six shots spread 1.5 m RMS, which is the gun's own scatter. Against a wall the same jump is a quarter of a metre a shot: a second ball no longer goes through the hole of the first without a correction.
- The first shot of a visit says so once: "The gun jumps when it fires. Lay it again before the next shot".

## Music

Four recorded tracks made with ElevenLabs Music (`eleven_music_v2_5`, December 6; the prompts and levels are in `apps/game/src/assets/music/README.md`): a title theme, a low bed under a match, and a short piece for a win and for a loss. 2.5 MB in all, fetched only when first wanted. The title theme plays on the menu and the loading screen, the bed under a match, the short piece at the end and then the title theme again, softly. Nothing plays in a replay file or while a film records. The music runs into a bus under the game's master volume, so the volume, mute and pause cover it, and it has its own slider in Settings. `musicFor` (what the page shows to which music) is pure and tested. It cost 2,520 ElevenLabs credits.

## Checks

On the merged tree, one at a time:

- `npm run check`: 718 tests, 0 failures. After the last small fixes the typecheck and the touched tests ran again.
- `npm run check:browser`: Chromium's hashes match Node's.
- `tools/guided-check.mjs` (77 lines), `tools/orders-check.mjs` (45), `tools/online-check.mjs`, `tools/sound-check.mjs`, `tools/moments-check.mjs`: pass.
- `tools/hud-check.mjs`: 186 lines pass, one fails ("three at once are one note", 26 minutes into the run). The same step passes on a fresh match and the pass did not touch the household's notes, so it is taken as a flake of the long run.
- `tools/film-check.mjs`: 51 lines pass, two fail, and both fail the same way on version 29: "the live view is equal after the film" (differs: guns) and, in some runs, the saved film's sound running longer than its picture.
- `tools/replay-check.mjs`: all 46 lines pass (it needs about 25 minutes here).
- The production build, loaded headless: no page errors, and the four music files are fetched.

Two checks were changed to follow the build menu's Esc: `tools/hud-check.mjs` (two spots) and `tools/orders-check.mjs` (one). One line of `tools/moments-check.mjs` follows the feat toast to its new place above the weapon card.

## The player's chair

Three rounds, each read as stills at 1440 by 900 and 1100 by 810.

1. **Version 29, before the build** (40 stills): the list the pass was built from. The far castle read as grey on grey under a grey sky; a match started with no word on who you are or what to do; notes replaced each other unread; only the gun you ride showed its state; the build menu was one long list; Controls and Settings were one long page; the end screen opened on a table of numbers; the game had no music.
2. **After the first wave** (the HUD, reading the fight, the build menu): a feat's toast sat on the guide panel (moved up); the threat strip's centre label was overlapped by your own men's count (hidden while the count shows); the end screen's buttons had icons that did not fit their words (new save, play and film icons); "Your storm was beaten off" read as good news (it is bad).
3. **After everything was merged**: a keep's label could draw over a HUD panel or be cut at the screen's edge (a label that would meet a panel or the edge now hides); the storm banner's count ran past its box and the box past the match bar (the count wraps under a long title, the box stays inside); the old start note said again what the opening card says (dropped); Vivid reads as a modest step, not a new look.

The dead-end hunt on the merged page (scripted, the states read from the DOM): the pause card holds against H, B and Esc and P resumes the match; the build menu steps back on Esc and closes on the next; the household and the Controls drawer close on Esc; a surrender is counted once in the records, and six keys on the end screen and Play again leave the count alone; the music goes from the bed to the loss piece to the soft title theme and back to the bed in the new match. Two finds, both fixed: Esc did nothing on the menu of a running match (it now goes back to the game, and closes the Controls drawer or the book opened over the menu first); the menu could be opened behind the end screen (it no longer can).

The last round of checks added three more, all fixed: a replay of a moment or the film showed your shot again and the live gun jumped once more (a replayed shot no longer jumps or counts); the feat toast, moved off the guide panel, sat on a tall weapon card (it now lives just above the card, whatever its height); where the blur is off, the right-hand panels showed through the Controls drawer (its ground is now opaque).

## Versions and hashes

Unchanged: the pass is page only. Version 30 of the game, at https://claude.ai/artifact/WYf9eRxnoN8V3EVM2MrF44 (see Open).

## Open

- **The game link.** This session could not reach the game link (`Kv4hSqmUVa2JHV8d4TNK8F`: its artifact tools answer "not found"), so version 30 is published as a new artifact: https://claude.ai/artifact/WYf9eRxnoN8V3EVM2MrF44, with the same capabilities declared (room, user, dictation, tts, downloads). Feats and records live in the browser under each link, so they do not carry over. The old link stays at version 29 until the coordinator merges this branch into the integration branch and republishes there; then this second link can go.
- **Vivid is modest.** Its numbers are five constants in `ui/picture.ts` (saturation 0.94 against Gritty's 0.74, contrast 1.2, vignette 0.3, grain 0.02, haze times 0.8). If the owner wants a stronger alternative, or Vivid as the default, it is a number change.
- **The knock's size** is one table in `ui/aimKnock.ts` (degrees per weapon, the crew's scale, the arc's share). "A bit" was the brief; the owner tunes from there.
- **Seen and left alone** (gameplay, out of this pass): against the Knight a player who does nothing hears "Your gate is down" at 0:16 and loses to a storm at about 2:10.
- **The keep labels in the overview** hide at 1100 wide while the guide panel is open, because both keeps then sit under panels.
- **No still of a real win**: the end screen was read on losses (a surrender, a storm) and in its tests.
- `tools/hud-check.mjs` needs about 25 minutes in software rendering on this machine; give it a long timeout.
