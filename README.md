# Aurora Sheet — Curling Under the Northern Lights

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/icandoitone/makefun-best-curling-game-20261228-2125-01/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/icandoitone/makefun-best-curling-game-20261228-2125-01/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

An original curling game, built for the make.fun bounty
[best-curling-game-20261228-2125](https://make.fun/bounty/best-curling-game-20261228-2125).

A night sheet at the Northlight Curling Club, aurora rippling overhead.
You are **Ruby**; the CPU is **Sapphire**. Four ends, six stones each per
end, alternating throws — and the hammer (last stone) keeps changing
hands. Draw to the button, hide behind guards, freeze onto your own
stone, or clear the house with a takeout. Only the team closest to the
button scores, so every end is a small argument about geometry.

Everything is drawn and sounded live in code: pebbled ice with aurora
reflections, shaded granite stones with team handles, sweepers leaving a
glossy brush trail, crowd banks and floodlights, and a WebAudio
soundscape of granite rumble, collision clacks, brush swishes and score
chimes. No images, no audio files, no libraries, no network —
`game/index.html` plays offline in desktop Chrome from any static server.

## How to play

- **Mouse** — move to aim. The dotted line previews the real trajectory,
  curl and all; the ring shows where the stone finishes (or first hits).
- **Q / E** — set curl: left, straight, or right. Curl bites late, as
  the stone slows — the preview curve is honest, trust it.
- **W / S** (or mouse wheel) — preview a heavier or softer weight:
  guard, draw, firm draw, hit, takeout, peel. The white tick on the
  weight meter is draw weight to the house.
- **Hold SPACE** (or hold the mouse / the red **HOLD TO DELIVER**
  button) — charge the weight meter; **release to deliver**. The meter
  ping-pongs, so timing is the skill. **A / D** or **← / →** fine-tune
  the aim angle.
- **Hold SPACE / mouse / HOLD TO SWEEP** while your stone slides —
  your two sweepers scrub the ice ahead of it: the stone travels
  farther and holds a straighter line. Let go to let it curl.
- **Enter** — start, next end, rematch. **P** pause · **M** sound ·
  **H** help overlay · **R** restart the match.
- **1 / 2 / 3** on the title screen (or click) — CPU difficulty:
  Rookie, Club, Champion. Touch works too: drag to aim, hold the red
  button to charge and sweep.

## Rules in play

- Stones must fully cross the **hog line** untouched, or they are
  removed ("hogged"). Stones crossing a sideline or the back line are
  out of play.
- At the end of an end, only the team with the stone **closest to the
  button** scores: one point per stone closer than the opponent's best.
  Counting stones get gold rings and measuring lines.
- The team that scores **loses the hammer**; a blank end keeps it where
  it is. Tied after four ends? You play an extra end.
- The Sapphire CPU reads the house: it draws, guards its shot stone,
  freezes, draws around guards, and takes out your counting stone when
  the line is open — with sweeping of its own.

The HUD keeps the whole match in view: both scores, stones remaining as
team pips, the current end, who holds the hammer, the per-end score
strip, weight and curl readouts, and a running commentary line.

## Layout

- `game/index.html` — the page shell (offline, no external requests).
- `game/src/config.js` — sheet geometry, physics tuning, teams.
- `game/src/physics.js` — friction, curl, collisions, hog/out rules,
  house scoring, trajectory simulation and the AI shot solver.
- `game/src/render.js` — arena, ice, house, stones, sweepers and brush
  trail, HUD, title/help/scoring overlays.
- `game/src/main.js` — match state, turn flow, AI shot selection, input,
  and deterministic `?shot=cover|aim|takeout|score&seed=N` scenes.
- `game/src/audio.js` — all sound synthesised with WebAudio.
- `game/src/random.js` — seeded RNG for deterministic scenes.
- `main.ts` + `vendor/makefun-game.ts` — the make.fun hand-in program:
  copies `game/` and `screenshots/` to `/output` (or
  `$MAKEFUN_OUTPUT_DIR`) and writes `dossier.json`.
- `serve.ts` — local static server: `node serve.ts`, then open
  http://localhost:8080.
- `screenshots/` — four real 1280×720 renders of the game; the first
  (mid-game, sweeping into a crowded house in end 3) is the cover.
  `shots.json` lists the query that reproduces each one.

## Run it

```sh
node serve.ts            # play at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the hand-in
```

## License

MIT — see `LICENSE`.
