# Atomic Blast

A browser-based Bomberman clone in the spirit of *Atomic Bomberman* (1997) — pure
HTML/CSS/JavaScript, zero dependencies, zero assets, no build step.

## Play

The game uses native ES modules, so it needs to be served over HTTP (opening
`index.html` directly from disk will not work):

```sh
npm start          # or: npx serve .  /  python3 -m http.server
```

Then open http://localhost:3000 (or the port your server prints).

## Features

- **1 human vs 3 AI bots** on a 15x13 arena with destructible blocks
- **Bots** that dig through rubble, hunt enemies, dodge bomb lines with
  time-budgeted escape pathing (BFS through soon-to-explode cells), and avoid
  bombing themselves into dead ends — most of the time
- **Power-ups** hidden in rubble, driven by a registry (`js/powerups.js`):
  `B` +bomb, `F` +flame range, `S` +speed, `K` kick (walk into a bomb to slide
  it), `R` remote control (SPACE again detonates your bombs)
- **Chain reactions**, screen shake, particles, and WebAudio-synthesized sound
  (no audio files) — `M` to mute
- **Match structure**: last bomber standing wins the round, first to 5 wins the
  match; draws supported

## Controls

| Key | Action |
| --- | --- |
| Arrows / WASD | move |
| Space | drop bomb / detonate remote bombs |
| P | pause |
| M | mute |
| Enter | start / rematch |

## Development

The engine is split into native ES modules under `js/`:

| Module | Contents |
| --- | --- |
| `constants.js` | tuning constants, grid helpers, roster & spawns |
| `audio.js` | `AudioEngine` — synthesized SFX |
| `input.js` | `Input` — keyboard binding |
| `map.js` | `GameMap` — grid, generation, BFS pathfinding |
| `player.js` | `Player` — movement, collision, corner-assist, power-ups |
| `entities.js` | `Bomb`, `Blast` |
| `powerups.js` | `POWER_TYPES` registry — one entry per power-up (label, color, spawn weight, effect) |
| `bot-brain.js` | `BotBrain` — AI (flee/roam, targeting, escapes) |
| `game.js` | `Game` — state machine, rules, round/match flow |
| `renderer.js` | `Renderer` — canvas drawing + game loop |
| `ui.js` | `UI` — DOM banners + HUD |
| `main.js` | wiring/entry point; exports the headless API |

- `test/headless.js` — headless simulation: runs full matches bot-vs-bot and
  asserts rounds resolve, bombs explode, and the danger map behaves.

```sh
npm test
```
