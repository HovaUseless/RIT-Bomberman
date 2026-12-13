import { SPAWNS, TILE, idx, inGrid } from './constants.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { Game } from './game.js';
import { Renderer } from './renderer.js';
import { UI } from './ui.js';

const audio = new AudioEngine();
const input = new Input();
const game = new Game({ audio, input });
const headlessRenderer = new Renderer(null);

function boot() {
  const canvas = document.getElementById('game');
  const ui = new UI({
    menu: document.getElementById('menu'),
    banner: document.getElementById('banner'),
    bannerTitle: document.getElementById('banner-title'),
    bannerSub: document.getElementById('banner-sub'),
    hud: document.getElementById('hud'),
  });
  game.ui = ui;
  const renderer = new Renderer(canvas);

  const startGame = () => {
    ui.menu.classList.add('hidden');
    game.newMatch();
  };
  input.bind({
    onAnyKey: () => audio.init(),
    onBomb: () => { if (game.state === 'playing' && !game.paused) game.bombButton(game.players[0]); },
    onEnter: () => {
      if (game.state === 'menu') startGame();
      else if (game.state === 'matchover') { ui.hideBanner(); game.newMatch(); }
    },
    onPause: () => {
      if (game.state !== 'playing') return;
      game.paused = !game.paused;
      if (game.paused) ui.setBanner('PAUSED', 'press P to resume');
      else ui.hideBanner();
    },
    onMute: () => { audio.muted = !audio.muted; },
  });
  document.getElementById('play-btn').addEventListener('click', () => {
    audio.init();
    startGame();
  });

  game.map.generate();
  game.players.forEach((p, i) => {
    const [c, r] = SPAWNS[i];
    p.reset((c + 0.5) * TILE, (r + 0.5) * TILE);
  });
  ui.updateHUD(game);
  renderer.loop(game, ui);
}

export const newMatch = () => game.newMatch();
export const newRound = () => game.newRound();
export const update = dt => game.update(dt);
export const render = ctx => headlessRenderer.render(ctx, game);
export const getState = () => game.state;
export const getPlayers = () => game.players;
export const getGrid = () => game.map.grid;
export const getBombs = () => game.bombs;
export const getBlasts = () => game.blasts;
export const getExplosionsFired = () => game.explosionsFired;
export const tryPlaceBomb = p => game.tryPlaceBomb(p);
export const bombButton = p => game.bombButton(p);
export const detonateRemote = p => game.detonateRemote(p);
export const hasRemoteBombs = p => game.hasRemoteBombs(p);
export const computeDanger = () => game.computeDanger();
export const getKeys = () => input.keys;
export const internals = {
  idx, inGrid,
  getGame: () => game,
  tileOf: p => p.tile(),
  genMap: () => game.map.generate(),
  bfsGrid: (...a) => game.map.bfsGrid(...a),
  fleePath: (p, d) => game.map.fleePath(p, d),
  escapeExists: (p, d) => game.map.escapeExists(p, d),
  blockedFor: (p, c, r) => p.blocked(c, r, game),
  tryMoveAxis: (p, d, axis) => p.tryMoveAxis(d, axis, game),
  movePlayer: (p, dt, mvx, mvy) => p.move(dt, mvx, mvy, game),
};

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.getElementById('game')) {
  boot();
}
