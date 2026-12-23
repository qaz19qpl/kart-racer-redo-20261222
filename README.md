# kart-racer-redo-20261222

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/qaz19qpl/kart-racer-redo-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/qaz19qpl/kart-racer-redo-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Solaris Shores GP** — a sunset kart racer in the browser. Eight karts, three
laps, one circuit that runs from a palm beach through a crystal canyon and a
lantern-lit dusk town, with a packed-sand shortcut (the Sunset Cut) hidden
inside the final bend.

- **Race**: pseudo-3D segment road with hills, banking bends, grandstands,
  balloons and a start arch; live standings tower, lap counter, race clock,
  minimap, speedometer and drift-charge bar.
- **Drift**: hold SHIFT and steer to slide; charge the bar and release for a
  mini-turbo. Boost pads reward a brave line out of the big corners.
- **Items**: ? boxes deal position-weighted pickups — Comet Boost, Bubble
  Shield, Ink Slick and a homing Spark Orb — so the back of the pack can
  fight its way forward. One hit, exactly one spin.
- **Rivals**: seven AI drivers with their own colours, names and pace; they
  take racing lines, dodge each other, use items, and the quickest know the
  shortcut.
- **Controls**: WASD / arrows to drive, SHIFT to drift, SPACE for items,
  P pause, M mute, R reset to the track. Touch buttons on coarse pointers.
  Pick your kart colours on the menu. Sound is synthesized live, no audio files.

The game is plain static files under `game/` with no build step and no network
requests; every sprite is drawn in code. Source is split by job:
`game/src/track.js` (circuit), `karts.js` (drivers and physics),
`items.js` (pickups), `render.js` (road, sprites, HUD), `audio.js`
(synthesized sound) and `main.js` (loop and states).

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand in / verify the dossier exactly as the grader builds it:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=mq95vk6b&utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
