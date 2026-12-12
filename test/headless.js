'use strict';
const assert = require('assert');
const G = require('../js/game.js');

G.newMatch();
assert.strictEqual(G.getState(), 'ready');

let wallclock = 0;
const dt = 1 / 60;
const SIM_SECONDS = 240;

// get past "ready"
while (G.getState() !== 'playing') G.update(dt);

let roundStartWins = G.getPlayers().reduce((s, p) => s + p.wins, 0);
let roundsCompleted = 0;
let lastSeenState = 'playing';

for (let f = 0; f < SIM_SECONDS * 60; f++) {
  G.update(dt);
  wallclock += dt;
  const st = G.getState();
  if (st === 'roundover' || st === 'matchover') {
    if (lastSeenState === 'playing') {
      roundsCompleted++;
      const wins = G.getPlayers().map(p => p.wins);
      const delta = wins.reduce((a, b) => a + b, 0) - roundStartWins;
      assert(delta === 0 || delta === 1, 'round awards exactly one win or is a draw, got ' + delta);
      roundStartWins += delta;
    }
  }
  lastSeenState = st;
  if (st === 'matchover') break;
}

const players = G.getPlayers();
assert.strictEqual(G.getExplosionsFired() > 20, true, 'bombs actually exploded: ' + G.getExplosionsFired());
assert.strictEqual(roundsCompleted >= 1, true, 'at least one round completed');
assert.strictEqual(players.every(p => p.wins >= 0), true);

// danger map sanity: with no bombs and no blasts, everything is safe
G.newRound();
while (G.getState() !== 'playing') G.update(dt);
const danger = G.computeDanger();
assert.strictEqual(danger.bombLine.every(v => v === 0) && danger.lethal.every(v => v === 0), true, 'no danger at fresh round start');

console.log('explosions fired :', G.getExplosionsFired());
console.log('rounds completed :', roundsCompleted);
console.log('scores           :', players.map(p => `${p.name}:${p.wins}`).join(' '));
console.log('HEADLESS_OK');
