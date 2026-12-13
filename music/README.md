# music/

Drop your background tracks in this folder as **.ogg** files.

## How tracks are picked up

1. If a `music/tracks.json` file exists, its list is used (paths relative to this
   folder, e.g. `["sunny-stroll.ogg", "backyard-bossa.ogg"]`).
2. Otherwise the game tries `track1.ogg` … `track8.ogg` and keeps whichever exist.

Missing files are skipped silently — the game is fully playable with no music.
Tracks play in a **random order** (never the same track twice in a row) and the
volume slider on the pause screen controls them. Mute with **M**.

Example `tracks.json`:

```json
["track1.ogg", "my-favorite-song.ogg"]
```