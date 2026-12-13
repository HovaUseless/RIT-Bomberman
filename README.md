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
  it), `R` remote control (SPACE again detonates your bombs), `P` punch (hurl a
  bomb two tiles, over walls), `I` pierce (blasts burn through rubble), `M`
  mine (bombs detonate when an enemy comes close), `X` skull (slows whoever
  grabs it — timed effects layer)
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
| `entities.js` | `Bomb` (movement lifecycle: slide/step/rest), `Blast` |
| `powerups.js` | `POWER_TYPES` registry — one entry per power-up (label, color, spawn weight, effect) |
| `policies.js` | `CollisionPolicy`, `FusePolicy`, `BombPolicy`, `BlastPolicy` — delegated decision points |
| `bot-brain.js` | `BotBrain` — AI (flee/roam, targeting, escapes) |
| `game.js` | `Game` — state machine, rules, round/match flow |
| `renderer.js` | `Renderer` — canvas drawing + game loop |
| `ui.js` | `UI` — DOM banners + HUD |
| `main.js` | wiring/entry point; exports the headless API |

### Architecture seams

The core owns *state and what is allowed*: stats, limits, and a capability set
on `Player` (`p.can(cap)` / `p.grantCapability(cap)`), mutated only through
intent-revealing methods (`p.addBombCapacity()`). The policy classes own *what
happens next*, each with a single decision point and injectable per player
(or per game):

| Policy | Decision point | Verdict / result |
| --- | --- | --- |
| `CollisionPolicy` | movement blocked by a tile | `'punch'`, `'kick'`, or `'block'` |
| `FusePolicy` | bomb placement | fuse seconds (`Infinity` for remote) |
| `BombPolicy` | per-tick bomb update | whether the bomb detonates (mines) |
| `BlastPolicy` | bomb detonation | blast cells + chain reactions (pierce) |

New power-ups that answer these same questions are registry entries; new
*behaviors* are new policy implementations — neither requires touching the
core game loop. Policies are side-effect-free: they propose verdicts, and
`Game.respondBlocked` is the single collision-response path that applies them.
`Bomb` owns its movement lifecycle (`slide`/`stepTo`/`rest`); the core keeps
the grid bookkeeping.

- `test/headless.js` — headless simulation: runs full matches bot-vs-bot and
  asserts rounds resolve, bombs explode, the danger map behaves, and the
  capability/policy seams hold.

```sh
npm test
```
