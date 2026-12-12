# Atomic Blast

A browser-based Bomberman clone in the spirit of *Atomic Bomberman* (1997) — pure
HTML/CSS/JavaScript, zero dependencies, zero assets, no build step.

## Play

Open `index.html` in any modern browser, or serve the folder:

```sh
npx serve .        # or: python3 -m http.server
```

## Features

- **1 human vs 3 AI bots** on a 15x13 arena with destructible blocks
- **Bots** that dig through rubble, hunt enemies, dodge bomb lines with
  time-budgeted escape pathing (BFS through soon-to-explode cells), and avoid
  bombing themselves into dead ends — most of the time
- **Power-ups** hidden in rubble: `B` +bomb, `F` +flame range, `S` +speed
- **Chain reactions**, screen shake, particles, and WebAudio-synthesized sound
  (no audio files) — `M` to mute
- **Match structure**: last bomber standing wins the round, first to 5 wins the
  match; draws supported

## Controls

| Key | Action |
| --- | --- |
| Arrows / WASD | move |
| Space | drop bomb |
| P | pause |
| M | mute |
| Enter | start / rematch |

## Development

- `js/game.js` — the entire engine, class-based: `Game` (state machine & rules),
  `Player` (movement, collision, corner-assist), `BotBrain` (AI), `GameMap`
  (grid, generation, pathfinding), `Bomb`/`Blast`, `Renderer` (canvas),
  `AudioEngine` (synthesized SFX), `Input`, and `UI` (DOM overlays/HUD).
  Boots itself in the browser; also exports a headless API for Node.
- `test/headless.js` — headless simulation: runs full matches bot-vs-bot and
  asserts rounds resolve, bombs explode, and the danger map behaves.

```sh
node test/headless.js
```
