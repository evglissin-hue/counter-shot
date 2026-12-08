# Music

Four tracks made for the game with ElevenLabs Music (model `eleven_music_v2_5`) on 2026-12-06, then trimmed, levelled and re-encoded with ffmpeg (MP3, 44.1 kHz stereo). `src/music.ts` plays them.

| File | Length | Where it plays | Prompt |
| --- | --- | --- | --- |
| `title.mp3` | 79 s, loops | The menu; softly on the end screen | Instrumental title theme for a gritty 17th century siege game: slow and brooding, low strings and a solo cello melody, distant field drums, hurdy-gurdy drone, a faint tolling bell; grave and stately, no vocals, loops cleanly, 70 bpm, D minor |
| `siege.mp3` | 60 s, loops | Under a match, low | Instrumental underscore for a 17th century siege, meant to sit quietly under cannon fire: sparse and tense, a low sustained string drone in D minor, slow soft field drum pulse like a distant march, occasional low brass swell, no melody in the foreground, no cymbals, no vocals, steady and unresolved so it loops cleanly, 70 bpm |
| `victory.mp3` | 13 s | A match won | Short instrumental victory fanfare for a 17th century siege game: natural trumpets and low strings rise to a proud, weathered major chord over a roll of field drums, one bell stroke at the end, then it rings out; grave and earned rather than cheerful, no vocals, D major |
| `defeat.mp3` | 13 s | A match lost | Short instrumental lament for a fallen castle in a 17th century siege game: a solo cello falls through a slow minor phrase over a low string drone, a single muffled drum stroke, one distant bell toll, then silence; sombre and final, no vocals, D minor |

Levels after the ffmpeg pass (integrated loudness): title -16.5 LUFS, siege -19.5, victory -15.4, defeat -16.7. The player sets the bed at 0.6 and the end screen's title theme at 0.5 of that.
