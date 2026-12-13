import assert from 'node:assert/strict';
import * as G from '../js/main.js';
import { CAP, POWER, EFFECT, SLOW_TIME } from '../js/constants.js';
import { CollisionPolicy, FusePolicy } from '../js/policies.js';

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

// ---------------- kick ----------------
G.newMatch();
while (G.getState() !== 'playing') G.update(dt);
{
  const { movePlayer } = G.internals;
  const grid = G.getGrid();
  for (let c = 2; c <= 8; c++) grid[1][c] = 0;
  grid[1][9] = 2;
  const p = G.getPlayers()[0];
  p.alive = true;
  p.grantCapability(CAP.KICK);
  p.x = 2.5 * 48; p.y = 1.5 * 48;
  assert.strictEqual(G.tryPlaceBomb(p), true, 'bomb placed at (2,1)');
  p.x = 1.5 * 48; p.y = 1.5 * 48;
  let kicked = false;
  for (let i = 0; i < 30 && !kicked; i++) {
    movePlayer(p, dt, 1, 0);
    const b = G.getBombs().get(15 + 2);
    kicked = !!(b && b.dir && b.dir.dc === 1);
  }
  assert(kicked, 'walking into bomb with kick pushes it east');
  for (let i = 0; i < 90; i++) G.update(dt);
  assert(G.getBombs().has(15 + 8), 'bomb slid east and stopped against soft block at (9,1)');
  assert(!G.getBombs().has(15 + 2), 'bomb left its original tile');
}
console.log('KICK_OK');

// ---------------- remote control ----------------
G.newMatch();
while (G.getState() !== 'playing') G.update(dt);
{
  const p = G.getPlayers()[0];
  p.alive = true;
  p.grantCapability(CAP.REMOTE);
  p.x = 1.5 * 48; p.y = 1.5 * 48;
  assert.strictEqual(G.tryPlaceBomb(p), true, 'remote bomb placed');
  for (let i = 0; i < 60 * 4; i++) G.update(dt);
  assert(G.getBombs().has(16), 'remote bomb at (1,1) never times out');
  const before = G.getExplosionsFired();
  assert.strictEqual(G.bombButton(p), 'detonated', 'pressing bomb button at capacity detonates');
  for (let i = 0; i < 20; i++) G.update(dt);
  assert(G.getExplosionsFired() > before, 'remote bomb exploded on command');
  assert(!G.getBombs().has(16), 'remote bomb removed after detonation');
}
console.log('REMOTE_OK');

// ---------------- seams: capability set + policies ----------------
G.newMatch();
while (G.getState() !== 'playing') G.update(dt);
{
  const { movePlayer } = G.internals;
  const p = G.getPlayers()[0];
  p.alive = true;
  p.grantCapability(CAP.KICK);
  p.grantCapability(CAP.REMOTE);
  assert(p.can(CAP.KICK) && p.can(CAP.REMOTE), 'granted capabilities are queryable');

  G.newRound();
  while (G.getState() !== 'playing') G.update(dt);
  p.alive = true;
  assert(!p.can(CAP.KICK) && !p.can(CAP.REMOTE), 'capabilities reset between rounds');

  for (let i = 0; i < 20; i++) p.addBombCapacity();
  for (let i = 0; i < 20; i++) p.addFlameRange();
  for (let i = 0; i < 20; i++) p.addSpeed();
  assert.strictEqual(p.maxBombs, 6, 'Player owns the bomb cap');
  assert.strictEqual(p.range, 8, 'Player owns the range cap');
  assert.strictEqual(p.speedUps, 4, 'Player owns the speed cap');

  assert.strictEqual(new FusePolicy().fuse(p), 2.4, 'default fuse is the standard timer');
  p.grantCapability(CAP.REMOTE);
  assert.strictEqual(new FusePolicy().fuse(p), Infinity, 'remote capability yields an unbounded fuse');

  const grid = G.getGrid();
  for (let c = 2; c <= 8; c++) grid[1][c] = 0;
  grid[1][9] = 2;
  p.maxBombs = 1;
  p.x = 2.5 * 48; p.y = 1.5 * 48;
  assert.strictEqual(G.tryPlaceBomb(p), true, 'bomb placed at (2,1)');
  p.x = 1.5 * 48; p.y = 1.5 * 48;

  p.collisionPolicy = { onBlocked: () => 'block' };
  for (let i = 0; i < 30; i++) movePlayer(p, dt, 1, 0);
  const b = G.getBombs().get(15 + 2);
  assert(b && !b.dir, 'injected collision policy fully controls the blocked verdict');

  p.collisionPolicy = new CollisionPolicy();
  p.grantCapability(CAP.KICK);
  const game = G.internals.getGame();
  const verdict = p.collisionPolicy.onBlocked(p, { c: 2, r: 1 }, { dc: 1, dr: 0 }, game);
  assert.strictEqual(verdict, 'kick', 'policy proposes the kick verdict');
  assert(b && !b.dir, 'verdict alone does not move the bomb');
  game.respondBlocked(p, { c: 2, r: 1 }, { dc: 1, dr: 0 });
  assert(b && b.dir && b.dir.dc === 1, 'Game applies the verdict through Bomb.slide');
  b.rest();
  assert(!b.dir, 'Bomb.rest clears the slide state');
  let kicked = false;
  for (let i = 0; i < 30 && !kicked; i++) {
    movePlayer(p, dt, 1, 0);
    kicked = !!(b.dir && b.dir.dc === 1);
  }
  assert(kicked, 'default collision policy kicks when the capability is held');
}
console.log('SEAMS_OK');

