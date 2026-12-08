# Pitch Kings

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/nagn4g/best-soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/nagn4g/best-soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Built for the [Make the best soccer game](https://make.fun/bounty/best-soccer-game-20261207-1600) competition on make.fun.

A top-down arcade soccer game for the browser. Seven-a-side, two-minute matches,
one keyboard, no downloads and no network calls: everything is drawn with canvas
primitives and the whole game ships as plain static files.

You play **RED COMETS** against **BLUE WOLVES** under the floodlights. Chase the
ball, dribble into the last third, pick a pass or wind up a shot, and try to finish
the move before the clock runs out.

## Play it

```bash
node serve.ts
```

Then open <http://localhost:8080>. `serve.ts` is a tiny static server (Node 22,
standard library only) that serves `game/` on port 8080; pass `--port N` to change
it. Any static file server pointed at `game/` works just as well, and the game also
runs from `game/index.html` opened directly in a desktop browser.

## Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | Move the active player |
| `X` | Pass to the best-placed teammate |
| `Z` / `Space` | Shoot (hold to charge, release to strike) |
| `Shift` | Sprint (drains stamina) |
| `Tab` / `C` | Switch to the next nearest teammate |
| `Enter` / `Space` (menu) | Kick off |
| `Enter` / `R` (full time) | Play again |
| `P` / `Esc` | Pause (the clock holds until the key is pressed again) |

Your six teammates are AI and always play at a crisp "Pro" level, so a harder
opponent never leaves you stranded.

## Difficulties

| Difficulty | Feel |
| --- | --- |
| **Amateur** | Relaxed AI, loose passes and shots. Room to learn the controls. |
| **Pro** | Balanced press and passing. The default, and the fairest match. |
| **Legend** | Fast, sharp, relentless. The keeper saves most of what it can reach. |

Difficulty only changes the opponent and its keeper; the pitch, physics and your
own teammates are identical at every level. The opponent's speed, keeper reach,
reaction time, pass/shot error and tackling rate are the five dials behind each
row in `game/src/config.js`.

## How the screenshots were staged

The four images in `screenshots/` are not mock-ups. Each is a real frame of the
game, produced by opening a `?shot=` URL that starts a fresh seeded world and plays
the **real rules forward** under a small autopilot that drives the same input object
the keyboard drives:

- `?shot=menu&seed=1` — a settled kick-off lineup behind the title.
- `?shot=play&seed=1` — nine seconds of real play, stopped with the ball at the
  controlled player's feet.
- `?shot=goal&seed=1` — real play until the first goal, held mid-celebration.
- `?shot=end&seed=1` — a full two-minute match replayed to the final whistle. It
  finishes **2–1 to RED COMETS** (BLUE opens, RED equalises, RED wins late) with the
  clock at `00:00` and the winner shown on the real full-time panel.

The autopilot runs on its own seeded RNG, so a given URL always produces the same
frame. `tools/shot.mjs` serves `game/`, opens each URL in Chromium, waits for the
scene to paint, and saves a 1280x480 image (falling back to JPEG at quality 85 if a
PNG would exceed 256 KiB). Regenerate them with:

```bash
node tools/shot.mjs
```

## Project layout

```
game/index.html        the page: a canvas and the module entry point
game/src/main.js       boot, the one loop, menu / play / full-time screens
game/src/world.js      the rules: ball physics, teams, AI, clock, score
game/src/render.js     drawing only: turf, players, HUD, menu, final panel
game/src/input.js      keyboard and pointer input
game/src/audio.js      tiny WebAudio kick / goal / whistle cues
game/src/config.js     every tuning number, colour and layout rectangle
game/src/random.js     the seeded RNG that makes matches reproducible
game/src/shots.js      the ?shot= scenes used for the screenshots
serve.ts               static server for game/  (node serve.ts)
tools/shot.mjs         the screenshot tool
main.ts                hand-in: copies game/ + screenshots/ and writes dossier.json
```

## Hand-in

`main.ts` copies `game/` and `screenshots/` beside itself into
`$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` with the vendored
make.fun helper. It is deterministic: the same tree produces byte-identical output
on every run.

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts
```
