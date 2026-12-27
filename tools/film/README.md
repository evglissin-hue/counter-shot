# The trailer

A minute about the game, filmed from the game itself: no picture in it was drawn for it. Each scene is a real siege with its clock stopped, stepped from frame to frame by a script that fires the guns and holds the camera.

Everything it makes goes to `tools/film/.film/` (git leaves it alone). It needs `npm ci`, Playwright's Chromium, ffmpeg, and Python 3 with numpy, scipy and soundfile.

## Making it

1. **Film the scenes**, one after another (a frame takes two to six seconds in software; the whole film about an hour and a half on two cores, one page at a time):

   | Scene | Its address | What it shows |
   |---|---|---|
   | `s1` | `hash=siege=toll` | both castles at dawn |
   | `s2` | `hash=siege=toll` | laying the gun by eye (as the player sees it), the tower it was laid on; his other tower, slower |
   | `s34` | `hash=siege=cairn` | one ball on great stones; the trebuchet, and what it throws |
   | `s5` | `hash=siege=timber` | the oak gallery burning (it stops with code 3 when the shots did not take: run it again) |
   | `s6` | `hash=versus=knight` | the ox cart on the left road; men at his gate |
   | `s6b` | `hash=siege=seat` | the hill on the right and the gun on it |
   | `s7` | `hash=siege=knock` | a giant walks, kneels, falls (and `steps.json`: when his feet come down) |
   | `s8` | `hash=siege=boulder` | from a giant's shoulder; his throw; the tower |
   | `s9` | `hash=versus=knight` | snow, night, a red tower |
   | `s9p` | `page=front march=all` | the roads' pages; the title and the line about a friend |
   | `s10` | `hash=siege=toll` | his keep goes down |

   `node tools/film/film.mjs tools/film/scenes/s1.js hash=siege=toll w=1920 h=1080 limit=9000`. Look first, at a twentieth of the cost: `w=1280 h=720 preview=8` writes stills of every eighth frame instead (`only=s7c` draws that clip and passes the others over).
2. **The words**: `node tools/film/caps.mjs`.
3. **The cut**: `node tools/film/edit.mjs` joins the clips by `edit.json` (clip, first frame, last frame, frames to hold at its start; captions with their seconds) and writes when each scene starts.
4. **The sounds**: `node tools/film/sound.mjs` plays a list of cues through the game's own sound engine into one file.
5. **The voice**: `python3 tools/film/vo.py && tools/film/voice.sh` (a free voice; `lines.json` holds what he says).
6. **The mix**: `python3 tools/film/mix.py`: the voice on top, the game's own two pieces of music under it, everything stepping back while he speaks. It prints how far each line stands out of the rest.
7. `tools/film/mux.sh OUT.mp4`.

A gun should go off in a pause of the voice, not on a word: `edit.json`, `sound.mjs` and the scenes are timed for that.