// ---------------- punch ----------------
G.newMatch();
while (G.getState() !== 'playing') G.update(dt);
{
  const { movePlayer } = G.internals;
  const grid = G.getGrid();
  for (let c = 2; c <= 10; c++) grid[1][c] = 0;
  grid[1][3] = 2;
  const p = G.getPlayers()[0];
  p.alive = true;
  p.grantCapability(CAP.PUNCH);
  p.x = 2.5 * 48; p.y = 1.5 * 48;
  assert.strictEqual(G.tryPlaceBomb(p), true, 'bomb placed at (2,1)');
  p.x = 1.5 * 48; p.y = 1.5 * 48;
  let punched = false;
  for (let i = 0; i < 30 && !punched; i++) {
    movePlayer(p, dt, 1, 0);
    const b = G.getBombs().get(15 + 4);
    punched = !!(b && b.hop);
  }
  assert(punched, 'walking into a bomb with punch hurls it east over the soft');
  assert(!G.getBombs().has(15 + 2), 'bomb left its original tile');
  for (let i = 0; i < 40; i++) G.update(dt);
  assert(G.getBombs().has(15 + 4), 'bomb landed two tiles away at (4,1)');
}
console.log('PUNCH_OK');

// ---------------- pierce ----------------
G.newMatch();
while (G.getState() !== 'playing') G.update(dt);
{
  const grid = G.getGrid();
  grid[1][2] = 2;
  grid[1][3] = 2;
  const p = G.getPlayers()[0];
  p.alive = true;
  p.grantCapability(CAP.PIERCE);
  p.range = 3;
  p.x = 1.5 * 48; p.y = 1.5 * 48;
  const before = G.getExplosionsFired();
  assert.strictEqual(G.tryPlaceBomb(p), true, 'pierce bomb placed at (1,1)');
  assert.strictEqual(G.getBombs().get(16).pierce, true, 'bomb carries the pierce flag');
  for (let i = 0; i < 60 * 3; i++) G.update(dt);
  assert(G.getExplosionsFired() > before, 'pierce bomb exploded');
  assert(grid[1][2] === 0 && grid[1][3] === 0, 'pierce blast destroyed both soft blocks');
}
console.log('PIERCE_OK');

// ---------------- mine ----------------
G.newMatch();
while (G.getState() !== 'playing') G.update(dt);
{
  const p = G.getPlayers()[0];
  p.alive = true;
  p.grantCapability(CAP.MINE);
  p.x = 1.5 * 48; p.y = 1.5 * 48;
  assert.strictEqual(G.tryPlaceBomb(p), true, 'mine placed at (1,1)');
  const b = G.getBombs().get(16);
  assert(b && b.mine, 'bomb carries the mine flag');
  assert(b.fuse > 20, 'mine uses the long safety fuse, got ' + b.fuse);
  const before = G.getExplosionsFired();
  for (let i = 0; i < 60 * 2; i++) G.update(dt);
  assert(G.getBombs().has(16), 'mine persists with no enemies nearby');
  const e = G.getPlayers()[1];
  e.alive = true;
  e.x = 2.5 * 48; e.y = 1.5 * 48;
  for (let i = 0; i < 30; i++) G.update(dt);
  assert(G.getExplosionsFired() > before, 'mine detonated when an enemy came close');
  assert(!G.getBombs().has(16), 'mine removed after detonation');
}
console.log('MINE_OK');

// ---------------- skull (timed effects) ----------------
G.newMatch();
while (G.getState() !== 'playing') G.update(dt);
{
  const p = G.getPlayers()[0];
  const base = p.speed;
  p.applyPower(POWER.SKULL);
  assert(p.hasEffect(EFFECT.SLOW), 'skull applies the slow effect');
  assert(Math.abs(p.speed - base / 2) < 0.01, 'slow halves movement speed');
  for (let i = 0; i < 60 * (SLOW_TIME + 0.5); i++) p.updateEffects(dt);
  assert(!p.hasEffect(EFFECT.SLOW), 'slow effect expires');
  assert(Math.abs(p.speed - base) < 0.01, 'speed restored after expiry');
}
console.log('SKULL_OK');

console.log('HEADLESS_OK');
