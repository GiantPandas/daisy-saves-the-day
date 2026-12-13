# Daisy Saves the Day

![Daisy's corner lot](docs/dev-screenshots/shot_scene.png)

**Play online:** https://giantpandas.github.io/daisy-saves-the-day/

An 8-bit pixel-art dog game. Daisy — cream fluff, plume tail, red knit sweater —
guards her corner-lot yard in full sun, or in a snowed-in second level of your
choosing. Bark at passers-by, snap butterflies out of the air, and catch the
treats your owner tosses from the porch for speed boosts. Fill the Good Dog
Meter before time runs out to earn pets… and an ice cream cone.

Everything is drawn procedurally in canvas at a chunky 480x270 internal
resolution (no image assets), upscaled with pixelated filtering.

## Levels

Pick your weather on the title screen: click a level card, press `1` / `2`, or
toggle with ←/→ (A/D or stick) and confirm with any key. Your last choice is
remembered between visits. Both levels share the same rules and scoring:

- **Sunny Day** — the classic corner lot: tulips, daisies, a working sprinkler.
- **Snowy Day** — falling snow, snow-loaded roof with icicles, snow-capped
  evergreens, a wind-drifted lawn with a snowman on duty, a frozen water bowl,
  a shoveled walkway and plowed curbs. Butterflies become icy **frost wisps**,
  and the neighbors bundle up in winter coats and beanies.

Press `T` on either end screen to jump back to level select.

## Run it

Music loading needs a web server (any static one works):

```
python -m http.server 8000
# then open http://localhost:8000
```

(Opening `index.html` straight from disk also renders and plays, but the .ogg
playlist fetch will be blocked by the browser.)

## Controls

| Action        | Keyboard / Mouse              | Gamepad              |
| ------------- | ----------------------------- | -------------------- |
| Run (full yard depth included) | Arrows or WASD    | Left stick / D-pad   |
| Jump          | Space (hold for height)       | A (hold for height)  |
| Bark          | J, K, X, Z or click           | X / B / Y            |
| Pause         | P or Esc                      | Start                |
| Level select  | R anytime, T on end screens, pause menu button | Start / Back on end screens |
| Pick level (title) | Click a card, `1`/`2`, or ←/→ + any key | Stick ←/→ toggle, A confirm |
| Back to level select (after round) | T  | —                    |
| Mute          | M                             | —                    |

Volume sliders for music and SFX live on the pause screen (persisted).

## Scoring

- Scare a passer-by with a bark: +10 (jogger +15), combo multiplier up to x4
- **Never bark at the mail carrier**: −30 and the owner storms out yelling "No Daisy! Not the mailman!"
- Bark at a passing **police officer**: two salutes of **+40**, then the third bark sends them fleeing in panic for **+80** (combo multiplier applies)
- Catch a butterfly mid-air: +15 (low ones with a normal jump, high ones only on the treat super-jump)
- Catch a tossed treat on the ground: +20, a 5-second speed boost **and a super jump** — high butterflies up top are only catchable while boosted
- **Snag a treat in mid-air before it lands: +35** with confetti and a fanfare — treats curve toward Daisy's nose, so jump to intercept!
- Reach **300 points** in 90 seconds → pets + ice cream ending. After the first 20 seconds the meter slowly decays, so keep earning!

## Layout

- `js/palette.js` — colors, layout constants, pixel draw helpers
- `js/font.js` — 5x7 pixel font (all text is pixels, never system fonts)
- `js/sprites.js` — small pixel maps (heart, ice cream, sparkle, bone icon)
- `js/audio.js` — WebAudio SFX synth + random .ogg playlist + volume persistence
- `js/world.js` — the corner-lot scene (pre-rendered static layer + animated sky/smoke)
- `js/entities.js` — Daisy, pedestrians, butterflies, treats, owner, cars, particles
- `js/game.js` — states, input (kb/mouse/pad), HUD, overlays, loop
- Debug screenshots: append `?shot=scene`, `?shot=win` or `?shot=title` to the URL

## Tuning

Round length and target score are `ROUND_TIME` / `TARGET_SCORE` at the top of
`js/game.js`; movement/physics constants sit at the top of `js/entities.js`.